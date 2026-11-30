"use client";

import { useId } from "react";
import { useLanguage } from "./LanguageProvider";

/** A poll is one ordered study block, not a discussion question. */
export default function PollEditor({ title, options, onChange, disabled = false }: {
  title: string;
  options: string[];
  onChange: (patch: { title?: string; pollOptions?: string[] }) => void;
  disabled?: boolean;
}) {
  const { language } = useLanguage();
  const fieldId = useId();
  const ro = language === "ro";
  return <section className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
    <label className="block font-semibold">{ro ? "Întrebarea sondajului" : "Poll question"}
      <textarea rows={2} maxLength={400} disabled={disabled} value={title}
        onChange={e => onChange({ title: e.target.value })}
        placeholder={ro ? "Ce părere aveți despre...?" : "What do you think about...?"}
        className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3" />
    </label>
    <p className="text-sm text-slate-600">{ro ? "Un singur răspuns per participant. Între 2 și 8 opțiuni." : "One choice per participant; 2–8 options."}</p>
    {options.map((option, i) => <div key={i} className="flex items-center gap-2">
      <label className="sr-only" htmlFor={`${fieldId}-poll-option-${i}`}>{ro ? "Opțiunea" : "Option"} {i + 1}</label>
      <input id={`${fieldId}-poll-option-${i}`} value={option} maxLength={150} disabled={disabled}
        placeholder={`${ro ? "Opțiunea" : "Option"} ${i + 1}`}
        onChange={e => onChange({ pollOptions: options.map((v, j) => i === j ? e.target.value : v) })}
        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white p-3" />
      <button type="button" disabled={disabled || options.length <= 2} onClick={() => onChange({ pollOptions: options.filter((_, j) => j !== i) })}
        className="rounded-lg border border-red-300 bg-white px-3 py-3 text-red-700 disabled:opacity-40"
        aria-label={`${ro ? "Șterge opțiunea" : "Remove option"} ${i + 1}`}>×</button>
    </div>)}
    <button type="button" disabled={disabled || options.length >= 8}
      onClick={() => onChange({ pollOptions: [...options, ""] })}
      className="rounded-lg border border-indigo-600 bg-white px-4 py-2 text-indigo-700 disabled:opacity-40">
      + {ro ? "Adaugă opțiune" : "Add option"}
    </button>
  </section>;
}
