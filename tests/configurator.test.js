import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, FIELD, DEFAULTS, PRESETS, STEPS } from '../src/catalog.js';
import { settle, blocked, clean, encode, decode, price, visible } from '../src/rules.js';
import { buildModel } from '../src/model.js';
import { depthIn } from '../src/geometry.js';

const start = (set = {}) => settle({ ...DEFAULTS, ...set }).state;

test('every default and preset names a real option', () => {
  for (const design of [DEFAULTS, ...PRESETS.map((p) => p.set)]) {
    for (const [field, id] of Object.entries(design)) assert.ok(FIELD[field]?.options.some((o) => o.id === id), `${field}: ${id}`);
  }
  assert.deepEqual(Object.keys(DEFAULTS).sort(), FIELDS.map((f) => f.id).sort());
});

test('ids are unique and safe in links', () => {
  assert.equal(new Set(FIELDS.map((f) => f.id)).size, FIELDS.length);
  for (const f of FIELDS) {
    assert.equal(new Set(f.options.map((o) => o.id)).size, f.options.length, f.id);
    for (const o of f.options) assert.match(o.id, /^[a-zA-Z0-9]+$/);
  }
});

test('presets already fit together', () => {
  for (const p of PRESETS) assert.deepEqual(settle({ ...DEFAULTS, ...p.set }).notes, [], p.name);
});

test('every option on every preset gives a settled, drawable guitar', () => {
  for (const p of PRESETS) {
    for (const f of FIELDS) {
      for (const o of f.options) {
        const s = settle({ ...DEFAULTS, ...p.set, [f.id]: o.id }, f.id).state;
        assert.deepEqual(settle(s).state, s, `${p.name} ${f.id} ${o.id} does not settle`);
        for (const g of FIELDS) assert.equal(blocked(s, g.id, s[g.id]), '', `${p.name} ${f.id}=${o.id} leaves ${g.id}`);
        const bad = [];
        JSON.stringify(buildModel(s), (k, v) => (typeof v === 'number' && !Number.isFinite(v) ? bad.push(k) : v));
        assert.deepEqual(bad, [], `${p.name} ${f.id} ${o.id}`);
      }
    }
  }
});

test('the part just picked wins a conflict', () => {
  assert.equal(settle({ ...start(), nut: 'locking' }, 'nut').state.bridge, 'locking');
  assert.equal(settle({ ...start(), bridge: 'locking' }, 'bridge').state.nut, 'locking');
  const floyd = start({ nut: 'locking', bridge: 'locking' });
  assert.notEqual(settle({ ...floyd, bridge: 'hardtail' }, 'bridge').state.nut, 'locking');
  assert.equal(settle({ ...start({ finish: 'solid' }), topWood: 'flame' }, 'topWood').state.finish, 'stain');
  assert.equal(settle({ ...start(), pickupNeck: 'none', pickupMiddle: 'none', pickupBridge: 'none' }).state.pickupBridge, 'humbucker');
});

test('links bring back the same guitar and ignore rubbish', () => {
  const s = start({ ...PRESETS[2].set, color: 'c12ab9f' });
  assert.deepEqual(decode(`#${encode(s)}`), s);
  assert.equal(decode('#nonsense'), null);
  assert.deepEqual(clean({ shape: '<script>', color: 'c12' }), clean({}));
  assert.equal(decode('#constructor-x-__proto__-y'), null);
});

test('the price is the base plus each visible choice', () => {
  const plain = start();
  assert.equal(price({ ...plain, hardware: 'gold' }) - price(plain), FIELD.hardware.options.find((o) => o.id === 'gold').price);
  const none = start({ inlay: 'none', inlayMaterial: 'abalone' });
  assert.ok(!visible(none, FIELD.inlayMaterial));
  assert.equal(price(none), price({ ...none, inlayMaterial: 'pearl' }));
});

test('knobs, screws and bridges stay on the body', () => {
  for (const shape of FIELD.shape.options) {
    const { solids } = buildModel(start({ shape: shape.id, pots: 'vvtt' }));
    const body = solids.find((s) => s.type === 'body').pts;
    for (const s of solids.filter((x) => x.type === 'turn' && ['knobs', 'bridge', 'selector', 'guard', 'back'].includes(x.part))) {
      assert.ok(depthIn(body, s.at[0], s.at[1]) > 0, `${shape.id}: ${s.part} at ${s.at}`);
    }
  }
});

test('string count reaches every part that carries strings', () => {
  for (const [id, count] of [['six', 6], ['seven', 7], ['eight', 8]]) {
    for (const headstock of FIELD.headstock.options) {
      const { solids } = buildModel(start({ stringCount: id, headstock: headstock.id, bridge: 'hardtail' }));
      assert.equal(solids.filter((s) => s.part === 'strings').length, count);
      assert.equal(solids.filter((s) => s.part === 'tuners' && s.type === 'rod').length, count);
    }
  }
});

test('every step has fields', () => STEPS.forEach((s) => assert.ok(s.fields.length)));
