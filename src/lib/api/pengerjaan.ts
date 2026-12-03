import { supabase, isSupabaseConfigured, logSupabaseApiError } from '../supabase';
import { AssessmentSubmission } from '../../types';

export interface PengerjaanRecord {
  id: string;
  penerbitan_id: string | null;
  latihan_id?: string | null;
  modul_id?: string | null;
  siswa_id: string;
  snapshot_soal: any[];
  jawaban: any[];
  status: 'draf' | 'dikirim' | 'dinilai';
  mulai_at: string;
  kirim_at: string | null;
  created_at: string;
  siswa?: {
    id: string;
    nama: string;
    username?: string | null;
    kelas?: {
      id: string;
      nama: string;
      kode_kelas: string;
    } | null;
  };
  penilaian?: {
    total: number;
    skor_per_soal: Record<string, number>;
    umpan_balik: string | null;
    level_pk: number;
    dinilai_oleh: string;
    terverifikasi_guru?: boolean;
    rekomendasi_remedial?: boolean;
    skor_manual?: number | null;
  };
}

/**
 * Siswa memulai ujian:
 * Memanggil RPC mulai_pengerjaan yang membersihkan rubrik & jawaban_benar dari snapshot_soal
 */
export async function mulaiUjian(penerbitanId: string): Promise<{
  success: boolean;
  pengerjaan?: PengerjaanRecord;
  message?: string;
}> {
  const { data, error } = await supabase.rpc('mulai_pengerjaan', {
    p_penerbitan_id: penerbitanId,
  });

  if (error) {
    return { success: false, message: error.message };
  }

  return { success: true, pengerjaan: data as PengerjaanRecord };
}

/**
 * Siswa menyimpan progres draf jawaban secara periodik (auto-save)
 */
export async function simpanDrafJawaban(
  pengerjaanId: string,
  jawaban: any[]
): Promise<boolean> {
  const { error } = await supabase
    .from('pengerjaan')
    .update({ jawaban })
    .eq('id', pengerjaanId)
    .eq('status', 'draf');

  if (error) {
    logSupabaseApiError('Gagal auto-save draf jawaban:', error);
    return false;
  }
  return true;
}

/**
 * Siswa mengumpulkan pengerjaan ujian secara final
 * Memanggil RPC kirim_pengerjaan dengan validasi batas waktu di server
 */
export async function kirimUjian(
  pengerjaanId: string,
  jawaban: any[]
): Promise<{ success: boolean; total_skor?: number; message?: string }> {
  const { data, error } = await supabase.rpc('kirim_pengerjaan', {
    p_pengerjaan_id: pengerjaanId,
    p_jawaban: jawaban,
  });

  if (error) {
    return { success: false, message: error.message };
  }

  return {
    success: true,
    total_skor: data?.total_skor,
    message: data?.message || 'Jawaban berhasil dikirim.',
  };
}

/**
 * Mengambil data pengerjaan milik siswa saat ini untuk suatu ujian
 */
export async function getPengerjaanSiswa(penerbitanId: string): Promise<PengerjaanRecord | null> {
  const { data, error } = await supabase
    .from('pengerjaan')
    .select(`
      *,
      penilaian:penilaian (
        total,
        skor_per_soal,
        umpan_balik,
        level_pk,
        dinilai_oleh
      )
    `)
    .eq('penerbitan_id', penerbitanId)
    .maybeSingle();

  if (error || !data) return null;
  return data as PengerjaanRecord;
}

/**
 * Guru mengambil seluruh pengerjaan siswa pada suatu penerbitan ujian
 */
export async function getPengerjaanByPenerbitan(
  penerbitanId: string
): Promise<PengerjaanRecord[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('pengerjaan')
    .select(`
      *,
      siswa:siswa_id (
        id,
        nama
      ),
      penilaian:penilaian (
        total,
        skor_per_soal,
        umpan_balik,
        level_pk,
        dinilai_oleh
      )
    `)
    .eq('penerbitan_id', penerbitanId)
    .order('kirim_at', { ascending: false, nullsFirst: false });

  if (error) {
    logSupabaseApiError('Gagal memuat daftar pengumpulan siswa:', error);
    return [];
  }

  return (data || []) as PengerjaanRecord[];
}

/**
 * Mengambil seluruh submission (pengerjaan + penilaian) yang terlihat oleh user saat ini via RLS
 */
export async function getAllSubmissionsFromSupabase(): Promise<AssessmentSubmission[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('pengerjaan')
    .select(`
      *,
      siswa:siswa_id (
        id,
        nama,
        username,
        kelas:kelas_id (
          id,
          nama,
          kode_kelas
        )
      ),
      penilaian:penilaian (
        total,
        skor_per_soal,
        umpan_balik,
        level_pk,
        dinilai_oleh,
        terverifikasi_guru,
        rekomendasi_remedial,
        skor_manual
      ),
      penerbitan:penerbitan_id (
        id,
        judul,
        paket:paket_id (
          id,
          judul,
          topik,
          modul_id
        )
      ),
      latihan:latihan_id (
        id,
        judul,
        modul_id
      )
    `)
    .order('created_at', { ascending: false });

  if (error) {
    logSupabaseApiError('Gagal memuat seluruh pengumpulan siswa:', error);
    return [];
  }

  return (data || []).map((row: any) => {
    const penilaian = Array.isArray(row.penilaian) ? row.penilaian[0] : row.penilaian;
    const responses = Array.isArray(row.jawaban) ? row.jawaban : [];
    const totalQuestions = row.total_soal || responses.length;
    const correctCount = row.jumlah_benar ?? responses.filter((r: any) => r?.correct).length;
    const incorrectCount = row.jumlah_salah ?? Math.max(0, totalQuestions - correctCount);

    return {
      id: row.id,
      caseId: row.modul_id || row.latihan?.modul_id || row.penerbitan?.paket?.modul_id || row.penerbitan_id || '',
      caseTitle: row.judul_tugas || row.latihan?.judul || row.penerbitan?.judul || row.penerbitan?.paket?.judul || 'Asesmen Matematika',
      caseTopic: row.topik_tugas || row.penerbitan?.paket?.topik || (row.latihan_id ? 'Latihan Terbuka' : 'Asesmen'),
      exerciseId: row.latihan_id || undefined,
      submissionType: row.tipe_submisi === 'exercise' || row.latihan_id ? 'exercise' : 'case',
      studentName: row.siswa?.nama || 'Siswa',
      studentClass: row.kelas_nama || row.siswa?.kelas?.nama || 'Kelas X-A',
      absentNumber: '01',
      classCode: row.kelas_kode || row.siswa?.kelas?.kode_kelas || '12345E',
      score: Number(penilaian?.total ?? 0),
      manualScore: typeof penilaian?.skor_manual === 'number' ? penilaian.skor_manual : undefined,
      totalQuestions,
      correctCount,
      incorrectCount,
      responses,
      attachmentName: row.attachment_name || undefined,
      attachmentType: row.attachment_type || undefined,
      attachmentUrl: row.attachment_url || undefined,
      studentNote: row.catatan_siswa || undefined,
      gradingStatus: row.status === 'dinilai' || row.status_nilai === 'graded' ? 'graded' : 'pending_manual',
      submittedAt: row.kirim_at || row.created_at,
      teacherVerified: Boolean(penilaian?.terverifikasi_guru),
      teacherFeedback: penilaian?.umpan_balik || undefined,
      remedialRecommended: Boolean(penilaian?.rekomendasi_remedial),
    };
  });
}

/**
 * Siswa mengirim hasil asesmen/latihan ke Supabase melalui RPC aman
 */
export async function submitStudentResultSupabase(payload: {
  id: string;
  studentId: string;
  penerbitanId?: string | null;
  exerciseId?: string | null;
  caseId?: string | null;
  submissionType: 'case' | 'exercise';
  caseTitle: string;
  caseTopic: string;
  classCode: string;
  studentClass: string;
  responses: any[];
  score: number;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  gradingStatus: 'graded' | 'pending_manual';
  attachmentName?: string;
  attachmentType?: string;
  attachmentUrl?: string;
  studentNote?: string;
  remedialRecommended?: boolean;
}): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const isUuid = (v?: string | null) => Boolean(v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v));
  if (!isUuid(payload.studentId)) return false;

  const { data, error } = await supabase.rpc('siswa_submit_hasil', {
    p_id: payload.id,
    p_siswa_id: payload.studentId,
    p_penerbitan_id: isUuid(payload.penerbitanId) ? payload.penerbitanId : null,
    p_latihan_id: isUuid(payload.exerciseId) ? payload.exerciseId : null,
    p_modul_id: isUuid(payload.caseId) ? payload.caseId : null,
    p_tipe_submisi: payload.submissionType,
    p_judul_tugas: payload.caseTitle,
    p_topik_tugas: payload.caseTopic,
    p_kelas_kode: payload.classCode,
    p_kelas_nama: payload.studentClass,
    p_jawaban: payload.responses,
    p_skor: payload.score,
    p_total_soal: payload.totalQuestions,
    p_jumlah_benar: payload.correctCount,
    p_jumlah_salah: payload.incorrectCount,
    p_status_nilai: payload.gradingStatus,
    p_attachment_name: payload.attachmentName || null,
    p_attachment_type: payload.attachmentType || null,
    p_attachment_url: payload.attachmentUrl || null,
    p_catatan_siswa: payload.studentNote || null,
    p_rekomendasi_remedial: Boolean(payload.remedialRecommended),
  });

  if (error) {
    logSupabaseApiError('Gagal mengirim hasil ke Supabase:', error);
    return false;
  }
  return Boolean(data?.success);
}
