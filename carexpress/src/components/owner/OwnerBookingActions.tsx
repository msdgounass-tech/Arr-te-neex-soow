"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { money } from "@/lib/format";
import { declareCashAction, pickedUpAction, returnedAction } from "@/app/(site)/proprietaire/actions";

export function DeclareCashButton({ bookingId, expected }: { bookingId: string; expected: number }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(expected));
  const [ok, setOk] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button className="btn btn-dark btn-sm" onClick={() => setOpen(true)}><Icon name="cash" size={16} /> {t("ownerBookings.cashDeclare")}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("ownerBookings.cashTitle")}>
        <div className="grid gap-4">
          <p className="text-sm">{t("ownerBookings.cashDue", { amount: money(expected, locale) })}</p>
          <label><span className="field-label">{t("ownerBookings.cashAmount")}</span>
            <input type="number" inputMode="numeric" className="input" min={1} max={expected} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 accent-[var(--color-brand)]" checked={ok} onChange={(e) => setOk(e.target.checked)} /> {t("ownerBookings.cashConfirm")}</label>
          {msg && <p role="alert" className="text-sm font-semibold text-danger">{msg}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button className="btn btn-ghost" onClick={() => setOpen(false)}>{t("common.cancel")}</button>
            <button className="btn btn-primary" disabled={pending || !ok || !(Number(amount) > 0)} onClick={() => start(async () => {
              const r = await declareCashAction(bookingId, Number(amount));
              if (!r.ok) return setMsg(r.message);
              setOpen(false); router.refresh();
            })}>{t("ownerBookings.cashDeclare")}</button>
          </div>
        </div>
      </Modal>
    </>
  );
}

export function HandoverButton({ bookingId, kind }: { bookingId: string; kind: "pickup" | "return" }) {
  const { t } = useI18n();
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-col">
      <button className="btn btn-primary btn-sm" disabled={pending} onClick={() => start(async () => {
        const r = kind === "pickup" ? await pickedUpAction(bookingId) : await returnedAction(bookingId);
        if (!r.ok) return setMsg(r.message);
        router.refresh();
      })}><Icon name={kind === "pickup" ? "key" : "checkCircle"} size={16} /> {t(kind === "pickup" ? "ownerBookings.pickedUp" : "ownerBookings.returned")}</button>
      {msg && <span role="alert" className="mt-1 text-xs font-semibold text-danger">{msg}</span>}
    </span>
  );
}
