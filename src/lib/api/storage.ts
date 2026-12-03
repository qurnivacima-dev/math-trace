import { supabase, BUCKET_LAMPIRAN, BUCKET_SOAL_GAMBAR, BUCKET_BUKTI_GURU, BUCKET_LANGKAH_SISWA } from '../supabase';
import { MAX_UPLOAD_SIZE_BYTES, validateFileMeta } from '../fileValidation';

/**
 * Storage Helpers untuk MATH:TRACE
 * Mendukung bucket utama:
 * - lampiran (Public Read/Write untuk JPG/PNG/WebP/PDF/Word soal & jawaban siswa)
 * Serta bucket legacy:
 * 1. soal-gambar
 * 2. bukti-guru
 * 3. langkah-siswa
 */

function sanitizeSegment(input: string, fallback = 'file'): string {
  const cleaned = input
    .trim()
    .replace(/\.\.+/g, '_')
    .replace(/[\\/]+/g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function getExtensionFromMimeOrName(mime?: string, name?: string): string {
  if (name && name.includes('.')) {
    const ext = sanitizeSegment(name.split('.').pop() || '').toLowerCase();
    if (ext && ['jpg', 'jpeg', 'png', 'webp', 'pdf', 'doc', 'docx'].includes(ext)) {
      return ext;
    }
  }
  const m = (mime || '').toLowerCase();
  if (m === 'application/pdf') return 'pdf';
  if (m === 'image/png') return 'png';
  if (m === 'image/webp') return 'webp';
  if (m === 'application/msword') return 'doc';
  if (m === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return 'docx';
  return 'jpg';
}

export interface LampiranUploadResult {
  ok: boolean;
  url?: string;
  path?: string;
  fileName?: string;
  fileType?: string;
  fileSize?: number;
  error?: string;
}

export async function uploadLampiranFile(
  file: File | Blob,
  options?: {
    folder?: string;
    fileName?: string;
    mimeType?: string;
    allowWord?: boolean;
  }
): Promise<LampiranUploadResult> {
  try {
    const rawName = options?.fileName || (file instanceof File ? file.name : '') || `lampiran_${Date.now()}.jpg`;
    const rawMime = options?.mimeType || file.type || '';
    const allowedCategories = options?.allowWord
      ? (['image', 'pdf', 'word'] as const)
      : (['image', 'pdf'] as const);

    let resolvedMime = rawMime;
    if (file instanceof File) {
      const check = validateFileMeta(file, [...allowedCategories], MAX_UPLOAD_SIZE_BYTES);
      if (!check.ok) {
        return { ok: false, error: check.error || 'File tidak valid.' };
      }
      resolvedMime = check.resolvedMime || rawMime;
    } else {
      if (file.size <= 0) {
        return { ok: false, error: 'File kosong.' };
      }
      if (file.size > MAX_UPLOAD_SIZE_BYTES) {
        return { ok: false, error: 'Ukuran file melebihi batas maksimal 5 MB.' };
      }
      if (!resolvedMime) {
        const ext = getExtensionFromMimeOrName('', rawName);
        resolvedMime = ext === 'pdf' ? 'application/pdf' : ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      }
    }

    const folder = sanitizeSegment(options?.folder || 'umum', 'umum');
    const ext = getExtensionFromMimeOrName(resolvedMime, rawName);
    const baseName = sanitizeSegment(rawName.replace(/\.[^.]+$/, ''), 'lampiran').slice(0, 48);
    const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const storagePath = `${folder}/${baseName}_${uniqueSuffix}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from(BUCKET_LAMPIRAN)
      .upload(storagePath, file, {
        cacheControl: '3600',
        upsert: true,
        contentType: resolvedMime,
      });

    if (uploadErr) {
      return {
        ok: false,
        error: uploadErr.message || 'Gagal mengunggah lampiran ke Supabase Storage.',
      };
    }

    const { data } = supabase.storage.from(BUCKET_LAMPIRAN).getPublicUrl(storagePath);
    if (!data?.publicUrl) {
      return { ok: false, error: 'URL publik lampiran tidak tersedia.' };
    }

    return {
      ok: true,
      url: data.publicUrl,
      path: storagePath,
      fileName: rawName,
      fileType: resolvedMime,
      fileSize: file.size,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Terjadi kesalahan saat mengunggah lampiran.',
    };
  }
}

export async function uploadDataUrlToLampiran(
  dataUrl: string,
  options?: {
    folder?: string;
    fileName?: string;
    allowWord?: boolean;
  }
): Promise<LampiranUploadResult> {
  try {
    if (!dataUrl || !dataUrl.startsWith('data:')) {
      return { ok: false, error: 'Bukan data URL yang valid.' };
    }
    const resp = await fetch(dataUrl);
    const blob = await resp.blob();
    return await uploadLampiranFile(blob, {
      folder: options?.folder,
      fileName: options?.fileName,
      mimeType: blob.type,
      allowWord: options?.allowWord,
    });
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Gagal mengonversi file untuk diunggah ke Storage.',
    };
  }
}

export async function deleteLampiranFile(storagePath?: string | null): Promise<void> {
  if (!storagePath || storagePath.startsWith('http') || storagePath.startsWith('data:')) return;
  try {
    await supabase.storage.from(BUCKET_LAMPIRAN).remove([storagePath]);
  } catch {
    // Ignore storage cleanup error gracefully
  }
}

export async function uploadSoalGambar(
  file: File | Blob,
  fileName: string
): Promise<{ url: string | null; path: string | null; error: Error | null }> {
  try {
    const ext = fileName.split('.').pop() || 'png';
    const cleanPath = `soal_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from(BUCKET_SOAL_GAMBAR)
      .upload(cleanPath, file, {
        cacheControl: '3600',
        upsert: true,
      });

    if (uploadErr) {
      return { url: null, path: null, error: uploadErr };
    }

    const { data } = supabase.storage.from(BUCKET_SOAL_GAMBAR).getPublicUrl(cleanPath);
    return { url: data.publicUrl, path: cleanPath, error: null };
  } catch (err: any) {
    return { url: null, path: null, error: err };
  }
}

export async function uploadBuktiGuru(
  file: File | Blob,
  username: string
): Promise<{ path: string | null; error: Error | null }> {
  try {
    const cleanPath = `verifikasi_${username}_${Date.now()}`;
    const { error } = await supabase.storage
      .from(BUCKET_BUKTI_GURU)
      .upload(cleanPath, file, { upsert: true });

    if (error) return { path: null, error };
    return { path: cleanPath, error: null };
  } catch (err: any) {
    return { path: null, error: err };
  }
}

export async function getSignedBuktiUrl(path: string, expiresIn = 3600): Promise<string | null> {
  try {
    const { data, error } = await supabase.storage
      .from(BUCKET_BUKTI_GURU)
      .createSignedUrl(path, expiresIn);
    if (error) return null;
    return data?.signedUrl || null;
  } catch {
    return null;
  }
}

export async function uploadLangkahSiswa(
  file: File | Blob,
  pengerjaanId: string,
  soalId: string
): Promise<{ path: string | null; signedUrl: string | null; error: Error | null }> {
  try {
    const cleanPath = `jawaban_${pengerjaanId}_${soalId}_${Date.now()}.jpg`;
    const { error: uploadErr } = await supabase.storage
      .from(BUCKET_LANGKAH_SISWA)
      .upload(cleanPath, file, { upsert: true });

    if (uploadErr) return { path: null, signedUrl: null, error: uploadErr };

    const { data } = await supabase.storage
      .from(BUCKET_LANGKAH_SISWA)
      .createSignedUrl(cleanPath, 7200);

    return { path: cleanPath, signedUrl: data?.signedUrl || null, error: null };
  } catch (err: any) {
    return { path: null, signedUrl: null, error: err };
  }
}
