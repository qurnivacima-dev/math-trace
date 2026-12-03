-- =============================================================================
-- MIGRATION 5: SINKRONISASI REALTIME PENUH & EKSTENSI SKEMA MATH:TRACE
-- =============================================================================

-- 1. Perluas kolom pada tabel existing agar seluruh fitur UI tersimpan penuh
ALTER TABLE public.kelas
  ALTER COLUMN kode_kelas TYPE VARCHAR(32);

ALTER TABLE public.siswa
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS password_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_siswa_username_unique
  ON public.siswa (lower(username))
  WHERE username IS NOT NULL;

ALTER TABLE public.modul
  ADD COLUMN IF NOT EXISTS class_code TEXT;

ALTER TABLE public.soal
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS attachment_name TEXT,
  ADD COLUMN IF NOT EXISTS attachment_type TEXT,
  ADD COLUMN IF NOT EXISTS attachment_url TEXT,
  ADD COLUMN IF NOT EXISTS accepted_answers JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.paket_asesmen
  ADD COLUMN IF NOT EXISTS modul_id UUID REFERENCES public.modul(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS nilai_kkm INTEGER NOT NULL DEFAULT 75,
  ADD COLUMN IF NOT EXISTS acak_soal BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.penerbitan
  ADD COLUMN IF NOT EXISTS judul TEXT;

-- 2. Tabel Latihan (Manajemen Latihan & Tugas Terbuka)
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

CREATE INDEX IF NOT EXISTS idx_latihan_guru_id ON public.latihan(guru_id);
CREATE INDEX IF NOT EXISTS idx_latihan_modul_id ON public.latihan(modul_id);

DROP TRIGGER IF EXISTS trg_latihan_updated_at ON public.latihan;
CREATE TRIGGER trg_latihan_updated_at
BEFORE UPDATE ON public.latihan
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.latihan ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "latihan_select_guru_admin" ON public.latihan;
CREATE POLICY "latihan_select_guru_admin" ON public.latihan
FOR SELECT USING (
  (guru_id = auth.uid() AND public.is_active_user()) OR public.is_admin()
);

DROP POLICY IF EXISTS "latihan_select_siswa" ON public.latihan;
CREATE POLICY "latihan_select_siswa" ON public.latihan
FOR SELECT USING (
  status IN ('active', 'locked', 'completed') AND
  EXISTS (
    SELECT 1 FROM public.siswa s
    JOIN public.kelas k ON k.id = s.kelas_id
    WHERE s.auth_user_id = auth.uid()
      AND k.kode_kelas = ANY(latihan.target_class_codes)
  ) AND
  public.is_active_user()
);

DROP POLICY IF EXISTS "latihan_write_guru" ON public.latihan;
CREATE POLICY "latihan_write_guru" ON public.latihan
FOR ALL USING (
  (guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()) OR public.is_admin()
);

-- 3. Perluas tabel pengerjaan & penilaian untuk asesmen modul, ujian terbit, dan latihan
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

ALTER TABLE public.penilaian
  ADD COLUMN IF NOT EXISTS terverifikasi_guru BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS rekomendasi_remedial BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS skor_manual NUMERIC;

-- Perbarui RLS pengerjaan & penilaian agar mendukung latihan & modul milik guru
DROP POLICY IF EXISTS "pengerjaan_select_guru_admin" ON public.pengerjaan;
CREATE POLICY "pengerjaan_select_guru_admin" ON public.pengerjaan
FOR SELECT USING (
  penerbitan_id IN (
    SELECT id FROM public.penerbitan WHERE kelas_id IN (
      SELECT id FROM public.kelas WHERE guru_id = auth.uid() AND public.is_active_user()
    )
  ) OR
  latihan_id IN (
    SELECT id FROM public.latihan WHERE guru_id = auth.uid() AND public.is_active_user()
  ) OR
  siswa_id IN (
    SELECT s.id FROM public.siswa s
    JOIN public.kelas k ON k.id = s.kelas_id
    WHERE k.guru_id = auth.uid() AND public.is_active_user()
  ) OR
  public.is_admin()
);

DROP POLICY IF EXISTS "pengerjaan_update_guru" ON public.pengerjaan;
CREATE POLICY "pengerjaan_update_guru" ON public.pengerjaan
FOR UPDATE USING (
  penerbitan_id IN (
    SELECT id FROM public.penerbitan WHERE kelas_id IN (
      SELECT id FROM public.kelas WHERE guru_id = auth.uid() AND public.is_active_user()
    )
  ) OR
  latihan_id IN (
    SELECT id FROM public.latihan WHERE guru_id = auth.uid() AND public.is_active_user()
  ) OR
  siswa_id IN (
    SELECT s.id FROM public.siswa s
    JOIN public.kelas k ON k.id = s.kelas_id
    WHERE k.guru_id = auth.uid() AND public.is_active_user()
  )
);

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
    WHERE (
      k1.guru_id = auth.uid() OR lat.guru_id = auth.uid() OR k2.guru_id = auth.uid()
    ) AND public.is_active_user()
  )
);

-- 4. RPC Manajemen Akun Siswa (Username + Password) untuk Guru / Admin
CREATE OR REPLACE FUNCTION public.admin_set_status(p_user_id UUID, p_status status_akun, p_alasan TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Akses ditolak.'; END IF;
  UPDATE public.profiles SET status = p_status, alasan_status = p_alasan WHERE id = p_user_id;
  UPDATE public.siswa SET status = p_status WHERE auth_user_id = p_user_id OR id = p_user_id;
  INSERT INTO public.log_aktivitas (aktor_id, aksi, target_id, keterangan)
  VALUES (auth.uid(), 'UBAH_STATUS_AKUN', p_user_id::text, 'Status diubah ke ' || p_status || ': ' || coalesce(p_alasan, ''));
  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions;
GRANT EXECUTE ON FUNCTION public.admin_set_status(UUID, status_akun, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.guru_create_siswa_akun(
  p_nama TEXT,
  p_username TEXT,
  p_password TEXT,
  p_kelas_id UUID
)
RETURNS JSONB AS $$
DECLARE
  v_guru_id UUID;
  v_kelas_nama TEXT;
  v_kode_kelas TEXT;
  v_clean_username TEXT;
  v_new_id UUID;
  v_created_at TIMESTAMPTZ;
  v_aktor_nama TEXT;
BEGIN
  SELECT guru_id, nama, kode_kelas INTO v_guru_id, v_kelas_nama, v_kode_kelas
  FROM public.kelas
  WHERE id = p_kelas_id;

  IF v_guru_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'Kelas tujuan tidak ditemukan.');
  END IF;

  IF v_guru_id <> auth.uid() AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'message', 'Akses ditolak: Anda tidak memiliki akses ke kelas ini.');
  END IF;

  v_clean_username := lower(trim(p_username));
  IF v_clean_username = '' OR trim(p_nama) = '' OR coalesce(p_password, '') = '' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Nama, username, dan password siswa wajib diisi.');
  END IF;

  IF EXISTS (SELECT 1 FROM public.siswa WHERE lower(trim(username)) = v_clean_username)
     OR EXISTS (SELECT 1 FROM public.profiles WHERE lower(trim(username)) = v_clean_username) THEN
    RETURN jsonb_build_object('success', false, 'message', 'Username tersebut sudah digunakan.');
  END IF;

  INSERT INTO public.siswa (nama, username, password_hash, kelas_id, status)
  VALUES (
    trim(p_nama),
    trim(p_username),
    crypt(p_password, gen_salt('bf', 8)),
    p_kelas_id,
    'aktif'
  )
  RETURNING id, created_at INTO v_new_id, v_created_at;

  SELECT nama INTO v_aktor_nama FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.log_aktivitas (aktor_id, aktor_nama, peran, kelas_id, aksi, target_id, keterangan)
  VALUES (auth.uid(), coalesce(v_aktor_nama, 'Guru/Admin'), public.auth_role(), p_kelas_id, 'STUDENT_CREATED', v_new_id::text, 'Menambahkan akun siswa: ' || trim(p_nama) || ' (@' || trim(p_username) || ')');

  RETURN jsonb_build_object(
    'success', true,
    'student', jsonb_build_object(
      'id', v_new_id,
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

CREATE OR REPLACE FUNCTION public.guru_update_siswa_akun(
  p_siswa_id UUID,
  p_nama TEXT,
  p_username TEXT,
  p_kelas_id UUID,
  p_status TEXT,
  p_new_password TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_owner_guru UUID;
  v_target_guru UUID;
  v_kelas_nama TEXT;
  v_kode_kelas TEXT;
  v_clean_username TEXT;
  v_mapped_status status_akun;
  v_created_at TIMESTAMPTZ;
  v_aktor_nama TEXT;
BEGIN
  SELECT k.guru_id INTO v_owner_guru
  FROM public.siswa s
  JOIN public.kelas k ON k.id = s.kelas_id
  WHERE s.id = p_siswa_id;

  IF v_owner_guru IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'Akun siswa tidak ditemukan.');
  END IF;

  SELECT guru_id, nama, kode_kelas INTO v_target_guru, v_kelas_nama, v_kode_kelas
  FROM public.kelas WHERE id = p_kelas_id;

  IF v_target_guru IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'Kelas tujuan tidak ditemukan.');
  END IF;

  IF (v_owner_guru <> auth.uid() OR v_target_guru <> auth.uid()) AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'message', 'Akses ditolak.');
  END IF;

  v_clean_username := lower(trim(p_username));
  IF EXISTS (SELECT 1 FROM public.siswa WHERE id <> p_siswa_id AND lower(trim(username)) = v_clean_username)
     OR EXISTS (SELECT 1 FROM public.profiles WHERE lower(trim(username)) = v_clean_username) THEN
    RETURN jsonb_build_object('success', false, 'message', 'Username sudah digunakan akun lain.');
  END IF;

  v_mapped_status := CASE WHEN p_status IN ('inactive', 'nonaktif') THEN 'nonaktif'::status_akun ELSE 'aktif'::status_akun END;

  UPDATE public.siswa
  SET
    nama = trim(p_nama),
    username = trim(p_username),
    kelas_id = p_kelas_id,
    status = v_mapped_status,
    password_hash = CASE
      WHEN p_new_password IS NOT NULL AND trim(p_new_password) <> ''
      THEN crypt(p_new_password, gen_salt('bf', 8))
      ELSE password_hash
    END
  WHERE id = p_siswa_id
  RETURNING created_at INTO v_created_at;

  SELECT nama INTO v_aktor_nama FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.log_aktivitas (aktor_id, aktor_nama, peran, kelas_id, aksi, target_id, keterangan)
  VALUES (auth.uid(), coalesce(v_aktor_nama, 'Guru/Admin'), public.auth_role(), p_kelas_id, 'STUDENT_UPDATED', p_siswa_id::text, 'Memperbarui akun siswa: ' || trim(p_nama));

  RETURN jsonb_build_object(
    'success', true,
    'student', jsonb_build_object(
      'id', p_siswa_id,
      'username', trim(p_username),
      'name', trim(p_nama),
      'role', 'siswa',
      'classCode', v_kode_kelas,
      'className', v_kelas_nama,
      'status', CASE WHEN v_mapped_status = 'aktif' THEN 'active' ELSE 'inactive' END,
      'createdAt', v_created_at
    )
  );
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions;

GRANT EXECUTE ON FUNCTION public.guru_update_siswa_akun(UUID, TEXT, TEXT, UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.guru_delete_siswa_akun(p_siswa_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
  v_owner_guru UUID;
  v_nama TEXT;
BEGIN
  SELECT k.guru_id, s.nama INTO v_owner_guru, v_nama
  FROM public.siswa s
  JOIN public.kelas k ON k.id = s.kelas_id
  WHERE s.id = p_siswa_id;

  IF v_owner_guru IS NULL THEN
    RETURN false;
  END IF;

  IF v_owner_guru <> auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak.';
  END IF;

  DELETE FROM public.siswa WHERE id = p_siswa_id;

  INSERT INTO public.log_aktivitas (aktor_id, peran, aksi, target_id, keterangan)
  VALUES (auth.uid(), public.auth_role(), 'STUDENT_DELETED', p_siswa_id::text, 'Menghapus akun siswa: ' || coalesce(v_nama, ''));

  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions;

GRANT EXECUTE ON FUNCTION public.guru_delete_siswa_akun(UUID) TO authenticated;

-- 5. Login Siswa via Username & Password + Portal Data & Submit RPCs
CREATE OR REPLACE FUNCTION public.login_siswa_username(
  p_username TEXT,
  p_password TEXT
)
RETURNS JSONB AS $$
DECLARE
  v_rec RECORD;
BEGIN
  SELECT
    s.id,
    s.nama,
    s.username,
    s.password_hash,
    s.pin_hash,
    s.status,
    s.kelas_id,
    k.nama AS kelas_nama,
    k.kode_kelas,
    k.pendaftaran_dibuka,
    p.status AS guru_status
  INTO v_rec
  FROM public.siswa s
  JOIN public.kelas k ON k.id = s.kelas_id
  LEFT JOIN public.profiles p ON p.id = k.guru_id
  WHERE lower(trim(s.username)) = lower(trim(p_username))
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Nama pengguna siswa tidak ditemukan.');
  END IF;

  IF v_rec.status <> 'aktif' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Akun siswa Anda sedang dinonaktifkan.');
  END IF;

  IF v_rec.guru_status IS NOT NULL AND v_rec.guru_status <> 'aktif' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Akun guru pengampu kelas belum aktif.');
  END IF;

  IF v_rec.password_hash IS NOT NULL AND v_rec.password_hash <> '' THEN
    IF v_rec.password_hash <> crypt(p_password, v_rec.password_hash) THEN
      RETURN jsonb_build_object('success', false, 'message', 'Kata sandi salah.');
    END IF;
  ELSIF v_rec.pin_hash IS NOT NULL AND v_rec.pin_hash <> '' THEN
    IF v_rec.pin_hash <> crypt(p_password, v_rec.pin_hash) THEN
      RETURN jsonb_build_object('success', false, 'message', 'Kata sandi salah.');
    END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'message', 'Kata sandi belum diatur untuk akun ini.');
  END IF;

  INSERT INTO public.log_aktivitas (aktor_nama, peran, kelas_id, aksi, target_id, keterangan)
  VALUES (v_rec.nama, 'siswa', v_rec.kelas_id, 'LOGIN_SUCCESS', v_rec.id::text, 'Siswa masuk menggunakan akun @' || v_rec.username);

  RETURN jsonb_build_object(
    'success', true,
    'student', jsonb_build_object(
      'id', v_rec.id,
      'username', v_rec.username,
      'name', v_rec.nama,
      'role', 'siswa',
      'classCode', v_rec.kode_kelas,
      'className', v_rec.kelas_nama
    )
  );
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions;

GRANT EXECUTE ON FUNCTION public.login_siswa_username(TEXT, TEXT) TO anon, authenticated;

-- Mengambil seluruh data portal siswa secara aman (kunci/rubrik tidak dikirim sebelum dinilai)
CREATE OR REPLACE FUNCTION public.siswa_fetch_portal_data(p_siswa_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_siswa RECORD;
  v_kelas JSONB;
  v_moduls JSONB;
  v_penerbitan JSONB;
  v_latihan JSONB;
  v_submissions JSONB;
BEGIN
  SELECT s.*, k.kode_kelas, k.nama AS kelas_nama, k.guru_id
  INTO v_siswa
  FROM public.siswa s
  JOIN public.kelas k ON k.id = s.kelas_id
  WHERE s.id = p_siswa_id AND s.status = 'aktif';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false);
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', k.id,
    'code', k.kode_kelas,
    'name', k.nama,
    'grade', k.tingkat,
    'isActive', k.pendaftaran_dibuka,
    'teacherId', k.guru_id
  )), '[]'::jsonb)
  INTO v_kelas
  FROM public.kelas k
  WHERE k.id = v_siswa.kelas_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id,
    'title', m.judul,
    'topic', coalesce(m.topik, m.judul),
    'grade', coalesce(m.kelas, 'Fase E / Kelas X'),
    'desc', coalesce(m.deskripsi, ''),
    'classCode', m.class_code,
    'questions', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', so.id,
        'caseId', m.id,
        'q', so.pertanyaan,
        'opts', so.opsi,
        'correct', CASE WHEN jsonb_typeof(so.jawaban_benar) = 'number' THEN (so.jawaban_benar)::text::int ELSE 0 END,
        'explain', coalesce(so.rubrik, ''),
        'difficulty', so.kesulitan,
        'materi', m.judul,
        'submateri', so.topik,
        'score', so.poin,
        'questionType', so.tipe,
        'acceptedAnswers', so.accepted_answers,
        'attachmentName', so.attachment_name,
        'attachmentType', so.attachment_type,
        'attachmentUrl', so.attachment_url,
        'isPublished', so.is_published,
        'gambar_paths', so.gambar_paths
      ) ORDER BY so.urutan ASC, so.created_at ASC), '[]'::jsonb)
      FROM public.soal so
      WHERE so.modul_id = m.id AND so.is_published = true
    )
  ) ORDER BY m.created_at DESC), '[]'::jsonb)
  INTO v_moduls
  FROM public.modul m
  WHERE m.guru_id = v_siswa.guru_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', pen.id,
    'title', coalesce(pen.judul, pk.judul, 'Ujian Terjadwal'),
    'caseId', coalesce(pk.modul_id::text, pk.id::text),
    'targetClassCodes', jsonb_build_array(v_siswa.kode_kelas),
    'durationMinutes', pen.durasi_menit,
    'passingScore', coalesce(pk.nilai_kkm, 75),
    'feedbackDisclosure', CASE WHEN pen.tampilkan_pembahasan THEN 'immediate' ELSE 'after_deadline' END,
    'isActive', pen.status = 'terbit',
    'createdAt', pen.created_at,
    'startAt', pen.mulai,
    'deadlineAt', pen.selesai,
    'shuffleQuestions', coalesce(pk.acak_soal, false),
    'questionIds', (
      SELECT coalesce(jsonb_agg(ps.soal_id::text ORDER BY ps.urutan ASC), '[]'::jsonb)
      FROM public.paket_soal ps WHERE ps.paket_id = pk.id
    )
  ) ORDER BY pen.created_at DESC), '[]'::jsonb)
  INTO v_penerbitan
  FROM public.penerbitan pen
  JOIN public.paket_asesmen pk ON pk.id = pen.paket_id
  WHERE pen.kelas_id = v_siswa.kelas_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', l.id,
    'title', l.judul,
    'description', l.deskripsi,
    'caseId', coalesce(l.modul_id::text, ''),
    'targetClassCodes', to_jsonb(l.target_class_codes),
    'status', l.status,
    'fileName', l.file_name,
    'fileType', l.file_type,
    'fileSize', l.file_size,
    'fileDataUrl', l.file_data_url,
    'questionIds', to_jsonb(l.question_ids),
    'shuffleQuestions', l.shuffle_questions,
    'durationMinutes', l.duration_minutes,
    'startAt', l.start_at,
    'deadlineAt', l.deadline_at,
    'allowLate', l.allow_late,
    'createdAt', l.created_at,
    'updatedAt', l.updated_at
  ) ORDER BY l.created_at DESC), '[]'::jsonb)
  INTO v_latihan
  FROM public.latihan l
  WHERE v_siswa.kode_kelas = ANY(l.target_class_codes)
    AND l.status IN ('active', 'locked', 'completed');

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', pg.id,
    'caseId', coalesce(pg.modul_id::text, pg.penerbitan_id::text, ''),
    'caseTitle', coalesce(pg.judul_tugas, 'Asesmen Matematika'),
    'caseTopic', coalesce(pg.topik_tugas, 'Asesmen'),
    'exerciseId', pg.latihan_id,
    'submissionType', coalesce(pg.tipe_submisi, 'case'),
    'studentName', v_siswa.nama,
    'studentClass', coalesce(pg.kelas_nama, v_siswa.kelas_nama),
    'absentNumber', '01',
    'classCode', coalesce(pg.kelas_kode, v_siswa.kode_kelas),
    'score', coalesce(pnl.total, 0),
    'manualScore', pnl.skor_manual,
    'totalQuestions', pg.total_soal,
    'correctCount', pg.jumlah_benar,
    'incorrectCount', pg.jumlah_salah,
    'responses', pg.jawaban,
    'attachmentName', pg.attachment_name,
    'attachmentType', pg.attachment_type,
    'attachmentUrl', pg.attachment_url,
    'studentNote', pg.catatan_siswa,
    'gradingStatus', CASE WHEN pg.status = 'dinilai' OR pg.status_nilai = 'graded' THEN 'graded' ELSE 'pending_manual' END,
    'submittedAt', coalesce(pg.kirim_at, pg.created_at),
    'teacherVerified', coalesce(pnl.terverifikasi_guru, false),
    'teacherFeedback', pnl.umpan_balik,
    'remedialRecommended', coalesce(pnl.rekomendasi_remedial, false)
  ) ORDER BY coalesce(pg.kirim_at, pg.created_at) DESC), '[]'::jsonb)
  INTO v_submissions
  FROM public.pengerjaan pg
  LEFT JOIN public.penilaian pnl ON pnl.pengerjaan_id = pg.id
  WHERE pg.siswa_id = v_siswa.id;

  RETURN jsonb_build_object(
    'success', true,
    'classes', v_kelas,
    'modules', v_moduls,
    'assessments', v_penerbitan,
    'exercises', v_latihan,
    'submissions', v_submissions
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.siswa_fetch_portal_data(UUID) TO anon, authenticated;

-- Simpan pengumpulan asesmen / latihan siswa langsung ke Supabase secara atomik
CREATE OR REPLACE FUNCTION public.siswa_submit_hasil(
  p_id UUID,
  p_siswa_id UUID,
  p_penerbitan_id UUID DEFAULT NULL,
  p_latihan_id UUID DEFAULT NULL,
  p_modul_id UUID DEFAULT NULL,
  p_tipe_submisi TEXT DEFAULT 'case',
  p_judul_tugas TEXT DEFAULT NULL,
  p_topik_tugas TEXT DEFAULT NULL,
  p_kelas_kode TEXT DEFAULT NULL,
  p_kelas_nama TEXT DEFAULT NULL,
  p_jawaban JSONB DEFAULT '[]'::jsonb,
  p_skor NUMERIC DEFAULT 0,
  p_total_soal INTEGER DEFAULT 0,
  p_jumlah_benar INTEGER DEFAULT 0,
  p_jumlah_salah INTEGER DEFAULT 0,
  p_status_nilai TEXT DEFAULT 'graded',
  p_attachment_name TEXT DEFAULT NULL,
  p_attachment_type TEXT DEFAULT NULL,
  p_attachment_url TEXT DEFAULT NULL,
  p_catatan_siswa TEXT DEFAULT NULL,
  p_rekomendasi_remedial BOOLEAN DEFAULT false
)
RETURNS JSONB AS $$
DECLARE
  v_siswa RECORD;
  v_now TIMESTAMPTZ := now();
BEGIN
  SELECT s.id, s.nama, s.kelas_id, k.kode_kelas, k.nama AS kelas_nama
  INTO v_siswa
  FROM public.siswa s
  JOIN public.kelas k ON k.id = s.kelas_id
  WHERE s.id = p_siswa_id AND s.status = 'aktif';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Data siswa aktif tidak ditemukan.');
  END IF;

  IF p_latihan_id IS NOT NULL THEN
    DELETE FROM public.pengerjaan WHERE siswa_id = p_siswa_id AND latihan_id = p_latihan_id;
  ELSIF p_modul_id IS NOT NULL THEN
    DELETE FROM public.pengerjaan WHERE siswa_id = p_siswa_id AND modul_id = p_modul_id AND latihan_id IS NULL;
  END IF;

  INSERT INTO public.pengerjaan (
    id, penerbitan_id, latihan_id, modul_id, siswa_id, tipe_submisi,
    judul_tugas, topik_tugas, kelas_kode, kelas_nama,
    jawaban, status, mulai_at, kirim_at,
    attachment_name, attachment_type, attachment_url, catatan_siswa,
    total_soal, jumlah_benar, jumlah_salah, status_nilai
  ) VALUES (
    p_id, p_penerbitan_id, p_latihan_id, p_modul_id, p_siswa_id, coalesce(p_tipe_submisi, 'case'),
    p_judul_tugas, p_topik_tugas, coalesce(p_kelas_kode, v_siswa.kode_kelas), coalesce(p_kelas_nama, v_siswa.kelas_nama),
    coalesce(p_jawaban, '[]'::jsonb), 'dikirim', v_now, v_now,
    p_attachment_name, p_attachment_type, p_attachment_url, p_catatan_siswa,
    coalesce(p_total_soal, 0), coalesce(p_jumlah_benar, 0), coalesce(p_jumlah_salah, 0), coalesce(p_status_nilai, 'graded')
  )
  ON CONFLICT (id) DO UPDATE SET
    jawaban = EXCLUDED.jawaban,
    status = 'dikirim',
    kirim_at = v_now,
    total_soal = EXCLUDED.total_soal,
    jumlah_benar = EXCLUDED.jumlah_benar,
    jumlah_salah = EXCLUDED.jumlah_salah,
    status_nilai = EXCLUDED.status_nilai;

  INSERT INTO public.penilaian (
    pengerjaan_id, total, dinilai_oleh, dinilai_at, terverifikasi_guru, rekomendasi_remedial
  ) VALUES (
    p_id, coalesce(p_skor, 0), 'sistem_auto', v_now, false, coalesce(p_rekomendasi_remedial, false)
  )
  ON CONFLICT (pengerjaan_id) DO UPDATE SET
    total = EXCLUDED.total,
    dinilai_at = v_now,
    rekomendasi_remedial = EXCLUDED.rekomendasi_remedial;

  INSERT INTO public.log_aktivitas (aktor_nama, peran, kelas_id, aksi, target_id, keterangan)
  VALUES (
    v_siswa.nama,
    'siswa',
    v_siswa.kelas_id,
    'ASSESSMENT_SUBMITTED',
    p_id::text,
    'Menyelesaikan ' || coalesce(p_judul_tugas, 'asesmen') || ' dengan skor ' || round(coalesce(p_skor, 0)) || '%'
  );

  RETURN jsonb_build_object('success', true, 'id', p_id, 'submittedAt', v_now);
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.siswa_submit_hasil(UUID, UUID, UUID, UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, NUMERIC, INTEGER, INTEGER, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated;

-- Helper mencatat log aktivitas dengan nama aktor & peran lengkap
CREATE OR REPLACE FUNCTION public.catat_log_aktivitas(
  p_aktor_nama TEXT,
  p_peran TEXT,
  p_aksi TEXT,
  p_target_id TEXT DEFAULT NULL,
  p_keterangan TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID AS $$
BEGIN
  INSERT INTO public.log_aktivitas (aktor_id, aktor_nama, peran, aksi, target_id, keterangan, metadata)
  VALUES (auth.uid(), p_aktor_nama, p_peran, p_aksi, p_target_id, p_keterangan, coalesce(p_metadata, '{}'::jsonb));
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.catat_log_aktivitas(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;

-- 6. Perbaiki policy RLS kelas <-> siswa agar bebas infinite recursion
CREATE OR REPLACE FUNCTION public.auth_siswa_kelas_id()
RETURNS UUID AS $$
DECLARE v_kelas_id UUID;
BEGIN
  SELECT kelas_id INTO v_kelas_id FROM public.siswa WHERE auth_user_id = auth.uid() LIMIT 1;
  RETURN v_kelas_id;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_guru_of_kelas(p_kelas_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.kelas WHERE id = p_kelas_id AND guru_id = auth.uid()
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_active_profile(p_profile_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_profile_id AND status = 'aktif'
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_siswa_nonaktif(p_siswa_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.siswa WHERE id = p_siswa_id AND status = 'nonaktif'
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

DROP POLICY IF EXISTS "kelas_select_siswa" ON public.kelas;
CREATE POLICY "kelas_select_siswa" ON public.kelas
FOR SELECT USING (
  id = public.auth_siswa_kelas_id() AND
  public.is_active_profile(guru_id) AND
  public.is_active_user()
);

DROP POLICY IF EXISTS "kelas_update_guru" ON public.kelas;
CREATE POLICY "kelas_update_guru" ON public.kelas
FOR UPDATE USING ((guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "kelas_delete_guru" ON public.kelas;
CREATE POLICY "kelas_delete_guru" ON public.kelas
FOR DELETE USING ((guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()) OR public.is_admin());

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

-- 7. Aktifkan REPLICA IDENTITY FULL & Supabase Realtime pada SELURUH tabel aplikasi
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
    EXCEPTION WHEN duplicate_object THEN NULL;
    WHEN OTHERS THEN NULL;
    END;
  END LOOP;
END $$;
