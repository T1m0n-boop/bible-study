"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";

type ProgressRecord = {
  session_id: string;
  quiz_id: string | null;
  quiz_title: string;
  user_id: string;
  name: string;
  score: number;
  total: number;
  percent: number;
  completed_at: string;
};

/** Private leader reporting. Only signed-in attempts from Educational sessions are included. */
export default function QuizLearningProgress() {
  const { language } = useLanguage();
  const t = (en: string, ro: string) => language === "ro" ? ro : en;
  const [expanded, setExpanded] = useState(false);
  const [records, setRecords] = useState<ProgressRecord[]>([]);
  const [selectedQuiz, setSelectedQuiz] = useState("");
  const [selectedParticipant, setSelectedParticipant] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchProgress = useCallback(async () => {
    setLoading(true); setError("");
    const { data, error: requestError } = await supabase.rpc("quiz_learning_progress");
    if (requestError) setError(requestError.message);
    else setRecords((Array.isArray(data) ? data : []) as ProgressRecord[]);
    setLoading(false);
  }, []);
  useEffect(() => { if (expanded) void fetchProgress(); }, [expanded, fetchProgress]);

  const quizChoices = useMemo(() => {
    const choices = new Map<string, string>();
    for (const r of records) {
      const key = r.quiz_id ?? `deleted:${r.quiz_title}`;
      if (!choices.has(key)) choices.set(key, r.quiz_title || t("Deleted quiz", "Test șters"));
    }
    return [...choices.entries()].map(([key, title]) => ({ key, title }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records, language]);
  const activeQuiz = quizChoices.some(q => q.key === selectedQuiz) ? selectedQuiz : quizChoices[0]?.key ?? "";
  const quizRecords = records.filter(r => (r.quiz_id ?? `deleted:${r.quiz_title}`) === activeQuiz);
  const people = useMemo(() => {
    const byId = new Map<string, string>();
    for (const r of [...quizRecords].reverse()) byId.set(r.user_id, r.name);
    return [...byId.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [quizRecords]);
  const activePerson = people.some(p => p.id === selectedParticipant) ? selectedParticipant : people[0]?.id ?? "";
  const matches = quizRecords.filter(r => r.user_id === activePerson).sort((a, b) => a.completed_at.localeCompare(b.completed_at));
  const chartData = matches.slice(-12);
  const avg = matches.length ? (matches.reduce((sum, r) => sum + r.percent, 0) / matches.length).toFixed(1) : "0";
  const trend = matches.length > 1 ? matches[matches.length - 1].percent - matches[0].percent : null;
  const points = chartData.map((record, i) => {
    const x = chartData.length === 1 ? 180 : 28 + (i * 304) / (chartData.length - 1);
    const y = 124 - (Math.min(100, Math.max(0, record.percent)) / 100) * 104;
    return { x, y, record };
  });

  function exportRows() {
    const headers = [t("Quiz", "Test"), t("Participant", "Participant"), t("Date", "Data"), t("Correct", "Corecte"), t("Total", "Total"), t("Score %", "Procent")];
    const rows = [...matches].reverse().map(r => [r.quiz_title, r.name, new Date(r.completed_at).toLocaleDateString(language === "ro" ? "ro-RO" : "en-GB"), r.score, r.total, r.percent]);
    const csv = "\uFEFF" + [headers, ...rows].map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "educational-quiz-progress.csv";
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }

  return <details className="rounded-xl border border-slate-200 bg-white p-4" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary className="cursor-pointer text-lg font-semibold text-slate-900">{t("Educational Learning Progress", "Progresul educațional")}</summary>
    <div className="mt-3 space-y-4">
      <p className="text-sm text-slate-600">{t("Only Educational quiz sessions with signed-in participants appear here. Entertainment quizzes and guest attempts are excluded. Results are private to the leader.", "Aici apar doar sesiunile educaționale ale participanților autentificați. Testele pentru distracție și încercările invitaților sunt excluse. Rezultatele sunt private pentru leader.")}</p>
      <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" disabled={loading} onClick={() => void fetchProgress()}>{loading ? t("Loading...", "Se încarcă...") : t("Refresh results", "Actualizează rezultatele")}</button>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {!error && !loading && records.length === 0 && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{t("No educational results yet. Set a quiz purpose to Educational and run a session with signed-in participants.", "Nu există încă rezultate educaționale. Marchează un test ca Educațional și desfășoară o sesiune cu participanți autentificați.")}</p>}
      {quizChoices.length > 0 && <>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium">{t("Compare the same quiz", "Compară același test")}
            <select className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2" value={activeQuiz} onChange={event => { setSelectedQuiz(event.target.value); setSelectedParticipant(""); }}>
              {quizChoices.map(q => <option key={q.key} value={q.key}>{q.title}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium">{t("Participant", "Participant")}
            <select className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2" value={activePerson} onChange={event => setSelectedParticipant(event.target.value)}>
              {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </div>
        {matches.length > 0 && <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900">
            <span>{t("Sessions", "Sesiuni")}: <strong>{matches.length}</strong> · {t("Average", "Media")}: <strong>{avg}%</strong> · {t("Change", "Schimbare")}: <strong>{trend === null ? "—" : `${trend > 0 ? "+" : ""}${trend.toFixed(1)} pp`}</strong></span>
            <button type="button" onClick={exportRows} className="rounded-md border border-indigo-300 bg-white px-3 py-2 text-xs font-medium">{t("Export CSV", "Exportă CSV")}</button>
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="mb-1 text-sm font-medium">{t("Recent results", "Rezultate recente")} ({chartData.length})</p>
            <svg viewBox="0 0 360 148" width="100%" height="170" role="img" aria-label={t("Educational quiz score trend from 0 to 100 percent", "Evoluția scorurilor testelor educaționale între 0 și 100 la sută")}>
              <line x1="28" y1="20" x2="28" y2="124" stroke="currentColor" opacity="0.25" />
              <line x1="28" y1="124" x2="332" y2="124" stroke="currentColor" opacity="0.25" />
              <line x1="28" y1="72" x2="332" y2="72" stroke="currentColor" opacity="0.15" strokeDasharray="4 4" />
              <text x="3" y="23" fontSize="11" fill="currentColor">100</text><text x="10" y="75" fontSize="11" fill="currentColor">50</text><text x="15" y="127" fontSize="11" fill="currentColor">0</text>
              {points.length > 1 && <polyline fill="none" stroke="#4f46e5" strokeWidth="3" strokeLinejoin="round" points={points.map(p => `${p.x},${p.y}`).join(" ")} />}
              {points.map((p, i) => <g key={`${p.record.session_id}-${i}`}><circle cx={p.x} cy={p.y} r="5" fill="#4f46e5" /><title>{`${p.record.quiz_title}: ${p.record.percent}%`}</title></g>)}
              <text x="28" y="144" fontSize="10" fill="currentColor">{new Date(chartData[0].completed_at).toLocaleDateString(language === "ro" ? "ro-RO" : "en-GB")}</text>
              <text x="332" y="144" textAnchor="end" fontSize="10" fill="currentColor">{new Date(chartData[chartData.length - 1].completed_at).toLocaleDateString(language === "ro" ? "ro-RO" : "en-GB")}</text>
            </svg>
          </div>
          <div className="overflow-x-auto"><table className="w-full min-w-[380px] text-left text-sm"><thead><tr className="border-b"><th className="p-2">{t("Completed", "Finalizat")}</th><th className="p-2">{t("Score", "Scor")}</th><th className="p-2">{t("Session", "Sesiune")}</th></tr></thead><tbody>
            {[...matches].reverse().map(r => <tr key={r.session_id} className="border-b border-slate-100"><td className="p-2">{new Date(r.completed_at).toLocaleDateString(language === "ro" ? "ro-RO" : "en-GB")}</td><td className="p-2">{r.score}/{r.total} ({r.percent}%)</td><td className="p-2"><Link href={`/host/quizzes/${r.quiz_id || "archived"}/session/${r.session_id}`} className="text-indigo-700 underline">{t("View", "Vezi")}</Link></td></tr>)}
          </tbody></table></div>
          <p className="text-xs text-slate-500">{t("For meaningful comparisons, reuse the same quiz or quizzes of similar difficulty. This report shows the 500 most recent educational attempts across your sessions.", "Pentru comparații relevante, refolosește același test sau teste cu dificultate similară. Raportul include cele mai recente 500 de încercări educaționale din sesiunile tale.")}</p>
        </>}
      </>}
    </div>
  </details>;
}
