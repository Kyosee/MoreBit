import { t } from './i18n.ts'
import { day, isNav, moveDays, moveMonths, type Entry, type Holding, type Ledger, type NavPoint, type PaymentPlan, type Receipt } from './finance.ts'
import { saveEntry, saveReceipt } from './bookkeeping.ts'
import { validateChange } from '../../../shared/ledger-validation.ts'

function validateHolding(holding: Holding, today: string) {
  if (!validateChange({ key: 'holdings/' + holding.id, value: holding, base: 0, opId: 'save' }) || holding.start > today) throw Error(t('资产资料不完整或与已有记录冲突，请核对后保存'))
  if (isNav(holding)
    && (!holding.units || !holding.price || holding.priceDate < holding.start || holding.priceDate > today || !Number.isSafeInteger(Math.round(holding.price * holding.units * 100)) || holding.price * holding.units * 100 > 1e13)) throw Error(t('请核对持有份额、价格及价格日期'))
}

export function recordHoldingNav(holding: Holding, nextPrice: number, date: string): NavPoint[] {
  if (!Number.isFinite(nextPrice) || nextPrice <= 0) throw Error(t('请填写大于零的单位净值或股价'))
  if (!Number.isFinite(day(date))) throw Error(t('请选择有效的估值日期'))
  if (!Number.isSafeInteger(Math.round(nextPrice * holding.units * 100)) || nextPrice * holding.units * 100 > 1e13) {
    throw Error(t('持仓市值超出可记录范围'))
  }
  const history = [...(holding.priceHistory ?? [])]
  if (!history.length && holding.price > 0 && Number.isFinite(day(holding.priceDate))) {
    history.push({ date: holding.priceDate, price: holding.price })
  }
  if (!Number.isFinite(day(holding.priceDate)) || date >= holding.priceDate) {
    if (holding.price !== nextPrice) holding.previous = holding.price
    holding.price = nextPrice
    holding.priceDate = date
  }
  const idx = history.findIndex(pt => pt.date === date)
  if (idx >= 0) history[idx] = { date, price: nextPrice }
  else history.push({ date, price: nextPrice })
  history.sort((a, b) => a.date.localeCompare(b.date))
  holding.priceHistory = history.slice(-120)
  return holding.priceHistory
}

export function createHoldingWithFunding(
  data: Ledger,
  holding: Holding,
  today: string,
  options?: { sourceAccountId?: string; transferEntryId?: string },
): { holding: Holding; transferEntry?: Entry } {
  const existing = data.holdings.findIndex(item => item.id === holding.id)
  if (existing >= 0) throw Error(t('该项资产已存在'))
  validateHolding(holding, today)
  let transferEntry: Entry | undefined
  if (options?.sourceAccountId) {
    const account = (data.accounts ?? []).find(a => a.id === options.sourceAccountId && !a.archived)
    if (!account || account.kind === 'credit') throw Error(t('所选资金来源账户不存在、已归档或为信用账户'))
    if (holding.start < account.openingDate) throw Error(t('买入日期早于账户期初日期；若期初余额已扣款，请选择不联动'))
    transferEntry = {
      id: options.transferEntryId || ('fund-' + holding.id).slice(0, 80),
      date: holding.start <= today ? holding.start : today,
      cents: holding.principal,
      flow: 'transfer',
      category: '买入资产',
      note: t('{name} · 资金转入持仓', { name: t(holding.name) }).slice(0, 120),
      accountId: account.id,
    }
    if (data.entries.some(item => item.id === transferEntry!.id)) throw Error(t('买入流水已存在，请重新添加资产'))
    saveEntry(data, transferEntry, today)
    holding.fundingEntryId = transferEntry.id
  }
  data.holdings.push(holding)
  return { holding, transferEntry }
}

/** Correct the original purchase together with the holding, without creating another transfer. */
export function updateHolding(data: Ledger, holding: Holding, today: string, original?: Holding) {
  const index = data.holdings.findIndex(item => item.id === holding.id)
  if (index < 0) throw Error(t('资产已移除'))
  const previous = data.holdings[index]
  holding = { ...holding }
  if (previous.status === 'matured' && (holding.principal !== previous.principal || holding.start !== previous.start)) throw Error(t('已结清资产的本金和买入日期不能直接修改，请先核对到期转出或续存记录'))
  const sameProduct = (a: Holding, b: Holding) => a.type === b.type && a.method === b.method
    && (!a.quote || !b.quote || a.quote.kind === b.quote.kind && a.quote.code === b.quote.code)
  if (original && previous.status !== original.status) throw Error(t('资产状态已改变，请重新打开后编辑'))
  if (original && sameProduct(holding, original)) {
    if (holding.price === original.price && holding.priceDate === original.priceDate) {
      holding.price = previous.price; holding.priceDate = previous.priceDate
      if (holding.previous === original.previous) holding.previous = previous.previous
      holding.priceHistory = previous.priceHistory
    }
    if (holding.rate === original.rate && !!holding.rateUnknown === !!original.rateUnknown) {
      holding.rate = previous.rate; holding.rateUnknown = previous.rateUnknown
    }
    if (JSON.stringify(holding.quote) === JSON.stringify(original.quote)) holding.quote = previous.quote
  }
  holding.receipts = previous.receipts
  holding.history = previous.history
  holding.returns = previous.returns
  holding.incomeHistory = previous.incomeHistory
  holding.status = previous.status
  holding.fundingEntryId = previous.fundingEntryId
  holding.fundingPrincipal = previous.fundingPrincipal
  holding.priceHistory = undefined
  if (isNav(holding)) {
    if (sameProduct(holding, previous)) {
      holding.priceHistory = (previous.priceHistory ?? (previous.price > 0 ? [{ date: previous.priceDate, price: previous.price }] : []))
        .filter(point => point.date >= holding.start).map(point => ({ ...point }))
      if (holding.price !== previous.price && holding.priceDate >= previous.priceDate && holding.previous === (original ?? previous).previous) holding.previous = previous.price
    } else holding.previous = null
    recordHoldingNav(holding, holding.price, holding.priceDate)
  }
  validateHolding(holding, today)
  if(previous.fundingPrincipal!==undefined&&previous.start!==holding.start)throw Error(t('已有后续金额更新，原买入日期请在账本中核对，不能直接改写'))
  if (previous.fundingEntryId && previous.fundingPrincipal===undefined && (previous.principal !== holding.principal || previous.start !== holding.start)) {
    const entry = data.entries.find(item => item.id === previous.fundingEntryId)
    if (!entry || entry.flow !== 'transfer' || entry.cents !== previous.principal || entry.date !== previous.start || !entry.accountId || entry.toAccountId) {
      throw Error(t('原买入流水已修改或移除，请先在账本核对后再修正金额或日期'))
    }
    const account = data.accounts?.find(item => item.id === entry.accountId)
    if (!account || holding.start < account.openingDate) throw Error(t('修正日期早于来源账户期初日期，或来源账户已移除'))
    saveEntry(data, { ...entry, cents: holding.principal, date: holding.start }, today)
  }
  data.holdings[index] = { ...holding, receipts: previous.receipts, fundingEntryId: previous.fundingEntryId }
}

export type MatureOptions = {
  mode: 0 | 1 | 2
  date: string
  interestCents?: number
  newRate?: number
  newEnd?: string
  targetAccountId?: string
  targetWishId?: string
  newHoldingId: string
  receiptId: string
  transferEntryId?: string
  allocId?: string
}

function nextCycleEnd(start: string, oldEnd: string, fallbackMonths = 12): string {
  const oldDays = day(oldEnd) - day(start)
  const years = Number(oldEnd.slice(0, 4)) - Number(start.slice(0, 4))
  const months = years * 12 + (Number(oldEnd.slice(5, 7)) - Number(start.slice(5, 7)))
  if (months > 0 && moveMonths(start, months) === oldEnd) return moveMonths(oldEnd, months)
  if (oldDays > 0) return moveDays(oldEnd, oldDays)
  return moveMonths(oldEnd, fallbackMonths)
}

export function settleMaturedHolding(data: Ledger, holdingId: string, options: MatureOptions, today: string): { settledHolding: Holding; newHolding?: Holding } {
  const holding = data.holdings.find(item => item.id === holdingId)
  if (!holding) throw Error(t('该项资产已移除'))
  if (holding.status === 'matured') throw Error(t('该资产已完成到期处理'))
  if (!holding.end) throw Error(t('活期或无到期日资产无需到期处理'))
  if (!Number.isFinite(day(options.date)) || options.date > today || options.date < holding.start) throw Error(t('请选择有效的处理日期'))

  const interestCents = options.interestCents ?? 0
  if (!Number.isSafeInteger(interestCents) || interestCents < 0 || interestCents >= 1e13) throw Error(t('请输入有效的实收利息'))

  if (interestCents > 0) {
    const receipt: Receipt = {
      id: options.receiptId,
      amount: interestCents,
      date: options.date,
      period: holding.start,
      periodEnd: holding.end <= options.date ? holding.end : options.date,
      settled: true,
      accountId: options.mode === 0 || options.mode === 1 ? options.targetAccountId : undefined,
    }
    saveReceipt(data, holding.id, receipt, today)
  }

  holding.status = 'matured'
  holding.reminder = null

  if (options.mode === 0) {
    if (options.targetAccountId) {
      const entry: Entry = {
        id: options.transferEntryId || 'mature-' + holding.id,
        date: options.date,
        cents: holding.principal,
        flow: 'transfer',
        category: '存款到期转出',
        note: t('{name} · 本金到账', { name: t(holding.name) }),
        toAccountId: options.targetAccountId,
      }
      saveEntry(data, entry, today)
    }
    if (options.targetWishId) {
      const wish = data.wishes.find(item => item.id === options.targetWishId && item.status !== 'completed')
      if (wish) {
        const baseAllocId = (options.allocId || 'mature-wish-' + holding.id).slice(0, 76)
        // Principal is pre-existing asset money, never part of monthly spendable income.
        wish.allocations.push({
          id: baseAllocId,
          date: options.date,
          cents: holding.principal,
          excludeBudget: true,
        })
        // Interest receipt enters monthly cashflow; reserving it to the wish offsets that inflow cleanly.
        if (interestCents > 0) {
          wish.allocations.push({
            id: baseAllocId + '-int',
            date: options.date,
            cents: interestCents,
          })
        }
      }
    }
    return { settledHolding: holding }
  }

  const newStart = holding.end
  const newEnd = options.newEnd && day(options.newEnd) > day(newStart) ? options.newEnd : nextCycleEnd(holding.start, holding.end)
  const newRate = options.newRate !== undefined ? options.newRate : holding.rate
  if (!Number.isFinite(newRate) || newRate < 0 || newRate > 100) throw Error(t('新利率应为 0 至 100%'))
  const newPrincipal = options.mode === 2 ? holding.principal + interestCents : holding.principal
  let payment: PaymentPlan | undefined
  if (holding.payment) {
    if (holding.payment.every === 0) payment = { every: 0, first: newEnd }
    else {
      const nextFirst = moveMonths(newStart, holding.payment.every)
      payment = { every: holding.payment.every, first: nextFirst <= newEnd ? nextFirst : newEnd }
    }
  }
  const newHolding: Holding = {
    ...holding,
    id: options.newHoldingId,
    principal: newPrincipal,
    rate: newRate,
    start: newStart,
    end: newEnd,
    renew: options.mode,
    reminder: 7,
    status: 'active',
    fundingEntryId: undefined,
    fundingPrincipal: undefined,
    history: undefined,
    returns: undefined,
    incomeHistory: undefined,
    amountDate: undefined,
    quote: undefined,
    rateUnknown: options.newRate !== undefined ? false : holding.rateUnknown,
    receipts: [],
    payment,
  }
  data.holdings.push(newHolding)
  return { settledHolding: holding, newHolding }
}

export type AssetPreset = {
  id: string
  name: string
  type: Holding['type']
  method: Holding['method']
  paymentEvery: 0 | 1 | 3 | 6 | 12 | -1
  basis: number
  termMonths: number | null
  certificate: Holding['certificate']
  defaultRate: number
  institution?: string
  description?: string
  cashManagement?: boolean
  fundCode?: string
}

export const ASSET_PRESETS: AssetPreset[] = [
  { id: 'zhaozhaobao', name: '朝朝宝', institution: '招商银行', description: t('先记录余额；参考收益可稍后补充'), cashManagement: true, type: 'wealth', method: 'reference', paymentEvery: -1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
  { id: 'cc-cash', name: '建信现金添利货币A', institution: '建信基金', description: t('000693 · 请核对持有的份额类别'), fundCode: '000693', cashManagement: true, type: 'wealth', method: 'reference', paymentEvery: -1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
  { id: 'mmf', name: '余额宝', institution: '支付宝', description: t('填余额即可；基金代码以持仓页为准'), cashManagement: true, type: 'wealth', method: 'reference', paymentEvery: -1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
  { id: 'lingqiantong', name: '零钱通', institution: '微信支付', description: t('填余额即可；基金代码以持仓页为准'), cashManagement: true, type: 'wealth', method: 'reference', paymentEvery: -1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
  { id: 'term', name: '定期存款', description: t('按存单填写金额和到期日'), type: 'term', method: 'reference', paymentEvery: 0, basis: 2, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
  { id: 'demand', name: '银行活期余额', type: 'demand', method: 'reference', paymentEvery: -1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
  { id: 'cd-3y', name: '大额存单（3 年）', type: 'term', method: 'reference', paymentEvery: 0, basis: 2, termMonths: 36, certificate: '存单', defaultRate: 0 },
  { id: 'tbond-3y', name: '储蓄国债（电子式 · 按年付息）', type: 'bond', method: 'reference', paymentEvery: 12, basis: 2, termMonths: 36, certificate: '银行卡 / 电子账户', defaultRate: 0 },
  { id: 'wealth', name: '理财', description: t('活钱、现金管理、货币基金及其他理财'), type: 'wealth', method: 'reference', paymentEvery: -1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
  { id: 'index-fund', name: '基金（场外）', type: 'fund', method: 'nav', paymentEvery: -1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
  { id: 'stock', name: '股票 / 场内基金', type: 'stock', method: 'nav', paymentEvery: -1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
  { id: 'bond', name: '债券', type: 'bond', method: 'reference', paymentEvery: -1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
  { id: 'other', name: '其他资产', description: t('先记名称和金额，以后再补资料'), type: 'other', method: 'reference', paymentEvery: -1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
]

export const ASSET_CATEGORIES = [
  { preset: 'term', name: '定期 / 大额存单', description: t('有存期，按约定利率计息') },
  { preset: 'demand', name: '活期存款', description: t('单独跟踪一笔存款的本金和利息') },
  { preset: 'wealth', name: '理财', description: t('现金管理、货币基金及其他理财') },
  { preset: 'index-fund', name: '基金（场外）', description: t('先记当前金额，也可补充份额与净值') },
  { preset: 'stock', name: '股票 / 场内基金', description: t('按证券持仓中的数量和交易价格记录') },
  { preset: 'bond', name: '债券 / 国债', description: t('按票面利率计息；债券基金选基金') },
  { preset: 'other', name: '其他 / 暂不确定', description: t('先记名称和金额就好') },
]

/** Suggest only a matching deposit rate; a different product or term is not a substitute. */
export function rememberedAssetRate(data: Ledger, institution: string, termMonths?: number | null, type: Holding['type'] = 'term'): number | null {
  const inst = institution.trim()
  if (!inst || !['term', 'demand'].includes(type) || type === 'term' && !(termMonths && termMonths > 0)) return null
  const matches = [...data.holdings]
    .reverse()
    .filter(h => h.institution.trim() === inst && h.type === type && h.rate > 0 && !h.rateUnknown)
  if (!matches.length) return null
  if (termMonths && termMonths > 0) {
    return matches.find(h => h.end === moveMonths(h.start, termMonths))?.rate ?? null
  }
  return matches[0].rate
}
