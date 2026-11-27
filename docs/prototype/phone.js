"use strict";
fillIcons();
const frame=document.getElementById("phone-frame");
const desktopLink=document.getElementById("desktop-preview");
function ledgerUrl(view){return "index.html"+(view==="assets"?"?view=assets":"");}
const target=ledgerUrl(new URLSearchParams(location.search).get("view"));
desktopLink.href=target;
if(location.hash.startsWith("#demo=")) location.replace(target+location.hash);
else if(matchMedia("(max-width:620px)").matches) location.replace(target);
else frame.src=target;
window.addEventListener("message",event=>{
  if(event.source!==frame.contentWindow || event.data?.type!=="morebit-view")return;
  if(location.protocol!=="file:" && event.origin!==location.origin)return;
  desktopLink.href=ledgerUrl(event.data.view);
});
