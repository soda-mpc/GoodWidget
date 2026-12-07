import React, { useMemo } from 'react'
import { PrivateTransfersWidget } from '@goodwidget/private-transfers-widget'
import { isHex } from 'viem'
import { createTestKeyProvider } from './testKeyProvider'

const DEFAULT_ARBITRUM_SEPOLIA_RPC_URL = 'https://sepolia-rollup.arbitrum.io/rpc'
const DEFAULT_CELO_RPC_URL = 'https://forno.celo.org'
const WIDGET_MAX_WIDTH = 480

const pageStyle: React.CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  padding: '24px 16px',
  gap: 16,
  color: '#e6e8ee',
  fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
}

const noticeStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: WIDGET_MAX_WIDTH,
  padding: '10px 14px',
  border: '1px solid #3a3f4d',
  borderRadius: 8,
  fontSize: 13,
  lineHeight: 1.5,
  color: '#b8bdc9',
}

export function App() {
  const privateKey = import.meta.env.VITE_TEST_PRIVATE_KEY?.trim()
  const arbitrumSepoliaRpcUrl =
    import.meta.env.VITE_ARBITRUM_SEPOLIA_RPC_URL?.trim() || DEFAULT_ARBITRUM_SEPOLIA_RPC_URL
  const celoRpcUrl = import.meta.env.VITE_CELO_RPC_URL?.trim() || DEFAULT_CELO_RPC_URL

  const wallet = useMemo(
    () =>
      privateKey && isHex(privateKey) && privateKey.length === 66
        ? createTestKeyProvider({ privateKey, rpcUrls: { 421614: arbitrumSepoliaRpcUrl, 42220: celoRpcUrl } })
        : null,
    [privateKey, arbitrumSepoliaRpcUrl, celoRpcUrl],
  )
  // Each Bubble environment has its own proxy, forwarded by Vite (see vite.config.ts).
  const bubble = useMemo(
    () => [
      { chainId: 421614, proxyUrl: '/bubble', readRpcUrl: arbitrumSepoliaRpcUrl },
      { chainId: 42220, proxyUrl: '/bubble-celo', readRpcUrl: celoRpcUrl },
    ],
    [arbitrumSepoliaRpcUrl, celoRpcUrl],
  )

  if (!wallet) {
    return (
      <div style={pageStyle}>
        <div style={noticeStyle}>
          <strong>No test key.</strong> Copy <code>apps/private-transfers-web/.env.example</code> to{' '}
          <code>.env.local</code>, set <code>VITE_TEST_PRIVATE_KEY</code> to a throwaway key (0x followed by 64 hex
          characters) that holds Arbitrum Sepolia ETH (and CELO, G$ or USD₮ to try Celo), and restart{' '}
          <code>pnpm dev</code>.
        </div>
      </div>
    )
  }

  return (
    <div style={pageStyle}>
      <div style={noticeStyle}>
        Local test harness. The widget signs with the test key <code>{wallet.address}</code> without prompts, and the
        wallet answers only the methods GoodWallet allows widgets. Bubble proxy calls go through <code>/bubble</code>{' '}
        (testnet) and <code>/bubble-celo</code> (Celo mainnet: real funds).
      </div>
      <div style={{ width: '100%', maxWidth: WIDGET_MAX_WIDTH }}>
        <PrivateTransfersWidget provider={wallet.provider} bubble={bubble} />
      </div>
    </div>
  )
}
