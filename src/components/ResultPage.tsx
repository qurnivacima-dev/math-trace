import React from 'react';
import { useApp } from '../context/AppContext';
import { isImageFileType, isSafeFileUrl } from '../lib/fileValidation';
import { formatScoreValue, resolveQuestionMaxScore } from '../lib/scoring';
import { MathRenderer } from './MathRenderer';
import { 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  ArrowRight, 
  RotateCcw, 
  FileText, 
  Award,
  Sparkles,
  MessageSquare,
  Download,
  Clock
} from 'lucide-react';

export const ResultPage: React.FC = () => {
  const { submissions, activeSubmissionId, setActiveTab, startAssessment, startExercise } = useApp();

  const submission = submissions.find(s => s.id === activeSubmissionId) || submissions[0];

  if (!submission) {
    return (
      <div className="p-12 text-center border border-[var(--border-subtle)] bg-[var(--bg-panel)] space-y-4">
        <p className="text-sm font-mono-code text-[var(--text-muted)]">
          Belum ada rekaman hasil asesmen yang dipilih.
        </p>
        <button
          onClick={() => setActiveTab('cases')}
          className="px-4 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs font-mono-code font-bold"
        >
          Lihat Pustaka Kasus
        </button>
      </div>
    );
  }

  if (!submission.teacherVerified) {
    return (
      <div className="p-8 sm:p-12 border border-[var(--border-subtle)] bg-[var(--bg-panel)] rounded-2xl text-center space-y-5 max-w-xl mx-auto my-8 animate-fadeIn">
        <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-8 h-8 text-emerald-500" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-bold text-[var(--text-primary)]">
            Jawaban Berhasil Dikirim! 🎉
          </h2>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Jawaban kamu sudah kami terima dan sedang menunggu koreksi dari guru.
          </p>
        </div>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => setActiveTab('report')}
            className="px-6 py-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl font-mono-code text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-all cursor-pointer"
          >
            Lihat Riwayat Jawaban
          </button>
        </div>
      </div>
    );
  }

  const isPassed = submission.score >= 75;
  const misconceptionCount = submission.responses.filter(r => r.traceQuadrant === 'IC').length;

  return (
    <div className="space-y-8 animate-fadeIn pb-12">
      {/* Header & Score Stamp */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 border-b border-[var(--border-subtle)] pb-6">
          <div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-xl">
              Respon Anda telah disimpan dan dianalisis oleh guru. Periksa detail dan kunci pembahasan di bawah.
            </p>
          </div>

          {/* Prominent Score Stamp */}
          <div className="p-4 sm:p-5 border-2 border-[var(--accent-lime)] bg-[var(--bg-panel)] text-center min-w-[165px] self-start sm:self-auto">
            <span className="text-[10px] font-mono-code text-[var(--text-muted)] tracking-wider uppercase block">
              {submission.gradingStatus === 'pending_manual' ? 'SKOR SEMENTARA' : 'SKOR AKHIR'}
            </span>
            <strong className="text-4xl sm:text-5xl font-extrabold font-mono-code text-[var(--accent-lime)] block my-1">
              {submission.score}
            </strong>
            <small className="text-[10px] font-mono-code text-[var(--text-secondary)] block">
              {submission.gradingStatus === 'pending_manual'
                ? 'MENUNGGU KOREKSI GURU'
                : `${submission.correctCount} DARI ${submission.totalQuestions} BENAR`}
            </small>
          </div>
        </div>
      </div>

      {/* Diagnostic Evaluation Summary */}
      <div className="p-5 sm:p-6 bg-[var(--bg-panel)] border border-[var(--border-subtle)] space-y-3">
        <div className="flex items-center gap-2 text-xs font-mono-code uppercase font-bold text-[var(--text-primary)]">
          <Award className="w-4 h-4 text-[var(--accent-lime)]" />
          <span>RINGKASAN EVALUASI &amp; DIAGNOSTIK</span>
        </div>
        {submission.gradingStatus === 'pending_manual' ? (
          <p className="text-sm text-amber-400 leading-relaxed flex items-center gap-2">
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              Jawaban Anda (termasuk bagian essay atau file unggahan) telah diterima dan sedang menunggu penilaian manual dari guru.
            </span>
          </p>
        ) : (
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {isPassed ? (
              <>
                <strong>Kerja investigasi yang baik!</strong> Anda menyelesaikan materi ini dengan nilai {submission.score}%.{' '}
                {misconceptionCount > 0 ? (
                  <span className="text-[var(--accent-red)]">
                    Namun perhatikan bahwa ditemukan {misconceptionCount} indikasi miskonsepsi (jawaban salah tetapi Anda merasa yakin).
                  </span>
                ) : (
                  'Tidak terdeteksi miskonsepsi kritis pada materi ini.'
                )}
              </>
            ) : (
              <>
                <strong>Perlu peninjauan kembali.</strong> Skor Anda saat ini ({submission.score}%) berada di bawah ambang penguasaan 75%.{' '}
                {submission.remedialRecommended
                  ? 'Pelajari kembali langkah-langkah penyelesaian di bawah dan Anda telah diberikan akses oleh guru untuk mengerjakan ulang (remedial).'
                  : 'Pelajari kembali langkah-langkah penyelesaian di bawah.'}
              </>
            )}
          </p>
        )}

        {/* Attached Standalone File Preview (only when no per-question responses exist) */}
        {submission.responses.length === 0 &&
          submission.attachmentUrl &&
          isSafeFileUrl(submission.attachmentUrl) && (
          <div className="p-4 border border-[var(--border-subtle)] bg-[var(--bg-canvas)] rounded-xl space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono-code text-[var(--text-primary)] font-bold">
                Lampiran Terkumpul: {submission.attachmentName}
              </span>
              <a
                href={submission.attachmentUrl}
                download={submission.attachmentName || 'jawaban'}
                className="px-3 py-1 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded font-bold inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> Unduh
              </a>
            </div>
            {isImageFileType(submission.attachmentType, submission.attachmentName) && (
              <img
                src={submission.attachmentUrl}
                alt={submission.attachmentName || 'Lampiran'}
                className="max-h-56 rounded border border-[var(--border-subtle)]"
              />
            )}
            {submission.studentNote && (
              <div className="text-[var(--text-secondary)]">
                Catatan Anda: <MathRenderer text={submission.studentNote} inline />
              </div>
            )}
          </div>
        )}

        {/* Teacher Feedback Note if available */}
        {submission.teacherFeedback && (
          <div className="mt-4 p-4 border border-[var(--accent-lime)] bg-[var(--accent-lime-bg)] text-xs space-y-1">
            <div className="flex items-center gap-2 font-mono-code font-bold text-[var(--accent-lime)]">
              <MessageSquare className="w-3.5 h-3.5" />
              <span>CATATAN &amp; UMPAN BALIK GURU PENDIDIK:</span>
            </div>
            <p className="text-[var(--text-primary)] italic">
              "{submission.teacherFeedback}"
            </p>
          </div>
        )}
      </div>

      {/* Answer Breakdown Header */}
      <div>
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 mb-4">
          <div className="text-[10px] font-mono-code text-[var(--accent-lime)] tracking-wider uppercase">
            03 / LOG RESPON &amp; KLASIFIKASI PENELUSURAN
          </div>
          <span className="text-xs font-mono-code text-[var(--text-muted)]">
            TOTAL {submission.responses.length} BUTIR DIANALISIS
          </span>
        </div>

        {/* Response List */}
        <div className="space-y-4">
          {submission.responses.map((resp, idx) => {
            return (
              <div
                key={idx}
                className="p-5 bg-[var(--bg-panel)] border border-[var(--border-subtle)] space-y-4"
              >
                {/* Question Top Row: Number, Status */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)] text-xs font-mono-code">
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--accent-lime)] font-bold">
                      SOAL {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-[var(--border-strong)]">|</span>
                    <span className={resp.correct ? 'text-[var(--accent-lime)] font-bold' : 'text-[var(--accent-red)] font-bold'}>
                      {resp.correct ? '✓ BENAR' : '✗ PERLU TINJAUAN'}
                    </span>
                  </div>
                </div>

                {/* Question Text */}
                <div className="text-sm font-semibold text-[var(--text-primary)] leading-relaxed">
                  <MathRenderer text={resp.question} />
                </div>

                {/* Answers Comparison: Auto-graded (MC/TF/Isian) vs Manual (Essay/File Upload) */}
                {(['mc', 'true_false', 'short_answer'].includes(resp.questionType || 'mc')) ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono-code">
                    <div className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                      <span className="text-[10px] text-[var(--text-muted)] block uppercase">
                        JAWABAN ANDA:
                      </span>
                      <div className="text-sm font-bold text-[var(--text-primary)] mt-1 flex items-center justify-between gap-2">
                        <span className="font-sans">
                          <MathRenderer text={resp.answerText} inline />
                        </span>
                      </div>
                    </div>

                    <div className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                      <span className="text-[10px] text-[var(--text-muted)] block uppercase">
                        KUNCI JAWABAN:
                      </span>
                      <div className="text-sm font-bold text-[var(--accent-lime)] mt-1 font-sans">
                        <MathRenderer text={resp.correctAnswerText} inline />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2 text-xs">
                    <div className="flex items-center justify-between font-mono-code">
                      <span className="text-[10px] text-[var(--text-muted)] uppercase">JAWABAN ANDA:</span>
                      <span className="text-[var(--accent-lime)] font-bold">
                        {typeof resp.manualScore === 'number'
                          ? `Skor Guru: ${formatScoreValue(resp.manualScore)} / ${formatScoreValue(resolveQuestionMaxScore(resp.maxScore, resp.questionType))}`
                          : 'Menunggu Nilai Guru'}
                      </span>
                    </div>
                    {resp.essayAnswer && (
                      <div className="text-[var(--text-primary)] whitespace-pre-wrap">
                        <MathRenderer text={resp.essayAnswer} />
                      </div>
                    )}
                    {resp.attachmentUrl && isSafeFileUrl(resp.attachmentUrl) && (
                      <div className="pt-2 space-y-2 border-t border-[var(--border-subtle)]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono-code text-sky-400 truncate max-w-xs">
                            {resp.attachmentName || 'Lampiran Siswa'}
                          </span>
                          <div className="flex items-center gap-2">
                            <a
                              href={resp.attachmentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] rounded text-[11px] font-mono-code"
                            >
                              Lihat
                            </a>
                            <a
                              href={resp.attachmentUrl}
                              download={resp.attachmentName || 'lampiran'}
                              className="px-2.5 py-1 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] rounded text-[11px] font-mono-code"
                            >
                              Unduh
                            </a>
                          </div>
                        </div>
                        {(resp.attachmentType?.startsWith('image/') ||
                          /\.(png|jpe?g|webp)$/i.test(resp.attachmentName || resp.attachmentUrl)) && (
                          <img
                            src={resp.attachmentUrl}
                            alt={resp.attachmentName || 'Lampiran'}
                            className="max-h-52 rounded-xl border border-[var(--border-subtle)] object-contain bg-white"
                          />
                        )}
                      </div>
                    )}
                    {resp.teacherComment && (
                      <p className="text-[var(--accent-lime)] italic pt-1">
                        Catatan Guru: "{resp.teacherComment}"
                      </p>
                    )}
                  </div>
                )}

                {/* Detailed Explanation */}
                {resp.explanation && (
                  <div className="p-3.5 bg-[var(--bg-panel-muted)] border-l-2 border-[var(--accent-lime)] text-xs space-y-1">
                    <span className="font-mono-code font-bold text-[var(--text-muted)] block text-[10px] uppercase">
                      PEMBAHASAN &amp; LANGKAH PENYELESAIAN:
                    </span>
                    <div className="text-[var(--text-secondary)] leading-relaxed font-sans">
                      <MathRenderer text={resp.explanation} />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Action Footer */}
      <div className="flex flex-col sm:flex-row items-center gap-3 pt-6 border-t border-[var(--border-subtle)]">
        <button
          onClick={() => setActiveTab('overview')}
          className="w-full sm:w-auto px-5 py-3 border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:bg-[var(--bg-canvas)] text-[var(--text-primary)] text-xs font-mono-code font-bold transition-colors cursor-pointer"
        >
          Kembali ke Ringkasan
        </button>

        <button
          onClick={() => setActiveTab('report')}
          className="w-full sm:w-auto px-5 py-3 bg-[var(--bg-panel)] border border-[var(--border-strong)] hover:border-[var(--accent-lime)] text-[var(--accent-lime)] text-xs font-mono-code font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <FileText className="w-4 h-4" />
          <span>Buka Laporan Penelusuran Lengkap</span>
        </button>

        {submission.teacherVerified && submission.remedialRecommended && (
          <button
            onClick={() =>
              submission.exerciseId
                ? startExercise(submission.exerciseId)
                : startAssessment(submission.caseId)
            }
            className="w-full sm:w-auto sm:ml-auto px-5 py-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs font-mono-code font-bold flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Kerjakan Ulang</span>
          </button>
        )}
      </div>
    </div>
  );
};
