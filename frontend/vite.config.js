import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

const r = p => fileURLToPath(new URL(p, import.meta.url))

// 构建产物直接输出到 Spring Boot 静态资源目录（public/ 下的 debug.html、favicon.svg 会一并拷入）
export default defineConfig({
  base: './',
  plugins: [vue()],
  resolve: {
    alias: { '@': r('./src') }
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8080' }
  },
  build: {
    outDir: r('../src/main/resources/static'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {
        index: r('./index.html'),
        admin: r('./admin.html')
      }
    }
  }
})
