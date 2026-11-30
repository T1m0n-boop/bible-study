"use client";
import {Suspense,useCallback,useEffect,useState} from "react";
import {useParams} from "next/navigation";
import Link from "next/link";
import {supabase} from "../../../../../../lib/supabase";
import {useLanguage} from "../../../../../../components/LanguageProvider";
import {quizText} from "../../../../../../lib/quizTypes";
type Attempt={id:string;name:string;score:number|null;elapsed:number|null;completed:string|null};
type Stat={id:string;text:string;correct:number;explanation?:string;reference?:string;total:number;options:{index:number;text:string;count:number}[]};
type Session={id:string;code:string;name:string;title:string;phase:string;review_index:number;results_scope:string;draft:{questions:unknown[];settings:{competitive:boolean}};attempts:Attempt[]};
function HostQuizContent(){const {id,sessionId}=useParams<{id:string;sessionId:string}>();const {language}=useLanguage();const t=(en:string,ro:string)=>quizText(language,en,ro);const [session,setSession]=useState<Session|null>(null);const [stats,setStats]=useState<Stat[]>([]);const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 const load=useCallback(async()=>{const {data,error}=await supabase.rpc("quiz_leader_session",{p_session_id:sessionId});if(error){setError(error.message);return;}setSession(data as Session);if(["closed","review","results"].includes(data.phase)){const r=await supabase.rpc("quiz_review_stats",{p_session_id:sessionId});if(!r.error)setStats(r.data||[]);} },[sessionId]);
 useEffect(()=>{void load();const timer=setInterval(()=>void load(),3000);return()=>clearInterval(timer);},[load]);
 async function phase(p_phase:string){if(p_phase==='closed'&&!window.confirm(t("Close the quiz and finalize unfinished attempts?","Închizi testul și finalizezi încercările neterminate?")))return;setBusy(true);setError("");const {error}=await supabase.rpc("quiz_set_phase",{p_session_id:sessionId,p_phase});if(error)setError(error.message);await load();setBusy(false);}
 async function scope(p_scope:string){setBusy(true);const {error}=await supabase.rpc("quiz_set_results_scope",{p_session_id:sessionId,p_scope});if(error)setError(error.message);await load();setBusy(false);}
 async function review(p_index:number){setBusy(true);const {error}=await supabase.rpc("quiz_set_review",{p_session_id:sessionId,p_index});if(error)setError(error.message);await load();setBusy(false);}
 if(!session)return <main className="mx-auto max-w-4xl p-6">{error||"Loading..."}</main>;
 const finished=session.attempts.filter(a=>!!a.completed).length;const competitive=session.draft?.settings?.competitive;
 const sorted=[...session.attempts].filter(a=>a.completed).sort((a,b)=>(b.score??0)-(a.score??0)||(a.elapsed??999999)-(b.elapsed??999999));
 const active=["open","no_new"].includes(session.phase);const closed=["closed","review","results"].includes(session.phase);const st=stats[session.review_index];
 const questionTotal=session.draft.questions.length;
 const privateResults=sorted;
 const sessionCode=session.code;
 function exportPrivateResults(){
  const csvEscape=(value:string|number)=>`"${String(value).replace(/"/g,'""')}"`;
  const headings=[t("Participant","Participant"),t("Correct","Corecte"),t("Questions","Întrebări"),t("Score %","Procent"),t("Time (seconds)","Timp (secunde)")];
  const records=privateResults.map(a=>[a.name,a.score??0,questionTotal,questionTotal?Math.round((a.score??0)*100/questionTotal):0,a.elapsed??""]);
  const csv="\uFEFF"+[headings,...records].map(row=>row.map(csvEscape).join(",")).join("\r\n");
  const blob=new Blob([csv],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob);
  const link=document.createElement("a");
  link.href=url;link.download=`quiz-results-${sessionCode}.csv`;document.body.appendChild(link);link.click();link.remove();
  URL.revokeObjectURL(url);
 }

 return <main className="mx-auto max-w-5xl space-y-5 px-4 py-8 text-slate-900">
  <div className="flex flex-wrap items-center justify-between"><h1 className="text-3xl font-bold">{session.title}</h1><Link className="rounded border p-2" href="/host/quizzes">{t("My Quizzes","Testele mele")}</Link></div>
  <section className="rounded-xl border bg-indigo-50 p-5"><p className="font-semibold">{t("Join at","Intră la")} <span className="text-indigo-700">/quiz/{session.code}</span></p><p className="mt-2 text-4xl font-black tracking-widest">{session.code}</p><p className="mt-2">{t("Status","Stare")}: <strong>{session.phase}</strong></p><p className="mt-2">{t("Participants","Participanți")}: {session.attempts.length} · {t("Finished","Au terminat")}: {finished} · {t("In progress","În desfășurare")}: {session.attempts.length-finished}</p></section>
  <div className="flex flex-wrap gap-2">{session.phase==='waiting'&&<button disabled={busy} className="rounded-lg bg-green-700 px-4 py-3 text-white" onClick={()=>void phase('open')}>{t("Unlock Quiz","Deschide testul")}</button>}
   {session.phase==='open'&&<button disabled={busy} className="rounded-lg border px-4 py-3" onClick={()=>void phase('no_new')}>{t("Stop New Starts","Oprește începuturile noi")}</button>}
   {active&&<button disabled={busy} className="rounded-lg bg-red-700 px-4 py-3 text-white" onClick={()=>void phase('closed')}>{t("Close & Finalize","Închide și finalizează")}</button>}
   {session.phase==='closed'&&<button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-3 text-white" onClick={()=>void phase('review')}>{t("Begin Question Review","Începe recapitularea")}</button>}
   {session.phase==='review'&&<button disabled={busy} className="rounded-lg bg-indigo-600 px-4 py-3 text-white" onClick={()=>void phase('results')}>{t("Reveal Results","Arată rezultatele")}</button>}
   {active&&<button disabled={busy} className="rounded-lg border px-4 py-3 text-red-700" onClick={()=>{if(window.confirm(t("Cancel this quiz?","Anulezi testul?")))void phase('cancelled');}}>{t("Cancel","Anulează")}</button>}</div>
  {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-700">{error}</p>}
  <section className="space-y-2 rounded-xl border p-4"><h2 className="text-xl font-semibold">{t("Participants","Participanți")}</h2><div className="grid gap-2 sm:grid-cols-2">{session.attempts.map(a=><div key={a.id} className="flex justify-between rounded-lg bg-slate-50 p-3"><span>{a.name}</span><span>{a.completed?(closed?`${a.score}/${session.draft.questions.length}`:t("Finished","Terminat")):t("In progress","În curs")}</span></div>)}</div></section>
  {closed&&<section className="space-y-4 rounded-xl border p-4"><h2 className="text-xl font-semibold">{t("Question review","Recapitularea întrebărilor")}</h2>
   {session.phase==='review'&&<div className="flex flex-wrap gap-2"><button className="rounded border px-4 py-2" disabled={busy||session.review_index===0} onClick={()=>void review(session.review_index-1)}>← {t("Previous","Anterior")}</button><span className="p-2">{session.review_index+1}/{stats.length}</span><button className="rounded border px-4 py-2" disabled={busy||session.review_index>=stats.length-1} onClick={()=>void review(session.review_index+1)}>{t("Next","Următor")} →</button></div>}
   {(session.phase==='review'?[st]:stats).filter(Boolean).map((q:Stat)=> <div key={q.id} className="space-y-3 rounded-lg bg-slate-50 p-4"><h3 className="font-semibold">{q.text}</h3>{q.options.map(o=><div key={o.index}><div className="flex justify-between text-sm"><span>{o.index===q.correct?'✓ ':''}{o.text}</span><span>{q.total?Math.round(o.count*100/q.total):0}% ({o.count}/{q.total})</span></div><div className="mt-1 h-2 rounded bg-slate-200"><div className={`h-2 rounded ${o.index===q.correct?'bg-green-600':'bg-indigo-400'}`} style={{width:`${q.total?o.count*100/q.total:0}%`}}/></div></div>)}{q.reference&&<p className="text-sm text-slate-600">{q.reference}</p>}{q.explanation&&<p className="text-sm">{q.explanation}</p>}</div>)}
  </section>}
  {session.phase==='results'&&competitive&&<section className="rounded-xl border p-5"><h2 className="text-2xl font-bold">🏆 {t("Leaderboard","Clasament")}</h2><div className="my-3 flex gap-2"><button className="rounded border px-3 py-2" disabled={busy} onClick={()=>void scope('top3')}>{t("Top 3","Primii 3")}</button><button className="rounded border px-3 py-2" disabled={busy} onClick={()=>void scope('all')}>{t("Full leaderboard","Clasament complet")}</button></div><div className="mt-3 space-y-2">{sorted.filter((_,i)=>session.results_scope==='all'||i<3).map((a,i)=><div className="flex justify-between rounded-lg bg-slate-50 p-3" key={a.id}><span>{i<3?['🥇','🥈','🥉'][i]:`${i+1}.`} {a.name}</span><strong>{a.score}/{session.draft.questions.length} · {a.elapsed}s</strong></div>)}</div></section>}
  {closed&&<section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-semibold">{t("Private session scores","Rezultatele private ale sesiunii")}</h2>
      <p className="mt-1 text-sm text-slate-600">{t("Saved for the leader only, including practice quizzes. Not added to participants' study libraries.","Păstrate doar pentru leader, inclusiv testele de exersare. Nu sunt adăugate în bibliotecile participanților.")}</p></div>
      <button type="button" onClick={exportPrivateResults} disabled={!privateResults.length} className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm font-medium text-indigo-700 disabled:opacity-40">{t("Export scores (CSV)","Exportă rezultatele (CSV)")}</button>
    </div>
    <div className="overflow-x-auto"><table className="w-full min-w-[380px] text-left text-sm"><thead><tr className="border-b border-slate-200 text-slate-600"><th scope="col" className="p-2">{t("Participant","Participant")}</th><th scope="col" className="p-2">{t("Correct","Corecte")}</th><th scope="col" className="p-2">{t("Score","Procent")}</th><th scope="col" className="p-2">{t("Time","Timp")}</th></tr></thead>
      <tbody>{privateResults.map(a=><tr key={a.id} className="border-b border-slate-100"><td className="p-2 font-medium">{a.name}</td><td className="p-2">{a.score??0}/{questionTotal}</td><td className="p-2">{questionTotal?Math.round((a.score??0)*100/questionTotal):0}%</td><td className="p-2">{a.elapsed===null?t("Not available","Indisponibil"):`${a.elapsed}s`}</td></tr>)}</tbody>
    </table></div>
    {privateResults.length===0&&<p className="text-sm text-slate-500">{t("No completed attempts.","Nicio încercare finalizată.")}</p>}
    <p className="text-xs text-slate-500">{t("For progress comparisons across sessions, ask participants to use a consistent display name.","Pentru compararea progresului între sesiuni, roagă participanții să folosească același nume afișat.")}</p>
  </section>}

 </main>;
}

export default function HostQuiz(){
 return <Suspense fallback={<main className="mx-auto max-w-4xl p-6">Loading...</main>}><HostQuizContent /></Suspense>;
}
