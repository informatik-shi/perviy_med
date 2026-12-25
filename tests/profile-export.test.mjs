import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

async function moduleUrl(name, replace = (s) => s) {
  const source = replace(await readFile(new URL(`../app/${name}.ts`, import.meta.url), "utf8"));
  return "data:text/javascript;base64," + Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64");
}
const fieldsUrl = await moduleUrl("profile-fields");
const { profileFields, russianSkills } = await import(fieldsUrl);
const { questionnaireTable, questionnaireCsv } = await import(await moduleUrl("profile-export", (s) => s.replace('"./profile-fields"', JSON.stringify(fieldsUrl))));
const fixtures = [
  { id: 1, full_name: 'Тестовый; "Студент"', student_id: "001", login: "qa-onsite", country: "Тест", email: "registered@example.test", track: "onsite", profile: Object.fromEntries([...profileFields.map(([key]) => [key, `${key}; строка\nдва`]), ...russianSkills.map(([key], i) => [key, i % 2 ? "no" : "yes"]), ["russianLevel", "A1"]]) },
  { id: 2, full_name: "Distance student", student_id: "002", login: "qa-distance", country: null, email: null, track: "distance" },
];

test("summary includes both study formats, empty profiles and every questionnaire answer", () => {
  const before = structuredClone(fixtures);
  const [headers, onsite, distance] = questionnaireTable(fixtures, "ru");
  assert.equal(headers.length, 25);
  for (const [key, ru] of profileFields) assert.equal(onsite[headers.indexOf(ru)], fixtures[0].profile[key]);
  for (const [key, ru] of russianSkills) assert.equal(onsite[headers.indexOf(ru)], fixtures[0].profile[key] === "yes" ? "Да" : "Нет");
  assert.equal(onsite[headers.indexOf("ID студента")], "001");
  assert.equal(onsite[headers.indexOf("Формат обучения")], "Очный");
  assert.equal(distance[headers.indexOf("Формат обучения")], "Дистанционный");
  assert.equal(distance[headers.indexOf("Электронная почта родителя 1")], "");
  assert.equal(distance[headers.indexOf("Я умею читать по-русски")], "");
  assert.equal(onsite.at(-1), "A1");
  assert.equal(distance.length, headers.length);
  assert.deepEqual(fixtures, before);
});

test("CSV preserves Cyrillic, separators, quotes and multiline answers", () => {
  const csv = questionnaireCsv(fixtures, "ru");
  assert(csv.startsWith('\ufeff"ФИО при регистрации";'));
  assert(csv.includes('"Тестовый; ""Студент"""'));
  assert(csv.includes('"parentEmail1; строка\nдва"'));
  assert(csv.includes('"parentEmail2; строка\nдва"'));
  assert(csv.includes('\r\n"Distance student";'));
});

test("English headers and yes/no answers are localized; no-answer cells remain blank", () => {
  const [headers, first, second] = questionnaireTable(fixtures, "en");
  assert(headers.includes("Parent 1 email address"));
  assert(headers.includes("Parent 2 email address"));
  assert.equal(first[headers.indexOf("I know Russian letters")], "Yes");
  assert.equal(first[headers.indexOf("I can read Russian")], "No");
  assert.equal(second[headers.indexOf("I can read Russian")], "");
  assert.equal(questionnaireTable([], "ru").length, 1);
});

test("spreadsheet formulas in student-entered fields are exported as text", () => {
  for (const input of ["=1+1", "+79990000000", "-1+2", "@SUM(A1)", "  =1+1", "\ttext", "\rtext"]) {
    const csv = questionnaireCsv([{ ...fixtures[1], full_name: input }], "ru");
    assert(csv.includes(`\r\n"'${input}";`));
  }
});
