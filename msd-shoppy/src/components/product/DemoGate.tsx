"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";
import { Icon } from "@/components/ui/Icon";
import type { Session } from "@supabase/supabase-js";

/**
 * Produits des boutiques de démonstration : la commande et les messages sont réservés aux comptes de démonstration
 * (la base le vérifie aussi). Un vrai visiteur ne laisse ainsi aucune coordonnée dans un compte partagé.
 */
export function DemoGate({ children }: { children: React.ReactNode }) {
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    void supabaseBrowser().auth.getSession().then(({ data }: { data: { session: Session | null } }) => setDemo(Boolean(data.session?.user.email?.endsWith("@demo.msdshoppy.sn"))));
  }, []);
  if (demo) return <>{children}</>;
  return (
    <div className="rounded-2xl border border-line bg-mist p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-ink"><Icon name="info" size={18} /> Produit de démonstration</p>
      <p className="mt-1 text-slate">Ce produit est fictif : il ne peut pas être commandé et sa boutique ne peut pas être contactée.</p>
      {isDemoMode && <Link href="/demo" className="link mt-2 inline-block font-semibold">Essayer avec un compte de démonstration</Link>}
    </div>
  );
}
