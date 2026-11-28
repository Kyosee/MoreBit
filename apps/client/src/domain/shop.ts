import type { Ledger } from './finance'

export const prices={scarf:0,daisy:10,bow:20,star:30,knit:40,beret:50} as const
export type Item=keyof typeof prices
export type Purchase={id:Item;coins:string[]}
export const rewardDay=(stamp:string)=>'d'+stamp.replaceAll('-','')
export function coinPurse(ledger:Ledger){
  const days=[...new Set([...ledger.rewardDays,...ledger.entries.map(row=>row.date),...ledger.zeroDays])].sort()
  const awards=days.map(rewardDay)
  for(let week=1;week<=Math.floor(days.length/7);week++)awards.push('w'+week)
  const spent=new Set(ledger.purchases.flatMap(purchase=>purchase.coins))
  const free=awards.filter(key=>!spent.has(key))
  return {days:days.length,balance:free.length*10,free}
}
export function owns(data:Ledger,item:Item){return prices[item]===0||data.purchases.some(p=>p.id===item)}
export function buy(data:Ledger,item:Item){
  if(owns(data,item))return
  const purse=coinPurse(data),cost=prices[item]
  if(purse.balance<cost)throw Error('还差 '+(cost-purse.balance)+' 枚金币')
  data.purchases.push({id:item,coins:purse.free.slice(0,cost/10)})
}
