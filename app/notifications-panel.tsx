"use client";

import { AnnouncementComposer } from "./announcement-composer";
import { useCallback, useEffect, useRef, useState } from "react";

type Lang = "ru" | "en";
type Role = "admin" | "viewer" | "student";
type Announcement = { id: number; title: string; body: string; sender_name: string; created_at: string; read_at?: string | null; recipient_count?: number; read_count?: number };
type Summary = { unreadMessages: number; latestMessageId: number; unreadAnnouncements: number; announcements: Announcement[] };
const text = (lang: Lang, ru: string, en: string) => lang === "ru" ? ru : en;
const refreshCommunication = () => window.dispatchEvent(new Event("communication-updated"));
const formatDate = (value: string, lang: Lang) => new Date(value).toLocaleString(lang === "ru" ? "ru-RU" : "en-GB");

async function markRead(id: number) {
  const response = await fetch(`/api/announcements/${id}/read`, { method: "POST", credentials: "include" });
  if (!response.ok) throw new Error("Cannot mark announcement read");
  refreshCommunication();
}

function NotificationPrompt({ item, lang, onDismiss, onRead, onOpen }: { item: Announcement | null; lang: Lang; onDismiss: () => void; onRead: () => void; onOpen: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function confirm() {
    if (!item || busy) return;
    setBusy(true); setError(false);
    try { await markRead(item.id); onRead(); }
    catch { setError(true); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} className="notification-dialog" aria-labelledby="notification-heading" onCancel={(event) => { event.preventDefault(); if (!busy) onDismiss(); }}>
    <span className="eyebrow">{text(lang, item ? "УВЕДОМЛЕНИЕ ОТ КОМИССИИ" : "НОВЫЙ ОТВЕТ", item ? "ADMISSIONS NOTICE" : "NEW REPLY")}</span>
    <h2 id="notification-heading">{item?.title || text(lang, "Вам ответили в чате", "You have a new chat reply")}</h2>
    {item ? <><p className="notification-body">{item.body}</p><small>{item.sender_name} · {formatDate(item.created_at, lang)}</small></> : <p>{text(lang, "Администратор ответил на ваше сообщение. Откройте переписку, чтобы прочитать ответ и продолжить разговор.", "The administrator has replied. Open your conversation to read the answer and continue chatting.")}</p>}
    {error && <p className="login-error" role="alert">{text(lang, "Не удалось сохранить отметку. Попробуйте ещё раз.", "Could not save the read status. Please try again.")}</p>}
    <div className="notification-actions">
      {item && <button className="primary-button" disabled={busy} onClick={() => void confirm()}>{busy ? text(lang, "Сохраняем…", "Saving…") : text(lang, "Прочитано", "Mark as read")}</button>}
      <button className={item ? "outline-button" : "primary-button"} disabled={busy} onClick={onOpen}>{text(lang, item ? "Все уведомления" : "Открыть переписку", item ? "All notifications" : "Open conversation")}</button>
      <button className="text-button" disabled={busy} onClick={onDismiss}>{text(lang, "Позже", "Later")}</button>
    </div>
  </dialog>;
}

export function CommunicationStatus({ lang, role, view, onMessages, onNotifications, onUnread }: { lang: Lang; role: Role; view: string; onUnread?: (count: number) => void; onMessages: () => void; onNotifications: () => void }) {
  const [summary, setSummary] = useState<Summary>({ unreadMessages: 0, latestMessageId: 0, unreadAnnouncements: 0, announcements: [] });
  useEffect(() => { onUnread?.(summary.unreadMessages); }, [summary.unreadMessages, onUnread]);
  const [dismissed, setDismissed] = useState<number[]>([]);
  const [dismissedReply, setDismissedReply] = useState(0);
  const loadVersion = useRef(0);
  const load = useCallback(async (signal?: AbortSignal) => {
    const version = ++loadVersion.current;
    const response = await fetch("/api/communication-summary", { credentials: "include", cache: "no-store", signal });
    if (!response.ok) return;
    const next = await response.json();
    if (!signal?.aborted && version === loadVersion.current) setSummary(next);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => { if (document.visibilityState !== "hidden") void load(controller.signal).catch(() => {}); };
    refresh();
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    window.addEventListener("communication-updated", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener("focus", refresh); window.removeEventListener("communication-updated", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [load]);
  const item = role === "student" && view !== "notifications" ? summary.announcements.find((entry) => !dismissed.includes(entry.id)) : undefined;
  const showReply = role === "student" && view !== "messages" && summary.unreadMessages > 0 && summary.latestMessageId !== dismissedReply;
  const dismiss = () => item ? setDismissed((current) => [...current, item.id]) : setDismissedReply(summary.latestMessageId);
  return <>
    <div className="communication-status">
      <button className="communication-button" onClick={onMessages} aria-label={text(lang, `Сообщения, новых: ${summary.unreadMessages}`, `Messages, unread: ${summary.unreadMessages}`)}>✉ <span>{text(lang, "Сообщения", "Messages")}</span>{summary.unreadMessages > 0 && <b className="unread-badge">{summary.unreadMessages}</b>}</button>
      <button className="communication-button" onClick={onNotifications} aria-label={text(lang, `Уведомления, новых: ${summary.unreadAnnouncements}`, `Notifications, unread: ${summary.unreadAnnouncements}`)}>◉ <span>{text(lang, "Уведомления", "Notifications")}</span>{summary.unreadAnnouncements > 0 && <b className="unread-badge">{summary.unreadAnnouncements}</b>}</button>
    </div>
    {(item || showReply) && <NotificationPrompt key={item ? `notice-${item.id}` : `reply-${summary.latestMessageId}`} item={item || null} lang={lang} onDismiss={dismiss} onRead={() => { setSummary((current) => ({ ...current, announcements: current.announcements.filter((entry) => entry.id !== item?.id), unreadAnnouncements: Math.max(0, current.unreadAnnouncements - 1) })); void load(); }} onOpen={() => { dismiss(); if (item) onNotifications(); else onMessages(); }} />}
  </>;
}

export function NotificationsPage({ lang, role }: { lang: Lang; role: Role }) {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async (before?: number, signal?: AbortSignal) => {
    const response = await fetch(`/api/announcements${before ? `?before=${before}` : ""}`, { credentials: "include", cache: "no-store", signal });
    if (!response.ok) throw new Error("Cannot load announcements");
    const payload = await response.json();
    if (signal?.aborted) return;
    setAnnouncements((current) => before ? [...current, ...payload.announcements.filter((item: Announcement) => !current.some((existing) => existing.id === item.id))] : payload.announcements);
    setHasMore(payload.hasMore);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/announcements", { credentials: "include", cache: "no-store", signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Cannot load announcements");
      const payload = await response.json();
      if (!controller.signal.aborted) { setAnnouncements(payload.announcements); setHasMore(payload.hasMore); }
    }).catch(() => { if (!controller.signal.aborted) setError(text(lang, "Не удалось загрузить уведомления. Обновите список.", "Could not load notifications. Refresh the list.")); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [load, role, lang]);
  function sent() {
    setError("");
    refreshCommunication();
    void load().catch(() => setError(text(lang, "Отправлено. Не удалось обновить историю. Нажмите «Обновить».", "Sent. Could not refresh history. Select Refresh.")));
  }
  async function acknowledge(id: number) {
    setBusy(true); setError("");
    try { await markRead(id); setAnnouncements((current) => current.map((item) => item.id === id ? { ...item, read_at: new Date().toISOString() } : item)); }
    catch { setError(text(lang, "Не удалось сохранить отметку. Попробуйте ещё раз.", "Could not save read status. Please retry.")); }
    finally { setBusy(false); }
  }
  return <div className="content notifications-content">
    <section className="hero-row"><div><p className="kicker">{text(lang, "СВЯЗЬ С ПРИЁМНОЙ КОМИССИЕЙ", "ADMISSIONS UPDATES")}</p><h1>{text(lang, "Уведомления", "Notifications")}</h1><p className="hero-copy">{text(lang, role === "student" ? "Важные объявления сохраняются здесь. Отметьте прочитанное, чтобы не пропустить новое." : "Выберите получателей и проверьте сообщение перед отправкой. В истории видно, сколько студентов его прочитали.", role === "student" ? "Important notices stay here. Mark them as read to keep track of new updates." : "Send notices to selected students and track how many recipients have read them.")}</p></div></section>
    {role === "admin" && <AnnouncementComposer lang={lang} onSent={sent} />}
    {error && <p className="login-error" role="alert">{error}</p>}
    <section className="page-panel"><div className="panel-title-row"><h2>{text(lang, role === "student" ? "Мои уведомления" : "История отправок", role === "student" ? "My notifications" : "Sent notifications")}</h2><button className="outline-button" disabled={busy} onClick={() => { setError(""); void load().catch(() => setError(text(lang, "Не удалось обновить список.", "Could not refresh list."))); }}>{text(lang, "Обновить", "Refresh")}</button></div>
      {loading ? <p>{text(lang, "Загрузка…", "Loading…")}</p> : !announcements.length ? <div className="empty-state">{text(lang, "Уведомлений пока нет.", "No notifications yet.")}</div> : <div className="announcement-history">{announcements.map((item) => <article key={item.id} className={`announcement-card ${role === "student" && !item.read_at ? "is-unread" : ""}`}><div className="announcement-meta"><span>{item.sender_name} · {formatDate(item.created_at, lang)}</span>{role === "student" && <strong>{text(lang, item.read_at ? "Прочитано" : "Новое", item.read_at ? "Read" : "New")}</strong>}</div><h3>{item.title}</h3><p className="notification-body">{item.body}</p>{role === "student" ? !item.read_at && <button className="outline-button" disabled={busy} onClick={() => void acknowledge(item.id)}>{text(lang, "Отметить прочитанным", "Mark as read")}</button> : <p className="announcement-stats">{text(lang, `Получателей: ${item.recipient_count}. Прочитали: ${Number(item.read_count || 0)}.`, `Recipients: ${item.recipient_count}. Read: ${Number(item.read_count || 0)}.`)}</p>}</article>)}</div>}
      {hasMore && <button className="outline-button" disabled={busy} onClick={() => { setBusy(true); void load(announcements.at(-1)?.id).catch(() => setError(text(lang, "Не удалось загрузить историю.", "Could not load history."))).finally(() => setBusy(false)); }}>{text(lang, "Показать ещё", "Load more")}</button>}
    </section>
  </div>;
}
