import {
  bytesToHex,
  concatBytes,
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  encodeFunctionData,
  getAddress,
  hexToBytes,
  http,
  isAddress,
  parseEventLogs,
  type Address,
  type EIP1193Provider,
  type Hash,
  type Hex,
  type PublicClient,
  type WalletClient,
} from 'viem'
import { CONFIDENTIAL_TOKEN_ABI, ERC20_ABI } from './abi'
import type { BubbleSettings, ConfidentialTokenPair } from './config'
import {
  buildConfidentialAmountInput,
  decryptOutput,
  generateOnboardingKeyPair,
  hexToKeyBytes,
  reconstructUserKey,
} from './crypto'
import type { UserKeyStore } from './keyStore'
import type { BubbleProxyClient } from './proxy'

/** The MPC network sends each unwrap callback once; on testnet it can take a couple of minutes. */
const UNWRAP_SETTLEMENT_TIMEOUT_MS = 180_000
const UNWRAP_POLL_INTERVAL_MS = 4_000

const FALLBACK_GAS = {
  approve: 100_000n,
  mint: 150_000n,
  wrap: 1_000_000n,
  confidentialTransfer: 1_500_000n,
  unwrap: 300_000n,
} as const

const ZERO_HANDLE = 0n

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export type StepReporter = (step: string) => void

export interface TokenBalances {
  /** Native gas balance (`settings.nativeSymbol`), in its smallest unit (18 decimals). */
  native: bigint
  /** Public ERC-20 balance, in underlying units. */
  publicBalance: bigint
  /** Decrypted private balance, in confidential units; `null` until the account is onboarded. */
  privateBalance: bigint | null
}

export interface UnshieldResult {
  hash: Hash
  /** `success` paid the underlying; `failed` paid nothing (the balance did not cover it); `parked` awaits a claim. */
  status: 'success' | 'failed' | 'parked' | 'timeout'
  paidAmount: bigint | null
}

export interface SodaClientOptions {
  provider: EIP1193Provider
  account: Address
  settings: BubbleSettings
  proxy: BubbleProxyClient
  keyStore: UserKeyStore
}

export class SodaClient {
  readonly account: Address
  readonly settings: BubbleSettings
  readonly publicClient: PublicClient
  readonly walletClient: WalletClient
  readonly #proxy: BubbleProxyClient
  readonly #keyStore: UserKeyStore

  constructor({ provider, account, settings, proxy, keyStore }: SodaClientOptions) {
    const chain = defineChain({
      id: settings.chainId,
      name: settings.chainName,
      nativeCurrency: { name: settings.nativeSymbol, symbol: settings.nativeSymbol, decimals: 18 },
      rpcUrls: { default: { http: [settings.readRpcUrl] } },
      blockExplorers: { default: { name: 'Explorer', url: settings.explorerUrl } },
    })
    this.account = getAddress(account)
    this.settings = settings
    this.publicClient = createPublicClient({ chain, transport: http(settings.readRpcUrl) })
    this.walletClient = createWalletClient({ account: this.account, chain, transport: custom(provider) })
    this.#proxy = proxy
    this.#keyStore = keyStore
  }

  // ---------------------------------------------------------------------------
  // Onboarding
  // ---------------------------------------------------------------------------

  isOnboarded(): boolean {
    return this.#keyStore.get(this.account, this.settings.chainId) !== null
  }

  /**
   * Gets the account's AES user key from the Bubble proxy: the wallet signs a fresh RSA public key together with the
   * address (one `personal_sign`), the proxy returns the key as two RSA-encrypted shares, and the shares are combined
   * locally. The same account always gets the same key from the same proxy.
   */
  async onboard(onStep?: StepReporter): Promise<void> {
    onStep?.('Preparing a one-time key')
    const { publicKeySpki, privateKey } = await generateOnboardingKeyPair()
    const message = concatBytes([publicKeySpki, hexToBytes(this.account)])

    onStep?.('Waiting for your signature')
    const signature = await this.walletClient.signMessage({ account: this.account, message: { raw: message } })

    onStep?.('Requesting your private key from Bubble')
    const shares = await this.#proxy.onboard({
      rsaPublicKeySpki: publicKeySpki,
      signature: hexToBytes(signature),
      chainId: this.settings.chainId,
      address: this.account,
    })
    const aesKey = await reconstructUserKey(privateKey, shares)
    this.#keyStore.set(this.account, this.settings.chainId, bytesToHex(aesKey).slice(2))
  }

  forgetKey(): void {
    this.#keyStore.remove(this.account, this.settings.chainId)
  }

  #requireKey(): Uint8Array {
    const keyHex = this.#keyStore.get(this.account, this.settings.chainId)
    if (!keyHex) throw new Error('Set up your private balance first.')
    return hexToKeyBytes(keyHex)
  }

  // ---------------------------------------------------------------------------
  // Reads
  // ---------------------------------------------------------------------------

  async decryptHandle(handle: bigint): Promise<bigint> {
    if (handle === ZERO_HANDLE) return 0n
    const key = this.#requireKey()
    const output = await this.#proxy.encryptToUser({ handle, chainId: this.settings.chainId, owner: this.account })
    return decryptOutput(output, key)
  }

  async readBalances(token: ConfidentialTokenPair): Promise<TokenBalances> {
    const [native, publicBalance, handle] = await Promise.all([
      this.publicClient.getBalance({ address: this.account }),
      this.publicClient.readContract({
        address: token.underlying,
        abi: ERC20_ABI,
        functionName: 'balanceOf',
        args: [this.account],
      }),
      this.publicClient.readContract({
        address: token.confidential,
        abi: CONFIDENTIAL_TOKEN_ABI,
        functionName: 'confidentialBalanceOf',
        args: [this.account],
      }),
    ])
    const privateBalance = this.isOnboarded() ? await this.decryptHandle(BigInt(handle)) : null
    return { native, publicBalance, privateBalance }
  }

  // ---------------------------------------------------------------------------
  // Writes
  // ---------------------------------------------------------------------------

  /** Sends `data` to `to` from the account, with a gas limit estimated on the read RPC (or `fallbackGas`). */
  async #send(to: Address, data: Hex, fallbackGas: bigint): Promise<Hash> {
    let gas: bigint
    try {
      // 20% headroom over the estimate; confidential calls vary with MPC bookkeeping.
      gas = ((await this.publicClient.estimateGas({ account: this.account, to, data })) * 12n) / 10n
    } catch {
      gas = fallbackGas
    }
    return this.walletClient.sendTransaction({ account: this.account, chain: this.walletClient.chain, to, data, gas })
  }

  async #confirm(hash: Hash) {
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash })
    if (receipt.status !== 'success') throw new Error(`The transaction failed on chain (${hash}).`)
    return receipt
  }

  /** Testnet only: mints the mock underlying token to the account. */
  async mintTestTokens(token: ConfidentialTokenPair, amount: bigint, onStep?: StepReporter): Promise<Hash> {
    if (!this.settings.testnet || !token.mintable) throw new Error(`${token.underlyingSymbol} cannot be minted.`)
    onStep?.('Confirm the mint in your wallet')
    const hash = await this.#send(
      token.underlying,
      encodeFunctionData({ abi: ERC20_ABI, functionName: 'mint', args: [this.account, amount] }),
      FALLBACK_GAS.mint,
    )
    onStep?.('Waiting for the mint to confirm')
    await this.#confirm(hash)
    return hash
  }

  /** Moves public tokens into the private balance: `approve` when needed, then `wrap`. The amount stays public. */
  async shield(token: ConfidentialTokenPair, amount: bigint, onStep?: StepReporter): Promise<Hash> {
    if (amount <= 0n) throw new Error('Enter an amount above zero.')
    const allowance = await this.publicClient.readContract({
      address: token.underlying,
      abi: ERC20_ABI,
      functionName: 'allowance',
      args: [this.account, token.confidential],
    })
    if (allowance < amount) {
      onStep?.(`Approve ${token.underlyingSymbol} in your wallet`)
      const approveHash = await this.#send(
        token.underlying,
        encodeFunctionData({ abi: ERC20_ABI, functionName: 'approve', args: [token.confidential, amount] }),
        FALLBACK_GAS.approve,
      )
      onStep?.('Waiting for the approval to confirm')
      await this.#confirm(approveHash)
    }

    onStep?.('Confirm the shield in your wallet')
    const hash = await this.#send(
      token.confidential,
      encodeFunctionData({ abi: CONFIDENTIAL_TOKEN_ABI, functionName: 'wrap', args: [this.account, amount] }),
      FALLBACK_GAS.wrap,
    )
    onStep?.('Waiting for the shield to confirm')
    await this.#confirm(hash)
    return hash
  }

  /**
   * ERC-7984 `confidentialTransfer` with an encrypted amount. A transfer the balance does not cover does not revert:
   * it moves zero. The sender may decrypt the moved amount, which tells the two apart.
   */
  async sendPrivately(
    token: ConfidentialTokenPair,
    recipient: string,
    amount: bigint,
    onStep?: StepReporter,
  ): Promise<{ hash: Hash; sentAmount: bigint }> {
    if (!isAddress(recipient)) throw new Error('Enter a valid recipient address.')
    if (amount <= 0n) throw new Error('Enter an amount above zero.')
    const to = getAddress(recipient)
    const aesKey = this.#requireKey()

    onStep?.('Encrypting the amount')
    const input = await buildConfidentialAmountInput({ value: amount, owner: this.account, aesKey })

    onStep?.('Confirm the private transfer in your wallet')
    const hash = await this.#send(
      token.confidential,
      encodeFunctionData({
        abi: CONFIDENTIAL_TOKEN_ABI,
        functionName: 'confidentialTransfer',
        args: [to, input.amount, input.data],
      }),
      FALLBACK_GAS.confidentialTransfer,
    )
    onStep?.('Waiting for the transfer to confirm')
    const receipt = await this.#confirm(hash)

    const moved = parseEventLogs({ abi: CONFIDENTIAL_TOKEN_ABI, eventName: 'ConfidentialTransfer', logs: receipt.logs }).find(
      (log) =>
        log.address.toLowerCase() === token.confidential.toLowerCase() &&
        log.args.from.toLowerCase() === this.account.toLowerCase() &&
        log.args.to.toLowerCase() === to.toLowerCase(),
    )
    if (!moved) throw new Error('The transfer confirmed, but its event was not found.')

    onStep?.('Checking what was sent')
    const sentAmount = await this.decryptHandle(BigInt(moved.args.amount))
    if (sentAmount === 0n) throw new Error('Nothing was sent: your private balance does not cover this amount.')
    return { hash, sentAmount }
  }

  /**
   * ERC-7984 `unwrap` with an encrypted amount, then waits for the MPC callback: `UnwrapFinalized` pays the underlying
   * (zero when the balance did not cover it), `UnwrapParked` holds the payout until it is claimed.
   */
  async unshield(token: ConfidentialTokenPair, amount: bigint, onStep?: StepReporter): Promise<UnshieldResult> {
    if (amount <= 0n) throw new Error('Enter an amount above zero.')
    const aesKey = this.#requireKey()

    onStep?.('Encrypting the amount')
    const input = await buildConfidentialAmountInput({ value: amount, owner: this.account, aesKey })

    onStep?.('Confirm the unshield in your wallet')
    const hash = await this.#send(
      token.confidential,
      encodeFunctionData({
        abi: CONFIDENTIAL_TOKEN_ABI,
        functionName: 'unwrap',
        args: [this.account, this.account, input.amount, input.data],
      }),
      FALLBACK_GAS.unwrap,
    )
    onStep?.('Waiting for the unshield request to confirm')
    const receipt = await this.#confirm(hash)

    const requested = parseEventLogs({ abi: CONFIDENTIAL_TOKEN_ABI, eventName: 'UnwrapRequested', logs: receipt.logs }).find(
      (log) => log.address.toLowerCase() === token.confidential.toLowerCase(),
    )
    if (!requested) return { hash, status: 'timeout', paidAmount: null }

    onStep?.(`Bubble is releasing your ${token.underlyingSymbol}. This usually takes a few seconds.`)
    return { hash, ...(await this.#waitForUnwrap(token, requested.args.unwrapRequestId, receipt.blockNumber)) }
  }

  async #waitForUnwrap(
    token: ConfidentialTokenPair,
    unwrapRequestId: Hex,
    fromBlock: bigint,
  ): Promise<Omit<UnshieldResult, 'hash'>> {
    const deadline = Date.now() + UNWRAP_SETTLEMENT_TIMEOUT_MS
    while (Date.now() < deadline) {
      try {
        const [finalized, parked] = await Promise.all([
          this.publicClient.getContractEvents({
            address: token.confidential,
            abi: CONFIDENTIAL_TOKEN_ABI,
            eventName: 'UnwrapFinalized',
            args: { unwrapRequestId },
            fromBlock,
          }),
          this.publicClient.getContractEvents({
            address: token.confidential,
            abi: CONFIDENTIAL_TOKEN_ABI,
            eventName: 'UnwrapParked',
            args: { unwrapRequestId },
            fromBlock,
          }),
        ])
        if (finalized[0]) {
          const paid = finalized[0].args.cleartextAmount ?? 0n
          return { status: paid > 0n ? 'success' : 'failed', paidAmount: paid }
        }
        if (parked[0]) return { status: 'parked', paidAmount: parked[0].args.amount ?? null }
      } catch {
        // The unwrap is already on chain, so a failed poll is not a failed unshield. Load-balanced RPCs (forno) can
        // answer from a node still behind the receipt's block ("block is out of range"); the next poll catches up.
      }
      await sleep(UNWRAP_POLL_INTERVAL_MS)
    }
    return { status: 'timeout', paidAmount: null }
  }

  explorerTxUrl(hash: Hash): string {
    return `${this.settings.explorerUrl.replace(/\/+$/, '')}/tx/${hash}`
  }
}
