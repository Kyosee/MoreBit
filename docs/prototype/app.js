"use strict";

const $ = (selector) => document.querySelector(selector);
const panel = $("#panel");
const panelContent = $("#panel-content");
const categoryGroups = [
  {name:"餐饮",icon:"utensils",items:["早餐","午餐","晚餐","外卖","买菜","咖啡奶茶","零食水果","聚餐","餐饮"]},
  {name:"交通",icon:"train-front",items:["通勤地铁","公交","打车","高铁机票","加油","停车","交通"]},
  {name:"居家",icon:"house",items:["房租","房贷","水电燃气","物业","日用杂货","家居维修","居家"]},
  {name:"购物",icon:"shopping-bag",items:["衣服鞋包","数码家电","护肤美妆","生活用品","购物"]},
  {name:"生活",icon:"package",items:["会员订阅","话费网费","医疗健康","运动健身","图书学习","电影娱乐","旅行住宿","人情礼物","宠物","其他"]}
];
const categories = Object.fromEntries(categoryGroups.flatMap(group=>group.items.map(name=>[name,group.icon])));
const commonCategories = ["早餐","午餐","晚餐","外卖","买菜","咖啡奶茶","通勤地铁","会员订阅"];
const catalog = MoreBitPets.animals;
const petIds = catalog.map((pet) => pet.id);
const gifts = {plant:"窗台绿植",cushion:"软垫"};
const priorCareDays = 2;
const giftDay = 3;
const initialEntries = [
  {day:14, category:"餐饮", note:"午餐", cents:2800},
  {day:13, category:"购物", note:"超市补给", cents:13400},
  {day:12, category:"到账收益", note:"现金收益到账", cents:6000, income:true},
  {day:10, category:"交通", note:"交通月票", cents:18000},
  {day:7, category:"居家", note:"日用杂货", cents:25800},
  {day:5, category:"购物", note:"外套", cents:32000},
  {day:3, category:"购物", note:"本周采购", cents:28000},
  {day:1, category:"工资", note:"工资到账", cents:800000, income:true}
];
const startingSpend = initialEntries.filter((entry) => !entry.income).reduce((sum,entry) => sum + entry.cents, 0);
const salary = 800000;
const settledIncome = 6000;
const fixedReserve = 300000;
const otherReserve = 100000;
const wishGap = 90000;
const storageKey = "morebit.interactive-demo.v1";
const nf = new Intl.NumberFormat("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2});
const money = (cents) => nf.format(cents / 100);
const currency = (cents) => (cents < 0 ? "−¥" : "¥") + money(Math.abs(cents));

function freshState() { return {mode:"cash",entries:[],zero:false,pet:"cat",gift:"",assets:MoreBitAssets.seed()}; }
function checkedState(raw) {
  const value = freshState();
  if (!raw || typeof raw !== "object") return value;
  if (raw.mode === "spread") value.mode = "spread";
  if (petIds.includes(raw.pet)) value.pet = raw.pet;
  value.assets=MoreBitAssets.clean(raw.assets);
  if (Array.isArray(raw.entries)) {
    value.entries = raw.entries.filter((entry) => entry && Number.isSafeInteger(entry.cents) &&
      entry.cents > 0 && entry.cents <= 999999999 && Object.hasOwn(categories,entry.category) &&
      typeof entry.note === "string" && entry.note.length <= 60)
      .map(({cents,category,note}) => ({day:15,cents,category,note}));
  }
  value.zero = raw.zero === true && value.entries.length === 0;
  if ((value.zero || value.entries.length) && Object.hasOwn(gifts,raw.gift)) value.gift = raw.gift;
  return value;
}
function readState() {
  try {const saved=localStorage.getItem(storageKey);if(saved)return checkedState(JSON.parse(saved));}catch{}
  if(location.hash.startsWith("#demo=")) {
    try {return checkedState(JSON.parse(decodeURIComponent(location.hash.slice(6))));}catch{}
  }
  try {const saved=sessionStorage.getItem(storageKey);if(saved)return checkedState(JSON.parse(saved));}catch{}
  return freshState();
}
let state = readState();
let workingDialog = "";
let restoreFocus = null;
let toastTimer = 0;
let roomTimer = 0;
let reactionStarted = -Infinity;
const pageNames = {overview:"总览",ledger:"账本",assets:"资产",wish:"心愿",room:"小屋"};
function pageFromLocation() {
  const hash = location.hash.slice(1);
  if (hash === "pets") return "room";
  if (Object.hasOwn(pageNames,hash)) return hash;
  const view = new URLSearchParams(location.search).get("view");
  return Object.hasOwn(pageNames,view) ? view : "overview";
}
let currentPage = pageFromLocation();
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
function persist() {
  const data=JSON.stringify(state);
  try {localStorage.setItem(storageKey,data);return;}catch{}
  try {
    sessionStorage.setItem(storageKey,data);
    $(".sidebar-note small").textContent="保存在当前标签页";
    $("footer").textContent="示例日期为 2026 年 11 月 15 日。数据保存在当前标签页。";
    return;
  }catch{}
  $(".sidebar-note small").textContent="仅在本次打开时保留";
  $("footer").textContent="示例日期为 2026 年 11 月 15 日。浏览器未允许本地存储。";
}
function numbers() {
  const newSpend = state.entries.reduce((sum,entry) => sum + entry.cents, 0);
  const spent = startingSpend + newSpend;
  const assets=MoreBitAssets.totals(state.assets);
  const cash = salary + settledIncome + assets.cash - fixedReserve - otherReserve - spent;
  const wishDaily = (90000 + MoreBitAssets.recentCash(state.assets) - newSpend) / 30;
  return {spent,cash,assets,available:cash + (state.mode === "spread" ? assets.budgetChange : 0),
    wishDaily, eta:wishDaily > 0 ? Math.ceil(wishGap / wishDaily) : null};
}
function pet() { return catalog.find((item) => item.id === state.pet); }
function todayLit() { return state.zero || state.entries.length > 0; }
function careDays() { return priorCareDays + (todayLit() ? 1 : 0); }
function careText() {
  if (state.gift) return "已添置" + gifts[state.gift];
  return careDays() >= giftDay ? "可领取小屋礼物" : "再陪伴 1 天可选礼物";
}
function reaction() {
  if (state.entries.length) return MoreBitReactions.identify(state.entries[0].note+" "+state.entries[0].category, state.entries[0].category);
  return state.zero ? "happy" : "";
}
function dayText() {
  if (state.entries.length) return "今日已记 " + state.entries.length + " 笔";
  return state.zero ? "今日零支出" : "今日待记录";
}
function reactionText() {
  if (!todayLit()) return pet().name + "在小屋里等你。";
  const messages = {hotpot:"正在涮火锅",reading:"正在看书",transit:"正准备出门",happy:"点亮了台灯"};
  return pet().name + (messages[reaction()] || "点亮了台灯") + "。";
}
function drawCurrentRoom(canvas, now) {
  const kind = reaction();
  const elapsed = now - reactionStarted;
  const still = reducedMotion.matches;
  const frame = kind && (still || elapsed < 2200) ? MoreBitReactions.frame(kind,elapsed,still) : {pose:"idle",phase:4};
  paintRoom(canvas,todayLit(),state.pet,kind,frame,state.gift,still ? 0 : now);
}
function renderRoom(animate = false) {
  clearTimeout(roomTimer);
  if (animate) reactionStarted = performance.now();
  if (document.hidden || panel.open || !["overview","room"].includes(currentPage)) return;
  const canvas = currentPage === "room" ? $("#room-page canvas") : document.querySelector(".scene-button canvas");
  if (!canvas) return;
  function draw() {
    if (document.hidden || !canvas.isConnected) return;
    drawCurrentRoom(canvas,performance.now());
    if (!reducedMotion.matches) roomTimer = setTimeout(draw,140);
  }
  draw();
}
function drawEntries(list, entries) {
  const fragment = document.createDocumentFragment();
  for (const entry of entries) {
    const row = document.createElement("li");
    row.className = "entry-row";
    const icon = document.createElement("span");
    icon.className = "entry-icon cat-" + entry.category;
    icon.dataset.icon = categories[entry.category] || (entry.category === "工资" ? "wallet" : "coins");
    const desc = document.createElement("span");
    desc.className = "entry-desc";
    const title = document.createElement("b");
    title.textContent = entry.note || entry.category;
    const meta = document.createElement("small");
    meta.textContent = "11 月 " + entry.day + " 日 · " + entry.category;
    desc.append(title,meta);
    const amount = document.createElement("strong");
    amount.className = "entry-value" + (entry.income ? " in" : "");
    amount.textContent = (entry.income ? "+" : "−") + currency(entry.cents);
    row.append(icon,desc,amount);
    fragment.append(row);
  }
  list.replaceChildren(fragment);
  fillIcons(list);
}
function allEntries() {
  const assets=state.assets.flatMap(a=>(a.receipts||[]).filter(r=>r.date.startsWith("2026-11")).map(r=>({
    day:Number(r.date.slice(-2)),category:"到账收益",note:a.name+" · 收益到账",cents:r.amount,income:true
  })));
  return state.entries.concat(assets,initialEntries).sort((a,b)=>b.day-a.day);
}
function showPage(page,focus=false) {
  currentPage=Object.hasOwn(pageNames,page)?page:"overview";
  if(focus){
    try {
      const url = new URL(location.href);
      url.searchParams.delete("view");
      url.hash = currentPage;
      if (url.href !== location.href) history.pushState(null,"",url);
    }catch{}
  }
  $("#overview").hidden=currentPage!=="overview";
  $("#overview-lower").hidden=currentPage!=="overview";
  for (const name of ["ledger","assets","wish","room"]) $("#"+name+"-page").hidden=currentPage!==name;
  $("#crumb").textContent=pageNames[currentPage];
  navActive(currentPage);
  renderPage();
  if(focus) {
    restoreFocus = null;
    $("#"+currentPage+"-heading")?.focus({preventScroll:true});
  }
  window.scrollTo({top:0,behavior:"instant"});
  if(window.parent!==window)window.parent.postMessage({type:"morebit-view",view:currentPage},location.protocol==="file:"?"*":location.origin);
  renderRoom();
}
function renderPage() {
  if (currentPage === "assets") MoreBitAssetUI.pageList();
  if (currentPage === "ledger") {
    const entries = allEntries();
    const income = entries.filter(entry=>entry.income).reduce((sum,entry)=>sum+entry.cents,0);
    $("#ledger-summary").innerHTML = '<div><small>本月收入</small><strong class="teal">'+currency(income)+'</strong></div><div><small>本月支出</small><strong>'+currency(numbers().spent)+'</strong></div>';
    drawEntries($("#all-entries"),entries);
  }
  if (currentPage === "wish") {
    const n = numbers();
    $("#wish-page-content").innerHTML = '<p class="goal-summary"><span>已攒 / 目标</span><strong>¥300 / ¥1,200</strong></p><progress max="1200" value="300" aria-label="心愿储蓄进度"></progress>' +
      details([["剩余金额","¥900.00"],["近 30 天日均可分配",currency(Math.round(n.wishDaily))],["预计还需",n.eta === null ? "暂无法估算" : n.eta + " 天"]]) +
      '<p class="dialog-copy">按近 30 天已确认的净结余估算。记入今天的支出会更新预计天数；尚未到账的收益单独显示在预算里。</p>';
  }
  if (currentPage === "room") {
    $("#room-heading").textContent=pet().name+"的小屋";
    $("#room-page-status").textContent=reactionText()+" "+dayText()+"。";
    $("#room-page canvas").setAttribute("aria-label",reactionText());
    $("#room-page-care").textContent="陪伴 "+careDays()+" 天 · "+careText();
    $("#room-page-replay").hidden=!todayLit();
    $("#room-page-zero").disabled=todayLit();
    $("#room-page-zero").textContent=state.entries.length?"已记支出":state.zero?"已确认":"今天没花钱";
  }
}
function render(animate = false) {
  const n = numbers();
  $("#available").textContent = money(n.available);
  $("#spent").textContent = currency(n.spent);
  $("#budget-note").textContent = state.mode === "spread" ?
    "含本月预计未到账 "+currency(n.assets.unpaid)+"，按到账可花 " + currency(n.cash) : "只计已到账的钱，已扣除本月预留。";
  MoreBitAssetUI.totalsLabel(state.assets);
  renderPage();
  document.querySelectorAll("[data-mode]").forEach((button) => button.setAttribute("aria-pressed",String(button.dataset.mode === state.mode)));
  $("#wish-eta").textContent = n.eta === null ? "还差 ¥900，近期结余不足以估算天数" : "还差 ¥900，约 " + n.eta + " 天";
  $("#room-title").textContent = pet().name + "的小屋";
  const dot = document.createElement("i");
  dot.className = "state-dot" + (todayLit() ? " lit" : "");
  $("#room-status").replaceChildren(dot,dayText());
  $("#room-status").title = reactionText();
  $("#care-days").textContent = "陪伴 " + careDays() + " 天";
  $("#care-state").textContent = careText();
  $("#care-open").classList.toggle("gift-ready",careDays() >= giftDay && !state.gift);
  $("#care-open").setAttribute("aria-label","照料伙伴。" + careText());
  document.querySelector(".scene-button").setAttribute("aria-label","打开" + pet().name + "的小屋。" + reactionText());
  const zero = $("#zero");
  zero.disabled = todayLit();
  zero.textContent = state.entries.length ? "已记支出" : state.zero ? "已确认" : "今天没花钱";
  drawEntries($("#recent-entries"),allEntries().slice(0,3));
  renderRoom(animate);
}
function announce(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"),3000);
}
function navActive(id) {
  document.querySelectorAll(".navigation [data-nav]").forEach((button) => {
    const active = button.dataset.nav === id;
    button.classList.toggle("active",active);
    if (active) button.setAttribute("aria-current","page");
    else button.removeAttribute("aria-current");
  });
}
function closePanel() { if (panel.open) panel.close(); }
function dialogActions(confirmId, label) {
  return '<div class="dialog-actions"><button type="button" class="secondary" data-action="close">取消</button><button type="button" class="primary" data-action="' + confirmId + '">' + label + '</button></div>';
}
function details(rows) {
  return '<dl class="breakdown">' + rows.map(([label,value]) => '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>').join("") + '</dl>';
}
function renderPets() {
  panelContent.replaceChildren();
  const grid = document.createElement("div");
  grid.className = "pet-grid";
  for (const animal of catalog) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pet-choice";
    button.dataset.pet = animal.id;
    const active = animal.id === state.pet;
    button.setAttribute("aria-pressed",String(active));
    button.setAttribute("aria-label","选择" + animal.species + animal.name);
    const canvas = document.createElement("canvas");
    canvas.width = 120; canvas.height = 96;
    canvas.setAttribute("aria-hidden","true");
    const ctx = canvas.getContext("2d");
    if (ctx) MoreBitPets.draw(ctx,animal.id,0,0,3,active ? "happy" : "idle");
    const strong = document.createElement("strong");
    strong.textContent = animal.name;
    const text = document.createElement("small");
    text.textContent = animal.species + (active ? " · 陪伴中" : "");
    button.append(canvas,strong,text);
    grid.append(button);
  }
  panelContent.append(grid);
}
function categoryButton(name,selected) {
  return '<button type="button" class="category-choice" data-category="'+name+'" aria-pressed="'+(name===selected)+'">'+name+'</button>';
}
function categoryChoices(query="") {
  const selected=$("#category").value;
  const groups=categoryGroups.map(group=>{
    const items=group.items.filter(name=>(group.name+name).includes(query.trim()));
    return items.length?'<div class="category-group"><h3>'+group.name+'</h3><div class="category-grid">'+items.map(name=>categoryButton(name,selected)).join("")+'</div></div>':"";
  }).join("");
  $("#category-choices").innerHTML=groups||'<p class="dialog-copy">没有找到这个分类，可以选「其他」后写备注。</p>';
}
function openPanel(name) {
  if(Object.hasOwn(pageNames,name)){closePanel();showPage(name,true);return;}
  if (name === "zero" && todayLit()) return;
  if (!panel.open) restoreFocus = document.activeElement;
  workingDialog = name;
  const titles = {entry:"记一笔支出",budget:"本月预算明细",pets:"选择伙伴",care:"照料伙伴",zero:"确认今天没花钱？",reset:"恢复示例账本？"};
  $("#dialog-title").textContent = titles[name]||"资产";
  delete panel.dataset.section;
  const n = numbers();
  if(name.startsWith("asset-")){MoreBitAssetUI.show(name);}
  else if (name === "entry") {
    panelContent.innerHTML = '<form id="entry-form" class="form-grid" novalidate>' +
      '<label class="field">金额（元）<input id="amount" class="amount-input" name="amount" inputmode="decimal" placeholder="0.00" autocomplete="off" maxlength="12" required aria-describedby="entry-error"></label>' +
      '<fieldset class="category-picker"><legend>分类 <strong id="category-label">午餐</strong></legend><input type="hidden" id="category" name="category" value="午餐">' +
      '<div class="category-grid">'+commonCategories.map(name=>categoryButton(name,"午餐")).join("")+'</div>' +
      '<details class="category-more"><summary>更多分类</summary><label class="field">搜索分类<input id="category-search" type="search" placeholder="例如：房租、加油、图书" autocomplete="off"></label><div id="category-choices"></div></details></fieldset>' +
      '<label class="field">备注（选填）<input id="note" name="note" type="text" maxlength="60" placeholder="例如：午饭吃火锅"></label>' +
      '<p id="entry-error" class="form-error" role="alert" hidden></p><button id="save-entry" class="primary" type="submit"><span data-icon="notebook-pen"></span>保存支出</button></form>';
    categoryChoices();
  } else if (name === "budget") {
    panelContent.innerHTML = details([["已到账工资","+¥8,000.00"],["已到账现金收益",currency(settledIncome+n.assets.cash)],["固定预留","−¥3,000.00"],["其他专项预留","−¥1,000.00"],["本月已花","−" + currency(n.spent)],["按到账可花",currency(n.cash)],["均摊产品归属本月的收益",currency(n.assets.month)],["从到账切换为均摊的调整额",currency(n.assets.budgetChange)]]) +
      '<p class="preview-total"><span>按日均摊可花</span><strong>' + currency(n.cash+n.assets.budgetChange) + '</strong></p><button class="text-button" type="button" data-nav="assets">查看存款与理财<span data-icon="chevron-right"></span></button>';
  } else if (name === "pets") {
    renderPets();
  } else if (name === "care") {
    const unlocked = careDays() >= giftDay;
    const heading = '<p class="goal-summary care-summary"><span>' + pet().name + '</span><strong>陪伴 ' + careDays() + ' 天</strong></p>';
    if (state.gift) {
      panelContent.innerHTML = heading + '<p class="dialog-copy">第三天的礼物「' + gifts[state.gift] + '」已经放进小屋。</p><div class="dialog-actions"><button type="button" class="primary" data-open="room">看小屋</button></div>';
    } else if (unlocked) {
      panelContent.innerHTML = heading + '<p class="dialog-copy">第三天的小屋礼物，可以选一件。</p><div class="gift-choices"><button type="button" data-gift="plant"><span data-icon="sprout"></span>窗台绿植</button><button type="button" data-gift="cushion"><span data-icon="house"></span>软垫</button></div>';
    } else {
      panelContent.innerHTML = heading + '<p class="dialog-copy">前两天已经留下记录。今天记一笔或确认零支出，就能为小屋选一件礼物。</p><div class="dialog-actions"><button type="button" class="text-button" data-open="zero">今天没花钱</button><button type="button" class="primary" data-open="entry"><span data-icon="plus"></span>记一笔</button></div>';
    }
  } else if (name === "zero") {
    panelContent.innerHTML = '<p class="dialog-copy">今天会记为零支出，小屋的台灯也会亮起。</p>' + dialogActions("confirm-zero","确认零支出");
  } else if (name === "reset") {
    panelContent.innerHTML = '<p class="dialog-copy">清除这次试记的资产、到账收益、支出和养成进度，恢复最初的十一月账本。</p>' + dialogActions("confirm-reset","恢复示例");
  }
  fillIcons(panelContent);
  if (!panel.open) panel.showModal();
  if (name === "entry") $("#amount").focus();
  else if (name === "pets") gridFocus();
  else $("#close").focus();
  renderRoom(name === "room");
}
function gridFocus() {
  panelContent.querySelector('[data-pet][aria-pressed="true"]')?.focus();
}
function amountCents(input) {
  const raw = input.trim();
  if (!/^(?:0|[1-9][0-9]{0,6})(?:\.[0-9]{1,2})?$/.test(raw)) return null;
  const [whole, decimals = ""] = raw.split(".");
  const cents = Number(whole) * 100 + Number(decimals.padEnd(2,"0"));
  return cents > 0 ? cents : null;
}
document.addEventListener("submit", (event) => {
  if (event.target.id !== "entry-form") return;
  event.preventDefault();
  if (!panel.open || workingDialog !== "entry") return;
  const cents = amountCents($("#amount").value);
  if (cents === null) {
    const error = $("#entry-error");
    error.hidden = false;
    error.textContent = "请输入 0.01 至 9,999,999.99 元，最多两位小数。";
    $("#amount").setAttribute("aria-invalid","true");
    $("#amount").focus();
    return;
  }
  $("#save-entry").disabled = true;
  const entry = {day:15, cents, category:$("#category").value, note:$("#note").value.trim()};
  state.entries.unshift(entry);
  state.zero = false;
  persist();
  closePanel();
  render(true);
  announce("已记 " + currency(cents) + "。" + reactionText());
});
document.addEventListener("input",event=>{
  if(event.target.id==="category-search")categoryChoices(event.target.value);
});
document.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button || button.disabled) return;
  const {mode,open,action,nav,pet:petId,gift,category} = button.dataset;
  if (category && Object.hasOwn(categories,category)) {
    $("#category").value=category;
    $("#category-label").textContent=category;
    panelContent.querySelectorAll("[data-category]").forEach(choice=>{
      choice.setAttribute("aria-pressed",String(choice.dataset.category===category));
    });
  } else if (mode) {
    state.mode = mode;
    persist(); render();
  } else if (nav) {
    closePanel();
    showPage(nav,true);
  } else if (petId && petIds.includes(petId)) {
    state.pet = petId;
    persist(); render(); closePanel();
    announce(pet().name + "来到小屋了");
  } else if (gift && Object.hasOwn(gifts,gift) && !state.gift && careDays() >= giftDay) {
    state.gift = gift;
    persist(); closePanel(); render();
    announce("小屋添置了" + gifts[gift]);
  } else if (open) {
    openPanel(open);
  } else if (action === "close" || button.id === "close") {
    closePanel();
  } else if (action === "confirm-zero" && !todayLit()) {
    state.zero = true;
    persist(); closePanel(); render(true);
    announce("已确认零支出。" + reactionText());
  } else if (action === "confirm-reset") {
    state = freshState();
    MoreBitAssetUI.reset();
    reactionStarted = -Infinity;
    persist(); closePanel(); render();
    announce("已恢复示例账本");
  } else if (action === "replay") {
    renderRoom(true);
  } else if (button.id === "phone-preview") {
    location.href = "phone.html#"+currentPage;
  }
});
panel.addEventListener("close",() => {
  // A rapid reopen can occur before the previous dialog's queued close event.
  if (panel.open) return;
  workingDialog = "";
  navActive(currentPage);
  if (restoreFocus && document.contains(restoreFocus)) restoreFocus.focus({preventScroll:true});
  restoreFocus = null;
  renderRoom();
});
panel.addEventListener("click",(event) => {
  if (event.target !== panel) return;
  const bounds = panel.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closePanel();
});
document.addEventListener("keydown",(event) => {
  if (event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || panel.open || event.target.closest("input,select,textarea,[contenteditable]")) return;
  if (event.key.toLowerCase() === "n") { event.preventDefault(); openPanel("entry"); }
});
document.addEventListener("visibilitychange",() => renderRoom());
reducedMotion.addEventListener("change",() => renderRoom());
fillIcons();
persist();
if (location.hash.startsWith("#demo=")) {
  try { history.replaceState(null,"",location.pathname + location.search); } catch { /* Restricted file history. */ }
}
window.addEventListener("storage",event=>{
  if(event.key!==storageKey || !event.newValue)return;
  try {state=checkedState(JSON.parse(event.newValue));}catch{return;}
  render();
  if(panel.open && workingDialog.startsWith("asset-") && workingDialog!=="asset-edit" && workingDialog!=="asset-receipt")openPanel(workingDialog);
});
function followLocation() {
  closePanel();
  restoreFocus = null;
  showPage(pageFromLocation());
  if (location.hash === "#pets") openPanel("pets");
}
window.addEventListener("popstate",followLocation);
window.addEventListener("hashchange",followLocation);
render();
showPage(currentPage);
if(location.hash==="#pets")openPanel("pets");
