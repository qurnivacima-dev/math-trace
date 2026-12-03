import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.8";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RESTORE_ORDER = [
  { table: "profiles", conflict: "id" },
  { table: "kelas", conflict: "id" },
  { table: "siswa", conflict: "id" },
  { table: "modul", conflict: "id" },
  { table: "soal", conflict: "id" },
  { table: "paket_asesmen", conflict: "id" },
  { table: "paket_soal", conflict: "paket_id,soal_id" },
  { table: "penerbitan", conflict: "id" },
  { table: "latihan", conflict: "id" },
  { table: "pengerjaan", conflict: "id" },
  { table: "penilaian", conflict: "pengerjaan_id" },
  { table: "aturan_deteksi", conflict: "id" },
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
        JSON.stringify({ error: "Akses ditolak. Hanya Administrator aktif yang dapat melakukan pemulihan data." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const body = await req.json();
    const tables = body?.tables;
    if (!tables || typeof tables !== "object") {
      return new Response(
        JSON.stringify({ error: "Format berkas cadangan tidak valid (properti tables tidak ditemukan)." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const restoredCounts: Record<string, number> = {};
    const errors: Array<{ table: string; message: string }> = [];

    for (const item of RESTORE_ORDER) {
      const rows = tables[item.table];
      if (!Array.isArray(rows) || rows.length === 0) {
        restoredCounts[item.table] = 0;
        continue;
      }

      const { error } = await supabaseAdmin
        .from(item.table)
        .upsert(rows, { onConflict: item.conflict });

      if (error) {
        errors.push({ table: item.table, message: error.message });
        restoredCounts[item.table] = 0;
      } else {
        restoredCounts[item.table] = rows.length;
      }
    }

    await supabaseAdmin.from("log_aktivitas").insert({
      aktor_id: profile.id,
      aktor_nama: profile.nama,
      peran: "admin",
      aksi: "RESTORE_DILAKUKAN",
      target_id: "database",
      keterangan: `Admin ${profile.nama} memulihkan cadangan data (${Object.values(restoredCounts).reduce((a, b) => a + b, 0)} baris)`,
      metadata: { restoredCounts, errors },
    });

    return new Response(
      JSON.stringify({
        success: errors.length === 0,
        restoredCounts,
        errors,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || "Gagal memulihkan cadangan database." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
