"use client";

import Link from "next/link";
import { clsx } from "clsx";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { CarSilhouette } from "@/components/brand/Logo";
import { money, photoUrl } from "@/lib/format";
import { FavoriteButton } from "./FavoriteButton";
import type { VehicleCard as Card } from "@/server/services/vehicles";

export function VehicleCard({
  v, favorite, canFavorite, query = "", compare,
}: {
  v: Card; favorite?: boolean; canFavorite?: boolean; query?: string;
  compare?: { selected: boolean; toggle: () => void; disabled: boolean };
}) {
  const { t, locale } = useI18n();
  const href = `/voitures/${v.id}${query ? `?${query}` : ""}`;
  const price = v.fromPrice;
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-[22px] border border-line bg-white transition duration-300 hover:-translate-y-0.5 hover:border-transparent hover:shadow-lift">
      <Link href={href} className="relative block aspect-[4/3] overflow-hidden bg-surface" aria-label={v.title}>
        {v.photoId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl(v.photoId)!} alt={v.title} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]" />
        ) : (
          <div className="speed-lines grid h-full place-items-center bg-gradient-to-br from-surface to-white">
            <CarSilhouette className="w-3/4 opacity-90" />
          </div>
        )}
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {v.featured && (
            <span className="chip bg-brand text-white shadow-brand"><Icon name="sparkle" size={13} /> {t("common.featured")}</span>
          )}
          <span className="chip bg-white/95 text-ink backdrop-blur">{t(`enums.categoryOne.${v.category}`)}</span>
        </div>
      </Link>
      {canFavorite && (
        <div className="absolute right-3 top-3">
          <FavoriteButton vehicleId={v.id} initial={!!favorite} />
        </div>
      )}
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-[1.02rem] font-bold leading-snug">
              <Link href={href} className="after:absolute after:inset-0 after:content-[''] focus:outline-none">
                {v.make} {v.model} <span className="font-semibold text-muted">{v.year}</span>
              </Link>
            </h3>
            <p className="mt-1 flex items-center gap-1 truncate text-sm text-muted">
              <Icon name="pin" size={14} />
              {v.zoneName ? `${v.zoneName}, ${v.cityName}` : v.cityName}
              {v.distanceKm !== null && <span className="text-subtle"> · {t("search.distance", { km: v.distanceKm })}</span>}
            </p>
          </div>
          {v.ratingCount > 0 && (
            <span className="flex shrink-0 items-center gap-1 text-sm font-bold text-ink">
              <Icon name="star" size={15} className="fill-brand text-brand" /> {v.ratingAvg.toFixed(1)}
              <span className="font-medium text-subtle">({v.ratingCount})</span>
            </span>
          )}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1.5 text-[0.8rem] font-semibold text-ink-2">
          <li className="flex items-center gap-1"><Icon name="seat" size={15} className="text-muted" /> {v.seats}</li>
          <li className="flex items-center gap-1"><Icon name="gear" size={15} className="text-muted" /> {t(`enums.transmission.${v.transmission}`)}</li>
          <li className="flex items-center gap-1"><Icon name="fuel" size={15} className="text-muted" /> {t(`enums.fuel.${v.fuel}`)}</li>
        </ul>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {v.offersWithDriver && <span className="chip bg-surface text-ink-2"><Icon name="driver" size={13} /> {t("search.withDriverShort")}</span>}
          {v.offersSelfDrive && <span className="chip bg-surface text-ink-2"><Icon name="steering" size={13} /> {t("search.selfDriveShort")}</span>}
          {v.deliveryAvailable && <span className="chip bg-surface text-ink-2"><Icon name="truck" size={13} /> {t("search.deliveryShort")}</span>}
        </div>
        <div className="mt-auto flex items-end justify-between gap-2 pt-4">
          <p className="leading-tight">
            <span className="text-xs font-semibold text-muted">{t("common.from")} </span>
            <span className="font-display text-xl font-bold text-ink">{money(price, locale)}</span>
            <span className="text-xs font-semibold text-muted"> {t("common.perDay")}</span>
          </p>
          {compare && (
            <button
              type="button"
              onClick={compare.toggle}
              disabled={compare.disabled && !compare.selected}
              aria-pressed={compare.selected}
              className={clsx("relative z-10 chip border transition", compare.selected ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-ink disabled:opacity-40")}
            >
              <Icon name={compare.selected ? "check" : "compare"} size={13} /> {t("search.compare")}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
