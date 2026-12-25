"use client";

import { useEffect, useRef, type ReactNode } from "react";

type Lang = "ru" | "en";
const paths = {
  history: "M3 11a9 9 0 1 1 2.4 7M3 5v6h6M12 7v5l3 2",
  admin: "M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M13 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0 M16 4a3.5 3.5 0 0 1 0 6.5 M18 15a4 4 0 0 1 3 4v2",
  profile: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Zm0 0v6h6M8 13h8m-8 4h6",
  medicine: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z",
  messages: "M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2Zm3 5h8m-8 4h5",
  notifications: "M18 10a6 6 0 1 0-12 0c0 3-1 5-2 7h16c-1-2-2-4-2-7Zm-8 10a2.5 2.5 0 0 0 4 0M12 2v2",
  exit: "M10 4H5v16h5m5-13 5 5-5 5m5-5H9",
  search: "M16 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0Zm-2 5 6 6",
  add: "M5 12h14M12 5v14",
  more: "M5 12h.2M12 12h.2M19 12h.2",
  next: "m9 6 6 6-6 6",
  close: "m6 6 12 12M6 18 18 6",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg className="staff-icon" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3.5 : 1.8} strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

const sections = [
  ["admin", "Студенты", "Students", "Таблица студентов", "Student table"],
  ["history", "История", "History", "История", "History"],
  ["profile", "Анкеты", "Forms", "Анкета", "Questionnaire"],
  ["medicine", "Медицина", "Health", "Медицина", "Healthcare"],
  ["messages", "Чаты", "Chats", "Сообщения", "Messages"],
  ["notifications", "Рассылка", "Notices", "Уведомления", "Notifications"],
] as const;
type StaffView = typeof sections[number][0];

export function StaffNavigation({ lang, view, readOnly, unread, updates, navigate }: {
  lang: Lang; view: string; readOnly: boolean; unread: number; updates: number; navigate: (next: StaffView) => void;
}) {
  const active = sections.find(([key]) => key === view && !(readOnly && (key === "medicine" || key === "history")))?.[0] ?? "admin";
  return sections.map(([key, shortRu, shortEn, ru, en]) => {
    if ((key === "medicine" || key === "history") && readOnly) return null;
    const caption = lang === "ru" ? ru : en;
    const count = key === "messages" ? unread : key === "history" ? updates : 0;
    return <button key={key} type="button" className={active === key ? "nav-item active" : "nav-item"}
      onClick={() => navigate(key)} aria-current={active === key ? "page" : undefined}
      aria-label={count ? caption + " (" + count + ")" : caption} title={caption}>
      <Icon name={key} />
      <span className="staff-full">{caption}</span>
      <span className="staff-short">{lang === "ru" ? shortRu : shortEn}</span>
      {count > 0 && <b className="staff-unread">{count > 99 ? "99+" : count}</b>}
    </button>;
  });
}

export function StaffDialog({ title, onClose, className = "", children }: {
  title: string; onClose: () => void; className?: string; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={"staff-dialog " + className} aria-label={title}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
    }}>{children}</dialog>;
}

export function StaffSearch({ lang, value, onChange }: { lang: Lang; value: string; onChange: (value: string) => void }) {
  const hint = lang === "ru" ? "ФИО, ID или почта" : "Name, ID or email";
  return <label className="staff-search">
    <Icon name="search" />
    <input type="search" value={value} onChange={(event) => onChange(event.target.value)} aria-label={hint} placeholder={hint} />
  </label>;
}

export function matchesStudent(query: string, ...fields: (string | null | undefined)[]) {
  const value = fields.join(" ").toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(word => value.includes(word));
}
