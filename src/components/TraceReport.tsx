import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Search } from 'lucide-react';
import { formatRealtimeDateTime, parseTimestamp } from '../lib/dateUtils';

export const TraceReport: React.FC = () => {
  const { submissions, studentProfile, studentSession, viewSubmission } = useApp();
  const [searchQuery, setSearchQuery] = useState('');

  const curName = studentSession ? studentSession.name : studentProfile.name;
  const studentSubmissions = submissions.filter(
    s => s.studentName.toLowerCase() === curName.toLowerCase()
  );

  const filteredSubmissions = studentSubmissions
    .filter(sub => {
      const q = searchQuery.toLowerCase().trim();
      if (!q) return true;
      return (
        sub.caseTitle.toLowerCase().includes(q) ||
        sub.caseTopic.toLowerCase().includes(q) ||
        (sub.teacherFeedback && sub.teacherFeedback.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => parseTimestamp(b.submittedAt).getTime() - parseTimestamp(a.submittedAt).getTime());

  return (
    <div className="space-y-6 animate-fadeIn pb-12 max-w-4xl mx-auto font-poppins">
      {/* Title & Description */}
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] font-display tracking-tight">
          Riwayat Ujian
        </h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] font-poppins">
          Hasil hanya tampil setelah guru memverifikasi ujian.
        </p>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          type="text"
          placeholder="Cari nama ujian..."
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          className="w-full pl-10 pr-4 py-2.5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-indigo-500 transition-colors shadow-xs"
        />
      </div>

      {/* Submission Cards List */}
      <div className="space-y-3">
        {filteredSubmissions.length === 0 ? (
          <div className="p-10 text-center bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl text-xs text-[var(--text-muted)]">
            {searchQuery
              ? `Tidak ada riwayat ujian yang cocok dengan "${searchQuery}".`
              : 'Belum ada riwayat ujian yang tersimpan.'}
          </div>
        ) : (
          filteredSubmissions.map(sub => {
            const dateStr = formatRealtimeDateTime(sub.submittedAt, { includeZone: true });
            const isVerified = sub.teacherVerified;
            const statusText = isVerified 
              ? `Selesai diverifikasi${sub.teacherFeedback ? ` · Catatan: ${sub.teacherFeedback}` : ''}`
              : 'Menunggu koreksi';

            return (
              <div
                key={sub.id}
                className="p-5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] rounded-2xl flex items-center justify-between gap-4 shadow-xs transition-all"
              >
                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm font-bold text-[var(--text-primary)] truncate font-sans">
                    {sub.caseTitle}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] font-mono-code truncate">
                    {dateStr} · {statusText}
                  </p>
                </div>

                {isVerified ? (
                  <button
                    type="button"
                    onClick={() => viewSubmission(sub.id)}
                    className="px-4 py-2 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] text-[var(--text-primary)] text-xs font-semibold rounded-xl transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    Lihat hasil
                  </button>
                ) : (
                  <span className="text-xs font-mono-code text-[var(--text-muted)] italic shrink-0">
                    Menunggu koreksi
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
