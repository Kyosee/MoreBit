import { t } from './i18n.ts'
export const kinds = { term: '定期存款', demand: '活期存款', bond: '债券 / 国债', wealth: '理财', fund: '基金（场外）', stock: '股票 / 场内基金', other: '其他资产' } as const
export const banks = ['工商银行', '农业银行', '中国银行', '建设银行', '交通银行', '邮储银行', '招商银行', '中信银行', '兴业银行', '平安银行', '浦发银行', '民生银行', '光大银行', '华夏银行', '广发银行', '浙商银行', '渤海银行', '恒丰银行', '北京银行', '上海银行', '江苏银行', '南京银行', '宁波银行', '杭州银行', '成都银行', '长沙银行', '重庆银行', '广州银行', '徽商银行', '农商银行', '微众银行', '网商银行', '支付宝', '微信支付', '建信基金', '其他机构']
export const certificates = ['存单', '存折', '银行卡 / 电子账户']
export const renewals = ['到期转出', '仅本金转存', '本息转存']
export const bases = ['实际天数 / 365', '实际天数 / 360', '对年对月']
export type Kind = keyof typeof kinds

export const accountKinds = { ewallet: '电子钱包', debit: '储蓄卡', credit: '信用卡', cash: '现金', invest: '投资账户余额', other: '其他账户' } as const
export type AccountKind = keyof typeof accountKinds
export type Account = {
  id: string
  name: string
  kind: AccountKind
  icon: string
  order: number
  openingCents: number
  openingDate: string
  creditLimit?: number
  billDay?: number
  dueDay?: number
  lastReconciledDate?: string
  archived: boolean
}
export type Snapshot = {
  id: string
  date: string
  accountsCents: number
  holdingsCents: number
  debtsCents: number
  netWorthCents: number
  accountNetCents?: number
}

export const repayMethods = {
  custom: '自定义 / 不拆分',
  equal_payment: '等额本息',
  equal_principal: '等额本金',
  interest_first: '先息后本',
  lump_sum: '到期一次性',
} as const
export type RepayMethod = keyof typeof repayMethods

export type Flow = 'expense' | 'income' | 'salary' | 'refund' | 'fixed' | 'transfer' | 'borrow' | 'lend' | 'collect' | 'adjust'
export type Entry = {
  id: string
  date: string
  cents: number
  flow: Flow
  category: string
  note: string
  accountId?: string
  toAccountId?: string
  adjustDirection?: 'in' | 'out'
  tags?: string[]
  reimburse?: 'pending' | 'done'
  wishId?: string
  debtId?: string
  /** A refund points at the expense it gives money back for. */
  refundOf?: string
  currency?: string
  originalCents?: number
  attachment?: string
}
export type Receipt = { id: string; amount: number; date: string; period: string; periodEnd?: string; settled: boolean; accountId?: string }
export type PaymentPlan = { every: 0 | 1 | 3 | 6 | 12; first: string }
export type NavPoint = { date: string; price: number }
export type HoldingReturn = { date: string; cents: number; source: 'manual' | 'screenshot' | 'market' }
/** Facts effective from this date; never reconstruct an old balance from today's holding. */
export type HoldingState = {
  date: string; value: number; principal: number; units: number; price: number; priceDate: string
  rate: number; basis: number; estimated: boolean; active: boolean; start: string; end: string; face: number; type: Kind; nav: boolean
}
export type QuoteBinding = { kind: 'fund' | 'money' | 'stock'; code: string; name: string; auto: boolean; date?: string; incomePer10k?: number }
export type Holding = {
  id: string; type: Kind; name: string; institution: string; principal: number; start: string; end: string
  rate: number; basis: number; certificate: string; renew: number; reminder: number | null; include: boolean
  method: 'reference' | 'nav'; face: number; units: number; price: number; previous: number | null; priceDate: string
  priceHistory?: NavPoint[]
  cashManagement?: boolean; rateUnknown?: boolean; quote?: QuoteBinding; fundingEntryId?: string
  receipts: Receipt[]; payment?: PaymentPlan; status?: 'active' | 'matured'
  amountOnly?: boolean; basisConfirmed?: boolean; amountDate?: string
  fundingPrincipal?: number
  history?: HoldingState[]; returns?: HoldingReturn[]
  incomeHistory?: { date: string; incomePer10k: number }[]
}
export type Wish = {
  id: string; name: string; target: number; initial: number; share: number; image: string
  allocations: { id: string; cents: number; date: string; excludeBudget?: boolean }[]
  status?: 'active' | 'completed'; completedDate?: string; completedEntryId?: string; completedSavedCents?: number
  linkedHoldingId?: string; linkedSince?: string; deadline?: string
}
export type Plan = { id: string; opening: number; fixed: number; reserve: number; salary: number; payday: number; saving: number }
export type Preferences = {
  mode: 'cash' | 'spread'
  afterSave?: 'back' | 'stay' | 'overview'
  colorScheme?: 'green_in' | 'red_in'
  privacyMode?: boolean
  persona?: string[]
  hiddenGroups?: string[]
  pinnedCategories?: string[]
  onboarded?: boolean
  defaultAccountId?: string
  defaultFlow?: Flow
  startPage?: 'overview' | 'entry'
  homeModules?: string[]
  currency?: string
  exchangeRates?: Record<string, number>
  monthRolloverTarget?: 'none' | 'next_month' | 'wish'
  monthRolloverWishId?: string
  monthRolloverHistory?: string[]
}
export type RecurringItem = {
  id: string; name: string; flow: Flow; cents: number; category: string; dayOfMonth: number; note: string
  enabled: boolean; lastBookedMonth?: string; interval?: 'monthly' | 'weekly' | 'yearly'; monthOfYear?: number; autoBook?: boolean; lastBookedDate?: string; accountId?: string
}
export type EntryTemplate = {
  id: string; name: string; flow: Flow; cents: number; category: string; note: string; accountId?: string; pinned: boolean
}
export type MerchantRule = {
  id: string; keyword: string; flow: Flow; category: string; accountId?: string; hits: number
}
export type InboxDraft = {
  id: string; date: string; cents: number; flow: Flow; category: string; note: string; accountId?: string
  source: 'recurring' | 'import' | 'quick' | 'shortcut'; createdAt: string
}
export type CategoryBudget = {
  id: string; month: string; category: string; limitCents: number
}
export const debtKinds = { credit: '信用卡账单', credit_line: '花呗 / 白条', installment: '消费分期', loan: '房贷 / 车贷', personal: '亲友借款' } as const
export type DebtKind = keyof typeof debtKinds
export type RepaymentRecord = {
  id: string; date: string; amount: number; period?: number; entryId?: string; note: string
  principalCents?: number; interestCents?: number; interestEntryId?: string
}
export type DebtItem = {
  id: string; name: string; institution: string; kind: DebtKind
  totalCents: number; remainingCents: number; monthlyCents: number
  totalPeriods: number; paidPeriods: number; dueDay: number; apr: number
  note: string; active: boolean; records: RepaymentRecord[]
  repayMethod?: RepayMethod; accountId?: string
}
export type Ledger = {
  entries: Entry[]; holdings: Holding[]; wishes: Wish[]; plans: Plan[]; zeroDays: string[]
  preferences: Preferences; recurring?: RecurringItem[]; debts?: DebtItem[]
  accounts?: Account[]; snapshots?: Snapshot[]
  templates?: EntryTemplate[]; rules?: MerchantRule[]; inbox?: InboxDraft[]; categoryBudgets?: CategoryBudget[]
}

export function emptyLedger(): Ledger {
  return { entries: [], holdings: [], wishes: [], plans: [], zeroDays: [], preferences: { mode: 'cash' } }
}
/** Keep financial data when loading a ledger created by an older version. */
export function normalizeLedger(data: Ledger): Ledger {
  const srcPrefs = data.preferences ?? { mode: 'cash' }
  const preferences: Preferences = { mode: srcPrefs.mode ?? 'cash' }
  if (srcPrefs.afterSave !== undefined) preferences.afterSave = srcPrefs.afterSave
  if (srcPrefs.colorScheme !== undefined) preferences.colorScheme = srcPrefs.colorScheme
  if (srcPrefs.privacyMode !== undefined) preferences.privacyMode = srcPrefs.privacyMode
  if (srcPrefs.persona !== undefined) preferences.persona = srcPrefs.persona
  if (srcPrefs.hiddenGroups !== undefined) preferences.hiddenGroups = srcPrefs.hiddenGroups
  if (srcPrefs.pinnedCategories !== undefined) preferences.pinnedCategories = srcPrefs.pinnedCategories
  if (srcPrefs.onboarded !== undefined) preferences.onboarded = srcPrefs.onboarded
  if (srcPrefs.defaultAccountId !== undefined) preferences.defaultAccountId = srcPrefs.defaultAccountId
  if (srcPrefs.defaultFlow !== undefined) preferences.defaultFlow = srcPrefs.defaultFlow
  if (srcPrefs.startPage !== undefined) preferences.startPage = srcPrefs.startPage
  if (srcPrefs.homeModules !== undefined) preferences.homeModules = srcPrefs.homeModules
  if (srcPrefs.currency !== undefined) preferences.currency = srcPrefs.currency
  if (srcPrefs.exchangeRates !== undefined) preferences.exchangeRates = srcPrefs.exchangeRates
  if (srcPrefs.monthRolloverTarget !== undefined) preferences.monthRolloverTarget = srcPrefs.monthRolloverTarget
  if (srcPrefs.monthRolloverWishId !== undefined) preferences.monthRolloverWishId = srcPrefs.monthRolloverWishId
  if (srcPrefs.monthRolloverHistory !== undefined) preferences.monthRolloverHistory = srcPrefs.monthRolloverHistory
  const result: Ledger = {
    entries: data.entries, holdings: data.holdings, wishes: data.wishes, plans: data.plans,
    zeroDays: data.zeroDays, preferences,
    recurring: data.recurring ?? [], debts: data.debts ?? [],
    accounts: data.accounts ?? [], snapshots: data.snapshots ?? [],
    templates: data.templates ?? [], rules: data.rules ?? [],
    inbox: data.inbox ?? [], categoryBudgets: data.categoryBudgets ?? [],
  }
  return result
}
export function localDay(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
export function day(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01' || value > '2200-12-31') return NaN
  const time = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time / 86400000 : NaN
}
export function moveDays(value: string, count: number) {
  return new Date((day(value) + count) * 86400000).toISOString().slice(0, 10)
}
export function moveMonths(value: string, count: number) {
  const [year, month, date] = value.split('-').map(Number)
  const last = new Date(Date.UTC(year, month + count, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1 + count, Math.min(date, last))).toISOString().slice(0, 10)
}
export function parseMoney(value: string, zero = false): number {
  const raw = String(value).trim()
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(raw)) throw new Error(t('请输入金额，最多保留两位小数'))
  const [whole, decimal = ''] = raw.split('.')
  const amount = Number(whole) * 100 + Number(decimal.padEnd(2, '0'))
  if (amount === 0 && !zero) throw new Error(t('金额需要大于零'))
  return amount
}
export const currencySymbols: Record<string, string> = {
  CNY: '¥', USD: '$', HKD: 'HK$', JPY: 'JPY¥', EUR: '€', GBP: '£',
}
export function money(cents: number, currency = 'CNY'): string {
  const symbol = currencySymbols[currency] ?? '¥'
  const [whole, fraction] = (Math.abs(cents) / 100).toFixed(2).split('.')
  return (cents < 0 ? '−' : '') + symbol + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction
}
export function displayMoney(cents: number, masked = false, currency = 'CNY'): string {
  const symbol = currencySymbols[currency] ?? '¥'
  return masked ? `${symbol}••••` : money(cents, currency)
}
export function isNav(holding: Holding) {
  return !holding.amountOnly && (holding.type === 'stock' || holding.type === 'fund' || (holding.type === 'wealth' && holding.method === 'nav'))
}
function factor(holding: Holding, until: string) {
  const days = day(until) - day(holding.start)
  if (days <= 0) return 0
  if (holding.basis !== 2) return days / (holding.basis === 1 ? 360 : 365)
  const monthsBetween = (Number(until.slice(0, 4)) - Number(holding.start.slice(0, 4))) * 12 + Number(until.slice(5, 7)) - Number(holding.start.slice(5, 7))
  const months = monthsBetween - Number(moveMonths(holding.start, monthsBetween) > until)
  return months / 12 + (day(until) - day(moveMonths(holding.start, months))) / 365
}
export function interest(holding: Holding, from: string, to: string) {
  const left = from > holding.start ? from : holding.start
  const right = holding.end && holding.end < to ? holding.end : to
  if (isNav(holding) || holding.amountOnly || holding.rateUnknown || holding.basisConfirmed === false || holding.type === 'other' || left >= right) return 0
  const base = holding.type === 'bond' ? holding.face : holding.principal
  return Math.round(base * holding.rate / 100 * (factor(holding, right) - factor(holding, left)))
}
/** Half-open accrual periods. Cumulative rounding keeps every cent when months are split. */
export function receiptShare(receipt: Receipt, from: string, to: string): number {
  if (!receipt.periodEnd) return receipt.period >= from && receipt.period < to ? receipt.amount : 0
  const length = day(receipt.periodEnd) - day(receipt.period)
  if (!(length > 0)) return 0
  const cumulative = (until: string) => {
    const elapsed = Math.max(0, Math.min(length, day(until) - day(receipt.period)))
    const whole = Math.floor(receipt.amount / length), remainder = receipt.amount % length
    return whole * elapsed + Math.floor((remainder * elapsed + length / 2) / length)
  }
  return Math.max(0, cumulative(to) - cumulative(from))
}
export function receiptPeriod(receipt: Receipt) {
  return receipt.periodEnd ? `${receipt.period} 至 ${moveDays(receipt.periodEnd, -1)}` : receipt.period.slice(0, 7)
}
export function periodSettled(receipts: Receipt[], from: string, to: string) {
  const ranges = receipts.filter(receipt => receipt.settled && receipt.periodEnd && receipt.period < to && receipt.periodEnd > from)
    .sort((a, b) => a.period.localeCompare(b.period))
  let covered = from
  for (const receipt of ranges) {
    if (receipt.period > covered) break
    if (receipt.periodEnd! > covered) covered = receipt.periodEnd!
    if (covered >= to) return true
  }
  return false
}
function attributedYield(holding: Holding, receipts: Receipt[], first: string, next: string) {
  const paid = receipts.reduce((sum, receipt) => sum + receiptShare(receipt, first, next), 0)
  if (receipts.some(receipt => !receipt.periodEnd && receipt.settled && receipt.period >= first && receipt.period < next)) return { paid, projection: paid }
  const ranged = receipts.filter(receipt => receipt.periodEnd && receipt.period < next && receipt.periodEnd > first)
  const boundaries = [...new Set([first, next, ...ranged.filter(receipt => receipt.settled).flatMap(receipt => [
    receipt.period > first ? receipt.period : first, receipt.periodEnd! < next ? receipt.periodEnd! : next
  ])])].sort()
  let projection = 0
  for (let index = 1; index < boundaries.length; index++) {
    const from = boundaries[index - 1], to = boundaries[index]
    const received = ranged.reduce((sum, receipt) => sum + receiptShare(receipt, from, to), 0)
    const expected = interest(holding, first, to) - interest(holding, first, from)
    projection += periodSettled(ranged, from, to) ? received : Math.max(expected, received)
  }
  return { paid, projection: Math.max(projection, paid) }
}
export function valuation(holding: Holding, today: string) {
  const month = today.slice(0, 7), first = month + '-01'
  const floating = isNav(holding), reference = holding.type === 'wealth' && !floating
  const receipts = holding.receipts.filter(receipt => receipt.date <= today)
  const cash = receipts.reduce((sum, receipt) => sum + (receipt.date.startsWith(month) ? receipt.amount : 0), 0)
  if (holding.status === 'matured') {
    return {
      value: 0, floating, reference, pnl: 0, change: null, daily: 0,
      maturity: holding.end && !floating ? interest(holding, holding.start, holding.end) : null,
      estimate: 0, cash, adjustment: 0, pending: 0, daysLeft: null, alert: false,
    }
  }
  const value = floating ? Math.round(holding.units * holding.price * 100) : holding.principal
  const { paid, projection } = attributedYield(holding, receipts, first, moveMonths(first, 1))
  const estimate = interest(holding, first, moveMonths(first, 1))
  const included = !floating && holding.include
  const daysLeft = holding.end ? day(holding.end) - day(today) : null
  return {
    value, floating, reference, pnl: floating ? value - holding.principal : 0,
    change: floating && holding.previous !== null ? Math.round(holding.units * (holding.price - holding.previous) * 100) : null,
    daily: holding.quote?.kind === 'money' && holding.quote.incomePer10k !== undefined && !holding.rateUnknown && holding.start <= today
      ? Math.round(holding.principal * holding.quote.incomePer10k / 10000)
      : interest(holding, today, moveDays(today, 1)),
    maturity: holding.end && !floating ? interest(holding, holding.start, holding.end) : null,
    estimate, cash, adjustment: included ? projection - cash : 0, pending: included ? projection - paid : 0,
    daysLeft, alert: daysLeft !== null && holding.reminder !== null && daysLeft <= holding.reminder,
  }
}
export function planFor(data: Ledger, today: string): Plan {
  const id = today.slice(0, 7)
  const current = data.plans.find(plan => plan.id === id)
  if (current) return current
  const previous = data.plans.filter(plan => plan.id < id).sort((a, b) => b.id.localeCompare(a.id))[0]
  return { id, opening: 0, fixed: previous?.fixed ?? 0, reserve: previous?.reserve ?? 0, salary: previous?.salary ?? 0, payday: previous?.payday ?? 1, saving: previous?.saving ?? 0 }
}
function unbookedRecurringCentsForMonth(item: RecurringItem, month: string): number {
  if (!item.enabled || (item.flow !== 'fixed' && item.flow !== 'expense')) return 0
  const interval = item.interval ?? 'monthly'
  if (interval === 'yearly') {
    if (item.lastBookedMonth?.slice(0, 4) === month.slice(0, 4)) return 0
    const targetMonth = item.monthOfYear ?? 1
    return Number(month.slice(5, 7)) === targetMonth ? item.cents : 0
  }
  if (interval === 'weekly') {
    const targetWd = ((item.dayOfMonth - 1) % 7) + 1
    const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate()
    let remaining = 0
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${month}-${String(d).padStart(2, '0')}`
      const wd = ((new Date(ds + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1
      if (wd !== targetWd) continue
      if (item.lastBookedDate && (ds <= item.lastBookedDate || day(ds) - day(item.lastBookedDate) < 7)) continue
      remaining++
    }
    return remaining * item.cents
  }
  return item.lastBookedMonth === month ? 0 : item.cents
}
export function budget(data: Ledger, today: string) {
  const plan = planFor(data, today)
  const entries = data.entries.filter(entry => entry.date <= today && entry.date.startsWith(plan.id))
  const entryMap = new Map(data.entries.map(entry => [entry.id, entry]))
  let earned = 0, spent = 0, fixedPaid = 0
  for (const entry of entries) {
    if (entry.flow === 'fixed') { if (entry.reimburse !== 'pending') fixedPaid += entry.cents }
    else if (entry.flow === 'expense') { if (entry.reimburse !== 'pending') spent += entry.cents }
    else if (entry.flow === 'refund') spent -= entry.cents
    else if (entry.flow === 'income' || entry.flow === 'salary') earned += entry.cents
  }
  const unbookedRecurring = (data.recurring ?? [])
    .reduce((sum, item) => sum + unbookedRecurringCentsForMonth(item, plan.id), 0)
  const debts = data.debts ?? []
  const unpaidDebts = debts
    .filter(debt => debt.active && debt.remainingCents > 0 && debt.kind !== 'credit' && debt.kind !== 'credit_line' && debt.monthlyCents > 0)
    .reduce((sum, debt) => {
      const paidThisMonth = debt.records.filter(r => r.date <= today && r.date.startsWith(plan.id)).reduce((s, r) => s + r.amount, 0)
      const expected = Math.min(debt.remainingCents + paidThisMonth, debt.monthlyCents)
      return sum + Math.max(0, expected - paidThisMonth)
    }, 0)
  const debtTransferPaid = debts
    .filter(debt => debt.kind !== 'credit' && debt.kind !== 'credit_line')
    .reduce((sum, debt) => sum + debt.records
      .filter(r => r.date <= today && r.date.startsWith(plan.id) && r.entryId)
      .reduce((s, r) => {
        const linked = entryMap.get(r.entryId!)
        if (!linked || linked.flow !== 'transfer') return s
        return s + (r.principalCents ?? linked.cents)
      }, 0), 0)
  const autoReserved = unbookedRecurring + unpaidDebts
  const reserved = data.wishes
    .flatMap(wish => wish.allocations)
    .filter(item => !item.excludeBudget && item.date <= today && item.date.startsWith(plan.id))
    .reduce((sum, item) => sum + item.cents, 0)
  const positions = data.holdings.map(holding => valuation(holding, today))
  const receipts = positions.reduce((sum, position) => sum + position.cash, 0)
  const fixed = Math.max(fixedPaid + debtTransferPaid + autoReserved, plan.fixed)
  const cash = plan.opening + earned + receipts - fixed - plan.reserve - reserved - spent
  const spread = cash + positions.reduce((sum, position) => sum + position.adjustment, 0)
  return {
    cash, spread, earned, receipts, spent, fixed, fixedPaid, autoReserved, unbookedRecurring, unpaidDebts, debtTransferPaid,
    reserved, plan, pending: positions.reduce((sum, position) => sum + position.pending, 0),
    daily: positions.reduce((sum, position) => sum + (position.reference ? 0 : position.daily), 0),
    configured: data.plans.some(item => item.id === plan.id) || earned > 0 || positions.some(position => position.cash > 0 || position.adjustment !== 0),
  }
}
export function wishLinkedYield(data: Ledger, wish: Wish, through?: string): number {
  if (!wish.linkedHoldingId) return 0
  const asset = data.holdings.find(item => item.id === wish.linkedHoldingId)
  if (!asset) return 0
  const since = wish.linkedSince || ''
  return asset.receipts
    .filter(receipt => (!since || receipt.date >= since) && (!through || receipt.date <= through))
    .reduce((sum, receipt) => sum + receipt.amount, 0)
}
export function saved(wish: Wish, data?: Ledger, through?: string) {
  if (wish.status === 'completed' && (!through || !wish.completedDate || through >= wish.completedDate)) {
    return wish.completedSavedCents ?? wish.target
  }
  const allocated = wish.allocations.reduce((sum, item) => !through || item.date <= through ? sum + item.cents : sum, 0)
  return wish.initial + allocated + (data ? wishLinkedYield(data, wish, through) : 0)
}
export function forecast(data: Ledger, wish: Wish, today: string) {
  const from = moveDays(today, -29), plan = planFor(data, today)
  const entries = data.entries.filter(entry => entry.date >= from && entry.date <= today)
  const covered = new Set([...entries.map(entry => entry.date), ...data.zeroDays.filter(date => date >= from && date <= today)]).size
  const first = today.slice(0, 7) + '-01'
  const planDaily = plan.saving / (day(moveMonths(first, 1)) - day(first))
  let daily: number
  if (covered >= 7) {
    const net = entries.reduce((sum, entry) => {
      if (entry.flow === 'expense' || entry.flow === 'fixed') return entry.reimburse === 'pending' ? sum : sum - entry.cents
      if (entry.flow === 'income' || entry.flow === 'salary' || entry.flow === 'refund') return sum + entry.cents
      return sum
    }, 0)
    const income = data.holdings.flatMap(holding => holding.receipts).filter(item => item.date >= from && item.date <= today).reduce((sum, item) => sum + item.amount, 0)
    let withheld = 0
    for (const month of new Set([from.slice(0, 7), today.slice(0, 7), moveDays(from, 15).slice(0, 7)])) {
      const start = month + '-01', next = moveMonths(start, 1)
      const count = Math.max(0, Math.min(day(next), day(today) + 1) - Math.max(day(start), day(from)))
      const datedPlan = planFor(data, start)
      const fixedPaid = entries.filter(item => item.flow === 'fixed' && item.reimburse !== 'pending' && item.date.startsWith(month)).reduce((sum, item) => sum + item.cents, 0)
      const portion = count / (day(next) - day(start))
      withheld += datedPlan.reserve * portion + Math.max(0, datedPlan.fixed * portion - fixedPaid)
    }
    const actualDaily = (net + income - withheld) / 30
    if (covered === 30) {
      daily = actualDaily
    } else {
      const w = covered / 30
      daily = w * (actualDaily * 30 / covered) + (1 - w) * planDaily
    }
  } else {
    daily = planDaily
  }
  const currentSaved = saved(wish, data, today)
  const gap = Math.max(0, wish.target - currentSaved)
  const allocated = daily * wish.share / 100
  let daysToDeadline: number | null = null
  let requiredDaily: number | null = null
  let requiredMonthly: number | null = null
  if (wish.deadline && Number.isFinite(day(wish.deadline))) {
    daysToDeadline = day(wish.deadline) - day(today)
    if (daysToDeadline > 0) {
      requiredDaily = gap > 0 ? Math.ceil(gap / daysToDeadline) : 0
      requiredMonthly = Math.ceil(requiredDaily * 30)
    }
  }
  return {
    gap, covered, daily: allocated,
    days: gap === 0 ? 0 : allocated > 0 ? Math.ceil(gap / allocated) : null,
    daysToDeadline, requiredDaily, requiredMonthly,
  }
}
