import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import {
  fetchAdminClasses,
  fetchAdminAccounts,
  fetchAdminClassDetail,
  adminCreateClass,
  adminToggleClassRegistration,
  adminRegenerateClassCode,
  AdminClassRecord,
  AdminAccountRecord,
  AdminClassDetail,
} from '../../lib/api';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  Button,
  Badge,
  StatusBadge,
  Modal,
  DataTable,
  DataTableColumn,
  ToastMessage,
} from '../ui/AdminUI';
import {
  Eye,
  EyeOff,
  Lock,
  Unlock,
  KeyRound,
  Users,
  BookOpen,
  Clock,
  RefreshCw,
  Plus,
} from 'lucide-react';

interface AdminClassesPanelProps {
  onToast: (t: Omit<ToastMessage, 'id'>) => void;
}

export const AdminClassesPanel: React.FC<AdminClassesPanelProps> = ({ onToast }) => {
  const { authToken, navigateToAdminActivity, refreshAdminCounters } = useApp();
  const [classes, setClasses] = useState<AdminClassRecord[]>([]);
  const [teachers, setTeachers] = useState<AdminAccountRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [revealedCodes, setRevealedCodes] = useState<Record<string, boolean>>({});

  // Filters
  const [teacherFilter, setTeacherFilter] = useState('all');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'closed'>('all');

  // Create Class Modal
  const [showAddClassModal, setShowAddClassModal] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassCode, setNewClassCode] = useState('');
  const [newClassGrade, setNewClassGrade] = useState('Kelas X SMA');
  const [newClassFase, setNewClassFase] = useState('Fase E');
  const [newClassGuruId, setNewClassGuruId] = useState('');

  // Drawer Detail
  const [selectedClass, setSelectedClass] = useState<AdminClassRecord | null>(null);
  const [detail, setDetail] = useState<AdminClassDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Action Confirmation Modal
  const [confirmAction, setConfirmAction] = useState<{
    type: 'toggle' | 'regenerate';
    cls: AdminClassRecord;
  } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const loadClasses = useCallback(async () => {
    setLoading(true);
    try {
      const [list, acc] = await Promise.all([
        fetchAdminClasses(authToken),
        fetchAdminAccounts(authToken).catch(() => ({ pendingTeachers: [], teachers: [], students: [] })),
      ]);
      setClasses(list);
      setTeachers(acc.teachers);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Gagal memuat kelas',
        description: err?.message,
      });
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadClasses();
    if (!isSupabaseConfigured) return;
    const ch = supabase
      .channel('admin_classes_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kelas' }, () => {
        void loadClasses();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, () => {
        void loadClasses();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(ch);
    };
  }, [loadClasses]);

  const handleOpenAddClassModal = () => {
    setNewClassName('');
    setNewClassCode('');
    setNewClassGrade('Kelas X SMA');
    setNewClassFase('Fase E');
    setNewClassGuruId(teachers[0]?.id || '');
    setShowAddClassModal(true);
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) {
      onToast({
        type: 'warning',
        title: 'Nama kelas wajib diisi',
        description: 'Masukkan nama ruang kelas baru (misalnya X-C).',
      });
      return;
    }
    setActionBusy(true);
    try {
      const created = await adminCreateClass(authToken, {
        nama: newClassName.trim(),
        kode_kelas: newClassCode.trim() ? newClassCode.trim().toUpperCase() : undefined,
        tingkat: newClassGrade.trim() || 'Kelas X SMA',
        fase: newClassFase.trim() || 'Fase E',
        guru_id: newClassGuruId || undefined,
      });
      onToast({
        type: 'success',
        title: 'Kelas Baru Berhasil Dibuat',
        description: `Kelas ${created.nama} (${created.kode_kelas}) tersimpan di Supabase.`,
      });
      setShowAddClassModal(false);
      await Promise.all([loadClasses(), refreshAdminCounters()]);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Gagal menambah kelas',
        description: err?.message || 'Tidak dapat menyimpan kelas ke Supabase.',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const openClassDrawer = async (cls: AdminClassRecord) => {
    setSelectedClass(cls);
    setDetail(null);
    setDetailLoading(true);
    try {
      const res = await fetchAdminClassDetail(authToken, cls.id);
      setDetail(res);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Gagal memuat detail kelas',
        description: err?.message,
      });
    } finally {
      setDetailLoading(false);
    }
  };

  const handleExecuteAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmAction) return;
    setActionBusy(true);
    try {
      if (confirmAction.type === 'toggle') {
        const nextOpen = !confirmAction.cls.pendaftaran_dibuka;
        await adminToggleClassRegistration(
          authToken,
          confirmAction.cls.id,
          nextOpen,
          actionReason.trim()
        );
        onToast({
          type: 'success',
          title: nextOpen ? 'Pendaftaran Kelas Dibuka' : 'Pendaftaran Kelas Ditutup',
          description: `Status pendaftaran kelas ${confirmAction.cls.nama} diperbarui dan dicatat ke log.`,
        });
        if (selectedClass?.id === confirmAction.cls.id) {
          setSelectedClass({ ...selectedClass, pendaftaran_dibuka: nextOpen });
        }
      } else {
        const newCode = await adminRegenerateClassCode(
          authToken,
          confirmAction.cls.id,
          actionReason.trim()
        );
        onToast({
          type: 'success',
          title: 'Kode Kelas Diperbarui',
          description: `Kode baru untuk ${confirmAction.cls.nama}: ${newCode}`,
        });
        if (selectedClass?.id === confirmAction.cls.id) {
          setSelectedClass({ ...selectedClass, kode_kelas: newCode });
        }
      }
      setConfirmAction(null);
      setActionReason('');
      await loadClasses();
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Aksi kelas gagal',
        description: err?.message,
      });
    } finally {
      setActionBusy(false);
    }
  };

  const uniqueTeachers = useMemo(() => {
    const map = new Map<string, string>();
    classes.forEach(c => map.set(c.guru_id, c.guru_nama));
    return Array.from(map.entries());
  }, [classes]);

  const uniqueGrades = useMemo(() => {
    return Array.from(new Set(classes.map(c => c.tingkat).filter(Boolean)));
  }, [classes]);

  const filteredClasses = useMemo(() => {
    return classes.filter(c => {
      if (teacherFilter !== 'all' && c.guru_id !== teacherFilter) return false;
      if (gradeFilter !== 'all' && c.tingkat !== gradeFilter) return false;
      if (statusFilter === 'open' && !c.pendaftaran_dibuka) return false;
      if (statusFilter === 'closed' && c.pendaftaran_dibuka) return false;
      return true;
    });
  }, [classes, teacherFilter, gradeFilter, statusFilter]);

  const maskCode = (code: string) =>
    code.length > 2 ? `${code.slice(0, 2)}••••` : '••••';

  const columns: DataTableColumn<AdminClassRecord>[] = [
    {
      key: 'nama',
      header: 'Nama Kelas',
      sortable: true,
      sortValue: r => r.nama,
      render: row => (
        <div>
          <div className="font-bold text-[var(--text-primary)] font-display">{row.nama}</div>
          <div className="text-[11px] text-[var(--text-muted)]">{row.tingkat}</div>
        </div>
      ),
    },
    {
      key: 'guru_nama',
      header: 'Guru Pengampu',
      sortable: true,
      sortValue: r => r.guru_nama,
      render: row => (
        <button
          type="button"
          onClick={e => {
            e.stopPropagation();
            navigateToAdminActivity({ id: row.guru_id, name: row.guru_nama });
          }}
          className="text-xs font-semibold text-[#5B9A0E] dark:text-[var(--accent-lime)] hover:underline text-left cursor-pointer"
        >
          {row.guru_nama}
        </button>
      ),
    },
    {
      key: 'jumlah_siswa',
      header: 'Siswa',
      align: 'center',
      sortable: true,
      sortValue: r => r.jumlah_siswa,
      render: row => (
        <span className="font-mono-code font-bold tabular-nums">{row.jumlah_siswa}</span>
      ),
    },
    {
      key: 'jumlah_paket_terbit',
      header: 'Paket Terbit',
      align: 'center',
      sortable: true,
      sortValue: r => r.jumlah_paket_terbit,
      render: row => (
        <span className="font-mono-code font-bold tabular-nums">{row.jumlah_paket_terbit}</span>
      ),
    },
    {
      key: 'kode_kelas',
      header: 'Kode Kelas',
      render: row => {
        const isShown = Boolean(revealedCodes[row.id]);
        return (
          <div
            className="inline-flex items-center gap-1.5"
            onClick={e => e.stopPropagation()}
          >
            <Badge mono>{isShown ? row.kode_kelas : maskCode(row.kode_kelas)}</Badge>
            <button
              type="button"
              onClick={() =>
                setRevealedCodes(prev => ({ ...prev, [row.id]: !prev[row.id] }))
              }
              className="px-2 py-1 rounded-lg text-[11px] font-medium bg-[var(--bg-panel-muted)] hover:bg-[var(--border-subtle)] text-[var(--text-secondary)] inline-flex items-center gap-1 cursor-pointer"
            >
              {isShown ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              <span>{isShown ? 'Sembunyikan' : 'Tampilkan'}</span>
            </button>
          </div>
        );
      },
    },
    {
      key: 'pendaftaran_dibuka',
      header: 'Pendaftaran',
      sortable: true,
      sortValue: r => (r.pendaftaran_dibuka ? 1 : 0),
      render: row => (
        <StatusBadge status={row.pendaftaran_dibuka ? 'dibuka' : 'ditutup'} />
      ),
    },
    {
      key: 'created_at',
      header: 'Dibuat Pada',
      sortable: true,
      sortValue: r => new Date(r.created_at).getTime(),
      render: row => (
        <span className="font-mono-code text-[11px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
          {new Date(row.created_at).toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-extrabold text-[var(--text-primary)] font-display">
            Manajemen &amp; Pengawasan Kelas
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Tambah ruang kelas baru, tugaskan guru pengampu, dan pantau daftar siswa per kelas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            size="sm"
            icon={<Plus className="w-3.5 h-3.5" />}
            onClick={handleOpenAddClassModal}
          >
            Tambah Kelas
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={loading}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => {
              void loadClasses();
              void refreshAdminCounters();
            }}
          >
            Muat Ulang
          </Button>
        </div>
      </div>

      {/* Data Table */}
      <DataTable
        data={filteredClasses}
        columns={columns}
        rowKey={r => r.id}
        onRowClick={row => void openClassDrawer(row)}
        searchPlaceholder="Cari nama kelas, kode, atau nama guru..."
        searchPredicate={(r, q) =>
          r.nama.toLowerCase().includes(q) ||
          r.kode_kelas.toLowerCase().includes(q) ||
          r.guru_nama.toLowerCase().includes(q) ||
          r.tingkat.toLowerCase().includes(q)
        }
        filterSlot={
          <>
            <select
              value={teacherFilter}
              onChange={e => setTeacherFilter(e.target.value)}
              className="px-3 py-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none"
            >
              <option value="all">Semua Guru</option>
              {uniqueTeachers.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>

            <select
              value={gradeFilter}
              onChange={e => setGradeFilter(e.target.value)}
              className="px-3 py-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none"
            >
              <option value="all">Semua Tingkat</option>
              {uniqueGrades.map(g => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="open">Pendaftaran Dibuka</option>
              <option value="closed">Pendaftaran Ditutup</option>
            </select>
          </>
        }
        emptyTitle="Belum ada kelas terdaftar"
        emptyDescription="Belum ada kelas yang cocok dengan filter pencarian Anda."
      />

      {/* Read-Only Class Detail Drawer */}
      <Modal
        isOpen={Boolean(selectedClass)}
        onClose={() => setSelectedClass(null)}
        variant="drawer"
        size="lg"
        title={selectedClass ? `Detail Kelas: ${selectedClass.nama}` : 'Detail Kelas'}
        subtitle={
          selectedClass
            ? `${selectedClass.tingkat} · Pengampu: ${selectedClass.guru_nama} (Read-Only)`
            : undefined
        }
        footer={
          selectedClass && (
            <div className="flex flex-wrap items-center justify-between w-full gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant={selectedClass.pendaftaran_dibuka ? 'amber' : 'primary'}
                  size="sm"
                  icon={
                    selectedClass.pendaftaran_dibuka ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <Unlock className="w-3.5 h-3.5" />
                    )
                  }
                  onClick={() => {
                    setConfirmAction({ type: 'toggle', cls: selectedClass });
                    setActionReason('');
                  }}
                >
                  {selectedClass.pendaftaran_dibuka
                    ? 'Tutup Pendaftaran Kelas'
                    : 'Buka Pendaftaran Kelas'}
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  icon={<KeyRound className="w-3.5 h-3.5" />}
                  onClick={() => {
                    setConfirmAction({ type: 'regenerate', cls: selectedClass });
                    setActionReason('');
                  }}
                >
                  Buat Ulang Kode Kelas
                </Button>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setSelectedClass(null)}>
                Tutup
              </Button>
            </div>
          )
        }
      >
        {detailLoading || !detail || !selectedClass ? (
          <div className="py-12 text-center text-xs text-[var(--text-muted)]">
            Memuat data detail kelas...
          </div>
        ) : (
          <div className="space-y-6">
            {/* Summary Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)]">
                <span className="text-[11px] text-[var(--text-muted)] block">Kode Kelas</span>
                <span className="text-sm font-bold font-mono-code text-[var(--text-primary)] mt-1 block">
                  {detail.kode_kelas}
                </span>
              </div>
              <div className="p-3.5 rounded-2xl bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)]">
                <span className="text-[11px] text-[var(--text-muted)] block">Total Pengerjaan</span>
                <span className="text-sm font-bold font-mono-code tabular-nums text-[var(--text-primary)] mt-1 block">
                  {detail.attemptCount}
                </span>
              </div>
              <div className="p-3.5 rounded-2xl bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)]">
                <span className="text-[11px] text-[var(--text-muted)] block">Rata-Rata Nilai</span>
                <span className="text-sm font-bold font-mono-code tabular-nums text-[var(--text-primary)] mt-1 block">
                  {detail.averageScore !== null ? detail.averageScore : '—'}
                </span>
              </div>
              <div className="p-3.5 rounded-2xl bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)]">
                <span className="text-[11px] text-[var(--text-muted)] block">Aktivitas Terakhir</span>
                <span className="text-xs font-mono-code text-[var(--text-primary)] mt-1 flex items-center gap-1">
                  <Clock className="w-3 h-3 shrink-0" />
                  {detail.lastActivity
                    ? new Date(detail.lastActivity).toLocaleDateString('id-ID')
                    : '—'}
                </span>
              </div>
            </div>

            {/* Daftar Siswa */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider font-mono-code text-[var(--text-muted)] flex items-center gap-2">
                  <Users className="w-3.5 h-3.5" />
                  <span>Daftar Siswa ({detail.students.length})</span>
                </h4>
              </div>
              {detail.students.length === 0 ? (
                <div className="p-4 rounded-2xl bg-[var(--bg-panel-muted)] text-xs text-[var(--text-muted)]">
                  Belum ada siswa terdaftar di kelas ini.
                </div>
              ) : (
                <div className="border border-[var(--border-subtle)] rounded-2xl divide-y divide-[var(--border-subtle)]">
                  {detail.students.map(st => (
                    <div
                      key={st.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">{st.nama}</div>
                        <div className="text-[11px] font-mono-code text-[var(--text-muted)]">
                          {st.username ? `@${st.username} · ` : ''}
                          Bergabung {new Date(st.joined_at).toLocaleDateString('id-ID')}
                        </div>
                      </div>
                      <StatusBadge status={st.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Paket Asesmen Terbit */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider font-mono-code text-[var(--text-muted)] flex items-center gap-2">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Paket Asesmen Diterbitkan ({detail.publishedPackages.length})</span>
              </h4>
              {detail.publishedPackages.length === 0 ? (
                <div className="p-4 rounded-2xl bg-[var(--bg-panel-muted)] text-xs text-[var(--text-muted)]">
                  Belum ada paket asesmen yang diterbitkan untuk kelas ini.
                </div>
              ) : (
                <div className="border border-[var(--border-subtle)] rounded-2xl divide-y divide-[var(--border-subtle)]">
                  {detail.publishedPackages.map(pkg => (
                    <div
                      key={pkg.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="font-semibold text-[var(--text-primary)]">{pkg.judul}</div>
                        <div className="text-[11px] font-mono-code text-[var(--text-muted)]">
                          Durasi {pkg.durasi_menit} mnt · {pkg.jumlah_pengerjaan} pengerjaan · Rata-rata:{' '}
                          {pkg.rata_nilai !== null ? pkg.rata_nilai : '—'}
                        </div>
                      </div>
                      <StatusBadge status={pkg.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Confirmation Modal for Toggle / Regenerate */}
      <Modal
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title={
          confirmAction?.type === 'toggle'
            ? confirmAction.cls.pendaftaran_dibuka
              ? 'Tutup Pendaftaran Kelas'
              : 'Buka Pendaftaran Kelas'
            : 'Buat Ulang Kode Kelas'
        }
        subtitle={
          confirmAction
            ? `Kelas: ${confirmAction.cls.nama} (${confirmAction.cls.kode_kelas})`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmAction(null)}>
              Batal
            </Button>
            <Button
              variant={confirmAction?.type === 'regenerate' ? 'primary' : 'amber'}
              loading={actionBusy}
              onClick={handleExecuteAction as any}
            >
              Konfirmasi &amp; Catat ke Log
            </Button>
          </>
        }
      >
        <form onSubmit={handleExecuteAction} className="space-y-3">
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {confirmAction?.type === 'toggle'
              ? confirmAction.cls.pendaftaran_dibuka
                ? 'Menutup pendaftaran mencegah siswa baru bergabung dengan kelas ini menggunakan kode kelas.'
                : 'Membuka pendaftaran mengizinkan siswa baru bergabung kembali ke kelas ini.'
              : 'Membuat ulang kode kelas akan menonaktifkan kode lama dan menghasilkan kode acak baru (MT-XXXX).'}
          </p>
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
              Alasan Tindakan Admin (Tercatat di Log Aktivitas)
            </label>
            <input
              type="text"
              required
              value={actionReason}
              onChange={e => setActionReason(e.target.value)}
              placeholder="Contoh: Kode kelas tersebar di luar kelas / penutupan semester..."
              className="w-full p-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
            />
          </div>
        </form>
      </Modal>

      {/* Add Class Modal */}
      <Modal
        isOpen={showAddClassModal}
        onClose={() => setShowAddClassModal(false)}
        title="Tambah Ruang Kelas Baru"
        subtitle="Kelas baru langsung tersimpan di Supabase dan siap digunakan guru & siswa."
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowAddClassModal(false)}>
              Batal
            </Button>
            <Button
              variant="primary"
              loading={actionBusy}
              icon={<Plus className="w-3.5 h-3.5" />}
              onClick={handleCreateClass as any}
            >
              Simpan Kelas Baru
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateClass} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Nama Kelas
              </label>
              <input
                type="text"
                required
                value={newClassName}
                onChange={e => setNewClassName(e.target.value)}
                placeholder="Contoh: Kelas X-C"
                className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Kode Kelas (Opsional)
              </label>
              <input
                type="text"
                value={newClassCode}
                onChange={e => setNewClassCode(e.target.value.toUpperCase())}
                placeholder="Otomatis jika dikosongkan"
                className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs font-mono-code uppercase text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Tingkat
              </label>
              <input
                type="text"
                value={newClassGrade}
                onChange={e => setNewClassGrade(e.target.value)}
                placeholder="Kelas X SMA"
                className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Fase
              </label>
              <input
                type="text"
                value={newClassFase}
                onChange={e => setNewClassFase(e.target.value)}
                placeholder="Fase E"
                className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Guru Pengampu (Opsional)
            </label>
            <select
              value={newClassGuruId}
              onChange={e => setNewClassGuruId(e.target.value)}
              className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
            >
              <option value="">-- Belum Ditugaskan / Pilih Guru --</option>
              {teachers.map(t => (
                <option key={t.id} value={t.id}>
                  {t.nama} (@{t.username})
                </option>
              ))}
            </select>
          </div>
        </form>
      </Modal>
    </div>
  );
};
