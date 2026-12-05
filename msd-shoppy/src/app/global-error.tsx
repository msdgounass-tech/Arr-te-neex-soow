"use client";
// Dernier recours : erreur dans la mise en page générale (aucune donnée technique n'est affichée).
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="fr">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#ffffff", color: "#172033" }}>
        <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
          <div>
            <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Shoppy by MSD est momentanément indisponible</h1>
            <p style={{ margin: "0 0 20px", color: "#5b6475" }}>Vérifiez votre connexion puis réessayez. Vos commandes et votre panier sont conservés.</p>
            <button type="button" onClick={reset} style={{ background: "#F26B1D", color: "#fff", border: 0, borderRadius: 999, padding: "12px 22px", fontSize: 16, fontWeight: 600 }}>Réessayer</button>
            <p style={{ marginTop: 16 }}><a href="/" style={{ color: "#B4500F" }}>Revenir à l&apos;accueil</a></p>
          </div>
        </main>
      </body>
    </html>
  );
}
