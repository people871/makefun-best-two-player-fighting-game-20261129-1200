// JALANAN NEON — arena.js
// Six night-city arenas, all drawn in code — no image assets. Each has its
// own animated background (flickering neon, passing trains, swaying lanterns,
// drifting boats, blinking antennas) and a crowd that reacts to the fight.
import { VIEW_W, VIEW_H, GROUND_Y } from './config.js';

// Deterministic pseudo-random from an index (stable across frames).
function prand(i, salt) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// '#rrggbb' -> 'rgba(r,g,b,a)'.
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// Crowd member x positions (shared by the crowd loop and the reflection pass).
function crowdX(i) {
  return 40 + i * ((VIEW_W - 80) / (CROWD_N - 1)) + prand(i, 7) * 14;
}

const SIGN_SPOTS = [
  { x: 60,  y: 175, w: 190, h: 64, size: 26 },
  { x: 300, y: 155, w: 150, h: 54, size: 30 },
  { x: 880, y: 175, w: 170, h: 58, size: 28 },
  { x: 1080, y: 195, w: 140, h: 50, size: 26 },
  { x: 520, y: 155, w: 200, h: 46, size: 30 },
  { x: 700, y: 205, w: 130, h: 44, size: 20 },
];

const CROWD_N = 16;

export function drawArena(ctx, arena, t, excitement, bgNeon) {
  const usePhoto = arena.kind === 'street' && bgNeon;
  if (usePhoto) {
    // Generated night-market photo covers the whole view (its own stalls,
    // signs, sky and wet street). Only the animated layers that still read
    // on top of it — rain and the crowd — are drawn procedurally below.
    ctx.drawImage(bgNeon, 0, 0, VIEW_W, VIEW_H);
    // Top scrim so the HUD stays readable over the busy photo.
    const scrim = ctx.createLinearGradient(0, 0, 0, 170);
    scrim.addColorStop(0, 'rgba(5,3,12,0.5)');
    scrim.addColorStop(1, 'rgba(5,3,12,0)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, VIEW_W, 170);
    // Neon shimmer on the wet street: slow-drifting light streaks that tie
    // the photo's street to the arena's neon palette.
    for (let i = 0; i < 6; i++) {
      const col = arena.neon[i % arena.neon.length];
      const sx = (prand(i, 51) * VIEW_W + t * (0.3 + prand(i, 52) * 0.5)) % VIEW_W;
      const sy = 640 + prand(i, 53) * 60;
      const sw = 60 + prand(i, 54) * 120;
      const sg = ctx.createLinearGradient(0, sy, 0, sy + 10);
      sg.addColorStop(0, hexA(col, 0.20));
      sg.addColorStop(1, hexA(col, 0));
      ctx.fillStyle = sg;
      ctx.fillRect(sx, sy, sw, 10);
    }
    // Drifting fog bands over the street.
    for (let i = 0; i < 3; i++) {
      const fx = (prand(i, 55) * VIEW_W + t * 0.25) % (VIEW_W + 400) - 200;
      ctx.fillStyle = 'rgba(200,210,255,0.04)';
      ctx.beginPath(); ctx.ellipse(fx, 560 + i * 40, 260, 18, 0, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    // Sky.
    const sky = ctx.createLinearGradient(0, 0, 0, 420);
    sky.addColorStop(0, arena.sky[0]);
    sky.addColorStop(0.6, arena.sky[1]);
    sky.addColorStop(1, arena.sky[2]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, VIEW_W, 430);

    // Buildings with lit windows.
    ctx.fillStyle = arena.building;
    const blocks = [[0, 120, 260, 310], [260, 70, 220, 360], [480, 140, 240, 290], [720, 90, 200, 340], [920, 130, 180, 300], [1100, 100, 180, 330]];
    for (const [bx, by, bw, bh] of blocks) ctx.fillRect(bx, by, bw, bh);
    for (let i = 0; i < 90; i++) {
      const wx = 14 + prand(i, 1) * (VIEW_W - 28);
      const wy = 90 + prand(i, 2) * 300;
      const lit = prand(i, 3) > 0.55;
      const flick = prand(i, 4) > 0.92 && Math.sin(t * 0.3 + i) > 0.4;
      ctx.fillStyle = lit ? (flick ? '#20202a' : `rgba(255, ${180 + Math.floor(prand(i, 5) * 60)}, 90, 0.85)`) : '#1d1533';
      ctx.fillRect(wx, wy, 12, 16);
    }

    // Moon: a plain disc for the city arenas (the old +20 halo washed the
    // HUD text around it). The river moon keeps its soft halo — moonlight
    // on water is the point of that arena.
    const moonX = arena.kind === 'river' ? 240 : 1120;
    const moonY = arena.kind === 'river' ? 90 : 165;
    const moonR = arena.kind === 'river' ? 26 : 18;
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2); ctx.fill();
    if (arena.kind === 'river') {
      ctx.fillStyle = 'rgba(255,233,168,0.12)';
      ctx.beginPath(); ctx.arc(moonX, moonY, moonR + 20, 0, Math.PI * 2); ctx.fill();
    }

    // Neon signs as hanging signboards: each board hangs from two wires,
    // has a dark backing, a glow halo and a slight tilt, so it reads as
    // part of the street instead of a floating UI box.
    for (let i = 0; i < SIGN_SPOTS.length; i++) {
      const s = SIGN_SPOTS[i];
      const text = arena.signs[i % arena.signs.length];
      const color = arena.neon[i % arena.neon.length];
      const fl = Math.sin(t * 0.11 + s.x) > -0.86 ? 1 : 0.25; // occasional buzz-out
      const tilt = (prand(i, 41) - 0.5) * 0.06;
      const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
      ctx.save();
      ctx.globalAlpha = fl;
      // Hanging wires from above.
      ctx.strokeStyle = '#0f0a18'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx - s.w / 4, s.y - 26); ctx.lineTo(cx - s.w / 4, s.y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + s.w / 4, s.y - 26); ctx.lineTo(cx + s.w / 4, s.y); ctx.stroke();
      ctx.translate(cx, cy);
      ctx.rotate(tilt);
      // Dark board + glow halo, then the neon frame and text.
      ctx.shadowColor = color; ctx.shadowBlur = 26;
      ctx.fillStyle = 'rgba(8,5,16,0.92)';
      ctx.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = color; ctx.lineWidth = 3;
      ctx.strokeRect(-s.w / 2, -s.h / 2, s.w, s.h);
      ctx.fillStyle = color;
      ctx.font = `900 ${s.size}px Arial, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.shadowColor = color; ctx.shadowBlur = 14;
      ctx.fillText(text, 0, 1);
      ctx.restore();
    }

    // Per-arena animated decor.
    if (arena.kind === 'street') drawStreetDecor(ctx, t);
    else if (arena.kind === 'market') drawMarketDecor(ctx, t);
    else if (arena.kind === 'station') drawStationDecor(ctx, t);
    else if (arena.kind === 'rooftop') drawRooftopDecor(ctx, t);
    else if (arena.kind === 'alley') drawAlleyDecor(ctx, t);
    else if (arena.kind === 'river') drawRiverDecor(ctx, t);
  }

  // Crowd silhouettes behind the fighters — they bounce with excitement.
  // Each one carries a thin neon rim light on the street-light side, so
  // they read as people in the scene rather than flat cutouts.
  for (let i = 0; i < CROWD_N; i++) {
    const cx = crowdX(i);
    const bounce = excitement > 0.4 ? Math.abs(Math.sin(t * 0.35 + i * 1.7)) * 22 * excitement : Math.sin(t * 0.06 + i) * 2;
    const ch = 52 + prand(i, 8) * 22;
    ctx.fillStyle = '#0a0616';
    ctx.beginPath(); ctx.arc(cx, GROUND_Y - ch - 8 - bounce, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(cx - 12, GROUND_Y - ch - bounce, 24, ch);
    const rim = arena.neon[(i * 2) % arena.neon.length];
    ctx.strokeStyle = rim; ctx.globalAlpha = 0.5; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, GROUND_Y - ch - 8 - bounce, 11, -1.2, 0.9); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 12, GROUND_Y - ch - bounce); ctx.lineTo(cx + 12, GROUND_Y - 4 - bounce); ctx.stroke();
    ctx.globalAlpha = 1;
    // Raised arms when excited.
    if (excitement > 0.5) {
      ctx.strokeStyle = '#0a0616'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(cx - 10, GROUND_Y - ch + 8 - bounce); ctx.lineTo(cx - 22, GROUND_Y - ch - 22 - bounce); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 10, GROUND_Y - ch + 8 - bounce); ctx.lineTo(cx + 22, GROUND_Y - ch - 22 - bounce); ctx.stroke();
    }
  }

  // Ground: street, roof edge, or river water. The photo arena already has
  // its own wet street, so it skips the flat fill (the foreground floor lip
  // in game.js still applies on top of the fighters).
  if (usePhoto) {
    // Nothing: the photo's street is the ground.
  } else if (arena.kind === 'river') {
    drawRiverWater(ctx, t);
  } else if (arena.kind === 'rooftop') {
    ctx.fillStyle = arena.street;
    ctx.fillRect(0, GROUND_Y, VIEW_W, VIEW_H - GROUND_Y);
    ctx.fillStyle = '#232a44';
    ctx.fillRect(0, GROUND_Y, VIEW_W, 6);
    // Roof edge + city glow below the parapet.
    ctx.fillStyle = 'rgba(124,77,255,0.25)';
    ctx.fillRect(0, GROUND_Y + 40, VIEW_W, 3);
  } else {
    ctx.fillStyle = arena.street;
    ctx.fillRect(0, GROUND_Y, VIEW_W, VIEW_H - GROUND_Y);
    ctx.fillStyle = '#1e1830';
    ctx.fillRect(0, GROUND_Y, VIEW_W, 6);
    // Wet-street neon reflections: vertical streaks under each sign,
    // fading downward into the dark street instead of flat boxes.
    for (let i = 0; i < SIGN_SPOTS.length; i++) {
      const s = SIGN_SPOTS[i];
      const color = arena.neon[i % arena.neon.length];
      const rg = ctx.createLinearGradient(0, GROUND_Y + 8, 0, GROUND_Y + 44);
      rg.addColorStop(0, hexA(color, 0.20));
      rg.addColorStop(1, hexA(color, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(s.x + 10, GROUND_Y + 8, s.w - 20, 36);
    }
    // Puddle glints.
    for (let i = 0; i < 12; i++) {
      const px = prand(i, 9) * VIEW_W;
      const pw = 40 + prand(i, 10) * 90;
      ctx.fillStyle = `rgba(0,229,255,${0.05 + 0.04 * Math.sin(t * 0.05 + i)})`;
      ctx.fillRect(px, GROUND_Y + 22 + prand(i, 11) * 60, pw, 5);
    }
  }

  // Faint crowd reflections on the ground (after the ground fill, so they
  // are visible; skipped on the river — the water has its own shimmer).
  if (arena.kind !== 'river') {
    for (let i = 0; i < CROWD_N; i++) {
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.beginPath(); ctx.ellipse(crowdX(i), GROUND_Y + 26, 13, 20, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Rain on the open-air street and alley arenas.
  if (arena.kind === 'street' || arena.kind === 'alley') {
    ctx.strokeStyle = 'rgba(180,220,255,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 70; i++) {
      const rx = (prand(i, 12) * VIEW_W + t * 1.6) % VIEW_W;
      const ry = (prand(i, 13) * VIEW_H + t * 7) % VIEW_H;
      ctx.moveTo(rx, ry); ctx.lineTo(rx - 3, ry + 12);
    }
    ctx.stroke();
  }
}

// --- Jalanan Neon: string lights + a passing train's light sweep. ---
function drawStreetDecor(ctx, t) {
  ctx.strokeStyle = 'rgba(255,210,63,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, 250); ctx.quadraticCurveTo(VIEW_W / 2, 300, VIEW_W, 245); ctx.stroke();
  for (let i = 0; i < 24; i++) {
    const lx = (i / 23) * VIEW_W;
    const ly = 250 + Math.sin((i / 23) * Math.PI) * 46;
    const hue = ['#ff2e88', '#00e5ff', '#ffd23f', '#39ff88'][i % 4];
    ctx.fillStyle = hue;
    ctx.shadowColor = hue; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(lx, ly + 8, 4 + Math.sin(t * 0.2 + i) * 1, 0, Math.PI * 2); ctx.fill();
  }
  ctx.shadowBlur = 0;
  // Train light sweep every ~14 seconds across the back.
  const cycle = (t % 840) / 840;
  if (cycle < 0.18) {
    const tx = -260 + cycle / 0.18 * (VIEW_W + 520);
    const grad = ctx.createLinearGradient(tx, 0, tx + 260, 0);
    grad.addColorStop(0, 'rgba(255,240,180,0)');
    grad.addColorStop(0.5, 'rgba(255,240,180,0.20)');
    grad.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(tx, 300, 260, 130);
    ctx.fillStyle = 'rgba(255,240,180,0.85)';
    for (let w = 0; w < 6; w++) ctx.fillRect(tx + 20 + w * 38, 350, 26, 30);
  }
}

// --- Pasar Malam: food stalls with striped awnings, swaying paper lanterns,
// steam rising from the carts. ---
function drawMarketDecor(ctx, t) {
  // Stalls sit low (awning ~350, counter 372–438) so they read as background
  // behind the fighters instead of black blocks across the fight zone.
  // Each stall is built in depth: back shadow against the street, support
  // posts, a scalloped striped awning, a planked counter with goods on
  // top, and a warm light pool spilling onto the ground.
  const stalls = [
    { x: 0, w: 200, awn: '#ff2e88', label: 'SATE' },
    { x: 320, w: 190, awn: '#00e5ff', label: 'BAKSO' },
    { x: 930, w: 170, awn: '#ffd23f', label: 'ES TEH' },
    { x: 1110, w: 170, awn: '#39ff88', label: 'CILOK' },
  ];
  for (const s of stalls) {
    // Back shadow: the stall sits against the dark street, not floating.
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(s.x + 8, 356, s.w, 92);
    // Support posts.
    ctx.fillStyle = '#1c0f16';
    ctx.fillRect(s.x + 6, 368, 8, 70);
    ctx.fillRect(s.x + s.w - 14, 368, 8, 70);
    // Scalloped striped awning.
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? s.awn : '#f8fafc';
      const ax = s.x + i * (s.w / 6);
      ctx.fillRect(ax, 350, s.w / 6, 18);
      ctx.beginPath(); ctx.arc(ax + s.w / 12, 368, s.w / 12, 0, Math.PI); ctx.fill();
    }
    // Planked counter: dark wood with plank lines.
    ctx.fillStyle = '#3a2418';
    ctx.fillRect(s.x, 372, s.w, 66);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2;
    for (let py = 388; py < 438; py += 16) {
      ctx.beginPath(); ctx.moveTo(s.x, py); ctx.lineTo(s.x + s.w, py); ctx.stroke();
    }
    // Goods on the counter lip: little skewers / cups / jars.
    for (let gi = 0; gi < 5; gi++) {
      const gx = s.x + 18 + gi * (s.w - 36) / 4;
      ctx.fillStyle = ['#ffd23f', '#ff9f1c', '#f8fafc', '#39ff88', '#ff2e88'][gi % 5];
      ctx.beginPath(); ctx.arc(gx, 370, 5, 0, Math.PI * 2); ctx.fill();
    }
    // Label on the counter front, lit by the stall light.
    ctx.fillStyle = s.awn;
    ctx.shadowColor = s.awn; ctx.shadowBlur = 10;
    ctx.font = '900 22px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(s.label, s.x + s.w / 2, 408);
    ctx.shadowBlur = 0;
    // Warm light pool spilling onto the ground under the stall.
    const pool = ctx.createRadialGradient(s.x + s.w / 2, 440, 6, s.x + s.w / 2, 440, s.w * 0.6);
    pool.addColorStop(0, 'rgba(255,159,28,0.14)');
    pool.addColorStop(1, 'rgba(255,159,28,0)');
    ctx.fillStyle = pool;
    ctx.fillRect(s.x - 20, 420, s.w + 40, 60);
    // Hanging lantern under the awning corner.
    ctx.fillStyle = '#ff9f1c';
    ctx.shadowColor = '#ff9f1c'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.ellipse(s.x + s.w - 18, 386, 8, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    // Steam puffs rising from the cart.
    for (let k = 0; k < 3; k++) {
      const ph = (t * 0.7 + k * 40 + s.x) % 120;
      ctx.globalAlpha = Math.max(0, 0.35 * (1 - ph / 120));
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath(); ctx.arc(s.x + s.w / 2 + Math.sin(ph * 0.1) * 12, 368 - ph, 8 + ph * 0.08, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Paper lanterns swaying on a line.
  ctx.strokeStyle = 'rgba(255,159,28,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, 240); ctx.quadraticCurveTo(VIEW_W / 2, 285, VIEW_W, 235); ctx.stroke();
  for (let i = 0; i < 10; i++) {
    const lx = 60 + i * 122;
    const sway = Math.sin(t * 0.05 + i * 1.3) * 7;
    const ly = 252 + Math.sin((i / 9) * Math.PI) * 34;
    const hue = ['#ff9f1c', '#ff2e88', '#ffd23f'][i % 3];
    ctx.fillStyle = hue;
    ctx.shadowColor = hue; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.ellipse(lx + sway, ly + 14, 13, 17, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.shadowBlur = 0;
}

// --- Stasiun: platform safety line, a big clock, overhead wires, and a
// train that rolls through every ~8 seconds with lit windows. ---
function drawStationDecor(ctx, t) {
  // Platform safety line.
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(0, 430, VIEW_W, 8);
  ctx.fillStyle = '#0d1826';
  for (let i = 0; i < 16; i++) ctx.fillRect(i * 80 + 10, 430, 40, 8);
  // Overhead wires + poles.
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, 120); ctx.lineTo(VIEW_W, 100); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 150); ctx.lineTo(VIEW_W, 132); ctx.stroke();
  for (const px of [200, 640, 1080]) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(px - 4, 100, 8, 330);
  }
  // Big station clock (hands move with t).
  const cx = 640, cy = 210, r = 42;
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 4; ctx.stroke();
  const minA = (t * 0.002) % (Math.PI * 2);
  const hrA = (t * 0.0002) % (Math.PI * 2);
  ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(hrA) * 22, cy - Math.cos(hrA) * 22); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(minA) * 34, cy - Math.cos(minA) * 34); ctx.stroke();
  // Benches.
  for (const bx of [120, 1000]) {
    ctx.fillStyle = '#3b2f2f';
    ctx.fillRect(bx, 470, 150, 12);
    ctx.fillRect(bx + 8, 482, 10, 40);
    ctx.fillRect(bx + 132, 482, 10, 40);
  }
  // Train every ~8 seconds (480 frames), headlight first.
  const cycle = (t % 480) / 480;
  if (cycle < 0.35) {
    const tx = -560 + cycle / 0.35 * (VIEW_W + 1120);
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(tx, 300, 560, 130);
    ctx.fillStyle = '#0ea5a5';
    ctx.fillRect(tx, 300, 560, 14);
    ctx.fillStyle = 'rgba(255,240,180,0.9)';
    for (let w = 0; w < 8; w++) ctx.fillRect(tx + 18 + w * 66, 330, 44, 40);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(tx + 560, 400, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,220,0.18)';
    ctx.beginPath(); ctx.moveTo(tx + 560, 400); ctx.lineTo(tx + 760, 340); ctx.lineTo(tx + 760, 460); ctx.closePath(); ctx.fill();
  }
}

// --- Rooftop: blinking antenna lights, a water tower, AC boxes, stars,
// and a slow distant plane. ---
function drawRooftopDecor(ctx, t) {
  // Distant skyline silhouette along the horizon + a haze band above it,
  // so the roof reads as high above the city instead of floating in a void.
  ctx.fillStyle = '#0a0f22';
  const skyline = [[0, 410, 130, 60], [130, 380, 110, 90], [240, 420, 90, 50], [330, 390, 120, 80], [450, 415, 100, 55], [550, 385, 130, 85], [680, 420, 90, 50], [770, 395, 120, 75], [890, 415, 110, 55], [1000, 390, 120, 80], [1120, 420, 160, 50]];
  for (const [bx, by, bw, bh] of skyline) ctx.fillRect(bx, by, bw, bh);
  for (let i = 0; i < 40; i++) {
    const wx = prand(i, 61) * VIEW_W;
    const wy = 395 + prand(i, 62) * 60;
    ctx.fillStyle = `rgba(255,${190 + Math.floor(prand(i, 63) * 50)},110,${0.25 + prand(i, 64) * 0.4})`;
    ctx.fillRect(wx, wy, 3, 4);
  }
  const haze = ctx.createLinearGradient(0, 370, 0, 470);
  haze.addColorStop(0, 'rgba(124,77,255,0)');
  haze.addColorStop(0.6, 'rgba(124,77,255,0.10)');
  haze.addColorStop(1, 'rgba(124,77,255,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 370, VIEW_W, 100);
  // Stars.
  for (let i = 0; i < 60; i++) {
    const sx = prand(i, 21) * VIEW_W;
    const sy = prand(i, 22) * 160;
    const tw = 0.3 + 0.7 * Math.abs(Math.sin(t * 0.03 + i));
    ctx.globalAlpha = tw;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
  // Distant plane crossing slowly.
  const px = (t * 0.35) % (VIEW_W + 120) - 60;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(px, 90, 26, 3);
  if (Math.sin(t * 0.4) > 0) {
    ctx.fillStyle = '#ff3355';
    ctx.beginPath(); ctx.arc(px + 13, 95, 3, 0, Math.PI * 2); ctx.fill();
  }
  // Water tower (left) + antenna masts with blinking red lights (right).
  ctx.fillStyle = '#131a30';
  ctx.fillRect(70, 300, 90, 130);
  ctx.beginPath(); ctx.ellipse(115, 295, 55, 26, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(90, 430, 12, 40);
  ctx.fillRect(140, 430, 12, 40);
  for (const mx of [980, 1150]) {
    ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(mx, 430); ctx.lineTo(mx, 190); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mx - 22, 300); ctx.lineTo(mx + 22, 300); ctx.stroke();
    const blink = Math.sin(t * 0.25 + mx) > 0 ? 1 : 0.15;
    ctx.globalAlpha = blink;
    ctx.fillStyle = '#ff3355';
    ctx.shadowColor = '#ff3355'; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(mx, 186, 6, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  }
  // AC boxes on the roof floor.
  for (const ax of [420, 760]) {
    ctx.fillStyle = '#1c2547';
    ctx.fillRect(ax, 540, 90, 80);
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 2;
    ctx.strokeRect(ax + 12, 556, 66, 40);
  }
}

// --- Gang Grafiti: brick wall, big bubble-letter tags, a laundry line,
// spray mist, and a cat on a crate. ---
function drawAlleyDecor(ctx, t) {
  // Brick courses.
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2;
  for (let y = 250; y < 430; y += 22) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(VIEW_W, y); ctx.stroke();
    for (let x = (y % 44 === 0 ? 0 : 30); x < VIEW_W; x += 60) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 22); ctx.stroke();
    }
  }
  // Bubble-letter graffiti tags.
  const tags = [
    { x: 120, y: 330, text: 'JALANAN', color: '#ff5c8a', size: 64 },
    { x: 700, y: 300, text: 'NEON', color: '#39ff88', size: 72 },
    { x: 980, y: 360, text: 'CREW', color: '#ffd23f', size: 56 },
  ];
  for (const g of tags) {
    ctx.save();
    ctx.font = `900 ${g.size}px Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 10; ctx.strokeStyle = '#0b0620';
    ctx.strokeText(g.text, g.x, g.y);
    ctx.fillStyle = g.color;
    ctx.shadowColor = g.color; ctx.shadowBlur = 18;
    ctx.fillText(g.text, g.x, g.y);
    ctx.restore();
  }
  // Laundry line swaying.
  ctx.strokeStyle = 'rgba(226,232,240,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(420, 250); ctx.quadraticCurveTo(640, 280, 860, 250); ctx.stroke();
  const clothes = ['#ff2e88', '#00e5ff', '#ffd23f', '#f8fafc'];
  for (let i = 0; i < 4; i++) {
    const cx = 470 + i * 100;
    const sway = Math.sin(t * 0.06 + i * 1.5) * 5;
    ctx.fillStyle = clothes[i];
    ctx.fillRect(cx + sway, 262, 44, 52);
  }
  // Spray mist puffs near the wall.
  for (let k = 0; k < 4; k++) {
    const mx = 300 + k * 260;
    const puff = (t * 0.5 + k * 90) % 200;
    ctx.globalAlpha = Math.max(0, 0.25 * (1 - puff / 200));
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath(); ctx.arc(mx, 380 - puff * 0.4, 6 + puff * 0.06, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Cat silhouette on a crate.
  ctx.fillStyle = '#0a0616';
  ctx.fillRect(1120, 560, 70, 60);
  ctx.beginPath(); ctx.arc(1155, 545, 14, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(1144, 535); ctx.lineTo(1148, 520); ctx.lineTo(1154, 534); ctx.fill();
  ctx.beginPath(); ctx.moveTo(1156, 534); ctx.lineTo(1162, 520); ctx.lineTo(1166, 535); ctx.fill();
}

// --- Tepi Sungai: wooden dock posts, drifting boats with lanterns,
// bobbing fishing lanterns, reeds swaying at the edges. ---
function drawRiverDecor(ctx, t) {
  // Wooden dock posts behind the fighters.
  ctx.fillStyle = '#3b2f2f';
  for (let i = 0; i < 9; i++) {
    const px = 60 + i * 150;
    ctx.fillRect(px, 430, 16, 90);
    ctx.beginPath(); ctx.arc(px + 8, 428, 10, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#2a2118';
  ctx.fillRect(0, 440, VIEW_W, 14);
  // Drifting boats with lanterns.
  for (let b = 0; b < 2; b++) {
    const bx = ((t * (0.25 + b * 0.15) + b * 700) % (VIEW_W + 320)) - 160;
    const by = 470 + b * 40;
    const bob = Math.sin(t * 0.05 + b * 2) * 3;
    ctx.fillStyle = '#4a3220';
    ctx.beginPath(); ctx.moveTo(bx, by + bob); ctx.lineTo(bx + 150, by + bob); ctx.lineTo(bx + 130, by + 22 + bob); ctx.lineTo(bx + 20, by + 22 + bob); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff9f1c';
    ctx.shadowColor = '#ff9f1c'; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(bx + 75, by - 12 + bob, 8, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
  // Bobbing fishing lanterns on the water line.
  for (let i = 0; i < 8; i++) {
    const lx = 100 + i * 150;
    const bob = Math.sin(t * 0.08 + i * 1.9) * 4;
    ctx.fillStyle = '#ffd23f';
    ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(lx, 500 + bob, 6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.shadowBlur = 0;
  // Reeds swaying at both edges.
  ctx.strokeStyle = '#14532d'; ctx.lineWidth = 4;
  for (let i = 0; i < 10; i++) {
    const rx = i < 5 ? 20 + i * 16 : VIEW_W - 20 - (i - 5) * 16;
    const sway = Math.sin(t * 0.07 + i) * 8;
    ctx.beginPath(); ctx.moveTo(rx, 620); ctx.quadraticCurveTo(rx + sway, 540, rx + sway * 1.6, 480); ctx.stroke();
  }
}

// River water replaces the street: shimmering bands + moon reflection.
function drawRiverWater(ctx, t) {
  const grad = ctx.createLinearGradient(0, GROUND_Y, 0, VIEW_H);
  grad.addColorStop(0, '#0e2f45');
  grad.addColorStop(1, '#06121f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, GROUND_Y, VIEW_W, VIEW_H - GROUND_Y);
  // Moon reflection column.
  for (let i = 0; i < 10; i++) {
    const w = 30 + Math.sin(t * 0.1 + i) * 14;
    ctx.fillStyle = `rgba(255,233,168,${0.10 - i * 0.008})`;
    ctx.fillRect(240 - w / 2, GROUND_Y + 6 + i * 9, w, 4);
  }
  // Shimmer lines drifting across the water.
  ctx.strokeStyle = 'rgba(126,240,224,0.25)'; ctx.lineWidth = 2;
  for (let i = 0; i < 14; i++) {
    const wy = GROUND_Y + 14 + prand(i, 31) * 70;
    const wx = (prand(i, 32) * VIEW_W + t * (0.4 + prand(i, 33))) % VIEW_W;
    ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + 40 + prand(i, 34) * 60, wy); ctx.stroke();
  }
  // Wooden dock edge the fighters stand on.
  ctx.fillStyle = '#3b2f2f';
  ctx.fillRect(0, GROUND_Y, VIEW_W, 8);
}
