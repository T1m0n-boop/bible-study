"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export default function LeaderMCResults({ sessionId, questionId, options, ro }: {
  sessionId: string; questionId: string; options: string[]; ro: boolean;
}) {
  const [results, setResults] = useState<{total:number;counts:number[]} | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error,setError] = useState("");
  async function refresh() {
    const { data, error: resultError } = await supabase.rpc("get_session_mc_summary", { p_session_id: sessionId, p_question_id: questionId });
    if (resultError) setError(resultError.message);
    else { setResults(data as { total: number; counts: number[] }); setError(""); }
  }
  useEffect(() => {
    setResults(null);
    setRevealed(false);
    void refresh();
    void supabase.rpc("get_session_mc_reveal_state", { p_session_id: sessionId, p_question_id: questionId })
      .then(({ data }) => setRevealed(data === true));
  }, [sessionId,questionId]);
  async function reveal() {
    setBusy(true);
    const { error: resultError } = await supabase.rpc("set_session_mc_revealed", { p_session_id: sessionId, p_question_id: questionId, p_revealed: !revealed });
    if (resultError) setError(resultError.message); else { setRevealed(v => !v); setError(""); }
    setBusy(false);
  }
  return <section className="mt-5 space-y-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4">
    <h3 className="font-semibold">{ro ? "Răspunsuri cu variante" : "Multiple-choice responses"}</h3>
    <p className="text-xs text-slate-600">{ro ? "Rezumatul include răspunsurile salvate ale participanților conectați." : "Summary includes saved responses from signed-in participants."}</p>
    {results && <div className="space-y-2">
      <p className="text-sm">{ro ? "Participanți" : "Participants"}: {results.total}</p>
      {options.map((option,i)=><div key={i} className="text-sm">
        <p>{String.fromCharCode(65+i)}. {option} — {results.counts?.[i] ?? 0}</p>
        <div className="mt-1 h-2 rounded bg-white"><div className="h-2 rounded bg-indigo-600" style={{width:`${results.total ? 100*(results.counts?.[i]??0)/results.total : 0}%`}}/></div>
      </div>)}
    </div>}
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => void refresh()} className="rounded border border-indigo-400 bg-white px-3 py-2 text-sm">{ro ? "Actualizează rezultatele" : "Refresh results"}</button>
      <button type="button" disabled={busy} onClick={() => void reveal()} className="rounded bg-indigo-700 px-3 py-2 text-sm text-white disabled:opacity-40">{revealed ? (ro ? "Ascunde răspunsul corect" : "Hide correct answer") : (ro ? "Dezvăluie răspunsul corect" : "Reveal correct answer")}</button>
    </div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </section>;
}
