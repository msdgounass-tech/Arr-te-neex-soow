import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale } from "@/server/session";
import { tr, type Vars } from "@/i18n";
import { publicSettings } from "@/server/services/content";
import { Icon } from "@/components/ui/Icon";
import { money } from "@/lib/format";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "pages.help.metaTitle") };
}

export default async function HelpPage() {
  const locale = await currentLocale();
  const t = (k: string, v?: Vars) => tr(locale, `pages.help.${k}`, v);
  const s = await publicSettings();
  const vars = { rate: Math.round(s.commissionRate * 1000) / 10, percent: s.depositPercent, min: money(s.depositMin, locale) };
  const groups: [string, string, string[]][] = [
    ["clients", "user", ["c1", "c2", "c3", "c4", "c5", "c6"]],
    ["owners", "car", ["o1", "o2", "o3", "o4"]],
    ["payments", "wallet", ["p1", ...(s.depositEnabled ? ["p2"] : []), "p3"]],
  ];
  const p = s.platform;
  const channels = [
    p.supportEmail && { icon: "mail", label: p.supportEmail, href: `mailto:${p.supportEmail}` },
    p.supportPhone && { icon: "phone", label: p.supportPhone, href: `tel:${p.supportPhone.replace(/\s/g, "")}` },
    p.supportWhatsapp && { icon: "whatsapp", label: "WhatsApp", href: `https://wa.me/${p.supportWhatsapp.replace(/\D/g, "")}` },
  ].filter(Boolean) as { icon: string; label: string; href: string }[];

  return (
    <div className="container-cx py-12 md:py-16">
      <div className="max-w-2xl">
        <h1 className="text-[2.2rem] font-extrabold leading-tight sm:text-[2.8rem]">{t("title")}</h1>
        <p className="mt-3 text-lg text-muted">{t("subtitle")}</p>
      </div>
      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_340px]">
        <div className="grid gap-10">
          {groups.map(([g, icon, qs]) => (
            <section key={g} aria-labelledby={`faq-${g}`}>
              <h2 id={`faq-${g}`} className="mb-4 flex items-center gap-2 text-xl font-bold"><Icon name={icon} size={20} className="text-brand" /> {t(g)}</h2>
              <div className="divide-y divide-line rounded-[22px] border border-line">
                {qs.map((q) => (
                  <details key={q} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-ink">
                      {t(`${q}q`)} <Icon name="chevronDown" size={18} className="shrink-0 transition group-open:rotate-180" />
                    </summary>
                    <p className="mt-3 text-sm leading-relaxed text-muted">{t(`${q}a`, vars)}</p>
                  </details>
                ))}
              </div>
            </section>
          ))}
        </div>
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-[22px] bg-ink p-6 text-white">
            <Icon name="lifebuoy" size={26} className="text-brand" />
            <h2 className="mt-3 text-lg font-bold !text-white">{t("contactTitle")}</h2>
            <p className="mt-2 text-sm text-white/70">{t("contactText")}</p>
            <Link href="/compte/assistance" className="btn btn-primary mt-5 w-full">{t("openTicket")}</Link>
          </div>
          <div className="mt-4 rounded-[22px] border border-line p-6">
            <h2 className="text-sm font-bold uppercase tracking-wider text-muted">{t("contactChannels")}</h2>
            {channels.length ? (
              <ul className="mt-3 grid gap-2">
                {channels.map((c) => <li key={c.href}><a href={c.href} className="inline-flex items-center gap-2 font-semibold hover:text-brand-700"><Icon name={c.icon} size={17} /> {c.label}</a></li>)}
              </ul>
            ) : <p className="mt-3 text-sm text-muted">{t("notConfigured")}</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
