import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyLedger, valuation } from '../src/domain/finance.ts'
import { capturePortfolio, holdingDailyReturn, portfolioDailyReturn, portfolioSeries, recordHoldingReturn, recordHoldingAmount } from '../src/domain/portfolio.ts'
import { createHoldingWithFunding, updateHolding, settleMaturedHolding } from '../src/domain/holdings.ts'
import { exportLedgerJson, parseLedgerBackup } from '../src/domain/backup.ts'
import { validateChange } from '../../shared/ledger-validation.ts'

const asset = (extra = {}) => ({ id:'a', type:'term', name:'定期', institution:'银行', principal:1000000, start:'2026-12-01', end:'2027-12-01', rate:1.55, basis:0, certificate:'存单', renew:0, reminder:7, include:false, method:'reference', face:0, units:0, price:0, previous:null, priceDate:'2026-12-01', receipts:[], ...extra })
test('基金可以先记金额，未知成本不会变成浮盈；旧份额模式仍可估值', () => {
  const data = emptyLedger(), holding = asset({type:'fund', amountOnly:true, rate:0, end:'', name:'金额基金'})
  createHoldingWithFunding(data, holding, '2026-12-04')
  assert.equal(valuation(holding,'2026-12-04').value,1000000)
  assert.equal(valuation(holding,'2026-12-04').floating,false)
  assert.equal(valuation(asset({type:'fund',method:'nav', units:100,price:12}),'2026-12-04').value,120000)
  assert.deepEqual(parseLedgerBackup(exportLedgerJson(data)).holdings, data.holdings)
})
test('同日收益仅汇总已知值，截图与到账不会重复累计', () => {
  const data = emptyLedger(); data.holdings = [asset(),asset({id:'b',type:'wealth',rateUnknown:true,rate:0,end:''})]
  capturePortfolio(data,'2026-12-04')
  assert.equal(portfolioDailyReturn(data,'2026-12-04','2026-12-04').known,1)
  recordHoldingReturn(data.holdings[1],{date:'2026-12-03',cents:936,source:'screenshot'},'2026-12-04')
  data.holdings[1].receipts.push({id:'r',date:'2026-12-04',period:'2026-12-03',amount:936,settled:false})
  assert.equal(portfolioDailyReturn(data,'2026-12-04','2026-12-04').known,1)
  assert.equal(portfolioDailyReturn(data,'2026-12-03','2026-12-04').cents,936)
  recordHoldingReturn(data.holdings[1],{date:'2026-12-03',cents:-100,source:'manual'},'2026-12-04')
  assert.equal(data.holdings[1].returns.length,1)
  assert.equal(portfolioDailyReturn(data,'2026-12-03','2026-12-04').cents,-100)
})
test('只保存观测过的资产日期；利率调整不改变之前估算', () => {
  const data = emptyLedger(); data.holdings = [asset()]; capturePortfolio(data,'2026-12-03')
  const old = structuredClone(data), income = holdingDailyReturn(data.holdings[0],'2026-12-03','2026-12-04').cents
  data.holdings[0].rate = 3; capturePortfolio(data,'2026-12-04',old)
  assert.equal(holdingDailyReturn(data.holdings[0],'2026-12-03','2026-12-04').cents,income)
  assert.equal(portfolioSeries(data,'2026-12-04',7).filter(p=>p.assets!==null).length,2)
  assert.equal(portfolioSeries(data,'2026-12-04',7)[0].income,null)
  assert.deepEqual(parseLedgerBackup(exportLedgerJson(data)).holdings,data.holdings)
})
test('未确认计息口径不估算；金额变化与账户互转不作为收益', () => {
  const data=emptyLedger(); data.holdings=[asset({basisConfirmed:false})]; capturePortfolio(data,'2026-12-04')
  assert.equal(holdingDailyReturn(data.holdings[0],'2026-12-04','2026-12-04').cents,null)
  assert.equal(valuation(data.holdings[0],'2026-12-04').daily,0)
  data.holdings[0].principal += 10000
  assert.equal(portfolioDailyReturn(data,'2026-12-04','2026-12-04').cents,0)
})
test('备份拒绝无效收益、重复日期和畸形金额模式', () => {
  const good=asset()
  for(const change of [{returns:[{date:'2026-11-01',cents:1,source:'manual'}]},{returns:[{date:'2026-12-03',cents:NaN,source:'manual'}]},{amountOnly:true}]) {
    assert.equal(validateChange({key:'holdings/a',value:{...good,...change},base:0,opId:'test'}),false)
  }
  assert.throws(()=>recordHoldingReturn(good,{date:'2026-12-05',cents:1,source:'manual'},'2026-12-04'))
})
test('补录金额修正已有曲线，保留原买入流水及过去利率',()=>{
  const data=emptyLedger();data.accounts=[{id:'cash',name:'资金',kind:'debit',icon:'bank',order:0,openingCents:2000000,openingDate:'2026-12-01',archived:false}]
  createHoldingWithFunding(data,asset(), '2026-12-01',{sourceAccountId:'cash'})
  capturePortfolio(data,'2026-12-01');capturePortfolio(data,'2026-12-02',structuredClone(data))
  const old=structuredClone(data);recordHoldingAmount(data.holdings[0],1050000,'2026-12-02','2026-12-04');capturePortfolio(data,'2026-12-04',old)
  assert.equal(data.snapshots.find(p=>p.id==='2026-12-01').holdingsCents,1000000)
  assert.equal(data.snapshots.find(p=>p.id==='2026-12-02').holdingsCents,1050000)
  updateHolding(data,{...data.holdings[0],name:'修改名称'},'2026-12-04')
  assert.equal(data.entries[0].cents,1000000)
  const beforeRate=holdingDailyReturn(data.holdings[0],'2026-12-02','2026-12-04').cents
  const previous=structuredClone(data);data.holdings[0].rate=3;capturePortfolio(data,'2026-12-04',previous)
  assert.equal(holdingDailyReturn(data.holdings[0],'2026-12-02','2026-12-04').cents,beforeRate)
  assert.throws(()=>recordHoldingAmount(data.holdings[0],0,'2026-12-04','2026-12-04'))
  assert.throws(()=>recordHoldingAmount(data.holdings[0],200000,'2026-12-05','2026-12-04'))
})
test('货币基金保留每日万份收益，后续行情不抹去历史',()=>{
  const data=emptyLedger();data.holdings=[asset({type:'wealth',end:'',quote:{kind:'money',code:'000001',name:'货币基金',auto:true,date:'2026-12-01',incomePer10k:.5}})]
  capturePortfolio(data,'2026-12-01');const old=structuredClone(data)
  data.holdings[0].quote={...data.holdings[0].quote,date:'2026-12-02',incomePer10k:.6};capturePortfolio(data,'2026-12-02',old)
  assert.equal(holdingDailyReturn(data.holdings[0],'2026-12-01','2026-12-02').cents,50)
  assert.equal(holdingDailyReturn(data.holdings[0],'2026-12-02','2026-12-02').cents,60)
  assert.deepEqual(parseLedgerBackup(exportLedgerJson(data)).holdings,data.holdings)
})
test('份额与成本改变当天不把资金进出当收益；历史模式仍按当时计算',()=>{
  const data=emptyLedger();data.holdings=[asset({type:'fund',method:'nav',end:'',units:100,price:10,priceDate:'2026-12-01',priceHistory:[{date:'2026-12-01',price:10},{date:'2026-12-02',price:11}]})]
  capturePortfolio(data,'2026-12-01');const old=structuredClone(data)
  data.holdings[0].price=11;data.holdings[0].priceDate='2026-12-02';capturePortfolio(data,'2026-12-02',old)
  assert.equal(holdingDailyReturn(data.holdings[0],'2026-12-02','2026-12-02').cents,10000)
  const changedMode=structuredClone(data.holdings[0]);changedMode.amountOnly=true;changedMode.method='reference';changedMode.price=0;changedMode.priceHistory=undefined
  assert.equal(holdingDailyReturn(changedMode,'2026-12-02','2026-12-04').cents,10000)
  const before=structuredClone(data);data.holdings[0].units=200;capturePortfolio(data,'2026-12-02',before)
  assert.equal(holdingDailyReturn(data.holdings[0],'2026-12-02','2026-12-02').cents,null)
})
test('续存保留旧资产收益，但新周期从独立的历史开始',()=>{
  const data=emptyLedger();data.holdings=[asset({start:'2025-12-04',end:'2026-12-04'})];capturePortfolio(data,'2026-12-03')
  recordHoldingReturn(data.holdings[0],{date:'2026-12-03',cents:42,source:'manual'},'2026-12-04')
  const old=structuredClone(data)
  const result=settleMaturedHolding(data,'a',{mode:1,date:'2026-12-04',interestCents:0,newRate:1.2,newEnd:'2027-12-04',newHoldingId:'new',receiptId:'r'},'2026-12-04')
  capturePortfolio(data,'2026-12-04',old)
  assert.equal(result.newHolding.returns,undefined)
  assert.equal(result.newHolding.history.length,1)
  assert.equal(portfolioDailyReturn(data,'2026-12-03','2026-12-04').cents,42)
})
test('补录账户支出修正历史净资产，负余额的负债口径保持一致',()=>{
  const data=emptyLedger();data.accounts=[{id:'cash',name:'现金',kind:'cash',icon:'wallet',order:0,openingCents:10000,openingDate:'2026-12-01',archived:false}]
  capturePortfolio(data,'2026-12-02');const old=structuredClone(data)
  data.entries.push({id:'e',date:'2026-12-01',cents:15000,flow:'expense',category:'餐饮',note:'',accountId:'cash'})
  capturePortfolio(data,'2026-12-04',old)
  const point=data.snapshots.find(p=>p.id==='2026-12-02')
  assert.equal(point.accountsCents,0);assert.equal(point.debtsCents,5000);assert.equal(point.netWorthCents,-5000)
  assert.equal(point.accountsCents+point.holdingsCents-point.debtsCents,point.netWorthCents)
})
