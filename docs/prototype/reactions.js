/* Transaction reactions for the 384 × 160 room. All coordinates use the room's pixel grid. */
(() => {
  "use strict";

  function identify(note, category) {
    const description = String(note || "").normalize("NFKC");
    if (/火\s*锅|火\s*鍋|涮肉|涮羊肉|串串香|麻辣烫|寿喜烧|海底捞/.test(description)) return "hotpot";
    if (/买书|书店|图书|绘本|书籍|阅读/.test(description)) return "reading";
    if (/地铁|公交|车票|高铁|打车|出租车|火车/.test(description)) return "transit";
    if (/交通|出行/.test(String(category || ""))) return "transit";
    if (/图书|阅读/.test(String(category || ""))) return "reading";
    return "happy";
  }

  function frame(kind, elapsedMs, reducedMotion) {
    const still = reducedMotion || elapsedMs >= 2200;
    const beats = [0, 1, 2, 3, 2, 1, 2, 3];
    const phase = still ? 2 : beats[Math.min(beats.length - 1, Math.floor(Math.max(0, elapsedMs) / 275))];
    const pose = kind === "hotpot" ? (phase >= 2 ? "eat" : "idle") : (phase > 0 ? "happy" : "idle");
    return { pose, phase };
  }

  function rect(ctx, color, x, y, width, height) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, height);
  }

  function pixelLine(ctx, color, x, y, endX, endY) {
    const dx = endX - x;
    const dy = endY - y;
    const steps = Math.max(Math.abs(dx), Math.abs(dy));
    ctx.fillStyle = color;
    for (let step = 0; step <= steps; step++) {
      const fraction = steps ? step / steps : 0;
      ctx.fillRect(x + Math.round(dx * fraction), y + Math.round(dy * fraction), 1, 1);
    }
  }

  function hotpot(ctx, phase, mouth) {
    const ink = "#583d41";
    const iron = "#745358";
    const brass = "#de9c61";
    // The warmer, copper pot and two broth colors read as one silhouette at phone size.
    rect(ctx, "#876c5b", 110, 132, 43, 2);
    rect(ctx, ink, 119, 127, 25, 5);
    rect(ctx, iron, 121, 128, 21, 3);
    rect(ctx, "#f8b850", 128, 128, 8, 2);
    rect(ctx, ink, 112, 116, 39, 7);
    rect(ctx, ink, 115, 121, 33, 5);
    rect(ctx, ink, 119, 125, 25, 2);
    rect(ctx, brass, 115, 119, 33, 3);
    rect(ctx, "#b87556", 117, 122, 29, 2);
    rect(ctx, "#fae2b2", 119, 122, 6, 1);
    rect(ctx, ink, 109, 116, 4, 3);
    rect(ctx, ink, 151, 116, 4, 3);
    rect(ctx, ink, 115, 113, 33, 3);
    rect(ctx, "#f5c184", 115, 115, 33, 3);
    rect(ctx, "#b85743", 117, 114, 15, 3);
    rect(ctx, "#f3d49a", 133, 114, 13, 3);
    rect(ctx, "#7c9a66", 137, 114, 4, 2);
    rect(ctx, "#f2b374", 120, 115, 3, 1);
    rect(ctx, "#8d3a36", 125, 114, 3, 2);
    rect(ctx, "#fff0ce", 141, 115, 3, 1);
    // Two short steam curls are drawn in stepped pixels on opposite beats.
    for (const [baseX, offset] of [[120, 0], [135, 2]]) {
      const drift = (phase + offset) % 4;
      pixelLine(ctx, "#e9e5d3", baseX, 110 - drift, baseX + 2, 107 - drift);
      pixelLine(ctx, "#f9f0db", baseX + 2, 107 - drift, baseX, 104 - drift);
    }
    if (phase >= 4) return;
    const target = mouth || { x: 165, y: 102 };
    const reach = [0, 0.38, 0.72, 1][phase] ?? 0.72;
    const tipX = Math.round(131 + (target.x - 2 - 131) * reach);
    const tipY = Math.round(114 + (target.y - 114) * reach);
    const handX = target.x + 3;
    const handY = target.y + 9;
    pixelLine(ctx, "#755240", handX, handY, tipX, tipY);
    pixelLine(ctx, "#996946", handX + 2, handY - 1, tipX + 1, tipY - 2);
    if (phase !== 3) {
      rect(ctx, "#923e38", tipX - 3, tipY - 1, 5, 3);
      rect(ctx, "#ee997d", tipX - 3, tipY - 1, 4, 1);
    }
  }

  function reading(ctx, phase) {
    const ink = "#55475a";
    rect(ctx, ink, 124, 109, 11, 12);
    rect(ctx, "#977aab", 125, 110, 9, 10);
    rect(ctx, ink, 135, 111, 12, 12);
    rect(ctx, "#c7a6c9", 136, 112, 10, 9);
    rect(ctx, "#fff1cf", 126, 109, 8, 8);
    rect(ctx, "#ffefd7", 136, 111, 9, 8);
    pixelLine(ctx, "#b6a7a3", 128, 112, 132, 113);
    pixelLine(ctx, "#b6a7a3", 138, 114, 143, 113);
    pixelLine(ctx, "#af777b", 142, 119, 142, 122);
    if (phase === 1 || phase === 3) pixelLine(ctx, "#fff8e5", 135, 118, 138, 107);
  }

  function transit(ctx, phase) {
    const top = phase === 1 || phase === 3 ? 109 : 110;
    rect(ctx, "#65647c", 124, top, 24, 13);
    rect(ctx, "#a9c6d7", 126, top + 1, 20, 10);
    rect(ctx, "#e8deae", 128, top + 4, 16, 2);
    pixelLine(ctx, "#517e8c", 128, top + 8, 139, top + 3);
    for (const [x, y] of [[130, 7], [134, 5], [139, 3]]) rect(ctx, "#fcf5e1", x, top + y, 2, 2);
  }

  function drawGift(ctx, gift) {
    if (gift === "plant") {
      rect(ctx, "#6c866c", 78, 59, 2, 12);
      rect(ctx, "#51867c", 72, 57, 7, 4);
      rect(ctx, "#75a577", 79, 54, 7, 5);
      rect(ctx, "#bc8c71", 73, 67, 12, 8);
      rect(ctx, "#e1ad86", 72, 66, 14, 3);
    } else if (gift === "cushion") {
      rect(ctx, "#8e7886", 205, 126, 25, 6);
      rect(ctx, "#d59a91", 203, 126, 27, 4);
      rect(ctx, "#f0b6a3", 207, 123, 19, 5);
      rect(ctx, "#936f7b", 207, 131, 19, 1);
    }
  }

  function draw(ctx, kind, phase, mouth) {
    if (kind === "hotpot") hotpot(ctx, phase, mouth);
    if (kind === "reading") reading(ctx, phase);
    if (kind === "transit") transit(ctx, phase);
  }

  window.MoreBitReactions = { identify, frame, draw, drawGift };
})();
