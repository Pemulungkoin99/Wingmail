'use strict';
/*
 * plane.js — the Wingmail post plane: a little high-wing single-prop built
 * from boxes, and the arcade flight model that flies it. The model rewards
 * discipline: speed is life, a steep turn bleeds it, the wing stalls if you
 * haul back too slowly, and the ground keeps the score.
 */

// one box part of the airframe, in plane-local space (nose toward -Z)
function airframeBox(cx, cy, cz, sx, sy, sz, hex) {
  const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
  const faces = [
    [v3(x0, y1, z0), v3(x1, y1, z0), v3(x1, y1, z1), v3(x0, y1, z1)], // top
    [v3(x0, y0, z1), v3(x1, y0, z1), v3(x1, y0, z0), v3(x0, y0, z0)], // bottom
    [v3(x0, y0, z1), v3(x0, y1, z1), v3(x1, y1, z1), v3(x1, y0, z1)], // tail side
    [v3(x1, y0, z0), v3(x1, y1, z0), v3(x0, y1, z0), v3(x0, y0, z0)], // nose side
    [v3(x1, y0, z1), v3(x1, y1, z1), v3(x1, y1, z0), v3(x1, y0, z0)], // right
    [v3(x0, y0, z0), v3(x0, y1, z0), v3(x0, y1, z1), v3(x0, y0, z1)], // left
  ];
  return faces.map((pts) => ({ pts: pts, hex: hex }));
}

const AIRFRAME = [];
(function buildAirframe() {
  const CREAM = 0xf3e9d2, RED = 0xc8352a, DARK = 0x22282e, GLASS = 0x1d3448;
  AIRFRAME.push(...airframeBox(0, 0, -1.4, 0.92, 0.92, 2.4, CREAM));      // cabin body
  AIRFRAME.push(...airframeBox(0, -0.02, -2.75, 0.98, 0.88, 0.8, RED));   // engine cowling
  AIRFRAME.push(...airframeBox(0, 0.12, 1.55, 0.66, 0.68, 2.6, CREAM));   // rear fuselage
  AIRFRAME.push(...airframeBox(0, 0.34, 2.95, 0.4, 0.5, 1.1, CREAM));     // tail cone
  AIRFRAME.push(...airframeBox(0, 0.52, -0.55, 0.64, 0.46, 1.25, GLASS)); // canopy
  AIRFRAME.push(...airframeBox(0, 0.42, 0.35, 7.8, 0.15, 1.2, RED));      // main wing
  AIRFRAME.push(...airframeBox(-3.85, 0.42, 0.35, 0.5, 0.16, 1.2, CREAM)); // wing tips
  AIRFRAME.push(...airframeBox(3.85, 0.42, 0.35, 0.5, 0.16, 1.2, CREAM));
  AIRFRAME.push(...airframeBox(0, 0.52, 3.25, 2.7, 0.11, 0.85, RED));     // tailplane
  AIRFRAME.push(...airframeBox(0, 1.05, 3.3, 0.11, 1.15, 0.95, RED));     // fin
  AIRFRAME.push(...airframeBox(0, 1.5, 3.45, 0.12, 0.35, 0.6, CREAM));    // rudder tip
  AIRFRAME.push(...airframeBox(-0.62, -0.72, -0.5, 0.14, 0.55, 0.14, DARK)); // gear legs
  AIRFRAME.push(...airframeBox(0.62, -0.72, -0.5, 0.14, 0.55, 0.14, DARK));
  AIRFRAME.push(...airframeBox(-0.62, -1.05, -0.5, 0.34, 0.5, 0.62, DARK));  // wheels
  AIRFRAME.push(...airframeBox(0.62, -1.05, -0.5, 0.34, 0.5, 0.62, DARK));
  AIRFRAME.push(...airframeBox(0, -0.35, 3.3, 0.2, 0.3, 0.3, DARK));      // tail wheel
  AIRFRAME.push(...airframeBox(0, 0, -3.28, 0.34, 0.34, 0.3, RED));       // spinner
})();

const STALL_BASE = 17;      // m/s, below this the wing gives up
const ROTATE_SPEED = 21;    // m/s, where she will leave the ground
const MAX_SPEED = 76;

function newPlaneState() {
  return {
    pos: v3(RUNWAY.x, RUNWAY.y + RUNWAY.gearClearance, 330),
    yaw: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, fuel: 100, damage: 0,
    onGround: true, stalled: false, sinkExtra: 0,
    vy: 0, propSpin: 0, elapsed: 0,
  };
}

function planeBasis(st) { return basisFromYawPitchRoll(st.yaw, st.pitch, st.roll); }
function planeForward(st) { return planeBasis(st).fwd; }

// input: {pitch: -1..1 (positive = pull, nose up), roll: -1..1 (positive = right),
//         throttleDelta: -1..1, brake: bool}
function stepPlane(st, input, dt) {
  st.elapsed += dt;
  // throttle and fuel
  st.throttle = clamp(st.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const engineOn = st.fuel > 0;
  if (engineOn && st.throttle > 0) {
    st.fuel = Math.max(0, st.fuel - st.throttle * 0.30 * dt);
  }
  st.propSpin += dt * (2 + st.throttle * 38) * (engineOn ? 1 : 0.25);

  // attitude: roll answers first, pitch follows the stick, both are
  // lazier when the air is thin over the wing
  const authority = st.onGround ? 1 : clamp(st.speed / 26, 0.35, 1);
  const targetRoll = st.onGround ? 0 : input.roll * 1.02;
  st.roll += (targetRoll - st.roll) * Math.min(1, dt * 3.2);
  if (st.onGround) {
    // on the strip the nose stays down until she is ready to fly
    const want = (st.speed > ROTATE_SPEED && input.pitch > 0) ? input.pitch * 0.30 : 0;
    st.pitch += (want - st.pitch) * Math.min(1, dt * 2.4);
    st.yaw += input.roll * dt * clamp(st.speed / 30, 0, 1) * 0.9;
  } else {
    st.pitch = clamp(st.pitch + input.pitch * dt * 0.52 * authority, -0.52, 0.62);
    // a banked wing turns the aeroplane; steeper bank, faster turn
    st.yaw += Math.sin(st.roll) * (10.8 / Math.max(st.speed, 13)) * dt;
    st.pitch -= Math.abs(Math.sin(st.roll)) * dt * 0.055; // turning bleeds a little nose-up
  }

  // stall: below the speed the wing lets go, the nose drops and she sinks
  const stallSpeed = STALL_BASE + st.damage * 5;
  st.stalled = !st.onGround && st.speed < stallSpeed;
  if (st.stalled) {
    st.pitch = Math.max(-0.55, st.pitch - dt * 0.55);
    st.sinkExtra = Math.min(9, st.sinkExtra + dt * 7);
  } else {
    st.sinkExtra = Math.max(0, st.sinkExtra - dt * 5);
  }

  // speed along the flight path
  const thrust = engineOn ? st.throttle * 15.5 : 0;
  const drag = 0.0038 * st.speed * st.speed + Math.abs(Math.sin(st.roll)) * 0.55
             + (input.brake && !st.onGround ? 1.1 : 0);
  const slope = -9.8 * Math.sin(st.pitch) * 0.62;
  st.speed = clamp(st.speed + (thrust - drag + slope) * dt, 0, MAX_SPEED);
  if (st.onGround && input.brake) st.speed = Math.max(0, st.speed - dt * 9);
  if (st.onGround && st.throttle === 0) st.speed = Math.max(0, st.speed - dt * 2.2);

  // move
  const fwd = planeForward(st);
  const prevY = st.pos.y;
  st.pos = vAdd(st.pos, vScale(fwd, st.speed * dt));
  if (!st.onGround) st.pos.y -= st.sinkExtra * dt;
  st.vy = dt > 0 ? (st.pos.y - prevY) / dt : 0;
}

// plane-local space has the nose toward -Z, while applyBasis maps +Z onto
// the flight direction — so local points are mirrored through the centre
// (the airframe is symmetric left-to-right, so the mirror changes nothing
// but puts the nose, the tail and the pilot's seat where they belong)
function planeLocalToWorld(st, p) {
  return vAdd(st.pos, applyBasis(planeBasis(st), v3(-p.x, p.y, -p.z)));
}

function drawPlane(batch, st) {
  const toWorld = (p) => planeLocalToWorld(st, p);
  for (const part of AIRFRAME) {
    batch.addPoly(part.pts.map(toWorld), part.hex, {});
  }
  // the propeller: a blurred disc and two blade streaks at the nose
  const nose = toWorld(v3(0, 0, -3.42));
  batch.addDisc(nose, 1.05, 0x4a5058, 0.16);
  const bladeDir = v3(Math.cos(st.propSpin), Math.sin(st.propSpin), 0);
  const b1 = toWorld(vAdd(v3(0, 0, -3.44), vScale(bladeDir, 1.05)));
  const b2 = toWorld(vAdd(v3(0, 0, -3.44), vScale(bladeDir, -1.05)));
  batch.addPoly([toWorld(v3(0, 0, -3.44)), b1, b2], 0x3a3f45, { shade: 1 });
}
