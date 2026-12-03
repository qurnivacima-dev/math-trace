export type AllowedFileCategory = 'pdf' | 'word' | 'image';

export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const CATEGORY_CONFIG: Record<
  AllowedFileCategory,
  { mimes: string[]; extensions: string[]; label: string }
> = {
  pdf: {
    mimes: ['application/pdf'],
    extensions: ['.pdf'],
    label: 'PDF (.pdf)',
  },
  word: {
    mimes: [
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    extensions: ['.doc', '.docx'],
    label: 'Word (.doc, .docx)',
  },
  image: {
    mimes: ['image/png', 'image/jpeg', 'image/webp'],
    extensions: ['.png', '.jpg', '.jpeg', '.webp'],
    label: 'Gambar (.png, .jpg, .jpeg, .webp)',
  },
};

export interface FileValidationResult {
  ok: boolean;
  error?: string;
  fileName?: string;
  fileType?: string;
  fileSize?: number;
  dataUrl?: string;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isImageFileType(mime?: string, name?: string): boolean {
  if (mime && mime.startsWith('image/')) return true;
  if (name) {
    const lower = name.toLowerCase();
    return ['.png', '.jpg', '.jpeg', '.webp'].some((ext) => lower.endsWith(ext));
  }
  return false;
}

export function isPdfFileType(mime?: string, name?: string): boolean {
  if (mime && mime.toLowerCase().includes('pdf')) return true;
  if (name && name.toLowerCase().endsWith('.pdf')) return true;
  return false;
}

export function isSafeFileUrl(url?: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return true;
  }
  return (
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/webp;base64,') ||
    trimmed.startsWith('data:application/pdf;base64,') ||
    trimmed.startsWith('data:application/msword;base64,') ||
    trimmed.startsWith('data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,')
  );
}

export function validateFileMeta(
  file: File,
  allowedCategories: AllowedFileCategory[],
  maxBytes: number = MAX_UPLOAD_SIZE_BYTES
): { ok: boolean; error?: string; resolvedMime?: string } {
  const fileNameLower = file.name.toLowerCase();
  const allowedExts = allowedCategories.flatMap((c) => CATEGORY_CONFIG[c].extensions);
  const allowedMimes = allowedCategories.flatMap((c) => CATEGORY_CONFIG[c].mimes);
  const labels = allowedCategories.map((c) => CATEGORY_CONFIG[c].label).join(', ');

  const extMatch = allowedExts.some((ext) => fileNameLower.endsWith(ext));
  const mimeMatch = !file.type || allowedMimes.includes(file.type);

  if (!extMatch || !mimeMatch) {
    return {
      ok: false,
      error: `Format file "${file.name}" tidak didukung. Format yang diizinkan: ${labels}.`,
    };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      error: 'File tidak boleh kosong.',
    };
  }

  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `Ukuran file melebihi batas maksimal ${formatFileSize(maxBytes)} (ukuran file Anda: ${formatFileSize(file.size)}).`,
    };
  }

  let resolvedMime = file.type;
  if (!resolvedMime) {
    if (fileNameLower.endsWith('.pdf')) resolvedMime = 'application/pdf';
    else if (fileNameLower.endsWith('.docx'))
      resolvedMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    else if (fileNameLower.endsWith('.doc')) resolvedMime = 'application/msword';
    else if (fileNameLower.endsWith('.png')) resolvedMime = 'image/png';
    else if (fileNameLower.endsWith('.webp')) resolvedMime = 'image/webp';
    else resolvedMime = 'image/jpeg';
  }

  return { ok: true, resolvedMime };
}

export function validateAndReadFile(
  file: File,
  allowedCategories: AllowedFileCategory[],
  maxBytes: number = MAX_UPLOAD_SIZE_BYTES
): Promise<FileValidationResult> {
  const check = validateFileMeta(file, allowedCategories, maxBytes);
  if (!check.ok) {
    return Promise.resolve({ ok: false, error: check.error });
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!isSafeFileUrl(result)) {
        resolve({
          ok: false,
          error: 'Konten file tidak valid atau tidak aman untuk diunggah.',
        });
        return;
      }
      resolve({
        ok: true,
        fileName: file.name,
        fileType: check.resolvedMime,
        fileSize: file.size,
        dataUrl: result,
      });
    };
    reader.onerror = () => {
      resolve({ ok: false, error: 'Gagal membaca file dari perangkat.' });
    };
    reader.readAsDataURL(file);
  });
}
