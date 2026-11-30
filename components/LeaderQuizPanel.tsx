"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";
import QuizLearningProgress from "./QuizLearningProgress";

type QuizItem = {
  id: string; title: string; description: string; is_locked: boolean;
  created_at: string; question_count: number; shared_from: string | null; purpose?: "entertainment" | "educational";
};
type QuizSession = {
  id: string; quiz_id: string | null; title: string; code: string;
  phase: string; created_at: string; purpose?: "entertainment" | "educational";
};

/** Standalone quiz templates and their historical sessions, grouped like study templates. */
export default function LeaderQuizPanel() {
  const { language } = useLanguage();
  const t = (en: string, ro: string) => language === "ro" ? ro : en;
  const [open, setOpen] = useState(false);
  const [quizzes, setQuizzes] = useState<QuizItem[]>([]);
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [expandedSessions, setExpandedSessions] = useState<string[]>([]);
  const [expandedDetails, setExpandedDetails] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [shareNames, setShareNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const [quizResult, sessionsResult] = await Promise.all([
      supabase.rpc("quiz_list_mine"),
      supabase.rpc("quiz_list_sessions"),
    ]);
    if (quizResult.error || sessionsResult.error) {
      setError(quizResult.error?.message || sessionsResult.error?.message || "");
    } else {
      setQuizzes((quizResult.data || []) as QuizItem[]);
      setSessions((sessionsResult.data || []) as QuizSession[]);
      setError("");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  async function act(functionName: string, quizId: string, args: Record<string, unknown> = {}) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    setError("");
    const { error: rpcError } = await supabase.rpc(functionName, { p_quiz_id: quizId, ...args });
    if (rpcError) {
      setError(rpcError.message);
    } else {
      setMessage(functionName === "quiz_share" ? t("Quiz template shared successfully.", "Șablonul testului a fost distribuit.") : t("Changes saved.", "Modificările au fost salvate."));
      await load();
    }
    setBusy(false);
  }

  async function changeSessionPurpose(item: QuizSession, purpose: "entertainment" | "educational") {
    if (busy || (item.purpose ?? "entertainment") === purpose) return;
    if (!window.confirm(t("Change this saved session's purpose? This only affects leader learning-progress reporting; the quiz and scores will not change.", "Schimbi scopul acestei sesiuni salvate? Aceasta afectează doar rapoartele educaționale ale leaderului; testul și rezultatele nu se modifică."))) return;
    setBusy(true); setError("");
    const { error: rpcError } = await supabase.rpc("quiz_set_session_purpose", { p_session_id: item.id, p_purpose: purpose });
    if (rpcError) setError(rpcError.message); else await load();
    setBusy(false);
  }

  function toggle(id: string, list: string[], update: (next: string[]) => void) {
    update(list.includes(id) ? list.filter(value => value !== id) : [...list, id]);
  }

  function sessionList(items: QuizSession[]) {
    return items.length === 0
      ? <p className="py-2 text-sm text-slate-500">{t("No saved quiz sessions yet.", "Nu există sesiuni de test salvate.")}</p>
      : <div className="mt-3 space-y-2">
          {items.map(session => (
            <div key={session.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="min-w-0">
                <p className="font-medium text-slate-800">{session.title || t("Quiz session", "Sesiune de test")}</p>
                <p className="mt-1 text-xs text-slate-500">{session.code} · {session.phase} · {new Date(session.created_at).toLocaleDateString(language === "ro" ? "ro-RO" : "en-GB")} · {session.purpose === "educational" ? t("Educational", "Educațional") : t("Entertainment", "Distracție")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs text-slate-600" htmlFor={`quiz-purpose-${session.id}`}>{t("Purpose", "Scop")}</label>
                <select id={`quiz-purpose-${session.id}`} aria-label={t("Saved session purpose", "Scopul sesiunii salvate")} disabled={busy || !["closed", "review", "results"].includes(session.phase)} className="rounded-md border bg-white px-2 py-2 text-xs" value={session.purpose ?? "entertainment"} onChange={e=>void changeSessionPurpose(session,e.target.value as "entertainment"|"educational")}>
                  <option value="entertainment">{t("Entertainment", "Distracție")}</option>
                  <option value="educational">{t("Educational", "Educațional")}</option>
                </select>
              <Link className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50" href={`/host/quizzes/${session.quiz_id || "archived"}/session/${session.id}`}>
                {t("Open session", "Deschide sesiunea")}
              </Link>
              </div>
            </div>
          ))}
        </div>;
  }

  const visible = quizzes.filter(q => q.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const orphaned = sessions.filter(s => !s.quiz_id || !quizzes.some(q => q.id === s.quiz_id));

  return (
    <section id="leader-quizzes" className="mt-6 scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <button type="button" className="flex w-full items-center justify-between gap-3 text-left" aria-expanded={open} aria-controls="leader-quizzes-content" onClick={() => setOpen(v => !v)}>
        <span className="flex flex-col gap-1"><span className="text-xl font-bold text-slate-900">🏆 {t("Quizzes", "Teste")}</span><span className="text-sm font-normal text-slate-500">{t("Quiz templates and saved sessions", "Șabloane de teste și sesiuni salvate")}</span></span>
        <span className="text-lg text-slate-600" aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      {open && <div id="leader-quizzes-content" className="mt-5 space-y-4 border-t border-slate-200 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="min-w-40 flex-1 text-sm font-medium text-slate-700">{t("Search quizzes", "Caută teste")}
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={t("Quiz title...", "Titlul testului...")} className="mt-1 block w-full rounded-lg border border-slate-300 p-2" />
          </label>
          <div className="flex flex-wrap gap-2 self-end">
            <button type="button" disabled={loading || busy} onClick={() => void load()} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium disabled:opacity-40">{t("Refresh", "Actualizează")}</button>
            <Link href="/host/quizzes/new" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">+ {t("Create Quiz", "Creează test")}</Link>
          </div>
        </div>
        {loading && <p role="status" className="text-sm text-slate-500">{t("Loading quizzes...", "Se încarcă testele...")}</p>}
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-700">{message}</p>}
        {!loading && !error && visible.length === 0 && <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">{quizzes.length ? t("No quizzes match your search.", "Niciun test nu corespunde căutării.") : t("No quizzes yet. Create your first quiz.", "Nu există teste încă. Creează primul test.")}</p>}
        {visible.map(q => {
          const related = sessions.filter(s => s.quiz_id === q.id);
          const expanded = expandedSessions.includes(q.id);
          const detailsOpen = expandedDetails.includes(q.id);
          return <article key={q.id} className="rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0"><h3 className="break-words text-lg font-bold">{q.title} {q.is_locked ? "🔒" : ""}</h3><p className="text-sm text-slate-500">{q.question_count} {t("questions", "întrebări")} · {q.purpose === "educational" ? t("Educational", "Educațional") : t("Entertainment", "Distracție")} · {related.length} {t("saved sessions", "sesiuni salvate")}{q.shared_from ? ` · ${t("Shared copy", "Copie primită")}` : ""}</p></div>
              <div className="flex flex-wrap gap-2">
                <Link href={`/host/quizzes/${q.id}/edit`} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">{t("Edit", "Editează")}</Link>
                <Link href={`/host/quizzes/${q.id}/session/new`} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white">{t("Start Quiz", "Pornește testul")}</Link>
              </div>
            </div>
            <button type="button" aria-expanded={expanded} aria-controls={`quiz-sessions-${q.id}`} onClick={() => toggle(q.id, expandedSessions, setExpandedSessions)} className="mt-4 flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-left text-sm font-semibold text-slate-800">
              <span>{t("Saved Sessions", "Sesiuni salvate")} ({related.length})</span><span aria-hidden="true">{expanded ? "▴" : "▾"}</span>
            </button>
            {expanded && <div id={`quiz-sessions-${q.id}`}>{sessionList(related)}</div>}
            <button type="button" aria-expanded={detailsOpen} onClick={() => toggle(q.id, expandedDetails, setExpandedDetails)} className="mt-3 text-sm font-medium text-indigo-700 hover:underline">{detailsOpen ? t("Hide quiz options", "Ascunde opțiunile") : t("Share and manage quiz", "Distribuie și gestionează testul")}</button>
            {detailsOpen && <div className="mt-3 space-y-3 rounded-lg bg-slate-50 p-3">
              <div className="flex flex-wrap gap-2">
                <button disabled={busy} onClick={() => void act("quiz_copy", q.id)} className="rounded-lg border bg-white px-3 py-2 text-sm disabled:opacity-40">{t("Duplicate", "Duplică")}</button>
                <button disabled={busy} onClick={() => void act("quiz_set_lock", q.id, { p_locked: !q.is_locked })} className="rounded-lg border bg-white px-3 py-2 text-sm disabled:opacity-40">{q.is_locked ? t("Unlock", "Deblochează") : t("Lock", "Blochează")}</button>
                <button disabled={busy || q.is_locked} onClick={() => { if (window.confirm(t("Delete this quiz template? Its saved sessions and participant results will remain available.", "Ștergi șablonul testului? Sesiunile și rezultatele participanților vor rămâne disponibile."))) void act("quiz_delete", q.id); }} className="rounded-lg border border-red-300 bg-white px-3 py-2 text-sm text-red-700 disabled:opacity-40">{t("Delete template", "Șterge șablonul")}</button>
              </div>
              <div className="flex flex-wrap gap-2">
                <input aria-label={t("Recipient leader handle", "Numele leaderului destinatar")} value={shareNames[q.id] || ""} onChange={event => setShareNames(prev => ({ ...prev, [q.id]: event.target.value }))} placeholder="@leader" className="min-w-40 flex-1 rounded-lg border border-slate-300 p-2 text-sm" />
                <button disabled={busy || !shareNames[q.id]?.trim()} onClick={() => { if (window.confirm(t("Share an independent copy of this quiz with another leader?", "Trimiți o copie independentă a testului unui alt leader?"))) void act("quiz_share", q.id, { p_handle: shareNames[q.id].trim().replace(/^@/, "") }); }} className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm text-indigo-700 disabled:opacity-40">{t("Share template", "Distribuie șablonul")}</button>
              </div>
            </div>}
          </article>;
        })}
        {orphaned.length > 0 && <details className="rounded-xl border border-slate-200 p-4"><summary className="cursor-pointer font-semibold">{t("Sessions from deleted quiz templates", "Sesiuni din șabloane șterse")} ({orphaned.length})</summary>{sessionList(orphaned)}</details>}
        <QuizLearningProgress />
      </div>}
    </section>
  );
}
