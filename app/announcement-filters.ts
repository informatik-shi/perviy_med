import { isStepCompleted, isStepVerified } from "./route-steps";

type StepStatus = { step_index: number; completed: number; admin_completed: number; student_date: number; admin_date: number };
export type Recipient = {
  id: number; full_name: string; student_id: string | null; login: string; country: string;
  track: string; profileSaved: number; documents: string[]; steps: StepStatus[];
};
export type Mode = "group" | "all" | "manual";
export type Filters = {
  query: string; country: string; track: string; visa: string; medical: string; profile: string;
  document: string; uploaded: string; stage: string; status: string;
};
export const initialFilters: Filters = {
  query: "", country: "", track: "", visa: "", medical: "", profile: "",
  document: "", uploaded: "no", stage: "", status: "unverified",
};
export const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase().replace(/ё/g, "е");
export const hasFilters = (f: Filters) => Boolean(f.query.trim() || f.country || f.track || f.visa || f.medical || f.profile || f.document || f.stage);

export function stageStatus(student: Recipient, index: number) {
  const step = student.steps.find(item => item.step_index === index);
  if (isStepVerified(step)) return "verified";
  return isStepCompleted(step) ? "pending" : "missing";
}

export function matchesRecipient(student: Recipient, f: Filters) {
  if (f.track && student.track !== f.track) return false;
  if (f.country && (normalize(student.country) || "-") !== f.country) return false;
  if (f.visa && student.documents.includes("visa") !== (f.visa === "yes")) return false;
  if (f.profile && Boolean(student.profileSaved) !== (f.profile === "yes")) return false;
  if (f.document && student.documents.includes(f.document) !== (f.uploaded === "yes")) return false;
  const matchesStage = (index: number, status: string) => {
    const actual = stageStatus(student, index);
    return status === "unverified" ? actual !== "verified" : status === actual;
  };
  if (f.medical && !matchesStage(18, f.medical)) return false;
  if (f.stage && !matchesStage(Number(f.stage), f.status)) return false;
  if (f.query.trim()) {
    const fields = normalize([student.full_name, student.student_id, student.login, student.country].join(" "));
    if (!normalize(f.query).split(" ").every(term => fields.includes(term))) return false;
  }
  return true;
}

export function audience(mode: Mode, students: Recipient[], filtered: Recipient[], filters: Filters, selected: Set<number>) {
  if (mode === "all") return students;
  if (mode === "group") return hasFilters(filters) ? filtered : [];
  return students.filter(student => selected.has(student.id));
}
