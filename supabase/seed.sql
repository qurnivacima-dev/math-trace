-- =============================================================================
-- SEED DATA: MATH:TRACE
-- Skrip Inisialisasi Data Awal (Admin, Guru, Kelas, Siswa, Modul, Soal, Ujian)
-- =============================================================================

-- Catatan Keamanan:
-- Di Supabase produksi, akun Auth (auth.users) dibuat via Auth API / Dashboard.
-- Skrip ini menyediakan data benih terstruktur untuk lingkungan pengembangan / testing.

DO $$
DECLARE
  v_admin_id UUID := '00000000-0000-0000-0000-000000000001'::uuid;
  v_guru1_id UUID := '00000000-0000-0000-0000-000000000002'::uuid;
  v_guru2_id UUID := '00000000-0000-0000-0000-000000000003'::uuid;
  v_guru3_id UUID := '00000000-0000-0000-0000-000000000004'::uuid;
  
  v_kelas_id UUID := '11111111-1111-1111-1111-111111111111'::uuid;
  v_modul_id UUID := '22222222-2222-2222-2222-222222222222'::uuid;
  v_paket_id UUID := '33333333-3333-3333-3333-333333333333'::uuid;
  v_penerbitan_id UUID := '44444444-4444-4444-4444-444444444444'::uuid;

  v_soal1_id UUID := '55555555-5555-5555-5555-555555555001'::uuid;
  v_soal2_id UUID := '55555555-5555-5555-5555-555555555002'::uuid;
  v_soal3_id UUID := '55555555-5555-5555-5555-555555555003'::uuid;
  v_soal4_id UUID := '55555555-5555-5555-5555-555555555004'::uuid;

  v_siswa1_id UUID := '66666666-6666-6666-6666-666666666001'::uuid;
  v_siswa2_id UUID := '66666666-6666-6666-6666-666666666002'::uuid;
  v_siswa3_id UUID := '66666666-6666-6666-6666-666666666003'::uuid;
  v_siswa4_id UUID := '66666666-6666-6666-6666-666666666004'::uuid;
BEGIN

  -- 1. Buat Mock User di auth.users jika belum ada (hanya jika auth schema aktif)
  BEGIN
    INSERT INTO auth.users (id, instance_id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, role, aud)
    VALUES
      (v_admin_id, '00000000-0000-0000-0000-000000000000', 'admin@mathtrace.edu', crypt('admin123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{"nama":"Administrator Utama","username":"admin"}', now(), now(), 'authenticated', 'authenticated'),
      (v_guru1_id, '00000000-0000-0000-0000-000000000000', 'guru1@mathtrace.edu', crypt('guru123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{"nama":"Dra. Sri Wahyuni, M.Pd.","username":"guru1","sekolah":"SMAN 1 Teladan","nip_nuptk":"197805122003122001"}', now(), now(), 'authenticated', 'authenticated'),
      (v_guru2_id, '00000000-0000-0000-0000-000000000000', 'bambang@mathtrace.edu', crypt('guru123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{"nama":"Bambang Sutrisno, S.Pd.","username":"bambang","sekolah":"SMA Negeri 3","nip_nuptk":"198501102010011012"}', now(), now(), 'authenticated', 'authenticated'),
      (v_guru3_id, '00000000-0000-0000-0000-000000000000', 'anita@mathtrace.edu', crypt('guru123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{"nama":"Anita Kusuma, S.Si.","username":"anita","sekolah":"SMA Kusuma Bangsa","nip_nuptk":"199203152019032018"}', now(), now(), 'authenticated', 'authenticated')
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    -- Lewati jika auth.users dikelola di lingkungan cloud terkunci
    NULL;
  END;

  -- 2. Data Profil Pengguna (profiles)
  INSERT INTO public.profiles (id, role, nama, email, username, sekolah, nip_nuptk, status, alasan_status, created_at)
  VALUES
    (v_admin_id, 'admin', 'Administrator Utama', 'admin@mathtrace.edu', 'admin', 'Kementerian Pendidikan / Dinas', '197001011995011001', 'aktif', NULL, now()),
    (v_guru1_id, 'guru', 'Dra. Sri Wahyuni, M.Pd.', 'guru1@mathtrace.edu', 'guru1', 'SMAN 1 Teladan', '197805122003122001', 'aktif', NULL, now()),
    (v_guru2_id, 'guru', 'Bambang Sutrisno, S.Pd.', 'bambang@mathtrace.edu', 'bambang', 'SMA Negeri 3', '198501102010011012', 'menunggu', NULL, now()),
    (v_guru3_id, 'guru', 'Anita Kusuma, S.Si.', 'anita@mathtrace.edu', 'anita', 'SMA Kusuma Bangsa', '199203152019032018', 'menunggu', NULL, now())
  ON CONFLICT (id) DO UPDATE SET
    role = EXCLUDED.role,
    nama = EXCLUDED.nama,
    username = EXCLUDED.username,
    status = EXCLUDED.status;

  -- 3. Kelas Uji Coba: X-A (Kode: MT-7K9P)
  INSERT INTO public.kelas (id, nama, tingkat, guru_id, kode_kelas, pendaftaran_dibuka, created_at)
  VALUES (v_kelas_id, 'Fase E-1 / Kelas X-A', 'Fase E / Kelas X', v_guru1_id, 'MT-7K9P', true, now())
  ON CONFLICT (id) DO UPDATE SET
    nama = EXCLUDED.nama,
    kode_kelas = EXCLUDED.kode_kelas,
    pendaftaran_dibuka = EXCLUDED.pendaftaran_dibuka;

  -- 4. Siswa di Kelas X-A (Default PIN 1234 untuk login pertama / verifikasi)
  INSERT INTO public.siswa (id, nama, kelas_id, pin_hash, status, created_at)
  VALUES
    (v_siswa1_id, 'Aulia Septyana Putri', v_kelas_id, crypt('1234', gen_salt('bf', 8)), 'aktif', now()),
    (v_siswa2_id, 'Budi Pratama Wijaya', v_kelas_id, crypt('1234', gen_salt('bf', 8)), 'aktif', now()),
    (v_siswa3_id, 'Citra Dewi Anggraini', v_kelas_id, crypt('1234', gen_salt('bf', 8)), 'aktif', now()),
    (v_siswa4_id, 'Dimas Anggara', v_kelas_id, NULL, 'aktif', now()) -- Belum set PIN (uji coba registrasi PIN pertama)
  ON CONFLICT (id) DO UPDATE SET
    nama = EXCLUDED.nama,
    pin_hash = EXCLUDED.pin_hash,
    status = EXCLUDED.status;

  -- 5. Modul Materi: Trigonometri Dasar (Fase E)
  INSERT INTO public.modul (id, guru_id, judul, kelas, topik, deskripsi, created_at, updated_at)
  VALUES (
    v_modul_id,
    v_guru1_id,
    'Trigonometri Dasar',
    'Fase E / Kelas X',
    'Perbandingan Trigonometri Segitiga Siku-Siku',
    'Modul asesmen diagnostik dan formatif kemampuan representasi matematis trigonometri.',
    now(),
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    judul = EXCLUDED.judul,
    topik = EXCLUDED.topik;

  -- 6. Butir Soal Diagnostik
  -- Soal 1: Pilihan Ganda (Tinggi Menara - Tangen)
  INSERT INTO public.soal (id, modul_id, tipe, level_pk, topik, pertanyaan, rubrik, opsi, jawaban_benar, kesulitan, poin, urutan)
  VALUES (
    v_soal1_id,
    v_modul_id,
    'mc',
    2,
    'Perbandingan Tangen',
    'Seorang pengamat berdiri sejauh 20 meter dari kaki sebuah tiang bendera. Jika sudut elevasi dari mata pengamat (tinggi mata diabaikan) ke puncak tiang adalah 45^\circ, berapakah tinggi tiang bendera tersebut?',
    'Siswa menggunakan relasi \tan(45^\circ) = \frac{\text{tinggi}}{20} \implies \text{tinggi} = 20 \times 1 = 20\text{ m}.',
    '["10 meter", "15 meter", "20 meter", "20\\sqrt{3} meter", "40 meter"]'::jsonb,
    '2'::jsonb,
    'Sedang',
    25,
    1
  ) ON CONFLICT (id) DO NOTHING;

  -- Soal 2: Pilihan Ganda (Sinus Sudut Istimewa)
  INSERT INTO public.soal (id, modul_id, tipe, level_pk, topik, pertanyaan, rubrik, opsi, jawaban_benar, kesulitan, poin, urutan)
  VALUES (
    v_soal2_id,
    v_modul_id,
    'mc',
    1,
    'Nilai Sudut Istimewa',
    'Nilai eksak dari \sin(30^\circ) + \cos(60^\circ) adalah ...',
    '\sin(30^\circ) = \frac{1}{2}, \cos(60^\circ) = \frac{1}{2}. Maka \frac{1}{2} + \frac{1}{2} = 1.',
    '["0", "\\frac{1}{2}", "1", "\\sqrt{3}", "2"]'::jsonb,
    '2'::jsonb,
    'Mudah',
    25,
    2
  ) ON CONFLICT (id) DO NOTHING;

  -- Soal 3: Benar / Salah (Identitas Pythagoras)
  INSERT INTO public.soal (id, modul_id, tipe, level_pk, topik, pertanyaan, rubrik, opsi, jawaban_benar, kesulitan, poin, urutan)
  VALUES (
    v_soal3_id,
    v_modul_id,
    'true_false',
    3,
    'Identitas Trigonometri',
    'Untuk setiap sudut lancip \alpha, berlaku identitas \sin^2(\alpha) + \cos^2(\alpha) = 1.',
    'Identitas trigonometri Pythagoras selalu bernilai benar untuk sembarang sudut real.',
    '["Benar", "Salah"]'::jsonb,
    '0'::jsonb,
    'Mudah',
    20,
    3
  ) ON CONFLICT (id) DO NOTHING;

  -- Soal 4: Soal Esai Pemecahan Masalah
  INSERT INTO public.soal (id, modul_id, tipe, level_pk, topik, pertanyaan, rubrik, opsi, jawaban_benar, kesulitan, poin, urutan)
  VALUES (
    v_soal4_id,
    v_modul_id,
    'essay',
    4,
    'Aplikasi Trigonometri',
    'Sebuah tangga disandarkan pada dinding dengan sudut kemiringan 60^\circ terhadap tanah. Panjang tangga adalah 6 meter. Jelaskan langkah-langkah untuk menentukan jarak ujung bawah tangga ke dinding dan tinggi dinding yang dicapai ujung tangga!',
    'Rubrik Penilaian: (1) Menuliskan perbandingan cosinus untuk jarak bawah: \cos(60^\circ) = x / 6 \implies x = 3 m [15 poin]. (2) Menuliskan perbandingan sinus untuk tinggi: \sin(60^\circ) = y / 6 \implies y = 3\sqrt{3} m [15 poin].',
    '[]'::jsonb,
    null,
    'Sulit',
    30,
    4
  ) ON CONFLICT (id) DO NOTHING;

  -- 7. Paket Asesmen
  INSERT INTO public.paket_asesmen (id, guru_id, judul, topik, deskripsi, created_at)
  VALUES (
    v_paket_id,
    v_guru1_id,
    'Paket Ujian Formatif Trigonometri 01',
    'Trigonometri Fase E',
    'Asesmen komprehensif 4 butir soal trigonometri dasar mencakup pemahaman konsep dan penalaran.',
    now()
  ) ON CONFLICT (id) DO NOTHING;

  -- Relasikan Soal ke Paket
  INSERT INTO public.paket_soal (paket_id, soal_id, urutan)
  VALUES
    (v_paket_id, v_soal1_id, 1),
    (v_paket_id, v_soal2_id, 2),
    (v_paket_id, v_soal3_id, 3),
    (v_paket_id, v_soal4_id, 4)
  ON CONFLICT (paket_id, soal_id) DO NOTHING;

  -- 8. Terbitkan Ujian ke Kelas X-A
  INSERT INTO public.penerbitan (
    id,
    paket_id,
    kelas_id,
    mulai,
    selesai,
    durasi_menit,
    tampilkan_pembahasan,
    status,
    created_at
  ) VALUES (
    v_penerbitan_id,
    v_paket_id,
    v_kelas_id,
    now() - interval '1 hour',
    now() + interval '7 days',
    60,
    true,
    'terbit',
    now()
  ) ON CONFLICT (id) DO NOTHING;

END $$;
