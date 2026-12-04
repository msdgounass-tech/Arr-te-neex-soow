import { Icon } from "@/components/ui/Icon";

/** Ce que chaque outil apporte concrètement au vendeur (sans promesse chiffrée). */
const BENEFITS = [
  ["bolt", "Ventes flash", "Créez l'urgence : une remise limitée dans le temps, un compte à rebours et une page dédiée dans la barre de navigation.", "Dès Starter"],
  ["trending", "À la une", "Vos meilleurs produits dans le rail « À la une » de l'accueil, vu par chaque visiteur.", "Pro"],
  ["bell", "Relance des intéressés", "Prévenez les clients qui ont mis votre produit en favori, uniquement s'ils l'ont accepté.", "Pro"],
  ["sparkles", "Shoppy AI", "Fiches produits, publicités, analyse des ventes, des prix et de la concurrence.", "Dès Starter"],
  ["megaphone", "Campagnes sponsorisées", "Des emplacements « Sponsorisé » ciblés par catégorie, avec affichages et clics mesurés.", "Business"],
  ["users", "Employés", "Vos vendeurs gèrent produits et commandes avec leur propre compte, sans votre mot de passe.", "Business"],
] as const;

export function PlanBenefits({ title = "Ce que votre abonnement vous ouvre" }: { title?: string }) {
  return (
    <section>
      <h2 className="font-display text-xl font-bold md:text-2xl">{title}</h2>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {BENEFITS.map(([icon, name, text, plan]) => (
          <li key={name} className="group relative overflow-hidden rounded-2xl border border-line bg-white p-4 transition-shadow hover:shadow-md">
            <div aria-hidden className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-orange-soft/70 transition-transform group-hover:scale-125" />
            <span className="relative grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-orange-strong to-[#f8a25c] text-white shadow-sm"><Icon name={icon} size={22} /></span>
            <b className="relative mt-3 flex items-center justify-between gap-2">{name}<span className="rounded-full bg-mist px-2 py-0.5 text-[11px] font-semibold text-slate">{plan}</span></b>
            <p className="relative mt-1 text-sm text-slate">{text}</p>
          </li>))}
      </ul>
    </section>
  );
}
