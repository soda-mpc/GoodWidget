import { createWalletClient, http, isHex, toHex, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { arbitrumSepolia, celo } from 'viem/chains'
import type { EIP1193Provider } from '@goodwidget/core'

/**
 * The methods GoodWallet's widget provider answers (GoodWallet `src/widgets/provider/policy.ts`). This test provider
 * answers the same set, so a widget that works here asks GoodWallet for nothing it would refuse.
 */
const GOODWALLET_WIDGET_METHODS = new Set([
  'eth_accounts',
  'eth_requestAccounts',
  'eth_chainId',
  'eth_getBalance',
  'eth_call',
  'wallet_switchEthereumChain',
  'personal_sign',
  'eth_sendTransaction',
])

class ProviderRpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message)
  }
}

type Listener = (...args: unknown[]) => void

const asBigInt = (value: unknown): bigint | undefined =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint' ? BigInt(value) : undefined

const CHAINS = { [arbitrumSepolia.id]: arbitrumSepolia, [celo.id]: celo } as const
type TestChainId = keyof typeof CHAINS

/**
 * An EIP-1193 provider that signs with a test private key and sends through an RPC URL per chain, without prompts. It
 * knows Arbitrum Sepolia and Celo and starts on Arbitrum Sepolia. Local testing only: it signs whatever the widget
 * asks for. Each signing request is logged to the console.
 */
export const createTestKeyProvider = ({
  privateKey,
  rpcUrls,
}: {
  privateKey: Hex
  rpcUrls: Record<TestChainId, string>
}) => {
  const account = privateKeyToAccount(privateKey)
  const walletFor = (id: TestChainId) => createWalletClient({ account, chain: CHAINS[id], transport: http(rpcUrls[id]) })
  let chainId: TestChainId = arbitrumSepolia.id
  let wallet = walletFor(chainId)
  const listeners = new Map<string, Set<Listener>>()
  const emit = (event: string, ...args: unknown[]) => listeners.get(event)?.forEach((listener) => listener(...args))

  const request = async ({ method, params }: { method: string; params?: unknown[] | object }): Promise<unknown> => {
    const args = Array.isArray(params) ? params : []
    if (!GOODWALLET_WIDGET_METHODS.has(method)) {
      console.warn(`[test wallet] refused ${method}: GoodWallet does not offer it to widgets`)
      throw new ProviderRpcError(4200, `${method} is not available to GoodWallet widgets`)
    }

    switch (method) {
      case 'eth_accounts':
      case 'eth_requestAccounts':
        return [account.address]
      case 'eth_chainId':
        return toHex(chainId)
      case 'wallet_switchEthereumChain': {
        const requested = Number((args[0] as { chainId?: string } | undefined)?.chainId)
        if (!(requested in CHAINS)) {
          throw new ProviderRpcError(4902, `The test wallet knows Arbitrum Sepolia and Celo only, not ${requested}`)
        }
        if (requested !== chainId) {
          chainId = requested as TestChainId
          wallet = walletFor(chainId)
          console.info('[test wallet] switched to', CHAINS[chainId].name)
          emit('chainChanged', toHex(chainId))
        }
        return null
      }
      case 'personal_sign': {
        const [message, from] = args as [string, string]
        if (typeof from === 'string' && from.toLowerCase() !== account.address.toLowerCase()) {
          throw new ProviderRpcError(4100, 'personal_sign for an account this wallet does not hold')
        }
        console.info('[test wallet] personal_sign', message)
        return account.signMessage({ message: isHex(message) ? { raw: message } : message })
      }
      case 'eth_sendTransaction': {
        const tx = (args[0] ?? {}) as Record<string, unknown>
        console.info('[test wallet] eth_sendTransaction', tx)
        // Nonce and fees are filled in by viem; gas too when the widget did not set it.
        return wallet.sendTransaction({
          account,
          to: tx.to as Hex | undefined,
          data: tx.data as Hex | undefined,
          value: asBigInt(tx.value),
          gas: asBigInt(tx.gas),
        } as unknown as Parameters<typeof wallet.sendTransaction>[0])
      }
      default:
        return wallet.request({ method, params: args } as Parameters<typeof wallet.request>[0])
    }
  }

  const provider = {
    request,
    on(event: string, listener: Listener) {
      const set = listeners.get(event) ?? new Set()
      set.add(listener)
      listeners.set(event, set)
      return provider
    },
    removeListener(event: string, listener: Listener) {
      listeners.get(event)?.delete(listener)
      return provider
    },
  }
  return { provider: provider as unknown as EIP1193Provider, address: account.address }
}
