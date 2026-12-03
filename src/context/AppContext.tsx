import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  TopicCase,
  AssessmentSubmission,
  StudentProfile,
  ClassRoom,
  Question,
  ResponseItem,
  TraceQuadrant,
  AuthUser,
  AuditLog,
  StudentSession,
  AssessmentConfig,
  Exercise,
  ExerciseStatus,
  StudentAccount,
  EnrolledStudent,
  CheatingViolationLog,
  QuestionType,
  QuestionImage,
} from '../types';
import { DEFAULT_CASES, INITIAL_SUBMISSIONS, DEFAULT_CLASSES } from '../data/defaultData';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { normalizeUtcTimestamp } from '../lib/dateUtils';
import {
  login as mathtraceLogin,
  loadSiswa,
  tambahSiswa,
  editSiswa,
  nonaktifkanSiswa,
  hapusSiswa,
  loadKelas,
  loadAllKelasAdmin,
  tambahKelas,
  editKelas,
  hapusKelas,
  loadSoal,
  tambahSoal,
  editSoal,
  hapusSoal,
  simpanSoal,
  simpanJawaban,
  simpanLogKecuranganBatch,
  loadLogKecurangan,
  LogKecuranganRecord,
  hapusJawaban,
  loadRiwayat,
  loadVerifikasi,
  nilaiDanKirim,
  loadLaporan,
  loadNilaiSiswa,
  resetDataSistem,
} from '../lib/mathtraceSupabase';
import { deleteSubmissionInSupabase } from '../lib/supabaseData';
import {
  loadCustomModules,
  saveCustomModules,
  saveQuestionExtras,
  removeQuestionExtras,
  mergeQuestionWithLocalExtras,
} from '../lib/imageCompression';
import {
  clearExamDraft,
  loadActiveAssessmentView,
  resolveStudentDraftIdentity,
  saveActiveAssessmentView,
} from '../lib/examDraft';
import {
  computeGradingSummary,
  getDefaultScoreForQuestionType,
  resolveQuestionMaxScore,
  roundScoreValue,
} from '../lib/scoring';
import {
  loginGuruAdmin,
  loginSiswaUsernameSupabase,
  fetchSiswaPortalDataSupabase,
  getCurrentUserProfile,
  signOutUser,
  getModulList,
  createModul,
  updateModul,
  deleteModul,
  getSoalByModulId,
  upsertSoal,
  toggleSoalPublished,
  deleteSoal,
  getKelasList,
  createKelas,
  ensureKelasInSupabase,
  updateKelasByCode,
  deleteKelasByCode,
  getAllSiswaAccountsFromSupabase,
  createSiswaAkunSupabase,
  updateSiswaAkunSupabase,
  deleteSiswaAkunSupabase,
  createPaketWithSoal,
  getPenerbitanList,
  terbitkanUjian,
  updateStatusPenerbitan,
  getLatihanList,
  upsertLatihanSupabase,
  updateLatihanStatusSupabase,
  deleteLatihanSupabase,
  getAllSubmissionsFromSupabase,
  submitStudentResultSupabase,
  simpanPenilaianGuru,
  getLogAktivitas,
  catatLogAktivitasSupabase,
  fetchAdminAccounts,
  fetchSecurityEventsAndRules,
  fetchServerOnlineUsers,
  OnlineUserPresence,
  SecurityEventItem,
} from '../lib/api';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value?: string | null): boolean => Boolean(value && UUID_REGEX.test(value));
const generateUuid = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export type AppTab =
  | 'overview'
  | 'cases'
  | 'report'
  | 'assessment'
  | 'result'
  | 'teacher_dashboard'
  | 'teacher_students'
  | 'teacher_questions'
  | 'teacher_verify'
  | 'teacher_report'
  | 'teacher'
  | 'teacher_results'
  | 'teacher_analytics'
  | 'class_management'
  | 'admin_overview'
  | 'admin_accounts'
  | 'admin_teachers'
  | 'admin_classes'
  | 'admin_activity'
  | 'admin_suspicious'
  | 'admin_audit'
  | 'admin_backup';

export type StudentExamFilter = 'all' | 'available' | 'in_progress' | 'completed';

export interface ValidationResult {
  success: boolean;
  message?: string;
}

interface AppContextType {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
  currentUser: AuthUser | null;
  authToken: string | null;
  loginWithCredentials: (username: string, password: string, role: 'admin' | 'guru' | 'siswa') => Promise<ValidationResult>;
  loginAsStudent: (name: string, classCode: string) => Promise<ValidationResult>;
  applyDirectStudentSession: (session: { id: string; name: string; role: 'siswa'; classCode: string; className: string }) => void;
  logout: () => void;
  accessDeniedMessage: string | null;
  clearAccessDeniedMessage: () => void;
  cases: TopicCase[];
  submissions: AssessmentSubmission[];
  classes: ClassRoom[];
  auditLogs: AuditLog[];
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  navigateWithRoleCheck: (tab: AppTab) => boolean;
  studentExamFilter: StudentExamFilter;
  setStudentExamFilter: (filter: StudentExamFilter) => void;
  inProgressExamKeys: string[];
  activeCaseId: string | null;
  activeExerciseId: string | null;
  activeSubmissionId: string | null;
  startAssessment: (caseId: string) => void;
  submitAssessment: (
    caseId: string,
    responses: ResponseItem[],
    options?: {
      skipRedirect?: boolean;
      violationLogs?: CheatingViolationLog[];
      submissionRef?: string;
      syncedViolationIds?: string[];
      onSaved?: () => void;
      onError?: (err: any) => void;
    }
  ) => string;
  viewSubmission: (submissionId: string) => void;
  createModule: (payload: { title: string; classCode?: string; topic?: string; desc?: string }) => TopicCase;
  updateModule: (caseId: string, payload: { title: string; classCode?: string; topic?: string; desc?: string }) => void;
  deleteCustomModule: (caseId: string) => void;
  saveQuestion: (caseId: string, question: Omit<Question, 'id'>, existingId?: string) => void;
  duplicateQuestion: (caseId: string, questionId: string) => void;
  toggleQuestionPublished: (caseId: string, questionId: string) => void;
  bulkSaveQuestions: (newQuestions: Array<{ caseId: string; question: Omit<Question, 'id'> }>) => void;
  deleteQuestion: (caseId: string, questionId: string) => void;
  applyDefaultScoresToModule: (caseId: string) => Promise<{ updated: number; totalMax: number }>;
  applyDefaultScoresToAllModules: () => Promise<{ updatedQuestions: number; updatedSubmissions: number }>;
  assessments: AssessmentConfig[];
  saveAssessment: (config: Omit<AssessmentConfig, 'id' | 'createdAt'>) => void;
  toggleAssessmentActive: (id: string) => void;
  exercises: Exercise[];
  saveExercise: (data: Omit<Exercise, 'id' | 'createdAt' | 'updatedAt'>, existingId?: string) => Exercise;
  updateExerciseStatus: (id: string, status: ExerciseStatus) => void;
  deleteExercise: (id: string) => void;
  startExercise: (exerciseId: string) => ValidationResult;
  submitExerciseWork: (
    exerciseId: string,
    payload: {
      responses?: ResponseItem[];
      attachmentName?: string;
      attachmentType?: string;
      attachmentUrl?: string;
      attachmentPath?: string;
      studentNote?: string;
      violationLogs?: CheatingViolationLog[];
      submissionRef?: string;
      syncedViolationIds?: string[];
      skipRedirect?: boolean;
    }
  ) => ValidationResult & { submissionId?: string };
  verifySubmission: (submissionId: string, feedback: string, remedial?: boolean) => void;
  gradeSubmission: (
    submissionId: string,
    payload: {
      responses?: ResponseItem[];
      manualScore?: number;
      finalScore: number;
      feedback: string;
      remedial?: boolean;
    }
  ) => void;
  deleteSubmission: (submissionId: string) => Promise<void>;
  studentsList: StudentAccount[];
  addStudentAccount: (payload: { name: string; username: string; password: string; classCode: string }) => Promise<ValidationResult>;
  updateStudentAccount: (
    id: string,
    payload: { name: string; username: string; classCode: string; status: 'active' | 'inactive'; newPassword?: string }
  ) => Promise<ValidationResult>;
  deleteStudentAccount: (id: string) => Promise<ValidationResult>;
  addClassRoom: (newClass: ClassRoom) => void;
  toggleActiveClass: (code: string) => void;
  updateClassName: (code: string, newName: string) => void;
  deleteClassRoom: (code: string) => void;
  resetToDefaults: () => void;
  exportDatabaseJson: () => void;
  importDatabaseJson: (jsonString: string) => boolean;
  userRole: 'admin' | 'teacher' | 'student' | null;
  setUserRole: (role: 'admin' | 'teacher' | 'student') => void;
  studentSession: StudentSession | null;
  studentProfile: StudentProfile;
  updateStudentProfile: (profile: Partial<StudentProfile>) => void;
  validateAndJoinClass: (name: string, classCode: string) => ValidationResult;
  logoutStudent: () => void;
  switchRole: (role: 'admin' | 'guru' | 'siswa') => void;
  adminPendingTeachersCount: number;
  adminNewSuspiciousCount: number;
  refreshAdminCounters: () => Promise<void>;
  adminActivityFilterUser: { id?: string; name: string } | null;
  setAdminActivityFilterUser: (filter: { id?: string; name: string } | null) => void;
  navigateToAdminActivity: (userFilter?: { id?: string; name: string }) => void;
  onlineUsers: OnlineUserPresence[];
  latestHighSeverityAlert: SecurityEventItem | null;
  clearLatestHighSeverityAlert: () => void;
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  syncAllQuestionsToSupabase: () => Promise<{ total: number; success: number }>;
  isDataHydrating: boolean;
}

const STORAGE_THEME = 'mathtrace_theme_v5';
const STORAGE_IN_PROGRESS = 'mathtrace_in_progress_exams_v1';
const STORAGE_STUDENT_SESSION = 'mathtrace_student_session_v1';
const STORAGE_AUTH_TOKEN = 'mathtrace_auth_token_v1';

const AppContext = createContext<AppContextType | undefined>(undefined);

export function calculateTraceQuadrant(correct: boolean, confidence: 'sure' | 'unsure'): TraceQuadrant {
  if (correct && confidence === 'sure') return 'CC';
  if (correct && confidence === 'unsure') return 'CU';
  if (!correct && confidence === 'sure') return 'IC';
  return 'IU';
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Theme UI preference
  const [theme, setThemeState] = useState<'dark' | 'light'>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_THEME) : null;
    if (saved === 'dark' || saved === 'light') return saved;
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem(STORAGE_THEME, theme);
  }, [theme]);

  const toggleTheme = () => {
    setThemeState(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  const setTheme = (newTheme: 'dark' | 'light') => {
    setThemeState(newTheme);
  };

  // Auth & Session state
  const [authToken, setAuthToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(STORAGE_AUTH_TOKEN);
    } catch {
      return null;
    }
  });
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);

  const clearAccessDeniedMessage = () => {
    setAccessDeniedMessage(null);
  };

  // Domain states
  const [classes, setClasses] = useState<ClassRoom[]>(() => (isSupabaseConfigured ? [] : DEFAULT_CLASSES));
  const [cases, setCases] = useState<TopicCase[]>(() => {
    if (isSupabaseConfigured) return [];
    const saved = loadCustomModules();
    return saved.length > 0 ? saved : DEFAULT_CASES;
  });
  const [assessments, setAssessments] = useState<AssessmentConfig[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [studentsList, setStudentsList] = useState<StudentAccount[]>([]);
  const [submissions, setSubmissions] = useState<AssessmentSubmission[]>(INITIAL_SUBMISSIONS);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([
    {
      id: 'log-1',
      timestamp: new Date().toISOString(),
      actor: 'Sistem',
      action: 'SISTEM_TERHUBUNG',
      details: 'Lapisan data Supabase MATH:TRACE siap beroperasi dengan RLS multi-peran.'
    }
  ]);

  // Navigation tab
  const [activeTab, setActiveTabState] = useState<AppTab>('overview');
  const [studentExamFilter, setStudentExamFilter] = useState<StudentExamFilter>('all');
  const [inProgressExamKeys, setInProgressExamKeys] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_IN_PROGRESS);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [activeExerciseId, setActiveExerciseId] = useState<string | null>(null);
  const [activeSubmissionId, setActiveSubmissionId] = useState<string | null>(null);
  const [isDataHydrating, setIsDataHydrating] = useState<boolean>(isSupabaseConfigured);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast(prev => (prev?.message === message ? null : prev));
    }, 3500);
  };

  // Admin portal real-time oversight states
  const [adminPendingTeachersCount, setAdminPendingTeachersCount] = useState(0);
  const [adminNewSuspiciousCount, setAdminNewSuspiciousCount] = useState(0);
  const [adminActivityFilterUser, setAdminActivityFilterUser] = useState<{ id?: string; name: string } | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUserPresence[]>([]);
  const [latestHighSeverityAlert, setLatestHighSeverityAlert] = useState<SecurityEventItem | null>(null);
  const lastSeenHighEventIdRef = React.useRef<string | null>(null);
  const hasSyncedStudentsRef = React.useRef<boolean>(false);
  const studentsListRef = React.useRef<StudentAccount[]>([]);
  studentsListRef.current = studentsList;
  const currentUserRef = React.useRef<AuthUser | null>(null);
  currentUserRef.current = currentUser;
  const classesRef = React.useRef<ClassRoom[]>([]);
  classesRef.current = classes;
  const assessmentsRef = React.useRef<AssessmentConfig[]>([]);
  assessmentsRef.current = assessments;
  const submissionsRef = React.useRef<AssessmentSubmission[]>([]);
  submissionsRef.current = submissions;
  const activeTabRef = React.useRef<AppTab>('overview');
  activeTabRef.current = activeTab;
  const realtimeReloadTimerRef = React.useRef<number | null>(null);
  const lastFocusSyncAtRef = React.useRef<number>(0);

  const syncClassesWithStudents = (
    classRooms: ClassRoom[],
    students: StudentAccount[],
    forceSyncEmpty = hasSyncedStudentsRef.current
  ): ClassRoom[] => {
    if (!forceSyncEmpty && students.length === 0) {
      return classRooms;
    }
    const accountIds = new Set(students.map(s => s.id));
    return classRooms.map(cls => {
      const codeUpper = String(cls.code || '').toUpperCase();
      const matching = students.filter(s => String(s.classCode || '').toUpperCase() === codeUpper);
      const existingManual = (cls.students || []).filter(st => {
        if (!st) return false;
        if (st.id && (accountIds.has(st.id) || st.id.startsWith('usr_'))) {
          return false;
        }
        return true;
      });

      const merged: EnrolledStudent[] = [];
      const seenNames = new Set<string>();

      for (const s of matching) {
        const nameKey = s.name.trim().toLowerCase();
        if (nameKey && seenNames.has(nameKey)) continue;
        if (nameKey) seenNames.add(nameKey);
        merged.push({
          id: s.id,
          name: s.name,
          classCode: cls.code,
          joinedAt: s.createdAt || new Date().toISOString(),
        });
      }

      for (const st of existingManual) {
        const nameKey = st.name.trim().toLowerCase();
        if (nameKey && seenNames.has(nameKey)) continue;
        if (nameKey) seenNames.add(nameKey);
        merged.push({
          ...st,
          classCode: cls.code,
        });
      }

      return {
        ...cls,
        students: merged,
        studentCount: merged.length,
      };
    });
  };

  useEffect(() => {
    if (!hasSyncedStudentsRef.current && studentsList.length === 0) return;
    setClasses(prev => syncClassesWithStudents(prev, studentsList, hasSyncedStudentsRef.current));
  }, [studentsList]);

  const clearLatestHighSeverityAlert = () => {
    setLatestHighSeverityAlert(null);
  };

  const markExamInProgress = (examKey: string) => {
    setInProgressExamKeys(prev => {
      if (prev.includes(examKey)) return prev;
      const next = [...prev, examKey];
      try {
        localStorage.setItem(STORAGE_IN_PROGRESS, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const clearExamInProgress = (examKey: string) => {
    const identity = resolveStudentDraftIdentity(currentUserRef.current);
    clearExamDraft(identity, examKey);
    saveActiveAssessmentView(null);
    setInProgressExamKeys(prev => {
      if (!prev.includes(examKey)) return prev;
      const next = prev.filter(k => k !== examKey);
      try {
        localStorage.setItem(STORAGE_IN_PROGRESS, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const recordAudit = (actor: string, action: string, details: string, targetId?: string) => {
    const logEntry: AuditLog = {
      id: generateUuid(),
      timestamp: new Date().toISOString(),
      actor,
      action,
      details
    };
    setAuditLogs(prev => [logEntry, ...prev].slice(0, 50));
    void catatLogAktivitasSupabase({
      aktorNama: actor,
      peran: currentUserRef.current?.role || 'sistem',
      aksi: action,
      targetId: targetId || null,
      keterangan: details,
    });
  };

  // Helper to sync all database tables from Supabase into React state
  const loadAllDataFromSupabase = async () => {
    if (!isSupabaseConfigured) return;
    try {
      const activeUser = currentUserRef.current;
      if (!activeUser) {
        return;
      }

      const isGuru = activeUser.role === 'guru';
      const isAdmin = activeUser.role === 'admin';
      const isSiswa = activeUser.role === 'siswa';
      const guruScopeId = isGuru && isUuid(activeUser.id) ? activeUser.id : undefined;

      // 0. Muat langsung dari skema Supabase: kelas, users, soal, jawaban_siswa, log_kecurangan
      try {
        const [rawKelasAll, rawSiswa, rawSoalAll, rawJawabanAll, rawLogKecurangan] = await Promise.all([
          (isAdmin ? loadAllKelasAdmin() : isGuru ? loadKelas(guruScopeId) : loadKelas()).catch(() => null),
          (isSiswa ? Promise.resolve([] as Awaited<ReturnType<typeof loadSiswa>>) : loadSiswa(guruScopeId)).catch(() => null),
          loadSoal(guruScopeId).catch(() => null),
          loadVerifikasi(guruScopeId).catch(() => null),
          (!isSiswa ? loadLogKecurangan(guruScopeId) : Promise.resolve([] as LogKecuranganRecord[])).catch(() => []),
        ]);

        let hasCustomTableData = false;

        // Untuk siswa, cari kelas miliknya & guru pemilik kelas tersebut
        let studentKelasRecord = null as (NonNullable<typeof rawKelasAll>[number]) | null;
        if (isSiswa && Array.isArray(rawKelasAll)) {
          const codeUpper = String(activeUser.classCode || '').trim().toUpperCase();
          studentKelasRecord =
            rawKelasAll.find(k => String(k.kode_kelas || '').trim().toUpperCase() === codeUpper) || null;
        }

        const rawKelas = isSiswa
          ? (studentKelasRecord ? [studentKelasRecord] : [])
          : rawKelasAll;

        const rawSoal = isSiswa && Array.isArray(rawSoalAll)
          ? rawSoalAll.filter(s => {
              if (!studentKelasRecord) return false;
              if (s.kelas_id && s.kelas_id === studentKelasRecord.id) return true;
              if (!s.kelas_id && studentKelasRecord.guru_id && s.guru_id === studentKelasRecord.guru_id) return true;
              return false;
            })
          : rawSoalAll;

        const rawJawaban = isSiswa && Array.isArray(rawJawabanAll)
          ? rawJawabanAll.filter(j => j.siswa_id === activeUser.id)
          : rawJawabanAll;

        let mappedStudents: StudentAccount[] = [];
        if (Array.isArray(rawSiswa)) {
          hasCustomTableData = true;
          mappedStudents = rawSiswa.map(u => ({
            id: u.id,
            username: u.username,
            name: u.nama,
            role: 'siswa' as const,
            classCode: u.kelas?.kode_kelas || '',
            className: u.kelas?.nama_kelas || '',
            status: u.is_active ? ('active' as const) : ('inactive' as const),
            createdAt: u.created_at || new Date().toISOString(),
          }));
          hasSyncedStudentsRef.current = true;
          setStudentsList(mappedStudents);
        }

        if (Array.isArray(rawKelas)) {
          hasCustomTableData = true;
          const mappedClasses: ClassRoom[] = rawKelas.map(k => {
            const enrolled = mappedStudents
              .filter(s => s.classCode === k.kode_kelas)
              .map(s => ({
                id: s.id,
                name: s.name,
                classCode: k.kode_kelas,
                joinedAt: s.createdAt,
              }));
            return {
              id: k.id,
              code: k.kode_kelas,
              name: k.nama_kelas,
              grade: k.tingkat || 'Kelas X SMA / Fase E',
              academicYear: '2025/2026',
              isActive: k.is_active !== false,
              teacherId: k.guru_id,
              studentCount: enrolled.length,
              students: enrolled,
            };
          });
          setClasses(mappedClasses);
        }

        let loadedCasesForMapping: TopicCase[] = loadCustomModules(activeUser.id);

        if (Array.isArray(rawSoal)) {
          hasCustomTableData = true;
          const customSaved = isSiswa ? [] : loadCustomModules(activeUser.id);

          const grouped = new Map<string, Question[]>();
          rawSoal.forEach(s => {
            const key = s.judul || 'Bank Soal';
            const rawOpts = [
              s.pilihan_a || '',
              s.pilihan_b || '',
              s.pilihan_c || '',
              s.pilihan_d || '',
              s.pilihan_e || '',
            ].map(o => o.trim()).filter(Boolean);

            const validQuestionTypes: QuestionType[] = ['mc', 'true_false', 'short_answer', 'essay', 'file_upload'];
            const rawTipeLower = String(s.tipe || '').trim().toLowerCase();
            const rawTipeSoalLower = String(s.tipe_soal || '').trim().toLowerCase();
            const isDbEssayRow =
              rawTipeLower === 'essay' || rawTipeLower === 'uraian' || rawTipeLower === 'esai';
            let dbQuestionType: QuestionType =
              isDbEssayRow && (!rawTipeSoalLower || rawTipeSoalLower === 'mc')
                ? 'essay'
                : validQuestionTypes.includes(rawTipeSoalLower as QuestionType)
                ? (rawTipeSoalLower as QuestionType)
                : isDbEssayRow
                ? 'essay'
                : rawTipeLower === 'short_answer' || rawTipeLower === 'isian'
                ? 'short_answer'
                : rawTipeLower === 'file_upload' || rawTipeLower === 'upload'
                ? 'file_upload'
                : rawTipeLower === 'true_false' || rawTipeLower === 'benar_salah'
                ? 'true_false'
                : rawOpts.length === 0
                ? 'essay'
                : 'mc';

            if (dbQuestionType === 'mc' && rawOpts.length === 0) {
              dbQuestionType = 'essay';
            }

            const opts =
              dbQuestionType === 'mc'
                ? rawOpts
                : dbQuestionType === 'true_false'
                ? (rawOpts.length >= 2 ? rawOpts.slice(0, 2) : ['Benar', 'Salah'])
                : [];

            let cIdx = 0;
            if (s.jawaban_benar) {
              const jb = s.jawaban_benar.toUpperCase().trim();
              if (jb === 'A' || jb === '0') cIdx = 0;
              else if (jb === 'B' || jb === '1') cIdx = 1;
              else if (jb === 'C' || jb === '2') cIdx = 2;
              else if (jb === 'D' || jb === '3') cIdx = 3;
              else if (jb === 'E' || jb === '4') cIdx = 4;
              else {
                const f = opts.findIndex(o => o.toLowerCase() === s.jawaban_benar?.toLowerCase());
                if (f >= 0) cIdx = f;
              }
            }

            const hasDbScore = typeof s.poin === 'number' && s.poin > 0;
            const resolvedScore = hasDbScore
              ? roundScoreValue(Number(s.poin))
              : typeof (s as any).score === 'number' && (s as any).score > 0
              ? roundScoreValue(Number((s as any).score))
              : getDefaultScoreForQuestionType(dbQuestionType);

            const validDifficulties: Question['difficulty'][] = ['Mudah', 'Sedang', 'Sulit'];
            const dbDifficulty: Question['difficulty'] =
              s.kesulitan && validDifficulties.includes(s.kesulitan as Question['difficulty'])
                ? (s.kesulitan as Question['difficulty'])
                : 'Sedang';

            const dbImages: QuestionImage[] | undefined = Array.isArray(s.gambar_urls) && s.gambar_urls.length > 0
              ? s.gambar_urls
              : undefined;

            const dbAccepted: string[] | undefined = Array.isArray(s.accepted_answers) && s.accepted_answers.length > 0
              ? s.accepted_answers
              : undefined;

            const dbExplain =
              typeof s.pembahasan === 'string' && s.pembahasan.trim()
                ? s.pembahasan
                : dbQuestionType === 'essay' || dbQuestionType === 'file_upload'
                ? (s.jawaban_benar || '')
                : '';

            const baseQ: Question = {
              id: s.id,
              q: s.pertanyaan,
              opts,
              correct: cIdx,
              explain: dbExplain,
              difficulty: dbDifficulty,
              materi: s.judul,
              submateri: s.submateri || undefined,
              score: resolvedScore,
              caseId: '',
              questionType: dbQuestionType,
              acceptedAnswers: dbAccepted,
              images: dbImages,
              isPublished: s.is_active !== false,
            };

            // Data terbaru dari Supabase ALWAYS overrides cache lokal; cache lokal hanya mengisi kolom yang belum ada di DB
            const mergedQ = mergeQuestionWithLocalExtras(baseQ, {
              score: hasDbScore,
              opts: dbQuestionType === 'mc' && opts.length > 0,
              questionType: Boolean(s.tipe_soal) || rawOpts.length === 0 || rawTipeLower === 'essay',
              acceptedAnswers: Boolean(dbAccepted),
              images: Boolean(dbImages),
              difficulty: Boolean(s.kesulitan),
              isPublished: s.is_active !== undefined && s.is_active !== null,
              submateri: s.submateri !== undefined && s.submateri !== null,
            });
            if (!grouped.has(key)) grouped.set(key, []);
            grouped.get(key)!.push(mergedQ);
          });

          const mergedModulesMap = new Map<string, TopicCase>();

          // Pertahankan shell modul milik user ini saja (tanpa mewarisi soal milik guru lain)
          customSaved.forEach(mod => {
            const key = mod.title.trim().toLowerCase();
            mergedModulesMap.set(key, {
              ...mod,
              questions: [],
            });
          });

          // Isi soal dari hasil query Supabase yang sudah difilter sesuai peran/guru
          grouped.forEach((supabaseQs, groupTitle) => {
            const key = groupTitle.trim().toLowerCase();
            const existingMod = mergedModulesMap.get(key);

            if (existingMod) {
              existingMod.questions = supabaseQs.map(sq => ({
                ...sq,
                score: resolveQuestionMaxScore(sq.score, sq.questionType),
                caseId: existingMod.id,
              }));
            } else {
              const modId = generateUuid();
              mergedModulesMap.set(key, {
                id: modId,
                title: groupTitle,
                short: groupTitle.slice(0, 15),
                symbol: '∑',
                desc: `Modul evaluasi ${groupTitle}.`,
                topic: groupTitle,
                grade: 'Kelas X / Fase E',
                isCustom: true,
                questions: supabaseQs.map(q => ({
                  ...q,
                  score: resolveQuestionMaxScore(q.score, q.questionType),
                  caseId: modId,
                })),
              });
            }
          });

          const finalCases = Array.from(mergedModulesMap.values());
          // Timpa cache lokal dengan data terbaru dari Supabase agar sinkron lintas perangkat
          finalCases.forEach(mod => {
            mod.questions.forEach(q => {
              saveQuestionExtras(q.id, {
                questionType: q.questionType,
                opts: q.opts,
                acceptedAnswers: q.acceptedAnswers,
                images: q.images,
                difficulty: q.difficulty,
                isPublished: q.isPublished,
                submateri: q.submateri,
                score: q.score,
              });
            });
          });
          if (!isSiswa) {
            saveCustomModules(finalCases, activeUser.id);
          }
          loadedCasesForMapping = finalCases;
          setCases(finalCases);
        } else if (loadedCasesForMapping.length > 0 && cases.length === 0) {
          // Offline / gagal fetch fallback sementara
          setCases(loadedCasesForMapping);
        }

        if (Array.isArray(rawJawaban)) {
          hasCustomTableData = true;
          if (rawJawaban.length > 0) {
            let localRetakeMap: Record<string, boolean> = {};
            let localGradingMap: Record<string, { responses?: ResponseItem[]; finalScore?: number }> = {};
            try {
              localRetakeMap = JSON.parse(localStorage.getItem('mathtrace_retake_access_v1') || '{}') || {};
              localGradingMap = JSON.parse(localStorage.getItem('mathtrace_grading_details_v1') || '{}') || {};
            } catch {}

            const allLocalQuestions = loadedCasesForMapping.flatMap(m => m.questions || []);
            const sortedJawabanDesc = [...rawJawaban].sort(
              (a, b) =>
                new Date(normalizeUtcTimestamp(b.created_at)).getTime() -
                new Date(normalizeUtcTimestamp(a.created_at)).getTime()
            );

            type SubmissionGroup = {
              key: string;
              matchedCase: TopicCase | undefined;
              rows: typeof sortedJawabanDesc;
              seenSoalIds: Set<string>;
              anchorMs: number;
              latestCreatedAt: string;
              latestId: string;
            };

            const submissionGroups: SubmissionGroup[] = [];
            const ATTEMPT_WINDOW_MS = 5 * 60 * 1000;

            for (const j of sortedJawabanDesc) {
              const matchedCase =
                loadedCasesForMapping.find(c => (c.questions || []).some(q => q.id === j.soal_id)) ||
                loadedCasesForMapping.find(
                  c =>
                    Boolean(j.soal?.judul) &&
                    c.title.trim().toLowerCase() === String(j.soal?.judul || '').trim().toLowerCase()
                );

              const moduleKey = matchedCase
                ? matchedCase.id
                : `title:${(j.soal?.judul || j.soal_id).trim().toLowerCase()}`;
              const groupKey = `${j.siswa_id}::${moduleKey}`;
              const rowMs = new Date(normalizeUtcTimestamp(j.created_at)).getTime();

              let targetGroup = submissionGroups.find(
                g =>
                  g.key === groupKey &&
                  !g.seenSoalIds.has(j.soal_id) &&
                  (Number.isNaN(rowMs) || Number.isNaN(g.anchorMs) || Math.abs(g.anchorMs - rowMs) <= ATTEMPT_WINDOW_MS)
              );

              if (!targetGroup) {
                targetGroup = {
                  key: groupKey,
                  matchedCase,
                  rows: [],
                  seenSoalIds: new Set<string>(),
                  anchorMs: rowMs,
                  latestCreatedAt: j.created_at || new Date().toISOString(),
                  latestId: j.id,
                };
                submissionGroups.push(targetGroup);
              }

              targetGroup.rows.push(j);
              targetGroup.seenSoalIds.add(j.soal_id);
            }

            const cheatLogsList = Array.isArray(rawLogKecurangan) ? rawLogKecurangan : [];

            const mappedSubs: AssessmentSubmission[] = submissionGroups.map(group => {
              const { matchedCase, rows, latestId, latestCreatedAt } = group;
              const questionOrderMap = new Map<string, number>();
              (matchedCase?.questions || []).forEach((q, idx) => questionOrderMap.set(q.id, idx));

              const orderedRows = [...rows].sort((a, b) => {
                const idxA = questionOrderMap.get(a.soal_id);
                const idxB = questionOrderMap.get(b.soal_id);
                if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
                if (idxA !== undefined) return -1;
                if (idxB !== undefined) return 1;
                return (
                  new Date(normalizeUtcTimestamp(a.created_at)).getTime() -
                  new Date(normalizeUtcTimestamp(b.created_at)).getTime()
                );
              });

              const rowIds = orderedRows.map(r => r.id);
              const savedGrading =
                localGradingMap[latestId] ||
                rowIds.map(rid => localGradingMap[rid]).find(Boolean);

              const isAllVerified = orderedRows.every(
                j =>
                  j.status === 'diverifikasi' &&
                  (Boolean(j.dinilai_at) || Boolean(j.dinilai_oleh) || typeof j.nilai === 'number')
              );

              const hasRetakeTag = orderedRows.some(
                j => typeof j.feedback === 'string' && j.feedback.includes('[AKSES_ULANG]')
              );
              const hasLocalRetake =
                Boolean(localRetakeMap[latestId]) || rowIds.some(rid => Boolean(localRetakeMap[rid]));

              const firstFeedback = orderedRows
                .map(j =>
                  typeof j.feedback === 'string'
                    ? j.feedback.replace(/\s*\[AKSES_ULANG\]/g, '').trim()
                    : ''
                )
                .find(Boolean);

              const responseItems: ResponseItem[] = orderedRows.map(j => {
                const matchedQ =
                  matchedCase?.questions.find(q => q.id === j.soal_id) ||
                  allLocalQuestions.find(q => q.id === j.soal_id);
                const qType = matchedQ?.questionType || (j.soal?.tipe === 'essay' ? 'essay' : 'mc');
                const maxS = resolveQuestionMaxScore(matchedQ?.score ?? j.soal?.poin, qType);
                const isAutoType = qType === 'mc' || qType === 'true_false' || qType === 'short_answer';
                const savedResp =
                  savedGrading?.responses?.find(r => r.questionId === j.soal_id) ||
                  localGradingMap[j.id]?.responses?.find(r => r.questionId === j.soal_id);

                const isRowVerified =
                  j.status === 'diverifikasi' &&
                  (Boolean(j.dinilai_at) || Boolean(j.dinilai_oleh) || typeof j.nilai === 'number');

                let expectedAnswer = '';
                if (
                  matchedQ &&
                  (qType === 'mc' || qType === 'true_false') &&
                  Array.isArray(matchedQ.opts) &&
                  matchedQ.opts[matchedQ.correct] !== undefined
                ) {
                  expectedAnswer = matchedQ.opts[matchedQ.correct];
                } else if (j.soal && (j.soal.tipe === 'pg')) {
                  const dbOpts = [
                    j.soal.pilihan_a || '',
                    j.soal.pilihan_b || '',
                    j.soal.pilihan_c || '',
                    j.soal.pilihan_d || '',
                    j.soal.pilihan_e || '',
                  ].filter(Boolean);
                  const jb = String(j.soal.jawaban_benar || '').trim().toUpperCase();
                  const idxMap: Record<string, number> = { A: 0, '0': 0, B: 1, '1': 1, C: 2, '2': 2, D: 3, '3': 3, E: 4, '4': 4 };
                  if (jb in idxMap && dbOpts[idxMap[jb]] !== undefined) {
                    expectedAnswer = dbOpts[idxMap[jb]];
                  } else {
                    expectedAnswer = j.soal.jawaban_benar || '';
                  }
                } else {
                  expectedAnswer = matchedQ?.acceptedAnswers?.[0] || j.soal?.jawaban_benar || '';
                }

                const isAutoCorrect =
                  typeof j.is_benar === 'boolean'
                    ? j.is_benar
                    : isAutoType
                    ? String(j.jawaban || '').trim().toLowerCase() ===
                      String(expectedAnswer || '').trim().toLowerCase()
                    : false;

                const rescaledSavedManualScore =
                  typeof savedResp?.manualScore === 'number'
                    ? typeof savedResp?.maxScore === 'number' &&
                      savedResp.maxScore > 0 &&
                      Math.abs(savedResp.maxScore - maxS) > 0.001
                      ? roundScoreValue(
                          Math.max(0, Math.min(maxS, (savedResp.manualScore / savedResp.maxScore) * maxS))
                        )
                      : roundScoreValue(Math.max(0, Math.min(maxS, savedResp.manualScore)))
                    : undefined;

                const resolvedManualScore = isAutoType
                  ? isAutoCorrect
                    ? maxS
                    : 0
                  : typeof rescaledSavedManualScore === 'number'
                  ? rescaledSavedManualScore
                  : isRowVerified && typeof j.nilai === 'number'
                  ? roundScoreValue((Math.max(0, Math.min(100, j.nilai)) / 100) * maxS)
                  : undefined;

                const isCorrect = isAutoType
                  ? isAutoCorrect
                  : typeof resolvedManualScore === 'number'
                  ? resolvedManualScore >= maxS * 0.6
                  : Boolean(j.is_benar);

                const cleanRowFeedback =
                  typeof j.feedback === 'string'
                    ? j.feedback.replace(/\s*\[AKSES_ULANG\]/g, '').trim()
                    : '';

                return {
                  questionId: j.soal_id,
                  question: matchedQ?.q || j.soal?.pertanyaan || '',
                  questionType: qType,
                  maxScore: maxS,
                  answerIndex: 0,
                  answerText: j.jawaban || '',
                  essayAnswer: j.jawaban || '',
                  attachmentUrl: j.file_url || undefined,
                  attachmentPath: j.file_path || undefined,
                  attachmentName: j.file_name || undefined,
                  attachmentType: j.file_type || undefined,
                  correct: isCorrect,
                  confidence: 'sure',
                  correctIndex: matchedQ?.correct ?? 0,
                  correctAnswerText: expectedAnswer,
                  explanation: matchedQ?.explain || '',
                  traceQuadrant: 'CC',
                  manualScore: resolvedManualScore,
                  teacherComment: savedResp?.teacherComment ?? cleanRowFeedback ?? '',
                };
              });

              const summary = computeGradingSummary(responseItems);
              const correctCount = summary.correctCount;
              const hasPendingManual = summary.hasManualPending;
              const autoComputedScore = summary.finalPct;

              const verifiedDbScore = isAllVerified
                ? orderedRows.find(j => typeof j.nilai === 'number')?.nilai
                : undefined;

              const savedMaxTotal = Array.isArray(savedGrading?.responses)
                ? savedGrading.responses.reduce(
                    (sum, r) => sum + resolveQuestionMaxScore(r.maxScore, r.questionType),
                    0
                  )
                : null;
              const hasWeightChangedSinceLocalSave =
                savedMaxTotal !== null && Math.abs(savedMaxTotal - summary.totalMax) > 0.001;

              const resolvedScore =
                typeof savedGrading?.finalScore === 'number' && !hasWeightChangedSinceLocalSave
                  ? savedGrading.finalScore
                  : typeof verifiedDbScore === 'number'
                  ? verifiedDbScore
                  : autoComputedScore;

              const rep = orderedRows[0];
              const subCaseTitle = matchedCase?.title || rep.soal?.judul || 'Latihan Matematika';

              // Merge cheating violation logs from jawaban_siswa columns AND log_kecurangan table
              const submissionRefs = new Set(orderedRows.map(r => r.submission_ref).filter(Boolean) as string[]);
              const rowLogs: CheatingViolationLog[] = [];
              orderedRows.forEach(r => {
                if (Array.isArray(r.log_pelanggaran)) {
                  r.log_pelanggaran.forEach(item => {
                    if (item && typeof item === 'object') rowLogs.push(item);
                  });
                }
              });

              const submittedAtMs = new Date(normalizeUtcTimestamp(latestCreatedAt)).getTime();
              const matchedTableRawLogs = cheatLogsList.filter(log => {
                if (log.submission_ref && submissionRefs.has(log.submission_ref)) return true;
                if (log.siswa_id !== rep.siswa_id) return false;
                const sameModule =
                  Boolean(log.modul_judul) &&
                  log.modul_judul!.trim().toLowerCase() === subCaseTitle.trim().toLowerCase();
                if (!sameModule && !orderedRows.some(r => r.soal_id === log.soal_id)) return false;
                const logMs = new Date(normalizeUtcTimestamp(log.waktu_kejadian)).getTime();
                if (Number.isNaN(logMs) || Number.isNaN(submittedAtMs)) return sameModule;
                return logMs <= submittedAtMs + 60_000 && submittedAtMs - logMs <= 3 * 60 * 60 * 1000;
              });

              const matchedTableLogs: CheatingViolationLog[] = matchedTableRawLogs.map(log => ({
                id: log.id || `cheat-${log.waktu_kejadian}-${log.jenis_pelanggaran}`,
                type: (log.jenis_pelanggaran as CheatingViolationLog['type']) || 'other',
                label: log.label_pelanggaran || log.jenis_pelanggaran,
                timestamp: normalizeUtcTimestamp(log.waktu_kejadian),
                questionIndex: typeof log.soal_ke === 'number' ? Math.max(0, log.soal_ke - 1) : undefined,
                details: log.detail || undefined,
              }));

              // Deduplicate intelligently:
              // 1. Keep all distinct rowLogs (which are authoritatively recorded in the client session)
              // 2. Add matchedTableLogs that do not already match a rowLog by type and proximate timestamp
              const mergedViolationLogs: CheatingViolationLog[] = [...rowLogs];
              matchedTableLogs.forEach(tLog => {
                const tMs = new Date(tLog.timestamp).getTime();
                const isAlreadyPresent = mergedViolationLogs.some(rLog => {
                  if (rLog.id && tLog.id && rLog.id === tLog.id) return true;
                  const rMs = new Date(rLog.timestamp).getTime();
                  return (
                    rLog.type === tLog.type &&
                    Math.abs(rMs - tMs) < 2000 &&
                    (rLog.questionIndex === tLog.questionIndex ||
                      rLog.questionIndex === undefined ||
                      tLog.questionIndex === undefined)
                  );
                });
                if (!isAlreadyPresent) {
                  mergedViolationLogs.push(tLog);
                }
              });

              mergedViolationLogs.sort(
                (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
              );

              const maxRowCount = orderedRows.reduce(
                (maxVal, r) => Math.max(maxVal, typeof r.jumlah_pelanggaran === 'number' ? r.jumlah_pelanggaran : 0),
                0
              );
              const maxTableTotal = matchedTableRawLogs.reduce(
                (maxVal, l) => Math.max(maxVal, typeof l.total_pelanggaran === 'number' ? l.total_pelanggaran : 0),
                0
              );
              const violationCount = Math.max(mergedViolationLogs.length, maxRowCount, maxTableTotal);

              // Guarantee that mergedViolationLogs contains all violationCount records
              if (violationCount > mergedViolationLogs.length) {
                const deficit = violationCount - mergedViolationLogs.length;
                const baseTime = mergedViolationLogs.length > 0
                  ? new Date(mergedViolationLogs[0].timestamp).getTime()
                  : submittedAtMs || Date.now();
                for (let d = 0; d < deficit; d++) {
                  mergedViolationLogs.unshift({
                    id: `synthesized-violation-${latestId}-${d}`,
                    type: 'window_blur',
                    label: 'Keluar Fokus Jendela Ujian / Buka Aplikasi Lain',
                    timestamp: new Date(baseTime - (deficit - d) * 15000).toISOString(),
                    details: 'Aktivitas keluar halaman ujian terdeteksi oleh sistem',
                  });
                }
              }

              return {
                id: latestId,
                jawabanIds: rowIds,
                caseId: matchedCase?.id || rep.soal_id,
                caseTitle: subCaseTitle,
                caseTopic: matchedCase?.topic || rep.soal?.judul || 'Matematika',
                submissionType: 'case' as const,
                studentId: rep.siswa_id,
                studentName: rep.siswa?.nama || 'Siswa',
                studentClass: rep.siswa?.kelas?.nama_kelas || 'Kelas X',
                absentNumber: '01',
                classCode: rep.siswa?.kelas?.kode_kelas || '',
                score: resolvedScore,
                autoScore: autoComputedScore,
                totalQuestions: responseItems.length,
                correctCount,
                incorrectCount: Math.max(0, responseItems.length - correctCount),
                gradingStatus: !isAllVerified && hasPendingManual ? 'pending_manual' : 'graded',
                submittedAt: normalizeUtcTimestamp(latestCreatedAt),
                teacherVerified: isAllVerified,
                teacherFeedback: firstFeedback,
                remedialRecommended: isAllVerified && (hasRetakeTag || hasLocalRetake),
                violationCount,
                violationLogs: mergedViolationLogs,
                responses: responseItems,
              };
            });

            setSubmissions(mappedSubs);
          } else {
            setSubmissions([]);
          }
        }

        if (hasCustomTableData) {
          return;
        }
      } catch (err) {
        // Fallback to secondary sync
      }

      // Siswa yang login melalui RPC username+password tanpa JWT Supabase Auth
      if (activeUser?.role === 'siswa' && isUuid(activeUser.id)) {
        const portal = await fetchSiswaPortalDataSupabase(activeUser.id);
        if (portal?.success) {
          if (Array.isArray(portal.classes)) {
            setClasses(
              portal.classes.map((k: any) => ({
                id: k.id,
                code: k.code,
                name: k.name,
                grade: k.grade || 'Fase E / Kelas X',
                academicYear: '2025/2026',
                isActive: k.isActive ?? true,
                teacherId: k.teacherId,
                studentCount: 1,
              }))
            );
          }
          if (Array.isArray(portal.modules)) {
            const mappedCases: TopicCase[] = portal.modules.map((m: any) => {
              const words = String(m.title || '').split(/\s+/).filter(Boolean);
              const shortCode = words.slice(0, 2).map((w: string) => w[0]?.toUpperCase() || '').join('') || 'MT';
              return {
                id: m.id,
                title: m.title,
                short: shortCode,
                symbol: '∑',
                desc: m.desc || `Modul asesmen ${m.title}.`,
                topic: m.topic || m.title,
                grade: m.grade || 'Fase E / Kelas X',
                classCode: m.classCode || undefined,
                isCustom: true,
                questions: Array.isArray(m.questions)
                  ? m.questions.map((q: any) => {
                      const cleanOpts = Array.isArray(q.opts) ? q.opts.filter((o: any) => Boolean(String(o || '').trim())) : [];
                      const qt: QuestionType =
                        (!q.questionType || q.questionType === 'mc') && cleanOpts.length === 0
                          ? 'essay'
                          : q.questionType || 'mc';
                      return {
                        ...q,
                        questionType: qt,
                        opts: cleanOpts,
                        acceptedAnswers: Array.isArray(q.acceptedAnswers) ? q.acceptedAnswers : [],
                        images: Array.isArray(q.gambar_paths)
                          ? q.gambar_paths.map((p: string, idx: number) => ({
                              id: `img-${idx}`,
                              name: p.split('/').pop() || 'Gambar Soal',
                              dataUrl: p,
                            }))
                          : [],
                      };
                    })
                  : [],
              };
            });
            setCases(mappedCases);
          }
          if (Array.isArray(portal.assessments)) {
            setAssessments(portal.assessments);
          }
          if (Array.isArray(portal.exercises)) {
            setExercises(portal.exercises);
          }
          if (Array.isArray(portal.submissions)) {
            setSubmissions(portal.submissions);
          }
        }
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        return;
      }

      // Guru / Admin terautentikasi JWT Supabase: muat seluruh tabel secara paralel
      const [modulList, kelasList, siswaAccounts, penerbitanList, latihanList, submissionList, logs] =
        await Promise.all([
          getModulList(),
          getKelasList(),
          getAllSiswaAccountsFromSupabase(),
          getPenerbitanList(),
          getLatihanList(),
          getAllSubmissionsFromSupabase(),
          getLogAktivitas(),
        ]);

      // 1. Modul & Soal
      if (modulList && modulList.length > 0) {
        const fullCases: TopicCase[] = await Promise.all(
          modulList.map(async (m) => {
            const soalRows = await getSoalByModulId(m.id);
            const questions: Question[] = soalRows.map((s) => {
              const cleanOpts = Array.isArray(s.opsi) ? s.opsi.filter(o => Boolean(String(o || '').trim())) : [];
              const qt: QuestionType =
                (!s.tipe || s.tipe === 'mc') && cleanOpts.length === 0
                  ? 'essay'
                  : s.tipe || 'mc';
              return {
                id: s.id,
                q: s.pertanyaan,
                opts: cleanOpts,
                correct: typeof s.jawaban_benar === 'number' ? s.jawaban_benar : 0,
                explain: s.rubrik || '',
                difficulty: (s.kesulitan as any) || 'Sedang',
                materi: m.judul,
                submateri: s.topik || undefined,
                score: resolveQuestionMaxScore(s.poin, qt),
                caseId: m.id,
                questionType: qt,
                acceptedAnswers: s.accepted_answers || [],
                attachmentName: s.attachment_name || undefined,
                attachmentType: s.attachment_type || undefined,
                attachmentUrl: s.attachment_url || undefined,
                images: s.gambar_paths.map((p, idx) => ({
                  id: `img-${idx}`,
                  name: p.split('/').pop() || 'Gambar Soal',
                  dataUrl: p,
                })),
                isPublished: s.is_published !== false,
              };
            });

            const words = m.judul.split(/\s+/).filter(Boolean);
            const shortCode = words.slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('') || 'MT';

            return {
              id: m.id,
              title: m.judul,
              short: shortCode,
              symbol: '∑',
              desc: m.deskripsi || `Modul asesmen ${m.judul}.`,
              topic: m.topik || m.judul,
              grade: m.kelas || 'Fase E / Kelas X',
              classCode: m.class_code || undefined,
              isCustom: true,
              questions,
            };
          })
        );
        setCases(fullCases);
      } else {
        const customSaved = loadCustomModules();
        if (customSaved.length > 0) {
          setCases(customSaved);
        } else {
          setCases(DEFAULT_CASES);
        }
      }

      // 2. Siswa & Kelas
      if (Array.isArray(siswaAccounts)) {
        hasSyncedStudentsRef.current = true;
        setStudentsList(siswaAccounts);
      }

      if (Array.isArray(kelasList)) {
        const mappedClasses: ClassRoom[] = kelasList.map((k) => ({
          id: k.id,
          code: k.kode_kelas,
          name: k.nama,
          grade: k.tingkat,
          academicYear: '2025/2026',
          isActive: k.pendaftaran_dibuka,
          teacherId: k.guru_id,
          studentCount: k.student_count || 0,
        }));
        setClasses(syncClassesWithStudents(mappedClasses, siswaAccounts || studentsListRef.current, true));
      }

      // 3. Jadwal Ujian (Penerbitan)
      if (penerbitanList) {
        const mappedAssessments: AssessmentConfig[] = penerbitanList.map((p) => {
          const qIds = Array.isArray(p.paket?.paket_soal)
            ? [...p.paket!.paket_soal].sort((a, b) => a.urutan - b.urutan).map((ps) => ps.soal_id)
            : [];
          return {
            id: p.id,
            title: p.judul || p.paket?.judul || 'Ujian Terjadwal',
            caseId: p.paket?.modul_id || p.paket_id,
            targetClassCodes: [p.kelas?.kode_kelas || p.kelas_id || ''],
            durationMinutes: p.durasi_menit,
            passingScore: p.paket?.nilai_kkm ?? 75,
            feedbackDisclosure: p.tampilkan_pembahasan ? 'immediate' : 'after_deadline',
            isActive: p.status === 'terbit',
            createdAt: p.created_at,
            startAt: p.mulai,
            deadlineAt: p.selesai || undefined,
            shuffleQuestions: p.paket?.acak_soal ?? false,
            totalQuestions: qIds.length,
            questionIds: qIds,
          };
        });
        setAssessments(mappedAssessments);
      }

      // 4. Latihan
      if (latihanList) {
        setExercises(latihanList);
      }

      // 5. Pengumpulan & Penilaian
      if (submissionList) {
        setSubmissions(submissionList);
      }

      // 6. Log Aktivitas
      if (logs && logs.length > 0) {
        setAuditLogs(
          logs.map((l) => ({
            id: l.id,
            timestamp: l.waktu,
            actor: l.aktor_nama || l.aktor_id || 'Sistem',
            action: l.aksi,
            details: l.keterangan || '',
          }))
        );
      }
    } catch (err) {
      console.warn('Gagal sinkronisasi data Supabase, menggunakan data yang tersedia.', err);
    } finally {
      if (currentUserRef.current) {
        setIsDataHydrating(false);
      }
    }
  };

  const scheduleSupabaseReload = () => {
    if (realtimeReloadTimerRef.current) {
      window.clearTimeout(realtimeReloadTimerRef.current);
    }
    realtimeReloadTimerRef.current = window.setTimeout(() => {
      void loadAllDataFromSupabase();
    }, 220);
  };

  // Restore authenticated session on mount & subscribe to Supabase Realtime
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    // Check active Supabase Auth session (Guru / Admin), saved student session, or direct 'user' sessionStorage
    try {
      const savedToken = sessionStorage.getItem(STORAGE_AUTH_TOKEN);
      if (savedToken) setAuthToken(savedToken);
    } catch {}
    let restoredFromUserStorage = false;
    try {
      const rawUser = sessionStorage.getItem('user');
      if (rawUser) {
        const u = JSON.parse(rawUser);
        if (u && u.role && (u.id || u.username)) {
          const authUser: AuthUser = {
            id: u.id || `usr_${u.username}`,
            name: u.nama || u.name || u.username,
            role: u.role,
            username: u.username,
            email: u.email,
            classCode: u.kelas?.kode_kelas || u.classCode,
            className: u.kelas?.nama_kelas || u.className,
          };
          currentUserRef.current = authUser;
          setCurrentUser(authUser);
          restoredFromUserStorage = true;
          if (authUser.role === 'siswa') {
            const savedView = loadActiveAssessmentView(authUser.id);
            if (savedView) {
              setActiveCaseId(savedView.activeCaseId);
              setActiveExerciseId(savedView.activeExerciseId);
              setActiveTabState('assessment');
            }
          }
        }
      }
    } catch {}

    void loadAllDataFromSupabase();

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        getCurrentUserProfile().then((profile) => {
          if (profile && profile.status === 'aktif') {
            const user: AuthUser = {
              id: profile.id,
              name: profile.nama,
              role: profile.role,
              username: profile.username || undefined,
              email: profile.email || undefined,
            };
            setCurrentUser(user);
          }
        });
      } else if (!restoredFromUserStorage) {
        try {
          const rawSaved = sessionStorage.getItem(STORAGE_STUDENT_SESSION);
          if (rawSaved) {
            const saved = JSON.parse(rawSaved) as AuthUser;
            if (saved?.role === 'siswa' && isUuid(saved.id)) {
              void fetchSiswaPortalDataSupabase(saved.id).then((portal) => {
                if (portal?.success) {
                  currentUserRef.current = saved;
                  setCurrentUser(saved);
                  const savedView = loadActiveAssessmentView(saved.id);
                  if (savedView) {
                    setActiveCaseId(savedView.activeCaseId);
                    setActiveExerciseId(savedView.activeExerciseId);
                    setActiveTabState('assessment');
                  }
                } else {
                  sessionStorage.removeItem(STORAGE_STUDENT_SESSION);
                }
              });
            }
          }
        } catch {}
      }
    });

    // Subscribe ke seluruh tabel domain secara Realtime
    const channel = supabase
      .channel('mathtrace_realtime_sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, () => {
        scheduleSupabaseReload();
        if (currentUserRef.current?.role === 'admin') {
          void refreshAdminCounters();
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kelas' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'soal' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jawaban_siswa' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'log_kecurangan' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'nilai' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'modul' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'siswa' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'paket_asesmen' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'paket_soal' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'penerbitan' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'latihan' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pengerjaan' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'penilaian' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'log_aktivitas' }, scheduleSupabaseReload)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
        const active = currentUserRef.current;
        if (active && payload.new?.id === active.id) {
          if (payload.new.status !== 'aktif') {
            logout();
            setAccessDeniedMessage(
              payload.new.status === 'nonaktif'
                ? `Akun Anda telah dinonaktifkan oleh administrator: ${payload.new.alasan_status || 'Hubungi admin'}`
                : 'Status akun Anda saat ini tidak lagi aktif.'
            );
          }
        }
        if (active?.role === 'admin') {
          void refreshAdminCounters();
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'peristiwa_keamanan' }, (payload) => {
        if (currentUserRef.current?.role === 'admin' && payload.new) {
          const evt = payload.new as SecurityEventItem;
          setAdminNewSuspiciousCount(prev => prev + 1);
          if (evt.keparahan === 'Tinggi') {
            setLatestHighSeverityAlert(evt);
          }
        }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'peristiwa_keamanan' }, () => {
        if (currentUserRef.current?.role === 'admin') {
          void refreshAdminCounters();
        }
      })
      .subscribe();

    const handleWindowFocusSync = () => {
      const active = currentUserRef.current;
      if (!active) return;
      // Jangan ganggu siswa yang sedang aktif mengerjakan ujian
      if (active.role === 'siswa' && activeTabRef.current === 'assessment') return;
      const now = Date.now();
      if (now - lastFocusSyncAtRef.current < 10_000) return;
      lastFocusSyncAtRef.current = now;
      void loadAllDataFromSupabase();
    };
    window.addEventListener('focus', handleWindowFocusSync);

    return () => {
      window.removeEventListener('focus', handleWindowFocusSync);
      if (realtimeReloadTimerRef.current) {
        window.clearTimeout(realtimeReloadTimerRef.current);
      }
      void supabase.removeChannel(channel);
    };
  }, [currentUser?.id]);

  // Refresh admin counters (pending teachers + new suspicious events + global sync)
  const refreshAdminCounters = async () => {
    if (currentUser?.role !== 'admin') return;
    try {
      const [accounts, sec] = await Promise.all([
        fetchAdminAccounts(authToken),
        fetchSecurityEventsAndRules(authToken),
        loadAllDataFromSupabase(),
      ]);
      setAdminPendingTeachersCount(accounts.pendingTeachers.length);
      const baruEvents = sec.events.filter(e => e.status === 'Baru');
      setAdminNewSuspiciousCount(baruEvents.length);

      const topHigh = baruEvents.find(e => e.keparahan === 'Tinggi');
      if (topHigh && lastSeenHighEventIdRef.current && lastSeenHighEventIdRef.current !== topHigh.id) {
        setLatestHighSeverityAlert(topHigh);
      }
      if (topHigh) {
        lastSeenHighEventIdRef.current = topHigh.id;
      }
    } catch {
      // Ignore transient network errors
    }
  };

  // Global Presence Tracking (Supabase Realtime Presence + Express Heartbeat)
  useEffect(() => {
    if (!currentUser) {
      setOnlineUsers([]);
      return;
    }

    const pageLabels: Record<AppTab, string> = {
      overview: 'Dashboard Siswa',
      cases: 'Daftar Ujian Siswa',
      assessment: 'Ruang Ujian',
      result: 'Hasil Ujian',
      report: 'Riwayat Siswa',
      teacher_dashboard: 'Dashboard Guru',
      teacher_students: 'Data Siswa & Kelas',
      teacher_questions: 'Bank Soal Guru',
      teacher_verify: 'Verifikasi Jawaban',
      teacher_report: 'Laporan Guru',
      teacher: 'Bank Soal Guru',
      teacher_results: 'Hasil & Verifikasi Guru',
      teacher_analytics: 'Analisis Kelas',
      class_management: 'Manajemen Kelas',
      admin_overview: 'Dashboard Admin',
      admin_accounts: 'Manajemen Akun',
      admin_teachers: 'Manajemen Akun',
      admin_classes: 'Semua Kelas',
      admin_activity: 'Aktivitas Global',
      admin_suspicious: 'Log Mencurigakan',
      admin_audit: 'Log Mencurigakan',
      admin_backup: 'Backup & Restore',
    };

    const currentPageLabel = pageLabels[activeTab] || 'Portal MATH:TRACE';

    const sendHeartbeat = async () => {
      if (!authToken) return;
      try {
        await fetch('/api/presence/heartbeat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ activePage: currentPageLabel }),
        });
      } catch {}
    };

    void sendHeartbeat();
    const hbInterval = window.setInterval(() => {
      void sendHeartbeat();
    }, 25000);

    let presenceChannel: any = null;
    if (isSupabaseConfigured) {
      presenceChannel = supabase.channel('mathtrace_online_presence', {
        config: { presence: { key: currentUser.id } },
      });

      presenceChannel
        .on('presence', { event: 'sync' }, () => {
          const state = presenceChannel.presenceState() as Record<string, any[]>;
          const list: OnlineUserPresence[] = [];
          Object.values(state).forEach(entries => {
            const first = entries?.[0];
            if (first) {
              list.push({
                userId: first.userId,
                name: first.name,
                role: first.role,
                activePage: first.activePage || 'Portal',
                since: first.since || new Date().toISOString(),
              });
            }
          });
          if (list.length > 0) setOnlineUsers(list);
        })
        .subscribe(async (status: string) => {
          if (status === 'SUBSCRIBED') {
            await presenceChannel.track({
              userId: currentUser.id,
              name: currentUser.name,
              role: currentUser.role,
              activePage: currentPageLabel,
              since: new Date().toISOString(),
            });
          }
        });
    }

    let adminPoll: number | undefined;
    if (currentUser.role === 'admin') {
      const syncAdmin = async () => {
        void refreshAdminCounters();
        const serverOnline = await fetchServerOnlineUsers(authToken);
        if (serverOnline.length > 0) {
          setOnlineUsers(prev => {
            const map = new Map<string, OnlineUserPresence>();
            prev.forEach(u => map.set(u.userId, u));
            serverOnline.forEach(u => map.set(u.userId, u));
            return Array.from(map.values());
          });
        }
      };
      void syncAdmin();
      adminPoll = window.setInterval(() => {
        void syncAdmin();
      }, 20000);
    }

    return () => {
      window.clearInterval(hbInterval);
      if (adminPoll) window.clearInterval(adminPoll);
      if (presenceChannel) {
        void supabase.removeChannel(presenceChannel);
      }
    };
  }, [currentUser?.id, currentUser?.role, authToken, activeTab]);

  // RBAC Navigation guard
  const navigateWithRoleCheck = (targetTab: AppTab): boolean => {
    if (!currentUser) {
      setAccessDeniedMessage('Silakan login terlebih dahulu untuk mengakses menu ini.');
      return false;
    }

    if (currentUser.role === 'siswa') {
      const allowedForStudent: AppTab[] = ['overview', 'cases', 'report', 'assessment', 'result'];
      if (!allowedForStudent.includes(targetTab)) {
        setAccessDeniedMessage('AKSES DITOLAK: Anda masuk sebagai Siswa. Anda tidak memiliki izin untuk membuka Dashboard Guru atau Admin.');
        return false;
      }
    }

    if (currentUser.role === 'guru') {
      if (targetTab.startsWith('admin_')) {
        setAccessDeniedMessage('AKSES DITOLAK: Anda masuk sebagai Guru. Dashboard Administrator hanya dapat diakses oleh Admin.');
        return false;
      }
    }

    if (targetTab !== 'assessment') {
      saveActiveAssessmentView(null);
    }
    setActiveTabState(targetTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  };

  const setActiveTab = (tab: AppTab) => {
    navigateWithRoleCheck(tab);
  };

  const navigateToAdminActivity = (userFilter?: { id?: string; name: string }) => {
    setAdminActivityFilterUser(userFilter || null);
    navigateWithRoleCheck('admin_activity');
  };

  const loadStudentsFromServer = async (token: string) => {
    if (!token) return;
    try {
      const [studentsRes, classesRes] = await Promise.allSettled([
        fetch('/api/teacher/students', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch('/api/classes', {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      let loadedStudents: StudentAccount[] | null = null;
      if (studentsRes.status === 'fulfilled' && studentsRes.value.ok) {
        const data = await studentsRes.value.json().catch(() => null);
        if (data?.success && Array.isArray(data.students)) {
          loadedStudents = data.students;
          hasSyncedStudentsRef.current = true;
          setStudentsList(data.students);
        }
      }

      if (classesRes.status === 'fulfilled' && classesRes.value.ok) {
        const clsData = await classesRes.value.json().catch(() => null);
        if (Array.isArray(clsData?.classes) && clsData.classes.length > 0) {
          setClasses(syncClassesWithStudents(clsData.classes, loadedStudents ?? studentsListRef.current));
          return;
        }
      }

      if (loadedStudents) {
        setClasses(prev => syncClassesWithStudents(prev, loadedStudents!, true));
      }
    } catch {
      // Ignore network errors when running without server
    }
  };

  const applyAuthenticatedUser = (user: AuthUser, token: string) => {
    // Bersihkan state sesi sebelumnya agar data antar guru/akun tidak tercampur
    hasSyncedStudentsRef.current = false;
    setClasses(isSupabaseConfigured ? [] : DEFAULT_CLASSES);
    setStudentsList([]);
    setCases(isSupabaseConfigured ? [] : DEFAULT_CASES);
    setSubmissions([]);
    setAssessments([]);
    setExercises([]);

    currentUserRef.current = user;
    setAuthToken(token);
    setCurrentUser(user);
    try {
      sessionStorage.setItem(STORAGE_AUTH_TOKEN, token);
    } catch {}

    if (user.role === 'admin') {
      setActiveTabState('admin_overview');
      if (!isSupabaseConfigured) void loadStudentsFromServer(token);
    } else if (user.role === 'guru') {
      setActiveTabState('teacher_dashboard');
      if (!isSupabaseConfigured) void loadStudentsFromServer(token);
    } else {
      setActiveTabState('overview');
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (isSupabaseConfigured) {
      setIsDataHydrating(true);
      void loadAllDataFromSupabase();
    } else {
      setIsDataHydrating(false);
    }
  };

  const applyDirectStudentSession = (session: {
    id: string;
    name: string;
    role: 'siswa';
    classCode: string;
    className: string;
  }) => {
    const user: AuthUser = {
      id: session.id,
      name: session.name,
      role: 'siswa',
      classCode: session.classCode,
      className: session.className,
    };
    applyAuthenticatedUser(user, '');
  };

  // 1. Login with Credentials (Siswa, Guru & Admin via Supabase Auth or Backend /api/auth/login)
  const loginWithCredentials = async (
    username: string,
    password: string,
    role: 'admin' | 'guru' | 'siswa'
  ): Promise<ValidationResult> => {
    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      return { success: false, message: 'Nama pengguna dan kata sandi wajib diisi.' };
    }

    // Authenticate via the backend so every role receives one real server session token.
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUser, password }),
      });
      const data = await response.json().catch(() => ({}));

      if (response.ok && data?.success && data?.user) {
        if (data.user.role !== role) {
          return {
            success: false,
            message: `Akun ini terdaftar sebagai ${String(data.user.role).toUpperCase()}. Silakan masuk melalui tab ${String(data.user.role).toUpperCase()}.`,
          };
        }

        const loggedUser: AuthUser = {
          id: data.user.id,
          username: data.user.username,
          name: data.user.name,
          role: data.user.role,
          email: data.user.email,
          classCode: data.user.classCode,
          className: data.user.className,
        };

        applyAuthenticatedUser(loggedUser, data.token);
        recordAudit(loggedUser.username || loggedUser.name, 'LOGIN_SUCCESS', `Login berhasil sebagai ${loggedUser.role.toUpperCase()}`);
        return { success: true };
      }

      return {
        success: false,
        message: data?.message || 'Nama pengguna atau kata sandi salah.',
      };
    } catch {
      return {
        success: false,
        message: 'Gagal terhubung ke server autentikasi.',
      };
    }
  };

  // 2. Student Login / Join
  const loginAsStudent = async (nameOrUser: string, codeOrPass: string): Promise<ValidationResult> => {
    return loginWithCredentials(nameOrUser, codeOrPass, 'siswa');
  };

  // 3. Logout
  const logout = () => {
    if (authToken) {
      void fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    try {
      sessionStorage.removeItem(STORAGE_STUDENT_SESSION);
      sessionStorage.removeItem('user');
      sessionStorage.removeItem(STORAGE_AUTH_TOKEN);
      localStorage.removeItem('user');
      localStorage.removeItem(STORAGE_STUDENT_SESSION);
      saveActiveAssessmentView(null);
    } catch {}
    currentUserRef.current = null;
    hasSyncedStudentsRef.current = false;
    void signOutUser();
    setAuthToken(null);
    setCurrentUser(null);
    setClasses(isSupabaseConfigured ? [] : DEFAULT_CLASSES);
    setStudentsList([]);
    setCases(isSupabaseConfigured ? [] : DEFAULT_CASES);
    setSubmissions([]);
    setAssessments([]);
    setExercises([]);
    setActiveTabState('overview');
    setAccessDeniedMessage(null);
  };

  // Compute grading summary metrics (proporsi dinamis skala 0-100)
  const computeResponseMetrics = (responses: ResponseItem[]) => {
    const summary = computeGradingSummary(responses);
    return {
      score: summary.finalPct,
      autoScore: summary.finalPct,
      correctCount: summary.correctCount,
      incorrectCount: summary.incorrectCount,
      gradingStatus: summary.hasManualPending ? ('pending_manual' as const) : ('graded' as const),
    };
  };

  // Assessment operations
  const startAssessment = (caseId: string) => {
    if (currentUser?.role === 'siswa') {
      const curName = currentUser?.name || studentProfile.name;
      const targetCase = cases.find(c => c.id === caseId);
      const targetQIds = new Set((targetCase?.questions || []).map(q => q.id));
      const existingSub = submissionsRef.current.find(
        s =>
          !s.exerciseId &&
          s.studentName.toLowerCase() === curName.toLowerCase() &&
          (s.caseId === caseId || targetQIds.has(s.caseId) || s.responses.some(r => targetQIds.has(r.questionId)))
      );
      if (existingSub) {
        if (!existingSub.teacherVerified) {
          showToast('Ujian belum dikoreksi guru. Anda belum dapat mengulang ujian ini.', 'error');
          return;
        }
        if (!existingSub.remedialRecommended) {
          showToast('Anda hanya dapat mengulang ujian jika guru memberikan akses mengulang.', 'error');
          return;
        }
      }
    }
    setActiveExerciseId(null);
    setActiveCaseId(caseId);
    markExamInProgress(`case:${caseId}`);
    if (currentUser?.role === 'siswa') {
      saveActiveAssessmentView({
        userId: currentUser.id,
        activeTab: 'assessment',
        activeCaseId: caseId,
        activeExerciseId: null,
        savedAt: new Date().toISOString(),
      });
    }
    setActiveTabState('assessment');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const viewSubmission = (submissionId: string) => {
    setActiveSubmissionId(submissionId);
    setActiveTabState('result');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submitAssessment = (
    caseId: string,
    responses: ResponseItem[],
    options?: {
      skipRedirect?: boolean;
      violationLogs?: CheatingViolationLog[];
      submissionRef?: string;
      syncedViolationIds?: string[];
      onSaved?: () => void;
      onError?: (err: any) => void;
    }
  ): string => {
    const targetCase = cases.find(c => c.id === caseId);
    if (!targetCase) return '';

    const metrics = computeResponseMetrics(responses);
    const subId = generateUuid();
    const resolvedSubmissionRef = options?.submissionRef || subId;
    const studentName = currentUser ? currentUser.name : 'Siswa Pengguna';
    const violationLogs = Array.isArray(options?.violationLogs) ? options!.violationLogs : [];
    const syncedIdSet = new Set(options?.syncedViolationIds || []);

    const newSubmission: AssessmentSubmission = {
      id: subId,
      caseId: targetCase.id,
      caseTitle: targetCase.title,
      caseTopic: targetCase.topic,
      submissionType: 'case',
      studentId: currentUser?.id,
      studentName,
      studentClass: currentUser?.className || 'Fase E-1 / Kelas X-A',
      absentNumber: '01',
      classCode: currentUser?.classCode || 'MT-7K9P',
      score: metrics.score,
      autoScore: metrics.autoScore,
      totalQuestions: responses.length,
      correctCount: metrics.correctCount,
      incorrectCount: metrics.incorrectCount,
      responses,
      gradingStatus: metrics.gradingStatus,
      submittedAt: new Date().toISOString(),
      teacherVerified: false,
      remedialRecommended: false,
      violationCount: violationLogs.length,
      violationLogs,
    };

    setSubmissions(prev => {
      const filtered = prev.filter(s => !(s.caseId === caseId && !s.exerciseId && s.studentName === studentName));
      return [newSubmission, ...filtered];
    });

    if (isSupabaseConfigured && currentUser?.role === 'siswa' && isUuid(currentUser.id)) {
      const matchingAsm = assessmentsRef.current.find(
        a => a.caseId === targetCase.id && a.targetClassCodes.includes(currentUser.classCode || '')
      );
      const savePromises = responses.map((r, idx) => {
        const qTipe = (r.questionType === 'mc' || r.questionType === 'true_false') ? 'pg' : 'essay';
        const stAns = r.essayAnswer || r.answerText || '';
        const crAns = r.correctAnswerText || '';
        const sourceQ = targetCase.questions.find(q => q.id === r.questionId);
        const qOpts = Array.isArray(sourceQ?.opts) ? sourceQ.opts : [];
        return simpanJawaban(
          currentUser.id,
          r.questionId,
          stAns,
          crAns,
          qTipe,
          r.attachmentUrl,
          {
            judul: targetCase.title,
            pertanyaan: r.question || sourceQ?.q,
            pilihan_a: qOpts[0] || null,
            pilihan_b: qOpts[1] || null,
            pilihan_c: qOpts[2] || null,
            pilihan_d: qOpts[3] || null,
            pilihan_e: qOpts[4] || null,
            poin: sourceQ?.score,
            filePath: r.attachmentPath,
            fileName: r.attachmentName,
            fileType: r.attachmentType,
            submissionRef: resolvedSubmissionRef,
            violationCount: violationLogs.length,
            violationLogs: idx === 0 ? violationLogs : undefined,
          }
        );
      });

      const unsyncedLogs = violationLogs.filter(l => !syncedIdSet.has(l.id));
      if (unsyncedLogs.length > 0) {
        const matchedClassTeacherId =
          classes.find(cl => cl.code === newSubmission.classCode)?.teacherId || null;
        void simpanLogKecuranganBatch({
          submissionRef: resolvedSubmissionRef,
          siswaId: currentUser.id,
          siswaNama: studentName,
          kelasKode: newSubmission.classCode,
          soalId: targetCase.questions[0]?.id || null,
          modulJudul: targetCase.title,
          guruId: matchedClassTeacherId,
          logs: unsyncedLogs,
          totalOverride: violationLogs.length,
        });
      }

      void submitStudentResultSupabase({
        id: subId,
        studentId: currentUser.id,
        penerbitanId: matchingAsm?.id || null,
        caseId: targetCase.id,
        submissionType: 'case',
        caseTitle: targetCase.title,
        caseTopic: targetCase.topic,
        classCode: newSubmission.classCode,
        studentClass: newSubmission.studentClass,
        responses,
        score: metrics.score,
        totalQuestions: responses.length,
        correctCount: metrics.correctCount,
        incorrectCount: metrics.incorrectCount,
        gradingStatus: metrics.gradingStatus,
        remedialRecommended: newSubmission.remedialRecommended,
      }).catch(() => {});

      Promise.all(savePromises)
        .then(() => {
          options?.onSaved?.();
        })
        .catch(err => {
          options?.onError?.(err);
        });
    } else {
      options?.onSaved?.();
    }

    recordAudit(studentName, 'ASSESSMENT_SUBMITTED', `Menyelesaikan asesmen ${targetCase.title} dengan skor ${metrics.score}%`, subId);
    setActiveSubmissionId(subId);
    clearExamInProgress(`case:${caseId}`);
    if (!options?.skipRedirect) {
      setActiveTabState('result');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return subId;
  };

  const createModule = (payload: {
    title: string;
    classCode?: string;
    topic?: string;
    desc?: string;
  }): TopicCase => {
    const title = payload.title.trim();
    const topic = (payload.topic || '').trim() || title;
    const words = title.split(/\s+/).filter(Boolean);
    const short = words.slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('') || 'MOD';
    const modId = generateUuid();

    const newMod: TopicCase = {
      id: modId,
      title,
      short,
      symbol: '∑',
      desc: (payload.desc || '').trim() || `Modul evaluasi materi ${title}.`,
      topic,
      grade: 'Kelas X / Fase E',
      classCode: payload.classCode || undefined,
      isCustom: true,
      questions: [],
    };

    setCases(prev => {
      const updated = [...prev, newMod];
      saveCustomModules(updated, currentUserRef.current?.id);
      return updated;
    });

    void createModul({
      id: modId,
      judul: title,
      topik: topic,
      deskripsi: payload.desc,
      kelas: 'Fase E / Kelas X',
      class_code: payload.classCode || undefined,
      guru_id: currentUser?.id,
    });

    showToast('Modul asesmen baru berhasil dibuat!');
    recordAudit(currentUser?.name || 'Guru', 'MODULE_CREATED', `Membuat modul baru: ${newMod.title}`, modId);
    return newMod;
  };

  const updateModule = (
    caseId: string,
    payload: { title: string; classCode?: string; topic?: string; desc?: string }
  ) => {
    const cleanTitle = payload.title.trim();
    const cleanTopic = (payload.topic || '').trim() || cleanTitle;

    setCases(prev => {
      const updated = prev.map(c => {
        if (c.id !== caseId) return c;
        return {
          ...c,
          title: cleanTitle,
          short: cleanTitle.slice(0, 18),
          topic: cleanTopic,
          classCode: payload.classCode || undefined,
          desc: (payload.desc || '').trim(),
        };
      });
      saveCustomModules(updated, currentUserRef.current?.id);
      return updated;
    });

    void updateModul(caseId, {
      judul: cleanTitle,
      topik: cleanTopic,
      deskripsi: payload.desc,
      class_code: payload.classCode || null,
    });
    showToast('Modul berhasil diperbarui!');
    recordAudit(currentUser?.name || 'Guru', 'MODULE_UPDATED', `Memperbarui modul: ${cleanTitle}`, caseId);
  };

  const deleteCustomModule = (caseId: string) => {
    const targetCase = cases.find(c => c.id === caseId);
    setCases(prev => {
      const updated = prev.filter(c => c.id !== caseId);
      saveCustomModules(updated, currentUserRef.current?.id);
      return updated;
    });
    void deleteModul(caseId);
    if (targetCase && targetCase.questions) {
      targetCase.questions.forEach(q => {
        if (isUuid(q.id)) void hapusSoal(q.id, currentUserRef.current?.id);
        removeQuestionExtras(q.id);
      });
    }
    showToast('Modul berhasil dihapus!', 'info');
    recordAudit(currentUser?.name || 'Guru', 'MODULE_DELETED', `Menghapus modul ${caseId}`, caseId);
  };

  const saveQuestion = (caseId: string, question: Omit<Question, 'id'>, existingId?: string) => {
    const qId = (existingId && isUuid(existingId)) ? existingId : generateUuid();
    const fullQuestion: Question = { ...question, id: qId, caseId };

    setCases(prev => {
      let found = false;
      const updated = prev.map(c => {
        if (c.id !== caseId) return c;
        found = true;
        const exists = c.questions.some(q => q.id === qId);
        const nextQuestions = exists
          ? c.questions.map(q => (q.id === qId ? fullQuestion : q))
          : [...c.questions, fullQuestion];
        return { ...c, questions: nextQuestions };
      });
      if (!found) {
        const modTitle = question.materi || question.submateri || 'Bank Soal';
        updated.push({
          id: caseId,
          title: modTitle,
          short: modTitle.slice(0, 15),
          symbol: '∑',
          desc: `Modul ${modTitle}`,
          topic: modTitle,
          grade: 'Kelas X / Fase E',
          isCustom: true,
          questions: [fullQuestion],
        });
      }
      saveCustomModules(updated, currentUserRef.current?.id);
      return updated;
    });

    saveQuestionExtras(qId, {
      questionType: question.questionType,
      opts: question.opts,
      acceptedAnswers: question.acceptedAnswers,
      images: question.images,
      difficulty: question.difficulty,
      isPublished: question.isPublished,
      submateri: question.submateri,
      score: question.score,
    });

    const targetCase = cases.find(c => c.id === caseId);
    const modJudul = targetCase?.title || question.materi || question.submateri || 'Bank Soal';

    const opts = Array.isArray(question.opts) ? question.opts : [];
    let jawabanBenarStr: string | null = null;
    if (question.questionType === 'mc' || question.questionType === 'true_false') {
      if (typeof question.correct === 'number' && opts[question.correct] !== undefined) {
        const letters = ['A', 'B', 'C', 'D', 'E'];
        jawabanBenarStr = letters[question.correct] || opts[question.correct];
      } else if (question.correct !== undefined && question.correct !== null) {
        jawabanBenarStr = String(question.correct);
      }
    } else {
      jawabanBenarStr = (question.acceptedAnswers && question.acceptedAnswers.length > 0)
        ? question.acceptedAnswers.join(', ')
        : (question.explain || null);
    }

    if (isSupabaseConfigured) {
      void simpanSoal(
        {
          id: qId,
          judul: modJudul,
          pertanyaan: question.q,
          tipe: (question.questionType === 'mc' || question.questionType === 'true_false') ? 'pg' : 'essay',
          pilihan_a: opts[0] || null,
          pilihan_b: opts[1] || null,
          pilihan_c: opts[2] || null,
          pilihan_d: opts[3] || null,
          pilihan_e: opts[4] || null,
          jawaban_benar: jawabanBenarStr,
          kelas_id: targetCase?.classCode || null,
          poin: question.score,
          pembahasan: question.explain || null,
          submateri: question.submateri || null,
          kesulitan: question.difficulty || 'Sedang',
          tipe_soal: question.questionType || 'mc',
          accepted_answers: question.acceptedAnswers || null,
          gambar_urls: question.images || null,
        },
        currentUserRef.current?.id || null
      ).then(() => {
        void loadAllDataFromSupabase();
      }).catch(err => {
        console.error('Gagal simpan soal ke Supabase:', err);
      });
    }

    showToast(existingId ? 'Soal berhasil diperbarui di database Supabase!' : 'Soal berhasil disimpan ke database Supabase!');
  };

  const duplicateQuestion = (caseId: string, questionId: string) => {
    const targetCase = cases.find(c => c.id === caseId);
    if (!targetCase) return;
    const targetQ = targetCase.questions.find(q => q.id === questionId);
    if (!targetQ) return;

    const duplicated: Omit<Question, 'id'> = {
      ...targetQ,
      q: `${targetQ.q} (Salinan)`,
    };
    saveQuestion(caseId, duplicated);
  };

  const toggleQuestionPublished = (caseId: string, questionId: string) => {
    let nextPublished = true;
    setCases(prev => {
      const updated = prev.map(c => {
        if (c.id !== caseId) return c;
        return {
          ...c,
          questions: c.questions.map(q => {
            if (q.id !== questionId) return q;
            nextPublished = q.isPublished === false;
            return { ...q, isPublished: nextPublished };
          }),
        };
      });
      saveCustomModules(updated, currentUserRef.current?.id);
      return updated;
    });
    if (isUuid(questionId)) {
      void toggleSoalPublished(questionId, nextPublished);
    }
  };

  const bulkSaveQuestions = (newQuestions: Array<{ caseId: string; question: Omit<Question, 'id'> }>) => {
    if (!newQuestions || newQuestions.length === 0) return;

    // 1. Immediately update state and localStorage for instant UI response
    const createdItems: Array<{ qId: string; caseId: string; q: Question; modJudul: string }> = [];

    setCases(prev => {
      const updated = prev.map(c => {
        const matches = newQuestions.filter(item => item.caseId === c.id);
        if (matches.length === 0) return c;

        const nextQuestions = [...c.questions];
        matches.forEach(item => {
          const qId = generateUuid();
          const fq: Question = { ...item.question, id: qId, caseId: c.id };
          nextQuestions.push(fq);
          createdItems.push({ qId, caseId: c.id, q: fq, modJudul: c.title });

          saveQuestionExtras(qId, {
            questionType: item.question.questionType,
            opts: item.question.opts,
            acceptedAnswers: item.question.acceptedAnswers,
            images: item.question.images,
            difficulty: item.question.difficulty,
            isPublished: item.question.isPublished,
            submateri: item.question.submateri,
            score: item.question.score,
          });
        });
        return { ...c, questions: nextQuestions };
      });
      saveCustomModules(updated, currentUserRef.current?.id);
      return updated;
    });

    // 2. Parallel persist to Supabase
    if (isSupabaseConfigured && createdItems.length > 0) {
      void (async () => {
        let success = 0;
        for (const item of createdItems) {
          const opts = Array.isArray(item.q.opts) ? item.q.opts : [];
          let jb: string | null = null;
          if (item.q.questionType === 'mc' || item.q.questionType === 'true_false') {
            const letters = ['A', 'B', 'C', 'D', 'E'];
            jb = (typeof item.q.correct === 'number' && letters[item.q.correct])
              ? letters[item.q.correct]
              : String(item.q.correct ?? 'A');
          } else {
            jb = (item.q.acceptedAnswers && item.q.acceptedAnswers.length > 0)
              ? item.q.acceptedAnswers.join(', ')
              : (item.q.explain || null);
          }
          const targetCase = cases.find(c => c.id === item.caseId);
          const res = await simpanSoal(
            {
              id: item.qId,
              judul: item.modJudul || 'Bank Soal',
              pertanyaan: item.q.q,
              tipe: (item.q.questionType === 'mc' || item.q.questionType === 'true_false') ? 'pg' : 'essay',
              pilihan_a: opts[0] || null,
              pilihan_b: opts[1] || null,
              pilihan_c: opts[2] || null,
              pilihan_d: opts[3] || null,
              pilihan_e: opts[4] || null,
              jawaban_benar: jb,
              kelas_id: targetCase?.classCode || null,
              poin: item.q.score,
              pembahasan: item.q.explain || null,
              submateri: item.q.submateri || null,
              kesulitan: item.q.difficulty || 'Sedang',
              tipe_soal: item.q.questionType || 'mc',
              accepted_answers: item.q.acceptedAnswers || null,
              gambar_urls: item.q.images || null,
            },
            currentUserRef.current?.id || null
          );
          if (res) success++;
        }
        await loadAllDataFromSupabase();
        showToast(`${success} dari ${createdItems.length} soal berhasil tersimpan langsung ke database Supabase (tabel public.soal)!`, 'success');
      })();
    } else {
      showToast(`${newQuestions.length} soal berhasil disimpan ke Bank Soal!`);
    }
  };

  const deleteQuestion = (caseId: string, questionId: string) => {
    setCases(prev => {
      const updated = prev.map(c => {
        if (c.id !== caseId) return c;
        return { ...c, questions: c.questions.filter(q => q.id !== questionId) };
      });
      saveCustomModules(updated, currentUserRef.current?.id);
      return updated;
    });
    removeQuestionExtras(questionId);
    if (isUuid(questionId)) {
      void deleteSoal(questionId).then(ok => {
        if (!ok) {
          void hapusSoal(questionId, currentUserRef.current?.id).catch(() => {});
        }
      });
    }
    showToast('Soal berhasil dihapus dari database Supabase!', 'info');
  };

  const recalculateSubmissionsForUpdatedQuestions = async (
    updatedQuestionMap: Map<string, Question>
  ): Promise<number> => {
    if (updatedQuestionMap.size === 0) return 0;

    let touchedCount = 0;
    const gradingMap: Record<string, { responses?: ResponseItem[]; finalScore?: number }> = (() => {
      try {
        return JSON.parse(localStorage.getItem('mathtrace_grading_details_v1') || '{}') || {};
      } catch {
        return {};
      }
    })();

    const updatedSubmissionsToPersist: AssessmentSubmission[] = [];

    setSubmissions(prev =>
      prev.map(sub => {
        const hasMatch = sub.responses.some(r => updatedQuestionMap.has(r.questionId));
        if (!hasMatch) return sub;

        touchedCount++;
        const nextResponses: ResponseItem[] = sub.responses.map(r => {
          const matchedQ = updatedQuestionMap.get(r.questionId);
          if (!matchedQ) return r;
          const qType = matchedQ.questionType || r.questionType || 'mc';
          const newMax = resolveQuestionMaxScore(matchedQ.score, qType);
          const oldMax = resolveQuestionMaxScore(r.maxScore, qType);
          const isAutoType = qType === 'mc' || qType === 'true_false' || qType === 'short_answer';

          if (isAutoType) {
            return {
              ...r,
              questionType: qType,
              maxScore: newMax,
              manualScore: r.correct ? newMax : 0,
            };
          }

          let nextManualScore = r.manualScore;
          if (typeof r.manualScore === 'number' && Number.isFinite(r.manualScore)) {
            nextManualScore =
              oldMax > 0 && Math.abs(oldMax - newMax) > 0.001
                ? roundScoreValue(Math.max(0, Math.min(newMax, (r.manualScore / oldMax) * newMax)))
                : roundScoreValue(Math.max(0, Math.min(newMax, r.manualScore)));
          }

          return {
            ...r,
            questionType: qType,
            maxScore: newMax,
            manualScore: nextManualScore,
            correct:
              typeof nextManualScore === 'number'
                ? nextManualScore >= newMax * 0.6
                : r.correct,
          };
        });

        const summary = computeGradingSummary(nextResponses);
        const nextSub: AssessmentSubmission = {
          ...sub,
          responses: nextResponses,
          score: summary.finalPct,
          autoScore: summary.finalPct,
          manualScore: summary.hasManualPending ? sub.manualScore : summary.earned,
          correctCount: summary.correctCount,
          incorrectCount: summary.incorrectCount,
        };

        gradingMap[sub.id] = {
          responses: nextResponses,
          finalScore: summary.finalPct,
        };

        if (sub.teacherVerified) {
          updatedSubmissionsToPersist.push(nextSub);
        }
        return nextSub;
      })
    );

    try {
      localStorage.setItem('mathtrace_grading_details_v1', JSON.stringify(gradingMap));
    } catch {}

    if (isSupabaseConfigured && updatedSubmissionsToPersist.length > 0) {
      const guruId = currentUserRef.current?.id && isUuid(currentUserRef.current.id)
        ? currentUserRef.current.id
        : '';
      await Promise.all(
        updatedSubmissionsToPersist.map(async sub => {
          const targetRowIds = (sub.jawabanIds?.length ? sub.jawabanIds : [sub.id]).filter(isUuid);
          if (targetRowIds.length > 0 && guruId) {
            await supabase
              .from('jawaban_siswa')
              .update({ nilai: sub.score })
              .in('id', targetRowIds);
          }
          if (isUuid(sub.id)) {
            const skorPerSoal: Record<string, number> = {};
            sub.responses.forEach(r => {
              const maxS = resolveQuestionMaxScore(r.maxScore, r.questionType);
              skorPerSoal[r.questionId] =
                typeof r.manualScore === 'number' ? r.manualScore : r.correct ? maxS : 0;
            });
            await simpanPenilaianGuru(sub.id, {
              skor_per_soal: skorPerSoal,
              total: sub.score,
              umpan_balik: sub.teacherFeedback || '',
              responses: sub.responses,
              manualScore: sub.manualScore,
              remedial: sub.remedialRecommended,
              teacherVerified: sub.teacherVerified,
            });
          }
        })
      );
    }

    return touchedCount;
  };

  const applyDefaultScoresToModule = async (
    caseId: string
  ): Promise<{ updated: number; totalMax: number }> => {
    const targetCase = cases.find(c => c.id === caseId);
    if (!targetCase || targetCase.questions.length === 0) {
      return { updated: 0, totalMax: 0 };
    }

    let totalMax = 0;
    const updatedMap = new Map<string, Question>();
    const updatedQuestions: Question[] = targetCase.questions.map(q => {
      const defaultScore = getDefaultScoreForQuestionType(q.questionType);
      totalMax = roundScoreValue(totalMax + defaultScore);
      const nextQ = { ...q, score: defaultScore };
      updatedMap.set(q.id, nextQ);
      saveQuestionExtras(q.id, {
        questionType: q.questionType,
        opts: q.opts,
        acceptedAnswers: q.acceptedAnswers,
        images: q.images,
        difficulty: q.difficulty,
        isPublished: q.isPublished,
        submateri: q.submateri,
        score: defaultScore,
      });
      return nextQ;
    });

    setCases(prev => {
      const next = prev.map(c => (c.id === caseId ? { ...c, questions: updatedQuestions } : c));
      saveCustomModules(next, currentUserRef.current?.id);
      return next;
    });

    const updatedSubs = await recalculateSubmissionsForUpdatedQuestions(updatedMap);

    if (isSupabaseConfigured) {
      let successCount = 0;
      await Promise.all(
        updatedQuestions.map(async q => {
          const opts = Array.isArray(q.opts) ? q.opts : [];
          let jb: string | null = null;
          if (q.questionType === 'mc' || q.questionType === 'true_false') {
            const letters = ['A', 'B', 'C', 'D', 'E'];
            jb =
              typeof q.correct === 'number' && letters[q.correct]
                ? letters[q.correct]
                : String(q.correct ?? 'A');
          } else {
            jb =
              q.acceptedAnswers && q.acceptedAnswers.length > 0
                ? q.acceptedAnswers.join(', ')
                : q.explain || null;
          }
          const res = await simpanSoal(
            {
              id: isUuid(q.id) ? q.id : undefined,
              judul: targetCase.title || q.materi || 'Bank Soal',
              pertanyaan: q.q,
              tipe: q.questionType === 'mc' || q.questionType === 'true_false' ? 'pg' : 'essay',
              pilihan_a: opts[0] || null,
              pilihan_b: opts[1] || null,
              pilihan_c: opts[2] || null,
              pilihan_d: opts[3] || null,
              pilihan_e: opts[4] || null,
              jawaban_benar: jb,
              kelas_id: targetCase.classCode || null,
              poin: q.score,
              pembahasan: q.explain || null,
              submateri: q.submateri || null,
              kesulitan: q.difficulty || 'Sedang',
              tipe_soal: q.questionType || 'mc',
              accepted_answers: q.acceptedAnswers || null,
              gambar_urls: q.images || null,
            },
            currentUserRef.current?.id || null
          );
          if (res) successCount++;
        })
      );
      await loadAllDataFromSupabase();
      showToast(
        `Bobot default (PG/Isian: 4, Esai/Unggah: 8) diterapkan ke ${successCount} soal (Total ${totalMax} Poin)${
          updatedSubs > 0 ? ` & ${updatedSubs} jawaban siswa dihitung ulang` : ''
        } & tersinkron ke Supabase!`
      );
      return { updated: successCount, totalMax };
    }

    showToast(
      `Bobot default (PG/Isian: 4, Esai/Unggah: 8) diterapkan ke ${updatedQuestions.length} soal (Total ${totalMax} Poin)${
        updatedSubs > 0 ? ` & ${updatedSubs} jawaban siswa dihitung ulang` : ''
      }.`
    );
    return { updated: updatedQuestions.length, totalMax };
  };

  const applyDefaultScoresToAllModules = async (): Promise<{
    updatedQuestions: number;
    updatedSubmissions: number;
  }> => {
    const allQuestions = cases.flatMap(c => c.questions || []);
    if (allQuestions.length === 0) {
      return { updatedQuestions: 0, updatedSubmissions: 0 };
    }

    const updatedMap = new Map<string, Question>();
    const nextCases: TopicCase[] = cases.map(c => {
      const nextQs = c.questions.map(q => {
        const defaultScore = getDefaultScoreForQuestionType(q.questionType);
        const nextQ = { ...q, score: defaultScore };
        updatedMap.set(q.id, nextQ);
        saveQuestionExtras(q.id, {
          questionType: q.questionType,
          opts: q.opts,
          acceptedAnswers: q.acceptedAnswers,
          images: q.images,
          difficulty: q.difficulty,
          isPublished: q.isPublished,
          submateri: q.submateri,
          score: defaultScore,
        });
        return nextQ;
      });
      return { ...c, questions: nextQs };
    });

    setCases(nextCases);
    saveCustomModules(nextCases, currentUserRef.current?.id);

    const updatedSubmissions = await recalculateSubmissionsForUpdatedQuestions(updatedMap);

    if (isSupabaseConfigured) {
      let successCount = 0;
      for (const c of nextCases) {
        await Promise.all(
          c.questions.map(async q => {
            const opts = Array.isArray(q.opts) ? q.opts : [];
            let jb: string | null = null;
            if (q.questionType === 'mc' || q.questionType === 'true_false') {
              const letters = ['A', 'B', 'C', 'D', 'E'];
              jb =
                typeof q.correct === 'number' && letters[q.correct]
                  ? letters[q.correct]
                  : String(q.correct ?? 'A');
            } else {
              jb =
                q.acceptedAnswers && q.acceptedAnswers.length > 0
                  ? q.acceptedAnswers.join(', ')
                  : q.explain || null;
            }
            const res = await simpanSoal(
              {
                id: isUuid(q.id) ? q.id : undefined,
                judul: c.title || q.materi || 'Bank Soal',
                pertanyaan: q.q,
                tipe: q.questionType === 'mc' || q.questionType === 'true_false' ? 'pg' : 'essay',
                pilihan_a: opts[0] || null,
                pilihan_b: opts[1] || null,
                pilihan_c: opts[2] || null,
                pilihan_d: opts[3] || null,
                pilihan_e: opts[4] || null,
                jawaban_benar: jb,
                kelas_id: c.classCode || null,
                poin: q.score,
                pembahasan: q.explain || null,
                submateri: q.submateri || null,
                kesulitan: q.difficulty || 'Sedang',
                tipe_soal: q.questionType || 'mc',
                accepted_answers: q.acceptedAnswers || null,
                gambar_urls: q.images || null,
              },
              currentUserRef.current?.id || null
            );
            if (res) successCount++;
          })
        );
      }
      await loadAllDataFromSupabase();
      showToast(
        `Bobot default (PG/Isian: 4, Esai/Unggah: 8) diterapkan ke ${successCount} soal${
          updatedSubmissions > 0 ? ` & ${updatedSubmissions} jawaban siswa` : ''
        } & tersinkron ke Supabase!`
      );
      return { updatedQuestions: successCount, updatedSubmissions };
    }

    showToast(
      `Bobot default diterapkan ke ${updatedMap.size} soal${
        updatedSubmissions > 0 ? ` & ${updatedSubmissions} jawaban siswa` : ''
      }.`
    );
    return { updatedQuestions: updatedMap.size, updatedSubmissions };
  };

  const syncAllQuestionsToSupabase = async (): Promise<{ total: number; success: number }> => {
    if (!isSupabaseConfigured) return { total: 0, success: 0 };
    let successCount = 0;
    let totalCount = 0;
    for (const c of cases) {
      for (const q of c.questions) {
        totalCount++;
        const opts = Array.isArray(q.opts) ? q.opts : [];
        let jb: string | null = null;
        if (q.questionType === 'mc' || q.questionType === 'true_false') {
          const letters = ['A', 'B', 'C', 'D', 'E'];
          jb = (typeof q.correct === 'number' && letters[q.correct]) ? letters[q.correct] : String(q.correct ?? 'A');
        } else {
          jb = (q.acceptedAnswers && q.acceptedAnswers.length > 0) ? q.acceptedAnswers.join(', ') : (q.explain || null);
        }
        const res = await simpanSoal(
          {
            id: isUuid(q.id) ? q.id : undefined,
            judul: c.title || q.materi || 'Bank Soal',
            pertanyaan: q.q,
            tipe: (q.questionType === 'mc' || q.questionType === 'true_false') ? 'pg' : 'essay',
            pilihan_a: opts[0] || null,
            pilihan_b: opts[1] || null,
            pilihan_c: opts[2] || null,
            pilihan_d: opts[3] || null,
            pilihan_e: opts[4] || null,
            jawaban_benar: jb,
            kelas_id: c.classCode || null,
            poin: q.score,
            pembahasan: q.explain || null,
            submateri: q.submateri || null,
            kesulitan: q.difficulty || 'Sedang',
            tipe_soal: q.questionType || 'mc',
            accepted_answers: q.acceptedAnswers || null,
            gambar_urls: q.images || null,
          },
          currentUserRef.current?.id || null
        );
        if (res) successCount++;
      }
    }
    await loadAllDataFromSupabase();
    showToast(`Berhasil menyinkronkan ${successCount} soal ke database Supabase!`);
    return { total: totalCount, success: successCount };
  };

  const saveAssessment = (config: Omit<AssessmentConfig, 'id' | 'createdAt'>) => {
    const asmId = generateUuid();
    const newAsm: AssessmentConfig = {
      ...config,
      id: asmId,
      createdAt: new Date().toISOString(),
    };
    setAssessments(prev => [newAsm, ...prev]);

    if (isSupabaseConfigured) {
      void (async () => {
        const targetCase = cases.find(c => c.id === config.caseId);
        const validSoalIds = (config.questionIds || []).filter(isUuid);
        const paket = await createPaketWithSoal(
          {
            judul: config.title,
            topik: targetCase?.topic,
            modul_id: isUuid(config.caseId) ? config.caseId : undefined,
            nilai_kkm: config.passingScore,
            acak_soal: config.shuffleQuestions,
          },
          validSoalIds
        );
        if (!paket) return;

        const targetCodes = config.targetClassCodes.length > 0 ? config.targetClassCodes : [];
        for (let i = 0; i < targetCodes.length; i++) {
          const code = targetCodes[i];
          const cls = classesRef.current.find(c => c.code === code || c.id === code);
          if (cls?.id && isUuid(cls.id)) {
            await terbitkanUjian({
              id: i === 0 ? asmId : generateUuid(),
              paket_id: paket.id,
              kelas_id: cls.id,
              judul: config.title,
              mulai: config.startAt,
              selesai: config.deadlineAt,
              durasi_menit: config.durationMinutes,
              tampilkan_pembahasan: config.feedbackDisclosure === 'immediate',
            });
          }
        }
      })();
    }
    showToast('Jadwal asesmen/ujian berhasil disimpan & diterbitkan!');
    recordAudit(currentUser?.name || 'Guru', 'ASSESSMENT_PUBLISHED', `Menerbitkan ujian: ${config.title}`, asmId);
  };

  const toggleAssessmentActive = (id: string) => {
    const existing = assessmentsRef.current.find(a => a.id === id);
    const nextActive = existing ? !existing.isActive : true;
    setAssessments(prev =>
      prev.map(a => (a.id === id ? { ...a, isActive: !a.isActive } : a))
    );
    if (isUuid(id)) {
      void updateStatusPenerbitan(id, nextActive ? 'terbit' : 'dikunci');
    }
  };

  // Exercises
  const saveExercise = (data: Omit<Exercise, 'id' | 'createdAt' | 'updatedAt'>, existingId?: string): Exercise => {
    const exId = existingId || generateUuid();
    const now = new Date().toISOString();
    const exercise: Exercise = {
      ...data,
      id: exId,
      createdAt: now,
      updatedAt: now,
    };

    setExercises(prev => {
      const idx = prev.findIndex(e => e.id === exId);
      if (idx !== -1) {
        const next = [...prev];
        next[idx] = exercise;
        return next;
      }
      return [exercise, ...prev];
    });

    if (isUuid(exId)) {
      void upsertLatihanSupabase(exercise);
    }
    showToast(existingId ? 'Latihan berhasil diperbarui!' : 'Latihan berhasil dibuat!');
    recordAudit(currentUser?.name || 'Guru', existingId ? 'EXERCISE_UPDATED' : 'EXERCISE_CREATED', `${existingId ? 'Memperbarui' : 'Membuat'} latihan: ${exercise.title}`, exId);
    return exercise;
  };

  const updateExerciseStatus = (id: string, status: ExerciseStatus) => {
    setExercises(prev =>
      prev.map(e => (e.id === id ? { ...e, status, updatedAt: new Date().toISOString() } : e))
    );
    if (isUuid(id)) {
      void updateLatihanStatusSupabase(id, status);
    }
  };

  const deleteExercise = (id: string) => {
    setExercises(prev => prev.filter(e => e.id !== id));
    if (isUuid(id)) {
      void deleteLatihanSupabase(id);
    }
    showToast('Latihan berhasil dihapus!', 'info');
  };

  const startExercise = (exerciseId: string): ValidationResult => {
    const ex = exercises.find(e => e.id === exerciseId);
    if (!ex) return { success: false, message: 'Latihan tidak ditemukan.' };
    if (currentUser?.role === 'siswa') {
      const curName = currentUser?.name || studentProfile.name;
      const existingSub = submissionsRef.current.find(
        s => s.exerciseId === exerciseId && s.studentName.toLowerCase() === curName.toLowerCase()
      );
      if (existingSub) {
        if (!existingSub.teacherVerified) {
          showToast('Latihan belum dikoreksi guru. Anda belum dapat mengulang latihan ini.', 'error');
          return { success: false, message: 'Latihan belum dikoreksi guru.' };
        }
        if (!existingSub.remedialRecommended) {
          showToast('Anda hanya dapat mengulang latihan jika guru memberikan akses mengulang.', 'error');
          return { success: false, message: 'Guru belum memberikan akses mengulang.' };
        }
      }
    }
    setActiveCaseId(null);
    setActiveExerciseId(exerciseId);
    markExamInProgress(`ex:${exerciseId}`);
    if (currentUser?.role === 'siswa') {
      saveActiveAssessmentView({
        userId: currentUser.id,
        activeTab: 'assessment',
        activeCaseId: null,
        activeExerciseId: exerciseId,
        savedAt: new Date().toISOString(),
      });
    }
    setActiveTabState('assessment');
    return { success: true };
  };

  const submitExerciseWork = (
    exerciseId: string,
    payload: {
      responses?: ResponseItem[];
      attachmentName?: string;
      attachmentType?: string;
      attachmentUrl?: string;
      attachmentPath?: string;
      studentNote?: string;
      violationLogs?: CheatingViolationLog[];
      submissionRef?: string;
      syncedViolationIds?: string[];
      skipRedirect?: boolean;
    }
  ): ValidationResult & { submissionId?: string } => {
    const ex = exercises.find(e => e.id === exerciseId);
    if (!ex) return { success: false, message: 'Latihan tidak ditemukan.' };

    const metrics = computeResponseMetrics(payload.responses || []);
    const subId = generateUuid();
    const resolvedSubmissionRef = payload.submissionRef || subId;
    const studentName = currentUser ? currentUser.name : 'Siswa Pengguna';
    const violationLogs = Array.isArray(payload.violationLogs) ? payload.violationLogs : [];
    const syncedIdSet = new Set(payload.syncedViolationIds || []);

    const sub: AssessmentSubmission = {
      id: subId,
      caseId: ex.caseId,
      caseTitle: ex.title,
      caseTopic: 'Latihan Terbuka',
      exerciseId: ex.id,
      submissionType: 'exercise',
      studentId: currentUser?.id,
      studentName,
      studentClass: currentUser?.className || 'Fase E-1 / Kelas X-A',
      absentNumber: '01',
      classCode: currentUser?.classCode || 'MT-7K9P',
      score: metrics.score,
      totalQuestions: payload.responses?.length || 0,
      correctCount: metrics.correctCount,
      incorrectCount: metrics.incorrectCount,
      responses: payload.responses || [],
      attachmentName: payload.attachmentName,
      attachmentType: payload.attachmentType,
      attachmentUrl: payload.attachmentUrl,
      attachmentPath: payload.attachmentPath,
      studentNote: payload.studentNote,
      violationCount: violationLogs.length,
      violationLogs,
      gradingStatus: metrics.gradingStatus,
      submittedAt: new Date().toISOString(),
      teacherVerified: false,
      remedialRecommended: false,
    };

    setSubmissions(prev => [sub, ...prev.filter(s => !(s.exerciseId === exerciseId && s.studentName === studentName))]);

    if (isSupabaseConfigured && currentUser?.role === 'siswa' && isUuid(currentUser.id)) {
      const unsyncedLogs = violationLogs.filter(l => !syncedIdSet.has(l.id));
      if (unsyncedLogs.length > 0) {
        const matchedClassTeacherId =
          classes.find(cl => cl.code === sub.classCode)?.teacherId || null;
        void simpanLogKecuranganBatch({
          submissionRef: resolvedSubmissionRef,
          siswaId: currentUser.id,
          siswaNama: studentName,
          kelasKode: sub.classCode,
          soalId: ex.caseId && isUuid(ex.caseId) ? ex.caseId : null,
          modulJudul: ex.title,
          guruId: matchedClassTeacherId,
          logs: unsyncedLogs,
          totalOverride: violationLogs.length,
        });
      }

      void submitStudentResultSupabase({
        id: subId,
        studentId: currentUser.id,
        exerciseId: ex.id,
        caseId: ex.caseId,
        submissionType: 'exercise',
        caseTitle: ex.title,
        caseTopic: 'Latihan Terbuka',
        classCode: sub.classCode,
        studentClass: sub.studentClass,
        responses: payload.responses || [],
        score: metrics.score,
        totalQuestions: payload.responses?.length || 0,
        correctCount: metrics.correctCount,
        incorrectCount: metrics.incorrectCount,
        gradingStatus: metrics.gradingStatus,
        attachmentName: payload.attachmentName,
        attachmentType: payload.attachmentType,
        attachmentUrl: payload.attachmentUrl,
        studentNote: payload.studentNote,
      });
    }

    recordAudit(studentName, 'EXERCISE_SUBMITTED', `Mengumpulkan latihan ${ex.title}`, subId);
    clearExamInProgress(`ex:${exerciseId}`);
    setActiveSubmissionId(subId);
    if (!payload.skipRedirect) {
      setActiveTabState('result');
    }
    return { success: true, submissionId: subId };
  };

  const verifySubmission = (submissionId: string, feedback: string, remedial?: boolean) => {
    const target = submissionsRef.current.find(s => s.id === submissionId);
    const targetRowIds = target?.jawabanIds?.length ? target.jawabanIds : [submissionId];
    const nextRemedial = remedial !== undefined ? remedial : Boolean(target?.remedialRecommended);
    try {
      const map = JSON.parse(localStorage.getItem('mathtrace_retake_access_v1') || '{}') || {};
      map[submissionId] = nextRemedial;
      targetRowIds.forEach(rid => {
        map[rid] = nextRemedial;
      });
      localStorage.setItem('mathtrace_retake_access_v1', JSON.stringify(map));
    } catch {}

    setSubmissions(prev =>
      prev.map(s =>
        s.id === submissionId
          ? {
              ...s,
              teacherVerified: true,
              teacherFeedback: feedback,
              remedialRecommended: nextRemedial,
            }
          : s
      )
    );

    if (isSupabaseConfigured && isUuid(submissionId) && target) {
      const skorPerSoal: Record<string, number> = {};
      target.responses.forEach(r => {
        const maxS = resolveQuestionMaxScore(r.maxScore, r.questionType);
        skorPerSoal[r.questionId] = typeof r.manualScore === 'number' ? r.manualScore : r.correct ? maxS : 0;
      });
      void simpanPenilaianGuru(submissionId, {
        skor_per_soal: skorPerSoal,
        total: target.score,
        umpan_balik: feedback,
        responses: target.responses,
        manualScore: target.manualScore,
        remedial: nextRemedial,
        teacherVerified: true,
      });

      const studentId = target.studentId || '';
      const soalId = target.responses?.[0]?.questionId || target.caseId || null;
      const guruId = currentUser?.id && isUuid(currentUser.id) ? currentUser.id : '';
      if (guruId) {
        void nilaiDanKirim(
          targetRowIds,
          studentId,
          soalId,
          guruId,
          target.score,
          feedback,
          nextRemedial
        ).catch(() => {});
      }
    }
    showToast('Verifikasi & catatan jawaban berhasil disimpan!');
    recordAudit(currentUser?.name || 'Guru', 'SUBMISSION_VERIFIED', `Memverifikasi jawaban ${target?.studentName || submissionId}`, submissionId);
  };

  const gradeSubmission = (
    submissionId: string,
    payload: {
      responses?: ResponseItem[];
      manualScore?: number;
      finalScore: number;
      feedback: string;
      remedial?: boolean;
    }
  ) => {
    const target = submissionsRef.current.find(s => s.id === submissionId);
    const targetRowIds = target?.jawabanIds?.length ? target.jawabanIds : [submissionId];
    const nextRemedial = payload.remedial ?? Boolean(target?.remedialRecommended);
    const cleanFeedback = (payload.feedback || '').replace(/\s*\[AKSES_ULANG\]/g, '').trim();
    try {
      const map = JSON.parse(localStorage.getItem('mathtrace_retake_access_v1') || '{}') || {};
      map[submissionId] = nextRemedial;
      targetRowIds.forEach(rid => {
        map[rid] = nextRemedial;
      });
      localStorage.setItem('mathtrace_retake_access_v1', JSON.stringify(map));

      const gMap = JSON.parse(localStorage.getItem('mathtrace_grading_details_v1') || '{}') || {};
      gMap[submissionId] = {
        responses: payload.responses || target?.responses || [],
        finalScore: payload.finalScore,
      };
      localStorage.setItem('mathtrace_grading_details_v1', JSON.stringify(gMap));
    } catch {}

    setSubmissions(prev =>
      prev.map(s => {
        if (s.id !== submissionId) return s;
        return {
          ...s,
          score: payload.finalScore,
          manualScore: payload.manualScore,
          teacherFeedback: cleanFeedback,
          teacherVerified: true,
          gradingStatus: 'graded',
          remedialRecommended: nextRemedial,
          responses: payload.responses || s.responses,
        };
      })
    );

    if (isSupabaseConfigured && isUuid(submissionId)) {
      const resps = payload.responses || target?.responses || [];
      const skorPerSoal: Record<string, number> = {};
      resps.forEach(r => {
        const maxS = resolveQuestionMaxScore(r.maxScore, r.questionType);
        skorPerSoal[r.questionId] = typeof r.manualScore === 'number' ? r.manualScore : r.correct ? maxS : 0;
      });
      void simpanPenilaianGuru(submissionId, {
        skor_per_soal: skorPerSoal,
        total: payload.finalScore,
        umpan_balik: cleanFeedback,
        responses: resps,
        manualScore: payload.manualScore,
        remedial: nextRemedial,
        teacherVerified: true,
      });

      const studentId = target?.studentId || '';
      const soalId = resps?.[0]?.questionId || target?.caseId || null;
      const guruId = currentUser?.id && isUuid(currentUser.id) ? currentUser.id : '';
      if (guruId) {
        void nilaiDanKirim(
          targetRowIds,
          studentId,
          soalId,
          guruId,
          payload.finalScore,
          cleanFeedback,
          nextRemedial
        ).catch(() => {});
      }
    }
    showToast('Nilai dan umpan balik berhasil dikirim ke siswa!');
    recordAudit(currentUser?.name || 'Guru', 'SUBMISSION_GRADED', `Menilai jawaban ${target?.studentName || submissionId} (skor ${payload.finalScore}%)`, submissionId);
  };

  const deleteSubmission = async (submissionId: string) => {
    const target = submissionsRef.current.find(s => s.id === submissionId);
    const targetRowIds = target?.jawabanIds?.length ? target.jawabanIds : [submissionId];
    setSubmissions(prev => prev.filter(s => s.id !== submissionId));

    try {
      const rMap = JSON.parse(localStorage.getItem('mathtrace_retake_access_v1') || '{}') || {};
      delete rMap[submissionId];
      targetRowIds.forEach(rid => {
        delete rMap[rid];
      });
      localStorage.setItem('mathtrace_retake_access_v1', JSON.stringify(rMap));

      const gMap = JSON.parse(localStorage.getItem('mathtrace_grading_details_v1') || '{}') || {};
      delete gMap[submissionId];
      targetRowIds.forEach(rid => {
        delete gMap[rid];
      });
      localStorage.setItem('mathtrace_grading_details_v1', JSON.stringify(gMap));
    } catch {}

    if (isSupabaseConfigured && isUuid(submissionId)) {
      const soalIds = (target?.responses || []).map(r => r.questionId).filter(Boolean);
      await Promise.all([
        hapusJawaban(targetRowIds, target?.studentId, soalIds.length > 0 ? soalIds : target?.caseId || null),
        deleteSubmissionInSupabase(submissionId),
      ]);
    }

    showToast('Data jawaban siswa berhasil dihapus.');
    recordAudit(
      currentUser?.name || 'Guru',
      'SUBMISSION_DELETED',
      `Menghapus data pengumpulan ${target?.studentName || submissionId} (${target?.caseTitle || '-'})`,
      submissionId
    );
  };

  // Student accounts
  const addStudentAccount = async (payload: {
    name: string;
    username: string;
    password: string;
    classCode: string;
  }): Promise<ValidationResult> => {
    const cleanName = payload.name.trim();
    const cleanUsername = payload.username.trim();
    if (!cleanName || !cleanUsername || !payload.password) {
      return { success: false, message: 'Nama lengkap, username, dan kata sandi siswa wajib diisi.' };
    }

    const targetClass = classesRef.current.find(
      c => c.code.toUpperCase() === payload.classCode.trim().toUpperCase()
    );
    const targetClassName = targetClass?.name || payload.classCode || 'X-A';

    if (isSupabaseConfigured) {
      try {
        let kelasId = targetClass?.id && isUuid(targetClass.id) ? targetClass.id : null;
        const resList = await tambahSiswa({
          nama: cleanName,
          username: cleanUsername,
          password: payload.password,
          kelas_id: kelasId || undefined,
        });
        if (resList) {
          void loadAllDataFromSupabase();
          return { success: true };
        }
      } catch (err: any) {
        console.warn('tambahSiswa direct fallback:', err?.message);
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        let kelasId = targetClass?.id && isUuid(targetClass.id) ? targetClass.id : null;
        if (!kelasId) {
          const ensured = await ensureKelasInSupabase({
            kode_kelas: payload.classCode,
            nama: targetClassName,
            tingkat: targetClass?.grade || 'Fase E / Kelas X',
          });
          if (ensured?.id) {
            kelasId = ensured.id;
            setClasses(prev => {
              const exists = prev.some(c => c.code.toUpperCase() === ensured.kode_kelas.toUpperCase());
              if (exists) {
                return prev.map(c =>
                  c.code.toUpperCase() === ensured.kode_kelas.toUpperCase()
                    ? { ...c, id: ensured.id, code: ensured.kode_kelas, name: ensured.nama }
                    : c
                );
              }
              return [
                ...prev,
                {
                  id: ensured.id,
                  code: ensured.kode_kelas,
                  name: ensured.nama,
                  grade: ensured.tingkat,
                  academicYear: '2025/2026',
                  isActive: ensured.pendaftaran_dibuka,
                  teacherId: ensured.guru_id,
                  studentCount: 0,
                  students: [],
                },
              ];
            });
          }
        }

        if (!kelasId) {
          return {
            success: false,
            message: 'Kelas tujuan belum tersimpan di Supabase. Silakan buat ruang kelas terlebih dahulu.',
          };
        }

        const sbRes = await createSiswaAkunSupabase({
          name: cleanName,
          username: cleanUsername,
          password: payload.password,
          kelasId,
        });

        if (sbRes.success && sbRes.student) {
          hasSyncedStudentsRef.current = true;
          setStudentsList(prev => [sbRes.student!, ...prev.filter(s => s.id !== sbRes.student!.id)]);
          void loadAllDataFromSupabase();
          return { success: true };
        }

        if (!sbRes.unavailable) {
          return {
            success: false,
            message: sbRes.message || 'Gagal menyimpan akun siswa ke Supabase.',
          };
        }
      }
    }

    if (authToken) {
      try {
        const res = await fetch('/api/teacher/students', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            name: cleanName,
            username: cleanUsername,
            password: payload.password,
            classCode: payload.classCode,
            className: targetClassName,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success) {
          return { success: false, message: data?.message || 'Gagal menambahkan akun siswa.' };
        }
        hasSyncedStudentsRef.current = true;
        setStudentsList(prev => [...prev, data.student]);
        return { success: true };
      } catch {
        // Fallback to local state if server call fails
      }
    }

    const newSt: StudentAccount = {
      id: `usr_siswa_${Date.now()}`,
      username: cleanUsername,
      name: cleanName,
      role: 'siswa',
      classCode: payload.classCode,
      className: targetClassName,
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    hasSyncedStudentsRef.current = true;
    setStudentsList(prev => [...prev, newSt]);
    return { success: true };
  };

  const updateStudentAccount = async (
    id: string,
    payload: { name: string; username: string; classCode: string; status: 'active' | 'inactive'; newPassword?: string }
  ): Promise<ValidationResult> => {
    const targetClass = classesRef.current.find(
      c => c.code.toUpperCase() === payload.classCode.trim().toUpperCase()
    );
    const targetClassName = targetClass?.name || payload.classCode || 'X-A';

    if (isSupabaseConfigured && isUuid(id)) {
      try {
        await editSiswa(id, {
          nama: payload.name.trim(),
          username: payload.username.trim(),
          is_active: payload.status === 'active',
          password: payload.newPassword || undefined,
        });
        hasSyncedStudentsRef.current = true;
        setStudentsList(prev =>
          prev.map(s =>
            s.id === id
              ? { ...s, name: payload.name, username: payload.username, classCode: payload.classCode, className: targetClassName, status: payload.status }
              : s
          )
        );
        void loadAllDataFromSupabase();
        return { success: true };
      } catch (err: any) {
        console.warn('editSiswa direct fallback:', err?.message);
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        let kelasId = targetClass?.id && isUuid(targetClass.id) ? targetClass.id : null;
        if (!kelasId) {
          const ensured = await ensureKelasInSupabase({
            kode_kelas: payload.classCode,
            nama: targetClassName,
            tingkat: targetClass?.grade || 'Fase E / Kelas X',
          });
          kelasId = ensured?.id || null;
        }
        if (!kelasId) {
          return { success: false, message: 'Kelas tujuan tidak ditemukan di Supabase.' };
        }

        const sbRes = await updateSiswaAkunSupabase({
          id,
          name: payload.name,
          username: payload.username,
          kelasId,
          status: payload.status,
          newPassword: payload.newPassword,
        });
        if (sbRes.success && sbRes.student) {
          hasSyncedStudentsRef.current = true;
          setStudentsList(prev => prev.map(s => (s.id === id ? sbRes.student! : s)));
          void loadAllDataFromSupabase();
          return { success: true };
        }
        if (!sbRes.unavailable) {
          return { success: false, message: sbRes.message || 'Gagal memperbarui akun siswa di Supabase.' };
        }
      }
    }

    if (authToken) {
      try {
        const res = await fetch(`/api/teacher/students/${encodeURIComponent(id)}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            ...payload,
            className: targetClassName,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.success) {
          return { success: false, message: data?.message || 'Gagal memperbarui akun siswa.' };
        }
        hasSyncedStudentsRef.current = true;
        setStudentsList(prev => prev.map(s => (s.id === id ? data.student : s)));
        return { success: true };
      } catch {
        // Fallback to local state if server call fails
      }
    }

    hasSyncedStudentsRef.current = true;
    setStudentsList(prev =>
      prev.map(s =>
        s.id === id
          ? { ...s, name: payload.name, username: payload.username, classCode: payload.classCode, className: targetClassName, status: payload.status }
          : s
      )
    );
    return { success: true };
  };

  const deleteStudentAccount = async (id: string): Promise<ValidationResult> => {
    if (isSupabaseConfigured && isUuid(id)) {
      try {
        await hapusSiswa(id);
        hasSyncedStudentsRef.current = true;
        setStudentsList(prev => prev.filter(s => s.id !== id));
        void loadAllDataFromSupabase();
        return { success: true };
      } catch (err: any) {
        console.warn('hapusSiswa direct fallback:', err?.message);
      }

      const deleted = await deleteSiswaAkunSupabase(id);
      if (deleted) {
        hasSyncedStudentsRef.current = true;
        setStudentsList(prev => prev.filter(s => s.id !== id));
        void loadAllDataFromSupabase();
        return { success: true };
      }
    }

    if (authToken) {
      try {
        const res = await fetch(`/api/teacher/students/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          return { success: false, message: data?.message || 'Gagal menghapus akun siswa.' };
        }
      } catch {
        // Fallback to local state if server call fails
      }
    }
    hasSyncedStudentsRef.current = true;
    setStudentsList(prev => prev.filter(s => s.id !== id));
    return { success: true };
  };

  // Classrooms
  const addClassRoom = (newClass: ClassRoom) => {
    setClasses(prev => syncClassesWithStudents([...prev, newClass], studentsListRef.current));
    if (isSupabaseConfigured) {
      void tambahKelas({
        nama_kelas: newClass.name,
        kode_kelas: newClass.code,
        tingkat: newClass.grade,
        fase: 'Fase E',
        guru_id: currentUserRef.current?.id,
      }).then((createdList) => {
        if (Array.isArray(createdList)) {
          const matched = createdList.find(k => k.kode_kelas.toUpperCase() === newClass.code.toUpperCase());
          if (matched?.id) {
            setClasses(prev =>
              prev.map(c =>
                c.code.toUpperCase() === newClass.code.toUpperCase()
                  ? { ...c, id: matched.id, code: matched.kode_kelas || c.code }
                  : c
              )
            );
          }
        }
        void loadAllDataFromSupabase();
      }).catch(() => {});
    }
    if (authToken) {
      void fetch('/api/classes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          code: newClass.code,
          name: newClass.name,
          grade: newClass.grade,
        }),
      }).catch(() => {});
    }
    showToast('Kelas baru berhasil ditambahkan!');
    recordAudit(currentUser?.name || 'Guru', 'CLASS_CREATED', `Membuat kelas baru: ${newClass.name} (${newClass.code})`, newClass.code);
  };

  const toggleActiveClass = (code: string) => {
    const existing = classesRef.current.find(c => c.code === code);
    const nextActive = existing ? !existing.isActive : false;
    setClasses(prev =>
      prev.map(c => (c.code === code ? { ...c, isActive: !c.isActive } : c))
    );
    if (isSupabaseConfigured && existing?.id) {
      void editKelas(existing.id, { is_active: nextActive }).then(() => {
        void loadAllDataFromSupabase();
      }).catch(() => {});
    }
    if (authToken) {
      void fetch(`/api/classes/${encodeURIComponent(code)}/toggle`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    if (isSupabaseConfigured) {
      void updateKelasByCode(code, { pendaftaran_dibuka: nextActive });
    }
  };

  const updateClassName = (code: string, newName: string) => {
    setClasses(prev =>
      prev.map(c => (c.code === code ? { ...c, name: newName } : c))
    );
    const target = classesRef.current.find(c => c.code === code);
    if (isSupabaseConfigured && target?.id) {
      void editKelas(target.id, { nama_kelas: newName }).then(() => {
        void loadAllDataFromSupabase();
      }).catch(() => {});
    }
    if (authToken) {
      void fetch(`/api/classes/${encodeURIComponent(code)}/rename`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ name: newName }),
      }).catch(() => {});
    }
    if (isSupabaseConfigured) {
      void updateKelasByCode(code, { nama: newName });
    }
  };

  const deleteClassRoom = (code: string) => {
    const target = classesRef.current.find(c => c.code === code);
    setClasses(prev => prev.filter(c => c.code !== code));
    if (isSupabaseConfigured && target?.id) {
      void hapusKelas(target.id).then(() => {
        void loadAllDataFromSupabase();
      }).catch(() => {});
    }
    if (authToken) {
      void fetch(`/api/classes/${encodeURIComponent(code)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    if (isSupabaseConfigured) {
      void deleteKelasByCode(code);
    }
    showToast('Kelas berhasil dihapus!', 'info');
    recordAudit(currentUser?.name || 'Guru', 'CLASS_DELETED', `Menghapus kelas ${code}`, code);
  };

  const resetToDefaults = () => {
    if (isSupabaseConfigured) {
      void resetDataSistem().then(() => {
        void loadAllDataFromSupabase();
      }).catch(err => console.error('Error resetDataSistem:', err));
    }
    setCases(DEFAULT_CASES);
    setClasses(DEFAULT_CLASSES);
    setSubmissions(INITIAL_SUBMISSIONS);
  };

  const exportDatabaseJson = () => {
    const data = { cases, classes, submissions, assessments, exercises };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mathtrace_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  const importDatabaseJson = (jsonString: string): boolean => {
    try {
      const parsed = JSON.parse(jsonString);
      if (parsed.cases) setCases(parsed.cases);
      if (parsed.classes) setClasses(parsed.classes);
      return true;
    } catch {
      return false;
    }
  };

  // Backward-compat helpers
  const [studentProfile, setStudentProfile] = useState<StudentProfile>({
    name: 'Siswa Pengguna',
    classRoom: 'X-A',
    absentNo: '01',
    classCode: 'MT-7K9P',
  });

  const updateStudentProfile = (p: Partial<StudentProfile>) => {
    setStudentProfile(prev => ({ ...prev, ...p }));
  };

  const validateAndJoinClass = (name: string, classCodeInput: string): ValidationResult => {
    return { success: true };
  };

  const logoutStudent = () => {
    logout();
  };

  const switchRole = (role: 'admin' | 'guru' | 'siswa') => {
    if (currentUser) {
      setCurrentUser({ ...currentUser, role });
    }
  };

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        setTheme,
        currentUser,
        authToken,
        loginWithCredentials,
        loginAsStudent,
        applyDirectStudentSession,
        logout,
        accessDeniedMessage,
        clearAccessDeniedMessage,
        cases,
        submissions,
        classes,
        auditLogs,
        activeTab,
        setActiveTab,
        navigateWithRoleCheck,
        studentExamFilter,
        setStudentExamFilter,
        inProgressExamKeys,
        activeCaseId,
        activeExerciseId,
        activeSubmissionId,
        startAssessment,
        submitAssessment,
        viewSubmission,
        createModule,
        updateModule,
        deleteCustomModule,
        saveQuestion,
        duplicateQuestion,
        toggleQuestionPublished,
        bulkSaveQuestions,
        deleteQuestion,
        applyDefaultScoresToModule,
        applyDefaultScoresToAllModules,
        assessments,
        saveAssessment,
        toggleAssessmentActive,
        exercises,
        saveExercise,
        updateExerciseStatus,
        deleteExercise,
        startExercise,
        submitExerciseWork,
        verifySubmission,
        gradeSubmission,
        deleteSubmission,
        studentsList,
        addStudentAccount,
        updateStudentAccount,
        deleteStudentAccount,
        addClassRoom,
        toggleActiveClass,
        updateClassName,
        deleteClassRoom,
        resetToDefaults,
        exportDatabaseJson,
        importDatabaseJson,
        userRole: currentUser ? (currentUser.role === 'guru' ? 'teacher' : currentUser.role === 'admin' ? 'admin' : 'student') : null,
        setUserRole: () => {},
        studentSession: currentUser?.role === 'siswa' ? {
          studentId: currentUser.id,
          name: currentUser.name,
          classCode: currentUser.classCode || 'MT-7K9P',
          className: currentUser.className || 'Fase E-1 / Kelas X-A',
          loginTime: new Date().toISOString(),
        } : null,
        studentProfile,
        updateStudentProfile,
        validateAndJoinClass,
        logoutStudent,
        switchRole,
        adminPendingTeachersCount,
        adminNewSuspiciousCount,
        refreshAdminCounters,
        adminActivityFilterUser,
        setAdminActivityFilterUser,
        navigateToAdminActivity,
        onlineUsers,
        latestHighSeverityAlert,
        clearLatestHighSeverityAlert,
        toast,
        showToast,
        syncAllQuestionsToSupabase,
        isDataHydrating,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
