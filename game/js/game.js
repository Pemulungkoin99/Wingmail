'use strict';
/*
 * game.js — Wingmail's game loop and mission rules. It owns the state
 * machine (title, flying, paused, delivered, crashed), the keyboard, the
 * chase and cockpit cameras, gate detection, landing judgement and the
 * score. The staged `?shot=` scenes at the bottom render single frames
 * for the maker's screenshots; they are the game's own code, set up
 * deterministically, exactly as the starter kit's shots.json expects.
 */

const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const VIEW_W = canvas.width, VIEW_H = canvas.height;
const veil = document.getElementById('veil');

const keys = {};
let state = 'title';           // title | fly | pause | done | crash
let plane = newPlaneState();
let camMode = 'chase';         // chase | cockpit
let gatesDone = 0;
let phase = 'gates';           // gates | land
let gateScore = 0, landingScore = 0, landingGrade = '';
let crashReason = '';
let airborne = false;
let message = '', messageSub = '', messageUntil = 0, messageFrom = 0;
let camPos = v3(30, 20, 370), camFwd = v3(0, 0, -1);
let titleOrbit = 0;

function setMessage(text, sub, seconds) {
  message = text; messageSub = sub || '';
  messageFrom = performance.now();
  messageUntil = messageFrom + (seconds || 3.2) * 1000;
}
function missionView(nowMs) {
  const next = phase === 'gates' && gatesDone < GATES.length ? GATES[gatesDone] : null;
  const target = next ? next.at : (phase === 'land' ? v3(RUNWAY.x, RUNWAY.y, RUNWAY.zNear) : null);
  let rel = 0, dist = 0;
  if (target) {
    const dx = target.x - plane.pos.x, dz = target.z - plane.pos.z;
    dist = Math.sqrt(dx * dx + dz * dz + Math.pow(target.y - plane.pos.y, 2));
    const yawTo = Math.atan2(dx, -dz);
    rel = ((yawTo - plane.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  }
  const total = gateScore + landingScore
    + (state === 'done' ? timeBonus() + fuelBonus() : 0);
  return {
    gatesDone: gatesDone, gatesTotal: GATES.length, phase: phase,
    nextGate: next, relBearing: rel, nextDist: dist,
    score: total, clock: formatClock(plane.elapsed),
    message: message, sub: messageSub,
    messageAlpha: nowMs < messageUntil
      ? clamp(Math.min((nowMs - messageFrom) / 250, (messageUntil - nowMs) / 500, 1), 0, 1) : 0,
  };
}
function formatClock(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return m + ':' + String(s).padStart(2, '0');
}
function timeBonus() { return Math.max(0, Math.round(480 - plane.elapsed)); }
function fuelBonus() { return Math.round(plane.fuel * 2); }

function resetFlight() {
  plane = newPlaneState();
  gatesDone = 0; phase = 'gates';
  gateScore = 0; landingScore = 0; landingGrade = '';
  crashReason = ''; airborne = false;
  camPos = v3(30, 20, 370);
  setMessage('THROTTLE UP — W TO FLY', 'Roll down the strip and pull back at speed', 4);
}

function crash(reason) {
  state = 'crash'; crashReason = reason;
  SoundFX.crash();
}

// gate crossing: the plane must pierce the gate's plane inside its ring
let prevGateSide = 0;
function checkGate() {
  if (phase !== 'gates' || gatesDone >= GATES.length) { prevGateSide = 0; return; }
  const gate = GATES[gatesDone];
  const s = vDot(vSub(plane.pos, gate.at), gate.dir);
  if (prevGateSide < 0 && s >= 0) {
    const radial = vLen(vSub(vSub(plane.pos, gate.at), vScale(gate.dir, s)));
    if (radial < GATE_RADIUS) {
      const centreBonus = Math.round((1 - radial / GATE_RADIUS) * 50);
      gateScore += 100 + centreBonus;
      gatesDone++;
      SoundFX.ring();
      if (gatesDone === GATES.length) {
        phase = 'land';
        setMessage('ALL GATES FLOWN', 'Bring her home — land on the strip', 4);
      } else if (gatesDone === GATES.length - 1) {
        setMessage('GATE ' + gatesDone + ' — ONE TO GO', 'The pale gate guards the approach', 3.2);
      } else {
        setMessage('GATE ' + gatesDone + (centreBonus >= 35 ? ' — DEAD CENTRE' : ''),
                   '+' + (100 + centreBonus) + ' points', 2.2);
      }
    }
  }
  prevGateSide = s;
}

// ground contact, takeoffs, landings and the crashes between them
function checkGround() {
  const p = plane.pos;
  const overStrip = Math.abs(p.x - RUNWAY.x) <= RUNWAY.width / 2 + 1.5
    && p.z <= RUNWAY.zNear + 12 && p.z >= RUNWAY.zFar - 12;
  const surfaceY = overStrip ? RUNWAY.y : islandHeight(p.x, p.z);
  const gearY = surfaceY + RUNWAY.gearClearance;

  if (plane.onGround) {
    p.y = gearY;
    plane.vy = 0;
    if (plane.pitch > 0.10 && plane.speed > ROTATE_SPEED) {
      plane.onGround = false;
      p.y = gearY + 0.25;
      if (!airborne) {
        airborne = true;
        setMessage('AIRBORNE', 'Chase the golden gates around the island', 3);
      }
    }
    if (overStrip && p.z < RUNWAY.zFar + 2 && plane.speed > 12) {
      crash('You ran off the end of the strip.');
    }
    return;
  }
  if (p.y > gearY) return;

  // a touchdown of some kind
  const sink = plane.vy;
  if (!overStrip) {
    crash(surfaceY < 0.5 ? 'You ditched in the bay.' : 'You met the island the hard way.');
    return;
  }
  if (sink < -6.5) { crash('You struck the strip too hard — the gear gave way.'); return; }
  plane.onGround = true;
  p.y = gearY;
  SoundFX.thud(Math.abs(sink));
  if (phase === 'land') {
    if (sink >= -2.2) { landingGrade = 'GREASED IT IN'; landingScore = 300; }
    else if (sink >= -3.6) { landingGrade = 'SAFE ARRIVAL'; landingScore = 220; }
    else if (sink >= -5.0) { landingGrade = 'FIRM'; landingScore = 130; plane.damage += 0.12; }
    else { landingGrade = 'ROUGH'; landingScore = 50; plane.damage += 0.3; }
    if (Math.abs(p.x - RUNWAY.x) <= 6) { landingScore += 40; landingGrade += ' · ON THE CENTRELINE'; }
    setMessage('TOUCHDOWN — ' + landingGrade, 'Roll out and stop to deliver the mail', 4);
  } else {
    setMessage('DOWN EARLY', 'The mail is not delivered yet — take off and finish the gates', 3.6);
  }
}

function update(dt) {
  const input = { pitch: 0, roll: 0, throttleDelta: 0, brake: !!keys.Space };
  input.pitch = (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0);
  input.roll = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
  input.throttleDelta = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  stepPlane(plane, input, dt);
  checkGate();
  checkGround();
  if (state === 'fly' && phase === 'land' && plane.onGround && plane.speed < 0.4 && airborne) {
    state = 'done';
    SoundFX.fanfare();
  }
  SoundFX.setEngine(plane.throttle, plane.speed * 3.6, state === 'fly');
}

// ---------- cameras ----------
function chaseCamera(dt) {
  const basis = planeBasis(plane);
  const want = vAdd(plane.pos, vAdd(vScale(basis.fwd, -13.5), vScale(basis.up, 4.8)));
  const k = dt > 0 ? 1 - Math.exp(-dt * 5.2) : 1;
  camPos = vAdd(camPos, vScale(vSub(want, camPos), k));
  if (camPos.y < islandHeight(camPos.x, camPos.z) + 2.2) {
    camPos.y = islandHeight(camPos.x, camPos.z) + 2.2;
  }
  const look = vAdd(plane.pos, vAdd(vScale(basis.fwd, 26), v3(0, 1.2, 0)));
  const up = vAdd(v3(0, 1, 0), vScale(basis.up, 0.55));
  return makeCamera(camPos, look, vNorm(up), 74);
}
function cockpitCamera() {
  const basis = planeBasis(plane);
  const eye = planeLocalToWorld(plane, v3(0, 1.02, -0.55));
  const look = vAdd(plane.pos, vScale(basis.fwd, 120));
  return makeCamera(eye, look, basis.up, 71);
}
function titleCamera(dt) {
  titleOrbit += dt * 0.07;
  const c = v3(Math.cos(titleOrbit) * 30, RUNWAY.y + 8.5, 330 + Math.sin(titleOrbit) * 30);
  return makeCamera(c, v3(0, RUNWAY.y + 2, 322), v3(0, 1, 0), 68);
}

// ---------- the end panels ----------
function drawEndPanel(title, lines, accent) {
  ctx.fillStyle = 'rgba(6,14,24,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const pw = 560, ph = 60 + lines.length * 34 + 58;
  const x = (VIEW_W - pw) / 2, y = (VIEW_H - ph) / 2;
  ctx.fillStyle = 'rgba(10,22,36,0.92)';
  ctx.beginPath(); ctx.roundRect(x, y, pw, ph, 14); ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, pw, ph, 14); ctx.stroke();
  hudText(ctx, title, VIEW_W / 2, y + 42, 30, accent, 'center');
  lines.forEach((ln, i) => {
    if (ln[0] === '') {
      hudText(ctx, ln[1], VIEW_W / 2, y + 92 + i * 34, 16.5, '#eaf3fa', 'center', 400);
    } else {
      hudText(ctx, ln[0], x + 44, y + 92 + i * 34, 17, '#cfe2ef', 'left', 400);
      hudText(ctx, ln[1], x + pw - 44, y + 92 + i * 34, 17, '#ffffff', 'right');
    }
  });
  hudText(ctx, 'PRESS R TO FLY AGAIN', VIEW_W / 2, y + ph - 28, 14.5, '#9fe8a9', 'center');
}

function render(nowMs, dt) {
  let cam;
  if (state === 'title') cam = titleCamera(dt);
  else if (camMode === 'cockpit' && state !== 'done' && state !== 'crash') cam = cockpitCamera();
  else cam = chaseCamera(dt);
  camFwd = cam.fwd;
  paintSky(ctx, VIEW_W, VIEW_H, cam.fwd.y);
  const batch = new PolyBatch(cam, VIEW_W, VIEW_H);
  drawWorld(batch, phase === 'gates' ? gatesDone : -1, gatesDone);
  drawPlane(batch, plane);
  batch.draw(ctx);
  if (state === 'title') return;
  drawHUD(ctx, VIEW_W, VIEW_H, plane, missionView(nowMs), camMode === 'cockpit', nowMs);
  if (state === 'pause') {
    ctx.fillStyle = 'rgba(6,14,24,0.45)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    hudText(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2, 40, '#ffffff', 'center');
  } else if (state === 'crash') {
    drawEndPanel('DOWN', [
      ['', crashReason],
      ['Gates flown', gatesDone + ' / ' + GATES.length],
      ['Score so far', String(gateScore)],
    ], '#ff8a70');
  } else if (state === 'done') {
    drawEndPanel('MAIL DELIVERED', [
      ['Gates', gatesDone + ' / ' + GATES.length + '  ·  ' + gateScore + ' pts'],
      ['Landing', landingGrade + '  ·  ' + landingScore + ' pts'],
      ['Time ' + formatClock(plane.elapsed), timeBonus() + ' pts'],
      ['Fuel left ' + Math.round(plane.fuel) + '%', fuelBonus() + ' pts'],
      ['TOTAL', String(gateScore + landingScore + timeBonus() + fuelBonus())],
    ], '#ffd98a');
  }
}

// ---------- input ----------
function startFlying() {
  if (state !== 'title') return;
  veil.classList.add('hidden');
  SoundFX.start();
  resetFlight();
  state = 'fly';
}
veil.addEventListener('click', startFlying);
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === 'Enter' && state === 'title') startFlying();
  if (e.code === 'KeyC' && state === 'fly') camMode = camMode === 'chase' ? 'cockpit' : 'chase';
  if (e.code === 'KeyM') SoundFX.toggleMute();
  if (e.code === 'KeyP' && state === 'fly') state = 'pause';
  else if (e.code === 'KeyP' && state === 'pause') state = 'fly';
  if (e.code === 'KeyR' && state !== 'title') { resetFlight(); state = 'fly'; veil.classList.add('hidden'); }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

// ---------- staged scenes for the maker's screenshots ----------
const SHOT = new URLSearchParams(location.search).get('shot');
function stageShot(name) {
  veil.classList.add('hidden');
  state = 'fly';
  if (name === 'cover') {
    Object.assign(plane.pos, { x: 64, y: 97, z: -318 });
    plane.yaw = -0.10; plane.pitch = 0.03; plane.roll = 0.16;
    plane.speed = 34; plane.throttle = 0.72; plane.onGround = false; airborne = true;
    camPos = v3(40, 104, -290);
    setMessage('', '', 0);
  } else if (name === 'approach') {
    Object.assign(plane.pos, { x: 4, y: 26, z: 478 });
    plane.yaw = 0.015; plane.pitch = -0.055; plane.roll = 0.02;
    plane.speed = 25; plane.throttle = 0.30; plane.onGround = false; airborne = true;
    gatesDone = GATES.length; phase = 'land';
    camPos = v3(-4, 31, 505);
    setMessage('', '', 0);
  } else if (name === 'island') {
    Object.assign(plane.pos, { x: -430, y: 215, z: 130 });
    plane.yaw = 2.25; plane.pitch = -0.04; plane.roll = 0.52;
    plane.speed = 41; plane.throttle = 0.66; plane.onGround = false; airborne = true;
    gatesDone = 3;
    camPos = v3(-392, 224, 96);
    setMessage('', '', 0);
  } else if (name === 'panel') {
    Object.assign(plane.pos, { x: -3, y: 30, z: 505 });
    plane.yaw = -0.01; plane.pitch = -0.05; plane.roll = -0.03;
    plane.speed = 27; plane.throttle = 0.34; plane.onGround = false; airborne = true;
    gatesDone = GATES.length; phase = 'land';
    camMode = 'cockpit';
    setMessage('', '', 0);
  }
  // settle the chase camera on its mark, then draw the single frame
  for (let i = 0; i < 90; i++) render(performance.now(), 1 / 30);
  window.__shotReady = true;
}

if (SHOT) {
  stageShot(SHOT);
} else {
  let last = performance.now();
  function frame(nowMs) {
    const dt = Math.min(0.033, (nowMs - last) / 1000);
    last = nowMs;
    if (state === 'fly') update(dt);
    render(nowMs, state === 'fly' || state === 'title' ? dt : 0);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
