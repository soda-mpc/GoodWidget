import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The Bubble proxy sends no CORS headers, so the browser calls /bubble on this origin and Vite forwards it.
const BUBBLE_PROXY_TARGET = process.env.BUBBLE_PROXY_TARGET ?? 'https://proxy.testnet.bubble.sodalabs.xyz'
const bubbleProxy = {
  '/bubble': {
    target: BUBBLE_PROXY_TARGET,
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/bubble/, ''),
  },
}

export default defineConfig({
  plugins: [react()],
  define: {
    global: 'globalThis',
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'development'),
    'process.env.TAMAGUI_TARGET': JSON.stringify('web'),
  },
  resolve: {
    alias: {
      'react-native': 'react-native-web',
    },
  },
  server: { proxy: bubbleProxy },
  preview: { proxy: bubbleProxy },
  optimizeDeps: {
    esbuildOptions: {
      resolveExtensions: [
        '.web.js', '.web.jsx', '.web.ts', '.web.tsx', '.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json',
      ],
      loader: { '.js': 'jsx' },
    },
  },
})
