import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import { useApp } from '../context/AppContext';
import { downloadExcelWorkbook } from '../lib/excelExport';
import {
  Search,
  FileSpreadsheet,
  FileText,
  TrendingUp,
  Award,
  AlertTriangle,
  PieChart,
  CheckCircle2,
  X,
  BarChart3,
} from 'lucide-react';

export const TeacherReport: React.FC = () => {
  const { submissions, cases, exercises, classes, studentsList } = useApp();


  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [selectedItemFilter, setSelectedItemFilter] = useState<string>('all');
  const [searchStudent, setSearchStudent] = useState<string>('');
  const [selectedChartStudent, setSelectedChartStudent] = useState<string>('all');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Combine known students from StudentAccount list + ClassRoom rosters + submissions
  const allKnownStudents = useMemo(() => {
    const map = new Map<string, { name: string; classCode: string; className: string }>();
    for (const st of studentsList) {
      map.set(st.name.toLowerCase(), {
        name: st.name,
        classCode: st.classCode || '12345E',
        className: st.className || 'X-A',
      });
    }
    for (const cls of classes) {
      for (const en of cls.students || []) {
        const key = en.name.toLowerCase();
        if (!map.has(key)) {
          map.set(key, {
            name: en.name,
            classCode: cls.code,
            className: cls.name,
          });
        }
      }
    }
    for (const sub of submissions) {
      const key = sub.studentName.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          name: sub.studentName,
          classCode: sub.classCode,
          className: sub.studentClass,
        });
      }
    }
    return Array.from(map.values());
  }, [studentsList, classes, submissions]);

  const filteredSubmissions = useMemo(() => {
    return submissions.filter(s => {
      const matchesItem =
        selectedItemFilter === 'all' ||
        (selectedItemFilter.startsWith('case:') &&
          s.caseId === selectedItemFilter.replace('case:', '') &&
          !s.exerciseId) ||
        (selectedItemFilter.startsWith('ex:') &&
          s.exerciseId === selectedItemFilter.replace('ex:', ''));
      const matchesClass = selectedClassFilter === 'all' || s.classCode === selectedClassFilter;
      const matchesSearch =
        !searchStudent ||
        s.studentName.toLowerCase().includes(searchStudent.toLowerCase()) ||
        s.studentClass.toLowerCase().includes(searchStudent.toLowerCase()) ||
        s.caseTitle.toLowerCase().includes(searchStudent.toLowerCase());
      return matchesItem && matchesClass && matchesSearch;
    });
  }, [submissions, selectedItemFilter, selectedClassFilter, searchStudent]);

  // Overall stats for active filter
  const gradeStats = useMemo(() => {
    if (filteredSubmissions.length === 0) {
      return { highest: 0, lowest: 0, average: 0, total: 0 };
    }
    const scores = filteredSubmissions.map(s => s.score);
    return {
      highest: Math.max(...scores),
      lowest: Math.min(...scores),
      average: Math.round(scores.reduce((a, b) => a + b, 0) / scores.length),
      total: filteredSubmissions.length,
    };
  }, [filteredSubmissions]);

  // Per-class breakdown
  const classSummaryRows = useMemo(() => {
    return classes.map(cls => {
      const subs = filteredSubmissions.filter(s => s.classCode === cls.code);
      const scores = subs.map(s => s.score);
      return {
        code: cls.code,
        name: cls.name,
        grade: cls.grade,
        submissionCount: subs.length,
        avgScore: scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
        maxScore: scores.length > 0 ? Math.max(...scores) : null,
        minScore: scores.length > 0 ? Math.min(...scores) : null,
      };
    });
  }, [classes, filteredSubmissions]);

  // Per-material (7 cases) breakdown + TRACE diagnostics
  const topicStats = useMemo(() => {
    return cases.map(c => {
      const subsForCase = filteredSubmissions.filter(s => s.caseId === c.id);
      const scores = subsForCase.map(s => s.score);
      const respsForCase = subsForCase.flatMap(s => s.responses);
      const mcCount = respsForCase.filter(r => r.traceQuadrant === 'IC').length;
      const errCount = respsForCase.filter(r => !r.correct).length;
      const errRate = respsForCase.length > 0 ? Math.round((errCount / respsForCase.length) * 100) : 0;
      return {
        caseId: c.id,
        title: c.title,
        topic: c.topic,
        submissionCount: subsForCase.length,
        avgScore: scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
        maxScore: scores.length > 0 ? Math.max(...scores) : null,
        minScore: scores.length > 0 ? Math.min(...scores) : null,
        misconceptionCount: mcCount,
        errorRate: errRate,
      };
    });
  }, [cases, filteredSubmissions]);

  // Per-student recap rows
  const studentRecapRows = useMemo(() => {
    return allKnownStudents
      .filter(st => selectedClassFilter === 'all' || st.classCode === selectedClassFilter)
      .filter(
        st =>
          !searchStudent ||
          st.name.toLowerCase().includes(searchStudent.toLowerCase()) ||
          st.className.toLowerCase().includes(searchStudent.toLowerCase())
      )
      .map(st => {
        const subs = filteredSubmissions.filter(
          s => s.studentName.toLowerCase() === st.name.toLowerCase()
        );
        const scores = subs.map(s => s.score);
        return {
          ...st,
          submissionCount: subs.length,
          avgScore: scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
          maxScore: scores.length > 0 ? Math.max(...scores) : null,
          minScore: scores.length > 0 ? Math.min(...scores) : null,
        };
      });
  }, [allKnownStudents, filteredSubmissions, selectedClassFilter, searchStudent]);

  // Learning progression chart data
  const chartData = useMemo(() => {
    const source =
      selectedChartStudent === 'all'
        ? filteredSubmissions
        : filteredSubmissions.filter(
            s => s.studentName.toLowerCase() === selectedChartStudent.toLowerCase()
          );
    return [...source]
      .sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime())
      .slice(-15);
  }, [filteredSubmissions, selectedChartStudent]);

  // TRACE confidence-quadrant analytics
  const allResponses = useMemo(() => filteredSubmissions.flatMap(s => s.responses), [filteredSubmissions]);
  const totalResponses = allResponses.length;
  const totalCC = allResponses.filter(r => r.traceQuadrant === 'CC').length;
  const totalCU = allResponses.filter(r => r.traceQuadrant === 'CU').length;
  const totalIC = allResponses.filter(r => r.traceQuadrant === 'IC').length;
  const totalIU = allResponses.filter(r => r.traceQuadrant === 'IU').length;
  const pct = (n: number) => (totalResponses > 0 ? Math.round((n / totalResponses) * 100) : 0);

  const hardestTopics = useMemo(
    () => [...topicStats].filter(t => t.submissionCount > 0).sort((a, b) => b.errorRate - a.errorRate),
    [topicStats]
  );
  const highestMisconceptionTopics = useMemo(
    () =>
      [...topicStats]
        .filter(t => t.submissionCount > 0)
        .sort((a, b) => b.misconceptionCount - a.misconceptionCount),
    [topicStats]
  );

  // Export Excel (.xlsx)
  const handleExportExcel = () => {
    const recapRows = studentRecapRows.map((r, idx) => ({
      No: idx + 1,
      'Nama Siswa': r.name,
      Kelas: r.className,
      'Jumlah Tugas': r.submissionCount,
      'Rata-rata (%)': r.avgScore ?? '-',
      'Tertinggi (%)': r.maxScore ?? '-',
      'Terendah (%)': r.minScore ?? '-',
    }));

    const classRows = classSummaryRows.map((c, idx) => ({
      No: idx + 1,
      Kelas: c.name,
      Kode: c.code,
      'Jumlah Submisi': c.submissionCount,
      'Rata-rata (%)': c.avgScore ?? '-',
      'Tertinggi (%)': c.maxScore ?? '-',
      'Terendah (%)': c.minScore ?? '-',
    }));

    const topicRows = topicStats.map(t => ({
      Bab: t.caseId,
      Materi: t.title,
      Submisi: t.submissionCount,
      'Rata-rata (%)': t.avgScore ?? '-',
      'Tertinggi (%)': t.maxScore ?? '-',
      'Terendah (%)': t.minScore ?? '-',
      'Tingkat Kesalahan (%)': t.errorRate,
      'Indikasi Miskonsepsi (IC)': t.misconceptionCount,
    }));

    const detailRows = filteredSubmissions.map((s, idx) => ({
      No: idx + 1,
      'Nama Siswa': s.studentName,
      Kelas: s.studentClass,
      'Materi / Latihan': s.caseTitle,
      'Nilai (%)': s.score,
      Status: s.teacherVerified ? 'Terverifikasi' : 'Belum Verifikasi',
      'Umpan Balik': s.teacherFeedback || '-',
      Tanggal: new Date(s.submittedAt).toLocaleString('id-ID'),
    }));

    void downloadExcelWorkbook([
      { name: 'Rekap Siswa', rows: recapRows.length ? recapRows : [{ Info: 'Belum ada data' }] },
      { name: 'Nilai Per Kelas', rows: classRows.length ? classRows : [{ Info: 'Belum ada data' }] },
      { name: 'Nilai Per Materi', rows: topicRows },
      { name: 'Detail Submisi', rows: detailRows.length ? detailRows : [{ Info: 'Belum ada data' }] },
    ], `laporan_hasil_belajar_mathtrace_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('Laporan Excel (.xlsx) lengkap berhasil diunduh.');
  };

  // Export PDF (.pdf)
  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFontSize(15);
    doc.text('LAPORAN HASIL BELAJAR & ANALISIS MISKONSEPSI', 14, 18);
    doc.setFontSize(10);
    doc.text(
      `Tanggal Cetak: ${new Date().toLocaleDateString('id-ID')}   |   Submisi: ${gradeStats.total}`,
      14,
      25
    );
    doc.text(
      `Rata-rata: ${gradeStats.average}%   |   Tertinggi: ${gradeStats.highest}%   |   Terendah: ${gradeStats.lowest}%`,
      14,
      31
    );
    doc.text(
      `Distribusi TRACE: CC ${pct(totalCC)}% · CU ${pct(totalCU)}% · IC (Miskonsepsi) ${pct(totalIC)}% · IU ${pct(totalIU)}%`,
      14,
      37
    );

    let y = 48;
    doc.setFontSize(9);
    doc.text('No', 14, y);
    doc.text('Nama Siswa', 24, y);
    doc.text('Kelas', 72, y);
    doc.text('Materi / Latihan', 92, y);
    doc.text('Nilai', 160, y);
    doc.text('Verifikasi', 176, y);
    y += 3;
    doc.line(14, y, 196, y);
    y += 5;

    if (filteredSubmissions.length === 0) {
      doc.text('Belum ada data hasil belajar untuk filter yang dipilih.', 14, y);
    } else {
      filteredSubmissions.forEach((s, i) => {
        if (y > 275) {
          doc.addPage();
          y = 20;
        }
        doc.text(String(i + 1), 14, y);
        doc.text(s.studentName.slice(0, 22), 24, y);
        doc.text(s.studentClass.slice(0, 10), 72, y);
        doc.text(s.caseTitle.slice(0, 32), 92, y);
        doc.text(`${s.score}%`, 160, y);
        doc.text(s.teacherVerified ? 'Sudah' : 'Menunggu', 176, y);
        y += 6.5;
      });
    }

    doc.save(`laporan_hasil_belajar_mathtrace_${new Date().toISOString().slice(0, 10)}.pdf`);
    showToast('Laporan PDF (.pdf) berhasil diunduh.');
  };

  return (
    <div className="space-y-8 animate-fadeIn pb-12 font-poppins">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[var(--text-primary)] font-display">
            Laporan Hasil Belajar
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-2xl">
            Rekap nilai per siswa, per kelas, dan per materi, grafik hasil belajar, serta ekspor PDF dan Excel.
          </p>
        </div>



        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Ekspor Excel</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="px-3.5 py-2.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Ekspor PDF</span>
          </button>
        </div>
      </div>

      {/* Toast */}
      {toastMessage && (
        <div className="p-4 bg-[var(--accent-lime-bg)] border border-[var(--accent-lime)] text-xs font-mono-code text-[var(--text-primary)] flex items-center justify-between rounded-xl">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[var(--accent-lime)] shrink-0" />
            <span>{toastMessage}</span>
          </div>
          <button type="button" onClick={() => setToastMessage(null)} className="cursor-pointer">
            <X className="w-4 h-4 text-[var(--text-muted)]" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-4 rounded-2xl grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            placeholder="Cari nama siswa atau materi..."
            value={searchStudent}
            onChange={e => setSearchStudent(e.target.value)}
            className="w-full pl-9 pr-3 py-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] outline-none focus:border-[var(--accent-lime)]"
          />
        </div>

        <select
          value={selectedClassFilter}
          onChange={e => setSelectedClassFilter(e.target.value)}
          className="p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] outline-none"
        >
          <option value="all">Semua Kelas ({classes.length})</option>
          {classes.map(cls => (
            <option key={cls.code} value={cls.code}>
              Kelas {cls.name} ({cls.code})
            </option>
          ))}
        </select>

        <select
          value={selectedItemFilter}
          onChange={e => setSelectedItemFilter(e.target.value)}
          className="p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] outline-none"
        >
          <option value="all">Semua Materi &amp; Latihan</option>
          <optgroup label="Materi Bab">
            {cases.map(c => (
              <option key={c.id} value={`case:${c.id}`}>
                {c.title}
              </option>
            ))}
          </optgroup>
          {exercises.length > 0 && (
            <optgroup label="Latihan Guru">
              {exercises.map(ex => (
                <option key={ex.id} value={`ex:${ex.id}`}>
                  Latihan: {ex.title}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>

      {/* Highest / Lowest / Average Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
          <span className="text-xs text-[var(--text-muted)] block">Rata-rata Nilai</span>
          <strong className="text-3xl font-bold font-mono-code tabular-nums text-[var(--accent-lime)] block my-1">
            {gradeStats.average}%
          </strong>
          <small className="text-xs text-[var(--text-muted)]">Dari {gradeStats.total} pengumpulan</small>
        </div>
        <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
          <span className="text-xs text-[var(--text-muted)] block">Nilai Tertinggi</span>
          <strong className="text-3xl font-bold font-mono-code tabular-nums text-emerald-500 block my-1">
            {gradeStats.highest}%
          </strong>
          <small className="text-xs text-[var(--text-muted)]">Capaian puncak filter aktif</small>
        </div>
        <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
          <span className="text-xs text-[var(--text-muted)] block">Nilai Terendah</span>
          <strong className="text-3xl font-bold font-mono-code tabular-nums text-red-500 block my-1">
            {gradeStats.lowest}%
          </strong>
          <small className="text-xs text-[var(--text-muted)]">Perlu pendampingan remedial</small>
        </div>
        <div className="p-4 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl">
          <span className="text-xs text-[var(--text-muted)] block">Miskonsepsi Terdeteksi (IC)</span>
          <strong className="text-3xl font-bold font-mono-code tabular-nums text-[var(--text-primary)] block my-1">
            {pct(totalIC)}%
          </strong>
          <small className="text-xs text-[var(--text-muted)]">{totalIC} dari {totalResponses} respon</small>
        </div>
      </div>

      {/* SECTION A: REKAP NILAI, PER KELAS, PER MATERI, DAN GRAFIK HASIL BELAJAR */}
      <div className="space-y-8 animate-fadeIn">
          {/* Grafik Hasil Belajar */}
          <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2 font-display">
                  <TrendingUp className="w-4 h-4 text-[var(--accent-lime)]" />
                  <span>Grafik Hasil Belajar Siswa ({chartData.length} Data)</span>
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Perkembangan capaian skor siswa secara kronologis
                </p>
              </div>

              <select
                value={selectedChartStudent}
                onChange={e => setSelectedChartStudent(e.target.value)}
                className="p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none"
              >
                <option value="all">Semua Siswa (Kronologis)</option>
                {allKnownStudents.map((st, idx) => (
                  <option key={idx} value={st.name}>
                    {st.name} ({st.className})
                  </option>
                ))}
              </select>
            </div>

            {chartData.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                Belum ada riwayat nilai untuk ditampilkan pada grafik.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <svg
                  viewBox="0 0 720 220"
                  className="w-full min-w-[520px] h-56 select-none"
                  role="img"
                  aria-label="Grafik hasil belajar siswa"
                >
                  {[0, 25, 50, 75, 100].map(val => {
                    const y = 180 - (val / 100) * 150;
                    return (
                      <g key={val}>
                        <line
                          x1="45"
                          y1={y}
                          x2="695"
                          y2={y}
                          stroke="currentColor"
                          className="text-[var(--border-subtle)]"
                          strokeDasharray="3 3"
                        />
                        <text
                          x="36"
                          y={y + 4}
                          textAnchor="end"
                          className="fill-[var(--text-muted)] text-[10px] font-mono-code"
                        >
                          {val}%
                        </text>
                      </g>
                    );
                  })}

                  {chartData.length > 1 && (
                    <polyline
                      fill="none"
                      stroke="var(--accent-lime)"
                      strokeWidth="2.5"
                      points={chartData
                        .map((d, i) => {
                          const x = 60 + (i / (chartData.length - 1)) * 620;
                          const y = 180 - (d.score / 100) * 150;
                          return `${x},${y}`;
                        })
                        .join(' ')}
                    />
                  )}

                  {chartData.map((d, i) => {
                    const x =
                      chartData.length === 1
                        ? 370
                        : 60 + (i / (chartData.length - 1)) * 620;
                    const y = 180 - (d.score / 100) * 150;
                    return (
                      <g key={d.id}>
                        <circle
                          cx={x}
                          cy={y}
                          r="5"
                          fill="var(--accent-lime)"
                          stroke="var(--bg-panel)"
                          strokeWidth="2"
                        >
                          <title>{`${d.studentName} — ${d.caseTitle}: ${d.score}%`}</title>
                        </circle>
                        <text
                          x={x}
                          y={y - 10}
                          textAnchor="middle"
                          className="fill-[var(--text-primary)] text-[10px] font-mono-code font-bold"
                        >
                          {d.score}%
                        </text>
                        <text
                          x={x}
                          y={202}
                          textAnchor="middle"
                          className="fill-[var(--text-muted)] text-[9px] font-mono-code"
                        >
                          {d.studentName.split(' ')[0].slice(0, 8)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>

          {/* Nilai per Kelas & Nilai per Materi (2 columns) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Nilai per Kelas */}
            <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl overflow-x-auto">
              <div className="p-4 border-b border-[var(--border-subtle)]">
                <h3 className="text-sm font-bold text-[var(--text-primary)] font-display">
                  Rekap Nilai per Kelas
                </h3>
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] bg-[var(--bg-canvas)]">
                    <th className="p-3.5">Kelas</th>
                    <th className="p-3.5 text-right">Submisi</th>
                    <th className="p-3.5 text-right">Rata-rata</th>
                    <th className="p-3.5 text-right">Tertinggi / Terendah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono-code tabular-nums">
                  {classSummaryRows.map(c => (
                    <tr key={c.code} className="hover:bg-[var(--bg-canvas)]">
                      <td className="p-3.5 font-sans">
                        <strong className="text-[var(--text-primary)] block">{c.name}</strong>
                        <span className="text-[11px] text-[var(--text-muted)] font-mono-code">{c.code}</span>
                      </td>
                      <td className="p-3.5 text-right">{c.submissionCount}</td>
                      <td className="p-3.5 text-right font-bold text-[var(--accent-lime)]">
                        {c.avgScore !== null ? `${c.avgScore}%` : '—'}
                      </td>
                      <td className="p-3.5 text-right text-[var(--text-secondary)]">
                        {c.maxScore !== null ? `${c.maxScore}% / ${c.minScore}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Nilai per Materi */}
            <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl overflow-x-auto">
              <div className="p-4 border-b border-[var(--border-subtle)]">
                <h3 className="text-sm font-bold text-[var(--text-primary)] font-display">
                  Rekap Nilai per Materi
                </h3>
              </div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] bg-[var(--bg-canvas)]">
                    <th className="p-3.5">Materi Bab</th>
                    <th className="p-3.5 text-right">Submisi</th>
                    <th className="p-3.5 text-right">Rata-rata</th>
                    <th className="p-3.5 text-right">Tertinggi / Terendah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] font-mono-code tabular-nums">
                  {topicStats.map(t => (
                    <tr key={t.caseId} className="hover:bg-[var(--bg-canvas)]">
                      <td className="p-3.5 font-sans">
                        <strong className="text-[var(--text-primary)] block font-bold">{t.title}</strong>
                        {t.topic && t.topic !== t.title && (
                          <span className="text-[10px] text-[var(--text-muted)] block">
                            {t.topic}
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-right">{t.submissionCount}</td>
                      <td className="p-3.5 text-right font-bold text-[var(--accent-lime)]">
                        {t.avgScore !== null ? `${t.avgScore}%` : '—'}
                      </td>
                      <td className="p-3.5 text-right text-[var(--text-secondary)]">
                        {t.maxScore !== null ? `${t.maxScore}% / ${t.minScore}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Rekap Nilai Seluruh Siswa */}
          <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl overflow-x-auto">
            <div className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2 font-display">
                <Award className="w-4 h-4 text-[var(--accent-lime)]" />
                <span>Rekap Nilai Seluruh Siswa ({studentRecapRows.length} Siswa)</span>
              </h3>
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] bg-[var(--bg-canvas)]">
                  <th className="p-4">Nama Siswa</th>
                  <th className="p-4">Kelas</th>
                  <th className="p-4 text-right">Jumlah Submisi</th>
                  <th className="p-4 text-right">Nilai Tertinggi</th>
                  <th className="p-4 text-right">Nilai Terendah</th>
                  <th className="p-4 text-right">Rata-rata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] font-mono-code tabular-nums">
                {studentRecapRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center font-sans text-[var(--text-muted)]">
                      Tidak ada data siswa yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  studentRecapRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-[var(--bg-canvas)]">
                      <td className="p-4 font-sans font-bold text-[var(--text-primary)]">{row.name}</td>
                      <td className="p-4 font-sans text-[var(--text-secondary)]">
                        {row.className} · {row.classCode}
                      </td>
                      <td className="p-4 text-right">{row.submissionCount}</td>
                      <td className="p-4 text-right text-emerald-500 font-bold">
                        {row.maxScore !== null ? `${row.maxScore}%` : '—'}
                      </td>
                      <td className="p-4 text-right text-amber-500 font-bold">
                        {row.minScore !== null ? `${row.minScore}%` : '—'}
                      </td>
                      <td className="p-4 text-right font-bold text-[var(--accent-lime)]">
                        {row.avgScore !== null ? `${row.avgScore}%` : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
  );
};
