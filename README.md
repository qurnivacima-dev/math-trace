# MATH:TRACE — Panduan Integrasi Supabase & Deployment

Aplikasi **MATH:TRACE** (Evaluasi Matematika Cerdas Fase E / Kelas X) menggunakan **Supabase** sebagai fondasi backend untuk:
1. **Autentikasi Multi-Peran**: Admin, Guru, dan Siswa.
2. **Database Relasional & RLS**: 12 tabel dengan Row Level Security aktif di seluruh tabel.
3. **Storage**: Bucket berkas gambar butir soal, bukti sertifikasi guru, dan pengerjaan langkah siswa.
4. **Edge Functions**: Alur login siswa via kode kelas & PIN, pendaftaran mandiri, serta evaluasi esai berbasis AI.
5. **Realtime Synchronization**: Sinkronisasi data ujian, pengerjaan, nilai, dan akun secara langsung.

---

## 1. Urutan Migrasi Database (SQL Editor Supabase)

Jalankan berkas migrasi berikut secara berurutan di SQL Editor proyek Supabase Anda:

1. **`supabase/migrations/20261125000000_mathtrace_schema.sql`**
   - Mendefinisikan tipe enum: `role_type`, `status_akun`, `status_penerbitan`, `status_pengerjaan`.
   - Membuat fungsi pembuat kode kelas unik `generate_kode_kelas()` format `MT-XXXX`.
   - Membuat tabel: `profiles`, `kelas`, `siswa`, `modul`, `soal`, `paket_asesmen`, `paket_soal`, `penerbitan`, `pengerjaan`, `penilaian`, `log_aktivitas`, `percobaan_login`.
   - Indeks foreign key & performa query, serta trigger `handle_new_user` pada `auth.users`.

2. **`supabase/migrations/20261125000001_mathtrace_rls.sql`**
   - Mengaktifkan Row Level Security (RLS) di ke-12 tabel.
   - Mendefinisikan fungsi pembantu keamanan: `auth_role()`, `auth_status()`, `is_admin()`, `is_active_user()`, `auth_siswa_id()`.
   - Mengisolasi hak akses siswa agar tidak dapat membaca tabel `soal` secara langsung (mencegah kebocoran rubrik dan kunci jawaban).

3. **`supabase/migrations/20261125000002_mathtrace_rpcs.sql`**
   - Stored Procedure `get_email_by_username(p_username)`: Memungkinkan login dengan "Nama Pengguna".
   - `cek_kode_kelas(p_kode)`: Validasi publik kode kelas untuk siswa.
   - `mulai_pengerjaan(p_penerbitan_id)`: Memulai ujian dengan `snapshot_soal` yang telah dibersihkan dari rubrik dan kunci jawaban.
   - `kirim_pengerjaan(p_pengerjaan_id, p_jawaban)`: Mengumpulkan jawaban dan menilai pilihan ganda otomatis di sisi server dengan validasi tenggat waktu.
   - `buat_ulang_kode_kelas(p_kelas_id)`: Regenerasi kode kelas acak baru oleh guru.
   - `admin_verifikasi_guru(p_guru_id)` & `admin_tolak_guru(p_guru_id, p_alasan)`: Verifikasi persetujuan akun pendidik baru.
   - `admin_set_status(p_user_id, p_status, p_alasan)`: Pengendalian status aktif/nonaktif akun secara langsung.
   - `reset_pin_siswa(p_siswa_id)`: Reset PIN siswa oleh guru atau admin.
   - `siswa_login_rpc(p_kode, p_siswa_id, p_pin)`: Prosedur verifikasi PIN & kode kelas fallback.

4. **`supabase/seed.sql`** (Opsional untuk lingkungan lokal / testing)
   - Mengisi akun admin awal, contoh akun guru aktif dan guru menunggu verifikasi, kelas X-A (`MT-7K9P`), daftar siswa, modul Trigonometri Dasar, butir soal, dan ujian terbit.

---

## 2. Cara Membuat Akun Admin Manual di Supabase

Admin **tidak dapat mendaftar melalui formulir publik**. Ikuti langkah berikut untuk membuat akun Administrator:

### Langkah A: Buat Pengguna di Menu Authentication
Buka **Supabase Dashboard** > **Authentication** > **Users** > Klik **Add User**:
- **Email**: `admin@mathtrace.edu`
- **Password**: Masukkan kata sandi aman (misal: `AdminMathTrace2026!`)
- Centang opsi **Auto Confirm User** (langsung aktif).

### Langkah B: Ubah Role Menjadi Admin lewat SQL Editor
Salin ID pengguna (UUID) dari tabel users atau gunakan query berikut:

```sql
-- Ganti email jika menggunakan alamat lain
UPDATE public.profiles
SET 
  role = 'admin',
  status = 'aktif',
  nama = 'Administrator Sistem',
  username = 'admin'
WHERE email = 'admin@mathtrace.edu';

-- Catat aktivitas di log keamanan
INSERT INTO public.log_aktivitas (aksi, target_id, keterangan)
VALUES ('SETUP_ADMIN', 'admin@mathtrace.edu', 'Inisialisasi akun Administrator utama');
```

---

## 3. Konfigurasi Storage Buckets

MATH:TRACE membutuhkan 3 Storage Bucket di Supabase Storage:

1. **`soal-gambar`**
   - **Public**: `true` (Gambar dapat dilihat oleh siswa saat mengerjakan soal).
   - **Policy**: Hanya pengguna dengan role `'guru'` dan status `'aktif'` yang dapat melakukan INSERT/UPDATE/DELETE.
2. **`bukti-guru`**
   - **Public**: `false` (Private).
   - **Policy**: Hanya Admin dan guru yang bersangkutan yang dapat membaca via Signed URL.
3. **`langkah-siswa`**
   - **Public**: `false` (Private).
   - **Policy**: Siswa pengunggah dan guru pemilik kelas dapat mengakses berkas coretan/langkah via Signed URL.

Query SQL cepat untuk menginisialisasi bucket:
```sql
INSERT INTO storage.buckets (id, name, public)
VALUES 
  ('soal-gambar', 'soal-gambar', true),
  ('bukti-guru', 'bukti-guru', false),
  ('langkah-siswa', 'langkah-siswa', false)
ON CONFLICT (id) DO NOTHING;
```

---

## 4. Deploy Supabase Edge Functions

Jalankan perintah berikut menggunakan Supabase CLI:

```bash
# 1. Login siswa via kode kelas & verifikasi hash PIN
supabase functions deploy siswa-login --no-verify-jwt

# 2. Pendaftaran mandiri siswa ("Namaku Belum Ada")
supabase functions deploy siswa-daftar-mandiri --no-verify-jwt

# 3. Penilaian otomatis esai berbasis AI & rubrik guru
supabase functions deploy nilai-esai-ai
```

### Konfigurasi Secrets Edge Functions
Pastikan secret berikut diatur pada Supabase:
```bash
supabase secrets set GEMINI_API_KEY="kunci-gemini-anda"
```

---

## 5. Variabel Lingkungan Klien (.env)

Hanya gunakan **Anon Key** pada frontend klien. Jangan pernah menaruh `service_role` key pada variabel `VITE_`:

```env
VITE_SUPABASE_URL="https://proyek-anda.supabase.co"
VITE_SUPABASE_ANON_KEY="anon-public-key-anda"
VITE_SUPABASE_PUBLISHABLE_KEY="anon-public-key-anda"
```

---

## 6. Fitur Keamanan Multi-Peran (RBAC)

- **Guru**:
  - Pendaftaran mandiri langsung berstatus `menunggu`.
  - Guru hanya dapat mengelola kelas, modul, paket soal, dan siswa miliknya sendiri.
  - Sesi otomatis diblokir seketika jika admin menonaktifkan akun guru (`is_active_user()`).
- **Siswa**:
  - Masuk tanpa kata sandi/email publik, hanya menggunakan **Kode Kelas** + **Nama** + **PIN**.
  - Soal yang diterima siswa melalui RPC telah dibersihkan secara aman dari rubrik, pembahasan, dan kunci jawaban.
  - Rate limiting otomatis: setelah 5 kali gagal memasukkan PIN, login terkunci selama 1 menit.
- **Admin**:
  - Akses audit menyeluruh, verifikasi/penolakan pendaftaran pendidik, pemantauan log aktivitas waktu nyata.
