import { existsSync, readFileSync, readdirSync } from 'node:fs'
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

function ocrRuntimePlugin(): Plugin {
  const names = ['paddle-worker.js', 'ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']
  const sdkAssets=clientDir+'node_modules/@paddleocr/paddleocr-js/dist/assets/'
  const workerFile=readdirSync(sdkAssets).find(name=>/^worker-entry-.+\.js$/.test(name))!
  const bytes = (name: string) => readFileSync(name==='paddle-worker.js'?sdkAssets+workerFile:clientDir + 'node_modules/onnxruntime-web/dist/' + name)
  return {
    name: 'morebit:local-ocr-runtime',
    outputOptions(options) {
      const naming=options.chunkFileNames
      return {...options,chunkFileNames:chunk=>{
        // uni-app names external lazy chunks "..-node_modules-..."; Rollup then emits a bare import.
        const name=typeof naming==='function'?naming(chunk):naming||'assets/[name]-[hash].js'
        return name.replace(/(^|\/)\.\.-/g,'$1vendor-')
      }}
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = (req.url || '').split('?')[0].split('/ocr-runtime/')[1]
        if (!names.includes(name)) return next()
        res.setHeader('Content-Type', name.endsWith('.wasm') ? 'application/wasm' : 'text/javascript')
        res.end(bytes(name))
      })
    },
    generateBundle() { for (const name of names) this.emitFile({type:'asset',fileName:'ocr-runtime/'+name,source:bytes(name)}) },
  }
}

// In worker mode the SDK page entry only posts images to ocr-runtime/paddle-worker.js, yet it
// statically imports OpenCV and ONNX Runtime. OpenCV builds functions with `new Function`, which
// the app CSP blocks, so the import failed in the Tauri apps. Stub both for the page bundle and
// skip the SDK's own worker copy; this also keeps ~48 MB of duplicate files out of the build.
function ocrPageBundlePlugin(): Plugin {
  const sdkEntry = /@paddleocr[\\/]paddleocr-js[\\/]dist[\\/]index\.mjs$/
  const stub = '\0morebit-ocr-worker-only'
  const defaultWorker = 'new URL("./assets/worker-entry-C9UNuyOJ.js", import.meta.url)'
  return {
    name: 'morebit:ocr-page-bundle',
    enforce: 'pre',
    apply: 'build',
    resolveId(source, importer) {
      if (importer && sdkEntry.test(importer) && (source === '@techstark/opencv-js' || source === 'onnxruntime-web')) return stub
    },
    load(id) { if (id === stub) return 'export default {}' },
    transform(code, id) {
      if (!sdkEntry.test(id)) return
      if (!code.includes(defaultWorker)) this.error('PaddleOCR SDK changed: review ocrPageBundlePlugin before upgrading')
      return code.replace(defaultWorker, '(() => { throw Error("OCR worker is created by asset-ocr.ts") })()')
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [uni(), readyPagesPlugin(), ...(process.env.UNI_PLATFORM === 'h5' ? [pwaFilesPlugin(), ocrRuntimePlugin(), ocrPageBundlePlugin()] : [])],
  worker: { format: 'es' },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
})
