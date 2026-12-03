-- =========================================================================
-- MATH:TRACE — MIGRASI SUPABASE DATABASE + STORAGE (BUCKET: lampiran)
-- Aman dijalankan berulang kali (idempotent) di Supabase SQL Editor.
-- =========================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Pastikan tabel soal mendukung A-E, Poin lintas perangkat, Rubrik/Pembahasan, Gambar & Lampiran
ALTER TABLE public.soal
  ADD COLUMN IF NOT EXISTS pilihan_e TEXT,
  ADD COLUMN IF NOT EXISTS poin NUMERIC NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS pembahasan TEXT,
  ADD COLUMN IF NOT EXISTS submateri TEXT,
  ADD COLUMN IF NOT EXISTS kesulitan TEXT DEFAULT 'Sedang',
  ADD COLUMN IF NOT EXISTS tipe_soal TEXT DEFAULT 'mc',
  ADD COLUMN IF NOT EXISTS accepted_answers JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS gambar_urls JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS attachment_name TEXT,
  ADD COLUMN IF NOT EXISTS attachment_type TEXT,
  ADD COLUMN IF NOT EXISTS attachment_url TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- 2. Pastikan tabel jawaban_siswa mendukung metadata file Storage & log kecurangan
ALTER TABLE public.jawaban_siswa
  ADD COLUMN IF NOT EXISTS file_path TEXT,
  ADD COLUMN IF NOT EXISTS file_name TEXT,
  ADD COLUMN IF NOT EXISTS file_type TEXT,
  ADD COLUMN IF NOT EXISTS submission_ref TEXT,
  ADD COLUMN IF NOT EXISTS jumlah_pelanggaran INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS log_pelanggaran JSONB DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_jawaban_siswa_submission_ref
  ON public.jawaban_siswa (submission_ref);

-- 3. Tabel khusus Log Kecurangan Siswa (terpisah & ternormalisasi)
CREATE TABLE IF NOT EXISTS public.log_kecurangan (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_ref TEXT,
  siswa_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  siswa_nama TEXT,
  kelas_kode TEXT,
  soal_id UUID REFERENCES public.soal(id) ON DELETE SET NULL,
  modul_judul TEXT,
  guru_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  jenis_pelanggaran TEXT NOT NULL, -- 'tab_switch' | 'window_blur' | 'copy_attempt' | 'cut_attempt' | 'paste_attempt' | 'right_click' | 'fullscreen_exit'
  label_pelanggaran TEXT,
  detail TEXT,
  soal_ke INTEGER,
  total_pelanggaran INTEGER NOT NULL DEFAULT 1,
  waktu_kejadian TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Pastikan kolom tersedia jika tabel sudah dibuat sebelumnya
ALTER TABLE public.log_kecurangan
  ADD COLUMN IF NOT EXISTS submission_ref TEXT,
  ADD COLUMN IF NOT EXISTS siswa_nama TEXT,
  ADD COLUMN IF NOT EXISTS kelas_kode TEXT,
  ADD COLUMN IF NOT EXISTS modul_judul TEXT,
  ADD COLUMN IF NOT EXISTS guru_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS jenis_pelanggaran TEXT,
  ADD COLUMN IF NOT EXISTS label_pelanggaran TEXT,
  ADD COLUMN IF NOT EXISTS detail TEXT,
  ADD COLUMN IF NOT EXISTS soal_ke INTEGER,
  ADD COLUMN IF NOT EXISTS total_pelanggaran INTEGER DEFAULT 1,
  ADD COLUMN IF NOT EXISTS waktu_kejadian TIMESTAMPTZ DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_log_kecurangan_siswa_id ON public.log_kecurangan (siswa_id);
CREATE INDEX IF NOT EXISTS idx_log_kecurangan_submission_ref ON public.log_kecurangan (submission_ref);
CREATE INDEX IF NOT EXISTS idx_log_kecurangan_guru_id ON public.log_kecurangan (guru_id);
CREATE INDEX IF NOT EXISTS idx_log_kecurangan_waktu_kejadian ON public.log_kecurangan (waktu_kejadian DESC);

-- 4. Izin Akses (Grants & RLS) untuk tabel aplikasi
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.soal TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.jawaban_siswa TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.log_kecurangan TO anon, authenticated, service_role;

ALTER TABLE public.log_kecurangan DISABLE ROW LEVEL SECURITY;

-- 5. Setup Supabase Storage Bucket: "lampiran" (untuk JPG, PNG, PDF, dan Foto Kamera)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'lampiran',
  'lampiran',
  true,
  5242880, -- Maksimal 5 MB per file
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
)
ON CONFLICT (id) DO UPDATE
SET
  public = true,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Policy Storage agar client frontend (anon / authenticated) dapat upload, melihat, dan menghapus file di bucket "lampiran"
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'lampiran_public_read'
  ) THEN
    CREATE POLICY "lampiran_public_read"
      ON storage.objects FOR SELECT
      TO anon, authenticated
      USING (bucket_id = 'lampiran');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'lampiran_public_insert'
  ) THEN
    CREATE POLICY "lampiran_public_insert"
      ON storage.objects FOR INSERT
      TO anon, authenticated
      WITH CHECK (bucket_id = 'lampiran');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'lampiran_public_update'
  ) THEN
    CREATE POLICY "lampiran_public_update"
      ON storage.objects FOR UPDATE
      TO anon, authenticated
      USING (bucket_id = 'lampiran')
      WITH CHECK (bucket_id = 'lampiran');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'lampiran_public_delete'
  ) THEN
    CREATE POLICY "lampiran_public_delete"
      ON storage.objects FOR DELETE
      TO anon, authenticated
      USING (bucket_id = 'lampiran');
  END IF;
END $$;
