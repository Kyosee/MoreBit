/* Demo dates use the ledger's civil day. Money fields and confirmed receipts are in cents. */
(() => {
  "use strict";

  const today = "2026-11-15";
  const first = "2026-11-01";
  const next = "2026-12-01";
  const types = { term:"定期存款", demand:"活期存款", bond:"债券", wealth:"银行理财", fund:"基金", stock:"股票" };
  const banks = ["工商银行","农业银行","中国银行","建设银行","交通银行","邮储银行","招商银行","中信银行","兴业银行","平安银行"];
  const renewals = {none:"到期转出",principal:"仅本金转存",both:"本息自动转存"};
  const certificates = ["存单","存折","银行卡 / 电子账户"];
  const bases = {actual365:"实际天数 / 365",actual360:"实际天数 / 360",anniversary:"对年对月，零头按实际 / 365"};

  function day(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s) || s < "1900-01-01" || s > "2200-12-31") return NaN;
    const ms = Date.parse(s+"T00:00:00Z");
    return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10)===s ? ms/86400000 : NaN;
  }
  function offset(s,n) { return new Date((day(s)+n)*86400000).toISOString().slice(0,10); }
  function shiftMonths(s,count) {
    const [y,m,d]=s.split("-").map(Number);
    const last=new Date(Date.UTC(y,m+count,0)).getUTCDate();
    return new Date(Date.UTC(y,m-1+count,Math.min(d,last))).toISOString().slice(0,10);
  }
  function cents(value) { return Math.round(value+Number.EPSILON); }
  const safeCash = n => Number.isSafeInteger(n) && n>=0 && n<=1e13;
  const textField = s => typeof s==="string" && s.trim().length>0 && s.trim().length<=60;
  function valuationType(a) {return a.type==="fund" || a.type==="stock" || (a.type==="wealth" && a.method==="nav");}
  function referenceType(a) {return a.type==="wealth" && a.method==="reference";}
  function seed() {
    return [{
      id:"sample-term",type:"term",institution:"中国银行",name:"一年期整存整取",principal:7300000,rate:2.5,
      start:"2026-11-01",end:"2027-11-01",basis:"actual365",certificate:"存单",renew:"both",reminder:7,
      include:true, receipts:[]
    },{
      id:"sample-nav",type:"wealth",method:"nav",institution:"招商银行",name:"净值型理财示例",
      principal:1000000,units:10000,price:1.026,previous:1.0254,priceDate:"2026-11-13",
      start:"2026-10-08",end:"",include:false,reminder:null,receipts:[]
    },{
      id:"sample-reference",type:"wealth",method:"reference",institution:"建设银行",name:"现金管理理财示例",
      principal:1000000,rate:2.19,basis:"actual365",start:"2026-11-01",end:"",include:false,reminder:null,receipts:[]
    }];
  }
  function valid(a) {
    if (!a || !textField(a.id) || !Object.hasOwn(types,a.type) || !textField(a.name) || !textField(a.institution)) return false;
    if (!safeCash(a.principal) || !a.principal || !Number.isFinite(day(a.start))) return false;
    if (a.end && (!Number.isFinite(day(a.end)) || a.end<=a.start)) return false;
    if ((a.type==="term" || a.type==="bond") && !a.end) return false;
    if (a.type==="wealth" && !["reference","nav"].includes(a.method)) return false;
    if (valuationType(a)) {
      if (![a.units,a.price].every(Number.isFinite) || a.units<=0 || a.price<0 || !safeCash(cents(a.units*a.price*100))) return false;
      if (a.previous!=null && (!Number.isFinite(a.previous) || a.previous<0 || !safeCash(cents(a.units*a.previous*100)))) return false;
      if (!Number.isFinite(day(a.priceDate)) || a.priceDate<a.start || a.priceDate>today) return false;
    } else {
      if (!Number.isFinite(a.rate) || a.rate<0 || a.rate>100 || !Object.hasOwn(bases,a.basis)) return false;
      if (a.type==="bond" && (!safeCash(a.face) || !a.face)) return false;
    }
    if (["term","demand"].includes(a.type) && !certificates.includes(a.certificate)) return false;
    if (a.type==="term" && !Object.hasOwn(renewals,a.renew)) return false;
    if (a.reminder!=null && (!Number.isInteger(a.reminder) || a.reminder<0 || a.reminder>365)) return false;
    return true;
  }
  function clean(list) {
    if (!Array.isArray(list)) return seed();
    const seen=new Set();
    return list.filter(a=>valid(a) && !seen.has(a.id) && seen.add(a.id)).map(a=>({...a,
      receipts:(Array.isArray(a.receipts)?a.receipts:[]).filter(r=>r && safeCash(r.amount) && r.amount>0 &&
        Number.isFinite(day(r.date)) && r.date<=today && r.date>=a.start && Number.isFinite(day(r.period)) && r.period>=a.start && r.period<=r.date)
    }));
  }
  function factor(a,end) {
    const days=Math.max(0,day(end)-day(a.start));
    if (!days) return 0;
    if (a.basis!=="anniversary") return days/(a.basis==="actual360"?360:365);
    const startDate=new Date(day(a.start)*86400000), endDate=new Date(day(end)*86400000);
    let months=(endDate.getUTCFullYear()-startDate.getUTCFullYear())*12+endDate.getUTCMonth()-startDate.getUTCMonth();
    if (shiftMonths(a.start,months)>end) months--;
    return months/12 + (day(end)-day(shiftMonths(a.start,months)))/365;
  }
  function interest(a,from,to) {
    if (valuationType(a)) return 0;
    const left=from>a.start?from:a.start;
    const right=a.end && a.end<to?a.end:to;
    if (right<=left) return 0;
    const base=a.type==="bond"?a.face:a.principal;
    return base*a.rate/100*(factor(a,right)-factor(a,left));
  }
  function metrics(a) {
    const nav=valuationType(a);
    const value=nav?cents(a.units*a.price*100):a.principal;
    const daysLeft=a.end?day(a.end)-day(today):null;
    const month=cents(interest(a,first,next));
    const daily=cents(interest(a,today,offset(today,1)));
    const maturity=a.end&&!nav?cents(interest(a,a.start,a.end)):null;
    const receipts=a.receipts||[];
    const cash=receipts.filter(r=>r.date>=first && r.date<next).reduce((s,r)=>s+r.amount,0);
    // Match by attribution month, e.g. October interest credited in November is November cash only.
    const periodReceipts=receipts.filter(r=>r.period>=first && r.period<next);
    const periodPaid=periodReceipts.reduce((s,r)=>s+r.amount,0);
    const settled=periodReceipts.some(r=>r.settled===true);
    const attributed=settled?periodPaid:Math.max(month,periodPaid);
    const cashToday=receipts.filter(r=>r.date===today).reduce((s,r)=>s+r.amount,0);
    const selected=!nav && !!a.include;
    return {value,daily,month,maturity,daysLeft,cash,cashToday,settled,attributed,selected,unpaid:selected?attributed-periodPaid:0,
      budgetChange:selected?attributed-cash:0,
      pnl:nav?value-a.principal:null,change:nav && a.previous!=null?cents(a.units*(a.price-a.previous)*100):null,
      alert:daysLeft!=null && a.reminder!=null && daysLeft<=a.reminder, reference:referenceType(a)};
  }
  function totals(list) {
    const sum={value:0,daily:0,referenceDaily:0,month:0,cash:0,cashToday:0,unpaid:0,budgetChange:0,pnl:0,alerts:0};
    for (const a of list) {
      const m=metrics(a);
      if (a.start<=today) sum.value+=m.value;
      if (m.reference) sum.referenceDaily+=m.daily; else sum.daily+=m.daily;
      if (m.selected) sum.month+=m.attributed;
      sum.cash+=m.cash; sum.cashToday+=m.cashToday; sum.unpaid+=m.unpaid; sum.budgetChange+=m.budgetChange;
      if (a.start<=today) sum.pnl+=m.pnl||0;
      if (m.alert) sum.alerts++;
    }
    return sum;
  }
  function recentCash(list) {
    const begin=offset(today,-29);
    return list.flatMap(a=>a.receipts||[]).filter(r=>r.date>=begin && r.date<=today).reduce((s,r)=>s+r.amount,0);
  }
  function termLabel(a) {
    if (a.type==="term" || a.type==="demand") return types[a.type]+" · "+a.certificate;
    return types[a.type];
  }
  globalThis.MoreBitAssets={today,types,banks,bases,renewals,certificates,day,shiftMonths,seed,valid,clean,metrics,totals,
    valuationType,referenceType,recentCash,termLabel};
})();
