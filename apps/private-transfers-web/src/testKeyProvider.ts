import { createWalletClient, http, isHex, toHex, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { arbitrumSepolia } from 'viem/chains'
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

/**
 * An EIP-1193 provider that signs with a test private key and sends through an RPC URL, without prompts. Local testing
 * only: it signs whatever the widget asks for. Each signing request is logged to the console.
 */
export const createTestKeyProvider = ({ privateKey, rpcUrl }: { privateKey: Hex; rpcUrl: string }) => {
  const account = privateKeyToAccount(privateKey)
  const wallet = createWalletClient({ account, chain: arbitrumSepolia, transport: http(rpcUrl) })
  const listeners = new Map<string, Set<Listener>>()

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
        return toHex(arbitrumSepolia.id)
      case 'wallet_switchEthereumChain': {
        const requested = (args[0] as { chainId?: string } | undefined)?.chainId
        if (requested && Number(requested) !== arbitrumSepolia.id) {
          throw new ProviderRpcError(4902, `The test wallet only knows Arbitrum Sepolia (${arbitrumSepolia.id})`)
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
