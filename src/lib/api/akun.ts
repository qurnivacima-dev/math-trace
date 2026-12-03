import { supabase, isSupabaseConfigured, logSupabaseApiError } from '../supabase';
import { UserProfile } from './auth';

export interface SiswaItem {
  id: string;
  nama: string;
  kelas_id: string;
  auth_user_id: string | null;
  status: 'aktif' | 'menunggu' | 'ditolak' | 'nonaktif';
  has_pin: boolean;
  created_at: string;
}

export interface LogAktivitasItem {
  id: string;
  aktor_id: string | null;
  aktor_nama?: string | null;
  peran?: string | null;
  aksi: string;
  target_id: string | null;
  keterangan: string | null;
  metadata?: Record<string, any> | null;
  waktu: string;
}

/**
 * Guru: Mengambil daftar siswa di kelas tertentu
 */
export async function getSiswaByKelas(kelasId: string): Promise<SiswaItem[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('siswa')
    .select('id, nama, kelas_id, auth_user_id, pin_hash, status, created_at')
    .eq('kelas_id', kelasId)
    .order('nama', { ascending: true });

  if (error) {
    logSupabaseApiError('Gagal mengambil daftar siswa:', error);
    return [];
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    nama: row.nama,
    kelas_id: row.kelas_id,
    auth_user_id: row.auth_user_id,
    status: row.status,
    has_pin: Boolean(row.pin_hash),
    created_at: row.created_at,
  }));
}

/**
 * Guru: Menyetujui pendaftaran mandiri siswa
 */
export async function setujuiSiswa(siswaId: string): Promise<boolean> {
  const { error } = await supabase
    .from('siswa')
    .update({ status: 'aktif' })
    .eq('id', siswaId);

  if (error) {
    logSupabaseApiError('Gagal menyetujui siswa:', error);
    return false;
  }
  return true;
}

/**
 * Guru: Menolak pendaftaran siswa
 */
export async function tolakSiswa(siswaId: string): Promise<boolean> {
  const { error } = await supabase
    .from('siswa')
    .update({ status: 'ditolak' })
    .eq('id', siswaId);

  if (error) {
    logSupabaseApiError('Gagal menolak siswa:', error);
    return false;
  }
  return true;
}

/**
 * Guru / Admin: Mereset PIN siswa
 */
export async function resetPinSiswa(siswaId: string): Promise<boolean> {
  const { error } = await supabase.rpc('reset_pin_siswa', {
    p_siswa_id: siswaId,
  });

  if (error) {
    logSupabaseApiError('Gagal reset PIN siswa:', error);
    return false;
  }
  return true;
}

/**
 * Guru: Menambahkan siswa langsung ke kelas
 */
export async function tambahSiswaKeKelas(
  kelasId: string,
  nama: string
): Promise<SiswaItem | null> {
  const { data, error } = await supabase
    .from('siswa')
    .insert({
      kelas_id: kelasId,
      nama: nama.trim(),
      status: 'aktif',
    })
    .select()
    .single();

  if (error) {
    logSupabaseApiError('Gagal menambahkan siswa:', error);
    return null;
  }

  return {
    id: data.id,
    nama: data.nama,
    kelas_id: data.kelas_id,
    auth_user_id: data.auth_user_id,
    status: data.status,
    has_pin: false,
    created_at: data.created_at,
  };
}

/**
 * Admin: Mengambil seluruh akun Guru
 */
export async function getGuruList(): Promise<UserProfile[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('role', 'guru')
    .order('created_at', { ascending: false });

  if (error) {
    logSupabaseApiError('Gagal mengambil daftar guru:', error);
    return [];
  }

  return (data || []) as UserProfile[];
}

/**
 * Admin: Verifikasi akun guru (mengubah status ke 'aktif')
 */
export async function verifikasiGuru(guruId: string): Promise<boolean> {
  const { error } = await supabase.rpc('admin_verifikasi_guru', {
    p_guru_id: guruId,
  });

  if (error) {
    logSupabaseApiError('Gagal verifikasi guru:', error);
    return false;
  }
  return true;
}

/**
 * Admin: Menolak akun guru dengan alasan
 */
export async function tolakGuru(guruId: string, alasan: string): Promise<boolean> {
  const { error } = await supabase.rpc('admin_tolak_guru', {
    p_guru_id: guruId,
    p_alasan: alasan,
  });

  if (error) {
    logSupabaseApiError('Gagal menolak guru:', error);
    return false;
  }
  return true;
}

/**
 * Admin: Mengubah status sembarang akun (aktif / nonaktif)
 */
export async function setUserStatus(
  userId: string,
  status: 'aktif' | 'nonaktif' | 'ditolak' | 'menunggu',
  alasan?: string
): Promise<boolean> {
  const { error } = await supabase.rpc('admin_set_status', {
    p_user_id: userId,
    p_status: status,
    p_alasan: alasan || null,
  });

  if (error) {
    logSupabaseApiError('Gagal memperbarui status pengguna:', error);
    return false;
  }
  return true;
}

/**
 * Admin: Mengambil riwayat log audit aktivitas
 */
export async function getLogAktivitas(): Promise<LogAktivitasItem[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('log_aktivitas')
    .select('*')
    .order('waktu', { ascending: false })
    .limit(50);

  if (error) {
    logSupabaseApiError('Gagal memuat log aktivitas:', error);
    return [];
  }

  return (data || []) as LogAktivitasItem[];
}

/**
 * Mencatat log aktivitas baru ke Supabase melalui RPC catat_log_aktivitas
 */
export async function catatLogAktivitasSupabase(payload: {
  aktorNama: string;
  peran: 'admin' | 'guru' | 'siswa' | 'sistem';
  aksi: string;
  targetId?: string | null;
  keterangan?: string | null;
  metadata?: Record<string, any>;
}): Promise<void> {
  if (!isSupabaseConfigured) return;
  try {
    await supabase.rpc('catat_log_aktivitas', {
      p_aktor_nama: payload.aktorNama,
      p_peran: payload.peran,
      p_aksi: payload.aksi,
      p_target_id: payload.targetId || null,
      p_keterangan: payload.keterangan || null,
      p_metadata: payload.metadata || {},
    });
  } catch {
    // Non-blocking audit logging
  }
}
