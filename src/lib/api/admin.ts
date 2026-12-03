import { supabase, isSupabaseConfigured, isSchemaMissingError, logSupabaseApiError } from '../supabase';
import { getTeacherMeta, saveTeacherMeta, deleteTeacherMeta } from '../teacherMeta';

export type AccountStatus = 'menunggu' | 'aktif' | 'ditolak' | 'nonaktif';

export interface AdminAccountRecord {
  id: string;
  nama: string;
  username: string;
  email: string | null;
  role: 'admin' | 'guru' | 'siswa';
  sekolah?: string | null;
  nip_nuptk?: string | null;
  bukti_path?: string | null;
  status: AccountStatus;
  alasan_status?: string | null;
  classCode?: string | null;
  className?: string | null;
  assignedClasses?: string[];
  created_at: string;
}

export interface AdminClassRecord {
  id: string;
  kode_kelas: string;
  nama: string;
  tingkat: string;
  guru_id: string;
  guru_nama: string;
  guru_username?: string | null;
  jumlah_siswa: number;
  jumlah_paket_terbit: number;
  pendaftaran_dibuka: boolean;
  created_at: string;
}

export interface AdminClassDetail {
  kode_kelas: string;
  nama: string;
  students: Array<{
    id: string;
    nama: string;
    username?: string | null;
    status: string;
    joined_at: string;
  }>;
  publishedPackages: Array<{
    id: string;
    judul: string;
    status: string;
    durasi_menit: number;
    mulai: string;
    selesai?: string | null;
    jumlah_pengerjaan: number;
    rata_nilai: number | null;
  }>;
  attemptCount: number;
  averageScore: number | null;
  lastActivity: string | null;
}

export interface OnlineUserPresence {
  userId: string;
  name: string;
  role: 'admin' | 'guru' | 'siswa';
  activePage: string;
  since: string;
}

export interface GlobalActivityItem {
  id: string;
  waktu: string;
  aktor_id: string | null;
  aktor_nama: string;
  peran: string;
  kelas_kode?: string | null;
  aksi: string;
  keterangan: string;
  ip_address?: string | null;
  metadata?: Record<string, any>;
}

export interface SecurityEventItem {
  id: string;
  waktu: string;
  keparahan: 'Rendah' | 'Sedang' | 'Tinggi';
  jenis: string;
  pengguna_id: string | null;
  pengguna_nama: string | null;
  ringkasan: string;
  detail: Record<string, any>;
  status: 'Baru' | 'Ditinjau' | 'Selesai' | 'Diabaikan';
  catatan_admin?: string | null;
  ditinjau_oleh?: string | null;
  ditinjau_at?: string | null;
}

export interface DetectionRuleItem {
  id: string;
  nama: string;
  deskripsi: string;
  aktif: boolean;
  ambang_nilai: number;
  jendela_menit: number;
  keparahan: 'Rendah' | 'Sedang' | 'Tinggi';
  updated_at?: string;
}

export interface AdminDashboardSummary {
  metrics: {
    totalGuruAktif: number;
    pendaftarMenunggu: number;
    totalSiswa: number;
    totalKelas: number;
    penggunaOnline: number;
    peristiwaBaru: number;
  };
  series: Array<{
    date: string;
    label: string;
    logins: number;
    examsSubmitted: number;
  }>;
  recentActivities: GlobalActivityItem[];
}

async function hasSupabaseJwtSession(): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
}

async function apiFetch(url: string, authToken: string | null, options: RequestInit = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || `Permintaan gagal (${res.status})`);
  }
  return data;
}

/* ============================================================
   1. DASHBOARD SUMMARY
============================================================ */
export async function fetchAdminDashboardSummary(
  authToken: string | null,
  days: 7 | 30 = 7,
  onlineCountOverride?: number
): Promise<AdminDashboardSummary> {
  if (isSupabaseConfigured) {
    try {
      const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();
      const [usersRes, kelasRes, jawabanRes, logsRes, eventsRes] = await Promise.all([
        supabase.from('users').select('id, nama, username, role, is_active, created_at'),
        supabase.from('kelas').select('id, nama_kelas, is_active, created_at'),
        supabase.from('jawaban_siswa').select('id, siswa_id, created_at').gte('created_at', sinceIso).order('created_at', { ascending: false }).limit(400),
        supabase.from('log_aktivitas').select('*').gte('waktu', sinceIso).order('waktu', { ascending: false }).limit(400),
        supabase.from('peristiwa_keamanan').select('id', { count: 'exact', head: true }).eq('status', 'Baru'),
      ]);

      if (!usersRes.error && !kelasRes.error) {
        const users = (usersRes.data || []) as any[];
        const kelas = (kelasRes.data || []) as any[];
        const jawaban = (!jawabanRes.error && jawabanRes.data ? jawabanRes.data : []) as any[];
        const rawLogs = (!logsRes.error && logsRes.data ? logsRes.data : []) as any[];

        const totalGuruAktif = users.filter(u => u.role === 'guru' && u.is_active !== false).length;
        const pendaftarMenunggu = users.filter(u => {
          if (u.role !== 'guru' || u.is_active !== false) return false;
          const meta = getTeacherMeta(u.id, u.username);
          const status = u.status || meta?.status_override || 'menunggu';
          return status === 'menunggu';
        }).length;
        const totalSiswa = users.filter(u => u.role === 'siswa').length;
        const totalKelas = kelas.length;
        const peristiwaBaru = eventsRes.error ? 0 : (eventsRes.count ?? 0);

        const series: AdminDashboardSummary['series'] = [];
        for (let i = days - 1; i >= 0; i--) {
          const d = new Date(Date.now() - i * 86_400_000);
          const isoDate = d.toISOString().slice(0, 10);
          const label = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
          const dayLogs = rawLogs.filter(l => String(l.waktu || '').startsWith(isoDate));
          const logins = dayLogs.filter(l => String(l.aksi || '').includes('LOGIN') && !String(l.aksi || '').includes('GAGAL')).length;
          const logExams = dayLogs.filter(l => String(l.aksi || '').includes('KIRIM') || String(l.aksi || '').includes('SUBMIT')).length;
          const dbExams = jawaban.filter(j => String(j.created_at || '').startsWith(isoDate)).length;
          series.push({ date: isoDate, label, logins, examsSubmitted: Math.max(logExams, dbExams) });
        }

        let recentActivities: GlobalActivityItem[] = rawLogs.slice(0, 10).map(l => ({
          id: l.id,
          waktu: l.waktu,
          aktor_id: l.aktor_id,
          aktor_nama: l.aktor_nama || l.aktor_id || 'Sistem',
          peran: l.peran || 'sistem',
          aksi: l.aksi,
          keterangan: l.keterangan || '',
          ip_address: l.ip_address || null,
          metadata: l.metadata || {},
        }));

        if (recentActivities.length === 0) {
          const userMap = new Map(users.map(u => [u.id, u]));
          const synth: GlobalActivityItem[] = [
            ...jawaban.slice(0, 6).map(j => {
              const u = userMap.get(j.siswa_id);
              return {
                id: `j-${j.id}`,
                waktu: j.created_at || new Date().toISOString(),
                aktor_id: j.siswa_id || null,
                aktor_nama: u?.nama || 'Siswa',
                peran: 'siswa',
                aksi: 'JAWABAN_DIKIRIM',
                keterangan: 'Siswa mengumpulkan jawaban asesmen.',
              };
            }),
            ...users.slice(0, 6).map(u => ({
              id: `u-${u.id}`,
              waktu: u.created_at || new Date().toISOString(),
              aktor_id: u.id,
              aktor_nama: u.nama || u.username || 'Pengguna',
              peran: u.role || 'siswa',
              aksi: u.role === 'guru' ? 'AKUN_GURU' : u.role === 'admin' ? 'AKUN_ADMIN' : 'AKUN_SISWA',
              keterangan: `Akun ${u.role} (${u.nama}) terdaftar di sistem.`,
            })),
          ];
          recentActivities = synth
            .sort((a, b) => new Date(b.waktu).getTime() - new Date(a.waktu).getTime())
            .slice(0, 10);
        }

        return {
          metrics: {
            totalGuruAktif,
            pendaftarMenunggu,
            totalSiswa,
            totalKelas,
            penggunaOnline: Math.max(onlineCountOverride || 1, 1),
            peristiwaBaru,
          },
          series,
          recentActivities,
        };
      }
    } catch (err) {
      logSupabaseApiError('Gagal memuat ringkasan admin Supabase:', err);
    }
  }

  try {
    const data = await apiFetch(`/api/admin/dashboard-summary?days=${days}`, authToken);
    return {
      metrics: {
        ...data.metrics,
        penggunaOnline: onlineCountOverride && onlineCountOverride > data.metrics.penggunaOnline
          ? onlineCountOverride
          : data.metrics.penggunaOnline,
      },
      series: data.series || [],
      recentActivities: (data.recentActivities || []).map((l: any) => ({
        id: l.id,
        waktu: l.timestamp || l.waktu,
        aktor_id: l.actorId || l.aktor_id || null,
        aktor_nama: l.actor || l.aktor_nama || 'Sistem',
        peran: l.role || l.peran || 'sistem',
        kelas_kode: l.classCode || l.kelas_kode || null,
        aksi: l.action || l.aksi,
        keterangan: l.details || l.keterangan || '',
        ip_address: l.ip || l.ip_address || null,
        metadata: l.metadata || {},
      })),
    };
  } catch {
    return {
      metrics: {
        totalGuruAktif: 0,
        pendaftarMenunggu: 0,
        totalSiswa: 0,
        totalKelas: 0,
        penggunaOnline: Math.max(onlineCountOverride || 1, 1),
        peristiwaBaru: 0,
      },
      series: [],
      recentActivities: [],
    };
  }
}

/* ============================================================
   2. MANAJEMEN AKUN
============================================================ */
export async function fetchAdminAccounts(authToken: string | null): Promise<{
  pendingTeachers: AdminAccountRecord[];
  teachers: AdminAccountRecord[];
  students: AdminAccountRecord[];
}> {
  if (isSupabaseConfigured) {
    try {
      const usersRes = await supabase
        .from('users')
        .select('*, kelas:kelas_id(id, nama_kelas, kode_kelas)')
        .order('created_at', { ascending: false });

      if (!usersRes.error) {
        const users = (usersRes.data || []) as any[];
        const teachers: AdminAccountRecord[] = users
          .filter(u => u.role === 'guru')
          .map(u => {
            const meta = getTeacherMeta(u.id, u.username);
            let resolvedStatus: AccountStatus;
            if (u.is_active !== false) {
              resolvedStatus = 'aktif';
            } else if (u.status === 'ditolak' || u.status === 'nonaktif' || u.status === 'menunggu') {
              resolvedStatus = u.status;
            } else if (meta?.status_override === 'ditolak' || meta?.status_override === 'nonaktif') {
              resolvedStatus = meta.status_override;
            } else {
              resolvedStatus = 'menunggu';
            }
            return {
              id: u.id,
              nama: u.nama,
              username: u.username || '-',
              email: u.email || null,
              role: 'guru',
              sekolah: u.sekolah || meta?.sekolah || null,
              nip_nuptk: u.nip_nuptk || meta?.nip_nuptk || null,
              bukti_path: u.bukti_path || meta?.bukti_path || null,
              status: resolvedStatus,
              alasan_status: u.alasan_status || meta?.alasan_status || null,
              created_at: u.created_at || new Date().toISOString(),
            };
          });

        const students: AdminAccountRecord[] = users
          .filter(u => u.role === 'siswa')
          .map(u => ({
            id: u.id,
            nama: u.nama,
            username: u.username || '-',
            email: u.email || null,
            role: 'siswa',
            status: u.is_active === false ? 'nonaktif' : 'aktif',
            classCode: u.kelas?.kode_kelas || null,
            className: u.kelas?.nama_kelas || null,
            created_at: u.created_at || new Date().toISOString(),
          }));

        return {
          pendingTeachers: teachers.filter(t => t.status === 'menunggu'),
          teachers,
          students,
        };
      }
    } catch (err) {
      logSupabaseApiError('Gagal memuat akun admin Supabase (users):', err);
    }
  }

  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt) {
    try {
      const profilesRes = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      let siswaRes: any = await supabase
        .from('siswa')
        .select('id, nama, username, status, auth_user_id, created_at, kelas:kelas_id(kode_kelas, nama)')
        .order('created_at', { ascending: false });

      if (siswaRes.error) {
        siswaRes = await supabase
          .from('siswa')
          .select('id, nama, status, auth_user_id, created_at, kelas:kelas_id(kode_kelas, nama)')
          .order('created_at', { ascending: false });
      }

      if (!profilesRes.error) {
        const profiles = (profilesRes.data || []) as any[];
        const siswaRows = (siswaRes.data || []) as any[];
        const allGuru: AdminAccountRecord[] = profiles
          .filter(p => p.role === 'guru')
          .map(p => ({
            id: p.id,
            nama: p.nama,
            username: p.username || p.email?.split('@')[0] || '-',
            email: p.email || null,
            role: 'guru',
            sekolah: p.sekolah || null,
            nip_nuptk: p.nip_nuptk || null,
            bukti_path: p.bukti_path || null,
            status: p.status,
            alasan_status: p.alasan_status || null,
            created_at: p.created_at,
          }));

        const studentsFromProfiles = profiles.filter(p => p.role === 'siswa');
        const students: AdminAccountRecord[] = siswaRows.length > 0
          ? siswaRows.map(s => ({
              id: s.auth_user_id || s.id,
              nama: s.nama,
              username:
                s.username ||
                studentsFromProfiles.find(p => p.id === s.auth_user_id)?.username ||
                s.nama.toLowerCase().replace(/\s+/g, ''),
              email: studentsFromProfiles.find(p => p.id === s.auth_user_id)?.email || null,
              role: 'siswa',
              status: s.status,
              classCode: s.kelas?.kode_kelas || null,
              className: s.kelas?.nama || null,
              created_at: s.created_at,
            }))
          : studentsFromProfiles.map(p => ({
              id: p.id,
              nama: p.nama,
              username: p.username || '-',
              email: p.email || null,
              role: 'siswa',
              status: p.status,
              alasan_status: p.alasan_status || null,
              created_at: p.created_at,
            }));

        return {
          pendingTeachers: allGuru.filter(g => g.status === 'menunggu'),
          teachers: allGuru,
          students,
        };
      }
    } catch (err) {
      logSupabaseApiError('Gagal memuat akun admin Supabase:', err);
    }
  }

  const data = await apiFetch('/api/admin/accounts', authToken);
  return {
    pendingTeachers: data.pendingTeachers || [],
    teachers: data.teachers || [],
    students: data.students || [],
  };
}

function generateRandomClassCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `MT-${suffix}`;
}

export async function adminCreateStudentAccount(
  authToken: string | null,
  payload: {
    name: string;
    username: string;
    password: string;
    kelasId?: string;
    newClassName?: string;
    newClassCode?: string;
  }
): Promise<{
  id: string;
  username: string;
  name: string;
  role: 'siswa';
  classCode: string;
  className: string;
  status: 'active' | 'inactive';
  createdAt: string;
}> {
  if (isSupabaseConfigured) {
    const cleanUsername = payload.username.trim();
    const { data: existingUser } = await supabase
      .from('users')
      .select('id')
      .eq('username', cleanUsername)
      .maybeSingle();

    if (existingUser?.id) {
      throw new Error('Username siswa sudah digunakan. Gunakan username lain.');
    }

    let targetKelasId = payload.kelasId || '';
    let resolvedClassCode = payload.newClassCode?.trim().toUpperCase() || '';
    let resolvedClassName = payload.newClassName?.trim() || '';

    if (!targetKelasId && resolvedClassName) {
      const code = resolvedClassCode || generateRandomClassCode();
      const { data: createdCls, error: clsErr } = await supabase
        .from('kelas')
        .insert({
          nama_kelas: resolvedClassName,
          kode_kelas: code,
          tingkat: 'Kelas X SMA',
          fase: 'Fase E',
          is_active: true,
        })
        .select('id, nama_kelas, kode_kelas')
        .single();

      if (clsErr || !createdCls?.id) {
        throw new Error(clsErr?.message || 'Gagal membuat ruang kelas baru di Supabase.');
      }
      targetKelasId = createdCls.id;
      resolvedClassCode = createdCls.kode_kelas;
      resolvedClassName = createdCls.nama_kelas;
    }

    if (!targetKelasId) {
      throw new Error('Pilih kelas tujuan atau buat ruang kelas baru terlebih dahulu.');
    }

    const { data: createdUser, error: userErr } = await supabase
      .from('users')
      .insert({
        nama: payload.name.trim(),
        username: cleanUsername,
        password: payload.password,
        role: 'siswa',
        kelas_id: targetKelasId,
        is_active: true,
      })
      .select('*, kelas:kelas_id(nama_kelas, kode_kelas)')
      .single();

    if (userErr || !createdUser) {
      throw new Error(userErr?.message || 'Gagal menyimpan akun siswa ke Supabase.');
    }

    return {
      id: createdUser.id,
      username: createdUser.username,
      name: createdUser.nama,
      role: 'siswa',
      classCode: createdUser.kelas?.kode_kelas || resolvedClassCode || '12345E',
      className: createdUser.kelas?.nama_kelas || resolvedClassName || 'Kelas X',
      status: createdUser.is_active === false ? 'inactive' : 'active',
      createdAt: createdUser.created_at || new Date().toISOString(),
    };
  }

  const res = await apiFetch('/api/teacher/students', authToken, {
    method: 'POST',
    body: JSON.stringify({
      name: payload.name.trim(),
      username: payload.username.trim(),
      password: payload.password,
      classCode: payload.newClassCode || '12345E',
      className: payload.newClassName || 'X-A',
    }),
  });
  return res.student;
}

export async function adminCreateTeacherAccount(
  authToken: string | null,
  payload: {
    name: string;
    username: string;
    password: string;
    email?: string;
    isActive?: boolean;
  }
): Promise<AdminAccountRecord> {
  if (isSupabaseConfigured) {
    const cleanUsername = payload.username.trim();
    const { data: existingUser } = await supabase
      .from('users')
      .select('id')
      .eq('username', cleanUsername)
      .maybeSingle();

    if (existingUser?.id) {
      throw new Error('Username guru sudah digunakan. Gunakan username lain.');
    }

    const { data, error } = await supabase
      .from('users')
      .insert({
        nama: payload.name.trim(),
        username: cleanUsername,
        email: payload.email?.trim() || null,
        password: payload.password,
        role: 'guru',
        is_active: payload.isActive !== false,
      })
      .select()
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Gagal menyimpan akun guru ke Supabase.');
    }

    saveTeacherMeta(data.id, data.username, {
      status_override: data.is_active === false ? 'menunggu' : 'aktif',
    });

    return {
      id: data.id,
      nama: data.nama,
      username: data.username,
      email: data.email || null,
      role: 'guru',
      status: data.is_active === false ? 'menunggu' : 'aktif',
      created_at: data.created_at || new Date().toISOString(),
    };
  }

  const res = await apiFetch('/api/admin/teachers', authToken, {
    method: 'POST',
    body: JSON.stringify({
      name: payload.name.trim(),
      username: payload.username.trim(),
      password: payload.password,
      email: payload.email?.trim() || null,
    }),
  });
  return res.teacher;
}

export async function adminDeleteAccount(
  _authToken: string | null,
  userId: string
): Promise<void> {
  if (isSupabaseConfigured) {
    const { error } = await supabase
      .from('users')
      .delete()
      .eq('id', userId);
    if (error) {
      throw new Error(error.message || 'Gagal menghapus akun dari Supabase.');
    }
    deleteTeacherMeta(userId, null);
  }
}

export async function adminVerifyTeacher(authToken: string | null, guruId: string): Promise<void> {
  if (isSupabaseConfigured) {
    let { error } = await supabase
      .from('users')
      .update({ is_active: true, status: 'aktif', alasan_status: null })
      .eq('id', guruId);
    if (error) {
      const msg = String(error.message || '').toLowerCase();
      if (error.code === '42703' || error.code === 'PGRST204' || msg.includes('column')) {
        const retry = await supabase.from('users').update({ is_active: true }).eq('id', guruId);
        error = retry.error;
      }
    }
    if (!error) {
      saveTeacherMeta(guruId, null, { status_override: 'aktif', alasan_status: null });
      return;
    }
    if (!isSchemaMissingError(error)) throw new Error(error.message);
  }
  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt) {
    const { error } = await supabase.rpc('admin_verifikasi_guru', { p_guru_id: guruId });
    if (!error) return;
    if (!isSchemaMissingError(error)) throw new Error(error.message);
  }
  await apiFetch(`/api/admin/accounts/${encodeURIComponent(guruId)}/verify`, authToken, { method: 'POST' });
}

export async function adminRejectTeacher(authToken: string | null, guruId: string, alasan: string): Promise<void> {
  if (isSupabaseConfigured) {
    let { error } = await supabase
      .from('users')
      .update({ is_active: false, status: 'ditolak', alasan_status: alasan })
      .eq('id', guruId);
    if (error) {
      const msg = String(error.message || '').toLowerCase();
      if (error.code === '42703' || error.code === 'PGRST204' || msg.includes('column')) {
        const retry = await supabase.from('users').update({ is_active: false }).eq('id', guruId);
        error = retry.error;
      }
    }
    if (!error) {
      saveTeacherMeta(guruId, null, { status_override: 'ditolak', alasan_status: alasan });
      return;
    }
    if (!isSchemaMissingError(error)) throw new Error(error.message);
  }
  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt) {
    const { error } = await supabase.rpc('admin_tolak_guru', { p_guru_id: guruId, p_alasan: alasan });
    if (!error) return;
    if (!isSchemaMissingError(error)) throw new Error(error.message);
  }
  await apiFetch(`/api/admin/accounts/${encodeURIComponent(guruId)}/reject`, authToken, {
    method: 'POST',
    body: JSON.stringify({ alasan }),
  });
}

export async function adminChangeUserStatus(
  authToken: string | null,
  userId: string,
  status: AccountStatus,
  alasan?: string
): Promise<void> {
  if (isSupabaseConfigured) {
    let { error } = await supabase
      .from('users')
      .update({ is_active: status === 'aktif', status, alasan_status: alasan || null })
      .eq('id', userId);
    if (error) {
      const msg = String(error.message || '').toLowerCase();
      if (error.code === '42703' || error.code === 'PGRST204' || msg.includes('column')) {
        const retry = await supabase.from('users').update({ is_active: status === 'aktif' }).eq('id', userId);
        error = retry.error;
      }
    }
    if (!error) {
      saveTeacherMeta(userId, null, { status_override: status, alasan_status: alasan || null });
      return;
    }
    if (!isSchemaMissingError(error)) throw new Error(error.message);
  }
  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt) {
    const { error } = await supabase.rpc('admin_set_status', {
      p_user_id: userId,
      p_status: status,
      p_alasan: alasan || null,
    });
    if (!error) return;
    if (!isSchemaMissingError(error)) throw new Error(error.message);
  }
  await apiFetch(`/api/admin/accounts/${encodeURIComponent(userId)}/status`, authToken, {
    method: 'POST',
    body: JSON.stringify({ status, alasan: alasan || null }),
  });
}

/* ============================================================
   3. MANAJEMEN & PENGAWASAN KELAS
============================================================ */
export async function fetchAdminClasses(authToken: string | null): Promise<AdminClassRecord[]> {
  if (isSupabaseConfigured) {
    try {
      const [kelasRes, usersRes, soalRes] = await Promise.all([
        supabase.from('kelas').select('*').order('created_at', { ascending: false }),
        supabase.from('users').select('id, nama, username, role, kelas_id'),
        supabase.from('soal').select('id, kelas_id'),
      ]);

      if (!kelasRes.error && kelasRes.data) {
        const users = (!usersRes.error && usersRes.data ? usersRes.data : []) as any[];
        const soal = (!soalRes.error && soalRes.data ? soalRes.data : []) as any[];
        const userMap = new Map(users.map(u => [u.id, u]));

        return (kelasRes.data as any[]).map(k => {
          const guru = k.guru_id ? userMap.get(k.guru_id) : null;
          const studentCount = users.filter(u => u.role === 'siswa' && u.kelas_id === k.id).length;
          const soalCount = soal.filter(s => s.kelas_id === k.id).length;
          return {
            id: k.id,
            kode_kelas: k.kode_kelas,
            nama: k.nama_kelas || k.nama || 'Kelas',
            tingkat: k.tingkat || 'Kelas X SMA',
            guru_id: k.guru_id || '',
            guru_nama: guru?.nama || 'Belum Ditugaskan',
            guru_username: guru?.username || null,
            jumlah_siswa: studentCount,
            jumlah_paket_terbit: soalCount,
            pendaftaran_dibuka: k.is_active !== false && k.pendaftaran_dibuka !== false,
            created_at: k.created_at || new Date().toISOString(),
          };
        });
      }
    } catch (err) {
      logSupabaseApiError('Gagal memuat kelas admin Supabase:', err);
    }
  }

  const data = await apiFetch('/api/admin/classes', authToken);
  return data.classes || [];
}

export async function adminCreateClass(
  authToken: string | null,
  payload: {
    nama: string;
    kode_kelas?: string;
    tingkat?: string;
    fase?: string;
    guru_id?: string;
  }
): Promise<AdminClassRecord> {
  if (isSupabaseConfigured) {
    const cleanName = payload.nama.trim();
    const cleanCode = (payload.kode_kelas || '').trim().toUpperCase() || generateRandomClassCode();

    const { data: existing } = await supabase
      .from('kelas')
      .select('id')
      .eq('kode_kelas', cleanCode)
      .maybeSingle();

    if (existing?.id) {
      throw new Error(`Kode kelas "${cleanCode}" sudah digunakan. Pilih kode lain.`);
    }

    const insertObj: Record<string, any> = {
      nama_kelas: cleanName,
      kode_kelas: cleanCode,
      tingkat: payload.tingkat?.trim() || 'Kelas X SMA',
      fase: payload.fase?.trim() || 'Fase E',
      is_active: true,
    };
    if (payload.guru_id && payload.guru_id.trim()) {
      insertObj.guru_id = payload.guru_id.trim();
    }

    const { data, error } = await supabase
      .from('kelas')
      .insert(insertObj)
      .select()
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Gagal membuat kelas baru di Supabase.');
    }

    let guruNama = 'Belum Ditugaskan';
    if (data.guru_id) {
      const { data: g } = await supabase
        .from('users')
        .select('nama')
        .eq('id', data.guru_id)
        .maybeSingle();
      if (g?.nama) guruNama = g.nama;
    }

    return {
      id: data.id,
      kode_kelas: data.kode_kelas,
      nama: data.nama_kelas || cleanName,
      tingkat: data.tingkat || 'Kelas X SMA',
      guru_id: data.guru_id || '',
      guru_nama: guruNama,
      jumlah_siswa: 0,
      jumlah_paket_terbit: 0,
      pendaftaran_dibuka: data.is_active !== false,
      created_at: data.created_at || new Date().toISOString(),
    };
  }

  const res = await apiFetch('/api/classes', authToken, {
    method: 'POST',
    body: JSON.stringify({
      name: payload.nama.trim(),
      code: payload.kode_kelas?.trim().toUpperCase() || generateRandomClassCode(),
      grade: payload.tingkat?.trim() || 'Kelas X SMA',
    }),
  });
  return res.classRoom;
}

export async function fetchAdminClassDetail(
  authToken: string | null,
  classIdOrCode: string
): Promise<AdminClassDetail> {
  if (isSupabaseConfigured) {
    try {
      const [kelasRes, siswaRes, soalRes] = await Promise.all([
        supabase.from('kelas').select('id, nama_kelas, kode_kelas').eq('id', classIdOrCode).maybeSingle(),
        supabase.from('users').select('id, nama, username, is_active, created_at').eq('role', 'siswa').eq('kelas_id', classIdOrCode).order('nama'),
        supabase.from('soal').select('id, judul, is_active, created_at').eq('kelas_id', classIdOrCode),
      ]);

      if (!kelasRes.error && kelasRes.data) {
        const soalList = (soalRes.data || []) as any[];
        const soalIds = soalList.map(s => s.id);
        let jawabanList: any[] = [];
        if (soalIds.length > 0) {
          const jRes = await supabase
            .from('jawaban_siswa')
            .select('id, soal_id, nilai, created_at')
            .in('soal_id', soalIds);
          if (!jRes.error && jRes.data) jawabanList = jRes.data as any[];
        }

        let scoreSum = 0;
        let scoreCount = 0;
        let lastActivity: string | null = null;
        for (const j of jawabanList) {
          if (j.created_at && (!lastActivity || j.created_at > lastActivity)) {
            lastActivity = j.created_at;
          }
          if (typeof j.nilai === 'number') {
            scoreSum += j.nilai;
            scoreCount += 1;
          }
        }

        const publishedPackages = soalList.map(s => {
          const attempts = jawabanList.filter(j => j.soal_id === s.id);
          const graded = attempts.filter(a => typeof a.nilai === 'number');
          const avg = graded.length > 0
            ? Math.round((graded.reduce((sum, a) => sum + Number(a.nilai), 0) / graded.length) * 10) / 10
            : null;
          return {
            id: s.id,
            judul: s.judul || 'Soal Evaluasi',
            status: s.is_active !== false ? 'aktif' : 'nonaktif',
            durasi_menit: 0,
            mulai: s.created_at,
            selesai: null,
            jumlah_pengerjaan: attempts.length,
            rata_nilai: avg,
          };
        });

        return {
          kode_kelas: kelasRes.data.kode_kelas,
          nama: kelasRes.data.nama_kelas,
          students: (siswaRes.data || []).map((s: any) => ({
            id: s.id,
            nama: s.nama,
            username: s.username || null,
            status: s.is_active !== false ? 'aktif' : 'nonaktif',
            joined_at: s.created_at,
          })),
          publishedPackages,
          attemptCount: jawabanList.length,
          averageScore: scoreCount > 0 ? Math.round((scoreSum / scoreCount) * 10) / 10 : null,
          lastActivity,
        };
      }
    } catch (err) {
      logSupabaseApiError('Gagal memuat detail kelas admin:', err);
    }
  }

  const data = await apiFetch(`/api/admin/classes/${encodeURIComponent(classIdOrCode)}/detail`, authToken);
  return data.detail;
}

export async function adminToggleClassRegistration(
  authToken: string | null,
  classIdOrCode: string,
  dibuka: boolean,
  alasan: string
): Promise<boolean> {
  if (isSupabaseConfigured) {
    const { error } = await supabase
      .from('kelas')
      .update({ is_active: dibuka })
      .eq('id', classIdOrCode);
    if (!error) return dibuka;
    if (!isSchemaMissingError(error)) throw new Error(error.message);
  }
  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt) {
    const { data, error } = await supabase.rpc('admin_toggle_kelas_pendaftaran', {
      p_kelas_id: classIdOrCode,
      p_dibuka: dibuka,
      p_alasan: alasan || null,
    });
    if (!error) return Boolean(data);
    if (!isSchemaMissingError(error)) throw new Error(error.message);
  }
  const data = await apiFetch(`/api/admin/classes/${encodeURIComponent(classIdOrCode)}/toggle-registration`, authToken, {
    method: 'POST',
    body: JSON.stringify({ dibuka, alasan }),
  });
  return Boolean(data.pendaftaran_dibuka);
}

export async function adminRegenerateClassCode(
  authToken: string | null,
  classIdOrCode: string,
  alasan: string
): Promise<string> {
  if (isSupabaseConfigured) {
    const newCode = generateRandomClassCode();
    const { error } = await supabase
      .from('kelas')
      .update({ kode_kelas: newCode })
      .eq('id', classIdOrCode);
    if (!error) return newCode;
    if (!isSchemaMissingError(error)) throw new Error(error.message);
  }
  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt) {
    const { data, error } = await supabase.rpc('admin_buat_ulang_kode_kelas', {
      p_kelas_id: classIdOrCode,
      p_alasan: alasan || null,
    });
    if (!error && data) return String(data);
    if (error && !isSchemaMissingError(error)) throw new Error(error.message);
  }
  const data = await apiFetch(`/api/admin/classes/${encodeURIComponent(classIdOrCode)}/regenerate-code`, authToken, {
    method: 'POST',
    body: JSON.stringify({ alasan }),
  });
  return String(data.newCode);
}

/* ============================================================
   4. AKTIVITAS GLOBAL & PRESENCE
============================================================ */
export interface ActivityFilterParams {
  role?: string;
  user?: string;
  classCode?: string;
  action?: string;
  from?: string;
  to?: string;
}

export async function fetchGlobalActivities(
  authToken: string | null,
  filters: ActivityFilterParams = {}
): Promise<{
  logs: GlobalActivityItem[];
  hourly: Array<{ hour: number; count: number }>;
  byRole: Record<string, number>;
}> {
  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt) {
    try {
      let query = supabase.from('log_aktivitas').select('*').order('waktu', { ascending: false }).limit(250);
      if (filters.role && filters.role !== 'all') query = query.eq('peran', filters.role);
      if (filters.action && filters.action !== 'all') query = query.ilike('aksi', `%${filters.action}%`);
      if (filters.from) query = query.gte('waktu', filters.from);
      if (filters.to) query = query.lte('waktu', `${filters.to}T23:59:59Z`);

      const { data, error } = await query;
      if (!error && data) {
        let logs: GlobalActivityItem[] = (data as any[]).map(l => ({
          id: l.id,
          waktu: l.waktu,
          aktor_id: l.aktor_id,
          aktor_nama: l.aktor_nama || l.aktor_id || 'Sistem',
          peran: l.peran || 'sistem',
          kelas_kode: l.kelas_id || null,
          aksi: l.aksi,
          keterangan: l.keterangan || '',
          ip_address: l.ip_address || null,
          metadata: l.metadata || {},
        }));

        if (filters.user && filters.user.trim()) {
          const q = filters.user.trim().toLowerCase();
          logs = logs.filter(l => l.aktor_nama.toLowerCase().includes(q) || (l.aktor_id || '').toLowerCase() === q);
        }

        const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
        const byRole: Record<string, number> = { admin: 0, guru: 0, siswa: 0, sistem: 0 };
        for (const item of logs) {
          const h = new Date(item.waktu).getHours();
          if (!Number.isNaN(h) && hourly[h]) hourly[h].count += 1;
          const r = String(item.peran || 'sistem').toLowerCase();
          byRole[r] = (byRole[r] || 0) + 1;
        }
        return { logs, hourly, byRole };
      }
    } catch (err) {
      logSupabaseApiError('Gagal memuat log aktivitas global:', err);
    }
  }

  const qs = new URLSearchParams();
  if (filters.role && filters.role !== 'all') qs.set('role', filters.role);
  if (filters.user) qs.set('user', filters.user);
  if (filters.classCode && filters.classCode !== 'all') qs.set('classCode', filters.classCode);
  if (filters.action && filters.action !== 'all') qs.set('action', filters.action);
  if (filters.from) qs.set('from', filters.from);
  if (filters.to) qs.set('to', filters.to);

  const data = await apiFetch(`/api/admin/activity?${qs.toString()}`, authToken);
  return {
    logs: data.logs || [],
    hourly: data.hourly || [],
    byRole: data.byRole || { admin: 0, guru: 0, siswa: 0, sistem: 0 },
  };
}

export async function fetchServerOnlineUsers(authToken: string | null): Promise<OnlineUserPresence[]> {
  if (!authToken) return [];
  try {
    const data = await apiFetch('/api/presence/online', authToken);
    return data.online || [];
  } catch {
    return [];
  }
}

export function exportActivitiesToCsv(rows: GlobalActivityItem[], filenamePrefix = 'mathtrace_aktivitas_global') {
  const escape = (val: unknown) => {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const header = ['Waktu', 'Aktor', 'Peran', 'Jenis Aktivitas', 'Keterangan', 'IP Address'];
  const lines = [
    header.join(','),
    ...rows.map(r => [
      escape(new Date(r.waktu).toLocaleString('id-ID')),
      escape(r.aktor_nama),
      escape(r.peran),
      escape(r.aksi),
      escape(r.keterangan),
      escape(r.ip_address || '-'),
    ].join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix}_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/* ============================================================
   5. LOG MENCURIGAKAN & ATURAN DETEKSI
============================================================ */
export async function fetchSecurityEventsAndRules(authToken: string | null): Promise<{
  events: SecurityEventItem[];
  rules: DetectionRuleItem[];
}> {
  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt) {
    try {
      const [evtRes, ruleRes] = await Promise.all([
        supabase.from('peristiwa_keamanan').select('*').order('waktu', { ascending: false }).limit(200),
        supabase.from('aturan_deteksi').select('*').order('id'),
      ]);

      if (!evtRes.error && !ruleRes.error) {
        return {
          events: (evtRes.data || []) as SecurityEventItem[],
          rules: (ruleRes.data || []) as DetectionRuleItem[],
        };
      }
    } catch (err) {
      logSupabaseApiError('Gagal memuat peristiwa keamanan:', err);
    }
  }

  const data = await apiFetch('/api/admin/security-events', authToken);
  return {
    events: data.events || [],
    rules: data.rules || [],
  };
}

export async function adminUpdateSecurityEventStatus(
  authToken: string | null,
  eventId: string,
  status: 'Baru' | 'Ditinjau' | 'Selesai' | 'Diabaikan',
  catatan?: string
): Promise<void> {
  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt) {
    const { error } = await supabase.rpc('admin_update_peristiwa', {
      p_id: eventId,
      p_status: status,
      p_catatan: catatan || null,
    });
    if (!error) return;
    if (!isSchemaMissingError(error)) throw new Error(error.message);
  }
  await apiFetch(`/api/admin/security-events/${encodeURIComponent(eventId)}/status`, authToken, {
    method: 'POST',
    body: JSON.stringify({ status, catatan: catatan || '' }),
  });
}

export async function adminRunSecurityScan(authToken: string | null): Promise<number> {
  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt) {
    const { data, error } = await supabase.rpc('jalankan_deteksi_keamanan');
    if (!error) return Number(data || 0);
    if (!isSchemaMissingError(error)) throw new Error(error.message);
  }
  const data = await apiFetch('/api/admin/security-events/scan', authToken, { method: 'POST' });
  return Number(data.detectedCount || 0);
}

export async function adminUpdateDetectionRule(
  authToken: string | null,
  ruleId: string,
  payload: { aktif: boolean; ambang_nilai: number; jendela_menit: number }
): Promise<void> {
  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt) {
    const { error } = await supabase.rpc('admin_update_aturan_deteksi', {
      p_id: ruleId,
      p_aktif: payload.aktif,
      p_ambang_nilai: payload.ambang_nilai,
      p_jendela_menit: payload.jendela_menit,
    });
    if (!error) return;
    if (!isSchemaMissingError(error)) throw new Error(error.message);
  }
  await apiFetch(`/api/admin/detection-rules/${encodeURIComponent(ruleId)}`, authToken, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/* ============================================================
   6. BACKUP & RESTORE (EDGE FUNCTION + SERVER FALLBACK)
============================================================ */
export async function adminCreateBackup(authToken: string | null): Promise<Record<string, any>> {
  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt) {
    try {
      const { data, error } = await supabase.functions.invoke('admin-backup', {
        body: {},
      });
      if (!error && data && !data.error) {
        return data;
      }
    } catch {
      // Fallback to Express backend backup route if Edge Function isn't deployed
    }
  }

  const data = await apiFetch('/api/admin/backup', authToken, { method: 'POST', body: JSON.stringify({}) });
  return data.backup;
}

export async function adminRestoreBackup(
  authToken: string | null,
  backupPayload: Record<string, any>
): Promise<{ restoredCounts: Record<string, number> }> {
  const sbJwt = await hasSupabaseJwtSession();
  if (sbJwt && backupPayload?.source !== 'server-database') {
    try {
      const { data, error } = await supabase.functions.invoke('admin-restore', {
        body: backupPayload,
      });
      if (!error && data?.success) {
        return { restoredCounts: data.restoredCounts || {} };
      }
    } catch {
      // Fallback to Express backend restore route if Edge Function isn't deployed
    }
  }

  const data = await apiFetch('/api/admin/restore', authToken, {
    method: 'POST',
    body: JSON.stringify({ backup: backupPayload }),
  });
  return { restoredCounts: data.restoredCounts || {} };
}
