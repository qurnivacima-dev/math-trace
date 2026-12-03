import React from 'react';
import { jsPDF } from 'jspdf';
import { useApp } from '../context/AppContext';
import { downloadExcelWorkbook } from '../lib/excelExport';
import { 
  PieChart, 
  AlertTriangle, 
  CheckCircle2, 
  TrendingUp, 
  Compass, 
  Lightbulb, 
  BookOpen,
  ArrowRight,
  FileSpreadsheet,
  FileText
} from 'lucide-react';

export const ClassAnalytics: React.FC = () => {
  const { cases, submissions, classes } = useApp();

  const totalSubmissions = submissions.length;
  const allResponses = submissions.flatMap(s => s.responses);
  const totalResponses = allResponses.length;

  const scores = submissions.map(s => s.score);
  const highestScore = scores.length > 0 ? Math.max(...scores) : 0;
  const lowestScore = scores.length > 0 ? Math.min(...scores) : 0;
  const avgOverallScore = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;

  const handleExportExcel = () => {
    const rows = submissions.map((s, idx) => ({
      No: idx + 1,
      Siswa: s.studentName,
      Kelas: s.studentClass,
      Materi: s.caseTitle,
      Nilai: s.score,
      Tanggal: new Date(s.submittedAt).toLocaleDateString('id-ID'),
    }));
    void downloadExcelWorkbook([
      { name: 'Analitik Nilai', rows: rows.length > 0 ? rows : [{ Info: 'Belum ada data nilai' }] },
    ], `analitik_nilai_mathtrace_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFontSize(14);
    doc.text('LAPORAN ANALITIK & REKAP NILAI KELAS', 14, 18);
    doc.setFontSize(10);
    doc.text(`Tertinggi: ${highestScore}%  |  Terendah: ${lowestScore}%  |  Rata-rata: ${avgOverallScore}%  |  Submisi: ${totalSubmissions}`, 14, 26);
    let y = 36;
    submissions.forEach((s, i) => {
      if (y > 275) {
        doc.addPage();
        y = 20;
      }
      doc.text(`${i + 1}. ${s.studentName} (${s.studentClass}) - ${s.caseTitle}: ${s.score}%`, 14, y);
      y += 6.5;
    });
    doc.save(`analitik_nilai_mathtrace_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  // Breakdown across all submissions by Topic
  const topicStats = cases.map(c => {
    const subsForCase = submissions.filter(s => s.caseId === c.id);
    const count = subsForCase.length;
    const avgScore = count > 0 
      ? Math.round(subsForCase.reduce((a, b) => a + b.score, 0) / count)
      : null;

    const respsForCase = subsForCase.flatMap(s => s.responses);
    const mcCount = respsForCase.filter(r => r.traceQuadrant === 'IC').length;
    const errCount = respsForCase.filter(r => !r.correct).length;
    const errRate = respsForCase.length > 0 ? Math.round((errCount / respsForCase.length) * 100) : 0;

    return {
      caseId: c.id,
      title: c.title,
      topic: c.topic,
      symbol: c.symbol,
      submissionCount: count,
      avgScore,
      misconceptionCount: mcCount,
      errorRate: errRate
    };
  });

  // Sort topics by error rate descending (hardest first)
  const hardestTopics = [...topicStats]
    .filter(t => t.submissionCount > 0)
    .sort((a, b) => b.errorRate - a.errorRate);

  // Topics with highest misconception
  const highestMisconceptionTopics = [...topicStats]
    .filter(t => t.submissionCount > 0)
    .sort((a, b) => b.misconceptionCount - a.misconceptionCount);

  // Overall class quadrant distribution
  const totalCC = allResponses.filter(r => r.traceQuadrant === 'CC').length;
  const totalCU = allResponses.filter(r => r.traceQuadrant === 'CU').length;
  const totalIC = allResponses.filter(r => r.traceQuadrant === 'IC').length;
  const totalIU = allResponses.filter(r => r.traceQuadrant === 'IU').length;

  const pct = (n: number) => totalResponses > 0 ? Math.round((n / totalResponses) * 100) : 0;

  return (
    <div className="space-y-10 animate-fadeIn pb-12">
      {/* Header */}
      <div>
        <div className="flex items-center gap-3 text-xs font-mono-code text-[var(--accent-lime)] tracking-widest uppercase">
          <span className="w-6 h-px bg-[var(--accent-lime)]"></span>
          <span>PEMANTAUAN DIAGNOSTIK / ANALITIK KELAS</span>
        </div>

        <div className="mt-3 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-[var(--text-primary)]">
              Analitik <em className="italic font-serif text-[var(--accent-lime)]">kelas.</em>
            </h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)] max-w-xl">
              Peta diagnostik kelas X: identifikasi materi dengan kesalahan dan miskonsepsi tertinggi untuk menentukan prioritas intervensi remedial tatap muka.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
            <button
              type="button"
              onClick={handleExportExcel}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono-code font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Ekspor Excel</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="px-3.5 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs font-mono-code font-bold rounded-xl flex items-center gap-1.5 cursor-pointer hover:opacity-90"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Ekspor PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* Ringkasan Capaian Nilai Kelas */}
      <div className="grid grid-cols-3 gap-4">
        <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
          <span className="text-[10px] font-mono-code text-[var(--text-muted)] uppercase block">NILAI TERTINGGI</span>
          <strong className="text-2xl font-bold font-mono-code text-emerald-400">{highestScore}%</strong>
        </div>
        <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
          <span className="text-[10px] font-mono-code text-[var(--text-muted)] uppercase block">NILAI TERENDAH</span>
          <strong className="text-2xl font-bold font-mono-code text-red-400">{lowestScore}%</strong>
        </div>
        <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
          <span className="text-[10px] font-mono-code text-[var(--text-muted)] uppercase block">RATA-RATA KELAS</span>
          <strong className="text-2xl font-bold font-mono-code text-[var(--accent-lime)]">{avgOverallScore}%</strong>
        </div>
      </div>

      {/* Class Quadrant Breakdown (TRACE Aggregate) */}
      <div className="p-6 bg-[var(--bg-panel)] border border-[var(--border-subtle)] space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <div>
            <span className="text-[10px] font-mono-code text-[var(--accent-lime)] tracking-wider uppercase block">
              01 / DISTRIBUSI KEYAKINAN KELAS
            </span>
            <h2 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
              Rasio Penelusuran Seluruh Siswa ({totalResponses} Respon Tercatat)
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-[var(--accent-lime-bg)] border border-[var(--accent-lime)] text-xs font-mono-code">
            <span className="text-[var(--accent-lime)] font-bold block text-[11px] uppercase">
              BENAR + YAKIN (CC)
            </span>
            <strong className="text-3xl font-bold font-mono-code text-[var(--accent-lime)] block my-1">
              {pct(totalCC)}%
            </strong>
            <p className="text-[10px] text-[var(--text-secondary)] font-sans">
              {totalCC} respon · Pemahaman kuat terbukti
            </p>
          </div>

          <div className="p-4 bg-[var(--accent-amber-bg)] border border-[var(--accent-amber)] text-xs font-mono-code">
            <span className="text-[var(--accent-amber)] font-bold block text-[11px] uppercase">
              BENAR + RAGU (CU)
            </span>
            <strong className="text-3xl font-bold font-mono-code text-[var(--accent-amber)] block my-1">
              {pct(totalCU)}%
            </strong>
            <p className="text-[10px] text-[var(--text-secondary)] font-sans">
              {totalCU} respon · Perlu pembiasaan soal variatif
            </p>
          </div>

          <div className="p-4 bg-[var(--accent-red-bg)] border border-[var(--accent-red)] text-xs font-mono-code">
            <span className="text-[var(--accent-red)] font-bold block text-[11px] uppercase">
              SALAH + YAKIN (IC)
            </span>
            <strong className="text-3xl font-bold font-mono-code text-[var(--accent-red)] block my-1">
              {pct(totalIC)}%
            </strong>
            <p className="text-[10px] text-[var(--text-secondary)] font-sans">
              {totalIC} respon · Miskonsepsi sistemik
            </p>
          </div>

          <div className="p-4 bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs font-mono-code">
            <span className="text-[var(--text-secondary)] font-bold block text-[11px] uppercase">
              SALAH + RAGU (IU)
            </span>
            <strong className="text-3xl font-bold font-mono-code text-[var(--text-primary)] block my-1">
              {pct(totalIU)}%
            </strong>
            <p className="text-[10px] text-[var(--text-secondary)] font-sans">
              {totalIU} respon · Butuh bimbingan tutor/remedial
            </p>
          </div>
        </div>
      </div>

      {/* Critical Misconception Spotlight */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Topic with Highest Misconception */}
        <div className="p-6 bg-[var(--bg-panel)] border border-[var(--border-subtle)] space-y-4">
          <div className="flex items-center gap-2 text-xs font-mono-code text-[var(--accent-red)] uppercase font-bold">
            <AlertTriangle className="w-4 h-4" />
            <span>MATERI INDIKASI MISKONSEPSI TERTINGGI</span>
          </div>

          {highestMisconceptionTopics.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-xl font-bold text-[var(--text-primary)]">
                {highestMisconceptionTopics[0].title}
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Pada materi <strong>{highestMisconceptionTopics[0].topic}</strong>, tercatat{' '}
                <span className="text-[var(--accent-red)] font-bold">
                  {highestMisconceptionTopics[0].misconceptionCount} kasus
                </span>{' '}
                di mana siswa memilih jawaban salah dengan tingkat keyakinan <em>Yakin</em>. Ini merupakan alarm kuat bahwa siswa memiliki pemahaman konsep awal yang keliru (bukan sekadar salah hitung).
              </p>
              <div className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono-code space-y-1">
                <span className="text-[var(--text-muted)] text-[10px] uppercase font-bold block">
                  Rekomendasi Tindak Lanjut:
                </span>
                <p className="text-[var(--text-primary)] font-sans">
                  Gunakan visualisasi grafik atau peraga konkret pada sesi kelas berikutnya untuk mengklarifikasi asumsi dasar materi ini.
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs font-mono-code text-[var(--text-muted)]">
              Belum ada data miskonsepsi terkumpul.
            </p>
          )}
        </div>

        {/* Topic with Highest Error Rate */}
        <div className="p-6 bg-[var(--bg-panel)] border border-[var(--border-subtle)] space-y-4">
          <div className="flex items-center gap-2 text-xs font-mono-code text-[var(--accent-amber)] uppercase font-bold">
            <TrendingUp className="w-4 h-4" />
            <span>MATERI DENGAN TINGKAT KESULITAN TERTINGGI</span>
          </div>

          {hardestTopics.length > 0 ? (
            <div className="space-y-3">
              <h3 className="text-xl font-bold text-[var(--text-primary)]">
                {hardestTopics[0].title}
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Tingkat kesalahan siswa mencapai{' '}
                <span className="text-[var(--accent-amber)] font-bold">
                  {hardestTopics[0].errorRate}%
                </span>{' '}
                dengan rata-rata nilai {hardestTopics[0].avgScore}%. Materi ini membutuhkan alokasi waktu pengayaan atau pendampingan latihan terstruktur.
              </p>
              <div className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono-code space-y-1">
                <span className="text-[var(--text-muted)] text-[10px] uppercase font-bold block">
                  Rekomendasi Tindak Lanjut:
                </span>
                <p className="text-[var(--text-primary)] font-sans">
                  Sediakan soal latihan bertingkat mulai dari tingkat Dasar sebelum beralih ke soal aplikasi kontekstual.
                </p>
              </div>
            </div>
          ) : (
            <p className="text-xs font-mono-code text-[var(--text-muted)]">
              Belum ada data kesulitan terkumpul.
            </p>
          )}
        </div>
      </div>

      {/* Full 7 Topics Class Matrix Table */}
      <div className="space-y-3">
        <div className="border-b border-[var(--border-subtle)] pb-2">
          <span className="text-[10px] font-mono-code text-[var(--accent-lime)] tracking-wider uppercase block">
            02 / MATRIKS LENGKAP 7 MATERI
          </span>
          <h3 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
            Analisis Komparatif Materi Kelas X
          </h3>
        </div>

        <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] overflow-x-auto">
          <table className="w-full text-left text-xs font-mono-code">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] uppercase tracking-wider bg-[var(--bg-canvas)]">
                <th className="p-3.5">Kode / Kasus</th>
                <th className="p-3.5">Submisi</th>
                <th className="p-3.5 text-center">Rata-rata Nilai</th>
                <th className="p-3.5 text-center">Tingkat Kesalahan</th>
                <th className="p-3.5 text-center">Indikasi Miskonsepsi</th>
                <th className="p-3.5">Rekomendasi Pembelajaran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {topicStats.map(stat => (
                <tr key={stat.caseId} className="hover:bg-[var(--bg-canvas)] transition-colors">
                  <td className="p-3.5">
                    <span className="block font-sans font-bold text-[var(--text-primary)]">
                      {stat.title}
                    </span>
                    <span className="text-[10px] text-[var(--text-muted)]">{stat.topic}</span>
                  </td>
                  <td className="p-3.5">
                    {stat.submissionCount} siswa
                  </td>
                  <td className="p-3.5 text-center font-bold">
                    {stat.avgScore !== null ? `${stat.avgScore}%` : '—'}
                  </td>
                  <td className="p-3.5 text-center">
                    <span className={stat.errorRate > 30 ? 'text-[var(--accent-red)] font-bold' : 'text-[var(--text-primary)]'}>
                      {stat.errorRate}%
                    </span>
                  </td>
                  <td className="p-3.5 text-center">
                    {stat.misconceptionCount > 0 ? (
                      <span className="px-2 py-0.5 bg-[var(--accent-red-bg)] text-[var(--accent-red)] border border-[var(--accent-red)] text-[10px] font-bold">
                        {stat.misconceptionCount} Kasus
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)]">Nihil</span>
                    )}
                  </td>
                  <td className="p-3.5 font-sans text-xs text-[var(--text-secondary)]">
                    {stat.misconceptionCount > 0 
                      ? 'Klarifikasi konsep dasar & diskusikan soal salah-yakin.' 
                      : stat.errorRate > 30 
                      ? 'Berikan latihan langkah bertingkat (pendampingan).'
                      : 'Kompetensi tercapai secara memuaskan.'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
