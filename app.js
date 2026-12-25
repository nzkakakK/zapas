'use strict';
const KEY = 'zapas.v1';
const TYPES = { ziolo: 'Zioło', hasz: 'Hasz' };
const PERIODS = { week: '7 dni', month: '30 dni', year: 'Rok', all: 'Całość' };
const $ = s => document.querySelector(s);
const view = $('#view'), sheet = $('#sheet'), toastEl = $('#toast');

/* ---------- Pomocnicze ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const round = n => Math.round(n * 1000) / 1000;
const g = n => round(n).toLocaleString('pl-PL', { maximumFractionDigits: 2 }) + '\u00a0g';
const zl = n => n.toLocaleString('pl-PL', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }) + '\u00a0zł';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const parse = s => { const t = String(s).trim().replace(/\s/g, '').replace(',', '.'); return /^\d*\.?\d+$|^\d+\.$/.test(t) ? round(+t) : NaN; };
const pad = n => String(n).padStart(2, '0');
const dayKey = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const localInput = d => { d = new Date(d); return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const day0 = d => { d = new Date(d); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => { d = new Date(d); d.setDate(d.getDate() + n); return d; };
const keyDate = k => new Date(k + 'T00:00');
const dayDiff = (a, b) => Math.round((day0(b) - day0(a)) / 864e5);
const fmt = (d, o) => new Date(d).toLocaleDateString('pl-PL', o);
const longDate = d => fmt(d, { day: 'numeric', month: 'long', year: 'numeric' });
const days = n => n === 1 ? '1 dzień' : `${n} dni`;
const relDay = d => { const n = dayDiff(d, new Date()); return n === 0 ? 'Dzisiaj' : n === 1 ? 'Wczoraj' : fmt(d, { weekday: 'long', day: 'numeric', month: 'long', ...(new Date(d).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }); };
const time = d => new Date(d).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
const icon = p => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
const I = {
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
  stock: 'M7 3h10v3H7zM6 9q0-2 2-3h8q2 1 2 3v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM6 13h12',
  stats: 'M5 20v-7M12 20V4M19 20v-11',
  history: 'M12 7v5l3 2M4 12a8 8 0 1 0 3-6.2M4 4v4h4',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  close: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14'
};

/** Ikonka rodzaju: liść z siedmiu listków (SVG) albo kawałki haszu (hasz.png). */
const LEAF = [[0, 15, 2.5], [36, 13, 2.2], [-36, 13, 2.2], [72, 9.5, 1.8], [-72, 9.5, 1.8], [108, 5.5, 1.3], [-108, 5.5, 1.3]]
  .map(([a, l, w]) => `<path transform="translate(12 17) rotate(${a})" d="M0 0Q${w} ${-l * .5} 0 ${-l}Q${-w} ${-l * .5} 0 0Z"/>`).join('')
  + '<path d="M12 16.5Q12 20 13.2 22.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>';
const mark = type => type === 'hasz' ? '<img class="mark" src="hasz.png" alt="">'
  : `<svg class="mark" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${LEAF}</svg>`;

/* ---------- Dane (wyłącznie localStorage tego urządzenia) ----------
   items: zakupy; uses: zużycie. Wpis z adj=true to korekta stanu, nieliczona w statystykach. */
function clean(raw) {
  if (!raw || !Array.isArray(raw.items) || !Array.isArray(raw.uses)) throw new Error('format');
  const num = (n, min) => typeof n === 'number' && isFinite(n) && n >= min;
  const items = raw.items.map(x => {
    if (!x || !TYPES[x.type] || !num(x.grams, 0.001) || !/^\d{4}-\d\d-\d\d$/.test(x.date) || isNaN(keyDate(x.date))) throw new Error('item');
    return { id: String(x.id), type: x.type, name: String(x.name || '').slice(0, 60), date: x.date, grams: x.grams, price: num(x.price, 0) ? x.price : null };
  });
  const ids = new Set(items.map(x => x.id));
  if (ids.size !== items.length) throw new Error('id');
  const uses = raw.uses.map(x => {
    if (!x || !ids.has(String(x.itemId)) || !num(x.ts, 0) || !num(x.grams, x.adj ? -1e6 : 0.001)) throw new Error('use');
    return { id: String(x.id), itemId: String(x.itemId), ts: x.ts, grams: x.grams, ...(x.adj && { adj: true }) };
  });
  return { items, uses, backup: num(raw.backup, 0) ? raw.backup : null };
}
let db = { items: [], uses: [], backup: null };
try {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try { db = clean(JSON.parse(raw)); }
    catch { localStorage.setItem(KEY + '.uszkodzone', raw); setTimeout(() => toast('Nie udało się odczytać danych. Wczytaj kopię zapasową.')); }
  }
} catch { setTimeout(() => toast('Pamięć przeglądarki jest zablokowana.')); }

let undoState = null;
function write() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch { return false; }
}
/** Wykonuje zmianę, zapisuje ją i daje możliwość cofnięcia. */
function commit(change, msg) {
  const before = JSON.stringify(db);
  change();
  if (!write()) { db = JSON.parse(before); render(); closeSheet(); return toast('Nie udało się zapisać. Sprawdź wolne miejsce w telefonie.'); }
  undoState = before;
  closeSheet(); render(); toast(msg, true);
}
const item = id => db.items.find(x => x.id === id);
const left = (it, except) => round(it.grams - sum(db.uses.filter(u => u.itemId === it.id && u.id !== except), u => u.grams));
const label = it => it.name || TYPES[it.type];
const active = type => db.items.filter(x => (!type || x.type === type) && left(x) > 0).sort((a, b) => a.date.localeCompare(b.date));
const real = type => db.uses.filter(u => !u.adj && (!type || item(u.itemId).type === type));
const firstDay = type => {
  const t = [...db.items.filter(x => !type || x.type === type).map(x => +keyDate(x.date)), ...real(type).map(u => u.ts)];
  return t.length ? day0(Math.min(...t)) : null;
};
/** Średnie dzienne tempo z ostatnich 30 dni; null, gdy danych jest mniej niż z 7 dni. */
function pace(type) {
  const list = real(type); if (!list.length) return null;
  const today = day0(new Date()), first = day0(Math.min(...list.map(u => u.ts)));
  const from = new Date(Math.max(first, addDays(today, -29))), n = dayDiff(from, today) + 1;
  return n < 7 ? null : sum(list.filter(u => u.ts >= +from), u => u.grams) / n;
}

/* ---------- Widoki ---------- */
let tab = 'home', period = 'month', filter = '', mode = 'out', histFilter = '', selected = null, histLimit = 60;
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent);

function render(anim) {
  view.className = (tab === 'home' || tab === 'stock' ? '' : 'short') + (anim ? ' anim' : '');
  view.innerHTML = { home, stock, stats, history: historyView }[tab]();
  $('#tabs').innerHTML = [['home', 'Start'], ['stock', 'Zapasy'], ['stats', 'Statystyki'], ['history', 'Historia']]
    .map(([k, t]) => `<button data-act="tab" data-v="${k}"${k === tab ? ' aria-current="page"' : ''}>${icon(I[k])}${t}</button>`).join('');
}
const installNote = () => iOS && !standalone
  ? `<div class="note"><strong>Najpierw dodaj aplikację do ekranu początkowego.</strong><br>W Safari wybierz Udostępnij, a potem „Do ekranu początkowego”. Dane wpisane tutaj nie przejdą do aplikacji z ikony.</div>` : '';

function home() {
  const total = sum(active(), x => left(x)), p = pace(), last = real().sort((a, b) => b.ts - a.ts)[0];
  const today = sum(real().filter(u => dayKey(u.ts) === dayKey(new Date())), u => u.grams);
  const needBackup = db.uses.length >= 10 && (!db.backup || dayDiff(db.backup, new Date()) >= 30);
  const est = !db.items.length ? 'Dodaj pierwszy zakup, żeby zacząć.' : !total ? 'Zapas się skończył.'
    : p > 0 ? `Przy obecnym tempie wystarczy na około ${days(Math.max(1, Math.round(total / p)))}.`
    : p === 0 ? 'Brak zużycia w ostatnich 30 dniach.' : 'Prognoza pojawi się po tygodniu zapisków.';
  return `<div class="top"><h1>Zapas</h1><button class="icon" data-act="settings" aria-label="Ustawienia i kopia zapasowa">${icon(I.gear)}</button></div>
  ${installNote()}
  <div class="hero">${levels(total)}<p class="soft">${est}</p></div>
  <div class="jars">${Object.keys(TYPES).map(jar).join('')}</div>
  ${last ? `<h2>Ostatnio</h2><div class="list">
    <div class="row"><span class="grow">Zużyte dzisiaj</span><span class="val num${today ? ' out' : ''}">${today ? '−' : ''}${g(today)}</span></div>
    ${useRow(last, true)}</div>` : ''}
  ${needBackup ? `<div class="note" style="margin-top:16px">Dane są tylko w tym telefonie. Warto zrobić kopię zapasową.<br><button class="btn" style="margin-top:12px" data-act="export">Zapisz kopię</button></div>` : ''}
  <div class="cta"><div>${total ? `<button class="btn add" data-act="buy">${icon(I.plus)}Zakup</button><button class="btn main" data-act="use">Zapisz zużycie</button>` : '<button class="btn main" data-act="buy">Dodaj zakup</button>'}</div></div>`;
}
const bigNum = n => g(n).replace(/\u00a0g$/, '<small>g</small>');
/** Łuk o początku i długości w ułamkach obwodu. Szersze, przezroczyste obrysy dają neonową poświatę. */
function arc(radius, start, len, color, width) {
  const c = 2 * Math.PI * radius;
  return [[width + 14, .07], [width + 7, .16], [width, 1]].map(([w, o]) => `<circle class="arc" cx="120" cy="120" r="${radius}" fill="none" stroke="${color}" stroke-opacity="${o}" stroke-width="${w}" stroke-dasharray="${c * len} ${c}" stroke-dashoffset="${-c * start}" transform="rotate(-90 120 120)"/>`).join('');
}
const track = (radius, width) => `<circle cx="120" cy="120" r="${radius}" fill="none" stroke="var(--raised)" stroke-width="${width}"/>`;
/** Koło stanu: długość łuku to udział rodzaju w łącznej liczbie gramów. */
function levels(total) {
  const parts = Object.keys(TYPES).map(t => ({ t, v: sum(active(t), x => left(x)) })).filter(p => p.v);
  const gap = parts.length > 1 ? .008 : 0; let at = 0;
  const arcs = parts.map(p => { const f = p.v / total, h = arc(94, at + gap / 2, Math.max(.004, f - gap), `var(--${p.t})`, 26); at += f; return h; }).join('');
  return `<div class="ring"><svg viewBox="0 0 240 240" aria-hidden="true">${arcs || track(94, 26)}</svg><div class="mid"><span class="soft">Masz</span><b>${bigNum(total)}</b></div></div>`;
}
function jar(type) {
  const list = active(type), l = sum(list, x => left(x)), all = sum(list, x => x.grams), p = pace(type);
  return `<button class="jar ${type}" data-act="jar" data-v="${type}"><span>${mark(type)}${TYPES[type]}</span><strong>${g(l)}</strong>
    <span class="soft">${l ? `z ${g(all)}${p > 0 ? `, ok. ${days(Math.max(1, Math.round(l / p)))}` : ''}` : 'Dodaj zakup'}</span></button>`;
}
function stock() {
  const card = it => {
    const l = left(it);
    return `<button class="card item ${it.type}" data-act="buy" data-v="${esc(it.id)}">
      <span class="line"><span class="name">${mark(it.type)}${esc(label(it))}</span><span class="num name">${g(l)}</span></span>
      <div class="meter"><i style="width:${Math.max(0, Math.min(100, l / it.grams * 100))}%"></i></div>
      <span class="line soft"><span>${TYPES[it.type]}, ${fmt(keyDate(it.date), { day: 'numeric', month: 'short', year: 'numeric' })}</span><span>z ${g(it.grams)}</span></span>
      ${it.price != null ? `<span class="soft">${zl(it.price)}, czyli ${zl(Math.round(it.price / it.grams * 100) / 100)} za gram</span>` : ''}</button>`;
  };
  const on = active().reverse(), off = db.items.filter(x => left(x) <= 0).sort((a, b) => b.date.localeCompare(a.date));
  const group = t => { const l = on.filter(x => x.type === t); return l.length ? `<h2>${TYPES[t]}, ${g(sum(l, x => left(x)))}</h2>${l.map(card).join('')}` : ''; };
  return `<div class="top"><h1>Zapasy</h1></div>
  ${db.items.length ? '' : `<div class="empty-state"><strong>Nic tu jeszcze nie ma</strong><p class="soft">Dodaj zakup: rodzaj, gramaturę i datę.</p></div>`}
  ${Object.keys(TYPES).map(group).join('')}
  ${off.length ? `<details><summary>Zużyte (${off.length})</summary>${off.map(card).join('')}</details>` : ''}
  <div class="cta"><div><button class="btn main" data-act="buy">Dodaj zakup</button></div></div>`;
}
/** Wiersz ruchu: zakup zielony z plusem, zużycie pomarańczowe z minusem, korekta neutralna. */
function moveRow(kind, act, id, it, info, grams) {
  const sign = kind === 'in' || grams < 0 ? '+' : '−';
  return `<button class="row move ${kind} ${it.type}" data-act="${act}" data-v="${esc(id)}">${mark(it.type)}<span class="grow"><span>${esc(label(it))}</span><span class="soft">${info}</span></span><span class="val num">${sign}${g(Math.abs(grams))}</span></button>`;
}
const useRow = (u, withDay) => moveRow(u.adj ? 'adj' : 'out', 'edituse', u.id, item(u.itemId), `${u.adj ? 'Korekta stanu' : 'Zużycie'}, ${withDay ? relDay(u.ts).toLowerCase() + ' ' : ''}${time(u.ts)}`, u.grams);
const buyRow = it => moveRow('in', 'buy', it.id, it, `Zakup${it.price != null ? ', ' + zl(it.price) : ''}`, it.grams);
const seg = (act, opts, cur, aria) => `<div class="seg" role="group" aria-label="${aria}">${opts.map(([k, t]) => `<button data-act="${act}" data-v="${k}" aria-pressed="${k === cur}">${t}</button>`).join('')}</div>`;
function historyView() {
  const all = [...(histFilter === 'in' ? [] : db.uses.filter(u => !histFilter || !u.adj).map(u => ({ t: u.ts, d: dayKey(u.ts), out: u.adj ? 0 : u.grams, in: 0, h: () => useRow(u) }))),
    ...(histFilter === 'out' ? [] : db.items.map(it => ({ t: +keyDate(it.date), d: it.date, out: 0, in: it.grams, h: () => buyRow(it) })))]
    .sort((a, b) => b.t - a.t);
  const totals = new Map(), groups = new Map();
  all.forEach(e => { const t = totals.get(e.d) || { in: 0, out: 0 }; t.in += e.in; t.out += e.out; totals.set(e.d, t); });
  all.slice(0, histLimit).forEach(e => groups.set(e.d, [...(groups.get(e.d) || []), e]));
  const head = d => { const t = totals.get(d); return `<div class="day"><h2 class="cap">${relDay(keyDate(d))}</h2><span class="num">${t.in ? `<b class="in">+${g(t.in)}</b>` : ''}${t.out ? `<b class="out">−${g(t.out)}</b>` : ''}</span></div>`; };
  return `<div class="top"><h1>Historia</h1></div>${seg('histfilter', [['', 'Wszystko'], ['in', 'Zakupy'], ['out', 'Zużycie']], histFilter, 'Co pokazać')}` + (all.length
    ? [...groups].map(([d, l]) => `${head(d)}<div class="list">${l.map(e => e.h()).join('')}</div>`).join('')
      + (all.length > histLimit ? '<button class="btn" style="margin-top:20px" data-act="more">Pokaż starsze</button>' : '')
    : `<div class="empty-state"><strong>${histFilter === 'in' ? 'Brak zakupów' : histFilter === 'out' ? 'Brak zużycia' : 'Historia jest pusta'}</strong><p class="soft">Nowe wpisy pojawią się tutaj.</p></div>`);
}

/* ---------- Statystyki ---------- */
function range() {
  const today = day0(new Date()), first = firstDay(filter) || today;
  if (period === 'week' || period === 'month') {
    const n = period === 'week' ? 7 : 30, from = addDays(today, 1 - n);
    return { from, prev: [addDays(from, -n), from], buckets: Array.from({ length: n }, (_, i) => [addDays(from, i), addDays(from, i + 1)]), unit: 'day' };
  }
  const months = period === 'year' ? 12 : Math.max(1, (today.getFullYear() - first.getFullYear()) * 12 + today.getMonth() - first.getMonth() + 1);
  if (months > 24) {
    const y0 = first.getFullYear();
    return { from: new Date(y0, 0, 1), buckets: Array.from({ length: today.getFullYear() - y0 + 1 }, (_, i) => [new Date(y0 + i, 0, 1), new Date(y0 + i + 1, 0, 1)]), unit: 'year' };
  }
  const m = i => new Date(today.getFullYear(), today.getMonth() - months + 1 + i, 1), from = m(0);
  const end = addDays(today, 1);
  return { from, prev: period === 'year' ? [new Date(from.getFullYear() - 1, from.getMonth(), 1), new Date(end.getFullYear() - 1, end.getMonth(), end.getDate())] : null,
    buckets: Array.from({ length: months }, (_, i) => [m(i), m(i + 1)]), unit: 'month' };
}
const bucketName = (d, unit) => unit === 'day' ? fmt(d, { weekday: 'short', day: 'numeric', month: 'long' }) : unit === 'month' ? fmt(d, { month: 'long', year: 'numeric' }) : String(d.getFullYear());

function stats() {
  const r = range(), first = firstDay(filter), end = addDays(day0(new Date()), 1), buying = mode === 'in';
  const within = (l, a, b) => l.filter(e => e.ts >= +a && e.ts < +b), grams = l => round(sum(l, e => e.grams));
  const usesAll = real(filter).map(u => ({ ts: u.ts, grams: u.grams, type: item(u.itemId).type, name: item(u.itemId).name }));
  const buysAll = db.items.filter(x => !filter || x.type === filter).map(x => ({ ts: +keyDate(x.date), grams: x.grams, type: x.type, name: x.name, price: x.price }));
  const uses = within(usesAll, r.from, end), buys = within(buysAll, r.from, end);
  const list = buying ? buys : uses, total = grams(list), color = SHADES[mode];
  const from = first && first > r.from ? first : r.from, n = first ? Math.max(1, dayDiff(from, end)) : 0;
  let delta = '';
  if (r.prev) {
    const before = grams(within(buying ? buysAll : usesAll, ...r.prev));
    if (!first || first > r.prev[0] || !before) delta = 'Brak pełnych danych z poprzedniego okresu.';
    else { const d = Math.round((total / before - 1) * 100); delta = d === 0 ? 'Tyle samo co w poprzednim okresie.' : `O ${Math.abs(d)}% ${d < 0 ? 'mniej' : 'więcej'} niż w poprzednim okresie (${g(before)}).`; }
  }
  const types = filter ? [filter] : Object.keys(TYPES);
  const data = r.buckets.map(([a, b]) => { const l = within(list, a, b); return { a, v: types.map(t => grams(l.filter(e => e.type === t))) }; });
  if (selected != null && selected >= data.length) selected = null;
  // Koło: bez filtra podział na rodzaje, z filtrem podział na odmiany (najwyżej 5 i „Inne”).
  let parts;
  if (!filter) parts = types.map((t, i) => ({ name: TYPES[t], color: color[i], v: grams(list.filter(e => e.type === t)) })).filter(x => x.v);
  else {
    const by = new Map(); list.forEach(e => { const k = e.name || 'Bez nazwy'; by.set(k, (by.get(k) || 0) + e.grams); });
    const all = [...by].sort((a, b) => b[1] - a[1]), top = all.length > 6 ? [...all.slice(0, 5), ['Inne', sum(all.slice(5), x => x[1])]] : all;
    parts = top.map(([name, v], i) => ({ name, v, color: color[i] }));
  }
  const tile = (t, v, s = '') => `<div class="card"><span class="soft">${t}</span><b>${v}</b><span class="soft">${s}</span></div>`;
  const pick = (k, t, sign, v) => `<button class="pick ${k}" data-act="mode" data-v="${k}" aria-pressed="${k === mode}"><span>${t}</span><b class="num">${v ? sign : ''}${g(v)}</b></button>`;
  const priced = buys.filter(x => x.price != null), spent = sum(priced, x => x.price), usedDays = new Set(uses.map(u => dayKey(u.ts))).size;
  const ofDays = n ? `z ${n === 1 ? '1 dnia' : n + ' dni'}` : '', sel = selected != null && data[selected], what = buying ? 'Zakupy' : 'Zużycie';
  return `<div class="top"><h1>Statystyki</h1></div>
  ${seg('period', Object.entries(PERIODS), period, 'Okres')}
  ${seg('filter', [['', 'Razem'], ...Object.entries(TYPES)], filter, 'Rodzaj')}
  <div class="picks" role="group" aria-label="Co pokazać na wykresach">${pick('out', 'Zużyto', '−', grams(uses))}${pick('in', 'Kupiono', '+', grams(buys))}</div>
  <div class="stat ${mode}">
  <div class="card">${total ? `${donut(parts, total, buying ? 'Kupiono' : 'Zużyto')}<p class="soft center">${delta}</p></div>
  <div class="card"><strong>${what} ${{ day: 'dzień po dniu', month: 'miesiąc po miesiącu', year: 'rok po roku' }[r.unit]}</strong>
    ${chart(data, types.map((t, i) => color[i]), r.unit, what)}
    ${types.length > 1 ? `<div class="legend">${types.map((t, i) => `<span style="--c:${color[i]}"><i class="dot"></i>${TYPES[t]}</span>`).join('')}</div>` : ''}
    <p class="read" aria-live="polite">${sel ? `<strong style="color:var(--ink)">${bucketName(sel.a, r.unit)}: ${buying ? 'kupiono' : 'zużyto'} ${g(sum(sel.v, x => x))}</strong>${types.length > 1 ? `<br>${types.map((t, i) => `${TYPES[t]} ${g(sel.v[i])}`).join(', ')}` : ''}` : 'Dotknij słupka, żeby zobaczyć szczegóły.'}</p>
    <details><summary>Pokaż tabelę</summary><table><tr><th>${what}</th>${types.map(t => `<th>${TYPES[t]}</th>`).join('')}</tr>${data.filter(d => sum(d.v, x => x)).reverse().map(d => `<tr><td>${bucketName(d.a, r.unit)}</td>${d.v.map(v => `<td>${g(v)}</td>`).join('')}</tr>`).join('')}</table></details>`
    : `<div class="ring"><svg viewBox="0 0 240 240" aria-hidden="true">${track(94, 26)}</svg><div class="mid"><span class="soft">${buying ? 'Kupiono' : 'Zużyto'}</span><b class="big">${bigNum(0)}</b></div></div><p class="soft center">${buying ? 'Brak zakupów w tym okresie.' : 'Brak zużycia w tym okresie.'}</p>`}</div>
  <div class="tiles">${buying
    ? tile('Wydatki', zl(spent), `zakupy: ${buys.length}`) + tile('Średnio za gram', priced.length ? zl(Math.round(spent / sum(priced, x => x.grams) * 100) / 100) : '–', priced.length < buys.length ? 'część zakupów bez ceny' : '')
    : tile('Średnio dziennie', n ? g(total / n) : '–', ofDays) + tile('Dni przerwy', n ? n - usedDays : '–', ofDays)}</div></div>`;
}
// Barwy mówią, co widać: odcienie pomarańczowego to zużycie, zielonego to zakupy.
const SHADES = {
  out: ['#e8691c', '#ffcf9e', '#9c3f0e', '#ff9d52', '#7a5238', '#c98f63'],
  in: ['#14c96c', '#b4ffdf', '#0c7d5b', '#4be3e0', '#1f8f3f', '#35604c']
};
function donut(parts, total, title) {
  // Przerwa między wycinkami; bardzo małe wycinki zostają widoczne.
  const gap = parts.length > 1 ? .008 : 0; let at = 0;
  const arcs = parts.map(p => { const f = p.v / total, h = arc(94, at + gap / 2, Math.max(.004, f - gap), p.color, 26); at += f; return h; }).join('');
  const pct = v => { const n = Math.round(v / total * 100); return n ? n + '%' : '<1%'; };
  return `<div class="ring"><svg viewBox="0 0 240 240" role="img" aria-label="${title}: podział. Wartości są na liście poniżej.">${arcs}</svg><div class="mid"><span class="soft">${title}</span><b class="big">${bigNum(total)}</b></div></div>
    <div class="parts">${parts.map(p => `<div><i class="dot" style="--c:${p.color}"></i><span class="grow">${esc(p.name)}</span><span class="soft num">${g(p.v)}</span><b class="num">${pct(p.v)}</b></div>`).join('')}</div>`;
}
function chart(data, colors, unit, what) {
  const W = 340, H = 180, L = 34, B = 22, T = 10, ph = H - B - T, max = Math.max(...data.map(d => sum(d.v, x => x)));
  const pow = 10 ** Math.floor(Math.log10(max)), top = [1, 2, 4, 5, 10].map(x => x * pow).find(x => x >= max - 1e-9);
  const step = (W - L) / data.length, bw = Math.min(24, Math.max(4, step * 0.68)), y = v => T + ph * (1 - v / top);
  const every = data.length > 24 ? 7 : data.length > 7 ? Math.ceil(data.length / 6) : 1;
  const short = d => unit === 'day' ? (data.length <= 7 ? fmt(d, { weekday: 'short' }) : `${d.getDate()}.${pad(d.getMonth() + 1)}`) : unit === 'month' ? fmt(d, { month: 'short' }) : d.getFullYear();
  const grid = [0, top / 2, top].map(v => `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${round(v).toLocaleString('pl-PL')}</text>`).join('');
  const bars = data.map((d, i) => {
    const x = L + step * i + (step - bw) / 2; let base = y(0), out = i === selected ? `<rect class="sel" x="${L + step * i}" y="${T}" width="${step}" height="${ph}" rx="4"/>` : '';
    const lastIdx = d.v.reduce((a, v, j) => v ? j : a, -1);
    d.v.forEach((v, j) => {
      if (!v) return;
      const h = Math.max(1.5, v / top * ph - (j !== lastIdx ? 2 : 0)), t = base - h, q = j === lastIdx ? Math.min(4, bw / 2, h) : 0;
      out += `<path fill="${colors[j]}" d="M${x},${base}V${t + q}Q${x},${t} ${x + q},${t}H${x + bw - q}Q${x + bw},${t} ${x + bw},${t + q}V${base}Z"/>`;
      base -= v / top * ph;
    });
    // Etykiety liczone od końca, żeby najnowszy okres był zawsze podpisany.
    if ((data.length - 1 - i) % every === 0) out += `<text x="${Math.min(L + step * (i + .5), W - 14)}" y="${H - 5}" text-anchor="middle">${short(d.a)}</text>`;
    return out + `<rect data-act="bar" data-v="${i}" x="${L + step * i}" y="0" width="${step}" height="${H}" fill="transparent"/>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${what} w gramach. Dokładne wartości są w tabeli poniżej.">${grid}${bars}</svg>`;
}

/* ---------- Arkusze ---------- */
function openSheet(title, body) {
  sheet.innerHTML = `<div class="top"><h1 tabindex="-1" autofocus style="outline:0">${title}</h1><button class="icon" data-act="close" aria-label="Zamknij">${icon(I.close)}</button></div>${body}`;
  toastEl.classList.remove('on');
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
const closeSheet = () => { if (sheet.open) sheet.close(); };
const err = m => { const e = $('#sheet .err'); e.textContent = m; e.scrollIntoView({ block: 'center' }); };

function amounts(id) {
  const l = left(item(id));
  return [0.1, 0.25, 0.5, 1].map(a => `<button type="button" data-act="quick" data-v="${a}"${a > l ? ' disabled' : ''}>${g(a)}</button>`).join('')
    + (l <= 1 ? `<button type="button" class="rest" data-act="quick" data-v="${l}">Cała reszta, ${g(l)}</button>` : '');
}
function useSheet(type) {
  const list = active(type); if (!list.length) return buySheet(null, type);
  const recent = real(type).sort((a, b) => b.ts - a.ts).find(u => list.some(x => x.id === u.itemId)), cur = recent ? recent.itemId : list[0].id;
  openSheet('Zapisz zużycie', `<form data-form="use">
    <div class="chips scroll">${[item(cur), ...list.filter(x => x.id !== cur)].map(it => `<label class="${it.type}"><input type="radio" name="source" value="${esc(it.id)}"${it.id === cur ? ' checked' : ''}><span>${mark(it.type)}${esc(label(it))}, ${g(left(it))}</span></label>`).join('')}</div>
    <div class="chips fill" role="radiogroup" aria-label="Kiedy"><label><input type="radio" name="when" value="now" checked><span>Teraz</span></label><label><input type="radio" name="when" value="custom"><span>Inna data</span></label></div>
    <label class="f" id="when" hidden><span>Data i godzina zużycia</span><input name="ts" type="datetime-local"></label>
    <div class="amounts num">${amounts(cur)}</div>
    <label class="f"><span>Inna ilość (g)</span><input name="grams" inputmode="decimal" autocomplete="off" placeholder="np. 0,3"></label>
    <p class="err" role="alert"></p><button class="btn">Zapisz inną ilość</button></form>`);
}
function editUseSheet(u) {
  const it = item(u.itemId);
  openSheet(u.adj ? 'Korekta stanu' : 'Edytuj zużycie', `<form data-form="edituse" data-id="${esc(u.id)}"><p class="soft" style="margin-bottom:16px">${esc(label(it))}, ${TYPES[it.type]}</p>
    ${u.adj ? `<p style="margin-bottom:20px">${longDate(u.ts)}: stan ${u.grams > 0 ? 'zmniejszony' : 'zwiększony'} o ${g(Math.abs(u.grams))}. Korekty nie wliczają się do statystyk.</p><p class="err" role="alert"></p>`
    : `<div><label class="f"><span>Ilość (g)</span><input name="grams" inputmode="decimal" autocomplete="off" value="${String(u.grams).replace('.', ',')}"></label>
    <label class="f"><span>Kiedy</span><input name="ts" type="datetime-local" value="${localInput(u.ts)}"></label></div>
    <p class="err" role="alert"></p><button class="btn main">Zapisz zmiany</button>`}
    <button type="button" class="btn danger" data-act="deluse" data-v="${esc(u.id)}">Usuń wpis</button></form>`);
}
function buySheet(it, type) {
  const v = it || { type: type || (db.items.length ? db.items[db.items.length - 1].type : 'ziolo'), name: '', date: dayKey(new Date()), grams: '', price: null };
  const n = x => x == null ? '' : String(x).replace('.', ',');
  openSheet(it ? 'Szczegóły zakupu' : 'Nowy zakup', `<form data-form="buy"${it ? ` data-id="${esc(it.id)}"` : ''}>
    <div class="chips fill">${Object.entries(TYPES).map(([k, t]) => `<label class="${k}"><input type="radio" name="type" value="${k}"${k === v.type ? ' checked' : ''}><span>${mark(k)}${t}</span></label>`).join('')}</div>
    <div class="two"><label class="f"><span>Ilość (g)</span><input name="grams" inputmode="decimal" autocomplete="off" placeholder="np. 5" value="${n(v.grams)}"></label>
    <label class="f"><span>Cena całości (zł)</span><input name="price" inputmode="decimal" autocomplete="off" placeholder="opcjonalnie" value="${n(v.price)}"></label></div>
    <label class="f"><span>Nazwa lub odmiana</span><input name="name" maxlength="60" autocomplete="off" placeholder="opcjonalnie" value="${esc(v.name)}"></label>
    <label class="f"><span>Data zakupu</span><input name="date" type="date" value="${v.date}"></label>
    <p class="err" role="alert"></p><button class="btn main">${it ? 'Zapisz zmiany' : 'Dodaj zakup'}</button>
    ${it ? `<button type="button" class="btn" data-act="adjust" data-v="${esc(it.id)}">Popraw stan po zważeniu</button><button type="button" class="btn danger" data-act="delitem" data-v="${esc(it.id)}">Usuń zakup</button>` : ''}</form>`);
}
function adjustSheet(it) {
  openSheet('Popraw stan', `<form data-form="adjust" data-id="${esc(it.id)}"><p class="soft" style="margin-bottom:16px">Według zapisków zostało ${g(left(it))}. Różnica nie wliczy się do statystyk zużycia.</p>
    <label class="f"><span>Ile jest naprawdę (g)</span><input name="grams" inputmode="decimal" autocomplete="off" placeholder="np. 2,4"></label>
    <p class="err" role="alert"></p><button class="btn main">Zapisz stan</button></form>`);
}
function settingsSheet() {
  openSheet('Dane i kopia', `<p class="soft" style="margin-bottom:16px">Wszystko jest zapisane tylko w tym urządzeniu. Usunięcie aplikacji z telefonu kasuje także dane.</p>
    <p class="soft" style="margin-bottom:16px">${db.backup ? `Ostatnia kopia: ${longDate(db.backup)}.` : 'Nie masz jeszcze kopii zapasowej.'}</p>
    <button class="btn main" data-act="export">Zapisz kopię</button><button class="btn" data-act="import">Wczytaj kopię</button>
    <button class="btn danger" data-act="wipe">Usuń wszystkie dane</button>`);
}

/* ---------- Kopia zapasowa ---------- */
async function exportData() {
  const name = `zapas-${dayKey(new Date())}.json`, file = new File([JSON.stringify(db, null, 1)], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
    db.backup = Date.now(); write(); closeSheet(); render(); toast('Kopia gotowa');
  } catch (e) { if (e.name !== 'AbortError') { closeSheet(); toast('Nie udało się zapisać kopii.'); } }
}
function importData() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => {
    try {
      const next = clean(JSON.parse(await inp.files[0].text()));
      if (db.items.length && !confirm('Zastąpić obecne dane danymi z kopii?')) return;
      commit(() => { db = next; }, 'Kopia wczytana');
    } catch { closeSheet(); toast('To nie jest prawidłowa kopia z tej aplikacji.'); }
  };
  inp.click();
}

/* ---------- Zdarzenia ---------- */
let toastTimer;
function toast(msg, undo) {
  toastEl.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-act="undo">Cofnij</button>' : ''}`;
  toastEl.classList.add('on'); clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 6000);
}
function readTime(s) {
  const t = new Date(s).getTime();
  if (isNaN(t)) { err('Podaj datę i godzinę.'); return null; }
  if (t > Date.now() + 60000) { err('Ta data jest w przyszłości.'); return null; }
  return t;
}
function addUse(form, grams) {
  const it = item(form.elements.source.value), ts = form.elements.when.value === 'now' ? Date.now() : readTime(form.elements.ts.value);
  if (ts == null) return;
  if (!(grams > 0)) return err('Podaj ilość większą od zera, np. 0,3.');
  if (grams > left(it)) return err(`Zostało tylko ${g(left(it))}. Jeśli masz więcej, popraw stan w zakładce Zapasy.`);
  commit(() => db.uses.push({ id: uid(), itemId: it.id, ts, grams }), `Zapisano ${g(grams)}${form.elements.when.value === 'now' ? '' : `, ${relDay(ts).toLowerCase()} ${time(ts)}`}`);
}
const acts = {
  tab: v => { tab = v; selected = null; histLimit = 60; render(true); scrollTo(0, 0); },
  period: v => { period = v; selected = null; render(true); },
  filter: v => { filter = v; selected = null; render(true); },
  mode: v => { mode = v; selected = null; render(true); },
  histfilter: v => { histFilter = v; histLimit = 60; render(); },
  bar: v => { selected = selected === +v ? null : +v; render(); },
  more: () => { histLimit += 100; render(); },
  use: () => useSheet(), jar: v => useSheet(v),
  quick: (v, b) => addUse(b.form, +v),
  buy: v => buySheet(v ? item(v) : null),
  edituse: v => editUseSheet(db.uses.find(u => u.id === v)),
  adjust: v => adjustSheet(item(v)),
  deluse: v => {
    const u = db.uses.find(x => x.id === v);
    if (left(item(u.itemId), v) < 0) return err('Nie można usunąć: zużycie przekroczyłoby ilość z zakupu.');
    commit(() => { db.uses = db.uses.filter(x => x.id !== v); }, 'Usunięto wpis');
  },
  delitem: v => {
    const n = db.uses.filter(u => u.itemId === v).length;
    if (n && !confirm(`Usunąć zakup razem z jego wpisami zużycia (${n})?`)) return;
    commit(() => { db.uses = db.uses.filter(u => u.itemId !== v); db.items = db.items.filter(x => x.id !== v); }, 'Usunięto zakup');
  },
  settings: settingsSheet, export: exportData, import: importData,
  wipe: () => { if (confirm('Usunąć wszystkie zakupy i całą historię?')) commit(() => { db = { items: [], uses: [], backup: null }; }, 'Usunięto dane'); },
  undo: () => { if (undoState) { db = JSON.parse(undoState); undoState = null; write(); render(); toast('Cofnięto'); } },
  close: closeSheet
};
document.addEventListener('click', e => {
  if (e.target === sheet) { const r = sheet.getBoundingClientRect(); if (e.clientY < r.top) closeSheet(); return; }
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) acts[b.dataset.act](b.dataset.v, b);
});
sheet.addEventListener('change', e => {
  if (e.target.name === 'when') {
    const custom = e.target.value === 'custom', input = e.target.form.elements.ts;
    $('#when').hidden = !custom;
    if (custom && !input.value) input.value = localInput(new Date());
  } if (e.target.name === 'source') $('.amounts').innerHTML = amounts(e.target.value); });
sheet.addEventListener('input', () => { const e = $('#sheet .err'); if (e) e.textContent = ''; });
sheet.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target, el = f.elements, id = f.dataset.id, grams = parse(el.grams ? el.grams.value : '');
  if (f.dataset.form === 'use') return addUse(f, grams);
  if (f.dataset.form === 'edituse') {
    const u = db.uses.find(x => x.id === id); if (u.adj) return;
    const max = left(item(u.itemId), id);
    // Bez zmiany minuty zostaje dokładny czas pierwotny.
    const ts = el.ts.value === localInput(u.ts) ? u.ts : readTime(el.ts.value); if (ts == null) return;
    if (!(grams > 0)) return err('Podaj ilość większą od zera, np. 0,3.');
    if (grams > max) return err(`Z tego zakupu można zapisać najwyżej ${g(max)}.`);
    return commit(() => Object.assign(u, { grams, ts }), 'Zapisano zmiany');
  }
  if (f.dataset.form === 'adjust') {
    const it = item(id); if (!(grams >= 0)) return err('Podaj ilość, np. 2,4.');
    const d = round(left(it) - grams); if (!d) return closeSheet();
    return commit(() => db.uses.push({ id: uid(), itemId: id, ts: Date.now(), grams: d, adj: true }), 'Poprawiono stan');
  }
  const price = el.price.value.trim() ? parse(el.price.value) : null, date = el.date.value, used = id ? round(item(id).grams - left(item(id))) : 0;
  if (!(grams > 0)) return err('Podaj ilość w gramach, np. 5.');
  if (grams < used) return err(`Z tego zakupu ubyło już ${g(used)}, więc ilość nie może być mniejsza.`);
  if (Number.isNaN(price)) return err('Cena powinna być liczbą, np. 150.');
  if (!date) return err('Podaj datę zakupu.');
  if (date > dayKey(new Date())) return err('Data zakupu jest w przyszłości.');
  const next = { type: el.type.value, name: el.name.value.trim(), date, grams, price };
  commit(() => id ? Object.assign(item(id), next) : db.items.push({ id: uid(), ...next }), id ? 'Zapisano zmiany' : 'Dodano zakup');
});
// Po powrocie do aplikacji odśwież „dzisiaj” i prognozy.
document.addEventListener('visibilitychange', () => { if (!document.hidden && !sheet.open) render(); });

if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator) {
  // Nowa wersja: przeładuj od razu, chyba że trwa wpisywanie.
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!sheet.open) location.reload(); });
  navigator.serviceWorker.register('sw.js').then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {});
}
render(true);
