"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { photoUrl } from "@/lib/format";
import { addPhotosAction, removePhotoAction, reorderPhotosAction } from "@/app/(site)/proprietaire/actions";

export function PhotoManager({ vehicleId, photos, max }: { vehicleId: string; photos: string[]; max: number }) {
  const { t } = useI18n();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [order, setOrder] = useState(photos);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const move = (i: number, d: number) => {
    const next = [...order];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setOrder(next);
    start(async () => {
      const r = await reorderPhotosAction(vehicleId, next);
      if (!r.ok) { setMsg({ ok: false, text: r.message }); setOrder(order); } else router.refresh();
    });
  };

  return (
    <div className="grid gap-6">
      <form ref={form} className="card grid gap-4 p-5" onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setMsg(null);
        start(async () => {
          const r = await addPhotosAction(vehicleId, fd);
          if (!r.ok) return setMsg({ ok: false, text: r.message });
          form.current?.reset(); router.refresh();
        });
      }}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-bold">{t("vehicleEdit.photos")}</h2>
          <span className="text-sm font-semibold text-muted">{t("vehicleEdit.photosCount", { n: order.length, max })}</span>
        </div>
        <p className="text-sm text-muted">{t("vehicleEdit.photosHint")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="min-w-0 flex-1"><span className="sr-only">{t("vehicleEdit.addPhotos")}</span>
            <input name="photos" type="file" multiple required accept="image/jpeg,image/png,image/webp" disabled={order.length >= max}
              className="input file:mr-3 file:rounded-lg file:border-0 file:bg-surface file:px-3 file:py-1.5 file:font-semibold" /></label>
          <button className="btn btn-dark" disabled={pending || order.length >= max}><Icon name="upload" size={17} /> {pending ? t("common.sending") : t("vehicleEdit.upload")}</button>
        </div>
        {msg && <p role="alert" className="rounded-xl bg-danger-50 px-3 py-2.5 text-sm font-semibold text-danger">{msg.text}</p>}
      </form>

      {order.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {order.map((id, i) => (
            <li key={id} className="card overflow-hidden">
              <div className="relative aspect-[4/3] bg-surface">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrl(id)!} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                {i === 0 && <span className="chip chip-brand absolute left-2 top-2">{t("vehicleEdit.cover")}</span>}
              </div>
              <div className="flex items-center justify-between gap-1 p-2">
                <div className="flex gap-1">
                  <button type="button" className="btn btn-ghost btn-sm px-2" disabled={pending || i === 0} onClick={() => move(i, -1)} aria-label={`${t("vehicleEdit.moveUp")} (photo ${i + 1})`}><Icon name="chevronLeft" size={16} /></button>
                  <button type="button" className="btn btn-ghost btn-sm px-2" disabled={pending || i === order.length - 1} onClick={() => move(i, 1)} aria-label={`${t("vehicleEdit.moveDown")} (photo ${i + 1})`}><Icon name="chevronRight" size={16} /></button>
                </div>
                <button type="button" className="btn btn-ghost btn-sm px-2 text-danger" disabled={pending} aria-label={`${t("vehicleEdit.remove")} (photo ${i + 1})`}
                  onClick={() => start(async () => { const r = await removePhotoAction(vehicleId, id); if (!r.ok) setMsg({ ok: false, text: r.message }); else { setOrder(order.filter((x) => x !== id)); router.refresh(); } })}>
                  <Icon name="trash" size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
