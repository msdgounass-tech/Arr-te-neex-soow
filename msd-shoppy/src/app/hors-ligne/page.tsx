import { Icon } from "@/components/ui/Icon";
export const metadata = { title: "Hors connexion", robots: { index: false } };
export const dynamic = "force-static";

export default function Offline() {
  return (
    <main className="grid min-h-dvh place-items-center bg-white p-6 text-center">
      <div><span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-mist text-slate" aria-hidden="true"><Icon name="wifi-off" size={32} /></span>
        <h1 className="mt-4 text-2xl font-bold">Pas de connexion</h1>
        <p className="mt-2 text-slate">Vérifiez votre réseau, puis réessayez. Vos commandes et votre panier sont conservés.</p>
        <a href="/" className="btn btn-primary press mt-6 inline-flex">Réessayer</a></div>
    </main>
  );
}
