"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "../lib/supabase";
import { useLanguage } from "./LanguageProvider";

type Study = { id: string; title: string; tags: string[] };
type Quiz = { id: string; title: string };
type Meeting = { id: string; kind: "study" | "quiz"; study_id: string | null; quiz_id: string | null; title: string; description: string; starts_at: string; timezone: string; cancelled: boolean };
type Collection = { id: string; name: string; description: string; study_ids: string[] };
type Data = { meetings: Meeting[]; studies: Study[]; quizzes: Quiz[]; collections: Collection[] };
const initial: Data = { meetings: [], studies: [], quizzes: [], collections: [] };
const control = "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const action = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-40";
const timezoneOptions = [
  { value: "Europe/Bucharest", en: "Romania — Bucharest", ro: "România — București" },
  { value: "Europe/Paris", en: "France — Paris", ro: "Franța — Paris" },
  { value: "Europe/London", en: "United Kingdom — London", ro: "Regatul Unit — Londra" },
  { value: "Europe/Berlin", en: "Germany — Berlin", ro: "Germania — Berlin" },
  { value: "Europe/Rome", en: "Italy — Rome", ro: "Italia — Roma" },
  { value: "Europe/Madrid", en: "Spain — Madrid", ro: "Spania — Madrid" },
  { value: "Europe/Brussels", en: "Belgium — Brussels", ro: "Belgia — Bruxelles" },
  { value: "Europe/Vienna", en: "Austria — Vienna", ro: "Austria — Viena" },
  { value: "Europe/Dublin", en: "Ireland — Dublin", ro: "Irlanda — Dublin" },
  { value: "Europe/Lisbon", en: "Portugal — Lisbon", ro: "Portugalia — Lisabona" },
  { value: "America/New_York", en: "USA — New York", ro: "SUA — New York" },
  { value: "America/Chicago", en: "USA — Chicago", ro: "SUA — Chicago" },
  { value: "America/Los_Angeles", en: "USA — Los Angeles", ro: "SUA — Los Angeles" },
  { value: "America/Toronto", en: "Canada — Toronto", ro: "Canada — Toronto" },
  { value: "UTC", en: "UTC", ro: "UTC" },
] as const;

// Convert a wall-clock appointment in the chosen IANA timezone into an absolute instant.
function localTimeInZone(date: Date, zone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const get = (kind: string) => parts.find(part => part.type === kind)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}
function meetingInstant(local: string, zone: string): Date {
  const base = Date.parse(`${local}:00Z`);
  if (!Number.isFinite(base)) throw new Error("Invalid date");
  let instant = base;
  for (let i = 0; i < 4; i++) {
    const displayed = localTimeInZone(new Date(instant), zone);
    const offset = Date.parse(`${displayed}:00Z`) - instant;
    if (!offset) break;
    instant += base - Date.parse(`${displayed}:00Z`);
  }
  const result = new Date(instant);
  if (localTimeInZone(result, zone) !== local) throw new Error("The selected local time does not exist in this timezone (daylight saving change).");
  return result;
}

export default function LeaderPlanningPanel() {
  const { language } = useLanguage();
  const t = (en: string, ro: string) => language === "ro" ? ro : en;
  const [data, setData] = useState<Data>(initial);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [kind, setKind] = useState<"study" | "quiz">("study");
  const [templateId, setTemplateId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dateTime, setDateTime] = useState("");
  const [timezone, setTimezone] = useState("Europe/Bucharest");
  const [editingMeeting, setEditingMeeting] = useState<string | null>(null);
  const [collectionName, setCollectionName] = useState("");
  const [collectionDescription, setCollectionDescription] = useState("");
  const [selectedCollection, setSelectedCollection] = useState<string>("");
  const [selectedStudy, setSelectedStudy] = useState<string>("");
  const [tagDraft, setTagDraft] = useState("");
  const [chosenTagStudy, setChosenTagStudy] = useState("");
  const [tagFilter, setTagFilter] = useState("");

  const load = useCallback(async () => {
    const { data: result, error: resultError } = await supabase.rpc("planning_leader_data");
    if (resultError) { setError(resultError.message); return; }
    const next = result as Data | null;
    if (next) setData({ meetings: next.meetings ?? [], studies: next.studies ?? [], quizzes: next.quizzes ?? [], collections: next.collections ?? [] });
    setError("");
  }, []);
  useEffect(() => { let mounted = true; void load().finally(() => { if (mounted) setLoading(false); }); return () => { mounted = false; }; }, [load]);
  const templates = kind === "study" ? data.studies : data.quizzes;
  const activeCollection = data.collections.find(c => c.id === selectedCollection);
  const categoryChoices = useMemo(() => [...new Set(data.studies.flatMap(s => s.tags || []))].sort(), [data.studies]);

  async function run(name: string, args: Record<string, unknown>, ok?: string) {
    if (busy) return false;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: rpcError } = await supabase.rpc(name, args);
      if (rpcError) { setError(rpcError.message); return false; }
      await load(); setNotice(ok ?? t("Saved.", "Salvat.")); return true;
    } catch (e) { setError(e instanceof Error ? e.message : t("Could not save.", "Nu s-a putut salva.")); return false; }
    finally { setBusy(false); }
  }
  function selectMeeting(m: Meeting) {
    setKind(m.kind); setTemplateId(m.kind === "study" ? m.study_id ?? "" : m.quiz_id ?? "");
    setTitle(m.title); setDescription(m.description); setTimezone(m.timezone);
    setDateTime(localTimeInZone(new Date(m.starts_at), m.timezone));
    setEditingMeeting(m.id);
  }
  async function saveMeeting(event: React.FormEvent) {
    event.preventDefault();
    const selected = templates.find(x => x.id === templateId);
    if (!selected || !dateTime) { setError(t("Select a template and date.", "Selectează un șablon și o dată.")); return; }
    let parsedDate: Date;
    try { parsedDate = meetingInstant(dateTime, timezone); }
    catch (e) { setError(e instanceof Error ? e.message : t("Invalid date or timezone.", "Data sau fusul orar nu este valid.")); return; }
    const saved = await run("planning_save_meeting", { p_kind: kind, p_template_id: selected.id,
      p_title: (title.trim() || selected.title), p_description: description, p_starts_at: parsedDate.toISOString(),
      p_timezone: timezone, p_meeting_id: editingMeeting }, t("Meeting saved.", "Întâlnirea a fost salvată."));
    if (saved) { setEditingMeeting(null); setTemplateId(""); setTitle(""); setDescription(""); setDateTime(""); }
  }
  async function createCollection(event: React.FormEvent) {
    event.preventDefault(); if (!collectionName.trim()) return;
    const saved = await run("planning_create_collection", { p_name: collectionName.trim(), p_description: collectionDescription.trim() });
    if (saved) { setCollectionName(""); setCollectionDescription(""); }
  }
  function changeCollectionOrder(studyId: string, move: -1 | 1) {
    if (!activeCollection) return;
    const ids = [...activeCollection.study_ids]; const index = ids.indexOf(studyId); const next = index + move;
    if (index < 0 || next < 0 || next >= ids.length) return;
    [ids[index], ids[next]] = [ids[next], ids[index]];
    void run("planning_set_collection_studies", { p_collection_id: activeCollection.id, p_study_ids: ids });
  }
  async function saveTags(event: React.FormEvent) {
    event.preventDefault();
    if (!chosenTagStudy) return;
    const tags = tagDraft.split(",").map(x => x.trim()).filter(Boolean);
    await run("planning_set_study_tags", { p_study_id: chosenTagStudy, p_tags: tags }, t("Categories saved.", "Categoriile au fost salvate."));
  }
  return <details className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
    <summary className="cursor-pointer text-xl font-semibold">{t("Planning & Organization", "Planificare și organizare")}</summary>
    <div className="mt-4 space-y-4">
    <p className="text-sm text-slate-600">{t("Scheduling does not create or unlock a live session. Collections only organize your templates.", "Planificarea nu creează și nu deblochează o sesiune live. Colecțiile doar organizează șabloanele.")}</p>
    {loading && <p className="text-sm text-slate-500">{t("Loading...", "Se încarcă...")}</p>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-800">{notice}</p>}
    <details className="rounded-xl border p-4" open>
      <summary className="cursor-pointer font-semibold">{t("Upcoming meetings", "Întâlniri viitoare")} ({data.meetings.filter(m => !m.cancelled && new Date(m.starts_at).getTime() >= Date.now()).length})</summary>
      <div className="mt-4 space-y-2">
        {data.meetings.filter(m => new Date(m.starts_at).getTime() >= Date.now() - 86400000 * 2).map(m => <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
          <div><p className="font-medium">{m.title} {m.cancelled && <span className="text-red-600">({t("Cancelled", "Anulată")})</span>}</p>
            <p className="text-xs text-slate-500">{m.kind === "quiz" ? t("Quiz", "Test") : t("Bible Study", "Studiu biblic")} · {new Date(m.starts_at).toLocaleString(language === "ro" ? "ro-RO" : "en-GB", { dateStyle: "medium", timeStyle: "short" })}</p>
            {m.description && <p className="text-sm text-slate-600">{m.description}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {m.kind === "quiz" && m.quiz_id && <Link className={action} href={`/host/quizzes/${m.quiz_id}/session/new`}>{t("Host quiz", "Deschide testul")}</Link>}
            {m.kind === "study" && <a className={action} href="#leader-studies">{t("Open study list", "Lista de studii")}</a>}
            <button type="button" className={action} onClick={() => selectMeeting(m)}>{t("Edit", "Editează")}</button>
            <button type="button" disabled={busy} className={action} onClick={() => void run("planning_set_meeting_cancelled", { p_meeting_id: m.id, p_cancelled: !m.cancelled })}>{m.cancelled ? t("Restore", "Reactivează") : t("Cancel", "Anulează")}</button>
            <button type="button" disabled={busy} className={`${action} text-red-700`} onClick={() => { if (window.confirm(t("Delete this announcement? This does not delete the study or quiz.", "Ștergi această planificare? Studiul sau testul nu va fi șters."))) void run("planning_delete_meeting", { p_meeting_id: m.id }); }}>{t("Delete", "Șterge")}</button>
          </div>
        </div>)}
        {!data.meetings.length && <p className="text-sm text-slate-500">{t("No scheduled meetings yet.", "Nu există întâlniri planificate.")}</p>}
      </div>
      <form onSubmit={event => void saveMeeting(event)} className="mt-4 space-y-3 rounded-xl bg-slate-50 p-3">
        <p className="font-medium">{editingMeeting ? t("Edit scheduled meeting", "Editează întâlnirea") : t("Schedule a meeting", "Planifică o întâlnire")}</p>
        <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm">{t("Type", "Tip")}<select className={control} value={kind} onChange={e => { setKind(e.target.value as "study" | "quiz"); setTemplateId(""); setTitle(""); }}><option value="study">{t("Bible study", "Studiu biblic")}</option><option value="quiz">{t("Quiz", "Test")}</option></select></label>
          <label className="space-y-1 text-sm">{t("Template", "Șablon")}<select className={control} required value={templateId} onChange={e => { setTemplateId(e.target.value); setTitle(templates.find(x => x.id === e.target.value)?.title ?? ""); }}><option value="">{t("Choose a template", "Alege un șablon")}</option>{templates.map(x => <option value={x.id} key={x.id}>{x.title}</option>)}</select></label>
          <label className="space-y-1 text-sm">{t("Meeting title", "Titlul întâlnirii")}<input className={control} required maxLength={160} value={title} onChange={e => setTitle(e.target.value)} /></label>
          <label className="space-y-1 text-sm">{t("Date and time", "Data și ora")}<input className={control} required type="datetime-local" value={dateTime} onChange={e => setDateTime(e.target.value)} /></label>
          <label className="space-y-1 text-sm">{t("Time zone", "Fus orar")}
            <select className={control} value={timezone} onChange={e => setTimezone(e.target.value)}>
              {!timezoneOptions.some(option => option.value === timezone) && <option value={timezone}>{timezone}</option>}
              {timezoneOptions.map(option => <option key={option.value} value={option.value}>{language === "ro" ? option.ro : option.en} ({option.value})</option>)}
            </select>
          </label>
          <label className="space-y-1 text-sm">{t("Optional description", "Descriere opțională")}<input className={control} value={description} onChange={e => setDescription(e.target.value)} maxLength={1000}/></label>
        </div>
        <div className="flex flex-wrap gap-2"><button className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-40" type="submit" disabled={busy || !templateId || !dateTime}>{t("Save schedule", "Salvează planificarea")}</button>
          {editingMeeting && <button className={action} type="button" onClick={() => { setEditingMeeting(null); setTemplateId(""); setDateTime(""); setTitle(""); setDescription(""); }}>{t("Discard changes", "Renunță la modificări")}</button>}
        </div>
      </form>
    </details>
    <details className="rounded-xl border p-4">
      <summary className="cursor-pointer font-semibold">{t("Study categories", "Categorii de studii")}</summary>
      <form onSubmit={event => void saveTags(event)} className="mt-4 space-y-3">
        <p className="text-sm text-slate-600">{t("Give your studies up to eight category tags, separated by commas. Categories never change study content.", "Atribuie studiilor până la opt categorii, separate prin virgule. Categoriile nu modifică studiul.")}</p>
        <label className="block space-y-1 text-sm">{t("Study", "Studiu")}<select className={control} value={chosenTagStudy} onChange={e => { setChosenTagStudy(e.target.value); setTagDraft((data.studies.find(s => s.id === e.target.value)?.tags || []).join(", ")); }}><option value="">{t("Select a study", "Selectează un studiu")}</option>{data.studies.map(s => <option value={s.id} key={s.id}>{s.title}</option>)}</select></label>
        <label className="block space-y-1 text-sm">{t("Categories", "Categorii")}<input className={control} value={tagDraft} onChange={e => setTagDraft(e.target.value)} placeholder={t("Prayer, Doctrine, Youth", "Rugăciune, Doctrină, Tineri")}/></label>
        {categoryChoices.length > 0 && <div className="space-y-2">
          <label className="block space-y-1 text-sm">{t("Browse studies by category", "Caută studii după categorie")}
            <select className={control} value={tagFilter} onChange={e => setTagFilter(e.target.value)}>
              <option value="">{t("All categories", "Toate categoriile")}</option>
              {categoryChoices.map(tag => <option key={tag} value={tag}>{tag}</option>)}
            </select>
          </label>
          {tagFilter && <div className="space-y-1 rounded-lg bg-slate-50 p-3">{data.studies.filter(study => (study.tags || []).includes(tagFilter)).map(study =>
            <Link key={study.id} className="block text-sm text-indigo-700 hover:underline" href={`/host/study/${study.id}/edit`}>{study.title}</Link>)}</div>}
        </div>}
        <button type="submit" disabled={!chosenTagStudy || busy} className={action}>{t("Save categories", "Salvează categoriile")}</button>
      </form>
    </details>
    <details className="rounded-xl border p-4">
      <summary className="cursor-pointer font-semibold">{t("Study collections", "Colecții de studii")} ({data.collections.length})</summary>
      <p className="mt-3 text-sm text-slate-600">{t("Group and order related studies. Removing a collection does not delete its studies.", "Grupează și ordonează studiile înrudite. Ștergerea colecției nu șterge studiile.")}</p>
      <form onSubmit={event => void createCollection(event)} className="mt-3 flex flex-wrap gap-2">
        <input aria-label={t("Collection name", "Numele colecției")} maxLength={100} className={`${control} flex-1`} value={collectionName} onChange={e => setCollectionName(e.target.value)} placeholder={t("New collection name", "Numele colecției noi")}/>
        <input aria-label={t("Description", "Descriere")} maxLength={500} className={`${control} flex-1`} value={collectionDescription} onChange={e => setCollectionDescription(e.target.value)} placeholder={t("Description (optional)", "Descriere (opțional)")}/>
        <button disabled={busy || !collectionName.trim()} type="submit" className={action}>{t("Create collection", "Creează colecția")}</button>
      </form>
      <div className="mt-4 space-y-3">
        {data.collections.map(c => <div key={c.id} className="rounded-lg border p-3">
          <div className="flex items-center justify-between gap-2"><button type="button" className="text-left font-medium text-indigo-700 hover:underline" onClick={() => { setSelectedCollection(selectedCollection === c.id ? "" : c.id); setSelectedStudy(""); }}>{c.name} ({c.study_ids.length})</button>
            <button type="button" className="text-xs text-red-700" disabled={busy} onClick={() => { if (window.confirm(t("Delete collection only? Studies will remain.", "Ștergi doar colecția? Studiile vor rămâne."))) void run("planning_delete_collection", { p_collection_id: c.id }); }}>{t("Delete collection", "Șterge colecția")}</button></div>
          {c.description && <p className="text-sm text-slate-500">{c.description}</p>}
          {selectedCollection === c.id && <div className="mt-3 space-y-2">
            {c.study_ids.map((id, index) => <div key={id} className="flex items-center justify-between gap-2 rounded bg-slate-50 p-2 text-sm"><span>{index + 1}. {data.studies.find(s => s.id === id)?.title ?? t("Unavailable study", "Studiu indisponibil")}</span>
              <div className="flex gap-1"><button type="button" className={action} disabled={busy || index === 0} title={t("Move up", "Mută în sus")} onClick={() => changeCollectionOrder(id, -1)}>↑</button><button type="button" className={action} disabled={busy || index === c.study_ids.length - 1} title={t("Move down", "Mută în jos")} onClick={() => changeCollectionOrder(id, 1)}>↓</button><button type="button" className={action} disabled={busy} onClick={() => void run("planning_set_collection_studies", { p_collection_id: c.id, p_study_ids: c.study_ids.filter(x => x !== id) })}>{t("Remove", "Elimină")}</button></div>
            </div>)}
            <div className="flex flex-wrap gap-2"><select aria-label={t("Add study", "Adaugă studiu")} className={`${control} flex-1`} value={selectedStudy} onChange={e => setSelectedStudy(e.target.value)}><option value="">{t("Choose a study to add", "Alege un studiu de adăugat")}</option>{data.studies.filter(s => !c.study_ids.includes(s.id)).map(s => <option value={s.id} key={s.id}>{s.title}</option>)}</select>
              <button type="button" className={action} disabled={!selectedStudy || busy} onClick={() => { void run("planning_set_collection_studies", { p_collection_id: c.id, p_study_ids: [...c.study_ids, selectedStudy] }).then(ok => { if (ok) setSelectedStudy(""); }); }}>{t("Add study", "Adaugă studiu")}</button>
            </div>
          </div>}
        </div>)}
        {!data.collections.length && <p className="text-sm text-slate-500">{t("No collections yet.", "Nu există colecții încă.")}</p>}
      </div>
    </details>
    </div>
  </details>;
}
