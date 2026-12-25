"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Lang = "ru" | "en";
type Message = { id: number; body: string; sender_role: string; sender_name: string; created_at: string; read_at: string | null; email_status?: string | null };
type Conversation = { id: number; full_name: string; student_id: string; last_message_at?: string; last_message?: string; unread_count: number };
type Recipient = { id: number; full_name: string; student_id: string; login: string };
const text = (lang: Lang, ru: string, en: string) => lang === "ru" ? ru : en;

type MessagesPanelProps = { lang: Lang; studentId: number; studentName: string; readOnly: boolean; onClose?: () => void; staff?: boolean };
export function MessagesPanel(props: MessagesPanelProps) {
  return <MessageThread key={props.studentId} {...props} />;
}

function MessageThread({ lang, studentId, studentName, readOnly, onClose, staff = false }: MessagesPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [emailConfigured, setEmailConfigured] = useState<boolean>();
  const sending = useRef(false);
  const loadVersion = useRef(0);
  const requestKey = useRef({ body: "", token: "" });
  const thread = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const load = useCallback(async (signal?: AbortSignal) => {
    const version = ++loadVersion.current;
    const response = await fetch(`/api/messages?studentId=${studentId}`, { credentials: "include", signal, cache: "no-store" });
    if (!response.ok) throw new Error("Cannot load messages");
    const payload = await response.json();
    if (signal?.aborted || version !== loadVersion.current) return;
    const next: Message[] = payload.messages || [];
    setMessages((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next);
    setEmailConfigured(payload.emailConfigured);
    setLoadError(false);
    window.dispatchEvent(new Event("communication-updated"));
  }, [studentId]);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      void load(controller.signal).catch(() => { if (!controller.signal.aborted) setLoadError(true); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    };
    refresh();
    const timer = window.setInterval(refresh, 3000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [load]);
  useEffect(() => { const element = thread.current; if (element && nearBottom.current) element.scrollTop = element.scrollHeight; }, [messages.length]);
  async function send() {
    const body = draft.trim();
    if (!body || readOnly || sending.current) return;
    sending.current = true; setBusy(true); setError(""); setNotice("");
    try {
      if (requestKey.current.body !== body) {
        const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, "0")).join("");
        requestKey.current = { body, token };
      }
      const response = await fetch("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ studentId, message: body, clientToken: requestKey.current.token }) });
      if (!response.ok) throw new Error("Cannot send message");
      const result = await response.json();
      setDraft(""); requestKey.current = { body: "", token: "" }; nearBottom.current = true;
      setNotice(result.notification === "not_configured" ? text(lang, "Ответ сохранён в чате. Email-уведомление ожидает настройки почты системным администратором.", "The reply is saved in the chat. Email notification is waiting for mail setup by the system administrator.") : result.notification === "missing_email" ? text(lang, "Ответ сохранён в чате. У студента не указан корректный email для уведомления.", "The reply is saved in the chat. The student has no valid notification email.") : result.notification === "queued" ? text(lang, "Ответ сохранён. Email-уведомление поставлено в очередь.", "The reply is saved. Email notification has been queued.") : text(lang, "Сообщение отправлено.", "Message sent."));
      try { await load(); } catch { setLoadError(true); }
    } catch { setError(text(lang, "Не удалось отправить сообщение. Текст остался в поле — попробуйте ещё раз.", "Could not send the message. Your text is still in the field — please try again.")); }
    finally { sending.current = false; setBusy(false); }
  }
  return <section className="page-panel messages-panel">
    <div className="panel-title-row"><div><span className="eyebrow">{text(lang, "ЛИЧНАЯ ПЕРЕПИСКА", "PRIVATE CONVERSATION")}</span><h1>{text(lang, staff ? "Диалог со студентом" : "Приёмная комиссия", staff ? "Student conversation" : "Admissions team")}</h1><p>{studentName}</p></div>{onClose && <button className="outline-button" onClick={onClose}>{text(lang, "Назад", "Back")}</button>}</div>
    <p className="chat-help">{text(lang, staff ? "Ответ получит только этот студент. Новые сообщения появляются автоматически." : "Напишите свой вопрос — администратор ответит здесь. О новом ответе вы увидите оповещение в кабинете.", staff ? "Only this student will receive your reply. New messages appear automatically." : "Ask your question — the administrator will reply here. Your account will notify you of a new answer.")}</p>
    {loadError && <p className="login-error" role="alert">{text(lang, "Не удалось обновить переписку. Повторная попытка выполняется автоматически.", "Could not refresh the conversation. Retrying automatically.")}</p>}
    <div className="message-thread" role="log" aria-live="polite" aria-label={text(lang, "Переписка", "Conversation")} ref={thread} onScroll={() => { const element = thread.current; if (element) nearBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80; }}>
      {loading ? <div className="empty-state">{text(lang, "Загрузка сообщений…", "Loading messages…")}</div> : !messages.length ? <div className="empty-state">{text(lang, "Сообщений пока нет. Напишите первым.", "No messages yet. Start the conversation.")}</div> : messages.map((message) => <div className={`message-bubble ${message.sender_role === (staff ? "admin" : "student") ? "is-own" : "is-incoming"}`} key={message.id}>
        <strong>{message.sender_name}</strong><p>{message.body}</p><small>{new Date(message.created_at).toLocaleString(lang === "ru" ? "ru-RU" : "en-GB")}</small>
        {message.sender_role === (staff ? "admin" : "student") && <small>{text(lang, message.read_at ? "Прочитано" : "Доставлено в кабинет", message.read_at ? "Read" : "Delivered to account")}</small>}
        {emailConfigured !== undefined && message.sender_role === "admin" && <small>{message.email_status === "sent" ? text(lang, "Уведомление принято почтовым сервером", "Notification accepted by the mail server") : message.email_status === "failed" ? text(lang, "Email не отправлен — требуется проверка почтовой настройки", "Email not sent — check mail configuration") : message.email_status ? text(lang, "Email в очереди отправки", "Email queued") : text(lang, "Email-уведомление не создано", "No email notification created")}</small>}
      </div>)}
    </div>
    {!readOnly && <form className="message-composer" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <label className="chat-composer-label">{text(lang, "Ваше сообщение", "Your message")}<textarea value={draft} disabled={busy} maxLength={10000} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !(staff && window.matchMedia("(pointer: coarse)").matches) && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }} placeholder={text(lang, "Напишите сообщение…", "Write a message…")} rows={3} /><small>{text(lang, "Enter — отправить · Shift + Enter — новая строка", "Enter to send · Shift + Enter for a new line")}</small></label>
      <button type="submit" className="primary-button" disabled={busy || !draft.trim()}>{busy ? text(lang, "Отправляем…", "Sending…") : text(lang, "Отправить", "Send")}</button>
    </form>}
    {readOnly && <div className="read-only-note">{text(lang, "Режим просмотра: отправка сообщений отключена.", "View-only mode: sending messages is disabled.")}</div>}
    {notice && <p className="payment-success" role="status">{notice}</p>}
    {error && <p className="login-error" role="alert">{error}</p>}
  </section>;
}

export function MessagesInbox({ lang, readOnly }: { lang: Lang; readOnly: boolean }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [selected, setSelected] = useState<Recipient | null>(null);
  const [query, setQuery] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const [response, studentsResponse] = await Promise.all([fetch("/api/conversations", { credentials: "include", signal: controller.signal, cache: "no-store" }), fetch("/api/message-recipients", { credentials: "include", signal: controller.signal, cache: "no-store" })]);
        if (!response.ok || !studentsResponse.ok) throw new Error("Cannot load conversations");
        const [payload, studentsPayload] = await Promise.all([response.json(), studentsResponse.json()]);
        if (!controller.signal.aborted) { setConversations(payload.conversations || []); setRecipients(studentsPayload.students || []); setError(false); }
      } catch { if (!controller.signal.aborted) setError(true); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    window.addEventListener("communication-updated", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener("communication-updated", refresh); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, []);
  const conversationsById = new Map(conversations.map((item) => [item.id, item]));
  const studentRows = [...recipients, ...conversations.filter((item) => !recipients.some((recipient) => recipient.id === item.id)).map((item) => ({ ...item, login: "" }))];
  const rows = studentRows.map((item) => ({ ...item, ...conversationsById.get(item.id) })).filter((item) => (!unreadOnly || Number(item.unread_count) > 0) && `${item.full_name} ${item.student_id} ${item.login}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).sort((a, b) => Number(Number(b.unread_count) > 0) - Number(Number(a.unread_count) > 0) || (b.last_message_at ? new Date(b.last_message_at).getTime() : 0) - (a.last_message_at ? new Date(a.last_message_at).getTime() : 0) || a.full_name.localeCompare(b.full_name));
  return <div className={selected ? "content staff-inbox thread-open" : "content staff-inbox"}><section className="hero-row"><div><span className="eyebrow">{text(lang, "ЛИЧНАЯ ПЕРЕПИСКА", "PRIVATE CONVERSATIONS")}</span><h1>{text(lang, "Сообщения студентов", "Student messages")}</h1><p className="hero-copy">{text(lang, "Новые вопросы — в начале списка. Выберите студента, прочитайте переписку и отправьте личный ответ.", "New questions appear first. Select a student, read the conversation and send a personal reply.")}</p></div></section>
    {error && <p role="alert" className="login-error">{text(lang, "Не удалось обновить список. Повторяем автоматически.", "Could not refresh the list. Retrying automatically.")}</p>}
    <div className={`inbox-layout ${selected ? "has-selection" : ""}`}><section className="page-panel inbox-list" aria-label={text(lang, "Диалоги студентов", "Student conversations")}>
      <label className="inbox-search">{text(lang, "Поиск студента", "Find a student")}<input type="search" placeholder={text(lang, "Имя, ID или логин", "Name, ID or login")} value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <label className="unread-filter"><input type="checkbox" checked={unreadOnly} onChange={(event) => setUnreadOnly(event.target.checked)} />{text(lang, "Только непрочитанные", "Unread only")}</label>
      {loading ? <p>{text(lang, "Загрузка…", "Loading…")}</p> : !rows.length ? <div className="empty-state">{text(lang, "Диалогов по этому запросу нет.", "No conversations match your search.")}</div> : <div className="chat-conversations">{rows.map((item) => <button type="button" className={`chat-conversation ${selected?.id === item.id ? "is-selected" : ""}`} key={item.id} onClick={() => { setSelected(item); if (window.matchMedia("(max-width: 760px)").matches) window.scrollTo(0, 0); }} aria-pressed={selected?.id === item.id}>
        <span><strong>{item.full_name}</strong><small>{item.student_id} · {item.login}</small><span className="conversation-preview">{item.last_message || text(lang, "Начать переписку", "Start a conversation")}</span></span><span>{item.last_message_at && <small>{new Date(item.last_message_at).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB")}</small>}{Number(item.unread_count) > 0 && <b className="unread-badge">{item.unread_count}</b>}</span>
      </button>)}</div>}
    </section><div className="inbox-thread">{selected ? <MessagesPanel key={selected.id} lang={lang} studentId={selected.id} studentName={`${selected.full_name} · ${selected.student_id}`} readOnly={readOnly} staff onClose={() => { setSelected(null); if (window.matchMedia("(max-width: 760px)").matches) window.scrollTo(0, 0); }} /> : <section className="page-panel inbox-empty"><span aria-hidden="true">✉</span><h2>{text(lang, "Выберите студента", "Select a student")}</h2><p>{text(lang, "Здесь откроется личная переписка. Имя и ID получателя всегда будут над сообщениями.", "The private conversation will appear here. The recipient’s name and ID stay visible above the messages.")}</p></section>}</div></div>
  </div>;
}
