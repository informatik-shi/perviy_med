"use client";

import { useCallback, useEffect, useState } from "react";
import type { HistoryStudent } from "./student-history";
import { matchesStudent, StaffSearch } from "./admin-controls";
import { questionnaireCsv, type ProfileStudent } from "./profile-export";

type Lang = "ru" | "en";
const label = (lang: Lang, ru: string, en: string) => lang === "ru" ? ru : en;
const value = (student: ProfileStudent, key: string) => String(student.profile?.[key] ?? "");

async function fetchStudents(signal?: AbortSignal): Promise<ProfileStudent[]> {
  const response = await fetch("/api/students", { credentials: "include", cache: "no-store", signal });
  if (!response.ok) throw new Error("Cannot load questionnaires");
  const payload = await response.json();
  if (!Array.isArray(payload.students)) throw new Error("Invalid questionnaire list");
  return payload.students;
}

export function ProfileOverview({ lang, updated, onOpen }: { lang: Lang; updated: Set<number>; onOpen?: (item: HistoryStudent) => void }) {
  const [query, setQuery] = useState("");
  const [students, setStudents] = useState<ProfileStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setLoadError(false);
    try {
      const rows = await fetchStudents(signal);
      if (!signal?.aborted) setStudents(rows);
    } catch { if (!signal?.aborted) setLoadError(true); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function download() {
    if (exporting || loading || loadError) return;
    setExporting(true); setExportError(false); setDownloaded(false);
    try {
      const rows = await fetchStudents();
      const url = URL.createObjectURL(new Blob([questionnaireCsv(rows, lang)], { type: "text/csv;charset=utf-8;" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `student-questionnaires-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setStudents(rows); setDownloaded(true);
    } catch { setExportError(true); }
    finally { setExporting(false); }
  }

  function nameCell(student: ProfileStudent) {
    const name = <span><strong>{student.full_name}</strong>{updated.has(student.id) && <span className="activity-flag">{label(lang, "Новое", "New")}</span>}<small>{student.student_id || student.login}</small></span>;
    return onOpen ? <button className="student-cell profile-open" type="button" onClick={() => onOpen({ ...student, user_id: student.id, student_id: student.student_id || student.login, country: student.country || "" })}>{name}<span aria-hidden="true">›</span></button> : <div className="student-cell">{name}</div>;
  }
  const filtered = students.filter(student => matchesStudent(query, student.full_name, student.student_id, student.login, value(student, "email"), student.email, value(student, "parentEmail1"), value(student, "parentEmail2")));
  const headings = [label(lang, "Студент", "Student"), label(lang, "Формат", "Format"), label(lang, "Страна", "Country"), label(lang, "Email студента", "Student email"), label(lang, "Email родителя 1", "Parent 1 email"), label(lang, "Email родителя 2", "Parent 2 email")];
  return <div className="admin-content questionnaire-content">
    <section className="admin-hero">
      <div><p className="kicker">{label(lang, "Панель приёмной комиссии", "Admissions panel")}</p><h1>{label(lang, "Анкеты студентов", "Student questionnaires")}</h1><p className="hero-copy">{label(lang, "Общая таблица по всем студентам очного и дистанционного формата. В выгрузку входят все поля анкеты, контакты родителей и ответы о русском языке.", "One table for all on-site and distance students. The download includes every questionnaire field, parent contacts and answers about Russian.")}</p></div>
      <div className="admin-actions"><button type="button" className="outline-button" disabled={loading || exporting} onClick={() => { setDownloaded(false); void load(); }}>{label(lang, "Обновить", "Refresh")}</button><button type="button" className="primary-button export-button" disabled={loading || loadError || exporting} onClick={() => void download()}><span aria-hidden="true">⇩</span> {exporting ? label(lang, "Подготавливаем…", "Preparing…") : label(lang, "Скачать сводную таблицу", "Download summary table")}</button></div>
    </section>
    <p className="questionnaire-file-hint">{label(lang, "Файл CSV открывается в Excel. Перед скачиванием загружаются актуальные ответы всех студентов.", "The CSV file opens in Excel. Answers from all students are refreshed before downloading.")}</p>
    {loading && <p role="status">{label(lang, "Загружаем анкеты…", "Loading questionnaires…")}</p>}
    {loadError && <p role="alert" className="login-error">{label(lang, "Не удалось загрузить анкеты. Нажмите «Обновить», чтобы повторить.", "Could not load questionnaires. Click Refresh to retry.")}</p>}
    {exportError && <p role="alert" className="login-error">{label(lang, "Не удалось скачать таблицу. Попробуйте ещё раз.", "Could not download the table. Please try again.")}</p>}
    {downloaded && <p role="status" className="payment-success">{label(lang, `Таблица подготовлена. Студентов: ${students.length}.`, `Table prepared. Students: ${students.length}.`)}</p>}
    {!loading && !loadError && <section className="admin-table-card panel">
      <div className="staff-list-header"><h2>{label(lang, "Студенты", "Students")} <small aria-live="polite">{filtered.length}</small></h2><StaffSearch lang={lang} value={query} onChange={setQuery} /></div>
      <div className="admin-table-wrap"><table className="admin-table questionnaire-table"><thead><tr>
        {headings.map((heading) => <th scope="col" key={heading}>{heading}</th>)}
      </tr></thead><tbody>{filtered.map((student) => <tr key={student.id}>
        <td>{nameCell(student)}</td>
        {[student.track === "distance" ? label(lang, "Дистанционный", "Distance") : label(lang, "Очный", "On-site"),
          value(student, "homeCountry") || student.country, value(student, "email") || student.email,
          value(student, "parentEmail1"), value(student, "parentEmail2")].map((answer, index) =>
          <td key={headings[index + 1]}><span className="cell-caption">{headings[index + 1]}</span><span>{answer || "—"}</span></td>)}
      </tr>)}</tbody></table>{filtered.length === 0 && students.length > 0 && <p className="empty-state">{label(lang, "Ничего не найдено.", "No matches.")}</p>}{students.length === 0 && <p className="empty-state">{label(lang, "Студенты ещё не зарегистрированы.", "No students registered yet.")}</p>}</div>
      <div className="admin-table-footer">{label(lang, "В скачиваемой таблице — все вопросы и ответы анкеты каждого студента, включая незаполненные анкеты.", "The download includes all questionnaire questions and answers for every student, including students with empty questionnaires.")}</div>
    </section>}
  </div>;
}
