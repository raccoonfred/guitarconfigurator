// Draws the same model as a plain SVG picture of the front or the back. Used on
// devices without 3D, while 3D loads, and for the small pictures on the options.
import { toPath, rect, n, bounds } from './geometry.js';
import { buildModel } from './model.js';
import { DEFAULTS } from './catalog.js';
import { woodPicture, pearlPicture, tortoisePicture, BODY_REGION, NECK_REGION } from './textures.js';

const urls = new WeakMap();
const url = (canvas) => {
  if (!urls.has(canvas)) urls.set(canvas, canvas.toDataURL('image/jpeg', 0.85));
  return urls.get(canvas);
};
const shade = (hex, k) => `#${[1, 3, 5].map((i) => {
  const v = parseInt(hex.slice(i, i + 2), 16);
  return Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k).toString(16).padStart(2, '0');
}).join('')}`;

let serial = 0;

export function flatSVG(model, box, { side = 'front', left = false, small = false } = {}) {
  const id = `f${++serial}`;
  const defs = new Map();
  const define = (key, make) => {
    if (!defs.has(key)) defs.set(key, [`${id}-${defs.size}`, make]);
    return `url(#${defs.get(key)[0]})`;
  };
  const picture = (canvas, [x, y, w, h]) => define(canvas, (i) =>
    `<pattern id="${i}" patternUnits="userSpaceOnUse" x="${x}" y="${y}" width="${w}" height="${h}"><image href="${url(canvas)}" width="${w}" height="${h}" preserveAspectRatio="none"/></pattern>`);
  const shine = (color, round) => define(`${color} ${round}`, (i) => (round
    ? `<radialGradient id="${i}" cx=".38" cy=".3" r=".75"><stop offset="0" stop-color="${shade(color, 0.7)}"/><stop offset=".45" stop-color="${color}"/><stop offset="1" stop-color="${shade(color, -0.5)}"/></radialGradient>`
    : `<linearGradient id="${i}" x2=".25" y2="1"><stop offset="0" stop-color="${shade(color, 0.55)}"/><stop offset=".4" stop-color="${color}"/><stop offset=".55" stop-color="${shade(color, 0.35)}"/><stop offset="1" stop-color="${shade(color, -0.35)}"/></linearGradient>`));
  const paint = (mat, round) => {
    if (mat.kind === 'metal') return shine(mat.color, round);
    if (mat.kind === 'wood') return small ? '#c99a62' : picture(woodPicture(mat.wood, { region: NECK_REGION }), NECK_REGION);
    if (mat.kind === 'pearl' || mat.kind === 'abalone') return picture(pearlPicture(mat.kind), [0, 0, 128, 128]);
    if (mat.pattern === 'tortoise') return picture(tortoisePicture(), BODY_REGION);
    if (mat.kind === 'headface') return mat.match ? mat.body.color ?? '#c99a62' : '#141416';
    return round && mat.kind === 'plastic' ? shine(mat.color, true) : mat.color;
  };
  const back = side === 'back';

  const place = (s) => {
    const f = model.frames[s.frame];
    const dx = s.frame === 'head' ? f.at[0] : 0;
    // The neck's slight tilt would confuse the stacking order, so it is ignored here.
    const base = { body: 0, neck: model.nutZ + 9, head: model.nutZ + 3 }[s.frame];
    const z = (x, h) => base + h;
    return { dx, z };
  };
  const items = model.solids.map((s) => {
    const { dx, z } = place(s);
    let lo;
    let hi;
    let draw;
    const path = (pts) => toPath(dx ? pts.map(([x, y]) => [x + dx, y]) : pts);
    if (s.type === 'body') {
      [lo, hi] = [-s.thick, -0.2];
      draw = () => drawBody(s);
    } else if (s.type === 'slab' || s.type === 'overlay' || s.type === 'inlay') {
      const x = s.pts[0][0];
      [lo, hi] = s.type === 'slab' ? [z(x, s.z0), z(x, s.z1)] : s.type === 'inlay' ? [z(x, s.top), z(x, s.top + 0.1)] : [0, s.lift];
      draw = () => {
        const d = path(s.pts);
        const tall = s.type === 'slab' && hi - lo > 1.5 && !small;
        return `${tall ? `<path d="${d}" transform="translate(1.6 2.6)" fill="#000" opacity=".25"/>` : ''}<path d="${d}" fill="${paint(s.mat)}"${s.type === 'slab' ? ' stroke="#000" stroke-opacity=".35" stroke-width=".5"' : ''}/>`;
      };
    } else if (s.type === 'turn') {
      const r = Math.max(...s.profile.map((p) => p[0]));
      const h = Math.max(...s.profile.map((p) => p[1]));
      const [x, y, base] = s.at;
      [lo, hi] = s.down ? [z(x, base - h), z(x, base)] : [z(x, base), z(x, base + h)];
      const cap = s.profile.filter((p) => p[1] > h * 0.7).reduce((m, p) => Math.max(m, p[0]), 0);
      draw = () => `${h > 3 && !small ? `<circle cx="${n(x + dx + 2)}" cy="${n(y + 3)}" r="${r}" fill="#000" opacity=".28"/>` : ''}<circle cx="${n(x + dx)}" cy="${n(y)}" r="${r}" fill="${paint(s.mat, true)}"/>${h > 8 ? `<circle cx="${n(x + dx)}" cy="${n(y)}" r="${n(cap)}" fill="${paint(s.mat)}" stroke="#000" stroke-opacity=".3" stroke-width=".4"/>` : ''}`;
    } else if (s.type === 'rod') {
      lo = Math.min(...s.path.map((p) => p[2])) - s.r;
      hi = Math.max(...s.path.map((p) => p[2])) + s.r;
      if (s.part === 'strings') hi = 16;
      if (s.part === 'tuners') [lo, hi] = [-15, -14];
      const line = (w, color, extra = '') => `<polyline points="${s.path.map((p) => `${n(p[0])},${n(p[1])}`).join(' ')}" fill="none" stroke="${color}" stroke-width="${n(w)}" stroke-linejoin="round" ${extra}/>`;
      const c = s.mat.color;
      draw = () => (s.capped && s.r > 5 && s.part !== 'bridge' ? line(s.r * 2, c, 'stroke-opacity=".9"') : s.r > 1 ? line(s.r * 2, shade(c, -0.45)) + line(s.r * 1.5, c) + line(s.r * 0.5, shade(c, 0.6)) : line(s.r * 2, shade(c, -0.1)));
    } else if (s.type === 'neck' || s.type === 'board') {
      const end = s.type === 'neck' && back ? s.to + 26 : s.to;
      const pts = [[s.from, -s.ends[0]], [s.to, -s.ends[1]], [end, -s.ends[1]], [end, s.ends[1]], [s.to, s.ends[1]], [s.from, s.ends[0]]];
      [lo, hi] = s.type === 'neck' ? [z(300, s.top - s.depth), z(300, s.top)] : [z(300, s.top - s.thick), z(300, s.top)];
      if (s.type === 'neck' && back) lo -= 6;
      draw = () => `<path d="${toPath(pts)}" fill="${paint(s.mat)}"/>${s.binding ? `<path d="M${s.from} ${-s.ends[0] + 0.9}L${s.to} ${-s.ends[1] + 0.9}M${s.from} ${s.ends[0] - 0.9}L${s.to} ${s.ends[1] - 0.9}" stroke="${s.binding}" stroke-width="1.8"/>` : ''}${back && !small ? `<path d="${toPath(pts)}" fill="${roundShade()}"/>` : ''}`;
    } else if (s.type === 'fret') {
      [lo, hi] = [z(s.x, s.top), z(s.x, s.top + 1)];
      draw = () => `<path d="M${n(s.x)} ${n(-s.half)}V${n(s.half)}" stroke="${shade(s.mat.color, -0.35)}" stroke-width="${s.wide}"/><path d="M${n(s.x)} ${n(-s.half)}V${n(s.half)}" stroke="${shade(s.mat.color, 0.5)}" stroke-width="${s.wide * 0.4}"/>`;
    }
    return { depth: back ? -lo : hi, draw };
  });
  const roundShade = () => define('round', (i) => `<linearGradient id="${i}" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset=".5" stop-opacity="0"/><stop offset="1" stop-opacity=".45"/></linearGradient>`);

  function drawBody(b) {
    const d = toPath(b.pts);
    if (small) return `<path d="${d}" fill="currentColor" stroke="none"/>`;
    const clip = define('clip', (i) => `<clipPath id="${i}"><path d="${d}"/></clipPath>`);
    const soft = (dev) => define(`blur ${dev}`, (i) => `<filter id="${i}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${dev}"/></filter>`);
    const seen = ['natural', 'stain', 'burst'].includes(b.finish);
    const wood = back || b.topWood === 'none' ? b.bodyWood : b.topWood;
    const base = seen
      ? `<path d="${d}" fill="${picture(woodPicture(wood, { pale: b.finish !== 'natural', stripe: b.finish === 'natural' ? b.through : null }), BODY_REGION)}"/>${b.color ? `<path d="${d}" fill="${b.color}" style="mix-blend-mode:multiply"/>` : ''}`
      : `<path d="${d}" fill="${b.color}"/>`;
    return `<g clip-path="${clip}" style="isolation:isolate">${base}
      ${b.finish === 'burst' ? `<path d="${d}" fill="none" stroke="${b.edge}" stroke-width="62" filter="${soft(13)}"/>` : ''}
      <path d="${d}" transform="translate(5 7)" fill="none" stroke="#fff" stroke-opacity="${b.sheen === 'gloss' ? 0.55 : 0.25}" stroke-width="7" filter="${soft(4)}"/>
      <path d="${d}" transform="translate(-4 -5)" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="8" filter="${soft(4)}"/>
      ${b.binding && !back ? `<path d="${d}" fill="none" stroke="${b.binding}" stroke-width="5.6"/>` : ''}</g>`;
  }

  const body = items.sort((a, b) => a.depth - b.depth).map((i) => i.draw()).join('');
  const heads = [...defs.values()].map(([i, make]) => make(i)).join('');
  const [x, y, w, h] = box;
  // The back is seen from behind, and a left-handed guitar is a mirror image.
  const mirror = back !== left;
  const view = mirror ? [-x - w / 2, y - h / 2, w, h] : [x - w / 2, y - h / 2, w, h];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view.map(n).join(' ')}" preserveAspectRatio="xMidYMid meet"><defs>${heads}</defs><g${mirror ? ' transform="scale(-1 1)"' : ''}>${body}</g></svg>`;
}

// --- option pictures ------------------------------------------------------------------
const PLAIN = { ...DEFAULTS, shape: 'singlecut', guard: 'none', pickupNeck: 'none', pickupMiddle: 'none', pickupBridge: 'none', pots: 'v', selector: 'none', joint: 'set', jack: 'side', bridge: 'hardtail', color: 'black' };
const THUMBS = {
  shape: (v) => [{ shape: v, chamber: 'solid' }, ['body']],
  headstock: (v) => [{ headstock: v }, ['head', 'tuners']],
  inlay: (v) => [{ inlay: v, inlayMaterial: 'pearl' }, ['board', 'inlay'], [330, 0, 200, 70]],
  tuners: (v) => [{ tuners: v }, ['head', 'tuners'], [648 + 3 + 87, -30, 27, 62], 'back'],
  tunerButton: (v) => [{ tunerButton: v, tuners: 'sealed' }, ['tuners'], [648 + 3 + 90, -46, 25, 24]],
  pickupBridge: (v) => [{ pickupBridge: 'none', pickupMiddle: v }, ['pickupMiddle']],
  knob: (v) => [{ knob: v, knobColor: 'black' }, ['knobs']],
  bridge: (v) => [{ bridge: v, nut: v === 'locking' ? 'locking' : 'bone' }, ['bridge', 'strings'], [-14, 0, v === 'plate' ? 150 : 124, 112]],
};
THUMBS.pickupMiddle = THUMBS.pickupNeck = THUMBS.pickupBridge;

const thumbs = new Map();
export const hasThumb = (field) => field in THUMBS;
export function thumb(field, value) {
  const key = `${THUMBS[field].name || field} ${value}`;
  if (!thumbs.has(key)) {
    const [set, parts, box, side] = THUMBS[field](value);
    const model = buildModel({ ...PLAIN, ...set });
    model.solids = model.solids.filter((s) => parts.includes(s.part));
    let area = box;
    if (!area) {
      const pts = model.solids.flatMap((s) => {
        const dx = s.frame === 'head' ? model.frames.head.at[0] : 0;
        const flat = s.pts ?? (s.path ? s.path.flatMap(([x, y]) => [[x - s.r, y - s.r], [x + s.r, y + s.r]]) : rect(s.at[0], s.at[1], ...Array(2).fill(2 * Math.max(...s.profile.map((p) => p[0])))));
        return flat.map(([x, y]) => [x + dx, y]);
      });
      const [x0, y0, x1, y1] = pts.length ? bounds(pts) : [-1, -1, 1, 1];
      const pad = (x1 - x0) * 0.06 + 2;
      area = [(x0 + x1) / 2, (y0 + y1) / 2, x1 - x0 + pad, y1 - y0 + pad];
    }
    thumbs.set(key, flatSVG(model, area, { side, small: true }));
  }
  return thumbs.get(key);
}
