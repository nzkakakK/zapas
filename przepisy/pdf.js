/* Skład książki do druku: prawdziwy, wektorowy PDF z osadzonymi polskimi krojami. */
import { parseIngredient, amount, portions, minutes, tidy } from './parse.js';
import { loadImage } from './read.js';

const INK = [20, 33, 61], RIM = [29, 63, 168], SOFT = [90, 104, 131], LINE = [205, 214, 228];
const pdfText = s => tidy(s).replace(/(\d)?⅓/g, (m, d) => (d ? d + ' ' : '') + '1/3').replace(/(\d)?⅔/g, (m, d) => (d ? d + ' ' : '') + '2/3').replace(/⅙/g, '1/6')
  .replace(/[\u202f\u2009]/g, '\u00a0').replace(/→/g, '->').replace(/[^\u0020-\u017f\u2013\u2014\u2018-\u201e\u2022\u2026\u20ac\u215b-\u215e]/g, '');

let fonts;
async function b64(file) {
  const u = new Uint8Array(await (await fetch(new URL('fonts/' + file, import.meta.url))).arrayBuffer());
  let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return btoa(s);
}
/** Przycina zdjęcie do proporcji ramki, z rogami na biało (JPEG nie ma przezroczystości). */
async function cover(src, w, h, r) {
  const img = await loadImage(src), px = 150 / 25.4 * 1.35, W = Math.round(w * px), H = Math.round(h * px);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), k = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.beginPath(); x.roundRect(0, 0, W, H, r * px); x.clip();
  x.drawImage(img, (W - img.naturalWidth * k) / 2, (H - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
  return c.toDataURL('image/jpeg', 0.86);
}

/** list: [{recipe, factor, servings}]; opt: {title, format: 'a4'|'a5', book} → Blob */
export async function makePdf(list, { title = 'Książka kucharska', format = 'a4', book = false } = {}, progress = () => {}) {
  const [{ jsPDF }, f] = await Promise.all([import('./vendor/jspdf.js'),
    fonts ||= Promise.all(['youngserif.ttf', 'figtree-400.ttf', 'figtree-700.ttf'].map(b64)).catch(e => { fonts = null; throw e; })]);
  const doc = new jsPDF({ unit: 'mm', format, compress: true });
  [['Head', 'normal'], ['Text', 'normal'], ['Text', 'bold']].forEach(([n, s], i) => { doc.addFileToVFS(`f${i}.ttf`, f[i]); doc.addFont(`f${i}.ttf`, n, s); });
  doc.setProperties({ title });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), k = format === 'a5' ? 0.8 : 1;
  const M = 18 * k, bottom = H - 20 * k;
  const PT = 0.3528;
  const font = (n, s, size, col = INK) => { doc.setFont(n, s); doc.setFontSize(size * k); doc.setTextColor(...col); };
  const wrap = (t, w) => doc.splitTextToSize(pdfText(t), w);
  const put = (t, x, y, o) => doc.text(typeof t === 'string' ? pdfText(t) : t, x, y, o);

  function plate(cx, cy, r) {
    doc.setDrawColor(...RIM); doc.setLineWidth(r * 0.07); doc.circle(cx, cy, r);
    doc.setLineWidth(r * 0.012); doc.circle(cx, cy, r * 0.72);
  }
  if (book) {
    // Okładka: biała emalia z kobaltowym rantem
    doc.setDrawColor(...RIM); doc.setLineWidth(3.2 * k); doc.roundedRect(11 * k, 11 * k, W - 22 * k, H - 22 * k, 9 * k, 9 * k);
    const first = list.find(x => x.recipe.photo), r = 42 * k, cy = H * 0.36;
    if (first) { const s = r * 1.44; doc.addImage(await cover(first.recipe.photo, s, s, s / 2), 'JPEG', W / 2 - s / 2, cy - s / 2, s, s); }
    plate(W / 2, cy, r);
    font('Head', 'normal', 34);
    const t = wrap(title, W - 60 * k); let y = cy + r + 26 * k;
    for (const l of t) { put(l, W / 2, y, { align: 'center' }); y += 34 * k * PT * 1.18; }
    font('Text', 'normal', 12, SOFT);
    const n = list.length, d = n % 10, h = n % 100;
    put(`${n} ${n === 1 ? 'przepis' : d >= 2 && d <= 4 && !(h >= 12 && h <= 14) ? 'przepisy' : 'przepisów'}`, W / 2, y + 2 * k, { align: 'center' });
  }
  // Spis treści: miejsce rezerwowane przed przepisami, numery stron wpisywane na końcu
  const rowH = 8.4 * k, tocTop = M + 24 * k, perPage = Math.floor((bottom - tocTop) / rowH), tocPages = book ? Math.ceil(list.length / perPage) : 0;
  for (let i = 0; i < tocPages; i++) doc.addPage();
  const starts = [], owner = {};

  for (const [n, { recipe: r, factor = 1, servings }] of list.entries()) {
    progress(`Składam ${n + 1} z ${list.length}`);
    if (n || book) doc.addPage();
    const startPage = doc.getNumberOfPages(); starts.push(startPage);
    let y = M + 4 * k;
    if (r.photo) {
      const h = 74 * k;
      try { doc.addImage(await cover(r.photo, W - 2 * M, h, 4 * k), 'JPEG', M, M - 4 * k, W - 2 * M, h); y = M - 4 * k + h + 15 * k; } catch { /* bez zdjęcia */ }
    }
    font('Head', 'normal', 25);
    for (const l of wrap(r.title, W - 2 * M)) { put(l, M, y); y += 25 * k * PT * 1.18; }
    const meta = [r.category, servings ? portions(servings) : factor !== 1 ? `× ${String(factor).replace('.', ',')}` : null, r.minutes ? minutes(r.minutes) : null].filter(Boolean).join('   •   ');
    font('Text', 'normal', 10.5, SOFT); put(meta, M, y - 1.5 * k); y += 4 * k;
    doc.setDrawColor(...RIM); doc.setLineWidth(1.1 * k); doc.line(M, y, W - M, y); y += 10 * k;

    // Dwie niezależne kolumny; każda sama przechodzi na następną stronę
    const colW = 56 * k, gap = 10 * k, x2 = M + colW + gap, w2 = W - M - x2, top2 = M + 6 * k;
    const column = () => { let p = startPage, cy = y; return {
      room(h) { doc.setPage(p); if (cy + h > bottom) { p++; if (p > doc.getNumberOfPages()) doc.addPage(); doc.setPage(p); cy = top2; } return cy; },
      down(h) { cy += h; } }; };
    const L = column();
    font('Text', 'bold', 12, RIM); put('Składniki', M, L.room(5)); L.down(7 * k);
    for (const line of r.ing) {
      const p = parseIngredient(line);
      if (p.head) { L.down(2 * k); const at = L.room(12 * k); font('Text', 'bold', 11); put(p.head, M, at); L.down(6 * k); continue; }
      // Ilość pogrubiona, nazwa płynie dalej w tym samym wierszu
      const q = pdfText(amount(p, factor)), lh = 5.1 * k;
      font('Text', 'bold', 11); const qw = q ? doc.getTextWidth(q) + 1.8 * k : 0;
      font('Text', 'normal', 11);
      const words = pdfText(p.name).split(' '), t = ['']; let room = colW - qw;
      for (const w of words) {
        const next = t.at(-1) ? t.at(-1) + ' ' + w : w;
        if (doc.getTextWidth(next) <= room || (!t.at(-1) && t.length > 1)) t[t.length - 1] = next; else { t.push(w); room = colW; }
      }
      const h = t.length * lh;
      let at = L.room(h);
      if (q) { font('Text', 'bold', 11); put(q, M, at); }
      font('Text', 'normal', 11);
      t.forEach((l, i) => { if (l) doc.text(l, M + (i ? 0 : qw), at); at += lh; });
      doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(M, at - lh + 2 * k, M + colW, at - lh + 2 * k);
      L.down(h + 2.4 * k);
    }
    const R = column();
    font('Text', 'bold', 12, RIM); put('Przygotowanie', x2, R.room(5)); R.down(8 * k);
    const lh = 6 * k;
    for (const [i, s] of r.steps.entries()) {
      font('Text', 'normal', 12); const t = wrap(s, w2 - 11 * k);
      const at = R.room(Math.min(t.length, 3) * lh);
      font('Head', 'normal', 18, RIM); put(String(i + 1), x2, at + 0.6 * k);
      font('Text', 'normal', 12);
      for (const l of t) { put(l, x2 + 11 * k, R.room(lh)); R.down(lh); }
      R.down(4 * k);
    }
    if (r.notes) {
      font('Text', 'normal', 10, SOFT); const t = wrap(r.notes, w2 - 11 * k);
      R.down(1 * k); R.room(Math.min(t.length + 1, 4) * 5 * k);
      font('Text', 'bold', 10, SOFT); put('Notatki', x2 + 11 * k, R.room(5 * k)); R.down(5 * k); font('Text', 'normal', 10, SOFT);
      for (const l of t) { put(l, x2 + 11 * k, R.room(5 * k)); R.down(5 * k); }
    }
    for (let p = startPage; p <= doc.getNumberOfPages(); p++) owner[p] = r.title;
    doc.setPage(doc.getNumberOfPages());
  }

  for (let i = 0; i < tocPages; i++) {
    doc.setPage(2 + i);
    font('Head', 'normal', 25); put('Spis treści', M, M + 8 * k);
    list.slice(i * perPage, (i + 1) * perPage).forEach(({ recipe }, j) => {
      const at = tocTop + j * rowH, page = starts[i * perPage + j];
      font('Text', 'normal', 11.5); const name = wrap(recipe.title, W - 2 * M - 16 * k)[0];
      put(name, M, at); font('Text', 'bold', 11.5, RIM); put(String(page), W - M, at, { align: 'right' });
      doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(M, at + 2.6 * k, W - M, at + 2.6 * k);
      doc.link(M, at - 5 * k, W - 2 * M, rowH, { pageNumber: page });
    });
  }
  const total = doc.getNumberOfPages();
  for (const [p, t] of Object.entries(owner)) {
    if (total === 1) break;
    doc.setPage(+p); font('Text', 'normal', 9, SOFT);
    put(wrap(t, W - 2 * M - 20)[0], M, H - 10 * k); put(p, W - M, H - 10 * k, { align: 'right' });
  }
  return doc.output('blob');
}
