import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { ClassRoom, StudentAccount } from '../types';
import {
  Copy,
  Check,
  Download,
  Upload,
  Users,
  RotateCcw,
  Edit2,
  Trash2,
  X,
  UserPlus,
  Search,
  Activity,
  Award,
  School,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

export const ClassManagement: React.FC<{ defaultSubTab?: 'classes' | 'students' }> = ({
  defaultSubTab = 'students',
}) => {
  const {
    classes,
    addClassRoom,
    toggleActiveClass,
    updateClassName,
    deleteClassRoom,
    submissions,
    auditLogs,
    resetToDefaults,
    studentsList,
    addStudentAccount,
    updateStudentAccount,
    deleteStudentAccount,
  } = useApp();

  const [activeSubTab, setActiveSubTab] = useState<'classes' | 'students'>(defaultSubTab);

  // Class states
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newGrade, setNewGrade] = useState('Kelas X SMA / Fase E');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [editingClassCode, setEditingClassCode] = useState<string | null>(null);
  const [editingNameValue, setEditingNameValue] = useState<string>('');
  const [inspectingClass, setInspectingClass] = useState<ClassRoom | null>(null);

  // Student management states
  const [studentSearch, setStudentSearch] = useState('');
  const [studentClassFilter, setStudentClassFilter] = useState('all');
  const [stName, setStName] = useState('');
  const [stUsername, setStUsername] = useState('');
  const [stPassword, setStPassword] = useState('');
  const [stClassCode, setStClassCode] = useState(classes[0]?.code || '12345E');
  const [editingStudent, setEditingStudent] = useState<StudentAccount | null>(null);
  const [editStName, setEditStName] = useState('');
  const [editStUsername, setEditStUsername] = useState('');
  const [editStClassCode, setEditStClassCode] = useState('');
  const [editStStatus, setEditStStatus] = useState<'active' | 'inactive'>('active');
  const [editStPassword, setEditStPassword] = useState('');
  const [historyStudent, setHistoryStudent] = useState<StudentAccount | null>(null);
  const [isAddingStudent, setIsAddingStudent] = useState(false);

  // Toast & Confirm Modal
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  useEffect(() => {
    if (classes.length > 0 && !classes.some(c => c.code === stClassCode)) {
      setStClassCode(classes[0].code);
    }
  }, [classes, stClassCode]);

  const getMergedClassStudents = (cls: ClassRoom) => {
    const codeUpper = cls.code.toUpperCase();
    const accountIds = new Set(studentsList.map(s => s.id));
    const fromAccounts = studentsList
      .filter(st => (st.classCode || '').toUpperCase() === codeUpper)
      .map(st => ({
        id: st.id,
        name: st.name,
        username: st.username,
        status: st.status,
        joinedAt: st.createdAt || new Date().toISOString(),
      }));

    const fromClass = (cls.students || [])
      .filter(st => {
        if (!st) return false;
        if (st.id && accountIds.has(st.id)) return false;
        if (studentsList.length > 0 && st.id && st.id.startsWith('usr_')) return false;
        return true;
      })
      .map(st => ({
        id: st.id,
        name: st.name,
        username: undefined as string | undefined,
        status: 'active' as const,
        joinedAt: st.joinedAt || new Date().toISOString(),
      }));

    const merged: Array<{
      id: string;
      name: string;
      username?: string;
      status: 'active' | 'inactive';
      joinedAt: string;
    }> = [];
    const seenNames = new Set<string>();
    for (const item of [...fromAccounts, ...fromClass]) {
      const nameKey = item.name.trim().toLowerCase();
      if (nameKey && seenNames.has(nameKey)) continue;
      if (nameKey) seenNames.add(nameKey);
      merged.push(item);
    }
    return merged;
  };

  const liveInspectingClass = inspectingClass
    ? classes.find(c => c.code === inspectingClass.code) || inspectingClass
    : null;
  const liveInspectingStudents = liveInspectingClass
    ? getMergedClassStudents(liveInspectingClass)
    : [];

  const filteredStudents = useMemo(() => {
    return studentsList.filter(st => {
      const matchesClass = studentClassFilter === 'all' || st.classCode === studentClassFilter;
      const matchesSearch =
        !studentSearch ||
        st.name.toLowerCase().includes(studentSearch.toLowerCase()) ||
        st.username.toLowerCase().includes(studentSearch.toLowerCase()) ||
        (st.className || '').toLowerCase().includes(studentSearch.toLowerCase());
      return matchesClass && matchesSearch;
    });
  }, [studentsList, studentClassFilter, studentSearch]);

  // Class handlers
  const handleCreateClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCode.trim() || !newName.trim()) return;

    const classRoom: ClassRoom = {
      code: newCode.trim().toUpperCase(),
      name: newName.trim(),
      grade: newGrade,
      academicYear: '2025/2026',
      isActive: true,
      studentCount: 0,
      students: [],
    };

    addClassRoom(classRoom);
    setNewCode('');
    setNewName('');
    showToast(`Kelas ${classRoom.name} (${classRoom.code}) berhasil ditambahkan.`);
  };

  const generateRandomCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'MTH-';
    for (let i = 0; i < 4; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setNewCode(code);
  };

  const handleCopy = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2500);
  };

  const handleStartEdit = (cls: ClassRoom) => {
    setEditingClassCode(cls.code);
    setEditingNameValue(cls.name);
  };

  const handleSaveEdit = (code: string) => {
    if (editingNameValue.trim()) {
      updateClassName(code, editingNameValue.trim());
    }
    setEditingClassCode(null);
  };

  const handleDeleteClass = (cls: ClassRoom) => {
    setConfirmAction({
      title: 'Hapus Kelas',
      message: `Hapus kelas ${cls.name} (${cls.code})? Siswa dengan kode ini tidak akan dapat mengakses kelas lagi.`,
      onConfirm: () => {
        deleteClassRoom(cls.code);
        showToast(`Kelas ${cls.name} telah dihapus.`);
        setConfirmAction(null);
      },
    });
  };



  // Student CRUD handlers
  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAddingStudent) return;
    setIsAddingStudent(true);
    try {
      const res = await addStudentAccount({
        name: stName,
        username: stUsername,
        password: stPassword,
        classCode: stClassCode,
      });
      if (!res.success) {
        showToast(res.message || 'Gagal menambahkan akun siswa.', 'error');
        return;
      }
      showToast(`Akun siswa "${stName.trim()}" (@${stUsername.trim()}) tercatat di Supabase dan siap digunakan login.`);
      setStName('');
      setStUsername('');
      setStPassword('');
    } finally {
      setIsAddingStudent(false);
    }
  };

  const handleStartEditStudent = (st: StudentAccount) => {
    setEditingStudent(st);
    setEditStName(st.name);
    setEditStUsername(st.username);
    setEditStClassCode(st.classCode || classes[0]?.code || '12345E');
    setEditStStatus(st.status);
    setEditStPassword('');
  };

  const handleSaveEditStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    const res = await updateStudentAccount(editingStudent.id, {
      name: editStName,
      username: editStUsername,
      classCode: editStClassCode,
      status: editStStatus,
      newPassword: editStPassword || undefined,
    });
    if (!res.success) {
      showToast(res.message || 'Gagal memperbarui akun siswa.', 'error');
      return;
    }
    showToast(`Data akun siswa "${editStName}" berhasil diperbarui.`);
    setEditingStudent(null);
  };

  const handleDeleteStudent = (st: StudentAccount) => {
    setConfirmAction({
      title: 'Hapus Akun Siswa',
      message: `Hapus akun siswa "${st.name}" (@${st.username})? Siswa ini tidak lagi dapat masuk menggunakan akun tersebut.`,
      onConfirm: async () => {
        await deleteStudentAccount(st.id);
        showToast(`Akun siswa "${st.name}" berhasil dihapus.`);
        setConfirmAction(null);
      },
    });
  };

  const studentHistorySubmissions = useMemo(() => {
    if (!historyStudent) return [];
    return submissions.filter(
      s => s.studentName.toLowerCase() === historyStudent.name.toLowerCase()
    );
  }, [historyStudent, submissions]);

  const studentHistoryLogs = useMemo(() => {
    if (!historyStudent) return [];
    return auditLogs.filter(
      l =>
        l.actor.toLowerCase() === historyStudent.name.toLowerCase() ||
        l.actor.toLowerCase() === historyStudent.username.toLowerCase() ||
        l.details.toLowerCase().includes(historyStudent.name.toLowerCase())
    );
  }, [historyStudent, auditLogs]);

  return (
    <div className="space-y-8 animate-fadeIn pb-12 font-poppins">
      {/* Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center bg-[var(--bg-panel-muted)] p-1.5 rounded-2xl border border-[var(--border-subtle)] text-xs gap-1">
          <button
            onClick={() => setActiveSubTab('students')}
            className={`px-4 py-2 rounded-xl font-semibold flex items-center gap-2 cursor-pointer transition-all ${
              activeSubTab === 'students'
                ? 'bg-[var(--bg-panel)] text-[var(--accent-lime)] shadow-xs border border-[var(--border-strong)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Daftar &amp; Data Siswa ({studentsList.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('classes')}
            className={`px-4 py-2 rounded-xl font-semibold flex items-center gap-2 cursor-pointer transition-all ${
              activeSubTab === 'classes'
                ? 'bg-[var(--bg-panel)] text-[var(--accent-lime)] shadow-xs border border-[var(--border-strong)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <School className="w-3.5 h-3.5" />
            <span>Ruang Kelas ({classes.length})</span>
          </button>
        </div>
      </div>

      {/* Toast */}
      {toastMsg && (
        <div
          className={`p-4 border text-xs font-mono-code text-[var(--text-primary)] flex items-center justify-between rounded-xl ${
            toastMsg.type === 'error'
              ? 'bg-red-500/10 border-red-500 text-red-400'
              : 'bg-[var(--accent-lime-bg)] border-[var(--accent-lime)]'
          }`}
        >
          <div className="flex items-center gap-2">
            {toastMsg.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[var(--accent-lime)] shrink-0" />
            )}
            <span>{toastMsg.text}</span>
          </div>
          <button onClick={() => setToastMsg(null)} className="cursor-pointer">
            <X className="w-4 h-4 text-[var(--text-muted)]" />
          </button>
        </div>
      )}

      {/* =========================================================================
         TAB 1: MANAJEMEN RUANG KELAS (EXISTING FUNCTIONALITY PRESERVED)
      ========================================================================= */}
      {activeSubTab === 'classes' && (
        <div className="space-y-8 animate-fadeIn">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Column: Active Class Codes */}
            <div className="lg:col-span-7 space-y-4">
              <div className="border-b border-[var(--border-subtle)] pb-2 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-mono-code text-[var(--accent-lime)] tracking-wider uppercase block">
                    01 / KODE KELAS TERDAFTAR
                  </span>
                  <h2 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
                    Daftar Ruang Belajar &amp; Status Akses
                  </h2>
                </div>
                <span className="text-xs font-mono-code text-[var(--text-muted)]">
                  {classes.filter(c => c.isActive).length} AKTIF
                </span>
              </div>

              <div className="space-y-3.5">
                {classes.map(cls => {
                  const classSubs = submissions.filter(s => s.classCode === cls.code);
                  const enrolledStudents = getMergedClassStudents(cls);
                  const studentTotal = enrolledStudents.length || cls.studentCount || 0;
                  const isEditing = editingClassCode === cls.code;

                  return (
                    <div
                      key={cls.code}
                      className={`p-5 bg-[var(--bg-panel)] border rounded-2xl transition-all ${
                        cls.isActive
                          ? 'border-[var(--border-subtle)] hover:border-[var(--accent-lime)]'
                          : 'border-[var(--border-subtle)] opacity-70 bg-[var(--bg-canvas)]'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1.5 flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-mono-code font-bold text-[var(--accent-lime)] px-2.5 py-0.5 bg-[var(--accent-lime-bg)] border border-[var(--accent-lime)] rounded-lg">
                              {cls.code}
                            </span>

                            {cls.isActive ? (
                              <span className="text-[10px] font-mono-code text-emerald-400 font-semibold px-2 py-0.5 border border-emerald-500/30 bg-emerald-500/10 rounded-lg">
                                ● Status: Aktif
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono-code text-[var(--accent-red)] font-semibold px-2 py-0.5 border border-[var(--accent-red)]/30 bg-[var(--accent-red-bg)] rounded-lg">
                                ○ Status: Nonaktif
                              </span>
                            )}

                            <span className="text-[11px] text-[var(--text-muted)] font-mono-code">
                              TA {cls.academicYear}
                            </span>
                          </div>

                          {isEditing ? (
                            <div className="flex items-center gap-2 pt-1">
                              <input
                                type="text"
                                value={editingNameValue}
                                onChange={e => setEditingNameValue(e.target.value)}
                                className="p-1.5 bg-[var(--bg-canvas)] border border-[var(--accent-lime)] rounded-lg text-sm font-bold text-[var(--text-primary)]"
                              />
                              <button
                                onClick={() => handleSaveEdit(cls.code)}
                                className="px-2.5 py-1 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-lg text-xs font-mono-code font-bold cursor-pointer"
                              >
                                Simpan
                              </button>
                              <button
                                onClick={() => setEditingClassCode(null)}
                                className="px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 pt-1">
                              <h3 className="text-base font-bold text-[var(--text-primary)]">{cls.name}</h3>
                              <button
                                onClick={() => handleStartEdit(cls)}
                                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                title="Ubah nama kelas"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          <p className="text-xs text-[var(--text-secondary)] font-mono-code">
                            {cls.grade} • Jumlah Siswa:{' '}
                            <strong>{studentTotal}</strong> • Submisi:{' '}
                            <strong>{classSubs.length}</strong>
                          </p>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap self-start">
                          <button
                            onClick={() => handleCopy(cls.code)}
                            className="px-3 py-1.5 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] bg-[var(--bg-canvas)] rounded-xl text-xs font-mono-code text-[var(--text-primary)] flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            {copiedCode === cls.code ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-[var(--accent-lime)]" />
                                <span className="text-[var(--accent-lime)] font-bold">Disalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Salin Kode</span>
                              </>
                            )}
                          </button>

                          <button
                            onClick={() => toggleActiveClass(cls.code)}
                            className={`px-3 py-1.5 border rounded-xl text-xs font-mono-code transition-colors cursor-pointer ${
                              cls.isActive
                                ? 'border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10'
                                : 'border-[var(--accent-red)]/40 text-[var(--accent-red)] hover:bg-[var(--accent-red-bg)]'
                            }`}
                          >
                            {cls.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>

                          <button
                            onClick={() => handleDeleteClass(cls)}
                            className="px-3 py-1.5 border border-red-500/50 text-red-500 hover:bg-red-500/10 rounded-xl text-xs font-mono-code flex items-center gap-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        </div>
                      </div>

                      <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs font-mono-code">
                        <span className="text-[var(--text-muted)]">{studentTotal} SISWA TERGABUNG</span>
                        <button
                          onClick={() => setInspectingClass(cls)}
                          className="text-[var(--accent-lime)] hover:underline font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>Lihat Daftar Siswa ↗</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Create Class Form */}
            <div className="lg:col-span-5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl p-6 space-y-4">
              <div className="border-b border-[var(--border-subtle)] pb-2">
                <span className="text-[10px] font-mono-code text-[var(--accent-lime)] tracking-wider uppercase block">
                  02 / BUAT KELAS BARU
                </span>
                <h3 className="text-base font-bold text-[var(--text-primary)] mt-0.5">
                  Registrasi Ruang Kelas &amp; Kode Akses
                </h3>
              </div>

              <form onSubmit={handleCreateClass} className="space-y-3.5 text-xs font-mono-code">
                <div>
                  <label className="block text-[10px] text-[var(--text-muted)] uppercase tracking-wider mb-1 font-bold">
                    NAMA RUANG KELAS
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={e => setNewName(e.target.value)}
                    placeholder="Contoh: X-C (Fase E)"
                    className="w-full p-2.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--accent-lime)] rounded-xl text-[var(--text-primary)] font-sans"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider font-bold">
                      KODE KELAS
                    </label>
                    <button
                      type="button"
                      onClick={generateRandomCode}
                      className="text-[10px] text-[var(--accent-lime)] hover:underline cursor-pointer"
                    >
                      Buat Kode Acak
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={newCode}
                    onChange={e => setNewCode(e.target.value.toUpperCase())}
                    placeholder="Contoh: MTH-XC-2026"
                    className="w-full p-2.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] focus:border-[var(--accent-lime)] rounded-xl text-[var(--text-primary)] uppercase font-mono-code tracking-wider"
                  />
                </div>

                <div>
                  <label className="block text-[10px] text-[var(--text-muted)] uppercase tracking-wider mb-1 font-bold">
                    TINGKAT &amp; FASE KURIKULUM
                  </label>
                  <input
                    type="text"
                    value={newGrade}
                    onChange={e => setNewGrade(e.target.value)}
                    className="w-full p-2.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)]"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl font-bold uppercase tracking-wider hover:opacity-90 transition-opacity mt-2 cursor-pointer"
                >
                  Simpan &amp; Aktifkan Kelas Baru →
                </button>
              </form>
            </div>
          </div>

        </div>
      )}

      {/* =========================================================================
         TAB 2: MANAJEMEN SISWA (TAMBAH, EDIT, HAPUS, RIWAYAT AKTIVITAS & NILAI)
      ========================================================================= */}
      {activeSubTab === 'students' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start animate-fadeIn">
          {/* Daftar Siswa (7 cols) */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-4 rounded-2xl flex flex-col sm:flex-row gap-3 text-xs font-mono-code">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={e => setStudentSearch(e.target.value)}
                  placeholder="Cari nama atau username siswa..."
                  className="w-full pl-9 pr-3 py-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] outline-none focus:border-[var(--accent-lime)]"
                />
              </div>

              <select
                value={studentClassFilter}
                onChange={e => setStudentClassFilter(e.target.value)}
                className="p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] outline-none"
              >
                <option value="all">Semua Kelas</option>
                {classes.map(c => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-xs font-mono-code">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[10px] text-[var(--text-muted)] uppercase bg-[var(--bg-canvas)]">
                    <th className="p-4">Nama &amp; Username</th>
                    <th className="p-4">Kelas</th>
                    <th className="p-4 text-center">Status</th>
                    <th className="p-4 text-center">Nilai Rata-rata</th>
                    <th className="p-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-[var(--text-muted)]">
                        Tidak ada akun siswa yang cocok.
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map(st => {
                      const subs = submissions.filter(
                        s => s.studentName.toLowerCase() === st.name.toLowerCase()
                      );
                      const avg =
                        subs.length > 0
                          ? Math.round(subs.reduce((a, b) => a + b.score, 0) / subs.length)
                          : null;

                      return (
                        <tr key={st.id} className="hover:bg-[var(--bg-canvas)] transition-colors">
                          <td className="p-4">
                            <strong className="text-sm font-sans font-bold text-[var(--text-primary)] block">
                              {st.name}
                            </strong>
                            <span className="text-[11px] text-[var(--text-muted)]">@{st.username}</span>
                          </td>
                          <td className="p-4 text-[var(--text-secondary)]">
                            {st.className || 'X-A'} ({st.classCode || '12345E'})
                          </td>
                          <td className="p-4 text-center">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                st.status === 'active'
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                  : 'bg-red-500/10 text-red-400 border-red-500/30'
                              }`}
                            >
                              {st.status === 'active' ? 'AKTIF' : 'NONAKTIF'}
                            </span>
                          </td>
                          <td className="p-4 text-center font-bold text-[var(--accent-lime)]">
                            {avg !== null ? `${avg}% (${subs.length}x)` : 'Belum ada'}
                          </td>
                          <td className="p-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={() => setHistoryStudent(st)}
                                className="px-2.5 py-1.5 border border-[var(--border-subtle)] hover:border-sky-400 text-sky-400 rounded-lg text-[11px] flex items-center gap-1 cursor-pointer"
                                title="Riwayat aktivitas & nilai siswa"
                              >
                                <Activity className="w-3.5 h-3.5" />
                                <span>Riwayat</span>
                              </button>
                              <button
                                onClick={() => handleStartEditStudent(st)}
                                className="px-2.5 py-1.5 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] text-[var(--text-primary)] rounded-lg text-[11px] cursor-pointer"
                                title="Edit akun siswa"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteStudent(st)}
                                className="px-2.5 py-1.5 border border-[var(--border-subtle)] hover:border-red-500 text-red-500 rounded-lg text-[11px] cursor-pointer"
                                title="Hapus akun siswa"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Form Tambah Siswa Baru (5 cols) */}
          <div className="lg:col-span-5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl p-6 space-y-4">
            <div className="border-b border-[var(--border-subtle)] pb-3">
              <span className="text-[10px] font-mono-code text-[var(--accent-lime)] uppercase font-bold block">
                REGISTRASI AKUN SISWA BARU
              </span>
              <h3 className="text-base font-bold text-[var(--text-primary)] mt-0.5 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[var(--accent-lime)]" />
                <span>Tambah Akun Siswa</span>
              </h3>
            </div>

            <form onSubmit={handleAddStudent} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  Nama Lengkap Siswa
                </label>
                <input
                  type="text"
                  required
                  value={stName}
                  onChange={e => setStName(e.target.value)}
                  placeholder="Contoh: Nadia Putri Lestari"
                  className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] outline-none focus:border-[var(--accent-lime)]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  Username Login Siswa
                </label>
                <input
                  type="text"
                  required
                  value={stUsername}
                  onChange={e => setStUsername(e.target.value)}
                  placeholder="Contoh: siswa2"
                  className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] font-mono-code outline-none focus:border-[var(--accent-lime)]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  Password Awal
                </label>
                <input
                  type="password"
                  required
                  value={stPassword}
                  onChange={e => setStPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] font-mono-code outline-none focus:border-[var(--accent-lime)]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  Penempatan Kelas
                </label>
                {classes.length === 0 ? (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-300 flex items-center justify-between gap-2">
                    <span>Belum ada ruang kelas aktif.</span>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('classes')}
                      className="px-2.5 py-1 bg-amber-500 text-slate-950 font-bold rounded-lg cursor-pointer shrink-0"
                    >
                      Buat Kelas Dulu
                    </button>
                  </div>
                ) : (
                  <select
                    value={stClassCode}
                    onChange={e => setStClassCode(e.target.value)}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] outline-none"
                  >
                    {classes.map(cls => (
                      <option key={cls.code} value={cls.code}>
                        {cls.name} ({cls.code})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <button
                type="submit"
                disabled={isAddingStudent || classes.length === 0}
                className="w-full py-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isAddingStudent ? 'Menyimpan ke Supabase...' : 'Simpan Akun Siswa →'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Class Student Roster */}
      {liveInspectingClass && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-3xl w-full max-w-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <span className="text-[10px] font-mono-code text-[var(--accent-lime)] uppercase block">
                  DAFTAR SISWA TERDAFTAR ({liveInspectingStudents.length})
                </span>
                <h3 className="text-xl font-bold text-[var(--text-primary)] mt-0.5">
                  Kelas {liveInspectingClass.name} ({liveInspectingClass.code})
                </h3>
              </div>
              <button onClick={() => setInspectingClass(null)} className="cursor-pointer">
                <X className="w-5 h-5 text-[var(--text-muted)]" />
              </button>
            </div>

            <div className="max-h-[360px] overflow-y-auto">
              {liveInspectingStudents.length === 0 ? (
                <p className="text-xs font-mono-code text-[var(--text-muted)] text-center py-6">
                  Belum ada siswa yang terdaftar di kelas ini.
                </p>
              ) : (
                <div className="border border-[var(--border-subtle)] rounded-2xl divide-y divide-[var(--border-subtle)] text-xs font-mono-code">
                  {liveInspectingStudents.map((st, i) => (
                    <div key={st.id || i} className="p-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-5 h-5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded flex items-center justify-center text-[10px] font-bold shrink-0">
                          {i + 1}
                        </span>
                        <div className="min-w-0">
                          <strong className="text-[var(--text-primary)] block truncate">{st.name}</strong>
                          {st.username && (
                            <span className="text-[11px] text-[var(--text-muted)]">@{st.username}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                            st.status === 'active'
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                              : 'bg-red-500/10 text-red-400 border-red-500/30'
                          }`}
                        >
                          {st.status === 'active' ? 'AKTIF' : 'NONAKTIF'}
                        </span>
                        <span className="text-[var(--text-muted)] text-[11px]">
                          {new Date(st.joinedAt).toLocaleDateString('id-ID')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Student Account */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-3xl w-full max-w-md p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <h3 className="text-base font-bold text-[var(--text-primary)]">Edit Akun Siswa</h3>
              <button onClick={() => setEditingStudent(null)} className="cursor-pointer">
                <X className="w-5 h-5 text-[var(--text-muted)]" />
              </button>
            </div>
            <form onSubmit={handleSaveEditStudent} className="space-y-3">
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={editStName}
                  onChange={e => setEditStName(e.target.value)}
                  className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={editStUsername}
                  onChange={e => setEditStUsername(e.target.value)}
                  className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] font-mono-code"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">Kelas</label>
                  <select
                    value={editStClassCode}
                    onChange={e => setEditStClassCode(e.target.value)}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)]"
                  >
                    {classes.map(cls => (
                      <option key={cls.code} value={cls.code}>
                        {cls.name} ({cls.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[var(--text-secondary)] mb-1">Status</label>
                  <select
                    value={editStStatus}
                    onChange={e => setEditStStatus(e.target.value as 'active' | 'inactive')}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)]"
                  >
                    <option value="active">Aktif</option>
                    <option value="inactive">Nonaktif</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">
                  Password Baru (Kosongkan jika tidak diganti)
                </label>
                <input
                  type="password"
                  value={editStPassword}
                  onChange={e => setEditStPassword(e.target.value)}
                  placeholder="Opsional..."
                  className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)] font-mono-code"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingStudent(null)}
                  className="px-4 py-2 border border-[var(--border-subtle)] rounded-xl text-[var(--text-muted)] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] font-bold rounded-xl cursor-pointer"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Riwayat Aktivitas & Nilai Siswa */}
      {historyStudent && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-3xl w-full max-w-2xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <span className="text-[10px] font-mono-code text-[var(--accent-lime)] uppercase font-bold block">
                  RIWAYAT PENGERJAAN, NILAI &amp; AKTIVITAS SISWA
                </span>
                <h3 className="text-xl font-bold text-[var(--text-primary)] mt-0.5">
                  {historyStudent.name} (@{historyStudent.username}) — {historyStudent.className}
                </h3>
              </div>
              <button onClick={() => setHistoryStudent(null)} className="cursor-pointer">
                <X className="w-5 h-5 text-[var(--text-muted)]" />
              </button>
            </div>

            <div className="space-y-4 max-h-[420px] overflow-y-auto pr-1 text-xs">
              <div>
                <h4 className="font-bold text-[var(--text-primary)] flex items-center gap-1.5 mb-2">
                  <Award className="w-4 h-4 text-[var(--accent-lime)]" />
                  <span>Riwayat Nilai &amp; Pengerjaan ({studentHistorySubmissions.length})</span>
                </h4>
                {studentHistorySubmissions.length === 0 ? (
                  <p className="text-[var(--text-muted)] font-mono-code p-3 bg-[var(--bg-canvas)] rounded-xl">
                    Siswa ini belum mengumpulkan asesmen atau latihan.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {studentHistorySubmissions.map(sub => (
                      <div
                        key={sub.id}
                        className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl flex items-center justify-between gap-3"
                      >
                        <div>
                          <strong className="text-[var(--text-primary)] block">{sub.caseTitle}</strong>
                          <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
                            {new Date(sub.submittedAt).toLocaleString('id-ID')}
                            {sub.teacherFeedback ? ` · Umpan Balik: "${sub.teacherFeedback}"` : ''}
                          </span>
                        </div>
                        <span
                          className={`text-sm font-mono-code font-bold ${
                            sub.score >= 75 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {sub.score}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-bold text-[var(--text-primary)] flex items-center gap-1.5 mb-2">
                  <Activity className="w-4 h-4 text-sky-400" />
                  <span>Log Aktivitas Terbaru ({studentHistoryLogs.length})</span>
                </h4>
                {studentHistoryLogs.length === 0 ? (
                  <p className="text-[var(--text-muted)] font-mono-code p-3 bg-[var(--bg-canvas)] rounded-xl">
                    Belum ada aktivitas tercatat untuk akun ini.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {studentHistoryLogs.map(log => (
                      <div
                        key={log.id}
                        className="p-2.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-xl font-mono-code text-[11px] flex items-center justify-between gap-2"
                      >
                        <span className="text-[var(--text-secondary)]">
                          <strong className="text-[var(--accent-lime)]">{log.action}:</strong> {log.details}
                        </span>
                        <span className="text-[var(--text-muted)] shrink-0">
                          {new Date(log.timestamp).toLocaleDateString('id-ID')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirmation */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-3xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-[var(--text-primary)]">{confirmAction.title}</h3>
            <p className="text-xs text-[var(--text-secondary)]">{confirmAction.message}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-muted)] cursor-pointer"
              >
                Batal
              </button>
              <button
                onClick={confirmAction.onConfirm}
                className="px-4 py-2 bg-red-600 text-white font-bold rounded-xl text-xs cursor-pointer"
              >
                Ya, Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
