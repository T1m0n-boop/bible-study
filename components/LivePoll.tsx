"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";

type PollSnapshot = { is_open: boolean; total: number; counts: number[]; my_vote: number | null; results_visible: boolean };
type PollIdentity = { participantId: string; token: string } | null;

export function ParticipantPoll({ joinCode, blockId, question, options, identity, isLive }: {
  joinCode: string; blockId: string; question: string; options: string[];
  identity: PollIdentity; isLive: boolean;
}) {
  const { language } = useLanguage();
  const ro = language === "ro";
  const [snapshot, setSnapshot] = useState<PollSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    const { data, error: resultError } = await supabase.rpc("get_live_poll", {
      p_join_code: joinCode, p_block_id: blockId,
      p_participant_id: identity?.participantId ?? null,
      p_token: identity?.token ?? null,
    });
    if (resultError) setError(resultError.message);
    else if (data) { setSnapshot(data as PollSnapshot); setError(""); }
  }, [joinCode, blockId, identity?.participantId, identity?.token]);
  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => { if (!document.hidden) void reload(); }, 3000);
    return () => window.clearInterval(timer);
  }, [reload]);
  async function vote(index: number) {
    if (!identity || !isLive || !snapshot?.is_open || busy) return;
    setBusy(true); setError("");
    const { error: voteError } = await supabase.rpc("cast_live_poll_vote", {
      p_join_code: joinCode, p_block_id: blockId,
      p_participant_id: identity.participantId, p_token: identity.token,
      p_option_index: index,
    });
    if (voteError) setError(voteError.message);
    else await reload();
    setBusy(false);
  }
  return <section className="space-y-4" aria-label={ro ? "Sondaj" : "Poll"}>
    <h2 className="text-xl font-bold">{question}</h2>
    {!snapshot && !error && <p className="text-sm text-slate-500">{ro ? "Se încarcă sondajul..." : "Loading poll..."}</p>}
    {snapshot && <>
      <p className="text-sm text-slate-600">{snapshot.is_open && isLive ? (ro ? "Votarea este deschisă" : "Voting is open") : (ro ? "Votarea este închisă" : "Voting is closed")}</p>
      {options.map((option, i) => <button key={i} type="button"
        onClick={() => void vote(i)} disabled={!identity || !isLive || !snapshot.is_open || busy}
        aria-pressed={snapshot.my_vote === i}
        className={`w-full rounded-xl border p-3 text-left disabled:cursor-not-allowed ${snapshot.my_vote === i ? "border-indigo-600 bg-indigo-50 font-semibold" : "border-slate-300 bg-white"}`}>
        <span>{option}</span>{snapshot.my_vote === i && <span className="ml-2 text-indigo-700">✓</span>}
      </button>)}
      {!identity && <p className="text-sm text-amber-700">{ro ? "Se conectează participantul..." : "Connecting participant..."}</p>}
      {snapshot.results_visible ? <div className="space-y-2 border-t pt-4">
        <p className="text-sm font-semibold">{ro ? "Rezultate" : "Results"} · {snapshot.total} {ro ? "voturi" : "votes"}</p>
        {options.map((option, i) => <div key={i}>
          <div className="flex justify-between gap-2 text-sm"><span>{option}</span><span>{snapshot.total ? Math.round((snapshot.counts[i] ?? 0) * 100 / snapshot.total) : 0}%</span></div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-indigo-600" style={{ width: `${snapshot.total ? (snapshot.counts[i] ?? 0) * 100 / snapshot.total : 0}%` }} /></div>
        </div>)}
      </div> : <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600" role="status">{ro ? "Rezultatele vor fi afișate după închiderea votării." : "Results will appear after voting closes."}</p>}
    </>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </section>;
}

export function LeaderPoll({ sessionId, joinCode, blockId, question, options }: {
  sessionId: string; joinCode: string; blockId: string; question: string; options: string[];
}) {
  const { language } = useLanguage();
  const ro = language === "ro";
  const [state, setState] = useState<PollSnapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const reload = useCallback(async () => {
    const { data, error: err } = await supabase.rpc("get_live_poll", { p_join_code: joinCode, p_block_id: blockId });
    if (err) setError(err.message); else if (data) { setState(data as PollSnapshot); setError(""); }
  }, [joinCode, blockId]);
  useEffect(() => {
    void reload();
    const timer = setInterval(() => { if (!document.hidden) void reload(); }, 3000);
    return () => clearInterval(timer);
  }, [reload]);
  async function setVisibility(visible: boolean) {
    if (!state || busy) return;
    setBusy(true); setError("");
    const { error: err } = await supabase.rpc("leader_set_poll_results_visible", {
      p_session_id: sessionId, p_block_id: blockId, p_visible: visible,
    });
    if (err) setError(err.message); else await reload();
    setBusy(false);
  }
  async function toggle() {
    if (!state || busy) return;
    setBusy(true);
    const { error: err } = await supabase.rpc("leader_set_poll_open", {
      p_session_id: sessionId, p_block_id: blockId, p_is_open: !state.is_open,
    });
    if (err) setError(err.message); else await reload();
    setBusy(false);
  }
  return <section className="mt-4 space-y-3 rounded-xl border border-indigo-200 bg-white p-4">
    <h3 className="font-bold">{ro ? "Sondaj live" : "Live poll"}: {question}</h3>
    <p className="text-sm text-slate-600">{state?.total ?? 0} {ro ? "voturi" : "votes"}</p>
    {options.map((o, i) => <div key={i} className="space-y-1">
      <div className="flex justify-between gap-2 text-sm"><span>{o}</span><span>{state?.counts[i] ?? 0}</span></div>
      <div className="h-2 overflow-hidden rounded bg-slate-200"><div className="h-full bg-indigo-600" style={{ width: `${state?.total ? 100 * (state.counts[i] ?? 0) / state.total : 0}%` }} /></div>
    </div>)}
    <button type="button" disabled={!state || busy} onClick={() => void toggle()} className="rounded-lg border border-indigo-600 px-4 py-2 font-semibold text-indigo-700 disabled:opacity-40">
      {state?.is_open ? (ro ? "Închide votarea" : "Close voting") : (ro ? "Redeschide votarea" : "Reopen voting")}
    </button>
    {state && <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
      <p className="text-sm font-semibold">{ro ? "Rezultatele pe telefoane și proiector" : "Results on phones and projector"}</p>
      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input type="checkbox" checked={state.results_visible} disabled={busy || !state.is_open}
          onChange={event => void setVisibility(event.target.checked)} className="h-4 w-4" />
        {ro ? "Afișează rezultatele cât timp votarea este deschisă" : "Show results while voting is open"}
      </label>
      <p className="text-xs text-slate-500">{ro ? "Când opțiunea este oprită, participanții nu pot vedea numărul voturilor până la închiderea votării. Leaderul poate vedea rezultatele în continuare." : "When off, participants cannot view vote counts until voting closes. Leaders can still view the results."}</p>
    </div>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </section>;
}

export function ProjectorPoll({ joinCode, blockId, question, options }: {
  joinCode: string; blockId: string; question: string; options: string[];
}) {
  const { language } = useLanguage();
  const [state, setState] = useState<PollSnapshot | null>(null);
  useEffect(() => {
    let active = true;
    async function reload() {
      const { data } = await supabase.rpc("get_live_poll", { p_join_code: joinCode, p_block_id: blockId });
      if (active && data) setState(data as PollSnapshot);
    }
    void reload();
    const timer = setInterval(() => { if (!document.hidden) void reload(); }, 3000);
    return () => { active = false; clearInterval(timer); };
  }, [joinCode, blockId]);
  return <section className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-6 px-6 py-12">
    <h1 className="text-center text-3xl font-bold sm:text-5xl">{question}</h1>
    {state?.results_visible ? <>
    <p className="text-center text-xl text-indigo-300">{state.total} {language === "ro" ? "voturi" : "votes"}</p>
    {options.map((option, i) => <div key={i} className="space-y-2">
      <div className="flex justify-between gap-4 text-xl sm:text-2xl"><span>{option}</span><span>{state?.total ? Math.round((state.counts[i] ?? 0) * 100 / state.total) : 0}%</span></div>
      <div className="h-5 overflow-hidden rounded-full bg-slate-700"><div className="h-full rounded-full bg-indigo-400" style={{ width: `${state?.total ? (state.counts[i] ?? 0) * 100 / state.total : 0}%` }} /></div>
    </div>)}
    </> : <p role="status" className="text-center text-xl text-slate-300">{language === "ro" ? "Rezultatele vor apărea la închiderea votării." : "Results will appear when voting closes."}</p>}
  </section>;
}
