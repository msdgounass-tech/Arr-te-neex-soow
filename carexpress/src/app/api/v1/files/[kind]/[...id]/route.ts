import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { getObject } from "@/server/storage";
import { currentUser, hasPerm } from "@/server/session";

export const runtime = "nodejs";

/**
 * Service des fichiers privés, avec contrôle des droits :
 *  - photo/:id     photo de véhicule : publique si l'annonce est publiée, sinon propriétaire ou administrateur
 *  - document/:id  document d'identité / véhicule : uniquement son auteur ou un administrateur « documents »
 *  - incident/:id/:n photo d'incident : parties de la réservation ou administrateur « disputes »
 *  - site/:path    visuels du site chargés par l'administration
 */
export async function GET(_req: Request, { params }: { params: Promise<{ kind: string; id: string[] }> }) {
  const { kind, id } = await params;
  const notFound = () => new NextResponse("Not found", { status: 404 });
  let path: string | null = null;
  let isPublic = false;

  if (kind === "photo") {
    const [p] = await db()`select p.storage_path, v.status, v.owner_id from cx.vehicle_photos p join cx.vehicles v on v.id = p.vehicle_id where p.id = ${id[0]}::uuid`.catch(() => []);
    if (!p) return notFound();
    if (p.status === "published") isPublic = true;
    else {
      const u = await currentUser();
      if (!u || (u.id !== p.owner_id && !hasPerm(u, "vehicles"))) return notFound();
    }
    path = p.storage_path;
  } else if (kind === "document") {
    const u = await currentUser();
    if (!u) return notFound();
    const [d] = await db()`select storage_path, user_id from cx.documents where id = ${id[0]}::uuid`.catch(() => []);
    if (!d || (d.user_id !== u.id && !hasPerm(u, "documents"))) return notFound();
    path = d.storage_path;
  } else if (kind === "incident") {
    const u = await currentUser();
    if (!u) return notFound();
    const [i] = await db()`select i.photo_paths, b.client_id, b.owner_id from cx.incidents i join cx.bookings b on b.id = i.booking_id where i.id = ${id[0]}::uuid`.catch(() => []);
    if (!i || (u.id !== i.client_id && u.id !== i.owner_id && !hasPerm(u, "disputes"))) return notFound();
    path = (i.photo_paths as string[])[Number(id[1] || 0)] ?? null;
  } else if (kind === "site") {
    const joined = id.join("/");
    if (!/^site\/[\w-]+\.(jpg|png|webp)$/.test(joined)) return notFound();
    path = joined;
    isPublic = true;
  }
  if (!path) return notFound();
  const obj = await getObject(path);
  if (!obj) return notFound();
  return new NextResponse(new Uint8Array(obj.body), {
    headers: {
      "Content-Type": obj.mime,
      "Cache-Control": isPublic ? "public, max-age=86400, stale-while-revalidate=604800" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": obj.mime === "application/pdf" ? "inline" : "inline",
    },
  });
}
