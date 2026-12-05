import { t } from './i18n.ts'
import { day, isNav, type Holding, type QuoteBinding } from './finance.ts'
import { recordHoldingNav } from './holdings.ts'

export type MarketQuote = { kind: QuoteBinding['kind']; code: string; name: string; date: string; price?: number; rate?: number; incomePer10k?: number }
export type MarketResource = 'fund-info' | 'fund' | 'fund-history' | 'stock'
export type MarketRequest = (resource: MarketResource, code: string) => Promise<unknown>

export function marketCode(kind: QuoteBinding['kind'], raw: string): string {
  let code = raw.trim().toLowerCase()
  if (kind === 'stock') {
    if (/^[569]\d{5}$/.test(code)) code = 'sh' + code
    else if (/^[0123]\d{5}$/.test(code)) code = 'sz' + code
    if (!/^(sh|sz)\d{6}$/.test(code)) throw Error(t('请填写沪深代码，例如 600036 或 sz000001'))
  } else if (!/^\d{6}$/.test(code)) throw Error(t('请填写持仓页上的 6 位基金代码'))
  return code
}

export function marketUrl(resource: MarketResource, code: string): string {
  if (resource === 'stock') return `https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${marketCode('stock', code)},day,,,2,qfq`
  const fund = marketCode('fund', code)
  const endpoint = resource === 'fund-info' ? 'FundMNDetailInformation?FCODE='
    : resource === 'fund-history' ? 'FundMNHisNetList?IsShareNet=true&pageIndex=1&pagesize=20&FCODE=' : 'FundMNFInfo?FCODES='
  return `https://fundmobapi.eastmoney.com/FundMNewApi/${endpoint}${fund}&deviceid=Wap&plat=Wap&product=EFund&version=2.0.0`
}

function number(value: unknown, min: number, max = 1e12): number {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^-?\d+(?:\.\d+)?$/.test(value))) throw Error(t('行情暂未公布有效数据'))
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) throw Error(t('行情数值异常，已保留原记录'))
  return parsed
}

/** Quotes carry China's trading date, which runs up to one day ahead of devices west of UTC+8. */
function quoteDate(value: unknown, today: string): string {
  if (typeof value !== 'string' || !Number.isFinite(day(value)) || day(value) > day(today) + 1) throw Error(t('行情日期异常，已保留原记录'))
  return value > today ? today : value
}

function fundRow(code: string, payload: any) {
  return Array.isArray(payload?.Datas) ? payload.Datas.find((item: any) => item?.FCODE === code) : undefined
}

/** Money funds publish weekend and holiday income in advance, so their latest row can be dated after today. */
export function fundPublishedAhead(code: string, info: any, payload: any, today: string): boolean {
  const row = fundRow(code, payload)
  return typeof info?.Datas?.FTYPE === 'string' && info.Datas.FTYPE.startsWith('货币型') && typeof row?.PDATE === 'string' && row.PDATE > today
}

function moneyOnOrBefore(history: any, today: string) {
  if (history?.Success !== true || !Array.isArray(history.Datas)) throw Error(t('基金行情暂不可用，请稍后重试；也可手动填写'))
  const row = history.Datas.filter((item: any) => typeof item?.FSRQ === 'string' && Number.isFinite(day(item.FSRQ)) && item.FSRQ <= today)
    .sort((a: any, b: any) => b.FSRQ.localeCompare(a.FSRQ))[0]
  if (!row) throw Error(t('行情日期异常，已保留原记录'))
  return { date: row.FSRQ as string, rate: number(row.LJJZ, 0, 100), incomePer10k: number(row.DWJZ, -10000, 10000) }
}

function quoteName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 60) throw Error(t('未找到可核对的产品名称'))
  return value.trim()
}

/** `history` is only needed when the money-fund row was published ahead of today. */
export function parseFundQuote(code: string, info: any, payload: any, today: string, history?: any): MarketQuote {
  if (info?.Success !== true || payload?.Success !== true) throw Error(t('基金行情暂不可用，请稍后重试；也可手动填写'))
  const product = info.Datas
  const row = fundRow(code, payload)
  if (!product || product.FCODE !== code || !row || typeof product.FTYPE !== 'string') throw Error(t('未找到该基金，请核对代码与份额类别'))
  const name = quoteName(row.SHORTNAME)
  if (product.FTYPE.startsWith('货币型')) {
    if (history !== undefined && fundPublishedAhead(code, info, payload, today)) return { kind: 'money', code, name, ...moneyOnOrBefore(history, today) }
    if (typeof row.PDATE !== 'string' || row.PDATE > today) throw Error(t('行情日期异常，已保留原记录'))
    return { kind: 'money', code, name, date: quoteDate(row.PDATE, today), rate: number(row.ACCNAV, 0, 100), incomePer10k: number(row.NAV, -10000, 10000) }
  }
  return { kind: 'fund', code, name, date: quoteDate(row.PDATE, today), price: number(row.NAV, 0.000001) }
}

export function parseStockQuote(code: string, payload: any, today: string): MarketQuote {
  const row = payload?.data?.[code]?.qt?.[code]
  if (payload?.code !== 0 || !Array.isArray(row) || row[2] !== code.slice(2) || !/^\d{14}$/.test(row[30])) throw Error(t('未找到有效的沪深行情，请核对代码'))
  const date = `${row[30].slice(0, 4)}-${row[30].slice(4, 6)}-${row[30].slice(6, 8)}`
  return { kind: 'stock', code, name: quoteName(row[1]), date: quoteDate(date, today), price: number(row[3], 0.000001) }
}

export async function fetchMarketQuote(kind: QuoteBinding['kind'], raw: string, today: string, request: MarketRequest): Promise<MarketQuote> {
  const code = marketCode(kind, raw)
  if (kind === 'stock') return parseStockQuote(code, await request('stock', code), today)
  const [info, data] = await Promise.all([request('fund-info', code), request('fund', code)])
  const history = fundPublishedAhead(code, info, data, today) ? await request('fund-history', code) : undefined
  return parseFundQuote(code, info, data, today, history)
}

export function quoteFitsHolding(holding: Holding, kind: QuoteBinding['kind']): boolean {
  if (holding.amountOnly) return false
  return kind === 'money' ? holding.type === 'wealth' && holding.method === 'reference'
    : kind === 'stock' ? holding.type === 'stock'
      : holding.type === 'fund'
}

export function applyMarketQuote(holding: Holding, quote: MarketQuote): boolean {
  if (!holding.quote || holding.quote.code !== quote.code || holding.quote.kind !== quote.kind || !quoteFitsHolding(holding, quote.kind) || holding.status === 'matured') return false
  if (quote.date < (holding.quote.date ?? '') || isNav(holding) && (quote.date < holding.start || quote.date < holding.priceDate)) return false
  if (isNav(holding)) recordHoldingNav(holding, number(quote.price, 0.000001), quote.date)
  else {
    holding.rate = number(quote.rate, 0, 100)
    holding.rateUnknown = false
  }
  holding.quote = { ...holding.quote, name: quote.name, date: quote.date, ...(quote.kind === 'money' ? { incomePer10k: quote.incomePer10k } : {}) }
  return true
}

/** A late response must not overwrite a user's manual correction or a different binding. */
export function sameQuoteTarget(current: Holding, requested: Holding): boolean {
  return current.status !== 'matured' && current.type === requested.type && current.method === requested.method
    && current.start === requested.start && current.price === requested.price && current.priceDate === requested.priceDate
    && current.rate === requested.rate && current.rateUnknown === requested.rateUnknown
    && JSON.stringify(current.quote) === JSON.stringify(requested.quote)
}

export async function collectMarketQuotes(holdings: Holding[], today: string, request: MarketRequest) {
  const results: { holding: Holding; quote?: MarketQuote; error?: string }[] = []
  const requests = new Map<string, Promise<MarketQuote>>()
  let next = 0
  const worker = async () => {
    while (next < holdings.length) {
      const holding = holdings[next++]
      if (!holding.quote) continue
      const key = holding.quote.kind + ':' + holding.quote.code
      try {
        let pending = requests.get(key)
        if (!pending) { pending = fetchMarketQuote(holding.quote.kind, holding.quote.code, today, request); requests.set(key, pending) }
        results.push({ holding, quote: await pending })
      } catch (error) { results.push({ holding, error: error instanceof Error ? error.message : t('行情更新失败，已保留原记录') }) }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, holdings.length) }, worker))
  return results
}
