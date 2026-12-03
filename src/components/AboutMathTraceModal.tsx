import React from 'react';
import { X, Info, UserCheck, GraduationCap, ShieldCheck } from 'lucide-react';

interface AboutMathTraceModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AboutMathTraceModal: React.FC<AboutMathTraceModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto font-poppins">
      <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] w-full max-w-xl my-8 p-6 sm:p-8 space-y-6 animate-fadeIn shadow-2xl rounded-2xl text-xs">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-9 shrink-0">
              <img src="/assets/mathtrace-logo.jpeg" alt="Logo MATH:TRACE" className="w-full h-full object-contain" />
            </div>
            <div>
              <span className="text-[10px] font-mono-code text-[var(--accent-lime)] tracking-wider uppercase block font-bold">
                INFORMASI SISTEM
              </span>
              <h3 className="text-xl font-extrabold text-[var(--text-primary)] tracking-tight">
                Tentang MATH:TRACE
              </h3>
            </div>
          </div>
          <button 
            onClick={onClose} 
            className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel-muted)] rounded-lg transition-colors cursor-pointer"
            aria-label="Tutup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="space-y-6 text-sm text-[var(--text-secondary)] leading-relaxed font-sans max-h-[70vh] overflow-y-auto pr-1">
          {/* System Description */}
          <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl space-y-3">
            <div className="flex items-center gap-2 font-mono-code font-bold text-[var(--accent-lime)] uppercase text-xs">
              <ShieldCheck className="w-4 h-4" />
              <span>Deskripsi Platform</span>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed font-sans">
              MATH:TRACE adalah sistem evaluasi pembelajaran matematika berbasis web yang terintegrasi untuk tiga peran pengguna, yaitu Admin, Guru, dan Siswa. Sistem ini dilengkapi dengan fitur deteksi kecurangan (anti-cheat) untuk menjaga integritas ujian, serta memudahkan guru dalam mengelola bank soal, memantau pengerjaan dan jawaban siswa, hingga mengoreksi nilai secara sistematis.
            </p>
          </div>

          {/* Cara Mengakses */}
          <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl space-y-3">
            <div className="flex items-center gap-2 font-mono-code font-bold text-[var(--accent-lime)] uppercase text-xs">
              <Info className="w-4 h-4" />
              <span>Cara Mengakses</span>
            </div>
            <ul className="list-disc space-y-2 pl-5 text-xs sm:text-sm text-[var(--text-primary)] leading-relaxed">
              <li>Guru yang belum memiliki akun dapat mendaftar mandiri terlebih dahulu, lalu menunggu proses verifikasi.</li>
              <li>
                Setelah diverifikasi, akun baru dapat digunakan untuk login. Untuk mengecek status pendaftaran (sudah disetujui/di-ACC atau ditolak), cukup masukkan nama pengguna dan kata sandi pada halaman login: jika berhasil masuk berarti akun sudah disetujui, sedangkan jika ditolak akan muncul pesan pemberitahuan penolakan.
              </li>
              <li>Siswa dapat mengakses sistem dengan memasukkan nama pengguna dan kata sandi yang telah dibuatkan oleh Guru.</li>
            </ul>
          </div>

          {/* Tim Pengembang */}
          <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl space-y-3">
            <div className="flex items-center gap-2 font-mono-code font-bold text-[var(--accent-lime)] uppercase text-xs">
              <UserCheck className="w-4 h-4" />
              <span>Tim Pengembang</span>
            </div>
            <ul className="space-y-2 text-xs sm:text-sm font-medium text-[var(--text-primary)]">
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-lime)]"></span>
                <span>Aulia Septyana Muchika</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-lime)]"></span>
                <span>Cima Qurniva Arum Kusuma</span>
              </li>
            </ul>
          </div>

          {/* Dosen Pengampu */}
          <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl space-y-3">
            <div className="flex items-center gap-2 font-mono-code font-bold text-[var(--accent-lime)] uppercase text-xs">
              <GraduationCap className="w-4 h-4" />
              <span>Dosen Pengampu</span>
            </div>
            <p className="text-xs sm:text-sm font-normal text-[var(--text-primary)]">
              Prof. Dr. Abd. Qohar, M.T.
            </p>
          </div>
        </div>

        {/* Footer / Close Button */}
        <div className="flex justify-end pt-3 border-t border-[var(--border-subtle)]">
          <button
            onClick={onClose}
            className="px-5 py-2.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer shadow-md hover:opacity-90 transition-opacity"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
