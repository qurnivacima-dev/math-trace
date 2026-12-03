-- =============================================================================
-- MIGRATION 1: SKEMA DATABASE UTAMA MATH:TRACE
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Tipe Data Enum
DO $$ BEGIN
  CREATE TYPE role_type AS ENUM ('siswa', 'guru', 'admin');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE status_akun AS ENUM ('menunggu', 'aktif', 'ditolak', 'nonaktif');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE status_penerbitan AS ENUM ('draf', 'terbit', 'selesai', 'dikunci');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE status_pengerjaan AS ENUM ('draf', 'dikirim', 'dinilai');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 2. Fungsi Helper Generate Kode Kelas MT-XXXX (Tanpa 0, O, 1, I)
CREATE OR REPLACE FUNCTION generate_kode_kelas()
RETURNS TEXT AS $$
DECLARE
  chars TEXT := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  res TEXT := 'MT-';
  i INTEGER;
  candidate TEXT;
  exists_flag BOOLEAN;
BEGIN
  LOOP
    candidate := 'MT-';
    FOR i IN 1..4 LOOP
      candidate := candidate || substr(chars, floor(random() * length(chars) + 1)::integer, 1);
    END LOOP;
    
    SELECT EXISTS (SELECT 1 FROM kelas WHERE kode_kelas = candidate) INTO exists_flag;
    IF NOT exists_flag THEN
      RETURN candidate;
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql VOLATILE;

-- 3. Tabel Profiles (FK ke auth.users)
CREATE TABLE IF NOT EXISTS profiles (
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
  diverifikasi_oleh UUID REFERENCES profiles(id) ON DELETE SET NULL,
  diverifikasi_at TIMESTAMPTZ,
  terakhir_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Tabel Kelas
CREATE TABLE IF NOT EXISTS kelas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama TEXT NOT NULL,
  tingkat TEXT NOT NULL DEFAULT 'Fase E / Kelas X',
  guru_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kode_kelas VARCHAR(10) UNIQUE NOT NULL DEFAULT generate_kode_kelas(),
  pendaftaran_dibuka BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Tabel Siswa
CREATE TABLE IF NOT EXISTS siswa (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama TEXT NOT NULL,
  kelas_id UUID NOT NULL REFERENCES kelas(id) ON DELETE CASCADE,
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  pin_hash TEXT,
  status status_akun NOT NULL DEFAULT 'aktif',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Tabel Modul (Bank Modul Pendidik)
CREATE TABLE IF NOT EXISTS modul (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guru_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  judul TEXT NOT NULL,
  kelas TEXT,
  topik TEXT,
  deskripsi TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Tabel Soal
CREATE TABLE IF NOT EXISTS soal (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  modul_id UUID NOT NULL REFERENCES modul(id) ON DELETE CASCADE,
  tipe TEXT NOT NULL DEFAULT 'essay', -- essay, mc, true_false, short_answer, file_upload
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Tabel Paket Asesmen & Relasi Paket Soal
CREATE TABLE IF NOT EXISTS paket_asesmen (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guru_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  judul TEXT NOT NULL,
  topik TEXT,
  deskripsi TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS paket_soal (
  paket_id UUID NOT NULL REFERENCES paket_asesmen(id) ON DELETE CASCADE,
  soal_id UUID NOT NULL REFERENCES soal(id) ON DELETE CASCADE,
  urutan INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (paket_id, soal_id)
);

-- 9. Tabel Penerbitan Asesmen / Latihan
CREATE TABLE IF NOT EXISTS penerbitan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paket_id UUID NOT NULL REFERENCES paket_asesmen(id) ON DELETE CASCADE,
  kelas_id UUID NOT NULL REFERENCES kelas(id) ON DELETE CASCADE,
  mulai TIMESTAMPTZ NOT NULL DEFAULT now(),
  selesai TIMESTAMPTZ,
  durasi_menit INTEGER NOT NULL DEFAULT 60,
  tampilkan_pembahasan BOOLEAN NOT NULL DEFAULT false,
  status status_penerbitan NOT NULL DEFAULT 'draf',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Tabel Pengerjaan Asesmen
CREATE TABLE IF NOT EXISTS pengerjaan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  penerbitan_id UUID NOT NULL REFERENCES penerbitan(id) ON DELETE CASCADE,
  siswa_id UUID NOT NULL REFERENCES siswa(id) ON DELETE CASCADE,
  snapshot_soal JSONB NOT NULL DEFAULT '[]'::jsonb,
  jawaban JSONB NOT NULL DEFAULT '[]'::jsonb,
  status status_pengerjaan NOT NULL DEFAULT 'draf',
  mulai_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  kirim_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (penerbitan_id, siswa_id)
);

-- 11. Tabel Penilaian & Umpan Balik
CREATE TABLE IF NOT EXISTS penilaian (
  pengerjaan_id UUID PRIMARY KEY REFERENCES pengerjaan(id) ON DELETE CASCADE,
  skor_per_soal JSONB NOT NULL DEFAULT '{}'::jsonb,
  total NUMERIC NOT NULL DEFAULT 0,
  umpan_balik TEXT,
  level_pk INTEGER NOT NULL DEFAULT 1 CHECK (level_pk BETWEEN 1 AND 8),
  dinilai_oleh TEXT NOT NULL DEFAULT 'guru', -- 'guru' atau 'AI'
  dinilai_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. Tabel Log Aktivitas Keamanan / Audit
CREATE TABLE IF NOT EXISTS log_aktivitas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  aktor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  aksi TEXT NOT NULL,
  target_id TEXT,
  keterangan TEXT,
  waktu TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. Tabel Percobaan Login (Rate Limiting Keamanan)
CREATE TABLE IF NOT EXISTS percobaan_login (
  kunci TEXT PRIMARY KEY,
  jumlah INTEGER NOT NULL DEFAULT 1,
  terkunci_sampai TIMESTAMPTZ
);

-- 14. Indeks Performa pada Foreign Key dan Kolom Sering Difilter
CREATE INDEX IF NOT EXISTS idx_profiles_username ON profiles(username);
CREATE INDEX IF NOT EXISTS idx_profiles_role_status ON profiles(role, status);
CREATE INDEX IF NOT EXISTS idx_kelas_guru_id ON kelas(guru_id);
CREATE INDEX IF NOT EXISTS idx_kelas_kode_kelas ON kelas(kode_kelas);
CREATE INDEX IF NOT EXISTS idx_siswa_kelas_id ON siswa(kelas_id);
CREATE INDEX IF NOT EXISTS idx_siswa_auth_user_id ON siswa(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_modul_guru_id ON modul(guru_id);
CREATE INDEX IF NOT EXISTS idx_soal_modul_id ON soal(modul_id);
CREATE INDEX IF NOT EXISTS idx_paket_guru_id ON paket_asesmen(guru_id);
CREATE INDEX IF NOT EXISTS idx_penerbitan_kelas_id ON penerbitan(kelas_id);
CREATE INDEX IF NOT EXISTS idx_penerbitan_paket_id ON penerbitan(paket_id);
CREATE INDEX IF NOT EXISTS idx_pengerjaan_penerbitan ON pengerjaan(penerbitan_id);
CREATE INDEX IF NOT EXISTS idx_pengerjaan_siswa ON pengerjaan(siswa_id);

-- 15. Trigger Otomatis Pembaruan `updated_at`
CREATE OR REPLACE FUNCTION touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_modul_updated_at ON modul;
CREATE TRIGGER trg_modul_updated_at
BEFORE UPDATE ON modul
FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

DROP TRIGGER IF EXISTS trg_soal_updated_at ON soal;
CREATE TRIGGER trg_soal_updated_at
BEFORE UPDATE ON soal
FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- 16. Trigger handle_new_user pada auth.users
-- Memaksa pendaftar baru menjadi 'guru' dengan status 'menunggu'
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

  -- Jika akun dibuat untuk siswa internal
  IF NEW.email LIKE 'siswa-%@mathtrace.internal' THEN
    v_role := 'siswa';
  ELSE
    v_role := 'guru';
  END IF;

  INSERT INTO public.profiles (
    id,
    role,
    nama,
    email,
    username,
    sekolah,
    nip_nuptk,
    status
  ) VALUES (
    NEW.id,
    v_role,
    v_nama,
    NEW.email,
    v_username,
    v_sekolah,
    v_nip,
    CASE WHEN v_role = 'siswa' THEN 'aktif'::status_akun ELSE 'menunggu'::status_akun END
  )
  ON CONFLICT (id) DO UPDATE SET
    nama = EXCLUDED.nama,
    email = EXCLUDED.email;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
