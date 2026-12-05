// These retired keys are ignored when reading older sync documents.
export const isRetiredRecord = (key: unknown): boolean => typeof key === 'string'
  && /^(?:(?:outfits|purchases|rewards|haven)\/[^/]+|prefs\/(?:pet|gift|reduceMotion))$/.test(key)
const dates=(value: unknown):value is string=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1900-01-01'||value>'2200-12-31')return false
  const time=Date.parse(value+'T00:00:00Z')
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value
}
const object=(value:unknown):value is Record<string,any>=>!!value&&typeof value==='object'&&!Array.isArray(value)
const text=(value:unknown,max=120,min=1)=>typeof value==='string'&&value.length>=min&&value.length<=max
const id=(value:unknown)=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(value)
const range=(value:unknown,min:number,max:number):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max
const cash=(value:unknown,min=0)=>range(value,min,1e13)
const signedCash=(value:unknown)=>range(value,-1e13,1e13)
const decimal=(value:unknown,min=0,max=1e12)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max
const flows=['expense','income','salary','fixed','refund','transfer','borrow','lend','collect','adjust']
function validChangeHeader(change: any) {
  return object(change) && text(change.key, 100) && id(change.opId) && range(change.base, 0, Number.MAX_SAFE_INTEGER)
}

/** Keep dormant preview rows intact when uploading edits to an existing financial document. */
export const isPausedGameRecord = (key: unknown): boolean => typeof key === 'string'
  && /^(?:game\/(?:profile|grants|season_\d{4}-\d{2})|prefs\/gameEnabled)$/.test(key)

export function validateChange(change:any) {
  if(!validChangeHeader(change))return false
  const key=String(change.key),[group,item,extra]=key.split('/'),value=change.value
  if(extra!==undefined||!id(item)||!['entries','holdings','plans','wishes','prefs','days','recurring','debts','accounts','snapshots','templates','rules','inbox','budgets'].includes(group))return false
  if(group==='prefs'){
    if(item==='mode')return ['cash','spread'].includes(value)
    if(item==='afterSave')return value===null||['back','stay','overview'].includes(value)
    if(item==='colorScheme')return value===null||['green_in','red_in'].includes(value)
    if(item==='privacyMode'||item==='onboarded')return value===null||typeof value==='boolean'
    if(item==='persona')return value===null||(Array.isArray(value)&&value.length<=12&&value.every((s:any)=>text(s,30)))
    if(item==='hiddenGroups')return value===null||(Array.isArray(value)&&value.length<=20&&value.every((s:any)=>text(s,30)))
    if(item==='pinnedCategories')return value===null||(Array.isArray(value)&&value.length<=30&&value.every((s:any)=>text(s,60)))
    if(item==='defaultAccountId'||item==='monthRolloverWishId')return value===null||id(value)
    if(item==='defaultFlow')return value===null||flows.includes(value)
    if(item==='startPage')return value===null||['overview','entry'].includes(value)
    if(item==='homeModules')return value===null||(Array.isArray(value)&&value.length<=12&&value.every((s:any)=>text(s,30)))
    if(item==='currency')return value===null||text(value,8)
    if(item==='exchangeRates')return value===null||(object(value)&&Object.keys(value).length<=20&&Object.entries(value).every(([k,v])=>text(k,8)&&decimal(v,0.0001,100000)))
    if(item==='monthRolloverTarget')return value===null||['none','next_month','wish'].includes(value)
    if(item==='monthRolloverHistory')return value===null||(Array.isArray(value)&&value.length<=240&&value.every((m:any)=>dates(m+'-01')))
    return false
  }
  if(group==='days')return dates(item)&&(value===null||value===item)
  if(group==='plans'&&!dates(item+'-01'))return false
  if(group==='snapshots'&&!dates(item+'-01')&&!dates(item))return false
  if(value===null)return true
  if(!object(value)||value.id!==item)return false
  if(group==='accounts')return text(value.name,60)&&['ewallet','debit','credit','cash','invest','other'].includes(value.kind)&&text(value.icon,40)
    &&range(value.order,0,1000)&&signedCash(value.openingCents)&&dates(value.openingDate)&&typeof value.archived==='boolean'
    &&(value.creditLimit===undefined||cash(value.creditLimit))&&(value.billDay===undefined||range(value.billDay,1,31))
    &&(value.dueDay===undefined||range(value.dueDay,1,31))&&(value.lastReconciledDate===undefined||dates(value.lastReconciledDate))
  if(group==='snapshots')return dates(value.date)&&(item.length!==10||item===value.date)&&signedCash(value.accountsCents)&&signedCash(value.holdingsCents)&&signedCash(value.debtsCents)&&signedCash(value.netWorthCents)&&(value.accountNetCents===undefined||signedCash(value.accountNetCents))
  if(group==='debts')return text(value.name,60)&&text(value.institution,60,0)&&['credit','credit_line','installment','loan','personal'].includes(value.kind)
    &&cash(value.totalCents,1)&&cash(value.remainingCents)&&value.remainingCents<=value.totalCents&&cash(value.monthlyCents)&&range(value.totalPeriods,0,600)&&range(value.paidPeriods,0,value.totalPeriods)
    &&range(value.dueDay,1,31)&&decimal(value.apr,0,100)&&text(value.note,120,0)&&typeof value.active==='boolean'
    &&(value.repayMethod===undefined||['custom','equal_payment','equal_principal','interest_first','lump_sum'].includes(value.repayMethod))
    &&(value.accountId===undefined||id(value.accountId))
    &&Array.isArray(value.records)&&value.records.length<=1000
    &&value.records.every((row:any)=>object(row)&&id(row.id)&&dates(row.date)&&cash(row.amount,1)&&text(row.note,120,0)&&(row.period===undefined||range(row.period,1,600))&&(row.entryId===undefined||id(row.entryId))
      &&(row.principalCents===undefined||cash(row.principalCents))&&(row.interestCents===undefined||cash(row.interestCents))&&(row.interestEntryId===undefined||id(row.interestEntryId)))
    &&new Set(value.records.map((row:any)=>row.id)).size===value.records.length
  if(group==='recurring')return text(value.name,60)&&cash(value.cents,1)&&flows.includes(value.flow)&&text(value.category,60)&&range(value.dayOfMonth,1,31)&&text(value.note,120,0)&&typeof value.enabled==='boolean'&&(value.lastBookedMonth===undefined||dates(value.lastBookedMonth+'-01'))&&(value.interval===undefined||['monthly','weekly','yearly'].includes(value.interval))&&(value.monthOfYear===undefined||range(value.monthOfYear,1,12))&&(value.autoBook===undefined||typeof value.autoBook==='boolean')&&(value.lastBookedDate===undefined||dates(value.lastBookedDate))&&(value.accountId===undefined||id(value.accountId))
  if(group==='templates')return text(value.name,60)&&flows.includes(value.flow)&&cash(value.cents,1)&&text(value.category,60)&&text(value.note,120,0)&&typeof value.pinned==='boolean'&&(value.accountId===undefined||id(value.accountId))
  if(group==='rules')return text(value.keyword,60)&&flows.includes(value.flow)&&text(value.category,60)&&range(value.hits,0,1000000)&&(value.accountId===undefined||id(value.accountId))
  if(group==='inbox')return dates(value.date)&&cash(value.cents,1)&&flows.includes(value.flow)&&text(value.category,60)&&text(value.note,120,0)&&['recurring','import','quick','shortcut'].includes(value.source)&&text(value.createdAt,40)&&(value.accountId===undefined||id(value.accountId))
  if(group==='budgets')return dates(value.month+'-01')&&text(value.category,60)&&cash(value.limitCents,1)
  if(group==='entries')return dates(value.date)&&cash(value.cents,1)&&flows.includes(value.flow)&&text(value.category,60)&&text(value.note,120,0)
    &&(value.accountId===undefined||id(value.accountId))&&(value.toAccountId===undefined||id(value.toAccountId))
    &&!(value.flow==='transfer'&&value.accountId&&value.toAccountId&&value.accountId===value.toAccountId)
    &&(value.adjustDirection===undefined||['in','out'].includes(value.adjustDirection))
    &&(value.tags===undefined||Array.isArray(value.tags)&&value.tags.length<=10&&value.tags.every((tag:any)=>text(tag,24)))
    &&(value.reimburse===undefined||['pending','done'].includes(value.reimburse))
    &&(value.wishId===undefined||id(value.wishId))&&(value.debtId===undefined||id(value.debtId))
    &&(value.refundOf===undefined||id(value.refundOf))
    &&(value.currency===undefined||text(value.currency,8))
    &&(value.originalCents===undefined||cash(value.originalCents,1))
    &&(value.attachment===undefined||text(value.attachment,50000,1))
  if(group==='plans')return ['opening','fixed','reserve','salary','saving'].every(name=>cash(value[name]))&&range(value.payday,1,31)
  if(group==='wishes')return text(value.name,60)&&cash(value.target,1)&&cash(value.initial)&&range(value.share,0,100)&&['headphones','computer','travel','heart','home','study','gift','emergency'].includes(value.image)
    &&(value.status===undefined||['active','completed'].includes(value.status))
    &&(value.completedDate===undefined||dates(value.completedDate))
    &&(value.completedEntryId===undefined||id(value.completedEntryId))
    &&(value.completedSavedCents===undefined||cash(value.completedSavedCents))
    &&(value.linkedHoldingId===undefined||id(value.linkedHoldingId))
    &&(value.linkedSince===undefined||dates(value.linkedSince))
    &&(value.deadline===undefined||dates(value.deadline))
    &&Array.isArray(value.allocations)&&value.allocations.every((row:any)=>object(row)&&id(row.id)&&dates(row.date)&&cash(Math.abs(row.cents),1)&&typeof row.cents==='number'&&(row.excludeBudget===undefined||typeof row.excludeBudget==='boolean'))
  if(!['term','demand','bond','wealth','stock','fund','other'].includes(value.type)||!text(value.name,60)||!text(value.institution,60,0)||!cash(value.principal,1)||!dates(value.start))return false
  if(value.type==='other'&&(value.method!=='reference'||value.rate!==0||value.include||value.end!==''||value.quote!==undefined||value.units!==0||value.price!==0||value.previous!==null||value.face!==0||value.priceHistory!==undefined))return false
  if(value.end!==''&&(!dates(value.end)||value.end<=value.start))return false
  if(['term','bond'].includes(value.type)&&!value.end)return false
  if(value.status!==undefined&&!['active','matured'].includes(value.status))return false
  if(value.payment!==undefined){
    const plan=value.payment
    if(!['term','demand','bond'].includes(value.type)||!object(plan)||![0,1,3,6,12].includes(plan.every)
      ||!dates(plan.first)||plan.first<=value.start||value.end&&plan.first>value.end
      ||plan.every===0&&(!value.end||plan.first!==value.end))return false
  }
  if(value.amountOnly!==undefined&&(typeof value.amountOnly!=='boolean'||value.amountOnly&&(!['fund','stock','wealth'].includes(value.type)||value.method!=='reference'||value.quote!==undefined||value.units!==0||value.price!==0||value.rate!==0||value.include)))return false
  if(value.basisConfirmed!==undefined&&typeof value.basisConfirmed!=='boolean')return false
  if(value.amountDate!==undefined&&(!dates(value.amountDate)||value.amountDate<value.start))return false
  if(value.fundingPrincipal!==undefined&&!cash(value.fundingPrincipal,1))return false
  if(value.history!==undefined&&(!Array.isArray(value.history)||value.history.length>10000||!value.history.every((p:any)=>object(p)&&dates(p.date)&&cash(p.value)&&cash(p.principal)&&decimal(p.units)&&decimal(p.price)&&dates(p.priceDate)&&decimal(p.rate,0,100)&&range(p.basis,0,2)&&typeof p.estimated==='boolean'&&typeof p.active==='boolean'&&typeof p.nav==='boolean'&&['term','demand','bond','wealth','stock','fund','other'].includes(p.type)&&dates(p.start)&&cash(p.face)&&(p.end===''||dates(p.end)))||new Set(value.history.map((p:any)=>p.date)).size!==value.history.length))return false
  if(value.incomeHistory!==undefined&&(!Array.isArray(value.incomeHistory)||value.incomeHistory.length>10000||!value.incomeHistory.every((p:any)=>object(p)&&dates(p.date)&&decimal(p.incomePer10k,-10000,10000))||new Set(value.incomeHistory.map((p:any)=>p.date)).size!==value.incomeHistory.length))return false
  if(value.returns!==undefined&&(!Array.isArray(value.returns)||value.returns.length>10000||!value.returns.every((p:any)=>object(p)&&dates(p.date)&&p.date>=value.start&&signedCash(p.cents)&&['manual','screenshot','market'].includes(p.source))||new Set(value.returns.map((p:any)=>p.date)).size!==value.returns.length))return false
  const floating=!value.amountOnly&&(['stock','fund'].includes(value.type)||value.type==='wealth'&&value.method==='nav')
  if(value.fundingEntryId!==undefined&&!id(value.fundingEntryId))return false
  if(value.cashManagement!==undefined&&(typeof value.cashManagement!=='boolean'||value.cashManagement&&(value.type!=='wealth'||value.method!=='reference')))return false
  if(value.rateUnknown!==undefined&&(typeof value.rateUnknown!=='boolean'||value.rateUnknown&&(value.rate!==0||floating)))return false
  if(value.quote!==undefined){
    const quote=value.quote
    if(!object(quote)||!text(quote.name,60)||typeof quote.auto!=='boolean'||typeof quote.code!=='string')return false
    if(quote.kind==='stock'){if(value.type!=='stock'||!/^(sh|sz)\d{6}$/.test(quote.code))return false}
    else if(quote.kind==='fund'){if(value.type!=='fund'||!/^\d{6}$/.test(quote.code))return false}
    else if(quote.kind==='money'){if(value.type!=='wealth'||value.method!=='reference'||!/^\d{6}$/.test(quote.code))return false}
    else return false
    if(quote.date!==undefined&&!dates(quote.date))return false
    if(quote.incomePer10k!==undefined&&(quote.kind!=='money'||!decimal(quote.incomePer10k,-10000,10000)))return false
  }
  return decimal(value.rate,0,100)&&range(value.basis,0,2)&&range(value.renew,0,2)&&['存单','存折','银行卡 / 电子账户'].includes(value.certificate)
    &&(value.reminder===null||range(value.reminder,0,365))&&typeof value.include==='boolean'&&['reference','nav'].includes(value.method)
    &&cash(value.face)&&decimal(value.units)&&decimal(value.price)&&(value.previous===null||decimal(value.previous))&&dates(value.priceDate)
    &&(value.priceHistory===undefined||(Array.isArray(value.priceHistory)&&value.priceHistory.length<=365&&value.priceHistory.every((pt:any)=>object(pt)&&dates(pt.date)&&decimal(pt.price))))
    &&Array.isArray(value.receipts)&&value.receipts.every((row:any)=>object(row)&&id(row.id)&&cash(row.amount,1)&&dates(row.date)&&dates(row.period)&&row.period>=value.start&&row.period<=row.date&&typeof row.settled==='boolean'
      &&(row.accountId===undefined||id(row.accountId))
      &&(row.periodEnd===undefined||!floating&&dates(row.periodEnd)&&row.periodEnd>row.period&&row.periodEnd<=row.date&&(!value.end||row.periodEnd<=value.end)))
    &&new Set(value.receipts.map((row:any)=>row.id)).size===value.receipts.length
}
