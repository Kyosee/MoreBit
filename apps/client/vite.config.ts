import { defineConfig } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'
import { readyPagesPlugin } from './scripts/ready-pages'

export default defineConfig({
  base: './',
  plugins: [uni(),readyPagesPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
})
