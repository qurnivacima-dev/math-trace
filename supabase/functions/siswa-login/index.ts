import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.8";
import * as bcrypt from "https://deno.land/x/bcrypt@v0.4.1/mod.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: "Konfigurasi server belum lengkap." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { kode, siswa_id, pin } = await req.json();

    if (!kode || !siswa_id || !pin) {
      return new Response(
        JSON.stringify({ error: "Kode kelas, identitas siswa, dan PIN wajib diisi." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const rateKey = `pin:${siswa_id}`;
    // 1. Cek rate limiting di tabel percobaan_login
    const { data: attempts } = await supabaseAdmin
      .from("percobaan_login")
      .select("jumlah, terkunci_sampai")
      .eq("kunci", rateKey)
      .maybeSingle();

    if (attempts?.terkunci_sampai && new Date(attempts.terkunci_sampai) > new Date()) {
      return new Response(
        JSON.stringify({
          error: "Terlalu banyak percobaan gagal. Akun dikunci sementara selama 1 menit demi keamanan.",
        }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Ambil data siswa & validasi relasi kelas dan guru
    const { data: siswaData, error: siswaError } = await supabaseAdmin
      .from("siswa")
      .select(`
        id,
        nama,
        kelas_id,
        auth_user_id,
        pin_hash,
        status,
        kelas:kelas_id (
          id,
          nama,
          kode_kelas,
          pendaftaran_dibuka,
          guru:guru_id (
            id,
            nama,
            status
          )
        )
      `)
      .eq("id", siswa_id)
      .single();

    if (siswaError || !siswaData) {
      return new Response(
        JSON.stringify({ error: "Data siswa tidak ditemukan." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const kelas = siswaData.kelas as any;
    if (!kelas || kelas.kode_kelas?.toUpperCase() !== kode.trim().toUpperCase()) {
      return new Response(
        JSON.stringify({ error: "Kode kelas tidak sesuai dengan data kelas Anda." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (kelas.guru?.status !== "aktif") {
      return new Response(
        JSON.stringify({ error: "Akun guru pemilik kelas belum aktif atau sedang dinonaktifkan." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (siswaData.status !== "aktif") {
      return new Response(
        JSON.stringify({ error: "Status siswa belum aktif. Silakan hubungi guru Anda." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 3. Verifikasi / Inisialisasi PIN
    if (!siswaData.pin_hash) {
      // Login pertama: buat hash PIN baru
      const hash = await bcrypt.hash(pin);
      await supabaseAdmin.from("siswa").update({ pin_hash: hash }).eq("id", siswa_id);
    } else {
      const isMatch = await bcrypt.compare(pin, siswaData.pin_hash);
      if (!isMatch) {
        // Catat kegagalan
        const nextCount = (attempts?.jumlah || 0) + 1;
        const lockTime = nextCount >= 5 ? new Date(Date.now() + 60000).toISOString() : null;

        await supabaseAdmin.from("percobaan_login").upsert({
          kunci: rateKey,
          jumlah: nextCount,
          terkunci_sampai: lockTime,
        });

        return new Response(
          JSON.stringify({ error: "PIN yang Anda masukkan tidak tepat." }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // Bersihkan catatan kegagalan jika login sukses
    await supabaseAdmin.from("percobaan_login").delete().eq("kunci", rateKey);

    // 4. Pastikan akun Auth internal sintetis tersedia untuk Siswa
    const syntheticEmail = `siswa-${siswa_id}@mathtrace.internal`;
    const syntheticPassword = `mt_student_${siswa_id.replace(/-/g, "").slice(0, 16)}!`;

    let authUserId = siswaData.auth_user_id;

    if (!authUserId) {
      // Cari apakah auth user sudah dibuat sebelumnya
      const { data: userList } = await supabaseAdmin.auth.admin.listUsers();
      const existingUser = userList?.users?.find((u: any) => u.email === syntheticEmail);

      if (existingUser) {
        authUserId = existingUser.id;
        await supabaseAdmin.auth.admin.updateUserById(authUserId, {
          password: syntheticPassword,
          user_metadata: { role: "siswa", siswa_id, nama: siswaData.nama },
        });
      } else {
        const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
          email: syntheticEmail,
          password: syntheticPassword,
          email_confirm: true,
          user_metadata: {
            role: "siswa",
            siswa_id,
            nama: siswaData.nama,
          },
        });

        if (createError || !newUser?.user) {
          throw new Error(createError?.message || "Gagal membuat sesi pengguna siswa.");
        }
        authUserId = newUser.user.id;
      }

      await supabaseAdmin.from("siswa").update({ auth_user_id: authUserId }).eq("id", siswa_id);
    }

    // 5. Terbitkan Token Sesi via signInWithPassword
    const { data: sessionData, error: sessionError } = await supabaseAdmin.auth.signInWithPassword({
      email: syntheticEmail,
      password: syntheticPassword,
    });

    if (sessionError || !sessionData.session) {
      throw new Error(sessionError?.message || "Gagal menghasilkan token autentikasi siswa.");
    }

    return new Response(
      JSON.stringify({
        session: sessionData.session,
        siswa: {
          id: siswaData.id,
          nama: siswaData.nama,
          kelas_id: siswaData.kelas_id,
          nama_kelas: kelas.nama,
          tingkat: kelas.tingkat,
          nama_guru: kelas.guru?.nama,
        },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || "Terjadi kesalahan internal pada login siswa." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
