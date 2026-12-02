"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import { Icon } from "@/components/ui/Icon";
import { useI18n } from "@/i18n/client";
import { toggleFavoriteAction } from "@/app/actions";

export function FavoriteButton({ vehicleId, initial, loggedIn = true, className }: { vehicleId: string; initial: boolean; loggedIn?: boolean; className?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={t("nav.favorites")}
      disabled={pending}
      onClick={() => {
        if (!loggedIn) return router.push(`/connexion?suite=/voitures/${vehicleId}`);
        start(async () => {
          const r = await toggleFavoriteAction(vehicleId);
          if (r.ok) setOn(!!r.data);
        });
      }}
      className={clsx("relative z-10 grid h-10 w-10 place-items-center rounded-full bg-white/95 shadow-card backdrop-blur transition hover:scale-105", className)}
    >
      <Icon name="heart" size={19} className={clsx(on ? "fill-brand text-brand" : "text-ink")} />
    </button>
  );
}
