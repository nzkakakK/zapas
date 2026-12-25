import { CATEGORIES, parseIngredient, amount, portions, minutes, stepIngredients, timers, fold, tidy } from './parse.js';
import { MODELS, ReadError, photo, fromImages, fromLink, fromText, cleanUrl } from './read.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const view = $('#view'), dock = $('#dock'), sheet = $('#sheet'), full = $('#full'), cook = $('#cook'), toastEl = $('#toast'), pick = $('#pick');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const typo = s => esc(tidy(s));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const icon = p => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
const I = {
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', book: 'M12 6c-2-1.6-5-2-8-1.5v13c3-.5 6-.1 8 1.5 2-1.6 5-2 8-1.5v-13c-3-.5-6-.1-8 1.5zM12 6v13',
  plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4 4',
  camera: 'M4 8h4l1.5-2.5h5L16 8h4v11H4zM12 10a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4', link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.700l1-1',
  text: 'M5 6h14M5 10h14M5 14h14M5 18h8', pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', dots: 'M5 12h.01M12 12h.01M19 12h.01', clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2',
  check: 'M5 12.500l4.5 4.500L19 7.5', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', up: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7', flame: 'M12 3c1 4 5 5.5 5 10.500a5 5 0 0 1-10 0c0-2 1-3 2-4 .3 1.5 1 2 1.7 2C11 9 10.5 6 12 3z'
};

/* ---------- Dane (IndexedDB tego urządzenia) ---------- */
let recipes = [];
const dbp = new Promise((ok, no) => {
  const r = indexedDB.open('przepisy', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('recipes', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function store(mode, fn) {
  const t = (await dbp).transaction('recipes', mode), q = fn(t.objectStore('recipes'));
  return new Promise((ok, no) => { t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); });
}
const byDate = () => recipes.sort((a, b) => b.created - a.created);
async function save(r) {
  await store('readwrite', s => s.put(r));
  const i = recipes.findIndex(x => x.id === r.id);
  if (i < 0) recipes.push(r); else recipes[i] = r;
  byDate(); navigator.storage?.persist?.();
}
const text = (s, n) => String(s ?? '').slice(0, n);
const posInt = (n, max) => Number.isFinite(+n) && +n >= 1 ? Math.min(max, Math.round(+n)) : null;
function clean(r) {
  if (!r || typeof r !== 'object' || !r.title) throw new Error('recipe');
  const list = (a, n) => (Array.isArray(a) ? a : []).map(x => text(x, n).trim()).filter(Boolean).slice(0, 200);
  return {
    id: text(r.id || uid(), 40), created: +r.created || Date.now(), title: text(r.title, 160).trim(), category: CATEGORIES.includes(r.category) ? r.category : 'Inne',
    servings: posInt(r.servings, 100), minutes: posInt(r.minutes, 14400), ing: list(r.ing, 300), steps: list(r.steps, 4000), notes: text(r.notes, 4000).trim(),
    photo: /^data:image\/jpeg;base64,[\w+/=]+$/.test(r.photo) ? r.photo : null, url: /^https?:\/\//.test(r.url) ? text(r.url, 2000) : null
  };
}
const setting = (k, v) => { try { if (v === undefined) return localStorage.getItem('przepisy.' + k); v ? localStorage.setItem('przepisy.' + k, v) : localStorage.removeItem('przepisy.' + k); } catch { return null; } };
const ai = () => ({ key: setting('klucz'), model: MODELS[setting('model')] ? setting('model') : 'claude-opus-5-6' });

/* ---------- Lista ---------- */
let query = '', cat = '';
const scale = {}, ticked = {};
const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches, iOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const HUE = Object.fromEntries(CATEGORIES.map((c, i) => [c, ['yolk', 'tomato', 'cobalt', 'dill', 'yolk', 'berry', 'cobalt', 'dill', 'tomato', 'cobalt'][i]]));
const plate = r => `<span class="plate ${HUE[r.category]}" aria-hidden="true"><b>${esc((r.title.match(/\p{L}/u) || ['?'])[0].toUpperCase())}</b></span>`;
const pic = r => r.photo ? `<img src="${r.photo}" alt="" loading="lazy" decoding="async">` : plate(r);
const meta = r => [r.minutes && minutes(r.minutes), r.servings && portions(r.servings)].filter(Boolean).join(', ') || r.category;

function cards() {
  const q = fold(query.trim());
  const l = recipes.filter(r => (!cat || r.category === cat) && (!q || fold(r.title + ' ' + r.ing.join(' ')).includes(q)));
  return l.length ? l.map(r => `<a class="card" href="#p/${esc(r.id)}"><span class="pic">${pic(r)}</span><strong>${typo(r.title)}</strong><small>${esc(meta(r))}</small></a>`).join('')
    : '<p class="soft none">Nie ma takiego przepisu. Spróbuj innego słowa lub składnika.</p>';
}
function home() {
  const used = CATEGORIES.filter(c => recipes.some(r => r.category === c));
  if (cat && !used.includes(cat)) cat = '';
  const install = iOS && !standalone ? `<div class="note"><strong>Najpierw dodaj aplikację do ekranu początkowego.</strong> W Safari wybierz Udostępnij, a potem „Do ekranu początkowego”. Przepisy zapisane w Safari nie przejdą do aplikacji z ikony.</div>` : '';
  view.className = 'home';
  view.innerHTML = `<header class="top"><h1>Książka kucharska</h1>
    ${recipes.length ? `<button class="round" data-act="book" aria-label="Książka do druku (PDF)">${icon(I.book)}</button>` : ''}
    <button class="round" data-act="settings" aria-label="Ustawienia">${icon(I.gear)}</button></header>${install}
    ${recipes.length ? `<label class="search">${icon(I.search)}<input id="q" type="search" placeholder="Szukaj nazwy lub składnika" value="${esc(query)}" enterkeyhint="search" autocomplete="off"></label>
    ${used.length > 1 ? `<div class="chips">${['', ...used].map(c => `<button data-act="cat" data-v="${c}" aria-pressed="${c === cat}">${c || 'Wszystkie'}</button>`).join('')}</div>` : ''}
    <div class="grid" id="grid">${cards()}</div>`
    : `<div class="empty"><span class="plate cobalt" aria-hidden="true">${icon(I.book)}</span><h2>Dodaj pierwszy przepis</h2>
      <p class="soft">Zrób zdjęcie kartki lub strony z książki, wybierz zrzut ekranu albo wklej link. Aplikacja sama wypełni składniki i kroki.</p>
      <button class="btn" data-act="sample">Pokaż na przykładzie</button></div>`}`;
  dock.innerHTML = `<button class="btn main" data-act="add">${icon(I.plus)}Dodaj przepis</button>`;
}

/* ---------- Przepis ---------- */
const current = () => { const m = location.hash.match(/^#p\/(.+)$/); return m && recipes.find(r => r.id === decodeURIComponent(m[1])); };
const factorOf = r => scale[r.id] == null ? 1 : r.servings ? scale[r.id] / r.servings : scale[r.id];
const times = f => f.toLocaleString('pl-PL', { maximumFractionDigits: 2 });
function scaleText(r) {
  const f = factorOf(r);
  return r.servings ? [portions(scale[r.id] ?? r.servings), Math.abs(f - 1) < 0.001 ? 'Tyle, ile w przepisie' : `${times(f)} × przepis na ${r.servings}`]
    : [`${times(f)} × przepis`, 'Przepis nie podaje liczby porcji'];
}
function ingRow(r, line, i) {
  const p = parseIngredient(line);
  if (p.head) return `<h3>${esc(p.head)}</h3>`;
  const on = ticked[r.id]?.has(i);
  return `<button class="ing" data-act="tick" data-i="${i}" aria-pressed="${!!on}"><b data-q="${i}">${esc(amount(p, factorOf(r)))}</b><span>${typo(p.name)}</span></button>`;
}
function recipe(r) {
  const base = r.servings, max = base ? Math.max(12, base * 3) : 4, val = scale[r.id] ?? (base || 1), [a, b] = scaleText(r), scalable = r.ing.some(l => parseIngredient(l).qty != null);
  view.className = 'recipe';
  view.innerHTML = `<header class="bar"><a class="round" href="#" data-act="home" aria-label="Wróć do listy">${icon(I.back)}</a><button class="round" data-act="menu" aria-label="Więcej">${icon(I.dots)}</button></header>
    <div class="hero${r.photo ? '' : ' bare'}">${pic(r)}</div>
    <div class="body"><h1>${typo(r.title)}</h1><p class="soft meta">${[r.category, r.minutes && minutes(r.minutes)].filter(Boolean).map(esc).join(', ')}</p>
    ${r.ing.length ? `<section><h2>Składniki</h2>${scalable ? `<div class="scale"><div><strong id="sv" class="num">${a}</strong><small id="sf">${b}</small></div>
      <button class="round" data-act="scale" data-d="-1" aria-label="Mniej">${icon('M6 12h12')}</button><button class="round" data-act="scale" data-d="1" aria-label="Więcej porcji">${icon(I.plus)}</button>
      <input id="range" type="range" min="${base ? 1 : .25}" max="${max}" step="${base ? 1 : .25}" value="${val}" aria-label="Liczba porcji" aria-valuetext="${a}" style="--p:${pct(val, base ? 1 : .25, max)}"></div>` : ''}
      <div class="ings">${r.ing.map((l, i) => ingRow(r, l, i)).join('')}</div></section>` : ''}
    ${r.steps.length ? `<section><h2>Przygotowanie</h2><ol class="steps">${r.steps.map((s, i) => `<li><button data-act="cook" data-i="${i}"><i>${i + 1}</i><span>${typo(s)}</span></button></li>`).join('')}</ol></section>` : ''}
    ${r.notes ? `<section><h2>Notatki</h2><p class="notes">${typo(r.notes)}</p></section>` : ''}
    ${r.url ? `<p class="src"><a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">Źródło: ${esc(new URL(r.url).hostname.replace(/^www\./, ''))}</a></p>` : ''}</div>`;
  dock.innerHTML = r.steps.length ? `<button class="btn main" data-act="cook" data-i="0">${icon(I.flame)}Zacznij gotowanie</button>` : '';
}
const pct = (v, min, max) => ((v - min) / (max - min) * 100).toFixed(1) + '%';
function setScale(v) {
  const r = current(), el = $('#range'); if (!r || !el) return;
  v = Math.min(+el.max, Math.max(+el.min, v)); scale[r.id] = v; el.value = v;
  const [a, b] = scaleText(r);
  el.style.setProperty('--p', pct(v, +el.min, +el.max)); el.setAttribute('aria-valuetext', a); $('#sv').textContent = a; $('#sf').textContent = b;
  for (const q of $$('[data-q]', view)) q.textContent = amount(parseIngredient(r.ing[q.dataset.q]), factorOf(r));
}

let last = null;
function render() {
  const r = current();
  if (location.hash && !r) { history.replaceState(null, '', location.pathname); }
  r ? recipe(r) : home();
  const now = r?.id || ''; if (last !== now) { scrollTo(0, now ? 0 : homeScroll); last = now; }
}
let homeScroll = 0;
addEventListener('scroll', () => { if (last === '' && !location.hash) homeScroll = scrollY; }, { passive: true });
addEventListener('hashchange', render);

/* ---------- Gotowanie krok po kroku ---------- */
let step = 0, cooking = null, wake = null;
async function keepAwake(on) {
  try { if (on) { wake ||= await navigator.wakeLock?.request('screen'); wake?.addEventListener('release', () => { wake = null; }); } else { await wake?.release(); wake = null; } } catch { wake = null; }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && cook.open) keepAwake(true); });
function openCook(i) { cooking = current(); step = i; if (!cooking) return; drawCook(); if (!cook.open) cook.showModal(); keepAwake(true); }
function drawCook(dir = 0) {
  const r = cooking, n = r.steps.length, s = r.steps[step], f = factorOf(r), used = stepIngredients(s, r.ing.map(parseIngredient));
  const fixed = Math.abs(f - 1) > 0.001 && /\d\s*(?:g|dag|kg|ml|l|szkl|łyż|szt)/i.test(s);
  cook.innerHTML = `<div class="cook"><header><button class="round" data-act="endcook" aria-label="Zamknij gotowanie">${icon(I.close)}</button><strong>${esc(r.title)}</strong></header>
    <nav class="dots" aria-label="Kroki">${r.steps.map((_, i) => `<button data-act="goto" data-i="${i}" class="${i < step ? 'done' : ''}" ${i === step ? 'aria-current="step"' : ''} aria-label="Krok ${i + 1}"></button>`).join('')}</nav>
    <div class="now ${dir > 0 ? 'fwd' : dir < 0 ? 'rev' : ''}" tabindex="-1"><p class="count">Krok ${step + 1} z ${n}</p><p class="say ${s.length > 260 ? 'long' : s.length > 130 ? 'mid' : ''}">${typo(s)}</p>
      ${timers(s).map(t => `<button class="timer" data-act="timer" data-s="${t.sec}">${icon(I.clock)}Minutnik ${t.label}</button>`).join('')}
      ${used.length ? `<div class="need">${used.map(p => `<div><span>${esc(p.name)}</span><b>${esc(amount(p, f))}</b></div>`).join('')}</div>` : ''}
      ${fixed ? `<p class="warn">Tekst kroku podaje ilości z oryginału. Przeliczone na ${r.servings ? esc(portions(scale[r.id])) : times(f) + ' × przepis'} są na liście składników.</p>` : ''}</div>
    <div class="clocks" data-clocks></div>
    <footer><button class="btn" data-act="prev" ${step ? '' : 'disabled'} aria-label="Poprzedni krok">${icon(I.back)}</button>
      <button class="btn main" data-act="next">${step < n - 1 ? 'Następny krok' + icon(I.next) : 'Gotowe, smacznego' + icon(I.check)}</button></footer></div>`;
  clocks();
}
function move(d) {
  const n = step + d;
  if (n < 0) return; if (n >= cooking.steps.length) return cook.close();
  step = n; drawCook(d); $('.now', cook).focus({ preventScroll: true });
}
cook.addEventListener('close', () => { keepAwake(false); clocks(); });
let touch = null;
cook.addEventListener('touchstart', e => { touch = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
cook.addEventListener('touchend', e => {
  if (!touch) return; const dx = e.changedTouches[0].clientX - touch[0], dy = e.changedTouches[0].clientY - touch[1]; touch = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.8 && !(dx < 0 && step === cooking.steps.length - 1)) move(dx < 0 ? 1 : -1);
});
document.addEventListener('keydown', e => { if (cook.open && !sheet.open && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !(e.key === 'ArrowRight' && step === cooking.steps.length - 1)) move(e.key === 'ArrowRight' ? 1 : -1); });

/* Minutniki: liczone od godziny końca, więc nie gubią czasu, gdy ekran zgaśnie. */
let running = [], audio = null;
function startTimer(sec) {
  audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume();
  running.push({ id: uid(), end: Date.now() + sec * 1000, name: `Krok ${step + 1}`, rung: false }); clocks();
}
function beep() {
  if (!audio) return;
  audio.resume();
  for (let i = 0; i < 6; i++) { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.45; o.frequency.value = i % 2 ? 990 : 784; g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.38); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.4); }
}
function clocks() {
  let slot = $('[data-clocks]', cook);
  if (!cook.open) { slot = $('#clocks') || Object.assign(document.body.appendChild(document.createElement('div')), { id: 'clocks', className: 'clocks out' }); }
  else $('#clocks')?.remove();
  if (!slot) return;
  const html = running.map(t => { const s = Math.max(0, Math.ceil((t.end - Date.now()) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    if (!s && !t.rung) { t.rung = true; beep(); }
    return `<button data-act="untimer" data-id="${t.id}" class="${s ? '' : 'ring'}" aria-label="Wyłącz minutnik">${esc(t.name)} <b class="num">${s ? (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0') : 'Czas minął'}</b>${icon(I.close)}</button>`; }).join('');
  if (slot.innerHTML !== html) slot.innerHTML = html;
}
setInterval(() => running.length && clocks(), 500);

/* ---------- Arkusz, komunikaty ---------- */
function openSheet(title, body) {
  sheet.innerHTML = `<header><h2>${esc(title)}</h2><button class="round" data-act="closesheet" aria-label="Zamknij">${icon(I.close)}</button></header>${body}`;
  if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0;
}
sheet.addEventListener('click', e => { if (e.target === sheet && !busy) sheet.close(); });
sheet.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
let toastT, undo = null;
function toast(msg, onUndo) {
  undo = onUndo || null;
  toastEl.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-act="undo">Cofnij</button>' : ''}`;
  if (toastEl.showPopover) { if (toastEl.matches(':popover-open')) toastEl.hidePopover(); toastEl.showPopover(); } // ponad oknami dialogowymi
  toastEl.classList.add('on'); clearTimeout(toastT);
  toastT = setTimeout(() => { toastEl.classList.remove('on'); toastEl.hidePopover?.(); }, onUndo ? 6000 : 4500);
}

/* ---------- Dodawanie ---------- */
const row = (act, ic, t, d, extra = '') => `<button class="opt" data-act="${act}" ${extra}>${icon(ic)}<span><strong>${t}</strong><small>${d}</small></span></button>`;
function addSheet() {
  openSheet('Dodaj przepis', `<div class="opts">
    ${row('photos', I.camera, 'Zdjęcie lub zrzut ekranu', 'Można wybrać kilka stron jednego przepisu')}
    ${row('link', I.link, 'Link', 'Ze strony z przepisem')}
    ${row('paste', I.text, 'Wklejony tekst', 'Np. z wiadomości lub notatki')}
    ${row('blank', I.pen, 'Wpisz samodzielnie', 'Pusty formularz')}</div>
    ${ai().key ? '' : `<p class="hint">Teraz zdjęcia czyta prosty czytnik w telefonie. Radzi sobie z wyraźnym drukiem. Do pisma ręcznego i trudnych zdjęć <button class="ln" data-act="settings">włącz odczyt przez Claude</button>.</p>`}`);
}
function linkSheet(v = '', err = '') {
  openSheet('Przepis z linku', `<form data-form="link"><label class="f">Adres strony<input name="url" type="url" inputmode="url" value="${esc(v)}" placeholder="https://" autocomplete="off" autocapitalize="off" required></label>
    ${err ? `<p class="err">${esc(err)}</p>` : ''}<button class="btn main">Odczytaj przepis</button></form>
    <p class="hint">Stronę otwiera pośrednik (r.jina.ai lub allorigins.win), który widzi tylko ten adres. Przepisy z Instagrama i TikToka dodaj przez zrzut ekranu.</p>`);
  $('input', sheet).focus();
}
function pasteSheet(v = '', err = '') {
  openSheet('Wklej tekst przepisu', `<form data-form="paste"><label class="f">Tekst<textarea name="text" rows="9" required placeholder="Nazwa&#10;&#10;Składniki&#10;250 g mąki&#10;…&#10;&#10;Przygotowanie&#10;…">${esc(v)}</textarea></label>
    ${err ? `<p class="err">${esc(err)}</p>` : ''}<button class="btn main">Odczytaj przepis</button></form>`);
  $('textarea', sheet).focus();
}
let busy = false, job = 0;
async function read(work, retry) {
  const id = ++job; busy = true;
  const progress = m => { if (id === job && $('#prog')) $('#prog').textContent = m; };
  openSheet('Odczytuję przepis', `<div class="wait"><span class="plate cobalt spin" aria-hidden="true"></span><p id="prog" role="status">Chwileczkę…</p><button class="btn" data-act="abort">Anuluj</button></div>`);
  try {
    const r = await work(progress);
    if (id !== job) return;
    busy = false; sheet.close(); editor({ ...r, id: null }, r);
  } catch (e) {
    if (id !== job) return;
    busy = false;
    const msg = e instanceof ReadError ? e.message : 'Coś poszło nie tak. Spróbuj ponownie.';
    if (!(e instanceof ReadError)) console.error(e);
    retry(msg);
  }
}
let picking = 'scan', scans = [];
function choose(mode) { picking = mode; pick.multiple = mode === 'scan'; pick.value = ''; pick.click(); }
pick.addEventListener('change', async () => {
  const files = [...pick.files]; if (!files.length) return;
  if (picking === 'cover') {
    try { draft.photo = await photo(files[0]); drawCover(); dirty = true; } catch (e) { toast(e.message); }
    return;
  }
  if (files.length > 8) return toast('Wybierz najwyżej 8 zdjęć jednego przepisu.');
  scans = files;
  read(p => fromImages(files, ai(), p).then(r => ({ ...r, scans: files })), msg => openSheet('Nie udało się', `<p class="err">${esc(msg)}</p><button class="btn main" data-act="photos">Wybierz inne zdjęcie</button><button class="btn" data-act="rescan">Spróbuj ponownie</button>`));
});

/* ---------- Formularz ---------- */
let draft = null, dirty = false, scanUrls = [];
const stepField = (s = '') => `<div class="sf"><textarea name="step" rows="2" aria-label="Krok">${esc(s)}</textarea><button type="button" class="round" data-act="delstep" aria-label="Usuń krok">${icon(I.close)}</button></div>`;
function editor(r = {}, fromScan) {
  draft = { ...r }; dirty = !!fromScan;
  scanUrls.forEach(URL.revokeObjectURL); scanUrls = (r.scans || []).map(f => URL.createObjectURL(f));
  full.innerHTML = `<form data-form="recipe" novalidate><header class="fbar"><button type="button" class="ln" data-act="cancel">Anuluj</button><strong>${r.id ? 'Edycja' : 'Nowy przepis'}</strong><button class="ln b">Zapisz</button></header>
    <div class="fbody">${fromScan ? '<p class="note">Sprawdź, czy wszystko się zgadza, i popraw, co trzeba.</p>' : ''}
    ${scanUrls.length ? `<details class="scans"><summary>Pokaż źródło</summary>${scanUrls.map(u => `<img src="${u}" alt="Zdjęcie źródłowe">`).join('')}</details>` : ''}
    <div id="cover"></div>
    <label class="f">Nazwa<input name="title" value="${esc(r.title)}" maxlength="160" autocomplete="off"></label>
    <label class="f">Kategoria<select name="category">${CATEGORIES.map(c => `<option${c === (r.category || 'Dania główne') ? ' selected' : ''}>${c}</option>`).join('')}</select></label>
    <div class="two"><label class="f">Porcje<input name="servings" inputmode="numeric" value="${esc(r.servings)}" autocomplete="off"></label><label class="f">Czas (min)<input name="minutes" inputmode="numeric" value="${esc(r.minutes)}" autocomplete="off"></label></div>
    <label class="f">Składniki<small>Każdy w osobnym wierszu, zaczynając od ilości. Nagłówek części zakończ dwukropkiem.</small><textarea name="ing" rows="6" placeholder="Ciasto:&#10;250 g mąki&#10;1/2 łyżeczki soli">${esc((r.ing || []).join('\n'))}</textarea></label>
    <div class="f">Kroki<div id="sfs">${(r.steps?.length ? r.steps : ['']).map(stepField).join('')}</div><button type="button" class="btn" data-act="addstep">${icon(I.plus)}Dodaj krok</button></div>
    <label class="f">Notatki<textarea name="notes" rows="2">${esc(r.notes)}</textarea></label></div></form>`;
  drawCover(); if (!full.open) full.showModal(); $$('textarea', full).forEach(grow); full.scrollTop = 0;
}
function drawCover() {
  $('#cover').innerHTML = draft.photo ? `<img src="${draft.photo}" alt="Zdjęcie potrawy"><div class="two"><button type="button" class="btn" data-act="cover">Zmień zdjęcie</button><button type="button" class="btn" data-act="nocover">Usuń zdjęcie</button></div>`
    : `<button type="button" class="btn" data-act="cover">${icon(I.camera)}Dodaj zdjęcie potrawy</button>`;
}
const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
full.addEventListener('input', e => { dirty = true; if (e.target.matches('textarea')) grow(e.target); });
full.addEventListener('cancel', e => { e.preventDefault(); cancelEdit(); });
function cancelEdit() {
  if (!dirty) return full.close();
  openSheet('Porzucić zmiany?', `<button class="btn danger" data-act="discard">Porzuć</button><button class="btn" data-act="closesheet">Wróć do edycji</button>`);
}
async function submitRecipe(form) {
  const d = new FormData(form), title = d.get('title').trim();
  if (!title) { toast('Wpisz nazwę przepisu.'); return form.elements.title.focus(); }
  const lines = s => s.split('\n').map(x => x.trim()).filter(Boolean);
  const r = clean({ ...draft, id: draft.id || uid(), title, category: d.get('category'), servings: parseInt(d.get('servings')), minutes: parseInt(d.get('minutes')), ing: lines(d.get('ing')), steps: d.getAll('step'), notes: d.get('notes') });
  if (!r.ing.length && !r.steps.length) return toast('Dodaj składniki albo kroki.');
  try { await save(r); } catch { return toast('Nie udało się zapisać. Sprawdź wolne miejsce w telefonie.'); }
  delete scale[r.id]; delete ticked[r.id]; full.close();
  if (current()?.id === r.id) render(); else location.hash = 'p/' + r.id;
  toast('Zapisano przepis.');
}

/* ---------- PDF i kopia ---------- */
let pdf = null, chosen = null;
function bookSheet() {
  chosen = new Set(recipes.map(r => r.id));
  openSheet('Książka do druku', `<form data-form="book"><label class="f">Tytuł na okładce<input name="title" value="${esc(setting('tytul') || 'Moja książka kucharska')}" maxlength="60" required></label>${formatField()}
    <div class="f">Przepisy<div class="picks">${recipes.map(r => `<label><input type="checkbox" name="r" value="${esc(r.id)}" checked><span>${esc(r.title)}</span></label>`).join('')}</div></div>
    <button class="btn main">Przygotuj PDF</button></form>`);
}
const formatField = () => `<fieldset class="seg"><legend>Format strony</legend>${['a4', 'a5'].map(f => `<label><input type="radio" name="format" value="${f}" ${(setting('format') || 'a4') === f ? 'checked' : ''}><span>${f.toUpperCase()}</span></label>`).join('')}</fieldset>`;
function onePdf(r) {
  openSheet('PDF przepisu', `<form data-form="one"><p class="soft" style="margin-bottom:16px">${factorOf(r) !== 1 ? `Składniki przeliczone: ${esc(scaleText(r)[0])}.` : 'Składniki jak w przepisie.'}</p>${formatField()}<button class="btn main">Przygotuj PDF</button></form>`);
}
async function runPdf(list, opt, name) {
  busy = true; const id = ++job;
  openSheet('Przygotowuję PDF', `<div class="wait"><span class="plate cobalt spin" aria-hidden="true"></span><p id="prog" role="status">Chwileczkę…</p></div>`);
  try {
    const { makePdf } = await import('./pdf.js');
    const blob = await makePdf(list, opt, m => { if ($('#prog')) $('#prog').textContent = m; });
    if (id !== job) return;
    pdf = new File([blob], name.replace(/[\\/:*?"<>|]+/g, ' ').trim() + '.pdf', { type: 'application/pdf' });
    openSheet('PDF gotowy', `<p class="soft" style="margin-bottom:16px">W menu udostępniania wybierz „Drukuj” albo „Zachowaj w Plikach”.</p><button class="btn main" data-act="sharepdf">${icon(I.up)}Drukuj lub udostępnij</button>`);
  } catch (e) { console.error(e); openSheet('Nie udało się', '<p class="err">PDF nie powstał. Przy pierwszym użyciu potrzebny jest internet. Spróbuj ponownie.</p>'); }
  finally { busy = false; }
}
async function share(file) {
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
}
function settingsSheet() {
  const { key, model } = ai();
  openSheet('Ustawienia', `<h3>Odczyt przez Claude</h3><p class="soft">Czyta pismo ręczne, trudne zdjęcia i strony, z którymi prosty czytnik sobie nie radzi. Tłumaczy też przepisy na polski.</p>
    ${key ? `<fieldset class="seg"><legend>Model</legend>${Object.entries(MODELS).map(([m, t]) => `<label><input type="radio" name="model" value="${m}" ${m === model ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>
      <p class="hint">Dokładny kosztuje orientacyjnie 20–40 gr za przepis, oszczędny około grosza.</p><button class="btn" data-act="delkey">Usuń klucz z telefonu</button>`
    : `<form data-form="key"><label class="f">Klucz API<input name="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…" required></label><button class="btn main">Włącz</button></form>
      <p class="hint">Klucz utworzysz na <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener noreferrer">platform.claude.com</a>. To osobne, płatne konto, niezależne od abonamentu Claude. Ustaw tam limit wydatków. Klucz zostaje w tym telefonie. Zdjęcia i teksty trafiają do Anthropic tylko przy odczycie.</p>`}
    <h3>Kopia zapasowa</h3><p class="soft">Przepisy są tylko w tym telefonie. Usunięcie aplikacji je kasuje.</p>
    <div class="two"><button class="btn" data-act="export" ${recipes.length ? '' : 'disabled'}>Zapisz kopię</button><button class="btn" data-act="import">Wczytaj kopię</button></div>`);
}
function importBackup() {
  const i = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  i.onchange = async () => {
    try {
      const d = JSON.parse(await i.files[0].text()); if (d.app !== 'przepisy' || !Array.isArray(d.recipes)) throw 0;
      const l = d.recipes.map(clean); await store('readwrite', s => { l.forEach(r => s.put(r)); }); recipes = await store('readonly', s => s.getAll()); byDate();
      sheet.close(); render(); toast(`Wczytano przepisy: ${l.length}.`);
    } catch { toast('To nie jest prawidłowa kopia przepisów.'); }
  };
  i.click();
}
const SAMPLE = {
  title: 'Naleśniki z twarogiem', category: 'Desery', servings: 4, minutes: 50,
  ing: ['Ciasto:', '250 g mąki pszennej', '2 jajka', '300 ml mleka', '200 ml wody gazowanej', '3 łyżki oleju', '1 szczypta soli', 'Nadzienie:', '500 g twarogu półtłustego', '1/2 szklanki śmietany 18%', '3 łyżki cukru', '1 łyżeczka ekstraktu z wanilii'],
  steps: ['Do miski wsyp mąkę i sól. Dodaj jajka oraz mleko i wymieszaj na gładkie ciasto bez grudek.', 'Wlej wodę gazowaną i olej, wymieszaj i odstaw na 20 minut.', 'Rozgnieć twaróg ze śmietaną, cukrem i wanilią na gładki krem.', 'Dobrze rozgrzej patelnię. Wylewaj cienką warstwę ciasta i smaż około 1 minuty z każdej strony.', 'Posmaruj naleśniki twarogiem i złóż w trójkąty. Przed podaniem możesz je podsmażyć na maśle na złoto.'],
  notes: 'Pierwszy naleśnik zwykle się nie udaje. To normalne.'
};

/* ---------- Zdarzenia ---------- */
const acts = {
  add: addSheet, settings: settingsSheet, closesheet: () => sheet.close(), book: bookSheet, import: importBackup,
  cat: b => { cat = b.dataset.v; home(); }, sample: async () => { const r = clean(SAMPLE); await save(r); location.hash = 'p/' + r.id; },
  photos: () => choose('scan'), cover: () => choose('cover'), nocover: () => { draft.photo = null; dirty = true; drawCover(); },
  rescan: () => read(p => fromImages(scans, ai(), p).then(r => ({ ...r, scans })), msg => openSheet('Nie udało się', `<p class="err">${esc(msg)}</p><button class="btn main" data-act="photos">Wybierz inne zdjęcie</button>`)),
  link: () => linkSheet(), paste: () => pasteSheet(), blank: () => { sheet.close(); editor(); },
  abort: () => { job++; busy = false; sheet.close(); },
  scale: b => { const el = $('#range'); setScale(+el.value + b.dataset.d * el.step); },
  tick: b => { const s = ticked[current().id] ||= new Set(), i = +b.dataset.i; s.has(i) ? s.delete(i) : s.add(i); b.setAttribute('aria-pressed', s.has(i)); },
  cook: b => openCook(+b.dataset.i), endcook: () => cook.close(), next: () => move(1), prev: () => move(-1), goto: b => { const i = +b.dataset.i, d = i - step; step = i; drawCook(d); },
  timer: b => startTimer(+b.dataset.s), untimer: b => { running = running.filter(t => t.id !== b.dataset.id); clocks(); },
  menu: () => openSheet(current().title, `<div class="opts">${row('edit', I.pen, 'Edytuj', 'Składniki, kroki, zdjęcie')}${row('pdf', I.book, 'PDF do druku', 'Z bieżącą liczbą porcji')}${row('delete', I.trash, 'Usuń', 'Można cofnąć zaraz po usunięciu')}</div>`),
  edit: () => { const r = current(); sheet.close(); editor(r); }, pdf: () => onePdf(current()),
  delete: async () => {
    const r = current(); sheet.close(); await store('readwrite', s => s.delete(r.id)); recipes = recipes.filter(x => x !== r);
    location.hash = ''; render(); toast('Usunięto przepis.', async () => { await save(r); render(); });
  },
  undo: () => { const u = undo; toastEl.classList.remove('on'); toastEl.hidePopover?.(); u?.(); },
  cancel: cancelEdit, discard: () => { sheet.close(); full.close(); },
  addstep: () => { $('#sfs').insertAdjacentHTML('beforeend', stepField()); $('#sfs').lastElementChild.firstElementChild.focus(); },
  delstep: b => { b.parentElement.remove(); dirty = true; if (!$('#sfs').children.length) $('#sfs').innerHTML = stepField(); },
  sharepdf: () => share(pdf), delkey: () => { setting('klucz', ''); settingsSheet(); toast('Klucz usunięty z telefonu.'); },
  export: async () => { const d = new Date().toLocaleDateString('sv'); if (await share(new File([JSON.stringify({ app: 'przepisy', recipes })], `przepisy-${d}.json`, { type: 'application/json' }))) sheet.close(); }
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  if (b.dataset.act === 'home') { e.preventDefault(); location.hash = ''; return; }
  acts[b.dataset.act]?.(b);
});
document.addEventListener('input', e => {
  if (e.target.id === 'range') setScale(+e.target.value);
  if (e.target.id === 'q') { query = e.target.value; $('#grid').innerHTML = cards(); }
  if (e.target.name === 'model') setting('model', e.target.value);
  if (e.target.name === 'format') setting('format', e.target.value);
});
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, d = new FormData(f);
  ({
    recipe: () => submitRecipe(f),
    link: () => { const raw = d.get('url'), u = cleanUrl(raw); u ? read(p => fromLink(u, ai(), p), m => linkSheet(u, m)) : linkSheet(raw, 'To nie wygląda na adres strony.'); },
    paste: () => { const t = d.get('text'); read(p => fromText(t, ai(), p), m => pasteSheet(t, m)); },
    key: () => { const k = d.get('key').trim(); if (!/^sk-ant-[\w-]{20,}$/.test(k)) return toast('Klucz powinien zaczynać się od sk-ant-.'); setting('klucz', k); settingsSheet(); toast('Odczyt przez Claude włączony.'); },
    book: () => { const ids = d.getAll('r'), t = d.get('title').trim() || 'Książka kucharska'; if (!ids.length) return toast('Zaznacz choć jeden przepis.'); setting('tytul', t);
      const l = recipes.filter(r => ids.includes(r.id)).sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.title.localeCompare(b.title, 'pl'));
      runPdf(l.map(r => ({ recipe: r, servings: r.servings })), { title: t, format: d.get('format'), book: true }, t); },
    one: () => { const r = current(); runPdf([{ recipe: r, factor: factorOf(r), servings: r.servings && (scale[r.id] ?? r.servings) }], { title: r.title, format: d.get('format') }, r.title); }
  })[f.dataset.form]?.();
});

/* ---------- Start ---------- */
try { recipes = await store('readonly', s => s.getAll()); byDate(); } catch { toast('Pamięć przeglądarki jest zablokowana, więc przepisy się nie zapiszą.'); }
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
