"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { Toaster } from "@/components/ui/Toaster";
import { favorites } from "@/lib/store/favorites";
import { supabaseLazy } from "@/lib/supabase/lazy";
import { isSupabaseConfigured } from "@/lib/env";
import type { AuthChangeEvent } from "@supabase/supabase-js";

export function Providers({ userId, children }: { userId: string | null; children: React.ReactNode }) {
  const router = useRouter();
  useEffect(() => { void favorites.syncWithAccount(userId); }, [userId]);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    // Chargé après l'affichage : suit les connexions/déconnexions faites dans un autre onglet.
    let unsub: (() => void) | undefined; let gone = false;
    void supabaseLazy().then((sb) => {
      if (gone) return;
      const { data } = sb.auth.onAuthStateChange((event: AuthChangeEvent) => {
        if (event === "SIGNED_IN" || event === "SIGNED_OUT") router.refresh();
      });
      unsub = () => data.subscription.unsubscribe();
    });
    return () => { gone = true; unsub?.(); };
  }, [router]);
  return (
    <MotionProvider>
      {children}
      <Toaster />
    </MotionProvider>
  );
}
