"use client";

import { useEffect, useRef, useState } from "react";
import { groupResults, type ExamPhoto, type ResultSort } from "./medical-results";

type Lang = "ru" | "en";
const text = (lang: Lang, ru: string, en: string) => lang === "ru" ? ru : en;
const formatTime = (photo: ExamPhoto, lang: Lang) => new Date(photo.uploaded_at * 1000).toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
  timeZone: "Europe/Moscow", dateStyle: "short", timeStyle: "short",
});
const photoUrl = (file: ExamPhoto) => "/api/medical-documents/" + file.id;

function PhotoViewer({ photos, lang, close }: { photos: ExamPhoto[]; lang: Lang; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const current = photos[index];
  useEffect(() => { dialog.current?.showModal(); }, []);
  function move(delta: number) {
    setFailed(false);
    setIndex((n) => Math.min(photos.length - 1, Math.max(0, n + delta)));
  }
  return <dialog ref={dialog} className="exam-viewer" aria-labelledby="exam-name" onClose={close}
    onKeyDown={(event) => {
      if (event.key === "ArrowLeft") move(-1);
      if (event.key === "ArrowRight") move(1);
    }}>
    <header>
      <div>
        <h2 id="exam-name">{current.full_name}</h2>
        <p>{current.student_id || current.login} · {formatTime(current, lang)} {text(lang, "МСК", "MSK")}</p>
      </div>
      <button type="button" className="outline-button" onClick={() => dialog.current?.close()}>{text(lang, "Закрыть", "Close")} ×</button>
    </header>
    <div className="exam-image">
      {failed ? <p role="alert">{text(lang, "Не удалось открыть фото. Обновите список и попробуйте ещё раз.", "Could not open the photo. Refresh the list and try again.")}</p> :
        <a key={current.id} href={photoUrl(current)} target="_blank" rel="noopener noreferrer">
          <img src={photoUrl(current)} alt={current.file_name} onError={() => setFailed(true)} />
        </a>}
    </div>
    <footer>
      <div className="exam-paging">
        <button type="button" className="outline-button" disabled={!index} onClick={() => move(-1)}>{text(lang, "Назад", "Previous")}</button>
        <span aria-live="polite">{index + 1} / {photos.length}</span>
        <button type="button" className="outline-button" disabled={index === photos.length - 1} onClick={() => move(1)}>{text(lang, "Далее", "Next")}</button>
      </div>
      <a href={photoUrl(current)} target="_blank" rel="noopener noreferrer">{text(lang, "Открыть в полном размере", "Open full size")}</a>
    </footer>
  </dialog>;
}

export function MedicalResultsPanel({ lang }: { lang: Lang }) {
  const [photos, setPhotos] = useState<ExamPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<ResultSort>("newest");
  const [selected, setSelected] = useState(new Set<number>());
  const [preview, setPreview] = useState<ExamPhoto[] | null>(null);
  const selectAll = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch("/api/medical-documents/exam-results", { credentials: "include", cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Cannot list medical results");
        const data = await response.json();
        if (!Array.isArray(data.documents)) throw new Error("Invalid medical results");
        if (!controller.signal.aborted) setPhotos(data.documents);
      } catch { if (!controller.signal.aborted) setFailed(true); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void refresh();
    return () => controller.abort();
  }, [revision]);

  const invalid = Boolean(from && to && from > to);
  const groups = groupResults(photos, search, from, to, sort);
  const chosen = groups.filter(([student]) => selected.has(student.user_id));
  const allChecked = groups.length > 0 && chosen.length === groups.length;
  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = chosen.length > 0 && !allChecked;
  }, [chosen.length, allChecked]);
  function clearSelection() { setSelected(new Set()); }
  function toggle(id: number) {
    setSelected((previous) => {
      const updated = new Set(previous);
      if (updated.has(id)) updated.delete(id);
      else updated.add(id);
      return updated;
    });
  }
  function reset() { setSearch(""); setFrom(""); setTo(""); clearSelection(); }
  return <div className="admin-content exam-results">
    <section className="admin-hero">
      <div>
        <p className="kicker">{text(lang, "Медицина", "Healthcare")}</p>
        <h1>{text(lang, "Результаты обследования", "Examination results")}</h1>
        <p className="hero-copy">{text(lang, "Миграционный центр на ул. Красного Текстильщика, 10–12. Даты и время загрузки указаны по Москве.", "Migration centre at 10–12 Krasnogo Tekstilshchika Street. Upload dates and times are shown in Moscow time.")}</p>
      </div>
      <button type="button" className="outline-button" disabled={loading} onClick={() => {
        setLoading(true); setFailed(false); clearSelection(); setRevision((n) => n + 1);
      }}>{text(lang, "Обновить список", "Refresh list")}</button>
    </section>
    <section className="panel exam-list" aria-label={text(lang, "Студенты, загрузившие результаты", "Students who uploaded results")}>
      <div className="exam-filters">
        <label>{text(lang, "Студент", "Student")}
          <input type="search" value={search} placeholder={text(lang, "ФИО, ID или логин", "Name, ID or login")} onChange={(e) => { setSearch(e.target.value); clearSelection(); }} />
        </label>
        <label>{text(lang, "Загружено с", "Uploaded from")}
          <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); clearSelection(); }} />
        </label>
        <label>{text(lang, "По дату включительно", "Through (inclusive)")}
          <input type="date" value={to} onChange={(e) => { setTo(e.target.value); clearSelection(); }} />
        </label>
        <label>{text(lang, "Сортировка", "Sort by")}
          <select value={sort} onChange={(e) => setSort(e.target.value as ResultSort)}>
            <option value="newest">{text(lang, "Сначала новые", "Newest first")}</option>
            <option value="earliest">{text(lang, "Сначала старые", "Oldest first")}</option>
            <option value="name">{text(lang, "По имени, А–Я", "Name, A–Z")}</option>
            <option value="reverse">{text(lang, "По имени, Я–А", "Name, Z–A")}</option>
          </select>
        </label>
        <button className="outline-button" type="button" onClick={reset}>{text(lang, "Сбросить", "Reset")}</button>
      </div>
      {loading ? <p role="status">{text(lang, "Загружаем список…", "Loading list…")}</p> :
        failed ? <p role="alert">{text(lang, "Не удалось загрузить результаты. Обновите список.", "Could not load results. Refresh the list.")}</p> :
        invalid ? <p role="alert">{text(lang, "Дата начала должна быть не позже даты окончания.", "The start date must not be later than the end date.")}</p> :
        !groups.length ? <p role="status">{!photos.length ? text(lang, "Пока никто не загрузил результаты.", "No results have been uploaded yet.") : text(lang, "По этим условиям загрузок нет.", "No uploads match these filters.")}</p> :
        <>
          <div className="exam-tools">
            <label><input ref={selectAll} type="checkbox" checked={allChecked} onChange={() => setSelected(allChecked ? new Set() : new Set(groups.map(([s]) => s.user_id)))} />{text(lang, "Выбрать всех", "Select all")}</label>
            <span aria-live="polite">{text(lang, "Выбрано", "Selected")} {chosen.length} / {groups.length}</span>
            <button type="button" className="primary-button" disabled={!chosen.length} onClick={() => setPreview(chosen.flat())}>{text(lang, "Просмотреть выбранные фото", "View selected photos")}</button>
          </div>
          <ul>{groups.map((files) => {
            const student = files[0];
            return <li key={student.user_id}>
              <label>
                <input type="checkbox" checked={selected.has(student.user_id)} onChange={() => toggle(student.user_id)} />
                <span><strong>{student.full_name}</strong><small>{student.student_id || student.login}</small></span>
              </label>
              <span>{formatTime(student, lang)}<small>{text(lang, "Последняя загрузка", "Latest upload")}</small></span>
              <button type="button" className="outline-button" onClick={() => setPreview(files)}>{text(lang, "Просмотреть фото", "View photos")} ({files.length})</button>
            </li>;
          })}</ul>
        </>}
    </section>
    {preview && <PhotoViewer photos={preview} lang={lang} close={() => setPreview(null)} />}
  </div>;
}
