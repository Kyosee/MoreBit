import test from 'node:test'
import assert from 'node:assert/strict'
import { budget, emptyLedger, receiptShare, periodSettled, valuation } from '../src/domain/finance.ts'
import { cashflow, saveReceipt, selectTransactions } from '../src/domain/bookkeeping.ts'
import { paymentPeriods, validatePaymentPlan } from '../src/domain/payments.ts'

const deposit = { id:'deposit',type:'term',name:'定期',institution:'示例银行',principal:7300000,rate:2.5,start:'2026-09-01',end:'2027-09-01',basis:0,certificate:'存单',renew:0,reminder:7,include:true,method:'reference',face:0,units:0,price:0,previous:null,priceDate:'2026-11-28',receipts:[] }
const receipt = (from, to, amount, settled = false) => ({ id:'receipt',period:from,periodEnd:to,date:to,amount,settled })

test('月末付息不逐月漂移，覆盖闰年与不足一期的到期尾段', () => {
  const asset = {...deposit,start:'2024-01-01',end:'2024-04-15',payment:{every:1,first:'2024-01-31'}}
  const periods = paymentPeriods(asset, asset.start, asset.end, asset.end)
  assert.deepEqual(periods.map(row => row.due), ['2024-01-31','2024-02-29','2024-03-31','2024-04-15'])
  assert.deepEqual(periods.map(row => row.from), ['2024-01-01','2024-01-31','2024-02-29','2024-03-31'])
  for (const every of [3,6,12]) {
    const plan = {...deposit,payment:{every,first:'2026-11-01'}}
    const rows = paymentPeriods(plan, plan.start, plan.end, plan.end)
    assert.equal(rows.at(-1).due, plan.end)
    assert.equal(new Set(rows.map(row => row.due)).size, rows.length)
  }
  const once = {...deposit,payment:{every:0,first:deposit.end}}
  assert.equal(paymentPeriods(once, once.start, once.end, once.end).length, 1)
  assert.equal(paymentPeriods(deposit, deposit.start, deposit.end, deposit.end).length, 0)
  assert.throws(() => validatePaymentPlan({...asset,payment:{every:1,first:asset.start}}), /首次付息日/)
  assert.throws(() => validatePaymentPlan({...asset,payment:{every:0,first:'2024-02-01'}}), /首次付息日/)
  assert.throws(() => validatePaymentPlan({...asset,type:'wealth'}), /实际到账/)
})

test('跨月到账按实际计息天数分摊，分段舍入保留每一分，大金额不溢出', () => {
  const record = receipt('2026-01-31','2026-03-02',100)
  const portions = [['2026-01-01','2026-02-01'],['2026-02-01','2026-03-01'],['2026-03-01','2026-04-01']]
    .map(([from,to]) => receiptShare(record,from,to))
  assert.deepEqual(portions,[3,94,3])
  assert.equal(portions.reduce((sum,value) => sum+value,0),100)
  const large = receipt('1900-01-01','2200-12-31',9999999999999)
  assert.equal(receiptShare(large,'1900-01-01','2026-11-28') + receiptShare(large,'2026-11-28','2200-12-31'), large.amount)
  assert.equal(receiptShare(record,'2025-01-01','2025-02-01'),0)
  assert.equal(receiptShare({...record,periodEnd:undefined},'2026-01-01','2026-02-01'),100)
})

test('部分收息、低于估算的结清、修改删除以及历史日期各自正确核对', () => {
  const data = emptyLedger()
  data.holdings = [{...deposit,payment:{every:1,first:'2026-10-01'},receipts:[]}]
  saveReceipt(data,'deposit',receipt('2026-09-01','2026-10-01',5000),'2026-11-28')
  let period = paymentPeriods(data.holdings[0],'2026-10-01','2026-10-01','2026-11-28')[0]
  assert.deepEqual([period.expected,period.received,period.remaining,period.settled],[15000,5000,10000,false])
  saveReceipt(data,'deposit',{...receipt('2026-09-01','2026-10-01',6000,true),id:'final'},'2026-11-28')
  period = paymentPeriods(data.holdings[0],'2026-10-01','2026-10-01','2026-11-28')[0]
  assert.deepEqual([period.received,period.remaining,period.settled],[11000,0,true])
  assert.equal(cashflow(selectTransactions(data,'2026-10')).income,11000)
  assert.equal(paymentPeriods(data.holdings[0],'2026-10-01','2026-10-01','2026-09-30')[0].received,0)
  saveReceipt(data,'deposit',{...receipt('2026-09-01','2026-10-01',7000,false),id:'final'},'2026-11-28',true)
  assert.equal(data.holdings[0].receipts.length,2)
  assert.equal(paymentPeriods(data.holdings[0],'2026-10-01','2026-10-01','2026-11-28')[0].remaining,3000)
  data.holdings[0].receipts=[]
  assert.equal(paymentPeriods(data.holdings[0],'2026-10-01','2026-10-01','2026-11-28')[0].remaining,15000)
})

test('跨月结清只替换覆盖的计息期间，到账预算与均摊预算不重复计息', () => {
  const data = emptyLedger(), asset = {...deposit,start:'2026-10-01',end:'2026-11-15',receipts:[]}
  data.holdings=[asset]
  saveReceipt(data,'deposit',receipt(asset.start,asset.end,4500,true),'2026-11-28')
  const totals = budget(data,'2026-11-28')
  assert.deepEqual([totals.cash,totals.spread,totals.pending],[4500,1400,0])
  assert.equal(cashflow(selectTransactions(data,'2026-11')).income,4500)
  assert.equal(cashflow(selectTransactions(data,'2026-10')).income,0)
  const continuing = {...deposit,start:'2026-11-01',receipts:[receipt('2026-11-01','2026-11-15',1400,true)]}
  assert.deepEqual([valuation(continuing,'2026-11-28').adjustment,valuation(continuing,'2026-11-28').pending],[8000,8000])
  const ranges = [receipt('2026-11-01','2026-11-15',100,true),receipt('2026-11-16','2026-12-01',100,true)]
  assert.equal(periodSettled(ranges,'2026-11-01','2026-12-01'),false)
  ranges[1].period='2026-11-15'
  assert.equal(periodSettled(ranges,'2026-11-01','2026-12-01'),true)
})

test('一次收取多个期次的利息时，每期只匹配各自份额', () => {
  const asset={...deposit,payment:{every:1,first:'2026-10-01'},receipts:[receipt('2026-09-01','2026-11-01',6000,true)]}
  const rows=paymentPeriods(asset,'2026-10-01','2026-11-01','2026-11-28')
  assert.deepEqual(rows.map(row=>row.received),[2951,3049])
  assert.deepEqual(rows.map(row=>row.remaining),[0,0])
  assert.equal(rows.reduce((sum,row)=>sum+row.received,0),6000)
})

test('旧归属月到账保留原预算，计划不会静默匹配；错误期间保存前拒绝', () => {
  const data = emptyLedger(), old = {id:'old',amount:3500,date:'2026-11-28',period:'2026-11-01',settled:true}
  data.holdings=[{...deposit,payment:{every:1,first:'2026-10-01'},receipts:[old]}]
  assert.equal(budget(data,'2026-11-28').spread,3500)
  assert.equal(paymentPeriods(data.holdings[0],'2026-12-01','2026-12-01','2026-11-28')[0].received,0)
  for (const invalid of [
    receipt('2026-11-01','2026-11-01',100),
    {...receipt('2026-11-01','2026-11-29',100),date:'2026-11-28'},
    receipt('2027-08-01','2027-09-02',100),
    receipt('2026-11-01','wrong',100)
  ]) assert.throws(() => saveReceipt(data,'deposit',invalid,'2027-09-02'))
  assert.equal(data.holdings[0].receipts.length,1)
  assert.equal(data.holdings[0].receipts[0],old)
})
