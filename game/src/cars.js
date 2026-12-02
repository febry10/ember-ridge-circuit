// cars.js — the cars: arcade physics with real drift, wall scrapes, and
// the autopilot that drives the AI rivals (and the player, only for the
// screenshot demo). One Car object per driver; the race owns the rules,
// this file owns how a car moves and how it looks.

import { nearestOnTrack, progressAt, tangentAt, curvatureAhead } from './track.js';

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

// The four drivers. Original names, four silhouettes told apart by colour
// and by the number on the roof.
export const DRIVERS = [
  { name: 'YOU', color: '#ff5a2a', dark: '#b32d0e', number: '7', human: true },
  { name: 'RANI', color: '#19b8a6', dark: '#0b6e63', number: '12', human: false },
  { name: 'DIMAS', color: '#f2c200', dark: '#9c7d00', number: '23', human: false },
  { name: 'SINTA', color: '#8b5cf6', dark: '#5b21b6', number: '34', human: false },
];

const MAX_SPEED = 420; // px/s — about 190 km/h on the HUD
const MAX_REVERSE = 140;
const ENGINE_ACCEL = 260;
const BRAKE_DECEL = 650;
const GRASS_MAX_SPEED = 190;

/** A car on the circuit. */
export function makeCar(driver, slot) {
  return {
    driver,
    slot,
    x: 0,
    y: 0,
    angle: 0,
    vx: 0,
    vy: 0,
    speed: 0, // signed forward speed, px/s
    trackIndex: 0,
    trackDist: 0, // distance from the centreline
    offTrack: false,
    scraping: false,
    drifting: false,
    steer: 0,
    throttle: false,
    braking: false,
    finished: false,
    finishTime: 0,
    lap: 1,
    lapStart: 0,
    checkpoints: 0, // bitmask of gates passed this lap
    started: false, // the first line crossing is the race start, not a lap
    progress: 0, // lap progress 0..1
    totalProgress: 0, // laps completed + progress, for positions
    bestLap: 0,
    lapTimes: [],
  };
}

/** Place a car on its grid slot, facing down the start straight. */
export function placeOnGrid(car, gridSlot) {
  car.x = gridSlot.x;
  car.y = gridSlot.y;
  car.angle = gridSlot.angle;
  car.vx = 0;
  car.vy = 0;
  car.speed = 0;
  car.trackIndex = 0;
  car.trackDist = 0;
  car.offTrack = false;
  car.scraping = false;
  car.drifting = false;
  car.lap = 1;
  car.checkpoints = 0;
  // The grid sits just past the line, so the race start is the GO, not a
  // line crossing: the first crossing a car makes is a real lap.
  car.started = true;
  car.progress = 0;
  car.totalProgress = 0;
  car.bestLap = 0;
  car.lapTimes = [];
  car.finished = false;
  car.finishTime = 0;
}

/**
 * One physics step. input: { throttle, brake, steer (-1..1), handbrake }.
 * Returns an event bag the race turns into sparks, smoke and sound.
 */
export function stepCar(car, input, track, dt) {
  const events = { scraped: false, driftSmoke: false, offTrack: car.offTrack };
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;

  // Split velocity into forward and lateral parts; the lateral part is what
  // grip eats every step. A handbrake loosens the grip, so the car slides.
  let vForward = car.vx * fx + car.vy * fy;
  let vLat = car.vx * rx + car.vy * ry;

  if (input.throttle && vForward < MAX_SPEED) vForward += ENGINE_ACCEL * dt;
  if (input.brake) {
    if (vForward > 20) vForward -= BRAKE_DECEL * dt;
    else vForward = Math.max(vForward - ENGINE_ACCEL * 0.6 * dt, -MAX_REVERSE);
  }
  // Drag and rolling resistance; grass drags much harder than asphalt.
  const drag = car.offTrack ? 1.15 : 0.22;
  vForward -= vForward * drag * dt;
  if (!input.throttle && !input.brake) vForward -= vForward * 0.35 * dt;

  // Steering bites harder at speed, but never spins the car at a standstill.
  const speedFactor = Math.min(Math.abs(vForward) / 240, 1);
  const steerRate = 2.9 * speedFactor * (input.handbrake ? 1.35 : 1);
  car.angle += input.steer * steerRate * dt * (vForward >= 0 ? 1 : -1);
  car.steer = input.steer;

  const grip = input.handbrake ? 2.0 : 8.5;
  vLat *= Math.exp(-grip * dt);
  car.drifting = input.handbrake && Math.abs(vForward) > 180 && Math.abs(input.steer) > 0.25;
  if (car.drifting) events.driftSmoke = true;

  // Grass caps the speed: cutting a corner never pays.
  if (car.offTrack && vForward > GRASS_MAX_SPEED) vForward = GRASS_MAX_SPEED;

  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nrx = -nfy;
  const nry = nfx;
  car.vx = nfx * vForward + nrx * vLat;
  car.vy = nfy * vForward + nry * vLat;
  car.speed = vForward;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Where are we relative to the track? Off the asphalt, then the wall.
  const near = nearestOnTrack(track, car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.trackDist = near.dist;
  car.offTrack = near.dist > track.halfWidth;
  car.progress = progressAt(track, car.trackIndex);
  car.scraping = false;
  if (near.dist > track.halfWidth + 30) {
    // Push the car back inside the wall and bleed its speed off.
    const p = track.points[near.index];
    const dx = car.x - p[0];
    const dy = car.y - p[1];
    const len = Math.hypot(dx, dy) || 1;
    const allowed = track.halfWidth + 28;
    car.x = p[0] + (dx / len) * allowed;
    car.y = p[1] + (dy / len) * allowed;
    const nx = dx / len;
    const ny = dy / len;
    const intoWall = car.vx * nx + car.vy * ny;
    if (intoWall > 0) {
      car.vx -= nx * intoWall * 1.4;
      car.vy -= ny * intoWall * 1.4;
    }
    car.speed *= 0.55;
    car.trackDist = track.halfWidth + 28;
    car.scraping = true;
    events.scraped = true;
  }
  return events;
}

/**
 * Autopilot input for a car: chase a point up the road, brake early for
 * corners (the curvature ahead sets the target speed), and rubber-band:
 * a car behind its rival goes a little faster, one ahead a little slower,
 * so the field stays close for the whole race.
 */
export function autopilotInput(car, track, rivalProgress) {
  const lookAhead = 26;
  const targetIndex = (car.trackIndex + lookAhead) % track.count;
  const tp = track.points[targetIndex];
  // Each driver holds their own line: a fixed lateral offset from the centre.
  const lateral = [-14, 10, -4, 18][car.slot] ?? 0;
  const ta = tangentAt(track, targetIndex);
  const tx = tp[0] + Math.cos(ta + Math.PI / 2) * lateral;
  const ty = tp[1] + Math.sin(ta + Math.PI / 2) * lateral;

  const desired = Math.atan2(ty - car.y, tx - car.x);
  let diff = desired - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Brake early: the sharper the corner ahead, the slower the target speed.
  const curve = curvatureAhead(track, car.trackIndex, 30);
  let targetSpeed = 420 - curve * 800;
  targetSpeed = Math.max(165, Math.min(420, targetSpeed));
  if (rivalProgress !== undefined) {
    const gap = rivalProgress - car.totalProgress;
    targetSpeed *= 1 + Math.max(-0.06, Math.min(0.09, gap * 0.00012));
  }
  return {
    throttle: car.speed < targetSpeed,
    brake: car.speed > targetSpeed + 40,
    steer,
    handbrake: false,
  };
}

/** km/h for the HUD: the track's scale reads about 0.45 km/h per px/s. */
export function speedKmh(car) {
  return Math.max(0, Math.round(Math.abs(car.speed) * 0.45));
}

/** Draw one car: shadow, body, wing, windshield, roof number, brake glow. */
export function drawCar(ctx, car) {
  const d = car.driver;
  ctx.save();
  ctx.translate(car.x, car.y);
  // Soft shadow on the asphalt.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(2, 4, CAR_LENGTH * 0.55, CAR_WIDTH * 0.55, car.angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(car.angle);

  // Body: rounded rectangle with a darker edge, nose to the right.
  const w = CAR_LENGTH;
  const h = CAR_WIDTH;
  const r = 7;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + r, -h / 2);
  ctx.lineTo(w / 2 - 10, -h / 2);
  ctx.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + 6);
  ctx.lineTo(w / 2, h / 2 - 6);
  ctx.quadraticCurveTo(w / 2, h / 2, w / 2 - 10, h / 2);
  ctx.lineTo(-w / 2 + r, h / 2);
  ctx.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  ctx.lineTo(-w / 2, -h / 2 + r);
  ctx.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  ctx.closePath();
  ctx.fillStyle = d.color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = d.dark;
  ctx.stroke();

  // Rear wing and front splitter.
  ctx.fillStyle = d.dark;
  ctx.fillRect(-w / 2 - 2, -h / 2 - 2, 6, h + 4);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(w / 2 - 3, -h / 2 + 2, 3, h - 4);

  // Windshield, roof, and the driver's number.
  ctx.fillStyle = '#1b2a3a';
  ctx.beginPath();
  ctx.roundRect(2, -h / 2 + 4, 12, h - 8, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(d.number, -8, 0);

  // Brake lights flare when the car is braking.
  if (car.braking) {
    ctx.fillStyle = '#ff2222';
    ctx.beginPath();
    ctx.arc(-w / 2 - 1, -h / 2 + 5, 3, 0, Math.PI * 2);
    ctx.arc(-w / 2 - 1, h / 2 - 5, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // Headlight dots.
  ctx.fillStyle = '#fff8c0';
  ctx.beginPath();
  ctx.arc(w / 2 - 1, -h / 2 + 5, 2, 0, Math.PI * 2);
  ctx.arc(w / 2 - 1, h / 2 - 5, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
