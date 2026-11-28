"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { t, readLang, type Key } from "@/lib/i18n";
import { Icon } from "@/components/ui/Icon";

const ITEMS = [
  { href: "/", label: "Accueil", key: "nav_home", icon: "home" },
  { href: "/explorer", label: "Explorer", key: "nav_explore", icon: "compass" },
  { href: "/vendre", label: "Vendre", key: "nav_sell", icon: "store", center: true },
  { href: "/favoris", label: "Favoris", key: "nav_favorites", icon: "heart" },
  { href: "/compte", label: "Compte", key: "nav_account", icon: "user" },
];

export function BottomNav() {
  const [lang, setLang] = useState<"fr" | "wo">("fr");
  useEffect(() => { setLang(readLang(document.cookie.match(/(?:^|; )lang=(\w+)/)?.[1])); }, []);
  const path = usePathname();
  const isActive = (href: string) => href === "/" ? path === "/" : path === href || path.startsWith(href + "/") ||
    (href === "/vendre" && path.startsWith("/vendeur"));
  return (
    <nav aria-label="Navigation" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 shadow-[0_-6px_20px_-14px_rgb(23_32_51/0.25)] backdrop-blur-sm md:hidden">
      <ul className="mx-auto grid h-16 max-w-md grid-cols-5">
        {ITEMS.map((it) => {
          const active = isActive(it.href);
          if (it.center) {
            return (
              <li key={it.href} className="flex justify-center">
                <Link href={it.href} aria-current={active ? "page" : undefined}
                  className="press -mt-5 flex flex-col items-center gap-1 text-[11px] font-semibold text-orange-text">
                  <span className="grid h-14 w-14 place-items-center rounded-2xl bg-orange-strong text-white shadow-[0_8px_20px_-6px_rgb(201_72_11/0.6)] ring-4 ring-white">
                    <Icon name={it.icon} size={26} />
                  </span>
                  {lang === "wo" ? t("wo", it.key as Key) : it.label}
                </Link>
              </li>
            );
          }
          return (
            <li key={it.href}>
              <Link href={it.href} aria-current={active ? "page" : undefined}
                className={`press relative flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium ${active ? "font-semibold text-orange-text" : "text-slate"}`}>
                {active && <span aria-hidden="true" className="absolute top-0 h-1 w-8 rounded-b-full bg-orange-strong" />}
                <Icon name={it.icon} size={22} filled={active && it.icon === "heart"} strokeWidth={active ? 2.2 : 1.8} />
                {lang === "wo" ? t("wo", it.key as Key) : it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
