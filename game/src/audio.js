// audio.js — every sound is synthesised live with WebAudio: an engine hum
// that rises with speed, a skid hiss, countdown beeps and a finish fanfare.
// No audio files, no network. Everything is guarded: if audio is unavailable
// the game simply stays silent.

export function createSoundEngine() {
  const engine = {
    ctx: null,
    master: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    noise: null,
    noiseGain: null,
    muted: false,
    started: false,
  };

  /** Call from a user gesture (keypress/click): browsers need one. */
  engine.unlock = function unlock() {
    if (engine.started) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      engine.ctx = new Ctx();
      engine.master = engine.ctx.createGain();
      engine.master.gain.value = engine.muted ? 0 : 0.5;
      engine.master.connect(engine.ctx.destination);

      // Engine: two detuned saws through a low-pass, pitch follows speed.
      engine.engineOsc = engine.ctx.createOscillator();
      engine.engineOsc.type = 'sawtooth';
      engine.engineOsc.frequency.value = 60;
      engine.engineOsc2 = engine.ctx.createOscillator();
      engine.engineOsc2.type = 'sawtooth';
      engine.engineOsc2.frequency.value = 91;
      engine.engineGain = engine.ctx.createGain();
      engine.engineGain.gain.value = 0;
      const filter = engine.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engine.engineOsc.connect(filter);
      engine.engineOsc2.connect(filter);
      filter.connect(engine.engineGain);
      engine.engineGain.connect(engine.master);
      engine.engineOsc.start();
      engine.engineOsc2.start();

      // Skid: looped white noise, gain driven by drifting.
      const length = engine.ctx.sampleRate * 1;
      const buffer = engine.ctx.createBuffer(1, length, engine.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      engine.noise = engine.ctx.createBufferSource();
      engine.noise.buffer = buffer;
      engine.noise.loop = true;
      const noiseFilter = engine.ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = 1100;
      engine.noiseGain = engine.ctx.createGain();
      engine.noiseGain.gain.value = 0;
      engine.noise.connect(noiseFilter);
      noiseFilter.connect(engine.noiseGain);
      engine.noiseGain.connect(engine.master);
      engine.noise.start();

      engine.started = true;
    } catch {
      // No audio: the game plays on silently.
      engine.ctx = null;
    }
  };

  /** Engine pitch and skid level, called every frame from the game loop. */
  engine.update = function update(speedKmh, drifting, offTrack) {
    if (!engine.ctx || engine.muted) {
      if (engine.engineGain) engine.engineGain.gain.value = 0;
      if (engine.noiseGain) engine.noiseGain.gain.value = 0;
      return;
    }
    const t = engine.ctx.currentTime;
    const rpm = 55 + (speedKmh / 200) * 165;
    engine.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    engine.engineOsc2.frequency.setTargetAtTime(rpm * 1.494, t, 0.08);
    engine.engineGain.gain.setTargetAtTime(speedKmh > 4 ? 0.05 + speedKmh / 3200 : 0, t, 0.1);
    const skid = drifting || offTrack ? 0.09 : 0;
    engine.noiseGain.gain.setTargetAtTime(skid, t, 0.06);
  };

  engine.beep = function beep(freq, duration, when = 0) {
    if (!engine.ctx || engine.muted) return;
    try {
      const t = engine.ctx.currentTime + when;
      const osc = engine.ctx.createOscillator();
      const gain = engine.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(gain);
      gain.connect(engine.master);
      osc.start(t);
      osc.stop(t + duration + 0.05);
    } catch {
      // A failed beep is never worth breaking the race over.
    }
  };

  /** 3-2-1 beeps, then the higher GO beep. */
  engine.countdown = function countdown(count) {
    engine.beep(count === 0 ? 880 : 440, count === 0 ? 0.5 : 0.18);
  };

  /** A short rising fanfare for the finish. */
  engine.fanfare = function fanfare() {
    if (!engine.ctx || engine.muted) return;
    [523, 659, 784, 1047].forEach((freq, i) => engine.beep(freq, 0.35, i * 0.13));
  };

  engine.toggleMute = function toggleMute() {
    engine.muted = !engine.muted;
    if (engine.master && engine.ctx) {
      engine.master.gain.setTargetAtTime(engine.muted ? 0 : 0.5, engine.ctx.currentTime, 0.05);
    }
    return engine.muted;
  };

  return engine;
}
