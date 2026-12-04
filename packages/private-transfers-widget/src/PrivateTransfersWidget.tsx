import React, { useMemo } from 'react'
import { GoodWidgetProvider } from '@goodwidget/core'
import type { EIP1193Provider, GoodWidgetConfig, GoodWidgetThemeOverrides } from '@goodwidget/core'
import { WidgetVersion, YStack } from '@goodwidget/ui'
import { version } from '../package.json'
import { PrivateTransfersView } from './PrivateTransfersView'
import { resolveBubbleSettings, type BubbleSettings } from './soda'
import { usePrivateTransfers } from './usePrivateTransfers'

export interface PrivateTransfersWidgetProps {
  provider?: EIP1193Provider
  config?: GoodWidgetConfig
  themeOverrides?: GoodWidgetThemeOverrides
  defaultTheme?: 'light' | 'dark'
  /** Chain, Bubble proxy and token settings; defaults to Arbitrum Sepolia with cTUSDC. */
  bubble?: Partial<BubbleSettings>
}

function PrivateTransfersInner({ settings }: { settings: BubbleSettings }) {
  const state = usePrivateTransfers(settings)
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
  const settings = useMemo(() => resolveBubbleSettings(bubble), [bubbleKey]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <GoodWidgetProvider provider={provider} config={config} themeOverrides={themeOverrides} defaultTheme={defaultTheme}>
      <YStack padding="$4" width="100%">
        <PrivateTransfersInner settings={settings} />
        <WidgetVersion name="Private Transfers" version={version} />
      </YStack>
    </GoodWidgetProvider>
  )
}
