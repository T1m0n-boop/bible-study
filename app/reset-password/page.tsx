"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../../lib/supabase";
import { useLanguage } from "../../components/LanguageProvider";

export default function ResetPassword(){
 const {language}=useLanguage();const ro=language==="ro";
 const [ready,setReady]=useState(false);const [password,setPassword]=useState("");
 const [confirm,setConfirm]=useState("");const [message,setMessage]=useState("");const [busy,setBusy]=useState(false);
 useEffect(()=>{
  let alive=true;
  const {data:sub}=supabase.auth.onAuthStateChange((event,session)=>{
   if(alive && (event==="PASSWORD_RECOVERY" || (event==="SIGNED_IN" && session))) setReady(true);
  });
  void supabase.auth.getSession().then(({data})=>{if(alive && data.session)setReady(true);});
  return ()=>{alive=false;sub.subscription.unsubscribe();};
 },[]);
 async function submit(e:React.FormEvent){
  e.preventDefault(); if(password.length<8 || password!==confirm){setMessage(ro?"Parolele trebuie să coincidă și să conțină minimum 8 caractere.":"Passwords must match and contain at least 8 characters.");return;}
  setBusy(true);const {error}=await supabase.auth.updateUser({password});
  setMessage(error?.message ?? (ro?"Parola a fost actualizată. Te poți autentifica.":"Password changed. You may sign in."));
  setBusy(false);
 }
 return <main className="mx-auto max-w-md px-5 py-16 text-slate-900">
  <h1 className="text-3xl font-bold">{ro?"Parolă nouă":"Choose a new password"}</h1>
  {!ready?<p className="mt-4">{ro?"Deschide această pagină folosind linkul primit prin e-mail.":"Open this page using the password reset link in your email."}</p>:
  <form onSubmit={submit} className="mt-6 space-y-4">
   <label className="block">{ro?"Parolă nouă":"New password"}<input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 w-full rounded-lg border p-3"/></label>
   <label className="block">{ro?"Confirmă parola":"Confirm password"}<input type="password" required minLength={8} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} className="mt-2 w-full rounded-lg border p-3"/></label>
   <button disabled={busy} className="rounded-lg bg-indigo-600 px-5 py-3 font-semibold text-white">{ro?"Salvează parola":"Save password"}</button>
  </form>}
  {message&&<p role="status" className="mt-4">{message}</p>}
  <Link href="/participant-login" className="mt-6 inline-block text-indigo-700">{ro?"Autentificare":"Sign in"}</Link>
 </main>;
}
