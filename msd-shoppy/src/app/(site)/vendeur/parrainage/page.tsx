import { requireShopOwner } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { PageTitle } from "@/components/ui/bits";
import { ActionForm } from "@/components/account/forms";
import { CopyBlock } from "@/components/ai/AiBits";
import { setReferrerFormAction } from "@/app/actions/seller";
import { SITE } from "@/lib/site";

export const metadata = { title: "Parrainage" };

export default async function ReferralPage() {
  const { shop } = await requireShopOwner();
  const sb = await supabaseServer();
  const [{ data: code }, { count: godchildren }, { count: rewarded }] = await Promise.all([sb.rpc("my_referral_code"),
    sb.from("shops").select("id", { count: "exact", head: true }).eq("referred_by", shop.owner_id),
    sb.from("shops").select("id", { count: "exact", head: true }).eq("referred_by", shop.owner_id).not("referral_rewarded_at", "is", null)]);
  const link = `${SITE.url}/vendre?parrain=${code}`;
  const msg = `Je vends sur Shoppy by MSD, au Sénégal : boutique en ligne, Shoppy AI qui écrit tes fiches, 7 jours d'essai gratuit. Inscris-toi avec mon lien : ${link}`;
  const canSet = !shop.referred_by && Date.now() - new Date(shop.created_at).getTime() < 7 * 86400000;
  return (
    <div className="space-y-6">
      <PageTitle title="Parrainage" subtitle="Invitez d'autres vendeurs : pour chaque filleul qui s'abonne, vous recevez 1 mois offert." />
      <section className="card space-y-3 p-5">
        <p className="text-sm">Votre code : <b className="font-mono text-lg">{code as string}</b></p>
        <CopyBlock label="Message à envoyer" text={msg} />
        <a className="btn btn-whatsapp press" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(msg)}`}>Partager sur WhatsApp</a>
        <p className="text-sm text-slate">{godchildren ?? 0} boutique(s) parrainée(s) · {rewarded ?? 0} mois offert(s). Le mois est ajouté automatiquement au premier paiement validé de votre filleul.</p>
      </section>
      {canSet && (
        <section className="card p-5"><h2 className="font-semibold">Vous avez été invité par un vendeur ?</h2>
          <p className="mb-3 mt-1 text-sm text-slate">Saisissez son code dans les 7 jours après la création de votre boutique.</p>
          <ActionForm action={setReferrerFormAction} submitLabel="Enregistrer le code" className="flex gap-2"><input name="code" className="field uppercase" maxLength={6} placeholder="AB12CD" aria-label="Code parrain" /></ActionForm>
        </section>)}
    </div>
  );
}
