"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../../../lib/supabase";
import { useLanguage } from "../../../components/LanguageProvider";
import AccountDeleteButton from "../../../components/AccountDeleteButton";
import AskLeaderPanel from "../../../components/AskLeaderPanel";
import ParticipantUpcomingSessions from "../../../components/ParticipantUpcomingSessions";

type LibraryRecord = {
  session_id: string;
  join_code: string;
  session_name: string | null;
  status: "waiting" | "live" | "ended";
  study_id: string;
  study_title: string;
  passage: string | null;
  note_count: number;
  updated_at: string;
};

export default function ParticipantDashboard() {
  const { t, language } = useLanguage();
  const [email, setEmail] = useState<string | null>(null);
  const [leaderEmail, setLeaderEmail] = useState("");
  const [leaderDraft, setLeaderDraft] = useState("");
  const [leaderNotice, setLeaderNotice] = useState("");
  const [leaderBusy, setLeaderBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [accountRole, setAccountRole] = useState<"admin" | "leader" | null>(null);
  const [items, setItems] = useState<LibraryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) {
      setSignedIn(false);
      setAccountRole(null);
      setEmail(null);
      setItems([]);
      setError("");
      return;
    }
    setSignedIn(true);
    setEmail(auth.user.email ?? null);
    const [leaderRole, adminRole] = await Promise.all([
      supabase.from("study_leaders").select("user_id").eq("user_id", auth.user.id).maybeSingle(),
      supabase.rpc("is_study_admin"),
    ]);
    setAccountRole(adminRole.data === true ? "admin" : leaderRole.data ? "leader" : null);
    const { data: association, error: associationError } = await supabase.rpc("get_my_study_leader");
    if (!associationError) {
      let current = typeof association === "string" ? association : "";
      const preferred = auth.user.user_metadata?.preferred_leader_email;
      // Account metadata is only a signup suggestion. Apply it once after the user signs in.
      if (!current && typeof preferred === "string" && preferred.trim()) {
        const { data: assigned, error: assignError } = await supabase.rpc("set_my_study_leader", { p_leader_email: preferred.trim() });
        if (!assignError) {
          current = typeof assigned === "string" ? assigned : "";
          await supabase.auth.updateUser({ data: { preferred_leader_email: null } });
        } else setLeaderNotice(assignError.message);
      }
      setLeaderEmail(current);
      setLeaderDraft(current);
    }
    const { data, error: libraryError } = await supabase.rpc("get_my_study_library");
    if (libraryError) {
      setError(libraryError.message);
      return;
    }
    setItems((data ?? []) as LibraryRecord[]);
    setError("");
  }, []);

  useEffect(() => {
    let active = true;
    async function initialLoad() {
      try { await load(); }
      catch { if (active) setError("dashboard.loadFailed"); }
      finally { if (active) setLoading(false); }
    }
    void initialLoad();
    return () => { active = false; };
  }, [load]);

  async function refresh() {
    setRefreshing(true);
    try { await load(); }
    catch { setError("dashboard.refreshFailed"); }
    finally { setRefreshing(false); }
  }

  async function saveLeader(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (leaderBusy) return;
    setLeaderBusy(true); setLeaderNotice("");
    const { data, error: changeError } = await supabase.rpc("set_my_study_leader", { p_leader_email: leaderDraft.trim() });
    if (changeError) setLeaderNotice(changeError.message);
    else {
      const newEmail = typeof data === "string" ? data : "";
      setLeaderEmail(newEmail); setLeaderDraft(newEmail);
      const { error: metadataError } = await supabase.auth.updateUser({ data: { preferred_leader_email: null } });
      if (metadataError) setLeaderNotice(metadataError.message);
      else setLeaderNotice(language === "ro" ? "Leaderul a fost actualizat." : "Leader association updated.");
    }
    setLeaderBusy(false);
  }

  const active = items.filter((item) => item.status !== "ended");
  const ended = items.filter((item) => item.status === "ended");
  const noteCount = items.reduce((sum, item) => sum + Number(item.note_count || 0), 0);
  const errorMessage = error === "dashboard.loadFailed" || error === "dashboard.refreshFailed" ? t(error) : error;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">


      <div className="mx-auto max-w-5xl space-y-8 px-6 py-10">
        <section className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">{t("nav.dashboard")}</h1>
            <p className="mt-2 text-slate-600">
              {signedIn && email ? `${t("account.signedInAs")} ${email}` : t("dashboard.intro")}
            </p>
          </div>
          {signedIn && <button type="button" onClick={() => void refresh()} disabled={loading || refreshing}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-medium hover:bg-slate-100 disabled:opacity-50">
            {refreshing ? t("dashboard.refreshing") : t("dashboard.refresh")}
          </button>}
        </section>

        {loading && <p>{t("dashboard.loading")}</p>}
        {!loading && !signedIn && (
          <section className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
            <h2 className="text-xl font-semibold">{t("dashboard.signInTitle")}</h2>
            <p className="mt-2 text-slate-600">{t("dashboard.signInDescription")}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href="/participant-login" className="rounded-lg bg-indigo-600 px-5 py-3 font-medium text-white hover:bg-indigo-700">{t("nav.signIn")}</Link>
              <Link href="/register" className="rounded-lg border border-slate-300 px-5 py-3 font-medium hover:bg-slate-50">{t("dashboard.createAccount")}</Link>
              <Link href="/join" className="rounded-lg border border-slate-300 px-5 py-3 font-medium hover:bg-slate-50">{t("dashboard.joinGuest")}</Link>
            </div>
          </section>
        )}

        {!loading && signedIn && (
          <>
            {accountRole && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-900">
                <span className="rounded-full bg-indigo-100 px-2 py-1 text-xs font-semibold">
                  {accountRole === "admin" ? "Admin" : "Leader"}
                </span>
                <span>{language === "ro"
                  ? "Aceste secțiuni sunt afișate ca pentru participanți, ca să îi poți îndruma când folosesc aplicația."
                  : "These sections show the participant experience, so you can guide others when using the app."}</span>
              </div>
            )}
            <details className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <summary className="cursor-pointer font-semibold">{language === "ro" ? "Profil · leaderul meu" : "Profile · My Leader"}</summary>
              <p className="mt-3 text-sm text-slate-600">{language === "ro" ? "Opțional. Poți alege sau modifica leaderul folosind adresa lui de e-mail. Acest lucru nu schimbă permisiunile contului." : "Optional. Choose or change your leader using their email address. This does not change account permissions."}</p>
              <p className="mt-2 text-sm">{language === "ro" ? "Leader actual:" : "Current leader:"} <strong>{leaderEmail || (language === "ro" ? "Niciunul" : "None")}</strong></p>
              <form onSubmit={event => void saveLeader(event)} className="mt-3 flex flex-wrap gap-2">
                <input type="email" value={leaderDraft} onChange={event => setLeaderDraft(event.target.value)} placeholder="leader@example.com"
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2" aria-label={language === "ro" ? "E-mailul leaderului" : "Leader email"} />
                <button type="submit" disabled={leaderBusy} className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-50">{language === "ro" ? "Salvează" : "Save"}</button>
              </form>
              <p className="mt-2 text-xs text-slate-500">{language === "ro" ? "Golește câmpul și salvează pentru a elimina asocierea." : "Clear the field and save to remove the association."}</p>
              {leaderNotice && <p role="status" className="mt-2 text-sm text-indigo-700">{leaderNotice}</p>}
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-sm font-medium">{language === "ro" ? "Limba preferată" : "Preferred language"}</p>
                <p className="mt-1 text-xs text-slate-600">{language === "ro" ? "Alege Română sau English din meniul de sus. Pentru conturile autentificate, alegerea este păstrată și pe alte dispozitive." : "Choose Română or English in the menu above. For signed-in accounts your choice is saved across devices."}</p>
              </div>
              <div className="mt-5 border-t pt-4"><p className="mb-2 text-sm text-slate-600">{language === "ro" ? "Ștergerea contului este definitivă. Notițele personale vor fi șterse." : "Deleting your account is permanent. Your personal notes will be deleted."}</p><AccountDeleteButton email={email ?? undefined}/></div>
            </details>
            <ParticipantUpcomingSessions />
            <AskLeaderPanel leaderEmail={leaderEmail} />
            {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">{t("dashboard.studiesError")}: {errorMessage}</p>}
            {!error && <>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl border bg-white p-5"><p className="text-sm text-slate-600">{t("dashboard.studiesWithNotes")}</p><p className="mt-2 text-3xl font-bold">{items.length}</p></div>
                <div className="rounded-xl border bg-white p-5"><p className="text-sm text-slate-600">{t("dashboard.ongoingSessions")}</p><p className="mt-2 text-3xl font-bold">{active.length}</p></div>
                <div className="rounded-xl border bg-white p-5"><p className="text-sm text-slate-600">{t("dashboard.questionsWithNotes")}</p><p className="mt-2 text-3xl font-bold">{noteCount}</p></div>
              </div>

              {items.length === 0 ? (
                <section className="rounded-2xl border bg-white p-8">
                  <h2 className="text-xl font-semibold">{t("dashboard.firstStudyTitle")}</h2>
                  <p className="mt-2 text-slate-600">{t("dashboard.firstStudyDescription")}</p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <Link href="/join" className="inline-flex rounded-lg bg-indigo-600 px-5 py-3 font-medium text-white hover:bg-indigo-700">{t("nav.join")}</Link>
                    <Link href="/library" className="inline-flex rounded-lg border border-indigo-600 bg-white px-5 py-3 font-medium text-indigo-700 hover:bg-indigo-50">{t("dashboard.openLibrary")}</Link>
                  </div>
                </section>
              ) : (
                <>
                  <section>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-xl font-semibold">{t("dashboard.continue")}</h2>
                      <Link href="/library" className="text-sm font-medium text-indigo-700 hover:underline">{t("dashboard.viewAllNotes")}</Link>
                    </div>
                    {active.length === 0 ? <p className="rounded-xl border bg-white p-5 text-slate-600">{t("dashboard.noOngoing")}</p> :
                      <div className="grid gap-4 md:grid-cols-2">{active.slice(0, 4).map(item => (
                        <article key={item.session_id} className="rounded-xl border bg-white p-6 shadow-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-lg font-semibold">{item.study_title}</h3>
                            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">{item.status === "live" ? t("dashboard.live") : t("dashboard.waiting")}</span>
                          </div>
                          {item.passage && <p className="mt-1 text-indigo-700">{item.passage}</p>}
                          <p className="mt-3 text-sm text-slate-600">{item.session_name || t("dashboard.defaultSessionName")} · {item.note_count} {t("dashboard.questionsWithNotesLower")}</p>
                          <Link href={`/join/${encodeURIComponent(item.join_code)}`} className="mt-4 inline-block rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-700">{t("dashboard.openSession")}</Link>
                        </article>
                      ))}</div>}
                  </section>
                  <section className="rounded-xl border bg-white p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div><h2 className="text-xl font-semibold">{t("dashboard.previousStudies")}</h2><p className="mt-1 text-sm text-slate-600">{ended.length} {t("dashboard.endedSessions")}</p></div>
                      <Link href="/library" className="rounded-lg border border-indigo-600 px-4 py-2 font-medium text-indigo-700 hover:bg-indigo-50">{t("dashboard.openLibrary")}</Link>
                    </div>
                  </section>
                </>
              )}
            </>}
          </>
        )}
      </div>
    </main>
  );
}
