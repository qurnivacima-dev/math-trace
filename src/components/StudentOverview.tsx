import React from 'react';
import { useApp } from '../context/AppContext';
import { ListChecks, History, ArrowRight } from 'lucide-react';

export const StudentOverview: React.FC = () => {
  const { 
    cases, 
    exercises, 
    submissions, 
    setActiveTab, 
    setStudentExamFilter,
    studentProfile, 
    studentSession 
  } = useApp();

  const currentStudentName = studentSession ? studentSession.name : studentProfile.name;
  const studentClassCode = studentSession?.classCode || studentProfile.classCode || '12345E';

  const studentSubmissions = submissions.filter(
    s => s.studentName.toLowerCase() === currentStudentName.toLowerCase()
  );

  const classExercises = exercises.filter(
    ex =>
      ex.status !== 'draft' &&
      (ex.targetClassCodes.length === 0 || ex.targetClassCodes.includes(studentClassCode))
  );

  const availableCasesCount = cases.filter(c => {
    const qIds = new Set(c.questions.map(q => q.id));
    const sub = studentSubmissions.find(
      s => !s.exerciseId && (s.caseId === c.id || qIds.has(s.caseId) || s.responses.some(r => qIds.has(r.questionId)))
    );
    const isDoneWithoutRetake = Boolean(sub && !(sub.teacherVerified && sub.remedialRecommended));
    const hasQs = c.questions.some(q => q.isPublished !== false);
    return !isDoneWithoutRetake && hasQs;
  }).length;

  const availableExercisesCount = classExercises.filter(ex => {
    const sub = studentSubmissions.find(s => s.exerciseId === ex.id);
    const isDoneWithoutRetake = Boolean(sub && !(sub.teacherVerified && sub.remedialRecommended));
    const isPastDeadline =
      ex.deadlineAt && !ex.allowLate && Date.now() > new Date(ex.deadlineAt).getTime();
    const isBeforeStart = ex.startAt && Date.now() < new Date(ex.startAt).getTime();
    return !isDoneWithoutRetake && ex.status === 'active' && !isPastDeadline && !isBeforeStart;
  }).length;

  const totalAvailable = availableCasesCount + availableExercisesCount;
  const totalHistory = studentSubmissions.length;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-fadeIn">
      {/* Card 1: Ujian Tersedia */}
      <div
        onClick={() => {
          setStudentExamFilter('available');
          setActiveTab('cases');
        }}
        className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[#1E3A8A] dark:hover:border-blue-400 rounded-3xl p-6 sm:p-7 shadow-xs cursor-pointer card-interactive flex flex-col justify-between group"
      >
        <div className="flex items-center justify-between">
          <div className="w-12 h-12 rounded-2xl bg-[#E3EEFF] dark:bg-[#1E3A8A]/40 text-[#1E3A8A] dark:text-[#93C5FD] flex items-center justify-center">
            <ListChecks className="w-6 h-6" strokeWidth={1.85} />
          </div>
          <ArrowRight className="w-5 h-5 text-[var(--text-muted)] group-hover:text-[#1E3A8A] dark:group-hover:text-[#93C5FD] transition-colors" />
        </div>

        <div className="mt-8 space-y-1">
          <div className="text-4xl sm:text-5xl font-extrabold font-mono-code text-[var(--text-primary)]">
            {totalAvailable}
          </div>
          <h3 className="text-base font-bold text-[var(--text-primary)]">
            Ujian Tersedia
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Yang sedang/akan berlangsung
          </p>
        </div>
      </div>

      {/* Card 2: Riwayat Ujian */}
      <div
        onClick={() => {
          setActiveTab('report');
        }}
        className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[#1E3A8A] dark:hover:border-blue-400 rounded-3xl p-6 sm:p-7 shadow-xs cursor-pointer card-interactive flex flex-col justify-between group"
      >
        <div className="flex items-center justify-between">
          <div className="w-12 h-12 rounded-2xl bg-[#E3EEFF] dark:bg-[#1E3A8A]/40 text-[#1E3A8A] dark:text-[#93C5FD] flex items-center justify-center">
            <History className="w-6 h-6" strokeWidth={1.85} />
          </div>
          <ArrowRight className="w-5 h-5 text-[var(--text-muted)] group-hover:text-[#1E3A8A] dark:group-hover:text-[#93C5FD] transition-colors" />
        </div>

        <div className="mt-8 space-y-1">
          <div className="text-4xl sm:text-5xl font-extrabold font-mono-code text-[var(--text-primary)]">
            {totalHistory}
          </div>
          <h3 className="text-base font-bold text-[var(--text-primary)]">
            Riwayat Ujian
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Total percobaan
          </p>
        </div>
      </div>
    </div>
  );
};
