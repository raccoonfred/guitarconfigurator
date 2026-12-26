import { STEPS, FIELDS, FIELD, DEFAULTS, PRESETS, SETTINGS, option } from './catalog.js';
import { settle, blocked, clean, encode, decode, label, visible, price } from './rules.js';
import { buildModel } from './model.js';
import { flatSVG, thumb, hasThumb } from './flat.js';
import { woodPicture, NECK_REGION } from './textures.js';
import { T, LOCALE } from './text.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (v) => new Intl.NumberFormat(LOCALE, { style: 'currency', currency: SETTINGS.currency, maximumFractionDigits: 0 }).format(v);
const STORE = 'guitar-design';
const stored = () => {
  try {
    return JSON.parse(localStorage.getItem(STORE));
  } catch {
    return null;
  }
};

let state = decode(location.hash) ?? clean(stored() ?? DEFAULTS);
let past = [];
let future = [];
let step = 0;
let side = 'front';
let model;
let view3d = null;
const QUOTE = STEPS.length;

// --- picture --------------------------------------------------------------------------
function frame(view) {
  const [x0, y0, x1, y1] = model.bodyBox;
  const S = model.scale;
  const end = S + model.headLength;
  return {
    whole: [(x0 + end) / 2, 0, end - x0 + 50, y1 - y0 + 50],
    body: [(x0 + x1) / 2 + 20, 0, x1 - x0 + 90, y1 - y0 + 40],
    neck: [(model.boardEnd + S) / 2, 0, S - model.boardEnd + 60, 130],
    head: [S + model.headLength / 2, 0, model.headLength + 70, 170],
    face: [36, 26, 370, 300],
  }[view];
}
const viewOf = () => (step === QUOTE ? 'whole' : STEPS[step].view);
let view = 'whole';

function drawFlat() {
  $('flat').innerHTML = flatSVG(model, frame(view), { side, left: state.hand === 'left' });
}
function draw() {
  model = buildModel(state);
  if (view3d) view3d.update(model, state.hand === 'left');
  else drawFlat();
  $('flat').setAttribute('aria-label', `${label('shape', state.shape)}, ${label('finish', state.finish)}`);
}
function look(nextView = view, nextSide = side) {
  view = nextView;
  side = nextSide;
  showSide(side);
  if (view3d) view3d.look(frame(view), side);
  else drawFlat();
}
function showSide(now) {
  side = now;
  $('front').setAttribute('aria-pressed', now === 'front');
  $('back').setAttribute('aria-pressed', now === 'back');
}

async function start3d() {
  try {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('no webgl2');
    const { create3D } = await import('./render3d.js');
    view3d = create3D($('solid'), {
      onPick: (part) => {
        const to = { body: 'body', guard: 'finish', neck: 'neck', board: 'neck', inlay: 'frets', nut: 'head', head: 'head', tuners: 'head', bridge: 'hardware', strap: 'hardware', back: 'body' }[part]
          ?? (part.startsWith('pickup') ? 'pickups' : 'controls');
        open(STEPS.findIndex((s) => s.id === to), { move: false });
      },
      onLost: dropTo2d,
      onTurn: (now) => {
        $('hint').textContent = '';
        showSide(now);
      },
    });
    view3d.update(model, state.hand === 'left');
    view3d.look(frame(view), side);
    document.body.classList.add('ready3d');
    $('hint').textContent = T.hint;
  } catch {
    dropTo2d();
  }
}
function dropTo2d() {
  view3d?.destroy();
  view3d = null;
  document.body.classList.remove('ready3d');
  $('in').hidden = $('out').hidden = true;
  $('hint').textContent = T.flat;
  drawFlat();
}

// --- choices --------------------------------------------------------------------------
let noteTimer;
function say(text) {
  $('note').textContent = text;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => ($('note').textContent = ''), 3000 + text.length * 45);
}
let lastPick = { field: '', at: 0 };
function apply(next, { record = true } = {}) {
  if (record) {
    past = [...past.slice(-60), state];
    future = [];
  }
  state = next;
  try {
    localStorage.setItem(STORE, JSON.stringify(state));
  } catch { /* private browsing: the design still works, it is just not remembered */ }
  draw();
  sync();
}
function choose(field, value) {
  const { state: next, notes } = settle({ ...state, [field]: value }, field);
  // Dragging through the colour picker is one step to undo, not fifty.
  const same = lastPick.field === field && FIELD[field].custom && value[0] === 'c' && Date.now() - lastPick.at < 1200;
  lastPick = { field, at: Date.now() };
  apply(next, { record: !same });
  if (notes.length) say(notes.join(' '));
}
function travel(from, to) {
  if (!from.length) return;
  to.push(state);
  apply(from.pop(), { record: false });
}
function surprise() {
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const raw = { ...state };
  for (const f of FIELDS) if (!['hand', 'stringCount'].includes(f.id)) raw[f.id] = pick(f.options).id;
  // Neutral trim keeps a random guitar looking like one somebody meant.
  raw.edge = pick(['black', 'tobacco', 'cherry']);
  raw.pickupMiddle = pick(['none', 'none', 'single']);
  raw.headFinish = pick(['natural', 'match', 'black']);
  apply(settle(raw, 'topWood').state);
}

// --- panel -------------------------------------------------------------------------------
const WOODY = ['bodyWood', 'topWood', 'neckWood', 'board'];
const swatches = new Map();
function swatch(field, o) {
  if (o.id === 'none') return '<span class="dot none"></span>';
  if (!WOODY.includes(field)) return `<span class="dot" style="background:${o.color}"></span>`;
  if (!swatches.has(o.id)) {
    const c = document.createElement('canvas');
    c.width = c.height = 60;
    c.getContext('2d').drawImage(woodPicture(o.id, { region: NECK_REGION }), 300, 20, 90, 90, 0, 0, 60, 60);
    swatches.set(o.id, c.toDataURL('image/jpeg', 0.8));
  }
  return `<span class="dot" style="background-image:url(${swatches.get(o.id)})"></span>`;
}
const cost = (o) => (SETTINGS.showPrices && o.price ? `+${money(o.price)}` : '');
function optionHTML(f, o) {
  const art = f.kind === 'cards' && hasThumb(f.id) ? thumb(f.id, o.id) : f.kind === 'swatch' ? swatch(f.id, o) : '';
  const small = [o.note, cost(o)].filter(Boolean).map((t) => `<small>${esc(t)}</small>`).join('');
  return `<label class="option"><input type="radio" name="${f.id}" value="${o.id}">${art}<span>${esc(o.name)}${small}</span></label>`;
}
function fieldHTML(f) {
  const custom = f.custom ? `<label class="option"><input type="color" id="custom-${f.id}" data-field="${f.id}" value="#808080"><span>${T.custom}</span></label>` : '';
  return `<fieldset data-field="${f.id}"><legend>${esc(f.name)}</legend>${f.spec ? `<p class="help">${T.spec}</p>` : ''}
    <div class="options ${f.kind}">${f.options.map((o) => optionHTML(f, o)).join('')}${custom}</div></fieldset>`;
}
function renderPanel() {
  if (step === QUOTE) {
    renderQuote();
    return;
  }
  const start = step === 0 ? `<div class="start"><span>${T.start}</span>${PRESETS.map((p, i) => `<button type="button" data-preset="${i}">${esc(p.name)}</button>`).join('')}</div>` : '';
  $('panel').innerHTML = `${start}<div class="fields">${STEPS[step].fields.map(fieldHTML).join('')}</div>`;
}
/** Bring what is already on the page in line with the design, without redrawing it. */
function sync() {
  $('price').innerHTML = SETTINGS.showPrices ? `${T.estimate}<b>${esc(money(price(state)))}</b>` : '';
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  for (const set of $('panel').querySelectorAll('fieldset')) {
    const f = FIELD[set.dataset.field];
    set.hidden = !visible(state, f);
    for (const input of set.querySelectorAll('input[type=radio]')) {
      input.checked = state[f.id] === input.value;
      const why = input.checked ? '' : blocked(state, f.id, input.value);
      input.disabled = !!why;
      input.closest('label').title = why;
    }
    const own = set.querySelector('input[type=color]');
    if (own) own.value = option(f.id, state[f.id])?.color ?? `#${state[f.id].slice(1)}`;
  }
  if (step === QUOTE) renderSheet();
}
function open(index, { move = true } = {}) {
  step = Math.max(0, Math.min(QUOTE, index));
  [...$('steps').children].forEach((b, i) => {
    b.setAttribute('aria-selected', i === step);
    b.tabIndex = i === step ? 0 : -1;
  });
  const tab = $('steps').children[step];
  $('steps').scrollTo({ left: tab.offsetLeft - $('steps').clientWidth / 2 + tab.offsetWidth / 2, behavior: 'smooth' });
  $('previous').disabled = step === 0;
  $('next').textContent = step >= QUOTE - 1 ? T.toQuote : `${T.next}: ${STEPS[step + 1].name}`;
  $('next').hidden = step === QUOTE;
  renderPanel();
  $('panel').scrollTop = 0;
  sync();
  if (move) look(viewOf(), side);
}

// --- quote ----------------------------------------------------------------------------------
const chosen = () => STEPS.flatMap((s) => s.fields.filter((f) => visible(state, f)).map((f) => ({ name: f.name, value: label(f.id, state[f.id]), price: option(f.id, state[f.id])?.price ?? 0 })));
const designLink = () => `${location.href.split('#')[0]}#${encode(state)}`;
const embedded = 'claude' in window; // shown inside claude.ai, where downloads are blocked
const typed = { name: '', email: '', phone: '', message: '' };

function renderQuote() {
  $('panel').innerHTML = `<div class="quote">
    <div><h2>${T.sheet}</h2><dl id="sheet"></dl></div>
    <form id="form"><h2>${T.ask}</h2>
      <label>${T.name}<input id="name" name="name" autocomplete="name" required></label>
      <label>${T.email}<input id="email" name="email" type="email" autocomplete="email" required></label>
      <label>${T.phone}<input id="phone" name="phone" type="tel" autocomplete="tel"></label>
      <label>${T.message}<textarea id="message" name="message"></textarea></label>
      <div class="row"><button class="main" id="send">${T.send}</button><button type="button" id="copy">${T.copy}</button>${embedded ? '' : `<button type="button" id="save">${T.image}</button>`}</div>
      <p id="result" role="status"></p><pre id="request" hidden></pre>
    </form></div>`;
  for (const k of Object.keys(typed)) $(k).value = typed[k];
}
function renderSheet() {
  const row = (name, value, amount) => `<div><dt>${esc(name)}</dt><dd>${esc(value)}</dd><dd>${amount ? esc(money(amount)) : ''}</dd></div>`;
  $('sheet').innerHTML = (SETTINGS.showPrices ? row(T.base, '', SETTINGS.basePrice) : '')
    + chosen().map((c) => row(c.name, c.value, SETTINGS.showPrices && c.price)).join('')
    + (SETTINGS.showPrices ? `<div class="total"><dt>${T.total}</dt><dd></dd><dd>${esc(money(price(state)))}</dd></div><p class="help">${T.totalNote}</p>` : '');
}
function requestText() {
  const who = [['name', T.name], ['email', T.email], ['phone', T.phone], ['message', T.message]]
    .filter(([k]) => typed[k]).map(([k, t]) => `${t.replace(/ \(.*/, '')}: ${typed[k]}`);
  return [...who, '', ...chosen().map((c) => `${c.name}: ${c.value}`), '', SETTINGS.showPrices ? `${T.total}: ${money(price(state))}` : '', designLink()].join('\n').trim();
}
async function send() {
  const result = $('result');
  if (SETTINGS.quoteEndpoint) {
    $('send').disabled = true;
    result.textContent = T.sending;
    try {
      const res = await fetch(SETTINGS.quoteEndpoint, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...typed, design: state, link: designLink(), estimate: price(state), currency: SETTINGS.currency, summary: requestText() }),
      });
      if (!res.ok) throw new Error(res.status);
      result.textContent = T.sent;
    } catch {
      result.textContent = T.failed;
      showRequest();
    }
    $('send').disabled = false;
  } else if (SETTINGS.quoteEmail) {
    location.href = `mailto:${SETTINGS.quoteEmail}?subject=${encodeURIComponent(`${T.ask}: ${label('shape', state.shape)}`)}&body=${encodeURIComponent(requestText())}`;
    result.textContent = T.mailed;
  } else {
    result.textContent = T.notSet;
    showRequest();
  }
}
function showRequest() {
  $('request').hidden = false;
  $('request').textContent = requestText();
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
async function savePictures() {
  for (const which of ['front', 'back']) {
    let href;
    if (view3d) href = view3d.snapshot(frame('whole'), which).toDataURL('image/png');
    else href = URL.createObjectURL(new Blob([flatSVG(model, frame('whole'), { side: which, left: state.hand === 'left' })], { type: 'image/svg+xml' }));
    const a = Object.assign(document.createElement('a'), { href, download: `guitar-${which}.${view3d ? 'png' : 'svg'}` });
    a.click();
  }
}

// --- wiring ------------------------------------------------------------------------------------
document.title = $('title').textContent = SETTINGS.title;
document.documentElement.lang = LOCALE;
for (const k of ['undo', 'redo', 'surprise', 'share', 'front', 'back', 'whole']) $(k).textContent = T[k];
$('previous').textContent = T.previous;
$('in').ariaLabel = T.zoomIn;
$('out').ariaLabel = T.zoomOut;
$('steps').innerHTML = [...STEPS.map((s) => s.name), T.quote].map((name) => `<button type="button" role="tab">${esc(name)}</button>`).join('');

$('steps').addEventListener('click', (e) => {
  const i = [...$('steps').children].indexOf(e.target.closest('button'));
  if (i >= 0) open(i);
});
$('steps').addEventListener('keydown', (e) => {
  const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!by) return;
  e.preventDefault();
  open(step + by);
  $('steps').children[step].focus();
});
$('panel').addEventListener('change', (e) => e.target.type === 'radio' && choose(e.target.name, e.target.value));
$('panel').addEventListener('input', (e) => {
  if (e.target.type === 'color') choose(e.target.dataset.field, `c${e.target.value.slice(1).toLowerCase()}`);
  if (e.target.id in typed) typed[e.target.id] = e.target.value;
});
$('panel').addEventListener('click', async (e) => {
  const preset = e.target.closest('[data-preset]');
  if (preset) apply(settle({ ...DEFAULTS, ...PRESETS[preset.dataset.preset].set, hand: state.hand }).state);
  if (e.target.id === 'save') savePictures();
  if (e.target.id === 'copy') {
    const done = await copy(requestText());
    $('result').textContent = done ? T.copied : T.noCopy;
    if (!done) showRequest();
  }
});
$('panel').addEventListener('submit', (e) => {
  e.preventDefault();
  send();
});
$('undo').addEventListener('click', () => travel(past, future));
$('redo').addEventListener('click', () => travel(future, past));
$('surprise').addEventListener('click', surprise);
$('share').addEventListener('click', async () => {
  history.replaceState(null, '', `#${encode(state)}`);
  say((await copy(designLink())) ? T.shared : T.noCopy);
});
$('previous').addEventListener('click', () => open(step - 1));
$('next').addEventListener('click', () => open(step + 1));
$('front').addEventListener('click', () => look(view, 'front'));
$('back').addEventListener('click', () => look(view, 'back'));
$('whole').addEventListener('click', () => look('whole'));
$('in').addEventListener('click', () => view3d?.zoomBy(1.3));
$('out').addEventListener('click', () => view3d?.zoomBy(1 / 1.3));
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !/^(text|email|tel|textarea)/.test(e.target.type ?? '')) {
    e.preventDefault();
    if (e.shiftKey) travel(future, past);
    else travel(past, future);
  }
});
window.addEventListener('hashchange', () => {
  const next = decode(location.hash);
  if (next) apply(next);
});

draw();
open(0);
// Let the flat picture and the choices appear before the heavier 3D code loads.
requestAnimationFrame(() => setTimeout(start3d, 0));
