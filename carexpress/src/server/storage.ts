import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, join, normalize, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { env } from "./env";
import { AppError } from "./errors";

/**
 * Stockage des fichiers (photos de véhicules, documents d'identité…).
 * Tous les fichiers sont PRIVÉS : ils ne sont servis que par l'application,
 * après contrôle des droits (/api/v1/files/...).
 *  - « supabase » : Supabase Storage (bucket privé), pour la production.
 *  - « local »    : disque local, pour le développement et les tests.
 */
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const DOCUMENT_TYPES = [...IMAGE_TYPES, "application/pdf"] as const;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

/** Vérifie la signature binaire du fichier (on ne se fie pas au type déclaré par le navigateur). */
export function sniffMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  return null;
}

export async function readUpload(file: File, allowed: readonly string[], maxBytes: number) {
  if (!file || typeof file.arrayBuffer !== "function" || file.size === 0) throw new AppError("FILE_TYPE");
  if (file.size > maxBytes) throw new AppError("FILE_TOO_LARGE");
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniffMime(buf);
  if (!mime || !allowed.includes(mime)) throw new AppError("FILE_TYPE");
  return { buf, mime, size: buf.length };
}

function localPath(path: string) {
  const root = resolve(env.storage.localDir);
  const full = resolve(root, normalize(path));
  if (!full.startsWith(root)) throw new AppError("FORBIDDEN", 403);
  return full;
}

function supabaseHeaders(extra: Record<string, string> = {}) {
  if (!env.storage.supabaseUrl || !env.storage.serviceKey) throw new AppError("STORAGE_NOT_CONFIGURED", 503);
  const key = env.storage.serviceKey;
  // Nouvelle clé secrète Supabase (sb_secret_…) : en-tête apikey seul, la passerelle fournit le jeton.
  // Ancienne clé service_role (JWT) : apikey + Authorization.
  if (key.startsWith("sb_")) return { apikey: key, ...extra };
  return { Authorization: `Bearer ${key}`, apikey: key, ...extra };
}

export async function putObject(prefix: string, buf: Buffer, mime: string) {
  const path = `${prefix}/${randomUUID()}.${EXT[mime] || "bin"}`;
  if (env.storage.driver === "local") {
    if (env.isProd) throw new AppError("STORAGE_NOT_CONFIGURED", 503);
    const full = localPath(path);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, buf);
    return path;
  }
  const res = await fetch(`${env.storage.supabaseUrl}/storage/v1/object/${env.storage.bucket}/${path}`, {
    method: "POST",
    headers: supabaseHeaders({ "Content-Type": mime, "x-upsert": "false", "cache-control": "31536000" }),
    body: new Uint8Array(buf),
  });
  if (!res.ok) throw new AppError("STORAGE_NOT_CONFIGURED", 503, await res.text());
  return path;
}

export async function getObject(path: string): Promise<{ body: Buffer; mime: string } | null> {
  const ext = path.split(".").pop() || "";
  const mime = Object.entries(EXT).find(([, e]) => e === ext)?.[0] || "application/octet-stream";
  if (env.storage.driver === "local") {
    try {
      return { body: await readFile(localPath(path)), mime };
    } catch {
      return null;
    }
  }
  const res = await fetch(`${env.storage.supabaseUrl}/storage/v1/object/authenticated/${env.storage.bucket}/${path}`, {
    headers: supabaseHeaders(),
    cache: "no-store",
  });
  if (!res.ok) return null;
  return { body: Buffer.from(await res.arrayBuffer()), mime };
}

export async function deleteObject(path: string) {
  if (env.storage.driver === "local") {
    await unlink(localPath(path)).catch(() => {});
    return;
  }
  await fetch(`${env.storage.supabaseUrl}/storage/v1/object/${env.storage.bucket}`, {
    method: "DELETE",
    headers: supabaseHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ prefixes: [path] }),
  }).catch(() => {});
}

export const joinPath = (...p: string[]) => join(...p).replace(/\\/g, "/");
