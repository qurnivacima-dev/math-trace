import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { isSafeFileUrl } from '../lib/fileValidation';
import {
  getExamDraftAnsweredCount,
  hasMeaningfulDraftAnswer,
  loadExamDraft,
  resolveStudentDraftIdentity,
} from '../lib/examDraft';
import {
  ChartSpline,
  BookOpen,
  Binary,
  Braces,
  Calculator,
  ChartNoAxesCombined,
  CircleDivide,
  Compass,
  Dices,
  Pi,
  Radical,
  Search,
  CheckCircle2,
  ArrowUpRight,
  Lock,
  FileText,
  Download,
  Clock,
  ClipboardList,
  Sigma,
  Superscript,
  Triangle,
  Shapes,
  Variable,
  type LucideIcon,
} from 'lucide-react';

const fallbackTopicIcons: LucideIcon[] = [
  BookOpen,
  Radical,
  Pi,
  Calculator,
  CircleDivide,
  Dices,
  Compass,
  Braces,
  Variable,
  ChartNoAxesCombined,
  Binary,
  Shapes,
];

const getTopicIcon = (title: string, moduleTopic?: string): LucideIcon => {
  const topic = `${title} ${moduleTopic || ''}`.toLowerCase();

  if (/eksponen|pangkat/.test(topic)) return Superscript;
  if (/barisan|deret/.test(topic)) return Sigma;
  if (/trigonometri|sinus|cosinus|tangen|geometri|segitiga/.test(topic)) return Triangle;
  if (/kuadrat|fungsi/.test(topic)) return ChartSpline;
  return BookOpen;
};

const assignDistinctTopicIcons = (modules: Array<{ id: string; title: string; topic?: string }>) => {
  const assigned = new Map<string, LucideIcon>();
  const used = new Set<LucideIcon>();

  for (const module of modules) {
    let icon = getTopicIcon(module.title, module.topic);
    if (used.has(icon)) {
      icon = fallbackTopicIcons.find(candidate => !used.has(candidate)) || BookOpen;
    }
    used.add(icon);
    assigned.set(module.id, icon);
  }

  return assigned;
};

const getTopicTone = (title: string, moduleTopic?: string): string => {
  const topic = `${title} ${moduleTopic || ''}`.toLowerCase();

  if (/eksponen|pangkat/.test(topic)) {
    return 'bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300';
  }
  if (/barisan|deret/.test(topic)) {
    return 'bg-blue-50 text-blue-700 dark:bg-blue-400/10 dark:text-blue-300';
  }
  if (/trigonometri|sinus|cosinus|tangen|geometri|segitiga/.test(topic)) {
    return 'bg-cyan-50 text-cyan-700 dark:bg-cyan-400/10 dark:text-cyan-300';
  }
  if (/peluang|probabilitas/.test(topic)) {
    return 'bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300';
  }
  if (/data|statistika|statistik/.test(topic)) {
    return 'bg-indigo-50 text-indigo-700 dark:bg-indigo-400/10 dark:text-indigo-300';
  }
  if (/bilangan|konstanta|lingkaran|pi\b/.test(topic)) {
    return 'bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300';
  }
  if (/kuadrat|fungsi/.test(topic)) {
    return 'bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300';
  }
  return 'bg-slate-100 text-slate-700 dark:bg-slate-700/60 dark:text-slate-200';
};

export const CaseLibrary: React.FC = () => {
  const {
    cases,
    assessments,
    exercises,
    submissions,
    startAssessment,
    startExercise,
    viewSubmission,
    studentProfile,
    studentSession,
    currentUser,
    studentExamFilter,
    setStudentExamFilter,
    inProgressExamKeys,
  } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const topicIcons = React.useMemo(() => assignDistinctTopicIcons(cases), [cases]);

  const curName = studentSession ? studentSession.name : studentProfile.name;
  const studentClassCode = studentSession?.classCode || studentProfile.classCode || '12345E';
  const studentIdentity = resolveStudentDraftIdentity(currentUser, studentSession, studentProfile);

  const studentSubmissions = submissions.filter(
    s => s.studentName.toLowerCase() === curName.toLowerCase()
  );

  const isCaseLockedByTeacher = (caseId: string) => {
    const matchingAssessments = assessments.filter(
      a =>
        a.caseId === caseId &&
        (a.targetClassCodes.length === 0 || a.targetClassCodes.includes(studentClassCode))
    );
    return matchingAssessments.length > 0 && matchingAssessments.every(a => !a.isActive);
  };

  // Exercises published by teacher for this student's class (never show Drafts)
  const classExercises = exercises.filter(ex => {
    if (ex.status === 'draft') return false;
    return ex.targetClassCodes.length === 0 || ex.targetClassCodes.includes(studentClassCode);
  });

  const hasInProgressExam = (examKey: string) => {
    if (inProgressExamKeys.includes(examKey)) return true;
    return hasMeaningfulDraftAnswer(loadExamDraft(studentIdentity, examKey));
  };

  const findCaseSubmission = (c: typeof cases[number]) => {
    const qIds = new Set(c.questions.map(q => q.id));
    return studentSubmissions.find(
      s =>
        !s.exerciseId &&
        (s.caseId === c.id || qIds.has(s.caseId) || s.responses.some(r => qIds.has(r.questionId)))
    );
  };

  const visibleExercises = classExercises.filter(ex => {
    const matchesSearch =
      !searchQuery ||
      ex.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ex.description.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;

    const exSub = studentSubmissions.find(s => s.exerciseId === ex.id);
    const isCompleted = !!exSub;
    const canRetakeEx = Boolean(exSub?.teacherVerified && exSub?.remedialRecommended);
    const isInProgress = (!isCompleted || canRetakeEx) && hasInProgressExam(`ex:${ex.id}`);
    const isPastDeadline =
      ex.deadlineAt && !ex.allowLate && Date.now() > new Date(ex.deadlineAt).getTime();
    const isBeforeStart =
      ex.startAt && Date.now() < new Date(ex.startAt).getTime();
    const isAvailable =
      (!isCompleted || canRetakeEx) &&
      ex.status === 'active' &&
      !isPastDeadline &&
      !isBeforeStart;

    if (studentExamFilter === 'available') return isAvailable;
    if (studentExamFilter === 'in_progress') return isInProgress;
    if (studentExamFilter === 'completed') return isCompleted;
    return true;
  });

  const filteredCases = cases.filter(c => {
    const matchesSearch =
      !searchQuery ||
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.topic.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.desc.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.id.includes(searchQuery);
    if (!matchesSearch) return false;

    const subForCase = findCaseSubmission(c);
    const isCompleted = !!subForCase;
    const canRetake = Boolean(subForCase?.teacherVerified && subForCase?.remedialRecommended);
    const isInProgress = (!isCompleted || canRetake) && hasInProgressExam(`case:${c.id}`);
    const publishedQuestions = c.questions.filter(q => q.isPublished !== false);
    const isAvailable = (!isCompleted || canRetake) && !isCaseLockedByTeacher(c.id) && publishedQuestions.length > 0;

    if (studentExamFilter === 'completed') return isCompleted;
    if (studentExamFilter === 'in_progress') return isInProgress;
    if (studentExamFilter === 'available') return isAvailable;
    return true;
  });

  const totalAvailableCount =
    cases.filter(c => {
      const sub = findCaseSubmission(c);
      const isDoneWithoutRetake = Boolean(sub && !(sub.teacherVerified && sub.remedialRecommended));
      const hasQs = c.questions.some(q => q.isPublished !== false);
      return !isDoneWithoutRetake && !isCaseLockedByTeacher(c.id) && hasQs;
    }).length +
    classExercises.filter(ex => {
      const sub = studentSubmissions.find(s => s.exerciseId === ex.id);
      const isDoneWithoutRetake = Boolean(sub && !(sub.teacherVerified && sub.remedialRecommended));
      const isPastDeadline =
        ex.deadlineAt && !ex.allowLate && Date.now() > new Date(ex.deadlineAt).getTime();
      const isBeforeStart = ex.startAt && Date.now() < new Date(ex.startAt).getTime();
      return !isDoneWithoutRetake && ex.status === 'active' && !isPastDeadline && !isBeforeStart;
    }).length;

  const totalInProgressCount =
    cases.filter(c => {
      const sub = findCaseSubmission(c);
      const isDoneWithoutRetake = Boolean(sub && !(sub.teacherVerified && sub.remedialRecommended));
      return !isDoneWithoutRetake && hasInProgressExam(`case:${c.id}`);
    }).length +
    classExercises.filter(ex => {
      const sub = studentSubmissions.find(s => s.exerciseId === ex.id);
      const isDoneWithoutRetake = Boolean(sub && !(sub.teacherVerified && sub.remedialRecommended));
      return !isDoneWithoutRetake && hasInProgressExam(`ex:${ex.id}`);
    }).length;

  const totalCompletedCount =
    studentSubmissions.filter(s => !s.exerciseId).length +
    classExercises.filter(ex => studentSubmissions.some(s => s.exerciseId === ex.id)).length;

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Header */}
      <div>
        <div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] font-display tracking-tight">
              Ujian
            </h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)] max-w-xl">
              Daftar ujian yang dijadwalkan untukmu.
            </p>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4 text-xs font-mono-code">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            placeholder="Cari materi, latihan, atau kata kunci..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] focus:border-indigo-500 rounded-xl text-[var(--text-primary)] outline-none transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 p-1 rounded-full">
          <button
            onClick={() => setStudentExamFilter('all')}
            className={`px-3.5 py-1.5 rounded-full transition-all cursor-pointer font-medium ${
              studentExamFilter === 'all'
                ? 'bg-[#E3EEFF] dark:bg-[#1E3A8A]/40 text-[#1E3A8A] dark:text-[#93C5FD] font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Semua ({cases.length + classExercises.length})
          </button>
          <button
            onClick={() => setStudentExamFilter('available')}
            className={`px-3.5 py-1.5 rounded-full transition-all cursor-pointer font-medium ${
              studentExamFilter === 'available'
                ? 'bg-[#E3EEFF] dark:bg-[#1E3A8A]/40 text-[#1E3A8A] dark:text-[#93C5FD] font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Tersedia ({totalAvailableCount})
          </button>
          <button
            onClick={() => setStudentExamFilter('in_progress')}
            className={`px-3.5 py-1.5 rounded-full transition-all cursor-pointer font-medium ${
              studentExamFilter === 'in_progress'
                ? 'bg-[#E3EEFF] dark:bg-[#1E3A8A]/40 text-[#1E3A8A] dark:text-[#93C5FD] font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Sedang Dikerjakan ({totalInProgressCount})
          </button>
          <button
            onClick={() => setStudentExamFilter('completed')}
            className={`px-3.5 py-1.5 rounded-full transition-all cursor-pointer font-medium ${
              studentExamFilter === 'completed'
                ? 'bg-[#E3EEFF] dark:bg-[#1E3A8A]/40 text-[#1E3A8A] dark:text-[#93C5FD] font-bold shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Selesai ({totalCompletedCount})
          </button>
        </div>
      </div>

      {/* Latihan Terbit dari Guru */}
      {visibleExercises.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
            <div className="flex items-center gap-2 text-xs font-mono-code text-[var(--accent-lime)] font-bold uppercase">
              <ClipboardList className="w-4 h-4" />
              <span>LATIHAN &amp; TUGAS DARI GURU ({visibleExercises.length})</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleExercises.map(ex => {
              const exSub = studentSubmissions.find(s => s.exerciseId === ex.id);
              const isPastDeadline =
                ex.deadlineAt && !ex.allowLate && Date.now() > new Date(ex.deadlineAt).getTime();
              const isBeforeStart =
                ex.startAt && Date.now() < new Date(ex.startAt).getTime();
              const isLocked =
                ex.status === 'locked' ||
                ex.status === 'completed' ||
                Boolean(isPastDeadline) ||
                Boolean(isBeforeStart);

              return (
                <div
                  key={ex.id}
                  className={`p-5 bg-[var(--bg-panel)] border rounded-2xl flex flex-col justify-between gap-4 ${
                    isLocked ? 'border-red-500/30 opacity-85' : 'border-[var(--border-subtle)] hover:border-[var(--accent-lime)]'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono-code">
                      <span className="text-[var(--accent-lime)] font-bold uppercase">
                        {cases.find(c => c.id === ex.caseId)?.title || 'LATIHAN'} · {ex.durationMinutes} MENIT
                      </span>
                      {ex.status === 'locked' ? (
                        <span className="px-2 py-0.5 bg-red-500/15 text-red-400 border border-red-500/30 rounded font-bold flex items-center gap-1">
                          <Lock className="w-3 h-3" /> DIKUNCI GURU
                        </span>
                      ) : ex.status === 'completed' ? (
                        <span className="px-2 py-0.5 bg-sky-500/15 text-sky-400 border border-sky-500/30 rounded font-bold">
                          SELESAI / DITUTUP
                        </span>
                      ) : isPastDeadline ? (
                        <span className="px-2 py-0.5 bg-red-500/15 text-red-400 border border-red-500/30 rounded font-bold">
                          BATAS WAKTU BERAKHIR
                        </span>
                      ) : isBeforeStart ? (
                        <span className="px-2 py-0.5 bg-amber-500/15 text-amber-400 border border-amber-500/30 rounded font-bold">
                          BELUM DIBUKA
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 rounded font-bold">
                          ● AKTIF (TERBUKA)
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg font-bold text-[var(--text-primary)]">{ex.title}</h3>
                    {ex.description && (
                      <p className="text-xs text-[var(--text-secondary)]">{ex.description}</p>
                    )}

                    {ex.deadlineAt && (
                      <p className="text-[11px] font-mono-code text-[var(--text-muted)] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-amber-400" />
                        <span>Batas Kumpul: {new Date(ex.deadlineAt).toLocaleString('id-ID')}</span>
                      </p>
                    )}

                    {ex.fileName && ex.fileDataUrl && isSafeFileUrl(ex.fileDataUrl) && !isLocked && (
                      <a
                        href={ex.fileDataUrl}
                        download={ex.fileName}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] rounded-xl text-[11px] font-mono-code text-[var(--text-primary)]"
                      >
                        <FileText className="w-3.5 h-3.5 text-[var(--accent-lime)]" />
                        <span>Unduh Materi: {ex.fileName}</span>
                        <Download className="w-3 h-3" />
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-[var(--border-subtle)]">
                    {exSub && (
                      exSub.teacherVerified ? (
                        <button
                          onClick={() => viewSubmission(exSub.id)}
                          className="flex-1 py-2 px-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-mono-code font-semibold rounded-xl cursor-pointer"
                        >
                          Nilai: {exSub.score}%
                        </button>
                      ) : (
                        <span className="flex-1 py-2 px-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-muted)] text-xs font-mono-code text-center rounded-xl">
                          Menunggu Koreksi Guru
                        </span>
                      )
                    )}

                    {isLocked ? (
                      <button
                        disabled
                        className="flex-1 py-2 px-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-muted)] text-xs font-mono-code font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-not-allowed opacity-60"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Terkunci</span>
                      </button>
                    ) : exSub ? (
                      exSub.teacherVerified && exSub.remedialRecommended ? (
                        <button
                          onClick={() => startExercise(ex.id)}
                          className="flex-1 py-2 px-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs font-mono-code font-bold rounded-xl flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer"
                        >
                          <span>
                            {hasInProgressExam(`ex:${ex.id}`) ? 'Lanjutkan Ulang ↗' : 'Kerjakan Ulang ↗'}
                          </span>
                        </button>
                      ) : null
                    ) : (
                      <button
                        onClick={() => startExercise(ex.id)}
                        className="flex-1 py-2 px-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs font-mono-code font-bold rounded-xl flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer"
                      >
                        <span>
                          {hasInProgressExam(`ex:${ex.id}`) ? 'Lanjutkan Latihan ↗' : 'Kerjakan Latihan ↗'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Cases Grid */}
      {filteredCases.length === 0 && visibleExercises.length === 0 ? (
        <div className="p-12 text-center border border-[var(--border-subtle)] bg-[var(--bg-panel)] rounded-2xl">
          <p className="text-sm font-mono-code text-[var(--text-muted)]">
            {searchQuery
              ? `Tidak ada materi yang cocok dengan pencarian "${searchQuery}".`
              : studentExamFilter === 'in_progress'
              ? 'Belum ada ujian yang sedang dikerjakan saat ini.'
              : studentExamFilter === 'completed'
              ? 'Belum ada ujian yang selesai dikerjakan.'
              : 'Belum ada ujian tersedia saat ini.'}
          </p>
        </div>
      ) : filteredCases.length === 0 ? null : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredCases.map(c => {
            const publishedQuestions = c.questions.filter(q => q.isPublished !== false);
            const cQIds = new Set(c.questions.map(q => q.id));
            const submission = studentSubmissions.find(
              s =>
                !s.exerciseId &&
                (s.caseId === c.id || cQIds.has(s.caseId) || s.responses.some(r => cQIds.has(r.questionId)))
            );
            const isCompleted = !!submission;
            const isVerified = Boolean(submission?.teacherVerified);
            const canRetake = Boolean(submission?.teacherVerified && submission?.remedialRecommended);

            const matchingAssessments = assessments.filter(
              a =>
                a.caseId === c.id &&
                (a.targetClassCodes.length === 0 || a.targetClassCodes.includes(studentClassCode))
            );
            const isLockedByTeacher =
              matchingAssessments.length > 0 && matchingAssessments.every(a => !a.isActive);

            const caseDraft = loadExamDraft(studentIdentity, `case:${c.id}`);
            const caseAnsweredCount = getExamDraftAnsweredCount(caseDraft);
            const caseInProgress = (!isCompleted || canRetake) && (inProgressExamKeys.includes(`case:${c.id}`) || hasMeaningfulDraftAnswer(caseDraft));
            const TopicIcon = topicIcons.get(c.id) || getTopicIcon(c.title, c.topic);

            return (
              <div
                key={c.id}
                className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-indigo-500 rounded-2xl shadow-xs transition-all p-6 flex flex-col justify-between group relative"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 flex-1 break-words pr-1 text-xl leading-snug font-bold text-slate-900 dark:text-slate-100">
                      {c.title}
                    </h3>
                    <span
                      aria-hidden="true"
                      className={`box-border w-9 h-9 rounded-xl border border-[var(--border-subtle)] flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${getTopicTone(c.title, c.topic)}`}
                    >
                      <TopicIcon className="w-5 h-5" strokeWidth={1.8} />
                    </span>
                  </div>
                </div>

                <div className="pt-4 mt-5 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between mb-3 text-[10px] font-mono-code text-[var(--text-muted)]">
                    <span>{publishedQuestions.length} BUTIR SOAL</span>
                    <span>
                      {isLockedByTeacher ? (
                        <span className="text-red-400 font-bold flex items-center gap-1">
                          <Lock className="w-3 h-3" /> DIKUNCI
                        </span>
                      ) : isCompleted && !canRetake ? (
                        <span className="text-[var(--accent-lime)] font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{isVerified ? 'SUDAH DIKOREKSI' : 'MENUNGGU KOREKSI'}</span>
                        </span>
                      ) : caseInProgress ? (
                        <span className="text-amber-500 font-bold flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>
                            {caseAnsweredCount > 0
                              ? `TERSIMPAN (${caseAnsweredCount}/${publishedQuestions.length})`
                              : 'SEDANG DIKERJAKAN'}
                          </span>
                        </span>
                      ) : isCompleted && canRetake ? (
                        <span className="text-[var(--accent-lime)] font-bold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>AKSES MENGULANG</span>
                        </span>
                      ) : (
                        <span>BELUM DIMULAI</span>
                      )}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {isLockedByTeacher ? (
                      <button
                        disabled
                        className="w-full py-2.5 px-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-muted)] text-xs font-mono-code font-bold flex items-center justify-center gap-2 cursor-not-allowed opacity-60"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Asesmen Dikunci Guru</span>
                      </button>
                    ) : isCompleted ? (
                      isVerified ? (
                        <>
                          <button
                            onClick={() => viewSubmission(submission.id)}
                            className="flex-1 py-2 px-3 bg-[var(--bg-canvas)] hover:bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-mono-code font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <span>Nilai {submission.score}%</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                          {canRetake && (
                            <button
                              onClick={() => startAssessment(c.id)}
                              className="py-2 px-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs font-mono-code font-bold hover:opacity-90 transition-opacity cursor-pointer"
                              title="Guru memberikan akses untuk mengerjakan ulang"
                            >
                              {caseInProgress ? 'Lanjutkan ↗' : 'Ulang ↗'}
                            </button>
                          )}
                        </>
                      ) : (
                        <button
                          disabled
                          className="w-full py-2.5 px-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-muted)] text-xs font-mono-code font-bold flex items-center justify-center gap-2 cursor-not-allowed opacity-80"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>Menunggu Koreksi Guru</span>
                        </button>
                      )
                    ) : (
                      <button
                        onClick={() => startAssessment(c.id)}
                        disabled={publishedQuestions.length === 0}
                        className="w-full py-2.5 px-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs font-mono-code font-bold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <span>{caseInProgress ? 'Lanjutkan Asesmen' : 'Mulai Asesmen'}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
