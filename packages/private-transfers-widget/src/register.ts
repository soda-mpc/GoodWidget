import { version } from '../package.json'

const DEFAULT_TAG_NAME = 'gw-private-transfers'

export const goodWidgetMetadata = {
  packageName: '@goodwidget/private-transfers-widget',
  packageVersion: version,
} as const

export async function register(tagName: string = DEFAULT_TAG_NAME): Promise<string> {
  if (typeof customElements === 'undefined') return tagName
  if (!customElements.get(tagName)) {
    const { PrivateTransfersWidgetElement } = await import('./element')
    // The auto-registration below and an explicit caller can both pass the outer check before this import settles.
    if (!customElements.get(tagName)) {
      customElements.define(tagName, PrivateTransfersWidgetElement)
    }
  }
  return tagName
}

void register().catch(() => undefined)
