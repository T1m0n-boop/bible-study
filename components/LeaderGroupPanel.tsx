"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";
import AccountDeleteButton from "./AccountDeleteButton";

type Member={user_id:string;email:string;leader_id:string|null;last_active_at:string;inactive:boolean;notify_now:boolean;snoozed_until:string|null};
export default function LeaderGroupPanel({admin=false}:{admin?:boolean}){
 const {language}=useLanguage();const ro=language==="ro";
 const [members,setMembers]=useState<Member[]>([]);const [alerts,setAlerts]=useState<string[]>([]);
 const [error,setError]=useState("");const [message,setMessage]=useState("");const [busy,setBusy]=useState("");
 const load=useCallback(async()=>{
  const {data,error:err}=await supabase.rpc("list_my_group_members");
  if(err){setError(err.message);return;}
  setError("");const all=(data??[]) as Member[];
  const newAlerts=all.filter(m=>m.notify_now);
  if(newAlerts.length){
   setAlerts(prev=>[...new Set([...prev,...newAlerts.map(m=>m.user_id)])]);
   await Promise.all(newAlerts.map(m=>supabase.rpc("ack_inactivity_notice",{p_member_id:m.user_id})));
  }
  setMembers(all);
 },[]);
 useEffect(()=>{void load();},[load]);
 async function snooze(id:string,months:number|null){
  setBusy(id);setMessage("");
  const {error:err}=await supabase.rpc("snooze_inactivity_notice",{p_member_id:id,p_months:months});
  if(err)setError(err.message);
  else{setAlerts(prev=>prev.filter(item=>item!==id));setMessage(ro?"Notificare amânată.":"Notification snoozed.");void load();}
  setBusy("");
 }
 return <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
  <details>
   <summary className="flex cursor-pointer items-center justify-between font-semibold">{admin?(ro?"Utilizatori fără leader și inactivitate":"Unassigned users and inactivity"):(ro?"Grupul meu · participanți":"My group · Participants")}
    <span className="text-sm font-normal text-slate-500">{members.length} · {members.filter(m=>m.inactive).length} {ro?"inactivi":"inactive"} ▾</span>
   </summary>
   <p className="mt-3 text-sm text-slate-600">{ro?"După trei luni de inactivitate, poți amâna alerta sau șterge contul. Reactivarea elimină această permisiune.":"After three months without activity, snooze the alert or delete the account. Activity removes this permission."}</p>
   {error&&<p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
   {message&&<p role="status" className="mt-3 text-sm text-green-700">{message}</p>}
   <div className="mt-4 divide-y">
    {members.length===0?<p className="py-3 text-sm text-slate-600">{ro?"Nu există participanți în acest grup.":"No participants in this group."}</p>:members.map(m=><div key={m.user_id} className="py-4">
     <div className="flex flex-wrap items-center gap-2">
      <span className="break-all font-medium">{m.email}</span>
      {m.inactive&&<span className="rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-800">⚠ {ro?"Inactiv +3 luni":"Inactive 3+ months"}</span>}
     </div>
     <p className="mt-1 text-xs text-slate-500">{ro?"Ultima activitate":"Last activity"}: {new Date(m.last_active_at).toLocaleDateString("en-GB")}</p>
     {alerts.includes(m.user_id)&&<p role="status" className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{ro?"Notificare: acest participant nu a fost activ de peste 3 luni.":"Notice: this participant has been inactive for over three months."}
      <button onClick={()=>setAlerts(prev=>prev.filter(x=>x!==m.user_id))} className="ml-2 underline">{ro?"Închide":"Dismiss"}</button></p>}
     {m.inactive&&<div className="mt-3 flex flex-wrap items-center gap-2">
      <label className="text-xs">{ro?"Amână notificarea":"Snooze notification"}
       <select defaultValue="" disabled={busy===m.user_id} onChange={e=>{if(e.target.value)void snooze(m.user_id,e.target.value==="forever"?null:Number(e.target.value));e.currentTarget.value="";}} className="ml-2 rounded border bg-white p-2 text-sm">
        <option value="">{ro?"Alege":"Choose"}</option><option value="1">1 {ro?"lună":"month"}</option><option value="2">2 {ro?"luni":"months"}</option><option value="3">3 {ro?"luni":"months"}</option><option value="forever">{ro?"Pe termen nelimitat":"Indefinitely"}</option>
       </select>
      </label>
      <AccountDeleteButton targetUserId={m.user_id} email={m.email} onDeleted={()=>void load()} />
     </div>}
    </div>)}
   </div>
  </details>
 </section>;
}
