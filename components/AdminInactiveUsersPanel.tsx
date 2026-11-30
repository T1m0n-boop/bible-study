"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";

type InactiveUser = {
  user_id: string;
  email: string;
  leader_id: string | null;
  leader_email: string | null;
  last_active_at: string;
};

export default function AdminInactiveUsersPanel() {
  const { language } = useLanguage();
  const ro = language === "ro";
  const [members, setMembers] = useState<InactiveUser[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: resultError } = await supabase.rpc("admin_list_inactive_users");
    if (resultError) setError(resultError.message);
    else { setMembers((data ?? []) as InactiveUser[]); setError(""); }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 marker:hidden">
          <h2 className="text-xl font-bold">{ro ? "Utilizatori inactivi" : "Inactive Users"}</h2>
          <span className="text-sm text-slate-600">{loading ? "…" : `${members.length} ${ro ? "inactivi" : "inactive"}`} <span className="ml-2 inline-block transition-transform group-open:rotate-180">▾</span></span>
        </summary>
        <p className="mt-3 text-sm text-slate-600">{ro ? "Doar utilizatorii fără activitate de peste 3 luni. Conturile de leader sunt afișate separat." : "Only participants inactive for more than 3 months. Leader accounts are listed separately."}</p>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <div className="mt-4 divide-y divide-slate-200">
          {members.length === 0 && !loading && !error && <p className="py-3 text-sm text-slate-600">{ro ? "Nu există utilizatori inactivi." : "No inactive users."}</p>}
          {members.map(member => (
            <div key={member.user_id} className="flex flex-wrap items-start justify-between gap-3 py-4 text-sm">
              <div className="min-w-0 space-y-1">
                <p className="break-all font-medium">{member.email}</p>
                <p className="break-all text-slate-600">{ro ? "Leader atribuit:" : "Assigned leader:"} {member.leader_email || (ro ? "Niciun leader atribuit" : "No leader assigned")}</p>
                <p className="text-xs text-slate-500">{ro ? "Ultima activitate:" : "Last activity:"} {new Date(member.last_active_at).toLocaleDateString("en-GB")}</p>
              </div>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">{ro ? "Inactiv +3 luni" : "Inactive 3+ months"}</span>
            </div>
          ))}
        </div>
        <button type="button" className="mt-3 rounded-lg border px-3 py-2 text-sm" onClick={() => void load()} disabled={loading}>{ro ? "Actualizează" : "Refresh"}</button>
      </details>
    </section>
  );
}
