import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

const source = await readFile(new URL("../app/route-steps.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { routeSteps, activeStepIds, routeStorageSize, activeProgress, isStepCompleted, isStepVerified } = await import("data:text/javascript;base64," + Buffer.from(compiled).toString("base64"));

test("the Word revision has 20 stages in the requested order", () => {
  assert.deepEqual(routeSteps.map((step) => step.title), [
    "Приветствие, знакомство, контакты", "Интернет-кафе", "Анкета студента", "Оплата",
    "Оформление приглашения", "Оформление однократной въездной визы", "Срок действия однократной визы", "Дата приезда",
    "Место проживания и миграционный учёт", "Страховка", "СНИЛС", "Госуслуги", "Биометрия", "Номер телефона РФ",
    "Медицинское обследование в миграционном центре", "Зелёная карта: подача данных", "Зелёная карта: получение",
    "Поликлиника университета", "Поликлиника университета: допуск к занятиям", "Зачисление в группу",
  ]);
  assert.equal(new Set(routeSteps.map((step) => step.id)).size, 20);
});

test("reordering does not reassign existing student dates, answers or confirmations", () => {
  const ids = [0, 1, 4, 5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 22];
  assert.deepEqual(routeSteps.map((step) => step.id), ids);
  assert.equal(routeStorageSize, 24);
  const saved = [
    { step_index: 2, completed: true, answer: "Old FAQ answer" },
    { step_index: 3, completed: true },
    { step_index: 10, completed: true, admin_date: "2026-11-01" },
    { step_index: 11, completed: true },
    { step_index: 9, completed: true, student_date: "2026-11-09" },
    { step_index: 17, completed: true, answer: "+70000000000" },
    { step_index: 21, completed: true, admin_completed: true },
    { step_index: 22, completed: true },
  ];
  const original = structuredClone(saved);
  assert.deepEqual(activeProgress(saved).map((row) => row.step_index), [9, 17, 21, 22]);
  assert.deepEqual(saved, original);
  assert.equal(activeProgress(saved).find((row) => row.step_index === 9).student_date, "2026-11-09");
  assert.equal(activeProgress(saved).find((row) => row.step_index === 17).answer, "+70000000000");
  assert(!activeProgress(saved).some((row) => row.step_index === 23), "The new clearance stage starts uncompleted");
  assert.equal(routeSteps.at(-1).id, 22, "Enrollment retains its original record");
  for (const removed of [2, 3, 10, 11]) assert(!activeStepIds.has(removed));
});

test("Word navigation requests point to real sections and updated instructions", () => {
  const byId = Object.fromEntries(routeSteps.map((step) => [step.id, step]));
  for (const [id, section] of [[0, "dean"], [1, "internet"], [4, "profile"], [5, "payment"], [8, "migration"], [9, "migration"], [12, "migration"], [14, "services"], [17, "services"], [18, "medicine"], [21, "medicine"], [23, "medicine"]]) {
    assert.equal(byId[id].section, section);
  }
  assert.match(byId[0].description, /Кононовой Марине Юрьевне/);
  assert.match(byId[4].description, /уровень владения русским языком/);
  assert.match(byId[8].description, /Прикрепите фото однократной визы/);
  assert.match(byId[12].description, /в течение 7 дней/);
  assert.match(byId[14].description, /Прикрепите фото СНИЛС/);
  assert.match(byId[17].description, /Укажите номер телефона/);
  assert.equal(byId[21].description, "Оформите медицинскую карту, сдайте анализы.");
  assert.equal(byId[23].description, "Получите результаты анализов и допуск к занятиям от терапевта.");
});

test("only stages 6 and 8 use dates; all other stages retain manual completion", () => {
  assert.deepEqual(routeSteps.flatMap((step, index) => step.input === "date" ? [index + 1] : []), [6, 8]);
  assert(!routeSteps.some((step) => step.input === "text"));
  assert.equal(isStepCompleted(undefined), false);
  assert.equal(isStepCompleted({ step_index: 7, completed: false, student_date: "2026-11-12" }), true);
  assert.equal(isStepCompleted({ step_index: 9, completed: false, admin_date: "2026-11-13" }), true);
  assert.equal(isStepCompleted({ step_index: 7, completed: true }), false);
  assert.equal(isStepCompleted({ step_index: 5, completed: false, student_date: "2026-11-12" }), false, "A hidden legacy date must not mark a checkbox stage complete");
  assert.equal(isStepCompleted({ step_index: 5, completed: true }), true);
});

test("route completion requires administrator confirmation, including date stages", () => {
  const rows = routeSteps.map((step) => ({ step_index: step.id, completed: true, student_date: "2026-11-10", admin_date: "2026-11-11", admin_completed: 0 }));
  const percent = () => Math.round(activeProgress(rows).filter(isStepVerified).length / routeSteps.length * 100);
  assert.equal(isStepVerified(undefined), false);
  assert.equal(percent(), 0, "Student marks and dates alone must not count");
  rows.push({ step_index: 2, completed: true, admin_completed: 1 });
  assert.equal(percent(), 0, "Removed stages must not count");
  for (const id of [7, 9, 5]) rows.find((row) => row.step_index === id).admin_completed = 1;
  assert.equal(percent(), 15, "Three confirmed stages out of twenty");
  rows.find((row) => row.step_index === 7).admin_completed = 0;
  assert.equal(percent(), 10, "Revoking confirmation reduces progress");
  for (const row of rows) row.admin_completed = 1;
  assert.equal(percent(), 100);
});
