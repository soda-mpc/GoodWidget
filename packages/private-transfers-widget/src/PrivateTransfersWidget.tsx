import React, { useMemo } from 'react'
import { GoodWidgetProvider } from '@goodwidget/core'
import type { EIP1193Provider, GoodWidgetConfig, GoodWidgetThemeOverrides } from '@goodwidget/core'
import { WidgetVersion, YStack } from '@goodwidget/ui'
import { version } from '../package.json'
import { PrivateTransfersView } from './PrivateTransfersView'
import { resolveBubbleNetworks, type BubbleNetworkInput, type BubbleSettings } from './soda'
import { usePrivateTransfers } from './usePrivateTransfers'

export interface PrivateTransfersWidgetProps {
  provider?: EIP1193Provider
  config?: GoodWidgetConfig
  themeOverrides?: GoodWidgetThemeOverrides
  defaultTheme?: 'light' | 'dark'
  /**
   * Bubble network settings: one network, or a list (the widget then offers a network switch). Each entry picks a
   * built-in preset by `chainId` (Arbitrum Sepolia when omitted, or Celo `42220`) and overrides what differs, such as
   * `proxyUrl` and `readRpcUrl`.
   */
  bubble?: BubbleNetworkInput | BubbleNetworkInput[]
}

function PrivateTransfersInner({ networks }: { networks: BubbleSettings[] }) {
  const state = usePrivateTransfers(networks)
  return <PrivateTransfersView state={state} />
}

/** Shield, send privately and unshield ERC-7984 tokens through Soda Labs' Bubble MPC network. */
export function PrivateTransfersWidget({
  provider,
  config,
  themeOverrides,
  defaultTheme = 'dark',
  bubble,
}: PrivateTransfersWidgetProps) {
  // Hosts pass `bubble` inline; key it by value so the client is not rebuilt on every render.
  const bubbleKey = JSON.stringify(bubble ?? {})
  const networks = useMemo(() => resolveBubbleNetworks(bubble), [bubbleKey]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <GoodWidgetProvider provider={provider} config={config} themeOverrides={themeOverrides} defaultTheme={defaultTheme}>
      <YStack padding="$4" width="100%">
        <PrivateTransfersInner networks={networks} />
        <WidgetVersion name="Private Transfers" version={version} />
      </YStack>
    </GoodWidgetProvider>
  )
}
