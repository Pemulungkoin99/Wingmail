'use strict';
/*
 * engine3d.js — a tiny software 3D renderer for Wingmail.
 * Everything is drawn with flat-shaded polygons on a 2D canvas: world points
 * are moved into camera space, clipped against the near plane, projected,
 * depth-sorted (painter's algorithm) and fogged toward the horizon colour.
 * No libraries, no images: the whole look is arithmetic.
 */

// ---------- small vector helpers ----------
function v3(x, y, z) { return { x: x, y: y, z: z }; }
function vAdd(a, b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
function vSub(a, b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
function vScale(a, s) { return v3(a.x * s, a.y * s, a.z * s); }
function vDot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
function vCross(a, b) {
  return v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}
function vLen(a) { return Math.sqrt(vDot(a, a)); }
function vNorm(a) { const l = vLen(a) || 1; return v3(a.x / l, a.y / l, a.z / l); }
function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }
function lerp(a, b, t) { return a + (b - a) * t; }

// ---------- colours ----------
function hexRgb(hex) {
  return { r: (hex >> 16) & 255, g: (hex >> 8) & 255, b: hex & 255 };
}
function rgbCss(c) { return 'rgb(' + (c.r | 0) + ',' + (c.g | 0) + ',' + (c.b | 0) + ')'; }
function mixRgb(a, b, t) {
  return { r: lerp(a.r, b.r, t), g: lerp(a.g, b.g, t), b: lerp(a.b, b.b, t) };
}
function shadeRgb(c, f) { return { r: c.r * f, g: c.g * f, b: c.b * f }; }

// ---------- orientation ----------
// Builds a rotation matrix (as three basis vectors) from yaw, pitch, roll.
// Convention: yaw 0 faces -Z (north), positive yaw turns toward +X (east);
// positive pitch raises the nose; positive roll banks right wing down.
function basisFromYawPitchRoll(yaw, pitch, roll) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // forward = yaw then pitch
  const fwd = v3(sy * cp, sp, -cy * cp);
  // right before roll
  const right0 = v3(cy, 0, sy);
  const up0 = vCross(right0, fwd);
  // roll the right/up pair around the forward axis: positive roll banks
  // right, so the right vector dips toward the ground and up leans right
  const right = vAdd(vScale(right0, cr), vScale(up0, -sr));
  const up = vAdd(vScale(up0, cr), vScale(right0, sr));
  return { right: vNorm(right), up: vNorm(up), fwd: vNorm(fwd) };
}
function applyBasis(basis, p) {
  return v3(
    p.x * basis.right.x + p.y * basis.up.x + p.z * basis.fwd.x,
    p.x * basis.right.y + p.y * basis.up.y + p.z * basis.fwd.y,
    p.x * basis.right.z + p.y * basis.up.z + p.z * basis.fwd.z
  );
}

// ---------- camera ----------
function makeCamera(pos, lookAt, upHint, fovDeg) {
  const fwd = vNorm(vSub(lookAt, pos));
  const right = vNorm(vCross(fwd, upHint));
  const up = vCross(right, fwd);
  return {
    pos: pos, fwd: fwd, right: right, up: up,
    tanHalf: Math.tan((fovDeg * Math.PI / 180) / 2), near: 0.6,
  };
}
function toCameraSpace(cam, p) {
  const d = vSub(p, cam.pos);
  return v3(vDot(d, cam.right), vDot(d, cam.up), vDot(d, cam.fwd));
}

// ---------- the polygon pipeline ----------
const SUN_DIR = vNorm(v3(-0.45, 0.78, -0.44)); // fixed afternoon sun
const FOG_RGB = hexRgb(0xcfe4f2);
const FOG_NEAR = 500, FOG_FAR = 4200;

class PolyBatch {
  constructor(cam, width, height) {
    this.cam = cam; this.w = width; this.h = height;
    this.items = []; // {kind:'poly'|'disc', depth, pts?, cx?, cy?, r?, css}
  }
  // points: array of world v3; baseHex: colour; opts: {shade:0..1 multiplier, fog:false}
  addPoly(points, baseHex, opts) {
    opts = opts || {};
    const cam = this.cam;
    // face normal for flat shading (world space)
    let css = null;
    let base = hexRgb(baseHex);
    if (opts.shade !== 0 && points.length >= 3) {
      const n = vNorm(vCross(vSub(points[1], points[0]), vSub(points[2], points[0])));
      const lit = 0.42 + 0.58 * Math.abs(vDot(n, SUN_DIR));
      base = shadeRgb(base, lit * (opts.shade == null ? 1 : opts.shade));
    } else if (opts.shade != null && opts.shade !== 1) {
      base = shadeRgb(base, opts.shade);
    }
    // to camera space
    let pts = points.map((p) => toCameraSpace(cam, p));
    // centroid depth for fog + sort
    let depth = 0; for (const p of pts) depth += p.z; depth /= pts.length;
    if (opts.fog !== false) {
      const f = clamp((depth - FOG_NEAR) / (FOG_FAR - FOG_NEAR), 0, 1);
      if (f >= 0.995) return; // lost in the haze
      base = mixRgb(base, FOG_RGB, f * f * 0.92);
    }
    css = rgbCss(base);
    // near-plane clip (Sutherland–Hodgman against z = near)
    const near = cam.near;
    const clipped = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const ain = a.z >= near, bin = b.z >= near;
      if (ain) clipped.push(a);
      if (ain !== bin) {
        const t = (near - a.z) / (b.z - a.z);
        clipped.push(v3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), near));
      }
    }
    if (clipped.length < 3) return;
    depth = 0; for (const p of clipped) depth += p.z; depth /= clipped.length;
    this.items.push({ kind: 'poly', depth: depth, pts: clipped, css: css });
  }
  // a flat round sprite (clouds, sun glints, the propeller disc)
  addDisc(centerWorld, radius, baseHex, alpha) {
    const cam = this.cam;
    const c = toCameraSpace(cam, centerWorld);
    if (c.z < cam.near + radius * 0.4) return;
    const f = clamp((c.z - FOG_NEAR) / (FOG_FAR - FOG_NEAR), 0, 1);
    if (f >= 0.995) return;
    const col = mixRgb(hexRgb(baseHex), FOG_RGB, f * f * 0.85);
    const scale = (this.h * 0.5) / cam.tanHalf;
    this.items.push({
      kind: 'disc', depth: c.z,
      cx: this.w / 2 + (c.x / c.z) * scale, cy: this.h / 2 - (c.y / c.z) * scale,
      r: (radius / c.z) * scale, css: rgbCss(col), alpha: alpha == null ? 1 : alpha,
    });
  }
  draw(ctx) {
    const scale = (this.h * 0.5) / this.cam.tanHalf;
    const cx = this.w / 2, cy = this.h / 2;
    this.items.sort((a, b) => b.depth - a.depth);
    for (const it of this.items) {
      if (it.kind === 'disc') {
        ctx.globalAlpha = it.alpha;
        ctx.fillStyle = it.css;
        ctx.beginPath(); ctx.arc(it.cx, it.cy, Math.max(0.5, it.r), 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = it.css;
        ctx.beginPath();
        for (let i = 0; i < it.pts.length; i++) {
          const p = it.pts[i];
          const sx = cx + (p.x / p.z) * scale, sy = cy - (p.y / p.z) * scale;
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
        }
        ctx.closePath(); ctx.fill();
      }
    }
  }
}

// sky gradient + sun, drawn before the batch
function paintSky(ctx, w, h, camPitch) {
  const horizonY = clamp(h * 0.5 + camPitch * h * 1.4, h * 0.08, h * 0.92);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#2f6db3');
  g.addColorStop(Math.max(0.02, horizonY / h - 0.25), '#79aede');
  g.addColorStop(horizonY / h, '#d7ecf7');
  g.addColorStop(Math.min(0.98, horizonY / h + 0.02), '#cfe4f2');
  g.addColorStop(1, '#b9d6e8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  return horizonY;
}
