"use client";

export type ChoiceMode = "text" | "single" | "multiple";
export type ChoiceSettings = { choiceMode: ChoiceMode; choiceOptions: string[]; correctAnswers: number[] };

export default function QuestionChoiceEditor({ value, onChange, disabled = false, ro = false }: {
  value: ChoiceSettings; onChange: (next: Partial<ChoiceSettings>) => void; disabled?: boolean; ro?: boolean;
}) {
  const options = value.choiceOptions ?? [];
  const correct = value.correctAnswers ?? [];
  const mode = value.choiceMode ?? "text";
  return <section className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
    <label className="block text-sm font-medium">{ro ? "Tip de răspuns" : "Answer type"}
      <select value={mode} disabled={disabled} onChange={event => {
        const choiceMode = event.target.value as ChoiceMode;
        onChange({ choiceMode, choiceOptions: options.length >= 2 ? options : ["", ""], correctAnswers: [] });
      }} className="mt-1 w-full rounded border bg-white p-2">
        <option value="text">{ro ? "Răspuns scris" : "Written answer"}</option>
        <option value="single">{ro ? "Alege un răspuns" : "Choose one answer"}</option>
        <option value="multiple">{ro ? "Alege mai multe răspunsuri" : "Choose multiple answers"}</option>
      </select>
    </label>
    {mode !== "text" && <>
      <p className="text-xs text-slate-600">{ro ? "Între 2 și 8 opțiuni. Răspunsurile corecte sunt opționale și nu sunt trimise participanților înainte de dezvăluire." : "Choose 2–8 options. Correct answers are optional and are kept private until the leader reveals them."}</p>
      {options.map((option, index) => <div key={index} className="flex items-center gap-2">
        <span className="w-6 shrink-0 text-sm font-bold text-indigo-700">{String.fromCharCode(65 + index)}.</span>
        <input aria-label={`${ro ? "Varianta" : "Option"} ${index + 1}`} type="text" value={option} disabled={disabled} onChange={event => onChange({ choiceOptions: options.map((o, i) => i === index ? event.target.value : o) })}
          className="min-w-0 flex-1 rounded border bg-white p-2 text-sm" />
        <label className="flex items-center gap-1 text-xs" title={ro ? "Răspuns corect (opțional)" : "Correct answer (optional)"}>
          <input disabled={disabled} type={mode === "single" ? "radio" : "checkbox"} name={mode === "single" ? `correct-choice-${value.choiceOptions.join("|")}` : undefined}
            checked={correct.includes(index)} onChange={event => onChange({ correctAnswers: mode === "single" ? (event.target.checked ? [index] : []) : event.target.checked ? [...correct, index].sort((a,b)=>a-b) : correct.filter(i=>i!==index) })} />
          {ro ? "Corect" : "Correct"}
        </label>
        <button type="button" disabled={disabled || options.length <= 2} onClick={() => onChange({ choiceOptions: options.filter((_,i)=>i!==index), correctAnswers: correct.filter(i=>i!==index).map(i=>i>index?i-1:i) })} className="rounded border px-2 py-1 text-xs text-red-700 disabled:opacity-40">×</button>
      </div>)}
      <button type="button" disabled={disabled || options.length >= 8} onClick={() => onChange({ choiceOptions: [...options, ""] })} className="rounded border border-indigo-300 px-3 py-2 text-sm text-indigo-700 disabled:opacity-40">{ro ? "+ Adaugă variantă" : "+ Add option"}</button>
    </>}
  </section>;
}
