import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyLedger, budget } from '../src/domain/finance.ts'
import { cashflow, categoryTotals, selectTransactions, monthTrend, monthlyYields, saveEntry, saveReceipt, saveMonthlyPlan } from '../src/domain/bookkeeping.ts'
const today='2026-11-28'
const deposit={id:'deposit',type:'term',name:'一年定期',institution:'示例银行',principal:7300000,rate:2.5,start:'2026-11-01',end:'2027-11-01',basis:0,certificate:'存单',renew:0,reminder:7,include:true,method:'reference',face:0,units:0,price:0,previous:null,priceDate:today,receipts:[]}
const entry=(id,flow,cents,category,date=today)=>({id,flow,cents,category,date,note:''})
const receipt=(amount=2000)=>({id:'r1',date:today,period:'2026-11-01',amount,settled:false})
test('退款冲减支出，实收收益只计一次，本金、预期利息和浮盈不计收入',()=>{
  const data=emptyLedger();data.holdings=[structuredClone(deposit),{...deposit,id:'fund',type:'fund',units:1000,price:1.25,principal:100000}]
  data.entries=[entry('wage','salary',800000,'工资'),entry('rent','fixed',300000,'房租'),entry('lunch','expense',2800,'午餐'),entry('refund','refund',800,'退款')]
  saveReceipt(data,'deposit',receipt(),today)
  const rows=selectTransactions(data,'2026-11',{through:today}),totals=cashflow(rows)
  assert.deepEqual([totals.income,totals.grossExpense,totals.refunds,totals.expense,totals.net,totals.yieldIncome],[802000,302800,800,302000,500000,2000])
  assert.deepEqual(selectTransactions(data,'2026-11',{flow:'收入'}).map(r=>r.flow).sort(),['salary','yield'])
  assert.equal(selectTransactions(data,'2026-11',{flow:'退款'}).length,1)
  assert.equal(categoryTotals(rows,'expense')[0].name,'房租')
  assert.equal(budget(data,today).cash,totals.net)
})
test('到账保存重试不重复，修改和删除即时更新流水与预算；跨月按到账日统计',()=>{
  const data=emptyLedger();data.holdings=[structuredClone(deposit)]
  saveReceipt(data,'deposit',receipt(),today);saveReceipt(data,'deposit',receipt(),today)
  assert.equal(data.holdings[0].receipts.length,1)
  saveReceipt(data,'deposit',{...receipt(3500),settled:true},today,true)
  assert.equal(budget(data,today).cash,3500);assert.equal(budget(data,today).spread,3500)
  data.holdings[0].receipts=[]
  assert.equal(cashflow(selectTransactions(data,'2026-11')).income,0)
  assert.equal(budget(data,today).spread,15000)
  assert.throws(()=>saveReceipt(data,'deposit',receipt(),today,true),/已移除/)
  saveReceipt(data,'deposit',{...receipt(5000),date:'2026-12-03'},'2026-12-03')
  assert.equal(cashflow(selectTransactions(data,'2026-11')).income,0)
  assert.equal(cashflow(selectTransactions(data,'2026-12')).income,5000)
  assert.equal(monthlyYields(data,'2026-11','2026-12-03')[0].received,0)
})
test('流水修改、分类搜索、历史月份与未来数据隔离',()=>{
  const data=emptyLedger();data.zeroDays=[today]
  saveEntry(data,entry('food','expense',2800,'午餐'),today)
  assert.deepEqual(data.zeroDays,[])
  saveEntry(data,{...entry('food','expense',3000,'晚餐'),note:'和朋友吃饭'},today,true)
  saveEntry(data,entry('previous','income',90000,'兼职','2026-10-03'),today)
  assert.equal(data.entries.length,2)
  assert.equal(selectTransactions(data,'2026-11',{query:'朋友'})[0].cents,3000)
  assert.equal(selectTransactions(data,'2026-11',{query:'30.00',category:'晚餐'}).length,1)
  assert.equal(selectTransactions(data,'2026-11',{flow:'收入'}).length,0)
  assert.equal(monthTrend(data,'2026-11',today)[4].income,90000)
  assert.throws(()=>saveEntry(data,entry('future','expense',100,'早餐','2026-11-29'),today),/日期/)
  assert.throws(()=>saveEntry(data,entry('deleted','expense',100,'早餐'),today,true),/已移除/)
  assert.throws(()=>saveEntry(data,entry('blank','expense',100,' '),today),/分类/)
  assert.throws(()=>saveReceipt(data,'missing',receipt(),today),/资产已移除/)
})
test('手动工资与计划确认不会重复入账，失败不先保存月预算',()=>{
  const data=emptyLedger(),plan={id:'2026-11',opening:10000,fixed:300000,reserve:100000,salary:800000,payday:31,saving:90000}
  saveEntry(data,entry('manual','income',800000,'工资'),today)
  assert.throws(()=>saveMonthlyPlan(data,plan,today,true),/已有工资/)
  assert.equal(data.plans.length,0)
  data.entries=[];saveMonthlyPlan(data,plan,today,true)
  assert.equal(data.entries.length,1);assert.equal(data.plans.length,1)
  assert.throws(()=>saveMonthlyPlan(data,plan,today,true),/已有工资/)
  assert.equal(budget(data,today).cash,410000)
  data.entries[0].date='2026-10-31'
  assert.throws(()=>saveMonthlyPlan(data,plan,today,true),/已有工资/)
  assert.equal(data.entries[0].date,'2026-10-31')
  assert.throws(()=>saveMonthlyPlan(data,plan,'2026-12-01'),/月份已改变/)
})
test('只有支出还不能推断可用预算，历史月份设置不会冒充本月设置',()=>{
  const data=emptyLedger();data.entries=[entry('lunch','expense',2800,'午餐')]
  assert.equal(budget(data,today).configured,false)
  data.plans=[{id:'2026-10',opening:30000,fixed:0,reserve:0,salary:0,payday:1,saving:0}]
  assert.equal(budget(data,today).configured,false)
  data.entries.push(entry('income','income',100000,'兼职'))
  assert.equal(budget(data,today).configured,true)
})
