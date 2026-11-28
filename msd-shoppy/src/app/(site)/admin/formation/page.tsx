import { supabaseServer } from "@/lib/supabase/server";
import { ActionForm } from "@/components/account/forms";
import { PageTitle } from "@/components/ui/bits";
import { saveCourseAction, saveLessonAction, saveQuizAction } from "@/app/actions/learning";
import { LEVEL_NAME, stepsToText, type Course, type Lesson } from "@/lib/learning";

export const metadata = { title: "Shoppy Learning — administration" };
type QuizRow = { id: number; lesson_id: number; position: number; question: string; options: string[]; correct: number; explanation: string };

function CourseFields({ c }: { c?: Course }) {
  return (<>
    {c && <input type="hidden" name="id" value={c.id} />}
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block"><span className="label">Titre</span><input name="title" defaultValue={c?.title} className="field" required /></label>
      <label className="block"><span className="label">Identifiant (adresse)</span><input name="slug" defaultValue={c?.slug} className="field" placeholder="bien-demarrer" required /></label>
      <label className="block"><span className="label">Niveau</span><select name="level" defaultValue={c?.level ?? "debutant"} className="field"><option value="debutant">Débutant</option><option value="avance">Avancé</option></select></label>
      <label className="block"><span className="label">Ordre</span><input name="position" type="number" defaultValue={c?.position ?? 0} className="field" /></label>
    </div>
    <label className="block"><span className="label">Résumé</span><input name="summary" defaultValue={c?.summary} className="field" /></label>
    <label className="block"><span className="label">Vidéo (YouTube ou Vimeo, facultatif)</span><input name="video_url" defaultValue={c?.video_url ?? ""} className="field" placeholder="https://www.youtube.com/watch?v=…" /></label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={c?.published ?? true} /> Publié</label>
  </>);
}

function LessonFields({ l, courseId }: { l?: Lesson; courseId: number }) {
  return (<>
    {l && <input type="hidden" name="id" value={l.id} />}<input type="hidden" name="course_id" value={courseId} />
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block"><span className="label">Titre</span><input name="title" defaultValue={l?.title} className="field" required /></label>
      <label className="block"><span className="label">Identifiant</span><input name="slug" defaultValue={l?.slug} className="field" required /></label>
      <label className="block"><span className="label">Durée (min)</span><input name="minutes" type="number" defaultValue={l?.minutes ?? 3} className="field" /></label>
      <label className="block"><span className="label">Ordre</span><input name="position" type="number" defaultValue={l?.position ?? 0} className="field" /></label>
    </div>
    <label className="block"><span className="label">Résumé</span><input name="summary" defaultValue={l?.summary} className="field" /></label>
    <label className="block"><span className="label">Étapes de la démonstration (une par ligne : « Titre :: texte »)</span>
      <textarea name="steps" defaultValue={l ? stepsToText(l.steps) : ""} className="field min-h-28 font-mono text-xs" /></label>
    <label className="block"><span className="label">Vidéo (facultatif)</span><input name="video_url" defaultValue={l?.video_url ?? ""} className="field" placeholder="https://…" /></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block"><span className="label">Exercice pratique : page (ex. /vendeur/ia/prix)</span><input name="action_href" defaultValue={l?.action_href ?? ""} className="field" /></label>
      <label className="block"><span className="label">Libellé du bouton</span><input name="action_label" defaultValue={l?.action_label ?? ""} className="field" /></label>
    </div>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="published" defaultChecked={l?.published ?? true} /> Publiée</label>
  </>);
}

function QuizFields({ q, lessonId }: { q?: QuizRow; lessonId: number }) {
  return (<>
    {q && <input type="hidden" name="id" value={q.id} />}<input type="hidden" name="lesson_id" value={lessonId} />
    <label className="block"><span className="label">Question</span><input name="question" defaultValue={q?.question} className="field" required /></label>
    <label className="block"><span className="label">Réponses (une par ligne)</span><textarea name="options" defaultValue={q?.options.join("\n")} className="field min-h-20" /></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block"><span className="label">N° de la bonne réponse</span><input name="correct" type="number" min={1} defaultValue={q ? q.correct + 1 : 1} className="field" /></label>
      <label className="block"><span className="label">Ordre</span><input name="position" type="number" defaultValue={q?.position ?? 0} className="field" /></label>
    </div>
    <label className="block"><span className="label">Explication affichée après la réponse</span><input name="explanation" defaultValue={q?.explanation} className="field" /></label>
  </>);
}

export default async function AdminLearningPage() {
  const sb = await supabaseServer();
  const [{ data: courses }, { data: lessons }] = await Promise.all([
    sb.from("learning_courses").select("*").order("position"), sb.from("learning_lessons").select("*").order("position")]);
  const ls = (lessons ?? []) as Lesson[];
  const quizzes = new Map<number, QuizRow[]>();
  await Promise.all(ls.map(async (l) => { const { data } = await sb.rpc("admin_quiz_list", { p_lesson: l.id }); quizzes.set(l.id, (data ?? []) as QuizRow[]); }));
  return (
    <div className="space-y-6">
      <PageTitle title="Shoppy Learning" subtitle="Parcours, leçons, démonstrations, vidéos et exercices. Chaque modification est enregistrée dans l'historique." />
      {((courses ?? []) as Course[]).map((c) => (
        <section key={c.id} className="card space-y-4 p-5">
          <details><summary className="cursor-pointer"><b>{c.title}</b> <span className="text-sm text-slate">· {LEVEL_NAME[c.level]}{c.published ? "" : " · brouillon"}</span></summary>
            <ActionForm action={saveCourseAction} submitLabel="Enregistrer le parcours" className="mt-3 space-y-3"><CourseFields c={c} /></ActionForm></details>
          <ul className="space-y-3 border-l-2 border-line pl-4">{ls.filter((l) => l.course_id === c.id).map((l) => (
            <li key={l.id}><details><summary className="cursor-pointer text-sm"><b>{l.title}</b> <span className="text-slate">· {(quizzes.get(l.id) ?? []).length} question(s){l.published ? "" : " · brouillon"}</span></summary>
              <ActionForm action={saveLessonAction} submitLabel="Enregistrer la leçon" className="mt-3 space-y-3"><LessonFields l={l} courseId={c.id} /></ActionForm>
              <div className="mt-4 space-y-3">{(quizzes.get(l.id) ?? []).map((q) => (
                <details key={q.id} className="rounded-xl border border-line p-3"><summary className="cursor-pointer text-sm">{q.question}</summary>
                  <ActionForm action={saveQuizAction} submitLabel="Enregistrer la question" className="mt-3 space-y-3"><QuizFields q={q} lessonId={l.id} /></ActionForm></details>))}
                <details className="rounded-xl border border-dashed border-line p-3"><summary className="cursor-pointer text-sm font-semibold">+ Ajouter une question</summary>
                  <ActionForm action={saveQuizAction} submitLabel="Ajouter la question" className="mt-3 space-y-3"><QuizFields lessonId={l.id} /></ActionForm></details>
              </div></details></li>))}
            <li><details><summary className="cursor-pointer text-sm font-semibold">+ Ajouter une leçon</summary>
              <ActionForm action={saveLessonAction} submitLabel="Ajouter la leçon" className="mt-3 space-y-3"><LessonFields courseId={c.id} /></ActionForm></details></li>
          </ul>
        </section>))}
      <section className="card p-5"><details><summary className="cursor-pointer font-semibold">+ Ajouter un parcours</summary>
        <ActionForm action={saveCourseAction} submitLabel="Créer le parcours" className="mt-3 space-y-3"><CourseFields /></ActionForm></details></section>
    </div>
  );
}
