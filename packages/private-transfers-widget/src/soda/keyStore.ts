/**
 * Where the AES user key lives between visits.
 *
 * Phase 1 keeps sodawallet's format: plain `localStorage`, keyed by Bubble environment and account
 * (`aesKey_<proxyHost>_<address>_chain_<chainId>`). In GoodWallet this sits on the same origin as the wallet session,
 * so it has the same exposure as that session; encrypting it or re-deriving it per login is a later change.
 */
export interface UserKeyStore {
  get(address: string, chainId: number): string | null
  set(address: string, chainId: number, aesKeyHex: string): void
  remove(address: string, chainId: number): void
}

const storageKey = (environment: string, address: string, chainId: number) =>
  `aesKey_${environment}_${address.toLowerCase()}_chain_${chainId}`

const safeStorage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export const createLocalUserKeyStore = (environment: string): UserKeyStore => {
  const memory = new Map<string, string>()
  return {
    get(address, chainId) {
      const key = storageKey(environment, address, chainId)
      try {
        return safeStorage()?.getItem(key) ?? memory.get(key) ?? null
      } catch {
        return memory.get(key) ?? null
      }
    },
    set(address, chainId, aesKeyHex) {
      const key = storageKey(environment, address, chainId)
      memory.set(key, aesKeyHex)
      try {
        safeStorage()?.setItem(key, aesKeyHex)
      } catch {
        // Storage can be blocked (private mode); the key then lasts for this page only.
      }
    },
    remove(address, chainId) {
      const key = storageKey(environment, address, chainId)
      memory.delete(key)
      try {
        safeStorage()?.removeItem(key)
      } catch {
        // Nothing to clean up.
      }
    },
  }
}
