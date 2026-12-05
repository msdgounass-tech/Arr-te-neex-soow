import Link from "next/link";
import { LangSwitcher } from "./LangSwitcher";
import type { Lang } from "@/lib/i18n";

/** Pied de page minimal : la navigation se fait par l'en-tête et la barre du bas. */
export function Footer({ lang }: { lang: Lang }) {
  return (
    <footer className="mt-12 border-t border-line/70 bg-white pb-24 md:pb-0">
      <div className="container-page flex flex-wrap items-center justify-center gap-x-5 gap-y-2 py-6 text-xs text-slate md:justify-between">
        <span className="flex items-center gap-3"><span>© {new Date().getFullYear()} Shoppy by MSD</span><LangSwitcher lang={lang} up /></span>
        <nav aria-label="Liens utiles" className="flex flex-wrap justify-center gap-x-5 gap-y-2">
          <Link href="/aide" className="hover:text-ink">Aide</Link>
          <a href="/?visite=1" className="hover:text-ink">Visite guidée</a>
          <Link href="/suivi" className="hover:text-ink">Suivre une commande</Link>
          <Link href="/petites-annonces" className="hover:text-ink">Petites annonces</Link>
          <Link href="/location" className="hover:text-ink">Location</Link>
          <Link href="/aide/conditions" className="hover:text-ink">Conditions</Link>
          <Link href="/aide/confidentialite" className="hover:text-ink">Confidentialité</Link>
          <Link href="/aide/mentions-legales" className="hover:text-ink">Mentions légales</Link>
        </nav>
      </div>
    </footer>
  );
}
