import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const compile = async file => ts.transpileModule(await readFile(new URL("../app/" + file + ".ts", import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
}).outputText;
const moduleUrl = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const code = (await compile("announcement-filters")).replace("./route-steps", moduleUrl(await compile("route-steps")));
const { audience, matchesRecipient, initialFilters } = await import(moduleUrl(code));

const anna = { id: 1, full_name: "Анна Петрова", login: "petrova", country: "Индия", student_id: "A1", track: "onsite", profileSaved: 1,
  documents: ["exam_results", "ovir_certificate"], steps: [{ step_index: 18, completed: 1 }, { step_index: 0, admin_completed: 1 }] };
const bob = { ...anna, id: 2, full_name: "Bob", student_id: "B2", login: "bob", track: "distance", documents: ["visa"], steps: [{ step_index: 18, admin_completed: 1 }, { step_index: 9, student_date: 1 }] };
const max = { ...anna, id: 3, full_name: "Анна Максимова", login: "max", student_id: "A3", country: "", profileSaved: 0, documents: [], steps: [] };
const students = [anna, bob, max];
const ids = (filters, mode = "group", picked = []) => {
  const values = { ...initialFilters, ...filters };
  const rows = students.filter(student => matchesRecipient(student, values));
  return audience(mode, students, rows, values, new Set(picked)).map(row => row.id);
};

test("a group needs a filter, all ignores filters and manual keeps earlier picks", () => {
  assert.deepEqual(ids({}), []);
  assert.deepEqual(ids({ query: "   " }), []);
  assert.deepEqual(ids({ query: "other" }, "all"), [1, 2, 3]);
  assert.deepEqual(ids({ track: "distance" }, "manual", [1, 1, 2, 999]), [1, 2]);
  assert.deepEqual(ids({ query: "аННа" }), [1, 3]);
  assert.deepEqual(ids({ query: "аННа A1" }), [1]);
  assert.deepEqual(ids({ country: "-" }), [3]);
});
test("visa uploads and OVIR certificates are distinct, constraints combine", () => {
  assert.deepEqual(ids({ visa: "yes" }), [2]);
  assert.deepEqual(ids({ visa: "no", country: "индия", track: "onsite", medical: "unverified" }), [1]);
  assert.deepEqual(ids({ document: "ovir_certificate", uploaded: "yes" }), [1]);
  assert.deepEqual(ids({ document: "exam_results", uploaded: "no", profile: "no" }), [3]);
  assert.deepEqual(ids({ country: "индия", visa: "yes", medical: "pending" }), []);
});
test("medical and route stages use administrative verification, including date-based stages", () => {
  assert.deepEqual(ids({ medical: "verified" }), [2]);
  assert.deepEqual(ids({ medical: "unverified" }), [1, 3]);
  assert.deepEqual(ids({ medical: "pending" }), [1]);
  assert.deepEqual(ids({ medical: "missing" }), [3]);
  assert.deepEqual(ids({ stage: "0", status: "verified" }), [1]);
  assert.deepEqual(ids({ stage: "9", status: "pending" }), [2]);
});
