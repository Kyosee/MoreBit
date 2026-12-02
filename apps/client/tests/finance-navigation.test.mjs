import test from 'node:test'
import assert from 'node:assert/strict'
import { createMemoryHistory, createRouter } from 'vue-router'
import pages from '../src/pages.json' with { type: 'json' }
import { prepareNavigation } from '../src/domain/navigation.ts'

test('旧游戏收藏在首次打开和账本内跳转时都返回总览', async t => {
  const overview = '/pages/overview/index'
  const ledger = '/pages/ledger/index'
  const router = createRouter({
    history: createMemoryHistory(),
    routes: pages.pages.map(page => ({ path: '/' + page.path, component: {} })),
  })
  t.after(() => { delete globalThis.uni })
  globalThis.uni = { preloadPage: ({ success }) => success() }

  // H5 can resolve a bookmarked URL before the app installs its navigation guard.
  await router.push('/pages/realm/index')
  await new Promise((resolve, reject) => {
    const remove = router.afterEach((to, from, failure) => {
      remove()
      if (failure) reject(failure)
      else resolve(to)
    })
    prepareNavigation(router)
  })
  assert.equal(router.currentRoute.value.path, overview)
  for (const oldPage of ['street', 'storm']) {
    await router.push(ledger)
    assert.equal(router.currentRoute.value.path, ledger)
    await router.push(`/pages/${oldPage}/index`)
    assert.equal(router.currentRoute.value.path, overview)
  }
})
