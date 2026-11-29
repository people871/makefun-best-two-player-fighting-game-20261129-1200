// JALANAN NEON — input.js
// Keyboard state with edge detection. Two players share one keyboard.
// P1: A/D move, W jump, S crouch, J jab, K heavy, U kick, I special, O super.
// P2: Arrows + Numpad 1/2/3/4/5. Block = hold away from the opponent.
import { CONTROLS } from './config.js';

const held = new Set();
const pressed = new Set(); // edge-triggered, consumed once per frame
let anyKey = false;

export function installInput() {
  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    held.add(e.code);
    anyKey = true;
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => { held.clear(); pressed.clear(); });
}

export function isHeld(code) { return held.has(code); }
export function wasPressed(code) { return pressed.has(code); }
export function consumePressed(code) { return pressed.delete(code); }
export function endFrameInput() { pressed.clear(); }
export function anyKeyPressed() { const v = anyKey; anyKey = false; return v; }

// Read a player's directional + attack intent for this frame. `facing` is +1
// when the fighter looks right, -1 when it looks left.
export function readPlayer(map, facing) {
  const fwd = facing === 1 ? map.right : map.left;
  const back = facing === 1 ? map.left : map.right;
  return {
    left: isHeld(map.left),
    right: isHeld(map.right),
    up: wasPressed(map.up),
    down: isHeld(map.down),
    fwd: isHeld(fwd),
    back: isHeld(back),
    jab: wasPressed(map.jab),
    heavy: wasPressed(map.heavy),
    kick: wasPressed(map.kick),
    special: wasPressed(map.special),
    super: wasPressed(map.super),
    confirm: wasPressed(map.confirm),
  };
}

export const P1_MAP = CONTROLS.p1;
export const P2_MAP = CONTROLS.p2;
