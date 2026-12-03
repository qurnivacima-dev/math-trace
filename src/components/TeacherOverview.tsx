import React, { useMemo } from 'react';
import { useApp } from '../context/AppContext';
import {
  Users,
  Database,
  CheckSquare,
  BarChart3,
  ArrowRight,
} from 'lucide-react';

export const TeacherOverview: React.FC = () => {
  const {
    cases,
    submissions,
    classes,
    studentsList,
    exercises,
    setActiveTab,
  } = useApp();

  // Compute unique registered & joined students
  const totalStudents = useMemo(() => {
    const uniqueNames = new Set<string>();
    studentsList.forEach(s => uniqueNames.add(s.name.trim().toLowerCase()));
    classes.forEach(c => {
      (c.students || []).forEach(st => uniqueNames.add(st.name.trim().toLowerCase()));
    });
    return uniqueNames.size;
  }, [studentsList, classes]);

  const activeClassesCount = useMemo(
    () => classes.filter(c => c.isActive).length,
    [classes]
  );

  // Question Bank summary
  const allQuestions = useMemo(() => cases.flatMap(c => c.questions), [cases]);
  const totalQuestions = allQuestions.length;
  const mcCount = allQuestions.filter(q => (q.questionType || 'mc') === 'mc').length;
  const essayCount = allQuestions.filter(q => q.questionType === 'essay').length;
  const fileCount = allQuestions.filter(q => q.questionType === 'file_upload').length;
  const activeExercisesCount = exercises.filter(e => e.status === 'active').length;

  // Submissions waiting for verification / manual grading
  const pendingVerifications = useMemo(
    () => submissions.filter(s => s.gradingStatus === 'pending_manual' || !s.teacherVerified),
    [submissions]
  );

  // Average score for quick Report preview
  const avgScore = useMemo(() => {
    if (submissions.length === 0) return 0;
    return Math.round(submissions.reduce((acc, s) => acc + s.score, 0) / submissions.length);
  }, [submissions]);

  return (
    <div className="space-y-8 animate-fadeIn pb-8 font-poppins">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Jumlah Siswa */}
        <button
          type="button"
          onClick={() => setActiveTab('teacher_students')}
          className="text-left p-5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] rounded-2xl transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="font-semibold">Jumlah Siswa</span>
            <Users className="w-4 h-4 text-[var(--accent-lime)]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <strong className="text-3xl font-bold font-mono-code tabular-nums text-[var(--text-primary)]">
              {totalStudents}
            </strong>
            <span className="text-xs text-[var(--text-muted)]">Siswa</span>
          </div>
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">
              {activeClassesCount} dari {classes.length} kelas aktif
            </span>
            <span className="text-[var(--accent-lime)] font-semibold inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              Data Siswa <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>

        {/* Card 2: Jumlah Soal Bank Soal */}
        <button
          type="button"
          onClick={() => setActiveTab('teacher_questions')}
          className="text-left p-5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] rounded-2xl transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="font-semibold">Bank Soal</span>
            <Database className="w-4 h-4 text-[var(--accent-lime)]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <strong className="text-3xl font-bold font-mono-code tabular-nums text-[var(--accent-lime)]">
              {totalQuestions}
            </strong>
            <span className="text-xs text-[var(--text-muted)]">Butir Soal</span>
          </div>
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)] truncate pr-2">
              {mcCount} PG · {essayCount} Essay · {fileCount} File
            </span>
            <span className="text-[var(--accent-lime)] font-semibold inline-flex items-center gap-1 shrink-0 group-hover:translate-x-0.5 transition-transform">
              Kelola <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>

        {/* Card 3: Menunggu Verifikasi */}
        <button
          type="button"
          onClick={() => setActiveTab('teacher_verify')}
          className="text-left p-5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] rounded-2xl transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="font-semibold">Menunggu Verifikasi</span>
            <CheckSquare className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <strong className="text-3xl font-bold font-mono-code tabular-nums text-amber-500">
              {pendingVerifications.length}
            </strong>
            <span className="text-xs text-[var(--text-muted)]">Jawaban</span>
          </div>
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">
              Dari total {submissions.length} pengumpulan
            </span>
            <span className="text-[var(--accent-lime)] font-semibold inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              Verifikasi <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>

        {/* Card 4: Akses Menuju Laporan */}
        <button
          type="button"
          onClick={() => setActiveTab('teacher_report')}
          className="text-left p-5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] rounded-2xl transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
            <span className="font-semibold">Laporan Hasil Belajar</span>
            <BarChart3 className="w-4 h-4 text-[var(--accent-lime)]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <strong className="text-3xl font-bold font-mono-code tabular-nums text-[var(--text-primary)]">
              {avgScore}%
            </strong>
            <span className="text-xs text-[var(--text-muted)]">Rata-rata Nilai</span>
          </div>
          <div className="mt-3 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">
              {activeExercisesCount} latihan aktif
            </span>
            <span className="text-[var(--accent-lime)] font-semibold inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              Buka Laporan <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>
      </div>
    </div>
  );
};
