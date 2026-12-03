import { CarSilhouette } from "@/components/brand/Logo";
import { Icon } from "@/components/ui/Icon";
import { SearchBar, type CityOption } from "@/components/search/SearchBar";

type T = (k: string, v?: Record<string, string | number>) => string;

/** Bannière d'accueil. Si l'administrateur a chargé une photographie, elle remplace l'illustration de marque. */
export function Hero({ t, cities, heroImage }: { t: T; cities: CityOption[]; heroImage: string | null }) {
  return (
    <section className="relative overflow-hidden">
      <div className="bg-cx-gradient-soft pointer-events-none absolute inset-x-0 top-0 h-[620px]" />
      <div className="bg-cx-gradient pointer-events-none absolute -right-32 -top-40 h-[420px] w-[420px] rounded-full opacity-35 blur-3xl" aria-hidden="true" />
      <div className="bg-cx-gradient pointer-events-none absolute -left-40 top-64 h-[300px] w-[300px] rounded-full opacity-20 blur-3xl" aria-hidden="true" />
      <div className="container-cx relative grid items-center gap-10 pb-10 pt-10 md:pt-16 lg:grid-cols-[1.05fr_1fr] lg:gap-6 lg:pb-16">
        <div className="animate-rise">
          <p className="eyebrow">{t("home.heroEyebrow")}</p>
          <h1 className="mt-4 text-[2.35rem] font-extrabold leading-[1.04] tracking-[-0.035em] sm:text-[3.1rem] lg:text-[3.6rem]">
            {t("home.heroTitle")}
          </h1>
          <p className="mt-5 max-w-xl text-[1.05rem] leading-relaxed text-muted">{t("home.heroSubtitle")}</p>
          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold text-ink">
            {["trust1", "trust2", "trust3"].map((k) => (
              <li key={k} className="flex items-center gap-1.5">
                <span className="bg-cx-gradient grid h-5 w-5 place-items-center rounded-full text-white"><Icon name="check" size={13} strokeWidth={3} /></span>
                {t(`home.${k}`)}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative hidden h-[420px] lg:block" aria-hidden={!heroImage}>
          {heroImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={heroImage} alt="" className="absolute inset-0 h-full w-full rounded-[34px] object-cover shadow-lift" />
          ) : (
            <div className="absolute inset-0 overflow-hidden rounded-[34px] bg-ink">
              <div className="bg-cx-gradient absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full" />
              <div className="absolute inset-0 opacity-40 [background-image:repeating-linear-gradient(-14deg,transparent_0_26px,rgb(255_255_255/0.06)_26px_28px)]" />
              <div className="absolute left-8 top-8 max-w-[200px] font-display text-[2.6rem] font-extrabold leading-none tracking-tight text-white/95">
                Dakar<br /><span className="text-cx-gradient">→</span> Saly
              </div>
              <CarSilhouette className="absolute -bottom-2 left-[-6%] w-[112%]" body="#ffffff" glass="#2b2b31" accent="#FF5A1F" />
            </div>
          )}
          <div className="absolute -left-6 bottom-16 flex items-center gap-3 rounded-2xl bg-white p-3.5 shadow-lift">
            <span className="bg-cx-gradient grid h-10 w-10 place-items-center rounded-xl text-white"><Icon name="shield" size={22} /></span>
            <div className="text-sm">
              <p className="font-bold text-ink">{t("home.why1Title")}</p>
              <p className="text-xs text-muted">{t("home.trust3")}</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 lg:-mt-2">
          <SearchBar cities={cities} />
        </div>
      </div>
    </section>
  );
}
