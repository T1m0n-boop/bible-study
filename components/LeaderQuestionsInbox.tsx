"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";

type InboxQuestion = {
  id: string; study_title: string; body: string; sender_name: string;
  is_anonymous: boolean; is_read: boolean; is_answered: boolean; is_locked: boolean; created_at: string;
};
type Filter = "all" | "unread" | "unanswered" | "locked";
export default function LeaderQuestionsInbox() {
  const { language } = useLanguage();
  const ro = language === "ro";
  const [questions, setQuestions] = useState<InboxQuestion[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [studyFilter, setStudyFilter] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    const { data, error: loadError } = await supabase.rpc("get_leader_study_questions");
    if (loadError) setError(loadError.message);
    else { setQuestions((data ?? []) as InboxQuestion[]); setError(""); }
    setLoading(false);
  }, []);
  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 30000);
    return () => window.clearInterval(interval);
  }, [refresh]);
  const unread = questions.filter(q => !q.is_read).length;
  const studies = Array.from(new Set(questions.map(q => q.study_title).filter(Boolean))).sort((a,b) => a.localeCompare(b));
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const visible = questions.filter(q =>
    (filter === "all" || (filter === "unread" && !q.is_read) || (filter === "unanswered" && !q.is_answered) || (filter === "locked" && q.is_locked)) &&
    (!studyFilter || q.study_title === studyFilter) &&
    (!normalizedSearch || [q.body, q.study_title, q.sender_name].some(value => value.toLocaleLowerCase().includes(normalizedSearch)))
  );
  const eligibleSelected = selected.filter(id => questions.some(q => q.id === id && !q.is_locked));
  const visibleUnlocked = visible.filter(q => !q.is_locked);
  const visibleUnlockedIds = new Set(visibleUnlocked.map(q => q.id));
  const visibleSelectedCount = eligibleSelected.filter(id => visibleUnlockedIds.has(id)).length;
  const allVisibleSelected = visibleUnlocked.length > 0 && visibleSelectedCount === visibleUnlocked.length;
  async function manage(id: string, action: string) {
    setBusy(true); setMessage(""); setError("");
    if (action === "delete" && !window.confirm(ro ? "Ștergi această întrebare?" : "Delete this question?")) { setBusy(false); return; }
    const { error: updateError } = await supabase.rpc("manage_leader_study_question", { p_id: id, p_action: action });
    if (updateError) setError(updateError.message);
    else await refresh();
    setBusy(false);
  }
  async function bulkDelete(allUnlocked: boolean) {
    const ids = allUnlocked ? questions.filter(q => !q.is_locked).map(q => q.id) : eligibleSelected;
    if (!ids.length) return;
    if (!window.confirm(ro ? `Ștergi definitiv ${ids.length} întrebări neblocate?` : `Permanently delete ${ids.length} unlocked questions?`)) return;
    setBusy(true); setMessage(""); setError("");
    const { data, error: deleteError } = await supabase.rpc("bulk_delete_leader_study_questions", { p_ids: ids });
    if (deleteError) setError(deleteError.message);
    else { setSelected([]); setMessage(ro ? `${data} întrebări șterse.` : `${data} questions deleted.`); await refresh(); }
    setBusy(false);
  }
  return <details className="mt-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <summary className="cursor-pointer text-lg font-semibold">{ro ? "Întrebări primite" : "Questions Received"} <span className="ml-2 text-sm font-medium text-indigo-700">{unread > 0 ? `${unread} ${ro ? "noi" : "new"}` : `${questions.length} ${ro ? "total" : "total"}`}</span></summary>
    <div className="mt-4 space-y-4">
      <p className="text-sm text-slate-600">{ro ? "Întrebări primite de la participanții la studiile tale. Întrebările blocate sunt protejate de ștergerea în masă." : "Questions from participants in your studies. Locked questions are protected against bulk deletion."}</p>
      <div className="flex flex-wrap gap-2">
        {(["all","unread","unanswered","locked"] as const).map(f => <button key={f} type="button" onClick={()=>setFilter(f)} aria-pressed={filter === f} className={`rounded-lg border px-3 py-2 text-sm ${filter === f ? "border-indigo-600 bg-indigo-50 text-indigo-800" : "border-slate-200"}`}>{({all:ro?"Toate":"All",unread:ro?"Necitite":"Unread",unanswered:ro?"Nerezolvate":"Unanswered",locked:ro?"Blocate":"Locked"})[f]}</button>)}
        <button type="button" onClick={()=>void refresh()} className="rounded-lg border px-3 py-2 text-sm">{ro ? "Actualizează" : "Refresh"}</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">
          {ro ? "Caută în întrebări" : "Search questions"}
          <input type="search" value={search} onChange={event => setSearch(event.target.value)}
            placeholder={ro ? "Caută după întrebare, studiu sau nume" : "Question, study, or name"}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          {ro ? "Filtrează după studiu" : "Filter by study"}
          <select value={studyFilter} onChange={event => setStudyFilter(event.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
            <option value="">{ro ? "Toate studiile" : "All studies"}</option>
            {studies.map(title => <option key={title} value={title}>{title}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-slate-500" aria-live="polite">{ro
        ? `${visible.length} din ${questions.length} întrebări afișate`
        : `Showing ${visible.length} of ${questions.length} questions`}</p>
      {loading && <p>{ro?"Se încarcă...":"Loading..."}</p>}
      {visible.length === 0 && !loading && <p className="text-sm text-slate-500">{ro ? "Nicio întrebare în această categorie." : "No questions in this category."}</p>}
      {visible.map(q => <article key={q.id} className="rounded-lg border border-slate-200 bg-slate-50 p-4">
        <div className="flex items-start gap-3">
          <input type="checkbox" aria-label={ro?"Selectează întrebarea":"Select question"} disabled={q.is_locked} checked={selected.includes(q.id)} onChange={e=>setSelected(prev=>e.target.checked?[...prev,q.id]:prev.filter(x=>x!==q.id))} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{q.sender_name || (ro ? "Participant" : "Participant")} {q.is_anonymous && <span className="text-xs font-normal text-slate-500">({ro ? "anonim" : "anonymous"})</span>}</p>
            <p className="text-xs text-slate-600">{q.study_title} · {new Date(q.created_at).toLocaleDateString("en-GB")}</p>
            <p className="mt-3 whitespace-pre-wrap break-words text-sm">{q.body}</p>
            <p className="mt-2 text-xs text-slate-500">{q.is_locked ? "🔒 " : ""}{q.is_answered ? (ro ? "Abordată" : "Addressed") : q.is_read ? (ro ? "Citită" : "Read") : (ro ? "Nouă" : "New")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={()=>void manage(q.id,q.is_read?"unread":"read")} className="rounded border bg-white px-3 py-1.5 text-xs">{q.is_read?(ro?"Marchează necitită":"Mark unread"):(ro?"Marchează citită":"Mark read")}</button>
              <button type="button" disabled={busy} onClick={()=>void manage(q.id,q.is_answered?"unanswered":"answered")} className="rounded border bg-white px-3 py-1.5 text-xs">{q.is_answered?(ro?"Redeschide":"Reopen"):(ro?"Marchează abordată":"Mark addressed")}</button>
              <button type="button" disabled={busy} onClick={()=>void manage(q.id,q.is_locked?"unlock":"lock")} className="rounded border bg-white px-3 py-1.5 text-xs">{q.is_locked?(ro?"Deblochează":"Unlock"):(ro?"Blochează":"Lock")}</button>
              <button type="button" disabled={busy||q.is_locked} onClick={()=>void manage(q.id,"delete")} className="rounded border border-red-300 bg-white px-3 py-1.5 text-xs text-red-700 disabled:opacity-30">{ro?"Șterge":"Delete"}</button>
            </div>
          </div>
        </div>
      </article>)}
      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <button type="button" disabled={busy || visibleUnlocked.length === 0}
          onClick={() => setSelected(previous => allVisibleSelected
            ? previous.filter(id => !visibleUnlockedIds.has(id))
            : Array.from(new Set([...previous, ...visibleUnlocked.map(q => q.id)])))}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-40">
          {allVisibleSelected
            ? (ro ? "Deselectează cele afișate" : "Deselect visible")
            : (ro ? "Selectează cele afișate" : "Select visible")}
        </button>
        <button type="button" disabled={busy || selected.length === 0} onClick={() => setSelected([])}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-40">
          {ro ? "Șterge selecția" : "Clear selection"}
        </button>
        <button type="button" disabled={busy||!eligibleSelected.length} onClick={()=>void bulkDelete(false)} className="rounded-lg border border-red-300 px-3 py-2 text-sm text-red-700 disabled:opacity-30">{ro?"Șterge selectate":"Delete selected"} ({eligibleSelected.length})</button>
        <button type="button" disabled={busy||!questions.some(q=>!q.is_locked)} onClick={()=>void bulkDelete(true)} className="rounded-lg border border-red-300 px-3 py-2 text-sm text-red-700 disabled:opacity-30">{ro?"Șterge toate neblocate":"Delete all unlocked"}</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="text-sm text-green-700">{message}</p>}
    </div>
  </details>;
}
