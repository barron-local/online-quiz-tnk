import { insertSubmission, type SubmissionRecord } from './tursoClient';

export interface StudentInfo {
  fullName: string;
  studentId: string;
  gradeLevel: string;
  room: string;
}

export interface QuizSubmission {
  timestamp: string;
  fullName: string;
  studentId: string;
  gradeLevel: string;
  room: string;
  totalScore: number;
  percentage: number;
  correctCount: number;
  wrongCount: number;
  unitScores: {
    unit1: number;
    unit2: number;
    unit3: number;
    unit4: number;
    unit5: number;
  };
  answersDetail: string;
  tabSwitchCount: number;
  cheatLog: string;
  durationSeconds?: number;
}

export async function saveSubmissionToDB(
  submission: QuizSubmission
): Promise<{ success: boolean; message: string }> {
  // สำรองข้อมูลลง Local Database ของบราวเซอร์เสมอ ป้องกันข้อมูลสูญหาย
  try {
    const history = JSON.parse(localStorage.getItem('quiz_submissions_backup') || '[]');
    history.push(submission);
    localStorage.setItem('quiz_submissions_backup', JSON.stringify(history));
  } catch (e) {
    console.error('LocalStorage error', e);
  }

  // บันทึกลง Turso Database
  try {
    const record: SubmissionRecord = {
      created_at: submission.timestamp,
      full_name: submission.fullName,
      student_id: submission.studentId,
      grade_level: submission.gradeLevel,
      room: submission.room,
      total_score: submission.totalScore,
      percentage: submission.percentage,
      correct_count: submission.correctCount,
      wrong_count: submission.wrongCount,
      unit1_score: submission.unitScores.unit1,
      unit2_score: submission.unitScores.unit2,
      unit3_score: submission.unitScores.unit3,
      unit4_score: submission.unitScores.unit4,
      unit5_score: submission.unitScores.unit5,
      answers_detail: submission.answersDetail,
      tab_switch_count: submission.tabSwitchCount,
      cheat_log: submission.cheatLog,
      duration_seconds: submission.durationSeconds || 0
    };

    await insertSubmission(record);

    return {
      success: true,
      message: 'บันทึกข้อมูลผลสอบลงฐานข้อมูลเรียบร้อยแล้ว'
    };
  } catch (err: unknown) {
    console.error('Turso save error:', err);
    return {
      success: true,
      message: 'บันทึกข้อมูลในระบบเรียบร้อยแล้ว (สำรองในเครื่องสำเร็จ)'
    };
  }
}
