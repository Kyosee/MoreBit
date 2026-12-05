import { t } from './i18n.ts'
import { ref } from 'vue'
import { money, valuation, type Ledger } from './finance.ts'
import { creditCardStatement } from './accounts.ts'
import { debtSummary } from './debts.ts'
import { dueRecurring, recurringCycleLabel } from './recurring.ts'
import { payments } from './payments.ts'

export type ReminderItem = {
  id: string
  kind: 'debt' | 'credit' | 'asset' | 'salary' | 'recurring' | 'payment'
  title: string
  detail: string
  urgency: 'overdue' | 'today' | 'soon'
  route: string
  routeArgs?: Record<string, string>
}

export function collectDueReminders(data: Ledger, today: string): ReminderItem[] {
  const cur = data.preferences.currency || 'CNY'
  const fmt = (cents: number) => money(cents, cur)
  const list: ReminderItem[] = []
  const debts = debtSummary(data, today)
  for (const row of debts.dueList) {
    if (row.daysLeft > 7) continue
    list.push({
      id: 'debt:' + row.debt.id,
      kind: 'debt',
      title: t('{name} 待还 {1}', { name: t(row.debt.name), '1': fmt(row.remaining) }),
      detail: row.daysLeft < 0 ? t('已逾期 {0} 天', { '0': Math.abs(row.daysLeft) }) : row.daysLeft === 0 ? t('今天还款日') : t('{daysLeft} 天后还款（{due}）', { daysLeft: row.daysLeft, due: row.due }),
      urgency: row.daysLeft < 0 ? 'overdue' : row.daysLeft === 0 ? 'today' : 'soon',
      route: 'debts',
    })
  }

  for (const account of data.accounts ?? []) {
    if (account.archived || account.kind !== 'credit') continue
    const stmt = creditCardStatement(data, account, today)
    if (!stmt || stmt.statementRemaining <= 0 || stmt.daysUntilDue > 7) continue
    list.push({
      id: 'credit:' + account.id,
      kind: 'credit',
      title: t('{name} 本期账单待还 {1}', { name: t(account.name), '1': fmt(stmt.statementRemaining) }),
      detail: stmt.daysUntilDue < 0 ? t('已逾期 {0} 天', { '0': Math.abs(stmt.daysUntilDue) }) : stmt.daysUntilDue === 0 ? t('今天还款日') : t('{daysUntilDue} 天后到期（{dueDate}）', { daysUntilDue: stmt.daysUntilDue, dueDate: stmt.dueDate }),
      urgency: stmt.daysUntilDue < 0 ? 'overdue' : stmt.daysUntilDue === 0 ? 'today' : 'soon',
      route: 'accounts',
    })
  }

  for (const asset of data.holdings) {
    if (asset.status === 'matured') continue
    const info = valuation(asset, today)
    if (!info.alert && !(asset.end && asset.end <= today)) continue
    const daysLeft = info.daysLeft ?? 0
    list.push({
      id: 'asset:' + asset.id,
      kind: 'asset',
      title: t('{name} {1}', { name: t(asset.name), '1': (daysLeft <= 0 ? t('已到期') : t('{daysLeft} 天后到期', { daysLeft: daysLeft })) }),
      detail: t('到期日 {end} · 请及时核对或续存', { end: asset.end }),
      urgency: daysLeft < 0 ? 'overdue' : daysLeft === 0 ? 'today' : 'soon',
      route: 'holding',
      routeArgs: { id: asset.id },
    })
  }

  const recurring = dueRecurring(data, today)
  recurring.items = recurring.items.filter(item => !item.recorded)
  if (recurring.salary) {
    list.push({
      id: 'salary:' + recurring.salary.month,
      kind: 'salary',
      title: t('本月工资待确认到账 {0}', { '0': fmt(recurring.salary.cents) }),
      detail: t('计划发薪日 {date}', { date: recurring.salary.date }),
      urgency: recurring.salary.date < today ? 'overdue' : 'today',
      route: 'budget',
    })
  }
  for (const item of recurring.items) {
    list.push({
      id: 'recurring:' + item.id,
      kind: 'recurring',
      title: t('周期账单待入账：{name}', { name: t(item.name) }),
      detail: `${recurringCycleLabel(item)} · ${fmt(item.cents)}`,
      urgency: 'today',
      route: 'budget',
    })
  }

  for (const row of payments(data, today, today)) {
    if (row.due > today || row.remaining <= 0) continue
    list.push({
      id: `payment:${row.asset.id}:${row.due}`,
      kind: 'payment',
      title: t('{name} 付息待核对', { name: t(row.asset.name) }),
      detail: t('计划付息 {due} · 预计 {1}', { due: row.due, '1': fmt(row.remaining) }),
      urgency: row.due < today ? 'overdue' : 'today',
      route: 'receipt',
      routeArgs: { id: row.asset.id, from: row.from, to: row.due },
    })
  }

  return list
}

const REMINDER_ENABLED_KEY = 'morebit.reminders.v1'
const REMINDER_LAST_DAY_KEY = 'morebit.reminders.lastDay.v1'

function readEnabled(): boolean {
  try { return uni.getStorageSync(REMINDER_ENABLED_KEY) === true } catch { return false }
}

export const remindersEnabled = ref(readEnabled())

export function setRemindersEnabled(value: boolean) {
  try { uni.setStorageSync(REMINDER_ENABLED_KEY, value) } catch { /* ignore */ }
  remindersEnabled.value = value
}

export async function requestNotificationPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (typeof globalThis.Notification === 'undefined') return 'unsupported'
  if (globalThis.Notification.permission === 'granted') return 'granted'
  try {
    const result = await globalThis.Notification.requestPermission()
    return result === 'granted' ? 'granted' : 'denied'
  } catch {
    return 'unsupported'
  }
}

export function sendLocalReminders(data: Ledger, today: string): number {
  if (!remindersEnabled.value) return 0
  if (typeof globalThis.Notification === 'undefined' || globalThis.Notification.permission !== 'granted') return 0
  try {
    if (uni.getStorageSync(REMINDER_LAST_DAY_KEY) === today) return 0
  } catch { /* ignore */ }
  const items = collectDueReminders(data, today)
  if (!items.length) return 0
  const headline = items.length === 1 ? items[0].title : t('余点今日有 {count} 项待办提醒', { count: items.length })
  const body = items.slice(0, 3).map(item => t('{title}（{detail}）', { title: item.title, detail: item.detail })).join('\n')
  try {
    new globalThis.Notification(headline, { body })
    uni.setStorageSync(REMINDER_LAST_DAY_KEY, today)
    return items.length
  } catch {
    return 0
  }
}
