-- =========================================================================
-- MATH:TRACE — SKEMA LENGKAP & HAK AKSES SUPABASE (vsekanmvnnywzdoyvpsm)
-- Jalankan skrip ini di SQL Editor dashboard Supabase Anda:
-- https://supabase.com/dashboard/project/vsekanmvnnywzdoyvpsm/sql
-- =========================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. TABEL KELAS
CREATE TABLE IF NOT EXISTS public.kelas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama_kelas TEXT NOT NULL,
  kode_kelas TEXT UNIQUE NOT NULL,
  tingkat TEXT DEFAULT 'Kelas X SMA',
  fase TEXT DEFAULT 'Fase E',
  guru_id UUID,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. TABEL USERS (Admin, Guru, Siswa)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nama TEXT NOT NULL,
  username TEXT UNIQUE NOT NULL,
  email TEXT,
  password TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'guru', 'siswa')),
  kelas_id UUID REFERENCES public.kelas(id) ON DELETE SET NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Foreign key dari kelas ke users (guru_id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_kelas_guru'
  ) THEN
    ALTER TABLE public.kelas
      ADD CONSTRAINT fk_kelas_guru FOREIGN KEY (guru_id)
      REFERENCES public.users(id) ON DELETE SET NULL;
  END IF;
END $$;

-- 3. TABEL SOAL
CREATE TABLE IF NOT EXISTS public.soal (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guru_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  kelas_id UUID REFERENCES public.kelas(id) ON DELETE SET NULL,
  judul TEXT NOT NULL,
  pertanyaan TEXT NOT NULL,
  tipe TEXT NOT NULL DEFAULT 'pg', -- 'pg' | 'essay'
  pilihan_a TEXT,
  pilihan_b TEXT,
  pilihan_c TEXT,
  pilihan_d TEXT,
  jawaban_benar TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. TABEL JAWABAN SISWA
CREATE TABLE IF NOT EXISTS public.jawaban_siswa (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  siswa_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  soal_id UUID REFERENCES public.soal(id) ON DELETE CASCADE,
  jawaban TEXT,
  file_url TEXT,
  is_benar BOOLEAN,
  nilai NUMERIC DEFAULT 0,
  feedback TEXT,
  status TEXT DEFAULT 'menunggu', -- 'diverifikasi' | 'menunggu'
  dinilai_oleh UUID REFERENCES public.users(id) ON DELETE SET NULL,
  dinilai_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 5. TABEL NILAI
CREATE TABLE IF NOT EXISTS public.nilai (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  siswa_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  soal_id UUID REFERENCES public.soal(id) ON DELETE CASCADE,
  guru_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  nilai_akhir NUMERIC DEFAULT 0,
  nilai_maksimal NUMERIC DEFAULT 100,
  feedback TEXT,
  status TEXT DEFAULT 'terkirim', -- 'terkirim' | 'dilihat'
  terkirim_at TIMESTAMPTZ DEFAULT now(),
  dilihat_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- =========================================================================
-- AKUN DEFAULT
-- =========================================================================
INSERT INTO public.users (nama, username, password, role, is_active)
VALUES 
  ('Administrator', 'admin', 'admin123', 'admin', true),
  ('Guru Matematika', 'guru1', 'guru123', 'guru', true)
ON CONFLICT (username) DO UPDATE 
SET password = EXCLUDED.password, role = EXCLUDED.role, is_active = true;

-- Sample Kelas default
INSERT INTO public.kelas (nama_kelas, kode_kelas, tingkat, fase, is_active)
VALUES 
  ('Kelas X-A', '12345E', 'Kelas X SMA', 'Fase E', true),
  ('Kelas X-B', '67890F', 'Kelas X SMA', 'Fase E', true)
ON CONFLICT (kode_kelas) DO NOTHING;

-- Sambungkan guru1 ke kelas default
DO $$
DECLARE
  v_guru_id UUID;
BEGIN
  SELECT id INTO v_guru_id FROM public.users WHERE username = 'guru1' LIMIT 1;
  IF v_guru_id IS NOT NULL THEN
    UPDATE public.kelas SET guru_id = v_guru_id WHERE guru_id IS NULL;
  END IF;
END $$;

-- =========================================================================
-- PEMBERIAN IZIN AKSES SUPABASE (GRANTS & RLS)
-- =========================================================================
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO anon, authenticated, service_role;

-- Menonaktifkan RLS agar query langsung dari client frontend berfungsi lancar
ALTER TABLE public.kelas DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.users DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.soal DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.jawaban_siswa DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.nilai DISABLE ROW LEVEL SECURITY;
