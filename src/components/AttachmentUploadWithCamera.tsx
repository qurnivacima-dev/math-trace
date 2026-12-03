import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  SwitchCamera,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  formatFileSize,
  isImageFileType,
  isPdfFileType,
  isSafeFileUrl,
  MAX_UPLOAD_SIZE_BYTES,
  validateAndReadFile,
  validateFileMeta,
} from '../lib/fileValidation';
import { deleteLampiranFile, uploadLampiranFile } from '../lib/api/storage';

export interface AttachmentValue {
  fileName?: string;
  fileType?: string;
  fileSize?: number;
  fileUrl?: string;
  filePath?: string;
}

interface AttachmentUploadWithCameraProps {
  value?: AttachmentValue | null;
  folder?: string;
  allowWord?: boolean;
  label?: string;
  hint?: string;
  onChange: (next: AttachmentValue | null) => void;
  onError?: (msg: string | null) => void;
  onSuppressCheatBlur?: (active: boolean) => void;
}

export const AttachmentUploadWithCamera: React.FC<AttachmentUploadWithCameraProps> = ({
  value,
  folder = 'jawaban_siswa',
  allowWord = false,
  label = 'Lampiran File / Foto Kamera (JPG, PNG, PDF · Maks 5 MB)',
  hint = 'Unggah gambar/PDF hasil pengerjaan atau ambil foto langsung dari kamera.',
  onChange,
  onError,
  onSuppressCheatBlur,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const blurReleaseTimerRef = useRef<number | null>(null);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<string | null>(null);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState<string | null>(null);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);

  const releaseCheatSuppressSoon = (delayMs = 400) => {
    if (blurReleaseTimerRef.current) {
      window.clearTimeout(blurReleaseTimerRef.current);
    }
    blurReleaseTimerRef.current = window.setTimeout(() => {
      onSuppressCheatBlur?.(false);
    }, delayMs);
  };

  const armFilePickerCheatSuppress = () => {
    onSuppressCheatBlur?.(true);
    const onWinFocus = () => {
      releaseCheatSuppressSoon(600);
      window.removeEventListener('focus', onWinFocus);
    };
    window.addEventListener('focus', onWinFocus);
    // Safety release if focus event never fires
    window.setTimeout(() => {
      window.removeEventListener('focus', onWinFocus);
      onSuppressCheatBlur?.(false);
    }, 30_000);
  };

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
      if (blurReleaseTimerRef.current) {
        window.clearTimeout(blurReleaseTimerRef.current);
      }
    };
  }, []);

  const startLiveCamera = async (mode: 'environment' | 'user') => {
    stopCameraStream();
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Kamera langsung (WebRTC) tidak tersedia di browser ini. Gunakan tombol Kamera Perangkat di bawah.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1600 },
          height: { ideal: 1200 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err: any) {
      setCameraError(
        err?.name === 'NotAllowedError'
          ? 'Izin kamera ditolak browser. Anda dapat mengizinkan kamera atau klik "Kamera Perangkat" di bawah.'
          : 'Kamera gagal dibuka langsung. Gunakan tombol "Kamera Perangkat" sebagai alternatif.'
      );
    }
  };

  const openCameraModal = async () => {
    onError?.(null);
    onSuppressCheatBlur?.(true);
    setCapturedPreviewUrl(null);
    setCapturedBlob(null);
    setCameraModalOpen(true);
    await startLiveCamera(facingMode);
  };

  const closeCameraModal = () => {
    stopCameraStream();
    setCameraModalOpen(false);
    setCapturedPreviewUrl(null);
    setCapturedBlob(null);
    setCameraError(null);
    releaseCheatSuppressSoon(300);
  };

  const handleToggleFacing = async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    await startLiveCamera(next);
  };

  const handleCaptureSnapshot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const maxDim = 1600;
    let w = video.videoWidth;
    let h = video.videoHeight;
    if (w > maxDim || h > maxDim) {
      if (w >= h) {
        h = Math.round((h * maxDim) / w);
        w = maxDim;
      } else {
        w = Math.round((w * maxDim) / h);
        h = maxDim;
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);

    const previewDataUrl = canvas.toDataURL('image/jpeg', 0.86);
    setCapturedPreviewUrl(previewDataUrl);
    canvas.toBlob(
      (blob) => {
        if (blob) {
          setCapturedBlob(blob);
        }
      },
      'image/jpeg',
      0.86
    );
  };

  const processSelectedFileOrBlob = async (
    fileOrBlob: File | Blob,
    displayFileName: string,
    mimeType: string
  ) => {
    setIsUploading(true);
    setUploadStatusMsg('Mengunggah lampiran ke Supabase Storage...');
    onError?.(null);

    try {
      const uploaded = await uploadLampiranFile(fileOrBlob, {
        folder,
        fileName: displayFileName,
        mimeType,
        allowWord,
      });

      if (uploaded.ok && uploaded.url) {
        if (value?.filePath && value.filePath !== uploaded.path) {
          void deleteLampiranFile(value.filePath);
        }
        onChange({
          fileName: uploaded.fileName || displayFileName,
          fileType: uploaded.fileType || mimeType,
          fileSize: uploaded.fileSize || fileOrBlob.size,
          fileUrl: uploaded.url,
          filePath: uploaded.path,
        });
        setUploadStatusMsg('Tersimpan di Supabase Storage');
        setIsUploading(false);
        return;
      }

      // Graceful local fallback if Storage bucket/policy isn't configured yet
      if (fileOrBlob instanceof File) {
        const categories = allowWord
          ? (['image', 'pdf', 'word'] as const)
          : (['image', 'pdf'] as const);
        const readRes = await validateAndReadFile(fileOrBlob, [...categories], MAX_UPLOAD_SIZE_BYTES);
        if (readRes.ok && readRes.dataUrl) {
          onChange({
            fileName: readRes.fileName,
            fileType: readRes.fileType,
            fileSize: readRes.fileSize,
            fileUrl: readRes.dataUrl,
          });
          setUploadStatusMsg(
            uploaded.error
              ? `Disimpan lokal (${uploaded.error})`
              : 'Lampiran siap dikirim'
          );
          setIsUploading(false);
          return;
        }
        onError?.(readRes.error || uploaded.error || 'Gagal membaca file.');
      } else if (capturedPreviewUrl && isSafeFileUrl(capturedPreviewUrl)) {
        onChange({
          fileName: displayFileName,
          fileType: mimeType || 'image/jpeg',
          fileSize: fileOrBlob.size,
          fileUrl: capturedPreviewUrl,
        });
        setUploadStatusMsg('Foto siap dikirim');
      } else {
        onError?.(uploaded.error || 'Gagal mengunggah lampiran.');
      }
    } finally {
      setIsUploading(false);
    }
  };

  const handleConfirmCapturedPhoto = async () => {
    if (!capturedBlob && !capturedPreviewUrl) return;
    const fileName = `foto_jawaban_${Date.now()}.jpg`;
    let blobToUpload = capturedBlob;
    if (!blobToUpload && capturedPreviewUrl) {
      const resp = await fetch(capturedPreviewUrl);
      blobToUpload = await resp.blob();
    }
    if (!blobToUpload) return;

    await processSelectedFileOrBlob(blobToUpload, fileName, 'image/jpeg');
    closeCameraModal();
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    releaseCheatSuppressSoon(500);
    if (!file) return;

    const categories = allowWord
      ? (['image', 'pdf', 'word'] as const)
      : (['image', 'pdf'] as const);
    const metaCheck = validateFileMeta(file, [...categories], MAX_UPLOAD_SIZE_BYTES);
    if (!metaCheck.ok) {
      onError?.(metaCheck.error || 'File tidak valid.');
      e.target.value = '';
      return;
    }

    await processSelectedFileOrBlob(
      file,
      file.name,
      metaCheck.resolvedMime || file.type || 'application/octet-stream'
    );
    e.target.value = '';
  };

  const handleNativeCameraInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    releaseCheatSuppressSoon(500);
    if (!file) return;

    const metaCheck = validateFileMeta(file, ['image', 'pdf'], MAX_UPLOAD_SIZE_BYTES);
    if (!metaCheck.ok) {
      onError?.(metaCheck.error || 'Foto kamera tidak valid.');
      e.target.value = '';
      return;
    }

    await processSelectedFileOrBlob(file, file.name, metaCheck.resolvedMime || file.type || 'image/jpeg');
    if (cameraModalOpen) {
      closeCameraModal();
    }
    e.target.value = '';
  };

  const handleRemoveAttachment = () => {
    if (value?.filePath) {
      void deleteLampiranFile(value.filePath);
    }
    setUploadStatusMsg(null);
    onError?.(null);
    onChange(null);
  };

  const acceptFiles = allowWord
    ? '.jpg,.jpeg,.png,.webp,.pdf,.doc,.docx,image/*,application/pdf'
    : '.jpg,.jpeg,.png,.webp,.pdf,image/*,application/pdf';

  const hasAttachment = Boolean(value?.fileUrl && isSafeFileUrl(value.fileUrl));
  const isImage = hasAttachment && isImageFileType(value?.fileType, value?.fileName);
  const isPdf = hasAttachment && isPdfFileType(value?.fileType, value?.fileName);

  return (
    <div className="p-4 sm:p-5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl space-y-3.5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <label className="block text-[10px] font-mono-code font-bold text-[var(--text-primary)] uppercase tracking-wider">
            {label}
          </label>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{hint}</p>
        </div>
        {uploadStatusMsg && (
          <span className="text-[10px] font-mono-code px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 font-semibold">
            {uploadStatusMsg}
          </span>
        )}
      </div>

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept={acceptFiles}
        onChange={handleFileInputChange}
        className="hidden"
      />
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*,application/pdf"
        capture="environment"
        onChange={handleNativeCameraInputChange}
        className="hidden"
      />

      {/* Action Buttons when empty */}
      {!hasAttachment && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            disabled={isUploading}
            onClick={() => {
              armFilePickerCheatSuppress();
              fileInputRef.current?.click();
            }}
            className="flex items-center justify-center gap-2 px-4 py-3.5 border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent-lime)] bg-[var(--bg-panel-muted)] rounded-xl cursor-pointer font-semibold text-[var(--text-primary)] transition-colors disabled:opacity-50"
          >
            <Upload className="w-4 h-4 text-[var(--accent-lime)]" />
            <span>{isUploading ? 'Mengunggah...' : 'Unggah File (JPG / PNG / PDF)'}</span>
          </button>

          <button
            type="button"
            disabled={isUploading}
            onClick={openCameraModal}
            className="flex items-center justify-center gap-2 px-4 py-3.5 border-2 border-dashed border-sky-500/40 hover:border-sky-400 bg-sky-500/5 rounded-xl cursor-pointer font-semibold text-[var(--text-primary)] transition-colors disabled:opacity-50"
          >
            <Camera className="w-4 h-4 text-sky-400" />
            <span>Ambil Foto Kamera</span>
          </button>
        </div>
      )}

      {/* Upload spinner */}
      {isUploading && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--accent-lime)] font-mono-code">
          <div className="w-4 h-4 border-2 border-[var(--accent-lime)] border-t-transparent rounded-full animate-spin" />
          <span>Mengunggah file ke bucket Storage `lampiran`...</span>
        </div>
      )}

      {/* Preview when attached */}
      {hasAttachment && value?.fileUrl && (
        <div className="p-3.5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-2xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
            <div className="flex items-center gap-2 min-w-0">
              {isImage ? (
                <ImageIcon className="w-4 h-4 text-[var(--accent-lime)] shrink-0" />
              ) : (
                <FileText className="w-4 h-4 text-sky-400 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="font-mono-code font-bold text-[var(--text-primary)] truncate">
                  {value.fileName || 'Lampiran Jawaban'}
                </p>
                {value.fileSize ? (
                  <span className="text-[10px] font-mono-code text-[var(--text-muted)]">
                    {formatFileSize(value.fileSize)}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isUploading}
                onClick={() => {
                  armFilePickerCheatSuppress();
                  fileInputRef.current?.click();
                }}
                className="px-2.5 py-1.5 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] rounded-lg text-[11px] font-semibold text-[var(--text-primary)] flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Ganti File</span>
              </button>
              <button
                type="button"
                disabled={isUploading}
                onClick={openCameraModal}
                className="px-2.5 py-1.5 border border-sky-500/40 hover:border-sky-400 rounded-lg text-[11px] font-semibold text-sky-400 flex items-center gap-1 cursor-pointer"
              >
                <Camera className="w-3 h-3" />
                <span>Foto Ulang</span>
              </button>
              <button
                type="button"
                disabled={isUploading}
                onClick={handleRemoveAttachment}
                className="px-2.5 py-1.5 border border-red-500/40 hover:bg-red-500/10 rounded-lg text-[11px] font-semibold text-red-400 flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Hapus</span>
              </button>
            </div>
          </div>

          {isImage ? (
            <div className="space-y-2 text-center">
              <img
                src={value.fileUrl}
                alt={value.fileName || 'Preview lampiran jawaban'}
                className="max-h-64 mx-auto rounded-xl border border-[var(--border-subtle)] object-contain bg-white"
              />
              <a
                href={value.fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-mono-code text-[var(--accent-lime)] hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Buka Gambar Penuh</span>
              </a>
            </div>
          ) : isPdf ? (
            <div className="space-y-2">
              <iframe
                src={value.fileUrl}
                title={value.fileName || 'Pratinjau PDF'}
                className="w-full h-64 rounded-xl border border-[var(--border-subtle)] bg-white"
              />
              <div className="flex justify-end gap-2">
                <a
                  href={value.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] rounded-lg text-[11px] font-mono-code text-[var(--accent-lime)]"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Buka PDF</span>
                </a>
                <a
                  href={value.fileUrl}
                  download={value.fileName || 'lampiran.pdf'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-lg text-[11px] font-bold"
                >
                  <Download className="w-3 h-3" />
                  <span>Unduh PDF</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between p-2.5 bg-[var(--bg-panel)] rounded-xl">
              <span className="text-[11px] text-[var(--text-secondary)]">
                Dokumen siap dikirim ({value.fileName}).
              </span>
              <a
                href={value.fileUrl}
                download={value.fileName || 'lampiran'}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-lg text-[11px] font-bold"
              >
                <Download className="w-3 h-3" />
                <span>Unduh</span>
              </a>
            </div>
          )}
        </div>
      )}

      {/* Live Camera Capture Modal */}
      {cameraModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-3xl w-full max-w-lg p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center gap-2">
                <Camera className="w-5 h-5 text-[var(--accent-lime)]" />
                <h3 className="text-base font-bold text-[var(--text-primary)]">
                  Ambil Foto Jawaban
                </h3>
              </div>
              <button
                type="button"
                onClick={closeCameraModal}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {cameraError && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-400">
                {cameraError}
              </div>
            )}

            <div className="relative bg-black rounded-2xl overflow-hidden border border-[var(--border-subtle)] aspect-4/3 flex items-center justify-center">
              {capturedPreviewUrl ? (
                <img
                  src={capturedPreviewUrl}
                  alt="Hasil jepretan kamera"
                  className="w-full h-full object-contain"
                />
              ) : (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-contain"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              {!capturedPreviewUrl ? (
                <>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleToggleFacing}
                      className="px-3 py-2 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] rounded-xl text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer"
                    >
                      <SwitchCamera className="w-4 h-4" />
                      <span>Balik Kamera</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        armFilePickerCheatSuppress();
                        nativeCameraInputRef.current?.click();
                      }}
                      className="px-3 py-2 border border-[var(--border-subtle)] hover:border-sky-400 rounded-xl text-xs font-semibold text-sky-400 cursor-pointer"
                    >
                      Kamera Perangkat
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(cameraError)}
                    onClick={handleCaptureSnapshot}
                    className="px-5 py-2.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Camera className="w-4 h-4" />
                    <span>Ambil Foto</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setCapturedPreviewUrl(null);
                      setCapturedBlob(null);
                      void startLiveCamera(facingMode);
                    }}
                    className="px-4 py-2.5 border border-[var(--border-subtle)] rounded-xl text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Foto Ulang</span>
                  </button>
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={handleConfirmCapturedPhoto}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isUploading ? 'Mengunggah...' : 'Gunakan Foto Ini'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
