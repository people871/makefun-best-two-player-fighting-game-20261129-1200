// JALANAN NEON — sprites.js
// Loads the generated sprite sheets (game/img/*.webp, all original fictional
// characters) and slices them into per-fighter canvases. Stance sheets are
// shot on a green screen, so the loader chroma-keys the green to transparent
// at load time; portraits keep their dark background and are used as-is.
// Everything here runs in the browser at load; if any image fails to load,
// loadSprites() resolves to null and the game falls back to its procedural
// vector fighters (see render.js) — the game never breaks on a missing file.
const STANCE_CELLS = {
  udin:     { sheet: 'stance-pria',   x: 6,   y: 6,   w: 788, h: 788 },
  asep:     { sheet: 'stance-pria',   x: 806, y: 6,   w: 788, h: 788 },
  joko:     { sheet: 'stance-pria',   x: 6,   y: 806, w: 788, h: 788 },
  agus:     { sheet: 'stance-pria',   x: 806, y: 806, w: 788, h: 788 },
  siti:     { sheet: 'stance-wanita', x: 6,   y: 6,   w: 788, h: 788 },
  bela:     { sheet: 'stance-wanita', x: 806, y: 6,   w: 788, h: 788 },
  laila:    { sheet: 'stance-wanita', x: 6,   y: 806, w: 788, h: 788 },
  andriana: { sheet: 'stance-wanita', x: 806, y: 806, w: 788, h: 788 },
};

// Portraits sheet: 4x2 grid of 552x552 cells (4 px inset each side).
const PORTRAIT_CELLS = {
  udin: [4, 4], asep: [564, 4], joko: [1124, 4], agus: [1684, 4],
  siti: [4, 564], bela: [564, 564], laila: [1124, 564], andriana: [1684, 564],
};

// Fighters whose generated stance is cut at the feet (see assets-upgrade/
// INTEGRATION.md §3): draw them sunk a little lower so the cut edge hides
// behind the foreground floor lip (game.js draws it when sprites are on).
export const SPRITE_SINK = { asep: 16, agus: 16, siti: 16, laila: 16, andriana: 16 };

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('sprite load failed: ' + src));
    img.src = src;
  });
}

function sliceToCanvas(img, sx, sy, sw, sh) {
  const c = document.createElement('canvas');
  c.width = sw; c.height = sh;
  c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return c;
}

// Green-screen removal: the generated green varies (0,244..253, 0..3), so
// key on "green dominant" rather than one exact shade. The neon rim light
// (cyan/magenta) is never green-dominant, so it survives. A 1-px fringe is
// softened by also fading pixels that are only weakly green-dominant.
function keyOutGreen(canvas) {
  const ctx = canvas.getContext('2d');
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const p = img.data;
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i], g = p[i + 1], b = p[i + 2];
    const dom = g - Math.max(r, b);
    if (g > 150 && dom > 70) p[i + 3] = 0;
    else if (g > 120 && dom > 35) p[i + 3] = Math.round(p[i + 3] * 0.45);
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export async function loadSprites() {
  const [pria, wanita, portraitsImg, bg] = await Promise.all([
    loadImage('img/stance-pria.webp'),
    loadImage('img/stance-wanita.webp'),
    loadImage('img/portraits.webp'),
    loadImage('img/bg-jalanan-neon.webp'),
  ]);
  const sheets = { 'stance-pria': pria, 'stance-wanita': wanita };
  const out = { fighters: {}, fightersTint: {}, fightersFlash: {}, portraits: {}, bgNeon: bg };
  for (const [name, cell] of Object.entries(STANCE_CELLS)) {
    const base = keyOutGreen(sliceToCanvas(sheets[cell.sheet], cell.x, cell.y, cell.w, cell.h));
    out.fighters[name] = base;
    // Pre-tinted copies for the hit state (red) and the hit flash (white),
    // made once at load so the per-frame draw stays a single drawImage.
    out.fightersTint[name] = tintCanvas(base, 'rgba(255,51,85,0.28)');
    out.fightersFlash[name] = tintCanvas(base, 'rgba(255,255,255,0.75)');
  }
  for (const [name, [px, py]] of Object.entries(PORTRAIT_CELLS)) {
    out.portraits[name] = sliceToCanvas(portraitsImg, px, py, 552, 552);
  }
  return out;
}

// Overlay a translucent colour over the sprite's opaque pixels only.
function tintCanvas(src, colour) {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const x = c.getContext('2d');
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = 'source-atop';
  x.fillStyle = colour;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}
