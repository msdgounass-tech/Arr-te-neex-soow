// Boutique Arrêt nekh soow — application monopage (routage par ancre, compatible bouton Retour).
import { CONFIG } from './config.js';
import { getApi, IS_DEMO } from './api.js';
import {
  $, $$, esc, money, store, toast, errMsg, dakarNow, addDays, relDay, fmtDay, fmtSlot, fmtPhone, fmtDateTime,
  openState, uid, openDays, slotStates, normalizePhone, waLink, ST, STATUSES, icsFor, download, debounce,
} from './util.js';

const CART_KEY = 'ns-cart';
const ME_KEY = 'ns-me';
const MY_KEY = 'ns-my-orders';

// Retour d'une connexion Google/Apple ou d'un lien reçu par e-mail (lu avant que Supabase n'efface l'adresse)
const AUTH_RET = (() => { const h = location.hash + location.search; return { any: /access_token=|error_description=|[?&]code=/.test(h), recovery: /type=recovery/.test(h), err: (h.match(/error_description=([^&]+)/) || [])[1] }; })();
const SITE_BASE = () => location.origin + location.pathname;
const G_LOGO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.8 3.6-4.9 6.7-4.9z"/></svg>';
const A_LOGO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.4 12.7c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.6 1.3-.1 1.7-.8 3.3-.8 1.5 0 1.9.8 3.3.8 1.4 0 2.2-1.2 3-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.5-1-2.4-4.1zM13.9 5.1c.7-.9 1.2-2 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4z"/></svg>';
const S = {
  api: null,
  cat: null,            // { settings, products, closedDates, closedSlots }
  load: [],             // occupation des créneaux
  sel: {},              // choix en cours sur chaque fiche : { [productId]: { fid, qty } }
  filter: 'TOUT',
  co: { day: null, slot: null, payment: 'retrait', mode: 'retrait', zone: null, address: '', busy: false },
  user: null,
  timers: [],
};
let cart = store.get(CART_KEY, []);

// ---------------------------------------------------------------------------
// Données
// ---------------------------------------------------------------------------
const settings = () => S.cat.settings;
const products = () => S.cat.products.filter((p) => p.active && p.formats.some((f) => f.active));
function findFormat(fid) {
  for (const p of S.cat.products) { const f = p.formats.find((x) => x.id === fid && x.active); if (f && p.active) return { p, f }; }
  return null;
}
const cartLines = () => cart.map((l) => ({ ...l, ...findFormat(l.fid) })).filter((l) => l.p);
const cartCount = () => cartLines().reduce((a, l) => a + l.qty, 0);
const cartTotal = () => cartLines().reduce((a, l) => a + l.f.price * l.qty, 0);
const saveCart = () => { store.set(CART_KEY, cart); renderCartBadge(true); };
const baseUrl = () => (CONFIG.SITE_URL || location.origin + location.pathname).replace(/#.*$/, '');
const trackUrl = (token) => `${baseUrl()}#/suivi/${token}`;

async function refreshLoad() {
  const t = dakarNow().day;
  try { S.load = await S.api.getSlotLoad(t, addDays(t, 31)); } catch { /* garde la dernière valeur connue */ }
}

function nextSlot() {
  for (const day of openDays(settings(), S.cat.closedDates)) {
    const s = slotStates(day, settings(), S.cat.closedSlots, S.load).find((x) => x.state === 'ok' || x.state === 'few');
    if (s) return { day, slot: s.slot };
  }
  return null;
}

/** Vérifie le panier contre le catalogue réel (produit retiré, format supprimé, stock). */
function sanitizeCart() {
  const before = cart.length;
  cart = cart.filter((l) => findFormat(l.fid)).map((l) => {
    const { f } = findFormat(l.fid);
    const max = f.stock == null ? 99 : f.stock;
    return { ...l, qty: Math.min(Math.max(1, l.qty), max) };
  }).filter((l) => l.qty > 0);
  if (cart.length !== before) toast('Un article de votre panier n’est plus disponible et a été retiré.', 'info', 4500);
  saveCart();
}

// ---------------------------------------------------------------------------
// Composants
// ---------------------------------------------------------------------------
const icon = (id) => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`;
const media = (p, cls = '') => (p.image_url
  ? `<img class="${cls}" src="${esc(p.image_url)}" alt="${esc(p.name)}" loading="lazy" decoding="async" width="600" height="450">`
  : `<div class="emoji ${cls}" role="img" aria-label="${esc(p.name)}">${icon('bowl')}</div>`);

function productCard(p) {
  const fs = p.formats.filter((f) => f.active);
  const sel = S.sel[p.id] || (S.sel[p.id] = { fid: (fs.find((f) => f.stock !== 0) || fs[0]).id, qty: 1 });
  if (!fs.some((f) => f.id === sel.fid)) sel.fid = fs[0].id;
  const f = fs.find((x) => x.id === sel.fid);
  const out = f.stock === 0; const allOut = fs.every((x) => x.stock === 0);
  const max = f.stock == null ? 99 : f.stock;
  const low = f.stock != null && f.stock > 0 && f.stock <= 5;
  const pct = Math.max(0, ...fs.map((x) => (x.compare_price > x.price ? Math.round((1 - x.price / x.compare_price) * 100) : 0)));
  return `<article class="product reveal ${allOut ? 'unavailable' : ''}" data-pid="${p.id}" style="transition-delay:${(S.cardIdx = ((S.cardIdx || 0) + 1) % 3) * 90}ms">
    <div class="media">${media(p)}
      ${allOut ? '<span class="tag">Épuisé</span>' : pct ? `<span class="tag promo">${icon('percent')} -${pct} %</span>` : p.popular ? `<span class="tag gold">${icon('star')} Populaire</span>` : ''}
    </div>
    <div class="body">
      <div><h3>${esc(p.name)}</h3><p class="desc">${esc(p.description)}</p></div>
      <div class="formats" role="group" aria-label="Format">
        ${fs.map((x) => `<button type="button" data-action="fmt" data-pid="${p.id}" data-fid="${x.id}" aria-pressed="${x.id === sel.fid}" ${x.stock === 0 ? 'disabled' : ''}>
          <b>${esc(x.name)}</b><span>${x.compare_price > x.price ? `<s>${money(x.compare_price)}</s> ` : ''}${money(x.price)}</span></button>`).join('')}
      </div>
      ${low ? `<small class="hint">Plus que ${f.stock} disponible${f.stock > 1 ? 's' : ''}</small>` : ''}
      <div class="buy">
        <div class="qty-row">
          <div class="stepper" role="group" aria-label="Quantité">
            <button type="button" data-action="qty" data-pid="${p.id}" data-d="-1" aria-label="Retirer un" ${sel.qty <= 1 ? 'disabled' : ''}>${icon('minus')}</button>
            <output aria-live="polite">${sel.qty}</output>
            <button type="button" data-action="qty" data-pid="${p.id}" data-d="1" aria-label="Ajouter un" ${sel.qty >= max ? 'disabled' : ''}>${icon('plus')}</button>
          </div>
          <span class="line-total">${f.compare_price > f.price ? `<s>${money(f.compare_price * sel.qty)}</s>` : ''}${money(f.price * sel.qty)}</span>
        </div>
        <button class="btn" type="button" data-action="add" data-pid="${p.id}" ${out ? 'disabled' : ''}>${out ? 'Épuisé' : 'Ajouter à ma commande'}</button>
      </div>
    </div>
  </article>`;
}
const skeletonGrid = (n = 3) => `<div class="products">${Array.from({ length: n }, () => '<div class="skeleton skel-product"></div>').join('')}</div>`;

function heroChip() {
  const s = settings(); const os = openState(s);
  if (!os.open) return `<span class="hero-chip closed"><span class="dot"></span>Fermé${os.next ? ` · ouvre ${relDay(os.next.day).toLowerCase()} à ${fmtSlot(os.next.at)}` : ''}</span>`;
  if (!s.accepting_orders) return '<span class="hero-chip closed"><span class="dot"></span>Commandes en ligne suspendues</span>';
  const n = nextSlot();
  if (!n) return '<span class="hero-chip closed"><span class="dot"></span>Aucun créneau libre pour le moment</span>';
  return `<span class="hero-chip"><span class="dot"></span>Prochain retrait : ${relDay(n.day).toLowerCase()} à ${fmtSlot(n.slot)}</span>`;
}
function statusEyebrow() {
  const s = settings();
  if (!s.accepting_orders) return '<span class="eyebrow closed"><span class="dot"></span>Commandes en ligne suspendues</span>';
  const n = nextSlot();
  if (!n) return '<span class="eyebrow closed"><span class="dot"></span>Aucun créneau libre pour le moment</span>';
  return `<span class="eyebrow"><span class="dot"></span>Ouvert aux commandes · prochain retrait ${n.day === dakarNow().day ? 'à' : relDay(n.day).toLowerCase() + ' à'} ${fmtSlot(n.slot)}</span>`;
}

// ---------------------------------------------------------------------------
// Vues
// ---------------------------------------------------------------------------
function viewHome() {
  const s = settings(); const pop = products().filter((p) => p.popular).slice(0, 6);
  const imgs = products().filter((p) => p.image_url);
  return `<div class="view">
  <section><div class="wrap">
    <div class="hero-card">
      <img class="logo-hero" src="assets/img/logo-hero.webp" alt="Arrêt nekh soow" width="130" height="130" fetchpriority="high">
      <h1 class="split">${esc(s.shop_name).split(' ').map((w, i) => `<span style="animation-delay:${0.25 + i * 0.12}s">${w}</span>`).join(' ')}</h1>
      <p>${esc(s.tagline)}</p>
      ${heroChip()}
      <a class="btn btn-gold" href="#/menu">COMMANDER MAINTENANT</a>
    </div>
    ${s.queue_enabled && !S.api.offline ? `<a class="card q-promo reveal" href="#/guichet">${icon('users')}<div><b>Vous êtes à la boutique ?</b><small>Prenez votre ticket et suivez votre tour sans faire la queue</small></div>${icon('arrow')}</a>` : ''}
  </div></section>

  <section class="section"><div class="wrap">
    <div class="sec-head"><div><h2>Nos produits populaires</h2><p>Préparés le jour même, servis bien frais.</p></div><a class="link-arrow" href="#/menu">Toute la carte ${icon('arrow')}</a></div>
    <div class="products">${pop.map(productCard).join('') || '<p class="empty">La carte arrive bientôt.</p>'}</div>
  </div></section>

  <section class="section"><div class="wrap">
    <div class="sec-head"><h2>Comment ça marche ?</h2></div>
    <ol class="steps">
      <li class="reveal"><h3>Choisissez vos produits</h3><p>Soow, thiakry, ngallakh… en petit ou en grand format.</p></li>
      <li class="reveal"><h3>Réservez votre heure</h3><p>Aujourd’hui ou les jours suivants, selon les créneaux disponibles.</p></li>
      <li class="reveal"><h3>Récupérez sans attendre</h3><p>Votre commande est prête à votre arrivée. Vous payez sur place.</p></li>
    </ol>
    <p style="margin-top:16px"><a class="btn btn-block btn-lg" href="#/menu">COMMANDER MAINTENANT</a></p>
  </div></section>

  <section class="section"><div class="wrap">
    <div class="story reveal">
      ${imgs[2] ? `<img src="${esc(imgs[2].image_url)}" alt="" loading="lazy">` : '<div></div>'}
      <div class="txt"><span class="eyebrow" style="justify-self:start">Notre histoire</span><h2>Des recettes de famille, préparées avec soin.</h2><p>${esc(s.story)}</p><p class="sig">— L’équipe ${esc(s.shop_name)}</p></div>
    </div>
  </div></section>

  <section class="section"><div class="wrap">${infoCards()}</div></section>
  </div>`;
}

function infoCards() {
  const s = settings();
  return `<div class="infos">
    <a class="info reveal" href="${esc(s.maps_url)}" target="_blank" rel="noopener">${icon('pin')}<div><b>Adresse</b><span>${esc(s.address)}</span></div></a>
    <div class="info reveal">${icon('clock')}<div><b>Horaires de retrait</b><span>${esc(s.opening_hours)}</span></div></div>
    <a class="info reveal" href="tel:+221${esc(s.phone)}">${icon('phone')}<div><b>Téléphone</b><span>${esc(fmtPhone(s.phone))}</span></div></a>
  </div>`;
}

const fold = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function menuShown() {
  const q = fold(S.q).trim().split(/\s+/).filter(Boolean);
  return products().filter((p) => (S.filter === 'TOUT' || p.category === S.filter)
    && (!q.length || q.every((w) => fold([p.name, p.description, p.category, ...p.formats.filter((f) => f.active).map((f) => f.name)].join(' ')).includes(w))));
}
function menuGrid() {
  const shown = menuShown();
  return shown.map(productCard).join('') || `<div class="empty"><div class="big">${icon('search')}</div><h3>Aucun produit trouvé</h3>${S.q ? `<p>Essayez un autre mot, ou <button class="line-del" type="button" data-action="clear-search">voir toute la carte</button>.</p>` : ''}</div>`;
}
function refreshGrid() { const g = $('#prod-grid'); if (!g) return; g.innerHTML = menuGrid(); $$('#prod-grid .reveal').forEach((x) => x.classList.add('in')); const x = $('.psearch-x'); if (x) x.hidden = !S.q; }
function viewMenu() {
  const list = products();
  const cats = ['TOUT', ...new Set(list.map((p) => p.category))];
  if (!cats.includes(S.filter)) S.filter = 'TOUT';
  const label = (c) => (c === 'TOUT' ? 'Tout' : c.charAt(0) + c.slice(1).toLowerCase());
  return `<div class="view"><div class="wrap">
    <div class="page-head"><h1 class="page-title">La carte</h1><p>Choisissez le format et la quantité, puis ajoutez au panier.</p></div>
    <div class="filters">
      <label class="psearch">${icon('search')}<input type="search" id="psearch" placeholder="Rechercher un produit : soow, thiakry…" value="${esc(S.q || '')}" autocomplete="off" enterkeyhint="search" aria-label="Rechercher un produit"><button type="button" class="psearch-x" data-action="clear-search" aria-label="Effacer" ${S.q ? '' : 'hidden'}>${icon('x')}</button></label>
      <div class="chips" role="group" aria-label="Catégories">
      ${cats.map((c) => `<button class="chip" type="button" data-action="filter" data-cat="${esc(c)}" aria-pressed="${S.filter === c}">${esc(label(c))}<span class="count">${c === 'TOUT' ? list.length : list.filter((p) => p.category === c).length}</span></button>`).join('')}
    </div></div>
    <div class="products" id="prod-grid">${menuGrid()}</div>
  </div></div>`;
}

const zones = () => (S.cat.zones || []).filter((z) => z.active);
const deliveryOn = () => settings().delivery_enabled && zones().length > 0;
const coFee = () => (S.co.mode === 'livraison' ? (zones().find((z) => z.id === S.co.zone)?.fee || 0) : 0);
const waveUrl = (amount) => { const l = settings().wave_link; if (!l) return ''; return `${l}${l.includes('?') ? '&' : '?'}amount=${Math.round(amount)}`; };

function viewCheckout() {
  const lines = cartLines(); const s = settings();
  const os = openState(s);
  if (!s.accepting_orders || !os.open) {
    return `<div class="view"><div class="wrap"><div class="empty" style="padding-top:60px"><div class="big">${icon(os.open ? 'pause' : 'clock')}</div><h3>${os.open ? 'Commandes en ligne suspendues' : 'La boutique est fermée'}</h3><p>${!os.open && os.next ? `Nous rouvrons ${relDay(os.next.day).toLowerCase()} à ${fmtSlot(os.next.at)}. ` : ''}${esc(s.announcement || 'Revenez un peu plus tard ou contactez-nous sur WhatsApp.')}</p><p style="margin-top:18px"><a class="btn btn-wa" href="${waLink(s.whatsapp)}" target="_blank" rel="noopener">${icon('wa')} Nous écrire</a></p></div></div></div>`;
  }
  if (!lines.length) {
    return `<div class="view"><div class="wrap"><div class="empty" style="padding-top:60px"><div class="big">${icon('bag')}</div><h3>Votre panier est vide</h3><p>Ajoutez quelques douceurs avant de commander.</p><p style="margin-top:18px"><a class="btn" href="#/menu">Voir les produits</a></p></div></div></div>`;
  }
  if (!deliveryOn()) S.co.mode = 'retrait';
  const me = S.user || store.get(ME_KEY, {});
  const z = zones();
  if (S.co.mode === 'livraison' && !z.find((x) => x.id === S.co.zone)) S.co.zone = z[0]?.id || null;
  const minFee = z.length ? Math.min(...z.map((x) => x.fee)) : 0;
  return `<div class="view"><div class="wrap">
    <div class="page-head"><a class="back" href="#/menu">${icon('back')} Continuer mes achats</a><h1 class="page-title">Finaliser la commande</h1></div>
    ${S.user ? '' : `<a class="login-hint" href="#/compte">${icon('user')}<span><b>Vous avez un compte ?</b> Connectez-vous pour remplir vos informations automatiquement (facultatif).</span></a>`}
    <form class="checkout" id="co-form" novalidate>
      <div>
        <section class="co-step" aria-labelledby="h-mode"><h2 id="h-mode"><span class="n">1</span>Retrait ou livraison ?</h2>
          <div class="mode-opts">
            <label class="mode-opt"><input type="radio" name="mode" value="retrait" ${S.co.mode !== 'livraison' ? 'checked' : ''}><span class="mi">${icon('store')}</span><b>Retrait sur place</b><small>Gratuit · ${esc(s.address)}</small></label>
            <label class="mode-opt ${deliveryOn() ? '' : 'off'}"><input type="radio" name="mode" value="livraison" ${S.co.mode === 'livraison' ? 'checked' : ''} ${deliveryOn() ? '' : 'disabled'}><span class="mi">${icon('scooter')}</span><b>Livraison à domicile</b><small>${deliveryOn() ? `À partir de ${money(minFee)}` : 'Indisponible pour le moment'}</small></label>
          </div>
          <div id="delivery-box" class="delivery-box" ${S.co.mode === 'livraison' ? '' : 'hidden'}>
            <label class="field"><span>Zone de livraison</span><select name="zone">${z.map((x) => `<option value="${x.id}" ${x.id === S.co.zone ? 'selected' : ''}>${esc(x.name)} — ${x.fee ? money(x.fee) : 'gratuit'}</option>`).join('')}</select></label>
            <label class="field" id="f-addr"><span>Adresse de livraison</span><textarea name="address" rows="2" maxlength="300" placeholder="Quartier, rue, repère (ex : Cité Lamy, villa 12, près de la pharmacie)">${esc(S.co.address || '')}</textarea><em class="err" hidden></em></label>
            <p class="hint hint-ic">${icon('scooter')}${esc(s.delivery_info)}</p>
          </div>
        </section>
        <section class="co-step" aria-labelledby="h-slot"><h2 id="h-slot"><span class="n" id="n1">2</span><span id="slot-title">${S.co.mode === 'livraison' ? 'Quand souhaitez-vous être livré(e) ?' : 'Quand passez-vous la récupérer ?'}</span></h2><div id="slot-picker"></div></section>
        <section class="co-step" aria-labelledby="h-me"><h2 id="h-me"><span class="n">3</span>Vos coordonnées</h2>
          <label class="field" id="f-name"><span>Nom et prénom</span><input name="name" autocomplete="name" required maxlength="80" value="${esc(me.name || '')}" placeholder="Ex : Awa Diop"><em class="err" hidden></em></label>
          <div class="field" id="f-phone"><span id="lbl-phone">Numéro WhatsApp / téléphone</span>
            <div class="input-group"><span>+221</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel-national" required aria-labelledby="lbl-phone" placeholder="77 123 45 67" value="${esc(fmtPhone(me.phone || ''))}"></div>
            <small>Nous vous prévenons sur ce numéro quand votre commande est prête.</small><em class="err" hidden></em></div>
          <label class="field"><span>Note pour la cuisine <small>(facultatif)</small></span><textarea name="note" maxlength="500" placeholder="Ex : bien frais, sans raisins secs…"></textarea></label>
          ${S.user ? '' : `<label class="check"><input type="checkbox" name="remember" ${me.name ? 'checked' : ''}> Se souvenir de mes coordonnées sur cet appareil</label>`}
        </section>
        <section class="co-step" aria-labelledby="h-pay"><h2 id="h-pay"><span class="n">4</span>Paiement</h2>
          <div class="pay-opts" id="pay-opts"></div>
        </section>
      </div>
      <aside class="summary"><div class="card">
        <h2>Récapitulatif</h2>
        ${lines.map((l) => `<div class="sum-line"><span>${l.qty} × ${esc(l.p.name)} <small>(${esc(l.f.name)})</small></span><b>${money(l.f.price * l.qty)}</b></div>`).join('')}
        <div id="sum-pick"></div>
        ${promoOn() ? `<div class="promo-box" id="promo-box">${promoBox()}</div>` : ''}
        <div class="totals" id="sum-totals"></div>
        <button class="btn btn-block btn-lg btn-gold" type="submit" id="co-submit">Confirmer ma commande</button>
        <p class="legal">En confirmant, vous acceptez d’être contacté(e) au sujet de cette commande. <a href="#/confidentialite">Confidentialité</a></p>
      </div></aside>
    </form>
  </div></div>`;
}

// ---------- Code promo ----------
const promoOn = () => settings().promos_enabled === true && !S.api.offline && typeof S.api.checkPromo === 'function';
function promoBox(err = '') {
  if (S.co.promo) return `<div class="promo-ok">${icon('ticket')}<div><b>${esc(S.co.promo.code)}</b><small>${esc(S.co.promo.label)} · vous économisez ${money(S.co.promo.discount)}</small></div><button type="button" class="line-del" data-action="remove-promo">Retirer</button></div>`;
  return `<label class="promo-lbl" for="promo-in">${icon('ticket')} Vous avez un code promo ?</label>
    <div class="promo-row"><input id="promo-in" class="input" name="promo" autocomplete="off" autocapitalize="characters" maxlength="20" placeholder="Ex : BIENVENUE10"><button type="button" class="btn btn-sm" data-action="apply-promo">Appliquer</button></div>
    ${err ? `<p class="promo-err" role="alert">${esc(err)}</p>` : ''}`;
}
async function applyPromo() {
  const inp = $('#promo-in'); const code = String(inp?.value || '').trim().toUpperCase(); const box = $('#promo-box');
  if (!code) { box.innerHTML = promoBox('Saisissez un code'); return; }
  const b = $('[data-action="apply-promo"]'); b?.classList.add('is-loading');
  try {
    const r = await S.api.checkPromo(code, cartTotal());
    if (!r?.ok) { box.innerHTML = promoBox(r?.message || 'Code invalide'); $('#promo-in').value = code; return; }
    S.co.promo = { code: r.code, discount: r.discount, label: r.label };
    box.innerHTML = promoBox(); renderTotals(); toast(`Code ${r.code} appliqué : -${money(r.discount)}`, 'success');
  } catch (e) { box.innerHTML = promoBox(errMsg(e)); } finally { b?.classList.remove('is-loading'); }
}
async function refreshPromo() {
  if (!S.co.promo || !promoOn()) return;
  try { const r = await S.api.checkPromo(S.co.promo.code, cartTotal()); if (r?.ok) S.co.promo = { code: r.code, discount: r.discount, label: r.label }; else { S.co.promo = null; const b = $('#promo-box'); if (b) b.innerHTML = promoBox(r?.message || ''); } renderTotals(); } catch { /* ignore */ }
}

function renderPayOpts() {
  const box = $('#pay-opts'); if (!box) return; const s = settings(); const liv = S.co.mode === 'livraison';
  const opts = [['retrait', liv ? 'À la livraison' : 'Au retrait', liv ? 'Espèces, Wave ou Orange Money à la réception' : 'Espèces, Wave ou Orange Money sur place']];
  if (s.wave_link) opts.push(['wave', 'Wave · payer maintenant', 'Un bouton de paiement Wave s’affiche après la commande, avec le montant déjà rempli']);
  opts.push(['orange_money', 'Orange Money', `Envoyez le montant au ${fmtPhone(s.phone)} et présentez la confirmation`]);
  if (!opts.some(([k]) => k === S.co.payment)) S.co.payment = 'retrait';
  box.innerHTML = opts.map(([k, t, d]) => `<label class="pay-opt ${k === 'wave' ? 'wave' : ''}"><input type="radio" name="payment" value="${k}" ${S.co.payment === k ? 'checked' : ''}><div><b>${k === 'wave' ? '<span class="wave-logo">Wave</span> ' : ''}${t.replace(/^Wave · /, '')}</b><small>${esc(d)}</small></div></label>`).join('');
}
function renderTotals() {
  const el = $('#sum-totals'); if (!el) return; const sub = cartTotal(); const fee = coFee(); const disc = Math.min(S.co.promo?.discount || 0, sub);
  el.innerHTML = `<div class="row"><span>Sous-total</span><span>${money(sub)}</span></div>
    ${disc ? `<div class="row discount"><span>Code ${esc(S.co.promo.code)}</span><span>-${money(disc)}</span></div>` : ''}
    ${S.co.mode === 'livraison' ? `<div class="row"><span>Livraison</span><span>${fee ? money(fee) : 'Gratuite'}</span></div>` : ''}
    <div class="row grand"><span>Total</span><span class="count-up">${money(sub - disc + fee)}</span></div>`;
}

function renderSlotPicker() {
  const box = $('#slot-picker'); if (!box) return;
  const s = settings(); const days = openDays(s, S.cat.closedDates);
  const daysInfo = days.map((d) => { const st = slotStates(d, s, S.cat.closedSlots, S.load); return { d, free: st.filter((x) => x.state === 'ok' || x.state === 'few').length }; });
  if (!daysInfo.some((x) => x.free)) {
    box.innerHTML = `<div class="empty"><div class="big">${icon('calendar')}</div><h3>Aucun créneau disponible</h3><p>Tous nos créneaux sont complets. Écrivez-nous sur WhatsApp, on trouvera une solution.</p></div>`;
    updatePick(); return;
  }
  if (!S.co.day || !daysInfo.find((x) => x.d === S.co.day && x.free)) { S.co.day = daysInfo.find((x) => x.free).d; S.co.slot = null; }
  const states = slotStates(S.co.day, s, S.cat.closedSlots, S.load);
  if (S.co.slot && !states.find((x) => x.slot === S.co.slot && (x.state === 'ok' || x.state === 'few'))) {
    toast('Le créneau choisi n’est plus disponible, merci d’en choisir un autre.', 'error'); S.co.slot = null;
  }
  const lab = { past: 'Passé', closed: 'Fermé', full: 'Complet' };
  box.innerHTML = `<div class="days" role="group" aria-label="Jour">
    ${daysInfo.map(({ d, free }) => `<button type="button" class="day ${free ? '' : 'full'}" data-action="day" data-day="${d}" aria-pressed="${d === S.co.day}" ${free ? '' : 'disabled'}>
      <b>${relDay(d).split(' ')[0]}</b><span>${fmtDay(d, { day: 'numeric', month: 'short' })}${free ? '' : ' · complet'}</span></button>`).join('')}
  </div>
  <div class="slots" role="group" aria-label="Heure">
    ${states.map((x, i) => {
      const ok = x.state === 'ok' || x.state === 'few';
      return `<button type="button" class="slot ${x.state}" style="animation-delay:${i * 35}ms" data-action="slot" data-slot="${x.slot}" aria-pressed="${x.slot === S.co.slot}" ${ok ? '' : 'disabled'}>
        <b>${fmtSlot(x.slot)}</b><span>${ok ? (x.state === 'few' ? `Plus que ${x.left}` : 'Disponible') : lab[x.state]}</span></button>`;
    }).join('')}
  </div>`;
  updatePick();
}
function updatePick() {
  const el = $('#sum-pick'); if (!el) return; const liv = S.co.mode === 'livraison';
  const zone = zones().find((z) => z.id === S.co.zone);
  el.innerHTML = S.co.slot
    ? `<div class="sum-pick">${icon('cal')}<div>${liv ? 'Livraison' : 'Retrait'} <b>${relDay(S.co.day).toLowerCase()}</b> à <b>${fmtSlot(S.co.slot)}</b><br><small>${liv ? esc(zone?.name || '') : esc(settings().address)}</small></div></div>`
    : `<div class="sum-pick" style="background:var(--amber-s)">${icon('clock')}<div>Choisissez une heure de ${liv ? 'livraison' : 'retrait'}</div></div>`;
  $('#n1')?.classList.toggle('done', !!S.co.slot);
  if ($('#n1')) $('#n1').innerHTML = S.co.slot ? icon('check') : '2';
  renderTotals();
}
function setMode(mode) {
  S.co.mode = mode; const liv = mode === 'livraison';
  const box = $('#delivery-box'); if (box) box.hidden = !liv;
  if (liv && !S.co.zone) S.co.zone = zones()[0]?.id || null;
  const t = $('#slot-title'); if (t) t.textContent = liv ? 'Quand souhaitez-vous être livré(e) ?' : 'Quand passez-vous la récupérer ?';
  renderPayOpts(); updatePick();
}

function setFieldError(id, msg) {
  const f = $(id); if (!f) return;
  f.classList.toggle('invalid', !!msg); const e = $('.err', f); e.hidden = !msg; e.textContent = msg || '';
}

async function submitOrder(form) {
  if (S.co.busy) return;
  const fd = new FormData(form);
  const name = String(fd.get('name') || '').trim(); const phone = normalizePhone(fd.get('phone'));
  const liv = S.co.mode === 'livraison'; const address = String(fd.get('address') || '').trim();
  let bad = false;
  setFieldError('#f-name', name.length < 2 ? 'Indiquez votre nom' : ''); if (name.length < 2) bad = true;
  setFieldError('#f-phone', phone ? '' : 'Numéro invalide : 9 chiffres commençant par 70, 75, 76, 77, 78 ou 33'); if (!phone) bad = true;
  if (liv) { setFieldError('#f-addr', address.length < 5 ? 'Indiquez votre adresse (quartier, rue, repère)' : ''); if (address.length < 5) bad = true; }
  if (!S.co.slot) { toast(`Choisissez une heure de ${liv ? 'livraison' : 'retrait'}`, 'error'); $('#slot-picker')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
  if (bad) { $('.invalid input, .invalid textarea')?.focus(); return; }
  if (!S.user) { if (fd.get('remember')) store.set(ME_KEY, { name, phone }); else store.del(ME_KEY); }
  const btn = $('#co-submit'); btn.classList.add('is-loading'); S.co.busy = true;
  try {
    const res = await S.api.placeOrder({
      name, phone, note: String(fd.get('note') || ''), day: S.co.day, slot: S.co.slot,
      items: cartLines().map((l) => ({ format_id: l.fid, qty: l.qty })), payment: String(fd.get('payment') || 'retrait'),
      fulfillment: S.co.mode, zone: liv ? S.co.zone : null, address: liv ? address : '',
      ...(S.co.promo?.code ? { promo: S.co.promo.code } : {}),
    });
    if (res.offline) { showWhatsAppOrder(res); return; }
    const my = store.get(MY_KEY, []);
    my.unshift({ token: res.token, number: res.number, day: S.co.day, slot: S.co.slot, total: res.total, at: new Date().toISOString() });
    store.set(MY_KEY, my.slice(0, 20));
    if (S.user && (!S.user.phone || !S.user.name)) S.api.updateProfile({ name: S.user.name || name, phone: S.user.phone || phone }).catch(() => {});
    cart = []; saveCart(); S.co.slot = null; S.co.address = ''; S.co.promo = null;
    location.hash = `#/suivi/${res.token}?new=1`;
  } catch (e) {
    const m = errMsg(e); toast(m, 'error', 5000);
    if (/créneau|complet/i.test(m)) { await refreshLoad(); renderSlotPicker(); }
    if (/disponible|stock/i.test(m) && !/code promo/i.test(m)) { S.cat = await S.api.getCatalog(); sanitizeCart(); render(); }
    if (/code|promo/i.test(m)) { S.co.promo = null; const b = $('#promo-box'); if (b) b.innerHTML = promoBox(m); renderTotals(); }
  } finally { btn?.classList.remove('is-loading'); S.co.busy = false; }
}

// ---------- Suivi ----------
async function viewTrack(token, isNew) {
  const view = $('#view');
  view.innerHTML = '<div class="wrap"><div class="spinner" role="status" aria-label="Chargement"></div></div>';
  let o;
  try { o = await S.api.trackOrder(token); } catch (e) { o = null; toast(errMsg(e), 'error'); }
  if (!o) {
    view.innerHTML = `<div class="view"><div class="wrap"><div class="empty" style="padding-top:60px"><div class="big">${icon('search')}</div><h3>Commande introuvable</h3><p>Le lien est peut-être incomplet. Contactez-nous sur WhatsApp avec votre numéro de commande.</p><p style="margin-top:18px"><a class="btn" href="#/mes-commandes">Mes commandes</a></p></div></div></div>`;
    return;
  }
  const s = settings(); const st = ST[o.status];
  const flow = STATUSES.filter((x) => x.k !== 'annulee');
  const idx = flow.findIndex((x) => x.k === o.status);
  const at = (k) => o.history.filter((h) => h.status === k).pop()?.at;
  const cancelled = o.status === 'annulee';
  const title = cancelled ? 'Commande annulée' : isNew ? 'Merci, commande envoyée !' : o.status === 'prete' ? 'Votre commande est prête !' : o.status === 'recuperee' ? 'Bonne dégustation !' : 'Suivi de commande';
  const liv = o.fulfillment === 'livraison'; const modeLbl = liv ? 'Livraison' : 'Retrait';
  const waText = `Bonjour ${s.shop_name},\nVoici ma commande ${o.number} :\n${o.items.map((i) => `• ${i.qty} × ${i.product_name} (${i.format_name}) – ${money(i.unit_price * i.qty)}`).join('\n')}${liv ? `\nLivraison (${o.delivery_zone}) : ${money(o.delivery_fee)}\nAdresse : ${o.delivery_address}` : ''}\nTotal : ${money(o.total)}\n${modeLbl} : ${relDay(o.pickup_day).toLowerCase()} (${fmtDay(o.pickup_day)}) à ${fmtSlot(o.pickup_slot)}\nNom : ${o.customer_name}${o.payment_method === 'wave' ? '\nPaiement : Wave' : ''}\nSuivi : ${trackUrl(o.tracking_token)}`;
  const payWave = o.payment_method === 'wave' && !o.paid && !cancelled && waveUrl(o.total);
  view.innerHTML = `<div class="view"><div class="wrap" style="padding-top:24px">
    <div class="track">
      <div>
        <div class="success-hero ${cancelled ? 'cancel' : ''}">
          <div class="tick">${cancelled ? icon('x') : icon('check')}</div>
          <h1>${title}</h1>
          <p>${cancelled ? 'Cette commande ne sera pas préparée.' : `${modeLbl} <b>${relDay(o.pickup_day).toLowerCase()}</b>, ${fmtDay(o.pickup_day)} à <b>${fmtSlot(o.pickup_slot)}</b>`}</p>
          ${liv && !cancelled ? `<p class="hint hint-ic" style="margin-top:6px;justify-content:center">${icon('scooter')}${esc(o.delivery_zone)} · ${esc(o.delivery_address)}</p>` : ''}
          <span class="order-num">${esc(o.number)}</span>
          ${!['recuperee', 'annulee'].includes(o.status) ? '<p style="margin-top:12px"><span class="live">Mise à jour en direct</span></p>' : ''}
        </div>
        ${payWave ? `<div class="card wave-card"><div class="wave-top"><span class="wave-logo big">Wave</span><div><b>Payez maintenant ${money(o.total)}</b><small>Le montant est déjà rempli. Après le paiement, envoyez-nous la capture sur WhatsApp.</small></div></div>
          <a class="btn btn-wave btn-block btn-lg" href="${esc(payWave)}" target="_blank" rel="noopener">Payer ${money(o.total)} avec Wave</a>
          <a class="btn btn-light btn-block" style="margin-top:8px" href="${waLink(s.whatsapp, `Bonjour, je viens de payer la commande ${o.number} (${money(o.total)}) avec Wave. Voici la capture :`)}" target="_blank" rel="noopener">${icon('wa')} J’ai payé : envoyer la capture</a></div>` : ''}
        ${cancelled ? '' : `<div class="card"><h2 style="font-size:18px;margin-bottom:16px">Où en est ma commande ?</h2><ol class="timeline">
          ${flow.map((x, i) => `<li class="${i < idx ? 'done' : i === idx ? (x.k === 'recuperee' ? 'done' : 'current') : ''}"><span class="dot">${i < idx || (i === idx && x.k === 'recuperee') ? icon('check') : i + 1}</span>
            <div><b>${x.k === 'nouvelle' ? 'Commande reçue' : liv && x.k === 'prete' ? 'Prête · en route' : liv && x.k === 'recuperee' ? 'Livrée' : x.label}</b><small>${at(x.k) ? fmtDateTime(at(x.k)) : i === idx + 1 ? 'Étape suivante' : ''}</small></div></li>`).join('')}
        </ol></div>`}
      </div>
      <aside>
        <div class="card" style="margin-bottom:14px">
          <h2 style="font-size:18px;margin-bottom:8px">Détail</h2>
          ${o.items.map((i) => `<div class="sum-line"><span>${i.qty} × ${esc(i.product_name)} <small>(${esc(i.format_name)})</small></span><b>${money(i.unit_price * i.qty)}</b></div>`).join('')}
          ${o.discount ? `<div class="sum-line discount"><span>Code ${esc(o.promo_code)}</span><b>-${money(o.discount)}</b></div>` : ''}
          ${liv ? `<div class="sum-line"><span>Livraison <small>(${esc(o.delivery_zone)})</small></span><b>${o.delivery_fee ? money(o.delivery_fee) : 'Gratuite'}</b></div>` : ''}
          <div class="totals" style="margin-top:8px"><div class="row grand"><span>Total</span><span>${money(o.total)}</span></div><div class="row"><span>Paiement</span><span>${o.paid ? 'Payé' : { wave: 'Wave', orange_money: 'Orange Money' }[o.payment_method] || (liv ? 'À la livraison' : 'Au retrait')}</span></div></div>
          ${o.note ? `<p class="hint">Note : ${esc(o.note)}</p>` : ''}
        </div>
        <div class="actions no-print">
          ${cancelled ? '' : `<a class="btn btn-wa btn-block" href="${waLink(s.whatsapp, waText)}" target="_blank" rel="noopener">${icon('wa')} ${isNew ? 'Envoyer aussi sur WhatsApp' : 'Nous écrire sur WhatsApp'}</a>`}
          <div class="actions-row">
            ${cancelled ? '' : `<button class="btn btn-light" type="button" data-action="ics">${icon('cal')} Calendrier</button>`}
            <button class="btn btn-light" type="button" data-action="print">${icon('print')} Reçu</button>
          </div>
          ${liv ? '' : `<a class="btn btn-light" href="${esc(s.maps_url)}" target="_blank" rel="noopener">${icon('pin')} Itinéraire</a>`}
          ${o.status === 'nouvelle' ? '<button class="btn btn-ghost" type="button" data-action="cancel-order">Annuler la commande</button>' : ''}
        </div>
      </aside>
    </div>
    <div class="receipt">
      <img src="assets/img/logo.webp" alt="">
      <h2>${esc(s.shop_name)}</h2><p class="c">${esc(s.address)} · ${esc(fmtPhone(s.phone))}</p>
      <p style="margin-top:12px"><b>Commande ${esc(o.number)}</b><br>Passée le ${fmtDateTime(o.created_at)}<br>Client : ${esc(o.customer_name)}<br>${modeLbl} : ${fmtDay(o.pickup_day)} à ${fmtSlot(o.pickup_slot)}${liv ? `<br>Adresse : ${esc(o.delivery_address)} (${esc(o.delivery_zone)})` : ''}</p>
      <table><thead><tr><th>Article</th><th>Qté</th><th>Montant</th></tr></thead><tbody>
        ${o.items.map((i) => `<tr><td>${esc(i.product_name)} (${esc(i.format_name)})</td><td>${i.qty}</td><td>${money(i.unit_price * i.qty)}</td></tr>`).join('')}
      ${liv ? `<tr><td>Livraison</td><td></td><td>${money(o.delivery_fee)}</td></tr>` : ''}</tbody></table>
      <p class="tot">Total : ${money(o.total)}</p><p class="c" style="margin-top:14px">Statut : ${st.label} · Merci et à bientôt !</p>
    </div>
  </div></div>`;
  S.current = o;
  if (isNew && !cancelled) confetti();
  if (!['recuperee', 'annulee'].includes(o.status)) {
    S.timers.push(setInterval(async () => {
      try { const n = await S.api.trackOrder(token); if (n && n.status !== S.current.status) { toast(`Votre commande est maintenant : ${ST[n.status].label}`, 'success'); viewTrack(token, false); } } catch { /* réseau */ }
    }, 20000));
  }
}

function viewMyOrders() {
  const my = store.get(MY_KEY, []); const s = settings();
  return `<div class="view"><div class="wrap">
    <div class="page-head"><h1 class="page-title">Ma commande</h1></div>
    <h2 class="sec-title">${icon('bag')} Mon panier</h2>
    <div id="page-cart">${pageCartHtml()}</div>
    <h2 class="sec-title">${icon('receipt')} Suivre mes commandes</h2>
    <p class="hint" style="margin:-4px 0 12px">Les commandes passées depuis cet appareil.${S.user ? '' : ' <a href="#/compte">Connectez-vous</a> pour les retrouver sur tous vos appareils.'}</p>
    ${my.length ? `<div class="my-orders">${my.map((o) => orderRow(o)).join('')}</div>`
      : `<div class="empty"><div class="big">${icon('receipt')}</div><h3>Aucune commande sur cet appareil</h3><p>Vos commandes apparaîtront ici automatiquement.</p></div>`}
    <div class="card" style="margin-top:20px"><b>Vous avez commandé depuis un autre téléphone ?</b><p class="hint" style="margin:4px 0 12px">Ouvrez le lien de suivi reçu après la commande${S.user ? ', ou consultez <a href="#/compte">Mon compte</a>' : ''}, ou écrivez-nous avec votre numéro de commande.</p>
      <a class="btn btn-wa btn-sm" href="${waLink(s.whatsapp, 'Bonjour, je voudrais suivre ma commande n° ')}" target="_blank" rel="noopener">${icon('wa')} Nous écrire</a></div>
  </div></div>`;
}

// ---------- Commande envoyée sur WhatsApp (base pas encore installée) ----------
function showWhatsAppOrder(r) {
  const s = settings(); const liv = r.fulfillment === 'livraison';
  const txt = `Bonjour ${s.shop_name}, je souhaite commander :\n${r.lines.map((l) => `• ${l.qty} × ${l.p.name} (${l.f.name}) – ${money(l.f.price * l.qty)}`).join('\n')}`
    + `${liv ? `\nLivraison (${r.zone.name}) : ${money(r.zone.fee)}\nAdresse : ${r.address}` : ''}\nTotal : ${money(r.total)}`
    + `\n${liv ? 'Livraison' : 'Retrait'} : ${relDay(r.day).toLowerCase()} (${fmtDay(r.day)}) à ${fmtSlot(r.slot)}\nNom : ${r.name}\nTéléphone : ${fmtPhone(r.phone)}`
    + `${r.payment === 'wave' ? '\nPaiement : Wave' : r.payment === 'orange_money' ? '\nPaiement : Orange Money' : ''}${r.note ? `\nNote : ${r.note}` : ''}`;
  const wa = waLink(s.whatsapp, txt); const pay = r.payment === 'wave' && waveUrl(r.total);
  cart = []; saveCart(); S.co.slot = null;
  $('#view').innerHTML = `<div class="view"><div class="wrap" style="padding-top:24px;max-width:640px">
    <div class="success-hero"><div class="tick">${icon('wa')}</div><h1>Dernière étape !</h1>
      <p>Envoyez votre commande sur WhatsApp : nous la confirmons tout de suite.</p><p style="margin-top:8px"><b>Total : ${money(r.total)}</b></p></div>
    <div class="actions"><a class="btn btn-wa btn-lg btn-block" href="${wa}" target="_blank" rel="noopener">${icon('wa')} Envoyer ma commande sur WhatsApp</a>
      ${pay ? `<a class="btn btn-wave btn-lg btn-block" href="${esc(pay)}" target="_blank" rel="noopener">Payer ${money(r.total)} avec Wave</a>` : ''}
      <a class="btn btn-light" href="#/">Retour à l’accueil</a></div></div></div>`;
  scrollTo(0, 0); confetti();
  setTimeout(() => { location.href = wa; }, 900);
}

// ---------- Compte client (facultatif) ----------
async function viewAccount() {
  const view = $('#view');
  if (S.api.offline) {
    view.innerHTML = `<div class="view"><div class="wrap account"><div class="page-head"><h1 class="page-title">Mon compte</h1></div>
      <div class="card" style="text-align:center"><div class="big">${icon('user')}</div><h2 style="font-size:20px;margin:8px 0">Bientôt disponible</h2>
      <p class="hint">Les comptes clients arrivent très bientôt. Vous pouvez déjà commander sans compte : votre commande part sur WhatsApp.</p>
      <p style="margin-top:16px"><a class="btn" href="#/menu">Commander</a></p></div></div></div>`;
    return;
  }
  if (!S.user) {
    const tab = S.authTab || 'login';
    if (!S.providers) S.providers = await S.api.authProviders?.().catch(() => ({})) || {};
    const alt = `<div class="auth-alt">
          <button class="btn-alt" type="button" data-action="oauth" data-p="google">${G_LOGO}<span>Continuer avec Google</span></button>
          <button class="btn-alt" type="button" data-action="oauth" data-p="apple">${A_LOGO}<span>Continuer avec Apple (iCloud)</span></button>
          <button class="btn-alt" type="button" data-action="auth-phone">${icon('phone')}<span>Continuer avec mon numéro</span></button>
        </div>
        <div class="auth-or"><span>ou avec votre e-mail</span></div>`;
    if (['phone', 'forgot', 'sent', 'confirm'].includes(tab)) {
      const body = tab === 'phone' ? (S.otpPhone ? `<form id="otp-form" class="auth-form" novalidate>
          <h2 class="auth-h">${icon('lock')} Code de confirmation</h2>
          <p class="hint">Saisissez le code à 6 chiffres envoyé par SMS au <b>+221 ${esc(fmtPhone(S.otpPhone))}</b>.</p>
          <label class="field"><span>Code</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" required class="otp-in"></label>
          <button class="btn btn-block btn-lg" type="submit">Valider</button>
          <button class="link" type="button" data-action="otp-change">Changer de numéro</button>
        </form>` : `<form id="phone-form" class="auth-form" novalidate>
          <h2 class="auth-h">${icon('phone')} Connexion avec mon numéro</h2>
          <p class="hint">Vous recevez un code par SMS. Pas besoin de mot de passe.</p>
          <div class="field"><span>Téléphone</span><div class="input-group"><span>+221</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="77 123 45 67" required aria-label="Téléphone"></div></div>
          <button class="btn btn-block btn-lg" type="submit">Recevoir le code</button>
        </form>`) : tab === 'forgot' ? `<form id="forgot-form" class="auth-form" novalidate>
          <h2 class="auth-h">${icon('lock')} Mot de passe oublié</h2>
          <p class="hint">Indiquez l’e-mail de votre compte. Vous recevrez un lien pour choisir un nouveau mot de passe.</p>
          <label class="field"><span>E-mail</span><input name="email" type="email" autocomplete="email" required value="${esc(S.lastEmail || '')}"></label>
          <button class="btn btn-block btn-lg" type="submit">Recevoir le lien</button>
        </form>` : `<div class="auth-form auth-sent"><div class="big">${icon('check-circle')}</div>
          <h2 class="auth-h">${tab === 'confirm' ? 'Confirmez votre e-mail' : 'E-mail envoyé'}</h2>
          <p class="hint">Ouvrez l’e-mail reçu à <b>${esc(S.lastEmail || '')}</b> et appuyez sur le lien${tab === 'confirm' ? ' pour activer votre compte' : ''}. Pensez à regarder dans les courriers indésirables.</p></div>`;
      view.innerHTML = `<div class="view"><div class="wrap account">
        <div class="page-head"><h1 class="page-title">Mon compte</h1></div>
        <div class="card auth-card">${body}
          <button class="link auth-back" type="button" data-action="auth-tab" data-t="login">${icon('back')} Retour à la connexion</button></div>
      </div></div>`;
      $('#view input')?.focus();
      return;
    }
    view.innerHTML = `<div class="view"><div class="wrap account">
      <div class="page-head"><h1 class="page-title">Mon compte</h1><p>Facultatif : vous pouvez commander sans compte. Avec un compte, vos informations sont remplies automatiquement et vous retrouvez vos commandes sur tous vos appareils.</p></div>
      <div class="card auth-card">
        <div class="seg-tabs" role="tablist">
          <button type="button" role="tab" data-action="auth-tab" data-t="login" aria-selected="${tab === 'login'}">Se connecter</button>
          <button type="button" role="tab" data-action="auth-tab" data-t="signup" aria-selected="${tab === 'signup'}">Créer un compte</button>
          <span class="seg-ink ${tab}"></span>
        </div>
        ${alt}
        ${tab === 'login' ? `<form id="login-form" class="auth-form" novalidate>
          <label class="field"><span>E-mail</span><input name="email" type="email" autocomplete="email" required></label>
          <label class="field"><span>Mot de passe</span><input name="password" type="password" autocomplete="current-password" required></label>
          <button class="btn btn-block btn-lg" type="submit">Se connecter</button>
          <button class="link auth-forgot" type="button" data-action="auth-forgot">Mot de passe oublié ?</button>
        </form>` : `<form id="signup-form" class="auth-form" novalidate>
          <label class="field"><span>Nom et prénom</span><input name="name" autocomplete="name" required maxlength="80"></label>
          <div class="field"><span>Téléphone</span><div class="input-group"><span>+221</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="77 123 45 67" aria-label="Téléphone"></div></div>
          <label class="field"><span>E-mail</span><input name="email" type="email" autocomplete="email" required></label>
          <label class="field"><span>Mot de passe <small>(6 caractères minimum)</small></span><input name="password" type="password" autocomplete="new-password" minlength="6" required></label>
          <button class="btn btn-block btn-lg btn-gold" type="submit">Créer mon compte</button>
        </form>`}
      </div>
      <p style="text-align:center;margin-top:16px"><a class="btn btn-light" href="#/menu">Commander sans compte</a>${S.cat.settings.loyalty_enabled ? ` <a class="btn btn-light" href="#/fidelite">${icon('gift')} Mes points fidélité</a>` : ''}</p>
    </div></div>`;
    return;
  }
  view.innerHTML = `<div class="view"><div class="wrap account">
    <div class="page-head"><h1 class="page-title">Bonjour ${esc(firstName(S.user.name))}</h1><p>${esc(S.user.email || (S.user.phone ? `+221 ${fmtPhone(S.user.phone)}` : ''))}</p></div>
    <div class="grid-2">
      <div class="card"><h2 style="font-size:19px;margin-bottom:12px">Mes informations</h2>
        <form id="profile-form" novalidate>
          <label class="field"><span>Nom et prénom</span><input name="name" value="${esc(S.user.name)}" maxlength="80"></label>
          <div class="field"><span>Téléphone</span><div class="input-group"><span>+221</span><input name="phone" type="tel" inputmode="tel" value="${esc(fmtPhone(S.user.phone))}" aria-label="Téléphone"></div></div>
          <button class="btn" type="submit">Enregistrer</button>
          <button class="btn btn-light" type="button" data-action="logout" style="margin-left:6px">Se déconnecter</button>
        </form></div>
      ${S.cat.settings.loyalty_enabled && !S.api.offline ? `<a class="card loyal-link" href="#/fidelite">${icon('gift')}<div><b>Mes points fidélité</b><small>Voir mes points et mes cadeaux</small></div>${icon('arrow')}</a>` : ''}
      <div class="card"><h2 style="font-size:19px;margin-bottom:12px">Mes commandes</h2><div id="acc-orders"><div class="spinner"></div></div></div>
    </div>
  </div></div>`;
  try {
    const list = await S.api.myOrders();
    $('#acc-orders').innerHTML = list.length ? `<div class="my-orders">${list.map((o) => orderRow(o)).join('')}</div>`
      : `<div class="empty" style="padding:20px"><div class="big">${icon('receipt')}</div><p>Pas encore de commande avec ce compte.</p><p style="margin-top:12px"><a class="btn btn-sm" href="#/menu">Commander</a></p></div>`;
  } catch (e) { $('#acc-orders').innerHTML = `<p class="hint">${esc(errMsg(e))}</p>`; }
}
function viewNewPassword() {
  return `<div class="view"><div class="wrap account"><div class="page-head"><h1 class="page-title">Nouveau mot de passe</h1></div>
    <div class="card auth-card">${S.user ? `<form id="newpass-form" class="auth-form" novalidate>
      <p class="hint">Choisissez votre nouveau mot de passe pour <b>${esc(S.user.email)}</b>.</p>
      <label class="field"><span>Nouveau mot de passe <small>(6 caractères minimum)</small></span><input name="p1" type="password" autocomplete="new-password" minlength="6" required></label>
      <label class="field"><span>Confirmer</span><input name="p2" type="password" autocomplete="new-password" minlength="6" required></label>
      <button class="btn btn-block btn-lg" type="submit">Enregistrer</button></form>`
      : `<div class="auth-form auth-sent"><div class="big">${icon('xc')}</div><p class="hint">Ce lien n’est plus valable. Demandez-en un nouveau.</p>
      <button class="btn" type="button" data-action="auth-forgot">Mot de passe oublié</button></div>`}</div></div></div>`;
}
async function authExtra(form) {
  const fd = new FormData(form); const b = $('button[type=submit]', form); b.classList.add('is-loading');
  try {
    if (form.id === 'forgot-form') {
      const email = String(fd.get('email') || '').trim(); if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('NS_EMAIL: Adresse e-mail invalide');
      await S.api.customerReset(email, SITE_BASE()); S.lastEmail = email; S.authTab = 'sent'; viewAccount();
    } else if (form.id === 'phone-form') {
      const ph = normalizePhone(fd.get('phone')); if (!ph) throw new Error('NS_TEL: Numéro de téléphone sénégalais invalide');
      await S.api.phoneSendCode(ph); S.otpPhone = ph; viewAccount(); toast('Code envoyé par SMS', 'success');
    } else if (form.id === 'otp-form') {
      const code = String(fd.get('code') || '').replace(/\D/g, ''); if (code.length !== 6) throw new Error('NS_CODE: Le code contient 6 chiffres');
      await S.api.phoneVerify(S.otpPhone, code); S.otpPhone = null; S.authTab = 'login';
      S.user = await S.api.customer(); renderAccountTab(); toast('Vous êtes connecté(e)', 'success');
      if (cart.length) location.hash = '#/commande'; else render();
    } else if (form.id === 'newpass-form') {
      const p1 = String(fd.get('p1') || ''); if (p1.length < 6) throw new Error('NS_MDP: Mot de passe : 6 caractères minimum');
      if (p1 !== fd.get('p2')) throw new Error('NS_MDP: Les deux mots de passe sont différents');
      await S.api.changePassword(p1); toast('Mot de passe modifié', 'success'); location.hash = '#/compte';
    }
  } catch (e) { toast(/token|expired|invalid/i.test(e?.message || '') && form.id === 'otp-form' ? 'Code incorrect ou expiré' : /rate limit|seconds/i.test(e?.message || '') ? 'Trop de demandes. Réessayez dans quelques minutes.' : errMsg(e), 'error', 4500); }
  finally { b.classList.remove('is-loading'); }
}
const firstName = (n) => String(n || '').trim().split(/\s+/)[0];
const orderRow = (o) => `<a class="my-order" href="#/suivi/${esc(o.tracking_token || o.token)}"><div><b>${esc(o.number)}</b>
  <small>${o.fulfillment === 'livraison' ? 'Livraison' : 'Retrait'} ${relDay(o.pickup_day || o.day).toLowerCase()} à ${fmtSlot(o.pickup_slot || o.slot)} · ${money(o.total)}</small></div>
  ${o.status ? `<span class="badge st-${o.status}">${ST[o.status].label}</span>` : icon('arrow')}</a>`;

async function authSubmit(form) {
  const fd = new FormData(form); const b = $('button[type=submit]', form); b.classList.add('is-loading');
  try {
    const email = String(fd.get('email') || '').trim(); const password = String(fd.get('password') || '');
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('NS_EMAIL: Adresse e-mail invalide');
    if (form.id === 'signup-form') {
      const name = String(fd.get('name') || '').trim(); const raw = String(fd.get('phone') || '').trim(); const phone = raw ? normalizePhone(raw) : '';
      if (name.length < 2) throw new Error('NS_NOM: Indiquez votre nom');
      if (raw && !phone) throw new Error('NS_TEL: Numéro de téléphone sénégalais invalide');
      if (password.length < 6) throw new Error('NS_MDP: Mot de passe : 6 caractères minimum');
      await S.api.signUp({ email, password, name, phone: phone || '' });
      toast('Compte créé, bienvenue !', 'success');
    } else {
      S.lastEmail = email; await S.api.customerSignIn(email, password); toast('Vous êtes connecté(e)', 'success');
    }
    S.user = await S.api.customer(); renderAccountTab();
    if (cart.length) location.hash = '#/commande'; else render();
  } catch (e) {
    if (e?.confirm) { S.lastEmail = String(fd.get('email') || '').trim(); S.authTab = 'confirm'; viewAccount(); return; }
    toast(/not confirmed/i.test(e?.message) ? 'Confirmez d’abord votre e-mail : ouvrez le lien reçu.' : /already registered|already exists/i.test(e?.message) ? 'Un compte existe déjà avec cet e-mail : connectez-vous.' : errMsg(e), 'error', 4500); }
  finally { b.classList.remove('is-loading'); }
}
function renderAccountTab() { $$('[data-nav="compte"] .tab-lbl').forEach((el) => { el.textContent = S.user ? firstName(S.user.name) || 'Compte' : 'Compte'; }); }

// ---------- Effets ----------
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = document.createElement('canvas'); c.className = 'confetti'; document.body.appendChild(c);
  const ctx = c.getContext('2d'); const W = (c.width = innerWidth), H = (c.height = innerHeight);
  const colors = ['#D9951F', '#2F6FD6', '#1B3F8B', '#D2492E', '#1f8a5b', '#F4C66A'];
  const parts = Array.from({ length: 140 }, () => ({ x: W / 2, y: H * 0.35, vx: (Math.random() - 0.5) * 14, vy: Math.random() * -14 - 4, s: 4 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: colors[Math.floor(Math.random() * colors.length)] }));
  let t = 0;
  (function tick() {
    ctx.clearRect(0, 0, W, H); t++;
    parts.forEach((p) => { p.vy += 0.38; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); });
    if (t < 160) requestAnimationFrame(tick); else c.remove();
  }());
}
function flyToCart(fromEl) {
  if (!fromEl || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const target = [...$$('[data-action="open-cart"]')].find((b) => b.offsetParent !== null); if (!target) return;
  const a = fromEl.getBoundingClientRect(); const b = target.getBoundingClientRect();
  const ghost = fromEl.cloneNode(true); ghost.className = 'fly-ghost';
  Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.body.appendChild(ghost);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2); const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  ghost.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 80}px) scale(.45)`, opacity: .9, offset: .55 }, { transform: `translate(${dx}px, ${dy}px) scale(.08)`, opacity: .3 }],
    { duration: 750, easing: 'cubic-bezier(.5,0,.3,1)' }).onfinish = () => { ghost.remove(); target.classList.remove('shake'); void target.offsetWidth; target.classList.add('shake'); };
}
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.btn, .tabbar a, .tabbar button'); if (!b) return;
  const r = b.getBoundingClientRect(); const d = document.createElement('span'); d.className = 'ripple';
  const size = Math.max(r.width, r.height) * 2; Object.assign(d.style, { width: `${size}px`, height: `${size}px`, left: `${e.clientX - r.left - size / 2}px`, top: `${e.clientY - r.top - size / 2}px` });
  b.appendChild(d); setTimeout(() => d.remove(), 650);
});

function viewContact() {
  const s = settings();
  return `<div class="view"><div class="wrap">
    <div class="page-head"><h1 class="page-title">Contact &amp; accès</h1><p>Une question, une grosse commande pour un événement ? Écrivez-nous.</p></div>
    ${infoCards()}
    <div class="hero-cta"><a class="btn btn-wa btn-lg" href="${waLink(s.whatsapp, 'Bonjour Arrêt nekh soow, ')}" target="_blank" rel="noopener">${icon('wa')} Écrire sur WhatsApp</a>
    <a class="btn btn-light btn-lg" href="tel:+221${esc(s.phone)}">${icon('phone')} Appeler</a>
    <a class="btn btn-light btn-lg" href="${esc(s.maps_url)}" target="_blank" rel="noopener">${icon('pin')} Itinéraire</a></div>
  </div></div>`;
}

function viewPrivacy() {
  const s = settings();
  return `<div class="view"><div class="wrap prose">
    <div class="page-head"><h1 class="page-title">Confidentialité</h1></div>
    <h2>Données collectées</h2><p>Pour préparer votre commande, nous enregistrons votre nom, votre numéro de téléphone, votre éventuelle note et le contenu de la commande.</p>
    <h2>Utilisation</h2><p>Ces informations servent uniquement à préparer votre commande et à vous contacter à son sujet (par exemple pour vous prévenir qu’elle est prête). Elles ne sont ni vendues ni cédées.</p>
    <h2>Sur votre appareil</h2><p>Votre panier, la liste de vos commandes et, si vous l’avez demandé, vos coordonnées sont conservés dans votre navigateur pour vous faire gagner du temps. Vous pouvez les effacer à tout moment.</p>
    <p><button class="btn btn-ghost btn-sm" type="button" data-action="forget">Effacer mes données sur cet appareil</button></p>
    <h2>Vos droits</h2><p>Conformément à la loi sénégalaise n° 2008-12 sur la protection des données personnelles, vous pouvez demander l’accès, la rectification ou la suppression de vos données en nous écrivant au ${esc(fmtPhone(s.phone))}.</p>
  </div></div>`;
}

// ---------------------------------------------------------------------------
// Panier (tiroir)
// ---------------------------------------------------------------------------
function renderCartBadge(bump) {
  const n = cartCount();
  $$('.cart-count').forEach((b) => { b.hidden = !n; b.textContent = n; if (bump && n) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); } });
}
function cartBodyHtml() {
  const lines = cartLines();
  return lines.length ? lines.map((l) => {
    const max = l.f.stock == null ? 99 : l.f.stock;
    return `<div class="cart-line">
      ${l.p.image_url ? `<img class="thumb" src="${esc(l.p.image_url)}" alt="" loading="lazy">` : `<div class="thumb">${icon('bowl')}</div>`}
      <div><b>${esc(l.p.name)}</b><small>${esc(l.f.name)} · ${money(l.f.price)}</small><br><button type="button" class="line-del" data-action="cart-del" data-fid="${l.fid}">Retirer</button></div>
      <div class="r"><b>${money(l.f.price * l.qty)}</b>
        <div class="stepper"><button type="button" data-action="cart-qty" data-fid="${l.fid}" data-d="-1" aria-label="Retirer un ${esc(l.p.name)}">${icon(l.qty <= 1 ? 'trash' : 'minus')}</button><output>${l.qty}</output><button type="button" data-action="cart-qty" data-fid="${l.fid}" data-d="1" aria-label="Ajouter un ${esc(l.p.name)}" ${l.qty >= max ? 'disabled' : ''}>${icon('plus')}</button></div></div>
    </div>`;
  }).join('') : `<div class="empty"><div class="big">${icon('bag')}</div><h3>Votre panier est vide</h3><p>Découvrez nos spécialités maison.</p></div>`;
}
function cartFootHtml() {
  return cartLines().length
    ? `<div class="totals"><div class="row grand"><span>Total</span><span>${money(cartTotal())}</span></div><div class="row"><small>Paiement au retrait · aucun frais</small></div></div>
       <a class="btn btn-block btn-lg btn-gold" href="#/commande" data-action="close-cart">Choisir mon heure de retrait ${icon('arrow')}</a>`
    : '<a class="btn btn-block" href="#/menu" data-action="close-cart">Voir la carte</a>';
}
function renderCart() {
  $('#cart-body').innerHTML = cartBodyHtml(); $('#cart-foot').innerHTML = cartFootHtml();
  const box = $('#page-cart'); if (box) box.innerHTML = pageCartHtml();
}
const pageCartHtml = () => `<div class="card page-cart">${cartBodyHtml()}${cartLines().length ? `<div class="page-cart-foot">${cartFootHtml()}</div>` : ''}</div>`;
let lastFocus = null;
function openCart() {
  renderCart(); lastFocus = document.activeElement;
  const d = $('#cart'), o = $('#cart-overlay');
  d.hidden = false; o.hidden = false; d.setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => { d.classList.add('open'); o.classList.add('open'); $('.icon-btn', d).focus(); });
  document.body.style.overflow = 'hidden';
}
function closeCart() {
  const d = $('#cart'), o = $('#cart-overlay'); if (d.hidden) return;
  d.classList.remove('open'); o.classList.remove('open'); d.setAttribute('aria-hidden', 'true');
  setTimeout(() => { d.hidden = true; o.hidden = true; }, 300);
  document.body.style.overflow = ''; lastFocus?.focus?.();
}

// ---------------------------------------------------------------------------
// Routage et rendu
// ---------------------------------------------------------------------------
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, query] = h.split('?');
  const [a, b] = path.split('/');
  return { name: a || 'home', arg: b, query: new URLSearchParams(query || '') };
}
let observer;
function reveal() {
  observer ??= 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); observer.unobserve(e.target); } }), { rootMargin: '0px 0px -30px' }) : null;
  $$('.reveal:not(.in)').forEach((el) => (observer ? observer.observe(el) : el.classList.add('in')));
}
function setNav(name) {
  const key = { home: 'home', menu: 'menu', 'mes-commandes': 'suivi', suivi: 'suivi', contact: 'contact', compte: 'compte', fidelite: 'compte', guichet: 'guichet', parametres: 'parametres' }[name];
  $$('[data-nav]').forEach((a) => { const on = a.dataset.nav === key; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}
const TITLES = { home: '', menu: 'La carte', commande: 'Commande', suivi: 'Suivi de commande', 'mes-commandes': 'Ma commande', contact: 'Contact', confidentialite: 'Confidentialité', compte: 'Mon compte', fidelite: 'Fidélité', guichet: 'Guichet', parametres: 'Paramètres', 'nouveau-mdp': 'Nouveau mot de passe' };

function render(scroll = false) {
  if (!S.cat) return; // catalogue pas encore chargé : boot() affichera la page
  S.timers.forEach(clearInterval); S.timers = [];
  const r = route(); setNav(r.name);
  document.title = TITLES[r.name] ? `${TITLES[r.name]} · Arrêt nekh soow` : 'Arrêt nekh soow · Soow, Thiakry, Ngallakh à Thiès – commande en ligne';
  const view = $('#view');
  if (r.name === 'suivi' && r.arg) viewTrack(r.arg, r.query.get('new') === '1');
  else if (r.name === 'compte') viewAccount();
  else if (r.name === 'fidelite') viewLoyalty();
  else if (r.name === 'guichet') viewQueue();
  else {
    const fn = { home: viewHome, menu: viewMenu, commande: viewCheckout, 'mes-commandes': viewMyOrders, contact: viewContact, confidentialite: viewPrivacy, parametres: viewSettings, 'nouveau-mdp': viewNewPassword }[r.name] || viewHome;
    view.innerHTML = fn();
    if (r.name === 'commande') {
      renderPayOpts(); renderSlotPicker(); refreshPromo();
      S.timers.push(setInterval(async () => { await refreshLoad(); renderSlotPicker(); }, 30000));
    }
  }
  reveal();
  if (scroll) { window.scrollTo({ top: 0 }); view.focus({ preventScroll: true }); }
}
const rerenderCards = () => { const r = route().name; if (r === 'home' || r === 'menu') { const y = scrollY; $('#view').innerHTML = (r === 'home' ? viewHome : viewMenu)(); $$('.reveal').forEach((e) => e.classList.add('in')); scrollTo(0, y); } };
function updateCard(pid) {
  const el = $(`.product[data-pid="${pid}"]`); const p = S.cat.products.find((x) => x.id === pid);
  if (!el || !p) return rerenderCards();
  const tmp = document.createElement('div'); tmp.innerHTML = productCard(p);
  const n = tmp.firstElementChild; n.classList.add('in'); el.replaceWith(n);
}

// ---------------------------------------------------------------------------
// Événements
// ---------------------------------------------------------------------------
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-action]'); if (!t) return;
  const a = t.dataset.action; const d = t.dataset;
  switch (a) {
    case 'open-cart': openCart(); break;
    case 'close-cart': closeCart(); break;
    case 'filter': S.filter = d.cat; rerenderCards(); break;
    case 'fmt': S.sel[d.pid].fid = d.fid; S.sel[d.pid].qty = 1; updateCard(d.pid); break;
    case 'qty': { const s = S.sel[d.pid]; s.qty = Math.max(1, Math.min(99, s.qty + Number(d.d))); updateCard(d.pid); break; }
    case 'add': {
      const s = S.sel[d.pid]; const { p, f } = findFormat(s.fid) || {}; if (!p) return;
      const line = cart.find((l) => l.fid === s.fid); const max = f.stock == null ? 99 : f.stock;
      const qty = Math.min(max, (line?.qty || 0) + s.qty);
      if (line) line.qty = qty; else cart.push({ fid: s.fid, qty });
      flyToCart(t.closest('.product')?.querySelector('.media img, .media .emoji'));
      saveCart(); s.qty = 1; updateCard(d.pid);
      toast(`${p.name} (${f.name}) ajouté au panier`, 'success', 2200);
      break;
    }
    case 'cart-qty': {
      const l = cart.find((x) => x.fid === d.fid); if (!l) return;
      const ff = findFormat(d.fid)?.f; const max = ff?.stock == null ? 99 : ff.stock;
      l.qty += Number(d.d); if (l.qty <= 0) cart = cart.filter((x) => x !== l); else l.qty = Math.min(l.qty, max);
      saveCart(); renderCart(); if (route().name === 'commande') render(); break;
    }
    case 'cart-del': cart = cart.filter((x) => x.fid !== d.fid); saveCart(); renderCart(); if (route().name === 'commande') render(); break;
    case 'day': S.co.day = d.day; S.co.slot = null; renderSlotPicker(); break;
    case 'slot': S.co.slot = d.slot; renderSlotPicker(); break;
    case 'print': window.print(); break;
    case 'ics': if (S.current) download(`commande-${S.current.number}.ics`, icsFor(S.current, settings()), 'text/calendar'); break;
    case 'cancel-order': {
      if (!S.current || !confirm('Annuler cette commande ?')) return;
      try { await S.api.cancelOrder(S.current.tracking_token); toast('Commande annulée', 'success'); viewTrack(S.current.tracking_token, false); } catch (err) { toast(errMsg(err), 'error'); }
      break;
    }
    case 'forget-all': if (!confirm('Effacer votre panier, vos informations et vos tickets de cet appareil ?')) break;
      [CART_KEY, ME_KEY, MY_KEY, TICKET_KEY, 'ns-q-me', 'ns-loyal-phone'].forEach(store.del); cart = []; renderCartBadge(); toast('Données effacées de cet appareil', 'success'); render(); break;
    case 'forget': [CART_KEY, ME_KEY, MY_KEY].forEach(store.del); cart = []; renderCartBadge(); toast('Données effacées de cet appareil', 'success'); break;
    case 'reload': location.reload(); break;
    case 'apply-promo': applyPromo(); break;
    case 'skip-intro': endIntro(); break;
    case 'clear-search': { S.q = ''; const i = $('#psearch'); if (i) { i.value = ''; i.focus(); } refreshGrid(); break; }
    case 'queue-leave': {
      const t = store.get(TICKET_KEY); if (!t || !confirm('Quitter la file d’attente ? Votre ticket sera annulé.')) break;
      try { await S.api.queueCancel(t.token); toast('Vous avez quitté la file', 'info'); } catch (err) { toast(errMsg(err), 'error'); }
      S.qKey = ''; render(); break;
    }
    case 'queue-items': {
      const tk = store.get(TICKET_KEY); if (!tk || !cartLines().length) break;
      t.classList.add('is-loading');
      try { const q = await S.api.queueSetItems(tk.token, cartItems()); cart = []; saveCart(); renderCart(); S.qKey = ''; const box = $('#q-live'); if (box) box.innerHTML = qTicketHtml(q, tk); toast('Commande jointe à votre ticket', 'success'); }
      catch (err) { toast(/ns_queue_set_items|PGRST202/i.test(String(err?.message) + err?.code) ? 'Fonction bientôt disponible' : errMsg(err), 'error'); t.classList.remove('is-loading'); }
      break;
    }
    case 'queue-new': store.del(TICKET_KEY); render(); break;
    case 'loyal-change': S.loyalPhone = null; store.del('ns-loyal-phone'); viewLoyalty(); break;
    case 'remove-promo': S.co.promo = null; $('#promo-box').innerHTML = promoBox(); renderTotals(); break;
    case 'auth-tab': S.authTab = d.t; S.otpPhone = null; viewAccount(); break;
    case 'auth-forgot': S.lastEmail = $('#login-form')?.email.value.trim() || S.lastEmail; S.authTab = 'forgot'; if (route().name === 'compte') viewAccount(); else location.hash = '#/compte'; break;
    case 'auth-phone': if (!S.providers?.phone) { toast('La connexion par numéro sera bientôt disponible. Utilisez votre e-mail.', 'info', 4000); break; } S.authTab = 'phone'; viewAccount(); break;
    case 'otp-change': S.otpPhone = null; viewAccount(); break;
    case 'oauth':
      if (!S.providers?.[d.p]) { toast(`La connexion avec ${d.p === 'google' ? 'Google' : 'Apple'} sera bientôt disponible. Utilisez votre e-mail.`, 'info', 4000); break; }
      t.classList.add('is-loading'); try { await S.api.oauth(d.p, SITE_BASE()); } catch (err) { t.classList.remove('is-loading'); toast(errMsg(err), 'error'); } break;
    case 'logout': await S.api.customerSignOut(); S.user = null; S.authTab = 'login'; renderAccountTab(); toast('Vous êtes déconnecté(e)', 'info'); render(); break;
    default:
  }
});
document.addEventListener('submit', async (e) => {
  const f = e.target;
  if (f.id === 'co-form') { e.preventDefault(); submitOrder(f); }
  if (f.id === 'login-form' || f.id === 'signup-form') { e.preventDefault(); authSubmit(f); }
  if (['forgot-form', 'phone-form', 'otp-form', 'newpass-form'].includes(f.id)) { e.preventDefault(); authExtra(f); }
  if (f.id === 'queue-form') { e.preventDefault(); takeTicket(f); }
  if (f.id === 'loyal-form') { e.preventDefault(); const ph = String(new FormData(f).get('phone') || ''); if (!normalizePhone(ph)) return toast('Numéro invalide : 9 chiffres', 'error'); S.loyalPhone = normalizePhone(ph); store.set('ns-loyal-phone', S.loyalPhone); viewLoyalty(); }
  if (f.id === 'profile-form') {
    e.preventDefault(); const fd = new FormData(f); const raw = String(fd.get('phone') || '').trim(); const phone = raw ? normalizePhone(raw) : '';
    if (raw && !phone) return toast('Numéro de téléphone invalide', 'error');
    try { await S.api.updateProfile({ name: String(fd.get('name') || '').trim(), phone }); S.user = await S.api.customer(); renderAccountTab(); toast('Informations enregistrées', 'success'); } catch (err) { toast(errMsg(err), 'error'); }
  }
});
document.addEventListener('input', debounce((e) => {
  if (e.target.id === 'psearch') { S.q = e.target.value; refreshGrid(); return; }
  if (e.target.name === 'phone') setFieldError('#f-phone', '');
  if (e.target.name === 'name') setFieldError('#f-name', '');
  if (e.target.name === 'address') { S.co.address = e.target.value; setFieldError('#f-addr', ''); }
}, 50));
document.addEventListener('change', (e) => {
  if (e.target.dataset?.action === 'q-sound') { store.set('ns-q-sound', e.target.checked); toast(e.target.checked ? 'Son activé' : 'Son désactivé', 'info'); return; }
  if (e.target.name === 'payment') S.co.payment = e.target.value;
  if (e.target.name === 'mode') setMode(e.target.value);
  if (e.target.name === 'zone') { S.co.zone = e.target.value; updatePick(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeCart();
  if (e.key === 'Enter' && e.target.id === 'promo-in') { e.preventDefault(); applyPromo(); }
});
window.addEventListener('hashchange', () => { closeCart(); render(true); });
window.addEventListener('scroll', () => $('#top').classList.toggle('scrolled', scrollY > 8), { passive: true });
window.addEventListener('storage', (e) => { if (e.key === CART_KEY && S.cat) { cart = store.get(CART_KEY, []); renderCartBadge(); } });

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------
// ---------- Animation d'entrée ----------
function playIntro() {
  let seen = false; try { seen = sessionStorage.getItem('ns-intro') === '1'; sessionStorage.setItem('ns-intro', '1'); } catch { /* ignore */ }
  if (seen || matchMedia('(prefers-reduced-motion: reduce)').matches || location.hash.startsWith('#/suivi')) return;
  const name = 'Arrêt nekh soow'; let i = 0;
  const letters = name.split(' ').map((w, wi) => `<span style="display:inline-block;white-space:nowrap">${[...w].map((ch) => `<span class="${wi ? 'gold' : ''}" style="animation-delay:${1.15 + (i++) * 0.045}s">${ch}</span>`).join('')}</span>`).join(' ');
  const el = document.createElement('div'); el.id = 'intro'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<svg class="intro-milk" viewBox="0 0 1200 200" preserveAspectRatio="none"><path d="M0 40 Q150 0 300 40 T600 40 T900 40 T1200 40 V200 H0Z"/></svg><div class="intro-stage">
      <div class="intro-mark">
        <svg class="intro-ring" viewBox="0 0 228 228"><defs><linearGradient id="introGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4c66a"/><stop offset="1" stop-color="#d9951f"/></linearGradient></defs><circle cx="114" cy="114" r="103"/></svg>
        <div class="intro-logo"></div>
      </div>
      <div class="intro-title"><b>${letters}</b><div class="intro-line"></div><small>Le goût authentique du Sénégal</small></div>
    </div>
    <button type="button" class="intro-skip" data-action="skip-intro">Passer</button>`;
  document.body.appendChild(el); document.body.classList.add('intro-on');
  S.introTimer = setTimeout(endIntro, 2900);
}
function endIntro() { const el = $('#intro'); if (!el) return; clearTimeout(S.introTimer); el.classList.add('out'); document.body.classList.remove('intro-on'); setTimeout(() => el.remove(), 900); }

// ---------- Fidélité ----------
async function viewLoyalty() {
  const view = $('#view'); const s = settings();
  if (!s.loyalty_enabled || S.api.offline || typeof S.api.loyalty !== 'function') { view.innerHTML = `<div class="view"><div class="wrap"><div class="empty" style="padding-top:60px"><div class="big">${icon('gift')}</div><h3>Programme fidélité bientôt disponible</h3></div></div></div>`; return; }
  const phone = S.user?.phone || S.loyalPhone || store.get('ns-loyal-phone');
  const head = `<div class="page-head"><h1 class="page-title">Fidélité</h1><p>Gagnez <b>1 point par tranche de ${money(s.loyalty_rate || 100)}</b> sur chaque commande récupérée, puis échangez vos points contre des cadeaux.</p></div>`;
  const form = `<form id="loyal-form" class="card loyal-form" novalidate><label class="field" style="margin:0"><span>Votre numéro de téléphone</span><div class="input-group"><span>+221</span><input name="phone" type="tel" inputmode="tel" placeholder="77 123 45 67" value="${esc(fmtPhone(phone || ''))}" aria-label="Téléphone"></div></label><button class="btn" type="submit">Voir mes points</button></form>`;
  if (!phone) { view.innerHTML = `<div class="view"><div class="wrap account">${head}${form}<p class="hint" style="text-align:center;margin-top:10px">Ou <a href="#/compte">connectez-vous</a> pour retrouver vos points automatiquement.</p></div></div>`; return; }
  view.innerHTML = `<div class="view"><div class="wrap account">${head}<div class="spinner"></div></div></div>`;
  let l; try { l = await S.api.loyalty(phone); } catch (e) { toast(errMsg(e), 'error'); return; }
  if (!l?.ok) { view.innerHTML = `<div class="view"><div class="wrap account">${head}${form}<p class="promo-err">${esc(l?.message || '')}</p></div></div>`; return; }
  const next = l.rewards.find((r) => r.cost > l.points); const goal = next?.cost || l.rewards[l.rewards.length - 1]?.cost || 1;
  view.innerHTML = `<div class="view"><div class="wrap account">${head}
    <div class="loyal-hero"><small>Mes points · ${esc(fmtPhone(l.phone))}</small><div class="loyal-pts" data-to="${l.points}">0</div><span>points disponibles</span>
      <div class="loyal-bar"><i style="width:${Math.min(100, (l.points / goal) * 100)}%"></i></div>
      <p>${next ? `Encore <b>${next.cost - l.points} points</b> pour : ${esc(next.name)}` : l.rewards.length ? 'Bravo ! Vous pouvez échanger vos points en boutique.' : ''}</p></div>
    <div class="card"><h2 style="font-size:18px;margin-bottom:10px">Cadeaux à gagner</h2>
      ${l.rewards.map((r) => `<div class="reward ${l.points >= r.cost ? 'ok' : ''}">${icon('gift')}<div><b>${esc(r.name)}</b><small>${r.cost} points</small></div><span class="badge ${l.points >= r.cost ? 'st-prete' : ''}">${l.points >= r.cost ? 'Disponible' : `${r.cost - l.points} pts manquants`}</span></div>`).join('') || '<p class="hint">Aucun cadeau pour le moment.</p>'}
      <p class="hint" style="margin-top:10px">Pour recevoir un cadeau, présentez votre numéro lors du retrait : nous déduisons les points.</p></div>
    <div class="card"><p class="hint">${l.orders} commande(s) récupérée(s) · ${l.earned} points gagnés · ${l.spent} utilisés</p>
      ${l.history.length ? `<div style="margin-top:8px">${l.history.map((h) => `<div class="sum-line"><span>${esc(h.reward)}</span><b>-${h.cost} pts</b></div>`).join('')}</div>` : ''}
      ${S.user ? '' : `<p style="margin-top:10px"><button class="line-del" type="button" data-action="loyal-change">Changer de numéro</button></p>`}</div>
  </div></div>`;
  const el = $('.loyal-pts'); const to = l.points; const t0 = performance.now(); const tick = (t) => { const k = Math.min(1, (t - t0) / 900); el.textContent = Math.round(to * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
}

// ---------------------------------------------------------------------------
// Guichet : file d'attente virtuelle en boutique
// ---------------------------------------------------------------------------
const TICKET_KEY = 'ns-ticket';
const qHead = `<div class="page-head"><h1 class="page-title">Guichet</h1><p>Vous êtes à la boutique ? Prenez votre ticket depuis votre téléphone, suivez votre tour et sachez combien de personnes sont devant vous.</p></div>`;
const cartItems = () => cartLines().map((l) => ({ format_id: l.fid, qty: l.qty }));
const qItemsHtml = (items, total) => `<div class="q-order">${items.map((i) => `<div class="sum-line"><span>${i.qty} × ${esc(i.product)} <small>(${esc(i.format)})</small></span><b>${money(i.price * i.qty)}</b></div>`).join('')}<div class="sum-line q-total"><span>Total à payer au guichet</span><b>${money(total)}</b></div></div>`;
function qOrderBox(q) {
  if (!['attente', 'appele'].includes(q.status)) return q.items?.length ? `<div class="card q-card"><h2 class="q-title">${icon('bag')} Ma commande</h2>${qItemsHtml(q.items, q.total)}</div>` : '';
  const has = q.items?.length; const inCart = cartLines().length;
  return `<div class="card q-card"><h2 class="q-title">${icon('bag')} Ma commande</h2>
    ${has ? `${qItemsHtml(q.items, q.total)}<p class="hint">Nous la préparons pendant que vous attendez.</p>` : '<p class="hint">Ajoutez vos produits à votre ticket : nous les préparons pendant que vous attendez.</p>'}
    <p class="q-actions">${inCart ? `<button class="btn" type="button" data-action="queue-items">${icon('plus')} ${has ? 'Remplacer par mon panier' : 'Ajouter mon panier'} (${cartCount()} article${cartCount() > 1 ? 's' : ''})</button>` : ''}
      <a class="btn ${inCart ? 'btn-light' : ''}" href="#/menu">${icon('menu')} ${has || inCart ? 'Modifier mes produits' : 'Choisir mes produits'}</a></p></div>`;
}
const qWait = (n, min) => (n ? `environ ${n * min} min` : 'aucune attente');
function qAlert() {
  if (store.get('ns-q-sound', true) === false) return;
  try { navigator.vibrate?.([300, 120, 300, 120, 500]); } catch { /* ignore */ }
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.28, 0.56].forEach((t, i) => { const o = ctx.createOscillator(); const g = ctx.createGain(); o.frequency.value = i === 2 ? 1046 : 784; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.25); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.26); });
  } catch { /* ignore */ }
}
function qTicketHtml(q, saved) {
  const st = q.status;
  const total = Math.max(saved.ahead0 || 0, q.ahead, 1); const pct = st === 'attente' ? Math.round(((total - q.ahead) / total) * 100) : 100;
  const msg = {
    attente: q.ahead ? `<b>${q.ahead}</b> ${q.ahead > 1 ? 'personnes sont' : 'personne est'} devant vous` : '<b>Vous êtes le prochain</b>, préparez-vous',
    appele: '<b>C’est votre tour !</b> Présentez-vous au guichet',
    servi: 'Merci et bonne dégustation',
    absent: 'Votre numéro est passé pendant votre absence',
    annule: 'Vous avez quitté la file',
  }[st];
  return `<div class="q-ticket q-${st}">
      <small>Votre ticket</small>
      <div class="q-num"><span>N°</span>${q.number}</div>
      <div class="q-name">${esc(q.name)}</div>
      <div class="q-msg">${msg}</div>
      ${st === 'attente' ? `<div class="q-bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>` : ''}
    </div>
    <div class="q-board">
      <div><small>Numéro appelé</small><b>${q.serving ? `N° ${q.serving}` : '–'}</b></div>
      <div><small>En attente</small><b>${q.waiting}</b></div>
      <div><small>Votre attente</small><b>${st === 'attente' ? qWait(q.ahead + 1, q.minutes) : '–'}</b></div>
    </div>
    ${qOrderBox(q)}
    ${['attente', 'appele'].includes(st) ? `<p class="hint q-hint">${icon('bell')} Cette page se met à jour toute seule. Gardez-la ouverte : votre téléphone sonnera et vibrera quand ce sera votre tour.</p>` : ''}
    <p class="q-actions">${st === 'attente' ? '<button class="btn btn-light" type="button" data-action="queue-leave">Quitter la file</button>' : ''}
      ${['servi', 'absent', 'annule'].includes(st) ? '<button class="btn" type="button" data-action="queue-new">Prendre un nouveau ticket</button>' : ''}</p>`;
}
async function viewQueue() {
  const view = $('#view');
  if (S.api.offline || typeof S.api.queueBoard !== 'function') { view.innerHTML = `<div class="view"><div class="wrap account">${qHead}<div class="empty"><div class="big">${icon('users')}</div><h3>Le guichet en ligne arrive bientôt</h3></div></div></div>`; return; }
  const saved = store.get(TICKET_KEY);
  if (saved?.token && saved.day === dakarNow().day) {
    view.innerHTML = `<div class="view"><div class="wrap account">${qHead}<div id="q-live"><div class="spinner"></div></div></div></div>`;
    const tick = async () => {
      let q; try { q = await S.api.queueTicket(saved.token); } catch { return; }
      if (route().name !== 'guichet') return;
      if (!q) { store.del(TICKET_KEY); return viewQueue(); }
      const was = S.qLast; S.qLast = q;
      if (was && q.status === 'appele' && (was.status !== 'appele' || was.called_at !== q.called_at)) { qAlert(); toast(`N° ${q.number} : c’est votre tour !`, 'success', 6000); }
      const key = JSON.stringify(q); if (key === S.qKey) return; S.qKey = key;
      const box = $('#q-live'); if (box) box.innerHTML = qTicketHtml(q, saved);
      document.title = q.status === 'appele' ? `C’est votre tour · N° ${q.number}` : `Guichet · N° ${q.number}`;
    };
    S.qKey = ''; S.qLast = null; await tick();
    S.timers.push(setInterval(tick, 4000));
    return;
  }
  if (saved) store.del(TICKET_KEY);
  view.innerHTML = `<div class="view"><div class="wrap account">${qHead}<div class="spinner"></div></div></div>`;
  let b; try { b = await S.api.queueBoard(); } catch { b = null; }
  if (route().name !== 'guichet') return;
  const st = openState(settings());
  const closed = !b || b.enabled === false || !st.open;
  const why = !b ? 'Le guichet en ligne arrive bientôt' : b.enabled === false ? 'Le guichet en ligne est fermé pour le moment' : `La boutique est fermée${st.next ? ` · réouverture ${esc(st.next)}` : ''}`;
  const u = S.user || {}; const me = { ...store.get('ns-q-me', {}), ...store.get(ME_KEY, {}) };
  view.innerHTML = `<div class="view"><div class="wrap account">${qHead}
    ${b ? `<div class="q-board"><div><small>Numéro appelé</small><b>${b.serving ? `N° ${b.serving}` : '–'}</b></div><div><small>En attente</small><b>${b.waiting}</b></div><div><small>Attente estimée</small><b>${qWait(b.waiting, b.minutes)}</b></div></div>` : ''}
    ${closed ? `<div class="empty"><div class="big">${icon('clock')}</div><h3>${why}</h3><p>Vous pouvez toujours <a href="#/menu">commander en ligne</a>.</p></div>`
    : `<form id="queue-form" class="card" novalidate>
      <h2 class="q-title">${icon('users')} Prendre mon ticket</h2>
      <label class="field"><span>Votre prénom</span><input class="input" name="name" autocomplete="given-name" maxlength="40" required value="${esc(u.name || me.name || '')}"></label>
      <label class="field"><span>Téléphone <small>(facultatif)</small></span><div class="input-group"><span>+221</span><input name="phone" type="tel" inputmode="tel" placeholder="77 123 45 67" value="${esc(fmtPhone(u.phone || me.phone || ''))}"></div><small class="hint">Pour retrouver votre ticket si vous changez de téléphone.</small></label>
      ${cartLines().length ? `<div class="q-attach"><label class="switch"><input type="checkbox" name="attach" checked> Joindre ma commande au ticket</label>${qItemsHtml(cartLines().map((l) => ({ product: l.p.name, format: l.f.name, price: l.f.price, qty: l.qty })), cartTotal())}</div>`
        : `<p class="hint q-attach">Vous pouvez aussi <a href="#/menu">choisir vos produits</a> avant : ils seront joints à votre ticket et préparés pendant votre attente.</p>`}
      <button class="btn btn-block" type="submit">Prendre mon ticket</button></form>`}
  </div></div>`;
}
async function takeTicket(f) {
  const fd = new FormData(f); const name = String(fd.get('name') || '').trim(); const phone = String(fd.get('phone') || '').trim();
  if (name.length < 2) return toast('Indiquez votre prénom', 'error');
  if (phone && !normalizePhone(phone)) return toast('Numéro invalide : 9 chiffres', 'error');
  const btn = f.querySelector('[type=submit]'); btn.classList.add('is-loading'); btn.disabled = true;
  try {
    const items = fd.get('attach') ? cartItems() : [];
    const q = await S.api.queueTake(name, phone, items);
    if (items.length) { cart = []; saveCart(); renderCart(); }
    store.set(TICKET_KEY, { token: q.token, day: q.day, ahead0: q.ahead }); store.set('ns-q-me', { name, phone });
    try { new (window.AudioContext || window.webkitAudioContext)().resume(); } catch { /* débloque le son sur mobile */ }
    toast(`Ticket N° ${q.number} pris`, 'success'); viewQueue();
  } catch (e) { toast(errMsg(e), 'error'); btn.classList.remove('is-loading'); btn.disabled = false; }
}

// ---------------------------------------------------------------------------
// Paramètres : page client, ou back-office direct pour le propriétaire
// ---------------------------------------------------------------------------
const OWNER_KEY = 'ns-owner';
async function updateGear() {
  let owner = false;
  try { owner = !!S.user && (await S.api.isAdmin?.()) === true; } catch { owner = false; }
  if (owner) store.set(OWNER_KEY, 1);
  owner ||= !!store.get(OWNER_KEY);
  $$('.nav-admin').forEach((a) => { a.href = owner ? 'admin.html' : '#/parametres'; a.title = owner ? 'Back-office' : 'Paramètres'; a.setAttribute('aria-label', a.title); });
}
function viewSettings() {
  const s = settings(); const me = store.get(ME_KEY, null); const u = S.user;
  const sound = store.get('ns-q-sound', true);
  const row = (href, ic, t, sub, ext) => `<a class="card set-row" href="${href}"${ext ? ' target="_blank" rel="noopener"' : ''}>${icon(ic)}<div><b>${t}</b><small>${sub}</small></div>${icon('arrow')}</a>`;
  return `<div class="view"><div class="wrap account">
    <div class="page-head"><h1 class="page-title">Paramètres</h1><p>Votre compte, vos préférences et vos données sur cet appareil.</p></div>
    <h2 class="sec-title">${icon('user')} Mon compte</h2>
    ${row('#/compte', 'user', u ? `Connecté : ${esc(u.name || u.email)}` : 'Se connecter ou créer un compte', u ? 'Modifier mes informations, me déconnecter' : 'Facultatif : retrouvez vos commandes sur tous vos appareils')}
    ${s.loyalty_enabled ? row('#/fidelite', 'gift', 'Mes points fidélité', 'Voir mes points et mes cadeaux') : ''}
    ${row('#/mes-commandes', 'receipt', 'Mes commandes', 'Panier et suivi des commandes')}
    <h2 class="sec-title">${icon('bell')} Préférences</h2>
    <div class="card set-card"><label class="switch"><input type="checkbox" data-action="q-sound" ${sound ? 'checked' : ''}> Son et vibration quand mon tour arrive au guichet</label></div>
    <h2 class="sec-title">${icon('lock')} Mes données</h2>
    <div class="card set-card">
      ${me ? `<p>Informations enregistrées pour aller plus vite : <b>${esc(me.name || '')}</b>${me.phone ? ` · ${esc(fmtPhone(me.phone))}` : ''}</p>` : '<p class="hint">Aucune information personnelle enregistrée sur cet appareil.</p>'}
      <p class="hint">Votre panier, vos tickets du guichet et vos commandes récentes restent seulement sur cet appareil.</p>
      <button class="btn btn-light btn-sm" type="button" data-action="forget-all">${icon('trash')} Effacer mes données de cet appareil</button>
    </div>
    <h2 class="sec-title">${icon('phone')} Aide</h2>
    ${row(waLink(s.whatsapp, `Bonjour ${s.shop_name}, `), 'wa', 'Nous écrire sur WhatsApp', fmtPhone(s.phone), true)}
    ${row('#/contact', 'pin', 'Adresse et horaires', esc(s.address))}
    ${row('#/confidentialite', 'note', 'Confidentialité', 'Comment vos données sont utilisées')}
    <p class="set-owner"><a href="admin.html">Espace propriétaire</a></p>
  </div></div>`;
}

async function boot() {
  playIntro();
  $('#year').textContent = new Date().getFullYear();
  if (IS_DEMO) $('#demo').hidden = false;
  document.body.classList.add('shop');
  if (['home', 'menu', ''].includes(route().name)) $('#view').innerHTML = `<div class="wrap" style="padding-top:30px">${skeletonGrid(3)}</div>`;
  try {
    S.api = await getApi();
    [S.cat, , S.user] = await Promise.all([S.api.getCatalog(), refreshLoad(), S.api.customer().catch(() => null)]);
    S.api.onAuth?.(async (evt) => { S.user = await S.api.customer().catch(() => null); renderAccountTab(); updateGear(); if (evt === 'PASSWORD_RECOVERY') location.hash = '#/nouveau-mdp'; });
  } catch (e) {
    $('#view').innerHTML = `<div class="wrap"><div class="empty" style="padding-top:60px"><div class="big">${icon('wifi-off')}</div><h3>Impossible de charger la boutique</h3><p>${esc(errMsg(e))}</p><p style="margin-top:16px"><button class="btn" type="button" data-action="reload">Réessayer</button></p></div></div>`;
    return;
  }
  if (AUTH_RET.any) {
    history.replaceState(null, '', SITE_BASE() + (AUTH_RET.recovery ? '#/nouveau-mdp' : '#/compte'));
    if (AUTH_RET.err) setTimeout(() => toast(decodeURIComponent(AUTH_RET.err.replace(/\+/g, ' ')), 'error', 5000), 300);
    else if (S.user && !AUTH_RET.recovery) setTimeout(() => toast('Vous êtes connecté(e)', 'success'), 300);
  }
  const s = settings();
  const ann = $('#announce');
  if (!s.accepting_orders) { ann.hidden = false; ann.classList.add('closed'); ann.textContent = s.announcement || 'Les commandes en ligne sont momentanément suspendues.'; }
  else if (s.announcement) { ann.hidden = false; ann.textContent = s.announcement; }
  $('#foot-addr').textContent = `${s.address} · ${fmtPhone(s.phone)}`;
  try { if (!sessionStorage.getItem('ns-visit') && S.api.trackVisit) { let v = store.get('ns-visitor'); if (!v) { v = uid(); store.set('ns-visitor', v); } sessionStorage.setItem('ns-visit', '1'); S.api.trackVisit(v).catch(() => {}); } } catch { /* ignore */ }
  $('#wa-float').href = waLink(s.whatsapp, `Bonjour ${s.shop_name}, `);
  sanitizeCart(); renderCartBadge(); renderAccountTab(); render(); updateGear();
  // Rafraîchit le catalogue quand l'onglet redevient visible (prix / stock à jour)
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible') return;
    try { S.cat = await S.api.getCatalog(); await refreshLoad(); sanitizeCart(); if (route().name !== 'suivi') render(); } catch { /* ignore */ }
  });
}
boot();
