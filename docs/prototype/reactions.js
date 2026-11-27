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

  function path(ctx, definition, fill, stroke, width = 1.2) {
    const shape = new Path2D(definition);
    if (fill) { ctx.fillStyle = fill; ctx.fill(shape); }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke(shape);
    }
  }

  function oval(ctx, x, y, rx, ry, fill) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  const rooms = new Map();
  function drawStudio(ctx, style, lit) {
    if (style === "pixel") return;
    const key = style + Number(lit);
    if (!rooms.has(key)) {
      const background = document.createElement("canvas");
      background.width = 768;
      background.height = 320;
      const brush = background.getContext("2d");
      brush.scale(2, 2);
      if (style === "paper") paperRoom(brush, lit);
      else inkRoom(brush, lit);
      rooms.set(key, background);
    }
    ctx.drawImage(rooms.get(key), 0, 0, 384, 160);
  }

  function inkRoom(c, lit) {
    const ink = "#625b61";
    const line = (d, color = ink, weight = 1.2) => path(c, d, null, color, weight);
    const wash = (d, color, edge = ink) => path(c, d, color, edge);
    rect(c, "#f1eee1", 0, 0, 384, 160);
    wash("M0 107 Q128 105 244 108 T384 106 L384 160 H0Z", "#dcbfa7", "#ae9789");
    for (const [y, x] of [[122, 31], [142, 107], [158, 4]]) {
      line("M0 " + y + " Q140 " + (y - 2) + " 384 " + y, "#c2a994", .75);
      for (let seam = x; seam < 384; seam += 102) line("M" + seam + " " + y + " l-5 12", "#c3aa95", .7);
    }
    // Tall arched window, with separate sweeps for the hills and curtain hems.
    wash("M19 77 L19 41 C20 5 53 5 66 6 Q100 9 102 41 L103 77Z", "#edcfaa");
    wash("M26 71 L26 41 C26 15 46 12 63 12 Q93 14 95 42 L96 72 Z", "#b9d7d7");
    wash("M27 55 Q43 40 59 49 T95 48 L95 71 H27Z", "#95b8af", null);
    wash("M27 64 Q48 48 66 60 Q82 51 95 55 L95 71 H27Z", "#73998d", null);
    oval(c, 72, 28, 6, 5.5, "#f4d88c");
    line("M39 32 q4 -2 8 0 m-4 1 q5 -2 9 0", "#f6efdb", 1.8);
    line("M59 14 Q60 39 59 71 M27 45 Q58 45 94 44", "#866e63", 2);
    wash("M16 10 Q23 15 33 17 C29 26 30 42 22 49 Q26 60 25 74 L13 76 Q16 46 16 10Z", "#aec2b5", "#758c83");
    line("M21 16 Q23 28 20 42 M17 51 q5 -2 8 -2 M19 54 l-2 16", "#7d998b", .9);
    wash("M15 75 Q58 74 106 75 L105 80 Q51 82 15 79Z", "#aa8067");
    // Framed botanical print and the hook under the shelf.
    wash("M127 19 l29 -5 4 36 -28 2Z", "#c39c7c");
    wash("M131 22 l22 -4 3 27 -22 3Z", "#f6eed7", null);
    line("M140 43 q0 -11 9 -19 M141 37 q-8 0 -6 -6 q5 0 6 6 M144 32 q6 -7 8 -4 q-1 5 -8 4", "#708676", 1.25);
    wash("M252 27 Q291 25 341 27 l-3 4 -86 1Z", "#bf9b7b");
    for (const [x, y, color] of [[258, 15, "#879aaa"], [265, 12, "#b87765"], [273, 16, "#d7b686"], [282, 11, "#91a28c"]]) {
      wash("M" + x + " 26 l-1 -" + (26-y) + " 5 -1 1 " + (27-y) + "Z",color);
    }
    line("M307 27 q0 -13 6 -16 m-4 9 q-10 -1 -9 -9 q8 0 9 9 m1 -4 q8 -11 13 -6 q-3 6 -13 6", "#658476", 1.5);
    wash("M303 20 q5 2 13 -1 l-2 8 -9 0Z", "#bd8975");
    if (lit) wash("M281 59 q13 2 24 0 l23 43 q-34 5 -66 0Z", "#f5e3ad", null);
    wash("M279 81 q11 -5 34 -3 l3 4 -38 4Z", "#b78c70");
    line("M282 85 l-3 23 m31 -25 l5 23", "#80685e", 2.5);
    oval(c, 292, 79, 10, 1.9, "#776f6e");
    line("M293 77 q2 -11 0 -22", "#847568", 2);
    wash("M278 59 q3 -15 11 -19 q7 -1 13 3 l6 16 q-15 5 -30 0Z", lit ? "#edbc68" : "#b4aeaf");
    line("M284 57 q2 -10 7 -14 m8 0 l4 12", lit ? "#b28954" : "#918e98", .7);
    wash("M34 100 q-7 -7 -3 -16 l16 0 q1 13 -5 16Z", "#c19b7b");
    line("M37 84 q0 -13 -10 -20 m10 18 q4 -14 12 -20", "#708578", 1.3);
    wash("M34 78 q-13 0 -14 -14 q9 0 14 14Z M39 74 q-1 -12 10 -15 q1 11 -10 15Z", "#8fa896", "#758d7c");
    wash("M94 130 C112 108 227 106 247 126 C259 144 108 151 94 130Z", "#b8cad0", "#889fa4");
    line("M102 131 C117 115 217 112 236 126 C244 136 147 144 112 135", "#f0e8d4", 1.4);
    for (let x=119;x<=220;x+=12) line("M"+x+" 140 l-1 2", "#8fa4a7", .8);
    oval(c, 169, 124, 22, 2, "#97a8aa");
  }

  function paperRoom(c, lit) {
    const cut = (d, color) => path(c, d, color);
    rect(c, "#c4d7cf", 0, 0, 384, 160);
    cut("M0 0 H102 L88 97 L0 103Z", "#aecabe");
    cut("M0 103 L211 98 384 106 384 160 0 160Z", "#dbba99");
    cut("M0 104 L191 100 384 107 384 111 194 104 0 109Z", "#aa8981");
    cut("M0 148 L154 139 209 141 0 153Z M240 121 L384 122 384 125 248 124Z", "#cfa98d");
    cut("M22 14 L105 8 108 77 24 84Z", "#758f87");
    cut("M18 10 L101 7 104 74 21 80Z", "#fff0d4");
    cut("M24 16 L96 12 98 68 27 73Z", "#84b5c1");
    cut("M26 61 L45 38 60 51 71 29 98 48 98 68 27 73Z", "#6c9d93");
    cut("M27 67 L49 53 62 62 82 44 98 54 98 68 27 73Z", "#4f827d");
    cut("M42 24 l8 -3 5 5 -2 7 -9 1 -4 -5Z", "#f8d47e");
    cut("M57 13 l3 0 3 57 -4 1Z M24 42 l73 -4 0 4 -73 4Z", "#f3dfbc");
    cut("M14 8 l21 1 -11 38 3 22 -11 3 3 -30Z", "#e3b69e");
    cut("M14 8 l8 4 -3 30 4 -8 6 -19 6 -6Z", "#c98f86");
    cut("M19 79 l89 -7 4 5 -92 8Z", "#a27767");
    cut("M128 14 l28 1 0 30 -29 2Z", "#9b8f88");
    cut("M124 12 l29 -1 0 31 -29 2Z", "#fcf0d6");
    cut("M130 34 l7 -12 7 4 4 10 -18 2Z", "#cc846e");
    cut("M136 25 l7 0 -2 -7 -4 2Z", "#779783");
    cut("M259 28 l79 -2 2 6 -82 3Z", "#82968a");
    cut("M256 26 l82 -3 -3 5 -80 4Z", "#f2d3ac");
    cut("M262 24 l-2 -15 6 -1 2 16Z M272 23 l-1 -11 6 0 1 12Z", "#778e9f");
    cut("M280 23 l4 -16 5 1 -3 15Z", "#bc817a");
    cut("M307 22 l-1 -7 14 -1 -3 9Z", "#c28871");
    cut("M311 15 l-7 -5 1 -6 7 6 2 -8 4 2 -3 11Z", "#5f8b79");
    if (lit) cut("M276 62 l29 -2 27 45 -81 -1Z", "#f3d78e");
    cut("M262 84 l49 -4 12 3 -3 5 -60 2Z", "#896d69");
    cut("M261 81 l52 -4 11 5 -65 3Z", "#dfae86");
    cut("M265 87 l3 0 -3 23 -3 1Z M313 86 l3 -1 4 20 -3 2Z", "#92776d");
    cut("M291 61 l3 0 0 18 6 1 0 2 -16 1 1 -3 6 -2Z", "#71676b");
    cut("M274 62 l9 -20 14 -4 11 21 -8 4 -19 2Z", lit ? "#edb55c" : "#aca1b2");
    cut("M283 42 l5 -2 -4 23 -10 -1Z", lit ? "#d29656" : "#928ba0");
    cut("M298 41 l10 18 -8 3Z", lit ? "#ffd87a" : "#c6b9bf");
    cut("M99 120 l93 -10 43 6 26 13 -18 13 -122 5 -32 -12Z", "#ab9393");
    cut("M97 117 l96 -10 43 8 19 12 -17 12 -118 4 -34 -12Z", "#a993b1");
    cut("M110 119 l82 -8 30 6 -29 -2 -78 9Z M125 138 l93 -5 17 -7 -6 8 -87 7Z", "#e9d8c9");
    cut("M149 125 l19 -3 25 2 -4 3 -35 1Z", "#928798");
    // A few fixed paper fibers preserve the quiet, printed texture at this scale.
    for (const [x,y] of [[13,98],[43,103],[72,84],[114,62],[134,70],[161,30],[178,45],[208,66],[222,22],[235,58],[270,9],[327,88],[350,44],[368,70],[70,140],[300,130]]) {
      path(c, "M" + x + " " + y + " l3 -.6", null, "#a8b9ab", .65);
    }
  }

  function drawGift(c, gift, style) {
    if (!gift) return;
    c.save();
    const pixel = style === "pixel";
    const paper = style === "paper";
    if (gift === "plant") {
      if (pixel) {
        rect(c, "#6c866c", 78, 59, 2, 12);
        rect(c, "#51867c", 72, 57, 7, 4);
        rect(c, "#75a577", 79, 54, 7, 5);
        rect(c, "#bc8c71", 73, 67, 12, 8);
        rect(c, "#e1ad86", 72, 66, 14, 3);
      } else {
        path(c,"M79 67 Q81 58 75 54 M80 62 Q84 55 88 54",null,"#4c7669",1.3);
        path(c,paper?"M78 60 l-9 -3 -2 -8 10 4Z M81 57 l4 -8 7 1 -3 7Z":"M79 60 Q68 61 68 50 Q78 48 79 60Z M81 58 Q80 50 91 49 Q92 56 81 58Z","#72977b",paper?null:"#55796a");
        path(c,"M72 66 L87 65 L85 74 L75 76Z","#c8876f",paper?null:"#765f64");
      }
    } else if (gift === "cushion") {
      if (pixel) {
        rect(c,"#8e7886",205,126,25,6); rect(c,"#d59a91",203,126,27,4);
        rect(c,"#f0b6a3",207,123,19,5); rect(c,"#936f7b",207,131,19,1);
      } else {
        path(c,paper?"M199 130 l3 -7 20 -5 12 5 -4 9 -25 2Z":"M201 129 Q197 123 205 122 Q215 116 222 121 Q230 117 232 124 Q235 131 224 132 Q211 136 201 129Z","#d8958b",paper?null:"#8e727d");
        path(c,"M204 128 Q216 132 227 126",null,"#efbb9d",1.4);
      }
    }
    c.restore();
  }

  function illustratedProp(c, kind, phase, mouth, paper) {
    const edge = paper ? null : "#755e58";
    const shape = (d, color) => path(c, d, color, edge, .9);
    if (kind === "reading") {
      shape("M120 110 Q128 108 135 112 Q142 108 149 110 L148 124 Q141 121 135 124 Q126 121 121 122Z", "#917ea2");
      shape("M122 109 Q129 108 135 111 Q142 107 148 109 L146 120 Q141 118 135 122 Q129 119 123 119Z", "#f8e7bf");
      path(c,"M135 112 l0 8 M125 113 l6 1 M139 114 l5 -1",null,"#a99685",.8);
    } else if (kind === "transit") {
      shape("M124 110 l23 -3 2 13 -23 3Z","#9abfc5");
      path(c,"M128 118 l4 -4 6 1 5 -4",null,"#5f8888",1.4);
      [[128,118],[132,114],[138,115],[143,111]].forEach(([x,y])=>oval(c,x,y,1.1,1.1,"#fff4d7"));
    } else if (kind === "hotpot") {
      oval(c,132,131,22,1.9,"#a39389");
      shape("M119 126 L145 126 L142 131 L122 132Z","#82716a");
      oval(c,132,129,3.5,1.1,"#efb15c");
      shape(paper?"M111 116 l5 9 12 4 12 -1 9 -6 3 -7Z":"M111 116 Q113 127 128 129 Q148 131 152 115Z","#c48a68");
      oval(c,132,115.5,20,4.6,"#744f4b"); oval(c,132,115.5,18,3.5,"#ecbb7c");
      path(c,"M115 116 Q122 110 134 113 Q129 116 133 118 Q121 119 115 116Z","#bc6351");
      path(c,"M137 115 l3 -2 3 1 -1 2Z","#71945d");
      oval(c,125,116,2.5,1,"#e99768");
      for(const [x,y] of [[121,107],[136,109]]) {
        const y0=y-(phase%4);
        path(c,"M"+x+" "+y0+" q4 -3 1 -6 q-2 -2 0 -4",null,"#fffae8",1.2);
      }
      if (phase < 4) {
        const end = mouth || {x:165,y:102};
        const reach = [0,.38,.72,1][phase];
        const tipX=131+(end.x-2-131)*reach, tipY=114+(end.y-114)*reach;
        path(c,"M"+(end.x+4)+" "+(end.y+9)+" L"+tipX+" "+tipY+" M"+(end.x+6)+" "+(end.y+8)+" L"+(tipX+1)+" "+(tipY-2),null,"#815d47",1.05);
        if (phase < 3) oval(c,tipX-1,tipY,2.6,1.6,"#c36d58");
      }
    }
  }

  function draw(ctx, kind, phase, mouth, style = "pixel") {
    ctx.save();
    if (style === "pixel") {
      if (kind === "hotpot") hotpot(ctx, phase, mouth);
      if (kind === "reading") reading(ctx, phase);
      if (kind === "transit") transit(ctx, phase);
    } else {
      illustratedProp(ctx, kind, phase, mouth, style === "paper");
    }
    ctx.restore();
  }

  window.MoreBitReactions = { identify, frame, draw, drawStudio, drawGift };
})();
