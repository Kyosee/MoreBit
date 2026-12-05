import { t } from './i18n.ts'
import { day, isNav, valuation, type DebtItem, type Entry, type Ledger, type RepaymentRecord, type RepayMethod } from './finance.ts'
import { saveEntry } from './bookkeeping.ts'
import { accountsSummary } from './accounts.ts'

const pad = (value: number) => String(value).padStart(2, '0')
const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
/** A due day of 31 means the last day of shorter months. */
export const debtDueDate = (month: string, dueDay: number) => `${month}-${pad(Math.min(dueDay, lastDay(month)))}`
export const repayCategory = '还款'

export function calculateMonthlyPayment(totalCents: number, totalPeriods: number, apr: number, method: RepayMethod = 'equal_payment'): number {
  if (!Number.isFinite(totalCents) || totalCents <= 0 || !Number.isInteger(totalPeriods) || totalPeriods <= 0) return 0
  const r = Math.max(0, apr) / 100 / 12
  if (method === 'custom' || r === 0) return Math.round(totalCents / totalPeriods)
  if (method === 'equal_payment') {
    const factor = Math.pow(1 + r, totalPeriods)
    return Math.round(totalCents * r * factor / (factor - 1))
  }
  if (method === 'equal_principal') {
    return Math.round(totalCents / totalPeriods + totalCents * r)
  }
  if (method === 'interest_first') {
    return Math.round(totalCents * r)
  }
  return Math.round(totalCents * (1 + r * totalPeriods))
}

export function estimatePeriodSplit(debt: Pick<DebtItem, 'kind' | 'remainingCents' | 'apr'>, amountCents: number): { principalCents: number; interestCents: number } {
  if (amountCents <= 0) return { principalCents: 0, interestCents: 0 }
  if (debt.kind === 'credit' || debt.kind === 'credit_line' || !debt.apr || debt.apr <= 0) {
    const principalCents = Math.min(amountCents, debt.remainingCents)
    return { principalCents, interestCents: amountCents - principalCents }
  }
  const monthlyRate = debt.apr / 100 / 12
  let interestCents = Math.min(amountCents, Math.round(debt.remainingCents * monthlyRate))
  let principalCents = amountCents - interestCents
  if (principalCents > debt.remainingCents) {
    principalCents = debt.remainingCents
    interestCents = amountCents - principalCents
  }
  return { principalCents, interestCents }
}

export function calculateInstallmentIrr(principalCents: number, feePerPeriodCents: number, periods: number): { apr: number; totalFeeCents: number; monthlyPaymentCents: number } {
  if (!Number.isSafeInteger(principalCents) || principalCents <= 0) throw Error(t('请输入有效的分期本金'))
  if (!Number.isSafeInteger(feePerPeriodCents) || feePerPeriodCents < 0) throw Error(t('请输入有效的每期手续费'))
  if (!Number.isInteger(periods) || periods < 1 || periods > 600) throw Error(t('分期期数应为 1 至 600'))
  const totalFeeCents = feePerPeriodCents * periods
  const payment = principalCents / periods + feePerPeriodCents
  const monthlyPaymentCents = Math.round(payment)
  if (feePerPeriodCents === 0) return { apr: 0, totalFeeCents: 0, monthlyPaymentCents }
  let low = 0
  let high = 1
  for (let i = 0; i < 80; i++) {
    const mid = (low + high) / 2
    const pv = payment * (1 - Math.pow(1 + mid, -periods)) / mid
    if (pv > principalCents) low = mid
    else high = mid
  }
  const r = (low + high) / 2
  return { apr: Math.round(r * 12 * 10000) / 100, totalFeeCents, monthlyPaymentCents }
}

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
  const holdingAssets = data.holdings.filter(asset => asset.start <= today).reduce((sum, asset) => sum + valuation(asset, today).value, 0)
  const acctSummary = accountsSummary(data, today)
  const assets = holdingAssets + acctSummary.cashAssets
  const totalLiabilities = totalRemaining + acctSummary.creditDebt
  return {
    totalRemaining,
    totalLiabilities,
    activeCount: active.length,
    monthDue: dueList.reduce((sum, row) => sum + row.remaining, 0) + monthPaid,
    monthPaid,
    dueList,
    overdue: dueList.filter(row => row.daysLeft < 0),
    holdingAssets,
    accountAssets: acctSummary.cashAssets,
    creditAccountDebt: acctSummary.creditDebt,
    assets,
    netWorth: acctSummary.totalNet + holdingAssets - totalRemaining,
  }
}

export function debtInsights(data: Ledger, today: string) {
  const active = (data.debts ?? []).filter(debt => debt.active && debt.remainingCents > 0)
  const avalancheOrder = [...active].sort((a, b) => b.apr - a.apr || a.remainingCents - b.remainingCents)
  const snowballOrder = [...active].sort((a, b) => a.remainingCents - b.remainingCents || b.apr - a.apr)
  let estimatedRemainingInterest = 0
  for (const debt of active) {
    if (debt.apr <= 0) continue
    const r = debt.apr / 100 / 12
    if (debt.monthlyCents > debt.remainingCents * r) {
      let rem = debt.remainingCents
      for (let i = 0; i < 600 && rem > 0; i++) {
        const interest = Math.round(rem * r)
        const principal = Math.min(rem, Math.max(1, debt.monthlyCents - interest))
        estimatedRemainingInterest += interest
        rem -= principal
      }
    } else {
      const periods = Math.max(1, debt.totalPeriods ? debt.totalPeriods - debt.paidPeriods : 12)
      estimatedRemainingInterest += Math.round(debt.remainingCents * r * periods)
    }
  }
  const lowYieldHoldings = data.holdings
    .filter(asset => asset.start <= today && asset.status !== 'matured' && !isNav(asset) && asset.rate > 0)
    .sort((a, b) => a.rate - b.rate)
  const suggestions: {
    debtId: string; debtName: string; debtApr: number
    holdingName: string; holdingRate: number; annualSpreadSavingsCents: number
  }[] = []
  if (lowYieldHoldings.length) {
    const lowest = lowYieldHoldings[0]
    for (const debt of avalancheOrder) {
      if (debt.apr - lowest.rate >= 1) {
        const usable = Math.min(debt.remainingCents, lowest.principal)
        suggestions.push({
          debtId: debt.id,
          debtName: debt.name,
          debtApr: debt.apr,
          holdingName: lowest.name,
          holdingRate: lowest.rate,
          annualSpreadSavingsCents: Math.round(usable * (debt.apr - lowest.rate) / 100),
        })
      }
    }
  }
  return { avalancheOrder, snowballOrder, estimatedRemainingInterest, suggestions }
}

export function saveDebt(data: Ledger, item: DebtItem) {
  const name = item.name.trim(), institution = item.institution.trim(), note = item.note.trim()
  const money = (value: number) => Number.isSafeInteger(value) && value >= 0 && value < 1e13
  if (!name || name.length > 60) throw Error(t('请填写还款名称'))
  if (institution.length > 60) throw Error(t('机构或对象最多60字'))
  if (!money(item.totalCents) || item.totalCents <= 0) throw Error(t('请输入应还总额'))
  if (!money(item.remainingCents) || item.remainingCents > item.totalCents) throw Error(t('剩余待还不能超过应还总额'))
  if (!money(item.monthlyCents)) throw Error(t('请输入有效的每期还款额'))
  if (!Number.isInteger(item.totalPeriods) || item.totalPeriods < 0 || item.totalPeriods > 600 || !Number.isInteger(item.paidPeriods) || item.paidPeriods < 0 || item.paidPeriods > item.totalPeriods) throw Error(t('请检查还款期数'))
  if (!Number.isInteger(item.dueDay) || item.dueDay < 1 || item.dueDay > 31) throw Error(t('还款日为 1 至 31'))
  if (!Number.isFinite(item.apr) || item.apr < 0 || item.apr > 100) throw Error(t('年化利率为 0 至 100'))
  if (note.length > 120) throw Error(t('备注最多 120 个字'))
  const list = (data.debts ??= [])
  const index = list.findIndex(debt => debt.id === item.id)
  const record: DebtItem = { ...item, name, institution, note, active: item.remainingCents > 0 && item.active, records: index >= 0 ? list[index].records : item.records ?? [] }
  if (index < 0) list.push(record)
  else list[index] = record
}

export function deleteDebt(data: Ledger, id: string) {
  const debt = (data.debts ?? []).find(item => item.id === id)
  if (!debt) return
  const linked = new Set<string>()
  for (const record of debt.records) {
    if (record.entryId) linked.add(record.entryId)
    if (record.interestEntryId) linked.add(record.interestEntryId)
  }
  data.entries = data.entries.filter(entry => !linked.has(entry.id))
  data.debts = (data.debts ?? []).filter(item => item.id !== id)
}

export function recordRepayment(
  data: Ledger,
  debtId: string,
  options: {
    id: string; date: string; amount: number; note?: string
    bookEntry?: boolean; entryId?: string
    bookMode?: 'transfer' | 'split' | 'fixed' | 'none'
    principalCents?: number; interestCents?: number; interestEntryId?: string
    accountId?: string; toAccountId?: string
  },
  today: string,
): { settled: boolean; record: RepaymentRecord } {
  const debt = (data.debts ?? []).find(item => item.id === debtId)
  if (!debt) throw Error(t('该笔还款已移除'))
  if (!debt.active || debt.remainingCents <= 0) throw Error(t('这笔还款已经结清'))
  if (!Number.isFinite(day(options.date)) || options.date > today) throw Error(t('请选择今天或之前的还款日'))
  if (!Number.isSafeInteger(options.amount) || options.amount <= 0 || options.amount >= 1e13) throw Error(t('请输入有效的还款金额'))
  if (debt.records.some(record => record.id === options.id)) throw Error(t('这笔还款已登记'))

  const mode: 'transfer' | 'split' | 'fixed' | 'none' = options.bookMode
    ?? (options.bookEntry === false
      ? 'none'
      : debt.repayMethod && debt.repayMethod !== 'custom' && debt.apr > 0
        ? 'split'
        : 'fixed')

  let principalCents = options.amount
  let interestCents = 0
  if (mode === 'split') {
    if (options.principalCents !== undefined || options.interestCents !== undefined) {
      principalCents = options.principalCents ?? Math.max(0, options.amount - (options.interestCents ?? 0))
      interestCents = options.interestCents ?? Math.max(0, options.amount - principalCents)
    } else {
      const split = estimatePeriodSplit(debt, options.amount)
      principalCents = split.principalCents
      interestCents = split.interestCents
    }
    if (!Number.isSafeInteger(principalCents) || !Number.isSafeInteger(interestCents)
      || principalCents < 0 || interestCents < 0 || principalCents + interestCents !== options.amount) {
      throw Error(t('本金与利息之和应等于本次还款总额'))
    }
    if (principalCents > debt.remainingCents) throw Error(t('归还本金超过剩余待还本金'))
  } else if (options.amount > debt.remainingCents) {
    throw Error(t('还款金额超过剩余待还'))
  }

  const record: RepaymentRecord = {
    id: options.id,
    date: options.date,
    amount: options.amount,
    note: (options.note ?? '').trim().slice(0, 120),
  }
  if (mode === 'split') {
    record.principalCents = principalCents
    record.interestCents = interestCents
    if (principalCents > 0) {
      const entry: Entry = {
        id: options.entryId || 'repay-' + options.id,
        date: options.date,
        cents: principalCents,
        flow: 'transfer',
        category: '偿还本金',
        note: t('{name} · 本金', { name: t(debt.name) }),
        accountId: options.accountId,
        toAccountId: options.toAccountId,
        debtId: debt.id,
      }
      saveEntry(data, entry, today)
      record.entryId = entry.id
    }
    if (interestCents > 0) {
      const interestEntry: Entry = {
        id: options.interestEntryId || 'repay-int-' + options.id,
        date: options.date,
        cents: interestCents,
        flow: 'fixed',
        category: '利息支出',
        note: t('{name} · 利息', { name: t(debt.name) }),
        accountId: options.accountId,
        debtId: debt.id,
      }
      saveEntry(data, interestEntry, today)
      record.interestEntryId = interestEntry.id
    }
  } else if (mode === 'transfer') {
    const entry: Entry = {
      id: options.entryId || 'repay-' + options.id,
      date: options.date,
      cents: options.amount,
      flow: 'transfer',
      category: debt.kind === 'credit' || debt.kind === 'credit_line' ? '信用卡还款' : '偿还本金',
      note: debt.name,
      accountId: options.accountId,
      toAccountId: options.toAccountId,
      debtId: debt.id,
    }
    saveEntry(data, entry, today)
    record.entryId = entry.id
  } else if (mode === 'fixed') {
    const entry: Entry = {
      id: options.entryId || 'repay-' + options.id,
      date: options.date,
      cents: options.amount,
      flow: 'fixed',
      category: repayCategory,
      note: debt.name,
      accountId: options.accountId,
      debtId: debt.id,
    }
    saveEntry(data, entry, today)
    record.entryId = entry.id
  }

  debt.remainingCents -= principalCents
  if (debt.totalPeriods > 0 && debt.monthlyCents > 0 && (options.amount >= debt.monthlyCents || debt.remainingCents === 0)) {
    debt.paidPeriods = Math.min(debt.totalPeriods, debt.paidPeriods + 1)
    record.period = debt.paidPeriods
  }
  debt.records.push(record)
  const settled = debt.remainingCents === 0
  if (settled) {
    debt.active = false
    if (debt.totalPeriods) debt.paidPeriods = debt.totalPeriods
  }
  return { settled, record }
}

export function deleteRepayment(data: Ledger, debtId: string, recordId: string) {
  const debt = (data.debts ?? []).find(item => item.id === debtId)
  const record = debt?.records.find(item => item.id === recordId)
  if (!debt || !record) throw Error(t('该还款记录已移除'))
  const restoredPrincipal = record.principalCents ?? record.amount
  // An early payoff displays the whole loan as settled. Its recorded period keeps the actual progress.
  let paid = debt.paidPeriods
  if (debt.remainingCents === 0 && restoredPrincipal > 0) {
    const lastCounted = debt.records.reduce((last, r) => Math.max(last, r.period ?? 0), 0)
    if (lastCounted > 0) paid = Math.min(paid, lastCounted)
  }
  debt.records = debt.records.filter(item => item.id !== recordId)
  debt.remainingCents = Math.min(debt.totalCents, debt.remainingCents + restoredPrincipal)
  if (record.period) {
    paid = Math.max(0, paid - 1)
    for (const later of debt.records) if (later.period && later.period > record.period) later.period--
  }
  debt.paidPeriods = debt.remainingCents > 0 ? paid : debt.totalPeriods
  if (debt.totalPeriods && debt.remainingCents > 0) debt.paidPeriods = Math.min(debt.paidPeriods, debt.totalPeriods - 1)
  debt.active = debt.remainingCents > 0
  const removeIds = new Set([record.entryId, record.interestEntryId].filter(Boolean) as string[])
  if (removeIds.size) data.entries = data.entries.filter(entry => !removeIds.has(entry.id))
}

export function convertLegacyCreditRepayments(data: Ledger): number {
  const creditIds = new Set(
    (data.debts ?? [])
      .filter(debt => debt.kind === 'credit' || debt.kind === 'credit_line')
      .flatMap(debt => debt.records.map(r => r.entryId).filter(Boolean) as string[]),
  )
  let updated = 0
  for (const entry of data.entries) {
    if (entry.flow === 'fixed' && (creditIds.has(entry.id) || (entry.category === repayCategory && /信用卡|花呗|白条/.test(entry.note)))) {
      entry.flow = 'transfer'
      entry.category = '信用卡还款'
      updated++
    }
  }
  return updated
}
