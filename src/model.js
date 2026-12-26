// Turns a design into a list of plain solids that both renderers draw, so the
// 3D view and the flat pictures can never disagree.
//
// Millimetres. x runs along the strings (saddles at 0, nut at the scale
// length), y across them (bass side negative), z out of the face of the body.
//
// Solids: slab  { pts, z0, z1, bevel }     an outline with thickness
//         turn  { at, profile, facets }    a lathe shape of [radius, height] pairs
//         rod   { path, r }                a round bar through points
//         body, neck, board, fret, inlay   special shapes, see render3d.js
// `frame` names the tilted plane a solid sits in: body, neck or head.
import { option } from './catalog.js';
import { BODIES, HEADSTOCKS } from './shapes.js';
import { rect, place, rounded, contour, depthIn, bounds, edgeAt as findEdge } from './geometry.js';

const RAD = Math.PI / 180;
const BOARD_THICK = 6;
const FRET_GAP = 3; // strings above the fretboard surface

export const metal = (color) => ({ kind: 'metal', color });
export const plastic = (color) => ({ kind: 'plastic', color });
const wood = (name) => ({ kind: 'wood', wood: name });
const DARK = { kind: 'dark', color: '#09090a' };

export const hex = (field, id) => option(field, id)?.color ?? `#${id.slice(1)}`;

const BRIDGE_HEIGHT = { hardtail: 12, trem6: 12, trem2: 12, locking: 13, plate: 12, wrap: 16, stopbar: 17.5, through: 17.5, vibrato: 17.5 };
const PROFILES = { slimc: [19, 2.1], c: [21, 2.2], v: [22.5, 1.55], u: [24, 2.8], d: [20, 3] };
const RADII = { r7: [184, 184], r9: [241, 241], r12: [305, 305], r16: [406, 406], compound: [406, 254] };

const memo = new Map();
const once = (key, make) => {
  if (!memo.has(key)) memo.set(key, make());
  return memo.get(key);
};

const edgeAt = (pts, deg) => once(`edge ${pts.length} ${pts[5]} ${deg}`, () => findEdge(pts, deg));

/** Pickguard outline: the rough area, kept 6 mm inside the body edge. */
function guardOutline(shape) {
  return once(`guard ${shape}`, () => {
    const { outline, guard } = BODIES[shape];
    return contour((x, y) => Math.min(depthIn(outline, x, y) - 6, depthIn(guard, x, y)), bounds(outline));
  });
}

const FHOLE = once('fhole', () => {
  // A slim S with a round eye at each end.
  const spine = (t) => [t * 52, -9 * Math.sin(t * 2.4)];
  return contour((x, y) => {
    let d = -Infinity;
    for (let t = -1; t <= 1; t += 0.05) {
      const [sx, sy] = spine(t);
      d = Math.max(d, 4.6 - 2.2 * t * t - Math.hypot(x - sx, y - sy));
    }
    for (const t of [-1, 1]) {
      const [sx, sy] = spine(t);
      d = Math.max(d, 6 - Math.hypot(x - sx, y - sy + 3.5 * t));
    }
    return d;
  }, [-66, -24, 66, 24], 1);
});

/** How far the front of the body drops below its centre plane at a point. */
export function frontDrop(body, x, y, depth) {
  let drop = 0;
  if (depth < body.round) drop += body.round - Math.sqrt(Math.max(0, body.round ** 2 - (body.round - depth) ** 2));
  if (body.arch) {
    const t = Math.min(1, Math.max(0, (depth - 6) / 52));
    drop += body.arch * (1 - t * t * (3 - 2 * t));
  }
  if (body.contour) drop += slope(x * -0.5 + y * -0.87 - 128, 0.42);
  return drop;
}
export function backDrop(body, x, y, depth) {
  let drop = 0;
  if (depth < body.round) drop += body.round - Math.sqrt(Math.max(0, body.round ** 2 - (body.round - depth) ** 2));
  if (body.arch && body.thick === 48) {
    const t = Math.min(1, Math.max(0, (depth - 6) / 52));
    drop += 6 * (1 - t * t * (3 - 2 * t));
  }
  if (body.contour) drop += slope(-y - 78, 0.4) * Math.exp(-(((x - 78) / 78) ** 2));
  return drop;
}
// A ramp with a soft start.
const slope = (d, k) => (d < -12 ? 0 : d < 12 ? (k * (d + 12) ** 2) / 48 : k * d);

const FRET_MARKS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];

export function buildModel(s) {
  const N = option('stringCount', s.stringCount).count;
  const S = option('scale', s.scale).mm;
  const fretCount = option('frets', s.frets).count;
  const body = BODIES[s.shape];
  const hw = metal(hex('hardware', s.hardware));
  const solids = [];
  let part = '';
  const add = (type, mat, props, frame = 'body') => solids.push({ part, type, mat, frame, ...props });
  const slab = (mat, pts, z0, z1, bevel = 0.6, frame) => add('slab', mat, { pts, z0, z1, bevel }, frame);
  const turn = (mat, x, y, z, profile, extra, frame) => add('turn', mat, { at: [x, y, z], profile, ...extra }, frame);
  const rod = (mat, path, r, extra) => add('rod', mat, { path, r, ...extra });
  const screw = (x, y, z, r = 2.6, frame, down) => turn(hw, x, y, z, [[0, 0], [r, 0], [r, 0.5], [r * 0.6, 1.1], [0, 1.2]], { down }, frame);

  // --- set-out ---------------------------------------------------------------
  const nutHalf = { 6: 21.5, 7: 24, 8: 27.5 }[N]; // 43, 48 and 55 mm nuts
  const nutSpan = nutHalf - 4;
  const saddleSpan = (N - 1) * 5.25; // 10.5 mm string spacing
  const strings = Array.from({ length: N }, (_, i) => (2 * i) / (N - 1) - 1);
  const fretX = (k) => S * 2 ** (-k / 12);
  const boardEnd = fretX(fretCount) - 5;
  const spanAt = (x) => saddleSpan + ((nutSpan - saddleSpan) * x) / S;
  const halfAt = (x) => spanAt(x) + 4;
  const bridgeZ = BRIDGE_HEIGHT[s.bridge];
  // The neck tips back just enough for the strings to clear both board and bridge.
  const tilt = Math.atan((bridgeZ - 11.6) / boardEnd);
  const [endR, nutR] = RADII[s.radius];
  const radiusAt = (x) => endR + ((nutR - endR) * (x - boardEnd)) / (S - boardEnd);

  const kind = s.headstock.replace('Reverse', '');
  const reversed = s.headstock.endsWith('Reverse');
  const head = HEADSTOCKS[kind];
  const headTilt = tilt + (head.angled ? 11 * RAD : 0);
  const frames = { body: { at: [0, 0, 0], tilt: 0 }, neck: { at: [0, 0, bridgeZ], tilt } };
  const world = (frame, [x, y, z]) => {
    const { at, tilt: a } = frames[frame];
    return [at[0] + x * Math.cos(a) + z * Math.sin(a), at[1] + y, at[2] - x * Math.sin(a) + z * Math.cos(a)];
  };
  frames.head = { at: world('neck', [S + 3, 0, head.angled ? -FRET_GAP - 3 : -FRET_GAP - 6]), tilt: headTilt };

  // --- body ------------------------------------------------------------------
  part = 'body';
  add('body', { kind: 'finish' }, {
    shape: s.shape, pts: body.outline, thick: body.thick, round: s.binding === 'none' ? body.round : Math.min(body.round, 2),
    arch: body.arch, contour: body.contour, bodyWood: s.bodyWood, topWood: s.topWood, finish: s.finish,
    color: s.finish === 'natural' ? null : hex('color', s.color), edge: hex('edge', s.edge), sheen: s.sheen,
    binding: s.binding === 'none' ? null : hex('binding', s.binding), through: s.joint === 'through' ? s.neckWood : null,
  });
  if (s.chamber === 'fhole') {
    for (const [x, y, flip] of body.fholes) {
      const pts = flip ? FHOLE.map(([a, b]) => [a, -b]).reverse() : FHOLE;
      add('overlay', DARK, { pts: place(pts, x, y, flip ? 8 : -8), lift: 0.9, surface: { arch: body.arch, contour: body.contour, outline: body.outline } });
    }
  }
  const faceAt = (x, y) => -frontDrop({ ...body, round: 0 }, x, y, depthIn(body.outline, x, y));

  part = 'guard';
  const guard = s.guard !== 'none' ? guardOutline(s.shape) : null;
  const raised = guard && body.arch ? 3 : 0;
  if (guard) {
    const color = hex('guard', s.guard);
    const top = s.guard === 'gold' ? metal(color) : s.guard === 'pearl' ? { kind: 'pearl', color } : { ...plastic(color), pattern: s.guard === 'tortoise' ? 'tortoise' : undefined };
    slab({ ...top, side: s.guard === 'gold' ? color : ['black', 'tortoise'].includes(s.guard) ? '#e9e6dc' : '#8d8d88' }, guard, raised, raised + 2.4, 0.9);
    for (let i = 0; i < 10; i++) {
      const [x, y] = guard[Math.floor((i * guard.length) / 10)];
      const e = 0.8;
      const gx = depthIn(guard, x + e, y) - depthIn(guard, x - e, y);
      const gy = depthIn(guard, x, y + e) - depthIn(guard, x, y - e);
      const len = Math.hypot(gx, gy) || 1;
      const sx = x + (gx / len) * 5;
      const sy = y + (gy / len) * 5;
      if (Math.abs(sy) > halfAt(sx) + 3 || sx < boardEnd - 4) screw(sx, sy, raised + 2.2, 2.2);
    }
  }
  const surface = (x, y) => (guard && depthIn(guard, x, y) > 0 ? raised + 2.4 : faceAt(x, y));

  // --- neck ------------------------------------------------------------------
  part = 'neck';
  const [depth, power] = PROFILES[s.profile];
  add('neck', wood(s.neckWood), { from: boardEnd - (s.joint === 'bolt' ? 0 : 6), to: S + 3, ends: [halfAt(boardEnd), nutHalf], depth, power, top: -FRET_GAP - BOARD_THICK, headThick: 14, angled: !!head.angled, body: fretX(16) }, 'neck');
  part = 'board';
  const boardShape = { from: boardEnd, to: S, ends: [halfAt(boardEnd), nutHalf], radii: [endR, nutR] };
  add('board', wood(s.board), { ...boardShape, top: -FRET_GAP, thick: BOARD_THICK, binding: s.boardBinding === 'none' ? null : hex('boardBinding', s.boardBinding) }, 'neck');
  for (let k = 1; k <= fretCount; k++) {
    add('fret', metal(hex('fretMetal', s.fretMetal)), { x: fretX(k), half: halfAt(fretX(k)) - 0.3, wide: option('fretSize', s.fretSize).mm, radius: radiusAt(fretX(k)), top: -FRET_GAP }, 'neck');
  }

  part = 'inlay';
  const inlayMat = ['pearl', 'abalone'].includes(s.inlayMaterial)
    ? { kind: s.inlayMaterial, color: hex('inlayMaterial', s.inlayMaterial) } : plastic(hex('inlayMaterial', s.inlayMaterial));
  const inlay = (pts, x) => add('inlay', inlayMat, { pts, radius: radiusAt(x), top: -FRET_GAP }, 'neck');
  const circle = (x, y, r) => Array.from({ length: 20 }, (_, i) => [x + r * Math.cos(i * 18 * RAD), y + r * Math.sin(i * 18 * RAD)]);
  if (s.inlay !== 'none') {
    for (const k of FRET_MARKS.filter((f) => f <= fretCount)) {
      const a = fretX(k); // body end of the space
      const b = fretX(k - 1);
      const x = (a + b) / 2;
      const w = b - a;
      const h = halfAt(x);
      const double = k === 12 || k === 24;
      if (s.inlay === 'dots') (double ? [-h * 0.48, h * 0.48] : [0]).forEach((y) => inlay(circle(x, y, 3.2), x));
      if (s.inlay === 'offset') (double ? [-h + 6, h - 6] : [-h + 6]).forEach((y) => inlay(circle(x, y, 2.9), x));
      if (s.inlay === 'blocks') inlay(rect(x, 0, w * 0.6, h * 1.4, 0.8), x);
      if (s.inlay === 'trapezoid') inlay(rounded([[x - w * 0.32, -h * 0.78, 0.8], [x + w * 0.32, -h * 0.56, 0.8], [x + w * 0.32, h * 0.56, 0.8], [x - w * 0.32, h * 0.78, 0.8]], 1000), x);
      if (s.inlay === 'shark') inlay([[a + w * 0.14, -h * 0.82], [b - w * 0.14, -h * 0.82], [a + w * 0.14, h * 0.82]], x);
      if (s.inlay === 'diamond') (double ? [-h * 0.5, h * 0.5] : [0]).forEach((y) => inlay([[x - 5.5, y], [x, y - 7], [x + 5.5, y], [x, y + 7]], x));
      if (s.inlay === 'crown') inlay([[-0.3, -0.7], [0.32, -0.72], [0.1, -0.36], [0.34, 0], [0.1, 0.36], [0.32, 0.72], [-0.3, 0.7], [-0.12, 0.3], [-0.24, 0], [-0.12, -0.3]].map(([u, v]) => [x + u * w, v * h]), x);
    }
  }

  part = 'nut';
  const nutColor = hex('nut', s.nut);
  const nutMat = ['brass', 'roller', 'locking'].includes(s.nut) ? (s.nut === 'locking' ? hw : metal(nutColor)) : plastic(nutColor);
  if (s.nut === 'locking') {
    slab(hw, rect(S + 7, 0, 14, nutHalf * 2, 1), -8, -1, 0.6, 'neck');
    const pads = Math.ceil(N / 2);
    for (let i = 0; i < pads; i++) {
      const y = (i - (pads - 1) / 2) * ((nutHalf * 2) / pads);
      slab(hw, rect(S + 7, y, 10, (nutHalf * 2) / pads - 1.4, 1.2), -1, 3.4, 0.8, 'neck');
      turn(DARK, S + 7, y, 3.4, [[0, 0], [2.2, 0], [0, 0.15]], {}, 'neck');
    }
  } else {
    slab(nutMat, rect(S + 2.4, 0, 4.6, nutHalf * 2 - 0.4, 0.8), -9, 0.5, 0.5, 'neck');
    if (s.nut === 'roller') strings.forEach((t) => slab(hw, rect(S + 2.4, t * nutSpan, 3.4, 2.6, 0.5), 0.3, 1.2, 0.3, 'neck'));
  }

  // --- headstock and tuners ----------------------------------------------------
  const bassCount = !head.treble ? N : kind === 'fourtwo' ? (N === 8 ? 5 : 4) : Math.ceil(N / 2);
  const stretch = Math.max(1, bassCount / (!head.treble ? 6 : kind === 'fourtwo' ? 4 : 3) * (head.treble ? 0.97 : 1));
  const flip = reversed ? -1 : 1;
  const scaleHead = ([u, y]) => [u * stretch, (y * nutHalf * flip) / 21.5];
  let headPts = head.outline.map(scaleHead);
  if (reversed) headPts = headPts.reverse();
  const HEAD_THICK = 14;
  part = 'head';
  add('slab', s.headFinish === 'natural' ? { ...wood(s.neckWood), lacquer: true } : { kind: 'headface', match: s.headFinish === 'match', wood: s.neckWood, body: s.headFinish === 'match' ? { finish: s.finish, topWood: s.topWood, bodyWood: s.bodyWood, color: s.finish === 'natural' ? null : hex('color', s.color), sheen: s.sheen } : null },
    { pts: headPts, z0: -HEAD_THICK, z1: 0, bevel: 1.2 }, 'head');

  part = 'tuners';
  const line = (ends, count) => {
    const [a, b] = ends.map(scaleHead);
    return Array.from({ length: count }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / (count - 1), a[1] + ((b[1] - a[1]) * i) / (count - 1)]);
  };
  const lean = !head.treble ? Math.atan2(...line(head.bass, 2).reduce((a, b) => [b[1] - a[1], b[0] - a[0]])) / RAD : 0;
  const near = line(head.bass, bassCount).map(([u, y]) => [u, y, -flip]);
  const far = head.treble ? line(head.treble, N - bassCount).map(([u, y]) => [u, y, flip]) : [];
  const ordered = [...near, ...far.reverse()];
  const posts = reversed ? ordered.reverse() : ordered;
  const button = { oval: hw, kidney: hw, keystone: { kind: 'pearl', color: '#e4e2cf' }, amber: plastic('#b9772a'), blackoval: plastic('#1a1a1c') }[s.tunerButton];
  const paddle = s.tunerButton === 'kidney'
    ? rounded([[-10, 0, 6], [-8, 11, 6], [0, 9, 8], [8, 11, 6], [10, 0, 6], [4, -3, 3], [-4, -3, 3]], 1.5)
    : s.tunerButton === 'keystone' || s.tunerButton === 'amber'
      ? rounded([[-5, -3, 2], [5, -3, 2], [9.5, 11, 4], [0, 14, 8], [-9.5, 11, 4]], 1.5)
      : rounded([[-9, -2.5, 5], [9, -2.5, 5], [9, 9.5, 5.5], [-9, 9.5, 5.5]], 1.5);
  posts.forEach(([u, y, side]) => {
    const put = (pts, dx = 0, dy = 0) => {
      const moved = pts.map(([a, b]) => [a + dx, (b + dy) * side]);
      return place(side < 0 ? moved.reverse() : moved, u, y, lean);
    };
    turn(hw, u, y, 0, s.tuners === 'vintage' ? [[0, 0], [6, 0], [5.6, 1.4], [3.2, 2], [3.1, 13], [2.4, 14], [0, 13.4]] : [[0, 0], [7, 0], [6.6, 1.2], [5, 2.4], [3.4, 2.6], [2.7, 7], [3.4, 11], [3, 13.6], [0, 13.8]], {}, 'head');
    const back = -HEAD_THICK;
    // Tuck the housing in so the button always clears the edge by the same amount.
    let edge = 6;
    while (depthIn(headPts, ...put([[0, 0]], 0, edge)[0]) > 0 && edge < 60) edge += 1;
    const shaftZ = back - 5;
    if (s.tuners === 'open') {
      slab(hw, put(rect(0, 0, 13, 26, 2)), back - 1.2, back, 0.3, 'head');
      turn({ ...metal('#c9a45a') }, u, y, back - 1.2, [[0, 0], [6, 0], [6, 3], [2.2, 3.4], [0, 3.6]], { down: true, facets: 18 }, 'head');
    } else {
      slab(hw, put(rect(0, 1, s.tuners === 'vintage' ? 14 : 15, s.tuners === 'vintage' ? 22 : 19, s.tuners === 'vintage' ? 3 : 6)), back - 9, back, 2, 'head');
      if (s.tuners === 'locking') turn(hw, u, y, back - 9, [[0, 0], [7, 0], [7, 4], [6, 5], [0, 5]], { down: true, facets: 24 }, 'head');
    }
    const [from, to] = [put([[0, 0]], 0, 6)[0], put([[0, 0]], 0, edge + 8)[0]];
    rod(hw, [world('head', [...from, shaftZ]), world('head', [...to, shaftZ])], 2.2);
    slab(button, put(paddle, 0, edge + 9), shaftZ - 3, shaftZ + 3, 1.6, 'head');
  });

  // --- bridge ------------------------------------------------------------------
  part = 'bridge';
  const wide = saddleSpan * 2;
  const ys = strings.map((t) => t * saddleSpan);
  const floor = guard && depthIn(guard, 0, 0) > 0 ? raised + 2.4 : 0;
  let tail = [-24, 3]; // where the strings stop behind the saddles
  let through = false;
  const saddles = (x0, x1, h, w = 9.4) => ys.forEach((y) => {
    slab(hw, rect((x0 + x1) / 2, y, x1 - x0, w, 1.2), bridgeZ - h, bridgeZ - 0.8, 0.8);
    turn(hw, (x0 + x1) / 2 - 3, y - 2.8, bridgeZ - 1.6, [[0, 0], [1.3, 0], [1.3, 1.4], [0, 1.4]]);
    turn(hw, (x0 + x1) / 2 - 3, y + 2.8, bridgeZ - 1.6, [[0, 0], [1.3, 0], [1.3, 1.4], [0, 1.4]]);
  });
  const arm = (x, y) => rod(hw, [[x, y, floor + 3], [x, y, floor + 12], [x + 5, y + 2, floor + 20], [x + 40, y + 12, floor + 26], [x + 120, y + 18, floor + 24], [x + 150, y + 16, floor + 26]], 2.6, { smooth: true });
  if (s.bridge === 'hardtail') {
    slab(hw, rect(-11, 0, 42, wide + 26, 3), floor, floor + 2.6, 0.7);
    saddles(-14, 4, 8.5);
    ys.forEach((y) => rod(hw, [[-31, y, floor + 5.5], [-14, y, floor + 6.5]], 1.3));
    slab(hw, rect(-30.5, 0, 3, wide + 24, 0.6), floor, floor + 9, 0.6);
    [-1, 1].forEach((d) => screw(5, d * (wide / 2 + 8), floor + 2.6, 3.2));
    through = true;
    tail = [-20, 3];
  }
  if (s.bridge === 'trem6') {
    slab(hw, rect(-6, 0, 44, wide + 20, 2.5), floor + 0.6, floor + 3, 0.7);
    saddles(-15, 4, 8.4);
    slab(hw, rect(-27, 0, 3, wide + 18, 0.6), floor + 1, floor + 8.5, 0.6);
    ys.forEach((y) => {
      rod(hw, [[-27, y, floor + 5.5], [-14, y, floor + 6.5]], 1.2);
      screw(12, y, floor + 3, 2.9);
    });
    arm(6, wide / 2 + 6);
    through = true;
    tail = [-20, 3];
  }
  if (s.bridge === 'trem2') {
    slab(hw, rect(-8, 0, 40, wide + 22, 3), floor + 1.4, floor + 4, 0.8);
    saddles(-22, 4, 7.2, 9.8);
    [-1, 1].forEach((d) => turn(hw, 12, d * (wide / 2 + 9), floor, [[0, 0], [6, 0], [6, 3], [4.6, 5.4], [0, 5.6]]));
    arm(2, wide / 2 + 6);
    through = true;
    tail = [-22, 3];
  }
  if (s.bridge === 'locking') {
    add('overlay', DARK, { pts: rect(-34, 0, 104, wide + 40, 6), lift: floor + 0.3 });
    slab(hw, rect(-12, 0, 48, wide + 26, 3), floor + 0.8, floor + 5, 1);
    [-1, 1].forEach((d) => turn(hw, 13, d * (wide / 2 + 11), floor, [[0, 0], [7, 0], [7, 4], [5, 6.4], [0, 6.6]]));
    ys.forEach((y) => {
      slab(hw, rect(-7, y, 26, 9.6, 1.4), floor + 5, bridgeZ - 0.8, 1.2);
      rod(hw, [[-20, y, floor + 7], [-62, y, floor + 7]], 2);
      turn(hw, -52, y, floor + 9, [[0, 0], [4, 0], [4, 5], [3.4, 5.8], [0, 6]], { facets: 20 });
    });
    slab(hw, rect(-52, 0, 13, wide + 16, 2), floor + 4, floor + 9, 1);
    arm(4, wide / 2 + 8);
    tail = [-16, bridgeZ - 3];
  }
  if (['stopbar', 'through', 'vibrato'].includes(s.bridge)) {
    slab(hw, rounded([[-6, -wide / 2 - 14, 4], [6, -wide / 2 - 14, 4], [7, 0, 0], [6, wide / 2 + 14, 4], [-6, wide / 2 + 14, 4], [-7, 0, 0]], 1000), floor + 7, floor + 12, 1);
    ys.forEach((y) => {
      slab(hw, [[-4, y - 4], [0, y - 4], [4, y - 4], [4, y + 4], [0, y + 4], [-4, y + 4]], floor + 11, bridgeZ - 0.7, 1.4);
      turn(hw, -5, y, floor + 11.8, [[0, 0], [1.5, 0], [0, 0.8]]);
    });
    [-1, 1].forEach((d) => {
      turn(hw, 0, d * (wide / 2 + 11), floor, [[0, 0], [5.5, 0], [5.5, 1.5], [2.6, 1.6], [2.6, 5], [8, 5], [8, 7], [2.8, 7], [2.8, 13], [0, 13.4]]);
    });
  }
  if (s.bridge === 'stopbar' || s.bridge === 'wrap') {
    const x = s.bridge === 'wrap' ? -3 : -42;
    const z = s.bridge === 'wrap' ? bridgeZ - 8 : floor + 8;
    rod(hw, [[x, -wide / 2 - 14, z], [x, wide / 2 + 14, z]], 7, { flat: 0.95 });
    if (s.bridge === 'wrap') ys.forEach((y, i) => slab(hw, rect(0.5 - (i % 3) * 1.2, y, 5, 8, 0.8), bridgeZ - 5, bridgeZ - 0.7, 1));
    [-1, 1].forEach((d) => turn(hw, x, d * (wide / 2 + 15), floor, [[0, 0], [7, 0], [7, 2], [5, 3], [5, z - floor + 6], [6.6, z - floor + 7], [6, z - floor + 9.5], [0, z - floor + 10]]));
    tail = s.bridge === 'wrap' ? [-9, z + 2] : [-38, z + 5];
  }
  if (s.bridge === 'through') {
    ys.forEach((y) => turn(hw, -44, y, faceAt(-44, y), [[0, 0], [3.6, 0], [3.4, 1], [1.4, 1.2], [0, 0.6]]));
    through = true;
    tail = [-44, 0.5];
  }
  if (s.bridge === 'vibrato') {
    const butt = edgeAt(body.outline, 180).x;
    slab(hw, rounded([[-52, -wide / 2 - 8, 10], [-40, 0, 20], [-52, wide / 2 + 8, 10], [butt + 6, 16, 8], [butt + 6, -16, 8]]), 0.5 - (body.arch ?? 0) * 0.2, 3, 0.8);
    rod(hw, [[-60, -wide / 2 - 8, 12], [-60, wide / 2 + 8, 12]], 5);
    [-1, 1].forEach((d) => slab(hw, rect(-60, d * (wide / 2 + 11), 22, 6, 3), 1, 18, 1.4));
    rod(hw, [[-60, wide / 2 + 14, 15], [-52, wide / 2 + 20, 21], [-10, wide / 2 + 22, 26], [60, wide / 2 + 16, 27], [92, wide / 2 + 14, 27]], 3.4, { smooth: true });
    tail = [-57, 16.5];
  }
  if (s.bridge === 'plate') {
    slab(hw, rect(17, 0, 90, wide + 32, 2), floor, floor + 1.6, 0.5);
    [-1, 1].forEach((d) => slab(hw, rect(17, d * (wide / 2 + 15), 90, 2, 0.5), floor, floor + 9, 0.5));
    slab(hw, rect(-27, 0, 2, wide + 32, 0.5), floor, floor + 9, 0.5);
    [0, 1, 2].forEach((i) => {
      const y = (ys[i * 2] + ys[i * 2 + 1]) / 2;
      rod(metal('#cfa64a'), [[0, y - 9.4, bridgeZ - 4.4], [0, y + 9.4, bridgeZ - 4.4]], 4);
      rod(hw, [[-27, y, floor + 5], [0, y, floor + 6]], 1.4);
    });
    through = true;
    tail = [-20, 2];
  }
  // --- pickups -------------------------------------------------------------------
  const boardZ = (x) => bridgeZ - Math.tan(tilt) * x;
  const slots = { pickupBridge: s.bridge === 'plate' ? 30 : 36, pickupNeck: boardEnd - 23 };
  slots.pickupMiddle = (slots.pickupBridge + slots.pickupNeck) / 2;
  const white = '#f1efe9';
  const cream = '#e9ddb6';
  const shell = { black: '#1b1b1d', white, cream, zebra: '#1b1b1d', metal: '#cfd4d9' }[s.pickupColor];
  const shell2 = s.pickupColor === 'zebra' ? cream : shell;
  const isMetal = s.pickupColor === 'metal';
  const pole = metal('#b9bcc0');
  for (const [slot, x] of Object.entries(slots)) {
    const type = s[slot];
    if (type === 'none') continue;
    part = slot;
    const base = floorAt(x);
    const top = boardZ(x) - 3.4;
    const span = spanAt(x);
    const slant = slot === 'pickupBridge' && type === 'single' && ['doublecut', 'singlecut'].includes(s.shape) ? 9 : 0;
    const long = span * 2;
    const at = (pts) => place(pts, x, 0, slant);
    const poles = (dx, z, r = 2.3) => strings.forEach((t) => turn(pole, ...place([[dx, t * span]], x, 0, slant)[0], z, [[0, 0], [r, 0], [r, 0.5], [r - 0.4, 0.8], [0, 0.8]]));
    const slotted = (dx, z) => {
      poles(dx, z, 2.5);
      strings.forEach((t) => slab(DARK, at(rect(dx, t * span, 0.7, 4, 0.1, 30)), z + 0.7, z + 0.9, 0.05));
    };
    const ringed = s.mount !== 'direct' && ['humbucker', 'rail', 'mini', 'gold'].includes(type);
    if (ringed) {
      const w = type === 'mini' ? 40 : 46;
      slab(plastic(s.mount === 'ringcream' ? cream : '#1b1b1d'), at(rect(0, 0, w, long + 40, 3)), base, Math.max(base + 3, top - 4), 1.4);
      for (const a of [-1, 1]) for (const b of [-1, 1]) screw(...at([[a * (w / 2 - 4), b * (long / 2 + 16)]])[0], Math.max(base + 3, top - 4), 1.8);
    }
    if (type === 'single') {
      slab(isMetal ? hw : plastic(shell), at(rect(0, 0, 18, long + 33, 8.9)), base, top - 1, 1.6);
      poles(0, top - 1);
    }
    if (type === 'humbucker' || type === 'rail') {
      if (isMetal && type === 'humbucker') {
        slab(hw, at(rect(0, 0, 38, long + 19, 3.4)), base, top - 0.8, 1.8);
        slotted(slot === 'pickupBridge' ? -10 : 10, top - 0.9);
      } else {
        slab(DARK, at(rect(0, 0, 36, long + 17, 2)), base, top - 5, 0.4);
        const outer = slot === 'pickupBridge' ? -1 : 1;
        [[outer, shell], [-outer, shell2]].forEach(([side, color], i) => {
          slab(plastic(isMetal ? '#1b1b1d' : color), at(rect(side * 9.3, 0, 17.6, long + 17, 3)), top - 5, top - 0.8, 0.9);
          if (type === 'rail') slab(pole, at(rect(side * 9.3, 0, 2.6, long + 8, 1)), top - 1, top + 0.6, 0.4);
          else if (i === 0) slotted(side * 9.3, top - 0.9);
          else poles(side * 9.3, top - 0.9, 2.4);
        });
      }
    }
    if (type === 'p90') {
      slab(isMetal ? hw : plastic(shell), at(rect(0, 0, 46, long + 34, 9)), base, top - 0.8, 2);
      slotted(0, top - 0.9);
    }
    if (type === 'mini') {
      slab(isMetal ? hw : plastic(shell), at(rect(0, 0, 29, long + 17, 2.5)), base, top - 0.8, 1.2);
      slab(pole, at(rect(-6, 0, 5, long + 7, 1)), top - 1, top, 0.4);
      slotted(7, top - 0.9);
    }
    if (type === 'lipstick') {
      const z = top - 7;
      rod(isMetal ? hw : metal('#cfd4d9'), [[x, -long / 2 - 14, z], [x, long / 2 + 14, z]], 7, { capped: true });
      [-1, 1].forEach((d) => slab(plastic(isMetal ? '#1b1b1d' : shell), rect(x, d * (long / 2 + 18), 16, 9, 2), base, z + 3, 1));
    }
    if (type === 'gold') {
      slab(isMetal ? hw : metal('#d6ab4a'), at(rect(0, 0, 36, long + 18, 2.5)), base, top - 0.8, 1.2);
      slab(plastic(isMetal ? '#1b1b1d' : shell), at(rect(0, 0, 9, long + 4, 1.5)), top - 0.9, top - 0.5, 0.15);
      slotted(-10, top - 0.9);
      slotted(10, top - 0.9);
    }
  }
  function floorAt(x) {
    return guard && depthIn(guard, x, 0) > 0 ? raised + 2.4 : -1;
  }

  // --- controls ----------------------------------------------------------------------
  part = 'plate';
  const plated = body.plate && ['none', 'blade3', 'blade5'].includes(s.selector) && ['v', 'vt'].includes(s.pots);
  if (plated) slab(hw, rect(4, body.plate[1], 160, 33, 16), 0, 1.6, 0.5);
  const seat = (x, y) => (plated ? 1.6 : surface(x, y));
  part = 'knobs';
  const knobColor = hex('knobColor', s.knobColor);
  const clear = s.knobColor === 'amber';
  const cap = { ...plastic(knobColor), clear };
  const mark = plastic(['black'].includes(s.knobColor) ? '#e8e6de' : '#2a2a2c');
  body.pots.slice(0, option('pots', s.pots).labels.length).forEach(([x, y]) => {
    const z = seat(x, y);
    if (s.knob === 'dome') turn(hw, x, y, z, [[0, 0], [9.3, 0], [9.5, 0.6], [9.5, 13], [8.6, 15.4], [6, 17.2], [0, 18]], { facets: 44 });
    if (s.knob === 'flat') turn(hw, x, y, z, [[0, 0], [9.3, 0], [9.5, 0.6], [9.5, 15.4], [8.9, 16], [0, 16]], { facets: 44 });
    if (s.knob === 'speed') turn(cap, x, y, z, [[0, 0], [12.6, 0], [12.8, 0.8], [11.6, 12.4], [10.8, 13], [0, 13]], {});
    if (s.knob === 'tophat') turn(cap, x, y, z, [[0, 0], [14, 0], [14, 1.6], [10.8, 3.4], [10.2, 14], [9.4, 14.8], [0, 14.8]], {});
    if (s.knob === 'skirt') turn(cap, x, y, z, [[0, 0], [13.5, 0], [13.5, 1.2], [10, 4.6], [9, 6], [8.6, 15], [7.8, 15.8], [0, 16]], {});
    if (s.knob === 'dome' || s.knob === 'flat') slab(DARK, rect(x + 5, y, 6, 1, 0.3), z + 15.9, z + (s.knob === 'flat' ? 16.15 : 17.5), 0.05);
    else slab(mark, rect(x + 6.6, y, 5, 1, 0.3), z + 12, z + { speed: 13.15, tophat: 14.95, skirt: 16 }[s.knob], 0.05);
  });
  part = 'selector';
  if (s.selector === 'toggle3') {
    const [x, y] = body.toggle;
    const z = seat(x, y);
    turn(hw, x, y, z, [[0, 0], [8, 0], [8, 1.6], [5.4, 1.8], [5.4, 4.6], [2.6, 5], [0, 5]], {});
    rod(hw, [[x, y, z + 3], [x + 4, y - 1, z + 14]], 1.7);
    turn(plastic(s.knobColor === 'black' ? '#1b1b1d' : cream), x + 4.4, y - 1.1, z + 13, [[0, 0], [2.4, 0], [4, 3], [4.2, 6], [2.8, 9], [0, 10]], {});
  } else if (s.selector !== 'none') {
    const [x, y, a] = body.blade;
    const z = seat(x, y);
    slab(DARK, rect(x, y, 30, 2.6, 1.2, a), z - 0.2, z + 0.15, 0.05);
    [-1, 1].forEach((d) => screw(...place([[d * 20.5, 0]], x, y, a)[0], z, 2.8));
    const [bx, by] = place([[s.selector === 'blade5' ? 6 : 9, 0]], x, y, a)[0];
    rod(hw, [[bx, by, z], [bx + 1.5, by, z + 10]], 1.4);
    slab(plastic(s.guard === 'black' || plated ? '#1b1b1d' : white), rect(bx + 1.8, by, 6, 11, 2.4, a), z + 8, z + 17, 1.6);
  }
  part = 'jack';
  if (s.jack === 'top') {
    const [x, y, a] = body.jackTop;
    const z = surface(x, y);
    slab(hw, rect(x, y, 48, 24, 11.5, a), z - 1, z + 2, 0.9);
    slab(DARK, rect(...place([[3, 0]], x, y, a)[0], 24, 13, 6, a), z + 1.9, z + 2.15, 0.05);
    turn(hw, ...place([[7, 0]], x, y, a)[0], z + 1, [[0, 0], [5.2, 0], [5.2, 1.6], [3, 1.8], [0, 1.2]], {});
    [-1, 1].forEach((d) => screw(...place([[d * 19.5, 0]], x, y, a)[0], z + 2, 2.4));
  } else {
    const e = edgeAt(body.outline, body.jackEdge);
    const c = Math.cos(e.angle * RAD);
    const d = Math.sin(e.angle * RAD);
    const z = -(body.arch ?? 0) / 2 - body.thick / 2;
    rod(hw, [[e.x - c * 4, e.y - d * 4, z], [e.x + c * 1.6, e.y + d * 1.6, z]], 11, { capped: true });
    rod(hw, [[e.x, e.y, z], [e.x + c * 4, e.y + d * 4, z]], 5.4, { capped: true });
    rod(DARK, [[e.x, e.y, z], [e.x + c * 4.3, e.y + d * 4.3, z]], 3.2, { capped: true });
  }
  part = 'strap';
  for (const deg of body.strap) {
    const e = edgeAt(body.outline, deg);
    const c = Math.cos(e.angle * RAD);
    const d = Math.sin(e.angle * RAD);
    const z = -(body.arch ?? 0) / 2 - body.thick / 2;
    const big = s.strap === 'lock' ? 7.5 : 6.5;
    const out = (k) => [e.x + c * k, e.y + d * k, z];
    rod(hw, [out(-3), out(1.4)], 6.4, { capped: true });
    rod(hw, [out(0), out(9)], 3, {});
    rod(hw, [out(s.strap === 'lock' ? 6 : 8), out(11)], big, { capped: true });
  }

  // --- back of the body ----------------------------------------------------------------
  part = 'back';
  const T = body.thick;
  const cover = plastic(['white', 'mint', 'cream'].includes(s.guard) && s.shape === 'doublecut' ? white : '#1b1b1d');
  const rear = (mat, pts, h = 1.6) => slab(mat, pts, -T - h, -T + 0.2, 0.5);
  const rearScrews = (list) => list.forEach(([x, y]) => screw(x, y, -T - 1.6, 2.4, 'body', true));
  if (s.joint === 'bolt') {
    let x = boardEnd + 32;
    while ([-24, 24].some((y) => depthIn(body.outline, x + 31, y) < 1.5)) x -= 1;
    rear(hw, rect(x, 0, 64, 51, 4));
    rearScrews([[x - 25, -19], [x + 25, -19], [x - 25, 19], [x + 25, 19]]);
  }
  if (['trem6', 'trem2', 'locking'].includes(s.bridge)) {
    rear(cover, rect(48, 0, 128, 76, 6));
    rearScrews([[-11, -33], [107, -33], [-11, 33], [107, 33]]);
  }
  if (!guard && !plated) {
    const xs = body.pots.slice(0, 4);
    const cx = (xs[0][0] + xs[2][0]) / 2;
    const cy = (xs[0][1] + xs[2][1]) / 2;
    const a = Math.atan2(xs[2][1] - xs[0][1], xs[2][0] - xs[0][0]) / RAD;
    if (s.shape !== 'semihollow') {
      rear(cover, rect(cx, cy + 4, 112, 42, 16, a));
      rearScrews(place([[-49, 0], [49, 0], [0, -16], [0, 16]], cx, cy + 4, a));
    }
  }
  if (through && !['trem6', 'trem2'].includes(s.bridge)) {
    const x = s.bridge === 'through' ? -44 : -20;
    ys.forEach((y) => turn(hw, x, y, -T, [[0, 0], [4.6, 0], [4.4, 1.2], [1.6, 1.4], [0, 0.6]], { down: true }));
  }

  // --- strings ---------------------------------------------------------------------------
  part = 'strings';
  const gauge = { g9: 0.9, g10: 1, g11: 1.1, g12: 1.2 }[s.strings];
  const gauges = { 6: [1.17, 0.91, 0.66, 0.43, 0.33, 0.25], 7: [1.5, 1.17, 0.91, 0.66, 0.43, 0.33, 0.25], 8: [1.88, 1.5, 1.17, 0.91, 0.66, 0.43, 0.33, 0.25] }[N];
  strings.forEach((t, i) => {
    const r = (gauges[i] * gauge) / 2 + 0.08;
    const wound = i < N - 3;
    const mat = { ...metal(wound ? '#b8b2a4' : '#d5d8da'), wound };
    const sag = (y, R) => R - Math.sqrt(R * R - y * y);
    const y0 = t * saddleSpan;
    const y1 = t * nutSpan;
    const saddle = [0, y0, bridgeZ];
    const nut = world('neck', [S + 2, y1, -sag(y1, nutR) + sag(nutSpan, nutR) * 0.4]);
    const [u, y, side] = posts[i];
    const post = world('head', [u, y - side * 2.8, 7]);
    rod(mat, [[tail[0], y0, tail[1]], saddle, nut, post], r);
  });

  return { solids, frames, nutZ: -FRET_GAP - BOARD_THICK + bridgeZ - Math.tan(tilt) * boardEnd, strings: N, scale: S, boardEnd, headLength: Math.max(...headPts.map((p) => p[0])), bodyBox: bounds(body.outline) };
}
