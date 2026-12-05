import { t } from './i18n.ts'
import { day, type Ledger } from './finance.ts'
import { cashflow, categoryTotals, extractTagsFromNote, selectTransactions } from './bookkeeping.ts'

export type HeatmapDay = {
  date: string
  dayOfMonth: number
  spentCents: number
  count: number
  zeroDay: boolean
  level: 0 | 1 | 2 | 3 | 4
}

export type AnnualReport = {
  year: string
  income: number
  expense: number
  grossExpense: number
  refunds: number
  yieldIncome: number
  net: number
  savingsRate: number
  topCategories: { name: string; cents: number; count: number; percent: number }[]
  activeDays: number
  zeroDaysCount: number
  wishesCompleted: number
  debtsRepaidCents: number
  netWorthStartCents: number | null
  netWorthEndCents: number | null
  netWorthDeltaCents: number | null
  monthlyBars: { month: string; income: number; expense: number; net: number }[]
}

export function monthHeatmap(data: Ledger, month: string, today: string): HeatmapDay[] {
  const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
  const rows = selectTransactions(data, month, { through: today })
  const zeroSet = new Set(data.zeroDays)
  const spentMap = new Map<string, { spent: number; count: number }>()
  for (const row of rows) {
    const prev = spentMap.get(row.date) ?? { spent: 0, count: 0 }
    if (row.flow === 'expense' || row.flow === 'fixed') {
      if (row.reimburse !== 'pending') prev.spent += row.cents
    } else if (row.flow === 'refund') {
      prev.spent = Math.max(0, prev.spent - row.cents)
    }
    prev.count += 1
    spentMap.set(row.date, prev)
  }

  const positiveSpends = [...spentMap.values()].map(v => v.spent).filter(v => v > 0)
  const avg = positiveSpends.length ? positiveSpends.reduce((s, n) => s + n, 0) / positiveSpends.length : 10000

  const result: HeatmapDay[] = []
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`
    const stat = spentMap.get(date) ?? { spent: 0, count: 0 }
    const zeroDay = zeroSet.has(date)
    let level: 0 | 1 | 2 | 3 | 4 = 0
    if (stat.spent > 0) {
      const ratio = stat.spent / avg
      if (ratio >= 2) level = 4
      else if (ratio >= 1.2) level = 3
      else if (ratio >= 0.5) level = 2
      else level = 1
    }
    result.push({ date, dayOfMonth: d, spentCents: stat.spent, count: stat.count, zeroDay, level })
  }
  return result
}

export function buildAnnualReport(data: Ledger, year: string, today: string): AnnualReport {
  let income = 0
  let grossExpense = 0
  let refunds = 0
  let yieldIncome = 0
  const activeSet = new Set<string>()
  const yearTxRows: ReturnType<typeof selectTransactions> = []

  const monthlyBars = Array.from({ length: 12 }, (_, idx) => {
    const m = `${year}-${String(idx + 1).padStart(2, '0')}`
    const rows = selectTransactions(data, m, { through: today })
    yearTxRows.push(...rows)
    for (const r of rows) activeSet.add(r.date)
    const cf = cashflow(rows)
    income += cf.income
    grossExpense += cf.grossExpense
    refunds += cf.refunds
    yieldIncome += cf.yieldIncome
    return { month: m, income: cf.income, expense: cf.expense, net: cf.net }
  })

  for (const d of data.zeroDays) {
    if (d.startsWith(year) && d <= today) activeSet.add(d)
  }

  const expense = grossExpense - refunds
  const net = income - expense
  const savingsRate = income > 0 ? Math.max(-100, Math.min(100, Math.round((net / income) * 100))) : 0
  const topCategories = categoryTotals(yearTxRows, 'expense').slice(0, 6)
  const zeroDaysCount = data.zeroDays.filter(d => d.startsWith(year) && d <= today).length
  const wishesCompleted = data.wishes.filter(w => w.status === 'completed' && (w.completedDate ?? '').startsWith(year)).length
  const debtsRepaidCents = (data.debts ?? [])
    .flatMap(d => d.records)
    .filter(r => r.date.startsWith(year) && r.date <= today)
    .reduce((sum, r) => sum + r.amount, 0)

  const yearSnapshots = (data.snapshots ?? [])
    .filter(s => s.id.startsWith(year) && s.date <= today)
    .sort((a, b) => a.id.localeCompare(b.id))
  const netWorthStartCents = yearSnapshots.length ? yearSnapshots[0].netWorthCents : null
  const netWorthEndCents = yearSnapshots.length ? yearSnapshots[yearSnapshots.length - 1].netWorthCents : null
  const netWorthDeltaCents = netWorthStartCents !== null && netWorthEndCents !== null ? netWorthEndCents - netWorthStartCents : null

  return {
    year,
    income,
    expense,
    grossExpense,
    refunds,
    yieldIncome,
    net,
    savingsRate,
    topCategories,
    activeDays: activeSet.size,
    zeroDaysCount,
    wishesCompleted,
    debtsRepaidCents,
    netWorthStartCents,
    netWorthEndCents,
    netWorthDeltaCents,
    monthlyBars,
  }
}

export function evidenceCompleteness(data: Ledger, from: string, to: string): { coveredDays: number; totalDays: number; percent: number } {
  const totalDays = Math.max(1, day(to) - day(from) + 1)
  const dates = new Set<string>()
  for (const e of data.entries) if (e.date >= from && e.date <= to) dates.add(e.date)
  for (const d of data.zeroDays) if (d >= from && d <= to) dates.add(d)
  const coveredDays = Math.min(totalDays, dates.size)
  return { coveredDays, totalDays, percent: Math.round((coveredDays / totalDays) * 100) }
}

export function rangeReport(data: Ledger, fromDate: string, toDate: string) {
  const from = fromDate <= toDate ? fromDate : toDate
  const to = fromDate <= toDate ? toDate : fromDate
  const rows = data.entries
    .filter(e => e.date >= from && e.date <= to)
    .map(e => ({ ...e, key: 'entry/' + e.id, name: e.note || e.category }))
  for (const h of data.holdings) {
    for (const r of h.receipts) {
      if (r.date >= from && r.date <= to) {
        rows.push({
          key: `receipt/${h.id}/${r.id}`, id: r.id, date: r.date, name: t('{name} · 收益到账', { name: t(h.name) }),
          note: h.institution, category: '资产收益', flow: 'yield' as any, cents: r.amount, accountId: r.accountId,
        })
      }
    }
  }
  const totals = cashflow(rows)
  const categories = categoryTotals(rows, 'expense')
  const evidence = evidenceCompleteness(data, from, to)
  return { from, to, totals, categories, evidence }
}

export function tagTotals(data: Ledger, fromDate?: string, toDate?: string): { tag: string; cents: number; count: number; percent: number }[] {
  const map = new Map<string, { tag: string; cents: number; count: number }>()
  let grandTotal = 0
  for (const e of data.entries) {
    if (fromDate && e.date < fromDate) continue
    if (toDate && e.date > toDate) continue
    if ((e.flow !== 'expense' && e.flow !== 'fixed') || e.reimburse === 'pending') continue
    const combined = [...new Set([...(e.tags ?? []), ...extractTagsFromNote(e.note)])]
    for (const tag of combined) {
      const clean = tag.trim()
      if (!clean) continue
      const row = map.get(clean) ?? { tag: clean, cents: 0, count: 0 }
      row.cents += e.cents
      row.count += 1
      map.set(clean, row)
      grandTotal += e.cents
    }
  }
  return [...map.values()]
    .sort((a, b) => b.cents - a.cents || a.tag.localeCompare(b.tag))
    .map(row => ({ ...row, percent: grandTotal > 0 ? (row.cents / grandTotal) * 100 : 0 }))
}
