var FX = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // repo/apps/yx/fx/draw/draw.ts
  var draw_exports = {};
  __export(draw_exports, {
    draw: () => draw
  });

  // repo/apps/yx/fx/draw/kinetic.ts
  var orange = "#ff914f";
  var violet = "#ae9aff";
  var gold = "#ffd350";
  var cream = "#fff9e8";
  var ink = "#10111a";
  var tau = Math.PI * 2;
  var limit = (v) => Math.max(0, Math.min(1, v));
  function ease(t, start, end) {
    const u = limit((t - start) / (end - start));
    return u * u * (3 - 2 * u);
  }
  function ring(c, radius, width, color) {
    c.beginPath();
    c.arc(0, 0, radius, 0, tau);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  function path(c, ...xy) {
    c.beginPath();
    c.moveTo(xy[0], xy[1]);
    for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
  }
  function word(c, text3, size, maxWidth, color) {
    c.save();
    c.font = "900 " + size + 'px "Arial Black", "PingFang SC", Arial, sans-serif';
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    const m = c.measureText(text3);
    const scale = Math.min(1, maxWidth / Math.max(1, m.width));
    c.scale(scale, scale);
    const baseline = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    c.lineJoin = "round";
    c.strokeStyle = c.fillStyle = color;
    c.lineWidth = size * (/[\u3400-\u9fff]/.test(text3) ? 0.014 : 0.023);
    c.strokeText(text3, 0, baseline);
    c.fillText(text3, 0, baseline);
    c.restore();
  }
  function swipe(c, t) {
    const front = (t - 17 / 28) * 3620;
    for (const x of [front - 382, front + 52]) {
      for (const [i, color] of [gold, orange, violet].entries()) {
        const left = x + i * 110;
        path(c, left + 98, -271, left + 209, -271, left + 13, 271, left - 98, 271);
        c.fillStyle = color;
        c.fill();
      }
    }
    const center = -438 + 219 * t + 1160 * t * t - 405 * t ** 3;
    c.lineWidth = 19;
    c.strokeStyle = cream;
    c.shadowColor = "rgba(12,11,26,.22)";
    c.shadowBlur = 6;
    c.shadowOffsetY = 3;
    for (const x of [center - 120, center, center + 120]) {
      path(c, x - 29, -73, x + 32, 0, x - 29, 73);
      c.stroke();
    }
  }
  function tunnel(c, t) {
    const push = ease(t, 0.14, 21 / 24);
    const zoom = 1 + 3.12 * push;
    for (let i = 8; i >= 0; i--) {
      const w = 770 * Math.pow(0.736, i) * zoom;
      if (w > 1210) continue;
      const h = w * 0.581;
      const near = Math.min(ease(w, 38, 280), 1 - ease(w, 840, 1210));
      c.globalAlpha = near * (i === 1 || i === 2 ? 0.99 : 0.28 + 0.43 * ease(w, 130, 800));
      c.strokeStyle = i === 2 ? cream : i % 3 === 1 ? violet : "#908db9";
      c.lineWidth = 1.5 + w * 5e-3;
      c.beginPath();
      c.roundRect(-w / 2, -h / 2, w, h, w * 0.064);
      c.stroke();
    }
    c.globalAlpha = 1;
    ring(c, 16 * zoom, 6.5, gold);
  }
  function pop(c, t, label) {
    const burst = ease(t, 0.19, 0.43);
    const shrink = ease(t, 0, 0.37);
    if (shrink < 1) ring(c, 73 - 69 * shrink, 5, orange);
    if (burst === 0) return;
    const x = 257 + 48 * burst + 39 * ease(t, 0.43, 1);
    const ray = 56 * Math.min(1, burst * 6);
    c.strokeStyle = cream;
    c.lineWidth = 6;
    for (const side of [-1, 1]) {
      for (const dy of [-1, 0, 1]) {
        path(c, side * x, 70 * dy, side * (x + ray), (70 + ray) * dy);
        c.stroke();
      }
    }
    const scale = 1.13 * burst - 0.16 * ease(t, 0.43, 0.61) + 0.03 * ease(t, 0.61, 0.78);
    c.scale(scale, scale);
    word(c, label || "POP!", 190, 493, orange);
  }
  function bass(c, t, label) {
    const beat = 20 / 36;
    const after = Math.max(0, t - beat);
    const pulse = Math.cos(after * tau * 4) * Math.exp(-after * 7);
    const strength = t < beat ? -0.5 * ease(t, 0.28, 0.46) + 1.5 * ease(t, 0.46, beat) : pulse;
    for (let i = 0; i < 6; i++) {
      const wave2 = Math.exp(-Math.pow((after - i * 0.054) / 0.064, 2)) * ease(t, 0.49, beat);
      c.globalAlpha = 0.35 - 0.035 * i + wave2 * 0.57;
      ring(c, 187 + 31 * i + 13 * wave2 + 3 * Math.cos(t * tau * 2 - i), 2 + 2.5 * wave2, gold);
    }
    c.globalAlpha = 1;
    const diaphragm = c.createRadialGradient(0, 0, 85, 0, 0, 162);
    diaphragm.addColorStop(0, "#080911");
    diaphragm.addColorStop(0.65, "#333344");
    diaphragm.addColorStop(1, "#101019");
    c.fillStyle = diaphragm;
    c.beginPath();
    c.arc(0, 0, 162, 0, tau);
    c.fill();
    ring(c, 159, 11, "#55566a");
    ring(c, 132 + 8 * strength, 12, "#434453");
    ring(c, 111 + 6 * strength, 4, "#161721");
    const scale = 1 + 0.13 * strength + 0.018 * Math.sin(t * tau * 3);
    c.scale(scale, scale);
    ring(c, 90, 3.6, gold);
    word(c, label || "BASS", 46, 139, gold);
  }
  function collision(c, t) {
    const hit = 14 / 25;
    const approach = limit(t / hit);
    const rebound = limit((t - hit) / (1 - hit));
    const squeeze = ease(t, hit - 0.045, hit) - ease(t, hit, hit + 0.085);
    const size = 96 - squeeze * 7;
    const offset = size + 270 * (1 - 0.57 * approach - 0.43 * approach ** 2) + 96 * (1 - (1 - rebound) ** 2);
    const lift = 12 * Math.sin(rebound * Math.PI);
    for (const side of [-1, 1]) {
      c.save();
      c.translate(side * offset, 0);
      c.beginPath();
      c.ellipse(0, 113, 98 - lift, 14, 0, 0, tau);
      c.fillStyle = "rgba(0,0,0,.48)";
      c.fill();
      c.translate(0, -lift - 5 * squeeze);
      c.scale(size / 96, 1 + squeeze * 0.05);
      path(c, -96, -60, 0, -104, 96, -60, 0, -15);
      c.fillStyle = side < 0 ? "#d8cbff" : "#ffcc96";
      c.fill();
      path(c, -96, -61, 0, -16, 0, 104, -96, 59);
      c.fillStyle = side < 0 ? violet : orange;
      c.fill();
      path(c, -1, -16, 96, -61, 96, 59, -1, 104);
      c.fillStyle = side < 0 ? "#6950a9" : "#ad4b20";
      c.fill();
      c.restore();
    }
    if (t < hit) return;
    const radius = 13 + 167 * rebound;
    c.lineWidth = 3.3;
    c.globalAlpha = 1 - ease(rebound, 0.72, 1);
    for (let i = 0; i < 16; i++) {
      c.rotate(tau / 16);
      path(c, radius, 0, radius + (i % 2 ? 44 : 26), 0);
      c.strokeStyle = i % 2 ? "#d9caff" : violet;
      c.stroke();
    }
  }
  function click(c, t, label) {
    const hit = 13 / 24;
    const hover = ease(t, 0.07, hit);
    const down = ease(t, 0.4, hit) - ease(t, hit, 0.77);
    const y = -23 + 32 * down;
    const [before, after] = label.split("|");
    c.fillStyle = "#a2431d";
    c.beginPath();
    c.roundRect(-192, -68, 384, 149, 49);
    c.fill();
    c.fillStyle = t < hit ? orange : gold;
    c.beginPath();
    c.roundRect(-192, y - 56, 384, 112, 49);
    c.fill();
    c.save();
    c.translate(0, y);
    word(c, t < hit ? before.trim() || "CLICK" : after?.trim() || "DONE", 58, 259, ink);
    c.restore();
    c.translate(295 - 218 * hover, 127 - 107 * hover + 10 * down);
    if (t >= hit) {
      c.globalAlpha = 1 - ease(t, 0.86, 1);
      ring(c, 9 + 142 * (t - hit) / (1 - hit), 3, cream);
      c.globalAlpha = 1;
    }
    path(c, 0, 0, 89, 48, 54, 53, 82, 96, 60, 109, 32, 66, 12, 92);
    c.closePath();
    c.lineJoin = "round";
    c.strokeStyle = ink;
    c.lineWidth = 4;
    c.fillStyle = cream;
    c.fill();
    c.stroke();
  }
  function kinetic(c, id, t, label) {
    c.save();
    c.translate(480, 270);
    t = limit(t);
    switch (id) {
      case "01":
        swipe(c, t);
        break;
      case "02":
        tunnel(c, t);
        break;
      case "03":
        pop(c, t, label);
        break;
      case "04":
        bass(c, t, label);
        break;
      case "05":
        collision(c, t);
        break;
      case "06":
        click(c, t, label);
        break;
    }
    c.restore();
  }

  // repo/apps/yx/fx/draw/foley.ts
  var { PI, sin, cos } = Math;
  var paper = "#fff9e8";
  var violet2 = "#ae9aff";
  var orange2 = "#ff914f";
  var yellow = "#ffd350";
  var ink2 = "#40346c";
  var font = '900 112px "Arial Black", "PingFang SC", sans-serif';
  function ramp(t, a, b) {
    const f = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return f * f * (3 - 2 * f);
  }
  function box(c, x, y, w, h, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fill();
  }
  function page(c, left, label, writing) {
    const x = left ? 165 : 481;
    const tint = c.createLinearGradient(480, 0, left ? 164 : 796, 0);
    tint.addColorStop(0, "#ded2b9");
    tint.addColorStop(0.07, "#f6efd9");
    tint.addColorStop(1, paper);
    box(c, x, 96, 314, 328, 8, tint);
    c.fillStyle = "#dcd3bc";
    for (let i = 0; i < 8; i++) c.fillRect(x + 24, 135 + 36 * i, 266, 1.6);
    if (left) {
      c.font = font;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = writing ? ink2 : "#15141a";
      c.fillText(label || (writing ? "SFX" : "Aa"), 322, 268, 255);
    }
  }
  function turn(c, t) {
    const angle = PI * ramp(t, 0.51, 1);
    const lift = sin(angle);
    const edge2 = 314 * cos(angle) - 12 * lift;
    const x = (u) => 480 + edge2 * u * (1 + 0.18 * lift * (1 - u));
    const y = (u, v) => 96 + v + lift * u * (-66 + 0.097 * v) - 35 * lift * u * (1 - u);
    const line = (v, back = false, margin = 0) => {
      for (let j = 0; j <= 24; j++) {
        const u = margin + (1 - 2 * margin) * (back ? 1 - j / 24 : j / 24);
        c.lineTo(x(u), y(u, v));
      }
    };
    c.beginPath();
    line(0);
    line(328, true);
    c.closePath();
    const tint = c.createLinearGradient(480, 0, x(1), y(1, 0) - 96);
    tint.addColorStop(0, "#e7dec9");
    tint.addColorStop(0.12, paper);
    tint.addColorStop(0.68, "#fffef4");
    tint.addColorStop(1, paper);
    c.save();
    c.fillStyle = tint;
    c.shadowColor = "#462d1c55";
    c.shadowBlur = 2 + 14 * lift;
    c.shadowOffsetY = 3 + 14 * lift;
    c.fill();
    c.restore();
    c.strokeStyle = "#d4c9b3";
    c.lineWidth = 1.5;
    c.stroke();
    for (let i = 0; i < 8; i++) {
      c.beginPath();
      line(39 + i * 36, false, 0.076);
      c.stroke();
    }
  }
  function pencil(c, t) {
    const end = ramp(t, 0.09, 0.84);
    const x = (u) => 507 + 250 * u;
    const y = (u) => 276 - 30 * u - (5 + 34 * sin(PI * u) ** 2) * sin(9 * PI * u);
    c.beginPath();
    c.moveTo(x(0), y(0));
    for (let i = 1; i < end * 200; i++) c.lineTo(x(i / 200), y(i / 200));
    c.lineTo(x(end), y(end));
    c.lineWidth = 5;
    c.lineCap = "round";
    c.strokeStyle = ink2;
    c.stroke();
    const lift = 13 * ramp(t, 0.85, 0.97);
    c.translate(x(end) + 0.5 * lift, y(end) - lift);
    c.rotate(0.61 + 0.045 * sin(9 * PI * end));
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(-17, -41);
    c.lineTo(17, -41);
    c.closePath();
    c.fillStyle = "#161421";
    c.fill();
    box(c, -17, -220, 34, 180, 2, orange2);
    c.fillStyle = "#ffb775";
    c.fillRect(-17, -218, 6, 178);
    c.fillStyle = "#e67438";
    c.fillRect(12, -218, 5, 178);
  }
  function notebook(c, t, label, writing) {
    c.save();
    c.shadowColor = "#05020e8c";
    c.shadowBlur = 23;
    c.shadowOffsetY = 16;
    box(c, 145, 119, 670, 345, 21, "#5e4b92");
    c.restore();
    box(c, 145, 105, 670, 344, 21, violet2);
    box(c, 165, 105, 630, 327, 9, "#cfc0a3");
    page(c, true, label, writing);
    page(c, false, label, writing);
    if (writing) pencil(c, t);
    else turn(c, t);
  }
  function phone(c, t) {
    const phase = t < 0.5 ? t : t - 0.62;
    const pulse = ramp(phase, 0, 0.035) * (1 - ramp(phase, 0.31, 0.38));
    const cycle = phase * PI * 31;
    const shift = pulse * sin(cycle);
    c.translate(480, 270);
    c.lineWidth = 6;
    c.lineCap = "round";
    c.strokeStyle = orange2;
    for (let i = 0; i < 4; i++) {
      const wave2 = pulse * (0.7 + 0.3 * sin(cycle * 0.5 - i));
      const r = 139 + 39 * i + wave2 * (10 + i * 12);
      const spread = 0.44 + 0.08 * wave2;
      c.globalAlpha = 0.33 + 0.67 * wave2;
      for (const side of [0, PI]) {
        c.beginPath();
        c.arc(0, 0, r, side - spread, side + spread);
        c.stroke();
      }
    }
    c.globalAlpha = 1;
    c.translate(10 * shift, 2 * pulse * cos(cycle));
    c.rotate(0.027 * shift);
    box(c, -114, -201, 228, 402, 41, "#c4b9e8");
    box(c, -111, -198, 222, 396, 39, "#0d0c16");
    const screen = c.createLinearGradient(0, -185, 0, 190);
    screen.addColorStop(0, "#59478b");
    screen.addColorStop(1, "#392d62");
    box(c, -104, -191, 208, 382, 33, screen);
    box(c, -32, -181, 64, 14, 7, "#141120");
    box(c, -31, 174, 62, 4, 2, "#e4daff85");
    for (let i = -11; i <= 11; i++) {
      const amplitude = 0.65 + 0.35 * cos(i * 1.73 + cycle * 0.56);
      const h = 9 + (1 - Math.abs(i) / 12) * (23 + 115 * amplitude * pulse);
      box(c, i * 8 - 2.6, -h / 2, 5.2, h, 2.6, yellow);
    }
  }
  function letterMask(label) {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 408;
    const g = canvas.getContext("2d");
    g.font = font.replace("112px", "190px");
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = paper;
    g.fillText(label, 480, 225, 802);
    const data = g.getImageData(0, 0, 960, 408).data;
    let seed = 1311;
    const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
    const points = [];
    for (let x = 0; x < 960; x += 5) {
      for (let y = 0; y < 408; y += 5) {
        if (data[(y * 960 + x) * 4 + 3] < 128) continue;
        points.push({ x, y, scatter: random() - 0.5, depth: random(), color: Math.floor(random() * 4) });
      }
    }
    return { label, canvas, points };
  }
  var lastMask;
  function outro(c, t, label) {
    if (lastMask?.label !== label) lastMask = letterMask(label);
    const { canvas, points } = lastMask;
    const colors2 = [violet2, yellow, orange2, paper];
    const settled = ramp(t, 0.12, 0.45);
    c.globalAlpha = settled;
    c.drawImage(canvas, 0, 0);
    c.globalAlpha = 1 - ramp(t, 0.38, 0.47);
    if (t < 0.47) points.forEach((p, i) => {
      const u = i / points.length;
      const start = 0.115 + 0.215 * u + 0.045 * p.depth;
      const k = ramp(t, start, start + 0.098);
      const phase = 2 * PI * (u * 3.28 - t * 4.45);
      const a = 65 + (p.depth - 0.5) * 89;
      const x = 61 + 838 * u + p.scatter * 10;
      const y = 219 + a * sin(phase) + p.scatter * 70;
      const r = 1.3 + 1.1 * p.depth;
      c.fillStyle = k > 0.84 ? paper : colors2[p.color];
      c.fillRect(x + (p.x - x) * k - r, y + (p.y - y) * k - r, r * 2, r * 2);
    });
    c.globalAlpha = 1;
    for (let i = 0; i < 144; i++) {
      const phase = i * PI / 48;
      const h = 8 + 61 * Math.abs(sin(phase * 3 + t * 5 * PI) * cos(phase * 2 - t * 4 * PI));
      box(c, 121 + i * 5, 418 - h / 2, 3, h, 1.5, colors2[Math.floor(i / 48)]);
    }
  }
  function foley(c, id, t, label) {
    c.save();
    if (id === "07" || id === "08") notebook(c, t, label.trim(), id === "08");
    if (id === "09") phone(c, t);
    if (id === "outro") outro(c, t, label.trim() || "MOTION");
    c.restore();
  }

  // repo/apps/yx/fx/draw/mix.ts
  var ink3 = "#10111a";
  var white = "#fff9e8";
  var muted = "#a4a5b2";
  var tracks = [
    { title: "\u63A8\u8FDB", file: "move-zoom-in.wav", color: "#ae9aff" },
    { title: "\u98DE\u5165", file: "whoosh-fast-medium.wav", color: "#ffd350" },
    { title: "\u843D\u5730", file: "impact-heavy-firm.wav", color: "#ff914f" }
  ];
  var [, { color: gold2 }, { color: orange3 }] = tracks;
  var range = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  function ease2(v, a, b) {
    const p = range(v, a, b);
    return p * p * (3 - 2 * p);
  }
  function panel(c, x, y, w, h, radius, fill, edge2, weight = 1.5) {
    c.beginPath();
    c.roundRect(x, y, w, h, radius);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    c.lineWidth = weight;
    c.strokeStyle = edge2;
    c.stroke();
  }
  function text(c, value, x, y, size, color, maxWidth, left = false, mono = false) {
    const font2 = mono ? "Menlo, monospace" : '"Arial Black", "PingFang SC", sans-serif';
    c.font = "700 " + size + "px " + font2;
    const fit = Math.min(1, maxWidth / Math.max(1, c.measureText(value).width));
    if (fit < 1) c.font = "700 " + size * fit + "px " + font2;
    c.textBaseline = "middle";
    c.textAlign = left ? "left" : "center";
    c.fillStyle = color;
    c.fillText(value, x, y);
  }
  function wave(c, type, x, y, w, h, color) {
    const n = Math.round(w / 3.6);
    c.lineWidth = 2.25;
    c.lineCap = "round";
    c.strokeStyle = color;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const envelope = type === 0 ? Math.pow(u, 1.22) * (1 - ease2(u, 0.91, 1)) : type === 1 ? Math.exp(-5.6 * Math.abs(u - 0.395)) : Math.exp(-4.5 * u);
      const detail = 0.93 + 0.09 * Math.sin(i * 4.9) + 0.07 * Math.cos(i * 3.7);
      const amp = 1.15 + detail * envelope * (h / 2 - 1);
      const px = x + (i + 0.5) * w / n;
      c.moveTo(px, y - amp);
      c.lineTo(px, y + amp);
    }
    c.stroke();
  }
  function keycap(c, x, y, size, angle) {
    if (size < 0.5) return;
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(size / 160, size / 160);
    const face = new Path2D();
    face.moveTo(-68, -71);
    for (const [px, py] of [[68, -71], [80, -59], [80, 59], [68, 71], [-68, 71], [-80, 59], [-80, -59]]) face.lineTo(px, py);
    face.closePath();
    const bevel = c.createLinearGradient(-80, 0, 80, 0);
    bevel.addColorStop(0, "#d79924");
    bevel.addColorStop(0.12, "#9b5e1e");
    bevel.addColorStop(1, "#af7218");
    c.fillStyle = bevel;
    for (let i = 13; i > 0; i -= 2) {
      c.save();
      c.translate(-i * 0.27, i);
      c.fill(face);
      c.restore();
    }
    const enamel = c.createLinearGradient(-10, -72, 15, 72);
    enamel.addColorStop(0, "#ffdc70");
    enamel.addColorStop(0.64, gold2);
    enamel.addColorStop(1, "#ffc445");
    c.fillStyle = enamel;
    c.fill(face);
    c.strokeStyle = "#fff0b077";
    c.lineWidth = 1.3;
    c.stroke(face);
    c.fillStyle = ink3;
    const bars = [26, 55, 84, 43, 69, 37, 18];
    bars.forEach((h, i) => c.fillRect(-54 + i * 16.5, -h / 2, 9, h));
    c.restore();
  }
  function grid(c, f, label) {
    const scan = -8 + 976 * ease2(f, 6, 35);
    for (let i = 0; i < 15; i++) {
      const col = i % 5, row = Math.floor(i / 5), type = i % 3;
      const home = 480 + (col - 2) * 174;
      const shift = row * 1.6 + 0.5 * col;
      const fold = ease2(f, 30 + shift, 38 + shift);
      if (fold >= 1) continue;
      c.save();
      c.translate(home + (480 - home) * fold, 237 + (row - 1) * 122 * (1 - fold));
      c.scale(1 - 0.14 * fold, 1 - 0.14 * fold);
      panel(c, -74, -49, 148, 98, 13, "#11121b", "#494a5a");
      wave(c, type, -56, 0, 112, 66, scan >= home ? tracks[type].color : muted);
      c.restore();
    }
    if (scan > 0 && scan < 960) {
      c.save();
      c.shadowBlur = 12;
      c.shadowColor = "#ffd35088";
      c.fillStyle = gold2;
      c.fillRect(scan - 1.5, 45, 3, 380);
      c.restore();
    }
    const rise = ease2(f, 35, 43);
    keycap(c, 480, 232, 184 * rise, 0.33 * (1 - rise));
    text(c, label || (f < 39 ? "320 \u4E2A\u97F3\u6548" : "\u6309\u52A8\u4F5C\u5339\u914D\u97F3\u6548"), 480, 478, 36, white, 850);
  }
  function pick(c, f, label) {
    text(c, label || "\u6309\u52A8\u4F5C\u6311\u9009\u97F3\u6548", 480, 77, 42, white, 848);
    const zoom = ease2(f, 0, 16), fly = ease2(f, 16, 36), drop = ease2(f, 37, 57);
    panel(c, 50, 136, 370, 326, 19, "#11121bea", "#555663");
    for (let i = 0; i < 3; i++) {
      const k = 0.34 + i * 0.22 + 0.125 * zoom - 0.08 * fly + 0.04 * drop;
      panel(c, 235 - 184 * k, 299 - 160 * k, 368 * k, 320 * k, 13, "", "#45475b");
    }
    keycap(c, 171 + 64 * fly, 280 - 50 * fly + 104 * drop, 76 + 76 * zoom, -0.38 * (1 - fly));
    const cues = [15, 36, 60];
    tracks.forEach(({ title, file, color }, i) => {
      const y = 136 + 114 * i;
      const active = f >= cues[i];
      const accent = active ? color : muted;
      panel(c, 458, y, 452, 98, 13, active ? color + "0c" : "#11121bea", active ? color : "#626373", active ? 2.4 : 1.5);
      text(c, title, 487, y + 30, 25, accent, 160, true);
      text(c, file, 487, y + 69, 16, white, 238, true, true);
      wave(c, i, 750, y + 49, 130, 55, accent);
      if (active && f - cues[i] < 10) {
        const pulse = (f - cues[i]) / 10;
        c.beginPath();
        c.arc(439, y + 49, 5 + 2 * Math.sin(Math.PI * pulse), 0, Math.PI * 2);
        c.fillStyle = color;
        c.fill();
      }
    });
  }
  function movement(c, beat, layered) {
    const fly = ease2(beat, -9, 0);
    const zoom = layered ? ease2(beat, -14, 0) : 1;
    const x = 154 + 326 * fly;
    const lift = beat < 0 ? 42 * (1 - fly) + 27 * Math.sin(Math.PI * fly) : 23 * Math.exp(-0.18 * beat) * Math.max(0, Math.sin(0.76 * beat));
    const y = 212 - lift;
    c.beginPath();
    c.ellipse(x, 281, 85 - 0.25 * lift, 8, 0, 0, Math.PI * 2);
    c.fillStyle = "#06070cbf";
    c.fill();
    if (beat >= -9 && beat < 0) {
      c.fillStyle = gold2;
      for (let i = 0; i < 5; i++) {
        const length = (40 + 25 * i) * Math.sin(Math.PI * range(beat, -10, 1));
        c.fillRect(x - 36 - length, y - 36 + 18 * i, length, 2);
      }
    }
    if (beat >= 0 && beat < 13) {
      const p = range(beat, 0, 13);
      c.save();
      c.globalAlpha *= 1 - ease2(p, 0.58, 1);
      c.strokeStyle = orange3;
      c.lineWidth = 3;
      c.beginPath();
      for (let i = 0; i < 24; i++) {
        const a = Math.PI * i / 12;
        if (Math.sin(a) > 0.55) continue;
        const rx = 87 + p * 137, ry = 60 + p * 40;
        c.moveTo(x + rx * Math.cos(a), 201 + ry * Math.sin(a));
        c.lineTo(x + (rx + 32) * Math.cos(a), 201 + (ry + 16) * Math.sin(a));
      }
      c.stroke();
      c.restore();
    }
    keycap(c, x, y, 76 + 64 * zoom, -0.35 * (1 - fly));
    const phase = beat >= 0 ? "\u843D\u5730" : beat >= -9 ? "\u98DE\u5165" : "\u51C6\u5907";
    text(c, phase, 781, 188, 30, beat >= 0 ? orange3 : gold2, 124);
  }
  function timeline(c, beat, layered, label) {
    text(c, label || (layered ? "\u4E09\u8F68\u53E0\u52A0" : "\u98DE\u5165\u4E0E\u843D\u5730\uFF0C\u5206\u5F00\u5361\u70B9"), 480, 50, 36, white, 860);
    movement(c, beat, layered);
    const at = (frame) => 184 + 708 * range(frame, -19, 14);
    const clips = [[0, 0.489, 0.566], [-4, 0.096, 0.252], [0, 0.011, 0.3]];
    tracks.forEach(({ color, title }, i) => {
      const y = 312 + 72 * i;
      const mutedTrack = i === 0 && !layered;
      text(c, title, 101, y + 29, 26, mutedTrack ? "#81808e" : color, 108);
      panel(c, 184, y, 708, 58, 10, "#11121bea", "#363744");
      if (mutedTrack) {
        text(c, "\u9759\u97F3", 538, y + 29, 18, muted, 100);
        return;
      }
      const [cue, sync2, duration] = clips[i];
      const start = cue - 30 * sync2, end = start + 30 * duration;
      const x = at(start), w = at(end) - x;
      const playing = beat >= start && beat <= end;
      panel(c, x, y + 5, w, 48, 8, color + (playing ? "30" : "15"), color, playing ? 2 : 1.3);
      wave(c, i, x + 5, y + 29, w - 10, 39, color + (playing ? "ff" : "bb"));
    });
    c.fillStyle = "#ffffff4d";
    for (const cue of [-4, 0]) c.fillRect(at(cue) - 0.75, 307, 1.5, 212);
    const head = at(beat);
    c.fillStyle = white;
    c.fillRect(head - 1.5, 307, 3, 215);
    c.beginPath();
    c.moveTo(head - 8, 304);
    c.lineTo(head + 8, 304);
    c.lineTo(head, 316);
    c.fill();
  }
  function mix(c, id, t, label) {
    const p = range(t, 0, 1);
    switch (id) {
      case "grid":
        return grid(c, p * 53, label);
      case "pick":
        return pick(c, p * 75, label);
      case "fly":
        return timeline(c, p * 47 - 24, false, label);
      case "layer":
        return timeline(c, p * 64 - 35, true, label);
    }
  }

  // repo/apps/yx/fx/draw/intro.ts
  var violet3 = "#ae9aff";
  var gold3 = "#ffd350";
  var orange4 = "#ff914f";
  var white2 = "#fff9e8";
  var dark = "#10111a";
  var panel2 = "#10121b";
  var edge = "#434452";
  var colors = [violet3, gold3, orange4];
  var clamp = (u) => Math.max(0, Math.min(u, 1));
  var mix2 = (a, b, u) => a + (b - a) * u;
  function ease3(frame, start, end) {
    const u = clamp((frame - start) / (end - start));
    return u * u * (3 - 2 * u);
  }
  function rect(c, x, y, w, h, r, color, stroke) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = color;
    c.fill();
    if (stroke) {
      c.lineWidth = 2;
      c.strokeStyle = stroke;
      c.stroke();
    }
  }
  function text2(c, value, x, y, size, color, width, heavy = false) {
    c.save();
    c.font = (heavy ? "900 " + size + 'px "Arial Black"' : "bold " + size + "px Menlo") + ', "PingFang SC", Arial, sans-serif';
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    const m = c.measureText(value);
    c.translate(x, y);
    const scale = Math.min(1, width / Math.max(m.width, 1));
    c.scale(scale, scale);
    const baseline = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    c.fillStyle = color;
    if (heavy) {
      c.lineJoin = "round";
      c.lineWidth = size * 0.018;
      c.strokeStyle = color;
      c.strokeText(value, 0, baseline);
    }
    c.fillText(value, 0, baseline);
    c.restore();
  }
  function field(c, frame, rain) {
    const progress = ease3(frame, 0, 25);
    const dim = ease3(frame, 33, 42);
    const drift = Math.min(42, frame) * 0.042;
    for (let i = 0; i < 320; i++) {
      const col = i % 20, row = Math.floor(i / 20);
      const tx = 43 + col * 46, ty = 30 + row * 32;
      if (rain) {
        const light = clamp(progress * 320 - i);
        c.fillStyle = colors[(row + col * 2) % 3];
        c.globalAlpha = 0.2 + 0.8 * light;
        c.fillRect(tx - 2.5, ty - 7, 5, 14);
        continue;
      }
      const arrive = ease3(frame, 18 + row % 5, 38 + col % 4);
      const phase = col * 0.24 + row * 1.83 + drift;
      const x = mix2(tx + 135 * Math.sin(phase), tx, arrive);
      const y = mix2(270 + 172 * Math.sin(phase * 0.63) + (row - 7.5) * 12, ty, arrive);
      c.fillStyle = colors[(col + row * 2) % 3];
      c.globalAlpha = 0.78 - 0.5 * dim;
      for (let j = 0; j < 11; j++) {
        const height = 4 + 14 * Math.pow(Math.cos(j * 0.39 + i % 2 * 1.5), 2);
        c.fillRect(x + (j - 5) * 3, y - height / 2, 2, height);
      }
    }
    c.globalAlpha = 1;
  }
  function tally(c, frame, label, rain) {
    const [digits, caption] = label.split("|");
    const value = Number(digits.replace(/[,，]/g, ""));
    const goal = digits.trim() && Number.isFinite(value) ? Math.round(value) : 320;
    field(c, frame, rain);
    if (!rain && frame < 22) {
      const k2 = ease3(frame, 0, 5);
      if (!k2) return;
      c.translate(480, 270);
      c.scale(k2, k2);
      rect(c, -248, -94, 496, 188, 28, panel2);
      text2(c, caption || (goal === 320 ? "\u539F\u521B\u97F3\u6548" : "\u603B\u8BA1"), 0, 0, 85, white2, 425, true);
      return;
    }
    const u = rain ? ease3(frame, 0, 25) : ease3(frame, 22, 41);
    const k = rain ? 0.91 : 0.12 + 0.88 * u;
    c.translate(480, 270);
    c.scale(k, k);
    rect(c, -298, -179, 596, 358, 27, panel2, gold3);
    const sub = caption || (goal === 320 ? "\u4E2A\u539F\u521B\u97F3\u6548" : "");
    text2(c, String(Math.round(u * goal)), 0, sub ? -30 : 0, 222, gold3, 506, true);
    if (sub) text2(c, sub, 0, 111, 37, white2, 500, true);
  }
  function wipe(c, frame, label) {
    const center = 480 + (frame - 8) * 191;
    c.save();
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(center + 92, 0);
    c.lineTo(center - 92, 540);
    c.lineTo(0, 540);
    c.clip();
    text2(c, label || "SFX Kit", 480, 270, 159, gold3, 810, true);
    c.restore();
    c.save();
    c.beginPath();
    c.moveTo(960, 0);
    c.lineTo(center + 92, 0);
    c.lineTo(center - 92, 540);
    c.lineTo(960, 540);
    c.clip();
    text2(c, "320", 480, 270, 238, gold3, 760, true);
    c.restore();
    c.beginPath();
    c.moveTo(center - 14, 0);
    c.lineTo(center + 198, 0);
    c.lineTo(center + 14, 540);
    c.lineTo(center - 198, 540);
    c.fillStyle = gold3;
    c.fill();
  }
  function snap(c, frame, label) {
    text2(c, label || "AI \u5339\u914D\u97F3\u6548", 480, 73, 57, white2, 810, true);
    const targets = [14, 35, 55];
    const heads = [223, 436, 641];
    for (const [i, target] of targets.entries()) {
      const y = 156 + 107 * i;
      const color = colors[i];
      rect(c, 52, y, 856, 93, 14, "#1a1c28", edge);
      text2(c, ["\u626B\u63CF", "\u5F39\u51FA", "\u5438\u9644"][i], 131, y + 46, 28, color, 123);
      const x = mix2(968, heads[i], ease3(frame, target - 10, target));
      if (x > 960) continue;
      rect(c, x, y + 12, 207, 69, 8, color);
      c.fillStyle = dark;
      for (let j = 0; j < 63; j++) {
        const u = j / 62;
        const envelope = [1 - u * 0.78, Math.exp(-u * 4), Math.exp(-u * 2.5)][i];
        const height = 3 + envelope * (31 + 10 * Math.cos(j * 1.68) + 11 * Math.sin(j * 1.22 + i));
        c.fillRect(x + 9 + 3 * j, y + 46 - height / 2, 2, height);
      }
      if (frame < target) continue;
      c.save();
      c.translate(x, y + 3);
      c.rotate(Math.PI / 4);
      const k = 1 + 0.8 * (1 - ease3(frame, target, target + 5));
      c.scale(k, k);
      rect(c, -5, -5, 10, 10, 1, white2);
      c.restore();
    }
    const cursor = mix2(80, 858, clamp(frame / 76));
    c.fillStyle = white2;
    c.fillRect(cursor - 1, 132, 2, 363);
    c.beginPath();
    c.moveTo(cursor - 12, 121);
    c.lineTo(cursor + 12, 121);
    c.lineTo(cursor, 140);
    c.fill();
  }
  function list(c, frame, label) {
    const move = ease3(frame, 30, 48);
    text2(c, label || "SFX Kit", 480, mix2(270, 85, move), mix2(151, 78, move), gold3, 800, true);
    if (!move) return;
    c.translate(0, (1 - move) * 414);
    rect(c, 60, 162, 840, 330, 18, panel2, edge);
    const rows = [
      ["Whooshes", "9 WAV", "\u8F6C\u573A\u4E0E\u79FB\u52A8"],
      ["Swishes and zips", "9 WAV", "\u5FEB\u901F\u5207\u6362"],
      ["Swipes", "6 WAV", "\u6ED1\u52A8\u64CD\u4F5C"],
      ["Reverse whooshes", "6 WAV", "\u53CD\u5411\u8FC7\u6E21"]
    ];
    const active = frame < 50 ? -1 : Math.floor((frame - 50) / 19) % rows.length;
    text2(c, "README.md", 157, 204, 23, white2, 151);
    c.fillStyle = edge;
    c.fillRect(93, 237, 774, 2);
    for (const [i, row] of rows.entries()) {
      const y = 279 + i * 54;
      if (active === i) rect(c, 86, y - 22, 788, 44, 7, "#39334f");
      for (const [j, item] of row.entries()) {
        c.font = 'bold 22px Menlo, "PingFang SC", sans-serif';
        c.textAlign = j === 2 ? "right" : "left";
        c.textBaseline = "middle";
        c.fillStyle = j ? white2 : violet3;
        c.fillText(item, [106, 459, 848][j], y);
      }
    }
  }
  function check(c, frame, label) {
    const [title, left, right] = label.split("|");
    const original = !title || title === "CC0";
    const badges = [left || (original ? "\u514D\u8D39\u5546\u7528" : "\u786E\u8BA4"), right || (original ? "\u65E0\u9700\u7F72\u540D" : "\u5B8C\u6210")];
    const scale = 1.08 * ease3(frame, 0, 5) - 0.08 * ease3(frame, 5, 10);
    if (scale > 0) text2(c, title || "CC0", 480, 118, 112 * scale, gold3, 783, true);
    rect(c, 103, 224, 754, 83, 14, panel2, edge);
    text2(c, original ? "SFX Kit   /   CC0 1.0 Universal" : badges.join("   /   "), 480, 261, 26, violet3, 686);
    c.fillStyle = gold3;
    c.fillRect(130, 291, 700 * ease3(frame, 15, 43), 3);
    for (const [i, target] of [53, 79].entries()) {
      const enter = ease3(frame, target - 5, target);
      if (!enter) continue;
      const x = 144 + i * 357;
      const y = 375 + (1 - enter) * 170;
      rect(c, x, y, 315, 99, 21, i ? orange4 : gold3);
      text2(c, badges[i], x + 193, y + 50, 39, dark, 197, true);
      c.strokeStyle = dark;
      c.lineWidth = 8;
      c.lineCap = c.lineJoin = "round";
      c.beginPath();
      c.moveTo(x + 32, y + 52);
      c.lineTo(x + 48, y + 66);
      c.lineTo(x + 77, y + 30);
      c.stroke();
    }
  }
  function intro(c, id, t, label) {
    c.save();
    t = clamp(t);
    switch (id) {
      case "count":
        tally(c, t * 90, label, false);
        break;
      case "wipe":
        wipe(c, t * 18, label);
        break;
      case "snap":
        snap(c, t * 76, label);
        break;
      case "index":
        list(c, t * 130, label);
        break;
      case "rain":
        tally(c, t * 53, label, true);
        break;
      case "check":
        check(c, t * 100, label);
        break;
    }
    c.restore();
  }

  // repo/apps/yx/fx/draw/zoom-envelope.json
  var zoom_envelope_default = [2, 2, 2, 2, 2, 3, 4, 4, 3, 3, 5, 4, 4, 5, 4, 6, 8, 6, 6, 4, 6, 9, 9, 8, 7, 7, 9, 11, 11, 11, 11, 11, 10, 12, 13, 10, 11, 12, 14, 11, 12, 10, 12, 15, 17, 15, 13, 18, 13, 21, 21, 18, 20, 16, 18, 18, 13, 13, 22, 15, 22, 20, 20, 23, 18, 23, 22, 17, 31, 24, 24, 29, 25, 22, 22, 28, 34, 20, 29, 31, 37, 34, 33, 38, 28, 26, 31, 30, 32, 24, 34, 28, 37, 38, 32, 32, 39, 31, 27, 45, 39, 36, 42, 40, 34, 39, 39, 32, 40, 38, 40, 52, 44, 49, 49, 50, 56, 48, 43, 67, 39, 43, 52, 49, 48, 62, 55, 65, 59, 54, 54, 57, 56, 46, 67, 57, 71, 78, 68, 51, 56, 51, 67, 56, 65, 67, 61, 56, 77, 73, 73, 63, 70, 67, 70, 69, 69, 80, 66, 96, 77, 92, 75, 81, 79, 96, 89, 67, 79, 75, 79, 74, 76, 75, 78, 100, 79, 68, 79, 82, 72, 70, 76, 61, 53, 45, 21, 17, 8, 3, 0];

  // repo/apps/yx/fx/draw/audio.json
  var audio_default = { "move-zoom-in": { path: "sounds/bounce-spin-zoom/move-zoom-in.wav", sync: 0.489, seconds: 0.566, duck: -3, sha256: "3e32c4e2d4c3fe42e777693aebc96ec59d81015e9ef9a95487a6ac396bd52a8e" } };

  // repo/apps/yx/fx/draw/study.ts
  var { seconds, sync, duck } = audio_default["move-zoom-in"];
  var gold4 = "#ffd350";
  var purple = "#ae9aff";
  var orange5 = "#ff914f";
  var white3 = "#fff9e8";
  var muted2 = "#bcb9ce";
  var ink4 = "#10111a";
  var ratio = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
  function ease4(x, a, b) {
    const u = ratio(x, a, b);
    return u * u * (3 - 2 * u);
  }
  function study(c, id, t, label) {
    function box2(x, y, w, h, r, fill, stroke = "") {
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      if (fill) {
        c.fillStyle = fill;
        c.fill();
      }
      if (stroke) {
        c.lineWidth = 2;
        c.strokeStyle = stroke;
        c.stroke();
      }
    }
    function text3(s, x, y, size, color2, width = 820, align = "center", mono = false) {
      c.font = mono ? "600 " + size + "px Menlo, monospace" : "900 " + size + 'px "Arial Black", "PingFang SC", sans-serif';
      c.textAlign = align;
      c.textBaseline = "middle";
      c.fillStyle = color2;
      c.fillText(s, x, y, width);
    }
    function wave2(progress2, color2, y, height, scale = 1) {
      const w = 790, step = w / zoom_envelope_default.length;
      zoom_envelope_default.forEach((v, i) => {
        const h = 3 + 0.01 * v * height * scale;
        c.fillStyle = i / zoom_envelope_default.length < progress2 ? color2 : "#515266";
        c.fillRect(85 + i * step, y - h / 2, step * 0.73, h);
      });
    }
    if (id === "inspect") {
      const f2 = t * 101;
      c.save();
      c.translate(970 * (1 - ease4(f2, 0, 11)), 0);
      text3(label || "\u4E00\u4E2A\u97F3\u6548\uFF0C\u4E00\u4EFD\u4F7F\u7528\u8BF4\u660E", 480, 76, 48, white3);
      box2(65, 145, 830, 348, 18, "#101119", "#50505f");
      const rows = [
        ["id", "move-zoom-in", "\u955C\u5934\u63A8\u8FDB"],
        ["use_for", "Push in", "\u9002\u7528\u573A\u666F"],
        ["duration", seconds + " s", "\u6587\u4EF6\u65F6\u957F"],
        ["under_voiceover_db", duck + " dB", "\u65C1\u767D\u907F\u8BA9"],
        ["sync.at", sync + " s", "\u540C\u6B65\u70B9"]
      ];
      const step = Math.max(0, (f2 - 11) / 17);
      const i = Math.min(4, Math.floor(step));
      const pos = i + (i < 4 ? ease4(step - i, 0.72, 1) : 0);
      box2(80, 161 + pos * 65, 800, 56, 9, "#322e48");
      rows.forEach(([key, value2, hint], j) => {
        const y = 189 + j * 65;
        text3(key, 104, y, 20, purple, 285, "left", true);
        text3(value2, 417, y, 23, white3, 214, "left", true);
        const active = Math.abs(j - pos) < 0.5;
        if (active) box2(711, y - 22, 148, 44, 22, gold4);
        text3(hint, 785, y, 23, active ? ink4 : muted2, 134);
      });
      c.restore();
      return;
    }
    if (id === "focus") {
      const p = ease4(t * 33, 4, 21);
      for (let i = 0; i < 8; i++) {
        const w2 = 864 * (1 + 1.48 * p) * 0.74 ** i;
        if (w2 < 380 || w2 > 1070) continue;
        c.globalAlpha = Math.min(1, (1070 - w2) / 170, (w2 - 380) / 140);
        box2(480 - w2 / 2, 239 - w2 * 0.245, w2, w2 * 0.49, 35, "", i % 2 ? purple : "#8d88a0");
      }
      c.globalAlpha = 1;
      const w = 392 + 95 * p;
      box2(480 - w / 2, 239 - w * 0.19, w, w * 0.38, 17, ink4, gold4);
      text3(label || "\u955C\u5934\u63A8\u8FDB", 480, 214, 50 + p * 10, gold4, w - 54);
      text3("PUSH  IN", 480, 287, 20, white3, 320, "center", true);
      wave2(ratio(33 * t, 6.33, 23.31), purple, 466, 65);
      return;
    }
    if (id === "stats") {
      const f2 = t * 43;
      text3(label || "\u955C\u5934\u63A8\u8FDB", 480, 79, 48, white3);
      wave2(ease4(f2, 0, 36), gold4, 219, 153);
      const stats = [["\u6587\u4EF6\u65F6\u957F", seconds + " s", gold4], ["\u65C1\u767D\u907F\u8BA9", "\u2212" + Math.abs(duck) + " dB", orange5], ["\u540C\u6B65\u70B9", sync + " s", purple]];
      stats.forEach(([name, value2, color2], i) => {
        const x = 210 + 270 * i, y = 342 + 212 * (1 - ease4(f2, 1 + i * 3, 10 + i * 3));
        box2(x - 126, y, 252, 130, 14, ink4, color2);
        text3(name, x, y + 38, 23, white3);
        text3(value2, x, y + 86, 38, color2, 227);
      });
      return;
    }
    const gain = id === "gain", marker = id === "sync";
    const f = t * (gain ? 28 : 41);
    const start = gain ? 1 : marker ? 12 : 1;
    const playhead = ratio(f, start, start + (gain ? 18.6 : seconds * 30));
    const progress = marker ? playhead : ease4(playhead, 0, 1);
    const color = gain ? orange5 : marker ? purple : gold4;
    text3(label || (gain ? "\u548C\u65C1\u767D\u91CD\u53E0\u65F6" : marker ? "\u5BF9\u51C6\u955C\u5934\u843D\u5B9A\u7684\u77AC\u95F4" : "\u97F3\u6548\u6587\u4EF6\u65F6\u957F"), 480, 78, 44, white3);
    const value = gain ? "\u2212" + Math.abs(duck * progress).toFixed(1) + " dB" : (marker ? sync : seconds * progress).toFixed(3) + " s";
    text3(value, 480, 197, 96, color);
    box2(56, 290, 848, 182, 15, ink4, "#464751");
    for (let i = 0; i <= 40; i++) {
      c.fillStyle = "#878594";
      c.fillRect(85 + i * 19.75, 301, 1.5, i % 5 ? 6 : 13);
    }
    wave2(progress, color, 388, 126, gain ? 10 ** (duck * progress / 20) : 1);
    c.fillStyle = white3;
    c.fillRect(84 + 790 * progress, 299, 2.7, 162);
    if (marker) {
      const x = 85 + 790 * sync / seconds;
      c.fillStyle = gold4;
      c.fillRect(x - 2, 291, 4, 180);
      c.beginPath();
      c.moveTo(x - 11, 291);
      c.lineTo(x + 11, 291);
      c.lineTo(x, 306);
      c.fill();
      if (playhead * seconds >= sync) {
        box2(x - 145, 309, 131, 43, 22, gold4);
        text3("\u5DF2\u5BF9\u9F50", x - 79, 330, 23, ink4);
      }
    }
  }

  // repo/apps/yx/fx/draw/draw.ts
  function draw(c, id, t, label = "", transparent = false) {
    c.save();
    c.setTransform(c.canvas.width / 960, 0, 0, c.canvas.height / 540, 0, 0);
    c.clearRect(0, 0, 960, 540);
    if (!transparent) {
      const g = c.createRadialGradient(480, 245, 34, 480, 260, 534);
      g.addColorStop(0, "#222137");
      g.addColorStop(1, "#0d0e13");
      c.fillStyle = g;
      c.fillRect(0, 0, 960, 540);
      c.fillStyle = "#a99bff09";
      for (let x = 0; x < 960; x += 40) c.fillRect(x, 0, 1, 540);
      for (let y = 30; y < 540; y += 40) c.fillRect(0, y, 960, 1);
    }
    t = Math.min(1, Math.max(0, t));
    if (/^0[1-6]$/.test(id)) kinetic(c, id, t, label);
    else if (["07", "08", "09", "outro"].includes(id)) foley(c, id, t, label);
    else if (["grid", "pick", "fly", "layer"].includes(id)) mix(c, id, t, label);
    else if (["count", "wipe", "snap", "index", "rain", "check"].includes(id)) intro(c, id, t, label);
    else study(c, id, t, label);
    c.restore();
  }
  return __toCommonJS(draw_exports);
})();
