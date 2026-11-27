"use strict";
fillIcons();
const frame = document.getElementById("phone-frame");
const desktopLink = document.getElementById("desktop-preview");
let previewHash = location.hash;
function loadPhone() {
  if (window.matchMedia("(max-width: 620px)").matches) {
    location.replace("index.html" + location.hash);
    return;
  }
  frame.src = "index.html" + previewHash;
}
window.addEventListener("message", (event) => {
  if (event.source !== frame.contentWindow || typeof event.data !== "object" || !event.data) return;
  if (event.data.type === "morebit-demo-state" && typeof event.data.hash === "string") {
    previewHash = event.data.hash;
    desktopLink.href = "index.html" + previewHash;
    try { history.replaceState(null,"",previewHash); } catch { /* Restricted file history. */ }
  }
});
desktopLink.href = "index.html" + previewHash;
loadPhone();
