/* Rozumienie tekstu przepisu: ilości, jednostki, sekcje, dane strukturalne ze stron. Bez dostępu do DOM. */

export const CATEGORIES = ['Śniadania', 'Zupy', 'Dania główne', 'Sałatki', 'Przekąski', 'Desery', 'Wypieki', 'Napoje', 'Przetwory', 'Inne'];

/* Formy: [1, 2–4, 5+, ułamek]; dalej wzorzec rozpoznający jednostkę. */
const UNITS = [
  ['g', 'g(?:ram(?:y|ów|a)?|r)?'], ['dag', 'dag|dkg|deko'], ['kg', 'kg|kilo(?:gram(?:y|ów|a)?)?'],
  ['ml', 'ml|mililitr(?:y|ów)?'], ['l', 'l|litr(?:y|ów|a)?'], ['cl', 'cl'],
  [['szklanka', 'szklanki', 'szklanek', 'szklanki'], 'szklan(?:ka|ki|kę|ek)|szkl'],
  [['łyżka', 'łyżki', 'łyżek', 'łyżki'], 'łyż(?:ka|ki|kę|ek)?|tbsps?|tablespoons?'],
  [['łyżeczka', 'łyżeczki', 'łyżeczek', 'łyżeczki'], 'łyżecz(?:ka|ki|kę|ek)?|tsps?|teaspoons?'],
  [['szczypta', 'szczypty', 'szczypt', 'szczypty'], 'szczypt(?:a|y|ę)?'],
  [['ząbek', 'ząbki', 'ząbków', 'ząbka'], 'ząb(?:ek|ki|ków|ka)'],
  [['sztuka', 'sztuki', 'sztuk', 'sztuki'], 'szt|sztu(?:ka|ki|kę|k)'],
  [['opakowanie', 'opakowania', 'opakowań', 'opakowania'], 'opak|op|opakowa(?:nie|nia|ń)'],
  [['puszka', 'puszki', 'puszek', 'puszki'], 'pusz(?:ka|ki|kę|ek)'],
  [['kostka', 'kostki', 'kostek', 'kostki'], 'kost(?:ka|ki|kę|ek)'],
  [['pęczek', 'pęczki', 'pęczków', 'pęczka'], 'pęcz(?:ek|ki|ków|ka)'],
  [['garść', 'garście', 'garści', 'garści'], 'garś(?:ć|cie|ci)'],
  [['plaster', 'plastry', 'plastrów', 'plastra'], 'plast(?:er|ry|rów|ra)|plaster(?:ek|ki|ków)'],
  [['kromka', 'kromki', 'kromek', 'kromki'], 'krom(?:ka|ki|kę|ek)'],
  [['gałązka', 'gałązki', 'gałązek', 'gałązki'], 'gałąz(?:ka|ki|kę|ek)'],
  [['listek', 'listki', 'listków', 'listka'], 'list(?:ek|ki|ków|ka)'],
  [['kropla', 'krople', 'kropli', 'kropli'], 'kropl(?:a|e|i|ę)'],
  [['słoik', 'słoiki', 'słoików', 'słoika'], 'słoi(?:k|ki|ków|ka)'],
  [['torebka', 'torebki', 'torebek', 'torebki'], 'toreb(?:ka|ki|kę|ek)'],
  [['kawałek', 'kawałki', 'kawałków', 'kawałka'], 'kawał(?:ek|ki|ków|ka)'],
  [['cup', 'cup', 'cups', 'cup'], 'cups?'], ['oz', 'oz|ounces?'], ['lb', 'lbs?|pounds?']
].map(([forms, re]) => ({ forms, re: new RegExp(`^(?:${re})(?![\\p{L}\\d])\\.?\\s*`, 'iu') }));

const FRAC = { '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4, '⅙': 1 / 6, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8 };
const FCH = '½⅓⅔¼¾⅙⅛⅜⅝⅞';
const NUM = `(?:\\d+\\s*(?:i\\s*)?[${FCH}]|[${FCH}]|\\d+\\s+(?:i\\s+)?\\d\\/\\d|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?)`;
const LEAD = new RegExp(`^(${NUM})(?:\\s*(?:[-–—]|do)\\s*(${NUM}))?\\s*`, 'u');
const WORDS = [[/^półtor(?:ej|a)\s+/iu, 1.5], [/^pół\s+/iu, 0.5], [/^ćwierć\s+/iu, 0.25]];

export function number(s) {
  s = s.trim();
  let m;
  if ((m = s.match(new RegExp(`^(\\d+)?\\s*(?:i\\s*)?([${FCH}])$`, 'u')))) return (+m[1] || 0) + FRAC[m[2]];
  if ((m = s.match(/^(?:(\d+)\s+(?:i\s+)?)?(\d+)\/(\d+)$/))) return +m[3] ? (+m[1] || 0) + m[2] / m[3] : NaN;
  return parseFloat(s.replace(',', '.'));
}

function takeUnit(s) {
  for (const u of UNITS) { const m = s.match(u.re); if (m) return [u.forms, s.slice(m[0].length)]; }
  return [null, s];
}

/** „1 1/2 szklanki mąki” → {qty, qty2, unit, name, approx}; nagłówek „Ciasto:” → {head}. */
export function parseIngredient(line) {
  let s = line.trim().replace(/\s+/g, ' ');
  const h = s.match(/^([^\d:]{2,50}):$/);
  if (h) return { head: h[1] };
  const ap = s.match(/^(?:ok\.|około|ca\.?)\s*/iu);
  let rest = ap ? s.slice(ap[0].length) : s, qty = null, qty2 = null, unit = null;
  const w = WORDS.find(([re]) => re.test(rest));
  const m = !w && rest.match(LEAD);
  if (w) { qty = w[1]; rest = rest.replace(w[0], ''); }
  else if (m) { qty = number(m[1]); if (m[2]) qty2 = number(m[2]); rest = rest.slice(m[0].length); }
  // „400-gramowa puszka”, „2% mleko” – liczba nie jest ilością
  if (qty !== null && (!isFinite(qty) || /^[%°]/.test(rest) || /^-/.test(rest))) return { qty: null, unit: null, name: s };
  if (qty !== null) {
    [unit, rest] = takeUnit(rest);
    if (!rest) return { qty: null, unit: null, name: s };
    // „200 g + 50 g masła”
    const plus = typeof unit === 'string' && rest.match(new RegExp(`^\\+\\s*(${NUM})\\s*`, 'u'));
    if (plus) { const [u2, r2] = takeUnit(rest.slice(plus[0].length)); if (u2 === unit && r2) { qty += number(plus[1]); rest = r2; } }
    return { qty, qty2, unit, name: rest.replace(/^[-–—:]\s*/, ''), approx: !!ap };
  }
  // „szczypta soli”, „garść orzechów”
  const [u, r] = takeUnit(rest);
  if (Array.isArray(u) && r && /^(szczypt|garś|pęcz|kost|puszk|opakow|ząb|łyż|szklan)/iu.test(rest)) return { qty: 1, unit: u, name: r, approx: !!ap };
  // „mąka pszenna – 200 g”
  const t = s.match(new RegExp(`^(.{2,}?)\\s*(?:[-–—:]\\s*|\\s)(?:ok\\.\\s*)?(${NUM})(?:\\s*[-–]\\s*(${NUM}))?\\s*(\\p{L}+\\.?)$`, 'u'));
  if (t) {
    const [tu, left] = takeUnit(t[4]);
    if (tu && !left) return { qty: number(t[2]), qty2: t[3] ? number(t[3]) : null, unit: tu, name: t[1] };
  }
  return { qty: null, unit: null, name: s };
}

const dec = (n, d) => n.toLocaleString('pl-PL', { maximumFractionDigits: d, useGrouping: false });
function nice(n) {
  if (n >= 20) return dec(n, 0);
  const whole = Math.floor(n + 0.04), f = n - whole;
  if (Math.abs(f) <= 0.04) return String(whole);
  let best = null;
  for (const [ch, v] of Object.entries(FRAC)) {
    if (whole >= 1 && /[⅙⅛⅜⅝⅞]/.test(ch)) continue;
    const d = Math.abs(v - f);
    if (d <= 0.035 && (!best || d < best[1])) best = [ch, d];
  }
  return best ? (whole || '') + best[0] : dec(n, n < 1 ? 2 : 1);
}
const plural = (n, f) => Math.abs(n - 1) < 0.041 ? f[0] : n % 1 > 0.04 && n % 1 < 0.96 ? f[3]
  : [2, 3, 4].includes(Math.round(n) % 10) && ![12, 13, 14].includes(Math.round(n) % 100) ? f[1] : f[2];

/** Ilość po przeliczeniu, np. „375 g”, „1½ szklanki”. Pusty tekst, gdy składnik nie ma ilości. */
export function amount(p, factor = 1) {
  if (p.qty == null) return '';
  let a = p.qty * factor, b = p.qty2 != null ? p.qty2 * factor : null, u = p.unit, f = nice;
  const top = b ?? a;
  if (typeof u === 'string') {
    if (u === 'g' && top >= 1000) { a /= 1000; if (b) b /= 1000; u = 'kg'; }
    else if (u === 'ml' && top >= 1000) { a /= 1000; if (b) b /= 1000; u = 'l'; }
    else if (u === 'kg' && top < 1) { a *= 1000; if (b) b *= 1000; u = 'g'; }
    else if (u === 'l' && factor !== 1 && top < 1) { a *= 1000; if (b) b *= 1000; u = 'ml'; }
    if (u === 'g' || u === 'ml') f = n => factor === 1 ? dec(n, 1) : n >= 100 ? dec(Math.round(n / 5) * 5, 0) : dec(n, n >= 10 ? 0 : 1);
    else if (u !== 'oz' && u !== 'lb') f = n => dec(n, 2);
  }
  const label = !u ? '' : '\u00a0' + (Array.isArray(u) ? plural(top, u) : u);
  return (p.approx ? 'ok.\u00a0' : '') + f(a) + (b != null ? '–' + f(b) : '') + label;
}

export const portions = n => `${n}\u00a0${plural(n, ['porcja', 'porcje', 'porcji', 'porcji'])}`;
export const minutes = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} godz.${m % 60 ? ` ${m % 60} min` : ''}`;

/* ---------- Składniki użyte w kroku ---------- */
export const fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
const ADJ = /^(swiez|duz|mal[eyai]|sredni|drobn|posiek|cieple|ciepla|zimn|mlod|czerwon|zolt|bial[eyai]|zielon|slodk|ostr|mielon|suszon|gotowan|ugotowan|wedzon|surow|dojrzal|miekk|roztopion|rozpuszcz|startego|starta|starty|obran|pokroj|swiezo|ulubion|dobr|extra|czarn|gorzk)/;
export function stepIngredients(step, list) {
  const words = fold(step).match(/[a-z]+/g) || [];
  return list.filter(p => {
    if (p.head) return false;
    const key = (fold(p.name.replace(/\(.*?\)/g, '')).match(/[a-z]{3,}/g) || []).find(w => !ADJ.test(w));
    if (!key) return false;
    const n = key.length;
    const stem = /^jaj/.test(key) ? 'jaj' : /^cuk(ier|r)/.test(key) ? 'cuk' : key.slice(0, n <= 4 ? 3 : Math.max(4, n - 3));
    return words.some(w => w.startsWith(stem) && w.length <= n + 2);
  });
}

/** Czasy z tekstu kroku: [{label, sec}]. */
export function timers(step) {
  const out = [];
  for (const m of step.matchAll(/(\d+(?:[.,]\d+)?|pół)(?:\s*(?:[-–—]|do)\s*(\d+(?:[.,]\d+)?))?\s*(min(?:ut(?:y|ę|a)?)?|godz(?:in(?:y|ę|a)?)?|h|sek(?:und(?:y|ę|a)?)?)(?![\p{L}])/giu)) {
    const n = m[1].toLowerCase() === 'pół' ? 0.5 : number(m[1]), k = /^m/i.test(m[3]) ? 60 : /^s/i.test(m[3]) ? 1 : 3600;
    const sec = Math.round(n * k);
    if (sec >= 10 && sec <= 86400 && !out.some(t => t.sec === sec)) out.push({ sec, label: k === 1 ? `${sec} s` : minutes(Math.round(sec / 60)) });
  }
  return out;
}

/* ---------- Zwykły tekst (OCR, wklejony przepis) ---------- */
const H_ING = /^(?:lista\s+)?(?:składniki|skladniki|składnik|potrzebujesz|ingredients)(?![\p{L}])[^.]{0,40}$/iu;
const H_STEP = /^(?:sposób (?:przygotowania|wykonania)|przygotowanie|wykonanie|jak (?:przygotować|zrobić)|przepis krok po kroku|krok po kroku|instrukcje|instructions|directions|method|preparation)(?![\p{L}])[^.]{0,30}$/iu;
const BULLET = /^(?:[«•●▪◦·*○■□✓✔»>]|[-–—](?=\s))\s*/u;
const STEPNO = /^(?:krok\s*)?(\d{1,2})\s*[.):](?!\d)\s*/iu;

/** Dzieli długi opis na kroki po 1–3 zdania. */
export function splitSteps(text) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length < 260) return t ? [t] : [];
  const sent = t.split(/(?<=[.!?])\s+(?=\p{Lu})/u), out = [];
  for (const s of sent) {
    const last = out[out.length - 1];
    if (last && (last + s).length < 200) out[out.length - 1] = last + ' ' + s; else out.push(s);
  }
  return out;
}

export function findServings(t) {
  const m = t.match(/(?:porcj[aei]|porcji|osób|osoby)\s*:\s*(\d{1,2})/iu) || t.match(/(\d{1,2})(?:\s*[-–]\s*\d{1,2})?\s*(?:porcj|os[óo]b|servings)/iu) || t.match(/(?:serves|dla)\s+(\d{1,2})(?!\d)/iu);
  return m && +m[1] > 0 ? +m[1] : null;
}
export function findMinutes(t) {
  const m = t.match(/(?:(\d{1,2})\s*(?:godz\p{L}*\.?|h)\s*)?(\d{1,3})\s*min/iu);
  if (m) return (+m[1] || 0) * 60 + +m[2];
  const h = t.match(/(\d{1,2})\s*(?:godz|h(?!\p{L}))/iu);
  return h ? +h[1] * 60 : null;
}

export function parseText(text) {
  const lines = text.replace(/\r/g, '').replace(/(\d{2,3})\s*[%*"']\s*C(?!\p{L})/gu, '$1°C').replace(/[|¦]/g, ' ').split('\n').map(l => l.replace(/^#{1,6}\s*|\*\*|__/g, '').replace(/\s+/g, ' ').trim());
  const key = l => l.replace(/[:.\s]+$/, '');
  let i = lines.findIndex(l => H_ING.test(key(l))), s = lines.findIndex((l, n) => n > i && H_STEP.test(key(l)));
  const looksIng = l => { const b = BULLET.test(l), p = parseIngredient(l.replace(BULLET, '')); return l.length < 70 && !STEPNO.test(l) && (p.qty != null || (b && l.length < 50)); };
  let ing = [], steps = [], pre;
  if (i >= 0) {
    pre = lines.slice(0, i);
    // Bez nagłówka „Przygotowanie” kroki zaczynają się od pierwszego długiego albo numerowanego wiersza.
    const end = s >= 0 ? s : lines.findIndex((l, n) => n > i && (l.length > 80 || STEPNO.test(l)));
    ing = lines.slice(i + 1, end < 0 ? undefined : end);
    steps = end < 0 ? [] : lines.slice(s >= 0 ? end + 1 : end);
  } else {
    const first = lines.findIndex((l, n) => n > 0 && looksIng(l));
    const stop = s >= 0 ? s : lines.length;
    if (first > 0 && first < stop) {
      pre = lines.slice(0, first);
      let e = first; while (e < stop && (!lines[e] || looksIng(lines[e]) || (lines[e].length < 40 && !/[.]$/.test(lines[e]) && !STEPNO.test(lines[e])))) e++;
      ing = lines.slice(first, e); steps = lines.slice(s >= 0 ? s + 1 : e);
    } else { const t = lines.findIndex(Boolean); pre = lines.slice(0, t + 1); steps = lines.slice(s >= 0 ? s + 1 : t + 1); }
  }
  const title = pre.find(l => (l.match(/\p{L}/gu) || []).length >= 3 && !/^(?:porcj|czas|\d+\s*(?:min|porcj)|https?:)/iu.test(l)) || '';
  // Kroki: numeracja, potem puste wiersze; złamane wiersze są sklejane.
  const numbered = steps.filter(l => STEPNO.test(l)).length >= 2;
  const paras = []; let fresh = true;
  for (const l of steps) {
    if (!l) { if (!numbered) fresh = true; continue; }
    if (numbered ? STEPNO.test(l) : fresh || BULLET.test(l) || STEPNO.test(l)) paras.push(l.replace(STEPNO, '').replace(BULLET, ''));
    else if (!paras.length) paras.push(l);
    else { const p = paras[paras.length - 1]; paras[paras.length - 1] = /\p{L}-$/u.test(p) ? p.slice(0, -1) + l : p + ' ' + l; }
    fresh = false;
  }
  const head = pre.join('\n') + '\n' + (i >= 0 ? lines[i] : '');
  return {
    title: title.length > 90 ? title.slice(0, 90) : title,
    servings: findServings(head) || findServings(text), minutes: findMinutes(head),
    ing: ing.map(l => l.replace(BULLET, '')).filter(l => /\p{L}{2}/u.test(l)),
    steps: paras.filter(l => /\p{L}{3}/u.test(l)).flatMap(p => p.length > 400 ? splitSteps(p) : [p])
  };
}

/* ---------- Dane schema.org/Recipe ze stron ---------- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', oacute: 'ó', Oacute: 'Ó', frac12: '½', frac14: '¼', frac34: '¾', deg: '°', bdquo: '„', rdquo: '”', ldquo: '“', hellip: '…' };
export const plain = s => String(s ?? '').replace(/<br\s*\/?>|<\/(?:p|li|div)>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, x, n) => { const c = d ? +d : x ? parseInt(x, 16) : 0; return c ? (c <= 0x10ffff ? String.fromCodePoint(c) : '') : ENT[n] ?? m; });
const line = s => plain(plain(s)).replace(/\s+/g, ' ').trim();
const arr = x => x == null ? [] : Array.isArray(x) ? x : [x];
const isType = (o, t) => arr(o['@type']).some(x => String(x).replace(/^.*\//, '') === t);

function findRecipe(o, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 8) return null;
  if (!Array.isArray(o) && isType(o, 'Recipe')) return o;
  for (const v of Object.values(o)) { const r = findRecipe(v, depth + 1); if (r) return r; }
  return null;
}
function instructions(x) {
  return arr(x).flatMap(s => {
    if (typeof s === 'string') return plain(plain(s)).split(/\n+/).map(l => l.replace(STEPNO, '').trim()).filter(Boolean).flatMap(l => l.length > 400 ? splitSteps(l) : [l]);
    if (s?.itemListElement) return instructions(s.itemListElement);
    return s ? [line(s.text || s.description || s.name)].filter(Boolean) : [];
  });
}
const iso = d => { const m = String(d || '').match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i); return m ? (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) || null : null; };

export function fromHtml(html) {
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let r; try { r = findRecipe(JSON.parse(m[1].replace(/[\u0000-\u001f]+/g, ' '))); } catch { continue; }
    if (!r) continue;
    const ing = arr(r.recipeIngredient || r.ingredients).flatMap(x => plain(plain(x)).split('\n')).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean), steps = instructions(r.recipeInstructions);
    if (!ing.length && !steps.length) continue;
    const img = arr(r.image)[0], y = arr(r.recipeYield).map(String).find(v => /\d/.test(v));
    return {
      title: line(r.name), ing, steps, image: typeof img === 'string' ? img : img?.url || null,
      servings: y ? +y.match(/\d+/)[0] || null : null, minutes: iso(r.totalTime) || (iso(r.prepTime) || 0) + (iso(r.cookTime) || 0) || null,
      category: guessCategory([r.name, ...arr(r.recipeCategory)].map(line).join(' '))
    };
  }
  return null;
}

export function guessCategory(t) {
  t = fold(t);
  const hit = [['Zupy', /zup|rosol|barszcz|zurek|krem z|chlodnik|soup/], ['Wypieki', /ciast|sernik|chleb|bulk|drozdz|babk|muffin|piernik|szarlot|jableczn|tort|makowiec|wypiek|cake|bread/],
    ['Desery', /deser|lody|mus |budyn|krem|panna|tiramisu|dessert|ciastecz/], ['Sałatki', /salat|surowk|salad/], ['Śniadania', /sniadan|owsian|jajeczn|omlet|pancake|breakfast|twarozek/],
    ['Napoje', /napoj|koktajl|smoothie|lemoniad|kompot|herbat|drink/], ['Przetwory', /dzem|konfitur|ogork.*kiszon|przetwor|marynowan/], ['Przekąski', /przekask|dip|hummus|pasta do chleba|przystawk/],
    ['Dania główne', /obiad|kurczak|makaron|pierog|kotlet|gulasz|bigos|golabk|schab|ryz|zapiekan|pizza|risotto|ryb|losos|danie|main|curry|placki|nalesnik/]].find(([, re]) => re.test(t));
  return hit ? hit[0] : 'Inne';
}

/** Polska typografia: jednoliterowe słowa i liczby nie zostają na końcu wiersza. */
export const tidy = s => String(s ?? '').replace(/(?<![\p{L}\d])([aiouwz])[ ](?=\S)/giu, '$1\u00a0').replace(/(\d) (?=(?:g|dag|kg|ml|l|min|minut\p{L}*|°C)(?!\p{L}))/gu, '$1\u00a0');
