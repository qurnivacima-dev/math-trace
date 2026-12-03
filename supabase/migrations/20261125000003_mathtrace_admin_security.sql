-- =============================================================================
-- MIGRATION 4: PORTAL ADMIN — PENGAWASAN PLATFORM, LOG MENCURIGAKAN & DETEKSI
-- =============================================================================

-- 1. Perluas tabel log_aktivitas agar menyimpan metadata terstruktur (tanpa isi jawaban)
ALTER TABLE public.log_aktivitas
  ADD COLUMN IF NOT EXISTS aktor_nama TEXT,
  ADD COLUMN IF NOT EXISTS peran TEXT,
  ADD COLUMN IF NOT EXISTS kelas_id UUID REFERENCES public.kelas(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ip_address TEXT,
  ADD COLUMN IF NOT EXISTS user_agent TEXT,
  ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_log_aktivitas_waktu ON public.log_aktivitas(waktu DESC);
CREATE INDEX IF NOT EXISTS idx_log_aktivitas_aksi ON public.log_aktivitas(aksi);
CREATE INDEX IF NOT EXISTS idx_log_aktivitas_aktor ON public.log_aktivitas(aktor_id);
CREATE INDEX IF NOT EXISTS idx_log_aktivitas_peran ON public.log_aktivitas(peran);

-- 2. Tabel peristiwa_keamanan (Log Mencurigakan)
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

CREATE INDEX IF NOT EXISTS idx_peristiwa_waktu ON public.peristiwa_keamanan(waktu DESC);
CREATE INDEX IF NOT EXISTS idx_peristiwa_status ON public.peristiwa_keamanan(status);
CREATE INDEX IF NOT EXISTS idx_peristiwa_keparahan ON public.peristiwa_keamanan(keparahan);

-- 3. Tabel aturan_deteksi (Konfigurasi ambang batas oleh Admin)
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

-- 4. RLS untuk peristiwa_keamanan dan aturan_deteksi (Admin Only)
ALTER TABLE public.peristiwa_keamanan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.aturan_deteksi ENABLE ROW LEVEL SECURITY;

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

-- 5. RPC Khusus Admin untuk Pengawasan Kelas (tanpa mengubah soal/jawaban/nilai)
CREATE OR REPLACE FUNCTION public.admin_toggle_kelas_pendaftaran(
  p_kelas_id UUID,
  p_dibuka BOOLEAN,
  p_alasan TEXT DEFAULT NULL
)
RETURNS BOOLEAN AS $$
DECLARE
  v_nama_kelas TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya administrator yang dapat mengubah status pendaftaran kelas.';
  END IF;

  SELECT nama INTO v_nama_kelas FROM public.kelas WHERE id = p_kelas_id;
  IF v_nama_kelas IS NULL THEN
    RAISE EXCEPTION 'Kelas tidak ditemukan.';
  END IF;

  UPDATE public.kelas
  SET pendaftaran_dibuka = p_dibuka
  WHERE id = p_kelas_id;

  INSERT INTO public.log_aktivitas (aktor_id, peran, kelas_id, aksi, target_id, keterangan, metadata)
  VALUES (
    auth.uid(),
    'admin',
    p_kelas_id,
    CASE WHEN p_dibuka THEN 'BUKA_PENDAFTARAN_KELAS' ELSE 'TUTUP_PENDAFTARAN_KELAS' END,
    p_kelas_id::text,
    'Admin ' || CASE WHEN p_dibuka THEN 'membuka' ELSE 'menutup' END || ' pendaftaran kelas ' || v_nama_kelas || coalesce(' · Alasan: ' || nullif(trim(p_alasan), ''), ''),
    jsonb_build_object('dibuka', p_dibuka, 'alasan', coalesce(p_alasan, ''))
  );

  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.admin_toggle_kelas_pendaftaran(UUID, BOOLEAN, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_buat_ulang_kode_kelas(
  p_kelas_id UUID,
  p_alasan TEXT DEFAULT NULL
)
RETURNS TEXT AS $$
DECLARE
  v_new_code TEXT;
  v_nama_kelas TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya administrator yang dapat membuat ulang kode kelas.';
  END IF;

  SELECT nama INTO v_nama_kelas FROM public.kelas WHERE id = p_kelas_id;
  IF v_nama_kelas IS NULL THEN
    RAISE EXCEPTION 'Kelas tidak ditemukan.';
  END IF;

  v_new_code := public.generate_kode_kelas();

  UPDATE public.kelas
  SET kode_kelas = v_new_code
  WHERE id = p_kelas_id;

  INSERT INTO public.log_aktivitas (aktor_id, peran, kelas_id, aksi, target_id, keterangan, metadata)
  VALUES (
    auth.uid(),
    'admin',
    p_kelas_id,
    'REGENERATE_KODE_KELAS',
    p_kelas_id::text,
    'Admin membuat ulang kode kelas ' || v_nama_kelas || coalesce(' · Alasan: ' || nullif(trim(p_alasan), ''), ''),
    jsonb_build_object('alasan', coalesce(p_alasan, ''))
  );

  RETURN v_new_code;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.admin_buat_ulang_kode_kelas(UUID, TEXT) TO authenticated;

-- 6. RPC Admin untuk Menangani Peristiwa Keamanan & Aturan Deteksi
CREATE OR REPLACE FUNCTION public.admin_update_peristiwa(
  p_id UUID,
  p_status TEXT,
  p_catatan TEXT DEFAULT NULL
)
RETURNS BOOLEAN AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya administrator yang dapat memperbarui peristiwa keamanan.';
  END IF;

  UPDATE public.peristiwa_keamanan
  SET
    status = p_status,
    catatan_admin = coalesce(nullif(trim(p_catatan), ''), catatan_admin),
    ditinjau_oleh = auth.uid(),
    ditinjau_at = now()
  WHERE id = p_id;

  INSERT INTO public.log_aktivitas (aktor_id, peran, aksi, target_id, keterangan, metadata)
  VALUES (
    auth.uid(),
    'admin',
    'TINJAU_PERISTIWA_KEAMANAN',
    p_id::text,
    'Admin menandai peristiwa sebagai ' || p_status || coalesce(' · Catatan: ' || nullif(trim(p_catatan), ''), ''),
    jsonb_build_object('status', p_status, 'catatan', coalesce(p_catatan, ''))
  );

  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.admin_update_peristiwa(UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_update_aturan_deteksi(
  p_id TEXT,
  p_aktif BOOLEAN,
  p_ambang_nilai INTEGER,
  p_jendela_menit INTEGER
)
RETURNS BOOLEAN AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya administrator yang dapat mengubah aturan deteksi.';
  END IF;

  UPDATE public.aturan_deteksi
  SET
    aktif = p_aktif,
    ambang_nilai = greatest(1, p_ambang_nilai),
    jendela_menit = greatest(1, p_jendela_menit),
    updated_at = now()
  WHERE id = p_id;

  INSERT INTO public.log_aktivitas (aktor_id, peran, aksi, target_id, keterangan)
  VALUES (auth.uid(), 'admin', 'UBAH_ATURAN_DETEKSI', p_id, 'Admin memperbarui aturan deteksi: ' || p_id);

  RETURN true;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.admin_update_aturan_deteksi(TEXT, BOOLEAN, INTEGER, INTEGER) TO authenticated;

-- 7. Fungsi Deteksi Keamanan Otomatis (Trigger + Terjadwal pg_cron setiap 5 menit)
CREATE OR REPLACE FUNCTION public.jalankan_deteksi_keamanan()
RETURNS INTEGER AS $$
DECLARE
  v_rule RECORD;
  v_cnt INTEGER := 0;
  v_rec RECORD;
BEGIN
  -- Aturan 1: Login gagal berulang pada percobaan_login
  SELECT * INTO v_rule FROM public.aturan_deteksi WHERE id = 'login_gagal_berulang' AND aktif = true;
  IF FOUND THEN
    FOR v_rec IN
      SELECT kunci, jumlah
      FROM public.percobaan_login
      WHERE jumlah >= v_rule.ambang_nilai
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.peristiwa_keamanan
        WHERE jenis = 'login_gagal_berulang'
          AND detail->>'kunci' = v_rec.kunci
          AND waktu > now() - (v_rule.jendela_menit || ' minutes')::interval
      ) THEN
        INSERT INTO public.peristiwa_keamanan (keparahan, jenis, ringkasan, detail)
        VALUES (
          v_rule.keparahan,
          'login_gagal_berulang',
          'Terdeteksi ' || v_rec.jumlah || ' percobaan login gagal berulang (' || v_rec.kunci || ')',
          jsonb_build_object('kunci', v_rec.kunci, 'jumlah', v_rec.jumlah)
        );
        v_cnt := v_cnt + 1;
      END IF;
    END LOOP;
  END IF;

  -- Aturan 2: Login dari banyak IP dalam waktu singkat
  SELECT * INTO v_rule FROM public.aturan_deteksi WHERE id = 'banyak_ip' AND aktif = true;
  IF FOUND THEN
    FOR v_rec IN
      SELECT aktor_id, max(aktor_nama) AS nama, count(DISTINCT ip_address) AS jml_ip, array_agg(DISTINCT ip_address) AS ips
      FROM public.log_aktivitas
      WHERE aksi IN ('LOGIN', 'LOGIN_SUCCESS')
        AND ip_address IS NOT NULL
        AND waktu > now() - (v_rule.jendela_menit || ' minutes')::interval
      GROUP BY aktor_id
      HAVING count(DISTINCT ip_address) >= v_rule.ambang_nilai
    LOOP
      IF NOT EXISTS (
        SELECT 1 FROM public.peristiwa_keamanan
        WHERE jenis = 'banyak_ip' AND pengguna_id = v_rec.aktor_id
          AND waktu > now() - (v_rule.jendela_menit || ' minutes')::interval
      ) THEN
        INSERT INTO public.peristiwa_keamanan (keparahan, jenis, pengguna_id, pengguna_nama, ringkasan, detail)
        VALUES (
          v_rule.keparahan,
          'banyak_ip',
          v_rec.aktor_id,
          v_rec.nama,
          'Akun ' || coalesce(v_rec.nama, 'Pengguna') || ' masuk dari ' || v_rec.jml_ip || ' IP berbeda dalam ' || v_rule.jendela_menit || ' menit',
          jsonb_build_object('ips', v_rec.ips, 'jumlah_ip', v_rec.jml_ip)
        );
        v_cnt := v_cnt + 1;
      END IF;
    END LOOP;
  END IF;

  -- Aturan 3: Lonjakan pendaftar guru baru
  SELECT * INTO v_rule FROM public.aturan_deteksi WHERE id = 'lonjakan_pendaftar' AND aktif = true;
  IF FOUND THEN
    SELECT count(*) AS jml INTO v_rec
    FROM public.profiles
    WHERE role = 'guru' AND status = 'menunggu'
      AND created_at > now() - (v_rule.jendela_menit || ' minutes')::interval;

    IF v_rec.jml >= v_rule.ambang_nilai AND NOT EXISTS (
      SELECT 1 FROM public.peristiwa_keamanan
      WHERE jenis = 'lonjakan_pendaftar'
        AND waktu > now() - (v_rule.jendela_menit || ' minutes')::interval
    ) THEN
      INSERT INTO public.peristiwa_keamanan (keparahan, jenis, ringkasan, detail)
      VALUES (
        v_rule.keparahan,
        'lonjakan_pendaftar',
        'Lonjakan ' || v_rec.jml || ' pendaftar guru baru dalam ' || v_rule.jendela_menit || ' menit terakhir',
        jsonb_build_object('jumlah_pendaftar', v_rec.jml, 'jendela_menit', v_rule.jendela_menit)
      );
      v_cnt := v_cnt + 1;
    END IF;
  END IF;

  RETURN v_cnt;
END;
$$ LANGUAGE plpgsql VOLATILE SECURITY DEFINER;

-- 8. Trigger Real-time pada Pengerjaan Ujian (Deteksi pengiriman terlalu cepat & jawaban identik)
CREATE OR REPLACE FUNCTION public.trg_cek_pengerjaan_mencurigakan()
RETURNS TRIGGER AS $$
DECLARE
  v_rule RECORD;
  v_durasi_ujian INTEGER;
  v_waktu_detik NUMERIC;
  v_nama_siswa TEXT;
  v_profil_id UUID;
  v_min_detik NUMERIC;
  v_dup_count INTEGER;
BEGIN
  IF NEW.status = 'dikirim' AND (OLD.status IS DISTINCT FROM 'dikirim') THEN
    SELECT s.nama, s.auth_user_id INTO v_nama_siswa, v_profil_id
    FROM public.siswa s WHERE s.id = NEW.siswa_id;

    SELECT durasi_menit INTO v_durasi_ujian
    FROM public.penerbitan WHERE id = NEW.penerbitan_id;

    v_waktu_detik := extract(epoch FROM (coalesce(NEW.kirim_at, now()) - NEW.mulai_at));

    -- Cek pengiriman terlalu cepat (ambang_nilai = % durasi wajar)
    SELECT * INTO v_rule FROM public.aturan_deteksi WHERE id = 'ujian_terlalu_cepat' AND aktif = true;
    IF FOUND AND coalesce(v_durasi_ujian, 60) > 0 THEN
      v_min_detik := (v_durasi_ujian * 60.0) * (v_rule.ambang_nilai / 100.0);
      IF v_waktu_detik < v_min_detik AND v_waktu_detik >= 0 THEN
        INSERT INTO public.peristiwa_keamanan (keparahan, jenis, pengguna_id, pengguna_nama, ringkasan, detail)
        VALUES (
          v_rule.keparahan,
          'ujian_terlalu_cepat',
          v_profil_id,
          v_nama_siswa,
          'Siswa ' || coalesce(v_nama_siswa, 'Siswa') || ' mengirim ujian dalam ' || round(v_waktu_detik) || ' detik (durasi paket ' || v_durasi_ujian || ' mnt)',
          jsonb_build_object('penerbitan_id', NEW.penerbitan_id, 'durasi_detik', round(v_waktu_detik), 'batas_detik', round(v_min_detik))
        );
      END IF;
    END IF;

    -- Cek jawaban identik dalam jendela waktu berdekatan
    SELECT * INTO v_rule FROM public.aturan_deteksi WHERE id = 'jawaban_identik' AND aktif = true;
    IF FOUND AND jsonb_array_length(NEW.jawaban) > 0 THEN
      SELECT count(*) INTO v_dup_count
      FROM public.pengerjaan p
      WHERE p.penerbitan_id = NEW.penerbitan_id
        AND p.id <> NEW.id
        AND p.status IN ('dikirim', 'dinilai')
        AND p.jawaban = NEW.jawaban
        AND coalesce(p.kirim_at, now()) > now() - (v_rule.jendela_menit || ' minutes')::interval;

      IF v_dup_count >= v_rule.ambang_nilai - 1 THEN
        INSERT INTO public.peristiwa_keamanan (keparahan, jenis, pengguna_id, pengguna_nama, ringkasan, detail)
        VALUES (
          v_rule.keparahan,
          'jawaban_identik',
          v_profil_id,
          v_nama_siswa,
          'Pola jawaban siswa ' || coalesce(v_nama_siswa, 'Siswa') || ' identik dengan ' || v_dup_count || ' siswa lain dalam ' || v_rule.jendela_menit || ' menit',
          jsonb_build_object('penerbitan_id', NEW.penerbitan_id, 'jumlah_identik', v_dup_count + 1)
        );
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_pengerjaan_keamanan ON public.pengerjaan;
CREATE TRIGGER trg_pengerjaan_keamanan
AFTER UPDATE ON public.pengerjaan
FOR EACH ROW EXECUTE FUNCTION public.trg_cek_pengerjaan_mencurigakan();

-- 9. Jadwalkan pg_cron setiap 5 menit (jika ekstensi pg_cron tersedia)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule(
      'mathtrace_deteksi_keamanan_5m',
      '*/5 * * * *',
      'SELECT public.jalankan_deteksi_keamanan();'
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 10. Aktifkan Supabase Realtime pada tabel pengawasan
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.log_aktivitas;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.peristiwa_keamanan;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
