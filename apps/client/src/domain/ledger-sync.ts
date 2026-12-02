import { isPausedGameRecord } from '../../../shared/ledger-validation.ts'
import type { Ledger, Preferences } from './finance.ts'
import type { Change, Remote, SyncResult } from './webdav.ts'
export const collections = ['entries', 'holdings', 'wishes', 'plans'] as const
export type SyncState = { ledger: Ledger; versions: Record<string, number>; pending: Record<string, Change>; conflicts: Record<string, Remote>; cursor: number }

const prefKeys: (keyof Preferences)[] = [
  'mode', 'afterSave', 'colorScheme', 'privacyMode', 'persona', 'hiddenGroups', 'pinnedCategories', 'onboarded',
  'defaultAccountId', 'defaultFlow', 'startPage', 'homeModules', 'currency', 'exchangeRates', 'monthRolloverTarget', 'monthRolloverWishId', 'monthRolloverHistory',
]

export function flatten(data: Ledger) {
  const rows = new Map<string, any>()
  for (const name of collections) for (const item of data[name]) rows.set(`${name}/${item.id}`, item)
  for (const item of data.recurring ?? []) rows.set(`recurring/${item.id}`, item)
  for (const item of data.debts ?? []) rows.set(`debts/${item.id}`, item)
  for (const item of data.accounts ?? []) rows.set(`accounts/${item.id}`, item)
  for (const item of data.snapshots ?? []) rows.set(`snapshots/${item.id}`, item)
  for (const item of data.templates ?? []) rows.set(`templates/${item.id}`, item)
  for (const item of data.rules ?? []) rows.set(`rules/${item.id}`, item)
  for (const item of data.inbox ?? []) rows.set(`inbox/${item.id}`, item)
  for (const item of data.categoryBudgets ?? []) rows.set(`budgets/${item.id}`, item)
  for (const date of data.zeroDays) rows.set(`days/${date}`, date)
  for (const k of prefKeys) {
    if (data.preferences[k] !== undefined) rows.set(`prefs/${k}`, data.preferences[k])
  }
  return rows
}

function listForGroup(target: Ledger, group: string): { id: string }[] | null {
  if (group === 'recurring') return (target.recurring ??= [])
  if (group === 'debts') return (target.debts ??= [])
  if (group === 'accounts') return (target.accounts ??= [])
  if (group === 'snapshots') return (target.snapshots ??= [])
  if (group === 'templates') return (target.templates ??= [])
  if (group === 'rules') return (target.rules ??= [])
  if (group === 'inbox') return (target.inbox ??= [])
  if (group === 'budgets') return (target.categoryBudgets ??= [])
  return null
}

export function applyRow(target: Ledger, row: Remote) {
  const [group, id] = row.key.split('/')
  if (group === 'days') {
    target.zeroDays = target.zeroDays.filter(date => date !== id)
    if (row.value !== null) target.zeroDays.push(id)
  } else if (group === 'prefs' && prefKeys.includes(id as keyof Preferences)) {
    if (row.value === null) {
      if (id !== 'mode') delete (target.preferences as Record<string, any>)[id]
    } else {
      Object.assign(target.preferences, { [id]: row.value })
    }
  } else {
    const dynamic = listForGroup(target, group)
    if (dynamic) {
      const position = dynamic.findIndex(item => item.id === id)
      if (position >= 0) {
        if (row.value === null) dynamic.splice(position, 1)
        else dynamic.splice(position, 1, row.value)
      } else if (row.value !== null) dynamic.push(row.value)
    } else if (collections.includes(group as typeof collections[number])) {
      const list: { id: string }[] = target[group as typeof collections[number]]
      const position = list.findIndex(item => item.id === id)
      if (position >= 0) {
        if (row.value === null) list.splice(position, 1)
        else list.splice(position, 1, row.value)
      } else if (row.value !== null) list.push(row.value)
    }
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
    if (isPausedGameRecord(remote.key)) continue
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
