export type TraceQuadrant = 'CC' | 'CU' | 'IC' | 'IU';

export type UserRole = 'admin' | 'guru' | 'siswa';

export type QuestionType = 'essay' | 'mc' | 'true_false' | 'short_answer' | 'file_upload';

export type QuestionDifficulty = 'Mudah' | 'Sedang' | 'Sulit' | 'Dasar' | 'Tantangan';

export type ExerciseStatus = 'draft' | 'active' | 'locked' | 'completed';

export interface QuestionImage {
  id: string;
  name: string;
  dataUrl: string;
  storagePath?: string;
  size?: number;
}

export type CheatingViolationType =
  | 'tab_switch'
  | 'window_blur'
  | 'copy_attempt'
  | 'cut_attempt'
  | 'paste_attempt'
  | 'right_click'
  | 'fullscreen_exit'
  | 'devtools_attempt';

export interface CheatingViolationLog {
  id: string;
  type: CheatingViolationType;
  label: string;
  timestamp: string;
  questionIndex?: number;
  details?: string;
}

export interface AuthUser {
  id: string;
  name: string;
  role: UserRole;
  username?: string;
  email?: string;
  classCode?: string;
  className?: string;
  assignedClasses?: string[];
}

export interface StudentAccount {
  id: string;
  username: string;
  name: string;
  role: 'siswa';
  classCode?: string;
  className?: string;
  status: 'active' | 'inactive';
  createdAt: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  details: string;
}

export interface Question {
  id: string;
  q: string;
  opts: string[]; // 4-5 options for MC (A-E), ['Benar', 'Salah'] for true_false, [] for essay/short_answer
  correct: number; // index of correct option (0..4 for MC, 0 or 1 for true_false)
  explain: string; // Kunci / Rubrik Jawaban (opsional, untuk panduan AI & pembahasan)
  difficulty?: QuestionDifficulty;
  materi?: string;
  submateri?: string; // Topik (opsional)
  score?: number; // Poin
  caseId?: string;
  questionType?: QuestionType;
  acceptedAnswers?: string[]; // For short_answer (Isian Singkat)
  images?: QuestionImage[]; // Images stored in Supabase Storage or compressed base64 fallback
  attachmentName?: string;
  attachmentType?: string;
  attachmentUrl?: string;
  isPublished?: boolean;
}

export interface ImportedQuestionPreview {
  tempId: string;
  materi: string;
  submateri: string;
  questionText: string;
  optA: string;
  optB: string;
  optC: string;
  optD: string;
  optE?: string;
  correctKey: 'A' | 'B' | 'C' | 'D' | 'E' | '';
  explanation: string;
  difficulty: QuestionDifficulty;
  score: number;
  isValid: boolean;
  warnings: string[];
}

export interface AssessmentConfig {
  id: string;
  title: string;
  caseId: string;
  targetClassCodes: string[];
  durationMinutes: number;
  passingScore: number;
  feedbackDisclosure: 'immediate' | 'after_deadline';
  isActive: boolean;
  createdAt: string;
  totalQuestions: number;
  questionIds: string[];
  shuffleQuestions?: boolean;
  startAt?: string;
  deadlineAt?: string;
}

export interface Exercise {
  id: string;
  title: string;
  description: string;
  caseId: string;
  targetClassCodes: string[];
  status: ExerciseStatus;
  fileName?: string;
  fileType?: string;
  fileSize?: number;
  fileDataUrl?: string;
  questionIds: string[];
  shuffleQuestions: boolean;
  durationMinutes: number;
  startAt?: string;
  deadlineAt?: string;
  allowLate?: boolean;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TopicCase {
  id: string; // e.g. "01", "02", ..., "mod-..."
  title: string;
  short: string;
  symbol: string;
  desc: string;
  topic: string; // Indonesian topic
  grade: string;
  classCode?: string; // Optional class association for custom modules
  isCustom?: boolean;
  questions: Question[];
}

export interface ResponseItem {
  questionId: string;
  question: string;
  questionType?: QuestionType;
  answerIndex: number;
  answerText: string;
  essayAnswer?: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentUrl?: string;
  attachmentPath?: string;
  correct: boolean;
  confidence: 'sure' | 'unsure'; // 'sure' = Confident (Yakin), 'unsure' = Not Sure (Tidak Yakin)
  correctIndex: number;
  correctAnswerText: string;
  explanation: string;
  traceQuadrant: TraceQuadrant;
  maxScore?: number;
  manualScore?: number;
  teacherComment?: string;
}

export interface AssessmentSubmission {
  id: string;
  caseId: string;
  caseTitle: string;
  caseTopic: string;
  exerciseId?: string;
  submissionType?: 'case' | 'exercise';
  studentId?: string;
  studentName: string;
  studentClass: string;
  absentNumber: string;
  classCode: string;
  score: number;
  autoScore?: number;
  manualScore?: number;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  responses: ResponseItem[];
  attachmentName?: string;
  attachmentType?: string;
  attachmentUrl?: string;
  attachmentPath?: string;
  studentNote?: string;
  gradingStatus?: 'graded' | 'pending_manual';
  submittedAt: string;
  teacherVerified?: boolean;
  teacherFeedback?: string;
  remedialRecommended?: boolean;
  jawabanIds?: string[];
  violationCount?: number;
  violationLogs?: CheatingViolationLog[];
}

export interface EnrolledStudent {
  id: string;
  name: string;
  classCode: string;
  joinedAt: string;
}

export interface StudentSession {
  studentId: string;
  name: string;
  classCode: string;
  className: string;
  loginTime: string;
}

export interface StudentProfile {
  name: string;
  classRoom: string;
  absentNo: string;
  classCode: string;
  studentId?: string;
}

export interface ClassRoom {
  id?: string;
  code: string;
  name: string;
  grade: string;
  academicYear: string;
  isActive: boolean;
  studentCount: number;
  teacherId?: string;
  students?: EnrolledStudent[];
}
