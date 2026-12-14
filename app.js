import { CATS, STYLES, COLORS, OCCASIONS, TEMPS, nameColor, generate, gaps } from './logic.js';

/* ---------- Outils ---------- */
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const catLabel = (id) => CATS.find((c) => c.id === id)?.label || id;
const isHang = (id) => !!CATS.find((c) => c.id === id)?.hang;

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------- Base locale (IndexedDB) : tes photos restent sur ton appareil ---------- */
const STORES = ['items', 'looks', 'moods'];
let dbp;
function db() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('dressing', 1);
    r.onupgradeneeded = () => STORES.forEach((s) => r.result.createObjectStore(s, { keyPath: 'id' }));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function run(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  });
}
const dbAll = (s) => run(s, 'readonly', (o) => o.getAll());
const dbPut = (s, v) => run(s, 'readwrite', (o) => o.put(v));
const dbDel = (s, id) => run(s, 'readwrite', (o) => o.delete(id));

/* ---------- État ---------- */
const S = {
  items: [], looks: [], moods: [],
  prefs: JSON.parse(localStorage.getItem('prefs') || '{"keywords":[]}'),
  tab: 'armoire', filter: 'all',
  occasion: 'chill', temp: 'doux', deck: [], i: 0,
};
const savePrefs = () => localStorage.setItem('prefs', JSON.stringify(S.prefs));

const urls = new Map();
const url = (o) => {
  if (!urls.has(o.id)) urls.set(o.id, URL.createObjectURL(o.blob));
  return urls.get(o.id);
};

/* ---------- Images : redimensionner, détourer, rogner ---------- */
function loadImg(blob) {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => { URL.revokeObjectURL(u); res(im); };
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('image illisible')); };
    im.src = u;
  });
}
const toBlob = (c, type = 'image/png', q) => new Promise((r) => c.toBlob(r, type, q));

async function resize(blob, max = 900) {
  const im = await loadImg(blob);
  const k = Math.min(1, max / Math.max(im.width, im.height));
  const c = document.createElement('canvas');
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return toBlob(c, 'image/jpeg', 0.9);
}

let remover;
async function loadRemover() {
  if (remover !== undefined) return remover;
  const srcs = [
    'https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.5/+esm',
    'https://esm.sh/@imgly/background-removal@1.5.5',
  ];
  for (const s of srcs) {
    try {
      const m = await import(s);
      remover = m.removeBackground || m.default;
      if (remover) return remover;
    } catch (e) { console.warn('détourage indisponible via', s, e); }
  }
  return (remover = null);
}

async function removeBg(blob, onStatus) {
  try {
    onStatus('Chargement du détourage… (la 1re fois peut prendre un moment)');
    const fn = await loadRemover();
    if (!fn) return null;
    onStatus('Détourage de la photo…');
    const out = await Promise.race([
      fn(blob, { output: { format: 'image/png' } }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('délai dépassé')), 120000)),
    ]);
    return out;
  } catch (e) {
    console.warn('détourage échoué', e);
    return null;
  }
}

// Rogne les bords transparents et mesure la couleur dominante.
async function trimAndColor(blob) {
  const im = await loadImg(blob);
  const c = document.createElement('canvas');
  c.width = im.width; c.height = im.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(im, 0, 0);
  const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
  let x0 = width, y0 = height, x1 = -1, y1 = -1, r = 0, g = 0, b = 0, n = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] > 24) {
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (data[i + 3] > 200 && (x + y) % 3 === 0) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
      }
    }
  }
  if (x1 < 0 || !n) return { blob, color: null };
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04);
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
  x1 = Math.min(width - 1, x1 + pad); y1 = Math.min(height - 1, y1 + pad);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return { blob: await toBlob(out), color: nameColor(r / n, g / n, b / n) };
}

// Couleur approximative quand la photo n'a pas pu être détourée (zone centrale).
async function centerColor(blob) {
  const im = await loadImg(blob);
  const c = document.createElement('canvas');
  c.width = 40; c.height = 40;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(im, im.width * 0.3, im.height * 0.3, im.width * 0.4, im.height * 0.4, 0, 0, 40, 40);
  const d = ctx.getImageData(0, 0, 40, 40).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  const k = d.length / 4;
  return nameColor(r / k, g / k, b / k);
}

/* ---------- Pièces graphiques ---------- */
const HANGER = `<svg class="hanger" viewBox="0 0 100 40" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M50 19v-3c0-3.2 6.4-4.6 6.4-9.4a6.4 6.4 0 1 0-12.8 0"/><path d="M50 19L7 36.5h86z"/></svg>`;

function chipRow(options, isOn, onPick, cls = '') {
  return el('div', { class: `chips ${cls}` }, options.map((o) =>
    el('button', { class: 'chip' + (isOn(o) ? ' on' : ''), onclick: () => onPick(o) }, o.label, o.count != null ? el('small', {}, o.count) : null)));
}

function renderBoard(parts) {
  const uppers = parts.filter((p) => ['haut', 'pull', 'veste'].includes(p.cat));
  const bottom = parts.find((p) => p.cat === 'bas');
  const shoes = parts.find((p) => p.cat === 'chaussures');
  const acc = parts.find((p) => p.cat === 'accessoires');
  const board = el('div', { class: 'board' });
  const put = (it, p) => it && board.append(el('div', { class: 'slot', style: `left:${p.l}%;top:${p.t}%;width:${p.w}%;height:${p.h}%` },
    el('img', { src: url(it), alt: it.name })));
  if (uppers.length >= 2) { put(uppers[1], { l: 1, t: 3, w: 56, h: 43 }); put(uppers[0], { l: 42, t: 8, w: 56, h: 40 }); }
  else put(uppers[0], { l: 20, t: 3, w: 60, h: 44 });
  put(bottom, { l: 24, t: 46, w: 52, h: 34 });
  if (acc) { put(shoes, { l: 3, t: 81, w: 48, h: 17 }); put(acc, { l: 58, t: 80, w: 34, h: 18 }); }
  else put(shoes, { l: 26, t: 81, w: 48, h: 17 });
  return board;
}

/* ---------- Feuille d'ajout / de modification ---------- */
function openSheet(draft, { isNew }) {
  let resolve;
  const promise = new Promise((r) => (resolve = r));
  const st = { ...draft, styles: [...(draft.styles || [])] };
  const overlay = el('div', { class: 'overlay' });
  const sheet = el('div', { class: 'sheet' });
  overlay.append(sheet);

  const img = el('img', { alt: '' });
  const busyText = el('div', {}, '');
  const busy = el('div', { class: 'busy', hidden: true }, el('div', { class: 'spin' }), busyText);
  const preview = el('div', { class: 'preview' }, img, busy);
  const setImage = (b) => { img.src = URL.createObjectURL(b); };
  setImage(st.blob);

  const name = el('input', { type: 'text', placeholder: 'Nom (ex. Pull gris col rond)', value: st.name || '' });
  const catBox = el('div'), styleBox = el('div'), colorBox = el('div');

  const paintCats = () => catBox.replaceChildren(chipRow(CATS, (c) => c.id === st.cat, (c) => { st.cat = c.id; paintCats(); }));
  const paintStyles = () => styleBox.replaceChildren(chipRow(STYLES, (s) => st.styles.includes(s.id), (s) => {
    st.styles = st.styles.includes(s.id) ? st.styles.filter((x) => x !== s.id) : [...st.styles, s.id];
    paintStyles();
  }));
  const paintColors = () => colorBox.replaceChildren(el('div', { class: 'swatches' }, Object.entries(COLORS).map(([k, hex]) =>
    el('button', { class: 'sw' + (st.color === k ? ' on' : ''), style: `background:${hex}`, 'aria-label': k, title: k, onclick: () => { st.color = k; paintColors(); } }))));
  paintCats(); paintStyles(); paintColors();

  const close = (v) => { overlay.remove(); resolve(v); };
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close('cancel'); });

  const save = el('button', { class: 'btn accent', onclick: async () => {
    const rec = { id: st.id, name: name.value.trim() || catLabel(st.cat), cat: st.cat, styles: st.styles, color: st.color, blob: st.blob, createdAt: st.createdAt || Date.now() };
    await dbPut('items', rec);
    const i = S.items.findIndex((x) => x.id === rec.id);
    if (i >= 0) { S.items[i] = rec; urls.delete(rec.id); } else S.items.push(rec);
    close('saved');
  } }, isNew ? 'Ajouter à mon dressing' : 'Enregistrer');
  const cancel = el('button', { class: 'btn ghost', onclick: () => close('cancel') }, isNew ? 'Ignorer' : 'Fermer');
  const del = !isNew && el('button', { class: 'btn danger', onclick: async () => {
    if (!confirm('Supprimer cette pièce ?')) return;
    await dbDel('items', st.id);
    S.items = S.items.filter((x) => x.id !== st.id);
    close('deleted');
  } }, 'Supprimer');

  sheet.append(
    preview,
    el('div', { class: 'label' }, 'Nom'), name,
    el('div', { class: 'label' }, 'Catégorie'), catBox,
    el('div', { class: 'label' }, 'Style (plusieurs possibles)'), styleBox,
    el('div', { class: 'label' }, 'Couleur'), colorBox,
    el('div', { class: 'row' }, save, cancel, del),
  );
  document.body.append(overlay);

  return {
    promise,
    setBusy(msg) { busy.hidden = !msg; busyText.textContent = msg || ''; save.disabled = !!msg; },
    setPhoto(b, color) {
      st.blob = b; setImage(b);
      if (color) { st.color = color; paintColors(); }
    },
  };
}

async function addOne(file) {
  let base;
  try { base = await resize(file); } catch { toast('Photo illisible'); return; }
  const draft = { id: uid(), name: '', cat: 'haut', styles: [], color: null, blob: base };
  const sheet = openSheet(draft, { isNew: true });
  sheet.setBusy('Préparation de la photo…');
  let closed = false;
  sheet.promise.then(() => (closed = true));

  const cut = await removeBg(base, (m) => !closed && sheet.setBusy(m));
  if (closed) return sheet.promise;
  if (cut) {
    const t = await trimAndColor(cut);
    sheet.setPhoto(t.blob, t.color);
  } else {
    sheet.setPhoto(base, await centerColor(base));
    toast('Détourage indisponible : photo gardée telle quelle');
  }
  sheet.setBusy('');
  return sheet.promise;
}

async function addFiles(files) {
  for (const f of files) {
    const r = await addOne(f);
    if (r === 'saved') toast('Ajouté au dressing ✓');
  }
  render();
}

/* ---------- Vue : Armoire ---------- */
function viewArmoire() {
  const root = el('section', { class: 'view' });
  root.append(el('div', { class: 'head' },
    el('div', {}, el('h1', {}, 'Mon dressing'), el('div', { class: 'sub' }, `${S.items.length} pièce${S.items.length > 1 ? 's' : ''}`)),
    el('button', { class: 'btn accent', onclick: () => $('#file-items').click() }, '+ Ajouter')));

  if (!S.items.length) {
    root.append(el('div', { class: 'empty' },
      el('div', { class: 'big' }, '🧥'),
      el('h2', {}, 'Ton dressing est vide'),
      el('p', {}, 'Pose un habit à plat par terre, prends-le en photo : le fond est enlevé et il est rangé par catégorie. Tu peux en choisir plusieurs d’un coup.'),
      el('button', { class: 'btn accent', onclick: () => $('#file-items').click() }, 'Ajouter mes premiers habits')));
    return root;
  }

  const count = (c) => S.items.filter((i) => i.cat === c).length;
  root.append(chipRow(
    [{ id: 'all', label: 'Tout', count: S.items.length }, ...CATS.filter((c) => count(c.id)).map((c) => ({ ...c, count: count(c.id) }))],
    (o) => o.id === S.filter, (o) => { S.filter = o.id; render(); }, 'scroll'));

  const list = S.items.filter((i) => S.filter === 'all' || i.cat === S.filter)
    .sort((a, b) => CATS.findIndex((c) => c.id === a.cat) - CATS.findIndex((c) => c.id === b.cat) || b.createdAt - a.createdAt);
  root.append(el('div', { class: 'grid' }, list.map((it) =>
    el('button', { class: 'piece' + (isHang(it.cat) ? ' hang' : ''), onclick: async () => { await openSheet(it, { isNew: false }).promise; render(); } },
      el('div', { class: 'stage' }, isHang(it.cat) ? el('div', { html: HANGER }).firstChild : null, el('img', { src: url(it), alt: it.name, loading: 'lazy' })),
      el('div', { class: 'meta' }, it.color ? el('i', { class: 'dot', style: `background:${COLORS[it.color]}` }) : null, el('span', {}, it.name))))));
  return root;
}

/* ---------- Vue : Styliste ---------- */
function newDeck() {
  S.deck = generate(S.items, { occasion: S.occasion, temp: S.temp, keywords: S.prefs.keywords });
  S.i = 0;
}

function attachDrag(card, decide) {
  let sx = 0, dx = 0, on = false;
  card.addEventListener('pointerdown', (e) => { on = true; sx = e.clientX; card.setPointerCapture(e.pointerId); card.style.transition = 'none'; });
  card.addEventListener('pointermove', (e) => {
    if (!on) return;
    dx = e.clientX - sx;
    card.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
    card.dataset.dir = dx > 40 ? 'like' : dx < -40 ? 'pass' : '';
  });
  const end = () => {
    if (!on) return;
    on = false; card.style.transition = '';
    if (Math.abs(dx) > 110) fly(card, dx > 0, decide);
    else { card.style.transform = ''; card.dataset.dir = ''; }
    dx = 0;
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
}
function fly(card, like, decide) {
  card.style.transform = `translateX(${like ? 520 : -520}px) rotate(${like ? 25 : -25}deg)`;
  card.style.opacity = '0';
  setTimeout(() => decide(like), 220);
}

async function decide(like) {
  const parts = S.deck[S.i];
  if (like && parts) {
    await dbPut('looks', { id: uid(), ids: parts.map((p) => p.id), occasion: S.occasion, createdAt: Date.now() });
    S.looks = await dbAll('looks');
    toast('Tenue ajoutée à tes favorites ♥');
  }
  S.i++;
  render();
}

function viewStyliste() {
  const sig = S.items.map((i) => i.id).join(',');
  if (S.sig !== sig) { S.sig = sig; newDeck(); }
  const root = el('section', { class: 'view' });
  root.append(el('div', { class: 'head' }, el('div', {}, el('h1', {}, 'Ton styliste'), el('div', { class: 'sub' }, 'Swipe à droite si tu aimes, à gauche pour passer'))));

  root.append(
    chipRow(OCCASIONS, (o) => o.id === S.occasion, (o) => { S.occasion = o.id; newDeck(); render(); }, 'scroll'),
    chipRow(TEMPS.map((t) => ({ ...t, label: `${t.emoji} ${t.label}` })), (t) => t.id === S.temp, (t) => { S.temp = t.id; newDeck(); render(); }));

  const need = [];
  if (!S.items.some((i) => ['haut', 'pull'].includes(i.cat))) need.push('un haut');
  if (!S.items.some((i) => i.cat === 'bas')) need.push('un pantalon');
  if (!S.items.some((i) => i.cat === 'chaussures')) need.push('des chaussures');
  if (need.length) {
    root.append(el('div', { class: 'empty' }, el('div', { class: 'big' }, '🪞'),
      el('h2', {}, 'Il me faut un peu plus'),
      el('p', {}, `Pour composer une tenue complète, ajoute encore : ${need.join(', ')}.`),
      el('button', { class: 'btn accent', onclick: () => go('armoire') }, 'Aller à mon dressing')));
  } else if (S.i >= S.deck.length) {
    root.append(el('div', { class: 'empty' }, el('div', { class: 'big' }, '✨'),
      el('h2', {}, S.deck.length ? 'Tu as tout vu !' : 'Aucune tenue trouvée'),
      el('p', {}, S.deck.length ? 'Je peux te refaire des propositions.' : 'Essaie une autre occasion ou ajoute des pièces avec le bon style.'),
      el('button', { class: 'btn accent', onclick: () => { newDeck(); render(); } }, 'Nouvelles propositions')));
  } else {
    const deck = el('div', { class: 'deck' });
    const mk = (parts, back) => el('div', { class: 'look' + (back ? ' back' : '') }, renderBoard(parts),
      el('div', { class: 'names' }, parts.map((p) => el('span', {}, p.name))));
    if (S.deck[S.i + 1]) deck.append(mk(S.deck[S.i + 1], true));
    const top = mk(S.deck[S.i], false);
    attachDrag(top, decide);
    deck.append(top);
    root.append(deck, el('div', { class: 'actions' },
      el('button', { class: 'round', 'aria-label': 'Passer', onclick: () => fly(top, false, decide) }, '✕'),
      el('button', { class: 'round like', 'aria-label': "J'aime", onclick: () => fly(top, true, decide) }, '♥')));
  }

  const favs = S.looks.map((l) => ({ l, parts: l.ids.map((id) => S.items.find((i) => i.id === id)).filter(Boolean), n: l.ids.length }))
    .filter((f) => f.parts.length === f.n).sort((a, b) => b.l.createdAt - a.l.createdAt);
  if (favs.length) {
    root.append(el('div', { class: 'section' }, el('h2', {}, 'Mes tenues préférées'),
      el('div', { class: 'favs' }, favs.map((f) => el('div', { class: 'fav' }, renderBoard(f.parts),
        el('button', { class: 'x', 'aria-label': 'Retirer', onclick: async () => { await dbDel('looks', f.l.id); S.looks = await dbAll('looks'); render(); } }, '✕'))))));
  }
  return root;
}

/* ---------- Vue : Mon style ---------- */
function viewStyle() {
  const root = el('section', { class: 'view' });
  root.append(el('div', { class: 'head' }, el('div', {}, el('h1', {}, 'Mon style'), el('div', { class: 'sub' }, 'Ce que tu aimes, et ce qui te manque'))));

  // Mots-clés
  const input = el('input', { type: 'text', placeholder: 'ex. manteaux longs, old money, baggy…' });
  const addKw = () => {
    const v = input.value.trim().toLowerCase();
    if (v && !S.prefs.keywords.includes(v)) { S.prefs.keywords.push(v); savePrefs(); }
    render();
  };
  input.addEventListener('keydown', (e) => e.key === 'Enter' && addKw());
  root.append(el('div', { class: 'card' }, el('h2', {}, 'Mots qui décrivent ton style'),
    el('p', {}, 'Je les utilise pour favoriser certaines pièces et pour prioriser ce que je te conseille d’acheter.'),
    el('div', { class: 'chips' }, S.prefs.keywords.map((k) => el('button', { class: 'chip on', title: 'Retirer', onclick: () => { S.prefs.keywords = S.prefs.keywords.filter((x) => x !== k); savePrefs(); render(); } }, `${k} ✕`))),
    el('div', { class: 'kw' }, input, el('button', { class: 'btn', onclick: addKw }, 'Ajouter'))));

  // Inspirations
  root.append(el('div', { class: 'card' }, el('h2', {}, 'Mes inspirations'),
    el('p', {}, 'Garde ici tes looks préférés (captures Pinterest, photos). Envoie-moi aussi ces captures dans le chat : je les analyse et je note ton style.'),
    S.moods.length ? el('div', { class: 'moods' }, S.moods.map((m) => el('div', { class: 'mood' }, el('img', { src: url(m), alt: '' }),
      el('button', { class: 'x', 'aria-label': 'Supprimer', onclick: async () => { await dbDel('moods', m.id); S.moods = S.moods.filter((x) => x.id !== m.id); render(); } }, '✕')))) : null,
    el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => $('#file-moods').click() }, '+ Ajouter des inspirations'))));

  // Manques
  const g = gaps(S.items, S.prefs.keywords);
  root.append(el('div', { class: 'card' }, el('h2', {}, 'Ce qui te manque'),
    !S.items.length ? el('p', {}, 'Ajoute tes habits dans le dressing et je te dirai quelles pièces t’apporteraient le plus.') :
      !g.length ? el('p', {}, 'Ton dressing est bien équilibré. Rien d’urgent à acheter.') : null,
    ...(S.items.length ? g.slice(0, 5).map((r) => el('div', { class: 'card', style: 'box-shadow:none;border:1px solid var(--line);background:#fff' },
      el('strong', {}, r.title), el('p', {}, r.why), el('a', { href: r.q, target: '_blank', rel: 'noopener' }, 'Voir des idées →'))) : [])));

  // Sauvegarde
  root.append(el('div', { class: 'card' }, el('h2', {}, 'Sauvegarde'),
    el('p', {}, 'Tes photos sont stockées uniquement dans ce navigateur (rien n’est envoyé nulle part). Fais une sauvegarde de temps en temps, ou pour changer de téléphone.'),
    el('div', { class: 'row' },
      el('button', { class: 'btn ghost', onclick: exportAll }, 'Sauvegarder'),
      el('button', { class: 'btn ghost', onclick: () => $('#file-restore').click() }, 'Restaurer'))));
  return root;
}

const blobToData = (b) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
async function exportAll() {
  const pack = (a) => Promise.all(a.map(async (o) => (o.blob ? { ...o, blob: await blobToData(o.blob) } : o)));
  const data = { v: 1, items: await pack(S.items), looks: S.looks, moods: await pack(S.moods), prefs: S.prefs };
  const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })), download: 'dressing-sauvegarde.json' });
  document.body.append(a); a.click(); a.remove();
  toast('Sauvegarde téléchargée');
}
async function importAll(file) {
  try {
    const d = JSON.parse(await file.text());
    const unpack = (a) => Promise.all((a || []).map(async (o) => (typeof o.blob === 'string' ? { ...o, blob: await (await fetch(o.blob)).blob() } : o)));
    for (const o of await unpack(d.items)) await dbPut('items', o);
    for (const o of d.looks || []) await dbPut('looks', o);
    for (const o of await unpack(d.moods)) await dbPut('moods', o);
    if (d.prefs) { S.prefs = d.prefs; savePrefs(); }
    await load();
    toast('Sauvegarde restaurée ✓');
    render();
  } catch (e) { console.warn(e); toast('Fichier de sauvegarde invalide'); }
}

/* ---------- Navigation ---------- */
function go(tab) {
  S.tab = tab;
  if (tab === 'styliste' && !S.deck.length) newDeck();
  render();
  window.scrollTo(0, 0);
}
function render() {
  const y = window.scrollY;
  const view = { armoire: viewArmoire, styliste: viewStyliste, style: viewStyle }[S.tab]();
  $('#app').replaceChildren(view);
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
  window.scrollTo(0, y);
}
async function load() {
  [S.items, S.looks, S.moods] = await Promise.all(STORES.map(dbAll));
  urls.clear();
}

document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
$('#file-items').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addFiles(f); });
$('#file-moods').addEventListener('change', async (e) => {
  const f = [...e.target.files]; e.target.value = '';
  for (const file of f) { await dbPut('moods', { id: uid(), blob: await resize(file, 700), createdAt: Date.now() }); }
  S.moods = await dbAll('moods'); render();
});
$('#file-restore').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importAll(f); });

load().then(render).catch((e) => { console.error(e); $('#app').textContent = 'Impossible d’ouvrir la base locale.'; });
window.__dressing = { S, generate, go, addFiles }; // pratique pour les tests
