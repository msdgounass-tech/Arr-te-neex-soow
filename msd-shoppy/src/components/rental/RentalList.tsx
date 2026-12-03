import Link from "next/link";
import { AdminButton } from "@/components/admin/AdminButton";
import { setRentalStatusAction } from "@/app/actions/rentals";
import { formatPrice } from "@/lib/format";

export type Rental = { id: string; status: string; start_date: string; end_date: string; quantity: number; units: number; unit: string; unit_price: number;
  estimated_total: number; deposit: number | null; phone: string; message: string; created_at: string;
  product: { title: string; slug: string } | null; shop?: { name: string; slug: string } | null };

const STATE: Record<string, [string, string]> = { pending: ["En attente", "bg-orange-soft text-orange-text"], accepted: ["Acceptée", "bg-success/10 text-success"],
  refused: ["Refusée", "bg-mist text-slate"], cancelled: ["Annulée", "bg-mist text-slate"], returned: ["Terminée", "bg-mist text-slate"] };
const d = (x: string) => new Date(x + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

/** Liste des demandes de location, vue loueur (boutique) ou vue client. */
export function RentalList({ rows, side }: { rows: Rental[]; side: "seller" | "buyer" }) {
  if (!rows.length) return <div className="card p-6 text-center text-sm text-slate">{side === "seller" ? "Aucune demande de location pour l'instant. Activez « À louer » sur vos produits." : "Vous n'avez pas encore demandé de location."}</div>;
  return (
    <ul className="space-y-3">{rows.map((r) => {
      const [label, cls] = STATE[r.status] ?? [r.status, "bg-mist"];
      return (
        <li key={r.id} className="card space-y-2 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">{r.product ? <Link href={`/p/${r.product.slug}`} className="font-semibold hover:underline">{r.product.title}</Link> : <b>Produit retiré</b>}
              {side === "buyer" && r.shop && <p className="text-xs text-slate">Chez {r.shop.name}</p>}</div>
            <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>
          </div>
          <p className="text-sm">Du <b>{d(r.start_date)}</b> au <b>{d(r.end_date)}</b> · {r.quantity > 1 ? `${r.quantity} × ` : ""}{r.units} {r.unit}{r.units > 1 && r.unit !== "mois" ? "s" : ""}</p>
          <p className="text-sm">Estimation : <b>{formatPrice(r.estimated_total)}</b>{r.deposit ? ` · caution ${formatPrice(r.deposit)}` : ""}</p>
          {side === "seller" && <p className="text-sm">Contact : <a href={`tel:+221${r.phone}`} className="link">{r.phone.replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, "$1 $2 $3 $4")}</a>{r.message ? ` · « ${r.message} »` : ""}</p>}
          <div className="flex flex-wrap gap-2">
            {side === "seller" && r.status === "pending" && <>
              <AdminButton tone="primary" label="Accepter" action={setRentalStatusAction.bind(null, r.id, "accepted")} />
              <AdminButton label="Refuser" action={setRentalStatusAction.bind(null, r.id, "refused")} /></>}
            {side === "seller" && r.status === "accepted" && <AdminButton label="Objet rendu" action={setRentalStatusAction.bind(null, r.id, "returned")} />}
            {side === "buyer" && (r.status === "pending" || r.status === "accepted") && <AdminButton tone="danger" label="Annuler" confirmText="Annuler cette demande de location ?" action={setRentalStatusAction.bind(null, r.id, "cancelled")} />}
          </div>
        </li>);
    })}</ul>
  );
}
