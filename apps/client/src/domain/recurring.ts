import { type Entry, type Flow, type Ledger, type RecurringItem } from './finance.ts'
import { saveEntry, salaryEntries } from './bookkeeping.ts'

const pad = (value: number) => String(value).padStart(2, '0')
const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
/** A due day of 31 means the last day of shorter months. */
export const dueDate = (month: string, dayOfMonth: number) => `${month}-${pad(Math.min(dayOfMonth, lastDay(month)))}`

export function dueRecurring(data: Ledger, today: string) {
  const month = today.slice(0, 7)
  const items = (data.recurring ?? []).filter(item => item.enabled && item.lastBookedMonth !== month && dueDate(month, item.dayOfMonth) <= today)
  const plan = data.plans.find(item => item.id === month)
  const salary = plan && plan.salary > 0 && dueDate(month, plan.payday) <= today
    && !salaryEntries(data, month).length && !data.entries.some(entry => entry.id === 'salary-' + month)
    ? { month, cents: plan.salary, date: dueDate(month, plan.payday) } : null
  return { items, salary }
}

export function saveRecurring(data: Ledger, item: RecurringItem) {
  const name = item.name.trim(), category = item.category.trim(), note = item.note.trim()
  if (!name || name.length > 60) throw Error('请填写账单名称')
  if (!Number.isSafeInteger(item.cents) || item.cents <= 0 || item.cents >= 1e13) throw Error('请输入有效金额')
  if (!category || category.length > 60 || note.length > 120) throw Error('请填写有效的分类和备注')
  if (!Number.isInteger(item.dayOfMonth) || item.dayOfMonth < 1 || item.dayOfMonth > 31) throw Error('扣款日为 1 至 31')
  if (!['expense', 'fixed', 'income', 'salary', 'refund'].includes(item.flow)) throw Error('请选择收支类型')
  const list = (data.recurring ??= [])
  const record: RecurringItem = { ...item, name, category, note }
  const index = list.findIndex(row => row.id === item.id)
  if (index < 0) list.push(record)
  else list[index] = { ...record, lastBookedMonth: list[index].lastBookedMonth }
}

export function deleteRecurring(data: Ledger, id: string) {
  data.recurring = (data.recurring ?? []).filter(item => item.id !== id)
}

export function toggleRecurring(data: Ledger, id: string) {
  const item = (data.recurring ?? []).find(row => row.id === id)
  if (!item) throw Error('该账单模板已移除')
  item.enabled = !item.enabled
}

/** Books the template once per month; a repeated call fails instead of duplicating the entry. */
export function bookRecurring(data: Ledger, id: string, today: string, entryId: string): Entry {
  const item = (data.recurring ?? []).find(row => row.id === id)
  if (!item) throw Error('该账单模板已移除')
  const month = today.slice(0, 7)
  if (item.lastBookedMonth === month) throw Error('本月已入账')
  const date = dueDate(month, item.dayOfMonth)
  const entry: Entry = { id: entryId, date: date <= today ? date : today, cents: item.cents, flow: item.flow as Flow, category: item.category, note: item.note || item.name }
  saveEntry(data, entry, today)
  item.lastBookedMonth = month
  return entry
}
