// JALANAN NEON — game.js
// Match state machine: title → select → VS → intro → fight → round end →
// match end. Rounds, timer, KO slow-mo, particles, screen shake, hitstop,
// combo tracking, comeback bonus ("Semangat Membara" +15% damage under 25% HP).
import { Fighter, BODY_W } from './fighter.js';
import { FIGHTERS, ROSTER_ORDER, ARENAS, ARENA_ORDER, AI_LEVELS, ROUND_TIME, VIEW_W, VIEW_H, GROUND_Y } from './config.js';
import { AIController, dummyInput, DUMMY_MODES } from './ai.js';
import { readPlayer, P1_MAP, P2_MAP } from './input.js';
import { drawArena } from './arena.js';
import { drawFighter, drawHUD, drawTitle, drawSelect, drawVS, drawCenterText, drawTrainingPanel } from './render.js';
import { sfx, ensureAudio, music } from './audio.js';

export const SCREENS = ['title', 'select', 'vs', 'intro', 'fight', 'roundEnd', 'matchEnd'];

export class Game {
  constructor() {
    this.screen = 'title';
    this.t = 0;           // global frame counter
    this.screenT = 0;     // frames in current screen
    this.sel = { p1: 0, p2: 4 }; // roster indices (Udin vs Siti)
    this.selDone = { p1: false, p2: false };
    this.arena = ARENAS.jalanan;
    this.mode = '2p';       // '2p' = local versus, 'ai' = lawan komputer
    this.aiLevel = 0;       // index into AI_LEVELS (Pemula/Menengah/Sulit)
    this.ai = null;
    this.arenaIdx = 0;      // index into ARENA_ORDER; ARENA_ORDER.length = ACAK
    this.replayRound = false; // draw → replay the same round number
    this.p1 = null;
    this.p2 = null;
    this.round = 1;
    this.timer = ROUND_TIME;
    this.timerAcc = 0;
    this.announce = '';   // center banner text
    this.announceSub = '';
    this.announceT = 0;
    this.hitstop = 0;     // frozen frames on a landed hit
    this.shake = 0;       // screen shake magnitude
    this.slowmo = 0;      // slow-mo frames remaining
    this.excitement = 0;  // crowd energy 0..1, decays
    this.particles = [];
    this.dmgNumbers = [];
    this.combo = { attacker: null, count: 0, lastFrame: -999 };
    this.winner = null;
    this.frame = 0;
    this.debugLog = [];
    // Training mode (session 3): P2 is a dummy, never attacks; the panel
    // shows frame data + damage. Entered with T from title/select.
    this.training = false;
    this.dummyMode = 0; // index into DUMMY_MODES (0 Diam, 1 Jalan, 2 Blok, 3 Lompat)
    this.dummySt = { walkDir: 1, walkT: 0, jumpT: 0 };
    this.trainingStats = { totalDamage: 0, hits: 0, lastMove: null, lastHit: null };
    // Loaded sprite set from sprites.js (null = procedural vector fallback).
    this.sprites = null;
  }

  startMatch() {
    // Arena: chosen on the select screen (R cycles), or random when ACAK.
    const arenaId = this.arenaIdx >= ARENA_ORDER.length
      ? ARENA_ORDER[Math.floor(Math.random() * ARENA_ORDER.length)]
      : ARENA_ORDER[this.arenaIdx];
    this.arena = ARENAS[arenaId];
    if (this.mode === 'ai') {
      // AI picks a random fighter (never the same as P1).
      let pick = Math.floor(Math.random() * ROSTER_ORDER.length);
      if (pick === this.sel.p1) pick = (pick + 1) % ROSTER_ORDER.length;
      this.sel.p2 = pick;
      this.ai = new AIController(this.aiLevel);
    } else {
      this.ai = null;
    }
    if (this.training) {
      // Training: P2 is a dummy (never attacks), timer frozen, no rounds.
      this.ai = null;
      this.dummyMode = 0;
      this.dummySt = { walkDir: 1, walkT: 0, jumpT: 0 };
      this.trainingStats = { totalDamage: 0, hits: 0, lastMove: null, lastHit: null };
    }
    const d1 = FIGHTERS[ROSTER_ORDER[this.sel.p1]];
    const d2 = FIGHTERS[ROSTER_ORDER[this.sel.p2]];
    this.p1 = new Fighter(d1, 1, 380);
    this.p2 = new Fighter(d2, 2, VIEW_W - 380);
    this.round = 1;
    this.winner = null;
    this.replayRound = false;
    this.combo = { attacker: null, count: 0, lastFrame: -999 };
    this.particles = [];
    this.dmgNumbers = [];
    this.setScreen('vs');
  }

  // Training mode: same match setup, but P2 is a dummy and the fight never
  // ends (no timer, no rounds — a KO just resets both fighters).
  startTraining() {
    this.training = true;
    this.startMatch();
  }

  endTraining() {
    this.training = false;
    music.stop();
  }

  // A KO in training just resets both fighters and keeps the session going.
  resetTrainingFight(msg) {
    this.p1.resetRound(380);
    this.p2.resetRound(VIEW_W - 380);
    this.p1.state = 'idle'; this.p2.state = 'idle';
    this.p1.stateT = 0; this.p2.stateT = 0;
    this.timer = ROUND_TIME;
    this.timerAcc = 0;
    this.combo = { attacker: null, count: 0, lastFrame: -999 };
    this.particles = [];
    this.dmgNumbers = [];
    this.announce = msg || 'DUMMY RESET';
    this.announceSub = 'Latihan lanjut — tekan 1/2/3/4 ganti dummy';
    this.announceT = 0;
    this.setScreen('fight');
  }

  startRound() {
    this.p1.resetRound(380);
    this.p2.resetRound(VIEW_W - 380);
    this.timer = ROUND_TIME;
    this.timerAcc = 0;
    this.combo = { attacker: null, count: 0, lastFrame: -999 };
    this.setScreen('intro');
    this.announce = 'RONDE ' + this.round;
    this.announceSub = 'BERTARUNG!';
    this.announceT = 0;
  }

  setScreen(s) {
    this.screen = s; this.screenT = 0;
    // Music: start when a match begins (VS), stop when leaving the fight.
    if (s === 'vs') music.start();
    else if (s === 'title' || s === 'select' || s === 'matchEnd') music.stop();
  }

  log(msg) { this.debugLog.push(this.frame + ': ' + msg); if (this.debugLog.length > 200) this.debugLog.shift(); }

  update() {
    this.frame++;
    this.t++;
    this.screenT++;
    if (this.excitement > 0) this.excitement = Math.max(0, this.excitement - 0.002);
    if (this.shake > 0) this.shake *= 0.85;
    if (this.slowmo > 0) this.slowmo--;

    // Hitstop freezes fighters but particles still drift.
    if (this.hitstop > 0) { this.hitstop--; this.updateParticles(); return; }

    switch (this.screen) {
      case 'title': break; // input handled in main.js via handleTitleInput
      case 'select': break;
      case 'vs':
        if (this.screenT > 120) this.startRound();
        break;
      case 'intro':
        this.p1.update({ left: false, right: false, up: false, down: false, fwd: false, back: false, jab: false, heavy: false, kick: false, special: false, super: false, confirm: false }, this.p2, []);
        this.p2.update({ left: false, right: false, up: false, down: false, fwd: false, back: false, jab: false, heavy: false, kick: false, special: false, super: false, confirm: false }, this.p1, []);
        if (this.screenT > 60) {
          this.setScreen('fight');
          this.announce = 'BERTARUNG!';
          this.announceSub = '';
          this.announceT = 0;
          sfx.round();
        }
        break;
      case 'fight': this.updateFight(); break;
      case 'roundEnd':
        this.updateParticles();
        this.p1.update({ left: false, right: false, up: false, down: false, fwd: false, back: false, jab: false, heavy: false, kick: false, special: false, super: false, confirm: false }, this.p2, []);
        this.p2.update({ left: false, right: false, up: false, down: false, fwd: false, back: false, jab: false, heavy: false, kick: false, special: false, super: false, confirm: false }, this.p1, []);
        if (this.screenT > 150) {
          if (this.winner) this.setScreen('matchEnd');
          else if (this.replayRound) { this.replayRound = false; this.startRound(); }
          else { this.round++; this.startRound(); }
        }
        break;
      case 'matchEnd': break;
    }
    this.updateParticles();
    this.updateDmgNumbers();
    if (this.announceT < 90) this.announceT++;
  }

  updateFight() {
    // Face each other.
    const dir = this.p1.x <= this.p2.x ? 1 : -1;
    this.p1.facing = dir;
    this.p2.facing = -dir;

    const in1 = readPlayer(P1_MAP, this.p1.facing);
    const in2 = this.training
      ? dummyInput(this.dummyMode, this.p2, this.p1, this.frame, this.dummySt)
      : this.mode === 'ai' && this.ai ? this.ai.decide(this.p2, this.p1, this.frame) : readPlayer(P2_MAP, this.p2.facing);
    const ev1 = [], ev2 = [];
    this.p1.update(in1, this.p2, ev1);
    this.p2.update(in2, this.p1, ev2);
    // Training frame data: record P1's move the frame it starts.
    if (this.training && this.p1.move && this.p1.moveT === 1) {
      const m = this.p1.move;
      const pulses = m.pulses ? (m.pulses - 1) * m.pulseEvery : 0;
      this.trainingStats.lastMove = {
        key: this.p1.moveKey, label: m.label,
        startup: m.startup, active: m.active, recovery: m.recovery,
        total: m.startup + m.active + m.recovery + pulses,
        dmg: m.dmg, cost: m.cost || 0,
      };
    }
    for (const e of [...ev1, ...ev2]) {
      if (e === 'jump') sfx.jump();
      if (e === 'dash') sfx.dash();
      if (e === 'special') sfx.special();
      if (e === 'super') { sfx.super(); this.excitement = 1; this.shake = 6; }
    }

    // Timer (slowed during slow-mo; frozen in training — no timeouts).
    if (this.slowmo === 0 && !this.training) {
      this.timerAcc++;
      if (this.timerAcc >= 60) { this.timerAcc = 0; this.timer = Math.max(0, this.timer - 1); }
    }

    // Resolve attacks.
    this.resolveHit(this.p1, this.p2);
    this.resolveHit(this.p2, this.p1);

    // Push fighters apart when their bodies overlap.
    const overlap = BODY_W - Math.abs(this.p1.x - this.p2.x);
    if (overlap > 0 && this.p1.grounded && this.p2.grounded) {
      const push = overlap / 2;
      const s = this.p1.x < this.p2.x ? -1 : 1;
      this.p1.x += s * push;
      this.p2.x -= s * push;
    }

    // Combo expiry.
    if (this.combo.attacker && this.frame - this.combo.lastFrame > 45) {
      this.combo = { attacker: null, count: 0, lastFrame: -999 };
    }
    this.p1.endComboIfRecovered(this.frame);
    this.p2.endComboIfRecovered(this.frame);

    // Round end: KO or timeout. In training a KO just resets the fight.
    if (this.p1.hp <= 0 || this.p2.hp <= 0) {
      if (this.training) this.resetTrainingFight(this.p2.hp <= 0 ? 'DUMMY KO!' : 'KAMU KO!');
      else this.endRound(this.p1.hp <= 0 ? this.p2 : this.p1);
    } else if (this.timer <= 0) {
      if (this.p1.hp === this.p2.hp) { // draw → replay the same round.
        this.announce = 'SERI!';
        this.announceSub = 'Ronde diulang';
        this.announceT = 0;
        this.replayRound = true; // roundEnd replays without incrementing
        this.setScreen('roundEnd');
        this.winner = null;
      } else this.endRound(this.p1.hp > this.p2.hp ? this.p1 : this.p2);
    }
  }

  resolveHit(att, def) {
    const box = att.attackBox();
    if (!box || att.moveHitDone) return;
    const [bx0, by0, bx1, by1] = box;
    const [hx0, hy0, hx1, hy1] = def.hurtbox();
    if (bx1 < hx0 || bx0 > hx1 || by1 < hy0 || by0 > hy1) return;
    if (def.state === 'ko') return;
    att.moveHitDone = true;

    // Comeback: +15% damage under 25% HP ("Semangat Membara").
    let move = att.move;
    if (att.hp <= att.maxHp * 0.25) {
      move = { ...move, dmg: Math.round(move.dmg * 1.15) };
    }
    const res = def.takeHit(move, att, this.frame);
    const hx = def.facing === 1 ? hx0 : hx1;
    const hy = (hy0 + hy1) / 2;

    // Training damage readout: what the last hit actually dealt.
    if (this.training && att === this.p1) {
      this.trainingStats.lastHit = { dmg: res.damage, blocked: res.blocked, label: move.label };
      this.trainingStats.totalDamage += res.damage;
      if (!res.blocked) this.trainingStats.hits++;
    }

    if (res.blocked) {
      sfx.block();
      this.hitstop = 3;
      this.spawnSparks(hx, hy, '#9fb4c8', 6);
      this.dmgNumbers.push({ x: hx, y: hy - 40, text: 'BLOCK', blocked: true, life: 40 });
      this.log(`block ${att.def.name} -> ${def.def.name} chip ${res.damage}`);
    } else {
      sfx.hit(res.damage);
      this.hitstop = res.damage >= 9 ? 6 : 4;
      this.shake = Math.max(this.shake, res.damage >= 9 ? 7 : 4);
      this.excitement = Math.min(1, this.excitement + 0.25);
      this.spawnSparks(hx, hy, att.move.flash || '#ffd23f', res.damage >= 9 ? 16 : 10);
      this.dmgNumbers.push({ x: hx, y: hy - 40, text: String(res.damage), blocked: false, life: 40 });
      this.combo = { attacker: att, count: att.comboGiven, lastFrame: this.frame };
      if (res.launcher) this.spawnSparks(hx, hy - 60, '#7ef0e0', 8);
      this.log(`hit ${att.def.name} -> ${def.def.name} ${res.damage} (combo ${att.comboGiven})`);
      if (def.hp <= 0) { this.slowmo = 40; this.excitement = 1; sfx.ko(); }
    }
  }

  endRound(winner) {
    winner.roundsWon++;
    winner.state = 'win';
    winner.stateT = 0;
    const loser = winner === this.p1 ? this.p2 : this.p1;
    if (loser.hp <= 0) loser.state = 'ko';
    this.announce = loser.hp <= 0 ? 'K.O.!' : 'WAKTU HABIS!';
    this.announceSub = winner.def.name + ' MENANG RONDE ' + this.round;
    this.announceT = 0;
    this.slowmo = 50;
    this.shake = 8;
    this.excitement = 1;
    this.spawnSparks(loser.x, loser.y - 90, '#ffd23f', 26);
    this.setScreen('roundEnd');
    this.log(`round ${this.round} winner ${winner.def.name} (pips ${winner.roundsWon})`);
    if (winner.roundsWon >= 2) {
      this.winner = winner;
      this.announceSub = winner.def.name + ' MENANG PERTANDINGAN!';
    }
  }

  spawnSparks(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.6;
      const sp = 2 + Math.random() * 6;
      this.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2, life: 18 + Math.random() * 14, color, size: 2 + Math.random() * 3 });
    }
  }

  updateParticles() {
    for (const p of this.particles) { p.x += p.vx; p.y += p.vy; p.vy += 0.3; p.life--; }
    this.particles = this.particles.filter((p) => p.life > 0 && p.y < VIEW_H);
  }

  updateDmgNumbers() {
    for (const d of this.dmgNumbers) { d.y -= 1; d.life--; }
    this.dmgNumbers = this.dmgNumbers.filter((d) => d.life > 0);
  }

  draw(ctx) {
    ctx.save();
    if (this.shake > 0.5) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    const inFight = this.screen === 'intro' || this.screen === 'fight' || this.screen === 'roundEnd' || this.screen === 'matchEnd';
    if (this.screen === 'title') { drawTitle(ctx, this); ctx.restore(); return; }
    if (this.screen === 'select') { drawSelect(ctx, this); ctx.restore(); return; }
    if (this.screen === 'vs') { drawVS(ctx, this); ctx.restore(); return; }

    // Fight screens: arena + fighters + HUD.
    const zoom = this.slowmo > 0 && this.screen === 'roundEnd' ? 1.06 : 1;
    if (zoom !== 1) {
      ctx.translate(VIEW_W / 2, VIEW_H / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-VIEW_W / 2, -VIEW_H / 2);
    }
    drawArena(ctx, this.arena, this.t, this.excitement, this.sprites ? this.sprites.bgNeon : null);
    // Draw the fighter further back first (lower y = further).
    const order = this.p1.y <= this.p2.y ? [this.p1, this.p2] : [this.p2, this.p1];
    for (const f of order) drawFighter(ctx, f, this.t, this.sprites);
    // Foreground floor lip: hides the cut bottom edge of the generated
    // stance sprites whose feet are cropped (asep/agus/siti/laila/andriana
    // are sunk below the ground line); harmless when sprites are off.
    if (this.sprites) {
      ctx.fillStyle = 'rgba(5,3,12,0.45)';
      ctx.fillRect(0, GROUND_Y + 4, VIEW_W, VIEW_H - GROUND_Y - 4);
    }
    // Particles.
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / 25);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    if (inFight) drawHUD(ctx, this);
    if (this.training && inFight) drawTrainingPanel(ctx, this);
    if (this.screen === 'intro' && this.announceT < 90) {
      drawCenterText(ctx, 'RONDE ' + this.round, this.screenT > 30 ? 'BERTARUNG!' : '', '#ffd23f', 0.9);
    }
    if (this.screen === 'fight' && this.announceT < 50 && this.announce) {
      drawCenterText(ctx, this.announce, '', '#ffd23f', 0.8);
    }
    if (this.screen === 'roundEnd') {
      drawCenterText(ctx, this.announce, this.announceSub, this.announce === 'K.O.!' ? '#ff3355' : '#ffd23f', 1);
    }
    if (this.screen === 'matchEnd' && this.winner) {
      drawCenterText(ctx, this.winner.def.name + ' MENANG!', 'ENTER: rematch   ESC: pilih petarung', '#ffd23f', 0.9);
    }
    ctx.restore();
  }
}
