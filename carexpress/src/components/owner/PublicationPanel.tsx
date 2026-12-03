"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { StatusChip } from "@/components/ui/StatusChip";
import { date } from "@/lib/format";
import { deleteVehicleAction, featuredAction, pauseVehicleAction, submitVehicleAction } from "@/app/(site)/proprietaire/actions";

export function PublicationPanel({ vehicleId, status, rejectionReason, missing, pendingValidation, featuredUntil, requests }: {
  vehicleId: string; status: string; rejectionReason: string | null; missing: string[]; pendingValidation: string[];
  featuredUntil: string | null; requests: { id: string; days: number; status: string; created_at: string }[];
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [days, setDays] = useState("7");
  const [note, setNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; message?: string; fields?: Record<string, string> }>, okText: string) => start(async () => {
    const r = await fn();
    if (!r.ok) {
      const miss = r.fields?._missing?.split(",").map((m) => t(`enums.missing.${m}`)).join(", ");
      return setMsg({ ok: false, text: miss ? `${r.message} ${miss}` : r.message || "" });
    }
    setMsg({ ok: true, text: okText }); router.refresh();
  });
  const featuredActive = featuredUntil && new Date(featuredUntil) > new Date();
  const hasPending = requests.some((r) => r.status === "pending");

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <section className="card grid h-fit min-w-0 gap-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">{t("vehicleEdit.status")}</h2>
          <StatusChip status={status} label={t(`enums.vehicleStatus.${status}`)} />
        </div>
        {status === "rejected" && rejectionReason && <p className="rounded-xl bg-danger-50 px-3 py-2.5 text-sm font-semibold text-danger">{t("vehicleEdit.rejected", { reason: rejectionReason })}</p>}
        {status === "suspended" && <p className="rounded-xl bg-danger-50 px-3 py-2.5 text-sm font-semibold text-danger">{t("vehicleEdit.suspended")}</p>}
        {["draft", "rejected"].includes(status) && (
          <>
            <h3 className="text-sm font-bold">{t("vehicleEdit.checklist")}</h3>
            {missing.length === 0 ? <p className="flex items-center gap-2 text-sm font-semibold text-success"><Icon name="checkCircle" size={18} /> {t("vehicleEdit.checklistOk")}</p> : (
              <ul className="grid gap-1.5 text-sm" aria-label={t("vehicleEdit.checklist")}>
                {missing.map((m) => <li key={m} className="flex items-center gap-2"><Icon name="xCircle" size={16} className="text-danger" /> {t(`enums.missing.${m}`)}</li>)}
              </ul>
            )}
          </>
        )}
        {pendingValidation.length > 0 && ["draft", "rejected", "pending_review"].includes(status) && (
          <div className="rounded-xl bg-surface p-3 text-sm">
            <p className="font-semibold">{t("vehicleEdit.checklistValidation")}</p>
            <ul className="mt-1 grid gap-1 text-muted">{pendingValidation.map((m) => <li key={m} className="flex items-center gap-2"><Icon name="clock" size={15} /> {t(`enums.missing.${m}`)}</li>)}</ul>
          </div>
        )}
        {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl px-3 py-2.5 text-sm font-semibold ${msg.ok ? "bg-success-50 text-success" : "bg-danger-50 text-danger"}`}>{msg.text}</p>}
        <div className="flex flex-wrap gap-2">
          {["draft", "rejected"].includes(status) && (
            <button className="btn btn-primary" disabled={pending || missing.length > 0} onClick={() => run(() => submitVehicleAction(vehicleId), t("vehicleEdit.submitted"))}>
              <Icon name="checkCircle" size={17} /> {t("vehicleEdit.submit")}</button>
          )}
          {status === "published" && <button className="btn btn-outline" disabled={pending} onClick={() => run(() => pauseVehicleAction(vehicleId, true), t("vehicleEdit.paused"))}>{t("vehicleEdit.pause")}</button>}
        </div>
      </section>

      <section className="card grid h-fit min-w-0 gap-4 p-5">
        <h2 className="flex items-center gap-2 text-base font-bold"><Icon name="sparkle" size={18} className="text-brand" /> {t("vehicleEdit.featured")}</h2>
        <p className="text-sm text-muted">{t("vehicleEdit.featuredHint")}</p>
        {featuredActive && <p className="rounded-xl bg-brand-50 px-3 py-2.5 text-sm font-semibold text-brand-700">{t("vehicleEdit.featuredActive", { date: date(featuredUntil, locale) })}</p>}
        {status !== "published" ? <p className="text-sm font-semibold text-muted">{t("vehicleEdit.featuredOnlyPublished")}</p> : !hasPending && (
          <form className="grid gap-3 sm:grid-cols-[120px_minmax(0,1fr)]" onSubmit={(e) => { e.preventDefault(); run(() => featuredAction(vehicleId, Number(days), note), t("vehicleEdit.featuredSent")); }}>
            <label><span className="field-label">{t("vehicleEdit.featuredDays")}</span><input type="number" min={1} max={90} className="input" value={days} onChange={(e) => setDays(e.target.value)} /></label>
            <label><span className="field-label">{t("vehicleEdit.featuredMessage")}</span><input className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <button className="btn btn-dark justify-self-start sm:col-span-2" disabled={pending}>{t("vehicleEdit.featuredRequest")}</button>
          </form>
        )}
        {requests.length > 0 && (
          <ul className="grid gap-2 text-sm">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface px-3 py-2">
                <span>{date(r.created_at, locale)} · {r.days} j</span>
                <StatusChip status={r.status === "approved" ? "approved" : r.status} label={t(`vehicleEdit.featuredStatus.${r.status}`)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card grid h-fit gap-3 border-danger/30 p-5 xl:col-span-2">
        <h2 className="text-base font-bold text-danger">{t("vehicleEdit.danger")}</h2>
        <p className="text-sm text-muted">{t("vehicleEdit.dangerHint")}</p>
        <button className="btn btn-outline justify-self-start text-danger" onClick={() => setConfirmDelete(true)}><Icon name="trash" size={16} /> {t("vehicleEdit.danger")}</button>
        <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title={t("vehicleEdit.danger")}>
          <div className="grid gap-4">
            <p className="text-sm">{t("vehicleEdit.dangerHint")}</p>
            {msg && !msg.ok && <p role="alert" className="text-sm font-semibold text-danger">{msg.text}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>{t("common.cancel")}</button>
              <button className="btn btn-dark" disabled={pending} onClick={() => start(async () => {
                const r = await deleteVehicleAction(vehicleId);
                if (r && !r.ok) setMsg({ ok: false, text: r.message });
              })}>{t("vehicleEdit.deleteConfirm")}</button>
            </div>
          </div>
        </Modal>
      </section>
    </div>
  );
}
