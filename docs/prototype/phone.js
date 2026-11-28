"use strict";
fillIcons();
const frame=document.getElementById("phone-frame");
const desktopLink=document.getElementById("desktop-preview");
const views=["overview","ledger","assets","wish","room","pets"];
function currentView(){
  const hash=location.hash.slice(1);
  if(views.includes(hash))return hash;
  const query=new URLSearchParams(location.search).get("view");
  return views.includes(query)?query:"overview";
}
function ledgerUrl(view){return "index.html#"+(views.includes(view)?view:"overview");}
let view=currentView();
const target=ledgerUrl(view);
desktopLink.href=target;
if(location.hash.startsWith("#demo=")) location.replace("index.html"+location.search+location.hash);
else if(matchMedia("(max-width:620px)").matches) location.replace(target);
else frame.src=target;
window.addEventListener("message",event=>{
  if(event.source!==frame.contentWindow || event.data?.type!=="morebit-view")return;
  if(location.protocol!=="file:" && event.origin!==location.origin)return;
  if(!views.includes(event.data.view))return;
  view=event.data.view;
  desktopLink.href=ledgerUrl(view);
  try {
    const url=new URL(location.href);
    url.searchParams.delete("view");
    url.hash=view;
    history.replaceState(null,"",url);
  }catch{}
});
function followLocation(){
  const next=currentView();
  if(matchMedia("(max-width:620px)").matches){location.replace(ledgerUrl(next));return;}
  if(next===view)return;
  view=next;
  desktopLink.href=ledgerUrl(view);
  frame.src=ledgerUrl(view);
}
window.addEventListener("popstate",followLocation);
window.addEventListener("hashchange",followLocation);
