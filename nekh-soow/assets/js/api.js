// Couche d'accès aux données. Même interface pour Supabase (production) et le mode démo.
import { CONFIG } from './config.js';

export const IS_DEMO = !(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);

let apiPromise;
export function getApi() {
  if (!apiPromise) {
    apiPromise = IS_DEMO ? import('./demo.js').then((m) => m.createDemoApi()) : createSupabaseApi().then(async (api) => {
      // Base pas encore installée : la boutique reste utilisable, les commandes partent sur WhatsApp.
      try { await api.getCatalog(); return api; } catch (e) {
        if (/does not exist|could not find the table|schema cache|PGRST20|42P01/i.test(`${e?.message} ${e?.code}`)) return (await import('./demo.js')).createOfflineApi();
        throw e;
      }
    });
  }
  return apiPromise;
}

const SELECT_ORDER = '*, items:ns_order_items(*), history:ns_order_history(status, changed_at)';

async function createSupabaseApi() {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.119.0/+esm');
  const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'ns-auth' },
  });
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const sortFormats = (p) => ({ ...p, formats: (p.formats || []).sort((a, b) => a.position - b.position) });

  return {
    demo: false,

    // ---------------- Public ----------------
    async getCatalog() {
      const [settings, products, closedDates, closedSlots, zones] = await Promise.all([
        sb.from('ns_settings').select('*').eq('id', 1).single().then(ok),
        sb.from('ns_products').select('*, formats:ns_formats(*)').order('position').then(ok),
        sb.from('ns_closed_dates').select('*').then(ok),
        sb.from('ns_closed_slots').select('*').then(ok),
        sb.from('ns_delivery_zones').select('*').order('position').then(ok),
      ]);
      return { settings, products: products.map(sortFormats), closedDates, closedSlots, zones };
    },
    getSlotLoad: (from, to) => sb.rpc('ns_slot_load', { p_from: from, p_to: to }).then(ok),
    placeOrder: (o) => sb.rpc('ns_place_order', {
      p_name: o.name, p_phone: o.phone, p_note: o.note, p_day: o.day, p_slot: o.slot,
      p_items: o.items, p_payment: o.payment || 'retrait',
      p_fulfillment: o.fulfillment || 'retrait', p_zone: o.zone || null, p_address: o.address || '',
      ...(o.promo ? { p_promo: o.promo } : {}),
    }).then(ok),
    loyalty: (phone) => sb.rpc('ns_loyalty', { p_phone: phone }).then(ok),
    trackVisit: (visitor) => sb.rpc('ns_track_visit', { p_visitor: visitor }).then(ok),
    queueBoard: () => sb.rpc('ns_queue_board').then(ok),
    queueTake: (name, phone, items) => sb.rpc('ns_queue_take', { p_name: name, p_phone: phone || null, ...(items?.length ? { p_items: items } : {}) }).then(ok),
    queueSetItems: (token, items) => sb.rpc('ns_queue_set_items', { p_token: token, p_items: items }).then(ok),
    queueTicket: (token) => sb.rpc('ns_queue_ticket', { p_token: token }).then(ok),
    queueCancel: (token) => sb.rpc('ns_queue_cancel', { p_token: token }).then(ok),
    checkPromo: (code, subtotal) => sb.rpc('ns_check_promo', { p_code: code, p_subtotal: subtotal }).then(ok),
    trackOrder: (token) => sb.rpc('ns_track_order', { p_token: token }).then(ok),
    cancelOrder: (token) => sb.rpc('ns_cancel_order', { p_token: token }).then(ok),

    // ---------------- Comptes clients (facultatifs, sans e-mail de vérification) ----------------
    async customer() {
      const { data } = await sb.auth.getSession(); const u = data.session?.user; if (!u) return null;
      return { id: u.id, email: u.email || '', name: u.user_metadata?.full_name || u.user_metadata?.name || '', phone: u.user_metadata?.phone || (u.phone ? String(u.phone).replace(/^221/, '') : '') };
    },
    async signUp({ email, password, name, phone }) {
      const r = ok(await sb.auth.signUp({ email, password, options: { data: { full_name: name, phone }, emailRedirectTo: location.origin + location.pathname } }));
      if (!r.session) { const e = new Error('NS_CONFIRM'); e.confirm = true; throw e; }
    },
    async customerSignIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); },
    async customerSignOut() { await sb.auth.signOut(); },
    // Modes de connexion activés dans Supabase (Google, Apple, SMS)
    async authProviders() {
      try { const r = await fetch(`${CONFIG.SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: CONFIG.SUPABASE_ANON_KEY } }); const j = await r.json(); const x = j.external || {}; return { google: !!x.google, apple: !!x.apple, phone: !!x.phone }; } catch { return {}; }
    },
    async oauth(provider, redirectTo) { ok(await sb.auth.signInWithOAuth({ provider, options: { redirectTo } })); },
    async phoneSendCode(phone) { ok(await sb.auth.signInWithOtp({ phone: `+221${phone}` })); },
    async phoneVerify(phone, token) { ok(await sb.auth.verifyOtp({ phone: `+221${phone}`, token, type: 'sms' })); },
    async customerReset(email, redirectTo) { ok(await sb.auth.resetPasswordForEmail(email, { redirectTo })); },
    async updateProfile({ name, phone }) { ok(await sb.auth.updateUser({ data: { full_name: name, phone } })); },
    async myOrders() {
      const { data } = await sb.auth.getSession(); const uid = data.session?.user?.id; if (!uid) return [];
      return ok(await sb.from('ns_orders').select('id, number, tracking_token, status, pickup_day, pickup_slot, total, fulfillment, created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(50));
    },

    // ---------------- Authentification ----------------
    async session() { const { data } = await sb.auth.getSession(); return data.session; },
    async signIn(email, password) { ok(await sb.auth.signInWithPassword({ email, password })); },
    async signOut() { await sb.auth.signOut(); },
    async isAdmin() { return ok(await sb.rpc('ns_is_admin')) === true; },
    async resetPassword(email) { ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] })); },
    async changePassword(password) { ok(await sb.auth.updateUser({ password })); },
    onAuth(cb) { sb.auth.onAuthStateChange((evt, s) => cb(evt, s)); },
    async userEmail() { const { data } = await sb.auth.getUser(); return data.user?.email || ''; },

    // ---------------- Administration ----------------
    async adminCatalog() {
      // l'admin voit aussi les produits, formats et zones désactivés (RLS ns_admin_all)
      return this.getCatalog();
    },
    async saveZone(z) {
      const row = { name: z.name, fee: z.fee, active: z.active, position: z.position || 0 };
      if (z.id) ok(await sb.from('ns_delivery_zones').update(row).eq('id', z.id)); else ok(await sb.from('ns_delivery_zones').insert(row));
    },
    async deleteZone(id) { ok(await sb.from('ns_delivery_zones').delete().eq('id', id)); },
    async queueList(day) { return ok(await sb.from('ns_queue').select('*').eq('day', day).order('number')); },
    queueNext: () => sb.rpc('ns_queue_next').then(ok),
    async queueSet(id, patch) { ok(await sb.from('ns_queue').update(patch).eq('id', id)); },
    async listVisits(from) { return ok(await sb.from('ns_visits').select('day, visitor, user_id, hits').gte('day', from).limit(20000)); },
    async listRewards() { return ok(await sb.from('ns_rewards').select('*').order('cost')); },
    async saveReward(r) { const row = { name: r.name, cost: r.cost, active: r.active }; if (r.id) ok(await sb.from('ns_rewards').update(row).eq('id', r.id)); else ok(await sb.from('ns_rewards').insert(row)); },
    async deleteReward(id) { ok(await sb.from('ns_rewards').delete().eq('id', id)); },
    redeem: (phone, rewardId) => sb.rpc('ns_redeem', { p_phone: phone, p_reward: rewardId }).then(ok),
    async listRedemptions() { return ok(await sb.from('ns_redemptions').select('*').order('created_at', { ascending: false }).limit(50)); },
    async listPromos() { return ok(await sb.from('ns_promos').select('*').order('created_at', { ascending: false })); },
    async savePromo(p) {
      const row = { code: p.code, kind: p.kind, value: p.value, min_order: p.min_order, max_uses: p.max_uses ?? null, starts_on: p.starts_on || null, ends_on: p.ends_on || null, active: p.active, description: p.description || '' };
      if (p.id) ok(await sb.from('ns_promos').update(row).eq('id', p.id)); else ok(await sb.from('ns_promos').insert(row));
    },
    async deletePromo(id) { ok(await sb.from('ns_promos').delete().eq('id', id)); },
    async listOrders({ from, to } = {}) {
      let q = sb.from('ns_orders').select(SELECT_ORDER).order('pickup_day').order('pickup_slot').order('created_at');
      if (from) q = q.gte('pickup_day', from);
      if (to) q = q.lte('pickup_day', to);
      return ok(await q.limit(2000));
    },
    async listOrdersCreatedSince(iso) {
      return ok(await sb.from('ns_orders').select(SELECT_ORDER).gte('created_at', iso).order('created_at', { ascending: false }).limit(5000));
    },
    async getOrder(id) { return ok(await sb.from('ns_orders').select(SELECT_ORDER).eq('id', id).single()); },
    async updateOrder(id, patch) {
      return ok(await sb.from('ns_orders').update(patch).eq('id', id).select(SELECT_ORDER).single());
    },
    async saveProduct(p) {
      const row = { name: p.name, description: p.description, category: p.category, emoji: p.emoji, image_url: p.image_url || null, popular: p.popular, active: p.active, position: p.position };
      const saved = p.id
        ? ok(await sb.from('ns_products').update(row).eq('id', p.id).select().single())
        : ok(await sb.from('ns_products').insert(row).select().single());
      const keep = p.formats.filter((f) => f.id).map((f) => f.id);
      let del = sb.from('ns_formats').delete().eq('product_id', saved.id);
      if (keep.length) del = del.not('id', 'in', `(${keep.join(',')})`);
      ok(await del);
      const rows = p.formats.map((f, i) => ({ ...(f.id ? { id: f.id } : {}), product_id: saved.id, name: f.name, price: f.price, stock: f.stock ?? null, active: f.active, position: i, ...(f.compare_price !== undefined ? { compare_price: f.compare_price || null } : {}) }));
      if (rows.length) ok(await sb.from('ns_formats').upsert(rows));
      return saved.id;
    },
    async deleteProduct(id) { ok(await sb.from('ns_products').delete().eq('id', id)); },
    async reorderProducts(ids) {
      await Promise.all(ids.map((id, i) => sb.from('ns_products').update({ position: i + 1 }).eq('id', id).then(ok)));
    },
    async patchProduct(id, patch) { ok(await sb.from('ns_products').update(patch).eq('id', id)); },
    async uploadImage(blob) {
      const path = `p/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.webp`;
      ok(await sb.storage.from('ns-products').upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000' }));
      return sb.storage.from('ns-products').getPublicUrl(path).data.publicUrl;
    },
    async saveSettings(patch) { return ok(await sb.from('ns_settings').update(patch).eq('id', 1).select().single()); },
    async setClosedDate(day, closed, reason = '') {
      if (closed) ok(await sb.from('ns_closed_dates').upsert({ day, reason }));
      else ok(await sb.from('ns_closed_dates').delete().eq('day', day));
    },
    async setClosedSlot(day, slot, closed) {
      if (closed) ok(await sb.from('ns_closed_slots').upsert({ day, slot }));
      else ok(await sb.from('ns_closed_slots').delete().eq('day', day).eq('slot', slot));
    },
    subscribeOrders(cb) {
      const ch = sb.channel('ns-orders')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'ns_orders' }, (p) => cb(p.eventType, p.new, p.old))
        .subscribe((status) => cb('status', status));
      return () => sb.removeChannel(ch);
    },
  };
}
