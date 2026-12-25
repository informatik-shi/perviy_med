"use client";

import { ActivityContext } from "./student-history";
import { useContext, useEffect, useState } from "react";
import { profileFields, russianSkills } from "./profile-fields";

type Lang = "ru" | "en";
type Profile = Record<string, unknown>;
const text = (lang: Lang, ru: string, en: string) => lang === "ru" ? ru : en;

async function fetchProfile(signal?: AbortSignal): Promise<Profile> {
  const response = await fetch("/api/profile", { credentials: "include", cache: "no-store", signal });
  if (!response.ok) throw new Error("Cannot load profile");
  const data = (await response.json()).profile;
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid profile");
  return data;
}

export function StudentProfilePanel({ lang, onSaved }: { lang: Lang; onSaved: (message: string) => void }) {
  const [profile, setProfile] = useState<Profile>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetchProfile(controller.signal).then((value) => { if (!controller.signal.aborted) setProfile(value); })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);
  function change(key: string, value: string) { setProfile((current) => ({ ...current, [key]: value })); setSaved(false); }
  async function retry() {
    setLoading(true); setLoadError(false);
    try { setProfile(await fetchProfile()); }
    catch { setLoadError(true); }
    finally { setLoading(false); }
  }
  async function save() {
    if (loading || loadError || busy) return;
    setBusy(true); setSaveError(false); setSaved(false);
    try {
      const response = await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ profile }) });
      if (!response.ok) throw new Error("Cannot save profile");
      setSaved(true); onSaved(text(lang, "Анкета сохранена", "Questionnaire saved"));
    } catch { setSaveError(true); }
    finally { setBusy(false); }
  }
  return <section className="page-panel profile-panel">
    <div className="panel-title-row"><div><span className="eyebrow">{text(lang, "АНКЕТА", "QUESTIONNAIRE")}</span><h1>{text(lang, "Анкета студента", "Student questionnaire")}</h1><p>{text(lang, "Заполните поля и ответьте на вопросы о русском языке. Затем сохраните анкету.", "Complete the fields and answer the questions about Russian, then save your questionnaire.")}</p></div></div>
    {loading && <p role="status">{text(lang, "Загружаем анкету…", "Loading questionnaire…")}</p>}
    {loadError && <div role="alert" className="login-error"><p>{text(lang, "Не удалось загрузить сохранённую анкету. Повторите загрузку, прежде чем редактировать данные.", "Could not load your saved questionnaire. Retry loading before editing your details.")}</p><button className="outline-button" disabled={loading} onClick={() => void retry()}>{text(lang, "Повторить загрузку", "Retry loading")}</button></div>}
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <fieldset className="profile-form-body" disabled={busy || loading || loadError}>
        <div className="profile-grid">{profileFields.map(([key, ru, en]) => <label className="form-field" key={key}>{text(lang, ru, en)}<input type={key === "birthDate" ? "date" : key === "email" || key === "parentEmail1" || key === "parentEmail2" ? "email" : key === "phone" ? "tel" : "text"} value={String(profile[key] ?? "")} onChange={(event) => change(key, event.target.value)} /></label>)}</div>
        <fieldset className="russian-skills"><legend>{text(lang, "Ваш уровень русского языка", "What is your level of Russian?")}</legend>
          {russianSkills.map(([key, ru, en]) => <fieldset className="russian-skill" key={key}><legend>{text(lang, ru, en)}</legend><div className="russian-answers">{(["yes", "no"] as const).map((value) => <label key={value}><input type="radio" name={key} value={value} checked={profile[key] === value} onChange={() => change(key, value)} />{text(lang, value === "yes" ? "Да" : "Нет", value === "yes" ? "Yes" : "No")}</label>)}</div></fieldset>)}
        </fieldset>
        <button type="submit" className="primary-button profile-save">{busy ? text(lang, "Сохраняем…", "Saving…") : text(lang, "Сохранить анкету", "Save questionnaire")}</button>
      </fieldset>
    </form>
    {saved && <p className="payment-success" role="status">{text(lang, "Анкета сохранена. Ответы доступны приёмной комиссии.", "Your questionnaire is saved. The admissions team can see your answers.")}</p>}
    {saveError && <p className="login-error" role="alert">{text(lang, "Не удалось сохранить анкету. Ваши ответы остались в форме — попробуйте ещё раз.", "Could not save the questionnaire. Your answers are still in the form — please try again.")}</p>}
  </section>;
}

export function ProfileSummary({ lang, profile: initialProfile = {}, studentId, expanded = false }: { lang: Lang; profile?: Profile; studentId?: number; expanded?: boolean }) {
  const [profile, setProfile] = useState<Profile>(initialProfile);
  const history = useContext(ActivityContext);
  function highlight(key: string) {
    const event = history.find(item => item.kind === "profile" && item.payload.changes.some(change => change.key === key));
    return event ? <span className="activity-flag">{event.unread ? text(lang, "Новое", "New") : text(lang, "Изменено в этот день", "Changed on this day")}</span> : null;
  }
  const [loadError, setLoadError] = useState(false);
  useEffect(() => {
    if (!studentId) return;
    const controller = new AbortController();
    void fetch(`/api/profile?studentId=${studentId}`, { credentials: "include", cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Cannot load questionnaire");
      const payload = await response.json();
      if (!controller.signal.aborted) setProfile(payload.profile || {});
    }).catch(() => { if (!controller.signal.aborted) setLoadError(true); });
    return () => controller.abort();
  }, [studentId]);
  const answer = (value: unknown) => value === "yes" ? text(lang, "Да", "Yes") : value === "no" ? text(lang, "Нет", "No") : text(lang, "Не указано", "Not specified");
  return <details className="profile-summary" open={expanded}><summary>{text(lang, "Анкета студента", "Student questionnaire")}</summary>
    {loadError && <p className="login-error" role="alert">{text(lang, "Не удалось обновить анкету. Закройте и заново откройте карточку студента.", "Could not refresh the questionnaire. Close and reopen the student record.")}</p>}
    <dl>{profileFields.map(([key, ru, en]) => <div key={key}><dt>{text(lang, ru, en)} {highlight(key)}</dt><dd>{String(profile[key] ?? "") || text(lang, "Не указано", "Not specified")}</dd></div>)}</dl>
    <h3>{text(lang, "Ваш уровень русского языка", "What is your level of Russian?")}</h3><dl>{russianSkills.map(([key, ru, en]) => <div key={key}><dt>{text(lang, ru, en)} {highlight(key)}</dt><dd>{answer(profile[key])}</dd></div>)}</dl>
    {profile.russianLevel != null && String(profile.russianLevel) && <p>{text(lang, "Ранее указанный уровень русского языка: ", "Previously stated Russian level: ")}{String(profile.russianLevel)}</p>}
  </details>;
}
