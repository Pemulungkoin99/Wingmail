'use strict';
/*
 * world.js — the island of Wingmail: a heightfield island in a calm sea,
 * one grass-and-asphalt strip on its south shore, a circuit of nine golden
 * gates, drifting clouds and a few harbour props. Everything is generated
 * from a fixed seed, so the island is the same on every flight.
 */

// deterministic little random generator (mulberry32)
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// the runway: a flat strip on the south shore, flown northbound (heading 0)
const RUNWAY = {
  x: 0, zNear: 390, zFar: -300, width: 30, y: 12, gearClearance: 1.05,
};
RUNWAY.zMid = (RUNWAY.zNear + RUNWAY.zFar) / 2;
RUNWAY.length = RUNWAY.zNear - RUNWAY.zFar;

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

// island height in metres at (x, z); sea level is 0
function islandHeight(x, z) {
  const r = Math.sqrt(x * x + z * z);
  const mask = Math.pow(clamp(1 - Math.pow(r / 1550, 1.7), 0, 1), 1.25);
  let h = 150 * mask;
  // rolling ground so the island is not a smooth cone
  h += mask * (10 * Math.sin(x * 0.004 + 1.7) * Math.cos(z * 0.005 - 0.6)
             + 6 * Math.sin(x * 0.011 - 0.4) * Math.sin(z * 0.009 + 2.1));
  // a few proud hills
  const hills = [
    [-520, -640, 260, 95], [620, -340, 300, 70], [240, 560, 280, 55],
    [-760, 300, 320, 75], [60, -980, 340, 60],
  ];
  for (const hill of hills) {
    const dx = x - hill[0], dz = z - hill[1];
    const d2 = (dx * dx + dz * dz) / (hill[2] * hill[2]);
    if (d2 < 4) h += hill[3] * Math.exp(-d2 * 1.6) * mask;
  }
  // a broad valley runs north from the strip, so a departure climbs a
  // pass instead of a wall; south of the strip a low shelf keeps the
  // approach clear all the way out to the final gate
  if (z < 200) h *= lerp(0.30, 1.0, smoothstep(90, 300, Math.abs(x)));
  if (z > 250) {
    const shelf = smoothstep(250, 700, z) * smoothstep(650, 260, Math.abs(x));
    h *= 1 - 0.97 * shelf;
  }
  // sink the seabed away from the shore
  if (h < 2) h = lerp(-26, h, smoothstep(-26, 2, h));
  // flatten the runway corridor onto its plateau
  const inX = smoothstep(175, 85, Math.abs(x - RUNWAY.x));
  const inZ = smoothstep(-700, -420, z) * smoothstep(980, 620, z);
  const flat = Math.min(inX, inZ);
  if (flat > 0) h = lerp(h, RUNWAY.y, flat);
  return h;
}

// pre-built terrain triangles: {pts:[v3,v3,v3], hex}
const TERRAIN_TRIS = [];
const CLOUDS = [];
(function buildIsland() {
  const STEP = 125, EXT = 1625;
  const n = Math.floor((EXT * 2) / STEP);
  const H = [];
  for (let j = 0; j <= n; j++) {
    H.push([]);
    for (let i = 0; i <= n; i++) {
      H[j].push(islandHeight(-EXT + i * STEP, -EXT + j * STEP));
    }
  }
  function corner(i, j) { return v3(-EXT + i * STEP, H[j][i], -EXT + j * STEP); }
  function triColor(hAvg, slopeY) {
    if (hAvg < 1.2) return 0xd9c08a;                    // sand
    if (slopeY < 0.55) return 0x8d8578;                 // steep rock
    if (hAvg > 148) return 0xf2f5f2;                   // high snow
    if (hAvg > 62) return 0x477a38;                    // forest green
    if (hAvg > 26) return 0x5d9c46;                    // meadow
    return 0x77b356;                                   // shore grass
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1), d = corner(i + 1, j + 1);
      if (Math.max(a.y, b.y, c.y, d.y) < -3) continue; // deep seabed stays hidden
      const tris = [[a, b, d], [a, d, c]];
      for (const t of tris) {
        const hAvg = (t[0].y + t[1].y + t[2].y) / 3;
        const nrm = vNorm(vCross(vSub(t[1], t[0]), vSub(t[2], t[0])));
        // vary the green a touch per face so the hills read as facets
        const jitter = 0.94 + 0.10 * ((i * 31 + j * 17 + (t === tris[1] ? 7 : 0)) % 5) / 4;
        const col = hexRgb(triColor(hAvg, Math.abs(nrm.y)));
        TERRAIN_TRIS.push({ pts: t, rgb: shadeRgb(col, jitter) });
      }
    }
  }
  // clouds: rings of soft puffs around the island
  const rng = makeRng(20261126);
  for (let k = 0; k < 34; k++) {
    const ang = rng() * Math.PI * 2;
    const rad = 650 + rng() * 2250;
    const cx = Math.cos(ang) * rad, cz = Math.sin(ang) * rad;
    const cy = 265 + rng() * 115;
    const puffs = [];
    const count = 4 + Math.floor(rng() * 3);
    for (let p = 0; p < count; p++) {
      puffs.push({
        at: v3(cx + (rng() - 0.5) * 120, cy + (rng() - 0.5) * 14, cz + (rng() - 0.5) * 84),
        r: 20 + rng() * 26,
      });
    }
    CLOUDS.push(puffs);
  }
})();

// the nine gates of the mail run, flown in order; the last is the approach gate
const GATES = [
  { at: v3(0, 88, -480) }, { at: v3(520, 112, -760) }, { at: v3(905, 138, -220) },
  { at: v3(760, 122, 420) }, { at: v3(250, 92, 800) }, { at: v3(-320, 125, 760) },
  { at: v3(-790, 168, 260) }, { at: v3(-560, 160, -430) }, { at: v3(0, 46, 660) },
];
const GATE_RADIUS = 17;
// flight direction through each gate, from its neighbours on the course
for (let i = 0; i < GATES.length; i++) {
  const prev = i === 0 ? v3(0, RUNWAY.y, 300) : GATES[i - 1].at;
  const next = i === GATES.length - 1 ? v3(0, RUNWAY.y, RUNWAY.zNear) : GATES[i + 1].at;
  GATES[i].dir = vNorm(vSub(next, prev));
  const side = vNorm(vCross(GATES[i].dir, v3(0, 1, 0)));
  GATES[i].side = side;
  GATES[i].up = vCross(side, GATES[i].dir);
}

// one gate as a ring of chunky segments in the batch
function drawGate(batch, gate, state) {
  // state: 'next' (gold), 'todo' (pale teal), 'done' (soft green), 'final' (white-green)
  const hex = state === 'next' ? 0xffc63f : state === 'done' ? 0x69c46a
            : state === 'final' ? 0xb9ffd0 : 0x7fd4c1;
  const SEG = 16, tube = 1.15;
  for (let s = 0; s < SEG; s++) {
    const a0 = (s / SEG) * Math.PI * 2, a1 = ((s + 1) / SEG) * Math.PI * 2;
    const ringPt = (a, out) => vAdd(gate.at,
      vAdd(vScale(gate.side, Math.cos(a) * (GATE_RADIUS + out)),
           vScale(gate.up, Math.sin(a) * (GATE_RADIUS + out))));
    const f = vScale(gate.dir, tube), b = vScale(gate.dir, -tube);
    const p00 = ringPt(a0, -tube), p01 = ringPt(a1, -tube), p10 = ringPt(a0, tube), p11 = ringPt(a1, tube);
    batch.addPoly([vAdd(p00, b), vAdd(p01, b), vAdd(p01, f), vAdd(p00, f)], hex, {});
    batch.addPoly([vAdd(p10, b), vAdd(p11, b), vAdd(p11, f), vAdd(p10, f)], hex, {});
    batch.addPoly([vAdd(p01, b), vAdd(p11, b), vAdd(p11, f), vAdd(p01, f)], hex, {});
    batch.addPoly([vAdd(p00, b), vAdd(p10, b), vAdd(p10, f), vAdd(p00, f)], hex, {});
  }
}

// harbour props and strip furniture: hangar, hut, windsock, marker boxes
function drawProps(batch) {
  const y = RUNWAY.y;
  function box(cx, cy, cz, sx, sy, sz, hex) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    const quads = [
      [v3(x0, y1, z0), v3(x1, y1, z0), v3(x1, y1, z1), v3(x0, y1, z1)],
      [v3(x0, y0, z0), v3(x0, y0, z1), v3(x1, y0, z1), v3(x1, y0, z0)],
      [v3(x0, y0, z1), v3(x0, y1, z1), v3(x1, y1, z1), v3(x1, y0, z1)],
      [v3(x1, y0, z0), v3(x1, y1, z0), v3(x0, y1, z0), v3(x0, y0, z0)],
      [v3(x1, y0, z1), v3(x1, y1, z1), v3(x1, y1, z0), v3(x1, y0, z0)],
      [v3(x0, y0, z0), v3(x0, y1, z0), v3(x0, y1, z1), v3(x0, y0, z1)],
    ];
    for (const q of quads) batch.addPoly(q, hex, {});
  }
  // hangar with a red roof, east of the threshold
  box(52, y + 4, 330, 30, 8, 22, 0xb9ac93);
  box(52, y + 9.2, 330, 33, 2.4, 25, 0xa33327);
  // post hut, west side
  box(-44, y + 2.4, 356, 10, 4.8, 9, 0x8a6f4d);
  box(-44, y + 5.4, 356, 12, 1.4, 11, 0x5d4a33);
  // windsock pole and its orange sock, pointing down the strip
  box(24, y + 4.5, 402, 0.5, 9, 0.5, 0xe8e8e8);
  batch.addPoly([v3(24, y + 8.6, 402), v3(24, y + 7.6, 402), v3(31, y + 8.1, 402)], 0xff7f2a, { shade: 1 });
  // white runway markers
  for (let z = RUNWAY.zFar + 24; z < RUNWAY.zNear; z += 48) {
    box(-RUNWAY.width / 2 - 2.4, y + 0.5, z, 1.6, 1, 1.6, 0xf5f5f0);
    box(RUNWAY.width / 2 + 2.4, y + 0.5, z, 1.6, 1, 1.6, 0xf5f5f0);
  }
  // approach lights reaching out over the shelf, and a PAPI pair of
  // white and red lamps beside the threshold: on the glide, two of each
  for (let z = RUNWAY.zNear + 14; z <= RUNWAY.zNear + 122; z += 27) {
    box(-7.5, y + 0.4, z, 1.3, 0.8, 1.3, 0xfff2b0);
    box(7.5, y + 0.4, z, 1.3, 0.8, 1.3, 0xfff2b0);
  }
  const papi = [0xffffff, 0xffffff, 0xff4444, 0xff4444];
  papi.forEach((hex, i) => box(-20 + i * 2.2, y + 0.6, RUNWAY.zNear - 6, 1.5, 1.1, 1.5, hex));
}

// the whole visible world into one batch
function drawWorld(batch, nextGate, gatesDone) {
  // the sea, one vast sheet
  const S = 6500;
  batch.addPoly([v3(-S, 0, -S), v3(S, 0, -S), v3(S, 0, S), v3(-S, 0, S)], 0x2e6da8, {});
  // island facets (stored pre-shaded per face, so skip the batch's own shading)
  for (const t of TERRAIN_TRIS) {
    const c = t.rgb;
    batch.addPoly(t.pts, (c.r << 16) | (c.g << 8) | c.b, { shade: 1 });
  }
  // the runway: asphalt, threshold bars and a dashed centreline
  const y = RUNWAY.y + 0.18, hw = RUNWAY.width / 2;
  batch.addPoly([v3(-hw, y, RUNWAY.zFar), v3(hw, y, RUNWAY.zFar), v3(hw, y, RUNWAY.zNear), v3(-hw, y, RUNWAY.zNear)], 0x454b54, {});
  for (let i = 0; i < 6; i++) {
    const bx = -hw + 2 + i * ((RUNWAY.width - 4) / 6);
    batch.addPoly([v3(bx, y + 0.02, RUNWAY.zNear - 4), v3(bx + 2.2, y + 0.02, RUNWAY.zNear - 4),
                   v3(bx + 2.2, y + 0.02, RUNWAY.zNear - 16), v3(bx, y + 0.02, RUNWAY.zNear - 16)], 0xf5f5f0, { shade: 1 });
  }
  for (let z = RUNWAY.zNear - 42; z > RUNWAY.zFar + 20; z -= 34) {
    batch.addPoly([v3(-0.7, y + 0.02, z), v3(0.7, y + 0.02, z), v3(0.7, y + 0.02, z - 15), v3(-0.7, y + 0.02, z - 15)], 0xf5f5f0, { shade: 1 });
  }
  drawProps(batch);
  // gates
  for (let i = 0; i < GATES.length; i++) {
    const state = i < gatesDone ? 'done' : i === nextGate
      ? (i === GATES.length - 1 ? 'final' : 'next') : 'todo';
    drawGate(batch, GATES[i], state);
  }
  // clouds as soft stacked discs
  for (const cloud of CLOUDS) {
    for (const puff of cloud) {
      batch.addDisc(puff.at, puff.r, 0xffffff, 0.88);
      batch.addDisc(vAdd(puff.at, v3(6, -puff.r * 0.34, 4)), puff.r * 0.82, 0xdfe9f2, 0.75);
    }
  }
}
