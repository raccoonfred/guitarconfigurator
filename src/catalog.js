// The parts list. This is the file to edit when the range changes.
//
// Add an option by adding a line. Its id goes into saved links, so never rename
// one that clients may already have used; ids are letters and digits only.
// `price` is optional and is added to SETTINGS.basePrice.
// ALL PRICES HERE ARE PLACEHOLDERS until the builder confirms them.

export const SETTINGS = {
  title: 'Guitar builder',
  showPrices: true,
  currency: 'EUR',
  basePrice: 1200,
  // Where quote requests go. An endpoint receives the request as JSON; an email
  // address opens the client's mail app. With neither, the client can only copy it.
  quoteEndpoint: '',
  quoteEmail: '',
};

const o = (id, name, extra) => ({ id, name, ...extra });

export const COLORS = [
  o('black', 'Black', { color: '#17171a' }), o('white', 'Vintage white', { color: '#ece6d4' }),
  o('cream', 'Butterscotch', { color: '#e0a648' }), o('honey', 'Honey', { color: '#d98a24' }),
  o('tobacco', 'Tobacco', { color: '#5a2d14' }), o('cherry', 'Cherry', { color: '#9c1b20' }),
  o('red', 'Bright red', { color: '#d8402c' }), o('orange', 'Orange', { color: '#e2701a' }),
  o('pink', 'Shell pink', { color: '#efb3a8' }), o('seafoam', 'Seafoam', { color: '#a5d3bd' }),
  o('teal', 'Teal', { color: '#0f7f86' }), o('sky', 'Sky blue', { color: '#8fc4d8' }),
  o('blue', 'Ocean blue', { color: '#1b4fa0' }), o('purple', 'Violet', { color: '#5b2f86' }),
  o('green', 'Racing green', { color: '#1d4d36' }), o('silver', 'Silver', { color: '#a9adb2' }),
];

const PICKUPS = [
  o('none', 'None'), o('single', 'Single coil', { price: 90, note: '84 x 18 mm' }), o('humbucker', 'Humbucker', { price: 120, note: '70 x 38 mm' }), o('p90', 'P90', { price: 110, note: 'Soapbar, 86 x 46 mm' }),
  o('mini', 'Mini humbucker', { price: 120, note: '67 x 29 mm' }), o('rail', 'Rail humbucker', { price: 130, note: '70 x 38 mm' }), o('lipstick', 'Lipstick tube', { price: 100, note: '80 x 14 mm' }), o('gold', 'Filter-style humbucker', { price: 140, note: '70 x 36 mm' }),
];

const isBurst = (s) => s.finish === 'burst';
const usesWood = (s) => ['natural', 'stain', 'burst'].includes(s.finish);
const has = (s, ...types) => [s.pickupNeck, s.pickupMiddle, s.pickupBridge].some((p) => types.includes(p));

// kind: 'cards' shows a drawing of each option, 'swatch' a colour or wood, 'chips' text only.
// spec: true marks details that go on the build sheet but do not change the picture.
export const STEPS = [
  { id: 'body', name: 'Body', view: 'whole', fields: [
    { id: 'shape', name: 'Shape', kind: 'cards', options: [
      o('doublecut', 'S-style'), o('singlecut', 'T-style'), o('carved', 'LP-style', { price: 180 }),
      o('twinhorn', 'SG-style'), o('offset', 'Offset', { price: 60 }), o('modern', 'Superstrat'), o('vee', 'V-style', { price: 60 }),
      o('angular', 'X-style', { price: 60 }), o('semihollow', 'ES-style', { price: 420 })] },
    { id: 'bodyWood', name: 'Body wood', kind: 'swatch', options: [
      o('alder', 'Alder'), o('ash', 'Swamp ash', { price: 60 }), o('mahogany', 'Mahogany', { price: 60 }), o('basswood', 'Basswood'),
      o('korina', 'Korina', { price: 140 }), o('walnut', 'Walnut', { price: 110 })] },
    { id: 'topWood', name: 'Top', kind: 'swatch', options: [
      o('none', 'No top'), o('maple', 'Plain maple', { price: 120 }), o('flame', 'Flame maple', { price: 220 }), o('quilt', 'Quilted maple', { price: 260 }),
      o('spalted', 'Spalted maple', { price: 240 }), o('burl', 'Poplar burl', { price: 240 })] },
    { id: 'chamber', name: 'Construction', kind: 'chips', options: [
      o('solid', 'Solid'), o('fhole', 'Semi-hollow with f-holes', { price: 180 })] },
    { id: 'stringCount', name: 'Strings', kind: 'chips', options: [
      o('six', '6 strings', { count: 6, note: '43 mm nut' }), o('seven', '7 strings', { price: 150, count: 7, note: '48 mm nut' }), o('eight', '8 strings', { price: 280, count: 8, note: '55 mm nut' })] },
    { id: 'hand', name: 'Playing hand', kind: 'chips', options: [o('right', 'Right-handed'), o('left', 'Left-handed', { price: 60 })] },
  ] },
  { id: 'finish', name: 'Finish', view: 'body', fields: [
    { id: 'finish', name: 'Finish', kind: 'chips', options: [
      o('natural', 'Natural clear'), o('stain', 'Transparent colour', { price: 60 }), o('burst', 'Burst', { price: 120 }), o('solid', 'Solid colour', { price: 80 }),
      o('metallic', 'Metallic', { price: 130 })] },
    { id: 'color', name: 'Colour', kind: 'swatch', custom: true, options: COLORS, show: (s) => s.finish !== 'natural' },
    { id: 'edge', name: 'Burst edge', kind: 'swatch', custom: true, options: COLORS, show: isBurst },
    { id: 'sheen', name: 'Sheen', kind: 'chips', options: [o('gloss', 'Gloss', { price: 60 }), o('satin', 'Satin')] },
    { id: 'binding', name: 'Body binding', kind: 'swatch', options: [
      o('none', 'None'), o('cream', 'Cream', { price: 90, color: '#eadfb8' }), o('white', 'White', { price: 90, color: '#f6f5f0' }),
      o('black', 'Black', { price: 90, color: '#1a1a1c' }), o('tortoise', 'Tortoise', { price: 90, color: '#6b2a17' })] },
    { id: 'guard', name: 'Pickguard', kind: 'swatch', options: [
      o('none', 'None'), o('white', 'White', { price: 25, color: '#f1efe8' }), o('mint', 'Mint', { price: 25, color: '#dbe5cf' }),
      o('black', 'Black', { price: 25, color: '#1c1c1f' }), o('cream', 'Cream', { price: 25, color: '#e8dcb4' }),
      o('tortoise', 'Tortoise', { price: 40, color: '#6b2616' }), o('pearl', 'White pearl', { price: 40, color: '#e6e8e8' }),
      o('gold', 'Gold anodised', { price: 55, color: '#c9a45a' })] },
  ] },
  { id: 'neck', name: 'Neck', view: 'neck', fields: [
    { id: 'neckWood', name: 'Neck wood', kind: 'swatch', options: [
      o('maple', 'Maple'), o('roasted', 'Roasted maple', { price: 110 }), o('mahogany', 'Mahogany'), o('walnut', 'Walnut', { price: 70 }), o('wenge', 'Wenge', { price: 140 })] },
    { id: 'board', name: 'Fretboard', kind: 'swatch', options: [
      o('rosewood', 'Rosewood'), o('ebony', 'Ebony', { price: 90 }), o('maple', 'Maple'), o('roasted', 'Roasted maple', { price: 50 }), o('pauferro', 'Pau ferro')] },
    { id: 'boardBinding', name: 'Fretboard binding', kind: 'swatch', options: [
      o('none', 'None'), o('cream', 'Cream', { price: 70, color: '#eadfb8' }), o('white', 'White', { price: 70, color: '#f6f5f0' }),
      o('black', 'Black', { price: 70, color: '#1a1a1c' })] },
    { id: 'scale', name: 'Scale length', kind: 'chips', options: [
      o('s610', '24" (610 mm)', { mm: 610 }), o('s628', '24.75" (628 mm)', { mm: 628 }), o('s635', '25" (635 mm)', { mm: 635 }),
      o('s648', '25.5" (648 mm)', { mm: 648 }), o('s673', '26.5" (673 mm)', { mm: 673 }), o('s686', '27" (686 mm)', { mm: 686 }), o('s711', '28" (711 mm)', { mm: 711 })] },
    { id: 'joint', name: 'Neck joint', kind: 'chips', options: [o('bolt', 'Bolt-on'), o('set', 'Set neck', { price: 120 }), o('through', 'Neck-through', { price: 280 })] },
    { id: 'profile', name: 'Neck profile', kind: 'chips', options: [
      o('slimc', 'Slim C'), o('c', 'Medium C'), o('v', 'Soft V'), o('u', 'Full U'), o('d', 'Flat D')] },
    { id: 'radius', name: 'Fretboard radius', kind: 'chips', options: [
      o('r7', '7.25"'), o('r9', '9.5"'), o('r12', '12"'), o('r16', '16"'), o('compound', 'Compound 10 to 16"', { price: 60 })] },
  ] },
  { id: 'frets', name: 'Frets and inlays', view: 'neck', fields: [
    { id: 'frets', name: 'Number of frets', kind: 'chips', options: [o('f21', '21', { count: 21 }), o('f22', '22', { count: 22 }), o('f24', '24', { price: 30, count: 24 })] },
    { id: 'fretSize', name: 'Fret size', kind: 'chips', options: [
      o('vintage', 'Vintage narrow', { mm: 2 }), o('medium', 'Medium', { mm: 2.4 }), o('jumbo', 'Medium jumbo', { mm: 2.8 }),
      o('xjumbo', 'Extra jumbo', { mm: 3.2 })] },
    { id: 'fretMetal', name: 'Fret material', kind: 'swatch', options: [
      o('nickel', 'Nickel silver', { color: '#c9c8c0' }), o('steel', 'Stainless steel', { price: 90, color: '#dfe4e8' }),
      o('evo', 'EVO gold', { price: 80, color: '#d9b765' })] },
    { id: 'inlay', name: 'Inlay pattern', kind: 'cards', options: [
      o('none', 'None'), o('dots', 'Dots'), o('offset', 'Offset dots', { price: 20 }), o('blocks', 'Blocks', { price: 90 }), o('trapezoid', 'Trapezoids', { price: 100 }),
      o('shark', 'Shark fins', { price: 110 }), o('diamond', 'Diamonds', { price: 90 }), o('crown', 'Crowns', { price: 130 })] },
    { id: 'inlayMaterial', name: 'Inlay material', kind: 'swatch', show: (s) => s.inlay !== 'none', options: [
      o('pearl', 'Mother of pearl', { color: '#e9ecea' }), o('abalone', 'Abalone', { price: 60, color: '#4fa394' }),
      o('cream', 'Aged cream', { color: '#e6d7a6' }), o('black', 'Black', { color: '#19191b' }),
      o('glow', 'Glow green', { price: 30, color: '#b7f2a4' })] },
  ] },
  { id: 'head', name: 'Headstock and tuners', view: 'head', fields: [
    { id: 'headstock', name: 'Headstock', kind: 'cards', options: [
      o('inline', 'S-style, 6 in line'), o('inlineReverse', 'S-style, reversed'), o('classic33', 'Open-top 3+3'),
      o('modern33', 'Modern 3+3'), o('pointed', 'Pointed'), o('pointedReverse', 'Pointed, reversed'), o('fourtwo', '4+2')] },
    { id: 'headFinish', name: 'Headstock face', kind: 'chips', options: [
      o('natural', 'Neck wood'), o('match', 'Matches the body', { price: 60 }), o('black', 'Black', { price: 30 })] },
    { id: 'nut', name: 'Nut', kind: 'swatch', options: [
      o('bone', 'Bone', { color: '#ece3c8' }), o('synthetic', 'Synthetic ivory', { color: '#f7f6f1' }),
      o('graphite', 'Graphite', { price: 10, color: '#2a2a2d' }), o('brass', 'Brass', { price: 20, color: '#cfa648' }),
      o('roller', 'Roller', { price: 45, color: '#bcc1c6' }), o('locking', 'Locking', { price: 30, color: '#83888d' })] },
    { id: 'tuners', name: 'Tuners', kind: 'cards', options: [
      o('vintage', 'Vintage slotted', { price: 60, note: 'Slotted post, 15:1' }), o('sealed', 'Sealed', { price: 60, note: '10 mm post, 18:1' }), o('locking', 'Locking', { price: 110, note: '10 mm post, 18:1' }), o('open', 'Open gear', { price: 140, note: 'Open gears, 18:1' })] },
    { id: 'tunerButton', name: 'Tuner buttons', kind: 'cards', options: [
      o('oval', 'Oval, metal'), o('kidney', 'Kidney, metal'), o('keystone', 'Keystone, pearl', { price: 10 }),
      o('amber', 'Keystone, amber', { price: 10 }), o('blackoval', 'Oval, black')] },
  ] },
  { id: 'pickups', name: 'Pickups', view: 'face', fields: [
    { id: 'pickupBridge', name: 'Bridge position', kind: 'cards', options: PICKUPS },
    { id: 'pickupMiddle', name: 'Middle position', kind: 'cards', options: PICKUPS },
    { id: 'pickupNeck', name: 'Neck position', kind: 'cards', options: PICKUPS },
    { id: 'pickupColor', name: 'Pickup colour', kind: 'swatch', options: [
      o('black', 'Black', { color: '#1b1b1d' }), o('white', 'White', { color: '#f1efe9' }), o('cream', 'Cream', { color: '#e9ddb6' }),
      o('zebra', 'Black and cream', { color: 'linear-gradient(90deg,#1b1b1d 50%,#e9ddb6 50%)' }),
      o('metal', 'Metal cover', { color: 'linear-gradient(120deg,#f4f5f6,#9a9fa5)' })] },
    { id: 'mount', name: 'Humbucker mounting', kind: 'chips', show: (s) => has(s, 'humbucker', 'rail', 'mini', 'gold'), options: [
      o('ringblack', 'Black ring'), o('ringcream', 'Cream ring'), o('direct', 'Direct, no ring')] },
    { id: 'output', name: 'Pickup voicing', kind: 'chips', spec: true, options: [
      o('vintage', 'Vintage output'), o('medium', 'Medium output'), o('high', 'High output')] },
  ] },
  { id: 'controls', name: 'Controls', view: 'face', fields: [
    { id: 'pots', name: 'Pot layout', kind: 'chips', options: [
      o('v', '1 volume', { labels: ['V'] }), o('vt', '1 volume, 1 tone', { labels: ['V', 'T'] }),
      o('vtt', '1 volume, 2 tones', { price: 10, labels: ['V', 'T', 'T'] }), o('vvt', '2 volumes, 1 tone', { price: 20, labels: ['V', 'V', 'T'] }),
      o('vvtt', '2 volumes, 2 tones', { price: 30, labels: ['V', 'V', 'T', 'T'] })] },
    { id: 'selector', name: 'Pickup selector', kind: 'chips', options: [
      o('none', 'None'), o('toggle3', '3-way toggle', { price: 15 }), o('blade3', '3-way lever', { price: 20 }), o('blade5', '5-way lever', { price: 25 })] },
    { id: 'knob', name: 'Knob style', kind: 'cards', options: [
      o('dome', 'Knurled dome', { price: 10 }), o('flat', 'Knurled flat top', { price: 10 }), o('speed', 'Speed'), o('tophat', 'Top hat'), o('skirt', 'Skirted')] },
    { id: 'knobColor', name: 'Knob colour', kind: 'swatch', show: (s) => !['dome', 'flat'].includes(s.knob), options: [
      o('black', 'Black', { color: '#1b1b1d' }), o('white', 'White', { color: '#f1efe9' }), o('cream', 'Cream', { color: '#e9ddb6' }),
      o('amber', 'Amber', { color: '#c9862b' })] },
    { id: 'potValue', name: 'Pot value', kind: 'chips', spec: true, options: [o('k250', '250k'), o('k500', '500k'), o('m1', '1M')] },
    { id: 'taper', name: 'Pot taper', kind: 'chips', spec: true, options: [o('audio', 'Audio'), o('linear', 'Linear')] },
    { id: 'split', name: 'Push-pull switching', kind: 'chips', spec: true, options: [
      o('none', 'None'), o('coil', 'Coil split', { price: 25 }), o('phase', 'Phase reverse', { price: 25 })] },
    { id: 'jack', name: 'Output jack', kind: 'chips', options: [o('side', 'On the side'), o('top', 'On the face')] },
  ] },
  { id: 'hardware', name: 'Bridge and hardware', view: 'face', fields: [
    { id: 'bridge', name: 'Bridge', kind: 'cards', options: [
      o('hardtail', 'Hardtail', { price: 60, note: '52.5 mm spacing' }), o('trem6', 'Six-screw tremolo', { price: 110, note: '52.5 mm spacing, steel block' }), o('trem2', 'Two-point tremolo', { price: 150, note: 'Knife-edge posts' }), o('locking', 'Locking tremolo', { price: 260, note: 'Double-locking, recessed' }),
      o('stopbar', 'Tune-o-matic and stop bar', { price: 90, note: '74 mm posts' }), o('through', 'Tune-o-matic, strings through', { price: 80, note: 'Ferrules in the back' }), o('wrap', 'Wraparound', { price: 80, note: '82 mm posts' }),
      o('plate', 'T-style plate, three saddles', { price: 70, note: 'Brass barrels' }), o('vibrato', 'Vibrato tailpiece', { price: 210, note: 'Spring arm, with tune-o-matic' })] },
    { id: 'hardware', name: 'Hardware colour', kind: 'swatch', options: [
      o('chrome', 'Chrome', { color: '#cfd4d9' }), o('nickel', 'Aged nickel', { color: '#c2b9a4' }), o('gold', 'Gold', { price: 70, color: '#d6ab4a' }),
      o('black', 'Black', { price: 30, color: '#2b2b2e' }), o('smoke', 'Smoked chrome', { price: 50, color: '#6d7077' })] },
    { id: 'strap', name: 'Strap buttons', kind: 'chips', options: [o('standard', 'Standard'), o('lock', 'Strap locks', { price: 25 })] },
    { id: 'strings', name: 'String gauge', kind: 'chips', spec: true, options: [
      o('g9', '9 to 42'), o('g10', '10 to 46'), o('g11', '11 to 49'), o('g12', '12 to 56')] },
  ] },
];

export const FIELDS = STEPS.flatMap((step) => step.fields);
export const FIELD = Object.fromEntries(FIELDS.map((f) => [f.id, f]));
export const option = (field, id) => FIELD[field].options.find((x) => x.id === id);
export { has, usesWood };

export const DEFAULTS = {
  shape: 'doublecut', bodyWood: 'alder', topWood: 'none', chamber: 'solid', stringCount: 'six', hand: 'right',
  finish: 'burst', color: 'honey', edge: 'tobacco', sheen: 'gloss', binding: 'none', guard: 'mint',
  neckWood: 'maple', board: 'rosewood', boardBinding: 'none', scale: 's648', joint: 'bolt', profile: 'c', radius: 'r9',
  frets: 'f22', fretSize: 'medium', fretMetal: 'nickel', inlay: 'dots', inlayMaterial: 'pearl',
  headstock: 'inline', headFinish: 'natural', nut: 'bone', tuners: 'vintage', tunerButton: 'oval',
  pickupBridge: 'single', pickupMiddle: 'single', pickupNeck: 'single', pickupColor: 'white', mount: 'ringblack', output: 'vintage',
  pots: 'vtt', selector: 'blade5', knob: 'skirt', knobColor: 'white', potValue: 'k250', taper: 'audio', split: 'none', jack: 'top',
  bridge: 'trem6', hardware: 'chrome', strap: 'standard', strings: 'g10',
};

export const PRESETS = [
  { name: 'Sunburst classic', set: {} },
  { name: 'Butterscotch twang', set: { shape: 'singlecut', bodyWood: 'ash', finish: 'stain', color: 'cream', guard: 'black', board: 'maple', inlayMaterial: 'black', pickupMiddle: 'none', pots: 'vt', selector: 'blade3', knob: 'flat', jack: 'side', bridge: 'plate' } },
  { name: 'Flamed cherry', set: { shape: 'carved', bodyWood: 'mahogany', topWood: 'flame', finish: 'burst', color: 'honey', edge: 'cherry', binding: 'cream', guard: 'none', neckWood: 'mahogany', boardBinding: 'cream', scale: 's628', joint: 'set', radius: 'r12', inlay: 'trapezoid', headstock: 'classic33', headFinish: 'black', tunerButton: 'keystone', pickupBridge: 'humbucker', pickupMiddle: 'none', pickupNeck: 'humbucker', pickupColor: 'metal', mount: 'ringcream', pots: 'vvtt', selector: 'toggle3', knob: 'tophat', knobColor: 'amber', potValue: 'k500', jack: 'side', bridge: 'stopbar', hardware: 'nickel' } },
  { name: 'Quilted shredder', set: { shape: 'modern', bodyWood: 'basswood', topWood: 'quilt', finish: 'burst', color: 'teal', edge: 'black', binding: 'none', guard: 'none', neckWood: 'roasted', board: 'ebony', profile: 'slimc', radius: 'r16', frets: 'f24', fretSize: 'xjumbo', fretMetal: 'steel', inlay: 'offset', headstock: 'pointed', headFinish: 'match', nut: 'locking', tuners: 'sealed', tunerButton: 'blackoval', pickupBridge: 'humbucker', pickupMiddle: 'none', pickupNeck: 'humbucker', pickupColor: 'black', mount: 'direct', output: 'high', pots: 'vt', knob: 'dome', potValue: 'k500', split: 'coil', jack: 'side', bridge: 'locking', hardware: 'black', strap: 'lock', strings: 'g9' } },
  { name: 'Seafoam offset', set: { shape: 'offset', finish: 'solid', color: 'seafoam', guard: 'tortoise', boardBinding: 'cream', inlay: 'blocks', pickupBridge: 'p90', pickupMiddle: 'none', pickupNeck: 'p90', pots: 'vt', selector: 'toggle3', knob: 'skirt', potValue: 'k500', bridge: 'vibrato', headFinish: 'match' } },
  { name: 'Korina V', set: { shape: 'vee', bodyWood: 'korina', finish: 'natural', guard: 'white', neckWood: 'mahogany', scale: 's628', joint: 'set', headstock: 'modern33', tunerButton: 'kidney', tuners: 'sealed', pickupBridge: 'humbucker', pickupMiddle: 'none', pickupNeck: 'humbucker', pickupColor: 'metal', pots: 'vvt', selector: 'toggle3', knob: 'tophat', knobColor: 'black', potValue: 'k500', jack: 'side', bridge: 'through', hardware: 'gold' } },
];
