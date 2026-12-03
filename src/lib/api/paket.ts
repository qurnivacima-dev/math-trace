import { supabase, isSupabaseConfigured, logSupabaseApiError } from '../supabase';
import { Exercise, ExerciseStatus } from '../../types';

export interface PaketAsesmenItem {
  id: string;
  guru_id: string;
  judul: string;
  topik: string | null;
  deskripsi: string | null;
  modul_id?: string | null;
  nilai_kkm?: number;
  acak_soal?: boolean;
  created_at: string;
  total_soal?: number;
}

export interface PenerbitanItem {
  id: string;
  paket_id: string;
  kelas_id: string;
  judul?: string | null;
  mulai: string;
  selesai: string | null;
  durasi_menit: number;
  tampilkan_pembahasan: boolean;
  status: 'draf' | 'terbit' | 'selesai' | 'dikunci';
  created_at: string;
  paket?: {
    id: string;
    judul: string;
    topik: string | null;
    modul_id?: string | null;
    nilai_kkm?: number;
    acak_soal?: boolean;
    paket_soal?: Array<{ soal_id: string; urutan: number }>;
  };
  kelas?: {
    id: string;
    nama: string;
    tingkat: string;
    kode_kelas?: string;
  };
}

export async function getPaketList(): Promise<PaketAsesmenItem[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('paket_asesmen')
    .select(`
      id,
      guru_id,
      judul,
      topik,
      deskripsi,
      created_at,
      paket_soal(count)
    `)
    .order('created_at', { ascending: false });

  if (error) {
    logSupabaseApiError('Gagal mengambil daftar paket asesmen:', error);
    return [];
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    guru_id: row.guru_id,
    judul: row.judul,
    topik: row.topik,
    deskripsi: row.deskripsi,
    created_at: row.created_at,
    total_soal: Array.isArray(row.paket_soal)
      ? row.paket_soal[0]?.count || 0
      : row.paket_soal?.count || 0,
  }));
}

export async function createPaketWithSoal(
  paket: {
    judul: string;
    topik?: string;
    deskripsi?: string;
    modul_id?: string;
    nilai_kkm?: number;
    acak_soal?: boolean;
  },
  soalIds: string[]
): Promise<PaketAsesmenItem | null> {
  if (!isSupabaseConfigured) return null;
  const { data: userData } = await supabase.auth.getUser();
  if (!userData?.user) return null;

  const insertPayload: Record<string, any> = {
    guru_id: userData.user.id,
    judul: paket.judul.trim(),
    topik: paket.topik || null,
    deskripsi: paket.deskripsi || null,
    modul_id: paket.modul_id || null,
    nilai_kkm: paket.nilai_kkm ?? 75,
    acak_soal: Boolean(paket.acak_soal),
  };

  let { data: paketRow, error: paketErr } = await supabase
    .from('paket_asesmen')
    .insert(insertPayload)
    .select()
    .single();

  if (paketErr) {
    delete insertPayload.modul_id;
    delete insertPayload.nilai_kkm;
    delete insertPayload.acak_soal;
    const retry = await supabase.from('paket_asesmen').insert(insertPayload).select().single();
    paketRow = retry.data;
    paketErr = retry.error;
  }

  if (paketErr || !paketRow) {
    logSupabaseApiError('Gagal membuat paket asesmen:', paketErr);
    return null;
  }

  if (soalIds.length > 0) {
    const relRows = soalIds.map((soalId, idx) => ({
      paket_id: paketRow.id,
      soal_id: soalId,
      urutan: idx + 1,
    }));

    const { error: relErr } = await supabase.from('paket_soal').insert(relRows);
    if (relErr) {
      logSupabaseApiError('Gagal menautkan butir soal ke paket:', relErr);
    }
  }

  return paketRow as PaketAsesmenItem;
}

export async function getPenerbitanList(kelasId?: string): Promise<PenerbitanItem[]> {
  if (!isSupabaseConfigured) return [];
  let query = supabase
    .from('penerbitan')
    .select(`
      id,
      paket_id,
      kelas_id,
      judul,
      mulai,
      selesai,
      durasi_menit,
      tampilkan_pembahasan,
      status,
      created_at,
      paket:paket_id (
        id,
        judul,
        topik,
        modul_id,
        nilai_kkm,
        acak_soal,
        paket_soal (
          soal_id,
          urutan
        )
      ),
      kelas:kelas_id (
        id,
        nama,
        tingkat,
        kode_kelas
      )
    `)
    .order('created_at', { ascending: false });

  if (kelasId) {
    query = query.eq('kelas_id', kelasId);
  }

  let { data, error } = await query;
  if (error) {
    // Fallback query without migration 5 columns
    let fallbackQ = supabase
      .from('penerbitan')
      .select(`
        id,
        paket_id,
        kelas_id,
        mulai,
        selesai,
        durasi_menit,
        tampilkan_pembahasan,
        status,
        created_at,
        paket:paket_id (
          id,
          judul,
          topik,
          paket_soal (
            soal_id,
            urutan
          )
        ),
        kelas:kelas_id (
          id,
          nama,
          tingkat,
          kode_kelas
        )
      `)
      .order('created_at', { ascending: false });
    if (kelasId) fallbackQ = fallbackQ.eq('kelas_id', kelasId);
    const retry = await fallbackQ;
    data = retry.data as any;
    error = retry.error;
  }

  if (error) {
    logSupabaseApiError('Gagal memuat daftar ujian/penerbitan:', error);
    return [];
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    paket_id: row.paket_id,
    kelas_id: row.kelas_id,
    judul: row.judul || null,
    mulai: row.mulai,
    selesai: row.selesai,
    durasi_menit: row.durasi_menit,
    tampilkan_pembahasan: row.tampilkan_pembahasan,
    status: row.status,
    created_at: row.created_at,
    paket: row.paket,
    kelas: row.kelas,
  }));
}

export async function terbitkanUjian(payload: {
  id?: string;
  paket_id: string;
  kelas_id: string;
  judul?: string;
  mulai?: string;
  selesai?: string;
  durasi_menit?: number;
  tampilkan_pembahasan?: boolean;
}): Promise<PenerbitanItem | null> {
  if (!isSupabaseConfigured) return null;
  const insertData: Record<string, any> = {
    paket_id: payload.paket_id,
    kelas_id: payload.kelas_id,
    judul: payload.judul || null,
    mulai: payload.mulai || new Date().toISOString(),
    selesai: payload.selesai || null,
    durasi_menit: payload.durasi_menit || 60,
    tampilkan_pembahasan: payload.tampilkan_pembahasan ?? false,
    status: 'terbit',
  };
  if (payload.id) insertData.id = payload.id;

  let { data, error } = await supabase
    .from('penerbitan')
    .insert(insertData)
    .select(`
      id,
      paket_id,
      kelas_id,
      mulai,
      selesai,
      durasi_menit,
      tampilkan_pembahasan,
      status,
      created_at
    `)
    .single();

  if (error && insertData.judul !== undefined) {
    delete insertData.judul;
    const retry = await supabase
      .from('penerbitan')
      .insert(insertData)
      .select('id, paket_id, kelas_id, mulai, selesai, durasi_menit, tampilkan_pembahasan, status, created_at')
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    logSupabaseApiError('Gagal menerbitkan ujian:', error);
    return null;
  }

  return data as PenerbitanItem;
}

export async function updateStatusPenerbitan(
  penerbitanId: string,
  status: 'draf' | 'terbit' | 'selesai' | 'dikunci'
): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { error } = await supabase
    .from('penerbitan')
    .update({ status })
    .eq('id', penerbitanId);

  if (error) {
    logSupabaseApiError('Gagal mengubah status ujian:', error);
    return false;
  }
  return true;
}

/* ============================================================
   LATIHAN / EXERCISES CRUD (SUPABASE)
============================================================ */
export async function getLatihanList(): Promise<Exercise[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('latihan')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    logSupabaseApiError('Gagal memuat daftar latihan:', error);
    return [];
  }

  return (data || []).map((row: any) => ({
    id: row.id,
    title: row.judul,
    description: row.deskripsi || '',
    caseId: row.modul_id || '',
    targetClassCodes: Array.isArray(row.target_class_codes) ? row.target_class_codes : [],
    status: (['draft', 'active', 'locked', 'completed'].includes(row.status)
      ? row.status
      : 'active') as ExerciseStatus,
    fileName: row.file_name || undefined,
    fileType: row.file_type || undefined,
    fileSize: typeof row.file_size === 'number' ? row.file_size : undefined,
    fileDataUrl: row.file_data_url || undefined,
    questionIds: Array.isArray(row.question_ids) ? row.question_ids : [],
    shuffleQuestions: Boolean(row.shuffle_questions),
    durationMinutes: Number(row.duration_minutes) || 45,
    startAt: row.start_at || undefined,
    deadlineAt: row.deadline_at || undefined,
    allowLate: Boolean(row.allow_late),
    createdBy: row.guru_id || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
  }));
}

export async function upsertLatihanSupabase(ex: Exercise): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { data: userData } = await supabase.auth.getUser();
  if (!userData?.user) return false;

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ex.caseId || '');
  const { error } = await supabase.from('latihan').upsert(
    {
      id: ex.id,
      guru_id: userData.user.id,
      modul_id: isUuid ? ex.caseId : null,
      judul: ex.title,
      deskripsi: ex.description || '',
      target_class_codes: ex.targetClassCodes || [],
      status: ex.status,
      file_name: ex.fileName || null,
      file_type: ex.fileType || null,
      file_size: ex.fileSize || null,
      file_data_url: ex.fileDataUrl || null,
      question_ids: ex.questionIds || [],
      shuffle_questions: Boolean(ex.shuffleQuestions),
      duration_minutes: ex.durationMinutes || 45,
      start_at: ex.startAt || null,
      deadline_at: ex.deadlineAt || null,
      allow_late: Boolean(ex.allowLate),
    },
    { onConflict: 'id' }
  );

  if (error) {
    logSupabaseApiError('Gagal menyimpan latihan ke Supabase:', error);
    return false;
  }
  return true;
}

export async function updateLatihanStatusSupabase(id: string, status: ExerciseStatus): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { error } = await supabase
    .from('latihan')
    .update({ status })
    .eq('id', id);

  if (error) {
    logSupabaseApiError('Gagal memperbarui status latihan:', error);
    return false;
  }
  return true;
}

export async function deleteLatihanSupabase(id: string): Promise<boolean> {
  if (!isSupabaseConfigured) return false;
  const { error } = await supabase.from('latihan').delete().eq('id', id);
  if (error) {
    logSupabaseApiError('Gagal menghapus latihan:', error);
    return false;
  }
  return true;
}
