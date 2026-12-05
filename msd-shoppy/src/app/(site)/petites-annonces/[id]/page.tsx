import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { getUser } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import { Icon } from "@/components/ui/Icon";
import { FadeImage } from "@/components/motion/FadeImage";
import { ContactReveal } from "@/components/classifieds/ContactReveal";
import { CL_COLUMNS, clKind, clCategory, clFlash, type Classified } from "@/lib/classifieds";
import { FlashCountdown } from "@/components/product/FlashCountdown";

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const sb = await supabaseServer();
  const { data } = await sb.from("classifieds").select(CL_COLUMNS).eq("id", id).maybeSingle();
  return data as Classified | null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const c = await load((await params).id);
  return c ? { title: c.title, description: c.body.slice(0, 150), openGraph: c.images?.[0] ? { images: [c.images[0]] } : undefined, robots: c.status === "published" ? undefined : { index: false } } : { title: "Petite annonce" };
}

export default async function ClassifiedPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ verif?: string; publie?: string }> }) {
  const [{ id }, sp, user] = await Promise.all([params, searchParams, getUser()]);
  const c = await load(id);
  if (!c) notFound();
  const mine = user?.id === c.user_id;
  const expired = c.expires_at ? new Date(c.expires_at) < new Date() : false;
  const cat = clCategory(c.category);
  return (
    <div className="container-page max-w-2xl py-6 md:py-10">
      <Link href="/petites-annonces" className="press inline-flex items-center gap-1 text-sm text-slate"><Icon name="arrow-left" size={16} /> Petites annonces</Link>
      {sp.verif && <p role="status" className="mt-4 rounded-xl bg-orange-soft p-3 text-sm">Votre annonce contient un terme qui demande une vérification : elle sera visible dès que l'équipe l'aura validée.</p>}
      {sp.publie && <p role="status" className="mt-4 rounded-xl bg-mist p-3 text-sm">Annonce publiée. Vous la retrouvez dans <Link href="/compte/annonces" className="link">Mes petites annonces</Link>.</p>}
      {(c.status !== "published" || expired) && !sp.verif && <p className="mt-4 rounded-xl bg-mist p-3 text-sm text-slate">{c.status === "pending" ? "En attente de vérification." : c.status === "hidden" ? "Annonce retirée par l'équipe." : c.status === "closed" ? "Annonce clôturée." : "Annonce expirée."}</p>}
      <article className="card mt-4 p-5">
        <div className="flex items-center gap-2 text-sm">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-orange-soft text-orange-text" aria-hidden="true"><Icon name={cat.icon} size={18} /></span>
          <span className="font-semibold">{clKind(c)}</span><span className="text-slate">· {cat.label}</span>
        </div>
        <h1 className="mt-3 text-xl font-bold md:text-2xl">{c.title}</h1>
        {c.is_demo && <p className="mt-2 rounded-xl bg-mist px-3 py-2 text-xs text-slate"><b className="text-ink">Annonce de démonstration.</b> Elle montre le fonctionnement des petites annonces : aucun vrai contact n'y est associé.</p>}
        {c.images?.length ? (
          <div className={`mt-4 grid gap-2 ${c.images.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
            {c.images.map((u, i) => (
              <a key={u} href={u} target="_blank" rel="noopener noreferrer" className={`press relative block overflow-hidden rounded-2xl bg-mist ${i === 0 && c.images!.length === 3 ? "col-span-2 aspect-[16/10]" : "aspect-square"}`}>
                <FadeImage src={u} alt={`${c.title} — photo ${i + 1}`} fill sizes="(min-width: 768px) 640px, 100vw" className="object-cover" priority={i === 0} />
              </a>))}
          </div>) : null}
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate">
          <span className="inline-flex items-center gap-1"><Icon name="map-pin" size={14} />{c.city ? `${c.city}, ` : ""}{c.region}</span>
          <span className="inline-flex items-center gap-1"><Icon name="clock" size={14} />{new Date(c.created_at).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}</span>
        </p>
        {clFlash(c) ? (
          <div className="mt-3 rounded-2xl bg-orange-soft p-3">
            <p className="flex flex-wrap items-baseline gap-2"><span className="rounded-full bg-orange-strong px-2 py-0.5 text-xs font-bold text-white">Vente flash −{Math.round((1 - c.flash_price! / c.regular_price!) * 100)} %</span>
              <b className="font-display text-2xl text-orange-text">{formatPrice(c.flash_price)}</b><s className="text-slate">{formatPrice(c.regular_price)}</s></p>
            <p className="mt-1 flex items-center gap-1 text-sm text-orange-text"><Icon name="clock" size={14} /> <FlashCountdown endsAt={c.flash_ends_at!} /></p>
          </div>
        ) : c.budget ? <p className="mt-3 text-lg font-bold">{c.rent_unit ? "Location : " : c.kind === "demande" ? "Budget : " : "Tarif : "}{formatPrice(c.budget)}{c.rent_unit ? ` / ${c.rent_unit}` : ""}</p> : null}
        <p className="mt-4 whitespace-pre-line leading-relaxed">{c.body}</p>
        <div className="mt-6">{mine ? <Link href="/compte/annonces" className="btn btn-secondary press w-full">Gérer mon annonce</Link>
          : c.is_demo ? null : c.status === "published" && !expired ? <ContactReveal id={c.id} title={c.title} signedIn={Boolean(user)} /> : null}</div>
      </article>
      <div className="mt-4 rounded-2xl bg-mist p-4 text-sm text-slate">
        <p className="flex items-center gap-2 font-semibold text-ink"><Icon name="shield" size={16} /> Conseils de sécurité</p>
        <p className="mt-1">Rencontrez la personne dans un lieu public, vérifiez son identité et ne payez jamais d'avance. Shoppy by MSD met en relation mais n'intervient pas dans les accords entre particuliers.</p>
        {!mine && <Link href={`/aide/signaler?page=${encodeURIComponent(`/petites-annonces/${c.id}`)}`} className="link mt-2 inline-flex items-center gap-1"><Icon name="flag" size={14} /> Signaler cette annonce</Link>}
      </div>
    </div>
  );
}
