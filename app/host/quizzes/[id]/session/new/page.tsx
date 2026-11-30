"use client";
import {Suspense,useEffect,useState} from "react";
import {useParams,useRouter} from "next/navigation";
import {supabase} from "../../../../../../lib/supabase";
import {useLanguage} from "../../../../../../components/LanguageProvider";
import {quizText} from "../../../../../../lib/quizTypes";
function StartQuizSessionContent(){const {id}=useParams<{id:string}>();const router=useRouter();const {language}=useLanguage();const t=(en:string,ro:string)=>quizText(language,en,ro);const [title,setTitle]=useState("");const [name,setName]=useState("");const [busy,setBusy]=useState(false);const [error,setError]=useState("");useEffect(()=>{void supabase.rpc("quiz_get_mine",{p_quiz_id:id}).then(({data})=>setTitle(String(data?.draft?.title||"")));},[id]);async function create(){setBusy(true);const {data,error}=await supabase.rpc("quiz_create_session",{p_quiz_id:id,p_name:name});if(error)setError(error.message);else router.replace(`/host/quizzes/${id}/session/${data}`);setBusy(false);}return <main className="mx-auto max-w-xl space-y-5 p-6"><h1 className="text-3xl font-bold">{t("Host Quiz","Găzduiește test")}</h1><p>{title}</p><label className="block font-semibold">{t("Session name (optional)","Numele sesiunii (opțional)")}</label><input className="w-full rounded-lg border p-3" value={name} onChange={e=>setName(e.target.value)}/>{error&&<p className="text-red-700">{error}</p>}<button disabled={busy} onClick={()=>void create()} className="rounded-lg bg-indigo-600 px-4 py-3 text-white">{t("Create session","Creează sesiune")}</button></main>;}

export default function StartQuizSession(){
 return <Suspense fallback={<main className="mx-auto max-w-4xl p-6">Loading...</main>}><StartQuizSessionContent /></Suspense>;
}
