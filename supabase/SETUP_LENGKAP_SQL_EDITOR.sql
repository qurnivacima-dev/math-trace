-- =============================================================================
-- MATH:TRACE — SKRIP SQL LENGKAP ALL-IN-ONE (UNTUK SUPABASE SQL EDITOR)
-- Aman dijalankan pada database baru maupun database yang sudah terisi sebagian.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Tipe Data Enum
DO $$ BEGIN
  CREATE TYPE role_type AS ENUM ('siswa', 'guru', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE status_akun AS ENUM ('menunggu', 'aktif', 'ditolak', 'nonaktif');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE status_penerbitan AS ENUM ('draf', 'terbit', 'selesai', 'dikunci');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE status_pengerjaan AS ENUM ('draf', 'dikirim', 'dinilai');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. Fungsi Helper Generate Kode Kelas
CREATE OR REPLACE FUNCTION public.generate_kode_kelas()
RETURNS TEXT AS $$
DECLARE
  chars TEXT := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  i INTEGER;
  candidate TEXT;
  exists_flag BOOLEAN;
BEGIN
  LOOP
    candidate := 'MT-';
    FOR i IN 1..4 LOOP
      candidate := candidate || substr(chars, floor(random() * length(chars) + 1)::integer, 1);
    END LOOP;
    SELECT EXISTS (SELECT 1 FROM public.kelas WHERE kode_kelas = candidate) INTO exists_flag;
    IF NOT exists_flag THEN
      RETURN candidate;
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql VOLATILE;

-- 3. Tabel Utama
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role role_type NOT NULL DEFAULT 'guru',
  nama TEXT NOT NULL,
  email TEXT,
  username TEXT UNIQUE,
  sekolah TEXT,
  nip_nuptk TEXT,
  bukti_path TEXT,
  status status_akun NOT NULL DEFAULT 'menunggu',
  alasan_status TEXT,
  diverifikasi_oleh UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  diverifikasi_at TIMESTAMPTZ,
  terakhir_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.kelas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama TEXT NOT NULL,
  tingkat TEXT NOT NULL DEFAULT 'Fase E / Kelas X',
  guru_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kode_kelas VARCHAR(32) UNIQUE NOT NULL DEFAULT public.generate_kode_kelas(),
  pendaftaran_dibuka BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.kelas
  ALTER COLUMN kode_kelas TYPE VARCHAR(32);

CREATE TABLE IF NOT EXISTS public.siswa (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama TEXT NOT NULL,
  kelas_id UUID NOT NULL REFERENCES public.kelas(id) ON DELETE CASCADE,
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  pin_hash TEXT,
  username TEXT,
  password_hash TEXT,
  status status_akun NOT NULL DEFAULT 'aktif',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.siswa
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS password_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_siswa_username_unique
  ON public.siswa (lower(username))
  WHERE username IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.modul (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guru_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  judul TEXT NOT NULL,
  kelas TEXT,
  topik TEXT,
  deskripsi TEXT,
  class_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.modul
  ADD COLUMN IF NOT EXISTS class_code TEXT;

CREATE TABLE IF NOT EXISTS public.soal (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  modul_id UUID NOT NULL REFERENCES public.modul(id) ON DELETE CASCADE,
  tipe TEXT NOT NULL DEFAULT 'essay',
  level_pk INTEGER NOT NULL DEFAULT 1 CHECK (level_pk BETWEEN 1 AND 8),
  topik TEXT,
  pertanyaan TEXT NOT NULL,
  rubrik TEXT,
  opsi JSONB DEFAULT '[]'::jsonb,
  jawaban_benar JSONB,
  kesulitan TEXT NOT NULL DEFAULT 'Sedang',
  poin NUMERIC NOT NULL DEFAULT 10,
  urutan INTEGER NOT NULL DEFAULT 0,
  gambar_paths TEXT[] DEFAULT '{}'::text[],
  is_published BOOLEAN NOT NULL DEFAULT true,
  attachment_name TEXT,
  attachment_type TEXT,
  attachment_url TEXT,
  accepted_answers JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.soal
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS attachment_name TEXT,
  ADD COLUMN IF NOT EXISTS attachment_type TEXT,
  ADD COLUMN IF NOT EXISTS attachment_url TEXT,
  ADD COLUMN IF NOT EXISTS accepted_answers JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS public.paket_asesmen (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guru_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  judul TEXT NOT NULL,
  topik TEXT,
  deskripsi TEXT,
  modul_id UUID REFERENCES public.modul(id) ON DELETE SET NULL,
  nilai_kkm INTEGER NOT NULL DEFAULT 75,
  acak_soal BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.paket_asesmen
  ADD COLUMN IF NOT EXISTS modul_id UUID REFERENCES public.modul(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS nilai_kkm INTEGER NOT NULL DEFAULT 75,
  ADD COLUMN IF NOT EXISTS acak_soal BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.paket_soal (
  paket_id UUID NOT NULL REFERENCES public.paket_asesmen(id) ON DELETE CASCADE,
  soal_id UUID NOT NULL REFERENCES public.soal(id) ON DELETE CASCADE,
  urutan INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (paket_id, soal_id)
);

CREATE TABLE IF NOT EXISTS public.penerbitan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paket_id UUID NOT NULL REFERENCES public.paket_asesmen(id) ON DELETE CASCADE,
  kelas_id UUID NOT NULL REFERENCES public.kelas(id) ON DELETE CASCADE,
  judul TEXT,
  mulai TIMESTAMPTZ NOT NULL DEFAULT now(),
  selesai TIMESTAMPTZ,
  durasi_menit INTEGER NOT NULL DEFAULT 60,
  tampilkan_pembahasan BOOLEAN NOT NULL DEFAULT false,
  status status_penerbitan NOT NULL DEFAULT 'draf',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.penerbitan
  ADD COLUMN IF NOT EXISTS judul TEXT;

CREATE TABLE IF NOT EXISTS public.latihan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guru_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  modul_id UUID REFERENCES public.modul(id) ON DELETE SET NULL,
  judul TEXT NOT NULL,
  deskripsi TEXT NOT NULL DEFAULT '',
  target_class_codes TEXT[] NOT NULL DEFAULT '{}'::text[],
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'locked', 'completed')),
  file_name TEXT,
  file_type TEXT,
  file_size INTEGER,
  file_data_url TEXT,
  question_ids TEXT[] NOT NULL DEFAULT '{}'::text[],
  shuffle_questions BOOLEAN NOT NULL DEFAULT false,
  duration_minutes INTEGER NOT NULL DEFAULT 45,
  start_at TIMESTAMPTZ,
  deadline_at TIMESTAMPTZ,
  allow_late BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pengerjaan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  penerbitan_id UUID REFERENCES public.penerbitan(id) ON DELETE CASCADE,
  latihan_id UUID REFERENCES public.latihan(id) ON DELETE CASCADE,
  modul_id UUID REFERENCES public.modul(id) ON DELETE SET NULL,
  siswa_id UUID NOT NULL REFERENCES public.siswa(id) ON DELETE CASCADE,
  tipe_submisi TEXT NOT NULL DEFAULT 'case',
  judul_tugas TEXT,
  topik_tugas TEXT,
  kelas_kode TEXT,
  kelas_nama TEXT,
  snapshot_soal JSONB NOT NULL DEFAULT '[]'::jsonb,
  jawaban JSONB NOT NULL DEFAULT '[]'::jsonb,
  status status_pengerjaan NOT NULL DEFAULT 'draf',
  mulai_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  kirim_at TIMESTAMPTZ,
  attachment_name TEXT,
  attachment_type TEXT,
  attachment_url TEXT,
  catatan_siswa TEXT,
  total_soal INTEGER NOT NULL DEFAULT 0,
  jumlah_benar INTEGER NOT NULL DEFAULT 0,
  jumlah_salah INTEGER NOT NULL DEFAULT 0,
  status_nilai TEXT NOT NULL DEFAULT 'graded',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (penerbitan_id, siswa_id)
);

ALTER TABLE public.pengerjaan
  ALTER COLUMN penerbitan_id DROP NOT NULL;

ALTER TABLE public.pengerjaan
  ADD COLUMN IF NOT EXISTS latihan_id UUID REFERENCES public.latihan(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS modul_id UUID REFERENCES public.modul(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS tipe_submisi TEXT NOT NULL DEFAULT 'case',
  ADD COLUMN IF NOT EXISTS judul_tugas TEXT,
  ADD COLUMN IF NOT EXISTS topik_tugas TEXT,
  ADD COLUMN IF NOT EXISTS kelas_kode TEXT,
  ADD COLUMN IF NOT EXISTS kelas_nama TEXT,
  ADD COLUMN IF NOT EXISTS attachment_name TEXT,
  ADD COLUMN IF NOT EXISTS attachment_type TEXT,
  ADD COLUMN IF NOT EXISTS attachment_url TEXT,
  ADD COLUMN IF NOT EXISTS catatan_siswa TEXT,
  ADD COLUMN IF NOT EXISTS total_soal INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS jumlah_benar INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS jumlah_salah INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status_nilai TEXT NOT NULL DEFAULT 'graded';

CREATE TABLE IF NOT EXISTS public.penilaian (
  pengerjaan_id UUID PRIMARY KEY REFERENCES public.pengerjaan(id) ON DELETE CASCADE,
  skor_per_soal JSONB NOT NULL DEFAULT '{}'::jsonb,
  total NUMERIC NOT NULL DEFAULT 0,
  umpan_balik TEXT,
  level_pk INTEGER NOT NULL DEFAULT 1 CHECK (level_pk BETWEEN 1 AND 8),
  dinilai_oleh TEXT NOT NULL DEFAULT 'guru',
  dinilai_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  terverifikasi_guru BOOLEAN NOT NULL DEFAULT false,
  rekomendasi_remedial BOOLEAN NOT NULL DEFAULT false,
  skor_manual NUMERIC
);

ALTER TABLE public.penilaian
  ADD COLUMN IF NOT EXISTS terverifikasi_guru BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS rekomendasi_remedial BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS skor_manual NUMERIC;

CREATE TABLE IF NOT EXISTS public.log_aktivitas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  aktor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  aktor_nama TEXT,
  peran TEXT,
  kelas_id UUID REFERENCES public.kelas(id) ON DELETE SET NULL,
  aksi TEXT NOT NULL,
  target_id TEXT,
  keterangan TEXT,
  ip_address TEXT,
  user_agent TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  waktu TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.log_aktivitas
  ADD COLUMN IF NOT EXISTS aktor_nama TEXT,
  ADD COLUMN IF NOT EXISTS peran TEXT,
  ADD COLUMN IF NOT EXISTS kelas_id UUID REFERENCES public.kelas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ip_address TEXT,
  ADD COLUMN IF NOT EXISTS user_agent TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.percobaan_login (
  kunci TEXT PRIMARY KEY,
  jumlah INTEGER NOT NULL DEFAULT 1,
  terkunci_sampai TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.peristiwa_keamanan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  waktu TIMESTAMPTZ NOT NULL DEFAULT now(),
  keparahan TEXT NOT NULL CHECK (keparahan IN ('Rendah', 'Sedang', 'Tinggi')),
  jenis TEXT NOT NULL,
  pengguna_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  pengguna_nama TEXT,
  ringkasan TEXT NOT NULL,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'Baru' CHECK (status IN ('Baru', 'Ditinjau', 'Selesai', 'Diabaikan')),
  catatan_admin TEXT,
  ditinjau_oleh UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ditinjau_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.aturan_deteksi (
  id TEXT PRIMARY KEY,
  nama TEXT NOT NULL,
  deskripsi TEXT NOT NULL,
  aktif BOOLEAN NOT NULL DEFAULT true,
  ambang_nilai INTEGER NOT NULL DEFAULT 5,
  jendela_menit INTEGER NOT NULL DEFAULT 10,
  keparahan TEXT NOT NULL DEFAULT 'Sedang' CHECK (keparahan IN ('Rendah', 'Sedang', 'Tinggi')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.aturan_deteksi (id, nama, deskripsi, aktif, ambang_nilai, jendela_menit, keparahan)
VALUES
  ('login_gagal_berulang', 'Login Gagal Berulang', 'Mendeteksi percobaan login gagal berulang pada satu akun atau satu IP.', true, 5, 10, 'Tinggi'),
  ('banyak_ip', 'Login Banyak IP / Perangkat', 'Satu akun masuk dari beberapa alamat IP atau perangkat berbeda dalam waktu singkat.', true, 3, 15, 'Tinggi'),
  ('ujian_terlalu_cepat', 'Pengiriman Ujian Terlalu Cepat', 'Siswa mengirim ujian jauh di bawah durasi wajar (persentase durasi minimum).', true, 15, 60, 'Sedang'),
  ('jawaban_identik', 'Jawaban Identik Berdekatan', 'Beberapa siswa mengirim pola jawaban identik dalam jendela waktu berdekatan.', true, 2, 5, 'Tinggi'),
  ('pelanggaran_rls', 'Percobaan Akses Lintas Data (RLS)', 'Siswa mencoba mengakses atau memodifikasi data milik pengguna lain.', true, 1, 10, 'Tinggi'),
  ('hapus_massal', 'Penghapusan Data Massal oleh Guru', 'Guru menghapus soal, modul, atau siswa dalam jumlah besar sekaligus.', true, 5, 5, 'Sedang'),
  ('lonjakan_pendaftar', 'Lonjakan Pendaftar Guru', 'Lonjakan pendaftaran akun guru baru dalam waktu singkat (indikasi spam).', true, 5, 15, 'Sedang'),
  ('login_akun_nonaktif', 'Upaya Login Akun Nonaktif/Ditolak', 'Percobaan masuk ke akun yang berstatus nonaktif atau ditolak.', true, 1, 10, 'Rendah'),
  ('aktivitas_jam_tak_wajar', 'Aktivitas Jam Tidak Wajar', 'Pola aktivitas tinggi di luar jam belajar wajar (00:00 - 04:30 WIB).', true, 10, 60, 'Rendah')
ON CONFLICT (id) DO NOTHING;

-- 4. Indeks
CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles(username);
CREATE INDEX IF NOT EXISTS idx_profiles_role_status ON public.profiles(role, status);
CREATE INDEX IF NOT EXISTS idx_kelas_guru_id ON public.kelas(guru_id);
CREATE INDEX IF NOT EXISTS idx_kelas_kode_kelas ON public.kelas(kode_kelas);
CREATE INDEX IF NOT EXISTS idx_siswa_kelas_id ON public.siswa(kelas_id);
CREATE INDEX IF NOT EXISTS idx_siswa_auth_user_id ON public.siswa(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_modul_guru_id ON public.modul(guru_id);
CREATE INDEX IF NOT EXISTS idx_soal_modul_id ON public.soal(modul_id);
CREATE INDEX IF NOT EXISTS idx_paket_guru_id ON public.paket_asesmen(guru_id);
CREATE INDEX IF NOT EXISTS idx_penerbitan_kelas_id ON public.penerbitan(kelas_id);
CREATE INDEX IF NOT EXISTS idx_penerbitan_paket_id ON public.penerbitan(paket_id);
CREATE INDEX IF NOT EXISTS idx_latihan_guru_id ON public.latihan(guru_id);
CREATE INDEX IF NOT EXISTS idx_latihan_modul_id ON public.latihan(modul_id);
CREATE INDEX IF NOT EXISTS idx_pengerjaan_penerbitan ON public.pengerjaan(penerbitan_id);
CREATE INDEX IF NOT EXISTS idx_pengerjaan_siswa ON public.pengerjaan(siswa_id);
CREATE INDEX IF NOT EXISTS idx_log_aktivitas_waktu ON public.log_aktivitas(waktu DESC);
CREATE INDEX IF NOT EXISTS idx_log_aktivitas_aksi ON public.log_aktivitas(aksi);
CREATE INDEX IF NOT EXISTS idx_log_aktivitas_aktor ON public.log_aktivitas(aktor_id);
CREATE INDEX IF NOT EXISTS idx_log_aktivitas_peran ON public.log_aktivitas(peran);
CREATE INDEX IF NOT EXISTS idx_peristiwa_waktu ON public.peristiwa_keamanan(waktu DESC);
CREATE INDEX IF NOT EXISTS idx_peristiwa_status ON public.peristiwa_keamanan(status);
CREATE INDEX IF NOT EXISTS idx_peristiwa_keparahan ON public.peristiwa_keamanan(keparahan);

-- 5. Trigger updated_at & handle_new_user
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_modul_updated_at ON public.modul;
CREATE TRIGGER trg_modul_updated_at BEFORE UPDATE ON public.modul
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_soal_updated_at ON public.soal;
CREATE TRIGGER trg_soal_updated_at BEFORE UPDATE ON public.soal
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_latihan_updated_at ON public.latihan;
CREATE TRIGGER trg_latihan_updated_at BEFORE UPDATE ON public.latihan
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_nama TEXT;
  v_username TEXT;
  v_sekolah TEXT;
  v_nip TEXT;
  v_role role_type;
BEGIN
  v_nama := coalesce(NEW.raw_user_meta_data->>'nama', split_part(NEW.email, '@', 1));
  v_username := coalesce(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1));
  v_sekolah := NEW.raw_user_meta_data->>'sekolah';
  v_nip := NEW.raw_user_meta_data->>'nip_nuptk';

  IF NEW.email LIKE 'siswa-%@mathtrace.internal' THEN
    v_role := 'siswa';
  ELSE
    v_role := 'guru';
  END IF;

  INSERT INTO public.profiles (id, role, nama, email, username, sekolah, nip_nuptk, status)
  VALUES (
    NEW.id, v_role, v_nama, NEW.email, v_username, v_sekolah, v_nip,
    CASE WHEN v_role = 'siswa' THEN 'aktif'::status_akun ELSE 'menunggu'::status_akun END
  )
  ON CONFLICT (id) DO UPDATE SET nama = EXCLUDED.nama, email = EXCLUDED.email;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 6. Helper Keamanan & RLS
CREATE OR REPLACE FUNCTION public.auth_role()
RETURNS TEXT AS $$
DECLARE v_role TEXT;
BEGIN
  SELECT role::text INTO v_role FROM public.profiles WHERE id = auth.uid();
  RETURN coalesce(v_role, 'anon');
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.auth_status()
RETURNS TEXT AS $$
DECLARE v_status TEXT;
BEGIN
  SELECT status::text INTO v_status FROM public.profiles WHERE id = auth.uid();
  RETURN coalesce(v_status, 'nonaktif');
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.auth_role() = 'admin' AND public.auth_status() = 'aktif';
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.auth_status() = 'aktif';
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.auth_siswa_id()
RETURNS UUID AS $$
DECLARE v_id UUID;
BEGIN
  SELECT id INTO v_id FROM public.siswa WHERE auth_user_id = auth.uid() LIMIT 1;
  RETURN v_id;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.auth_siswa_kelas_id()
RETURNS UUID AS $$
DECLARE v_kelas_id UUID;
BEGIN
  SELECT kelas_id INTO v_kelas_id FROM public.siswa WHERE auth_user_id = auth.uid() LIMIT 1;
  RETURN v_kelas_id;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.auth_siswa_kode_kelas()
RETURNS TEXT AS $$
DECLARE v_kode TEXT;
BEGIN
  SELECT k.kode_kelas INTO v_kode
  FROM public.siswa s
  JOIN public.kelas k ON k.id = s.kelas_id
  WHERE s.auth_user_id = auth.uid()
  LIMIT 1;
  RETURN v_kode;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_guru_of_kelas(p_kelas_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.kelas
    WHERE id = p_kelas_id AND guru_id = auth.uid()
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_active_profile(p_profile_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_profile_id AND status = 'aktif'
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_siswa_nonaktif(p_siswa_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.siswa
    WHERE id = p_siswa_id AND status = 'nonaktif'
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kelas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.siswa ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modul ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.soal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paket_asesmen ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paket_soal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.penerbitan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.latihan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pengerjaan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.penilaian ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.log_aktivitas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.percobaan_login ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.peristiwa_keamanan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aturan_deteksi ENABLE ROW LEVEL SECURITY;

-- Policies: PROFILES
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
FOR SELECT USING ((auth.uid() = id AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
FOR UPDATE USING (auth.uid() = id AND public.is_active_user())
WITH CHECK (
  auth.uid() = id AND
  role::text = public.auth_role() AND
  status::text = public.auth_status()
);

DROP POLICY IF EXISTS "profiles_update_admin" ON public.profiles;
CREATE POLICY "profiles_update_admin" ON public.profiles
FOR UPDATE USING (public.is_admin());

-- Policies: KELAS (bebas rekursi karena memakai helper SECURITY DEFINER)
DROP POLICY IF EXISTS "kelas_select_guru_admin" ON public.kelas;
CREATE POLICY "kelas_select_guru_admin" ON public.kelas
FOR SELECT USING ((guru_id = auth.uid() AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "kelas_select_siswa" ON public.kelas;
CREATE POLICY "kelas_select_siswa" ON public.kelas
FOR SELECT USING (
  id = public.auth_siswa_kelas_id() AND
  public.is_active_profile(guru_id) AND
  public.is_active_user()
);

DROP POLICY IF EXISTS "kelas_insert_guru" ON public.kelas;
CREATE POLICY "kelas_insert_guru" ON public.kelas
FOR INSERT WITH CHECK ((guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "kelas_update_guru" ON public.kelas;
CREATE POLICY "kelas_update_guru" ON public.kelas
FOR UPDATE USING ((guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "kelas_delete_guru" ON public.kelas;
CREATE POLICY "kelas_delete_guru" ON public.kelas
FOR DELETE USING ((guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()) OR public.is_admin());

-- Policies: SISWA (bebas rekursi karena memakai is_guru_of_kelas)
DROP POLICY IF EXISTS "siswa_select_guru_admin" ON public.siswa;
CREATE POLICY "siswa_select_guru_admin" ON public.siswa
FOR SELECT USING (
  (public.is_guru_of_kelas(kelas_id) AND public.is_active_user()) OR
  public.is_admin() OR
  (auth_user_id = auth.uid() AND public.is_active_user())
);

DROP POLICY IF EXISTS "siswa_insert_guru" ON public.siswa;
CREATE POLICY "siswa_insert_guru" ON public.siswa
FOR INSERT WITH CHECK ((public.is_guru_of_kelas(kelas_id) AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "siswa_update_guru" ON public.siswa;
CREATE POLICY "siswa_update_guru" ON public.siswa
FOR UPDATE USING (public.is_guru_of_kelas(kelas_id) AND public.is_active_user())
WITH CHECK (status <> 'aktif' OR NOT public.is_siswa_nonaktif(id));

DROP POLICY IF EXISTS "siswa_delete_guru" ON public.siswa;
CREATE POLICY "siswa_delete_guru" ON public.siswa
FOR DELETE USING ((public.is_guru_of_kelas(kelas_id) AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "siswa_update_admin" ON public.siswa;
CREATE POLICY "siswa_update_admin" ON public.siswa
FOR UPDATE USING (public.is_admin());

-- Policies: MODUL & SOAL
DROP POLICY IF EXISTS "modul_select" ON public.modul;
CREATE POLICY "modul_select" ON public.modul
FOR SELECT USING ((guru_id = auth.uid() AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "modul_insert_guru" ON public.modul;
CREATE POLICY "modul_insert_guru" ON public.modul
FOR INSERT WITH CHECK (guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user());

DROP POLICY IF EXISTS "modul_update_guru" ON public.modul;
CREATE POLICY "modul_update_guru" ON public.modul
FOR UPDATE USING (guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user());

DROP POLICY IF EXISTS "modul_delete_guru" ON public.modul;
CREATE POLICY "modul_delete_guru" ON public.modul
FOR DELETE USING (guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user());

DROP POLICY IF EXISTS "soal_guru_admin" ON public.soal;
CREATE POLICY "soal_guru_admin" ON public.soal
FOR ALL USING (modul_id IN (SELECT id FROM public.modul WHERE guru_id = auth.uid() AND public.is_active_user()) OR public.is_admin());

-- Policies: PAKET & PENERBITAN
DROP POLICY IF EXISTS "paket_asesmen_all" ON public.paket_asesmen;
CREATE POLICY "paket_asesmen_all" ON public.paket_asesmen
FOR ALL USING ((guru_id = auth.uid() AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "paket_soal_all" ON public.paket_soal;
CREATE POLICY "paket_soal_all" ON public.paket_soal
FOR ALL USING (paket_id IN (SELECT id FROM public.paket_asesmen WHERE guru_id = auth.uid() AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "penerbitan_select_guru_admin" ON public.penerbitan;
CREATE POLICY "penerbitan_select_guru_admin" ON public.penerbitan
FOR SELECT USING ((public.is_guru_of_kelas(kelas_id) AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "penerbitan_select_siswa" ON public.penerbitan;
CREATE POLICY "penerbitan_select_siswa" ON public.penerbitan
FOR SELECT USING (
  kelas_id = public.auth_siswa_kelas_id() AND
  status = 'terbit' AND
  public.is_active_user()
);

DROP POLICY IF EXISTS "penerbitan_write_guru" ON public.penerbitan;
CREATE POLICY "penerbitan_write_guru" ON public.penerbitan
FOR ALL USING ((public.is_guru_of_kelas(kelas_id) AND public.is_active_user()) OR public.is_admin());

-- Policies: LATIHAN
DROP POLICY IF EXISTS "latihan_select_guru_admin" ON public.latihan;
CREATE POLICY "latihan_select_guru_admin" ON public.latihan
FOR SELECT USING ((guru_id = auth.uid() AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "latihan_select_siswa" ON public.latihan;
CREATE POLICY "latihan_select_siswa" ON public.latihan
FOR SELECT USING (
  status IN ('active', 'locked', 'completed') AND
  public.auth_siswa_kode_kelas() = ANY(latihan.target_class_codes) AND
  public.is_active_user()
);

DROP POLICY IF EXISTS "latihan_write_guru" ON public.latihan;
CREATE POLICY "latihan_write_guru" ON public.latihan
FOR ALL USING ((guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()) OR public.is_admin());

-- Policies: PENGERJAAN & PENILAIAN
DROP POLICY IF EXISTS "pengerjaan_select_siswa" ON public.pengerjaan;
CREATE POLICY "pengerjaan_select_siswa" ON public.pengerjaan
FOR SELECT USING (siswa_id = public.auth_siswa_id() AND public.is_active_user());

DROP POLICY IF EXISTS "pengerjaan_update_siswa_draf" ON public.pengerjaan;
CREATE POLICY "pengerjaan_update_siswa_draf" ON public.pengerjaan
FOR UPDATE USING (siswa_id = public.auth_siswa_id() AND status = 'draf' AND public.is_active_user())
WITH CHECK (siswa_id = public.auth_siswa_id() AND public.is_active_user());

DROP POLICY IF EXISTS "pengerjaan_select_guru_admin" ON public.pengerjaan;
CREATE POLICY "pengerjaan_select_guru_admin" ON public.pengerjaan
FOR SELECT USING (
  penerbitan_id IN (SELECT id FROM public.penerbitan WHERE kelas_id IN (SELECT id FROM public.kelas WHERE guru_id = auth.uid() AND public.is_active_user())) OR
  latihan_id IN (SELECT id FROM public.latihan WHERE guru_id = auth.uid() AND public.is_active_user()) OR
  siswa_id IN (SELECT s.id FROM public.siswa s JOIN public.kelas k ON k.id = s.kelas_id WHERE k.guru_id = auth.uid() AND public.is_active_user()) OR
  public.is_admin()
);

DROP POLICY IF EXISTS "pengerjaan_update_guru" ON public.pengerjaan;
CREATE POLICY "pengerjaan_update_guru" ON public.pengerjaan
FOR UPDATE USING (
  penerbitan_id IN (SELECT id FROM public.penerbitan WHERE kelas_id IN (SELECT id FROM public.kelas WHERE guru_id = auth.uid() AND public.is_active_user())) OR
  latihan_id IN (SELECT id FROM public.latihan WHERE guru_id = auth.uid() AND public.is_active_user()) OR
  siswa_id IN (SELECT s.id FROM public.siswa s JOIN public.kelas k ON k.id = s.kelas_id WHERE k.guru_id = auth.uid() AND public.is_active_user())
);

DROP POLICY IF EXISTS "penilaian_select_siswa" ON public.penilaian;
CREATE POLICY "penilaian_select_siswa" ON public.penilaian
FOR SELECT USING (pengerjaan_id IN (SELECT id FROM public.pengerjaan WHERE siswa_id = public.auth_siswa_id()) AND public.is_active_user());

DROP POLICY IF EXISTS "penilaian_write_guru" ON public.penilaian;
CREATE POLICY "penilaian_write_guru" ON public.penilaian
FOR ALL USING (
  pengerjaan_id IN (
    SELECT pg.id FROM public.pengerjaan pg
    LEFT JOIN public.penerbitan pen ON pen.id = pg.penerbitan_id
    LEFT JOIN public.kelas k1 ON k1.id = pen.kelas_id
    LEFT JOIN public.latihan lat ON lat.id = pg.latihan_id
    LEFT JOIN public.siswa s ON s.id = pg.siswa_id
    LEFT JOIN public.kelas k2 ON k2.id = s.kelas_id
    WHERE (k1.guru_id = auth.uid() OR lat.guru_id = auth.uid() OR k2.guru_id = auth.uid()) AND public.is_active_user()
  )
);

DROP POLICY IF EXISTS "penilaian_select_admin" ON public.penilaian;
CREATE POLICY "penilaian_select_admin" ON public.penilaian
FOR SELECT USING (public.is_admin());

-- Policies: LOG, PERCOBAAN LOGIN, KEAMANAN
DROP POLICY IF EXISTS "log_insert_all_active" ON public.log_aktivitas;
CREATE POLICY "log_insert_all_active" ON public.log_aktivitas
FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "log_select_admin_only" ON public.log_aktivitas;
CREATE POLICY "log_select_admin_only" ON public.log_aktivitas
FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "percobaan_login_all" ON public.percobaan_login;
CREATE POLICY "percobaan_login_all" ON public.percobaan_login
FOR ALL USING (true);

DROP POLICY IF EXISTS "peristiwa_select_admin" ON public.peristiwa_keamanan;
CREATE POLICY "peristiwa_select_admin" ON public.peristiwa_keamanan
FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "peristiwa_update_admin" ON public.peristiwa_keamanan;
CREATE POLICY "peristiwa_update_admin" ON public.peristiwa_keamanan
FOR UPDATE USING (public.is_admin());

DROP POLICY IF EXISTS "aturan_select_admin" ON public.aturan_deteksi;
CREATE POLICY "aturan_select_admin" ON public.aturan_deteksi
FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "aturan_update_admin" ON public.aturan_deteksi;
CREATE POLICY "aturan_update_admin" ON public.aturan_deteksi
FOR UPDATE USING (public.is_admin());

-- 7. RPC & Stored Procedures
CREATE OR REPLACE FUNCTION public.get_email_by_username(p_username TEXT)
RETURNS TEXT AS $$
DECLARE v_email TEXT;
BEGIN
  SELECT email INTO v_email FROM public.profiles WHERE lower(username) = lower(trim(p_username)) LIMIT 1;
  RETURN v_email;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.get_email_by_username(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.cek_kode_kelas(p_kode TEXT)
RETURNS JSONB AS $$
DECLARE
  v_kelas RECORD;
  v_guru_nama TEXT;
  v_siswa_list JSONB;
BEGIN
  SELECT k.id, k.nama, k.tingkat, k.guru_id, k.pendaftaran_dibuka INTO v_kelas
  FROM public.kelas k JOIN public.profiles p ON p.id = k.guru_id
  WHERE upper(trim(k.kode_kelas)) = upper(trim(p_kode)) AND p.status = 'aktif' LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Kode kelas tidak ditemukan atau guru belum aktif.');
  END IF;
  IF NOT v_kelas.pendaftaran_dibuka THEN
    RETURN jsonb_build_object('success', false, 'message', 'Pendaftaran untuk kelas ini sedang ditutup oleh guru.');
  END IF;

  SELECT nama INTO v_guru_nama FROM public.profiles WHERE id = v_kelas.guru_id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'nama', nama) ORDER BY nama ASC), '[]'::jsonb) INTO v_siswa_list
  FROM public.siswa WHERE kelas_id = v_kelas.id AND status = 'aktif';

  RETURN jsonb_build_object('success', true, 'kelas_id', v_kelas.id, 'nama_kelas', v_kelas.nama, 'tingkat', v_kelas.tingkat, 'nama_guru', v_guru_nama, 'daftar_siswa', v_siswa_list);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.cek_kode_kelas(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.mulai_pengerjaan(p_penerbitan_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_siswa_id UUID;
  v_penerbitan RECORD;
  v_pengerjaan RECORD;
  v_snapshot JSONB;
BEGIN
  SELECT id INTO v_siswa_id FROM public.siswa WHERE auth_user_id = auth.uid() LIMIT 1;
  IF v_siswa_id IS NULL THEN
    SELECT id INTO v_siswa_id FROM public.profiles WHERE id = auth.uid() AND role = 'siswa' LIMIT 1;
  END IF;
  IF v_siswa_id IS NULL THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya siswa terdaftar yang dapat mengerjakan ujian.';
  END IF;

  SELECT id, paket_id, kelas_id, status, mulai, selesai, durasi_menit INTO v_penerbitan
  FROM public.penerbitan WHERE id = p_penerbitan_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Ujian tidak ditemukan.'; END IF;
  IF v_penerbitan.status <> 'terbit' THEN RAISE EXCEPTION 'Ujian ini sedang tidak aktif atau belum diterbitkan.'; END IF;

  SELECT * INTO v_pengerjaan FROM public.pengerjaan WHERE penerbitan_id = p_penerbitan_id AND siswa_id = v_siswa_id;
  IF FOUND THEN RETURN row_to_json(v_pengerjaan)::jsonb; END IF;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id, 'tipe', s.tipe, 'level_pk', s.level_pk, 'topik', s.topik,
      'pertanyaan', s.pertanyaan, 'opsi', s.opsi, 'kesulitan', s.kesulitan,
      'poin', s.poin, 'urutan', ps.urutan, 'gambar_paths', s.gambar_paths
    ) ORDER BY ps.urutan ASC
  ), '[]'::jsonb) INTO v_snapshot
  FROM public.paket_soal ps JOIN public.soal s ON s.id = ps.soal_id WHERE ps.paket_id = v_penerbitan.paket_id;

  INSERT INTO public.pengerjaan (penerbitan_id, siswa_id, snapshot_soal, jawaban, status, mulai_at)
  VALUES (p_penerbitan_id, v_siswa_id, v_snapshot, '[]'::jsonb, 'draf', now())
  RETURNING * INTO v_pengerjaan;

  RETURN row_to_json(v_pengerjaan)::jsonb;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.mulai_pengerjaan(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.kirim_pengerjaan(p_pengerjaan_id UUID, p_jawaban JSONB)
RETURNS JSONB AS $$
DECLARE
  v_siswa_id UUID;
  v_pengerjaan RECORD;
  v_batas_waktu TIMESTAMPTZ;
  v_total_skor NUMERIC := 0;
  v_soal_item JSONB;
  v_jawaban_item JSONB;
  v_skor_map JSONB := '{}'::jsonb;
  v_soal_id TEXT;
  v_benar_val JSONB;
  v_poin NUMERIC;
BEGIN
  SELECT id INTO v_siswa_id FROM public.siswa WHERE auth_user_id = auth.uid() LIMIT 1;
  SELECT p.*, pen.paket_id, pen.durasi_menit, pen.selesai INTO v_pengerjaan
  FROM public.pengerjaan p JOIN public.penerbitan pen ON pen.id = p.penerbitan_id WHERE p.id = p_pengerjaan_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'Data pengerjaan tidak ditemukan.'; END IF;
  IF v_pengerjaan.siswa_id <> v_siswa_id AND NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak.'; END IF;
  IF v_pengerjaan.status <> 'draf' THEN
    RETURN jsonb_build_object('success', true, 'message', 'Pengerjaan sudah dikirim sebelumnya.', 'status', v_pengerjaan.status);
  END IF;

  v_batas_waktu := v_pengerjaan.mulai_at + (v_pengerjaan.durasi_menit || ' minutes')::interval;
  IF v_pengerjaan.selesai IS NOT NULL AND v_pengerjaan.selesai < v_batas_waktu THEN
    v_batas_waktu := v_pengerjaan.selesai;
  END IF;
  IF now() > (v_batas_waktu + interval '2 minutes') THEN
    RAISE EXCEPTION 'Batas waktu pengumpulan telah berakhir.';
  END IF;

  FOR v_soal_item IN SELECT * FROM jsonb_array_elements(v_pengerjaan.snapshot_soal) LOOP
    v_soal_id := v_soal_item->>'id';
    v_poin := coalesce((v_soal_item->>'poin')::numeric, 10);
    SELECT jawaban_benar INTO v_benar_val FROM public.soal WHERE id = v_soal_id::uuid;
    v_jawaban_item := NULL;
    FOR v_jawaban_item IN SELECT * FROM jsonb_array_elements(p_jawaban) LOOP
      IF v_jawaban_item->>'questionId' = v_soal_id THEN EXIT; END IF;
    END LOOP;
    IF v_jawaban_item IS NOT NULL AND (v_soal_item->>'tipe' IN ('mc', 'true_false')) THEN
      IF v_benar_val IS NOT NULL AND v_jawaban_item->'answerIndex' = v_benar_val THEN
        v_total_skor := v_total_skor + v_poin;
        v_skor_map := v_skor_map || jsonb_build_object(v_soal_id, v_poin);
      ELSE
        v_skor_map := v_skor_map || jsonb_build_object(v_soal_id, 0);
      END IF;
    ELSE
      v_skor_map := v_skor_map || jsonb_build_object(v_soal_id, 0);
    END IF;
  END LOOP;

  UPDATE public.pengerjaan SET jawaban = p_jawaban, status = 'dikirim', kirim_at = now() WHERE id = p_pengerjaan_id;
  INSERT INTO public.penilaian (pengerjaan_id, skor_per_soal, total, dinilai_oleh, dinilai_at)
  VALUES (p_pengerjaan_id, v_skor_map, v_total_skor, 'sistem_auto', now())
  ON CONFLICT (pengerjaan_id) DO UPDATE SET skor_per_soal = EXCLUDED.skor_per_soal, total = EXCLUDED.total, dinilai_at = now();

  RETURN jsonb_build_object('success', true, 'message', 'Jawaban berhasil dikirim.', 'pengerjaan_id', p_pengerjaan_id, 'total_skor', v_total_skor);
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.kirim_pengerjaan(UUID, JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.buat_ulang_kode_kelas(p_kelas_id UUID)
RETURNS TEXT AS $$
DECLARE v_new_code TEXT; v_guru_id UUID;
BEGIN
  SELECT guru_id INTO v_guru_id FROM public.kelas WHERE id = p_kelas_id;
  IF v_guru_id IS NULL THEN RAISE EXCEPTION 'Kelas tidak ditemukan.'; END IF;
  IF v_guru_id <> auth.uid() AND NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak.'; END IF;
  v_new_code := public.generate_kode_kelas();
  UPDATE public.kelas SET kode_kelas = v_new_code WHERE id = p_kelas_id;
  RETURN v_new_code;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.buat_ulang_kode_kelas(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_verifikasi_guru(p_guru_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak.'; END IF;
  UPDATE public.profiles SET status = 'aktif', diverifikasi_oleh = auth.uid(), diverifikasi_at = now(), alasan_status = NULL WHERE id = p_guru_id;
  INSERT INTO public.log_aktivitas (aktor_id, aksi, target_id, keterangan) VALUES (auth.uid(), 'VERIFIKASI_GURU', p_guru_id::text, 'Admin menyetujui akun guru');
  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.admin_verifikasi_guru(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_tolak_guru(p_guru_id UUID, p_alasan TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak.'; END IF;
  UPDATE public.profiles SET status = 'ditolak', alasan_status = p_alasan, diverifikasi_oleh = auth.uid(), diverifikasi_at = now() WHERE id = p_guru_id;
  INSERT INTO public.log_aktivitas (aktor_id, aksi, target_id, keterangan) VALUES (auth.uid(), 'TOLAK_GURU', p_guru_id::text, 'Admin menolak pendaftaran guru: ' || p_alasan);
  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.admin_tolak_guru(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_status(p_user_id UUID, p_status status_akun, p_alasan TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak.'; END IF;
  UPDATE public.profiles SET status = p_status, alasan_status = p_alasan WHERE id = p_user_id;
  UPDATE public.siswa SET status = p_status WHERE auth_user_id = p_user_id OR id = p_user_id;
  INSERT INTO public.log_aktivitas (aktor_id, aksi, target_id, keterangan) VALUES (auth.uid(), 'UBAH_STATUS_AKUN', p_user_id::text, 'Status diubah ke ' || p_status || ': ' || coalesce(p_alasan, ''));
  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions;
GRANT EXECUTE ON FUNCTION public.admin_set_status(UUID, status_akun, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.reset_pin_siswa(p_siswa_id UUID)
RETURNS BOOLEAN AS $$
DECLARE v_kelas_guru UUID;
BEGIN
  SELECT k.guru_id INTO v_kelas_guru FROM public.siswa s JOIN public.kelas k ON k.id = s.kelas_id WHERE s.id = p_siswa_id;
  IF v_kelas_guru IS NULL THEN RAISE EXCEPTION 'Siswa tidak ditemukan.'; END IF;
  IF v_kelas_guru <> auth.uid() AND NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak.'; END IF;
  UPDATE public.siswa SET pin_hash = NULL WHERE id = p_siswa_id;
  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.reset_pin_siswa(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.siswa_login_rpc(p_kode TEXT, p_siswa_id UUID, p_pin TEXT)
RETURNS JSONB AS $$
DECLARE v_siswa RECORD; v_percobaan RECORD; v_hash TEXT; v_key TEXT;
BEGIN
  v_key := 'pin:' || p_siswa_id::text;
  SELECT * INTO v_percobaan FROM public.percobaan_login WHERE kunci = v_key;
  IF FOUND AND v_percobaan.terkunci_sampai IS NOT NULL AND v_percobaan.terkunci_sampai > now() THEN
    RETURN jsonb_build_object('success', false, 'message', 'Terlalu banyak percobaan gagal. Akun dikunci sementara selama 1 menit.');
  END IF;
  SELECT s.*, k.kode_kelas, k.nama as nama_kelas INTO v_siswa FROM public.siswa s JOIN public.kelas k ON k.id = s.kelas_id WHERE s.id = p_siswa_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'message', 'Data siswa tidak ditemukan.'); END IF;
  IF upper(trim(v_siswa.kode_kelas)) <> upper(trim(p_kode)) THEN RETURN jsonb_build_object('success', false, 'message', 'Kode kelas tidak sesuai.'); END IF;
  IF v_siswa.status <> 'aktif' THEN RETURN jsonb_build_object('success', false, 'message', 'Status akun siswa tidak aktif.'); END IF;
  IF v_siswa.pin_hash IS NULL OR v_siswa.pin_hash = '' THEN
    v_hash := crypt(p_pin, gen_salt('bf', 8));
    UPDATE public.siswa SET pin_hash = v_hash WHERE id = p_siswa_id;
  ELSE
    IF v_siswa.pin_hash <> crypt(p_pin, v_siswa.pin_hash) THEN
      INSERT INTO public.percobaan_login (kunci, jumlah, terkunci_sampai) VALUES (v_key, 1, NULL)
      ON CONFLICT (kunci) DO UPDATE SET jumlah = public.percobaan_login.jumlah + 1, terkunci_sampai = CASE WHEN public.percobaan_login.jumlah + 1 >= 5 THEN now() + interval '1 minute' ELSE NULL END;
      RETURN jsonb_build_object('success', false, 'message', 'PIN salah.');
    END IF;
  END IF;
  DELETE FROM public.percobaan_login WHERE kunci = v_key;
  RETURN jsonb_build_object('success', true, 'siswa_id', v_siswa.id, 'nama', v_siswa.nama, 'kelas_id', v_siswa.kelas_id, 'nama_kelas', v_siswa.nama_kelas, 'auth_user_id', v_siswa.auth_user_id);
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.siswa_login_rpc(TEXT, UUID, TEXT) TO anon, authenticated;

-- Admin Oversight & Security RPCs
CREATE OR REPLACE FUNCTION public.admin_toggle_kelas_pendaftaran(p_kelas_id UUID, p_dibuka BOOLEAN, p_alasan TEXT DEFAULT NULL)
RETURNS BOOLEAN AS $$
DECLARE v_nama_kelas TEXT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak.'; END IF;
  SELECT nama INTO v_nama_kelas FROM public.kelas WHERE id = p_kelas_id;
  IF v_nama_kelas IS NULL THEN RAISE EXCEPTION 'Kelas tidak ditemukan.'; END IF;
  UPDATE public.kelas SET pendaftaran_dibuka = p_dibuka WHERE id = p_kelas_id;
  INSERT INTO public.log_aktivitas (aktor_id, peran, kelas_id, aksi, target_id, keterangan, metadata)
  VALUES (auth.uid(), 'admin', p_kelas_id, CASE WHEN p_dibuka THEN 'BUKA_PENDAFTARAN_KELAS' ELSE 'TUTUP_PENDAFTARAN_KELAS' END, p_kelas_id::text, 'Admin mengubah pendaftaran kelas ' || v_nama_kelas, jsonb_build_object('dibuka', p_dibuka, 'alasan', coalesce(p_alasan, '')));
  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.admin_toggle_kelas_pendaftaran(UUID, BOOLEAN, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_buat_ulang_kode_kelas(p_kelas_id UUID, p_alasan TEXT DEFAULT NULL)
RETURNS TEXT AS $$
DECLARE v_new_code TEXT; v_nama_kelas TEXT;
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak.'; END IF;
  SELECT nama INTO v_nama_kelas FROM public.kelas WHERE id = p_kelas_id;
  IF v_nama_kelas IS NULL THEN RAISE EXCEPTION 'Kelas tidak ditemukan.'; END IF;
  v_new_code := public.generate_kode_kelas();
  UPDATE public.kelas SET kode_kelas = v_new_code WHERE id = p_kelas_id;
  INSERT INTO public.log_aktivitas (aktor_id, peran, kelas_id, aksi, target_id, keterangan, metadata)
  VALUES (auth.uid(), 'admin', p_kelas_id, 'REGENERATE_KODE_KELAS', p_kelas_id::text, 'Admin membuat ulang kode kelas ' || v_nama_kelas, jsonb_build_object('alasan', coalesce(p_alasan, '')));
  RETURN v_new_code;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.admin_buat_ulang_kode_kelas(UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_peristiwa(p_id UUID, p_status TEXT, p_catatan TEXT DEFAULT NULL)
RETURNS BOOLEAN AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak.'; END IF;
  UPDATE public.peristiwa_keamanan SET status = p_status, catatan_admin = coalesce(nullif(trim(p_catatan), ''), catatan_admin), ditinjau_oleh = auth.uid(), ditinjau_at = now() WHERE id = p_id;
  INSERT INTO public.log_aktivitas (aktor_id, peran, aksi, target_id, keterangan, metadata)
  VALUES (auth.uid(), 'admin', 'TINJAU_PERISTIWA_KEAMANAN', p_id::text, 'Admin menandai peristiwa sebagai ' || p_status, jsonb_build_object('status', p_status, 'catatan', coalesce(p_catatan, '')));
  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.admin_update_peristiwa(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_aturan_deteksi(p_id TEXT, p_aktif BOOLEAN, p_ambang_nilai INTEGER, p_jendela_menit INTEGER)
RETURNS BOOLEAN AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak.'; END IF;
  UPDATE public.aturan_deteksi SET aktif = p_aktif, ambang_nilai = greatest(1, p_ambang_nilai), jendela_menit = greatest(1, p_jendela_menit), updated_at = now() WHERE id = p_id;
  INSERT INTO public.log_aktivitas (aktor_id, peran, aksi, target_id, keterangan) VALUES (auth.uid(), 'admin', 'UBAH_ATURAN_DETEKSI', p_id, 'Admin memperbarui aturan deteksi: ' || p_id);
  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.admin_update_aturan_deteksi(TEXT, BOOLEAN, INTEGER, INTEGER) TO authenticated;

-- Deteksi Keamanan Otomatis
CREATE OR REPLACE FUNCTION public.jalankan_deteksi_keamanan()
RETURNS INTEGER AS $$
DECLARE v_rule RECORD; v_cnt INTEGER := 0; v_rec RECORD;
BEGIN
  SELECT * INTO v_rule FROM public.aturan_deteksi WHERE id = 'login_gagal_berulang' AND aktif = true;
  IF FOUND THEN
    FOR v_rec IN SELECT kunci, jumlah FROM public.percobaan_login WHERE jumlah >= v_rule.ambang_nilai LOOP
      IF NOT EXISTS (SELECT 1 FROM public.peristiwa_keamanan WHERE jenis = 'login_gagal_berulang' AND detail->>'kunci' = v_rec.kunci AND waktu > now() - (v_rule.jendela_menit || ' minutes')::interval) THEN
        INSERT INTO public.peristiwa_keamanan (keparahan, jenis, ringkasan, detail)
        VALUES (v_rule.keparahan, 'login_gagal_berulang', 'Terdeteksi ' || v_rec.jumlah || ' percobaan login gagal berulang (' || v_rec.kunci || ')', jsonb_build_object('kunci', v_rec.kunci, 'jumlah', v_rec.jumlah));
        v_cnt := v_cnt + 1;
      END IF;
    END LOOP;
  END IF;

  SELECT * INTO v_rule FROM public.aturan_deteksi WHERE id = 'banyak_ip' AND aktif = true;
  IF FOUND THEN
    FOR v_rec IN
      SELECT aktor_id, max(aktor_nama) AS nama, count(DISTINCT ip_address) AS jml_ip, array_agg(DISTINCT ip_address) AS ips
      FROM public.log_aktivitas WHERE aksi IN ('LOGIN', 'LOGIN_SUCCESS') AND ip_address IS NOT NULL AND waktu > now() - (v_rule.jendela_menit || ' minutes')::interval
      GROUP BY aktor_id HAVING count(DISTINCT ip_address) >= v_rule.ambang_nilai
    LOOP
      IF NOT EXISTS (SELECT 1 FROM public.peristiwa_keamanan WHERE jenis = 'banyak_ip' AND pengguna_id = v_rec.aktor_id AND waktu > now() - (v_rule.jendela_menit || ' minutes')::interval) THEN
        INSERT INTO public.peristiwa_keamanan (keparahan, jenis, pengguna_id, pengguna_nama, ringkasan, detail)
        VALUES (v_rule.keparahan, 'banyak_ip', v_rec.aktor_id, v_rec.nama, 'Akun ' || coalesce(v_rec.nama, 'Pengguna') || ' masuk dari ' || v_rec.jml_ip || ' IP berbeda', jsonb_build_object('ips', v_rec.ips, 'jumlah_ip', v_rec.jml_ip));
        v_cnt := v_cnt + 1;
      END IF;
    END LOOP;
  END IF;

  SELECT * INTO v_rule FROM public.aturan_deteksi WHERE id = 'lonjakan_pendaftar' AND aktif = true;
  IF FOUND THEN
    SELECT count(*) AS jml INTO v_rec FROM public.profiles WHERE role = 'guru' AND status = 'menunggu' AND created_at > now() - (v_rule.jendela_menit || ' minutes')::interval;
    IF v_rec.jml >= v_rule.ambang_nilai AND NOT EXISTS (SELECT 1 FROM public.peristiwa_keamanan WHERE jenis = 'lonjakan_pendaftar' AND waktu > now() - (v_rule.jendela_menit || ' minutes')::interval) THEN
      INSERT INTO public.peristiwa_keamanan (keparahan, jenis, ringkasan, detail)
      VALUES (v_rule.keparahan, 'lonjakan_pendaftar', 'Lonjakan ' || v_rec.jml || ' pendaftar guru baru', jsonb_build_object('jumlah_pendaftar', v_rec.jml));
      v_cnt := v_cnt + 1;
    END IF;
  END IF;
  RETURN v_cnt;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.trg_cek_pengerjaan_mencurigakan()
RETURNS TRIGGER AS $$
DECLARE
  v_rule RECORD; v_durasi_ujian INTEGER; v_waktu_detik NUMERIC;
  v_nama_siswa TEXT; v_profil_id UUID; v_min_detik NUMERIC; v_dup_count INTEGER;
BEGIN
  IF NEW.penerbitan_id IS NOT NULL AND NEW.status = 'dikirim' AND (OLD.status IS DISTINCT FROM 'dikirim') THEN
    SELECT s.nama, s.auth_user_id INTO v_nama_siswa, v_profil_id FROM public.siswa s WHERE s.id = NEW.siswa_id;
    SELECT durasi_menit INTO v_durasi_ujian FROM public.penerbitan WHERE id = NEW.penerbitan_id;
    v_waktu_detik := extract(epoch FROM (coalesce(NEW.kirim_at, now()) - NEW.mulai_at));

    SELECT * INTO v_rule FROM public.aturan_deteksi WHERE id = 'ujian_terlalu_cepat' AND aktif = true;
    IF FOUND AND coalesce(v_durasi_ujian, 60) > 0 THEN
      v_min_detik := (v_durasi_ujian * 60.0) * (v_rule.ambang_nilai / 100.0);
      IF v_waktu_detik < v_min_detik AND v_waktu_detik >= 0 THEN
        INSERT INTO public.peristiwa_keamanan (keparahan, jenis, pengguna_id, pengguna_nama, ringkasan, detail)
        VALUES (v_rule.keparahan, 'ujian_terlalu_cepat', v_profil_id, v_nama_siswa, 'Siswa ' || coalesce(v_nama_siswa, 'Siswa') || ' mengirim ujian dalam ' || round(v_waktu_detik) || ' detik', jsonb_build_object('penerbitan_id', NEW.penerbitan_id, 'durasi_detik', round(v_waktu_detik)));
      END IF;
    END IF;

    SELECT * INTO v_rule FROM public.aturan_deteksi WHERE id = 'jawaban_identik' AND aktif = true;
    IF FOUND AND jsonb_array_length(NEW.jawaban) > 0 THEN
      SELECT count(*) INTO v_dup_count FROM public.pengerjaan p
      WHERE p.penerbitan_id = NEW.penerbitan_id AND p.id <> NEW.id AND p.status IN ('dikirim', 'dinilai')
        AND p.jawaban = NEW.jawaban AND coalesce(p.kirim_at, now()) > now() - (v_rule.jendela_menit || ' minutes')::interval;
      IF v_dup_count >= v_rule.ambang_nilai - 1 THEN
        INSERT INTO public.peristiwa_keamanan (keparahan, jenis, pengguna_id, pengguna_nama, ringkasan, detail)
        VALUES (v_rule.keparahan, 'jawaban_identik', v_profil_id, v_nama_siswa, 'Pola jawaban siswa ' || coalesce(v_nama_siswa, 'Siswa') || ' identik dengan ' || v_dup_count || ' siswa lain', jsonb_build_object('penerbitan_id', NEW.penerbitan_id, 'jumlah_identik', v_dup_count + 1));
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_pengerjaan_keamanan ON public.pengerjaan;
CREATE TRIGGER trg_pengerjaan_keamanan AFTER UPDATE ON public.pengerjaan
FOR EACH ROW EXECUTE FUNCTION public.trg_cek_pengerjaan_mencurigakan();

-- RPC Manajemen Akun Siswa & Portal Siswa Realtime
CREATE OR REPLACE FUNCTION public.guru_create_siswa_akun(p_nama TEXT, p_username TEXT, p_password TEXT, p_kelas_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_guru_id UUID;
  v_kelas_nama TEXT;
  v_kode_kelas TEXT;
  v_clean_username TEXT;
  v_auth_user_id UUID := gen_random_uuid();
  v_email TEXT;
  v_encrypted_pw TEXT;
  v_new_id UUID;
  v_created_at TIMESTAMPTZ;
  v_aktor_nama TEXT;
BEGIN
  SELECT guru_id, nama, kode_kelas INTO v_guru_id, v_kelas_nama, v_kode_kelas FROM public.kelas WHERE id = p_kelas_id;
  IF v_guru_id IS NULL THEN RETURN jsonb_build_object('success', false, 'message', 'Kelas tujuan tidak ditemukan.'); END IF;
  IF v_guru_id <> auth.uid() AND NOT public.is_admin() THEN RETURN jsonb_build_object('success', false, 'message', 'Akses ditolak.'); END IF;
  v_clean_username := lower(trim(p_username));
  IF v_clean_username = '' OR trim(p_nama) = '' OR coalesce(p_password, '') = '' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Nama, username, dan password siswa wajib diisi.');
  END IF;
  IF EXISTS (SELECT 1 FROM public.siswa WHERE lower(trim(username)) = v_clean_username) OR EXISTS (SELECT 1 FROM public.profiles WHERE lower(trim(username)) = v_clean_username) THEN
    RETURN jsonb_build_object('success', false, 'message', 'Username tersebut sudah digunakan.');
  END IF;

  v_email := v_clean_username || '@mathtrace.internal';
  v_encrypted_pw := crypt(p_password, gen_salt('bf', 8));

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  VALUES (
    v_auth_user_id,
    '00000000-0000-0000-0000-000000000000'::uuid,
    'authenticated',
    'authenticated',
    v_email,
    v_encrypted_pw,
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('nama', trim(p_nama), 'username', trim(p_username), 'role', 'siswa'),
    now(),
    now()
  );

  INSERT INTO public.profiles (id, role, nama, email, username, status)
  VALUES (v_auth_user_id, 'siswa', trim(p_nama), v_email, trim(p_username), 'aktif');

  INSERT INTO public.siswa (nama, username, password_hash, auth_user_id, kelas_id, status)
  VALUES (trim(p_nama), trim(p_username), v_encrypted_pw, v_auth_user_id, p_kelas_id, 'aktif')
  RETURNING id, created_at INTO v_new_id, v_created_at;

  SELECT nama INTO v_aktor_nama FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.log_aktivitas (aktor_id, aktor_nama, peran, kelas_id, aksi, target_id, keterangan)
  VALUES (auth.uid(), coalesce(v_aktor_nama, 'Guru/Admin'), public.auth_role(), p_kelas_id, 'STUDENT_CREATED', v_new_id::text, 'Menambahkan akun siswa & auth user: ' || trim(p_nama) || ' (@' || trim(p_username) || ')');

  RETURN jsonb_build_object(
    'success', true,
    'student', jsonb_build_object(
      'id', v_new_id,
      'auth_user_id', v_auth_user_id,
      'username', trim(p_username),
      'name', trim(p_nama),
      'role', 'siswa',
      'classCode', v_kode_kelas,
      'className', v_kelas_nama,
      'status', 'active',
      'createdAt', v_created_at
    )
  );
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions;
GRANT EXECUTE ON FUNCTION public.guru_create_siswa_akun(TEXT, TEXT, TEXT, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.guru_update_siswa_akun(p_siswa_id UUID, p_nama TEXT, p_username TEXT, p_kelas_id UUID, p_status TEXT, p_new_password TEXT DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE v_owner_guru UUID; v_target_guru UUID; v_kelas_nama TEXT; v_kode_kelas TEXT; v_clean_username TEXT; v_mapped_status status_akun; v_created_at TIMESTAMPTZ; v_aktor_nama TEXT;
BEGIN
  SELECT k.guru_id INTO v_owner_guru FROM public.siswa s JOIN public.kelas k ON k.id = s.kelas_id WHERE s.id = p_siswa_id;
  IF v_owner_guru IS NULL THEN RETURN jsonb_build_object('success', false, 'message', 'Akun siswa tidak ditemukan.'); END IF;
  SELECT guru_id, nama, kode_kelas INTO v_target_guru, v_kelas_nama, v_kode_kelas FROM public.kelas WHERE id = p_kelas_id;
  IF v_target_guru IS NULL THEN RETURN jsonb_build_object('success', false, 'message', 'Kelas tujuan tidak ditemukan.'); END IF;
  IF (v_owner_guru <> auth.uid() OR v_target_guru <> auth.uid()) AND NOT public.is_admin() THEN RETURN jsonb_build_object('success', false, 'message', 'Akses ditolak.'); END IF;
  v_clean_username := lower(trim(p_username));
  IF EXISTS (SELECT 1 FROM public.siswa WHERE id <> p_siswa_id AND lower(trim(username)) = v_clean_username) OR EXISTS (SELECT 1 FROM public.profiles WHERE lower(trim(username)) = v_clean_username) THEN
    RETURN jsonb_build_object('success', false, 'message', 'Username sudah digunakan akun lain.');
  END IF;
  v_mapped_status := CASE WHEN p_status IN ('inactive', 'nonaktif') THEN 'nonaktif'::status_akun ELSE 'aktif'::status_akun END;
  UPDATE public.siswa SET
    nama = trim(p_nama), username = trim(p_username), kelas_id = p_kelas_id, status = v_mapped_status,
    password_hash = CASE WHEN p_new_password IS NOT NULL AND trim(p_new_password) <> '' THEN crypt(p_new_password, gen_salt('bf', 8)) ELSE password_hash END
  WHERE id = p_siswa_id RETURNING created_at INTO v_created_at;
  SELECT nama INTO v_aktor_nama FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.log_aktivitas (aktor_id, aktor_nama, peran, kelas_id, aksi, target_id, keterangan)
  VALUES (auth.uid(), coalesce(v_aktor_nama, 'Guru/Admin'), public.auth_role(), p_kelas_id, 'STUDENT_UPDATED', p_siswa_id::text, 'Memperbarui akun siswa: ' || trim(p_nama));
  RETURN jsonb_build_object('success', true, 'student', jsonb_build_object('id', p_siswa_id, 'username', trim(p_username), 'name', trim(p_nama), 'role', 'siswa', 'classCode', v_kode_kelas, 'className', v_kelas_nama, 'status', CASE WHEN v_mapped_status = 'aktif' THEN 'active' ELSE 'inactive' END, 'createdAt', v_created_at));
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions;
GRANT EXECUTE ON FUNCTION public.guru_update_siswa_akun(UUID, TEXT, TEXT, UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.guru_delete_siswa_akun(p_siswa_id UUID)
RETURNS BOOLEAN AS $$
DECLARE v_owner_guru UUID; v_nama TEXT;
BEGIN
  SELECT k.guru_id, s.nama INTO v_owner_guru, v_nama FROM public.siswa s JOIN public.kelas k ON k.id = s.kelas_id WHERE s.id = p_siswa_id;
  IF v_owner_guru IS NULL THEN RETURN false; END IF;
  IF v_owner_guru <> auth.uid() AND NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak.'; END IF;
  DELETE FROM public.siswa WHERE id = p_siswa_id;
  INSERT INTO public.log_aktivitas (aktor_id, peran, aksi, target_id, keterangan) VALUES (auth.uid(), public.auth_role(), 'STUDENT_DELETED', p_siswa_id::text, 'Menghapus akun siswa: ' || coalesce(v_nama, ''));
  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions;
GRANT EXECUTE ON FUNCTION public.guru_delete_siswa_akun(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.login_siswa_username(p_username TEXT, p_password TEXT)
RETURNS JSONB AS $$
DECLARE v_rec RECORD;
BEGIN
  SELECT s.id, s.nama, s.username, s.password_hash, s.pin_hash, s.status, s.kelas_id, k.nama AS kelas_nama, k.kode_kelas, k.pendaftaran_dibuka, p.status AS guru_status
  INTO v_rec FROM public.siswa s JOIN public.kelas k ON k.id = s.kelas_id LEFT JOIN public.profiles p ON p.id = k.guru_id
  WHERE lower(trim(s.username)) = lower(trim(p_username)) LIMIT 1;

  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'message', 'Nama pengguna siswa tidak ditemukan.'); END IF;
  IF v_rec.status <> 'aktif' THEN RETURN jsonb_build_object('success', false, 'message', 'Akun siswa Anda sedang dinonaktifkan.'); END IF;
  IF v_rec.guru_status IS NOT NULL AND v_rec.guru_status <> 'aktif' THEN RETURN jsonb_build_object('success', false, 'message', 'Akun guru pengampu kelas belum aktif.'); END IF;

  IF v_rec.password_hash IS NOT NULL AND v_rec.password_hash <> '' THEN
    IF v_rec.password_hash <> crypt(p_password, v_rec.password_hash) THEN RETURN jsonb_build_object('success', false, 'message', 'Kata sandi salah.'); END IF;
  ELSIF v_rec.pin_hash IS NOT NULL AND v_rec.pin_hash <> '' THEN
    IF v_rec.pin_hash <> crypt(p_password, v_rec.pin_hash) THEN RETURN jsonb_build_object('success', false, 'message', 'Kata sandi salah.'); END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'message', 'Kata sandi belum diatur untuk akun ini.');
  END IF;

  INSERT INTO public.log_aktivitas (aktor_nama, peran, kelas_id, aksi, target_id, keterangan)
  VALUES (v_rec.nama, 'siswa', v_rec.kelas_id, 'LOGIN_SUCCESS', v_rec.id::text, 'Siswa masuk menggunakan akun @' || v_rec.username);

  RETURN jsonb_build_object('success', true, 'student', jsonb_build_object('id', v_rec.id, 'username', v_rec.username, 'name', v_rec.nama, 'role', 'siswa', 'classCode', v_rec.kode_kelas, 'className', v_rec.kelas_nama));
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions;
GRANT EXECUTE ON FUNCTION public.login_siswa_username(TEXT, TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.siswa_fetch_portal_data(p_siswa_id UUID)
RETURNS JSONB AS $$
DECLARE v_siswa RECORD; v_kelas JSONB; v_moduls JSONB; v_penerbitan JSONB; v_latihan JSONB; v_submissions JSONB;
BEGIN
  SELECT s.*, k.kode_kelas, k.nama AS kelas_nama, k.guru_id INTO v_siswa
  FROM public.siswa s JOIN public.kelas k ON k.id = s.kelas_id WHERE s.id = p_siswa_id AND s.status = 'aktif';
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false); END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'code', k.kode_kelas, 'name', k.nama, 'grade', k.tingkat, 'isActive', k.pendaftaran_dibuka, 'teacherId', k.guru_id)), '[]'::jsonb)
  INTO v_kelas FROM public.kelas k WHERE k.id = v_siswa.kelas_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'title', m.judul, 'topic', coalesce(m.topik, m.judul), 'grade', coalesce(m.kelas, 'Fase E / Kelas X'),
    'desc', coalesce(m.deskripsi, ''), 'classCode', m.class_code,
    'questions', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', so.id, 'caseId', m.id, 'q', so.pertanyaan, 'opts', so.opsi,
        'correct', CASE WHEN jsonb_typeof(so.jawaban_benar) = 'number' THEN (so.jawaban_benar)::text::int ELSE 0 END,
        'explain', coalesce(so.rubrik, ''), 'difficulty', so.kesulitan, 'materi', m.judul, 'submateri', so.topik,
        'score', so.poin, 'questionType', so.tipe, 'acceptedAnswers', so.accepted_answers,
        'attachmentName', so.attachment_name, 'attachmentType', so.attachment_type, 'attachmentUrl', so.attachment_url,
        'isPublished', so.is_published, 'gambar_paths', so.gambar_paths
      ) ORDER BY so.urutan ASC, so.created_at ASC), '[]'::jsonb)
      FROM public.soal so WHERE so.modul_id = m.id AND so.is_published = true
    )
  ) ORDER BY m.created_at DESC), '[]'::jsonb)
  INTO v_moduls FROM public.modul m WHERE m.guru_id = v_siswa.guru_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', pen.id, 'title', coalesce(pen.judul, pk.judul, 'Ujian Terjadwal'),
    'caseId', coalesce(pk.modul_id::text, pk.id::text), 'targetClassCodes', jsonb_build_array(v_siswa.kode_kelas),
    'durationMinutes', pen.durasi_menit, 'passingScore', coalesce(pk.nilai_kkm, 75),
    'feedbackDisclosure', CASE WHEN pen.tampilkan_pembahasan THEN 'immediate' ELSE 'after_deadline' END,
    'isActive', pen.status = 'terbit', 'createdAt', pen.created_at, 'startAt', pen.mulai, 'deadlineAt', pen.selesai,
    'shuffleQuestions', coalesce(pk.acak_soal, false),
    'questionIds', (SELECT coalesce(jsonb_agg(ps.soal_id::text ORDER BY ps.urutan ASC), '[]'::jsonb) FROM public.paket_soal ps WHERE ps.paket_id = pk.id)
  ) ORDER BY pen.created_at DESC), '[]'::jsonb)
  INTO v_penerbitan FROM public.penerbitan pen JOIN public.paket_asesmen pk ON pk.id = pen.paket_id WHERE pen.kelas_id = v_siswa.kelas_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id, 'title', l.judul, 'description', l.deskripsi, 'caseId', coalesce(l.modul_id::text, ''),
    'targetClassCodes', to_jsonb(l.target_class_codes), 'status', l.status, 'fileName', l.file_name, 'fileType', l.file_type,
    'fileSize', l.file_size, 'fileDataUrl', l.file_data_url, 'questionIds', to_jsonb(l.question_ids),
    'shuffleQuestions', l.shuffle_questions, 'durationMinutes', l.duration_minutes, 'startAt', l.start_at,
    'deadlineAt', l.deadline_at, 'allowLate', l.allow_late, 'createdAt', l.created_at, 'updatedAt', l.updated_at
  ) ORDER BY l.created_at DESC), '[]'::jsonb)
  INTO v_latihan FROM public.latihan l WHERE v_siswa.kode_kelas = ANY(l.target_class_codes) AND l.status IN ('active', 'locked', 'completed');

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', pg.id, 'caseId', coalesce(pg.modul_id::text, pg.penerbitan_id::text, ''),
    'caseTitle', coalesce(pg.judul_tugas, 'Asesmen Matematika'), 'caseTopic', coalesce(pg.topik_tugas, 'Asesmen'),
    'exerciseId', pg.latihan_id, 'submissionType', coalesce(pg.tipe_submisi, 'case'),
    'studentName', v_siswa.nama, 'studentClass', coalesce(pg.kelas_nama, v_siswa.kelas_nama),
    'absentNumber', '01', 'classCode', coalesce(pg.kelas_kode, v_siswa.kode_kelas),
    'score', coalesce(pnl.total, 0), 'manualScore', pnl.skor_manual,
    'totalQuestions', pg.total_soal, 'correctCount', pg.jumlah_benar, 'incorrectCount', pg.jumlah_salah,
    'responses', pg.jawaban, 'attachmentName', pg.attachment_name, 'attachmentType', pg.attachment_type,
    'attachmentUrl', pg.attachment_url, 'studentNote', pg.catatan_siswa,
    'gradingStatus', CASE WHEN pg.status = 'dinilai' OR pg.status_nilai = 'graded' THEN 'graded' ELSE 'pending_manual' END,
    'submittedAt', coalesce(pg.kirim_at, pg.created_at), 'teacherVerified', coalesce(pnl.terverifikasi_guru, false),
    'teacherFeedback', pnl.umpan_balik, 'remedialRecommended', coalesce(pnl.rekomendasi_remedial, false)
  ) ORDER BY coalesce(pg.kirim_at, pg.created_at) DESC), '[]'::jsonb)
  INTO v_submissions FROM public.pengerjaan pg LEFT JOIN public.penilaian pnl ON pnl.pengerjaan_id = pg.id WHERE pg.siswa_id = v_siswa.id;

  RETURN jsonb_build_object('success', true, 'classes', v_kelas, 'modules', v_moduls, 'assessments', v_penerbitan, 'exercises', v_latihan, 'submissions', v_submissions);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.siswa_fetch_portal_data(UUID) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.siswa_submit_hasil(
  p_id UUID, p_siswa_id UUID, p_penerbitan_id UUID DEFAULT NULL, p_latihan_id UUID DEFAULT NULL,
  p_modul_id UUID DEFAULT NULL, p_tipe_submisi TEXT DEFAULT 'case', p_judul_tugas TEXT DEFAULT NULL,
  p_topik_tugas TEXT DEFAULT NULL, p_kelas_kode TEXT DEFAULT NULL, p_kelas_nama TEXT DEFAULT NULL,
  p_jawaban JSONB DEFAULT '[]'::jsonb, p_skor NUMERIC DEFAULT 0, p_total_soal INTEGER DEFAULT 0,
  p_jumlah_benar INTEGER DEFAULT 0, p_jumlah_salah INTEGER DEFAULT 0, p_status_nilai TEXT DEFAULT 'graded',
  p_attachment_name TEXT DEFAULT NULL, p_attachment_type TEXT DEFAULT NULL, p_attachment_url TEXT DEFAULT NULL,
  p_catatan_siswa TEXT DEFAULT NULL, p_rekomendasi_remedial BOOLEAN DEFAULT false
)
RETURNS JSONB AS $$
DECLARE v_siswa RECORD; v_now TIMESTAMPTZ := now();
BEGIN
  SELECT s.id, s.nama, s.kelas_id, k.kode_kelas, k.nama AS kelas_nama INTO v_siswa
  FROM public.siswa s JOIN public.kelas k ON k.id = s.kelas_id WHERE s.id = p_siswa_id AND s.status = 'aktif';
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'message', 'Data siswa aktif tidak ditemukan.'); END IF;

  IF p_latihan_id IS NOT NULL THEN
    DELETE FROM public.pengerjaan WHERE siswa_id = p_siswa_id AND latihan_id = p_latihan_id;
  ELSIF p_modul_id IS NOT NULL THEN
    DELETE FROM public.pengerjaan WHERE siswa_id = p_siswa_id AND modul_id = p_modul_id AND latihan_id IS NULL;
  END IF;

  INSERT INTO public.pengerjaan (
    id, penerbitan_id, latihan_id, modul_id, siswa_id, tipe_submisi, judul_tugas, topik_tugas, kelas_kode, kelas_nama,
    jawaban, status, mulai_at, kirim_at, attachment_name, attachment_type, attachment_url, catatan_siswa,
    total_soal, jumlah_benar, jumlah_salah, status_nilai
  ) VALUES (
    p_id, p_penerbitan_id, p_latihan_id, p_modul_id, p_siswa_id, coalesce(p_tipe_submisi, 'case'),
    p_judul_tugas, p_topik_tugas, coalesce(p_kelas_kode, v_siswa.kode_kelas), coalesce(p_kelas_nama, v_siswa.kelas_nama),
    coalesce(p_jawaban, '[]'::jsonb), 'dikirim', v_now, v_now, p_attachment_name, p_attachment_type, p_attachment_url, p_catatan_siswa,
    coalesce(p_total_soal, 0), coalesce(p_jumlah_benar, 0), coalesce(p_jumlah_salah, 0), coalesce(p_status_nilai, 'graded')
  )
  ON CONFLICT (id) DO UPDATE SET
    jawaban = EXCLUDED.jawaban, status = 'dikirim', kirim_at = v_now,
    total_soal = EXCLUDED.total_soal, jumlah_benar = EXCLUDED.jumlah_benar, jumlah_salah = EXCLUDED.jumlah_salah, status_nilai = EXCLUDED.status_nilai;

  INSERT INTO public.penilaian (pengerjaan_id, total, dinilai_oleh, dinilai_at, terverifikasi_guru, rekomendasi_remedial)
  VALUES (p_id, coalesce(p_skor, 0), 'sistem_auto', v_now, false, coalesce(p_rekomendasi_remedial, false))
  ON CONFLICT (pengerjaan_id) DO UPDATE SET total = EXCLUDED.total, dinilai_at = v_now, rekomendasi_remedial = EXCLUDED.rekomendasi_remedial;

  INSERT INTO public.log_aktivitas (aktor_nama, peran, kelas_id, aksi, target_id, keterangan)
  VALUES (v_siswa.nama, 'siswa', v_siswa.kelas_id, 'ASSESSMENT_SUBMITTED', p_id::text, 'Menyelesaikan ' || coalesce(p_judul_tugas, 'asesmen') || ' dengan skor ' || round(coalesce(p_skor, 0)) || '%');

  RETURN jsonb_build_object('success', true, 'id', p_id, 'submittedAt', v_now);
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.siswa_submit_hasil(UUID, UUID, UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, NUMERIC, INTEGER, INTEGER, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.catat_log_aktivitas(
  p_aktor_nama TEXT, p_peran TEXT, p_aksi TEXT, p_target_id TEXT DEFAULT NULL,
  p_keterangan TEXT DEFAULT NULL, p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID AS $$
BEGIN
  INSERT INTO public.log_aktivitas (aktor_id, aktor_nama, peran, aksi, target_id, keterangan, metadata)
  VALUES (auth.uid(), p_aktor_nama, p_peran, p_aksi, p_target_id, p_keterangan, coalesce(p_metadata, '{}'::jsonb));
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;
GRANT EXECUTE ON FUNCTION public.catat_log_aktivitas(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;

-- 8. Storage Buckets, pg_cron & Supabase Realtime
DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public) VALUES ('soal-gambar', 'soal-gambar', true) ON CONFLICT (id) DO NOTHING;
  INSERT INTO storage.buckets (id, name, public) VALUES ('bukti-guru', 'bukti-guru', false) ON CONFLICT (id) DO NOTHING;
  INSERT INTO storage.buckets (id, name, public) VALUES ('langkah-siswa', 'langkah-siswa', false) ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('mathtrace_deteksi_keamanan_5m', '*/5 * * * *', 'SELECT public.jalankan_deteksi_keamanan();');
  END IF;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
DECLARE
  tbl TEXT;
  tables TEXT[] := ARRAY[
    'profiles', 'kelas', 'siswa', 'modul', 'soal',
    'paket_asesmen', 'paket_soal', 'penerbitan', 'latihan',
    'pengerjaan', 'penilaian', 'log_aktivitas',
    'peristiwa_keamanan', 'aturan_deteksi'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    BEGIN
      EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', tbl);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    EXCEPTION WHEN duplicate_object THEN NULL; WHEN OTHERS THEN NULL;
    END;
  END LOOP;
END $$;
