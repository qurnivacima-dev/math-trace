import { createClient, SupabaseClient } from '@supabase/supabase-js';

const envUrl = typeof import.meta !== 'undefined' ? (import.meta as any).env?.VITE_SUPABASE_URL : undefined;
const envKey = typeof import.meta !== 'undefined' ? (import.meta as any).env?.VITE_SUPABASE_ANON_KEY : undefined;

export const SUPABASE_URL = envUrl || 'https://vsekanmvnnywzdoyvpsm.supabase.co';
export const SUPABASE_ANON_KEY = envKey || 'sb_publishable_qyDlRsPRDtgdSKL10_GDqA_9nBDXP5F';

export const supabaseUrl = SUPABASE_URL;

export const supabaseAnonKey = SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

// Storage bucket names
export const BUCKET_LAMPIRAN = 'lampiran';
export const BUCKET_SOAL_GAMBAR = 'soal-gambar';
export const BUCKET_BUKTI_GURU = 'bukti-guru';
export const BUCKET_LANGKAH_SISWA = 'langkah-siswa';

// Initialize Supabase Client
export const supabase: SupabaseClient = createClient(
  supabaseUrl,
  supabaseAnonKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

export const supabaseClient = supabase;

// Expose to window for CDN / console compatibility as requested
if (typeof window !== 'undefined') {
  (window as any).SUPABASE_URL = supabaseUrl;
  (window as any).SUPABASE_ANON_KEY = supabaseAnonKey;
  (window as any).supabaseClient = supabaseClient;
}

let hasWarnedMissingSchema = false;

export function isSchemaMissingError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42883' ||
    code === '42703' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    code === 'PGRST202' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

export function isPermissionDeniedError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return code === '42501' || msg.includes('permission denied');
}

export function logSupabaseApiError(context: string, err: any): void {
  if (!err) return;
  if (isSchemaMissingError(err) || isPermissionDeniedError(err)) {
    if (!hasWarnedMissingSchema) {
      hasWarnedMissingSchema = true;
      console.warn(
        `[Supabase] ${context}: Skema atau izin tabel Supabase belum dikonfigurasi. Pastikan telah menjalankan script SQL grant di Supabase SQL Editor.`
      );
    }
    return;
  }
  console.error(context, err.message || err);
}
