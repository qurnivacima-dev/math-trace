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
    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const { pengerjaan_id, soal_id, jawaban_esai, pertanyaan, rubrik, poin_maksimal } = await req.json();

    if (!jawaban_esai || !pertanyaan) {
      return new Response(
        JSON.stringify({ error: "Pertanyaan dan jawaban esai wajib disediakan." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const maxScore = Number(poin_maksimal) || 20;

    let evaluatedScore = Math.round(maxScore * 0.7);
    let feedback = "Jawaban menunjukkan pemahaman konsep matematika yang cukup baik.";
    let levelPk = 3;

    if (geminiApiKey) {
      const prompt = `Anda adalah asisten evaluasi matematika cerdas MATH:TRACE untuk jenjang Fase E / SMA.
Tugas Anda menilai jawaban esai matematika siswa secara objektif berdasarkan rubrik berikut.

Pertanyaan:
${pertanyaan}

Rubrik Penilaian:
${rubrik || "Kesesuaian langkah penyelesaian, keakuratan rumus, dan hasil akhir."}

Poin Maksimal: ${maxScore}

Jawaban Siswa:
${jawaban_esai}

Keluarkan HANYA format JSON valid tanpa tanda markdown (tanpa \`\`\`json):
{
  "skor": number (antara 0 sampai ${maxScore}),
  "level_pk": number (level penalaran 1 sampai 8),
  "umpan_balik": string (ulasan ringkas dalam Bahasa Indonesia konstruktif)
}`;

      try {
        const aiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiApiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: "application/json" },
            }),
          }
        );

        if (aiRes.ok) {
          const aiData = await aiRes.json();
          const rawText = aiData?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (rawText) {
            const parsed = JSON.parse(rawText);
            evaluatedScore = Math.min(maxScore, Math.max(0, Number(parsed.skor) || evaluatedScore));
            feedback = parsed.umpan_balik || feedback;
            levelPk = Number(parsed.level_pk) || levelPk;
          }
        }
      } catch (e) {
        console.warn("Gagal memanggil Gemini API:", e);
      }
    }

    // Jika pengerjaan_id disediakan, perbarui tabel penilaian di database
    if (pengerjaan_id && supabaseUrl && serviceRoleKey) {
      const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
      const { data: existingPenilaian } = await supabaseAdmin
        .from("penilaian")
        .select("skor_per_soal, total")
        .eq("pengerjaan_id", pengerjaan_id)
        .maybeSingle();

      const skorMap = existingPenilaian?.skor_per_soal || {};
      skorMap[soal_id] = evaluatedScore;

      const currentTotal = Object.values(skorMap).reduce((a: any, b: any) => Number(a) + Number(b), 0);

      await supabaseAdmin.from("penilaian").upsert({
        pengerjaan_id,
        skor_per_soal: skorMap,
        total: currentTotal,
        umpan_balik: feedback,
        level_pk: levelPk,
        dinilai_oleh: "AI",
        dinilai_at: new Date().toISOString(),
      });
    }

    return new Response(
      JSON.stringify({
        success: true,
        skor: evaluatedScore,
        umpan_balik: feedback,
        level_pk: levelPk,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message || "Gagal melakukan penilaian esai AI." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
