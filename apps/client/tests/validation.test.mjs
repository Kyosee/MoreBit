import test from 'node:test'
import assert from 'node:assert/strict'
import {validateChange} from '../../shared/ledger-validation.ts'
const receipt={id:'receipt-1',amount:3500,date:'2026-11-28',period:'2026-11-01',settled:false}
const holding={id:'deposit',type:'term',name:'定期',institution:'银行',principal:7300000,start:'2026-11-01',end:'2027-11-01',rate:2.5,basis:0,certificate:'存单',renew:0,reminder:7,include:true,method:'reference',face:0,units:0,price:0,previous:null,priceDate:'2026-11-28',receipts:[receipt]}
const change=value=>({key:'holdings/deposit',opId:'operation-1',base:0,value})
test('收益的新增、修改与删除使用已有持仓同步结构，重复到账标识拒收',()=>{
  assert.equal(validateChange(change(holding)),true)
  assert.equal(validateChange(change({...holding,receipts:[{...receipt,amount:5000,settled:true}]})),true)
  assert.equal(validateChange(change({...holding,receipts:[]})),true)
  assert.equal(validateChange(change({...holding,receipts:[receipt,receipt]})),false)
  assert.equal(validateChange(change({...holding,receipts:[{...receipt,amount:3.5}]})),false)
  assert.equal(validateChange(change({...holding,receipts:[{...receipt,period:'2026-10-31'}]})),false)
})

test('合同付息计划与计息期间接受合法值并兼容旧记录',()=>{
  const scheduled={...holding,payment:{every:1,first:'2026-11-15'},receipts:[{...receipt,periodEnd:'2026-11-15'}]}
  assert.equal(validateChange(change(scheduled)),true)
  assert.equal(validateChange(change({...holding,payment:{every:0,first:holding.end}})),true)
  for(const payment of [null,{every:2,first:'2026-11-15'},{every:1,first:holding.start},{every:0,first:'2026-11-15'},{every:12,first:'2028-01-01'}]) {
    assert.equal(validateChange(change({...holding,payment})),false)
  }
  for(const periodEnd of ['',null,'2026-11-01','2026-11-29','2026-02-30']) {
    assert.equal(validateChange(change({...holding,receipts:[{...receipt,periodEnd}]})),false)
  }
  assert.equal(validateChange(change({...scheduled,type:'fund'})),false)
  assert.equal(validateChange(change({...scheduled,type:'wealth',payment:undefined,method:'nav'})),false)
})
