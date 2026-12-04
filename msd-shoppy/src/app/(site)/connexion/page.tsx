import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/account/AuthForm";
import { getSessionKind } from "@/lib/auth";

export const metadata: Metadata = { title: "Connexion", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  const { suite } = await searchParams;
  // Déjà connecté (compte réel, pas une session invité) : on entre directement, sans refaire la connexion.
  if ((await getSessionKind()) === "user") redirect(`/auth/destination${suite ? `?suite=${encodeURIComponent(suite)}` : ""}`);
  return (
    <div className="container-page max-w-md py-8 md:py-14">
      <h1 className="text-2xl font-bold md:text-3xl">Connexion</h1>
      <p className="mb-6 mt-1 text-slate">Retrouvez vos commandes, vos favoris et votre boutique.</p>
      <AuthForm mode="signin" next={suite ?? null} />
    </div>
  );
}
