import { createClient } from '@libsql/client/web';

const TURSO_URL = import.meta.env.VITE_TURSO_DATABASE_URL || '';
const TURSO_AUTH_TOKEN = import.meta.env.VITE_TURSO_AUTH_TOKEN || '';

export const turso = createClient({
  url: TURSO_URL,
  authToken: TURSO_AUTH_TOKEN,
});

export interface SubmissionRecord {
  id?: number;
  created_at: string;
  full_name: string;
  student_id: string;
  grade_level: string;
  room: string;
  total_score: number;
  percentage: number;
  correct_count: number;
  wrong_count: number;
  unit1_score: number;
  unit2_score: number;
  unit3_score: number;
  unit4_score: number;
  unit5_score: number;
  answers_detail: string;
  // ฟิลด์ระบบตรวจจับการโกง (Anti-Cheat & Proctoring)
  tab_switch_count?: number;
  cheat_log?: string;
  duration_seconds?: number;
}

let schemaInitialized = false;

// สร้างตารางอัตโนมัติหากยังไม่มี (พร้อมคอลัมน์ tab_switch_count และ cheat_log)
export async function initTursoSchema() {
  if (schemaInitialized) return;
  try {
    await turso.execute(`
      CREATE TABLE IF NOT EXISTS quiz_submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        created_at TEXT NOT NULL,
        full_name TEXT NOT NULL,
        student_id TEXT NOT NULL,
        grade_level TEXT NOT NULL,
        room TEXT NOT NULL,
        total_score INTEGER NOT NULL,
        percentage INTEGER NOT NULL,
        correct_count INTEGER NOT NULL,
        wrong_count INTEGER NOT NULL,
        unit1_score INTEGER NOT NULL,
        unit2_score INTEGER NOT NULL,
        unit3_score INTEGER NOT NULL,
        unit4_score INTEGER NOT NULL,
        unit5_score INTEGER NOT NULL,
        answers_detail TEXT NOT NULL,
        tab_switch_count INTEGER DEFAULT 0,
        cheat_log TEXT DEFAULT '',
        duration_seconds INTEGER DEFAULT 0
      )
    `);

    // Migration เผื่อตารางเดิมสร้างไปแล้ว ให้เพิ่มคอลัมน์แบบปลอดภัย
    try {
      await turso.execute('ALTER TABLE quiz_submissions ADD COLUMN tab_switch_count INTEGER DEFAULT 0');
    } catch {
      // คอลัมน์มีอยู่แล้ว ข้ามได้
    }
    try {
      await turso.execute("ALTER TABLE quiz_submissions ADD COLUMN cheat_log TEXT DEFAULT ''");
    } catch {
      // คอลัมน์มีอยู่แล้ว ข้ามได้
    }
    try {
      await turso.execute('ALTER TABLE quiz_submissions ADD COLUMN duration_seconds INTEGER DEFAULT 0');
    } catch {
      // คอลัมน์มีอยู่แล้ว ข้ามได้
    }

    await turso.execute(`
      CREATE TABLE IF NOT EXISTS quiz_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )
    `);

    schemaInitialized = true;
    console.log('Turso schema initialized & verified.');
  } catch (err) {
    console.error('Failed to init Turso schema:', err);
  }
}

// ฟังก์ชันบันทึกคะแนนสอบและประวัติการโกง
export async function insertSubmission(sub: SubmissionRecord) {
  await initTursoSchema();
  return await turso.execute({
    sql: `INSERT INTO quiz_submissions (
      created_at, full_name, student_id, grade_level, room,
      total_score, percentage, correct_count, wrong_count,
      unit1_score, unit2_score, unit3_score, unit4_score, unit5_score,
      answers_detail, tab_switch_count, cheat_log, duration_seconds
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      sub.created_at,
      sub.full_name,
      sub.student_id,
      sub.grade_level,
      sub.room,
      sub.total_score,
      sub.percentage,
      sub.correct_count,
      sub.wrong_count,
      sub.unit1_score,
      sub.unit2_score,
      sub.unit3_score,
      sub.unit4_score,
      sub.unit5_score,
      sub.answers_detail,
      sub.tab_switch_count || 0,
      sub.cheat_log || 'ปกติ (ไม่มีพฤติกรรมน่าสงสัย)',
      sub.duration_seconds || 0
    ]
  });
}

// ฟังก์ชันดึงรายการคะแนนทั้งหมดสำหรับหน้าคุณครู
export async function getAllSubmissions(): Promise<SubmissionRecord[]> {
  await initTursoSchema();
  const res = await turso.execute('SELECT * FROM quiz_submissions ORDER BY id DESC');
  return res.rows.map(row => ({
    id: Number(row.id),
    created_at: String(row.created_at || ''),
    full_name: String(row.full_name || ''),
    student_id: String(row.student_id || ''),
    grade_level: String(row.grade_level || ''),
    room: String(row.room || ''),
    total_score: Number(row.total_score || 0),
    percentage: Number(row.percentage || 0),
    correct_count: Number(row.correct_count || 0),
    wrong_count: Number(row.wrong_count || 0),
    unit1_score: Number(row.unit1_score || 0),
    unit2_score: Number(row.unit2_score || 0),
    unit3_score: Number(row.unit3_score || 0),
    unit4_score: Number(row.unit4_score || 0),
    unit5_score: Number(row.unit5_score || 0),
    answers_detail: String(row.answers_detail || ''),
    tab_switch_count: Number(row.tab_switch_count || 0),
    cheat_log: String(row.cheat_log || 'ปกติ (ไม่มีพฤติกรรมน่าสงสัย)'),
    duration_seconds: Number(row.duration_seconds || 0)
  }));
}

export async function getShuffleQuestionsSetting(): Promise<boolean> {
  try {
    await initTursoSchema();
    const res = await turso.execute({
      sql: "SELECT value FROM quiz_settings WHERE key = 'shuffle_questions'",
      args: [],
    });
    return res.rows[0]?.value === 'true';
  } catch (err) {
    console.error('Failed to get shuffle setting:', err);
    return false;
  }
}

export async function setShuffleQuestionsSetting(enabled: boolean): Promise<void> {
  await initTursoSchema();
  await turso.execute({
    sql: "INSERT OR REPLACE INTO quiz_settings (key, value) VALUES ('shuffle_questions', ?)",
    args: [enabled ? 'true' : 'false'],
  });
}

export async function getShuffleChoicesSetting(): Promise<boolean> {
  try {
    await initTursoSchema();
    const res = await turso.execute({
      sql: "SELECT value FROM quiz_settings WHERE key = 'shuffle_choices'",
      args: [],
    });
    return res.rows[0]?.value === 'true';
  } catch (err) {
    console.error('Failed to get shuffle choices setting:', err);
    return false;
  }
}

export async function setShuffleChoicesSetting(enabled: boolean): Promise<void> {
  await initTursoSchema();
  await turso.execute({
    sql: "INSERT OR REPLACE INTO quiz_settings (key, value) VALUES ('shuffle_choices', ?)",
    args: [enabled ? 'true' : 'false'],
  });
}

export async function deleteSubmissionsByIds(ids: number[]): Promise<void> {
  if (ids.length === 0) return;
  await initTursoSchema();
  const placeholders = ids.map(() => '?').join(', ');
  await turso.execute({
    sql: `DELETE FROM quiz_submissions WHERE id IN (${placeholders})`,
    args: ids,
  });
}

export async function deleteAllSubmissions(): Promise<void> {
  await initTursoSchema();
  await turso.execute('DELETE FROM quiz_submissions');
}

export async function clearSubmissionCheatStatus(id: number): Promise<void> {
  await initTursoSchema();
  await turso.execute({
    sql: "UPDATE quiz_submissions SET tab_switch_count = 0, cheat_log = '[]' WHERE id = ?",
    args: [id],
  });
}
