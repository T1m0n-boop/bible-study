"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";

type StudyOption = { id: string; title: string };
type SentQuestion = { id: string; study_title: string; body: string; is_anonymous: boolean; is_read: boolean; is_answered: boolean; created_at: string };

export default function AskLeaderPanel({ leaderEmail }: { leaderEmail: string }) {
  const { language } = useLanguage();
  const ro = language === "ro";
  const [studies, setStudies] = useState<StudyOption[]>([]);
  const [history, setHistory] = useState<SentQuestion[]>([]);
  const [studyId, setStudyId] = useState("");
  const [body, setBody] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const [available, sent] = await Promise.all([
      supabase.rpc("get_my_eligible_question_studies"),
      supabase.rpc("get_my_sent_study_questions"),
    ]);
    if (available.error || sent.error) {
      setError(available.error?.message ?? sent.error?.message ?? "Could not load questions");
    } else {
      const options = (available.data ?? []) as StudyOption[];
      setStudies(options);
      setHistory((sent.data ?? []) as SentQuestion[]);
      setStudyId(previous => options.some(s => s.id === previous) ? previous : (options[0]?.id ?? ""));
      setError("");
    }
    setLoading(false);
  }, []);
  useEffect(() => { void refresh(); }, [refresh, leaderEmail]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !studyId || !body.trim()) return;
    setBusy(true); setError(""); setMessage("");
    const { error: sendError } = await supabase.rpc("send_study_question", {
      p_study_id: studyId, p_body: body.trim(), p_anonymous: anonymous,
    });
    if (sendError) setError(sendError.message);
    else {
      setBody(""); setAnonymous(false);
      setMessage(ro ? "Întrebarea a fost trimisă leaderului." : "Your question was sent to your leader.");
      await refresh();
    }
    setBusy(false);
  }
  return (
    <details className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" >
      <summary className="cursor-pointer text-lg font-semibold">{ro ? "Întreabă leaderul" : "Ask Your Leader"}
        {history.length > 0 && <span className="ml-2 text-sm font-normal text-slate-500">({history.length})</span>}
      </summary>
      <div className="mt-4 space-y-4">
        <p className="text-sm text-slate-600">{ro ? "Trimite o întrebare despre un studiu la care ai participat. Poți trimite mai multe întrebări, la cel puțin 30 de secunde distanță." : "Ask about a study you attended. You can send multiple questions, at least 30 seconds apart."}</p>
        {!leaderEmail && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{ro ? "Mai întâi alege un leader din Profil · leaderul meu." : "Choose your leader in Profile · My Leader first."}</p>}
        {loading ? <p>{ro ? "Se încarcă..." : "Loading..."}</p> : studies.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">{ro ? "Nu există încă studii eligibile. Participă la o sesiune a leaderului tău, fiind autentificat, pentru a putea trimite o întrebare." : "No eligible studies yet. Join a session belonging to your leader while signed in to ask a question."}</p>
        ) : (
          <form onSubmit={event => void submit(event)} className="space-y-3">
            <label className="block text-sm font-medium">{ro ? "Studiul" : "Study"}
              <select value={studyId} onChange={event => setStudyId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3">
                {studies.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium">{ro ? "Întrebarea ta" : "Your question"}
              <textarea value={body} onChange={event => setBody(event.target.value)} maxLength={2000} rows={4} required placeholder={ro ? "Scrie întrebarea aici..." : "Type your question here..."} className="mt-1 w-full rounded-lg border border-slate-300 p-3" />
            </label>
            <p className="text-right text-xs text-slate-500">{body.length}/2000</p>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={anonymous} onChange={event => setAnonymous(event.target.checked)} />{ro ? "Trimite anonim" : "Ask anonymously"}</label>
            <p className="text-xs text-slate-600">{anonymous ? (ro ? "Leaderul va vedea «Anonim», nu numele sau e-mailul tău. Administratorii bazei de date pot totuși identifica expeditorul." : "Your leader sees Anonymous, not your name or email. Database administrators may still identify the sender.") : (ro ? "Leaderul va putea vedea numele sau e-mailul asociat contului tău." : "Your leader can see your account name or email.")}</p>
            <button type="submit" disabled={busy || !studyId || !body.trim()} className="rounded-lg bg-indigo-600 px-5 py-2.5 font-semibold text-white disabled:opacity-40">{busy ? (ro ? "Se trimite..." : "Sending...") : (ro ? "Trimite întrebarea" : "Send question")}</button>
          </form>
        )}
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
        {history.length > 0 && <details className="rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer font-medium">{ro ? "Întrebările trimise" : "Sent questions"} ({history.length})</summary>
          <div className="mt-3 space-y-3">{history.map(item => <article key={item.id} className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs text-slate-600">{item.study_title} · {new Date(item.created_at).toLocaleDateString("en-GB")}</p>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.body}</p>
            <p className="mt-2 text-xs text-slate-600">{item.is_anonymous ? (ro ? "Anonim" : "Anonymous") : (ro ? "Cu nume" : "With name")} · {item.is_answered ? (ro ? "Abordată" : "Addressed") : item.is_read ? (ro ? "Citită" : "Read") : (ro ? "Trimisă" : "Sent")}</p>
          </article>)}</div>
        </details>}
      </div>
    </details>
  );
}
