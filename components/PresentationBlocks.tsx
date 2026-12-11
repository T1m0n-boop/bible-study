"use client";
import { useId, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, CSSProperties } from "react";
import { supabase } from "../lib/supabase";
import { useEditorTranslation } from "./EditorTranslation";
import { useLanguage } from "./LanguageProvider";

export type PresentationStyle = {
  background?: string;
  textColor?: string;
  textAlign?: "left" | "center" | "right";
  fontSize?: "normal" | "large" | "extra-large";
  bold?: boolean;
  italic?: boolean;
  backgroundImage?: string;
  backgroundFit?: "cover" | "contain" | "repeat" | "blur";
  slideTexts?: SlideTextSection[];
  textLayout?: "grouped" | "independent";
  backgroundOverlay?: number;
  imageX?: number;
  imageY?: number;
  imageZoom?: number;
  textX?: number;
  textY?: number;
  textWidth?: number;
  immersive?: boolean;
  showPassage?: boolean;
  showDescription?: boolean;
};
export type PresentationContent = PresentationStyle & {
  title?: string; body?: string; imageUrl?: string; leaderNotes?: string; pollOptions?: string[]; choiceMode?: "text" | "single" | "multiple"; choiceOptions?: string[];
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
export type SlideTextSection = {
  x?: number; y?: number; width?: number;
  customFontPx?: number;
  id: string;
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontSize?: "normal" | "large" | "extra-large";
  textColor?: string;
  textAlign?: "left" | "center" | "right";
};

// Older slides keep their original title/body until a text section is edited.
export function getSlideTexts(value: PresentationContent): SlideTextSection[] {
  if (Array.isArray(value.slideTexts)) return value.slideTexts;
  return [
    { id: "legacy-title", text: value.title ?? "", bold: value.bold ?? true, italic: value.italic ?? false, fontSize: value.fontSize ?? "large" },
    { id: "legacy-body", text: value.body ?? "", bold: value.bold ?? false, italic: value.italic ?? false, fontSize: value.fontSize ?? "normal" },
  ];
}

function backgroundImageStyle(value: PresentationContent, image: string): CSSProperties {
  const fit = value.backgroundFit ?? "cover";
  const zoom = Math.max(50, Math.min(300, value.imageZoom ?? 100));
  return {
    backgroundImage: `url("${image.replaceAll('"', '%22')}")`,
    backgroundPosition: `${value.imageX ?? 50}% ${value.imageY ?? 50}%`,
    backgroundSize: fit === "repeat" ? `${Math.max(20, zoom / 2)}% auto` : fit === "contain" || fit === "blur" ? (zoom === 100 ? "contain" : `${zoom}% auto`) : (zoom === 100 ? "cover" : `${zoom}% auto`),
    backgroundRepeat: fit === "repeat" ? "repeat" : "no-repeat",
  };
}

// slideIndependentPositionV1: scaled numeric slide sizes, based on a 720px-wide slide.
function slideSectionFont(section: SlideTextSection, compact: boolean): string {
  if (typeof section.customFontPx === "number" && Number.isFinite(section.customFontPx)) {
    const px = Math.max(8, Math.min(120, section.customFontPx));
    return `clamp(6px, ${px / 7.2}cqw, ${px}px)`;
  }
  return getPresentationFontSizes(section.fontSize ?? "normal", compact).body;
}
function sectionCoordinates(section: SlideTextSection, index: number, content: PresentationContent) {
  return { x: section.x ?? content.textX ?? 10, y: section.y ?? Math.min(90, (content.textY ?? 25) + index * 14), width: section.width ?? content.textWidth ?? 80 };
}

export function SlideTextEditor({ value, onChange, disabled = false }: {
  value: PresentationContent;
  onChange: (change: Partial<PresentationContent>) => void;
  disabled?: boolean;
}) {
  const { language } = useLanguage();
  const ro = language === "ro";
  const sections = getSlideTexts(value);
  function update(next: SlideTextSection[]) { onChange({ slideTexts: next }); }
  function modify(index: number, patch: Partial<SlideTextSection>) {
    update(sections.map((s, i) => i === index ? { ...s, ...patch } : s));
  }
  return <section className="space-y-3">
    <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3">
      <p className="mb-2 text-sm font-semibold text-slate-800">{ro ? "Poziționare text" : "Text positioning"}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={disabled} aria-pressed={(value.textLayout ?? "grouped") === "grouped"} onClick={() => onChange({ textLayout: "grouped" })} className={`rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40 ${(value.textLayout ?? "grouped") === "grouped" ? "border-indigo-600 bg-indigo-700 text-white" : "bg-white text-indigo-800"}`}>{ro ? "Grupate" : "Grouped"}</button>
        <button type="button" disabled={disabled} aria-pressed={value.textLayout === "independent"} onClick={() => onChange({ textLayout: "independent", slideTexts: sections.map((s, i) => ({ ...s, ...sectionCoordinates(s, i, value) })) })} className={`rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-40 ${value.textLayout === "independent" ? "border-indigo-600 bg-indigo-700 text-white" : "bg-white text-indigo-800"}`}>{ro ? "Independente" : "Independent"}</button>
      </div>
      <p className="mt-2 text-xs text-slate-600">{ro ? "Implicit, textele sunt grupate. În modul independent, le poți muta separat pe previzualizarea slide-ului." : "Text starts grouped. In Independent mode, drag each text box separately on the slide canvas."}</p>
    </div>
    {sections.map((section, index) => <div key={section.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-slate-800">{ro ? `Text slide ${index + 1}` : `Slide text ${index + 1}`}</p>
        <div className="flex gap-2">
          <button type="button" title={ro ? "Mută în sus" : "Move up"} disabled={disabled || index === 0} onClick={() => { const next = [...sections]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; update(next); }} className="rounded border px-3 py-1 disabled:opacity-40">↑</button>
          <button type="button" title={ro ? "Mută în jos" : "Move down"} disabled={disabled || index === sections.length - 1} onClick={() => { const next = [...sections]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; update(next); }} className="rounded border px-3 py-1 disabled:opacity-40">↓</button>
          <button type="button" disabled={disabled} onClick={() => update(sections.filter((_, i) => i !== index))} className="rounded border border-red-200 px-3 py-1 text-red-700 disabled:opacity-40">{ro ? "Șterge" : "Remove"}</button>
        </div>
      </div>
      <textarea rows={index === 0 ? 4 : 2} disabled={disabled} aria-label={ro ? `Text slide ${index + 1}` : `Slide text ${index + 1}`} value={section.text} onChange={event => modify(index, { text: event.target.value })} className="w-full rounded-lg border border-slate-300 p-3 text-slate-900" />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-1"><input type="checkbox" disabled={disabled} checked={!!section.bold} onChange={e => modify(index, { bold: e.target.checked })}/><strong>B</strong></label>
        <label className="flex items-center gap-1"><input type="checkbox" disabled={disabled} checked={!!section.italic} onChange={e => modify(index, { italic: e.target.checked })}/><em>I</em></label>
        <label className="flex items-center gap-1"><input type="checkbox" disabled={disabled} checked={!!section.underline} onChange={e => modify(index, { underline: e.target.checked })}/><u>U</u></label>
        <label className="flex items-center gap-1">{ro ? "Mărime" : "Size"}
          <select disabled={disabled} value={section.customFontPx != null ? "custom" : (section.fontSize ?? "normal")} onChange={e => { if (e.target.value === "custom") modify(index, { customFontPx: 32 }); else modify(index, { fontSize: e.target.value as SlideTextSection["fontSize"], customFontPx: undefined }); }} className="rounded border bg-white p-2">
            <option value="normal">Normal</option><option value="large">{ro ? "Mare" : "Large"}</option><option value="extra-large">{ro ? "Foarte mare" : "Extra large"}</option><option value="custom">{ro ? "Personalizat" : "Custom"}</option>
          </select>
        </label>
        {section.customFontPx != null && <label className="flex items-center gap-1">
          <span className="sr-only">{ro ? "Mărime personalizată în pixeli" : "Custom font size in pixels"}</span>
          <button type="button" disabled={disabled} onClick={() => modify(index, { customFontPx: Math.max(8, (section.customFontPx ?? 32) - 1) })} className="rounded border px-2 py-1">−</button>
          <input type="number" min="8" max="120" disabled={disabled} value={section.customFontPx} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n)) modify(index, { customFontPx: Math.max(8, Math.min(120, n)) }); }} className="w-16 rounded border p-2" />
          <span>px</span>
          <button type="button" disabled={disabled} onClick={() => modify(index, { customFontPx: Math.min(120, (section.customFontPx ?? 32) + 1) })} className="rounded border px-2 py-1">+</button>
        </label>}
        <label className="flex items-center gap-1">{ro ? "Aliniere" : "Align"}
          <select disabled={disabled} value={section.textAlign ?? value.textAlign ?? "center"} onChange={e => modify(index, { textAlign: e.target.value as SlideTextSection["textAlign"] })} className="rounded border bg-white p-2">
            <option value="left">{ro ? "Stânga" : "Left"}</option><option value="center">{ro ? "Centru" : "Center"}</option><option value="right">{ro ? "Dreapta" : "Right"}</option>
          </select>
        </label>
      </div>
      {value.textLayout === "independent" && <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
        {(["x", "y", "width"] as const).map(field => <label key={field} className="text-xs font-medium text-slate-700">{field === "x" ? "X %" : field === "y" ? "Y %" : (ro ? "Lățime %" : "Width %")}
          <input type="number" min="0" max={field === "width" ? "100" : "95"} disabled={disabled} value={sectionCoordinates(section, index, value)[field]} onChange={e => { const v = Number(e.target.value); if (Number.isFinite(v)) modify(index, { [field]: Math.max(field === "width" ? 10 : 0, Math.min(field === "width" ? 100 : 95, v)) }); }} className="mt-1 w-full rounded border bg-white p-2" />
        </label>)}
      </div>}
      <details className="rounded-lg border border-slate-200 bg-slate-50 p-2">
        <summary className="cursor-pointer text-sm font-medium">{ro ? "Culoarea textului (opțional)" : "Text color (optional)"}</summary>
        <div className="mt-3 flex flex-wrap gap-2">
          {colors.map(color => <button type="button" disabled={disabled} key={color} title={color} aria-label={color} onClick={() => modify(index, { textColor: color })} className="h-8 w-8 rounded border-2 border-slate-400 disabled:opacity-40" style={{ backgroundColor: color, outline: section.textColor === color ? "2px solid #6366f1" : undefined }}/>) }
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label className="text-sm">{ro ? "Culoare personalizată" : "Custom color"}<input type="color" disabled={disabled} value={/^#[0-9a-f]{6}$/i.test(section.textColor ?? "") ? section.textColor : (value.textColor ?? "#ffffff")} onChange={e => modify(index, { textColor: e.target.value })} className="ml-2 h-9 align-middle" /></label>
          <button type="button" disabled={disabled} onClick={() => modify(index, { textColor: undefined })} className="rounded border px-3 py-2 text-sm">{ro ? "Culoare implicită" : "Use default color"}</button>
        </div>
      </details>
    </div>)}
    <button type="button" disabled={disabled} onClick={() => update([...sections, { id: crypto.randomUUID(), text: "", fontSize: "normal", textAlign: "center" }])} className="rounded-lg border border-indigo-600 bg-white px-4 py-3 font-semibold text-indigo-700 disabled:opacity-40">
      + {ro ? "Adaugă text pe slide" : "Add slide text"}
    </button>
  </section>;
}

function valueIsIndependent(content: PresentationContent): boolean { return content.textLayout === "independent" && Array.isArray(content.slideTexts); }
export function PresentationPreview({ content, type = "slide", compact = false }: { content: PresentationContent; type?: "slide" | "text" | "image"; compact?: boolean }) {
  const tr = useEditorTranslation();
  const background = content.background || "#0f172a";
  const safeBackgroundImage = content.backgroundImage?.startsWith("https://") ? content.backgroundImage : "";
  const textColor = content.textColor || "#ffffff";
  const align = content.textAlign || "center";
  const sizes = getPresentationFontSizes(content.fontSize, compact);
  const customText = content.textX !== undefined || content.textY !== undefined || content.textWidth !== undefined;
  const imageStyle = safeBackgroundImage ? backgroundImageStyle(content, safeBackgroundImage) : {};
  return <div className={`relative isolate flex w-full flex-col justify-center overflow-hidden rounded-xl ${compact ? "min-h-64 p-6" : "min-h-[75dvh] p-6 sm:p-12"}`}
    style={{ backgroundColor: background, color: textColor, textAlign: align }}>
    {safeBackgroundImage && content.backgroundFit === "blur" && <div aria-hidden="true" className="absolute -inset-4 -z-30" style={{ ...imageStyle, backgroundSize: "cover", filter: "blur(18px)" }} />}
    {safeBackgroundImage && <div aria-hidden="true" className="absolute inset-0 -z-20" style={imageStyle} />}
    {safeBackgroundImage && <div aria-hidden="true" className="absolute inset-0 -z-10" style={{ backgroundColor: `rgba(0,0,0,${(content.backgroundOverlay ?? 35) / 100})` }} />}
    {type === "slide" && valueIsIndependent(content) && <div className="pointer-events-none absolute inset-0 z-10" style={{ containerType: "inline-size" }}>
      {content.slideTexts!.filter(s => s.text).map((section, index) => {
        const pos = sectionCoordinates(section, index, content);
        return <p key={section.id} className="absolute m-0 whitespace-pre-wrap break-words leading-tight" style={{ left: `${pos.x}%`, top: `${pos.y}%`, width: `${pos.width}%`, maxHeight: "90%", overflow: "hidden", fontSize: slideSectionFont(section, compact), fontWeight: section.bold ? 700 : 400, fontStyle: section.italic ? "italic" : "normal", textDecoration: section.underline ? "underline" : "none", color: section.textColor || textColor, textAlign: section.textAlign || align }}>{section.text}</p>;
      })}
    </div>}
    {!valueIsIndependent(content) && <div className={customText ? "absolute z-10" : "relative mx-auto w-full max-w-6xl"}
      style={customText ? { left: `${content.textX ?? 10}%`, top: `${content.textY ?? 25}%`, width: `${content.textWidth ?? 80}%`, maxHeight: "92%", overflow: "auto" } : undefined}>
      {type === "slide" && Array.isArray(content.slideTexts)
        ? <div className="space-y-4 sm:space-y-6">{content.slideTexts.filter(section => section.text).map(section => <p key={section.id} className="whitespace-pre-wrap break-words leading-relaxed" style={{ fontSize: slideSectionFont(section, compact), fontWeight: section.bold ? 700 : 400, fontStyle: section.italic ? "italic" : "normal", textDecoration: section.underline ? "underline" : "none", color: section.textColor || textColor, textAlign: section.textAlign || align }}>{section.text}</p>)}</div>
        : content.title && <h2 className="mb-6 break-words leading-tight" style={{ fontSize: sizes.title, fontWeight: content.bold ? 800 : 700, fontStyle: content.italic ? "italic" : "normal" }}>{content.title}</h2>}
      {type === "image" && content.imageUrl && <img src={content.imageUrl} alt={content.title || tr("Study illustration")} className={`mx-auto w-auto max-w-full rounded-lg object-contain ${compact ? "max-h-52" : "max-h-[65dvh]"}`} />}
      {!(type === "slide" && Array.isArray(content.slideTexts)) && content.body && <p className="whitespace-pre-wrap break-words leading-relaxed" style={{ fontSize: sizes.body, fontWeight: content.bold ? 700 : 400, fontStyle: content.italic ? "italic" : "normal" }}>{content.body}</p>}
    </div>}
  </div>;
}
/** Pointer-based layout editor. Coordinates are percentages of the slide, so
 * all participant and projector sizes share the same composition. */
export function SlideCanvasEditor({ value, onChange, disabled = false }: {
  value: PresentationContent; onChange: (change: Partial<PresentationContent>) => void; disabled?: boolean;
}) {
  const drag = useRef<{ target: "image" | "text" | "section"; sectionId?: string; x: number; y: number; startX: number; startY: number } | null>(null);
  const bg = value.backgroundImage?.startsWith("https://") ? value.backgroundImage : "";
  const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));
  function start(event: ReactPointerEvent<HTMLDivElement>, target: "image" | "text" | "section", sectionId?: string) {
    if (disabled) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const currentSection = target === "section" ? value.slideTexts?.find(s => s.id === sectionId) : undefined;
    drag.current = { target, sectionId, x: event.clientX, y: event.clientY,
      startX: target === "image" ? value.imageX ?? 50 : target === "section" ? currentSection?.x ?? 10 : value.textX ?? 10,
      startY: target === "image" ? value.imageY ?? 50 : target === "section" ? currentSection?.y ?? 25 : value.textY ?? 25 };
  }
  function move(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag.current || disabled) return;
    const area = event.currentTarget.closest("[data-slide-canvas]")?.getBoundingClientRect();
    if (!area) return;
    const x = drag.current.startX + (event.clientX - drag.current.x) / area.width * 100;
    const y = drag.current.startY + (event.clientY - drag.current.y) / area.height * 100;
    if (drag.current.target === "section") {
      const sectionId = drag.current.sectionId;
      onChange({ slideTexts: value.slideTexts?.map(s => s.id === sectionId ? { ...s, x: clamp(x, 0, 95), y: clamp(y, 0, 90) } : s) });
    } else if (drag.current.target === "text") onChange({ textX: clamp(x, 0, 95), textY: clamp(y, 0, 90) });
    else onChange({ imageX: clamp(x, 0, 100), imageY: clamp(y, 0, 100) });
  }
  const tx = value.textX ?? 10, ty = value.textY ?? 25, tw = value.textWidth ?? 80;
  return <section className="space-y-3 rounded-xl border border-indigo-200 bg-white p-3">
    <h4 className="text-sm font-semibold text-slate-800">Drag the text box or drag the background to reposition / Mută textul sau fundalul</h4>
    <div data-slide-canvas className="relative aspect-video touch-none overflow-hidden rounded-lg border border-slate-300"
      style={{ backgroundColor: value.background ?? "#0f172a" }}>
      {bg && value.backgroundFit === "blur" && <div className="pointer-events-none absolute -inset-4" style={{ ...backgroundImageStyle(value, bg), backgroundSize: "cover", filter: "blur(18px)" }} />}
      {bg && <div className="absolute inset-0 cursor-move touch-none" role="img" aria-label="Drag background image"
        onPointerDown={event => start(event, "image")} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        style={backgroundImageStyle(value, bg)} />}
      {bg && <div className="pointer-events-none absolute inset-0" style={{ backgroundColor: `rgba(0,0,0,${(value.backgroundOverlay ?? 35) / 100})` }} />}
      {value.textLayout === "independent" && Array.isArray(value.slideTexts) ? value.slideTexts.map((section, index) => {
        const pos = sectionCoordinates(section, index, value);
        return <div key={section.id} className="absolute z-10 cursor-move touch-none rounded border-2 border-dashed border-yellow-300/90 bg-black/10 p-1"
          role="button" tabIndex={0} aria-label={`Drag text ${index + 1}`}
          onPointerDown={event => start(event, "section", section.id)} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
          style={{ left: `${pos.x}%`, top: `${pos.y}%`, width: `${pos.width}%`, color: section.textColor || value.textColor || "white", textAlign: section.textAlign || value.textAlign || "center" }}>
          <p className="m-0 whitespace-pre-wrap break-words leading-tight" style={{ fontSize: section.customFontPx != null ? `clamp(6px, ${section.customFontPx / 7.2}cqw, ${section.customFontPx}px)` : "clamp(10px, 2cqw, 18px)", fontWeight: section.bold ? 700 : 400, fontStyle: section.italic ? "italic" : "normal", textDecoration: section.underline ? "underline" : "none" }}>{section.text || "Text"}</p>
        </div>;
      }) : (      <div className="absolute cursor-move touch-none rounded border-2 border-dashed border-yellow-300/90 bg-black/10 p-2 text-sm sm:text-base"
        onPointerDown={event => start(event, "text")} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        style={{ left: `${tx}%`, top: `${ty}%`, width: `${tw}%`, maxHeight: "80%", overflow: "hidden", textAlign: value.textAlign ?? "center", color: value.textColor ?? "white" }}>
        {Array.isArray(value.slideTexts) ? value.slideTexts.map(item => <p key={item.id} className="whitespace-pre-wrap break-words text-xs" style={{ color: item.textColor || value.textColor || "white", fontWeight: item.bold ? 700 : 400, fontStyle: item.italic ? "italic" : "normal", textDecoration: item.underline ? "underline" : "none", textAlign: item.textAlign || value.textAlign || "center" }}>{item.text}</p>) : <><p className="font-bold">{value.title || "Title / Titlu"}</p><p className="whitespace-pre-wrap text-xs">{value.body || "Text"}</p></>}
      </div>)}
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">{`Image zoom / Zoom imagine: ${value.imageZoom ?? 100}%`}
        <input type="range" min="50" max="300" step="5" disabled={disabled || !bg} value={value.imageZoom ?? 100} onChange={e => onChange({ imageZoom: Number(e.target.value) })} className="block w-full" /></label>
      <label className="text-sm">{`Text box width / Lățime text: ${tw}%`}
        <input type="range" min="20" max="100" step="5" disabled={disabled} value={tw} onChange={e => onChange({ textWidth: Number(e.target.value) })} className="block w-full" /></label>
      <label className="text-sm">{`Background horizontal / Fundal X: ${value.imageX ?? 50}%`}
        <input type="range" min="0" max="100" disabled={disabled || !bg} value={value.imageX ?? 50} onChange={e => onChange({ imageX: Number(e.target.value) })} className="block w-full" /></label>
      <label className="text-sm">{`Background vertical / Fundal Y: ${value.imageY ?? 50}%`}
        <input type="range" min="0" max="100" disabled={disabled || !bg} value={value.imageY ?? 50} onChange={e => onChange({ imageY: Number(e.target.value) })} className="block w-full" /></label>
      <label className="text-sm">{`Text horizontal / Text X: ${tx}%`}
        <input type="range" min="0" max="95" disabled={disabled} value={tx} onChange={e => onChange({ textX: Number(e.target.value) })} className="block w-full" /></label>
      <label className="text-sm">{`Text vertical / Text Y: ${ty}%`}
        <input type="range" min="0" max="90" disabled={disabled} value={ty} onChange={e => onChange({ textY: Number(e.target.value) })} className="block w-full" /></label>
    </div>
    <button type="button" disabled={disabled} onClick={() => onChange({ imageX: 50, imageY: 50, imageZoom: 100, textX: 10, textY: 25, textWidth: 80 })}
      className="rounded border border-indigo-300 px-3 py-2 text-sm text-indigo-800">Reset layout / Resetează pozițiile</button>
  </section>;
}

export function PresentationStyleEditor({ value, onChange, disabled = false, type = "slide", onUploadStateChange }: {
  value: PresentationContent; onChange: (change: Partial<PresentationContent>) => void; disabled?: boolean; type?: "slide" | "text" | "image"; onUploadStateChange?: (uploading: boolean) => void;
}) {
  const tr = useEditorTranslation();
  const presetSelectId = useId();
  const { language } = useLanguage();
  const isRomanian = language === "ro";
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
    {type === "slide" && <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3">
      <label htmlFor={presetSelectId} className="mb-1 block text-sm font-semibold text-indigo-900">{isRomanian ? "Aranjament rapid pentru slide" : "Slide layout presets"}</label>
      <select id={presetSelectId} disabled={disabled} defaultValue="" onChange={event => {
        const preset = event.currentTarget.value;
        event.currentTarget.value = "";
        if (preset === "center") onChange({ textAlign: "center", textX: 10, textY: 28, textWidth: 80, fontSize: "large", imageX: 50, imageY: 50, imageZoom: 100 });
        if (preset === "left") onChange({ textAlign: "left", textX: 7, textY: 23, textWidth: 42, imageX: 70, imageY: 50, imageZoom: 100 });
        if (preset === "right") onChange({ textAlign: "left", textX: 54, textY: 23, textWidth: 40, imageX: 30, imageY: 50, imageZoom: 100 });
        if (preset === "background") onChange({ textAlign: "center", textX: 8, textY: 30, textWidth: 84, imageX: 50, imageY: 50, imageZoom: 100, backgroundOverlay: 45 });
        if (preset === "passage") onChange({ textAlign: "center", textX: 12, textY: 18, textWidth: 76, fontSize: "extra-large", imageX: 50, imageY: 50, imageZoom: 100 });
      }} className="w-full rounded-lg border border-indigo-300 bg-white p-2 text-sm text-slate-900">
        <option value="">{isRomanian ? "Alege un aranjament…" : "Choose a preset…"}</option>
        <option value="center">{isRomanian ? "Titlu centrat" : "Centered title"}</option>
        <option value="left">{isRomanian ? "Text stânga · imagine dreapta" : "Text left · image focus right"}</option>
        <option value="right">{isRomanian ? "Text dreapta · imagine stânga" : "Text right · image focus left"}</option>
        <option value="background">{isRomanian ? "Imagine pe tot fundalul" : "Full background image"}</option>
        <option value="passage">{isRomanian ? "Pasaj biblic · text mare" : "Bible passage · large text"}</option>
      </select>
      <p className="mt-1 text-xs text-indigo-800">{isRomanian ? "Schimbă poziția și dimensiunea textului, fără să șteargă imaginea sau conținutul. Poți ajusta ulterior." : "Sets text and image positioning without replacing your image or content. You can fine-tune afterwards."}</p>
    </div>}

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
    {type !== "slide" && <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={!!value.bold} disabled={disabled} onChange={e => onChange({ bold: e.target.checked })} /> {tr("Bold text")}</label>}
    {type !== "slide" && <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={!!value.italic} disabled={disabled} onChange={e => onChange({ italic: e.target.checked })} /> {tr("Italic text")}</label>}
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
      <label className="block text-sm font-medium">{isRomanian ? "Încadrarea imaginii" : "Background image fitting"}
        <select disabled={disabled || !value.backgroundImage} value={value.backgroundFit ?? "cover"} onChange={e => onChange({ backgroundFit: e.target.value as PresentationStyle["backgroundFit"], imageZoom: 100 })} className="mt-1 w-full rounded border bg-white p-2">
          <option value="cover">{isRomanian ? "Umple cadrul (decupare)" : "Cover (crop to fill)"}</option>
          <option value="contain">{isRomanian ? "Imagine completă (fără repetare)" : "Contain (show entire image)"}</option>
          <option value="repeat">{isRomanian ? "Repetă imaginea" : "Repeat / tile"}</option>
          <option value="blur">{isRomanian ? "Imagine completă cu fundal estompat" : "Full image with blurred edges"}</option>
        </select>
      </label>
      {value.backgroundImage && <button type="button" disabled={disabled} onClick={() => onChange({ backgroundImage: "" })} className="rounded border px-3 py-2 text-sm">{tr("Remove background image")}</button>}
      {value.backgroundImage && <label className="block text-sm">{tr("Dark overlay")}: {value.backgroundOverlay ?? 35}% <input type="range" min="0" max="90" step="5" disabled={disabled} value={value.backgroundOverlay ?? 35} onChange={e => onChange({ backgroundOverlay: Number(e.target.value) })} className="mt-2 block w-full" /></label>}
      {uploadingBackground && <p className="text-sm">{tr("Uploading image...")}</p>}
      {backgroundError && <p role="alert" className="text-sm text-red-600">{backgroundError}</p>}
    </div>}
    {type === "slide" && <>
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={!!value.immersive} disabled={disabled} onChange={e => onChange({ immersive: e.target.checked })} />
        Immersive slide for participants / Slide pe tot ecranul participanților
      </label>
      <SlideCanvasEditor value={value} onChange={onChange} disabled={disabled} />
    </>}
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
