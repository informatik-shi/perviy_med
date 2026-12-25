"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "./admin-controls";
import { audience, hasFilters, initialFilters, matchesRecipient, normalize, type Filters, type Mode, type Recipient } from "./announcement-filters";
import { routeSteps } from "./route-steps";

type Lang = "ru" | "en";
const translate = (lang: Lang) => (ru: string, en: string) => lang === "ru" ? ru : en;
const modes = [["group", "По фильтрам", "By filters"], ["all", "Все студенты", "All students"], ["manual", "Вручную", "Manually"]] as const;
const documents = [
  ["ticket", "Авиабилет", "Flight ticket"], ["registration", "Регистрация", "Registration"],
  ["ovir_certificate", "Справка из ОВИРа", "OVIR certificate"], ["receipt", "Чек об оплате", "Payment receipt"],
  ["results", "Дата получения медрезультатов", "Medical result collection date"],
  ["exam_results", "Результаты медобследования", "Medical test results"],
  ["green_card", "Зелёная карта", "Green card"], ["clearance", "Допуск к занятиям", "Medical clearance"],
  ["snils", "СНИЛС", "SNILS"],
] as const;
type Option = readonly [string, string, string];
const stageStates: Option[] = [
  ["verified", "Подтверждён", "Verified"], ["unverified", "Не подтверждён", "Not verified"],
  ["pending", "На проверке", "Awaiting review"], ["missing", "Без отметки", "Not marked"],
];
const fileStates: Option[] = [["yes", "Загружен", "Uploaded"], ["no", "Не загружен", "Not uploaded"]];

function GroupSummary({ filters: f, lang, students }: { filters: Filters; lang: Lang; students: Recipient[] }) {
  const t = translate(lang);
  const name = (list: readonly Option[], key: string) => {
    const option = list.find(([id]) => id === key);
    return option ? t(option[1], option[2]) : "";
  };
  const stage = routeSteps.find(step => String(step.id) === f.stage);
  const parts = [
    f.query.trim() && "«" + f.query.trim() + "»",
    f.country && (f.country === "-" ? t("Страна не указана", "Country unspecified") : students.find(s => normalize(s.country) === f.country)?.country || f.country),
    f.track && (f.track === "onsite" ? t("Очное обучение", "On-site") : t("Дистанционное обучение", "Distance")),
    f.visa && (f.visa === "yes" ? t("Виза загружена", "Visa uploaded") : t("Виза не загружена", "Visa missing")),
    f.medical && t("Медосмотр", "Medical exam") + " — " + name(stageStates, f.medical).toLowerCase(),
    f.profile && (f.profile === "yes" ? t("Анкета сохранена", "Questionnaire saved") : t("Анкета не сохранена", "Questionnaire not saved")),
    f.document && name(documents, f.document) + " — " + (f.uploaded === "yes" ? t("файл загружен", "uploaded") : t("нет файла", "missing")),
    stage && t(stage.title, stage.titleEn) + " — " + name(stageStates, f.status).toLowerCase(),
  ];
  return <p className="audience-summary">{parts.filter(Boolean).join(" · ")}</p>;
}

function RecipientFilters({ lang, students, filters, change }: {
  lang: Lang; students: Recipient[]; filters: Filters; change: (value: Filters) => void;
}) {
  const t = translate(lang);
  const countries = useMemo(() => {
    const names = new Map<string, string>();
    for (const student of students) {
      const country = student.country.trim();
      names.set(normalize(country) || "-", country || t("Не указана", "Unspecified"));
    }
    return [...names].sort((a, b) => a[1].localeCompare(b[1], lang));
  }, [students, lang]);
  const set = (key: keyof Filters, value: string) => change({ ...filters, [key]: value });
  const select = (key: keyof Filters, label: string, options: readonly Option[], any?: string) =>
    <label>{label}<select value={filters[key]} onChange={event => set(key, event.target.value)}>
      {any && <option value="">{any}</option>}
      {options.map(([value, ru, en]) => <option value={value} key={value}>{t(ru, en)}</option>)}
    </select></label>;
  const any = t("Любой статус", "Any status");
  return <>
    <div className="audience-filters">
      <label>{t("Поиск", "Search")}<input type="search" value={filters.query} onChange={e => set("query", e.target.value)} placeholder={t("Имя, ID, логин или страна", "Name, ID, login or country")} /></label>
      {select("country", t("Страна", "Country"), countries.map(([key, name]) => [key, name, name]), t("Все страны", "All countries"))}
      {select("track", t("Формат обучения", "Study format"), [["onsite", "Очный", "On-site"], ["distance", "Дистанционный", "Distance"]], t("Все форматы", "All formats"))}
      {select("visa", t("Однократная виза", "Single-entry visa"), [["yes", "Загружена", "Uploaded"], ["no", "Не загружена", "Not uploaded"]], any)}
      {select("medical", t("Медосмотр в миграционном центре", "Migration centre medical exam"), [
        ["verified", "Пройден", "Passed"], ["unverified", "Не пройден", "Not passed"], ...stageStates.slice(2),
      ], any)}
      {select("profile", t("Анкета", "Questionnaire"), [["yes", "Сохранена", "Saved"], ["no", "Не сохранена", "Not saved"]], any)}
    </div>
    <p className="audience-help">{t("Медосмотр считается пройденным после подтверждения администратором. Фильтр «Не пройден» включает тех, кто ждёт проверки.", "An exam is complete once staff verify it. “Not passed” includes students awaiting review.")}</p>
    <details className="audience-extra">
      <summary>{t("Другие документы и этапы маршрута", "Other documents and route stages")}{(filters.document || filters.stage) && <span> · {t("Фильтры включены", "Filters active")}</span>}</summary>
      <div className="audience-pair">
        {select("document", t("Документ", "Document"), documents, t("Любой документ", "Any document"))}
        {filters.document && select("uploaded", t("Загрузка файла", "Upload status"), fileStates)}
      </div>
      <div className="audience-pair">
        {select("stage", t("Этап маршрута", "Route stage"), routeSteps.map((step, index) => [String(step.id), (index + 1) + ". " + step.title, (index + 1) + ". " + step.titleEn]), t("Любой этап", "Any stage"))}
        {filters.stage && select("status", t("Статус этапа", "Stage status"), stageStates)}
      </div>
    </details>
  </>;
}

function Students({ rows, lang, picked, toggle }: {
  rows: Recipient[]; lang: Lang; picked?: Set<number>; toggle?: (id: number) => void;
}) {
  const t = translate(lang);
  const [limit, setLimit] = useState(40);
  return <div className="recipient-list">
    {rows.slice(0, limit).map(item => {
      const caption = <span><strong>{item.full_name}</strong><small>{[item.student_id || item.login, item.country, item.track === "distance" ? t("Дистанционный", "Distance") : t("Очный", "On-site")].filter(Boolean).join(" · ")}</small></span>;
      return toggle && picked ? <label className="recipient-item" key={item.id}>
        <input type="checkbox" checked={picked.has(item.id)} onChange={() => toggle(item.id)} />{caption}
      </label> : <div className="recipient-item" key={item.id}>{caption}</div>;
    })}
    {rows.length > limit && <button type="button" className="outline-button" onClick={() => setLimit(n => n + 40)}>{t("Показать ещё", "Show more")} · {rows.length - limit}</button>}
  </div>;
}

async function roster(signal?: AbortSignal): Promise<Recipient[]> {
  const response = await fetch("/api/announcement-recipients", { cache: "no-store", signal });
  if (!response.ok) throw new Error();
  return (await response.json()).students;
}

export function AnnouncementComposer({ lang, onSent }: { lang: Lang; onSent: () => void }) {
  const t = translate(lang);
  const [students, setStudents] = useState<Recipient[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState<Mode>("group");
  const [filters, setFilters] = useState(initialFilters);
  const [picked, setPicked] = useState(new Set<number>());
  const [onlyPicked, setOnlyPicked] = useState(false);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<Recipient[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const sending = useRef(false);
  const requestKey = useRef({ content: "", token: "" });
  const review = useRef<HTMLDivElement>(null);
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setFailed(false);
    try {
      const rows = await roster(signal);
      if (!signal?.aborted) setStudents(rows);
    } catch { if (!signal?.aborted) setFailed(true); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  useEffect(() => { if (preview) review.current?.focus(); }, [preview]);

  const filtered = useMemo(() => students.filter(row => matchesRecipient(row, filters)), [students, filters]);
  const chosen = useMemo(() => audience(mode, students, filtered, filters, picked), [mode, students, filtered, filters, picked]);
  const rows = onlyPicked ? chosen : filtered;
  function edit() { setPreview(null); setNotice(""); setError(""); }
  function changeFilters(value: Filters) { edit(); setFilters(value); setOnlyPicked(false); }
  function switchMode(next: Mode, selected: Recipient[] = []) {
    if (mode === next) return;
    edit(); setMode(next); setOnlyPicked(false);
    setPicked(new Set(selected.map(row => row.id)));
    if (next === "all" || mode === "all") setFilters(initialFilters);
  }
  function toggle(id: number) {
    edit();
    const next = new Set(picked);
    if (next.has(id)) next.delete(id); else next.add(id);
    setPicked(next);
    if (!next.size) setOnlyPicked(false);
  }
  async function check() {
    if (!chosen.length || busy) return;
    edit(); setBusy(true);
    try {
      const fresh = await roster();
      const recipients = audience(mode, fresh, fresh.filter(row => matchesRecipient(row, filters)), filters, picked);
      setStudents(fresh);
      const currentIds = new Set(chosen.map(row => row.id));
      if (recipients.length !== chosen.length || recipients.some(row => !currentIds.has(row.id))) {
        if (mode === "manual") setPicked(new Set(recipients.map(row => row.id)));
        setError(t("Состав группы изменился. Проверьте обновлённый список получателей.", "The group has changed. Check the updated recipient list."));
      } else setPreview(recipients);
    } catch { setError(t("Не удалось проверить получателей. Попробуйте ещё раз.", "Could not verify the recipient list. Try again.")); }
    finally { setBusy(false); }
  }
  async function send() {
    if (sending.current || !preview?.length || !title.trim() || !message.trim()) return;
    sending.current = true; setBusy(true); setError(""); setNotice("");
    const payload = { title: title.trim(), message: message.trim(), studentIds: preview.map(item => item.id).sort((a, b) => a - b) };
    const content = JSON.stringify(payload);
    if (requestKey.current.content !== content) requestKey.current = { content, token: Array.from(crypto.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, "0")).join("") };
    try {
      const response = await fetch("/api/announcements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, clientToken: requestKey.current.token }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || t("Не удалось отправить уведомление.", "Could not send notification."));
      setNotice(t(`Уведомление отправлено. Получателей — ${result.recipientCount}.`, `Notification sent to ${result.recipientCount} students.`));
      setTitle(""); setMessage(""); setPicked(new Set()); setPreview(null); setMode("group"); setOnlyPicked(false); setFilters(initialFilters);
      requestKey.current = { content: "", token: "" };
      onSent();
    } catch (failure) { setError(failure instanceof Error ? failure.message : t("Не удалось отправить. Повторите попытку.", "Could not send. Try again.")); }
    finally { sending.current = false; setBusy(false); }
  }

  return <section className="page-panel announcement-composer">
    <fieldset disabled={busy || loading || failed} className="audience">
      <legend>{t("1. Кому отправить", "1. Recipients")}</legend>
      <div className="audience-modes">
        {modes.map(([key, ru, en]) => <button key={key} type="button" aria-pressed={mode === key} onClick={() => switchMode(key)}>
          {t(ru, en)}{key === "all" && !loading && !failed && <span>{students.length}</span>}
        </button>)}
      </div>
      {loading ? <p role="status">{t("Загружаем студентов…", "Loading students…")}</p> : failed ? null :
        !students.length ? <p>{t("Пока нет зарегистрированных студентов.", "No registered students yet.")}</p> : <>
          {mode !== "all" && <>
            <div className="audience-tools">
              <strong>{mode === "group" ? t("Должны совпасть все условия", "Match all conditions") : t("Найдите и отметьте студентов", "Find and select students")}</strong>
              <button type="button" className="audience-link" disabled={!hasFilters(filters)} onClick={() => changeFilters(initialFilters)}>{t("Сбросить фильтры", "Reset filters")}</button>
            </div>
            <RecipientFilters lang={lang} students={students} filters={filters} change={changeFilters} />
          </>}
          {mode === "manual" ? <>
            <div className="audience-tools">
              <strong aria-live="polite">{t("Выбрано", "Selected")} · {chosen.length}</strong>
              <button className="audience-link" type="button" disabled={!picked.size} onClick={() => setOnlyPicked(!onlyPicked)}>{onlyPicked ? t("К поиску", "Back to search") : t("Только выбранные", "Selected only")}</button>
              {!onlyPicked && <button className="audience-link" type="button" disabled={!filtered.length} onClick={() => { edit(); setPicked(new Set([...picked, ...filtered.map(item => item.id)])); }}>{t("Добавить найденных", "Add matches")} ({filtered.length})</button>}
              <button className="audience-link" type="button" disabled={!picked.size} onClick={() => { edit(); setOnlyPicked(false); setPicked(new Set()); }}>{t("Снять выбор", "Clear selection")}</button>
            </div>
            {!!picked.size && <p className="audience-help">{t("При поиске выбор сохраняется. Проверьте всех адресатов в списке «Только выбранные».", "Selection is kept across searches. Check everyone under Selected only.")}</p>}
            {rows.length ? <Students key={onlyPicked ? "picked" : JSON.stringify(filters)} rows={rows} picked={picked} toggle={toggle} lang={lang} /> : <p>{t("Совпадений нет.", "No matches.")}</p>}
          </> : mode === "group" && !hasFilters(filters) ? <p className="audience-empty">{t("Выберите хотя бы одно условие, чтобы собрать группу.", "Choose one or more conditions to create a group.")}</p>
            : <div className="audience-result" key={mode + JSON.stringify(filters)}>
              <div className="audience-tools">
                <strong aria-live="polite">{mode === "all" ? t("Все студенты", "All students") : t("Подходят под условия", "Matching students")} · {chosen.length}</strong>
                {!!chosen.length && <button type="button" className="audience-link" onClick={() => switchMode("manual", chosen)}>{t("Изменить вручную", "Edit selection")}</button>}
              </div>
              {mode === "group" && <GroupSummary filters={filters} lang={lang} students={students} />}
              {chosen.length ? <details><summary>{t("Показать получателей", "Show recipients")}</summary><Students rows={chosen} lang={lang} /></details> : <p>{t("Измените условия или сбросьте фильтры.", "Change or reset the filters.")}</p>}
            </div>}
        </>}
    </fieldset>
    {failed && <div role="alert">{t("Не удалось загрузить список студентов.", "Could not load students.")} <button type="button" className="outline-button" onClick={() => void load()}>{t("Повторить", "Retry")}</button></div>}
    <fieldset disabled={busy} className="announcement-write">
      <legend>{t("2. Уведомление", "2. Notification")}</legend>
      <label>{t("Заголовок", "Title")}<input maxLength={190} value={title} onChange={e => { edit(); setTitle(e.target.value); }} placeholder={t("Встреча с деканатом", "Meeting with the dean’s office")} /></label>
      <label>{t("Текст уведомления", "Notification text")}<textarea rows={5} maxLength={10000} value={message} onChange={e => { edit(); setMessage(e.target.value); }} placeholder={t("Что нужно знать или сделать студентам?", "What should students know or do?")} /></label>
    </fieldset>
    {!preview ? <button className="primary-button audience-check" type="button" disabled={busy || !chosen.length || !title.trim() || !message.trim()} onClick={() => void check()}>
      {busy ? t("Проверяем…", "Checking…") : t("Проверить уведомление", "Preview notification")} · {chosen.length}
    </button> : <div className="announcement-preview" ref={review} tabIndex={-1}>
      <h3>{t("Проверьте перед отправкой", "Review before sending")}</h3>
      {mode === "group" && <GroupSummary filters={filters} lang={lang} students={students} />}
      <details><summary>{mode === "all" ? t("Все студенты", "All students") : t("Получатели", "Recipients")} · {preview.length}</summary><Students rows={preview} lang={lang} /></details>
      <h3>{title.trim()}</h3><p className="notification-body">{message.trim()}</p>
      <div className="notification-actions">
        <button type="button" className="primary-button" disabled={busy} onClick={() => void send()}><Icon name="notifications" />{busy ? t("Отправляем…", "Sending…") : mode === "all" ? t("Отправить всем", "Send to all") : t("Отправить выбранным", "Send to selected")} ({preview.length})</button>
        <button type="button" className="outline-button" disabled={busy} onClick={() => setPreview(null)}>{t("Вернуться к редактированию", "Back to editing")}</button>
      </div>
    </div>}
    {notice && <p className="payment-success" role="status">{notice}</p>}
    {error && <p className="login-error" role="alert">{error}</p>}
  </section>;
}
