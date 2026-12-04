import type { Address } from 'viem'
import { arbitrumSepolia } from 'viem/chains'

/** A confidential (ERC-7984) token and the public ERC-20 it wraps. */
export interface ConfidentialTokenPair {
  /** ERC-7984 wrapper. */
  confidential: Address
  confidentialSymbol: string
  confidentialDecimals: number
  /** ERC-20 that `wrap` takes and `unwrap` pays out. */
  underlying: Address
  underlyingSymbol: string
  underlyingDecimals: number
  /** Testnet mocks with an open `mint(address,uint256)`. */
  mintable?: boolean
}

export interface BubbleSettings {
  chainId: number
  chainName: string
  explorerUrl: string
  /** Public RPC for reads (balances, receipts, logs). Signing always goes through the wallet. */
  readRpcUrl: string
  /**
   * Base URL of the Bubble proxy (`/onboard`, `/encrypt-to-user`). The proxy sends no CORS headers, so a browser host
   * must forward these paths from its own origin and pass that path here.
   */
  proxyUrl: string
  /**
   * The Bubble environment the AES user key belongs to: the real proxy host. Each environment derives a different key
   * for the same account, so keys are stored per environment.
   */
  keyEnvironment: string
  tokens: ConfidentialTokenPair[]
}

/** Arbitrum Sepolia: the only chain with an ERC-7984 Bubble deployment (GCACL) today. */
export const ARBITRUM_SEPOLIA_BUBBLE: BubbleSettings = {
  chainId: arbitrumSepolia.id,
  chainName: 'Arbitrum Sepolia',
  explorerUrl: 'https://sepolia.arbiscan.io',
  readRpcUrl: 'https://sepolia-rollup.arbitrum.io/rpc',
  proxyUrl: 'https://proxy.testnet.bubble.sodalabs.xyz',
  keyEnvironment: 'proxy.testnet.bubble.sodalabs.xyz',
  tokens: [
    {
      confidential: '0x651dde8902e869abf8b75ee268ab8101134a2687',
      confidentialSymbol: 'cTUSDC',
      confidentialDecimals: 18,
      underlying: '0x4ed6d719d16c157f90331dd438f70c9119056876',
      underlyingSymbol: 'TUSDC',
      underlyingDecimals: 18,
      mintable: true,
    },
  ],
}

export const resolveBubbleSettings = (overrides?: Partial<BubbleSettings>): BubbleSettings => ({
  ...ARBITRUM_SEPOLIA_BUBBLE,
  ...Object.fromEntries(Object.entries(overrides ?? {}).filter(([, value]) => value !== undefined)),
})
