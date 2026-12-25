// Moscow calendar time is stored independently of the SQL session's time zone.
export async function initStudentHistory(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS student_activity (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    kind ENUM('profile','progress','document','message') NOT NULL,
    payload JSON NOT NULL,
    occurred_at DATETIME(6) NOT NULL,
    activity_day DATE GENERATED ALWAYS AS (DATE(occurred_at)) STORED,
    INDEX idx_activity_student_day (user_id, activity_day, id),
    INDEX idx_activity_date (activity_day, occurred_at),
    CONSTRAINT fk_activity_student FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS student_activity_reads (
    admin_id BIGINT UNSIGNED NOT NULL,
    event_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (admin_id, event_id),
    CONSTRAINT fk_activity_admin FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_activity_event FOREIGN KEY (event_id) REFERENCES student_activity(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

export async function transaction(pool, write) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await write(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}

export function recordActivity(connection, studentId, kind, payload) {
  return connection.execute(`INSERT INTO student_activity (user_id, kind, payload, occurred_at)
    VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(6), INTERVAL 3 HOUR))`, [studentId, kind, JSON.stringify(payload)]);
}

// Store only the changed fields. A submitted blank and an absent value both mean empty.
export function changedFields(previous, current) {
  const fields = new Set([...Object.keys(previous), ...Object.keys(current)]);
  const value = (obj, key) => Object.hasOwn(obj, key) ? String(obj[key] ?? "") : "";
  const changes = [];
  for (const key of fields) {
    const before = value(previous, key);
    const after = value(current, key);
    if (before !== after) changes.push({ key, before, after });
  }
  return changes;
}

const joins = `FROM student_activity a
  JOIN users u ON a.user_id=u.id AND u.role='student'
  LEFT JOIN student_activity_reads r ON r.event_id=a.id AND r.admin_id=?`;

export async function handleStudentHistory(request, response, url, user, pool, body) {
  const root = "/api/student-history";
  if (url.pathname !== root && !url.pathname.startsWith(root + "/")) return false;
  function send(status, value) {
    response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store" });
    response.end(JSON.stringify(value));
    return true;
  }
  if (user.role !== "admin") return send(403, { error: "Недостаточно прав" });
  const path = url.pathname.slice(root.length);
  const params = url.searchParams;
  const studentId = Number(params.get("studentId"));
  if ((path === "/events" || path === "/read") && (!Number.isSafeInteger(studentId) || studentId < 1)) return send(400, { error: "Не указан студент" });
  if (request.method === "POST" && path === "/read") {
    // Acknowledge only what the administrator actually saw. Concurrent saves stay unread.
    const { ids } = await body(request);
    if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every(id => Number.isSafeInteger(id) && id > 0)) {
      return send(400, { error: "Некорректный список обновлений" });
    }
    await pool.query(`INSERT IGNORE INTO student_activity_reads (admin_id, event_id)
      SELECT ?, id FROM student_activity WHERE user_id=? AND id IN (?)`, [user.id, studentId, ids]);
    return send(200, { ok: true });
  }
  if (request.method !== "GET") return send(405, { error: "Метод не поддерживается" });
  if (path === "/badges") {
    const [rows] = await pool.execute(`SELECT a.user_id, COUNT(DISTINCT a.activity_day) AS days,
      MAX(a.kind='profile') AS profile, MAX(a.id) AS latest ${joins}
      WHERE r.event_id IS NULL GROUP BY a.user_id`, [user.id]);
    return send(200, { students: rows });
  }
  if (path === "/events") {
    const day = params.get("day");
    if (day !== null && !/^\d{4}-\d{2}-\d{2}$/.test(day)) return send(400, { error: "Некорректная дата" });
    const filter = day ? " AND a.activity_day=?" : params.get("all") === "1" ? "" : " AND r.event_id IS NULL";
    const [events] = await pool.execute(`SELECT a.id, a.kind, a.payload, (r.event_id IS NULL) AS unread,
      DATE_FORMAT(a.occurred_at,'%Y-%m-%d %H:%i:%s') AS occurred, m.body AS message
      ${joins}
      LEFT JOIN messages m ON a.kind='message' AND m.sender_id=a.user_id AND m.id=CAST(a.payload->>'$.messageId' AS UNSIGNED)
      WHERE a.user_id=?${filter}
      ORDER BY a.occurred_at DESC, a.id DESC`, day ? [user.id, studentId, day] : [user.id, studentId]);
    return send(200, { events });
  }
  if (path !== "") return send(404, { error: "Не найдено" });
  const search = (params.get("q") || "").trim().slice(0, 190);
  const limit = Number(params.get("limit") || 30);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10000) return send(400, { error: "Некорректный размер списка" });
  const [updates] = await pool.query(`SELECT a.user_id, u.student_id, u.full_name, u.login, u.track, u.country, u.email,
    DATE_FORMAT(a.activity_day,'%Y-%m-%d') AS day, DATE_FORMAT(MAX(a.occurred_at),'%H:%i') AS time,
    MAX(a.id) AS latest, COUNT(*) AS total, SUM(r.event_id IS NULL) AS unread,
    SUM(a.kind='profile') AS profiles, SUM(a.kind='document') AS documents,
    SUM(a.kind='progress') AS stages, SUM(a.kind='message') AS messages
    ${joins}
    WHERE INSTR(CONCAT_WS(' ',u.full_name,u.student_id,u.login,u.email), ?) > 0
    GROUP BY a.user_id, a.activity_day, u.id
    ${params.get("unread") === "1" ? "HAVING unread > 0" : ""}
    ORDER BY MAX(a.occurred_at) DESC, latest DESC LIMIT ?`, [user.id, search, limit + 1]);
  // mysql2 returns SUM values as decimal strings.
  for (const row of updates) {
    for (const key of ["unread", "profiles", "documents", "stages", "messages"]) row[key] = Number(row[key]);
  }
  return send(200, { updates: updates.slice(0, limit), more: updates.length > limit });
}
