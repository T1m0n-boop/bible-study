"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";

export default function AccountDeleteButton({targetUserId, email, onDeleted, label}:{targetUserId?:string;email?:string;onDeleted?:()=>void;label?:string}){
 const {language}=useLanguage(); const ro=language==="ro";const router=useRouter();
 const [open,setOpen]=useState(false);const [confirmation,setConfirmation]=useState("");
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 async function deleteAccount(){
  if(confirmation!=="DELETE"||busy)return;
  setBusy(true);setError("");
  const {data}=await supabase.auth.getSession();
  if(!data.session){setError(ro?"Autentificare necesară":"Please sign in again");setBusy(false);return;}
  try{
   const response=await fetch("/api/account/delete",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${data.session.access_token}`},body:JSON.stringify({targetUserId,confirmation:"DELETE"})});
   const result=await response.json() as {error?:string;self?:boolean;deleted?:boolean};
   if(!response.ok||!result.deleted){setError(result.error??"Could not delete account");return;}
   setOpen(false);setConfirmation("");
   if(result.self){await supabase.auth.signOut();router.replace("/");router.refresh();}
   else onDeleted?.();
  }catch{setError(ro?"Conexiunea a eșuat":"Network error");}
  finally{setBusy(false);}
 }
 return <>
 <button type="button" onClick={()=>setOpen(!open)} className="rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50">{label??(ro?"Șterge contul":"Delete account")}</button>
 {open&&<div className="mt-3 rounded-xl border border-red-300 bg-red-50 p-4 text-slate-900">
  <p className="font-semibold text-red-800">{ro?"Ștergere definitivă":"Permanent account deletion"}</p>
  <p className="mt-2 text-sm">{ro?"Această operațiune nu poate fi anulată. Datele personale vor fi șterse. Modelele de studiu ale leaderilor vor rămâne pentru administrator.":"This cannot be undone. Personal data will be removed. Leaders' study templates will be preserved for the administrator."}</p>
  {email&&<p className="mt-2 break-all text-sm font-semibold">{email}</p>}
  <label className="mt-3 block text-sm">{ro?"Tastează DELETE pentru confirmare":"Type DELETE to confirm"}
   <input value={confirmation} onChange={e=>setConfirmation(e.target.value)} autoComplete="off" className="mt-1 w-full rounded-lg border p-2" placeholder="DELETE" />
  </label>
  <div className="mt-3 flex flex-wrap gap-2">
   <button type="button" disabled={busy||confirmation!=="DELETE"} onClick={()=>void deleteAccount()} className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white disabled:opacity-40">{busy?"...":ro?"Confirmă ștergerea":"Confirm deletion"}</button>
   <button type="button" onClick={()=>{setOpen(false);setError("");setConfirmation("");}} className="rounded-lg border px-4 py-2">{ro?"Anulează":"Cancel"}</button>
  </div>
  {error&&<p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
 </div>}
 </>;
}
