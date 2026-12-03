import { supabaseClient, logSupabaseApiError, isPermissionDeniedError, isSchemaMissingError } from './supabase';
import { getTeacherMeta } from './teacherMeta';
import { resolveQuestionMaxScore } from './scoring';
import type { CheatingViolationLog, QuestionImage } from '../types';

export interface UserRecord {
  id: string;
  nama: string;
  username: string;
  email?: string;
  password?: string;
  role: 'admin' | 'guru' | 'siswa';
  kelas_id?: string;
  is_active: boolean;
  created_at?: string;
  kelas?: KelasRecord;
}

export interface KelasRecord {
  id: string;
  nama_kelas: string;
  kode_kelas: string;
  tingkat?: string;
  fase?: string;
  guru_id?: string;
  is_active?: boolean;
  created_at?: string;
}

export interface SoalRecord {
  id: string;
  guru_id?: string;
  kelas_id?: string;
  judul: string;
  pertanyaan: string;
  tipe: 'pg' | 'essay';
  pilihan_a?: string | null;
  pilihan_b?: string | null;
  pilihan_c?: string | null;
  pilihan_d?: string | null;
  pilihan_e?: string | null;
  jawaban_benar?: string | null;
  poin?: number | null;
  pembahasan?: string | null;
  submateri?: string | null;
  kesulitan?: string | null;
  tipe_soal?: string | null;
  accepted_answers?: string[] | null;
  gambar_urls?: QuestionImage[] | null;
  attachment_name?: string | null;
  attachment_type?: string | null;
  attachment_url?: string | null;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
  kelas?: KelasRecord;
}

export interface JawabanSiswaRecord {
  id: string;
  siswa_id: string;
  soal_id: string;
  jawaban?: string;
  file_url?: string | null;
  file_path?: string | null;
  file_name?: string | null;
  file_type?: string | null;
  submission_ref?: string | null;
  jumlah_pelanggaran?: number | null;
  log_pelanggaran?: CheatingViolationLog[] | null;
  is_benar?: boolean | null;
  nilai?: number;
  feedback?: string;
  status: 'diverifikasi' | 'menunggu';
  dinilai_oleh?: string;
  dinilai_at?: string;
  created_at?: string;
  siswa?: UserRecord;
  soal?: SoalRecord;
}

export interface LogKecuranganRecord {
  id?: string;
  submission_ref?: string | null;
  siswa_id: string;
  siswa_nama?: string | null;
  kelas_kode?: string | null;
  soal_id?: string | null;
  modul_judul?: string | null;
  guru_id?: string | null;
  jenis_pelanggaran: string;
  label_pelanggaran?: string | null;
  detail?: string | null;
  soal_ke?: number | null;
  total_pelanggaran?: number | null;
  waktu_kejadian: string;
  created_at?: string;
}

export interface NilaiRecord {
  id: string;
  siswa_id: string;
  soal_id?: string;
  guru_id?: string;
  nilai_akhir: number;
  nilai_maksimal?: number;
  feedback?: string;
  status: 'terkirim' | 'dilihat';
  terkirim_at?: string;
  dilihat_at?: string;
  created_at?: string;
  siswa?: UserRecord;
  soal?: SoalRecord;
}

function extractMissingColumnName(err: any, candidateCols: string[]): string | null {
  if (!err) return null;
  const code = String(err.code || '');
  const msg = String(err.message || '');
  if (code !== '42703' && code !== 'PGRST204' && !msg.includes('column') && !msg.includes('schema cache')) {
    return null;
  }
  for (const col of candidateCols) {
    if (
      msg.includes(`'${col}'`) ||
      msg.includes(`"${col}"`) ||
      msg.includes(`.${col}`) ||
      msg.toLowerCase().includes(`column ${col.toLowerCase()}`)
    ) {
      return col;
    }
  }
  return null;
}

// =========================================================================
// 1. LOGIN
// =========================================================================
export async function login(username: string, password: string, role: 'admin' | 'guru' | 'siswa') {
  try {
    const { data, error } = await supabaseClient
      .from('users')
      .select('*, kelas:kelas_id(*)')
      .eq('username', username.trim())
      .eq('password', password)
      .eq('role', role)
      .maybeSingle();

    if (error || !data) {
      throw new Error(error?.message || 'Username atau password salah');
    }

    if (data.is_active === false) {
      const meta = getTeacherMeta(data.id, data.username);
      const status = (data as any).status || meta?.status_override || (role === 'guru' ? 'menunggu' : 'nonaktif');
      const reason = (data as any).alasan_status || meta?.alasan_status;
      if (status === 'ditolak') {
        throw new Error(`Pendaftaran akun Anda ditolak: ${reason || 'Tidak memenuhi kriteria validasi'}.`);
      }
      if (status === 'nonaktif') {
        throw new Error(`Akun Anda telah dinonaktifkan: ${reason || 'Silakan hubungi administrator'}.`);
      }
      if (role === 'guru') {
        throw new Error('Akun Anda sedang dalam proses verifikasi oleh Administrator. Mohon menunggu persetujuan.');
      }
      throw new Error('Akun Anda saat ini tidak aktif. Silakan hubungi administrator.');
    }

    try {
      sessionStorage.setItem('user', JSON.stringify(data));
    } catch {}

    return data as UserRecord;
  } catch (err: any) {
    throw new Error(err.message || 'Username atau password salah');
  }
}

// =========================================================================
// 2. MANAJEMEN SISWA (Admin & Guru)
// =========================================================================
export async function loadSiswa(guruId?: string): Promise<UserRecord[]> {
  try {
    let query = supabaseClient
      .from('users')
      .select('*, kelas:kelas_id(*)')
      .eq('role', 'siswa')
      .order('created_at', { ascending: false });

    if (guruId && isUuidString(guruId)) {
      const { data: guruKelas, error: kErr } = await supabaseClient
        .from('kelas')
        .select('id')
        .eq('guru_id', guruId);
      if (kErr) throw kErr;
      const kelasIds = (guruKelas || []).map((k: any) => k.id).filter(Boolean);
      if (kelasIds.length === 0) {
        return [];
      }
      query = query.in('kelas_id', kelasIds);
    }

    const { data, error } = await query;

    if (error) throw error;
    return (data || []) as UserRecord[];
  } catch (err: any) {
    if (isPermissionDeniedError(err) || isSchemaMissingError(err)) {
      logSupabaseApiError('loadSiswa', err);
      return [];
    }
    logSupabaseApiError('Error in loadSiswa:', err);
    throw err;
  }
}

export async function tambahSiswa(
  formData: {
    nama: string;
    username: string;
    password?: string;
    kelas_id?: string;
    email?: string;
  },
  guruId?: string
): Promise<UserRecord[]> {
  try {
    const { error } = await supabaseClient
      .from('users')
      .insert({ ...formData, role: 'siswa', is_active: true });

    if (error) throw error;
    return await loadSiswa(guruId);
  } catch (err: any) {
    console.error('Error in tambahSiswa:', err);
    throw err;
  }
}

export async function editSiswa(
  id: string,
  formData: Partial<{
    nama: string;
    username: string;
    password?: string;
    kelas_id?: string;
    is_active?: boolean;
    email?: string;
  }>
): Promise<UserRecord[]> {
  try {
    const { error } = await supabaseClient
      .from('users')
      .update(formData)
      .eq('id', id);

    if (error) throw error;
    return await loadSiswa();
  } catch (err: any) {
    console.error('Error in editSiswa:', err);
    throw err;
  }
}

export async function nonaktifkanSiswa(id: string): Promise<UserRecord[]> {
  try {
    const { error } = await supabaseClient
      .from('users')
      .update({ is_active: false })
      .eq('id', id);

    if (error) throw error;
    return await loadSiswa();
  } catch (err: any) {
    console.error('Error in nonaktifkanSiswa:', err);
    throw err;
  }
}

export async function hapusSiswa(id: string): Promise<UserRecord[]> {
  try {
    const { error } = await supabaseClient
      .from('users')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return await loadSiswa();
  } catch (err: any) {
    console.error('Error in hapusSiswa:', err);
    throw err;
  }
}

// =========================================================================
// 2B. MANAJEMEN GURU & SEMUA AKUN (Admin)
// =========================================================================
export async function loadAllUsers(): Promise<UserRecord[]> {
  try {
    const { data, error } = await supabaseClient
      .from('users')
      .select('*, kelas:kelas_id(*)')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []) as UserRecord[];
  } catch (err: any) {
    if (isPermissionDeniedError(err) || isSchemaMissingError(err)) {
      logSupabaseApiError('loadAllUsers', err);
      return [];
    }
    logSupabaseApiError('Error in loadAllUsers:', err);
    throw err;
  }
}

export async function loadGuru(): Promise<UserRecord[]> {
  try {
    const { data, error } = await supabaseClient
      .from('users')
      .select('*')
      .eq('role', 'guru')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []) as UserRecord[];
  } catch (err: any) {
    if (isPermissionDeniedError(err) || isSchemaMissingError(err)) {
      logSupabaseApiError('loadGuru', err);
      return [];
    }
    logSupabaseApiError('Error in loadGuru:', err);
    throw err;
  }
}

export async function tambahGuru(formData: {
  nama: string;
  username: string;
  password: string;
  email?: string | null;
  is_active?: boolean;
}): Promise<UserRecord> {
  const cleanUsername = formData.username.trim();
  const { data: existing } = await supabaseClient
    .from('users')
    .select('id')
    .eq('username', cleanUsername)
    .maybeSingle();

  if (existing?.id) {
    throw new Error('Username guru sudah digunakan. Gunakan username lain.');
  }

  const { data, error } = await supabaseClient
    .from('users')
    .insert({
      nama: formData.nama.trim(),
      username: cleanUsername,
      email: formData.email?.trim() || null,
      password: formData.password,
      role: 'guru',
      is_active: formData.is_active !== false,
    })
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Gagal menambahkan akun guru.');
  }
  return data as UserRecord;
}

export async function editGuru(
  id: string,
  formData: Partial<{
    nama: string;
    username: string;
    password?: string;
    email?: string | null;
    is_active?: boolean;
  }>
): Promise<UserRecord[]> {
  const { error } = await supabaseClient
    .from('users')
    .update(formData)
    .eq('id', id);

  if (error) throw error;
  return await loadGuru();
}

export async function hapusGuru(id: string): Promise<UserRecord[]> {
  const { error } = await supabaseClient
    .from('users')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return await loadGuru();
}

// =========================================================================
// 3. MANAJEMEN KELAS
// =========================================================================
export async function loadAllKelasAdmin(): Promise<KelasRecord[]> {
  try {
    const { data, error } = await supabaseClient
      .from('kelas')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []) as KelasRecord[];
  } catch (err: any) {
    if (isPermissionDeniedError(err) || isSchemaMissingError(err)) {
      logSupabaseApiError('loadAllKelasAdmin', err);
      return [];
    }
    logSupabaseApiError('Error in loadAllKelasAdmin:', err);
    throw err;
  }
}

export async function loadKelas(guruId?: string): Promise<KelasRecord[]> {
  try {
    let query = supabaseClient
      .from('kelas')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (guruId && isUuidString(guruId)) {
      query = query.eq('guru_id', guruId);
    }

    const { data, error } = await query;

    if (error) throw error;
    return (data || []) as KelasRecord[];
  } catch (err: any) {
    if (isPermissionDeniedError(err) || isSchemaMissingError(err)) {
      logSupabaseApiError('loadKelas', err);
      return [];
    }
    logSupabaseApiError('Error in loadKelas:', err);
    throw err;
  }
}

export async function tambahKelas(formData: {
  nama_kelas: string;
  kode_kelas: string;
  tingkat?: string;
  fase?: string;
  guru_id?: string;
}): Promise<KelasRecord[]> {
  try {
    const cleanPayload: Record<string, any> = {
      nama_kelas: formData.nama_kelas,
      kode_kelas: formData.kode_kelas,
      tingkat: formData.tingkat || 'Kelas X SMA',
      fase: formData.fase || 'Fase E',
      is_active: true,
    };
    if (formData.guru_id && isUuidString(formData.guru_id)) {
      cleanPayload.guru_id = formData.guru_id;
    }

    const { error } = await supabaseClient
      .from('kelas')
      .insert(cleanPayload);

    if (error) throw error;
    return await loadKelas(formData.guru_id);
  } catch (err: any) {
    console.error('Error in tambahKelas:', err);
    throw err;
  }
}

export async function editKelas(
  id: string,
  formData: Partial<{
    nama_kelas: string;
    kode_kelas: string;
    tingkat?: string;
    fase?: string;
    guru_id?: string;
    is_active?: boolean;
  }>
): Promise<KelasRecord[]> {
  try {
    const { error } = await supabaseClient
      .from('kelas')
      .update(formData)
      .eq('id', id);

    if (error) throw error;
    return await loadKelas();
  } catch (err: any) {
    console.error('Error in editKelas:', err);
    throw err;
  }
}

export async function hapusKelas(id: string): Promise<KelasRecord[]> {
  try {
    const { error } = await supabaseClient
      .from('kelas')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return await loadKelas();
  } catch (err: any) {
    console.error('Error in hapusKelas:', err);
    throw err;
  }
}

// =========================================================================
// 4. MANAJEMEN SOAL (Guru)
// =========================================================================
const UUID_REGEX_MT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuidString = (v?: string | null): boolean => Boolean(v && UUID_REGEX_MT.test(v));

export async function loadSoal(guruId?: string): Promise<SoalRecord[]> {
  const sortAscending = (rows: SoalRecord[]) =>
    [...rows].sort((a, b) => {
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      return ta - tb;
    });

  try {
    let query = supabaseClient
      .from('soal')
      .select('*, kelas:kelas_id(*)')
      .order('created_at', { ascending: true });

    if (guruId && isUuidString(guruId)) {
      query = query.eq('guru_id', guruId);
    }

    const { data, error } = await query;
    if (error) {
      if (error.message?.includes('guru_id') || error.code === '42703') {
        const { data: retryData, error: retryErr } = await supabaseClient
          .from('soal')
          .select('*, kelas:kelas_id(*)')
          .order('created_at', { ascending: true });
        if (retryErr) throw retryErr;
        return sortAscending((retryData || []) as SoalRecord[]);
      }
      throw error;
    }
    return sortAscending((data || []) as SoalRecord[]);
  } catch (err: any) {
    if (isPermissionDeniedError(err) || isSchemaMissingError(err)) {
      logSupabaseApiError('loadSoal', err);
      return [];
    }
    logSupabaseApiError('Error in loadSoal:', err);
    try {
      const { data: fallback } = await supabaseClient
        .from('soal')
        .select('*')
        .order('created_at', { ascending: true });
      return sortAscending((fallback || []) as SoalRecord[]);
    } catch {
      return [];
    }
  }
}

const OPTIONAL_SOAL_COLUMNS = [
  'pilihan_e',
  'poin',
  'pembahasan',
  'submateri',
  'kesulitan',
  'tipe_soal',
  'accepted_answers',
  'gambar_urls',
  'attachment_name',
  'attachment_type',
  'attachment_url',
  'updated_at',
];

export interface SimpanSoalInput {
  id?: string;
  judul: string;
  pertanyaan: string;
  tipe: 'pg' | 'essay';
  pilihan_a?: string | null;
  pilihan_b?: string | null;
  pilihan_c?: string | null;
  pilihan_d?: string | null;
  pilihan_e?: string | null;
  jawaban_benar?: string | null;
  kelas_id?: string | null;
  poin?: number | null;
  pembahasan?: string | null;
  submateri?: string | null;
  kesulitan?: string | null;
  tipe_soal?: string | null;
  accepted_answers?: string[] | null;
  gambar_urls?: QuestionImage[] | null;
  attachment_name?: string | null;
  attachment_type?: string | null;
  attachment_url?: string | null;
}

export async function simpanSoal(
  formData: SimpanSoalInput,
  guruId?: string | null
): Promise<SoalRecord | null> {
  try {
    // Validate guru_id against public.users
    let validGuruId: string | null = null;
    if (guruId && isUuidString(guruId)) {
      const { data: u } = await supabaseClient
        .from('users')
        .select('id')
        .eq('id', guruId)
        .maybeSingle();
      if (u?.id) validGuruId = u.id;
    }

    // Validate kelas_id against public.kelas
    let validKelasId: string | null = null;
    if (formData.kelas_id && isUuidString(formData.kelas_id)) {
      const { data: k } = await supabaseClient
        .from('kelas')
        .select('id')
        .eq('id', formData.kelas_id)
        .maybeSingle();
      if (k?.id) validKelasId = k.id;
    } else if (formData.kelas_id) {
      const { data: kByCode } = await supabaseClient
        .from('kelas')
        .select('id')
        .eq('kode_kelas', formData.kelas_id)
        .maybeSingle();
      if (kByCode?.id) validKelasId = kByCode.id;
    }

    const qId = formData.id && isUuidString(formData.id) ? formData.id : undefined;

    const insertData: Record<string, any> = {
      judul: formData.judul.trim() || 'Bank Soal',
      pertanyaan: formData.pertanyaan.trim(),
      tipe: formData.tipe === 'essay' ? 'essay' : 'pg',
      pilihan_a: formData.pilihan_a || null,
      pilihan_b: formData.pilihan_b || null,
      pilihan_c: formData.pilihan_c || null,
      pilihan_d: formData.pilihan_d || null,
      pilihan_e: formData.pilihan_e || null,
      jawaban_benar: formData.jawaban_benar || null,
      poin: resolveQuestionMaxScore(formData.poin, formData.tipe_soal || formData.tipe),
      pembahasan: formData.pembahasan || null,
      submateri: formData.submateri || null,
      kesulitan: formData.kesulitan || null,
      tipe_soal: formData.tipe_soal || null,
      accepted_answers: Array.isArray(formData.accepted_answers) && formData.accepted_answers.length > 0
        ? formData.accepted_answers
        : null,
      gambar_urls: Array.isArray(formData.gambar_urls) && formData.gambar_urls.length > 0
        ? formData.gambar_urls.map(img => ({
            id: img.id,
            name: img.name,
            dataUrl: img.dataUrl,
            size: img.size,
            ...(img.storagePath ? { storagePath: img.storagePath } : {}),
          }))
        : null,
      attachment_name: formData.attachment_name || null,
      attachment_type: formData.attachment_type || null,
      attachment_url: formData.attachment_url || null,
      guru_id: validGuruId,
      kelas_id: validKelasId,
      is_active: true,
      updated_at: new Date().toISOString(),
    };
    if (qId) insertData.id = qId;

    const tryUpsertWithFallback = async (mode: 'upsert' | 'insert'): Promise<{ data: any; error: any }> => {
      const payload = { ...insertData };
      for (let attempt = 0; attempt <= OPTIONAL_SOAL_COLUMNS.length; attempt++) {
        const res =
          mode === 'upsert'
            ? await supabaseClient.from('soal').upsert(payload, { onConflict: 'id' }).select().single()
            : await supabaseClient.from('soal').insert(payload).select().single();

        if (!res.error) return res;

        const missingCol = extractMissingColumnName(res.error, OPTIONAL_SOAL_COLUMNS);
        if (missingCol && missingCol in payload) {
          delete payload[missingCol];
          continue;
        }
        const errCode = String(res.error.code || '');
        if (errCode === '42703' || errCode === 'PGRST204') {
          let strippedAny = false;
          for (const optCol of OPTIONAL_SOAL_COLUMNS) {
            if (optCol in payload) {
              delete payload[optCol];
              strippedAny = true;
            }
          }
          if (strippedAny) continue;
        }
        return res;
      }
      return { data: null, error: { message: 'Max retries exceeded' } };
    };

    const upsertRes = await tryUpsertWithFallback('upsert');
    if (!upsertRes.error && upsertRes.data) {
      return upsertRes.data as SoalRecord;
    }

    console.warn('Upsert on soal failed, retrying insert:', upsertRes.error?.message);
    const insertRes = await tryUpsertWithFallback('insert');
    if (insertRes.error || !insertRes.data) {
      console.error('Insert on soal failed:', insertRes.error);
      return null;
    }
    return insertRes.data as SoalRecord;
  } catch (err: any) {
    console.error('Error in simpanSoal:', err);
    return null;
  }
}

export async function tambahSoal(
  formData: SimpanSoalInput,
  guruId?: string
): Promise<SoalRecord[]> {
  await simpanSoal(formData, guruId);
  return await loadSoal(guruId);
}

export async function editSoal(
  id: string,
  formData: Partial<SimpanSoalInput & { is_active?: boolean }>,
  guruId?: string
): Promise<SoalRecord[]> {
  await simpanSoal(
    {
      id,
      judul: formData.judul || '',
      pertanyaan: formData.pertanyaan || '',
      tipe: formData.tipe || 'pg',
      pilihan_a: formData.pilihan_a,
      pilihan_b: formData.pilihan_b,
      pilihan_c: formData.pilihan_c,
      pilihan_d: formData.pilihan_d,
      pilihan_e: formData.pilihan_e,
      jawaban_benar: formData.jawaban_benar,
      kelas_id: formData.kelas_id,
      poin: formData.poin,
      pembahasan: formData.pembahasan,
      submateri: formData.submateri,
      kesulitan: formData.kesulitan,
      tipe_soal: formData.tipe_soal,
      accepted_answers: formData.accepted_answers,
      gambar_urls: formData.gambar_urls,
      attachment_name: formData.attachment_name,
      attachment_type: formData.attachment_type,
      attachment_url: formData.attachment_url,
    },
    guruId
  );
  return await loadSoal(guruId);
}

export async function hapusSoal(id: string, guruId?: string): Promise<SoalRecord[]> {
  try {
    if (!isUuidString(id)) {
      return await loadSoal(guruId);
    }

    // Delete dependent child rows first to satisfy foreign key constraints
    try {
      await supabaseClient.from('nilai').delete().eq('soal_id', id);
    } catch {
      // Optional table/column in some deployments
    }

    const { error: jawabanErr } = await supabaseClient
      .from('jawaban_siswa')
      .delete()
      .eq('soal_id', id);
    if (jawabanErr) throw jawabanErr;

    try {
      await supabaseClient.from('paket_soal').delete().eq('soal_id', id);
    } catch {
      // Optional table in some deployments
    }

    const { error } = await supabaseClient
      .from('soal')
      .delete()
      .eq('id', id);

    if (error) throw error;
    return await loadSoal(guruId);
  } catch (err: any) {
    console.error('Error in hapusSoal:', err);
    throw err;
  }
}

// =========================================================================
// 5. JAWABAN SISWA & LOG KECURANGAN
// =========================================================================
const OPTIONAL_JAWABAN_COLUMNS = [
  'file_path',
  'file_name',
  'file_type',
  'submission_ref',
  'jumlah_pelanggaran',
  'log_pelanggaran',
];

export async function simpanJawaban(
  siswaId: string,
  soalId: string,
  jawaban: string,
  jawabanBenar: string,
  tipe: 'pg' | 'essay',
  fileUrl?: string,
  soalMeta?: {
    judul?: string;
    pertanyaan?: string;
    pilihan_a?: string | null;
    pilihan_b?: string | null;
    pilihan_c?: string | null;
    pilihan_d?: string | null;
    pilihan_e?: string | null;
    poin?: number;
    filePath?: string;
    fileName?: string;
    fileType?: string;
    submissionRef?: string;
    violationCount?: number;
    violationLogs?: CheatingViolationLog[];
  }
) {
  try {
    if (!isUuidString(siswaId) || !isUuidString(soalId)) {
      return;
    }

    // Ensure siswa_id exists in public.users to prevent FK violation
    const { data: existingSiswa } = await supabaseClient
      .from('users')
      .select('id')
      .eq('id', siswaId)
      .maybeSingle();

    if (!existingSiswa?.id) {
      return;
    }

    // Ensure soal_id exists in public.soal using real schema
    const { data: existingSoal } = await supabaseClient
      .from('soal')
      .select('id')
      .eq('id', soalId)
      .maybeSingle();

    let resolvedSoalId = existingSoal?.id;
    if (!resolvedSoalId) {
      const upserted = await simpanSoal({
        id: soalId,
        judul: soalMeta?.judul || 'Bank Soal',
        pertanyaan: soalMeta?.pertanyaan || 'Pertanyaan Asesmen',
        tipe: tipe === 'pg' ? 'pg' : 'essay',
        pilihan_a: soalMeta?.pilihan_a ?? null,
        pilihan_b: soalMeta?.pilihan_b ?? null,
        pilihan_c: soalMeta?.pilihan_c ?? null,
        pilihan_d: soalMeta?.pilihan_d ?? null,
        pilihan_e: soalMeta?.pilihan_e ?? null,
        jawaban_benar: jawabanBenar || null,
        poin: resolveQuestionMaxScore(soalMeta?.poin, tipe === 'pg' ? 'mc' : 'essay'),
      });
      resolvedSoalId = upserted?.id;
    }

    if (!resolvedSoalId) {
      return;
    }

    const isBenar =
      tipe === 'pg'
        ? jawaban.trim().toLowerCase() === jawabanBenar.trim().toLowerCase()
        : null;

    const payload: Record<string, any> = {
      siswa_id: siswaId,
      soal_id: resolvedSoalId,
      jawaban: jawaban,
      file_url: fileUrl || null,
      file_path: soalMeta?.filePath || null,
      file_name: soalMeta?.fileName || null,
      file_type: soalMeta?.fileType || null,
      submission_ref: soalMeta?.submissionRef || null,
      jumlah_pelanggaran: typeof soalMeta?.violationCount === 'number' ? soalMeta.violationCount : 0,
      log_pelanggaran: Array.isArray(soalMeta?.violationLogs) ? soalMeta.violationLogs : [],
      is_benar: isBenar,
      status: 'menunggu',
      created_at: new Date().toISOString(),
    };

    for (let attempt = 0; attempt <= OPTIONAL_JAWABAN_COLUMNS.length; attempt++) {
      const { error } = await supabaseClient.from('jawaban_siswa').insert(payload);
      if (!error) return;

      const missingCol = extractMissingColumnName(error, OPTIONAL_JAWABAN_COLUMNS);
      if (missingCol && missingCol in payload) {
        delete payload[missingCol];
        continue;
      }
      const errCode = String(error.code || '');
      if (errCode === '42703' || errCode === 'PGRST204') {
        let strippedAny = false;
        for (const optCol of OPTIONAL_JAWABAN_COLUMNS) {
          if (optCol in payload) {
            delete payload[optCol];
            strippedAny = true;
          }
        }
        if (strippedAny) continue;
      }
      throw error;
    }
  } catch (err: any) {
    console.error('Error in simpanJawaban:', err);
    throw err;
  }
}

export async function simpanLogKecuranganBatch(params: {
  submissionRef?: string | null;
  siswaId: string;
  siswaNama?: string;
  kelasKode?: string;
  soalId?: string | null;
  modulJudul?: string;
  guruId?: string | null;
  logs: CheatingViolationLog[];
  totalOverride?: number;
}): Promise<boolean> {
  try {
    if (!params.logs || params.logs.length === 0) return true;
    const validSiswaId = isUuidString(params.siswaId) ? params.siswaId : null;
    if (!validSiswaId) return false;

    const total =
      typeof params.totalOverride === 'number' && params.totalOverride > 0
        ? Math.max(params.totalOverride, params.logs.length)
        : params.logs.length;
    const rows = params.logs.map((log) => ({
      submission_ref: params.submissionRef || null,
      siswa_id: validSiswaId,
      siswa_nama: params.siswaNama || null,
      kelas_kode: params.kelasKode || null,
      soal_id: params.soalId && isUuidString(params.soalId) ? params.soalId : null,
      modul_judul: params.modulJudul || null,
      guru_id: params.guruId && isUuidString(params.guruId) ? params.guruId : null,
      jenis_pelanggaran: log.type,
      label_pelanggaran: log.label,
      detail: log.details || null,
      soal_ke: typeof log.questionIndex === 'number' ? log.questionIndex + 1 : null,
      total_pelanggaran: total,
      waktu_kejadian: log.timestamp || new Date().toISOString(),
    }));

    const { error } = await supabaseClient.from('log_kecurangan').insert(rows);
    if (error) {
      if (isSchemaMissingError(error) || isPermissionDeniedError(error)) {
        logSupabaseApiError('simpanLogKecuranganBatch', error);
        return false;
      }
      console.warn('simpanLogKecuranganBatch warning:', error.message);
      return false;
    }
    return true;
  } catch (err: any) {
    if (isSchemaMissingError(err) || isPermissionDeniedError(err)) {
      logSupabaseApiError('simpanLogKecuranganBatch', err);
      return false;
    }
    console.warn('simpanLogKecuranganBatch exception:', err?.message || err);
    return false;
  }
}

export async function loadLogKecurangan(guruId?: string): Promise<LogKecuranganRecord[]> {
  try {
    const query = supabaseClient
      .from('log_kecurangan')
      .select('*')
      .order('waktu_kejadian', { ascending: false });

    const { data, error } = await query;
    if (error) {
      if (isSchemaMissingError(error) || isPermissionDeniedError(error)) {
        logSupabaseApiError('loadLogKecurangan', error);
        return [];
      }
      throw error;
    }
    const rows = (data || []) as LogKecuranganRecord[];
    if (guruId && isUuidString(guruId)) {
      return rows.filter(r => !r.guru_id || r.guru_id === guruId);
    }
    return rows;
  } catch (err: any) {
    if (isSchemaMissingError(err) || isPermissionDeniedError(err)) {
      logSupabaseApiError('loadLogKecurangan', err);
      return [];
    }
    return [];
  }
}

export async function loadRiwayat(siswaId: string): Promise<JawabanSiswaRecord[]> {
  try {
    const { data, error } = await supabaseClient
      .from('jawaban_siswa')
      .select('*, soal:soal_id(judul, pertanyaan, tipe, jawaban_benar)')
      .eq('siswa_id', siswaId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []) as JawabanSiswaRecord[];
  } catch (err: any) {
    if (isPermissionDeniedError(err) || isSchemaMissingError(err)) {
      logSupabaseApiError('loadRiwayat', err);
      return [];
    }
    logSupabaseApiError('Error in loadRiwayat:', err);
    throw err;
  }
}

// =========================================================================
// 6. VERIFIKASI & PENILAIAN (Guru)
// =========================================================================
export async function loadVerifikasi(guruId?: string): Promise<JawabanSiswaRecord[]> {
  const selectFull = `
    *,
    siswa:siswa_id(id, nama, username, kelas_id, kelas:kelas_id(id, nama_kelas, kode_kelas, guru_id)),
    soal:soal_id(id, judul, pertanyaan, tipe, pilihan_a, pilihan_b, pilihan_c, pilihan_d, pilihan_e, jawaban_benar, poin, guru_id)
  `;
  const selectBasic = `
    *,
    siswa:siswa_id(id, nama, username, kelas_id, kelas:kelas_id(id, nama_kelas, kode_kelas, guru_id)),
    soal:soal_id(id, judul, pertanyaan, tipe, pilihan_a, pilihan_b, pilihan_c, pilihan_d, jawaban_benar, guru_id)
  `;
  try {
    let { data, error } = await supabaseClient
      .from('jawaban_siswa')
      .select(selectFull)
      .order('created_at', { ascending: false });

    if (error && (String(error.code) === '42703' || String(error.code) === 'PGRST204' || error.message?.includes('pilihan_e') || error.message?.includes('poin'))) {
      const retry = await supabaseClient
        .from('jawaban_siswa')
        .select(selectBasic)
        .order('created_at', { ascending: false });
      data = retry.data;
      error = retry.error;
    }

    if (error) throw error;
    const rows = (data || []) as any[];
    if (guruId && isUuidString(guruId)) {
      return rows.filter(
        j => j.soal?.guru_id === guruId || j.siswa?.kelas?.guru_id === guruId
      ) as JawabanSiswaRecord[];
    }
    return rows as JawabanSiswaRecord[];
  } catch (err: any) {
    if (isPermissionDeniedError(err) || isSchemaMissingError(err)) {
      logSupabaseApiError('loadVerifikasi', err);
      return [];
    }
    logSupabaseApiError('Error in loadVerifikasi:', err);
    throw err;
  }
}

export async function nilaiDanKirim(
  jawabanId: string | string[],
  siswaId: string,
  soalId: string | null,
  guruId: string,
  nilaiAkhir: number,
  feedback: string,
  remedialRecommended?: boolean
): Promise<JawabanSiswaRecord[]> {
  try {
    const cleanFeedback = (feedback || '').replace(/\s*\[AKSES_ULANG\]/g, '').trim();
    const persistedFeedback = remedialRecommended
      ? cleanFeedback
        ? `${cleanFeedback} [AKSES_ULANG]`
        : '[AKSES_ULANG]'
      : cleanFeedback;

    const targetIds = (Array.isArray(jawabanId) ? jawabanId : [jawabanId]).filter(isUuidString);
    if (targetIds.length === 0) {
      return await loadVerifikasi(guruId);
    }

    // 1. Update semua baris jawaban_siswa pada submisi modul ini
    const { error: e1 } = await supabaseClient
      .from('jawaban_siswa')
      .update({
        nilai: nilaiAkhir,
        feedback: persistedFeedback,
        status: 'diverifikasi',
        dinilai_oleh: guruId,
        dinilai_at: new Date().toISOString(),
      })
      .in('id', targetIds);

    if (e1) throw e1;

    // 2. Simpan ke tabel nilai (satu ringkasan per submisi modul)
    if (isUuidString(siswaId)) {
      const { error: e2 } = await supabaseClient
        .from('nilai')
        .insert({
          siswa_id: siswaId,
          soal_id: soalId && isUuidString(soalId) ? soalId : null,
          guru_id: isUuidString(guruId) ? guruId : null,
          nilai_akhir: nilaiAkhir,
          feedback: cleanFeedback,
          status: 'terkirim',
          terkirim_at: new Date().toISOString(),
        });

      if (e2) throw e2;
    }

    return await loadVerifikasi(guruId);
  } catch (err: any) {
    console.error('Error in nilaiDanKirim:', err);
    throw err;
  }
}

// =========================================================================
// 7. LAPORAN (Guru)
// =========================================================================
export async function loadLaporan(guruId?: string): Promise<NilaiRecord[]> {
  try {
    let query = supabaseClient
      .from('nilai')
      .select(`
        *,
        siswa:siswa_id(nama, username, kelas:kelas_id(nama_kelas, kode_kelas)),
        soal:soal_id(judul)
      `)
      .eq('status', 'terkirim')
      .order('terkirim_at', { ascending: false });

    if (guruId && isUuidString(guruId)) {
      query = query.eq('guru_id', guruId);
    }

    const { data, error } = await query;

    if (error) throw error;
    return (data || []) as NilaiRecord[];
  } catch (err: any) {
    if (isPermissionDeniedError(err) || isSchemaMissingError(err)) {
      logSupabaseApiError('loadLaporan', err);
      return [];
    }
    logSupabaseApiError('Error in loadLaporan:', err);
    throw err;
  }
}

// =========================================================================
// 8. NILAI SISWA (Siswa lihat nilainya)
// =========================================================================
export async function loadNilaiSiswa(siswaId: string): Promise<NilaiRecord[]> {
  try {
    // Update status jadi 'dilihat'
    await supabaseClient
      .from('nilai')
      .update({ status: 'dilihat', dilihat_at: new Date().toISOString() })
      .eq('siswa_id', siswaId)
      .eq('status', 'terkirim');

    const { data, error } = await supabaseClient
      .from('nilai')
      .select('*, soal:soal_id(judul, pertanyaan)')
      .eq('siswa_id', siswaId)
      .order('terkirim_at', { ascending: false });

    if (error) throw error;
    return (data || []) as NilaiRecord[];
  } catch (err: any) {
    if (isPermissionDeniedError(err) || isSchemaMissingError(err)) {
      logSupabaseApiError('loadNilaiSiswa', err);
      return [];
    }
    logSupabaseApiError('Error in loadNilaiSiswa:', err);
    throw err;
  }
}

export async function hapusJawaban(
  jawabanId: string | string[],
  siswaId?: string | null,
  soalId?: string | string[] | null
): Promise<boolean> {
  try {
    const targetIds = (Array.isArray(jawabanId) ? jawabanId : [jawabanId]).filter(isUuidString);
    if (targetIds.length === 0) return false;

    // Cari submission_ref terkait sebelum menghapus jawaban_siswa agar log_kecurangan ikut bersih
    let submissionRefs: string[] = [];
    try {
      const { data: refRows } = await supabaseClient
        .from('jawaban_siswa')
        .select('submission_ref')
        .in('id', targetIds);
      if (Array.isArray(refRows)) {
        submissionRefs = Array.from(
          new Set(refRows.map((r: any) => r?.submission_ref).filter((v: any) => typeof v === 'string' && v.length > 0))
        );
      }
    } catch {}

    const { error } = await supabaseClient
      .from('jawaban_siswa')
      .delete()
      .in('id', targetIds);

    if (error) throw error;

    if (submissionRefs.length > 0) {
      try {
        await supabaseClient
          .from('log_kecurangan')
          .delete()
          .in('submission_ref', submissionRefs);
      } catch {}
    }

    if (siswaId && isUuidString(siswaId)) {
      let nilaiDel = supabaseClient
        .from('nilai')
        .delete()
        .eq('siswa_id', siswaId);
      const soalIds = (Array.isArray(soalId) ? soalId : soalId ? [soalId] : []).filter(isUuidString);
      if (soalIds.length === 1) {
        nilaiDel = nilaiDel.eq('soal_id', soalIds[0]);
      } else if (soalIds.length > 1) {
        nilaiDel = nilaiDel.in('soal_id', soalIds);
      }
      try {
        await nilaiDel;
      } catch {}
    }

    return true;
  } catch (err: any) {
    console.error('Error in hapusJawaban:', err);
    return false;
  }
}

// =========================================================================
// 9. RESET DATA SISTEM
// =========================================================================
export async function resetDataSistem() {
  try {
    await supabaseClient.from('nilai').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await supabaseClient.from('jawaban_siswa').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await supabaseClient.from('soal').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await supabaseClient.from('kelas').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    await supabaseClient.from('users').delete().eq('role', 'siswa');
  } catch (err: any) {
    console.error('Error in resetDataSistem:', err);
    throw err;
  }
}

// Expose on window for direct access if needed
if (typeof window !== 'undefined') {
  (window as any).mathtrace = {
    login,
    loadAllUsers,
    loadGuru,
    tambahGuru,
    editGuru,
    hapusGuru,
    loadSiswa,
    tambahSiswa,
    editSiswa,
    nonaktifkanSiswa,
    hapusSiswa,
    loadKelas,
    loadAllKelasAdmin,
    tambahKelas,
    editKelas,
    hapusKelas,
    loadSoal,
    tambahSoal,
    editSoal,
    hapusSoal,
    simpanJawaban,
    hapusJawaban,
    loadRiwayat,
    loadVerifikasi,
    nilaiDanKirim,
    loadLaporan,
    loadNilaiSiswa,
    resetDataSistem,
  };
}
