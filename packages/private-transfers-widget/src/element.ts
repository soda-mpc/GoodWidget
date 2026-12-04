import { createMiniAppElement } from '@goodwidget/embed'
import type React from 'react'
import { PrivateTransfersWidget } from './PrivateTransfersWidget'

// Custom element wrapper for HTML hosts. Hosts set `bubble` (proxy path, read RPC, tokens) as a property.
export const PrivateTransfersWidgetElement = createMiniAppElement(
  PrivateTransfersWidget as React.ComponentType<Record<string, unknown>>,
  {
    shadow: true,
    defaultTheme: 'dark',
    props: { bubble: 'property' },
    events: [],
  },
)
