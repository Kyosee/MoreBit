// Chinese values listed in page arrays (tabs, filters, chips). Pages keep them as stable keys and
// show them through t(), so each one needs an English name.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const src = new URL('../../src/', import.meta.url).pathname.replace(/^\/(\w:)/, '$1')
const han = /[㐀-鿿]/
const vueFiles = (dir = src) => readdirSync(dir).flatMap(name => {
  const path = join(dir, name)
  if (statSync(path).isDirectory()) return name === 'locale' || name === 'static' ? [] : vueFiles(path)
  return name.endsWith('.vue') ? [path] : []
})

export function loopValues() {
  const values = new Set()
  for (const file of vueFiles()) {
    const text = readFileSync(file, 'utf8')
    for (const m of text.matchAll(/\[\s*'[^'\n]*'(?:\s*,\s*'[^'\n]*')*\s*\]/g)) {
      for (const item of m[0].matchAll(/'([^'\n]*)'/g)) if (han.test(item[1])) values.add(item[1])
    }
  }
  return [...values]
}
