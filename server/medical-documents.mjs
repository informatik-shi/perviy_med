import { handleStudentDocuments } from "./payment-documents.mjs";

export async function initMedicalDocuments(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS medical_documents (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    kind ENUM('results','green_card','clearance','exam_results') NOT NULL,
    file_name VARCHAR(190) NOT NULL,
    mime_type VARCHAR(50) NOT NULL,
    byte_size INT UNSIGNED NOT NULL,
    file_data MEDIUMBLOB NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_medical_student (user_id, created_at),
    CONSTRAINT fk_medical_student FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const [columns] = await pool.query("SHOW COLUMNS FROM medical_documents LIKE 'kind'");
  if (!columns[0].Type.includes("'exam_results'")) {
    await pool.query("ALTER TABLE medical_documents MODIFY kind ENUM('results','green_card','clearance','exam_results') NOT NULL");
  }
}

export async function handleMedicalDocuments(request, response, url, user, pool) {
  if (url.pathname === "/api/medical-documents/exam-results") {
    const send = (status, data) => {
      response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store" });
      response.end(JSON.stringify(data));
      return true;
    };
    if (user.role !== "admin") return send(403, { error: "Недостаточно прав" });
    if (request.method !== "GET") return send(405, { error: "Метод не поддерживается" });
    const [documents] = await pool.query(`
      SELECT d.id, d.user_id, d.file_name, UNIX_TIMESTAMP(d.created_at) AS uploaded_at,
             u.full_name, u.student_id, u.login
      FROM medical_documents d JOIN users u ON u.id = d.user_id
      WHERE d.kind = 'exam_results' AND u.role = 'student'
      ORDER BY d.created_at DESC, d.id DESC`);
    return send(200, { documents });
  }
  return handleStudentDocuments(request, response, url, user, pool, {
    root: "/api/medical-documents", table: "medical_documents", studentKinds: ["results", "green_card", "clearance", "exam_results"], adminKinds: [],
    hiddenFromViewer: "exam_results", photoOnly: "exam_results",
  });
}
