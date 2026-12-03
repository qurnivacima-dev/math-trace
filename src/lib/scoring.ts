/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { QuestionType, ResponseItem } from '../types';

export const DEFAULT_PG_SCORE = 4;
export const DEFAULT_ESSAY_SCORE = 8;

export function isAutoGradedQuestionType(questionType?: QuestionType | string | null): boolean {
  const qt = (questionType || 'mc').toLowerCase();
  return qt === 'mc' || qt === 'true_false' || qt === 'short_answer' || qt === 'pg';
}

export function getDefaultScoreForQuestionType(questionType?: QuestionType | string | null): number {
  const qt = (questionType || 'mc').toLowerCase();
  if (qt === 'essay' || qt === 'file_upload') {
    return DEFAULT_ESSAY_SCORE;
  }
  return DEFAULT_PG_SCORE;
}

export function roundScoreValue(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function formatScoreValue(val: number): string {
  return String(roundScoreValue(val));
}

export function resolveQuestionMaxScore(
  score?: number | null,
  questionType?: QuestionType | string | null
): number {
  if (typeof score === 'number' && Number.isFinite(score) && score > 0) {
    return roundScoreValue(score);
  }
  return getDefaultScoreForQuestionType(questionType);
}

export interface GradingSummary {
  earned: number;
  totalMax: number;
  finalPct: number;
  correctCount: number;
  incorrectCount: number;
  hasManualPending: boolean;
}

export function computeGradingSummary(responses: ResponseItem[]): GradingSummary {
  let earned = 0;
  let totalMax = 0;
  let correctCount = 0;
  let hasManualPending = false;

  for (const r of responses) {
    const qType = r.questionType || 'mc';
    const maxS = resolveQuestionMaxScore(r.maxScore, qType);
    totalMax = roundScoreValue(totalMax + maxS);

    if (isAutoGradedQuestionType(qType)) {
      if (r.correct) {
        earned = roundScoreValue(earned + maxS);
        correctCount += 1;
      }
    } else if (typeof r.manualScore === 'number' && Number.isFinite(r.manualScore)) {
      const clamped = Math.max(0, Math.min(maxS, roundScoreValue(r.manualScore)));
      earned = roundScoreValue(earned + clamped);
      if (clamped >= maxS * 0.6) {
        correctCount += 1;
      }
    } else {
      hasManualPending = true;
    }
  }

  const finalPct = totalMax > 0 ? roundScoreValue((earned / totalMax) * 100) : 0;

  return {
    earned,
    totalMax,
    finalPct,
    correctCount,
    incorrectCount: Math.max(0, responses.length - correctCount),
    hasManualPending,
  };
}

export function sanitizeModuleName(title?: string | null): string {
  if (!title) return 'Modul Pembelajaran Matematika';
  const trimmed = String(title).trim();
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(trimmed) || /^\d+$/.test(trimmed)) {
    return 'Modul Pembelajaran Matematika';
  }
  return trimmed;
}

