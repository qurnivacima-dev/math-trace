import { supabase, isSupabaseConfigured, logSupabaseApiError } from '../supabase';
import { resolveQuestionMaxScore } from '../scoring';

export interface SoalItem {
  id: string;
  modul_id: string;
  tipe: 'essay' | 'mc' | 'true_false' | 'short_answer' | 'file_upload';
  level_pk: number;
  topik: string | null;
  pertanyaan: string;
  rubrik: string | null;
  opsi: string[];
  jawaban_benar: any;
  kesulitan: string;
  poin: number;
  urutan: number;
  gambar_paths: string[];
  is_published?: boolean;
  attachment_name?: string | null;
  attachment_type?: string | null;
  attachment_url?: string | null;
  accepted_answers?: string[];
  created_at: string;
  updated_at: string;
}

export async function getSoalByModulId(modulId: string): Promise<SoalItem[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('soal')
    .select('*')
    .eq('modul_id', modulId)
    .order('urutan', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    logSupabaseApiError('Gagal memuat butir soal:', error);
    return [];
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    modul_id: row.modul_id,
    tipe: row.tipe,
    level_pk: row.level_pk,
    topik: row.topik,
    pertanyaan: row.pertanyaan,
    rubrik: row.rubrik,
    opsi: Array.isArray(row.opsi) ? row.opsi : [],
    jawaban_benar: row.jawaban_benar,
    kesulitan: row.kesulitan,
    poin: resolveQuestionMaxScore(Number(row.poin), row.tipe),
    urutan: Number(row.urutan) || 0,
    gambar_paths: Array.isArray(row.gambar_paths) ? row.gambar_paths : [],
    is_published: row.is_published !== undefined ? Boolean(row.is_published) : true,
    attachment_name: row.attachment_name || null,
    attachment_type: row.attachment_type || null,
    attachment_url: row.attachment_url || null,
    accepted_answers: Array.isArray(row.accepted_answers) ? row.accepted_answers : [],
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));
}

export async function upsertSoal(
  soal: Partial<SoalItem> & { modul_id: string; pertanyaan: string }
): Promise<SoalItem | null> {
  if (!isSupabaseConfigured) return null;
  const payload: any = {
    modul_id: soal.modul_id,
    tipe: soal.tipe || 'essay',
    level_pk: soal.level_pk || 1,
    topik: soal.topik || null,
    pertanyaan: soal.pertanyaan.trim(),
    rubrik: soal.rubrik || null,
    opsi: soal.opsi || [],
    jawaban_benar: soal.jawaban_benar !== undefined ? soal.jawaban_benar : null,
    kesulitan: soal.kesulitan || 'Sedang',
    poin: resolveQuestionMaxScore(soal.poin, soal.tipe || 'essay'),
    urutan: soal.urutan || 0,
    gambar_paths: soal.gambar_paths || [],
    is_published: soal.is_published !== undefined ? soal.is_published : true,
    attachment_name: soal.attachment_name || null,
    attachment_type: soal.attachment_type || null,
    attachment_url: soal.attachment_url || null,
    accepted_answers: soal.accepted_answers || [],
  };

  if (soal.id) {
    payload.id = soal.id;
  }

  let { data, error } = await supabase
    .from('soal')
    .upsert(payload, { onConflict: 'id' })
    .select()
    .single();

  if (error) {
    // Fallback without extended columns if migration 5 hasn't run yet
    const basePayload = { ...payload };
    delete basePayload.is_published;
    delete basePayload.attachment_name;
    delete basePayload.attachment_type;
    delete basePayload.attachment_url;
    delete basePayload.accepted_answers;
    const retry = await supabase
      .from('soal')
      .upsert(basePayload, { onConflict: 'id' })
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    logSupabaseApiError('Gagal menyimpan soal:', error);
    return null;
  }

  return data as SoalItem;
}

export async function toggleSoalPublished(id: string, isPublished: boolean): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { error } = await supabase
    .from('soal')
    .update({ is_published: isPublished })
    .eq('id', id);
  if (error) {
    logSupabaseApiError('Gagal mengubah status publikasi soal:', error);
    return false;
  }
  return true;
}

export async function deleteSoal(id: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;

  try {
    await supabase.from('nilai').delete().eq('soal_id', id);
  } catch {
    // Optional table/column in some deployments
  }

  const { error: jawabanErr } = await supabase
    .from('jawaban_siswa')
    .delete()
    .eq('soal_id', id);
  if (jawabanErr) {
    logSupabaseApiError('Gagal menghapus jawaban terkait soal:', jawabanErr);
    return false;
  }

  try {
    await supabase.from('paket_soal').delete().eq('soal_id', id);
  } catch {
    // Optional table in some deployments
  }

  const { error } = await supabase.from('soal').delete().eq('id', id);
  if (error) {
    logSupabaseApiError('Gagal menghapus soal:', error);
    return false;
  }
  return true;
}
