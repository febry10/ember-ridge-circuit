// render.js — everything the eye sees: the ridge circuit and its scenery,
// the cars, the speed you can feel (shake, streaks, smoke), and the HUD —
// lap counter, speed readout, race timer, positions and the minimap — plus
// the menu, countdown, pause and results screens. All art is drawn in code.

import { TOTAL_LAPS, formatTime } from './race.js';
import { drawCar, speedKmh, CAR_LENGTH } from './cars.js';

const VIEW_W = 1280;
const VIEW_H = 800;
const CAMERA_SCALE = 0.6;

/** Stroke part of the centreline path, from sample a to sample b. */
function strokePathRange(ctx, track, from, to, width, style) {
  ctx.beginPath();
  const count = track.count;
  const steps = Math.max(2, Math.abs(to - from));
  for (let s = 0; s <= steps; s++) {
    const i = (((from + Math.round((s / steps) * (to - from))) % count) + count) % count;
    const p = track.points[i];
    if (s === 0) ctx.moveTo(p[0], p[1]);
    else ctx.lineTo(p[0], p[1]);
  }
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

/** The full centreline as a path, for fills and strokes. */
function traceCentreline(ctx, track) {
  ctx.beginPath();
  track.points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(p[0], p[1]);
    else ctx.lineTo(p[0], p[1]);
  });
  ctx.closePath();
}

/** Checkered start/finish line across the asphalt at sample 0. */
function drawStartLine(ctx, track) {
  const idx = track.gantryIndex;
  const p = track.points[idx];
  const angle = Math.atan2(
    track.points[(idx + 1) % track.count][1] - p[1],
    track.points[(idx + 1) % track.count][0] - p[0],
  );
  ctx.save();
  ctx.translate(p[0], p[1]);
  ctx.rotate(angle);
  const half = track.halfWidth;
  const rows = 2;
  const cols = 11;
  const cell = (half * 2) / cols;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f5f5';
      ctx.fillRect(-half + c * cell, -7 + r * 7, cell + 0.5, 7);
    }
  }
  ctx.restore();
}

/** The start gantry: two posts and an EMBER RIDGE banner over the line. */
function drawGantry(ctx, track) {
  const idx = track.gantryIndex;
  const p = track.points[idx];
  const angle = Math.atan2(
    track.points[(idx + 1) % track.count][1] - p[1],
    track.points[(idx + 1) % track.count][0] - p[0],
  );
  const half = track.halfWidth;
  ctx.save();
  ctx.translate(p[0], p[1]);
  ctx.rotate(angle);
  ctx.fillStyle = '#20242e';
  ctx.fillRect(-half - 14, -8, 12, 16);
  ctx.fillRect(half + 2, -8, 12, 16);
  ctx.fillStyle = '#ff5a2a';
  ctx.fillRect(-half - 16, -14, half * 2 + 32, 8);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EMBER RIDGE', 0, -10);
  ctx.restore();
}

/** The ridge overpass: a road deck crossing over the track, drawn last so cars pass beneath it. */
function drawBridge(ctx, track) {
  const { point, angle } = (function () {
    let lo = 0;
    let hi = track.count;
    const target = track.bridgeProgress * track.total;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (track.cum[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const index = Math.max(0, lo - 1);
    return { point: track.points[index], angle: Math.atan2(track.points[(index + 1) % track.count][1] - track.points[index][1], track.points[(index + 1) % track.count][0] - track.points[index][0]) };
  })();
  ctx.save();
  ctx.translate(point[0], point[1]);
  ctx.rotate(angle);
  // Shadow of the deck on the track below.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(-130, -34, 260, 68);
  // The deck itself: a road crossing the circuit at a right angle.
  ctx.fillStyle = '#6b7280';
  ctx.fillRect(-130, -46, 260, 92);
  ctx.fillStyle = '#4b5563';
  ctx.fillRect(-130, -46, 260, 6);
  ctx.fillRect(-130, 40, 260, 6);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 16]);
  ctx.beginPath();
  ctx.moveTo(-130, 0);
  ctx.lineTo(130, 0);
  ctx.stroke();
  ctx.setLineDash([]);
  // Support pillars at each side of the circuit.
  ctx.fillStyle = '#374151';
  ctx.fillRect(-130, -58, 14, 12);
  ctx.fillRect(116, -58, 14, 12);
  ctx.fillRect(-130, 46, 14, 12);
  ctx.fillRect(116, 46, 14, 12);
  ctx.restore();
}

/** The world: grass, trees, grandstands, track, scenery, cars, bridge. */
function drawWorld(ctx, race) {
  const track = race.track;
  // Grass with mown stripes.
  ctx.fillStyle = '#4c8a3f';
  ctx.fillRect(0, 0, 2600, 1800);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let x = 0; x < 2600; x += 160) ctx.fillRect(x, 0, 80, 1800);

  // Trees, kept clear of the asphalt by the track builder.
  for (const tree of track.trees) {
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(tree.x + 4, tree.y + 5, tree.r, tree.r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = tree.shade > 0.5 ? '#2f6b2a' : '#3a7d33';
    ctx.beginPath();
    ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.beginPath();
    ctx.arc(tree.x - tree.r * 0.3, tree.y - tree.r * 0.3, tree.r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  // Grandstands on the infield side of the start straight, with a crowd.
  for (const pr of track.grandstandProgress) {
    const idx = Math.floor(pr * track.count);
    const p = track.points[idx];
    const angle = Math.atan2(track.points[(idx + 1) % track.count][1] - p[1], track.points[(idx + 1) % track.count][0] - p[0]);
    ctx.save();
    ctx.translate(p[0], p[1]);
    ctx.rotate(angle);
    ctx.fillStyle = '#8a6d3b';
    ctx.fillRect(-70, -(track.halfWidth + 99), 140, 44);
    ctx.fillStyle = '#5b4636';
    ctx.fillRect(-70, -(track.halfWidth + 99), 140, 8);
    const crowd = ['#e74c3c', '#3498db', '#f1c40f', '#ecf0f1', '#9b59b6', '#1abc9c'];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 12; c++) {
        ctx.fillStyle = crowd[(r * 12 + c) % crowd.length];
        ctx.beginPath();
        ctx.arc(-62 + c * 11, -(track.halfWidth + 72) - r * 9, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // The asphalt: dark edge, white edge lines, grey surface, dashed centre.
  traceCentreline(ctx, track);
  ctx.lineWidth = track.halfWidth * 2 + 10;
  ctx.strokeStyle = '#33373f';
  ctx.lineJoin = 'round';
  ctx.stroke();
  traceCentreline(ctx, track);
  ctx.lineWidth = track.halfWidth * 2 + 2;
  ctx.strokeStyle = '#e8e8e8';
  ctx.stroke();
  // Red-and-white curbs on the outside of the hard corners: dashed red
  // under the asphalt, so only a dashed strip shows at each edge.
  const curbRanges = [[0.18, 0.24], [0.34, 0.385], [0.55, 0.585], [0.70, 0.745]];
  ctx.setLineDash([26, 26]);
  for (const [a, b] of curbRanges) {
    strokePathRange(ctx, track, Math.floor(a * track.count), Math.floor(b * track.count), track.halfWidth * 2 + 6, '#c0392b');
  }
  ctx.setLineDash([]);
  traceCentreline(ctx, track);
  ctx.lineWidth = track.halfWidth * 2;
  ctx.strokeStyle = '#4b4f59';
  ctx.stroke();
  traceCentreline(ctx, track);
  ctx.setLineDash([24, 30]);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.stroke();
  ctx.setLineDash([]);

  drawStartLine(ctx, track);
  drawGantry(ctx, track);

  // Tyre stacks guarding the corners.
  for (const stack of track.tyreStacks) {
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.arc(stack.x + 3, stack.y + 4, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d23c2e';
    ctx.beginPath();
    ctx.arc(stack.x, stack.y, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f5f5f5';
    ctx.beginPath();
    ctx.arc(stack.x, stack.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#222222';
    ctx.beginPath();
    ctx.arc(stack.x, stack.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Skid marks left by drifting cars.
  for (const mark of race.skidMarks) {
    ctx.fillStyle = `rgba(20,20,20,${0.5 * mark.life})`;
    ctx.beginPath();
    ctx.arc(mark.x, mark.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // The cars, the player drawn last so it is never hidden.
  const ordered = [...race.cars].sort((a, b) => (a.driver.human ? 1 : 0) - (b.driver.human ? 1 : 0));
  for (const car of ordered) drawCar(ctx, car);

  // Particles: sparks, smoke and dust, above the cars.
  for (const p of race.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  drawBridge(ctx, track);
}

/** The minimap: the whole circuit, shrunk, with a dot per car. */
function drawMinimap(ctx, race, x, y, w, h) {
  const track = race.track;
  ctx.save();
  ctx.fillStyle = 'rgba(10,14,20,0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const scale = Math.min((w - 24) / 2600, (h - 24) / 1800);
  const ox = x + (w - 2600 * scale) / 2;
  const oy = y + (h - 1800 * scale) / 2;
  ctx.beginPath();
  track.points.forEach((p, i) => {
    const px = ox + p[0] * scale;
    const py = oy + p[1] * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#9aa3ad';
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#e8e8e8';
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.driver.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ox + car.x * scale, oy + car.y * scale, car.driver.human ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8,12,18,0.66)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
}

/** The in-race HUD: lap, timer, position, speed, minimap, messages. */
function drawHUD(ctx, race) {
  const player = race.cars[0];
  ctx.textBaseline = 'alphabetic';

  // Lap counter, top left.
  panel(ctx, 18, 16, 218, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 34, 58);
  ctx.fillStyle = '#ffb347';
  ctx.font = 'bold 17px system-ui, sans-serif';
  const lapTime = race.phase === 'racing' || race.phase === 'finished'
    ? formatTime(race.time - player.lapStart)
    : '0:00.00';
  ctx.fillText(`LAP TIME  ${lapTime}`, 34, 88);

  // Race timer and best lap, top centre.
  panel(ctx, VIEW_W / 2 - 130, 16, 260, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 32px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(formatTime(race.time), VIEW_W / 2, 52);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(player.bestLap ? `BEST LAP  ${formatTime(player.bestLap)}` : 'BEST LAP  --:--.--', VIEW_W / 2, 84);

  // Position and the live standings, top right.
  panel(ctx, VIEW_W - 236, 16, 218, 118);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`P${race.playerRank}/4`, VIEW_W - 34, 58);
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'left';
  const order = [...race.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  // Standings rows, one line each, under the big position.
  ctx.font = '15px system-ui, sans-serif';
  order.forEach((car, i) => {
    const yy = 82 + i * 13;
    ctx.fillStyle = car.driver.color;
    ctx.fillText(`${i + 1}`, VIEW_W - 222, yy);
    ctx.fillStyle = car.driver.human ? '#ffffff' : '#c7d0da';
    ctx.fillText(car.driver.name, VIEW_W - 200, yy);
    if (car.finished) {
      ctx.fillStyle = '#9fb3c8';
      ctx.textAlign = 'right';
      ctx.fillText(formatTime(car.finishTime), VIEW_W - 34, yy);
      ctx.textAlign = 'left';
    }
  });

  // Minimap, bottom left.
  drawMinimap(ctx, race, 18, VIEW_H - 158, 232, 140);

  // Speed readout, bottom right: huge number, km/h, and a speed bar.
  const kmh = speedKmh(player);
  panel(ctx, VIEW_W - 268, VIEW_H - 118, 250, 100);
  ctx.fillStyle = player.offTrack ? '#ffb347' : '#ffffff';
  ctx.font = 'bold 62px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh), VIEW_W - 92, VIEW_H - 42);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('km/h', VIEW_W - 82, VIEW_H - 46);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(VIEW_W - 250, VIEW_H - 32, 214, 8);
  ctx.fillStyle = kmh > 160 ? '#ff5a2a' : '#19b8a6';
  ctx.fillRect(VIEW_W - 250, VIEW_H - 32, 214 * Math.min(1, kmh / 200), 8);
  if (player.offTrack) {
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('OFF TRACK', VIEW_W - 34, VIEW_H - 126);
  }

  // Centre announcements (LAP 2, FINAL LAP, WRONG WAY, GO!).
  if (race.message) {
    ctx.textAlign = 'center';
    const alpha = Math.min(1, race.message.t * 2);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 12;
    ctx.fillText(race.message.text, VIEW_W / 2, 300);
    if (race.message.sub) {
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.fillStyle = '#ffb347';
      ctx.fillText(race.message.sub, VIEW_W / 2, 336);
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }

  // Speed streaks at the edges when the car is really moving.
  if (kmh > 150 && race.phase === 'racing') {
    ctx.strokeStyle = 'rgba(255,255,255,0.20)';
    ctx.lineWidth = 2;
    const n = Math.floor((kmh - 150) / 12);
    for (let i = 0; i < n; i++) {
      const yy = ((i * 173 + Math.floor(performance.now() / 16) * 7) % VIEW_H);
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.lineTo(46, yy);
      ctx.moveTo(VIEW_W, (yy + 97) % VIEW_H);
      ctx.lineTo(VIEW_W - 46, (yy + 97) % VIEW_H);
      ctx.stroke();
    }
  }

  // Quiet control hints along the bottom.
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Arrows / WASD drive · Space handbrake · P pause · M mute · R restart', VIEW_W / 2, VIEW_H - 12);
}

/** The countdown: three lights, then GO. */
function drawCountdown(ctx, race) {
  const count = Math.ceil(race.countdownT - 0.4);
  ctx.textAlign = 'center';
  // Lights.
  for (let i = 0; i < 3; i++) {
    const lit = count <= 3 - i && count > 0;
    ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.arc(VIEW_W / 2 - 56 + i * 56, 250, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 110px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 16;
  const label = count > 0 ? String(count) : 'GO!';
  ctx.fillText(label, VIEW_W / 2, 420);
  ctx.shadowBlur = 0;
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillStyle = '#ffb347';
  ctx.fillText('EMBER RIDGE CIRCUIT  ·  3 LAPS  ·  4 DRIVERS', VIEW_W / 2, 470);
}

/** The title screen: the whole circuit on show, then press Enter. */
function drawMenu(ctx, race, time) {
  ctx.fillStyle = 'rgba(6,10,16,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const blink = Math.sin(time * 4) > -0.2;
  ctx.textAlign = 'center';
  const grad = ctx.createLinearGradient(0, 150, 0, 260);
  grad.addColorStop(0, '#ffb347');
  grad.addColorStop(1, '#ff5a2a');
  ctx.fillStyle = grad;
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.7)';
  ctx.shadowBlur = 18;
  ctx.fillText('EMBER RIDGE', VIEW_W / 2, 210);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText('C I R C U I T', VIEW_W / 2, 268);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#d7dee6';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillText('A 3-lap arcade sprint over the ridge — hairpin, S-curves, overpass.', VIEW_W / 2, 312);
  ctx.fillText('Four drivers. One finish line. Brake late, drift early.', VIEW_W / 2, 342);
  if (blink) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText('PRESS ENTER TO RACE', VIEW_W / 2, 640);
  }
  ctx.fillStyle = '#9fb3c8';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('↑↓←→ / WASD — drive      Space — handbrake      P — pause      M — mute', VIEW_W / 2, 690);
  ctx.fillText('Checkpoint gates at every quarter lap — cutting the track never counts.', VIEW_W / 2, 720);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('An original game — art, track and sounds drawn and synthesised in code.', VIEW_W / 2, 768);
}

/** The results screen: position, grade, times, standings. */
function drawResults(ctx, race) {
  const r = race.results;
  if (!r) return;
  ctx.fillStyle = 'rgba(6,10,16,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const cx = VIEW_W / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb347';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('RACE COMPLETE', cx, 130);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 92px system-ui, sans-serif';
  ctx.fillText(`P${r.position}`, cx - 120, 250);
  const gradeColor = r.grade === 'S' ? '#ffd700' : r.grade === 'A' ? '#19b8a6' : r.grade === 'B' ? '#7fb3ff' : '#c7d0da';
  ctx.fillStyle = gradeColor;
  ctx.font = 'bold 92px system-ui, sans-serif';
  ctx.fillText(r.grade, cx + 130, 250);
  ctx.fillStyle = '#d7dee6';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`TOTAL  ${formatTime(r.totalTime)}      BEST LAP  ${formatTime(r.bestLap)}`, cx, 300);
  // Standings table.
  panel(ctx, cx - 260, 330, 520, 210);
  ctx.textAlign = 'left';
  ctx.font = 'bold 20px system-ui, sans-serif';
  r.standings.forEach((row, i) => {
    const yy = 372 + i * 40;
    ctx.fillStyle = row.color;
    ctx.fillText(`${i + 1}`, cx - 236, yy);
    ctx.fillStyle = i === r.position - 1 ? '#ffffff' : '#c7d0da';
    ctx.fillText(row.name, cx - 206, yy);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9fb3c8';
    ctx.fillText(row.time + (row.gap ? `   ${row.gap}` : ''), cx + 236, yy);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  const blink = Math.sin(performance.now() / 300) > -0.2;
  if (blink) ctx.fillText('Press R to race again', cx, 600);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillText('Enter — back to the title screen', cx, 634);
}

/** The pause overlay. */
function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(6,10,16,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('PAUSED', VIEW_W / 2, 360);
  ctx.fillStyle = '#9fb3c8';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('P — resume      R — restart      M — mute', VIEW_W / 2, 410);
}

/** Master render: world from the race camera, then the screen for the phase. */
export function render(ctx, race, time) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  const player = race.cars[0];
  const menuView = race.phase === 'menu' || race.phase === 'finished';
  const scale = menuView ? 0.42 : CAMERA_SCALE;
  const focusX = menuView ? 1300 : player.x;
  const focusY = menuView ? 900 : player.y;
  const viewW = VIEW_W / scale;
  const viewH = VIEW_H / scale;
  let camX = Math.max(viewW / 2, Math.min(2600 - viewW / 2, focusX));
  let camY = Math.max(viewH / 2, Math.min(1800 - viewH / 2, focusY));
  if (viewW >= 2600) camX = 1300;
  if (viewH >= 1800) camY = 900;
  const shakeX = race.shake > 0 ? (Math.random() - 0.5) * race.shake : 0;
  const shakeY = race.shake > 0 ? (Math.random() - 0.5) * race.shake : 0;

  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(scale, scale);
  ctx.translate(-camX + shakeX, -camY + shakeY);
  drawWorld(ctx, race);
  ctx.restore();

  if (race.phase === 'menu') {
    drawMenu(ctx, race, time);
  } else if (race.phase === 'countdown') {
    drawHUD(ctx, race);
    drawCountdown(ctx, race);
  } else if (race.phase === 'racing' || race.phase === 'paused') {
    drawHUD(ctx, race);
    if (race.phase === 'paused') drawPaused(ctx);
  } else if (race.phase === 'finished') {
    drawResults(ctx, race);
  }
}
