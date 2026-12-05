import { t } from './i18n.ts'
import { accountKinds, day, moveDays, moveMonths, valuation, type Account, type AccountKind, type Entry, type Ledger, type Snapshot } from './finance.ts'
import { saveEntry } from './bookkeeping.ts'

const pad = (value: number) => String(value).padStart(2, '0')
const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
const clampDay = (month: string, dayOfMonth: number) => `${month}-${pad(Math.min(dayOfMonth, lastDay(month)))}`

/** Account names are free text, so presets are created in the current language. */
export function presetAccounts(today: string): Account[] {
  return [
    { id: 'acct-wx', name: t('微信零钱'), kind: 'ewallet', icon: 'wallet', order: 1, openingCents: 0, openingDate: today, archived: false },
    { id: 'acct-ali', name: t('支付宝'), kind: 'ewallet', icon: 'wallet', order: 2, openingCents: 0, openingDate: today, archived: false },
    { id: 'acct-debit', name: t('储蓄卡'), kind: 'debit', icon: 'assets', order: 3, openingCents: 0, openingDate: today, archived: false },
    { id: 'acct-cash', name: t('现金'), kind: 'cash', icon: 'hand-coins', order: 4, openingCents: 0, openingDate: today, archived: false },
  ]
}

export function defaultCreditAccount(today: string, id = 'acct-credit'): Account {
  return {
    id,
    name: t('常用信用卡'),
    kind: 'credit',
    icon: 'wallet',
    order: 5,
    openingCents: 0,
    openingDate: today,
    creditLimit: 2000000,
    billDay: 5,
    dueDay: 23,
    archived: false,
  }
}

export function saveAccount(data: Ledger, item: Account) {
  const name = item.name.trim()
  if (!name || name.length > 60) throw Error(t('请填写账户名称'))
  if (!(item.kind in accountKinds)) throw Error(t('请选择有效的账户类型'))
  if (!Number.isSafeInteger(item.openingCents) || item.openingCents < -1e13 || item.openingCents > 1e13) throw Error(t('请输入有效的期初余额'))
  if (!Number.isFinite(day(item.openingDate))) throw Error(t('请选择有效的期初日期'))
  if (item.creditLimit !== undefined && (!Number.isSafeInteger(item.creditLimit) || item.creditLimit < 0 || item.creditLimit > 1e13)) throw Error(t('请输入有效的信用额度'))
  if (item.billDay !== undefined && (!Number.isInteger(item.billDay) || item.billDay < 1 || item.billDay > 31)) throw Error(t('账单日为 1 至 31'))
  if (item.dueDay !== undefined && (!Number.isInteger(item.dueDay) || item.dueDay < 1 || item.dueDay > 31)) throw Error(t('还款日为 1 至 31'))
  const list = (data.accounts ??= [])
  const record: Account = {
    ...item,
    name,
    icon: item.icon || 'wallet',
    order: Number.isInteger(item.order) ? item.order : list.length + 1,
    archived: Boolean(item.archived),
  }
  if (record.kind !== 'credit') {
    delete record.creditLimit
    delete record.billDay
    delete record.dueDay
  }
  const index = list.findIndex(row => row.id === record.id)
  if (index < 0) list.push(record)
  else list[index] = record
}

export function archiveAccount(data: Ledger, id: string, archived = true) {
  const account = (data.accounts ?? []).find(item => item.id === id)
  if (!account) throw Error(t('该账户已移除'))
  account.archived = archived
}

export function deleteAccount(data: Ledger, id: string) {
  data.accounts = (data.accounts ?? []).filter(item => item.id !== id)
}

export function accountBalance(data: Ledger, account: Account, through: string): number {
  if (through < account.openingDate) return 0
  let balance = account.openingCents
  for (const entry of data.entries) {
    if (entry.date < account.openingDate || entry.date > through) continue
    if (entry.flow === 'transfer') {
      if (entry.accountId === account.id) balance -= entry.cents
      if (entry.toAccountId === account.id) balance += entry.cents
    } else if (entry.flow === 'adjust') {
      if (entry.accountId === account.id) balance += entry.adjustDirection === 'out' ? -entry.cents : entry.cents
    } else if (entry.flow === 'expense' || entry.flow === 'fixed' || entry.flow === 'lend') {
      if (entry.accountId === account.id) balance -= entry.cents
    } else if (entry.accountId === account.id) {
      balance += entry.cents
    }
  }
  for (const holding of data.holdings) {
    for (const receipt of holding.receipts) {
      if (receipt.accountId === account.id && receipt.date >= account.openingDate && receipt.date <= through) {
        balance += receipt.amount
      }
    }
  }
  return balance
}

export function accountsSummary(data: Ledger, today: string) {
  const list = [...(data.accounts ?? [])].filter(item => !item.archived).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
  const rows = list.map(account => ({ account, balance: accountBalance(data, account, today) }))
  let cashAssets = 0
  let creditDebt = 0
  let accountDeficit = 0
  let totalNet = 0
  for (const row of rows) {
    totalNet += row.balance
    if (row.account.kind === 'credit') {
      if (row.balance < 0) creditDebt += Math.abs(row.balance)
      else cashAssets += row.balance
    } else if (row.balance > 0) {
      cashAssets += row.balance
    } else if (row.balance < 0) {
      accountDeficit += Math.abs(row.balance)
    }
  }
  return { rows, cashAssets, creditDebt, accountDeficit, totalNet }
}

export function creditCardStatement(data: Ledger, account: Account, today: string) {
  if (account.kind !== 'credit') return null
  const billDay = account.billDay || 1
  const dueDay = account.dueDay || 20
  const month = today.slice(0, 7)
  const thisBill = clampDay(month, billDay)
  let billDate: string
  let cycleStart: string
  if (thisBill <= today) {
    billDate = thisBill
    const prevMonth = moveMonths(month + '-01', -1).slice(0, 7)
    cycleStart = moveDays(clampDay(prevMonth, billDay), 1)
  } else {
    const prevMonth = moveMonths(month + '-01', -1).slice(0, 7)
    const prevPrevMonth = moveMonths(prevMonth + '-01', -1).slice(0, 7)
    billDate = clampDay(prevMonth, billDay)
    cycleStart = moveDays(clampDay(prevPrevMonth, billDay), 1)
  }
  const billMonth = billDate.slice(0, 7)
  const dueDate = dueDay > billDay
    ? clampDay(billMonth, dueDay)
    : clampDay(moveMonths(billMonth + '-01', 1).slice(0, 7), dueDay)
  const daysUntilDue = day(dueDate) - day(today)

  let statementSpend = 0
  let unbilledSpend = 0
  let paidAfterBill = 0
  for (const entry of data.entries) {
    if (entry.date < account.openingDate || entry.date > today) continue
    const inCycle = entry.date >= cycleStart && entry.date <= billDate
    const afterBill = entry.date > billDate && entry.date <= today
    if (entry.accountId === account.id && (entry.flow === 'expense' || entry.flow === 'fixed' || entry.flow === 'lend')) {
      if (inCycle) statementSpend += entry.cents
      else if (afterBill) unbilledSpend += entry.cents
    } else if (entry.accountId === account.id && entry.flow === 'refund') {
      if (inCycle) statementSpend -= entry.cents
      else if (afterBill) unbilledSpend -= entry.cents
    } else if (afterBill) {
      if (entry.flow === 'transfer' && entry.toAccountId === account.id) paidAfterBill += entry.cents
      else if ((entry.flow === 'income' || entry.flow === 'salary' || entry.flow === 'collect') && entry.accountId === account.id) paidAfterBill += entry.cents
      else if (entry.flow === 'adjust' && entry.accountId === account.id && entry.adjustDirection !== 'out') paidAfterBill += entry.cents
    }
  }
  const currentDebt = Math.max(0, -accountBalance(data, account, today))
  const debtAtBill = Math.max(0, -accountBalance(data, account, billDate))
  const statementRemaining = Math.min(currentDebt, Math.max(0, debtAtBill - paidAfterBill))
  const availableCredit = account.creditLimit !== undefined ? Math.max(0, account.creditLimit - currentDebt) : null
  return {
    cycleStart,
    billDate,
    dueDate,
    daysUntilDue,
    statementSpend: Math.max(0, statementSpend),
    statementPaid: Math.min(debtAtBill, paidAfterBill),
    statementRemaining,
    unbilledSpend: Math.max(0, unbilledSpend),
    currentDebt,
    availableCredit,
  }
}

export function reconcileAccount(data: Ledger, accountId: string, actualBalanceCents: number, today: string, entryId: string): { adjusted: boolean; diff: number; entry?: Entry } {
  if (!Number.isFinite(day(today))) throw Error(t('日期无效'))
  if (!Number.isSafeInteger(actualBalanceCents) || actualBalanceCents < -1e13 || actualBalanceCents > 1e13) throw Error(t('请输入有效的实际余额'))
  const account = (data.accounts ?? []).find(item => item.id === accountId)
  if (!account) throw Error(t('该账户已移除'))
  if (today < account.openingDate) throw Error(t('核对日期不能早于账户期初日期'))
  const current = accountBalance(data, account, today)
  const diff = actualBalanceCents - current
  let entry: Entry | undefined
  if (diff !== 0) {
    entry = {
      id: entryId,
      date: today,
      cents: Math.abs(diff),
      flow: 'adjust',
      adjustDirection: diff > 0 ? 'in' : 'out',
      category: '余额校准',
      note: t('{name} 余额核对', { name: t(account.name) }),
      accountId: account.id,
    }
    saveEntry(data, entry, today)
  }
  account.lastReconciledDate = today
  return { adjusted: diff !== 0, diff, entry }
}

export function convertCreditDebtToAccount(data: Ledger, debtId: string, today: string, accountId: string, billDay = 1): Account {
  const debt = (data.debts ?? []).find(item => item.id === debtId)
  if (!debt) throw Error(t('该笔还款计划已移除'))
  if (debt.kind !== 'credit' && debt.kind !== 'credit_line') throw Error(t('仅支持将信用卡或消费额度转为信用账户'))
  const order = (data.accounts?.length ?? 0) + 1
  const account: Account = {
    id: accountId,
    name: debt.name,
    kind: 'credit',
    icon: 'wallet',
    order,
    openingCents: -debt.remainingCents,
    openingDate: today,
    billDay,
    dueDay: debt.dueDay,
    archived: false,
  }
  saveAccount(data, account)
  debt.remainingCents = 0
  debt.active = false
  debt.accountId = account.id
  return account
}

export function ensureMonthlySnapshot(data: Ledger, today: string): Snapshot {
  const summary = accountsSummary(data, today)
  const holdingsCents = data.holdings
    .filter(asset => asset.start <= today)
    .reduce((sum, asset) => sum + valuation(asset, today).value, 0)
  const activeDebtsCents = (data.debts ?? [])
    .filter(debt => debt.active && debt.remainingCents > 0)
    .reduce((sum, debt) => sum + debt.remainingCents, 0)
  const debtsCents = activeDebtsCents + summary.creditDebt
  const netWorthCents = summary.totalNet + holdingsCents - activeDebtsCents
  const snapshot: Snapshot = {
    id: today.slice(0, 7),
    date: today,
    accountsCents: summary.cashAssets,
    holdingsCents,
    debtsCents,
    netWorthCents,
  }
  const list = (data.snapshots ??= [])
  const index = list.findIndex(item => item.id === snapshot.id)
  if (index < 0) list.push(snapshot)
  else list[index] = snapshot
  return snapshot
}

export function receivableSummary(data: Ledger, today: string) {
  let lent = 0
  let collected = 0
  const rows: Entry[] = []
  for (const entry of data.entries) {
    if (entry.date > today) continue
    if (entry.flow === 'lend') { lent += entry.cents; rows.push(entry) }
    else if (entry.flow === 'collect') { collected += entry.cents; rows.push(entry) }
  }
  return { lent, collected, outstanding: Math.max(0, lent - collected), rows }
}

/** The account most recently used for this category (and type), if it is still open. */
export function accountForCategory(data: Ledger, category: string, flow?: string): string | undefined {
  const activeIds = new Set((data.accounts ?? []).filter(item => !item.archived).map(item => item.id))
  let fallback: string | undefined
  for (let index = data.entries.length - 1; index >= 0; index--) {
    const entry = data.entries[index]
    if (entry.category !== category || !entry.accountId || !activeIds.has(entry.accountId)) continue
    if (!flow || entry.flow === flow) return entry.accountId
    fallback ??= entry.accountId
  }
  return fallback
}

export function preferredAccountId(data: Ledger): string {
  const active = (data.accounts ?? []).filter(item => !item.archived).sort((a, b) => a.order - b.order)
  if (!active.length) return ''
  const activeIds = new Set(active.map(item => item.id))
  for (let index = data.entries.length - 1; index >= 0; index--) {
    const candidate = data.entries[index].accountId
    if (candidate && activeIds.has(candidate)) return candidate
  }
  return active[0].id
}
