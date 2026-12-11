"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { useLanguage } from "../../../../../components/LanguageProvider";
import { useEditorTranslation } from "../../../../../components/EditorTranslation";
import { useStudyHistory } from "../../../../../components/useStudyHistory";
import PollEditor from "../../../../../components/PollEditor";
import StudyPreview from "../../../../../components/StudyPreview";
import { supabase } from "../../../../../lib/supabase";
import { CURRENT_STUDY_FORMAT, upgradeLegacyDraft, type StudyUpgradeResult } from "../../../../../lib/studyFormat";
import QuestionTableBuilder, { type QuestionTableConfig, validateQuestionTable, normalizeQuestionTable } from "../../../../../components/QuestionTableBuilder";
import { PresentationStyleEditor, SlideTextEditor, type PresentationContent } from "../../../../../components/PresentationBlocks";
import QuestionChoiceEditor, { type ChoiceMode } from "../../../../../components/QuestionChoiceEditor";
import QuestionSupplementBuilder, { type SupplementItem, validateSupplementItems } from "../../../../../components/QuestionSupplementBuilder";

type StudyQuestion = {
  id: string;
  text: string;
  leader_notes: string;
  table_config: QuestionTableConfig | null;
  supplements: SupplementItem[];
  choiceMode: ChoiceMode;
  choiceOptions: string[];
  correctAnswers: number[];
};
type ContentBlock = { id: string; type: "question" | "slide" | "text" | "image" | "poll"; title: string; body: string; imageUrl: string; } & PresentationContent;
type StudyVersion = { id: string; created_at: string; snapshot: StudyDraft };
type EditRecoverySnapshot = { savedAt: string; draft: StudyDraft };
const EDIT_RECOVERY_PREFIX = "bible-study-edit-recovery-v1:";
type StudyDraft = {
  title: string;
  passage: string;
  description: string;
  leader_notes: string;
  introSlide: PresentationContent | null;
  questions: StudyQuestion[];
  blocks: ContentBlock[];
};
function emptyQuestion(): StudyQuestion {
  return { id: crypto.randomUUID(), text: "", leader_notes: "", table_config: null, supplements: [], choiceMode: "text", choiceOptions: [], correctAnswers: [] };
}
function newBlock(type: ContentBlock["type"], id = crypto.randomUUID()): ContentBlock {
  return { id, type, title: "", body: "", imageUrl: "", immersive: type === "slide" ? true : undefined, pollOptions: type === "poll" ? ["", ""] : undefined };
}
function emptyDraft(): StudyDraft {
  return { title: "", passage: "", description: "", leader_notes: "", introSlide: null, questions: [], blocks: [] };
}


const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function StudyImageUploader({
  imageUrl, onImageUrlChange, disabled, onUploadStateChange,
}: {
  imageUrl: string;
  onImageUrlChange: (url: string) => void;
  disabled: boolean;
  onUploadStateChange: (uploading: boolean) => void;
}) {
  const tr = useEditorTranslation();
  const imageInputId = useId();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  async function uploadImage(file: File) {
    if (disabled || uploading) return;
    setUploadError("");
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setUploadError(tr("Choose a JPG, PNG, WebP, or GIF image."));
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setUploadError(tr("Images must be 10 MB or smaller."));
      return;
    }
    setUploading(true);
    onUploadStateChange(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) throw new Error(tr("Please sign in as a study leader before uploading."));
      const extension = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" } as Record<string, string>)[file.type];
      const objectPath = `${authData.user.id}/${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from("study-images").upload(objectPath, file, {
        contentType: file.type,
        cacheControl: "3600",
        upsert: false,
      });
      if (error) throw new Error(error.message);
      const { data } = supabase.storage.from("study-images").getPublicUrl(objectPath);
      if (!data.publicUrl) throw new Error(tr("Could not get the uploaded image URL."));
      onImageUrlChange(data.publicUrl);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : tr("Image upload failed."));
    } finally {
      setUploading(false);
      onUploadStateChange(false);
    }
  }

  return <div className="space-y-3">
    <div>
      <p className="mb-2 block font-medium">{tr("Upload image from computer")}</p>
      <label htmlFor={imageInputId} aria-disabled={disabled || uploading}
        className={`inline-flex cursor-pointer items-center rounded-lg border border-indigo-600 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 focus-within:ring-2 focus-within:ring-indigo-400 ${(disabled || uploading) ? "pointer-events-none opacity-50" : ""}`}>
        {tr("Choose file")}
      </label>
      <input id={imageInputId}
        type="file" accept="image/jpeg,image/png,image/webp,image/gif"
        disabled={disabled || uploading}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void uploadImage(file);
        }}
        className="sr-only"
      />
    </div>
    <p className="text-xs text-slate-500">{tr("JPG, PNG, WebP or GIF · maximum 10 MB. Uploaded images have public URLs.")}</p>
    {uploading && <p role="status" className="text-sm font-medium text-indigo-700">{tr("Uploading image...")}</p>}
    {uploadError && <p role="alert" className="text-sm text-red-700">{uploadError}</p>}
    <label className="block font-medium">{tr("Or paste a public HTTPS image URL")}
      <input type="url" disabled={disabled || uploading} value={imageUrl}
        onChange={event => onImageUrlChange(event.target.value)}
        placeholder="https://example.com/image.jpg"
        className="mt-2 w-full rounded-lg border p-3" />
    </label>
    {imageUrl && <div className="rounded-lg border bg-slate-50 p-3">
      <p className="mb-2 text-sm font-medium">{tr("Image preview")}</p>
      {/* A broken preview means the URL may not be publicly accessible. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imageUrl} alt={tr("Study image preview")} className="max-h-72 w-full rounded object-contain" />
    </div>}
  </div>;
}

export default function EditStudyClient() {
  const tr = useEditorTranslation();
  const { language } = useLanguage();
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const studyId = params.id;
  const [draft, setDraft] = useState<StudyDraft | null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  function trackUpload(isUploading: boolean) {
    setUploadingCount(count => Math.max(0, count + (isUploading ? 1 : -1)));
  }
  const [hasSessions, setHasSessions] = useState(false);
  const [originalQuestionIds, setOriginalQuestionIds] = useState<string[]>([]);
  const [collapsedIds, setCollapsedIds] = useState<string[]>([]);
  const [studySearch, setStudySearch] = useState("");
  const dragSourceId = useRef<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [versions, setVersions] = useState<StudyVersion[]>([]);
  const [versionBusy, setVersionBusy] = useState(false);
  const [studyLocked, setStudyLocked] = useState(false);
  const [formatVersion, setFormatVersion] = useState<number>(CURRENT_STUDY_FORMAT);
  const [formatNotice, setFormatNotice] = useState<StudyUpgradeResult | null>(null);
  const [futureFormat, setFutureFormat] = useState(false);
  const savedNavigation = useRef(false);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [recoveryAvailable, setRecoveryAvailable] = useState(false);
  const [recoveryStatus, setRecoveryStatus] = useState<"idle" | "saved" | "error">("idle");
  const [recoverySavedAt, setRecoverySavedAt] = useState<string | null>(null);

  // Each browser backup belongs to one signed-in leader AND one study.
  // This is a local recovery copy, never a substitute for saving to Supabase.
  useEffect(() => {
    let cancelled = false;
    setRecoveryKey(null);
    setRecoveryAvailable(false);
    void supabase.auth.getSession().then(({ data, error }) => {
      if (cancelled || error || !data.session?.user) return;
      const key = `${EDIT_RECOVERY_PREFIX}${data.session.user.id}:${studyId}`;
      setRecoveryKey(key);
      try {
        const raw = localStorage.getItem(key);
        setRecoveryAvailable(Boolean(raw));
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<EditRecoverySnapshot>;
          setRecoverySavedAt(typeof parsed.savedAt === "string" ? parsed.savedAt : null);
        }
      } catch {
        // If browser storage is blocked, the editor still works normally.
        setRecoveryStatus("error");
      }
    });
    return () => { cancelled = true; };
  }, [studyId]);

  // Debounced backup of unsaved edits; existing recovery is never silently
  // replaced before the leader chooses Restore or Discard.
  useEffect(() => {
    if (!dirty || !draft || !recoveryKey || recoveryAvailable || saving || hasSessions || studyLocked) return;
    setRecoveryStatus("idle");
    const timer = window.setTimeout(() => {
      try {
        const savedAt = new Date().toISOString();
        localStorage.setItem(recoveryKey, JSON.stringify({ savedAt, draft } satisfies EditRecoverySnapshot));
        setRecoveryStatus("saved");
        setRecoverySavedAt(savedAt);
      } catch {
        setRecoveryStatus("error");
      }
    }, 850);
    return () => window.clearTimeout(timer);
  }, [dirty, draft, recoveryKey, recoveryAvailable, saving, hasSessions, studyLocked]);

  function restoreRecovery() {
    if (!recoveryKey || !draft || saving || hasSessions || studyLocked) return;
    if (!window.confirm(language === "ro"
      ? "Înlocuiești modificările nesalvate cu copia din acest browser? Versiunea din Supabase nu se modifică până când salvezi."
      : "Replace unsaved edits with this browser recovery copy? The Supabase version stays unchanged until you save.")) return;
    try {
      const raw = localStorage.getItem(recoveryKey);
      if (!raw) { setRecoveryAvailable(false); return; }
      const parsed = JSON.parse(raw) as Partial<EditRecoverySnapshot>;
      const saved = parsed.draft;
      if (!saved || typeof saved.title !== "string" ||
          !Array.isArray(saved.questions) || !Array.isArray(saved.blocks) ||
          !saved.questions.every(q => q && typeof q.id === "string" && typeof q.text === "string") ||
          !saved.blocks.every(b => b && typeof b.id === "string" && typeof b.type === "string")) {
        throw new Error("Invalid recovery copy");
      }
      setDraft(upgradeLegacyDraft(saved));
      setCollapsedIds([]);
      setRecoveryAvailable(false);
      setDirty(true);
      setRecoveryStatus("saved");
      setRecoverySavedAt(typeof parsed.savedAt === "string" ? parsed.savedAt : null);
      setMessage(language === "ro"
        ? "Copia a fost încărcată în editor. Salvează în Supabase când ești pregătit."
        : "Recovery copy loaded into the editor. Save to Supabase when ready.");
    } catch {
      setMessage(language === "ro"
        ? "Copia locală nu a putut fi recuperată. Studiul curent nu a fost modificat."
        : "Could not open the local copy. The current study was not changed.");
    }
  }

  function discardRecovery() {
    if (!recoveryKey || saving) return;
    if (!window.confirm(language === "ro"
      ? "Ștergi copia de recuperare din acest browser? Studiul salvat în Supabase nu va fi afectat."
      : "Discard this browser recovery copy? The study saved in Supabase will not be affected.")) return;
    try {
      localStorage.removeItem(recoveryKey);
      setRecoveryAvailable(false);
      setRecoverySavedAt(null);
      setRecoveryStatus("idle");
    } catch { setRecoveryStatus("error"); }
  }

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty && !savedNavigation.current) { event.preventDefault(); event.returnValue = ""; }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  function markChanged() { setDirty(true); setRecoveryStatus("idle"); setMessage(""); }
  const history = useStudyHistory(draft, setDraft,
    !saving && !hasSessions && !studyLocked && !futureFormat,
    () => { markChanged(); });

  // Keep native text-field Undo/Redo intact; shortcuts apply to block/layout changes
  // only when focus is outside an editable field.
  useEffect(() => {
    const onHistoryKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "z") return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (event.shiftKey ? history.canRedo : history.canUndo) {
        event.preventDefault();
        if (event.shiftKey) history.redo(); else history.undo();
      }
    };
    window.addEventListener("keydown", onHistoryKey);
    return () => window.removeEventListener("keydown", onHistoryKey);
  }, [history]);

  function toggleCollapsed(id: string) {
    setCollapsedIds(old => old.includes(id) ? old.filter(item => item !== id) : [...old, id]);
  }
  function reorderBlocks(sourceId: string, targetId: string) {
    if (saving || hasSessions || sourceId === targetId) return;
    setDraft(old => {
      if (!old) return old;
      const blocks = [...old.blocks];
      const from = blocks.findIndex(b => b.id === sourceId);
      const to = blocks.findIndex(b => b.id === targetId);
      if (from < 0 || to < 0) return old;
      const [moved] = blocks.splice(from, 1);
      blocks.splice(to, 0, moved);
      return { ...old, blocks };
    });
    markChanged();
  }
  function duplicateBlock(id: string) {
    if (saving || hasSessions) return;
    const newId = crypto.randomUUID();
    setDraft(old => {
      if (!old) return old;
      const index = old.blocks.findIndex(b => b.id === id);
      if (index < 0) return old;
      const source = old.blocks[index];
      const copy: ContentBlock = { ...source, id: newId };
      const blocks = [...old.blocks];
      blocks.splice(index + 1, 0, copy);
      if (source.type !== "question") return { ...old, blocks };
      const question = old.questions.find(q => q.id === id);
      if (!question) return old;
      const copiedQuestion: StudyQuestion = {
        ...question, id: newId,
        table_config: question.table_config ? JSON.parse(JSON.stringify(question.table_config)) : null,
        supplements: question.supplements.map(item => ({ ...item, id: crypto.randomUUID(), localId: crypto.randomUUID() })),
      };
      return { ...old, blocks, questions: [...old.questions, copiedQuestion] };
    });
    markChanged();
  }

  useEffect(() => {
    let active = true;
    async function load() {
      // This RPC is atomic: authorization, snapshot, conversion and version bump
      // succeed or fail together. Sessions and locked studies are never rewritten.
      const upgrade = await supabase.rpc("upgrade_study_template", { p_study_id: studyId });
      if (!active) return;
      if (upgrade.error) {
        setMessage((language === "ro" ? "Verificarea compatibilității a eșuat: " : "Compatibility check failed: ") + upgrade.error.message);
        return;
      }
      const upgradeResult = upgrade.data as StudyUpgradeResult;
      setFormatNotice(upgradeResult);
      const [study, questionResult, blockResult, sessionResult] = await Promise.all([
        supabase.from("studies").select("title,passage,description,leader_notes,intro_slide,is_locked,format_version").eq("id", studyId).single(),
        supabase.from("study_questions").select("id,question_number,question_text,leader_notes,table_config").eq("study_id", studyId).order("question_number"),
        supabase.from("study_content_blocks").select("id,block_type,sort_order,question_id,content").eq("study_id", studyId).order("sort_order"),
        supabase.from("study_sessions").select("id").eq("study_id", studyId).limit(1),
      ]);
      if (!active) return;
      const failure = study.error || questionResult.error || blockResult.error || sessionResult.error;
      if (failure || !study.data) { setMessage(failure?.message ?? "Study not found."); return; }
      const questionRows = questionResult.data ?? [];
      const questionIds = questionRows.map(q => q.id);
      const itemResult = questionIds.length
        ? await supabase.from("study_question_items").select("id,question_id,item_type,content,sort_order").in("question_id", questionIds).order("sort_order")
        : { data: [], error: null };
      if (!active) return;
      if (itemResult.error) { setMessage(itemResult.error.message); return; }
      const keysResult = questionIds.length
        ? await supabase.from("study_question_mc_keys").select("question_id,correct_answers").in("question_id", questionIds)
        : { data: [], error: null };
      if (keysResult.error) { setMessage(keysResult.error.message); return; }
      const correctByQuestion = new Map((keysResult.data ?? []).map(key => [key.question_id, key.correct_answers as number[]]));
      const answerByQuestion = new Map((blockResult.data ?? []).filter(block => block.block_type === "question" && block.question_id)
        .map(block => [block.question_id as string, (block.content ?? {}) as Record<string, unknown>]));
      const questions: StudyQuestion[] = questionRows.map(q => ({
        id: q.id, text: q.question_text, leader_notes: q.leader_notes ?? "",
        choiceMode: (answerByQuestion.get(q.id)?.choiceMode === "single" || answerByQuestion.get(q.id)?.choiceMode === "multiple") ? answerByQuestion.get(q.id)!.choiceMode as ChoiceMode : "text",
        choiceOptions: Array.isArray(answerByQuestion.get(q.id)?.choiceOptions) ? (answerByQuestion.get(q.id)!.choiceOptions as unknown[]).filter((option): option is string => typeof option === "string") : [],
        correctAnswers: correctByQuestion.get(q.id) ?? [],
        table_config: q.table_config ?? null,
        supplements: (itemResult.data ?? []).filter(i => i.question_id === q.id).map(i => ({
          id: i.id, localId: i.id, item_type: i.item_type as SupplementItem["item_type"], content: i.content,
        })),
      }));
      const stored = blockResult.data ?? [];
      const blocks: ContentBlock[] = stored.length
        ? stored.map(b => {
          const content = (b.content ?? {}) as Record<string, unknown>;
          return {
            id: b.block_type === "question" ? (b.question_id ?? b.id) : b.id,
            type: b.block_type as ContentBlock["type"],
            title: typeof content.title === "string" ? content.title : "",
            body: typeof content.body === "string" ? content.body : "",
            imageUrl: typeof content.imageUrl === "string" ? content.imageUrl : "",
            background: typeof content.background === "string" ? content.background : undefined,
            textColor: typeof content.textColor === "string" ? content.textColor : undefined,
            textAlign: content.textAlign as PresentationContent["textAlign"],
            fontSize: content.fontSize as PresentationContent["fontSize"],
            bold: content.bold === true,
            italic: content.italic === true,
            backgroundImage: typeof content.backgroundImage === "string" ? content.backgroundImage : "",
            backgroundOverlay: typeof content.backgroundOverlay === "number" ? content.backgroundOverlay : 35,
            imageX: typeof content.imageX === "number" ? content.imageX : undefined,
            imageY: typeof content.imageY === "number" ? content.imageY : undefined,
            imageZoom: typeof content.imageZoom === "number" ? content.imageZoom : undefined,
            backgroundFit: content.backgroundFit as PresentationContent["backgroundFit"],
            slideTexts: Array.isArray(content.slideTexts) ? content.slideTexts as PresentationContent["slideTexts"] : undefined,
            textLayout: content.textLayout === "independent" ? "independent" : "grouped",
            textX: typeof content.textX === "number" ? content.textX : undefined,
            textY: typeof content.textY === "number" ? content.textY : undefined,
            textWidth: typeof content.textWidth === "number" ? content.textWidth : undefined,
            immersive: content.immersive === true,
            leaderNotes: typeof content.leaderNotes === "string" ? content.leaderNotes : "",
            pollOptions: Array.isArray(content.pollOptions) ? content.pollOptions.filter((v): v is string => typeof v === "string") : undefined,
          };
        })
        : questionRows.map(q => newBlock("question", q.id));
      setDraft(upgradeLegacyDraft({
        title: study.data.title, passage: study.data.passage ?? "",
        description: study.data.description ?? "", leader_notes: study.data.leader_notes ?? "", introSlide: (study.data.intro_slide ?? null) as PresentationContent | null,
        questions, blocks,
      }));
      setFormatVersion(study.data.format_version ?? 1);
      setFutureFormat((study.data.format_version ?? 1) > CURRENT_STUDY_FORMAT);
      setStudyLocked(study.data.is_locked === true);
      setOriginalQuestionIds(questionIds);
      setHasSessions((sessionResult.data?.length ?? 0) > 0);
      setMessage("");
    }
    void load();
    return () => { active = false; };
  }, [studyId]);

  async function loadVersions() {
    const { data, error } = await supabase.from("study_versions")
      .select("id,created_at,snapshot").eq("study_id", studyId)
      .order("created_at", { ascending: false }).limit(30);
    if (error) setMessage(error.message);
    else setVersions((data ?? []) as StudyVersion[]);
  }

  function loadVersion(version: StudyVersion) {
    if (studyLocked || hasSessions || futureFormat || saving) return;
    if (!window.confirm(language === "ro"
      ? "Încarci această versiune în editor? Modificările nesalvate vor fi înlocuite. Versiunea curentă din baza de date nu se schimbă până când apeși Salvează."
      : "Load this version into the editor? Unsaved edits will be replaced. The database is unchanged until you click Save.")) return;
    const saved = version.snapshot;
    if (!saved || !Array.isArray(saved.questions) || !Array.isArray(saved.blocks)) {
      setMessage(language === "ro" ? "Versiune invalidă." : "Invalid version data.");
      return;
    }
    setDraft(upgradeLegacyDraft(saved));
    setDirty(true);
    setMessage(language === "ro" ? "Versiunea a fost încărcată. Apasă Salvează pentru a o restaura." : "Version loaded. Click Save to restore it.");
  }

  function updateIntroSlide(change: Partial<PresentationContent>) {
    setDraft(old => old ? { ...old, introSlide: { ...(old.introSlide ?? {}), ...change } } : old);
    markChanged();
  }
  function updateField(field: "title" | "passage" | "description" | "leader_notes", value: string) {
    setDraft(old => old ? { ...old, [field]: value } : old);
    markChanged();
  }
  function updateQuestion(id: string, change: Partial<StudyQuestion>) {
    setDraft(old => old ? { ...old, questions: old.questions.map(q => q.id === id ? { ...q, ...change } : q) } : old);
    markChanged();
  }
  function addBlock(type: ContentBlock["type"]) {
    setDraft(old => {
      if (!old) return old;
      if (type === "question") {
        const question = emptyQuestion();
        return { ...old, questions: [...old.questions, question], blocks: [...old.blocks, newBlock(type, question.id)] };
      }
      return { ...old, blocks: [...old.blocks, newBlock(type)] };
    });
    markChanged();
  }
  function removeBlock(id: string) {
    setDraft(old => old && old.blocks.length > 0 ? {
      ...old, blocks: old.blocks.filter(b => b.id !== id), questions: old.questions.filter(q => q.id !== id),
    } : old);
    markChanged();
  }
  function moveBlock(index: number, offset: number) {
    setDraft(old => {
      if (!old || index + offset < 0 || index + offset >= old.blocks.length) return old;
      const blocks = [...old.blocks];
      [blocks[index], blocks[index + offset]] = [blocks[index + offset], blocks[index]];
      return { ...old, blocks };
    });
    markChanged();
  }
  function moveBlockTo(id: string, destination: number) {
    setDraft(old => {
      if (!old || destination < 1 || destination > old.blocks.length) return old;
      const blocks = [...old.blocks];
      const from = blocks.findIndex(block => block.id === id);
      if (from < 0 || from === destination - 1) return old;
      const [moved] = blocks.splice(from, 1);
      blocks.splice(destination - 1, 0, moved);
      return { ...old, blocks };
    });
    markChanged();
  }
  function jumpToBlock(id: string) {
    setCollapsedIds(current => current.filter(value => value !== id));
    window.requestAnimationFrame(() => window.requestAnimationFrame(() =>
      document.getElementById(`editor-block-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" })
    ));
  }
  function updateBlock(id: string, change: Partial<ContentBlock>) {
    setDraft(old => old ? { ...old, blocks: old.blocks.map(b => b.id === id ? { ...b, ...change } : b) } : old);
    markChanged();
  }

  async function saveChanges() {
    if (!draft || saving || hasSessions || studyLocked || futureFormat || formatVersion < CURRENT_STUDY_FORMAT || uploadingCount > 0) return;
    if (!draft.title.trim()) { setMessage(tr("Please enter a study title.")); return; }
    if (!draft.blocks.length) { setMessage(tr("Add at least one content block.")); return; }
    if (draft.questions.some(q => !q.text.trim())) { setMessage(tr("Please complete all questions.")); return; }
    for (const b of draft.blocks) {
      if (b.type === "slide" && !(b.backgroundImage?.trim() || (Array.isArray(b.slideTexts) ? b.slideTexts.some(section => section.text.trim()) : (b.title.trim() || b.body.trim())))) { setMessage(tr("Each slide needs a title or text.")); return; }
      if (b.type === "poll" && (!b.title.trim() || !Array.isArray(b.pollOptions) || b.pollOptions.length < 2 || b.pollOptions.length > 8 || b.pollOptions.some(o => !o.trim()) || new Set(b.pollOptions.map(o => o.trim().toLowerCase())).size !== b.pollOptions.length)) { setMessage(language === "ro" ? "Completează întrebarea și 2–8 variante distincte pentru sondaj." : "Complete the poll question and 2–8 distinct options."); return; }
      if (b.type === "text" && !b.body.trim()) { setMessage(tr("Each text section needs content.")); return; }
      if (b.type === "image") {
        try { if (new URL(b.imageUrl).protocol !== "https:") throw new Error(); }
        catch { setMessage(tr("Each image needs a valid public HTTPS URL.")); return; }
      }
    }
    for (const q of draft.questions) {
      if ((q.choiceMode ?? "text") !== "text" && ((q.choiceOptions ?? []).length < 2 || (q.choiceOptions ?? []).length > 8 || (q.choiceOptions ?? []).some(option => !option.trim()))) {
        setMessage(language === "ro" ? "Completează între 2 și 8 variante de răspuns." : "Complete 2–8 answer choices."); return;
      }
      if (q.choiceMode === "single" && (q.correctAnswers ?? []).length > 1) {
        setMessage(language === "ro" ? "Alege cel mult un răspuns corect." : "Choose at most one correct answer."); return;
      }
      const tableError = validateQuestionTable(q.table_config);
      if (tableError) { setMessage(tableError); return; }
      const supplementError = validateSupplementItems(q.supplements);
      if (supplementError) { setMessage(supplementError); return; }
    }
    setSaving(true);
    setMessage(tr("Saving changes..."));
    try {
      const { data: sessions, error: sessionError } = await supabase.from("study_sessions").select("id").eq("study_id", studyId).limit(1);
      if (sessionError) throw new Error(sessionError.message);
      if (sessions?.length) { setHasSessions(true); throw new Error(tr("This study now has a session and cannot be edited.")); }
      // Capture the current database state BEFORE any multi-step save writes.
      // If the snapshot fails, do not risk an unprotected partial save.
      const { error: versionError } = await supabase.rpc("save_study_version", { p_study_id: studyId });
      if (versionError) throw new Error(versionError.message);
      const orderedQuestions = draft.blocks.filter(b => b.type === "question")
        .map(b => draft.questions.find(q => q.id === b.id)).filter((q): q is StudyQuestion => Boolean(q));
      const { data: existingNums, error: numsError } = await supabase.from("study_questions").select("question_number").eq("study_id", studyId);
      if (numsError) throw new Error(numsError.message);
      const maxNum = Math.max(0, ...(existingNums ?? []).map(q => q.question_number));
      // Move retained question numbers out of the way before reordering.
      for (let i = 0; i < orderedQuestions.length; i++) {
        const q = orderedQuestions[i];
        if (!originalQuestionIds.includes(q.id)) continue;
        const { error } = await supabase.from("study_questions")
          .update({ question_number: maxNum + i + 1 }).eq("id", q.id).eq("study_id", studyId);
        if (error) throw new Error(error.message);
      }
      // Clear blocks before deleting removed questions. No sessions exist for this study.
      const { error: clearError } = await supabase.from("study_content_blocks").delete().eq("study_id", studyId);
      if (clearError) throw new Error(clearError.message);
      const keptIds = new Set(orderedQuestions.map(q => q.id));
      for (const id of originalQuestionIds) {
        if (keptIds.has(id)) continue;
        const { error } = await supabase.from("study_questions").delete().eq("id", id).eq("study_id", studyId);
        if (error) throw new Error(error.message);
      }
      for (let i = 0; i < orderedQuestions.length; i++) {
        const q = orderedQuestions[i];
        const values = {
          question_number: i + 1, question_text: q.text.trim(),
          leader_notes: q.leader_notes.trim() || null, table_config: normalizeQuestionTable(q.table_config),
        };
        if (originalQuestionIds.includes(q.id)) {
          const { error } = await supabase.from("study_questions").update(values).eq("id", q.id).eq("study_id", studyId);
          if (error) throw new Error(error.message);
        } else {
          const { error } = await supabase.from("study_questions").insert({ id: q.id, study_id: studyId, ...values });
          if (error) throw new Error(error.message);
        }
        const { data: existingItems, error: lookupError } = await supabase.from("study_question_items").select("id").eq("question_id", q.id);
        if (lookupError) throw new Error(lookupError.message);
        const retainedItems = new Set(q.supplements.map(s => s.id).filter(Boolean));
        for (const item of existingItems ?? []) {
          if (retainedItems.has(item.id)) continue;
          const { error } = await supabase.from("study_question_items").delete().eq("id", item.id);
          if (error) throw new Error(error.message);
        }
        for (let j = 0; j < q.supplements.length; j++) {
          const item = q.supplements[j];
          const itemValues = { item_type: item.item_type, content: item.content.trim(), sort_order: j };
          if ((existingItems ?? []).some(e => e.id === item.id)) {
            const { error } = await supabase.from("study_question_items").update(itemValues).eq("id", item.id);
            if (error) throw new Error(error.message);
          } else {
            const { error } = await supabase.from("study_question_items").insert({ question_id: q.id, ...itemValues });
            if (error) throw new Error(error.message);
          }
        }
      }
      // Correct-answer keys are saved in a leader-only table, NEVER in
      // study_content_blocks.content (which is sent to participants).
      for (const q of orderedQuestions) {
        if (q.choiceMode && q.choiceMode !== "text" && (q.correctAnswers ?? []).length) {
          const { error: keyError } = await supabase.from("study_question_mc_keys")
            .upsert({ question_id: q.id, correct_answers: q.correctAnswers }, { onConflict: "question_id" });
          if (keyError) throw new Error("Could not save answer key: " + keyError.message);
        } else {
          const { error: keyError } = await supabase.from("study_question_mc_keys").delete().eq("question_id", q.id);
          if (keyError) throw new Error("Could not clear answer key: " + keyError.message);
        }
      }
      const blockRows = draft.blocks.map((b, sort_order) => ({
        study_id: studyId, block_type: b.type, sort_order,
        question_id: b.type === "question" ? b.id : null,
        content: b.type === "question" ? (() => { const q = draft.questions.find(q => q.id === b.id); return { choiceMode: q?.choiceMode ?? "text", choiceOptions: q?.choiceOptions ?? [] }; })() : { title: b.title.trim(), body: b.body.trim(), imageUrl: b.imageUrl.trim(), background: b.background, textColor: b.textColor, textAlign: b.textAlign, fontSize: b.fontSize, bold: b.bold, italic: b.italic, backgroundImage: b.backgroundImage, backgroundOverlay: b.backgroundOverlay, imageX: b.imageX, imageY: b.imageY, imageZoom: b.imageZoom, backgroundFit: b.backgroundFit, slideTexts: b.slideTexts, textLayout: b.textLayout, textX: b.textX, textY: b.textY, textWidth: b.textWidth, immersive: b.immersive, leaderNotes: b.leaderNotes?.trim() || "", pollOptions: b.type === "poll" ? b.pollOptions?.map(o => o.trim()) : undefined },
      }));
      const { error: blockError } = await supabase.from("study_content_blocks").insert(blockRows);
      if (blockError) throw new Error(blockError.message);
      const { error: studyError } = await supabase.from("studies").update({
        title: draft.title.trim(), passage: draft.passage.trim() || null,
        description: draft.description.trim() || null, leader_notes: draft.leader_notes.trim() || null, intro_slide: draft.introSlide,
      }).eq("id", studyId);
      if (studyError) throw new Error(studyError.message);
      // Remove the browser backup only after the entire cloud save succeeds.
      // A failure earlier in this multi-step save retains the recovery copy.
      if (recoveryKey) {
        try { localStorage.removeItem(recoveryKey); } catch { /* Safe to leave a stale recovery copy. */ }
      }
      setRecoveryAvailable(false);
      setRecoveryStatus("idle");
      savedNavigation.current = true;
      setDirty(false);
      router.push("/host/dashboard");
      router.refresh();
    } catch (e) {
      setMessage((e instanceof Error ? e.message : tr("Save failed.")) + " " + tr("Some changes may already have been saved. Review the study before retrying."));
    } finally { setSaving(false); }
  }

  const formatStatus = formatNotice?.status;
  const needsUpdate = formatVersion < CURRENT_STUDY_FORMAT ||
    (draft?.blocks.some(block => block.type === "text") ?? false);

  if (!draft) return <main className="p-8 text-center">{message || tr("Loading study editor...")}</main>;
  return <><main className="min-h-screen bg-slate-50 text-slate-900">
    <div className="mx-auto max-w-3xl px-4 pb-36 pt-8 sm:px-6 sm:py-10">
      <h1 className="mb-2 text-3xl font-bold">{tr("Edit Bible Study")}</h1>
      <div className="sticky top-2 z-40 mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-300 bg-indigo-50/95 p-2 shadow-md backdrop-blur-sm sm:top-4" role="group" aria-label={language === "ro" ? "Istoricul modificărilor" : "Edit history"}>
        <details className="relative order-first sm:order-none">
          <summary className="flex min-h-11 cursor-pointer items-center rounded-lg border border-indigo-600 bg-white px-3 py-2 text-sm font-semibold text-indigo-800">{language === "ro" ? "☷ Cuprins" : "☷ Outline"} ({draft.blocks.length})</summary>
          <nav aria-label={language === "ro" ? "Cuprinsul studiului" : "Study outline"} className="absolute left-0 top-full z-[65] mt-2 max-h-[60dvh] w-[min(85vw,360px)] space-y-1 overflow-y-auto rounded-xl border border-indigo-200 bg-white p-2 shadow-2xl">
            {draft.blocks.map((item, index) => {
              const question = item.type === "question" ? draft.questions.find(q => q.id === item.id) : null;
              const title = question?.text || (item.type === "slide" ? (item?.slideTexts?.find(section => section.text?.trim())?.text?.trim() || item?.title?.trim() || item?.body?.trim() || (item?.backgroundImage ? (language === "ro" ? "Imagine fără text" : "Image-only slide") : "")) : item.title) || item.type;
              return <button key={item.id} type="button" onClick={event => { jumpToBlock(item.id); event.currentTarget.closest("details")?.removeAttribute("open"); }} className="block w-full truncate rounded-lg px-3 py-2 text-left text-sm text-slate-800 hover:bg-indigo-50" title={title}>{index + 1}. {title.slice(0, 100)}</button>;
            })}
          </nav>
        </details>
        <button type="button" disabled={!history.canUndo} onClick={history.undo} className="min-h-11 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600">↶ {language === "ro" ? "Anulează" : "Undo"}</button>
        <button type="button" disabled={!history.canRedo} onClick={history.redo} className="min-h-11 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600">↷ {language === "ro" ? "Refă" : "Redo"}</button>
        <a href="#study-editor-blocks" className="min-h-11 rounded-lg border border-indigo-600 bg-white px-4 py-2 text-sm font-semibold text-indigo-800 sm:hidden">{language === "ro" ? "Salt la blocuri ↓" : "Jump to blocks ↓"}</a>
        <span className="hidden text-xs text-slate-600 sm:inline">{language === "ro" ? "Istoric doar pentru această sesiune de editare" : "History for this editing session only"}</span>
      </div>
      {recoveryAvailable && <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
        <p className="font-semibold">{language === "ro" ? "Copie de recuperare disponibilă" : "Recovery copy available"}</p>
        <p className="mt-1 text-sm">{language === "ro"
          ? "Există modificări nesalvate pentru acest studiu în browser. Restaurarea nu modifică studiul din Supabase până când apeși Salvează."
          : "This browser has unsaved edits for this study. Restoring them will not change the Supabase study until you click Save."}
          {recoverySavedAt && <span className="ml-1">({new Date(recoverySavedAt).toLocaleString("en-GB")})</span>}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={saving || hasSessions || studyLocked || futureFormat} onClick={restoreRecovery} className="rounded-lg bg-amber-800 px-3 py-2 text-sm font-medium text-white disabled:opacity-40">{language === "ro" ? "Recuperează modificările" : "Restore edits"}</button>
          <button type="button" disabled={saving} onClick={discardRecovery} className="rounded-lg border border-amber-500 px-3 py-2 text-sm font-medium disabled:opacity-40">{language === "ro" ? "Șterge copia" : "Discard copy"}</button>
        </div>
      </div>}
      {dirty && !recoveryAvailable && <p role="status" className={`mb-4 text-xs ${recoveryStatus === "error" ? "text-red-700" : "text-slate-600"}`}>
        {recoveryStatus === "saved"
          ? (language === "ro" ? "Copie locală actualizată · Modificările nu sunt încă salvate în Supabase." : "Local recovery copy updated · Changes not yet saved to Supabase.")
          : recoveryStatus === "error"
            ? (language === "ro" ? "Copia locală nu a putut fi salvată. Salvează în Supabase înainte de a închide pagina." : "Could not save local recovery copy. Save to Supabase before leaving.")
            : (language === "ro" ? "Modificări nesalvate în Supabase." : "Unsaved changes in Supabase.")}
      </p>}
      <p className="mb-8 text-slate-600">{tr("Combine questions, slides, images, and text in any order.")}</p>
      <details className="group rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-5 marker:hidden [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span className="block text-lg font-semibold text-slate-900">{tr("Study Introduction")}</span>
            <span className="mt-1 block truncate text-sm text-slate-500">{draft.title.trim() || "Title, Bible passage, description and leader notes"}</span>
          </span>
          <span className="shrink-0 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow-sm group-open:hidden">{tr("Expand ▾")}</span>
          <span className="hidden shrink-0 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow-sm group-open:inline">{tr("Collapse ▴")}</span>
        </summary>
        <div className="space-y-6 border-t border-slate-200 px-6 py-6">
          <label className="block font-medium">{tr("Study Title")} <span className="text-sm font-normal text-slate-500">{tr("(required)")}</span><input disabled={studyLocked || hasSessions || futureFormat} value={draft.title} onChange={e => updateField("title", e.target.value)} placeholder={tr("e.g. Trusting God in Difficult Times")} className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3" /></label>
          <label className="block font-medium">{tr("Bible Passage")} <span className="text-sm font-normal text-slate-500">{tr("(optional · one or more references)")}</span><input disabled={studyLocked || hasSessions || futureFormat} value={draft.passage} onChange={e => updateField("passage", e.target.value)} placeholder={tr("e.g. Psalm 11:1–7, Romans 8:31–39 (or leave blank)")} className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3" /></label>
          <label className="block font-medium">{tr("Study Description")}<textarea disabled={studyLocked || hasSessions || futureFormat} value={draft.description} onChange={e => updateField("description", e.target.value)} rows={3} placeholder={tr("What is the main purpose of this study?")} className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3" /></label>
          <details className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
            <summary className="cursor-pointer font-semibold text-indigo-900">{language === "ro" ? "Slide de bun venit (opțional)" : "Welcome introduction slide (optional)"}</summary>
            <label className="mt-3 flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={!!draft.introSlide} disabled={saving || hasSessions || studyLocked || futureFormat}
                onChange={event => { setDraft(old => old ? { ...old, introSlide: event.target.checked ? { background: "#0f172a", textColor: "#ffffff", textAlign: "center", backgroundOverlay: 35 } : null } : old); markChanged(); }} />
              {language === "ro" ? "Arată slide-ul de bun venit participanților" : "Show a welcome slide when participants join"}
            </label>
            {draft.introSlide && <div className="mt-4 space-y-3">
              <p className="text-sm text-slate-600">{language === "ro" ? "Titlul, pasajul și descrierea sunt preluate automat din introducerea studiului. Notițele leaderului rămân private." : "Title, passage and description come from the study introduction. Leader notes remain private."}</p>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.introSlide.showPassage !== false} disabled={saving || hasSessions || studyLocked || futureFormat} onChange={e => updateIntroSlide({ showPassage: e.target.checked })} />{language === "ro" ? "Arată pasajul biblic" : "Show Bible passage"}</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.introSlide.showDescription !== false} disabled={saving || hasSessions || studyLocked || futureFormat} onChange={e => updateIntroSlide({ showDescription: e.target.checked })} />{language === "ro" ? "Arată descrierea" : "Show description"}</label>
              <PresentationStyleEditor type="slide" value={{ ...draft.introSlide, title: draft.title, body: [draft.introSlide.showPassage === false ? "" : draft.passage, draft.introSlide.showDescription === false ? "" : draft.description].filter(Boolean).join("\n") }}
                onChange={updateIntroSlide} disabled={saving || hasSessions || studyLocked || futureFormat} onUploadStateChange={trackUpload} />
            </div>}
          </details>
          <details className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <summary className="cursor-pointer select-none font-medium text-slate-800">{tr("General Leader Notes")} <span className="text-sm font-normal text-slate-500">{tr("(private · optional)")}</span>{draft.leader_notes.trim() && <span className="ml-2 text-xs font-semibold text-indigo-700">{tr("Notes added")}</span>}</summary>
            <label className="mt-4 block text-sm font-medium" htmlFor="general-leader-notes">{tr("Notes for the study leader")}</label>
            <textarea id="general-leader-notes" disabled={studyLocked || hasSessions || futureFormat} value={draft.leader_notes} onChange={e => updateField("leader_notes", e.target.value)} rows={6} placeholder={tr("Introduction, main themes, discussion transitions, and conclusion...")} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3" />
            <p className="mt-1 text-sm text-slate-500">{tr("These notes are private and are not shown to participants.")}</p>
          </details>
        </div>
      </details>
      {formatStatus === "upgraded" && <p role="status" className="mt-5 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-900">{language === "ro" ? `Format actualizat automat la v${CURRENT_STUDY_FORMAT}. O copie a versiunii anterioare a fost salvată în Istoricul versiunilor.` : `Study automatically updated to format v${CURRENT_STUDY_FORMAT}. The previous version was saved in Version history.`}</p>}
      {futureFormat && <p role="alert" className="mt-5 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900">{language === "ro" ? "Studiul a fost creat cu un format mai nou decât suportă această versiune a aplicației. Actualizează aplicația înainte de editare." : "This study uses a newer format than this app supports. Update the app before editing."}</p>}
      {needsUpdate && !futureFormat && <p role="status" className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">{formatStatus === "has_sessions" ? (language === "ro" ? "Acest studiu are sesiuni salvate. Formatul său vechi rămâne neschimbat pentru a proteja istoricul; creează o copie nouă dacă dorești să-l actualizezi." : "This study has saved sessions. Its old format stays unchanged to protect history; make a fresh copy if you need to update it.") : formatStatus === "locked" ? (language === "ro" ? "Deblochează studiul din dashboard pentru a permite actualizarea automată a formatului." : "Unlock this study in the dashboard to allow automatic format updates.") : (language === "ro" ? "Acest studiu necesită o actualizare a formatului înainte de editare." : "This study needs a format update before editing.")}</p>}
      {studyLocked && <p className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">{language === "ro" ? "Acest studiu este blocat. Deblochează-l din Leader Dashboard înainte de editare." : "This study is locked. Unlock it in Leader Dashboard before editing."}</p>}
      <details className="mt-5 rounded-xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer font-semibold">{language === "ro" ? "Istoricul versiunilor" : "Version history"}</summary>
        <p className="mt-2 text-sm text-slate-600">{language === "ro" ? "Înaintea fiecărei salvări se păstrează o copie a studiului. Restaurarea încarcă versiunea în editor, fără să schimbe imediat baza de date." : "Each save preserves a copy of the previous study. Restoring loads it into the editor without immediately changing the database."}</p>
        <button type="button" disabled={versionBusy} onClick={() => { setVersionBusy(true); void loadVersions().finally(() => setVersionBusy(false)); }} className="mt-3 rounded-lg border border-indigo-500 px-3 py-2 text-sm text-indigo-700 disabled:opacity-50">{language === "ro" ? "Arată versiunile" : "Show versions"}</button>
        <div className="mt-3 space-y-2">
          {versions.map(version => <div key={version.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
            <span className="text-sm">{new Date(version.created_at).toLocaleString("en-GB", {day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false})}</span>
            <button type="button" disabled={saving || hasSessions || studyLocked || futureFormat} onClick={() => loadVersion(version)} className="rounded border border-indigo-400 px-3 py-1 text-sm text-indigo-700 disabled:opacity-40">{language === "ro" ? "Încarcă versiunea" : "Load version"}</button>
          </div>)}
        </div>
      </details>
      {hasSessions && <p className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">{tr("This study already has sessions and cannot be edited.")}</p>}
      <section className="mt-8 space-y-4">
        <h2 className="text-2xl font-semibold">{tr("Study Content")}</h2>
        <p className="text-sm text-amber-800 rounded-lg border border-amber-200 bg-amber-50 p-3">{tr("Drag the ⠿ handle to reorder blocks, or use the ↑ ↓ buttons. Duplicate and collapse blocks to organize longer studies.")}</p>
        {dirty && <p role="status" className="text-sm font-medium text-amber-800">{tr("Unsaved changes — remember to save before leaving.")}</p>}
        {draft.blocks.length > 0 && <section className="rounded-xl border border-indigo-200 bg-white p-3 shadow-sm" aria-label={language === "ro" ? "Caută în studiu" : "Search within study"}>
          <label htmlFor="study-content-search" className="mb-1 block text-sm font-semibold text-slate-800">{language === "ro" ? "Caută în studiu" : "Search within study"}</label>
          <input id="study-content-search" type="search" value={studySearch} onChange={event => setStudySearch(event.target.value)} placeholder={language === "ro" ? "Caută întrebări, slide-uri, referințe, notițe…" : "Search questions, slides, references, notes…"}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          {studySearch.trim() && (() => {
            const query = studySearch.trim().toLocaleLowerCase();
            const matches = draft.blocks.map((block, index) => {
              const question = block.type === "question" ? draft.questions.find(q => q.id === block.id) : null;
              const title = question?.text || (block.type === "slide" ? (block?.slideTexts?.find(section => section.text?.trim())?.text?.trim() || block?.title?.trim() || block?.body?.trim() || (block?.backgroundImage ? (language === "ro" ? "Imagine fără text" : "Image-only slide") : "")) : block.title) || (block.type === "question" ? (language === "ro" ? "Întrebare" : "Question") : block.type);
              const searchable = [title, block.body, block.leaderNotes, question?.leader_notes,
                question?.supplements ? JSON.stringify(question.supplements) : "",
                question?.table_config ? JSON.stringify(question.table_config) : "",
                question?.choiceOptions?.join(" ")].filter(Boolean).join(" ").toLocaleLowerCase();
              return searchable.includes(query) ? { block, index, title } : null;
            }).filter((result): result is NonNullable<typeof result> => result !== null);
            return <div className="mt-2 space-y-2">
              <p className="text-xs text-slate-600">{matches.length} {language === "ro" ? "rezultate" : "matches"}</p>
              {matches.length > 0 && <div className="flex max-h-52 flex-col gap-1 overflow-y-auto">
                {matches.map(result => <button key={result.block.id} type="button" title={result.title} onClick={() => jumpToBlock(result.block.id)}
                  className="rounded-lg border border-indigo-100 bg-indigo-50 px-3 py-2 text-left text-sm text-indigo-900 hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600">
                  <span className="font-semibold">{result.index + 1}.</span> {result.title.slice(0, 110)}
                </button>)}
              </div>}
            </div>;
          })()}
        </section>}
        {draft.blocks.length > 0 && <details open className="rounded-xl border border-indigo-100 bg-indigo-50 p-3">
          <summary id="study-editor-blocks" className="cursor-pointer text-sm font-semibold text-indigo-900">{language === "ro" ? "Cuprins · Salt la bloc" : "Outline · Jump to block"} ({draft.blocks.length})</summary>
          <nav aria-label={language === "ro" ? "Cuprinsul studiului" : "Study outline"} className="mt-3 flex max-h-44 flex-wrap gap-2 overflow-y-auto">
            {draft.blocks.map((item, index) => {
              const question = item.type === "question" ? draft.questions.find(q => q.id === item.id) : null;
              const title = question?.text || (item.type === "slide" ? (item?.slideTexts?.find(section => section.text?.trim())?.text?.trim() || item?.title?.trim() || item?.body?.trim() || (item?.backgroundImage ? (language === "ro" ? "Imagine fără text" : "Image-only slide") : "")) : item.title) || (item.type === "question" ? (language === "ro" ? "Întrebare" : "Question") : item.type === "poll" ? (language === "ro" ? "Sondaj" : "Poll") : item.type);
              return <button key={item.id} type="button" onClick={() => jumpToBlock(item.id)} title={title}
                className="max-w-full truncate rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs font-medium text-indigo-800 hover:bg-indigo-100">{index + 1}. {title.slice(0, 40)}</button>;
            })}
          </nav>
        </details>}
        {draft.blocks.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-8 text-center">
        <p className="font-medium text-slate-800">{tr("No content blocks yet")}</p>
        <p className="mt-1 text-sm text-slate-500">{tr("Start your study with whichever type you prefer using the buttons below.")}</p>
      </div>}
      {draft.blocks.length > 0 && <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setCollapsedIds([])} className="rounded-lg border border-indigo-600 bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">{language === "ro" ? "Extinde toate" : "Expand all"}</button>
          <button type="button" onClick={() => setCollapsedIds(draft.blocks.map(block => block.id))} className="rounded-lg border border-indigo-600 bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">{language === "ro" ? "Restrânge toate" : "Collapse all"}</button>
        </div>}
        {draft.blocks.map((block, index) => {
          const q = block.type === "question" ? draft.questions.find(item => item.id === block.id) : undefined;
          const questionNumber = draft.blocks.slice(0, index + 1).filter(item => item.type === "question").length;
          return <div key={block.id} id={`editor-block-${block.id}`}
            onDragOver={event => { if (dragSourceId.current && !hasSessions && !saving) { event.preventDefault(); setDragOverId(block.id); } }}
            onDrop={event => { event.preventDefault(); if (dragSourceId.current) reorderBlocks(dragSourceId.current, block.id); dragSourceId.current = null; setDragOverId(null); }}
            onDragLeave={() => setDragOverId(current => current === block.id ? null : current)}
            className={`scroll-mt-24 rounded-2xl border bg-white p-5 shadow-sm space-y-3 ${dragOverId === block.id ? "border-indigo-500 ring-2 ring-indigo-200" : "border-slate-200"}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <strong className="capitalize">{index + 1}. {block.type === "question" ? `${tr("Question")} ${questionNumber}` : block.type === "poll" ? (language === "ro" ? "Sondaj" : "Poll") : tr(block.type)}</strong>
              <div className="flex flex-wrap gap-2 text-sm">
                <span draggable={!saving && !hasSessions && !studyLocked}
                  onDragStart={event => { dragSourceId.current = block.id; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", block.id); }}
                  onDragEnd={() => { dragSourceId.current = null; setDragOverId(null); }}
                  title={tr("Drag to reorder")} aria-label={tr("Drag to reorder")}
                  className={`select-none rounded border px-3 py-2 min-h-11 ${saving || hasSessions ? "cursor-not-allowed opacity-40" : "cursor-grab active:cursor-grabbing"}`}>{tr("⠿ Drag")}</span>
                <button type="button" onClick={() => toggleCollapsed(block.id)} className="min-h-11 rounded-lg border border-indigo-600 bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">{collapsedIds.includes(block.id) ? tr("Expand") : tr("Collapse")}</button>
                <button type="button" disabled={saving || hasSessions || studyLocked || futureFormat} onClick={() => duplicateBlock(block.id)} className="min-h-11 rounded border px-3 py-2 disabled:opacity-30">{tr("Duplicate")}</button>
                <button type="button" disabled={saving || hasSessions || studyLocked || futureFormat || index === 0} onClick={() => moveBlock(index, -1)} className="min-h-11 rounded border px-3 py-2 disabled:opacity-30" aria-label={tr("Move up")}>↑</button>
                <button type="button" disabled={saving || hasSessions || studyLocked || futureFormat || index === draft.blocks.length - 1} onClick={() => moveBlock(index, 1)} className="min-h-11 rounded border px-3 py-2 disabled:opacity-30" aria-label={tr("Move down")}>↓</button>
                <label className="inline-flex items-center gap-1 min-h-11 rounded border bg-white px-2 py-2 text-xs font-medium text-slate-700">
                  {language === "ro" ? "Mută la" : "Move to"}
                  <select aria-label={language === "ro" ? "Poziția blocului" : "Block position"}
                    value={index + 1} disabled={saving || hasSessions || studyLocked || futureFormat}
                    onChange={event => moveBlockTo(block.id, Number(event.target.value))}
                    className="rounded border bg-white p-1 text-sm">
                    {draft.blocks.map((_, position) => <option key={position} value={position + 1}>{position + 1}</option>)}
                  </select>
                </label>
                <button type="button" disabled={saving || hasSessions || studyLocked || futureFormat} onClick={() => removeBlock(block.id)} className="min-h-11 rounded border border-red-300 px-3 py-2 text-red-700 disabled:opacity-30">{tr("Remove")}</button>
              </div>
            </div>
            {!collapsedIds.includes(block.id) && <div className="space-y-3">
            {q && <>
              <textarea disabled={saving || hasSessions || studyLocked || futureFormat} value={q.text} onChange={e => updateQuestion(q.id, { text: e.target.value })} placeholder={tr("Enter your discussion question...")} rows={3} className="w-full rounded-lg border border-slate-300 px-4 py-3" />              <QuestionChoiceEditor value={{ choiceMode: q.choiceMode ?? "text", choiceOptions: q.choiceOptions ?? [], correctAnswers: q.correctAnswers ?? [] }}
                onChange={change => updateQuestion(q.id, change)} disabled={saving || hasSessions || studyLocked || futureFormat} ro={language === "ro"} />
              <details className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <summary className="cursor-pointer text-sm font-medium text-slate-800">{language === "ro" ? "Conținut suplimentar" : "Supplementary content"}</summary>
                <div className="mt-3"><QuestionSupplementBuilder value={q.supplements} onChange={value => updateQuestion(q.id, { supplements: value })} disabled={saving || hasSessions || studyLocked || futureFormat} /></div>
              </details>

              <details className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <summary className="cursor-pointer text-sm font-medium text-slate-800">{language === "ro" ? "Tabel de completat" : "Fillable table"}</summary>
                <div className="mt-3"><QuestionTableBuilder value={q.table_config} onChange={value => updateQuestion(q.id, { table_config: value })} disabled={saving || hasSessions || studyLocked || futureFormat} /></div>
              </details>
              <details className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <summary className="cursor-pointer select-none text-sm font-medium text-slate-700">{tr("Leader Notes")} <span className="font-normal text-slate-500">{tr("(private · optional)")}</span>{q.leader_notes.trim() && <span className="ml-2 text-xs font-semibold text-indigo-700">{tr("Notes added")}</span>}</summary>
                <label className="mt-3 block text-sm font-medium" htmlFor={`leader-notes-${q.id}`}>{tr("Notes for this question")}</label>
                <textarea id={`leader-notes-${q.id}`} disabled={saving || hasSessions || studyLocked || futureFormat} value={q.leader_notes} onChange={e => updateQuestion(q.id, { leader_notes: e.target.value })} rows={4} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3" />
              </details>
            </>}
            {block.type === "poll" && <PollEditor title={block.title} options={block.pollOptions ?? ["", ""]} disabled={saving || hasSessions || studyLocked || futureFormat} onChange={change => updateBlock(block.id, change)} />}
            {block.type === "slide" && <SlideTextEditor value={block} onChange={change => updateBlock(block.id, change)} disabled={saving || hasSessions || studyLocked || futureFormat} />}
            {block.type === "text" && <>
              <label className="block font-medium">{tr("Section title (optional)")}<input disabled={saving || hasSessions || studyLocked || futureFormat} value={block.title} onChange={e => updateBlock(block.id, { title: e.target.value })} className="mt-2 w-full rounded-lg border p-3" /></label>
              <label className="block font-medium">{tr("Text / Bible passage")}<textarea disabled={saving || hasSessions || studyLocked || futureFormat} value={block.body} onChange={e => updateBlock(block.id, { body: e.target.value })} rows={5} className="mt-2 w-full rounded-lg border p-3" /></label>
            </>}
            {block.type === "image" && <>
              <label className="block font-medium">{tr("Caption (optional)")}<input disabled={saving || hasSessions || studyLocked || futureFormat} value={block.title} onChange={e => updateBlock(block.id, { title: e.target.value })} className="mt-2 w-full rounded-lg border p-3" /></label>
              <StudyImageUploader
                imageUrl={block.imageUrl}
                onImageUrlChange={url => updateBlock(block.id, { imageUrl: url })}
                disabled={saving || hasSessions || studyLocked || futureFormat}
                onUploadStateChange={trackUpload}
              />
            </>}
            {block.type !== "question" && block.type !== "poll" && <PresentationStyleEditor value={block} onChange={change => updateBlock(block.id, change)} disabled={saving || hasSessions || studyLocked || futureFormat} type={block.type} onUploadStateChange={trackUpload} />}
            </div>}
          </div>;
        })}
        <div className="hidden flex-wrap gap-2 sm:flex">
          {(["question", "slide", "poll"] as const).map(type => <button key={type} type="button" disabled={saving || hasSessions || studyLocked || futureFormat} onClick={() => addBlock(type)} className="rounded-lg border border-indigo-600 px-4 py-2 font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">{type === "poll" ? (language === "ro" ? "+ Adaugă sondaj" : "+ Add poll") : `+ ${tr("Add")} ${tr(type)}`}</button>)}
        </div>
      </section>
      <div className="mt-10 flex flex-wrap items-center gap-4">
        <button type="button" disabled={saving} onClick={() => { if (!dirty || window.confirm(tr("Discard unsaved changes and leave the editor?"))) router.push("/host/dashboard"); }} className="rounded-lg bg-indigo-600 px-7 py-3 font-medium text-white disabled:opacity-50">{tr("Back to Dashboard")}</button>
        <button type="button" disabled={saving} onClick={() => setPreviewOpen(true)} className="rounded-lg border border-indigo-600 bg-white px-7 py-3 font-medium text-indigo-700 hover:bg-indigo-50">{tr("Preview Study")}</button>
        <button type="button" disabled={saving || hasSessions || studyLocked || futureFormat || formatVersion < CURRENT_STUDY_FORMAT || uploadingCount > 0} onClick={() => void saveChanges()} className="rounded-lg bg-emerald-600 px-7 py-3 font-medium text-white disabled:opacity-50">{saving ? tr("Saving...") : tr("Save to Supabase")}</button>
        
      </div>
      {message && <p role="status" className="mt-4 font-medium text-indigo-700">{message}</p>}

    </div>
      {/* Mobile-only editing toolbar. The desktop editor keeps its original controls. */}
      <nav aria-label={language === "ro" ? "Instrumente rapide pentru studiu" : "Study quick tools"}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-indigo-200 bg-white/95 px-3 pt-2 shadow-[0_-8px_24px_rgba(15,23,42,0.12)] backdrop-blur-md sm:hidden"
        style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}>
        <div className="mx-auto max-w-3xl space-y-2">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <span className="shrink-0">{language === "ro" ? "Salt la:" : "Jump to:"}</span>
            <select aria-label={language === "ro" ? "Alege blocul" : "Select a block"}
              defaultValue="" key={draft.blocks.map(b => b.id).join(":")}
              onChange={event => {
                const targetId = event.target.value;
                if (targetId) jumpToBlock(targetId);
                event.target.value = "";
              }}
              className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-800">
              <option value="">{language === "ro" ? `Cuprins (${draft.blocks.length} blocuri)` : `Outline (${draft.blocks.length} blocks)`}</option>
              {draft.blocks.map((block, index) => {
                const question = block.type === "question" ? draft.questions.find(q => q.id === block.id) : null;
                const title = question?.text || (block.type === "slide" ? (block?.slideTexts?.find(section => section.text?.trim())?.text?.trim() || block?.title?.trim() || block?.body?.trim() || (block?.backgroundImage ? (language === "ro" ? "Imagine fără text" : "Image-only slide") : "")) : block.title) || (block.type === "question" ? (language === "ro" ? "Întrebare" : "Question") : block.type === "poll" ? (language === "ro" ? "Sondaj" : "Poll") : block.type);
                return <option key={block.id} value={block.id}>{index + 1}. {title.slice(0, 60)}</option>;
              })}
            </select>
            <button type="button" className="shrink-0 rounded-lg border border-indigo-600 bg-indigo-600 px-2 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-40"
              disabled={draft.blocks.length === 0}
              onClick={() => setCollapsedIds(current => current.length === draft.blocks.length ? [] : draft.blocks.map(b => b.id))}>
              {collapsedIds.length === draft.blocks.length && draft.blocks.length > 0
                ? (language === "ro" ? "Extinde" : "Expand")
                : (language === "ro" ? "Restrânge" : "Collapse")}
            </button>
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {(["question", "slide", "poll"] as const).map(type => (
              <button key={type} type="button" disabled={saving || hasSessions || studyLocked || futureFormat || formatVersion < CURRENT_STUDY_FORMAT || uploadingCount > 0} onClick={() => addBlock(type)}
                className="rounded-lg bg-indigo-50 px-1 py-2 text-xs font-semibold text-indigo-800 ring-1 ring-inset ring-indigo-200 disabled:opacity-40">
                <span aria-hidden="true">＋</span> {type === "question" ? (language === "ro" ? "Întrebare" : "Question")
                  : type === "slide" ? "Slide"
                  : (language === "ro" ? "Sondaj" : "Poll")}
              </button>
            ))}
          </div>
        </div>
      </nav>
  </main>{previewOpen && <StudyPreview draft={draft} onClose={() => setPreviewOpen(false)} />}</>;
}
