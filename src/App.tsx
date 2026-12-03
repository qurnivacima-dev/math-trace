/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Topbar } from './components/Topbar';
import { Sidebar } from './components/Sidebar';
import { AuthPortal } from './components/AuthPortal';
import { IntroScreen } from './components/IntroScreen';
import { StudentOverview } from './components/StudentOverview';
import { CaseLibrary } from './components/CaseLibrary';
import { AssessmentRoom } from './components/AssessmentRoom';
import { ResultPage } from './components/ResultPage';
import { TraceReport } from './components/TraceReport';
import { TeacherOverview } from './components/TeacherOverview';
import { TeacherDashboard } from './components/TeacherDashboard';
import { TeacherResults } from './components/TeacherResults';
import { TeacherReport } from './components/TeacherReport';
import { ClassManagement } from './components/ClassManagement';
import { AdminDashboard } from './components/AdminDashboard';
import { StudentProfileModal } from './components/StudentProfileModal';
import { 
  ShieldAlert, 
  ArrowLeft
} from 'lucide-react';

const AccessDeniedView: React.FC<{ targetRole: string; currentRole: string; onBack: () => void }> = ({ 
  targetRole, 
  currentRole, 
  onBack 
}) => {
  return (
    <div className="p-8 max-w-xl mx-auto my-12 bg-[var(--bg-panel)] border border-red-300 dark:border-red-900/60 rounded-3xl shadow-xs text-center space-y-5 animate-fadeIn font-poppins">
      <div className="w-14 h-14 mx-auto bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 rounded-2xl flex items-center justify-center text-red-500">
        <ShieldAlert className="w-8 h-8" />
      </div>
      <div>
        <span className="text-[10px] font-mono-code text-red-600 dark:text-red-400 uppercase tracking-widest font-bold block">
          PEMBATASAN KEAMANAN · KONTROL AKSES BERBASIS PERAN
        </span>
        <h2 className="text-xl font-bold text-[var(--text-primary)] mt-1 font-display">
          Akses Ditolak ke Menu {targetRole}
        </h2>
        <p className="text-xs text-[var(--text-secondary)] mt-2 leading-relaxed">
          Akun Anda saat ini masuk dengan hak akses <strong className="uppercase text-[var(--accent-lime)]">{currentRole}</strong>. 
          Berdasarkan kebijakan pemisahan hak akses MATH:TRACE, Anda tidak memiliki otoritas untuk melihat atau memodifikasi modul {targetRole}.
        </p>
      </div>
      <div className="pt-2">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs font-semibold rounded-xl hover:opacity-95 transition-colors cursor-pointer shadow-xs"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Dasbor Utama Anda</span>
        </button>
      </div>
    </div>
  );
};

const AppContent: React.FC = () => {
  const { currentUser, activeTab, setActiveTab, theme } = useApp();
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [hasFinishedIntro, setHasFinishedIntro] = useState(false);
  const finishIntro = useCallback(() => setHasFinishedIntro(true), []);

  if (!currentUser) {
    return hasFinishedIntro
      ? <AuthPortal />
      : <IntroScreen onEnded={finishIntro} theme={theme} />;
  }

  const role = currentUser.role;
  const isTeacherTab =
    activeTab === 'teacher_dashboard' ||
    activeTab === 'teacher_students' ||
    activeTab === 'teacher_questions' ||
    activeTab === 'teacher_verify' ||
    activeTab === 'teacher_report' ||
    activeTab === 'teacher' ||
    activeTab === 'teacher_results' ||
    activeTab === 'teacher_analytics' ||
    activeTab === 'class_management';

  const getTeacherSectionTitle = () => {
    if (activeTab === 'teacher_students' || activeTab === 'class_management') {
      return 'Data · Manajemen Siswa & Kelas';
    }
    if (activeTab === 'teacher_questions' || activeTab === 'teacher') {
      return 'Data · Bank Soal & Latihan';
    }
    if (activeTab === 'teacher_verify' || activeTab === 'teacher_results') {
      return 'Verifikasi Jawaban & Penilaian';
    }
    if (activeTab === 'teacher_report' || activeTab === 'teacher_analytics') {
      return 'Laporan Hasil Belajar';
    }
    return 'Dashboard Utama Guru';
  };

  // 2. Strict Role-Based View Resolution
  const renderActiveView = () => {
    // A. ADMIN TABS
    if (activeTab.startsWith('admin_') || role === 'admin') {
      if (role !== 'admin' && activeTab.startsWith('admin_')) {
        return (
          <AccessDeniedView 
            targetRole="Administrator" 
            currentRole={role}
            onBack={() => setActiveTab(role === 'guru' ? 'teacher_dashboard' : 'overview')}
          />
        );
      }
      return <AdminDashboard />;
    }

    // B. GURU TABS
    if (role === 'guru' || isTeacherTab) {
      if (role === 'siswa') {
        return (
          <AccessDeniedView 
            targetRole="Guru / Pendidik" 
            currentRole="Siswa"
            onBack={() => setActiveTab('overview')}
          />
        );
      }

      const showStudents = activeTab === 'teacher_students' || activeTab === 'class_management';
      const showQuestions = activeTab === 'teacher_questions' || activeTab === 'teacher';
      const showVerify = activeTab === 'teacher_verify' || activeTab === 'teacher_results';
      const showReport = activeTab === 'teacher_report' || activeTab === 'teacher_analytics';
      const showDashboard = !showStudents && !showQuestions && !showVerify && !showReport;

      return (
        <div className="space-y-8 animate-fadeIn pb-12 font-poppins">
          {/* Guru Hero Header */}
          {showDashboard && (
            <div className="space-y-1">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] font-display tracking-tight">
                Halo, {currentUser.name || 'Guru'} 👋
              </h1>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] font-poppins">
                Kelola bank soal, jadwal kegiatan, dan analisis pemahaman siswa.
              </p>
            </div>
          )}
          {!showQuestions && !showDashboard && !showReport && (
            <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl p-6 sm:p-8 shadow-xs">
              <div className="space-y-1.5">
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] font-display tracking-tight">
                  {getTeacherSectionTitle()}
                </h2>
                {showVerify && (
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)] font-poppins">
                    Periksa jawaban yang dikumpulkan siswa. Pilihan ganda dinilai otomatis oleh sistem; periksa essay dan unggahan file lalu berikan nilai, umpan balik, serta verifikasi.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Sub View Content */}
          {showDashboard && <TeacherOverview />}
          {showStudents && <ClassManagement defaultSubTab="students" />}
          {showQuestions && <TeacherDashboard />}
          {showVerify && <TeacherResults hideGradesTab />}
          {showReport && <TeacherReport />}
        </div>
      );
    }

    // C. SISWA TABS
    return (
      <div className="space-y-8 animate-fadeIn pb-12 font-poppins">
        {/* Siswa Greeting Header (hanya ditampilkan pada halaman Ringkasan) */}
        {activeTab === 'overview' && (
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] font-display tracking-tight">
              Halo, {currentUser.name || 'Siswa'} 👋
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] font-poppins">
              Siap menguji pemahaman matematikamu hari ini?
            </p>
          </div>
        )}

        {/* Sub View Content */}
        {activeTab === 'overview' && <StudentOverview />}
        {activeTab === 'cases' && <CaseLibrary />}
        {activeTab === 'assessment' && <AssessmentRoom />}
        {activeTab === 'result' && <ResultPage />}
        {activeTab === 'report' && <TraceReport />}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col md:flex-row transition-colors font-poppins">
      {/* Left Sidebar Navigation */}
      <Sidebar />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar 
          onOpenProfile={() => setIsProfileModalOpen(true)}
        />

        {/* Main Spacious Container */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {renderActiveView()}
        </main>

        {/* Quiet Footer */}
        <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] py-6 px-4 sm:px-8 text-xs text-[var(--text-muted)] transition-colors">
          <div className="max-w-7xl mx-auto flex items-center justify-center text-center font-poppins">
            <div>© 2026 MATH:TRACE • Telusuri Prosesnya, Ukur Hasilnya</div>
          </div>
        </footer>
      </div>

      {/* Modals */}
      <StudentProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
      />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
