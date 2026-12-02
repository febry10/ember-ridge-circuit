// main.js — boot and the game loop. Wires the track, the race, the input,
// the sound and the renderer together, and owns the phase transitions the
// race does not (menu, pause, restart, mute). It also owns the screenshot
// hooks (?shot=start|play|end): a demo autopilot fast-forwards the race to
// a chosen moment so a screenshot shows the real game at that moment —
// title, mid-race action, or the results screen.

import { buildTrack } from './track.js';
import { createRace, startRace, updateRace, resetToGrid, formatTime } from './race.js';
import { render } from './render.js';
import { createInput } from './input.js';
import { createSoundEngine } from './audio.js';
import { speedKmh } from './cars.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const track = buildTrack();
const race = createRace(track);
const input = createInput();
const sound = createSoundEngine();

// Test and screenshot handle: headless runs read the live state from here.
window.__ember = {
  race,
  errors: [],
  state() {
    const player = race.cars[0];
    return {
      phase: race.phase,
      lap: player.lap,
      time: race.time,
      speedKmh: speedKmh(player),
      rank: race.playerRank,
      progress: player.progress,
      totalProgress: player.totalProgress,
      checkpoints: player.checkpoints,
      finished: player.finished,
      results: race.results,
      cars: race.cars.map((car) => ({
        name: car.driver.name,
        lap: car.lap,
        progress: car.progress,
        totalProgress: car.totalProgress,
        finished: car.finished,
      })),
    };
  },
};
window.addEventListener('error', (event) => {
  window.__ember.errors.push(String(event.message || event.error));
});

input.attach(() => sound.unlock());

let prevPhase = race.phase;
let prevCount = race.lastCount;

/** One frame: advance the race, drive the sound, draw the world. */
function frame(now) {
  const dt = Math.min(0.05, (now - frame.last) / 1000 || 0.016);
  frame.last = now;
  const time = now / 1000;

  // Edge-triggered keys.
  if (input.pressedMute) sound.toggleMute();
  if (input.pressedPause && (race.phase === 'racing' || race.phase === 'paused')) {
    race.phase = race.phase === 'racing' ? 'paused' : 'racing';
  }
  if (input.pressedRestart && race.phase !== 'menu') {
    startRace(race, race.autopilot);
  }
  if (input.pressedEnter) {
    if (race.phase === 'menu') startRace(race, false);
    else if (race.phase === 'finished') {
      resetToGrid(race);
      race.phase = 'menu';
    }
  }
  input.drain();

  updateRace(race, input, dt);

  // Countdown beeps follow the race's counter; the fanfare greets the finish.
  if (race.phase === 'countdown' && race.lastCount !== prevCount) {
    prevCount = race.lastCount;
    sound.countdown(race.lastCount);
  }
  if (race.phase === 'finished' && prevPhase !== 'finished') sound.fanfare();
  prevPhase = race.phase;

  const player = race.cars[0];
  sound.update(race.phase === 'racing' ? speedKmh(player) : 0, player.drifting, player.offTrack);

  render(ctx, race, time);
  requestAnimationFrame(frame);
}
frame.last = performance.now();

/**
 * Fast-forward the race with the demo autopilot, without rendering: used by
 * the screenshot hooks so a still image shows a real moment of the race.
 */
function fastForward(seconds, untilFinished) {
  const dt = 1 / 60;
  const maxSteps = 40000;
  let steps = 0;
  const silentInput = { up: false, down: false, left: false, right: false, handbrake: false };
  while (steps++ < maxSteps) {
    updateRace(race, silentInput, dt);
    if (untilFinished && race.phase === 'finished') break;
    if (!untilFinished && race.phase === 'racing' && race.time >= seconds) break;
    if (race.phase !== 'countdown' && race.phase !== 'racing') break;
  }
  return steps;
}

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot === 'start') {
  // Title screen, rendered once at a moment the PRESS ENTER prompt is lit.
  render(ctx, race, 0.5);
} else if (shot === 'play') {
  // Mid-race: lights out, autopilot on, ~24 seconds of racing, then hold.
  startRace(race, true);
  fastForward(24, false);
  render(ctx, race, 0);
} else if (shot === 'end') {
  // The full three laps, then the results screen.
  startRace(race, true);
  fastForward(0, true);
  render(ctx, race, 0);
} else {
  // Title screen (and the normal game): the loop runs.
  render(ctx, race, 0);
  requestAnimationFrame(frame);
}
