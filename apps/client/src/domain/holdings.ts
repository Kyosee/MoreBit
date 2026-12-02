import { day, moveDays, moveMonths, type Entry, type Holding, type Ledger, type NavPoint, type PaymentPlan, type Receipt } from './finance.ts'
import { saveEntry, saveReceipt } from './bookkeeping.ts'

export function recordHoldingNav(holding: Holding, nextPrice: number, date: string): NavPoint[] {
  if (!Number.isFinite(nextPrice) || nextPrice <= 0) throw Error('请填写大于零的单位净值或股价')
  if (!Number.isFinite(day(date))) throw Error('请选择有效的估值日期')
  if (!Number.isSafeInteger(Math.round(nextPrice * holding.units * 100)) || nextPrice * holding.units * 100 > 1e13) {
    throw Error('持仓市值超出可记录范围')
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
  if (existing >= 0) throw Error('该项资产已存在')
  data.holdings.push(holding)
  let transferEntry: Entry | undefined
  if (options?.sourceAccountId) {
    const account = (data.accounts ?? []).find(a => a.id === options.sourceAccountId && !a.archived)
    if (!account) throw Error('所选资金来源账户不存在或已归档')
    transferEntry = {
      id: options.transferEntryId || ('fund-' + holding.id).slice(0, 80),
      date: holding.start <= today ? holding.start : today,
      cents: holding.principal,
      flow: 'transfer',
      category: '买入资产',
      note: `${holding.name} · 资金转入持仓`.slice(0, 120),
      accountId: account.id,
    }
    saveEntry(data, transferEntry, today)
  }
  return { holding, transferEntry }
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
  if (!holding) throw Error('该项资产已移除')
  if (holding.status === 'matured') throw Error('该资产已完成到期处理')
  if (!holding.end) throw Error('活期或无到期日资产无需到期处理')
  if (!Number.isFinite(day(options.date)) || options.date > today || options.date < holding.start) throw Error('请选择有效的处理日期')

  const interestCents = options.interestCents ?? 0
  if (!Number.isSafeInteger(interestCents) || interestCents < 0 || interestCents >= 1e13) throw Error('请输入有效的实收利息')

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
        note: holding.name + ' · 本金到账',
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
  if (!Number.isFinite(newRate) || newRate < 0 || newRate > 100) throw Error('新利率应为 0 至 100%')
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
}

export const ASSET_PRESETS: AssetPreset[] = [
  { id: 'cd-3y', name: '大额存单（3 年）', type: 'term', method: 'reference', paymentEvery: 0, basis: 2, termMonths: 36, certificate: '存单', defaultRate: 2.15 },
  { id: 'tbond-3y', name: '储蓄国债（电子式 · 按年付息）', type: 'bond', method: 'reference', paymentEvery: 12, basis: 2, termMonths: 36, certificate: '银行卡 / 电子账户', defaultRate: 2.18 },
  { id: 'mmf', name: '货币基金 / 余额宝', type: 'demand', method: 'reference', paymentEvery: 1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 1.65 },
  { id: 'wealth', name: '银行理财（稳健型）', type: 'wealth', method: 'reference', paymentEvery: -1, basis: 0, termMonths: 12, certificate: '银行卡 / 电子账户', defaultRate: 2.75 },
  { id: 'index-fund', name: '指数基金（净值型）', type: 'fund', method: 'nav', paymentEvery: -1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
  { id: 'stock', name: '股票持仓（净值型）', type: 'stock', method: 'nav', paymentEvery: -1, basis: 0, termMonths: null, certificate: '银行卡 / 电子账户', defaultRate: 0 },
]

/** Remembers last used annual rate for the same institution and term duration (months). */
export function rememberedAssetRate(data: Ledger, institution: string, termMonths?: number | null): number | null {
  const inst = institution.trim()
  if (!inst) return null
  const matches = [...data.holdings]
    .reverse()
    .filter(h => h.institution.trim() === inst && h.method !== 'nav' && h.type !== 'stock' && h.type !== 'fund' && h.rate > 0)
  if (!matches.length) return null
  if (termMonths && termMonths > 0) {
    const exactTerm = matches.find(h => {
      if (!h.end) return false
      const m = (Number(h.end.slice(0, 4)) - Number(h.start.slice(0, 4))) * 12 + (Number(h.end.slice(5, 7)) - Number(h.start.slice(5, 7)))
      return Math.abs(m - termMonths) <= 1
    })
    if (exactTerm) return exactTerm.rate
  }
  return matches[0].rate
}
