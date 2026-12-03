import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { 
  Sun, 
  Moon, 
  ArrowRight, 
  AlertCircle, 
  School, 
  CheckCircle2, 
  Key, 
  User,
  Info
} from 'lucide-react';
import { AboutMathTraceModal } from './AboutMathTraceModal';

interface StudentEntryGateProps {
  onOpenHelp?: () => void;
}

export const StudentEntryGate: React.FC<StudentEntryGateProps> = () => {
  const { theme, toggleTheme, validateAndJoinClass, setUserRole, classes } = useApp();

  const [studentName, setStudentName] = useState('');
  const [classCode, setClassCode] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    setTimeout(() => {
      const result = validateAndJoinClass(studentName, classCode);
      setIsLoading(false);

      if (!result.success && result.message) {
        setErrorMessage(result.message);
      }
    }, 200);
  };

  // Quick fill test data helper for convenient testing
  const handleQuickTest = () => {
    setStudentName('Aulia Septyana');
    setClassCode('12345E');
    setErrorMessage(null);
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col justify-between transition-colors">
      <AboutMathTraceModal isOpen={aboutModalOpen} onClose={() => setAboutModalOpen(false)} />
      {/* Top Utility Header */}
      <header className="p-4 sm:p-6 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="w-12 h-9 shrink-0">
            <img src="/assets/mathtrace-logo.jpeg" alt="Logo MATH:TRACE" className="w-full h-full object-contain" />
          </div>
          <div>
            <div className="font-extrabold text-xs sm:text-sm tracking-widest text-[var(--text-primary)] flex items-center gap-1 font-mono-code">
              MATH<span className="text-[var(--accent-lime)]">:TRACE</span>
            </div>
          </div>
        </div>

        {/* Controls: Teacher Switch & Theme Toggle */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Switch to Teacher Mode */}
          <button
            onClick={() => setUserRole('teacher')}
            className="flex items-center gap-1.5 px-3 py-1.5 border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-mono-code transition-colors"
            title="Masuk ke Dasbor Guru untuk mengelola kelas dan bank soal"
          >
            <School className="w-3.5 h-3.5 text-[var(--accent-lime)]" />
            <span className="hidden sm:inline">Masuk sebagai Guru</span>
          </button>

          {/* Info Button (ⓘ) */}
          <button
            type="button"
            onClick={() => setAboutModalOpen(true)}
            aria-label="Tentang MATH:TRACE"
            className="w-8 h-8 rounded-full flex items-center justify-center border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer shadow-xs active:scale-95"
            title="Tentang MATH:TRACE"
          >
            <Info className="w-4 h-4 text-[var(--accent-lime)]" />
          </button>

          {/* Theme Toggle Button */}
          <button
            onClick={toggleTheme}
            aria-label="Ganti tema Gelap atau Terang"
            className="flex items-center gap-1.5 px-2.5 py-1.5 border border-[var(--border-subtle)] hover:border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)] text-xs font-mono-code transition-colors"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-yellow-400" />
                <span className="hidden md:inline">TERANG</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-slate-700" />
                <span className="hidden md:inline">GELAP</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Identification Container */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 my-6">
        <div className="w-full max-w-lg bg-[var(--bg-panel)] border border-[var(--border-strong)] shadow-sm p-6 sm:p-10 space-y-7 animate-fadeIn">
          {/* Eyebrow and Tagline */}
          <div className="space-y-2 border-b border-[var(--border-subtle)] pb-5">
            <div className="flex items-center gap-2.5 text-[10px] font-mono-code text-[var(--accent-lime)] tracking-widest uppercase">
              <span className="w-5 h-px bg-[var(--accent-lime)]"></span>
              <span>IDENTIFIKASI SESI ASESMEN SISWA</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              Kenali Sesi Belajarmu
            </h1>

            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Masukkan nama dan kode kelas yang telah diberikan oleh guru untuk mulai mengakses asesmen matematika.
            </p>


          </div>

          {/* Error Message Box */}
          {errorMessage && (
            <div className="p-4 bg-[var(--accent-red-bg)] border border-[var(--accent-red)] text-xs text-[var(--accent-red)] flex items-start gap-3 font-mono-code animate-fadeIn">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5 leading-relaxed">
                <strong className="block font-bold uppercase text-[10px]">Gagal Masuk:</strong>
                <p>{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-5 text-xs font-mono-code">
            {/* Student Full Name Input */}
            <div>
              <label className="block text-[11px] text-[var(--text-primary)] uppercase tracking-wider mb-2 font-bold flex items-center justify-between">
                <span>Nama Lengkap</span>
                <span className="text-[10px] text-[var(--text-muted)] font-normal">Wajib diisi</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={studentName}
                  onChange={(e) => {
                    setStudentName(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Masukkan nama lengkap"
                  className="w-full p-3 sm:p-3.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--accent-lime)] text-[var(--text-primary)] font-sans text-sm outline-none transition-colors"
                />
              </div>
            </div>

            {/* Class Code Input */}
            <div>
              <label className="block text-[11px] text-[var(--text-primary)] uppercase tracking-wider mb-2 font-bold flex items-center justify-between">
                <span>Kode Kelas</span>
                <span className="text-[10px] text-[var(--text-muted)] font-normal">Diberikan oleh guru</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={classCode}
                  onChange={(e) => {
                    setClassCode(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Contoh: MTH-XA-2026"
                  className="w-full p-3 sm:p-3.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--accent-lime)] text-[var(--text-primary)] font-mono-code text-sm uppercase tracking-wider outline-none transition-colors"
                />
              </div>
            </div>

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3.5 sm:py-4 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] font-mono-code text-xs sm:text-sm font-extrabold tracking-wider uppercase flex items-center justify-center gap-2 hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                <span>{isLoading ? 'Memvalidasi Kode...' : 'Masuk ke Kelas'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>

          {/* Footer Assistance */}
          <div className="pt-4 border-t border-[var(--border-subtle)]">
            <p className="text-[11px] font-mono-code text-[var(--text-muted)] text-center leading-relaxed">
              Belum memiliki kode kelas? Silakan hubungi guru Anda.
            </p>
          </div>
        </div>
      </main>

      {/* Editorial Footer */}
      <footer className="p-4 sm:p-6 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] flex items-center justify-center text-center text-xs text-[var(--text-muted)]">
        <div>© 2026 MATH:TRACE • Telusuri Prosesnya, Ukur Hasilnya</div>
      </footer>
    </div>
  );
};
