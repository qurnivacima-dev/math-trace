import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import {
  fetchGlobalActivities,
  fetchAdminClasses,
  exportActivitiesToCsv,
  GlobalActivityItem,
  AdminClassRecord,
} from '../../lib/api';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  Button,
  Badge,
  DataTable,
  DataTableColumn,
  ToastMessage,
  EmptyState,
} from '../ui/AdminUI';
import {
  Radio,
  Download,
  RefreshCw,
  ShieldCheck,
  FilterX,
  Clock,
  BarChart3,
} from 'lucide-react';

interface AdminGlobalActivityPanelProps {
  onToast: (t: Omit<ToastMessage, 'id'>) => void;
}

const ACTIVITY_TYPE_OPTIONS = [
  { value: 'all', label: 'Semua Jenis Aktivitas' },
  { value: 'LOGIN', label: 'Login' },
  { value: 'LOGOUT', label: 'Logout' },
  { value: 'SOAL', label: 'Buat / Hapus Soal' },
  { value: 'TERBIT', label: 'Terbitkan Paket' },
  { value: 'MULAI_UJIAN', label: 'Mulai Ujian' },
  { value: 'KIRIM', label: 'Kirim Jawaban' },
  { value: 'NILAI', label: 'Penilaian' },
  { value: 'STATUS_AKUN', label: 'Perubahan Status Akun' },
];

export const AdminGlobalActivityPanel: React.FC<AdminGlobalActivityPanelProps> = ({ onToast }) => {
  const {
    authToken,
    onlineUsers,
    adminActivityFilterUser,
    setAdminActivityFilterUser,
  } = useApp();

  const [roleFilter, setRoleFilter] = useState('all');
  const [userQuery, setUserQuery] = useState(adminActivityFilterUser?.name || '');
  const [classFilter, setClassFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [classes, setClasses] = useState<AdminClassRecord[]>([]);
  const [logs, setLogs] = useState<GlobalActivityItem[]>([]);
  const [hourly, setHourly] = useState<Array<{ hour: number; count: number }>>([]);
  const [byRole, setByRole] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (adminActivityFilterUser?.name) {
      setUserQuery(adminActivityFilterUser.name);
    }
  }, [adminActivityFilterUser]);

  useEffect(() => {
    void fetchAdminClasses(authToken).then(setClasses).catch(() => {});
  }, [authToken]);

  const loadActivities = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetchGlobalActivities(authToken, {
        role: roleFilter,
        user: userQuery,
        classCode: classFilter,
        action: actionFilter,
        from: fromDate,
        to: toDate,
      });
      setLogs(res.logs);
      setHourly(res.hourly);
      setByRole(res.byRole);
    } catch (err: any) {
      if (!silent) {
        onToast({
          type: 'error',
          title: 'Gagal memuat linimasa aktivitas',
          description: err?.message,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [authToken, roleFilter, userQuery, classFilter, actionFilter, fromDate, toDate]);

  useEffect(() => {
    void loadActivities();
  }, [loadActivities]);

  // Live Realtime stream on log_aktivitas + periodic fallback refresh
  useEffect(() => {
    const pollId = window.setInterval(() => {
      void loadActivities(true);
    }, 15000);

    if (!isSupabaseConfigured) {
      return () => window.clearInterval(pollId);
    }

    const ch = supabase
      .channel('admin_global_activity_feed')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'log_aktivitas' },
        () => {
          void loadActivities(true);
        }
      )
      .subscribe();

    return () => {
      window.clearInterval(pollId);
      void supabase.removeChannel(ch);
    };
  }, [loadActivities]);

  const clearFilters = () => {
    setRoleFilter('all');
    setUserQuery('');
    setAdminActivityFilterUser(null);
    setClassFilter('all');
    setActionFilter('all');
    setFromDate('');
    setToDate('');
  };

  const maxHourly = useMemo(
    () => Math.max(1, ...hourly.map(h => h.count)),
    [hourly]
  );

  const totalRoleEvents = useMemo(
    () => Math.max(1, Object.values(byRole).reduce((a, b) => a + b, 0)),
    [byRole]
  );

  const formatSince = (iso: string) => {
    const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (diffSec < 60) return `${diffSec} dtk lalu`;
    const mins = Math.floor(diffSec / 60);
    if (mins < 60) return `${mins} mnt lalu`;
    return `${Math.floor(mins / 60)} jam lalu`;
  };

  const columns: DataTableColumn<GlobalActivityItem>[] = [
    {
      key: 'waktu',
      header: 'Waktu',
      sortable: true,
      sortValue: r => new Date(r.waktu).getTime(),
      render: row => (
        <div className="font-mono-code text-[11px] tabular-nums whitespace-nowrap">
          <div className="text-[var(--text-primary)] font-semibold">
            {new Date(row.waktu).toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}
          </div>
          <div className="text-[10px] text-[var(--text-muted)]">
            {new Date(row.waktu).toLocaleDateString('id-ID')}
          </div>
        </div>
      ),
    },
    {
      key: 'aktor_nama',
      header: 'Pengguna & Peran',
      sortable: true,
      sortValue: r => r.aktor_nama,
      render: row => (
        <div className="space-y-1">
          <div className="font-semibold text-[var(--text-primary)]">{row.aktor_nama}</div>
          <Badge
            tone={
              row.peran === 'admin'
                ? 'purple'
                : row.peran === 'guru'
                ? 'sky'
                : row.peran === 'siswa'
                ? 'lime'
                : 'neutral'
            }
            mono
          >
            {String(row.peran || 'sistem').toUpperCase()}
          </Badge>
        </div>
      ),
    },
    {
      key: 'aksi',
      header: 'Jenis Aktivitas',
      sortable: true,
      sortValue: r => r.aksi,
      render: row => (
        <Badge
          tone={
            row.aksi.includes('GAGAL') || row.aksi.includes('TOLAK')
              ? 'red'
              : row.aksi.includes('LOGIN_SUCCESS') || row.aksi.includes('VERIFIKASI')
              ? 'lime'
              : 'neutral'
          }
          mono
        >
          {row.aksi}
        </Badge>
      ),
    },
    {
      key: 'keterangan',
      header: 'Metadata Aktivitas',
      render: row => (
        <div className="space-y-1 max-w-md">
          <p className="text-xs text-[var(--text-primary)] leading-relaxed">{row.keterangan || '-'}</p>
          <div className="flex flex-wrap gap-2 text-[10px] font-mono-code text-[var(--text-muted)]">
            {row.kelas_kode && <span>Kelas: {row.kelas_kode}</span>}
            {row.ip_address && <span>IP: {row.ip_address}</span>}
          </div>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-[var(--text-primary)] font-display">
            Aktivitas Global &amp; Pengguna Online
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Pantau kehadiran waktu nyata, linimasa kejadian sistem, dan distribusi aktivitas per jam serta peran.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-1.5 rounded-xl bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#5B9A0E] dark:text-[var(--accent-lime)]" />
            <span>Privasi: Metadata saja (tanpa isi jawaban siswa)</span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            icon={<Download className="w-3.5 h-3.5" />}
            onClick={() => {
              exportActivitiesToCsv(logs);
              onToast({
                type: 'success',
                title: 'Ekspor CSV Berhasil',
                description: `${logs.length} entri aktivitas berhasil diunduh.`,
              });
            }}
          >
            Ekspor CSV
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={loading}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => void loadActivities()}
          >
            Segarkan
          </Button>
        </div>
      </div>

      {/* Top Grid: Sedang Online + Compact Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Panel 1: Sedang Online (Realtime Presence) */}
        <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl p-5 shadow-xs flex flex-col space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-emerald-500" />
              <h3 className="text-sm font-extrabold text-[var(--text-primary)] font-display">
                Sedang Online
              </h3>
            </div>
            <Badge tone="lime" mono>
              {onlineUsers.length} Aktif
            </Badge>
          </div>

          {onlineUsers.length === 0 ? (
            <EmptyState
              title="Belum ada sesi aktif terdeteksi"
              description="Pengguna yang masuk ke portal MATH:TRACE akan muncul otomatis di sini."
            />
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {onlineUsers.map(u => (
                <div
                  key={u.userId}
                  className="p-3 rounded-2xl bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                      <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {u.name}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5 pl-4">
                      {u.activePage}
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <Badge
                      tone={u.role === 'admin' ? 'purple' : u.role === 'guru' ? 'sky' : 'lime'}
                      mono
                    >
                      {u.role.toUpperCase()}
                    </Badge>
                    <div className="text-[10px] font-mono-code text-[var(--text-muted)] flex items-center justify-end gap-1">
                      <Clock className="w-2.5 h-2.5" />
                      {formatSince(u.since)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Compact Charts: Aktivitas per Jam & per Peran */}
        <div className="lg:col-span-2 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl p-5 shadow-xs grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-2 flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#5B9A0E] dark:text-[var(--accent-lime)]" />
                <h3 className="text-sm font-extrabold text-[var(--text-primary)] font-display">
                  Aktivitas per Jam (00–23)
                </h3>
              </div>
              <span className="text-[11px] font-mono-code text-[var(--text-muted)] tabular-nums">
                Total: {logs.length} entri
              </span>
            </div>

            <div className="h-36 flex items-end gap-1 border-b border-[var(--border-subtle)] pb-1.5">
              {hourly.map(h => {
                const pct = Math.max(4, Math.round((h.count / maxHourly) * 100));
                return (
                  <div
                    key={h.hour}
                    title={`Jam ${String(h.hour).padStart(2, '0')}:00 — ${h.count} aktivitas`}
                    className="flex-1 h-full flex flex-col justify-end items-center"
                  >
                    <div
                      style={{ height: `${h.count === 0 ? 4 : pct}%` }}
                      className={`w-full rounded-t-sm transition-all ${
                        h.count === 0
                          ? 'bg-[var(--bg-panel-muted)]'
                          : 'bg-[#5B9A0E] dark:bg-[var(--accent-lime)]'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between text-[10px] font-mono-code text-[var(--text-muted)]">
              <span>00:00</span>
              <span>06:00</span>
              <span>12:00</span>
              <span>18:00</span>
              <span>23:00</span>
            </div>
          </div>

          <div className="flex flex-col justify-between space-y-3 border-t md:border-t-0 md:border-l border-[var(--border-subtle)] pt-4 md:pt-0 md:pl-5">
            <h3 className="text-sm font-extrabold text-[var(--text-primary)] font-display">
              Per Peran
            </h3>
            <div className="space-y-3">
              {[
                { key: 'guru', label: 'Guru', color: 'bg-sky-500' },
                { key: 'siswa', label: 'Siswa', color: 'bg-[#5B9A0E] dark:bg-[var(--accent-lime)]' },
                { key: 'admin', label: 'Admin', color: 'bg-purple-500' },
                { key: 'sistem', label: 'Sistem', color: 'bg-slate-400' },
              ].map(r => {
                const cnt = byRole[r.key] || 0;
                const pct = Math.round((cnt / totalRoleEvents) * 100);
                return (
                  <div key={r.key} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-[var(--text-secondary)]">{r.label}</span>
                      <span className="font-mono-code font-bold tabular-nums text-[var(--text-primary)]">
                        {cnt}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-panel-muted)] overflow-hidden">
                      <div className={`h-full rounded-full ${r.color}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Panel 2: Linimasa Aktivitas (Live Feed + Filters) */}
      <DataTable
        data={logs}
        columns={columns}
        rowKey={r => r.id}
        searchValue={userQuery}
        onSearchChange={val => {
          setUserQuery(val);
          if (!val) setAdminActivityFilterUser(null);
        }}
        searchPlaceholder="Filter nama pengguna / aktor..."
        searchPredicate={(r, q) =>
          r.aktor_nama.toLowerCase().includes(q) ||
          r.keterangan.toLowerCase().includes(q) ||
          r.aksi.toLowerCase().includes(q)
        }
        filterSlot={
          <>
            <select
              value={roleFilter}
              onChange={e => setRoleFilter(e.target.value)}
              className="px-3 py-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none"
            >
              <option value="all">Semua Peran</option>
              <option value="guru">Guru</option>
              <option value="siswa">Siswa</option>
              <option value="admin">Admin</option>
            </select>

            <select
              value={classFilter}
              onChange={e => setClassFilter(e.target.value)}
              className="px-3 py-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none"
            >
              <option value="all">Semua Kelas</option>
              {classes.map(c => (
                <option key={c.id} value={c.kode_kelas}>
                  {c.nama} ({c.kode_kelas})
                </option>
              ))}
            </select>

            <select
              value={actionFilter}
              onChange={e => setActionFilter(e.target.value)}
              className="px-3 py-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none"
            >
              {ACTIVITY_TYPE_OPTIONS.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={fromDate}
              onChange={e => setFromDate(e.target.value)}
              aria-label="Dari tanggal"
              className="px-2.5 py-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none"
            />
            <input
              type="date"
              value={toDate}
              onChange={e => setToDate(e.target.value)}
              aria-label="Sampai tanggal"
              className="px-2.5 py-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none"
            />

            {(roleFilter !== 'all' ||
              userQuery ||
              classFilter !== 'all' ||
              actionFilter !== 'all' ||
              fromDate ||
              toDate) && (
              <Button
                variant="ghost"
                size="sm"
                icon={<FilterX className="w-3.5 h-3.5" />}
                onClick={clearFilters}
              >
                Reset
              </Button>
            )}
          </>
        }
        emptyTitle="Belum ada entri linimasa"
        emptyDescription="Tidak ada aktivitas yang sesuai dengan kriteria filter Anda."
      />
    </div>
  );
};
