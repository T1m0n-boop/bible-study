"use client";
import {useRouter} from "next/navigation";
import {useState} from "react";
import {supabase} from "../../../../lib/supabase";
import {useLanguage} from "../../../../components/LanguageProvider";
import {templateDraft,quizText} from "../../../../lib/quizTypes";
export default function NewQuiz(){
 const router=useRouter();const {language}=useLanguage();const t=(en:string,ro:string)=>quizText(language,en,ro);
 const [kind,setKind]=useState("blank");const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 async function create(){setBusy(true);setError("");const {data,error}=await supabase.rpc("quiz_create",{p_draft:templateDraft(kind)});if(error)setError(error.message);else router.push(`/host/quizzes/${data}/edit`);setBusy(false);}
 return <main className="mx-auto max-w-2xl space-y-6 p-6"><h1 className="text-3xl font-bold">{t("Create Quiz","Creează test")}</h1><p>{t("Choose a starting template. All questions and settings are editable.","Alege un șablon. Toate întrebările și setările pot fi editate.")}</p><label htmlFor="template" className="font-semibold">{t("Quiz template","Șablon test")}</label><select id="template" className="w-full rounded-lg border p-3" value={kind} onChange={e=>setKind(e.target.value)}><option value="blank">{t("Blank Quiz","Test gol")}</option><option value="quick">{t("Quick Challenge (5 questions)","Provocare rapidă (5 întrebări)")}</option><option value="bible">{t("Bible Knowledge (10 questions)","Cunoștințe biblice (10 întrebări)")}</option><option value="practice">{t("Practice & Review (5 questions)","Exersare și recapitulare (5 întrebări)")}</option></select>{error&&<p role="alert" className="text-red-700">{error}</p>}<button disabled={busy} className="rounded-lg bg-indigo-600 px-5 py-3 text-white" onClick={()=>void create()}>{busy?"...":t("Create and edit","Creează și editează")}</button></main>;
}
