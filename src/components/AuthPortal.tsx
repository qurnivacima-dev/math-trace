import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { 
  Sun, 
  Moon, 
  ArrowRight, 
  AlertCircle, 
  School, 
  ShieldCheck, 
  GraduationCap,
  Eye, 
  EyeOff,
  CheckCircle2,
  Clock,
  UserPlus,
  LogIn,
  Info
} from 'lucide-react';
import { registerGuru } from '../lib/api';
import { AboutMathTraceModal } from './AboutMathTraceModal';

interface AuthPortalProps {
  onOpenHelp?: () => void;
}

export const AuthPortal: React.FC<AuthPortalProps> = () => {
  const { theme, toggleTheme, loginWithCredentials } = useApp();

  // Selected role tab: 'siswa' | 'guru' | 'admin'
  const [activeRoleTab, setActiveRoleTab] = useState<'siswa' | 'guru' | 'admin'>('siswa');

  // Teacher mode: 'login' | 'register' | 'waiting'
  const [teacherMode, setTeacherMode] = useState<'login' | 'register' | 'waiting'>('login');

  // Standard Siswa / Guru / Admin Login inputs
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Guru Registration Form inputs
  const [regNama, setRegNama] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regSekolah, setRegSekolah] = useState('');
  const [regNip, setRegNip] = useState('');
  const [regBuktiFile, setRegBuktiFile] = useState<File | null>(null);

  // Status feedback
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Handle standard Siswa, Guru & Admin Login
  const handleCredentialsLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsLoading(true);

    const result = await loginWithCredentials(username, password, activeRoleTab);
    setIsLoading(false);

    if (!result.success && result.message) {
      setErrorMessage(result.message);
    }
  };

  // Handle Guru Registration
  const handleTeacherRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setIsLoading(true);

    const res = await registerGuru({
      nama: regNama,
      email: regEmail,
      username: regUsername,
      password: regPassword,
      sekolah: regSekolah,
      nipNuptk: regNip,
      buktiFile: regBuktiFile,
    });

    setIsLoading(false);

    if (res.success) {
      setTeacherMode('waiting');
      setSuccessMessage(res.message);
    } else {
      setErrorMessage(res.message);
    }
  };

  return (
    <div className="auth-portal-page min-h-screen text-[var(--text-primary)] flex flex-col justify-between transition-colors font-poppins">
      <AboutMathTraceModal isOpen={aboutModalOpen} onClose={() => setAboutModalOpen(false)} />
      <div aria-hidden="true" className="auth-portal-grid" />
      {/* Top Utility Header */}
      <header className="auth-portal-header p-4 sm:p-6 flex items-center justify-between border-b">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="auth-portal-brandmark w-12 h-9 shrink-0">
            <img src="/assets/mathtrace-logo.jpeg" alt="Logo MATH:TRACE" className="w-full h-full object-contain" />
          </div>
          <div>
            <div className="font-display font-extrabold text-xs sm:text-sm tracking-widest text-[var(--text-primary)] whitespace-nowrap">
              MATH<span className="text-[var(--accent-lime)]">:TRACE</span>
            </div>
          </div>
        </div>

        {/* Top Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Info Button (ⓘ) */}
          <button
            type="button"
            onClick={() => setAboutModalOpen(true)}
            aria-label="Tentang MATH:TRACE"
            className="w-8 h-8 rounded-full flex items-center justify-center border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] bg-[var(--bg-panel-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-all cursor-pointer shadow-xs active:scale-95"
            title="Tentang MATH:TRACE"
          >
            <Info className="w-4 h-4 text-[var(--accent-lime)]" />
          </button>

          <button
            onClick={toggleTheme}
            aria-label="Ganti tema Gelap atau Terang"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] bg-[var(--bg-panel-muted)] text-[var(--text-primary)] text-xs font-mono-code transition-all cursor-pointer shadow-xs active:scale-95"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-300" />
                <span className="hidden md:inline font-semibold">TERANG</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-slate-700" />
                <span className="hidden md:inline font-semibold">GELAP</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center p-4 sm:p-6 my-6">
        <div className="auth-portal-card w-full max-w-xl p-6 sm:p-10 space-y-7 animate-fadeIn">
          {/* Header */}
          <div className="space-y-2 border-b border-[var(--border-subtle)] pb-5">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {teacherMode === 'register' 
                ? 'Pendaftaran Akun Guru Baru' 
                : teacherMode === 'waiting'
                ? 'Status Pendaftaran Akun'
                : 'Masuk ke Sistem Pembelajaran'}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed font-sans">
              {teacherMode === 'register'
                ? 'Lengkapi data verifikasi pendidik untuk mengajukan akses mengajar di MATH:TRACE'
                : teacherMode === 'waiting'
                ? 'Pendaftaran Anda telah kami terima dan dalam antrean verifikasi'
                : 'Pilih peran Anda dan akses materi pembelajaran atau kelola kelas'}
            </p>
          </div>

          {/* 3 Role Selection Segmented Bar (only when not in waiting screen) */}
          {teacherMode !== 'waiting' && (
            <div>
              <label className="block text-[10px] font-mono-code text-[var(--text-muted)] uppercase tracking-wider mb-2 font-bold">
                PILIH PERAN AKSES ANDA:
              </label>
              <div className="auth-role-selector grid grid-cols-3 gap-1.5 p-1.5 font-mono-code text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setActiveRoleTab('siswa');
                    setErrorMessage(null);
                    setSuccessMessage(null);
                  }}
                  className={`py-2.5 px-2 text-center transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    activeRoleTab === 'siswa'
                      ? 'bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] font-extrabold shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)]'
                  }`}
                >
                  <GraduationCap className="w-4 h-4 shrink-0" />
                  <span>Siswa</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveRoleTab('guru');
                    setTeacherMode('login');
                    setErrorMessage(null);
                    setSuccessMessage(null);
                  }}
                  className={`py-2.5 px-2 text-center transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    activeRoleTab === 'guru'
                      ? 'bg-sky-500 text-slate-950 font-extrabold shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)]'
                  }`}
                >
                  <School className="w-4 h-4 shrink-0" />
                  <span>Guru</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveRoleTab('admin');
                    setTeacherMode('login');
                    setErrorMessage(null);
                    setSuccessMessage(null);
                  }}
                  className={`py-2.5 px-2 text-center transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    activeRoleTab === 'admin'
                      ? 'bg-purple-600 text-white font-extrabold shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel)]'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Admin</span>
                </button>
              </div>
            </div>
          )}

          {/* Feedback Messages */}
          {errorMessage && (
            <div className="p-4 bg-[var(--accent-red-bg)] border border-[var(--accent-red)] text-xs text-[var(--accent-red)] flex items-start gap-3 font-mono-code animate-fadeIn">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5 leading-relaxed">
                <strong className="block font-bold uppercase text-[10px]">Akses Ditolak:</strong>
                <p>{errorMessage}</p>
              </div>
            </div>
          )}

          {successMessage && (
            <div className="p-4 bg-emerald-500/10 border border-emerald-500 text-xs text-emerald-400 flex items-start gap-3 font-mono-code animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5 leading-relaxed">
                <strong className="block font-bold uppercase text-[10px]">Informasi:</strong>
                <p>{successMessage}</p>
              </div>
            </div>
          )}

          {/* =========================================================================
              VIEW 1: SISWA AUTHENTICATION (Nama Pengguna & Kata Sandi)
          ========================================================================= */}
          {activeRoleTab === 'siswa' && (
            <form onSubmit={handleCredentialsLogin} className="space-y-5 text-xs font-poppins animate-fadeIn">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-2 font-mono-code">
                  Nama Pengguna
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="..."
                  className="w-full p-3.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] focus:border-[var(--accent-lime)] text-[var(--text-primary)] text-sm outline-none transition-all font-mono-code"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-2 font-mono-code">
                  Kata Sandi
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="..."
                    className="w-full p-3.5 pr-12 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] focus:border-[var(--accent-lime)] text-[var(--text-primary)] text-sm outline-none transition-all font-mono-code"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-4 text-sm font-extrabold tracking-wider uppercase flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer shadow-sm active:scale-[0.99] bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] hover:opacity-95"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{isLoading ? 'Mengautentikasi...' : 'Masuk sebagai SISWA'}</span>
                </button>
              </div>
            </form>
          )}

          {/* =========================================================================
              VIEW 2: GURU AUTHENTICATION (Login / Pendaftaran Guru Baru)
          ========================================================================= */}
          {activeRoleTab === 'guru' && teacherMode === 'login' && (
            <div className="space-y-5 animate-fadeIn">
              <form onSubmit={handleCredentialsLogin} className="space-y-5 text-xs font-poppins">
                <div>
                  <label className="block text-xs font-semibold text-[var(--text-primary)] mb-2 font-mono-code">
                    Nama Pengguna
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="..."
                    className="w-full p-3.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] focus:border-sky-500 text-[var(--text-primary)] text-sm outline-none transition-all font-mono-code"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-primary)] mb-2 font-mono-code">
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errorMessage) setErrorMessage(null);
                      }}
                      placeholder="..."
                      className="w-full p-3.5 pr-12 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] focus:border-sky-500 text-[var(--text-primary)] text-sm outline-none transition-all font-mono-code"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full py-4 text-sm font-extrabold tracking-wider uppercase flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer shadow-sm bg-sky-500 text-slate-950 hover:bg-sky-400"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{isLoading ? 'Mengautentikasi...' : 'Masuk sebagai GURU'}</span>
                  </button>
                </div>
              </form>

              <div className="pt-4 border-t border-[var(--border-subtle)] text-center">
                <button
                  type="button"
                  onClick={() => {
                    setTeacherMode('register');
                    setErrorMessage(null);
                    setSuccessMessage(null);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-mono-code text-sky-400 hover:text-sky-300 underline cursor-pointer font-bold"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Belum memiliki akun guru? Daftar sekarang</span>
                </button>
              </div>
            </div>
          )}

          {activeRoleTab === 'guru' && teacherMode === 'register' && (
            <form onSubmit={handleTeacherRegister} className="space-y-4 text-xs font-poppins animate-fadeIn">
              <div className="p-3 bg-sky-950/20 dark:bg-sky-200/90 border border-sky-500/40 text-[11px] font-mono-code text-black">
                Setelah pendaftaran, akun Anda akan diverifikasi oleh Administrator sebelum dapat digunakan untuk login.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-primary)] mb-1 font-mono-code">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    value={regNama}
                    onChange={(e) => setRegNama(e.target.value)}
                    placeholder="..."
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] focus:border-sky-500 text-xs text-[var(--text-primary)] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-primary)] mb-1 font-mono-code">
                    Email Resmi / Aktif *
                  </label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="..."
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] focus:border-sky-500 text-xs text-[var(--text-primary)] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-primary)] mb-1 font-mono-code">
                    Nama Pengguna (Username) *
                  </label>
                  <input
                    type="text"
                    required
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="..."
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] focus:border-sky-500 text-xs text-[var(--text-primary)] outline-none font-mono-code"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-primary)] mb-1 font-mono-code">
                    Kata Sandi *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] focus:border-sky-500 text-xs text-[var(--text-primary)] outline-none font-mono-code"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-primary)] mb-1 font-mono-code">
                    Asal Sekolah / Instansi *
                  </label>
                  <input
                    type="text"
                    required
                    value={regSekolah}
                    onChange={(e) => setRegSekolah(e.target.value)}
                    placeholder="..."
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] focus:border-sky-500 text-xs text-[var(--text-primary)] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[var(--text-primary)] mb-1 font-mono-code">
                    NIP / NUPTK (Opsional)
                  </label>
                  <input
                    type="text"
                    value={regNip}
                    onChange={(e) => setRegNip(e.target.value)}
                    placeholder="..."
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] focus:border-sky-500 text-xs text-[var(--text-primary)] outline-none font-mono-code"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[var(--text-primary)] mb-1 font-mono-code">
                  Unggah Bukti Guru / SK Mengajar (Opsional)
                </label>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setRegBuktiFile(e.target.files?.[0] || null)}
                  className="w-full p-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] font-mono-code file:mr-3 file:py-1 file:px-2 file:border-0 file:bg-sky-500 file:text-slate-950 file:font-bold file:text-xs"
                />
              </div>

              <div className="pt-2 flex gap-3">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="flex-1 py-3 bg-sky-500 text-slate-950 font-bold uppercase tracking-wider text-xs hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
                >
                  {isLoading ? 'Mengirim Pendaftaran...' : 'Daftar Akun Guru'}
                </button>
                <button
                  type="button"
                  onClick={() => setTeacherMode('login')}
                  className="px-4 py-3 border border-[var(--border-subtle)] text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </form>
          )}

          {/* Teacher Waiting Verification Screen */}
          {teacherMode === 'waiting' && (
            <div className="space-y-6 text-center animate-fadeIn font-poppins py-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-amber-500/10 border border-amber-500/40 flex items-center justify-center text-amber-400">
                <Clock className="w-8 h-8 animate-pulse" />
              </div>

              <div className="space-y-2">
                <h3 className="text-lg font-bold text-[var(--text-primary)] font-display">
                  Menunggu Verifikasi Administrator
                </h3>
                <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
                  Akun guru Anda telah tersimpan dengan status <strong>Menunggu</strong>. Administrator sekolah akan memeriksa data verifikasi Anda sebelum akses pembelajaran dibuka.
                </p>
              </div>

              <div className="p-4 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] max-w-md mx-auto text-left font-mono-code text-[11px] space-y-1">
                <div className="text-[var(--text-muted)]">Informasi Login Anda:</div>
                <div>Nama: <strong className="text-[var(--text-primary)]">{regNama}</strong></div>
                <div>Username: <strong className="text-[var(--text-primary)]">{regUsername}</strong></div>
                <div>Status: <span className="text-amber-400 font-bold">MENUNGGU VERIFIKASI</span></div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setTeacherMode('login');
                  setSuccessMessage(null);
                  setErrorMessage(null);
                  setRegNama('');
                  setRegEmail('');
                  setRegUsername('');
                  setRegPassword('');
                  setRegSekolah('');
                  setRegNip('');
                  setRegBuktiFile(null);
                }}
                className="px-6 py-2.5 bg-sky-500 text-slate-950 font-bold text-xs uppercase cursor-pointer hover:bg-sky-400"
              >
                Kembali ke Halaman Masuk
              </button>
            </div>
          )}

          {/* =========================================================================
              VIEW 3: ADMIN AUTHENTICATION
          ========================================================================= */}
          {activeRoleTab === 'admin' && (
            <form onSubmit={handleCredentialsLogin} className="space-y-5 text-xs font-poppins animate-fadeIn">
              <div>
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-2 font-mono-code">
                  Nama Pengguna
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="..."
                  className="w-full p-3.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] focus:border-purple-500 text-[var(--text-primary)] text-sm outline-none transition-all font-mono-code"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--text-primary)] mb-2 font-mono-code">
                  Kata Sandi
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="..."
                    className="w-full p-3.5 pr-12 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] focus:border-purple-500 text-[var(--text-primary)] text-sm outline-none transition-all font-mono-code"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-4 text-sm font-extrabold tracking-wider uppercase flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer shadow-sm bg-purple-600 text-white hover:bg-purple-500"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isLoading ? 'Mengautentikasi...' : 'Masuk sebagai ADMIN'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </main>

      {/* Editorial Footer */}
      <footer className="auth-portal-footer p-4 sm:p-6 border-t flex items-center justify-center text-center text-xs text-[var(--text-muted)]">
        <div>© 2026 MATH:TRACE • Telusuri Prosesnya, Ukur Hasilnya</div>
      </footer>
    </div>
  );
};
