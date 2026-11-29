import type { Ledger } from './finance.ts'
import type { Change, Remote, SyncResult } from './webdav.ts'
export const collections = ['entries', 'holdings', 'wishes', 'plans'] as const
export type SyncState = { ledger: Ledger; versions: Record<string, number>; pending: Record<string, Change>; conflicts: Record<string, Remote>; cursor: number }
export function flatten(data: Ledger) {
  const rows = new Map<string, any>()
  for (const name of collections) for (const item of data[name]) rows.set(`${name}/${item.id}`, item)
  for (const item of data.recurring ?? []) rows.set(`recurring/${item.id}`, item)
  for (const item of data.debts ?? []) rows.set(`debts/${item.id}`, item)
  for (const date of data.zeroDays) rows.set(`days/${date}`, date)
  rows.set('prefs/mode', data.preferences.mode)
  return rows
}
export function applyRow(target: Ledger, row: Remote) {
  const [group, id] = row.key.split('/')
  if (group === 'days') {
    target.zeroDays = target.zeroDays.filter(date => date !== id)
    if (row.value !== null) target.zeroDays.push(id)
  } else if (group === 'prefs' && Object.hasOwn(target.preferences, id)) {
    if (row.value !== null) Object.assign(target.preferences, { [id]: row.value })
  } else if (group === 'recurring' || group === 'debts') {
    const list: { id: string }[] = group === 'recurring' ? (target.recurring ??= []) : (target.debts ??= [])
    const position = list.findIndex(item => item.id === id)
    if (position >= 0) {
      if (row.value === null) list.splice(position, 1)
      else list.splice(position, 1, row.value)
    } else if (row.value !== null) list.push(row.value)
  } else if (collections.includes(group as typeof collections[number])) {
    const list: { id: string }[] = target[group as typeof collections[number]]
    const position = list.findIndex(item => item.id === id)
    if (position >= 0) {
      if (row.value === null) list.splice(position, 1)
      else list.splice(position, 1, row.value)
    } else if (row.value !== null) list.push(row.value)
  }
}
export function reconcileDav(next: SyncState, result: SyncResult, batch: Change[]) {
  const sent = new Map(batch.map(change => [change.key, change]))
  for (const accepted of result.accepted) {
    const pending = next.pending[accepted.key]
    if (!pending) continue
    if (pending.opId === accepted.opId) delete next.pending[accepted.key]
    else if (sent.get(accepted.key)?.opId === accepted.opId) pending.base = accepted.version
  }
  for (const remote of result.document.records) {
    if (remote.version <= (next.versions[remote.key] ?? 0)) continue
    const pending = next.pending[remote.key]
    if (!pending) applyRow(next.ledger, remote)
    else if (pending.base < remote.version) next.conflicts[remote.key] = remote
    next.versions[remote.key] = remote.version
  }
  for (const remote of result.conflicts) {
    next.conflicts[remote.key] = remote
    next.versions[remote.key] = remote.version
  }
  next.cursor = result.document.revision
}
