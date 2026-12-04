// Mode démonstration : reproduit fidèlement les règles de la base Supabase
// (validation, capacité des créneaux, stock, garde-fous) dans le navigateur.
// Les données restent sur cet appareil. Identifiants back-office : demo / demo
import { openState, addDays, dakarNow, normalizePhone, slotMinutes, store, uid, weekday } from './util.js';

const KEY = 'ns-demo-v1';
const AUTH = 'ns-demo-auth';
const fail = (code, msg) => { throw new Error(`NS_${code}: ${msg}`); };
const clone = (x) => JSON.parse(JSON.stringify(x));

function seed() {
  const P = (name, description, category, emoji, image_url, popular, formats) => ({
    id: uid(), name, description, category, emoji, image_url, popular, active: true, position: 0,
    formats: formats.map(([n, price], i) => ({ id: uid(), name: n, price, stock: null, active: true, position: i })),
  });
  const products = [
    P('Soow Piir', 'Lait caillé de vache sucré, recette traditionnelle, servi bien frais.', 'SOOW', '🥛', 'assets/img/soow-piir.webp', true, [['Petit pot', 500], ['Grand pot', 2000]]),
    P('Thiakry ak Soow', 'Perles de mil nappées de lait caillé sucré et onctueux.', 'THIAKRY', '🍚', 'assets/img/thiakry-ak-soow.webp', true, [['Petit pot', 1000], ['Grand pot', 2000]]),
    P('Thiakry', 'Semoule de mil travaillée à la main, crème légère et raisins secs.', 'THIAKRY', '🍚', 'assets/img/thiakry.webp', true, [['Petit pot', 1000], ['Grand pot', 2000]]),
    P('Ngallakh', 'Bouillie de mil au pain de singe (bouye) et à la pâte d’arachide.', 'NGALLAKH', '🥜', 'assets/img/ngallakh.webp', false, [['Gobelet', 700], ['Grand pot', 2000]]),
    P('Lakh Soow', 'Bouillie de mil sucrée accompagnée de lait caillé.', 'LAKH', '🌾', 'assets/img/lakh-soow.webp', false, [['Gobelet', 500], ['Grand pot', 1500]]),
    P('Yaourt maison', 'Yaourt nature onctueux, fabriqué sur place chaque matin.', 'YAOURT', '🥛', null, true, [['Petit pot', 750], ['Grand pot', 1500]]),
  ].map((p, i) => ({ ...p, position: i + 1 }));

  const settings = {
    id: 1, shop_name: 'Arrêt nekh soow',
    tagline: 'Vos spécialités sénégalaises, prêtes à l’heure que vous choisissez.',
    story: 'Arrêt nekh soow vous propose les saveurs traditionnelles du Sénégal, préparées chaque jour avec soin à Thiès Mbour 3.',
    phone: '705704121', whatsapp: '221705704121', address: 'Thiès Mbour 3, Sénégal',
    maps_url: 'https://www.google.com/maps/search/?api=1&query=Mbour+3+Thi%C3%A8s+S%C3%A9n%C3%A9gal',
    opening_hours: 'Tous les jours · 10h – 22h', announcement: '', accepting_orders: true,
    slot_times: ['10:00', '11:00', '12:00', '13:00', '16:00', '17:00', '20:00', '21:00'],
    slot_capacity: 5, lead_minutes: 30, days_ahead: 4, closed_weekdays: [], updated_at: new Date().toISOString(),
    wave_link: 'https://pay.wave.com/m/M_sn_Rb6z4J8BYSDP/c/sn/', orange_money_link: '', delivery_enabled: true,
    delivery_info: 'Livraison à domicile : le livreur vous appelle avant d’arriver.', delivery_min_order: 0,
  };
  const zones = [['Mbour 3 et environs', 500], ['Thiès ville', 1000], ['Périphérie de Thiès', 1500]].map(([name, fee], i) => ({ id: uid(), name, fee, active: true, position: i + 1 }));

  // Historique fictif sur 21 jours pour que le tableau de bord soit parlant.
  const names = ['Awa Diop', 'Moussa Ndiaye', 'Fatou Sarr', 'Ibrahima Fall', 'Mariama Ba', 'Cheikh Sy', 'Aminata Faye', 'Ousmane Gueye', 'Khady Ndour', 'Mamadou Sow', 'Ndeye Kane', 'Abdou Diallo', 'Seynabou Mbaye', 'Pape Cissé'];
  const notes = ['', '', '', 'Bien frais svp', 'Sans raisins secs si possible', '', 'Je passe en voiture', ''];
  let r = 7; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const today = dakarNow().day; const orders = []; let seq = 1001;
  for (let d = -20; d <= 1; d++) {
    const day = addDays(today, d);
    const n = d === 1 ? 4 : d === 0 ? 9 : 3 + Math.floor(rnd() * 7) + (weekday(day) === 0 ? 4 : 0);
    for (let k = 0; k < n; k++) {
      const slot = pick(settings.slot_times);
      const lines = []; const nl = 1 + Math.floor(rnd() * 3);
      for (let j = 0; j < nl; j++) {
        const p = pick(products); const f = pick(p.formats);
        if (lines.find((l) => l.format_id === f.id)) continue;
        lines.push({ id: uid(), product_id: p.id, format_id: f.id, product_name: p.name, format_name: f.name, unit_price: f.price, qty: 1 + Math.floor(rnd() * 3) });
      }
      let status = 'recuperee';
      if (d < 0) status = rnd() < 0.08 ? 'annulee' : 'recuperee';
      else if (d === 0) status = slotMinutes(slot) < dakarNow().minutes ? (rnd() < 0.85 ? 'recuperee' : 'prete') : pick(['nouvelle', 'confirmee', 'preparation', 'prete', 'confirmee']);
      else status = pick(['nouvelle', 'confirmee']);
      const created = new Date(`${addDays(day, d > 0 ? -1 : 0)}T${String(8 + Math.floor(rnd() * 3)).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}:00Z`);
      const name = pick(names); const deliv = rnd() < 0.3; const zone = pick(zones);
      orders.push({
        fulfillment: deliv ? 'livraison' : 'retrait', delivery_zone: deliv ? zone.name : '', delivery_fee: deliv ? zone.fee : 0,
        delivery_address: deliv ? pick(['Cité Lamy, villa 12', 'Mbour 3, près de la mosquée', 'Randoulène nord', 'Grand Thiès, rue 4']) : '', payment_ref: '', user_id: null,
        id: uid(), number: `NS-${addDays(day, d > 0 ? -1 : 0).slice(2).replace(/-/g, '')}-${seq++}`, tracking_token: uid(),
        customer_name: name, phone: `7${pick(['0', '6', '7', '8'])}${String(Math.floor(rnd() * 1e7)).padStart(7, '0')}`,
        note: pick(notes), pickup_day: day, pickup_slot: slot, status,
        total: lines.reduce((a, l) => a + l.unit_price * l.qty, 0) + (deliv ? zone.fee : 0), items_count: lines.reduce((a, l) => a + l.qty, 0),
        paid: status === 'recuperee', payment_method: pick(['retrait', 'retrait', 'wave', 'orange_money']), admin_note: '',
        created_at: created.toISOString(), updated_at: created.toISOString(), items: lines,
        history: [{ status: 'nouvelle', changed_at: created.toISOString() }, ...(status !== 'nouvelle' ? [{ status, changed_at: created.toISOString() }] : [])],
      });
    }
  }
  settings.promos_enabled = true; settings.loyalty_enabled = true; settings.loyalty_rate = 100; settings.auto_hours = false; settings.queue_enabled = true; settings.queue_minutes = 3;
  settings.hours = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, ['10:00', '22:00']]));
  const rewards = [{ id: uid(), name: 'Petit pot de Soow Piir offert', cost: 50, active: true }, { id: uid(), name: 'Grand pot au choix offert', cost: 150, active: true }];
  const visits = []; for (let d = -29; d <= 0; d++) { const n = 8 + Math.floor(rnd() * 25); for (let k = 0; k < n; k++) visits.push({ day: addDays(today, d), visitor: uid(), user_id: rnd() < 0.2 ? uid() : null, hits: 1 + Math.floor(rnd() * 4) }); }
  const promos = [
    { id: uid(), code: 'BIENVENUE10', kind: 'percent', value: 10, min_order: 2000, max_uses: null, used_count: 3, starts_on: null, ends_on: null, active: true, description: 'Bienvenue : -10 % dès 2 000 FCFA', created_at: new Date().toISOString() },
    { id: uid(), code: 'TABASKI', kind: 'amount', value: 500, min_order: 0, max_uses: 50, used_count: 12, starts_on: null, ends_on: null, active: false, description: 'Fête : -500 FCFA', created_at: new Date().toISOString() },
  ];
  products[0].formats[1].compare_price = 2500;
  return { settings, products, zones, promos, rewards, visits, redemptions: [], queue: [], closedDates: [], closedSlots: [], orders, seq };
}

function promoCalc(db, code, sub) {
  const c = String(code || '').trim().toUpperCase(); const t = dakarNow().day;
  if (!c) return { ok: false, message: 'Saisissez un code' };
  if (db.settings.promos_enabled === false) return { ok: false, message: 'Les codes promo ne sont pas disponibles en ce moment' };
  const p = db.promos.find((x) => x.code === c);
  if (!p || !p.active) return { ok: false, message: 'Ce code promo n’existe pas ou n’est plus actif' };
  if (p.starts_on && t < p.starts_on) return { ok: false, message: 'Ce code promo n’est pas encore valable' };
  if (p.ends_on && t > p.ends_on) return { ok: false, message: 'Ce code promo a expiré' };
  if (p.max_uses != null && p.used_count >= p.max_uses) return { ok: false, message: 'Ce code promo a atteint sa limite d’utilisation' };
  if (sub < p.min_order) return { ok: false, message: `Ce code est valable dès ${p.min_order.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} FCFA d’achat` };
  const discount = p.kind === 'percent' ? Math.floor((sub * p.value) / 100) : Math.min(p.value, sub);
  return { ok: true, code: p.code, discount, kind: p.kind, value: p.value, label: p.kind === 'percent' ? `-${p.value} %` : `-${p.value} FCFA` };
}

export function createDemoApi() {
  let db = store.get(KEY);
  if (!db || !db.settings || !db.zones || !db.promos || !db.rewards) { db = seed(); store.set(KEY, db); }
  const CUST = 'ns-demo-customer';
  const listeners = new Set();
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('ns-demo') : null;
  const save = (evt) => {
    if (!store.set(KEY, db)) fail('STOCKAGE', 'Espace de stockage du navigateur plein');
    if (evt) { bc?.postMessage(evt); listeners.forEach((cb) => cb(evt.type, evt.order)); }
  };
  const reload = () => { db = store.get(KEY) || db; };
  bc?.addEventListener('message', (e) => { reload(); listeners.forEach((cb) => cb(e.data.type, e.data.order)); });
  const delay = (v) => new Promise((res) => setTimeout(() => res(clone(v)), 120));
  const needAdmin = () => { if (!store.get(AUTH)) fail('AUTH', 'Session expirée, reconnectez-vous'); };
  const qLines = (items) => { let total = 0; const out = (items || []).filter((it) => it.qty > 0).map((it) => {
    const p = db.products.find((x) => x.active && x.formats.some((f) => f.id === it.format_id && f.active)); if (!p) fail('PRODUIT', 'Un produit n’est plus disponible, mettez à jour votre panier');
    const f = p.formats.find((x) => x.id === it.format_id); const qty = Math.min(99, it.qty); total += f.price * qty; return { format_id: f.id, product: p.name, format: f.name, price: f.price, qty }; });
    return { items: out, total }; };
  const qToday = () => (db.queue || []).filter((q) => q.day === dakarNow().day);
  const qServing = (t) => t.filter((q) => q.called_at).sort((a, b) => (a.called_at < b.called_at ? 1 : -1))[0]?.number ?? null;
  const load = () => db.orders.filter((o) => o.status !== 'annulee').reduce((acc, o) => {
    const k = `${o.pickup_day} ${o.pickup_slot}`; acc[k] = (acc[k] || 0) + 1; return acc;
  }, {});

  return {
    demo: true,
    async getCatalog() {
      reload();
      const products = db.products.filter((p) => p.active).map((p) => ({ ...p, formats: p.formats.filter((f) => f.active) }));
      return delay({ settings: db.settings, products, closedDates: db.closedDates, closedSlots: db.closedSlots, zones: db.zones.filter((z) => z.active) });
    },
    async getSlotLoad(from, to) {
      reload();
      return delay(Object.entries(load()).map(([k, booked]) => { const [day, slot] = k.split(' '); return { day, slot, booked }; })
        .filter((l) => l.day >= from && l.day <= to));
    },
    async placeOrder(o) {
      reload();
      const s = db.settings; const now = dakarNow();
      if (!s.accepting_orders) fail('FERME', 'Les commandes sont momentanément suspendues');
      if (!openState(s).open) fail('FERME', 'La boutique est fermée en ce moment, revenez pendant nos horaires d’ouverture');
      const name = String(o.name || '').trim();
      if (name.length < 2 || name.length > 80) fail('NOM', 'Indiquez votre nom');
      const phone = normalizePhone(o.phone); if (!phone) fail('TEL', 'Numéro de téléphone sénégalais invalide');
      if (o.day < now.day || o.day >= addDays(now.day, s.days_ahead)) fail('JOUR', 'Ce jour n’est pas ouvert à la commande');
      if (s.closed_weekdays.includes(weekday(o.day)) || db.closedDates.some((c) => c.day === o.day)) fail('JOUR', 'Nous sommes fermés ce jour-là');
      if (!s.slot_times.includes(o.slot) || db.closedSlots.some((c) => c.day === o.day && c.slot === o.slot)) fail('CRENEAU', 'Ce créneau n’est pas disponible');
      if (o.day === now.day && slotMinutes(o.slot) < now.minutes + s.lead_minutes) fail('CRENEAU', 'Ce créneau est trop proche, choisissez-en un plus tard');
      if ((load()[`${o.day} ${o.slot}`] || 0) >= s.slot_capacity) fail('COMPLET', 'Ce créneau vient d’être complet, choisissez-en un autre');
      const recent = db.orders.filter((x) => x.phone === phone && x.status !== 'annulee' && Date.now() - new Date(x.created_at) < 36e5).length;
      if (recent >= 4) fail('LIMITE', 'Trop de commandes récentes avec ce numéro, contactez-nous sur WhatsApp');
      if (!o.items?.length) fail('PANIER', 'Votre panier est vide');
      let zone = null;
      if (o.fulfillment === 'livraison') {
        if (!s.delivery_enabled) fail('LIVRAISON', 'La livraison à domicile est momentanément indisponible');
        zone = db.zones.find((z) => z.id === o.zone && z.active); if (!zone) fail('ZONE', 'Choisissez votre zone de livraison');
        if (String(o.address || '').trim().length < 5) fail('ADRESSE', 'Indiquez votre adresse de livraison');
      }
      const items = o.items.map((it) => {
        const p = db.products.find((x) => x.active && x.formats.some((f) => f.id === it.format_id && f.active));
        if (!p) fail('PRODUIT', 'Un produit de votre panier n’est plus disponible');
        const f = p.formats.find((x) => x.id === it.format_id);
        if (!(it.qty >= 1 && it.qty <= 99)) fail('QTE', 'Quantité invalide');
        if (f.stock != null && f.stock < it.qty) fail('STOCK', `Stock insuffisant pour ${p.name} (${f.name}) : il en reste ${f.stock}`);
        return { p, f, qty: it.qty };
      });
      const sub = items.reduce((a, i) => a + i.f.price * i.qty, 0);
      let promo = null;
      if (o.promo) { promo = promoCalc(db, o.promo, sub); if (!promo.ok) fail('PROMO', promo.message); db.promos.find((x) => x.code === promo.code).used_count++; }
      items.forEach(({ f, qty }) => { if (f.stock != null) f.stock -= qty; });
      const created = new Date().toISOString();
      const order = {
        id: uid(), number: `NS-${now.day.slice(2).replace(/-/g, '')}-${db.seq++}`, tracking_token: uid(),
        customer_name: name, phone, note: String(o.note || '').trim().slice(0, 500), pickup_day: o.day, pickup_slot: o.slot,
        fulfillment: zone ? 'livraison' : 'retrait', delivery_zone: zone?.name || '', delivery_fee: zone?.fee || 0,
        delivery_address: zone ? String(o.address).trim().slice(0, 300) : '', payment_ref: '', user_id: store.get(CUST)?.id || null,
        promo_code: promo?.code || '', discount: promo?.discount || 0,
        status: 'nouvelle', total: sub - (promo?.discount || 0) + (zone?.fee || 0), items_count: items.reduce((a, i) => a + i.qty, 0),
        paid: false, payment_method: o.payment || 'retrait', admin_note: '', created_at: created, updated_at: created,
        items: items.map(({ p, f, qty }) => ({ id: uid(), product_id: p.id, format_id: f.id, product_name: p.name, format_name: f.name, unit_price: f.price, qty })),
        history: [{ status: 'nouvelle', changed_at: created }],
      };
      db.orders.push(order); save({ type: 'INSERT', order });
      return delay({ number: order.number, token: order.tracking_token, total: order.total });
    },
    async loyalty(phone) {
      reload(); const p = normalizePhone(phone); if (!p) return delay({ ok: false, message: 'Numéro de téléphone invalide' });
      const rate = db.settings.loyalty_rate || 100; const done = db.orders.filter((o) => o.phone === p && o.status === 'recuperee');
      const earned = done.reduce((a, o) => a + Math.floor(o.total / rate), 0); const hist = db.redemptions.filter((r) => r.phone === p); const spent = hist.reduce((a, r) => a + r.cost, 0);
      return delay({ ok: true, phone: p, earned, spent, points: earned - spent, orders: done.length, rate, rewards: db.rewards.filter((r) => r.active).sort((a, b) => a.cost - b.cost), history: hist.map((r) => ({ reward: r.reward_name, cost: r.cost, at: r.created_at })) });
    },
    async trackVisit(v) { reload(); const day = dakarNow().day; const x = db.visits.find((y) => y.day === day && y.visitor === v); if (x) x.hits++; else db.visits.push({ day, visitor: v, user_id: store.get(CUST)?.id || null, hits: 1 }); save(); },
    async queueBoard() { reload(); const t = qToday(); return delay({ enabled: db.settings.queue_enabled !== false, minutes: db.settings.queue_minutes || 3, waiting: t.filter((q) => q.status === 'attente').length, serving: qServing(t) }); },
    async queueTicket(token) { reload(); const q = (db.queue || []).find((x) => x.token === token); if (!q) return null; const t = (db.queue || []).filter((x) => x.day === q.day);
      return delay({ token: q.token, number: q.number, name: q.name, status: q.status, day: q.day, ahead: q.status === 'attente' ? t.filter((x) => x.status === 'attente' && x.number < q.number).length : 0, waiting: t.filter((x) => x.status === 'attente').length, serving: qServing(t), minutes: db.settings.queue_minutes || 3, created_at: q.created_at, called_at: q.called_at, items: q.items || [], total: q.total || 0 }); },
    async queueTake(name, phone, items) {
      reload(); db.queue ||= []; const admin = !!store.get(AUTH);
      if (db.settings.queue_enabled === false && !admin) fail('GUICHET', 'Le guichet en ligne est fermé pour le moment');
      if (!admin && !openState(db.settings).open) fail('FERME', 'La boutique est fermée en ce moment, revenez pendant nos horaires d’ouverture');
      const n = String(name || '').trim().slice(0, 40); if (n.length < 2) fail('NOM', 'Indiquez votre prénom');
      let ph = null; if (String(phone || '').trim()) { ph = normalizePhone(phone); if (!ph) fail('TEL', 'Numéro de téléphone invalide'); }
      const L = qLines(items); const t = qToday(); const ex = ph && t.find((q) => q.phone === ph && ['attente', 'appele'].includes(q.status)); if (ex) { if (L.items.length) { ex.items = L.items; ex.total = L.total; save(); } return this.queueTicket(ex.token); }
      const q = { id: uid(), token: uid(), day: dakarNow().day, number: t.reduce((m, x) => Math.max(m, x.number), 0) + 1, name: n, phone: ph, status: 'attente', created_at: new Date().toISOString(), called_at: null, done_at: null, items: L.items, total: L.total };
      db.queue.push(q); save(); return this.queueTicket(q.token);
    },
    async queueSetItems(token, items) { reload(); const q = (db.queue || []).find((x) => x.token === token && ['attente', 'appele'].includes(x.status)); if (!q) fail('TICKET', 'Ce ticket est terminé, prenez un nouveau ticket'); const L = qLines(items); q.items = L.items; q.total = L.total; save(); return this.queueTicket(token); },
    async queueCancel(token) { reload(); const q = (db.queue || []).find((x) => x.token === token && x.status === 'attente'); if (q) { q.status = 'annule'; q.done_at = new Date().toISOString(); save(); } return this.queueTicket(token); },
    async queueList(day) { needAdmin(); reload(); return delay((db.queue || []).filter((q) => q.day === day).sort((a, b) => a.number - b.number).map(({ token, ...q }) => q)); },
    async queueNext() { needAdmin(); reload(); const now = new Date().toISOString(); const t = qToday(); t.filter((q) => q.status === 'appele').forEach((q) => { q.status = 'servi'; q.done_at = now; });
      const nx = t.filter((q) => q.status === 'attente').sort((a, b) => a.number - b.number)[0]; if (nx) { nx.status = 'appele'; nx.called_at = now; } save(); return delay(nx || null); },
    async queueSet(id, patch) { needAdmin(); reload(); Object.assign((db.queue || []).find((q) => q.id === id), patch); save(); },
    async listVisits(from) { needAdmin(); reload(); return delay(db.visits.filter((v) => v.day >= from)); },
    async listRewards() { needAdmin(); reload(); return delay(db.rewards); },
    async saveReward(r) { needAdmin(); reload(); if (r.id) Object.assign(db.rewards.find((x) => x.id === r.id), r); else db.rewards.push({ ...r, id: uid() }); save(); },
    async deleteReward(id) { needAdmin(); reload(); db.rewards = db.rewards.filter((x) => x.id !== id); save(); },
    async redeem(phone, rid) { needAdmin(); const l = await this.loyalty(phone); const r = db.rewards.find((x) => x.id === rid); if (l.points < r.cost) fail('POINTS', `Points insuffisants (${l.points} sur ${r.cost})`); db.redemptions.push({ id: uid(), phone: l.phone, reward_name: r.name, cost: r.cost, created_at: new Date().toISOString() }); save(); return this.loyalty(phone); },
    async listRedemptions() { needAdmin(); reload(); return delay([...db.redemptions].reverse()); },
    async checkPromo(code, subtotal) { reload(); return delay(promoCalc(db, code, subtotal)); },
    async listPromos() { needAdmin(); reload(); return delay(db.promos); },
    async savePromo(p) { needAdmin(); reload(); if (db.promos.some((x) => x.code === p.code && x.id !== p.id)) fail('CODE', 'Ce code existe déjà'); if (p.id) Object.assign(db.promos.find((x) => x.id === p.id), p); else db.promos.unshift({ ...p, id: uid(), used_count: 0, created_at: new Date().toISOString() }); save(); },
    async deletePromo(id) { needAdmin(); reload(); db.promos = db.promos.filter((x) => x.id !== id); save(); },
    async trackOrder(token) {
      reload(); const o = db.orders.find((x) => x.tracking_token === token); if (!o) return delay(null);
      return delay({ ...o, history: o.history.map((h) => ({ status: h.status, at: h.changed_at })) });
    },
    async cancelOrder(token) {
      reload(); const o = db.orders.find((x) => x.tracking_token === token && x.status === 'nouvelle');
      if (!o) fail('ANNUL', 'Cette commande ne peut plus être annulée en ligne, contactez-nous');
      this._setStatus(o, 'annulee'); save({ type: 'UPDATE', order: o }); return delay(true);
    },
    _setStatus(o, status) {
      if (['annulee', 'recuperee'].includes(o.status) && status !== o.status) fail('CLOS', 'Cette commande est clôturée');
      if (status === o.status) return;
      if (status === 'annulee' && o.promo_code) { const pr = db.promos.find((x) => x.code === o.promo_code); if (pr) pr.used_count = Math.max(0, pr.used_count - 1); }
      if (status === 'annulee') o.items.forEach((i) => { const f = db.products.flatMap((p) => p.formats).find((x) => x.id === i.format_id); if (f && f.stock != null) f.stock += i.qty; });
      o.status = status; o.updated_at = new Date().toISOString(); o.history.push({ status, changed_at: o.updated_at });
    },

    // ---------- Comptes clients (démo) ----------
    async customer() { return store.get(CUST); },
    async signUp({ email, password, name, phone }) {
      if (!/^\S+@\S+\.\S+$/.test(email)) fail('EMAIL', 'Adresse e-mail invalide'); if (String(password).length < 6) fail('MDP', 'Mot de passe : 6 caractères minimum');
      const users = store.get('ns-demo-users', []); if (users.some((u) => u.email === email)) fail('EMAIL', 'Un compte existe déjà avec cet e-mail');
      const u = { id: uid(), email, password, name, phone }; users.push(u); store.set('ns-demo-users', users); store.set(CUST, { id: u.id, email, name, phone });
    },
    async customerSignIn(email, password) {
      const u = store.get('ns-demo-users', []).find((x) => x.email === email && x.password === password); if (!u) fail('AUTH', 'E-mail ou mot de passe incorrect');
      store.set(CUST, { id: u.id, email: u.email, name: u.name, phone: u.phone });
    },
    async customerSignOut() { store.del(CUST); },
    async authProviders() { return { google: true, apple: true, phone: true }; },
    async oauth(provider) { store.set(CUST, { id: uid(), email: `client.${provider}@exemple.com`, name: provider === 'google' ? 'Client Google' : 'Client Apple', phone: '' }); location.reload(); },
    async phoneSendCode() { await delay(true); },
    async phoneVerify(phone, token) { if (token !== '123456') fail('CODE', 'Code incorrect (démo : 123456)'); store.set(CUST, { id: uid(), email: '', name: '', phone }); },
    async customerReset() { await delay(true); },
    async updateProfile({ name, phone }) { const c = store.get(CUST); store.set(CUST, { ...c, name, phone }); },
    async myOrders() { reload(); const c = store.get(CUST); return delay(c ? db.orders.filter((o) => o.user_id === c.id).sort((a, b) => b.created_at.localeCompare(a.created_at)) : []); },

    // ---------- Authentification (démo) ----------
    async session() { return store.get(AUTH); },
    async signIn(email, password) {
      if (String(email).trim().toLowerCase() !== 'demo' || password !== 'demo') fail('AUTH', 'Identifiants incorrects (démo : demo / demo)');
      store.set(AUTH, { user: { email: 'demo' }, at: Date.now() });
    },
    async signOut() { store.del(AUTH); },
    async isAdmin() { return !!store.get(AUTH); },
    async resetPassword() { fail('DEMO', 'Indisponible en mode démonstration'); },
    async changePassword() { fail('DEMO', 'Indisponible en mode démonstration'); },
    onAuth() {},
    async userEmail() { return 'demo'; },

    // ---------- Administration ----------
    async adminCatalog() { needAdmin(); reload(); return delay({ settings: db.settings, products: [...db.products].sort((a, b) => a.position - b.position), closedDates: db.closedDates, closedSlots: db.closedSlots, zones: db.zones }); },
    async saveZone(z) { needAdmin(); reload(); if (z.id) Object.assign(db.zones.find((x) => x.id === z.id), z); else db.zones.push({ ...z, id: uid(), position: db.zones.length + 1 }); save(); },
    async deleteZone(id) { needAdmin(); reload(); db.zones = db.zones.filter((z) => z.id !== id); save(); },
    async listOrders({ from, to } = {}) {
      needAdmin(); reload();
      return delay(db.orders.filter((o) => (!from || o.pickup_day >= from) && (!to || o.pickup_day <= to))
        .sort((a, b) => (a.pickup_day + a.pickup_slot + a.created_at).localeCompare(b.pickup_day + b.pickup_slot + b.created_at)));
    },
    async listOrdersCreatedSince(iso) { needAdmin(); reload(); return delay(db.orders.filter((o) => o.created_at >= iso)); },
    async getOrder(id) { needAdmin(); reload(); return delay(db.orders.find((o) => o.id === id)); },
    async updateOrder(id, patch) {
      needAdmin(); reload(); const o = db.orders.find((x) => x.id === id); if (!o) fail('INTROUVABLE', 'Commande introuvable');
      if (patch.status) this._setStatus(o, patch.status);
      ['paid', 'admin_note', 'payment_method', 'payment_ref'].forEach((k) => { if (k in patch) o[k] = patch[k]; });
      o.updated_at = new Date().toISOString(); save({ type: 'UPDATE', order: o }); return delay(o);
    },
    async saveProduct(p) {
      needAdmin(); reload();
      const row = { ...clone(p), formats: p.formats.map((f, i) => ({ id: f.id || uid(), name: f.name, price: f.price, compare_price: f.compare_price || null, stock: f.stock ?? null, active: f.active, position: i })) };
      if (p.id) { const i = db.products.findIndex((x) => x.id === p.id); db.products[i] = { ...db.products[i], ...row }; }
      else { row.id = uid(); row.position = Math.max(0, ...db.products.map((x) => x.position)) + 1; db.products.push(row); }
      save(); return row.id;
    },
    async deleteProduct(id) { needAdmin(); reload(); db.products = db.products.filter((p) => p.id !== id); save(); },
    async reorderProducts(ids) { needAdmin(); reload(); ids.forEach((id, i) => { const p = db.products.find((x) => x.id === id); if (p) p.position = i + 1; }); save(); },
    async patchProduct(id, patch) { needAdmin(); reload(); Object.assign(db.products.find((p) => p.id === id), patch); save(); },
    async uploadImage(blob) {
      needAdmin();
      return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
    },
    async saveSettings(patch) { needAdmin(); reload(); Object.assign(db.settings, patch, { updated_at: new Date().toISOString() }); save(); return delay(db.settings); },
    async setClosedDate(day, closed, reason = '') {
      needAdmin(); reload(); db.closedDates = db.closedDates.filter((d) => d.day !== day);
      if (closed) db.closedDates.push({ day, reason }); save();
    },
    async setClosedSlot(day, slot, closed) {
      needAdmin(); reload(); db.closedSlots = db.closedSlots.filter((d) => !(d.day === day && d.slot === slot));
      if (closed) db.closedSlots.push({ day, slot }); save();
    },
    subscribeOrders(cb) { listeners.add(cb); setTimeout(() => cb('status', 'SUBSCRIBED'), 50); return () => listeners.delete(cb); },
    resetDemo() { store.del(KEY); db = seed(); store.set(KEY, db); },
  };
}

// ---------------------------------------------------------------------------
// Mode « commande WhatsApp » : utilisé automatiquement quand la base Supabase
// n'est pas encore installée. Catalogue de départ, commandes envoyées sur WhatsApp.
// ---------------------------------------------------------------------------
export function createOfflineApi() {
  const base = seed(); let k = 0; const id = (x) => `off-${x}-${++k}`;
  const products = base.products.map((p) => ({ ...p, id: id('p'), formats: p.formats.map((f) => ({ ...f, id: id('f') })) }));
  const zones = base.zones.map((z) => ({ ...z, id: id('z') }));
  const off = () => fail('HORS_LIGNE', 'Disponible très bientôt. En attendant, commandez directement : votre commande part sur WhatsApp.');
  return {
    offline: true, demo: false,
    async getCatalog() { return clone({ settings: base.settings, products, zones, closedDates: [], closedSlots: [] }); },
    async getSlotLoad() { return []; },
    async placeOrder(o) {
      const name = String(o.name || '').trim(); if (name.length < 2) fail('NOM', 'Indiquez votre nom');
      const phone = normalizePhone(o.phone); if (!phone) fail('TEL', 'Numéro de téléphone sénégalais invalide');
      const zone = o.fulfillment === 'livraison' ? zones.find((z) => z.id === o.zone) : null;
      if (o.fulfillment === 'livraison' && (!zone || String(o.address || '').trim().length < 5)) fail('ADRESSE', 'Indiquez votre zone et votre adresse de livraison');
      const lines = o.items.map((it) => { const p = products.find((x) => x.formats.some((f) => f.id === it.format_id)); const f = p.formats.find((x) => x.id === it.format_id); return { p, f, qty: it.qty }; });
      const total = lines.reduce((a, l) => a + l.f.price * l.qty, 0) + (zone?.fee || 0);
      const n = dakarNow(); const number = `WA-${n.day.slice(2).replace(/-/g, '')}-${String(Date.now()).slice(-4)}`;
      return { offline: true, number, total, name, phone, lines, zone, address: String(o.address || '').trim(), note: String(o.note || '').trim(), day: o.day, slot: o.slot, payment: o.payment, fulfillment: o.fulfillment };
    },
    async trackOrder() { return null; },
    async queueBoard() { return { enabled: false }; }, async queueTake() { off(); }, async queueTicket() { return null; }, async queueCancel() { return null; },
    async checkPromo() { return { ok: false, message: 'Les codes promo seront bientôt disponibles' }; },
    async cancelOrder() { off(); },
    async customer() { return null; },
    async signUp() { off(); }, async customerSignIn() { off(); }, async customerSignOut() {}, async authProviders() { return {}; }, async updateProfile() {}, async myOrders() { return []; },
    onAuth() {},
    async session() { return null; }, async isAdmin() { return false; }, async signIn() { fail('INSTALL', 'La base de données n’est pas encore installée : exécutez supabase/installer.sql dans Supabase.'); },
    async signOut() {}, async resetPassword() { off(); }, async userEmail() { return ''; },
  };
}
