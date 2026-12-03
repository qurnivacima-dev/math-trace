import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import {
  fetchAdminDashboardSummary,
  AdminDashboardSummary,
} from '../../lib/api';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { Badge, ToastMessage } from '../ui/AdminUI';
import {
  Users,
  UserCheck,
  GraduationCap,
  School,
  Radio,
  ArrowRight,
  Clock,
  Activity,
} from 'lucide-react';

interface AdminOverviewPanelProps {
  onToast: (t: Omit<ToastMessage, 'id'>) => void;
}

export const AdminOverviewPanel: React.FC<AdminOverviewPanelProps> = ({ onToast }) => {
  const { authToken, setActiveTab, onlineUsers, studentsList, classes } = useApp();
  const [days, setDays] = useState<7 | 30>(7);
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const loadSummary = useCallback(async (silent = false) => {
    try {
      const data = await fetchAdminDashboardSummary(authToken, days, onlineUsers.length || 1);
      setSummary(data);
    } catch (err: any) {
      if (!silent) {
        onToast({
          type: 'error',
          title: 'Gagal memuat ringkasan',
          description: err?.message || 'Tidak dapat mengambil statistik dasbor.',
        });
      }
    }
  }, [authToken, days, onlineUsers.length]);

  useEffect(() => {
    void loadSummary();
    const timer = window.setInterval(() => {
      void loadSummary(true);
    }, 20000);

    if (!isSupabaseConfigured) {
      return () => window.clearInterval(timer);
    }

    const ch = supabase
      .channel('admin_overview_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, () => {
        void loadSummary(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kelas' }, () => {
        void loadSummary(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jawaban_siswa' }, () => {
        void loadSummary(true);
      })
      .subscribe();

    return () => {
      window.clearInterval(timer);
      void supabase.removeChannel(ch);
    };
  }, [loadSummary, studentsList.length, classes.length]);

  const metrics = summary?.metrics || {
    totalGuruAktif: 0,
    pendaftarMenunggu: 0,
    totalSiswa: 0,
    totalKelas: 0,
    penggunaOnline: Math.max(onlineUsers.length, 1),
    peristiwaBaru: 0,
  };

  const series = summary?.series || [];
  const maxVal = Math.max(
    4,
    ...series.map(s => Math.max(s.logins, s.examsSubmitted))
  );

  const statCards = [
    {
      label: 'Total Guru Aktif',
      value: metrics.totalGuruAktif,
      icon: <UserCheck className="w-4 h-4 text-[#5B9A0E] dark:text-[var(--accent-lime)]" />,
      bg: 'bg-lime-500/10',
      onClick: () => setActiveTab('admin_accounts'),
    },
    {
      label: 'Pendaftar Menunggu',
      value: metrics.pendaftarMenunggu,
      icon: <Users className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
      bg: 'bg-amber-500/10',
      highlight: metrics.pendaftarMenunggu > 0,
      onClick: () => setActiveTab('admin_accounts'),
    },
    {
      label: 'Total Siswa',
      value: metrics.totalSiswa,
      icon: <GraduationCap className="w-4 h-4 text-sky-600 dark:text-sky-400" />,
      bg: 'bg-sky-500/10',
      onClick: () => setActiveTab('admin_accounts'),
    },
    {
      label: 'Total Kelas',
      value: metrics.totalKelas,
      icon: <School className="w-4 h-4 text-purple-600 dark:text-purple-400" />,
      bg: 'bg-purple-500/10',
      onClick: () => setActiveTab('admin_classes'),
    },
    {
      label: 'Pengguna Online Sekarang',
      value: Math.max(onlineUsers.length, metrics.penggunaOnline),
      icon: <Radio className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
      bg: 'bg-emerald-500/10',
      onClick: () => setActiveTab('admin_activity'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {statCards.map(card => (
          <button
            key={card.label}
            type="button"
            onClick={card.onClick}
            className={`text-left bg-[var(--bg-panel)] border rounded-3xl p-5 shadow-xs transition-all hover:-translate-y-0.5 cursor-pointer ${
              card.highlight
                ? 'border-amber-500/45 hover:border-amber-500'
                : 'border-[var(--border-subtle)] hover:border-[#5B9A0E] dark:hover:border-[var(--accent-lime)]'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {card.label}
              </span>
              <div className={`w-9 h-9 rounded-2xl ${card.bg} flex items-center justify-center shrink-0`}>
                {card.icon}
              </div>
            </div>
            <div className="mt-3 flex items-baseline justify-between">
              <span className="text-3xl font-extrabold text-[var(--text-primary)] font-mono-code tabular-nums">
                {card.value}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
                <span>Lihat</span>
                <ArrowRight className="w-3 h-3" />
              </span>
            </div>
          </button>
        ))}
      </div>

      {/* Chart & Recent Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* 7 / 30 Day Activity Chart */}
        <div className="lg:col-span-3 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl p-6 shadow-xs flex flex-col justify-between space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] font-display">
                Grafik Aktivitas {days} Hari Terakhir
              </h3>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Perbandingan frekuensi login pengguna dan pengumpulan ujian siswa
              </p>
            </div>
            <div className="inline-flex p-1 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl">
              {([7, 30] as const).map(d => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`px-3 py-1 rounded-lg text-xs font-mono-code font-semibold transition-colors cursor-pointer ${
                    days === d
                      ? 'bg-[#5B9A0E] dark:bg-[var(--accent-lime)] text-white dark:text-[var(--accent-lime-contrast)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {d} Hari
                </button>
              ))}
            </div>
          </div>

          {/* Bar Chart */}
          <div className="relative pt-4">
            <div className="flex items-end gap-1.5 sm:gap-2 h-52 border-b border-[var(--border-subtle)] pb-2">
              {series.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
                  Memuat data grafik...
                </div>
              ) : (
                series.map((pt, idx) => {
                  const loginH = Math.max(4, Math.round((pt.logins / maxVal) * 100));
                  const examH = Math.max(4, Math.round((pt.examsSubmitted / maxVal) * 100));
                  const isHovered = hoveredIdx === idx;
                  return (
                    <div
                      key={pt.date}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      className="flex-1 h-full flex flex-col justify-end items-center relative group"
                    >
                      {isHovered && (
                        <div className="absolute -top-11 z-20 px-2.5 py-1.5 rounded-xl bg-[var(--text-primary)] text-[var(--bg-canvas)] text-[10px] font-mono-code whitespace-nowrap shadow-lg pointer-events-none">
                          <div>{pt.label}</div>
                          <div>Login: {pt.logins} · Ujian: {pt.examsSubmitted}</div>
                        </div>
                      )}
                      <div className="w-full flex items-end justify-center gap-0.5 h-44">
                        <div
                          style={{ height: `${pt.logins === 0 ? 4 : loginH}%` }}
                          className={`w-full max-w-[12px] rounded-t-md transition-all ${
                            pt.logins === 0
                              ? 'bg-[var(--bg-panel-muted)]'
                              : 'bg-[#5B9A0E] dark:bg-[var(--accent-lime)]'
                          }`}
                        />
                        <div
                          style={{ height: `${pt.examsSubmitted === 0 ? 4 : examH}%` }}
                          className={`w-full max-w-[12px] rounded-t-md transition-all ${
                            pt.examsSubmitted === 0
                              ? 'bg-[var(--bg-panel-muted)]'
                              : 'bg-sky-500'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            {series.length > 0 && (
              <div className="flex justify-between mt-2 text-[10px] font-mono-code text-[var(--text-muted)]">
                <span>{series[0]?.label}</span>
                {series.length > 2 && <span>{series[Math.floor(series.length / 2)]?.label}</span>}
                <span>{series[series.length - 1]?.label}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-5 text-xs text-[var(--text-secondary)]">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-sm bg-[#5B9A0E] dark:bg-[var(--accent-lime)] inline-block" />
              <span>Login Berhasil</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-sm bg-sky-500 inline-block" />
              <span>Ujian Dikirim</span>
            </div>
          </div>
        </div>

        {/* 10 Recent Activities */}
        <div className="lg:col-span-2 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl p-6 shadow-xs flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#5B9A0E] dark:text-[var(--accent-lime)]" />
              <h3 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] font-display">
                10 Aktivitas Terbaru
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('admin_activity')}
              className="text-xs font-semibold text-[#5B9A0E] dark:text-[var(--accent-lime)] hover:underline cursor-pointer"
            >
              Semua
            </button>
          </div>

          <div className="divide-y divide-[var(--border-subtle)] flex-1 overflow-y-auto max-h-80">
            {(!summary || summary.recentActivities.length === 0) ? (
              <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                Belum ada catatan aktivitas terbaru.
              </div>
            ) : (
              summary.recentActivities.slice(0, 10).map(item => (
                <div key={item.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Badge
                      tone={
                        String(item.aksi).includes('GAGAL') || String(item.aksi).includes('TOLAK')
                          ? 'red'
                          : String(item.aksi).includes('VERIFIKASI') || String(item.aksi).includes('LOGIN_SUCCESS')
                          ? 'lime'
                          : 'neutral'
                      }
                      mono
                    >
                      {item.aksi}
                    </Badge>
                    <span className="text-[10px] font-mono-code text-[var(--text-muted)] flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3" />
                      {new Date(item.waktu).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-primary)] line-clamp-2 leading-relaxed">
                    {item.keterangan || '-'}
                  </p>
                  <p className="text-[11px] font-mono-code text-[var(--text-muted)]">
                    Aktor: <span className="text-[var(--text-secondary)] font-semibold">{item.aktor_nama}</span>
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
