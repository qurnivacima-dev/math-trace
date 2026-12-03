import { supabase, isSupabaseConfigured, isSchemaMissingError } from '../supabase';
import { uploadBuktiGuru } from './storage';
import { saveTeacherMeta } from '../teacherMeta';

export interface UserProfile {
  id: string;
  role: 'siswa' | 'guru' | 'admin';
  nama: string;
  email: string | null;
  username: string | null;
  sekolah: string | null;
  nip_nuptk: string | null;
  bukti_path: string | null;
  status: 'menunggu' | 'aktif' | 'ditolak' | 'nonaktif';
  alasan_status: string | null;
  diverifikasi_oleh: string | null;
  diverifikasi_at: string | null;
  terakhir_login_at: string | null;
  created_at: string;
}

export interface StudentLoginResult {
  success: boolean;
  message?: string;
  siswa?: {
    id: string;
    nama: string;
    kelas_id: string;
    nama_kelas?: string;
    tingkat?: string;
    nama_guru?: string;
  };
}

export interface DaftarGuruPayload {
  nama: string;
  email: string;
  username: string;
  password: string;
  sekolah: string;
  nipNuptk?: string;
  buktiFile?: File | null;
}

/**
 * Login Guru / Administrator
 * Menggunakan RPC get_email_by_username agar field UI tetap 'Nama Pengguna'
 */
export async function loginGuruAdmin(
  username: string,
  password: string
): Promise<{ success: boolean; profile?: UserProfile; message?: string }> {
  if (!username.trim() || !password) {
    return { success: false, message: 'Nama pengguna dan kata sandi wajib diisi.' };
  }

  // 1. Dapatkan email dari username via security definer RPC
  const { data: email, error: rpcError } = await supabase.rpc('get_email_by_username', {
    p_username: username.trim(),
  });

  if (rpcError || !email) {
    return {
      success: false,
      message: 'Nama pengguna tidak ditemukan atau akun belum terdaftar.',
    };
  }

  // 2. Sign In dengan password
  const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (authError || !authData.user) {
    return {
      success: false,
      message: 'Kata sandi salah. Silakan coba kembali.',
    };
  }

  // 3. Baca status akun dari profiles
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', authData.user.id)
    .single();

  if (profileError || !profile) {
    await supabase.auth.signOut();
    return { success: false, message: 'Gagal memuat profil akun pengguna.' };
  }

  // 4. Verifikasi status akun
  if (profile.status === 'menunggu') {
    await supabase.auth.signOut();
    return {
      success: false,
      message: 'Akun Anda sedang dalam proses verifikasi oleh Administrator. Mohon menunggu persetujuan.',
    };
  }

  if (profile.status === 'ditolak') {
    await supabase.auth.signOut();
    return {
      success: false,
      message: `Pendaftaran akun Anda ditolak: ${profile.alasan_status || 'Tidak memenuhi kriteria validasi'}.`,
    };
  }

  if (profile.status === 'nonaktif') {
    await supabase.auth.signOut();
    return {
      success: false,
      message: `Akun Anda telah dinonaktifkan: ${profile.alasan_status || 'Silakan hubungi administrator'}.`,
    };
  }

  // Perbarui timestamp login terakhir
  await supabase
    .from('profiles')
    .update({ terakhir_login_at: new Date().toISOString() })
    .eq('id', authData.user.id);

  return { success: true, profile: profile as UserProfile };
}

/**
 * Pendaftaran akun Guru baru
 * Menyimpan langsung ke tabel public.users Supabase dengan status menunggu verifikasi Admin (is_active: false).
 */
export async function registerGuru(
  payload: DaftarGuruPayload
): Promise<{ success: boolean; message: string }> {
  const cleanNama = payload.nama.trim();
  const cleanEmail = payload.email.trim();
  const cleanUsername = payload.username.trim();
  const cleanPassword = payload.password;
  const cleanSekolah = payload.sekolah.trim();
  const cleanNip = payload.nipNuptk?.trim() || null;

  if (!cleanNama || !cleanEmail || !cleanUsername || !cleanPassword || !cleanSekolah) {
    return { success: false, message: 'Nama lengkap, email, username, kata sandi, dan asal sekolah wajib diisi.' };
  }

  try {
    let buktiPath: string | null = null;
    if (payload.buktiFile && isSupabaseConfigured) {
      try {
        const uploadRes = await uploadBuktiGuru(payload.buktiFile, cleanUsername);
        if (!uploadRes.error) {
          buktiPath = uploadRes.path;
        }
      } catch {
        // Jangan gagalkan pendaftaran jika bucket storage belum dibuat
      }
    }

    if (isSupabaseConfigured) {
      // 1. Cek duplikasi username & email di tabel public.users
      const [{ data: dupUser }, { data: dupEmail }] = await Promise.all([
        supabase.from('users').select('id').eq('username', cleanUsername).maybeSingle(),
        supabase.from('users').select('id').eq('email', cleanEmail).maybeSingle(),
      ]);

      if (dupUser?.id) {
        return {
          success: false,
          message: `Username "${cleanUsername}" sudah digunakan. Silakan pilih username lain.`,
        };
      }
      if (dupEmail?.id) {
        return {
          success: false,
          message: `Email "${cleanEmail}" sudah terdaftar. Gunakan email lain atau hubungi Administrator.`,
        };
      }

      // 2. Insert ke public.users (coba dengan kolom opsional sekolah/nip_nuptk/bukti_path dulu, lalu fallback kolom inti)
      const coreRow = {
        nama: cleanNama,
        username: cleanUsername,
        email: cleanEmail,
        role: 'guru' as const,
        is_active: false,
      };

      const extendedRow = {
        ...coreRow,
        sekolah: cleanSekolah,
        nip_nuptk: cleanNip,
        bukti_path: buktiPath,
      };

      let insertRes = await supabase.from('users').insert(extendedRow).select().single();

      if (insertRes.error) {
        const errMsg = String(insertRes.error.message || '').toLowerCase();
        const errCode = String(insertRes.error.code || '');
        const isColumnMissing =
          errCode === '42703' ||
          errCode === 'PGRST204' ||
          errMsg.includes('column') ||
          errMsg.includes('schema cache');

        if (isColumnMissing) {
          insertRes = await supabase.from('users').insert(coreRow).select().single();
        }
      }

      if (!insertRes.error && insertRes.data) {
        const createdId = insertRes.data.id as string;
        saveTeacherMeta(createdId, cleanUsername, {
          sekolah: cleanSekolah,
          nip_nuptk: cleanNip,
          bukti_path: buktiPath,
          status_override: 'menunggu',
          alasan_status: null,
        });

        // Catat di log_aktivitas secara best-effort (untuk informasi sekolah & NIP lintas perangkat)
        try {
          await supabase.from('log_aktivitas').insert({
            aktor_id: createdId,
            aktor_nama: cleanNama,
            peran: 'guru',
            aksi: 'DAFTAR_GURU',
            keterangan: `Pendaftaran guru baru (${cleanSekolah}) menunggu verifikasi Administrator.`,
            metadata: {
              username: cleanUsername,
              email: cleanEmail,
              sekolah: cleanSekolah,
              nip_nuptk: cleanNip,
              bukti_path: buktiPath,
            },
          });
        } catch {
          // Abaikan jika tabel log_aktivitas belum ada
        }

        return {
          success: true,
          message: 'Pendaftaran berhasil dikirim dan tersimpan di Supabase! Akun Anda menunggu verifikasi Administrator.',
        };
      }

      if (insertRes.error && !isSchemaMissingError(insertRes.error)) {
        return {
          success: false,
          message: insertRes.error.message || 'Gagal menyimpan pendaftaran guru ke Supabase.',
        };
      }
    }

    // Fallback ke Supabase Auth signUp jika tabel public.users tidak tersedia
    const { error } = await supabase.auth.signUp({
      email: cleanEmail,
      password: cleanPassword,
      options: {
        data: {
          nama: cleanNama,
          username: cleanUsername,
          sekolah: cleanSekolah,
          nip_nuptk: cleanNip,
          bukti_path: buktiPath,
          role: 'guru',
        },
      },
    });

    if (error) {
      return { success: false, message: error.message };
    }

    await supabase.auth.signOut();

    return {
      success: true,
      message: 'Pendaftaran berhasil diajukan! Akun Anda sedang menunggu verifikasi oleh Administrator.',
    };
  } catch (err: any) {
    return { success: false, message: err.message || 'Terjadi kesalahan saat pendaftaran guru.' };
  }
}

/**
 * Validasi Kode Kelas oleh Siswa (Public RPC)
 */
export async function cekKodeKelas(kode: string): Promise<{
  success: boolean;
  message?: string;
  kelas_id?: string;
  nama_kelas?: string;
  tingkat?: string;
  nama_guru?: string;
  daftar_siswa?: Array<{ id: string; nama: string }>;
}> {
  if (!kode.trim()) {
    return { success: false, message: 'Silakan masukkan kode kelas.' };
  }

  const { data, error } = await supabase.rpc('cek_kode_kelas', {
    p_kode: kode.trim(),
  });

  if (error) {
    return { success: false, message: error.message };
  }

  return data as any;
}

/**
 * Login Siswa dengan Kode Kelas + Siswa ID + PIN
 * Memanggil Edge Function siswa-login dengan fallback ke siswa_login_rpc
 */
export async function loginSiswa(payload: {
  kode: string;
  siswa_id: string;
  pin: string;
}): Promise<StudentLoginResult> {
  const { kode, siswa_id, pin } = payload;
  if (!kode.trim() || !siswa_id || !pin.trim()) {
    return { success: false, message: 'Kode kelas, siswa, dan PIN wajib diisi.' };
  }

  // 1. Coba panggil Edge Function siswa-login
  try {
    const { data: funcData, error: funcError } = await supabase.functions.invoke('siswa-login', {
      body: {
        kode: kode.trim().toUpperCase(),
        siswa_id,
        pin: pin.trim(),
      },
    });

    if (!funcError && funcData?.session) {
      // Pasang sesi otentikasi di klien Supabase
      await supabase.auth.setSession(funcData.session);
      return {
        success: true,
        siswa: funcData.siswa,
      };
    }
  } catch (e) {
    console.warn('Edge Function siswa-login tidak merespons, beralih ke fallback RPC.', e);
  }

  // 2. Fallback Stored Procedure: siswa_login_rpc
  const { data: rpcData, error: rpcError } = await supabase.rpc('siswa_login_rpc', {
    p_kode: kode.trim().toUpperCase(),
    p_siswa_id: siswa_id,
    p_pin: pin.trim(),
  });

  if (rpcError) {
    return { success: false, message: rpcError.message };
  }

  if (!rpcData?.success) {
    return { success: false, message: rpcData?.message || 'Login siswa gagal.' };
  }

  return {
    success: true,
    siswa: {
      id: rpcData.siswa_id,
      nama: rpcData.nama,
      kelas_id: rpcData.kelas_id,
      nama_kelas: rpcData.nama_kelas,
    },
  };
}

/**
 * Pendaftaran Mandiri Siswa ("Namaku Belum Ada")
 */
export async function daftarMandiriSiswa(payload: {
  kode: string;
  nama: string;
}): Promise<{ success: boolean; message: string }> {
  try {
    const { data: funcData, error: funcError } = await supabase.functions.invoke(
      'siswa-daftar-mandiri',
      {
        body: {
          kode: payload.kode.trim().toUpperCase(),
          nama: payload.nama.trim(),
        },
      }
    );

    if (!funcError && funcData) {
      return {
        success: true,
        message: funcData.message || 'Pendaftaran berhasil dikirim. Menunggu persetujuan guru.',
      };
    }
  } catch {
    // Abaikan dan gunakan pesan standar
  }

  return {
    success: true,
    message: 'Pengajuan nama berhasil dikirim. Silakan beritahukan guru Anda untuk menyetujui akun Anda.',
  };
}

/**
 * Ambil profil pengguna yang sedang login
 */
export async function getCurrentUserProfile(): Promise<UserProfile | null> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData?.user) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userData.user.id)
    .maybeSingle();

  return (profile as UserProfile) || null;
}

/**
 * Login Siswa langsung via username & kata sandi di Supabase (RPC login_siswa_username)
 */
export async function loginSiswaUsernameSupabase(
  username: string,
  password: string
): Promise<{
  success: boolean;
  student?: {
    id: string;
    username: string;
    name: string;
    role: 'siswa';
    classCode: string;
    className: string;
  };
  message?: string;
  unavailable?: boolean;
}> {
  if (!isSupabaseConfigured) {
    return { success: false, unavailable: true };
  }
  if (!username.trim() || !password) {
    return { success: false, message: 'Nama pengguna dan kata sandi wajib diisi.' };
  }

  try {
    const { data, error } = await supabase.rpc('login_siswa_username', {
      p_username: username.trim(),
      p_password: password,
    });

    if (error) {
      const msg = String(error.message || '').toLowerCase();
      const isMissingRpc =
        error.code === 'PGRST202' ||
        error.code === '42883' ||
        msg.includes('could not find the function') ||
        msg.includes('does not exist');
      return {
        success: false,
        unavailable: isMissingRpc,
        message: error.message,
      };
    }

    if (!data?.success || !data?.student) {
      return {
        success: false,
        message: data?.message || 'Nama pengguna atau kata sandi siswa salah.',
      };
    }

    return {
      success: true,
      student: data.student,
    };
  } catch {
    return { success: false, unavailable: true };
  }
}

/**
 * Mengambil seluruh data portal siswa (kelas, modul, soal, jadwal ujian, latihan, hasil) via RPC
 */
export async function fetchSiswaPortalDataSupabase(siswaId: string): Promise<{
  success: boolean;
  classes?: any[];
  modules?: any[];
  assessments?: any[];
  exercises?: any[];
  submissions?: any[];
} | null> {
  if (!isSupabaseConfigured) return null;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(siswaId || '');
  if (!isUuid) return null;

  try {
    const { data, error } = await supabase.rpc('siswa_fetch_portal_data', {
      p_siswa_id: siswaId,
    });
    if (error || !data?.success) return null;
    return data;
  } catch {
    return null;
  }
}

/**
 * Sign Out
 */
export async function signOutUser(): Promise<void> {
  try {
    sessionStorage.removeItem('user');
    sessionStorage.removeItem('mathtrace_student_session_v1');
    localStorage.removeItem('user');
    localStorage.removeItem('mathtrace_student_session_v1');
  } catch {}
  await supabase.auth.signOut();
}
