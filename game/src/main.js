// JALANAN NEON — main.js
// Bootstrap: canvas, fixed-timestep loop (60 Hz logic), screen input routing,
// resize-to-fit, and the ?shot= / ?selftest=1 hooks.
import { Game } from './game.js';
import { VIEW_W, VIEW_H, ROSTER_ORDER, ARENA_ORDER, AI_LEVELS } from './config.js';
import { installInput, isHeld, wasPressed, consumePressed, endFrameInput, anyKeyPressed, P1_MAP, P2_MAP } from './input.js';
import { applyShot, installSelfTest } from './shots.js';
import { ensureAudio, toggleMute, sfx } from './audio.js';
import { loadSprites } from './sprites.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const game = new Game();

function resize() {
  // Leave room for the help bar under the canvas.
  const scale = Math.min(window.innerWidth / VIEW_W, (window.innerHeight - 44) / VIEW_H);
  canvas.style.width = Math.floor(VIEW_W * scale) + 'px';
  canvas.style.height = Math.floor(VIEW_H * scale) + 'px';
}
window.addEventListener('resize', resize);
resize();

installInput();
installSelfTest(game);

// Sprites load before the first frame (and before shot staging): the game
// waits for them, and falls back to its procedural vector fighters if any
// image fails — the game never breaks on a missing file.
const sprites = await loadSprites().catch((e) => {
  console.warn('sprites failed, procedural fallback', e);
  return null;
});
game.sprites = sprites;
window.__JALANAN_SPRITES_READY = true;

const params = new URLSearchParams(location.search);
const shotN = parseInt(params.get('shot') || '0', 10);
const selftest = params.get('selftest') === '1';

// Title / select input is routed here (fight input lives in fighter.js).
function routeScreenInput() {
  if (game.screen === 'title') {
    if (wasPressed('KeyT')) {
      // Training mode: P2 becomes a dummy, frame data + damage on screen.
      anyKeyPressed();
      ensureAudio();
      game.startTraining();
      sfx.select();
    } else if (wasPressed('KeyA')) {
      // A toggles 2P → AI, then cycles the AI level on further presses.
      // Consume the keypress's anyKey flag, or the next frame's
      // anyKeyPressed() would jump straight to the select screen and the
      // level could never be cycled (session-2 bug, caught by self-test).
      anyKeyPressed();
      if (game.mode === '2p') { game.mode = 'ai'; game.aiLevel = 0; }
      else game.aiLevel = (game.aiLevel + 1) % AI_LEVELS.length;
      sfx.select();
    } else if (wasPressed('Enter') || wasPressed('NumpadEnter') || anyKeyPressed()) {
      ensureAudio();
      game.setScreen('select');
      sfx.select();
    }
  } else if (game.screen === 'select') {
    const n = ROSTER_ORDER.length;
    const move = (sel, dir, key) => {
      sel[key] = (sel[key] + dir + n) % n;
      sfx.select();
    };
    if (wasPressed(P1_MAP.left)) move(game.sel, -1, 'p1');
    if (wasPressed(P1_MAP.right)) move(game.sel, 1, 'p1');
    if (game.mode === '2p') {
      if (wasPressed(P2_MAP.left)) move(game.sel, -1, 'p2');
      if (wasPressed(P2_MAP.right)) move(game.sel, 1, 'p2');
    }
    if (wasPressed('KeyR')) {
      // Cycle arena: 6 named arenas, then ACAK (random each match).
      game.arenaIdx = (game.arenaIdx + 1) % (ARENA_ORDER.length + 1);
      sfx.select();
    }
    if (wasPressed('KeyT')) {
      // Training mode from the select screen, with the highlighted fighters.
      anyKeyPressed();
      ensureAudio();
      game.startTraining();
      sfx.select();
    }
    if (wasPressed(P1_MAP.jab) || wasPressed('Enter')) {
      ensureAudio();
      game.selDone.p1 = true;
      sfx.select();
      if (game.mode === 'ai') game.selDone.p2 = true; // AI picks its own fighter
    }
    if (game.mode === '2p' && (wasPressed(P2_MAP.jab) || wasPressed('NumpadEnter'))) {
      ensureAudio();
      game.selDone.p2 = true;
      sfx.select();
    }
    if (game.selDone.p1 && game.selDone.p2) game.startMatch();
  } else if (game.screen === 'matchEnd') {
    if (wasPressed('Enter') || wasPressed('NumpadEnter')) {
      game.startMatch();
    } else if (wasPressed('Escape')) {
      game.selDone = { p1: false, p2: false };
      game.setScreen('select');
    }
  } else if (game.screen === 'fight' && game.training) {
    // Training keys: 1-4 pick the dummy behaviour, R resets, ESC exits.
    if (wasPressed('Digit1')) game.dummyMode = 0;
    if (wasPressed('Digit2')) game.dummyMode = 1;
    if (wasPressed('Digit3')) game.dummyMode = 2;
    if (wasPressed('Digit4')) game.dummyMode = 3;
    if (wasPressed('KeyR')) game.resetTrainingFight('RESET');
    if (wasPressed('Escape')) {
      // Consume the keypress's anyKey flag, or the title screen's
      // anyKeyPressed() next frame would jump straight to select.
      anyKeyPressed();
      game.endTraining();
      game.setScreen('title');
    }
  }
  if (wasPressed('KeyM')) toggleMute();
}

let acc = 0;
let last = performance.now();

function frame(now) {
  const dt = Math.min(100, now - last);
  last = now;
  acc += dt;
  let steps = 0;
  while (acc >= 1000 / 60 && steps < 4) {
    routeScreenInput();
    // hpTrail eases toward hp for the white damage trail.
    if (game.p1 && game.p2) {
      for (const f of [game.p1, game.p2]) {
        if (f.hpTrail === undefined) f.hpTrail = f.hp;
        f.hpTrail += (f.hp - f.hpTrail) * 0.03;
        if (Math.abs(f.hpTrail - f.hp) < 0.5) f.hpTrail = f.hp;
      }
    }
    game.update();
    endFrameInput();
    acc -= 1000 / 60;
    steps++;
  }
  if (steps === 4) acc = 0; // drop backlog rather than spiral
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  game.draw(ctx);
  requestAnimationFrame(frame);
}

// Shot staging must happen after a match exists: start one, then stage.
// Each shot uses its own fighter pair + arena for a busier frame.
const SHOT_SETUP = {
  1: { sel: { p1: 1, p2: 5 }, arenaIdx: 1 }, // Asep vs Bela, Pasar Malam
  3: { sel: { p1: 0, p2: 4 }, arenaIdx: 0 }, // Udin vs Siti, Jalanan Neon
  4: { sel: { p1: 2, p2: 6 }, arenaIdx: 3 }, // Joko vs Laila, Rooftop
};
if (shotN > 0) {
  const setup = SHOT_SETUP[shotN] || { sel: { p1: 0, p2: 4 }, arenaIdx: 0 };
  game.sel = setup.sel;
  game.arenaIdx = setup.arenaIdx;
  game.startMatch();
  game.setScreen('intro');
  game.screenT = 59;
  // Run one update so fighters leave 'intro', then stage the shot.
  game.update();
  applyShot(game, shotN);
  // Freeze the staged frame: keep drawing without advancing the fight.
  game.frozen = true;
  const origUpdate = game.update.bind(game);
  game.update = () => {
    game.frame++;
    game.t++;
    // Only particles drift; fighters stay posed for the screenshot.
    game.updateParticles();
  };
  void origUpdate;
} else if (selftest) {
  // Self-test drives the game live; nothing staged.
}

requestAnimationFrame(frame);
