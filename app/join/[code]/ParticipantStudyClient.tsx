"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { TouchEvent } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../../../lib/supabase";
import { useLanguage } from "../../../components/LanguageProvider";
import { downloadStudyPdf, downloadStudyDocx, type ExportStudy } from "../../../lib/studyExport";
import { ParticipantPoll } from "../../../components/LivePoll";
import { PresentationPreview, type PresentationContent } from "../../../components/PresentationBlocks";

type TableConfig = { headers: [string, string]; rows: string[] };
type Supplement = {
  id: string;
  item_type: "reference" | "hint" | "explanation";
  content: string;
  sort_order: number;
};
type Question = {
  id: string;
  number: number;
  text: string;
  table_config?: TableConfig | null;
  supplements?: Supplement[];
};
type TableAnswers = Record<string, Record<string, string>>;
type PresentedBlock = {
  id: string;
  type: "question" | "slide" | "image" | "text" | "poll";
  position: number;
  question_id: string | null;
  content: PresentationContent;
};

type ParticipantSession = {
  session_id: string;
  session_name: string | null;
  status: "waiting" | "live" | "ended";
  current_question: number;
  study_title: string;
  passage: string | null;
  description: string | null;
  questions: Question[];
};

type CloudNote = { question_id: string; note_text: string; table_answers: Record<string, string> | null };

type ParticipantIdentity = {
  participantId: string;
  token: string;
  sessionId: string;
};

function getOrCreateParticipantToken(sessionId: string): string {
  const key = `bible-study-presence-token-${sessionId}`;
  const existing = localStorage.getItem(key);
  if (existing && /^[a-f0-9]{64}$/.test(existing)) return existing;

  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
  localStorage.setItem(key, token);
  return token;
}

/** Preserve a wide desktop slide composition on narrow mobile screens. */
function FittedImmersiveSlide({ content }: { content: PresentationContent }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useEffect(() => {
    const element = boxRef.current;
    if (!element) return;
    const measure = () => setWidth(element.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <div ref={boxRef} className="relative mx-auto w-full max-w-[960px] overflow-hidden rounded-xl" style={{ aspectRatio: "12 / 5" }}>
    <div className="absolute left-0 top-0 origin-top-left [&>div]:!h-[300px] [&>div]:!min-h-0" style={{ width: 720, height: 300, transform: `scale(${width / 720})` }}>
      <PresentationPreview content={content} type="slide" compact />
    </div>
  </div>;
}

function ParticipantStudyContent() {
  const { t, language } = useLanguage();
  const [exportFormatOpen, setExportFormatOpen] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState("");
  const params = useParams<{ code: string }>();
  const code = params.code.toUpperCase();
  const [session, setSession] = useState<ParticipantSession | null>(null);
  const [presentedBlocks, setPresentedBlocks] = useState<PresentedBlock[]>([]);
  const [welcomeSlide, setWelcomeSlide] = useState<PresentationContent | null>(null);
  const [revealedMCAnswers, setRevealedMCAnswers] = useState<Record<string, number[]>>({});
  const [closedImmersiveId, setClosedImmersiveId] = useState("");

  const [currentBlock, setCurrentBlock] = useState(0);
  const [contentError, setContentError] = useState("");
  const [participantName, setParticipantName] = useState("Guest");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [tableAnswers, setTableAnswers] = useState<TableAnswers>({});
  const tableAnswersRef = useRef<TableAnswers>({});
  const pendingTablesRef = useRef<TableAnswers>({});
  const [notesLoaded, setNotesLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [accountReady, setAccountReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [isOnline, setIsOnline] = useState(true);
  const [backupWarning, setBackupWarning] = useState(false);
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notesRef = useRef<Record<string, string>>({});
  const pendingRef = useRef<Record<string, string>>({});
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const identityRef = useRef("");
  const sessionRef = useRef<ParticipantSession | null>(null);
  const userRef = useRef<User | null>(null);
  const notesReadyRef = useRef(false);
  const saveInProgressRef = useRef(false);
  const attendanceConfirmedRef = useRef("");
  const [selectedPosition, setSelectedPosition] = useState<number | null>(null);
  const [followingLeader, setFollowingLeader] = useState(true);
  const [leaderMovedWhileBrowsing, setLeaderMovedWhileBrowsing] = useState(false);
  const lastSessionIdRef = useRef("");
  const [viewMode, setViewMode] = useState<"focused" | "continuous">("focused");
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [participantIdentity, setParticipantIdentity] = useState<ParticipantIdentity | null>(null);
  const [presenceError, setPresenceError] = useState("");
  const [readyQuestion, setReadyQuestion] = useState<number | null>(null);
  const [readyBusy, setReadyBusy] = useState(false);
  const draftKey = (sid: string, uid: string) => `bible-study-pending-${sid}-${uid}`;
  function backupDrafts(sid: string, uid: string) {
    try { localStorage.setItem(draftKey(sid, uid), JSON.stringify(pendingRef.current)); }
    catch { setBackupWarning(true); }
  }
  function recoverDrafts(sid: string, uid: string): Record<string,string> {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(draftKey(sid,uid)) || "{}");
      return value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).filter((e): e is [string,string] => typeof e[1] === "string"))
        : {};
    } catch { return {}; }
  }

  const tableDraftKey = (sid: string, uid: string) => `bible-study-pending-tables-${sid}-${uid}`;
  const guestTableKey = (sid: string) => `bible-study-table-answers-${sid}`;
  function setDisplayedTables(value: TableAnswers) { tableAnswersRef.current = value; setTableAnswers(value); }
  function readTables(key: string): TableAnswers {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(key) || "{}");
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
      return Object.fromEntries(Object.entries(raw).filter(([, v]) => v && typeof v === "object" && !Array.isArray(v)).map(([id, v]) => [id, Object.fromEntries(Object.entries(v as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === "string"))]));
    } catch { return {}; }
  }
  function backupTableDrafts(sid: string, uid: string) {
    try { localStorage.setItem(tableDraftKey(sid, uid), JSON.stringify(pendingTablesRef.current)); }
    catch { setBackupWarning(true); }
  }
  function setDisplayedNotes(value: Record<string, string>) {
    notesRef.current = value;
    setNotes(value);
  }

  // Keep edits in the retry queue until Supabase confirms they were stored.
  // This is intentional: a thrown network error must never discard pending edits.
  const flushNotes = useCallback(async (): Promise<boolean> => {
    if (saveInProgressRef.current) return false;
    const currentUser = userRef.current;
    const currentSession = sessionRef.current;
    if (!currentUser || !currentSession || !notesReadyRef.current) return false;
    // Never submit cloud notes before the database confirms this account's attendance.
    if (attendanceConfirmedRef.current !== `${currentSession.session_id}:${currentUser.id}`) return false;

    const noteSnapshot = { ...pendingRef.current };
    const tableSnapshot = { ...pendingTablesRef.current };
    const questionIds = [...new Set([...Object.keys(noteSnapshot), ...Object.keys(tableSnapshot)])];
    if (!questionIds.length) return true;

    // Don't attempt a cloud write while the browser reports being offline.
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOnline(false);
      setSaveStatus("");
      return false;
    }

    saveInProgressRef.current = true;
    setSaveStatus("saving");
    let succeeded = false;
    try {
      const rows = questionIds.map(question_id => ({
        user_id: currentUser.id,
        session_id: currentSession.session_id,
        question_id,
        note_text: notesRef.current[question_id] ?? "",
        table_answers: tableAnswersRef.current[question_id] ?? {},
        updated_at: new Date().toISOString(),
      }));
      const { error: saveError } = await supabase.from("participant_notes")
        .upsert(rows, { onConflict: "user_id,session_id,question_id" });
      if (saveError) throw saveError;
      succeeded = true;
      // Only remove values that have not been edited again during this request.
      // A newer change remains queued even if the older network request succeeded.
      if (userRef.current?.id === currentUser.id && sessionRef.current?.session_id === currentSession.session_id) {
        for (const [id, value] of Object.entries(noteSnapshot)) {
          if (pendingRef.current[id] === value) delete pendingRef.current[id];
        }
        for (const [id, value] of Object.entries(tableSnapshot)) {
          if (JSON.stringify(pendingTablesRef.current[id]) === JSON.stringify(value)) delete pendingTablesRef.current[id];
        }
        setSaveStatus("saved");
      }
    } catch {
      // Includes an actual network failure (which rejects, rather than returning an error).
      // The pending edits have never left the queue.
      setSaveStatus("failed");
    } finally {
      saveInProgressRef.current = false;
      // A sign-in/session switch may have occurred while the request was in flight.
      // Never write another account's pending edits into this account's local backup.
      if (userRef.current?.id === currentUser.id && sessionRef.current?.session_id === currentSession.session_id) {
      backupDrafts(currentSession.session_id, currentUser.id);
      backupTableDrafts(currentSession.session_id, currentUser.id);
      const remaining = Object.keys(pendingRef.current).length + Object.keys(pendingTablesRef.current).length;
      setHasPendingChanges(remaining > 0);
      if (remaining > 0) {
        if (retryTimer.current) clearTimeout(retryTimer.current);
        retryTimer.current = setTimeout(() => { void flushNotes(); }, succeeded ? 800 : 15000);
      }
      }
    }
    return succeeded;
  }, []);

  // Browser events indicate connectivity; a successful cloud write is the real
  // confirmation that changes have reached Supabase.
  useEffect(() => {
    const updateOnline = () => setIsOnline(navigator.onLine);
    updateOnline();
    const reconnect = () => {
      setIsOnline(true);
      void flushNotes();
    };
    const disconnect = () => setIsOnline(false);
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", disconnect);
    return () => {
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", disconnect);
    };
  }, [flushNotes]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (retryTimer.current) clearTimeout(retryTimer.current);
  }, []);

  // Authentication can change while the page is open.
  useEffect(() => {
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user ?? null);
      setAccountReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, authSession) => {
      if (!active) return;
      setUser(authSession?.user ?? null);
      setAccountReady(true);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadSession() {
      const { data, error: lookupError } = await supabase.rpc("get_participant_session", { p_join_code: code });
      if (!active) return;
      if (lookupError) {
        setError("Could not load session: " + lookupError.message);
        setLoading(false);
        return;
      }
      if (!data) {
        setError(t("live.notFound"));
        setSession(null);
        sessionRef.current = null;
        setLoading(false);
        return;
      }
      const { data: contentData, error: blocksError } = await supabase.rpc(
        "get_participant_session_content", { p_join_code: code }
      );
      if (!active) return;
      if (blocksError) {
        setContentError(blocksError.message);
      } else {
        setContentError("");
        setPresentedBlocks((contentData?.blocks ?? []) as PresentedBlock[]);
        setCurrentBlock(contentData?.current_block ?? 0);
      }
      // This RPC returns only public-facing presentation fields, never leader notes.
      const { data: welcomeData, error: welcomeError } = await supabase.rpc("get_session_intro_for_presentation", { p_join_code: code });
      if (!welcomeError && active) setWelcomeSlide(welcomeData as PresentationContent | null);
      const result = data as ParticipantSession;
      sessionRef.current = result;
      setSession(result);
      setParticipantName(localStorage.getItem(`bible-study-participant-${result.session_id}`) || "Guest");
      setError("");
      setLoading(false);
    }
    void loadSession();
    const interval = setInterval(() => void loadSession(), 3000);
    return () => { active = false; clearInterval(interval); };
  }, [code]);

  // Register one stable participant identity per browser and session.
  // The token stays on this device; only its hash is stored in Supabase.
  useEffect(() => {
    if (!session || session.status === "ended") return;
    const sessionId = session.session_id;
    let active = true;

    async function register() {
      try {
        const token = getOrCreateParticipantToken(sessionId);
        const name = (localStorage.getItem(`bible-study-participant-${sessionId}`) || "Guest")
          .trim().slice(0, 60) || "Guest";
        const { data, error: registerError } = await supabase.rpc(
          "register_session_participant",
          { p_join_code: code, p_display_name: name, p_token: token }
        );
        if (!active) return;
        if (registerError || typeof data !== "string") {
          setPresenceError(registerError?.message ?? t("live.registerFail"));
          return;
        }
        setParticipantIdentity({ participantId: data, token, sessionId });
        setPresenceError("");
      } catch {
        if (active) setPresenceError(t("live.identityFail"));
      }
    }

    void register();
    return () => { active = false; };
  }, [session?.session_id, session?.status === "ended", code]);

  // Attendance is required for cloud note writes. Check the existing attendance
  // record first (important when revisiting an ended session), otherwise register
  // it using the verified participant token. Retry without discarding local drafts.
  useEffect(() => {
    const sessionId = session?.session_id;
    const userId = user?.id;
    const key = sessionId && userId ? `${sessionId}:${userId}` : "";
    if (attendanceConfirmedRef.current !== key) attendanceConfirmedRef.current = "";
    if (!sessionId || !userId || session?.status === "waiting") return;
    let active = true;
    let timeout: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    async function confirmAttendance() {
      if (!active || !navigator.onLine) {
        if (active) timeout = setTimeout(() => { void confirmAttendance(); }, 10000);
        return;
      }
      const validIdentity = participantIdentity?.sessionId === sessionId ? participantIdentity : null;
      const { data, error: attendanceError } = await supabase.rpc("ensure_my_study_attendance", {
        p_session_id: sessionId,
        p_participant_id: validIdentity?.participantId ?? null,
        p_token: validIdentity?.token ?? null,
      });
      if (!active) return;
      if (!attendanceError && data === true) {
        attendanceConfirmedRef.current = key;
        // Retry any edits that were queued while attendance was being confirmed.
        void flushNotes();
        return;
      }
      attempts += 1;
      // A token may not be registered yet. Periodic retries also cover transient errors.
      timeout = setTimeout(() => { void confirmAttendance(); }, Math.min(30000, 3000 * attempts));
    }

    void confirmAttendance();
    return () => {
      active = false;
      if (timeout) clearTimeout(timeout);
    };
  }, [user?.id, session?.session_id, session?.status, participantIdentity?.participantId, participantIdentity?.token, flushNotes]);

  // Heartbeats let the leader see who is currently online.
  useEffect(() => {
    if (!participantIdentity || session?.status === "ended") return;
    let active = true;
    async function heartbeat() {
      if (document.visibilityState === "hidden") return;
      const { data, error: heartbeatError } = await supabase.rpc(
        "session_participant_heartbeat",
        {
          p_participant_id: participantIdentity!.participantId,
          p_token: participantIdentity!.token,
        }
      );
      if (!active) return;
      if (heartbeatError || data !== true) {
        setPresenceError(heartbeatError?.message ?? t("live.connectionFail"));
      } else {
        setPresenceError("");
      }
    }
    void heartbeat();
    const timer = window.setInterval(() => void heartbeat(), 10000);
    document.addEventListener("visibilitychange", heartbeat);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", heartbeat);
    };
  }, [participantIdentity, session?.status === "ended"]);

  // Display preference is local to this browser; no database change is required.
  useEffect(() => {
    try {
      if (localStorage.getItem("bible-study-question-view") === "continuous") {
        setViewMode("continuous");
      }
    } catch { /* Storage may be unavailable. */ }
  }, []);

  function changeViewMode(mode: "focused" | "continuous") {
    setViewMode(mode);
    try { localStorage.setItem("bible-study-question-view", mode); } catch {}
  }

  // The API must return only blocks the session has already presented.
  // In particular, the SQL function must retain the highest-ever revealed position
  // when the leader steps backwards (see accompanying SQL instructions).
  const introductionBlock: PresentedBlock | null = welcomeSlide && session && session.status !== "waiting" ? {
    id: "bible-study-intro-slide", type: "slide", position: 0, question_id: null,
    content: { ...welcomeSlide, immersive: welcomeSlide.immersive !== false,
      title: welcomeSlide.title || session.study_title,
      body: welcomeSlide.body || [welcomeSlide.showPassage === false ? "" : session.passage,
        welcomeSlide.showDescription === false ? "" : session.description].filter(Boolean).join("\n"),
    },
  } : null;
  const availableBlocks = [ ...(introductionBlock ? [introductionBlock] : []), ...presentedBlocks ].sort((a, b) => a.position - b.position);
  const leaderPosition = availableBlocks.some(block => block.position === currentBlock)
    ? currentBlock : null;
  const activePosition = followingLeader && leaderPosition !== null
    ? leaderPosition : (availableBlocks.some(block => block.position === selectedPosition)
      ? selectedPosition : leaderPosition ?? availableBlocks.at(-1)?.position ?? null);
  const activeIndex = availableBlocks.findIndex(block => block.position === activePosition);
  const firstFollowScrollRef = useRef("");
  useEffect(() => {
    if (!session || session.status !== "live" || !followingLeader || leaderPosition === null || !availableBlocks.length) return;
    if (firstFollowScrollRef.current === session.session_id) return;
    firstFollowScrollRef.current = session.session_id;
    const frame = requestAnimationFrame(() => document.getElementById(`block-${leaderPosition}`)?.scrollIntoView({ block: "start", behavior: "smooth" }));
    return () => cancelAnimationFrame(frame);
  }, [session?.session_id, session?.status, followingLeader, leaderPosition, availableBlocks.length]);

  const activeImmersive = availableBlocks.find(block => block.position === activePosition && block.type === "slide" && block.content?.immersive === true);
  const immersiveOpen = !!activeImmersive && closedImmersiveId !== activeImmersive.id;
  useEffect(() => { setClosedImmersiveId(""); }, [activePosition]);

  const visibleBlocks = viewMode === "focused"
    ? availableBlocks.filter(block => block.position === activePosition) : availableBlocks;
  const selectedMC = availableBlocks.find(block => block.position === activePosition && block.type === "question" && block.content?.choiceMode !== "text" && (block.content?.choiceOptions?.length ?? 0) > 0);
  useEffect(() => {
    if (!selectedMC?.question_id) return;
    let mounted = true;
    async function checkReveal() {
      const { data } = await supabase.rpc("get_session_mc_answer_key", { p_join_code: code, p_question_id: selectedMC!.question_id });
      if (mounted && Array.isArray(data)) setRevealedMCAnswers(old => ({ ...old, [selectedMC!.question_id!]: data.filter((x):x is number => typeof x === "number") }));
      if (mounted && data === null) setRevealedMCAnswers(old => { const changed={...old}; delete changed[selectedMC!.question_id!]; return changed; });
    }
    void checkReveal();
    const timer = setInterval(() => void checkReveal(), 3500);
    return () => { mounted=false; clearInterval(timer); };
  }, [code, selectedMC?.question_id]);
  const blockShortcuts = (() => {
    let question = 0;
    let other = 0;
    return availableBlocks.map(block => ({
      ...block,
      shortcut: block.position === 0 ? (language === "ro" ? "Intro" : "Intro") : block.type === "question"
        ? `Q${session?.questions.find(q => q.id === block.question_id)?.number ?? ++question}`
        : `B${++other}`,
    }));
  })();

  useEffect(() => {
    if (!session) return;
    if (lastSessionIdRef.current !== session.session_id) {
      lastSessionIdRef.current = session.session_id;
      setFollowingLeader(true);
      setLeaderMovedWhileBrowsing(false);
      setSelectedPosition(null);
    }
  }, [session?.session_id]);

  // Scroll only on deliberate navigation and when a following participant is
  // advanced by the leader; routine polling must not interrupt text entry.
  const previousLeaderRef = useRef<number | null>(null);
  useEffect(() => {
    const changed = previousLeaderRef.current !== currentBlock;
    previousLeaderRef.current = currentBlock;
    if (changed && currentBlock > 0 && !followingLeader && leaderPosition !== null) {
      setLeaderMovedWhileBrowsing(true);
    }
    if (changed && followingLeader && leaderPosition !== null && viewMode === "continuous") {
      // Do not move the page when someone is entering an answer.
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement && focused.matches("textarea, input, [contenteditable='true']"))) {
        requestAnimationFrame(() => document.getElementById(`block-${leaderPosition}`)
          ?.scrollIntoView({ behavior: "smooth", block: "start" }));
      }
    }
  }, [currentBlock, followingLeader, leaderPosition, viewMode]);

  function navigateBlock(position: number) {
    if (!availableBlocks.some(block => block.position === position)) return;
    setSelectedPosition(position);
    setFollowingLeader(false);
    if (viewMode === "continuous") {
      requestAnimationFrame(() => document.getElementById(`block-${position}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  function followLeader() {
    if (leaderPosition === null) return;
    setSelectedPosition(leaderPosition);
    setFollowingLeader(true);
    setLeaderMovedWhileBrowsing(false);
    if (viewMode === "continuous") {
      requestAnimationFrame(() => document.getElementById(`block-${leaderPosition}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  function handleTouchStart(event: TouchEvent<HTMLElement>) {
    if (viewMode !== "focused" || event.touches.length !== 1) return;
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, button, select, a, [contenteditable='true']")) return;
    touchStartRef.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  }

  function handleTouchEnd(event: TouchEvent<HTMLElement>) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || viewMode !== "focused" || event.changedTouches.length !== 1) return;
    const deltaX = event.changedTouches[0].clientX - start.x;
    const deltaY = event.changedTouches[0].clientY - start.y;
    if (Math.abs(deltaX) < 65 || Math.abs(deltaX) < Math.abs(deltaY) * 1.5) return;
    const next = availableBlocks[activeIndex + (deltaX < 0 ? 1 : -1)];
    if (next) navigateBlock(next.position);
  }

  // Readiness belongs to the current question, not the whole session.
  useEffect(() => {
    setReadyQuestion(null);
  }, [session?.session_id, session?.current_question]);

  async function toggleReady() {
    if (!session || session.status !== "live" || session.current_question < 1 ||
        !participantIdentity || readyBusy) return;

    const questionNumber = session.current_question;
    const nextReady = readyQuestion !== questionNumber;
    setReadyBusy(true);
    setPresenceError("");

    const { data, error: readyError } = await supabase.rpc(
      "set_session_participant_ready",
      {
        p_participant_id: participantIdentity.participantId,
        p_token: participantIdentity.token,
        p_question_number: questionNumber,
        p_is_ready: nextReady,
      }
    );
    if (readyError || data !== true) {
      setPresenceError(readyError?.message ?? t("live.readinessFail"));
    } else if (sessionRef.current?.current_question === questionNumber) {
      setReadyQuestion(nextReady ? questionNumber : null);
    }
    setReadyBusy(false);
  }

  // Load notes only when the session or signed-in identity changes.
  useEffect(() => {
    if (!accountReady || !session) return;
    const key = `${session.session_id}:${user?.id ?? "guest"}`;
    if (identityRef.current === key) return;
    identityRef.current = key;
    let active = true;
    notesReadyRef.current = false;
    setNotesLoaded(false);
    setSaveStatus("");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (retryTimer.current) clearTimeout(retryTimer.current);
    setHasPendingChanges(false);
    setBackupWarning(false);
    pendingRef.current = {};
    pendingTablesRef.current = {};
    userRef.current = user;
    setDisplayedTables({});
    setDisplayedNotes({});

    async function loadNotes() {
      if (!user) {
        const saved = localStorage.getItem(`bible-study-notes-${session!.session_id}`);
        let parsed: Record<string, string> = {};
        if (saved) {
          try {
            const value: unknown = JSON.parse(saved);
            if (value && typeof value === "object" && !Array.isArray(value)) {
              parsed = Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
            }
          } catch { /* Ignore invalid local data. */ }
        }
        if (!active) return;
        setDisplayedNotes(parsed);
        setDisplayedTables(readTables(guestTableKey(session!.session_id)));
        notesReadyRef.current = true;
        setNotesLoaded(true);
        return;
      }
      const { data, error: noteError } = await supabase
        .from("participant_notes")
        .select("question_id, note_text, table_answers")
        .eq("user_id", user.id)
        .eq("session_id", session!.session_id);
      if (!active) return;
      if (noteError) {
        // Never allow typing over an unverified cloud state. Old local drafts
        // remain on the device and will be recovered when loading succeeds.
        setSaveStatus("load-failed");
        return;
      }
      const loaded = Object.fromEntries(((data ?? []) as CloudNote[]).map((row) => [row.question_id, row.note_text]));
      const loadedTables = Object.fromEntries(((data ?? []) as CloudNote[]).map((row) => [row.question_id, row.table_answers ?? {}]));
      const tableDrafts = readTables(tableDraftKey(session!.session_id, user.id));
      pendingTablesRef.current = tableDrafts;
      setDisplayedTables({ ...loadedTables, ...tableDrafts });
      const drafts = recoverDrafts(session!.session_id, user.id);
      pendingRef.current = drafts;
      setDisplayedNotes({ ...loaded, ...drafts });
      notesReadyRef.current = true;
      setNotesLoaded(true);
      setHasPendingChanges(Boolean(Object.keys(drafts).length || Object.keys(tableDrafts).length));
      setSaveStatus((Object.keys(drafts).length || Object.keys(tableDrafts).length) ? "recovered" : "saved");
      if (Object.keys(drafts).length || Object.keys(tableDrafts).length) {
        saveTimer.current = setTimeout(() => void flushNotes(), 1000);
      }
    }
    void loadNotes();
    return () => { active = false; };
  }, [accountReady, session?.session_id, user?.id]);

  // Attempt to save outstanding account notes when leaving the page.
  useEffect(() => {
    const handleVisibility = () => {
      if ((document.visibilityState === "hidden" || document.visibilityState === "visible") &&
        (Object.keys(pendingRef.current).length || Object.keys(pendingTablesRef.current).length)) void flushNotes();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [flushNotes]);

  function updateNote(questionId: string, value: string) {
    const currentSession = sessionRef.current;
    if (!currentSession || !notesReadyRef.current) return;
    const updated = { ...notesRef.current, [questionId]: value };
    setDisplayedNotes(updated);
    if (!userRef.current) {
      try { localStorage.setItem(`bible-study-notes-${currentSession.session_id}`, JSON.stringify(updated)); }
      catch { setBackupWarning(true); }
      return;
    }
    pendingRef.current[questionId] = value;
    setHasPendingChanges(true);
    backupDrafts(currentSession.session_id, userRef.current.id);
    setSaveStatus("pending");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void flushNotes(), 800);
  }

  function updateTableAnswer(questionId: string, rowIndex: number | string, value: string) {
    const currentSession = sessionRef.current;
    if (!currentSession || !notesReadyRef.current) return;
    const updated = { ...tableAnswersRef.current, [questionId]: { ...(tableAnswersRef.current[questionId] ?? {}), [String(rowIndex)]: value } };
    setDisplayedTables(updated);
    if (!userRef.current) {
      try { localStorage.setItem(guestTableKey(currentSession.session_id), JSON.stringify(updated)); }
      catch { setBackupWarning(true); }
      return;
    }
    pendingTablesRef.current[questionId] = updated[questionId];
    setHasPendingChanges(true);
    backupTableDrafts(currentSession.session_id, userRef.current.id);
    setSaveStatus("pending");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void flushNotes(), 800);
  }

  async function downloadFormattedNotes(format: "pdf-mobile" | "pdf-a4" | "docx") {
    if (!session || exportBusy) return;
    setExportBusy(true); setExportError("");
    // Only questions in blocks returned as presented are eligible for export.
    const presentedQuestionIds = new Set(availableBlocks.filter(b => b.type === "question" && b.question_id).map(b => b.question_id));
    const study: ExportStudy = {
      title: session.study_title,
      passage: session.passage,
      sessionName: session.session_name,
      sessionId: session.session_id,
      notes: session.questions.filter(q => presentedQuestionIds.has(q.id)).map(q => ({
        question_number: q.number, question_text: q.text, note_text: notes[q.id] || "",
        table_config: q.table_config ?? null,
        table_answers: tableAnswers[q.id] ?? null,
        supplements: q.supplements ?? [],
      })),
    };
    try {
      if (format === "docx") await downloadStudyDocx(study, language);
      else await downloadStudyPdf(study, language, format === "pdf-mobile" ? "mobile" : "a4");
      setExportFormatOpen(false);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : (language === "ro" ? "Descărcarea a eșuat." : "Download failed."));
    } finally { setExportBusy(false); }
  }

  function exportNotes() {
    if (!session) return;
    const lines = [
      session.study_title,
      ...(session.passage?.trim() ? [session.passage.trim()] : []),
      session.session_name || "Bible Study Session",
      `${t("live.participant")}: ${participantName}`,
      "",
      ...session.questions.filter(q => availableBlocks.some(b => b.type === "question" && b.question_id === q.id)).flatMap((question) => [
        `${t("live.question")} ${question.number}: ${question.text}`,
        ...(question.supplements ?? []).map(item => `${item.item_type === "reference" ? t("live.reference") : item.item_type === "hint" ? t("live.hint") : t("live.explanation")}: ${item.content}`),
        ...(question.table_config ? [
          `${question.table_config.headers[0]} | ${question.table_config.headers[1]}`,
          ...question.table_config.rows.map((label, index) => `${label} | ${tableAnswers[question.id]?.[String(index)] ?? ""}`),
          "",
        ] : []),
        t("live.personalNotesExport"),
        notes[question.id]?.trim() || t("live.noNotes"),
        "",
      ]),
    ];
    const file = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `bible-study-notes-${session.session_id}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (loading) return <main className="p-8 text-center">{t("live.loadingJoining")}</main>;
  if (error && !session) return (
    <main className="min-h-screen bg-slate-50 p-8 text-center">
      <p className="text-red-600">{error}</p>
      <Link href="/join" className="mt-5 inline-block font-medium text-indigo-700">{t("live.returnJoin")}</Link>
    </main>
  );
  if (!session) return null;

  return (
    <main className="min-h-screen bg-slate-50 px-3 pb-44 pt-5 text-slate-900 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-3xl">
        <details key={`${session.session_id}:${session.status === "waiting"}`} ref={(element) => { if (element && !element.dataset.initialized) { element.open = session.status === "waiting"; element.dataset.initialized = "true"; } }} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <summary className="cursor-pointer font-semibold text-slate-900">{session.study_title}<span className="ml-2 text-xs font-normal text-slate-500">{session.session_name || ""} · {session.status}</span></summary>
          <div className="mt-3">
          <Link href="/" className="font-medium text-indigo-700 hover:underline">← {t("live.home")}</Link>
        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:mt-8 sm:p-6">
          <p className="text-sm text-slate-500">{t("live.welcome")}, {participantName}</p>
          <h1 className="mt-3 break-words text-2xl font-bold sm:text-3xl">{session.study_title}</h1>
          {session.passage && <p className="mt-2 font-medium text-indigo-700">{session.passage}</p>}
          {session.description && <p className="mt-3 text-slate-600">{session.description}</p>}
          <div className="mt-6 rounded-lg bg-indigo-50 p-4">
            <p className="font-medium">{session.session_name || "Bible Study Session"}</p>
            <p className="mt-2 text-sm">{t("live.status")}: <strong>{session.status === "waiting" ? t("live.waiting") : session.status === "ended" ? t("live.ended") : t("live.live")}</strong></p>
            <p className="mt-1 text-sm">{t("live.revealed")}: {session.questions.length}</p>
            <div role="progressbar" aria-label={t("live.revealed")} aria-valuenow={session.questions.length} aria-valuemin={0} aria-valuemax={Math.max(1, session.current_question, session.questions.length)} className="mt-3 h-2 overflow-hidden rounded-full bg-indigo-100">
              <div className="h-full rounded-full bg-indigo-600" style={{ width: `${100 * session.questions.length / Math.max(1, session.current_question, session.questions.length)}%` }} />
            </div>
            <p className="mt-2 text-xs text-slate-600">{t("live.newAppear")}</p>
          </div>
          <div className="mt-4 rounded-lg border border-slate-200 p-4 text-sm">
            {user ? (
              <p>{t("live.signedAs")} <strong>{user.email}</strong>. {t("live.savedAccount")}</p>
            ) : (
              <p>{t("live.guestMessage")} <Link href="/participant-login" className="font-medium text-indigo-700 underline">{t("live.signIn")}</Link> {t("live.cloudNotes")}</p>
            )}
            {user && <button type="button" onClick={async () => {
              if (saveInProgressRef.current) {
                window.alert(language === "ro" ? "Salvarea este în curs. Încearcă din nou după finalizare." : "Saving is in progress. Try again when it finishes.");
                return;
              }
              if (Object.keys(pendingRef.current).length || Object.keys(pendingTablesRef.current).length) {
                const saved = await flushNotes();
                if (!saved) {
                  window.alert(language === "ro" ? "Notițele nu au fost sincronizate. Reconectează-te și încearcă din nou înainte de deconectare." : "Notes have not synced. Reconnect and retry before signing out.");
                  return;
                }
              }
              await supabase.auth.signOut();
            }} className="mt-2 font-medium text-indigo-700 underline">{t("live.signOut")}</button>}
            <div role="status" aria-live="polite" className="mt-2 text-sm">
              {!isOnline ? (
                <p className="font-medium text-amber-800">{language === "ro" ? "● Offline — modificările rămân pe dispozitiv până la reconectare." : "● Offline — changes remain on this device until reconnection."}</p>
              ) : user && saveStatus === "saving" ? (
                <p className="text-indigo-700">{language === "ro" ? "● Se salvează…" : "● Saving…"}</p>
              ) : user && (saveStatus === "failed" || saveStatus === "load-failed") ? (
                <p className="font-medium text-red-700">{language === "ro" ? "● Sincronizarea a eșuat. Modificările locale sunt păstrate; încearcă din nou." : "● Sync failed. Local edits are preserved; please retry."}</p>
              ) : user && hasPendingChanges ? (
                <p className="text-amber-800">{language === "ro" ? "● Modificări salvate local, în așteptarea sincronizării" : "● Saved locally, waiting to sync"}</p>
              ) : user && notesLoaded ? (
                <p className="text-emerald-700">{language === "ro" ? "✓ Sincronizat cu contul" : "✓ Synced to your account"}</p>
              ) : !user && notesLoaded ? (
                <p className="text-slate-600">{language === "ro" ? "✓ Salvat pe acest dispozitiv" : "✓ Saved on this device"}</p>
              ) : null}
              {backupWarning && <p role="alert" className="mt-2 font-medium text-red-700">{language === "ro" ? "Browserul nu a permis salvarea locală. Nu închide pagina; verifică spațiul și setările browserului." : "Browser storage failed. Keep this page open; check storage space and browser settings."}</p>}
            </div>
            {user && <button type="button" onClick={() => {
              if (saveStatus === "load-failed") window.location.reload();
              else void flushNotes();
            }} className="mt-3 min-h-11 rounded-lg border border-indigo-600 px-4 py-2 font-medium text-indigo-700">{t("live.retry")}</button>}
          </div>
        </div>
        {session.status === "waiting" && welcomeSlide && <section className="mt-5 rounded-xl border border-indigo-200 bg-white p-2 shadow-sm" aria-label={language === "ro" ? "Slide de bun venit" : "Welcome slide"}>
          <PresentationPreview type="slide" compact content={{ ...welcomeSlide, title: session.study_title,
            body: [welcomeSlide.showPassage === false ? "" : session.passage, welcomeSlide.showDescription === false ? "" : session.description].filter(Boolean).join("\n") }} />
        </section>}
        {presenceError && session.status !== "ended" && (
          <p role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {t("live.presence")}: {presenceError}
          </p>
        )}
        {session.status === "ended" && <p className="mt-5 rounded-lg border border-slate-200 bg-white p-4 text-slate-700">{t("live.endedInfo")}</p>}
        </div></details>
        {availableBlocks.length > 0 && (
          <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <h2 className="text-sm font-semibold text-slate-700">{t("live.questionDisplay")}</h2>
            <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label={t("live.questionDisplay")}>
              <button type="button" onClick={() => changeViewMode("focused")}
                aria-pressed={viewMode === "focused"}
                className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-medium ${viewMode === "focused" ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700"}`}>
                {t("live.oneAtATime")}
              </button>
              <button type="button" onClick={() => changeViewMode("continuous")}
                aria-pressed={viewMode === "continuous"}
                className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-medium ${viewMode === "continuous" ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700"}`}>
                {t("live.continuous")}
              </button>
            </div>
          </section>
        )}
        {contentError && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-amber-800">{contentError}</p>}
        {availableBlocks.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="text-xl font-semibold">{session.status === "ended" ? t("live.noQuestions") : t("live.waitingFirst")}</h2>
            <p className="mt-3 text-slate-600">{session.status === "ended" ? t("live.endedNoQuestions") : t("live.leaderWill")}</p>
          </div>
        ) : (
          <div className="mt-6 space-y-5" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
            {visibleBlocks.map((block) => {
              const question = block.type === "question"
                ? session.questions.find(q => q.id === block.question_id) : undefined;
              const shortcut = blockShortcuts.find(item => item.id === block.id)?.shortcut;
              const choiceMode = block.content?.choiceMode ?? "text";
              const choiceOptions = Array.isArray(block.content?.choiceOptions) ? block.content.choiceOptions : [];
              return <article id={`block-${block.position}`} key={block.id}
                onFocusCapture={(event) => {
                  if (followingLeader && event.target instanceof HTMLElement &&
                    event.target.matches("textarea, input, [contenteditable='true']")) {
                    setSelectedPosition(block.position);
                    setFollowingLeader(false);
                  }
                }}
                className="scroll-mt-36 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-indigo-700">{shortcut} · {block.type}</p>
                {block.type === "poll" ? <ParticipantPoll joinCode={code} blockId={block.id} question={block.content?.title ?? ""} options={block.content?.pollOptions ?? []} identity={participantIdentity} isLive={session.status === "live"} /> : block.type !== "question" ? (
                  <PresentationPreview content={block.content ?? {}} type={block.type} compact />
                ) : question ? (<>
                <p className="text-sm font-semibold text-indigo-700">{t("live.question")} {question.number}</p>
                <h2 className="mt-2 whitespace-pre-wrap break-words text-lg font-semibold leading-relaxed sm:text-xl">{question.text}</h2>
                {(choiceMode === "single" || choiceMode === "multiple") && choiceOptions.length > 0 && <section className="mt-5 space-y-3" aria-label={language === "ro" ? "Variante de răspuns" : "Answer choices"}>
                  <h3 className="font-semibold text-slate-800">{language === "ro" ? "Alege răspunsul" : "Choose your answer"}</h3>
                  {choiceOptions.map((option, i) => {
                    let chosen: number[] = [];
                    try { const raw = JSON.parse(tableAnswers[question.id]?.__mc_choice ?? "[]"); if (Array.isArray(raw)) chosen = raw.filter((n): n is number => Number.isInteger(n)); } catch {}
                    const checked = chosen.includes(i);
                    return <label key={i} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm">
                      <input type={choiceMode === "single" ? "radio" : "checkbox"} name={`mc-${question.id}`} checked={checked} disabled={!notesLoaded}
                        onChange={event => updateTableAnswer(question.id, "__mc_choice", JSON.stringify(choiceMode === "single" ? [i] : event.target.checked ? [...chosen, i] : chosen.filter(n => n !== i)))} />
                      <span className="flex-1"><strong>{String.fromCharCode(65+i)}.</strong> {option}</span>
                      {revealedMCAnswers[question.id]?.includes(i) && <span className="text-xs font-semibold text-emerald-700">✓ {language === "ro" ? "Corect" : "Correct"}</span>}
                    </label>;
                  })}
                  <p className="text-xs text-slate-500">{language === "ro" ? "Răspunsurile sunt salvate împreună cu notițele; nu există punctaje sau clasament." : "Your choices are saved with your notes; there are no scores or rankings."}</p>
                </section>}
                {(question.supplements ?? []).length > 0 && (
                  <section className="mt-5 space-y-3" aria-label={`${t("live.additional")} — ${t("live.question")} ${question.number}`}>
                    <h3 className="font-semibold text-slate-800">{t("live.additional")}</h3>
                    {[...(question.supplements ?? [])]
                      .sort((a, b) => a.sort_order - b.sort_order)
                      .map((item) => (
                        <div key={item.id} className="rounded-xl border border-indigo-100 bg-indigo-50 p-4">
                          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
                            {item.item_type === "reference" ? t("live.reference") : item.item_type === "hint" ? t("live.hint") : t("live.explanation")}
                          </p>
                          <p className="whitespace-pre-wrap break-words text-slate-800">{item.content}</p>
                        </div>
                      ))}
                  </section>
                )}
                {question.table_config && (
                  <div className="mt-5 overflow-x-auto">
                    <h3 className="mb-3 font-semibold">{t("live.table")}</h3>
                    <table className="w-full border-collapse text-left text-sm sm:text-base">
                      <thead><tr>
                        <th className="w-2/5 border border-slate-300 bg-slate-100 p-3">{question.table_config.headers[0]}</th>
                        <th className="border border-slate-300 bg-slate-100 p-3">{question.table_config.headers[1]}</th>
                      </tr></thead>
                      <tbody>{question.table_config.rows.map((rowLabel, index) => (
                        <tr key={index}>
                          <th scope="row" className="border border-slate-300 p-3 font-medium">{rowLabel}</th>
                          <td className="border border-slate-300 p-2">
                            <input type="text" aria-label={`${question.table_config!.headers[1]} for ${rowLabel}`}
                              value={tableAnswers[question.id]?.[String(index)] ?? ""}
                              onChange={(e) => updateTableAnswer(question.id, index, e.target.value)}
                              disabled={!notesLoaded} placeholder={t("live.answerOptional")}
                              className="min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base disabled:opacity-50" />
                          </td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                )}
                <div className="mt-5">
                  <label htmlFor={`note-${question.id}`} className="block text-sm font-medium text-slate-700">{t("live.personalNotes")}</label>
                  <textarea id={`note-${question.id}`} value={notes[question.id] ?? ""} onChange={(event) => updateNote(question.id, event.target.value)} placeholder={t("live.notesPlaceholder")} rows={6} disabled={!notesLoaded} className="mt-2 w-full min-h-44 resize-y rounded-xl border border-slate-300 bg-white p-4 text-base leading-relaxed text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:opacity-50" />
                  <p className="mt-2 text-xs text-slate-500">{user ? t("live.syncBackup") : t("live.savedDevice")}</p>
                </div>
                </>) : <p className="text-sm text-amber-800">This question is not currently returned by the session API. Update get_participant_session to retain previously presented questions.</p>}
              </article>;
            })}
          </div>
        )}
        {availableBlocks.length > 0 && (
          <div className="mt-5 space-y-4">
            {viewMode === "focused" && availableBlocks.length > 1 && (
              <nav aria-label={t("live.questionNavigation")} className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => { const previous = availableBlocks[activeIndex - 1]; if (previous) navigateBlock(previous.position); }} disabled={activeIndex <= 0}
                  className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 py-3 font-medium text-slate-800 disabled:cursor-not-allowed disabled:opacity-40">
                  ← {t("live.previous")}
                </button>
                <button type="button" onClick={() => { const next = availableBlocks[activeIndex + 1]; if (next) navigateBlock(next.position); }} disabled={activeIndex >= availableBlocks.length - 1}
                  className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 py-3 font-medium text-slate-800 disabled:cursor-not-allowed disabled:opacity-40">
                  {t("live.next")} →
                </button>
              </nav>
            )}
        {session.status === "live" && session.current_question > 0 && availableBlocks.find(block => block.position === currentBlock)?.type === "question" && (
          <section className="mt-5 rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm sm:p-6">
            <h2 className="text-lg font-semibold">{t("live.readyTitle")}</h2>
            <p className="mt-2 text-sm text-slate-600">
              {t("live.readyGeneral")}
            </p>
            <button
              type="button"
              onClick={() => void toggleReady()}
              disabled={!participantIdentity || readyBusy}
              className={`mt-4 min-h-12 w-full rounded-xl px-5 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${
                readyQuestion === session.current_question
                  ? "bg-emerald-700 hover:bg-emerald-800"
                  : "bg-indigo-600 hover:bg-indigo-700"
              }`}
            >
              {readyBusy
                ? t("live.updating")
                : !participantIdentity
                  ? t("live.connecting")
                  : readyQuestion === session.current_question
                    ? t("live.readyUndo")
                    : t("live.readyButton")}
            </button>
            <p className="mt-2 text-center text-xs text-slate-500">
              {t("live.leaderDecides")}
            </p>
          </section>
        )}
            <div className="space-y-2">
              <button type="button" onClick={() => setExportFormatOpen(v => !v)} aria-expanded={exportFormatOpen} className="w-full min-h-12 rounded-lg bg-indigo-600 px-5 py-3 font-medium text-white hover:bg-indigo-700">{language === "ro" ? "Descarcă notițele" : "Download notes"}</button>
              {exportFormatOpen && <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3">
                <p className="mb-2 text-sm font-medium">{language === "ro" ? "Alege formatul" : "Choose a format"}</p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" disabled={exportBusy} onClick={() => void downloadFormattedNotes("pdf-mobile")} className="rounded border bg-white px-3 py-3 text-sm disabled:opacity-40">PDF · {language === "ro" ? "telefon" : "phone"}</button>
                  <button type="button" disabled={exportBusy} onClick={() => void downloadFormattedNotes("pdf-a4")} className="rounded border bg-white px-3 py-3 text-sm disabled:opacity-40">PDF · A4</button>
                  <button type="button" disabled={exportBusy} onClick={() => void downloadFormattedNotes("docx")} className="rounded border bg-white px-3 py-3 text-sm disabled:opacity-40">Word (.docx)</button>
                  <button type="button" disabled={exportBusy} onClick={exportNotes} className="rounded border bg-white px-3 py-3 text-sm disabled:opacity-40">Text (.txt)</button>
                </div>
                {exportBusy && <p className="mt-2 text-sm">{language === "ro" ? "Se pregătește fișierul…" : "Preparing file…"}</p>}
                {exportError && <p role="alert" className="mt-2 text-sm text-red-700">{exportError}</p>}
              </div>}
            </div>
          </div>
        )}
        {error && <p role="alert" className="mt-6 text-sm text-red-600">{error}</p>}
      </div>
      {immersiveOpen && activeImmersive && <section role="dialog" aria-modal="true" aria-label={language === "ro" ? "Slide pe tot ecranul" : "Immersive slide"}
        className="fixed inset-0 z-[70] flex flex-col bg-slate-950 text-white" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <header className="flex shrink-0 items-center justify-between gap-3 bg-slate-900 px-4 py-2">
          <span className="text-sm font-semibold">{session.study_title}</span>
          <button type="button" className="rounded border border-white/50 px-3 py-2 text-sm" onClick={() => setClosedImmersiveId(activeImmersive.id)}>
            {language === "ro" ? "Închide ecranul complet" : "Exit expanded view"} ✕
          </button>
        </header>
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-2 sm:p-4">
          <FittedImmersiveSlide content={activeImmersive.content ?? {}} />
        </div>
        <nav className="grid shrink-0 grid-cols-3 gap-2 bg-slate-900 p-3" aria-label={language === "ro" ? "Navigare în studiu" : "Study navigation"}>
          <button type="button" disabled={activeIndex <= 0} onClick={() => { const prev = availableBlocks[activeIndex - 1]; if (prev) { setClosedImmersiveId(""); navigateBlock(prev.position); } }} className="min-h-11 rounded border border-white/40 px-2 disabled:opacity-40">← {language === "ro" ? "Înapoi" : "Previous"}</button>
          <button type="button" onClick={() => { setClosedImmersiveId(activeImmersive.id); followLeader(); }} className="min-h-11 rounded border border-white/40 px-2 text-sm">{language === "ro" ? "Urmează leaderul" : "Follow Leader"}</button>
          <button type="button" disabled={activeIndex < 0 || activeIndex >= availableBlocks.length - 1} onClick={() => { const next = availableBlocks[activeIndex + 1]; if (next) { setClosedImmersiveId(""); navigateBlock(next.position); } }} className="min-h-11 rounded border border-white/40 px-2 disabled:opacity-40">{language === "ro" ? "Înainte" : "Next"} →</button>
        </nav>
      </section>}
      {session.status === "live" && availableBlocks.length > 0 && (
        <nav aria-label="Study block navigation" className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-3 pt-2 shadow-lg backdrop-blur-sm" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
          <div className="mx-auto max-w-3xl">
            <div className="flex gap-2 overflow-x-auto pb-2" aria-label="Previously presented blocks">
              {blockShortcuts.map(block => (
                <button key={block.id} type="button" onClick={() => navigateBlock(block.position)}
                  title={`${block.type === "question" ? "Question" : "Content block"} · ${block.content?.title || block.shortcut}`}
                  aria-current={activePosition === block.position ? "step" : undefined}
                  className={`min-h-11 min-w-12 shrink-0 rounded-lg border px-3 font-semibold ${activePosition === block.position ? "border-indigo-700 bg-indigo-600 text-white" : block.type === "question" ? "border-indigo-300 bg-indigo-50 text-indigo-800" : "border-slate-300 bg-slate-100 text-slate-700"}`}>
                  {block.shortcut}
                </button>
              ))}
            </div>
            {leaderMovedWhileBrowsing && !followingLeader && <p role="status" className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-center text-sm font-medium text-amber-900">
              {language === "ro" ? "Leaderul a avansat la un alt element. Poți continua să scrii sau poți reveni la prezentare." : "The leader has moved on. You can keep writing or return to the presentation."}
            </p>}
            <button type="button" onClick={followLeader} disabled={leaderPosition === null}
              className={`min-h-11 w-full rounded-lg px-4 py-2 font-semibold disabled:opacity-50 ${followingLeader ? "border border-emerald-300 bg-emerald-50 text-emerald-800" : "bg-indigo-600 text-white"}`}>
              {followingLeader ? (language === "ro" ? "✓ Urmărești leaderul" : "✓ Following Leader") : (language === "ro" ? "↪ Urmează leaderul" : "↪ Follow Leader")}
            </button>
          </div>
        </nav>
      )}
    </main>
  );
}

function LoadingFallback() {
  const { t } = useLanguage();
  return <main className="min-h-screen bg-slate-50 p-8 text-center">{t("live.loadingStudy")}</main>;
}

export default function ParticipantStudyPage() {
  return <Suspense fallback={<LoadingFallback />}><ParticipantStudyContent /></Suspense>;
}
