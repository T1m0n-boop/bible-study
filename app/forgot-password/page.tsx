"use client";
import { useState } from "react";
import Link from "next/link";
import { supabase } from "../../lib/supabase";
import { useLanguage } from "../../components/LanguageProvider";

export default function ForgotPassword() {
 const {language}=useLanguage(); const ro=language==="ro";
 const [email,setEmail]=useState(""); const [busy,setBusy]=useState(false);
 const [sent,setSent]=useState(false);const [error,setError]=useState("");
 async function submit(e:React.FormEvent) {
  e.preventDefault();if(busy)return;setBusy(true);setError("");
  const {error:err}=await supabase.auth.resetPasswordForEmail(email.trim(),{
   redirectTo:`${window.location.origin}/reset-password`,
  });
  if(err) setError(err.message); else setSent(true);
  setBusy(false);
 }
 return <main className="mx-auto max-w-md px-5 py-16 text-slate-900">
  <h1 className="text-3xl font-bold">{ro?"Recuperează parola":"Reset your password"}</h1>
  <p className="mt-3 text-slate-600">{ro?"Introdu adresa de e-mail pentru instrucțiuni de resetare.":"Enter your email to receive password reset instructions."}</p>
  <form className="mt-6 space-y-4" onSubmit={submit}>
   <label className="block font-medium">E-mail<input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 w-full rounded-lg border p-3" /></label>
   <button disabled={busy} className="rounded-lg bg-indigo-600 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy?"...":ro?"Trimite linkul":"Send reset link"}</button>
  </form>
  {sent&&<p role="status" className="mt-4 text-green-700">{ro?"Dacă adresa este înregistrată, verifică e-mailul pentru instrucțiuni.":"If that email is registered, check your inbox for instructions."}</p>}
  {error&&<p role="alert" className="mt-4 text-red-700">{error}</p>}
  <Link href="/participant-login" className="mt-6 inline-block text-indigo-700">{ro?"Înapoi la autentificare":"Back to sign in"}</Link>
 </main>;
}
