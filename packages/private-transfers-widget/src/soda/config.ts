import type { Address } from 'viem'
import { arbitrumSepolia, celo } from 'viem/chains'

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
  /** Testnet mocks with an open `mint(address,uint256)`. Ignored unless the network is a testnet. */
  mintable?: boolean
}

export interface BubbleSettings {
  chainId: number
  chainName: string
  /** Mainnet tokens are real money: the widget never offers test minting on them. */
  testnet: boolean
  /** Symbol of the gas token, for balances and error messages. */
  nativeSymbol: string
  explorerUrl: string
  /** Explorer name for "View transaction on …" links. */
  explorerName: string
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

/** Arbitrum Sepolia testnet: test USDC with an open mint. */
export const ARBITRUM_SEPOLIA_BUBBLE: BubbleSettings = {
  chainId: arbitrumSepolia.id,
  chainName: 'Arbitrum Sepolia',
  testnet: true,
  nativeSymbol: 'ETH',
  explorerUrl: 'https://sepolia.arbiscan.io',
  explorerName: 'Arbiscan',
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

/**
 * Celo mainnet (canary, 2026-12-07): G$ and USD₮ wrapped by the ConfidentialERC20WrapperFactory at
 * 0x282340315eEbd60EeB49afa09b46b4CD81989E44. `proxy.bubble.sodalabs.xyz` is the Bubble proxy that serves chain 42220.
 */
export const CELO_BUBBLE: BubbleSettings = {
  chainId: celo.id,
  chainName: 'Celo',
  testnet: false,
  nativeSymbol: 'CELO',
  explorerUrl: 'https://celoscan.io',
  explorerName: 'Celoscan',
  readRpcUrl: 'https://forno.celo.org',
  proxyUrl: 'https://proxy.bubble.sodalabs.xyz',
  keyEnvironment: 'proxy.bubble.sodalabs.xyz',
  tokens: [
    {
      confidential: '0x82b9CEb1962A9D2E5c3ae0b5c77Daa3cd20227d9',
      confidentialSymbol: 'cG$',
      confidentialDecimals: 18,
      underlying: '0x62B8B11039FcfE5aB0C56E502b1C372A3d2a9c7A',
      underlyingSymbol: 'G$',
      underlyingDecimals: 18,
    },
    {
      confidential: '0xB48A192f6EEde2E29FEd975f34C1DeBA94Fe9Ea6',
      confidentialSymbol: 'cUSDT',
      confidentialDecimals: 6,
      underlying: '0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e',
      underlyingSymbol: 'USD₮',
      underlyingDecimals: 6,
    },
  ],
}

/** Built-in networks by chain id. A host picks one with `chainId` and overrides only what differs (proxy path, RPC). */
export const BUBBLE_PRESETS: Readonly<Record<number, BubbleSettings>> = {
  [ARBITRUM_SEPOLIA_BUBBLE.chainId]: ARBITRUM_SEPOLIA_BUBBLE,
  [CELO_BUBBLE.chainId]: CELO_BUBBLE,
}

/** What a host passes for one network: a chain id (default Arbitrum Sepolia) plus any overrides. */
export type BubbleNetworkInput = Partial<BubbleSettings>

const definedEntries = (input: BubbleNetworkInput) =>
  Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as BubbleNetworkInput

/**
 * Fills in one network from its preset. A chain without a preset needs every field. Test minting is dropped on
 * networks that are not testnets, whatever the input says.
 */
export const resolveBubbleSettings = (input?: BubbleNetworkInput): BubbleSettings => {
  const overrides = definedEntries(input ?? {})
  const chainId = overrides.chainId ?? ARBITRUM_SEPOLIA_BUBBLE.chainId
  const preset = BUBBLE_PRESETS[chainId]
  // Defaults for a chain without a preset; a preset or the input replaces them.
  const defaults: Partial<BubbleSettings> = {
    testnet: false,
    nativeSymbol: 'ETH',
    explorerUrl: '',
    explorerName: 'the explorer',
  }
  const settings = { ...defaults, ...preset, ...overrides, chainId } as BubbleSettings
  const missing = (['chainName', 'readRpcUrl', 'proxyUrl', 'keyEnvironment', 'tokens'] as const).filter(
    (key) => settings[key] === undefined,
  )
  if (missing.length > 0) {
    throw new Error(`Bubble network ${chainId} has no preset; also pass ${missing.join(', ')}`)
  }
  return settings.testnet
    ? settings
    : { ...settings, tokens: settings.tokens.map((token) => ({ ...token, mintable: false })) }
}

/** One network or several (the widget then offers a network switch); duplicates by chain id keep the first. */
export const resolveBubbleNetworks = (input?: BubbleNetworkInput | BubbleNetworkInput[]): BubbleSettings[] => {
  const inputs = Array.isArray(input) ? input : [input ?? {}]
  const networks: BubbleSettings[] = []
  for (const entry of inputs.length > 0 ? inputs : [{}]) {
    const settings = resolveBubbleSettings(entry)
    if (!networks.some((network) => network.chainId === settings.chainId)) networks.push(settings)
  }
  return networks
}
