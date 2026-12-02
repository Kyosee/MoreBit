import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import uni from '@dcloudio/vite-plugin-uni'
import { readyPagesPlugin } from './scripts/ready-pages'

const clientDir = fileURLToPath(new URL('.', import.meta.url))
const publicFile = (name: string) => readFileSync(clientDir + 'public/' + name, 'utf8')

// Precached only when present, because one missing file makes cache.addAll() fail.
const optionalShellFiles = ['icon.png', 'icon-192.png', 'icon-512.png', 'logo.png'].map(name => 'static/art/' + name)
function serviceWorkerSource(files: string[]) {
  const extra = optionalShellFiles.filter(file => existsSync(clientDir + 'src/' + file)).map(file => './' + file)
  extra.push(...files.filter(file => /^assets\/.+\.(js|css)$/.test(file)).map(file => './' + file))
  return publicFile('sw.js').replace(/const APP_SHELL = \[([^\]]*)\]/, (_, list) => `const APP_SHELL = [${list}${extra.map(file => `, '${file}'`).join('')}]`)
}

// uni-app uses src/ as the Vite root, so public/ is neither served nor copied. The H5 build
// gets the offline service worker and web manifest from here. Development serves a worker
// that removes itself, so cached modules never hide code changes.
const devServiceWorker = `self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('morebit-offline-')).map(key => caches.delete(key))))
    .then(() => self.registration.unregister())
))
`
function pwaFilesPlugin(): Plugin {
  return {
    name: 'morebit:pwa-files',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url || '').split('?')[0]
        const base = server.config.base || '/'
        if (path === base + 'sw.js') {
          res.setHeader('Content-Type', 'text/javascript; charset=utf-8')
          res.setHeader('Cache-Control', 'no-cache')
          res.end(devServiceWorker)
          return
        }
        if (path === base + 'manifest.webmanifest') {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8')
          res.end(publicFile('manifest.webmanifest'))
          return
        }
        next()
      })
    },
    generateBundle(_, bundle) {
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorkerSource(Object.keys(bundle)) })
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: publicFile('manifest.webmanifest') })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [uni(), readyPagesPlugin(), ...(process.env.UNI_PLATFORM === 'h5' ? [pwaFilesPlugin()] : [])],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
})
