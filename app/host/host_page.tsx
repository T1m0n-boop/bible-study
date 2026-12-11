"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import PollEditor from "../../components/PollEditor";
import StudyPreview from "../../components/StudyPreview";
import { useLanguage } from "../../components/LanguageProvider";
import { useEditorTranslation } from "../../components/EditorTranslation";
import { useStudyHistory } from "../../components/useStudyHistory";
import { supabase } from "../../lib/supabase";
import { upgradeLegacyDraft } from "../../lib/studyFormat";
import QuestionTableBuilder, { type QuestionTableConfig, validateQuestionTable, normalizeQuestionTable } from "../../components/QuestionTableBuilder";
import { PresentationStyleEditor, SlideTextEditor, type PresentationContent } from "../../components/PresentationBlocks";
import QuestionChoiceEditor, { type ChoiceMode } from "../../components/QuestionChoiceEditor";
import QuestionSupplementBuilder, { type SupplementItem, validateSupplementItems } from "../../components/QuestionSupplementBuilder";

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
type StudyDraft = {
  title: string;
  passage: string;
  description: string;
  leader_notes: string;
  introSlide: PresentationContent | null;
  questions: StudyQuestion[];
  blocks: ContentBlock[];
};
const STORAGE_KEY = "bible-study-host-draft";
const RECOVERY_PREFIX = "bible-study-host-recovery-v1:";
type RecoverySnapshot = { savedAt: string; draft: StudyDraft };

function emptyQuestion(): StudyQuestion {
  return { id: crypto.randomUUID(), text: "", leader_notes: "", table_config: null, supplements: [], choiceMode: "text", choiceOptions: [], correctAnswers: [] };
}
function newBlock(type: ContentBlock["type"], id = crypto.randomUUID()): ContentBlock {
  return { id, type, title: "", body: "", imageUrl: "", immersive: type === "slide" ? true : undefined, pollOptions: type === "poll" ? ["", ""] : undefined };
}
function emptyDraft(): StudyDraft {
  // Start with no content. Leaders choose whether to begin with a question,
  // slide, text passage, or image.
  return { title: "", passage: "", description: "", leader_notes: "", introSlide: null, questions: [], blocks: [] };
}


type StarterTemplate = "blank" | "discussion" | "passage" | "poll";

// Starter templates are plain editor drafts. Nothing is written to Supabase until
// the leader explicitly saves the completed study.
function draftFromTemplate(template: StarterTemplate, language: "en" | "ro"): StudyDraft {
  const draft = emptyDraft();
  if (template === "blank") return draft;

  const ro = language === "ro";
  const addSlide = (title: string) => {
    draft.blocks.push({ ...newBlock("slide"), title });
  };
  const addQuestion = (text: string) => {
    const question = { ...emptyQuestion(), text };
    draft.questions.push(question);
    draft.blocks.push(newBlock("question", question.id));
  };

  if (template === "discussion") {
    addSlide(ro ? "Introducere" : "Introduction");
    addQuestion(ro ? "Ce vi se pare important la acest subiect?" : "What stands out to you about this topic?");
    addQuestion(ro ? "Ce ne învață Scriptura despre acest subiect?" : "What does Scripture teach us about this topic?");
    addQuestion(ro ? "Cum putem aplica ceea ce am discutat?" : "How can we apply what we discussed?");
    addSlide(ro ? "Concluzie și rugăciune" : "Conclusion and prayer");
  } else if (template === "passage") {
    addSlide(ro ? "Citirea pasajului" : "Reading the passage");
    addQuestion(ro ? "Ce observați în acest pasaj?" : "What do you observe in this passage?");
    addQuestion(ro ? "Care este mesajul central al pasajului?" : "What is the central message of the passage?");
    addQuestion(ro ? "Ce ne arată acest pasaj despre Dumnezeu și despre noi?" : "What does this passage reveal about God and about us?");
    addQuestion(ro ? "Cum putem pune în practică acest mesaj?" : "How can we put this message into practice?");
    addSlide(ro ? "Recapitulare" : "Recap");
  } else if (template === "poll") {
    addSlide(ro ? "Introducere" : "Introduction");
    draft.blocks.push(newBlock("poll"));
    addQuestion(ro ? "De ce ați ales acel răspuns?" : "Why did you choose that answer?");
    addSlide(ro ? "Concluzie" : "Conclusion");
  }
  return draft;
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

// Read-only preview uses the live editor state; no save or database request is needed.
export default function HostPage() {
  const tr = useEditorTranslation();
  const { language } = useLanguage();
  const [draft, setDraft] = useState<StudyDraft | null>(null);
  const [savedDraftAvailable, setSavedDraftAvailable] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [recoveryAvailable, setRecoveryAvailable] = useState(false);
  const [recoveryStatus, setRecoveryStatus] = useState<"idle" | "saved" | "error">("idle");
  const [recoverySavedAt, setRecoverySavedAt] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [collapsedIds, setCollapsedIds] = useState<string[]>([]);
  const [studySearch, setStudySearch] = useState("");
  const dragSourceId = useRef<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const savedNavigation = useRef(false);

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty && !savedNavigation.current) { event.preventDefault(); event.returnValue = ""; }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // Keep the recovery copy separate from the leader's explicit Save Draft action.
  // Use the signed-in account ID in the key so another account on the same
  // browser cannot accidentally see or restore this recovery draft.
  useEffect(() => {
    let cancelled = false;
    void supabase.auth.getSession().then(({ data, error }) => {
      if (cancelled || error || !data.session?.user) return;
      const key = `${RECOVERY_PREFIX}${data.session.user.id}`;
      setRecoveryKey(key);
      try { setRecoveryAvailable(Boolean(localStorage.getItem(key))); }
      catch { setRecoveryAvailable(false); }
    });
    return () => { cancelled = true; };
  }, []);

  // Best-effort browser backup after each edit. Do not mark the study as
  // saved in Supabase; only a successful cloud save clears the recovery copy.
  useEffect(() => {
    if (!dirty || !draft || !recoveryKey || recoveryAvailable || saving) return;
    setRecoveryStatus("idle");
    const timer = window.setTimeout(() => {
      try {
        const savedAt = new Date().toISOString();
        localStorage.setItem(recoveryKey, JSON.stringify({ savedAt, draft } satisfies RecoverySnapshot));
        setRecoveryStatus("saved");
        setRecoverySavedAt(savedAt);
      } catch {
        setRecoveryStatus("error");
      }
    }, 850);
    return () => window.clearTimeout(timer);
  }, [dirty, draft, recoveryKey, recoveryAvailable, saving]);

  function markChanged() { setDirty(true); setRecoveryStatus("idle"); setMessage(""); }
  const history = useStudyHistory(draft, setDraft,
    !saving,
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
    if (saving || sourceId === targetId) return;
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
    if (saving) return;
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

  function trackUpload(isUploading: boolean) {
    setUploadingCount(count => Math.max(0, count + (isUploading ? 1 : -1)));
  }

  // Opening Create Study always starts a blank study. A saved local draft may be
  // resumed explicitly, but is never loaded automatically into a new study.
  useEffect(() => {
    setDraft(emptyDraft());
    try { setSavedDraftAvailable(Boolean(localStorage.getItem(STORAGE_KEY))); }
    catch { setSavedDraftAvailable(false); }
  }, []);

  function resumeRecoveredDraft() {
    if (saving || !recoveryKey) return;
    if (dirty && !window.confirm(language === "ro"
      ? "Înlocuiești modificările nesalvate cu versiunea recuperată?"
      : "Replace current unsaved changes with the recovery copy?")) return;
    try {
      const raw = localStorage.getItem(recoveryKey);
      if (!raw) { setRecoveryAvailable(false); return; }
      const snapshot = JSON.parse(raw) as Partial<RecoverySnapshot>;
      const restored = snapshot.draft;
      if (!restored || !Array.isArray(restored.blocks) || !Array.isArray(restored.questions) ||
          typeof restored.title !== "string") throw new Error("Invalid recovery copy");
      const questions = restored.questions.map(q => ({
        ...q, id: q.id || crypto.randomUUID(), leader_notes: q.leader_notes ?? "",
        table_config: q.table_config ?? null,
        supplements: Array.isArray(q.supplements) ? q.supplements : [],
      }));
      setRecoveryAvailable(false);
      setDraft(upgradeLegacyDraft({ title: restored.title, passage: restored.passage ?? "",
        description: restored.description ?? "", leader_notes: restored.leader_notes ?? "", introSlide: restored.introSlide ?? null,
        questions, blocks: restored.blocks }));
      setCollapsedIds([]);
      setDirty(true);
      setRecoverySavedAt(snapshot.savedAt ?? null);
      setMessage(language === "ro"
        ? "Studiul a fost recuperat din acest browser. Salvează-l în Supabase când este gata."
        : "Study recovered from this browser. Save it to Supabase when ready.");
    } catch {
      setMessage(language === "ro"
        ? "Copia de recuperare nu poate fi deschisă. Studiul curent a rămas neschimbat."
        : "The recovery copy could not be opened. Your current study is unchanged.");
    }
  }

  function discardRecoveredDraft() {
    if (!recoveryKey) return;
    if (!window.confirm(language === "ro"
      ? "Ștergi copia de recuperare din acest browser? Studiul curent nu va fi afectat."
      : "Discard the browser recovery copy? The current study will not be changed.")) return;
    try {
      localStorage.removeItem(recoveryKey);
      setRecoveryAvailable(false);
      setRecoveryStatus("idle");
      setRecoverySavedAt(null);
    } catch { setRecoveryStatus("error"); }
  }

  function resumeSavedDraft() {
    if (saving) return;
    if (dirty && !window.confirm("Replace the current unsaved study with your saved draft?")) return;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) { setSavedDraftAvailable(false); setMessage("No saved draft found."); return; }
      const parsed = JSON.parse(saved) as Partial<StudyDraft>;
      if (!parsed || !Array.isArray(parsed.questions)) throw new Error("Invalid draft format");
      const questions = parsed.questions.map(q => ({
        ...q,
        id: q.id || crypto.randomUUID(),
        leader_notes: q.leader_notes ?? "",
        table_config: q.table_config ?? null,
        supplements: Array.isArray(q.supplements)
          ? q.supplements.map(s => ({ ...s, localId: s.localId || crypto.randomUUID() }))
          : [],
      }));
      setDraft(upgradeLegacyDraft({
        title: parsed.title ?? "", passage: parsed.passage ?? "",
        description: parsed.description ?? "", leader_notes: parsed.leader_notes ?? "", introSlide: parsed.introSlide ?? null,
        questions,
        blocks: Array.isArray(parsed.blocks) ? parsed.blocks : questions.map(q => newBlock("question", q.id)),
      }));
      setCollapsedIds([]);
      setDirty(false);
      setMessage("Saved draft restored. You can continue editing it.");
    } catch {
      setMessage("The saved draft could not be opened. Your current study was left unchanged.");
    }
  }

  function useStarterTemplate(template: StarterTemplate) {
    if (saving || uploadingCount > 0) return;
    const hasContent = Boolean(draft && (
      draft.title.trim() || draft.passage.trim() || draft.description.trim() ||
      draft.leader_notes.trim() || draft.blocks.length || draft.questions.length
    ));
    if (hasContent && !window.confirm(language === "ro"
      ? "Înlocuiești studiul curent cu acest model? Modificările nesalvate vor fi pierdute."
      : "Replace the current study with this template? Unsaved edits will be lost.")) return;
    setDraft(draftFromTemplate(template, language === "ro" ? "ro" : "en"));
    setCollapsedIds([]);
    setDirty(template !== "blank");
    setMessage(template === "blank" ? "" : (language === "ro"
      ? "Model încărcat. Poți modifica toate întrebările și blocurile înainte de salvare."
      : "Template loaded. You can edit every question and block before saving."));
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
    setDraft(old => old ? {
      ...old,
      blocks: old.blocks.filter(b => b.id !== id),
      questions: old.questions.filter(q => q.id !== id),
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
  function validateDraft(value: StudyDraft): string | null {
    if (!value.title.trim()) return tr("Please enter a study title.");
    if (!value.blocks.length) return tr("Add at least one content block.");
    if (value.questions.some(q => !q.text.trim())) return tr("Please fill in all discussion questions.");
    for (const block of value.blocks) {
      if (block.type === "slide" && !(block.backgroundImage?.trim() || (Array.isArray(block.slideTexts) ? block.slideTexts.some(section => section.text.trim()) : (block.title.trim() || block.body.trim())))) return tr("Each slide needs a title or text.");
      if (block.type === "poll" && (!block.title.trim() || !Array.isArray(block.pollOptions) || block.pollOptions.length < 2 || block.pollOptions.length > 8 || block.pollOptions.some(o => !o.trim()) || new Set(block.pollOptions.map(o => o.trim().toLowerCase())).size !== block.pollOptions.length)) return language === "ro" ? "Completează întrebarea și 2–8 variante distincte pentru sondaj." : "Complete the poll question and provide 2–8 distinct answers.";
      if (block.type === "text" && !block.body.trim()) return tr("Each text section needs content.");
      if (block.type === "image") {
        try { const url = new URL(block.imageUrl); if (url.protocol !== "https:") return tr("Images need a public HTTPS URL."); }
        catch { return tr("Images need a valid public HTTPS URL."); }
      }
    }
    for (let i = 0; i < value.questions.length; i++) {
      const question = value.questions[i];
      if ((question.choiceMode ?? "text") !== "text" && ((question.choiceOptions ?? []).length < 2 || (question.choiceOptions ?? []).length > 8 || (question.choiceOptions ?? []).some(option => !option.trim())))
        return language === "ro" ? "Fiecare întrebare cu variante necesită 2–8 variante completate." : "Multiple-choice questions need 2–8 nonempty answers.";
      if (question.choiceMode === "single" && (question.correctAnswers ?? []).length > 1)
        return language === "ro" ? "Alege cel mult un răspuns corect." : "Choose at most one correct answer.";
      const tableError = validateQuestionTable(value.questions[i].table_config);
      if (tableError) return `${tr("Question")} ${i + 1}: ${tableError}`;
      const supplementError = validateSupplementItems(value.questions[i].supplements);
      if (supplementError) return `${tr("Question")} ${i + 1}: ${supplementError}`;
    }
    return null;
  }
  function saveDraft() {
    if (!draft) return;
    const validationError = validateDraft(draft);
    if (validationError) { setMessage(validationError); return; }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    // The explicit draft is now the latest local copy; avoid two restore prompts.
    if (recoveryKey) {
      try { localStorage.removeItem(recoveryKey); } catch { /* The manual draft is still saved. */ }
    }
    setRecoveryAvailable(false);
    setRecoveryStatus("idle");
    setSavedDraftAvailable(true);
    setDirty(false);
    setMessage(tr("Draft saved successfully in this browser!"));
  }
  async function saveToSupabase() {
    if (!draft || saving || uploadingCount > 0) return;
    const validationError = validateDraft(draft);
    if (validationError) { setMessage(validationError); return; }
    setSaving(true);
    setMessage(tr("Saving study to Supabase..."));
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user) throw new Error(tr("Please sign in before saving your study."));
      const { data: study, error: studyError } = await supabase.from("studies").insert({
        title: draft.title.trim(),
        passage: draft.passage.trim() || null,
        description: draft.description.trim(),
        leader_notes: draft.leader_notes.trim() || null,
        intro_slide: draft.introSlide,
      }).select("id").single();
      if (studyError || !study) throw new Error("Could not save study: " + (studyError?.message ?? tr("Unknown error")));
      // Questions keep their own numbering; non-question blocks do not consume question numbers.
      const orderedQuestions = draft.blocks.filter(b => b.type === "question")
        .map(b => draft.questions.find(q => q.id === b.id))
        .filter((q): q is StudyQuestion => Boolean(q));
      const questionRows = orderedQuestions.map((q, index) => ({
        study_id: study.id,
        question_number: index + 1,
        question_text: q.text.trim(),
        leader_notes: q.leader_notes.trim() || null,
        table_config: normalizeQuestionTable(q.table_config),
      }));
      let savedQuestions: { id: string; question_number: number }[] = [];
      if (questionRows.length) {
        const result = await supabase.from("study_questions").insert(questionRows).select("id, question_number");
        if (result.error || !result.data) throw new Error("Study created, but questions could not be saved: " + (result.error?.message ?? "No question IDs returned"));
        savedQuestions = result.data;
      }
      const idByNumber = new Map(savedQuestions.map(q => [q.question_number, q.id]));
      const itemRows = orderedQuestions.flatMap((q, index) => {
        const questionId = idByNumber.get(index + 1);
        if (!questionId) throw new Error(`Missing saved question ${index + 1}.`);
        return q.supplements.map((item, order) => ({ question_id: questionId, item_type: item.item_type, content: item.content.trim(), sort_order: order }));
      });
      if (itemRows.length) {
        const { error: itemError } = await supabase.from("study_question_items").insert(itemRows);
        if (itemError) throw new Error("Study created, but supplementary items could not be saved: " + itemError.message + ". Check the created study before retrying.");
      }
      // Save leader-only answer keys separately from participant-visible blocks.
      for (let i = 0; i < orderedQuestions.length; i++) {
        const q = orderedQuestions[i];
        if (!q.choiceMode || q.choiceMode === "text" || !(q.correctAnswers ?? []).length) continue;
        const questionId = idByNumber.get(i + 1);
        if (!questionId) throw new Error("Missing question for answer key.");
        const { error: keyError } = await supabase.from("study_question_mc_keys").insert({ question_id: questionId, correct_answers: q.correctAnswers });
        if (keyError) throw new Error("Could not save answer key: " + keyError.message);
      }
      let questionIndex = 0;
      const blockRows = draft.blocks.map((block, sort_order) => {
        const question_id = block.type === "question" ? idByNumber.get(++questionIndex) : null;
        return {
          study_id: study.id,
          block_type: block.type,
          sort_order,
          question_id: question_id ?? null,
          content: block.type === "question" ? (() => { const q = draft.questions.find(q => q.id === block.id); return { choiceMode: q?.choiceMode ?? "text", choiceOptions: q?.choiceOptions ?? [] }; })() : {
            title: block.title.trim(),
            body: block.body.trim(),
            imageUrl: block.imageUrl.trim(),
            background: block.background, textColor: block.textColor, textAlign: block.textAlign,
            fontSize: block.fontSize, bold: block.bold, italic: block.italic, backgroundImage: block.backgroundImage, backgroundOverlay: block.backgroundOverlay, imageX: block.imageX, imageY: block.imageY, imageZoom: block.imageZoom, backgroundFit: block.backgroundFit, slideTexts: block.slideTexts, textLayout: block.textLayout, textX: block.textX, textY: block.textY, textWidth: block.textWidth, immersive: block.immersive, leaderNotes: block.leaderNotes?.trim() || "", pollOptions: block.type === "poll" ? block.pollOptions?.map(o => o.trim()) : undefined,
          },
        };
      });
      const { error: blockError } = await supabase.from("study_content_blocks").insert(blockRows);
      if (blockError) throw new Error("Study created, but content blocks could not be saved: " + blockError.message + ". Check the created study before retrying.");
      // The completed study is in Supabase; do not leave it as a reusable new-study draft.
      localStorage.removeItem(STORAGE_KEY);
      if (recoveryKey) {
        try { localStorage.removeItem(recoveryKey); } catch { /* A stale local copy is harmless. */ }
      }
      setRecoveryAvailable(false);
      setRecoveryStatus("idle");
      setSavedDraftAvailable(false);
      setDirty(false);
      setMessage(tr("Study and ordered content saved successfully to Supabase!"));
    } catch (e) { setMessage(e instanceof Error ? e.message : tr("Could not save study.")); }
    finally { setSaving(false); }
  }

  if (!draft) return <main className="p-8 text-center">{tr("Loading study editor...")}</main>;
  return <><main className="min-h-screen bg-slate-50 text-slate-900">
    <div className="mx-auto max-w-3xl px-4 pb-36 pt-8 sm:px-6 sm:py-10">
      <h1 className="mb-2 text-3xl font-bold">{tr("Create a Bible Study")}</h1>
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
      {savedDraftAvailable && <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3">
        <p className="text-sm text-indigo-900">{tr("Starting a new blank study. An earlier draft is available if you want to continue it.")}</p>
        <button type="button" disabled={saving} onClick={resumeSavedDraft} className="rounded-lg border border-indigo-600 bg-white px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50">{tr("Resume Saved Draft")}</button>
      </div>}
      {recoveryAvailable && <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
        <p className="font-semibold text-amber-950">{language === "ro" ? "Copie de recuperare disponibilă" : "Recovery copy available"}</p>
        <p className="mt-1 text-sm text-amber-900">{language === "ro"
          ? "Am găsit modificări salvate automat în acest browser. Nu au fost încă salvate în Supabase."
          : "We found edits automatically backed up in this browser. They have not been saved to Supabase."}
          {recoverySavedAt && <span className="ml-1">({new Date(recoverySavedAt).toLocaleString("en-GB")})</span>}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={saving} onClick={resumeRecoveredDraft} className="rounded-lg bg-amber-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{language === "ro" ? "Recuperează studiul" : "Recover study"}</button>
          <button type="button" disabled={saving} onClick={discardRecoveredDraft} className="rounded-lg border border-amber-500 px-4 py-2 text-sm font-medium text-amber-900 disabled:opacity-50">{language === "ro" ? "Șterge copia" : "Discard copy"}</button>
        </div>
      </div>}
      {dirty && <p role="status" className={`mb-4 text-xs ${recoveryStatus === "error" ? "text-red-700" : "text-slate-600"}`}>
        {recoveryStatus === "saved"
          ? (language === "ro" ? "Copie locală actualizată · Studiul nu este încă salvat în Supabase." : "Local recovery copy updated · Study not yet saved to Supabase.")
          : recoveryStatus === "error"
            ? (language === "ro" ? "Nu am putut salva copia locală. Folosește Salvează ciorna sau salvează în Supabase." : "Could not save local recovery copy. Use Save Draft or save to Supabase.")
            : (language === "ro" ? "Modificări nesalvate în Supabase" : "Changes not saved to Supabase")}
      </p>}
      <p className="mb-8 text-slate-600">{tr("Combine questions, slides, images, and text in any order.")}</p>
      <details className="group mb-6 rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 sm:p-5 marker:hidden [&::-webkit-details-marker]:hidden" aria-label={language === "ro" ? "Extinde sau restrânge modelele de studiu" : "Expand or collapse study templates"}>
          <span className="min-w-0">
            <span className="block font-semibold text-slate-900">{language === "ro" ? "Începe cu un model (opțional)" : "Start with a template (optional)"}</span>
            <span className="mt-1 block text-sm text-slate-600">{language === "ro"
              ? "Alege o structură gata pregătită sau continuă cu studiul gol. Fiecare bloc poate fi modificat."
              : "Choose a starter structure or keep your study blank. Every block can be edited."}</span>
          </span>
          <span className="shrink-0 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow-sm group-open:hidden">{language === "ro" ? "Extinde ▾" : "Expand ▾"}</span>
          <span className="hidden shrink-0 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow-sm group-open:inline">{language === "ro" ? "Restrânge ▴" : "Collapse ▴"}</span>
        </summary>
        <div className="grid grid-cols-1 gap-2 border-t border-slate-200 p-4 sm:grid-cols-2 sm:p-5">
          {([
            ["blank", language === "ro" ? "Studiu gol" : "Blank study", language === "ro" ? "Începe de la zero" : "Start from scratch"],
            ["discussion", language === "ro" ? "Studiu de discuție" : "Discussion study", language === "ro" ? "Introducere, 3 întrebări, concluzie" : "Introduction, 3 questions, conclusion"],
            ["passage", language === "ro" ? "Studiu pe pasaj" : "Bible passage study", language === "ro" ? "Observare, interpretare, aplicare" : "Observation, interpretation, application"],
            ["poll", language === "ro" ? "Discuție cu sondaj" : "Poll and discussion", language === "ro" ? "Sondaj, întrebare și concluzie" : "Poll, question, conclusion"],
          ] as [StarterTemplate, string, string][]).map(([key, title, description]) => (
            <button type="button" key={key} disabled={saving || uploadingCount > 0} onClick={() => useStarterTemplate(key)}
              className="rounded-xl border border-slate-200 px-4 py-3 text-left hover:border-indigo-400 hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-50">
              <span className="block text-sm font-semibold text-slate-900">{title}</span>
              <span className="mt-1 block text-xs text-slate-600">{description}</span>
            </button>
          ))}
        </div>
      </details>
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
          <label className="block font-medium">{tr("Study Title")} <span className="text-sm font-normal text-slate-500">{tr("(required)")}</span><input value={draft.title} onChange={e => updateField("title", e.target.value)} placeholder={tr("e.g. Trusting God in Difficult Times")} className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3" /></label>
          <label className="block font-medium">{tr("Bible Passage")} <span className="text-sm font-normal text-slate-500">{tr("(optional · one or more references)")}</span><input value={draft.passage} onChange={e => updateField("passage", e.target.value)} placeholder={tr("e.g. Psalm 11:1–7, Romans 8:31–39 (or leave blank)")} className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3" /></label>
          <label className="block font-medium">{tr("Study Description")}<textarea value={draft.description} onChange={e => updateField("description", e.target.value)} rows={3} placeholder={tr("What is the main purpose of this study?")} className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3" /></label>
          <details className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
            <summary className="cursor-pointer font-semibold text-indigo-900">{language === "ro" ? "Slide de bun venit (opțional)" : "Welcome introduction slide (optional)"}</summary>
            <label className="mt-3 flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={!!draft.introSlide} disabled={saving}
                onChange={event => { setDraft(old => old ? { ...old, introSlide: event.target.checked ? { background: "#0f172a", textColor: "#ffffff", textAlign: "center", backgroundOverlay: 35 } : null } : old); markChanged(); }} />
              {language === "ro" ? "Arată slide-ul de bun venit participanților" : "Show a welcome slide when participants join"}
            </label>
            {draft.introSlide && <div className="mt-4 space-y-3">
              <p className="text-sm text-slate-600">{language === "ro" ? "Titlul, pasajul și descrierea sunt preluate automat din introducerea studiului. Notițele leaderului rămân private." : "Title, passage and description come from the study introduction. Leader notes remain private."}</p>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.introSlide.showPassage !== false} disabled={saving} onChange={e => updateIntroSlide({ showPassage: e.target.checked })} />{language === "ro" ? "Arată pasajul biblic" : "Show Bible passage"}</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.introSlide.showDescription !== false} disabled={saving} onChange={e => updateIntroSlide({ showDescription: e.target.checked })} />{language === "ro" ? "Arată descrierea" : "Show description"}</label>
              <PresentationStyleEditor type="slide" value={{ ...draft.introSlide, title: draft.title, body: [draft.introSlide.showPassage === false ? "" : draft.passage, draft.introSlide.showDescription === false ? "" : draft.description].filter(Boolean).join("\n") }}
                onChange={updateIntroSlide} disabled={saving} onUploadStateChange={trackUpload} />
            </div>}
          </details>
          <details className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <summary className="cursor-pointer select-none font-medium text-slate-800">{tr("General Leader Notes")} <span className="text-sm font-normal text-slate-500">{tr("(private · optional)")}</span>{draft.leader_notes.trim() && <span className="ml-2 text-xs font-semibold text-indigo-700">{tr("Notes added")}</span>}</summary>
            <label className="mt-4 block text-sm font-medium" htmlFor="general-leader-notes">{tr("Notes for the study leader")}</label>
            <textarea id="general-leader-notes" value={draft.leader_notes} onChange={e => updateField("leader_notes", e.target.value)} rows={6} placeholder={tr("Introduction, main themes, discussion transitions, and conclusion...")} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3" />
            <p className="mt-1 text-sm text-slate-500">{tr("These notes are private and are not shown to participants.")}</p>
          </details>
        </div>
      </details>
      <section className="mt-8 space-y-4">
        <h2 className="text-2xl font-semibold">{tr("Study Content")}</h2>
        <p className="text-sm text-amber-800 rounded-lg border border-amber-200 bg-amber-50 p-3">{tr("Drag the ⠿ handle to reorder blocks, or use ↑ ↓. Duplicate and collapse blocks to organize longer studies.")}</p>
        {dirty && <p role="status" className="text-sm font-medium text-amber-800">{tr("Unsaved changes — save a draft or save to Supabase before leaving.")}</p>}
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
            onDragOver={event => { if (dragSourceId.current && !saving) { event.preventDefault(); setDragOverId(block.id); } }}
            onDrop={event => { event.preventDefault(); if (dragSourceId.current) reorderBlocks(dragSourceId.current, block.id); dragSourceId.current = null; setDragOverId(null); }}
            onDragLeave={() => setDragOverId(current => current === block.id ? null : current)}
            className={`scroll-mt-24 rounded-2xl border bg-white p-5 shadow-sm space-y-3 ${dragOverId === block.id ? "border-indigo-500 ring-2 ring-indigo-200" : "border-slate-200"}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <strong className="capitalize">{index + 1}. {block.type === "question" ? `${tr("Question")} ${questionNumber}` : block.type === "poll" ? (language === "ro" ? "Sondaj" : "Poll") : tr(block.type)}</strong>
              <div className="flex flex-wrap gap-2 text-sm">
                <span draggable={!saving}
                  onDragStart={event => { dragSourceId.current = block.id; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", block.id); }}
                  onDragEnd={() => { dragSourceId.current = null; setDragOverId(null); }}
                  title={tr("Drag to reorder")} aria-label={tr("Drag to reorder")}
                  className={`select-none rounded border px-3 py-2 min-h-11 ${saving ? "cursor-not-allowed opacity-40" : "cursor-grab active:cursor-grabbing"}`}>{tr("⠿ Drag")}</span>
                <button type="button" onClick={() => toggleCollapsed(block.id)} className="min-h-11 rounded-lg border border-indigo-600 bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600">{collapsedIds.includes(block.id) ? tr("Expand") : tr("Collapse")}</button>
                <button type="button" disabled={saving} onClick={() => duplicateBlock(block.id)} className="min-h-11 rounded border px-3 py-2 disabled:opacity-30">{tr("Duplicate")}</button>
                <button type="button" disabled={saving || index === 0} onClick={() => moveBlock(index, -1)} className="min-h-11 rounded border px-3 py-2 disabled:opacity-30" aria-label={tr("Move up")}>↑</button>
                <button type="button" disabled={saving || index === draft.blocks.length - 1} onClick={() => moveBlock(index, 1)} className="min-h-11 rounded border px-3 py-2 disabled:opacity-30" aria-label={tr("Move down")}>↓</button>
                <label className="inline-flex items-center gap-1 min-h-11 rounded border bg-white px-2 py-2 text-xs font-medium text-slate-700">
                  {language === "ro" ? "Mută la" : "Move to"}
                  <select aria-label={language === "ro" ? "Poziția blocului" : "Block position"}
                    value={index + 1} disabled={saving}
                    onChange={event => moveBlockTo(block.id, Number(event.target.value))}
                    className="rounded border bg-white p-1 text-sm">
                    {draft.blocks.map((_, position) => <option key={position} value={position + 1}>{position + 1}</option>)}
                  </select>
                </label>
                <button type="button" disabled={saving} onClick={() => removeBlock(block.id)} className="min-h-11 rounded border border-red-300 px-3 py-2 text-red-700 disabled:opacity-30">{tr("Remove")}</button>
              </div>
            </div>
            {!collapsedIds.includes(block.id) && <div className="space-y-3">
            {q && <>
              <textarea disabled={saving} value={q.text} onChange={e => updateQuestion(q.id, { text: e.target.value })} placeholder={tr("Enter your discussion question...")} rows={3} className="w-full rounded-lg border border-slate-300 px-4 py-3" />              <QuestionChoiceEditor value={{ choiceMode: q.choiceMode ?? "text", choiceOptions: q.choiceOptions ?? [], correctAnswers: q.correctAnswers ?? [] }}
                onChange={change => updateQuestion(q.id, change)} disabled={saving} ro={language === "ro"} />
              <details className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <summary className="cursor-pointer text-sm font-medium text-slate-800">{language === "ro" ? "Conținut suplimentar" : "Supplementary content"}</summary>
                <div className="mt-3"><QuestionSupplementBuilder value={q.supplements} onChange={value => updateQuestion(q.id, { supplements: value })} disabled={saving} /></div>
              </details>

              <details className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <summary className="cursor-pointer text-sm font-medium text-slate-800">{language === "ro" ? "Tabel de completat" : "Fillable table"}</summary>
                <div className="mt-3"><QuestionTableBuilder value={q.table_config} onChange={value => updateQuestion(q.id, { table_config: value })} disabled={saving} /></div>
              </details>
              <details className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <summary className="cursor-pointer select-none text-sm font-medium text-slate-700">{tr("Leader Notes")} <span className="font-normal text-slate-500">{tr("(private · optional)")}</span>{q.leader_notes.trim() && <span className="ml-2 text-xs font-semibold text-indigo-700">{tr("Notes added")}</span>}</summary>
                <label className="mt-3 block text-sm font-medium" htmlFor={`leader-notes-${q.id}`}>{tr("Notes for this question")}</label>
                <textarea id={`leader-notes-${q.id}`} disabled={saving} value={q.leader_notes} onChange={e => updateQuestion(q.id, { leader_notes: e.target.value })} rows={4} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3" />
              </details>
            </>}
            {block.type === "poll" && <PollEditor title={block.title} options={block.pollOptions ?? ["", ""]} disabled={saving} onChange={change => updateBlock(block.id, change)} />}
            {block.type === "slide" && <SlideTextEditor value={block} onChange={change => updateBlock(block.id, change)} disabled={saving} />}
            {block.type === "text" && <>
              <label className="block font-medium">{tr("Section title (optional)")}<input disabled={saving} value={block.title} onChange={e => updateBlock(block.id, { title: e.target.value })} className="mt-2 w-full rounded-lg border p-3" /></label>
              <label className="block font-medium">{tr("Text / Bible passage")}<textarea disabled={saving} value={block.body} onChange={e => updateBlock(block.id, { body: e.target.value })} rows={5} className="mt-2 w-full rounded-lg border p-3" /></label>
            </>}
            {block.type === "image" && <>
              <label className="block font-medium">{tr("Caption (optional)")}<input disabled={saving} value={block.title} onChange={e => updateBlock(block.id, { title: e.target.value })} className="mt-2 w-full rounded-lg border p-3" /></label>
              <StudyImageUploader
                imageUrl={block.imageUrl}
                onImageUrlChange={url => updateBlock(block.id, { imageUrl: url })}
                disabled={saving}
                onUploadStateChange={trackUpload}
              />
            </>}
            {block.type !== "question" && block.type !== "poll" && <PresentationStyleEditor value={block} onChange={change => updateBlock(block.id, change)} disabled={saving} type={block.type} onUploadStateChange={trackUpload} />}
            </div>}
          </div>;
        })}
        <div className="hidden flex-wrap gap-2 sm:flex">
          {(["question", "slide", "poll"] as const).map(type => <button key={type} type="button" disabled={saving} onClick={() => addBlock(type)} className="rounded-lg border border-indigo-600 px-4 py-2 font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50">{type === "poll" ? (language === "ro" ? "+ Adaugă sondaj" : "+ Add poll") : `+ ${tr("Add")} ${tr(type)}`}</button>)}
        </div>
      </section>
      <div className="mt-10 flex flex-wrap items-center gap-4">
        <button type="button" disabled={saving} onClick={() => setPreviewOpen(true)} className="rounded-lg border border-indigo-600 bg-white px-7 py-3 font-medium text-indigo-700 hover:bg-indigo-50">{tr("Preview Study")}</button>
         <button type="button" disabled={saving} onClick={saveDraft} className="rounded-lg bg-indigo-600 px-7 py-3 font-medium text-white disabled:opacity-50">{tr("Save Draft")}</button>
        <button type="button" disabled={saving || uploadingCount > 0} onClick={() => void saveToSupabase()} className="rounded-lg bg-emerald-600 px-7 py-3 font-medium text-white disabled:opacity-50">{saving ? tr("Saving...") : tr("Save to Supabase")}</button>
        <Link href="/" onClick={event => { if (dirty && !window.confirm(tr("You have unsaved changes. Leave without saving?"))) event.preventDefault(); else savedNavigation.current = true; }} className="font-medium text-slate-600 hover:underline">{tr("Back to Home")}</Link>
      </div>
      {message && <p role="status" className="mt-4 font-medium text-indigo-700">{message}</p>}
      <p className="mt-6 text-sm text-slate-500">{tr("New studies always start blank. Save Draft keeps a browser copy you can resume manually. Save to Supabase creates a new study in the database and clears that browser draft.")}</p>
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
              <button key={type} type="button" disabled={saving || uploadingCount > 0} onClick={() => addBlock(type)}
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
