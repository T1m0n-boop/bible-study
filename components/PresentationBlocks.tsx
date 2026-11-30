"use client";
import { useId, useState } from "react";
import { supabase } from "../lib/supabase";
import { useEditorTranslation } from "./EditorTranslation";

export type PresentationStyle = {
  background?: string;
  textColor?: string;
  textAlign?: "left" | "center" | "right";
  fontSize?: "normal" | "large" | "extra-large";
  bold?: boolean;
  italic?: boolean;
  backgroundImage?: string;
  backgroundOverlay?: number;
};
export type PresentationContent = PresentationStyle & {
  title?: string; body?: string; imageUrl?: string; leaderNotes?: string; pollOptions?: string[];
};
// Shared font sizes for live, full-study, and presentation previews.
// Keeping these in one place prevents individual previews ignoring the editor selection.
export function getPresentationFontSizes(size: PresentationStyle["fontSize"], compact = false) {
  if (compact) {
    switch (size) {
      case "extra-large": return { title: "2.25rem", body: "1.5rem" };
      case "large": return { title: "1.875rem", body: "1.25rem" };
      default: return { title: "1.5rem", body: "1rem" };
    }
  }
  switch (size) {
    case "extra-large": return { title: "clamp(2rem, 5vw, 5rem)", body: "clamp(1.5rem, 3vw, 3rem)" };
    case "large": return { title: "clamp(1.75rem, 4vw, 4rem)", body: "clamp(1.25rem, 2.5vw, 2.5rem)" };
    default: return { title: "clamp(1.5rem, 3vw, 3rem)", body: "clamp(1rem, 2vw, 2rem)" };
  }
}
const backgrounds = ["#0f172a", "#1e3a8a", "#14532d", "#581c87", "#7c2d12", "#0e7490", "#be123c", "#854d0e", "#ffffff", "#f8fafc", "#e2e8f0", "#000000"];
const colors = ["#ffffff", "#0f172a", "#fef08a", "#bfdbfe", "#fbcfe8", "#000000", "#86efac", "#fdba74", "#c4b5fd"];
export function PresentationPreview({ content, type = "slide", compact = false }: { content: PresentationContent; type?: "slide" | "text" | "image"; compact?: boolean }) {
  const tr = useEditorTranslation();
  const background = content.background || "#0f172a";
  const safeBackgroundImage = content.backgroundImage?.startsWith("https://") ? content.backgroundImage : "";
  const textColor = content.textColor || "#ffffff";
  const align = content.textAlign || "center";
  const sizes = getPresentationFontSizes(content.fontSize, compact);
  return <div className={`relative isolate flex w-full flex-col justify-center overflow-hidden rounded-xl ${compact ? "min-h-64 p-6" : "min-h-[75dvh] p-6 sm:p-12"}`}
    style={{ backgroundColor: background, color: textColor, textAlign: align }}>
    {safeBackgroundImage && <div aria-hidden="true" className="absolute inset-0 -z-20 bg-cover bg-center" style={{ backgroundImage: `url("${safeBackgroundImage.replaceAll('"', "%22")}")` }} />}
    {safeBackgroundImage && <div aria-hidden="true" className="absolute inset-0 -z-10" style={{ backgroundColor: `rgba(0,0,0,${(content.backgroundOverlay ?? 35) / 100})` }} />}
    <div className="mx-auto w-full max-w-6xl">
      {content.title && <h2 className="mb-6 break-words leading-tight" style={{ fontSize: sizes.title, fontWeight: content.bold ? 800 : 700, fontStyle: content.italic ? "italic" : "normal" }}>{content.title}</h2>}
      {type === "image" && content.imageUrl && <img src={content.imageUrl} alt={content.title || tr("Study illustration")} className={`mx-auto w-auto max-w-full rounded-lg object-contain ${compact ? "max-h-52" : "max-h-[65dvh]"}`} />}
      {content.body && <p className="whitespace-pre-wrap break-words leading-relaxed" style={{ fontSize: sizes.body, fontWeight: content.bold ? 700 : 400, fontStyle: content.italic ? "italic" : "normal" }}>{content.body}</p>}
    </div>
  </div>;
}
export function PresentationStyleEditor({ value, onChange, disabled = false, type = "slide", onUploadStateChange }: {
  value: PresentationContent; onChange: (change: Partial<PresentationContent>) => void; disabled?: boolean; type?: "slide" | "text" | "image"; onUploadStateChange?: (uploading: boolean) => void;
}) {
  const tr = useEditorTranslation();
  const backgroundInputId = useId();
  const [uploadingBackground, setUploadingBackground] = useState(false);
  const [backgroundError, setBackgroundError] = useState("");
  async function uploadBackground(file: File) {
    if (disabled || uploadingBackground) return;
    setBackgroundError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setBackgroundError(tr("Background image must be JPG, PNG or WebP and under 10 MB.")); return;
    }
    setUploadingBackground(true);
    onUploadStateChange?.(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error(tr("Sign in before uploading an image."));
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = `${auth.user.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("study-images").upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      const url = supabase.storage.from("study-images").getPublicUrl(path).data.publicUrl;
      onChange({ backgroundImage: url });
    } catch(e) { setBackgroundError(e instanceof Error ? e.message : tr("Image upload failed.")); }
    finally { setUploadingBackground(false); onUploadStateChange?.(false); }
  }
  return <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
    <h3 className="font-semibold">{tr("Presentation appearance")}</h3>
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block text-sm font-medium">{tr("Text alignment")}
        <select disabled={disabled} value={value.textAlign || "center"} onChange={e => onChange({ textAlign: e.target.value as PresentationStyle["textAlign"] })} className="mt-1 w-full rounded-lg border bg-white p-2">
          <option value="left">{tr("Left")}</option><option value="center">{tr("Center")}</option><option value="right">{tr("Right")}</option>
        </select>
      </label>
      <label className="block text-sm font-medium">{tr("Text size")}
        <select disabled={disabled} value={value.fontSize || "normal"} onChange={e => onChange({ fontSize: e.target.value as PresentationStyle["fontSize"] })} className="mt-1 w-full rounded-lg border bg-white p-2">
          <option value="normal">{tr("Normal")}</option><option value="large">{tr("Large")}</option><option value="extra-large">{tr("Extra large")}</option>
        </select>
      </label>
    </div>
    <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={!!value.bold} disabled={disabled} onChange={e => onChange({ bold: e.target.checked })} /> {tr("Bold text")}</label>
    <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={!!value.italic} disabled={disabled} onChange={e => onChange({ italic: e.target.checked })} /> {tr("Italic text")}</label>
    <div><p className="mb-2 text-sm font-medium">{tr("Background")}</p><div className="flex flex-wrap gap-2">{backgrounds.map(c => <button key={c} type="button" disabled={disabled} title={c} aria-label={`${tr("Background")} ${c}`} aria-pressed={(value.background || "#0f172a") === c} onClick={() => onChange({ background: c })} className={`h-9 w-9 rounded-lg border-2 ${(value.background || "#0f172a") === c ? "ring-2 ring-indigo-500 ring-offset-2" : ""}`} style={{ backgroundColor: c }} />)}</div></div>
    <div><p className="mb-2 text-sm font-medium">{tr("Text color")}</p><div className="flex flex-wrap gap-2">{colors.map(c => <button key={c} type="button" disabled={disabled} title={c} aria-label={`${tr("Text color")} ${c}`} aria-pressed={(value.textColor || "#ffffff") === c} onClick={() => onChange({ textColor: c })} className={`h-9 w-9 rounded-lg border-2 ${(value.textColor || "#ffffff") === c ? "ring-2 ring-indigo-500 ring-offset-2" : ""}`} style={{ backgroundColor: c }} />)}</div></div>
    <div className="grid grid-cols-2 gap-3">
      <label className="text-sm font-medium">{tr("Custom background color")}<input type="color" disabled={disabled} value={/^#[0-9a-fA-F]{6}$/.test(value.background || "") ? value.background : "#0f172a"} onChange={e => onChange({ background: e.target.value })} className="mt-1 h-10 w-full cursor-pointer rounded border" /></label>
      <label className="text-sm font-medium">{tr("Custom text color")}<input type="color" disabled={disabled} value={/^#[0-9a-fA-F]{6}$/.test(value.textColor || "") ? value.textColor : "#ffffff"} onChange={e => onChange({ textColor: e.target.value })} className="mt-1 h-10 w-full cursor-pointer rounded border" /></label>
    </div>
    {type === "slide" && <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-3">
      <p className="text-sm font-semibold">{tr("Slide background image (optional)")}</p>
      <label htmlFor={backgroundInputId} aria-disabled={disabled || uploadingBackground} className={`inline-flex cursor-pointer rounded-lg border border-indigo-600 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 ${(disabled || uploadingBackground) ? "pointer-events-none opacity-50" : ""}`}>{tr("Choose file")}</label>
      <input id={backgroundInputId} type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled || uploadingBackground} onChange={e => { const file = e.target.files?.[0]; e.currentTarget.value = ""; if(file) void uploadBackground(file); }} className="sr-only" />
      <input type="url" placeholder="https://..." value={value.backgroundImage || ""} disabled={disabled || uploadingBackground} onChange={e => onChange({ backgroundImage: e.target.value })} className="w-full rounded-lg border p-2 text-sm" aria-label={tr("Background image URL")} />
      {value.backgroundImage && <button type="button" disabled={disabled} onClick={() => onChange({ backgroundImage: "" })} className="rounded border px-3 py-2 text-sm">{tr("Remove background image")}</button>}
      {value.backgroundImage && <label className="block text-sm">{tr("Dark overlay")}: {value.backgroundOverlay ?? 35}% <input type="range" min="0" max="90" step="5" disabled={disabled} value={value.backgroundOverlay ?? 35} onChange={e => onChange({ backgroundOverlay: Number(e.target.value) })} className="mt-2 block w-full" /></label>}
      {uploadingBackground && <p className="text-sm">{tr("Uploading image...")}</p>}
      {backgroundError && <p role="alert" className="text-sm text-red-600">{backgroundError}</p>}
    </div>}
    <details className="rounded-lg border border-slate-200 bg-white p-3">
      <summary className="cursor-pointer select-none text-sm font-medium text-slate-800">{tr("Leader Notes")} <span className="font-normal text-slate-500">{tr("(private · optional)")}</span>{value.leaderNotes?.trim() && <span className="ml-2 text-xs font-semibold text-indigo-700">{tr("Notes added")}</span>}</summary>
      <label className="mt-3 block text-sm font-medium">{tr("Notes for this block")}
        <textarea disabled={disabled} value={value.leaderNotes || ""} onChange={e => onChange({ leaderNotes: e.target.value })} rows={3} placeholder={tr("Talking points and reminders, not visible to participants")} className="mt-2 w-full rounded-lg border bg-white p-3" />
      </label>
    </details>
    <h3 className="font-semibold">{tr("Live preview")}</h3>
    <PresentationPreview content={value} type={type} compact />
  </div>;
}
