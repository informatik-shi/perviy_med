import { createHash } from "node:crypto";

export async function initAnnouncements(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS announcements (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    sender_id BIGINT UNSIGNED NOT NULL,
    title VARCHAR(190) NOT NULL,
    body TEXT NOT NULL,
    client_token VARCHAR(64) NOT NULL,
    recipients_hash CHAR(64) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE INDEX idx_announcement_token (sender_id, client_token),
    CONSTRAINT fk_announcement_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS announcement_recipients (
    announcement_id BIGINT UNSIGNED NOT NULL,
    student_id BIGINT UNSIGNED NOT NULL,
    read_at DATETIME NULL,
    PRIMARY KEY (announcement_id, student_id),
    INDEX idx_announcement_student (student_id, read_at, announcement_id),
    CONSTRAINT fk_announcement_recipient_item FOREIGN KEY (announcement_id) REFERENCES announcements(id) ON DELETE CASCADE,
    CONSTRAINT fk_announcement_recipient_user FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

export async function handleAnnouncements(request, response, url, user, pool, readBody) {
  const readMatch = /^\/api\/announcements\/([1-9]\d*)\/read$/.exec(url.pathname);
  if (!["/api/communication-summary", "/api/message-recipients", "/api/announcements"].includes(url.pathname) && !readMatch) return false;
  const done = (status, data) => {
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    response.end(JSON.stringify(data));
    return true;
  };
  const staff = ["admin", "viewer"].includes(user.role);
  if (url.pathname === "/api/message-recipients") {
    if (!staff) return done(403, { error: "Недостаточно прав" });
    if (request.method !== "GET") return done(405, { error: "Метод не поддерживается" });
    const [students] = await pool.query("SELECT id, full_name, student_id, login, track FROM users WHERE role='student' ORDER BY full_name, id");
    return done(200, { students });
  }
  if (url.pathname === "/api/communication-summary") {
    if (request.method !== "GET") return done(405, { error: "Метод не поддерживается" });
    const [counts] = user.role === "student"
      ? await pool.execute(`SELECT COUNT(*) AS unread, MAX(m.id) AS latest FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.recipient_id=? AND u.role='admin' AND m.read_at IS NULL`, [user.id])
      : await pool.query(`SELECT COUNT(*) AS unread, MAX(m.id) AS latest FROM messages m JOIN users u ON u.id=m.sender_id WHERE u.role='student' AND m.read_at IS NULL`);
    let announcements = [], unreadAnnouncements = 0;
    if (user.role === "student") {
      const [count] = await pool.execute("SELECT COUNT(*) AS unread FROM announcement_recipients WHERE student_id=? AND read_at IS NULL", [user.id]);
      unreadAnnouncements = Number(count[0].unread);
      [announcements] = await pool.execute(`SELECT a.id,a.title,a.body,a.created_at,u.full_name AS sender_name FROM announcement_recipients r JOIN announcements a ON a.id=r.announcement_id JOIN users u ON u.id=a.sender_id WHERE r.student_id=? AND r.read_at IS NULL ORDER BY a.id ASC LIMIT 50`, [user.id]);
    }
    return done(200, { unreadMessages: Number(counts[0].unread), latestMessageId: Number(counts[0].latest || 0), unreadAnnouncements, announcements });
  }
  if (readMatch) {
    if (user.role !== "student") return done(403, { error: "Недостаточно прав" });
    if (request.method !== "POST") return done(405, { error: "Метод не поддерживается" });
    const id = Number(readMatch[1]);
    if (!Number.isSafeInteger(id)) return done(400, { error: "Некорректное уведомление" });
    const [items] = await pool.execute("SELECT announcement_id FROM announcement_recipients WHERE announcement_id=? AND student_id=?", [id, user.id]);
    if (!items.length) return done(404, { error: "Уведомление не найдено" });
    await pool.execute("UPDATE announcement_recipients SET read_at=COALESCE(read_at,NOW()) WHERE announcement_id=? AND student_id=?", [id, user.id]);
    return done(200, { ok: true });
  }
  if (request.method === "GET") {
    const before = Number(url.searchParams.get("before") || Number.MAX_SAFE_INTEGER);
    if (!Number.isSafeInteger(before) || before < 1) return done(400, { error: "Некорректная страница" });
    const [items] = user.role === "student"
      ? await pool.execute(`SELECT a.id,a.title,a.body,a.created_at,u.full_name AS sender_name,r.read_at FROM announcement_recipients r JOIN announcements a ON a.id=r.announcement_id JOIN users u ON u.id=a.sender_id WHERE r.student_id=? AND a.id<? ORDER BY a.id DESC LIMIT 51`, [user.id, before])
      : await pool.execute(`SELECT a.id,a.title,a.body,a.created_at,u.full_name AS sender_name,COUNT(r.student_id) AS recipient_count,SUM(r.read_at IS NOT NULL) AS read_count FROM announcements a JOIN users u ON u.id=a.sender_id JOIN announcement_recipients r ON r.announcement_id=a.id WHERE a.id<? GROUP BY a.id ORDER BY a.id DESC LIMIT 51`, [before]);
    return done(200, { announcements: items.slice(0, 50), hasMore: items.length > 50 });
  }
  if (request.method !== "POST") return done(405, { error: "Метод не поддерживается" });
  if (user.role !== "admin") return done(403, { error: "Недостаточно прав" });
  const payload = await readBody(request);
  const title = typeof payload.title === "string" ? payload.title.trim() : "";
  const message = typeof payload.message === "string" ? payload.message.trim() : "";
  const token = typeof payload.clientToken === "string" ? payload.clientToken : "";
  if (!title || title.length > 190 || !message || message.length > 10000) return done(400, { error: "Укажите заголовок до 190 символов и текст до 10 000 символов" });
  if (!/^[a-z0-9-]{16,64}$/i.test(token)) return done(400, { error: "Некорректный идентификатор отправки" });
  if (!Array.isArray(payload.studentIds) || !payload.studentIds.length || payload.studentIds.length > 1000 || payload.studentIds.some((id) => !Number.isSafeInteger(id) || id < 1)) return done(400, { error: "Выберите от 1 до 1000 студентов" });
  const ids = [...new Set(payload.studentIds)].sort((a, b) => a - b);
  const recipientsHash = createHash("sha256").update(JSON.stringify(ids)).digest("hex");
  const duplicateResult = (item) => item.title === title && item.body === message && item.recipients_hash === recipientsHash;
  const placeholders = ids.map(() => "?").join(",");
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.execute("SELECT id,title,body,recipients_hash FROM announcements WHERE sender_id=? AND client_token=?", [user.id, token]);
    if (existing.length) {
      await connection.rollback();
      return duplicateResult(existing[0]) ? done(200, { ok: true, id: existing[0].id, recipientCount: ids.length, duplicate: true }) : done(409, { error: "Эта отправка уже сохранена с другим текстом или получателями" });
    }
    const [students] = await connection.execute(`SELECT id FROM users WHERE role='student' AND id IN (${placeholders}) FOR SHARE`, ids);
    if (students.length !== ids.length) {
      await connection.rollback();
      return done(400, { error: "Некоторые получатели не найдены. Обновите список студентов" });
    }
    const [result] = await connection.execute("INSERT INTO announcements (sender_id,title,body,client_token,recipients_hash) VALUES (?,?,?,?,?)", [user.id, title, message, token, recipientsHash]);
    await connection.execute(`INSERT INTO announcement_recipients (announcement_id,student_id) VALUES ${ids.map(() => "(?,?)").join(",")}`, ids.flatMap((id) => [result.insertId, id]));
    await connection.commit();
    return done(201, { ok: true, id: result.insertId, recipientCount: ids.length });
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") {
      const [items] = await pool.execute("SELECT id,title,body,recipients_hash FROM announcements WHERE sender_id=? AND client_token=?", [user.id, token]);
      if (items.length) return duplicateResult(items[0]) ? done(200, { ok: true, id: items[0].id, recipientCount: ids.length, duplicate: true }) : done(409, { error: "Эта отправка уже сохранена с другим текстом или получателями" });
    }
    throw error;
  } finally { connection.release(); }
}
