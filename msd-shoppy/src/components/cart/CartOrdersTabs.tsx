import Link from "next/link";

/** Onglets « Panier » et « Mes commandes » : un seul bouton de navigation pour les deux. */
export function CartOrdersTabs({ active, signedIn }: { active: "cart" | "orders"; signedIn: boolean }) {
  const tab = (on: boolean) => `press flex-1 rounded-full py-2.5 text-center text-sm font-semibold ${on ? "bg-white text-ink shadow-sm" : "text-slate"}`;
  return (
    <nav aria-label="Panier et commandes" className="mb-6 flex rounded-full bg-mist p-1">
      <Link href="/panier" aria-current={active === "cart" ? "page" : undefined} className={tab(active === "cart")}>Panier</Link>
      <Link href={signedIn ? "/compte/commandes" : "/suivi"} aria-current={active === "orders" ? "page" : undefined} className={tab(active === "orders")}>Mes commandes</Link>
    </nav>
  );
}
