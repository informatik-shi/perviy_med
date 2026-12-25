export type ExamPhoto = {
  id: number;
  user_id: number;
  full_name: string;
  student_id: string | null;
  login: string;
  file_name: string;
  uploaded_at: number;
};

export type ResultSort = "newest" | "earliest" | "name" | "reverse";
const moscowDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit",
});

export function uploadDay(seconds: number) {
  return moscowDay.format(seconds * 1000);
}

export function groupResults(photos: ExamPhoto[], search: string, from: string, to: string, sort: ResultSort) {
  const tokens = search.trim().toLowerCase().split(/\s+/);
  const groups = new Map<number, ExamPhoto[]>();
  for (const photo of photos) {
    const day = uploadDay(photo.uploaded_at);
    if ((from && day < from) || (to && day > to)) continue;
    const name = [photo.full_name, photo.student_id, photo.login].join(" ").toLowerCase();
    if (!tokens.every((token) => name.includes(token))) continue;
    const group = groups.get(photo.user_id);
    if (group) group.push(photo);
    else groups.set(photo.user_id, [photo]);
  }
  const rows = [...groups.values()];
  for (const group of rows) group.sort((a, b) => b.uploaded_at - a.uploaded_at || b.id - a.id);
  return rows.sort(([a], [b]) => {
    const byName = a.full_name.localeCompare(b.full_name, "ru", { sensitivity: "base" }) || a.user_id - b.user_id;
    if (sort === "name") return byName;
    if (sort === "reverse") return -byName;
    const byTime = b.uploaded_at - a.uploaded_at;
    return (sort === "newest" ? byTime : -byTime) || byName;
  });
}
