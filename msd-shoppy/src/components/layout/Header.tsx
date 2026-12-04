import Link from "next/link";
import { Logo } from "./Logo";
import { CartLink } from "./CartLink";
import { HeaderSearch } from "./HeaderSearch";
import { LangSwitcher } from "./LangSwitcher";
import { Icon } from "@/components/ui/Icon";
import type { Lang } from "@/lib/i18n";

/** En-tête épuré : logo, recherche (ordinateur), langue, notifications, messages, favoris, panier. */
export function Header({ signedIn, unread, lang }: { signedIn: boolean; unread: number; lang: Lang }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-white/95 backdrop-blur-sm">
      <div className="container-page flex h-16 items-center gap-3">
        <Logo />
        <div className="hidden flex-1 md:block md:max-w-lg">
          <HeaderSearch />
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <LangSwitcher lang={lang} />
          {signedIn && (
            <Link href="/notifications" className="press relative grid h-10 w-10 place-items-center rounded-full hover:bg-mist"
              aria-label={unread ? `Notifications, ${unread} non lue${unread > 1 ? "s" : ""}` : "Notifications"}>
              <Icon name="bell" size={22} />
              {unread > 0 && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-orange ring-2 ring-white" />}
            </Link>
          )}
          <Link href="/messages" className="press grid h-10 w-10 place-items-center rounded-full hover:bg-mist active:bg-orange-soft" aria-label="Messages">
            <Icon name="message" size={22} />
          </Link>
          <Link href="/favoris" className="press grid h-10 w-10 place-items-center rounded-full hover:bg-mist active:bg-orange-soft" aria-label="Favoris">
            <Icon name="heart" size={22} />
          </Link>
          <Link href="/ventes-flash" className="press hidden h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold text-orange-text hover:bg-mist md:flex">
            <Icon name="bolt" size={18} filled />Ventes flash</Link>
          <span className="hidden md:block"><CartLink /></span>
          <Link href="/compte" className="press hidden h-10 items-center rounded-full px-3 text-sm font-semibold hover:bg-mist md:flex">Compte</Link>
          <Link href="/vendre" className="press hidden h-10 items-center rounded-full px-3 text-sm font-semibold text-orange-text hover:bg-mist md:flex">Vendre</Link>
        </div>
      </div>
    </header>
  );
}
