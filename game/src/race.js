// race.js — the race itself: the state machine (menu, countdown, racing,
// paused, finished), checkpoint-validated laps, positions, timing, and the
// particles that make speed visible (sparks, drift smoke, grass dust).

import { DRIVERS, makeCar, placeOnGrid, stepCar, autopilotInput } from './cars.js';

export const TOTAL_LAPS = 3;
const ALL_GATES = 0b111; // gates at 25%, 50% and 75% of the lap

/** Format seconds as M:SS.cc for the HUD and the results screen. */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

/** A fresh race on the given track. */
export function createRace(track) {
  const race = {
    track,
    phase: 'menu', // menu | countdown | racing | paused | finished
    cars: DRIVERS.map((driver, i) => makeCar(driver, i)),
    time: 0,
    countdownT: 0,
    lastCount: 4,
    autopilot: false, // demo mode: the player car drives itself (screenshots)
    message: null, // { text, sub, t }
    shake: 0,
    particles: [],
    skidMarks: [],
    playerRank: 1,
    results: null,
    finishDelay: 0,
  };
  resetToGrid(race);
  return race;
}

/** Put every car on its grid slot and clear the timing. */
export function resetToGrid(race) {
  race.cars.forEach((car, i) => placeOnGrid(car, race.track.gridSlots[i]));
  race.time = 0;
  race.countdownT = 0;
  race.lastCount = 4;
  race.message = null;
  race.shake = 0;
  race.particles = [];
  race.skidMarks = [];
  race.playerRank = 1;
  race.results = null;
  race.finishDelay = 0;
  race.cars.forEach((car) => {
    car.lapStart = 0;
  });
}

/** From the menu (or the results) into the 3-2-1-GO countdown. */
export function startRace(race, autopilot = false) {
  resetToGrid(race);
  race.autopilot = autopilot;
  race.phase = 'countdown';
  race.countdownT = 3.4;
  race.lastCount = 4;
}

function announce(race, text, sub = '', hold = 1.6) {
  race.message = { text, sub, t: hold };
}

function addParticles(race, x, y, count, color, speed, life, size) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.4 + Math.random() * 0.8);
    race.particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life,
      maxLife: life,
      color,
      size: size * (0.7 + Math.random() * 0.6),
    });
  }
  if (race.particles.length > 420) race.particles.splice(0, race.particles.length - 420);
}

/** A lap gate crossed, or the start line: validate and count the lap. */
function crossStartLine(race, car) {
  if (car.finished) return;
  // The grid sits just behind the line: the first crossing starts the race.
  if (!car.started) {
    car.started = true;
    car.lapStart = race.time;
    return;
  }
  if (car.checkpoints === ALL_GATES) {
    const lapTime = race.time - car.lapStart;
    car.lapTimes.push(lapTime);
    if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lap++;
    car.lapStart = race.time;
    car.checkpoints = 0;
    if (car.lap > TOTAL_LAPS) {
      car.finished = true;
      car.finishTime = race.time;
      // Finished cars keep ranking by finish time, ahead of anyone lapping.
      car.totalProgress = TOTAL_LAPS + Math.max(0, (400 - car.finishTime) / 400);
      if (car.driver.human) {
        race.finishDelay = 2.2;
        announce(race, 'FINISH!', `Total ${formatTime(car.finishTime)}`, 2.2);
      }
    } else if (car.driver.human) {
      announce(race, car.lap === TOTAL_LAPS ? 'FINAL LAP!' : `LAP ${car.lap}`, car.bestLap ? `Best ${formatTime(car.bestLap)}` : '', 1.6);
    }
  } else if (car.driver.human) {
    // Cutting the track never counts: the lap is thrown away.
    car.checkpoints = 0;
    announce(race, 'LAP NOT COUNTED', 'You missed a checkpoint gate', 1.8);
  }
}

/** Step one car's lap/position bookkeeping after its physics step. */
function trackLapProgress(race, car, prevProgress) {
  const now = car.progress;
  // Gates at 25 / 50 / 75 percent of the lap.
  for (let g = 0; g < 3; g++) {
    const gate = race.track.checkpoints[g];
    if (prevProgress < gate && now >= gate) car.checkpoints |= 1 << g;
  }
  // The start line: progress wraps from ~1 back to ~0.
  if (prevProgress > 0.85 && now < 0.15) crossStartLine(race, car);
  // Wrong way: progress falling hard without a wrap.
  if (!car.finished && prevProgress - now > 0.06 && !(prevProgress > 0.85 && now < 0.15)) {
    if (car.driver.human && (!race.message || race.message.text !== 'WRONG WAY')) {
      announce(race, 'WRONG WAY', 'Turn around!', 1.2);
    }
  }
  if (!car.finished) car.totalProgress = (car.lap - 1) + now;
}

/** Rank the field by total progress; returns the player's rank (1-based). */
function rankField(race) {
  const order = [...race.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  order.forEach((car, i) => { car.rank = i + 1; });
  return race.cars[0].rank;
}

/** Grade the player's race: position first, then pace. */
function gradeRace(race) {
  const player = race.cars[0];
  if (player.rank === 1) return player.finishTime < 100 ? 'S' : 'A';
  if (player.rank === 2) return 'A';
  if (player.rank === 3) return 'B';
  return 'C';
}

/** Build the results table once the player finishes. */
function buildResults(race) {
  const player = race.cars[0];
  const order = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  race.results = {
    position: player.rank,
    totalTime: player.finishTime,
    bestLap: player.bestLap,
    grade: gradeRace(race),
    standings: order.map((car) => ({
      name: car.driver.name,
      color: car.driver.color,
      time: car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`,
      gap: car.finished && car !== player
        ? `+${(car.finishTime - player.finishTime).toFixed(1)}s`
        : '', // still racing: its LAP x/3 in the time column says enough
    })),
  };
  race.phase = 'finished';
}

/**
 * One race step. input is the player's keyboard state
 * ({ up, down, left, right, handbrake }); the AI drives itself.
 */
export function updateRace(race, input, dt) {
  if (race.message) {
    race.message.t -= dt;
    if (race.message.t <= 0) race.message = null;
  }
  race.shake = Math.max(0, race.shake - dt * 14);

  // Particles and skid marks always age, even between phases.
  for (let i = race.particles.length - 1; i >= 0; i--) {
    const p = race.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
    p.life -= dt;
    if (p.life <= 0) race.particles.splice(i, 1);
  }
  for (let i = race.skidMarks.length - 1; i >= 0; i--) {
    race.skidMarks[i].life -= dt * 0.12;
    if (race.skidMarks[i].life <= 0) race.skidMarks.splice(i, 1);
  }

  if (race.phase === 'countdown') {
    race.countdownT -= dt;
    const count = Math.ceil(race.countdownT - 0.4);
    if (count !== race.lastCount && count >= 0) {
      race.lastCount = count;
      if (count === 0) announce(race, 'GO!', '', 0.9);
    }
    if (race.countdownT <= 0) {
      race.phase = 'racing';
      race.time = 0;
      race.cars.forEach((car) => { car.lapStart = 0; });
    }
    return;
  }
  if (race.phase !== 'racing') return;

  race.time += dt;
  const player = race.cars[0];

  race.cars.forEach((car) => {
    const prevProgress = car.progress;
    let carInput;
    if (car.driver.human && !race.autopilot) {
      carInput = {
        throttle: input.up,
        brake: input.down,
        steer: (input.right ? 1 : 0) - (input.left ? 1 : 0),
        handbrake: input.handbrake,
      };
    } else {
      const rival = car.driver.human ? race.cars[1].totalProgress : player.totalProgress;
      carInput = autopilotInput(car, race.track, rival);
    }
    car.braking = carInput.brake;
    const events = stepCar(car, carInput, race.track, dt);
    if (events.scraped) {
      race.shake = Math.min(9, race.shake + 5);
      addParticles(race, car.x, car.y, 6, '#ffb347', 260, 0.35, 3);
    }
    if (events.driftSmoke) {
      addParticles(race, car.x, car.y, 2, 'rgba(220,220,220,0.7)', 60, 0.6, 7);
      const backX = car.x - Math.cos(car.angle) * 20;
      const backY = car.y - Math.sin(car.angle) * 20;
      race.skidMarks.push({ x: backX, y: backY, life: 1 });
      if (race.skidMarks.length > 400) race.skidMarks.shift();
    }
    if (car.offTrack && Math.abs(car.speed) > 120) {
      addParticles(race, car.x, car.y, 1, 'rgba(120,90,40,0.6)', 90, 0.5, 6);
    }
    trackLapProgress(race, car, prevProgress);
  });

  race.playerRank = rankField(race);

  // The player finished: let the moment land, then show the results.
  if (player.finished) {
    race.finishDelay -= dt;
    if (race.finishDelay <= 0) buildResults(race);
  }
}
