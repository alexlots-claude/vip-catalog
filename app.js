/* Каталог VIP International — мини-приложение бота @vip_doctorbot. Витрина аптеки: товары на полках, ценники, корзина-чек.
   Статичный сайт (GitHub Pages): данные в data.js, заказ уходит в бота ссылкой t.me/<бот>?start=o_<код корзины>.
   Параметры: c=<имя консультанта>, p=<индекс>x<кол-во>,… (программа из бота), bot=<username>, tab=, open=<id>, demo=cart. */
'use strict';
{
const D = window.DATA;
const tg = window.Telegram && window.Telegram.WebApp;
const P = Object.fromEntries(D.products.map((p) => [p.id, p]));
const byIndex = Object.fromEntries(D.products.map((p) => [p.i, p]));
const qs = new URLSearchParams(location.search);
const BOT = (qs.get('bot') || 'vip_doctorbot').replace(/[^\w]/g, '');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');
const money = (n) => `${Math.round(n).toLocaleString('ru-RU')} ₽`;
const icon = (id) => `<svg class="ico"><use href="#i-${id}"/></svg>`;
const plural = (n, a, b, c) => { const m = n % 10, h = n % 100; return m === 1 && h !== 11 ? a : m >= 2 && m <= 4 && (h < 12 || h > 14) ? b : c; };
const cases = (n) => `${n} ${plural(n, 'кейс', 'кейса', 'кейсов')}`;
const haptic = (k = 'light') => { try { const h = tg && tg.HapticFeedback; if (!h) return; k === 'ok' ? h.notificationOccurred('success') : k === 'sel' ? h.selectionChanged() : h.impactOccurred(k); } catch (e) { /* */ } };

/* ───────── состояние ───────── */
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* */ } },
};
let cart = store.get('vip_cart', {});
for (const id of Object.keys(cart)) if (!P[id] || !(cart[id] > 0)) delete cart[id];
const fav = new Set(store.get('vip_fav', []).filter((id) => P[id]));
const seen = new Set(store.get('vip_seen', []));
let tab = 'home', openId = null;
const flt = { section: 'all', concern: null, q: '' };

/* ───────── Telegram ───────── */
if (tg) {
  tg.ready(); tg.expand();
  try { tg.setHeaderColor('#0b5d3b'); tg.setBackgroundColor('#ffffff'); tg.setBottomBarColor && tg.setBottomBarColor('#ffffff'); } catch (e) { /* */ }
  try { tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch (e) { /* */ }
  if (tg.BackButton) tg.BackButton.onClick(() => goBack());
}
const isOn = (id) => $(id).classList.contains('on');
function syncBack() {
  const need = isOn('#vplayer') || isOn('#stories') || isOn('#cart') || !!openId || tab !== 'home';
  if (tg && tg.BackButton) need ? tg.BackButton.show() : tg.BackButton.hide();
}
function goBack() {
  if (isOn('#vplayer')) return closeVideo();
  if (isOn('#stories')) return closeStories();
  if (isOn('#cart')) return closeCart();
  if (openId) return closeProduct();
  if (tab !== 'home') return setTab('home');
}
function openBot(param) {
  const url = `https://t.me/${BOT}?start=${param}`;
  haptic('medium');
  if (tg && tg.openTelegramLink) { tg.openTelegramLink(url); setTimeout(() => { try { tg.close(); } catch (e) { /* */ } }, 400); }
  else location.href = url;
}
function toast(t) {
  const el = $('#toast'); el.textContent = t; el.hidden = false;
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2000);
}

/* ───────── картинки ───────── */
const imgTag = (p, cls = '') => `<img class="${p.kind === 'photo' ? 'ph' : ''} ${cls}" src="${p.img}" alt="" loading="lazy" decoding="async">`;
const shot = (p) => `<div class="shot ${p.kind}">${imgTag(p)}</div>`;
const thumb = (p) => `<span class="th">${imgTag(p)}</span>`;

/* ───────── корзина и пакеты ───────── */
const cartIds = () => Object.keys(cart).filter((id) => cart[id] > 0);
const cartCount = () => cartIds().reduce((s, id) => s + cart[id], 0);
function casesOf() {
  let big = 0, small = 0;
  for (const id of cartIds()) { if (P[id].price >= D.casePrice) big += cart[id]; else small += cart[id]; }
  return big + Math.ceil(small / 2);
}
const retailOf = () => cartIds().reduce((s, id) => s + P[id].price * cart[id], 0);
const perCase = (pk) => pk.price / pk.cases;
/** самый дешёвый набор пакетов, покрывающий n кейсов (пакеты можно сочетать) */
function bestPlan(n) {
  if (n <= 0) return { price: 0, cases: 0, packs: [] };
  const lim = n + 30, cost = new Array(lim + 1).fill(Infinity), pick = new Array(lim + 1).fill(null);
  cost[0] = 0;
  for (let i = 1; i <= lim; i++) for (const pk of D.packs) {
    const prev = Math.max(0, i - pk.cases);
    if (cost[prev] + pk.price < cost[i]) { cost[i] = cost[prev] + pk.price; pick[i] = pk; }
  }
  let best = n;
  for (let i = n; i <= lim; i++) if (cost[i] < cost[best] - 0.5 || (Math.abs(cost[i] - cost[best]) < 0.5 && i > best)) best = i;
  const packs = []; let i = best;
  while (i > 0 && pick[i]) { packs.push(pick[i]); i = Math.max(0, i - pick[i].cases); }
  return { price: cost[best], cases: packs.reduce((s, pk) => s + pk.cases, 0), packs };
}
function planName(packs) {
  const cnt = new Map();
  packs.slice().sort((a, b) => b.cases - a.cases).forEach((pk) => cnt.set(pk.name, (cnt.get(pk.name) || 0) + 1));
  return [...cnt].map(([n, k]) => (k > 1 ? `${n} ×${k}` : n)).join(' + ');
}
function upsell(plan) {
  let best = null;
  for (const pk of D.packs) {
    if (pk.cases <= plan.cases) continue;
    const extra = pk.cases - plan.cases, diff = pk.price - plan.price;
    if (diff > 0 && diff / extra < D.casePrice * 0.9 && (!best || perCase(pk) < perCase(best.pk))) best = { pk, extra, diff };
  }
  return best;
}
function setQty(id, q) {
  q = Math.max(0, Math.min(99, q));
  const before = cart[id] || 0;
  if (q) cart[id] = q; else delete cart[id];
  store.set('vip_cart', cart);
  if (q > before) { haptic('light'); bumpBadges(); } else haptic('sel');
  refreshCounts();
}
function bumpBadges() { $$('#cartBadge, #tabBadge').forEach((b) => { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }); }
function refreshCounts() {
  const n = cartCount();
  $$('#cartBadge, #tabBadge').forEach((b) => { b.hidden = !n; b.textContent = n; });
  $$('[data-qty-for]').forEach((el) => { el.outerHTML = qtyCtl(el.dataset.qtyFor); });
  bindQty(document);
  if (openId) renderProductBar();
  if (isOn('#cart')) renderCart();
}
const qtyCtl = (id) => (cart[id]
  ? `<div class="qty" data-qty-for="${id}"><button data-dec="${id}" aria-label="Меньше">−</button><b>${cart[id]}</b><button data-inc="${id}" aria-label="Больше">+</button></div>`
  : `<button class="add" data-qty-for="${id}" data-inc="${id}" aria-label="В корзину">${icon('plus')}</button>`);
function bindQty(root) {
  $$('[data-inc]', root).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const id = b.dataset.inc; setQty(id, (cart[id] || 0) + 1); if (cart[id] === 1) toast(`«${P[id].name}» в корзине`); }));
  $$('[data-dec]', root).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const id = b.dataset.dec; setQty(id, (cart[id] || 0) - 1); }));
}

/* ───────── товар на полке ───────── */
const priceHTML = (p) => `<div class="price">${money(p.price)}<small>${p.price < D.casePrice ? '2 шт. = 1 кейс' : '1 шт. = 1 кейс'}</small></div>`;
function itemHTML(p, i = 0) {
  const mark = p.section === 'new' ? '<span class="mark new">Новинка</span>' : D.hits.includes(p.id) ? '<span class="mark">Хит</span>' : '';
  return `<div class="item" role="button" tabindex="0" data-open="${p.id}" style="animation-delay:${Math.min(i, 10) * 30}ms">
    ${mark}<button class="fav ${fav.has(p.id) ? 'on' : ''}" data-fav="${p.id}" aria-label="В избранное">${icon('heart')}</button>
    ${shot(p)}
    <div class="tx"><span class="nm">${esc(p.name)}</span><span class="sh">${esc(p.short)}</span><div class="ft">${priceHTML(p)}${qtyCtl(p.id)}</div></div></div>`;
}
function bindItems(root) {
  $$('[data-open]', root).forEach((c) => (c.onclick = () => openProduct(c.dataset.open)));
  $$('[data-fav]', root).forEach((b) => (b.onclick = (e) => {
    e.stopPropagation(); const id = b.dataset.fav;
    fav.has(id) ? fav.delete(id) : fav.add(id); store.set('vip_fav', [...fav]);
    $$(`[data-fav="${id}"]`).forEach((x) => x.classList.toggle('on', fav.has(id)));
    haptic('light'); if (fav.has(id)) toast('В избранном');
  }));
  bindQty(root);
}

/* ───────── главная ───────── */
function renderHome() {
  const h = new Date().getHours();
  const hi = h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
  const u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
  $('#helloTime').textContent = u && u.first_name ? `${hi}, ${u.first_name}` : hi;
  const c = (qs.get('c') || '').trim();
  if (c) { const el = $('#consultant'); el.hidden = false; el.innerHTML = `<span class="av">${esc(c[0].toUpperCase())}</span>Ваш консультант: <b>${esc(c)}</b>`; }
  const waters = ['silver-water', 'magnesium-water', 'gold-water'].map((id) => P[id]).filter(Boolean);
  $('#showShelf').innerHTML = waters.map((p) => `<img src="${p.img}" alt="${esc(p.name)}" data-open="${p.id}">`).join('');
  $('#showTags').innerHTML = waters.map((p) => `<button class="ptag" data-open="${p.id}">${esc(p.name.replace('Коллоидная ', ''))}<b>${money(p.price)}</b></button>`).join('');
  $$('#showShelf [data-open], #showTags [data-open]').forEach((b) => (b.onclick = () => openProduct(b.dataset.open)));
  renderStoriesRow();
  const pr = D.promo, pk = D.packs.find((x) => x.id === pr.pack);
  $('#promo').innerHTML = `<span class="stamp">−${pk ? Math.round((1 - perCase(pk) / D.casePrice) * 100) : 30}%</span><div><b>${esc(pr.title)}</b><span>${esc(pr.text)}</span></div>`;
  $('#promo').onclick = () => { haptic('light'); setTab('partners'); };
  $('#concerns').innerHTML = D.concerns.filter((x) => x.items.length).map((x) => `<button class="concern" data-concern="${x.id}">${thumb(P[x.items[0]])}${esc(x.title)}</button>`).join('');
  $$('#concerns [data-concern]').forEach((b) => (b.onclick = () => { flt.concern = b.dataset.concern; flt.section = 'all'; flt.q = ''; $('#q').value = ''; haptic('sel'); setTab('catalog'); }));
  $('#hits').innerHTML = D.hits.map((id, i) => itemHTML(P[id], i)).join('');
  $('#news').innerHTML = D.products.filter((p) => p.section === 'new').map(itemHTML).join('');
  bindItems($('#hits')); bindItems($('#news'));
  renderProgram();
}
/* программа из бота: ?p=3x2,7x1 */
function renderProgram() {
  const raw = (qs.get('p') || '').trim();
  if (!raw || $('#program')) return;
  const items = raw.split(/[,.]/).map((s) => s.split('x')).map(([i, q]) => [byIndex[parseInt(i, 36)], Math.max(1, parseInt(q, 36) || 1)]).filter(([p]) => p);
  if (!items.length) return;
  const box = document.createElement('div');
  box.id = 'program'; box.className = 'pad';
  const total = items.reduce((s, [p, q]) => s + p.price * q, 0);
  box.innerHTML = `<h2 class="h2">Ваша программа из чата</h2><div class="receipt">${items.map(([p, q]) => `<div class="rc-row">${esc(p.name)} × ${q}<span></span><b>${money(p.price * q)}</b></div>`).join('')}
    <div class="rc-row total">Итого<span></span><b>${money(total)}</b></div></div><button class="btn btn-green wide" id="progAdd">Положить всё в корзину</button>`;
  $('#storiesRow').after(box);
  $('#progAdd').onclick = () => { items.forEach(([p, q]) => (cart[p.id] = Math.max(cart[p.id] || 0, q))); store.set('vip_cart', cart); refreshCounts(); bumpBadges(); haptic('ok'); openCart(); };
}

/* ───────── сторис: мини-презентация (каждый слайд со своей анимацией) ───────── */
const studioOf = (id) => (P[id] && P[id].studio && P[id].studio[0]) || (P[id] && P[id].img) || '';
function renderStoriesRow() {
  const pics = { who: 'silver-water', system: 'nitro-energy', waters: 'magnesium-water', order: 'coffee-ganoderma', packs: 'collagen', delivery: 'gold-power-strips', start: 'hayat-damlasi' };
  const html = D.stories.map((s, i) => { const p = P[pics[s.id] || 'silver-water'];
    return `<button class="st-bub ${seen.has(s.id) ? 'seen' : ''}" data-story="${i}"><span class="ring"><span class="in">${p ? imgTag(p) : ''}</span></span>${esc(s.label)}</button>`; }).join('');
  $('#storiesRow').innerHTML = html;
  if ($('#aboutStories')) $('#aboutStories').innerHTML = html;
  $$('[data-story]').forEach((b) => (b.onclick = () => openStories(+b.dataset.story)));
}
let stI = 0, stTimer = null;
const ST_MS = 7500;
function openStories(i = 0) { stI = i; $('#stories').classList.add('on'); $('#stories').setAttribute('aria-hidden', 'false'); haptic('light'); showStory(); syncBack(); }
function closeStories() { clearTimeout(stTimer); $('#stories').classList.remove('on', 'paused'); $('#stories').setAttribute('aria-hidden', 'true'); store.set('vip_seen', [...seen]); renderStoriesRow(); syncBack(); }
const words = (t) => esc(t).split(' ').map((w, k) => `<span class="w" style="animation-delay:${0.15 + k * 0.045}s">${w}</span>`).join(' ');
function countUp(root) {
  $$('[data-count]', root).forEach((el) => {
    const to = +el.dataset.count, pre = el.dataset.pre || '', suf = el.dataset.suf || '', t0 = performance.now(), dur = 1100;
    const tick = (t) => { const k = Math.min(1, (t - t0) / dur), v = Math.round(to * (1 - (1 - k) ** 3)); el.textContent = pre + v.toLocaleString('ru-RU') + suf; if (k < 1 && isOn('#stories')) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
}
function storyVisual(s) {
  if (s.id === 'who') {
    const row = ['silver-water', 'collagen', 'king', 'nitro-energy', 'magnesium-water', 'coffee-ganoderma', 'gold-water', 'oxi-vip', 'vip-energy', 'gold-power-strips'];
    const strip = row.map((id) => `<img src="${studioOf(id)}" alt="">`).join('');
    return `<div class="sv-marquee"><div class="mq">${strip}${strip}</div></div>
      <div class="sv-stats"><div><b data-count="${D.products.length}">0</b><span>продуктов</span></div><div><b data-count="4">0</b><span>шага системы</span></div><div><b data-count="31" data-pre="−" data-suf="%">0</b><span>выгода в пакете</span></div></div>`;
  }
  if (s.id === 'system') {
    const th = ['silver-water', 'nitro-energy', 'multivitamin', 'collagen'];
    return `<div class="sv-steps">${D.system.map((x, k) => `<div class="st" style="animation-delay:${0.25 + k * 0.35}s"><img src="${studioOf(th[k])}" alt=""><div><b>${x.n} · ${esc(x.title)}</b><small>${esc(x.text)}</small></div></div>`).join('')}<i class="line"></i></div>`;
  }
  if (s.id === 'waters') {
    const w = [['silver-water', 'чистая среда', '#7fa6ff'], ['magnesium-water', 'нервы и сон', '#c08bff'], ['gold-water', 'ясность', '#ffcf6b']];
    return `<div class="sv-waters">${w.map(([id, t, c], k) => `<div class="wc" style="--c:${c};animation-delay:${0.15 + k * 0.18}s"><img src="${studioOf(id)}" alt=""><span>${t}</span></div>`).join('')}</div>`;
  }
  if (s.id === 'order') {
    return `<div class="sv-flow">
      <div class="f" style="animation-delay:.2s">${icon('cart')}<span><b>Корзина</b><small>товары или готовая программа</small></span></div>
      <div class="f" style="animation-delay:.9s"><em>−17%</em><span><b>Выгодный пакет</b><small>корзина считает сама</small></span></div>
      <div class="f" style="animation-delay:1.6s">${icon('arrow')}<span><b>Заказ консультанту</b><small>оплата по QR, доставка</small></span></div></div>`;
  }
  if (s.id === 'packs') {
    return `<div class="sv-big"><b data-count="31" data-pre="до −" data-suf="%">0</b><span>на каждый кейс в пакете ВИП</span></div>
      <div class="sv-bars">${D.packs.map((pk, k) => `<div><span>${esc(pk.name)}</span><i style="--w:${Math.round(perCase(pk) / D.casePrice * 100)}%;animation-delay:${0.4 + k * 0.12}s"></i><em>${money(perCase(pk))}</em></div>`).join('')}</div>`;
  }
  if (s.id === 'delivery') {
    return `<div class="sv-icons"><div style="animation-delay:.2s"><b>QR</b><span>оплата</span></div><div style="animation-delay:.5s"><b>📦</b><span>доставка</span></div><div style="animation-delay:.8s"><b>▶</b><span>видео распаковки</span></div></div>`;
  }
  const grid = ['silver-water', 'collagen', 'gold-water', 'king', 'hayat-damlasi', 'magnesium-water', 'oxi-vip', 'vip-energy', 'coffee-ganoderma'];
  return `<div class="sv-grid">${grid.map((id, k) => `<img src="${studioOf(id)}" alt="" style="animation-delay:${k * 0.06}s">`).join('')}</div>`;
}
function showStory() {
  clearTimeout(stTimer);
  const s = D.stories[stI]; if (!s) return closeStories();
  seen.add(s.id);
  $('#stBars').innerHTML = D.stories.map((_, k) => `<i class="${k < stI ? 'done' : k === stI ? 'run' : ''}" style="--dur:${ST_MS}ms"><b></b></i>`).join('');
  $('#stSlide').className = `st-slide s-${s.id}`;
  $('#stSlide').innerHTML = `<div class="sv">${storyVisual(s)}</div>
    <div class="st-copy"><h2>${words(s.title)}</h2><p>${esc(s.text)}</p>${s.cta ? `<button class="btn btn-brass" id="stCta">Подобрать программу</button>` : ''}</div>`;
  const cta = $('#stCta'); if (cta) cta.onclick = (e) => { e.stopPropagation(); openBot('consult'); };
  countUp($('#stSlide'));
  stTimer = setTimeout(nextStory, ST_MS);
}
function nextStory() { haptic('sel'); if (stI < D.stories.length - 1) { stI++; showStory(); } else closeStories(); }
function prevStory() { haptic('sel'); stI = Math.max(0, stI - 1); showStory(); }
$('#stNext').onclick = nextStory;
$('#stPrev').onclick = prevStory;
$('#stClose').onclick = closeStories;
let pressT = 0;
$('#stories').addEventListener('pointerdown', () => { pressT = Date.now(); clearTimeout(stTimer); $('#stories').classList.add('paused'); });
$('#stories').addEventListener('pointerup', () => { $('#stories').classList.remove('paused'); if (Date.now() - pressT > 350) stTimer = setTimeout(nextStory, 2500); });

/* ───────── каталог ───────── */
function matches(p, q) {
  if (!q) return true;
  const hay = norm([p.name, p.short, p.about, p.benefits, ...(p.aliases || [])].join(' '));
  return norm(q).split(/\s+/).filter(Boolean).every((w) => hay.includes(w.length > 4 ? w.slice(0, w.length - 2) : w));
}
function renderCatalog() {
  const conc = flt.concern && D.concerns.find((x) => x.id === flt.concern);
  $('#catTitle').textContent = conc ? conc.title : 'Каталог';
  const chips = [];
  if (conc) chips.push(`<button class="chip on" data-chip="clear">${esc(conc.title)} ✕</button>`);
  chips.push(`<button class="chip ${!conc && flt.section === 'all' ? 'on' : ''}" data-chip="all">Все<i>${D.products.length}</i></button>`);
  if (fav.size) chips.push(`<button class="chip ${flt.section === 'fav' ? 'on' : ''}" data-chip="fav">Избранное<i>${fav.size}</i></button>`);
  D.sections.forEach((s) => chips.push(`<button class="chip ${!conc && flt.section === s.id ? 'on' : ''}" data-chip="${s.id}">${esc(s.title)}<i>${D.products.filter((p) => p.section === s.id).length}</i></button>`));
  $('#chips').innerHTML = chips.join('');
  $$('#chips [data-chip]').forEach((b) => (b.onclick = () => {
    const v = b.dataset.chip; flt.concern = null; if (v !== 'clear') flt.section = v;
    haptic('sel'); renderCatalog(); window.scrollTo({ top: 0, behavior: 'smooth' });
  }));
  let html = '', count = 0;
  const pass = (p) => matches(p, flt.q);
  if (conc) { const l = conc.items.map((id) => P[id]).filter(pass); count = l.length; html = l.map(itemHTML).join(''); }
  else if (flt.section === 'fav') { const l = D.products.filter((p) => fav.has(p.id) && pass(p)); count = l.length; html = l.map(itemHTML).join(''); }
  else {   // каждая секция — своя полка
    D.sections.filter((s) => flt.section === 'all' || s.id === flt.section).forEach((s) => {
      const l = D.products.filter((p) => p.section === s.id && pass(p));
      if (!l.length) return;
      count += l.length;
      html += `<div class="shelf-label">${esc(s.title)}<small>${l.length}</small></div>` + l.map(itemHTML).join('');
    });
  }
  $('#grid').innerHTML = html;
  $('#empty').hidden = count > 0;
  bindItems($('#grid'));
}
$('#q').addEventListener('input', (e) => { flt.q = e.target.value.trim(); renderCatalog(); });

/* ───────── о нас и партнёрам ───────── */
function renderAbout() {
  $('#system').innerHTML = D.system.map((x) => `<div class="sys"><span class="sys-n">${x.n}</span><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p>
    <div class="sys-items">${x.items.map((id) => `<button data-open="${id}">${thumb(P[id])}${esc(P[id].name.replace(/ \(.*\)$/, ''))}</button>`).join('')}</div></div>`).join('');
  $$('#system [data-open]').forEach((b) => (b.onclick = () => openProduct(b.dataset.open)));
  $('#channel').href = D.channel;
  $('#faq').innerHTML = D.faq.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('');
  $('#faqWork').innerHTML = (D.faqWork || []).map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('');
}
function renderPartners() {
  const max = D.casePrice;
  $('#packs').innerHTML = D.packs.map((pk) => {
    const pc = perCase(pk), save = Math.round((1 - pc / max) * 100);
    return `<div class="rung ${pk.id === D.promo.pack ? 'best' : ''}"><div class="nm">${esc(pk.name)}<small>${cases(pk.cases)}</small></div>
      <div class="track"><i style="width:${Math.round(pc / max * 100)}%"></i></div>
      <div class="pr">${money(pk.price)}<small>${money(pc)} за кейс${save > 0 ? ` · −${save}%` : ''}</small></div></div>`;
  }).join('');
  $('#income').innerHTML = D.income.map((x) => `<details class="inc"><summary>${esc(x.title)}</summary><p>${esc(x.text)}</p></details>`).join('');
  $('#conds').innerHTML = D.conditions.map((t) => `<li>${esc(t)}</li>`).join('');
  $$('details').forEach((d) => d.addEventListener('toggle', () => d.open && haptic('sel')));
}

/* ───────── ролик ───────── */
function openVideo() { const v = $('#vEl'); ['aboutPrev', 'homePrev'].forEach((id) => { const x = document.getElementById(id); if (x) x.pause(); }); $('#vplayer').classList.add('on'); $('#vplayer').setAttribute('aria-hidden', 'false'); haptic('light'); try { v.currentTime = 0; const pr = v.play(); if (pr && pr.catch) pr.catch(() => {}); } catch (e) { /* */ } syncBack(); }
function closeVideo() { const v = $('#vEl'); try { v.pause(); } catch (e) { /* */ } $('#vplayer').classList.remove('on'); $('#vplayer').setAttribute('aria-hidden', 'true'); const hp = document.getElementById('homePrev'); if (hp && tab === 'home') { const pr = hp.play(); if (pr && pr.catch) pr.catch(() => {}); } syncBack(); }
$('#vcard').onclick = openVideo;
$('#aboutVideo').onclick = openVideo;
$('#vClose').onclick = closeVideo;

/* ───────── вкладки ───────── */
function setTab(t) {
  if (t === 'cart') return openCart();
  tab = t;
  $$('.view').forEach((v) => v.classList.toggle('on', v.id === `v-${t}`));
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  if (t === 'catalog') renderCatalog();
  const ap = document.getElementById('aboutPrev');   // превью ролика крутится, только пока вкладка открыта
  if (ap) { if (t === 'about') { const pr = ap.play(); if (pr && pr.catch) pr.catch(() => {}); } else ap.pause(); }
  window.scrollTo({ top: 0 });
  syncBack();
}
$$('[data-tab]').forEach((b) => (b.onclick = () => { haptic('sel'); setTab(b.dataset.tab); }));
$$('[data-go]').forEach((b) => (b.onclick = () => openBot({ consult: 'consult', partner: 'partner_req', ask: 'ask' }[b.dataset.go])));
$('#cartBtn').onclick = () => { haptic('sel'); openCart(); };

/* ───────── карточка товара ───────── */
function openProduct(id) {
  const p = P[id]; if (!p) return;
  openId = id; haptic('light');
  const tabs = [['benefits', 'Польза'], ['usage', 'Как принимать'], ['composition', 'Состав'], ['about', 'Подробнее'], ['warnings', 'Важно']].filter(([k]) => p[k]);
  const rel = [...new Set(D.concerns.filter((c) => c.items.includes(id)).flatMap((c) => c.items))].filter((x) => x !== id).slice(0, 8);
  const imgs = [p.img, ...(p.more || []), ...(p.studio || []).filter((x) => x !== p.img)];
  $('#sheetIn').innerHTML = `<button class="sheet-close" id="pClose" aria-label="Закрыть">${icon('x')}</button>
    <div class="p-hero">${shot(p)}</div>
    ${imgs.length > 1 ? `<div class="p-thumbs">${imgs.map((src) => `<button data-img="${src}"><img src="${src}" alt=""></button>`).join('')}</div>` : ''}
    <div class="p-body">
      <h1>${esc(p.name)}</h1>
      <div class="p-price"><b>${money(p.price)}</b><span>${p.price < D.casePrice ? '2 продукта = 1 кейс 3 990 ₽' : '1 продукт = 1 кейс'}</span></div>
      <p class="p-short">${esc(p.short)}</p>
      ${p.facts.length ? `<div class="facts">${p.facts.map((f) => `<div><small>${esc(f.k)}</small>${esc(f.v)}</div>`).join('')}</div>` : ''}
      ${tabs.length ? `<div class="ptabs">${tabs.map(([k, t], i) => `<button data-pt="${k}" class="${i ? '' : 'on'}">${t}</button>`).join('')}</div><div class="ptext" id="ptext">${esc(p[tabs[0][0]])}</div>` : ''}
      ${rel.length ? `<div class="related"><h2 class="h2">Часто берут вместе</h2><div class="rail" id="relRail">${rel.map((x, i) => itemHTML(P[x], i)).join('')}</div></div>` : ''}
      <p class="note-s">БАД. Не является лекарственным средством. Перед применением проконсультируйтесь со специалистом.</p>
    </div>`;
  $('#pClose').onclick = closeProduct;
  $$('[data-pt]').forEach((b) => (b.onclick = () => { $$('[data-pt]').forEach((x) => x.classList.toggle('on', x === b)); $('#ptext').textContent = p[b.dataset.pt]; haptic('sel'); }));
  $$('[data-img]').forEach((b) => (b.onclick = () => { $('.p-hero img').src = b.dataset.img; haptic('sel'); }));
  if ($('#relRail')) bindItems($('#relRail'));
  renderProductBar();
  $('#sheetIn').scrollTop = 0;
  $('#sheet').classList.add('on'); $('#sheet').setAttribute('aria-hidden', 'false');
  syncBack();
}
function renderProductBar() {
  const p = P[openId]; if (!p) return;
  const q = cart[p.id] || 0;
  $('#sheetBar').innerHTML = q
    ? `<div class="bar-qty"><button id="bDec">−</button><b>${q}</b><button id="bInc">+</button></div><button class="btn btn-green" id="bGo">Перейти в корзину<small>${cartCount()} шт. · ${money(retailOf())}</small></button>`
    : `<button class="icon-btn" id="bAsk" aria-label="Спросить">${icon('chat')}</button><button class="btn btn-green" id="bAdd">В корзину<small>${money(p.price)}</small></button>`;
  const on = (sel, fn) => { const el = $(sel); if (el) el.onclick = fn; };
  on('#bAdd', () => { setQty(p.id, 1); toast('Добавлено в корзину'); });
  on('#bInc', () => setQty(p.id, q + 1));
  on('#bDec', () => setQty(p.id, q - 1));
  on('#bGo', () => { closeProduct(); openCart(); });
  on('#bAsk', () => openBot('ask'));
}
function closeProduct() { openId = null; $('#sheet').classList.remove('on'); $('#sheet').setAttribute('aria-hidden', 'true'); syncBack(); }

/* ───────── корзина: аптечный чек ───────── */
function openCart() { renderCart(); $('#cart').classList.add('on'); $('#cart').setAttribute('aria-hidden', 'false'); haptic('light'); syncBack(); }
function closeCart() { $('#cart').classList.remove('on'); $('#cart').setAttribute('aria-hidden', 'true'); syncBack(); }
function renderCart() {
  const ids = cartIds();
  if (!ids.length) {
    $('#cartIn').innerHTML = `<button class="sheet-close" id="cClose" aria-label="Закрыть">${icon('x')}</button><div class="c-empty">${icon('cart')}<b>Корзина пуста</b>Добавьте товары из каталога или подберите программу в чате.</div>`;
    $('#cartBar').innerHTML = `<button class="btn btn-line" id="cCat" style="flex:1">Каталог</button><button class="btn btn-green" id="cCons" style="flex:1">Подобрать программу</button>`;
    $('#cClose').onclick = closeCart;
    $('#cCat').onclick = () => { closeCart(); setTab('catalog'); };
    $('#cCons').onclick = () => openBot('consult');
    return;
  }
  const n = casesOf(), retail = retailOf(), plan = bestPlan(n), up = upsell(plan);
  const deal = plan.price < retail - 1, total = deal ? plan.price : retail, extra = plan.cases - n;
  $('#cartIn').innerHTML = `<button class="sheet-close" id="cClose" aria-label="Закрыть">${icon('x')}</button>
    <div class="c-head"><h1>Корзина</h1><p>${cartCount()} шт. · ${cases(n)}</p></div>
    <div class="c-list">${ids.map((id) => { const p = P[id]; return `<div class="c-item">${thumb(p)}<div><b>${esc(p.name)}</b><span>${money(p.price)} × ${cart[id]}</span></div>${qtyCtl(id)}</div>`; }).join('')}</div>
    <div class="receipt">
      <div class="rc-row">Поштучно<span></span>${deal ? `<s>${money(retail)}</s>` : `<b>${money(retail)}</b>`}</div>
      ${deal ? `<div class="rc-row">Пакетом<span></span><b>${money(plan.price)}</b></div>
        <div class="rc-plan"><b>${esc(planName(plan.packs))}</b> · ${cases(plan.cases)} по ${money(plan.price / plan.cases)}${extra > 0 ? ` · ${cases(extra)} сверху: добавьте товары или возьмите в запас` : ''}</div>
        <div class="rc-row save">Выгода<span></span><b>${money(retail - plan.price)}</b></div>` : ''}
      <div class="rc-row total">К оплате<span></span><b>${money(total)}</b></div>
    </div>
    ${up ? `<div class="hint">Ещё <b>+${money(up.diff)}</b> — и пакет «${esc(up.pk.name)}»: ${cases(up.pk.cases)} по ${money(perCase(up.pk))}, на ${cases(up.extra)} больше.</div>` : ''}
    <p class="note">Пакет от «Партнёра» и выше оформляется как регистрация партнёром, без обязательных ежемесячных заказов. Оплату и доставку согласует ваш консультант.</p>`;
  $('#cartBar').innerHTML = `<button class="btn btn-green" id="cOrder">Оформить заказ<small>${money(total)}${deal ? ` · ${esc(planName(plan.packs))}` : ''}</small></button>`;
  $('#cClose').onclick = closeCart;
  $('#cOrder').onclick = order;
  bindQty($('#cartIn'));
}
/** код корзины для /start: o_ + пары (индекс, кол-во) в base36; индекс ≥ 36 — «-» и два знака */
function cartCode() {
  return 'o_' + cartIds().map((id) => {
    const i = P[id].i, q = Math.min(35, cart[id]).toString(36);
    return i < 36 ? i.toString(36) + q : '-' + i.toString(36).padStart(2, '0') + q;
  }).join('').slice(0, 60);
}
function order() { haptic('ok'); toast('Передаю заказ консультанту'); openBot(cartCode()); }

/* ───────── старт ───────── */
renderHome();
renderAbout();
renderPartners();
refreshCounts();
syncBack();
if (qs.get('tab')) setTab(qs.get('tab'));
if (qs.get('open')) openProduct(qs.get('open'));
if (qs.get('story')) openStories(+qs.get('story'));
if (qs.get('demo') === 'cart') { cart = { 'silver-water': 4, 'magnesium-water': 4, 'gold-water': 2, collagen: 3, 'gold-power-strips': 2, 'vip-omega3': 4, king: 1 }; refreshCounts(); openCart(); }
}
