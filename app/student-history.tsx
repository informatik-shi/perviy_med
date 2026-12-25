"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { profileFields, russianSkills } from "./profile-fields";
import { routeSteps } from "./route-steps";
import { Icon, StaffSearch } from "./admin-controls";

type Lang = "ru" | "en";
const t = (lang: Lang, ru: string, en: string) => lang === "ru" ? ru : en;
const api = "/api/student-history";
const changesEvent = "student-history-reviewed";
type Badge = { user_id: number; days: number; profile: number; latest: number };
export type HistoryStudent = {
  user_id: number; full_name: string; student_id: string; login: string;
  track: "onsite" | "distance"; country: string | null; email: string | null;
};
type Day = HistoryStudent & {
  day: string; time: string; total: number; unread: number; profiles: number; stages: number; documents: number; messages: number;
};
type Field = { key: string; before: string; after: string };
type Activity = { id: number; unread: number; occurred: string } & (
  | { kind: "profile"; payload: { changes: Field[] } }
  | { kind: "progress"; payload: { changes: Field[]; step: number; track: string } }
  | { kind: "document"; payload: { kind: string; fileId: number; name: string } }
  | { kind: "message"; message: string }
);

const docs: Record<string, [string, string, string]> = {
  visa: ["migration", "Виза", "Visa"], ticket: ["migration", "Билет", "Ticket"], registration: ["migration", "Регистрация", "Registration"],
  ovir_certificate: ["migration", "Справка из ОВИРа о подаче документов на годовую визу", "OVIR certificate for the one-year visa application"],
  receipt: ["payment", "Чек об оплате", "Payment receipt"], snils: ["services", "СНИЛС", "SNILS"],
  results: ["medical", "Дата получения результатов", "Collection date"], green_card: ["medical", "Зелёная карта", "Green card"],
  exam_results: ["medical", "Результаты обследования", "Examination results"], clearance: ["medical", "Допуск к занятиям", "Medical clearance"],
};

export function useHistoryBadges(adminId?: number) {
  const [students, setStudents] = useState<Badge[]>([]);
  useEffect(() => {
    setStudents([]);
    if (!adminId) return;
    let controller: AbortController | undefined;
    async function refresh() {
      if (document.hidden) return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch(api + "/badges", { signal: request.signal, cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        if (!request.signal.aborted) setStudents(data.students);
      } catch { /* Retry on next refresh. */ }
    }
    void refresh();
    const timer = window.setInterval(refresh, 20000);
    window.addEventListener(changesEvent, refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller?.abort(); clearInterval(timer);
      window.removeEventListener(changesEvent, refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [adminId]);
  return students;
}

export const ActivityContext = createContext<Activity[]>([]);
export function DocumentBadge({ kind, id, lang }: { kind: string; id: number; lang: Lang }) {
  const events = useContext(ActivityContext);
  const event = events.find(item => item.kind === "document" && item.payload.kind === kind && item.payload.fileId === id);
  return event ? <span className="activity-flag">{event.unread ? t(lang, "Новое", "New") : t(lang, "За этот день", "From this day")}</span> : null;
}

function localDay(day: string, lang: Lang) { return lang === "ru" ? day.split("-").reverse().join(".") : day; }
function formatChange(change: Field, lang: Lang) {
  const field = [...profileFields, ...russianSkills].find(([key]) => key === change.key);
  const name = field ? field[lang === "ru" ? 1 : 2]
    : change.key === "completed" ? t(lang, "Отметка студента", "Student status")
    : change.key === "studentDate" ? t(lang, "Дата", "Date")
    : change.key === "answer" ? t(lang, "Ответ", "Answer") : change.key;
  function show(value: string) {
    if (!value) return "—";
    if (change.key === "completed") return value === "1" ? t(lang, "Выполнено", "Done") : t(lang, "Не выполнено", "Not done");
    if (russianSkills.some(([key]) => change.key === key)) return value === "yes" ? t(lang, "Да", "Yes") : t(lang, "Нет", "No");
    if (["studentDate", "birthDate"].includes(change.key)) return localDay(value, lang);
    return value;
  }
  return <div key={change.key} className="activity-field">
    <dt>{name}</dt><dd>{change.before && <><del>{show(change.before)}</del> → </>}<strong>{change.after ? show(change.after) : t(lang, "Удалено", "Cleared")}</strong></dd>
  </div>;
}

function ActivityItem({ event, lang }: { event: Activity; lang: Lang }) {
  const step = event.kind === "progress" ? routeSteps.find(s => s.id === event.payload.step) : null;
  const file = event.kind === "document" ? docs[event.payload.kind] : null;
  const title = event.kind === "profile" ? t(lang, "Анкета", "Questionnaire")
    : event.kind === "message" ? t(lang, "Сообщение", "Message")
    : file ? t(lang, file[1], file[2])
    : step ? t(lang, step.title, step.titleEn) : t(lang, "Этап маршрута", "Stage");
  return <li>
    <div className="activity-item-title">
      <time>{event.occurred.slice(11, 16)}</time><strong>{title}</strong>
      {!!event.unread && <span className="activity-flag">{t(lang, "Новое", "New")}</span>}
    </div>
    {event.kind === "document" && file && <a className="activity-file" href={`/api/${file[0]}-documents/${event.payload.fileId}`} target="_blank" rel="noopener noreferrer">
      {t(lang, "Открыть файл", "Open file")} · {event.payload.name} ↗</a>}
    {event.kind === "message" && <p className="activity-body">{event.message}</p>}
    {(event.kind === "profile" || event.kind === "progress") && <dl>{event.payload.changes.map(change => formatChange(change, lang))}</dl>}
  </li>;
}

export function useRecordHistory(studentId?: number, day?: string, includeReviewed = false) {
  const [events, setEvents] = useState<Activity[]>([]);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!studentId) return;
    const controller = new AbortController();
    setReady(false); setFailed(false);
    void fetch(api + "/events?studentId=" + studentId + (day ? "&day=" + day : includeReviewed ? "&all=1" : ""), { signal: controller.signal, cache: "no-store" })
      .then(async res => {
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (!controller.signal.aborted) { setEvents(data.events); setReady(true); }
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [studentId, day, includeReviewed, revision]);
  async function mark(items: Activity[]) {
    if (busy || !studentId) return;
    setBusy(true); setFailed(false);
    const ids = items.filter(item => item.unread).map(item => item.id);
    try {
      for (let i=0; i<ids.length; i+=500) {
        const response = await fetch(api + "/read?studentId=" + studentId, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: ids.slice(i, i+500) }),
        });
        if (!response.ok) throw new Error();
      }
      const seen = new Set(ids);
      setEvents(current => current.map(item => seen.has(item.id) ? { ...item, unread: 0 } : item));
      window.dispatchEvent(new Event(changesEvent));
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  return { events, failed, ready, busy, mark, retry: () => setRevision(n => n+1) };
}

export function HistoryPanel({ lang, onOpen, revision }: {
  lang: Lang; onOpen: (student: Day, day: string) => void; revision: string;
}) {
  const [query, setQuery] = useState("");
  const [unread, setUnread] = useState(false);
  const [limit, setLimit] = useState(30);
  const [days, setDays] = useState<Day[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const refresh = useCallback(() => setReload(n => n + 1), []);
  useEffect(() => {
    window.addEventListener(changesEvent, refresh);
    return () => window.removeEventListener(changesEvent, refresh);
  }, [refresh]);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ q: query, unread: unread ? "1" : "0", limit: String(limit) });
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch(api + "?" + params, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted) { setDays(data.updates); setMore(data.more); setError(false); }
      } catch { if (!controller.signal.aborted) setError(true); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, query ? 220 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, unread, limit, revision, reload]);
  return <div className="admin-content history-content">
    <section className="admin-hero"><div>
      <h1>{t(lang, "История обновлений", "Update history")}</h1>
      <p className="hero-copy">{t(lang, "Все действия студента за день собраны в одной записи. Время московское.", "One entry per student per day. Times are shown in Moscow time.")}</p>
    </div><button className="outline-button" disabled={loading} onClick={refresh}>{t(lang, "Обновить", "Refresh")}</button></section>
    <div className="history-tools">
      <StaffSearch lang={lang} value={query} onChange={value => { setQuery(value); setLimit(30); }} />
      <label className="pending-only"><input type="checkbox" checked={unread} onChange={e => { setUnread(e.target.checked); setLimit(30); }} />{t(lang, "Только новые", "New only")}</label>
    </div>
    {error ? <p role="alert">{t(lang, "Не удалось получить историю. Обновите список.", "Could not load history. Refresh the list.")}</p> :
      !days.length ? <p role="status" className="empty-state">{loading ? t(lang, "Загрузка…", "Loading…") : t(lang, "Нет обновлений", "No updates")}</p> :
      <ol className="history-feed" aria-busy={loading}>
        {days.map(row => <li key={row.user_id + "-" + row.day}>
          <button type="button" className="history-row" onClick={() => onOpen(row, row.day)}>
            <span className="history-date">{localDay(row.day, lang)} · {row.time}</span>
            <span className="history-person"><strong>{row.full_name}</strong><small>{row.student_id || row.login} · {row.track === "distance" ? t(lang, "Дистанционный", "Distance") : t(lang, "Очный", "On-site")}</small></span>
            <span className="history-types">{[[row.profiles, "Анкета", "Profile"], [row.documents, "Файлы", "Files"], [row.stages, "Этапы", "Stages"], [row.messages, "Чат", "Chat"]].map(([count, ru, en]) =>
              Number(count) > 0 && <span key={ru}>{lang === "ru" ? ru : en} · {count}</span>)}</span>
            {row.unread > 0 ? <span className="activity-flag">{t(lang, "Новые", "New")} · {row.unread}</span> : <span className="history-read">{t(lang, "Просмотрено", "Reviewed")}</span>}
            <Icon name="next" />
          </button>
        </li>)}
      </ol>}
    {more && !error && <button className="outline-button" disabled={loading} onClick={() => setLimit(n => Math.min(n + 30, 10000))}>{t(lang, "Показать ещё", "Show more")}</button>}
  </div>;
}

export function ActivityLog({ lang, events }: { lang: Lang; events: Activity[] }) {
  if (!events.length) return <p className="empty-state">{t(lang, "История пока пуста", "No activity yet")}</p>;
  return <ol className="activity-log">
    {events.map((event, index) => {
      const current = event.occurred.slice(0, 10);
      return <li key={event.id}>
        {current !== events[index-1]?.occurred.slice(0, 10) && <h3>{localDay(current, lang)} · {t(lang, "МСК", "MSK")}</h3>}
        <ul><ActivityItem event={event} lang={lang} /></ul>
      </li>;
    })}
  </ol>;
}
