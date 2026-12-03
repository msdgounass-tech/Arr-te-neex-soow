import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { currentLocale, requireUserPage } from "@/server/session";
import { tr } from "@/i18n";
import { paymentStatus } from "@/server/services/bookings";
import { integrations } from "@/server/env";
import { PaymentReturn } from "@/components/booking/PaymentReturn";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  return { title: tr(await currentLocale(), "booking.returnTitle"), robots: { index: false } };
}

/** Page de retour du prestataire : n'enregistre RIEN par elle-même, elle affiche l'état confirmé côté serveur. */
export default async function PaymentReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const user = await requireUserPage(`/paiement/retour/${id}`);
  const st = await paymentStatus(id, user.id).catch(() => null);
  if (!st) notFound();
  const locale = await currentLocale();
  const integ = integrations();
  const state = ["paid", "deposit_paid"].includes(st.paymentStatus) ? "success"
    : st.status === "expired" ? "expired"
    : !st.lastPayment || ["failed", "cancelled"].includes(st.lastPayment.status) ? "failed" : "pending";
  return (
    <div className="container-cx max-w-xl py-14">
      <PaymentReturn
        bookingId={id}
        reference={st.reference}
        state={state}
        canRetry={st.status === "pending_payment"}
        providers={(["wave", "orange_money", "card"] as const).filter((p) => integ[p])}
        holdExpiresAt={st.holdExpiresAt}
        payKind={st.paymentPlan === "deposit" ? "deposit" : "full"}
      />
      <p className="mt-6 text-center"><Link href={`/compte/reservations/${id}`} className="font-semibold text-brand-700 hover:underline">{tr(locale, "booking.viewBooking")}</Link></p>
    </div>
  );
}
