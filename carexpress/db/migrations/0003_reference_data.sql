-- ═══════════════════════════════════════════════════════════════════════
--  CarExpress — données de référence (aucune donnée commerciale fictive)
--  Villes et zones du Sénégal, politiques d'annulation, paramètres par défaut.
-- ═══════════════════════════════════════════════════════════════════════
set search_path = cx, extensions, public;

insert into cx.settings(key, value) values
  ('commission', '{"rate": 0.10, "include_delivery": false, "include_insurance": false, "include_security_deposit": false}'),
  ('deposit',    '{"enabled": true, "percent": 30, "min_amount": 10000, "balance_due": "at_pickup"}'),
  ('booking',    '{"hold_minutes": 30, "min_lead_hours": 2, "max_advance_days": 180, "max_pending_per_client": 3, "max_cash_unpaid_per_client": 2, "cash_enabled": true, "auto_complete_hours": 24}'),
  ('platform',   '{"support_email": "", "support_phone": "", "support_whatsapp": "", "legal_name": "", "ninea": "", "rccm": "", "address": "Dakar, Sénégal"}'),
  ('home',       '{"hero_image": null}')
on conflict (key) do nothing;

insert into cx.cancellation_policies(slug, rules, sort) values
  ('flexible', '[{"min_hours": 24, "refund_pct": 100}, {"min_hours": 0, "refund_pct": 50}]', 1),
  ('moderate', '[{"min_hours": 72, "refund_pct": 100}, {"min_hours": 24, "refund_pct": 50}, {"min_hours": 0, "refund_pct": 0}]', 2),
  ('strict',   '[{"min_hours": 168, "refund_pct": 100}, {"min_hours": 72, "refund_pct": 50}, {"min_hours": 0, "refund_pct": 0}]', 3)
on conflict (slug) do nothing;

insert into cx.cities(slug, name, region, lat, lng, is_popular, sort) values
  ('dakar',        'Dakar',          'Dakar',       14.6928, -17.4467, true,  1),
  ('aibd',         'Aéroport AIBD',  'Thiès',       14.6700, -17.0733, true,  2),
  ('saly',         'Saly',           'Thiès',       14.4486, -17.0111, true,  3),
  ('thies',        'Thiès',          'Thiès',       14.7910, -16.9256, true,  4),
  ('saint-louis',  'Saint-Louis',    'Saint-Louis', 16.0179, -16.4896, true,  5),
  ('mbour',        'Mbour',          'Thiès',       14.4198, -16.9690, true,  6),
  ('ziguinchor',   'Ziguinchor',     'Ziguinchor',  12.5681, -16.2719, true,  7),
  ('cap-skirring', 'Cap Skirring',   'Ziguinchor',  12.3933, -16.7469, false, 8),
  ('touba',        'Touba',          'Diourbel',    14.8500, -15.8833, true,  9),
  ('kaolack',      'Kaolack',        'Kaolack',     14.1652, -16.0726, false, 10),
  ('rufisque',     'Rufisque',       'Dakar',       14.7167, -17.2667, false, 11),
  ('pikine',       'Pikine',         'Dakar',       14.7549, -17.3986, false, 12),
  ('guediawaye',   'Guédiawaye',     'Dakar',       14.7833, -17.4000, false, 13),
  ('diamniadio',   'Diamniadio',     'Dakar',       14.7200, -17.1830, false, 14),
  ('somone',       'Somone',         'Thiès',       14.4870, -17.0830, false, 15),
  ('diourbel',     'Diourbel',       'Diourbel',    14.6550, -16.2314, false, 16),
  ('louga',        'Louga',          'Louga',       15.6144, -16.2286, false, 17),
  ('fatick',       'Fatick',         'Fatick',      14.3390, -16.4111, false, 18),
  ('kaffrine',     'Kaffrine',       'Kaffrine',    14.1059, -15.5508, false, 19),
  ('tambacounda',  'Tambacounda',    'Tambacounda', 13.7707, -13.6673, false, 20),
  ('kolda',        'Kolda',          'Kolda',       12.8939, -14.9413, false, 21),
  ('sedhiou',      'Sédhiou',        'Sédhiou',     12.7081, -15.5569, false, 22),
  ('kedougou',     'Kédougou',       'Kédougou',    12.5579, -12.1743, false, 23),
  ('matam',        'Matam',          'Matam',       15.6559, -13.2554, false, 24)
on conflict (slug) do nothing;

insert into cx.zones(city_id, slug, name, lat, lng)
select c.id, z.slug, z.name, z.lat, z.lng from cx.cities c
join (values
  ('dakar', 'plateau',      'Plateau',              14.6708, -17.4381),
  ('dakar', 'medina',       'Médina',               14.6838, -17.4500),
  ('dakar', 'fann-point-e', 'Fann – Point E',       14.6930, -17.4640),
  ('dakar', 'mermoz',       'Mermoz – Sacré-Cœur',  14.7090, -17.4760),
  ('dakar', 'almadies',     'Almadies',             14.7450, -17.5100),
  ('dakar', 'ngor',         'Ngor',                 14.7480, -17.5130),
  ('dakar', 'ouakam',       'Ouakam',               14.7240, -17.4900),
  ('dakar', 'yoff',         'Yoff',                 14.7580, -17.4700),
  ('dakar', 'liberte',      'Liberté – HLM',        14.7150, -17.4520),
  ('dakar', 'grand-yoff',   'Grand Yoff',           14.7360, -17.4500),
  ('dakar', 'parcelles',    'Parcelles Assainies',  14.7650, -17.4400),
  ('dakar', 'hann',         'Hann – Bel Air',       14.7180, -17.4200),
  ('thies', 'centre',       'Centre-ville',         14.7910, -16.9256),
  ('saint-louis', 'ile',    'Île de Saint-Louis',   16.0240, -16.5050),
  ('saint-louis', 'sor',    'Sor',                  16.0300, -16.4900),
  ('mbour', 'centre',       'Centre-ville',         14.4198, -16.9690),
  ('saly', 'portudal',      'Saly Portudal',        14.4486, -17.0111),
  ('ziguinchor', 'centre',  'Centre-ville',         12.5681, -16.2719)
) as z(city, slug, name, lat, lng) on z.city = c.slug
on conflict (city_id, slug) do nothing;
