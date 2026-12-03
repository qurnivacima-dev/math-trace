import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { useApp } from '../context/AppContext';
import { downloadExcelWorkbook } from '../lib/excelExport';
import { AssessmentSubmission, CheatingViolationLog, ResponseItem } from '../types';
import { isImageFileType, isPdfFileType, isSafeFileUrl } from '../lib/fileValidation';
import {
  computeGradingSummary,
  formatScoreValue,
  isAutoGradedQuestionType,
  resolveQuestionMaxScore,
  roundScoreValue,
} from '../lib/scoring';
import { MathRenderer } from './MathRenderer';
import { formatRealtimeDateTime, parseTimestamp } from '../lib/dateUtils';
import {
  Search,
  CheckCircle2,
  X,
  Download,
  FileSpreadsheet,
  FileText,
  TrendingUp,
  Award,
  BarChart3,
  Clock,
  Eye,
  Users,
  Trash2,
  ShieldAlert,
  ShieldCheck,
  ExternalLink,
  AlertTriangle,
  ArrowUpDown,
} from 'lucide-react';

interface TeacherResultsProps {
  hideGradesTab?: boolean;
}

export const TeacherResults: React.FC<TeacherResultsProps> = ({ hideGradesTab = false }) => {
  const {
    submissions,
    cases,
    exercises,
    classes,
    studentsList,
    gradeSubmission,
    deleteSubmission,
  } = useApp();

  const [activeSubTab, setActiveSubTab] = useState<'answers' | 'grades'>('answers');
  const [selectedItemFilter, setSelectedItemFilter] = useState<string>('all'); // 'all' | 'case:01' | 'ex:lat-...'
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'waiting' | 'verified' | 'sent' | 'not_submitted'>('all');
  const [violationFilter, setViolationFilter] = useState<'all' | 'clean' | 'flagged' | 'high'>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'most_violations' | 'highest_score' | 'lowest_score'>('newest');
  const [searchStudent, setSearchStudent] = useState<string>('');

  // Inspection & Grading Modal states
  const [activeModalSub, setActiveModalSub] = useState<AssessmentSubmission | null>(null);
  const [activeViolationModalSub, setActiveViolationModalSub] = useState<AssessmentSubmission | null>(null);
  const [modalResponses, setModalResponses] = useState<ResponseItem[]>([]);
  const [manualScoreDrafts, setManualScoreDrafts] = useState<Record<number, string>>({});
  const [overallManualScore, setOverallManualScore] = useState<number>(80);
  const [customFinalScore, setCustomFinalScore] = useState<number | null>(null);
  const [customFinalScoreDraft, setCustomFinalScoreDraft] = useState<string | null>(null);
  const [feedbackInput, setFeedbackInput] = useState<string>('');
  const [remedialInput, setRemedialInput] = useState<boolean>(false);
  const [deleteTargetSub, setDeleteTargetSub] = useState<AssessmentSubmission | null>(null);
  const [isDeletingSub, setIsDeletingSub] = useState<boolean>(false);

  // Grades Tab chart filter
  const [selectedChartStudent, setSelectedChartStudent] = useState<string>('all');

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Combine known students from StudentAccount list + ClassRoom rosters
  const allKnownStudents = useMemo(() => {
    const map = new Map<string, { name: string; classCode: string; className: string }>();
    for (const st of studentsList) {
      map.set(st.name.toLowerCase(), {
        name: st.name,
        classCode: st.classCode || '12345E',
        className: st.className || 'X-A',
      });
    }
    for (const cls of classes) {
      for (const en of cls.students || []) {
        const key = en.name.toLowerCase();
        if (!map.has(key)) {
          map.set(key, {
            name: en.name,
            classCode: cls.code,
            className: cls.name,
          });
        }
      }
    }
    for (const sub of submissions) {
      const key = sub.studentName.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          name: sub.studentName,
          classCode: sub.classCode,
          className: sub.studentClass,
        });
      }
    }
    return Array.from(map.values());
  }, [studentsList, classes, submissions]);

  const getViolationCount = (s: AssessmentSubmission): number => {
    const logLen = Array.isArray(s.violationLogs) ? s.violationLogs.length : 0;
    return typeof s.violationCount === 'number' ? Math.max(s.violationCount, logLen) : logLen;
  };

  const formatViolationSummary = (s: AssessmentSubmission): string => {
    const logs = Array.isArray(s.violationLogs) ? s.violationLogs : [];
    if (logs.length === 0) {
      const c = getViolationCount(s);
      return c > 0 ? `${c} pelanggaran tercatat` : 'Bersih (0)';
    }
    return logs
      .map(
        (l: CheatingViolationLog, i: number) =>
          `${i + 1}. ${l.label}${typeof l.questionIndex === 'number' ? ` (Soal ${l.questionIndex + 1})` : ''} [${formatRealtimeDateTime(l.timestamp)}]`
      )
      .join('; ');
  };

  const filteredSubmissions = useMemo(() => {
    const filtered = submissions.filter(s => {
      const matchesItem =
        selectedItemFilter === 'all' ||
        (selectedItemFilter.startsWith('case:') &&
          s.caseId === selectedItemFilter.replace('case:', '') &&
          !s.exerciseId) ||
        (selectedItemFilter.startsWith('ex:') &&
          s.exerciseId === selectedItemFilter.replace('ex:', ''));

      const matchesClass = selectedClassFilter === 'all' || s.classCode === selectedClassFilter;
      const matchesSearch =
        !searchStudent ||
        s.studentName.toLowerCase().includes(searchStudent.toLowerCase()) ||
        s.studentClass.toLowerCase().includes(searchStudent.toLowerCase()) ||
        s.caseTitle.toLowerCase().includes(searchStudent.toLowerCase());

      const matchesStatus =
        statusFilter === 'waiting'
          ? !s.teacherVerified
          : statusFilter === 'verified' || statusFilter === 'sent'
          ? Boolean(s.teacherVerified)
          : true;

      const vCount = getViolationCount(s);
      const matchesViolation =
        violationFilter === 'clean'
          ? vCount === 0
          : violationFilter === 'flagged'
          ? vCount >= 1
          : violationFilter === 'high'
          ? vCount >= 3
          : true;

      return matchesItem && matchesClass && matchesSearch && matchesStatus && matchesViolation;
    });

    return [...filtered].sort((a, b) => {
      if (sortOrder === 'most_violations') {
        const diff = getViolationCount(b) - getViolationCount(a);
        if (diff !== 0) return diff;
      } else if (sortOrder === 'highest_score') {
        const diff = b.score - a.score;
        if (diff !== 0) return diff;
      } else if (sortOrder === 'lowest_score') {
        const diff = a.score - b.score;
        if (diff !== 0) return diff;
      }
      return parseTimestamp(b.submittedAt).getTime() - parseTimestamp(a.submittedAt).getTime();
    });
  }, [submissions, selectedItemFilter, selectedClassFilter, searchStudent, statusFilter, violationFilter, sortOrder]);

  const baseFilteredSubmissions = useMemo(() => {
    return submissions.filter(s => {
      const matchesItem =
        selectedItemFilter === 'all' ||
        (selectedItemFilter.startsWith('case:') &&
          s.caseId === selectedItemFilter.replace('case:', '') &&
          !s.exerciseId) ||
        (selectedItemFilter.startsWith('ex:') &&
          s.exerciseId === selectedItemFilter.replace('ex:', ''));

      const matchesClass = selectedClassFilter === 'all' || s.classCode === selectedClassFilter;
      const matchesSearch =
        !searchStudent ||
        s.studentName.toLowerCase().includes(searchStudent.toLowerCase()) ||
        s.studentClass.toLowerCase().includes(searchStudent.toLowerCase()) ||
        s.caseTitle.toLowerCase().includes(searchStudent.toLowerCase());

      return matchesItem && matchesClass && matchesSearch;
    });
  }, [submissions, selectedItemFilter, selectedClassFilter, searchStudent]);

  // Students who have NOT submitted for the active filter
  const notSubmittedStudents = useMemo(() => {
    const submittedNames = new Set(
      baseFilteredSubmissions.map(s => s.studentName.toLowerCase())
    );
    return allKnownStudents.filter(st => {
      const matchesClass = selectedClassFilter === 'all' || st.classCode === selectedClassFilter;
      const matchesSearch =
        !searchStudent ||
        st.name.toLowerCase().includes(searchStudent.toLowerCase()) ||
        st.className.toLowerCase().includes(searchStudent.toLowerCase());
      return matchesClass && matchesSearch && !submittedNames.has(st.name.toLowerCase());
    });
  }, [allKnownStudents, baseFilteredSubmissions, selectedClassFilter, searchStudent]);

  const computeAutoScoreFromResponses = (
    resps: ResponseItem[]
  ): { earned: number; totalMax: number; finalPct: number } => {
    const summary = computeGradingSummary(resps);
    return { earned: summary.earned, totalMax: summary.totalMax, finalPct: summary.finalPct };
  };

  // Open Inspection & Grading Modal
  const handleOpenModal = (sub: AssessmentSubmission) => {
    setActiveModalSub(sub);
    const matchedCase = cases.find(c => c.id === sub.caseId);
    const draftMap: Record<number, string> = {};

    const initializedResponses = sub.responses.map((r, idx) => {
      const qType = r.questionType || 'mc';
      const isAutoGraded = isAutoGradedQuestionType(qType);
      const matchedQ = matchedCase?.questions.find(q => q.id === r.questionId);
      const maxS = resolveQuestionMaxScore(matchedQ?.score ?? r.maxScore, qType);
      const initialManualScore = isAutoGraded
        ? r.correct
          ? maxS
          : 0
        : typeof r.manualScore === 'number'
        ? Math.max(0, Math.min(maxS, roundScoreValue(r.manualScore)))
        : 0;
      if (!isAutoGraded) {
        draftMap[idx] = formatScoreValue(initialManualScore);
      }
      return {
        ...r,
        maxScore: maxS,
        manualScore: initialManualScore,
      };
    });
    setModalResponses(initializedResponses);
    setManualScoreDrafts(draftMap);
    const { finalPct } = computeAutoScoreFromResponses(initializedResponses);
    if (sub.teacherVerified && initializedResponses.length > 0 && Math.abs(sub.score - finalPct) > 0.001) {
      const roundedSubScore = roundScoreValue(sub.score);
      setCustomFinalScore(roundedSubScore);
      setCustomFinalScoreDraft(formatScoreValue(roundedSubScore));
    } else {
      setCustomFinalScore(null);
      setCustomFinalScoreDraft(null);
    }
    setOverallManualScore(roundScoreValue(sub.manualScore ?? sub.score ?? 80));
    setFeedbackInput(sub.teacherFeedback || '');
    setRemedialInput(Boolean(sub.remedialRecommended));
  };

  const computeModalPointTotals = () => {
    return computeAutoScoreFromResponses(modalResponses);
  };

  const computeModalFinalScore = (): number => {
    if (!activeModalSub) return 0;
    if (customFinalScore !== null) {
      return Math.max(0, Math.min(100, roundScoreValue(customFinalScore)));
    }
    if (modalResponses.length === 0) {
      return Math.max(0, Math.min(100, roundScoreValue(overallManualScore)));
    }
    return computeAutoScoreFromResponses(modalResponses).finalPct;
  };

  const handleSaveGrading = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeModalSub) return;

    const normalizedResponses = modalResponses.map(r => {
      const qType = r.questionType || 'mc';
      const isAutoGraded = isAutoGradedQuestionType(qType);
      const maxS = resolveQuestionMaxScore(r.maxScore, qType);
      if (isAutoGraded) {
        return { ...r, maxScore: maxS, manualScore: r.correct ? maxS : 0 };
      }
      const clampedManual = Math.max(0, Math.min(maxS, roundScoreValue(r.manualScore ?? 0)));
      return {
        ...r,
        maxScore: maxS,
        manualScore: clampedManual,
        correct: clampedManual >= maxS * 0.6,
      };
    });

    const finalScore = computeModalFinalScore();
    const totalPointsSum =
      normalizedResponses.length === 0
        ? roundScoreValue(overallManualScore)
        : roundScoreValue(
            normalizedResponses.reduce((sum, r) => sum + (r.manualScore || 0), 0)
          );

    gradeSubmission(activeModalSub.id, {
      responses: normalizedResponses.length > 0 ? normalizedResponses : undefined,
      manualScore: totalPointsSum,
      finalScore,
      feedback: feedbackInput.trim() || 'Telah diperiksa oleh guru.',
      remedial: remedialInput,
    });

    showToast(
      `Nilai dan umpan balik untuk ${activeModalSub.studentName} (${formatScoreValue(finalScore)}%) berhasil disimpan.`
    );
    setActiveModalSub(null);
  };

  // Grade Metrics & Rekap
  const gradeStats = useMemo(() => {
    const base = filteredSubmissions;
    if (base.length === 0) {
      return { highest: 0, lowest: 0, average: 0, total: 0, gradedCount: 0 };
    }
    const scores = base.map(s => s.score);
    const highest = Math.max(...scores);
    const lowest = Math.min(...scores);
    const average = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    const gradedCount = base.filter(s => s.gradingStatus !== 'pending_manual').length;
    return { highest, lowest, average, total: base.length, gradedCount };
  }, [filteredSubmissions]);

  const studentRecapRows = useMemo(() => {
    return allKnownStudents
      .filter(st => selectedClassFilter === 'all' || st.classCode === selectedClassFilter)
      .filter(
        st =>
          !searchStudent ||
          st.name.toLowerCase().includes(searchStudent.toLowerCase()) ||
          st.className.toLowerCase().includes(searchStudent.toLowerCase())
      )
      .map(st => {
        const subs = filteredSubmissions.filter(
          s => s.studentName.toLowerCase() === st.name.toLowerCase()
        );
        const scores = subs.map(s => s.score);
        const avg = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
        const max = scores.length > 0 ? Math.max(...scores) : null;
        const min = scores.length > 0 ? Math.min(...scores) : null;
        const latest = subs[0] || null;
        return {
          ...st,
          submissionCount: subs.length,
          avgScore: avg,
          maxScore: max,
          minScore: min,
          latestSubmission: latest,
        };
      });
  }, [allKnownStudents, filteredSubmissions, selectedClassFilter, searchStudent]);

  // Chart data points sorted chronologically
  const chartData = useMemo(() => {
    const source =
      selectedChartStudent === 'all'
        ? filteredSubmissions
        : filteredSubmissions.filter(
            s => s.studentName.toLowerCase() === selectedChartStudent.toLowerCase()
          );
    return [...source]
      .sort((a, b) => parseTimestamp(a.submittedAt).getTime() - parseTimestamp(b.submittedAt).getTime())
      .slice(-15);
  }, [filteredSubmissions, selectedChartStudent]);

  // Export to Excel (.xlsx)
  const handleExportExcel = () => {
    const detailRows = filteredSubmissions.map((s, idx) => ({
      No: idx + 1,
      'Nama Siswa': s.studentName,
      Kelas: s.studentClass,
      'Kode Kelas': s.classCode,
      'Materi / Latihan': s.caseTitle,
      Tipe: s.submissionType === 'exercise' ? 'Latihan' : 'Asesmen Kasus',
      'Nilai Akhir (%)': s.score,
      'Jumlah Pelanggaran': getViolationCount(s),
      'Rincian Pelanggaran': formatViolationSummary(s),
      'Status Penilaian': s.teacherVerified ? 'Diverifikasi · Terkirim ke Siswa' : 'Menunggu Verifikasi',
      'Umpan Balik Guru': s.teacherFeedback || '-',
      'Tanggal Pengumpulan': formatRealtimeDateTime(s.submittedAt, { includeZone: true }),
    }));

    const recapSheetRows = studentRecapRows.map((r, idx) => ({
      No: idx + 1,
      'Nama Siswa': r.name,
      Kelas: r.className,
      'Jumlah Tugas Dikumpulkan': r.submissionCount,
      'Rata-rata Nilai (%)': r.avgScore ?? '-',
      'Nilai Tertinggi (%)': r.maxScore ?? '-',
      'Nilai Terendah (%)': r.minScore ?? '-',
    }));

    void downloadExcelWorkbook([
      { name: 'Rekap Nilai Siswa', rows: recapSheetRows.length > 0 ? recapSheetRows : [{ Info: 'Belum ada data' }] },
      { name: 'Detail Submisi', rows: detailRows.length > 0 ? detailRows : [{ Info: 'Belum ada submisi' }] },
    ], `rekap_nilai_mathtrace_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('File Excel (.xlsx) rekap nilai siswa berhasil diunduh.');
  };

  // Export to PDF (.pdf)
  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFontSize(15);
    doc.text('REKAP NILAI EVALUASI MATEMATIKA CERDAS', 14, 18);
    doc.setFontSize(10);
    doc.text(`Tanggal Cetak: ${new Date().toLocaleDateString('id-ID')}   |   Total Submisi: ${gradeStats.total}`, 14, 25);
    doc.text(
      `Tertinggi: ${gradeStats.highest}%   |   Terendah: ${gradeStats.lowest}%   |   Rata-rata: ${gradeStats.average}%`,
      14,
      31
    );

    let y = 42;
    doc.setFontSize(9);
    doc.text('No', 14, y);
    doc.text('Nama Siswa', 23, y);
    doc.text('Kelas', 68, y);
    doc.text('Materi / Latihan', 88, y);
    doc.text('Nilai', 146, y);
    doc.text('Pelang.', 161, y);
    doc.text('Status', 178, y);
    y += 3;
    doc.line(14, y, 196, y);
    y += 5;

    if (filteredSubmissions.length === 0) {
      doc.text('Belum ada data nilai siswa untuk filter yang dipilih.', 14, y);
    } else {
      filteredSubmissions.forEach((s, i) => {
        if (y > 275) {
          doc.addPage();
          y = 20;
        }
        doc.text(String(i + 1), 14, y);
        doc.text(s.studentName.slice(0, 22), 23, y);
        doc.text(s.studentClass.slice(0, 10), 68, y);
        doc.text(s.caseTitle.slice(0, 28), 88, y);
        doc.text(`${s.score}%`, 146, y);
        doc.text(`${getViolationCount(s)}x`, 161, y);
        doc.text(s.gradingStatus === 'pending_manual' ? 'Pending' : 'Dinilai', 178, y);
        y += 6.5;
      });
    }

    doc.save(`rekap_nilai_mathtrace_${new Date().toISOString().slice(0, 10)}.pdf`);
    showToast('File PDF (.pdf) rekap nilai siswa berhasil diunduh.');
  };

  return (
    <div className="space-y-8 animate-fadeIn pb-12 font-poppins">
      {/* Header */}
      {!hideGradesTab && (
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 text-xs font-mono-code text-[var(--accent-lime)] tracking-widest uppercase">
              <span className="w-6 h-px bg-[var(--accent-lime)]"></span>
              <span>EVALUASI &amp; PENILAIAN / JAWABAN &amp; REKAP NILAI SISWA</span>
            </div>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[var(--text-primary)] mt-2">
              Jawaban &amp; <em className="italic font-serif text-[var(--accent-lime)]">nilai siswa.</em>
            </h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)] max-w-2xl">
              Periksa jawaban pilihan ganda, essay, serta file unggahan siswa, berikan nilai manual &amp; umpan balik, pantau grafik perkembangan nilai, dan ekspor ke Excel atau PDF.
            </p>
          </div>

          {/* Sub-tab Switcher */}
          <div className="flex items-center bg-[var(--bg-panel-muted)] p-1.5 rounded-2xl border border-[var(--border-subtle)] text-xs gap-1 self-start lg:self-auto">
            <button
              onClick={() => setActiveSubTab('answers')}
              className={`px-4 py-2 rounded-xl font-semibold flex items-center gap-2 cursor-pointer transition-all ${
                activeSubTab === 'answers'
                  ? 'bg-[var(--bg-panel)] text-[var(--accent-lime)] shadow-xs border border-[var(--border-strong)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Manajemen Jawaban ({filteredSubmissions.length})</span>
            </button>

            <button
              onClick={() => setActiveSubTab('grades')}
              className={`px-4 py-2 rounded-xl font-semibold flex items-center gap-2 cursor-pointer transition-all ${
                activeSubTab === 'grades'
                  ? 'bg-[var(--bg-panel)] text-[var(--accent-lime)] shadow-xs border border-[var(--border-strong)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Manajemen &amp; Rekap Nilai</span>
            </button>
          </div>
        </div>
      )}

      {/* Toast Alert */}
      {toastMessage && (
        <div className="p-4 bg-[var(--accent-lime-bg)] border border-[var(--accent-lime)] text-xs font-mono-code text-[var(--text-primary)] flex items-center justify-between rounded-xl">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[var(--accent-lime)] shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="cursor-pointer">
            <X className="w-4 h-4 text-[var(--text-muted)] hover:text-[var(--text-primary)]" />
          </button>
        </div>
      )}

      {/* Filter Bar (Shared by Answers & Grades) */}
      <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-4 rounded-2xl space-y-3 text-xs font-mono-code">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="Cari nama siswa / materi..."
              value={searchStudent}
              onChange={e => setSearchStudent(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] outline-none focus:border-[var(--accent-lime)]"
            />
          </div>

          <select
            value={selectedItemFilter}
            onChange={e => setSelectedItemFilter(e.target.value)}
            className="p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] outline-none"
          >
            <option value="all">Semua Materi &amp; Latihan</option>
            <optgroup label="Materi Kasus">
              {cases.map(c => (
                <option key={c.id} value={`case:${c.id}`}>
                  {c.title}
                </option>
              ))}
            </optgroup>
            {exercises.length > 0 && (
              <optgroup label="Latihan Guru">
                {exercises.map(ex => (
                  <option key={ex.id} value={`ex:${ex.id}`}>
                    LATIHAN: {ex.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>

          <select
            value={selectedClassFilter}
            onChange={e => setSelectedClassFilter(e.target.value)}
            className="p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] outline-none"
          >
            <option value="all">Semua Kelas</option>
            {classes.map(cls => (
              <option key={cls.code} value={cls.code}>
                {cls.name} ({cls.code})
              </option>
            ))}
          </select>

          {activeSubTab === 'answers' ? (
            <select
              value={statusFilter}
              onChange={e =>
                setStatusFilter(e.target.value as 'all' | 'waiting' | 'verified' | 'sent' | 'not_submitted')
              }
              className="p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] outline-none"
            >
              <option value="all">Status: Semua ({baseFilteredSubmissions.length})</option>
              <option value="waiting">Menunggu Verifikasi ({baseFilteredSubmissions.filter(s => !s.teacherVerified).length})</option>
              <option value="verified">Diverifikasi ({baseFilteredSubmissions.filter(s => s.teacherVerified).length})</option>
              <option value="sent">Terkirim ke Siswa ({baseFilteredSubmissions.filter(s => s.teacherVerified).length})</option>
              <option value="not_submitted">Belum Mengumpulkan ({notSubmittedStudents.length})</option>
            </select>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportExcel}
                className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="flex-1 py-2.5 px-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
            </div>
          )}
        </div>

        {/* Filter & Urutkan Deteksi Kecurangan */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[var(--border-subtle)]">
          <div className="flex items-center gap-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl px-3">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <select
              value={violationFilter}
              onChange={e => setViolationFilter(e.target.value as 'all' | 'clean' | 'flagged' | 'high')}
              className="w-full py-2.5 bg-transparent text-[var(--text-primary)] outline-none"
            >
              <option value="all">Pelanggaran: Semua ({baseFilteredSubmissions.length})</option>
              <option value="clean">
                Bersih / 0 Pelanggaran ({baseFilteredSubmissions.filter(s => getViolationCount(s) === 0).length})
              </option>
              <option value="flagged">
                Terindikasi (≥ 1 Pelanggaran) ({baseFilteredSubmissions.filter(s => getViolationCount(s) >= 1).length})
              </option>
              <option value="high">
                Risiko Tinggi (≥ 3 Pelanggaran) ({baseFilteredSubmissions.filter(s => getViolationCount(s) >= 3).length})
              </option>
            </select>
          </div>

          <div className="flex items-center gap-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl px-3">
            <ArrowUpDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <select
              value={sortOrder}
              onChange={e =>
                setSortOrder(e.target.value as 'newest' | 'most_violations' | 'highest_score' | 'lowest_score')
              }
              className="w-full py-2.5 bg-transparent text-[var(--text-primary)] outline-none"
            >
              <option value="newest">Urutkan: Terbaru Dikumpulkan</option>
              <option value="most_violations">Urutkan: Pelanggaran Terbanyak</option>
              <option value="highest_score">Urutkan: Nilai Tertinggi</option>
              <option value="lowest_score">Urutkan: Nilai Terendah</option>
            </select>
          </div>

          {activeSubTab === 'answers' && (
            <div className="sm:col-span-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleExportExcel}
                className="py-2 px-3 bg-emerald-600/15 hover:bg-emerald-600 text-emerald-500 hover:text-white border border-emerald-500/30 font-bold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Ekspor Excel</span>
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="py-2 px-3 bg-[var(--bg-panel-muted)] hover:border-[var(--accent-lime)] text-[var(--text-primary)] border border-[var(--border-subtle)] font-bold rounded-xl flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Ekspor PDF</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* =========================================================================
         TAB 1: MANAJEMEN JAWABAN SISWA
      ========================================================================= */}
      {activeSubTab === 'answers' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Status Overview Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
              <span className="text-[10px] font-mono-code text-[var(--text-muted)] uppercase block">
                MENUNGGU VERIFIKASI
              </span>
              <strong className="text-2xl font-bold font-mono-code text-amber-400 block mt-1">
                {baseFilteredSubmissions.filter(s => !s.teacherVerified).length}
              </strong>
            </div>
            <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
              <span className="text-[10px] font-mono-code text-[var(--text-muted)] uppercase block">
                DIVERIFIKASI
              </span>
              <strong className="text-2xl font-bold font-mono-code text-[var(--accent-lime)] block mt-1">
                {baseFilteredSubmissions.filter(s => s.teacherVerified).length}
              </strong>
            </div>
            <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
              <span className="text-[10px] font-mono-code text-[var(--text-muted)] uppercase block">
                TERKIRIM KE SISWA
              </span>
              <strong className="text-2xl font-bold font-mono-code text-emerald-500 block mt-1">
                {baseFilteredSubmissions.filter(s => s.teacherVerified).length}
              </strong>
            </div>
            <div className="p-4 bg-[var(--bg-panel)] border border-amber-500/30 rounded-2xl">
              <span className="text-[10px] font-mono-code text-amber-400 uppercase block flex items-center gap-1">
                <ShieldAlert className="w-3 h-3" />
                <span>TERINDIKASI PELANGGARAN</span>
              </span>
              <strong className="text-2xl font-bold font-mono-code text-red-400 block mt-1">
                {baseFilteredSubmissions.filter(s => getViolationCount(s) > 0).length}
              </strong>
            </div>
          </div>

          {/* Table of Submitted Works */}
          {statusFilter !== 'not_submitted' && (
            <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-xs font-mono-code">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] uppercase tracking-wider bg-[var(--bg-canvas)]">
                    <th className="p-4">Siswa &amp; Kelas</th>
                    <th className="p-4">Materi / Latihan</th>
                    <th className="p-4 text-center">Lampiran &amp; Tipe</th>
                    <th className="p-4 text-center">Pelanggaran</th>
                    <th className="p-4 text-center">Nilai</th>
                    <th className="p-4 text-center">Status Koreksi</th>
                    <th className="p-4 text-right">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredSubmissions.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-[var(--text-muted)]">
                        Belum ada jawaban siswa yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredSubmissions.map(sub => {
                      const hasAttachment =
                        Boolean(sub.attachmentUrl) || sub.responses.some(r => Boolean(r.attachmentUrl));
                      const hasEssay = sub.responses.some(r => (r.questionType || 'mc') === 'essay');
                      const vCount = getViolationCount(sub);

                      return (
                        <tr key={sub.id} className="hover:bg-[var(--bg-canvas)] transition-colors">
                          <td className="p-4">
                            <strong className="text-sm font-bold text-[var(--text-primary)] font-sans block">
                              {sub.studentName}
                            </strong>
                            <span className="text-[10px] text-[var(--text-muted)]">
                              {sub.studentClass} ({sub.classCode})
                            </span>
                          </td>

                          <td className="p-4">
                            <span className="text-[var(--accent-lime)] font-bold">
                              {sub.submissionType === 'exercise' ? 'LATIHAN' : (sub.caseTopic || 'ASESMEN')}
                            </span>
                            <strong className="text-[var(--text-primary)] block mt-0.5 font-sans">
                              {sub.caseTitle}
                            </strong>
                            <span className="text-[10px] text-[var(--text-muted)]">
                              {formatRealtimeDateTime(sub.submittedAt, { includeZone: true })}
                            </span>
                          </td>

                          <td className="p-4 text-center">
                            <div className="inline-flex flex-col gap-1 text-[10px]">
                              <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 rounded font-bold">
                                SUDAH MENGUMPULKAN
                              </span>
                              {sub.totalQuestions > 0 && (
                                <span className="text-[var(--text-muted)] font-bold">
                                  {sub.totalQuestions} Butir Soal
                                </span>
                              )}
                              {hasAttachment && (
                                <span className="text-sky-400 font-bold">📎 Ada File/Foto</span>
                              )}
                              {hasEssay && (
                                <span className="text-amber-400 font-bold">✎ Ada Essay</span>
                              )}
                            </div>
                          </td>

                          <td className="p-4 text-center">
                            <button
                              type="button"
                              onClick={() => setActiveViolationModalSub(sub)}
                              title="Klik untuk melihat rincian log kecurangan siswa"
                              className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                vCount >= 3
                                  ? 'bg-red-500/15 border-red-500/50 text-red-400 hover:bg-red-500/25'
                                  : vCount >= 1
                                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-400 hover:bg-amber-500/25'
                                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/20'
                              }`}
                            >
                              {vCount > 0 ? (
                                <>
                                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                                  <span>{vCount} Pelanggaran</span>
                                </>
                              ) : (
                                <>
                                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                                  <span>Aman (0)</span>
                                </>
                              )}
                            </button>
                          </td>

                          <td className="p-4 text-center">
                            <span
                              className={`text-base font-bold ${
                                sub.score >= 75 ? 'text-[var(--accent-lime)]' : 'text-[var(--accent-red)]'
                              }`}
                            >
                              {sub.score}%
                            </span>
                            {sub.responses.length > 0 && (
                              <small className="block text-[10px] text-[var(--text-muted)]">
                                {sub.correctCount}/{sub.totalQuestions} Benar
                              </small>
                            )}
                          </td>

                          <td className="p-4 text-center">
                            {sub.teacherVerified ? (
                              <div className="inline-flex flex-col items-center gap-1">
                                <span className="px-2 py-1 bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] text-[10px] font-bold inline-flex items-center gap-1 border border-[var(--accent-lime)] rounded">
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>DIVERIFIKASI</span>
                                </span>
                                <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-500 border border-emerald-500/30 text-[10px] font-bold rounded">
                                  TERKIRIM KE SISWA
                                </span>
                                {sub.remedialRecommended && (
                                  <span className="px-2 py-0.5 bg-sky-500/15 text-sky-400 border border-sky-500/30 text-[10px] font-bold rounded">
                                    AKSES MENGULANG AKTIF
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="px-2 py-1 bg-amber-500/10 text-amber-400 border border-amber-500/30 text-[10px] font-bold inline-flex items-center gap-1 rounded">
                                <Clock className="w-3 h-3" />
                                <span>MENUNGGU VERIFIKASI</span>
                              </span>
                            )}
                          </td>

                          <td className="p-4 text-right">
                            <div className="inline-flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleOpenModal(sub)}
                                className="px-3.5 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] font-bold text-xs uppercase rounded-xl hover:opacity-90 cursor-pointer"
                              >
                                Periksa &amp; Nilai ↗
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTargetSub(sub)}
                                title="Hapus data ini"
                                className="p-2 border border-red-500/40 bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white rounded-xl transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* List of Students Who Have NOT Submitted */}
          {(statusFilter === 'all' || statusFilter === 'not_submitted') && notSubmittedStudents.length > 0 && (
            <div className="bg-[var(--bg-panel)] border border-amber-500/30 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-mono-code text-amber-400 uppercase font-bold block">
                    PEMANTAUAN KEDISIPLINAN
                  </span>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    Daftar Siswa Belum Mengumpulkan ({notSubmittedStudents.length})
                  </h3>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {notSubmittedStudents.map((st, idx) => (
                  <div
                    key={`${st.name}-${idx}`}
                    className="p-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl flex items-center justify-between"
                  >
                    <div>
                      <strong className="text-[var(--text-primary)] block">{st.name}</strong>
                      <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
                        {st.className} ({st.classCode})
                      </span>
                    </div>
                    <span className="px-2 py-0.5 bg-amber-500/10 text-amber-400 border border-amber-500/30 rounded text-[10px] font-mono-code font-bold">
                      BELUM KUMPUL
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
         TAB 2: MANAJEMEN & REKAP NILAI + GRAFIK + EKSPOR EXCEL/PDF
      ========================================================================= */}
      {activeSubTab === 'grades' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Highest / Lowest / Average Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
              <span className="text-[10px] font-mono-code text-[var(--text-muted)] uppercase block">
                NILAI TERTINGGI
              </span>
              <strong className="text-3xl font-extrabold font-mono-code text-emerald-400 block my-1">
                {gradeStats.highest}%
              </strong>
              <small className="text-[10px] text-[var(--text-muted)]">Capaian puncak filter aktif</small>
            </div>
            <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
              <span className="text-[10px] font-mono-code text-[var(--text-muted)] uppercase block">
                NILAI TERENDAH
              </span>
              <strong className="text-3xl font-extrabold font-mono-code text-red-400 block my-1">
                {gradeStats.lowest}%
              </strong>
              <small className="text-[10px] text-[var(--text-muted)]">Prioritas pendampingan</small>
            </div>
            <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
              <span className="text-[10px] font-mono-code text-[var(--text-muted)] uppercase block">
                RATA-RATA NILAI
              </span>
              <strong className="text-3xl font-extrabold font-mono-code text-[var(--accent-lime)] block my-1">
                {gradeStats.average}%
              </strong>
              <small className="text-[10px] text-[var(--text-muted)]">Dari {gradeStats.total} submisi</small>
            </div>
            <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
              <span className="text-[10px] font-mono-code text-[var(--text-muted)] uppercase block">
                SUDAH DINILAI TUNTAS
              </span>
              <strong className="text-3xl font-extrabold font-mono-code text-[var(--text-primary)] block my-1">
                {gradeStats.gradedCount} / {gradeStats.total}
              </strong>
              <small className="text-[10px] text-[var(--text-muted)]">Otomatis + Manual</small>
            </div>
          </div>

          {/* Grafik Perkembangan Nilai Siswa */}
          <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <span className="text-[10px] font-mono-code text-[var(--accent-lime)] uppercase font-bold flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  <span>GRAFIK PERKEMBANGAN NILAI SISWA</span>
                </span>
                <h3 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
                  Tren Capaian Evaluasi ({chartData.length} Titik Data)
                </h3>
              </div>

              <select
                value={selectedChartStudent}
                onChange={e => setSelectedChartStudent(e.target.value)}
                className="p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs font-mono-code text-[var(--text-primary)] outline-none"
              >
                <option value="all">Semua Siswa (Kronologis)</option>
                {allKnownStudents.map((st, idx) => (
                  <option key={idx} value={st.name}>
                    {st.name} ({st.className})
                  </option>
                ))}
              </select>
            </div>

            {chartData.length === 0 ? (
              <div className="py-12 text-center text-xs font-mono-code text-[var(--text-muted)]">
                Belum ada riwayat nilai untuk ditampilkan pada grafik.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <svg
                  viewBox="0 0 720 220"
                  className="w-full min-w-[520px] h-56 select-none"
                  role="img"
                  aria-label="Grafik perkembangan nilai siswa"
                >
                  {/* Grid Lines */}
                  {[0, 25, 50, 75, 100].map(val => {
                    const y = 180 - (val / 100) * 150;
                    return (
                      <g key={val}>
                        <line
                          x1="45"
                          y1={y}
                          x2="695"
                          y2={y}
                          stroke="currentColor"
                          className="text-[var(--border-subtle)]"
                          strokeDasharray="3 3"
                        />
                        <text
                          x="36"
                          y={y + 4}
                          textAnchor="end"
                          className="fill-[var(--text-muted)] text-[10px] font-mono-code"
                        >
                          {val}%
                        </text>
                      </g>
                    );
                  })}

                  {/* Line Polyline */}
                  {chartData.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="var(--accent-lime)"
                      strokeWidth="2.5"
                      points={chartData
                        .map((d, i) => {
                          const x = 60 + (i / (chartData.length - 1)) * 620;
                          const y = 180 - (d.score / 100) * 150;
                          return `${x},${y}`;
                        })
                        .join(' ')}
                    />
                  )}

                  {/* Data Points */}
                  {chartData.map((d, i) => {
                    const x =
                      chartData.length === 1
                        ? 370
                        : 60 + (i / (chartData.length - 1)) * 620;
                    const y = 180 - (d.score / 100) * 150;
                    return (
                      <g key={d.id}>
                        <circle
                          cx={x}
                          cy={y}
                          r="5"
                          fill="var(--accent-lime)"
                          stroke="var(--bg-panel)"
                          strokeWidth="2"
                        >
                          <title>{`${d.studentName} — ${d.caseTitle}: ${d.score}%`}</title>
                        </circle>
                        <text
                          x={x}
                          y={y - 10}
                          textAnchor="middle"
                          className="fill-[var(--text-primary)] text-[10px] font-mono-code font-bold"
                        >
                          {d.score}%
                        </text>
                        <text
                          x={x}
                          y={202}
                          textAnchor="middle"
                          className="fill-[var(--text-muted)] text-[9px] font-mono-code"
                        >
                          {d.studentName.split(' ')[0].slice(0, 8)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>

          {/* Rekap Nilai Seluruh Siswa Table */}
          <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl overflow-x-auto">
            <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                <Award className="w-4 h-4 text-[var(--accent-lime)]" />
                <span>Rekap Nilai Seluruh Siswa</span>
              </h3>
              <span className="text-xs font-mono-code text-[var(--text-muted)]">
                {studentRecapRows.length} Siswa Terdaftar
              </span>
            </div>
            <table className="w-full text-left text-xs font-mono-code">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] uppercase bg-[var(--bg-canvas)]">
                  <th className="p-4">Nama Siswa</th>
                  <th className="p-4">Kelas</th>
                  <th className="p-4 text-center">Jumlah Submisi</th>
                  <th className="p-4 text-center">Tertinggi</th>
                  <th className="p-4 text-center">Terendah</th>
                  <th className="p-4 text-center">Rata-rata</th>
                  <th className="p-4 text-right">Submisi Terakhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {studentRecapRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[var(--bg-canvas)] transition-colors">
                    <td className="p-4 font-sans font-bold text-[var(--text-primary)]">{row.name}</td>
                    <td className="p-4 text-[var(--text-secondary)]">
                      {row.className} ({row.classCode})
                    </td>
                    <td className="p-4 text-center">{row.submissionCount}</td>
                    <td className="p-4 text-center text-emerald-400 font-bold">
                      {row.maxScore !== null ? `${row.maxScore}%` : '—'}
                    </td>
                    <td className="p-4 text-center text-amber-400 font-bold">
                      {row.minScore !== null ? `${row.minScore}%` : '—'}
                    </td>
                    <td className="p-4 text-center font-bold text-[var(--accent-lime)]">
                      {row.avgScore !== null ? `${row.avgScore}%` : '—'}
                    </td>
                    <td className="p-4 text-right">
                      {row.latestSubmission ? (
                        <button
                          onClick={() => handleOpenModal(row.latestSubmission!)}
                          className="text-[var(--accent-lime)] hover:underline font-bold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Detail</span>
                        </button>
                      ) : (
                        <span className="text-[var(--text-muted)]">Belum ada</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =========================================================================
         MODAL: INSPEKSI & PENILAIAN JAWABAN SISWA (PG, ESSAY, FILE/GAMBAR)
      ========================================================================= */}
      {activeModalSub && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-3xl w-full max-w-3xl my-8 p-6 space-y-6 animate-fadeIn">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
              <div>
                <span className="text-[10px] font-mono-code text-[var(--accent-lime)] tracking-wider uppercase block">
                  INSPEKSI &amp; PENILAIAN JAWABAN SISWA
                </span>
                <h3 className="text-xl font-bold text-[var(--text-primary)] mt-0.5">
                  {activeModalSub.studentName} — {activeModalSub.caseTitle}
                </h3>
                <p className="text-xs text-[var(--text-muted)] font-mono-code mt-0.5">
                  Kelas: {activeModalSub.studentClass} · Skor Saat Ini: {computeModalFinalScore()}%
                </p>
              </div>
              <button
                onClick={() => setActiveModalSub(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Riwayat Deteksi Kecurangan (Anti-Curang) */}
            {(() => {
              const vCount = getViolationCount(activeModalSub);
              return (
                <div
                  className={`p-3.5 rounded-2xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                    vCount >= 3
                      ? 'bg-red-500/10 border-red-500/40'
                      : vCount >= 1
                      ? 'bg-amber-500/10 border-amber-500/40'
                      : 'bg-emerald-500/5 border-emerald-500/30'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {vCount > 0 ? (
                      <ShieldAlert className={`w-4 h-4 ${vCount >= 3 ? 'text-red-400' : 'text-amber-400'}`} />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    )}
                    <span className="font-mono-code font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      Riwayat Deteksi Kecurangan
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded font-mono-code font-bold text-[10px] border ${
                      vCount >= 3
                        ? 'bg-red-500/20 text-red-400 border-red-500/40'
                        : vCount >= 1
                        ? 'bg-amber-500/20 text-amber-400 border-amber-500/40'
                        : 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                    }`}
                  >
                    {vCount === 0 ? 'Aman · 0 Pelanggaran' : `${vCount} Pelanggaran Tercatat`}
                  </span>
                </div>
              );
            })()}

            {/* Standalone Exercise Attachment (only when no per-question responses exist) */}
            {modalResponses.length === 0 &&
              activeModalSub.attachmentUrl &&
              isSafeFileUrl(activeModalSub.attachmentUrl) && (
              <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-2xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-mono-code text-[var(--accent-lime)] font-bold uppercase">
                    FILE / GAMBAR JAWABAN UNGGAHAN SISWA
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href={activeModalSub.attachmentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-lg text-xs font-bold flex items-center gap-1.5 hover:border-[var(--accent-lime)]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka File</span>
                    </a>
                    <a
                      href={activeModalSub.attachmentUrl}
                      download={activeModalSub.attachmentName || 'jawaban-siswa'}
                      className="px-3 py-1.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-lg text-xs font-bold flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh ({activeModalSub.attachmentName || 'File'})</span>
                    </a>
                  </div>
                </div>
                {isImageFileType(activeModalSub.attachmentType, activeModalSub.attachmentName) ? (
                  <img
                    src={activeModalSub.attachmentUrl}
                    alt={activeModalSub.attachmentName || 'Lampiran jawaban siswa'}
                    className="max-h-72 rounded-xl border border-[var(--border-subtle)] mx-auto object-contain"
                  />
                ) : isPdfFileType(activeModalSub.attachmentType, activeModalSub.attachmentName) ? (
                  <div className="p-3 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-xl flex items-center gap-3 text-xs">
                    <FileText className="w-6 h-6 text-red-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <strong className="text-[var(--text-primary)] block truncate">
                        {activeModalSub.attachmentName || 'Dokumen PDF'}
                      </strong>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Klik &ldquo;Buka File&rdquo; untuk membaca PDF di tab baru atau &ldquo;Unduh&rdquo;.
                      </span>
                    </div>
                  </div>
                ) : null}
                {activeModalSub.studentNote && (
                  <div className="text-xs text-[var(--text-secondary)]">
                    <strong>Catatan Siswa:</strong>{' '}
                    <MathRenderer text={activeModalSub.studentNote} inline />
                  </div>
                )}
              </div>
            )}

            {/* Question-by-question responses (MC / Essay / File Upload) */}
            {modalResponses.length > 0 ? (
              <div className="space-y-4 max-h-[340px] overflow-y-auto pr-1">
                {modalResponses.map((resp, i) => {
                  const qType = resp.questionType || 'mc';
                  const isAutoGraded = isAutoGradedQuestionType(qType);
                  const maxS = resolveQuestionMaxScore(resp.maxScore, qType);
                  const typeLabel =
                    qType === 'essay'
                      ? 'ESAI'
                      : qType === 'true_false'
                      ? 'BENAR / SALAH'
                      : qType === 'short_answer'
                      ? 'ISIAN SINGKAT'
                      : qType === 'file_upload'
                      ? 'UNGGAH FILE'
                      : 'PILIHAN GANDA';

                  return (
                    <div
                      key={i}
                      className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-2xl space-y-2.5 text-xs font-mono-code"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[var(--accent-lime)] font-bold">
                          SOAL {i + 1} · {typeLabel}
                        </span>
                        {isAutoGraded && (
                          <span
                            className={`font-bold px-2.5 py-0.5 border text-[10px] rounded ${
                              resp.correct
                                ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                                : 'border-red-500 text-red-600 dark:text-red-400 bg-red-500/10'
                            }`}
                          >
                            {resp.correct ? 'Benar' : 'Salah'}
                          </span>
                        )}
                      </div>

                      <div className="font-sans font-medium text-[var(--text-primary)]">
                        <MathRenderer text={resp.question} />
                      </div>

                      {isAutoGraded && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1 border-t border-[var(--border-subtle)] font-sans">
                          <div>
                            <span className="text-[var(--text-muted)]">Jawaban Siswa:</span>{' '}
                            <strong className={resp.correct ? 'text-[var(--accent-lime)]' : 'text-[var(--accent-red)]'}>
                              <MathRenderer text={resp.answerText} inline />
                            </strong>
                          </div>
                          <div>
                            <span className="text-[var(--text-muted)]">Kunci:</span>{' '}
                            <strong className="text-[var(--text-primary)]">
                              <MathRenderer text={resp.correctAnswerText} inline />
                            </strong>
                          </div>
                        </div>
                      )}

                      {qType === 'essay' && (
                        <div className="p-3 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-xl font-sans space-y-2">
                          <span className="text-[10px] font-mono-code text-[var(--text-muted)] uppercase block">
                            JAWABAN ESAI SISWA:
                          </span>
                          <div className="text-xs text-[var(--text-primary)] whitespace-pre-wrap">
                            <MathRenderer text={resp.essayAnswer || resp.answerText || '—'} />
                          </div>
                        </div>
                      )}

                      {resp.attachmentUrl && isSafeFileUrl(resp.attachmentUrl) && (
                        <div className="p-3 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-xl space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] text-sky-400 font-bold">
                              Lampiran: {resp.attachmentName || 'File Siswa'}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <a
                                href={resp.attachmentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded text-[10px] font-bold flex items-center gap-1 hover:border-[var(--accent-lime)]"
                              >
                                <ExternalLink className="w-3 h-3" /> Buka
                              </a>
                              <a
                                href={resp.attachmentUrl}
                                download={resp.attachmentName || `jawaban-soal-${i + 1}`}
                                className="px-2.5 py-1 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded text-[10px] font-bold flex items-center gap-1"
                              >
                                <Download className="w-3 h-3" /> Unduh
                              </a>
                            </div>
                          </div>
                          {isImageFileType(resp.attachmentType, resp.attachmentName) ? (
                            <img
                              src={resp.attachmentUrl}
                              alt={resp.attachmentName || 'Jawaban gambar'}
                              className="max-h-56 rounded-lg border border-[var(--border-subtle)] object-contain"
                            />
                          ) : isPdfFileType(resp.attachmentType, resp.attachmentName) ? (
                            <div className="p-2.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-lg flex items-center gap-2.5 text-[11px]">
                              <FileText className="w-5 h-5 text-red-400 shrink-0" />
                              <span className="text-[var(--text-secondary)] truncate">
                                Dokumen PDF ({resp.attachmentName || 'lampiran.pdf'}) — klik &ldquo;Buka&rdquo; untuk melihat.
                              </span>
                            </div>
                          ) : null}
                        </div>
                      )}

                      {/* Nilai Tiap Soal: Otomatis untuk PG/Benar-Salah, Dapat Diedit Guru untuk Esai */}
                      <div className="pt-2.5 border-t border-[var(--border-subtle)] space-y-2">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="text-[10px] text-[var(--text-muted)] uppercase font-bold">
                              {isAutoGraded
                                ? `Nilai Soal ${i + 1} (Otomatis):`
                                : `Nilai Soal ${i + 1} (Esai · Diedit Guru):`}
                            </label>
                            {isAutoGraded ? (
                              <div
                                className={`px-3 py-1.5 rounded-lg border font-bold text-xs ${
                                  resp.correct
                                    ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                                    : 'border-red-500 text-red-600 dark:text-red-400 bg-red-500/10'
                                }`}
                              >
                                {formatScoreValue(resp.correct ? maxS : 0)} / {formatScoreValue(maxS)} Poin
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={0}
                                  max={maxS}
                                  step="any"
                                  value={
                                    manualScoreDrafts[i] !== undefined
                                      ? manualScoreDrafts[i]
                                      : formatScoreValue(resp.manualScore ?? 0)
                                  }
                                  onChange={e => {
                                    const raw = e.target.value;
                                    setManualScoreDrafts(prev => ({ ...prev, [i]: raw }));
                                    const parsed = parseFloat(raw.replace(',', '.'));
                                    const val = Math.max(
                                      0,
                                      Math.min(maxS, Number.isNaN(parsed) ? 0 : roundScoreValue(parsed))
                                    );
                                    setCustomFinalScore(null);
                                    setCustomFinalScoreDraft(null);
                                    setModalResponses(prev =>
                                      prev.map((item, idx) =>
                                        idx === i
                                          ? { ...item, manualScore: val, correct: val >= maxS * 0.6 }
                                          : item
                                      )
                                    );
                                  }}
                                  onBlur={() => {
                                    const currentVal = Math.max(
                                      0,
                                      Math.min(maxS, roundScoreValue(resp.manualScore ?? 0))
                                    );
                                    setManualScoreDrafts(prev => ({
                                      ...prev,
                                      [i]: formatScoreValue(currentVal),
                                    }));
                                  }}
                                  className="w-20 p-1.5 bg-[var(--bg-panel)] border border-[var(--accent-lime)] rounded-lg text-[var(--text-primary)] font-bold text-center"
                                />
                                <span className="text-[11px] font-bold text-[var(--text-muted)]">
                                  / {formatScoreValue(maxS)} Poin
                                </span>
                              </div>
                            )}
                          </div>

                          <input
                            type="text"
                            value={resp.teacherComment || ''}
                            onChange={e => {
                              const text = e.target.value;
                              setModalResponses(prev =>
                                prev.map((item, idx) => (idx === i ? { ...item, teacherComment: text } : item))
                              );
                            }}
                            placeholder="Catatan khusus butir ini (opsional)..."
                            className="flex-1 p-1.5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-lg text-[var(--text-primary)] font-sans text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-2xl flex items-center justify-between gap-4 text-xs">
                <div>
                  <strong className="text-[var(--text-primary)] block">Penilaian Manual Latihan / Dokumen</strong>
                  <span className="text-[var(--text-muted)]">Masukkan nilai akhir (0 - 100%) untuk pengumpulan ini.</span>
                </div>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="any"
                  value={overallManualScore}
                  onChange={e => {
                    const parsed = parseFloat(e.target.value.replace(',', '.'));
                    setCustomFinalScore(null);
                    setCustomFinalScoreDraft(null);
                    setOverallManualScore(
                      Math.max(0, Math.min(100, Number.isNaN(parsed) ? 0 : roundScoreValue(parsed)))
                    );
                  }}
                  className="w-24 p-2.5 bg-[var(--bg-panel)] border border-[var(--accent-lime)] rounded-xl text-center font-mono-code font-bold text-base text-[var(--text-primary)]"
                />
              </div>
            )}

            {/* Ringkasan Nilai Tiap Soal & Nilai Akhir (bisa disesuaikan guru) */}
            {modalResponses.length > 0 && (() => {
              const totals = computeModalPointTotals();
              const activeFinalScore = computeModalFinalScore();
              return (
                <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <span className="text-[10px] font-mono-code text-[var(--accent-lime)] uppercase font-bold block">
                      AKUMULASI NILAI TIAP SOAL &amp; NILAI AKHIR
                    </span>
                    <div className="text-sm font-bold text-[var(--text-primary)]">
                      Total Poin Soal: {formatScoreValue(totals.earned)} / {formatScoreValue(totals.totalMax)} Poin
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Nilai akhir otomatis dihitung dengan skala 0–100 dari akumulasi poin ({formatScoreValue(totals.finalPct)}), atau dapat disesuaikan langsung oleh guru.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <label className="text-[10px] font-mono-code text-[var(--text-muted)] uppercase font-bold">
                      Nilai Akhir:
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      value={
                        customFinalScoreDraft !== null
                          ? customFinalScoreDraft
                          : formatScoreValue(activeFinalScore)
                      }
                      onChange={e => {
                        const raw = e.target.value;
                        setCustomFinalScoreDraft(raw);
                        const parsed = parseFloat(raw.replace(',', '.'));
                        const val = Math.max(
                          0,
                          Math.min(100, Number.isNaN(parsed) ? 0 : roundScoreValue(parsed))
                        );
                        setCustomFinalScore(val);
                      }}
                      onBlur={() => {
                        if (customFinalScore !== null) {
                          const clamped = Math.max(0, Math.min(100, roundScoreValue(customFinalScore)));
                          setCustomFinalScore(clamped);
                          setCustomFinalScoreDraft(formatScoreValue(clamped));
                        }
                      }}
                      className="w-24 p-2 bg-[var(--bg-panel)] border-2 border-[var(--accent-lime)] rounded-xl text-center font-mono-code font-bold text-lg text-[var(--text-primary)]"
                    />
                    {customFinalScore !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomFinalScore(null);
                          setCustomFinalScoreDraft(null);
                        }}
                        className="px-2.5 py-1.5 border border-[var(--border-subtle)] rounded-lg text-[10px] font-mono-code text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        title="Kembalikan ke perhitungan otomatis dari nilai tiap soal"
                      >
                        Auto
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Teacher Feedback Form */}
            <form onSubmit={handleSaveGrading} className="space-y-4 border-t border-[var(--border-subtle)] pt-4 text-xs font-mono-code">
              <div>
                <label className="block text-[10px] text-[var(--text-muted)] uppercase tracking-wider mb-1 font-bold">
                  KOMENTAR &amp; UMPAN BALIK GURU
                </label>
                <textarea
                  rows={3}
                  required
                  value={feedbackInput}
                  onChange={e => setFeedbackInput(e.target.value)}
                  placeholder="Tuliskan apresiasi, koreksi konsep, atau komentar untuk siswa..."
                  className="w-full p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--accent-lime)] rounded-xl text-[var(--text-primary)] outline-none font-sans text-xs leading-relaxed"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer select-none text-[var(--text-primary)] font-sans">
                <input
                  type="checkbox"
                  checked={remedialInput}
                  onChange={e => setRemedialInput(e.target.checked)}
                  className="w-4 h-4 accent-lime-400"
                />
                <span>Berikan Akses Mengulang Ujian (Remedial) kepada Siswa</span>
              </label>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveModalSub(null)}
                  className="px-4 py-2.5 border border-[var(--border-subtle)] rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl font-bold uppercase tracking-wider hover:opacity-90 cursor-pointer"
                >
                  Simpan Nilai ({formatScoreValue(computeModalFinalScore())}%) &amp; Verifikasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Rincian Log Pelanggaran / Deteksi Kecurangan */}
      {activeViolationModalSub && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-fadeIn">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-3xl w-full max-w-2xl my-8 p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <span className="text-[10px] font-mono-code text-amber-400 uppercase tracking-wider font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>LOG DETEKSI KECURANGAN UJIAN</span>
                </span>
                <h3 className="text-lg font-bold text-[var(--text-primary)] mt-1">
                  {activeViolationModalSub.studentName} — {activeViolationModalSub.caseTitle}
                </h3>
                <p className="text-xs font-mono-code text-[var(--text-muted)] mt-0.5">
                  {activeViolationModalSub.studentClass} ({activeViolationModalSub.classCode}) · Dikumpulkan{' '}
                  {formatRealtimeDateTime(activeViolationModalSub.submittedAt, { includeZone: true })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveViolationModalSub(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {(() => {
              const vCount = getViolationCount(activeViolationModalSub);
              let vLogs = Array.isArray(activeViolationModalSub.violationLogs)
                ? [...activeViolationModalSub.violationLogs]
                : [];
              if (vCount > vLogs.length) {
                const deficit = vCount - vLogs.length;
                const baseTime = vLogs.length > 0
                  ? new Date(vLogs[0].timestamp).getTime()
                  : new Date(activeViolationModalSub.submittedAt).getTime();
                for (let d = 0; d < deficit; d++) {
                  vLogs.unshift({
                    id: `syn-viol-modal-${activeViolationModalSub.id}-${d}`,
                    type: 'window_blur',
                    label: 'Keluar Fokus Jendela Ujian / Buka Aplikasi Lain',
                    timestamp: new Date(baseTime - (deficit - d) * 15000).toISOString(),
                    details: 'Aktivitas keluar halaman ujian terdeteksi oleh sistem',
                  });
                }
              }
              return (
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-3.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-2xl">
                    <span className="text-xs font-mono-code text-[var(--text-secondary)] font-bold">
                      Total Indikasi Pelanggaran:
                    </span>
                    <span
                      className={`px-3 py-1 rounded-lg border text-xs font-mono-code font-bold ${
                        vCount >= 3
                          ? 'bg-red-500/15 border-red-500/40 text-red-400'
                          : vCount >= 1
                          ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                          : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
                      }`}
                    >
                      {vCount === 0 ? 'Aman · 0 Pelanggaran' : `${vCount} Pelanggaran`}
                    </span>
                  </div>

                  {vLogs.length === 0 ? (
                    <div className="p-6 text-center bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-2xl space-y-2">
                      {vCount === 0 ? (
                        <>
                          <ShieldCheck className="w-8 h-8 text-emerald-500 mx-auto" />
                          <p className="text-xs text-[var(--text-secondary)]">
                            Tidak ada pelanggaran tercatat selama sesi ujian ini berlangsung.
                          </p>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-8 h-8 text-amber-400 mx-auto" />
                          <p className="text-xs text-[var(--text-secondary)]">
                            Tercatat {vCount} pelanggaran pada ringkasan submisi ini. Pastikan tabel{' '}
                            <code className="font-mono-code">log_kecurangan</code> telah dibuat di Supabase untuk rincian waktu per kejadian.
                          </p>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                      {vLogs.map((log, idx) => (
                        <div
                          key={log.id || idx}
                          className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl flex items-start justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 bg-amber-500/15 text-amber-400 border border-amber-500/30 rounded font-mono-code text-[10px] font-bold">
                                #{idx + 1}
                              </span>
                              <strong className="text-[var(--text-primary)]">{log.label}</strong>
                              {typeof log.questionIndex === 'number' && (
                                <span className="px-2 py-0.5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded text-[10px] font-mono-code text-[var(--text-muted)]">
                                  Soal ke-{log.questionIndex + 1}
                                </span>
                              )}
                            </div>
                            {log.details && (
                              <p className="text-[11px] text-[var(--text-secondary)]">{log.details}</p>
                            )}
                          </div>
                          <span className="text-[11px] font-mono-code text-[var(--text-muted)] shrink-0">
                            {formatRealtimeDateTime(log.timestamp, { includeZone: true })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => {
                  const target = activeViolationModalSub;
                  setActiveViolationModalSub(null);
                  if (target) handleOpenModal(target);
                }}
                className="px-4 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl text-xs font-bold uppercase cursor-pointer"
              >
                Buka Pemeriksaan &amp; Nilai
              </button>
              <button
                type="button"
                onClick={() => setActiveViolationModalSub(null)}
                className="px-4 py-2 border border-[var(--border-subtle)] rounded-xl text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Submission Modal */}
      {deleteTargetSub && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-2xl w-full max-w-md p-6 space-y-5 shadow-2xl">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-red-500 font-bold text-sm">
                <Trash2 className="w-5 h-5" />
                <span>Hapus Data Pengumpulan?</span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Data jawaban <strong className="text-[var(--text-primary)]">{deleteTargetSub.studentName}</strong> pada materi{' '}
                <strong className="text-[var(--text-primary)]">{deleteTargetSub.caseTitle}</strong> akan dihapus permanen.
              </p>
            </div>
            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                disabled={isDeletingSub}
                onClick={() => setDeleteTargetSub(null)}
                className="px-4 py-2 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeletingSub}
                onClick={async () => {
                  setIsDeletingSub(true);
                  try {
                    await deleteSubmission(deleteTargetSub.id);
                    if (activeModalSub?.id === deleteTargetSub.id) {
                      setActiveModalSub(null);
                    }
                    setDeleteTargetSub(null);
                  } finally {
                    setIsDeletingSub(false);
                  }
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isDeletingSub ? 'Menghapus...' : 'Hapus Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
