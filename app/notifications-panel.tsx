"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Lang = "ru" | "en";
type Role = "admin" | "viewer" | "student";
type Recipient = { id: number; full_name: string; student_id: string; login: string; track: string };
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
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [recipientsLoaded, setRecipientsLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [track, setTrack] = useState("all");
  const [selected, setSelected] = useState<number[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const sending = useRef(false);
  const requestKey = useRef({ content: "", token: "" });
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
    if (role === "admin") void fetch("/api/message-recipients", { credentials: "include", signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Cannot load recipients");
      const payload = await response.json();
      if (!controller.signal.aborted) { setRecipients(payload.students); setRecipientsLoaded(true); }
    }).catch(() => { if (!controller.signal.aborted) setError(text(lang, "Не удалось загрузить получателей. Обновите страницу.", "Could not load recipients. Refresh the page.")); });
    return () => controller.abort();
  }, [load, role, lang]);
  const filtered = recipients.filter((item) => (track === "all" || item.track === track) && `${item.full_name} ${item.student_id} ${item.login}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const selectedRecipients = recipients.filter((item) => selected.includes(item.id));
  async function send() {
    if (sending.current || !selected.length || !title.trim() || !body.trim()) return;
    sending.current = true; setBusy(true); setError(""); setNotice("");
    const payload = { title: title.trim(), message: body.trim(), studentIds: [...selected].sort((a, b) => a - b) };
    const content = JSON.stringify(payload);
    if (requestKey.current.content !== content) requestKey.current = { content, token: Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, "0")).join("") };
    try {
      const response = await fetch("/api/announcements", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, clientToken: requestKey.current.token }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || text(lang, "Не удалось отправить уведомление.", "Could not send notification."));
      setNotice(text(lang, `Уведомление отправлено. Получателей: ${result.recipientCount}. Оно появится в их кабинетах при входе.`, `Notification sent to ${result.recipientCount} students. It will appear when they sign in.`));
      setTitle(""); setBody(""); setSelected([]); setPreview(false); requestKey.current = { content: "", token: "" };
      refreshCommunication();
      try { await load(); } catch { setError(text(lang, "Отправлено. Не удалось обновить историю — нажмите «Обновить».", "Sent. Could not refresh history — select Refresh.")); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : text(lang, "Не удалось отправить. Текст и получатели сохранены — попробуйте ещё раз.", "Could not send. Your text and recipients are preserved — please retry.")); }
    finally { sending.current = false; setBusy(false); }
  }
  async function acknowledge(id: number) {
    setBusy(true); setError("");
    try { await markRead(id); setAnnouncements((current) => current.map((item) => item.id === id ? { ...item, read_at: new Date().toISOString() } : item)); }
    catch { setError(text(lang, "Не удалось сохранить отметку. Попробуйте ещё раз.", "Could not save read status. Please retry.")); }
    finally { setBusy(false); }
  }
  return <div className="content notifications-content">
    <section className="hero-row"><div><p className="kicker">{text(lang, "СВЯЗЬ С ПРИЁМНОЙ КОМИССИЕЙ", "ADMISSIONS UPDATES")}</p><h1>{text(lang, "Уведомления", "Notifications")}</h1><p className="hero-copy">{text(lang, role === "student" ? "Важные объявления сохраняются здесь. Отметьте прочитанное, чтобы не пропустить новое." : "Отправьте объявление выбранным студентам и отслеживайте, сколько получателей его прочитали.", role === "student" ? "Important notices stay here. Mark them as read to keep track of new updates." : "Send notices to selected students and track how many recipients have read them.")}</p></div></section>
    {role === "admin" && <section className="page-panel announcement-composer"><h2>{text(lang, "Новое уведомление", "New notification")}</h2>
      <fieldset disabled={busy}><legend>{text(lang, "1. Выберите получателей", "1. Choose recipients")}</legend>
        <div className="recipient-filters"><label>{text(lang, "Поиск по имени, ID или логину", "Search by name, ID or login")}<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label><label>{text(lang, "Маршрут", "Route")}<select value={track} onChange={(event) => setTrack(event.target.value)}><option value="all">{text(lang, "Все маршруты", "All routes")}</option><option value="onsite">{text(lang, "Очный", "On-site")}</option><option value="distance">{text(lang, "Дистанционный", "Distance")}</option></select></label></div>
        <div className="recipient-tools"><button type="button" className="text-button" disabled={!filtered.length} onClick={() => { setSelected((current) => [...new Set([...current, ...filtered.map((item) => item.id)])]); setPreview(false); }}>{text(lang, `Выбрать найденных (${filtered.length})`, `Select results (${filtered.length})`)}</button><button type="button" className="text-button" onClick={() => { setSelected([]); setPreview(false); }}>{text(lang, "Снять выбор", "Clear selection")}</button><strong>{text(lang, `Выбрано: ${selected.length}`, `Selected: ${selected.length}`)}</strong></div>
        <div className="recipient-list">{!recipientsLoaded ? <p>{text(lang, "Загрузка получателей…", "Loading recipients…")}</p> : !filtered.length ? <p>{text(lang, recipients.length ? "Никого не найдено." : "Зарегистрированных студентов пока нет.", recipients.length ? "No matches." : "No students registered yet.")}</p> : filtered.map((item) => <label className="recipient-item" key={item.id} htmlFor={`recipient-${item.id}`} aria-label={text(lang, "Получатель: ", "Recipient: ") + item.full_name}><input id={`recipient-${item.id}`} type="checkbox" checked={selected.includes(item.id)} onChange={(event) => { setSelected((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id)); setPreview(false); }} /><span><strong>{item.full_name}</strong><small>{item.student_id} · {item.login} · {text(lang, item.track === "distance" ? "Дистанционный" : "Очный", item.track === "distance" ? "Distance" : "On-site")}</small></span></label>)}</div>
      </fieldset>
      <fieldset disabled={busy}><legend>{text(lang, "2. Напишите объявление", "2. Write your notice")}</legend><label>{text(lang, "Заголовок", "Title")}<input maxLength={190} value={title} onChange={(event) => { setTitle(event.target.value); setPreview(false); }} placeholder={text(lang, "Например: встреча с деканатом", "For example: meeting with the dean’s office")} /></label><label>{text(lang, "Текст уведомления", "Notification text")}<textarea rows={5} maxLength={10000} value={body} onChange={(event) => { setBody(event.target.value); setPreview(false); }} placeholder={text(lang, "Что нужно знать или сделать студентам?", "What do the students need to know or do?")} /></label></fieldset>
      {!preview ? <button className="primary-button" disabled={busy || !selected.length || selected.length > 1000 || !title.trim() || !body.trim()} onClick={() => setPreview(true)}>{text(lang, "Проверить уведомление", "Preview notification")}</button> : <div className="announcement-preview"><h3>{text(lang, "Проверьте перед отправкой", "Review before sending")}</h3><p>{text(lang, `Получателей: ${selected.length}.`, `Recipients: ${selected.length}.`)} {selectedRecipients.slice(0, 5).map((item) => item.full_name).join(", ")}{selectedRecipients.length > 5 ? "…" : ""}</p><h3>{title.trim()}</h3><p className="notification-body">{body.trim()}</p><div className="notification-actions"><button className="primary-button" disabled={busy} onClick={() => void send()}>{busy ? text(lang, "Отправляем…", "Sending…") : text(lang, `Отправить выбранным (${selected.length})`, `Send to selected (${selected.length})`)}</button><button className="outline-button" disabled={busy} onClick={() => setPreview(false)}>{text(lang, "Вернуться к редактированию", "Back to editing")}</button></div></div>}
      {selected.length > 1000 && <p role="alert">{text(lang, "За один раз можно выбрать до 1000 студентов.", "Select up to 1000 students at a time.")}</p>}
    </section>}
    {notice && <p className="payment-success" role="status">{notice}</p>}{error && <p className="login-error" role="alert">{error}</p>}
    <section className="page-panel"><div className="panel-title-row"><h2>{text(lang, role === "student" ? "Мои уведомления" : "История отправок", role === "student" ? "My notifications" : "Sent notifications")}</h2><button className="outline-button" disabled={busy} onClick={() => { setError(""); void load().catch(() => setError(text(lang, "Не удалось обновить список.", "Could not refresh list."))); }}>{text(lang, "Обновить", "Refresh")}</button></div>
      {loading ? <p>{text(lang, "Загрузка…", "Loading…")}</p> : !announcements.length ? <div className="empty-state">{text(lang, "Уведомлений пока нет.", "No notifications yet.")}</div> : <div className="announcement-history">{announcements.map((item) => <article key={item.id} className={`announcement-card ${role === "student" && !item.read_at ? "is-unread" : ""}`}><div className="announcement-meta"><span>{item.sender_name} · {formatDate(item.created_at, lang)}</span>{role === "student" && <strong>{text(lang, item.read_at ? "Прочитано" : "Новое", item.read_at ? "Read" : "New")}</strong>}</div><h3>{item.title}</h3><p className="notification-body">{item.body}</p>{role === "student" ? !item.read_at && <button className="outline-button" disabled={busy} onClick={() => void acknowledge(item.id)}>{text(lang, "Отметить прочитанным", "Mark as read")}</button> : <p className="announcement-stats">{text(lang, `Получателей: ${item.recipient_count}. Прочитали: ${Number(item.read_count || 0)}.`, `Recipients: ${item.recipient_count}. Read: ${Number(item.read_count || 0)}.`)}</p>}</article>)}</div>}
      {hasMore && <button className="outline-button" disabled={busy} onClick={() => { setBusy(true); void load(announcements.at(-1)?.id).catch(() => setError(text(lang, "Не удалось загрузить историю.", "Could not load history."))).finally(() => setBusy(false)); }}>{text(lang, "Показать ещё", "Load more")}</button>}
    </section>
  </div>;
}
