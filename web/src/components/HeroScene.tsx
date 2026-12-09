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

// ---------------------------------------------------------------- cars
// Side-profile sprites. Each silhouette is a short list of control points that
// is rounded with Chaikin subdivision, then filled with a stepped tonal ramp
// (roof, belt-line highlight, flank, shadowed sill), outlined, and fitted with
// glass, panel lines, mirrors, lights and spoked wheels. Everything is plain
// whole-pixel fills, so edges stay crisp. Coordinates are sprite units: x runs
// rear to front, y runs up from the ground; `k` scales the whole sprite.
type CarType = "roadster" | "truck" | "coupe" | "gt";

interface CarCol {
  body: string;
  glass: string;
  rim: string;
  tire: string;
  glint: string;
  head: string;
  tail: string;
  skin: string;
}

function hexRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexRgb(a);
  const [r2, g2, b2] = hexRgb(b);
  const f = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  return `#${f(r1, r2)}${f(g1, g2)}${f(b1, b2)}`;
}

function chaikin(pts: Pt[], iters = 2): Pt[] {
  let p = pts;
  for (let it = 0; it < iters; it++) {
    const out: Pt[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    p = out;
  }
  return p;
}

interface CarSpec {
  L: number;
  body: Pt[];
  glass: Pt[];
  belt: number; // height of the shoulder / belt line
  wheels: [number, number][]; // x, radius
  pillar: number; // x of the B-pillar, 0 for none
  doors: [number, number][]; // seam top x, bottom x
  handle: number;
  mirror: [number, number];
  head: [number, number]; // x, y of headlight
  tailY: number;
  sillY: number; // height of the sill line
}

// Proportions come from the real cars, at one shared scale of 20 mm per unit:
//   roadster = Mazda MX-5 (3915 long, 2310 wheelbase, 1230 high, 195/50R16)
//   coupe    = Toyota GR86 (4265 long, 2575 wheelbase, 1310 high, 215/45R17)
//   gt       = Porsche 911 Carrera, 992 (4519 long, 2450 wheelbase, 1289 high)
//   truck    = Toyota Tacoma double cab, 5 ft bed (5410 long, 3350 wheelbase, 1877 high)
const rawCars: Record<CarType, CarSpec> = {
  roadster: {
    L: 196,
    body: [[8, 7], [0, 20], [1, 31], [8, 36], [40, 37], [70, 37], [84, 39], [95, 37], [97, 52], [101, 53], [112, 39], [132, 37], [156, 34], [178, 30], [191, 23], [195, 15], [191, 8], [170, 7], [30, 7]],
    glass: [[98, 50], [101, 51], [110, 40], [103, 40]],
    belt: 38,
    wheels: [[39, 15], [154, 15]],
    pillar: 0,
    doors: [[80, 78], [120, 122]],
    handle: 100,
    mirror: [106, 44],
    head: [182, 17],
    tailY: 22,
    sillY: 13,
  },
  coupe: {
    L: 213,
    body: [[8, 7], [0, 18], [1, 33], [8, 43], [22, 46], [34, 48], [60, 57], [84, 64], [102, 65], [122, 63], [140, 54], [153, 44], [168, 42], [188, 37], [205, 30], [212, 22], [210, 11], [200, 7], [172, 6.5], [44, 6.5]],
    glass: [[78, 48], [92, 62], [120, 61], [144, 48]],
    belt: 46,
    wheels: [[43, 16], [172, 16]],
    pillar: 114,
    doors: [[74, 72], [142, 146]],
    handle: 118,
    mirror: [144, 52],
    head: [199, 22],
    tailY: 26,
    sillY: 13,
  },
  gt: {
    L: 226,
    body: [[9, 6], [0, 20], [2, 38], [9, 48], [26, 51], [56, 58], [90, 64], [118, 65], [138, 60], [150, 51], [162, 43], [182, 40], [205, 35], [220, 27], [226, 17], [222, 9], [212, 6], [190, 6], [60, 6]],
    glass: [[92, 48], [108, 62], [134, 60], [152, 49]],
    belt: 47,
    wheels: [[54, 17.5], [176, 17.5]],
    pillar: 0,
    doors: [[90, 86], [152, 156]],
    handle: 128,
    mirror: [148, 52],
    head: [212, 20],
    tailY: 30,
    sillY: 12,
  },
  truck: {
    L: 270,
    body: [[6, 13], [0, 24], [0, 60], [5, 62], [76, 62], [82, 63], [86, 90], [92, 95], [160, 95], [168, 93], [196, 66], [204, 63], [250, 60], [264, 55], [270, 46], [270, 28], [264, 19], [256, 12], [240, 11.5], [60, 11.5]],
    glass: [[92, 66], [94, 91], [158, 91], [170, 89], [190, 68], [190, 66]],
    belt: 64,
    wheels: [[50, 20], [217.5, 20]],
    pillar: 130,
    doors: [[96, 94], [172, 176]],
    handle: 150,
    mirror: [190, 72],
    head: [256, 36],
    tailY: 44,
    sillY: 20,
  },
};

const CARS = {} as Record<CarType, CarSpec>;
(Object.keys(rawCars) as CarType[]).forEach((k) => {
  CARS[k] = { ...rawCars[k], body: chaikin(rawCars[k].body), glass: chaikin(rawCars[k].glass, 1) };
});

function drawCar(ctx: Ctx, type: CarType, col: CarCol, cx: number, gy: number, spin: number, bob: number, k: number) {
  const s = CARS[type];
  const x0 = Math.round(cx - (s.L * k) / 2);
  const y0 = gy - bob;
  const T = (p: Pt): Pt => [x0 + p[0] * k, y0 - p[1] * k];
  const U = (v: number) => Math.max(1, Math.round(v * k));

  const t0 = mix(col.body, "#ffffff", 0.45); // belt-line highlight
  const t1 = mix(col.body, "#ffffff", 0.18); // roof and pillars
  const t2 = col.body;
  const t3 = mix(col.body, "#000000", 0.22);
  const t4 = mix(col.body, "#000000", 0.42);
  const line0 = mix(col.body, "#000000", 0.72);

  // shadow under the car
  rect(ctx, x0 + 6 * k, y0 + 1, (s.L - 12) * k, 2, mix(GROUND, "#000000", 0.5));

  // paint: stepped tonal bands inside the silhouette
  const body = s.body.map(T);
  const band = (hiU: number, loU: number, c: string) => {
    const yTop = Math.round(y0 - hiU * k);
    const yBot = Math.round(y0 - loU * k);
    if (yBot <= yTop) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, yTop, 4000, yBot - yTop);
    ctx.clip();
    poly(ctx, body, c);
    ctx.restore();
  };
  const b = s.belt;
  band(400, b + 4, t1);
  band(b + 4, b - 1, t0);
  band(b - 1, b - 14, t2);
  band(b - 14, b - 26, t3);
  band(b - 26, -10, t4);

  // glass: dark top, brighter lower half, diagonal reflections
  const sky = "#8fd0f0";
  const glass = s.glass.map(T);
  poly(ctx, glass, col.glass);
  const gTop = Math.min(...glass.map((p) => p[1]));
  const gBot = Math.max(...glass.map((p) => p[1]));
  const gl = Math.min(...glass.map((p) => p[0]));
  const gr = Math.max(...glass.map((p) => p[0]));
  const gMid = Math.round((gTop + gBot) / 2);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, gMid, 4000, gBot - gMid + 1);
  ctx.clip();
  poly(ctx, glass, mix(col.glass, sky, 0.3));
  ctx.restore();
  const refl = mix(col.glass, sky, 0.7);
  line(ctx, gl + (gr - gl) * 0.3, gBot, gl + (gr - gl) * 0.3 + (gBot - gTop) * 0.7, gTop, refl, 2);
  line(ctx, gl + (gr - gl) * 0.5, gBot, gl + (gr - gl) * 0.5 + (gBot - gTop) * 0.7, gTop, refl, 1);
  if (s.pillar) rect(ctx, x0 + s.pillar * k, gTop, U(4), gBot - gTop + 1, t1);
  for (let i = 0; i < glass.length; i++) {
    const n = glass[(i + 1) % glass.length];
    line(ctx, glass[i][0], glass[i][1], n[0], n[1], line0);
  }

  // type-specific parts
  if (type === "roadster") {
    disc(ctx, x0 + 82 * k, y0 - 47 * k, U(5), col.skin); // driver
    rect(ctx, x0 + 72 * k, y0 - 44 * k, U(18), U(6), t4); // seat back and headrest
  }
  if (type === "truck") {
    rect(ctx, x0 + 6 * k, y0 - 62 * k, U(72), U(3), t0); // bed rail
    rect(ctx, x0 + 6 * k, y0 - 56 * k, U(72), U(3), t4); // inner bed shadow
    rect(ctx, x0 + 92 * k, y0 - 100 * k, U(66), U(3), t3); // roof edge
  }
  // panel lines, handle, mirror
  for (const [xt, xb] of s.doors) line(ctx, x0 + xt * k, y0 - (b - 2) * k, x0 + xb * k, y0 - 15 * k, t4);
  rect(ctx, x0 + s.handle * k, y0 - (b - 9) * k, U(9), U(2), t0);
  rect(ctx, x0 + s.mirror[0] * k, y0 - s.mirror[1] * k, U(9), U(6), t3);
  rect(ctx, x0 + s.mirror[0] * k, y0 - s.mirror[1] * k, U(9), U(1), t0);
  rect(ctx, x0 + 20 * k, y0 - s.sillY * k, (s.L - 44) * k, U(2), t4); // sill

  // body outline
  for (let i = 0; i < body.length; i++) {
    const n = body[(i + 1) % body.length];
    line(ctx, body[i][0], body[i][1], n[0], n[1], line0);
  }

  // bumpers, lights, exhaust
  rect(ctx, x0, y0 - 22 * k, U(5), U(10), line0);
  rect(ctx, x0 + (s.L - 6) * k, y0 - 22 * k, U(6), U(10), line0);
  rect(ctx, x0 + (s.head[0] - 4) * k, y0 - (s.head[1] + 8) * k, U(14), U(9), col.head);
  rect(ctx, x0 + (s.head[0] + 6) * k, y0 - (s.head[1] + 8) * k, U(4), U(4), col.glint);
  rect(ctx, x0 + (s.head[0] - 4) * k, y0 - (s.head[1] - 2) * k, U(16), U(4), line0); // grille
  rect(ctx, x0 + 1 * k, y0 - (s.tailY + 6) * k, U(7), U(8), col.tail);
  rect(ctx, x0 + 1 * k, y0 - (s.tailY + 6) * k, U(7), U(2), mix(col.tail, "#ffffff", 0.4));
  rect(ctx, x0 - 2 * k, y0 - 20 * k, U(6), U(4), "#6c6c78"); // exhaust

  // wheels: arch shadow, tyre, rim with five rotating spokes
  for (const [wx, wr] of s.wheels) {
    const cxp = x0 + wx * k;
    const cyp = y0 - wr * k;
    const r = Math.max(4, Math.round(wr * k));
    disc(ctx, cxp, cyp, r + U(5), line0);
    disc(ctx, cxp, cyp, r, col.tire);
    disc(ctx, cxp, cyp, Math.round(r * 0.74), mix(col.rim, "#000000", 0.45));
    disc(ctx, cxp, cyp, Math.round(r * 0.66), col.rim);
    disc(ctx, cxp, cyp, Math.round(r * 0.42), mix(col.rim, "#000000", 0.55));
    for (let n = 0; n < 5; n++) {
      const a = spin + (n * Math.PI * 2) / 5;
      line(ctx, cxp, cyp, cxp + Math.cos(a) * r * 0.66, cyp + Math.sin(a) * r * 0.66, col.rim, 2);
    }
    disc(ctx, cxp, cyp, Math.max(2, Math.round(r * 0.18)), col.glint);
  }
}

// one scale for every car so a sprite never outgrows a narrow screen
const carScale = (w: number) => Math.min(0.62, Math.max(0.36, (w * 0.2) / 220));


// ---------------------------------------------------------------- scenery props
function bird(ctx: Ctx, x: number, y: number, flap: number, c: string) {
  const up = flap % 2 === 0 ? -1 : 0;
  rect(ctx, x - 3, y + up, 2, 1, c);
  rect(ctx, x - 1, y + 1 + up, 1, 1, c);
  rect(ctx, x, y, 1, 1, c);
  rect(ctx, x + 1, y + 1 + up, 1, 1, c);
  rect(ctx, x + 2, y + up, 2, 1, c);
}

function sailboat(ctx: Ctx, x: number, y: number, hull: string, sail: string) {
  rect(ctx, x - 5, y, 11, 1, hull);
  rect(ctx, x - 4, y + 1, 9, 1, hull);
  poly(ctx, [[x, y - 10], [x, y - 1], [x + 6, y - 1]], sail);
  poly(ctx, [[x - 1, y - 7], [x - 1, y - 1], [x - 5, y - 1]], sail);
}

function utilityPole(ctx: Ctx, x: number, baseY: number, hgt: number, c: string) {
  rect(ctx, x, baseY - hgt, 1, hgt, c);
  rect(ctx, x - 3, baseY - hgt + 1, 7, 1, c);
  rect(ctx, x - 2, baseY - hgt + 4, 5, 1, c);
}

function rock(ctx: Ctx, x: number, baseY: number, s: number, c: string, hi: string) {
  poly(ctx, [[x - s, baseY], [x - s * 0.6, baseY - s * 0.8], [x + s * 0.3, baseY - s], [x + s, baseY]], c);
  rect(ctx, x - Math.round(s * 0.4), baseY - Math.round(s * 0.8), Math.round(s * 0.7), 1, hi);
}

function streetLamp(ctx: Ctx, x: number, baseY: number, hgt: number, c: string, glow: string, bulb: string) {
  rect(ctx, x, baseY - hgt, 2, hgt, c);
  rect(ctx, x, baseY - hgt, 7, 2, c);
  rect(ctx, x + 5, baseY - hgt + 2, 3, 1, bulb);
  // dithered cone of light under the lamp
  for (let r = 0; r < 12; r++) {
    for (let k = -r; k <= r; k += 2) if (((r + k) & 3) === 0) rect(ctx, x + 6 + k, baseY - hgt + 3 + r, 1, 1, glow);
  }
}

function chalet(ctx: Ctx, x: number, baseY: number, wd: number, ht: number, wall: string, roof: string, snow: string, win: string) {
  rect(ctx, x, baseY - ht, wd, ht, wall);
  poly(ctx, [[x - 3, baseY - ht], [x + wd / 2, baseY - ht - Math.round(wd * 0.5)], [x + wd + 3, baseY - ht]], roof);
  poly(ctx, [[x - 1, baseY - ht - 1], [x + wd / 2, baseY - ht - Math.round(wd * 0.5) + 1], [x + wd + 1, baseY - ht - 1]], snow);
  rect(ctx, x + 3, baseY - ht + 3, 3, 3, win);
  rect(ctx, x + wd - 7, baseY - ht + 3, 3, 3, win);
}

function moon(ctx: Ctx, x: number, y: number, r: number, c: string, bg: string) {
  disc(ctx, x, y, r, c);
  disc(ctx, x + Math.round(r * 0.5), y - 1, r - 1, bg);
}

// ---------------------------------------------------------------- road
function road(ctx: Ctx, w: number, h: number, gy: number, rh: number, asphalt: string, edge: string, dash: string, scroll: number) {
  rect(ctx, 0, gy, w, rh, asphalt);
  rect(ctx, 0, gy, w, 1, edge);
  rect(ctx, 0, gy + rh, w, 2, edge);
  // worn asphalt: faint flecks streaming past at road speed
  ctx.globalAlpha = 0.14;
  each(w, 9, scroll * 1.15, (x, i) => {
    const row = 2 + Math.floor(hash(i * 3.7) * (rh - 4));
    if (hash(i * 1.3) > 0.45) rect(ctx, x, gy + row, 1 + (i & 1), 1, dash);
  });
  ctx.globalAlpha = 1;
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

      // sailboats drifting on the water
      each(w + 120, 170, t * 0.3, (x, i) => sailboat(ctx, x, oceanTop + 9 + (i & 1) * 5, COAST.palm, COAST.sand));

      // gulls
      for (let b = 0; b < 4; b++) {
        const bx = mod(b * (w / 4) + 20 - t * (0.5 + b * 0.08), w + 24) - 12;
        bird(ctx, Math.round(bx), Math.round(gy * (0.16 + b * 0.07) + Math.sin(t * 0.05 + b) * 2), Math.floor(t / 8) + b, COAST.palm);
      }

      rect(ctx, 0, gy - 2, w, 4, COAST.sand);
      // small far palms then big near palms
      each(w + 60, 56, t * 0.45, (x, i) => palm(ctx, x + 14, gy + 1, Math.round(gy * 0.2), t, i + 40, COAST.palm));
      each(w + 60, 120, t * 0.9, (x, i) => palm(ctx, x, gy + 1, Math.round(gy * (0.4 + hash(i) * 0.25)), t, i, COAST.palm));
      // guard rail along the shoulder
      rect(ctx, 0, gy - 1, w, 1, COAST.farRim);
      each(w + 20, 18, t * 3.2, (x) => rect(ctx, x, gy - 3, 1, 5, COAST.palm));

      road(ctx, w, h, gy + 2, rh, COAST.road, COAST.sand, COAST.dash, t * 3);
      drawCar(ctx, "roadster", COAST.car, lay.carX, lay.carY, t * 0.45, bobOf(t), carScale(w));

      // foreground beach grass, passing fast
      each(w + 40, 46, t * 5, (x, i) => {
        const g = lay.gy + rh + 7;
        for (let k = -2; k <= 2; k++) rect(ctx, x + k * 2, g - 6 + Math.abs(k) * 2 - (i & 1), 1, 6 - Math.abs(k) * 2 + (i & 1), COAST.palm);
      });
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

      // hawk circling
      bird(ctx, Math.round(mod(w * 0.3 - t * 0.4, w + 20) - 10), Math.round(gy * 0.2 + Math.sin(t * 0.04) * 3), Math.floor(t / 9), TRAIL.mesaNearStrata);

      // telephone poles with sagging wires
      each(w + 120, 100, t * 1.8, (x) => {
        utilityPole(ctx, x, gy + 1, Math.round(gy * 0.34), TRAIL.mesaNearStrata);
        const top = gy + 1 - Math.round(gy * 0.34) + 1;
        line(ctx, x, top, x + 50, top + 4, TRAIL.mesaNearStrata, 1);
        line(ctx, x + 50, top + 4, x + 100, top, TRAIL.mesaNearStrata, 1);
      });

      each(w + 40, 90, t * 1.1, (x, i) => bush(ctx, x, gy + 3, 3 + Math.round(hash(i) * 2), TRAIL.bush, TRAIL.bushShade));
      each(w + 40, 170, t * 1.3, (x, i) => cactus(ctx, x, gy + 3, Math.round(gy * 0.38) + Math.round(hash(i) * 8), TRAIL.cactus, TRAIL.cactusHi, i));

      road(ctx, w, h, gy + 3, rh, TRAIL.road, TRAIL.dust, TRAIL.dash, t * 3.4);

      // dust kicked up behind the rear wheel
      if (t % 6 === 0) dust.push({ x: lay.carX - (CARS.truck.L * carScale(w)) / 2 + 8, y: lay.carY - 8, life: 0 });
      for (let i = dust.length - 1; i >= 0; i--) {
        const d = dust[i];
        d.life++;
        d.x -= 4.4;
        d.y -= 0.25;
        if (d.life > 14) {
          dust.splice(i, 1);
          continue;
        }
        const s = d.life < 6 ? 5 : d.life < 12 ? 7 : 5;
        rect(ctx, d.x, d.y - s, s, s, d.life < 6 ? TRAIL.puffs[0] : d.life < 12 ? TRAIL.puffs[1] : TRAIL.puffs[2]);
      }

      drawCar(ctx, "truck", TRAIL.car, lay.carX, lay.carY, t * 0.4, bobOf(t, 1), carScale(w));

      // foreground rocks and grass
      each(w + 40, 74, t * 5, (x, i) => {
        const g = lay.gy + rh + 7;
        rock(ctx, x, g, 4 + (i & 3), TRAIL.mesaNear, TRAIL.mesaNearLit);
        if (i % 3 === 0) rect(ctx, x + 9, g - 4, 1, 4, TRAIL.bush);
      });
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

      // distant pines, a chalet, then the near tree line
      each(w + 40, 26, t * 0.6, (x, i) => pine(ctx, x, gy + 2, Math.round(gy * 0.22) + Math.round(hash(i + 20) * 6), ALPINE.nearRim, ALPINE.pineSnow));
      each(w + 200, 260, t * 1.1, (x) => chalet(ctx, x, gy + 3, 22, 10, "#8f2420", ALPINE.pine, ALPINE.snow, "#ffe0a3"));
      rect(ctx, 0, gy + 1, w, 3, ALPINE.snow);
      each(w + 20, 20, t * 3.4, (x) => rect(ctx, x, gy - 2, 1, 5, ALPINE.edge));
      rect(ctx, 0, gy - 1, w, 1, ALPINE.edge);
      each(w + 40, 38, t * 1.4, (x, i) => pine(ctx, x, gy + 4, Math.round(gy * 0.42) + Math.round(hash(i) * 10), ALPINE.pine, ALPINE.pineSnow));

      road(ctx, w, h, gy + 4, rh, ALPINE.road, ALPINE.edge, ALPINE.dash, t * 3.6);

      // tire smoke while drifting
      if (t % 4 === 0) smoke.push({ x: lay.carX - (CARS.coupe.L * carScale(w)) / 2 + 8, y: lay.carY - 6, life: 0 });
      for (let i = smoke.length - 1; i >= 0; i--) {
        const p = smoke[i];
        p.life++;
        p.x -= 5;
        p.y -= 0.35;
        if (p.life > 20) {
          smoke.splice(i, 1);
          continue;
        }
        const r = p.life < 8 ? 5 : p.life < 16 ? 8 : 10;
        disc(ctx, p.x, p.y - r, r, p.life < 8 ? ALPINE.smoke[0] : p.life < 16 ? ALPINE.smoke[1] : ALPINE.smoke[2]);
      }

      drawCar(ctx, "coupe", ALPINE.car, lay.carX, lay.carY, t * 0.45, bobOf(t), carScale(w));

      // foreground fence posts with snow caps, then falling snow
      each(w + 40, 40, t * 5, (x) => {
        const g = lay.gy + rh + 8;
        rect(ctx, x, g - 12, 2, 12, ALPINE.pine);
        rect(ctx, x - 1, g - 13, 4, 2, ALPINE.snow);
      });
      for (let f = 0; f < 40; f++) {
        const fx = mod(hash(f * 1.7) * w - t * 0.7 + Math.sin(t * 0.03 + f) * 3, w);
        const fy = mod(hash(f * 3.1) * h + t * (0.8 + hash(f) * 0.8), h);
        rect(ctx, fx, fy, 1 + (f & 1), 1 + (f & 1), ALPINE.snow);
      }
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
  car: { body: "#5b34b0", mid: "#1d1040", shade: "#120a2a", hi: "#9b3fc8", glass: "#0a0618", rim: "#3de7ff", tire: "#0a0618", glint: "#3de7ff", head: "#ff7ab8", tail: "#ff3d9a", skin: "#ff7ab8" },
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

      // stars
      for (let k = 0; k < 36; k++) {
        const sy = hash(k * 4.7) * gy * 0.55;
        if (((t >> 3) + k) % 7 !== 0) rect(ctx, hash(k * 1.9) * w, sy, 1, 1, k % 3 === 0 ? NIGHT.cyan : "#ffe0a3");
      }
      // far skyline, then near skyline with blinking neon signs
      each(w + 40, 22, t * 0.3, (x, i) => building(ctx, x, gy, 20, Math.round(gy * (0.25 + hash(i) * 0.4)), NIGHT.farBuilding, i, t, NIGHT.lit));
      moon(ctx, Math.round(w * 0.82), Math.round(gy * 0.12), Math.max(4, Math.round(gy * 0.065)), "#ffe0a3", NIGHT.sky[0]);
      each(w + 80, 34, t * 0.9, (x, i) => {
        const hh = Math.round(gy * (0.4 + hash(i + 50) * 0.5));
        building(ctx, x, gy, 30, hh, NIGHT.nearBuilding, i + 50, t, NIGHT.lit);
});

      // street lamps along the far kerb
      each(w + 80, 90, t * 1.6, (x) => streetLamp(ctx, x, gy + 1, Math.round(gy * 0.36), NIGHT.dash, "#4a2a80", "#ffe0a3"));

      road(ctx, w, h, gy, rh, NIGHT.road, NIGHT.pink, NIGHT.dash, t * 3.8);

      // neon reflections on the wet road
      each(w + 60, 34, t * 0.9, (x, i) => {
        if (hash(i + 77) > 0.4) {
          const c = hash(i + 78) > 0.5 ? NIGHT.pink : NIGHT.cyan;
          for (let r = 1; r < rh; r += 2) rect(ctx, x + 6 + ((r + Math.floor(t / 4)) % 3), gy + r, 12 - r / 3, 1, c);
        }
      });

      drawCar(ctx, "gt", NIGHT.car, lay.carX, lay.carY, t * 0.45, bobOf(t), carScale(w));

      // foreground lamp posts sweeping past
      each(w + 80, 260, t * 5.5, (x) => streetLamp(ctx, x, lay.gy + rh + 9, Math.round(gy * 0.62), NIGHT.dash, "#3d1f7a", "#ff7ab8"));

      // rain
      for (const d of drops) {
        const y = mod(d.y * h + t * d.s * 1.4, h);
        const x = mod(d.x * w - t * 0.9, w);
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
      const rh = Math.round(h * 0.23);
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
      const S = Math.max(2, Math.min(4, Math.floor(cssH / 360)));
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
      scenes[i].draw(ctx, w, h, frame * 2, lay);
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
      frame = 100;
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
