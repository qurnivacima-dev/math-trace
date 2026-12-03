import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import {
  fetchSecurityEventsAndRules,
  adminUpdateSecurityEventStatus,
  adminUpdateDetectionRule,
  adminRunSecurityScan,
  adminChangeUserStatus,
  SecurityEventItem,
  DetectionRuleItem,
} from '../../lib/api';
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
  ShieldAlert,
  Settings,
  RefreshCw,
  SearchCode,
  CheckCircle2,
  Eye,
  Ban,
  Activity,
  Save,
} from 'lucide-react';

interface AdminSuspiciousLogPanelProps {
  onToast: (t: Omit<ToastMessage, 'id'>) => void;
}

export const AdminSuspiciousLogPanel: React.FC<AdminSuspiciousLogPanelProps> = ({ onToast }) => {
  const { authToken, refreshAdminCounters, navigateToAdminActivity } = useApp();
  const [subTab, setSubTab] = useState<'events' | 'rules'>('events');
  const [events, setEvents] = useState<SecurityEventItem[]>([]);
  const [rules, setRules] = useState<DetectionRuleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);

  const [severityFilter, setSeverityFilter] = useState<'all' | 'Rendah' | 'Sedang' | 'Tinggi'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Baru' | 'Ditinjau' | 'Selesai' | 'Diabaikan'>('all');

  // Detail JSON & Status Note Modal
  const [detailEvent, setDetailEvent] = useState<SecurityEventItem | null>(null);
  const [statusActionModal, setStatusActionModal] = useState<{
    event: SecurityEventItem;
    nextStatus: 'Ditinjau' | 'Selesai' | 'Diabaikan';
  } | null>(null);
  const [adminNote, setAdminNote] = useState('');

  // Deactivate Related User Modal
  const [deactivateTarget, setDeactivateTarget] = useState<SecurityEventItem | null>(null);
  const [deactivateReason, setDeactivateReason] = useState('');
  const [busy, setBusy] = useState(false);

  // Rule Editing local drafts
  const [ruleDrafts, setRuleDrafts] = useState<Record<string, DetectionRuleItem>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchSecurityEventsAndRules(authToken);
      setEvents(res.events);
      setRules(res.rules);
      const map: Record<string, DetectionRuleItem> = {};
      res.rules.forEach(r => {
        map[r.id] = { ...r };
      });
      setRuleDrafts(map);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Gagal memuat log mencurigakan',
        description: err?.message,
      });
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRunScan = async () => {
    setScanning(true);
    try {
      const count = await adminRunSecurityScan(authToken);
      onToast({
        type: count > 0 ? 'warning' : 'success',
        title: 'Pemindaian Keamanan Selesai',
        description:
          count > 0
            ? `Ditemukan ${count} peristiwa mencurigakan baru.`
            : 'Tidak ada anomali baru yang melewati ambang aturan deteksi.',
      });
      await Promise.all([loadData(), refreshAdminCounters()]);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Pemindaian gagal',
        description: err?.message,
      });
    } finally {
      setScanning(false);
    }
  };

  const handleSubmitStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusActionModal) return;
    setBusy(true);
    try {
      await adminUpdateSecurityEventStatus(
        authToken,
        statusActionModal.event.id,
        statusActionModal.nextStatus,
        adminNote.trim() || undefined
      );
      onToast({
        type: 'success',
        title: 'Status Peristiwa Diperbarui',
        description: `Peristiwa ditandai sebagai ${statusActionModal.nextStatus}.`,
      });
      setStatusActionModal(null);
      setAdminNote('');
      await Promise.all([loadData(), refreshAdminCounters()]);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Gagal memperbarui status',
        description: err?.message,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deactivateTarget?.pengguna_id) return;
    setBusy(true);
    try {
      const reason =
        deactivateReason.trim() ||
        `Dinonaktifkan terkait peristiwa keamanan: ${deactivateTarget.jenis}`;
      await adminChangeUserStatus(authToken, deactivateTarget.pengguna_id, 'nonaktif', reason);
      await adminUpdateSecurityEventStatus(
        authToken,
        deactivateTarget.id,
        'Selesai',
        `Akun terkait dinonaktifkan: ${reason}`
      );
      onToast({
        type: 'warning',
        title: 'Akun Terkait Dinonaktifkan',
        description: `Akun ${deactivateTarget.pengguna_nama || ''} telah dinonaktifkan dan peristiwa ditandai Selesai.`,
      });
      setDeactivateTarget(null);
      setDeactivateReason('');
      await Promise.all([loadData(), refreshAdminCounters()]);
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Gagal menonaktifkan akun',
        description: err?.message,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRule = async (ruleId: string) => {
    const draft = ruleDrafts[ruleId];
    if (!draft) return;
    setBusy(true);
    try {
      await adminUpdateDetectionRule(authToken, ruleId, {
        aktif: draft.aktif,
        ambang_nilai: Number(draft.ambang_nilai) || 1,
        jendela_menit: Number(draft.jendela_menit) || 5,
      });
      onToast({
        type: 'success',
        title: 'Aturan Deteksi Disimpan',
        description: `Konfigurasi "${draft.nama}" berhasil diperbarui.`,
      });
      await loadData();
    } catch (err: any) {
      onToast({
        type: 'error',
        title: 'Gagal menyimpan aturan',
        description: err?.message,
      });
    } finally {
      setBusy(false);
    }
  };

  const filteredEvents = useMemo(() => {
    return events.filter(ev => {
      if (severityFilter !== 'all' && ev.keparahan !== severityFilter) return false;
      if (statusFilter !== 'all' && ev.status !== statusFilter) return false;
      return true;
    });
  }, [events, severityFilter, statusFilter]);

  const newCount = events.filter(e => e.status === 'Baru').length;

  const columns: DataTableColumn<SecurityEventItem>[] = [
    {
      key: 'waktu',
      header: 'Waktu',
      sortable: true,
      sortValue: r => new Date(r.waktu).getTime(),
      render: row => (
        <div className="font-mono-code text-[11px] tabular-nums whitespace-nowrap">
          <div className="font-semibold text-[var(--text-primary)]">
            {new Date(row.waktu).toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </div>
          <div className="text-[10px] text-[var(--text-muted)]">
            {new Date(row.waktu).toLocaleDateString('id-ID')}
          </div>
        </div>
      ),
    },
    {
      key: 'keparahan',
      header: 'Keparahan',
      sortable: true,
      sortValue: r => (r.keparahan === 'Tinggi' ? 3 : r.keparahan === 'Sedang' ? 2 : 1),
      render: row => <StatusBadge status={row.keparahan} />,
    },
    {
      key: 'jenis',
      header: 'Jenis & Pengguna',
      sortable: true,
      sortValue: r => r.jenis,
      render: row => (
        <div className="space-y-1">
          <Badge mono>{row.jenis}</Badge>
          {row.pengguna_nama && (
            <div>
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  navigateToAdminActivity({
                    id: row.pengguna_id || undefined,
                    name: row.pengguna_nama!,
                  });
                }}
                className="text-xs font-semibold text-[#5B9A0E] dark:text-[var(--accent-lime)] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Activity className="w-3 h-3" />
                <span>{row.pengguna_nama}</span>
              </button>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'ringkasan',
      header: 'Ringkasan',
      render: row => (
        <div className="max-w-sm space-y-1">
          <p className="text-xs text-[var(--text-primary)] leading-relaxed">{row.ringkasan}</p>
          {row.catatan_admin && (
            <p className="text-[11px] text-[var(--text-muted)]">
              Catatan Admin: {row.catatan_admin}
            </p>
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
      key: 'actions',
      header: 'Tindakan',
      align: 'right',
      render: row => (
        <div className="flex items-center justify-end gap-1.5 flex-wrap">
          <Button
            variant="ghost"
            size="sm"
            icon={<Eye className="w-3.5 h-3.5" />}
            onClick={() => setDetailEvent(row)}
          >
            JSON
          </Button>
          {row.status === 'Baru' && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setStatusActionModal({ event: row, nextStatus: 'Ditinjau' });
                setAdminNote('');
              }}
            >
              Tandai Ditinjau
            </Button>
          )}
          {row.status !== 'Selesai' && (
            <Button
              variant="primary"
              size="sm"
              icon={<CheckCircle2 className="w-3.5 h-3.5" />}
              onClick={() => {
                setStatusActionModal({ event: row, nextStatus: 'Selesai' });
                setAdminNote('');
              }}
            >
              Selesai
            </Button>
          )}
          {row.status !== 'Diabaikan' && row.status !== 'Selesai' && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setStatusActionModal({ event: row, nextStatus: 'Diabaikan' });
                setAdminNote('');
              }}
            >
              Abaikan
            </Button>
          )}
          {row.pengguna_id && (
            <Button
              variant="danger"
              size="sm"
              icon={<Ban className="w-3.5 h-3.5" />}
              onClick={() => {
                setDeactivateTarget(row);
                setDeactivateReason('');
              }}
            >
              Nonaktifkan Akun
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
            Log Mencurigakan &amp; Deteksi Anomali
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Tinjau peringatan keamanan otomatis (brute force, multi-IP, ujian terlalu cepat, pola identik, akses ilegal) dan atur ambang deteksi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Tabs
            activeKey={subTab}
            onChange={setSubTab}
            items={[
              {
                key: 'events',
                label: 'Peristiwa Keamanan',
                count: newCount,
                icon: <ShieldAlert className="w-3.5 h-3.5" />,
              },
              {
                key: 'rules',
                label: 'Aturan Deteksi',
                count: rules.length,
                icon: <Settings className="w-3.5 h-3.5" />,
              },
            ]}
          />
          <Button
            variant="primary"
            size="sm"
            loading={scanning}
            icon={<SearchCode className="w-3.5 h-3.5" />}
            onClick={() => void handleRunScan()}
          >
            Pindai Sekarang
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={loading}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => void loadData()}
          />
        </div>
      </div>

      {subTab === 'events' ? (
        <DataTable
          data={filteredEvents}
          columns={columns}
          rowKey={r => r.id}
          searchPlaceholder="Cari jenis peristiwa, ringkasan, atau pengguna..."
          searchPredicate={(r, q) =>
            r.jenis.toLowerCase().includes(q) ||
            r.ringkasan.toLowerCase().includes(q) ||
            (r.pengguna_nama || '').toLowerCase().includes(q)
          }
          filterSlot={
            <>
              <select
                value={severityFilter}
                onChange={e => setSeverityFilter(e.target.value as any)}
                className="px-3 py-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none"
              >
                <option value="all">Semua Keparahan</option>
                <option value="Tinggi">Tinggi</option>
                <option value="Sedang">Sedang</option>
                <option value="Rendah">Rendah</option>
              </select>

              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none"
              >
                <option value="all">Semua Status</option>
                <option value="Baru">Baru</option>
                <option value="Ditinjau">Ditinjau</option>
                <option value="Selesai">Selesai</option>
                <option value="Diabaikan">Diabaikan</option>
              </select>
            </>
          }
          emptyTitle="Tidak ada peristiwa mencurigakan"
          emptyDescription="Sistem berada dalam kondisi aman atau belum ada peristiwa yang sesuai dengan filter."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rules.map(rule => {
            const draft = ruleDrafts[rule.id] || rule;
            return (
              <div
                key={rule.id}
                className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl p-5 shadow-xs flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-extrabold text-[var(--text-primary)] font-display">
                        {rule.nama}
                      </h3>
                      <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
                        {rule.id}
                      </span>
                    </div>
                    <StatusBadge status={rule.keparahan} />
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {rule.deskripsi}
                  </p>
                </div>

                <div className="pt-3 border-t border-[var(--border-subtle)] space-y-3">
                  <div className="grid grid-cols-3 gap-3 items-center text-xs">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.aktif}
                        onChange={e =>
                          setRuleDrafts(prev => ({
                            ...prev,
                            [rule.id]: { ...draft, aktif: e.target.checked },
                          }))
                        }
                        className="w-4 h-4 accent-[#5B9A0E]"
                      />
                      <span className="font-semibold text-[var(--text-primary)]">Aktif</span>
                    </label>

                    <div>
                      <span className="block text-[10px] font-mono-code text-[var(--text-muted)] mb-1">
                        Ambang
                      </span>
                      <input
                        type="number"
                        min={1}
                        value={draft.ambang_nilai}
                        onChange={e =>
                          setRuleDrafts(prev => ({
                            ...prev,
                            [rule.id]: { ...draft, ambang_nilai: Number(e.target.value) },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl font-mono-code text-xs text-[var(--text-primary)]"
                      />
                    </div>

                    <div>
                      <span className="block text-[10px] font-mono-code text-[var(--text-muted)] mb-1">
                        Jendela (mnt)
                      </span>
                      <input
                        type="number"
                        min={1}
                        value={draft.jendela_menit}
                        onChange={e =>
                          setRuleDrafts(prev => ({
                            ...prev,
                            [rule.id]: { ...draft, jendela_menit: Number(e.target.value) },
                          }))
                        }
                        className="w-full px-2.5 py-1.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl font-mono-code text-xs text-[var(--text-primary)]"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={busy}
                      icon={<Save className="w-3.5 h-3.5" />}
                      onClick={() => void handleSaveRule(rule.id)}
                    >
                      Simpan Aturan
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail JSON Modal */}
      <Modal
        isOpen={Boolean(detailEvent)}
        onClose={() => setDetailEvent(null)}
        title="Rincian Teknis Peristiwa Keamanan"
        subtitle={detailEvent ? `${detailEvent.jenis} · ${new Date(detailEvent.waktu).toLocaleString('id-ID')}` : undefined}
        size="lg"
        footer={
          <Button variant="secondary" onClick={() => setDetailEvent(null)}>
            Tutup
          </Button>
        }
      >
        {detailEvent && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <StatusBadge status={detailEvent.keparahan} />
              <StatusBadge status={detailEvent.status} />
            </div>
            <p className="text-[var(--text-primary)] leading-relaxed">{detailEvent.ringkasan}</p>
            <pre className="p-4 rounded-2xl bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] font-mono-code text-[11px] overflow-x-auto text-[var(--text-primary)]">
              {JSON.stringify(detailEvent.detail || {}, null, 2)}
            </pre>
          </div>
        )}
      </Modal>

      {/* Update Status Note Modal */}
      <Modal
        isOpen={Boolean(statusActionModal)}
        onClose={() => setStatusActionModal(null)}
        title={`Tandai Peristiwa sebagai ${statusActionModal?.nextStatus || ''}`}
        subtitle={statusActionModal?.event.ringkasan}
        footer={
          <>
            <Button variant="secondary" onClick={() => setStatusActionModal(null)}>
              Batal
            </Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={handleSubmitStatusUpdate as any}
            >
              Simpan Status
            </Button>
          </>
        }
      >
        <form onSubmit={handleSubmitStatusUpdate} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
              Catatan Peninjauan Admin
            </label>
            <textarea
              rows={3}
              value={adminNote}
              onChange={e => setAdminNote(e.target.value)}
              placeholder="Tuliskan hasil verifikasi atau tindak lanjut admin..."
              className="w-full p-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)]"
            />
          </div>
        </form>
      </Modal>

      {/* Deactivate Related Account Confirmation Modal */}
      <Modal
        isOpen={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        title="Konfirmasi Nonaktifkan Akun Terkait"
        subtitle={
          deactivateTarget
            ? `Pengguna: ${deactivateTarget.pengguna_nama || deactivateTarget.pengguna_id}`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeactivateTarget(null)}>
              Batal
            </Button>
            <Button variant="danger" loading={busy} onClick={handleDeactivateUser as any}>
              Nonaktifkan Akun Sekarang
            </Button>
          </>
        }
      >
        <form onSubmit={handleDeactivateUser} className="space-y-3">
          <p className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/25 p-3.5 rounded-2xl leading-relaxed">
            Akun pengguna terkait akan segera dinonaktifkan, sesi aktif diputus, dan peristiwa keamanan akan ditandai <strong>Selesai</strong>.
          </p>
          <div>
            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
              Alasan Penonaktifan
            </label>
            <input
              type="text"
              required
              value={deactivateReason}
              onChange={e => setDeactivateReason(e.target.value)}
              placeholder="Contoh: Aktivitas login mencurigakan terkonfirmasi..."
              className="w-full p-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] outline-none focus:border-red-500"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
