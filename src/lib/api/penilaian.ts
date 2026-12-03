import { supabase, isSupabaseConfigured, logSupabaseApiError } from '../supabase';
import { ResponseItem } from '../../types';

export interface PenilaianItem {
  pengerjaan_id: string;
  skor_per_soal: Record<string, number>;
  total: number;
  umpan_balik: string | null;
  level_pk: number;
  dinilai_oleh: string;
  dinilai_at: string;
  terverifikasi_guru?: boolean;
  rekomendasi_remedial?: boolean;
  skor_manual?: number | null;
}

export async function getPenilaianByPengerjaanId(pengerjaanId: string): Promise<PenilaianItem | null> {
  const { data, error } = await supabase
    .from('penilaian')
    .select('*')
    .eq('pengerjaan_id', pengerjaanId)
    .maybeSingle();

  if (error || !data) return null;
  return data as PenilaianItem;
}

export async function simpanPenilaianGuru(
  pengerjaanId: string,
  payload: {
    skor_per_soal: Record<string, number>;
    total: number;
    umpan_balik?: string;
    level_pk?: number;
    responses?: ResponseItem[];
    manualScore?: number;
    remedial?: boolean;
    teacherVerified?: boolean;
  }
): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const upsertData: Record<string, any> = {
    pengerjaan_id: pengerjaanId,
    skor_per_soal: payload.skor_per_soal,
    total: payload.total,
    umpan_balik: payload.umpan_balik || null,
    level_pk: payload.level_pk || 3,
    dinilai_oleh: 'guru',
    dinilai_at: new Date().toISOString(),
    terverifikasi_guru: payload.teacherVerified ?? true,
    rekomendasi_remedial: Boolean(payload.remedial),
    skor_manual: payload.manualScore ?? null,
  };

  let { error } = await supabase.from('penilaian').upsert(upsertData);

  if (error) {
    // Fallback without migration 5 columns
    delete upsertData.terverifikasi_guru;
    delete upsertData.rekomendasi_remedial;
    delete upsertData.skor_manual;
    const retry = await supabase.from('penilaian').upsert(upsertData);
    error = retry.error;
  }

  if (error) {
    logSupabaseApiError('Gagal menyimpan penilaian guru:', error);
    return false;
  }

  // Update status pengerjaan menjadi 'dinilai' (serta jawaban ter-update bila ada komentar/nilai per soal)
  const pengerjaanPatch: Record<string, any> = { status: 'dinilai', status_nilai: 'graded' };
  if (payload.responses) {
    pengerjaanPatch.jawaban = payload.responses;
  }

  const { error: pgErr } = await supabase
    .from('pengerjaan')
    .update(pengerjaanPatch)
    .eq('id', pengerjaanId);

  if (pgErr) {
    await supabase
      .from('pengerjaan')
      .update({ status: 'dinilai', ...(payload.responses ? { jawaban: payload.responses } : {}) })
      .eq('id', pengerjaanId);
  }

  return true;
}

export async function evaluasiEsaiDenganAI(payload: {
  pengerjaan_id?: string;
  soal_id: string;
  jawaban_esai: string;
  pertanyaan: string;
  rubrik?: string;
  poin_maksimal?: number;
}): Promise<{ skor: number; umpan_balik: string; level_pk: number } | null> {
  try {
    const { data, error } = await supabase.functions.invoke('nilai-esai-ai', {
      body: payload,
    });

    if (error || !data) {
      console.warn('Gagal memanggil fungsi penilaian esai AI:', error?.message);
      return null;
    }

    return {
      skor: Number(data.skor) || 0,
      umpan_balik: data.umpan_balik || 'Telah dievaluasi oleh asisten AI.',
      level_pk: Number(data.level_pk) || 3,
    };
  } catch (err) {
    console.warn('Error saat evaluasi AI:', err);
    return null;
  }
}
