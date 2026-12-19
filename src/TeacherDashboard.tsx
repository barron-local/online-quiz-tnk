import React, { useState, useEffect, useRef } from 'react';
import * as XLSX from 'xlsx';
import { getAllSubmissions, getShuffleQuestionsSetting, setShuffleQuestionsSetting, getShuffleChoicesSetting, setShuffleChoicesSetting, deleteSubmissionsByIds, deleteAllSubmissions, clearSubmissionCheatStatus, type SubmissionRecord } from './tursoClient';
import { 
  Search, 
  RefreshCw, 
  Download, 
  ArrowLeft, 
  Users, 
  Award,
  TrendingDown,
  FileSpreadsheet,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  Trash2
} from 'lucide-react';

const EXPORT_COLUMNS = [
  { key: 'index', label: 'ลำดับ' },
  { key: 'student_id', label: 'รหัสนักศึกษา' },
  { key: 'full_name', label: 'ชื่อ-นามสกุล' },
  { key: 'grade_level', label: 'ระดับชั้น' },
  { key: 'room', label: 'กลุ่มเรียน' },
  { key: 'total_score', label: 'คะแนน' },
  { key: 'percentage', label: 'ร้อยละ' },
  { key: 'units', label: 'คะแนนรายหน่วย (1-5)' },
  { key: 'duration', label: 'เวลาที่ใช้' },
  { key: 'tab_switch', label: 'ทุจริต' },
] as const;

type ExportColKey = (typeof EXPORT_COLUMNS)[number]['key'];

interface TeacherDashboardProps {
  onBack: () => void;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({ onBack }) => {
  const [exportClassFilter, setExportClassFilter] = useState<string>('ALL');
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportMaxScoreInput, setExportMaxScoreInput] = useState<string>('');
  const [exportRoundingMode, setExportRoundingMode] = useState<'exact' | 'round' | 'floor'>('exact');
  const [exportScoreOnlyNumber, setExportScoreOnlyNumber] = useState<boolean>(false);
  const [copiedSheets, setCopiedSheets] = useState<boolean>(false);
  const [selectedExportCols, setSelectedExportCols] = useState<ExportColKey[]>(
    EXPORT_COLUMNS.map((c) => c.key)
  );
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>(() => {
    try {
      const cached = localStorage.getItem('teacher_submissions_cache');
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [loading, setLoading] = useState(() => {
    try {
      return !localStorage.getItem('teacher_submissions_cache');
    } catch {
      return true;
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGrade, setSelectedGrade] = useState('all');
  const [selectedRoom, setSelectedRoom] = useState('all');
  const [selectedStudent, setSelectedStudent] = useState<SubmissionRecord | null>(null);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [savingShuffle, setSavingShuffle] = useState(false);
  const [shuffleChoices, setShuffleChoices] = useState(false);
  const [savingShuffleChoices, setSavingShuffleChoices] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteModal, setDeleteModal] = useState<{ mode: 'selected' | 'all'; step: 1 | 2 } | null>(null);

  // ป้องกัน race condition และ network overlap
  const isFetchingRef = useRef(false);
  const lastDataJsonRef = useRef('');

  const fetchData = async (silent = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    if (!silent) setLoading(true);
    try {
      const data = await getAllSubmissions();
      // เช็ค shallow compare / serialization ก่อน setState เพื่อไม่ให้ DOM re-render และไม่กระพริบ
      const newJson = JSON.stringify(data);
      if (newJson !== lastDataJsonRef.current) {
        lastDataJsonRef.current = newJson;
        setSubmissions(data);
        try {
          localStorage.setItem('teacher_submissions_cache', newJson);
        } catch {}
      }
    } catch (err) {
      console.error('Fetch error:', err);
    } finally {
      if (!silent) setLoading(false);
      isFetchingRef.current = false;
    }
  };

  useEffect(() => {
    fetchData();
    getShuffleQuestionsSetting().then(setShuffleQuestions);
    getShuffleChoicesSetting().then(setShuffleChoices);
    // อัปเดตทุก 1 วินาทีแบบ Silent Background ไม่หน่วง ไม่กระพริบ และไม่ชนกับ Cursor/Mouse
    const interval = setInterval(() => {
      fetchData(true);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const grades = Array.from(new Set(submissions.map(s => s.grade_level))).filter(Boolean).sort();
  const rooms = Array.from(new Set(submissions.map(s => s.room))).filter(Boolean).sort();

  const filtered = submissions
    .filter(item => {
      const matchSearch = item.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          item.student_id.toLowerCase().includes(searchQuery.toLowerCase());
      const matchGrade = selectedGrade === 'all' || item.grade_level === selectedGrade;
      const matchRoom = selectedRoom === 'all' || item.room === selectedRoom;
      return matchSearch && matchGrade && matchRoom;
    })
    .sort((a, b) => a.student_id.localeCompare(b.student_id, undefined, { numeric: true }));

  const totalStudents = filtered.length;
  const maxScore = totalStudents > 0
    ? Math.max(...filtered.map(s => s.total_score))
    : 0;
  const minScore = totalStudents > 0
    ? Math.min(...filtered.map(s => s.total_score))
    : 0;
  const suspiciousCount = filtered.filter(s => (s.tab_switch_count || 0) > 0).length;

  const formatDuration = (seconds?: number) => {
    if (!seconds || seconds <= 0) return '-';
    if (seconds < 60) return `${seconds} วินาที`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins} นาที ${secs} วินาที`;
  };

  const exportClassOptions = Array.from(
    new Set(submissions.map((s) => `${s.grade_level} (${s.room})`))
  ).sort();

  const exportTargets = (
    exportClassFilter === 'ALL'
      ? [...submissions]
      : submissions.filter((s) => `${s.grade_level} (${s.room})` === exportClassFilter)
  ).sort((a, b) => {
    const gradeCmp = a.grade_level.localeCompare(b.grade_level, 'th', { numeric: true });
    if (gradeCmp !== 0) return gradeCmp;
    const roomCmp = a.room.localeCompare(b.room, 'th', { numeric: true });
    if (roomCmp !== 0) return roomCmp;
    return a.student_id.localeCompare(b.student_id, undefined, { numeric: true });
  });

  const exportFileSuffix =
    exportClassFilter === 'ALL'
      ? new Date().toISOString().slice(0, 10)
      : `${exportClassFilter.replace(/[\\/:*?"<>|]/g, '_')}_${new Date().toISOString().slice(0, 10)}`;

  const toggleExportCol = (key: ExportColKey) => {
    setSelectedExportCols((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
      }
      return EXPORT_COLUMNS.map((c) => c.key).filter((k) => prev.includes(k) || k === key);
    });
  };

  const getExportCellValue = (item: SubmissionRecord, idx: number, key: ExportColKey): string | number => {
    switch (key) {
      case 'index': return idx + 1;
      case 'student_id': return item.student_id;
      case 'full_name': return item.full_name;
      case 'grade_level': return item.grade_level;
      case 'room': return item.room;
      case 'total_score': {
        const parsedMax = Number(exportMaxScoreInput);
        const targetMax = exportMaxScoreInput.trim() !== '' && parsedMax > 0 ? parsedMax : 50;
        if (targetMax === 50) {
          return exportScoreOnlyNumber ? item.total_score : `${item.total_score}/50`;
        }
        const raw = (item.total_score / 50) * targetMax;
        const scaled =
          exportRoundingMode === 'round'
            ? Math.round(raw)
            : exportRoundingMode === 'floor'
            ? Math.floor(raw)
            : Number(raw.toFixed(2));
        return exportScoreOnlyNumber ? scaled : `${scaled}/${targetMax}`;
      }
      case 'percentage': return `${item.percentage}%`;
      case 'units': return `${item.unit1_score}/${item.unit2_score}/${item.unit3_score}/${item.unit4_score}/${item.unit5_score}`;
      case 'duration': return formatDuration(item.duration_seconds);
      case 'tab_switch': return item.tab_switch_count || 0;
    }
  };

  const getExportHeaders = () => {
    const activeCols = EXPORT_COLUMNS.filter((c) => selectedExportCols.includes(c.key));
    const headers: string[] = [];
    for (const col of activeCols) {
      if (col.key === 'units') {
        headers.push('หน่วย 1', 'หน่วย 2', 'หน่วย 3', 'หน่วย 4', 'หน่วย 5');
      } else {
        headers.push(col.label);
      }
    }
    return headers;
  };

  const getExportRowValues = (item: SubmissionRecord, idx: number): (string | number)[] => {
    const activeCols = EXPORT_COLUMNS.filter((c) => selectedExportCols.includes(c.key));
    const values: (string | number)[] = [];
    for (const col of activeCols) {
      if (col.key === 'units') {
        values.push(item.unit1_score, item.unit2_score, item.unit3_score, item.unit4_score, item.unit5_score);
      } else {
        values.push(getExportCellValue(item, idx, col.key));
      }
    }
    return values;
  };

  const exportToCSV = () => {
    if (exportTargets.length === 0) return;
    const headers = getExportHeaders();

    const rows = exportTargets.map((item, idx) =>
      getExportRowValues(item, idx).map((val) => (typeof val === 'string' ? `"${val}"` : val))
    );

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `คะแนนสอบ_${exportFileSuffix}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportToExcel = () => {
    if (exportTargets.length === 0) return;
    const headers = getExportHeaders();
    const rows = exportTargets.map((item, idx) => {
      const vals = getExportRowValues(item, idx);
      const rowObj: Record<string, string | number> = {};
      headers.forEach((h, i) => {
        rowObj[h] = vals[i];
      });
      return rowObj;
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet['!cols'] = headers.map((h, colIdx) => {
      const maxLen = Math.max(
        String(h).length,
        ...exportTargets.map((item, rowIdx) => String(getExportRowValues(item, rowIdx)[colIdx] ?? '').length)
      );
      return { wch: Math.max(maxLen + 4, 10) };
    });
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'คะแนนสอบ');
    XLSX.writeFile(workbook, `คะแนนสอบ_${exportFileSuffix}.xlsx`);
  };

  const copyForGoogleSheets = async () => {
    if (exportTargets.length === 0) return;
    const headers = getExportHeaders();
    const rows = exportTargets.map((item, idx) =>
      getExportRowValues(item, idx).map((val) => String(val).replace(/\t|\r?\n/g, ' '))
    );
    const tsv = [headers.join('\t'), ...rows.map((r) => r.join('\t'))].join('\n');
    try {
      await navigator.clipboard.writeText(tsv);
      setCopiedSheets(true);
      setTimeout(() => setCopiedSheets(false), 2500);
    } catch (err) {
      console.error('Copy failed:', err);
    }
  };

  return (
    <div>
      {/* Top Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
        <button
          type="button"
          className="notion-btn-ghost"
          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
          onClick={onBack}
        >
          <ArrowLeft size={14} />
          <span>กลับหน้าแบบทดสอบ</span>
        </button>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="notion-btn-ghost"
            disabled={savingShuffle}
            onClick={async () => {
              const nextVal = !shuffleQuestions;
              setShuffleQuestions(nextVal);
              setSavingShuffle(true);
              try {
                await setShuffleQuestionsSetting(nextVal);
              } catch (err) {
                console.error('Failed to update shuffle setting:', err);
                setShuffleQuestions(!nextVal);
              } finally {
                setSavingShuffle(false);
              }
            }}
            style={{
              backgroundColor: shuffleQuestions ? '#ebf5fe' : undefined,
              borderColor: shuffleQuestions ? '#2383e2' : undefined,
              color: shuffleQuestions ? '#2383e2' : undefined,
              fontWeight: shuffleQuestions ? 600 : 400,
            }}
            title="เปิด/ปิดการสลับลำดับข้อสอบที่แจกให้นักเรียน"
          >
            <Shuffle size={13} />
            <span>สลับโจทย์: {shuffleQuestions ? 'เปิด' : 'ปิด'}</span>
          </button>

          <button
            type="button"
            className="notion-btn-ghost"
            disabled={savingShuffleChoices}
            onClick={async () => {
              const nextVal = !shuffleChoices;
              setShuffleChoices(nextVal);
              setSavingShuffleChoices(true);
              try {
                await setShuffleChoicesSetting(nextVal);
              } catch (err) {
                console.error('Failed to update shuffle choices setting:', err);
                setShuffleChoices(!nextVal);
              } finally {
                setSavingShuffleChoices(false);
              }
            }}
            style={{
              backgroundColor: shuffleChoices ? '#ebf5fe' : undefined,
              borderColor: shuffleChoices ? '#2383e2' : undefined,
              color: shuffleChoices ? '#2383e2' : undefined,
              fontWeight: shuffleChoices ? 600 : 400,
              whiteSpace: 'nowrap',
            }}
            title="เปิด/ปิดการสลับลำดับตัวเลือก ก ข ค ง ในแต่ละข้อ"
          >
            <Shuffle size={13} />
            <span>สลับตัวเลือก: {shuffleChoices ? 'เปิด' : 'ปิด'}</span>
          </button>

          <button
            type="button"
            className="notion-btn-ghost"
            onClick={() => fetchData()}
            title="รีเฟรชข้อมูล"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            <span>รีเฟรช</span>
          </button>

          <button
            type="button"
            className="notion-btn-primary"
            onClick={() => setShowExportModal(true)}
            disabled={submissions.length === 0}
          >
            <Download size={13} />
            <span>ดาวน์โหลดคะแนน</span>
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
        <div style={{ display: 'inline-flex', padding: '10px', background: '#f5f5f4', borderRadius: '6px', color: '#37352f', flexShrink: 0 }}>
          <Users size={22} />
        </div>
        <h1 className="notion-h1" style={{ marginBottom: 0 }}>รายงานผลคะแนนสอบ</h1>
      </div>

      {/* Metrics Row - Balanced Notion Cards Grid */}
      <div className="teacher-metrics-grid">
        <div style={{ border: '1px solid #e9e9e7', borderRadius: '4px', padding: '10px 12px', background: '#fafafa', textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', color: '#787774', fontSize: '11px', marginBottom: '4px', whiteSpace: 'nowrap' }}>
            <Users size={13} style={{ flexShrink: 0 }} />
            <span>ส่งแล้ว</span>
          </div>
          <div style={{ fontSize: '18px', fontWeight: 700, color: '#37352f', whiteSpace: 'nowrap' }}>
            {totalStudents} <span style={{ fontSize: '11px', fontWeight: 400, color: '#9b9a97' }}>คน</span>
          </div>
        </div>

        <div style={{ border: '1px solid #e9e9e7', borderRadius: '4px', padding: '10px 12px', background: '#fafafa', textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', color: '#787774', fontSize: '11px', marginBottom: '4px', whiteSpace: 'nowrap' }}>
            <Award size={13} style={{ flexShrink: 0 }} />
            <span>คะแนนสูงสุด</span>
          </div>
          <div style={{ fontSize: '18px', fontWeight: 700, color: '#16a34a', whiteSpace: 'nowrap' }}>
            {maxScore} <span style={{ fontSize: '11px', fontWeight: 400, color: '#9b9a97' }}>/ 50</span>
          </div>
        </div>

        <div style={{ border: '1px solid #e9e9e7', borderRadius: '4px', padding: '10px 12px', background: '#fafafa', textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', color: '#787774', fontSize: '11px', marginBottom: '4px', whiteSpace: 'nowrap' }}>
            <TrendingDown size={13} style={{ flexShrink: 0 }} />
            <span>คะแนนต่ำสุด</span>
          </div>
          <div style={{ fontSize: '18px', fontWeight: 700, color: minScore < 25 ? '#dc2626' : '#ea580c', whiteSpace: 'nowrap' }}>
            {minScore} <span style={{ fontSize: '11px', fontWeight: 400, color: '#9b9a97' }}>/ 50</span>
          </div>
        </div>

        <div style={{ border: `1px solid ${suspiciousCount > 0 ? '#fecaca' : '#e9e9e7'}`, borderRadius: '4px', padding: '10px 12px', background: suspiciousCount > 0 ? '#fff5f5' : '#fafafa', textAlign: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', color: suspiciousCount > 0 ? '#b91c1c' : '#787774', fontSize: '11px', marginBottom: '4px', whiteSpace: 'nowrap' }}>
            <AlertTriangle size={13} style={{ flexShrink: 0 }} />
            <span>ตรวจพบทุจริต</span>
          </div>
          <div style={{ fontSize: '18px', fontWeight: 700, color: suspiciousCount > 0 ? '#dc2626' : '#16a34a', whiteSpace: 'nowrap' }}>
            {suspiciousCount} <span style={{ fontSize: '11px', fontWeight: 400, color: '#9b9a97' }}>คน</span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: '220px', position: 'relative' }}>
          <input
            type="text"
            className="notion-text-input"
            style={{ paddingLeft: '32px', height: '36px', border: '1px solid #d3d3d0' }}
            placeholder="ค้นหาชื่อ หรือ รหัสนักศึกษา..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <Search size={14} style={{ position: 'absolute', left: '10px', top: '11px', color: '#9b9a97' }} />
        </div>

        {grades.length > 0 && (
          <select
            className="notion-text-input"
            style={{ width: 'auto', minWidth: '140px', height: '36px', border: '1px solid #d3d3d0' }}
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(e.target.value)}
          >
            <option value="all">ทุกระดับชั้น</option>
            {grades.map(g => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
        )}

        {rooms.length > 0 && (
          <select
            className="notion-text-input"
            style={{ width: 'auto', minWidth: '140px', height: '36px', border: '1px solid #d3d3d0' }}
            value={selectedRoom}
            onChange={(e) => setSelectedRoom(e.target.value)}
          >
            <option value="all">ทุกกลุ่มเรียน</option>
            {rooms.map(r => (
              <option key={r} value={r}>{r.startsWith('กลุ่ม') ? r : `กลุ่ม ${r}`}</option>
            ))}
          </select>
        )}
      </div>

      {/* Table Action Bar */}
      {submissions.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ fontSize: '12px', color: '#787774' }}>
            {selectedIds.length > 0 ? `เลือกแล้ว ${selectedIds.length} รายการ` : `แสดง ${filtered.length} รายการ`}
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            {selectedIds.length > 0 && (
              <button
                type="button"
                className="notion-btn-ghost"
                disabled={isDeleting}
                onClick={() => setDeleteModal({ mode: 'selected', step: 1 })}
                style={{ borderColor: '#fecaca', backgroundColor: '#fef2f2', color: '#dc2626', fontWeight: 500, whiteSpace: 'nowrap' }}
              >
                <Trash2 size={13} />
                <span>ลบที่เลือก ({selectedIds.length})</span>
              </button>
            )}

            <button
              type="button"
              className="notion-btn-ghost"
              disabled={isDeleting}
              onClick={() => setDeleteModal({ mode: 'all', step: 1 })}
              style={{ borderColor: '#fecaca', color: '#dc2626', whiteSpace: 'nowrap' }}
            >
              <Trash2 size={13} />
              <span>ลบทั้งหมด</span>
            </button>
          </div>
        </div>
      )}

      {/* Database Table */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px 0', color: '#787774' }}>
          <RefreshCw size={20} className="animate-spin" style={{ margin: '0 auto 8px' }} />
          <div>กำลังโหลดข้อมูล...</div>
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 0', color: '#9b9a97', border: '1px dashed #e9e9e7', borderRadius: '4px' }}>
          <FileSpreadsheet size={32} style={{ margin: '0 auto 8px', opacity: 0.6 }} />
          <div>ยังไม่พบข้อมูลผลการสอบ</div>
        </div>
      ) : (
        <div style={{ overflowX: 'auto', border: '1px solid #e9e9e7', borderRadius: '4px' }}>
          <table className="notion-db-table" style={{ margin: 0, whiteSpace: 'nowrap' }}>
            <thead>
              <tr>
                <th style={{ width: '36px', textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={
                      filtered.filter(item => item.id !== undefined).length > 0 &&
                      filtered.filter(item => item.id !== undefined).every(item => selectedIds.includes(item.id!))
                    }
                    onChange={(e) => {
                      const visibleIds = filtered.map(item => item.id).filter((id): id is number => id !== undefined);
                      if (e.target.checked) {
                        setSelectedIds(Array.from(new Set([...selectedIds, ...visibleIds])));
                      } else {
                        setSelectedIds(selectedIds.filter(id => !visibleIds.includes(id)));
                      }
                    }}
                    title="เลือกทั้งหมดในหน้านี้"
                  />
                </th>
                <th style={{ width: '45px', textAlign: 'center' }}>ลำดับ</th>
                <th>รหัสนักศึกษา</th>
                <th>ชื่อ - นามสกุล</th>
                <th>ระดับชั้น/กลุ่ม</th>
                <th style={{ textAlign: 'center' }}>คะแนนรวม</th>
                <th style={{ textAlign: 'center' }}>การสลับหน้าจอ</th>
                <th>เวลาที่ใช้</th>
                <th>เวลาที่ส่ง</th>
                <th style={{ textAlign: 'center', width: '90px' }}>รายละเอียด</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item, idx) => {
                const isCheat = (item.tab_switch_count || 0) > 0;
                return (
                  <tr key={item.id || idx} style={{ background: isCheat ? '#fffcfc' : '#ffffff' }}>
                    <td style={{ textAlign: 'center' }}>
                      {item.id !== undefined && (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.id)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds([...selectedIds, item.id!]);
                            } else {
                              setSelectedIds(selectedIds.filter(id => id !== item.id));
                            }
                          }}
                        />
                      )}
                    </td>
                    <td style={{ textAlign: 'center', color: '#9b9a97' }}>{idx + 1}</td>
                    <td style={{ fontWeight: 600 }}>{item.student_id}</td>
                    <td style={{ fontWeight: 500 }}>{item.full_name}</td>
                    <td style={{ color: '#787774' }}>{item.grade_level} ({item.room})</td>
                    <td style={{ textAlign: 'center', fontWeight: 700, color: item.total_score >= 25 ? '#2383e2' : '#dc2626' }}>
                      {item.total_score} / 50
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {isCheat ? (
                        <span style={{ 
                          display: 'inline-flex', 
                          alignItems: 'center', 
                          gap: '4px', 
                          padding: '2px 8px', 
                          borderRadius: '10px', 
                          background: '#fef2f2', 
                          border: '1px solid #fecaca', 
                          color: '#dc2626', 
                          fontWeight: 600,
                          fontSize: '11px' 
                        }}>
                          <ShieldAlert size={12} />
                          พบทุจริต {item.tab_switch_count} ครั้ง
                        </span>
                      ) : (
                        <span style={{ 
                          display: 'inline-flex', 
                          alignItems: 'center', 
                          gap: '4px', 
                          padding: '2px 8px', 
                          borderRadius: '10px', 
                          background: '#f0fdf4', 
                          border: '1px solid #bbf7d0', 
                          color: '#16a34a', 
                          fontWeight: 500,
                          fontSize: '11px' 
                        }}>
                          <ShieldCheck size={12} />
                          ปกติ
                        </span>
                      )}
                    </td>
                    <td style={{ color: '#787774', fontSize: '12px', whiteSpace: 'nowrap' }}>{formatDuration(item.duration_seconds)}</td>
                    <td style={{ color: '#787774', fontSize: '12px' }}>{item.created_at}</td>
                    <td style={{ textAlign: 'center' }}>
                      <button
                        type="button"
                        className="notion-btn-ghost"
                        style={{ padding: '3px 10px', fontSize: '11px', whiteSpace: 'nowrap' }}
                        onClick={() => setSelectedStudent(item)}
                      >
                        ดูคำตอบ
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Detail Modal */}
      {selectedStudent && (
        <div className="notion-overlay">
          <div className="notion-modal" style={{ maxWidth: '640px', maxHeight: '85vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingBottom: '16px', borderBottom: '1px solid #e9e9e7', marginBottom: '16px' }}>
              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 600, color: '#37352f', marginBottom: '6px' }}>
                  {selectedStudent.full_name}
                </h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#787774', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 500, color: '#37352f' }}>รหัส: {selectedStudent.student_id}</span>
                  <span style={{ color: '#d3d3d0' }}>|</span>
                  <span>{selectedStudent.grade_level}</span>
                  <span style={{ color: '#d3d3d0' }}>|</span>
                  <span>{selectedStudent.room}</span>
                  <span style={{ color: '#d3d3d0' }}>|</span>
                  <span style={{ color: '#9b9a97' }}>ส่งเมื่อ {selectedStudent.created_at}</span>
                </div>
              </div>
              <button
                type="button"
                className="notion-btn-ghost"
                onClick={() => setSelectedStudent(null)}
              >
                ปิด
              </button>
            </div>

            {/* Anti-Cheat Inspection Box */}
            <div style={{ 
              background: (selectedStudent.tab_switch_count || 0) > 0 ? '#fff5f5' : '#f0fdf4', 
              border: `1px solid ${(selectedStudent.tab_switch_count || 0) > 0 ? '#fecaca' : '#bbf7d0'}`, 
              borderRadius: '4px', 
              padding: '12px 14px', 
              marginBottom: '16px' 
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, fontSize: '13px', color: (selectedStudent.tab_switch_count || 0) > 0 ? '#b91c1c' : '#166534' }}>
                  {(selectedStudent.tab_switch_count || 0) > 0 ? <ShieldAlert size={16} /> : <ShieldCheck size={16} />}
                  <span>รายงานการตรวจจับพฤติกรรม</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 600, color: (selectedStudent.tab_switch_count || 0) > 0 ? '#dc2626' : '#16a34a' }}>
                    {(selectedStudent.tab_switch_count || 0) > 0 ? `พบพฤติกรรมน่าสงสัย ${selectedStudent.tab_switch_count} ครั้ง` : 'ปกติ'}
                  </span>
                  {(selectedStudent.tab_switch_count || 0) > 0 && selectedStudent.id !== undefined && (
                    <button
                      type="button"
                      className="notion-btn-ghost"
                      style={{ padding: '2px 8px', fontSize: '11.5px', border: '1px solid #d3d3d0', background: '#ffffff' }}
                      onClick={async () => {
                        if (selectedStudent.id === undefined) return;
                        try {
                          await clearSubmissionCheatStatus(selectedStudent.id);
                          setSubmissions((prev) =>
                            prev.map((s) =>
                              s.id === selectedStudent.id
                                ? { ...s, tab_switch_count: 0, cheat_log: '[]' }
                                : s
                            )
                          );
                          setSelectedStudent((prev) =>
                            prev ? { ...prev, tab_switch_count: 0, cheat_log: '[]' } : null
                          );
                        } catch (err) {
                          console.error('Failed to clear cheat status:', err);
                        }
                      }}
                    >
                      ล้างสถานะเป็นปกติ
                    </button>
                  )}
                </div>
              </div>
              
              <div style={{ fontSize: '12px', color: '#475569', marginTop: '8px' }}>
                <div style={{ fontWeight: 600, marginBottom: '6px' }}>บันทึกเหตุการณ์:</div>
                {(selectedStudent.tab_switch_count || 0) === 0 || !selectedStudent.cheat_log ? (
                  <div>ปกติ (ไม่มีพฤติกรรมน่าสงสัย)</div>
                ) : (
                  <div style={{ maxHeight: '160px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px', paddingRight: '4px' }}>
                    {selectedStudent.cheat_log.split(' | ').map((entry, idx) => {
                      const match = entry.match(/^\[([^\]]+)\]\s*\[([^\]]+)\]\s*(.*)$/);
                      if (!match) {
                        return (
                          <div key={idx} style={{ background: '#ffffff', border: '1px solid #fee2e2', borderRadius: '4px', padding: '6px 8px', fontSize: '12px' }}>
                            {entry}
                          </div>
                        );
                      }
                      const [, time, category, desc] = match;
                      return (
                        <div key={idx} style={{ background: '#ffffff', border: '1px solid #fee2e2', borderRadius: '4px', padding: '6px 8px', display: 'flex', alignItems: 'flex-start', gap: '8px', lineHeight: 1.4 }}>
                          <span style={{ color: '#9b9a97', fontFamily: 'monospace', fontSize: '11px', flexShrink: 0, marginTop: '1px' }}>{time}</span>
                          <span style={{ background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: '3px', padding: '1px 6px', fontSize: '11px', fontWeight: 600, flexShrink: 0 }}>{category}</span>
                          <span style={{ color: '#37352f', fontSize: '12px' }}>{desc}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Score pill */}
            <div style={{ background: '#fbfbfa', border: '1px solid #e9e9e7', borderRadius: '4px', padding: '12px', marginBottom: '16px', display: 'flex', justifyContent: 'space-around' }}>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: '11px', color: '#787774' }}>คะแนนรวม</div>
                <div style={{ fontSize: '18px', fontWeight: 700 }}>{selectedStudent.total_score}/50</div>
              </div>
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontSize: '11px', color: '#787774' }}>เปอร์เซ็นต์</div>
                <div style={{ fontSize: '18px', fontWeight: 700, color: '#2383e2' }}>{selectedStudent.percentage}%</div>
              </div>
            </div>

            {/* Unit Scores */}
            <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px' }}>คะแนนแยกตาม 5 หน่วย</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '6px', textAlign: 'center', marginBottom: '20px', fontSize: '12px' }}>
              <div style={{ border: '1px solid #e9e9e7', padding: '6px', borderRadius: '3px' }}>
                <div style={{ color: '#787774' }}>หน่วย 1</div>
                <div style={{ fontWeight: 600 }}>{selectedStudent.unit1_score}/10</div>
              </div>
              <div style={{ border: '1px solid #e9e9e7', padding: '6px', borderRadius: '3px' }}>
                <div style={{ color: '#787774' }}>หน่วย 2</div>
                <div style={{ fontWeight: 600 }}>{selectedStudent.unit2_score}/10</div>
              </div>
              <div style={{ border: '1px solid #e9e9e7', padding: '6px', borderRadius: '3px' }}>
                <div style={{ color: '#787774' }}>หน่วย 3</div>
                <div style={{ fontWeight: 600 }}>{selectedStudent.unit3_score}/10</div>
              </div>
              <div style={{ border: '1px solid #e9e9e7', padding: '6px', borderRadius: '3px' }}>
                <div style={{ color: '#787774' }}>หน่วย 4</div>
                <div style={{ fontWeight: 600 }}>{selectedStudent.unit4_score}/10</div>
              </div>
              <div style={{ border: '1px solid #e9e9e7', padding: '6px', borderRadius: '3px' }}>
                <div style={{ color: '#787774' }}>หน่วย 5</div>
                <div style={{ fontWeight: 600 }}>{selectedStudent.unit5_score}/10</div>
              </div>
            </div>

            {/* Answers Detail - Clean Notion Table */}
            <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px' }}>รายละเอียดการตอบทั้ง 50 ข้อ</div>
            <div style={{ maxHeight: '220px', overflowY: 'auto', border: '1px solid #e9e9e7', borderRadius: '4px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ background: '#fbfbfa', borderBottom: '1px solid #e9e9e7', color: '#787774' }}>
                    <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 500, width: '18%' }}>ข้อที่</th>
                    <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 500, width: '18%' }}>คำตอบที่เลือก</th>
                    <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 500, width: '24%' }}>ผลการตรวจ</th>
                    <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 500, width: '20%' }}>เวลาที่ใช้</th>
                    <th style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 500, width: '20%' }}>คะแนน</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedStudent.answers_detail.split(', ').map((item, idx) => {
                    const isCorrect = item.includes('(ถูก)');
                    const match = item.match(/ข้อ\s*(\d+):\s*([ก-ง]|-)/);
                    const timeMatch = item.match(/\[(\d+)s\]/);
                    const qNum = match ? match[1] : (idx + 1);
                    const answer = match ? match[2] : '-';
                    const qTime = timeMatch ? Number(timeMatch[1]) : null;

                    return (
                      <tr 
                        key={idx} 
                        style={{ 
                          borderBottom: '1px solid #f3f3f2',
                          background: isCorrect ? '#ffffff' : '#fef2f2'
                        }}
                      >
                        <td style={{ padding: '8px 12px', textAlign: 'center', color: '#787774', fontWeight: 500 }}>ข้อ {qNum}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 600 }}>{answer}</td>
                        <td style={{ padding: '8px 12px', textAlign: 'center', fontWeight: 500, color: isCorrect ? '#16a34a' : '#dc2626' }}>
                          {isCorrect ? 'ถูกต้อง' : 'ไม่ถูกต้อง'}
                        </td>
                        <td style={{ padding: '8px 12px', textAlign: 'center', color: '#787774', fontSize: '12px' }}>
                          {qTime !== null ? formatDuration(qTime) : '-'}
                        </td>
                        <td style={{ padding: '8px 12px', textAlign: 'center', color: isCorrect ? '#16a34a' : '#9b9a97', fontWeight: 600 }}>
                          {isCorrect ? '1 คะแนน' : '0 คะแนน'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px' }}>
              <button
                type="button"
                className="notion-btn-ghost"
                onClick={() => setSelectedStudent(null)}
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteModal && (
        <div className="notion-overlay" style={{ zIndex: 1000 }}>
          <div className="notion-modal" style={{ maxWidth: '420px', padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', marginBottom: '16px' }}>
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '6px',
                background: '#fef2f2',
                border: '1px solid #fecaca',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#dc2626',
                flexShrink: 0
              }}>
                <AlertTriangle size={18} />
              </div>
              <div style={{ flex: 1 }}>
                <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#37352f', margin: 0, lineHeight: 1.4 }}>
                  {deleteModal.mode === 'selected'
                    ? `ยืนยันการลบข้อมูลที่เลือก (${selectedIds.length} รายการ)`
                    : deleteModal.step === 1
                    ? 'ยืนยันการลบข้อมูลผลสอบทั้งหมดใช่หรือไม่?'
                    : 'ยืนยันครั้งสุดท้าย: ลบข้อมูลทั้งหมดถาวร'}
                </h3>
                <p style={{ fontSize: '13px', color: '#787774', marginTop: '6px', lineHeight: 1.5 }}>
                  {deleteModal.mode === 'selected'
                    ? `ข้อมูลผลสอบที่เลือกจำนวน ${selectedIds.length} รายการจะถูกลบออกจากฐานข้อมูลอย่างถาวร`
                    : deleteModal.step === 1
                    ? 'การกระทำนี้ไม่สามารถย้อนกลับได้ กรุณากดยืนยันเพื่อดำเนินการต่อ'
                    : `ข้อมูลผลสอบของนักเรียนทั้งหมด (${submissions.length} รายการ) จะถูกลบถาวรและไม่สามารถกู้คืนได้`}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '20px' }}>
              <button
                type="button"
                className="notion-btn-ghost"
                disabled={isDeleting}
                onClick={() => setDeleteModal(null)}
              >
                ยกเลิก
              </button>

              {deleteModal.mode === 'all' && deleteModal.step === 1 ? (
                <button
                  type="button"
                  className="notion-btn-primary"
                  style={{ backgroundColor: '#dc2626', borderColor: '#b91c1c' }}
                  onClick={() => setDeleteModal({ mode: 'all', step: 2 })}
                >
                  ดำเนินการต่อ (1/2)
                </button>
              ) : (
                <button
                  type="button"
                  className="notion-btn-primary"
                  disabled={isDeleting}
                  style={{ backgroundColor: '#dc2626', borderColor: '#b91c1c' }}
                  onClick={async () => {
                    setIsDeleting(true);
                    try {
                      if (deleteModal.mode === 'selected') {
                        await deleteSubmissionsByIds(selectedIds);
                        setSelectedIds([]);
                      } else {
                        await deleteAllSubmissions();
                        setSelectedIds([]);
                      }
                      setDeleteModal(null);
                      await fetchData();
                    } catch (err) {
                      console.error('Delete error:', err);
                    } finally {
                      setIsDeleting(false);
                    }
                  }}
                >
                  {isDeleting
                    ? 'กำลังลบ...'
                    : deleteModal.mode === 'all'
                    ? 'ยืนยันลบทั้งหมดถาวร (2/2)'
                    : 'ยืนยันการลบ'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Export Modal */}
      {showExportModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 15, 15, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '16px',
          }}
          onClick={() => setShowExportModal(false)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '8px',
              width: '96vw',
              maxWidth: '1040px',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              padding: '24px',
              boxShadow: '0 12px 32px rgba(15, 15, 15, 0.18)',
              border: '1px solid #e9e9e7',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 600, color: '#37352f' }}>
                ดาวน์โหลดรายงานคะแนน
              </h3>
              <button
                type="button"
                className="notion-btn-ghost"
                onClick={() => setShowExportModal(false)}
                style={{ padding: '4px 8px', fontSize: '13px' }}
              >
                ปิด
              </button>
            </div>

            <div style={{ fontSize: '13px', color: '#787774', marginBottom: '8px' }}>
              เลือกห้อง / กลุ่มเรียนที่ต้องการส่งออก:
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '16px', maxHeight: '110px', overflowY: 'auto', paddingBottom: '4px' }}>
              <button
                type="button"
                onClick={() => setExportClassFilter('ALL')}
                style={{
                  padding: '5px 10px',
                  borderRadius: '6px',
                  fontSize: '12.5px',
                  cursor: 'pointer',
                  border: exportClassFilter === 'ALL' ? '1.5px solid #2383e2' : '1px solid #e0e0de',
                  background: exportClassFilter === 'ALL' ? '#ebf5fe' : '#f7f6f3',
                  color: exportClassFilter === 'ALL' ? '#2383e2' : '#37352f',
                  fontWeight: exportClassFilter === 'ALL' ? 600 : 400,
                }}
              >
                ทุกห้องทั้งหมด ({submissions.length})
              </button>
              {exportClassOptions.map((cls) => {
                const count = submissions.filter((s) => `${s.grade_level} (${s.room})` === cls).length;
                const active = exportClassFilter === cls;
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => setExportClassFilter(cls)}
                    style={{
                      padding: '5px 10px',
                      borderRadius: '6px',
                      fontSize: '12.5px',
                      cursor: 'pointer',
                      border: active ? '1.5px solid #2383e2' : '1px solid #e0e0de',
                      background: active ? '#ebf5fe' : '#ffffff',
                      color: active ? '#2383e2' : '#37352f',
                      fontWeight: active ? 600 : 400,
                    }}
                  >
                    {cls} ({count})
                  </button>
                );
              })}
            </div>

            {/* Column Selector */}
            <div style={{ fontSize: '13px', color: '#787774', marginBottom: '6px' }}>
              เลือกคอลัมน์ที่ต้องการส่งออก:
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
                gap: '8px 12px',
                padding: '10px 14px',
                background: '#f7f6f3',
                border: '1px solid #e9e9e7',
                borderRadius: '6px',
                marginBottom: '14px',
              }}
            >
              {EXPORT_COLUMNS.map((col) => {
                const active = selectedExportCols.includes(col.key);
                return (
                  <label
                    key={col.key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '7px',
                      fontSize: '12.5px',
                      color: active ? '#37352f' : '#9b9a97',
                      fontWeight: active ? 500 : 400,
                      cursor: 'pointer',
                      userSelect: 'none',
                      padding: '2px 4px',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => toggleExportCol(col.key)}
                      style={{
                        width: '14px',
                        height: '14px',
                        accentColor: '#37352f',
                        cursor: 'pointer',
                        margin: 0,
                      }}
                    />
                    <span>{col.label}</span>
                  </label>
                );
              })}
            </div>

            {/* Score Scaling / Full Score Converter */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '12px', padding: '8px 12px', background: '#f7f6f3', border: '1px solid #e9e9e7', borderRadius: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '12.5px', color: '#37352f', fontWeight: 500 }}>
                  แปลงคะแนนเต็ม:
                </span>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  placeholder="50"
                  value={exportMaxScoreInput}
                  onChange={(e) => setExportMaxScoreInput(e.target.value)}
                  style={{
                    width: '72px',
                    padding: '4px 8px',
                    fontSize: '12.5px',
                    border: '1px solid #d3d3d0',
                    borderRadius: '4px',
                    textAlign: 'center',
                    background: '#ffffff',
                  }}
                  title="เว้นว่างไว้หากใช้คะแนนเต็ม 50 ตามเดิม"
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px', color: '#37352f' }}>
                {(
                  [
                    { key: 'exact', label: 'มีทศนิยม' },
                    { key: 'round', label: 'ปัดเศษ' },
                    { key: 'floor', label: 'ไม่เอาเศษ' },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.key}
                    style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', userSelect: 'none' }}
                  >
                    <input
                      type="radio"
                      name="exportRoundingMode"
                      checked={exportRoundingMode === opt.key}
                      onChange={() => setExportRoundingMode(opt.key)}
                      style={{ accentColor: '#37352f', cursor: 'pointer', margin: 0 }}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
                <label
                  style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', userSelect: 'none', paddingLeft: '8px', borderLeft: '1px solid #d3d3d0' }}
                  title="ส่งออกเฉพาะตัวเลข (เช่น 48) เพื่อให้เอาไปคำนวณสูตรใน Google Sheets / Excel ได้ทันที"
                >
                  <input
                    type="checkbox"
                    checked={exportScoreOnlyNumber}
                    onChange={(e) => setExportScoreOnlyNumber(e.target.checked)}
                    style={{ accentColor: '#37352f', cursor: 'pointer', margin: 0 }}
                  />
                  <span>ตัวเลขล้วน</span>
                </label>
              </div>
            </div>

            {/* Live Exact Preview Table */}
            <div style={{ fontSize: '12.5px', fontWeight: 600, color: '#37352f', marginBottom: '6px' }}>
              ตัวอย่างข้อมูลที่จะส่งออก (Preview)
            </div>
            <div style={{ flex: 1, minHeight: '160px', maxHeight: '300px', overflow: 'auto', border: '1px solid #e9e9e7', borderRadius: '6px', marginBottom: '16px' }}>
              {exportTargets.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: '#9b9a97', fontSize: '13px' }}>
                  ไม่มีข้อมูลสำหรับส่งออก
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                  <thead style={{ position: 'sticky', top: 0, background: '#f7f6f3', zIndex: 1 }}>
                    <tr style={{ borderBottom: '1px solid #e9e9e7', textAlign: 'left', color: '#787774' }}>
                      {getExportHeaders().map((header) => (
                        <th key={header} style={{ padding: '6px 8px' }}>
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {exportTargets.map((item, idx) => (
                      <tr key={item.id ?? `${item.student_id}-${idx}`} style={{ borderBottom: '1px solid #f1f1ef' }}>
                        {getExportRowValues(item, idx).map((val, colIdx) => (
                          <td key={colIdx} style={{ padding: '5px 8px' }}>
                            {val}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', flexWrap: 'wrap', borderTop: '1px solid #e9e9e7', paddingTop: '16px' }}>
              <button
                type="button"
                className="notion-btn-ghost"
                disabled={exportTargets.length === 0}
                onClick={copyForGoogleSheets}
                style={{
                  border: copiedSheets ? '1px solid #16a34a' : '1px solid #e0e0de',
                  color: copiedSheets ? '#16a34a' : undefined,
                  background: copiedSheets ? '#f0fdf4' : undefined,
                }}
              >
                <span>{copiedSheets ? '✓ คัดลอกแล้ว (Ctrl+V ใน Google Sheets ได้เลย)' : 'คัดลอกลง Google Sheets'}</span>
              </button>
              <button
                type="button"
                className="notion-btn-ghost"
                disabled={exportTargets.length === 0}
                onClick={() => {
                  exportToCSV();
                  setShowExportModal(false);
                }}
                style={{ border: '1px solid #e0e0de' }}
              >
                <Download size={14} />
                <span>ดาวน์โหลด CSV</span>
              </button>
              <button
                type="button"
                className="notion-btn-primary"
                disabled={exportTargets.length === 0}
                onClick={() => {
                  exportToExcel();
                  setShowExportModal(false);
                }}
              >
                <FileSpreadsheet size={14} />
                <span>ดาวน์โหลด Excel (.xlsx)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
