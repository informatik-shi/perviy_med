import assert from "node:assert/strict";
import test from "node:test";
import { groupResults } from "../app/medical-results.ts";

const photo = (id, user_id, full_name, time) => ({
  id, user_id, full_name, student_id: "ID-" + user_id, login: "login" + user_id,
  uploaded_at: Date.parse(time) / 1000,
});
const photos = [
  photo(1, 3, "Анна Смирнова", "2026-11-09T20:59:59Z"),
  photo(2, 3, "Анна Смирнова", "2026-11-09T21:00:00Z"),
  photo(3, 5, "Анна Смирнова", "2026-11-10T20:59:59Z"),
  photo(4, 7, "Олег Иванов", "2026-11-10T21:00:00Z"),
];
const ids = (...args) => groupResults(photos, ...args).map((group) => group.map((file) => file.id));

test("filter each upload by Moscow date before grouping by student, even for identical names", () => {
  assert.deepEqual(ids("смирн АННА", "2026-11-10", "2026-11-10", "newest"), [[3], [2]]);
  assert.deepEqual(ids("id-3", "", "", "newest"), [[2, 1]]);
  assert.deepEqual(ids("login5", "", "", "newest"), [[3]]);
  assert.deepEqual(ids("", "", "2026-11-09", "newest"), [[1]]);
  assert.deepEqual(ids("", "2026-11-11", "", "newest"), [[4]]);
  assert.deepEqual(ids("нет", "", "", "newest"), []);
});
test("sort students by latest matching upload or by name in either direction", () => {
  assert.deepEqual(ids("", "", "", "newest"), [[4], [3], [2, 1]]);
  assert.deepEqual(ids("", "", "", "earliest"), [[2, 1], [3], [4]]);
  assert.deepEqual(ids("", "", "", "name"), [[2, 1], [3], [4]]);
  assert.deepEqual(ids("", "", "", "reverse"), [[4], [3], [2, 1]]);
});
