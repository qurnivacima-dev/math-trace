import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp, calculateTraceQuadrant } from '../context/AppContext';
import { CheatingViolationLog, CheatingViolationType, Question, QuestionType, ResponseItem } from '../types';
import {
  isImageFileType,
  isSafeFileUrl,
} from '../lib/fileValidation';
import {
  clearExamDraft,
  loadExamDraft,
  resolveStudentDraftIdentity,
  saveExamDraft,
} from '../lib/examDraft';
import { simpanLogKecuranganBatch } from '../lib/mathtraceSupabase';
import { formatScoreValue, resolveQuestionMaxScore, sanitizeModuleName } from '../lib/scoring';
import { formatRealtimeDateTime } from '../lib/dateUtils';
import { MathRenderer } from './MathRenderer';
import { MathFieldInput } from './MathFieldInput';
import { AttachmentUploadWithCamera, AttachmentValue } from './AttachmentUploadWithCamera';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  AlertCircle,
  FileText,
  Download,
  Lock,
  CheckCircle2,
  Save,
  ShieldAlert,
  ShieldCheck,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeShortAnswer(val: string): string {
  return (val || '')
    .replace(/\\text\{([^}]*)\}/g, '$1')
    .replace(/\\left|\\right/g, '')
    .replace(/\s+/g, '')
    .toLowerCase()
    .trim();
}

function hasMeaningfulMathOrText(val: string): boolean {
  return (val || '').replace(/\\text\{([^}]*)\}/g, '$1').trim().length > 0;
}

function getCleanMcOptions(q: Question): string[] {
  if (!Array.isArray(q.opts)) return [];
  return q.opts.filter(o => typeof o === 'string' && o.trim().length > 0);
}

function resolveQuestionType(q: Question): QuestionType {
  const qt = q.questionType || 'mc';
  if (qt === 'mc' && getCleanMcOptions(q).length === 0) {
    return 'essay';
  }
  return qt;
}

function upsertResponse(list: ResponseItem[], item: ResponseItem): ResponseItem[] {
  const idx = list.findIndex(r => r.questionId === item.questionId);
  if (idx === -1) return [...list, item];
  const next = [...list];
  next[idx] = item;
  return next;
}

function deduplicateResponses(list: ResponseItem[]): ResponseItem[] {
  const map = new Map<string, ResponseItem>();
  for (const item of list) {
    if (item && item.questionId) {
      map.set(item.questionId, item);
    }
  }
  return Array.from(map.values());
}

export const AssessmentRoom: React.FC = () => {
  const {
    cases,
    exercises,
    assessments,
    classes,
    activeCaseId,
    activeExerciseId,
    setActiveTab,
    submitAssessment,
    submitExerciseWork,
    submissions,
    studentProfile,
    studentSession,
    currentUser,
    isDataHydrating,
  } = useApp();

  const activeExercise = activeExerciseId
    ? exercises.find(e => e.id === activeExerciseId) || null
    : null;
  const targetCaseId = activeExercise?.caseId || activeCaseId;
  const currentCase = targetCaseId
    ? cases.find(c => c.id === targetCaseId) || null
    : cases[0] || null;

  const studentClassCode = currentUser?.classCode || '12345E';
  const studentIdentity = resolveStudentDraftIdentity(currentUser, studentSession, studentProfile);
  const examKey = activeExercise
    ? `ex:${activeExercise.id}`
    : currentCase
    ? `case:${currentCase.id}`
    : null;
  const compositeKey = examKey ? `${studentIdentity}::${examKey}` : null;

  // Keep question order stable across pauses, tab switches, and page refreshes
  const stableOrderRef = useRef<{ signature: string; orderedIds: string[] } | null>(null);

  const questionsList: Question[] = useMemo(() => {
    if (!currentCase) return [];
    const published = currentCase.questions.filter(q => q.isPublished !== false);

    let base: Question[] = published;
    let shouldShuffle = false;

    if (activeExercise) {
      if (activeExercise.questionIds.length === 0) return [];
      base = published.filter(q => activeExercise.questionIds.includes(q.id));
      shouldShuffle = Boolean(activeExercise.shuffleQuestions);
    } else {
      const matchingAsm = assessments.find(
        a =>
          a.caseId === currentCase.id &&
          a.isActive &&
          (a.targetClassCodes.length === 0 || a.targetClassCodes.includes(studentClassCode))
      );
      if (matchingAsm && matchingAsm.questionIds.length > 0) {
        const subset = published.filter(q => matchingAsm.questionIds.includes(q.id));
        if (subset.length > 0) base = subset;
      }
      shouldShuffle = Boolean(matchingAsm?.shuffleQuestions);
    }

    const baseSignature = `${compositeKey || 'none'}::${base.map(q => q.id).join(',')}`;
    if (stableOrderRef.current?.signature === baseSignature) {
      const byId = new Map(base.map(q => [q.id, q]));
      const ordered = stableOrderRef.current.orderedIds
        .map(id => byId.get(id))
        .filter((q): q is Question => Boolean(q));
      const extras = base.filter(q => !stableOrderRef.current!.orderedIds.includes(q.id));
      return [...ordered, ...extras];
    }

    const savedDraft = examKey ? loadExamDraft(studentIdentity, examKey) : null;
    if (savedDraft && savedDraft.questionOrderIds.length > 0) {
      const byId = new Map(base.map(q => [q.id, q]));
      const ordered = savedDraft.questionOrderIds
        .map(id => byId.get(id))
        .filter((q): q is Question => Boolean(q));
      const seen = new Set(ordered.map(q => q.id));
      const extras = base.filter(q => !seen.has(q.id));
      const finalOrder = [...ordered, ...extras];
      stableOrderRef.current = {
        signature: baseSignature,
        orderedIds: finalOrder.map(q => q.id),
      };
      return finalOrder;
    }

    const finalOrder = shouldShuffle ? shuffleArray(base) : base;
    stableOrderRef.current = {
      signature: baseSignature,
      orderedIds: finalOrder.map(q => q.id),
    };
    return finalOrder;
  }, [currentCase, activeExercise, assessments, studentClassCode, compositeKey, examKey, studentIdentity]);

  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [shortAnswerInput, setShortAnswerInput] = useState('');
  const [essayInput, setEssayInput] = useState('');
  const [qFileName, setQFileName] = useState<string | undefined>(undefined);
  const [qFileType, setQFileType] = useState<string | undefined>(undefined);
  const [qFileUrl, setQFileUrl] = useState<string | undefined>(undefined);
  const [qFilePath, setQFilePath] = useState<string | undefined>(undefined);
  const [recordedResponses, setRecordedResponses] = useState<ResponseItem[]>([]);

  // Standalone Exercise Upload States
  const [exUploadName, setExUploadName] = useState<string | undefined>(undefined);
  const [exUploadType, setExUploadType] = useState<string | undefined>(undefined);
  const [exUploadSize, setExUploadSize] = useState<number | undefined>(undefined);
  const [exUploadUrl, setExUploadUrl] = useState<string | undefined>(undefined);
  const [exUploadPath, setExUploadPath] = useState<string | undefined>(undefined);
  const [exNote, setExNote] = useState('');

  // Cheating detection states
  const [violationLogs, setViolationLogs] = useState<CheatingViolationLog[]>([]);
  const [cheatWarning, setCheatWarning] = useState<{
    label: string;
    count: number;
    timestamp: string;
  } | null>(null);
  const [showViolationLogModal, setShowViolationLogModal] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [pendingResponses, setPendingResponses] = useState<ResponseItem[] | null>(null);
  const [pendingStandalone, setPendingStandalone] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);

  const hydratedCompositeKeyRef = useRef<string | null>(null);
  const submittedRef = useRef<boolean>(false);
  const suppressCheatBlurRef = useRef<boolean>(false);
  const isAwayRef = useRef<boolean>(false);
  const violationCountRef = useRef<number>(0);
  const sessionRefRef = useRef<string>(
    `sesi-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );
  const syncedViolationIdsRef = useRef<Set<string>>(new Set());
  const lastClipboardEventRef = useRef<{ type: string; at: number }>({ type: '', at: 0 });
  const wasFullscreenActiveRef = useRef<boolean>(
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const questionIndexRef = useRef<number>(0);
  questionIndexRef.current = questionIndex;
  const violationLogsRef = useRef<CheatingViolationLog[]>([]);
  violationLogsRef.current = violationLogs;

  const activeQuestionForRef = questionsList[questionIndex] || questionsList[0];
  const resolvedStudentName =
    studentSession?.name || currentUser?.name || studentProfile.name || 'Siswa';
  const resolvedTeacherId =
    classes.find(c => c.code === studentClassCode)?.teacherId || null;
  const resolvedExamTitle = activeExercise?.title || currentCase?.title || 'Ujian Matematika';

  const currentUserIdRef = useRef<string>(currentUser?.id || '');
  currentUserIdRef.current = currentUser?.id || '';
  const studentNameRef = useRef<string>(resolvedStudentName);
  studentNameRef.current = resolvedStudentName;
  const studentClassCodeRef = useRef<string>(studentClassCode);
  studentClassCodeRef.current = studentClassCode;
  const currentQuestionIdRef = useRef<string | null>(activeQuestionForRef?.id || null);
  currentQuestionIdRef.current = activeQuestionForRef?.id || null;
  const examTitleRef = useRef<string>(resolvedExamTitle);
  examTitleRef.current = resolvedExamTitle;
  const teacherIdRef = useRef<string | null>(resolvedTeacherId);
  teacherIdRef.current = resolvedTeacherId;

  // Check if exam is already submitted & locked
  const existingLockedSub = useMemo(() => {
    if (currentUser?.role !== 'siswa' || (!activeExercise && !currentCase)) return null;
    const curName = studentSession ? studentSession.name : (currentUser?.name || studentProfile.name);
    const currentQIds = new Set((currentCase?.questions || []).map(q => q.id));
    const existingSub = activeExercise
      ? submissions.find(
          s => s.exerciseId === activeExercise.id && s.studentName.toLowerCase() === curName.toLowerCase()
        )
      : submissions.find(
          s =>
            !s.exerciseId &&
            s.studentName.toLowerCase() === curName.toLowerCase() &&
            (s.caseId === currentCase?.id ||
              currentQIds.has(s.caseId) ||
              s.responses.some(r => currentQIds.has(r.questionId)))
        );
    if (existingSub && !(existingSub.teacherVerified && existingSub.remedialRecommended)) {
      return existingSub;
    }
    return null;
  }, [currentUser, studentSession, studentProfile.name, activeExercise, currentCase, submissions]);

  const applyInputsForQuestion = (
    q: Question | undefined,
    responses: ResponseItem[],
    draftCurrent?: {
      questionId: string;
      selectedAnswer: number | null;
      shortAnswerInput: string;
      essayInput: string;
      qFileName?: string;
      qFileType?: string;
      qFileUrl?: string;
      qFilePath?: string;
    } | null
  ) => {
    if (!q) {
      setSelectedAnswer(null);
      setShortAnswerInput('');
      setEssayInput('');
      setQFileName(undefined);
      setQFileType(undefined);
      setQFileUrl(undefined);
      setQFilePath(undefined);
      return;
    }

    if (draftCurrent && draftCurrent.questionId === q.id) {
      setSelectedAnswer(draftCurrent.selectedAnswer ?? null);
      setShortAnswerInput(draftCurrent.shortAnswerInput || '');
      setEssayInput(draftCurrent.essayInput || '');
      setQFileName(draftCurrent.qFileName);
      setQFileType(draftCurrent.qFileType);
      setQFileUrl(draftCurrent.qFileUrl);
      setQFilePath(draftCurrent.qFilePath);
      return;
    }

    const existing = responses.find(r => r.questionId === q.id);
    if (!existing) {
      setSelectedAnswer(null);
      setShortAnswerInput('');
      setEssayInput('');
      setQFileName(undefined);
      setQFileType(undefined);
      setQFileUrl(undefined);
      setQFilePath(undefined);
      return;
    }

    const qt = resolveQuestionType(q);
    if (qt === 'mc' || qt === 'true_false') {
      setSelectedAnswer(typeof existing.answerIndex === 'number' ? existing.answerIndex : null);
      setShortAnswerInput('');
      setEssayInput('');
      setQFileName(undefined);
      setQFileType(undefined);
      setQFileUrl(undefined);
      setQFilePath(undefined);
    } else if (qt === 'short_answer') {
      setSelectedAnswer(null);
      setShortAnswerInput(existing.answerText || '');
      setEssayInput('');
      setQFileName(existing.attachmentName);
      setQFileType(existing.attachmentType);
      setQFileUrl(existing.attachmentUrl);
      setQFilePath(existing.attachmentPath);
    } else if (qt === 'essay') {
      setSelectedAnswer(null);
      setShortAnswerInput('');
      setEssayInput(existing.essayAnswer || existing.answerText || '');
      setQFileName(existing.attachmentName);
      setQFileType(existing.attachmentType);
      setQFileUrl(existing.attachmentUrl);
      setQFilePath(existing.attachmentPath);
    } else {
      setSelectedAnswer(null);
      setShortAnswerInput('');
      setEssayInput('');
      setQFileName(existing.attachmentName);
      setQFileType(existing.attachmentType);
      setQFileUrl(existing.attachmentUrl);
      setQFilePath(existing.attachmentPath);
    }
  };

  // Hydrate saved draft progress when entering / resuming an exam or refreshing the page
  useEffect(() => {
    if (!compositeKey || !examKey || isDataHydrating) return;
    if (activeExerciseId && !activeExercise) return;
    if (!activeExercise && activeCaseId && !currentCase) return;
    if (!activeExercise && questionsList.length === 0) return;
    if (hydratedCompositeKeyRef.current === compositeKey) return;

    submittedRef.current = false;
    setSubmitSuccess(false);
    setErrorMsg(null);

    if (existingLockedSub) {
      clearExamDraft(studentIdentity, examKey);
      violationCountRef.current = 0;
      syncedViolationIdsRef.current = new Set();
      isAwayRef.current = false;
      hydratedCompositeKeyRef.current = compositeKey;
      return;
    }

    const savedDraft = loadExamDraft(studentIdentity, examKey);
    if (savedDraft) {
      const validIds = new Set(questionsList.map(q => q.id));
      const cleanResponses = deduplicateResponses(
        savedDraft.recordedResponses.filter(r => validIds.has(r.questionId))
      );
      const safeIndex =
        questionsList.length > 0
          ? Math.min(Math.max(0, savedDraft.questionIndex), questionsList.length - 1)
          : 0;

      setRecordedResponses(cleanResponses);
      setQuestionIndex(safeIndex);

      if (questionsList.length > 0) {
        applyInputsForQuestion(questionsList[safeIndex], cleanResponses, savedDraft.currentDraft);
      }

      if (savedDraft.standaloneDraft) {
        setExUploadName(savedDraft.standaloneDraft.exUploadName);
        setExUploadType(savedDraft.standaloneDraft.exUploadType);
        setExUploadSize(savedDraft.standaloneDraft.exUploadSize);
        setExUploadUrl(savedDraft.standaloneDraft.exUploadUrl);
        setExUploadPath(savedDraft.standaloneDraft.exUploadPath);
        setExNote(savedDraft.standaloneDraft.exNote || '');
      } else {
        setExUploadName(undefined);
        setExUploadType(undefined);
        setExUploadSize(undefined);
        setExUploadUrl(undefined);
        setExUploadPath(undefined);
        setExNote('');
      }
      const restoredLogs = Array.isArray(savedDraft.violationLogs) ? savedDraft.violationLogs : [];
      sessionRefRef.current =
        savedDraft.sessionRef || `sesi-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      syncedViolationIdsRef.current = new Set(
        Array.isArray(savedDraft.syncedViolationIds) ? savedDraft.syncedViolationIds : []
      );
      violationCountRef.current = restoredLogs.length;
      violationLogsRef.current = restoredLogs;
      isAwayRef.current = false;
      setViolationLogs(restoredLogs);
      setLastSavedTime(savedDraft.updatedAt);
    } else {
      setRecordedResponses([]);
      setQuestionIndex(0);
      applyInputsForQuestion(undefined, [], null);
      setExUploadName(undefined);
      setExUploadType(undefined);
      setExUploadSize(undefined);
      setExUploadUrl(undefined);
      setExUploadPath(undefined);
      setExNote('');
      sessionRefRef.current = `sesi-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      syncedViolationIdsRef.current = new Set();
      violationCountRef.current = 0;
      violationLogsRef.current = [];
      isAwayRef.current = false;
      setViolationLogs([]);
      setLastSavedTime(null);
    }

    hydratedCompositeKeyRef.current = compositeKey;
  }, [
    compositeKey,
    examKey,
    studentIdentity,
    isDataHydrating,
    activeExerciseId,
    activeExercise,
    activeCaseId,
    currentCase,
    questionsList,
    existingLockedSub,
  ]);

  // Auto-save exam draft whenever answers, index, notes, or violation logs change
  useEffect(() => {
    if (!compositeKey || !examKey) return;
    if (hydratedCompositeKeyRef.current !== compositeKey) return;
    if (submitSuccess || submittedRef.current || existingLockedSub) return;

    const currentQ = questionsList[questionIndex];
    const now = new Date().toISOString();
    const ok = saveExamDraft(studentIdentity, {
      examKey,
      sessionRef: sessionRefRef.current,
      questionOrderIds: questionsList.map(q => q.id),
      questionIndex,
      recordedResponses,
      currentDraft: currentQ
        ? {
            questionId: currentQ.id,
            selectedAnswer,
            shortAnswerInput,
            essayInput,
            qFileName,
            qFileType,
            qFileUrl,
            qFilePath,
          }
        : null,
      standaloneDraft: activeExercise && questionsList.length === 0
        ? {
            exUploadName,
            exUploadType,
            exUploadSize,
            exUploadUrl,
            exUploadPath,
            exNote,
          }
        : null,
      violationLogs,
      syncedViolationIds: Array.from(syncedViolationIdsRef.current),
      updatedAt: now,
    });
    if (ok) {
      setLastSavedTime(now);
    }
  }, [
    compositeKey,
    examKey,
    studentIdentity,
    questionsList,
    questionIndex,
    recordedResponses,
    selectedAnswer,
    shortAnswerInput,
    essayInput,
    qFileName,
    qFileType,
    qFileUrl,
    qFilePath,
    activeExercise,
    exUploadName,
    exUploadType,
    exUploadSize,
    exUploadUrl,
    exUploadPath,
    exNote,
    violationLogs,
    submitSuccess,
    existingLockedSub,
  ]);

  // Lock check for active exercise
  const isExerciseLocked = useMemo(() => {
    if (!activeExercise) return false;
    if (activeExercise.status !== 'active') return true;
    if (
      activeExercise.deadlineAt &&
      !activeExercise.allowLate &&
      Date.now() > new Date(activeExercise.deadlineAt).getTime()
    ) {
      return true;
    }
    return false;
  }, [activeExercise]);

  // Cheating detection monitor (only active for students taking an active unlocked assessment)
  const shouldMonitorCheating = Boolean(
    currentUser?.role === 'siswa' &&
      !existingLockedSub &&
      !submitSuccess &&
      !isExerciseLocked &&
      ((activeExercise && questionsList.length === 0) || (currentCase && questionsList.length > 0))
  );

  useEffect(() => {
    if (!shouldMonitorCheating) return;

    // Sinkronkan status awal saat listener dipasang
    isAwayRef.current =
      typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false;

    const recordViolation = (type: CheatingViolationType, label: string, details?: string) => {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const nextCount = violationCountRef.current + 1;
      violationCountRef.current = nextCount;

      const entry: CheatingViolationLog = {
        id: `viol-${nowMs}-${nextCount}-${Math.random().toString(36).slice(2, 6)}`,
        type,
        label,
        timestamp: nowIso,
        questionIndex: questionIndexRef.current,
        details,
      };

      const nextLogs = [...violationLogsRef.current, entry];
      violationLogsRef.current = nextLogs;
      setViolationLogs(nextLogs);
      setCheatWarning({ label, count: nextCount, timestamp: nowIso });

      if (currentUserIdRef.current) {
        void simpanLogKecuranganBatch({
          submissionRef: sessionRefRef.current,
          siswaId: currentUserIdRef.current,
          siswaNama: studentNameRef.current,
          kelasKode: studentClassCodeRef.current,
          soalId: currentQuestionIdRef.current,
          modulJudul: examTitleRef.current,
          guruId: teacherIdRef.current,
          logs: [entry],
          totalOverride: nextCount,
        }).then(synced => {
          if (synced) {
            syncedViolationIdsRef.current.add(entry.id);
          }
        });
      }
    };

    const handleStudentLeave = (type: CheatingViolationType, label: string) => {
      if (suppressCheatBlurRef.current) return;
      if (isAwayRef.current) return; // Abaikan event susulan selama siswa masih di luar halaman
      isAwayRef.current = true;
      recordViolation(type, label);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' || document.hidden) {
        handleStudentLeave('tab_switch', 'Pindah Tab / Minimize Layar');
      } else if (document.visibilityState === 'visible') {
        isAwayRef.current = false;
      }
    };

    const handleWindowBlur = () => {
      handleStudentLeave('window_blur', 'Keluar Fokus Jendela Ujian / Buka Aplikasi Lain');
    };

    const handleWindowFocus = () => {
      if (!document.hidden && document.visibilityState === 'visible') {
        isAwayRef.current = false;
      }
    };

    const recordClipboardAction = (type: CheatingViolationType, label: string) => {
      const nowMs = Date.now();
      // Cegah 1 aksi Ctrl+C/X/V memicu keydown + copy/cut/paste secara bersamaan (< 40ms)
      if (
        lastClipboardEventRef.current.type === type &&
        nowMs - lastClipboardEventRef.current.at < 40
      ) {
        return;
      }
      lastClipboardEventRef.current = { type, at: nowMs };
      recordViolation(type, label);
    };

    const handleCopy = (e: ClipboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      recordClipboardAction('copy_attempt', 'Percobaan Salin (Copy)');
    };

    const handleCut = (e: ClipboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      recordClipboardAction('cut_attempt', 'Percobaan Potong (Cut)');
    };

    const handlePaste = (e: ClipboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      recordClipboardAction('paste_attempt', 'Percobaan Tempel (Paste)');
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      recordViolation('right_click', 'Percobaan Klik Kanan');
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = (e.key || '').toLowerCase();
      const hasCtrlOrMeta = e.ctrlKey || e.metaKey;

      if (hasCtrlOrMeta && !e.altKey && key === 'c') {
        e.preventDefault();
        e.stopPropagation();
        recordClipboardAction('copy_attempt', 'Percobaan Salin (Ctrl/Cmd + C)');
        return;
      }
      if (hasCtrlOrMeta && !e.altKey && key === 'x') {
        e.preventDefault();
        e.stopPropagation();
        recordClipboardAction('cut_attempt', 'Percobaan Potong (Ctrl/Cmd + X)');
        return;
      }
      if (hasCtrlOrMeta && !e.altKey && key === 'v') {
        e.preventDefault();
        e.stopPropagation();
        recordClipboardAction('paste_attempt', 'Percobaan Tempel (Ctrl/Cmd + V)');
        return;
      }
      if (
        e.key === 'F12' ||
        (hasCtrlOrMeta && e.shiftKey && (key === 'i' || key === 'j' || key === 'c')) ||
        (hasCtrlOrMeta && key === 'u')
      ) {
        e.preventDefault();
        e.stopPropagation();
        recordViolation('devtools_attempt', 'Percobaan Buka Inspect / DevTools / Source');
        return;
      }
      if (e.key === 'PrintScreen' || (hasCtrlOrMeta && key === 'p')) {
        e.preventDefault();
        e.stopPropagation();
        recordViolation('devtools_attempt', 'Percobaan Screenshot / Cetak Halaman');
      }
    };

    const handleFullscreenChange = () => {
      const nowFull = Boolean(document.fullscreenElement);
      setIsFullscreen(nowFull);
      if (
        wasFullscreenActiveRef.current &&
        !nowFull &&
        !suppressCheatBlurRef.current &&
        !isAwayRef.current
      ) {
        recordViolation('fullscreen_exit', 'Keluar dari Mode Layar Penuh (Fullscreen)');
      }
      wasFullscreenActiveRef.current = nowFull;
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('copy', handleCopy, true);
    window.addEventListener('cut', handleCut, true);
    window.addEventListener('paste', handlePaste, true);
    window.addEventListener('contextmenu', handleContextMenu, true);
    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('copy', handleCopy, true);
      window.removeEventListener('cut', handleCut, true);
      window.removeEventListener('paste', handlePaste, true);
      window.removeEventListener('contextmenu', handleContextMenu, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [shouldMonitorCheating]);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        wasFullscreenActiveRef.current = true;
        setIsFullscreen(true);
      } else {
        wasFullscreenActiveRef.current = false;
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Browser disallowed programmatic fullscreen
    }
  };

  const handleCancelSubmit = () => {
    if (isSubmitting) return;
    setShowSubmitConfirm(false);
    setPendingResponses(null);
    setPendingStandalone(false);
  };

  const handleConfirmSubmit = () => {
    if (isSubmitting) return;
    setErrorMsg(null);
    setIsSubmitting(true);
    const currentViolationLogs = [...violationLogsRef.current];
    const currentSubmissionRef = sessionRefRef.current;
    const currentSyncedIds = Array.from(syncedViolationIdsRef.current);

    if (pendingStandalone && activeExercise) {
      submittedRef.current = true;
      const res = submitExerciseWork(activeExercise.id, {
        attachmentName: exUploadName,
        attachmentType: exUploadType,
        attachmentUrl: exUploadUrl,
        attachmentPath: exUploadPath,
        studentNote: exNote.trim(),
        violationLogs: currentViolationLogs,
        submissionRef: currentSubmissionRef,
        syncedViolationIds: currentSyncedIds,
        skipRedirect: true,
      });
      setIsSubmitting(false);
      setShowSubmitConfirm(false);
      setPendingStandalone(false);
      if (!res.success) {
        submittedRef.current = false;
        setErrorMsg(res.message || 'Gagal mengumpulkan latihan.');
        return;
      }
      if (examKey) clearExamDraft(studentIdentity, examKey);
      setSubmitSuccess(true);
      return;
    }

    if (!pendingResponses) {
      setIsSubmitting(false);
      setShowSubmitConfirm(false);
      return;
    }

    if (activeExercise) {
      submittedRef.current = true;
      const res = submitExerciseWork(activeExercise.id, {
        responses: pendingResponses,
        violationLogs: currentViolationLogs,
        submissionRef: currentSubmissionRef,
        syncedViolationIds: currentSyncedIds,
        skipRedirect: true,
      });
      setIsSubmitting(false);
      setShowSubmitConfirm(false);
      if (!res.success) {
        submittedRef.current = false;
        setErrorMsg(res.message || 'Gagal mengirim jawaban latihan.');
        return;
      }
      if (examKey) clearExamDraft(studentIdentity, examKey);
      setRecordedResponses(pendingResponses);
      setPendingResponses(null);
      setSubmitSuccess(true);
    } else if (currentCase) {
      submittedRef.current = true;
      submitAssessment(currentCase.id, pendingResponses, {
        skipRedirect: true,
        violationLogs: currentViolationLogs,
        submissionRef: currentSubmissionRef,
        syncedViolationIds: currentSyncedIds,
        onSaved: () => {
          if (examKey) clearExamDraft(studentIdentity, examKey);
          setRecordedResponses(pendingResponses);
          setPendingResponses(null);
          setIsSubmitting(false);
          setShowSubmitConfirm(false);
          setSubmitSuccess(true);
        },
        onError: () => {
          submittedRef.current = false;
          setIsSubmitting(false);
          setShowSubmitConfirm(false);
          setErrorMsg('Gagal mengirim jawaban ke database. Silakan coba lagi.');
        },
      });
    } else {
      setIsSubmitting(false);
      setShowSubmitConfirm(false);
    }
  };

  const submitConfirmModal = showSubmitConfirm ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 animate-fadeIn">
      <div className="w-full max-w-md bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl p-6 space-y-5 shadow-2xl">
        <div className="space-y-2">
          <h3 className="text-lg font-bold text-[var(--text-primary)]">
            Yakin ingin mengirim jawaban?
          </h3>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Pastikan jawaban kamu sudah benar. Jawaban yang sudah dikirim tidak dapat diubah kembali.
          </p>
        </div>
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleCancelSubmit}
            className="px-4 py-2.5 rounded-xl bg-gray-500 hover:bg-gray-600 text-white text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
          >
            BATAL
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleConfirmSubmit}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? 'Mengirim...' : 'KIRIM JAWABAN'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const cheatingStatusBar = (
    <>
      {cheatWarning && (
        <>
          <div className="p-3.5 bg-red-500/15 border border-red-500/40 rounded-2xl flex items-start justify-between gap-3 text-xs animate-fadeIn">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-red-400">
                  Peringatan Integritas Ujian ({cheatWarning.count} Pelanggaran Tercatat)
                </p>
                <p className="text-[var(--text-secondary)] mt-0.5">
                  Sistem mendeteksi: <strong>{cheatWarning.label}</strong> pada {formatRealtimeDateTime(cheatWarning.timestamp)}. Aktivitas ini dicatat ke laporan guru. Harap tetap fokus pada halaman ujian.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowViolationLogModal(true)}
                className="px-2.5 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-300 rounded-lg font-mono-code font-bold text-[10px] cursor-pointer"
              >
                Lihat Log
              </button>
              <button
                type="button"
                onClick={() => setCheatWarning(null)}
                className="text-red-400 hover:text-red-300 cursor-pointer"
                aria-label="Tutup peringatan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Floating Toast Popup agar peringatan langsung terlihat di posisi scroll manapun */}
          <div className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm p-4 bg-[var(--bg-panel)] border-2 border-red-500 rounded-2xl shadow-2xl flex items-start gap-3 text-xs animate-fadeIn">
            <ShieldAlert className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <strong className="text-red-500 block">
                Pelanggaran Terdeteksi (#{cheatWarning.count})
              </strong>
              <p className="text-[var(--text-primary)] font-semibold mt-0.5">
                {cheatWarning.label}
              </p>
              <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                Tercatat ke laporan guru · {formatRealtimeDateTime(cheatWarning.timestamp)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCheatWarning(null)}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              aria-label="Tutup notifikasi pelanggaran"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </>
      )}
    </>
  );

  const violationLogModal = showViolationLogModal ? (() => {
    const displayViolationLogs = [...violationLogs];
    const currentVCount = Math.max(violationCountRef.current, displayViolationLogs.length);
    if (currentVCount > displayViolationLogs.length) {
      const deficit = currentVCount - displayViolationLogs.length;
      const baseTime = displayViolationLogs.length > 0
        ? new Date(displayViolationLogs[0].timestamp).getTime()
        : Date.now();
      for (let d = 0; d < deficit; d++) {
        displayViolationLogs.unshift({
          id: `syn-viol-student-${d}`,
          type: 'window_blur',
          label: 'Keluar Fokus Jendela Ujian / Buka Aplikasi Lain',
          timestamp: new Date(baseTime - (deficit - d) * 15000).toISOString(),
          details: 'Aktivitas keluar halaman ujian terdeteksi oleh sistem',
        });
      }
    }

    return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-fadeIn">
      <div className="w-full max-w-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <span className="text-[10px] font-mono-code text-amber-400 uppercase font-bold flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>PEMANTAUAN INTEGRITAS UJIAN</span>
            </span>
            <h3 className="text-base font-bold text-[var(--text-primary)] mt-0.5">
              Status &amp; Riwayat Pelanggaran ({currentVCount})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowViolationLogModal(false)}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl text-[11px] text-[var(--text-secondary)] space-y-1">
          <strong className="text-[var(--text-primary)] block font-mono-code text-[10px] uppercase">
            Aktivitas yang Dipantau Otomatis:
          </strong>
          <p>
            Pindah tab / minimize layar, keluar fokus jendela / split-screen, salin/potong/tempel (Copy/Cut/Paste), klik kanan, shortcut Inspect/DevTools/PrintScreen, dan keluar dari mode Fullscreen.
          </p>
        </div>

        {displayViolationLogs.length === 0 ? (
          <div className="p-6 text-center bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl space-y-2">
            <ShieldCheck className="w-7 h-7 text-emerald-500 mx-auto" />
            <p className="text-xs text-[var(--text-secondary)]">
              Belum ada pelanggaran tercatat. Tetap kerjakan ujian dengan jujur dan fokus.
            </p>
          </div>
        ) : (
          <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
            {[...displayViolationLogs].reverse().map((log, idx) => (
              <div
                key={log.id || idx}
                className="p-2.5 bg-[var(--bg-canvas)] border border-red-500/25 rounded-xl flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <strong className="text-red-400 block truncate">{log.label}</strong>
                  {typeof log.questionIndex === 'number' && (
                    <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
                      Saat mengerjakan Soal #{log.questionIndex + 1}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-mono-code text-[var(--text-muted)] shrink-0">
                  {formatRealtimeDateTime(log.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => setShowViolationLogModal(false)}
            className="px-4 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl text-xs font-bold uppercase cursor-pointer"
          >
            Lanjutkan Ujian
          </button>
        </div>
      </div>
    </div>
  );
})() : null;

  // Show loading while fetching questions/exercises on page reload
  if (
    isDataHydrating &&
    ((activeCaseId && !currentCase) || (activeExerciseId && !activeExercise))
  ) {
    return (
      <div className="p-10 border border-[var(--border-subtle)] bg-[var(--bg-panel)] rounded-2xl text-center space-y-3 max-w-xl mx-auto my-8 animate-fadeIn">
        <div className="w-8 h-8 border-2 border-[var(--accent-lime)] border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-sm font-mono-code text-[var(--text-secondary)]">
          Memuat soal dan progress jawaban Anda...
        </p>
      </div>
    );
  }

  if (submitSuccess) {
    return (
      <div className="p-8 sm:p-12 border border-[var(--border-subtle)] bg-[var(--bg-panel)] rounded-2xl text-center space-y-5 max-w-xl mx-auto my-8 animate-fadeIn">
        <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8 text-emerald-500" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-[var(--text-primary)]">
            Jawaban Berhasil Dikirim! 🎉
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Jawaban kamu sudah kami terima dan sedang menunggu koreksi dari guru.
          </p>
        </div>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setActiveTab('report')}
            className="px-6 py-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl font-mono-code text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-all cursor-pointer"
          >
            Lihat Riwayat Jawaban
          </button>
        </div>
      </div>
    );
  }

  if (existingLockedSub) {
    return (
      <div className="p-8 sm:p-10 border border-[var(--border-subtle)] bg-[var(--bg-panel)] rounded-2xl text-center space-y-4 max-w-xl mx-auto my-8 animate-fadeIn">
        <Lock className="w-10 h-10 text-amber-500 mx-auto" />
        <h3 className="text-lg font-bold text-[var(--text-primary)]">
          {!existingLockedSub.teacherVerified
            ? 'Ujian Menunggu Koreksi Guru'
            : 'Tidak Ada Akses Mengulang'}
        </h3>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
          {!existingLockedSub.teacherVerified
            ? 'Jawaban kamu sudah dikirim dan sedang menunggu koreksi dari guru. Kamu tidak dapat mengulang ujian sebelum dikoreksi dan diberi akses mengulang oleh guru.'
            : 'Ujian ini sudah dikoreksi oleh guru dan kamu tidak dapat mengulang kecuali guru memberikan akses mengulang.'}
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('cases')}
          className="px-5 py-2.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] font-mono-code text-xs font-bold rounded-xl cursor-pointer"
        >
          Kembali ke Daftar Ujian
        </button>
      </div>
    );
  }

  if (activeExercise && isExerciseLocked) {
    return (
      <div className="p-10 border border-red-500/40 bg-[var(--bg-panel)] rounded-2xl text-center space-y-4">
        <Lock className="w-10 h-10 text-red-500 mx-auto" />
        <h3 className="text-lg font-bold text-[var(--text-primary)]">Latihan Dikunci / Ditutup</h3>
        <p className="text-xs font-mono-code text-[var(--text-muted)] max-w-md mx-auto">
          Latihan "{activeExercise.title}" sedang dikunci oleh guru atau telah melewati batas waktu pengumpulan.
        </p>
        <button
          onClick={() => setActiveTab('cases')}
          className="px-4 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] font-mono-code text-xs font-bold rounded-xl cursor-pointer"
        >
          Kembali ke Pustaka Kasus
        </button>
      </div>
    );
  }

  // Standalone Exercise File Upload Mode (when no Bank Soal items are linked)
  if (activeExercise && questionsList.length === 0) {
    const handleStandaloneAttachmentChange = (next: AttachmentValue | null) => {
      setErrorMsg(null);
      setExUploadName(next?.fileName);
      setExUploadType(next?.fileType);
      setExUploadSize(next?.fileSize);
      setExUploadUrl(next?.fileUrl);
      setExUploadPath(next?.filePath);
    };

    const handleStandaloneSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (!exUploadUrl && !hasMeaningfulMathOrText(exNote)) {
        setErrorMsg('Harap unggah file jawaban atau tuliskan catatan jawaban Anda sebelum mengirim.');
        return;
      }
      setErrorMsg(null);
      setPendingStandalone(true);
      setShowSubmitConfirm(true);
    };

    return (
      <div className="space-y-6 animate-fadeIn pb-12 max-w-3xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-4">
          <button
            type="button"
            onClick={() => setActiveTab('cases')}
            className="text-xs font-mono-code text-[var(--accent-lime)] hover:underline flex items-center gap-1.5 font-bold cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>KEMBALI KE DAFTAR UJIAN</span>
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {lastSavedTime && (
              <span className="text-[11px] font-mono-code text-emerald-500 flex items-center gap-1">
                <Save className="w-3.5 h-3.5" />
                <span>Progress tersimpan otomatis</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => setShowViolationLogModal(true)}
              title="Klik untuk melihat status sensor & rincian pelanggaran"
              className={`text-[11px] font-mono-code px-2.5 py-1 rounded-lg border flex items-center gap-1 font-bold cursor-pointer transition-colors ${
                violationLogs.length > 0
                  ? 'bg-red-500/10 border-red-500/30 text-red-400 hover:bg-red-500/20'
                  : 'bg-[var(--bg-panel)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--accent-lime)]'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{violationLogs.length} Pelanggaran</span>
            </button>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="text-[11px] font-mono-code px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] text-[var(--text-secondary)] flex items-center gap-1 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{isFullscreen ? 'Keluar Fullscreen' : 'Fullscreen'}</span>
            </button>
          </div>
        </div>

        {cheatingStatusBar}

        <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl p-6 sm:p-8 space-y-5">
          <div>
            <span className="text-[10px] font-mono-code text-[var(--accent-lime)] uppercase font-bold block">
              MATERI {currentCase?.title}
            </span>
            <h2 className="text-2xl font-bold text-[var(--text-primary)] mt-1">{activeExercise.title}</h2>
            {activeExercise.description && (
              <p className="text-sm text-[var(--text-secondary)] mt-2 leading-relaxed">
                {activeExercise.description}
              </p>
            )}
          </div>

          {activeExercise.fileName &&
            activeExercise.fileDataUrl &&
            isSafeFileUrl(activeExercise.fileDataUrl) && (
              <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-2xl space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono-code text-[var(--text-primary)] flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[var(--accent-lime)]" />
                    <span>Lembar Soal Latihan: {activeExercise.fileName}</span>
                  </span>
                  <a
                    href={activeExercise.fileDataUrl}
                    download={activeExercise.fileName}
                    className="px-3 py-1.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl text-xs font-bold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Unduh Soal
                  </a>
                </div>
                {isImageFileType(activeExercise.fileType, activeExercise.fileName) && (
                  <img
                    src={activeExercise.fileDataUrl}
                    alt={activeExercise.fileName}
                    className="max-h-80 rounded-xl border border-[var(--border-subtle)] mx-auto"
                  />
                )}
              </div>
            )}

          {errorMsg && (
            <div className="p-3 bg-red-500/10 border border-red-500/40 rounded-xl text-xs text-red-400">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleStandaloneSubmit} className="space-y-4 text-xs">
            <AttachmentUploadWithCamera
              allowWord
              folder="jawaban_siswa"
              label="Unggah File / Foto Kamera Jawaban (JPG, PNG, PDF, Word · Maks 5 MB)"
              value={{
                fileName: exUploadName,
                fileType: exUploadType,
                fileSize: exUploadSize,
                fileUrl: exUploadUrl,
                filePath: exUploadPath,
              }}
              onChange={handleStandaloneAttachmentChange}
              onError={setErrorMsg}
              onSuppressCheatBlur={active => {
                suppressCheatBlurRef.current = active;
              }}
            />

            <div>
              <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                Catatan / Jawaban Singkat (Opsional · Mendukung Equation)
              </label>
              <p className="text-[11px] text-[var(--text-muted)] mb-2">
                Gunakan tombol keyboard virtual atau mode Teks/Rumus untuk menyisipkan simbol matematika.
              </p>
              <MathFieldInput
                key={`standalone-${activeExercise.id}`}
                value={exNote}
                onChange={setExNote}
                defaultMode="text"
                placeholder="Tuliskan penjelasan atau jawaban Anda di sini..."
                ariaLabel="Catatan / jawaban latihan"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl font-bold uppercase tracking-wider cursor-pointer hover:opacity-90 flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Kumpulkan Jawaban Latihan</span>
            </button>
          </form>
        </div>
        {submitConfirmModal}
        {violationLogModal}
      </div>
    );
  }

  if (!currentCase || questionsList.length === 0) {
    return (
      <div className="p-10 border border-[var(--border-subtle)] bg-[var(--bg-panel)] rounded-2xl text-center space-y-4">
        <p className="text-sm font-mono-code text-[var(--text-muted)]">
          Materi ini belum memiliki soal yang diterbitkan oleh guru.
        </p>
        <button
          onClick={() => setActiveTab('cases')}
          className="px-4 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] font-mono-code text-xs font-bold rounded-xl cursor-pointer"
        >
          Kembali ke Direktori Kasus
        </button>
      </div>
    );
  }

  const safeQuestionIndex = Math.min(Math.max(0, questionIndex), questionsList.length - 1);
  const currentQ = questionsList[safeQuestionIndex];
  const qType = resolveQuestionType(currentQ);
  const cleanMcOpts = getCleanMcOptions(currentQ);
  const totalQ = questionsList.length;

  const hasAnswer =
    qType === 'mc' || qType === 'true_false'
      ? selectedAnswer !== null
      : qType === 'short_answer'
      ? hasMeaningfulMathOrText(shortAnswerInput) || Boolean(qFileUrl)
      : qType === 'essay'
      ? hasMeaningfulMathOrText(essayInput) || Boolean(qFileUrl)
      : Boolean(qFileUrl);
  const canContinue = hasAnswer;

  const buildCurrentResponse = (q: Question): ResponseItem | null => {
    const qt = resolveQuestionType(q);
    const confidence = 'sure' as const;

    if ((qt === 'mc' || qt === 'true_false') && selectedAnswer !== null) {
      const optsList = qt === 'true_false' ? ['Benar', 'Salah'] : getCleanMcOptions(q);
      const isCorrect = selectedAnswer === q.correct;
      const quadrant = calculateTraceQuadrant(isCorrect, confidence);
      return {
        questionId: q.id,
        question: q.q,
        questionType: qt,
        answerIndex: selectedAnswer,
        answerText: optsList[selectedAnswer] || (selectedAnswer === 0 ? 'Benar' : 'Salah'),
        correct: isCorrect,
        confidence,
        correctIndex: q.correct,
        correctAnswerText: optsList[q.correct] || (q.correct === 0 ? 'Benar' : 'Salah'),
        explanation: q.explain,
        traceQuadrant: quadrant,
        maxScore: resolveQuestionMaxScore(q.score, qt),
      };
    }

    if (qt === 'short_answer' && (hasMeaningfulMathOrText(shortAnswerInput) || Boolean(qFileUrl))) {
      const accepted =
        q.acceptedAnswers && q.acceptedAnswers.length > 0 ? q.acceptedAnswers : q.opts;
      const normStudent = normalizeShortAnswer(shortAnswerInput);
      const isCorrect = Boolean(normStudent) && accepted.some(a => normalizeShortAnswer(a) === normStudent);
      const quadrant = calculateTraceQuadrant(isCorrect, confidence);
      return {
        questionId: q.id,
        question: q.q,
        questionType: 'short_answer',
        answerIndex: 0,
        answerText: shortAnswerInput.trim() || qFileName || 'Lampiran Jawaban',
        attachmentName: qFileName,
        attachmentType: qFileType,
        attachmentUrl: qFileUrl,
        attachmentPath: qFilePath,
        correct: isCorrect,
        confidence,
        correctIndex: 0,
        correctAnswerText: accepted.join(' / '),
        explanation: q.explain,
        traceQuadrant: quadrant,
        maxScore: resolveQuestionMaxScore(q.score, 'short_answer'),
      };
    }

    if (qt === 'essay' && (hasMeaningfulMathOrText(essayInput) || Boolean(qFileUrl))) {
      return {
        questionId: q.id,
        question: q.q,
        questionType: 'essay',
        answerIndex: 0,
        answerText: essayInput.trim() || qFileName || 'Lampiran Jawaban Essay',
        essayAnswer: essayInput.trim(),
        attachmentName: qFileName,
        attachmentType: qFileType,
        attachmentUrl: qFileUrl,
        attachmentPath: qFilePath,
        correct: false,
        confidence,
        correctIndex: 0,
        correctAnswerText: q.explain,
        explanation: q.explain,
        traceQuadrant: 'CC',
        maxScore: resolveQuestionMaxScore(q.score, 'essay'),
      };
    }

    if (qt === 'file_upload' && qFileUrl) {
      return {
        questionId: q.id,
        question: q.q,
        questionType: 'file_upload',
        answerIndex: 0,
        answerText: qFileName || 'Lampiran File Siswa',
        attachmentName: qFileName,
        attachmentType: qFileType,
        attachmentUrl: qFileUrl,
        attachmentPath: qFilePath,
        correct: false,
        confidence,
        correctIndex: 0,
        correctAnswerText: q.explain,
        explanation: q.explain,
        traceQuadrant: 'CC',
        maxScore: resolveQuestionMaxScore(q.score, 'file_upload'),
      };
    }

    return null;
  };

  const commitCurrentAnswerIfAny = (): ResponseItem[] => {
    const built = buildCurrentResponse(currentQ);
    if (!built) return recordedResponses;
    const next = upsertResponse(recordedResponses, built);
    setRecordedResponses(next);
    return next;
  };

  const goToQuestion = (targetIdx: number) => {
    if (targetIdx < 0 || targetIdx >= totalQ || targetIdx === safeQuestionIndex) return;
    const updated = commitCurrentAnswerIfAny();
    setQuestionIndex(targetIdx);
    applyInputsForQuestion(questionsList[targetIdx], updated, null);
    setErrorMsg(null);
  };

  const answeredQuestionIds = new Set(recordedResponses.map(r => r.questionId));
  if (hasAnswer) {
    answeredQuestionIds.add(currentQ.id);
  }
  const answeredCount = answeredQuestionIds.size;
  const progressPct = Math.round((answeredCount / totalQ) * 100);

  const handleQuestionAttachmentChange = (next: AttachmentValue | null) => {
    setErrorMsg(null);
    setQFileName(next?.fileName);
    setQFileType(next?.fileType);
    setQFileUrl(next?.fileUrl);
    setQFilePath(next?.filePath);
  };

  const handleNext = () => {
    if (!canContinue) return;
    const newResponse = buildCurrentResponse(currentQ);
    if (!newResponse) return;

    const updatedResponses = upsertResponse(recordedResponses, newResponse);
    setRecordedResponses(updatedResponses);

    if (safeQuestionIndex < totalQ - 1) {
      const nextIdx = safeQuestionIndex + 1;
      setQuestionIndex(nextIdx);
      applyInputsForQuestion(questionsList[nextIdx], updatedResponses, null);
      setErrorMsg(null);
    } else {
      const firstUnansweredIdx = questionsList.findIndex(
        q => !updatedResponses.some(r => r.questionId === q.id)
      );
      if (firstUnansweredIdx !== -1) {
        setErrorMsg(
          `Soal nomor ${firstUnansweredIdx + 1} belum dijawab. Harap jawab semua soal sebelum mengirim jawaban.`
        );
        setQuestionIndex(firstUnansweredIdx);
        applyInputsForQuestion(questionsList[firstUnansweredIdx], updatedResponses, null);
        return;
      }
      setErrorMsg(null);
      setPendingResponses(updatedResponses);
      setShowSubmitConfirm(true);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Top Action, Autosave & Anti-Cheat Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
        <button
          type="button"
          onClick={() => {
            commitCurrentAnswerIfAny();
            setActiveTab('cases');
          }}
          className="text-xs font-mono-code text-[var(--accent-lime)] hover:underline flex items-center gap-1.5 font-bold cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>SIMPAN &amp; KEMBALI KE DAFTAR UJIAN</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-mono-code text-emerald-500 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-lg">
            <Save className="w-3.5 h-3.5 shrink-0" />
            <span>
              {lastSavedTime ? 'Progress tersimpan otomatis' : 'Auto-simpan aktif'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowViolationLogModal(true)}
            className={`flex items-center gap-1.5 text-[11px] font-mono-code px-2.5 py-1 rounded-lg border font-bold cursor-pointer transition-colors ${
              violationLogs.length > 0
                ? 'bg-red-500/10 border-red-500/35 text-red-400 hover:bg-red-500/20'
                : 'bg-[var(--bg-panel)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:border-[var(--accent-lime)]'
            }`}
            title="Sistem memantau pindah tab, keluar jendela, copy/cut/paste, klik kanan, inspect/screenshot, dan keluar fullscreen. Klik untuk rincian."
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>{violationLogs.length} Pelanggaran</span>
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="flex items-center gap-1.5 text-[11px] font-mono-code px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] text-[var(--text-secondary)] cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{isFullscreen ? 'Keluar Fullscreen' : 'Fullscreen'}</span>
          </button>
        </div>
      </div>

      {cheatingStatusBar}

      {/* Optional Exercise Attachment Header */}
      {activeExercise?.fileName &&
        activeExercise.fileDataUrl &&
        isSafeFileUrl(activeExercise.fileDataUrl) && (
          <div className="p-3.5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl flex items-center justify-between text-xs">
            <span className="font-mono-code text-[var(--text-primary)] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[var(--accent-lime)]" />
              <span>Lampiran Latihan: {activeExercise.fileName}</span>
            </span>
            <a
              href={activeExercise.fileDataUrl}
              download={activeExercise.fileName}
              className="px-3 py-1.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-lg font-bold flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" /> Unduh
            </a>
          </div>
        )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-6">
          <div className="flex items-center justify-between text-xs font-mono-code text-[var(--text-muted)]">
            <span>
              SOAL {String(safeQuestionIndex + 1).padStart(2, '0')} / {String(totalQ).padStart(2, '0')}
            </span>
            <span className="text-[var(--accent-lime)] uppercase font-semibold">
              BOBOT {formatScoreValue(resolveQuestionMaxScore(currentQ.score, qType))} POIN
            </span>
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-500/10 border border-red-500/40 rounded-xl text-xs text-red-400">
              {errorMsg}
            </div>
          )}

          {/* Question Body */}
          <div className="p-6 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl space-y-4">
            <div className="text-base sm:text-lg text-[var(--text-primary)] leading-relaxed font-medium">
              <MathRenderer text={currentQ.q} />
            </div>

            {currentQ.images && currentQ.images.length > 0 && (
              <div className="flex flex-wrap gap-3 pt-1">
                {currentQ.images.map(img => (
                  <img
                    key={img.id}
                    src={img.dataUrl}
                    alt={img.name}
                    className="max-h-72 rounded-xl border border-[var(--border-subtle)] object-contain"
                  />
                ))}
              </div>
            )}

            {currentQ.attachmentUrl && isSafeFileUrl(currentQ.attachmentUrl) && (
              <div className="pt-2">
                {isImageFileType(currentQ.attachmentType, currentQ.attachmentName) ? (
                  <img
                    src={currentQ.attachmentUrl}
                    alt={currentQ.attachmentName || 'Lampiran soal'}
                    className="max-h-72 rounded-xl border border-[var(--border-subtle)]"
                  />
                ) : (
                  <a
                    href={currentQ.attachmentUrl}
                    download={currentQ.attachmentName || 'lampiran-soal'}
                    className="inline-flex items-center gap-2 px-3 py-2 border border-[var(--border-subtle)] rounded-xl text-xs font-mono-code text-[var(--accent-lime)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Lampiran Soal ({currentQ.attachmentName})</span>
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Answer Input Area (MC / True-False / Short Answer / Essay / File Upload) */}
          {qType === 'mc' && (
            <div className="space-y-2.5">
              <label className="block text-[10px] font-mono-code text-[var(--text-muted)] tracking-wider uppercase mb-1">
                PILIH JAWABAN (A — {String.fromCharCode(64 + cleanMcOpts.length)})
              </label>

              {cleanMcOpts.map((optText, idx) => {
                const isSelected = selectedAnswer === idx;
                const optionLabel = String.fromCharCode(65 + idx);

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedAnswer(idx)}
                    className={`w-full p-4 text-left border rounded-xl flex items-center gap-4 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[var(--accent-lime)] bg-[var(--accent-lime-bg)] text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center font-mono-code font-bold text-xs shrink-0 border ${
                        isSelected
                          ? 'border-[var(--accent-lime)] bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)]'
                          : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                      }`}
                    >
                      {optionLabel}
                    </div>
                    <div className="text-sm font-medium leading-normal flex-1">
                      <MathRenderer text={optText} inline />
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-[var(--accent-lime)] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}

          {qType === 'true_false' && (
            <div className="space-y-2.5">
              <label className="block text-[10px] font-mono-code text-[var(--text-muted)] tracking-wider uppercase mb-1">
                PILIH PERNYATAAN YANG BENAR
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {['Benar', 'Salah'].map((lbl, idx) => {
                  const isSelected = selectedAnswer === idx;
                  return (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setSelectedAnswer(idx)}
                      className={`p-4 border rounded-xl flex items-center justify-between transition-all cursor-pointer font-bold text-sm ${
                        isSelected
                          ? 'border-[var(--accent-lime)] bg-[var(--accent-lime-bg)] text-[var(--accent-lime)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span>{lbl}</span>
                      {isSelected && <Check className="w-4 h-4 text-[var(--accent-lime)]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {qType === 'short_answer' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="block text-[10px] font-mono-code text-[var(--text-muted)] uppercase">
                  TULIS JAWABAN SINGKAT ANDA (MENDUKUNG SIMBOL MATEMATIKA)
                </label>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Klik kolom atau ikon keyboard virtual untuk menuliskan simbol/persamaan matematika.
                </p>
                <MathFieldInput
                  key={`short-${currentQ.id}`}
                  value={shortAnswerInput}
                  onChange={setShortAnswerInput}
                  defaultMode="text"
                  compact
                  placeholder="Ketik jawaban singkat Anda..."
                  ariaLabel="Jawaban singkat"
                />
              </div>

              <AttachmentUploadWithCamera
                key={`attach-short-${currentQ.id}`}
                folder="jawaban_siswa"
                label="Lampiran Foto / PDF Cara Pengerjaan (Opsional · Maks 5 MB)"
                hint="Opsional: unggah foto coretan kertas atau dokumen PDF sebagai lampiran jawaban Anda."
                value={{
                  fileName: qFileName,
                  fileType: qFileType,
                  fileUrl: qFileUrl,
                  filePath: qFilePath,
                }}
                onChange={handleQuestionAttachmentChange}
                onError={setErrorMsg}
                onSuppressCheatBlur={active => {
                  suppressCheatBlurRef.current = active;
                }}
              />
            </div>
          )}

          {qType === 'essay' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <label className="block text-[10px] font-mono-code text-[var(--text-muted)] uppercase">
                  TULIS JAWABAN URAIAN / ESSAY ANDA (MENDUKUNG TEKS &amp; LANGKAH PENYELESAIAN)
                </label>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Tuliskan langkah-langkah penyelesaian dan jawaban akhir Anda secara jelas dan terperinci.
                </p>
                <textarea
                  rows={6}
                  value={essayInput}
                  onChange={e => setEssayInput(e.target.value)}
                  placeholder="Tuliskan langkah penyelesaian dan jawaban akhir Anda secara jelas..."
                  className="w-full p-4 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl outline-none focus:border-[var(--accent-lime)] text-sm font-poppins leading-relaxed resize-y"
                  aria-label="Jawaban uraian / essay"
                />
              </div>

              <AttachmentUploadWithCamera
                key={`attach-essay-${currentQ.id}`}
                folder="jawaban_siswa"
                label="Lampiran Foto / PDF Langkah Pengerjaan (Opsional · Maks 5 MB)"
                hint="Unggah foto tulisan tangan (JPG/PNG) atau PDF cara pengerjaan soal esai ini, atau ambil foto langsung dari kamera."
                value={{
                  fileName: qFileName,
                  fileType: qFileType,
                  fileUrl: qFileUrl,
                  filePath: qFilePath,
                }}
                onChange={handleQuestionAttachmentChange}
                onError={setErrorMsg}
                onSuppressCheatBlur={active => {
                  suppressCheatBlurRef.current = active;
                }}
              />
            </div>
          )}

          {qType === 'file_upload' && (
            <AttachmentUploadWithCamera
              key={`attach-upload-${currentQ.id}`}
              allowWord
              folder="jawaban_siswa"
              label="UNGGAH FILE / FOTO KAMERA JAWABAN (JPG, PNG, PDF, WORD · MAKS 5 MB)"
              hint="Unggah dokumen PDF/Gambar atau ambil foto langsung dari kamera perangkat Anda."
              value={{
                fileName: qFileName,
                fileType: qFileType,
                fileUrl: qFileUrl,
                filePath: qFilePath,
              }}
              onChange={handleQuestionAttachmentChange}
              onError={setErrorMsg}
              onSuppressCheatBlur={active => {
                suppressCheatBlurRef.current = active;
              }}
            />
          )}

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-[var(--border-subtle)]">
            <div className="text-xs font-mono-code text-[var(--text-muted)]">
              {!canContinue ? (
                <span className="text-[var(--accent-amber)] flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Lengkapi jawaban terlebih dahulu</span>
                </span>
              ) : (
                <span className="text-[var(--accent-lime)] flex items-center gap-1.5">
                  <Check className="w-4 h-4 shrink-0" />
                  <span>Respon siap dicatat</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
              {safeQuestionIndex > 0 && (
                <button
                  type="button"
                  onClick={() => goToQuestion(safeQuestionIndex - 1)}
                  className="px-4 py-3 border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:border-[var(--border-strong)] text-[var(--text-primary)] rounded-xl font-mono-code text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Sebelumnya</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleNext}
                disabled={
                  !canContinue ||
                  (safeQuestionIndex === totalQ - 1 && answeredCount < totalQ)
                }
                className="flex-1 sm:flex-none px-6 py-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl font-mono-code text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-2 hover:opacity-90 transition-all disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <span>{safeQuestionIndex === totalQ - 1 ? 'Kirim Jawaban' : 'Lanjutkan'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Aside Notes & Question Navigator */}
        <aside className="lg:col-span-4 space-y-6 lg:border-l lg:border-[var(--border-subtle)] lg:pl-6">
          <div className="p-5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-mono-code text-[var(--text-muted)]">
                <span>PROGRES PENGERJAAN</span>
                <span className="text-[var(--accent-lime)] font-bold">{progressPct}%</span>
              </div>
              <div className="w-full h-1.5 bg-[var(--bg-canvas)] rounded overflow-hidden">
                <div
                  className="h-full bg-[var(--accent-lime)] transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="text-[11px] font-mono-code text-[var(--text-secondary)] flex justify-between">
                <span>Terjawab: {answeredCount}</span>
                <span>Total: {totalQ} Soal</span>
              </div>
            </div>

            {totalQ > 1 && (
              <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
                <span className="block text-[10px] font-mono-code text-[var(--text-muted)] uppercase">
                  NAVIGASI NOMOR SOAL
                </span>
                <div className="grid grid-cols-5 gap-2">
                  {questionsList.map((q, idx) => {
                    const isCurrent = idx === safeQuestionIndex;
                    const isAnswered = answeredQuestionIds.has(q.id);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => goToQuestion(idx)}
                        className={`h-9 rounded-lg font-mono-code text-xs font-bold border transition-all cursor-pointer ${
                          isCurrent
                            ? 'border-[var(--accent-lime)] bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] ring-2 ring-[var(--accent-lime)]/30'
                            : isAnswered
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400 hover:border-emerald-500'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                        title={`Soal ${idx + 1}${isAnswered ? ' (Sudah dijawab)' : ''}`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
      {submitConfirmModal}
      {violationLogModal}
    </div>
  );
};
