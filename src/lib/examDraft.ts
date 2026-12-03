/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CheatingViolationLog, ResponseItem } from '../types';

const DRAFT_STORAGE_PREFIX = 'mathtrace_exam_draft_v1';
const ACTIVE_VIEW_STORAGE_KEY = 'mathtrace_active_assessment_view_v1';

export interface ExamCurrentQuestionDraft {
  questionId: string;
  selectedAnswer: number | null;
  shortAnswerInput: string;
  essayInput: string;
  qFileName?: string;
  qFileType?: string;
  qFileUrl?: string;
  qFilePath?: string;
}

export interface ExamStandaloneDraft {
  exUploadName?: string;
  exUploadType?: string;
  exUploadSize?: number;
  exUploadUrl?: string;
  exUploadPath?: string;
  exNote: string;
}

export interface ExamDraft {
  examKey: string;
  sessionRef?: string;
  questionOrderIds: string[];
  questionIndex: number;
  recordedResponses: ResponseItem[];
  currentDraft: ExamCurrentQuestionDraft | null;
  standaloneDraft?: ExamStandaloneDraft | null;
  violationLogs?: CheatingViolationLog[];
  syncedViolationIds?: string[];
  updatedAt: string;
}

export interface ActiveAssessmentViewState {
  userId: string;
  activeTab: 'assessment';
  activeCaseId: string | null;
  activeExerciseId: string | null;
  savedAt: string;
}

export function resolveStudentDraftIdentity(
  user?: { id?: string; username?: string; name?: string } | null,
  studentSession?: { studentId?: string; name?: string } | null,
  studentProfile?: { name?: string } | null
): string {
  const raw =
    user?.id ||
    studentSession?.studentId ||
    user?.username ||
    user?.name ||
    studentSession?.name ||
    studentProfile?.name ||
    'anon';
  return String(raw).trim().toLowerCase() || 'anon';
}

export function buildExamDraftStorageKey(studentIdentity: string, examKey: string): string {
  const safeUser = (studentIdentity || 'anon').trim().toLowerCase() || 'anon';
  const safeExam = (examKey || '').trim();
  return `${DRAFT_STORAGE_PREFIX}::${safeUser}::${safeExam}`;
}

export function loadExamDraft(studentIdentity: string, examKey: string): ExamDraft | null {
  if (typeof window === 'undefined' || !examKey) return null;
  try {
    const key = buildExamDraftStorageKey(studentIdentity, examKey);
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ExamDraft;
    if (!parsed || parsed.examKey !== examKey) return null;
    return {
      examKey: parsed.examKey,
      sessionRef: typeof parsed.sessionRef === 'string' && parsed.sessionRef ? parsed.sessionRef : undefined,
      questionOrderIds: Array.isArray(parsed.questionOrderIds) ? parsed.questionOrderIds : [],
      questionIndex: typeof parsed.questionIndex === 'number' && parsed.questionIndex >= 0 ? parsed.questionIndex : 0,
      recordedResponses: Array.isArray(parsed.recordedResponses) ? parsed.recordedResponses : [],
      currentDraft: parsed.currentDraft || null,
      standaloneDraft: parsed.standaloneDraft || null,
      violationLogs: Array.isArray(parsed.violationLogs) ? parsed.violationLogs : [],
      syncedViolationIds: Array.isArray(parsed.syncedViolationIds) ? parsed.syncedViolationIds : [],
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function stripHeavyAttachments(draft: ExamDraft): ExamDraft {
  const MAX_INLINE_DATA_LEN = 40000;
  return {
    ...draft,
    recordedResponses: draft.recordedResponses.map(r => {
      if (r.attachmentUrl && r.attachmentUrl.startsWith('data:') && r.attachmentUrl.length > MAX_INLINE_DATA_LEN) {
        return { ...r, attachmentUrl: undefined };
      }
      return r;
    }),
    currentDraft: draft.currentDraft
      ? {
          ...draft.currentDraft,
          qFileUrl:
            draft.currentDraft.qFileUrl &&
            draft.currentDraft.qFileUrl.startsWith('data:') &&
            draft.currentDraft.qFileUrl.length > MAX_INLINE_DATA_LEN
              ? undefined
              : draft.currentDraft.qFileUrl,
        }
      : null,
    standaloneDraft: draft.standaloneDraft
      ? {
          ...draft.standaloneDraft,
          exUploadUrl:
            draft.standaloneDraft.exUploadUrl &&
            draft.standaloneDraft.exUploadUrl.startsWith('data:') &&
            draft.standaloneDraft.exUploadUrl.length > MAX_INLINE_DATA_LEN
              ? undefined
              : draft.standaloneDraft.exUploadUrl,
        }
      : null,
  };
}

export function saveExamDraft(studentIdentity: string, draft: ExamDraft): boolean {
  if (typeof window === 'undefined' || !draft?.examKey) return false;
  const key = buildExamDraftStorageKey(studentIdentity, draft.examKey);
  try {
    localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    // Fallback if localStorage quota is exceeded by large base64 attachments
    try {
      const compact = stripHeavyAttachments(draft);
      localStorage.setItem(key, JSON.stringify(compact));
      return true;
    } catch {
      return false;
    }
  }
}

export function clearExamDraft(studentIdentity: string, examKey: string): void {
  if (typeof window === 'undefined' || !examKey) return;
  try {
    const key = buildExamDraftStorageKey(studentIdentity, examKey);
    localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}

export function hasMeaningfulDraftAnswer(draft: ExamDraft | null): boolean {
  if (!draft) return false;
  if (draft.recordedResponses.length > 0) return true;
  const cur = draft.currentDraft;
  if (cur) {
    if (cur.selectedAnswer !== null && cur.selectedAnswer !== undefined) return true;
    if ((cur.shortAnswerInput || '').replace(/\\text\{([^}]*)\}/g, '$1').trim().length > 0) return true;
    if ((cur.essayInput || '').replace(/\\text\{([^}]*)\}/g, '$1').trim().length > 0) return true;
    if (cur.qFileUrl || cur.qFileName) return true;
  }
  const st = draft.standaloneDraft;
  if (st) {
    if (st.exUploadUrl || st.exUploadName) return true;
    if ((st.exNote || '').replace(/\\text\{([^}]*)\}/g, '$1').trim().length > 0) return true;
  }
  return false;
}

export function getExamDraftAnsweredCount(draft: ExamDraft | null): number {
  if (!draft) return 0;
  const answeredIds = new Set(draft.recordedResponses.map(r => r.questionId));
  const cur = draft.currentDraft;
  if (cur && cur.questionId && !answeredIds.has(cur.questionId)) {
    const hasCurrentInput =
      cur.selectedAnswer !== null ||
      (cur.shortAnswerInput || '').replace(/\\text\{([^}]*)\}/g, '$1').trim().length > 0 ||
      (cur.essayInput || '').replace(/\\text\{([^}]*)\}/g, '$1').trim().length > 0 ||
      Boolean(cur.qFileUrl);
    if (hasCurrentInput) {
      answeredIds.add(cur.questionId);
    }
  }
  return answeredIds.size;
}

export function saveActiveAssessmentView(state: ActiveAssessmentViewState | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!state) {
      sessionStorage.removeItem(ACTIVE_VIEW_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(ACTIVE_VIEW_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function loadActiveAssessmentView(userId?: string | null): ActiveAssessmentViewState | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const raw = sessionStorage.getItem(ACTIVE_VIEW_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ActiveAssessmentViewState;
    if (!parsed || parsed.userId !== userId || parsed.activeTab !== 'assessment') return null;
    if (!parsed.activeCaseId && !parsed.activeExerciseId) return null;
    return parsed;
  } catch {
    return null;
  }
}
