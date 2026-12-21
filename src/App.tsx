import React, { useState, useEffect, useRef } from 'react';
import { QUESTIONS_DATA, UNITS } from './questions';
import { 
  type StudentInfo, 
  type QuizSubmission, 
  saveSubmissionToDB 
} from './sheetService';
import { getShuffleQuestionsSetting, getShuffleChoicesSetting } from './tursoClient';
import studentsFallback from './studentsFallback.json';
import { ShapeIcon } from './ShapeIcon';
import { TeacherDashboard } from './TeacherDashboard';
import { 
  ChevronLeft, 
  ChevronRight, 
  Send, 
  Grid, 
  User, 
  Hash, 
  GraduationCap, 
  Users,
  Lock,
  AlertTriangle,
  BarChart3,
  FileEdit,
  Info,
  Award
} from 'lucide-react';

type Step = 'register' | 'quiz' | 'result' | 'teacher';

export function App() {
  const [step, setStep] = useState<Step>('register');

  const [student, setStudent] = useState<StudentInfo>({
    fullName: '',
    studentId: '',
    gradeLevel: 'ปวส. 1',
    room: 'กลุ่ม 1',
  });
  const [customGrade, setCustomGrade] = useState('');
  const [customRoom, setCustomRoom] = useState('');
  const [titlePrefix, setTitlePrefix] = useState('');

  interface DirectoryStudent {
    id: string;
    first_name: string;
    last_name: string;
    level?: string;
    group?: string;
    student_number?: number;
    status?: string;
  }
  const [studentDirectory, setStudentDirectory] = useState<DirectoryStudent[]>(studentsFallback);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [registerErrorModal, setRegisterErrorModal] = useState<{
    title: string;
    message: string;
    allowProceed?: boolean;
    studentName?: string;
    expectedGrade?: string;
    expectedRoom?: string;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [studentIdError, setStudentIdError] = useState<string | null>(null);
  const studentIdErrorTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [quizQuestions, setQuizQuestions] = useState(QUESTIONS_DATA);
  const quizStartTimeRef = useRef<number>(Date.now());
  const questionTimesRef = useRef<Record<number, number>>({});
  const questionEnteredAtRef = useRef<number>(Date.now());

  const recordCurrentQuestionTime = () => {
    const q = quizQuestions[currentIndex];
    if (!q) return;
    // หากข้อนี้เคยบันทึกเวลาและตอบไปแล้ว ไม่ต้องบวกเวลาสะสมเพิ่มเมื่อย้อนกลับมาดู/แก้ไข
    if (questionTimesRef.current[q.id] !== undefined && userAnswers[q.id]) {
      questionEnteredAtRef.current = Date.now();
      return;
    }
    const elapsed = Math.max(0, Math.round((Date.now() - questionEnteredAtRef.current) / 1000));
    questionTimesRef.current[q.id] = (questionTimesRef.current[q.id] || 0) + elapsed;
    questionEnteredAtRef.current = Date.now();
  };
  const [userAnswers, setUserAnswers] = useState<Record<number, 'ก' | 'ข' | 'ค' | 'ง'>>({});
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showGridModal, setShowGridModal] = useState(false);
  const [cancelConfirmStep, setCancelConfirmStep] = useState<0 | 1 | 2>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [submissionResult, setSubmissionResult] = useState<QuizSubmission | null>(null);

  // --- SMART ANTI-CHEAT & PROCTORING SYSTEM ---
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [cheatLogs, setCheatLogs] = useState<string[]>([]);
  const [showCheatWarning, setShowCheatWarning] = useState<{
    category: 'tab' | 'blur' | 'screenshot' | 'devtools' | 'contextmenu' | 'fullscreen' | 'system';
    title: string;
    description: string;
    isGrace?: boolean;
    graceCount?: number;
  } | null>(null);

  // สถิติการคลิกขวาและออกจากโหมดเต็มจอ (ให้สิทธิ์กดพลาดได้ 2 ครั้งแรกโดยไม่ถูกส่งรายงานเป็นทุจริต)
  const rightClickCountRef = useRef(0);
  const fullscreenExitCountRef = useRef(0);
  // ตรวจจับการวาร์ปเมาส์ (AI Agent / Bot Mouse Teleport)
  const mouseMoveCountRef = useRef(0);
  const lastClickPosRef = useRef<{ x: number; y: number } | null>(null);
  const teleportCountRef = useRef(0);

  // ใช้ Ref ป้องกัน State Stale ระหว่าง Event Listeners
  const stepRef = useRef(step);
  stepRef.current = step;

  const [isFullscreenExited, setIsFullscreenExited] = useState(false);

  // Debounce ref ป้องกันการนับเบิ้ล (เช่น visibilitychange + blur ยิงพร้อมกันตอนสลับแท็บ)
  const lastCheatTimeRef = useRef<number>(0);

  const isTestMode = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('test') === '1';

  const logCheat = (
    category: 'tab' | 'blur' | 'screenshot' | 'devtools' | 'contextmenu' | 'fullscreen' | 'system',
    title: string,
    description: string
  ) => {
    if (isTestMode || stepRef.current !== 'quiz') return;
    const now = Date.now();
    // ถ้าเพิ่งตรวจจับเหตุการณ์ไปเมื่อไม่เกิน 1 วินาที ให้ถือเป็นแอคชั่นเดียวกัน (ไม่นับเบิ้ล)
    if (now - lastCheatTimeRef.current < 1000) {
      return;
    }
    lastCheatTimeRef.current = now;

    // สำหรับกรณีคลิกขวา: ครั้งที่ 1 และ 2 จะเตือนแบบ Grace Warning (ยังไม่ส่งรายงานครู / ยังไม่นับสถิติโกง)
    if (category === 'contextmenu') {
      rightClickCountRef.current += 1;
      if (rightClickCountRef.current <= 2) {
        setShowCheatWarning({
          category,
          title: 'แจ้งเตือน: ไม่อนุญาตให้คลิกขวาบนหน้าข้อสอบ',
          description: 'ระบบไม่อนุญาตให้ใช้เมาส์ขวาบนหน้าต่างข้อสอบ',
          isGrace: true,
          graceCount: rightClickCountRef.current
        });
        return;
      }
    }

    // สำหรับกรณีออกจากโหมดเต็มจอ: ครั้งที่ 1 และ 2 จะเตือนแบบ Grace Warning (ยังไม่ส่งรายงานครู / ยังไม่นับสถิติโกง)
    if (category === 'fullscreen') {
      fullscreenExitCountRef.current += 1;
      if (fullscreenExitCountRef.current <= 2) {
        setShowCheatWarning({
          category,
          title: 'แจ้งเตือน: กรุณาทำข้อสอบในโหมดเต็มจอ',
          description: 'ระบบไม่อนุญาตให้ออกจากโหมดเต็มจอระหว่างทำแบบทดสอบ',
          isGrace: true,
          graceCount: fullscreenExitCountRef.current
        });
        return;
      }
    }

    const timeStr = new Date().toLocaleTimeString('th-TH');
    const logEntry = `[${timeStr}] [${title}] ${description}`;
    setCheatLogs((prev) => [...prev, logEntry]);
    setTabSwitchCount((prev) => prev + 1);
    setShowCheatWarning({
      category,
      title,
      description,
      isGrace: false
    });
  };

  useEffect(() => {
    // 1. ตรวจจับการสลับแท็บ / พับหน้าจอ (Page Visibility API)
    const handleVisibilityChange = () => {
      if (document.hidden) {
        logCheat('tab', 'สลับแท็บหรือเปิดแท็บใหม่', 'ตรวจพบการสลับไปยังแท็บอื่น หรือย่อหน้าต่างเบราว์เซอร์');
      }
    };

    // 2. ตรวจจับการหลุดโฟกัสจากหน้าต่างสอบ (Window Blur)
    // หมายเหตุ: เมื่อผู้ใช้กด Win+Shift+S (Snipping Tool) บน Windows หรือคลิกนอกหน้าต่าง
    // เบราว์เซอร์จะ trigger window.blur ทันที
    const handleWindowBlur = () => {
      logCheat('blur', 'ออกจากหน้าต่างข้อสอบ', 'คลิกออกนอกหน้าต่าง สลับโปรแกรม หรือเปิดเครื่องมือจับภาพภายนอก');
    };

    // 3. ตรวจจับคีย์ลัดแคปหน้าจอ & DevTools (PrintScreen, Win+Shift+S, Mac screenshots, F12, Ctrl+Shift+I, etc.)
    const checkScreenshotOrDevTools = (e: KeyboardEvent) => {
      if (stepRef.current !== 'quiz') return;

      const isPrintScreen = e.key === 'PrintScreen' || e.keyCode === 44 || e.code === 'PrintScreen';
      const isSnippingTool = (e.key === 's' || e.key === 'S') && (e.metaKey || e.ctrlKey) && e.shiftKey;
      const isMacScreenshot = (e.metaKey && e.shiftKey && (e.key === '3' || e.key === '4' || e.key === '5'));
      const isWinClipboard = (e.key === 'v' || e.key === 'V') && e.metaKey;
      const isWinOrMetaKey = e.key === 'Meta' || e.key === 'OS' || e.code === 'MetaLeft' || e.code === 'MetaRight';

      if (isPrintScreen || isSnippingTool || isMacScreenshot || isWinClipboard || isWinOrMetaKey) {
        e.preventDefault();
        logCheat(
          (isWinClipboard || isWinOrMetaKey) ? 'system' : 'screenshot',
          isWinClipboard ? 'เปิดประวัติคลิปบอร์ด (Win + V)' : isWinOrMetaKey ? 'กดปุ่ม Windows / คีย์ลัดระบบ' : 'บันทึกภาพหน้าจอ (Screenshot)',
          isWinClipboard
            ? 'ระบบไม่อนุญาตให้เปิดประวัติคลิปบอร์ด (Win + V) ระหว่างทำแบบทดสอบ'
            : isWinOrMetaKey
            ? 'ระบบไม่อนุญาตให้กดปุ่ม Windows หรือคีย์ลัดระบบระหว่างทำแบบทดสอบ'
            : 'ตรวจพบคีย์ลัดจับภาพหน้าจอ (PrintScreen / Snipping Tool / Screenshot shortcut)'
        );
      }

      // ป้องกัน DevTools (F12, Ctrl+Shift+I, Ctrl+Shift+C, Ctrl+Shift+J, Ctrl+U)
      if (
        (e.key === 'F12') ||
        (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'i' || e.key === 'C' || e.key === 'c' || e.key === 'J' || e.key === 'j')) ||
        (e.ctrlKey && (e.key === 'u' || e.key === 'U'))
      ) {
        e.preventDefault();
        logCheat('devtools', 'เปิดเครื่องมือตรวจสอบโค้ด (DevTools)', 'กดคีย์ลัดเปิด Developer Tools เพื่อตรวจสอบโค้ดหรือคำตอบ');
      }
    };

    // เบราว์เซอร์ Chromium / Windows บางเวอร์ชัน PrintScreen ยิงเฉพาะ keyup หรือ keydown
    const handleKeyDown = (e: KeyboardEvent) => {
      checkScreenshotOrDevTools(e);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (stepRef.current !== 'quiz') return;
      if (e.key === 'PrintScreen' || e.keyCode === 44 || e.code === 'PrintScreen') {
        logCheat('screenshot', 'บันทึกภาพหน้าจอ (Screenshot)', 'ตรวจพบคีย์ลัดจับภาพหน้าจอ (PrintScreen)');
      }
    };

    // 4. ตรวจจับการคลิกขวา / แตะค้าง (Context Menu) และป้องกันการคัดลอกข้อความ (รองรับทั้งคอมและมือถือ)
    const handleContextMenu = (e: MouseEvent) => {
      if (stepRef.current === 'quiz') {
        e.preventDefault();
        logCheat('contextmenu', 'คลิกขวาหรือแตะค้างบนหน้าข้อสอบ', 'พยายามเปิดเมนูคลิกขวาหรือแตะค้างเพื่อคัดลอกข้อความ');
      }
    };

    const handleCopyOrCut = (e: ClipboardEvent) => {
      if (stepRef.current === 'quiz') {
        e.preventDefault();
        logCheat('contextmenu', 'คัดลอกข้อความบนหน้าข้อสอบ', 'พยายามคัดลอกข้อความจากหน้าข้อสอบ');
      }
    };

    // 4.5 ตรวจจับการปิด/สลับหน้าจอบน iOS Safari (pagehide)
    const handlePageHide = () => {
      if (stepRef.current === 'quiz') {
        logCheat('tab', 'ออกจากหน้าจอข้อสอบ', 'ตรวจพบการสลับแอป ปิดแท็บ หรือพับหน้าจอบนอุปกรณ์');
      }
    };

    // 5. ตรวจจับการออกจากโหมดเต็มจอ (Fullscreen) ระหว่างทำข้อสอบ
    const handleFullscreenChange = () => {
      if (stepRef.current !== 'quiz') {
        setIsFullscreenExited(false);
        return;
      }
      if (!document.fullscreenElement) {
        setIsFullscreenExited(true);
        logCheat('fullscreen', 'ออกจากโหมดเต็มจอ (Fullscreen)', 'กด Esc หรือออกจากโหมดเต็มจอระหว่างทำข้อสอบ');
      } else {
        setIsFullscreenExited(false);
      }
    };

    const handleMouseMove = () => {
      if (stepRef.current === 'quiz') {
        mouseMoveCountRef.current += 1;
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('copy', handleCopyOrCut);
    document.addEventListener('cut', handleCopyOrCut);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('mousemove', handleMouseMove);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('copy', handleCopyOrCut);
      document.removeEventListener('cut', handleCopyOrCut);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, []);

  // --- CHECKPOINT SYSTEM (กันเผลอ Refresh / เน็ตหลุด / ปิดแอป) ---
  const CHECKPOINT_KEY = 'quiz_checkpoint_v1';

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHECKPOINT_KEY);
      if (!raw) return;
      const cp = JSON.parse(raw);
      const twelveHours = 12 * 60 * 60 * 1000;
      if (!cp || Date.now() - (cp.savedAt || 0) > twelveHours) {
        localStorage.removeItem(CHECKPOINT_KEY);
        return;
      }
      if (cp.student && Array.isArray(cp.quizQuestions) && cp.quizQuestions.length > 0) {
        setStudent(cp.student);
        setQuizQuestions(cp.quizQuestions);
        setUserAnswers(cp.userAnswers || {});
        setCurrentIndex(typeof cp.currentIndex === 'number' ? cp.currentIndex : 0);
        setTabSwitchCount(typeof cp.tabSwitchCount === 'number' ? cp.tabSwitchCount : 0);
        setCheatLogs(Array.isArray(cp.cheatLogs) ? cp.cheatLogs : []);
        if (typeof cp.quizStartTime === 'number') {
          quizStartTimeRef.current = cp.quizStartTime;
        }
        if (cp.questionTimes && typeof cp.questionTimes === 'object') {
          questionTimesRef.current = cp.questionTimes;
        }
        questionEnteredAtRef.current = Date.now();
        setStep('quiz');
      }
    } catch {
      localStorage.removeItem(CHECKPOINT_KEY);
    }
  }, []);

  useEffect(() => {
    if (step !== 'quiz') return;
    try {
      localStorage.setItem(
        CHECKPOINT_KEY,
        JSON.stringify({
          student,
          quizQuestions,
          userAnswers,
          currentIndex,
          tabSwitchCount,
          cheatLogs,
          quizStartTime: quizStartTimeRef.current,
          questionTimes: questionTimesRef.current,
          savedAt: Date.now(),
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [step, student, quizQuestions, userAnswers, currentIndex, tabSwitchCount, cheatLogs]);

  // ป้องกันการลากคลุมดำ/แตะค้างเพื่อคัดลอกข้อความบนมือถือ (iOS/Android) ระหว่างทำข้อสอบ
  useEffect(() => {
    const bodyStyle = document.body.style as CSSStyleDeclaration & {
      WebkitUserSelect?: string;
      WebkitTouchCallout?: string;
    };
    if (step === 'quiz') {
      bodyStyle.userSelect = 'none';
      bodyStyle.WebkitUserSelect = 'none';
      bodyStyle.WebkitTouchCallout = 'none';
    } else {
      bodyStyle.userSelect = '';
      bodyStyle.WebkitUserSelect = '';
      bodyStyle.WebkitTouchCallout = '';
    }
    return () => {
      bodyStyle.userSelect = '';
      bodyStyle.WebkitUserSelect = '';
      bodyStyle.WebkitTouchCallout = '';
    };
  }, [step]);

  // ครู Login Modal
  const [showTeacherLogin, setShowTeacherLogin] = useState(false);
  const [teacherPin, setTeacherPin] = useState('');
  const [pinError, setPinError] = useState(false);
  const [notFoundPath, setNotFoundPath] = useState<string | null>(null);

  // ตรวจจับ URL /teacher หรือ #teacher อัตโนมัติ
  useEffect(() => {
    const checkPath = () => {
      const path = window.location.pathname;
      const hash = window.location.hash;
      const isValidPath = path === '/' || path === '/teacher' || path === '/teacher/';
      if (!isValidPath) {
        setNotFoundPath(path);
        return;
      }
      setNotFoundPath(null);
      if (path === '/teacher' || path === '/teacher/' || hash === '#teacher') {
        setShowTeacherLogin(true);
      }
    };
    checkPath();
    window.addEventListener('popstate', checkPath);
    window.addEventListener('hashchange', checkPath);
    return () => {
      window.removeEventListener('popstate', checkPath);
      window.removeEventListener('hashchange', checkPath);
    };
  }, []);

  const validTeacherPin = import.meta.env.VITE_TEACHER_PIN || '1234';

  // ดึงรายชื่อนักเรียนแบบเข้ารหัสผ่าน /api/students (ไม่เปิดเผยลิงก์ API จริงและไม่แสดงข้อมูลดิบใน Network tab)
  useEffect(() => {
    fetch('/api/students')
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!payload?.d || typeof payload.d !== 'string') return;
        const binary = atob(payload.d);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const keyBytes = new TextEncoder().encode('oq_tnk_2569_sec');
        const decoded = new Uint8Array(bytes.length);
        for (let i = 0; i < bytes.length; i++) {
          decoded[i] = bytes[i] ^ keyBytes[i % keyBytes.length];
        }
        const parsed = JSON.parse(new TextDecoder().decode(decoded));
        if (Array.isArray(parsed) && parsed.length > 0) {
          setStudentDirectory(parsed);
        }
      })
      .catch(() => {});
  }, []);

  const handleTeacherLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (teacherPin.trim() === validTeacherPin.trim()) {
      setShowTeacherLogin(false);
      setTeacherPin('');
      setPinError(false);
      setStep('teacher');
    } else {
      setPinError(true);
    }
  };

  const handleStartQuiz = async (e?: React.FormEvent, skipDirectoryCheck = false) => {
    if (e) e.preventDefault();
    const finalGrade = student.gradeLevel === 'other' ? customGrade.trim() : student.gradeLevel.trim();
    const finalRoom = student.room === 'other' ? customRoom.trim() : student.room.trim();

    if (!titlePrefix || !student.fullName.trim() || !student.studentId.trim() || !finalGrade || !finalRoom) {
      setRegisterErrorModal({
        title: 'กรุณากรอกข้อมูลให้ครบถ้วน',
        message: 'โปรดเลือกคำนำหน้า กรอกชื่อ-นามสกุล รหัสนักศึกษา ระดับชั้น และกลุ่มเรียนให้ครบทุกช่อง',
      });
      return;
    }

    const rawName = student.fullName.trim();
    const hasPrefix = /^(นาย|นางสาว|นาง)\s*/.test(rawName);
    const combinedFullName = titlePrefix && !hasPrefix ? `${titlePrefix} ${rawName}` : rawName;

    if (!skipDirectoryCheck) {
      // ตรวจสอบระดับชั้นและกลุ่มเรียนให้ตรงกับฐานข้อมูลรายชื่อนักเรียนทันที (0ms) ก่อนยิง Network
      const matchedStudent = studentDirectory.find((s) => {
        const dirName = `${s.first_name}${s.last_name}`.replace(/\s+/g, '');
        const inputName = combinedFullName.replace(/\s+/g, '');
        return dirName === inputName;
      });
      if (matchedStudent) {
        const expectedGrade = (matchedStudent.level || '').replace(/^(ปวช\.|ปวส\.)(\d)/, '$1 $2').trim();
        const expectedRoom = matchedStudent.group ? `กลุ่ม ${matchedStudent.group}` : '';
        const gradeMismatch = expectedGrade && finalGrade !== expectedGrade;
        const roomMismatch = expectedRoom && finalRoom !== expectedRoom;
        if (gradeMismatch || roomMismatch) {
          setRegisterErrorModal({
            title: 'ข้อมูลระดับชั้นหรือกลุ่มเรียนไม่ตรงกับระบบ',
            message: 'หากมีการย้ายกลุ่มหรือระดับชั้นจริง สามารถกดยืนยันเพื่อใช้ข้อมูลนี้ได้',
            allowProceed: true,
            studentName: combinedFullName,
            expectedGrade,
            expectedRoom,
          });
          return;
        }
      }
    }

    const [shouldShuffleQuestions, shouldShuffleChoices] = await Promise.all([
      getShuffleQuestionsSetting(),
      getShuffleChoicesSetting(),
    ]);

    const shuffleArray = <T,>(arr: T[]): T[] => {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    let prepared = [...QUESTIONS_DATA];
    if (shouldShuffleQuestions) {
      prepared = shuffleArray(prepared);
    }
    if (shouldShuffleChoices) {
      prepared = prepared.map(q => ({
        ...q,
        options: shuffleArray(q.options),
      }));
    }
    setQuizQuestions(prepared);

    // เข้าสู่โหมดเต็มจอหลังจากผ่านการตรวจสอบข้อมูลแล้วเท่านั้น (ข้ามเมื่ออยู่ในโหมดทดสอบ ?test=1)
    try {
      if (!isTestMode && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
    } catch {}

    setStudent(prev => ({ ...prev, fullName: combinedFullName, gradeLevel: finalGrade, room: finalRoom }));
    setTabSwitchCount(0);
    setCheatLogs([]);
    rightClickCountRef.current = 0;
    fullscreenExitCountRef.current = 0;
    mouseMoveCountRef.current = 0;
    lastClickPosRef.current = null;
    teleportCountRef.current = 0;
    quizStartTimeRef.current = Date.now();
    questionTimesRef.current = {};
    questionEnteredAtRef.current = Date.now();
    setStep('quiz');
    setCurrentIndex(0);
  };

  const checkMouseBehavior = (e: React.MouseEvent) => {
    // ข้ามถ้าเป็นการกดคีย์บอร์ด (detail === 0) หรืออุปกรณ์ทัชสกรีน
    if (e.detail === 0 || navigator.maxTouchPoints > 0) return;
    const prev = lastClickPosRef.current;
    if (prev) {
      const dist = Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
      if (dist > 80 && mouseMoveCountRef.current < 2) {
        teleportCountRef.current += 1;
        if (teleportCountRef.current >= 2) {
          logCheat(
            'system',
            'ตรวจพบการควบคุมเมาส์ผิดปกติ (AI/Bot)',
            'เคอร์เซอร์เมาส์เคลื่อนที่แบบวาร์ปข้ามจุดโดยไม่มีการลากเมาส์ตามปกติ'
          );
        }
      }
    }
    lastClickPosRef.current = { x: e.clientX, y: e.clientY };
    mouseMoveCountRef.current = 0;
  };

  const handleSelectOption = (optionKey: 'ก' | 'ข' | 'ค' | 'ง', e?: React.MouseEvent) => {
    if (e) checkMouseBehavior(e);
    const currentQ = quizQuestions[currentIndex];
    setUserAnswers((prev) => {
      const updated = { ...prev };
      if (updated[currentQ.id] === optionKey) {
        delete updated[currentQ.id];
      } else {
        updated[currentQ.id] = optionKey;
      }
      return updated;
    });
  };

  const handleNext = (e?: React.MouseEvent) => {
    if (e) checkMouseBehavior(e);
    if (currentIndex < QUESTIONS_DATA.length - 1) {
      recordCurrentQuestionTime();
      setCurrentIndex((prev) => prev + 1);
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      recordCurrentQuestionTime();
      setCurrentIndex((prev) => prev - 1);
    }
  };

  const answeredCount = Object.keys(userAnswers).length;
  const unansweredCount = QUESTIONS_DATA.length - answeredCount;

  const handleConfirmSubmit = async () => {
    recordCurrentQuestionTime();
    setShowConfirmModal(false);
    setIsSubmitting(true);
    setIsFullscreenExited(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch {}

    let correctTotal = 0;
    const unitScores = {
      unit1: 0,
      unit2: 0,
      unit3: 0,
      unit4: 0,
      unit5: 0,
    };

    const details: string[] = [];

    QUESTIONS_DATA.forEach((q) => {
      const selected = userAnswers[q.id];
      const isCorrect = selected === q.correctAnswer;
      if (isCorrect) {
        correctTotal++;
        if (q.unit === 1) unitScores.unit1++;
        if (q.unit === 2) unitScores.unit2++;
        if (q.unit === 3) unitScores.unit3++;
        if (q.unit === 4) unitScores.unit4++;
        if (q.unit === 5) unitScores.unit5++;
      }
      const qTime = questionTimesRef.current[q.id] || 0;
      details.push(`ข้อ ${q.id}: ${selected || '-'} (${isCorrect ? 'ถูก' : 'ผิด'}) [${qTime}s]`);
    });

    const wrongTotal = QUESTIONS_DATA.length - correctTotal;
    const percentage = Math.round((correctTotal / QUESTIONS_DATA.length) * 100);
    const durationSeconds = Math.max(1, Math.round((Date.now() - quizStartTimeRef.current) / 1000));

    const submission: QuizSubmission = {
      timestamp: new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' }),
      fullName: student.fullName,
      studentId: student.studentId,
      gradeLevel: student.gradeLevel,
      room: student.room,
      totalScore: correctTotal,
      percentage: percentage,
      correctCount: correctTotal,
      wrongCount: wrongTotal,
      unitScores,
      answersDetail: details.join(', '),
      tabSwitchCount: tabSwitchCount,
      cheatLog: cheatLogs.length > 0 ? cheatLogs.join(' | ') : 'ปกติ (ไม่มีพฤติกรรมน่าสงสัย)',
      durationSeconds
    };

    setSubmissionResult(submission);
    try {
      localStorage.removeItem('quiz_checkpoint_v1');
    } catch {}
    setStep('result');
    setIsSubmitting(false);

    await saveSubmissionToDB(submission);
  };

  const currentQ = quizQuestions[currentIndex];

  if (notFoundPath) {
    return (
      <div className="notion-doc">
        <div className="notion-topbar">
          <div className="notion-breadcrumbs">
            <span>แบบทดสอบออนไลน์</span>
            <span className="sep">/</span>
            <span className="current">404</span>
          </div>
        </div>

        <div
          style={{
            minHeight: '62vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            maxWidth: '460px',
            margin: '0 auto',
          }}
        >
          <style>{`
            @keyframes plugLeftBob {
              0%, 100% { transform: translate(0px, 0px) rotate(0deg); }
              50% { transform: translate(2px, -2px) rotate(2deg); }
            }
            @keyframes plugRightBob {
              0%, 100% { transform: translate(0px, 0px) rotate(0deg); }
              50% { transform: translate(-2px, 2px) rotate(-2deg); }
            }
            @keyframes sparkTwinkle {
              0%, 100% { opacity: 0.15; transform: scale(0.8); }
              50% { opacity: 0.85; transform: scale(1.1); }
            }
          `}</style>
          <svg
            width="160"
            height="64"
            viewBox="0 0 160 64"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            style={{ margin: '0 auto 20px', display: 'block' }}
            aria-hidden="true"
          >
            {/* Left cord + classic plug */}
            <g style={{ animation: 'plugLeftBob 2.6s ease-in-out infinite', transformOrigin: '42px 32px' }}>
              <path d="M4 34C12 34 14 28 22 28C26 28 28 32 32 32" stroke="#9b9a97" strokeWidth="2.5" strokeLinecap="round" />
              {/* Strain relief */}
              <rect x="31" y="28" width="6" height="8" rx="1.5" fill="#e9e9e7" stroke="#37352f" strokeWidth="1.75" />
              {/* Plug body (flat right face, rounded left back) */}
              <path d="M37 21H54C56.2 21 58 22.8 58 25V39C58 41.2 56.2 43 54 43H37C35.9 43 35 42.1 35 41V23C35 21.9 35.9 21 37 21Z" fill="#f7f6f3" stroke="#37352f" strokeWidth="2" />
              {/* Two metal prongs */}
              <rect x="58" y="25" width="11" height="3.5" rx="1.5" fill="#37352f" />
              <rect x="58" y="35.5" width="11" height="3.5" rx="1.5" fill="#37352f" />
            </g>

            {/* Tiny center spark */}
            <g style={{ animation: 'sparkTwinkle 1.8s ease-in-out infinite', transformOrigin: '80px 32px' }}>
              <path d="M80 20V24M80 40V44M75 32H85" stroke="#d3d3d0" strokeWidth="1.75" strokeLinecap="round" />
            </g>

            {/* Right socket + cord */}
            <g style={{ animation: 'plugRightBob 2.6s ease-in-out infinite', transformOrigin: '116px 32px' }}>
              {/* Socket body */}
              <rect x="92" y="19" width="28" height="26" rx="5" fill="#f7f6f3" stroke="#37352f" strokeWidth="2" />
              {/* Two socket holes */}
              <circle cx="101" cy="27" r="2" fill="#37352f" />
              <circle cx="101" cy="37" r="2" fill="#37352f" />
              {/* Strain relief + cord */}
              <rect x="120" y="28" width="6" height="8" rx="1.5" fill="#e9e9e7" stroke="#37352f" strokeWidth="1.75" />
              <path d="M126 32C132 32 134 36 140 36C147 36 149 28 156 28" stroke="#9b9a97" strokeWidth="2.5" strokeLinecap="round" />
            </g>
          </svg>
          <div
            style={{
              display: 'inline-block',
              fontSize: '12px',
              fontWeight: 600,
              letterSpacing: '0.04em',
              color: '#787774',
              background: '#f7f6f3',
              border: '1px solid #e9e9e7',
              padding: '2px 8px',
              borderRadius: '4px',
              marginBottom: '16px',
            }}
          >
            404 · PAGE NOT FOUND
          </div>

          <h1 className="notion-h1" style={{ fontSize: '26px', marginBottom: '10px' }}>
            ไม่พบหน้าที่คุณต้องการ
          </h1>
          <p style={{ fontSize: '14.5px', color: '#787774', lineHeight: 1.6, marginBottom: '24px' }}>
            ไม่มีเส้นทาง{' '}
            <code style={{ background: '#f7f6f3', padding: '2px 6px', borderRadius: '4px', color: '#37352f', fontSize: '13px' }}>
              {notFoundPath}
            </code>{' '}
            อยู่ในระบบ กรุณาตรวจสอบลิงก์หรือกลับไปยังหน้าหลักเพื่อเริ่มทำแบบทดสอบ
          </p>

          <button
            type="button"
            className="notion-btn-primary"
            onClick={() => {
              window.history.pushState({}, '', '/');
              setNotFoundPath(null);
            }}
          >
            กลับหน้าหลัก
          </button>
        </div>
      </div>
    );
  }

  if (showTeacherLogin) {
    return (
      <div className="notion-doc">
        <div className="notion-topbar">
          <div className="notion-breadcrumbs">
            <span>แบบทดสอบออนไลน์</span>
            <span className="sep">/</span>
            <span className="current">เข้าสู่ระบบครูผู้สอน</span>
          </div>
        </div>

        <div
          style={{
            minHeight: '62vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '380px',
              background: '#ffffff',
              border: '1px solid #e9e9e7',
              borderRadius: '8px',
              padding: '28px 24px',
              boxShadow: '0 4px 16px rgba(15, 15, 15, 0.04)',
            }}
          >
            <div style={{ textAlign: 'center', marginBottom: '20px' }}>
              <div style={{ display: 'inline-flex', padding: '10px', background: '#f7f6f3', borderRadius: '50%', marginBottom: '10px', border: '1px solid #e9e9e7' }}>
                <Lock size={20} style={{ color: '#37352f' }} />
              </div>
              <h1 style={{ fontSize: '18px', fontWeight: 600, color: '#37352f', marginBottom: '4px' }}>
                เข้าสู่ระบบสำหรับคุณครู
              </h1>
              <p style={{ fontSize: '13px', color: '#787774' }}>
                กรุณากรอกรหัส PIN เพื่อเข้าสู่หน้ารายงานคะแนนสอบ
              </p>
            </div>

            <form onSubmit={handleTeacherLogin}>
              <div style={{ marginBottom: '18px' }}>
                <input
                  type="password"
                  className="notion-text-input"
                  style={{ border: '1px solid #d3d3d0', padding: '10px 12px', borderRadius: '4px', textAlign: 'center', fontSize: '16px', letterSpacing: '3px', width: '100%' }}
                  placeholder="กรอกรหัส PIN"
                  value={teacherPin}
                  onChange={(e) => {
                    setTeacherPin(e.target.value);
                    setPinError(false);
                  }}
                  autoFocus
                  required
                />
                {pinError && (
                  <div style={{ color: '#dc2626', fontSize: '12px', marginTop: '6px', textAlign: 'center' }}>
                    รหัส PIN ไม่ถูกต้อง
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                <button
                  type="button"
                  className="notion-btn-ghost"
                  onClick={() => {
                    window.history.pushState({}, '', '/');
                    setShowTeacherLogin(false);
                    setTeacherPin('');
                    setPinError(false);
                  }}
                >
                  กลับหน้าหลัก
                </button>
                <button
                  type="submit"
                  className="notion-btn-primary"
                >
                  เข้าสู่ระบบ
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="notion-doc" style={step === 'teacher' ? { maxWidth: '1160px' } : undefined}>
      {/* Notion Breadcrumb & Page Tools */}
      <div className="notion-topbar">
        <div className="notion-breadcrumbs">
          <span>แบบทดสอบออนไลน์</span>
          <span className="sep">/</span>
          <span className="current">
            {step === 'teacher' ? 'หน้าสำหรับคุณครู' : 'การพัฒนาระบบสารสนเทศและการออกแบบเชิงวัตถุ'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {step === 'quiz' && (
            <>
              <button
                type="button"
                className="notion-btn-ghost"
                onClick={() => setShowGridModal(true)}
              >
              <Grid size={13} />
              <span>ข้อสอบ ({answeredCount}/50)</span>
            </button>
            <button
              type="button"
              className="notion-btn-ghost"
              style={{ color: '#dc2626' }}
              onClick={() => setCancelConfirmStep(1)}
            >
              <span>ยกเลิก</span>
            </button>
            </>
          )}
        </div>
      </div>

      {/* --- PAGE: TEACHER DASHBOARD --- */}
      {step === 'teacher' && (
        <TeacherDashboard onBack={() => {
          window.history.pushState(null, '', '/');
          setStep('register');
        }} />
      )}

      {/* --- PAGE 1: NOTION FORM PAGE --- */}
      {step === 'register' && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
            <div style={{ display: 'inline-flex', padding: '10px', background: '#f5f5f4', borderRadius: '6px', color: '#37352f', flexShrink: 0 }}>
              <FileEdit size={24} />
            </div>
            <h1 className="notion-h1" style={{ marginBottom: 0 }}>แบบทดสอบออนไลน์</h1>
          </div>

          <div className="notion-callout">
            <span className="notion-callout-icon" style={{ display: 'inline-flex', alignItems: 'center' }}>
              <Info size={16} style={{ color: '#787774' }} />
            </span>
            <div>
              <strong>คำชี้แจง:</strong> แบบทดสอบ 50 ข้อ (5 หน่วย หน่วยละ 10 ข้อ) เลือกคำตอบที่ถูกต้องที่สุด
            </div>
          </div>

          <form noValidate onSubmit={handleStartQuiz}>
            <div className="notion-properties">
              <div className="notion-property-row">
                <div className="notion-property-label">
                  <User size={14} />
                  <span>ชื่อ - นามสกุล</span>
                </div>
                <div className="notion-property-value" style={{ position: 'relative' }}>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <select
                      id="titlePrefix"
                      name="titlePrefix"
                      className="notion-text-input"
                      style={{ width: 'auto', minWidth: '105px', flexShrink: 0, color: titlePrefix ? undefined : '#9b9a97' }}
                      value={titlePrefix}
                      onChange={(e) => setTitlePrefix(e.target.value)}
                      required
                    >
                      <option value="" disabled style={{ color: '#9b9a97' }}>คำนำหน้า</option>
                      <option value="นาย" style={{ color: '#37352f' }}>นาย</option>
                      <option value="นางสาว" style={{ color: '#37352f' }}>นางสาว</option>
                      <option value="นาง" style={{ color: '#37352f' }}>นาง</option>
                    </select>
                    <input
                      id="fullName"
                      name="fullName"
                      type="text"
                      className="notion-text-input"
                      placeholder="กรอกชื่อ - นามสกุล"
                      value={student.fullName}
                      onFocus={() => setShowSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                      onChange={(e) => {
                        const val = e.target.value;
                        const prefixMatch = val.match(/^(นางสาว|นาย|นาง)(\s+|(?=[ก-ฮ]))/);
                        if (prefixMatch) {
                          setTitlePrefix(prefixMatch[1]);
                          setStudent({ ...student, fullName: val.slice(prefixMatch[0].length) });
                        } else {
                          setStudent({ ...student, fullName: val });
                        }
                        setShowSuggestions(true);
                      }}
                      required
                    />
                  </div>
                  {showSuggestions && student.fullName.trim().length >= 1 && (() => {
                    const q = student.fullName.trim().toLowerCase();
                    const matches = studentDirectory
                      .filter((s) => `${s.first_name} ${s.last_name}`.toLowerCase().includes(q))
                      .slice(0, 6);
                    if (matches.length === 0) return null;
                    return (
                      <div
                        style={{
                          position: 'absolute',
                          top: '100%',
                          left: 0,
                          right: 0,
                          marginTop: '4px',
                          background: '#ffffff',
                          border: '1px solid #d3d3d0',
                          borderRadius: '4px',
                          boxShadow: '0 8px 20px rgba(15, 15, 15, 0.1)',
                          zIndex: 50,
                          maxHeight: '220px',
                          overflowY: 'auto',
                        }}
                      >
                        {matches.map((s) => {
                          const fullText = `${s.first_name} ${s.last_name}`;
                          const normalizedLevel = (s.level || '').replace(/^(ปวช\.|ปวส\.)(\d)/, '$1 $2');
                          const groupLabel = s.group ? `กลุ่ม ${s.group}` : '';
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                const prefixMatch = s.first_name.match(/^(นางสาว|นาย|นาง)\s*/);
                                const detectedPrefix = prefixMatch ? prefixMatch[1] : '';
                                const cleanFirst = prefixMatch ? s.first_name.slice(prefixMatch[0].length).trim() : s.first_name.trim();
                                if (detectedPrefix) setTitlePrefix(detectedPrefix);

                                const standardGrades = ['ปวช. 1', 'ปวช. 2', 'ปวช. 3', 'ปวส. 1', 'ปวส. 2'];
                                const nextGrade = standardGrades.includes(normalizedLevel) ? normalizedLevel : (normalizedLevel ? 'other' : student.gradeLevel);
                                if (nextGrade === 'other') setCustomGrade(normalizedLevel);

                                const standardRooms = ['กลุ่ม 1', 'กลุ่ม 2', 'กลุ่ม 3', 'กลุ่ม 4', 'กลุ่ม 5', 'กลุ่ม 6'];
                                const nextRoom = standardRooms.includes(groupLabel) ? groupLabel : (groupLabel ? 'other' : student.room);
                                if (nextRoom === 'other') setCustomRoom(s.group || '');

                                const isPvs1 = (s.level || '').replace(/\s+/g, '') === 'ปวส.1';
                                const pvs1GroupOffsets: Record<string, number> = { '1': 0, '2': 15, '3': 30 };
                                const groupKey = String(s.group || '').trim();
                                const hasPvs1Offset = isPvs1 && groupKey in pvs1GroupOffsets && typeof s.student_number === 'number';
                                const computedStudentId = hasPvs1Offset
                                  ? `693190100${String(pvs1GroupOffsets[groupKey] + s.student_number!).padStart(2, '0')}`
                                  : undefined;

                                if (computedStudentId) setStudentIdError(null);

                                setStudent((prev) => ({
                                  ...prev,
                                  fullName: `${cleanFirst} ${s.last_name}`.trim(),
                                  gradeLevel: nextGrade,
                                  room: nextRoom,
                                  ...(computedStudentId ? { studentId: computedStudentId } : {}),
                                }));
                                setShowSuggestions(false);
                              }}
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                padding: '8px 12px',
                                background: 'transparent',
                                border: 'none',
                                borderBottom: '1px solid #f3f3f2',
                                cursor: 'pointer',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                fontSize: '13px',
                                color: '#37352f',
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.background = '#f7f6f3')}
                              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                            >
                              <span style={{ fontWeight: 500 }}>{fullText}</span>
                              <span style={{ fontSize: '11px', color: '#787774' }}>
                                {normalizedLevel} {groupLabel}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="notion-property-row">
                <div className="notion-property-label">
                  <Hash size={14} />
                  <span>รหัสนักศึกษา</span>
                </div>
                <div className="notion-property-value">
                  <input
                    id="studentId"
                    name="studentId"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    className="notion-text-input"
                    style={{ borderColor: studentIdError ? '#ef4444' : undefined }}
                    placeholder="กรอกรหัสนักศึกษา / รหัสประจำตัว"
                    value={student.studentId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (/\D/.test(val)) {
                        setStudentIdError('กรอกได้เฉพาะตัวเลข 0-9 เท่านั้น');
                        if (studentIdErrorTimeoutRef.current) {
                          clearTimeout(studentIdErrorTimeoutRef.current);
                        }
                        studentIdErrorTimeoutRef.current = setTimeout(() => {
                          setStudentIdError(null);
                        }, 2500);
                      } else {
                        setStudentIdError(null);
                      }
                      const onlyDigits = val.replace(/\D/g, '');
                      setStudent({ ...student, studentId: onlyDigits });
                    }}
                    required
                  />
                  {studentIdError && (
                    <div style={{ color: '#dc2626', fontSize: '12px', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <AlertTriangle size={12} />
                      <span>{studentIdError}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="notion-property-row">
                <div className="notion-property-label">
                  <GraduationCap size={14} />
                  <span>ระดับชั้น</span>
                </div>
                <div className="notion-property-value">
                  <select
                    id="gradeLevel"
                    name="gradeLevel"
                    className="notion-text-input"
                    value={student.gradeLevel}
                    onChange={(e) => setStudent({ ...student, gradeLevel: e.target.value })}
                    required
                  >
                    <option value="ปวช. 1">ปวช. 1</option>
                    <option value="ปวช. 2">ปวช. 2</option>
                    <option value="ปวช. 3">ปวช. 3</option>
                    <option value="ปวส. 1">ปวส. 1</option>
                    <option value="ปวส. 2">ปวส. 2</option>
                    <option value="other">อื่นๆ (ระบุเอง)</option>
                  </select>
                  {student.gradeLevel === 'other' && (
                    <input
                      id="fullName"
                      name="fullName"
                      type="text"
                      className="notion-text-input"
                      style={{ marginTop: '8px' }}
                      placeholder="ระบุระดับชั้น"
                      value={customGrade}
                      onChange={(e) => setCustomGrade(e.target.value)}
                      required
                      autoFocus
                    />
                  )}
                </div>
              </div>

              <div className="notion-property-row">
                <div className="notion-property-label">
                  <Users size={14} />
                  <span>กลุ่มเรียน</span>
                </div>
                <div className="notion-property-value">
                  <select
                    id="room"
                    name="room"
                    className="notion-text-input"
                    value={student.room}
                    onChange={(e) => setStudent({ ...student, room: e.target.value })}
                    required
                  >
                    <option value="กลุ่ม 1">กลุ่ม 1</option>
                    <option value="กลุ่ม 2">กลุ่ม 2</option>
                    <option value="กลุ่ม 3">กลุ่ม 3</option>
                    <option value="กลุ่ม 4">กลุ่ม 4</option>
                    <option value="กลุ่ม 5">กลุ่ม 5</option>
                    <option value="กลุ่ม 6">กลุ่ม 6</option>
                    <option value="other">อื่นๆ (ระบุเอง)</option>
                  </select>
                  {student.room === 'other' && (
                    <input
                      id="fullName"
                      name="fullName"
                      type="text"
                      className="notion-text-input"
                      style={{ marginTop: '8px' }}
                      placeholder="ระบุกลุ่มเรียน"
                      value={customRoom}
                      onChange={(e) => setCustomRoom(e.target.value)}
                      required
                      autoFocus
                    />
                  )}
                </div>
              </div>
            </div>

            <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="notion-btn-primary">
                <span>เริ่มทำแบบทดสอบ</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </form>
        </div>
      )}

      {/* --- PAGE 2: NOTION QUIZ PAGE --- */}
      {step === 'quiz' && (
        <div style={{ userSelect: 'none' }}> {/* ป้องกันการลากคลุมดำเพื่อก็อปปี้โจทย์ */}
          {/* Header student status */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#787774', marginBottom: '8px' }}>
            <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span>{student.fullName}</span>
              <span style={{ margin: '0 6px', color: '#e9e9e7' }}>|</span>
              <span>{student.gradeLevel} {student.room}</span>
            </div>
            <div style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
              ข้อ {currentIndex + 1} จาก {quizQuestions.length}
            </div>
          </div>

          {/* Thin Progress bar */}
          <div className="notion-progress-line">
            <div
              className="notion-progress-bar"
              style={{ width: `${(answeredCount / quizQuestions.length) * 100}%` }}
            />
          </div>

          {/* Question Title */}
          <h2 style={{ fontSize: '18px', fontWeight: 600, color: '#37352f', margin: '8px 0 16px', lineHeight: 1.5 }}>
            {currentIndex + 1}. {currentQ.question}
          </h2>

          {/* Clean Option List */}
          <div className="notion-choice-list">
            {currentQ.options.map((opt, optIdx) => {
              const isSelected = userAnswers[currentQ.id] === opt.key;
              const displayKey = (['ก', 'ข', 'ค', 'ง'] as const)[optIdx] || opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  className={`notion-choice-item ${isSelected ? 'selected' : ''}`}
                  onClick={(e) => handleSelectOption(opt.key, e)}
                >
                  <div className="notion-choice-key">{displayKey}</div>
                  <div style={{ flex: 1, fontSize: '14px', color: '#37352f' }}>
                    {opt.text}
                    {opt.diagram && (
                      <div style={{ marginTop: '8px' }}>
                        <ShapeIcon type={opt.diagram} />
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Footer Controls */}
          <div className="notion-nav-actions" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '16px', borderTop: '1px solid #e9e9e7' }}>
            <button
              type="button"
              className="notion-btn-ghost"
              onClick={handlePrev}
              disabled={currentIndex === 0}
            >
              <ChevronLeft size={14} />
              <span>ข้อก่อนหน้า</span>
            </button>

            <div style={{ display: 'flex', gap: '8px' }}>
              {currentIndex < QUESTIONS_DATA.length - 1 ? (
                <button
                  type="button"
                  className="notion-btn-primary"
                  onClick={(e) => handleNext(e)}
                >
                  <span>ข้อถัดไป</span>
                  <ChevronRight size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  className="notion-btn-primary"
                  style={{ backgroundColor: '#0f7b6c', borderColor: '#0b5b50' }}
                  onClick={() => setShowConfirmModal(true)}
                >
                  <Send size={13} />
                  <span>ส่งคำตอบทั้งหมด</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* --- PAGE 3: NOTION RESULT PAGE --- */}
      {step === 'result' && submissionResult && (
        <div>
          <div style={{ display: 'inline-flex', padding: '10px', background: '#f0f7ff', borderRadius: '6px', color: '#2383e2', marginBottom: '14px', border: '1px solid #d0e7fd' }}>
            <BarChart3 size={24} />
          </div>
          <h1 className="notion-h1" style={{ marginBottom: '20px' }}>สรุปผลการสอบ</h1>

          {/* Student Info & Score Properties (Notion Database Card Style) */}
          <div className="notion-properties" style={{ margin: '0 0 28px', border: '1px solid #e9e9e7', borderRadius: '6px', padding: '14px 18px', background: '#fafafa' }}>
            <div className="notion-property-row" style={{ minHeight: '36px' }}>
              <div className="notion-property-label">
                <User size={14} />
                <span>ชื่อ - นามสกุล</span>
              </div>
              <div className="notion-property-value" style={{ fontWeight: 600, color: '#37352f' }}>
                {submissionResult.fullName}
              </div>
            </div>

            <div className="notion-property-row" style={{ minHeight: '36px' }}>
              <div className="notion-property-label">
                <Hash size={14} />
                <span>รหัสนักศึกษา</span>
              </div>
              <div className="notion-property-value" style={{ color: '#37352f', fontFamily: 'monospace', fontWeight: 500 }}>
                {submissionResult.studentId}
              </div>
            </div>

            <div className="notion-property-row" style={{ minHeight: '36px' }}>
              <div className="notion-property-label">
                <GraduationCap size={14} />
                <span>ระดับชั้น / กลุ่ม</span>
              </div>
              <div className="notion-property-value" style={{ color: '#37352f' }}>
                {submissionResult.gradeLevel} (กลุ่ม {submissionResult.room})
              </div>
            </div>

            <div style={{ height: '1px', background: '#e9e9e7', margin: '8px 0' }} />

            <div className="notion-property-row" style={{ minHeight: '36px' }}>
              <div className="notion-property-label" style={{ fontWeight: 500 }}>
                <Award size={14} style={{ color: '#2383e2' }} />
                <span>คะแนนรวม</span>
              </div>
              <div className="notion-property-value" style={{ fontWeight: 700, fontSize: '18px', color: '#37352f' }}>
                {submissionResult.totalScore} <span style={{ fontSize: '13px', fontWeight: 400, color: '#9b9a97' }}>/ 50 คะแนน</span>
              </div>
            </div>

            <div className="notion-property-row" style={{ minHeight: '36px' }}>
              <div className="notion-property-label" style={{ fontWeight: 500 }}>
                <BarChart3 size={14} style={{ color: '#2383e2' }} />
                <span>คิดเป็นร้อยละ</span>
              </div>
              <div className="notion-property-value" style={{ fontWeight: 700, fontSize: '18px', color: '#2383e2' }}>
                {submissionResult.percentage}%
              </div>
            </div>
          </div>

          {/* Database Table of Unit Scores */}
          <div style={{ marginTop: '28px' }}>
            <div style={{ fontSize: '14px', fontWeight: 600, marginBottom: '8px' }}>
              ผลคะแนนแยกตาม 5 หน่วยการเรียนรู้
            </div>

            <table className="notion-db-table">
              <thead>
                <tr>
                  <th>หน่วยการเรียนรู้</th>
                  <th>ช่วงข้อ</th>
                  <th>คะแนนเต็ม</th>
                  <th>คะแนนที่ได้</th>
                  <th>ร้อยละ</th>
                </tr>
              </thead>
              <tbody>
                {UNITS.map((u) => {
                  const scoreKey = `unit${u.id}` as keyof typeof submissionResult.unitScores;
                  const score = submissionResult.unitScores[scoreKey];
                  const percent = (score / 10) * 100;
                  return (
                    <tr key={u.id}>
                      <td style={{ fontWeight: 500 }}>{u.title}</td>
                      <td style={{ color: '#787774' }}>ข้อ {u.questionRange}</td>
                      <td>10</td>
                      <td style={{ fontWeight: 600, color: score >= 5 ? '#37352f' : '#dc2626' }}>{score}</td>
                      <td>{percent}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={{ color: '#9b9a97', fontSize: '12px', marginTop: '32px', paddingTop: '16px', borderTop: '1px solid #e9e9e7', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <span>บันทึกเวลาส่ง: {submissionResult.timestamp}</span>
            {submissionResult.durationSeconds ? (
              <span>
                ใช้เวลาทำ: {submissionResult.durationSeconds >= 60
                  ? `${Math.floor(submissionResult.durationSeconds / 60)} นาที ${submissionResult.durationSeconds % 60} วินาที`
                  : `${submissionResult.durationSeconds} วินาที`}
              </span>
            ) : null}
          </div>
        </div>
      )}

      {/* CONFIRM MODAL */}
      {showConfirmModal && (
        <div className="notion-overlay">
          <div className="notion-modal">
            <h3 style={{ fontSize: '16px', fontWeight: 600, marginBottom: '8px' }}>
              ยืนยันการส่งข้อสอบ
            </h3>
            <p style={{ color: '#787774', fontSize: '13px', marginBottom: '16px' }}>
              เมื่อส่งแล้ว ระบบจะตรวจคำตอบและบันทึกคะแนนทันที โดยไม่สามารถแก้ไขคำตอบได้
            </p>

            {unansweredCount > 0 ? (
              <>
                <div className="notion-callout" style={{ marginBottom: '16px' }}>
                  <span className="notion-callout-icon" style={{ display: 'inline-flex', alignItems: 'center' }}>
                    <Info size={16} style={{ color: '#2383e2' }} />
                  </span>
                  <div style={{ fontSize: '13px' }}>
                    ตอบแล้ว: <strong>{answeredCount} ข้อ</strong> | ยังไม่ตอบ: <strong style={{ color: '#dc2626' }}>{unansweredCount} ข้อ</strong>
                  </div>
                </div>

                <div style={{ background: '#fef2f2', border: '1px solid #fee2e2', borderRadius: '4px', padding: '10px 12px', marginBottom: '16px', fontSize: '13px', color: '#b91c1c' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, marginBottom: '4px' }}>
                    <AlertTriangle size={14} />
                    <span>คุณยังไม่ได้ตอบอีก {unansweredCount} ข้อ:</span>
                  </div>
                  <div style={{ fontSize: '12px', color: '#dc2626', lineHeight: 1.5 }}>
                    ข้อที่ยังไม่ได้ทำ: {QUESTIONS_DATA.filter((q) => !userAnswers[q.id]).map((q) => q.id).join(', ')}
                  </div>
                  <div style={{ fontSize: '11px', color: '#7f1d1d', marginTop: '4px' }}>
                    * หากยืนยันส่งข้อสอบตอนนี้ ข้อที่ไม่ได้ตอบจะได้รับ 0 คะแนน
                  </div>
                </div>
              </>
            ) : null}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="notion-btn-ghost"
                onClick={() => setShowConfirmModal(false)}
              >
                ยกเลิก
              </button>
              <button
                type="button"
                className="notion-btn-primary"
                disabled={isSubmitting}
                onClick={handleConfirmSubmit}
              >
                {isSubmitting ? 'กำลังส่ง...' : 'ยืนยันส่งข้อสอบ'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GRID MODAL */}
      {cancelConfirmStep > 0 && (
        <div className="notion-overlay">
          <div className="notion-modal" style={{ maxWidth: '400px' }}>
            <div style={{ fontSize: '15px', fontWeight: 600, marginBottom: '8px', color: '#dc2626' }}>
              {cancelConfirmStep === 1
                ? 'ยกเลิกการทำข้อสอบ (ยืนยันครั้งที่ 1/2)'
                : 'ยืนยันครั้งสุดท้าย (ยืนยันครั้งที่ 2/2)'}
            </div>
            <p style={{ fontSize: '13px', color: '#5c5b57', marginBottom: '16px', lineHeight: 1.5 }}>
              {cancelConfirmStep === 1
                ? 'คุณต้องการยกเลิกการทำข้อสอบและกลับไปหน้าแรกใช่หรือไม่?'
                : 'คำตอบทั้งหมดที่ทำไว้และ Checkpoint จะถูกลบถาวร ไม่สามารถกู้คืนได้ ยืนยันที่จะยกเลิกหรือไม่?'}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="notion-btn-secondary"
                style={{
                  backgroundColor: '#ffffff',
                  color: '#37352f',
                  border: '1px solid #d3d3d0',
                  borderRadius: '6px',
                  padding: '8px 16px',
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
                onClick={() => setCancelConfirmStep(0)}
              >
                ทำข้อสอบต่อ
              </button>
              {cancelConfirmStep === 1 ? (
                <button
                  type="button"
                  className="notion-btn-primary"
                  style={{ backgroundColor: '#dc2626', borderColor: '#b91c1c' }}
                  onClick={() => setCancelConfirmStep(2)}
                >
                  ยืนยัน (1/2)
                </button>
              ) : (
                <button
                  type="button"
                  className="notion-btn-primary"
                  style={{ backgroundColor: '#b91c1c', borderColor: '#991b1b' }}
                  onClick={() => {
                    try {
                      localStorage.removeItem('quiz_checkpoint_v1');
                    } catch {}
                    try {
                      if (document.fullscreenElement && document.exitFullscreen) {
                        document.exitFullscreen().catch(() => {});
                      }
                    } catch {}
                    setUserAnswers({});
                    setCurrentIndex(0);
                    setTabSwitchCount(0);
                    setCheatLogs([]);
                    setCancelConfirmStep(0);
                    setStep('register');
                  }}
                >
                  ยืนยันยกเลิก (2/2)
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showGridModal && (
        <div className="notion-overlay">
          <div className="notion-modal" style={{ maxWidth: '520px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ fontSize: '15px', fontWeight: 600 }}>สารบัญข้อสอบทั้งหมด (50 ข้อ)</div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(36px, 1fr))', gap: '6px', maxHeight: '300px', overflowY: 'auto', marginBottom: '16px' }}>
              {quizQuestions.map((q, idx) => {
                const isAnswered = !!userAnswers[q.id];
                const isCurrent = idx === currentIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    style={{
                      height: '36px',
                      borderRadius: '3px',
                      border: isCurrent ? '2px solid #2383e2' : isAnswered ? '1px solid #cbe4fc' : '1px solid #e9e9e7',
                      background: isAnswered ? '#ebf5fe' : '#ffffff',
                      color: isAnswered ? '#2383e2' : '#787774',
                      fontSize: '12px',
                      fontWeight: isCurrent || isAnswered ? 600 : 400,
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      recordCurrentQuestionTime();
                      setCurrentIndex(idx);
                      setShowGridModal(false);
                    }}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="notion-btn-ghost"
                onClick={() => setShowGridModal(false)}
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FULLSCREEN EXITED BLOCKING OVERLAY */}
      {step === 'quiz' && isFullscreenExited && (
        <div className="notion-overlay" style={{ zIndex: 9998, backdropFilter: 'blur(8px)' }}>
          <div className="notion-modal" style={{ maxWidth: '420px', padding: '24px', textAlign: 'center' }}>
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: '8px',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#dc2626',
              marginBottom: '12px'
            }}>
              <AlertTriangle size={20} />
            </div>
            <h3 style={{ fontSize: '16px', fontWeight: 600, color: '#37352f', marginBottom: '8px' }}>
              กรุณาทำข้อสอบในโหมดเต็มจอ (Fullscreen)
            </h3>
            <p style={{ fontSize: '13px', color: '#787774', lineHeight: 1.6, marginBottom: '20px' }}>
              ระบบตรวจพบว่าคุณออกจากโหมดเต็มจอระหว่างทำแบบทดสอบ กรุณากดปุ่มด้านล่างเพื่อกลับเข้าสู่โหมดเต็มจอและทำข้อสอบต่อ
            </p>
            <button
              type="button"
              className="notion-btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: '8px 16px' }}
              onClick={() => {
                try {
                  document.documentElement.requestFullscreen?.().catch(() => {});
                } catch {}
                setIsFullscreenExited(false);
              }}
            >
              กลับเข้าสู่โหมดเต็มจอเพื่อทำข้อสอบต่อ
            </button>
          </div>
        </div>
      )}

      {/* REGISTER VALIDATION ERROR MODAL */}
      {registerErrorModal && (
        <div className="notion-overlay" style={{ zIndex: 9999 }}>
          <div className="notion-modal" style={{ maxWidth: '420px', padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '16px' }}>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '4px',
                background: '#fef2f2',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#dc2626',
                flexShrink: 0,
              }}>
                <AlertTriangle size={18} />
              </div>
              <div style={{ flex: 1 }}>
                <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#37352f', margin: 0, lineHeight: 1.4 }}>
                  {registerErrorModal.title}
                </h3>
                <p style={{ fontSize: '13px', color: '#787774', marginTop: '4px', lineHeight: 1.5 }}>
                  {registerErrorModal.message}
                </p>
              </div>
            </div>

            {registerErrorModal.allowProceed && (
              <div style={{
                background: '#fbfbfa',
                border: '1px solid #e9e9e7',
                borderRadius: '4px',
                padding: '12px 14px',
                fontSize: '12px',
                color: '#37352f',
                marginBottom: '18px',
                lineHeight: 1.6,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <span style={{ color: '#787774' }}>รายชื่อ:</span>
                  <span style={{ fontWeight: 600 }}>{registerErrorModal.studentName}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#787774' }}>ข้อมูลในระบบ:</span>
                  <span style={{ fontWeight: 600, color: '#2383e2' }}>
                    {registerErrorModal.expectedGrade} {registerErrorModal.expectedRoom}
                  </span>
                </div>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              {registerErrorModal.allowProceed ? (
                <>
                  <button
                    type="button"
                    className="notion-btn-ghost"
                    onClick={() => {
                      const standardGrades = ['ปวช. 1', 'ปวช. 2', 'ปวช. 3', 'ปวส. 1', 'ปวส. 2'];
                      const standardRooms = ['กลุ่ม 1', 'กลุ่ม 2', 'กลุ่ม 3', 'กลุ่ม 4', 'กลุ่ม 5', 'กลุ่ม 6'];
                      const g = registerErrorModal.expectedGrade || '';
                      const r = registerErrorModal.expectedRoom || '';
                      const nextGrade = standardGrades.includes(g) ? g : (g ? 'other' : student.gradeLevel);
                      if (nextGrade === 'other') setCustomGrade(g);
                      const nextRoom = standardRooms.includes(r) ? r : (r ? 'other' : student.room);
                      if (nextRoom === 'other') setCustomRoom(r.replace(/^กลุ่ม\s*/, ''));
                      setStudent((prev) => ({
                        ...prev,
                        gradeLevel: nextGrade,
                        room: nextRoom,
                      }));
                      setRegisterErrorModal(null);
                      setToastMessage(`แก้ไขข้อมูลเป็น ${g} ${r} เรียบร้อยแล้ว`);
                      setTimeout(() => setToastMessage(null), 3000);
                    }}
                  >
                    แก้ไขให้ถูกต้อง
                  </button>
                  <button
                    type="button"
                    className="notion-btn-primary"
                    onClick={() => {
                      setRegisterErrorModal(null);
                      handleStartQuiz(undefined, true);
                    }}
                  >
                    ยืนยันใช้ข้อมูลนี้
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="notion-btn-primary"
                  onClick={() => setRegisterErrorModal(null)}
                >
                  ตกลง
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOAST NOTIFICATION */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: '#37352f',
            color: '#ffffff',
            padding: '10px 18px',
            borderRadius: '6px',
            fontSize: '13px',
            fontWeight: 500,
            boxShadow: '0 8px 24px rgba(15, 15, 15, 0.2)',
            zIndex: 10000,
            whiteSpace: 'nowrap',
          }}
        >
          {toastMessage}
        </div>
      )}

      {/* PROCTORING CHEAT WARNING ALERT MODAL (Authentic Minimal Notion Style) */}
      {showCheatWarning && (
        <div className="notion-overlay" style={{ zIndex: 9999 }}>
          <div className="notion-modal" style={{ maxWidth: '440px', padding: '24px', border: '1px solid #d3d3d0', boxShadow: '0 12px 30px rgba(15, 15, 15, 0.12)' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '16px' }}>
              <div style={{ 
                width: '32px', 
                height: '32px', 
                borderRadius: '4px', 
                background: showCheatWarning.isGrace ? '#fbfbfa' : '#fef2f2', 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center', 
                color: showCheatWarning.isGrace ? '#d97706' : '#dc2626',
                flexShrink: 0,
                border: showCheatWarning.isGrace ? '1px solid #e9e9e7' : 'none'
              }}>
                <AlertTriangle size={18} />
              </div>
              <div style={{ flex: 1 }}>
                <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#37352f', lineHeight: 1.4, margin: 0 }}>
                  {showCheatWarning.title}
                </h3>
                <p style={{ fontSize: '13px', color: '#787774', marginTop: '4px', lineHeight: 1.5 }}>
                  {showCheatWarning.description}
                </p>
              </div>
            </div>

            <div style={{ 
              background: '#fbfbfa', 
              border: '1px solid #e9e9e7', 
              borderRadius: '4px', 
              padding: '12px 14px', 
              fontSize: '12px', 
              color: '#37352f', 
              marginBottom: '20px', 
              lineHeight: 1.6 
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <span style={{ color: '#787774' }}>ประเภทพฤติกรรม:</span>
                <span style={{ fontWeight: 600, color: '#37352f' }}>
                  {showCheatWarning.category === 'contextmenu' ? 'เมาส์ / คลิกขวา' :
                   showCheatWarning.category === 'tab' ? 'สลับแท็บ / พับหน้าต่าง' :
                   showCheatWarning.category === 'blur' ? 'หลุดโฟกัส / นอกหน้าต่าง' :
                   showCheatWarning.category === 'screenshot' ? 'จับภาพหน้าจอ (PrintScreen)' :
                   showCheatWarning.category === 'devtools' ? 'ตรวจสอบโค้ด (DevTools)' :
                   showCheatWarning.category === 'fullscreen' ? 'ออกจากโหมดเต็มจอ (Fullscreen)' :
                   showCheatWarning.category === 'system' ? 'ปุ่ม Windows / คีย์ลัดระบบ' : 'อื่นๆ'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <span style={{ color: '#787774' }}>สถานะการส่งรายงาน:</span>
                <span style={{ fontWeight: 500, color: showCheatWarning.isGrace ? '#d97706' : '#dc2626' }}>
                  {showCheatWarning.isGrace ? `เตือนครั้งที่ ${showCheatWarning.graceCount || 1}` : 'บันทึกรายงานไปยังอาจารย์แล้ว'}
                </span>
              </div>
              {!showCheatWarning.isGrace && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#787774' }}>รวมพฤติกรรมน่าสงสัยสะสม:</span>
                  <span style={{ fontWeight: 600, color: '#dc2626' }}>{tabSwitchCount} ครั้ง</span>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="notion-btn-primary"
                style={{ width: '100%', justifyContent: 'center', padding: '8px 16px' }}
                onClick={() => setShowCheatWarning(null)}
              >
                รับทราบและทำข้อสอบต่อ
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default App;
