// JALANAN NEON — fighter.js
// Fighter state machine: physics, attacks, hitstun/blockstun, meter, combos.
// Everything here is original code for original characters.
import { GROUND_Y, GRAVITY, STAGE_LEFT, STAGE_RIGHT } from './config.js';

export const BODY_W = 56;   // hurtbox half-width is BODY_W/2
export const BODY_H = 178;  // standing height
export const CROUCH_H = 118;

// Attack phases are frame counts at 60 fps.
export class Fighter {
  constructor(def, side, x) {
    this.def = def;
    this.side = side; // 1 = left player, 2 = right player
    this.x = x;
    this.y = GROUND_Y;
    this.vx = 0;
    this.vy = 0;
    this.facing = side === 1 ? 1 : -1;
    this.hp = def.hp;
    this.maxHp = def.hp;
    this.meter = 0; // Semangat 0..100
    this.state = 'intro'; // intro|idle|walk|dash|jump|crouch|attack|hit|blockstun|ko|win|taunt
    this.stateT = 0;      // frames in current state
    this.move = null;     // active move def
    this.moveT = 0;       // frames into the active move
    this.moveHitDone = false;
    this.pulseCount = 0;
    this.roundsWon = 0;
    this.airborne = false;
    this.landT = 99;     // frames since last landing (99 = settled, no squash)
    this.blocking = false;
    this.crouching = false;
    this.comboGiven = 0;  // hits landed in the current combo (as attacker)
    this.comboTaken = 0;  // hits taken in the current combo (as defender)
    this.lastHitAt = -999;
    this.flash = 0;       // white hit flash frames
    this.koLaunched = false;
    this.landingLag = 0;  // frames of landing recovery after a jump kick
    this.airKick = false; // true while airborne after a jump kick started
    this.tick = 0;        // fighter-local frame counter (dash tap timing)
    this.prevFwd = false;
    this.prevBack = false;
    this.lastTapDir = 0;  // +1 fwd, -1 back
    this.lastTapFrame = -999;
    this.dashT = 0;
  }

  get grounded() { return this.y >= GROUND_Y; }
  get height() { return this.crouching ? CROUCH_H : BODY_H; }
  // Hurtbox: [x0, y0, x1, y1]
  hurtbox() {
    const h = this.height;
    return [this.x - BODY_W / 2, this.y - h, this.x + BODY_W / 2, this.y];
  }
  // Attack box while a move is in its active frames (or pulse window).
  attackBox() {
    if (this.state !== 'attack' || !this.move) return null;
    const m = this.move;
    const t = this.moveT;
    const inActive = t >= m.startup && t < m.startup + m.active;
    const inPulse = m.pulses && t >= m.startup && t < m.startup + m.pulses * m.pulseEvery;
    if (!inActive && !inPulse) return null;
    const reach = m.range;
    const x0 = this.facing === 1 ? this.x + 10 : this.x - 10 - reach;
    const top = this.y - (m.height === 'low' ? 60 : 150);
    const bot = this.y - (m.height === 'low' ? 8 : 40);
    return [x0, top, x0 + reach, bot, m.height];
  }

  resetRound(x) {
    this.x = x; this.y = GROUND_Y; this.vx = 0; this.vy = 0;
    this.hp = this.maxHp; this.meter = 0;
    this.state = 'intro'; this.stateT = 0;
    this.move = null; this.moveT = 0; this.moveHitDone = false; this.pulseCount = 0;
    this.airborne = false; this.blocking = false; this.crouching = false;
    this.comboGiven = 0; this.comboTaken = 0; this.flash = 0; this.koLaunched = false;
    this.landingLag = 0; this.airKick = false;
    this.prevFwd = false; this.prevBack = false;
    this.lastTapDir = 0; this.lastTapFrame = -999; this.dashT = 0;
  }

  startMove(key) {
    const m = this.def.moves[key];
    if (!m) return false;
    if (m.cost && this.meter < m.cost) return false;
    if (m.cost) this.meter -= m.cost;
    this.move = m;
    this.moveKey = key;
    this.moveT = 0;
    this.moveHitDone = false;
    this.pulseCount = 0;
    this.state = 'attack';
    this.stateT = 0;
    if (m.lunge) this.vx = this.facing * m.lunge;
    return true;
  }

  // Returns an event string for the game loop ('jump', 'dash', 'attack', ...).
  update(inp, foe, events) {
    this.tick++;
    this.stateT++;
    if (this.flash > 0) this.flash--;
    // Landing recovery after a jump kick: stuck briefly, cannot act.
    if (this.landingLag > 0) { this.landingLag--; this.applyPhysics(); return null; }
    const canAct = this.state === 'idle' || this.state === 'walk' || this.state === 'crouch' || this.state === 'dash';
    this.blocking = false;
    this.crouching = false;

    if (this.state === 'ko' || this.state === 'win') { this.applyPhysics(); return null; }
    if (this.state === 'intro') { if (this.stateT > 50) { this.state = 'idle'; this.stateT = 0; } this.applyPhysics(); return null; }

    if (this.state === 'hit' || this.state === 'blockstun') {
      const dur = this.state === 'hit' ? this.stunDur : this.blockDur;
      if (this.stateT >= dur) { this.state = 'idle'; this.stateT = 0; }
      this.applyPhysics();
      return null;
    }

    if (this.state === 'attack') {
      this.moveT++;
      const m = this.move;
      // Multi-hit pulses re-arm the hit flag on each pulse tick.
      if (m.pulses) {
        const pulseIdx = Math.floor((this.moveT - m.startup) / m.pulseEvery);
        if (this.moveT >= m.startup && pulseIdx !== this.pulseCount) {
          this.pulseCount = pulseIdx;
          this.moveHitDone = false;
        }
      }
      const total = m.startup + m.active + m.recovery + (m.pulses ? (m.pulses - 1) * m.pulseEvery : 0);
      if (this.moveT >= total) {
        this.state = this.grounded ? 'idle' : 'jump';
        this.stateT = 0;
        this.move = null;
        this.vx = 0;
      }
      this.applyPhysics();
      return null;
    }

    // --- Neutral: movement + new actions ---
    // Dash countdown: while dashing, movement input is ignored (vx stays).
    if (this.state === 'dash') {
      this.dashT++;
      if (this.dashT >= 12) { this.state = 'idle'; this.stateT = 0; this.vx = 0; }
    }
    if (this.grounded) {
      // Double-tap forward/back = dash. Rising-edge tap detection.
      const tapFwd = inp.fwd && !this.prevFwd;
      const tapBack = inp.back && !this.prevBack;
      this.prevFwd = inp.fwd;
      this.prevBack = inp.back;
      if (this.state !== 'dash' && (tapFwd || tapBack)) {
        const dir = tapFwd ? 1 : -1;
        if (this.lastTapDir === dir && this.tick - this.lastTapFrame <= 18) {
          this.state = 'dash';
          this.stateT = 0;
          this.dashT = 0;
          this.vx = this.facing * dir * this.def.dash;
          events.push('dash');
          this.lastTapDir = 0;
          this.lastTapFrame = -999;
        } else {
          this.lastTapDir = dir;
          this.lastTapFrame = this.tick;
        }
      }
      if (this.state !== 'dash') {
        if (inp.down) {
          this.crouching = true;
          this.state = 'crouch';
          this.vx = 0;
        } else if (inp.fwd && inp.back) {
          this.state = 'idle'; this.vx = 0;
        } else if (inp.fwd) {
          this.state = 'walk';
          this.vx = this.facing * this.def.walk;
        } else if (inp.back) {
          this.state = 'idle'; // hold back = block stance, no backward walk while close
          this.vx = -this.facing * this.def.walk * 0.7;
          this.blocking = true;
        } else {
          this.state = 'idle';
          this.vx = 0;
        }
      }
      if (inp.down && inp.back) this.blocking = true; // crouch block
      if (inp.up && this.state !== 'dash') {
        this.vy = this.def.jumpV;
        this.airborne = true;
        this.state = 'jump';
        this.stateT = 0;
        events.push('jump');
      }
    } else {
      this.state = 'jump';
      if (inp.jab || inp.kick) {
        // Air attack: jump kick.
        if (this.startMove('jumpkick')) { this.airKick = true; events.push('attack'); }
      }
    }

    // Ground attacks (priority: super > special > kick > heavy > jab).
    // Crouching changes the buttons: S+K / S+J = low sweep, S+heavy = straight.
    // A jump started this same frame cancels ground attacks.
    if (this.grounded && canAct && this.state !== 'jump') {
      if (inp.super && this.startMove('super')) events.push('super');
      else if (inp.special && this.startMove('special')) events.push('special');
      else if (inp.down && inp.kick && this.startMove('low')) events.push('attack');
      else if (inp.down && inp.jab && this.startMove('low')) events.push('attack');
      else if (inp.down && inp.heavy && this.startMove('straight')) events.push('attack');
      else if (inp.kick && this.startMove('kick')) events.push('attack');
      else if (inp.heavy && this.startMove('upper')) events.push('attack');
      else if (inp.jab && this.startMove('jab')) events.push('attack');
    }

    this.applyPhysics();
    return null;
  }

  applyPhysics() {
    const wasAir = !this.grounded;
    if (!this.grounded || this.vy < 0) this.vy += GRAVITY;
    this.x += this.vx;
    this.y += this.vy;
    if (this.y >= GROUND_Y) {
      // Fresh landing: render.js squashes the sprite for a few frames.
      if (wasAir) this.landT = 0;
      if (!this.grounded && this.vy > 6) this.landedHard = true;
      // Landing from a jump kick: recovery frames, cannot act immediately.
      if (!this.grounded && this.airKick) {
        this.landingLag = 10;
        this.state = 'idle'; this.stateT = 0;
        this.move = null; this.moveKey = null; this.airKick = false; this.vx = 0;
      }
      this.y = GROUND_Y; this.vy = 0; this.airborne = false;
      if (this.state === 'jump') { this.state = 'idle'; this.stateT = 0; }
    }
    if (this.x < STAGE_LEFT) this.x = STAGE_LEFT;
    if (this.x > STAGE_RIGHT) this.x = STAGE_RIGHT;
    // Landing-squash clock: counts up after a landing (99 = settled).
    if (this.grounded) { if (this.landT < 99) this.landT++; } else this.landT = 99;
    // Friction on the ground when not walking/attacking.
    if (this.grounded && (this.state === 'idle' || this.state === 'crouch')) this.vx *= 0.6;
  }

  // Called by game.js when this fighter's attack box touches the foe.
  // Returns {blocked, damage, launcher} for effects.
  takeHit(move, attacker, frame) {
    const isLow = move.height === 'low';
    const isHigh = move.height === 'high';
    const wantsBlock = this.blocking && this.grounded &&
      (this.state === 'idle' || this.state === 'walk' || this.state === 'crouch' || this.state === 'blockstun');
    // Standing block stops mid + high; crouch block stops low + mid; overhead
    // (high) beats crouch block; low beats standing block.
    const reallyBlocked = wantsBlock &&
      ((isLow && this.crouching) || (isHigh && !this.crouching) || (move.height === 'mid'));

    // Armor (Asep's heavy moves): damage still applies, but the attack is
    // not interrupted — no hitstun, no launcher, the move keeps going.
    const armored = this.state === 'attack' && this.move && this.move.armor && this.moveT < this.move.startup;
    if (armored) {
      const combo = attacker.comboGiven + 1;
      const scale = Math.max(0.5, 1 - 0.08 * (combo - 1));
      const dmg = Math.max(1, Math.round(move.dmg * scale));
      this.hp = Math.max(0, this.hp - dmg);
      attacker.comboGiven = combo;
      attacker.lastHitFrame = frame;
      this.flash = 4;
      this.meter = Math.min(100, this.meter + dmg * 0.4);
      attacker.meter = Math.min(100, attacker.meter + dmg * 0.6);
      if (this.hp <= 0) { this.state = 'ko'; this.koLaunched = true; this.vy = -8; this.vx = attacker.facing * 6; }
      return { blocked: false, damage: dmg, launcher: false };
    }

    if (reallyBlocked) {
      this.hp = Math.max(1, this.hp - move.chip); // chip never KOs
      this.state = 'blockstun';
      this.stateT = 0;
      this.blockDur = move.blockstun;
      this.move = null;
      this.meter = Math.min(100, this.meter + 2);
      attacker.meter = Math.min(100, attacker.meter + move.dmg * 0.3);
      attacker.comboGiven = 0;
      this.comboTaken = 0;
      return { blocked: true, damage: move.chip, launcher: false };
    }

    // Hit lands. Combo scaling: each successive hit in one combo deals less.
    const combo = attacker.comboGiven + 1;
    const scale = Math.max(0.5, 1 - 0.08 * (combo - 1));
    const dmg = Math.max(1, Math.round(move.dmg * scale));
    this.hp = Math.max(0, this.hp - dmg);
    attacker.comboGiven = combo;
    attacker.lastHitFrame = frame;
    this.comboTaken = combo;
    this.state = 'hit';
    this.stateT = 0;
    this.stunDur = move.hitstun;
    this.move = null;
    this.flash = 4;
    this.vx = attacker.facing * move.kb;
    if (move.launcher) { this.vy = -11; this.airborne = true; }
    this.meter = Math.min(100, this.meter + dmg * 0.4);
    attacker.meter = Math.min(100, attacker.meter + dmg * 0.6);
    if (this.hp <= 0) { this.state = 'ko'; this.koLaunched = true; this.vy = -8; this.vx = attacker.facing * 6; }
    return { blocked: false, damage: dmg, launcher: !!move.launcher };
  }

  // Combo counter resets when the defender recovers.
  endComboIfRecovered(frame) {
    if (this.state !== 'hit' && this.comboTaken > 0 && frame - (this.lastHitFrame || 0) > 40) {
      this.comboTaken = 0;
    }
  }
}
