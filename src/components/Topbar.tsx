import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { 
  Sun, 
  Moon, 
  LogOut, 
  AlertTriangle,
  X,
  Info
} from 'lucide-react';
import { AboutMathTraceModal } from './AboutMathTraceModal';

interface TopbarProps {
  onOpenProfile: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({ onOpenProfile }) => {
  const { 
    theme, 
    toggleTheme, 
    logout,
    accessDeniedMessage,
    clearAccessDeniedMessage,
    toast
  } = useApp();

  const [aboutModalOpen, setAboutModalOpen] = useState(false);

  return (
    <>
      <AboutMathTraceModal isOpen={aboutModalOpen} onClose={() => setAboutModalOpen(false)} />
      {/* Global Toast Notification Popup */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 animate-fadeIn flex items-center gap-3 px-4 py-3 bg-[var(--bg-panel)] border border-[var(--border-strong)] shadow-xl text-xs font-poppins rounded-xl">
          <div className={`w-2.5 h-2.5 rounded-full ${toast.type === 'error' ? 'bg-red-500' : toast.type === 'info' ? 'bg-sky-500' : 'bg-[var(--accent-lime)]'}`} />
          <span className="text-[var(--text-primary)] font-semibold">{toast.message}</span>
        </div>
      )}

      {/* Access Denied Warning Toast / Banner */}
      {accessDeniedMessage && (
        <div className="bg-red-950/90 text-red-100 border-b border-red-500/50 px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-poppins animate-fadeIn z-40 sticky top-0 shadow-lg">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span className="font-semibold">{accessDeniedMessage}</span>
          </div>
          <button
            onClick={clearAccessDeniedMessage}
            className="p-1 hover:bg-red-900/50 text-red-300 hover:text-white transition-colors cursor-pointer"
            title="Tutup peringatan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header — Clean, spacious, perfectly matching MATH:TRACE brand without purple boxes */}
      <header className="w-full bg-[var(--bg-panel)] border-b border-[var(--border-subtle)] sticky top-0 z-30 transition-colors shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4">
          {/* Left: MATH:TRACE Clean Brand Identity (No random boxes or UM tags) */}
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-9 shrink-0">
              <img src="/assets/mathtrace-logo.jpeg" alt="Logo MATH:TRACE" className="w-full h-full object-contain" />
            </div>
            <div>
              <h1 className="font-display font-extrabold text-lg sm:text-xl text-[var(--text-primary)] tracking-tight whitespace-nowrap">
                MATH<span className="text-[var(--accent-lime)]">:TRACE</span>
              </h1>
            </div>
          </div>

          {/* Right: Action Icons */}
          <div className="flex items-center gap-3 sm:gap-4">
            {/* Quick Action Icons: Info, Theme, Logout */}
            <div className="flex items-center gap-1 sm:gap-1.5 text-[var(--text-secondary)] font-poppins">
              {/* Info Button (ⓘ) */}
              <button
                type="button"
                onClick={() => setAboutModalOpen(true)}
                aria-label="Tentang MATH:TRACE"
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-panel-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                title="Tentang MATH:TRACE"
              >
                <Info className="w-4 h-4 text-[var(--text-secondary)]" />
              </button>

              {/* Theme Toggle Button */}
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Ganti tema Gelap atau Terang"
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-panel-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                title={`Ganti tema (${theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'})`}
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-300" />
                ) : (
                  <Moon className="w-4 h-4 text-slate-600" />
                )}
              </button>

              {/* Logout / Exit Button */}
              <button
                type="button"
                onClick={() => {
                  logout();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 border border-red-500/30 rounded-xl text-xs font-semibold transition-all cursor-pointer shadow-xs active:scale-95"
                title="Keluar dari sesi dan kembali ke Halaman Login"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      </header>
    </>
  );
};
