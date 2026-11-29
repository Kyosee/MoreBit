import test from 'node:test'
import assert from 'node:assert/strict'
import { budget, day, emptyLedger, forecast, interest, money, parseMoney, saved, valuation } from '../src/domain/finance.ts'
import { categoryGroups, groupsFor, matchingCategories, quickCategories } from '../src/domain/categories.ts'

const today='2026-11-15'
const deposit={id:'depot',type:'term',name:'一年期',institution:'自定义银行',principal:7300000,rate:2.5,start:'2026-11-01',end:'2027-11-01',basis:0,certificate:'存单',renew:2,reminder:7,include:true,method:'reference',face:0,units:0,price:0,previous:null,priceDate:today,receipts:[]}
function entry(id,cents,flow='expense',date=today){return {id,date,cents,flow,category:'午餐',note:''}}
function sample(){
  const ledger=emptyLedger()
  ledger.entries=[entry('salary',800000,'salary'),entry('interest',6000,'income'),entry('previous',120000)]
  ledger.plans=[{id:'2026-11',opening:0,fixed:300000,reserve:100000,salary:800000,payday:1,saving:90000}]
  ledger.holdings=[structuredClone(deposit)]
  return ledger
}
test('到账、均摊与结清依据本月实际收款和合同利息分别计算',()=>{
  const ledger=sample()
  let result=budget(ledger,today)
  assert.deepEqual([result.cash,result.spread,result.daily],[286000,301000,500])
  ledger.entries.push(entry('lunch',2800),entry('rent',300000,'fixed'))
  result=budget(ledger,today)
  assert.deepEqual([result.cash,result.spread],[283200,298200])
  const holding=ledger.holdings[0]
  holding.receipts.push({id:'interest',amount:2000,date:today,period:today,settled:true})
  result=budget(ledger,today)
  assert.deepEqual([result.cash,result.spread,result.pending],[285200,285200,0])
  assert.equal(interest(holding,holding.start,holding.end),182500)
})
test('到期跨月、参考年化、浮盈、票面、归属月各自计算',()=>{
  const short={...deposit,principal:3650000,rate:2,end:'2026-11-20'}
  assert.equal(valuation(short,today).maturity,3800)
  assert.equal(valuation(short,today).alert,true)
  assert.equal(valuation({...short,reminder:null},today).alert,false)
  assert.equal(valuation(short,'2026-11-20').daily,0)
  const fund={...short,type:'fund',units:1000,price:1.25,previous:1.20,principal:100000}
  assert.deepEqual([valuation(fund,today).pnl,valuation(fund,today).adjustment],[25000,0])
  const bond={...short,type:'bond',face:7300000}
  assert.equal(valuation(bond,today).daily,400)
  const paid={...deposit,start:'2026-10-01',receipts:[{amount:8000,date:today,period:'2026-10-15',settled:true}]}
  assert.deepEqual([valuation(paid,today).cash,valuation(paid,today).adjustment],[8000,7000])
  assert.equal(valuation({...short,type:'wealth',include:false},today).reference,true)
})
test('按月储蓄进度、近期记录和零支出不会混入资产本金',()=>{
  const ledger=sample(),wish={id:'earbuds',name:'耳机',target:120000,initial:30000,share:100,image:'headphones',allocations:[]}
  ledger.wishes.push(wish);assert.equal(forecast(ledger,wish,today).days,30)
  wish.allocations.push({id:'allocate',cents:3000,date:today})
  assert.equal(saved(wish),33000);assert.equal(budget(ledger,today).reserved,3000)
  ledger.zeroDays=['2026-11-14',today]
  assert.equal(budget(ledger,'2026-12-01').cash,-400000)
  assert.throws(()=>parseMoney('1.230'));assert.ok(Number.isNaN(day('2026-02-29')))
  assert.equal(money(parseMoney('10000.01')),'¥10,000.01')
})

test('每种流水都有独立的常用项，搜索支持日常叫法和原有自定义名字',()=>{
  const expense=Object.values(categoryGroups).flat()
  assert.equal(new Set(expense).size,expense.length)
  assert.ok(expense.includes('猫砂尿垫'))
  assert.ok(!quickCategories('refund','退款',[]).includes('工资'))
  assert.ok(quickCategories('fixed','房租',[]).includes('房贷'))
  assert.deepEqual(quickCategories('expense','买菜生鲜',['洗胶片','买菜生鲜']).slice(0,2),['买菜生鲜','洗胶片'])
  assert.deepEqual(matchingCategories(groupsFor('expense'),' 滴滴 '),['打车'])
  assert.deepEqual(matchingCategories(groupsFor('refund'),'退差价'),['价格保护'])
  assert.deepEqual(matchingCategories(groupsFor('expense'),'etc'),['高速过路费'])
  assert.deepEqual(matchingCategories({...groupsFor('expense'),自定义:['洗胶片']},'胶片'),['洗胶片'])
  assert.deepEqual(matchingCategories(groupsFor('income'),'宠物'),[])
})
