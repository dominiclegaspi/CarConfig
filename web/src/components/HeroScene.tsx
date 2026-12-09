// Landing-page hero: four looping pixel-art driving scenes, one per vehicle
// class (roadster, pickup, coupe, grand tourer).
//
// Everything renders into a tiny low-resolution canvas (roughly 1/4 of the
// screen size) using only whole-pixel rectangles, then CSS scales the canvas
// up with `image-rendering: pixelated`. There is no anti-aliasing and no
// gradients anywhere: sky gradients are solid bands joined by ordered
// (Bayer) dithering, the way 16-bit games did it. The loop runs at a fixed
// 30 fps for the same reason, and stops entirely for users who prefer
// reduced motion.
//
// Each scene has its own small palette (modelled on the earlier painted
// version of this hero): golden-hour coast, midday desert canyon, afternoon
// alpine pass and a neon-lit night street.

import { useEffect, useRef, useState } from "react";

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];

const SCENE_IDS = ["coastal", "trail", "alpine", "night"] as const;

// the page background the scenes melt into at the bottom edge (matches --ink in styles.css)
const GROUND = "#15101c";

// ---------------------------------------------------------------- tiny helpers
const mod = (a: number, n: number) => ((a % n) + n) % n;
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function rect(ctx: Ctx, x: number, y: number, w: number, h: number, c: string) {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const x1 = Math.round(x + w);
  const y1 = Math.round(y + h);
  if (x1 <= x0 || y1 <= y0) return;
  ctx.fillStyle = c;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
}

function disc(ctx: Ctx, cx: number, cy: number, r: number, c: string) {
  ctx.fillStyle = c;
  for (let dy = -r; dy <= r; dy++) {
    const dx = Math.floor(Math.sqrt(r * r - dy * dy) + 0.5);
    ctx.fillRect(Math.round(cx) - dx, Math.round(cy) + dy, dx * 2 + 1, 1);
  }
}

function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, c: string, t = 1) {
  x0 = Math.round(x0);
  y0 = Math.round(y0);
  x1 = Math.round(x1);
  y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  ctx.fillStyle = c;
  for (let i = 0; i < 400; i++) {
    ctx.fillRect(x0, y0, t, t);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}

// scanline polygon fill: crisp edges, no anti-aliasing
function poly(ctx: Ctx, pts: Pt[], c: string) {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  ctx.fillStyle = c;
  const n = pts.length;
  for (let y = Math.floor(minY); y < Math.ceil(maxY); y++) {
    const yc = y + 0.5;
    const xs: number[] = [];
    for (let i = 0; i < n; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[(i + 1) % n];
      if ((y1 <= yc && y2 > yc) || (y2 <= yc && y1 > yc)) xs.push(x1 + ((yc - y1) * (x2 - x1)) / (y2 - y1));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const a = Math.round(xs[i]);
      const b = Math.round(xs[i + 1]);
      if (b > a) ctx.fillRect(a, y, b - a, 1);
    }
  }
}

// call fn for every instance of a repeating, scrolling feature
function each(w: number, spacing: number, offset: number, fn: (x: number, i: number) => void) {
  const first = Math.floor(offset / spacing) - 1;
  for (let i = first; i * spacing - offset < w + spacing; i++) fn(Math.round(i * spacing - offset), i);
}

// ---------------------------------------------------------------- sky (pre-rendered, dithered bands)
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function makeSky(w: number, h: number, skyH: number, stops: string[]): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d")!;
  const n = stops.length;
  const bh = skyH / n;
  for (let i = 0; i < n; i++) rect(ctx, 0, i * bh, w, bh + 1, stops[i]);
  // dither the seams between bands (2x2 pixel dots so the pattern reads chunky)
  const zone = 8;
  for (let i = 0; i < n - 1; i++) {
    const seam = Math.round((i + 1) * bh);
    for (let y = seam - zone / 2; y < seam + zone / 2; y++) {
      const t = (y - (seam - zone / 2)) / zone;
      for (let x = 0; x < w; x++) {
        const th = BAYER[(y >> 1) & 3][(x >> 1) & 3] / 16;
        ctx.fillStyle = t > th ? stops[i + 1] : stops[i];
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return cv;
}

// striped retro sun: four colour bands, with gaps that widen toward the bottom
function stripedSun(ctx: Ctx, cx: number, cy: number, r: number, t: number, clipY: number, cols: [string, string, string, string]) {
  const shift = Math.floor(t * 0.04);
  for (let dy = -r; dy <= r; dy++) {
    const y = cy + dy;
    if (y >= clipY) break;
    const f = (dy + r) / (2 * r);
    if (f > 0.42) {
      const period = 8;
      const gap = Math.floor(((f - 0.42) / 0.58) * 5) + 1;
      if (mod(dy + r * 2 + shift, period) < gap) continue;
    }
    const dx = Math.floor(Math.sqrt(r * r - dy * dy) + 0.5);
    const c = f < 0.3 ? cols[0] : f < 0.55 ? cols[1] : f < 0.8 ? cols[2] : cols[3];
    rect(ctx, cx - dx, y, dx * 2 + 1, 1, c);
  }
}

// chunky pixel cloud: s is the size of one cloud "pixel"
function cloud(ctx: Ctx, x: number, y: number, s: number, c: string, shade: string) {
  rect(ctx, x + 4 * s, y, 8 * s, s, c);
  rect(ctx, x + 2 * s, y + s, 12 * s, s, c);
  rect(ctx, x, y + 2 * s, 16 * s, 2 * s, c);
  rect(ctx, x + s, y + 4 * s, 14 * s, s, shade);
}

// ---------------------------------------------------------------- scenery pieces
function ridge(ctx: Ctx, w: number, baseY: number, amp: number, scroll: number, seed: number, c: string, jag = false, rim?: string) {
  let prevY = -1;
  for (let x = 0; x < w; x++) {
    const wx = x + scroll;
    let v = 0.5 + 0.28 * Math.sin(wx / 41 + seed) + 0.16 * Math.sin(wx / 19 + seed * 2) + 0.06 * Math.sin(wx / 7 + seed * 3);
    if (jag) v = 0.15 + 0.85 * Math.abs(Math.sin(wx / 33 + seed)) * (0.7 + 0.3 * Math.sin(wx / 13 + seed * 2));
    const y = Math.round(baseY - amp * v);
    ctx.fillStyle = c;
    ctx.fillRect(x, y, 1, baseY - y);
    if (rim) {
      // 1px rim light along the crest keeps the silhouette readable against any sky band
      const top = prevY < 0 ? y : Math.min(y, prevY);
      const len = prevY < 0 ? 1 : Math.max(1, Math.abs(y - prevY));
      ctx.fillStyle = rim;
      ctx.fillRect(x, top, 1, len);
    }
    prevY = y;
  }
}

// snow on the upper slice of each peak of a jagged ridge (same maths as ridge())
function snowCaps(ctx: Ctx, w: number, baseY: number, amp: number, scroll: number, seed: number, c: string) {
  ctx.fillStyle = c;
  for (let x = 0; x < w; x++) {
    const wx = x + scroll;
    const v = 0.15 + 0.85 * Math.abs(Math.sin(wx / 33 + seed)) * (0.7 + 0.3 * Math.sin(wx / 13 + seed * 2));
    const y = Math.round(baseY - amp * v);
    if (v > 0.78) ctx.fillRect(x, y, 1, Math.max(1, Math.round((v - 0.76) * 36)));
  }
}

function palm(ctx: Ctx, x: number, baseY: number, hgt: number, t: number, i: number, c: string) {
  const bend = 6 + hash(i) * 6;
  const sway = Math.sin(t * 0.05 + i) * 1.2;
  let tx = x;
  let ty = baseY;
  for (let s = 0; s <= hgt; s++) {
    const u = s / hgt;
    tx = x + bend * u * u + sway * u * u;
    ty = baseY - s;
    ctx.fillStyle = c;
    ctx.fillRect(Math.round(tx), ty, u < 0.5 ? 3 : 2, 1);
  }
  const cx = Math.round(tx);
  const cy = ty;
  const L = hgt * 0.46;
  for (let f = 0; f < 8; f++) {
    const a = -0.35 + (f / 7) * 3.85 + Math.sin(t * 0.06 + f + i) * 0.04;
    let px0 = cx;
    let py0 = cy;
    for (let s = 1; s <= L; s++) {
      const u = s / L;
      const px1 = cx + Math.cos(a) * s;
      const py1 = cy - Math.sin(a) * s * 0.7 + u * u * L * 0.55;
      line(ctx, px0, py0, px1, py1, c, u < 0.55 ? 2 : 1);
      px0 = px1;
      py0 = py1;
    }
  }
}

function cactus(ctx: Ctx, x: number, baseY: number, hgt: number, c: string, hi: string, i: number) {
  rect(ctx, x, baseY - hgt, 4, hgt, c);
  rect(ctx, x + 1, baseY - hgt - 1, 2, 1, c);
  rect(ctx, x + 1, baseY - hgt, 1, hgt, hi);
  const armY = baseY - Math.round(hgt * (0.45 + hash(i) * 0.2));
  rect(ctx, x - 6, armY, 7, 3, c);
  rect(ctx, x - 6, armY - 8, 3, 9, c);
  const armY2 = baseY - Math.round(hgt * 0.62);
  rect(ctx, x + 4, armY2, 7, 3, c);
  rect(ctx, x + 8, armY2 - 7, 3, 8, c);
}

function bush(ctx: Ctx, x: number, baseY: number, r: number, c: string, shade: string) {
  disc(ctx, x, baseY - r, r, c);
  disc(ctx, x + r, baseY - r + 1, r - 1, c);
  rect(ctx, x - r, baseY - 2, r * 3, 2, shade);
}

function pine(ctx: Ctx, x: number, baseY: number, hgt: number, c: string, snow: string) {
  rect(ctx, x, baseY - 5, 3, 5, c);
  const tiers = 4;
  for (let k = 0; k < tiers; k++) {
    const ty = baseY - 5 - (k * hgt) / tiers;
    const half = Math.round(((tiers - k) * hgt) / tiers / 3) + 2;
    for (let r = 0; r < hgt / tiers + 2; r++) {
      const hw = Math.round((half * (r + 1)) / (hgt / tiers + 2));
      rect(ctx, x + 1 - hw, ty - (hgt / tiers + 2) + r, hw * 2 + 1, 1, c);
    }
    rect(ctx, x + 1, ty - (hgt / tiers + 2), 1, 1, snow);
  }
}

// flat-topped canyon butte with a lit crest and horizontal rock strata
function mesa(ctx: Ctx, x: number, baseY: number, w: number, hgt: number, c: string, lite: string, strata: string) {
  const top = baseY - hgt;
  poly(ctx, [[x, baseY], [x + 3, top + hgt * 0.35], [x + 6, top + 2], [x + 9, top], [x + w - 9, top], [x + w - 5, top + 3], [x + w - 3, top + hgt * 0.4], [x + w, baseY]], c);
  rect(ctx, x + 9, top, w - 18, 1, lite);
  for (let y = top + 5; y < baseY - 2; y += 5) rect(ctx, x + 4 + (y - top) * 0.15, y, w - 8 - (y - top) * 0.3, 1, strata);
}

function building(ctx: Ctx, x: number, baseY: number, w: number, hgt: number, body: string, i: number, t: number, lit: string[]) {
  rect(ctx, x, baseY - hgt, w, hgt, body);
  const cols = Math.floor((w - 2) / 4);
  const rows = Math.floor((hgt - 4) / 6);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = hash(i * 31 + r * 7 + c * 3);
      if (v > 0.78) {
        const flick = v > 0.97 && Math.floor(t / 20) % 2 === 0;
        if (!flick) rect(ctx, x + 2 + c * 4, baseY - hgt + 3 + r * 6, 2, 3, lit[Math.floor(v * 10) % lit.length]);
      }
    }
  }
}

// ---------------------------------------------------------------- cars (hand-built pixel polygons)
// Coordinates are in sprite pixels: x runs rear to front, y runs up from the
// ground. Sprites are authored at 2x the old size so there is room for real
// detail: three-tone body shading, glass with pillars and reflections,
// bumpers, mirrors, door handles and spoked wheels. They are never scaled at
// draw time, so every pixel stays square.
type CarType = "roadster" | "truck" | "coupe" | "gt";

interface CarSpec {
  L: number;
  wr: number;
  wx: [number, number];
  body: Pt[];
  top: Pt[]; // roofline, for the highlight
  glass: Pt[];
  pillar: number; // x of the B-pillar, 0 for none
  mirror: [number, number];
  door: [number, number]; // door seam x, handle x
  headY: number;
  tailY: number;
  sill: number; // height of the dark sill band
}

interface CarCol {
  body: string;
  mid: string;
  shade: string;
  hi: string;
  glass: string;
  rim: string;
  tire: string;
  glint: string;
  head: string;
  tail: string;
  skin: string;
}

const dbl = (p: Pt[]): Pt[] => p.map(([x, y]) => [x * 2, y * 2]);

const CARS: Record<CarType, CarSpec> = {
  roadster: {
    L: 124,
    wr: 10,
    wx: [24, 98],
    body: dbl([[0, 4], [0, 10], [3, 11], [20, 11], [24, 14], [29, 17], [31, 17], [33, 13], [48, 12], [58, 10], [62, 8], [62, 4]]),
    top: dbl([[3, 11], [20, 11], [24, 14], [29, 17], [31, 17]]),
    glass: dbl([[25, 14], [29, 16], [30, 14]]),
    pillar: 0,
    mirror: [62, 28],
    door: [66, 74],
    headY: 16,
    tailY: 16,
    sill: 8,
  },
  truck: {
    L: 148,
    wr: 12,
    wx: [26, 118],
    body: dbl([[0, 6], [0, 16], [31, 16], [32, 27], [36, 29], [48, 29], [54, 20], [58, 17], [70, 15], [74, 12], [74, 6]]),
    top: dbl([[0, 16], [31, 16], [32, 27], [36, 29], [48, 29], [54, 20], [58, 17], [70, 15]]),
    glass: dbl([[34, 26], [37, 28], [47, 28], [52, 21], [34, 21]]),
    pillar: 84,
    mirror: [104, 40],
    door: [76, 92],
    headY: 22,
    tailY: 22,
    sill: 10,
  },
  coupe: {
    L: 128,
    wr: 10,
    wx: [26, 100],
    body: dbl([[0, 4], [0, 10], [3, 12], [15, 13], [21, 18], [28, 21], [40, 21], [47, 17], [53, 13], [61, 11], [64, 9], [64, 4]]),
    top: dbl([[3, 12], [15, 13], [21, 18], [28, 21], [40, 21], [47, 17], [53, 13], [61, 11]]),
    glass: dbl([[24, 17], [28, 19], [39, 19], [44, 16], [46, 14], [26, 14]]),
    pillar: 68,
    mirror: [88, 28],
    door: [60, 80],
    headY: 15,
    tailY: 15,
    sill: 8,
  },
  gt: {
    L: 140,
    wr: 10,
    wx: [28, 110],
    body: dbl([[0, 4], [0, 10], [4, 12], [26, 13], [32, 17], [40, 19], [52, 18], [58, 14], [66, 12], [70, 9], [70, 4]]),
    top: dbl([[4, 12], [26, 13], [32, 17], [40, 19], [52, 18], [58, 14], [66, 12]]),
    glass: dbl([[33, 16], [40, 18], [51, 17], [55, 14], [35, 14]]),
    pillar: 86,
    mirror: [108, 27],
    door: [70, 92],
    headY: 15,
    tailY: 15,
    sill: 8,
  },
};

function drawCar(ctx: Ctx, type: CarType, col: CarCol, x: number, y: number, spin: number, bob: number) {
  const s = CARS[type];
  y = y - bob;
  const T = (p: Pt): Pt => [x + p[0], y - p[1]];
  const top = Math.max(...s.body.map((p) => p[1]));

  // soft ground shadow
  rect(ctx, x + 6, y + bob, s.L - 12, 2, col.tire);
  rect(ctx, x + 14, y + bob + 2, s.L - 28, 1, col.tire);

  // body in three tones: dark sill, mid lower panel, lit upper panel
  const clipBody = (fromY: number, toY: number, c: string) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y - toY, 4000, toY - fromY);
    ctx.clip();
    poly(ctx, s.body.map(T), c);
    ctx.restore();
  };
  poly(ctx, s.body.map(T), col.shade);
  clipBody(s.sill + 4, top + 4, col.mid);
  clipBody(s.sill + 12, top + 4, col.body);

  // roofline highlight and a long reflection streak down the flank
  for (let i = 0; i < s.top.length - 1; i++) {
    const a = T(s.top[i]);
    const b = T(s.top[i + 1]);
    line(ctx, a[0], a[1] + 1, b[0], b[1] + 1, col.hi, 2);
  }
  rect(ctx, x + s.door[0] - 18, y - s.sill - 22, s.L * 0.5, 2, col.hi);

  // glass with a diagonal reflection, optional B-pillar
  poly(ctx, s.glass.map(T), col.glass);
  const g = s.glass.map(T);
  const gx = g.map((p) => p[0]);
  const gy = g.map((p) => p[1]);
  const midX = (Math.min(...gx) + Math.max(...gx)) / 2;
  const topY = Math.min(...gy);
  line(ctx, midX - 6, topY + 3, midX + 2, topY + 9, col.glint, 2);
  if (s.pillar) rect(ctx, x + s.pillar, topY, 3, Math.max(...gy) - topY, col.body);
  for (let i = 0; i < g.length; i++) {
    const n = g[(i + 1) % g.length];
    line(ctx, g[i][0], g[i][1], n[0], n[1], col.shade);
  }

  // type-specific parts
  if (type === "roadster") {
    disc(ctx, x + 76, y - 32, 4, col.skin); // driver
    rect(ctx, x + 70, y - 28, 12, 6, col.shade);
  }
  if (type === "truck") {
    rect(ctx, x + 2, y - 34, 58, 2, col.shade); // bed rail
    rect(ctx, x + 2, y - 33, 58, 1, col.hi);
    rect(ctx, x + 76, y - 62, 12, 2, col.head); // cab roof lights
    rect(ctx, x + 144, y - 18, 4, 4, col.tire); // front bumper
  }
  if (type === "gt" || type === "coupe") {
    const sp = type === "gt" ? 26 : 24;
    rect(ctx, x, y - sp - 4, 14, 3, col.shade); // spoiler wing
    rect(ctx, x + 4, y - sp - 1, 2, 5, col.shade);
    rect(ctx, x + 1, y - sp - 4, 12, 1, col.hi);
  }

  // mirror, door seam and handle, sill line
  rect(ctx, x + s.mirror[0], y - s.mirror[1], 6, 4, col.shade);
  rect(ctx, x + s.mirror[0] + 1, y - s.mirror[1], 4, 1, col.hi);
  rect(ctx, x + s.door[0], y - s.sill - 22, 1, 16, col.shade);
  rect(ctx, x + s.door[1], y - s.sill - 20, 8, 2, col.hi);
  rect(ctx, x + 20, y - s.sill - 4, s.L - 40, 2, col.tire);

  // bumpers
  rect(ctx, x, y - 10, 4, 6, col.tire);
  rect(ctx, x + s.L - 4, y - 10, 4, 6, col.tire);

  // wheels: arch, tyre, rim, hub and five rotating spokes
  for (const wxp of s.wx) {
    const cx = x + wxp;
    const cy = y - s.wr;
    disc(ctx, cx, cy, s.wr + 3, col.tire);
    disc(ctx, cx, cy, s.wr, col.tire);
    disc(ctx, cx, cy, s.wr - 3, col.rim);
    disc(ctx, cx, cy, s.wr - 6, col.tire);
    for (let k = 0; k < 5; k++) {
      const a = spin + (k * Math.PI * 2) / 5;
      line(ctx, cx, cy, cx + Math.cos(a) * (s.wr - 3), cy + Math.sin(a) * (s.wr - 3), col.rim, 2);
    }
    disc(ctx, cx, cy, 2, col.glint);
  }

  // lights
  rect(ctx, x + s.L - 6, y - s.headY - 5, 6, 5, col.head);
  rect(ctx, x + s.L - 3, y - s.headY - 5, 3, 2, col.glint);
  rect(ctx, x, y - s.tailY - 6, 4, 6, col.tail);
}

// ---------------------------------------------------------------- road
function road(ctx: Ctx, w: number, h: number, gy: number, rh: number, asphalt: string, edge: string, dash: string, scroll: number) {
  rect(ctx, 0, gy, w, rh, asphalt);
  rect(ctx, 0, gy, w, 1, edge);
  rect(ctx, 0, gy + rh, w, 2, edge);
  each(w, 20, scroll, (x) => rect(ctx, x, gy + Math.round(rh * 0.5), 10, 1, dash));
  // below the road the scene melts into the page background
  rect(ctx, 0, gy + rh + 2, w, h - gy - rh - 2, GROUND);
}

// ---------------------------------------------------------------- scene interface
interface Layout {
  gy: number; // horizon / road top
  rh: number; // road thickness
  carX: number;
  carY: number; // ground contact line for the car
}

interface Scene {
  build(w: number, h: number, lay: Layout): void;
  draw(ctx: Ctx, w: number, h: number, t: number, lay: Layout): void;
}

const bobOf = (t: number, amp = 1) => Math.round(Math.sin(t * 0.42) * 0.5 * amp + 0.25 * amp);

// ================================================================== SCENE 0: Coastal Cruiser (golden hour)
const COAST = {
  // plum, orange, cream
  sky: ["#2a1659", "#43304c", "#5a3857", "#7e4560", "#d9805f", "#f0973b"],
  sun: ["#fff1e0", "#ffcf7d", "#f0973b", "#d9805f"] as [string, string, string, string],
  farRidge: "#5a3857",
  farRim: "#7e4560",
  nearRidge: "#43304c",
  ocean: "#5a3857",
  oceanLine: "#43304c",
  glint: "#ffcf7d",
  sand: "#e7d9c2",
  palm: "#2a1659",
  road: "#2a1659",
  dash: "#e7d9c2",
  car: { body: "#e7d9c2", mid: "#cdbb9f", shade: "#b7a488", hi: "#fff1e0", glass: "#2a1659", rim: "#fff1e0", tire: "#120a2a", glint: "#ffffff", head: "#fff1e0", tail: "#f0973b", skin: "#e7d9c2" },
};

function makeCoastal(): Scene {
  let sky: HTMLCanvasElement;
  return {
    build(w, h, lay) {
      sky = makeSky(w, h, lay.gy - Math.round(lay.gy * 0.2), COAST.sky);
    },
    draw(ctx, w, h, t, lay) {
      const { gy, rh } = lay;
      const oceanH = Math.round(gy * 0.2);
      const oceanTop = gy - oceanH;
      ctx.drawImage(sky, 0, 0);
      const sx = Math.round(w * 0.8);
      const r = Math.round(gy * 0.4);
      stripedSun(ctx, sx, oceanTop - Math.round(r * 0.3), r, t, oceanTop, COAST.sun);

      ridge(ctx, w, oceanTop, gy * 0.42, t * 0.05, 1.3, COAST.farRidge, false, COAST.farRim);
      ridge(ctx, w, oceanTop, gy * 0.22, t * 0.12, 4.1, COAST.nearRidge);

      // ocean with the sun's reflection broken into dashes
      rect(ctx, 0, oceanTop, w, oceanH, COAST.ocean);
      for (let k = 0; k < 4; k++) {
        const y = oceanTop + 1 + k * Math.max(2, Math.floor(oceanH / 4));
        const rw = 34 - k * 8;
        each(rw * 2 + 40, 10 + k * 3, t * (0.2 + k * 0.05), (x) => {
          const px0 = sx - rw + x - 20;
          if (Math.abs(px0 - sx) < rw) rect(ctx, px0, y, 5 + k, 1, COAST.glint);
        });
        rect(ctx, 0, y + 1, w, 1, COAST.oceanLine);
      }

      rect(ctx, 0, gy - 2, w, 4, COAST.sand);
      each(w + 60, 120, t * 0.7, (x, i) => palm(ctx, x, gy + 1, Math.round(gy * (0.4 + hash(i) * 0.25)), t, i, COAST.palm));

      road(ctx, w, h, gy + 2, rh, COAST.road, COAST.sand, COAST.dash, t * 3);
      drawCar(ctx, "roadster", COAST.car, lay.carX - CARS.roadster.L / 2, lay.carY, t * 0.55, bobOf(t));
    },
  };
}

// ================================================================== SCENE 1: Trailhead (midday canyon)
const TRAIL = {
  // terracotta, sand, deep teal
  sky: ["#7fb4cc", "#9cc9d8", "#bfe1ea", "#e9d3a3", "#f0c583", "#e2a77c"],
  sun: "#fff1e0",
  sunHalo: "#f6edc8",
  cloud: "#fff1e0",
  cloudShade: "#bfe1ea",
  mesaFar: "#c98b62",
  mesaFarLit: "#e2a77c",
  mesaFarStrata: "#b87850",
  mesaNear: "#a8613f",
  mesaNearLit: "#c98b62",
  mesaNearStrata: "#8f5234",
  dust: "#e9d3a3",
  bush: "#2f5d6b",
  bushShade: "#1f3f4a",
  cactus: "#2f5d6b",
  cactusHi: "#4a8396",
  road: "#6b3a22",
  dash: "#e9d3a3",
  puffs: ["#fff1e0", "#e9d3a3", "#c98b62"],
  car: { body: "#2f5d6b", mid: "#3f7585", shade: "#1f3f4a", hi: "#4a8396", glass: "#120a2a", rim: "#e9d3a3", tire: "#120a2a", glint: "#fff1e0", head: "#fff1e0", tail: "#a8613f", skin: "#e9d3a3" },
};

function makeTrail(): Scene {
  let sky: HTMLCanvasElement;
  const dust: { x: number; y: number; life: number }[] = [];
  return {
    build(w, h, lay) {
      sky = makeSky(w, h, lay.gy, TRAIL.sky);
      dust.length = 0;
    },
    draw(ctx, w, h, t, lay) {
      const { gy, rh } = lay;
      ctx.drawImage(sky, 0, 0);

      const sr = Math.max(5, Math.round(gy * 0.13));
      const sx = Math.round(w * 0.86);
      const sy = Math.round(gy * 0.3);
      disc(ctx, sx, sy, sr + 2, TRAIL.sunHalo);
      disc(ctx, sx, sy, sr, TRAIL.sun);

      for (let c = 0; c < 3; c++) {
        const span = w + 60;
        const cx = mod(c * (span / 3) + 30 - t * (0.12 + c * 0.04), span) - 30;
        cloud(ctx, cx, Math.round(gy * (0.14 + c * 0.13)), 2, TRAIL.cloud, TRAIL.cloudShade);
      }

      each(w + 200, 130, t * 0.12, (x, i) => mesa(ctx, x, gy, 90 + Math.round(hash(i) * 50), Math.round(gy * (0.3 + hash(i + 9) * 0.25)), TRAIL.mesaFar, TRAIL.mesaFarLit, TRAIL.mesaFarStrata));
      each(w + 200, 110, t * 0.35, (x, i) => mesa(ctx, x + 30, gy, 60 + Math.round(hash(i + 3) * 40), Math.round(gy * (0.15 + hash(i + 5) * 0.16)), TRAIL.mesaNear, TRAIL.mesaNearLit, TRAIL.mesaNearStrata));
      rect(ctx, 0, gy - 2, w, 5, TRAIL.dust);

      each(w + 40, 90, t * 1.1, (x, i) => bush(ctx, x, gy + 3, 3 + Math.round(hash(i) * 2), TRAIL.bush, TRAIL.bushShade));
      each(w + 40, 170, t * 1.3, (x, i) => cactus(ctx, x, gy + 3, Math.round(gy * 0.38) + Math.round(hash(i) * 8), TRAIL.cactus, TRAIL.cactusHi, i));

      road(ctx, w, h, gy + 3, rh, TRAIL.road, TRAIL.dust, TRAIL.dash, t * 3.4);

      // dust kicked up behind the rear wheel
      if (t % 3 === 0) dust.push({ x: lay.carX - CARS.truck.L / 2 + 12, y: lay.carY - 6, life: 0 });
      for (let i = dust.length - 1; i >= 0; i--) {
        const d = dust[i];
        d.life++;
        d.x -= 2.2;
        d.y -= 0.25;
        if (d.life > 18) {
          dust.splice(i, 1);
          continue;
        }
        const s = d.life < 6 ? 5 : d.life < 12 ? 7 : 5;
        rect(ctx, d.x, d.y - s, s, s, d.life < 6 ? TRAIL.puffs[0] : d.life < 12 ? TRAIL.puffs[1] : TRAIL.puffs[2]);
      }

      drawCar(ctx, "truck", TRAIL.car, lay.carX - CARS.truck.L / 2, lay.carY, t * 0.5, bobOf(t, 2));
    },
  };
}

// ================================================================== SCENE 2: Alpine Pass (afternoon)
const ALPINE = {
  // blue, snow cream, red
  sky: ["#2f5d86", "#3a6a93", "#4f80a6", "#6f9bb8", "#8fb7c9", "#bcd3dc", "#e9eef0"],
  sun: "#fff1e0",
  sunHalo: "#e9eef0",
  cloud: "#fff1e0",
  cloudShade: "#bcd3dc",
  farRidge: "#5b7f9e",
  farRim: "#8fb7c9",
  snow: "#fff1e0",
  nearRidge: "#1f3f5c",
  nearRim: "#3a6a93",
  pine: "#16304a",
  pineSnow: "#bcd3dc",
  road: "#16304a",
  edge: "#8fb7c9",
  dash: "#fff1e0",
  smoke: ["#fff1e0", "#bcd3dc", "#6f9bb8"],
  car: { body: "#d9423a", mid: "#b63329", shade: "#8f2420", hi: "#ff6f63", glass: "#0f2236", rim: "#fff1e0", tire: "#0f2236", glint: "#ffffff", head: "#fff1e0", tail: "#ff6f63", skin: "#fff1e0" },
};

function makeAlpine(): Scene {
  let sky: HTMLCanvasElement;
  const smoke: { x: number; y: number; life: number }[] = [];
  return {
    build(w, h, lay) {
      sky = makeSky(w, h, lay.gy, ALPINE.sky);
      smoke.length = 0;
    },
    draw(ctx, w, h, t, lay) {
      const { gy, rh } = lay;
      ctx.drawImage(sky, 0, 0);

      const sr = Math.max(5, Math.round(gy * 0.12));
      const sx = Math.round(w * 0.12);
      const sy = Math.round(gy * 0.36);
      disc(ctx, sx, sy, sr + 2, ALPINE.sunHalo);
      disc(ctx, sx, sy, sr, ALPINE.sun);

      for (let c = 0; c < 3; c++) {
        const span = w + 60;
        const cx = mod(c * (span / 3) + 10 - t * (0.1 + c * 0.05), span) - 30;
        cloud(ctx, cx, Math.round(gy * (0.1 + c * 0.14)), 2, ALPINE.cloud, ALPINE.cloudShade);
      }

      ridge(ctx, w, gy, gy * 0.85, t * 0.08, 2.2, ALPINE.farRidge, true, ALPINE.farRim);
      snowCaps(ctx, w, gy, gy * 0.85, t * 0.08, 2.2, ALPINE.snow);
      ridge(ctx, w, gy, gy * 0.45, t * 0.22, 5.6, ALPINE.nearRidge, true, ALPINE.nearRim);

      each(w + 40, 38, t * 1.4, (x, i) => pine(ctx, x, gy + 4, Math.round(gy * 0.42) + Math.round(hash(i) * 10), ALPINE.pine, ALPINE.pineSnow));

      road(ctx, w, h, gy + 4, rh, ALPINE.road, ALPINE.edge, ALPINE.dash, t * 3.6);

      // tire smoke while drifting
      if (t % 2 === 0) smoke.push({ x: lay.carX - CARS.coupe.L / 2 + 14, y: lay.carY - 4, life: 0 });
      for (let i = smoke.length - 1; i >= 0; i--) {
        const p = smoke[i];
        p.life++;
        p.x -= 2.6;
        p.y -= 0.35;
        if (p.life > 26) {
          smoke.splice(i, 1);
          continue;
        }
        const r = p.life < 8 ? 5 : p.life < 16 ? 8 : 10;
        disc(ctx, p.x, p.y - r, r, p.life < 8 ? ALPINE.smoke[0] : p.life < 16 ? ALPINE.smoke[1] : ALPINE.smoke[2]);
      }

      drawCar(ctx, "coupe", ALPINE.car, lay.carX - CARS.coupe.L / 2, lay.carY, t * 0.6, bobOf(t));
    },
  };
}

// ================================================================== SCENE 3: After Hours (neon night)
const NIGHT = {
  // ink, magenta, cyan
  sky: ["#0a0618", "#120a2a", "#1d1040", "#2a1659", "#3d1f7a", "#6b2fb0"],
  farBuilding: "#2a1659",
  nearBuilding: "#1d1040",
  lit: ["#3de7ff", "#ff3d9a", "#3de7ff", "#ff3d9a", "#ff7ab8"],
  pink: "#ff3d9a",
  cyan: "#3de7ff",
  amber: "#ff7ab8",
  road: "#0a0618",
  dash: "#3d1f7a",
  rain: "#6b2fb0",
  car: { body: "#2a1659", mid: "#1d1040", shade: "#120a2a", hi: "#9b3fc8", glass: "#0a0618", rim: "#3de7ff", tire: "#0a0618", glint: "#3de7ff", head: "#ff7ab8", tail: "#ff3d9a", skin: "#ff7ab8" },
};

function makeNight(): Scene {
  let sky: HTMLCanvasElement;
  const drops = Array.from({ length: 30 }, (_, i) => ({ x: hash(i * 2.3), y: hash(i * 5.1), s: 2 + hash(i) * 2 }));
  return {
    build(w, h, lay) {
      sky = makeSky(w, h, lay.gy, NIGHT.sky);
    },
    draw(ctx, w, h, t, lay) {
      const { gy, rh } = lay;
      ctx.drawImage(sky, 0, 0);

      // far skyline, then near skyline with blinking neon signs
      each(w + 40, 22, t * 0.3, (x, i) => building(ctx, x, gy, 20, Math.round(gy * (0.25 + hash(i) * 0.4)), NIGHT.farBuilding, i, t, NIGHT.lit));
      each(w + 80, 34, t * 0.9, (x, i) => {
        const hh = Math.round(gy * (0.4 + hash(i + 50) * 0.5));
        building(ctx, x, gy, 30, hh, NIGHT.nearBuilding, i + 50, t, NIGHT.lit);
});

      road(ctx, w, h, gy, rh, NIGHT.road, NIGHT.pink, NIGHT.dash, t * 3.8);

      // neon reflections on the wet road
      each(w + 60, 34, t * 0.9, (x, i) => {
        if (hash(i + 77) > 0.4) {
          const c = hash(i + 78) > 0.5 ? NIGHT.pink : NIGHT.cyan;
          for (let r = 1; r < rh; r += 2) rect(ctx, x + 6 + ((r + Math.floor(t / 4)) % 3), gy + r, 12 - r / 3, 1, c);
        }
      });

      drawCar(ctx, "gt", NIGHT.car, lay.carX - CARS.gt.L / 2, lay.carY, t * 0.6, bobOf(t));

      // rain
      for (const d of drops) {
        const y = mod(d.y * h + t * d.s, h);
        const x = mod(d.x * w - t * 0.6, w);
        rect(ctx, x, y, 1, 3, NIGHT.rain);
      }
    },
  };
}

// ---------------------------------------------------------------- component
export function HeroScene() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRefs = [
    useRef<HTMLCanvasElement | null>(null),
    useRef<HTMLCanvasElement | null>(null),
    useRef<HTMLCanvasElement | null>(null),
    useRef<HTMLCanvasElement | null>(null),
  ];
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);

  useEffect(() => {
    const stage = stageRef.current!;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scenes = [makeCoastal(), makeTrail(), makeAlpine(), makeNight()];
    const built: ({ w: number; h: number } | null)[] = [null, null, null, null];
    let frame = 0;
    let last = 0;
    let rafId = 0;

    function layoutFor(w: number, h: number, cssW: number): Layout {
      const gy = Math.round(h * 0.5);
      const rh = Math.round(h * 0.26);
      const carX = Math.round(w * 0.5); // centre of the car
      return { gy, rh, carX, carY: gy + Math.round(rh * 0.78) };
    }

    function render() {
      const i = activeRef.current;
      const canvas = canvasRefs[i].current;
      if (!canvas) return;
      const box = stage.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(box.width));
      const cssH = Math.max(1, Math.round(box.height));
      // integer upscale factor so every logical pixel is the same square size
      const S = Math.max(2, Math.min(4, Math.floor(cssH / 250)));
      const w = Math.ceil(cssW / S);
      const h = Math.ceil(cssH / S);
      const lay = layoutFor(w, h, cssW);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        canvas.style.width = `${w * S}px`;
        canvas.style.height = `${h * S}px`;
        built.fill(null);
      }
      const b = built[i];
      if (!b || b.w !== w || b.h !== h) {
        scenes[i].build(w, h, lay);
        built[i] = { w, h };
      }
      const ctx = canvas.getContext("2d")!;
      ctx.imageSmoothingEnabled = false;
      scenes[i].draw(ctx, w, h, frame, lay);
    }

    function tick(now: number) {
      if (now - last >= 33) {
        last = now;
        frame++;
        render();
      }
      rafId = requestAnimationFrame(tick);
    }

    if (reduced) {
      frame = 200;
      render();
    } else {
      rafId = requestAnimationFrame(tick);
    }

    let intervalId: number | undefined;
    if (!reduced) {
      intervalId = window.setInterval(() => {
        // keep the ref and the state in step without side effects inside a state updater
        const next = (activeRef.current + 1) % SCENE_IDS.length;
        activeRef.current = next;
        setActive(next);
      }, 8000);
    }

    const onResize = () => {
      built.fill(null);
      if (reduced) render();
    };
    window.addEventListener("resize", onResize);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (intervalId) window.clearInterval(intervalId);
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="hero-scene-stage" ref={stageRef} aria-hidden="true">
      {SCENE_IDS.map((id, i) => (
        <div key={id} className={`hero-scene-layer${i === active ? " active" : ""}`}>
          <canvas ref={canvasRefs[i]} />
        </div>
      ))}
    </div>
  );
}
