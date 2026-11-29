// JALANAN NEON — render.js
// Vector fighters (drawn in code, original silhouettes), HUD, and screens
// (title / select / VS / KO / match end). No image assets anywhere.
import { VIEW_W, VIEW_H, GROUND_Y, ROSTER_ORDER, FIGHTERS, ARENAS, ARENA_ORDER, AI_LEVELS } from './config.js';
import { DUMMY_MODES } from './ai.js';

function limb(ctx, x1, y1, x2, y2, color, w) {
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

// Pose = joint offsets relative to the fighter's feet position (x, groundY).
// f = facing (+1 right, -1 left). Returns the drawn skeleton.
// `sprites` is the loaded sprite set (null = procedural vector fallback);
// `arena` supplies the night grade / glow / reflection for the sprite path.
export function drawFighter(ctx, f, t, sprites, arena) {
  const entry = sprites && sprites.fighters && sprites.fighters[f.def.id];
  // Grounding (both paths): the contact shadow, the arena rim glow and —
  // on wet arenas — the floor reflection are drawn BEFORE the body, so the
  // fighter stands ON them instead of floating above the ground line.
  drawGrounding(ctx, f, arena, entry);
  if (entry) drawSpriteFighter(ctx, f, t, entry, arena);
  else drawProceduralFighter(ctx, f, t);

  // Super/special flash ring (both paths).
  if (f.state === 'attack' && f.move && f.move.flash && f.moveT < f.move.startup + f.move.active) {
    ctx.save();
    ctx.globalAlpha = 0.65 * (1 - f.moveT / (f.move.startup + f.move.active));
    ctx.strokeStyle = f.move.flash; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(f.x, f.y - 90, 70 + f.moveT * 3, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}

// Drawn height of a fighter sprite; the width follows the sprite's own
// aspect ratio (the trimmed sprites are NOT square — drawing them into a
// 230x230 box would stretch them). Feet stay anchored at f.y.
const SPRITE_H = 230;
function spriteSize(entry) {
  return { w: SPRITE_H * entry.w / entry.h, h: SPRITE_H };
}

// Grounding: contact shadow + arena rim glow + wet-floor reflection.
// Drawn before the body so the fighter stands ON the scene, not pasted
// above it. The shadow shrinks and fades as the fighter jumps, and
// stretches long when KO'd flat on the ground.
function drawGrounding(ctx, f, arena, entry) {
  const glow = (arena && arena.glow) || '#ff2e88';
  const gy = GROUND_Y;
  // Wet-ground reflection (sprite path only, reflective arenas, not KO):
  // the pre-flipped copy, top edge exactly at the ground line, fading as
  // the fighter rises into the air.
  if (entry && arena && arena.reflect && f.state !== 'ko' && entry.refl) {
    const airH = Math.max(0, gy - f.y);
    const { w, h } = spriteSize(entry);
    ctx.save();
    ctx.globalAlpha = Math.max(0.25, 1 - airH / 200);
    ctx.drawImage(entry.refl, f.x - w / 2, gy + 2, w, h * 0.42);
    ctx.restore();
  }
  // Contact shadow: soft radial ellipse on the ground line.
  const airH = Math.max(0, gy - f.y);
  const shrink = Math.max(0.35, 1 - airH / 260);
  const ko = f.state === 'ko';
  const rx = ko ? 120 : 62 * shrink;
  const ry = ko ? 8 : 10 * shrink;
  const alpha = ko ? 0.35 : 0.42 * shrink;
  const sx = ko ? f.x - f.facing * 40 : f.x;
  ctx.save();
  ctx.translate(sx, gy + 6);
  ctx.scale(rx / ry, 1);
  const sh = ctx.createRadialGradient(0, 0, 0, 0, 0, ry);
  sh.addColorStop(0, `rgba(0,0,0,${alpha})`);
  sh.addColorStop(0.7, `rgba(0,0,0,${alpha * 0.45})`);
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh;
  ctx.beginPath(); ctx.arc(0, 0, ry, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // Neon rim glow behind the body, in the arena's light colour — the
  // sprite is lit by the same neon as the street it stands in.
  if (!ko) {
    ctx.save();
    const g = ctx.createRadialGradient(f.x, f.y - 110, 10, f.x, f.y - 110, 150);
    g.addColorStop(0, hexA(glow, 0.20));
    g.addColorStop(1, hexA(glow, 0));
    ctx.fillStyle = g;
    ctx.fillRect(f.x - 150, f.y - 260, 300, 300);
    ctx.restore();
  }
}

// '#rrggbb' -> 'rgba(r,g,b,a)'.
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// Generated stance sprite (one frame per fighter). The motion is sold by
// the pose, not by sliding a still photo: attacks wind up (coil back,
// squash), then lunge forward (lean in, stretch, afterimages, swoosh
// crescent), then ease back; landings squash; KO lies exactly flat.
function drawSpriteFighter(ctx, f, t, entry, arena) {
  const dir = f.facing;
  const st = f.state;
  const { w: W, h: H } = spriteSize(entry);
  const gy = f.y;

  // Night-graded image for this arena; hit flash (white) / hit tint (red)
  // override the grade for a few frames.
  const grade = arena && arena.grade === 'warm' ? 'warm' : 'cool';
  let img = entry[grade];
  if (f.flash > 0) img = entry.flash;
  else if (st === 'hit') img = entry.tint;

  if (st === 'ko') {
    // Lying flat: exactly 90°, body on the ground, head away from the foe.
    ctx.save();
    ctx.translate(f.x, f.y - W / 2);
    ctx.rotate(-dir * Math.PI / 2);
    ctx.drawImage(img, -W / 2, -H / 2, W, H);
    ctx.restore();
    return;
  }

  let rot = 0, bobY = 0, squash = 1, stretch = 1, shiftX = 0;
  let ghosts = 0, swoosh = false;

  // Landing squash: fighter.landT counts frames since landing (99 = settled).
  const land = f.landT ?? 99;
  if (f.grounded && land < 8) {
    const p = land / 8;
    squash = 0.84 + 0.16 * p;
    stretch = 1.06 - 0.06 * p;
  }

  if (st === 'idle') { bobY = Math.sin(t * 0.08 + f.side) * 3; rot = dir * 0.02; }
  else if (st === 'walk') { bobY = -Math.abs(Math.sin(t * 0.35)) * 3; }
  else if (st === 'crouch' || (f.moveKey === 'low' && st === 'attack')) { squash = 0.82; }
  else if (st === 'attack' && f.move) {
    const mv = f.move, mt = f.moveT || 0;
    if (mt < mv.startup) {
      // Wind-up: coil back and squash down before the strike.
      const p = mt / Math.max(1, mv.startup);
      rot = -dir * 0.10 * p;
      shiftX = -dir * 10 * p;
      squash = 1 - 0.06 * p;
    } else if (mt < mv.startup + mv.active) {
      // Active: lunge forward, lean in, stretch, afterimages + swoosh.
      rot = dir * 0.16;
      shiftX = dir * 16;
      stretch = 1.06;
      ghosts = (f.moveKey === 'special' || f.moveKey === 'super') ? 3 : 2;
      swoosh = true;
    } else {
      // Recovery: ease back to neutral.
      const p = Math.min(1, (mt - mv.startup - mv.active) / Math.max(1, mv.recovery));
      rot = dir * 0.16 * (1 - p);
      shiftX = dir * 16 * (1 - p);
      stretch = 1.06 - 0.06 * p;
    }
  }
  else if (st === 'hit') { rot = -dir * 0.08; shiftX = -dir * 4; }
  else if (st === 'blockstun') { rot = -dir * 0.06; }
  else if (st === 'win') { bobY = -8 + Math.sin(t * 0.1) * 3; }
  if (!f.grounded && st === 'jump') rot = dir * 0.08;

  // Afterimages trail behind the lunge.
  for (let gi = ghosts; gi >= 1; gi--) {
    ctx.save();
    ctx.globalAlpha = 0.16 / gi;
    ctx.translate(f.x + shiftX - dir * 14 * gi, gy + bobY);
    ctx.rotate(rot);
    ctx.scale(dir * stretch, squash);
    ctx.drawImage(img, -W / 2, -H, W, H);
    ctx.restore();
  }
  // Swoosh crescent sweeping toward the foe.
  if (swoosh && f.move) {
    const col = f.move.flash || '#ffffff';
    const cy = gy - 110;
    const r = 70 + (f.move.range || 80) * 0.35;
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = col; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.shadowColor = col; ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(f.x + dir * 30, cy, r, dir > 0 ? -0.9 : Math.PI - 0.9, dir > 0 ? 0.9 : Math.PI + 0.9);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(f.x + shiftX, gy + bobY);
  ctx.rotate(rot);
  ctx.scale(dir * stretch, squash);
  ctx.drawImage(img, -W / 2, -H, W, H);
  ctx.restore();
}

function drawProceduralFighter(ctx, f, t) {
  const c = f.def.colors;
  const x = f.x, gy = f.y;
  const dir = f.facing;
  const bob = f.state === 'idle' ? Math.sin(t * 0.08 + f.side) * 2 : 0;
  const flash = f.flash > 0;
  const ghost = f.state === 'attack' && f.move && (f.moveKey === 'special' || f.moveKey === 'super');

  // KO: lying flat on the ground.
  if (f.state === 'ko') {
    ctx.save();
    ctx.translate(x, gy);
    ctx.rotate(dir * 0.06);
    limb(ctx, -70, -12, -30, -14, c.pants, 16);
    limb(ctx, -30, -14, 10, -10, c.shirt, 20);
    ctx.fillStyle = flash ? '#ffffff' : c.skin;
    ctx.beginPath(); ctx.arc(28, -18, 13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.band; ctx.fillRect(14, -30, 26, 5);
    ctx.restore();
    return;
  }

  // Win pose: one arm raised, chest out.
  const winPose = f.state === 'win';
  const crouch = f.state === 'crouch' || (f.moveKey === 'low' && f.state === 'attack');
  const hipY = gy - (crouch ? 78 : 108) - bob;
  const shoulderY = gy - (crouch ? 128 : 158) - bob;
  const headY = shoulderY - 26;
  const lean = f.state === 'hit' ? -dir * 14 : f.state === 'blockstun' ? -dir * 6 : (winPose ? -dir * 4 : dir * 4);
  const headX = x + lean;
  const shoulderX = x + lean * 0.6;

  // Afterimage for specials / supers.
  if (ghost) {
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.translate(-dir * 26, 0);
    drawFighterBody(ctx, f, x, gy, hipY, shoulderY, headX, headY, shoulderX, c, t, true);
    ctx.restore();
  }
  drawFighterBody(ctx, f, x, gy, hipY, shoulderY, headX, headY, shoulderX, c, t, false);
  // (Super/special flash ring is drawn by the drawFighter wrapper.)
}

function drawFighterBody(ctx, f, x, gy, hipY, shoulderY, headX, headY, shoulderX, c, t, ghostOnly) {
  const dir = f.facing;
  const st = f.state;
  const mv = f.move;
  const mt = f.moveT || 0;
  const crouch = st === 'crouch' || (f.moveKey === 'low' && st === 'attack');
  const flash = f.flash > 0;
  const skin = flash ? '#ffffff' : c.skin;
  const shirt = flash ? '#ffffff' : c.shirt;
  const pants = flash ? '#ffffff' : c.pants;

  // Legs.
  const step = st === 'walk' ? Math.sin(t * 0.35) * 16 : 0;
  const airTuck = !f.grounded ? 26 : 0;
  if (st === 'jump' || !f.grounded) {
    limb(ctx, x, hipY, x + dir * 20, gy - 34, pants, 13);
    limb(ctx, x + dir * 20, gy - 34, x + dir * 34, gy - 18, skin, 11);
    limb(ctx, x, hipY, x - dir * 16, gy - 40, pants, 13);
    limb(ctx, x - dir * 16, gy - 40, x - dir * 30, gy - 22, skin, 11);
  } else if (crouch) {
    limb(ctx, x, hipY, x + dir * 34, gy - 8, pants, 13);
    limb(ctx, x + dir * 34, gy - 8, x + dir * 52, gy - 2, skin, 11);
    limb(ctx, x, hipY, x - dir * 30, gy - 6, pants, 13);
    limb(ctx, x - dir * 30, gy - 6, x - dir * 46, gy - 2, skin, 11);
  } else {
    limb(ctx, x, hipY, x + dir * (14 + step), gy, pants, 13);
    limb(ctx, x, hipY, x - dir * (14 - step), gy, pants, 13);
    limb(ctx, x + dir * (14 + step), gy, x + dir * (22 + step), gy - 2, c.shoes, 10);
    limb(ctx, x - dir * (14 - step), gy, x - dir * (22 - step), gy - 2, c.shoes, 10);
  }

  // Torso.
  limb(ctx, x, hipY + 6, shoulderX, shoulderY, shirt, 26);
  // Belt / sash.
  ctx.fillStyle = c.accent;
  ctx.fillRect(Math.min(x, shoulderX) - 13, hipY - 2, 26, 7);

  // Arms — pose depends on state and move.
  const guardY = shoulderY + 16;
  let fh = { x: shoulderX + dir * 22, y: guardY };       // front hand
  let bh = { x: shoulderX + dir * 10, y: guardY + 14 };  // back hand
  let fe = { x: shoulderX + dir * 14, y: guardY + 4 };   // front elbow
  let be = { x: shoulderX - dir * 4, y: guardY + 10 };   // back elbow
  if (st === 'win') {
    fh = { x: shoulderX + dir * 8, y: shoulderY - 62 };
    fe = { x: shoulderX + dir * 16, y: shoulderY - 30 };
  } else if (st === 'hit' || st === 'blockstun') {
    fh = { x: shoulderX - dir * 14, y: guardY - 6 };
    bh = { x: shoulderX - dir * 20, y: guardY + 8 };
  } else if (st === 'attack' && mv) {
    const ext = mv.range + 6;
    const prog = mt < mv.startup ? mt / mv.startup : 1;
    if (f.moveKey === 'jab' || f.moveKey === 'straight') {
      fh = { x: shoulderX + dir * ext * prog, y: shoulderY + 8 };
      fe = { x: shoulderX + dir * ext * prog * 0.55, y: shoulderY + 12 };
    } else if (f.moveKey === 'upper') {
      fh = { x: shoulderX + dir * 16, y: shoulderY - 52 * prog };
      fe = { x: shoulderX + dir * 26, y: shoulderY - 20 };
    } else if (f.moveKey === 'kick' || f.moveKey === 'jumpkick' || f.moveKey === 'low') {
      // Arms brace while the leg extends (leg drawn below).
      fh = { x: shoulderX - dir * 10, y: guardY + 4 };
      bh = { x: shoulderX + dir * 6, y: guardY + 18 };
    } else if (f.moveKey === 'special' || f.moveKey === 'super') {
      const sw = Math.sin(mt * 0.9) * 18;
      fh = { x: shoulderX + dir * ext * prog, y: shoulderY + sw };
      fe = { x: shoulderX + dir * ext * prog * 0.5, y: shoulderY + 10 };
      bh = { x: shoulderX + dir * ext * 0.7 * prog, y: shoulderY - sw };
      be = { x: shoulderX + dir * ext * 0.35 * prog, y: shoulderY - 8 };
    }
  }
  limb(ctx, shoulderX, shoulderY, fe.x, fe.y, shirt, 11);
  limb(ctx, fe.x, fe.y, fh.x, fh.y, skin, 10);
  limb(ctx, shoulderX, shoulderY + 6, be.x, be.y, shirt, 11);
  limb(ctx, be.x, be.y, bh.x, bh.y, skin, 10);

  // Attacking leg extension (kick family).
  if (st === 'attack' && mv && (f.moveKey === 'kick' || f.moveKey === 'jumpkick' || f.moveKey === 'low')) {
    const prog = mt < mv.startup ? mt / mv.startup : 1;
    const ext = mv.range + 4;
    const legY = f.moveKey === 'low' ? gy - 26 : hipY + 30;
    limb(ctx, x, hipY, x + dir * ext * 0.6 * prog, legY, pants, 13);
    limb(ctx, x + dir * ext * 0.6 * prog, legY, x + dir * ext * prog, legY - 4, skin, 11);
  }

  // Head + headband.
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(headX, headY, 15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c.band;
  ctx.fillRect(headX - 15, headY - 12, 30, 6);
  // Band tails flutter.
  const flut = Math.sin(t * 0.25 + f.side * 2) * 4;
  ctx.strokeStyle = c.band; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(headX - dir * 14, headY - 9); ctx.lineTo(headX - dir * 30, headY - 6 + flut); ctx.stroke();
  // Eye.
  ctx.fillStyle = '#14101c';
  ctx.beginPath(); ctx.arc(headX + dir * 6, headY - 2, 2.5, 0, Math.PI * 2); ctx.fill();
  if (st === 'hit') { // X eyes on hit
    ctx.strokeStyle = '#14101c'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(headX + dir * 2, headY - 6); ctx.lineTo(headX + dir * 10, headY + 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(headX + dir * 10, headY - 6); ctx.lineTo(headX + dir * 2, headY + 2); ctx.stroke();
  }
}

// ---------- HUD ----------
export function drawHUD(ctx, g) {
  const { p1, p2, timer, round } = g;
  const bw = 520, bh = 26, y = 26;
  // Health bars (angled, with white damage trail).
  drawHealthBar(ctx, 60, y, bw, bh, p1, 1);
  drawHealthBar(ctx, VIEW_W - 60 - bw, y, bw, bh, p2, -1);
  // Names + round pips.
  ctx.font = '900 22px Arial, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(p1.def.name, 62, y + bh + 26);
  ctx.textAlign = 'right';
  ctx.fillText(p2.def.name, VIEW_W - 62, y + bh + 26);
  drawPips(ctx, 62, y + bh + 34, p1.roundsWon);
  drawPips(ctx, VIEW_W - 62, y + bh + 34, p2.roundsWon, true);
  // Timer.
  ctx.fillStyle = '#0b0620';
  ctx.beginPath(); ctx.arc(VIEW_W / 2, y + 22, 34, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = timer <= 10 ? '#ff3355' : '#ffffff';
  ctx.font = '900 34px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.ceil(timer)), VIEW_W / 2, y + 24);
  // Round label.
  ctx.fillStyle = '#ffd23f'; ctx.font = '900 16px Arial, sans-serif';
  ctx.fillText('RONDE ' + round, VIEW_W / 2, y + bh + 44);
  // Semangat meters (taller bar so the SUPER SIAP! label fits vertically).
  drawMeter(ctx, 60, y + bh + 56, bw, 18, p1, 1);
  drawMeter(ctx, VIEW_W - 60 - bw, y + bh + 56, bw, 18, p2, -1);
  ctx.fillStyle = '#7ef0e0'; ctx.font = '900 13px Arial, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText('SEMANGAT — I: spesial (50)  O: super (100)', 62, y + bh + 92);
  ctx.textAlign = 'right';
  ctx.fillText('SEMANGAT — Numpad 4: spesial  Numpad 5: super', VIEW_W - 62, y + bh + 92);
  // Combo counter.
  if (g.combo.attacker && g.combo.count >= 2) {
    const left = g.combo.attacker.side === 1;
    ctx.textAlign = left ? 'left' : 'right';
    const cx = left ? 80 : VIEW_W - 80;
    ctx.fillStyle = '#ffd23f';
    ctx.font = '900 44px Arial, sans-serif';
    ctx.fillText(g.combo.count + ' HITS', cx, 320);
    ctx.fillStyle = '#ffffff'; ctx.font = '900 18px Arial, sans-serif';
    ctx.fillText('KOMBO!', cx, 346);
  }
  // Damage numbers.
  for (const d of g.dmgNumbers) {
    ctx.globalAlpha = Math.max(0, d.life / 40);
    ctx.fillStyle = d.blocked ? '#9fb4c8' : '#ffe066';
    ctx.font = '900 24px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText((d.blocked ? 'BLOCK ' : '') + d.text, d.x, d.y);
    ctx.globalAlpha = 1;
  }
}

function drawHealthBar(ctx, x, y, w, h, f, dir) {
  ctx.fillStyle = '#160a24';
  ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
  const frac = Math.max(0, f.hp / f.maxHp);
  const trail = Math.max(0, (f.hpTrail ?? f.hp) / f.maxHp);
  ctx.fillStyle = '#ffffff';
  if (dir === 1) ctx.fillRect(x, y, w * trail, h);
  else ctx.fillRect(x + w * (1 - trail), y, w * trail, h);
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  if (dir === 1) { grad.addColorStop(0, '#ff3355'); grad.addColorStop(1, '#ffd23f'); }
  else { grad.addColorStop(0, '#ffd23f'); grad.addColorStop(1, '#ff3355'); }
  ctx.fillStyle = grad;
  if (dir === 1) ctx.fillRect(x, y, w * frac, h);
  else ctx.fillRect(x + w * (1 - frac), y, w * frac, h);
  ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
}

function drawPips(ctx, x, y, won, right = false) {
  for (let i = 0; i < 2; i++) {
    const px = right ? x - i * 26 : x + i * 26;
    ctx.fillStyle = i < won ? '#ffd23f' : '#3a2a55';
    ctx.beginPath(); ctx.arc(px, y, 9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2; ctx.stroke();
  }
}

function drawMeter(ctx, x, y, w, h, f, dir) {
  ctx.fillStyle = '#0b0620';
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  const frac = f.meter / 100;
  const grad = ctx.createLinearGradient(x, 0, x + w, 0);
  grad.addColorStop(0, '#0ea5a5'); grad.addColorStop(1, '#7ef0e0');
  ctx.fillStyle = f.meter >= 100 ? '#ffd23f' : grad;
  if (dir === 1) ctx.fillRect(x, y, w * frac, h);
  else ctx.fillRect(x + w * (1 - frac), y, w * frac, h);
  if (f.meter >= 100) {
    // Label sits on a dark pill centred in the bar (vertically centred,
    // so it never clips the bar edges — session-1 nit fixed).
    ctx.fillStyle = '#0b0620'; ctx.font = '900 12px Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('SUPER SIAP!', x + w / 2, y + h / 2 + 0.5);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);
  // 50-cost tick.
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath();
  const tx = dir === 1 ? x + w / 2 : x + w / 2;
  ctx.moveTo(tx, y); ctx.lineTo(tx, y + h); ctx.stroke();
}

// ---------- Screens ----------
export function drawTitle(ctx, g) {
  const t = g.t;
  ctx.fillStyle = '#0b0620'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff2e88';
  ctx.font = '900 92px Arial, sans-serif';
  ctx.shadowColor = '#ff2e88'; ctx.shadowBlur = 34;
  ctx.fillText('JALANAN', VIEW_W / 2, 240);
  ctx.fillStyle = '#00e5ff';
  ctx.shadowColor = '#00e5ff';
  ctx.fillText('NEON', VIEW_W / 2, 340);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffd23f';
  ctx.font = '900 28px Arial, sans-serif';
  ctx.fillText('8 PETARUNG INDONESIA  •  6 ARENA KOTA  •  BEST OF 3', VIEW_W / 2, 400);
  // Mode line: 2P or AI + level (A toggles/cycles on the title screen).
  ctx.fillStyle = g.mode === 'ai' ? '#7ef0e0' : '#ffd23f';
  ctx.font = '900 24px Arial, sans-serif';
  ctx.fillText(
    g.mode === 'ai'
      ? 'LAWAN AI: ' + AI_LEVELS[g.aiLevel].name + '   (tekan A ganti level)'
      : '2 PEMAIN — 1 KEYBOARD   (tekan A lawan AI)',
    VIEW_W / 2, 436);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px Arial, sans-serif';
  const blink = Math.sin(t * 0.12) > -0.2;
  if (blink) ctx.fillText('TEKAN ENTER — MULAI BERTARUNG', VIEW_W / 2, 478);
  ctx.font = '400 18px Arial, sans-serif';
  ctx.fillStyle = '#9fb4c8';
  ctx.fillText('P1: A/D gerak, W lompat, S jongkok, J jab, K berat, U tendangan, I spesial, O super', VIEW_W / 2, 540);
  ctx.fillText('P2: Panah + Numpad 1/2/3/4/5  •  Tahan arah menjauh untuk BLOCK  •  Tap 2× arah = DASH', VIEW_W / 2, 570);
  ctx.fillText('Meter SEMANGAT terisi saat menyerang / kena hit / block — spesial 50, super 100', VIEW_W / 2, 600);
  ctx.fillStyle = '#7ef0e0';
  ctx.font = '700 18px Arial, sans-serif';
  ctx.fillText('T: MODE LATIHAN — lawan dummy (diam/jalan/blok/lompat) + data frame & damage', VIEW_W / 2, 632);
}

export function drawSelect(ctx, g) {
  const sel = g.sel;
  const arenaName = g.arenaIdx >= ARENA_ORDER.length ? 'ACAK' : ARENAS[ARENA_ORDER[g.arenaIdx]].name;
  const modeText = g.mode === 'ai'
    ? 'LAWAN AI: ' + AI_LEVELS[g.aiLevel].name + '  •  P2 dipilih acak oleh AI'
    : '2 PEMAIN — P2: ←/→ pilih, Numpad 1 konfirmasi';
  ctx.fillStyle = '#0b0620'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff'; ctx.font = '900 44px Arial, sans-serif';
  ctx.fillText('PILIH PETARUNG', VIEW_W / 2, 72);
  ctx.fillStyle = '#ffd23f'; ctx.font = '700 20px Arial, sans-serif';
  ctx.fillText('P1: A/D pilih, J konfirmasi      ' + modeText, VIEW_W / 2, 106);
  ctx.fillStyle = '#7ef0e0'; ctx.font = '700 20px Arial, sans-serif';
  ctx.fillText('ARENA: ' + arenaName + '   (tekan R ganti arena)', VIEW_W / 2, 134);
  const cw = 140, gap = 14, total = ROSTER_ORDER.length * (cw + gap) - gap;
  let x0 = (VIEW_W - total) / 2;
  ROSTER_ORDER.forEach((id, i) => {
    const d = FIGHTERS[id];
    const x = x0 + i * (cw + gap);
    const y = 158, h = 340;
    const isP1 = sel.p1 === i, isP2 = sel.p2 === i;
    ctx.fillStyle = d.portrait.bg;
    ctx.fillRect(x, y, cw, h);
    ctx.strokeStyle = isP1 ? '#ffd23f' : isP2 ? '#00e5ff' : '#3a2a55';
    ctx.lineWidth = isP1 || isP2 ? 5 : 2;
    ctx.strokeRect(x, y, cw, h);
    // Portrait: generated close-up when sprites are loaded, else the
    // procedural vector head + shoulders (fallback). The portrait is a
    // square 552x552 canvas drawn square, so it never stretches; a soft
    // glow in the fighter's accent colour seats it in the card.
    const portrait = g.sprites && g.sprites.portraits && g.sprites.portraits[id];
    if (portrait) {
      const pg = ctx.createRadialGradient(x + cw / 2, y + 74, 8, x + cw / 2, y + 74, 78);
      pg.addColorStop(0, hexA(d.colors.accent, 0.30));
      pg.addColorStop(1, hexA(d.colors.accent, 0));
      ctx.fillStyle = pg;
      ctx.fillRect(x, y, cw, 150);
      ctx.drawImage(portrait, x + 10, y + 14, 120, 120);
    } else {
      ctx.fillStyle = d.colors.skin;
      ctx.beginPath(); ctx.arc(x + cw / 2, y + 110, 42, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = d.colors.band;
      ctx.fillRect(x + cw / 2 - 42, y + 82, 84, 12);
      ctx.fillStyle = d.colors.shirt;
      ctx.fillRect(x + cw / 2 - 52, y + 160, 104, 90);
      ctx.fillStyle = d.colors.accent;
      ctx.fillRect(x + cw / 2 - 52, y + 160, 104, 10);
    }
    // Stat bars (speed / power / reach, 0..5).
    const stats = [['SPD', d.stats.speed], ['PWR', d.stats.power], ['JARAK', d.stats.reach]];
    stats.forEach(([label, v], si) => {
      const sy = y + 224 + si * 14;
      ctx.fillStyle = '#9fb4c8'; ctx.font = '700 10px Arial, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(label, x + 10, sy);
      ctx.fillStyle = '#3a2a55'; ctx.fillRect(x + 52, sy - 8, 78, 8);
      ctx.fillStyle = d.colors.accent; ctx.fillRect(x + 52, sy - 8, 78 * (v / 5), 8);
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff'; ctx.font = '900 26px Arial, sans-serif';
    // maxWidth keeps the longest name (ANDRIANA) inside the 140 px card.
    ctx.fillText(d.name, x + cw / 2, y + 168, 128);
    ctx.fillStyle = '#ffd23f'; ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText(d.style, x + cw / 2, y + 192);
    // Special + super names fill the lower half of the card (maxWidth keeps
    // long names inside the 140 px card).
    ctx.fillStyle = '#7ef0e0'; ctx.font = '700 11px Arial, sans-serif';
    ctx.fillText('SPESIAL: ' + d.moves.special.label, x + cw / 2, y + 292, 128);
    ctx.fillStyle = '#ff9f1c';
    ctx.fillText('SUPER: ' + d.moves.super.label, x + cw / 2, y + 312, 128);
    if (isP1) { ctx.fillStyle = '#ffd23f'; ctx.font = '900 22px Arial, sans-serif'; ctx.fillText('▼ P1', x + cw / 2, y - 12); }
    if (isP2) { ctx.fillStyle = '#00e5ff'; ctx.font = '900 22px Arial, sans-serif'; ctx.fillText(g.mode === 'ai' ? '▼ AI' : '▼ P2', x + cw / 2, y + h + 28); }
  });
  // Selected fighters' quotes.
  const p1d = FIGHTERS[ROSTER_ORDER[sel.p1]];
  const p2d = FIGHTERS[ROSTER_ORDER[sel.p2]];
  ctx.fillStyle = '#ffffff'; ctx.font = 'italic 700 22px Arial, sans-serif';
  ctx.textAlign = 'left';
  if (p1d.quote) ctx.fillText('P1 ' + p1d.name + ': "' + p1d.quote + '"', 60, 548);
  ctx.textAlign = 'right';
  if (p2d.quote) ctx.fillText('P2 ' + p2d.name + ': "' + p2d.quote + '"', VIEW_W - 60, 548);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9fb4c8'; ctx.font = '400 18px Arial, sans-serif';
  ctx.fillText('8 petarung  •  6 arena  •  Spesial: I / Super: O saat meter penuh  •  T: mode latihan', VIEW_W / 2, 596);
}

export function drawVS(ctx, g) {
  const p1 = g.p1, p2 = g.p2, t = g.screenT;
  ctx.fillStyle = '#0b0620'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  const p1p = g.sprites && g.sprites.portraits && g.sprites.portraits[p1.def.id];
  const p2p = g.sprites && g.sprites.portraits && g.sprites.portraits[p2.def.id];
  if (p1p && p2p) {
    // Generated portraits, large, flanking the VS — each seated in a soft
    // glow of its fighter's accent colour.
    const g1 = ctx.createRadialGradient(VIEW_W / 2 - 260, 250, 10, VIEW_W / 2 - 260, 250, 190);
    g1.addColorStop(0, hexA(p1.def.colors.accent, 0.30));
    g1.addColorStop(1, hexA(p1.def.colors.accent, 0));
    ctx.fillStyle = g1;
    ctx.fillRect(VIEW_W / 2 - 450, 60, 380, 380);
    const g2 = ctx.createRadialGradient(VIEW_W / 2 + 260, 250, 10, VIEW_W / 2 + 260, 250, 190);
    g2.addColorStop(0, hexA(p2.def.colors.accent, 0.30));
    g2.addColorStop(1, hexA(p2.def.colors.accent, 0));
    ctx.fillStyle = g2;
    ctx.fillRect(VIEW_W / 2 + 70, 60, 380, 380);
    ctx.drawImage(p1p, VIEW_W / 2 - 260 - 150, 100, 300, 300);
    ctx.drawImage(p2p, VIEW_W / 2 + 260 - 150, 100, 300, 300);
    ctx.fillStyle = p1.def.colors.shirt;
    ctx.font = '900 64px Arial, sans-serif';
    ctx.fillText(p1.def.name, VIEW_W / 2 - 260, 470);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 56px Arial, sans-serif';
    ctx.fillText('VS', VIEW_W / 2, 300);
    ctx.fillStyle = p2.def.colors.shirt;
    ctx.font = '900 64px Arial, sans-serif';
    ctx.fillText(p2.def.name, VIEW_W / 2 + 260, 470);
    ctx.fillStyle = '#ffd23f'; ctx.font = '700 24px Arial, sans-serif';
    ctx.fillText(p1.def.title + '  —  ' + p2.def.title, VIEW_W / 2, 516);
    ctx.fillStyle = '#7ef0e0'; ctx.font = '700 22px Arial, sans-serif';
    ctx.fillText('ARENA: ' + g.arena.name + (g.mode === 'ai' ? '   •   LAWAN AI: ' + AI_LEVELS[g.aiLevel].name : '   •   2 PEMAIN'), VIEW_W / 2, 552);
    ctx.fillStyle = '#ffffff'; ctx.font = 'italic 700 22px Arial, sans-serif';
    ctx.fillText('"' + p1.def.quote + '"', VIEW_W / 2, 596);
    ctx.fillText('"' + p2.def.quote + '"', VIEW_W / 2, 630);
    const a = 1 - Math.max(0, (t - 90) / 30);
    if (a > 0) { ctx.globalAlpha = a; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, VIEW_W, VIEW_H); ctx.globalAlpha = 1; }
    return;
  }
  ctx.fillStyle = p1.def.colors.shirt;
  ctx.font = '900 84px Arial, sans-serif';
  ctx.fillText(p1.def.name, VIEW_W / 2 - 260, 300);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 64px Arial, sans-serif';
  ctx.fillText('VS', VIEW_W / 2, 300);
  ctx.fillStyle = p2.def.colors.shirt;
  ctx.font = '900 84px Arial, sans-serif';
  ctx.fillText(p2.def.name, VIEW_W / 2 + 260, 300);
  ctx.fillStyle = '#ffd23f'; ctx.font = '700 24px Arial, sans-serif';
  ctx.fillText(p1.def.title + '  —  ' + p2.def.title, VIEW_W / 2, 360);
  ctx.fillStyle = '#7ef0e0'; ctx.font = '700 22px Arial, sans-serif';
  ctx.fillText('ARENA: ' + g.arena.name + (g.mode === 'ai' ? '   •   LAWAN AI: ' + AI_LEVELS[g.aiLevel].name : '   •   2 PEMAIN'), VIEW_W / 2, 396);
  ctx.fillStyle = '#ffffff'; ctx.font = 'italic 700 22px Arial, sans-serif';
  ctx.fillText('"' + p1.def.quote + '"', VIEW_W / 2, 440);
  ctx.fillText('"' + p2.def.quote + '"', VIEW_W / 2, 476);
  const a = 1 - Math.max(0, (t - 90) / 30);
  if (a > 0) { ctx.globalAlpha = a; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, VIEW_W, VIEW_H); ctx.globalAlpha = 1; }
}

export function drawCenterText(ctx, text, sub, color, scale = 1) {
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(110 * scale)}px Arial, sans-serif`;
  ctx.shadowColor = color; ctx.shadowBlur = 40;
  ctx.fillStyle = color;
  ctx.fillText(text, VIEW_W / 2, VIEW_H / 2 - 40);
  ctx.shadowBlur = 0;
  if (sub) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 30px Arial, sans-serif';
    ctx.fillText(sub, VIEW_W / 2, VIEW_H / 2 + 50);
  }
  ctx.restore();
}

// ---------- Training mode panel ----------
// Bottom strip: dummy behaviour + keys (left), last move's frame data and
// last hit's damage (right), session totals (left, bottom line).
export function drawTrainingPanel(ctx, g) {
  const s = g.trainingStats;
  const dm = DUMMY_MODES[g.dummyMode] || '?';
  ctx.fillStyle = 'rgba(5,3,12,0.85)';
  ctx.fillRect(0, GROUND_Y + 8, VIEW_W, VIEW_H - GROUND_Y - 8);
  ctx.textBaseline = 'alphabetic';
  // Left: dummy mode + keys.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7ef0e0'; ctx.font = '900 18px Arial, sans-serif';
  ctx.fillText('MODE LATIHAN — Dummy: ' + dm, 20, GROUND_Y + 34);
  ctx.fillStyle = '#9fb4c8'; ctx.font = '700 15px Arial, sans-serif';
  ctx.fillText('1 Diam · 2 Jalan · 3 Blok · 4 Lompat · R Reset · ESC Keluar', 20, GROUND_Y + 58);
  ctx.fillStyle = '#ffd23f';
  ctx.fillText(`Total damage: ${s.totalDamage} (${s.hits} hit) · Dummy HP: ${g.p2.hp}/${g.p2.maxHp}`, 20, GROUND_Y + 82);
  // Right: frame data of the last move + damage of the last hit.
  ctx.textAlign = 'right';
  const m = s.lastMove;
  ctx.fillStyle = '#ffffff'; ctx.font = '900 17px Arial, sans-serif';
  ctx.fillText(
    m
      ? `${m.label}: startup ${m.startup} · aktif ${m.active} · recovery ${m.recovery} · total ${m.total}f · dmg ${m.dmg}${m.cost ? ' · biaya ' + m.cost : ''}`
      : 'Serang untuk melihat data frame…',
    VIEW_W - 20, GROUND_Y + 34);
  const h = s.lastHit;
  ctx.fillStyle = h ? (h.blocked ? '#9fb4c8' : '#ffd23f') : '#9fb4c8';
  ctx.font = '700 15px Arial, sans-serif';
  ctx.fillText(
    h
      ? `Hit terakhir: ${h.label} — ${h.blocked ? 'BLOCK, chip ' + h.dmg : 'damage ' + h.dmg}`
      : 'Belum ada hit',
    VIEW_W - 20, GROUND_Y + 58);
  ctx.fillStyle = '#9fb4c8';
  ctx.fillText('Timer beku · KO = reset dummy', VIEW_W - 20, GROUND_Y + 82);
}
