import { supabase, isSupabaseConfigured } from './supabase';
import {
  TopicCase,
  Question,
  ClassRoom,
  AssessmentConfig,
  AssessmentSubmission,
  AuditLog,
  AuthUser,
  EnrolledStudent,
  Exercise,
  ExerciseStatus,
  StudentAccount,
  ResponseItem,
} from '../types';
import { DEFAULT_CASES, DEFAULT_CLASSES } from '../data/defaultData';
import { mergeQuestionWithLocalExtras } from './imageCompression';
import { normalizeUtcTimestamp } from './dateUtils';

export interface AnnouncementItem {
  id: string;
  title: string;
  content: string;
  target: string;
  date: string;
  priority: string;
}

export interface TeacherRecord {
  id: string;
  username: string;
  name: string;
  email: string;
  status: string;
  assignedClasses: string[];
  createdAt: string;
}

let hasWarnedPermission = false;

export function isSchemaMissingError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  return (
    code === '42P01' ||
    code === '42883' ||
    code === '42703' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    code === 'PGRST202' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

export function isPermissionDeniedError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return code === '42501' || msg.includes('permission denied');
}

function logSupabaseError(context: string, err: any): void {
  if (!err || isSchemaMissingError(err)) return;
  if (isPermissionDeniedError(err)) {
    if (!hasWarnedPermission) {
      hasWarnedPermission = true;
      console.warn(
        'Supabase permission denied (42501): Jalankan query GRANT USAGE ON SCHEMA public dan GRANT SELECT, INSERT, UPDATE, DELETE untuk role anon & authenticated di SQL Editor Supabase.'
      );
    }
    return;
  }
  console.error(context, err.message);
}

function mapQuestionRow(row: any): Question {
  const mapped: Question = {
    id: row.id,
    caseId: row.case_id,
    q: row.q,
    opts: Array.isArray(row.opts)
      ? row.opts.map((o: any) => String(o ?? ''))
      : ['Pilihan A', 'Pilihan B', 'Pilihan C', 'Pilihan D'],
    correct: typeof row.correct === 'number' ? row.correct : 0,
    explain: row.explain || '',
    difficulty: row.difficulty || 'Sedang',
    materi: row.materi || undefined,
    submateri: row.submateri || undefined,
    score: typeof row.score === 'number' ? row.score : 10,
    questionType: row.question_type || 'mc',
    attachmentName: row.attachment_name || undefined,
    attachmentType: row.attachment_type || undefined,
    attachmentUrl: row.attachment_url || undefined,
    isPublished: row.is_published !== undefined ? Boolean(row.is_published) : true,
  };
  return mergeQuestionWithLocalExtras(mapped);
}

function mapClassRow(row: any): ClassRoom {
  const students: EnrolledStudent[] = Array.isArray(row.students) ? row.students : [];
  return {
    code: row.code,
    name: row.name,
    grade: row.grade || 'Kelas X SMA / Fase E',
    academicYear: row.academic_year || '2025/2026',
    isActive: Boolean(row.is_active),
    teacherId: row.teacher_id || undefined,
    studentCount: typeof row.student_count === 'number' ? row.student_count : students.length,
    students,
  };
}

function mapAssessmentRow(row: any): AssessmentConfig {
  return {
    id: row.id,
    title: row.title,
    caseId: row.case_id,
    targetClassCodes: Array.isArray(row.target_class_codes) ? row.target_class_codes : [],
    durationMinutes: Number(row.duration_minutes) || 45,
    passingScore: Number(row.passing_score) || 75,
    feedbackDisclosure: row.feedback_disclosure === 'immediate' ? 'immediate' : 'after_deadline',
    isActive: Boolean(row.is_active),
    createdAt: row.created_at || new Date().toISOString(),
    totalQuestions: Number(row.total_questions) || 0,
    questionIds: Array.isArray(row.question_ids) ? row.question_ids : [],
    shuffleQuestions: Boolean(row.shuffle_questions),
    startAt: row.start_at || undefined,
    deadlineAt: row.deadline_at || undefined,
  };
}

function mapExerciseRow(row: any): Exercise {
  return {
    id: row.id,
    title: row.title,
    description: row.description || '',
    caseId: row.case_id || '01',
    targetClassCodes: Array.isArray(row.target_class_codes) ? row.target_class_codes : [],
    status: (['draft', 'active', 'locked', 'completed'].includes(row.status)
      ? row.status
      : 'draft') as ExerciseStatus,
    fileName: row.file_name || undefined,
    fileType: row.file_type || undefined,
    fileSize: typeof row.file_size === 'number' ? row.file_size : undefined,
    fileDataUrl: row.file_data_url || undefined,
    questionIds: Array.isArray(row.question_ids) ? row.question_ids : [],
    shuffleQuestions: Boolean(row.shuffle_questions),
    durationMinutes: Number(row.duration_minutes) || 45,
    startAt: row.start_at || undefined,
    deadlineAt: row.deadline_at || undefined,
    allowLate: Boolean(row.allow_late),
    createdBy: row.created_by || undefined,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
  };
}

function mapSubmissionRow(row: any): AssessmentSubmission {
  return {
    id: row.id,
    caseId: row.case_id,
    caseTitle: row.case_title,
    caseTopic: row.case_topic,
    exerciseId: row.exercise_id || undefined,
    submissionType: row.submission_type === 'exercise' ? 'exercise' : 'case',
    studentName: row.student_name,
    studentClass: row.student_class,
    absentNumber: row.absent_number || '01',
    classCode: row.class_code,
    score: Number(row.score) || 0,
    autoScore: typeof row.auto_score === 'number' ? row.auto_score : undefined,
    manualScore: typeof row.manual_score === 'number' ? row.manual_score : undefined,
    totalQuestions: Number(row.total_questions) || 0,
    correctCount: Number(row.correct_count) || 0,
    incorrectCount: Number(row.incorrect_count) || 0,
    responses: Array.isArray(row.responses) ? row.responses : [],
    attachmentName: row.attachment_name || undefined,
    attachmentType: row.attachment_type || undefined,
    attachmentUrl: row.attachment_url || undefined,
    studentNote: row.student_note || undefined,
    gradingStatus: row.grading_status === 'pending_manual' ? 'pending_manual' : 'graded',
    submittedAt: normalizeUtcTimestamp(row.submitted_at),
    teacherVerified: Boolean(row.teacher_verified),
    teacherFeedback: row.teacher_feedback || undefined,
    remedialRecommended: Boolean(row.remedial_recommended),
  };
}

export async function seedDefaultCasesToSupabase(): Promise<void> {
  if (!supabase) return;
  const caseRows = DEFAULT_CASES.map((c, idx) => ({
    id: c.id,
    title: c.title,
    short: c.short,
    symbol: c.symbol,
    description: c.desc,
    topic: c.topic,
    grade: c.grade,
    sort_order: idx + 1,
  }));

  await supabase.from('topic_cases').upsert(caseRows, { onConflict: 'id' });

  const questionRows = DEFAULT_CASES.flatMap((c) =>
    c.questions.map((q) => ({
      id: q.id,
      case_id: c.id,
      q: q.q,
      opts: q.opts,
      correct: q.correct,
      explain: q.explain,
      difficulty: q.difficulty || 'Sedang',
      materi: q.materi || c.title,
      submateri: q.submateri || null,
      score: q.score ?? 10,
    }))
  );

  if (questionRows.length > 0) {
    await supabase.from('questions').upsert(questionRows, { onConflict: 'id' });
  }
}

export async function seedDefaultClassesToSupabase(): Promise<void> {
  if (!supabase) return;
  const rows = DEFAULT_CLASSES.map((cls) => ({
    code: cls.code,
    name: cls.name,
    grade: cls.grade,
    academic_year: cls.academicYear,
    is_active: cls.isActive,
    teacher_id: cls.teacherId || 'usr_guru_01',
    student_count: cls.studentCount || 0,
    students: cls.students || [],
  }));
  await supabase.from('classes').upsert(rows, { onConflict: 'code' });
}

export async function fetchAllCasesFromSupabase(): Promise<TopicCase[] | null> {
  if (!supabase || !isSupabaseConfigured) return null;

  // Query with extended columns first, fall back to base columns if migration hasn't run yet
  let { data, error } = await supabase
    .from('topic_cases')
    .select(
      'id, title, short, symbol, description, topic, grade, sort_order, questions(id, case_id, q, opts, correct, explain, difficulty, materi, submateri, score, question_type, attachment_name, attachment_type, attachment_url, is_published, created_at)'
    )
    .order('sort_order', { ascending: true });

  if (error && (error.code === '42703' || String(error.message || '').includes('column'))) {
    const fallbackRes = await supabase
      .from('topic_cases')
      .select(
        'id, title, short, symbol, description, topic, grade, sort_order, questions(id, case_id, q, opts, correct, explain, difficulty, materi, submateri, score, created_at)'
      )
      .order('sort_order', { ascending: true });
    data = fallbackRes.data as any;
    error = fallbackRes.error;
  }

  if (error) {
    logSupabaseError('Supabase fetch cases error:', error);
    return null;
  }

  if (!data || data.length === 0) {
    await seedDefaultCasesToSupabase();
    return DEFAULT_CASES;
  }

  return data.map((row: any) => {
    const rawQuestions = Array.isArray(row.questions) ? row.questions : [];
    const sortedQuestions = [...rawQuestions].sort((a, b) => {
      const tA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return tA - tB;
    });
    return {
      id: row.id,
      title: row.title,
      short: row.short,
      symbol: row.symbol,
      desc: row.description || '',
      topic: row.topic,
      grade: row.grade || 'Kelas X / Fase E',
      isCustom: !DEFAULT_CASES.some(d => d.id === row.id),
      questions: sortedQuestions.map(mapQuestionRow),
    };
  });
}

export async function upsertCaseInSupabase(mod: TopicCase, sortOrder = 99): Promise<void> {
  if (!supabase || !isSupabaseConfigured) return;
  const { error } = await supabase.from('topic_cases').upsert(
    {
      id: mod.id,
      title: mod.title,
      short: mod.short,
      symbol: mod.symbol,
      description: mod.desc,
      topic: mod.topic,
      grade: mod.grade,
      sort_order: sortOrder,
    },
    { onConflict: 'id' }
  );
  if (error) {
    logSupabaseError('Supabase upsert case error:', error);
  }
}

export async function deleteCaseFromSupabase(caseId: string): Promise<void> {
  if (!supabase || !isSupabaseConfigured) return;
  const { error } = await supabase.from('topic_cases').delete().eq('id', caseId);
  if (error) {
    logSupabaseError('Supabase delete case error:', error);
  }
}

export async function upsertQuestionInSupabase(caseId: string, question: Question): Promise<void> {
  if (!supabase) return;
  const extendedPayload = {
    id: question.id,
    case_id: caseId,
    q: question.q,
    opts: question.opts,
    correct: question.correct,
    explain: question.explain,
    difficulty: question.difficulty || 'Sedang',
    materi: question.materi || null,
    submateri: question.submateri || null,
    score: question.score ?? 10,
    question_type: question.questionType || 'mc',
    attachment_name: question.attachmentName || null,
    attachment_type: question.attachmentType || null,
    attachment_url: question.attachmentUrl || null,
    is_published: question.isPublished !== undefined ? question.isPublished : true,
  };

  let { error } = await supabase.from('questions').upsert(extendedPayload, { onConflict: 'id' });

  if (error && isSchemaMissingError(error)) {
    const baseRes = await supabase.from('questions').upsert(
      {
        id: question.id,
        case_id: caseId,
        q: question.q,
        opts: question.opts,
        correct: question.correct,
        explain: question.explain,
        difficulty: question.difficulty || 'Sedang',
        materi: question.materi || null,
        submateri: question.submateri || null,
        score: question.score ?? 10,
      },
      { onConflict: 'id' }
    );
    error = baseRes.error;
  }

  if (error) {
    logSupabaseError('Supabase upsert question error:', error);
  }
}

export async function bulkInsertQuestionsInSupabase(
  items: Array<{ caseId: string; question: Question }>
): Promise<void> {
  if (!supabase || items.length === 0) return;
  const rows = items.map(({ caseId, question }) => ({
    id: question.id,
    case_id: caseId,
    q: question.q,
    opts: question.opts,
    correct: question.correct,
    explain: question.explain,
    difficulty: question.difficulty || 'Sedang',
    materi: question.materi || null,
    submateri: question.submateri || null,
    score: question.score ?? 10,
  }));
  const { error } = await supabase.from('questions').insert(rows);
  if (error) {
    logSupabaseError('Supabase bulk insert questions error:', error);
  }
}

export async function deleteQuestionFromSupabase(caseId: string, questionId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('questions')
    .delete()
    .eq('id', questionId)
    .eq('case_id', caseId);
  if (error) {
    logSupabaseError('Supabase delete question error:', error);
  }
}

export async function fetchClassesFromSupabase(): Promise<ClassRoom[] | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const { data, error } = await supabase
    .from('classes')
    .select('*')
    .order('created_at', { ascending: true });

  if (error) {
    logSupabaseError('Supabase fetch classes error:', error);
    return null;
  }

  if (!data || data.length === 0) {
    await seedDefaultClassesToSupabase();
    return DEFAULT_CLASSES;
  }

  return data.map(mapClassRow);
}

export async function upsertClassInSupabase(cls: ClassRoom): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('classes').upsert(
    {
      code: cls.code,
      name: cls.name,
      grade: cls.grade,
      academic_year: cls.academicYear,
      is_active: cls.isActive,
      teacher_id: cls.teacherId || null,
      student_count: cls.studentCount,
      students: cls.students || [],
    },
    { onConflict: 'code' }
  );
  if (error) {
    logSupabaseError('Supabase upsert class error:', error);
  }
}

export async function updateClassInSupabase(
  code: string,
  patch: Partial<{ name: string; is_active: boolean; student_count: number; students: EnrolledStudent[] }>
): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('classes').update(patch).eq('code', code);
  if (error) {
    logSupabaseError('Supabase update class error:', error);
  }
}

export async function deleteClassFromSupabase(code: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('classes').delete().eq('code', code);
  if (error) {
    logSupabaseError('Supabase delete class error:', error);
  }
}

export async function fetchAssessmentsFromSupabase(): Promise<AssessmentConfig[] | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const { data, error } = await supabase
    .from('assessments')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    logSupabaseError('Supabase fetch assessments error:', error);
    return null;
  }

  return (data || []).map(mapAssessmentRow);
}

export async function insertAssessmentInSupabase(asm: AssessmentConfig): Promise<void> {
  if (!supabase) return;
  let { error } = await supabase.from('assessments').insert({
    id: asm.id,
    title: asm.title,
    case_id: asm.caseId,
    target_class_codes: asm.targetClassCodes,
    duration_minutes: asm.durationMinutes,
    passing_score: asm.passingScore,
    feedback_disclosure: asm.feedbackDisclosure,
    is_active: asm.isActive,
    total_questions: asm.totalQuestions,
    question_ids: asm.questionIds,
    shuffle_questions: Boolean(asm.shuffleQuestions),
    start_at: asm.startAt || null,
    deadline_at: asm.deadlineAt || null,
    created_at: asm.createdAt,
  });

  if (error && isSchemaMissingError(error)) {
    const baseRes = await supabase.from('assessments').insert({
      id: asm.id,
      title: asm.title,
      case_id: asm.caseId,
      target_class_codes: asm.targetClassCodes,
      duration_minutes: asm.durationMinutes,
      passing_score: asm.passingScore,
      feedback_disclosure: asm.feedbackDisclosure,
      is_active: asm.isActive,
      total_questions: asm.totalQuestions,
      question_ids: asm.questionIds,
      created_at: asm.createdAt,
    });
    error = baseRes.error;
  }

  if (error) {
    logSupabaseError('Supabase insert assessment error:', error);
  }
}

export async function toggleAssessmentInSupabase(id: string, isActive: boolean): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('assessments')
    .update({ is_active: isActive })
    .eq('id', id);
  if (error) {
    logSupabaseError('Supabase toggle assessment error:', error);
  }
}

// Exercises (Latihan) CRUD
export async function fetchExercisesFromSupabase(): Promise<Exercise[] | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const { data, error } = await supabase
    .from('exercises')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    logSupabaseError('Supabase fetch exercises error:', error);
    return null;
  }

  return (data || []).map(mapExerciseRow);
}

export async function upsertExerciseInSupabase(ex: Exercise): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from('exercises').upsert(
    {
      id: ex.id,
      title: ex.title,
      description: ex.description,
      case_id: ex.caseId,
      target_class_codes: ex.targetClassCodes,
      status: ex.status,
      file_name: ex.fileName || null,
      file_type: ex.fileType || null,
      file_size: ex.fileSize || null,
      file_data_url: ex.fileDataUrl || null,
      question_ids: ex.questionIds,
      shuffle_questions: ex.shuffleQuestions,
      duration_minutes: ex.durationMinutes,
      start_at: ex.startAt || null,
      deadline_at: ex.deadlineAt || null,
      allow_late: Boolean(ex.allowLate),
      created_by: ex.createdBy || null,
      created_at: ex.createdAt,
      updated_at: ex.updatedAt,
    },
    { onConflict: 'id' }
  );
  if (error) {
    logSupabaseError('Supabase upsert exercise error:', error);
    return false;
  }
  return true;
}

export async function updateExerciseStatusInSupabase(id: string, status: ExerciseStatus): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('exercises')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) {
    logSupabaseError('Supabase update exercise status error:', error);
  }
}

export async function deleteExerciseFromSupabase(id: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('exercises').delete().eq('id', id);
  if (error) {
    logSupabaseError('Supabase delete exercise error:', error);
  }
}

export async function fetchSubmissionsFromSupabase(): Promise<AssessmentSubmission[] | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const { data, error } = await supabase
    .from('submissions')
    .select('*')
    .order('submitted_at', { ascending: false });

  if (error) {
    logSupabaseError('Supabase fetch submissions error:', error);
    return null;
  }

  return (data || []).map(mapSubmissionRow);
}

export async function saveSubmissionInSupabase(sub: AssessmentSubmission): Promise<void> {
  if (!supabase) return;

  if (sub.exerciseId) {
    await supabase
      .from('submissions')
      .delete()
      .eq('exercise_id', sub.exerciseId)
      .eq('student_name', sub.studentName);
  } else {
    await supabase
      .from('submissions')
      .delete()
      .eq('case_id', sub.caseId)
      .eq('student_name', sub.studentName);
  }

  let { error } = await supabase.from('submissions').insert({
    id: sub.id,
    case_id: sub.caseId,
    case_title: sub.caseTitle,
    case_topic: sub.caseTopic,
    exercise_id: sub.exerciseId || null,
    submission_type: sub.submissionType || 'case',
    student_name: sub.studentName,
    student_class: sub.studentClass,
    absent_number: sub.absentNumber,
    class_code: sub.classCode,
    score: sub.score,
    auto_score: sub.autoScore ?? sub.score,
    manual_score: sub.manualScore ?? null,
    total_questions: sub.totalQuestions,
    correct_count: sub.correctCount,
    incorrect_count: sub.incorrectCount,
    responses: sub.responses,
    attachment_name: sub.attachmentName || null,
    attachment_type: sub.attachmentType || null,
    attachment_url: sub.attachmentUrl || null,
    student_note: sub.studentNote || null,
    grading_status: sub.gradingStatus || 'graded',
    submitted_at: sub.submittedAt,
    teacher_verified: Boolean(sub.teacherVerified),
    teacher_feedback: sub.teacherFeedback || null,
    remedial_recommended: Boolean(sub.remedialRecommended),
  });

  if (error && isSchemaMissingError(error)) {
    const baseRes = await supabase.from('submissions').insert({
      id: sub.id,
      case_id: sub.caseId,
      case_title: sub.caseTitle,
      case_topic: sub.caseTopic,
      student_name: sub.studentName,
      student_class: sub.studentClass,
      absent_number: sub.absentNumber,
      class_code: sub.classCode,
      score: sub.score,
      total_questions: sub.totalQuestions,
      correct_count: sub.correctCount,
      incorrect_count: sub.incorrectCount,
      responses: sub.responses,
      submitted_at: sub.submittedAt,
      teacher_verified: Boolean(sub.teacherVerified),
      teacher_feedback: sub.teacherFeedback || null,
      remedial_recommended: Boolean(sub.remedialRecommended),
    });
    error = baseRes.error;
  }

  if (error) {
    logSupabaseError('Supabase save submission error:', error);
  }
}

export async function verifySubmissionInSupabase(
  submissionId: string,
  feedback: string,
  remedial?: boolean
): Promise<void> {
  if (!supabase) return;
  const patch: Record<string, any> = {
    teacher_verified: true,
    teacher_feedback: feedback,
  };
  if (remedial !== undefined) {
    patch.remedial_recommended = remedial;
  }
  const { error } = await supabase
    .from('submissions')
    .update(patch)
    .eq('id', submissionId);
  if (error) {
    logSupabaseError('Supabase verify submission error:', error);
  }
}

export async function gradeSubmissionInSupabase(
  submissionId: string,
  payload: {
    responses?: ResponseItem[];
    manualScore?: number;
    finalScore: number;
    feedback: string;
    remedial?: boolean;
  }
): Promise<void> {
  if (!supabase) return;
  const extendedPatch: Record<string, any> = {
    score: payload.finalScore,
    teacher_verified: true,
    teacher_feedback: payload.feedback,
    grading_status: 'graded',
  };
  if (payload.responses) extendedPatch.responses = payload.responses;
  if (payload.manualScore !== undefined) extendedPatch.manual_score = payload.manualScore;
  if (payload.remedial !== undefined) extendedPatch.remedial_recommended = payload.remedial;

  let { error } = await supabase
    .from('submissions')
    .update(extendedPatch)
    .eq('id', submissionId);

  if (error && isSchemaMissingError(error)) {
    const basePatch: Record<string, any> = {
      score: payload.finalScore,
      teacher_verified: true,
      teacher_feedback: payload.feedback,
    };
    if (payload.responses) basePatch.responses = payload.responses;
    if (payload.remedial !== undefined) basePatch.remedial_recommended = payload.remedial;
    const baseRes = await supabase
      .from('submissions')
      .update(basePatch)
      .eq('id', submissionId);
    error = baseRes.error;
  }

  if (error) {
    logSupabaseError('Supabase grade submission error:', error);
  }
}

export async function deleteSubmissionInSupabase(submissionId: string): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase
    .from('submissions')
    .delete()
    .eq('id', submissionId);
  if (error && !isSchemaMissingError(error)) {
    logSupabaseError('Supabase delete submission error:', error);
  }
}

export async function fetchAuditLogsFromSupabase(): Promise<AuditLog[] | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const { data, error } = await supabase
    .from('audit_logs')
    .select('*')
    .order('timestamp', { ascending: false })
    .limit(50);

  if (error) {
    logSupabaseError('Supabase fetch audit logs error:', error);
    return null;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    timestamp: row.timestamp,
    actor: row.actor,
    action: row.action,
    details: row.details,
  }));
}

export async function insertAuditLogInSupabase(log: AuditLog): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('audit_logs').insert({
    id: log.id,
    timestamp: log.timestamp,
    actor: log.actor,
    action: log.action,
    details: log.details,
  });
  if (error) {
    logSupabaseError('Supabase insert audit log error:', error);
  }
}

export async function verifyUserLoginInSupabase(
  username: string,
  password: string
): Promise<{
  status: 'ok' | 'invalid' | 'inactive' | 'unavailable';
  user?: AuthUser;
}> {
  if (!supabase || !isSupabaseConfigured) {
    return { status: 'unavailable' };
  }

  const { data, error } = await supabase.rpc('verify_user_login', {
    p_username: username.trim(),
    p_password: password,
  });

  if (error) {
    logSupabaseError('Supabase login RPC error:', error);
    return { status: 'unavailable' };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return { status: 'invalid' };
  }

  if (row.status === 'inactive') {
    return { status: 'inactive' };
  }

  return {
    status: 'ok',
    user: {
      id: row.id,
      username: row.username,
      name: row.name,
      role: row.role,
      email: row.email || undefined,
      classCode: row.class_code || undefined,
      className: row.class_name || undefined,
      assignedClasses: Array.isArray(row.assigned_classes) ? row.assigned_classes : undefined,
    },
  };
}

export async function fetchTeachersFromSupabase(): Promise<TeacherRecord[] | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const { data, error } = await supabase.rpc('get_teachers_list');
  if (error) {
    logSupabaseError('Supabase fetch teachers error:', error);
    return null;
  }
  return (data || []).map((row: any) => ({
    id: row.id,
    username: row.username,
    name: row.name,
    email: row.email || '',
    status: row.status || 'active',
    assignedClasses: Array.isArray(row.assigned_classes) ? row.assigned_classes : [],
    createdAt: row.created_at,
  }));
}

export async function createTeacherInSupabase(payload: {
  username: string;
  password: string;
  name: string;
  email: string;
}): Promise<{ success: boolean; teacher?: TeacherRecord; message?: string; unavailable?: boolean }> {
  if (!supabase || !isSupabaseConfigured) {
    return { success: false, unavailable: true };
  }

  const { data, error } = await supabase.rpc('create_teacher_user', {
    p_username: payload.username.trim(),
    p_password: payload.password,
    p_name: payload.name.trim(),
    p_email: payload.email.trim(),
  });

  if (error) {
    if (isSchemaMissingError(error) || isPermissionDeniedError(error)) {
      logSupabaseError('Supabase create teacher error:', error);
      return { success: false, unavailable: true };
    }
    return { success: false, message: error.message };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return { success: false, message: 'Gagal menyimpan akun guru ke Supabase.' };
  }

  return {
    success: true,
    teacher: {
      id: row.id,
      username: row.username,
      name: row.name,
      email: row.email || '',
      status: row.status || 'active',
      assignedClasses: Array.isArray(row.assigned_classes) ? row.assigned_classes : [],
      createdAt: row.created_at,
    },
  };
}

export async function toggleTeacherStatusInSupabase(
  userId: string
): Promise<{ success: boolean; teacher?: TeacherRecord; unavailable?: boolean }> {
  if (!supabase || !isSupabaseConfigured) {
    return { success: false, unavailable: true };
  }

  const { data, error } = await supabase.rpc('toggle_teacher_status', {
    p_user_id: userId,
  });

  if (error) {
    logSupabaseError('Supabase toggle teacher error:', error);
    return { success: false, unavailable: isSchemaMissingError(error) || isPermissionDeniedError(error) };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { success: false };

  return {
    success: true,
    teacher: {
      id: row.id,
      username: row.username,
      name: row.name,
      email: row.email || '',
      status: row.status,
      assignedClasses: Array.isArray(row.assigned_classes) ? row.assigned_classes : [],
      createdAt: row.created_at,
    },
  };
}

// Student Accounts Management RPCs
export async function fetchStudentsFromSupabase(): Promise<StudentAccount[] | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const { data, error } = await supabase.rpc('get_students_list');
  if (error) {
    logSupabaseError('Supabase fetch students error:', error);
    return null;
  }
  return (data || []).map((row: any) => ({
    id: row.id,
    username: row.username,
    name: row.name,
    role: 'siswa',
    classCode: row.class_code || '12345E',
    className: row.class_name || 'X-A',
    status: row.status === 'inactive' ? 'inactive' : 'active',
    createdAt: row.created_at,
  }));
}

export async function createStudentInSupabase(payload: {
  username: string;
  password: string;
  name: string;
  classCode: string;
  className: string;
}): Promise<{ success: boolean; student?: StudentAccount; message?: string; unavailable?: boolean }> {
  if (!supabase || !isSupabaseConfigured) {
    return { success: false, unavailable: true };
  }
  const { data, error } = await supabase.rpc('create_student_user', {
    p_username: payload.username.trim(),
    p_password: payload.password,
    p_name: payload.name.trim(),
    p_class_code: payload.classCode,
    p_class_name: payload.className,
  });

  if (error) {
    if (isSchemaMissingError(error) || isPermissionDeniedError(error)) {
      logSupabaseError('Supabase create student error:', error);
      return { success: false, unavailable: true };
    }
    return { success: false, message: error.message };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { success: false, message: 'Gagal menambahkan siswa.' };
  return {
    success: true,
    student: {
      id: row.id,
      username: row.username,
      name: row.name,
      role: 'siswa',
      classCode: row.class_code || payload.classCode,
      className: row.class_name || payload.className,
      status: row.status === 'inactive' ? 'inactive' : 'active',
      createdAt: row.created_at,
    },
  };
}

export async function updateStudentInSupabase(payload: {
  id: string;
  name: string;
  username: string;
  classCode: string;
  className: string;
  status: 'active' | 'inactive';
  newPassword?: string;
}): Promise<{ success: boolean; student?: StudentAccount; message?: string; unavailable?: boolean }> {
  if (!supabase || !isSupabaseConfigured) {
    return { success: false, unavailable: true };
  }
  const { data, error } = await supabase.rpc('update_student_user', {
    p_user_id: payload.id,
    p_name: payload.name.trim(),
    p_username: payload.username.trim(),
    p_class_code: payload.classCode,
    p_class_name: payload.className,
    p_status: payload.status,
    p_new_password: payload.newPassword?.trim() || null,
  });

  if (error) {
    if (isSchemaMissingError(error) || isPermissionDeniedError(error)) {
      logSupabaseError('Supabase update student error:', error);
      return { success: false, unavailable: true };
    }
    return { success: false, message: error.message };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { success: false, message: 'Siswa tidak ditemukan.' };
  return {
    success: true,
    student: {
      id: row.id,
      username: row.username,
      name: row.name,
      role: 'siswa',
      classCode: row.class_code || payload.classCode,
      className: row.class_name || payload.className,
      status: row.status === 'inactive' ? 'inactive' : 'active',
      createdAt: row.created_at,
    },
  };
}

export async function deleteStudentInSupabase(
  userId: string
): Promise<{ success: boolean; unavailable?: boolean }> {
  if (!supabase || !isSupabaseConfigured) {
    return { success: false, unavailable: true };
  }
  const { error } = await supabase.rpc('delete_student_user', { p_user_id: userId });
  if (error) {
    if (isSchemaMissingError(error) || isPermissionDeniedError(error)) {
      logSupabaseError('Supabase delete student error:', error);
      return { success: false, unavailable: true };
    }
    return { success: false };
  }
  return { success: true };
}

export async function fetchAnnouncementsFromSupabase(): Promise<AnnouncementItem[] | null> {
  if (!supabase || !isSupabaseConfigured) return null;
  const { data, error } = await supabase
    .from('announcements')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    logSupabaseError('Supabase fetch announcements error:', error);
    return null;
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    title: row.title,
    content: row.content,
    target: row.target,
    date: row.date_label,
    priority: row.priority || 'Normal',
  }));
}

export async function insertAnnouncementInSupabase(ann: AnnouncementItem): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.from('announcements').insert({
    id: ann.id,
    title: ann.title,
    content: ann.content,
    target: ann.target,
    date_label: ann.date,
    priority: ann.priority,
  });
  if (error) {
    logSupabaseError('Supabase insert announcement error:', error);
  }
}

export async function resetSupabaseToDefaults(): Promise<void> {
  if (!supabase) return;
  await supabase.from('submissions').delete().neq('id', '');
  await supabase.from('questions').delete().neq('id', '');
  await supabase.from('classes').delete().neq('code', '');
  await seedDefaultCasesToSupabase();
  await seedDefaultClassesToSupabase();
}
