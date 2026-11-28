import { CopyBlock } from "@/components/ai/AiBits";
import { formatPrice } from "@/lib/format";

/** Catalogue WhatsApp prêt à envoyer + réponses rapides (à enregistrer dans WhatsApp Business). Gratuit, sans IA. */
export function WhatsAppKit({ shopName, shopUrl, products }: { shopName: string; shopUrl: string; products: { title: string; price: number; url: string }[] }) {
  const catalogue = [`🛍️ *${shopName}* — nos produits`, "", ...products.slice(0, 30).map((p) => `• ${p.title} — *${formatPrice(p.price)}*\n  ${p.url}`), "",
    `Toute la boutique : ${shopUrl}`, "Commandez sur Shoppy by MSD ou répondez à ce message 🙏"].join("\n");
  const replies: [string, string][] = [
    ["Accueil", `Bonjour et bienvenue chez ${shopName} 👋 Comment puis-je vous aider ? Vous pouvez aussi voir tous nos produits ici : ${shopUrl}`],
    ["Commande reçue", `Merci pour votre commande ! Je la confirme dès que possible et je vous tiens informé(e) de la livraison.`],
    ["Livraison", `Nous livrons selon les zones indiquées sur notre boutique. Indiquez-moi votre quartier et je vous confirme le délai et les frais.`],
    ["Paiement", `Vous pouvez payer à la livraison, par Wave ou par Orange Money (selon ce qui est indiqué sur la commande).`],
    ["Rupture", `Ce produit est momentanément épuisé. Je peux vous prévenir dès son retour, ou vous proposer un article similaire.`],
    ["Remerciement", `Merci pour votre confiance 🙏 Si vous êtes satisfait(e), laissez-nous un avis sur Shoppy by MSD : cela nous aide beaucoup !`],
  ];
  return (
    <section className="card space-y-4 p-5">
      <div><h2 className="font-semibold">Kit WhatsApp</h2>
        <p className="mt-1 text-sm text-slate">Envoyez votre catalogue en un message, et enregistrez ces réponses comme « réponses rapides » dans WhatsApp Business.</p></div>
      <CopyBlock label="Mon catalogue (à copier dans WhatsApp)" text={catalogue} />
      <details><summary className="cursor-pointer text-sm font-semibold">Réponses rapides ({replies.length})</summary>
        <div className="mt-3 space-y-3">{replies.map(([l, t]) => <CopyBlock key={l} label={l} text={t} />)}</div></details>
      <p className="text-xs text-slate">Besoin d'une réponse sur mesure ? <a className="link" href="/vendeur/ia/fidelisation">Shoppy AI rédige une réponse à un client</a>.</p>
    </section>
  );
}
