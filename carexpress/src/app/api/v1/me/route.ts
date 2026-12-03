import { api, apiUser, publicUser, readJson } from "@/server/http";
import { verificationStatus } from "@/server/services/documents";
import { profileSchema, unreadCounts, updateProfile } from "@/server/services/social";
import { getUserById } from "@/server/services/auth";

export const runtime = "nodejs";

/** GET /api/v1/me — profil, état des vérifications et compteurs non lus. */
export const GET = api(async (req) => {
  const u = await apiUser(req);
  const [verification, unread] = await Promise.all([verificationStatus(u.id), unreadCounts(u.id)]);
  return { user: publicUser(u), verification, unread };
});

/** PATCH /api/v1/me — mise à jour du profil (mêmes règles que le site). */
export const PATCH = api(async (req) => {
  const u = await apiUser(req);
  await updateProfile(u.id, profileSchema.parse(await readJson(req)));
  return { user: publicUser((await getUserById(u.id))!) };
});
