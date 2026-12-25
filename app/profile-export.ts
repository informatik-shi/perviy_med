import { profileFields, russianSkills } from "./profile-fields";

export type ProfileStudent = {
  id: number;
  full_name: string;
  student_id: string | null;
  login: string;
  country: string | null;
  email: string | null;
  track: "onsite" | "distance";
  profile?: Record<string, unknown>;
};

type Lang = "ru" | "en";
const label = (lang: Lang, ru: string, en: string) => lang === "ru" ? ru : en;

export function questionnaireTable(students: ProfileStudent[], lang: Lang): string[][] {
  const headers = [
    label(lang, "ФИО при регистрации", "Registered full name"),
    label(lang, "ID студента", "Student ID"),
    label(lang, "Логин", "Login"),
    label(lang, "Формат обучения", "Study format"),
    label(lang, "Страна при регистрации", "Registered country"),
    label(lang, "Email при регистрации", "Registered email"),
    ...profileFields.map(([, ru, en]) => label(lang, ru, en)),
    ...russianSkills.map(([, ru, en]) => label(lang, ru, en)),
    label(lang, "Ранее указанный уровень русского языка", "Previously stated Russian level"),
  ];
  return [headers, ...students.map((student) => {
    const profile = student.profile || {};
    return [
      student.full_name, student.student_id || "", student.login,
      student.track === "distance" ? label(lang, "Дистанционный", "Distance") : label(lang, "Очный", "On-site"),
      student.country || "", student.email || "",
      ...profileFields.map(([key]) => String(profile[key] ?? "")),
      ...russianSkills.map(([key]) => profile[key] === "yes" ? label(lang, "Да", "Yes") : profile[key] === "no" ? label(lang, "Нет", "No") : ""),
      String(profile.russianLevel ?? ""),
    ];
  })];
}

export function questionnaireCsv(students: ProfileStudent[], lang: Lang): string {
  return "\ufeff" + questionnaireTable(students, lang).map((row) => row.map((value) => {
    // Spreadsheet applications must treat student-entered content as text.
    const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(value) ? "'" + value : value;
    return `"${safe.replaceAll('"', '""')}"`;
  }).join(";")).join("\r\n");
}
