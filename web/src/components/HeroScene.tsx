// Full-bleed, cycling illustrated driving scenes behind the landing hero.
// Pure canvas + requestAnimationFrame, no image assets — four hand-drawn
// scenes (coastal convertible, off-road truck, alpine coupe, rainy night GT)
// with real proportions (wheelbase/height ratios per body style) and small
// physics touches: wheel spin tied to travel speed, terrain-sampled
// suspension bounce off-road, cornering lean in the mountains, particle
// dust/rain. Ported from a standalone prototype into React: all mutable
// animation state lives in module-scope closures (matching the prototype),
// and the effect below owns the requestAnimationFrame/interval lifecycle so
// nothing keeps running after this component unmounts.

import { useEffect, useRef, useState } from "react";

type Ctx = CanvasRenderingContext2D;

const SCENES = [
  { id: "coastal", title: "Coastal Cruiser", sub: "Convertible · golden hour, shoreline highway" },
  { id: "trail", title: "Trailhead", sub: "Pickup truck · midday, canyon backroad" },
  { id: "alpine", title: "Alpine Pass", sub: "Sports coupe · afternoon, switchback climb" },
  { id: "night", title: "After Hours", sub: "Grand tourer · midnight, rain-slicked avenue" },
] as const;

function clamp(v: number, a: number, b: number) {
  return Math.min(b, Math.max(a, v));
}

// ---------------------------------------------------------------- canvas sizing
function ensureSize(canvas: HTMLCanvasElement & { _bw?: number; _bh?: number }) {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  // a wide desktop window at devicePixelRatio 2 is 4x the backing-store pixels
  // of the same window at 1x — cap more aggressively once the canvas gets wide,
  // since the ambient background doesn't need retina sharpness to read well
  const maxDpr = w > 900 ? 1.4 : 2;
  const dpr = clamp(window.devicePixelRatio || 1, 1, maxDpr);
  const bw = Math.round(w * dpr);
  const bh = Math.round(h * dpr);
  if (canvas._bw !== bw || canvas._bh !== bh) {
    canvas.width = bw;
    canvas.height = bh;
    canvas._bw = bw;
    canvas._bh = bh;
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  return { w, h };
}

// ---------------------------------------------------------------- shared car renderer
type CarType = "roadster" | "truck" | "coupe" | "gt";

const CAR_PRESETS: Record<CarType, { heightRatio: number; wheelRatio: number }> = {
  roadster: { heightRatio: 0.4, wheelRatio: 0.255 },
  truck: { heightRatio: 0.58, wheelRatio: 0.3 },
  coupe: { heightRatio: 0.36, wheelRatio: 0.235 },
  gt: { heightRatio: 0.36, wheelRatio: 0.225 },
};

interface CarPalette {
  body: string;
  bodyLight?: string;
  bodyShade: string;
  glass: string;
}

interface CarOpts {
  x: number;
  gY: number;
  L: number;
  type: CarType;
  bob: number;
  wheelSpin: number;
  lean?: number;
  headlights?: boolean;
  taillightGlow?: string;
  palette: CarPalette;
}

function drawWheel(ctx: Ctx, cx: number, cy: number, r: number, spin: number, rimColor: string, tireColor: string) {
  ctx.save();
  const tireGrad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
  tireGrad.addColorStop(0, "#2c2825");
  tireGrad.addColorStop(1, tireColor);
  ctx.fillStyle = tireGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = rimColor;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = tireColor;
  ctx.lineWidth = Math.max(1, r * 0.16);
  ctx.translate(cx, cy);
  ctx.rotate(spin);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * r * 0.48, Math.sin(a) * r * 0.48);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(20,18,16,0.9)";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.arc(-r * 0.18, -r * 0.62, r * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function bodyPathRoadster(ctx: Ctx, x: number, gY: number, L: number, H: number) {
  ctx.beginPath();
  ctx.moveTo(x, gY - H * 0.34);
  ctx.quadraticCurveTo(x - L * 0.01, gY - H * 0.55, x + L * 0.08, gY - H * 0.58);
  ctx.bezierCurveTo(x + L * 0.16, gY - H * 0.78, x + L * 0.24, gY - H * 0.94, x + L * 0.36, gY - H * 0.94);
  ctx.bezierCurveTo(x + L * 0.44, gY - H * 0.94, x + L * 0.47, gY - H * 0.8, x + L * 0.5, gY - H * 0.62);
  ctx.bezierCurveTo(x + L * 0.62, gY - H * 0.6, x + L * 0.78, gY - H * 0.55, x + L * 0.9, gY - H * 0.46);
  ctx.quadraticCurveTo(x + L * 0.99, gY - H * 0.42, x + L, gY - H * 0.3);
  ctx.lineTo(x + L, gY - H * 0.18);
  ctx.lineTo(x, gY - H * 0.18);
  ctx.closePath();
}

function bodyPathCoupe(ctx: Ctx, x: number, gY: number, L: number, H: number, gt: boolean) {
  const roofH = gt ? H * 0.86 : H * 0.98;
  ctx.beginPath();
  ctx.moveTo(x, gY - H * 0.32);
  ctx.quadraticCurveTo(x - L * 0.01, gY - H * 0.5, x + L * 0.07, gY - H * 0.52);
  ctx.bezierCurveTo(x + L * 0.14, gY - H * 0.7, x + L * 0.22, gY - roofH, x + L * 0.38, gY - roofH);
  ctx.bezierCurveTo(x + L * 0.54, gY - roofH, x + L * 0.6, gY - roofH * 0.98, x + L * 0.66, gY - H * 0.62);
  ctx.bezierCurveTo(x + L * 0.76, gY - H * 0.58, x + L * 0.86, gY - H * 0.5, x + L * 0.94, gY - H * 0.4);
  ctx.quadraticCurveTo(x + L * 0.99, gY - H * 0.36, x + L, gY - H * 0.24);
  ctx.lineTo(x + L, gY - H * 0.16);
  ctx.lineTo(x, gY - H * 0.16);
  ctx.closePath();
}

function bodyPathTruck(ctx: Ctx, x: number, gY: number, L: number, H: number) {
  const bedTop = gY - H * 0.52;
  const cabX = x + L * 0.46;
  ctx.beginPath();
  ctx.moveTo(x, gY - H * 0.28);
  ctx.lineTo(x, bedTop);
  ctx.lineTo(x + L * 0.03, bedTop - H * 0.03);
  ctx.lineTo(cabX, bedTop - H * 0.02);
  ctx.bezierCurveTo(cabX, gY - H * 0.78, cabX + L * 0.02, gY - H * 0.95, cabX + L * 0.1, gY - H * 0.96);
  ctx.lineTo(x + L * 0.62, gY - H * 0.96);
  ctx.bezierCurveTo(x + L * 0.68, gY - H * 0.96, x + L * 0.71, gY - H * 0.88, x + L * 0.73, gY - H * 0.58);
  ctx.bezierCurveTo(x + L * 0.84, gY - H * 0.55, x + L * 0.93, gY - H * 0.48, x + L * 0.98, gY - H * 0.4);
  ctx.quadraticCurveTo(x + L, gY - H * 0.36, x + L, gY - H * 0.26);
  ctx.lineTo(x + L, gY - H * 0.16);
  ctx.lineTo(x, gY - H * 0.16);
  ctx.closePath();
}

function drawCar(ctx: Ctx, opts: CarOpts) {
  const preset = CAR_PRESETS[opts.type];
  const H = opts.L * preset.heightRatio;
  const wheelD = opts.L * preset.wheelRatio;
  const r = wheelD / 2;
  const gY = opts.gY - opts.bob;
  const { x, L } = opts;

  ctx.save();
  if (opts.lean) {
    ctx.translate(x + L * 0.5, gY - H * 0.4);
    ctx.rotate(opts.lean);
    ctx.translate(-(x + L * 0.5), -(gY - H * 0.4));
  }

  const shadowW = L * 1.02;
  const grad = ctx.createRadialGradient(x + L * 0.5, opts.gY, 2, x + L * 0.5, opts.gY, shadowW * 0.5);
  grad.addColorStop(0, "rgba(0,0,0,0.38)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(x + L * 0.5, opts.gY + r * 0.15, shadowW * 0.5, r * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  const rearWX = x + L * 0.22;
  const frontWX = x + L * 0.8;
  drawWheel(ctx, rearWX, gY - r, r, opts.wheelSpin, "#26221e", "#0c0a09");
  drawWheel(ctx, frontWX, gY - r, r, opts.wheelSpin, "#26221e", "#0c0a09");

  const bodyGrad = ctx.createLinearGradient(x, gY - H, x, gY);
  bodyGrad.addColorStop(0, opts.palette.bodyLight || opts.palette.body);
  bodyGrad.addColorStop(0.55, opts.palette.body);
  bodyGrad.addColorStop(1, opts.palette.bodyShade);

  const bodyPath = () => {
    if (opts.type === "truck") bodyPathTruck(ctx, x, gY, L, H);
    else if (opts.type === "roadster") bodyPathRoadster(ctx, x, gY, L, H);
    else bodyPathCoupe(ctx, x, gY, L, H, opts.type === "gt");
  };

  bodyPath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.lineWidth = Math.max(1, L * 0.006);
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.stroke();

  if (opts.type !== "roadster") {
    ctx.save();
    bodyPath();
    ctx.clip();
    ctx.fillStyle = opts.palette.glass;
    ctx.beginPath();
    if (opts.type === "truck") {
      ctx.moveTo(x + L * 0.49, gY - H * 0.92);
      ctx.lineTo(x + L * 0.68, gY - H * 0.92);
      ctx.lineTo(x + L * 0.63, gY - H * 0.62);
      ctx.lineTo(x + L * 0.5, gY - H * 0.62);
      ctx.closePath();
    } else {
      ctx.moveTo(x + L * 0.25, gY - H * 0.94);
      ctx.quadraticCurveTo(x + L * 0.38, gY - H * 1.0, x + L * 0.58, gY - H * 0.94);
      ctx.lineTo(x + L * 0.54, gY - H * 0.64);
      ctx.lineTo(x + L * 0.28, gY - H * 0.64);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();
  } else {
    ctx.fillStyle = opts.palette.bodyShade;
    ctx.beginPath();
    ctx.ellipse(x + L * 0.4, gY - H * 0.72, L * 0.028, H * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // lower rocker cladding
  ctx.save();
  bodyPath();
  ctx.clip();
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  ctx.fillRect(x, gY - H * 0.3, L, H * 0.3);
  ctx.restore();

  // roofline / hood gloss
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.32)";
  ctx.lineWidth = Math.max(1, L * 0.006);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x + L * 0.58, gY - H * (opts.type === "truck" ? 0.52 : 0.5));
  ctx.quadraticCurveTo(x + L * 0.8, gY - H * 0.5, x + L * 0.92, gY - H * 0.4);
  ctx.stroke();
  ctx.restore();

  // side mirror
  ctx.fillStyle = opts.palette.bodyShade;
  ctx.beginPath();
  const mx = x + L * 0.56;
  const my = gY - H * (opts.type === "truck" ? 0.66 : 0.6);
  ctx.moveTo(mx, my);
  ctx.lineTo(mx + L * 0.025, my - H * 0.03);
  ctx.lineTo(mx + L * 0.03, my + H * 0.02);
  ctx.closePath();
  ctx.fill();

  // front running-light strip
  ctx.save();
  ctx.fillStyle = "rgba(255,244,214,0.9)";
  ctx.shadowColor = "rgba(255,224,160,0.8)";
  ctx.shadowBlur = L * 0.02;
  const rl = { x: x + L * 0.9, y: gY - H * 0.36, w: L * 0.05, h: H * 0.04 };
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(rl.x, rl.y, rl.w, rl.h, H * 0.02);
  else ctx.rect(rl.x, rl.y, rl.w, rl.h);
  ctx.fill();
  ctx.restore();

  if (opts.taillightGlow) {
    ctx.fillStyle = opts.taillightGlow;
    ctx.shadowColor = opts.taillightGlow;
    ctx.shadowBlur = L * 0.05;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - L * 0.008, gY - H * 0.42, L * 0.03, H * 0.1, L * 0.01);
    else ctx.rect(x, gY - H * 0.42, L * 0.02, H * 0.1);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  if (opts.headlights) {
    ctx.save();
    const hx = x + L;
    const hy = gY - H * 0.34;
    const cone = ctx.createLinearGradient(hx, hy, hx + L * 0.9, hy);
    cone.addColorStop(0, "rgba(255,235,190,0.35)");
    cone.addColorStop(1, "rgba(255,235,190,0)");
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(hx, hy - H * 0.05);
    ctx.lineTo(hx + L * 0.9, hy - H * 0.32);
    ctx.lineTo(hx + L * 0.9, hy + H * 0.32);
    ctx.lineTo(hx, hy + H * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#fff3d6";
    ctx.beginPath();
    ctx.arc(hx - L * 0.01, hy, L * 0.014, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// ---------------------------------------------------------------- generic parallax helpers
function drawRepeating(w: number, spacing: number, offset: number, drawOne: (px: number) => void) {
  const start = -(((offset % spacing) + spacing) % spacing);
  for (let px = start; px < w + spacing; px += spacing) drawOne(px);
}

function skyGradient(ctx: Ctx, w: number, h: number, stops: [number, string][]) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  for (const [pos, color] of stops) g.addColorStop(pos, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

// ================================================================== SCENE 0: Coastal Cruiser
function makeCoastal() {
  const state = { scroll: 0, gulls: [{ p: 0.15 }, { p: 0.55 }, { p: 0.8 }] };
  return function renderCoastal(ctx: Ctx, w: number, h: number, frame: number) {
    const gY = h * 0.78;
    skyGradient(ctx, w, h, [
      [0, "#43304c"],
      [0.42, "#c9707a"],
      [0.68, "#f0973b"],
      [1, "#f0973b"],
    ]);

    const sunX = w * 0.66;
    const sunY = h * 0.4;
    const sunR = h * 0.15;
    const sg = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, sunR);
    sg.addColorStop(0, "#fff2d0");
    sg.addColorStop(0.5, "#ffcf7d");
    sg.addColorStop(1, "rgba(255,207,125,0)");
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();

    const oceanTop = h * 0.55;
    const og = ctx.createLinearGradient(0, oceanTop, 0, gY);
    og.addColorStop(0, "#7a5570");
    og.addColorStop(1, "#4a3a63");
    ctx.fillStyle = og;
    ctx.fillRect(0, oceanTop, w, gY - oceanTop);

    ctx.save();
    ctx.globalAlpha = 0.5;
    for (let wRow = 0; wRow < 5; wRow++) {
      const wy = oceanTop + (gY - oceanTop) * (0.15 + wRow * 0.18);
      ctx.strokeStyle = "rgba(255,224,170,0.5)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const phase = state.scroll * (0.4 + wRow * 0.08);
      for (let wx = -20; wx < w + 20; wx += 6) {
        const yy = wy + Math.sin((wx + phase) * 0.05 + wRow) * 2.2;
        wx === -20 ? ctx.moveTo(wx, yy) : ctx.lineTo(wx, yy);
      }
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = "rgba(30,20,30,0.55)";
    ctx.lineWidth = 1.6;
    state.gulls.forEach((gu, gi) => {
      const gx = ((gu.p * w * 1.4 - state.scroll * 0.6) % (w + 120)) - 60;
      const gy = h * 0.22 + Math.sin(frame * 0.03 + gi) * 6 + gi * 14;
      const flap = Math.sin(frame * 0.2 + gi) * 5;
      ctx.beginPath();
      ctx.moveTo(gx - 8, gy - flap);
      ctx.quadraticCurveTo(gx, gy + 4, gx + 8, gy - flap);
      ctx.stroke();
    });

    ctx.fillStyle = "#caa06b";
    ctx.beginPath();
    ctx.moveTo(0, gY);
    ctx.bezierCurveTo(w * 0.25, gY - h * 0.03, w * 0.6, gY + h * 0.02, w, gY - h * 0.01);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    drawRepeating(w, 260, state.scroll * 0.5, (px) => {
      const by = gY - h * 0.02;
      const th = h * 0.22;
      const sway = Math.sin(frame * 0.016 + px * 0.02) * 0.055;
      ctx.save();
      ctx.translate(px, by);
      ctx.rotate(sway);

      ctx.fillStyle = "#241a2e";
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.quadraticCurveTo(-2, -th * 0.45, 3, -th * 0.6);
      ctx.quadraticCurveTo(5, -th * 0.82, 6, -th);
      ctx.lineTo(2.4, -th);
      ctx.quadraticCurveTo(1, -th * 0.8, -0.5, -th * 0.58);
      ctx.quadraticCurveTo(-2.5, -th * 0.28, -2.5, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "rgba(0,0,0,0.4)";
      ctx.lineWidth = 1;
      for (let bk = 0; bk < 4; bk++) {
        const byy = -th * (0.14 + bk * 0.17);
        ctx.beginPath();
        ctx.moveTo(-3 + bk * 0.5, byy);
        ctx.lineTo(4 - bk * 0.4, byy - 3);
        ctx.stroke();
      }

      const cx = 4;
      const cy = -th;
      for (let lf = 0; lf < 7; lf++) {
        const la = (lf / 7) * Math.PI * 1.7 - Math.PI * 0.85;
        const len = th * (0.62 + (lf % 3) * 0.09);
        const dx = Math.cos(la);
        const dy = Math.sin(la) * 0.75 + 0.28;
        const midx = cx + dx * len * 0.55;
        const midy = cy + dy * len * 0.55 - 4;
        const endx = cx + dx * len;
        const endy = cy + dy * len + 6;
        ctx.fillStyle = "#241a2e";
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.quadraticCurveTo(midx, midy - 6, endx, endy);
        ctx.quadraticCurveTo(midx, midy + 5, cx, cy);
        ctx.closePath();
        ctx.fill();
        if (dx > 0.15) {
          ctx.strokeStyle = "rgba(255,206,140,0.35)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.quadraticCurveTo(midx, midy - 6, endx, endy);
          ctx.stroke();
        }
      }
      ctx.fillStyle = "#171020";
      ctx.beginPath();
      ctx.arc(cx - 2, cy + 6, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 3, cy + 8, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy + 10, 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    });

    const roadTop = gY - h * 0.01;
    ctx.fillStyle = "#26201c";
    ctx.fillRect(0, roadTop, w, h - roadTop);
    ctx.fillStyle = "rgba(255,224,170,0.7)";
    drawRepeating(w, 60, state.scroll * 3, (px) => {
      ctx.fillRect(px, roadTop + (h - roadTop) * 0.5 - 1.5, 26, 3);
    });

    const L = w * 0.16;
    const carX = w * 0.36;
    const bob = Math.sin(frame * 0.09) * h * 0.003;
    const scarfFlap = Math.sin(frame * 0.25) * 0.3;

    ctx.save();
    ctx.strokeStyle = "rgba(255,246,225,0.4)";
    ctx.lineWidth = 2;
    for (let cst = 0; cst < 3; cst++) {
      const csy = roadTop + (h - roadTop) * (0.62 + cst * 0.09);
      ctx.beginPath();
      ctx.moveTo(carX - L * 0.28, csy);
      ctx.lineTo(carX - L * 0.68 - cst * 12, csy);
      ctx.stroke();
    }
    ctx.restore();

    drawCar(ctx, {
      x: carX,
      gY: roadTop + (h - roadTop) * 0.86,
      L,
      type: "roadster",
      bob,
      wheelSpin: frame * 0.62,
      palette: { body: "#e7d9c2", bodyLight: "#faf3e6", bodyShade: "#b7a488", glass: "rgba(40,30,26,0.5)" },
    });

    ctx.save();
    ctx.fillStyle = "#d94f4f";
    ctx.beginPath();
    const fx = carX + L * 0.34;
    const fy = roadTop + (h - roadTop) * 0.86 - L * 0.4;
    ctx.moveTo(fx, fy);
    ctx.quadraticCurveTo(fx - L * 0.1, fy - L * 0.02 + scarfFlap * 6, fx - L * 0.2, fy + L * 0.01);
    ctx.quadraticCurveTo(fx - L * 0.1, fy + L * 0.05, fx, fy + L * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    state.scroll += 3.0;
  };
}

// ================================================================== SCENE 1: Trailhead
function makeTrail() {
  const state = { scroll: 0 };
  const terrain = (x: number) => Math.sin(x * 0.013) * 7 + Math.sin(x * 0.031 + 2) * 4 + Math.sin(x * 0.007 + 1) * 9;

  return function renderTrail(ctx: Ctx, w: number, h: number, frame: number) {
    const gY = h * 0.8;
    skyGradient(ctx, w, h, [
      [0, "#bfe1ea"],
      [0.55, "#e9d3a3"],
      [1, "#f0c583"],
    ]);

    ctx.fillStyle = "#fff8e6";
    ctx.beginPath();
    ctx.arc(w * 0.78, h * 0.18, h * 0.045, 0, Math.PI * 2);
    ctx.fill();

    drawRepeating(w, 340, state.scroll * 0.25, (px) => {
      ctx.fillStyle = "#c98b62";
      ctx.beginPath();
      ctx.moveTo(px, gY - h * 0.06);
      ctx.lineTo(px + 60, gY - h * 0.3);
      ctx.lineTo(px + 130, gY - h * 0.28);
      ctx.lineTo(px + 190, gY - h * 0.08);
      ctx.lineTo(px, gY - h * 0.06);
      ctx.closePath();
      ctx.fill();
    });
    drawRepeating(w, 260, state.scroll * 0.5, (px) => {
      ctx.fillStyle = "#a8613f";
      ctx.beginPath();
      ctx.moveTo(px - 20, gY - h * 0.03);
      ctx.lineTo(px + 40, gY - h * 0.22);
      ctx.lineTo(px + 100, gY - h * 0.2);
      ctx.lineTo(px + 150, gY - h * 0.02);
      ctx.closePath();
      ctx.fill();
    });

    ctx.fillStyle = "#9c7248";
    ctx.beginPath();
    ctx.moveTo(0, gY);
    for (let tx = 0; tx <= w; tx += 12) ctx.lineTo(tx, gY - h * 0.01 - terrain(tx + state.scroll) * (h / 900));
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    drawRepeating(w, 180, state.scroll * 1.6, (px) => {
      ctx.fillStyle = "#5b3f2a";
      ctx.beginPath();
      ctx.ellipse(px, gY + h * 0.05, 10, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#6f7d43";
      ctx.beginPath();
      ctx.arc(px + 6, gY + h * 0.03, 5, 0, Math.PI * 2);
      ctx.fill();
    });

    const L = w * 0.19;
    const carX = w * 0.34;
    const worldX = carX + state.scroll;
    const rearBounce = terrain(worldX + L * 0.22) * (h / 4200);
    const frontBounce = terrain(worldX + L * 0.8) * (h / 4200);
    const bob = (rearBounce + frontBounce) * 0.5;
    const baseGY = gY + h * 0.02;

    ctx.save();
    const dustCount = 13;
    for (let d = 0; d < dustCount; d++) {
      const dp = (frame * 3.4 + d * 31) % 100;
      const dAge = dp / 100;
      const dx = carX + L * 0.1 - dAge * L * 1.35 + Math.sin(d) * 6;
      const dy = baseGY - Math.abs(bob) * 4 - dAge * h * 0.06 + Math.sin(d * 3) * 4;
      const dr = (4 + (d % 4)) * (0.5 + dAge);
      ctx.globalAlpha = 0.32 * (1 - dAge);
      ctx.fillStyle = "#cbb08a";
      ctx.beginPath();
      ctx.arc(dx, dy, dr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    drawCar(ctx, {
      x: carX,
      gY: baseGY,
      L,
      type: "truck",
      bob,
      wheelSpin: frame * 0.7,
      palette: { body: "#5c6b4a", bodyLight: "#7c8c62", bodyShade: "#3c4630", glass: "rgba(30,34,26,0.55)" },
    });

    state.scroll += 4.2;
  };
}

// ================================================================== SCENE 2: Alpine Pass
function makeAlpine() {
  const state = { scroll: 0 };
  return function renderAlpine(ctx: Ctx, w: number, h: number, frame: number) {
    const gY = h * 0.8;
    skyGradient(ctx, w, h, [
      [0, "#3a6a93"],
      [0.5, "#8fb7c9"],
      [0.8, "#f2d9a0"],
      [1, "#f4c987"],
    ]);

    drawRepeating(w, 400, state.scroll * 0.2, (px) => {
      ctx.fillStyle = "#7d93a8";
      ctx.beginPath();
      ctx.moveTo(px, gY - h * 0.1);
      ctx.lineTo(px + 90, gY - h * 0.42);
      ctx.lineTo(px + 150, gY - h * 0.3);
      ctx.lineTo(px + 230, gY - h * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.beginPath();
      ctx.moveTo(px + 70, gY - h * 0.37);
      ctx.lineTo(px + 90, gY - h * 0.42);
      ctx.lineTo(px + 108, gY - h * 0.36);
      ctx.lineTo(px + 90, gY - h * 0.33);
      ctx.closePath();
      ctx.fill();
    });
    drawRepeating(w, 300, state.scroll * 0.45, (px) => {
      ctx.fillStyle = "#3f5f52";
      ctx.beginPath();
      ctx.moveTo(px, gY - h * 0.02);
      ctx.lineTo(px + 70, gY - h * 0.22);
      ctx.lineTo(px + 160, gY - h * 0.18);
      ctx.lineTo(px + 220, gY - h * 0.01);
      ctx.closePath();
      ctx.fill();
    });
    drawRepeating(w, 90, state.scroll * 1.3, (px) => {
      ctx.fillStyle = "#213a30";
      ctx.beginPath();
      ctx.moveTo(px, gY + h * 0.06);
      ctx.lineTo(px + 14, gY - h * 0.06);
      ctx.lineTo(px + 28, gY + h * 0.06);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(px + 4, gY + h * 0.02);
      ctx.lineTo(px + 14, gY - h * 0.1);
      ctx.lineTo(px + 24, gY + h * 0.02);
      ctx.closePath();
      ctx.fill();
    });

    const roadTop = gY;
    const curve = Math.sin(frame * 0.012) * w * 0.05;
    ctx.fillStyle = "#38352f";
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, roadTop);
    ctx.quadraticCurveTo(w * 0.5 + curve, roadTop - h * 0.02, w, roadTop);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(230,220,205,0.6)";
    ctx.lineWidth = 2;
    drawRepeating(w, 70, state.scroll * 3.4, (px) => {
      ctx.beginPath();
      ctx.moveTo(px, roadTop + (h - roadTop) * 0.4);
      ctx.lineTo(px + 30, roadTop + (h - roadTop) * 0.4);
      ctx.stroke();
    });
    ctx.strokeStyle = "#8b8378";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, roadTop + 2);
    ctx.quadraticCurveTo(w * 0.5 + curve, roadTop - h * 0.02 + 2, w, roadTop + 2);
    ctx.stroke();

    const L = w * 0.155;
    const carX = w * 0.4;
    const lean = Math.sin(frame * 0.012) * 0.05;
    const bob = Math.abs(Math.sin(frame * 0.11)) * h * 0.002;

    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    for (let st = 0; st < 3; st++) {
      const sy = roadTop + (h - roadTop) * (0.55 + st * 0.08);
      ctx.beginPath();
      ctx.moveTo(carX - L * 0.3, sy);
      ctx.lineTo(carX - L * 0.7 - st * 10, sy);
      ctx.stroke();
    }
    ctx.restore();

    drawCar(ctx, {
      x: carX,
      gY: roadTop + (h - roadTop) * 0.86,
      L,
      type: "coupe",
      bob,
      wheelSpin: frame * 0.85,
      lean,
      palette: { body: "#b23a2e", bodyLight: "#d9584a", bodyShade: "#7a2018", glass: "rgba(20,22,24,0.6)" },
    });

    state.scroll += 3.4;
  };
}

// ================================================================== SCENE 3: After Hours
const NEON_SIGNS = [
  { text: "DINER", color: "#ff5da2" },
  { text: "OPEN", color: "#4fd3ff" },
  { text: "24 HR", color: "#ffb340" },
  { text: "MOTEL", color: "#ff5da2" },
  { text: "BAR", color: "#7dffb0" },
  { text: "TAXI", color: "#4fd3ff" },
];

function drawSkyline(ctx: Ctx, w: number, gY: number, scroll: number, frame: number, forReflection: boolean) {
  drawRepeating(w, 128, scroll, (px) => {
    const seed = Math.floor((px + scroll) / 128) + Math.round(px * 0.001);
    let bh = 46 + Math.abs(Math.sin(seed * 12.9898)) * 120;
    const bw = 58 + Math.abs(Math.sin(seed * 4.21)) * 30;
    const tower = Math.abs(Math.sin(seed * 7.7)) > 0.82;
    if (tower) bh += 70;
    const depthFade = 1 - clamp((bh - 40) / 200, 0, 0.35);

    ctx.fillStyle = `rgba(12,9,15,${depthFade})`;
    ctx.fillRect(px, gY - bh, bw, bh + 24);
    if (tower) {
      ctx.fillStyle = `rgba(12,9,15,${depthFade})`;
      ctx.fillRect(px + bw * 0.32, gY - bh - 16, bw * 0.36, 16);
    }

    const cols = Math.max(2, Math.floor(bw / 13));
    const rows = Math.max(2, Math.floor(bh / 15));
    for (let cx0 = 0; cx0 < cols; cx0++) {
      for (let ry0 = 0; ry0 < rows; ry0++) {
        const wh = Math.abs(Math.sin(seed * 91.7 + cx0 * 12.9 + ry0 * 78.2));
        if (wh < 0.42) continue;
        const warm = Math.sin(seed * 3.1 + cx0 * 5.2) > -0.2;
        const flicker = wh > 0.94 ? 0.5 + 0.5 * Math.sin(frame * 0.15 + cx0 + ry0) : 1;
        ctx.fillStyle = (warm ? "rgba(255,196,120," : "rgba(160,210,255,") + 0.55 * flicker + ")";
        ctx.fillRect(px + 7 + cx0 * 13, gY - bh + 10 + ry0 * 15, 6, 8);
      }
    }
  });

  if (!forReflection) {
    drawRepeating(w, 384, scroll, (px) => {
      const idx = Math.abs(Math.floor(px / 384)) % NEON_SIGNS.length;
      const sign = NEON_SIGNS[idx];
      const flick = idx === 2 ? 0.55 + 0.45 * Math.sin(frame * 0.4) : 1;
      // one glow pass, not two — shadowBlur is one of the pricier canvas ops
      // and a second larger-radius pass added little visually for 2x the cost
      ctx.save();
      ctx.font = "700 15px 'Archivo', sans-serif";
      ctx.textBaseline = "middle";
      ctx.globalAlpha = 0.85 * flick;
      ctx.fillStyle = sign.color;
      ctx.shadowColor = sign.color;
      ctx.shadowBlur = 16;
      ctx.fillText(sign.text, px + 24, gY - 96);
      ctx.restore();
    });
  }
}

function makeNight() {
  const rain = Array.from({ length: 70 }, () => ({
    x: Math.random(),
    y: Math.random(),
    sp: 0.6 + Math.random() * 0.6,
    len: 8 + Math.random() * 10,
  }));
  const state = { scroll: 0 };

  return function renderNight(ctx: Ctx, w: number, h: number, frame: number) {
    const gY = h * 0.8;
    skyGradient(ctx, w, h, [
      [0, "#07060a"],
      [0.6, "#120e1c"],
      [1, "#241626"],
    ]);

    drawSkyline(ctx, w, gY, state.scroll * 0.35, frame, false);

    const haze = ctx.createLinearGradient(0, gY - h * 0.12, 0, gY);
    haze.addColorStop(0, "rgba(36,22,38,0)");
    haze.addColorStop(1, "rgba(60,32,52,0.55)");
    ctx.fillStyle = haze;
    ctx.fillRect(0, gY - h * 0.12, w, h * 0.12);

    ctx.fillStyle = "#0c0a10";
    ctx.fillRect(0, gY, w, h - gY);

    // Mirrored skyline for the wet-road reflection. This used to run through
    // ctx.filter = 'blur(...)' for softness, but canvas filter blur is one
    // of the most expensive operations in Chromium's software rasterizer —
    // applied to a full-width region every frame it was the single biggest
    // contributor to this scene lagging on a large desktop canvas. Low alpha
    // plus the tint gradient right below reads as "reflection" well enough
    // without it.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, gY, w, h - gY);
    ctx.clip();
    ctx.globalAlpha = 0.22;
    ctx.translate(0, gY * 2);
    ctx.scale(1, -1);
    drawSkyline(ctx, w, gY, state.scroll * 0.35, frame, true);
    ctx.restore();

    const refl = ctx.createLinearGradient(0, gY, 0, h);
    refl.addColorStop(0, "rgba(255,93,162,0.14)");
    refl.addColorStop(0.5, "rgba(79,211,255,0.08)");
    refl.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = refl;
    ctx.fillRect(0, gY, w, h - gY);
    ctx.fillStyle = "rgba(230,220,230,0.5)";
    drawRepeating(w, 64, state.scroll * 3, (px) => {
      ctx.fillRect(px, gY + (h - gY) * 0.5 - 1.5, 24, 3);
    });

    for (let pi = 0; pi < 4; pi++) {
      const period = 140;
      const t = (frame * 1.2 + pi * 47) % period;
      const pAlpha = 0.22 * (1 - t / period);
      const px0 = (w * (0.15 + pi * 0.23)) % w;
      const py0 = gY + (h - gY) * (0.35 + (pi % 2) * 0.3);
      ctx.strokeStyle = `rgba(210,220,235,${pAlpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(px0, py0, t * 0.35, t * 0.12, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    const L = w * 0.165;
    const carX = w * 0.37;
    const bob = Math.sin(frame * 0.1) * h * 0.0018;

    ctx.save();
    ctx.strokeStyle = "rgba(255,120,80,0.45)";
    ctx.lineWidth = 2;
    for (let nst = 0; nst < 3; nst++) {
      const nsy = gY + (h - gY) * (0.6 + nst * 0.08);
      ctx.beginPath();
      ctx.moveTo(carX - L * 0.26, nsy);
      ctx.lineTo(carX - L * 0.7 - nst * 12, nsy);
      ctx.stroke();
    }
    ctx.restore();

    drawCar(ctx, {
      x: carX,
      gY: gY + (h - gY) * 0.84,
      L,
      type: "gt",
      bob,
      wheelSpin: frame * 0.75,
      headlights: true,
      taillightGlow: "#ff4d4d",
      palette: { body: "#232733", bodyLight: "#3a4152", bodyShade: "#111319", glass: "rgba(10,12,16,0.75)" },
    });

    ctx.strokeStyle = "rgba(210,220,235,0.35)";
    ctx.lineWidth = 1;
    for (const drop of rain) {
      const ry = (drop.y * h + frame * drop.sp * 6) % h;
      const rx = drop.x * w - 20 + ry * 0.06;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + drop.len);
      ctx.stroke();
    }

    state.scroll += 3.0;
  };
}

// ---------------------------------------------------------------- component
export function HeroScene() {
  const canvasRefs = [
    useRef<HTMLCanvasElement | null>(null),
    useRef<HTMLCanvasElement | null>(null),
    useRef<HTMLCanvasElement | null>(null),
    useRef<HTMLCanvasElement | null>(null),
  ];
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);

  useEffect(() => {
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const renderers = [makeCoastal(), makeTrail(), makeAlpine(), makeNight()];
    let frame = 0;
    let rafId = 0;

    // Only the on-screen scene is ever drawn. The other three sit idle —
    // each scene keeps its own scroll/particle state in a closure, so it
    // simply resumes from wherever it left off next time it's active,
    // with no visible discontinuity (it's fading in from scratch anyway).
    // Rendering all four every frame regardless of visibility was the
    // main cause of this being slow on a large desktop canvas: 4x the
    // fill-rate work for 3 layers nobody can see.
    function tick() {
      frame++;
      const i = activeRef.current;
      const canvas = canvasRefs[i].current;
      const ctx = canvas && canvas.getContext("2d");
      if (canvas && ctx) {
        const size = ensureSize(canvas);
        ctx.save();
        renderers[i](ctx, size.w, size.h, frame);
        ctx.restore();
      }
      if (!reduced) rafId = requestAnimationFrame(tick);
    }
    tick();

    let intervalId: number | undefined;
    if (!reduced) {
      intervalId = window.setInterval(() => {
        setActive((prev) => {
          const next = (prev + 1) % SCENES.length;
          activeRef.current = next;
          return next;
        });
      }, 7500);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (intervalId) window.clearInterval(intervalId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="hero-scene-stage">
      {SCENES.map((scene, i) => (
        <div key={scene.id} className={`hero-scene-layer${i === active ? " active" : ""}`}>
          <canvas ref={canvasRefs[i]} />
          <div className="hero-scene-tag">
            <span className="dash" />
            <b>{scene.title}</b>
            {scene.sub}
          </div>
        </div>
      ))}
    </div>
  );
}
