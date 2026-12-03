import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.8";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const BACKUP_TABLES = [
  "profiles",
  "kelas",
  "siswa",
  "modul",
  "soal",
  "paket_asesmen",
  "paket_soal",
  "penerbitan",
  "latihan",
  "pengerjaan",
  "penilaian",
  "log_aktivitas",
  "peristiwa_keamanan",
  "aturan_deteksi",
] as const;

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: "Konfigurasi server Supabase belum lengkap." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!jwt) {
      return new Response(
        JSON.stringify({ error: "Token otorisasi diperlukan." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 1. Verifikasi JWT & pastikan peran adalah admin aktif
    const supabaseAuth = createClient(supabaseUrl, anonKey || serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: userData, error: userErr } = await supabaseAuth.auth.getUser(jwt);
    if (userErr || !userData?.user) {
      return new Response(
        JSON.stringify({ error: "Sesi tidak valid atau telah berakhir." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: profile, error: profErr } = await supabaseAdmin
      .from("profiles")
      .select("id, nama, role, status")
      .eq("id", userData.user.id)
      .single();

    if (profErr || !profile || profile.role !== "admin" || profile.status !== "aktif") {
      return new Response(
        JSON.stringify({ error: "Akses ditolak. Hanya Administrator aktif yang diizinkan membuat cadangan." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Ekspor seluruh tabel secara aman menggunakan service_role di server
    const tables: Record<string, any[]> = {};
    const counts: Record<string, number> = {};

    for (const table of BACKUP_TABLES) {
      const { data, error } = await supabaseAdmin.from(table).select("*");
      if (!error && Array.isArray(data)) {
        tables[table] = data;
        counts[table] = data.length;
      } else {
        tables[table] = [];
        counts[table] = 0;
      }
    }

    const exportedAt = new Date().toISOString();

    await supabaseAdmin.from("log_aktivitas").insert({
      aktor_id: profile.id,
      aktor_nama: profile.nama,
      peran: "admin",
      aksi: "BACKUP_DIBUAT",
      target_id: "database",
      keterangan: `Admin ${profile.nama} mengunduh cadangan penuh platform (${Object.values(counts).reduce((a, b) => a + b, 0)} baris)`,
      metadata: { counts },
    });

    return new Response(
      JSON.stringify({
        success: true,
        meta: {
          version: "mathtrace-backup-v1",
          exportedAt,
          exportedBy: profile.nama,
          counts,
        },
        tables,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || "Gagal membuat cadangan database." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
