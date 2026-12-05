import { currentLocale, t } from './i18n.ts'
import { day, moveDays, type Entry, type Flow, type Ledger, type RecurringItem } from './finance.ts'
import { saveEntry, salaryEntries } from './bookkeeping.ts'

const pad = (value: number) => String(value).padStart(2, '0')
const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
const weekdayNames = { 'zh-CN': ['一', '二', '三', '四', '五', '六', '日'], en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] }
/** A due day of 31 means the last day of shorter months. */
export const dueDate = (month: string, dayOfMonth: number) => `${month}-${pad(Math.min(dayOfMonth, lastDay(month)))}`

export function recurringCycleLabel(item: Pick<RecurringItem, 'interval' | 'dayOfMonth' | 'monthOfYear'>): string {
  const interval = item.interval ?? 'monthly'
  if (interval === 'weekly') {
    const wd = ((Math.max(1, item.dayOfMonth) - 1) % 7)
    return t('每周{0}', { '0': weekdayNames[currentLocale()][wd] })
  }
  if (interval === 'yearly') {
    return t('每年 {0} 月 {dayOfMonth} 日', { '0': item.monthOfYear ?? 1, dayOfMonth: item.dayOfMonth })
  }
  return t('每月 {dayOfMonth} 日', { dayOfMonth: item.dayOfMonth })
}

export function isBookedInCurrentCycle(item: RecurringItem, today: string): boolean {
  const month = today.slice(0, 7)
  const interval = item.interval ?? 'monthly'
  if (interval === 'weekly') {
    return Boolean(item.lastBookedDate && day(today) - day(item.lastBookedDate) < 7)
  }
  if (interval === 'yearly') {
    return item.lastBookedMonth?.slice(0, 4) === month.slice(0, 4)
  }
  return item.lastBookedMonth === month
}

function isDue(item: RecurringItem, today: string): boolean {
  if (!item.enabled) return false
  const month = today.slice(0, 7)
  const interval = item.interval ?? 'monthly'
  if (interval === 'weekly') {
    if (item.lastBookedDate && day(today) - day(item.lastBookedDate) < 7) return false
    const wd = ((new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1
    const targetWd = ((item.dayOfMonth - 1) % 7) + 1
    return wd >= targetWd
  }
  if (interval === 'yearly') {
    if (item.lastBookedMonth && item.lastBookedMonth.slice(0, 4) === month.slice(0, 4)) return false
    const targetMonth = `${month.slice(0, 4)}-${pad(item.monthOfYear ?? 1)}`
    if (month < targetMonth) return false
    return dueDate(targetMonth, item.dayOfMonth) <= today
  }
  return item.lastBookedMonth !== month && dueDate(month, item.dayOfMonth) <= today
}

const spending = (flow: string) => flow === 'expense' || flow === 'fixed'
const earning = (flow: string) => flow === 'income' || flow === 'salary'

/** An entry for the same category already recorded in this cycle, such as rent typed in 记一笔. */
export function recordedInCycle(data: Ledger, item: RecurringItem, today: string): Entry | undefined {
  const interval = item.interval ?? 'monthly'
  const from = interval === 'weekly' ? moveDays(today, -6) : interval === 'yearly' ? today.slice(0, 4) + '-01-01' : today.slice(0, 7) + '-01'
  const sameKind = (flow: string) => flow === item.flow || spending(flow) && spending(item.flow) || earning(flow) && earning(item.flow)
  for (let index = data.entries.length - 1; index >= 0; index--) {
    const entry = data.entries[index]
    if (entry.category === item.category && sameKind(entry.flow) && entry.date >= from && entry.date <= today) return entry
  }
  return undefined
}

/** Marks this cycle as recorded without adding another entry. */
export function markRecurringBooked(data: Ledger, id: string, today: string) {
  const item = (data.recurring ?? []).find(row => row.id === id)
  if (!item) throw Error(t('该账单模板已移除'))
  item.lastBookedDate = today
  if ((item.interval ?? 'monthly') !== 'weekly') item.lastBookedMonth = today.slice(0, 7)
}

/** Due items; `recorded` is an entry already in this cycle, so the item should be confirmed rather than booked again. */
export function dueRecurring(data: Ledger, today: string) {
  const month = today.slice(0, 7)
  const items = (data.recurring ?? []).filter(item => isDue(item, today)).map(item => ({ ...item, recorded: recordedInCycle(data, item, today) }))
  const plan = data.plans.find(item => item.id === month)
  const salary = plan && plan.salary > 0 && dueDate(month, plan.payday) <= today
    && !salaryEntries(data, month).length && !data.entries.some(entry => entry.id === 'salary-' + month)
    ? { month, cents: plan.salary, date: dueDate(month, plan.payday) } : null
  return { items, salary }
}

export function saveRecurring(data: Ledger, item: RecurringItem) {
  const name = item.name.trim(), category = item.category.trim(), note = item.note.trim()
  if (!name || name.length > 60) throw Error(t('请填写账单名称'))
  if (!Number.isSafeInteger(item.cents) || item.cents <= 0 || item.cents >= 1e13) throw Error(t('请输入有效金额'))
  if (!category || category.length > 60 || note.length > 120) throw Error(t('请填写有效的分类和备注'))
  if (!Number.isInteger(item.dayOfMonth) || item.dayOfMonth < 1 || item.dayOfMonth > 31) throw Error(t('扣款日为 1 至 31'))
  if (item.interval === 'weekly' && item.dayOfMonth > 7) throw Error(t('每周扣款日应为 1（周一）至 7（周日）'))
  if (item.monthOfYear !== undefined && (!Number.isInteger(item.monthOfYear) || item.monthOfYear < 1 || item.monthOfYear > 12)) throw Error(t('每年扣款月份应为 1 至 12'))
  if (!['expense', 'fixed', 'income', 'salary', 'refund'].includes(item.flow)) throw Error(t('请选择收支类型'))
  const list = (data.recurring ??= [])
  const record: RecurringItem = { ...item, name, category, note }
  if (record.interval !== 'yearly') delete record.monthOfYear
  else record.monthOfYear = record.monthOfYear ?? 1
  if (!record.accountId) delete record.accountId
  const index = list.findIndex(row => row.id === item.id)
  if (index < 0) list.push(record)
  else list[index] = { ...record, lastBookedMonth: list[index].lastBookedMonth, lastBookedDate: list[index].lastBookedDate }
}

export function deleteRecurring(data: Ledger, id: string) {
  data.recurring = (data.recurring ?? []).filter(item => item.id !== id)
}

export function toggleRecurring(data: Ledger, id: string) {
  const item = (data.recurring ?? []).find(row => row.id === id)
  if (!item) throw Error(t('该账单模板已移除'))
  item.enabled = !item.enabled
}

/** Books the template once per cycle; a repeated call fails instead of duplicating the entry. */
export function bookRecurring(data: Ledger, id: string, today: string, entryId: string): Entry {
  const item = (data.recurring ?? []).find(row => row.id === id)
  if (!item) throw Error(t('该账单模板已移除'))
  const month = today.slice(0, 7)
  const interval = item.interval ?? 'monthly'
  if (interval === 'weekly') {
    if (item.lastBookedDate && day(today) - day(item.lastBookedDate) < 7) throw Error(t('本周已入账'))
  } else if (interval === 'yearly') {
    if (item.lastBookedMonth?.slice(0, 4) === month.slice(0, 4)) throw Error(t('今年已入账'))
  } else if (item.lastBookedMonth === month) {
    throw Error(t('本月已入账'))
  }
  const targetMonth = interval === 'yearly' ? `${month.slice(0, 4)}-${pad(item.monthOfYear ?? 1)}` : month
  const date = interval === 'weekly' ? today : dueDate(targetMonth, item.dayOfMonth)
  const activeAccounts = new Set((data.accounts ?? []).filter(a => !a.archived).map(a => a.id))
  const resolvedAccountId = item.accountId && activeAccounts.has(item.accountId)
    ? item.accountId
    : (data.preferences.defaultAccountId && activeAccounts.has(data.preferences.defaultAccountId) ? data.preferences.defaultAccountId : undefined)
  const entry: Entry = {
    id: entryId,
    date: date <= today ? date : today,
    cents: item.cents,
    flow: item.flow as Flow,
    category: item.category,
    note: item.note || item.name,
    ...(resolvedAccountId ? { accountId: resolvedAccountId } : {}),
  }
  saveEntry(data, entry, today)
  item.lastBookedDate = today
  if (interval !== 'weekly') item.lastBookedMonth = month
  return entry
}

export function autoBookDueRecurring(data: Ledger, today: string, newId: () => string): Entry[] {
  const booked: Entry[] = []
  for (const item of data.recurring ?? []) {
    if (!item.autoBook || !isDue(item, today)) continue
    // Already recorded by hand this cycle: mark it instead of adding a duplicate.
    if (recordedInCycle(data, item, today)) { markRecurringBooked(data, item.id, today); continue }
    try {
      booked.push(bookRecurring(data, item.id, today, newId()))
    } catch { /* ignore already booked */ }
  }
  return booked
}
