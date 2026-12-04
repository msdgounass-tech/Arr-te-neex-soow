import { requireShopOwner } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle, Pill } from "@/components/ui/bits";
import { PlanPicker } from "@/components/seller/PlanPicker";
import { PlanBenefits } from "@/components/seller/PlanBenefits";
import { Icon } from "@/components/ui/Icon";
import { declarePaymentAction } from "@/app/actions/seller";
import { formatDate, formatPrice } from "@/lib/format";
import type { SubscriptionPayment, SubscriptionPlan, SubscriptionStatus } from "@/lib/types";

export const metadata = { title: "Abonnement" };
const LABEL: Record<SubscriptionStatus, [string, "success" | "warning" | "danger" | "orange"]> = {
  trial: ["Essai gratuit", "orange"], active: ["Abonnement actif", "success"], pending_payment: ["Paiement en attente", "warning"],
  expired: ["Abonnement expiré", "danger"], suspended: ["Compte suspendu", "danger"],
};

export default async function SubscriptionPage() {
  const { subscription, status } = await requireShopOwner();
  const sb = await supabaseServer();
  const [{ data: plans }, { data: limits }, { data: payments }] = await Promise.all([
    sb.from("subscription_plans").select("*").eq("active", true).order("price_xof"),
    sb.from("plan_features").select("plan_code, feature, level, monthly_quota"),
    sb.from("subscription_payments").select("*").order("created_at", { ascending: false }).limit(20)]);
  const ps = (plans ?? []) as SubscriptionPlan[];
  const pays = (payments ?? []) as SubscriptionPayment[];
  const hasPending = pays.some((p) => p.status === "pending");
  const [label, tone] = LABEL[status];
  return (
    <div className="space-y-6">
      <PageTitle title="Abonnement" />
      <section className="relative overflow-hidden rounded-[1.75rem] bg-ink p-5 text-white md:p-7">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-orange-strong/40 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#ffcf9e]"><Icon name="crown" size={14} /> Votre abonnement</span>
            <p className="mt-2 font-display text-2xl font-bold md:text-3xl">
              {status === "trial" ? "Essai gratuit : tout Pro est ouvert" : status === "active" ? `Formule ${ps.find((x) => x.code === subscription?.plan_code)?.name ?? ""}` : label}</p>
          </div>
          <Pill tone={tone}>{label}</Pill>
        </div>
        <p className="relative mt-3 max-w-2xl text-sm text-white/75">
          {status === "trial" && subscription && `Votre essai se termine le ${formatDate(subscription.trial_ends_at, true)}. Choisissez votre formule pour continuer sans interruption.`}
          {status === "active" && subscription?.current_period_end && `Active jusqu'au ${formatDate(subscription.current_period_end)}. Un rappel vous est envoyé avant l'échéance.`}
          {status === "pending_payment" && "Votre paiement est en cours de vérification. Votre boutique sera réactivée dès sa validation."}
          {status === "expired" && "Votre boutique est temporairement invisible. Vos produits, commandes et historique sont conservés : réactivez votre abonnement pour reprendre."}
          {status === "suspended" && "Votre compte vendeur est suspendu. Contactez l'assistance pour en connaître la raison."}
        </p>
        <p className="relative mt-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs text-white/85"><Icon name="shield" size={14} /> Shoppy by MSD ne prélève aucune commission sur vos ventes.</p>
      </section>

      <PlanBenefits />

      <section className="space-y-4">
        <div className="text-center"><h2 className="font-display text-2xl font-bold md:text-3xl">Choisissez votre formule</h2>
          <p className="mx-auto mt-1 max-w-xl text-sm text-slate">Sans engagement. À l'expiration, rien n'est supprimé : vos produits et commandes sont conservés.</p></div>
        <PlanPicker plans={ps} current={status === "active" ? subscription?.plan_code ?? null : null} limits={(limits ?? []) as never}
          action={hasPending || status === "suspended" ? undefined : declarePaymentAction} />
        {hasPending && <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">Un paiement est en cours de vérification. Vous pourrez en déclarer un autre après son traitement.</p>}
      </section>

      {pays.length > 0 && (
        <section className="card p-5"><h2 className="font-semibold">Historique des paiements</h2>
          <ul className="mt-3 divide-y divide-line text-sm">{pays.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2"><span>{formatDate(p.created_at)} · {ps.find((x) => x.code === p.plan_code)?.name ?? "Formule"} {p.cycle === "yearly" ? "annuelle" : "mensuelle"}{p.amount != null ? ` · ${formatPrice(p.amount)}` : ""} · {p.method === "wave" ? "Wave" : p.method === "orange_money" ? "Orange Money" : "Autre"} · {p.reference}</span>
              <Pill tone={p.status === "validated" ? "success" : p.status === "rejected" ? "danger" : "warning"}>{p.status === "validated" ? "Validé" : p.status === "rejected" ? "Refusé" : "En vérification"}</Pill></li>))}</ul></section>
      )}
    </div>
  );
}
