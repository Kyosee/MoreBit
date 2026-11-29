// uni.preloadPage otherwise loads the module without resolving its Vue async wrapper.
// Keep the current page visible until that same wrapper is ready to render.
import type { Plugin } from 'vite'
export function readyPagesPlugin(): Plugin {
  return {
    name: 'morebit:ready-pages',
    enforce: 'post',
    transform(code, id) {
      if (!id.endsWith('/pages-json-js') || !code.includes('__uniRoutes')) return
      return {
        code: code.replace(/loader: (\w+)Loader,/g, 'loader: $1.__asyncLoader,'),
        map: null,
      }
    },
  }
}
