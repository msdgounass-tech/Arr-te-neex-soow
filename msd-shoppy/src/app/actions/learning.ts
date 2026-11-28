"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { parseSteps } from "@/lib/learning";

type QuizResult = { score: number; total: number; details: { id: number; correct: number; given: number | null; ok: boolean; explanation: string }[] };

export async function submitQuizAction(lessonId: number, answers: number[]): Promise<{ ok: true; result: QuizResult } | { ok: false; error: string }> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("submit_quiz", { p_lesson: lessonId, p_answers: answers });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/vendeur/formation", "layout");
  return { ok: true, result: data as QuizResult };
}

const url = z.string().trim().refine((v) => v === "" || /^https:\/\//.test(v), "L'adresse de la vidéo doit commencer par https://").transform((v) => v || null);
const slug = z.string().trim().regex(/^[a-z0-9-]{2,60}$/, "Identifiant : lettres minuscules, chiffres et tirets (ex. bien-demarrer).");

/** Administration des contenus (les règles RLS n'autorisent l'écriture qu'aux administrateurs). */
export async function saveCourseAction(_: ActionResult | null, f: FormData): Promise<ActionResult> {
  const p = z.object({ id: z.coerce.number().int().optional(), slug, title: z.string().trim().min(3).max(120), summary: z.string().max(500),
    level: z.enum(["debutant", "avance"]), position: z.coerce.number().int().min(0).max(999), video_url: url, published: z.boolean() })
    .safeParse({ id: f.get("id") || undefined, slug: f.get("slug"), title: f.get("title"), summary: f.get("summary") ?? "", level: f.get("level"),
      position: f.get("position") || 0, video_url: f.get("video_url") ?? "", published: f.get("published") === "on" });
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  const sb = await supabaseServer();
  const { id, ...row } = p.data;
  const { error } = id ? await sb.from("learning_courses").update(row).eq("id", id) : await sb.from("learning_courses").insert(row);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/admin/formation"); revalidatePath("/vendeur/formation", "layout");
  return { ok: true, message: "Parcours enregistré." };
}

export async function saveLessonAction(_: ActionResult | null, f: FormData): Promise<ActionResult> {
  const p = z.object({ id: z.coerce.number().int().optional(), course_id: z.coerce.number().int(), slug, title: z.string().trim().min(3).max(120),
    summary: z.string().max(500), steps: z.string().max(8000), video_url: url, minutes: z.coerce.number().int().min(1).max(120),
    position: z.coerce.number().int().min(0).max(999), action_href: z.string().trim().max(200), action_label: z.string().trim().max(60), published: z.boolean() })
    .safeParse({ id: f.get("id") || undefined, course_id: f.get("course_id"), slug: f.get("slug"), title: f.get("title"), summary: f.get("summary") ?? "",
      steps: f.get("steps") ?? "", video_url: f.get("video_url") ?? "", minutes: f.get("minutes") || 3, position: f.get("position") || 0,
      action_href: f.get("action_href") ?? "", action_label: f.get("action_label") ?? "", published: f.get("published") === "on" });
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  if (p.data.action_href && !p.data.action_href.startsWith("/")) return { ok: false, error: "Le lien d'action doit être une page du site (commençant par /)." };
  const { id, steps, ...rest } = p.data;
  const row = { ...rest, steps: parseSteps(steps), action_href: rest.action_href || null, action_label: rest.action_label || null };
  const sb = await supabaseServer();
  const { error } = id ? await sb.from("learning_lessons").update(row).eq("id", id) : await sb.from("learning_lessons").insert(row);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/admin/formation"); revalidatePath("/vendeur/formation", "layout");
  return { ok: true, message: "Leçon enregistrée." };
}

export async function saveQuizAction(_: ActionResult | null, f: FormData): Promise<ActionResult> {
  const options = String(f.get("options") ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
  const p = z.object({ id: z.coerce.number().int().optional(), lesson_id: z.coerce.number().int(), question: z.string().trim().min(5).max(300),
    correct: z.coerce.number().int().min(1), explanation: z.string().max(600), position: z.coerce.number().int().min(0).max(99) })
    .safeParse({ id: f.get("id") || undefined, lesson_id: f.get("lesson_id"), question: f.get("question"), correct: f.get("correct"),
      explanation: f.get("explanation") ?? "", position: f.get("position") || 0 });
  if (!p.success) return { ok: false, error: p.error.issues[0].message };
  if (options.length < 2 || options.length > 6) return { ok: false, error: "Indiquez de 2 à 6 réponses, une par ligne." };
  if (p.data.correct > options.length) return { ok: false, error: "Le numéro de la bonne réponse ne correspond à aucune ligne." };
  const { id, ...rest } = p.data;
  const row = { ...rest, options, correct: rest.correct - 1 };
  const sb = await supabaseServer();
  const { error } = id ? await sb.from("learning_quiz").update(row).eq("id", id) : await sb.from("learning_quiz").insert(row);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/admin/formation");
  return { ok: true, message: "Question enregistrée." };
}
