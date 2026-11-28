import Link from "next/link";
import { notFound } from "next/navigation";
import { requireShop } from "@/lib/auth";
import { supabaseServer } from "@/lib/supabase/server";
import { embedUrl, type Lesson } from "@/lib/learning";
import { PageTitle } from "@/components/ui/bits";
import { StepViewer } from "@/components/learning/StepViewer";
import { Quiz } from "@/components/learning/Quiz";

export default async function LessonPage({ params }: { params: Promise<{ course: string; lesson: string }> }) {
  const { course: cslug, lesson: lslug } = await params;
  await requireShop();
  const sb = await supabaseServer();
  const { data: course } = await sb.from("learning_courses").select("id, slug, title").eq("slug", cslug).maybeSingle();
  if (!course) notFound();
  const { data: l } = await sb.from("learning_lessons").select("*").eq("course_id", course.id).eq("slug", lslug).maybeSingle();
  if (!l) notFound();
  const lesson = l as Lesson;
  const [{ data: quiz }, { data: siblings }] = await Promise.all([
    sb.from("learning_quiz").select("id, question, options, position").eq("lesson_id", lesson.id).order("position"),
    sb.from("learning_lessons").select("slug, title, position").eq("course_id", course.id).eq("published", true).order("position")]);
  const idx = (siblings ?? []).findIndex((s) => s.slug === lesson.slug);
  const next = siblings?.[idx + 1];
  const video = embedUrl(lesson.video_url);
  return (
    <div className="space-y-5">
      <PageTitle title={lesson.title} subtitle={`${course.title} · ${lesson.minutes} min`} back={`/vendeur/formation/${course.slug}`} />
      <p className="text-slate">{lesson.summary}</p>
      {video ? <div className="aspect-video overflow-hidden rounded-2xl bg-ink"><iframe src={video} title={`Vidéo : ${lesson.title}`} className="h-full w-full" allow="fullscreen; picture-in-picture" loading="lazy" /></div>
        : lesson.video_url && <a href={lesson.video_url} target="_blank" rel="noopener noreferrer" className="btn btn-secondary press w-fit">Voir la vidéo</a>}
      <StepViewer steps={lesson.steps} />
      {lesson.action_href && <Link href={lesson.action_href} className="btn btn-secondary press h-auto max-w-full whitespace-normal py-3 text-left">Exercice pratique : {lesson.action_label ?? "essayer"}</Link>}
      <Quiz lessonId={lesson.id} questions={(quiz ?? []).map((q) => ({ id: q.id, question: q.question, options: q.options as string[] }))} />
      {next && <Link href={`/vendeur/formation/${course.slug}/${next.slug}`} className="btn btn-primary press h-auto max-w-full whitespace-normal py-3 text-left">Leçon suivante : {next.title}</Link>}
    </div>
  );
}
