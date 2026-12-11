"use client";

import LeaderMCResults from "../../../../components/LeaderMCResults";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { supabase } from "../../../../lib/supabase";
import { useLanguage } from "../../../../components/LanguageProvider";
import { LeaderPoll } from "../../../../components/LivePoll";
import { PresentationPreview, type PresentationContent } from "../../../../components/PresentationBlocks";

type Session = {
  id: string;
  study_id: string;
  session_name: string | null;
  join_code: string;
  status: "waiting" | "live" | "ended";
  current_question: number;
  current_block: number;
};

type Study = { title: string; passage: string | null; leader_notes: string | null; intro_slide: PresentationContent | null };
type Question = { id: string; question_number: number; question_text: string; leader_notes: string | null };
type SupplementItem = {
  id: string;
  question_id: string;
  item_type: "reference" | "hint" | "explanation";
  content: string;
  sort_order: number;
  is_revealed: boolean;
};

type ContentBlock = {
  id: string;
  block_type: "question" | "slide" | "text" | "image" | "poll";
  sort_order: number;
  question_id: string | null;
  content: PresentationContent | null;
};

type ParticipantStatus = {
  participant_id: string;
  display_name: string;
  is_online: boolean;
  is_ready: boolean;
  last_seen_at: string;
};

export default function SessionControlClient() {
  const params = useParams<{ id: string }>();
  const sessionId = params.id;
  const { t, language } = useLanguage();

  const [session, setSession] = useState<Session | null>(null);
  const [study, setStudy] = useState<Study | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [blocks, setBlocks] = useState<ContentBlock[]>([]);
  const [skippedPositions, setSkippedPositions] = useState<number[]>([]);
  const [notesOpen, setNotesOpen] = useState(false);
  const [presenterMode, setPresenterMode] = useState(false);
  const [copyCodeStatus, setCopyCodeStatus] = useState<"idle" | "copied" | "error">("idle");
  const quickStartHandled = useRef(false);
  const [participants, setParticipants] = useState<ParticipantStatus[]>([]);
  const [supplements, setSupplements] = useState<SupplementItem[]>([]);
  const [supplementError, setSupplementError] = useState("");
  const [expandedSupplementQuestion, setExpandedSupplementQuestion] = useState<string | null>(null);
  const [busyItem, setBusyItem] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [participantError, setParticipantError] = useState("");
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const loadSkipped = useCallback(async () => {
    const { data, error: lookupError } = await supabase.rpc("get_session_skipped_blocks", { p_session_id: sessionId });
    if (!lookupError && Array.isArray(data)) setSkippedPositions(data.filter((position): position is number => typeof position === "number"));
  }, [sessionId]);

  const loadParticipants = useCallback(async () => {
    const { data, error: lookupError } = await supabase.rpc(
      "get_session_participant_status",
      { p_session_id: sessionId }
    );
    if (lookupError) {
      setParticipantError(lookupError.message);
      return;
    }
    setParticipants((data ?? []) as ParticipantStatus[]);
    setParticipantError("");
    setLastRefresh(new Date());
  }, [sessionId]);

  const loadSupplements = useCallback(async () => {
    const { data, error: lookupError } = await supabase.rpc(
      "get_session_question_items",
      { p_session_id: sessionId }
    );
    if (lookupError) {
      setSupplementError(lookupError.message);
      return;
    }
    setSupplements((data ?? []) as SupplementItem[]);
    setSupplementError("");
  }, [sessionId]);

  async function toggleSupplement(item: SupplementItem) {
    if (!session || session.status !== "live" || busyItem) return;
    setBusyItem(item.id);
    setSupplementError("");
    const { error: toggleError } = await supabase.rpc(
      "set_session_item_revealed",
      {
        p_session_id: session.id,
        p_item_id: item.id,
        p_revealed: !item.is_revealed,
      }
    );
    if (toggleError) {
      setSupplementError(toggleError.message);
    } else {
      await loadSupplements();
    }
    setBusyItem(null);
  }

  useEffect(() => {
    let active = true;

    async function loadSession() {
      const { data: sessionData, error: sessionError } = await supabase
        .from("study_sessions")
        .select("*")
        .eq("id", sessionId)
        .single();
      if (!active) return;
      if (sessionError || !sessionData) {
        setError(sessionError?.message ?? t("hostSession.notFound"));
        setLoading(false);
        return;
      }

      const { data: studyData, error: studyError } = await supabase
        .from("studies")
        .select("title, passage, leader_notes, intro_slide")
        .eq("id", sessionData.study_id)
        .single();
      if (!active) return;
      if (studyError || !studyData) {
        setError(studyError?.message ?? t("hostSession.studyNotFound"));
        setLoading(false);
        return;
      }

      const { data: questionData, error: questionError } = await supabase
        .from("study_questions")
        .select("id, question_number, question_text, leader_notes")
        .eq("study_id", sessionData.study_id)
        .order("question_number", { ascending: true });
      if (!active) return;
      if (questionError) {
        setError(questionError.message);
        setLoading(false);
        return;
      }

      const { data: blockData, error: blockError } = await supabase
        .from("study_content_blocks")
        .select("id, block_type, sort_order, question_id, content")
        .eq("study_id", sessionData.study_id)
        .order("sort_order", { ascending: true });
      if (!active) return;
      if (blockError) {
        setError(blockError.message);
        setLoading(false);
        return;
      }
      setBlocks((blockData ?? []) as ContentBlock[]);

      setSession(sessionData as Session);
      setStudy(studyData as Study);
      setQuestions((questionData ?? []) as Question[]);
      setLoading(false);
    }

    void loadSession();
    void loadSupplements();
    void loadSkipped();
    return () => { active = false; };
  }, [sessionId, loadSupplements]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    let inFlight = false;

    const refresh = async () => {
      if (!active || inFlight) return;
      inFlight = true;
      try {
        await loadParticipants();
      } finally {
        inFlight = false;
      }
    };

    void refresh();
    const timer = setInterval(() => void refresh(), 3000);
    return () => { active = false; clearInterval(timer); };
  }, [session?.id, loadParticipants]);

  async function updateSession(
    updates: Partial<Pick<Session, "status" | "current_question">>
  ) {
    if (!session || saving) return;
    setSaving(true);
    setError("");

    const { data, error: updateError } = await supabase
      .from("study_sessions")
      .update(updates)
      .eq("id", session.id)
      .select("*")
      .single();

    if (updateError || !data) {
      setError(updateError?.message ?? t("hostSession.updateFailed"));
    } else {
      setSession(data as Session);
      if (updates.status === "live") {
        setPresenterMode(true);
        if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("start") === "1") window.history.replaceState(window.history.state, "", window.location.pathname);
      }
      void loadParticipants();
    }
    setSaving(false);
  }

  useEffect(() => {
    if (!session || loading || quickStartHandled.current || typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("start") !== "1") return;
    quickStartHandled.current = true;
    if (session.status === "waiting") void updateSession({ status: "live" });
    else if (session.status === "live") {
      setPresenterMode(true);
      window.history.replaceState(window.history.state, "", window.location.pathname);
    }
  }, [session?.id, loading]);

  const jumpToBlock = useCallback(async (next: number) => {
    if (!session || saving || session.status !== "live") return;
    // Normal Previous/Next bypasses previously skipped items rather than
    // accidentally presenting them again. Explicit overview jumps do not skip.
    let destination = next;
    if (Math.abs(next - session.current_block) === 1) {
      const direction = next > session.current_block ? 1 : -1;
      while (skippedPositions.includes(destination)) destination += direction;
    }
    if (!Number.isInteger(destination) || destination < 0 || destination > blocks.length || destination === session.current_block) return;
    setSaving(true);
    setError("");
    const isAdjacent = Math.abs(destination - session.current_block) === 1;
    const { data, error: navigationError } = await supabase.rpc(
      isAdjacent ? "leader_set_current_block" : "leader_jump_to_block",
      { p_session_id: session.id, p_expected_block: session.current_block, p_new_block: destination }
    );
    if (navigationError || !data || typeof data.current_block !== "number") {
      setError(navigationError?.message ?? "Could not change the presentation position. Refresh and retry.");
    } else {
      setSession(previous => previous?.id === session.id
        ? { ...previous, current_block: data.current_block, current_question: data.current_question }
        : previous);
      void loadParticipants();
    }
    setSaving(false);
  }, [session, saving, blocks.length, skippedPositions, loadParticipants]);

  async function skipNextBlock() {
    if (!session || saving || session.status !== "live" || session.current_block >= blocks.length) return;
    setSaving(true); setError("");
    const { data, error: skipError } = await supabase.rpc("leader_skip_next_block", {
      p_session_id: session.id, p_expected_block: session.current_block,
    });
    if (skipError || !data || typeof data.current_block !== "number") {
      setError(skipError?.message ?? (language === "ro" ? "Nu s-a putut sări peste bloc." : "Could not skip block."));
    } else {
      setSession(old => old?.id === session.id ? { ...old, current_block: data.current_block, current_question: data.current_question } : old);
      await loadSkipped();
      void loadParticipants();
    }
    setSaving(false);
  }

  async function restoreSkipped(position: number) {
    if (!session || saving || session.status !== "live") return;
    setSaving(true); setError("");
    const { error: restoreError } = await supabase.rpc("leader_restore_skipped_block", {
      p_session_id: session.id, p_position: position,
    });
    if (restoreError) setError(restoreError.message);
    else await loadSkipped();
    setSaving(false);
  }

  function navigateBlock(delta: -1 | 1) {
    void jumpToBlock((session?.current_block ?? 0) + delta);
  }

  // Keyboard shortcuts work only when focus is outside editable controls.
  useEffect(() => {
    if (session?.status !== "live") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, button, a, [contenteditable='true']"))) return;
      if (event.key === "ArrowRight" || event.key === "PageDown") {
        event.preventDefault();
        void jumpToBlock(session.current_block + 1);
      } else if (event.key === "ArrowLeft" || event.key === "PageUp") {
        event.preventDefault();
        void jumpToBlock(session.current_block - 1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [session?.status, session?.current_block, jumpToBlock]);

  if (loading) return <main className="p-8 text-center">{t("hostSession.loading")}</main>;
  if (!session || !study) return (
    <main className="p-8 text-center text-red-600">{error || t("hostSession.notFound")}</main>
  );

  const current = session.current_question;
  const blockPosition = session.current_block ?? 0;
  const activeBlock = blockPosition > 0 ? blocks[blockPosition - 1] : null;
  const upcomingBlock = blocks[blockPosition] ?? null;
  const activeIsQuestion = activeBlock?.block_type === "question";
  const blockLabel = (block: ContentBlock) => block.block_type === "question"
    ? `${language === "ro" ? "Întrebarea" : "Question"} ${questions.find(q => q.id === block.question_id)?.question_number ?? ""}`
    : block.block_type === "slide" ? (language === "ro" ? "Diapozitiv" : "Slide")
    : block.block_type === "poll" ? (language === "ro" ? "Sondaj" : "Poll")
    : block.block_type === "text" ? (language === "ro" ? "Text" : "Text")
    : (language === "ro" ? "Imagine" : "Image");
  const total = questions.length;
  const activeQuestion = questions.find(q => q.question_number === current);
  const online = participants.filter(p => p.is_online);
  const offline = participants.filter(p => !p.is_online);
  const progressPercent = blocks.length ? Math.round(Math.min(blockPosition, blocks.length) / blocks.length * 100) : 0;
  const remainingBlocks = Math.max(0, blocks.length - blockPosition);
  const skippedCount = skippedPositions.filter(position => position >= 0 && position < blocks.length).length;

  const ready = session.status === "live" && activeIsQuestion && current > 0
    ? online.filter(p => p.is_ready).length : 0;
  const allReady = online.length > 0 && ready === online.length;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      {presenterMode && (
        <section role="dialog" aria-modal="true" aria-label={language === "ro" ? "Mod prezentator" : "Presenter view"}
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950 p-3 text-white sm:p-6">
          <div className="mx-auto max-w-6xl space-y-4">
            <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-900 p-4">
              <div className="min-w-0">
                <h2 className="text-xl font-bold">{study.title}</h2>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-300">
                  <span>{session.session_name || study.title} · {language === "ro" ? "Cod" : "Code"}:</span>
                  <button
                    data-copy-presenter-code="v1"
                    type="button"
                    title={language === "ro" ? "Copiază codul" : "Copy join code"}
                    aria-label={language === "ro" ? "Copiază codul de acces" : "Copy join code"}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(session.join_code);
                        setCopyCodeStatus("copied");
                      } catch {
                        setCopyCodeStatus("error");
                      }
                    }}
                    className="inline-flex min-h-8 items-center gap-1 rounded-md border border-slate-500 bg-slate-800 px-2 py-1 font-semibold tracking-wider text-white hover:border-indigo-300 hover:bg-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300"
                  >
                    <span>{session.join_code}</span><span aria-hidden="true">⧉</span>
                  </button>
                  <span role="status" className={copyCodeStatus === "error" ? "text-amber-300" : "text-emerald-300"}>
                    {copyCodeStatus === "copied" ? (language === "ro" ? "Copiat!" : "Copied!") : copyCodeStatus === "error" ? (language === "ro" ? "Copiere eșuată" : "Copy failed") : ""}
                  </span>
                  <span>· {blockPosition}/{blocks.length}</span>
                </div>
                <div className="mt-3 h-2 max-w-md overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-label={language === "ro" ? "Progresul prezentării" : "Presentation progress"} aria-valuenow={blockPosition} aria-valuemin={0} aria-valuemax={Math.max(1, blocks.length)}>
                  <div className="h-full rounded-full bg-indigo-400 transition-all" style={{ width: `${progressPercent}%` }} />
                </div>
                <p className="mt-1 text-xs text-slate-300">{progressPercent}% · {remainingBlocks} {language === "ro" ? "blocuri rămase" : "blocks remaining"}{skippedCount > 0 ? ` · ${skippedCount} ${language === "ro" ? "sărite" : "skipped"}` : ""}</p>
              </div>
              <button type="button" onClick={() => setPresenterMode(false)} autoFocus className="min-h-11 rounded-lg border border-slate-400 px-4 py-2 font-semibold hover:bg-slate-800">
                ✕ {language === "ro" ? "Ieșire din modul prezentator" : "Exit presenter view"}
              </button>
            </header>
            <div data-presenter-layout="v2" className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(320px,2fr)] lg:items-stretch">
              <div className="flex min-w-0 flex-col rounded-xl bg-white p-4 text-slate-900 lg:h-[460px] sm:p-6">
                <p className="mb-3 shrink-0 text-sm font-bold text-indigo-700">{activeBlock ? blockLabel(activeBlock) : (language === "ro" ? "Înainte de primul bloc" : "Before the first block")}</p>
                <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                {activeBlock ? (activeIsQuestion ? (
                  <div className="flex h-full min-h-0 flex-col gap-3" data-presenter-supplements="inline-v2">
  <div className="flex min-h-[90px] min-w-0 flex-1 items-center justify-center overflow-y-auto whitespace-pre-wrap break-words text-xl font-semibold">{questions.find(q => q.id === activeBlock.question_id)?.question_text}</div>
  {supplements.some(item => item.question_id === activeBlock.question_id) && (
    <div data-supplement-panel="v2" className="flex max-h-[60%] min-h-0 shrink-0 flex-col overflow-hidden rounded-lg border border-indigo-200 bg-indigo-50 text-slate-900">
      <button type="button" aria-expanded={expandedSupplementQuestion === activeBlock.id}
        onClick={() => setExpandedSupplementQuestion(current => current === activeBlock.id ? null : activeBlock.id)}
        className="flex min-h-11 shrink-0 items-center justify-between px-4 py-3 text-left text-sm font-semibold text-indigo-900">
        <span>{language === "ro" ? "Materiale suplimentare" : "Supplementary content"} ({supplements.filter(item => item.question_id === activeBlock.question_id).length})</span>
        <span aria-hidden="true">{expandedSupplementQuestion === activeBlock.id ? "▲" : "▼"}</span>
      </button>
      {expandedSupplementQuestion === activeBlock.id && <div className="min-h-0 flex-1 space-y-3 overflow-y-auto border-t border-indigo-200 p-3">
        {supplements.filter(item => item.question_id === activeBlock.question_id).map(item => (
          <div key={item.id} className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase text-slate-600">{item.item_type === "reference" ? (language === "ro" ? "Referință biblică" : "Bible reference") : item.item_type === "hint" ? (language === "ro" ? "Indiciu" : "Hint") : (language === "ro" ? "Explicație" : "Explanation")}</span>
              <span className={item.is_revealed ? "text-xs font-semibold text-emerald-700" : "text-xs text-slate-500"}>
                {item.is_revealed ? (language === "ro" ? "Dezvăluit" : "Revealed") : (language === "ro" ? "Ascuns" : "Hidden")}
              </span>
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.content}</p>
            <button type="button" disabled={saving || session.status !== "live" || !!busyItem}
              onClick={() => void toggleSupplement(item)}
              className="mt-3 min-h-10 rounded-lg border border-indigo-600 bg-white px-3 py-2 text-sm font-semibold text-indigo-800 disabled:opacity-40">
              {busyItem === item.id ? "..." : item.is_revealed ? (language === "ro" ? "Ascunde" : "Hide") : (language === "ro" ? "Dezvăluie" : "Reveal")}
            </button>
          </div>
        ))}
      </div>}
    </div>
  )}
  {supplementError && <p role="alert" className="text-sm font-medium text-red-700">{supplementError}</p>}
</div>
                ) : (
                  <div className="my-auto w-full"><PresentationPreview content={activeBlock.content ?? {}} type={activeBlock.block_type === "poll" || activeBlock.block_type === "question" ? "slide" : activeBlock.block_type} compact /></div>
                )) : study.intro_slide ? <div data-intro-first-slide="v1" className="my-auto w-full"><PresentationPreview type="slide" compact content={{...study.intro_slide, title: study.intro_slide.title || study.title, body: study.intro_slide.body || [study.intro_slide.showPassage === false ? "" : study.passage, study.intro_slide.showDescription === false ? "" : ""].filter(Boolean).join("\n")}} /></div> : <p>{language === "ro" ? "Începe prezentarea pentru a afișa primul bloc." : "Start presenting to show the first block."}</p>}
                </div>
                <div className="mt-5 flex shrink-0 flex-wrap gap-2 border-t border-slate-200 pt-4">
                  {session.status === "waiting" && <button type="button" disabled={saving} onClick={() => void updateSession({ status: "live" })} className="min-h-11 rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white disabled:opacity-40">{language === "ro" ? "Începe studiul" : "Start study"}</button>}
                  {session.status === "live" && <>
                    <button type="button" disabled={saving || blockPosition === 0} onClick={() => void navigateBlock(-1)} className="min-h-11 rounded-lg border border-indigo-400 px-4 py-2 font-semibold text-indigo-800 disabled:opacity-40">← {language === "ro" ? "Înapoi" : "Previous"}</button>
                    <button type="button" disabled={saving || blockPosition >= blocks.length} onClick={() => void navigateBlock(1)} className="min-h-11 rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white disabled:opacity-40">{language === "ro" ? "Următorul" : "Next"} →</button>
<button type="button" disabled={saving || blockPosition >= blocks.length} onClick={() => void skipNextBlock()}
  title={language === "ro" ? "Omite blocul următor, nu blocul deja prezentat." : "Skips the upcoming block, not the currently displayed block."}
  className="min-h-11 rounded-lg border border-amber-500 bg-amber-50 px-4 py-2 font-semibold text-amber-900 disabled:opacity-40">
  {language === "ro" ? "Sari peste următorul" : "Skip next"} ↷
</button>
                  </>}
                </div>
              </div>
              <aside className="min-w-0 space-y-4 lg:flex lg:h-[460px] lg:flex-col lg:gap-4 lg:space-y-0">
                <div className="rounded-xl bg-slate-900 p-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
                  <h3 className="mb-3 text-lg font-bold">{language === "ro" ? "Notițe private pentru leader" : "Private leader notes"}</h3>
                  {study.leader_notes?.trim() && <div className="mb-4 border-b border-slate-700 pb-4"><p className="mb-1 text-xs font-semibold uppercase text-slate-400">{language === "ro" ? "Generale" : "General"}</p><p className="whitespace-pre-wrap break-words text-sm">{study.leader_notes}</p></div>}
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-200">{activeBlock?.block_type === "question"
                    ? questions.find(q => q.id === activeBlock.question_id)?.leader_notes || (language === "ro" ? "Nu există notițe pentru această întrebare." : "No notes for this question.")
                    : activeBlock?.content?.leaderNotes || (language === "ro" ? "Nu există notițe pentru acest bloc." : "No notes for this block.")}</p>
                </div>
                <div className="rounded-xl bg-slate-900 p-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{language === "ro" ? "Urmează" : "Up next"}</h3>
                  <p className="mt-2 break-words font-semibold">{upcomingBlock ? blockLabel(upcomingBlock) : (language === "ro" ? "Sfârșitul studiului" : "End of study")}</p>
                  {upcomingBlock && <p className="mt-1 break-words text-sm text-slate-300">{upcomingBlock.block_type === "question" ? questions.find(q => q.id === upcomingBlock.question_id)?.question_text : (upcomingBlock.block_type === "slide" ? (upcomingBlock.content?.slideTexts?.find(section => section.text?.trim())?.text?.trim() || upcomingBlock.content?.title?.trim() || upcomingBlock.content?.body?.trim() || (upcomingBlock.content?.backgroundImage ? (language === "ro" ? "Imagine fără text" : "Image-only slide") : "")) : (upcomingBlock.content?.title || upcomingBlock.content?.body || ""))}</p>}
                </div>
                <p className="shrink-0 text-xs text-slate-300">{language === "ro" ? "Revino la panoul principal pentru sondaje, răspunsuri și comenzi avansate. Notițele rămân private." : "Exit presenter view to manage polls, responses and advanced controls. Notes remain private."}</p>
              </aside>
            </div>
            <div className="space-y-4">
                <details className="rounded-xl bg-slate-900 p-4">
                  <summary className="cursor-pointer font-semibold">{language === "ro" ? "☷ Cuprinsul prezentării" : "☷ Presentation overview"} ({blocks.length})</summary>
                  <div className="mt-3 grid max-h-[50dvh] gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                    {study.intro_slide && <button type="button" onClick={() => void jumpToBlock(0)} disabled={saving || session.status !== "live"}
                      aria-current={blockPosition === 0 ? "step" : undefined}
                      className={`rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-40 ${blockPosition === 0 ? "border-indigo-400 bg-indigo-950" : "border-slate-700 hover:bg-slate-800"}`}>
                      <strong>{language === "ro" ? "Introducere" : "Introduction"}</strong><span className="mt-1 block truncate text-slate-300">{study.title}</span>
                    </button>}

                    {blocks.map((block, index) => {
                      const position = index + 1;
                      const text = block.block_type === "question" ? questions.find(q => q.id === block.question_id)?.question_text : (block.block_type === "slide" ? (block.content?.slideTexts?.find(section => section.text?.trim())?.text?.trim() || block.content?.title?.trim() || block.content?.body?.trim() || (block.content?.backgroundImage ? (language === "ro" ? "Imagine fără text" : "Image-only slide") : "")) : (block.content?.title || block.content?.body));
                      return <button key={block.id} type="button" disabled={saving || session.status !== "live" || skippedPositions.includes(position)} onClick={() => void jumpToBlock(position)} aria-current={blockPosition === position ? "step" : undefined} className={`w-full rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-40 ${blockPosition === position ? "border-indigo-400 bg-indigo-950" : "border-slate-700 hover:bg-slate-800"}`}>
                        <strong>{position}. {blockLabel(block)}</strong><span className="mt-1 block truncate text-slate-300">{text || (language === "ro" ? "Fără titlu" : "Untitled")}</span>
                      </button>;
                    })}
                  </div>
                </details>

            </div>
          </div>
        </section>
      )}
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-10">
        <Link href="/host/dashboard" className="font-medium text-indigo-700 hover:underline">
          ← Back to Dashboard
        </Link>

        <h1 className="mt-6 text-3xl font-bold">{session.session_name || t("hostSession.defaultSession")}</h1>
        <p className="mt-2 text-slate-600">
          {study.title}{study.passage ? ` · ${study.passage}` : ""}
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setPresenterMode(true)} className="min-h-11 rounded-lg bg-indigo-700 px-5 py-3 font-semibold text-white hover:bg-indigo-800">
            {language === "ro" ? "Mod prezentator" : "Presenter view"}
          </button>
          <Link href={`/host/session/${session.id}/projector`} target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center rounded-lg bg-slate-900 px-5 py-3 font-semibold text-white hover:bg-slate-800">
            {language === "ro" ? "Deschide proiectorul ↗" : "Open Projector ↗"}
          </Link>
          <span className="text-sm text-slate-500">{language === "ro" ? "Se deschide într-o filă nouă, pentru al doilea ecran." : "Opens in a new tab for your second screen."}</span>
        </div>

        <section className="mt-6 rounded-xl border border-indigo-200 bg-white p-4 shadow-sm" aria-label={language === "ro" ? "Progresul prezentării" : "Presentation progress"}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <strong>{language === "ro" ? "Progresul prezentării" : "Presentation progress"}</strong>
            <span className="text-slate-700">{blockPosition} / {blocks.length} · {progressPercent}%</span>
          </div>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-indigo-100" role="progressbar" aria-valuenow={blockPosition} aria-valuemin={0} aria-valuemax={Math.max(1, blocks.length)}>
            <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${progressPercent}%` }} />
          </div>
          <p className="mt-2 text-xs text-slate-600">{remainingBlocks} {language === "ro" ? "blocuri rămase" : "blocks remaining"}{skippedCount > 0 ? ` · ${skippedCount} ${language === "ro" ? "blocuri sărite" : "skipped blocks"}` : ""}</p>
        </section>

        <section className="mt-8 rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm sm:p-6" aria-label="Private leader notes">
          <button
            type="button"
            onClick={() => setNotesOpen(open => !open)}
            aria-expanded={notesOpen}
            aria-controls="private-leader-notes"
            className="flex w-full items-center justify-between gap-4 text-left"
          >
            <span>
              <span className="block text-xl font-bold">{language === "ro" ? "Notițe pentru leader" : "Leader Notes"}</span>
              <span className="mt-1 block text-sm text-slate-500">{language === "ro" ? "Doar pentru leader · nu sunt afișate participanților" : "For the leader only · not shown to participants"}</span>
            </span>
            <span className="shrink-0 text-sm font-semibold text-indigo-700">{notesOpen ? (language === "ro" ? "Ascunde ▲" : "Hide ▲") : (language === "ro" ? "Arată ▼" : "Show ▼")}</span>
          </button>
          {notesOpen && (
            <div id="private-leader-notes" className="mt-5 space-y-5 border-t border-slate-200 pt-5">
              {study.leader_notes?.trim() && <div>
                <h3 className="font-semibold text-indigo-800">{language === "ro" ? "Notițe generale" : "General study notes"}</h3>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">{study.leader_notes}</p>
              </div>}
              <div className="border-t border-slate-200 pt-4">
                <h3 className="font-semibold text-indigo-800">
                  {current > 0 && activeQuestion
                    ? `${language === "ro" ? "Întrebarea" : "Question"} ${current} · ${language === "ro" ? "notițe" : "notes"}`
                    : (language === "ro" ? "Înainte de prima întrebare" : "Before the first question")}
                </h3>
                {activeBlock && activeBlock.block_type !== "question" ? (
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">{activeBlock.content?.leaderNotes?.trim() || (language === "ro" ? "Nu există notițe pentru acest diapozitiv." : "No notes added for this presentation block.")}</p>
                ) : current > 0 && activeQuestion ? (
                  <>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm font-medium text-slate-700">{activeQuestion.question_text}</p>
                    <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">
                      {activeQuestion.leader_notes?.trim() || (language === "ro" ? "Nu există notițe pentru această întrebare." : "No notes added for this question.")}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-slate-500">{language === "ro" ? "Notițele întrebării vor apărea după ce dezvălui prima întrebare." : "Question-specific notes will appear when you reveal the first question."}</p>
                )}
              </div>
            </div>
          )}
        </section>

        {activeBlock?.block_type === "question" && activeBlock.question_id && Array.isArray(activeBlock.content?.choiceOptions) && activeBlock.content.choiceOptions.length > 0 &&
          <LeaderMCResults sessionId={session.id} questionId={activeBlock.question_id} options={activeBlock.content.choiceOptions} ro={language === "ro"} />}
        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <p className="text-sm text-slate-500">{t("hostSession.joiningCode")}</p>
          <p className="mt-1 text-3xl font-bold tracking-widest text-indigo-700">{session.join_code}</p>
          <p className="mt-5">{t("hostSession.status")} <strong>{session.status === "waiting" ? t("hostSession.waiting") : session.status === "live" ? t("hostSession.live") : t("hostSession.ended")}</strong></p>
          <p className="mt-2">{t("hostSession.revealedCount")} <strong>{current} {t("hostSession.of")} {total}</strong></p>

          {session.status === "waiting" && (
            <button type="button" disabled={saving}
              onClick={() => void updateSession({ status: "live" })}
              className="mt-6 rounded-lg bg-indigo-600 px-5 py-3 font-medium text-white disabled:opacity-50">
              Start Discussion
            </button>
          )}

          {session.status === "live" && (
            <div className="mt-6 rounded-xl border border-indigo-200 bg-indigo-50 p-5">
              <h2 className="text-lg font-bold">{language === "ro" ? "Prezentarea studiului" : "Study presentation"}</h2>
              <p className="mt-2 text-sm text-slate-600">{language === "ro" ? "Conținut prezentat" : "Presented blocks"}: {blockPosition} / {blocks.length}</p>
              {activeBlock ? (
                <div className="mt-4 rounded-lg bg-white p-4">
                  <p className="text-sm font-semibold text-indigo-700">{blockLabel(activeBlock)}</p>
                  {activeBlock.block_type === "poll" ? <LeaderPoll sessionId={session.id} joinCode={session.join_code} blockId={activeBlock.id} question={activeBlock.content?.title ?? ""} options={activeBlock.content?.pollOptions ?? []} /> : activeIsQuestion ? (
                    <p className="mt-2 whitespace-pre-wrap">{questions.find(q => q.id === activeBlock.question_id)?.question_text}</p>
                  ) : (
                    <PresentationPreview
  content={activeBlock.content ?? {}}
  type={
    activeBlock.block_type === "question"
      ? "slide"
      : activeBlock.block_type
  }
  compact
/>
                  )}
                </div>
              ) : <p className="mt-3 text-slate-600">{language === "ro" ? "Niciun conținut prezentat încă." : "No content presented yet."}</p>}
              {upcomingBlock && <p className="mt-4 text-sm">{language === "ro" ? "Urmează" : "Up next"}: <strong>{blockLabel(upcomingBlock)}{upcomingBlock.content?.title ? ` · ${upcomingBlock.content.title}` : ""}</strong></p>}
              {activeIsQuestion && (        <section className="mt-4 rounded-xl border border-indigo-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">{t("hostSession.supplements")}</h2>
              <p className="mt-1 text-sm text-slate-500">
                {t("hostSession.supplementsHint")}
              </p>
            </div>
            <button type="button" onClick={() => void loadSupplements()}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50">
              {t("hostSession.refreshItems")}
            </button>
          </div>
          {supplementError && <p role="alert" className="mt-4 text-sm text-red-600">{supplementError}</p>}
          {(!activeIsQuestion || !supplements.some(item => item.question_id === activeBlock?.question_id)) && !supplementError && (
            <p className="mt-4 text-sm text-slate-500">{t("hostSession.noSupplements")}</p>
          )}
          <div className="mt-5 space-y-5">
            {questions.filter(q => activeIsQuestion && q.id === activeBlock?.question_id && supplements.some(item => item.question_id === q.id)).map(question => {
              const questionItems = supplements.filter(item => item.question_id === question.id);
              const isQuestionVisible = session.status === "live" && blocks.some(b => b.block_type === "question" && b.question_id === question.id && b.sort_order < blockPosition);
              return <div key={question.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-sm font-semibold text-indigo-700">{t("hostSession.question")} {question.question_number}</p>
                <p className="mt-1 whitespace-pre-wrap font-medium">{question.question_text}</p>
                {!isQuestionVisible && <p className="mt-2 text-xs text-amber-700">
                  {session.status === "ended" ? t("hostSession.endedRevealDisabled") : t("hostSession.revealQuestionFirst")}
                </p>}
                <div className="mt-3 space-y-3">
                  {questionItems.map(item => <div key={item.id} className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          {item.item_type === "reference" ? t("hostSession.reference") : item.item_type === "hint" ? t("hostSession.hint") : t("hostSession.explanation")}
                          {item.is_revealed ? ` · ${t("hostSession.revealed")}` : ` · ${t("hostSession.hidden")}`}
                        </p>
                        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{item.content}</p>
                      </div>
                      <button type="button"
                        disabled={!isQuestionVisible || busyItem !== null}
                        onClick={() => void toggleSupplement(item)}
                        className={`rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50 ${
                          item.is_revealed
                            ? "border border-amber-500 bg-white text-amber-800 hover:bg-amber-50"
                            : "bg-indigo-600 text-white hover:bg-indigo-700"
                        }`}
                      >
                        {busyItem === item.id ? t("hostSession.saving") : item.is_revealed ? t("hostSession.hide") : t("hostSession.reveal")}
                      </button>
                    </div>
                  </div>)}
                </div>
              </div>;
            })}
          </div>
        </section>)}
              <div className="mt-4 flex flex-wrap gap-3">
                <button type="button" disabled={saving || blockPosition === 0} onClick={() => void navigateBlock(-1)} className="rounded-lg border border-indigo-500 bg-white px-5 py-3 font-medium text-indigo-800 disabled:opacity-40">← {language === "ro" ? "Înapoi" : "Previous"}</button>
                <button type="button" disabled={saving || blockPosition >= blocks.length} onClick={() => void navigateBlock(1)} className="rounded-lg bg-indigo-600 px-5 py-3 font-medium text-white disabled:opacity-40">{language === "ro" ? "Prezintă următorul" : "Present next"} →</button>
                <button type="button" disabled={saving || blockPosition >= blocks.length} onClick={() => void skipNextBlock()} className="rounded-lg border border-amber-500 bg-white px-5 py-3 font-medium text-amber-900 disabled:opacity-40">{language === "ro" ? "Sari peste următorul" : "Skip next"} ↷</button>
              </div>
              <p className="mt-3 text-xs text-slate-600">{language === "ro" ? "Comenzi rapide: ← / → sau Page Up / Page Down (când nu editezi un câmp)." : "Keyboard shortcuts: ← / → or Page Up / Page Down (when not editing a field)."}</p>
              <div className="mt-5 rounded-xl border border-indigo-200 bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold">{language === "ro" ? "Cuprinsul prezentării" : "Presentation overview"}</h3>
                  <span className="text-xs text-slate-500">{blocks.length} {language === "ro" ? "elemente" : "blocks"}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{language === "ro" ? "Alege orice întrebare sau slide. Elementele dintre poziția actuală și cea selectată rămân neprezentate, dar pot fi folosite mai târziu." : "Select any question or slide. Blocks between the current position and the chosen one stay unrevealed and can still be presented later."}</p>
                {skippedPositions.length > 0 && <div className="mt-3 flex flex-wrap gap-2" aria-label={language === "ro" ? "Blocuri omise" : "Skipped blocks"}>
                  {skippedPositions.map(position => <button key={position} type="button" disabled={saving} onClick={() => void restoreSkipped(position)} className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 disabled:opacity-40">{language === "ro" ? `Restabilește blocul ${position}` : `Restore block ${position}`}</button>)}
                </div>}
                <div className="mt-3 max-h-96 space-y-2 overflow-y-auto pr-1">
                  <button type="button" disabled={saving} onClick={() => void jumpToBlock(0)} aria-current={blockPosition === 0 ? "step" : undefined}
                    className={`w-full rounded-lg border px-3 py-2 text-left text-sm disabled:opacity-50 ${blockPosition === 0 ? "border-indigo-600 bg-indigo-100 font-semibold text-indigo-900" : "border-slate-200 hover:bg-slate-50"}`}>
                    {language === "ro" ? "Înainte de primul element" : "Before first block"}
                  </button>
                  {blocks.map((block, index) => {
                    const position = index + 1;
                    const title = block.block_type === "question"
                      ? questions.find(q => q.id === block.question_id)?.question_text
                      : (block.block_type === "slide" ? (block.content?.slideTexts?.find(section => section.text?.trim())?.text?.trim() || block.content?.title?.trim() || block.content?.body?.trim() || (block.content?.backgroundImage ? (language === "ro" ? "Imagine fără text" : "Image-only slide") : "")) : (block.content?.title || block.content?.body));
                    return (
                      <button key={block.id} type="button" disabled={saving || skippedPositions.includes(position)} title={skippedPositions.includes(position) ? (language === "ro" ? "Restabilește mai întâi acest bloc" : "Restore this block first") : undefined} onClick={() => void jumpToBlock(position)}
                        aria-current={blockPosition === position ? "step" : undefined}
                        className={`flex w-full items-start gap-3 rounded-lg border px-3 py-3 text-left text-sm disabled:opacity-50 ${blockPosition === position ? "border-indigo-600 bg-indigo-100 text-indigo-900" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                        <span className="w-7 shrink-0 text-center font-semibold">{position}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{blockLabel(block)}</span>
                          <span className="mt-1 block truncate text-xs text-slate-600">{title || (language === "ro" ? "Fără titlu" : "Untitled")}</span>
                        </span>
                        {skippedPositions.includes(position) && <span className="shrink-0 text-xs font-semibold text-amber-800">{language === "ro" ? "Omis" : "Skipped"}</span>}
                        {blockPosition === position && <span className="shrink-0 text-xs font-semibold">{language === "ro" ? "Acum" : "Now"}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
              {activeIsQuestion && <p className="mt-3 text-sm text-slate-600">{ready} / {online.length} {language === "ro" ? "participanți online pregătiți" : "online participants ready"}</p>}
            </div>
          )}

          {session.status === "live" && (
            <button type="button" disabled={saving}
              onClick={() => void updateSession({ status: "ended" })}
              className="mt-6 rounded-lg border border-red-500 px-5 py-3 font-medium text-red-600 disabled:opacity-50">
              {t("hostSession.endSession")}
            </button>
          )}

          {session.status === "ended" && (
            <p className="mt-6 font-medium text-slate-600">{t("hostSession.sessionEnded")}</p>
          )}
          {error && <p role="alert" className="mt-5 text-red-600">{error}</p>}
        </section>



        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">{t("hostSession.participants")}</h2>
              <p className="mt-1 text-sm text-slate-500">
                <span className="font-semibold text-emerald-700">● {t("hostSession.online")} {online.length}</span> · <span className="font-semibold text-amber-700">○ {language === "ro" ? "Deconectați" : "Disconnected"} {offline.length}</span> · {t("hostSession.joined")} <strong>{participants.length}</strong>
              </p>
            </div>
            <button type="button" onClick={() => void loadParticipants()}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50">
              {t("hostSession.refresh")}
            </button>
          </div>

          {session.status === "live" && activeIsQuestion && current > 0 && (
            <div className="mt-5 rounded-xl bg-indigo-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{t("hostSession.readyNext")}</span>
                <strong className="text-lg text-indigo-700">{ready} / {online.length}</strong>
              </div>
              <div className="mt-3 h-3 overflow-hidden rounded-full bg-indigo-100"
                role="progressbar" aria-label={t("hostSession.onlineReadyAria")}
                aria-valuenow={ready} aria-valuemin={0} aria-valuemax={Math.max(1, online.length)}>
                <div className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${online.length ? (ready / online.length) * 100 : 0}%` }} />
              </div>
              <p className="mt-2 text-xs text-slate-600">
                {t("hostSession.readinessPrefix")} {current}. {t("hostSession.readinessSuffix")}
              </p>
            </div>
          )}

          {participantError && <p role="alert" className="mt-4 text-sm text-red-600">
            {t("hostSession.participantRefreshFailed")} {participantError}
          </p>}

          {participants.length === 0 ? (
            <p className="mt-5 text-slate-600">{t("hostSession.noParticipants")}</p>
          ) : (
            <ul className="mt-5 divide-y divide-slate-100">
              {participants.map(participant => (
                <li key={participant.participant_id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <p className="break-words font-medium">{participant.display_name}</p>
                    <p className={`text-xs ${participant.is_online ? "text-emerald-700" : "text-slate-500"}`}>
                      {participant.is_online ? t("hostSession.onlineLabel") : t("hostSession.offlineLabel")}
                      {!participant.is_online && participant.last_seen_at && !Number.isNaN(Date.parse(participant.last_seen_at)) &&
                        <span className="ml-2 text-slate-500">· {language === "ro" ? "Ultima activitate" : "Last seen"}: {new Date(participant.last_seen_at).toLocaleTimeString(language === "ro" ? "ro-RO" : "en-GB", { hour: "2-digit", minute: "2-digit" })}</span>}
                    </p>
                  </div>
                  {session.status === "live" && activeIsQuestion && current > 0 && (
                    <span className={`rounded-full px-3 py-1 text-sm font-medium ${
                      !participant.is_online ? "bg-slate-100 text-slate-500"
                        : participant.is_ready ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                    }`}>
                      {!participant.is_online ? t("hostSession.offline") : participant.is_ready ? t("hostSession.ready") : t("hostSession.stillWriting")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {lastRefresh && <p className="mt-4 text-xs text-slate-400">
            {t("hostSession.updatedAt")} {lastRefresh.toLocaleTimeString(language === "ro" ? "ro-RO" : "en-US")}. {t("hostSession.refreshEvery")}
          </p>}
        </section>
      </div>
    </main>
  );
}
