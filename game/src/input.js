// input.js — keyboard state for the race. Arrows or WASD drive, Space is
// the handbrake, P pauses, M mutes, R restarts, Enter starts. Keys are
// tracked as a held set so the game reads them every frame; the game loop
// owns the edge-triggered actions (Enter, R, P, M) through callbacks.

export const GAME_KEYS = [
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space',
  'Enter', 'KeyR', 'KeyP', 'KeyM', 'Escape',
];

export function createInput() {
  const input = {
    up: false,
    down: false,
    left: false,
    right: false,
    handbrake: false,
    // Edge-triggered actions: the game loop drains these once per frame.
    pressedEnter: false,
    pressedRestart: false,
    pressedPause: false,
    pressedMute: false,
    anyKey: false,
  };

  function refresh(held) {
    input.up = held.has('ArrowUp') || held.has('KeyW');
    input.down = held.has('ArrowDown') || held.has('KeyS');
    input.left = held.has('ArrowLeft') || held.has('KeyA');
    input.right = held.has('ArrowRight') || held.has('KeyD');
    input.handbrake = held.has('Space');
  }

  const held = new Set();
  input.attach = function attach(onFirstKey) {
    window.addEventListener('keydown', (event) => {
      if (GAME_KEYS.includes(event.code)) event.preventDefault();
      if (event.repeat) return;
      input.anyKey = true;
      if (onFirstKey) onFirstKey();
      held.add(event.code);
      refresh(held);
      if (event.code === 'Enter') input.pressedEnter = true;
      if (event.code === 'KeyR') input.pressedRestart = true;
      if (event.code === 'KeyP' || event.code === 'Escape') input.pressedPause = true;
      if (event.code === 'KeyM') input.pressedMute = true;
    });
    window.addEventListener('keyup', (event) => {
      held.delete(event.code);
      refresh(held);
    });
    window.addEventListener('blur', () => {
      held.clear();
      refresh(held);
    });
  };

  /** Clear the edge-triggered flags after the game loop has read them. */
  input.drain = function drain() {
    input.pressedEnter = false;
    input.pressedRestart = false;
    input.pressedPause = false;
    input.pressedMute = false;
  };

  return input;
}
