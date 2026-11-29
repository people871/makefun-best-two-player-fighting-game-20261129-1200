// JALANAN NEON — audio.js
// Synthesised WebAudio effects only — no audio files. Everything is generated
// in code: punch thuds, blocks, jumps, KO booms, round bells, plus a looping
// background-music sequencer (bass + lead + hats, A minor, 132 BPM).
let ctx = null;
let muted = false;
let musicGain = null;

export function ensureAudio() {
  if (!ctx) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
  }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  if (ctx && !musicGain) {
    musicGain = ctx.createGain();
    musicGain.gain.value = muted ? 0 : 0.5;
    musicGain.connect(ctx.destination);
    if (musicPending) { musicPending = false; music.start(); }
  }
  return ctx;
}

export function toggleMute() {
  muted = !muted;
  if (musicGain) musicGain.gain.value = muted ? 0 : 0.5;
  return muted;
}

function tone(freq, dur, type, vol, slideTo) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(ctx.destination);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

function noise(dur, vol, lowpass) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = lowpass;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(ctx.destination);
  src.start(t0);
}

export const sfx = {
  hit(dmg) { noise(0.09, 0.5, 900); tone(160, 0.1, 'sine', 0.5, 60); if (dmg >= 9) tone(90, 0.16, 'sine', 0.5, 40); },
  block() { tone(1200, 0.05, 'square', 0.12); noise(0.04, 0.2, 3000); },
  jump() { tone(300, 0.12, 'sine', 0.15, 620); },
  dash() { noise(0.08, 0.15, 1800); },
  special() { tone(220, 0.25, 'sawtooth', 0.25, 880); noise(0.2, 0.25, 2400); },
  super() { tone(110, 0.5, 'sawtooth', 0.35, 660); tone(55, 0.6, 'sine', 0.4, 30); noise(0.4, 0.3, 1200); },
  ko() { tone(70, 0.9, 'sine', 0.6, 28); noise(0.7, 0.5, 500); },
  bell() { tone(880, 0.5, 'sine', 0.3); tone(1320, 0.4, 'sine', 0.2); },
  select() { tone(660, 0.07, 'square', 0.15); },
  round() { tone(440, 0.15, 'square', 0.2); tone(660, 0.25, 'square', 0.2); },
};

// ---------- Background music loop ----------
// Original 4-bar loop in A minor at 132 BPM, sequenced with a lookahead
// scheduler (no audio files, no drift: steps are placed on the AudioContext
// clock, so the loop repeats cleanly bar after bar).
const BPM = 132;
const STEP_DUR = 60 / BPM / 4; // one 16th note
const LOOP_STEPS = 64;          // 4 bars of 16 steps
const BASS_ROOTS = [45, 41, 48, 43]; // A2 F2 C3 G2, one root per bar
// Lead riff, one entry per 16th step (0 = rest). A minor pentatonic.
const LEAD = [
  69, 0, 72, 0, 76, 0, 72, 0, 74, 0, 76, 0, 79, 0, 76, 0,
  72, 0, 69, 0, 72, 0, 74, 0, 76, 0, 74, 0, 72, 0, 0, 0,
  69, 0, 72, 0, 76, 0, 79, 0, 81, 0, 79, 0, 76, 0,
  74, 0, 76, 0, 72, 0, 74, 0, 69, 0, 0, 0, 0, 0, 0, 0,
];
const midiFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

let musicTimer = null;
let musicPending = false;
let musicStep = 0;       // total steps scheduled (monotonic, for tests)
let musicNextTime = 0;   // AudioContext time of the next step

function scheduleNote(freq, at, dur, type, vol) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.001, at + dur);
  o.connect(g); g.connect(musicGain);
  o.start(at); o.stop(at + dur + 0.03);
}

function scheduleHat(at, vol) {
  const len = Math.floor(ctx.sampleRate * 0.03);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'highpass'; f.frequency.value = 7000;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(musicGain);
  src.start(at);
}

function scheduleStep(step, at) {
  const bar = Math.floor(step / 16) % 4;
  const inBar = step % 16;
  // Bass: eighth-note pulse, root on the beat, fifth on step 8.
  if (inBar % 2 === 0) {
    const root = BASS_ROOTS[bar] + (inBar === 8 ? 7 : 0);
    scheduleNote(midiFreq(root), at, STEP_DUR * 1.8, 'triangle', 0.5);
  }
  // Lead pluck on the riff's notes.
  const lead = LEAD[step % LOOP_STEPS];
  if (lead) scheduleNote(midiFreq(lead), at, STEP_DUR * 1.6, 'square', 0.10);
  // Hat on the off-beat 16ths.
  if (inBar % 2 === 1) scheduleHat(at, 0.10);
}

function musicTick() {
  if (!ctx || !musicGain) return;
  while (musicNextTime < ctx.currentTime + 0.3) {
    scheduleStep(musicStep % LOOP_STEPS, musicNextTime);
    musicStep++;
    musicNextTime += STEP_DUR;
  }
}

export const music = {
  start() {
    if (musicTimer) return;
    ensureAudio();
    if (!ctx || ctx.state !== 'running' || !musicGain) {
      // No gesture yet (e.g. a ?shot= page): retry on the next ensureAudio.
      musicPending = true;
      return;
    }
    musicNextTime = ctx.currentTime + 0.06;
    musicTimer = setInterval(musicTick, 90);
    musicTick();
  },
  stop() {
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
    musicPending = false;
  },
  isPlaying() { return musicTimer !== null; },
  steps() { return musicStep; },
  pending() { return musicPending; },
};
