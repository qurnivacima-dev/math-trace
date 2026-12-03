import { TopicCase, AssessmentSubmission, ClassRoom } from '../types';

export const DEFAULT_CASES: TopicCase[] = [];

export const DEFAULT_CLASSES: ClassRoom[] = [
  {
    code: "12345E",
    name: "X-A (Fase E)",
    grade: "Kelas X SMA",
    academicYear: "2025/2026",
    isActive: true,
    studentCount: 0,
    students: []
  },
  {
    code: "MTH-XA-2026",
    name: "X-B (Fase E)",
    grade: "Kelas X SMA",
    academicYear: "2025/2026",
    isActive: true,
    studentCount: 0,
    students: []
  },
  {
    code: "FASE-E10",
    name: "X-MIPA 1 (Fase E)",
    grade: "Kelas X SMA",
    academicYear: "2025/2026",
    isActive: true,
    studentCount: 0,
    students: []
  }
];

export const INITIAL_SUBMISSIONS: AssessmentSubmission[] = [];
