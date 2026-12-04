# Private Transfers: local test app

Runs `@goodwidget/private-transfers-widget` on Arbitrum Sepolia with a test private key, for local development only.

```bash
pnpm install
pnpm turbo run build --filter=@goodwidget/private-transfers-web...
cp apps/private-transfers-web/.env.example apps/private-transfers-web/.env.local   # set VITE_TEST_PRIVATE_KEY
cd apps/private-transfers-web && pnpm dev                                          # http://localhost:3010
```

- The test wallet signs without prompts and answers only the provider methods GoodWallet gives widgets, so anything
  that works here asks GoodWallet for nothing it refuses. Signing requests are logged to the browser console.
- The Bubble proxy sends no CORS headers; Vite forwards `/bubble/*` to `https://proxy.testnet.bubble.sodalabs.xyz`
  (override with `BUBBLE_PROXY_TARGET`).
- `VITE_*` values end up in the page bundle. Use a throwaway key with testnet funds only, and do not deploy this app
  with a key set.
- After changing the widget package, rebuild it (`pnpm --filter @goodwidget/private-transfers-widget build`, or run
  `pnpm dev` in that package for watch mode); the app imports its `dist`.
