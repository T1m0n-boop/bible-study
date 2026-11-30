"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";

type Reflection = { standout: string; application: string; prayer: string };
type Feedback = { clarity?: "very_clear" | "mostly_clear" | "needs_clarification"; body?: string; is_anonymous?: boolean };
const empty: Reflection = { standout: "", application: "", prayer: "" };

export default function StudyAfterSessionPanel({ sessionId, onReflectionChange }: {
  sessionId: string;
  onReflectionChange?: (reflection: Reflection) => void;
}) {
  const { language } = useLanguage();
  const tr = (en: string, ro: string) => language === "ro" ? ro : en;
  const [reflection, setReflection] = useState<Reflection>(empty);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<"saved" | "saving" | "unsaved" | "error">("saved");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState<Feedback>({ clarity: "very_clear", body: "", is_anonymous: true });
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackError, setFeedbackError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<Reflection>(empty);
  const generation = useRef(0);
  const savedGeneration = useRef(0);
  const saving = useRef(false);
  const mounted = useRef(true);

  const sync = useCallback(async () => {
    if (saving.current) return;
    if (savedGeneration.current >= generation.current) return;
    saving.current = true;
    if (mounted.current) setStatus("saving");
    try {
      while (savedGeneration.current < generation.current) {
        const snapshot = { ...latest.current };
        const version = generation.current;
        const { error: saveError } = await supabase.rpc("save_my_study_reflection", {
          p_session_id: sessionId, p_standout: snapshot.standout,
          p_application: snapshot.application, p_prayer: snapshot.prayer,
        });
        if (saveError) throw saveError;
        savedGeneration.current = version;
      }
      if (mounted.current) { setStatus("saved"); setError(""); }
    } catch (e) {
      if (mounted.current) {
        setStatus("error");
        setError(e instanceof Error ? e.message : tr("Unable to save. Try again.", "Nu s-a putut salva. Încearcă din nou."));
      }
    } finally { saving.current = false; }
  }, [sessionId]);

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    setReady(false);
    async function load() {
      const [r, f] = await Promise.all([
        supabase.rpc("get_my_study_reflection", { p_session_id: sessionId }),
        supabase.rpc("get_my_session_feedback", { p_session_id: sessionId }),
      ]);
      if (cancelled) return;
      if (r.error) { setError(r.error.message); setStatus("error"); }
      else {
        const data = (r.data ?? {}) as Partial<Reflection>;
        const value = {
          standout: data.standout ?? "", application: data.application ?? "", prayer: data.prayer ?? "",
        };
        latest.current = value; setReflection(value);
        onReflectionChange?.(value);
      }
      if (!f.error && f.data) {
        const data = f.data as Feedback;
        if (data.clarity) {
          setFeedback({ clarity: data.clarity, body: data.body ?? "", is_anonymous: data.is_anonymous ?? true });
          setFeedbackSent(true);
        }
      }
      setReady(true);
    }
    void load();
    return () => { cancelled = true; mounted.current = false; if (timer.current) clearTimeout(timer.current); };
  // Session-specific component is remounted via a React key when switching studies.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  function update(field: keyof Reflection, value: string) {
    const next = { ...latest.current, [field]: value };
    latest.current = next; setReflection(next); onReflectionChange?.(next);
    generation.current += 1;
    setStatus("unsaved");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void sync(); }, 900);
  }
  async function submitFeedback() {
    if (!feedback.clarity || feedbackBusy) return;
    setFeedbackBusy(true); setFeedbackError("");
    const { error: saveError } = await supabase.rpc("submit_my_session_feedback", {
      p_session_id: sessionId, p_clarity: feedback.clarity,
      p_body: feedback.body ?? "", p_anonymous: feedback.is_anonymous ?? true,
    });
    if (saveError) setFeedbackError(saveError.message);
    else setFeedbackSent(true);
    setFeedbackBusy(false);
  }
  return (
    <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-lg font-semibold">{tr("Personal Reflections", "Reflecții personale")}</h4>
          <span role="status" className={`text-xs ${status === "error" ? "text-red-700" : "text-slate-500"}`}>
            {status === "saved" ? tr("Saved", "Salvat") : status === "saving" ? tr("Saving…", "Se salvează…") :
              status === "unsaved" ? tr("Unsaved changes", "Modificări nesalvate") : tr("Save failed", "Salvare eșuată")}
          </span>
        </div>
        <p className="text-sm text-slate-600">{tr("Only you can see these reflections. They save automatically while you're online.", "Doar tu poți vedea aceste reflecții. Ele se salvează automat când ești online.")}</p>
        {([ ["standout", tr("What stood out to me?", "Ce mi-a atras atenția?")],
           ["application", tr("What would I like to put into practice?", "Ce aș vrea să pun în practică?")],
           ["prayer", tr("What do I want to remember or pray about?", "Ce vreau să țin minte sau să aduc în rugăciune?")] ] as const).map(([field,label]) => (
          <label key={field} className="block text-sm font-medium text-slate-800">{label}
            <textarea rows={3} maxLength={4000} disabled={!ready} value={reflection[field]}
              onChange={event => update(field,event.target.value)}
              className="mt-1 block w-full resize-y rounded-lg border border-slate-300 p-3 font-normal disabled:bg-slate-50" />
          </label>
        ))}
        <button type="button" disabled={!ready || status === "saving"} onClick={() => { if (timer.current) clearTimeout(timer.current); void sync(); }}
          className="rounded-lg border border-indigo-500 px-4 py-2 text-sm font-medium text-indigo-700 disabled:opacity-40">
          {tr("Save reflections", "Salvează reflecțiile")}
        </button>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </section>
      <section className="space-y-3 border-t border-slate-200 pt-5">
        <h4 className="text-lg font-semibold">{tr("Feedback for your leader", "Feedback pentru leader")}</h4>
        <p className="text-sm text-slate-600">{tr("Optional feedback about the study, separate from your private reflections.", "Feedback opțional despre studiu, separat de reflecțiile tale private.")}</p>
        <label className="block text-sm font-medium">{tr("How clear was the study?", "Cât de clar a fost studiul?")}
          <select value={feedback.clarity ?? "very_clear"} disabled={!ready} onChange={e => setFeedback(p => ({ ...p, clarity: e.target.value as Feedback["clarity"] }))}
            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-3 font-normal">
            <option value="very_clear">{tr("Very clear", "Foarte clar")}</option>
            <option value="mostly_clear">{tr("Mostly clear", "În mare parte clar")}</option>
            <option value="needs_clarification">{tr("Some parts need clarification", "Unele părți necesită clarificări")}</option>
          </select>
        </label>
        <label className="block text-sm font-medium">{tr("Anything you'd like clarified or improved?", "Ce ar putea fi clarificat sau îmbunătățit?")}
          <textarea rows={3} maxLength={1000} value={feedback.body ?? ""} disabled={!ready}
            onChange={e => setFeedback(p => ({ ...p, body: e.target.value }))}
            className="mt-1 block w-full rounded-lg border border-slate-300 p-3 font-normal" />
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={feedback.is_anonymous ?? true}
          onChange={e => setFeedback(p => ({ ...p, is_anonymous: e.target.checked }))} />
          {tr("Hide my name from the leader", "Ascunde numele meu față de leader")}
        </label>
        <p className="text-xs text-slate-500">{tr("Anonymous means hidden from the leader, not from database administrators.", "Anonim înseamnă ascuns față de leader, nu față de administratorii bazei de date.")}</p>
        <button type="button" disabled={!ready || feedbackBusy} onClick={() => void submitFeedback()}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {feedbackBusy ? tr("Sending…", "Se trimite…") : feedbackSent ? tr("Update feedback", "Actualizează feedback-ul") : tr("Send feedback", "Trimite feedback")}
        </button>
        {feedbackSent && !feedbackError && <p role="status" className="text-sm text-green-700">{tr("Feedback submitted.", "Feedback trimis.")}</p>}
        {feedbackError && <p role="alert" className="text-sm text-red-700">{feedbackError}</p>}
      </section>
    </div>
  );
}
