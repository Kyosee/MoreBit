import { defineConfig } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'
import { wechatArtPlugin } from './scripts/wechat-art.mjs'

export default defineConfig({
  base: './',
  plugins: [uni(),wechatArtPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
})
