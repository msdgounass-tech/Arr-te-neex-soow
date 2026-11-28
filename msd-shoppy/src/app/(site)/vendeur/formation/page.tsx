import Link from "next/link";
import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { LEVEL_NAME, type Course } from "@/lib/learning";
import { Icon } from "@/components/ui/Icon";

export const metadata = { title: "Shoppy Learning" };

export default async function LearningHome() {
  await requireShop();
  const sb = await supabaseServer();
  const [{ data: courses }, { data: lessons }, { data: progress }] = await Promise.all([
    sb.from("learning_courses").select("*").eq("published", true).order("position"),
    sb.from("learning_lessons").select("id, course_id").eq("published", true),
    sb.from("learning_progress").select("lesson_id")]);
  const done = new Set((progress ?? []).map((p) => p.lesson_id));
  return (
    <div className="space-y-5">
      <header className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-orange-soft text-orange-text"><Icon name="bulb" size={22} /></span>
        <div><h1 className="text-2xl font-bold md:text-3xl">Shoppy Learning</h1><p className="text-sm text-slate">Des leçons courtes, des démonstrations pas à pas et des exercices corrigés.</p></div>
      </header>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">{((courses ?? []) as Course[]).map((c) => {
        const ls = (lessons ?? []).filter((l) => l.course_id === c.id); const n = ls.filter((l) => done.has(l.id)).length;
        const pct = ls.length ? Math.round((n / ls.length) * 100) : 0;
        return (
          <li key={c.id}><Link href={`/vendeur/formation/${c.slug}`} className="card press flex h-full flex-col p-5 hover:border-[#cfd3db]">
            <span className="w-fit rounded-full bg-mist px-2 py-0.5 text-xs font-semibold">{LEVEL_NAME[c.level]}</span>
            <b className="mt-2 text-lg">{c.title}</b><span className="mt-1 flex-1 text-sm text-slate">{c.summary}</span>
            <span className="mt-4 text-xs text-slate">{n} / {ls.length} leçon(s) terminée(s)</span>
            <span className="mt-1 h-2 rounded-full bg-mist"><span className="block h-2 rounded-full bg-success" style={{ width: `${pct}%` }} /></span>
          </Link></li>);
      })}</ul>
      {!courses?.length && <p className="text-sm text-slate">Aucun parcours publié pour le moment.</p>}
    </div>
  );
}
