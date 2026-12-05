/* Каталог VIP International — мини-приложение бота @vip_doctorbot.
   Статичный сайт (GitHub Pages): данные в data.js, заказ уходит в бота ссылкой t.me/<бот>?start=o_<код корзины>.
   Параметры ссылки: c=<имя консультанта>, p=<индекс>x<кол-во>,… (программа из бота), bot=<username бота>. */
'use strict';
const D = window.DATA;
const tg = window.Telegram && window.Telegram.WebApp;
const P = Object.fromEntries(D.products.map((p) => [p.id, p]));
const byIndex = Object.fromEntries(D.products.map((p) => [p.i, p]));
const qs = new URLSearchParams(location.search);
const BOT = (qs.get('bot') || 'vip_doctorbot').replace(/[^\w]/g, '');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');
const money = (n) => `${Math.round(n).toLocaleString('ru-RU')} ₽`;
const haptic = (k = 'light') => { try { tg && tg.HapticFeedback && (k === 'ok' ? tg.HapticFeedback.notificationOccurred('success') : k === 'sel' ? tg.HapticFeedback.selectionChanged() : tg.HapticFeedback.impactOccurred(k)); } catch (e) { /* */ } };

/* ───────── состояние ───────── */
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* */ } },
};
let cart = store.get('vip_cart', {});
for (const id of Object.keys(cart)) if (!P[id] || !(cart[id] > 0)) delete cart[id];
let fav = new Set(store.get('vip_fav', []).filter((id) => P[id]));
let tab = 'home';
const flt = { section: 'all', concern: null, q: '' };
let openId = null;

/* ───────── Telegram ───────── */
if (tg) {
  tg.ready(); tg.expand();
  try { tg.setHeaderColor('#0c0a07'); tg.setBackgroundColor('#0c0a07'); tg.setBottomBarColor && tg.setBottomBarColor('#0c0a07'); } catch (e) { /* */ }
  try { tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch (e) { /* */ }
  tg.BackButton && tg.BackButton.onClick(goBack);
}
function syncBack() {
  const need = !!openId || $('#cart').classList.contains('on') || tab !== 'home';
  if (tg && tg.BackButton) need ? tg.BackButton.show() : tg.BackButton.hide();
}
function goBack() {
  if ($('#cart').classList.contains('on')) return closeCart();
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
  clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2200);
}

/* ───────── цвета студии ───────── */
function mix(hex, to, k) {
  const a = hex.match(/\w\w/g).map((x) => parseInt(x, 16)), b = to.match(/\w\w/g).map((x) => parseInt(x, 16));
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, '0')).join('');
}
const tints = (p) => `--t1:${mix(p.tint, '#ffffff', 0.18)};--t2:${mix(p.tint, '#000000', 0.42)}`;
const studio = (p, cls = '') => `<div class="studio ${p.kind} ${cls}" style="${tints(p)}"><img src="${p.img}" alt="" loading="lazy" decoding="async"></div>`;

/* ───────── корзина и пакеты ───────── */
const cartIds = () => Object.keys(cart).filter((id) => cart[id] > 0);
const cartCount = () => cartIds().reduce((s, id) => s + cart[id], 0);
function casesOf(c = cart) {
  let big = 0, small = 0;
  for (const id of Object.keys(c)) { const p = P[id]; if (!p) continue; if (p.price >= D.casePrice) big += c[id]; else small += c[id]; }
  return big + Math.ceil(small / 2);
}
const retailOf = (c = cart) => Object.keys(c).reduce((s, id) => s + (P[id] ? P[id].price * c[id] : 0), 0);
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
  const cases = packs.reduce((s, pk) => s + pk.cases, 0);
  return { price: cost[best], cases, packs };
}
function planName(packs) {
  const cnt = {};
  packs.forEach((pk) => (cnt[pk.name] = (cnt[pk.name] || 0) + 1));
  return Object.entries(cnt).sort((a, b) => D.packs.find((x) => x.name === b[0]).cases - D.packs.find((x) => x.name === a[0]).cases)
    .map(([n, k]) => (k > 1 ? `${n} ×${k}` : n)).join(' + ');
}
/** подсказка «добери»: один пакет побольше за небольшую доплату и дешевле за кейс */
function upsell(n, plan) {
  let best = null;
  for (const pk of D.packs) {
    if (pk.cases <= plan.cases) continue;
    const extra = pk.cases - plan.cases, diff = pk.price - plan.price;
    if (diff <= 0) continue;
    if (diff / extra < D.casePrice * 0.9 && (!best || perCase(pk) < perCase(best.pk))) best = { pk, extra, diff };
  }
  return best;
}
function setQty(id, q) {
  q = Math.max(0, Math.min(99, q));
  const before = cart[id] || 0;
  if (q) cart[id] = q; else delete cart[id];
  store.set('vip_cart', cart);
  if (q > before) { haptic('light'); bumpBadges(); }
  else haptic('sel');
  refreshCounts();
}
function bumpBadges() { $$('#cartBadge, #tabBadge').forEach((b) => { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }); }
function refreshCounts() {
  const n = cartCount();
  $$('#cartBadge, #tabBadge').forEach((b) => { b.hidden = !n; b.textContent = n; });
  $$('[data-qty-for]').forEach((el) => (el.outerHTML = qtyCtl(el.dataset.qtyFor)));
  bindQty(document);
  if (openId) renderProductBar();
  if ($('#cart').classList.contains('on')) renderCart();
}
const qtyCtl = (id) => (cart[id]
  ? `<div class="qty" data-qty-for="${id}"><button data-dec="${id}" aria-label="Меньше">−</button><b>${cart[id]}</b><button data-inc="${id}" aria-label="Больше">+</button></div>`
  : `<button class="add" data-qty-for="${id}" data-inc="${id}" aria-label="В корзину">+</button>`);
function bindQty(root) {
  $$('[data-inc]', root).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const id = b.dataset.inc; setQty(id, (cart[id] || 0) + 1); if ((cart[id] || 0) === 1) toast(`«${P[id].name}» в корзине`); }));
  $$('[data-dec]', root).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const id = b.dataset.dec; setQty(id, (cart[id] || 0) - 1); }));
}

/* ───────── карточки ───────── */
function priceHTML(p) {
  return p.price < D.casePrice ? `<div class="price">${money(p.price)}<small>2 шт. в кейсе</small></div>` : `<div class="price">${money(p.price)}<small>1 кейс</small></div>`;
}
function cardHTML(p, i = 0) {
  const badge = p.section === 'new' ? 'Новинка' : D.hits.includes(p.id) ? 'Хит' : '';
  return `<div class="card" role="button" tabindex="0" data-open="${p.id}" style="animation-delay:${Math.min(i, 12) * 35}ms">
    ${badge ? `<span class="badge">${badge}</span>` : ''}
    <button class="fav" data-fav="${p.id}" aria-label="В избранное">${fav.has(p.id) ? '❤️' : '🤍'}</button>
    ${studio(p)}
    <div class="tx"><span class="nm">${esc(p.name)}</span><span class="sh">${esc(p.short)}</span>
      <div class="ft">${priceHTML(p)}${qtyCtl(p.id)}</div></div></div>`;
}
function bindCards(root) {
  $$('[data-open]', root).forEach((c) => (c.onclick = () => openProduct(c.dataset.open)));
  $$('[data-fav]', root).forEach((b) => (b.onclick = (e) => {
    e.stopPropagation(); const id = b.dataset.fav;
    fav.has(id) ? fav.delete(id) : fav.add(id); store.set('vip_fav', [...fav]);
    b.textContent = fav.has(id) ? '❤️' : '🤍'; haptic('light');
    if (fav.has(id)) toast('Добавлено в избранное');
  }));
  bindQty(root);
}

/* ───────── главная ───────── */
function renderHome() {
  const h = new Date().getHours();
  const hi = h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
  const u = tg && tg.initDataUnsafe && tg.initDataUnsafe.user;
  $('#helloTime').textContent = u && u.first_name ? `${hi}, ${u.first_name}` : hi;
  $('#v-home .lead').textContent = `${D.products.length} продуктов VIP International: подберём под вашу задачу, посчитаем выгодный пакет и передадим заказ консультанту.`;
  const c = (qs.get('c') || '').trim();
  if (c) {
    const el = $('#consultant'); el.hidden = false;
    el.innerHTML = `<div class="av">${esc(c[0].toUpperCase())}</div><div><small>Ваш консультант</small><b>${esc(c)}</b></div>`;
  }
  const pr = D.promo, pk = D.packs.find((x) => x.id === pr.pack);
  $('#promo').innerHTML = `<span class="tag">🔥 Акция</span><b>${esc(pr.title)}</b><span>${esc(pr.text)}</span><div class="big">${pk ? pk.cases : '%'}</div>`;
  $('#promo').onclick = () => { setTab('partners'); haptic('light'); };
  $('#concerns').innerHTML = D.concerns.filter((x) => x.items.length).map((x) => `<button class="concern" data-concern="${x.id}"><span class="ic">${x.icon}</span>${esc(x.title)}</button>`).join('');
  $$('#concerns [data-concern]').forEach((b) => (b.onclick = () => { flt.concern = b.dataset.concern; flt.section = 'all'; flt.q = ''; $('#q').value = ''; setTab('catalog'); haptic('sel'); }));
  $('#hits').innerHTML = D.hits.map((id, i) => cardHTML(P[id], i)).join('');
  $('#news').innerHTML = D.products.filter((p) => p.section === 'new').map(cardHTML).join('');
  bindCards($('#v-home'));
  renderProgram();
}
/* программа из бота: ?p=3x2,7x1 */
function renderProgram() {
  const raw = (qs.get('p') || '').trim();
  if (!raw || $('#program')) return;
  const items = raw.split(/[,.]/).map((s) => s.split('x')).map(([i, q]) => [byIndex[parseInt(i, 36)], Math.max(1, parseInt(q, 36) || 1)]).filter(([p]) => p);
  if (!items.length) return;
  const box = document.createElement('div');
  box.id = 'program'; box.className = 'deal'; box.style.margin = '14px 0 0';
  const total = items.reduce((s, [p, q]) => s + p.price * q, 0);
  box.innerHTML = `<div class="t">Ваша программа из чата</div><div class="n">${items.length} продуктов · ${money(total)}</div>
    <div class="d">${items.map(([p, q]) => `${esc(p.name)} × ${q}`).join(' · ')}</div>
    <button class="btn-gold wide" id="progAdd">Положить всё в корзину</button>`;
  $('.hero-cta').after(box);
  $('#progAdd').onclick = () => { items.forEach(([p, q]) => (cart[p.id] = Math.max(cart[p.id] || 0, q))); store.set('vip_cart', cart); refreshCounts(); bumpBadges(); haptic('ok'); openCart(); };
}

/* ───────── каталог ───────── */
function matches(p, q) {
  if (!q) return true;
  const hay = norm([p.name, p.short, p.about, p.benefits, ...(p.aliases || [])].join(' '));
  return norm(q).split(/\s+/).filter(Boolean).every((w) => hay.includes(w.length > 4 ? w.slice(0, w.length - 2) : w));
}
function renderCatalog() {
  const conc = flt.concern && D.concerns.find((x) => x.id === flt.concern);
  $('#catTitle').innerHTML = conc ? `${conc.icon} ${esc(conc.title)}` : 'Каталог';
  let list = D.products;
  if (conc) list = conc.items.map((id) => P[id]);
  else if (flt.section === 'fav') list = list.filter((p) => fav.has(p.id));
  else if (flt.section !== 'all') list = list.filter((p) => p.section === flt.section);
  list = list.filter((p) => matches(p, flt.q));
  const chips = [];
  if (conc) chips.push(`<button class="chip on" data-chip="clear">${conc.icon} ${esc(conc.title)} ✕</button>`);
  chips.push(`<button class="chip ${!conc && flt.section === 'all' ? 'on' : ''}" data-chip="all">Все<i>${D.products.length}</i></button>`);
  if (fav.size) chips.push(`<button class="chip ${flt.section === 'fav' ? 'on' : ''}" data-chip="fav">❤️ Избранное<i>${fav.size}</i></button>`);
  D.sections.forEach((s) => chips.push(`<button class="chip ${!conc && flt.section === s.id ? 'on' : ''}" data-chip="${s.id}">${s.emoji} ${esc(s.title)}<i>${D.products.filter((p) => p.section === s.id).length}</i></button>`));
  $('#chips').innerHTML = chips.join('');
  $$('#chips [data-chip]').forEach((b) => (b.onclick = () => {
    const v = b.dataset.chip;
    if (v === 'clear') flt.concern = null; else { flt.concern = null; flt.section = v; }
    haptic('sel'); renderCatalog(); window.scrollTo({ top: 0, behavior: 'smooth' });
  }));
  $('#grid').innerHTML = list.map(cardHTML).join('');
  $('#empty').hidden = list.length > 0;
  bindCards($('#grid'));
}
$('#q').addEventListener('input', (e) => { flt.q = e.target.value.trim(); renderCatalog(); });

/* ───────── партнёрам ───────── */
function renderPartners() {
  const max = D.casePrice;
  $('#packs').innerHTML = D.packs.map((pk) => {
    const pc = perCase(pk), save = Math.round((1 - pc / max) * 100);
    return `<div class="pack ${pk.id === D.promo.pack ? 'best' : ''}">${save > 0 ? `<span class="save">−${save}%</span>` : ''}
      <div class="pn">${esc(pk.name)}</div><div class="pp">${money(pk.price)}</div>
      <div class="pc">${pk.cases} ${pk.cases === 1 ? 'кейс' : pk.cases < 5 ? 'кейса' : 'кейсов'}</div><div class="pu">${money(pc)} за кейс</div>
      <div class="bar2"><i style="width:${Math.max(6, (1 - pc / max) * 100 / 0.32 * 0.95)}%"></i></div></div>`;
  }).join('');
  $('#income').innerHTML = D.income.map((x) => `<details class="inc"><summary><span class="ic">${x.icon}</span>${esc(x.title)}</summary><p>${esc(x.text)}</p></details>`).join('');
  $('#conds').innerHTML = D.conditions.map((t) => `<li>${esc(t)}</li>`).join('');
  $$('.inc').forEach((d) => d.addEventListener('toggle', () => d.open && haptic('sel')));
}

/* ───────── вкладки ───────── */
function setTab(t) {
  if (t === 'cart') return openCart();
  tab = t;
  $$('.view').forEach((v) => v.classList.toggle('on', v.id === `v-${t}`));
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  if (t === 'catalog') renderCatalog();
  window.scrollTo({ top: 0 });
  syncBack();
}
$$('[data-tab]').forEach((b) => (b.onclick = () => { haptic('sel'); setTab(b.dataset.tab); }));
$$('[data-go]').forEach((b) => (b.onclick = () => openBot({ consult: 'consult', partner: 'partner_req', ask: 'ask' }[b.dataset.go])));
$('#cartBtn').onclick = () => { haptic('sel'); openCart(); };
addEventListener('scroll', () => $('#bar').classList.toggle('scrolled', scrollY > 8), { passive: true });

/* ───────── карточка товара ───────── */
function openProduct(id) {
  const p = P[id]; if (!p) return;
  openId = id; haptic('light');
  const tabs = [['benefits', 'Польза'], ['about', 'Описание'], ['usage', 'Как принимать'], ['composition', 'Состав'], ['warnings', 'Важно']].filter(([k]) => p[k]);
  const rel = [...new Set(D.concerns.filter((c) => c.items.includes(id)).flatMap((c) => c.items))].filter((x) => x !== id).slice(0, 8);
  const imgs = [p.img, ...(p.more || [])];
  $('#sheetIn').innerHTML = `<button class="sheet-close" id="pClose" aria-label="Закрыть">✕</button>
    <div class="p-hero">${studio(p)}</div>
    ${imgs.length > 1 ? `<div class="p-thumbs">${imgs.map((src, k) => `<button data-img="${src}" style="${tints(p)}"><img src="${src}" alt=""></button>`).join('')}</div>` : ''}
    <div class="p-body">
      <h1>${esc(p.name)}</h1>
      <div class="p-price"><b>${money(p.price)}</b><span>${p.price < D.casePrice ? '2 продукта = 1 кейс 3 990 ₽' : '1 продукт = 1 кейс'}</span></div>
      <p class="p-short">${esc(p.short)}</p>
      ${p.facts.length ? `<div class="facts">${p.facts.map((f) => `<div><small>${esc(f.k)}</small>${esc(f.v)}</div>`).join('')}</div>` : ''}
      ${tabs.length ? `<div class="ptabs">${tabs.map(([k, t], i) => `<button data-pt="${k}" class="${i ? '' : 'on'}">${t}</button>`).join('')}</div><div class="ptext" id="ptext">${esc(p[tabs[0][0]])}</div>` : ''}
      ${rel.length ? `<div class="related"><h2 class="h2">Часто берут вместе</h2><div class="rail">${rel.map((x, i) => cardHTML(P[x], i)).join('')}</div></div>` : ''}
      <p class="disclaimer">БАД. Не является лекарственным средством. Перед применением проконсультируйтесь со специалистом.</p>
    </div>`;
  $('#pClose').onclick = closeProduct;
  $$('[data-pt]').forEach((b) => (b.onclick = () => { $$('[data-pt]').forEach((x) => x.classList.toggle('on', x === b)); const t = $('#ptext'); t.textContent = p[b.dataset.pt]; t.style.animation = 'none'; void t.offsetWidth; t.style.animation = ''; haptic('sel'); }));
  $$('[data-img]').forEach((b) => (b.onclick = () => { $('.p-hero img').src = b.dataset.img; haptic('sel'); }));
  bindCards($('.related') || document.createElement('div'));
  renderProductBar();
  $('#sheetIn').scrollTop = 0;
  $('#sheet').classList.add('on'); $('#sheet').setAttribute('aria-hidden', 'false');
  syncBack();
}
function renderProductBar() {
  const p = P[openId]; if (!p) return;
  const q = cart[p.id] || 0;
  $('#sheetBar').innerHTML = q
    ? `<div class="bar-qty"><button id="bDec">−</button><b>${q}</b><button id="bInc">+</button></div><button class="btn-gold" id="bGo">В корзину<small>${cartCount()} шт. · ${money(retailOf())}</small></button>`
    : `<button class="btn-ghost" id="bAsk" style="padding:0 18px">💬</button><button class="btn-gold" id="bAdd">Добавить · ${money(p.price)}</button>`;
  const on = (sel, fn) => { const el = $(sel); if (el) el.onclick = fn; };
  on('#bAdd', () => { setQty(p.id, 1); toast('Добавлено в корзину'); });
  on('#bInc', () => setQty(p.id, q + 1));
  on('#bDec', () => setQty(p.id, q - 1));
  on('#bGo', () => { closeProduct(); openCart(); });
  on('#bAsk', () => openBot('ask'));
}
function closeProduct() { openId = null; $('#sheet').classList.remove('on'); $('#sheet').setAttribute('aria-hidden', 'true'); syncBack(); }

/* ───────── корзина ───────── */
function openCart() { renderCart(); $('#cart').classList.add('on'); $('#cart').setAttribute('aria-hidden', 'false'); haptic('light'); syncBack(); }
function closeCart() { $('#cart').classList.remove('on'); $('#cart').setAttribute('aria-hidden', 'true'); syncBack(); }
function renderCart() {
  const ids = cartIds();
  if (!ids.length) {
    $('#cartIn').innerHTML = `<button class="sheet-close" id="cClose">✕</button><div class="c-empty"><div>🛒</div><b>Корзина пуста</b>Добавьте товары из каталога или подберите программу в чате.</div>`;
    $('#cartBar').innerHTML = `<button class="btn-ghost" id="cCat" style="flex:1">Открыть каталог</button><button class="btn-gold" id="cCons" style="flex:1">🩺 Подобрать</button>`;
    $('#cClose').onclick = closeCart;
    $('#cCat').onclick = () => { closeCart(); setTab('catalog'); };
    $('#cCons').onclick = () => openBot('consult');
    return;
  }
  const n = casesOf(), retail = retailOf(), plan = bestPlan(n), up = upsell(n, plan);
  const deal = plan.price < retail - 1;
  const total = deal ? plan.price : retail;
  $('#cartIn').innerHTML = `<button class="sheet-close" id="cClose">✕</button>
    <div class="c-head"><h1>Корзина</h1><p>${cartCount()} шт. · ${n} ${n === 1 ? 'кейс' : n < 5 ? 'кейса' : 'кейсов'}</p></div>
    <div class="c-list">${ids.map((id) => { const p = P[id]; return `<div class="c-item">${studio(p)}<div><b>${esc(p.name)}</b><span>${money(p.price)} × ${cart[id]}</span></div>${qtyCtl(id)}</div>`; }).join('')}</div>
    ${deal ? `<div class="deal"><div class="t">Выгоднее пакетом</div><div class="n">${esc(planName(plan.packs))}</div>
      <div class="d">${plan.cases} ${plan.cases < 5 ? 'кейса' : 'кейсов'} по ${money(plan.price / plan.cases)} вместо ${money(D.casePrice)}${plan.cases > n ? `. Ещё ${plan.cases - n} ${plan.cases - n === 1 ? 'кейс' : plan.cases - n < 5 ? 'кейса' : 'кейсов'} входят в пакет — добавьте товары или возьмите в запас` : ''}.</div>
      <div class="nums"><div><small>Поштучно</small><s>${money(retail)}</s></div><div><small>Пакетом</small><b>${money(plan.price)}</b></div><div><small>Выгода</small><b class="gold">${money(retail - plan.price)}</b></div></div></div>` : ''}
    ${up ? `<div class="hint">💡 Ещё <b>+${money(up.diff)}</b> — и пакет <b>${esc(up.pk.name)}</b>: ${up.pk.cases} кейсов по ${money(perCase(up.pk))}. Это на ${up.extra} ${up.extra === 1 ? 'кейс' : up.extra < 5 ? 'кейса' : 'кейсов'} больше.</div>` : ''}
    <p class="note">Пакет от «Партнёра» и выше оформляется как регистрация партнёром — без обязательных ежемесячных заказов. Оплату и доставку согласует ваш консультант.</p>`;
  $('#cartBar').innerHTML = `<button class="btn-gold" id="cOrder">Оформить заказ<small>${money(total)}${deal ? ` · ${esc(planName(plan.packs))}` : ''}</small></button>`;
  $('#cClose').onclick = closeCart;
  $('#cOrder').onclick = () => order();
  bindQty($('#cartIn'));
}
/** код корзины для /start: o_ + пары (индекс, кол-во) в base36; индекс ≥ 36 — с префиксом «-» и двумя знаками */
function cartCode() {
  return 'o_' + cartIds().map((id) => {
    const i = P[id].i, q = Math.min(35, cart[id]).toString(36);
    return i < 36 ? i.toString(36) + q : '-' + i.toString(36).padStart(2, '0') + q;
  }).join('').slice(0, 60);
}
function order() {
  haptic('ok');
  toast('Передаю заказ консультанту…');
  openBot(cartCode());
}

/* ───────── старт ───────── */
renderHome();
renderPartners();
refreshCounts();
syncBack();
if (qs.get('tab')) setTab(qs.get('tab'));
if (qs.get('open')) openProduct(qs.get('open'));
if (qs.get('demo') === 'cart') { cart = { 'silver-water': 4, 'magnesium-water': 4, 'gold-water': 2, collagen: 3, 'gold-power-strips': 2, 'vip-omega3': 4, king: 1 }; refreshCounts(); openCart(); }
