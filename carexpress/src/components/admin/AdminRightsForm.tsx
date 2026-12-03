"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { setAdminAction } from "@/app/(site)/admin/actions";

const PERMS = ["users", "vehicles", "bookings", "payments", "payouts", "documents", "disputes", "reviews", "featured", "support", "settings", "admins"];

export function AdminRightsForm({ userId, current, canSuper }: { userId: string; current: { isSuper: boolean; permissions: string[] } | null; canSuper: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  const [isSuper, setSuper] = useState(!!current?.isSuper);
  const [perms, setPerms] = useState<string[]>(current?.permissions || []);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const run = (input: { isSuper: boolean; permissions: string[] } | null) => start(async () => {
    const r = await setAdminAction(userId, input);
    setMsg(r.ok ? { ok: true, text: t("admin.saved") } : { ok: false, text: r.message });
    if (r.ok) router.refresh();
  });
  return (
    <section className="card grid gap-3 p-5">
      <h2 className="text-base font-bold">{t("adminUsers.adminRole")}</h2>
      {canSuper && <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-[var(--color-brand)]" checked={isSuper} onChange={(e) => setSuper(e.target.checked)} /> {t("adminUsers.superAdmin")}</label>}
      {!isSuper && (
        <fieldset><legend className="field-label">{t("adminUsers.permissions")}</legend>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 xl:grid-cols-1">
            {PERMS.map((p) => (
              <label key={p} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[var(--color-brand)]" checked={perms.includes(p)}
                onChange={(e) => setPerms(e.target.checked ? [...perms, p] : perms.filter((x) => x !== p))} /> {t(`adminUsers.perm.${p}`)}</label>
            ))}
          </div>
        </fieldset>
      )}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm font-semibold ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-dark btn-sm" disabled={pending || (!isSuper && perms.length === 0)} onClick={() => run({ isSuper, permissions: isSuper ? [] : perms })}>{t("adminUsers.saveAdmin")}</button>
        {current && <button className="btn btn-outline btn-sm text-danger" disabled={pending} onClick={() => run(null)}>{t("adminUsers.removeAdmin")}</button>}
      </div>
    </section>
  );
}
