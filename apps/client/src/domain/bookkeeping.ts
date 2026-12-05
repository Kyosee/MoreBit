import { t } from './i18n.ts'
import { day, isNav, moveDays, moveMonths, valuation, type Entry, type Flow, type Ledger, type Plan, type Receipt } from './finance.ts'

export type Transaction = {
  key: string; id: string; assetId?: string; date: string; name: string; note: string;
  category: string; flow: Flow | 'yield'; cents: number;
  accountId?: string; toAccountId?: string; adjustDirection?: 'in' | 'out'; reimburse?: 'pending' | 'done'; tags?: string[]; refundOf?: string;
  currency?: string; originalCents?: number
}
/** Chinese names that CSV files store and read back; show them through t(). */
export const flowLabels: Record<Flow | 'yield', string> = {
  expense: '支出', fixed: '固定账单', income: '收入', salary: '工资', refund: '退款', yield: '资产收益',
  transfer: '转账', borrow: '借入', lend: '借出', collect: '收回', adjust: '余额校准',
}
export const isExpense = (row: Transaction) => row.flow === 'expense' || row.flow === 'fixed'
export const isIncome = (row: Transaction) => row.flow === 'income' || row.flow === 'salary' || row.flow === 'yield'
export const isNeutralFlow = (row: Pick<Transaction, 'flow'>) => ['transfer', 'borrow', 'lend', 'collect', 'adjust'].includes(row.flow)

/** Asset receipts appear once in cashflow; valuations and principal are never income. */
export function transactions(data: Ledger): Transaction[] {
  const rows: Transaction[] = data.entries.map(entry => ({ ...entry, key: 'entry/' + entry.id, name: entry.note || entry.category }))
  for (const asset of data.holdings) for (const receipt of asset.receipts) {
    rows.push({
      key: `receipt/${asset.id}/${receipt.id}`, id: receipt.id, assetId: asset.id, date: receipt.date,
      name: t('{name} · 收益到账', { name: t(asset.name) }), note: asset.institution, category: '资产收益', flow: 'yield', cents: receipt.amount,
      accountId: receipt.accountId,
    })
  }
  return rows.reverse().sort((a, b) => b.date.localeCompare(a.date))
}

/** Same rows as transactions(), restricted to one month before sorting so searches never sort the whole history. */
function monthTransactions(data: Ledger, month: string): Transaction[] {
  const rows: Transaction[] = data.entries.filter(entry => entry.date.startsWith(month)).map(entry => ({ ...entry, key: 'entry/' + entry.id, name: entry.note || entry.category }))
  for (const asset of data.holdings) for (const receipt of asset.receipts) {
    if (!receipt.date.startsWith(month)) continue
    rows.push({
      key: `receipt/${asset.id}/${receipt.id}`, id: receipt.id, assetId: asset.id, date: receipt.date,
      name: t('{name} · 收益到账', { name: t(asset.name) }), note: asset.institution, category: '资产收益', flow: 'yield', cents: receipt.amount,
      accountId: receipt.accountId,
    })
  }
  return rows.reverse().sort((a, b) => b.date.localeCompare(a.date))
}

/** Evaluates entries such as "28+15.5-3" in cents. Only digits, '.', '+' and '-' are accepted; no eval. */
export function evaluateAmountExpression(raw: string): number | null {
  const text = String(raw).replace(/[\s,，]/g, '').replace(/[−－—]/g, '-').replace(/＋/g, '+')
  if (!text || !/^[0-9.+-]+$/.test(text)) return null
  const parts = text.match(/[+-]?[^+-]+/g)
  if (!parts || parts.join('') !== text || /^[+-]/.test(text)) return null
  let total = 0
  for (const part of parts) {
    const sign = part.startsWith('-') ? -1 : 1, digits = part.replace(/^[+-]/, '')
    if (!/^\d{1,11}(\.\d{1,2})?$/.test(digits)) return null
    const [whole, decimal = ''] = digits.split('.')
    total += sign * (Number(whole) * 100 + Number(decimal.padEnd(2, '0')))
  }
  return Number.isSafeInteger(total) && total > 0 && total < 1e13 ? total : null
}

/** `month` is YYYY-MM, or '' for every month; `since` keeps rows on or after that day. */
export function selectTransactions(data: Ledger, month: string, options: { flow?: string; query?: string; category?: string; through?: string; since?: string; accountId?: string } = {}) {
  const query = options.query?.trim().toLocaleLowerCase() || ''
  return monthTransactions(data, month).filter(row => (!options.through || row.date <= options.through)
    && (!options.since || row.date >= options.since)
    && (!options.category || row.category === options.category)
    && (!options.accountId || row.accountId === options.accountId || row.toAccountId === options.accountId)
    && (!query || [row.name, row.category, row.note, row.date, (row.cents / 100).toFixed(2), ...(row.tags ?? [])].some(value => value.toLocaleLowerCase().includes(query)))
    && (!options.flow || options.flow === '全部'
      || (options.flow === '收入'
        ? isIncome(row)
        : options.flow === '支出'
          ? isExpense(row)
          : options.flow === '退款'
            ? row.flow === 'refund'
            : options.flow === '转账/借贷'
              ? isNeutralFlow(row)
              : row.flow === options.flow)))
}

export function cashflow(rows: Transaction[]) {
  let income = 0, grossExpense = 0, refunds = 0, yieldIncome = 0, fixed = 0
  let reimbursePending = 0, transfers = 0, adjustments = 0
  for (const row of rows) {
    if (isNeutralFlow(row)) {
      if (row.flow === 'transfer') transfers += row.cents
      else if (row.flow === 'adjust') adjustments += row.adjustDirection === 'out' ? -row.cents : row.cents
      continue
    }
    if (isExpense(row)) {
      if (row.reimburse === 'pending') { reimbursePending += row.cents; continue }
      grossExpense += row.cents
      if (row.flow === 'fixed') fixed += row.cents
    } else if (row.flow === 'refund') refunds += row.cents
    else { income += row.cents; if (row.flow === 'yield') yieldIncome += row.cents }
  }
  const expense = grossExpense - refunds
  return { income, grossExpense, refunds, expense, yieldIncome, fixed, reimbursePending, transfers, adjustments, net: income - expense, count: rows.length }
}

/** Spending per category. A refund linked to an expense (`refundOf`) is taken off its category. */
export function categoryTotals(rows: Transaction[], direction: 'expense' | 'income') {
  const categories = new Map<string, { name: string; cents: number; count: number }>()
  for (const row of rows.filter(row => direction === 'expense' ? isExpense(row) && row.reimburse !== 'pending' : isIncome(row))) {
    const category = categories.get(row.category) || { name: row.category, cents: 0, count: 0 }
    category.cents += row.cents; category.count++; categories.set(row.category, category)
  }
  if (direction === 'expense') {
    for (const row of rows) {
      const category = row.flow === 'refund' && row.refundOf ? categories.get(row.category) : undefined
      if (category) category.cents = Math.max(0, category.cents - row.cents)
    }
  }
  const total = [...categories.values()].reduce((sum, item) => sum + item.cents, 0)
  return [...categories.values()].sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name))
    .map(item => ({ ...item, percent: total ? item.cents / total * 100 : 0 }))
}

export function monthTrend(data: Ledger, month: string, through: string) {
  return Array.from({ length: 6 }, (_, index) => {
    const id = moveMonths(month + '-01', index - 5).slice(0, 7)
    return { month: id, ...cashflow(selectTransactions(data, id, { through })) }
  })
}

export function monthlyYields(data: Ledger, month: string, today: string) {
  const through = [today, moveDays(moveMonths(month + '-01', 1), -1)].sort()[0]
  return data.holdings.map(asset => {
    const info = valuation(asset, through)
    const receipts = asset.receipts.filter(receipt => receipt.date.startsWith(month) && receipt.date <= through)
    return { asset, info, receipts, received: receipts.reduce((sum, receipt) => sum + receipt.amount, 0) }
  }).filter(row => row.asset.start <= through)
}

function validAmount(cents: number) { return Number.isSafeInteger(cents) && cents > 0 && cents < 1e13 }
export function spentOn(data: Ledger, date: string) {
  return data.entries.some(entry => entry.date === date && ['expense', 'fixed'].includes(entry.flow))
}
export function confirmZeroDay(data: Ledger, today: string) {
  if (!Number.isFinite(day(today))) throw Error(t('日期无效'))
  if (spentOn(data, today)) throw Error(t('今天已有支出记录'))
  if (!data.zeroDays.includes(today)) data.zeroDays.push(today)
}
const allowedFlows: Flow[] = ['expense', 'income', 'salary', 'refund', 'fixed', 'transfer', 'borrow', 'lend', 'collect', 'adjust']
export function saveEntry(data: Ledger, entry: Entry, today: string, editing = false) {
  if (!Number.isFinite(day(entry.date)) || entry.date > today) throw Error(t('请选择今天或之前的日期'))
  if (!validAmount(entry.cents)) throw Error(t('请输入有效金额'))
  if (!allowedFlows.includes(entry.flow)) throw Error(t('请选择收支类型'))
  if (entry.flow === 'transfer' && entry.accountId && entry.toAccountId && entry.accountId === entry.toAccountId) {
    throw Error(t('转出和转入账户不能相同'))
  }
  const category = (entry.category || (entry.flow === 'transfer' ? '转账' : '')).trim()
  const record: Entry = { ...entry, category, note: entry.note.trim() }
  if (!record.category || record.category.length > 60 || record.note.length > 120) throw Error(t('请填写有效的分类和备注'))
  const index = data.entries.findIndex(item => item.id === record.id)
  if (editing && index < 0) throw Error(t('该笔记录已移除'))
  if (index < 0) data.entries.push(record)
  else data.entries[index] = record
  if (record.flow === 'expense' || record.flow === 'fixed') data.zeroDays = data.zeroDays.filter(date => date !== record.date)
}

export function saveReceipt(data: Ledger, assetId: string, receipt: Receipt, today: string, editing = false) {
  const asset = data.holdings.find(item => item.id === assetId)
  if (!asset) throw Error(t('资产已移除'))
  if (!validAmount(receipt.amount)) throw Error(t('请输入有效的实收金额'))
  if (!Number.isFinite(day(receipt.date)) || !Number.isFinite(day(receipt.period)) || receipt.date > today
    || receipt.date < asset.start || receipt.period < asset.start || receipt.period > receipt.date) throw Error(t('归属日应在起始日与实际到账日之间'))
  if (receipt.periodEnd !== undefined && (isNav(asset) || !Number.isFinite(day(receipt.periodEnd)) || receipt.periodEnd <= receipt.period
    || receipt.periodEnd > receipt.date || asset.end && receipt.periodEnd > asset.end)) throw Error(t('计息截止日应晚于起始日，且不晚于到账日或资产到期日'))
  if (typeof receipt.settled !== 'boolean') throw Error(t('请选择是否结清'))
  const index = asset.receipts.findIndex(item => item.id === receipt.id)
  if (editing && index < 0) throw Error(t('该笔到账记录已移除'))
  const record = { ...receipt, settled: !isNav(asset) && receipt.settled }
  if (index < 0) asset.receipts.push(record)
  else asset.receipts[index] = record
}

export function extractTagsFromNote(note: string): string[] {
  const tags: string[] = []
  const seen = new Set<string>()
  for (const match of String(note || '').matchAll(/#([\u4e00-\u9fa5A-Za-z0-9_-]{1,24})/g)) {
    const tag = match[1].trim()
    if (tag && !seen.has(tag)) {
      seen.add(tag)
      tags.push(tag)
      if (tags.length >= 10) break
    }
  }
  return tags
}

export function salaryEntries(data: Ledger, month: string) {
  return data.entries.filter(entry => entry.date.startsWith(month) && (entry.flow === 'salary' || entry.flow === 'income' && entry.category === '工资'))
}

export function saveMonthlyPlan(data: Ledger, plan: Plan, today: string, receiveSalary = false, accountId?: string) {
  if (plan.id !== today.slice(0, 7)) throw Error(t('月份已改变，请重新打开预算页'))
  if (['opening', 'fixed', 'reserve', 'salary', 'saving'].some(key => {
    const value = plan[key as keyof Plan]; return typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value >= 1e13
  }) || !Number.isInteger(plan.payday) || plan.payday < 1 || plan.payday > 31) throw Error(t('请检查预算金额和发薪日'))
  if (receiveSalary) {
    if (!plan.salary) throw Error(t('请先填写税后工资'))
    if (salaryEntries(data, plan.id).length || data.entries.some(entry => entry.id === 'salary-' + plan.id)) throw Error(t('本月已有工资流水，请直接编辑已有记录'))
    const activeNonCredit = [...(data.accounts ?? [])].filter(a => !a.archived && a.kind !== 'credit').sort((a, b) => a.order - b.order)
    const activeIds = new Set(activeNonCredit.map(a => a.id))
    const resolvedAccountId = (accountId && activeIds.has(accountId))
      ? accountId
      : (data.preferences.defaultAccountId && activeIds.has(data.preferences.defaultAccountId))
        ? data.preferences.defaultAccountId
        : (activeNonCredit.find(a => a.kind === 'debit')?.id ?? activeNonCredit[0]?.id)
    saveEntry(data, {
      id: 'salary-' + plan.id,
      date: today,
      cents: plan.salary,
      flow: 'salary',
      category: '工资',
      note: t('工资到账'),
      ...(resolvedAccountId ? { accountId: resolvedAccountId } : {}),
    }, today)
  }
  data.plans = [...data.plans.filter(item => item.id !== plan.id), { ...plan }]
}
