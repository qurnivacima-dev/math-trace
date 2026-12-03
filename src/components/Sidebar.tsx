import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useApp, AppTab, StudentExamFilter } from '../context/AppContext';
import { 
  LayoutDashboard, 
  BookOpen, 
  FileEdit, 
  Users, 
  PieChart, 
  RotateCcw,
  School,
  GraduationCap,
  ShieldCheck,
  LogOut,
  Activity,
  ChevronDown,
  Database,
  ClipboardCheck,
  History,
  ShieldAlert,
  Menu,
  X
} from 'lucide-react';

export const Sidebar: React.FC = () => {
  const { 
    currentUser, 
    activeTab, 
    setActiveTab, 
    logout,
    resetToDefaults,
    cases,
    exercises,
    assessments,
    submissions,
    studentProfile,
    studentSession,
    studentExamFilter,
    setStudentExamFilter,
    inProgressExamKeys,
    adminPendingTeachersCount,
    adminNewSuspiciousCount,
  } = useApp();

  const [confirmReset, setConfirmReset] = useState(false);
  const [isDataMenuOpen, setIsDataMenuOpen] = useState(false);
  const [isUjianMenuOpen, setIsUjianMenuOpen] = useState(false);
  const [isPengawasanOpen, setIsPengawasanOpen] = useState(true);
  const [isAdminMobileDrawerOpen, setIsAdminMobileDrawerOpen] = useState(false);
  const dataMenuRef = useRef<HTMLDivElement | null>(null);
  const ujianMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dataMenuRef.current && !dataMenuRef.current.contains(event.target as Node)) {
        setIsDataMenuOpen(false);
      }
      if (ujianMenuRef.current && !ujianMenuRef.current.contains(event.target as Node)) {
        setIsUjianMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleNav = (tab: AppTab) => {
    setIsDataMenuOpen(false);
    setIsUjianMenuOpen(false);
    setIsAdminMobileDrawerOpen(false);
    setActiveTab(tab);
  };

  const role = currentUser?.role || 'siswa';
  const isStudentUjianRoute = activeTab === 'cases' || activeTab === 'assessment';

  // Real-time Student Counters
  const studentCounts = useMemo(() => {
    const curName = studentSession ? studentSession.name : studentProfile.name;
    const studentClassCode = studentSession?.classCode || studentProfile.classCode || '12345E';
    const studentSubs = submissions.filter(
      s => s.studentName.toLowerCase() === curName.toLowerCase()
    );

    const isCaseLocked = (caseId: string) => {
      const matchingAssessments = assessments.filter(
        a =>
          a.caseId === caseId &&
          (a.targetClassCodes.length === 0 || a.targetClassCodes.includes(studentClassCode))
      );
      return matchingAssessments.length > 0 && matchingAssessments.every(a => !a.isActive);
    };

    const classExercises = exercises.filter(
      ex =>
        ex.status !== 'draft' &&
        (ex.targetClassCodes.length === 0 || ex.targetClassCodes.includes(studentClassCode))
    );

    const findCaseSub = (c: typeof cases[number]) => {
      const qIds = new Set(c.questions.map(q => q.id));
      return studentSubs.find(
        s => !s.exerciseId && (s.caseId === c.id || qIds.has(s.caseId) || s.responses.some(r => qIds.has(r.questionId)))
      );
    };

    const availableCasesCount = cases.filter(c => {
      const sub = findCaseSub(c);
      const isDoneWithoutRetake = Boolean(sub && !(sub.teacherVerified && sub.remedialRecommended));
      const hasQs = c.questions.some(q => q.isPublished !== false);
      return !isDoneWithoutRetake && !isCaseLocked(c.id) && hasQs;
    }).length;

    const availableExercisesCount = classExercises.filter(ex => {
      const sub = studentSubs.find(s => s.exerciseId === ex.id);
      const isDoneWithoutRetake = Boolean(sub && !(sub.teacherVerified && sub.remedialRecommended));
      const isPastDeadline =
        ex.deadlineAt && !ex.allowLate && Date.now() > new Date(ex.deadlineAt).getTime();
      const isBeforeStart = ex.startAt && Date.now() < new Date(ex.startAt).getTime();
      return !isDoneWithoutRetake && ex.status === 'active' && !isPastDeadline && !isBeforeStart;
    }).length;

    const inProgressCount =
      cases.filter(
        c =>
          !findCaseSub(c) &&
          inProgressExamKeys.includes(`case:${c.id}`)
      ).length +
      classExercises.filter(
        ex =>
          !studentSubs.some(s => s.exerciseId === ex.id) &&
          inProgressExamKeys.includes(`ex:${ex.id}`)
      ).length;

    const completedCount =
      cases.filter(c => Boolean(findCaseSub(c))).length +
      classExercises.filter(ex => studentSubs.some(s => s.exerciseId === ex.id)).length;

    return {
      available: availableCasesCount + availableExercisesCount,
      inProgress: inProgressCount,
      completed: completedCount,
      historyTotal: studentSubs.length,
    };
  }, [cases, exercises, assessments, submissions, studentSession, studentProfile, inProgressExamKeys]);

  const isTeacherDashboardActive = activeTab === 'teacher_dashboard';
  const isTeacherStudentsActive =
    activeTab === 'teacher_students' || activeTab === 'class_management';
  const isTeacherBankSoalActive =
    activeTab === 'teacher_questions' || activeTab === 'teacher';
  const isTeacherDataActive = isTeacherStudentsActive || isTeacherBankSoalActive;
  const isTeacherVerifyActive =
    activeTab === 'teacher_verify' || activeTab === 'teacher_results';
  const isTeacherReportActive =
    activeTab === 'teacher_report' || activeTab === 'teacher_analytics';

  const isAdminOverviewActive = activeTab === 'admin_overview';
  const isAdminAccountsActive = activeTab === 'admin_accounts' || activeTab === 'admin_teachers';
  const isAdminClassesActive = activeTab === 'admin_classes';
  const isAdminActivityActive = activeTab === 'admin_activity';
  const isAdminSuspiciousActive = activeTab === 'admin_suspicious' || activeTab === 'admin_audit';
  const isAdminPengawasanActive = isAdminClassesActive || isAdminActivityActive || isAdminSuspiciousActive;

  const renderAdminNavContent = () => (
    <>
      <div className="px-3 py-2 text-[10px] font-mono-code text-[var(--text-muted)] tracking-wider uppercase font-semibold">
        Menu Administrator
      </div>

      {/* 1. Dashboard Admin */}
      <button
        type="button"
        onClick={() => handleNav('admin_overview')}
        className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium text-left rounded-xl transition-all cursor-pointer ${
          isAdminOverviewActive
            ? 'bg-[var(--accent-lime-bg)] text-[#5B9A0E] dark:text-[var(--accent-lime)] font-bold shadow-xs'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
        }`}
      >
        <LayoutDashboard className="w-4 h-4 shrink-0" />
        <span>Dashboard Admin</span>
      </button>

      {/* 2. Manajemen Akun */}
      <button
        type="button"
        onClick={() => handleNav('admin_accounts')}
        className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-left rounded-xl transition-all cursor-pointer ${
          isAdminAccountsActive
            ? 'bg-[var(--accent-lime-bg)] text-[#5B9A0E] dark:text-[var(--accent-lime)] font-bold shadow-xs'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Users className="w-4 h-4 shrink-0" />
          <span className="truncate">Manajemen Akun</span>
        </div>
        <span
          title="Jumlah pendaftar guru menunggu"
          className={`font-mono-code text-[10px] px-1.5 py-0.5 rounded-md tabular-nums font-bold ${
            adminPendingTeachersCount > 0
              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
              : 'bg-[var(--bg-panel-muted)] text-[var(--text-muted)] border border-[var(--border-subtle)]'
          }`}
        >
          {adminPendingTeachersCount}
        </span>
      </button>

      {/* 3. Manajemen Kelas */}
      <button
        type="button"
        onClick={() => handleNav('admin_classes')}
        className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium text-left rounded-xl transition-all cursor-pointer ${
          isAdminClassesActive
            ? 'bg-[var(--accent-lime-bg)] text-[#5B9A0E] dark:text-[var(--accent-lime)] font-bold shadow-xs'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
        }`}
      >
        <School className="w-4 h-4 shrink-0" />
        <span>Manajemen Kelas</span>
      </button>

      {/* 4. Log Aktivitas */}
      <button
        type="button"
        onClick={() => handleNav('admin_activity')}
        className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium text-left rounded-xl transition-all cursor-pointer ${
          isAdminActivityActive
            ? 'bg-[var(--accent-lime-bg)] text-[#5B9A0E] dark:text-[var(--accent-lime)] font-bold shadow-xs'
            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
        }`}
      >
        <Activity className="w-4 h-4 shrink-0" />
        <span>Log Aktivitas</span>
      </button>

    </>
  );

  const isStudentDashboardActive = activeTab === 'overview';
  const isStudentRiwayatActive = activeTab === 'report' || activeTab === 'result';

  return (
    <aside className="w-full md:w-64 bg-[var(--bg-panel)] border-b md:border-b-0 md:border-r border-[var(--border-subtle)] flex flex-col md:min-h-screen md:sticky md:top-0 md:h-screen transition-colors shadow-xs z-30">
      {/* Brand Header */}
      <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-9 shrink-0">
            <img src="/assets/mathtrace-logo.jpeg" alt="Logo MATH:TRACE" className="w-full h-full object-contain" />
          </div>
          <div>
            <div className="font-display font-extrabold text-sm tracking-widest text-[var(--text-primary)] whitespace-nowrap">
              MATH<span className="text-[var(--accent-lime)]">:TRACE</span>
            </div>
          </div>
        </div>

        {role === 'admin' && (
          <button
            type="button"
            onClick={() => setIsAdminMobileDrawerOpen(true)}
            aria-label="Buka menu navigasi admin"
            className="md:hidden p-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-muted)] text-[var(--text-primary)] cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Role Indicator Banner */}
      <div className="px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-panel-muted)] flex items-center justify-between">
        <span className="text-[10px] font-mono-code text-[var(--text-muted)] tracking-wider font-semibold">
          PERAN AKTIF:
        </span>
        <span className={`text-[10px] font-mono-code font-bold uppercase px-2 py-0.5 border flex items-center gap-1.5 ${
          role === 'admin' 
            ? 'text-purple-600 dark:text-purple-400 border-purple-500/30 bg-purple-500/10'
            : role === 'guru'
            ? 'text-sky-600 dark:text-sky-400 border-sky-500/30 bg-sky-500/10'
            : 'text-lime-700 dark:text-[var(--accent-lime)] border-lime-500/30 bg-lime-500/10'
        }`}>
          {role === 'admin' && <ShieldCheck className="w-3.5 h-3.5" />}
          {role === 'guru' && <School className="w-3.5 h-3.5" />}
          {role === 'siswa' && <GraduationCap className="w-3.5 h-3.5" />}
          <span>{role.toUpperCase()}</span>
        </span>
      </div>

      {/* Mobile Drawer for Admin */}
      {role === 'admin' && isAdminMobileDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
            onClick={() => setIsAdminMobileDrawerOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full bg-[var(--bg-panel)] border-r border-[var(--border-subtle)] flex flex-col shadow-2xl animate-fadeIn">
            <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <span className="text-xs font-mono-code font-bold uppercase tracking-wider text-[var(--text-primary)]">
                Navigasi Admin
              </span>
              <button
                type="button"
                onClick={() => setIsAdminMobileDrawerOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-panel-muted)] text-[var(--text-muted)] cursor-pointer"
                aria-label="Tutup menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {renderAdminNavContent()}
            </div>
            <div className="p-4 border-t border-[var(--border-subtle)] bg-[var(--bg-panel-muted)]">
              <button
                type="button"
                onClick={() => {
                  setIsAdminMobileDrawerOpen(false);
                  logout();
                }}
                className="w-full py-2 border border-red-500/30 bg-red-500/10 text-xs font-semibold text-red-600 dark:text-red-400 flex items-center justify-center gap-1.5 rounded-xl cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Navigation Sections */}
      <div
        className={`p-3 flex-1 flex flex-row md:flex-col gap-1 ${
          role === 'admin'
            ? 'hidden md:flex md:overflow-y-auto'
            : role === 'guru' || role === 'siswa'
            ? 'flex-wrap md:flex-nowrap overflow-visible md:overflow-y-auto'
            : 'overflow-x-auto md:overflow-y-auto'
        }`}
      >
        {/* ROLE 1: ADMIN */}
        {role === 'admin' && renderAdminNavContent()}

        {/* ROLE 2: GURU — STRICT 4-MENU STRUCTURE: Dashboard | Data ▼ | Verifikasi | Laporan */}
        {role === 'guru' && (
          <>
            <div className="hidden md:block px-3 py-2 text-[10px] font-mono-code text-[var(--text-muted)] tracking-wider uppercase font-semibold">
              Menu Utama Guru
            </div>

            {/* 1. Dashboard */}
            <button
              type="button"
              onClick={() => handleNav('teacher_dashboard')}
              className={`flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium text-left transition-all whitespace-nowrap shrink-0 md:shrink cursor-pointer ${
                isTeacherDashboardActive
                  ? 'bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold border-b-2 md:border-b-0 md:border-l-3 border-[var(--accent-lime)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
              }`}
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span>Dashboard</span>
            </button>

            {/* 2. Data ▼ (Dropdown: Siswa, Bank Soal) */}
            <div className="relative" ref={dataMenuRef}>
              <button
                type="button"
                aria-expanded={isDataMenuOpen}
                aria-haspopup="menu"
                onClick={() => setIsDataMenuOpen(prev => !prev)}
                className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-left transition-all whitespace-nowrap shrink-0 md:shrink cursor-pointer ${
                  isTeacherDataActive
                    ? 'bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold border-b-2 md:border-b-0 md:border-l-3 border-[var(--accent-lime)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Database className="w-4 h-4 shrink-0" />
                  <span>Data</span>
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                    isDataMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isDataMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 top-full mt-1.5 z-50 min-w-[190px] bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-xl shadow-lg p-1.5 space-y-1 md:static md:mt-1 md:ml-3 md:pl-2 md:min-w-0 md:rounded-none md:shadow-none md:border-0 md:border-l md:border-[var(--border-subtle)] md:bg-transparent md:p-0"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNav('teacher_students')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs text-left rounded-lg md:rounded-none transition-all cursor-pointer ${
                      isTeacherStudentsActive
                        ? 'bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold md:border-l-2 md:border-[var(--accent-lime)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>Siswa</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNav('teacher_questions')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs text-left rounded-lg md:rounded-none transition-all cursor-pointer ${
                      isTeacherBankSoalActive
                        ? 'bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold md:border-l-2 md:border-[var(--accent-lime)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
                    }`}
                  >
                    <FileEdit className="w-3.5 h-3.5 shrink-0" />
                    <span>Bank Soal</span>
                  </button>
                </div>
              )}
            </div>

            {/* 3. Verifikasi */}
            <button
              type="button"
              onClick={() => handleNav('teacher_verify')}
              className={`flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium text-left transition-all whitespace-nowrap shrink-0 md:shrink cursor-pointer ${
                isTeacherVerifyActive
                  ? 'bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold border-b-2 md:border-b-0 md:border-l-3 border-[var(--accent-lime)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
              }`}
            >
              <ClipboardCheck className="w-4 h-4 shrink-0" />
              <span>Verifikasi</span>
            </button>

            {/* 4. Laporan */}
            <button
              type="button"
              onClick={() => handleNav('teacher_report')}
              className={`flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium text-left transition-all whitespace-nowrap shrink-0 md:shrink cursor-pointer ${
                isTeacherReportActive
                  ? 'bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold border-b-2 md:border-b-0 md:border-l-3 border-[var(--accent-lime)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
              }`}
            >
              <PieChart className="w-4 h-4 shrink-0" />
              <span>Laporan</span>
            </button>
          </>
        )}

        {/* ROLE 3: SISWA — Sidebar matching Teacher layout exactly */}
        {role === 'siswa' && (
          <>
            <div className="hidden md:block px-3 py-2 text-[10px] font-mono-code text-[var(--text-muted)] tracking-wider uppercase font-semibold">
              Modul Asesmen Siswa
            </div>

            {/* 1. Dashboard */}
            <button
              type="button"
              onClick={() => handleNav('overview')}
              className={`flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium text-left transition-all whitespace-nowrap shrink-0 md:shrink cursor-pointer ${
                isStudentDashboardActive
                  ? 'bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold border-b-2 md:border-b-0 md:border-l-3 border-[var(--accent-lime)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
              }`}
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span>Dashboard</span>
            </button>

            {/* 2. Ujian ▼ (Dropdown / Accordion with Submenu & Counters) */}
            <div className="relative" ref={ujianMenuRef}>
              <div
                className={`w-full flex items-center justify-between gap-1 transition-all whitespace-nowrap shrink-0 md:shrink ${
                  isStudentUjianRoute
                    ? 'bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold border-b-2 md:border-b-0 md:border-l-3 border-[var(--accent-lime)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!isStudentUjianRoute) setStudentExamFilter('all');
                    setActiveTab('cases');
                    setIsUjianMenuOpen(false);
                  }}
                  className="flex-1 flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium text-left cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>Ujian</span>
                </button>

                <button
                  type="button"
                  aria-expanded={isUjianMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => setIsUjianMenuOpen(prev => !prev)}
                  className="px-2.5 py-2.5 cursor-pointer flex items-center justify-center"
                >
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-200 ${
                      isUjianMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>

              {isUjianMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 top-full mt-1.5 z-50 min-w-[210px] bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-xl shadow-lg p-1.5 space-y-1 md:static md:mt-1 md:ml-3 md:pl-2 md:min-w-0 md:rounded-none md:shadow-none md:border-0 md:border-l md:border-[var(--border-subtle)] md:bg-transparent md:p-0"
                >
                  {(
                    [
                      { key: 'available' as StudentExamFilter, label: 'Tersedia', count: studentCounts.available },
                      { key: 'in_progress' as StudentExamFilter, label: 'Sedang Dikerjakan', count: studentCounts.inProgress },
                      { key: 'completed' as StudentExamFilter, label: 'Selesai Dikerjakan', count: studentCounts.completed },
                    ] as const
                  ).map(sub => {
                    const isSubActive = isStudentUjianRoute && studentExamFilter === sub.key;
                    return (
                      <button
                        key={sub.key}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setStudentExamFilter(sub.key);
                          setActiveTab('cases');
                          setIsUjianMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-left rounded-lg md:rounded-none transition-all cursor-pointer ${
                          isSubActive
                            ? 'bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold md:border-l-2 md:border-[var(--accent-lime)]'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
                        }`}
                      >
                        <span className="truncate">{sub.label}</span>
                        <span className="font-mono-code text-[10px] opacity-75">({sub.count})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3. Riwayat */}
            <button
              type="button"
              onClick={() => handleNav('report')}
              className={`flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium text-left transition-all whitespace-nowrap shrink-0 md:shrink cursor-pointer ${
                isStudentRiwayatActive
                  ? 'bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold border-b-2 md:border-b-0 md:border-l-3 border-[var(--accent-lime)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]'
              }`}
            >
              <History className="w-4 h-4 shrink-0" />
              <span>Riwayat</span>
            </button>
          </>
        )}
      </div>

      {/* Sidebar Footer with Active Identity & Logout */}
      <div className="p-4 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] mt-auto hidden md:block">
        <div className="p-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] space-y-2.5">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] font-mono-code font-bold flex items-center justify-center text-xs shadow-xs">
              {role === 'admin' ? 'AD' : role === 'guru' ? 'GU' : 'SW'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[var(--text-primary)] truncate font-sans">
                {currentUser?.name || 'Pengguna'}
              </p>
              <p className="text-[10px] font-mono-code text-[var(--text-muted)] truncate">
                {role === 'siswa' 
                  ? `${currentUser?.className} (${currentUser?.classCode})` 
                  : currentUser?.email || role.toUpperCase()}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              logout();
            }}
            className="w-full py-1.5 border border-red-500/30 hover:border-red-500/80 bg-red-500/10 text-xs font-semibold text-red-600 dark:text-red-400 transition-colors flex items-center justify-center gap-1.5 cursor-pointer rounded-lg"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>

      </div>
    </aside>
  );
};
