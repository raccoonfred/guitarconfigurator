// Which parts fit together. settle() repairs a design after a change and says
// what it did; the part the client just picked always wins.
import { FIELDS, FIELD, DEFAULTS, option, has, SETTINGS } from './catalog.js';
import { BODIES } from './shapes.js';

const pickupCount = (s) => ['pickupNeck', 'pickupMiddle', 'pickupBridge'].filter((k) => s[k] !== 'none').length;
const SIX_ONLY = ['trem6', 'plate', 'wrap', 'vibrato'];
const twoVolumes = (s) => ['vvt', 'vvtt'].includes(s.pots);

/** Why an option cannot be used with this body, or '' when it can. */
export function blocked(s, field, id) {
  const body = BODIES[s.shape];
  if (field === 'guard' && id !== 'none' && !body.guard) return 'Not made for this body shape';
  if (field === 'chamber' && id === 'fhole' && !body.fholes) return 'Not available on this body shape';
  if (field === 'selector' && id !== 'none' && pickupCount(s) < 2) return 'Needs two or more pickups';
  if (field === 'selector' && id === 'none' && pickupCount(s) > 1) return 'Two or more pickups need a selector';
  if (field === 'pots' && ['vvt', 'vvtt'].includes(id) && pickupCount(s) < 2) return 'Needs two or more pickups';
  if (field === 'split' && id === 'coil' && !has(s, 'humbucker', 'rail', 'mini', 'gold')) return 'Needs a humbucker';
  if (field === 'split' && id === 'phase' && pickupCount(s) < 2) return 'Needs two or more pickups';
  if (field === 'bridge' && s.stringCount !== 'six' && SIX_ONLY.includes(id)) return 'Only made for 6 strings';
  return '';
}

export function settle(state, changed) {
  const s = { ...state };
  const notes = [];
  const fix = (field, value, note) => {
    s[field] = value;
    notes.push(note);
  };

  if (blocked(s, 'bridge', s.bridge)) {
    if (changed === 'bridge') fix('stringCount', 'six', 'That bridge is only made for 6 strings.');
    else fix('bridge', 'hardtail', 'The bridge you had is only made for 6 strings, so it is now a hardtail.');
  }
  if ((s.nut === 'locking') !== (s.bridge === 'locking')) {
    if (changed === 'nut') {
      if (s.nut === 'locking') fix('bridge', 'locking', 'A locking nut needs a locking tremolo, so the bridge changed too.');
      else fix('bridge', 'trem2', 'A locking tremolo needs a locking nut, so the bridge is now a two-point tremolo.');
    } else if (s.bridge === 'locking') fix('nut', 'locking', 'A locking tremolo needs a locking nut, so the nut changed too.');
    else fix('nut', 'graphite', 'A locking nut only works with a locking tremolo, so the nut is now graphite.');
  }
  if (['solid', 'metallic'].includes(s.finish) && s.topWood !== 'none') {
    if (changed === 'topWood') fix('finish', 'stain', 'An opaque finish would hide that top, so the finish is now transparent.');
    else fix('topWood', 'none', 'An opaque finish hides the wood, so the figured top was removed.');
  }
  if (pickupCount(s) === 0) fix('pickupBridge', 'humbucker', 'A guitar needs at least one pickup, so a bridge humbucker was added.');
  if (blocked(s, 'guard', s.guard)) fix('guard', 'none', 'There is no pickguard for this body shape.');
  if (blocked(s, 'chamber', s.chamber)) fix('chamber', 'solid', 'This body shape is only made solid.');
  if (pickupCount(s) < 2 && s.selector !== 'none') fix('selector', 'none', 'One pickup needs no selector, so it was removed.');
  if (pickupCount(s) > 1 && s.selector === 'none') fix('selector', 'toggle3', 'Two or more pickups need a selector, so a 3-way toggle was added.');
  if (pickupCount(s) < 2 && twoVolumes(s)) fix('pots', 'vt', 'One pickup needs one volume, so the pots are now volume and tone.');
  if (blocked(s, 'split', s.split)) fix('split', 'none', 'That push-pull switching does not work with these pickups, so it was removed.');
  return { state: s, notes };
}

const isCustom = (v) => /^c[0-9a-f]{6}$/.test(v);
export const valid = (field, value) => !!option(field, value) || (!!FIELD[field].custom && isCustom(value));

/** Fill gaps and drop anything unknown, for designs from links or storage. */
export function clean(raw) {
  const s = { ...DEFAULTS };
  for (const f of FIELDS) if (typeof raw?.[f.id] === 'string' && valid(f.id, raw[f.id])) s[f.id] = raw[f.id];
  return settle(s).state;
}

/** A design as "shape-vee-bodyWood-ash-…": every choice is written out, so changing the defaults never alters an old link. */
export const encode = (s) => FIELDS.map((f) => `${f.id}-${s[f.id]}`).join('-');

export function decode(text) {
  const parts = text.replace(/^#/, '').split('-');
  const raw = {};
  for (let i = 0; i + 1 < parts.length; i += 2) if (Object.hasOwn(FIELD, parts[i])) raw[parts[i]] = parts[i + 1];
  return Object.keys(raw).length ? clean(raw) : null;
}

export const label = (field, value) => option(field, value)?.name ?? `Custom #${value.slice(1)}`;
export const visible = (s, f) => !f.show || f.show(s);

export function price(s) {
  return FIELDS.reduce((sum, f) => sum + (visible(s, f) ? option(f.id, s[f.id])?.price ?? 0 : 0), SETTINGS.basePrice);
}
