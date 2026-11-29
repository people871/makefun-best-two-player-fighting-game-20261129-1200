// JALANAN NEON — sprites.js (visual fix pass, 2026-11-29)
// Loads the pre-trimmed transparent fighter sprites (game/img/f-<id>.webp,
// prepared by tools/prep_sprites.py: chroma-keyed with a smooth alpha ramp
// + despill, trimmed to the content bbox so the feet land exactly at the
// bottom of the image — no SPRITE_SINK hack anymore) and precomputes the
// per-frame variants the renderer needs:
//   cool / warm — night-graded copies so the studio-lit art matches the
//     arena's light (cool purple night vs warm lantern night, per config);
//   tint / flash — red hit-tint and white hit-flash, built on the cool grade;
//   refl — vertically flipped, squashed copy with a baked-in vertical fade,
//     drawn on wet streets / river / puddles.
// Portraits are sliced from portraits.webp (4x2 grid, 552x552 cells, 4 px
// inset). Background photo is bg-jalanan-neon.webp (Jalanan Neon arena).
// Everything is same-origin; no external requests. If the portraits or the
// background fail to load, loadSprites() rejects and main.js falls back to
// the procedural vector fighters — the game never breaks on a missing file.
// A single missing fighter sprite only drops that fighter to procedural.
const FIGHTER_IDS = ['udin', 'asep', 'joko', 'agus', 'siti', 'bela', 'laila', 'andriana'];

// Portraits sheet: 4x2 grid, 560 px pitch, 552x552 cells (4 px inset).
const PORTRAIT_CELLS = {
  udin: [4, 4], asep: [564, 4], joko: [1124, 4], agus: [1684, 4],
  siti: [4, 564], bela: [564, 564], laila: [1124, 564], andriana: [1684, 564],
};

// Night grades: a multiply tint that pulls the studio-lit sprite into the
// night scene. Cool = purple-blue night (Jalanan Neon, Stasiun, Rooftop,
// Sungai); warm = lantern-orange night (Pasar Malam, Gang Grafiti).
const GRADES = {
  cool: 'rgba(112,84,205,0.30)',
  warm: 'rgba(190,110,52,0.28)',
};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('sprite load failed: ' + src));
    img.src = src;
  });
}

function loadImageSoft(src) {
  return loadImage(src).catch(() => null);
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Multiply-tint the source into the night grade. NOTE: a 'multiply' fill
// also writes alpha into transparent pixels (the whole bounding box would
// come out as a tinted rectangle behind the fighter), so the original
// alpha mask is restored with 'destination-in' afterwards.
function gradeCanvas(src, tint) {
  const c = makeCanvas(src.naturalWidth, src.naturalHeight);
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = tint;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(src, 0, 0);
  return c;
}

// Overlay a translucent colour over the sprite's opaque pixels only.
function tintCanvas(src, colour, alpha) {
  const c = makeCanvas(src.width, src.height);
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = alpha;
  g.fillStyle = colour;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

// Wet-floor reflection: flipped, squashed to 42% height, alpha fading from
// 0.20 at the top (touching the feet) to 0 at the bottom.
function reflectionCanvas(src) {
  const w = src.width, h = Math.round(src.height * 0.42);
  const c = makeCanvas(w, h);
  const g = c.getContext('2d');
  g.save();
  g.translate(0, h);
  g.scale(1, -h / src.height);
  g.globalAlpha = 0.20;
  g.drawImage(src, 0, 0);
  g.restore();
  g.globalCompositeOperation = 'destination-in';
  const fade = g.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, w, h);
  return c;
}

function sliceToCanvas(img, sx, sy, sw, sh) {
  const c = makeCanvas(sw, sh);
  c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return c;
}

export async function loadSprites() {
  const fighterImgs = await Promise.all(
    FIGHTER_IDS.map((id) => loadImageSoft('img/f-' + id + '.webp')),
  );
  const [portraitsImg, bg] = await Promise.all([
    loadImage('img/portraits.webp'),
    loadImage('img/bg-jalanan-neon.webp'),
  ]);
  const out = { fighters: {}, portraits: {}, bgNeon: bg };
  fighterImgs.forEach((img, i) => {
    if (!img) return;
    const id = FIGHTER_IDS[i];
    const cool = gradeCanvas(img, GRADES.cool);
    const warm = gradeCanvas(img, GRADES.warm);
    out.fighters[id] = {
      w: img.naturalWidth, h: img.naturalHeight,
      cool, warm,
      tint: tintCanvas(cool, '#ff2a1a', 0.35),
      flash: tintCanvas(cool, '#ffffff', 0.85),
      refl: reflectionCanvas(cool),
    };
  });
  for (const [name, [px, py]] of Object.entries(PORTRAIT_CELLS)) {
    out.portraits[name] = sliceToCanvas(portraitsImg, px, py, 552, 552);
  }
  return out;
}
