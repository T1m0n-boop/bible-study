"use client";
import { useEffect } from "react";
import { supabase } from "../lib/supabase";

// Active signed-in use is refreshed occasionally while the app is visible.
export default function AccountActivityTracker(){
 useEffect(()=>{
  let last=0;
  async function ping(){
   if(document.visibilityState!=="visible" || Date.now()-last<5*60*1000)return;
   const {data}=await supabase.auth.getSession();
   if(!data.session)return;
   last=Date.now();
   void supabase.rpc("record_my_activity");
  }
  void ping();
  const id=window.setInterval(()=>void ping(),15*60*1000);
  document.addEventListener("visibilitychange",ping);
  const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{
   if(event==="SIGNED_IN")last=0;
   if(event==="SIGNED_IN")window.setTimeout(()=>void ping(),0);
  });
  return ()=>{window.clearInterval(id);document.removeEventListener("visibilitychange",ping);subscription.unsubscribe();};
 },[]);
 return null;
}
