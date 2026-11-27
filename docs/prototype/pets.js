(() => {
  "use strict";

  const animals = [
    { id: "cat", name: "栗子", species: "橘猫" },
    { id: "rabbit", name: "糯米", species: "垂耳兔" },
    { id: "shiba", name: "团团", species: "柴犬" },
    { id: "otter", name: "阿石", species: "水獭" },
  ];

  // Each dot leaves the scene behind the sprite visible. Outlining each piece
  // before the next is painted keeps the ears, little paws and props legible.
  function brushes(ctx, palette) {
    function sprite(x, y, rows, outline = true) {
      if (outline) {
        ctx.fillStyle = palette.i;
        rows.forEach((row, j) => {
          for (let k = 0; k < row.length; k++) {
            if (row[k] === ".") continue;
            ctx.fillRect(x + k - 1, y + j, 3, 1);
            ctx.fillRect(x + k, y + j - 1, 1, 3);
          }
        });
      }
      rows.forEach((row, j) => {
        for (let k = 0; k < row.length;) {
          const color = row[k];
          let end = k + 1;
          while (end < row.length && row[end] === color) end++;
          if (color !== ".") {
            ctx.fillStyle = palette[color];
            ctx.fillRect(x + k, y + j, end - k, 1);
          }
          k = end;
        }
      });
    }
    const marks = (x, y, rows) => sprite(x, y, rows, false);
    return { sprite, marks };
  }

  const faces = {
    eye: ["ii", "wi", "ii"],
    smile: [".ii.", "i..i"],
    munch: ["iii", "ipi", ".p."],
  };

  function cat(ctx, pose, motion) {
    const { sprite, marks } = brushes(ctx, {
      i: "#50374a", a: "#ef9b54", h: "#ffc480", s: "#a75435", t: "#cb7544",
      c: "#ffe6b7", w: "#fff7dd", p: "#f49b94", n: "#90535b",
      y: "#b392d0", v: "#795b9b", l: "#e0c7ed",
    });
    const happy = pose === "happy";
    const eating = pose === "eat";
    if (happy) {
      sprite(28, 5, [".sssaa..", "saaahha.", "saa.shaa", "sa...saa", ".....taa", ".....tsa", "....ahsa", "....ahsa", "...aaha.", "..asha..", ".asha...", "aaat...."]);
    } else {
      sprite(24 + motion.sway, 14 - motion.sway, ["........assaa", ".......asaaha", ".......sa..ha", "..........sha", ".........asha", ".......aashaa", "...ttaaashaa.", ".taasaahhaa..", "tasaaahhaa...", ".ttttaaa....."]);
    }
    sprite(12, 15, ["....hhhaaa..........", "..ahhhhhaaaaa.......", ".chhhhaaaaaaasa.....", ".cchhhaaaaassaaa....", "ccchhaaaassaaaaaa...", "ccchhaaaaaaaastaaa..", "ccchhaaaaaassttaaa..", "cccchhaaaaattthhhaa.", ".ccchhaaattthhhhaa..", "..ccttattthhhaaatt..", ".cccttaaaahhaaatt...", ".wwct.aahhccctt.....", ".cct...ccccct......."]);
    const headY = happy ? 3 : 4;
    sprite(5, headY, [
      "...a............aa...", "..aha..........ahaa..", "..ahpa........ahppa..",
      ".ahpppahhhhhahhpppa..", ".ahppaahhsahhsaaapa..", ".ahaahhhasahhsahaaa..",
      ".ahhhhhhsahahsahhaaa.", ".hhhhhhhaahaahaahaaa.", "ahhhhhhhhhhhhhhhhaaa.",
      "ahhchhhhhhhhhhhhhaaaa", "hhcccchhhhhhhhccchhaa", ".hccccchhcccccccccha.",
      ".cccccccccccccccccha.", "..ccccccccccccccchh..", "....cccccccccccch....",
      "......cccccchh.......",
    ]);
    if (happy || motion.blink) {
      marks(9, headY + 9, faces.smile);
      marks(18, headY + 9, faces.smile);
    } else if (eating) {
      marks(9, headY + 9, ["iii", ".ii"]);
      marks(18, headY + 9, ["iii", "ii."]);
    } else {
      marks(10, headY + 8, faces.eye);
      marks(18, headY + 8, faces.eye);
    }
    marks(14, headY + 10, ["nn", ".i"]);
    if (eating) marks(13, headY + 12, faces.munch);
    else marks(13, headY + 12, ["i.i"]);
    marks(6, headY + 11, ["pp", "s..s"]);
    marks(20, headY + 11, [".pp", "s..s"]);
    if (happy) {
      sprite(3, 12, [".ccc", "cwwc", "cppc", ".aat", "..aat", "...aa"]);
    } else if (eating) {
      sprite(6, 17, [".cwcc", "cwwcca", ".cctaa", "...ttaa", "....taa"]);
    } else if (motion.play || motion.groom) {
      sprite(motion.play ? 5 : 8, motion.play ? 22 : 16, [".ccc", "cwwc", ".cct", "..ata", "...tt"]);
    }
    // The yarn crosses in two directions and has a loose end on the floor.
    marks(3, 27, ["....vvv...v", "...v...vvv."]);
    sprite(happy || motion.play ? 2 : 4, happy ? 23 : 24, [".vyy.", "ylvyy", "ylyvl", "vylvy", ".vyy."]);
  }

  function rabbit(ctx, pose, motion) {
    const { sprite, marks } = brushes(ctx, {
      i: "#50485e", w: "#fffdf1", f: "#f7eedf", c: "#e7dbda", d: "#c7b8c4",
      p: "#df9ba8", n: "#9a6678", a: "#ea874b", h: "#ffc16a", s: "#ba583b",
      g: "#4a8056", l: "#83b379",
    });
    const happy = pose === "happy";
    const eating = pose === "eat";
    const lift = happy ? -2 : motion.groom ? 1 : 0;
    sprite(26, 20 + lift, [".ww.", "wffw", "wffc", ".cc."]);
    sprite(13, 16 + lift, [".....ffff.....", "...wwwfffff...", "..wwwwwwffff..", ".fwwwwwwwffff.", ".ffwwwwwwffffc", "fffwwwwwfffcfc", "cfffwwwfffccfc", "cffffwwffccffc", ".cfffffffccfc.", "..ccffffcccf..", "...cccccccf..."]);
    if (happy) {
      sprite(9, 24, [".wwwwff", "wwwwffc", ".cffcc."]);
      sprite(23, 23, ["..ffcc", ".wwwffc", "wwwffcc", ".ccc..."]);
    } else {
      sprite(11, 26, [".wwwffc", "wwwffff", "ccffcc."]);
      sprite(22, 26, [".wwffc", "wwwffc", "cffcc."]);
    }
    if (happy || motion.play) {
      sprite(21, 3, ["ffcc........", "wfffcc......", ".wfppfc.....", "..ffppffc...", "....fpppffcc", "......ffpffc", "........ccc."]);
    } else {
      sprite(22, 5, ["fcc.....", "fffcc...", ".fppfc..", "..fppfc.", "..fpppfc", "...fppfc", "...fppfc", "...fppfc", "....fppc", "....ffcc", ".....cc."]);
    }
    sprite(6, 6 + lift, [
      ".......wwwwww.......", "....wwwwwwwwfff.....", "..wwwwwwwwwwwfff....",
      ".wwwwwwwwwwwwwfff...", ".wwwwwwwwwwwwwwfff..", ".wwwwwwwwwwwwwwfffc.",
      "wwwwwwwwwwwwwwwfffc.", "wwwfffwwwwwwwwwffffc", "wwffffffwwwwwwwfffc.",
      "wffffffffffwwwwfffc.", ".fffffffffffffffcc..", "..fffffffffffffcc...",
      "....cffffffffcc.....", ".......cccccc.......",
    ]);
    if (happy || motion.play) {
      sprite(2, 7, ["....www", "..wwppf", ".wwppff", "wwppff.", "wpff...", "ffc...."]);
    } else {
      sprite(3, 8, ["...wwwf", "..wwppf", ".wwpppf", ".wpppff", "wwppff.", "wwppff.", "wfppfc.", "wfppfc.", ".fffc..", "..cc..."]);
    }
    const eyeY = 12 + lift;
    if (happy || motion.blink) {
      marks(11, eyeY, faces.smile);
      marks(18, eyeY, faces.smile);
    } else {
      marks(12, eyeY, faces.eye);
      marks(19, eyeY, faces.eye);
    }
    marks(15, 15 + lift, ["nn", ".n"]);
    marks(8, 15 + lift, ["pp"]);
    marks(21, 15 + lift, ["pp"]);
    if (eating) {
      marks(14, 17, ["iiii", "ipiw", ".pp."]);
      sprite(8, 18, [".wwff", "wwfffc", ".ffccc", "...fcc"]);
    } else {
      marks(15, 17 + lift, [".ii", ".ww"]);
    }
    const carrotX = happy ? 5 : eating ? 18 : motion.groom ? 7 : 9;
    const carrotY = happy ? 16 : eating ? 22 : motion.groom ? 18 : 20;
    marks(carrotX + 5, carrotY, ["..l.l", ".lglg", "..gg."]);
    sprite(carrotX, carrotY + 3, ["....hha", "...hhaa", "..hhssa", ".haaas.", "assa...", "sa....."]);
    if (!eating) sprite(happy ? 12 : 16, happy ? 19 : 21, [".wff", "wffc", ".cc."]);
  }

  function shiba(ctx, pose, motion) {
    const { sprite, marks } = brushes(ctx, {
      i: "#463747", a: "#d88749", h: "#f1ae65", s: "#ad603b", t: "#b57045",
      c: "#f5dbad", w: "#fff0ce", p: "#e59591", n: "#725058",
      g: "#338477", l: "#87c7a1", d: "#277267",
    });
    const happy = pose === "happy";
    const eating = pose === "eat";
    const hindY = happy || motion.groom ? -2 : 0;
    sprite(26 + motion.sway, 6 + hindY - motion.sway, ["....hhhhh..", "..hhhhhhhh.", ".hhhaaaahhh", "hhahhwwaahh", "hhahwwcwaha", "hhahwwccaha", "hhahaacchaa", ".hhaaaahhaa", "..hhaahhaa.", "...haahaa..", "...haaa...."]);
    sprite(14, 16 + hindY, ["...hhhhhhhhaaaa...", ".ahhhhhhhhhhaaaa..", "ahhhhhhhhhhhhhaaa.", "chhhhhhhhhhhhhhaaa", "cchhhhhaaaaaahhaaa", "ccchhhaaaatttshaaa", ".ccchaaattccctthaa", "..cchhattcccc.ttaa", "...cwattccc...taaa", "..cwwattcc....tcca", "..cccttc......ccct"]);
    if (happy || motion.groom) {
      sprite(5, 22, [".........ahha", "........ahha.", "......ahhaa..", "...aahhcc....", "..cchhcca....", "wwwwwcca.....", "cccccc......."]);
    } else {
      sprite(12, 23, [".aahc", ".aahc", ".cchc", "wwwcc", "cccc."]);
    }
    const shiftX = eating ? -1 : 0;
    const shiftY = happy || eating ? 1 : 0;
    sprite(4 + shiftX, 4 + shiftY, [
      ".....a...........aa...", "....aha.........aha...", "...ahpha.......ahpha..",
      "...ahppha....aahpphaa.", "..ahppphaahhhahpppha..", "..ahaaahhhhhhaahhaaa..",
      "..ahhhhhhhhhhhhhaaaa..", ".ahhhhhhhhhhhhhhaaaa..", ".ahwwhhhhhhhwwhhhaaaa.",
      ".ahcchhhhhhhcchhhaaaa.", ".ahhhhhhhhhhhhhhhhaaa.", ".ccwwcchhhcccwwwhhaaa.",
      "ccwwwwwcccwwwwwwwcca..", "cwwwwwwwwwwwwwwwwcc...", ".ccwwwwwwwwwwwcccc....",
      "...cccccccccccc.......",
    ]);
    if (happy || motion.blink) {
      marks(8, 14 + shiftY, faces.smile);
      marks(17, 14 + shiftY, faces.smile);
    } else {
      marks(9 + shiftX, 13 + shiftY, faces.eye);
      marks(18 + shiftX, 13 + shiftY, faces.eye);
    }
    marks(7 + shiftX, 16 + shiftY, ["iii", ".ii"]);
    if (eating || happy) marks(10 + shiftX, 17 + shiftY, ["iiii", ".ipp", "..p."]);
    else marks(10, 17, ["ii..i", "..ii."]);
    sprite(13, 19 + shiftY, ["llggggggggggg", ".ggllggggggd.", "..gglllggdd..", "...gggggdd...", "....ggggd....", ".....ggd....."]);
    marks(17, 21 + shiftY, [".ll", ".ll"]);
    if (happy) sprite(24, 18, ["..gdg", ".gllg", "gggd."]);
    if (eating) sprite(4, 19, [".wwwc", "cwwcca", ".ccaaa", "...aaa", "....tt"]);
  }

  function otter(ctx, pose, motion) {
    const { sprite, marks } = brushes(ctx, {
      i: "#423348", a: "#976746", h: "#b18055", s: "#784f45", t: "#654548",
      c: "#e7bd88", w: "#f7dbac", p: "#dc9290", n: "#634754",
      r: "#7695a2", b: "#526e82", l: "#b9d4ce",
    });
    const happy = pose === "happy";
    const eating = pose === "eat";
    sprite(21, 20, ["..aaaaa.........", ".ahhhaaa........", ".ahhhhaaa.......", "..ahhhhaaaa.....", "...ahhhhaaaass..", "....aahhhhaaaass", "......aahhhhaaas", "........aaatt...", "..........t....."]);
    sprite(11, 15, ["....ahhhhaa....", "..ahhhcccchaa..", ".ahhccwwccchaa.", ".ahccwwwwccchaa", "ahhccwwwwwcchaa", "ahhccwwwwwcchaa", "ahhccwwwwwcchaa", "aahcccwwwcchhaa", "tahhccccccchhaa", ".tahhccccchhhaa", "..taahhccchhaa.", "...ttaaaahhaa..", "....tttsssss..."]);
    sprite(9, 27, ["..haaa", ".hhhaa", "aaaass"]);
    sprite(20, 27, [".aaha", "ahhhha", "aassas"]);
    // The ears sit partly outside a broad flat head, like round little shells.
    sprite(7, 7, [".hh.", "haah", "hssa", ".aa."]);
    sprite(23, 6, [".hh.", "haah", "hssa", ".aa."]);
    sprite(6, 7, [
      ".....hhhhhhaa.......", "...hhhhhhhhhaaa.....", "..hhhhhhaahhhhhaa...",
      ".ahhhhhhhhhhhhhaaa..", ".ahhhhhhhhhhhhhhaaa.", ".ahhhhhhahhhhhhhhaa.",
      ".ahhccchhhhcccchhaa.", "ahccwwwccccwwwwcchaa", "hccwwwwwwccwwwwwccha",
      ".ccwwwwwwwwwwwwwcca.", "..ccccwwwcccccccca..", "...hcccccccccccch...",
      ".....ahhhcccchh.....",
    ]);
    if (happy || motion.blink) {
      marks(10, 12, faces.smile);
      marks(19, 12, faces.smile);
    } else {
      marks(11, 11, faces.eye);
      marks(19, 11, faces.eye);
    }
    marks(13, 14, [".iii", "iiii", ".ii."]);
    marks(7, 15, ["n.n", ".n."]);
    marks(20, 15, ["n.n", ".n."]);
    if (eating) marks(14, 17, faces.munch);
    else marks(13, 17, ["i..i", ".ii."]);
    const rockX = happy ? 3 : eating ? 19 : motion.groom ? 11 : 12;
    const rockY = happy ? 5 : eating ? 23 : motion.play ? 18 : 20;
    sprite(rockX, rockY, motion.play ? [".rrb.", "lrrbb", "lrrbb", ".rbb."] : ["..lrr.", ".lrrrb", "rrrbbb", ".bbbb."]);
    if (happy) {
      sprite(5, 12, [".hha", "hhha", ".aaha", "..aha", "...aa", "....aa"]);
      sprite(21, 17, ["...hh", "..hha", ".hhaa", "ahaa.", "aaa.."]);
    } else if (eating) {
      sprite(8, 17, [".hhaa", "hhcca", ".haaa", "..aaa", "...aa"]);
      sprite(19, 22, [".hha", "ahha", ".aaa"]);
    } else {
      sprite(9 + Number(motion.groom), 20 - Number(motion.play), ["hhaa", "hhcaa", ".ahha", "..aaa"]);
      sprite(18 - Number(motion.groom), 20 - Number(motion.play), [".aaha", "ahhha", "ahha.", "aaa.."]);
    }
  }

  const painters = { cat, rabbit, shiba, otter };
  function draw(ctx, id, x, y, scale = 1, pose = "idle", t = 0) {
    if (!Object.hasOwn(painters, id) || !Number.isFinite(scale) || scale <= 0) return;
    const time = pose === "idle" ? t % 8200 : 0;
    const play = time > 1550 && time < 2850 && time % 600 < 410;
    const groom = time > 4650 && time < 6250 && time % 750 < 510;
    const motion = { play, groom, blink: time % 3900 > 3520 && time % 3900 < 3760,
      sway: play ? Math.round(Math.sin(time / 145)) : 0 };
    ctx.save();
    const breath = time > 0 && time % 3100 > 2160 && time % 3100 < 2770 ? 1 : 0;
    ctx.translate(x, y - breath * scale);
    ctx.scale(scale, scale);
    painters[id](ctx, pose, motion);
    ctx.restore();
  }
  window.MoreBitPets = { animals, draw };
})();
