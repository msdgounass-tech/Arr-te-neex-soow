import type { Metadata } from "next";
import { PageTitle } from "@/components/ui/bits";
import { TwoFactorChallenge } from "@/components/account/TwoFactor";

export const metadata: Metadata = { title: "Vérification en deux étapes", robots: { index: false } };

export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<{ suite?: string }> }) {
  const { suite } = await searchParams;
  // Redirection interne uniquement (même règle que la connexion) : jamais vers un autre site.
  const next = suite && /^\/(?![\/\\])/.test(suite) ? suite : "/compte";
  return (
    <div className="container-page max-w-md py-8">
      <PageTitle title="Vérification en deux étapes" subtitle="Ouvrez votre application d'authentification et saisissez le code affiché." />
      <TwoFactorChallenge next={next} />
    </div>
  );
}
