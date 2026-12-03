import Link from "next/link";
import type { Metadata } from "next";
import { currentLocale, currentUser } from "@/server/session";
import { tr, type Vars } from "@/i18n";
import { publicSettings } from "@/server/services/content";
import { Icon } from "@/components/ui/Icon";
import { CarSilhouette } from "@/components/brand/Logo";
import { money } from "@/lib/format";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "pages.partner.metaTitle") };
}

export default async function PartnerPage() {
  const locale = await currentLocale();
  const t = (k: string, v?: Vars) => tr(locale, `pages.partner.${k}`, v);
  const [user, s] = await Promise.all([currentUser(), publicSettings()]);
  const rate = Math.round(s.commissionRate * 1000) / 10;
  const example = 50000, commission = Math.round(example * s.commissionRate);
  const extras = `${s.commissionIncludesDelivery ? t("commissionExtraDelivery") : ""}${s.commissionIncludesInsurance ? t("commissionExtraInsurance") : ""}`;
  const cta = !user ? { href: "/inscription?profil=proprietaire", label: t("ctaSignup") }
    : user.isOwner ? { href: "/proprietaire", label: t("ctaDashboard") } : { href: "/proprietaire/activer", label: t("ctaActivate") };

  return (
    <>
      <section className="speed-lines relative overflow-hidden bg-ink text-white">
        <div className="absolute -left-20 bottom-0 h-72 w-72 rounded-full bg-brand/25 blur-3xl" aria-hidden="true" />
        <div className="container-cx relative grid items-center gap-10 py-16 md:py-24 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="eyebrow !text-brand">{t("eyebrow")}</p>
            <h1 className="mt-4 text-[2.4rem] font-extrabold leading-[1.05] !text-white sm:text-[3.4rem]">{t("title")}</h1>
            <p className="mt-5 max-w-xl text-lg text-white/75">{t("subtitle")}</p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link href={cta.href} className="btn btn-primary btn-lg">{cta.label} <Icon name="arrowRight" size={18} /></Link>
              <span className="text-sm font-semibold text-white/60">{t("noSubscription")}</span>
            </div>
          </div>
          <div className="rounded-[28px] border border-white/10 bg-white/[0.04] p-6 backdrop-blur sm:p-8">
            <p className="text-sm font-bold uppercase tracking-wider text-white/60">{t("exampleTitle")}</p>
            <dl className="mt-4 grid gap-3 font-semibold">
              <div className="flex justify-between gap-4"><dt className="text-white/70">{t("exampleRental")}</dt><dd>{money(example, locale)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-white/70">{t("exampleCommission", { rate })}</dt><dd className="text-brand">− {money(commission, locale)}</dd></div>
              <div className="h-px bg-white/15" />
              <div className="flex items-baseline justify-between gap-4"><dt>{t("exampleOwner")}</dt><dd className="font-display text-3xl font-extrabold">{money(example - commission, locale)}</dd></div>
            </dl>
            <CarSilhouette className="mt-6 w-full" body="#ffffff" glass="#2a2a30" />
          </div>
        </div>
      </section>

      <section className="container-cx py-16 md:py-20">
        <div className="grid gap-4 md:grid-cols-[1fr_1.2fr] md:items-end">
          <h2 className="text-[1.9rem] font-extrabold leading-tight sm:text-[2.4rem]">{t("commissionTitle")}</h2>
          <div className="text-muted">
            <p className="text-lg">{t("commissionText", { rate })}</p>
            <p className="mt-2 text-sm">{t("commissionBase", { extras })}</p>
          </div>
        </div>
        <h2 className="mt-16 text-2xl font-bold">{t("benefitsTitle")}</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[["users", 1], ["settings", 2], ["wallet", 3], ["calendar", 4]].map(([icon, n]) => (
            <div key={n} className="card p-6">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand"><Icon name={icon as string} size={22} /></span>
              <h3 className="mt-4 text-lg font-bold">{t(`b${n}Title`)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{t(`b${n}Text`)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-surface py-16 md:py-20">
        <div className="container-cx">
          <h2 className="text-2xl font-bold sm:text-[2rem]">{t("stepsTitle")}</h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <li key={n} className="rounded-[22px] bg-white p-6">
                <span className="font-display text-4xl font-extrabold text-brand">0{n}</span>
                <h3 className="mt-3 text-lg font-bold">{t(`s${n}Title`)}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{t(`s${n}Text`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="container-cx grid gap-6 py-16 md:grid-cols-3 md:py-20">
        {[["cash", "cash"], ["receipt", "payout"], ["shield", "insurance"]].map(([icon, k]) => (
          <div key={k} className="rounded-[22px] border border-line p-6">
            <Icon name={icon} size={24} className="text-brand" />
            <h3 className="mt-3 text-lg font-bold">{t(`${k}Title`)}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t(`${k}Text`, { rate })}</p>
          </div>
        ))}
      </section>

      <section className="container-cx pb-20">
        <div className="flex flex-col items-start justify-between gap-6 rounded-[28px] bg-brand p-8 text-white sm:flex-row sm:items-center sm:p-10">
          <p className="max-w-xl font-display text-2xl font-bold leading-snug">{t("title")}</p>
          <Link href={cta.href} className="btn btn-dark btn-lg">{cta.label}</Link>
        </div>
      </section>
    </>
  );
}
