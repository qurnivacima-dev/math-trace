import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { X, User, Check, Key, ShieldCheck, School, GraduationCap, LogOut } from 'lucide-react';

interface StudentProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const StudentProfileModal: React.FC<StudentProfileModalProps> = ({ isOpen, onClose }) => {
  const { currentUser, classes, updateStudentProfile, logout } = useApp();

  const [name, setName] = useState(currentUser?.name || '');
  const [className, setClassName] = useState(currentUser?.className || 'X-A');
  const [classCode, setClassCode] = useState(currentUser?.classCode || '12345E');
  const [savedNotice, setSavedNotice] = useState(false);

  if (!isOpen) return null;

  const role = currentUser?.role || 'siswa';

  const handleSaveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    updateStudentProfile({
      name: name.trim(),
      classRoom: className.trim(),
      classCode: classCode.trim().toUpperCase()
    });
    setSavedNotice(true);
    setTimeout(() => {
      setSavedNotice(false);
      onClose();
    }, 1000);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] w-full max-w-md p-6 space-y-5 animate-fadeIn">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div>
            <span className="text-[10px] font-mono-code text-[var(--accent-lime)] tracking-wider uppercase block">
              IDENTITAS & HAK AKSES PENGGUNA
            </span>
            <h3 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
              {role === 'admin' ? 'Akun Administrator' : role === 'guru' ? 'Akun Guru Pengajar' : 'Identitas Sesi Siswa'}
            </h3>
          </div>
          <button 
            onClick={onClose} 
            className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {savedNotice && (
          <div className="p-3 bg-[var(--accent-lime-bg)] border border-[var(--accent-lime)] text-xs font-mono-code text-[var(--accent-lime)] flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>Identitas berhasil diperbarui!</span>
          </div>
        )}

        {/* ROLE: ADMIN DETAILS */}
        {role === 'admin' && (
          <div className="space-y-4 text-xs font-mono-code">
            <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-3">
              <div className="flex items-center gap-2 text-purple-400 font-bold">
                <ShieldCheck className="w-4 h-4" />
                <span>ADMINISTRATOR UTAMA</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-[var(--text-muted)] block text-[9px] uppercase">Nama</span>
                  <span className="text-[var(--text-primary)] font-medium">{currentUser?.name}</span>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block text-[9px] uppercase">Nama Pengguna</span>
                  <span className="text-[var(--text-primary)] font-medium">@{currentUser?.username}</span>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block text-[9px] uppercase">Surel</span>
                  <span className="text-[var(--text-primary)] font-medium">{currentUser?.email}</span>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block text-[9px] uppercase">Tingkat Hak Akses</span>
                  <span className="text-purple-400 font-bold">Tingkat 1 (Akses Penuh)</span>
                </div>
              </div>
            </div>

            <div className="p-3 border border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)]">
              Admin memiliki hak tertinggi mengelola akun guru, pengawasan seluruh kelas, log audit, serta cadangan basis data.
            </div>

            <div className="pt-2 flex justify-between items-center">
              <button
                type="button"
                onClick={() => {
                  logout();
                  onClose();
                }}
                className="flex items-center gap-2 px-3 py-2 border border-red-500/50 text-red-400 hover:bg-red-950/40 text-xs transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar Admin</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] text-xs"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {/* ROLE: GURU DETAILS */}
        {role === 'guru' && (
          <div className="space-y-4 text-xs font-mono-code">
            <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-3">
              <div className="flex items-center gap-2 text-cyan-400 font-bold">
                <School className="w-4 h-4" />
                <span>PENDIDIK MATEMATIKA</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-[var(--text-muted)] block text-[9px] uppercase">Nama Guru</span>
                  <span className="text-[var(--text-primary)] font-medium">{currentUser?.name}</span>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block text-[9px] uppercase">Nama Pengguna</span>
                  <span className="text-[var(--text-primary)] font-medium">@{currentUser?.username}</span>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block text-[9px] uppercase">Surel</span>
                  <span className="text-[var(--text-primary)] font-medium">{currentUser?.email}</span>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block text-[9px] uppercase">Kelas Diampu</span>
                  <span className="text-cyan-400 font-bold">X-A, X-B</span>
                </div>
              </div>
            </div>

            <div className="p-3 border border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)]">
              Guru memiliki hak mengelola bank soal, memeriksa hasil pengerjaan siswa, menganalisis miskonsepsi, dan menerbitkan kode kelas.
            </div>

            <div className="pt-2 flex justify-between items-center">
              <button
                type="button"
                onClick={() => {
                  logout();
                  onClose();
                }}
                className="flex items-center gap-2 px-3 py-2 border border-red-500/50 text-red-400 hover:bg-red-950/40 text-xs transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar Guru</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] text-xs"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {/* ROLE: SISWA FORM */}
        {role === 'siswa' && (
          <form onSubmit={handleSaveStudent} className="space-y-4 text-xs font-mono-code">
            <div>
              <label className="block text-[10px] text-[var(--text-muted)] uppercase tracking-wider mb-1 font-bold">
                NAMA LENGKAP SISWA
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full p-2.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--accent-lime)] text-[var(--text-primary)] font-sans text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] text-[var(--text-muted)] uppercase tracking-wider mb-1 font-bold">
                  KELAS TERDAFTAR
                </label>
                <input
                  type="text"
                  required
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  placeholder="X-A"
                  className="w-full p-2.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--accent-lime)] text-[var(--text-primary)] font-sans"
                />
              </div>

              <div>
                <label className="block text-[10px] text-[var(--text-muted)] uppercase tracking-wider mb-1 font-bold">
                  KODE KELAS
                </label>
                <input
                  type="text"
                  required
                  value={classCode}
                  onChange={(e) => setClassCode(e.target.value.toUpperCase())}
                  placeholder="12345E"
                  className="w-full p-2.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--accent-lime)] text-[var(--text-primary)] uppercase"
                />
              </div>
            </div>

            <div className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] flex items-center justify-between">
              <span>Sesi Siswa Aktif:</span>
              <strong className="text-[var(--accent-lime)]">{currentUser?.id}</strong>
            </div>

            <div className="pt-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (confirm("Keluar dari sesi siswa saat ini dan ganti siswa?")) {
                    logout();
                    onClose();
                  }
                }}
                className="px-3 py-2 border border-[var(--border-subtle)] hover:border-red-500/60 text-[var(--text-muted)] hover:text-red-400 transition-colors text-[11px] flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Ganti Siswa</span>
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] font-bold uppercase tracking-wider hover:opacity-90 transition-opacity"
                >
                  Simpan
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
