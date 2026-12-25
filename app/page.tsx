"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { MigrationDocuments, PaymentDocuments, PaymentPanel } from "./payment-documents";
import { MigrationPanel } from "./migration-panel";
import { MedicalDocuments, ServicesDocuments, ServicesPanel } from "./services-panel";
import { MedicalPanel } from "./medical-panel";
import { MedicalResultsPanel } from "./medical-results-panel";
import { DeanPanel } from "./dean-panel";
import { InternetPanel } from "./internet-panel";
import { ProfileSummary, StudentProfilePanel } from "./profile-panel";
import { StaffNavigation, StaffDialog, StaffSearch, Icon, matchesStudent } from "./admin-controls";
import { ActivityContext, ActivityLog, HistoryPanel, useHistoryBadges, useRecordHistory, type HistoryStudent } from "./student-history";
import { ProfileOverview } from "./profile-overview";
import { activeProgress, dateStepIds, isStepCompleted, isStepVerified, routeSteps, routeStorageSize, type Step, type RouteSection } from "./route-steps";
import { MessagesInbox, MessagesPanel } from "./messages-panel";
import { CommunicationStatus, NotificationsPage } from "./notifications-panel";

type TrackKey = "onsite" | "distance";
type Role = "student" | "admin" | "viewer";
type Lang = "ru" | "en";

type TopicKey = Exclude<RouteSection, "profile">;
type View = "history" | "route" | "profile" | "messages" | "notifications" | "admin" | TopicKey;
const studentSections = [
  { key: "route", ru: "Мой маршрут", en: "My route", icon: "◎" },
  { key: "profile", ru: "Анкета", en: "Questionnaire", icon: "▤" },
  { key: "dean", ru: "Деканат", en: "Dean’s office", icon: "⌂" },
  { key: "internet", ru: "Интернет-кафе", en: "Internet café", icon: "⌘" },
  { key: "medicine", ru: "Медицина", en: "Healthcare", icon: "✚" },
  { key: "services", ru: "СНИЛС, сим-карта, Госуслуги", en: "SNILS, SIM card, Gosuslugi", icon: "▣" },
  { key: "migration", ru: "Приглашение, регистрация, виза", en: "Invitation, registration, visa", icon: "▱" },
  { key: "payment", ru: "Оплата", en: "Payment", icon: "₽" },
  { key: "messages", ru: "Сообщения", en: "Messages", icon: "✉" },
  { key: "notifications", ru: "Уведомления", en: "Notifications", icon: "◉" },
] as const;

type Student = { name: string; id: string; country: string; email?: string | null; track: TrackKey; dbId?: number; login?: string; profile?: Record<string, string>; progress?: ProgressRow[] };
type AuthUser = { id: number; login: string; role: Role; name: string; email?: string | null; country: string | null; studentId: string | null; track: TrackKey | null };
type ProgressRow = { track: TrackKey; step_index: number; completed: number | boolean; admin_completed?: number | boolean; answer?: string | null; student_date?: string | null; admin_date?: string | null; updated_at?: string };

const tracks: Record<TrackKey, { title: string; titleEn: string; subtitle: string; subtitleEn: string; steps: Step[] }> = {
  onsite: { title: "Подготовительное отделение · очный формат", titleEn: "Preparatory department · on-site", subtitle: "с въездом в Российскую Федерацию", subtitleEn: "with entry to the Russian Federation", steps: routeSteps },
  distance: { title: "Подготовительное отделение · дистанционный формат", titleEn: "Preparatory department · distance", subtitle: "онлайн-формат обучения", subtitleEn: "online learning format", steps: routeSteps },
};


function initials(name: string) { return name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase(); }
function label(lang: Lang, ru: string, en: string) { return lang === "ru" ? ru : en; }
function stepTitle(step: Step, lang: Lang) { return lang === "ru" ? step.title : step.titleEn; }
function stepDescription(step: Step, lang: Lang) { return lang === "ru" ? step.description : step.descriptionEn; }
function stepDetail(step: Step, lang: Lang) { return lang === "ru" ? step.detail : step.detailEn; }

function requestedSection(): View {
  if (typeof window === "undefined") return "route";
  const section = new URLSearchParams(window.location.search).get("section");
  if (section === "history") return "history";
  return studentSections.some((item) => item.key === section) ? section as View : "route";
}

function RouteSectionLink({ section, lang, onOpen }: { section: RouteSection; lang: Lang; onOpen: (section: RouteSection) => void }) {
  const topic = studentSections.find((item) => item.key === section)!;
  return <a className="route-section-link" href={`?section=${section}&lang=${lang}`} onClick={(event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen(section);
  }}>{label(lang, `Перейти в раздел «${topic.ru}»`, `Open ${topic.en}`)} <span aria-hidden="true">→</span></a>;
}

function StageTitleWithTooltip({ step, lang }: { step: Step; lang: Lang }) {
  const [open, setOpen] = useState(false);
  return <div className="stage-title-tooltip"><button type="button" className="stage-title-button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>{stepTitle(step, lang)} <span className="stage-title-hint">i</span></button>{open && <div className="stage-tooltip" role="dialog" aria-label={stepTitle(step, lang)}><button type="button" className="stage-tooltip-close" onClick={() => setOpen(false)} aria-label={label(lang, "Закрыть подсказку", "Close hint")}>×</button><strong>{stepTitle(step, lang)}</strong><p>{stepDescription(step, lang)}</p><div className="stage-tooltip-detail"><span>i</span>{stepDetail(step, lang)}</div></div>}</div>;
}

function AdminStageGuide({ lang, track }: { lang: Lang; track: TrackKey }) {
  const activeTrack = tracks[track];
  return <div className="guide-steps">{activeTrack.steps.map((step, index) =>
    <details key={step.id}>
      <summary>{index + 1}. {stepTitle(step, lang)}</summary>
      <p>{stepDescription(step, lang)}</p><p>{stepDetail(step, lang)}</p>
    </details>)}</div>;
}

function LanguageSwitch({ lang, onChange }: { lang: Lang; onChange: (value: Lang) => void }) {
  return <div className="language-switch" aria-label="Language"><button className={lang === "ru" ? "active" : ""} onClick={() => onChange("ru")}>RU</button><button className={lang === "en" ? "active" : ""} onClick={() => onChange("en")}>EN</button></div>;
}

function LoginScreen({ lang, onLangChange, onLogin, error, busy }: { lang: Lang; onLangChange: (value: Lang) => void; onLogin: (login: string, password: string) => Promise<void>; error: string; busy: boolean }) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  return <main className="login-page"><div className="login-aside"><div className="brand-lockup"><div className="brand-mark">П</div><div><strong>ПСПбГМУ</strong><span>{label(lang, "Подготовительное отделение", "Preparatory department")}</span></div></div><div className="login-aside-copy"><span className="eyebrow">{label(lang, "ЛИЧНЫЙ КАБИНЕТ · 2026", "PERSONAL ACCOUNT · 2026")}</span><h1>{label(lang, "Ваш маршрут", "Your route")}<br />{label(lang, "к зачислению.", "to enrollment.")}</h1><p>{label(lang, "Единое пространство для студентов и приёмной комиссии.", "One workspace for students and the admissions team.")}</p><div className="login-aside-line"><span>01</span><span>{label(lang, "Отмечайте этапы", "Track stages")}</span><span>02</span><span>{label(lang, "Следите за статусом", "Follow status")}</span></div></div></div><div className="login-main"><div className="login-topline"><LanguageSwitch lang={lang} onChange={onLangChange} /></div><div className="login-card"><span className="eyebrow">{label(lang, "ВХОД В СИСТЕМУ", "SIGN IN")}</span><h2>{label(lang, "Добро пожаловать", "Welcome")}</h2><p className="login-lead">{label(lang, "Введите логин и пароль, чтобы продолжить.", "Enter your login and password to continue.")}</p><form onSubmit={(event) => { event.preventDefault(); void onLogin(login, password); }}><label className="login-label">{label(lang, "Логин", "Login")}<input autoComplete="username" value={login} onChange={(event) => setLogin(event.target.value)} placeholder={label(lang, "Введите логин", "Enter login")} required /></label><label className="login-label">{label(lang, "Пароль", "Password")}<input autoComplete="current-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={label(lang, "Введите пароль", "Enter password")} required /></label>{error && <div className="login-error">{error}</div>}<button className="primary-button login-submit" disabled={busy}>{busy ? label(lang, "Проверяем…", "Checking…") : label(lang, "Войти", "Sign in")}<span>→</span></button></form><div className="login-security"><span>⌁</span><p>{label(lang, "Доступ защищён сессионной cookie. Регистрацию студентов и выдачу доступов выполняет администратор.", "Access is protected by a session cookie. Student accounts are issued by an administrator.")}</p></div></div></div></main>;
}

function StudentTopicPanel({ section, lang, completed, answers, dates, onToggle, onSaveField, onOpenMessages }: {
  section: TopicKey;
  lang: Lang;
  completed: boolean[];
  answers: Record<number, string>;
  dates: Record<number, string>;
  onToggle: (index: number) => void;
  onSaveField: (index: number, field: "answer" | "studentDate", value: string) => void;
  onOpenMessages: () => void;
}) {
  const topic = studentSections.find((item) => item.key === section)!;
  const sectionSteps = routeSteps.filter((step) => step.section === section);
  if (section === "internet") return <div className="content topic-content"><section className="hero-row"><h1>{label(lang, topic.ru, topic.en)}</h1></section><InternetPanel lang={lang} onOpenMessages={onOpenMessages} /></div>;
  if (section === "dean") return <div className="content topic-content">
    <section className="hero-row"><h1>{label(lang, topic.ru, topic.en)}</h1></section>
    <DeanPanel lang={lang} />
  </div>;
  if (section === "medicine") return <div className="content topic-content">
    <section className="hero-row"><h1>{label(lang, topic.ru, topic.en)}</h1></section>
    <MedicalPanel lang={lang} />
  </div>;
  if (section === "services") return <div className="content topic-content">
    <section className="hero-row"><h1>{label(lang, topic.ru, topic.en)}</h1></section>
    <ServicesPanel lang={lang} phone={answers[17] || ""} onPhoneChange={(value) => onSaveField(17, "answer", value)} />
  </div>;
  if (section === "migration") return <div className="content topic-content">
    <section className="hero-row"><h1>{label(lang, topic.ru, topic.en)}</h1></section>
    <MigrationPanel lang={lang} arrivalDate={dates[9] || ""} onArrivalDateChange={(value) => onSaveField(9, "studentDate", value)} />
  </div>;
  return <div className="content topic-content">
    <section className="hero-row">
      <div><p className="kicker">{label(lang, "Личный кабинет", "Personal account")}</p>
        <h1>{label(lang, topic.ru, topic.en)}</h1>
        <p className="hero-copy">{label(lang, "Информация и этапы раздела. Отметки синхронизируются с вашим маршрутом.", "Information and stages for this section. Completion marks are synced with your route.")}</p>
      </div>
      <button className="outline-button" onClick={onOpenMessages}>✉ {label(lang, "Написать администратору", "Message administrator")}</button>
    </section>
    {section === "payment" && <PaymentPanel lang={lang} />}
    <div className="topic-stages">
      {sectionSteps.map((step) => {
        const index = step.id;
        return <article className="page-panel topic-stage" key={index}>
          <div className="topic-stage-header">
            <StageTitleWithTooltip step={step} lang={lang} />
            <label className="topic-completion">
              <input type="checkbox" checked={Boolean(completed[index])} onChange={() => onToggle(index)} />
              {label(lang, "Выполнено", "Completed")}
            </label>
          </div>
          <p className="topic-description">{stepDescription(step, lang)}</p>
          <div className="step-detail"><span>i</span>{stepDetail(step, lang)}</div>
          {step.input && <div className="step-fields"><label>
            {step.input === "date" ? label(lang, "Дата", "Date") : label(lang, "Ваш ответ", "Your answer")}
            {step.input === "date"
              ? <input type="date" value={dates[index] || ""} onChange={(event) => onSaveField(index, "studentDate", event.target.value)} />
              : <textarea rows={2} value={answers[index] || ""} onChange={(event) => onSaveField(index, "answer", event.target.value)} placeholder={label(lang, "Введите ответ…", "Enter your answer…")} />}
          </label></div>}
        </article>;
      })}
    </div>
  </div>;
}

function StudentRoute({ lang, track, completed, progress, dates, onToggle, onSaveField, onOpenMessages, onOpenProfile, onOpenSection }: { lang: Lang; track: TrackKey; completed: boolean[]; progress: ProgressRow[]; dates: Record<number, string>; onToggle: (index: number) => void; onSaveField: (index: number, field: "answer" | "studentDate", value: string) => void; onOpenMessages: () => void; onOpenProfile: () => void; onOpenSection: (section: RouteSection) => void }) {
  const activeTrack = tracks[track];
  const verifiedIds = new Set(progress.filter(isStepVerified).map((row) => row.step_index));
  const doneCount = activeTrack.steps.filter((step) => verifiedIds.has(step.id)).length;
  const routeComplete = doneCount === activeTrack.steps.length;
  const nextIndex = activeTrack.steps.findIndex((step) => !verifiedIds.has(step.id) && !completed[step.id]);
  const nextStep = nextIndex < 0 ? null : activeTrack.steps[nextIndex];
  const datedSteps = activeTrack.steps.filter((step) => step.input === "date");
  const percent = Math.round(doneCount / activeTrack.steps.length * 100);
  return <div className="content"><section className="hero-row"><div><p className="kicker">{label(lang, "Путь абитуриента · подготовительное отделение", "Applicant route · preparatory department")}</p><h1>{label(lang, "Маршрут к зачислению", "Route to enrollment")}</h1><p className="hero-copy">{label(lang, "Отмечайте выполненные этапы. Даты укажите в пунктах 6 и 8. Процент прохождения растёт только после подтверждения администратором.", "Mark completed stages. Enter dates in stages 6 and 8. Your completion percentage increases only after administrator confirmation.")}</p></div><div className="hero-actions"><button className="outline-button" onClick={onOpenProfile}>▤ {label(lang, "Открыть анкету", "Open questionnaire")}</button><button className="outline-button" onClick={onOpenMessages}>✉ {label(lang, "Сообщения", "Messages")}</button></div></section>
    <section className="track-switcher"><div className="track-tab selected"><span className="track-radio">●</span><span><b>{lang === "ru" ? activeTrack.title : activeTrack.titleEn}</b><small>{lang === "ru" ? activeTrack.subtitle : activeTrack.subtitleEn}</small></span></div></section>
    <section className="stats-grid"><div className="progress-card panel"><div className="panel-heading"><div><span className="eyebrow">{label(lang, "ТЕКУЩИЙ ПРОГРЕСС", "CURRENT PROGRESS")}</span><h2>{percent}% <em>{label(lang, "пройдено", "complete")}</em></h2></div><span className="progress-ring">{doneCount}<small>/{activeTrack.steps.length}</small></span></div><div className="progress-bar"><span style={{ width: `${percent}%` }} /></div><div className="progress-footer"><span>{doneCount} / {activeTrack.steps.length} {label(lang, "этапов", "stages")}</span><span className="status-pill"><i /> {label(lang, routeComplete ? "Маршрут завершён" : "В работе", routeComplete ? "Route complete" : "In progress")}</span></div></div>
      <div className="next-card panel"><div className="eyebrow">{label(lang, "СЛЕДУЮЩИЙ ШАГ", "NEXT STEP")}</div><div className="next-body"><div className="step-number">{nextStep ? String(nextIndex + 1).padStart(2, "0") : routeComplete ? "✓" : "…"}</div><div><h3>{nextStep ? stepTitle(nextStep, lang) : label(lang, routeComplete ? "Все этапы пройдены" : "Ожидайте подтверждения", routeComplete ? "All stages complete" : "Awaiting confirmation")}</h3><p>{nextStep ? stepDescription(nextStep, lang) : label(lang, routeComplete ? "Вы готовы к зачислению" : "Администратор проверит отмеченные этапы. После подтверждения обновится процент прохождения.", routeComplete ? "You are ready for enrollment" : "The administrator will review your completed stages. Your progress will update after confirmation.")}</p></div></div>{nextStep && (nextStep.input === "date" ? <a className="route-section-link" href={`#route-step-${nextStep.id}`}>{label(lang, "Указать дату", "Enter date")} →</a> : <button className="text-button" onClick={() => onToggle(nextStep.id)}>{label(lang, "Отметить выполненным", "Mark complete")} →</button>)}</div>
      <div className="detail-card panel"><div className="eyebrow">{label(lang, "ВАШ ФОРМАТ", "YOUR FORMAT")}</div><h3>{lang === "ru" ? activeTrack.title : activeTrack.titleEn}</h3><div className="detail-line"><span>{label(lang, "Этапов", "Stages")}</span><strong>{activeTrack.steps.length}</strong></div><div className="detail-line"><span>{label(lang, "Даты", "Dates")}</span><strong>{datedSteps.filter((step) => dates[step.id]).length}</strong></div></div>
    </section>
    <div className="route-layout"><section className="route-section"><div className="section-heading"><div><span className="eyebrow">{label(lang, "ПОШАГОВЫЙ ПЛАН", "STEP-BY-STEP PLAN")}</span><h2>{label(lang, "Ваш маршрут", "Your route")}</h2></div><span className="saved-label"><i />{label(lang, "Сохраняется автоматически", "Saved automatically")}</span></div>
      <div className="timeline">{activeTrack.steps.map((step, index) => {
        const studentDone = completed[step.id];
        const isDone = verifiedIds.has(step.id);
        const isNext = index === nextIndex;
        const row = progress.find((item) => item.step_index === step.id);
        return <article id={`route-step-${step.id}`} data-step-id={step.id} className={`timeline-item ${isDone ? "done" : ""} ${isNext ? "current" : ""}`} key={step.id}>
          <div className="timeline-rail"><span className="check-button">{isDone ? "✓" : index + 1}</span>{index < activeTrack.steps.length - 1 && <span className="rail-line" />}</div>
          <div className="timeline-content"><div className="timeline-meta"><span className={`stage-tag ${isDone ? "complete" : isNext ? "active" : ""}`}>{label(lang, isDone ? "ПОДТВЕРЖДЕНО" : studentDone ? "НА ПРОВЕРКЕ" : isNext ? "СЕЙЧАС" : "ДАЛЕЕ", isDone ? "CONFIRMED" : studentDone ? "IN REVIEW" : isNext ? "NOW" : "NEXT")}</span>{step.input === "date" && dates[step.id] && <span>{new Date(dates[step.id]).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB")}</span>}</div>
            <StageTitleWithTooltip step={step} lang={lang} /><p>{stepDescription(step, lang)}</p>{step.section && <RouteSectionLink section={step.section} lang={lang} onOpen={onOpenSection} />}
            {(isNext || isDone || studentDone) && <div className="step-detail"><span>i</span>{stepDetail(step, lang)}</div>}
            {step.input === "date" && <div className="step-fields"><label>{label(lang, "Дата", "Date")}<input type="date" aria-label={label(lang, `Дата: ${step.title}`, `Date: ${step.titleEn}`)} value={dates[step.id] || ""} onChange={(event) => onSaveField(step.id, "studentDate", event.target.value)} /></label></div>}
            <div className="route-stage-controls">{step.input !== "date" && <label className="route-completion"><input type="checkbox" aria-label={label(lang, `Выполнено: ${step.title}`, `Completed: ${step.titleEn}`)} checked={Boolean(studentDone)} onChange={() => onToggle(step.id)} /><span>{label(lang, "Выполнено", "Completed")}</span></label>}
              <label className={`route-verification ${row?.admin_completed ? "is-verified" : ""}`}><input type="checkbox" disabled checked={Boolean(row?.admin_completed)} aria-label={label(lang, `Проверено администратором: ${step.title}`, `Verified by administrator: ${step.titleEn}`)} /><span>{label(lang, "Проверено администратором", "Verified by administrator")}</span></label>
            </div>
          </div>
        </article>;
      })}</div>
    </section><aside className="right-column"><section className="calendar-card panel"><div className="section-heading compact"><div><span className="eyebrow">{label(lang, "КАЛЕНДАРЬ", "CALENDAR")}</span><h2>{label(lang, "Ваши даты", "Your dates")}</h2></div></div><div className="schedule-list">{datedSteps.map((step) => dates[step.id] ? <div className="schedule-row" key={step.id}><span className="date-badge">{new Date(dates[step.id]).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", { day: "2-digit", month: "short" })}</span><span>{stepTitle(step, lang)}</span><i className="upcoming-dot" /></div> : null)}{!datedSteps.some((step) => dates[step.id]) && <div className="empty-calendar">{label(lang, "Укажите даты в пунктах 6 и 8 маршрута", "Enter dates in stages 6 and 8")}</div>}</div></section>
      <section className="notice-card"><div className="notice-icon">!</div><div><h3>{label(lang, "Важно", "Important")}</h3><p>{label(lang, "Подготовить до приезда оригинал аттестата с необходимыми отметками (апостиль/легализация) в зависимости от страны.", "Before arrival, prepare the original school certificate with the required endorsements (apostille/legalisation), depending on your country.")}</p><p>{label(lang, "Если Вам нет 18 лет, нужно будет подготовить дополнительные документы. Напишите заранее администратору.", "If you are under 18, you will need to prepare additional documents. Contact the administrator in advance.")}</p><button className="notice-link" onClick={onOpenMessages}>{label(lang, "Написать администратору", "Message administrator")} →</button></div></section>
    </aside></div>
  </div>;
}

type RecordPane = "progress" | "profile" | "documents" | "history";
function StudentDetailModal({ lang, student, readOnly, onClose, onOpenMessages, onChanged, day, initialPane = "progress" }: { day?: string; initialPane?: RecordPane; lang: Lang; student: Student; readOnly: boolean; onClose: () => void; onOpenMessages: () => void; onChanged: () => void }) {
  const [rows, setRows] = useState<ProgressRow[]>([]);
  const [busyIndex, setBusyIndex] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/progress?userId=${student.dbId}&track=${student.track}`, { credentials: "include", signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Cannot load progress");
      const payload = await response.json();
      if (!controller.signal.aborted) setRows(payload.progress || []);
    }).catch(() => { if (!controller.signal.aborted) setError(true); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [student.dbId, student.track]);
  const getRow = (index: number) => rows.find((row) => row.step_index === index);
  async function update(index: number, patch: { adminCompleted?: boolean; adminDate?: string }) {
    if (readOnly || loading || busyIndex !== null) return;
    setBusyIndex(index); setError(false);
    const row = getRow(index);
    const adminCompleted = patch.adminCompleted ?? Boolean(row?.admin_completed);
    const adminDate = patch.adminDate ?? row?.admin_date ?? "";
    const previousRows = rows;
    setRows((current) => {
      const next = [...current]; const position = next.findIndex((item) => item.step_index === index);
      const value = { track: student.track, step_index: index, completed: Boolean(row?.completed), admin_completed: adminCompleted, admin_date: adminDate || null, answer: row?.answer, student_date: row?.student_date };
      if (position >= 0) next[position] = { ...next[position], ...value }; else next.push(value);
      return next;
    });
    try {
      const response = await fetch("/api/progress", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ userId: student.dbId, track: student.track, stepIndex: index, completed: Boolean(row?.completed), adminCompleted, adminDate }) });
      if (!response.ok) throw new Error("Cannot update progress");
      onChanged();
    } catch { setRows(previousRows); setError(true); }
    finally { setBusyIndex(null); }
  }
  const [pane, setPane] = useState<RecordPane>(initialPane);
  const history = useRecordHistory(readOnly ? undefined : student.dbId, day, !day && pane === "history");
  const events = history.events.filter(event => day || event.unread);
  const unread = events.filter(item => item.unread);
  const forPane = (key: RecordPane) => unread.filter(item => key === "history" || item.kind === (key === "documents" ? "document" : key));
  const visibleUpdates = forPane(pane);
  const highlightStage = (id: number) => events.find(event => event.kind === "progress" && event.payload.step === id && event.payload.track === student.track);
  const [pendingOnly, setPendingOnly] = useState(false);
  const pending = (id: number) => isStepCompleted(getRow(id)) && !isStepVerified(getRow(id));
  const pendingCount = routeSteps.filter(step => pending(step.id)).length;
  return <StaffDialog className="detail-modal" title={student.name} onClose={onClose}>
    <header className="sheet-header">
      <h2>{student.name}</h2>
      <button className="modal-close" onClick={onClose} aria-label={label(lang, "Закрыть карточку", "Close record")}><Icon name="close" /></button>
    </header>
    <div className="record-contact">
      <p>{student.id}{student.country && ` · ${student.country}`}{student.email && <span>{student.email}</span>}</p>
      <button className="outline-button" onClick={onOpenMessages}><Icon name="messages" />{label(lang, "Чат", "Chat")}</button>
    </div>
    {readOnly && <span className="read-only-note">{label(lang, "Только просмотр", "View only")}</span>}
    <ActivityContext.Provider value={events}>
    <div className={readOnly ? "record-tabs" : "record-tabs with-history"}>
      {([["progress", "Этапы", "Stages"], ["profile", "Анкета", "Profile"], ["documents", "Документы", "Documents"], ["history", "История", "History"]] as const).map(([key, ru, en]) => (key !== "history" || !readOnly) &&
        <button key={key} type="button" onClick={() => setPane(key)} aria-pressed={pane === key}>{label(lang, ru, en)}{forPane(key).length > 0 && <span className="record-dot" aria-label={label(lang, "Есть обновления", "Updates available")} />}</button>)}
    </div>
    {!readOnly && history.failed && <div role="alert" className="activity-note">{label(lang,"Не удалось обновить историю.", "Could not update history.")}<button className="outline-button" onClick={history.retry}>{label(lang, "Повторить", "Retry")}</button></div>}
    {!readOnly && !history.failed && !history.ready && <p role="status">{label(lang, "Загружаем обновления…", "Loading updates…")}</p>}
    {day && pane !== "history" && <p className="activity-context">{label(lang, "Показаны текущие данные. Выделены изменения за ", "Current data. Changes highlighted for ")}{day.split("-").reverse().join(".")}</p>}
    {history.ready && visibleUpdates.length > 0 && <div className="activity-note">
      <strong>{label(lang, "Новые действия", "New actions")} · {visibleUpdates.length}</strong>
      <button type="button" className="outline-button" disabled={history.busy} onClick={() => void history.mark(visibleUpdates)}>
        {label(lang, "Отметить просмотренным", "Mark reviewed")}
      </button>
    </div>}
    {pane === "history" && !readOnly && history.ready && <ActivityLog lang={lang} events={history.events} />}
    {pane === "profile" && <ProfileSummary expanded lang={lang} profile={student.profile} studentId={student.dbId} />}
    {pane === "documents" && <div className="record-files">
      <PaymentDocuments key={student.dbId} lang={lang} studentId={student.dbId} readOnly={readOnly} />
      <MigrationDocuments key={`migration-${student.dbId}`} lang={lang} studentId={student.dbId} />
      <ServicesDocuments key={`services-${student.dbId}`} lang={lang} studentId={student.dbId} />
      <MedicalDocuments key={`medical-${student.dbId}`} lang={lang} studentId={student.dbId} />
    </div>}
    {pane === "progress" && <>
    <label className="pending-only"><input type="checkbox" checked={pendingOnly} onChange={event => setPendingOnly(event.target.checked)} />{label(lang, "Только на проверке", "Awaiting review only")} ({pendingCount})</label>
    {!loading && pendingOnly && !pendingCount && <p role="status">{label(lang, "Нет этапов на проверке.", "No stages awaiting review.")}</p>}
    {loading && <p role="status">{label(lang, "Загружаем отметки…", "Loading progress…")}</p>}{error && <p className="login-error" role="alert">{label(lang, "Не удалось загрузить или сохранить отметки. Повторите действие или заново откройте карточку.", "Could not load or save progress. Retry or reopen the record.")}</p>}
    <div className="stage-admin-list">{routeSteps.map((step, index) => {
      if (pendingOnly && !pending(step.id)) return null;
      const row = getRow(step.id);
      const studentChecked = isStepCompleted(row);
      const adminChecked = Boolean(row?.admin_completed);
      return <div className={`stage-admin-row ${step.input === "date" ? "date-stage" : "check-only"}${highlightStage(step.id) ? " stage-updated" : ""}`} data-step-id={step.id} key={step.id}>
        <div className="stage-index">{String(index + 1).padStart(2, "0")}</div>
        <div className="stage-admin-copy">
          {highlightStage(step.id) && <span className="activity-flag">{highlightStage(step.id)?.unread ? label(lang, "Новое", "New") : label(lang, "За этот день", "From this day")}</span>}
          {row?.answer && <p className="stage-answer">{row.answer}</p>}
          <details><summary>{stepTitle(step, lang)}</summary><small>{stepDescription(step, lang)}</small><small>{stepDetail(step, lang)}</small></details>{step.input !== "date" && <div className="student-mark"><span>{label(lang, "Выполнено студентом", "Completed by student")}</span><span className={`admin-check student-check ${studentChecked ? "checked" : ""}`} aria-label={label(lang, studentChecked ? "Студент выполнил этап" : "Студент не отметил выполнение", studentChecked ? "Student completed stage" : "Student has not marked completion")}>{studentChecked ? "✓" : "○"}</span></div>}</div>
        {step.input === "date" && <label className="date-control">{label(lang, "Дата", "Date")}<input type="date" aria-label={label(lang, `Дата: ${step.title}`, `Date: ${step.titleEn}`)} value={(row?.admin_date || row?.student_date)?.slice(0, 10) || ""} disabled={readOnly || loading || busyIndex !== null} onChange={(event) => void update(step.id, { adminDate: event.target.value })} /></label>}
        <label className="admin-verification"><span>{label(lang, "Проверено", "Verified")}</span><input type="checkbox" aria-label={label(lang, `Проверено: ${step.title}`, `Verified: ${step.titleEn}`)} checked={adminChecked} disabled={readOnly || loading || busyIndex !== null} onChange={(event) => void update(step.id, { adminCompleted: event.target.checked })} /></label>
      </div>;
    })}</div>
    </>}
    </ActivityContext.Provider>
  </StaffDialog>;
}

function AdminDashboard({ lang, track, students, updated, readOnly, onTrackChange, onExport, onRegister, onCreateViewer, onOpenMessages, onStudentChanged }: { lang: Lang; track: TrackKey; students: Student[]; updated: Set<number>; readOnly: boolean; onTrackChange: (track: TrackKey) => void; onExport: () => void; onRegister: (student: Student & { password?: string }) => Promise<void>; onCreateViewer: (login: string, password: string, name: string) => Promise<void>; onOpenMessages: (student: Student) => void; onStudentChanged: () => void }) {
  const [registerOpen, setRegisterOpen] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [selected, setSelected] = useState<Student | null>(null);
  const [form, setForm] = useState({ name: "", id: "", country: "", email: "", login: "", password: "", track });
  const [viewer, setViewer] = useState({ name: "", login: "", password: "" });
  const rows = students.filter((student) => student.track === track);
  const stepCount = tracks[track].steps.length;
  const totalDone = rows.reduce((sum, student) => sum + activeProgress(student.progress || []).filter((item) => item.track === track && isStepVerified(item)).length, 0);
  const [query, setQuery] = useState("");
  const [reviewOnly, setReviewOnly] = useState(false);
  const [extras, setExtras] = useState(false);
  const [guide, setGuide] = useState(false);
  const inReview = (student: Student) => activeProgress(student.progress || []).some(item => item.track === track && isStepCompleted(item) && !item.admin_completed);
  const reviewCount = rows.filter(inReview).length;
  const filtered = rows.filter(student => (!reviewOnly || inReview(student)) && matchesStudent(query, student.name, student.id, student.login, student.email, student.country));
  const openRegistration = () => {
    setExtras(false);
    setForm({ name: "", id: "", country: "", email: "", login: "", password: "", track });
    setRegisterOpen(true);
  };
  const moreActions = <>
    <button className="outline-button" onClick={() => { setExtras(false); setGuide(true); }}><Icon name="profile" />{label(lang, "Содержание этапов", "Stage guide")}</button>
    {!readOnly && <button className="outline-button" onClick={() => { setExtras(false); setViewerOpen(true); }}><Icon name="admin" />{label(lang, "Доступ наблюдателя", "Viewer access")}</button>}
    <button className="outline-button" onClick={() => { setExtras(false); onExport(); }}><Icon name="download" />{label(lang, "Скачать Excel", "Download Excel")}</button>
  </>;
  const closeLabel = label(lang, "Закрыть", "Close");
  return <div className="admin-content staff-dashboard">
    <section className="admin-hero">
      <div>
        <p className="kicker">{label(lang, "Панель приёмной комиссии", "Admissions panel")}</p>
        <h1>{readOnly ? label(lang, "Просмотр маршрутов", "Route overview") : label(lang, "Контроль маршрутов", "Route control")}</h1>
      </div>
      <div className="admin-actions">
        {!readOnly && <button className="primary-button add-student" onClick={openRegistration}><Icon name="add" />{label(lang, "Добавить студента", "Add student")}</button>}
        <button className="outline-button more-actions" onClick={() => setExtras(true)}><Icon name="more" />{label(lang, "Ещё", "More")}</button>
        <div className="wide-actions">{moreActions}</div>
      </div>
    </section>
    {extras && <StaffDialog title={label(lang, "Действия", "Actions")} onClose={() => setExtras(false)} className="action-sheet">
      <header className="sheet-header"><h2>{label(lang, "Действия", "Actions")}</h2><button className="modal-close" aria-label={closeLabel} onClick={() => setExtras(false)}><Icon name="close" /></button></header>
      {moreActions}
    </StaffDialog>}
    {guide && <StaffDialog title={label(lang, "Содержание этапов", "Stage guide")} onClose={() => setGuide(false)} className="stage-sheet">
      <header className="sheet-header"><h2>{label(lang, "Содержание этапов", "Stage guide")}</h2><button className="modal-close" onClick={() => setGuide(false)} aria-label={closeLabel}><Icon name="close" /></button></header>
      <AdminStageGuide lang={lang} track={track} />
    </StaffDialog>}
    <div className="admin-toolbar">
      <div className="admin-track-tabs">
        {(["onsite", "distance"] as const).map(item => <button key={item} className={track === item ? "selected" : ""} aria-pressed={track === item}
          onClick={() => { if (item !== track) { setReviewOnly(false); setQuery(""); onTrackChange(item); } }}>
          {item === "onsite" ? label(lang, "Очный", "On-site") : label(lang, "Дистанционный", "Distance")}
        </button>)}
      </div>
      <span className="sync-status"><i /> {label(lang, "Синхронизировано с кабинетами", "Synced with accounts")}</span>
    </div>
    <section className="admin-summary-grid" aria-label={label(lang, "Сводка", "Summary")}>
      <div className="admin-stat panel"><span>{label(lang, "Студенты", "Students")}</span><strong>{rows.length}</strong></div>
      <div className="admin-stat panel"><span>{label(lang, "Пройдено", "Verified")}</span><strong>{totalDone}<em>/{rows.length * stepCount}</em></strong></div>
      <button type="button" className="admin-stat panel review-stat" aria-pressed={reviewOnly} onClick={() => setReviewOnly(!reviewOnly)}>
        <span>{label(lang, "На проверке", "In review")}</span><strong>{reviewCount}<Icon name={reviewOnly ? "close" : "next"} /></strong>
      </button>
    </section>
    <section className="admin-table-card panel">
      <div className="staff-list-header">
        <h2>{reviewOnly ? label(lang, "На проверке", "In review") : label(lang, "Студенты", "Students")} <small aria-live="polite">{filtered.length}</small></h2>
        <StaffSearch lang={lang} value={query} onChange={setQuery} />
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table progress-table">
          <thead><tr>{[label(lang, "Студент", "Student"), "Email", label(lang, "Дата въезда", "Arrival"), label(lang, "Прогресс", "Progress"), label(lang, "Дата визы", "Visa date"), label(lang, "Связь", "Contact")].map(title => <th scope="col" key={title}>{title}</th>)}</tr></thead>
          <tbody>{filtered.map(student => {
            const done = activeProgress(student.progress || []).filter(item => item.track === track && isStepVerified(item)).length;
            const percent = Math.round(done / stepCount * 100);
            const date = (step: number) => {
              const row = student.progress?.find(item => item.track === track && item.step_index === step);
              const saved = row?.admin_date || row?.student_date;
              return saved ? new Date(saved).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB") : "—";
            };
            return <tr key={student.dbId} onClick={() => setSelected(student)} className="clickable-row">
              <td className="student-name">
                <button type="button" className="student-cell" onClick={(event) => { event.stopPropagation(); setSelected(student); }}>
                  <span className="avatar table-avatar" aria-hidden="true">{initials(student.name)}</span>
                  <span><strong>{student.name}</strong>{updated.has(student.dbId || 0) && <span className="activity-flag">{label(lang, "Новое", "New")}</span>}<small>{student.id} · {student.country}</small></span>
                  <Icon name="next" />
                </button>
              </td>
              <td className="student-email"><span className="email-cell">{student.email || "—"}</span></td>
              <td className="student-arrival"><span className="cell-caption">{label(lang, "Дата въезда", "Arrival")}</span><span className="date-cell">{date(9)}</span></td>
              <td className="student-percent"><div className="table-progress">
                <span className="cell-caption">{label(lang, "Прогресс", "Progress")}</span>
                <div><span style={{ width: percent + "%" }} /></div><strong>{percent}%</strong>
              </div></td>
              <td className="student-visa"><span className="cell-caption">{label(lang, "Дата визы", "Visa date")}</span><span className="date-cell">{date(7)}</span></td>
              <td className="student-contact">
                <button type="button" className="row-message" aria-label={label(lang, "Сообщения — ", "Messages — ") + student.name} onClick={(event) => { event.stopPropagation(); onOpenMessages(student); }}><Icon name="messages" /></button>
              </td>
            </tr>;
          })}</tbody>
        </table>
        {!filtered.length && <div role="status" className="empty-state table-empty">{!rows.length ? label(lang, "Студенты ещё не зарегистрированы.", "No students registered yet.") : label(lang, "По этим условиям студентов нет.", "No matching students.")}</div>}
      </div>
    </section>
    {selected && <StudentDetailModal lang={lang} student={selected} readOnly={readOnly} onClose={() => setSelected(null)} onOpenMessages={() => onOpenMessages(selected)} onChanged={onStudentChanged} />}
    {registerOpen && <StaffDialog title={label(lang, "Регистрация студента", "Register student")} className="register-modal" onClose={() => setRegisterOpen(false)}>
      <header className="sheet-header"><h2>{label(lang, "Регистрация студента", "Register student")}</h2><button className="modal-close" aria-label={closeLabel} onClick={() => setRegisterOpen(false)}><Icon name="close" /></button></header>
      <div className="register-form"><label>{label(lang, "ФИО", "Full name")}<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
        <label>{label(lang, "ID абитуриента", "Applicant ID")}<input value={form.id} onChange={(event) => setForm({ ...form, id: event.target.value })} /></label>
        <label>{label(lang, "Страна", "Country")}<input value={form.country} onChange={(event) => setForm({ ...form, country: event.target.value })} /></label>
        <label>{label(lang, "Email для приглашения", "Invitation email")}<input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
        <label>{label(lang, "Логин студента", "Student login")}<input value={form.login} onChange={(event) => setForm({ ...form, login: event.target.value })} /></label>
        <label>{label(lang, "Временный пароль", "Temporary password")}<input type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label></div>
      <button className="primary-button" disabled={!form.name || !form.id || !form.country || !form.login || !form.password} onClick={() => { void onRegister(form); setRegisterOpen(false); }}>{label(lang, "Создать доступ", "Create access")}</button>
    </StaffDialog>}
    {viewerOpen && <StaffDialog title={label(lang, "Создать доступ наблюдателя", "Create viewer access")} className="register-modal" onClose={() => setViewerOpen(false)}>
      <header className="sheet-header"><h2>{label(lang, "Создать доступ наблюдателя", "Create viewer access")}</h2><button className="modal-close" aria-label={closeLabel} onClick={() => setViewerOpen(false)}><Icon name="close" /></button></header>
      <div className="register-form"><label>{label(lang, "Имя", "Name")}<input value={viewer.name} onChange={(event) => setViewer({ ...viewer, name: event.target.value })} /></label>
        <label>{label(lang, "Логин", "Login")}<input value={viewer.login} onChange={(event) => setViewer({ ...viewer, login: event.target.value })} /></label>
        <label>{label(lang, "Пароль", "Password")}<input type="password" value={viewer.password} onChange={(event) => setViewer({ ...viewer, password: event.target.value })} /></label></div>
      <button className="primary-button" disabled={!viewer.login || !viewer.password} onClick={() => { void onCreateViewer(viewer.login, viewer.password, viewer.name || "Наблюдатель"); setViewerOpen(false); }}>{label(lang, "Создать доступ", "Create access")}</button>
    </StaffDialog>}</div>;
}

export default function Home() {
  const [lang, setLang] = useState<Lang>(() => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("lang") === "en" ? "en" : "ru");
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [track, setTrack] = useState<TrackKey>("onsite");
  const [students, setStudents] = useState<Student[]>([]);
  const [completed, setCompleted] = useState<Record<TrackKey, boolean[]>>({ onsite: Array<boolean>(routeStorageSize).fill(false), distance: Array<boolean>(routeStorageSize).fill(false) });
  const [progressRows, setProgressRows] = useState<ProgressRow[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [dates, setDates] = useState<Record<number, string>>({});
  const [view, setView] = useState<View>(() => requestedSection());
  const [messageTarget, setMessageTarget] = useState<Student | null>(null);
  const [toast, setToast] = useState("");
  const role = authUser?.role || "student";
  const [unread, setUnread] = useState(0);
  const badges = useHistoryBadges(role === "admin" ? authUser?.id : undefined);
  const [record, setRecord] = useState<{ student: Student; day?: string; pane: RecordPane } | null>(null);
  const openHistory = (item: HistoryStudent, day?: string) => {
    setRecord({ student: { dbId: item.user_id, id: item.student_id || item.login, name: item.full_name, country: item.country || "", track: item.track, login: item.login, email: item.email }, day, pane: day ? "history" : "profile" });
  };

  function navigate(next: View) { setView(next); const url = new URL(window.location.href); url.searchParams.set("section", next); url.hash = ""; window.history.replaceState({}, "", url.pathname + url.search); }
  useLayoutEffect(() => { window.scrollTo({ top: 0, left: 0, behavior: "instant" }); }, [view]);
  function changeLanguage(value: Lang) { setLang(value); if (typeof window !== "undefined") { const url = new URL(window.location.href); url.searchParams.set("lang", value); window.history.replaceState({}, "", url.pathname + url.search + url.hash); } }
  function notify(message: string) { setToast(message); window.setTimeout(() => setToast(""), 2600); }
  async function loadStudents() { const response = await fetch(`/api/students?track=${track}`, { credentials: "include" }); if (!response.ok) return; const payload = await response.json(); setStudents((payload.students || []).map((student: any) => ({ dbId: student.id, name: student.full_name, id: student.student_id, email: student.email, country: student.country, track: student.track, login: student.login, profile: student.profile, progress: student.progress }))); }
  useEffect(() => { fetch("/api/auth/me", { credentials: "include" }).then(async (response) => { if (response.ok) { const payload = await response.json(); setAuthUser(payload.user); if (payload.user.role === "student" && requestedSection() === "history") navigate("route"); if (payload.user.track) setTrack(payload.user.track); } }).catch(() => setAuthError(label(lang, "Сервер авторизации недоступен", "Authentication server is unavailable"))).finally(() => setAuthChecked(true)); }, []);
  useEffect(() => {
    if (!authUser || authUser.role !== "student") return;
    const controller = new AbortController();
    let inFlight = false;
    async function refresh(initial = false) {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await fetch(`/api/progress?track=${track}`, { credentials: "include", cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Cannot load route");
        const rows: ProgressRow[] = (await response.json()).progress || [];
        if (controller.signal.aborted) return;
        setProgressRows(rows);
        if (initial) {
          const next = Array<boolean>(routeStorageSize).fill(false);
          const nextAnswers: Record<number, string> = {};
          const nextDates: Record<number, string> = {};
          rows.forEach((row) => {
            if (row.step_index < next.length) next[row.step_index] = isStepCompleted(row);
            if (row.answer) nextAnswers[row.step_index] = row.answer;
            if (row.student_date || (dateStepIds.has(row.step_index) && row.admin_date)) nextDates[row.step_index] = String(row.student_date || row.admin_date).slice(0, 10);
          });
          setCompleted((current) => ({ ...current, [track]: next }));
          setAnswers(nextAnswers); setDates(nextDates);
        }
      } catch {
        if (initial && !controller.signal.aborted) notify(label(lang, "Не удалось загрузить маршрут", "Could not load route"));
      } finally { inFlight = false; }
    }
    void refresh(true);
    const timer = window.setInterval(() => { void refresh(); }, 10000);
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [authUser, track]);
  useEffect(() => { if (authUser && (authUser.role === "admin" || authUser.role === "viewer")) void loadStudents(); }, [authUser, track]);
  async function handleLogin(login: string, password: string) { setAuthBusy(true); setAuthError(""); try { const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ login, password }) }); const payload = await response.json(); if (!response.ok || !payload.user) throw new Error(payload.error || label(lang, "Не удалось войти", "Could not sign in")); setAuthUser(payload.user); if (payload.user.track) setTrack(payload.user.track); navigate(payload.user.role === "student" ? (requestedSection() === "history" ? "route" : requestedSection()) : (["messages", "notifications", "profile"].includes(requestedSection()) || (payload.user.role === "admin" && ["medicine", "history"].includes(requestedSection())) ? requestedSection() : "admin")); } catch (error) { setAuthError(error instanceof Error ? error.message : label(lang, "Не удалось войти", "Could not sign in")); } finally { setAuthBusy(false); } }
  async function handleLogout() { await fetch("/api/auth/logout", { method: "POST", credentials: "include" }); setAuthUser(null); setRecord(null); setMessageTarget(null); setAuthError(""); navigate("route"); }
  function updateCompleted(index: number, value: boolean) { setCompleted((current) => ({ ...current, [track]: current[track].map((item, itemIndex) => itemIndex === index ? value : item) })); }
  async function toggleStep(index: number) { if (dateStepIds.has(index)) return; const value = !completed[track][index]; updateCompleted(index, value); const response = await fetch("/api/progress", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ track, stepIndex: index, completed: value, answer: answers[index] || "", studentDate: dates[index] || "" }) }); if (!response.ok) notify(label(lang, "Не удалось сохранить этап", "Could not save stage")); else notify(value ? label(lang, "Этап отмечен", "Stage marked") : label(lang, "Отметка снята", "Stage unmarked")); }
  async function saveStepField(index: number, field: "answer" | "studentDate", value: string) { const stageCompleted = dateStepIds.has(index) && field === "studentDate" ? Boolean(value || progressRows.find((row) => row.step_index === index)?.admin_date) : completed[track][index]; if (dateStepIds.has(index) && field === "studentDate") updateCompleted(index, stageCompleted); if (field === "answer") setAnswers((current) => ({ ...current, [index]: value })); else setDates((current) => ({ ...current, [index]: value })); await fetch("/api/progress", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ track, stepIndex: index, completed: stageCompleted, answer: field === "answer" ? value : answers[index] || "", studentDate: field === "studentDate" ? value : dates[index] || "" }) }); }
  async function registerStudent(student: Student & { password?: string }) { const response = await fetch("/api/students", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ name: student.name, studentId: student.id, country: student.country, email: student.email, track: student.track, login: student.login, password: student.password }) }); const payload = await response.json(); notify(response.ok ? label(lang, `Доступ для ${student.name} создан`, `Access for ${student.name} created`) : payload.error || label(lang, "Не удалось зарегистрировать студента", "Could not register student")); if (response.ok) await loadStudents(); }
  async function createViewer(login: string, password: string, name: string) { const response = await fetch("/api/users/viewer", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify({ login, password, name }) }); const payload = await response.json(); notify(response.ok ? label(lang, `Наблюдатель ${login} создан`, `Viewer ${login} created`) : payload.error || label(lang, "Не удалось создать доступ", "Could not create access")); }
  function downloadCsv() { const headers = ["Студент", "ID", "Страна", "Email", ...routeSteps.map((step, index) => `Шаг ${index + 1}: ${step.title}`), ...routeSteps.filter((step) => step.input === "date").map((step) => `Дата: ${step.title}`)]; const rows = students.filter((student) => student.track === track).map((student) => { const status = routeSteps.map((step) => isStepVerified(student.progress?.find((item) => item.track === track && item.step_index === step.id)) ? "Пройден" : "Не пройден"); const adminDates = routeSteps.filter((step) => step.input === "date").map((step) => { const row = student.progress?.find((item) => item.track === track && item.step_index === step.id); return (row?.admin_date || row?.student_date)?.slice(0, 10) || ""; }); return [student.name, student.id, student.country, student.email || "", ...status, ...adminDates]; }); const csv = [headers, ...rows].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(";")).join("\r\n"); const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" })); const link = document.createElement("a"); link.href = url; link.download = `students-${track}-2026.csv`; document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60000); }
  if (!authChecked) return <main className="login-page login-loading"><div className="login-spinner" /><span>{label(lang, "Проверяем сессию…", "Checking session…")}</span></main>;
  if (!authUser) return <LoginScreen lang={lang} onLangChange={changeLanguage} onLogin={handleLogin} error={authError} busy={authBusy} />;
  const activeCompleted = completed[track];
  const studentRows = progressRows;
  const historyOpen = role === "admin" && view === "history";
  const medicalReview = role === "admin" && view === "medicine";
  return <main className={`app-shell ${role === "student" ? "student-shell" : "staff-shell"}`}><aside className="sidebar"><div className="brand-lockup"><div className="brand-mark">П</div><div><strong>ПСПбГМУ</strong><span>{label(lang, "Подготовительное отделение", "Preparatory department")}</span></div></div><div className="side-label">{role === "student" ? label(lang, "ЛИЧНЫЙ КАБИНЕТ", "PERSONAL ACCOUNT") : label(lang, "ПАНЕЛЬ КОМИССИИ", "ADMISSIONS PANEL")}</div><nav className="nav-list" aria-label="Navigation">{role === "student" ? <>{studentSections.map((section) => <button key={section.key} className={`nav-item ${view === section.key ? "active" : ""}`} onClick={() => navigate(section.key)} aria-current={view === section.key ? "page" : undefined} title={label(lang, section.ru, section.en)}><span className="nav-icon" aria-hidden="true">{section.icon}</span><span className="nav-text">{label(lang, section.ru, section.en)}</span></button>)}</> : <StaffNavigation lang={lang} readOnly={role === "viewer"} navigate={navigate} view={view} unread={unread} updates={badges.reduce((n, item) => n + Number(item.days), 0)} />}</nav><button className="nav-item sidebar-logout" onClick={() => void handleLogout()}><span className="nav-icon">↪</span>{label(lang, "Выйти", "Sign out")}</button><div className="sidebar-bottom"><div className="side-help"><span className="help-icon">?</span><div><strong>{label(lang, "Нужна помощь?", "Need help?")}</strong><span>{label(lang, "Напишите в сообщения", "Open messages")}</span></div></div><div className="side-profile"><div className="avatar small">{initials(authUser.name)}</div><div><strong>{authUser.name}</strong><span>{role === "admin" ? label(lang, "Администратор", "Administrator") : role === "viewer" ? label(lang, "Наблюдатель", "Viewer") : label(lang, "Студент", "Student")}</span></div></div></div></aside><section className="workspace"><header className="topbar">
      {role !== "student" && <div className="staff-brand"><div className="brand-mark">П</div><div><strong>ПСПбГМУ</strong><small>{role === "viewer" ? label(lang, "Просмотр", "View only") : label(lang, "Администратор", "Administrator")}</small></div></div>}
      <div className="breadcrumbs"><span>{label(lang, "ПОДГОТОВИТЕЛЬНОЕ ОТДЕЛЕНИЕ", "PREPARATORY DEPARTMENT")}</span><b>/</b><strong>{role === "student" ? label(lang, "ЛИЧНЫЙ КАБИНЕТ", "PERSONAL ACCOUNT") : label(lang, "ПАНЕЛЬ КОМИССИИ", "ADMISSIONS PANEL")}</strong></div><div className="top-actions"><CommunicationStatus onUnread={role === "student" ? undefined : setUnread} key={authUser.id} lang={lang} role={role} view={view} onMessages={() => navigate("messages")} onNotifications={() => navigate("notifications")} /><LanguageSwitch lang={lang} onChange={changeLanguage} /><span className="role-badge">{role === "admin" ? label(lang, "Администратор", "Administrator") : role === "viewer" ? label(lang, "Только просмотр", "View only") : label(lang, "Студент", "Student")}</span><div className="top-profile"><div className="avatar">{initials(authUser.name)}</div><div><strong>{authUser.name}</strong><span>{authUser.login}</span></div><button className="logout-button" aria-label={label(lang, "Выйти", "Sign out")} onClick={() => void handleLogout()}>{role !== "student" && <Icon name="exit" />}<span>{label(lang, "Выйти", "Sign out")}</span></button></div></div></header>{view === "notifications" && <NotificationsPage key={authUser.id} lang={lang} role={role} />}{role === "student" && view === "route" && <StudentRoute lang={lang} track={track} completed={activeCompleted} progress={studentRows} dates={dates} onToggle={(index) => void toggleStep(index)} onSaveField={(index, field, value) => void saveStepField(index, field, value)} onOpenMessages={() => { navigate("messages"); setMessageTarget(null); }} onOpenProfile={() => navigate("profile")} onOpenSection={navigate} />}{role === "student" && (view === "internet" || view === "dean" || view === "medicine" || view === "services" || view === "migration" || view === "payment") && <StudentTopicPanel section={view} lang={lang} completed={activeCompleted} answers={answers} dates={dates} onToggle={(index) => void toggleStep(index)} onSaveField={(index, field, value) => void saveStepField(index, field, value)} onOpenMessages={() => navigate("messages")} />}{role === "student" && view === "profile" && <div className="content"><StudentProfilePanel lang={lang} onSaved={notify} /></div>}{role === "student" && view === "messages" && <div className="content"><MessagesPanel lang={lang} studentId={authUser.id} studentName={authUser.name} readOnly={false} onClose={() => navigate("route")} /></div>}
    {historyOpen && <HistoryPanel lang={lang} onOpen={openHistory} revision={badges.map(b => b.latest).join(",")} />}
    {record && role === "admin" && <StudentDetailModal student={record.student} day={record.day} initialPane={record.pane} lang={lang}
      readOnly={false} onClose={() => setRecord(null)} onChanged={() => void loadStudents()} onOpenMessages={() => setMessageTarget(record.student)} />}
    {medicalReview && <MedicalResultsPanel key={authUser.id} lang={lang} />}
    {(role === "admin" || role === "viewer") && view === "profile" && <ProfileOverview lang={lang} updated={new Set(badges.filter(item => item.profile).map(item => item.user_id))} onOpen={role === "admin" ? openHistory : undefined} />}{(role === "admin" || role === "viewer") && view === "messages" && <MessagesInbox lang={lang} readOnly={role === "viewer"} />}{(role === "admin" || role === "viewer") && (view !== "messages" && view !== "notifications" && view !== "profile" && !medicalReview && !historyOpen) && <AdminDashboard lang={lang} updated={new Set(badges.map(item => item.user_id))} track={track} students={students} readOnly={role === "viewer"} onTrackChange={setTrack} onExport={downloadCsv} onRegister={registerStudent} onCreateViewer={createViewer} onOpenMessages={(student) => { setMessageTarget(student); navigate("admin"); }} onStudentChanged={() => void loadStudents()} />}{messageTarget && (role === "admin" || role === "viewer") && <StaffDialog title={label(lang, "Сообщения", "Messages")} className="message-modal" onClose={() => setMessageTarget(null)}><MessagesPanel lang={lang} studentId={messageTarget.dbId || 0} studentName={messageTarget.name} staff readOnly={role === "viewer"} onClose={() => setMessageTarget(null)} /></StaffDialog>}</section>{toast && <div className="toast"><span>✓</span>{toast}</div>}</main>;
}
