import React from 'react';
import { X, BookOpen, CheckCircle, HelpCircle, Layers, Lightbulb, Compass } from 'lucide-react';

interface HelpCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const HelpCenterModal: React.FC<HelpCenterModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] w-full max-w-2xl my-8 p-6 space-y-6 animate-fadeIn text-xs">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div>
            <span className="text-[10px] font-mono-code text-[var(--accent-lime)] tracking-wider uppercase block">
              PUSAT BANTUAN &amp; PEDOMAN SISTEM
            </span>
            <h3 className="text-xl font-bold text-[var(--text-primary)] mt-0.5">
              Panduan Metodologi MATH:TRACE
            </h3>
          </div>
          <button onClick={onClose} className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content sections */}
        <div className="space-y-5 max-h-[500px] overflow-y-auto pr-2">
          {/* Section 1: Concept & Tagline */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 font-mono-code font-bold text-[var(--accent-lime)] uppercase">
              <Compass className="w-4 h-4" />
              <span>1. KONSEP PRODUK &amp; SLOGAN</span>
            </div>
            <p className="text-[var(--text-secondary)] leading-relaxed font-sans">
              <strong>MATH:TRACE</strong> (Platform Asesmen &amp; Analisis Diagnostik Matematika) adalah platform asesmen matematika yang tidak hanya mengukur benar atau salahnya jawaban siswa, tetapi juga menelusuri tingkat keyakinan (<em>pemeriksaan keyakinan</em>) siswa terhadap jawaban yang diberikan.
            </p>
            <div className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] font-mono-code text-[var(--accent-lime)] font-bold">
              SLOGAN: TELUSURI JAWABAN. PAHAMI CARA BERPIKIRNYA.
            </div>
          </div>

          {/* Section 2: TRACE Matrix */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 font-mono-code font-bold text-[var(--accent-lime)] uppercase">
              <Layers className="w-4 h-4" />
              <span>2. KLASIFIKASI RESPON SISTEM PENELUSURAN (4 KUADRAN)</span>
            </div>
            <div className="border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] font-mono-code">
              <div className="p-2.5 flex justify-between bg-[var(--accent-lime-bg)]">
                <span className="font-bold text-[var(--accent-lime)]">Benar + Yakin (CC)</span>
                <span className="text-[var(--text-primary)]">Indikasi pemahaman kuat</span>
              </div>
              <div className="p-2.5 flex justify-between bg-[var(--accent-amber-bg)]">
                <span className="font-bold text-[var(--accent-amber)]">Benar + Tidak Yakin (CU)</span>
                <span className="text-[var(--text-primary)]">Perlu penguatan konsep</span>
              </div>
              <div className="p-2.5 flex justify-between bg-[var(--accent-red-bg)]">
                <span className="font-bold text-[var(--accent-red)]">Salah + Yakin (IC)</span>
                <span className="text-[var(--text-primary)] font-bold">Indikasi kemungkinan miskonsepsi</span>
              </div>
              <div className="p-2.5 flex justify-between bg-[var(--bg-canvas)]">
                <span className="font-bold text-[var(--text-secondary)]">Salah + Tidak Yakin (IU)</span>
                <span className="text-[var(--text-muted)]">Membutuhkan pendampingan belajar</span>
              </div>
            </div>
          </div>

          {/* Section 3: 7 Topics of Grade X */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 font-mono-code font-bold text-[var(--accent-lime)] uppercase">
              <BookOpen className="w-4 h-4" />
              <span>3. CAKUPAN 7 MATERI KELAS X SMA / FASE E</span>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-[var(--text-secondary)] font-sans">
              <li><strong>Eksponen</strong> (KASUS 01: Sifat bilangan berpangkat &amp; pertumbuhan)</li>
              <li><strong>Barisan dan Deret</strong> (KASUS 02: Aritmetika &amp; geometri)</li>
              <li><strong>Perbandingan Trigonometri</strong> (KASUS 03: Sinus, kosinus, tangen &amp; sudut istimewa)</li>
              <li><strong>Sistem Persamaan dan Pertidaksamaan Linear</strong> (KASUS 04: SPLDV &amp; daerah penyelesaian)</li>
              <li><strong>Persamaan dan Fungsi Kuadrat</strong> (KASUS 05: Akar-akar, titik balik parabola)</li>
              <li><strong>Representasi dan Interpretasi Data</strong> (KASUS 06: Rata-rata, median, modus &amp; kuartil)</li>
              <li><strong>Peluang</strong> (KASUS 07: Ruang sampel, dadu/koin, komplemen)</li>
            </ol>
          </div>

          {/* Section 4: Dual Theme System */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 font-mono-code font-bold text-[var(--accent-lime)] uppercase">
              <Lightbulb className="w-4 h-4" />
              <span>4. DUA PILIHAN TEMA (MODE GELAP &amp; TERANG)</span>
            </div>
            <p className="text-[var(--text-secondary)] leading-relaxed font-sans">
              Platform menyediakan tombol ganti tema instan di bilah atas. <strong>Opsi A (Mode Gelap)</strong> bergaya investigasi malam dengan palet gelap dan aksen hijau limau. <strong>Opsi B (Mode Terang)</strong> bergaya editorial terang yang nyaman dan bersih. Pilihan tema otomatis tersimpan di penyimpanan peramban.
            </p>
          </div>

          {/* Section 5: Academic Attribution */}
          <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-1.5 font-mono-code text-[11px]">
            <span className="font-bold text-[var(--accent-lime)] uppercase block">
              DRAF PENGEMBANGAN MEDIA PEMBELAJARAN ICT
            </span>
            <p className="text-[var(--text-primary)]">
              Kelompok 13 — Universitas Negeri Malang
            </p>
            <p className="text-[var(--text-muted)]">
              Penyusun: Aulia Septyana Muchika &amp; Cima Qurniva Arum Kusuma
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-[var(--border-subtle)] flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] font-mono-code text-xs font-bold uppercase tracking-wider"
          >
            Mengerti &amp; Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
