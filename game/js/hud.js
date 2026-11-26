'use strict';
/*
 * hud.js — Wingmail's instruments, drawn on the canvas over the 3D view.
 * Two layouts share the same gauges: a tape HUD for the chase camera, and
 * a framed dashboard with round dials for the cockpit camera. Altitude,
 * speed and heading are always on show, as any flight game's should be.
 */

function hudText(ctx, txt, x, y, size, colour, align, weight) {
  ctx.font = (weight || 700) + ' ' + size + 'px "Courier New", monospace';
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  ctx.fillText(txt, x, y);
}
function hudBox(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 7);
  ctx.fill();
}
function headingDegOf(st) {
  return ((st.yaw * 180 / Math.PI) % 360 + 360) % 360;
}
function pad3(n) { return String(Math.floor(n)).padStart(3, '0'); }

// the compass tape across the top: a window onto the compass rose
function drawCompassTape(ctx, cx, y, headingDeg, w) {
  hudBox(ctx, cx - w / 2, y - 17, w, 34, 'rgba(8,18,28,0.62)');
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - w / 2, y - 17, w, 34); ctx.clip();
  const pxPerDeg = 3.1;
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round((headingDeg + d) / 5) * 5) % 360 + 360) % 360;
    const off = (deg - headingDeg + 540) % 360 - 180;
    if (Math.abs(off) > 58) continue;
    const x = cx + off * pxPerDeg;
    if (deg % 45 === 0) {
      hudText(ctx, names[deg], x, y - 1, 15, '#ffd98a', 'center');
    } else {
      ctx.fillStyle = 'rgba(230,240,248,0.75)';
      ctx.fillRect(x - 0.75, y + 6, 1.5, deg % 15 === 0 ? 8 : 5);
      if (deg % 30 === 0) hudText(ctx, String(deg / 10).padStart(2, '0'), x, y - 6, 10.5, '#cfe2ef', 'center');
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ff5f45';
  ctx.beginPath(); ctx.moveTo(cx - 6, y - 21); ctx.lineTo(cx + 6, y - 21); ctx.lineTo(cx, y - 13); ctx.fill();
  hudText(ctx, pad3(headingDeg) + '°', cx, y + 27, 15, '#ffffff', 'center');
}

// one labelled readout box (ALT / IAS / VSI ...)
function drawReadout(ctx, x, y, label, value, unit, colour) {
  hudBox(ctx, x, y, 134, 52, 'rgba(8,18,28,0.62)');
  hudText(ctx, label, x + 67, y + 11, 11, '#9fc3dd', 'center');
  hudText(ctx, value, x + 84, y + 34, 23, colour || '#ffffff', 'right');
  hudText(ctx, unit, x + 124, y + 38, 11.5, '#9fc3dd', 'right');
}

// the artificial horizon: sky and ground in a ball, rolling with the plane
function drawHorizon(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#101c28'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.translate(cx, cy);
  ctx.rotate(-roll);
  const pitchPx = pitch * (r * 1.9);
  ctx.fillStyle = '#3f7fbf'; ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#7a5a34'; ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.4;
  for (const p of [-0.35, -0.175, 0.175, 0.35]) {
    const yy = pitchPx + p * r * 1.9;
    const half = Math.abs(p) < 0.2 ? r * 0.22 : r * 0.34;
    ctx.beginPath(); ctx.moveTo(-half, yy); ctx.lineTo(half, yy); ctx.stroke();
  }
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.5, pitchPx); ctx.lineTo(r * 1.5, pitchPx); ctx.stroke();
  ctx.restore();
  // fixed aircraft symbol and rim
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.52, cy); ctx.lineTo(cx - r * 0.16, cy); ctx.lineTo(cx - r * 0.16, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.52, cy); ctx.lineTo(cx + r * 0.16, cy); ctx.lineTo(cx + r * 0.16, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(cx, cy, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(220,235,245,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
}

// a round steam gauge with a needle, for the cockpit panel
function drawDial(ctx, cx, cy, r, frac, label, valueText) {
  ctx.fillStyle = '#0d1620';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#5d7488'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r - 1, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const x0 = cx + Math.cos(a) * (r - 7), y0 = cy + Math.sin(a) * (r - 7);
    const x1 = cx + Math.cos(a) * (r - 13), y1 = cy + Math.sin(a) * (r - 13);
    ctx.strokeStyle = i >= 8 ? '#ff8a70' : '#cfe2ef'; ctx.lineWidth = i % 5 === 0 ? 2.2 : 1.2;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * (r - 10), cy + Math.sin(a) * (r - 10)); ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
  hudText(ctx, label, cx, cy + r * 0.52, 10.5, '#9fc3dd', 'center');
  hudText(ctx, valueText, cx, cy + r * 0.74, 12.5, '#ffffff', 'center');
}

// a horizontal bar (fuel, throttle) with a label
function drawBar(ctx, x, y, w, label, frac, colour) {
  hudText(ctx, label, x, y - 2, 11, '#9fc3dd', 'left');
  hudBox(ctx, x, y + 6, w, 10, 'rgba(8,18,28,0.62)');
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.roundRect(x + 1.5, y + 7.5, Math.max(0, (w - 3) * clamp(frac, 0, 1)), 7, 3.5); ctx.fill();
}

// the guide arrow that points the way to the next gate
function drawGateGuide(ctx, cx, cy, relBearing, distM, gatesDone, gatesTotal, isFinal) {
  hudBox(ctx, cx - 86, cy - 30, 172, 60, 'rgba(8,18,28,0.62)');
  ctx.save();
  ctx.translate(cx - 52, cy);
  ctx.rotate(relBearing);
  ctx.fillStyle = isFinal ? '#b9ffd0' : '#ffc63f';
  ctx.beginPath();
  ctx.moveTo(0, -13); ctx.lineTo(8.5, 9); ctx.lineTo(0, 3.5); ctx.lineTo(-8.5, 9);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  hudText(ctx, isFinal ? 'LAND' : 'GATE ' + (gatesDone + 1) + '/' + gatesTotal,
          cx + 28, cy - 11, 15, '#ffffff', 'center');
  hudText(ctx, distM >= 1000 ? (distM / 1000).toFixed(1) + ' km' : Math.round(distM) + ' m',
          cx + 28, cy + 13, 14, '#9fc3dd', 'center');
}

// the cockpit dashboard: a framed panel with the dials mounted in it
function drawCockpit(ctx, w, h, st) {
  const panelTop = h - 196;
  ctx.fillStyle = '#131a21';
  ctx.beginPath();
  ctx.moveTo(0, h); ctx.lineTo(0, panelTop + 26);
  ctx.quadraticCurveTo(w * 0.5, panelTop - 30, w, panelTop + 26);
  ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1d2833';
  ctx.beginPath();
  ctx.moveTo(0, panelTop + 30); ctx.lineTo(w, panelTop + 30); ctx.lineTo(w, panelTop + 40); ctx.lineTo(0, panelTop + 40);
  ctx.fill();
  // A-pillars at the edges of the windscreen
  ctx.fillStyle = '#131a21';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(64, 0); ctx.lineTo(26, panelTop + 20); ctx.lineTo(0, panelTop + 30); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w, 0); ctx.lineTo(w - 64, 0); ctx.lineTo(w - 26, panelTop + 20); ctx.lineTo(w, panelTop + 30); ctx.fill();
  const cy = panelTop + 118, r = 56;
  drawHorizon(ctx, w * 0.5 - 216, cy, r, st.pitch, st.roll);
  drawDial(ctx, w * 0.5 - 72, cy, r, st.speed / MAX_SPEED, 'AIRSPEED', String(Math.round(st.speed * 3.6)));
  drawDial(ctx, w * 0.5 + 72, cy, r, clamp((st.pos.y - RUNWAY.y) / 300, 0, 1), 'ALTITUDE', String(Math.max(0, Math.round(st.pos.y - RUNWAY.y))));
  drawDial(ctx, w * 0.5 + 216, cy, r, headingDegOf(st) / 360, 'HEADING', pad3(headingDegOf(st)) + '°');
  drawBar(ctx, w * 0.5 - 300, panelTop + 52, 120, 'THROTTLE', st.throttle, '#ffc63f');
  drawBar(ctx, w * 0.5 + 180, panelTop + 52, 120, 'FUEL', st.fuel / 100,
          st.fuel < 25 ? '#ff5f45' : '#7fd48a');
}

// the chase-camera HUD: tapes and readouts around the edges
function drawChaseHud(ctx, w, h, st) {
  drawReadout(ctx, 26, 64, 'ALTITUDE', String(Math.max(0, Math.round(st.pos.y - RUNWAY.y))), 'm');
  drawReadout(ctx, 26, 124, 'VERT SPEED', (st.vy >= 0 ? '+' : '') + st.vy.toFixed(1), 'm/s',
              st.vy < -6 ? '#ff8a70' : '#ffffff');
  drawReadout(ctx, w - 160, 64, 'AIRSPEED', String(Math.round(st.speed * 3.6)), 'km/h');
  drawReadout(ctx, w - 160, 124, 'THROTTLE', String(Math.round(st.throttle * 100)), '%');
  drawHorizon(ctx, 84, h - 84, 52, st.pitch, st.roll);
  drawBar(ctx, w - 170, h - 108, 144, 'FUEL', st.fuel / 100, st.fuel < 25 ? '#ff5f45' : '#7fd48a');
  if (st.damage > 0.02) {
    drawBar(ctx, w - 170, h - 74, 144, 'AIRFRAME', 1 - st.damage, '#ff8a70');
  }
}

// warnings and the centre banner, shared by both layouts
function drawWarnings(ctx, w, h, st, mission, nowMs) {
  const blink = (nowMs % 700) < 420;
  if (st.stalled && blink) {
    hudText(ctx, 'STALL', w / 2, h * 0.30, 34, '#ff5f45', 'center');
  } else if (st.fuel <= 0 && !st.onGround) {
    hudText(ctx, 'OUT OF FUEL — GLIDE TO THE STRIP', w / 2, h * 0.30, 22, '#ff8a70', 'center');
  } else if (st.fuel < 20 && st.fuel > 0 && blink) {
    hudText(ctx, 'FUEL LOW', w / 2, h * 0.30, 19, '#ffc63f', 'center');
  }
  if (mission.message && mission.messageAlpha > 0.01) {
    ctx.globalAlpha = mission.messageAlpha;
    hudText(ctx, mission.message, w / 2, h * 0.185, 30, '#ffd98a', 'center');
    if (mission.sub) hudText(ctx, mission.sub, w / 2, h * 0.185 + 36, 16.5, '#eaf3fa', 'center');
    ctx.globalAlpha = 1;
  }
}

// everything the pilot sees, in one call
function drawHUD(ctx, w, h, st, mission, cockpit, nowMs) {
  if (cockpit) drawCockpit(ctx, w, h, st);
  else drawChaseHud(ctx, w, h, st);
  drawCompassTape(ctx, w / 2, 30, headingDegOf(st), 300);
  // score and clock, top right of the compass
  hudText(ctx, 'SCORE ' + mission.score, w - 30, 26, 16, '#ffd98a', 'right');
  hudText(ctx, mission.clock, w - 30, 48, 13.5, '#cfe2ef', 'right');
  if (mission.nextGate || mission.phase === 'land') {
    // in the cockpit the guide rides above the dashboard, clear of the dials
    drawGateGuide(ctx, w / 2, cockpit ? h - 252 : h - 46, mission.relBearing, mission.nextDist,
                  mission.gatesDone, mission.gatesTotal, mission.phase === 'land');
  }
  drawWarnings(ctx, w, h, st, mission, nowMs);
}
