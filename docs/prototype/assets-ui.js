(() => {
  "use strict";
  const A=MoreBitAssets;
  const enc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const kv=(label,value)=>'<div><dt>'+enc(label)+'</dt><dd>'+enc(value)+'</dd></div>';
  const cmd=(action,label,cls="text-button")=>'<button type="button" class="'+cls+'" data-asset-action="'+action+'">'+label+'</button>';
  const option=(value,label,chosen)=>'<option value="'+enc(value)+'"'+(value===chosen?' selected':'')+'>'+enc(label)+'</option>';
  const options=(choices,chosen)=>Object.entries(choices).map(([v,l])=>option(v,l,chosen)).join("");
  const select=(name,label,choices,value)=>'<label class="field">'+label+'<select name="'+name+'">'+options(choices,value)+'</select></label>';
  const field=(name,label,value,attrs="")=>'<label class="field">'+label+'<input name="'+name+'" value="'+enc(value)+'" '+attrs+'></label>';
  const dateField=(name,label,value,attrs="")=>field(name,label,value,'type="date" '+attrs);
  const decimal='inputmode="decimal" type="text" autocomplete="off"';
  const inYuan=v=>v==null?"":String(v/100);
  const fixedIncomeText=m=>m.reference?"参考日收益":"日均利息";
  let currentId=null, editType="term", assetDraft=null, filter="all";
  function current(){return state.assets.find(a=>a.id===currentId);}
  function moneyValue(s,digits=2) {
    const v=String(s??"").trim();
    if (!new RegExp("^\\d{1,12}(?:\\.\\d{1,"+digits+"})?$").test(v)) return NaN;
    const n=Number(v);
    return digits===2?Math.round(n*100):n;
  }
  function recentDates(a,m) {
    if (m.daysLeft==null) return "无到期日";
    if (m.daysLeft<0) return "已到期 "+(-m.daysLeft)+" 天";
    return m.daysLeft===0?"今天到期":m.daysLeft+" 天后到期";
  }
  function totalsLabel(list) {
    const t=A.totals(list);
    $("#asset-home-value").textContent=currency(t.value);
    $("#asset-home-count").textContent=list.length+" 项";
    const nearest=list.filter(a=>a.end && A.day(a.end)>=A.day(A.today)).sort((a,b)=>a.end.localeCompare(b.end))[0];
    $("#asset-home-next").textContent=t.alerts?t.alerts+" 项到期提醒":nearest?"下笔到期 "+nearest.end:"";
    $("#asset-daily").textContent=(t.daily>=0?"+":"")+currency(t.daily);
  }
  function row(a) {
    const m=A.metrics(a);
    const note=a.start>A.today?"待起息 "+a.start:A.valuationType(a)?"浮动盈亏 "+currency(m.pnl):fixedIncomeText(m)+" "+currency(m.daily);
    return '<button type="button" class="asset-row" data-asset-id="'+enc(a.id)+'"><span class="asset-symbol" data-kind="'+a.type+'" data-icon="'+(A.valuationType(a)?"sprout":a.type==="bond"?"coins":"wallet")+'"></span><span class="asset-row-title"><strong>'+enc(a.name)+'</strong><small>'+enc(a.institution)+' · '+enc(A.termLabel(a))+'</small></span><span class="asset-row-value"><strong>'+currency(m.value)+'</strong><small>'+enc(note)+'</small></span><span data-icon="chevron-right"></span></button>';
  }
  function list() {
    const t=A.totals(state.assets);
    const matches=a=>filter==="all" || (filter==="deposit"?["term","demand"].includes(a.type):!["term","demand"].includes(a.type));
    const alerts=state.assets.filter(a=>A.metrics(a).alert).sort((l,r)=>l.end.localeCompare(r.end));
    const rows=state.assets.filter(matches);
    return '<div class="asset-summary"><div><small>资产总额</small><strong>'+currency(t.value)+'</strong></div><div><small>今日固定收益估算</small><b>'+currency(t.daily)+'</b></div><div><small>今日已到账收益</small><b>'+currency(t.cashToday)+'</b></div><div><small>持仓浮动盈亏</small><b>'+currency(t.pnl)+'</b></div></div>'+
      (t.referenceDaily?'<p class="asset-subnote">理财参考日收益 '+currency(t.referenceDaily)+'</p>':'')+
      (alerts.length?'<div class="maturity-list"><strong>到期提醒</strong>'+alerts.map(a=>'<button type="button" data-asset-id="'+enc(a.id)+'">'+enc(a.name)+' · '+recentDates(a,A.metrics(a))+'<span data-icon="chevron-right"></span></button>').join("")+'</div>':'')+
      '<div class="asset-toolbar"><div class="asset-filters" role="group" aria-label="筛选资产">'+[["all","全部"],["deposit","存款"],["invest","理财与投资"]].map(([k,l])=>'<button type="button" data-asset-filter="'+k+'" aria-pressed="'+(k===filter)+'">'+l+'</button>').join("")+
      '</div></div><div class="asset-list">'+(rows.length?rows.map(row).join(""):'<p class="asset-empty">还没有'+(filter==="deposit"?"存款":filter==="invest"?"理财与投资":"资产")+'记录</p>')+'</div>';
  }
  function view(a) {
    const m=A.metrics(a);
    const detail=[["所属机构",a.institution],["资产类型",A.termLabel(a)],["起始日",a.start],["本金 / 买入成本",currency(a.principal)]];
    if (A.valuationType(a)) {
      detail.push(["份额 / 股数",String(a.units)],["最新单位净值 / 股价",String(a.price)],["估值日期",a.priceDate],["持仓市值",currency(m.value)],["持仓浮动盈亏",currency(m.pnl)],["较上次估值变化",m.change==null?"待录入上次价格":currency(m.change)]);
    } else {
      if(a.type==="bond") detail.push(["债券面值",currency(a.face)]);
      detail.push([m.reference?"参考年化":"年利率 / 票面利率",a.rate+"%"],["计息方式",A.bases[a.basis]],[fixedIncomeText(m),currency(m.daily)],["本月持有期预计收益",currency(m.month)]);
      if (m.maturity!=null) {
        detail.push([m.reference?"到期收益估算":"全期预计利息",currency(m.maturity)]);
        if (a.type==="term") detail.push(["预计到期本息",currency(a.principal+m.maturity)]);
        if (a.type==="bond") detail.push(["到期偿还面值",currency(a.face)]);
      }
      if(m.settled) detail.push(["本月已结清收益",currency(m.attributed)]);
      detail.push(["均摊预算",a.include?"已计入":"未计入"]);
    }
    if(a.end) detail.push(["到期日",a.end+" · "+recentDates(a,m)],["应用内提醒",a.reminder==null?"关闭":a.reminder===0?"到期当天":"提前 "+a.reminder+" 天"]);
    if(a.type==="term") detail.push(["续存方式",A.renewals[a.renew]]);
    const receipts=(a.receipts||[]).map(r=>kv(r.date+" 到账",currency(r.amount)+" · 归属 "+r.period.slice(0,7)+(r.settled?" · 已结清":""))).join("");
    return '<div class="asset-back">'+cmd("list","‹ 全部资产")+'</div><p class="asset-value"><small>'+enc(A.valuationType(a)?"持仓市值":"持有金额")+'</small><strong>'+currency(m.value)+'</strong></p><dl class="breakdown">'+detail.map(pair=>kv(...pair)).join("")+'</dl>'+
      (receipts?'<h3 class="asset-receipts">已到账收益</h3><dl class="breakdown">'+receipts+'</dl>':'')+
      '<div class="asset-actions">'+cmd("remove","删除","asset-danger")+cmd("edit","编辑资产","secondary")+cmd("receipt",'<span data-icon="coins"></span>登记到账',"primary")+'</div>';
  }
  function defaultDraft(type) {
    return {type,method:"reference",institution:"",name:"",principal:"",rate:"",start:A.today,end:type==="term"||type==="bond"?A.shiftMonths(A.today,12):"",basis:"actual365",certificate:"存单",renew:"none",reminder:"7",include:type!=="wealth",face:"",units:"",price:"",previous:"",priceDate:A.today};
  }
  function editDraft(a) {
    return {...defaultDraft(a.type),...a,principal:inYuan(a.principal),face:inYuan(a.face),reminder:a.reminder??"off",rate:a.rate??"",previous:a.previous??"",end:a.end||""};
  }
  function form(d) {
    const kind=d.type, nav=A.valuationType(d), ref=A.referenceType(d);
    const bankOptions=[...new Set([...A.banks,...state.assets.map(a=>a.institution)])].map(v=>'<option value="'+enc(v)+'"></option>').join("");
    const dated=kind!=="demand" && kind!=="fund" && kind!=="stock";
    const rows=[select("type","资产类型",A.types,kind)];
    if (kind==="wealth") rows.push(select("method","收益依据",{reference:"参考年化",nav:"单位净值"},d.method));
    rows.push(field("institution","银行 / 机构",d.institution,'required maxlength="60" list="asset-banks" autocomplete="off" placeholder="选择或输入机构"')+'<datalist id="asset-banks">'+bankOptions+'</datalist>');
    rows.push(field("name","产品名称（选填）",d.name,'maxlength="60" placeholder="'+enc(A.types[kind])+'"'));
    rows.push(field("principal",kind==="bond"||nav?"买入成本（元）":"本金 / 余额（元）",d.principal,decimal+" required"));
    if (kind==="bond") rows.push(field("face","票面总额（元）",d.face,decimal+" required"));
    if (nav) rows.push(field("units","份额 / 股数",d.units,decimal+" required"),field("price","最新单位净值 / 股价",d.price,decimal+" required"),
      dateField("priceDate","估值日期",d.priceDate,'max="'+A.today+'" required'));
    else rows.push(field("rate",ref?"参考年化（%）":kind==="bond"?"票面年利率（%）":"年利率（%）",d.rate,decimal+' required placeholder="例如 2.5"'));
    rows.push(dateField("start",kind==="term"?"起息日":"起始日",d.start,"required"));
    if (dated) rows.push(dateField("end",kind==="wealth"?"到期日（可留空）":"到期日",d.end,kind!=="wealth"?"required":""));
    const extra=[];
    if (kind==="term"||kind==="demand") extra.push(select("certificate","存款凭证",Object.fromEntries(A.certificates.map(v=>[v,v])),d.certificate));
    if (!nav) extra.push(select("basis","计息方式",A.bases,d.basis));
    if (kind==="term") extra.push(select("renew","到期处理",A.renewals,d.renew));
    if (dated) extra.push(field("reminder","到期提前提醒（天）",d.reminder==="off"?"":d.reminder,'type="number" min="0" max="365" step="1" placeholder="留空关闭，0 为当天"'));
    if (nav) extra.push(field("previous","上次单位净值 / 股价（选填）",d.previous,decimal));
    else extra.push('<label class="asset-check"><input type="checkbox" name="include" '+(d.include?"checked":"")+'>将'+(ref?"此项参考收益":"本月应计收益")+'计入均摊预算</label>');
    return '<div class="asset-back">'+cmd(currentId?"detail":"list",currentId?"‹ 返回详情":"‹ 全部资产")+'</div><form id="asset-form" class="form-grid" novalidate><div class="asset-fields">'+rows.join("")+'</div><details class="asset-options"><summary>更多设置'+(kind==="term"?" · 凭证、转存、提醒":dated?" · 到期提醒":"")+'</summary><div class="asset-fields">'+extra.join("")+'</div></details><output id="asset-live" class="asset-live" aria-live="polite"></output><p class="form-error" role="alert" id="asset-error" hidden></p><button type="submit" class="primary"><span data-icon="wallet"></span>保存资产</button></form>';
  }
  function readDraft(f) {
    const data=Object.fromEntries(new FormData(f).entries());
    return {...defaultDraft(data.type),...data,include:f.elements.include?.checked===true};
  }
  function record(d) {
    return {id:currentId||"draft",type:d.type,method:d.method,institution:d.institution.trim(),name:d.name.trim()||A.types[d.type],
      principal:moneyValue(d.principal),rate:moneyValue(d.rate,6),start:d.start,end:d.end||"",basis:d.basis,
      certificate:d.certificate,renew:d.renew,reminder:d.reminder===""||d.reminder==="off"?null:Number(d.reminder),
      include:d.include,face:moneyValue(d.face),units:moneyValue(d.units,6),price:moneyValue(d.price,6),
      previous:d.previous===""?null:moneyValue(d.previous,6),priceDate:d.priceDate,receipts:current()?.receipts||[]};
  }
  function errorIn(a) {
    if (!a.institution) return ["institution","请选择银行，或输入自己的机构名称。"];
    if (!(a.principal>0 && Number.isSafeInteger(a.principal) && a.principal<=1e13)) return ["principal","请输入大于零的金额，最多两位小数。"];
    if(!Number.isFinite(A.day(a.start))) return ["start","请选择有效的起始日期。"];
    if((a.type==="term"||a.type==="bond"||a.end) && !(A.day(a.end)>A.day(a.start))) return ["end","到期日需要晚于起始日。"];
    if (a.receipts.some(r=>r.date<a.start || r.period<a.start)) return ["start","起始日需要早于已有收益记录，或与之同日。"];
    if (A.valuationType(a)) {
      if (!(a.units>0)) return ["units","请输入持有份额或股数。"];
      if (!(a.price>=0)) return ["price","请输入有效的估值。"];
      if(a.previous!=null && !(a.previous>=0)) return ["previous","请输入有效的上次估值，或留空。"];
      if(!(a.priceDate>=a.start && a.priceDate<=A.today)) return ["priceDate","估值日期需要在起始日和示例今天之间。"];
    } else {
      if(!(a.rate>=0 && a.rate<=100)) return ["rate","请输入 0 至 100 的年化百分比。"];
      if(a.type==="bond" && !(a.face>0)) return ["face","请输入票面总额。"];
    }
    if(a.reminder!=null && !(Number.isInteger(a.reminder)&&a.reminder>=0&&a.reminder<=365)) return ["reminder","提前天数为 0 至 365 的整数，留空可关闭。"];
    if(!A.valid(a)) return ["principal","请核对金额、份额和日期后再保存。"];
    return null;
  }
  function live() {
    const f=$("#asset-form"); if(!f) return;
    const a=record(readDraft(f)); if(!a.institution) a.institution="预览";
    const out=$("#asset-live");
    if(errorIn(a)) {out.hidden=true;return;}
    const m=A.metrics(a);
    out.hidden=false;
    out.textContent=A.valuationType(a)?"持仓市值 "+currency(m.value)+" · 浮动盈亏 "+currency(m.pnl):
      fixedIncomeText(m)+" "+currency(m.daily)+(m.maturity==null?" · 本月预计 "+currency(m.month):a.type==="term"?" · 到期本息 "+currency(a.principal+m.maturity):" · 全期预计收益 "+currency(m.maturity));
  }
  function error(f,name,message) {
    const e=$("#asset-error");e.hidden=false;e.textContent=message;
    const input=f.elements[name];if(input) {const group=input.closest("details");if(group)group.open=true;input.focus();}
  }
  function receiptForm(a) {
    return '<div class="asset-back">'+cmd("detail","‹ 返回详情")+'</div><p class="dialog-copy">'+enc(a.name)+'</p><form id="asset-receipt-form" class="form-grid">'+
      field("receipt","实际可支配收益（元）","",decimal+' required placeholder="仅填利息或分红"')+
      dateField("date","到账日期",A.today,'min="'+enc(a.start)+'" max="'+A.today+'" required')+
      dateField("period","收益归属日",A.today,'min="'+enc(a.start)+'" max="'+A.today+'" required')+
      (A.valuationType(a)?'':'<label class="asset-check"><input type="checkbox" name="settled">该归属月的收益已全部结清</label>')+
      '<p class="asset-subnote">跨月结息可按归属月份分笔填写。返还本金和自动再投资的金额单独留在资产里。</p><p class="form-error" role="alert" hidden id="asset-error"></p><button class="primary" type="submit">确认到账</button></form>';
  }
  function show(name) {
    panel.dataset.section="assets";
    const a=current();
    let title="我的资产",body;
    if (name==="asset-edit") {title=currentId?"编辑资产":"新增资产";body=form(assetDraft);}
    else if(a && name==="asset-detail") {title=a.name;body=view(a);}
    else if(a && name==="asset-receipt") {title="登记收益到账";body=receiptForm(a);}
    else if(a && name==="asset-remove") {title="删除这项资产？";body='<p class="dialog-copy">'+enc(a.name)+'及其 '+a.receipts.length+' 笔已登记收益将从示例账本移除，预算会重新计算。</p><div class="asset-actions">'+cmd("detail","取消","secondary")+cmd("confirm-remove","删除资产","asset-danger")+'</div>';}
    else {currentId=null;body=list();}
    $("#dialog-title").textContent=title;panelContent.innerHTML=body;panel.scrollTop=0;live();
  }
  function refresh(name,message) {
    persist();render();openPanel(name);if(message)announce(message);
  }
  function jump(action) {
    const a=current();
    if(action==="new"){currentId=null;editType="term";assetDraft=defaultDraft(editType);openPanel("asset-edit");}
    if(action==="edit" && a){editType=a.type;assetDraft=editDraft(a);openPanel("asset-edit");}
    if(action==="detail" && a)openPanel("asset-detail");
    if(action==="receipt" && a)openPanel("asset-receipt");
    if(action==="remove" && a)openPanel("asset-remove");
    if(action==="confirm-remove" && a){state.assets=state.assets.filter(v=>v.id!==a.id);currentId=null;refresh("assets","已删除资产");}
    if(action==="list")openPanel("assets");
  }
  document.addEventListener("click",event=>{
    const b=event.target.closest("button");if(!b)return;
    if(b.dataset.assetId){currentId=b.dataset.assetId;openPanel("asset-detail");}
    else if(b.dataset.assetAction)jump(b.dataset.assetAction);
    else if(b.dataset.assetFilter){filter=b.dataset.assetFilter;pageList();$("#assets-content").querySelector('[data-asset-filter="'+filter+'"]').focus();}
  });
  document.addEventListener("input",event=>{if(event.target.form?.id==="asset-form")live();});
  document.addEventListener("change",event=>{
    const f=event.target.form;
    if(f?.id!=="asset-form" || !["type","method"].includes(event.target.name))return;
    const prev=readDraft(f),kind=prev.type;
    if(kind!==editType){
      const d=defaultDraft(kind);
      for(const key of ["institution","name","principal","start"])d[key]=prev[key];
      if(d.end && d.start && Number.isFinite(A.day(d.start)))d.end=A.shiftMonths(d.start,12);
      assetDraft=d;editType=kind;
    }else assetDraft=prev;
    const focused=event.target.name;show("asset-edit");fillIcons(panelContent);$("#asset-form").elements[focused]?.focus();
  });
  document.addEventListener("submit",event=>{
    const f=event.target;
    if(!["asset-form","asset-receipt-form"].includes(f.id))return;
    event.preventDefault();if(!panel.open)return;
    if(f.id==="asset-form"){
      const a=record(readDraft(f)),failure=errorIn(a);
      if(failure){error(f,...failure);return;}
      if(currentId){const i=state.assets.findIndex(v=>v.id===currentId);if(i<0)return;state.assets[i]=a;}
      else{a.id=crypto.randomUUID();state.assets.push(a);currentId=a.id;}
      refresh("asset-detail","资产已保存");
    }else{
      const a=current();if(!a)return;
      const r={amount:moneyValue(f.elements.receipt.value),date:f.elements.date.value,period:f.elements.period.value};
      if(f.elements.settled?.checked)r.settled=true;
      if(!(r.amount>0 && Number.isSafeInteger(r.amount) && r.amount<=1e13)){error(f,"receipt","请输入大于零的收益金额，最多两位小数。");return;}
      if(!(A.day(r.date)>=A.day(a.start) && r.date<=A.today)){error(f,"date","请选择起始日与示例今日之间的到账日期。");return;}
      if(!(A.day(r.period)>=A.day(a.start) && r.period<=r.date)){error(f,"period","归属日需在起始日与到账日之间。");return;}
      a.receipts.push(r);refresh("asset-detail","已登记收益到账");
    }
  });
  function pageList(){const content=$("#assets-content");content.innerHTML=list();fillIcons(content);}
  window.MoreBitAssetUI={show,pageList,totalsLabel,reset(){currentId=null;filter="all";}};
})();
