// JALANAN NEON — ai.js
// AI opponent, 3 levels. Reads range, blocks, punishes whiffs, uses special
// at meter and super at full meter. Returns the same input shape as
// input.js readPlayer() so the fighter engine treats both players alike.
// Decisions are made every `reaction` frames; between decisions the AI
// follows its current plan (approach / retreat / block / attack).
import { AI_LEVELS } from './config.js';

// Fresh input object (all false) each frame.
function blankInput() {
  return { left: false, right: false, up: false, down: false, fwd: false, back: false, jab: false, heavy: false, kick: false, special: false, super: false, confirm: false };
}

export class AIController {
  constructor(levelIdx) {
    this.level = AI_LEVELS[Math.max(0, Math.min(AI_LEVELS.length - 1, levelIdx || 0))];
    this.thinkT = 0;      // frames until the next decision
    this.plan = 'approach'; // approach|retreat|block|attack|jump|idle
    this.planT = 0;       // frames left on the current plan
    this.planMove = null; // attack key chosen for an 'attack' plan
    this.fired = false;   // attack edge already emitted for this plan
  }

  // me / foe are Fighter instances; frame is the game frame counter.
  decide(me, foe, frame) {
    const out = blankInput();
    if (!me || !foe || me.hp <= 0 || foe.hp <= 0) return out;
    const L = this.level;
    const dist = Math.abs(me.x - foe.x);
    const myKick = me.def.moves.kick.range;
    const myJab = me.def.moves.jab.range;
    const foeAttacking = foe.state === 'attack' && foe.move;
    const foeStartup = foeAttacking && foe.moveT < foe.move.startup;
    const foeRecovering = foe.state === 'attack' && foe.move && foe.moveT >= foe.move.startup + foe.move.active;

    // --- Think: pick a new plan every `reaction` frames or when it expires.
    this.thinkT--;
    this.planT--;
    if (this.thinkT <= 0 || this.planT <= 0) {
      this.thinkT = L.reaction;
      this.fired = false;
      this.plan = 'approach';
      this.planMove = null;
      this.planT = L.reaction;

      // 1. Super first: full meter + in range = fire it (Sulit almost always).
      if (me.meter >= 100 && dist < me.def.moves.super.range + 30 && Math.random() < L.useSuper) {
        this.plan = 'attack'; this.planMove = 'super'; this.planT = 4; return this.emit(me, out, true);
      }
      // 2. Block an incoming attack (Sulit blocks most of the time).
      if (foeAttacking && foeStartup && dist < foe.move.range + 90 && Math.random() < L.block) {
        this.plan = 'block'; this.planT = foe.move.startup + foe.move.active + 6;
      }
      // 3. Punish a whiffed / recovering foe.
      else if ((foeRecovering || foe.state === 'hit' || foe.state === 'blockstun') && dist < myKick + 40 && Math.random() < L.punish) {
        this.plan = 'attack';
        this.planMove = dist < myJab + 10 ? 'jab' : (Math.random() < 0.5 ? 'kick' : 'heavy');
        this.planT = 4;
      }
      // 4. Special when meter allows and the foe is at mid range.
      else if (me.meter >= 50 && dist < me.def.moves.special.range + 20 && dist > 60 && Math.random() < L.useSpecial) {
        this.plan = 'attack'; this.planMove = 'special'; this.planT = 4;
      }
      // 5. Anti-air: foe jumping in close.
      else if (!foe.grounded && dist < 150 && Math.random() < L.punish) {
        this.plan = 'attack'; this.planMove = 'upper'; this.planT = 4;
      }
      // 6. In range: attack (aggression gates how often the AI presses).
      else if (dist <= myKick + 6 && Math.random() < L.aggression) {
        this.plan = 'attack';
        const r = Math.random();
        this.planMove = r < 0.35 ? 'jab' : r < 0.6 ? 'kick' : r < 0.8 ? 'heavy' : 'low';
        this.planT = 4;
      }
      // 7. Out of range: close in, sometimes dash or jump in.
      else if (dist > myKick + 6) {
        const r = Math.random();
        if (r < L.dash) { this.plan = 'dash'; this.planT = 14; }
        else if (r < L.dash + L.jump) { this.plan = 'jump'; this.planT = 6; }
        else { this.plan = 'approach'; this.planT = L.reaction; }
      }
      // 8. Too close with nothing to do: back off a little (all levels).
      else if (dist < 70 && Math.random() < 0.4) {
        this.plan = 'retreat'; this.planT = L.reaction;
      }
    }

    return this.emit(me, out, false);
  }

  // Turn the current plan into this frame's input. `first` = this frame is
  // the plan's first frame (attack edges fire exactly once).
  emit(me, out, first) {
    switch (this.plan) {
      case 'approach':
        out.fwd = true;
        break;
      case 'retreat':
        out.back = true;
        break;
      case 'block':
        out.back = true;
        break;
      case 'dash':
        // Double-tap forward: hold fwd; the fighter's tap detector fires on
        // the rising edge, so re-tap by releasing for a frame mid-plan.
        out.fwd = this.planT % 8 < 5;
        break;
      case 'jump':
        if (!this.fired) { out.up = true; this.fired = true; }
        out.fwd = true;
        break;
      case 'attack': {
        if (!this.fired) {
          this.fired = true;
          const m = this.planMove;
          if (m === 'jab') out.jab = true;
          else if (m === 'heavy') out.heavy = true;
          else if (m === 'kick') out.kick = true;
          else if (m === 'low') { out.down = true; out.kick = true; }
          else if (m === 'upper') out.heavy = true;
          else if (m === 'special') out.special = true;
          else if (m === 'super') out.super = true;
        }
        break;
      }
      default:
        break;
    }
    // Keep left/right in sync with fwd/back for any code reading raw dirs.
    out.left = out.back && me.facing === 1 ? true : out.fwd && me.facing === -1 ? true : false;
    out.right = out.fwd && me.facing === 1 ? true : out.back && me.facing === -1 ? true : false;
    // `first` only matters for the super fast-path above; attack edges are
    // guarded by this.fired either way.
    void first;
    return out;
  }
}

// ---------- Training-mode dummy ----------
// The dummy never attacks. Its behaviour is picked on the training screen
// with keys 1-4: 0 idle, 1 walk (paces back and forth), 2 block (holds
// block), 3 jump (hops on a timer). `st` is the game's per-training state
// {walkDir, walkT, jumpT}; frame is the game frame counter.
export const DUMMY_MODES = ['DIAM', 'JALAN', 'BLOK', 'LOMPAT'];

export function dummyInput(mode, me, foe, frame, st) {
  const out = blankInput();
  if (!me || !foe || me.hp <= 0) return out;
  if (mode === 1) {
    // Walk: pace toward/away from the foe, switching every ~90 frames.
    if (frame - st.walkT > 90) { st.walkT = frame; st.walkDir *= -1; }
    if (st.walkDir === 1) out.fwd = true; else out.back = true;
  } else if (mode === 2) {
    out.back = true; // hold away = block stance
  } else if (mode === 3) {
    // Jump every ~100 frames (only the rising edge is emitted).
    if (me.grounded && frame - st.jumpT > 100) { st.jumpT = frame; out.up = true; }
  }
  // mode 0 (idle): all false — the dummy just stands there.
  out.left = out.back && me.facing === 1 ? true : out.fwd && me.facing === -1 ? true : false;
  out.right = out.fwd && me.facing === 1 ? true : out.back && me.facing === -1 ? true : false;
  return out;
}
