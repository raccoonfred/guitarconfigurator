// Wood, pearl and tortoise drawn in code, so there are no image files to load.
// Each picture covers REGION in millimetres and is made once, then reused.

const SIZE = 256;
const table = new Float32Array(SIZE * SIZE);
let seed = 7;
for (let i = 0; i < table.length; i++) {
  seed = (seed * 16807) % 2147483647;
  table[i] = seed / 2147483647;
}
function noise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let u = x - xi;
  let v = y - yi;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = (yi & 255) * SIZE;
  const b = ((yi + 1) & 255) * SIZE;
  const i = xi & 255;
  const j = (xi + 1) & 255;
  const top = table[a + i] + (table[a + j] - table[a + i]) * u;
  return top + (table[b + i] + (table[b + j] - table[b + i]) * u - top) * v;
}
const cloud = (x, y) => noise(x, y) * 0.6 + noise(x * 2.1 + 9, y * 2.1 + 4) * 0.28 + noise(x * 4.3 + 3, y * 4.3 + 8) * 0.12;
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Growth rings and pores, light at 1. rings per mm, wander in mm. */
const grain = (x, y, rings, wander, pores) => {
  const yy = y + wander * (cloud(x * 0.004, y * 0.012 + 40) - 0.5) * 2;
  const ring = noise(3, yy * rings) * 0.6 + noise(x * 0.004, yy * rings * 2.7) * 0.4;
  const pore = noise(x * 0.09, y * 3.1);
  return clamp(ring * (1 - pores) + pore * pores);
};
const flame = (x, y) => {
  // Two sets of tiger stripes that fade in and out along the board.
  const lean = x + 9 * (cloud(x * 0.008, y * 0.03) - 0.5) + y * 0.1;
  const bend = 6 * noise(lean * 0.035, y * 0.012) + 1.2 * noise(lean * 0.2, y * 0.05);
  const band = Math.sin(lean * 0.78 + bend) * 0.65 + Math.sin(lean * 1.37 + bend * 1.6 + 2) * 0.35;
  return clamp(0.55 + 0.5 * band * (0.25 + 0.95 * noise(x * 0.022, y * 0.035 + 7)));
};
const quilt = (x, y) => {
  // Overlapping pillows: contour lines of a stretched cloud, softened.
  const f = noise(x * 0.05, y * 0.026) * 0.75 + noise(x * 0.11 + 40, y * 0.06 + 11) * 0.25;
  const pillow = 0.5 + 0.5 * Math.sin(f * 21);
  return clamp(0.12 + 0.88 * pillow ** 0.8);
};

// light and dark ends of each wood, and how to mix them at a point
const WOODS = {
  alder: ['#d9ae7d', '#b98655', (x, y) => grain(x, y, 0.07, 22, 0.22)],
  ash: ['#e6cfa4', '#a97f4e', (x, y) => clamp(1.25 * grain(x, y, 0.16, 34, 0.3) ** 0.7)],
  mahogany: ['#a9643c', '#74391f', (x, y) => grain(x, y, 0.1, 10, 0.5)],
  basswood: ['#e3cda6', '#cbae82', (x, y) => grain(x, y, 0.05, 20, 0.15)],
  korina: ['#dcb872', '#b48b48', (x, y) => grain(x, y, 0.09, 12, 0.42)],
  walnut: ['#8a6142', '#4a2e1d', (x, y) => grain(x, y, 0.09, 30, 0.35)],
  maple: ['#ecd3a4', '#d9b87f', (x, y) => clamp(0.25 + 0.75 * grain(x, y, 0.09, 14, 0.18))],
  roasted: ['#b67b45', '#875128', (x, y) => grain(x, y, 0.1, 14, 0.25)],
  wenge: ['#5f4632', '#241811', (x, y) => clamp((grain(x, y, 0.5, 5, 0.25) - 0.25) * 1.7)],
  rosewood: ['#6d4531', '#2e1a13', (x, y) => clamp(1.15 * grain(x, y, 0.22, 10, 0.45) - 0.08)],
  ebony: ['#2b2624', '#0f0d0d', (x, y) => grain(x, y, 0.2, 5, 0.5)],
  pauferro: ['#8a5f43', '#4d3022', (x, y) => clamp(1.1 * grain(x, y, 0.2, 10, 0.4))],
  flame: ['#f0d6a2', '#b98a4c', (x, y) => clamp(flame(x, Math.abs(y)) * 0.85 + 0.15 * grain(x, Math.abs(y), 0.12, 14, 0.4))],
  quilt: ['#f2d9a6', '#b58648', (x, y) => clamp(quilt(x, Math.abs(y)) * 0.88 + 0.12 * grain(x, Math.abs(y), 0.12, 14, 0.4))],
  spalted: ['#ecd7ae', '#3a2a1f', (x, y) => {
    const f = cloud(x * 0.011, Math.abs(y) * 0.02 + 12);
    const line = Math.min(Math.abs(f - 0.46), Math.abs(f - 0.56) * 1.3, Math.abs(f - 0.38));
    return clamp((0.62 + 0.38 * grain(x, y, 0.09, 14, 0.2)) * clamp(0.12 + line * 95) - (f > 0.46 && f < 0.56 ? 0.16 : 0));
  }],
  burl: ['#dcae72', '#6b3f1f', (x, y) => {
    const yy = Math.abs(y);
    const wx = x + 46 * cloud(x * 0.02, yy * 0.02);
    const wy = yy + 46 * cloud(x * 0.02 + 50, yy * 0.02 + 9);
    const eye = noise(wx * 0.13, wy * 0.13);
    return clamp(0.2 + 0.75 * cloud(wx * 0.06, wy * 0.06) + 0.35 * noise(wx * 0.4, wy * 0.4) - 0.2 - (eye > 0.82 ? (eye - 0.82) * 4 : 0));
  }],
};
export const woodColor = (name) => WOODS[name][0];

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const BODY_REGION = [-250, -215, 600, 430];
export const NECK_REGION = [0, -64, 1024, 128];

const made = new Map();
function picture(key, [x0, y0, w, h], perMm, paint) {
  if (!made.has(key)) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * perMm);
    canvas.height = Math.round(h * perMm);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(canvas.width, canvas.height);
    const px = new Uint32Array(img.data.buffer);
    for (let j = 0, k = 0; j < canvas.height; j++) {
      const y = y0 + (j + 0.5) / perMm;
      for (let i = 0; i < canvas.width; i++, k++) px[k] = paint(x0 + (i + 0.5) / perMm, y);
    }
    ctx.putImageData(img, 0, 0);
    made.set(key, canvas);
  }
  return made.get(key);
}
const ramp = (light, dark) => {
  const [a, b] = [rgb(light), rgb(dark)];
  return Uint32Array.from({ length: 256 }, (_, i) => {
    const [r, g, bl] = a.map((v, c) => Math.round(b[c] + ((v - b[c]) * i) / 255));
    return (255 << 24) | (bl << 16) | (g << 8) | r;
  });
};

/**
 * Wood over a region. pale gives a grey version to be tinted by a transparent
 * colour; stripe names a second wood for the middle of a neck-through body.
 */
export function woodPicture(name, { pale = false, stripe = null, region = BODY_REGION } = {}) {
  const [light, dark, at] = WOODS[name];
  const tone = pale ? ['#ffffff', { walnut: '#5a5a5a', spalted: '#3c3c3c', burl: '#5c5c5c', ash: '#8d8d8d', quilt: '#8c8c8c', flame: '#a2a2a2' }[name] ?? '#b4b4b4'] : [light, dark];
  const main = ramp(...tone);
  const mid = stripe && ramp(WOODS[stripe][0], WOODS[stripe][1]);
  const line = ramp('#3c2618', '#3c2618')[0];
  return picture(`${name} ${pale} ${stripe} ${region}`, region, region === BODY_REGION ? 1.7 : 2, (x, y) => {
    if (mid && Math.abs(y) < 31) return Math.abs(y) > 28.5 ? line : mid[(WOODS[stripe][2](x + 300, y) * 255) | 0];
    return main[(at(x, y) * 255) | 0];
  });
}

export function pearlPicture(kind) {
  return picture(`pearl ${kind}`, [0, 0, 128, 128], 4, (x, y) => {
    const a = cloud(x * 0.12, y * 0.12);
    const b = cloud(x * 0.3 + 20 * a, y * 0.2 + 9);
    const f = 0.5 + 0.5 * Math.sin(b * 22 + a * 8);
    const [r, g, bl] = kind === 'abalone'
      ? [40 + 150 * b * f + 60 * a, 120 + 90 * f, 110 + 110 * a + 30 * (1 - f)]
      : [214 + 38 * f, 216 + 34 * b + 6 * f, 208 + 44 * (1 - f * 0.6)];
    return (255 << 24) | (Math.min(255, bl) << 16) | (Math.min(255, g) << 8) | Math.min(255, r);
  });
}

export function tortoisePicture() {
  const tone = ramp('#8f3417', '#1e0a07');
  return picture('tortoise', BODY_REGION, 1.2, (x, y) => tone[(clamp((cloud(x * 0.11 + 4 * cloud(x * 0.05, y * 0.05), y * 0.14) - 0.38) * 3.6) * 255) | 0]);
}
