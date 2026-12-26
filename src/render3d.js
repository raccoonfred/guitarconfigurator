// Draws a model in 3D. Nothing runs between changes: a frame is drawn only when
// the design, the view or the window changes, so phones stay cool.
import * as THREE from '../vendor/three.module.min.js';
import '../vendor/delaunator.min.js';
import { bounds, depthIn } from './geometry.js';
import { frontDrop, backDrop } from './model.js';
import { woodPicture, pearlPicture, tortoisePicture, BODY_REGION, NECK_REGION } from './textures.js';

const { Delaunator } = globalThis;

// --- meshes ------------------------------------------------------------------
// Geometry is collected as loose triangles: position, normal, uv (raw millimetres).
class Mesh {
  constructor() {
    this.p = [];
    this.n = [];
    this.uv = [];
    this.d = []; // body only: distance from the edge at each vertex, for colouring
    this.c = [];
  }

  // Model y runs down and three's y runs up, so y is flipped here and only here.
  vertex([x, y, z], [nx, ny, nz], uv = [x, y]) {
    this.p.push(x, -y, z);
    this.n.push(nx, -ny, nz);
    this.uv.push(uv[0], uv[1]);
  }

  /** a, b, c counter-clockwise when seen from outside in model space is not required: the winding follows the normal. */
  tri(a, b, c, na, nb = na, nc = na) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const out = (uy * vz - uz * vy) * (na[0] + nb[0] + nc[0]) + (uz * vx - ux * vz) * (na[1] + nb[1] + nc[1]) + (ux * vy - uy * vx) * (na[2] + nb[2] + nc[2]);
    // The y flip mirrors the mesh, which reverses the winding.
    const list = out < 0 ? [[a, na], [b, nb], [c, nc]] : [[a, na], [c, nc], [b, nb]];
    for (const [v, m] of list) this.vertex(v, m);
  }

  quad(a, b, c, d, na, nb, nc, nd) {
    this.tri(a, b, c, na, nb, nc);
    this.tri(a, c, d, na, nc, nd);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.c.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}

const area = (pts) => pts.reduce((sum, [x, y], i) => {
  const [a, b] = pts[(i + 1) % pts.length];
  return sum + x * b - a * y;
}, 0);

/** Outward directions along an outline, one per edge end, kept sharp at real corners. */
function edgeNormals(pts) {
  const flip = area(pts) > 0 ? 1 : -1;
  const edge = pts.map(([x, y], i) => {
    const [a, b] = pts[(i + 1) % pts.length];
    const len = Math.hypot(a - x, b - y) || 1;
    return [((b - y) / len) * flip, (-(a - x) / len) * flip];
  });
  const join = (m, o) => {
    const x = m[0] + o[0];
    const y = m[1] + o[1];
    const len = Math.hypot(x, y) || 1;
    return [x / len, y / len];
  };
  return pts.map((_, i) => {
    const before = edge[(i + pts.length - 1) % pts.length];
    const mean = join(before, edge[i]);
    const smooth = before[0] * edge[i][0] + before[1] * edge[i][1] > 0.72;
    // Inset along the bisector so walls keep their thickness round a corner.
    const reach = 1 / Math.max(0.5, mean[0] * edge[i][0] + mean[1] * edge[i][1]);
    return { mean, reach, in: smooth ? mean : before, out: smooth ? mean : edge[i] };
  });
}

function addSlab(cap, side, { pts, z0, z1, bevel }) {
  const list = pts.filter((p, i) => {
    const q = pts[(i + 1) % pts.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.02;
  });
  const N = edgeNormals(list);
  const b = Math.min(bevel, (z1 - z0) / 2);
  const steps = b > 0.8 ? 3 : 1;
  const levels = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((i / steps) * Math.PI) / 2;
    levels.push([b * (1 - Math.sin(a)), z0 + b * (1 - Math.cos(a)), Math.sin(a), -Math.cos(a)]);
  }
  for (let i = steps; i >= 0; i--) {
    const a = ((i / steps) * Math.PI) / 2;
    levels.push([b * (1 - Math.sin(a)), z1 - b * (1 - Math.cos(a)), Math.sin(a), Math.cos(a)]);
  }
  const at = (i, l) => [list[i][0] - N[i].mean[0] * l[0] * N[i].reach, list[i][1] - N[i].mean[1] * l[0] * N[i].reach, l[1]];
  for (let k = 0; k + 1 < levels.length; k++) {
    const [lo, hi] = [levels[k], levels[k + 1]];
    if (hi[1] - lo[1] < 1e-4) continue;
    for (let i = 0; i < list.length; i++) {
      const j = (i + 1) % list.length;
      const n1 = N[i].out;
      const n2 = N[j].in;
      side.quad(at(i, lo), at(j, lo), at(j, hi), at(i, hi),
        [n1[0] * lo[2], n1[1] * lo[2], lo[3]], [n2[0] * lo[2], n2[1] * lo[2], lo[3]],
        [n2[0] * hi[2], n2[1] * hi[2], hi[3]], [n1[0] * hi[2], n1[1] * hi[2], hi[3]]);
    }
  }
  const top = list.map((_, i) => at(i, levels.at(-1)));
  const flat = top.map(([x, y]) => new THREE.Vector2(x, y));
  for (const [a, d, c] of THREE.ShapeUtils.triangulateShape(flat, [])) {
    cap.tri(top[a], top[d], top[c], [0, 0, 1]);
    const low = (i) => [top[i][0], top[i][1], z0];
    cap.tri(low(a), low(d), low(c), [0, 0, -1]);
  }
}

function addTurn(mesh, { at, profile, facets, down }) {
  const count = facets ?? 28;
  const sign = down ? -1 : 1;
  const seg = profile.slice(1).map(([r, z], i) => {
    const [q, w] = profile[i];
    const len = Math.hypot(r - q, z - w) || 1;
    return [(z - w) / len, -(r - q) / len];
  });
  const blend = (a, b) => {
    if (!a || !b || a[0] * b[0] + a[1] * b[1] < 0.8) return null;
    const len = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / len, (a[1] + b[1]) / len];
  };
  for (let k = 0; k < seg.length; k++) {
    const na = blend(seg[k - 1], seg[k]) ?? seg[k];
    const nb = blend(seg[k], seg[k + 1]) ?? seg[k];
    const [[r0, h0], [r1, h1]] = [profile[k], profile[k + 1]];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const b = ((i + 1) / count) * Math.PI * 2;
      const mid = (a + b) / 2;
      const pos = (r, h, t) => [at[0] + r * Math.cos(t), at[1] + r * Math.sin(t), at[2] + h * sign];
      const dir = (m, t) => [m[0] * Math.cos(facets ? mid : t), m[0] * Math.sin(facets ? mid : t), m[1] * sign];
      if (r0 > 0) mesh.tri(pos(r0, h0, a), pos(r0, h0, b), pos(r1, h1, b), dir(na, a), dir(na, b), dir(nb, b));
      if (r1 > 0) mesh.tri(pos(r0, h0, a), pos(r1, h1, b), pos(r1, h1, a), dir(na, a), dir(nb, b), dir(nb, a));
    }
  }
}

function addRod(mesh, { path, r, smooth, capped }) {
  let pts = path.map((p) => new THREE.Vector3(...p));
  if (smooth) pts = new THREE.CatmullRomCurve3(pts, false, 'centripetal').getPoints(28);
  const sides = r > 3 ? 24 : r > 0.95 ? 12 : 6;
  const rings = pts.map((p, i) => {
    const dir = new THREE.Vector3().subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
    const up = Math.abs(dir.z) > 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
    const u = new THREE.Vector3().crossVectors(dir, up).normalize();
    const v = new THREE.Vector3().crossVectors(dir, u);
    return Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2;
      const m = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      return { n: m.toArray(), p: p.clone().addScaledVector(m, r).toArray() };
    });
  });
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < sides; k++) {
      const [a, b, c, d] = [rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k]];
      mesh.quad(a.p, b.p, c.p, d.p, a.n, b.n, c.n, d.n);
    }
  }
  if (capped || r > 1) {
    for (const [ring, centre, other] of [[rings[0], pts[0], pts[1]], [rings.at(-1), pts.at(-1), pts.at(-2)]]) {
      const n = new THREE.Vector3().subVectors(centre, other).normalize().toArray();
      ring.forEach((v, k) => mesh.tri(centre.toArray(), v.p, ring[(k + 1) % sides].p, n));
    }
  }
}

/** Triangles filling an outline, with points inside it so the surface can curve. */
function fill(pts, spacing, extra = []) {
  const all = [...pts, ...extra];
  const [x0, y0, x1, y1] = bounds(pts);
  for (let x = x0 + spacing / 2, row = 0; x < x1; x += spacing * 0.87, row++) {
    for (let y = y0 + (row % 2 ? spacing / 2 : 0); y < y1; y += spacing) if (depthIn(pts, x, y) > spacing * 0.45) all.push([x, y]);
  }
  const { triangles } = Delaunator.from(all);
  const out = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const t = [triangles[i], triangles[i + 1], triangles[i + 2]];
    const x = (all[t[0]][0] + all[t[1]][0] + all[t[2]][0]) / 3;
    const y = (all[t[0]][1] + all[t[1]][1] + all[t[2]][1]) / 3;
    if (depthIn(pts, x, y) > 0) out.push(t);
  }
  return { points: all, triangles: out };
}

function buildBody(b) {
  const { pts } = b;
  const N = edgeNormals(pts);
  // Extra rings follow the rounded edge closely; points that would cross over are dropped.
  const rings = [];
  const steps = 6;
  const insets = Array.from({ length: steps }, (_, i) => b.round * (1 - Math.cos((((i + 1) / steps) * Math.PI) / 2)));
  if (b.binding) insets.push(b.round + 1.5);
  for (const inset of insets) {
    pts.forEach(([x, y], i) => {
      const q = [x - N[i].mean[0] * inset, y - N[i].mean[1] * inset];
      if (depthIn(pts, ...q) > inset * 0.96) rings.push(q);
    });
  }
  const spacing = 7;
  const { points, triangles } = fill(pts, spacing, rings);
  const depth = points.map((p, i) => (i < pts.length ? 0 : Math.max(0, depthIn(pts, ...p))));
  const front = points.map(([x, y], i) => [x, y, -frontDrop(b, x, y, depth[i])]);
  const back = points.map(([x, y], i) => [x, y, -b.thick + backDrop(b, x, y, depth[i])]);

  // Even out the ridges that meet in the middle of the horns, then read the
  // light direction off the finished surface.
  const near = points.map(() => new Set());
  for (const [i, j, k] of triangles) {
    near[i].add(j).add(k);
    near[j].add(i).add(k);
    near[k].add(i).add(j);
  }
  const relax = (surface) => {
    for (let pass = 0; pass < 10; pass++) {
      const z = surface.map((v) => v[2]);
      surface.forEach((v, i) => {
        if (depth[i] < b.round + 4) return;
        let sum = 0;
        for (const j of near[i]) sum += z[j];
        v[2] = (z[i] + sum / near[i].size) / 2;
      });
    }
  };
  const normals = (surface, drop, sign) => {
    const out = points.map(() => [0, 0, 0]);
    for (const [i, j, k] of triangles) {
      const [a, c, d] = [surface[i], surface[j], surface[k]];
      const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const way = m[2] * sign < 0 ? -1 : 1;
      for (const q of [i, j, k]) m.forEach((c1, axis) => (out[q][axis] += c1 * way));
    }
    return out.map((m, i) => {
      if (i < pts.length) return [N[i].mean[0], N[i].mean[1], 0.02 * sign];
      const len = Math.hypot(...m) || 1;
      const mesh = m.map((c1) => c1 / len);
      const own = 1 - ease((depth[i] - b.round) / 4);
      if (!own) return mesh;
      // On the rounded edge the exact slope is steadier than the thin triangles there.
      const [x, y] = points[i];
      const e = Math.max(0.05, Math.min(0.6, depth[i] * 0.3));
      const h = (a, c) => drop(b, a, c, Math.max(0, depthIn(pts, a, c)));
      const gx = (h(x + e, y) - h(x - e, y)) / (2 * e);
      const gy = (h(x, y + e) - h(x, y - e)) / (2 * e);
      const size = Math.hypot(gx, gy, 1);
      return [gx / size, gy / size, sign / size].map((v, axis) => v * own + mesh[axis] * (1 - own));
    });
  };
  if (b.arch || b.contour) {
    relax(front);
    relax(back);
  }
  const nf = normals(front, frontDrop, 1);
  const nb = normals(back, backDrop, -1);
  const top = new Mesh();
  const base = new Mesh();
  const paint = (mesh, ...ids) => ids.forEach((i) => mesh.d.push(depth[i]));
  // tri() may swap the last two corners, so depths are added in the order it used.
  const face = (mesh, P, M, [i, j, k]) => {
    const before = mesh.p.length;
    mesh.tri(P[i], P[j], P[k], M[i], M[j], M[k]);
    const swapped = mesh.p[before + 3] !== P[j][0] || mesh.p[before + 4] !== -P[j][1];
    if (swapped) paint(mesh, i, k, j);
    else paint(mesh, i, j, k);
  };
  for (const t of triangles) {
    face(top, front, nf, t);
    face(base, back, nb, t);
  }
  const cap = b.topWood === 'none' ? 0 : 7;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    const wall = (mesh, hi, lo) => {
      if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < 0.02) return;
      const n1 = [...N[i].out, 0];
      const n2 = [...N[j].in, 0];
      mesh.quad([...pts[i], hi(i)], [...pts[j], hi(j)], [...pts[j], lo(j)], [...pts[i], lo(i)], n1, n2, n2, n1);
      mesh.d.push(0, 0, 0, 0, 0, 0);
    };
    const mid = (k) => front[k][2] - cap;
    if (cap) wall(top, (k) => front[k][2], mid);
    wall(base, mid, (k) => back[k][2]);
  }
  const strip = new Mesh();
  if (b.binding) {
    const edge = [[2.6, 0.12], [0.5, 0.08], [-0.15, -0.5], [-0.15, -6.5]];
    const lift = pts.map(([x, y], i) => edge.map(([inset, dz], k) => {
      const px = x - N[i].mean[0] * inset;
      const py = y - N[i].mean[1] * inset;
      const z = k === 0 ? -frontDrop(b, px, py, inset) : k === 1 ? -frontDrop({ ...b, round: 0 }, px, py, inset) : front[i][2] + b.round;
      return [px, py, z + dz];
    }));
    pts.forEach((_, i) => {
      const j = (i + 1) % pts.length;
      const up = [0, 0, 1];
      const [a, c] = [[...N[i].out, 0], [...N[j].in, 0]];
      const tip = (m) => [m[0] * 0.7, m[1] * 0.7, 0.7];
      strip.quad(lift[i][0], lift[j][0], lift[j][1], lift[i][1], up, up, up, up);
      strip.quad(lift[i][1], lift[j][1], lift[j][2], lift[i][2], tip(a), tip(c), tip(c), tip(a));
      strip.quad(lift[i][2], lift[j][2], lift[j][3], lift[i][3], a, c, c, a);
    });
  }
  return { top, base, strip };
}

// A new colour or finish on the same body keeps its shape, which is the slow part.
let lastBody = { id: '' };
function bodyMeshes(b) {
  const id = JSON.stringify([b.pts, b.thick, b.round, b.arch, b.contour, !!b.binding, b.topWood === 'none']);
  if (lastBody.id !== id) lastBody = { id, ...buildBody(b) };
  const colorAt = bodyColor(b);
  for (const mesh of [lastBody.top, lastBody.base]) mesh.c = mesh.d.flatMap(colorAt);
  return lastBody;
}

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const sag = (y, r) => r - Math.sqrt(r * r - y * y);

function addNeck(mesh, k) {
  const stations = [];
  const end = k.to + 40;
  for (let x = k.from; x <= end; x += 8) stations.push(x);
  const across = 22;
  const nutAt = k.to - 3;
  const ring = stations.map((x) => {
    const t = Math.min(1, (x - k.from) / (nutAt - k.from));
    const heel = ease((k.body + 14 - x) / 46);
    const tip = ease((x - (nutAt - 26)) / 56);
    const past = Math.max(0, x - k.to);
    const half = (k.ends[0] + (k.ends[1] - k.ends[0]) * t) * (1 - 0.06 * ease(past / 20));
    const face = k.angled ? 6 + past * Math.tan((11 * Math.PI) / 180) : 9;
    const top = x > nutAt ? -Math.max(face, 9) - 0.8 : k.top;
    const headBack = face + k.headThick - 0.4;
    const round = -k.top + k.depth + 2.2 * (1 - t) - 6;
    const low = -(round + (headBack - round) * tip + heel * 3);
    const p = k.power + (7 - k.power) * heel + (4 - k.power) * tip * (1 - heel);
    return Array.from({ length: across + 1 }, (_, i) => {
      const a = (i / across) * Math.PI;
      const c = Math.cos(a);
      return [x, half * Math.sign(c) * Math.abs(c) ** (2 / p), top + (low - top) * Math.sin(a) ** (2 / p)];
    });
  });
  const normal = (i, j) => {
    const a = ring[Math.max(0, i - 1)][j];
    const b = ring[Math.min(ring.length - 1, i + 1)][j];
    const c = ring[i][Math.max(0, j - 1)];
    const d = ring[i][Math.min(across, j + 1)];
    const u = b.map((v, q) => v - a[q]);
    const w = d.map((v, q) => v - c[q]);
    const m = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = (Math.hypot(...m) || 1) * (m[1] * ring[i][j][1] + m[2] * (ring[i][j][2] + 12) < 0 ? -1 : 1);
    return m.map((v) => v / len);
  };
  const N = ring.map((r, i) => r.map((_, j) => normal(i, j)));
  for (let i = 0; i + 1 < ring.length; i++) {
    for (let j = 0; j < across; j++) mesh.quad(ring[i][j], ring[i + 1][j], ring[i + 1][j + 1], ring[i][j + 1], N[i][j], N[i + 1][j], N[i + 1][j + 1], N[i][j + 1]);
  }
  for (const [r, d] of [[ring[0], -1], [ring.at(-1), 1]]) for (let j = 1; j < across; j++) mesh.tri(r[0], r[j], r[j + 1], [d, 0, 0]);
}

function addBoard(mesh, trim, b) {
  const div = 14;
  const row = (x, half, R, grow = 0) => Array.from({ length: div + 1 }, (_, i) => {
    const y = half * ((2 * i) / div - 1);
    return [x, y * (1 + grow / half), b.top - sag(y, R)];
  });
  const [a, c] = [row(b.from, b.ends[0], b.radii[0]), row(b.to, b.ends[1], b.radii[1])];
  const up = (p, R) => [0, p[1] / R, Math.sqrt(1 - (p[1] / R) ** 2)];
  const low = (p) => [p[0], p[1], b.top - b.thick];
  for (let i = 0; i < div; i++) {
    mesh.quad(a[i], c[i], c[i + 1], a[i + 1], up(a[i], b.radii[0]), up(c[i], b.radii[1]), up(c[i + 1], b.radii[1]), up(a[i + 1], b.radii[0]));
    mesh.quad(a[i], a[i + 1], low(a[i + 1]), low(a[i]), ...Array(4).fill([-1, 0, 0]));
  }
  for (const i of [0, div]) {
    const n = [0, i ? 1 : -1, 0];
    mesh.quad(a[i], c[i], low(c[i]), low(a[i]), n, n, n, n);
    if (b.binding) {
      const s = i ? 1 : -1;
      const out = (p) => [p[0], p[1] + s * 0.12, p[2] + 0.08];
      const inn = (p) => [p[0], p[1] - s * 1.7, p[2] + 0.12];
      const bottom = (p) => [p[0], p[1] + s * 0.12, b.top - b.thick];
      trim.quad(out(a[i]), out(c[i]), bottom(c[i]), bottom(a[i]), n, n, n, n);
      const u = [0, 0, 1];
      trim.quad(inn(a[i]), inn(c[i]), out(c[i]), out(a[i]), u, u, u, u);
    }
  }
}

function addFret(mesh, f) {
  const div = 10;
  const arc = 6;
  const high = 1.15;
  const at = (i, k) => {
    const t = (2 * i) / div - 1;
    const y = f.half * t;
    const a = (k / arc) * Math.PI;
    const fall = Math.abs(t) === 1 ? 0.55 : 1;
    return { p: [f.x + (Math.cos(a) * f.wide) / 2, y, f.top - sag(y, f.radius) + Math.sin(a) * high * fall], n: [Math.cos(a), 0, Math.sin(a)] };
  };
  for (let i = 0; i < div; i++) {
    for (let k = 0; k < arc; k++) {
      const [a, b, c, d] = [at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1)];
      mesh.quad(a.p, b.p, c.p, d.p, a.n, b.n, c.n, d.n);
    }
  }
  for (const i of [0, div]) for (let k = 1; k < arc; k++) mesh.tri(at(i, 0).p, at(i, k).p, at(i, k + 1).p, [0, i ? 1 : -1, 0]);
}

function addFilm(mesh, pts, heightAt, spacing) {
  const { points, triangles } = fill(pts, spacing);
  const P = points.map(([x, y]) => [x, y, heightAt(x, y)]);
  for (const [a, b, c] of triangles) mesh.tri(P[a], P[b], P[c], [0, 0, 1]);
}

// --- materials ----------------------------------------------------------------
const textures = new Map();
function texture(canvas, region) {
  if (!textures.has(canvas)) {
    const t = new THREE.CanvasTexture(canvas);
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
    t.repeat.set(1 / region[2], 1 / region[3]);
    t.offset.set(-region[0] / region[2], -region[1] / region[3]);
    t.anisotropy = 8;
    textures.set(canvas, t);
  }
  return textures.get(canvas);
}
const materials = new Map();
function material(mat) {
  const key = JSON.stringify(mat);
  if (!materials.has(key)) materials.set(key, makeMaterial(mat));
  return materials.get(key);
}
function makeMaterial(m) {
  const P = (o) => new THREE.MeshPhysicalMaterial(o);
  if (m.kind === 'metal') {
    const dark = new THREE.Color(m.color).getHSL({}).l < 0.3;
    return new THREE.MeshStandardMaterial({ color: m.color, metalness: 1, roughness: m.wound ? 0.42 : dark ? 0.32 : 0.11 });
  }
  if (m.kind === 'dark') return new THREE.MeshStandardMaterial({ color: m.color, roughness: 0.9 });
  if (m.kind === 'pearl') return P({ color: m.color, map: texture(pearlPicture('pearl'), [0, 0, 128, 128]), roughness: 0.25, clearcoat: 0.5 });
  if (m.kind === 'abalone') return P({ map: texture(pearlPicture('abalone'), [0, 0, 128, 128]), roughness: 0.25, clearcoat: 0.5 });
  if (m.kind === 'wood') {
    const board = ['rosewood', 'ebony', 'pauferro'].includes(m.wood);
    return P({ map: texture(woodPicture(m.wood, { region: NECK_REGION }), NECK_REGION), roughness: board ? 0.62 : 0.42, clearcoat: board ? 0 : m.lacquer ? 0.8 : 0.3, clearcoatRoughness: 0.2 });
  }
  if (m.pattern === 'tortoise') return P({ map: texture(tortoisePicture(), BODY_REGION), roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.06 });
  return P({ color: m.color, roughness: 0.34, clearcoat: m.clear ? 1 : 0.35, clearcoatRoughness: 0.12 });
}
function finishMaterial(b, woodName, region = BODY_REGION) {
  const seen = ['natural', 'stain', 'burst'].includes(b.finish);
  const gloss = b.sheen === 'gloss';
  return new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    map: seen ? texture(woodPicture(woodName, { pale: b.finish !== 'natural', stripe: b.finish === 'natural' ? b.through : null, region }), region) : null,
    metalness: b.finish === 'metallic' ? 0.65 : 0,
    roughness: b.finish === 'metallic' ? 0.38 : gloss ? 0.45 : 0.55,
    clearcoat: gloss ? 1 : 0.15,
    clearcoatRoughness: gloss ? 0.03 : 0.5,
  });
}
const linear = (hex) => new THREE.Color(hex ?? '#ffffff').toArray();
function bodyColor(b) {
  const inner = linear(b.finish === 'natural' ? null : b.color);
  if (b.finish !== 'burst') return () => inner;
  const outer = linear(b.edge);
  return (d) => {
    const t = 1 - ease((d - 9) / 50);
    return inner.map((v, i) => v + (outer[i] - v) * t);
  };
}

/** A photo studio: soft panels above, to the sides and behind the camera. */
function studio() {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: '#6f6c68', side: THREE.BackSide }));
  scene.add(room);
  const panel = (x, y, z, w, h, power) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power * 0.97), side: THREE.DoubleSide }));
    p.position.set(x, y, z);
    p.lookAt(0, 0, 0);
    scene.add(p);
  };
  panel(-2, 8.5, 4, 12, 3.4, 7);
  panel(-8.5, 2, 5, 2, 8, 5);
  panel(8.5, 1, 3, 1.6, 9, 5);
  panel(3, -8.5, 5, 9, 1.6, 1.8);
  // Behind the camera: strips of different brightness, so flat metal has something to show.
  [1.6, 1.1, 0.8, 1.5, 0.35, 0.25, 1.2, 0.9, 0.3, 0.2, 0.7, 0.35].forEach((power, i) => panel(0, 4.6 - i * 0.85, 9.6, 19, 0.85, power));
  return scene;
}

// Height in pixels of the row of view buttons over the bottom of the stage.
const BAR = 56;

// --- the view --------------------------------------------------------------------
export function create3D(host, { onPick, onLost, onTurn }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  host.append(canvas);

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(studio(), 0.02).texture;
  scene.environmentIntensity = 0.8;
  pm.dispose();
  const camera = new THREE.PerspectiveCamera(20, 1, 300, 12000);
  const key = new THREE.DirectionalLight('#fff6ea', 1.9);
  key.position.set(-500, 1100, 1500);
  key.castShadow = true;
  const mapSize = Math.min(innerWidth, innerHeight) < 600 ? 1024 : 2048;
  key.shadow.mapSize.set(mapSize, mapSize);
  Object.assign(key.shadow.camera, { left: -620, right: 620, top: 420, bottom: -420, near: 500, far: 3200 });
  key.shadow.normalBias = 0.7;
  key.shadow.radius = 3;
  scene.add(key);
  const pivot = new THREE.Group();
  const guitar = new THREE.Group();
  pivot.add(guitar);
  scene.add(pivot);

  const parts = new Map(); // part name -> { key, group }
  let queued = false;
  let ratio = Math.min(devicePixelRatio || 1, 2);
  let sharp = ratio;
  let tall = 400;
  const draw = () => {
    queued = false;
    step();
    const { x, y, w, h, yaw, pitch, zoom } = now;
    guitar.position.set(-x * guitar.scale.x, y, 10);
    pivot.rotation.set(pitch, yaw, 0);
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const dist = Math.max((h / 2 / half) * (tall / (tall - BAR)), w / 2 / (half * camera.aspect)) / zoom;
    camera.position.set(0, 0, dist);
    renderer.render(scene, camera);
  };
  const ask = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(draw);
    }
  };

  // A slow device gets fewer pixels while things move, and a sharp picture at rest.
  let rest = 0;
  let last = 0;
  const moving = () => {
    const t = performance.now();
    if (t - last < 400 && t - last > 45 && ratio > 1) setRatio(Math.max(1, ratio * 0.75));
    last = t;
    clearTimeout(rest);
    rest = setTimeout(() => ratio !== sharp && (setRatio(sharp), ask()), 220);
  };
  function setRatio(r) {
    ratio = r;
    renderer.setPixelRatio(r);
  }

  const now = { x: 300, y: 0, w: 1120, h: 430, yaw: 0, pitch: 0, zoom: 1 };
  let goal = null;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  function step() {
    if (!goal) return;
    const t = Math.min(1, (performance.now() - goal.start) / goal.time);
    const e = ease(t);
    for (const k of Object.keys(goal.to)) now[k] = goal.from[k] + (goal.to[k] - goal.from[k]) * e;
    if (t < 1) {
      moving();
      ask();
    } else goal = null;
  }
  function go(to) {
    goal = { from: { ...now }, to, start: performance.now(), time: still.matches ? 1 : 650 };
    ask();
  }

  // One finger or the mouse turns the guitar, two fingers or the wheel zoom.
  const held = new Map();
  let travelled = 0;
  let spread = 0;
  const gap = () => {
    const [a, b] = [...held.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  const zoomBy = (k) => {
    now.zoom = Math.min(6, Math.max(0.7, now.zoom * k));
    moving();
    ask();
  };
  const turnBy = (dx, dy) => {
    goal = null;
    now.yaw += dx;
    now.pitch = Math.max(-1.45, Math.min(1.45, now.pitch + dy));
    moving();
    ask();
    onTurn?.(Math.cos(now.yaw) >= 0 ? 'front' : 'back');
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    held.set(e.pointerId, [e.clientX, e.clientY]);
    if (held.size === 1) travelled = 0;
    if (held.size === 2) spread = gap();
  });
  canvas.addEventListener('pointermove', (e) => {
    const from = held.get(e.pointerId);
    if (!from) return;
    held.set(e.pointerId, [e.clientX, e.clientY]);
    const dx = e.clientX - from[0];
    const dy = e.clientY - from[1];
    travelled += Math.abs(dx) + Math.abs(dy);
    if (held.size === 1) turnBy(dx * 0.008, dy * 0.008);
    else if (held.size === 2) {
      const g = gap();
      if (spread) zoomBy(g / spread);
      spread = g;
      travelled = 99;
    }
  });
  const release = (e) => {
    if (held.delete(e.pointerId) && e.type === 'pointerup' && !held.size && travelled < 6) pick(e);
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomBy(Math.exp(-e.deltaY * 0.0014));
  }, { passive: false });
  function pick(e) {
    const box = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), camera);
    const targets = [...parts].filter(([name]) => name !== 'strings').map(([, p]) => p.group);
    const hit = ray.intersectObjects(targets, true)[0];
    if (hit) onPick?.(hit.object.userData.part);
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    onLost?.();
  });

  function resize() {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    tall = h;
    camera.aspect = w / h;
    camera.setViewOffset(w, h, 0, BAR / 2, w, h); // centre the guitar above the view buttons
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    ask();
  }
  const watcher = new ResizeObserver(resize);
  watcher.observe(host);
  resize();

  function buildPart(name, solids, frames) {
    const group = new THREE.Group();
    const buckets = new Map(); // one mesh for each material in each frame
    const bucket = (frame, mat) => {
      const id = `${frame} ${JSON.stringify(mat)}`;
      if (!buckets.has(id)) buckets.set(id, { frame, mat, mesh: new Mesh() });
      return buckets.get(id).mesh;
    };
    const put = (mesh, mat, frame = 'body', own = false) => {
      if (!mesh.p.length) return;
      const m = new THREE.Mesh(mesh.geometry(), mat);
      m.castShadow = m.receiveShadow = true;
      m.userData = { part: name, own };
      const f = frames[frame];
      m.position.set(...f.at);
      m.rotation.y = f.tilt;
      group.add(m);
    };
    for (const s of solids) {
      if (s.type === 'body') {
        const built = bodyMeshes(s);
        put(built.top, finishMaterial(s, s.topWood === 'none' ? s.bodyWood : s.topWood), 'body', true);
        put(built.base, finishMaterial(s, s.bodyWood), 'body', true);
        if (s.binding) put(built.strip, material({ kind: 'plastic', color: s.binding }));
      } else if (s.mat.kind === 'headface') {
        const [cap, side] = [new Mesh(), new Mesh()];
        addSlab(cap, side, s);
        // Only the face is coloured; the back and edges stay neck wood.
        const face = new Mesh();
        for (let i = 0; i < cap.p.length; i += 9) {
          if (cap.n[i + 2] < 0) continue;
          face.p.push(...cap.p.slice(i, i + 9).map((v, k) => (k % 3 === 2 ? v + 0.08 : v)));
          face.n.push(...cap.n.slice(i, i + 9));
          face.uv.push(...cap.uv.slice((i / 3) * 2, (i / 3) * 2 + 6));
        }
        const look = s.mat.match ? { ...s.mat.body, finish: s.mat.body.finish === 'burst' ? 'stain' : s.mat.body.finish } : { finish: 'solid', color: '#141416', sheen: 'gloss' };
        const tone = linear(look.finish === 'natural' ? null : look.color);
        for (let i = 0; i < face.p.length; i += 3) face.c.push(...tone);
        put(face, finishMaterial(look, look.topWood && look.topWood !== 'none' ? look.topWood : look.bodyWood), s.frame, true);
        const woodMat = material({ kind: 'wood', wood: s.mat.wood, lacquer: true });
        put(cap, woodMat, s.frame);
        put(side, woodMat, s.frame);
      } else {
        const { side, ...mat } = s.mat;
        const mesh = bucket(s.frame, mat);
        if (s.type === 'slab') addSlab(mesh, side ? bucket(s.frame, { kind: 'plastic', color: side }) : mesh, s);
        if (s.type === 'turn') addTurn(mesh, s);
        if (s.type === 'rod') addRod(mesh, s);
        if (s.type === 'neck') addNeck(mesh, s);
        if (s.type === 'board') addBoard(mesh, s.binding ? bucket(s.frame, { kind: 'plastic', color: s.binding }) : mesh, s);
        if (s.type === 'fret') addFret(mesh, s);
        if (s.type === 'inlay') addFilm(mesh, s.pts, (x, y) => s.top - sag(y, s.radius) + 0.07, 4);
        if (s.type === 'overlay') addFilm(mesh, s.pts, (x, y) => s.surface ? s.lift - frontDrop({ ...s.surface, round: 0 }, x, y, depthIn(s.surface.outline, x, y)) : s.lift, 8);
      }
    }
    for (const b of buckets.values()) put(b.mesh, material(b.mat), b.frame);
    return group;
  }

  return {
    canvas,
    /** Rebuild only the parts whose solids changed. */
    update(model, leftHanded) {
      guitar.scale.x = leftHanded ? -1 : 1;
      const wanted = Map.groupBy ? Map.groupBy(model.solids, (s) => s.part) : model.solids.reduce((m, s) => m.set(s.part, [...(m.get(s.part) ?? []), s]), new Map());
      for (const name of new Set([...wanted.keys(), ...parts.keys()])) {
        const solids = wanted.get(name);
        const id = solids && JSON.stringify([solids, model.frames]);
        const old = parts.get(name);
        if (old?.id === id) continue;
        if (old) {
          guitar.remove(old.group);
          old.group.traverse((o) => {
            o.geometry?.dispose();
            if (o.userData.own) o.material.dispose();
          });
          parts.delete(name);
        }
        if (solids) {
          const group = buildPart(name, solids, model.frames);
          parts.set(name, { id, group });
          guitar.add(group);
        }
      }
      ask();
    },
    /** Move to a framed area [x, y, width, height] and a side. */
    look([x, y, w, h], side) {
      const base = Math.round(now.yaw / (2 * Math.PI)) * 2 * Math.PI;
      go({ x, y, w, h, zoom: 1, pitch: 0.1, yaw: base + (side === 'back' ? Math.PI : 0) - 0.16 });
    },
    turnBy,
    zoomBy,
    /** A picture of one side, for saving. */
    snapshot([x, y, w, h], side, width = 2000) {
      const keep = { ...now };
      goal = null;
      Object.assign(now, { x, y, w, h, zoom: 1, pitch: 0, yaw: side === 'back' ? Math.PI : 0 });
      camera.aspect = w / h;
      camera.clearViewOffset();
      renderer.setPixelRatio(1);
      renderer.setSize(width, Math.round((width * h) / w), false);
      draw();
      const shot = document.createElement('canvas');
      shot.width = canvas.width;
      shot.height = canvas.height;
      shot.getContext('2d').drawImage(canvas, 0, 0);
      Object.assign(now, keep);
      resize();
      return shot;
    },
    destroy() {
      watcher.disconnect();
      renderer.dispose();
      canvas.remove();
    },
  };
}
