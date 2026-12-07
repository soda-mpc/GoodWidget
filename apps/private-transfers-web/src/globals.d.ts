declare const process: {
  env: Record<string, string | undefined>
}

interface ImportMetaEnv {
  /** Test-only private key (0x…) holding Arbitrum Sepolia ETH. Never a real key: Vite bundles it into the page. */
  readonly VITE_TEST_PRIVATE_KEY?: string
  /** Optional Arbitrum Sepolia RPC; the public endpoint is used when empty. */
  readonly VITE_ARBITRUM_SEPOLIA_RPC_URL?: string
  /** Optional Celo mainnet RPC; forno.celo.org is used when empty. */
  readonly VITE_CELO_RPC_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
