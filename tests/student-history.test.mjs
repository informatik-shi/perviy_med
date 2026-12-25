import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import mysql from "mysql2/promise";

test("Daily student history", { skip: process.env.PAYMENT_TEST_LOCAL !== "1" }, async (t) => {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST, user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  const origin = process.env.PAYMENT_TEST_ORIGIN || "http://127.0.0.1:4000";
  const users = [];
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a54sAAAAASUVORK5CYII=", "base64");
  const fixture = async (role) => {
    const name = "qa-history-" + randomBytes(8).toString("hex");
    const [result] = await db.execute("INSERT INTO users (login,password_hash,role,full_name,student_id,track) VALUES (?, ?, ?, ?, ?, 'onsite')", [name, "test-session-only", role, name, role === "student" ? name : null]);
    users.push(result.insertId);
    const token = randomBytes(32).toString("hex");
    await db.execute("INSERT INTO sessions (token,user_id,expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR))", [token, result.insertId]);
    return { name, id: result.insertId, cookie: "spbgmu_session=" + token };
  };
  const request = (user, path, options = {}) => fetch(origin + path, { ...options, headers: { ...(user ? { Cookie: user.cookie } : {}), ...options.headers } });
  const post = (who, path, data) => request(who, path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const api = "/api/student-history";
  try {
    const student = await fixture("student"), other = await fixture("student");
    const admin = await fixture("admin"), colleague = await fixture("admin"), viewer = await fixture("viewer");
    const get = async (path, who = admin) => {
      const response = await request(who, api + path);
      assert.equal(response.status, 200);
      return response.json();
    };
    const list = "?q=" + student.name;
    const details = "/events?studentId=" + student.id;
    const read = api + "/read?studentId=" + student.id;
    const badge = async () => (await get("/badges")).students.find(row => row.user_id === student.id);
    const profile = { homeCity: "Kazan", russianLetters: "yes" };
    const progress = { track: "onsite", stepIndex: 9, completed: true, studentDate: "2026-09-10" };
    const message = { message: "I have arrived", clientToken: randomBytes(16).toString("hex") };
    await t.test("only administrators may read or acknowledge updates", async () => {
      for (const who of [null, student, viewer]) {
        const status = who ? 403 : 401;
        for (const path of ["", "/badges", details]) assert.equal((await request(who, api + path)).status, status);
        assert.equal((await post(who, read, { ids: [1] })).status, status);
      }
      assert.equal((await post(admin, read, { ids: [] })).status, 400);
      assert.equal((await request(admin, api + details + "&day=invalid")).status, 400);
      assert.deepEqual((await get(list)).updates, []);
    });
    let day, events;
    await t.test("one row per day includes each real student change once, newest first", async () => {
      for (let i = 0; i < 2; i++) {
        assert.equal((await post(student, "/api/profile", { profile })).status, 200);
        assert.equal((await post(student, "/api/progress", progress)).status, 200);
      }
      assert.equal((await post(admin, "/api/progress", { ...progress, userId: student.id, adminCompleted: true })).status, 200);
      const upload = await request(student, "/api/medical-documents?kind=exam_results", {
        method: "POST", headers: { "Content-Type": "image/png", "X-File-Name": "result.png" }, body: png,
      });
      assert.equal(upload.status, 201);
      assert.equal((await post(student, "/api/messages", message)).status, 201);
      assert.equal((await post(student, "/api/messages", message)).status, 200);
      profile.homeCity = "Moscow";
      assert.equal((await post(student, "/api/profile", { profile })).status, 200);
      assert.equal((await post(other, "/api/profile", { profile })).status, 200);
      const { updates } = await get(list);
      assert.equal(updates.length, 1);
      const row = updates[0];
      assert.equal(row.user_id, student.id);
      assert.deepEqual([row.total, row.unread, row.profiles, row.stages, row.documents, row.messages].map(Number), [5, 5, 2, 1, 1, 1]);
      day = row.day;
      events = (await get(details + "&day=" + day)).events;
      assert.deepEqual(events.map(event => event.kind), ["profile", "message", "document", "progress", "profile"]);
      assert.deepEqual(events[0].payload.changes, [{ key: "homeCity", before: "Kazan", after: "Moscow" }]);
      assert.equal(events[1].message, message.message);
      assert.deepEqual(events[2].payload, { fileId: (await upload.json()).id, kind: "exam_results", name: "result.png" });
      assert.deepEqual(Buffer.from(await (await request(admin, "/api/medical-documents/" + events[2].payload.fileId)).arrayBuffer()), png);
      assert.equal(events[3].payload.changes.find(change => change.key === "studentDate").after, progress.studentDate);
      assert.equal(Number((await badge()).profile), 1);
    });
    await t.test("reads apply to the selected student and administrator and exclude concurrent changes", async () => {
      profile.homeCity = "";
      assert.equal((await post(student, "/api/profile", { profile })).status, 200);
      const others = (await get("/events?studentId=" + other.id)).events;
      const ids = [...events, ...others].map(item => item.id);
      assert.equal((await post(admin, read, { ids })).status, 200);
      assert.equal((await get("/events?studentId=" + other.id)).events.length, 1);
      const remaining = (await get(details)).events;
      assert.equal(remaining.length, 1);
      assert.deepEqual(remaining[0].payload.changes, [{ key: "homeCity", before: "Moscow", after: "" }]);
      assert.equal((await get(details, colleague)).events.length, 6);
      assert.equal((await post(admin, read, { ids: [remaining[0].id] })).status, 200);
      assert.equal(await badge(), undefined);
      assert.deepEqual((await get(details)).events, []);
      const reviewed = (await get(details + "&all=1")).events;
      assert.equal(reviewed.length, 6);
      assert.ok(reviewed.every(event => !event.unread));
      assert.deepEqual((await get(list + "&unread=1")).updates, []);
      assert.equal((await get(details + "&day=" + day)).events.length, 6);
      assert.equal((await post(student, "/api/progress", { ...progress, completed: false })).status, 200);
      const { updates } = await get(list + "&unread=1");
      assert.equal(updates.length, 1);
      assert.equal(Number(updates[0].unread), 1);
      assert.equal(Number((await badge()).profile), 0);
    });
    await t.test("separate Moscow calendar days are sorted and paginated", async () => {
      await db.execute("UPDATE student_activity SET occurred_at='2024-01-02 23:59:59' WHERE user_id=? AND id=?", [student.id, events.at(-1).id]);
      assert.deepEqual((await get(list)).updates.map(row => row.day), [day, "2024-01-02"]);
      assert.equal((await get(list + "&limit=1")).more, true);
      assert.equal((await get(details + "&day=2024-01-02")).events.length, 1);
      assert.equal((await get(list + "&unread=1")).updates.length, 1);
    });
  } finally {
    if (users.length) await db.query("DELETE FROM users WHERE id IN (?) AND login LIKE 'qa-history-%'", [users]);
    await db.end();
  }
});
