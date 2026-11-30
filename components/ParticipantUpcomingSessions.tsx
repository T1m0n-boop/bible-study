"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";

type Meeting = { id: string; kind: "study" | "quiz"; title: string; description: string; starts_at: string; timezone: string };
export default function ParticipantUpcomingSessions() {
 const { language } = useLanguage();
 const t = (en: string, ro: string) => language === "ro" ? ro : en;
 const [meetings, setMeetings] = useState<Meeting[]>([]);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState("");
 const load = useCallback(async () => {
   const { data, error: rpcError } = await supabase.rpc("planning_participant_upcoming");
   if (rpcError) setError(rpcError.message);
   else { setMeetings((data ?? []) as Meeting[]); setError(""); }
 }, []);
 useEffect(() => { let live = true; void load().finally(() => { if (live) setLoading(false); }); return () => { live = false; }; }, [load]);
 return <details className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" open>
   <summary className="cursor-pointer font-semibold">{t("Upcoming Sessions", "Sesiuni viitoare")} ({meetings.length})</summary>
   <p className="mt-2 text-sm text-slate-500">{t("Upcoming meetings announced by your assigned leader. Join codes are shared when the leader starts a session.", "Întâlnirile anunțate de leaderul tău. Codurile de acces vor fi disponibile când leaderul pornește sesiunea.")}</p>
   {loading && <p className="mt-3 text-sm text-slate-500">{t("Loading...", "Se încarcă...")}</p>}
   {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
   {!loading && !error && !meetings.length && <p className="mt-3 text-sm text-slate-500">{t("No upcoming meetings announced yet.", "Nu există întâlniri viitoare anunțate.")}</p>}
   <div className="mt-3 space-y-2">{meetings.map(m => <article key={m.id} className="rounded-lg border border-slate-200 p-3">
     <div className="flex items-center justify-between gap-2"><strong className="text-sm">{m.title}</strong><span className="rounded-full bg-indigo-50 px-2 py-1 text-xs text-indigo-700">{m.kind === "quiz" ? t("Quiz", "Test") : t("Bible Study", "Studiu biblic")}</span></div>
     <p className="mt-1 text-sm text-slate-600">{new Date(m.starts_at).toLocaleString(language === "ro" ? "ro-RO" : "en-GB", { dateStyle: "medium", timeStyle: "short" })}</p>
     {m.description && <p className="mt-1 text-sm text-slate-600">{m.description}</p>}
   </article>)}</div>
   <button type="button" onClick={() => void load()} className="mt-3 rounded-lg border px-3 py-2 text-sm">{t("Refresh schedule", "Actualizează programul")}</button>
 </details>;
}
