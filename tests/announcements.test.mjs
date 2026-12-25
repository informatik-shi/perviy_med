import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import mysql from "mysql2/promise";
import { initAnnouncements } from "../server/announcements.mjs";

test("private conversations, targeted announcements and read tracking", { skip: process.env.CHAT_TEST_LOCAL !== "1" }, async (t) => {
  const origin = process.env.CHAT_TEST_ORIGIN || "http://127.0.0.1:4000";
  assert(["localhost", "127.0.0.1", "gateway", "api"].includes(new URL(origin).hostname), "Run these fixtures only against local Docker");
  const pool = mysql.createPool({ host: process.env.DB_HOST, user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME, connectionLimit: 5 });
  const users = [];
  const fixture = async (role) => {
    const name = "qa-notice-" + randomBytes(8).toString("hex");
    const [result] = await pool.execute("INSERT INTO users (login,password_hash,role,full_name,student_id,track) VALUES (?,'test-session-only',?,?,?, 'onsite')", [name, role, name, role === "student" ? name : null]);
    users.push(result.insertId);
    const token = randomBytes(32).toString("hex");
    await pool.execute("INSERT INTO sessions (token,user_id,expires_at) VALUES (?,?,DATE_ADD(NOW(), INTERVAL 1 HOUR))", [token, result.insertId]);
    return { id: result.insertId, cookie: "spbgmu_session=" + token };
  };
  const request = (user, path, options = {}) => fetch(origin + path, { ...options, headers: { ...(user ? { Cookie: user.cookie } : {}), ...options.headers } });
  const post = (user, path, payload = {}) => request(user, path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const get = async (user, path) => { const result = await request(user, path); assert.equal(result.status, 200); return result.json(); };
  try {
    const admin = await fixture("admin"), viewer = await fixture("viewer");
    const first = await fixture("student"), second = await fixture("student"), outsider = await fixture("student");
    let announcementId;
    const payload = { title: "Встреча с деканатом", message: "Завтра в 12:00. Кабинет 9.\nВозьмите документы.", studentIds: [first.id, second.id, first.id], clientToken: randomBytes(16).toString("hex") };
    await t.test("migrations are repeatable and recipients are restricted to staff", async () => {
      await initAnnouncements(pool); await initAnnouncements(pool);
      assert.equal((await request(null, "/api/communication-summary")).status, 401);
      assert.equal((await request(first, "/api/message-recipients")).status, 403);
      assert.equal((await post(first, "/api/announcements", payload)).status, 403);
      assert.equal((await post(viewer, "/api/announcements", payload)).status, 403);
      const recipients = await get(admin, "/api/message-recipients");
      assert(recipients.students.some((item) => item.id === first.id));
      assert(!recipients.students.some((item) => [admin.id, viewer.id].includes(item.id)));
    });
    await t.test("only the admin receives current route statuses and uploaded file types", async () => {
      const endpoint = "/api/announcement-recipients";
      for (const user of [first, viewer]) assert.equal((await request(user, endpoint)).status, 403);
      assert.equal((await request(null, endpoint)).status, 401);
      assert.equal((await post(admin, endpoint)).status, 405);
      await pool.execute("UPDATE users SET country='India' WHERE id=?", [first.id]);
      await pool.execute("INSERT INTO profiles (user_id,data) VALUES (?,?)", [second.id, JSON.stringify({ homeCountry: "Peru", phone: "private" })]);
      await pool.execute("INSERT INTO progress (user_id, track, step_index, completed, admin_completed, answer) VALUES (?, 'onsite', 18, 1, 0, 'private'), (?, 'distance', 18, 1, 1, 'other'), (?, 'onsite', 18, 1, 1, 'private')", [first.id, first.id, second.id]);
      for (const [table, kind] of [["migration", "visa"], ["migration", "visa"], ["migration", "ovir_certificate"], ["medical", "exam_results"], ["payment", "invoice"], ["payment", "receipt"], ["services", "snils"]]) {
        await pool.execute(`INSERT INTO ${table}_documents (user_id,kind,file_name,mime_type,byte_size,file_data) VALUES (?,?,'private.png','image/png',1,'x')`, [first.id, kind]);
      }
      const { students } = await get(admin, endpoint);
      assert(!students.some(item => item.id === admin.id || item.id === viewer.id));
      const a = students.find(item => item.id === first.id), b = students.find(item => item.id === second.id);
      assert.deepEqual(a.documents.sort(), ["exam_results", "ovir_certificate", "receipt", "snils", "visa"]);
      assert.equal(a.country, "India");
      assert.equal(a.steps.length, 1);
      assert.equal(a.steps[0].admin_completed, 0);
      assert.equal(b.steps[0].admin_completed, 1);
      assert.deepEqual(b.documents, []);
      assert.equal(b.country, "Peru");
      assert.equal(b.profileSaved, 1);
      assert.equal(a.profileSaved, 0);
      assert(!JSON.stringify([a, b]).includes("private"));
    });
    await t.test("questions, replies and unread summaries remain private", async () => {
      assert.equal((await post(first, "/api/messages", { message: "Как получить справку?" })).status, 201);
      const inbox = await get(admin, "/api/conversations");
      const thread = inbox.conversations.find((item) => item.id === first.id);
      assert.equal(thread.last_message, "Как получить справку?");
      assert.equal(Number(thread.unread_count), 1);
      assert((await get(admin, "/api/communication-summary")).unreadMessages >= 1);
      await get(viewer, "/api/messages?studentId=" + first.id);
      assert.equal(Number((await get(admin, "/api/conversations")).conversations.find((item) => item.id === first.id).unread_count), 1);
      await get(admin, "/api/messages?studentId=" + first.id);
      assert.equal(Number((await get(admin, "/api/conversations")).conversations.find((item) => item.id === first.id).unread_count), 0);
      assert.equal((await post(admin, "/api/messages", { studentId: first.id, message: "Подойдите в кабинет 9." })).status, 201);
      assert.equal((await get(first, "/api/communication-summary")).unreadMessages, 1);
      assert.equal((await get(second, "/api/communication-summary")).unreadMessages, 0);
      assert.equal((await request(second, "/api/messages?studentId=" + first.id)).status, 403);
      await get(first, "/api/messages");
      assert.equal((await get(first, "/api/communication-summary")).unreadMessages, 0);
      const readThread = await get(admin, "/api/messages?studentId=" + first.id);
      assert(readThread.messages.at(-1).read_at);
    });
    await t.test("selected students receive one notice despite duplicate and concurrent retries", async () => {
      const responses = await Promise.all([post(admin, "/api/announcements", payload), post(admin, "/api/announcements", payload)]);
      assert.deepEqual(responses.map((item) => item.status).sort(), [200, 201]);
      const sent = await responses[0].json(); announcementId = sent.id;
      assert.equal(sent.recipientCount, 2);
      const [rows] = await pool.execute("SELECT student_id,read_at FROM announcement_recipients WHERE announcement_id=?", [announcementId]);
      assert.equal(rows.length, 2); assert(rows.every((item) => item.read_at === null));
      const notices = (await get(first, "/api/announcements")).announcements;
      assert.equal(notices.length, 1); assert.equal(notices[0].body, payload.message);
      assert.equal((await get(first, "/api/communication-summary")).unreadAnnouncements, 1);
      assert.equal((await get(first, "/api/communication-summary")).unreadAnnouncements, 1);
      assert.equal((await get(second, "/api/communication-summary")).announcements[0].id, announcementId);
      assert.equal((await get(outsider, "/api/announcements?studentId=" + first.id)).announcements.length, 0);
      assert.equal((await get(outsider, "/api/communication-summary")).unreadAnnouncements, 0);
      assert.equal((await post(admin, "/api/announcements", { ...payload, message: "Изменённый текст" })).status, 409);
      assert.equal((await post(admin, "/api/announcements", { ...payload, studentIds: [outsider.id] })).status, 409);
    });
    await t.test("only the actual recipient can mark a notice read, without losing its history", async () => {
      const path = `/api/announcements/${announcementId}/read`;
      assert.equal((await post(outsider, path)).status, 404);
      assert.equal((await post(admin, path)).status, 403);
      assert.equal((await post(viewer, path)).status, 403);
      assert.equal((await post(first, path)).status, 200);
      assert.equal((await post(first, path)).status, 200);
      assert.equal((await get(first, "/api/communication-summary")).unreadAnnouncements, 0);
      assert.equal((await get(second, "/api/communication-summary")).unreadAnnouncements, 1);
      const saved = (await get(first, "/api/announcements")).announcements[0];
      assert.equal(saved.id, announcementId); assert(saved.read_at);
      const history = (await get(viewer, "/api/announcements")).announcements.find((item) => item.id === announcementId);
      assert.equal(Number(history.recipient_count), 2); assert.equal(Number(history.read_count), 1);
    });
    await t.test("invalid recipients and malformed content cannot create partial broadcasts", async () => {
      for (const patch of [{ studentIds: [] }, { studentIds: [first.id, admin.id] }, { studentIds: [first.id, 999999999] }, { studentIds: [String(first.id)] }, { studentIds: [-1] }, { title: " " }, { title: "x".repeat(191) }, { message: "x".repeat(10001) }, { message: " " }, { clientToken: "invalid" }]) {
        assert.equal((await post(admin, "/api/announcements", { ...payload, clientToken: randomBytes(16).toString("hex"), ...patch })).status, 400);
      }
      const [rows] = await pool.execute("SELECT id FROM announcements WHERE sender_id=?", [admin.id]); assert.equal(rows.length, 1);
      assert.equal((await request(first, "/api/announcements?before=bad")).status, 400);
      assert.equal((await request(first, "/api/announcements", { method: "DELETE" })).status, 405);
    });
    await t.test("one announcement reaches over 1000 distinct students atomically", async () => {
      const prefix = "qa-notice-bulk-" + randomBytes(10).toString("hex") + "-";
      const names = Array.from({ length: 1001 }, (_, i) => prefix + i);
      try {
        await pool.query("INSERT INTO users (login,password_hash,role,full_name,student_id,track) VALUES ?", [names.map(name => [name, "test-only", "student", name, name, "onsite"])]);
        const [created] = await pool.query("SELECT id FROM users WHERE login IN (?)", [names]);
        const studentIds = created.map(row => row.id);
        const bulk = { ...payload, studentIds, clientToken: randomBytes(16).toString("hex") };
        assert.equal((await post(admin, "/api/announcements", { ...bulk, studentIds: [...studentIds, Number.MAX_SAFE_INTEGER] })).status, 400);
        const sent = await post(admin, "/api/announcements", bulk);
        assert.equal(sent.status, 201);
        const result = await sent.json();
        assert.equal(result.recipientCount, 1001);
        assert.equal((await post(admin, "/api/announcements", bulk)).status, 200);
        const [[count]] = await pool.execute("SELECT COUNT(*) AS n FROM announcement_recipients WHERE announcement_id=?", [result.id]);
        assert.equal(count.n, 1001);
      } finally {
        await pool.query("DELETE FROM users WHERE login IN (?) AND password_hash='test-only'", [names]);
      }
    });
  } finally {
    for (const id of users) await pool.execute("DELETE FROM users WHERE id=? AND login LIKE 'qa-notice-%'", [id]);
    await pool.end();
  }
});
