import React, { useState, useRef } from 'react';
import { useApp } from '../context/AppContext';
import {
  Question,
  QuestionDifficulty,
  QuestionImage,
  QuestionType,
  ImportedQuestionPreview,
  Exercise,
  ExerciseStatus,
} from '../types';
import {
  validateAndReadFile,
  formatFileSize,
  isImageFileType,
  isSafeFileUrl,
  validateFileMeta,
  MAX_UPLOAD_SIZE_BYTES,
} from '../lib/fileValidation';
import { compressImageToBase64 } from '../lib/imageCompression';
import { uploadLampiranFile, uploadDataUrlToLampiran } from '../lib/api/storage';
import {
  formatScoreValue,
  getDefaultScoreForQuestionType,
  resolveQuestionMaxScore,
  roundScoreValue,
} from '../lib/scoring';
import { MathRenderer } from './MathRenderer';
import { MathFieldInput } from './MathFieldInput';
import {
  Plus,
  Trash2,
  Edit3,
  CheckCircle2,
  X,
  Upload,
  Download,
  FileSpreadsheet,
  FileCode,
  CheckSquare,
  AlertTriangle,
  Lock,
  Unlock,
  Sparkles,
  Eye,
  Shuffle,
  Calendar,
  FileText,
  Image as ImageIcon,
  Paperclip,
  Check,
  Clock,
  ArrowLeft,
  BookOpen,
  Folder,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';





export const TeacherDashboard: React.FC = () => {
  const {
    cases,
    createModule,
    updateModule,
    deleteCustomModule,
    saveQuestion,
    bulkSaveQuestions,
    deleteQuestion,
    classes,
    assessments,
    saveAssessment,
    toggleAssessmentActive,
    exercises,
    saveExercise,
    updateExerciseStatus,
    deleteExercise,
    authToken,
  } = useApp();

  // Active sub-tab inside Teacher Dashboard
  const [activeMenu, setActiveMenu] = useState<
    'catalog' | 'module' | 'manual' | 'import' | 'exercises' | 'assessment'
  >('catalog');

  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [expandedModuleId, setExpandedModuleId] = useState<string | null>(null);

  // Modul Baru Form States
  const [newModTitle, setNewModTitle] = useState('');
  const [newModClassCode, setNewModClassCode] = useState('');
  const [newModTopic, setNewModTopic] = useState('');
  const [newModDesc, setNewModDesc] = useState('');
  const [newModError, setNewModError] = useState<string | null>(null);

  // Create Mode: Manual vs AI
  const [createMode, setCreateMode] = useState<'manual' | 'ai'>('manual');
  const [aiCaseId, setAiCaseId] = useState<string>(() => cases[0]?.id || '');
  const [aiSubmateri, setAiSubmateri] = useState<string>('');
  const [aiQuestionType, setAiQuestionType] = useState<'mc' | 'essay'>('mc');
  const [aiDifficulty, setAiDifficulty] = useState<'Mudah' | 'Sedang' | 'Sulit'>('Sedang');
  const [aiCount, setAiCount] = useState<number>(3);
  const [aiScore, setAiScore] = useState<number>(4);
  const [aiExtraPrompt, setAiExtraPrompt] = useState<string>('');
  const [isGeneratingAi, setIsGeneratingAi] = useState<boolean>(false);
  const [aiGeneratedList, setAiGeneratedList] = useState<Array<{
    tempId: string;
    questionType: 'mc' | 'essay';
    submateri: string;
    questionText: string;
    optA: string;
    optB: string;
    optC: string;
    optD: string;
    optE?: string;
    correctKey: 'A' | 'B' | 'C' | 'D' | 'E';
    explanation: string;
    difficulty: QuestionDifficulty;
    score: number;
  }>>([]);

  // Manual Question Form States (Esai as default)
  const [targetCaseId, setTargetCaseId] = useState<string>(() => cases[0]?.id || '');

  React.useEffect(() => {
    if ((!targetCaseId || !cases.some(c => c.id === targetCaseId)) && cases.length > 0) {
      setTargetCaseId(cases[0].id);
    }
    if ((!aiCaseId || !cases.some(c => c.id === aiCaseId)) && cases.length > 0) {
      setAiCaseId(cases[0].id);
    }
  }, [cases, targetCaseId, aiCaseId]);
  const [questionType, setQuestionType] = useState<QuestionType>('essay');
  const [questionText, setQuestionText] = useState('');
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [mcOptions, setMcOptions] = useState<string[]>(['', '', '', '']);
  const [correctOpt, setCorrectOpt] = useState<number>(0);
  const [trueFalseCorrect, setTrueFalseCorrect] = useState<0 | 1>(0); // 0 = Benar, 1 = Salah
  const [shortAnswers, setShortAnswers] = useState<string[]>(['']);
  const [explanation, setExplanation] = useState('');
  const [difficulty, setDifficulty] = useState<'Mudah' | 'Sedang' | 'Sulit'>('Sedang');
  const [subtopic, setSubtopic] = useState('');
  const [scoreWeight, setScoreWeight] = useState<number>(8);
  const [scoreWeightInput, setScoreWeightInput] = useState<string>('8');
  const [questionPublished, setQuestionPublished] = useState<boolean>(true);
  const [questionImages, setQuestionImages] = useState<QuestionImage[]>([]);
  const [isDraggingImages, setIsDraggingImages] = useState<boolean>(false);
  const [isCompressingImages, setIsCompressingImages] = useState<boolean>(false);
  const [qAttachmentName, setQAttachmentName] = useState<string | undefined>(undefined);
  const [qAttachmentType, setQAttachmentType] = useState<string | undefined>(undefined);
  const [qAttachmentUrl, setQAttachmentUrl] = useState<string | undefined>(undefined);

  // Question Preview Modal
  const [previewQuestion, setPreviewQuestion] = useState<{ caseTitle: string; q: Question } | null>(null);

  // Confirmation modal (replaces native confirm())
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);





  // File Import States
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [parsedPreview, setParsedPreview] = useState<ImportedQuestionPreview[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [editingPreviewItem, setEditingPreviewItem] = useState<ImportedQuestionPreview | null>(null);

  // Exercise (Manajemen Latihan) States
  const [editingExerciseId, setEditingExerciseId] = useState<string | null>(null);
  const [exTitle, setExTitle] = useState('');
  const [exDescription, setExDescription] = useState('');
  const [exCaseId, setExCaseId] = useState<string>(cases[0]?.id || '01');
  const [exTargetClasses, setExTargetClasses] = useState<string[]>(['12345E']);
  const [exDuration, setExDuration] = useState<number>(45);
  const [exStatus, setExStatus] = useState<ExerciseStatus>('active');
  const [exStartAt, setExStartAt] = useState<string>('');
  const [exDeadlineAt, setExDeadlineAt] = useState<string>('');
  const [exAllowLate, setExAllowLate] = useState<boolean>(false);
  const [exShuffle, setExShuffle] = useState<boolean>(false);
  const [exQuestionIds, setExQuestionIds] = useState<string[]>([]);
  const [exFileName, setExFileName] = useState<string | undefined>(undefined);
  const [exFileType, setExFileType] = useState<string | undefined>(undefined);
  const [exFileSize, setExFileSize] = useState<number | undefined>(undefined);
  const [exFileDataUrl, setExFileDataUrl] = useState<string | undefined>(undefined);
  const [exFilterStatus, setExFilterStatus] = useState<'all' | ExerciseStatus>('all');
  const [previewExerciseFile, setPreviewExerciseFile] = useState<Exercise | null>(null);

  // Assessment Authoring States
  const [asmTitle, setAsmTitle] = useState('');
  const [asmCaseId, setAsmCaseId] = useState<string>(cases[0]?.id || '01');
  const [asmTargetClasses, setAsmTargetClasses] = useState<string[]>(['12345E']);
  const [asmDuration, setAsmDuration] = useState<number>(45);
  const [asmPassingScore, setAsmPassingScore] = useState<number>(75);
  const [asmFeedbackPolicy, setAsmFeedbackPolicy] = useState<'immediate' | 'after_deadline'>('after_deadline');
  const [asmShuffle, setAsmShuffle] = useState<boolean>(false);
  const [asmStartAt, setAsmStartAt] = useState<string>('');
  const [asmDeadlineAt, setAsmDeadlineAt] = useState<string>('');
  const [selectedQuestionIdsForAsm, setSelectedQuestionIdsForAsm] = useState<string[]>([]);

  // Toast / Alert Notification
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4500);
  };

  const exCase = cases.find(c => c.id === exCaseId) || cases[0];
  const asmCase = cases.find(c => c.id === asmCaseId) || cases[0];
  const teacherModules = cases;

  // 1. Download Standard Question Template (.csv / excel compatible)
  const handleDownloadTemplate = () => {
    const csvContent =
      '\uFEFFMateri,Submateri,Pertanyaan,Pilihan_A,Pilihan_B,Pilihan_C,Pilihan_D,Pilihan_E,Kunci_Jawaban,Pembahasan,Tingkat_Kesulitan,Skor\n' +
      `"Eksponen","Sifat Eksponen","Nilai dari 2^3 x 2^2 adalah...","8","16","32","64","128","C","2^3 x 2^2 = 2^(3+2) = 2^5 = 32","Dasar",10\n` +
      `"Sistem Persamaan dan Pertidaksamaan Linear","SPLDV","Harga 2 buku dan 3 pensil Rp 12.000, 1 buku dan 2 pensil Rp 7.000. Berapa harga 1 buku?","Rp 3.000","Rp 3.500","Rp 4.000","Rp 4.500","Rp 5.000","A","Eliminasi b dan p: b = 3.000","Sedang",10\n` +
      `"Perbandingan Trigonometri","Rasio Trigonometri","Jika sin A = 3/5 pada segitiga siku-siku, maka nilai cos A adalah...","3/4","4/5","5/4","4/3","5/3","B","cos A = sisi samping / miring = 4/5","Sedang",10\n` +
      `"Persamaan dan Fungsi Kuadrat","Titik Puncak","Koordinat titik puncak dari f(x) = x^2 - 4x + 3 adalah...","(2, -1)","(-2, 1)","(2, 1)","(-2, -1)","(1, -2)","A","x_p = -b/2a = 2, y_p = f(2) = -1","Tantangan",15\n`;

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'template_bank_soal_mathtrace.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast('Template Bank Soal (.csv) berhasil diunduh.');
  };

  // 2. Parse Uploaded File (Supports XLSX/CSV/DOCX/TXT via Server API + fallback)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportFileName(file.name);
    setIsImporting(true);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const headers: Record<string, string> = {};
      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }

      const res = await fetch('/api/teacher/parse-file', {
        method: 'POST',
        headers,
        body: formData,
      });

      const data = await res.json();

      if (res.ok && data.success && Array.isArray(data.questions)) {
        setParsedPreview(data.questions);
        showToast(`Berhasil membaca ${data.questions.length} soal dari "${file.name}".`);
      } else {
        const reader = new FileReader();
        reader.onload = evt => {
          const content = evt.target?.result as string;
          parseImportContent(content, file.name);
        };
        reader.readAsText(file);
      }
    } catch {
      const reader = new FileReader();
      reader.onload = evt => {
        const content = evt.target?.result as string;
        parseImportContent(content, file.name);
      };
      reader.readAsText(file);
    } finally {
      setIsImporting(false);
    }
  };

  const parseImportContent = (rawText: string, filename: string) => {
    const lines = rawText.split(/\r?\n/).filter(line => line.trim().length > 0);
    const parsedItems: ImportedQuestionPreview[] = [];
    const isCSV = filename.endsWith('.csv') || rawText.includes('Pilihan_A') || rawText.includes('Pertanyaan');

    if (isCSV && lines.length > 1) {
      const headerLine = lines[0].toLowerCase();
      const hasOptECol =
        headerLine.includes('pilihan_e') ||
        headerLine.includes('pilihan e') ||
        headerLine.includes('opsi_e') ||
        headerLine.includes('optione');
      const dataRows = lines.slice(1);
      dataRows.forEach((rowStr, idx) => {
        const cols = rowStr.match(/(".*?"|[^",\s]+)(?=\s*,|\s*$)/g) || rowStr.split(',');
        const cleanCols = cols.map(c => c.replace(/^"|"$/g, '').trim());

        const materi = cleanCols[0] || 'Eksponen';
        const submateri = cleanCols[1] || 'Umum';
        const qText = cleanCols[2] || '';
        const oA = cleanCols[3] || '';
        const oB = cleanCols[4] || '';
        const oC = cleanCols[5] || '';
        const oD = cleanCols[6] || '';
        const oE = hasOptECol ? (cleanCols[7] || '') : '';
        const colOffset = hasOptECol ? 1 : 0;
        const rawKey = (cleanCols[7 + colOffset] || '').toUpperCase().trim();
        const exp = cleanCols[8 + colOffset] || '';
        const difficultyRaw = cleanCols[9 + colOffset] || 'Sedang';
        const parsedScore = parseFloat(cleanCols[10 + colOffset] || '4');
        const scoreVal = !Number.isNaN(parsedScore) && parsedScore > 0 ? roundScoreValue(parsedScore) : 4;

        let correctKey: 'A' | 'B' | 'C' | 'D' | 'E' | '' = '';
        if (['A', 'B', 'C', 'D', 'E'].includes(rawKey)) {
          correctKey = rawKey as 'A' | 'B' | 'C' | 'D' | 'E';
        }

        const warnings: string[] = [];
        if (!qText) warnings.push('Teks pertanyaan tidak boleh kosong');
        if (!oA || !oB || !oC || !oD) warnings.push('Pilihan A, B, C, D minimal harus lengkap');
        if (!correctKey) warnings.push('Kunci jawaban tidak valid (harus A, B, C, D, atau E)');
        if (!exp) warnings.push('Pembahasan belum terisi');

        const diff: 'Dasar' | 'Sedang' | 'Tantangan' =
          difficultyRaw.toLowerCase().includes('dasar')
            ? 'Dasar'
            : difficultyRaw.toLowerCase().includes('tantangan')
            ? 'Tantangan'
            : 'Sedang';

        parsedItems.push({
          tempId: `imp-${Date.now()}-${idx}`,
          materi,
          submateri,
          questionText: qText,
          optA: oA,
          optB: oB,
          optC: oC,
          optD: oD,
          optE: oE,
          correctKey,
          explanation: exp,
          difficulty: diff,
          score: scoreVal,
          isValid: warnings.length === 0,
          warnings,
        });
      });
    } else {
      const questionBlocks = rawText.split(/Soal\s*\d+:?|Pertanyaan\s*\d+:?/i).filter(b => b.trim().length > 10);
      const itemsToProcess = questionBlocks.length > 0 ? questionBlocks : [rawText];

      itemsToProcess.forEach((block, idx) => {
        const blockLines = block.split('\n').map(l => l.trim()).filter(Boolean);
        const qText = blockLines[0] || `Soal Hasil Ekstraksi Dokumen ${idx + 1}`;
        const optAMatch = block.match(/A[\.\)]\s*(.+)/i)?.[1] || '';
        const optBMatch = block.match(/B[\.\)]\s*(.+)/i)?.[1] || '';
        const optCMatch = block.match(/C[\.\)]\s*(.+)/i)?.[1] || '';
        const optDMatch = block.match(/D[\.\)]\s*(.+)/i)?.[1] || '';
        const optEMatch = block.match(/E[\.\)]\s*(.+)/i)?.[1] || '';
        const keyMatch = block.match(/Kunci:?\s*([A-E])/i)?.[1]?.toUpperCase() || 'A';
        const explainMatch = block.match(/Pembahasan:?\s*(.+)/i)?.[1] || 'Pembahasan hasil ekstraksi dokumen.';

        const warnings: string[] = [];
        if (!qText) warnings.push('Teks pertanyaan kosong');
        if (!optAMatch || !optBMatch) warnings.push('Pilihan jawaban terdeteksi belum lengkap');

        parsedItems.push({
          tempId: `imp-doc-${Date.now()}-${idx}`,
          materi: 'Eksponen',
          submateri: 'Ekstraksi Dokumen',
          questionText: qText,
          optA: optAMatch || 'Pilihan A',
          optB: optBMatch || 'Pilihan B',
          optC: optCMatch || 'Pilihan C',
          optD: optDMatch || 'Pilihan D',
          optE: optEMatch || '',
          correctKey: (['A', 'B', 'C', 'D', 'E'].includes(keyMatch) ? keyMatch : 'A') as 'A' | 'B' | 'C' | 'D' | 'E',
          explanation: explainMatch,
          difficulty: 'Sedang',
          score: 4,
          isValid: warnings.length === 0,
          warnings,
        });
      });
    }

    setParsedPreview(parsedItems);
    showToast(`Berhasil membaca ${parsedItems.length} soal dari file.`);
  };

  const handleCommitImport = () => {
    const validItems = parsedPreview.filter(p => p.isValid);
    if (validItems.length === 0) {
      showToast('Tidak ada soal terverifikasi yang siap disimpan. Perbaiki baris bertanda merah.', 'error');
      return;
    }

    const newQuestionPayloads = validItems.map(item => {
      const targetCaseObj =
        cases.find(
          c =>
            c.topic.toLowerCase().includes(item.materi.toLowerCase()) ||
            c.title.toLowerCase().includes(item.materi.toLowerCase())
        ) || cases[0];

      const keyIndex =
        item.correctKey === 'A'
          ? 0
          : item.correctKey === 'B'
          ? 1
          : item.correctKey === 'C'
          ? 2
          : item.correctKey === 'D'
          ? 3
          : 4;

      const optsList = item.optE?.trim()
        ? [item.optA, item.optB, item.optC, item.optD, item.optE.trim()]
        : [item.optA, item.optB, item.optC, item.optD];

      return {
        caseId: targetCaseObj.id,
        question: {
          q: item.questionText,
          opts: optsList,
          correct: Math.min(keyIndex, optsList.length - 1),
          explain: item.explanation,
          difficulty: item.difficulty,
          submateri: item.submateri,
          score: item.score,
          questionType: 'mc' as QuestionType,
          isPublished: true,
        },
      };
    });

    bulkSaveQuestions(newQuestionPayloads);
    showToast(`${validItems.length} soal berhasil disimpan ke Bank Soal.`);
    setParsedPreview([]);
    setImportFileName(null);
    setActiveMenu('catalog');
  };

  // Helper: strip empty \text{} wrappers when validating required question text
  const hasMeaningfulMathOrText = (val: string) => {
    const cleaned = (val || '').replace(/\\text\{([^}]*)\}/g, '$1').trim();
    return cleaned.length > 0;
  };

  // Multi-image upload + Canvas compression + Supabase Storage lampiran bucket
  const processQuestionImageFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setIsCompressingImages(true);
    const added: QuestionImage[] = [];
    const errors: string[] = [];

    for (const file of files) {
      const res = await compressImageToBase64(file);
      if (res.ok) {
        const uploaded = await uploadDataUrlToLampiran(res.image.dataUrl, {
          folder: 'soal_gambar',
          fileName: file.name,
        });
        if (uploaded.ok && uploaded.url) {
          added.push({
            ...res.image,
            dataUrl: uploaded.url,
            storagePath: uploaded.path,
          });
        } else {
          added.push(res.image);
        }
      } else {
        errors.push(res.error);
      }
    }

    setIsCompressingImages(false);

    if (added.length > 0) {
      setQuestionImages(prev => [...prev, ...added]);
      showToast(`${added.length} gambar berhasil dikompresi & diunggah.`);
    }
    if (errors.length > 0) {
      showToast(errors[0], 'error');
    }
  };

  const handleQuestionImagesInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      await processQuestionImageFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleCreateModuleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModTitle.trim()) {
      setNewModError('Judul modul wajib diisi.');
      return;
    }

    if (editingModuleId) {
      updateModule(editingModuleId, {
        title: newModTitle.trim(),
        classCode: newModClassCode || undefined,
        topic: newModTopic.trim() || undefined,
        desc: newModDesc.trim() || undefined,
      });
      setEditingModuleId(null);
      setNewModError(null);
      setNewModTitle('');
      setNewModClassCode('');
      setNewModTopic('');
      setNewModDesc('');
      setActiveMenu('catalog');
      showToast('Modul berhasil diperbarui.');
      return;
    }

    const created = createModule({
      title: newModTitle.trim(),
      classCode: newModClassCode || undefined,
      topic: newModTopic.trim() || undefined,
      desc: newModDesc.trim() || undefined,
    });

    setNewModError(null);
    setNewModTitle('');
    setNewModClassCode('');
    setNewModTopic('');
    setNewModDesc('');

    resetManualForm(created.id, created.topic);
    setAiCaseId(created.id);
    setCreateMode('manual');
    setActiveMenu('manual');
    showToast(`Modul "${created.title}" berhasil dibuat! Silakan tambahkan soal manual di dalamnya.`);
  };

  const resetManualForm = (overrideCaseId?: string, overrideTopic?: string) => {
    setEditingQuestionId(null);
    if (overrideCaseId) setTargetCaseId(overrideCaseId);
    setQuestionType('essay');
    setQuestionText('');
    setQuestionError(null);
    setMcOptions(['', '', '', '']);
    setCorrectOpt(0);
    setTrueFalseCorrect(0);
    setShortAnswers(['']);
    setExplanation('');
    setDifficulty('Sedang');
    setSubtopic(overrideTopic || '');
    setScoreWeight(8);
    setScoreWeightInput('8');
    setQuestionPublished(true);
    setQuestionImages([]);
    setQAttachmentName(undefined);
    setQAttachmentType(undefined);
    setQAttachmentUrl(undefined);
  };

  const buildDraftQuestion = (): Question => {
    let opts: string[] = [];
    let correct = 0;
    let acceptedAnswers: string[] | undefined = undefined;

    if (questionType === 'mc') {
      opts = mcOptions.map(o => o.trim());
      correct = Math.min(Math.max(0, correctOpt), Math.max(0, opts.length - 1));
    } else if (questionType === 'true_false') {
      opts = ['Benar', 'Salah'];
      correct = trueFalseCorrect;
    } else if (questionType === 'short_answer') {
      acceptedAnswers = shortAnswers.map(a => a.trim()).filter(Boolean);
      opts = acceptedAnswers.length > 0 ? acceptedAnswers : [];
    } else {
      opts = [];
    }

    return {
      id: editingQuestionId || 'preview-temp',
      caseId: targetCaseId,
      q: questionText.trim(),
      opts,
      correct,
      acceptedAnswers,
      explain: explanation.trim(),
      difficulty,
      submateri: subtopic.trim() || undefined,
      score: scoreWeight,
      questionType,
      isPublished: questionPublished,
      images: questionImages,
      attachmentName: qAttachmentName,
      attachmentType: qAttachmentType,
      attachmentUrl: qAttachmentUrl,
    };
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    let activeTargetId = targetCaseId;
    if (!activeTargetId || !teacherModules.some(m => m.id === activeTargetId)) {
      if (teacherModules.length > 0) {
        activeTargetId = teacherModules[0].id;
        setTargetCaseId(activeTargetId);
      } else {
        const newMod = createModule({
          title: 'Modul Matematika Utama Fase E',
          topic: 'Matematika Umum Kelas X',
          desc: 'Modul otomatis untuk menyimpan soal asesmen.',
        });
        if (newMod && newMod.id) {
          activeTargetId = newMod.id;
          setTargetCaseId(activeTargetId);
        } else {
          showToast('Pilih atau buat modul terlebih dahulu sebelum menyimpan soal.', 'error');
          return;
        }
      }
    }

    if (!hasMeaningfulMathOrText(questionText)) {
      setQuestionError('Pertanyaan wajib diisi sebelum menyimpan soal.');
      return;
    }
    setQuestionError(null);

    if (questionType === 'mc') {
      if (mcOptions.length < 4 || mcOptions.some(o => !hasMeaningfulMathOrText(o))) {
        showToast('Untuk Pilihan Ganda, seluruh opsi jawaban (4–5 pilihan) wajib diisi.', 'error');
        return;
      }
    }

    if (questionType === 'short_answer') {
      const validAnswers = shortAnswers.filter(a => hasMeaningfulMathOrText(a));
      if (validAnswers.length === 0) {
        showToast('Isikan minimal 1 jawaban yang diterima untuk soal Isian Singkat.', 'error');
        return;
      }
    }

    const draft = buildDraftQuestion();
    const { id: _ignored, ...qData } = draft;
    saveQuestion(activeTargetId, qData, editingQuestionId || undefined);

    showToast(
      editingQuestionId
        ? 'Soal berhasil diperbarui dan tersimpan di database Supabase.'
        : 'Soal baru berhasil disimpan ke database Supabase (tabel public.soal)!'
    );

    resetManualForm(activeTargetId);
    setExpandedModuleId(activeTargetId);
    setActiveMenu('catalog');
  };

  const handlePreviewDraftQuestion = () => {
    if (!hasMeaningfulMathOrText(questionText)) {
      setQuestionError('Pertanyaan wajib diisi untuk melihat pratinjau.');
      return;
    }
    setQuestionError(null);
    const cTitle = cases.find(c => c.id === targetCaseId)?.title || 'Bank Soal';
    setPreviewQuestion({ caseTitle: cTitle, q: buildDraftQuestion() });
  };

  const handleStartEdit = (caseId: string, q: Question) => {
    const cleanOpts = Array.isArray(q.opts) ? q.opts.filter(o => (o || '').trim().length > 0) : [];
    const mappedType: QuestionType =
      (!q.questionType || q.questionType === 'mc') && cleanOpts.length === 0
        ? 'essay'
        : q.questionType || 'mc';
    setEditingQuestionId(q.id);
    setTargetCaseId(caseId);
    setQuestionType(mappedType);
    setQuestionText(q.q);
    setQuestionError(null);

    if (mappedType === 'mc') {
      const baseOpts = Array.isArray(q.opts) && q.opts.length >= 4 ? [...q.opts.slice(0, 5)] : ['', '', '', ''];
      setMcOptions(baseOpts);
      setCorrectOpt(Math.min(Math.max(0, q.correct || 0), baseOpts.length - 1));
    } else {
      setMcOptions(['', '', '', '']);
      setCorrectOpt(0);
    }

    if (mappedType === 'true_false') {
      setTrueFalseCorrect(q.correct === 1 ? 1 : 0);
    } else {
      setTrueFalseCorrect(0);
    }

    if (mappedType === 'short_answer') {
      const list = q.acceptedAnswers && q.acceptedAnswers.length > 0 ? q.acceptedAnswers : q.opts?.length ? q.opts : [''];
      setShortAnswers(list);
    } else {
      setShortAnswers(['']);
    }

    setExplanation(q.explain || '');
    const d = q.difficulty;
    setDifficulty(
      d === 'Mudah' || d === 'Dasar' ? 'Mudah' : d === 'Sulit' || d === 'Tantangan' ? 'Sulit' : 'Sedang'
    );
    setSubtopic(q.submateri || '');
    const resolvedQScore = resolveQuestionMaxScore(q.score, mappedType);
    setScoreWeight(resolvedQScore);
    setScoreWeightInput(formatScoreValue(resolvedQScore));
    setQuestionPublished(q.isPublished !== false);
    setQuestionImages(q.images || []);
    setQAttachmentName(q.attachmentName);
    setQAttachmentType(q.attachmentType);
    setQAttachmentUrl(q.attachmentUrl);
    setCreateMode('manual');
    setActiveMenu('manual');
  };

  const handleDeleteQuestion = (caseId: string, qId: string) => {
    setConfirmModal({
      title: 'Hapus Soal dari Bank Soal',
      message: 'Apakah Anda yakin ingin menghapus butir soal ini? Data yang dihapus tidak dapat dikembalikan.',
      onConfirm: () => {
        deleteQuestion(caseId, qId);
        showToast('Soal berhasil dihapus dari Bank Soal.');
        setConfirmModal(null);
      },
    });
  };

  // AI Question Generator Handlers
  const handleGenerateQuestionsWithAi = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetCaseObj = teacherModules.find(c => c.id === aiCaseId) || teacherModules[0];
    if (!targetCaseObj) {
      showToast('Buat modul terlebih dahulu sebelum membuat soal dengan AI.', 'error');
      return;
    }
    setIsGeneratingAi(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch('/api/teacher/generate-questions-ai', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          materi: targetCaseObj.title,
          submateri: aiSubmateri.trim() || targetCaseObj.topic,
          questionType: aiQuestionType,
          difficulty: aiDifficulty,
          count: aiCount,
          score: aiScore,
          extraPrompt: aiExtraPrompt.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.message || 'Gagal membuat soal menggunakan AI.', 'error');
        return;
      }
      setAiGeneratedList(data.questions || []);
      showToast(`AI berhasil menyusun ${(data.questions || []).length} soal untuk ditinjau.`);
    } catch {
      showToast('Tidak dapat terhubung ke layanan AI server.', 'error');
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleSaveAiQuestionsToBank = () => {
    if (aiGeneratedList.length === 0) return;
    const payloads = aiGeneratedList.map(item => {
      const keyIdx =
        item.correctKey === 'A'
          ? 0
          : item.correctKey === 'B'
          ? 1
          : item.correctKey === 'C'
          ? 2
          : item.correctKey === 'D'
          ? 3
          : 4;
      const optsList =
        item.questionType === 'mc'
          ? (item.optE?.trim()
              ? [item.optA, item.optB, item.optC, item.optD, item.optE.trim()]
              : [item.optA, item.optB, item.optC, item.optD]
            ).filter(o => (o || '').trim().length > 0)
          : [];
      return {
        caseId: aiCaseId,
        question: {
          q: item.questionText,
          opts: optsList,
          correct: item.questionType === 'mc' ? Math.min(keyIdx, Math.max(0, optsList.length - 1)) : 0,
          explain: item.explanation,
          difficulty: item.difficulty,
          submateri: item.submateri || 'Umum',
          score: item.score,
          questionType: (item.questionType === 'mc' && optsList.length === 0 ? 'essay' : item.questionType) as QuestionType,
          isPublished: true,
        },
      };
    });
    bulkSaveQuestions(payloads);
    showToast(`${payloads.length} soal hasil AI berhasil disimpan ke Bank Soal.`);
    setAiGeneratedList([]);
    setActiveMenu('catalog');
  };

  // Exercise (Manajemen Latihan) Handlers
  const resetExerciseForm = () => {
    setEditingExerciseId(null);
    setExTitle('');
    setExDescription('');
    setExCaseId(cases[0]?.id || '01');
    setExTargetClasses(['12345E']);
    setExDuration(45);
    setExStatus('active');
    setExStartAt('');
    setExDeadlineAt('');
    setExAllowLate(false);
    setExShuffle(false);
    setExQuestionIds([]);
    setExFileName(undefined);
    setExFileType(undefined);
    setExFileSize(undefined);
    setExFileDataUrl(undefined);
  };

  const handleExerciseFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const metaCheck = validateFileMeta(file, ['pdf', 'word', 'image'], MAX_UPLOAD_SIZE_BYTES);
    if (!metaCheck.ok) {
      showToast(metaCheck.error || 'File latihan tidak memenuhi syarat.', 'error');
      e.target.value = '';
      return;
    }
    const uploaded = await uploadLampiranFile(file, {
      folder: 'latihan_guru',
      allowWord: true,
    });
    if (uploaded.ok && uploaded.url) {
      setExFileName(uploaded.fileName || file.name);
      setExFileType(uploaded.fileType || metaCheck.resolvedMime);
      setExFileSize(uploaded.fileSize || file.size);
      setExFileDataUrl(uploaded.url);
      showToast(`File latihan "${file.name}" (${formatFileSize(file.size)}) berhasil diunggah ke Storage.`);
      return;
    }

    const res = await validateAndReadFile(file, ['pdf', 'word', 'image']);
    if (!res.ok) {
      showToast(res.error || 'File latihan tidak memenuhi syarat.', 'error');
      e.target.value = '';
      return;
    }
    setExFileName(res.fileName);
    setExFileType(res.fileType);
    setExFileSize(res.fileSize);
    setExFileDataUrl(res.dataUrl);
    showToast(`File latihan "${res.fileName}" (${formatFileSize(res.fileSize)}) siap disimpan.`);
  };

  const handleSaveExercise = (e: React.FormEvent) => {
    e.preventDefault();
    if (!exTitle.trim()) {
      showToast('Judul latihan wajib diisi.', 'error');
      return;
    }
    if (exTargetClasses.length === 0) {
      showToast('Pilih minimal 1 target kelas untuk latihan ini.', 'error');
      return;
    }
    if (exStartAt && exDeadlineAt && new Date(exDeadlineAt) <= new Date(exStartAt)) {
      showToast('Batas pengumpulan harus lebih akhir dari jadwal mulai.', 'error');
      return;
    }

    saveExercise(
      {
        title: exTitle.trim(),
        description: exDescription.trim(),
        caseId: exCaseId,
        targetClassCodes: exTargetClasses,
        status: exStatus,
        fileName: exFileName,
        fileType: exFileType,
        fileSize: exFileSize,
        fileDataUrl: exFileDataUrl,
        questionIds: exQuestionIds,
        shuffleQuestions: exShuffle,
        durationMinutes: exDuration,
        startAt: exStartAt || undefined,
        deadlineAt: exDeadlineAt || undefined,
        allowLate: exAllowLate,
      },
      editingExerciseId || undefined
    );

    showToast(
      editingExerciseId
        ? `Latihan "${exTitle}" berhasil diperbarui.`
        : `Latihan "${exTitle}" berhasil dibuat dengan status ${exStatus.toUpperCase()}.`
    );
    resetExerciseForm();
  };

  const handleStartEditExercise = (ex: Exercise) => {
    setEditingExerciseId(ex.id);
    setExTitle(ex.title);
    setExDescription(ex.description);
    setExCaseId(ex.caseId);
    setExTargetClasses(ex.targetClassCodes);
    setExDuration(ex.durationMinutes);
    setExStatus(ex.status);
    setExStartAt(ex.startAt ? ex.startAt.slice(0, 16) : '');
    setExDeadlineAt(ex.deadlineAt ? ex.deadlineAt.slice(0, 16) : '');
    setExAllowLate(Boolean(ex.allowLate));
    setExShuffle(Boolean(ex.shuffleQuestions));
    setExQuestionIds(ex.questionIds || []);
    setExFileName(ex.fileName);
    setExFileType(ex.fileType);
    setExFileSize(ex.fileSize);
    setExFileDataUrl(ex.fileDataUrl);
  };

  const handleDeleteExercise = (ex: Exercise) => {
    setConfirmModal({
      title: 'Hapus Latihan',
      message: `Hapus latihan "${ex.title}"? Siswa tidak akan dapat mengakses latihan ini lagi.`,
      onConfirm: () => {
        deleteExercise(ex.id);
        showToast(`Latihan "${ex.title}" telah dihapus.`);
        setConfirmModal(null);
      },
    });
  };

  // Submit New Assessment Form
  const handleCreateAssessmentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!asmTitle.trim()) {
      showToast('Harap masukkan judul asesmen terlebih dahulu.', 'error');
      return;
    }

    const qIds =
      selectedQuestionIdsForAsm.length > 0
        ? selectedQuestionIdsForAsm
        : asmCase.questions.map(q => q.id);

    saveAssessment({
      title: asmTitle.trim(),
      caseId: asmCaseId,
      targetClassCodes: asmTargetClasses,
      durationMinutes: asmDuration,
      passingScore: asmPassingScore,
      feedbackDisclosure: asmFeedbackPolicy,
      isActive: true,
      totalQuestions: qIds.length,
      questionIds: qIds,
      shuffleQuestions: asmShuffle,
      startAt: asmStartAt || undefined,
      deadlineAt: asmDeadlineAt || undefined,
    });

    showToast(`Asesmen "${asmTitle}" berhasil diterbitkan untuk kelas terdaftar.`);
    setAsmTitle('');
    setSelectedQuestionIdsForAsm([]);
    setAsmShuffle(false);
    setAsmStartAt('');
    setAsmDeadlineAt('');
  };

  const getQuestionTypeBadge = (qType?: QuestionType) => {
    switch (qType) {
      case 'essay':
        return { label: 'ESAI', cls: 'bg-amber-500/10 text-amber-500 border-amber-500/30' };
      case 'true_false':
        return { label: 'BENAR / SALAH', cls: 'bg-purple-500/10 text-purple-400 border-purple-500/30' };
      case 'short_answer':
        return { label: 'ISIAN SINGKAT', cls: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30' };
      case 'file_upload':
        return { label: 'UNGGAH FILE', cls: 'bg-sky-500/10 text-sky-400 border-sky-500/30' };
      default:
        return { label: 'PILIHAN GANDA', cls: 'bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] border-[var(--accent-lime)]/30' };
    }
  };

  const getExerciseStatusBadge = (status: ExerciseStatus) => {
    switch (status) {
      case 'active':
        return { label: 'AKTIF (BUKA)', cls: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/40' };
      case 'locked':
        return { label: 'DIKUNCI', cls: 'bg-red-500/15 text-red-500 border-red-500/40' };
      case 'completed':
        return { label: 'SELESAI', cls: 'bg-sky-500/15 text-sky-400 border-sky-500/40' };
      default:
        return { label: 'DRAFT', cls: 'bg-[var(--bg-panel-muted)] text-[var(--text-muted)] border-[var(--border-strong)]' };
    }
  };

  return (
    <div className="space-y-8 animate-fadeIn pb-12 font-poppins">
      {/* Toast Alert */}
      {toastMsg && (
        <div
          className={`p-4 border text-xs font-mono-code text-[var(--text-primary)] flex items-center justify-between animate-fadeIn shadow-xs rounded-xl ${
            toastMsg.type === 'error'
              ? 'bg-red-500/10 border-red-500 text-red-400'
              : 'bg-[var(--accent-lime-bg)] border-[var(--accent-lime)]'
          }`}
        >
          <div className="flex items-center gap-2">
            {toastMsg.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[var(--accent-lime)] shrink-0" />
            )}
            <span>{toastMsg.text}</span>
          </div>
          <button onClick={() => setToastMsg(null)} className="cursor-pointer">
            <X className="w-4 h-4 text-[var(--text-muted)] hover:text-[var(--text-primary)]" />
          </button>
        </div>
      )}



      {/* =========================================================================
         SECTION 1: BANK SOAL (TAMPILAN MINIMALIS + MODUL & SOAL BUATAN GURU)
      ========================================================================= */}
      {activeMenu === 'catalog' && (
        <div className="space-y-6 animate-fadeIn">
          {/* Header Bank Soal */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] font-display tracking-tight">
                Bank Soal
              </h1>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
                Atur soalmu dalam modul-modul belajar.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingModuleId(null);
                setNewModTitle('');
                setNewModClassCode('');
                setNewModTopic('');
                setNewModDesc('');
                setNewModError(null);
                setActiveMenu('module');
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs sm:text-sm font-bold rounded-xl hover:opacity-95 transition-all cursor-pointer shadow-xs shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Modul Baru</span>
            </button>
          </div>

          {/* Daftar Modul & Soal (tampilan ringkas; klik modul untuk membuka fitur & daftar soal) */}
          {teacherModules.length > 0 && (
            <div className="space-y-3.5">
              {teacherModules.map(mod => {
                const linkedClass = mod.classCode
                  ? classes.find(cls => cls.code === mod.classCode)
                  : undefined;
                const isExpanded = expandedModuleId === mod.id;

                return (
                  <div
                    key={mod.id}
                    className={`bg-[var(--bg-panel)] border rounded-2xl transition-all shadow-xs ${
                      isExpanded
                        ? 'border-[var(--accent-lime)]/60'
                        : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    {/* Compact Clickable Module Header */}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedModuleId(prev => (prev === mod.id ? null : mod.id))
                      }
                      aria-expanded={isExpanded}
                      className="w-full text-left p-4 sm:p-5 flex items-start gap-3.5 sm:gap-4 cursor-pointer rounded-2xl focus:outline-none"
                    >
                      <div className="w-10 h-10 rounded-xl bg-sky-500/10 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
                        <Folder className="w-5 h-5" />
                      </div>

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] font-display uppercase tracking-wide truncate">
                            {mod.title}
                          </h2>
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] text-[11px] font-semibold">
                            {mod.topic || mod.title}
                          </span>
                          <span className="text-[var(--text-muted)] font-medium">
                            {mod.questions.length} soal · Total{' '}
                            <strong className="text-[var(--text-primary)]">
                              {formatScoreValue(
                                mod.questions.reduce(
                                  (sum, q) => sum + resolveQuestionMaxScore(q.score, q.questionType),
                                  0
                                )
                              )}{' '}
                              Poin
                            </strong>
                          </span>
                          {linkedClass && (
                            <span className="px-2 py-0.5 rounded-md bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-secondary)] text-[11px] font-mono-code">
                              {linkedClass.name}
                            </span>
                          )}
                        </div>

                        {mod.desc && (
                          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                            {mod.desc}
                          </p>
                        )}
                      </div>
                    </button>

                    {/* Expanded Features & Questions */}
                    {isExpanded && (
                      <div className="px-4 sm:px-5 pb-5 pt-3 border-t border-[var(--border-subtle)] space-y-4 animate-fadeIn">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-mono-code text-[var(--text-muted)] uppercase">
                            Kelola Modul &amp; Daftar Soal
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                resetManualForm(mod.id, mod.topic);
                                setCreateMode('manual');
                                setActiveMenu('manual');
                              }}
                              className="px-3.5 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs font-bold rounded-xl hover:opacity-95 transition-all flex items-center gap-1.5 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Tambah Soal</span>
                            </button>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setEditingModuleId(mod.id);
                                setNewModTitle(mod.title);
                                setNewModClassCode(mod.classCode || '');
                                setNewModTopic(mod.topic || '');
                                setNewModDesc(mod.desc || '');
                                setNewModError(null);
                                setActiveMenu('module');
                              }}
                              className="px-3 py-2 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] text-[var(--text-primary)] hover:text-[var(--accent-lime)] text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setConfirmModal({
                                  title: 'Hapus Modul',
                                  message: `Hapus modul "${mod.title}" beserta seluruh soal di dalamnya?`,
                                  onConfirm: () => {
                                    deleteCustomModule(mod.id);
                                    if (expandedModuleId === mod.id) {
                                      setExpandedModuleId(null);
                                    }
                                    setConfirmModal(null);
                                    showToast(`Modul "${mod.title}" berhasil dihapus.`);
                                  },
                                });
                              }}
                              className="px-3 py-2 border border-[var(--border-subtle)] hover:border-red-500 text-[var(--text-muted)] hover:text-red-500 text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </div>

                        {/* Daftar Soal di Dalam Modul */}
                        {mod.questions.length === 0 ? (
                      <div className="py-6 text-center text-xs text-[var(--text-muted)] bg-[var(--bg-panel-muted)] rounded-xl border border-dashed border-[var(--border-subtle)]">
                        Belum ada soal di modul ini. Klik{' '}
                        <button
                          type="button"
                          onClick={() => {
                            resetManualForm(mod.id, mod.topic);
                            setCreateMode('manual');
                            setActiveMenu('manual');
                          }}
                          className="text-[var(--accent-lime)] font-bold hover:underline cursor-pointer"
                        >
                          + Tambah Soal
                        </button>{' '}
                        untuk mulai menambahkan soal.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {mod.questions.map((q, idx) => {
                          const badge = getQuestionTypeBadge(q.questionType);
                          return (
                            <div
                              key={q.id}
                              className="p-4 sm:p-5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] rounded-xl space-y-3 transition-colors"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-subtle)] text-xs">
                                <div className="flex items-center gap-2 flex-wrap font-mono-code">
                                  <span className="px-2 py-0.5 bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold rounded-md border border-[var(--accent-lime)]/30">
                                    Soal {idx + 1}
                                  </span>
                                  <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.cls}`}>
                                    {badge.label}
                                  </span>
                                  {q.submateri && (
                                    <span className="text-[var(--text-secondary)] font-sans">
                                      {q.submateri}
                                    </span>
                                  )}
                                  <span className="text-[var(--text-muted)]">
                                    ·{' '}
                                    <strong className="text-[var(--accent-lime)]">
                                      {formatScoreValue(resolveQuestionMaxScore(q.score, q.questionType))} Poin
                                    </strong>
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setPreviewQuestion({ caseTitle: mod.title, q })}
                                    className="px-2.5 py-1 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] bg-[var(--bg-panel)] text-[var(--text-primary)] text-xs rounded-lg flex items-center gap-1 cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>Pratinjau</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStartEdit(mod.id, q)}
                                    className="px-2.5 py-1 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:text-[var(--accent-lime)] text-xs rounded-lg flex items-center gap-1 cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteQuestion(mod.id, q.id)}
                                    className="px-2.5 py-1 border border-[var(--border-subtle)] hover:border-red-500 bg-[var(--bg-panel)] text-[var(--text-muted)] hover:text-red-500 text-xs rounded-lg flex items-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Hapus</span>
                                  </button>
                                </div>
                              </div>

                              <div className="text-sm font-medium text-[var(--text-primary)] leading-relaxed">
                                <MathRenderer text={q.q} />
                              </div>

                              {q.images && q.images.length > 0 && (
                                <div className="flex flex-wrap gap-2 pt-1">
                                  {q.images.map(img => (
                                    <img
                                      key={img.id}
                                      src={img.dataUrl}
                                      alt={img.name}
                                      className="h-20 w-auto max-w-[160px] object-contain rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-1"
                                    />
                                  ))}
                                </div>
                              )}

                              {(q.questionType || 'mc') === 'mc' && q.opts.length > 0 && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                  {q.opts.map((opt, optIdx) => (
                                    <div
                                      key={optIdx}
                                      className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                                        optIdx === q.correct
                                          ? 'border-[var(--accent-lime)] bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-semibold'
                                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)]'
                                      }`}
                                    >
                                      <span className="flex items-center gap-1.5 flex-wrap">
                                        <strong className="font-mono-code">{String.fromCharCode(65 + optIdx)}.</strong>
                                        <MathRenderer text={opt} inline />
                                      </span>
                                      {optIdx === q.correct && (
                                        <span className="text-[10px] font-mono-code uppercase bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] px-1.5 py-0.5 rounded font-bold shrink-0">
                                          Benar
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {q.questionType === 'true_false' && (
                                <div className="text-xs text-[var(--text-secondary)]">
                                  Kunci:{' '}
                                  <strong className="text-[var(--accent-lime)]">
                                    {q.correct === 1 ? 'Salah' : 'Benar'}
                                  </strong>
                                </div>
                              )}

                              {q.questionType === 'short_answer' && (
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                  <span className="text-[var(--text-muted)]">Jawaban diterima:</span>
                                  {(q.acceptedAnswers && q.acceptedAnswers.length > 0
                                    ? q.acceptedAnswers
                                    : q.opts
                                  ).map((ans, aIdx) => (
                                    <span
                                      key={aIdx}
                                      className="px-2 py-0.5 rounded bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-semibold"
                                    >
                                      <MathRenderer text={ans} inline />
                                    </span>
                                  ))}
                                </div>
                              )}

                              {q.explain && (
                                <div className="pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
                                  <span className="font-mono-code text-[10px] uppercase text-[var(--text-muted)] font-bold block mb-0.5">
                                    Kunci / Rubrik Jawaban:
                                  </span>
                                  <MathRenderer text={q.explain} />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {teacherModules.length === 0 && (
            <div className="bg-[var(--bg-panel)] border border-dashed border-[var(--border-subtle)] rounded-2xl p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] flex items-center justify-center mx-auto">
                <BookOpen className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-[var(--text-primary)]">Belum ada modul di Bank Soal</h3>
                <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto">
                  Buat modul baru untuk mulai menyusun soal asesmen dan latihan.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingModuleId(null);
                    setNewModTitle('');
                    setNewModClassCode('');
                    setNewModTopic('');
                    setNewModDesc('');
                    setNewModError(null);
                    setActiveMenu('module');
                  }}
                  className="px-4 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer hover:opacity-90 shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Buat Modul Baru</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
         SECTION 1B: MODUL BARU (BUAT / EDIT MODUL)
      ========================================================================= */}
      {activeMenu === 'module' && (
        <div className="max-w-2xl mx-auto animate-fadeIn space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-2xl sm:text-3xl font-extrabold text-[var(--text-primary)] font-display tracking-tight">
                {editingModuleId ? 'Edit Modul' : 'Modul Baru'}
              </h3>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
                {editingModuleId
                  ? 'Perbarui informasi modul belajar.'
                  : 'Buat modul terlebih dahulu, lalu tambahkan soal-soal di dalamnya.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingModuleId(null);
                setActiveMenu('catalog');
              }}
              className="px-3 py-1.5 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-xl flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Bank Soal</span>
            </button>
          </div>

          <form
            onSubmit={handleCreateModuleSubmit}
            className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-6 sm:p-7 rounded-2xl space-y-4 shadow-xs text-xs font-poppins"
          >
            <div>
              <label className="block text-[var(--text-primary)] font-bold mb-1.5">
                Judul Modul
              </label>
              <input
                type="text"
                value={newModTitle}
                onChange={e => {
                  setNewModTitle(e.target.value);
                  if (newModError) setNewModError(null);
                }}
                placeholder="cth. Trigonometri Dasar"
                className={`w-full px-3.5 py-2.5 bg-[var(--bg-panel-muted)] border text-[var(--text-primary)] text-sm rounded-xl outline-none focus:border-[var(--accent-lime)] ${
                  newModError ? 'border-red-500' : 'border-[var(--border-subtle)]'
                }`}
              />
              {newModError && (
                <p className="text-xs text-red-500 mt-1.5 font-medium">{newModError}</p>
              )}
            </div>

            <div>
              <label className="block text-[var(--text-primary)] font-bold mb-1.5">
                Kelas (opsional)
              </label>
              <select
                value={newModClassCode}
                onChange={e => setNewModClassCode(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-sm rounded-xl outline-none focus:border-[var(--accent-lime)]"
              >
                <option value="">— Tidak ada —</option>
                {classes.map(cls => (
                  <option key={cls.code} value={cls.code}>
                    {cls.name} ({cls.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[var(--text-primary)] font-bold mb-1.5">
                Topik (opsional)
              </label>
              <input
                type="text"
                value={newModTopic}
                onChange={e => setNewModTopic(e.target.value)}
                placeholder="cth. Trigonometri"
                className="w-full px-3.5 py-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-sm rounded-xl outline-none focus:border-[var(--accent-lime)]"
              />
            </div>

            <div>
              <label className="block text-[var(--text-primary)] font-bold mb-1.5">
                Deskripsi (opsional)
              </label>
              <textarea
                rows={3}
                value={newModDesc}
                onChange={e => setNewModDesc(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-sm rounded-xl outline-none focus:border-[var(--accent-lime)]"
              />
            </div>

            <div className="pt-2 flex items-center gap-3">
              <button
                type="submit"
                className="flex-1 py-3 bg-[var(--accent-lime)] hover:opacity-95 text-[var(--accent-lime-contrast)] font-bold text-sm rounded-xl transition-opacity cursor-pointer shadow-xs"
              >
                {editingModuleId ? 'Simpan Modul' : 'Buat Modul'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingModuleId(null);
                  setActiveMenu('catalog');
                }}
                className="px-4 py-3 border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-semibold text-xs rounded-xl cursor-pointer"
              >
                Batal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =========================================================================
         SECTION 2: BUAT SOAL (MANUAL & AI GENERATOR)
      ========================================================================= */}
      {activeMenu === 'manual' && (
        <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-6 sm:p-8 rounded-3xl space-y-6 shadow-xs max-w-3xl mx-auto animate-fadeIn">
          <div className="border-b border-[var(--border-subtle)] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <button
                type="button"
                onClick={() => {
                  resetManualForm();
                  setActiveMenu('catalog');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--accent-lime)] mb-2 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Bank Soal</span>
              </button>
              <span className="block text-[10px] font-mono-code text-[var(--accent-lime)] uppercase tracking-wider font-bold">
                EDITOR SOAL · MANUAL
              </span>
              <h3 className="text-xl font-extrabold text-[var(--text-primary)] font-display tracking-tight mt-0.5">
                {editingQuestionId
                  ? 'Edit Butir Soal Matematika'
                  : 'Tambah Soal Matematika Secara Manual'}
              </h3>
            </div>

            {editingQuestionId && (
              <button
                type="button"
                onClick={() => {
                  resetManualForm();
                  setActiveMenu('catalog');
                }}
                className="text-xs font-mono-code text-red-500 hover:underline font-bold cursor-pointer"
              >
                ✕ Batal Edit
              </button>
            )}
          </div>

          <form onSubmit={handleManualSubmit} noValidate className="space-y-5 text-xs font-poppins">
              {/* Target Modul + Tipe Soal */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                    Modul / Materi Tujuan
                  </label>
                  <select
                    value={targetCaseId}
                    onChange={e => setTargetCaseId(e.target.value)}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs rounded-xl outline-none focus:border-[var(--accent-lime)]"
                  >
                    {teacherModules.length === 0 ? (
                      <option value="">— Belum ada modul —</option>
                    ) : (
                      teacherModules.map(c => (
                        <option key={c.id} value={c.id}>
                          Modul: {c.title}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                    Tipe Soal
                  </label>
                  <select
                    value={questionType}
                    onChange={e => {
                      const nextType = e.target.value as QuestionType;
                      const nextDefaultScore = getDefaultScoreForQuestionType(nextType);
                      setQuestionType(nextType);
                      setScoreWeight(nextDefaultScore);
                      setScoreWeightInput(formatScoreValue(nextDefaultScore));
                      if (nextType === 'mc' && mcOptions.length < 4) {
                        setMcOptions(['', '', '', '']);
                      }
                      if (nextType === 'short_answer' && shortAnswers.length === 0) {
                        setShortAnswers(['']);
                      }
                    }}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs rounded-xl outline-none focus:border-[var(--accent-lime)] font-semibold"
                  >
                    <option value="essay">Esai</option>
                    <option value="mc">Pilihan Ganda</option>
                    <option value="true_false">Benar/Salah</option>
                    <option value="short_answer">Isian</option>
                    <option value="file_upload">Unggah File / Gambar</option>
                  </select>
                </div>
              </div>

              {/* Topik (opsional) */}
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                  Topik (opsional)
                </label>
                <input
                  type="text"
                  value={subtopic}
                  onChange={e => setSubtopic(e.target.value)}
                  placeholder="cth. Trigonometri"
                  className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs rounded-xl outline-none focus:border-[var(--accent-lime)]"
                />
              </div>

              {/* 3. Pertanyaan (MathLive <math-field>) */}
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold">
                  Pertanyaan <span className="text-red-500">*</span>
                </label>
                <p className="text-[11px] text-[var(--text-muted)] mt-0.5 mb-2">
                  Mendukung simbol matematika lengkap. Gunakan toolbar/keyboard virtual yang muncul saat klik.
                </p>
                <MathFieldInput
                  value={questionText}
                  onChange={val => {
                    setQuestionText(val);
                    if (questionError) setQuestionError(null);
                  }}
                  defaultMode="text"
                  placeholder="Tulis pertanyaan, gunakan simbol matematika sesuai kebutuhan..."
                  hasError={Boolean(questionError)}
                  ariaLabel="Pertanyaan"
                />
                {questionError && (
                  <p className="text-xs text-red-500 mt-1.5 font-medium flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{questionError}</span>
                  </p>
                )}
              </div>

              {/* 4. Gambar Soal (opsional, bisa lebih dari satu) — Drag & Drop + Compress base64 */}
              <div className="space-y-2.5">
                <label className="block text-[var(--text-secondary)] font-semibold">
                  Gambar Soal (opsional, bisa lebih dari satu)
                </label>

                <div
                  onDragOver={e => {
                    e.preventDefault();
                    setIsDraggingImages(true);
                  }}
                  onDragLeave={e => {
                    e.preventDefault();
                    setIsDraggingImages(false);
                  }}
                  onDrop={async e => {
                    e.preventDefault();
                    setIsDraggingImages(false);
                    if (e.dataTransfer.files?.length) {
                      await processQuestionImageFiles(e.dataTransfer.files);
                    }
                  }}
                  className={`p-4 border-2 border-dashed rounded-2xl transition-colors ${
                    isDraggingImages
                      ? 'border-[var(--accent-lime)] bg-[var(--accent-lime-bg)]'
                      : 'border-[var(--border-strong)] bg-[var(--bg-panel-muted)]'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-[var(--text-secondary)]">
                      <ImageIcon className="w-4 h-4 text-[var(--accent-lime)] shrink-0" />
                      <span className="text-xs">
                        Seret &amp; lepas beberapa gambar di sini, atau klik tombol di samping (otomatis dikompresi).
                      </span>
                    </div>
                    <label className="inline-flex items-center justify-center gap-2 px-3.5 py-2 border border-[var(--border-strong)] hover:border-[var(--accent-lime)] bg-[var(--bg-panel)] rounded-xl text-xs font-semibold text-[var(--text-primary)] cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5 text-[var(--accent-lime)]" />
                      <span>{isCompressingImages ? 'Mengompres...' : 'Tambah gambar'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/*"
                        multiple
                        onChange={handleQuestionImagesInput}
                        disabled={isCompressingImages}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {questionImages.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3 border-t border-[var(--border-subtle)]">
                      {questionImages.map(img => (
                        <div
                          key={img.id}
                          className="relative group bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-xl p-1.5"
                        >
                          <img
                            src={img.dataUrl}
                            alt={img.name}
                            className="w-full h-24 object-contain rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setQuestionImages(prev => prev.filter(item => item.id !== img.id))
                            }
                            title="Hapus gambar"
                            className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center shadow-xs cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                          <span className="block text-[10px] font-mono-code text-[var(--text-muted)] truncate mt-1 px-1">
                            {img.name}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* 5. Kunci/Rubrik Jawaban (opsional, untuk panduan AI) */}
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                  Kunci/Rubrik Jawaban (opsional, untuk panduan AI)
                </label>
                <MathFieldInput
                  value={explanation}
                  onChange={setExplanation}
                  defaultMode="text"
                  placeholder="Tulis kunci/rubrik, dukungan simbol matematika..."
                  ariaLabel="Kunci/Rubrik Jawaban"
                />
              </div>

              {/* 6. Bagian Tambahan Sesuai Tipe Soal */}
              {questionType === 'mc' && (
                <div className="p-4 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-2xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label className="block text-[var(--text-primary)] font-bold">
                        Opsi Pilihan Ganda (4–5 Opsi)
                      </label>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Masing-masing opsi mendukung teks kalimat panjang (otomatis ke bawah) dan simbol/persamaan matematika. Tandai satu jawaban benar.
                      </span>
                    </div>
                    {mcOptions.length < 5 ? (
                      <button
                        type="button"
                        onClick={() => setMcOptions(prev => [...prev, ''])}
                        className="px-2.5 py-1.5 border border-[var(--accent-lime)] text-[var(--accent-lime)] rounded-lg text-[11px] font-bold cursor-pointer hover:bg-[var(--accent-lime-bg)]"
                      >
                        + Tambah Opsi E
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setMcOptions(prev => prev.slice(0, 4));
                          if (correctOpt >= 4) setCorrectOpt(0);
                        }}
                        className="px-2.5 py-1.5 border border-red-500/40 text-red-400 rounded-lg text-[11px] font-bold cursor-pointer hover:bg-red-500/10"
                      >
                        Hapus Opsi E
                      </button>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {mcOptions.map((optVal, idx) => {
                      const letter = String.fromCharCode(65 + idx);
                      const isCorrect = correctOpt === idx;
                      return (
                        <div key={idx} className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => setCorrectOpt(idx)}
                            title={`Tandai ${letter} sebagai jawaban benar`}
                            className={`mt-1.5 px-2.5 py-2 rounded-xl border font-mono-code font-bold text-xs shrink-0 cursor-pointer flex items-center gap-1.5 transition-colors ${
                              isCorrect
                                ? 'border-emerald-500 bg-emerald-600 text-white'
                                : 'border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--accent-lime)]'
                            }`}
                          >
                            <span>{letter}</span>
                            {isCorrect && <Check className="w-3.5 h-3.5" />}
                          </button>
                          <div className="flex-1 min-w-0">
                            <MathFieldInput
                              value={optVal}
                              onChange={val =>
                                setMcOptions(prev => prev.map((item, i) => (i === idx ? val : item)))
                              }
                              defaultMode="text"
                              compact
                              placeholder={`Opsi ${letter}...`}
                              ariaLabel={`Opsi ${letter}`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {questionType === 'true_false' && (
                <div className="p-4 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-2xl space-y-2.5">
                  <label className="block text-[var(--text-primary)] font-bold">
                    Pilih Jawaban Benar (Benar / Salah)
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { idx: 0 as const, label: 'Benar' },
                      { idx: 1 as const, label: 'Salah' },
                    ].map(opt => (
                      <button
                        key={opt.idx}
                        type="button"
                        onClick={() => setTrueFalseCorrect(opt.idx)}
                        className={`py-3 rounded-xl border font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                          trueFalseCorrect === opt.idx
                            ? 'border-emerald-500 bg-emerald-600 text-white'
                            : 'border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {trueFalseCorrect === opt.idx && <Check className="w-4 h-4" />}
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {questionType === 'short_answer' && (
                <div className="p-4 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-2xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label className="block text-[var(--text-primary)] font-bold">
                        Jawaban yang Diterima (bisa lebih dari satu)
                      </label>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Tambahkan variasi jawaban benar yang setara (mendukung simbol matematika).
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShortAnswers(prev => [...prev, ''])}
                      className="px-2.5 py-1.5 border border-[var(--accent-lime)] text-[var(--accent-lime)] rounded-lg text-[11px] font-bold cursor-pointer hover:bg-[var(--accent-lime-bg)]"
                    >
                      + Tambah Jawaban
                    </button>
                  </div>

                  <div className="space-y-2">
                    {shortAnswers.map((ansVal, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded-lg bg-[var(--bg-panel)] border border-[var(--border-subtle)] flex items-center justify-center font-mono-code font-bold text-[11px] shrink-0">
                          {idx + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <MathFieldInput
                            value={ansVal}
                            onChange={val =>
                              setShortAnswers(prev => prev.map((item, i) => (i === idx ? val : item)))
                            }
                            defaultMode="text"
                            compact
                            placeholder={`Jawaban diterima #${idx + 1}...`}
                            ariaLabel={`Jawaban diterima ${idx + 1}`}
                          />
                        </div>
                        {shortAnswers.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setShortAnswers(prev => prev.filter((_, i) => i !== idx))
                            }
                            className="p-2 text-red-400 hover:text-red-500 cursor-pointer"
                            title="Hapus jawaban"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 7. Bobot Poin */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="block text-[var(--text-secondary)] font-semibold">
                    Bobot Poin (Tersinkron ke Supabase lintas perangkat)
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="number"
                    min={0.5}
                    max={100}
                    step="any"
                    value={scoreWeightInput}
                    onChange={e => {
                      const raw = e.target.value;
                      setScoreWeightInput(raw);
                      const parsed = parseFloat(raw.replace(',', '.'));
                      if (!Number.isNaN(parsed) && parsed > 0) {
                        setScoreWeight(Math.min(100, roundScoreValue(parsed)));
                      }
                    }}
                    onBlur={() => {
                      const def = getDefaultScoreForQuestionType(questionType);
                      const parsed = parseFloat(scoreWeightInput.replace(',', '.'));
                      const normalized =
                        Number.isNaN(parsed) || parsed <= 0
                          ? def
                          : Math.min(100, roundScoreValue(parsed));
                      setScoreWeight(normalized);
                      setScoreWeightInput(formatScoreValue(normalized));
                    }}
                    className="w-full sm:max-w-xs p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-mono-code rounded-xl outline-none focus:border-[var(--accent-lime)]"
                  />
                </div>
              </div>

              {/* Publish Toggle */}
              <label className="flex items-center gap-2.5 p-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={questionPublished}
                  onChange={e => setQuestionPublished(e.target.checked)}
                  className="w-4 h-4 accent-lime-400"
                />
                <span className="text-xs text-[var(--text-primary)] font-medium">
                  Terbitkan langsung agar dapat dilihat &amp; dikerjakan siswa (hapus centang untuk simpan sebagai Draft)
                </span>
              </label>

              {/* 8. Tombol Simpan Soal (hijau), Pratinjau, dan Batal */}
              <div className="pt-3 flex flex-col sm:flex-row gap-3">
                <button
                  type="submit"
                  className="sm:flex-1 py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold font-display text-sm tracking-wide flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingQuestionId ? 'Simpan Perubahan Soal' : 'Simpan Soal'}</span>
                </button>
                <button
                  type="button"
                  onClick={handlePreviewDraftQuestion}
                  className="px-4 py-3.5 border border-[var(--border-strong)] hover:border-[var(--accent-lime)] text-[var(--text-primary)] rounded-xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>Pratinjau</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetManualForm();
                    setActiveMenu('catalog');
                  }}
                  className="px-5 py-3.5 border border-[var(--border-subtle)] hover:border-red-500/50 text-[var(--text-secondary)] hover:text-red-400 rounded-xl font-semibold text-xs flex items-center justify-center cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </form>
          </div>
      )}

      {/* =========================================================================
         SECTION 3: IMPOR SOAL DARI FILE
      ========================================================================= */}
      {activeMenu === 'import' && (
        <div className="space-y-6 animate-fadeIn">
          <div>
            <button
              type="button"
              onClick={() => setActiveMenu('catalog')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-xl cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Bank Soal</span>
            </button>
          </div>
          <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-6 sm:p-8 rounded-3xl space-y-6 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
              <div>
                <span className="text-[10px] font-mono-code text-[var(--accent-lime)] uppercase tracking-wider font-bold">
                  MODUL IMPOR OTOMATIS · EXCEL / CSV / WORD
                </span>
                <h3 className="text-xl font-extrabold text-[var(--text-primary)] font-display tracking-tight mt-0.5">
                  Unggah File Bank Soal
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Impor banyak butir soal sekaligus dari Excel, CSV, atau Word dengan pemetaan otomatis.
                </p>
              </div>

              <button
                onClick={handleDownloadTemplate}
                className="px-4 py-3 border border-[var(--accent-lime)] text-[var(--accent-lime)] hover:bg-[var(--accent-lime-bg)] rounded-2xl text-xs font-bold font-poppins flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs shrink-0"
              >
                <FileSpreadsheet className="w-4 h-4 text-[var(--accent-lime)]" />
                <span>Unduh Template Soal (.csv/Excel)</span>
              </button>
            </div>

            <div className="border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent-lime)] bg-[var(--bg-panel-muted)] p-8 rounded-2xl text-center space-y-4 transition-colors">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-lime-bg)] border border-[var(--accent-lime)]/40 flex items-center justify-center text-[var(--accent-lime)]">
                <Upload className="w-7 h-7" />
              </div>

              <div>
                <h4 className="text-sm font-bold text-[var(--text-primary)] font-display">
                  Pilih File Bank Soal dari Perangkat
                </h4>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Mendukung format: <strong>Excel (.xlsx)</strong>, <strong>CSV (.csv)</strong>, dan{' '}
                  <strong>Word (.docx)</strong>
                </p>
              </div>

              <div className="pt-2">
                <label className="inline-flex items-center gap-2 px-5 py-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] text-xs font-bold rounded-xl hover:opacity-95 transition-colors cursor-pointer shadow-xs">
                  <FileCode className="w-4 h-4" />
                  <span>{isImporting ? 'Memproses File...' : 'Pilih File Komputer...'}</span>
                  <input
                    type="file"
                    accept=".xlsx,.csv,.docx,.txt"
                    onChange={handleFileUpload}
                    disabled={isImporting}
                    className="hidden"
                  />
                </label>
              </div>

              {importFileName && (
                <div className="text-xs font-mono-code text-[var(--accent-lime)] pt-2 font-bold flex items-center justify-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>File Terpilih: {importFileName}</span>
                </div>
              )}
            </div>
          </div>

          {parsedPreview.length > 0 && (
            <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-6 sm:p-8 rounded-3xl space-y-6 shadow-xs animate-fadeIn">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono-code text-[var(--accent-lime)] font-bold uppercase">
                    <Sparkles className="w-4 h-4" />
                    <span>HASIL PEMETAAN &amp; PRATINJAU IMPOR ({parsedPreview.length} SOAL)</span>
                  </div>
                  <h3 className="text-lg font-bold text-[var(--text-primary)] mt-1">
                    Verifikasi Sebelum Disimpan ke Bank Soal
                  </h3>
                </div>

                <button
                  onClick={handleCommitImport}
                  className="px-5 py-3 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl text-xs font-bold font-poppins flex items-center justify-center gap-2 hover:opacity-95 transition-all cursor-pointer shadow-xs shrink-0"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Simpan {parsedPreview.filter(p => p.isValid).length} Soal Terverifikasi</span>
                </button>
              </div>

              <div className="overflow-x-auto border border-[var(--border-subtle)] rounded-2xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[var(--bg-panel-muted)] border-b border-[var(--border-subtle)] font-mono-code text-[var(--text-muted)] text-[10px] uppercase">
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5">Materi &amp; Submateri</th>
                      <th className="p-3.5">Pertanyaan</th>
                      <th className="p-3.5">Pilihan A - E</th>
                      <th className="p-3.5">Kunci</th>
                      <th className="p-3.5">Pembahasan</th>
                      <th className="p-3.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] font-poppins">
                    {parsedPreview.map(item => (
                      <tr
                        key={item.tempId}
                        className={`hover:bg-[var(--bg-panel-muted)]/50 transition-colors ${
                          !item.isValid ? 'bg-red-50/30 dark:bg-red-950/20' : ''
                        }`}
                      >
                        <td className="p-3.5 whitespace-nowrap">
                          {item.isValid ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 rounded-lg text-[10px] font-mono-code font-bold">
                              <CheckCircle2 className="w-3 h-3" /> Sah
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/30 rounded-lg text-[10px] font-mono-code font-bold"
                              title={item.warnings.join(', ')}
                            >
                              <AlertTriangle className="w-3 h-3" /> Periksa
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <strong className="block text-[var(--text-primary)]">{item.materi}</strong>
                          <span className="text-[10px] font-mono-code text-[var(--text-muted)]">{item.submateri}</span>
                        </td>
                        <td className="p-3.5 max-w-xs font-semibold text-[var(--text-primary)]">
                          <p className="line-clamp-2">{item.questionText || <em className="text-red-500">Kosong</em>}</p>
                        </td>
                        <td className="p-3.5 text-[11px] font-mono-code">
                          <div>A: {item.optA || '—'}</div>
                          <div>B: {item.optB || '—'}</div>
                          <div>C: {item.optC || '—'}</div>
                          <div>D: {item.optD || '—'}</div>
                          {item.optE && <div>E: {item.optE}</div>}
                        </td>
                        <td className="p-3.5 whitespace-nowrap font-mono-code">
                          <span className="px-2 py-1 bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] border border-[var(--accent-lime)]/30 font-bold rounded">
                            {item.correctKey || '?'}
                          </span>
                        </td>
                        <td className="p-3.5 max-w-xs text-[11px] text-[var(--text-muted)]">
                          <p className="line-clamp-2">{item.explanation || 'Belum ada pembahasan'}</p>
                        </td>
                        <td className="p-3.5 whitespace-nowrap text-right font-mono-code">
                          <button
                            type="button"
                            onClick={() => setEditingPreviewItem({ ...item })}
                            className="px-2.5 py-1 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] text-[var(--text-primary)] rounded hover:text-[var(--accent-lime)] transition-colors text-[10px] cursor-pointer"
                          >
                            Edit Baris
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
         SECTION 4: MANAJEMEN LATIHAN (UPLOAD PDF/WORD/GAMBAR, KUNCI/BUKA, JADWAL, STATUS)
      ========================================================================= */}
      {activeMenu === 'exercises' && (
        <div className="space-y-4 animate-fadeIn">
          <div>
            <button
              type="button"
              onClick={() => setActiveMenu('catalog')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-xl cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Bank Soal</span>
            </button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Form Tambah / Edit Latihan (6 cols) */}
          <div className="lg:col-span-6 bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-6 sm:p-7 rounded-3xl space-y-5 shadow-xs">
            <div className="border-b border-[var(--border-subtle)] pb-4 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-mono-code text-[var(--accent-lime)] uppercase tracking-wider font-bold">
                  MANAJEMEN LATIHAN · FILE &amp; JADWAL
                </span>
                <h3 className="text-lg font-extrabold text-[var(--text-primary)] font-display mt-0.5">
                  {editingExerciseId ? 'Edit & Perbarui Latihan' : 'Buat / Unggah Latihan Baru'}
                </h3>
              </div>
              {editingExerciseId && (
                <button
                  type="button"
                  onClick={resetExerciseForm}
                  className="text-xs font-mono-code text-red-500 hover:underline font-bold cursor-pointer"
                >
                  ✕ Batal Edit
                </button>
              )}
            </div>

            <form onSubmit={handleSaveExercise} className="space-y-4 text-xs">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                  Judul Latihan / Lembar Kerja
                </label>
                <input
                  type="text"
                  required
                  value={exTitle}
                  onChange={e => setExTitle(e.target.value)}
                  placeholder="Contoh: Latihan Mandiri Bab 1 — Sifat Eksponen"
                  className="w-full p-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl outline-none focus:border-[var(--accent-lime)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                    Materi Bab
                  </label>
                  <select
                    value={exCaseId}
                    onChange={e => {
                      setExCaseId(e.target.value);
                      setExQuestionIds([]);
                    }}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl outline-none"
                  >
                    {cases.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                    Status Latihan
                  </label>
                  <select
                    value={exStatus}
                    onChange={e => setExStatus(e.target.value as ExerciseStatus)}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl outline-none"
                  >
                    <option value="draft">Draft (Disembunyikan)</option>
                    <option value="active">Aktif (Terbuka untuk Siswa)</option>
                    <option value="locked">Dikunci (Tidak Bisa Dikerjakan)</option>
                    <option value="completed">Selesai (Ditutup)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                  Instruksi Pengerjaan untuk Siswa
                </label>
                <textarea
                  rows={2}
                  value={exDescription}
                  onChange={e => setExDescription(e.target.value)}
                  placeholder="Tuliskan petunjuk pengerjaan atau format pengumpulan jawaban..."
                  className="w-full p-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl outline-none focus:border-[var(--accent-lime)]"
                />
              </div>

              {/* Upload / Replace File Latihan (PDF, Word, Gambar) */}
              <div className="p-4 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Upload className="w-4 h-4 text-[var(--accent-lime)]" />
                    <span>File Lampiran Latihan (PDF, Word, Gambar · Maks 3 MB)</span>
                  </span>
                  {exFileDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setExFileName(undefined);
                        setExFileType(undefined);
                        setExFileSize(undefined);
                        setExFileDataUrl(undefined);
                      }}
                      className="text-[11px] text-red-500 hover:underline font-semibold cursor-pointer"
                    >
                      Hapus File
                    </button>
                  )}
                </div>

                <label className="flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent-lime)] rounded-xl cursor-pointer text-xs font-semibold text-[var(--text-primary)] transition-colors">
                  <Paperclip className="w-4 h-4 text-[var(--accent-lime)]" />
                  <span>{exFileName ? `Ganti File (${exFileName})` : 'Unggah File PDF / Word (.docx) / Gambar'}</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp"
                    onChange={handleExerciseFileUpload}
                    className="hidden"
                  />
                </label>

                {exFileName && (
                  <p className="text-[11px] font-mono-code text-[var(--accent-lime)] flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      Terpasang: {exFileName} ({formatFileSize(exFileSize)})
                    </span>
                  </p>
                )}
              </div>

              {/* Schedule & Deadline */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1.5 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[var(--accent-lime)]" />
                    <span>Jadwal Mulai (Opsional)</span>
                  </label>
                  <input
                    type="datetime-local"
                    value={exStartAt}
                    onChange={e => setExStartAt(e.target.value)}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl outline-none font-mono-code"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1.5 flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Batas Pengumpulan</span>
                  </label>
                  <input
                    type="datetime-local"
                    value={exDeadlineAt}
                    onChange={e => setExDeadlineAt(e.target.value)}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl outline-none font-mono-code"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                    Durasi (Menit)
                  </label>
                  <input
                    type="number"
                    min={5}
                    value={exDuration}
                    onChange={e => setExDuration(parseInt(e.target.value, 10) || 45)}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl outline-none font-mono-code"
                  />
                </div>
                <div className="flex flex-col justify-end gap-2">
                  <label className="flex items-center gap-2 cursor-pointer text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      checked={exShuffle}
                      onChange={e => setExShuffle(e.target.checked)}
                      className="w-4 h-4 accent-lime-400"
                    />
                    <Shuffle className="w-3.5 h-3.5 text-[var(--accent-lime)]" />
                    <span>Acak Urutan Soal</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      checked={exAllowLate}
                      onChange={e => setExAllowLate(e.target.checked)}
                      className="w-4 h-4 accent-lime-400"
                    />
                    <span>Izinkan kumpul lewat batas waktu</span>
                  </label>
                </div>
              </div>

              {/* Target Classes */}
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                  Target Kelas
                </label>
                <div className="flex flex-wrap gap-2">
                  {classes.map(cls => (
                    <button
                      key={cls.code}
                      type="button"
                      onClick={() => {
                        if (exTargetClasses.includes(cls.code)) {
                          setExTargetClasses(prev => prev.filter(c => c !== cls.code));
                        } else {
                          setExTargetClasses(prev => [...prev, cls.code]);
                        }
                      }}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-mono-code cursor-pointer ${
                        exTargetClasses.includes(cls.code)
                          ? 'border-[var(--accent-lime)] bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel-muted)] text-[var(--text-muted)]'
                      }`}
                    >
                      {cls.name} ({cls.code})
                    </button>
                  ))}
                </div>
              </div>

              {/* Optional Bank Soal Link */}
              {exCase && exCase.questions.length > 0 && (
                <div className="p-3.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-2xl space-y-2">
                  <span className="font-semibold text-[var(--text-primary)] block">
                    Sertakan Soal dari Bank Soal ({exQuestionIds.length} dipilih · opsional jika hanya unggah file)
                  </span>
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                    {exCase.questions.map((q, i) => (
                      <label
                        key={q.id}
                        className="flex items-start gap-2 text-[11px] text-[var(--text-secondary)] cursor-pointer p-1.5 rounded hover:bg-[var(--bg-panel)]"
                      >
                        <input
                          type="checkbox"
                          checked={exQuestionIds.includes(q.id)}
                          onChange={() => {
                            setExQuestionIds(prev =>
                              prev.includes(q.id) ? prev.filter(id => id !== q.id) : [...prev, q.id]
                            );
                          }}
                          className="mt-0.5 accent-lime-400"
                        />
                        <span className="line-clamp-1">
                          <strong>#{i + 1}</strong> [{q.questionType === 'essay' ? 'Essay' : q.questionType === 'file_upload' ? 'File' : 'PG'}] {q.q}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="submit"
                className="w-full py-3.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl font-bold font-display text-sm tracking-wider uppercase flex items-center justify-center gap-2 hover:opacity-95 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{editingExerciseId ? 'Simpan Perubahan Latihan' : 'Simpan Latihan'}</span>
              </button>
            </form>
          </div>

          {/* Daftar Latihan (6 cols) */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-5 rounded-2xl flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-mono-code text-[var(--accent-lime)] font-bold uppercase block">
                  DAFTAR LATIHAN &amp; STATUS AKSES SISWA
                </span>
                <h4 className="text-base font-bold text-[var(--text-primary)]">
                  Kelola Kunci, Jadwal &amp; File Latihan ({exercises.length})
                </h4>
              </div>

              <select
                value={exFilterStatus}
                onChange={e => setExFilterStatus(e.target.value as 'all' | ExerciseStatus)}
                className="p-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-xs font-mono-code text-[var(--text-primary)] rounded-xl outline-none"
              >
                <option value="all">Semua Status</option>
                <option value="draft">Draft</option>
                <option value="active">Aktif</option>
                <option value="locked">Dikunci</option>
                <option value="completed">Selesai</option>
              </select>
            </div>

            {exercises.filter(e => exFilterStatus === 'all' || e.status === exFilterStatus).length === 0 ? (
              <div className="p-10 text-center bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-2xl text-xs font-mono-code text-[var(--text-muted)]">
                Belum ada latihan yang dibuat. Gunakan formulir di sebelah kiri untuk mengunggah file atau membuat latihan baru.
              </div>
            ) : (
              <div className="space-y-3.5">
                {exercises
                  .filter(e => exFilterStatus === 'all' || e.status === exFilterStatus)
                  .map(ex => {
                    const badge = getExerciseStatusBadge(ex.status);
                    const caseObj = cases.find(c => c.id === ex.caseId);

                    return (
                      <div
                        key={ex.id}
                        className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-5 rounded-2xl space-y-3.5 shadow-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-mono-code font-bold ${badge.cls}`}>
                                {badge.label}
                              </span>
                              <span className="text-[10px] font-mono-code text-[var(--accent-lime)] font-bold">
                                MODUL: {caseObj?.title || 'Umum'}
                              </span>
                            </div>
                            <h5 className="font-bold text-base text-[var(--text-primary)]">{ex.title}</h5>
                            {ex.description && (
                              <p className="text-xs text-[var(--text-secondary)] mt-1">{ex.description}</p>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono-code text-[var(--text-muted)] bg-[var(--bg-panel-muted)] p-3 rounded-xl">
                          <div>Kelas: <strong className="text-[var(--text-primary)]">{ex.targetClassCodes.join(', ')}</strong></div>
                          <div>Soal Terkait: <strong className="text-[var(--text-primary)]">{ex.questionIds.length} butir</strong> {ex.shuffleQuestions ? '(Acak)' : ''}</div>
                          <div>Mulai: <strong className="text-[var(--text-primary)]">{ex.startAt ? new Date(ex.startAt).toLocaleString('id-ID') : 'Langsung'}</strong></div>
                          <div>Batas: <strong className="text-[var(--text-primary)]">{ex.deadlineAt ? new Date(ex.deadlineAt).toLocaleString('id-ID') : 'Tanpa batas'}</strong></div>
                        </div>

                        {ex.fileName && ex.fileDataUrl && isSafeFileUrl(ex.fileDataUrl) && (
                          <div className="flex items-center justify-between gap-2 p-2.5 border border-[var(--border-subtle)] rounded-xl text-xs bg-[var(--bg-canvas)]">
                            <span className="truncate font-mono-code text-[var(--text-primary)] flex items-center gap-2">
                              <FileText className="w-4 h-4 text-[var(--accent-lime)] shrink-0" />
                              <span className="truncate">{ex.fileName} ({formatFileSize(ex.fileSize)})</span>
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setPreviewExerciseFile(ex)}
                                className="px-2.5 py-1 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] rounded-lg text-[11px] font-mono-code cursor-pointer"
                              >
                                Lihat
                              </button>
                              <a
                                href={ex.fileDataUrl}
                                download={ex.fileName}
                                className="px-2.5 py-1 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] rounded-lg text-[11px] font-mono-code flex items-center gap-1"
                              >
                                <Download className="w-3 h-3" /> Unduh
                              </a>
                            </div>
                          </div>
                        )}

                        {/* Status & CRUD Controls */}
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
                          {ex.status !== 'active' && (
                            <button
                              type="button"
                              onClick={() => {
                                updateExerciseStatus(ex.id, 'active');
                                showToast(`Latihan "${ex.title}" dibuka (Aktif) untuk siswa.`);
                              }}
                              className="px-3 py-1.5 bg-emerald-500/15 border border-emerald-500/40 text-emerald-500 hover:bg-emerald-500/25 rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer"
                            >
                              <Unlock className="w-3.5 h-3.5" />
                              <span>Buka / Aktifkan</span>
                            </button>
                          )}

                          {ex.status !== 'locked' && (
                            <button
                              type="button"
                              onClick={() => {
                                updateExerciseStatus(ex.id, 'locked');
                                showToast(`Latihan "${ex.title}" dikunci. Siswa tidak dapat mengerjakan.`);
                              }}
                              className="px-3 py-1.5 bg-red-500/10 border border-red-500/40 text-red-500 hover:bg-red-500/20 rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>Kunci</span>
                            </button>
                          )}

                          {ex.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => {
                                updateExerciseStatus(ex.id, 'completed');
                                showToast(`Latihan "${ex.title}" ditandai Selesai.`);
                              }}
                              className="px-3 py-1.5 border border-sky-500/40 text-sky-400 hover:bg-sky-500/10 rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Selesai</span>
                            </button>
                          )}

                          {ex.status !== 'draft' && (
                            <button
                              type="button"
                              onClick={() => {
                                updateExerciseStatus(ex.id, 'draft');
                                showToast(`Latihan "${ex.title}" dikembalikan ke Draft.`);
                              }}
                              className="px-3 py-1.5 border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-xl font-medium cursor-pointer"
                            >
                              Draft
                            </button>
                          )}

                          <div className="ml-auto flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleStartEditExercise(ex)}
                              className="px-3 py-1.5 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] text-[var(--text-primary)] rounded-xl flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit / Ganti File</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteExercise(ex)}
                              className="px-3 py-1.5 border border-[var(--border-subtle)] hover:border-red-500 text-red-500 rounded-xl flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
        </div>
      )}

      {/* =========================================================================
         SECTION 5: BUAT ASESMEN (DENGAN ACAK SOAL & JADWAL)
      ========================================================================= */}
      {activeMenu === 'assessment' && (
        <div className="space-y-4 animate-fadeIn font-poppins">
          <div>
            <button
              type="button"
              onClick={() => setActiveMenu('catalog')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--border-subtle)] hover:border-[var(--accent-lime)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-xl cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Bank Soal</span>
            </button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-6 sm:p-8 rounded-3xl space-y-6 shadow-xs">
            <div className="border-b border-[var(--border-subtle)] pb-4">
              <span className="text-[10px] font-mono-code text-[var(--accent-lime)] uppercase tracking-wider font-bold">
                PENERBIT MODUL · BUAT ASESMEN DIAGNOSTIK
              </span>
              <h3 className="text-xl font-extrabold text-[var(--text-primary)] font-display tracking-tight mt-0.5">
                Konfigurasi Jadwal, Pengacakan &amp; Keamanan Asesmen
              </h3>
            </div>

            <form onSubmit={handleCreateAssessmentSubmit} className="space-y-5 text-xs">
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                  Judul Asesmen Diagnostik
                </label>
                <input
                  type="text"
                  required
                  value={asmTitle}
                  onChange={e => setAsmTitle(e.target.value)}
                  placeholder="Contoh: Asesmen Diagnostik Bab 1 — Eksponen"
                  className="w-full p-3.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-sm rounded-xl outline-none focus:border-[var(--accent-lime)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                    Materi Kasus Matematika
                  </label>
                  <select
                    value={asmCaseId}
                    onChange={e => {
                      setAsmCaseId(e.target.value);
                      setSelectedQuestionIdsForAsm([]);
                    }}
                    className="w-full p-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs rounded-xl outline-none focus:border-[var(--accent-lime)]"
                  >
                    {cases.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.questions.length} Soal)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                    Durasi (Menit)
                  </label>
                  <input
                    type="number"
                    value={asmDuration}
                    onChange={e => setAsmDuration(parseInt(e.target.value, 10) || 45)}
                    className="w-full p-3 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] text-xs font-mono-code rounded-xl outline-none focus:border-[var(--accent-lime)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                    KKM / Nilai Lulus (%)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={asmPassingScore}
                    onChange={e => setAsmPassingScore(parseInt(e.target.value, 10) || 75)}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl font-mono-code"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                    Jadwal Mulai
                  </label>
                  <input
                    type="datetime-local"
                    value={asmStartAt}
                    onChange={e => setAsmStartAt(e.target.value)}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl font-mono-code"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                    Batas Waktu
                  </label>
                  <input
                    type="datetime-local"
                    value={asmDeadlineAt}
                    onChange={e => setAsmDeadlineAt(e.target.value)}
                    className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] text-[var(--text-primary)] rounded-xl font-mono-code"
                  />
                </div>
              </div>

              {/* Shuffle Questions Toggle */}
              <label className="flex items-center gap-2.5 p-3.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={asmShuffle}
                  onChange={e => setAsmShuffle(e.target.checked)}
                  className="w-4 h-4 accent-lime-400"
                />
                <Shuffle className="w-4 h-4 text-[var(--accent-lime)]" />
                <span className="font-semibold text-[var(--text-primary)]">
                  Aktifkan Pengacakan Urutan Soal untuk Setiap Siswa
                </span>
              </label>

              {/* Target Class Selection */}
              <div>
                <label className="block text-[var(--text-secondary)] font-semibold mb-1.5">
                  Target Kelas Peserta Asesmen
                </label>
                <div className="flex flex-wrap gap-2 pt-1">
                  {classes.map(cls => (
                    <button
                      key={cls.code}
                      type="button"
                      onClick={() => {
                        if (asmTargetClasses.includes(cls.code)) {
                          setAsmTargetClasses(prev => prev.filter(c => c !== cls.code));
                        } else {
                          setAsmTargetClasses(prev => [...prev, cls.code]);
                        }
                      }}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-mono-code transition-all cursor-pointer ${
                        asmTargetClasses.includes(cls.code)
                          ? 'border-[var(--accent-lime)] bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-bold'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel-muted)] text-[var(--text-muted)]'
                      }`}
                    >
                      {cls.name} ({cls.code})
                    </button>
                  ))}
                </div>
              </div>

              {/* Security Policy */}
              <div className="p-4 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-2xl space-y-3">
                <div className="flex items-center gap-2 text-[var(--accent-lime)] font-bold text-xs font-mono-code">
                  <Lock className="w-4 h-4" />
                  <span>KEBIJAKAN RILIS KUNCI JAWABAN &amp; PEMBAHASAN</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label
                    className={`p-3 border rounded-xl flex items-start gap-2.5 cursor-pointer transition-colors ${
                      asmFeedbackPolicy === 'after_deadline'
                        ? 'border-[var(--accent-lime)] bg-[var(--bg-panel)]'
                        : 'border-[var(--border-subtle)] opacity-70'
                    }`}
                  >
                    <input
                      type="radio"
                      name="feedbackPolicy"
                      checked={asmFeedbackPolicy === 'after_deadline'}
                      onChange={() => setAsmFeedbackPolicy('after_deadline')}
                      className="mt-1"
                    />
                    <div>
                      <strong className="block text-xs text-[var(--text-primary)]">
                        Setelah Tenggat Waktu (Aman)
                      </strong>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                        Kunci jawaban disembunyikan sampai batas waktu selesai.
                      </p>
                    </div>
                  </label>

                  <label
                    className={`p-3 border rounded-xl flex items-start gap-2.5 cursor-pointer transition-colors ${
                      asmFeedbackPolicy === 'immediate'
                        ? 'border-[var(--accent-lime)] bg-[var(--bg-panel)]'
                        : 'border-[var(--border-subtle)] opacity-70'
                    }`}
                  >
                    <input
                      type="radio"
                      name="feedbackPolicy"
                      checked={asmFeedbackPolicy === 'immediate'}
                      onChange={() => setAsmFeedbackPolicy('immediate')}
                      className="mt-1"
                    />
                    <div>
                      <strong className="block text-xs text-[var(--text-primary)]">
                        Seketika Selesai Submit
                      </strong>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
                        Siswa langsung melihat pembahasan begitu kirim jawaban.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-4 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl font-bold font-display text-sm tracking-wider uppercase flex items-center justify-center gap-2 hover:opacity-95 transition-all cursor-pointer shadow-xs"
              >
                <CheckSquare className="w-4 h-4" />
                <span>Terbitkan Asesmen ke Kelas</span>
              </button>
            </form>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-5 rounded-2xl">
              <span className="text-[10px] font-mono-code text-[var(--accent-lime)] font-bold uppercase block">
                DAFTAR ASESMEN TERBIT
              </span>
              <h4 className="text-sm font-bold text-[var(--text-primary)] font-display">
                Asesmen Diagnostik ({assessments.length})
              </h4>
            </div>

            <div className="space-y-3">
              {assessments.map(asm => (
                <div
                  key={asm.id}
                  className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] p-5 rounded-2xl space-y-3 shadow-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="font-bold text-sm text-[var(--text-primary)] font-display">{asm.title}</h5>
                    <button
                      type="button"
                      onClick={() => {
                        toggleAssessmentActive(asm.id);
                        showToast(
                          asm.isActive
                            ? `Asesmen "${asm.title}" dikunci (Nonaktif).`
                            : `Asesmen "${asm.title}" dibuka kembali (Aktif).`
                        );
                      }}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-mono-code font-bold cursor-pointer transition-colors ${
                        asm.isActive
                          ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/30'
                          : 'bg-red-500/10 text-red-500 border border-red-500/30'
                      }`}
                    >
                      {asm.isActive ? '● AKTIF (BUKA)' : '○ DIKUNCI'}
                    </button>
                  </div>

                  <div className="text-xs text-[var(--text-muted)] font-mono-code space-y-1">
                    <div>
                      Durasi: <strong>{asm.durationMinutes} Menit</strong> · KKM: <strong>{asm.passingScore}%</strong>
                      {asm.shuffleQuestions && (
                        <span className="ml-2 text-[var(--accent-lime)] font-bold">· Soal Diacak</span>
                      )}
                    </div>
                    <div>
                      Target Kelas: <strong>{asm.targetClassCodes.join(', ')}</strong>
                    </div>
                    <div>
                      Kebijakan: <strong>{asm.feedbackDisclosure === 'after_deadline' ? 'Setelah Tenggat' : 'Seketika Kirim'}</strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        </div>
      )}

      {/* =========================================================================
         MODAL: PRATINJAU SOAL SEBELUM DITERBITKAN
      ========================================================================= */}
      {previewQuestion && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-3xl w-full max-w-2xl p-6 space-y-5 animate-fadeIn">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <span className="text-[10px] font-mono-code text-[var(--accent-lime)] uppercase font-bold block">
                  PRATINJAU TAMPILAN SISWA · {previewQuestion.caseTitle}
                </span>
                <h3 className="text-lg font-bold text-[var(--text-primary)] mt-0.5">
                  Preview Soal ({getQuestionTypeBadge(previewQuestion.q.questionType).label})
                </h3>
              </div>
              <button
                onClick={() => setPreviewQuestion(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-2xl space-y-4">
              <div className="flex items-center justify-between text-xs font-mono-code text-[var(--text-muted)]">
                <span>Topik: {previewQuestion.q.submateri || 'Umum'}</span>
                <span className="text-[var(--accent-lime)] font-bold">
                  Poin: {formatScoreValue(resolveQuestionMaxScore(previewQuestion.q.score, previewQuestion.q.questionType))}
                </span>
              </div>
              <div className="text-base font-medium text-[var(--text-primary)] leading-relaxed">
                <MathRenderer text={previewQuestion.q.q} />
              </div>

              {previewQuestion.q.images && previewQuestion.q.images.length > 0 && (
                <div className="flex flex-wrap gap-3 pt-1">
                  {previewQuestion.q.images.map(img => (
                    <img
                      key={img.id}
                      src={img.dataUrl}
                      alt={img.name}
                      className="max-h-56 rounded-xl border border-[var(--border-subtle)]"
                    />
                  ))}
                </div>
              )}

              {previewQuestion.q.attachmentUrl && isSafeFileUrl(previewQuestion.q.attachmentUrl) && (
                <div className="pt-2">
                  {isImageFileType(previewQuestion.q.attachmentType, previewQuestion.q.attachmentName) ? (
                    <img
                      src={previewQuestion.q.attachmentUrl}
                      alt={previewQuestion.q.attachmentName || 'Lampiran'}
                      className="max-h-64 rounded-xl border border-[var(--border-subtle)]"
                    />
                  ) : (
                    <div className="p-3 border border-[var(--border-subtle)] rounded-xl text-xs font-mono-code">
                      Lampiran Dokumen: {previewQuestion.q.attachmentName}
                    </div>
                  )}
                </div>
              )}

              {(previewQuestion.q.questionType || 'mc') === 'mc' && (
                <div className="space-y-2 pt-2">
                  {previewQuestion.q.opts.map((opt, idx) => (
                    <div
                      key={idx}
                      className={`p-3 border rounded-xl text-xs flex items-center gap-3 ${
                        idx === previewQuestion.q.correct
                          ? 'border-[var(--accent-lime)] bg-[var(--accent-lime-bg)] text-[var(--text-primary)] font-semibold'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <span className="w-6 h-6 rounded-lg border border-[var(--border-strong)] flex items-center justify-center font-mono-code font-bold shrink-0">
                        {String.fromCharCode(65 + idx)}
                      </span>
                      <div className="flex-1">
                        <MathRenderer text={opt} inline />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {previewQuestion.q.questionType === 'true_false' && (
                <div className="grid grid-cols-2 gap-2.5 pt-2 text-xs">
                  {['Benar', 'Salah'].map((lbl, idx) => (
                    <div
                      key={lbl}
                      className={`p-3 border rounded-xl text-center font-bold ${
                        previewQuestion.q.correct === idx
                          ? 'border-[var(--accent-lime)] bg-[var(--accent-lime-bg)] text-[var(--accent-lime)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {lbl}
                    </div>
                  ))}
                </div>
              )}

              {previewQuestion.q.questionType === 'short_answer' && (
                <div className="p-3 border border-dashed border-[var(--border-strong)] rounded-xl text-xs space-y-1.5">
                  <span className="text-[var(--text-muted)] block">[Kotak isian singkat siswa akan tampil di sini]</span>
                  {previewQuestion.q.acceptedAnswers && previewQuestion.q.acceptedAnswers.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[var(--text-muted)] font-mono-code">Jawaban diterima:</span>
                      {previewQuestion.q.acceptedAnswers.map((a, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 rounded bg-[var(--accent-lime-bg)] text-[var(--accent-lime)] font-semibold"
                        >
                          <MathRenderer text={a} inline />
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {previewQuestion.q.questionType === 'essay' && (
                <div className="p-3 border border-dashed border-[var(--border-strong)] rounded-xl text-xs text-[var(--text-muted)]">
                  [Kotak jawaban uraian / esai siswa akan tampil di sini]
                </div>
              )}

              {previewQuestion.q.questionType === 'file_upload' && (
                <div className="p-3 border border-dashed border-[var(--border-strong)] rounded-xl text-xs text-[var(--text-muted)]">
                  [Tombol unggah file PDF / Word / Gambar jawaban siswa akan tampil di sini]
                </div>
              )}

              {previewQuestion.q.explain && (
                <div className="pt-3 border-t border-[var(--border-subtle)] text-xs space-y-1">
                  <span className="font-mono-code text-[10px] uppercase font-bold text-[var(--text-muted)] block">
                    KUNCI / RUBRIK JAWABAN (PANDUAN AI):
                  </span>
                  <div className="text-[var(--text-secondary)]">
                    <MathRenderer text={previewQuestion.q.explain} />
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                onClick={() => setPreviewQuestion(null)}
                className="px-5 py-2.5 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl text-xs font-bold uppercase cursor-pointer"
              >
                Tutup Pratinjau
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
         MODAL: PREVIEW FILE LATIHAN
      ========================================================================= */}
      {previewExerciseFile && previewExerciseFile.fileDataUrl && isSafeFileUrl(previewExerciseFile.fileDataUrl) && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-3xl w-full max-w-3xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <span className="text-[10px] font-mono-code text-[var(--accent-lime)] uppercase block">
                  PRATINJAU FILE LATIHAN
                </span>
                <h3 className="text-base font-bold text-[var(--text-primary)]">{previewExerciseFile.fileName}</h3>
              </div>
              <button
                onClick={() => setPreviewExerciseFile(null)}
                className="p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isImageFileType(previewExerciseFile.fileType, previewExerciseFile.fileName) ? (
              <img
                src={previewExerciseFile.fileDataUrl}
                alt={previewExerciseFile.fileName}
                className="max-h-[480px] mx-auto rounded-xl border border-[var(--border-subtle)]"
              />
            ) : previewExerciseFile.fileType === 'application/pdf' ? (
              <iframe
                src={previewExerciseFile.fileDataUrl}
                title={previewExerciseFile.fileName}
                className="w-full h-[480px] rounded-xl border border-[var(--border-subtle)] bg-white"
              />
            ) : (
              <div className="p-8 text-center bg-[var(--bg-canvas)] border border-[var(--border-subtle)] rounded-2xl space-y-3">
                <FileText className="w-10 h-10 text-[var(--accent-lime)] mx-auto" />
                <p className="text-xs text-[var(--text-secondary)]">
                  Dokumen Word ({previewExerciseFile.fileName}) siap diunduh untuk dibuka di perangkat Anda.
                </p>
                <a
                  href={previewExerciseFile.fileDataUrl}
                  download={previewExerciseFile.fileName}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] rounded-xl text-xs font-bold"
                >
                  <Download className="w-4 h-4" /> Unduh Dokumen
                </a>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
         MODAL: EDIT BARIS PRATINJAU IMPOR
      ========================================================================= */}
      {editingPreviewItem && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-3xl w-full max-w-lg p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <h3 className="text-base font-bold text-[var(--text-primary)]">Edit Soal Hasil Impor</h3>
              <button onClick={() => setEditingPreviewItem(null)} className="cursor-pointer">
                <X className="w-5 h-5 text-[var(--text-muted)]" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Pertanyaan</label>
                <textarea
                  rows={3}
                  value={editingPreviewItem.questionText}
                  onChange={e =>
                    setEditingPreviewItem({ ...editingPreviewItem, questionText: e.target.value })
                  }
                  className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Opsi E (Opsional)</label>
                <input
                  type="text"
                  value={editingPreviewItem.optE || ''}
                  onChange={e =>
                    setEditingPreviewItem({ ...editingPreviewItem, optE: e.target.value })
                  }
                  placeholder="Isi pilihan E jika soal memiliki 5 opsi"
                  className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[var(--text-secondary)] mb-1">Kunci Jawaban (A/B/C/D/E)</label>
                <select
                  value={editingPreviewItem.correctKey}
                  onChange={e =>
                    setEditingPreviewItem({
                      ...editingPreviewItem,
                      correctKey: e.target.value as 'A' | 'B' | 'C' | 'D' | 'E',
                    })
                  }
                  className="w-full p-2.5 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-[var(--text-primary)]"
                >
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                  <option value="D">D</option>
                  <option value="E">E</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPreviewItem(null)}
                className="px-4 py-2 border border-[var(--border-subtle)] rounded-xl text-[var(--text-muted)] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setParsedPreview(prev =>
                    prev.map(p =>
                      p.tempId === editingPreviewItem.tempId
                        ? {
                            ...editingPreviewItem,
                            isValid: Boolean(editingPreviewItem.questionText && editingPreviewItem.correctKey),
                            warnings: [],
                          }
                        : p
                    )
                  );
                  setEditingPreviewItem(null);
                  showToast('Baris pratinjau diperbarui.');
                }}
                className="px-4 py-2 bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)] font-bold rounded-xl cursor-pointer"
              >
                Simpan Perubahan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
         MODAL: KONFIRMASI HAPUS (MENGGANTIKAN WINDOW.CONFIRM)
      ========================================================================= */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[var(--bg-panel)] border border-[var(--border-strong)] rounded-3xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-[var(--text-primary)]">{confirmModal.title}</h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{confirmModal.message}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-muted)] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="px-4 py-2 bg-red-600 text-white font-bold rounded-xl text-xs cursor-pointer hover:bg-red-500"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
