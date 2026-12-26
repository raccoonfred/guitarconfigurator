// Small path helpers. All measurements are millimetres.
// x runs along the strings (bridge saddles at 0, neck to the right); y runs
// across them (bass side negative, treble side positive).

const RAD = Math.PI / 180;
export const n = (v) => +v.toFixed(2);
const STEP = 3;

/**
 * Smooth closed outline from [x, y, angle, angleOut?] nodes. The angle is the
 * direction of travel in degrees (0 right, 90 down). Give angleOut for a corner.
 * Returns points about STEP apart, so an outline can be drawn, measured and meshed.
 */
export function smooth(nodes) {
  return sample(nodes.map((from, i) => {
    const to = nodes[(i + 1) % nodes.length];
    const chord = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const out = (from[3] ?? from[2]) * RAD;
    const inn = to[2] * RAD;
    const turn = Math.min(Math.abs(Math.atan2(Math.sin(inn - out), Math.cos(inn - out))), 2.7);
    // Handle length that makes a true arc for this amount of turn, or a full S when the ends run parallel.
    const k = turn < 0.2 ? 0.38 : ((4 / 3) * Math.tan(turn / 4)) / (2 * Math.sin(turn / 2));
    return [
      [from[0], from[1]],
      [from[0] + Math.cos(out) * chord * k, from[1] + Math.sin(out) * chord * k],
      [to[0] - Math.cos(inn) * chord * k, to[1] - Math.sin(inn) * chord * k],
      [to[0], to[1]],
    ];
  }));
}

/** Closed polygon from [x, y, radius] points, with rounded corners. */
export function rounded(points, step = STEP) {
  const segs = [];
  const corners = points.map((p, i) => {
    const a = points[(i + points.length - 1) % points.length];
    const b = points[(i + 1) % points.length];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]);
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const r = Math.min(p[2] ?? 0, la / 2, lb / 2);
    return {
      p,
      start: [p[0] + ((a[0] - p[0]) * r) / la, p[1] + ((a[1] - p[1]) * r) / la],
      end: [p[0] + ((b[0] - p[0]) * r) / lb, p[1] + ((b[1] - p[1]) * r) / lb],
    };
  });
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  corners.forEach((c, i) => {
    segs.push([c.start, mix(c.start, c.p, 0.6), mix(c.end, c.p, 0.6), c.end]);
    const next = corners[(i + 1) % corners.length].start;
    segs.push([c.end, mix(c.end, next, 1 / 3), mix(c.end, next, 2 / 3), next]);
  });
  return sample(segs, step);
}

/** The other half of an outline that is symmetric about the centre line. */
export const mirrored = (nodes) =>
  [...nodes].reverse().map(([x, y, a, b]) => (b === undefined ? [x, -y, 180 - a] : [x, -y, 180 - b, 180 - a]));

/** Points along closed cubic segments. */
function sample(segs, step = STEP) {
  const pts = [];
  for (const [a, b, c, d] of segs) {
    const size = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]) + Math.hypot(d[0] - c[0], d[1] - c[1]);
    if (size < 0.01) continue;
    const count = Math.max(1, Math.round(size / step));
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const u = 1 - t;
      const at = (k) => n(u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]);
      pts.push([at(0), at(1)]);
    }
  }
  return pts;
}

export const toPath = (pts) => `M${pts.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}Z`;

/** Rounded rectangle centred on x, y. */
export function rect(x, y, w, h, r = 1, turn = 0) {
  const pts = rounded([[-w / 2, -h / 2, r], [w / 2, -h / 2, r], [w / 2, h / 2, r], [-w / 2, h / 2, r]], r > 3 ? 1.5 : 1000);
  return place(pts, x, y, turn);
}

/** Turn a shape by degrees, then move it. */
export function place(pts, x, y, turn = 0) {
  const c = Math.cos(turn * RAD);
  const s = Math.sin(turn * RAD);
  return pts.map(([a, b]) => [n(x + a * c - b * s), n(y + a * s + b * c)]);
}

/** Distance from a point to the outline: positive inside, negative outside. */
export function depthIn(pts, x, y) {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j];
    const [bx, by] = pts[i];
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const px = x - ax - t * dx;
    const py = y - ay - t * dy;
    best = Math.min(best, px * px + py * py);
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside ? Math.sqrt(best) : -Math.sqrt(best);
}

export function bounds(pts) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** The largest closed line along which field(x, y) is zero, for a field positive inside. */
export function contour(field, [x0, y0, x1, y1], cell = 3) {
  const cols = Math.ceil((x1 - x0) / cell) + 1;
  const rows = Math.ceil((y1 - y0) / cell) + 1;
  const v = new Float32Array(cols * rows);
  // The fields are distances, so a block far from zero cannot contain the line.
  const block = 5;
  for (let j = 0; j < rows; j += block) {
    for (let i = 0; i < cols; i += block) {
      const mid = field(x0 + (i + 2) * cell, y0 + (j + 2) * cell);
      const far = Math.abs(mid) > 5 * cell;
      for (let b = j; b < Math.min(j + block, rows); b++) {
        for (let a = i; a < Math.min(i + block, cols); a++) v[b * cols + a] = (far ? mid : field(x0 + a * cell, y0 + b * cell)) || 1e-6;
      }
    }
  }
  const links = new Map();
  // An edge id is its first grid point times two, plus one when it runs down.
  const cut = (id) => {
    const a = id >> 1;
    const b = a + (id & 1 ? cols : 1);
    const t = v[a] / (v[a] - v[b]);
    const x = a % cols;
    const y = Math.floor(a / cols);
    return [n(x0 + (x + (id & 1 ? 0 : t)) * cell), n(y0 + (y + (id & 1 ? t : 0)) * cell)];
  };
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      const corner = [a, a + 1, a + cols + 1, a + cols].map((k) => v[k] > 0);
      const edges = [a * 2, (a + 1) * 2 + 1, (a + cols) * 2, a * 2 + 1];
      let from = null;
      let to = null;
      for (let k = 0; k < 4; k++) {
        if (corner[k] && !corner[(k + 1) % 4]) from = edges[k];
        if (!corner[k] && corner[(k + 1) % 4]) to = edges[k];
      }
      if (from !== null) links.set(from, to);
    }
  }
  let best = [];
  while (links.size) {
    const loop = [];
    let at = links.keys().next().value;
    while (links.has(at)) {
      loop.push(cut(at));
      const next = links.get(at);
      links.delete(at);
      at = next;
    }
    if (loop.length > best.length) best = loop;
  }
  return best;
}

/** Where a ray from the centre at `deg` leaves the outline, and the outward angle there. */
export function edgeAt(pts, deg) {
  const dir = [Math.cos(deg * RAD), Math.sin(deg * RAD)];
  let far = 0;
  for (const step of [16, 4, 1]) while (far < 60 || depthIn(pts, dir[0] * (far + step), dir[1] * (far + step)) > 0) far += step;
  const at = [dir[0] * far, dir[1] * far];
  const gx = depthIn(pts, at[0] + 1, at[1]) - depthIn(pts, at[0] - 1, at[1]);
  const gy = depthIn(pts, at[0], at[1] + 1) - depthIn(pts, at[0], at[1] - 1);
  return { x: n(at[0]), y: n(at[1]), angle: Math.atan2(-gy, -gx) / RAD };
}
