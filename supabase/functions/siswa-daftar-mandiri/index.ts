import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.8";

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

    const { kode, nama } = await req.json();

    if (!kode || !nama || typeof nama !== "string" || !nama.trim()) {
      return new Response(
        JSON.stringify({ error: "Kode kelas dan nama lengkap siswa wajib diisi." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const cleanedKode = kode.trim().toUpperCase();
    const cleanedNama = nama.trim();

    // 1. Validasi keberadaan kelas
    const { data: kelasData, error: kelasError } = await supabaseAdmin
      .from("kelas")
      .select("id, nama, pendaftaran_dibuka, guru:guru_id(status)")
      .ilike("kode_kelas", cleanedKode)
      .maybeSingle();

    if (kelasError || !kelasData) {
      return new Response(
        JSON.stringify({ error: "Kode kelas tidak ditemukan. Mohon periksa kembali kode Anda." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!kelasData.pendaftaran_dibuka) {
      return new Response(
        JSON.stringify({ error: "Pendaftaran mandiri untuk kelas ini sedang ditutup oleh guru." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const guru = kelasData.guru as any;
    if (guru?.status !== "aktif") {
      return new Response(
        JSON.stringify({ error: "Guru pemilik kelas belum aktif atau sedang dinonaktifkan." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Cek apakah nama sudah pernah didaftarkan di kelas ini
    const { data: existingSiswa } = await supabaseAdmin
      .from("siswa")
      .select("id, status")
      .eq("kelas_id", kelasData.id)
      .ilike("nama", cleanedNama)
      .maybeSingle();

    if (existingSiswa) {
      if (existingSiswa.status === "menunggu") {
        return new Response(
          JSON.stringify({
            message: "Nama Anda sudah terdaftar dan sedang menunggu persetujuan guru kelas.",
            status: "menunggu",
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (existingSiswa.status === "aktif") {
        return new Response(
          JSON.stringify({
            message: "Nama Anda sudah terdaftar dan aktif di kelas ini. Silakan langsung memilih nama pada daftar siswa.",
            status: "aktif",
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // 3. Masukkan ke tabel siswa dengan status 'menunggu' (TIDAK menerbitkan sesi sebelum disetujui)
    const { data: insertedSiswa, error: insertError } = await supabaseAdmin
      .from("siswa")
      .insert({
        nama: cleanedNama,
        kelas_id: kelasData.id,
        status: "menunggu",
        pin_hash: null,
      })
      .select("id, nama, status")
      .single();

    if (insertError) {
      throw insertError;
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: "Pendaftaran mandiri berhasil diajukan! Silakan beritahukan kepada guru Anda untuk menyetujui akun Anda.",
        siswa: insertedSiswa,
      }),
      { status: 201, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || "Gagal memproses pendaftaran mandiri siswa." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
