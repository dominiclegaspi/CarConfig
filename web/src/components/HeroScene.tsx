// Landing-page hero: four looping pixel-art driving scenes, one per vehicle
// class (roadster, pickup, coupe, grand tourer).
//
// Everything renders into a tiny low-resolution canvas (roughly 1/4 of the
// screen size) using only whole-pixel rectangles from one shared 13-colour
// palette, then CSS scales the canvas up with `image-rendering: pixelated`.
// There is no anti-aliasing and no gradients anywhere. Sky gradients are
// built from solid bands joined by ordered (Bayer) dithering, the way
// 16-bit games did it. The scene loop runs at a fixed 30 fps for the same
// reason, and stops entirely for users who prefer reduced motion.

import { useEffect, useRef, useState } from "react";

type Ctx = CanvasRenderingContext2D;
type Pt = [number, number];

// ---------------------------------------------------------------- palette
// Keep these in sync with the CSS variables in styles.css.
const K = {
  void: "#0a0618",
  ink: "#120a2a",
  n1: "#1d1040",
  n2: "#2a1659",
  n3: "#3d1f7a",
  p1: "#6b2fb0",
  p2: "#9b3fc8",
  mag: "#ff3d9a",
  pink: "#ff7ab8",
  org: "#ff8a3d",
  yel: "#ffd23f",
  cream: "#fff1e0",
  cyan: "#3de7ff",
};

const SCENES = [
  { id: "coastal", title: "Coastal Cruiser", sub: "Roadster / golden hour" },
  { id: "trail", title: "Trailhead", sub: "Pickup / desert dusk" },
  { id: "alpine", title: "Alpine Pass", sub: "Coupe / moonlit climb" },
  { id: "night", title: "After Hours", sub: "Grand tourer / neon rain" },
] as const;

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

function makeSky(w: number, h: number, skyH: number, stops: string[], starCount = 0): HTMLCanvasElement {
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
  for (let s = 0; s < starCount; s++) {
    const sx = Math.floor(hash(s * 3.1) * w);
    const sy = Math.floor(hash(s * 7.7) * skyH * 0.75);
    rect(ctx, sx, sy, 1, 1, hash(s * 1.9) > 0.8 ? K.cyan : K.cream);
  }
  return cv;
}

// striped retro sun: yellow to magenta, with gaps that widen toward the bottom
function sun(ctx: Ctx, cx: number, cy: number, r: number, t: number, clipY: number) {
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
    const c = f < 0.3 ? K.yel : f < 0.55 ? K.org : f < 0.8 ? K.mag : K.p2;
    rect(ctx, cx - dx, y, dx * 2 + 1, 1, c);
  }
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
    const a = (-0.35 + (f / 7) * 3.85) + Math.sin(t * 0.06 + f + i) * 0.04;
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

function cactus(ctx: Ctx, x: number, baseY: number, hgt: number, c: string, i: number) {
  rect(ctx, x, baseY - hgt, 4, hgt, c);
  rect(ctx, x + 1, baseY - hgt - 1, 2, 1, c);
  const armY = baseY - Math.round(hgt * (0.45 + hash(i) * 0.2));
  rect(ctx, x - 6, armY, 7, 3, c);
  rect(ctx, x - 6, armY - 8, 3, 9, c);
  const armY2 = baseY - Math.round(hgt * 0.62);
  rect(ctx, x + 4, armY2, 7, 3, c);
  rect(ctx, x + 8, armY2 - 7, 3, 8, c);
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

function mesa(ctx: Ctx, x: number, baseY: number, w: number, hgt: number, c: string, lite: string) {
  const top = baseY - hgt;
  poly(ctx, [[x, baseY], [x + 3, top + hgt * 0.35], [x + 6, top + 2], [x + 9, top], [x + w - 9, top], [x + w - 5, top + 3], [x + w - 3, top + hgt * 0.4], [x + w, baseY]], c);
  rect(ctx, x + 9, top, w - 18, 1, lite);
}

function building(ctx: Ctx, x: number, baseY: number, w: number, hgt: number, body: string, i: number, t: number, lit: string[]) {
  rect(ctx, x, baseY - hgt, w, hgt, body);
  const cols = Math.floor((w - 2) / 4);
  const rows = Math.floor((hgt - 4) / 6);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = hash(i * 31 + r * 7 + c * 3);
      if (v > 0.55) {
        const flick = v > 0.97 && Math.floor(t / 20) % 2 === 0;
        if (!flick) rect(ctx, x + 2 + c * 4, baseY - hgt + 3 + r * 6, 2, 3, lit[Math.floor(v * 10) % lit.length]);
      }
    }
  }
}

// ---------------------------------------------------------------- cars (hand-built pixel polygons)
// Coordinates are in sprite pixels: x runs rear to front, y runs up from the
// ground. Sprites are deliberately NOT scaled, so every pixel stays square.
interface CarSpec {
  L: number;
  wr: number;
  wx: [number, number];
  body: Pt[];
  top: Pt[];
  glass: Pt[];
  head: [number, number, number, number];
  tail: [number, number, number, number];
  shadeY: number;
}

interface CarCol {
  body: string;
  shade: string;
  hi: string;
  glass: string;
  rim: string;
}

const CARS: Record<"roadster" | "truck" | "coupe" | "gt", CarSpec> = {
  roadster: {
    L: 62,
    wr: 5,
    wx: [12, 49],
    body: [[0, 4], [0, 10], [3, 11], [20, 11], [24, 14], [29, 17], [31, 17], [33, 13], [48, 12], [58, 10], [62, 8], [62, 4]],
    top: [[3, 11], [20, 11], [24, 14], [29, 17], [31, 17]],
    glass: [[25, 14], [29, 16], [30, 14]],
    head: [60, 7, 2, 2],
    tail: [0, 7, 2, 3],
    shadeY: 8,
  },
  truck: {
    L: 74,
    wr: 6,
    wx: [13, 59],
    body: [[0, 6], [0, 16], [31, 16], [32, 27], [36, 29], [48, 29], [54, 20], [58, 17], [70, 15], [74, 12], [74, 6]],
    top: [[0, 16], [31, 16], [32, 27], [36, 29], [48, 29], [54, 20], [58, 17], [70, 15]],
    glass: [[34, 26], [37, 28], [47, 28], [52, 21], [34, 21]],
    head: [71, 11, 3, 2],
    tail: [0, 11, 2, 3],
    shadeY: 10,
  },
  coupe: {
    L: 64,
    wr: 5,
    wx: [13, 50],
    body: [[0, 4], [0, 10], [3, 12], [15, 13], [21, 18], [28, 21], [40, 21], [47, 17], [53, 13], [61, 11], [64, 9], [64, 4]],
    top: [[3, 12], [15, 13], [21, 18], [28, 21], [40, 21], [47, 17], [53, 13], [61, 11]],
    glass: [[24, 17], [28, 19], [39, 19], [44, 16], [46, 14], [26, 14]],
    head: [62, 7, 2, 2],
    tail: [0, 7, 2, 3],
    shadeY: 8,
  },
  gt: {
    L: 70,
    wr: 5,
    wx: [14, 55],
    body: [[0, 4], [0, 10], [4, 12], [26, 13], [32, 17], [40, 19], [52, 18], [58, 14], [66, 12], [70, 9], [70, 4]],
    top: [[4, 12], [26, 13], [32, 17], [40, 19], [52, 18], [58, 14], [66, 12]],
    glass: [[33, 16], [40, 18], [51, 17], [55, 14], [35, 14]],
    head: [68, 7, 2, 2],
    tail: [0, 7, 2, 3],
    shadeY: 8,
  },
};

function drawCar(ctx: Ctx, type: keyof typeof CARS, col: CarCol, x: number, y: number, spin: number, bob: number) {
  const s = CARS[type];
  y = y - bob;
  const T = (p: Pt): Pt => [x + p[0], y - p[1]];

  rect(ctx, x + 2, y + bob, s.L - 4, 1, K.void); // contact shadow

  poly(ctx, s.body.map(T), col.shade);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 4000, y - s.shadeY);
  ctx.clip();
  poly(ctx, s.body.map(T), col.body);
  ctx.restore();

  for (let i = 0; i < s.top.length - 1; i++) {
    const a = T(s.top[i]);
    const b = T(s.top[i + 1]);
    line(ctx, a[0], a[1] + 1, b[0], b[1] + 1, col.hi);
  }
  poly(ctx, s.glass.map(T), col.glass);
  const g0 = T(s.glass[0]);
  const g1 = T(s.glass[1]);
  line(ctx, g0[0] + 1, g0[1] + 1, g1[0], g1[1] + 1, K.cream);

  if (type === "roadster") {
    const hx = x + 38;
    const hy = y - 15;
    disc(ctx, hx, hy, 2, K.pink); // driver
    rect(ctx, x + 35, y - 13, 6, 3, col.shade);
  }
  if (type === "truck") {
    rect(ctx, x + 1, y - 17, 29, 1, col.shade); // bed rail
    rect(ctx, x + 38, y - 19, 1, 7, col.shade); // door seam
    rect(ctx, x + 38, y - 31, 6, 1, K.yel); // roof lights
  }
  if (type === "gt" || type === "coupe") {
    const sp = type === "gt" ? 13 : 12;
    rect(ctx, x, y - sp - 2, 7, 2, col.shade);
    rect(ctx, x + 2, y - sp, 1, 2, col.shade);
  }
  rect(ctx, x + 22, y - 9, 18, 1, col.shade); // sill line
  // door seam
  const dx = type === "truck" ? 0 : 34;
  if (dx) rect(ctx, x + dx, y - 13, 1, 5, col.shade);

  // wheel wells + wheels
  for (const wxp of s.wx) {
    const cx = x + wxp;
    const cy = y - s.wr;
    disc(ctx, cx, cy, s.wr + 1, K.void);
    disc(ctx, cx, cy, s.wr, K.void);
    disc(ctx, cx, cy, s.wr - 2, col.rim);
    // one rotating spoke across the rim reads clearly as spin at this size
    const sdx = Math.cos(spin) * (s.wr - 2);
    const sdy = Math.sin(spin) * (s.wr - 2);
    line(ctx, cx - sdx, cy - sdy, cx + sdx, cy + sdy, K.void);
  }

  const [hx, hy, hw, hh] = s.head;
  rect(ctx, x + hx, y - hy - hh, hw, hh, K.yel);
  rect(ctx, x + hx + hw - 1, y - hy - hh, 1, hh, K.cream);
  const [tx, ty, tw, th] = s.tail;
  rect(ctx, x + tx, y - ty - th, tw, th, K.mag);
}

// ---------------------------------------------------------------- road
function road(ctx: Ctx, w: number, h: number, gy: number, rh: number, asphalt: string, edge: string, dash: string, fg: string, scroll: number) {
  rect(ctx, 0, gy, w, rh, asphalt);
  rect(ctx, 0, gy, w, 1, edge);
  rect(ctx, 0, gy + rh, w, 2, edge);
  each(w, 20, scroll, (x) => rect(ctx, x, gy + Math.round(rh * 0.5), 10, 1, dash));
  rect(ctx, 0, gy + rh + 2, w, h - gy - rh - 2, fg);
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

// ================================================================== SCENE 0: Coastal Cruiser
function makeCoastal(): Scene {
  let sky: HTMLCanvasElement;
  return {
    build(w, h, lay) {
      sky = makeSky(w, h, lay.gy - 12, [K.n3, K.p1, K.p2, K.mag, K.pink, K.org], 0);
    },
    draw(ctx, w, h, t, lay) {
      const { gy, rh } = lay;
      ctx.drawImage(sky, 0, 0);
      const sx = Math.round(w * 0.58);
      sun(ctx, sx, gy - 30, 34, t, gy - 12);

      ridge(ctx, w, gy - 12, 26, t * 0.05, 1.3, K.n3);
      ridge(ctx, w, gy - 12, 14, t * 0.12, 4.1, K.n2);

      // ocean
      rect(ctx, 0, gy - 12, w, 12, K.p1);
      for (let r = 0; r < 4; r++) {
        const y = gy - 11 + r * 3;
        const rw = 36 - r * 8;
        each(rw * 2 + 40, 10 + r * 3, t * (0.2 + r * 0.05), (x) => {
          const px0 = sx - rw + x - 20;
          if (Math.abs(px0 - sx) < rw) rect(ctx, px0, y, 5 + r, 1, K.yel);
        });
        rect(ctx, 0, y + 1, w, 1, K.n3);
      }

      // palms (silhouette layer)
      each(w + 60, 150, t * 0.7, (x, i) => palm(ctx, x, gy + 2, 52 + Math.round(hash(i) * 22), t, i, K.ink));

      road(ctx, w, h, gy, rh, K.n2, K.cyan, K.cream, K.ink, t * 3);
      rect(ctx, 0, gy + rh + 2, w, 1, K.mag);

      drawCar(ctx, "roadster", { body: K.mag, shade: K.p2, hi: K.pink, glass: K.cyan, rim: K.cream }, lay.carX, lay.carY, t * 0.55, bobOf(t));
    },
  };
}

// ================================================================== SCENE 1: Trailhead
function makeTrail(): Scene {
  let sky: HTMLCanvasElement;
  const dust: { x: number; y: number; life: number }[] = [];
  return {
    build(w, h, lay) {
      sky = makeSky(w, h, lay.gy, [K.n2, K.p1, K.p2, K.mag, K.org, K.yel], 0);
      dust.length = 0;
    },
    draw(ctx, w, h, t, lay) {
      const { gy, rh } = lay;
      ctx.drawImage(sky, 0, 0);
      sun(ctx, Math.round(w * 0.5), gy - 16, 46, t, gy);

      // low desert buttes keep the sun readable above them
      each(w + 200, 130, t * 0.12, (x, i) => mesa(ctx, x, gy, 90 + Math.round(hash(i) * 50), 16 + Math.round(hash(i + 9) * 14), K.p1, K.pink));
      each(w + 200, 110, t * 0.35, (x, i) => mesa(ctx, x + 30, gy, 60 + Math.round(hash(i + 3) * 40), 8 + Math.round(hash(i + 5) * 12), K.n3, K.p2));
      rect(ctx, 0, gy - 2, w, 4, K.n2);

      each(w + 40, 170, t * 1.2, (x, i) => cactus(ctx, x, gy + 3, 26 + Math.round(hash(i) * 14), K.ink, i));

      road(ctx, w, h, gy + 2, rh, K.n1, K.org, K.yel, K.ink, t * 3.4);
      rect(ctx, 0, gy + rh + 4, w, 1, K.mag);

      // dust kicked up behind the rear wheel
      if (t % 3 === 0) dust.push({ x: lay.carX + 6, y: lay.carY - 3, life: 0 });
      for (let i = dust.length - 1; i >= 0; i--) {
        const d = dust[i];
        d.life++;
        d.x -= 2.2;
        d.y -= 0.25;
        if (d.life > 18) {
          dust.splice(i, 1);
          continue;
        }
        const s = d.life < 6 ? 3 : d.life < 12 ? 4 : 3;
        rect(ctx, d.x, d.y - s, s, s, d.life < 6 ? K.pink : d.life < 12 ? K.p2 : K.p1);
      }

      drawCar(ctx, "truck", { body: K.cream, shade: K.org, hi: K.yel, glass: K.n3, rim: K.yel }, lay.carX, lay.carY, t * 0.5, bobOf(t, 2));
    },
  };
}

// ================================================================== SCENE 2: Alpine Pass
function makeAlpine(): Scene {
  let sky: HTMLCanvasElement;
  const smoke: { x: number; y: number; life: number }[] = [];
  return {
    build(w, h, lay) {
      sky = makeSky(w, h, lay.gy, [K.ink, K.n1, K.n2, K.n3, K.p1, K.p2], 70);
      smoke.length = 0;
    },
    draw(ctx, w, h, t, lay) {
      const { gy, rh } = lay;
      ctx.drawImage(sky, 0, 0);
      // twinkle
      for (let s = 0; s < 6; s++) {
        const sx = Math.floor(hash(s * 5.3 + Math.floor(t / 25)) * w);
        const sy = Math.floor(hash(s * 2.9 + Math.floor(t / 25)) * gy * 0.5);
        rect(ctx, sx, sy, 1, 1, K.cream);
      }
      // moon
      const mx = Math.round(w * 0.7);
      const my = Math.round(gy * 0.3);
      disc(ctx, mx, my, 15, K.cream);
      disc(ctx, mx - 5, my - 3, 3, K.pink);
      disc(ctx, mx + 5, my + 4, 2, K.pink);

      // far range with snow caps (cream pixels on the upper slice of each peak)
      ridge(ctx, w, gy, 84, t * 0.08, 2.2, K.n3, true, K.p2);
      ctx.fillStyle = K.cream;
      for (let x = 0; x < w; x++) {
        const wx = x + t * 0.08;
        const v = 0.15 + 0.85 * Math.abs(Math.sin(wx / 33 + 2.2)) * (0.7 + 0.3 * Math.sin(wx / 13 + 4.4));
        const y = Math.round(gy - 84 * v);
        if (v > 0.78) ctx.fillRect(x, y, 1, Math.max(1, Math.round((v - 0.76) * 36)));
      }
      ridge(ctx, w, gy, 46, t * 0.22, 5.6, K.n1, true, K.n3);

      each(w + 40, 38, t * 1.4, (x, i) => pine(ctx, x, gy + 4, 26 + Math.round(hash(i) * 12), K.ink, K.p1));

      road(ctx, w, h, gy + 4, rh, K.n1, K.cyan, K.cream, K.ink, t * 3.6);
      rect(ctx, 0, gy + rh + 6, w, 1, K.mag);

      // tire smoke while drifting
      if (t % 2 === 0) smoke.push({ x: lay.carX + 8, y: lay.carY - 2, life: 0 });
      for (let i = smoke.length - 1; i >= 0; i--) {
        const p = smoke[i];
        p.life++;
        p.x -= 2.6;
        p.y -= 0.35;
        if (p.life > 26) {
          smoke.splice(i, 1);
          continue;
        }
        const r = p.life < 8 ? 3 : p.life < 16 ? 5 : 6;
        disc(ctx, p.x, p.y - r, r, p.life < 8 ? K.cream : p.life < 16 ? K.pink : K.p2);
      }

      drawCar(ctx, "coupe", { body: K.cyan, shade: K.p1, hi: K.cream, glass: K.n2, rim: K.cream }, lay.carX, lay.carY, t * 0.6, bobOf(t));
    },
  };
}

// ================================================================== SCENE 3: After Hours
function makeNight(): Scene {
  let sky: HTMLCanvasElement;
  const drops = Array.from({ length: 90 }, (_, i) => ({ x: hash(i * 2.3), y: hash(i * 5.1), s: 2 + hash(i) * 2 }));
  const lit = [K.yel, K.cyan, K.pink, K.yel];
  return {
    build(w, h, lay) {
      sky = makeSky(w, h, lay.gy, [K.ink, K.n1, K.n2, K.n3, K.p1], 0);
    },
    draw(ctx, w, h, t, lay) {
      const { gy, rh } = lay;
      ctx.drawImage(sky, 0, 0);
      sun(ctx, Math.round(w * 0.3), gy - 16, 26, t, gy - 6);

      // far skyline, then near skyline
      each(w + 40, 22, t * 0.3, (x, i) => building(ctx, x, gy, 20, 24 + Math.round(hash(i) * 40), K.n3, i, t, lit));
      each(w + 80, 34, t * 0.9, (x, i) => {
        const hh = 40 + Math.round(hash(i + 50) * 60);
        building(ctx, x, gy, 30, hh, K.n1, i + 50, t, lit);
        if (hash(i + 77) > 0.7) {
          const c = hash(i + 78) > 0.5 ? K.mag : K.cyan;
          const on = Math.floor(t / 14 + i) % 6 !== 0;
          if (on) {
            rect(ctx, x + 4, gy - hh - 7, 22, 1, c);
            rect(ctx, x + 4, gy - hh - 1, 22, 1, c);
            rect(ctx, x + 4, gy - hh - 7, 1, 7, c);
            rect(ctx, x + 25, gy - hh - 7, 1, 7, c);
          }
        }
      });

      road(ctx, w, h, gy, rh, K.void, K.mag, K.p2, K.void, t * 3.8);

      // neon reflections on the wet road
      each(w + 60, 34, t * 0.9, (x, i) => {
        if (hash(i + 77) > 0.4) {
          const c = hash(i + 78) > 0.5 ? K.mag : K.cyan;
          for (let r = 1; r < rh; r += 2) rect(ctx, x + 6 + ((r + Math.floor(t / 4)) % 3), gy + r, 12 - r / 3, 1, c);
        }
      });

      // headlight cone
      const hx = lay.carX + CARS.gt.L;
      const hy = lay.carY - 10;
      for (let r = 0; r < 14; r++) {
        const len = 50 - r * 2;
        for (let k = (r + t) % 2; k < len; k += 2) rect(ctx, hx + k, hy - 6 + r, 1, 1, K.yel);
      }

      // underglow
      for (let k = 0; k < CARS.gt.L - 12; k += 2) rect(ctx, lay.carX + 6 + k + (t % 2), lay.carY - 1, 1, 1, K.cyan);

      drawCar(ctx, "gt", { body: K.yel, shade: K.org, hi: K.cream, glass: K.n2, rim: K.cyan }, lay.carX, lay.carY, t * 0.6, bobOf(t));

      // rain
      for (const d of drops) {
        const y = mod(d.y * h + t * d.s, h);
        const x = mod(d.x * w - t * 0.6, w);
        rect(ctx, x, y, 1, 3, K.p2);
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
      const compact = cssW < 1100;
      const gy = Math.round(h * (compact ? 0.4 : 0.55));
      const rh = 30;
      const carX = compact ? Math.round(w * 0.5 - 32) : Math.round(w * 0.62);
      return { gy, rh, carX, carY: gy + rh - 6 };
    }

    function render() {
      const i = activeRef.current;
      const canvas = canvasRefs[i].current;
      if (!canvas) return;
      const rect0 = stage.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(rect0.width));
      const cssH = Math.max(1, Math.round(rect0.height));
      // integer upscale factor so every logical pixel is the same square size
      const S = Math.max(3, Math.min(6, Math.round(cssH / 165)));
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
        const next = (activeRef.current + 1) % SCENES.length;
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
      {SCENES.map((scene, i) => (
        <div key={scene.id} className={`hero-scene-layer${i === active ? " active" : ""}`}>
          <canvas ref={canvasRefs[i]} />
        </div>
      ))}
      <div className="hero-stage-tag" aria-hidden="true">
        <span className="hero-stage-num">
          STAGE {active + 1}/{SCENES.length}
        </span>
        <b>{SCENES[active].title}</b>
        <span>{SCENES[active].sub}</span>
        <span className="hero-stage-dots">
          {SCENES.map((s, i) => (
            <i key={s.id} className={i === active ? "on" : ""} />
          ))}
        </span>
      </div>
    </div>
  );
}
