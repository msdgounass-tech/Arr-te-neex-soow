"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { CarSilhouette } from "@/components/brand/Logo";
import { photoUrl } from "@/lib/format";

export function Gallery({ photos, title }: { photos: string[]; title: string }) {
  const { t } = useI18n();
  const [i, setI] = useState<number | null>(null);
  useEffect(() => {
    if (i === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setI(null);
      if (e.key === "ArrowRight") setI((n) => (n === null ? n : (n + 1) % photos.length));
      if (e.key === "ArrowLeft") setI((n) => (n === null ? n : (n - 1 + photos.length) % photos.length));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, photos.length]);

  if (!photos.length) {
    return (
      <div className="speed-lines grid aspect-[16/9] place-items-center rounded-[26px] border border-line bg-surface">
        <div className="text-center"><CarSilhouette className="mx-auto w-64" /><p className="mt-2 text-sm font-semibold text-muted">{t("vehicle.noPhoto")}</p></div>
      </div>
    );
  }
  const [main, ...rest] = photos;
  return (
    <>
      <div className="grid gap-2 md:grid-cols-[2fr_1fr] md:grid-rows-2">
        <button type="button" onClick={() => setI(0)} className="group relative aspect-[16/10] overflow-hidden rounded-[22px] bg-surface md:row-span-2 md:aspect-auto md:min-h-[420px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photoUrl(main)!} alt={title} className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]" />
        </button>
        {rest.slice(0, 2).map((p, k) => (
          <button key={p} type="button" onClick={() => setI(k + 1)} className="relative hidden overflow-hidden rounded-[22px] bg-surface md:block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(p)!} alt={t("vehicle.gallery", { n: k + 2, total: photos.length })} className="h-full w-full object-cover" />
            {k === 1 && photos.length > 3 && <span className="absolute inset-0 grid place-items-center bg-ink/45 font-display text-2xl font-bold text-white">+{photos.length - 3}</span>}
          </button>
        ))}
      </div>
      {photos.length > 1 && (
        <div className="mt-2 flex gap-2 overflow-x-auto md:hidden">
          {photos.map((p, k) => (
            <button key={p} type="button" onClick={() => setI(k)} className="h-16 w-24 shrink-0 overflow-hidden rounded-xl bg-surface">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoUrl(p)!} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      {i !== null && (
        <div className="fixed inset-0 z-50 flex flex-col bg-ink/95" role="dialog" aria-modal="true" aria-label={title}>
          <div className="flex items-center justify-between p-4 text-white">
            <span className="text-sm font-semibold">{t("vehicle.gallery", { n: i + 1, total: photos.length })}</span>
            <button className="grid h-11 w-11 place-items-center rounded-full bg-white/10" onClick={() => setI(null)} aria-label={t("common.close")}><Icon name="x" /></button>
          </div>
          <div className="relative flex flex-1 items-center justify-center px-4 pb-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(photos[i])!} alt={title} className="max-h-full max-w-full rounded-2xl object-contain" />
            {photos.length > 1 && (
              <>
                <button className="absolute left-4 grid h-12 w-12 place-items-center rounded-full bg-white/15 text-white" onClick={() => setI((i - 1 + photos.length) % photos.length)} aria-label={t("common.previous")}><Icon name="chevronLeft" /></button>
                <button className="absolute right-4 grid h-12 w-12 place-items-center rounded-full bg-white/15 text-white" onClick={() => setI((i + 1) % photos.length)} aria-label={t("common.next")}><Icon name="chevronRight" /></button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
