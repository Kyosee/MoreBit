// Chinese messages the desktop shell returns. The client shows them through t(), so each needs English.
import { readFileSync, readdirSync } from 'node:fs'

const dir = new URL('../../../desktop/src-tauri/src/', import.meta.url)

export function nativeMessages() {
  const messages = new Set()
  for (const name of readdirSync(dir).filter(file => file.endsWith('.rs'))) {
    const code = readFileSync(new URL(name, dir), 'utf8').split('#[cfg(test)]')[0]
    for (const m of code.matchAll(/"((?:[^"\\\n]|\\.)*[一-鿿](?:[^"\\\n]|\\.)*)"/g)) messages.add(m[1])
  }
  return [...messages]
}
