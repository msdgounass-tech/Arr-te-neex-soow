import { api, readJson } from "@/server/http";
import { getQuote, quoteSchema } from "@/server/services/bookings";
import { db } from "@/server/db";

export const runtime = "nodejs";

/** POST /api/v1/quote — devis détaillé + disponibilité des dates (public). */
export const POST = api(async (req) => {
  const q = quoteSchema.parse(await readJson(req));
  const quote = await getQuote(q);
  const [a] = await db()`select cx.is_available(${q.vehicleId}, ${q.start}, ${q.end}) as ok`;
  return { quote, available: a.ok as boolean };
}, { limit: 120, windowSec: 60, bucket: "quote" });
