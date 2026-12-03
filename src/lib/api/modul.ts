import { supabase, isSupabaseConfigured, logSupabaseApiError } from '../supabase';

export interface ModulItem {
  id: string;
  guru_id: string;
  judul: string;
  kelas: string | null;
  topik: string | null;
  deskripsi: string | null;
  class_code?: string | null;
  created_at: string;
  updated_at: string;
  soal_count?: number;
}

export async function getModulList(): Promise<ModulItem[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('modul')
    .select(`
      id,
      guru_id,
      judul,
      kelas,
      topik,
      deskripsi,
      class_code,
      created_at,
      updated_at,
      soal:soal(count)
    `)
    .order('created_at', { ascending: false });

  if (error) {
    // Fallback jika kolom class_code belum dimigrasi
    const fallback = await supabase
      .from('modul')
      .select('id, guru_id, judul, kelas, topik, deskripsi, created_at, updated_at, soal:soal(count)')
      .order('created_at', { ascending: false });
    if (fallback.error) {
      logSupabaseApiError('Gagal mengambil daftar modul:', fallback.error);
      return [];
    }
    return (fallback.data || []).map((row: any) => ({
      id: row.id,
      guru_id: row.guru_id,
      judul: row.judul,
      kelas: row.kelas,
      topik: row.topik,
      deskripsi: row.deskripsi,
      created_at: row.created_at,
      updated_at: row.updated_at,
      soal_count: Array.isArray(row.soal) ? row.soal[0]?.count || 0 : row.soal?.count || 0,
    }));
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    guru_id: row.guru_id,
    judul: row.judul,
    kelas: row.kelas,
    topik: row.topik,
    deskripsi: row.deskripsi,
    class_code: row.class_code || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    soal_count: Array.isArray(row.soal) ? row.soal[0]?.count || 0 : row.soal?.count || 0,
  }));
}

export async function getModulById(id: string): Promise<ModulItem | null> {
  const { data, error } = await supabase
    .from('modul')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error || !data) return null;
  return data as ModulItem;
}

export async function createModul(payload: {
  id?: string;
  judul: string;
  kelas?: string;
  topik?: string;
  deskripsi?: string;
  class_code?: string;
  guru_id?: string;
}): Promise<ModulItem | null> {
  if (!isSupabaseConfigured) return null;
  let guruId = payload.guru_id;
  if (!guruId) {
    try {
      const { data: userData } = await supabase.auth.getUser();
      guruId = userData?.user?.id;
    } catch {}
  }
  if (!guruId) {
    try {
      const rawUser = sessionStorage.getItem('user');
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        if (parsed?.id) guruId = parsed.id;
      }
    } catch {}
  }
  if (!guruId) {
    try {
      const { data: profs } = await supabase.from('profiles').select('id').limit(1);
      if (profs && profs.length > 0) {
        guruId = profs[0].id;
      }
    } catch {}
  }
  if (!guruId) return null;

  const insertPayload: Record<string, any> = {
    guru_id: guruId,
    judul: payload.judul.trim(),
    kelas: payload.kelas || 'Fase E / Kelas X',
    topik: payload.topik || null,
    deskripsi: payload.deskripsi || null,
    class_code: payload.class_code || null,
  };
  if (payload.id) insertPayload.id = payload.id;

  let { data, error } = await supabase
    .from('modul')
    .upsert(insertPayload, { onConflict: 'id' })
    .select()
    .single();

  if (error) {
    // Retry without class_code if column hasn't been added yet
    delete insertPayload.class_code;
    const retry = await supabase.from('modul').upsert(insertPayload, { onConflict: 'id' }).select().single();
    if (retry.error) {
      logSupabaseApiError('Gagal membuat modul:', retry.error);
      return null;
    }
    data = retry.data;
  }

  return data as ModulItem;
}

export async function updateModul(
  id: string,
  patch: Partial<{ judul: string; kelas: string; topik: string; deskripsi: string; class_code: string | null }>
): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { error } = await supabase
    .from('modul')
    .update(patch)
    .eq('id', id);

  if (error) {
    logSupabaseApiError('Gagal memperbarui modul:', error);
    return false;
  }
  return true;
}

export async function deleteModul(id: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { error } = await supabase
    .from('modul')
    .delete()
    .eq('id', id);

  if (error) {
    logSupabaseApiError('Gagal menghapus modul:', error);
    return false;
  }
  return true;
}
