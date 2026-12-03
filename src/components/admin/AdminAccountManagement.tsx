import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import {
  fetchAdminAccounts,
  fetchAdminClasses,
  adminCreateStudentAccount,
  adminCreateTeacherAccount,
  adminDeleteAccount,
  adminVerifyTeacher,
  adminRejectTeacher,
  adminChangeUserStatus,
  AdminAccountRecord,
  AdminClassRecord,
  AccountStatus,
} from '../../lib/api';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  Button,
  Tabs,
  Badge,
  StatusBadge,
  Modal,
  DataTable,
  DataTableColumn,
  ToastMessage,
} from '../ui/AdminUI';
import {
  CheckCircle2,
  XCircle,
  UserCheck,
  UserX,
  UserPlus,
  Activity,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';

interface AdminAccountManagementProps {
  onToast: (t: Omit<ToastMessage, 'id'>) => void;
}

export const AdminAccountManagement: React.FC<AdminAccountManagementProps> = ({ onToast }) => {
  const { authToken, currentUser, refreshAdminCounters, navigateToAdminActivity } = useApp();
  const [subTab, setSubTab] = useState<'pending' | 'guru' | 'siswa'>('pending');
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [data, setData] = useState<{
    pendingTeachers: AdminAccountRecord[];
    teachers: AdminAccountRecord[];
    students: AdminAccountRecord[];
  }>({
    pendingTeachers: [],
    teachers: [],
    students: [],
  });
  const [adminClasses, setAdminClasses] = useState<AdminClassRecord[]>([]);

  // Modals
  const [rejectTarget, setRejectTarget] = useState<AdminAccountRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [statusModalTarget, setStatusModalTarget] = useState<{
    account: AdminAccountRecord;
    nextStatus: 'aktif' | 'nonaktif';
  } | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Add Student Modal
  const [showAddStudentModal, setShowAddStudentModal] = useState(false);
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentUsername, setNewStudentUsername] = useState('');
  const [newStudentPassword, setNewStudentPassword] = useState('');
  const [newStudentKelasId, setNewStudentKelasId] = useState('');
  const [createNewClassInline, setCreateNewClassInline] = useState(false);
  const [inlineClassName, setInlineClassName] = useState('');
  const [inlineClassCode, setInlineClassCode] = useState('');

  // Add Teacher Modal
  const [showAddTeacherModal, setShowAddTeacherModal] = useState(false);
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newTeacherUsername, setNewTeacherUsername] = useState('');
  const [newTeacherEmail, setNewTeacherEmail] = useState('');
  const [newTeacherPassword, setNewTeacherPassword] = useState('');
  const [newTeacherActive, setNewTeacherActive] = useState(true);

  // Delete Account Modal
  const [deleteTarget, setDeleteTarget] = useState<AdminAccountRecord | null>(null);

  const loadAccounts = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [res, clsList] = await Promise.all([
        fetchAdminAccounts(authToken),
        fetchAdminClasses(authToken).catch(() => [] as AdminClassRecord[]),
      ]);
      setData(res);
      setAdminClasses(clsList);
      if (clsList.length > 0 && !newStudentKelasId) {
        setNewStudentKelasId(clsList[0].id);
      }
      if (clsList.length === 0) {
        setCreateNewClassInline(true);
      }
    } catch (err: any) {
      if (!silent) {
        onToast({
          type: 'error',
          title: 'Gagal memuat daftar akun',
          description: err?.message || 'Silakan coba lagi.',
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadAccounts();
    const timer = window.setInterval(() => {
      void loadAccounts(true);
    }, 15000);
    const onFocus = () => {
      void loadAccounts(true);
      void refreshAdminCounters();
    };
    window.addEventListener('focus', onFocus);

    if (!isSupabaseConfigured) {
      return () => {
        window.clearInterval(timer);
        window.removeEventListener('focus', onFocus);
      };
    }

    const ch = supabase
      .channel('admin_accounts_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, () => {
        void loadAccounts(true);
        void refreshAdminCounters();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kelas' }, () => {
        void loadAccounts(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'siswa' }, () => {
        void loadAccounts(true);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
        void loadAccounts(true);
        void refreshAdminCounters();
      })
      .subscribe();
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      void supabase.removeChannel(ch);
    };
  }, [loadAccounts]);

  const handleOpenAddStudentModal = () => {
    setNewStudentName('');
    setNewStudentUsername('');
    setNewStudentPassword('');
    setInlineClassName('');
    setInlineClassCode('');
    if (adminClasses.length > 0) {
      setNewStudentKelasId(adminClasses[0].id);
      setCreateNewClassInline(false);
    } else {
      setNewStudentKelasId('');
      setCreateNewClassInline(true);
    }
    setShowAddStudentModal(true);
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentName.trim() || !newStudentUsername.trim() || !newStudentPassword) {
      onToast({
        type: 'warning',
        title: 'Data belum lengkap',
        description: 'Nama lengkap, username, dan kata sandi siswa wajib diisi.',
      });
      return;
    }

    if (!createNewClassInline && !newStudentKelasId) {
      onToast({
        type: 'warning',
        title: 'Pilih kelas',
        description: 'Pilih ruang kelas tujuan atau buat ruang kelas baru.',
      });
      return;
    }

    if (createNewClassInline && !inlineClassName.trim()) {
      onToast({
        type: 'warning',
        title: 'Nama kelas wajib diisi',
        description: 'Masukkan nama ruang kelas baru untuk menempatkan siswa.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const created = await adminCreateStudentAccount(authToken, {
        name: newStudentName.trim(),
        username: newStudentUsername.trim(),
        password: newStudentPassword,
        kelasId: createNewClassInline ? undefined : newStudentKelasId,
        newClassName: createNewClassInline ? inlineClassName.trim() : undefined,
        newClassCode: createNewClassInline && inlineClassCode.trim() ? inlineClassCode.trim().toUpperCase() : undefined,
      });
      onToast({
        type: 'success',
        title: 'Akun Siswa Tercatat di Supabase',
        description: `Siswa ${created.name} (@${created.username}) aktif dan langsung dapat login.`,
      });
      setShowAddStudentModal(false);
      setSubTab('siswa');
      await Promise.all([loadAccounts(), refreshAdminCounters()]);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Gagal menambahkan siswa',
        description: err?.message || 'Tidak dapat menyimpan akun siswa ke Supabase.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenAddTeacherModal = () => {
    setNewTeacherName('');
    setNewTeacherUsername('');
    setNewTeacherEmail('');
    setNewTeacherPassword('');
    setNewTeacherActive(true);
    setShowAddTeacherModal(true);
  };

  const handleCreateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeacherName.trim() || !newTeacherUsername.trim() || !newTeacherPassword) {
      onToast({
        type: 'warning',
        title: 'Data belum lengkap',
        description: 'Nama lengkap, username, dan kata sandi guru wajib diisi.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const created = await adminCreateTeacherAccount(authToken, {
        name: newTeacherName.trim(),
        username: newTeacherUsername.trim(),
        email: newTeacherEmail.trim() || undefined,
        password: newTeacherPassword,
        isActive: newTeacherActive,
      });
      onToast({
        type: 'success',
        title: 'Akun Guru Berhasil Ditambahkan',
        description: `Guru ${created.nama} (@${created.username}) tersimpan di Supabase.`,
      });
      setShowAddTeacherModal(false);
      setSubTab(newTeacherActive ? 'guru' : 'pending');
      await Promise.all([loadAccounts(), refreshAdminCounters()]);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Gagal menambahkan guru',
        description: err?.message || 'Tidak dapat menyimpan akun guru ke Supabase.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await adminDeleteAccount(authToken, deleteTarget.id);
      onToast({
        type: 'success',
        title: 'Akun Dihapus',
        description: `Akun ${deleteTarget.nama} (@${deleteTarget.username}) telah dihapus.`,
      });
      setDeleteTarget(null);
      await Promise.all([loadAccounts(), refreshAdminCounters()]);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Gagal menghapus akun',
        description: err?.message || 'Tidak dapat menghapus akun.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async (teacher: AdminAccountRecord) => {
    setSubmitting(true);
    try {
      await adminVerifyTeacher(authToken, teacher.id);
      onToast({
        type: 'success',
        title: 'Guru Berhasil Diverifikasi',
        description: `Akun ${teacher.nama} kini berstatus Aktif dan tercatat di log aktivitas.`,
      });
      await Promise.all([loadAccounts(), refreshAdminCounters()]);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Verifikasi gagal',
        description: err?.message || 'Tidak dapat memverifikasi akun.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      onToast({
        type: 'warning',
        title: 'Alasan wajib diisi',
        description: 'Tuliskan alasan penolakan pendaftaran guru.',
      });
      return;
    }
    setSubmitting(true);
    try {
      await adminRejectTeacher(authToken, rejectTarget.id, rejectReason.trim());
      onToast({
        type: 'info',
        title: 'Pendaftaran Guru Ditolak',
        description: `Akun ${rejectTarget.nama} ditolak dengan alasan tercatat.`,
      });
      setRejectTarget(null);
      setRejectReason('');
      await Promise.all([loadAccounts(), refreshAdminCounters()]);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Gagal menolak pendaftaran',
        description: err?.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModalTarget) return;
    const { account, nextStatus } = statusModalTarget;
    setSubmitting(true);
    try {
      await adminChangeUserStatus(authToken, account.id, nextStatus, statusReason.trim() || undefined);
      onToast({
        type: 'success',
        title: `Akun ${nextStatus === 'aktif' ? 'Diaktifkan' : 'Dinonaktifkan'}`,
        description: `Status akun ${account.nama} kini ${nextStatus.toUpperCase()}.`,
      });
      setStatusModalTarget(null);
      setStatusReason('');
      await Promise.all([loadAccounts(), refreshAdminCounters()]);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Gagal mengubah status',
        description: err?.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const activeRows = useMemo(() => {
    const base =
      subTab === 'pending'
        ? data.pendingTeachers
        : subTab === 'guru'
        ? data.teachers
        : data.students;
    if (statusFilter === 'all' || subTab === 'pending') return base;
    return base.filter(r => r.status === statusFilter);
  }, [data, subTab, statusFilter]);

  const columns: DataTableColumn<AdminAccountRecord>[] = [
    {
      key: 'nama',
      header: 'Pengguna',
      sortable: true,
      sortValue: r => r.nama,
      render: row => (
        <div className="space-y-0.5 min-w-[180px]">
          <div className="font-bold text-[var(--text-primary)] font-display">{row.nama}</div>
          <div className="text-[11px] font-mono-code text-[var(--text-muted)]">
            @{row.username} {row.email ? `· ${row.email}` : ''}
          </div>
          {row.alasan_status && (
            <div className="text-[10px] text-red-600 dark:text-red-400">
              Catatan: {row.alasan_status}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'info',
      header: subTab === 'siswa' ? 'Kelas' : 'Instansi / NIP',
      sortable: true,
      sortValue: r => (subTab === 'siswa' ? r.className || '' : r.sekolah || ''),
      render: row =>
        subTab === 'siswa' ? (
          <div className="space-y-0.5">
            <div className="font-semibold text-[var(--text-primary)]">{row.className || '-'}</div>
            {row.classCode && (
              <Badge mono>{row.classCode}</Badge>
            )}
          </div>
        ) : (
          <div className="text-xs text-[var(--text-secondary)]">
            <div>{row.sekolah || 'Belum diisi'}</div>
            {row.nip_nuptk && (
              <div className="font-mono-code text-[11px] text-[var(--text-muted)]">
                NIP/NUPTK: {row.nip_nuptk}
              </div>
            )}
          </div>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      sortValue: r => r.status,
      render: row => <StatusBadge status={row.status} />,
    },
    {
      key: 'created_at',
      header: 'Terdaftar',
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
    {
      key: 'actions',
      header: 'Tindakan',
      align: 'right',
      render: row => (
        <div className="flex items-center justify-end gap-1.5 flex-wrap">
          <Button
            variant="ghost"
            size="sm"
            icon={<Activity className="w-3.5 h-3.5" />}
            onClick={(e) => {
              e.stopPropagation();
              navigateToAdminActivity({ id: row.id, name: row.nama });
            }}
            title="Lihat riwayat aktivitas pengguna ini"
          >
            Aktivitas
          </Button>

          {row.status === 'menunggu' && row.role === 'guru' ? (
            <>
              <Button
                variant="primary"
                size="sm"
                loading={submitting}
                icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                onClick={() => void handleVerify(row)}
              >
                Verifikasi
              </Button>
              <Button
                variant="danger"
                size="sm"
                icon={<XCircle className="w-3.5 h-3.5" />}
                onClick={() => {
                  setRejectTarget(row);
                  setRejectReason('');
                }}
              >
                Tolak
              </Button>
            </>
          ) : (
            row.id !== currentUser?.id && (
              row.status === 'aktif' ? (
                <Button
                  variant="amber"
                  size="sm"
                  icon={<UserX className="w-3.5 h-3.5" />}
                  onClick={() => {
                    setStatusModalTarget({ account: row, nextStatus: 'nonaktif' });
                    setStatusReason('');
                  }}
                >
                  Nonaktifkan
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<UserCheck className="w-3.5 h-3.5 text-[#5B9A0E] dark:text-[var(--accent-lime)]" />}
                  onClick={() => {
                    setStatusModalTarget({ account: row, nextStatus: 'aktif' });
                    setStatusReason('');
                  }}
                >
                  Aktifkan
                </Button>
              )
            )
          )}
          {row.id !== currentUser?.id && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Trash2 className="w-3.5 h-3.5 text-red-500" />}
              onClick={() => setDeleteTarget(row)}
              title="Hapus akun ini"
            >
              Hapus
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-extrabold text-[var(--text-primary)] font-display">
            Manajemen Akun Platform
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Verifikasi pendaftar guru baru, kelola status aktif guru &amp; siswa, dan telusuri aktivitas per akun.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            activeKey={subTab}
            onChange={key => {
              setSubTab(key);
              setStatusFilter('all');
            }}
            items={[
              { key: 'pending', label: 'Pendaftar Guru', count: data.pendingTeachers.length },
              { key: 'guru', label: 'Guru', count: data.teachers.length },
              { key: 'siswa', label: 'Siswa', count: data.students.length },
            ]}
          />
          <Button
            variant="primary"
            size="sm"
            icon={<UserPlus className="w-3.5 h-3.5" />}
            onClick={handleOpenAddTeacherModal}
          >
            Tambah Akun Guru
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<UserPlus className="w-3.5 h-3.5" />}
            onClick={handleOpenAddStudentModal}
          >
            Tambah Akun Siswa
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={loading}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => {
              void loadAccounts();
              void refreshAdminCounters();
            }}
          >
            Muat Ulang
          </Button>
        </div>
      </div>

      <DataTable
        data={activeRows}
        columns={columns}
        rowKey={r => r.id}
        searchPlaceholder="Cari nama, username, email, atau sekolah..."
        searchPredicate={(r, q) =>
          r.nama.toLowerCase().includes(q) ||
          r.username.toLowerCase().includes(q) ||
          (r.email || '').toLowerCase().includes(q) ||
          (r.sekolah || '').toLowerCase().includes(q) ||
          (r.className || '').toLowerCase().includes(q)
        }
        filterSlot={
          subTab !== 'pending' && (
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
            >
              <option value="all">Semua Status</option>
              <option value="aktif">Aktif</option>
              <option value="menunggu">Menunggu</option>
              <option value="ditolak">Ditolak</option>
              <option value="nonaktif">Nonaktif</option>
            </select>
          )
        }
        emptyTitle={
          subTab === 'pending'
            ? 'Tidak ada pendaftar guru menunggu'
            : 'Belum ada akun pada kategori ini'
        }
        emptyDescription={
          subTab === 'pending'
            ? 'Seluruh pendaftar guru sudah diverifikasi atau belum ada pendaftaran baru.'
            : 'Coba ubah kata kunci pencarian atau filter status.'
        }
      />

      {/* Reject Teacher Modal */}
      <Modal
        isOpen={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Tolak Pendaftaran Guru"
        subtitle={rejectTarget ? `Akun: ${rejectTarget.nama} (@${rejectTarget.username})` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>
              Batal
            </Button>
            <Button
              variant="danger"
              loading={submitting}
              onClick={handleConfirmReject as any}
            >
              Konfirmasi Tolak
            </Button>
          </>
        }
      >
        <form onSubmit={handleConfirmReject} className="space-y-3">
          <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/25 text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Tindakan ini mengubah status akun menjadi <strong>Ditolak</strong> dan mencatat alasan ke log audit platform.
            </span>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
              Alasan Penolakan (Wajib)
            </label>
            <textarea
              required
              rows={3}
              value={rejectReason}
              onChange={e => setRejectReason(e.target.value)}
              placeholder="Contoh: Dokumen verifikasi pendidik tidak terbaca / NIP tidak sesuai..."
              className="w-full p-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-red-500"
            />
          </div>
        </form>
      </Modal>

      {/* Change Status Modal */}
      <Modal
        isOpen={Boolean(statusModalTarget)}
        onClose={() => setStatusModalTarget(null)}
        title={
          statusModalTarget?.nextStatus === 'nonaktif'
            ? 'Nonaktifkan Akun Pengguna'
            : 'Aktifkan Kembali Akun'
        }
        subtitle={
          statusModalTarget
            ? `${statusModalTarget.account.nama} (@${statusModalTarget.account.username})`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setStatusModalTarget(null)}>
              Batal
            </Button>
            <Button
              variant={statusModalTarget?.nextStatus === 'nonaktif' ? 'danger' : 'primary'}
              loading={submitting}
              onClick={handleConfirmStatusChange as any}
            >
              {statusModalTarget?.nextStatus === 'nonaktif'
                ? 'Nonaktifkan Akun'
                : 'Aktifkan Akun'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleConfirmStatusChange} className="space-y-3">
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {statusModalTarget?.nextStatus === 'nonaktif'
              ? 'Pengguna yang dinonaktifkan akan langsung terputus sesinya dan tidak dapat masuk hingga diaktifkan kembali.'
              : 'Pengguna akan mendapatkan kembali akses masuk ke portal sesuai perannya.'}
          </p>
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
              Catatan / Alasan (Opsional)
            </label>
            <input
              type="text"
              value={statusReason}
              onChange={e => setStatusReason(e.target.value)}
              placeholder="Tuliskan alasan perubahan status akun..."
              className="w-full p-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
            />
          </div>
        </form>
      </Modal>

      {/* Add Student Modal */}
      <Modal
        isOpen={showAddStudentModal}
        onClose={() => setShowAddStudentModal(false)}
        title="Tambah Akun Siswa"
        subtitle="Akun langsung tercatat di Supabase dan otomatis aktif untuk login siswa."
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowAddStudentModal(false)}>
              Batal
            </Button>
            <Button
              variant="primary"
              loading={submitting}
              icon={<UserPlus className="w-3.5 h-3.5" />}
              onClick={handleCreateStudent as any}
            >
              Simpan &amp; Aktifkan Siswa
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateStudent} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Nama Lengkap Siswa
            </label>
            <input
              type="text"
              required
              value={newStudentName}
              onChange={e => setNewStudentName(e.target.value)}
              placeholder="Contoh: Nadia Putri Lestari"
              className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Username Login Siswa
              </label>
              <input
                type="text"
                required
                value={newStudentUsername}
                onChange={e => setNewStudentUsername(e.target.value)}
                placeholder="Contoh: nadia.x1"
                className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs font-mono-code text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Password Awal
              </label>
              <input
                type="password"
                required
                value={newStudentPassword}
                onChange={e => setNewStudentPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs font-mono-code text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Penempatan Kelas
              </label>
              {adminClasses.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCreateNewClassInline(prev => !prev)}
                  className="text-[11px] font-semibold text-[#5B9A0E] dark:text-[var(--accent-lime)] hover:underline cursor-pointer"
                >
                  {createNewClassInline ? 'Pilih Kelas yang Ada' : '+ Buat Kelas Baru'}
                </button>
              )}
            </div>

            {createNewClassInline ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-2xl bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)]">
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Nama Kelas Baru</label>
                  <input
                    type="text"
                    required={createNewClassInline}
                    value={inlineClassName}
                    onChange={e => setInlineClassName(e.target.value)}
                    placeholder="Contoh: X-A (Fase E)"
                    className="w-full p-2 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">Kode Kelas (Opsional)</label>
                  <input
                    type="text"
                    value={inlineClassCode}
                    onChange={e => setInlineClassCode(e.target.value.toUpperCase())}
                    placeholder="Otomatis jika kosong"
                    className="w-full p-2 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-xl text-xs font-mono-code uppercase text-[var(--text-primary)] outline-none"
                  />
                </div>
              </div>
            ) : (
              <select
                value={newStudentKelasId}
                onChange={e => setNewStudentKelasId(e.target.value)}
                className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
              >
                {adminClasses.map(cls => (
                  <option key={cls.id} value={cls.id}>
                    {cls.nama} ({cls.kode_kelas}) — {cls.guru_nama}
                  </option>
                ))}
              </select>
            )}
          </div>
        </form>
      </Modal>

      {/* Add Teacher Modal */}
      <Modal
        isOpen={showAddTeacherModal}
        onClose={() => setShowAddTeacherModal(false)}
        title="Tambah Akun Guru"
        subtitle="Akun guru tersimpan langsung di Supabase dan dapat langsung digunakan untuk login."
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowAddTeacherModal(false)}>
              Batal
            </Button>
            <Button
              variant="primary"
              loading={submitting}
              icon={<UserPlus className="w-3.5 h-3.5" />}
              onClick={handleCreateTeacher as any}
            >
              Simpan Akun Guru
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateTeacher} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Nama Lengkap Guru
            </label>
            <input
              type="text"
              required
              value={newTeacherName}
              onChange={e => setNewTeacherName(e.target.value)}
              placeholder="Contoh: Ibu Siti Rahmawati, S.Pd."
              className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Username Login Guru
              </label>
              <input
                type="text"
                required
                value={newTeacherUsername}
                onChange={e => setNewTeacherUsername(e.target.value)}
                placeholder="Contoh: siti.guru"
                className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs font-mono-code text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
                Password Awal
              </label>
              <input
                type="password"
                required
                value={newTeacherPassword}
                onChange={e => setNewTeacherPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs font-mono-code text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1">
              Email Guru (Opsional)
            </label>
            <input
              type="email"
              value={newTeacherEmail}
              onChange={e => setNewTeacherEmail(e.target.value)}
              placeholder="Contoh: siti@sekolah.sch.id"
              className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={newTeacherActive}
              onChange={e => setNewTeacherActive(e.target.checked)}
              className="w-4 h-4 accent-lime-500"
            />
            <span>Aktifkan akun guru secara langsung (siap login)</span>
          </label>
        </form>
      </Modal>

      {/* Delete Account Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Hapus Akun Pengguna?"
        subtitle={deleteTarget ? `${deleteTarget.nama} (@${deleteTarget.username})` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              Batal
            </Button>
            <Button
              variant="danger"
              loading={submitting}
              onClick={() => void handleConfirmDeleteAccount()}
            >
              Hapus Permanen
            </Button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Akun <strong className="text-[var(--text-primary)]">{deleteTarget?.nama}</strong> akan dihapus permanen dari database dan tidak dapat masuk kembali.
        </p>
      </Modal>
    </div>
  );
};
