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
const decimal=(value:unknown,min=0,max=1e12)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max
const pets=['cat','calico','siamese','golden','silver','cowcat','ragdoll','maine','shiba','corgi','husky','collie','samoyed','budgie','cockatiel','rabbit','otter']
const charges:Record<string,number>={daisy:1,bow:2,star:3,knit:4,beret:5}
export function validateChange(change:any) {
  if(!object(change)||!text(change.key,100)||!id(change.opId)||!range(change.base,0,Number.MAX_SAFE_INTEGER))return false
  const key=String(change.key),[group,item,extra]=key.split('/'),value=change.value
  if(extra!==undefined||!id(item)||!['entries','holdings','plans','wishes','outfits','purchases','rewards','prefs','days'].includes(group))return false
  if(group==='prefs'){
    if(item==='pet')return pets.includes(value)
    if(item==='gift')return ['','plant','cushion'].includes(value)
    if(item==='mode')return ['cash','spread'].includes(value)
    return item==='reduceMotion'&&typeof value==='boolean'
  }
  if(group==='days')return dates(item)&&(value===null||value===item)
  if(group==='rewards')return dates(item)&&value===item
  if(group==='purchases')return Object.hasOwn(charges,item)&&object(value)&&value.id===item&&Array.isArray(value.coins)&&value.coins.length===charges[item]&&new Set(value.coins).size===value.coins.length&&value.coins.every((key:unknown)=>typeof key==='string'&&/^(d\d{8}|w[1-9]\d{0,5})$/.test(key))
  if(group==='outfits')return pets.includes(item)&&(value===null||(object(value)&&value.id===item&&['','beret','daisy','star'].includes(value.head)&&['','scarf','bow','knit'].includes(value.neck)))
  if(group==='plans'&&!dates(item+'-01'))return false
  if(value===null)return true
  if(!object(value)||value.id!==item)return false
  if(group==='entries')return dates(value.date)&&cash(value.cents,1)&&['expense','income','salary','fixed','refund'].includes(value.flow)&&text(value.category,60)&&text(value.note,120,0)
  if(group==='plans')return ['opening','fixed','reserve','salary','saving'].every(name=>cash(value[name]))&&range(value.payday,1,31)
  if(group==='wishes')return text(value.name,60)&&cash(value.target,1)&&cash(value.initial)&&range(value.share,0,100)&&['headphones','computer','travel','heart'].includes(value.image)&&Array.isArray(value.allocations)&&value.allocations.every((row:any)=>object(row)&&id(row.id)&&dates(row.date)&&cash(Math.abs(row.cents),1)&&typeof row.cents==='number')
  if(!['term','demand','bond','wealth','stock','fund'].includes(value.type)||!text(value.name,60)||!text(value.institution,60)||!cash(value.principal,1)||!dates(value.start))return false
  if(value.end!==''&&(!dates(value.end)||value.end<=value.start))return false
  if(['term','bond'].includes(value.type)&&!value.end)return false
  return decimal(value.rate,0,100)&&range(value.basis,0,2)&&range(value.renew,0,2)&&['存单','存折','银行卡 / 电子账户'].includes(value.certificate)
    &&(value.reminder===null||range(value.reminder,0,365))&&typeof value.include==='boolean'&&['reference','nav'].includes(value.method)
    &&cash(value.face)&&decimal(value.units)&&decimal(value.price)&&(value.previous===null||decimal(value.previous))&&dates(value.priceDate)
    &&Array.isArray(value.receipts)&&value.receipts.every((row:any)=>object(row)&&id(row.id)&&cash(row.amount,1)&&dates(row.date)&&dates(row.period)&&row.period>=value.start&&row.period<=row.date&&typeof row.settled==='boolean')
}
