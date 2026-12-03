-- =============================================================================
-- MIGRATION 3: STORED PROCEDURES & RPC MATH:TRACE
-- =============================================================================

-- 1. get_email_by_username
-- Dipakai saat login guru/admin agar form input tetap "Nama Pengguna"
CREATE OR REPLACE FUNCTION public.get_email_by_username(p_username TEXT)
RETURNS TEXT AS $$
DECLARE
  v_email TEXT;
BEGIN
  SELECT email INTO v_email
  FROM public.profiles
  WHERE lower(username) = lower(trim(p_username))
  LIMIT 1;

  RETURN v_email;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- Beri hak eksekusi ke anon & authenticated
GRANT EXECUTE ON FUNCTION public.get_email_by_username(TEXT) TO anon, authenticated;


-- 2. cek_kode_kelas
-- Dipanggil oleh siswa untuk memvalidasi kode kelas tanpa membocorkan data privat
CREATE OR REPLACE FUNCTION public.cek_kode_kelas(p_kode TEXT)
RETURNS JSONB AS $$
DECLARE
  v_kelas RECORD;
  v_guru_nama TEXT;
  v_siswa_list JSONB;
BEGIN
  -- Validasi kode kelas
  SELECT k.id, k.nama, k.tingkat, k.guru_id, k.pendaftaran_dibuka
  INTO v_kelas
  FROM public.kelas k
  JOIN public.profiles p ON p.id = k.guru_id
  WHERE upper(trim(k.kode_kelas)) = upper(trim(p_kode))
    AND p.status = 'aktif'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Kode kelas tidak ditemukan atau guru belum aktif.'
    );
  END IF;

  IF NOT v_kelas.pendaftaran_dibuka THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Pendaftaran untuk kelas ini sedang ditutup oleh guru.'
    );
  END IF;

  -- Ambil nama guru
  SELECT nama INTO v_guru_nama FROM public.profiles WHERE id = v_kelas.guru_id;

  -- Ambil daftar siswa aktif (HANYA id dan nama)
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'nama', nama) ORDER BY nama ASC), '[]'::jsonb)
  INTO v_siswa_list
  FROM public.siswa
  WHERE kelas_id = v_kelas.id AND status = 'aktif';

  RETURN jsonb_build_object(
    'success', true,
    'kelas_id', v_kelas.id,
    'nama_kelas', v_kelas.nama,
    'tingkat', v_kelas.tingkat,
    'nama_guru', v_guru_nama,
    'daftar_siswa', v_siswa_list
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.cek_kode_kelas(TEXT) TO anon, authenticated;


-- 3. mulai_pengerjaan
-- Siswa memulai ujian: snapshot_soal DIBERSIHKAN dari rubrik, jawaban_benar, dan pembahasan
CREATE OR REPLACE FUNCTION public.mulai_pengerjaan(p_penerbitan_id UUID)
RETURNS JSONB AS $$
DECLARE
  v_siswa_id UUID;
  v_penerbitan RECORD;
  v_pengerjaan RECORD;
  v_snapshot JSONB;
BEGIN
  -- Ambil siswa_id dari auth user
  SELECT id INTO v_siswa_id FROM public.siswa WHERE auth_user_id = auth.uid() LIMIT 1;
  IF v_siswa_id IS NULL THEN
    -- Fallback jika profil langsung tertaut
    SELECT id INTO v_siswa_id FROM public.profiles WHERE id = auth.uid() AND role = 'siswa' LIMIT 1;
  END IF;

  IF v_siswa_id IS NULL THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya siswa terdaftar yang dapat mengerjakan ujian.';
  END IF;

  -- Cek penerbitan
  SELECT id, paket_id, kelas_id, status, mulai, selesai, durasi_menit
  INTO v_penerbitan
  FROM public.penerbitan
  WHERE id = p_penerbitan_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ujian tidak ditemukan.';
  END IF;

  IF v_penerbitan.status <> 'terbit' THEN
    RAISE EXCEPTION 'Ujian ini sedang tidak aktif atau belum diterbitkan.';
  END IF;

  -- Cek apakah siswa sudah punya pengerjaan
  SELECT * INTO v_pengerjaan
  FROM public.pengerjaan
  WHERE penerbitan_id = p_penerbitan_id AND siswa_id = v_siswa_id;

  IF FOUND THEN
    RETURN row_to_json(v_pengerjaan)::jsonb;
  END IF;

  -- Ambil dan bersihkan soal (TANPA rubrik, jawaban_benar, dan explain)
  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id,
      'tipe', s.tipe,
      'level_pk', s.level_pk,
      'topik', s.topik,
      'pertanyaan', s.pertanyaan,
      'opsi', s.opsi,
      'kesulitan', s.kesulitan,
      'poin', s.poin,
      'urutan', ps.urutan,
      'gambar_paths', s.gambar_paths
    ) ORDER BY ps.urutan ASC
  ), '[]'::jsonb)
  INTO v_snapshot
  FROM public.paket_soal ps
  JOIN public.soal s ON s.id = ps.soal_id
  WHERE ps.paket_id = v_penerbitan.paket_id;

  -- Insert baris pengerjaan baru
  INSERT INTO public.pengerjaan (
    penerbitan_id,
    siswa_id,
    snapshot_soal,
    jawaban,
    status,
    mulai_at
  ) VALUES (
    p_penerbitan_id,
    v_siswa_id,
    v_snapshot,
    '[]'::jsonb,
    'draf',
    now()
  )
  RETURNING * INTO v_pengerjaan;

  RETURN row_to_json(v_pengerjaan)::jsonb;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.mulai_pengerjaan(UUID) TO authenticated;


-- 4. kirim_pengerjaan
-- Siswa mengirim jawaban pengerjaan dengan validasi batas waktu di server
CREATE OR REPLACE FUNCTION public.kirim_pengerjaan(
  p_pengerjaan_id UUID,
  p_jawaban JSONB
)
RETURNS JSONB AS $$
DECLARE
  v_siswa_id UUID;
  v_pengerjaan RECORD;
  v_penerbitan RECORD;
  v_batas_waktu TIMESTAMPTZ;
  v_total_skor NUMERIC := 0;
  v_soal_item JSONB;
  v_jawaban_item JSONB;
  v_skor_map JSONB := '{}'::jsonb;
  v_soal_id TEXT;
  v_benar_val JSONB;
  v_is_correct BOOLEAN;
  v_poin NUMERIC;
BEGIN
  -- Validasi pemilik
  SELECT id INTO v_siswa_id FROM public.siswa WHERE auth_user_id = auth.uid() LIMIT 1;

  SELECT p.*, pen.paket_id, pen.durasi_menit, pen.selesai, pen.tampilkan_pembahasan
  INTO v_pengerjaan
  FROM public.pengerjaan p
  JOIN public.penerbitan pen ON pen.id = p.penerbitan_id
  WHERE p.id = p_pengerjaan_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data pengerjaan tidak ditemukan.';
  END IF;

  IF v_pengerjaan.siswa_id <> v_siswa_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: Pengerjaan ini bukan milik Anda.';
  END IF;

  IF v_pengerjaan.status <> 'draf' THEN
    RETURN jsonb_build_object(
      'success', true,
      'message', 'Pengerjaan sudah dikirim sebelumnya.',
      'status', v_pengerjaan.status
    );
  END IF;

  -- Validasi batas waktu (durasi_menit dari mulai_at ATAU selesai ujian)
  v_batas_waktu := v_pengerjaan.mulai_at + (v_pengerjaan.durasi_menit || ' minutes')::interval;
  IF v_pengerjaan.selesai IS NOT NULL AND v_pengerjaan.selesai < v_batas_waktu THEN
    v_batas_waktu := v_pengerjaan.selesai;
  END IF;

  -- Berikan toleransi 2 menit untuk latensi jaringan
  IF now() > (v_batas_waktu + interval '2 minutes') THEN
    RAISE EXCEPTION 'Batas waktu pengumpulan telah berakhir.';
  END IF;

  -- Hitung penilaian otomatis untuk pilihan ganda & benar/salah
  FOR v_soal_item IN SELECT * FROM jsonb_array_elements(v_pengerjaan.snapshot_soal) LOOP
    v_soal_id := v_soal_item->>'id';
    v_poin := coalesce((v_soal_item->>'poin')::numeric, 10);
    
    -- Ambil kunci jawaban asli dari tabel soal secara aman
    SELECT jawaban_benar INTO v_benar_val FROM public.soal WHERE id = v_soal_id::uuid;
    
    -- Cari jawaban siswa
    v_jawaban_item := NULL;
    FOR v_jawaban_item IN SELECT * FROM jsonb_array_elements(p_jawaban) LOOP
      IF v_jawaban_item->>'questionId' = v_soal_id THEN
        EXIT;
      END IF;
    END LOOP;

    IF v_jawaban_item IS NOT NULL AND (v_soal_item->>'tipe' IN ('mc', 'true_false')) THEN
      -- Periksa kecocokan jawaban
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

  -- Update status pengerjaan
  UPDATE public.pengerjaan
  SET
    jawaban = p_jawaban,
    status = 'dikirim',
    kirim_at = now()
  WHERE id = p_pengerjaan_id;

  -- Buat / perbarui baris penilaian
  INSERT INTO public.penilaian (
    pengerjaan_id,
    skor_per_soal,
    total,
    dinilai_oleh,
    dinilai_at
  ) VALUES (
    p_pengerjaan_id,
    v_skor_map,
    v_total_skor,
    'sistem_auto',
    now()
  )
  ON CONFLICT (pengerjaan_id) DO UPDATE SET
    skor_per_soal = EXCLUDED.skor_per_soal,
    total = EXCLUDED.total,
    dinilai_at = now();

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Jawaban berhasil dikirim.',
    'pengerjaan_id', p_pengerjaan_id,
    'total_skor', v_total_skor
  );
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.kirim_pengerjaan(UUID, JSONB) TO authenticated;


-- 5. buat_ulang_kode_kelas
CREATE OR REPLACE FUNCTION public.buat_ulang_kode_kelas(p_kelas_id UUID)
RETURNS TEXT AS $$
DECLARE
  v_new_code TEXT;
  v_guru_id UUID;
BEGIN
  SELECT guru_id INTO v_guru_id FROM public.kelas WHERE id = p_kelas_id;
  IF v_guru_id IS NULL THEN
    RAISE EXCEPTION 'Kelas tidak ditemukan.';
  END IF;

  IF v_guru_id <> auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya guru pemilik kelas yang dapat membuat ulang kode.';
  END IF;

  v_new_code := public.generate_kode_kelas();

  UPDATE public.kelas
  SET kode_kelas = v_new_code
  WHERE id = p_kelas_id;

  RETURN v_new_code;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.buat_ulang_kode_kelas(UUID) TO authenticated;


-- 6. admin_verifikasi_guru
CREATE OR REPLACE FUNCTION public.admin_verifikasi_guru(p_guru_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya administrator yang dapat memverifikasi guru.';
  END IF;

  UPDATE public.profiles
  SET
    status = 'aktif',
    diverifikasi_oleh = auth.uid(),
    diverifikasi_at = now(),
    alasan_status = NULL
  WHERE id = p_guru_id;

  INSERT INTO public.log_aktivitas (aktor_id, aksi, target_id, keterangan)
  VALUES (auth.uid(), 'VERIFIKASI_GURU', p_guru_id::text, 'Admin menyetujui akun guru');

  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.admin_verifikasi_guru(UUID) TO authenticated;


-- 7. admin_tolak_guru
CREATE OR REPLACE FUNCTION public.admin_tolak_guru(p_guru_id UUID, p_alasan TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya administrator yang dapat menolak pendaftaran guru.';
  END IF;

  UPDATE public.profiles
  SET
    status = 'ditolak',
    alasan_status = p_alasan,
    diverifikasi_oleh = auth.uid(),
    diverifikasi_at = now()
  WHERE id = p_guru_id;

  INSERT INTO public.log_aktivitas (aktor_id, aksi, target_id, keterangan)
  VALUES (auth.uid(), 'TOLAK_GURU', p_guru_id::text, 'Admin menolak pendaftaran guru: ' || p_alasan);

  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.admin_tolak_guru(UUID, TEXT) TO authenticated;


-- 8. admin_set_status
CREATE OR REPLACE FUNCTION public.admin_set_status(p_user_id UUID, p_status status_akun, p_alasan TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya administrator yang dapat mengubah status akun.';
  END IF;

  UPDATE public.profiles
  SET
    status = p_status,
    alasan_status = p_alasan
  WHERE id = p_user_id;

  -- Jika menonaktifkan siswa, perbarui juga tabel siswa
  UPDATE public.siswa
  SET status = p_status
  WHERE auth_user_id = p_user_id;

  INSERT INTO public.log_aktivitas (aktor_id, aksi, target_id, keterangan)
  VALUES (auth.uid(), 'UBAH_STATUS_AKUN', p_user_id::text, 'Status diubah ke ' || p_status || ': ' || coalesce(p_alasan, ''));

  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.admin_set_status(UUID, status_akun, TEXT) TO authenticated;


-- 9. reset_pin_siswa
CREATE OR REPLACE FUNCTION public.reset_pin_siswa(p_siswa_id UUID)
RETURNS BOOLEAN AS $$
DECLARE
  v_kelas_guru UUID;
BEGIN
  SELECT k.guru_id INTO v_kelas_guru
  FROM public.siswa s
  JOIN public.kelas k ON k.id = s.kelas_id
  WHERE s.id = p_siswa_id;

  IF v_kelas_guru IS NULL THEN
    RAISE EXCEPTION 'Siswa tidak ditemukan.';
  END IF;

  IF v_kelas_guru <> auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: Anda tidak memiliki wewenang mereset PIN siswa ini.';
  END IF;

  UPDATE public.siswa
  SET pin_hash = NULL
  WHERE id = p_siswa_id;

  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.reset_pin_siswa(UUID) TO authenticated;


-- 10. siswa_login_rpc
-- Stored procedure fallback verifikasi PIN & kode kelas untuk siswa
CREATE OR REPLACE FUNCTION public.siswa_login_rpc(
  p_kode TEXT,
  p_siswa_id UUID,
  p_pin TEXT
)
RETURNS JSONB AS $$
DECLARE
  v_siswa RECORD;
  v_kelas RECORD;
  v_percobaan RECORD;
  v_hash TEXT;
  v_key TEXT;
BEGIN
  v_key := 'pin:' || p_siswa_id::text;

  -- Cek pembatasan percobaan gagal
  SELECT * INTO v_percobaan FROM public.percobaan_login WHERE kunci = v_key;
  IF FOUND AND v_percobaan.terkunci_sampai IS NOT NULL AND v_percobaan.terkunci_sampai > now() THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'Terlalu banyak percobaan gagal. Akun dikunci sementara selama 1 menit.'
    );
  END IF;

  -- Ambil data siswa & kelas
  SELECT s.*, k.kode_kelas, k.nama as nama_kelas, k.pendaftaran_dibuka, p.status as status_guru, p.nama as nama_guru
  INTO v_siswa
  FROM public.siswa s
  JOIN public.kelas k ON k.id = s.kelas_id
  JOIN public.profiles p ON p.id = k.guru_id
  WHERE s.id = p_siswa_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'message', 'Data siswa tidak ditemukan.');
  END IF;

  IF upper(trim(v_siswa.kode_kelas)) <> upper(trim(p_kode)) THEN
    RETURN jsonb_build_object('success', false, 'message', 'Kode kelas tidak sesuai.');
  END IF;

  IF v_siswa.status <> 'aktif' THEN
    RETURN jsonb_build_object('success', false, 'message', 'Status akun siswa Anda belum aktif atau sedang dinonaktifkan.');
  END IF;

  -- Jika PIN belum diatur (login pertama): simpan PIN terenkripsi
  IF v_siswa.pin_hash IS NULL OR v_siswa.pin_hash = '' THEN
    v_hash := crypt(p_pin, gen_salt('bf', 8));
    UPDATE public.siswa SET pin_hash = v_hash WHERE id = p_siswa_id;
  ELSE
    -- Verifikasi PIN
    IF v_siswa.pin_hash <> crypt(p_pin, v_siswa.pin_hash) THEN
      -- Catat kegagalan
      INSERT INTO public.percobaan_login (kunci, jumlah, terkunci_sampai)
      VALUES (v_key, 1, NULL)
      ON CONFLICT (kunci) DO UPDATE SET
        jumlah = public.percobaan_login.jumlah + 1,
        terkunci_sampai = CASE WHEN public.percobaan_login.jumlah + 1 >= 5 THEN now() + interval '1 minute' ELSE NULL END;

      RETURN jsonb_build_object('success', false, 'message', 'PIN yang Anda masukkan salah.');
    END IF;
  END IF;

  -- Reset percobaan jika berhasil
  DELETE FROM public.percobaan_login WHERE kunci = v_key;

  RETURN jsonb_build_object(
    'success', true,
    'siswa_id', v_siswa.id,
    'nama', v_siswa.nama,
    'kelas_id', v_siswa.kelas_id,
    'nama_kelas', v_siswa.nama_kelas,
    'auth_user_id', v_siswa.auth_user_id
  );
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.siswa_login_rpc(TEXT, UUID, TEXT) TO anon, authenticated;
