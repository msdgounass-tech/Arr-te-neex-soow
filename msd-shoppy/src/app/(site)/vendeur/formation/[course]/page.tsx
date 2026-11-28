import Link from "next/link";
import { notFound } from "next/navigation";
import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { embedUrl, LEVEL_NAME, type Course, type Lesson } from "@/lib/learning";
import { PageTitle } from "@/components/ui/bits";
import { Icon } from "@/components/ui/Icon";

export default async function CoursePage({ params }: { params: Promise<{ course: string }> }) {
  const { course: slug } = await params;
  await requireShop();
  const sb = await supabaseServer();
  const { data: c } = await sb.from("learning_courses").select("*").eq("slug", slug).maybeSingle();
  if (!c) notFound();
  const course = c as Course;
  const [{ data: lessons }, { data: progress }] = await Promise.all([
    sb.from("learning_lessons").select("*").eq("course_id", course.id).eq("published", true).order("position"), sb.from("learning_progress").select("lesson_id, score, total")]);
  const prog = new Map((progress ?? []).map((p) => [p.lesson_id, p]));
  const video = embedUrl(course.video_url);
  return (
    <div className="space-y-5">
      <PageTitle title={course.title} subtitle={`${LEVEL_NAME[course.level]} · ${course.summary}`} back="/vendeur/formation" />
      {video ? <div className="aspect-video overflow-hidden rounded-2xl bg-ink"><iframe src={video} title={`Vidéo : ${course.title}`} className="h-full w-full" allow="fullscreen; picture-in-picture" loading="lazy" /></div>
        : course.video_url && <a href={course.video_url} target="_blank" rel="noopener noreferrer" className="btn btn-secondary press w-fit">Voir la vidéo</a>}
      <ol className="space-y-3">{((lessons ?? []) as Lesson[]).map((l, i) => { const p = prog.get(l.id); return (
        <li key={l.id}><Link href={`/vendeur/formation/${course.slug}/${l.slug}`} className="card press flex items-center gap-4 p-4 hover:border-[#cfd3db]">
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold ${p ? "bg-success-soft text-success" : "bg-mist"}`}>{p ? <Icon name="check" size={16} /> : i + 1}</span>
          <span className="min-w-0 flex-1"><b className="block">{l.title}</b><span className="text-sm text-slate">{l.summary}</span></span>
          <span className="shrink-0 text-xs text-slate">{p ? `${p.score}/${p.total}` : `${l.minutes} min`}</span></Link></li>); })}</ol>
    </div>
  );
}
