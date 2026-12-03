import { Logo, CarSilhouette } from "@/components/brand/Logo";
import { LanguageSwitcher } from "@/components/layout/LanguageSwitcher";
import { Icon } from "@/components/ui/Icon";
import { currentLocale } from "@/server/session";
import { tr } from "@/i18n";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const locale = await currentLocale();
  const t = (k: string) => tr(locale, k);
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(420px,0.9fr)]">
      <div className="flex flex-col">
        <header className="flex items-center justify-between px-5 py-5 sm:px-10">
          <Logo />
          <LanguageSwitcher compact />
        </header>
        <main id="contenu" className="flex flex-1 items-start justify-center px-5 pb-12 pt-4 sm:items-center sm:px-10">
          <div className="w-full max-w-[440px]">{children}</div>
        </main>
      </div>
      <aside className="speed-lines relative hidden overflow-hidden bg-ink text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="bg-cx-gradient absolute -right-24 top-24 h-80 w-80 rounded-full opacity-40 blur-3xl" aria-hidden="true" />
        <div className="bg-cx-gradient absolute -bottom-24 -left-24 h-72 w-72 rounded-full opacity-25 blur-3xl" aria-hidden="true" />
        <div className="relative">
          <p className="eyebrow !text-brand">CarExpress · Sénégal</p>
          <h2 className="mt-4 max-w-md text-[2.2rem] font-extrabold leading-[1.1] !text-white">{t("auth.asideTitle")}</h2>
          <p className="mt-4 max-w-md text-white/70">{t("auth.asideText")}</p>
          <ul className="mt-8 grid gap-3">
            {["asidePoint1", "asidePoint2", "asidePoint3"].map((k) => (
              <li key={k} className="flex items-center gap-3 font-semibold"><span className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-brand"><Icon name="check" size={16} /></span>{t(`auth.${k}`)}</li>
            ))}
          </ul>
        </div>
        <CarSilhouette className="relative -mb-4 w-[115%] max-w-none" body="#ffffff" glass="#2a2a30" />
      </aside>
    </div>
  );
}
