"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import { useLanguage } from "../../../components/LanguageProvider";
import LeaderGroupPanel from "../../../components/LeaderGroupPanel";
import AccountDeleteButton from "../../../components/AccountDeleteButton";
import LeaderQuestionsInbox from "../../../components/LeaderQuestionsInbox";
import LeaderQuizPanel from "../../../components/LeaderQuizPanel";
import LeaderSessionFeedbackInbox from "../../../components/LeaderSessionFeedbackInbox";
import LeaderPlanningPanel from "../../../components/LeaderPlanningPanel";

type Study = {
  id: string;
  title: string;
  passage: string | null;
  description: string | null;
  created_at: string;
  is_locked: boolean;
  deleted_at: string | null;
};

type StudyQuestion = {
  id: string;
  study_id: string;
  question_number: number;
  question_text: string;
};

type PreparedSession = {
  id: string;
  study_id: string;
  session_name: string;
  planned_date: string | null;
  planned_time: string | null;
  created_at: string;
};

type StudySession = {
  id: string;
  study_id: string;
  session_name: string | null;
  join_code: string;
  status: "waiting" | "live" | "ended";
  current_question: number;
  created_at: string;
  is_locked: boolean;
};

export default function StudyDashboard() {
  const { t, language } = useLanguage();
  const router = useRouter();
  const [studies, setStudies] = useState<Study[]>([]);
  const [questions, setQuestions] = useState<StudyQuestion[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [preparedSessions, setPreparedSessions] = useState<PreparedSession[]>([]);
  const [preparationDates, setPreparationDates] = useState<Record<string, string>>({});
  const [preparationTimes, setPreparationTimes] = useState<Record<string, string>>({});
  const [editingPreparation, setEditingPreparation] = useState<string | null>(null);
  const [preparationBusy, setPreparationBusy] = useState<string | null>(null);
  const [attendance, setAttendance] = useState<Record<string, { joined: number; online: number } | null>>({});
  const [lockingSession, setLockingSession] = useState<string | null>(null);
  const [lockingStudy, setLockingStudy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [expandedStudy, setExpandedStudy] = useState<string | null>(null);
  const [openStudies, setOpenStudies] = useState<string[]>([]);
  const [expandedSessions, setExpandedSessions] = useState<string[]>([]);
  const [expandedSessionForm, setExpandedSessionForm] = useState<string | null>(null);
  const [sessionNames, setSessionNames] = useState<Record<string, string>>({});
  const [creatingSession, setCreatingSession] = useState<string | null>(null);
  const [deletingSession, setDeletingSession] = useState<string | null>(null);
  const [pendingDeleteSession, setPendingDeleteSession] = useState<StudySession | null>(null);
  const cancelDeleteRef = useRef<HTMLButtonElement>(null);
  const [studyAction, setStudyAction] = useState<string | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);
  const [studySearch, setStudySearch] = useState("");
  const [studySort, setStudySort] = useState<"recent" | "oldest" | "title">("recent");
  const [attendanceExporting, setAttendanceExporting] = useState<string | null>(null);
  const [myHandle, setMyHandle] = useState("");
  const [handleDraft, setHandleDraft] = useState("");
  const [recipientHandles, setRecipientHandles] = useState<Record<string,string>>({});
  const [sharingStudy, setSharingStudy] = useState<string | null>(null);
  const [handleBusy, setHandleBusy] = useState(false);
  const [sessionMessage, setSessionMessage] = useState("");
  const [createdSession, setCreatedSession] = useState<{
    id: string;
    studyId: string;
    name: string;
    code: string;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    const [studyResult, questionResult, sessionResult, preparedResult] = await Promise.all([
      supabase
        .from("studies")
        .select("id, title, passage, description, created_at, is_locked, deleted_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("study_questions")
        .select("id, study_id, question_number, question_text")
        .order("question_number", { ascending: true }),
      supabase
        .from("study_sessions")
        .select("id, study_id, session_name, join_code, status, current_question, created_at, is_locked")
        .order("created_at", { ascending: false }),
      supabase
        .from("prepared_study_sessions")
        .select("id, study_id, session_name, planned_date, planned_time, created_at")
        .order("created_at", { ascending: false }),
    ]);

    const message =
      studyResult.error?.message ||
      questionResult.error?.message ||
      sessionResult.error?.message ||
      preparedResult.error?.message;

    if (message) {
      setError(message);
    } else {
      setStudies(studyResult.data ?? []);
      setQuestions(questionResult.data ?? []);
      const loadedSessions = (sessionResult.data ?? []) as StudySession[];
      setSessions(loadedSessions);
      setPreparedSessions((preparedResult.data ?? []) as PreparedSession[]);
      // The leader-only RPC supplies stable registered participant identities,
      // not page views or transient online-presence events.
      void Promise.all(loadedSessions.map(async (item) => {
        const { data, error: presenceError } = await supabase.rpc("get_session_participant_status", { p_session_id: item.id });
        return [item.id, presenceError ? null : {
          joined: Array.isArray(data) ? data.length : 0,
          online: Array.isArray(data) ? data.filter((v: {is_online?:boolean}) => v.is_online).length : 0,
        }] as const;
      })).then(results => setAttendance(Object.fromEntries(results)));

      setError("");
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function initialLoad() {
      await loadDashboard();
      if (active) setLoading(false);
    }
    void initialLoad();
    return () => {
      active = false;
    };
  }, [loadDashboard]);

  useEffect(() => {
    let live = true;
    void supabase.rpc("get_my_leader_handle").then(({ data, error }) => {
      if (!live || error) return;
      const handle = typeof data === "string" ? data : "";
      setMyHandle(handle); setHandleDraft(handle);
    });
    return () => { live = false; };
  }, []);

  async function saveHandle() {
    if (!handleDraft.trim() || handleBusy) return;
    setHandleBusy(true); setSessionMessage("");
    const { data, error: saveError } = await supabase.rpc("set_leader_handle", { p_handle: handleDraft.trim() });
    if (saveError) setSessionMessage(saveError.message);
    else { setMyHandle(String(data)); setHandleDraft(String(data)); setSessionMessage(language === "ro" ? "Numele de profil a fost salvat." : "Profile name saved."); }
    setHandleBusy(false);
  }

  async function shareStudy(study: Study) {
    const recipient = (recipientHandles[study.id] || "").trim();
    if (!recipient || sharingStudy) return;
    if (!window.confirm(language === "ro" ? `Trimiți o copie a studiului «${study.title}» către @${recipient}?` : `Share a copy of “${study.title}” with @${recipient}?`)) return;
    setSharingStudy(study.id); setSessionMessage("");
    const { error: shareError } = await supabase.rpc("share_study_template", { p_study_id: study.id, p_recipient_handle: recipient });
    setSessionMessage(shareError ? shareError.message : (language === "ro" ? `Copia studiului a fost trimisă către @${recipient}.` : `Study copy shared with @${recipient}.`));
    setSharingStudy(null);
  }

  async function refreshDashboard() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await loadDashboard();
    } finally {
      setRefreshing(false);
    }
  }

  function questionsForStudy(studyId: string) {
    return questions.filter((question) => question.study_id === studyId);
  }

  function sessionsForStudy(studyId: string) {
    return sessions.filter((session) => session.study_id === studyId);
  }

  async function exportAttendance(session: StudySession, studyTitle: string) {
    if (attendanceExporting) return;
    setAttendanceExporting(session.id);
    setSessionMessage("");
    try {
      const { data, error: exportError } = await supabase.rpc("get_session_participant_status", { p_session_id: session.id });
      if (exportError) throw exportError;
      if (!Array.isArray(data)) throw new Error("Unexpected attendance response");
      // Do not export participant IDs or authentication tokens; only leader-visible names and attendance status.
      const escapeCsv = (value: string) => `"${value.replace(/"/g, '""')}"`;
      const rows = [
        ["Study", "Session", "Session date", "Participant name", "Online at export", "Last seen"],
        ...data.map((person: { display_name?: string; is_online?: boolean; last_seen_at?: string }) => [
          studyTitle, session.session_name ?? "", new Date(session.created_at).toLocaleDateString("en-GB"),
          person.display_name ?? "", person.is_online ? "Yes" : "No",
          person.last_seen_at ? new Date(person.last_seen_at).toLocaleString("en-GB") : "",
        ]),
      ];
      // Prefix spreadsheet formula characters to avoid CSV formula injection.
      const safe = (value: string) => escapeCsv(/^[\s]*[=+@\-]/.test(value) ? `'${value}` : value);
      const csv = "\uFEFF" + rows.map(row => row.map(safe).join(",")).join("\r\n");
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `attendance-${session.id}.csv`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      URL.revokeObjectURL(url);
    } catch (caught) {
      setSessionMessage(caught instanceof Error ? caught.message : "Unable to export attendance");
    } finally { setAttendanceExporting(null); }
  }

  async function createSession(studyId: string, mode: "waiting" | "live" = "live", prepared?: PreparedSession) {
    if (creatingSession) return;

    if (questionsForStudy(studyId).length === 0) {
      setSessionMessage(t("hostDashboard.needQuestion"));
      return;
    }

    const name = prepared?.session_name || `${t("hostDashboard.defaultSession")} — ${new Date().toLocaleDateString(language === "ro" ? "ro-RO" : "en-GB")}`;
    setCreatingSession(studyId);
    setSessionMessage("");
    setCreatedSession(null);

    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) {
        setSessionMessage(t("hostDashboard.signInFirst"));
        return;
      }

      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      for (let attempt = 0; attempt < 5; attempt++) {
        const randomValues = new Uint32Array(6);
        crypto.getRandomValues(randomValues);
        const code = Array.from(randomValues)
          .map((value) => alphabet[value % alphabet.length])
          .join("");

        const { data: newSession, error: insertError } = await supabase
          .from("study_sessions")
          .insert({
            study_id: studyId,
            session_name: name,
            join_code: code,
            status: "waiting",
            current_question: 0,
          })
          .select("id, study_id, session_name, join_code, status, current_question, created_at, is_locked")
          .single();

        if (!insertError && newSession) {
          setSessions((previous) => [newSession as StudySession, ...previous]);
          setCreatedSession({ id: newSession.id, studyId, name, code });
          setSessionMessage(t("hostDashboard.createSuccess"));
          if (prepared) {
            // The live session has been created successfully. Remove its preparation
            // record only now; failure to remove it must not block opening the live session.
            const { error: removeError } = await supabase.from("prepared_study_sessions")
              .delete().eq("id", prepared.id);
            if (removeError) {
              setSessionMessage((language === "ro" ? "Sesiunea a fost creată, dar pregătirea nu a putut fi eliminată: "
                : "Session created, but the prepared entry could not be removed: ") + removeError.message);
            } else {
              setPreparedSessions(old => old.filter(item => item.id !== prepared.id));
            }
          }
          if (mode === "live") router.push(`/host/session/${newSession.id}?start=1`);
          return;
        }

        if (insertError?.code !== "23505") {
          setSessionMessage(
            t("hostDashboard.createFailure") + " " + (insertError?.message ?? t("hostDashboard.unknownError"))
          );
          return;
        }
      }

      setSessionMessage(t("hostDashboard.uniqueCode"));
    } catch {
      setSessionMessage(t("hostDashboard.createUnexpected"));
    } finally {
      setCreatingSession(null);
    }
  }

  // Preparing is planning only: no study_sessions row or join code exists until Start.
  async function savePreparation(studyId: string, existing?: PreparedSession) {
    if (preparationBusy || creatingSession) return;
    if (questionsForStudy(studyId).length === 0) {
      setSessionMessage(t("hostDashboard.needQuestion"));
      return;
    }
    const name = sessionNames[studyId]?.trim() ||
      `${t("hostDashboard.defaultSession")} — ${preparationDates[studyId] || new Date().toLocaleDateString(language === "ro" ? "ro-RO" : "en-GB")}`;
    const day = preparationDates[studyId] || "";
    const time = preparationTimes[studyId] || "";
    if (time && !day) {
      setSessionMessage(language === "ro" ? "Selectează o dată înainte să alegi ora." : "Choose a date before a time.");
      return;
    }
    if (day && !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      setSessionMessage(language === "ro" ? "Data este invalidă." : "Invalid planned date.");
      return;
    }
    setPreparationBusy(studyId);
    setSessionMessage("");
    try {
      const payload = { study_id: studyId, session_name: name, planned_date: day || null, planned_time: time || null };
      if (existing) {
        const { data, error: saveError } = await supabase.from("prepared_study_sessions")
          .update({ session_name: name, planned_date: day || null, planned_time: time || null })
          .eq("id", existing.id).select("id, study_id, session_name, planned_date, planned_time, created_at").single();
        if (saveError || !data) throw new Error(saveError?.message || "Could not save preparation");
        setPreparedSessions(old => old.map(item => item.id === existing.id ? data as PreparedSession : item));
      } else {
        const { data, error: saveError } = await supabase.from("prepared_study_sessions")
          .insert(payload).select("id, study_id, session_name, planned_date, planned_time, created_at").single();
        if (saveError || !data) throw new Error(saveError?.message || "Could not prepare session");
        setPreparedSessions(old => [data as PreparedSession, ...old]);
      }
      setExpandedSessionForm(null);
      setEditingPreparation(null);
      setSessionMessage(language === "ro" ? "Sesiunea a fost pregătită. O poți începe din lista de sesiuni." : "Session prepared. Start it from the session list.");
    } catch (caught) {
      setSessionMessage(caught instanceof Error ? caught.message : "Unable to save prepared session");
    } finally { setPreparationBusy(null); }
  }

  function editPreparation(item: PreparedSession) {
    setSessionNames(old => ({ ...old, [item.study_id]: item.session_name }));
    setPreparationDates(old => ({ ...old, [item.study_id]: item.planned_date || "" }));
    setPreparationTimes(old => ({ ...old, [item.study_id]: item.planned_time ? item.planned_time.slice(0,5) : "" }));
    setEditingPreparation(item.id);
    setExpandedSessionForm(item.study_id);
  }

  async function removePreparation(item: PreparedSession) {
    if (preparationBusy || creatingSession) return;
    setPreparationBusy(item.study_id);
    const { error: removeError } = await supabase.from("prepared_study_sessions").delete().eq("id", item.id);
    if (removeError) setSessionMessage(removeError.message);
    else setPreparedSessions(old => old.filter(v => v.id !== item.id));
    setPreparationBusy(null);
  }

  async function duplicateStudy(study: Study) {
    if (studyAction) return;
    setStudyAction(study.id);
    setSessionMessage("");
    let newId: string | null = null;
    try {
      const { data: copy, error: copyError } = await supabase
        .from("studies")
        .insert({
          title: `${study.title} (${t("hostDashboard.copySuffix")})`,
          passage: study.passage,
          description: study.description,
        })
        .select("id")
        .single();
      if (copyError || !copy) throw new Error(copyError?.message || t("hostDashboard.copyFailure"));
      newId = copy.id;
      const sourceQuestions = questionsForStudy(study.id);
      if (sourceQuestions.length) {
        const { error: questionError } = await supabase.from("study_questions").insert(
          sourceQuestions.map((q) => ({
            study_id: copy.id,
            question_number: q.question_number,
            question_text: q.question_text,
          }))
        );
        if (questionError) throw new Error(questionError.message);
      }
      await loadDashboard();
      setSessionMessage(`${t("hostDashboard.duplicated")} "${study.title}".`);
    } catch (e) {
      if (newId) await supabase.rpc("move_study_to_trash", { p_study_id: newId });
      setSessionMessage(`${t("hostDashboard.duplicateFailure")} ${e instanceof Error ? e.message : t("hostDashboard.unknownError")}`);
    } finally {
      setStudyAction(null);
    }
  }

  async function toggleStudyLock(study: Study) {
    if (lockingStudy || studyAction) return;
    setLockingStudy(study.id);
    setSessionMessage("");
    const { data, error: lockError } = await supabase.from("studies")
      .update({ is_locked: !study.is_locked })
      .eq("id", study.id).eq("is_locked", study.is_locked)
      .select("id,is_locked").single();
    if (lockError || !data) {
      setSessionMessage(lockError?.message ?? (language === "ro" ? "Nu s-a putut modifica blocarea studiului." : "Could not change the study lock."));
    } else {
      setStudies(old => old.map(item => item.id === study.id ? { ...item, is_locked: data.is_locked } : item));
    }
    setLockingStudy(null);
  }

  async function deleteStudy(study: Study) {
    if (studyAction) return;
    if (study.is_locked) {
      setSessionMessage(language === "ro" ? "Deblochează studiul înainte de ștergere." : "Unlock the study first.");
      return;
    }
    if (sessionsForStudy(study.id).length > 0) {
      setSessionMessage(t("hostDashboard.hasSessions"));
      return;
    }
    if (!window.confirm(language === "ro"
      ? `Muți studiul «${study.title}» în Coș? Îl vei putea recupera ulterior.`
      : `Move “${study.title}” to Trash? You can restore it later.`)) return;
    setStudyAction(study.id);
    const { error: rpcError } = await supabase.rpc("move_study_to_trash", { p_study_id: study.id });
    setSessionMessage(rpcError ? rpcError.message : (language === "ro" ? "Studiul a fost mutat în Coș." : "Study moved to Trash."));
    if (!rpcError) await loadDashboard();
    setStudyAction(null);
  }

  async function restoreStudy(study: Study) {
    if (studyAction) return;
    setStudyAction(study.id);
    const { error: rpcError } = await supabase.rpc("restore_trashed_study", { p_study_id: study.id });
    setSessionMessage(rpcError ? rpcError.message : (language === "ro" ? "Studiul a fost recuperat." : "Study restored."));
    if (!rpcError) await loadDashboard();
    setStudyAction(null);
  }

  async function toggleSessionLock(savedSession: StudySession) {
    if (lockingSession || deletingSession) return;
    setLockingSession(savedSession.id);
    const next = !savedSession.is_locked;
    const { data, error: lockError } = await supabase.from("study_sessions")
      .update({ is_locked: next }).eq("id", savedSession.id).eq("is_locked", !next)
      .select("id, is_locked").single();
    if (lockError || !data) {
      setSessionMessage(lockError?.message ?? (language === "ro" ? "Nu s-a putut schimba blocarea." : "Could not change session lock."));
    } else {
      setSessions(old => old.map(s => s.id === savedSession.id ? { ...s, is_locked: data.is_locked } : s));
      setSessionMessage("");
    }
    setLockingSession(null);
  }

  useEffect(() => {
    if (!pendingDeleteSession) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelDeleteRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deletingSession) {
        event.preventDefault();
        setPendingDeleteSession(null);
      }
      if (event.key === "Tab") {
        // Keep keyboard focus inside the confirmation while it is visible.
        const dialog = document.getElementById("session-delete-confirmation");
        if (!dialog) return;
        const controls = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
        if (!controls.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); previousFocus?.focus(); };
  }, [pendingDeleteSession, deletingSession]);

  function requestDeleteSession(savedSession: StudySession) {
    if (savedSession.is_locked) {
      setSessionMessage(language === "ro" ? "Deblochează sesiunea înainte de ștergere." : "Unlock the session before deleting it.");
      return;
    }
    if (deletingSession || creatingSession) return;
    setPendingDeleteSession(savedSession);
  }

  async function deleteSession(savedSession: StudySession) {
    if (savedSession.is_locked) {
      setSessionMessage(language === "ro" ? "Deblochează sesiunea înainte de ștergere." : "Unlock the session before deleting it.");
      return;
    }
    if (deletingSession || creatingSession) return;

    const sessionName = savedSession.session_name || t("hostDashboard.defaultSession");
    setDeletingSession(savedSession.id);
    setSessionMessage("");

    try {
      const { data, error: deleteError } = await supabase
        .from("study_sessions")
        .delete()
        .eq("id", savedSession.id)
        .eq("is_locked", false)
        .select("id");

      if (deleteError) {
        setSessionMessage(t("hostDashboard.deleteSessionFailure") + " " + deleteError.message);
        return;
      }
      if (!data || data.length === 0) {
        setSessionMessage(t("hostDashboard.sessionNotDeleted"));
        return;
      }

      setSessions((previous) => previous.filter((item) => item.id !== savedSession.id));
      setCreatedSession((previous) =>
        previous?.id === savedSession.id ? null : previous
      );
      setSessionMessage(`${t("hostDashboard.deletedSession")} ${sessionName}`);
    } catch {
      setSessionMessage(t("hostDashboard.deleteUnexpected"));
    } finally {
      setDeletingSession(null);
      setPendingDeleteSession(null);
    }
  }

  const matchingStudies = studies.filter(study => !study.deleted_at &&
    [study.title, study.passage, study.description].some(value => (value ?? "").toLocaleLowerCase().includes(studySearch.trim().toLocaleLowerCase()))
  ).sort((a,b) => studySort === "title" ? a.title.localeCompare(b.title)
    : studySort === "oldest" ? a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at));

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      {pendingDeleteSession && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deletingSession) setPendingDeleteSession(null);
          }}>
          <section id="session-delete-confirmation" role="alertdialog" aria-modal="true"
            aria-labelledby="delete-session-heading" aria-describedby="delete-session-description"
            className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-5 shadow-2xl sm:p-6">
            <h2 id="delete-session-heading" className="text-xl font-bold text-slate-900">
              {language === "ro" ? "Ștergi această sesiune?" : "Delete this session?"}
            </h2>
            <p className="mt-3 break-words font-semibold text-slate-800">
              {pendingDeleteSession.session_name || t("hostDashboard.defaultSession")}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {language === "ro" ? "Cod de acces" : "Join code"}: <strong>{pendingDeleteSession.join_code}</strong>
            </p>
            <p id="delete-session-description" className="mt-4 text-sm leading-relaxed text-red-800">
              {t("hostDashboard.confirmSessionSuffix")}
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button ref={cancelDeleteRef} type="button" disabled={!!deletingSession}
                onClick={() => setPendingDeleteSession(null)}
                className="min-h-11 rounded-lg border border-slate-300 px-5 py-2 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                {language === "ro" ? "Anulează" : "Cancel"}
              </button>
              <button type="button" disabled={!!deletingSession || pendingDeleteSession.is_locked}
                onClick={() => { if (pendingDeleteSession) void deleteSession(pendingDeleteSession); }}
                className="min-h-11 rounded-lg bg-red-700 px-5 py-2 font-semibold text-white hover:bg-red-800 disabled:opacity-50">
                {deletingSession ? t("hostDashboard.deleting") : (language === "ro" ? "Șterge sesiunea" : "Delete session")}
              </button>
            </div>
          </section>
        </div>
      )}
      <section className="mx-auto mt-5 max-w-5xl rounded-xl border border-indigo-200 bg-white p-4 shadow-sm sm:px-6">
        <h2 className="font-semibold">{language === "ro" ? "Profil de leader · distribuirea studiilor" : "Leader profile · study sharing"}</h2>
        <p className="mt-1 text-sm text-slate-600">{language === "ro" ? "Alege un nume unic. Alți leaderi îți pot trimite copii ale studiilor, fără sesiuni sau notițele participanților." : "Choose a unique name. Other leaders can share study copies with you, without sessions or participant notes."}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input aria-label={language === "ro" ? "Nume de profil" : "Profile name"} maxLength={30} value={handleDraft} onChange={e => setHandleDraft(e.target.value)} placeholder="ex. tim_bible" className="min-w-0 flex-1 rounded-lg border px-3 py-2 sm:max-w-xs" />
          <button type="button" disabled={handleBusy || !handleDraft.trim()} onClick={() => void saveHandle()} className="rounded-lg border border-indigo-600 px-4 py-2 font-medium text-indigo-700 disabled:opacity-40">{language === "ro" ? "Salvează numele" : "Save name"}</button>
        </div>
        {myHandle && <p className="mt-2 text-sm text-indigo-800">@{myHandle}</p>}
      </section>


      <div className="mx-auto max-w-5xl px-6">
        <LeaderGroupPanel />
        <LeaderQuestionsInbox />
        <LeaderSessionFeedbackInbox />
        <LeaderQuizPanel />
        <LeaderPlanningPanel />
        <details className="mt-4 rounded-xl border border-red-100 bg-white p-4"><summary className="cursor-pointer text-sm font-medium text-red-700">{language === "ro" ? "Cont · ștergere" : "Account · deletion"}</summary><p className="my-2 text-sm text-slate-600">{language === "ro" ? "Contul poate fi șters dacă nu este un cont administrator protejat. Studiile vor fi păstrate pentru administrator." : "Non-admin accounts can be deleted. Study templates remain for the administrator."}</p><AccountDeleteButton /></details>
      </div>
      <div id="leader-studies" className="mx-auto max-w-5xl px-6 py-10">
        <div className="mb-5 flex justify-end">
          <Link href="/host" className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">{t("hostDashboard.createStudy")}</Link>
        </div>
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">{t("hostDashboard.myStudies")}</h1>
            <p className="mt-2 text-slate-600">
              {t("hostDashboard.subtitle")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={refreshDashboard}
              disabled={loading || refreshing}
              className="rounded-lg border border-indigo-600 px-4 py-2 font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
            >
              {refreshing ? t("hostDashboard.refreshing") : t("hostDashboard.refreshSessions")}
            </button>
          </div>
        </div>

        {loading && <p>{t("hostDashboard.loading")}</p>}
        {error && (
          <p role="alert" className="mb-6 text-red-600">
            {t("hostDashboard.loadError")} {error}
          </p>
        )}

        {!loading && !error && studies.filter(study => !study.deleted_at).length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <p className="mb-4 text-slate-600">{t("hostDashboard.empty")}</p>
            <Link href="/host" className="font-medium text-indigo-700 hover:underline">
              {t("hostDashboard.first")}
            </Link>
          </div>
        )}

        {!loading && !error && (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <label className="min-w-0 flex-1 text-sm font-medium">{language === "ro" ? "Caută studii" : "Search studies"}
                <input type="search" value={studySearch} onChange={event => setStudySearch(event.target.value)} placeholder={language === "ro" ? "Titlu, pasaj, descriere…" : "Title, passage, description…"} className="mt-1 w-full rounded-lg border p-2" />
              </label>
              <label className="text-sm font-medium">{language === "ro" ? "Ordonează" : "Sort"}
                <select value={studySort} onChange={event => setStudySort(event.target.value as typeof studySort)} className="mt-1 block rounded-lg border p-2">
                  <option value="recent">{language === "ro" ? "Recente" : "Newest"}</option><option value="oldest">{language === "ro" ? "Vechi" : "Oldest"}</option><option value="title">A–Z</option>
                </select>
              </label>
            </div>
            {matchingStudies.length === 0 && studies.some(study => !study.deleted_at) && <p className="rounded-lg border bg-white p-4 text-slate-600">{language === "ro" ? "Niciun studiu nu corespunde căutării." : "No studies match your search."}</p>}
            {matchingStudies.map((study) => {
              const studyQuestions = questionsForStudy(study.id);
              const studySessions = sessionsForStudy(study.id);
              const studyPreparations = preparedSessions.filter(item => item.study_id === study.id);
              const expanded = expandedStudy === study.id;

              return (
                <article
                  key={study.id}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                >
                  <button type="button" className="flex w-full items-center justify-between gap-3 text-left" aria-expanded={openStudies.includes(study.id)} aria-controls={`study-controls-${study.id}`}
                    onClick={() => setOpenStudies(current => current.includes(study.id) ? current.filter(id => id !== study.id) : [...current, study.id])}>
                    <span className="min-w-0"><span className="block break-words text-xl font-semibold">{study.is_locked ? "🔒 " : ""}{study.title}</span>
                      {study.passage && <span className="mt-1 block text-indigo-700">{study.passage}</span>}
                      <span className="mt-2 block text-sm text-slate-500">{studyQuestions.length} {t("hostDashboard.discussionQuestions")} · {studySessions.length + studyPreparations.length} {t("hostDashboard.savedSessions").toLowerCase()}</span></span>
                    <span aria-hidden="true" className="shrink-0 text-slate-600">{openStudies.includes(study.id) ? "▴" : "▾"}</span>
                  </button>
                  <div id={`study-controls-${study.id}`} hidden={!openStudies.includes(study.id)}>
                  {study.description && (
                    <p className="mt-3 text-slate-600">{study.description}</p>
                  )}
                  <p className="mt-4 text-sm text-slate-500">
                    {studyQuestions.length} {t("hostDashboard.discussionQuestions")}
                  </p>
                  <button
                    type="button"
                    onClick={() => setExpandedStudy(expanded ? null : study.id)}
                    className="mt-4 rounded-lg border border-indigo-600 px-4 py-2 font-medium text-indigo-700 hover:bg-indigo-50"
                  >
                    {expanded ? t("hostDashboard.hideQuestions") : t("hostDashboard.viewQuestions")}
                  </button>

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => void toggleStudyLock(study)} disabled={lockingStudy !== null || studyAction !== null}
                      aria-pressed={study.is_locked}
                      className="rounded-lg border border-amber-400 px-4 py-2 font-medium text-amber-900 hover:bg-amber-50 disabled:opacity-50">
                      {study.is_locked ? (language === "ro" ? "🔒 Deblochează studiul" : "🔒 Unlock study") : (language === "ro" ? "🔓 Blochează studiul" : "🔓 Lock study")}
                    </button>
                    <Link href={`/host/study/${study.id}/edit`} className="rounded-lg border border-slate-300 px-4 py-2 font-medium hover:bg-slate-50">
                      {t("hostDashboard.editStudy")}
                    </Link>
                    <button type="button" onClick={() => void duplicateStudy(study)} disabled={studyAction !== null}
                      className="rounded-lg border border-slate-300 px-4 py-2 font-medium hover:bg-slate-50 disabled:opacity-50">
                      {studyAction === study.id ? t("hostDashboard.working") : t("hostDashboard.duplicate")}
                    </button>
                    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 p-2">
                      <input aria-label={language === "ro" ? "Numele destinatarului" : "Recipient profile name"} value={recipientHandles[study.id] || ""} onChange={e => setRecipientHandles(old => ({...old,[study.id]:e.target.value}))} placeholder="@leader" className="w-32 rounded border px-2 py-2 text-sm" />
                      <button type="button" disabled={sharingStudy !== null || !recipientHandles[study.id]?.trim()} onClick={() => void shareStudy(study)} className="rounded-lg border border-indigo-600 px-3 py-2 text-sm font-medium text-indigo-700 disabled:opacity-40">{sharingStudy === study.id ? "…" : language === "ro" ? "Trimite o copie" : "Share copy"}</button>
                    </div>
                    <button type="button" onClick={() => void deleteStudy(study)} disabled={studyAction !== null || study.is_locked}
                      className="rounded-lg border border-red-300 px-4 py-2 font-medium text-red-700 hover:bg-red-50 disabled:opacity-50">
                      {t("hostDashboard.deleteStudy")}
                    </button>
                  </div>

                  {expanded && (
                    <div className="mt-5 space-y-3 border-t border-slate-200 pt-5">
                      {studyQuestions.map((question) => (
                        <div key={question.id} className="rounded-lg bg-slate-50 p-4">
                          <p className="font-semibold">{t("hostDashboard.question")} {question.question_number}</p>
                          <p className="mt-2 text-slate-700">{question.question_text}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div data-quick-launch="v2" className="mt-4 flex flex-wrap gap-2">
                    <button type="button" disabled={creatingSession !== null || preparationBusy !== null}
                      onClick={() => void createSession(study.id, "live")}
                      className="min-h-11 rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-40">
                      {creatingSession === study.id ? t("hostDashboard.creating") : language === "ro" ? "▶ Pornire rapidă" : "▶ Quick Start"}
                    </button>
                    <button type="button" disabled={creatingSession !== null || preparationBusy !== null}
                      onClick={() => {
                        if (expandedSessionForm === study.id) { setExpandedSessionForm(null); setEditingPreparation(null); }
                        else { setEditingPreparation(null); setSessionNames(old => ({ ...old, [study.id]: "" }));
                          setPreparationDates(old => ({ ...old, [study.id]: "" }));
                          setPreparationTimes(old => ({ ...old, [study.id]: "" }));
                          setExpandedSessionForm(study.id); }
                      }}
                      aria-expanded={expandedSessionForm === study.id}
                      className="min-h-11 rounded-lg border border-emerald-700 px-4 py-2 font-semibold text-emerald-800 disabled:opacity-40">
                      {language === "ro" ? "Pregătește sesiunea" : "Prepare Session"}
                    </button>
                  </div>
                  {expandedSessionForm === study.id && (
                    <section id={`session-form-${study.id}`} className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <h3 className="font-semibold">{editingPreparation ? (language === "ro" ? "Modifică sesiunea pregătită" : "Edit prepared session")
                        : (language === "ro" ? "Pregătește o sesiune" : "Prepare a session")}</h3>
                      <p className="text-sm text-slate-600">{language === "ro" ? "Alege numele și data. Codul de acces va fi generat când începi sesiunea. Data nu pornește automat studiul."
                        : "Choose a name and planned date. A join code is generated when you start. The date does not start the study automatically."}</p>
                      <label className="block text-sm font-medium">{language === "ro" ? "Numele sesiunii (opțional)" : "Session name (optional)"}
                        <input type="text" maxLength={120} value={sessionNames[study.id] ?? ""}
                          onChange={event => setSessionNames(old => ({ ...old, [study.id]: event.target.value }))}
                          placeholder={t("hostDashboard.nameExample")}
                          className="mt-1 w-full rounded-lg border bg-white px-3 py-3" />
                      </label>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block text-sm font-medium">{language === "ro" ? "Data planificată (opțional)" : "Planned date (optional)"}
                          <input type="date" value={preparationDates[study.id] ?? ""}
                            onChange={event => setPreparationDates(old => ({ ...old, [study.id]: event.target.value }))}
                            className="mt-1 w-full rounded-lg border bg-white px-3 py-3" />
                        </label>
                        <label className="block text-sm font-medium">{language === "ro" ? "Ora planificată (opțional)" : "Planned time (optional)"}
                          <input type="time" value={preparationTimes[study.id] ?? ""}
                            onChange={event => setPreparationTimes(old => ({ ...old, [study.id]: event.target.value }))}
                            className="mt-1 w-full rounded-lg border bg-white px-3 py-3" />
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={preparationBusy !== null || creatingSession !== null}
                          onClick={() => void savePreparation(study.id, studyPreparations.find(item => item.id === editingPreparation))}
                          className="min-h-11 rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-40">
                          {preparationBusy === study.id ? "…" : language === "ro" ? "Salvează pregătirea" : "Save Prepared Session"}
                        </button>
                        <button type="button" className="rounded-lg border border-slate-300 px-4 py-2"
                          onClick={() => { setExpandedSessionForm(null); setEditingPreparation(null); }}>
                          {language === "ro" ? "Anulează" : "Cancel"}
                        </button>
                      </div>
                    </section>
                  )}

                  <section className="mt-6">
                    <button type="button"
                      aria-expanded={expandedSessions.includes(study.id)}
                      aria-controls={`saved-sessions-${study.id}`}
                      onClick={() => setExpandedSessions(old => old.includes(study.id) ? old.filter(id => id !== study.id) : [...old, study.id])}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-left font-semibold hover:bg-slate-100">
                      <span>{t("hostDashboard.savedSessions")} ({studySessions.length + studyPreparations.length})</span>
                      <span aria-hidden="true">{expandedSessions.includes(study.id) ? "▴" : "▾"}</span>
                    </button>
                    <div id={`saved-sessions-${study.id}`} hidden={!expandedSessions.includes(study.id)}>
                    {studyPreparations.length > 0 && (
                      <div className="mt-3 space-y-3">
                        {studyPreparations.map(item => (
                          <div key={item.id} className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-semibold">{item.session_name}</p>
                              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">{language === "ro" ? "Pregătită" : "Prepared"}</span>
                            </div>
                            {item.planned_date && <p className="mt-2 text-sm text-slate-700">
                              {language === "ro" ? "Planificată" : "Planned"}: {item.planned_date}{item.planned_time ? ` · ${item.planned_time.slice(0,5)}` : ""}
                            </p>}
                            <p className="mt-1 text-xs text-slate-500">{language === "ro" ? "Codul de acces va fi generat la pornire." : "The join code will be generated when you start."}</p>
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button type="button" disabled={creatingSession !== null || preparationBusy !== null}
                                onClick={() => void createSession(study.id, "live", item)}
                                className="min-h-10 rounded-lg bg-emerald-700 px-3 py-2 font-semibold text-white disabled:opacity-40">
                                {language === "ro" ? "▶ Începe sesiunea" : "▶ Start Session"}
                              </button>
                              <button type="button" disabled={creatingSession !== null || preparationBusy !== null}
                                onClick={() => editPreparation(item)}
                                className="min-h-10 rounded-lg border border-emerald-600 px-3 py-2 font-medium text-emerald-900 disabled:opacity-40">
                                {language === "ro" ? "Modifică detaliile" : "Edit details"}
                              </button>
                              <button type="button" disabled={creatingSession !== null || preparationBusy !== null}
                                onClick={() => void removePreparation(item)}
                                className="min-h-10 rounded-lg border border-red-300 px-3 py-2 font-medium text-red-700 disabled:opacity-40">
                                {language === "ro" ? "Șterge pregătirea" : "Remove preparation"}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {studySessions.length === 0 ? (
                      studyPreparations.length > 0 ? null : <p className="mt-3 text-sm text-slate-500">
                        {t("hostDashboard.noSessions")}
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {studySessions.map((savedSession) => (
                          <div
                            key={savedSession.id}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h4 className="font-semibold">
                                {savedSession.session_name || t("hostDashboard.defaultSession")}
                              </h4>
                              <span
                                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                                  savedSession.status === "live"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : savedSession.status === "waiting"
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-slate-200 text-slate-700"
                                }`}
                              >
                                {savedSession.status === "live"
                                  ? t("hostDashboard.live")
                                  : savedSession.status === "waiting"
                                    ? t("hostDashboard.waiting")
                                    : t("hostDashboard.ended")}
                              </span>
                            </div>
                            <p className="mt-2 text-sm text-slate-600">
                              {t("hostDashboard.joinCode")} <strong className="tracking-wider">{savedSession.join_code}</strong>
                            </p>
                            <p className="mt-1 text-sm text-slate-600">
                              {savedSession.current_question} {t("hostDashboard.of")} {studyQuestions.length} {t("hostDashboard.questionsRevealed")}
                            </p>
                            <p className="mt-1 text-sm text-slate-700">
                              {language === "ro" ? "Participanți înscriși" : "Participants joined"}: <strong>{attendance[savedSession.id]?.joined ?? "—"}</strong>
                              {savedSession.status === "live" && <> · {language === "ro" ? "Online" : "Online"}: <strong>{attendance[savedSession.id]?.online ?? "—"}</strong></>}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                              {t("hostDashboard.created")} {new Date(savedSession.created_at).toLocaleString(language === "ro" ? "ro-RO" : "en-US")}
                            </p>
                            <div className="mt-3 flex flex-wrap items-center gap-4">
                              <Link
                                href={`/host/session/${savedSession.id}`}
                                className="font-medium text-indigo-700 hover:underline"
                              >
                                {savedSession.status === "ended"
                                  ? t("hostDashboard.viewSession")
                                  : t("hostDashboard.openControls")}
                              </Link>
                              <button
                                type="button"
                                onClick={() => void navigator.clipboard.writeText(savedSession.join_code)}
                                className="text-sm font-medium text-slate-600 hover:underline"
                              >
                                {t("hostDashboard.copyCode")}
                              </button>
                              <button type="button" onClick={() => void exportAttendance(savedSession, study.title)}
                                disabled={attendanceExporting !== null}
                                className="text-sm font-semibold text-indigo-700 hover:underline disabled:opacity-40">
                                {attendanceExporting === savedSession.id ? (language === "ro" ? "Se exportă…" : "Exporting…") : (language === "ro" ? "Descarcă prezența CSV" : "Download attendance CSV")}
                              </button>
                              <button type="button" onClick={() => void toggleSessionLock(savedSession)}
                                disabled={lockingSession !== null || deletingSession !== null}
                                aria-pressed={savedSession.is_locked}
                                className="text-sm font-semibold text-indigo-700 hover:underline disabled:opacity-40">
                                {savedSession.is_locked ? (language === "ro" ? "🔒 Deblochează" : "🔒 Unlock") : (language === "ro" ? "🔓 Blochează" : "🔓 Lock")}
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeleteSession(savedSession)}
                                disabled={deletingSession !== null || creatingSession !== null || savedSession.is_locked}
                                className="text-sm font-medium text-red-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {deletingSession === savedSession.id
                                  ? t("hostDashboard.deleting")
                                  : t("hostDashboard.deleteSession")}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    </div>
                  </section>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!loading && !error && (
          <section className="mt-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <button type="button" className="flex w-full items-center justify-between gap-3 text-left font-semibold"
              aria-expanded={trashOpen} onClick={() => setTrashOpen(open => !open)}>
              <span>{language === "ro" ? "Coș · Studii șterse" : "Trash · Deleted studies"} ({studies.filter(study => Boolean(study.deleted_at)).length})</span>
              <span aria-hidden="true">{trashOpen ? "▴" : "▾"}</span>
            </button>
            {trashOpen && (
              <div className="mt-4 space-y-3">
                {studies.filter(study => Boolean(study.deleted_at)).length === 0 ? (
                  <p className="text-sm text-slate-500">{language === "ro" ? "Coșul este gol." : "Trash is empty."}</p>
                ) : studies.filter(study => Boolean(study.deleted_at)).map(study => (
                  <div key={study.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{study.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{language === "ro" ? "Mutat în Coș" : "Moved to Trash"}: {study.deleted_at ? new Date(study.deleted_at).toLocaleString("en-GB") : ""}</p>
                    </div>
                    <button type="button" onClick={() => void restoreStudy(study)} disabled={studyAction !== null}
                      className="rounded-lg border border-indigo-600 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-40">
                      {studyAction === study.id ? "…" : (language === "ro" ? "Recuperează studiul" : "Restore study")}
                    </button>
                  </div>
                ))}
                <p className="text-xs text-slate-500">{language === "ro"
                  ? "Studiile din Coș sunt păstrate până la o ștergere definitivă efectuată separat. Sesiunile existente nu sunt șterse."
                  : "Trashed studies remain recoverable until separately purged. Existing sessions are not deleted."}</p>
              </div>
            )}
          </section>
        )}

        {sessionMessage && (
          <p role="status" className="mt-6 font-medium text-indigo-700">
            {sessionMessage}
          </p>
        )}
      </div>
    </main>
  );
}
