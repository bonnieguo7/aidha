// Paints the monthly puzzle pictures in assets/puzzles (one city each, in misty
// layers) and the jigsaw outlines that go over them. The art is drawn on a canvas in Chrome and saved as JPEGs, so the app
// needs no drawing library (and no new build).
//
//   node scripts/render-puzzles.mjs [sheet.png]     (macOS with Google Chrome)
//
// With a file name, also saves all twelve on one sheet to look over.
// To add or change a city: paint it below on a 600x600 grid, run this, and keep
// src/lib/puzzle.ts in step.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = fileURLToPath(new URL("../assets/puzzles/", import.meta.url));
const SIZE = 1200;

// Runs inside Chrome. Everything here has to stand on its own.
function paint(SIZE) {
  const S = 600;
  let g;
  let seed = 1;
  const R = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const rr = (a, b) => a + R() * (b - a);
  const TAU = Math.PI * 2;

  const grad = (y0, y1, stops) => {
    const l = g.createLinearGradient(0, y0, 0, y1);
    stops.forEach(([at, c]) => l.addColorStop(at, c));
    return l;
  };
  const sky = (stops, to = S) => {
    g.fillStyle = grad(0, to, stops);
    g.fillRect(0, 0, S, S);
  };
  const glow = (x, y, r, rgb, a = 1) => {
    const l = g.createRadialGradient(x, y, 0, x, y, r);
    l.addColorStop(0, `rgba(${rgb},${a})`);
    l.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = l;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const disc = (x, y, r, c) => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  };
  const sun = (x, y, r, rgb, core) => {
    glow(x, y, r * 6, rgb, 0.85);
    disc(x, y, r, core);
  };
  const poly = (pts, c) => {
    g.fillStyle = c;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  };
  const rect = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const line = (x0, y0, x1, y1, w, c) => {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  };
  // A soft band of mist.
  const fog = (y, h, rgb, a) => {
    g.fillStyle = grad(y, y + h, [
      [0, `rgba(${rgb},0)`],
      [0.6, `rgba(${rgb},${a})`],
      [1, `rgba(${rgb},0)`],
    ]);
    g.fillRect(0, y, S, h);
  };
  const clouds = (y, rgb, n, a) => {
    for (let i = 0; i < n; i++) {
      const x = rr(-40, S + 40);
      const cy = y + rr(-30, 30);
      for (let k = 0; k < 9; k++) {
        g.save();
        g.translate(x + rr(-60, 60), cy + rr(-7, 7));
        g.scale(1, 0.24);
        glow(0, 0, rr(30, 70), rgb, a);
        g.restore();
      }
    }
  };
  const ridge = (base, amp, color, rough = 1.5) => {
    const a = R() * 9, b = R() * 9, c = R() * 9;
    const pts = [[0, S]];
    let j = 0;
    for (let x = 0; x <= S; x += 4) {
      j = j * 0.7 + rr(-1, 1) * rough;
      pts.push([x, base + Math.sin(x / 97 + a) * amp + Math.sin(x / 41 + b) * amp * 0.45 + Math.sin(x / 17 + c) * amp * 0.12 + j]);
    }
    pts.push([S, S]);
    poly(pts, color);
    return (x) => pts[Math.max(1, Math.min(pts.length - 2, Math.round(x / 4) + 1))][1];
  };
  // A row of roofs and chimneys, for a city seen through haze.
  const skyline = (base, minH, maxH, color, opts = {}) => {
    let x = -8;
    while (x < S + 8) {
      const w = rr(opts.minW ?? 18, opts.maxW ?? 40);
      const h = rr(minH, maxH);
      rect(x, base - h, w + 1, h + S, color);
      if (opts.roof && R() > 0.35) poly([[x, base - h], [x + w / 2, base - h - rr(6, 16)], [x + w, base - h]], color);
      if (opts.chimneys) for (let k = 0; k < 3; k++) rect(x + rr(2, w - 6), base - h - rr(5, 11), 4, 12, color);
      if (opts.spikes && R() > 0.7) rect(x + w / 2 - 1, base - h - rr(10, 26), 2, 28, color);
      if (opts.windows)
        for (let wy = base - h + 6; wy < base - 4; wy += 9)
          for (let wx = x + 4; wx < x + w - 4; wx += 7) if (R() < opts.lit) rect(wx, wy, 2.4, 3.6, opts.windows);
      x += w;
    }
  };
  const tree = (x, y, r, color) => {
    rect(x - 2, y - r, 4, r + 2, color);
    for (let i = 0; i < 26; i++) {
      const a = R() * TAU, d = Math.sqrt(R()) * r;
      disc(x + Math.cos(a) * d, y - r * 1.5 + Math.sin(a) * d * 0.85, rr(r * 0.22, r * 0.45), color);
    }
  };
  const pine = (x, y, h, color) => {
    const pts = [[x, y - h]];
    for (let i = 1; i <= 5; i++) pts.push([x + h * 0.06 * i + 2, y - h + i * h * 0.18], [x + h * 0.03 * i, y - h + i * h * 0.17]);
    for (let i = 5; i >= 1; i--) pts.push([x - h * 0.03 * i, y - h + i * h * 0.17], [x - h * 0.06 * i - 2, y - h + i * h * 0.18]);
    poly(pts, color);
  };
  const palm = (x, y, h, color, lean = 10) => {
    g.strokeStyle = color;
    g.lineCap = "round";
    g.lineWidth = h * 0.05;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + lean * 0.2, y - h * 0.6, x + lean, y - h);
    g.stroke();
    const tx = x + lean, ty = y - h;
    [[-0.5, 0.1], [-0.42, -0.14], [-0.14, -0.3], [0.2, -0.28], [0.46, -0.1], [0.5, 0.14], [-0.3, 0.24], [0.3, 0.26]].forEach(([dx, dy]) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(tx, ty);
      g.quadraticCurveTo(tx + dx * h * 0.45, ty + dy * h * 0.6 - h * 0.16, tx + dx * h, ty + dy * h);
      g.quadraticCurveTo(tx + dx * h * 0.45, ty + dy * h * 0.6 - h * 0.03, tx, ty + 3);
      g.fill();
    });
  };
  const birds = (x, y, n, color) => {
    g.strokeStyle = color;
    g.lineWidth = 1.6;
    for (let i = 0; i < n; i++) {
      const bx = x + rr(-60, 60), by = y + rr(-28, 28), w = rr(5, 9);
      g.beginPath();
      g.moveTo(bx - w, by - 2);
      g.quadraticCurveTo(bx - w / 2, by - 6, bx, by);
      g.quadraticCurveTo(bx + w / 2, by - 6, bx + w, by - 2);
      g.stroke();
    }
  };
  // Water from `y` down, mirroring what's above it in broken ripples.
  const water = (y, tint, deep, shine = "255,240,220") => {
    const src = document.createElement("canvas");
    src.width = src.height = SIZE;
    src.getContext("2d").drawImage(g.canvas, 0, 0);
    const k = SIZE / S;
    for (let d = 0; d < S - y; d += 2) {
      const from = y - 3 - d * 1.25;
      if (from < 0) break;
      const dx = Math.sin(d / 6) * (0.6 + d / 34) + rr(-1.2, 1.2);
      g.drawImage(src, 0, from * k, SIZE, 3 * k, dx - 6, y + d, S + 12, 2.6);
    }
    g.fillStyle = grad(y, S, [
      [0, `rgba(${tint},0.28)`],
      [1, `rgba(${deep},0.82)`],
    ]);
    g.fillRect(0, y, S, S - y);
    for (let i = 0; i < 190; i++) {
      const wy = rr(y + 4, S);
      rect(rr(-20, S), wy, rr(8, 30) * (0.4 + (wy - y) / 200), 1.1, `rgba(${shine},${rr(0.08, 0.32)})`);
    }
  };
  const grain = (n, a) => {
    for (let i = 0; i < n; i++) rect(R() * S, R() * S, 1, 1, R() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(40,25,35,${a})`);
  };

  const cities = {
    sydney() {
      sky([[0, "#7FA6D0"], [0.4, "#BFD3E4"], [0.65, "#F8D9BC"], [1, "#FBE8C8"]], 400);
      sun(150, 250, 30, "255,232,190", "#FFF6DF");
      clouds(120, "255,244,232", 6, 0.22);
      ridge(362, 9, "#A9B0C4");
      skyline(378, 14, 62, "#8C9BB5", { minW: 10, maxW: 24, spikes: true });
      fog(340, 60, "250,226,205", 0.55);
      // Harbour Bridge
      const steel = "#526283";
      g.strokeStyle = steel;
      [[238, 10], [262, 5]].forEach(([top, w]) => {
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(14, 392);
        g.quadraticCurveTo(158, top * 2 - 392, 302, 392);
        g.stroke();
      });
      for (let x = 30; x <= 290; x += 13) {
        const t = (x - 14) / 288;
        const y = (1 - t) * (1 - t) * 392 + 2 * (1 - t) * t * 84 + t * t * 392;
        line(x, y, x, 362, 2, steel);
      }
      rect(-10, 360, 345, 8, steel);
      [8, 296].forEach((x) => rect(x, 332, 17, 80, "#62708F"));
      // Opera House shells
      const shell = (x, y, w, h, c) => {
        g.fillStyle = c;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + w * 0.16, y - h * 0.92, x + w * 0.82, y - h);
        g.quadraticCurveTo(x + w * 0.7, y - h * 0.4, x + w, y);
        g.closePath();
        g.fill();
      };
      rect(322, 390, 250, 22, "#8C6F7C");
      shell(336, 392, 62, 70, "#F4E6DC");
      shell(374, 392, 82, 108, "#FFF7EC");
      shell(432, 392, 70, 86, "#F6E7DA");
      shell(480, 392, 56, 62, "#FFF3E6");
      shell(520, 392, 40, 40, "#EEDCD2");
      water(408, "110,140,180", "46,70,118");
      // A ferry
      poly([[150, 470], [236, 470], [224, 484], [160, 484]], "#2C3D63");
      rect(166, 457, 52, 13, "#F4E6DC");
      for (let x = 171; x < 214; x += 9) rect(x, 461, 4, 5, "#3E5480");
      birds(420, 150, 6, "#4A5576");
    },

    paris() {
      sky([[0, "#6E6AA6"], [0.42, "#C293AE"], [0.7, "#F3B7A0"], [1, "#FCD9AE"]], 440);
      sun(420, 300, 34, "255,214,170", "#FFEACB");
      clouds(110, "255,210,205", 7, 0.2);
      ridge(398, 8, "#B28BA8");
      skyline(428, 12, 42, "#9C7A9C", { chimneys: true });
      fog(380, 70, "250,200,180", 0.6);
      const iron = "#4C355C";
      // Eiffel Tower
      const leg = (side) => {
        const x = (dx) => 232 + side * dx;
        g.fillStyle = iron;
        g.beginPath();
        g.moveTo(x(122), 490);
        g.quadraticCurveTo(x(56), 408, x(38), 334);
        g.lineTo(x(21), 248);
        g.quadraticCurveTo(x(10), 172, x(5), 104);
        g.lineTo(x(0), 104);
        g.lineTo(x(0), 264);
        g.lineTo(x(12), 334);
        g.quadraticCurveTo(x(30), 420, x(76), 490);
        g.closePath();
        g.fill();
      };
      leg(1);
      leg(-1);
      g.strokeStyle = iron;
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(160, 462);
      g.quadraticCurveTo(232, 368, 304, 462);
      g.stroke();
      rect(166, 394, 132, 11, iron);
      rect(186, 330, 92, 10, iron);
      rect(210, 246, 44, 8, iron);
      rect(222, 100, 20, 9, iron);
      rect(230, 62, 4, 40, iron);
      for (let y = 118; y < 390; y += 17) {
        const w = 6 + Math.pow((y - 100) / 300, 1.6) * 52;
        line(232 - w, y, 232 + w, y + 14, 1.3, iron);
        line(232 + w, y, 232 - w, y + 14, 1.3, iron);
      }
      fog(440, 66, "226,170,175", 0.62);
      skyline(512, 18, 48, "#6F5079", { roof: true, chimneys: true, windows: "#FFD9A0", lit: 0.2 });
      skyline(560, 6, 30, "#4A3258", { chimneys: true, windows: "#FFD9A0", lit: 0.14, minW: 40, maxW: 76 });
      for (let x = -10; x < S; x += rr(30, 52)) tree(x, 604, rr(16, 30), "#2D1E3C");
      birds(430, 190, 5, "#4C355C");
    },

    amsterdam() {
      sky([[0, "#7FB0BE"], [0.5, "#CFE0D2"], [1, "#F8E7C6"]], 380);
      sun(470, 140, 28, "255,240,205", "#FFF8E6");
      clouds(100, "255,255,245", 7, 0.24);
      skyline(290, 20, 70, "#9DB8B6", { roof: true, spikes: true, minW: 22 });
      fog(230, 90, "232,236,218", 0.7);
      const fronts = ["#A8574A", "#3F5F66", "#C9924F", "#6E4152", "#4F6B52", "#B7694E", "#354A63"];
      let x = -12;
      let i = 0;
      while (x < S) {
        const w = rr(58, 76), top = rr(184, 244), c = fronts[i % fronts.length];
        rect(x, top, w - 3, 392 - top, c);
        const style = i % 3, mid = x + (w - 3) / 2;
        if (style === 0) {
          for (let s = 0; s < 4; s++) rect(x + 5 + s * 7, top - (s + 1) * 10, w - 13 - s * 14, 11, c);
        } else if (style === 1) {
          g.fillStyle = c;
          g.beginPath();
          g.moveTo(x, top);
          g.bezierCurveTo(x + w * 0.25, top - 4, x + w * 0.14, top - 46, mid, top - 46);
          g.bezierCurveTo(x + w * 0.82, top - 46, x + w * 0.72, top - 4, x + w - 3, top);
          g.fill();
        } else poly([[x, top], [mid, top - 46], [x + w - 3, top]], c);
        disc(mid, top - 18, 5, "#F6E9CF");
        rect(x, top, w - 3, 4, "#F4E4C8");
        const cols = 3, cw = (w - 20) / cols;
        for (let wy = top + 14; wy < 366; wy += 31)
          for (let col = 0; col < cols; col++) {
            const wx = x + 8 + col * cw;
            rect(wx, wy, cw - 5, 19, "#F6EBD4");
            rect(wx + 1.5, wy + 2, cw - 8, 15.5, R() > 0.8 ? "#FFD58A" : "#2E4352");
          }
        x += w;
        i++;
      }
      rect(0, 388, S, 14, "#8B6A58");
      for (let tx = 24; tx < S; tx += rr(90, 130)) tree(tx, 394, rr(17, 24), "#5D7F55");
      water(402, "90,140,135", "28,62,70");
      // Bridge with a bicycle on it
      const stone = "#6A4A45";
      g.fillStyle = stone;
      g.beginPath();
      g.moveTo(0, 500);
      g.quadraticCurveTo(300, 418, 600, 500);
      g.lineTo(600, 548);
      g.quadraticCurveTo(540, 540, 500, 560);
      g.quadraticCurveTo(440, 480, 300, 476);
      g.quadraticCurveTo(160, 480, 100, 560);
      g.quadraticCurveTo(60, 540, 0, 548);
      g.fill();
      for (let bx = 14; bx < 600; bx += 24) {
        const t = bx / 600, y = (1 - t) * (1 - t) * 500 + 2 * (1 - t) * t * 418 + t * t * 500;
        line(bx, y, bx, y - 17, 2.4, "#2B2A33");
      }
      g.strokeStyle = "#2B2A33";
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(0, 483);
      g.quadraticCurveTo(300, 401, 600, 483);
      g.stroke();
      [206, 250].forEach((cx) => {
        g.beginPath();
        g.arc(cx, 440, 15, 0, TAU);
        g.stroke();
      });
      [[206, 440, 222, 420], [222, 420, 242, 422], [242, 422, 250, 440], [222, 420, 230, 440], [230, 440, 242, 422], [206, 440, 230, 440], [242, 422, 240, 412], [222, 420, 219, 413]].forEach((s) => line(...s, 2.4, "#2B2A33"));
      for (let k = 0; k < 26; k++) disc(232 + rr(-12, 12), 410 + rr(-7, 5), rr(2, 4), ["#E86A6A", "#F3B54E", "#F6E9CF"][k % 3]);
    },

    tokyo() {
      sky([[0, "#8E86BE"], [0.42, "#E5A9BC"], [0.75, "#FBD0C0"], [1, "#FDE6CE"]], 420);
      sun(440, 190, 36, "255,222,210", "#FFF0E2");
      // Fuji
      g.fillStyle = grad(150, 390, [[0, "#6E6A9E"], [1, "#C79BB8"]]);
      g.beginPath();
      g.moveTo(-40, 400);
      g.quadraticCurveTo(130, 320, 206, 170);
      g.lineTo(276, 170);
      g.quadraticCurveTo(352, 320, 540, 400);
      g.fill();
      poly([[206, 170], [276, 170], [308, 228], [288, 220], [276, 248], [258, 214], [240, 244], [224, 212], [204, 236], [190, 228], [178, 222]], "#FFF5F3");
      clouds(300, "255,226,224", 7, 0.3);
      skyline(424, 14, 58, "#A584AC", { minW: 14, maxW: 30, windows: "#FFE3C2", lit: 0.12 });
      fog(370, 70, "250,208,206", 0.65);
      // Tokyo Tower
      const red = "#C4556A";
      [[-1], [1]].forEach(([s]) => {
        g.strokeStyle = red;
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(492 + s * 46, 470);
        g.quadraticCurveTo(492 + s * 14, 360, 492 + s * 4, 214);
        g.stroke();
      });
      for (let y = 236; y < 450; y += 18) {
        const w = 5 + Math.pow((y - 214) / 256, 1.7) * 40;
        line(492 - w, y, 492 + w, y + 15, 1.4, red);
        line(492 + w, y, 492 - w, y + 15, 1.4, red);
      }
      rect(474, 318, 36, 11, "#F6E3E0");
      rect(483, 254, 18, 8, "#F6E3E0");
      rect(490.5, 160, 3, 56, red);
      ridge(468, 8, "#7A5C86");
      // Pagoda
      const wood = "#4A3157";
      for (let i = 0; i < 5; i++) {
        const y = 456 - i * 46, w = 70 - i * 8;
        rect(128 - w * 0.45, y - 30, w * 0.9, 34, "#6A4468");
        for (let wx = 128 - w * 0.3; wx < 128 + w * 0.3; wx += 14) rect(wx, y - 22, 6, 14, "#F9C9A8");
        g.fillStyle = wood;
        g.beginPath();
        g.moveTo(128 - w - 8, y - 30);
        g.quadraticCurveTo(128 - w * 0.6, y - 34, 128 - w * 0.45, y - 47);
        g.lineTo(128 + w * 0.45, y - 47);
        g.quadraticCurveTo(128 + w * 0.6, y - 34, 128 + w + 8, y - 30);
        g.quadraticCurveTo(128, y - 22, 128 - w - 8, y - 30);
        g.fill();
      }
      rect(126, 196, 4, 34, wood);
      for (let k = 0; k < 4; k++) rect(121, 200 + k * 7, 14, 2.5, wood);
      skyline(530, 12, 38, "#553A62", { roof: true, windows: "#FFD9A0", lit: 0.16 });
      ridge(560, 8, "#37243F");
      // Cherry blossom
      const bough = (x0, y0, cx, cy, x1, y1, w) => {
        g.strokeStyle = "#3A2230";
        g.lineCap = "round";
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(cx, cy, x1, y1);
        g.stroke();
      };
      bough(620, 20, 500, 90, 372, 74, 10);
      bough(520, 62, 470, 110, 430, 140, 5);
      bough(-20, 350, 40, 380, 92, 440, 8);
      const blossom = (x, y, r) => {
        const c = ["#FBD3DF", "#F2AFC4", "#FFE8EE", "#E98FAE"][Math.floor(R() * 4)];
        for (let p = 0; p < 5; p++) disc(x + Math.cos((p * TAU) / 5) * r * 0.62, y + Math.sin((p * TAU) / 5) * r * 0.62, r * 0.55, c);
        disc(x, y, r * 0.28, "#B8486C");
      };
      [[372, 74], [408, 76], [448, 80], [486, 78], [530, 58], [576, 40], [430, 140], [464, 114], [502, 82], [92, 440], [62, 408], [24, 376]].forEach(([x, y]) => {
        for (let k = 0; k < 10; k++) blossom(x + rr(-24, 24), y + rr(-18, 18), rr(6, 11));
      });
      for (let k = 0; k < 46; k++) disc(rr(20, 580), rr(90, 560), rr(1.6, 3.4), "rgba(255,214,226,0.85)");
    },

    london() {
      sky([[0, "#66809F"], [0.45, "#AFBCC6"], [0.72, "#EFD3AC"], [1, "#F8E3BE"]], 420);
      sun(190, 252, 32, "255,224,170", "#FFF2D4");
      clouds(100, "226,230,236", 10, 0.3);
      skyline(380, 14, 56, "#97A3B2", { roof: true, spikes: true });
      // The London Eye
      g.strokeStyle = "#7D8CA3";
      g.lineWidth = 3.5;
      g.beginPath();
      g.arc(100, 300, 84, 0, TAU);
      g.stroke();
      for (let k = 0; k < 24; k++) {
        const a = (k * TAU) / 24;
        line(100, 300, 100 + Math.cos(a) * 84, 300 + Math.sin(a) * 84, 1, "#7D8CA3");
        disc(100 + Math.cos(a) * 88, 300 + Math.sin(a) * 88, 4.5, "#7D8CA3");
      }
      line(100, 300, 70, 400, 5, "#7D8CA3");
      line(100, 300, 130, 400, 5, "#7D8CA3");
      fog(320, 90, "236,220,196", 0.62);
      const stone = "#4E4A5C";
      // Parliament
      rect(206, 330, 250, 76, stone);
      for (let x = 210; x < 452; x += 17) {
        poly([[x, 330], [x + 3.5, 308], [x + 7, 330]], stone);
        for (let y = 342; y < 396; y += 17) rect(x + 1, y, 5, 10, "#F6CB86");
      }
      rect(224, 258, 30, 74, stone);
      poly([[222, 260], [239, 214], [256, 260]], stone);
      rect(330, 290, 24, 44, stone);
      poly([[328, 292], [342, 236], [356, 292]], stone);
      // Elizabeth Tower
      rect(448, 180, 54, 226, stone);
      rect(442, 170, 66, 62, stone);
      disc(475, 201, 23, "#FBEFD2");
      g.strokeStyle = "#8A6A45";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(475, 201, 19, 0, TAU);
      g.stroke();
      line(475, 201, 475, 186, 2.6, stone);
      line(475, 201, 486, 207, 2.6, stone);
      poly([[442, 170], [450, 148], [500, 148], [508, 170]], stone);
      rect(458, 122, 34, 28, stone);
      poly([[454, 124], [475, 60], [496, 124]], stone);
      rect(474, 40, 2.5, 24, stone);
      for (let y = 244; y < 396; y += 20) [456, 470, 484].forEach((x) => rect(x, y, 6, 12, "#8B8398"));
      water(440, "110,128,148", "40,48,72");
      // Westminster Bridge
      const green = "#4F6658";
      rect(0, 410, S, 14, green);
      for (let x = -40; x < S; x += 106) {
        rect(x, 422, 16, 40, green);
        g.fillStyle = green;
        g.beginPath();
        g.moveTo(x + 16, 422);
        g.lineTo(x + 106, 422);
        g.lineTo(x + 106, 448);
        g.quadraticCurveTo(x + 61, 414, x + 16, 448);
        g.fill();
      }
      // A red bus crossing
      rect(132, 374, 62, 36, "#C2403C");
      [380, 395].forEach((y) => {
        for (let x = 137; x < 188; x += 13) rect(x, y, 9, 8, "#F9E7C0");
      });
      disc(144, 411, 6, "#232029");
      disc(182, 411, 6, "#232029");
      fog(452, 50, "230,214,196", 0.3);
      birds(330, 120, 6, "#4E4A5C");
    },

    venice() {
      sky([[0, "#5C93B5"], [0.45, "#A9CFCB"], [0.75, "#F9D7A2"], [1, "#FCE5B4"]], 400);
      sun(118, 262, 32, "255,220,160", "#FFF1CE");
      clouds(110, "255,240,220", 7, 0.22);
      skyline(372, 10, 40, "#A7AFBB", { roof: true });
      fog(320, 74, "250,222,180", 0.55);
      // Bell tower
      rect(150, 150, 40, 242, "#B5654C");
      for (let x = 158; x < 186; x += 10) rect(x, 172, 3.5, 190, "#9E5241");
      rect(146, 118, 48, 34, "#F0DCC2");
      for (let x = 152; x < 190; x += 13) {
        rect(x, 128, 8, 24, "#5A4150");
        disc(x + 4, 128, 4, "#5A4150");
      }
      rect(152, 92, 36, 28, "#B5654C");
      poly([[148, 94], [170, 38], [192, 94]], "#5F8B7C");
      disc(170, 36, 3.5, "#F2C86B");
      // The domes of the Salute
      const dome = (x, y, r) => {
        g.fillStyle = "#EFE2D2";
        g.beginPath();
        g.arc(x, y, r, Math.PI, 0);
        g.fill();
        g.strokeStyle = "rgba(150,120,120,0.45)";
        g.lineWidth = 1.4;
        for (let k = -2; k <= 2; k++) {
          g.beginPath();
          g.moveTo(x, y - r);
          g.quadraticCurveTo(x + k * r * 0.46, y - r * 0.6, x + k * r * 0.46, y);
          g.stroke();
        }
        rect(x - r * 0.13, y - r - r * 0.34, r * 0.26, r * 0.36, "#EFE2D2");
        disc(x, y - r - r * 0.4, r * 0.11, "#A98F8A");
      };
      rect(368, 300, 138, 92, "#E4D2C0");
      dome(436, 300, 66);
      rect(478, 316, 70, 76, "#D9C4B2");
      dome(514, 318, 34);
      for (let x = 378; x < 500; x += 24) {
        rect(x, 342, 12, 34, "#8A6B6E");
        disc(x + 6, 342, 6, "#8A6B6E");
      }
      // Palazzi
      const walls = ["#D8875F", "#E7B36E", "#C46A62", "#E9D2A8"];
      [[-10, 292, 76], [66, 320, 62], [204, 298, 70], [274, 324, 58], [330, 340, 44], [546, 306, 70]].forEach(([x, top, w], i) => {
        rect(x, top, w, 394 - top, walls[i % 4]);
        rect(x - 2, top - 7, w + 4, 8, "#9B5146");
        for (let y = top + 12; y < 366; y += 27)
          for (let wx = x + 8; wx < x + w - 12; wx += 18) {
            rect(wx, y, 9, 15, "#5A4652");
            disc(wx + 4.5, y, 4.5, "#5A4652");
          }
      });
      water(394, "80,150,155", "24,70,100");
      // Gondola and mooring poles
      g.fillStyle = "#1C1A26";
      g.beginPath();
      g.moveTo(196, 470);
      g.quadraticCurveTo(300, 516, 408, 480);
      g.lineTo(424, 452);
      g.quadraticCurveTo(400, 486, 376, 488);
      g.quadraticCurveTo(290, 500, 220, 482);
      g.lineTo(184, 456);
      g.fill();
      disc(362, 424, 8, "#1C1A26");
      poly([[354, 433], [370, 433], [374, 486], [352, 486]], "#1C1A26");
      rect(352, 418, 20, 3.5, "#E4C48A");
      line(344, 440, 410, 520, 3, "#3B2C30");
      [[44, 448], [66, 470], [548, 456], [572, 486]].forEach(([x, y], i) => {
        rect(x, y, 9, 150, "#4B3440");
        for (let k = 0; k < 6; k++) rect(x, y + 6 + k * 14, 9, 7, i % 2 ? "#F1E2C8" : "#C4565A");
        disc(x + 4.5, y - 2, 6, "#E4C48A");
      });
      birds(330, 150, 5, "#55647A");
    },

    sanfrancisco() {
      sky([[0, "#6F8DB8"], [0.45, "#B9BFD3"], [0.72, "#F5C6A8"], [1, "#FBDCB6"]], 420);
      sun(408, 190, 34, "255,218,180", "#FFF0D8");
      clouds(100, "255,232,224", 6, 0.22);
      ridge(330, 30, "#A4A2BE");
      ridge(368, 20, "#83849F");
      fog(318, 110, "240,226,220", 0.85);
      const red = "#B84F3F";
      const tower = (x, top, base, w) => {
        rect(x - w, top, w * 0.55, base - top, red);
        rect(x + w * 0.45, top, w * 0.55, base - top, red);
        [0, 0.17, 0.38, 0.62].forEach((t) => rect(x - w, top + (base - top) * t, w * 2, 9, red));
        rect(x - w - 1, top - 6, w * 0.6, 8, red);
        rect(x + w * 0.45, top - 6, w * 0.6, 8, red);
      };
      const cable = (x0, y0, cx, cy, x1, y1) => {
        g.strokeStyle = red;
        g.lineWidth = 3.5;
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(cx, cy, x1, y1);
        g.stroke();
        for (let t = 0.04; t < 1; t += 0.052) {
          const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1;
          const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1;
          if (y < 392) line(x, y, x, 394, 1, red);
        }
      };
      cable(-40, 370, 80, 344, 178, 150);
      cable(178, 150, 320, 566, 462, 150);
      cable(462, 150, 540, 344, 640, 372);
      tower(178, 150, 470, 17);
      tower(462, 150, 470, 17);
      rect(-10, 392, 620, 11, red);
      for (let x = 0; x < S; x += 14) line(x, 403, x + 7, 414, 1.4, red);
      rect(-10, 413, 620, 3, red);
      fog(400, 90, "246,230,224", 0.92);
      clouds(440, "250,236,230", 10, 0.42);
      water(478, "110,130,170", "34,52,92");
      const near = ridge(548, 14, "#2F3A52");
      for (let x = 4; x < 190; x += rr(12, 22)) pine(x, near(x) + 8, rr(26, 56), "#232E44");
      for (let x = 450; x < 600; x += rr(12, 22)) pine(x, near(x) + 8, rr(22, 48), "#232E44");
      birds(300, 130, 6, "#525A7A");
    },

    rio() {
      sky([[0, "#4F4C8E"], [0.4, "#B9679A"], [0.68, "#F5946F"], [1, "#FCCB7E"]], 410);
      sun(300, 312, 40, "255,196,130", "#FFE4A8");
      clouds(120, "255,170,160", 9, 0.22);
      ridge(344, 22, "#A8628C");
      fog(312, 66, "250,160,130", 0.5);
      // Corcovado and the statue
      const hill = "#5E3D6E";
      g.fillStyle = hill;
      g.beginPath();
      g.moveTo(-20, 420);
      g.quadraticCurveTo(70, 370, 100, 262);
      g.quadraticCurveTo(122, 190, 146, 192);
      g.quadraticCurveTo(170, 196, 182, 270);
      g.quadraticCurveTo(210, 372, 300, 420);
      g.fill();
      const white = "#FBEBD8";
      rect(136, 180, 20, 16, white);
      poly([[140, 182], [143, 132], [149, 132], [152, 182]], white);
      rect(112, 138, 68, 7, white);
      disc(146, 125, 7, white);
      // Sugarloaf
      const loaf = "#48305E";
      g.fillStyle = loaf;
      g.beginPath();
      g.moveTo(330, 420);
      g.quadraticCurveTo(372, 372, 404, 376);
      g.quadraticCurveTo(428, 372, 436, 330);
      g.quadraticCurveTo(448, 210, 484, 214);
      g.quadraticCurveTo(528, 220, 540, 330);
      g.quadraticCurveTo(552, 398, 620, 420);
      g.fill();
      line(392, 376, 478, 220, 1.4, "#FCE2C0");
      rect(424, 311, 12, 9, "#FCE2C0");
      fog(372, 50, "240,130,130", 0.3);
      skyline(424, 8, 36, "#3D2752", { minW: 8, maxW: 17, windows: "#FFD58A", lit: 0.34 });
      water(428, "190,100,130", "52,34,88", "255,214,170");
      // Sailing boats
      [[210, 462, 1], [360, 488, 0.7]].forEach(([x, y, k]) => {
        poly([[x, y], [x, y - 44 * k], [x + 26 * k, y - 4]], "#FBEBD8");
        poly([[x - 3, y - 4], [x - 3, y - 34 * k], [x - 20 * k, y - 4]], "#EFC9B8");
        poly([[x - 26 * k, y], [x + 30 * k, y], [x + 20 * k, y + 9 * k], [x - 18 * k, y + 9 * k]], "#2A1B40");
      });
      ridge(566, 10, "#25163A");
      palm(48, 600, 196, "#25163A", 26);
      palm(92, 604, 124, "#2D1B44", -16);
      palm(552, 600, 164, "#25163A", -30);
      birds(330, 150, 7, "#48305E");
    },

    rome() {
      sky([[0, "#6D9BC0"], [0.45, "#C7D1C9"], [0.74, "#F9CE90"], [1, "#FBDDA6"]], 420);
      sun(150, 190, 36, "255,224,160", "#FFF3CF");
      clouds(100, "255,236,206", 7, 0.22);
      ridge(330, 16, "#C2A6A0");
      // St Peter's in the distance
      const far = "#A98C96";
      rect(58, 288, 130, 70, far);
      rect(90, 260, 66, 32, far);
      g.fillStyle = far;
      g.beginPath();
      g.ellipse(123, 262, 34, 48, 0, Math.PI, 0);
      g.fill();
      rect(117, 196, 12, 22, far);
      disc(123, 193, 4.5, far);
      skyline(372, 10, 34, "#BC9186", { roof: true });
      fog(310, 76, "250,212,160", 0.62);
      // Colosseum
      const stone = "#B9785A";
      const arches = (x, y, n, w, h, gap) => {
        for (let i = 0; i < n; i++) {
          const ax = x + i * (w + gap);
          g.fillStyle = "#6E3F3C";
          g.beginPath();
          g.moveTo(ax, y + h);
          g.lineTo(ax, y + w / 2);
          g.arc(ax + w / 2, y + w / 2, w / 2, Math.PI, 0);
          g.lineTo(ax + w, y + h);
          g.fill();
        }
      };
      poly([[206, 478], [206, 262], [214, 254], [262, 250], [318, 246], [370, 250], [380, 268], [398, 270], [406, 294], [430, 298], [440, 324], [494, 328], [506, 344], [568, 352], [568, 478]], stone);
      rect(206, 298, 200, 7, "#D69A73");
      rect(206, 356, 362, 7, "#D69A73");
      rect(206, 416, 362, 7, "#D69A73");
      for (let x = 218; x < 372; x += 22) rect(x, 268, 10, 16, "#6E3F3C");
      arches(214, 310, 8, 17, 40, 7);
      arches(214, 368, 15, 17, 42, 7);
      arches(214, 428, 15, 17, 48, 7);
      g.fillStyle = grad(250, 478, [[0, "rgba(255,210,150,0.34)"], [1, "rgba(90,40,50,0.22)"]]);
      g.fillRect(206, 252, 160, 226);
      fog(440, 60, "240,190,140", 0.45);
      ridge(486, 9, "#7C6B48");
      // Umbrella pines
      const pineUp = (x, y, h) => {
        const c = "#35422F";
        g.strokeStyle = c;
        g.lineCap = "round";
        g.lineWidth = h * 0.05;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + h * 0.06, y - h * 0.5, x, y - h * 0.84);
        g.stroke();
        line(x, y - h * 0.7, x - h * 0.2, y - h * 0.88, h * 0.022, c);
        line(x, y - h * 0.66, x + h * 0.2, y - h * 0.86, h * 0.022, c);
        for (let k = 0; k < 60; k++) {
          const a = R() * TAU, d = Math.sqrt(R());
          disc(x + Math.cos(a) * d * h * 0.36, y - h * 0.92 + Math.sin(a) * d * h * 0.09 - (1 - d) * h * 0.03, h * 0.055, c);
        }
      };
      pineUp(86, 560, 230);
      pineUp(170, 532, 140);
      pineUp(556, 556, 172);
      ridge(548, 10, "#4A4A32");
      for (let x = 0; x < S; x += rr(16, 34)) tree(x, 604, rr(8, 18), "#2F3525");
      birds(400, 150, 7, "#6E5560");
    },

    istanbul() {
      sky([[0, "#3F4A86"], [0.4, "#8E6C9E"], [0.7, "#EE9A7C"], [1, "#FBC98A"]], 420);
      sun(150, 312, 34, "255,190,130", "#FFE0AE");
      clouds(120, "255,180,170", 8, 0.2);
      ridge(352, 14, "#9C7194");
      skyline(372, 8, 30, "#8A628A", { roof: true });
      fog(316, 74, "244,166,140", 0.55);
      const c = "#3E2D55";
      const dome = (x, y, r, squash = 0.82) => {
        g.fillStyle = c;
        g.beginPath();
        g.ellipse(x, y, r, r * squash, 0, Math.PI, 0);
        g.fill();
        line(x, y - r * squash, x, y - r * squash - 12, 1.8, c);
        disc(x, y - r * squash - 7, 2.6, c);
      };
      const minaret = (x, top, base) => {
        rect(x - 5, top, 10, base - top, c);
        poly([[x - 6, top], [x, top - 40], [x + 6, top]], c);
        [0.14, 0.34].forEach((t) => {
          const y = top + (base - top) * t;
          rect(x - 9, y, 18, 6, c);
          rect(x - 7, y - 4, 14, 4, "#F6B98C");
        });
      };
      // Hagia Sophia on its hill
      ridge(408, 6, c, 0.8);
      minaret(236, 156, 410);
      minaret(532, 156, 410);
      rect(268, 312, 232, 98, c);
      dome(384, 276, 74, 0.72);
      rect(312, 274, 144, 42, c);
      dome(304, 316, 44);
      dome(464, 316, 44);
      dome(270, 350, 26);
      dome(498, 350, 26);
      for (let x = 322; x < 448; x += 14) rect(x, 284, 5, 11, "#FFCE8C");
      for (let x = 282; x < 490; x += 21) {
        rect(x, 368, 8, 16, "#FFCE8C");
        disc(x + 4, 368, 4, "#FFCE8C");
      }
      minaret(268, 196, 412);
      minaret(500, 196, 412);
      // Galata Tower
      rect(66, 300, 42, 116, "#4A3560");
      rect(61, 288, 52, 16, "#4A3560");
      poly([[64, 290], [87, 232], [110, 290]], "#4A3560");
      line(87, 232, 87, 216, 2, "#4A3560");
      for (let x = 70; x < 104; x += 10) rect(x, 308, 4, 10, "#FFCE8C");
      skyline(424, 8, 28, "#332348", { minW: 10, maxW: 22, windows: "#FFCE8C", lit: 0.24, roof: true });
      water(428, "150,94,140", "34,28,74", "255,206,160");
      // A ferry
      poly([[138, 488], [262, 488], [246, 506], [152, 506]], "#1F1733");
      rect(158, 470, 84, 18, "#F3DCC8");
      rect(176, 458, 36, 12, "#F3DCC8");
      rect(196, 442, 10, 17, "#C2504A");
      for (let x = 164; x < 238; x += 11) rect(x, 475, 5, 7, "#3E2D55");
      birds(200, 130, 9, "#35294E");
      birds(440, 470, 4, "#F3DCC8");
    },

    cairo() {
      sky([[0, "#5F86B4"], [0.4, "#C2B9B7"], [0.68, "#F6C07E"], [1, "#FBD79A"]], 420);
      sun(432, 238, 46, "255,206,130", "#FFEBB8");
      clouds(110, "255,226,190", 6, 0.2);
      ridge(380, 8, "#D7A77C");
      const pyramid = (x, base, h, lit, shade) => {
        poly([[x - h * 0.82, base], [x, base - h], [x + h * 0.2, base]], shade);
        poly([[x + h * 0.2, base], [x, base - h], [x + h * 0.82, base]], lit);
        for (let y = base - h + 10; y < base; y += 9) {
          const t = (y - (base - h)) / h;
          line(x - h * 0.82 * t, y, x + h * 0.82 * t, y, 0.8, "rgba(110,60,50,0.22)");
        }
      };
      pyramid(88, 394, 90, "#D9A070", "#B37A62");
      pyramid(318, 408, 138, "#D69764", "#A56A55");
      pyramid(196, 424, 204, "#E3A86C", "#9C5F4E");
      fog(372, 66, "250,200,140", 0.6);
      // Dunes
      ridge(436, 16, "#E2A766", 0.3);
      ridge(478, 22, "#C9854F", 0.3);
      const front = ridge(532, 18, "#96593E", 0.3);
      // Camel caravan
      const camel = (x, y, k) => {
        const c = "#4A2A2C";
        g.fillStyle = c;
        g.beginPath();
        g.ellipse(x, y - 26 * k, 22 * k, 11 * k, 0, 0, TAU);
        g.fill();
        g.beginPath();
        g.ellipse(x - 2 * k, y - 37 * k, 10 * k, 10 * k, 0, Math.PI, 0);
        g.fill();
        g.strokeStyle = c;
        g.lineCap = "round";
        g.lineWidth = 6 * k;
        g.beginPath();
        g.moveTo(x + 17 * k, y - 28 * k);
        g.quadraticCurveTo(x + 33 * k, y - 26 * k, x + 33 * k, y - 46 * k);
        g.stroke();
        g.beginPath();
        g.ellipse(x + 37 * k, y - 47 * k, 7 * k, 4.4 * k, 0.2, 0, TAU);
        g.fill();
        [-16, -9, 9, 16].forEach((lx, i) => line(x + lx * k, y - 22 * k, x + (lx + (i % 2 ? 3 : -3)) * k, y, 3 * k, c));
        line(x - 21 * k, y - 28 * k, x - 27 * k, y - 16 * k, 2 * k, c);
      };
      [[330, 0.9], [404, 1], [482, 0.82]].forEach(([x, k]) => camel(x, front(x) + 3, k));
      line(366, front(330) - 40, 390, front(404) - 34, 1.2, "#4A2A2C");
      palm(50, 560, 170, "#3F3A2A", 22);
      palm(96, 566, 122, "#4A432E", -10);
      palm(562, 588, 134, "#3F3A2A", -20);
      ridge(580, 8, "#6E3F33", 0.3);
      birds(130, 160, 5, "#6E5058");
    },

    newyork() {
      sky([[0, "#0E1640"], [0.45, "#2E3C74"], [0.75, "#7D76A8"], [1, "#C8A2B8"]], 430);
      for (let i = 0; i < 170; i++) disc(rr(0, S), rr(0, 250), rr(0.4, 1.3), `rgba(255,255,255,${rr(0.3, 0.9)})`);
      sun(470, 108, 30, "210,220,255", "#F3F2FF");
      skyline(390, 40, 130, "#6C6B9C", { minW: 14, maxW: 30, windows: "#F6D9A8", lit: 0.12, spikes: true });
      fog(340, 80, "172,150,190", 0.6);
      const c = "#2B2D58";
      // Empire State
      rect(262, 250, 76, 190, c);
      rect(272, 210, 56, 44, c);
      rect(284, 168, 32, 46, c);
      rect(292, 144, 16, 28, c);
      rect(298, 92, 4, 56, c);
      // Chrysler
      rect(398, 252, 50, 188, c);
      [[22, 232], [17, 214], [12, 198], [8, 184]].forEach(([w, y]) => {
        g.fillStyle = "#A9B4DA";
        g.beginPath();
        g.ellipse(423, y + 20, w, 24, 0, Math.PI, 0);
        g.fill();
      });
      rect(421.5, 134, 3, 52, "#C9D2F0");
      for (let y = 262; y < 420; y += 11) {
        for (let x = 270; x < 332; x += 9) if (R() < 0.45) rect(x, y, 3, 6, "#FFD98E");
        for (let x = 404; x < 442; x += 9) if (R() < 0.45) rect(x, y, 3, 6, "#FFD98E");
      }
      skyline(440, 30, 100, "#232650", { minW: 24, maxW: 48, windows: "#FFD98E", lit: 0.24 });
      fog(392, 60, "150,130,180", 0.3);
      water(444, "90,90,150", "10,16,48", "255,220,170");
      // The Statue of Liberty on her island
      const verd = "#78AE9F";
      poly([[58, 516], [176, 516], [164, 496], [70, 496]], "#0D1231");
      rect(94, 458, 46, 40, "#8C7E92");
      rect(102, 438, 30, 22, "#9C8EA0");
      poly([[105, 440], [110, 388], [124, 388], [130, 440]], verd);
      disc(117, 378, 9, verd);
      for (let k = -3; k <= 3; k++) line(117, 376, 117 + Math.sin(k * 0.42) * 19, 376 - Math.cos(k * 0.42) * 19, 1.8, verd);
      line(123, 392, 140, 354, 5, verd);
      rect(136, 345, 9, 9, verd);
      sun(140.5, 340, 4.5, "255,210,130", "#FFE7A8");
      rect(103, 398, 10, 15, verd);
      // Snow
      for (let i = 0; i < 300; i++) disc(rr(0, S), rr(0, S), rr(0.6, 2.4), `rgba(255,255,255,${rr(0.25, 0.85)})`);
    },
  };

  const out = {};
  Object.keys(cities).forEach((name, i) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIZE;
    g = canvas.getContext("2d");
    g.scale(SIZE / S, SIZE / S);
    seed = 7 + i * 131;
    cities[name]();
    grain(16000, 0.055);
    out[name] = canvas;
  });
  return out;
}

// The jigsaw outlines for a puzzle `side` pieces across. Runs inside Chrome.
// The knob numbers and pointsForward must match src/lib/puzzle.ts.
function seams(side, SIZE) {
  const c = SIZE / side;
  const r = c * 0.17;
  const offset = r * 0.7;
  const half = Math.sqrt(r * r - offset * offset);
  const pointsForward = (piece, below) => {
    let h = piece * 2 + (below ? 1 : 0) + 1;
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    return ((h ^ (h >>> 16)) & 1) === 1;
  };
  const path = new Path2D();
  // One edge from the point (0, 0) down to (0, c), knob towards +x.
  const edge = (flip) => {
    const p = new Path2D();
    const cx = flip * offset;
    const angle = Math.asin(half / r);
    p.moveTo(0, 0);
    p.lineTo(0, c / 2 - half);
    if (flip > 0) p.arc(cx, c / 2, r, Math.PI + angle, Math.PI - angle, false);
    else p.arc(cx, c / 2, r, -angle, angle, true);
    p.lineTo(0, c);
    return p;
  };
  for (let piece = 0; piece < side * side; piece++) {
    const x = piece % side;
    const y = Math.floor(piece / side);
    if (x < side - 1) path.addPath(edge(pointsForward(piece, false) ? 1 : -1), new DOMMatrix([1, 0, 0, 1, (x + 1) * c, y * c]));
    // The same edge turned on its side: x and y swapped.
    if (y < side - 1) path.addPath(edge(pointsForward(piece, true) ? 1 : -1), new DOMMatrix([0, 1, 1, 0, x * c, (y + 1) * c]));
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d");
  g.lineCap = "round";
  g.lineWidth = 3;
  g.translate(2, 2);
  g.strokeStyle = "rgba(255,255,255,0.3)";
  g.stroke(path);
  g.translate(-2, -2);
  g.strokeStyle = "rgba(30,20,45,0.42)";
  g.stroke(path);
  return canvas;
}

const work = mkdtempSync(join(tmpdir(), "puzzles-"));

// Loads a page in Chrome and returns what it wrote into itself.
function run(script) {
  const html = join(work, "page.html");
  writeFileSync(html, `<meta charset="utf-8"><pre id="out"></pre><script>${paint}\n${seams}\n${script}</script>`);
  const dom = execFileSync(
    CHROME,
    ["--headless", "--disable-gpu", `--user-data-dir=${join(work, "profile")}`, "--dump-dom", `file://${html}`],
    { encoding: "utf8", timeout: 90_000, maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] }
  );
  const found = dom.match(/<pre id="out">([^<]+)<\/pre>/);
  if (!found) throw new Error("Chrome didn't draw anything - check the script for a mistake.");
  return JSON.parse(found[1]);
}

const save = (file, dataUrl) => writeFileSync(file, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));

try {
  mkdirSync(OUT, { recursive: true });
  const images = run(`
    const art = paint(${SIZE});
    document.getElementById("out").textContent = JSON.stringify(
      Object.fromEntries(Object.entries(art).map(([n, c]) => [n, c.toDataURL("image/jpeg", 0.84)])));`);
  for (const [name, data] of Object.entries(images)) {
    save(join(OUT, `${name}.jpg`), data);
    console.log(name);
  }

  const lines = run(`
    document.getElementById("out").textContent = JSON.stringify(
      Object.fromEntries([5, 7, 10].map((side) => [side, seams(side, ${SIZE}).toDataURL("image/png")])));`);
  for (const [side, data] of Object.entries(lines)) {
    save(join(OUT, `seams-${side}.png`), data);
    console.log(`seams-${side}`);
  }

  const sheet = process.argv[2];
  if (sheet) {
    const { png } = run(`
      const art = paint(600);
      const names = ["Jan · Sydney","Feb · Paris","Mar · Amsterdam","Apr · Tokyo","May · London","Jun · Venice",
        "Jul · San Francisco","Aug · Rio","Sep · Rome","Oct · Istanbul","Nov · Cairo","Dec · New York"];
      const c = document.createElement("canvas"), W = 4, T = 400, L = 34;
      c.width = W * T + (W + 1) * 14; c.height = 3 * (T + L) + 4 * 14;
      const x = c.getContext("2d");
      x.fillStyle = "#F4EFE6"; x.fillRect(0, 0, c.width, c.height);
      Object.values(art).forEach((a, i) => {
        const px = 14 + (i % W) * (T + 14), py = 14 + Math.floor(i / W) * (T + L + 14);
        x.drawImage(a, px, py, T, T);
        x.fillStyle = "#2B2233"; x.font = "600 22px -apple-system, sans-serif"; x.fillText(names[i], px + 2, py + T + 25);
      });
      document.getElementById("out").textContent = JSON.stringify({ png: c.toDataURL("image/png") });`);
    save(sheet, png);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
