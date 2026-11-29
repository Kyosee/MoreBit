import { day, valuation, type DebtItem, type Entry, type Ledger, type RepaymentRecord } from './finance.ts'
import { saveEntry } from './bookkeeping.ts'

const pad = (value: number) => String(value).padStart(2, '0')
const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
/** A due day of 31 means the last day of shorter months. */
export const debtDueDate = (month: string, dueDay: number) => `${month}-${pad(Math.min(dueDay, lastDay(month)))}`
export const repayCategory = '还款'

export function debtSummary(data: Ledger, today: string) {
  const month = today.slice(0, 7), debts = data.debts ?? []
  const active = debts.filter(debt => debt.active && debt.remainingCents > 0)
  const dueList = active.map(debt => {
    const paid = debt.records.filter(record => record.date.startsWith(month)).reduce((sum, record) => sum + record.amount, 0)
    const due = debtDueDate(month, debt.dueDay)
    const expected = Math.min(debt.remainingCents + paid, debt.monthlyCents || debt.remainingCents + paid)
    return { debt, due, daysLeft: day(due) - day(today), paid, expected, remaining: Math.max(0, expected - paid) }
  }).filter(row => row.remaining > 0).sort((a, b) => a.due.localeCompare(b.due))
  const monthPaid = debts.reduce((sum, debt) => sum + debt.records.filter(record => record.date.startsWith(month)).reduce((s, record) => s + record.amount, 0), 0)
  const totalRemaining = active.reduce((sum, debt) => sum + debt.remainingCents, 0)
  const assets = data.holdings.filter(asset => asset.start <= today).reduce((sum, asset) => sum + valuation(asset, today).value, 0)
  return { totalRemaining, activeCount: active.length, monthDue: dueList.reduce((sum, row) => sum + row.remaining, 0) + monthPaid, monthPaid, dueList,
    overdue: dueList.filter(row => row.daysLeft < 0), assets, netWorth: assets - totalRemaining }
}

export function saveDebt(data: Ledger, item: DebtItem) {
  const name = item.name.trim(), institution = item.institution.trim(), note = item.note.trim()
  const money = (value: number) => Number.isSafeInteger(value) && value >= 0 && value < 1e13
  if (!name || name.length > 60) throw Error('请填写还款名称')
  if (!institution || institution.length > 60) throw Error('请填写机构或对象')
  if (!money(item.totalCents) || item.totalCents <= 0) throw Error('请输入应还总额')
  if (!money(item.remainingCents) || item.remainingCents > item.totalCents) throw Error('剩余待还不能超过应还总额')
  if (!money(item.monthlyCents)) throw Error('请输入有效的每期还款额')
  if (!Number.isInteger(item.totalPeriods) || item.totalPeriods < 0 || item.totalPeriods > 600 || !Number.isInteger(item.paidPeriods) || item.paidPeriods < 0 || item.paidPeriods > item.totalPeriods) throw Error('请检查还款期数')
  if (!Number.isInteger(item.dueDay) || item.dueDay < 1 || item.dueDay > 31) throw Error('还款日为 1 至 31')
  if (!Number.isFinite(item.apr) || item.apr < 0 || item.apr > 100) throw Error('年化利率为 0 至 100')
  if (note.length > 120) throw Error('备注最多 120 个字')
  const list = (data.debts ??= [])
  const index = list.findIndex(debt => debt.id === item.id)
  const record: DebtItem = { ...item, name, institution, note, active: item.remainingCents > 0 && item.active, records: index >= 0 ? list[index].records : item.records ?? [] }
  if (index < 0) list.push(record)
  else list[index] = record
}

export function deleteDebt(data: Ledger, id: string) {
  const debt = (data.debts ?? []).find(item => item.id === id)
  if (!debt) return
  const linked = new Set(debt.records.map(record => record.entryId).filter(Boolean))
  data.entries = data.entries.filter(entry => !linked.has(entry.id))
  data.debts = (data.debts ?? []).filter(item => item.id !== id)
}

export function recordRepayment(data: Ledger, debtId: string, options: { id: string; date: string; amount: number; note?: string; bookEntry?: boolean; entryId?: string }, today: string): { settled: boolean; record: RepaymentRecord } {
  const debt = (data.debts ?? []).find(item => item.id === debtId)
  if (!debt) throw Error('该笔还款已移除')
  if (!debt.active || debt.remainingCents <= 0) throw Error('这笔还款已经结清')
  if (!Number.isFinite(day(options.date)) || options.date > today) throw Error('请选择今天或之前的还款日')
  if (!Number.isSafeInteger(options.amount) || options.amount <= 0 || options.amount >= 1e13) throw Error('请输入有效的还款金额')
  if (options.amount > debt.remainingCents) throw Error('还款金额超过剩余待还')
  if (debt.records.some(record => record.id === options.id)) throw Error('这笔还款已登记')
  const record: RepaymentRecord = { id: options.id, date: options.date, amount: options.amount, note: (options.note ?? '').trim().slice(0, 120) }
  if (options.bookEntry !== false) {
    const entry: Entry = { id: options.entryId || 'repay-' + options.id, date: options.date, cents: options.amount, flow: 'fixed', category: repayCategory, note: debt.name }
    saveEntry(data, entry, today)
    record.entryId = entry.id
  }
  debt.remainingCents -= options.amount
  if (debt.totalPeriods > 0 && debt.monthlyCents > 0 && options.amount >= debt.monthlyCents) { debt.paidPeriods = Math.min(debt.totalPeriods, debt.paidPeriods + 1); record.period = debt.paidPeriods }
  debt.records.push(record)
  const settled = debt.remainingCents === 0
  if (settled) { debt.active = false; if (debt.totalPeriods) debt.paidPeriods = debt.totalPeriods }
  return { settled, record }
}

export function deleteRepayment(data: Ledger, debtId: string, recordId: string) {
  const debt = (data.debts ?? []).find(item => item.id === debtId)
  const record = debt?.records.find(item => item.id === recordId)
  if (!debt || !record) throw Error('该还款记录已移除')
  debt.records = debt.records.filter(item => item.id !== recordId)
  debt.remainingCents += record.amount
  if (record.period) debt.paidPeriods = Math.max(0, record.period - 1)
  else if (debt.totalPeriods) debt.paidPeriods = Math.min(debt.paidPeriods, debt.totalPeriods)
  if (debt.totalPeriods && debt.remainingCents > 0) debt.paidPeriods = Math.min(debt.paidPeriods, debt.totalPeriods - 1)
  debt.active = debt.remainingCents > 0
  if (record.entryId) data.entries = data.entries.filter(entry => entry.id !== record.entryId)
}
