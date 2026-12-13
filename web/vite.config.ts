import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// manifest 是主包体积统计的唯一数据来源：只有能列出「入口 chunk 的静态 import 图」，
// 才能把「首屏主包」和「懒加载 chunk」区分开。
export default defineConfig({
  plugins: [react()],
  build: {
    manifest: true,
    sourcemap: false,
    reportCompressedSize: false,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    css: false,
  },
})
