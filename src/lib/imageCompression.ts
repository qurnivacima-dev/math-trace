import { Question, QuestionImage, QuestionType, TopicCase } from '../types';

const STORAGE_CUSTOM_MODULES = 'mathtrace_custom_modules_v1';
const STORAGE_QUESTION_EXTRAS = 'mathtrace_question_extras_v1';

export interface QuestionLocalExtras {
  questionType?: QuestionType;
  opts?: string[];
  acceptedAnswers?: string[];
  images?: QuestionImage[];
  difficulty?: Question['difficulty'];
  isPublished?: boolean;
  submateri?: string;
  score?: number;
}

export async function compressImageToBase64(
  file: File,
  maxDimension = 1200,
  quality = 0.78
): Promise<{ ok: true; image: QuestionImage } | { ok: false; error: string }> {
  if (!file.type.startsWith('image/')) {
    return {
      ok: false,
      error: `File "${file.name}" bukan gambar yang didukung (PNG, JPG, WebP).`,
    };
  }

  if (file.size <= 0) {
    return { ok: false, error: `File "${file.name}" kosong.` };
  }

  if (file.size > 15 * 1024 * 1024) {
    return {
      ok: false,
      error: `Ukuran asli gambar "${file.name}" terlalu besar (> 15 MB).`,
    };
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        resolve({ ok: false, error: `Gagal membaca gambar "${file.name}".` });
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;

          if (width > maxDimension || height > maxDimension) {
            if (width >= height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');

          if (!ctx) {
            resolve({
              ok: true,
              image: {
                id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name: file.name,
                dataUrl: rawDataUrl,
                size: file.size,
              },
            });
            return;
          }

          // White background if converting transparent PNG to JPEG when huge, else preserve PNG for small line diagrams
          const isPng = file.type === 'image/png';
          let compressedUrl = '';

          if (isPng) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const pngUrl = canvas.toDataURL('image/png');
            // If PNG is still > 350 KB, re-encode as JPEG on white background for compact localStorage footprint
            if (pngUrl.length > 480000) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              compressedUrl = canvas.toDataURL('image/jpeg', quality);
            } else {
              compressedUrl = pngUrl;
            }
          } else {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            compressedUrl = canvas.toDataURL('image/jpeg', quality);
          }

          const approxBytes = Math.round((compressedUrl.length * 3) / 4);

          resolve({
            ok: true,
            image: {
              id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              dataUrl: compressedUrl,
              size: approxBytes,
            },
          });
        } catch {
          resolve({ ok: false, error: `Gagal mengompres gambar "${file.name}".` });
        }
      };

      img.onerror = () => {
        resolve({ ok: false, error: `Gambar "${file.name}" tidak dapat diproses.` });
      };

      img.src = rawDataUrl;
    };

    reader.onerror = () => {
      resolve({ ok: false, error: `Gagal membaca file "${file.name}".` });
    };

    reader.readAsDataURL(file);
  });
}

export function loadQuestionExtrasMap(): Record<string, QuestionLocalExtras> {
  try {
    const raw = localStorage.getItem(STORAGE_QUESTION_EXTRAS);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveQuestionExtras(questionId: string, extras: QuestionLocalExtras): void {
  try {
    const map = loadQuestionExtrasMap();
    map[questionId] = extras;
    localStorage.setItem(STORAGE_QUESTION_EXTRAS, JSON.stringify(map));
  } catch {
    // Ignore localStorage quota errors gracefully
  }
}

export function removeQuestionExtras(questionId: string): void {
  try {
    const map = loadQuestionExtrasMap();
    if (questionId in map) {
      delete map[questionId];
      localStorage.setItem(STORAGE_QUESTION_EXTRAS, JSON.stringify(map));
    }
  } catch {
    // Ignore storage error
  }
}

export function mergeQuestionWithLocalExtras(
  q: Question,
  dbPresent?: {
    score?: boolean;
    opts?: boolean;
    questionType?: boolean;
    acceptedAnswers?: boolean;
    images?: boolean;
    difficulty?: boolean;
    isPublished?: boolean;
    submateri?: boolean;
  }
): Question {
  const map = loadQuestionExtrasMap();
  const extra = map[q.id];
  if (!extra) return q;

  const hasDbScore = dbPresent?.score ?? (typeof q.score === 'number' && q.score > 0);
  const hasDbOpts = dbPresent?.opts ?? (Array.isArray(q.opts) && q.opts.length > 0);
  const hasDbType = dbPresent?.questionType ?? false;
  const hasDbAccepted = dbPresent?.acceptedAnswers ?? (Array.isArray(q.acceptedAnswers) && q.acceptedAnswers.length > 0);
  const hasDbImages = dbPresent?.images ?? (Array.isArray(q.images) && q.images.length > 0);
  const hasDbDifficulty = dbPresent?.difficulty ?? false;
  const hasDbPublished = dbPresent?.isPublished ?? true;
  const hasDbSubmateri = dbPresent?.submateri ?? Boolean(q.submateri);

  const mergedOpts = hasDbOpts ? q.opts : (extra.opts && extra.opts.length > 0 ? extra.opts : q.opts);
  const candidateType = hasDbType ? q.questionType : (extra.questionType || q.questionType);
  const resolvedType: QuestionType | undefined =
    candidateType === 'mc' && (!Array.isArray(mergedOpts) || mergedOpts.filter(Boolean).length === 0)
      ? (q.questionType && q.questionType !== 'mc' ? q.questionType : 'essay')
      : candidateType;

  return {
    ...q,
    questionType: resolvedType,
    opts: mergedOpts,
    acceptedAnswers: hasDbAccepted ? q.acceptedAnswers : (extra.acceptedAnswers ?? q.acceptedAnswers),
    images: hasDbImages ? q.images : (extra.images ?? q.images),
    difficulty: hasDbDifficulty ? q.difficulty : (extra.difficulty ?? q.difficulty),
    isPublished: hasDbPublished ? q.isPublished : (extra.isPublished ?? q.isPublished),
    submateri: hasDbSubmateri ? q.submateri : (extra.submateri !== undefined ? extra.submateri : q.submateri),
    score: hasDbScore
      ? q.score
      : (typeof extra.score === 'number' && extra.score > 0 ? extra.score : q.score),
  };
}

export function loadCustomModules(scopeId?: string | null): TopicCase[] {
  try {
    const key = scopeId ? `${STORAGE_CUSTOM_MODULES}_${scopeId}` : STORAGE_CUSTOM_MODULES;
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomModules(modules: TopicCase[], scopeId?: string | null): void {
  try {
    const key = scopeId ? `${STORAGE_CUSTOM_MODULES}_${scopeId}` : STORAGE_CUSTOM_MODULES;
    localStorage.setItem(key, JSON.stringify(modules));
  } catch {
    // Ignore storage error
  }
}
