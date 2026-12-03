-- =============================================================================
-- MIGRATION 2: ROW LEVEL SECURITY (RLS) & KEAMANAN MULTI-PERAN MATH:TRACE
-- =============================================================================

-- 1. Helper Functions (Security Definer)
CREATE OR REPLACE FUNCTION public.auth_role()
RETURNS TEXT AS $$
DECLARE
  v_role TEXT;
BEGIN
  SELECT role::text INTO v_role FROM public.profiles WHERE id = auth.uid();
  RETURN coalesce(v_role, 'anon');
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.auth_status()
RETURNS TEXT AS $$
DECLARE
  v_status TEXT;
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

-- Helper untuk mendapatkan siswa_id dari auth.uid()
CREATE OR REPLACE FUNCTION public.auth_siswa_id()
RETURNS UUID AS $$
DECLARE
  v_id UUID;
BEGIN
  SELECT id INTO v_id FROM public.siswa WHERE auth_user_id = auth.uid() LIMIT 1;
  RETURN v_id;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.auth_siswa_kelas_id()
RETURNS UUID AS $$
DECLARE
  v_kelas_id UUID;
BEGIN
  SELECT kelas_id INTO v_kelas_id FROM public.siswa WHERE auth_user_id = auth.uid() LIMIT 1;
  RETURN v_kelas_id;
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

-- 2. Aktifkan RLS pada Seluruh Tabel
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kelas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.siswa ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modul ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.soal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paket_asesmen ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paket_soal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.penerbitan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pengerjaan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.penilaian ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.log_aktivitas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.percobaan_login ENABLE ROW LEVEL SECURITY;

-- 3. Policy: PROFILES
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
FOR SELECT USING (
  (auth.uid() = id AND public.is_active_user()) OR public.is_admin()
);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
FOR UPDATE USING (
  auth.uid() = id AND public.is_active_user()
) WITH CHECK (
  auth.uid() = id AND
  role::text = public.auth_role() AND
  status::text = public.auth_status()
);

DROP POLICY IF EXISTS "profiles_update_admin" ON public.profiles;
CREATE POLICY "profiles_update_admin" ON public.profiles
FOR UPDATE USING (
  public.is_admin()
);

-- 4. Policy: KELAS
DROP POLICY IF EXISTS "kelas_select_guru_admin" ON public.kelas;
CREATE POLICY "kelas_select_guru_admin" ON public.kelas
FOR SELECT USING (
  (guru_id = auth.uid() AND public.is_active_user()) OR public.is_admin()
);

DROP POLICY IF EXISTS "kelas_select_siswa" ON public.kelas;
CREATE POLICY "kelas_select_siswa" ON public.kelas
FOR SELECT USING (
  id = public.auth_siswa_kelas_id() AND
  public.is_active_profile(guru_id) AND
  public.is_active_user()
);

DROP POLICY IF EXISTS "kelas_insert_guru" ON public.kelas;
CREATE POLICY "kelas_insert_guru" ON public.kelas
FOR INSERT WITH CHECK (
  (guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()) OR public.is_admin()
);

DROP POLICY IF EXISTS "kelas_update_guru" ON public.kelas;
CREATE POLICY "kelas_update_guru" ON public.kelas
FOR UPDATE USING (
  (guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()) OR public.is_admin()
);

DROP POLICY IF EXISTS "kelas_delete_guru" ON public.kelas;
CREATE POLICY "kelas_delete_guru" ON public.kelas
FOR DELETE USING (
  (guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()) OR public.is_admin()
);

-- 5. Policy: SISWA
DROP POLICY IF EXISTS "siswa_select_guru_admin" ON public.siswa;
CREATE POLICY "siswa_select_guru_admin" ON public.siswa
FOR SELECT USING (
  (public.is_guru_of_kelas(kelas_id) AND public.is_active_user()) OR
  public.is_admin() OR
  (auth_user_id = auth.uid() AND public.is_active_user())
);

DROP POLICY IF EXISTS "siswa_insert_guru" ON public.siswa;
CREATE POLICY "siswa_insert_guru" ON public.siswa
FOR INSERT WITH CHECK (
  (public.is_guru_of_kelas(kelas_id) AND public.is_active_user()) OR public.is_admin()
);

DROP POLICY IF EXISTS "siswa_update_guru" ON public.siswa;
CREATE POLICY "siswa_update_guru" ON public.siswa
FOR UPDATE USING (
  public.is_guru_of_kelas(kelas_id) AND public.is_active_user()
) WITH CHECK (
  status <> 'aktif' OR NOT public.is_siswa_nonaktif(id)
);

DROP POLICY IF EXISTS "siswa_delete_guru" ON public.siswa;
CREATE POLICY "siswa_delete_guru" ON public.siswa
FOR DELETE USING (
  (public.is_guru_of_kelas(kelas_id) AND public.is_active_user()) OR public.is_admin()
);

DROP POLICY IF EXISTS "siswa_update_admin" ON public.siswa;
CREATE POLICY "siswa_update_admin" ON public.siswa
FOR UPDATE USING (public.is_admin());

-- 6. Policy: MODUL
CREATE POLICY "modul_select" ON public.modul
FOR SELECT USING (
  (guru_id = auth.uid() AND public.is_active_user()) OR public.is_admin()
);

CREATE POLICY "modul_insert_guru" ON public.modul
FOR INSERT WITH CHECK (
  guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()
);

CREATE POLICY "modul_update_guru" ON public.modul
FOR UPDATE USING (
  guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()
);

CREATE POLICY "modul_delete_guru" ON public.modul
FOR DELETE USING (
  guru_id = auth.uid() AND public.auth_role() = 'guru' AND public.is_active_user()
);

-- 7. Policy: SOAL
-- Siswa DILARANG membaca tabel soal secara langsung (kunci & rubrik terlindungi)
CREATE POLICY "soal_guru_admin" ON public.soal
FOR ALL USING (
  modul_id IN (SELECT id FROM public.modul WHERE guru_id = auth.uid() AND public.is_active_user()) OR
  public.is_admin()
);

-- 8. Policy: PAKET ASESMEN & PAKET SOAL
CREATE POLICY "paket_asesmen_all" ON public.paket_asesmen
FOR ALL USING (
  (guru_id = auth.uid() AND public.is_active_user()) OR public.is_admin()
);

CREATE POLICY "paket_soal_all" ON public.paket_soal
FOR ALL USING (
  paket_id IN (SELECT id FROM public.paket_asesmen WHERE guru_id = auth.uid() AND public.is_active_user()) OR
  public.is_admin()
);

-- 9. Policy: PENERBITAN
-- Guru & Admin akses penuh/baca; Siswa membaca jika untuk kelasnya & berstatus 'terbit' & guru aktif
CREATE POLICY "penerbitan_select_guru_admin" ON public.penerbitan
FOR SELECT USING (
  kelas_id IN (SELECT id FROM public.kelas WHERE guru_id = auth.uid() AND public.is_active_user()) OR
  public.is_admin()
);

CREATE POLICY "penerbitan_select_siswa" ON public.penerbitan
FOR SELECT USING (
  kelas_id IN (SELECT kelas_id FROM public.siswa WHERE auth_user_id = auth.uid()) AND
  status = 'terbit' AND
  EXISTS (
    SELECT 1 FROM public.kelas k
    JOIN public.profiles p ON p.id = k.guru_id
    WHERE k.id = penerbitan.kelas_id AND p.status = 'aktif'
  ) AND
  public.is_active_user()
);

CREATE POLICY "penerbitan_write_guru" ON public.penerbitan
FOR ALL USING (
  kelas_id IN (SELECT id FROM public.kelas WHERE guru_id = auth.uid() AND public.is_active_user())
);

-- 10. Policy: PENGERJAAN
-- Siswa hanya membaca dan update draf miliknya; setelah kirim hanya read-only
CREATE POLICY "pengerjaan_select_siswa" ON public.pengerjaan
FOR SELECT USING (
  siswa_id = public.auth_siswa_id() AND public.is_active_user()
);

CREATE POLICY "pengerjaan_update_siswa_draf" ON public.pengerjaan
FOR UPDATE USING (
  siswa_id = public.auth_siswa_id() AND status = 'draf' AND public.is_active_user()
) WITH CHECK (
  siswa_id = public.auth_siswa_id() AND public.is_active_user()
);

CREATE POLICY "pengerjaan_select_guru_admin" ON public.pengerjaan
FOR SELECT USING (
  penerbitan_id IN (
    SELECT id FROM public.penerbitan WHERE kelas_id IN (
      SELECT id FROM public.kelas WHERE guru_id = auth.uid() AND public.is_active_user()
    )
  ) OR public.is_admin()
);

CREATE POLICY "pengerjaan_update_guru" ON public.pengerjaan
FOR UPDATE USING (
  penerbitan_id IN (
    SELECT id FROM public.penerbitan WHERE kelas_id IN (
      SELECT id FROM public.kelas WHERE guru_id = auth.uid() AND public.is_active_user()
    )
  )
);

-- 11. Policy: PENILAIAN
CREATE POLICY "penilaian_select_siswa" ON public.penilaian
FOR SELECT USING (
  pengerjaan_id IN (SELECT id FROM public.pengerjaan WHERE siswa_id = public.auth_siswa_id()) AND
  public.is_active_user()
);

CREATE POLICY "penilaian_write_guru" ON public.penilaian
FOR ALL USING (
  pengerjaan_id IN (
    SELECT id FROM public.pengerjaan WHERE penerbitan_id IN (
      SELECT id FROM public.penerbitan WHERE kelas_id IN (
        SELECT id FROM public.kelas WHERE guru_id = auth.uid() AND public.is_active_user()
      )
    )
  )
);

CREATE POLICY "penilaian_select_admin" ON public.penilaian
FOR SELECT USING (public.is_admin());

-- 12. Policy: LOG AKTIVITAS
CREATE POLICY "log_insert_all_active" ON public.log_aktivitas
FOR INSERT WITH CHECK (true);

CREATE POLICY "log_select_admin_only" ON public.log_aktivitas
FOR SELECT USING (public.is_admin());

-- 13. Policy: PERCOBAAN LOGIN (Hanya diakses internal Edge Function / RPC)
CREATE POLICY "percobaan_login_all" ON public.percobaan_login
FOR ALL USING (true);
