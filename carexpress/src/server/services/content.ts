import { cache } from "react";
import { db } from "../db";

/** Paramètres publics utilisés par les pages de contenu (jamais de secret ici). */
export const publicSettings = cache(async () => {
  const rows = await db()`select key, value from cx.settings where key in ('commission', 'deposit', 'platform', 'booking')`;
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value])) as Record<string, Record<string, unknown>>;
  const c = s.commission || {}, d = s.deposit || {}, p = s.platform || {}, b = s.booking || {};
  return {
    commissionRate: Number(c.rate ?? 0.1),
    commissionIncludesDelivery: !!c.include_delivery,
    commissionIncludesInsurance: !!c.include_insurance,
    depositEnabled: !!d.enabled,
    depositPercent: Number(d.percent ?? 30),
    depositMin: Number(d.min_amount ?? 0),
    cashEnabled: b.cash_enabled !== false,
    holdMinutes: Number(b.hold_minutes ?? 30),
    platform: {
      supportEmail: String(p.support_email || ""), supportPhone: String(p.support_phone || ""), supportWhatsapp: String(p.support_whatsapp || ""),
      legalName: String(p.legal_name || ""), ninea: String(p.ninea || ""), rccm: String(p.rccm || ""), address: String(p.address || ""),
    },
  };
});
