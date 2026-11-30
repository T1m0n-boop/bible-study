"use client";
import {Suspense,useEffect,useState} from "react";
import {useParams,useRouter} from "next/navigation";
import Link from "next/link";
import {supabase} from "../../../../../lib/supabase";
import {useLanguage} from "../../../../../components/LanguageProvider";
import {type QuizDraft,emptyQuestion,validateQuiz,quizText} from "../../../../../lib/quizTypes";
function EditQuizContent(){
 const {id}=useParams<{id:string}>();const router=useRouter();const {language}=useLanguage();const t=(en:string,ro:string)=>quizText(language,en,ro);
 const [draft,setDraft]=useState<QuizDraft|null>(null);const [versions,setVersions]=useState<{id:string;recorded_at:string;draft:QuizDraft}[]>([]);const [locked,setLocked]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");const [dirty,setDirty]=useState(false);
 useEffect(()=>{let mounted=true;void supabase.rpc("quiz_get_mine",{p_quiz_id:id}).then(({data,error})=>{if(!mounted)return;if(error){setError(error.message);return;}setDraft(data?.draft as QuizDraft);setLocked(!!data?.is_locked);void supabase.rpc("quiz_get_versions",{p_quiz_id:id}).then(({data:history})=>setVersions(history||[]));});return()=>{mounted=false;};},[id]);
 useEffect(()=>{if(!dirty)return;const guard=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",guard);return()=>window.removeEventListener("beforeunload",guard);},[dirty]);
 function patch(next:QuizDraft){setDraft(next);setDirty(true);setMessage("");}
 function setQuestion(idx:number,field:string,value:unknown){if(!draft)return;patch({...draft,questions:draft.questions.map((q,i)=>i===idx?{...q,[field]:value}:q)});}
 async function save(){if(!draft)return;const issue=validateQuiz(draft);if(issue){setError(issue);return;}setBusy(true);setError("");const {error}=await supabase.rpc("quiz_save",{p_quiz_id:id,p_draft:draft});if(error)setError(error.message);else{setMessage(t("Quiz saved.","Testul a fost salvat."));setDirty(false);const result=await supabase.rpc("quiz_get_versions",{p_quiz_id:id});if(!result.error)setVersions(result.data||[]);}setBusy(false);}
 if(!draft)return <main className="mx-auto max-w-4xl p-6">{error||t("Loading quiz...","Se încarcă testul...")}</main>;
 const input="w-full rounded-lg border border-slate-300 p-3 text-base";
 return <main className="mx-auto max-w-4xl space-y-5 px-4 py-8 text-slate-900">
  <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-bold">{t("Edit Quiz","Editează test")}</h1><Link href="/host/quizzes" className="rounded-lg border px-4 py-2">{t("My Quizzes","Testele mele")}</Link></div>
  {locked&&<p className="rounded-lg bg-amber-50 p-3">{t("This quiz is locked. Unlock it in My Quizzes to edit.","Acest test este blocat. Deblochează-l în Testele mele.")}</p>}
  <fieldset disabled={locked||busy} className="space-y-5 disabled:opacity-65">
   <section className="space-y-2 rounded-xl border p-4"><label className="block font-semibold">{t("Title","Titlu")}</label><input className={input} value={draft.title} maxLength={160} onChange={e=>patch({...draft,title:e.target.value})}/><label className="block font-semibold">{t("Description (optional)","Descriere (opțional)")}</label><textarea rows={2} className={input} value={draft.description} onChange={e=>patch({...draft,description:e.target.value})}/></section>
   <section className="space-y-3 rounded-xl border p-4"><h2 className="text-lg font-semibold">{t("Quiz Settings","Setările testului")}</h2>
    <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-3"><label htmlFor="quiz-purpose" className="mb-1 block font-semibold">{t("Quiz purpose","Scopul testului")}</label>
      <select id="quiz-purpose" className={input} value={draft.purpose??"entertainment"} onChange={e=>patch({...draft,purpose:e.target.value as "entertainment"|"educational"})}>
        <option value="entertainment">{t("Entertainment — excluded from learning progress","Distracție — exclus din progresul educațional")}</option>
        <option value="educational">{t("Educational — included in learning progress","Educațional — inclus în progresul învățării")}</option>
      </select>
      <p className="mt-2 text-sm text-slate-600">{t("Competition is a separate setting. Each new session saves its purpose permanently, so changing this template will not reclassify past sessions.","Competiția este o setare separată. Fiecare sesiune nouă își păstrează scopul, astfel modificarea șablonului nu reclasifică sesiunile anterioare.")}</p>
    </div>
    {([["competitive",t("Competitive mode (leaderboard)","Mod competitiv (clasament)")],["shuffleQuestions",t("Shuffle question order","Amestecă ordinea întrebărilor")],["shuffleOptions",t("Shuffle answer choices","Amestecă opțiunile de răspuns")],["allowBack",t("Allow going back","Permite revenirea la întrebări")],["timerVisible",t("Show timer to participants","Arată cronometrul participanților")]] as const).map(([field,label])=><label key={field} className="flex items-center gap-3"><input type="checkbox" checked={!!draft.settings[field]} onChange={e=>patch({...draft,settings:{...draft.settings,[field]:e.target.checked}})}/>{label}</label>)}
    <label className="block font-semibold">{t("Time limit","Limită de timp")}</label><select className={input} value={draft.settings.limitSeconds??0} onChange={e=>patch({...draft,settings:{...draft.settings,limitSeconds:Number(e.target.value)||null}})}><option value="0">{t("No limit (time used for ties only)","Fără limită (timpul departajează)")}</option><option value="300">5 {t("minutes","minute")}</option><option value="600">10 {t("minutes","minute")}</option><option value="900">15 {t("minutes","minute")}</option></select>
   </section>
   <section className="space-y-4"><div className="flex items-center justify-between"><h2 className="text-xl font-bold">{t("Questions","Întrebări")} ({draft.questions.length})</h2><button className="rounded-lg bg-indigo-600 px-4 py-2 text-white" onClick={()=>patch({...draft,questions:[...draft.questions,emptyQuestion()]})}>+ {t("Question","Întrebare")}</button></div>
    {draft.questions.map((q,i)=><div id={`quiz-q-${i}`} className="space-y-3 rounded-xl border bg-white p-4" key={q.id}><div className="flex items-center justify-between"><h3 className="font-semibold">{t("Question","Întrebare")} {i+1}</h3><div className="flex gap-2"><button className="rounded border p-2 disabled:opacity-30" disabled={i===0} onClick={()=>{const next=[...draft.questions];[next[i],next[i-1]]=[next[i-1],next[i]];patch({...draft,questions:next});}}>↑</button><button className="rounded border p-2 disabled:opacity-30" disabled={i===draft.questions.length-1} onClick={()=>{const next=[...draft.questions];[next[i],next[i+1]]=[next[i+1],next[i]];patch({...draft,questions:next});}}>↓</button><button className="rounded border p-2 text-red-700" onClick={()=>patch({...draft,questions:draft.questions.filter((_,idx)=>idx!==i)})}>{t("Remove","Elimină")}</button></div></div>
    <textarea className={input} placeholder={t("Question text","Textul întrebării")} value={q.text} onChange={e=>setQuestion(i,"text",e.target.value)}/>
    <p className="text-sm text-slate-600">{t("Select the correct answer using the radio button.","Selectează răspunsul corect folosind butonul rotund.")}</p>
    {q.options.map((o,j)=><div className="flex items-center gap-2" key={j}><input type="radio" name={`correct-${q.id}`} checked={q.correct===j} aria-label={`${t("Correct answer","Răspuns corect")} ${j+1}`} onChange={()=>setQuestion(i,"correct",j)}/><input className={input} value={o} placeholder={`${t("Answer","Răspuns")} ${j+1}`} onChange={e=>setQuestion(i,"options",q.options.map((v,k)=>k===j?e.target.value:v))}/><button className="rounded border p-2 disabled:opacity-30" disabled={q.options.length<=2} onClick={()=>{const next=q.options.filter((_,k)=>k!==j);setQuestion(i,"options",next);if(q.correct===j)setQuestion(i,"correct",0);else if(q.correct>j)setQuestion(i,"correct",q.correct-1);}}>×</button></div>)}
    <button className="rounded border px-3 py-2 disabled:opacity-30" disabled={q.options.length>=6} onClick={()=>setQuestion(i,"options",[...q.options,""])}>+ {t("Answer choice","Opțiune")}</button>
    <input className={input} placeholder={t("Scripture reference (optional)","Referință biblică (opțional)")} value={q.reference||""} onChange={e=>setQuestion(i,"reference",e.target.value)}/><textarea className={input} placeholder={t("Explanation after review (optional)","Explicație după recapitulare (opțional)")} value={q.explanation||""} onChange={e=>setQuestion(i,"explanation",e.target.value)}/>
    </div>)}
   </section>
  </fieldset>
  <details className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold">{t("Version history","Istoricul versiunilor")} ({versions.length})</summary><p className="my-2 text-sm text-slate-600">{t("Loading an older copy does not overwrite the saved quiz until you press Save.","Încărcarea unei copii vechi nu modifică testul salvat până când apeși Salvează.")}</p>{versions.map(v=><div key={v.id} className="flex items-center justify-between border-t py-2"><span className="text-sm">{new Date(v.recorded_at).toLocaleString(language==='ro'?'ro-RO':'en-GB')}</span><button className="rounded border px-3 py-2" disabled={locked||busy} onClick={()=>{if(window.confirm(t("Load this version into the editor? Unsaved edits will be replaced.","Încarci această versiune? Modificările nesalvate vor fi înlocuite.")))patch(v.draft);}}>{t("Load","Încarcă")}</button></div>)}</details>
  {error&&<p role="alert" className="text-red-700">{error}</p>}{message&&<p role="status" className="text-green-700">{message}</p>}
  <div className="sticky bottom-0 flex gap-3 border-t bg-white/95 p-3"><button disabled={busy||locked} className="rounded-lg bg-indigo-600 px-5 py-3 font-semibold text-white disabled:opacity-40" onClick={()=>void save()}>{busy?"...":t("Save Quiz","Salvează testul")}</button>{dirty&&<span className="self-center text-sm text-amber-700">{t("Unsaved changes","Modificări nesalvate")}</span>}</div>
 </main>;
}

export default function EditQuiz(){
 return <Suspense fallback={<main className="mx-auto max-w-4xl p-6">Loading...</main>}><EditQuizContent /></Suspense>;
}
