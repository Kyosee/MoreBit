const test = require("node:test");
const assert = require("node:assert/strict");
require("../assets.js");
const A = globalThis.MoreBitAssets;
const deposit = () => A.seed()[0];

test("三种演示产品分别显示固定收益、浮盈和参考收益", () => {
  const sample = A.seed();
  assert.ok(sample.every(A.valid));
  const t = A.totals(sample);
  assert.deepEqual([t.daily,t.referenceDaily,t.month,t.pnl,t.cash,t.budgetChange],[500,60,15000,26000,0,15000]);
  assert.equal(t.value,9326000);
  assert.equal(A.metrics(sample[1]).change,600);
});

test("定期按持有日期截断本月预测，到期当日停止计息", () => {
  const a = {...deposit(),principal:3650000,rate:2,end:"2026-11-20"};
  const m = A.metrics(a);
  assert.deepEqual([m.daily,m.month,m.maturity,m.daysLeft,m.alert],[200,3800,3800,5,true]);
  assert.equal(A.metrics({...a,end:A.today}).daily,0);
  assert.equal(A.metrics({...a,reminder:null}).alert,false);
  assert.equal(A.metrics({...a,start:"2026-12-01",end:"2027-12-01"}).month,0);
});

test("同月到账替换对应估算，跨月到账按归属处理", () => {
  const a = {...deposit(),start:"2026-09-01",
    receipts:[{amount:5000,date:A.today,period:A.today},{amount:10000,date:A.today,period:"2026-10-20"}]};
  const t = A.totals([a]);
  assert.equal(t.unpaid,10000);
  assert.equal(t.cash,15000);
  assert.equal(t.cash+t.budgetChange,15000);
  assert.equal(A.recentCash([a]),15000);
  const excluded = A.totals([{...a,include:false}]);
  assert.equal(excluded.cash,15000);
  assert.equal(excluded.budgetChange,0);
});

test("最终结息低于估算时，均摊预算按该月实收；分次到账保留未收部分", () => {
  const a = {...deposit(),receipts:[
    {amount:3000,date:"2026-11-10",period:"2026-11-10"},
    {amount:7000,date:A.today,period:A.today}
  ]};
  assert.equal(A.totals([a]).unpaid,5000);
  a.receipts[1].settled=true;
  const totals=A.totals(A.clean([a]));
  assert.deepEqual([totals.cash,totals.cashToday,totals.month,totals.unpaid,totals.budgetChange],[10000,7000,10000,0,0]);
  const priorMonth={...a,start:"2026-10-01",receipts:[{amount:1000,date:A.today,period:"2026-10-31",settled:true}]};
  assert.equal(A.totals([priorMonth]).unpaid,15000);
});

test("亏损保持浮动，参考年化仅在主动选入时参与预算", () => {
  const [,nav,ref] = A.seed();
  const loss = A.metrics({...nav,price:.9,include:true});
  assert.equal(loss.pnl,-100000);
  assert.equal(loss.budgetChange,0);
  assert.equal(A.metrics(ref).budgetChange,0);
  assert.equal(A.metrics({...ref,include:true}).budgetChange,1800);
  assert.equal(A.metrics({...nav,previous:null}).change,null);
});

test("债券以面值计息，计息约定按合同选项计算", () => {
  const bond = {...deposit(),type:"bond",face:3650000,principal:3400000,rate:2};
  assert.equal(A.metrics(bond).daily,200);
  const term = {...deposit(),start:"2026-01-31",end:"2026-02-28",basis:"anniversary",rate:6,principal:10000000};
  assert.equal(A.metrics(term).maturity,50000);
  assert.equal(A.metrics({...deposit(),basis:"actual360",principal:3600000,rate:1}).daily,100);
  assert.ok(Number.isNaN(A.day("2026-02-29")));
});

test("旧版示例能升级，保留明确清空的列表与自定义机构", () => {
  assert.equal(A.clean(undefined).length,3);
  assert.deepEqual(A.clean([]),[]);
  const custom={...deposit(),id:"mine",institution:"自己的银行",receipts:[{amount:25,date:A.today,period:A.today}]};
  assert.deepEqual(A.clean(JSON.parse(JSON.stringify([custom,custom]))),[custom]);
  assert.equal(A.termLabel({...custom,type:"demand",certificate:"存折"}),"活期存款 · 存折");
  assert.equal(A.clean([{...custom,end:custom.start}]).length,0);
});
