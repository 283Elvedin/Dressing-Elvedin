// Logique pure (sans interface) : catégories, couleurs, génération de tenues, manques.

export const CATS = [
  { id: 'haut', label: 'T-shirts & chemises', hang: true },
  { id: 'pull', label: 'Pulls & sweats', hang: true },
  { id: 'veste', label: 'Vestes & manteaux', hang: true },
  { id: 'bas', label: 'Pantalons & jeans', hang: false },
  { id: 'chaussures', label: 'Chaussures', hang: false },
  { id: 'accessoires', label: 'Accessoires', hang: false },
];

export const STYLES = [
  { id: 'deco', label: 'Décontracté' },
  { id: 'street', label: 'Streetwear' },
  { id: 'chic', label: 'Chic' },
  { id: 'sport', label: 'Sport' },
];

export const COLORS = {
  noir: '#1c1c1e', blanc: '#f5f3ee', gris: '#9a9a9a', beige: '#d9c7a6',
  marron: '#7a5230', marine: '#1f2f56', bleu: '#3d6fb5', vert: '#4f8a5b',
  kaki: '#6f7048', rouge: '#c23b32', bordeaux: '#6e1f2f', jaune: '#e6c34a',
  orange: '#e08a3c', rose: '#e9a5b8', violet: '#7b5ea7',
};

export const NEUTRALS = new Set(['noir', 'blanc', 'gris', 'beige', 'marron', 'marine', 'kaki']);

export const OCCASIONS = [
  { id: 'chill', label: 'Chill entre potes', styles: ['deco', 'street'] },
  { id: 'street', label: 'Streetwear', styles: ['street'] },
  { id: 'chic', label: 'Soirée chic', styles: ['chic'] },
  { id: 'travail', label: 'Travail / rendez-vous', styles: ['chic', 'deco'] },
  { id: 'date', label: 'Sortie à deux', styles: ['chic', 'deco'] },
  { id: 'sport', label: 'Sport', styles: ['sport'] },
];

export const TEMPS = [
  { id: 'froid', label: 'Froid', emoji: '❄️' },
  { id: 'doux', label: 'Doux', emoji: '🌤️' },
  { id: 'chaud', label: 'Chaud', emoji: '☀️' },
];

// ---------- Couleur ----------

export function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}

export function nameColor(r, g, b) {
  const [h, s, l] = rgbToHsl(r, g, b);
  if (l < 0.14) return 'noir';
  if (s < 0.14) return l > 0.85 ? 'blanc' : 'gris';
  if (h < 15 || h >= 345) return l < 0.3 ? 'bordeaux' : 'rouge';
  if (h < 40) {
    if (l < 0.4) return 'marron';
    if (l > 0.6 && s < 0.6) return 'beige';
    return 'orange';
  }
  if (h < 65) return s < 0.5 ? (l > 0.5 ? 'beige' : 'kaki') : 'jaune';
  if (h < 160) return s < 0.3 && l < 0.45 ? 'kaki' : 'vert';
  if (h < 200) return 'bleu';
  if (h < 250) return l < 0.3 ? 'marine' : 'bleu';
  if (h < 300) return 'violet';
  return 'rose';
}

// ---------- Tenues ----------

function score(parts, occ, keywords) {
  let s = 0;
  for (const p of parts) {
    const st = p.styles || [];
    if (!st.length) s += 0.3;
    else if (st.some((x) => occ.styles.includes(x))) s += 2;
    else s -= 1.5;
    if (keywords.length) {
      const txt = `${p.name || ''} ${st.join(' ')}`.toLowerCase();
      if (keywords.some((k) => txt.includes(k))) s += 0.8;
    }
  }
  const colored = new Set(parts.map((p) => p.color).filter((c) => c && !NEUTRALS.has(c)));
  if (colored.size > 2) s -= 4;
  else if (colored.size === 2) s -= 0.7;
  else if (colored.size === 0) s += 1;
  const upper = parts[0];
  const bottom = parts.find((p) => p.cat === 'bas');
  if (upper && bottom && upper.color && upper.color === bottom.color && !NEUTRALS.has(upper.color)) s -= 2;
  return s;
}

// Renvoie une liste de tenues (chaque tenue = tableau de pièces : haut, [couche], bas, chaussures, [accessoire]).
export function generate(items, { occasion = 'chill', temp = 'doux', keywords = [], count = 40, rng = Math.random } = {}) {
  const by = (c) => items.filter((i) => i.cat === c);
  const knits = by('pull');
  const tops = [...by('haut'), ...knits];
  const outers = by('veste');
  const bots = by('bas');
  const shoes = by('chaussures');
  const accs = by('accessoires');
  if (!tops.length || !bots.length || !shoes.length) return [];

  const occ = OCCASIONS.find((o) => o.id === occasion) || OCCASIONS[0];
  const pick = (a) => a[Math.floor(rng() * a.length)];
  const pLayer = { froid: 0.92, doux: 0.5, chaud: 0 }[temp] ?? 0.5;
  const kw = keywords.map((k) => k.toLowerCase());
  const seen = new Map();

  for (let n = 0; n < 700; n++) {
    const main = pick(tops);
    if (temp === 'chaud' && main.cat === 'pull') continue;
    const parts = [main];
    if (outers.length && rng() < pLayer) parts.push(pick(outers));
    else if (main.cat === 'haut' && knits.length && rng() < pLayer) parts.push(pick(knits));
    parts.push(pick(bots), pick(shoes));
    if (accs.length && rng() < 0.5) parts.push(pick(accs));
    const key = parts.map((p) => p.id).sort().join('|');
    if (seen.has(key)) continue;
    seen.set(key, { parts, score: score(parts, occ, kw) + rng() * 1.5 });
  }

  const out = [...seen.values()].sort((a, b) => b.score - a.score).slice(0, count).map((o) => o.parts);
  if (!out.length && temp === 'chaud') return generate(items, { occasion, temp: 'doux', keywords, count, rng });
  return out;
}

// ---------- Ce qui manque ----------

export function gaps(items, keywords = []) {
  const n = (c) => items.filter((i) => i.cat === c).length;
  const has = (c, style) => items.some((i) => i.cat === c && (i.styles || []).includes(style));
  const q = (s) => `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(s)}`;
  const rules = [];

  if (n('veste') === 0) rules.push({
    title: 'Un manteau',
    why: "Tu n'as ni manteau ni veste : c'est la pièce qui manque à presque tous les looks d'hiver.",
    q: q('manteau homme laine'), tag: 'manteau',
  });
  if (n('chaussures') > 0 && !has('chaussures', 'chic')) rules.push({
    title: 'Des chaussures habillées',
    why: "Aucune paire taguée « chic » : des derbies ou des bottines rendent les tenues de soirée possibles.",
    q: q('bottines chelsea homme cuir'), tag: 'chaussures',
  });
  if (n('chaussures') > 0 && !has('chaussures', 'deco') && !has('chaussures', 'street')) rules.push({
    title: 'Des baskets simples',
    why: 'Une paire de baskets épurées va avec tous tes looks décontractés.',
    q: q('baskets blanches homme'), tag: 'baskets',
  });
  if (n('chaussures') === 0) rules.push({
    title: 'Une première paire de chaussures',
    why: 'Sans chaussures, je ne peux pas composer de tenue complète.',
    q: q('baskets homme'), tag: 'chaussures',
  });
  if (n('bas') < 3) rules.push({
    title: 'Un pantalon de plus',
    why: `Tu n'as que ${n('bas')} pantalon(s) : un chino ou un jean droit multiplie les combinaisons.`,
    q: q('pantalon chino homme'), tag: 'pantalon',
  });
  if (n('pull') < 2) rules.push({
    title: 'Un pull en maille',
    why: 'Une couche intermédiaire sobre (gris, marine ou écru) se marie avec presque tout.',
    q: q('pull maille homme'), tag: 'pull',
  });
  if (n('haut') > 0 && !has('haut', 'chic')) rules.push({
    title: 'Une chemise',
    why: 'Aucun haut tagué « chic » : une chemise ouvre les tenues habillées.',
    q: q('chemise homme oxford'), tag: 'chemise',
  });
  if (n('haut') < 4) rules.push({
    title: 'Des t-shirts basiques',
    why: 'Des t-shirts unis (blanc, noir, gris) servent de base à tout le reste.',
    q: q('t-shirt homme coton uni'), tag: 'shirt',
  });
  if (n('accessoires') === 0) rules.push({
    title: 'Un accessoire',
    why: 'Ceinture, bonnet ou montre : un détail qui finit une tenue.',
    q: q('ceinture cuir homme'), tag: 'accessoire',
  });

  const kw = keywords.map((k) => k.toLowerCase());
  const boost = (r) => (kw.some((k) => r.title.toLowerCase().includes(k) || r.tag.includes(k) || k.includes(r.tag)) ? 0 : 1);
  return rules.map((r, i) => ({ ...r, i })).sort((a, b) => boost(a) - boost(b) || a.i - b.i);
}
