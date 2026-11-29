// JALANAN NEON — shots.js
// Screenshot staging + headless self-test hooks. Shots stage the BUSIEST
// moment by scripting fighter states directly (no AI needed in session 1).
// ?shot=1 fight clash (super flash + particles + combo) | ?shot=2 select
// ?shot=3 KO moment | ?shot=4 meter-full footsie. ?selftest=1 exposes the
// game on window.__JALANAN for the Playwright self-test.
import { VIEW_W, GROUND_Y, ARENAS, ROSTER_ORDER, FIGHTERS } from './config.js';
import { music } from './audio.js';

export function applyShot(game, n) {
  const p1 = game.p1, p2 = game.p2;
  if (!p1 || !p2) return;
  if (n === 1) {
    // Mid-fight clash: P1 super mid-pulse, P2 in hitstun, sparks everywhere.
    // Fighters kept ~170 px apart so the 230 px sprites read as two bodies.
    game.setScreen('fight');
    p1.x = 560; p2.x = 730;
    p1.meter = 100; // pay for the super, then show the drained meter after
    p1.startMove('super');
    p1.moveT = 12; p1.pulseCount = 1;
    p2.state = 'hit'; p2.stateT = 4; p2.stunDur = 20; p2.flash = 0; p2.hp = 34; p1.hp = 71;
    p1.meter = 12; p2.meter = 100;
    game.timer = 57;
    game.combo = { attacker: p1, count: 5, lastFrame: game.frame };
    game.spawnSparks(720, GROUND_Y - 120, '#ff7b00', 22);
    game.spawnSparks(730, GROUND_Y - 90, '#ffd23f', 14);
    game.excitement = 0.9;
    game.dmgNumbers.push({ x: 730, y: GROUND_Y - 200, text: '6', blocked: false, life: 40 });
  } else if (n === 2) {
    game.setScreen('select');
  } else if (n === 3) {
    // KO moment: P2 down, big K.O., crowd cheering, burst particles.
    game.setScreen('roundEnd');
    p1.x = 560; p2.x = 760;
    p2.state = 'ko'; p2.hp = 0; p1.hp = 58;
    p1.state = 'win';
    p1.meter = 64; p2.meter = 22;
    game.timer = 41;
    game.announce = 'K.O.!';
    game.announceSub = 'UDIN MENANG RONDE 1';
    game.announceT = 10;
    game.excitement = 1;
    game.spawnSparks(760, GROUND_Y - 100, '#ffd23f', 30);
    game.spawnSparks(760, GROUND_Y - 140, '#ff2e88', 16);
    game.slowmo = 0;
  } else if (n === 4) {
    // Footsie with both meters full, low sweep vs guard.
    game.setScreen('fight');
    p1.x = 520; p2.x = 760;
    p1.state = 'crouch'; p1.crouching = true;
    p2.state = 'idle'; p2.blocking = true;
    p1.meter = 100; p2.meter = 100;
    p1.hp = 88; p2.hp = 93;
    game.timer = 83;
    game.excitement = 0.35;
  }
}

// Headless self-test: drive the real game through its public state.
// Returns an array of {name, pass, detail} — run from capture.mjs.
export function installSelfTest(game) {
  window.__JALANAN = {
    game,
    state: () => ({
      screen: game.screen,
      mode: game.mode,
      aiLevel: game.aiLevel,
      arena: game.arena ? game.arena.id : null,
      sel: { ...game.sel },
      pips: game.p1 ? [game.p1.roundsWon, game.p2.roundsWon] : null,
      p1: game.p1 ? { x: Math.round(game.p1.x), hp: game.p1.hp, state: game.p1.state, meter: Math.round(game.p1.meter) } : null,
      p2: game.p2 ? { x: Math.round(game.p2.x), hp: game.p2.hp, state: game.p2.state, meter: Math.round(game.p2.meter) } : null,
      timer: Math.ceil(game.timer),
      round: game.round,
      announce: game.announce,
      sprites: game.sprites ? Object.keys(game.sprites.fighters).length : 0,
      training: game.training,
      dummyMode: game.dummyMode,
      lastMove: game.trainingStats.lastMove,
      lastHit: game.trainingStats.lastHit,
      trainingDamage: game.trainingStats.totalDamage,
      trainingHits: game.trainingStats.hits,
      musicPlaying: music.isPlaying(),
      musicSteps: music.steps(),
    }),
    // Jump straight into a fight (bypass title/select/VS/intro).
    debugFight() {
      game.mode = '2p';
      game.sel = { p1: 0, p2: 4 };
      game.startMatch();
      game.setScreen('intro');
      game.screenT = 59; // next update() moves to fight
    },
    // Jump straight into an AI fight at the given level (0/1/2).
    debugFightAI(levelIdx) {
      game.mode = 'ai';
      game.aiLevel = levelIdx;
      game.sel = { p1: 0, p2: 4 };
      game.startMatch();
      game.setScreen('intro');
      game.screenT = 59;
    },
    // Jump straight into training mode (dummy opponent, frame data panel).
    debugTraining() {
      game.mode = '2p';
      game.sel = { p1: 0, p2: 4 };
      game.startTraining();
      game.setScreen('intro');
      game.screenT = 59; // next update() moves to fight
    },
    debugSetHp(side, hp) { (side === 1 ? game.p1 : game.p2).hp = hp; },
    debugSetTimer(v) { game.timer = v; },
    debugArena(id) { if (ARENAS[id]) game.arena = ARENAS[id]; },
    debugFighters() {
      // Every roster fighter: has a full move set + portrait + quote?
      return ROSTER_ORDER.map((id) => {
        const d = FIGHTERS[id];
        return { id, moves: d.moves ? Object.keys(d.moves).length : 0, quote: !!d.quote, hp: d.hp || 0 };
      });
    },
  };
}

export function shotList() {
  return [
    { id: 1, file: '1-clash.jpg', desc: 'Busiest moment: Asep super mid-pulse vs Bela, Pasar Malam, combo 5, meters live' },
    { id: 2, file: '2-select.jpg', desc: 'Character select: all 8 fighters playable, portraits + stat bars + arena picker' },
    { id: 3, file: '3-ko.jpg', desc: 'KO moment: K.O. banner, winner pose, loser down, crowd cheering' },
    { id: 4, file: '4-footsie.jpg', desc: 'Footsie on the Rooftop: Joko vs Laila, both meters full, timer live' },
  ];
}

export { VIEW_W };
