import { supabase, isSupabaseConfigured, logSupabaseApiError } from '../supabase';
import { StudentAccount } from '../../types';

export interface KelasItem {
  id: string;
  nama: string;
  tingkat: string;
  guru_id: string;
  kode_kelas: string;
  pendaftaran_dibuka: boolean;
  created_at: string;
  student_count?: number;
}

export async function getKelasList(): Promise<KelasItem[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('kelas')
    .select(`
      id,
      nama,
      tingkat,
      guru_id,
      kode_kelas,
      pendaftaran_dibuka,
      created_at,
      siswa:siswa(count)
    `)
    .order('created_at', { ascending: false });

  if (error) {
    logSupabaseApiError('Gagal mengambil daftar kelas:', error);
    return [];
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    nama: row.nama,
    tingkat: row.tingkat,
    guru_id: row.guru_id,
    kode_kelas: row.kode_kelas,
    pendaftaran_dibuka: row.pendaftaran_dibuka,
    created_at: row.created_at,
    student_count: Array.isArray(row.siswa)
      ? row.siswa[0]?.count || 0
      : row.siswa?.count || 0,
  }));
}

export async function createKelas(payload: {
  nama: string;
  tingkat?: string;
  kode_kelas?: string;
  pendaftaran_dibuka?: boolean;
}): Promise<KelasItem | null> {
  if (!isSupabaseConfigured) return null;
  const { data: userData } = await supabase.auth.getUser();
  if (!userData?.user) return null;

  const insertData: Record<string, any> = {
    guru_id: userData.user.id,
    nama: payload.nama.trim(),
    tingkat: payload.tingkat || 'Fase E / Kelas X',
    pendaftaran_dibuka: payload.pendaftaran_dibuka ?? true,
  };
  if (payload.kode_kelas?.trim()) {
    insertData.kode_kelas = payload.kode_kelas.trim().toUpperCase();
  }

  const { data, error } = await supabase
    .from('kelas')
    .insert(insertData)
    .select()
    .single();

  if (error) {
    logSupabaseApiError('Gagal membuat kelas baru:', error);
    return null;
  }

  return data as KelasItem;
}

export async function updateKelas(
  id: string,
  patch: Partial<{ nama: string; tingkat: string; pendaftaran_dibuka: boolean }>
): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { error } = await supabase
    .from('kelas')
    .update(patch)
    .eq('id', id);

  if (error) {
    logSupabaseApiError('Gagal memperbarui data kelas:', error);
    return false;
  }
  return true;
}

export async function updateKelasByCode(
  kodeKelas: string,
  patch: Partial<{ nama: string; tingkat: string; pendaftaran_dibuka: boolean }>
): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const cleanCode = kodeKelas.trim();
  if (!cleanCode) return false;
  const { error } = await supabase
    .from('kelas')
    .update(patch)
    .eq('kode_kelas', cleanCode);

  if (error) {
    logSupabaseApiError('Gagal memperbarui kelas berdasarkan kode:', error);
    return false;
  }
  return true;
}

export async function deleteKelas(id: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { error } = await supabase.from('kelas').delete().eq('id', id);
  if (error) {
    logSupabaseApiError('Gagal menghapus kelas:', error);
    return false;
  }
  return true;
}

export async function deleteKelasByCode(kodeKelas: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const cleanCode = kodeKelas.trim();
  if (!cleanCode) return false;
  const { error } = await supabase.from('kelas').delete().eq('kode_kelas', cleanCode);
  if (error) {
    logSupabaseApiError('Gagal menghapus kelas berdasarkan kode:', error);
    return false;
  }
  return true;
}

export async function regenerateKodeKelas(kelasId: string): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  const { data, error } = await supabase.rpc('buat_ulang_kode_kelas', {
    p_kelas_id: kelasId,
  });

  if (error) {
    logSupabaseApiError('Gagal generate ulang kode kelas:', error);
    return null;
  }

  return data as string;
}

export async function togglePendaftaranKelas(
  kelasId: string,
  dibuka: boolean
): Promise<boolean> {
  return updateKelas(kelasId, { pendaftaran_dibuka: dibuka });
}

export async function getAllSiswaAccountsFromSupabase(): Promise<StudentAccount[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('siswa')
    .select(`
      id,
      nama,
      username,
      kelas_id,
      status,
      created_at,
      kelas:kelas_id (
        id,
        nama,
        kode_kelas
      )
    `)
    .order('created_at', { ascending: false });

  if (error) {
    // Fallback without username if migration 5 hasn't run yet
    const fallback = await supabase
      .from('siswa')
      .select('id, nama, kelas_id, status, created_at, kelas:kelas_id(id, nama, kode_kelas)')
      .order('created_at', { ascending: false });
    if (fallback.error) {
      logSupabaseApiError('Gagal memuat akun siswa dari Supabase:', fallback.error);
      return [];
    }
    return (fallback.data || []).map((row: any) => ({
      id: row.id,
      username: row.nama.toLowerCase().replace(/\s+/g, ''),
      name: row.nama,
      role: 'siswa',
      classCode: row.kelas?.kode_kelas || '12345E',
      className: row.kelas?.nama || 'X-A',
      status: row.status === 'nonaktif' || row.status === 'ditolak' ? 'inactive' : 'active',
      createdAt: row.created_at,
    }));
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    username: row.username || row.nama.toLowerCase().replace(/\s+/g, ''),
    name: row.nama,
    role: 'siswa',
    classCode: row.kelas?.kode_kelas || '12345E',
    className: row.kelas?.nama || 'X-A',
    status: row.status === 'nonaktif' || row.status === 'ditolak' ? 'inactive' : 'active',
    createdAt: row.created_at,
  }));
}

export async function ensureKelasInSupabase(payload: {
  kode_kelas: string;
  nama?: string;
  tingkat?: string;
}): Promise<KelasItem | null> {
  if (!isSupabaseConfigured) return null;
  const cleanCode = payload.kode_kelas.trim().toUpperCase();
  if (!cleanCode) return null;

  const { data: existing } = await supabase
    .from('kelas')
    .select('id, nama, tingkat, guru_id, kode_kelas, pendaftaran_dibuka, created_at')
    .ilike('kode_kelas', cleanCode)
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    return existing as KelasItem;
  }

  return createKelas({
    nama: payload.nama?.trim() || cleanCode,
    tingkat: payload.tingkat || 'Fase E / Kelas X',
    kode_kelas: cleanCode,
    pendaftaran_dibuka: true,
  });
}

export async function createSiswaAkunSupabase(payload: {
  name: string;
  username: string;
  password: string;
  kelasId: string;
}): Promise<{ success: boolean; student?: StudentAccount; message?: string; unavailable?: boolean }> {
  if (!isSupabaseConfigured) return { success: false, unavailable: true };
  const { data, error } = await supabase.rpc('guru_create_siswa_akun', {
    p_nama: payload.name.trim(),
    p_username: payload.username.trim(),
    p_password: payload.password,
    p_kelas_id: payload.kelasId,
  });

  if (error) {
    const msg = String(error.message || '').toLowerCase();
    const isMissingRpc =
      error.code === 'PGRST202' ||
      error.code === '42883' ||
      msg.includes('could not find the function') ||
      msg.includes('does not exist');
    return { success: false, message: error.message, unavailable: isMissingRpc };
  }
  if (!data?.success) {
    return { success: false, message: data?.message || 'Gagal membuat akun siswa.' };
  }
  return { success: true, student: data.student as StudentAccount };
}

export async function updateSiswaAkunSupabase(payload: {
  id: string;
  name: string;
  username: string;
  kelasId: string;
  status: 'active' | 'inactive';
  newPassword?: string;
}): Promise<{ success: boolean; student?: StudentAccount; message?: string; unavailable?: boolean }> {
  if (!isSupabaseConfigured) return { success: false, unavailable: true };
  const { data, error } = await supabase.rpc('guru_update_siswa_akun', {
    p_siswa_id: payload.id,
    p_nama: payload.name.trim(),
    p_username: payload.username.trim(),
    p_kelas_id: payload.kelasId,
    p_status: payload.status,
    p_new_password: payload.newPassword?.trim() || null,
  });

  if (error) {
    const msg = String(error.message || '').toLowerCase();
    const isMissingRpc =
      error.code === 'PGRST202' ||
      error.code === '42883' ||
      msg.includes('could not find the function') ||
      msg.includes('does not exist');
    return { success: false, message: error.message, unavailable: isMissingRpc };
  }
  if (!data?.success) {
    return { success: false, message: data?.message || 'Gagal memperbarui akun siswa.' };
  }
  return { success: true, student: data.student as StudentAccount };
}

export async function deleteSiswaAkunSupabase(id: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { data, error } = await supabase.rpc('guru_delete_siswa_akun', {
    p_siswa_id: id,
  });
  if (error) {
    logSupabaseApiError('Gagal menghapus siswa di Supabase:', error);
    return false;
  }
  return Boolean(data);
}
