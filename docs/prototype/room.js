const mouthOffsets = {cat:[14,17], rabbit:[15,18], shiba:[11,19], otter:[15,18]};

function canvasContext(canvas, width, height, style) {
  const pixel = style === "pixel";
  const resolution = pixel ? 1 : Math.min(3, Math.max(2, window.devicePixelRatio || 1));
  const backingWidth = Math.round(width * resolution);
  const backingHeight = Math.round(height * resolution);
  if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
    canvas.width = backingWidth;
    canvas.height = backingHeight;
  }
  canvas.dataset.art = style;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.setTransform(backingWidth / width, 0, 0, backingHeight / height, 0, 0);
    ctx.imageSmoothingEnabled = !pixel;
  }
  return ctx;
}

function drawPet(ctx, id, x, y, scale, pose, style, t) {
  if (style === "pixel") MoreBitPets.draw(ctx, id, x, y, scale, pose, t);
  else MoreBitPortraits.draw(ctx, id, x, y, scale, pose, style, t);
}

function paintPixelRoom(ctx, lit) {
  function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function polygon(points, color) {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (const point of points.slice(1)) ctx.lineTo(point[0], point[1]);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
  function sprite(x, y, scale, rows, colors) {
    rows.forEach((row, dy) => Array.from(row).forEach((key, dx) => {
      if (colors[key]) rect(x + dx * scale, y + dy * scale, scale, scale, colors[key]);
    }));
  }

  // The window is the light source; straight parallel bands keep the room legible at phone size.
  rect(0, 0, 384, 111, "#e0e0eb");
  rect(0, 0, 7, 111, "#cecfde");
  rect(0, 0, 384, 6, "#cdccdb");
  rect(0, 104, 384, 6, "#a99fae");
  rect(0, 110, 384, 50, "#bda4a4");
  for (const [y, start] of [[119, 21], [133, 66], [150, 4]]) {
    rect(0, y, 384, 2, "#a48d96");
    for (let x = start; x < 384; x += 93) rect(x, y + 2, 2, 10, "#ab9096");
  }
  polygon([[38,92],[91,92],[130,117],[76,117]],"#d1b8ac");
  rect(17, 14, 79, 70, "#aaa5b8");
  rect(20, 12, 73, 68, "#f6e8cc");
  rect(24, 16, 65, 57, "#afd4dc");
  rect(26, 19, 61, 8, "#b9dfdf");
  rect(31, 27, 15, 3, "#e8efdc");
  rect(36, 24, 7, 4, "#e8efdc");
  rect(70, 22, 9, 9, "#f5dda0");
  polygon([[24,55],[39,43],[50,50],[65,37],[88,48],[88,73],[24,73]],"#86b6ac");
  polygon([[24,66],[45,52],[60,61],[77,46],[89,50],[89,73],[24,73]],"#659d99");
  rect(54, 15, 4, 60, "#f3dfbb");
  rect(24, 47, 64, 3, "#edd6b2");
  rect(15, 77, 83, 5, "#a77565");
  rect(16, 76, 81, 2, "#e5b794");
  rect(11, 11, 88, 3, "#806d82");
  polygon([[13,13],[26,13],[23,41],[18,48],[20,78],[12,78]],"#baa9c1");
  rect(14, 44, 8, 3, "#907f9c");
  polygon([[85,13],[97,13],[98,78],[89,78],[91,48],[87,41]],"#b6a3be");
  rect(89, 44, 8, 3, "#907f9c");

  // Books and a framed sprout bring the roof-height wall into the scene.
  rect(121, 19, 43, 30, "#b5afbd");
  rect(119, 17, 43, 29, "#916b63");
  rect(122, 20, 37, 23, "#f3e4cc");
  polygon([[128,38],[137,28],[143,34],[149,27],[155,38]],"#81a89d");
  rect(149, 24, 4, 4, "#f3ba71");
  rect(248, 24, 86, 4, "#9c756b");
  rect(250, 23, 82, 2, "#deb49c");
  rect(255, 13, 5, 10, "#7e859d");
  rect(260, 8, 5, 15, "#92758e");
  rect(266, 11, 4, 12, "#679895");
  rect(274, 10, 5, 13, "#c29377");
  rect(284, 14, 6, 9, "#8f839d");
  rect(306, 13, 12, 10, "#bb8c79");
  rect(309, 6, 5, 8, "#568577");
  rect(313, 4, 5, 6, "#6c9a81");
  rect(304, 8, 6, 5, "#86ab85");
  rect(195, 38, 20, 22, "#b3a8b4");
  rect(193, 36, 20, 22, "#f5e5d0");
  rect(193, 36, 20, 6, "#b68170");
  for (const x of [197, 202, 207]) {
    rect(x, 46, 2, 2, "#9d8489");
    rect(x, 51, 2, 2, "#9d8489");
  }

  // Built-in cabinet, rug and floor lamp share a low horizon with the companion.
  rect(0, 113, 70, 3, "#a79295");
  rect(9, 87, 52, 25, "#9a7c78");
  rect(7, 85, 56, 4, "#d8b299");
  rect(12, 91, 21, 16, "#c39881");
  rect(36, 91, 21, 16, "#c39881");
  rect(28, 95, 3, 2, "#7f6969");
  rect(38, 95, 3, 2, "#7f6969");
  rect(14, 111, 4, 5, "#795e66");
  rect(54, 111, 4, 5, "#795e66");
  rect(14, 83, 16, 2, "#aaa1aa");
  rect(16, 78, 12, 5, "#b97a69");
  rect(19, 73, 5, 6, "#638a73");
  rect(15, 71, 5, 6, "#83a382");
  rect(23, 70, 5, 6, "#739577");
  polygon([[119,119],[223,119],[243,140],[101,140]],"#aa8e99");
  polygon([[120,117],[222,117],[241,137],[102,137]],"#8a9caf");
  polygon([[123,120],[218,120],[231,133],[112,133]],"#b9bcc8");
  polygon([[125,122],[215,122],[224,131],[117,131]],"#a1aaba");
  for (let x = 110; x < 239; x += 7) rect(x, 137, 3, 3, "#cabcc3");

  if (lit) {
    polygon([[261,64],[288,64],[323,103],[226,103]],"#e9dfce");
    polygon([[266,65],[284,65],[303,96],[244,96]],"#efe2ba");
  }
  rect(244, 102, 70, 3, "#a9939d");
  rect(247, 81, 64, 6, "#926f6e");
  rect(244, 79, 70, 4, "#d2a387");
  rect(249, 87, 4, 21, "#916f70");
  rect(305, 87, 4, 21, "#916f70");
  rect(264, 76, 18, 3, "#6d677b");
  rect(272, 64, 3, 13, "#7d7184");
  rect(266, 62, 15, 3, lit ? "#ffe1a0" : "#8b8093");
  polygon([[269,50],[278,50],[285,63],[262,63]],lit ? "#f6ba64" : "#ae9eae");
  rect(270, 51, 5, 3, lit ? "#ffde89" : "#c8b9bc");
  rect(292, 73, 10, 6, "#74879b");
  rect(301, 74, 3, 3, "#74879b");
  rect(293, 72, 8, 2, "#e2d9d4");
  rect(336, 111, 28, 3, "#a49097");
  polygon([[339,89],[360,89],[356,111],[343,111]],"#b47d73");
  rect(337, 87, 25, 5, "#d49a81");
  rect(348, 63, 3, 25, "#678273");
  for (const [x, y, w, h, color] of [[334,62,13,6,"#8bab86"],[338,66,10,8,"#76a087"],[351,69,11,6,"#6f9a82"],[359,62,8,8,"#87a98a"],[348,54,6,12,"#5c8b77"],[341,54,8,7,"#89aa89"],[354,56,6,7,"#7b9c83"]]) rect(x,y,w,h,color);

  rect(150, 124, 35, 4, "#8a91a0");
  if (lit) {
    sprite(197, 74, 2, ["..a..","..a..","aa.aa","..a..","..a.."], {a:"#b78239"});
    rect(204, 83, 3, 3, "#f5c576");
  }
}

function paintRoom(canvas, lit, petId, reaction, frame, style, gift, t) {
  const ctx = canvasContext(canvas, 384, 160, style);
  if (!ctx) return;
  if (style === "pixel") paintPixelRoom(ctx, lit);
  else MoreBitReactions.drawStudio(ctx, style, lit, gift);
  drawPet(ctx, petId, 130, 62, 2, frame.pose, style, t);
  if (reaction) {
    const [mx, my] = mouthOffsets[petId];
    MoreBitReactions.draw(ctx, reaction, frame.phase, {x:130 + mx * 2, y:62 + my * 2}, style);
  }
  if (gift) MoreBitReactions.drawGift(ctx, gift, style);
}
