import { t } from './i18n.ts'
import { day, interest, isNav, moveDays, valuation, type Holding, type HoldingReturn, type HoldingState, type Ledger } from './finance.ts'
import { accountsSummary } from './accounts.ts'

function stateOf(asset: Holding, date: string): HoldingState {
  return {
    date, value: valuation(asset, date).value, principal: asset.principal, units: asset.units,
    price: asset.price, priceDate: asset.priceDate, rate: asset.rate, basis: asset.basis,
    estimated: !isNav(asset) && !asset.amountOnly && !asset.rateUnknown && asset.basisConfirmed !== false
      && ['term', 'demand', 'bond'].includes(asset.type),
    active: asset.status !== 'matured', start: asset.start, end: asset.end, face: asset.face, type: asset.type, nav:isNav(asset),
  }
}

export function holdingStateAt(asset: Holding, date: string): HoldingState | undefined {
  return asset.history?.filter(point => point.date <= date).sort((a, b) => b.date.localeCompare(a.date))[0]
}

/** Capture only observed dates. Historical transaction edits recalculate cash, never invent old prices. */
export function capturePortfolio(data: Ledger, date: string, previous?: Ledger) {
  const oldAssets=new Map(previous?.holdings.map(asset=>[asset.id,asset]))
  for (const asset of data.holdings) {
    const before = oldAssets.get(asset.id)
    const state = stateOf(asset, date)
    const prior = before ? stateOf(before, date) : undefined
    const latest=holdingStateAt(asset,date)
    if ((!asset.history?.length || !prior || JSON.stringify(state) !== JSON.stringify(prior))
      && (!latest || JSON.stringify({...latest,date})!==JSON.stringify(state))) {
      const effective = !before && asset.amountDate && asset.amountDate <= date ? asset.amountDate : date
      const history = (asset.history ?? []).filter(point => point.date !== effective)
      history.push({ ...state, date: effective })
      asset.history = history.sort((a, b) => a.date.localeCompare(b.date))
    }
    if(asset.quote?.kind==='money'&&asset.quote.date&&asset.quote.incomePer10k!==undefined){
      asset.incomeHistory=[...(asset.incomeHistory??[]).filter(p=>p.date!==asset.quote!.date),{date:asset.quote.date,incomePer10k:asset.quote.incomePer10k}].sort((a,b)=>a.date.localeCompare(b.date))
    }
  }
  if (!data.holdings.length && !data.accounts?.length && !data.debts?.length && !data.snapshots?.length) return
  const summary = accountsSummary(data, date)
  const holdingsCents = data.holdings.filter(asset => asset.start <= date).reduce((sum, asset) => sum + valuation(asset, date).value, 0)
  const debt = (data.debts ?? []).filter(item => item.active).reduce((sum, item) => sum + item.remainingCents, 0)
  const snapshot = { id: date, date, accountsCents: summary.cashAssets, accountNetCents: summary.totalNet, holdingsCents, debtsCents: debt + summary.creditDebt + summary.accountDeficit, netWorthCents: summary.totalNet + holdingsCents - debt }
  data.snapshots ??= []
  const index = data.snapshots.findIndex(item => item.id === date)
  if (index < 0) data.snapshots.push(snapshot)
  else data.snapshots[index] = snapshot
  const holdingsChanged=JSON.stringify(data.holdings)!==JSON.stringify(previous?.holdings)
  let cashFrom:string|undefined
  if(!previous||JSON.stringify(data.accounts)!==JSON.stringify(previous.accounts))cashFrom='1900-01-01'
  else {
    const entries=new Map(previous.entries.map(entry=>[entry.id,entry]))
    for(const entry of data.entries){
      const old=entries.get(entry.id)
      if(JSON.stringify(entry)!==JSON.stringify(old))cashFrom=[cashFrom,entry.date,old?.date].filter(Boolean).sort()[0]
      entries.delete(entry.id)
    }
    for(const entry of entries.values())cashFrom=[cashFrom,entry.date].filter(Boolean).sort()[0]
  }
  // Recalculate only recorded dates affected by a correction; never create missing history.
  for (const point of data.snapshots) {
    if (point.id.length !== 10 || point.date >= date || point.accountNetCents === undefined) continue
    if(cashFrom&&point.date>=cashFrom){
      const cash = accountsSummary(data, point.date)
      const difference = cash.totalNet - point.accountNetCents
      const oldCredit = point.accountsCents - point.accountNetCents
      point.accountsCents = cash.cashAssets
      point.accountNetCents = cash.totalNet
      point.debtsCents += cash.creditDebt + cash.accountDeficit - oldCredit
      point.netWorthCents += difference
    }
    if(holdingsChanged){
      const value=data.holdings.reduce((sum,asset)=>{
        const state=holdingStateAt(asset,point.date)
        if(!state?.active||state.start>point.date)return sum
        const price=asset.priceHistory?.filter(p=>p.date<=point.date).sort((a,b)=>b.date.localeCompare(a.date))[0]?.price??state.price
        return sum+(state.nav?Math.round(state.units*price*100):state.value)
      },0)
      point.netWorthCents+=value-point.holdingsCents
      point.holdingsCents=value
    }
  }
}

export type DailyReturn = { holding: Holding; cents: number | null; status: 'published' | 'estimated' | 'missing'; date: string; note: string }

export function holdingDailyReturn(asset: Holding, date: string, today: string): DailyReturn {
  const result: DailyReturn = { holding: asset, cents: null, status: 'missing', date, note: t('待更新') }
  if (date > today) return result
  const explicit = asset.returns?.find(point => point.date === date)
  if (explicit) return { ...result, cents: explicit.cents, status: explicit.source==='market'?'estimated':'published', note: explicit.source === 'market' ? t('行情计算') : t('已记录') }
  const state = holdingStateAt(asset, date)
  if (!state?.active || date<state.start || state.end && date >= state.end) return result
  if (state.estimated) {
    const historical = { ...asset, type:state.type, method:'reference' as const, principal: state.principal, rate: state.rate, basis: state.basis, start: state.start, end: state.end, face: state.face, amountOnly: false, rateUnknown: false, basisConfirmed: true }
    return { ...result, cents: interest(historical, state.start, moveDays(date, 1)) - interest(historical, state.start, date), status: 'estimated', note: t('按合同估算') }
  }
  const income=asset.incomeHistory?.find(p=>p.date===date)?.incomePer10k
    ??(asset.quote?.kind==='money'&&asset.quote.date===date?asset.quote.incomePer10k:undefined)
  if (!state.nav&&state.type==='wealth'&&income!==undefined) {
    return { ...result, cents: Math.round(state.principal * income / 10000), status: 'estimated', note: t('按万份收益估算') }
  }
  if (state.nav) {
    const before = holdingStateAt(asset, moveDays(date, -1))
    const currentPrice = state.priceDate===date?state.price:asset.priceHistory?.find(point => point.date === date)?.price
    const previousPrice = before?.priceDate===moveDays(date,-1)?before.price:asset.priceHistory?.find(point => point.date === moveDays(date, -1))?.price
    if (before?.nav && before.units === state.units && before.principal===state.principal && currentPrice !== undefined && previousPrice !== undefined) {
      return { ...result, cents: Math.round(state.units * (currentPrice - previousPrice) * 100), status: 'estimated', note: t('按相邻估值计算，未含费用与分红') }
    }
  }
  return result
}

export function portfolioDailyReturn(data: Ledger, date: string, today: string) {
  const rows = data.holdings.filter(asset => asset.returns?.some(item=>item.date===date)
    || (holdingStateAt(asset,date)?.active ?? (asset.start<=date && asset.status!=='matured')))
    .map(asset => holdingDailyReturn(asset, date, today))
  const known = rows.filter(row => row.cents !== null)
  return { rows, cents: known.reduce((sum, row) => sum + row.cents!, 0), known: known.length, total: rows.length, complete: rows.length > 0 && known.length === rows.length,
    estimated: known.filter(row => row.status === 'estimated').reduce((sum, row) => sum + row.cents!, 0) }
}

export function recordHoldingReturn(asset: Holding, point: HoldingReturn, today: string) {
  if (!Number.isFinite(day(point.date)) || point.date < asset.start || point.date > today) throw Error(t('收益日期应在开始记录日至今天之间'))
  if (!Number.isSafeInteger(point.cents) || Math.abs(point.cents) > 1e13) throw Error(t('请填写有效收益金额，亏损可填负数'))
  asset.returns = [...(asset.returns ?? []).filter(item => item.date !== point.date), point].sort((a, b) => a.date.localeCompare(b.date))
}

/** A new valuation is not a correction to the original cash transfer. */
export function recordHoldingAmount(asset: Holding, cents: number, date: string, today: string) {
  if(isNav(asset))throw Error(t('份额模式请更新单位净值或价格'))
  if(asset.status==='matured')throw Error(t('已结清资产不能更新余额'))
  if(!Number.isSafeInteger(cents)||cents<=0||cents>1e13)throw Error(t('请输入大于零的有效金额'))
  if(!Number.isFinite(day(date))||date<asset.start||date>today)throw Error(t('金额日期应在开始记录日至今天之间'))
  const prior=holdingStateAt(asset,date)
  if(prior?.nav)throw Error(t('该日期为份额模式，请补充对应日期净值'))
  const state=prior?{...prior,date,principal:cents,value:cents}:stateOf({...asset,principal:cents},date)
  asset.history=[...(asset.history??[]).filter(point=>point.date!==date),state].sort((a,b)=>a.date.localeCompare(b.date))
  if(!asset.amountDate||date>=asset.amountDate){
    if(asset.fundingEntryId)asset.fundingPrincipal??=asset.principal
    asset.principal=cents;asset.amountDate=date
  }
}

export function portfolioSeries(data: Ledger, today: string, days: number) {
  return Array.from({ length: days }, (_, index) => {
    const date = moveDays(today, index - days + 1)
    const snapshot = data.snapshots?.find(point => point.id === date)
    const income = portfolioDailyReturn(data, date, today)
    return { date, assets: snapshot ? snapshot.accountsCents + snapshot.holdingsCents : null, netWorth: snapshot?.netWorthCents ?? null,
      income: income.known ? income.cents : null, complete: income.complete, known: income.known, total: income.total }
  })
}
