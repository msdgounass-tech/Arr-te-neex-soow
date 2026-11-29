"use client";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { PhotoSearchButton } from "@/components/layout/HeaderSearch";

/** Barre de recherche de l'accueil : ouvre la page de recherche (historique, tendances, budget) ou cherche par photo. */
export function SearchLauncher({ placeholder = "Je cherche…" }: { placeholder?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="relative">
      <Link href="/recherche" className="press flex h-14 w-full items-center gap-3 rounded-2xl bg-white pl-4 pr-16 text-base text-slate shadow-[0_10px_30px_-12px_rgb(23_32_51/0.35)]">
        <Icon name="search" size={22} className="shrink-0 text-ink" />
        <span className="truncate">{busy ? "Shoppy AI regarde votre photo…" : placeholder}</span>
      </Link>
      <PhotoSearchButton onBusy={setBusy} size={22} className="absolute right-2 top-1/2 h-11 w-11 -translate-y-1/2" />
    </div>
  );
}
