import { createMiniAppElement } from '@goodwidget/embed'
import type React from 'react'
import { PrivateTransfersWidget } from './PrivateTransfersWidget'

// Custom element wrapper for HTML hosts. Hosts set `bubble` (one network or a list: chain id, proxy path, read RPC) as
// a property.
export const PrivateTransfersWidgetElement = createMiniAppElement(
  PrivateTransfersWidget as React.ComponentType<Record<string, unknown>>,
  {
    shadow: true,
    defaultTheme: 'dark',
    props: { bubble: 'property' },
    events: [],
  },
)
