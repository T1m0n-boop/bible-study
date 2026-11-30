"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";

type Item = { id: string; study_title: string; session_name: string | null; participant: string;
  clarity: "very_clear" | "mostly_clear" | "needs_clarification"; body: string;
  is_anonymous: boolean; is_read: boolean; created_at: string };
export default function LeaderSessionFeedbackInbox() {
  const { language } = useLanguage();
  const tr = (en: string, ro: string) => language === "ro" ? ro : en;
  const [items,setItems] = useState<Item[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState<string|null>(null);
  const [query,setQuery] = useState("");
  const [unreadOnly,setUnreadOnly] = useState(false);
  const load = useCallback(async () => {
    const {data,error:loadError} = await supabase.rpc("get_my_leader_session_feedback");
    if(loadError) setError(loadError.message);
    else { setItems((data ?? []) as Item[]); setError(""); }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function manage(id:string, action:"read"|"unread"|"delete") {
    if(action === "delete" && !window.confirm(tr("Delete this feedback?", "Ștergi acest feedback?"))) return;
    setBusy(id);
    const {error:changeError} = await supabase.rpc("manage_my_leader_session_feedback", {p_id:id,p_action:action});
    if(changeError) setError(changeError.message);
    else await load();
    setBusy(null);
  }
  const unread=items.filter(x=>!x.is_read).length;
  const filtered=items.filter(x=>(!unreadOnly||!x.is_read) &&
    [x.study_title,x.session_name,x.participant,x.body].join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <details className="mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <summary className="cursor-pointer font-semibold">{tr("Session Feedback", "Feedback despre studii")} {unread>0?`(${unread} ${tr("unread", "necitite")})`:""}</summary>
    <div className="mt-4 space-y-3">
      <p className="text-sm text-slate-600">{tr("Private feedback from participants after a study session. Not the same as Questions Received.", "Feedback privat de la participanți după sesiune, separat de Întrebări primite.")}</p>
      <div className="flex flex-wrap gap-3">
        <input aria-label={tr("Search feedback", "Caută feedback")} value={query} onChange={e=>setQuery(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border p-2 text-sm" placeholder={tr("Search study or feedback…", "Caută studiu sau feedback…")} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={unreadOnly} onChange={e=>setUnreadOnly(e.target.checked)} />{tr("Unread only", "Doar necitite")}</label>
        <button onClick={()=>void load()} type="button" className="rounded-lg border px-3 py-2 text-sm">{tr("Refresh", "Reîncarcă")}</button>
      </div>
      {loading&&<p className="text-sm">{tr("Loading…", "Se încarcă…")}</p>}
      {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
      {!loading&&!filtered.length&&<p className="text-sm text-slate-500">{tr("No feedback found.", "Nu există feedback.")}</p>}
      {filtered.map(item=><article key={item.id} className="rounded-lg border border-slate-200 p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><p className="font-semibold">{item.study_title}</p>
            <p className="text-xs text-slate-500">{item.session_name||tr("Study session", "Sesiune de studiu")} · {new Intl.DateTimeFormat("en-GB", {day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date(item.created_at))}</p>
            <p className="mt-1 text-sm">{item.is_anonymous?tr("Anonymous", "Anonim"):item.participant}</p></div>
          {!item.is_read&&<span className="rounded bg-indigo-100 px-2 py-1 text-xs text-indigo-800">{tr("New", "Nou")}</span>}
        </div>
        <p className="mt-2 text-sm font-medium">{item.clarity==="very_clear"?tr("Very clear", "Foarte clar"):item.clarity==="mostly_clear"?tr("Mostly clear", "În mare parte clar"):tr("Needs clarification", "Necesită clarificări")}</p>
        {item.body&&<p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.body}</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busy===item.id} onClick={()=>void manage(item.id,item.is_read?"unread":"read")}
            className="rounded border px-3 py-1.5 text-xs">{item.is_read?tr("Mark unread", "Marchează necitit"):tr("Mark read", "Marchează citit")}</button>
          <button type="button" disabled={busy===item.id} onClick={()=>void manage(item.id,"delete")}
            className="rounded border border-red-300 px-3 py-1.5 text-xs text-red-700">{tr("Delete", "Șterge")}</button>
        </div>
      </article>)}
    </div>
  </details>;
}
