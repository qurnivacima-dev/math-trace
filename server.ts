import dotenv from 'dotenv';
dotenv.config({ override: true });
import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { fileURLToPath } from 'url';
import multer from 'multer';
import ExcelJS from 'exceljs';
import mammoth from 'mammoth';
import { GoogleGenAI, Type } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://vsekanmvnnywzdoyvpsm.supabase.co';
const supabaseKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_qyDlRsPRDtgdSKL10_GDqA_9nBDXP5F';
const supabaseServer = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '1mb' }));

const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'RATE_LIMITED', message: 'Terjadi terlalu banyak percobaan login. Coba lagi beberapa menit kemudian.' },
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
});

app.use('/api/', apiLimiter);

// Persistent database path
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'database.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Initial seed data
const INITIAL_DB = {
  users: [
    {
      id: "usr_admin_01",
      username: "admin",
      password: "admin123",
      role: "admin",
      name: "Administrator Utama",
      email: "admin1@mathtrace.edu",
      createdAt: "2026-11-01T08:00:00.000Z",
      status: "active"
    },
    {
      id: "usr_guru_01",
      username: "guru1",
      password: "guru123",
      role: "guru",
      name: "Bapak Guru Matematika, S.Pd.",
      email: "guru1@mathtrace.edu",
      assignedClasses: ["12345E", "MTH-XA-2026"],
      createdAt: "2026-11-01T08:30:00.000Z",
      status: "active"
    },
    {
      id: "usr_siswa_01",
      username: "siswa1",
      password: "siswa123",
      role: "siswa",
      name: "Siswa Pengguna 1",
      classCode: "12345E",
      className: "X-A",
      createdAt: "2026-11-01T09:00:00.000Z",
      status: "active"
    }
  ],
  classes: [
    {
      code: "12345E",
      name: "X-A",
      grade: "Kelas X SMA / Fase E",
      academicYear: "2025/2026",
      isActive: true,
      teacherId: "usr_guru_01",
      studentCount: 0,
      students: []
    },
    {
      code: "MTH-XA-2026",
      name: "X-B",
      grade: "Kelas X SMA / Fase E",
      academicYear: "2025/2026",
      isActive: true,
      teacherId: "usr_guru_01",
      studentCount: 0,
      students: []
    },
    {
      code: "FASE-E10",
      name: "X-MIPA 1",
      grade: "Kelas X SMA / Fase E",
      academicYear: "2025/2026",
      isActive: true,
      studentCount: 0,
      students: []
    }
  ],
  auditLogs: [
    { id: "log-1", timestamp: new Date().toISOString(), actor: "System", action: "PLATFORM_READY", details: "Sistem Asesmen MATH:TRACE Aktif & Terverifikasi" }
  ]
};

const DEFAULT_DETECTION_RULES = [
  { id: 'login_gagal_berulang', nama: 'Login Gagal Berulang', deskripsi: 'Mendeteksi percobaan login gagal berulang pada satu akun atau satu IP.', aktif: true, ambang_nilai: 5, jendela_menit: 10, keparahan: 'Tinggi' },
  { id: 'banyak_ip', nama: 'Login Banyak IP / Perangkat', deskripsi: 'Satu akun masuk dari beberapa alamat IP atau perangkat berbeda dalam waktu singkat.', aktif: true, ambang_nilai: 3, jendela_menit: 15, keparahan: 'Tinggi' },
  { id: 'ujian_terlalu_cepat', nama: 'Pengiriman Ujian Terlalu Cepat', deskripsi: 'Siswa mengirim ujian jauh di bawah durasi wajar (persentase durasi minimum).', aktif: true, ambang_nilai: 15, jendela_menit: 60, keparahan: 'Sedang' },
  { id: 'jawaban_identik', nama: 'Jawaban Identik Berdekatan', deskripsi: 'Beberapa siswa mengirim pola jawaban identik dalam jendela waktu berdekatan.', aktif: true, ambang_nilai: 2, jendela_menit: 5, keparahan: 'Tinggi' },
  { id: 'pelanggaran_rls', nama: 'Percobaan Akses Lintas Data (RLS)', deskripsi: 'Siswa mencoba mengakses atau memodifikasi data milik pengguna lain.', aktif: true, ambang_nilai: 1, jendela_menit: 10, keparahan: 'Tinggi' },
  { id: 'hapus_massal', nama: 'Penghapusan Data Massal oleh Guru', deskripsi: 'Guru menghapus soal, modul, atau siswa dalam jumlah besar sekaligus.', aktif: true, ambang_nilai: 5, jendela_menit: 5, keparahan: 'Sedang' },
  { id: 'lonjakan_pendaftar', nama: 'Lonjakan Pendaftar Guru', deskripsi: 'Lonjakan pendaftaran akun guru baru dalam waktu singkat (indikasi spam).', aktif: true, ambang_nilai: 5, jendela_menit: 15, keparahan: 'Sedang' },
  { id: 'login_akun_nonaktif', nama: 'Upaya Login Akun Nonaktif/Ditolak', deskripsi: 'Percobaan masuk ke akun yang berstatus nonaktif atau ditolak.', aktif: true, ambang_nilai: 1, jendela_menit: 10, keparahan: 'Rendah' },
  { id: 'aktivitas_jam_tak_wajar', nama: 'Aktivitas Jam Tidak Wajar', deskripsi: 'Pola aktivitas tinggi di luar jam belajar wajar (00:00 - 04:30 WIB).', aktif: true, ambang_nilai: 10, jendela_menit: 60, keparahan: 'Rendah' },
];

function syncDbClassStudents(db: any) {
  if (!Array.isArray(db.classes)) return;
  const siswaUsers = (db.users || []).filter((u: any) => u.role === 'siswa');
  const siswaUserIds = new Set(siswaUsers.map((u: any) => u.id));

  for (const cls of db.classes) {
    const codeUpper = String(cls.code || '').toUpperCase();
    const matchingUsers = siswaUsers.filter(
      (u: any) => String(u.classCode || '').toUpperCase() === codeUpper
    );
    const existingManual = (Array.isArray(cls.students) ? cls.students : []).filter((st: any) => {
      if (!st) return false;
      if (st.id && (siswaUserIds.has(st.id) || String(st.id).startsWith('usr_'))) {
        return false;
      }
      return true;
    });

    const seenNames = new Set<string>();
    const merged: any[] = [];

    for (const u of matchingUsers) {
      const nameKey = String(u.name || '').trim().toLowerCase();
      if (nameKey && seenNames.has(nameKey)) continue;
      if (nameKey) seenNames.add(nameKey);
      merged.push({
        id: u.id,
        name: u.name,
        username: u.username,
        classCode: cls.code,
        joinedAt: u.createdAt || new Date().toISOString(),
      });
    }

    for (const st of existingManual) {
      const nameKey = String(st.name || '').trim().toLowerCase();
      if (nameKey && seenNames.has(nameKey)) continue;
      if (nameKey) seenNames.add(nameKey);
      merged.push({
        id: st.id || `st-${Date.now()}`,
        name: st.name,
        username: st.username,
        classCode: cls.code,
        joinedAt: st.joinedAt || new Date().toISOString(),
      });
    }

    cls.students = merged;
    cls.studentCount = merged.length;
  }
}

function ensureDbDefaults(db: any) {
  if (!Array.isArray(db.users)) db.users = [...INITIAL_DB.users];
  if (!Array.isArray(db.classes)) db.classes = [...INITIAL_DB.classes];
  if (!Array.isArray(db.auditLogs)) db.auditLogs = [...INITIAL_DB.auditLogs];
  if (!Array.isArray(db.securityEvents)) db.securityEvents = [];
  if (!Array.isArray(db.detectionRules) || db.detectionRules.length === 0) {
    db.detectionRules = DEFAULT_DETECTION_RULES.map(r => ({ ...r, updated_at: new Date().toISOString() }));
  }
  syncDbClassStudents(db);
  return db;
}

function readDb() {
  try {
    if (!fs.existsSync(DB_FILE)) {
      const seeded = ensureDbDefaults({ ...INITIAL_DB });
      fs.writeFileSync(DB_FILE, JSON.stringify(seeded, null, 2));
      return seeded;
    }
    const data = fs.readFileSync(DB_FILE, 'utf-8');
    const db = ensureDbDefaults(JSON.parse(data));
    let passwordChanged = false;
    for (const user of db.users || []) {
      if (typeof user.password === 'string' && !user.password.startsWith('scrypt:')) {
        user.password = hashPassword(user.password);
        passwordChanged = true;
      }
    }
    if (passwordChanged) {
      writeDb(db);
    }
    return db;
  } catch (err) {
    console.error("Database read error:", err);
    return ensureDbDefaults({ ...INITIAL_DB });
  }
}

function writeDb(data: any) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error("Database write error:", err);
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  if (!stored) return false;
  if (stored.startsWith('scrypt:')) {
    const [, salt, expectedHex] = stored.split(':');
    if (!salt || !expectedHex) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  return stored === password;
}

// In-memory token store: token -> SessionUser
interface SessionUser {
  id: string;
  username?: string;
  name: string;
  role: 'admin' | 'guru' | 'siswa';
  email?: string;
  classCode?: string;
  className?: string;
}

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
interface ActiveSession {
  user: SessionUser;
  expiresAt: number;
}

const activeSessions: Map<string, ActiveSession> = new Map();
const userActiveTokens: Map<string, string> = new Map(); // userId -> token (Single-session enforcement)
const presenceStore: Map<string, {
  userId: string;
  name: string;
  role: 'admin' | 'guru' | 'siswa';
  activePage: string;
  since: string;
  lastSeen: number;
  ip?: string;
}> = new Map();
const loginAttemptTracker: Map<string, { count: number; timestamps: number[] }> = new Map();

function createToken(user: SessionUser): string {
  // Single-session check: if user already has an active session token, invalidate it
  const existingToken = userActiveTokens.get(user.id);
  if (existingToken) {
    activeSessions.delete(existingToken);
  }

  const token = `mt_tok_${crypto.randomBytes(32).toString('base64url')}`;
  activeSessions.set(token, { user, expiresAt: Date.now() + SESSION_TTL_MS });
  userActiveTokens.set(user.id, token);
  presenceStore.set(user.id, {
    userId: user.id,
    name: user.name,
    role: user.role,
    activePage: user.role === 'admin' ? 'Dashboard Admin' : user.role === 'guru' ? 'Dashboard Guru' : 'Dashboard Siswa',
    since: new Date().toISOString(),
    lastSeen: Date.now(),
  });
  return token;
}

function logAudit(
  actor: string,
  action: string,
  details: string,
  extra?: {
    actorId?: string | null;
    role?: string | null;
    classCode?: string | null;
    ip?: string | null;
    metadata?: Record<string, any>;
  }
) {
  const db = readDb();
  if (!db.auditLogs) db.auditLogs = [];
  db.auditLogs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    timestamp: new Date().toISOString(),
    actor,
    actorId: extra?.actorId || null,
    role: extra?.role || null,
    classCode: extra?.classCode || null,
    ip: extra?.ip || null,
    action,
    details,
    metadata: extra?.metadata || {},
  });
  if (db.auditLogs.length > 500) db.auditLogs = db.auditLogs.slice(0, 500);
  writeDb(db);
}

function recordSecurityEvent(params: {
  keparahan: 'Rendah' | 'Sedang' | 'Tinggi';
  jenis: string;
  penggunaId?: string | null;
  penggunaNama?: string | null;
  ringkasan: string;
  detail?: Record<string, any>;
}) {
  const db = readDb();
  if (!Array.isArray(db.securityEvents)) db.securityEvents = [];
  const evt = {
    id: `sec-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    waktu: new Date().toISOString(),
    keparahan: params.keparahan,
    jenis: params.jenis,
    pengguna_id: params.penggunaId || null,
    pengguna_nama: params.penggunaNama || null,
    ringkasan: params.ringkasan,
    detail: params.detail || {},
    status: 'Baru',
    catatan_admin: null,
    ditinjau_oleh: null,
    ditinjau_at: null,
  };
  db.securityEvents.unshift(evt);
  if (db.securityEvents.length > 300) db.securityEvents = db.securityEvents.slice(0, 300);
  writeDb(db);
  return evt;
}

// Middleware: Authenticate Bearer Token
function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'UNAUTHORIZED', message: 'Sesi tidak valid atau telah berakhir. Silakan login kembali.' });
  }

  const token = authHeader.split(' ')[1];
  const session = activeSessions.get(token);

  if (!session) {
    return res.status(401).json({ error: 'INVALID_TOKEN', message: 'Token otentikasi tidak ditemukan. Silakan login kembali.' });
  }
  if (session.expiresAt <= Date.now()) {
    activeSessions.delete(token);
    userActiveTokens.delete(session.user.id);
    return res.status(401).json({ error: 'SESSION_EXPIRED', message: 'Sesi telah berakhir. Silakan login kembali.' });
  }

  session.expiresAt = Date.now() + SESSION_TTL_MS;
  (req as any).user = session.user;
  next();
}

// Middleware: Enforce Role (RBAC)
function requireRole(allowedRoles: ('admin' | 'guru' | 'siswa')[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as any).user as SessionUser;
    if (!user || !allowedRoles.includes(user.role)) {
      logAudit(user ? user.name : 'Unknown', 'UNAUTHORIZED_ACCESS_BLOCKED', `Percobaan akses terlarang ke rute ${req.method} ${req.originalUrl}`);
      return res.status(403).json({
        error: 'FORBIDDEN_ROLE',
        message: `Akses ditolak. Peran Anda (${user?.role}) tidak memiliki izin untuk mengakses area ini.`
      });
    }
    next();
  };
}

/* ============================================================
   API ROUTES — AUTHENTICATION & ACCESS CONTROL
============================================================ */

// 1. Login Admin, Guru & Siswa
app.post('/api/auth/login', loginLimiter, async (req: Request, res: Response) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'MISSING_FIELDS', message: 'Username dan password wajib diisi.' });
  }

  if (supabaseServer) {
    try {
      const { data: userRow, error: userErr } = await supabaseServer
        .from('users')
        .select('*, kelas:kelas_id(*)')
        .eq('username', String(username).trim())
        .eq('password', String(password))
        .eq('is_active', true)
        .maybeSingle();

      if (!userErr && userRow) {
        const sessionUser: SessionUser = {
          id: userRow.id,
          username: userRow.username,
          name: userRow.nama,
          role: userRow.role,
          email: userRow.email || undefined,
          classCode: userRow.kelas?.kode_kelas,
          className: userRow.kelas?.nama_kelas,
        };
        const token = createToken(sessionUser);
        return res.json({
          success: true,
          token,
          user: sessionUser,
        });
      }
    } catch {}

    try {
      const { data: studentRes, error: studentErr } = await supabaseServer.rpc('login_siswa_username', {
        p_username: String(username).trim(),
        p_password: String(password),
      });

      if (!studentErr && studentRes?.success && studentRes?.student) {
        const st = studentRes.student;
        const sessionUser: SessionUser = {
          id: st.id,
          username: st.username,
          name: st.name,
          role: 'siswa',
          classCode: st.classCode,
          className: st.className,
        };
        const token = createToken(sessionUser);
        return res.json({
          success: true,
          token,
          user: sessionUser,
        });
      }

      const { data: emailData, error: emailErr } = await supabaseServer.rpc('get_email_by_username', {
        p_username: String(username).trim(),
      });

      if (!emailErr && emailData) {
        // Teacher / admin login via Supabase Auth
        const { data: authData, error: authErr } = await supabaseServer.auth.signInWithPassword({
          email: emailData,
          password: String(password),
        });

        if (!authErr && authData.user) {
          const { data: prof } = await supabaseServer
            .from('profiles')
            .select('*')
            .eq('id', authData.user.id)
            .single();

          if (prof && prof.status === 'aktif') {
            const sessionUser: SessionUser = {
              id: prof.id,
              username: prof.username || undefined,
              name: prof.nama,
              role: prof.role,
              email: prof.email || undefined,
            };
            const token = createToken(sessionUser);
            return res.json({
              success: true,
              token,
              user: sessionUser,
            });
          }
        }
      }
    } catch {
      // Fallback to local database.json
    }
  }

  const db = readDb();
  const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1');
  const matchedByUsername = db.users.find(
    (u: any) => String(u.username || '').toLowerCase() === username.trim().toLowerCase()
  );

  if (!matchedByUsername || !verifyPassword(String(password), String(matchedByUsername.password || ''))) {
    const key = `user:${username.trim().toLowerCase()}`;
    const now = Date.now();
    const rule = (db.detectionRules || []).find((r: any) => r.id === 'login_gagal_berulang');
    const windowMs = ((rule?.jendela_menit || 10) * 60 * 1000);
    const threshold = rule?.ambang_nilai || 5;
    const prev = loginAttemptTracker.get(key) || { count: 0, timestamps: [] };
    const recent = [...prev.timestamps.filter(t => now - t < windowMs), now];
    loginAttemptTracker.set(key, { count: recent.length, timestamps: recent });

    logAudit(username.trim(), 'LOGIN_GAGAL', `Percobaan login gagal untuk akun "${username.trim()}"`, {
      actorId: matchedByUsername?.id || null,
      role: matchedByUsername?.role || null,
      ip: clientIp,
      metadata: { percobaan: recent.length },
    });

    if (rule?.aktif !== false && recent.length >= threshold) {
      recordSecurityEvent({
        keparahan: rule?.keparahan || 'Tinggi',
        jenis: 'login_gagal_berulang',
        penggunaId: matchedByUsername?.id || null,
        penggunaNama: matchedByUsername?.name || username.trim(),
        ringkasan: `Terdeteksi ${recent.length} percobaan login gagal berulang pada akun "${username.trim()}"`,
        detail: { username: username.trim(), ip: clientIp, jumlah: recent.length, jendela_menit: rule?.jendela_menit || 10 },
      });
    }

    return res.status(401).json({ error: 'INVALID_CREDENTIALS', message: 'Username atau password salah. Silakan periksa kembali.' });
  }

  const user = matchedByUsername;

  if (user.status === 'inactive' || user.status === 'rejected' || user.status === 'nonaktif' || user.status === 'ditolak') {
    logAudit(user.username, 'LOGIN_GAGAL', `Upaya masuk pada akun berstatus ${user.status}`, {
      actorId: user.id,
      role: user.role,
      ip: clientIp,
    });
    const inactiveRule = (db.detectionRules || []).find((r: any) => r.id === 'login_akun_nonaktif');
    if (inactiveRule?.aktif !== false) {
      recordSecurityEvent({
        keparahan: inactiveRule?.keparahan || 'Rendah',
        jenis: 'login_akun_nonaktif',
        penggunaId: user.id,
        penggunaNama: user.name,
        ringkasan: `Percobaan login ke akun berstatus ${user.status} (${user.username})`,
        detail: { username: user.username, status: user.status, ip: clientIp },
      });
    }
    return res.status(403).json({ error: 'ACCOUNT_INACTIVE', message: 'Akun Anda sedang dinonaktifkan oleh Administrator.' });
  }

  if (user.status === 'pending' || user.status === 'menunggu') {
    return res.status(403).json({ error: 'ACCOUNT_PENDING', message: 'Akun Anda masih menunggu verifikasi Administrator.' });
  }

  loginAttemptTracker.delete(`user:${username.trim().toLowerCase()}`);

  const sessionUser: SessionUser = {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    email: user.email,
    classCode: user.classCode,
    className: user.className
  };

  const token = createToken(sessionUser);
  logAudit(user.username, 'LOGIN_SUCCESS', `Login berhasil sebagai ${user.role.toUpperCase()}`, {
    actorId: user.id,
    role: user.role,
    classCode: user.classCode || null,
    ip: clientIp,
  });

  return res.json({
    success: true,
    token,
    user: sessionUser
  });
});

// 2. Student Join with Class Code
app.post('/api/auth/student-join', async (req: Request, res: Response) => {
  const { name, classCode } = req.body;

  const trimmedName = (name || '').trim();
  const cleanCode = (classCode || '').trim().toUpperCase();

  if (!trimmedName) {
    return res.status(400).json({ error: 'MISSING_NAME', message: 'Harap lengkapi nama lengkap terlebih dahulu.' });
  }

  if (!cleanCode) {
    return res.status(400).json({ error: 'MISSING_CODE', message: 'Harap masukkan kode kelas terlebih dahulu.' });
  }

  if (supabaseServer) {
    try {
      const { data: clsRow, error } = await supabaseServer
        .from('classes')
        .select('*')
        .ilike('code', cleanCode)
        .maybeSingle();

      if (!error) {
        if (!clsRow) {
          return res.status(404).json({ error: 'CLASS_NOT_FOUND', message: 'Kode kelas tidak ditemukan. Silakan periksa kembali kode yang dimasukkan.' });
        }
        if (!clsRow.is_active) {
          return res.status(403).json({ error: 'CLASS_INACTIVE', message: 'Kelas ini sedang tidak aktif. Silakan hubungi guru Anda.' });
        }

        const students = Array.isArray(clsRow.students) ? [...clsRow.students] : [];
        const existingStudent = students.find(
          (s: any) => String(s.name || '').toLowerCase() === trimmedName.toLowerCase()
        );
        const studentId = existingStudent
          ? existingStudent.id
          : `stu_${Math.random().toString(36).substring(2, 8)}_${Date.now().toString(36)}`;

        if (!existingStudent) {
          students.push({
            id: studentId,
            name: trimmedName,
            classCode: clsRow.code,
            joinedAt: new Date().toISOString()
          });
          await supabaseServer
            .from('classes')
            .update({ students, student_count: students.length })
            .eq('code', clsRow.code);
        }

        const sessionUser: SessionUser = {
          id: studentId,
          name: trimmedName,
          role: 'siswa',
          classCode: clsRow.code,
          className: clsRow.name
        };
        const token = createToken(sessionUser);
        void supabaseServer.from('audit_logs').insert({
          id: `log-${Date.now()}`,
          timestamp: new Date().toISOString(),
          actor: trimmedName,
          action: 'STUDENT_JOIN',
          details: `Siswa bergabung ke kelas ${clsRow.name} (${clsRow.code})`
        });

        return res.json({
          success: true,
          token,
          user: sessionUser
        });
      }
    } catch {
      // Fallback to local database.json if Supabase table is not initialized yet
    }
  }

  const db = readDb();
  const targetClass = db.classes.find((c: any) => c.code.toUpperCase() === cleanCode);

  if (!targetClass) {
    return res.status(404).json({ error: 'CLASS_NOT_FOUND', message: 'Kode kelas tidak ditemukan. Silakan periksa kembali kode yang dimasukkan.' });
  }

  if (!targetClass.isActive) {
    return res.status(403).json({ error: 'CLASS_INACTIVE', message: 'Kelas ini sedang tidak aktif. Silakan hubungi guru Anda.' });
  }

  if (!targetClass.students) targetClass.students = [];
  const existingStudent = targetClass.students.find(
    (s: any) => s.name.toLowerCase() === trimmedName.toLowerCase()
  );

  const studentId = existingStudent 
    ? existingStudent.id 
    : `stu_${Math.random().toString(36).substring(2, 8)}_${Date.now().toString(36)}`;

  if (!existingStudent) {
    targetClass.students.push({
      id: studentId,
      name: trimmedName,
      classCode: targetClass.code,
      joinedAt: new Date().toISOString()
    });
    targetClass.studentCount = targetClass.students.length;
    writeDb(db);
  }

  const sessionUser: SessionUser = {
    id: studentId,
    name: trimmedName,
    role: 'siswa',
    classCode: targetClass.code,
    className: targetClass.name
  };

  const token = createToken(sessionUser);
  logAudit(trimmedName, 'STUDENT_JOIN', `Siswa bergabung ke kelas ${targetClass.name} (${targetClass.code})`);

  return res.json({
    success: true,
    token,
    user: sessionUser
  });
});

// 3. Verify Active Session
app.get('/api/auth/me', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user;
  return res.json({ success: true, user });
});

// 4. Logout
app.post('/api/auth/logout', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as SessionUser;
  const authHeader = req.headers.authorization;
  if (authHeader) {
    const token = authHeader.split(' ')[1];
    activeSessions.delete(token);
  }
  if (user?.id) {
    presenceStore.delete(user.id);
    logAudit(user.username || user.name, 'LOGOUT', `Keluar dari sesi ${user.role.toUpperCase()}`, {
      actorId: user.id,
      role: user.role,
      classCode: user.classCode || null,
    });
  }
  return res.json({ success: true, message: 'Logout berhasil.' });
});

// 5. Presence Heartbeat (All authenticated roles)
app.post('/api/presence/heartbeat', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as SessionUser;
  const { activePage } = req.body || {};
  const existing = presenceStore.get(user.id);
  presenceStore.set(user.id, {
    userId: user.id,
    name: user.name,
    role: user.role,
    activePage: String(activePage || existing?.activePage || 'Portal'),
    since: existing?.since || new Date().toISOString(),
    lastSeen: Date.now(),
    ip: String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1'),
  });
  return res.json({ success: true });
});

app.get('/api/presence/online', authMiddleware, requireRole(['admin']), (_req: Request, res: Response) => {
  const now = Date.now();
  const active: any[] = [];
  for (const [key, item] of presenceStore.entries()) {
    if (now - item.lastSeen <= 90_000) {
      active.push(item);
    } else {
      presenceStore.delete(key);
    }
  }
  return res.json({ success: true, online: active });
});

/* ============================================================
   ADMIN APIS (Strictly Admin Role Only)
============================================================ */
app.get('/api/admin/overview', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const db = readDb();
  const teachers = db.users.filter((u: any) => u.role === 'guru');
  const admins = db.users.filter((u: any) => u.role === 'admin');
  const totalStudents = db.classes.reduce((sum: number, c: any) => sum + (c.students?.length || c.studentCount || 0), 0);

  return res.json({
    stats: {
      totalAdmins: admins.length,
      totalTeachers: teachers.length,
      totalClasses: db.classes.length,
      totalStudents,
      activeClasses: db.classes.filter((c: any) => c.isActive).length
    },
    teachers: teachers.map((t: any) => ({
      id: t.id,
      username: t.username,
      name: t.name,
      email: t.email,
      status: t.status,
      assignedClasses: t.assignedClasses || [],
      createdAt: t.createdAt
    })),
    admins: admins.map((a: any) => ({
      id: a.id,
      username: a.username,
      name: a.name,
      email: a.email,
      status: a.status,
      createdAt: a.createdAt
    })),
    auditLogs: db.auditLogs || []
  });
});

// Admin adds a new teacher
app.post('/api/admin/teachers', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const { username, password, name, email } = req.body;
  if (!username || !password || !name) {
    return res.status(400).json({ error: 'MISSING_FIELDS', message: 'Username, password, dan nama wajib diisi.' });
  }

  const db = readDb();
  if (db.users.some((u: any) => u.username.toLowerCase() === username.trim().toLowerCase())) {
    return res.status(400).json({ error: 'USERNAME_EXISTS', message: 'Username tersebut sudah digunakan.' });
  }

  const newTeacher = {
    id: `usr_guru_${Date.now()}`,
    username: username.trim(),
    password: hashPassword(String(password)),
    role: "guru",
    name: name.trim(),
    email: email ? email.trim() : `${username}@mathtrace.edu`,
    assignedClasses: [],
    createdAt: new Date().toISOString(),
    status: "active"
  };

  db.users.push(newTeacher);
  writeDb(db);
  logAudit((req as any).user.name, 'TEACHER_CREATED', `Menambahkan akun guru baru: ${name} (${username})`);

  return res.json({ success: true, teacher: newTeacher });
});

// Admin toggles teacher status
app.put('/api/admin/teachers/:id/toggle-status', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const { id } = req.params;
  const db = readDb();
  const teacher = db.users.find((u: any) => u.id === id && u.role === 'guru');

  if (!teacher) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Akun guru tidak ditemukan.' });
  }

  teacher.status = teacher.status === 'active' ? 'inactive' : 'active';
  writeDb(db);
  logAudit((req as any).user.name, 'UBAH_STATUS_AKUN', `Mengubah status guru ${teacher.name} menjadi ${teacher.status}`, {
    actorId: (req as any).user.id,
    role: 'admin',
    metadata: { targetId: teacher.id, status: teacher.status },
  });

  return res.json({ success: true, teacher });
});

/* ============================================================
   ADMIN PORTAL V2: OVERVIEW, ACCOUNTS, CLASSES, ACTIVITY, SECURITY, BACKUP
============================================================ */
function mapStatusToIndo(s: string): 'menunggu' | 'aktif' | 'ditolak' | 'nonaktif' {
  const val = String(s || '').toLowerCase();
  if (val === 'pending' || val === 'menunggu') return 'menunggu';
  if (val === 'rejected' || val === 'ditolak') return 'ditolak';
  if (val === 'inactive' || val === 'nonaktif') return 'nonaktif';
  return 'aktif';
}

function mapIndoToLocalStatus(s: string): string {
  const val = String(s || '').toLowerCase();
  if (val === 'menunggu' || val === 'pending') return 'pending';
  if (val === 'ditolak' || val === 'rejected') return 'rejected';
  if (val === 'nonaktif' || val === 'inactive') return 'inactive';
  return 'active';
}

app.get('/api/admin/dashboard-summary', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const days = Math.min(30, Math.max(7, Number(req.query.days) || 7));
  const db = readDb();
  const users = db.users || [];
  const classes = db.classes || [];
  const auditLogs = db.auditLogs || [];
  const securityEvents = db.securityEvents || [];

  const now = Date.now();
  const onlineList = Array.from(presenceStore.values()).filter(p => now - p.lastSeen <= 90_000);

  const guruUsers = users.filter((u: any) => u.role === 'guru');
  const siswaUsers = users.filter((u: any) => u.role === 'siswa');

  const totalGuruAktif = guruUsers.filter((u: any) => mapStatusToIndo(u.status) === 'aktif').length;
  const pendaftarMenunggu = guruUsers.filter((u: any) => mapStatusToIndo(u.status) === 'menunggu').length;
  const classStudentTotal = classes.reduce((sum: number, c: any) => sum + (c.students?.length || c.studentCount || 0), 0);
  const totalSiswa = Math.max(siswaUsers.length, classStudentTotal);
  const totalKelas = classes.length;
  const penggunaOnline = Math.max(onlineList.length, 1);
  const peristiwaBaru = securityEvents.filter((e: any) => e.status === 'Baru').length;

  // Build N-day chart buckets
  const series: Array<{ date: string; label: string; logins: number; examsSubmitted: number }> = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now - i * 86_400_000);
    const isoDate = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
    const dayLogs = auditLogs.filter((l: any) => String(l.timestamp || '').startsWith(isoDate));
    const logins = dayLogs.filter((l: any) => String(l.action || '').includes('LOGIN') && !String(l.action || '').includes('GAGAL')).length;
    const examsSubmitted = dayLogs.filter((l: any) =>
      String(l.action || '').includes('ASSESSMENT_SUBMITTED') ||
      String(l.action || '').includes('KIRIM_UJIAN')
    ).length;
    series.push({ date: isoDate, label, logins, examsSubmitted });
  }

  return res.json({
    success: true,
    metrics: {
      totalGuruAktif,
      pendaftarMenunggu,
      totalSiswa,
      totalKelas,
      penggunaOnline,
      peristiwaBaru,
    },
    series,
    recentActivities: auditLogs.slice(0, 10),
  });
});

app.get('/api/admin/accounts', authMiddleware, requireRole(['admin']), (_req: Request, res: Response) => {
  const db = readDb();
  const users = db.users || [];
  const classes = db.classes || [];

  const mapUser = (u: any) => ({
    id: u.id,
    nama: u.name,
    username: u.username,
    email: u.email || null,
    role: u.role,
    sekolah: u.sekolah || 'SMA Negeri MATH:TRACE',
    nip_nuptk: u.nip_nuptk || null,
    status: mapStatusToIndo(u.status),
    alasan_status: u.alasan_status || null,
    classCode: u.classCode || null,
    className: u.className || classes.find((c: any) => c.code === u.classCode)?.name || null,
    assignedClasses: u.assignedClasses || [],
    created_at: u.createdAt || new Date().toISOString(),
  });

  const allGuru = users.filter((u: any) => u.role === 'guru').map(mapUser);
  const pendingTeachers = allGuru.filter((g: any) => g.status === 'menunggu');
  const students = users.filter((u: any) => u.role === 'siswa').map(mapUser);

  return res.json({
    success: true,
    pendingTeachers,
    teachers: allGuru,
    students,
  });
});

app.post('/api/admin/accounts/:id/verify', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const { id } = req.params;
  const db = readDb();
  const target = (db.users || []).find((u: any) => u.id === id);
  if (!target) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Akun pengguna tidak ditemukan.' });
  }
  target.status = 'active';
  target.alasan_status = null;
  target.diverifikasi_at = new Date().toISOString();
  writeDb(db);
  logAudit((req as any).user.name, 'VERIFIKASI_GURU', `Admin menyetujui pendaftaran guru ${target.name} (@${target.username})`, {
    actorId: (req as any).user.id,
    role: 'admin',
    metadata: { targetId: target.id, targetName: target.name },
  });
  return res.json({ success: true });
});

app.post('/api/admin/accounts/:id/reject', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const { id } = req.params;
  const { alasan } = req.body || {};
  if (!alasan || !String(alasan).trim()) {
    return res.status(400).json({ error: 'MISSING_REASON', message: 'Alasan penolakan wajib diisi.' });
  }
  const db = readDb();
  const target = (db.users || []).find((u: any) => u.id === id);
  if (!target) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Akun pengguna tidak ditemukan.' });
  }
  target.status = 'rejected';
  target.alasan_status = String(alasan).trim();
  writeDb(db);
  logAudit((req as any).user.name, 'TOLAK_GURU', `Admin menolak pendaftaran ${target.name}: ${target.alasan_status}`, {
    actorId: (req as any).user.id,
    role: 'admin',
    metadata: { targetId: target.id, alasan: target.alasan_status },
  });
  return res.json({ success: true });
});

app.post('/api/admin/accounts/:id/status', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const { id } = req.params;
  const { status, alasan } = req.body || {};
  const db = readDb();
  const target = (db.users || []).find((u: any) => u.id === id);
  if (!target) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Akun pengguna tidak ditemukan.' });
  }
  if (target.id === (req as any).user.id) {
    return res.status(400).json({ error: 'SELF_LOCK', message: 'Admin tidak dapat menonaktifkan akun sendiri.' });
  }
  target.status = mapIndoToLocalStatus(status || 'aktif');
  target.alasan_status = alasan ? String(alasan).trim() : null;
  writeDb(db);

  if (target.status === 'inactive') {
    const activeTok = userActiveTokens.get(target.id);
    if (activeTok) {
      activeSessions.delete(activeTok);
      userActiveTokens.delete(target.id);
    }
    presenceStore.delete(target.id);
  }

  logAudit((req as any).user.name, 'UBAH_STATUS_AKUN', `Status akun ${target.name} diubah ke ${status || 'aktif'}${alasan ? ` · Alasan: ${alasan}` : ''}`, {
    actorId: (req as any).user.id,
    role: 'admin',
    metadata: { targetId: target.id, status, alasan: alasan || '' },
  });
  return res.json({ success: true });
});

app.get('/api/admin/classes', authMiddleware, requireRole(['admin']), (_req: Request, res: Response) => {
  const db = readDb();
  const users = db.users || [];
  const classes = db.classes || [];
  const enriched = classes.map((c: any) => {
    const teacher = users.find((u: any) => u.id === c.teacherId) || users.find((u: any) => u.role === 'guru' && (u.assignedClasses || []).includes(c.code));
    const enrolledUsers = users.filter((u: any) => u.role === 'siswa' && u.classCode === c.code);
    const studentCount = Math.max(enrolledUsers.length, c.students?.length || c.studentCount || 0);
    return {
      id: c.code,
      kode_kelas: c.code,
      nama: c.name,
      tingkat: c.grade || 'Kelas X SMA / Fase E',
      guru_id: teacher?.id || c.teacherId || 'usr_guru_01',
      guru_nama: teacher?.name || 'Guru Pengampu',
      guru_username: teacher?.username || 'guru1',
      jumlah_siswa: studentCount,
      jumlah_paket_terbit: c.publishedCount || 0,
      pendaftaran_dibuka: c.isActive !== false,
      created_at: c.createdAt || '2026-11-01T08:00:00.000Z',
    };
  });
  return res.json({ success: true, classes: enriched });
});

app.get('/api/admin/classes/:code/detail', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const { code } = req.params;
  const db = readDb();
  const cls = (db.classes || []).find((c: any) => c.code.toUpperCase() === code.toUpperCase());
  if (!cls) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Kelas tidak ditemukan.' });
  }
  const users = db.users || [];
  const classStudentsFromUsers = users
    .filter((u: any) => u.role === 'siswa' && u.classCode === cls.code)
    .map((u: any) => ({
      id: u.id,
      nama: u.name,
      username: u.username,
      status: mapStatusToIndo(u.status),
      joined_at: u.createdAt || cls.createdAt || '2026-11-01T09:00:00.000Z',
    }));
  const classStudentsFromList = (cls.students || []).map((s: any) => ({
    id: s.id,
    nama: s.name,
    username: s.username || null,
    status: 'aktif',
    joined_at: s.joinedAt || '2026-11-01T09:00:00.000Z',
  }));
  const seenNames = new Set<string>();
  const students: any[] = [];
  for (const st of [...classStudentsFromUsers, ...classStudentsFromList]) {
    const key = String(st.nama || '').toLowerCase();
    if (!seenNames.has(key)) {
      seenNames.add(key);
      students.push(st);
    }
  }
  const recentLogs = (db.auditLogs || []).filter((l: any) => l.classCode === cls.code || String(l.details || '').includes(cls.code));
  const lastActivity = recentLogs[0]?.timestamp || cls.createdAt || null;

  return res.json({
    success: true,
    detail: {
      kode_kelas: cls.code,
      nama: cls.name,
      students,
      publishedPackages: [],
      attemptCount: recentLogs.filter((l: any) => String(l.action || '').includes('SUBMITTED') || String(l.action || '').includes('KIRIM')).length,
      averageScore: null,
      lastActivity,
    },
  });
});

app.post('/api/admin/classes/:code/toggle-registration', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const { code } = req.params;
  const { dibuka, alasan } = req.body || {};
  const db = readDb();
  const cls = (db.classes || []).find((c: any) => c.code.toUpperCase() === code.toUpperCase());
  if (!cls) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Kelas tidak ditemukan.' });
  }
  const nextState = typeof dibuka === 'boolean' ? dibuka : !cls.isActive;
  cls.isActive = nextState;
  writeDb(db);
  logAudit(
    (req as any).user.name,
    nextState ? 'BUKA_PENDAFTARAN_KELAS' : 'TUTUP_PENDAFTARAN_KELAS',
    `Admin ${nextState ? 'membuka' : 'menutup'} pendaftaran kelas ${cls.name} (${cls.code})${alasan ? ` · Alasan: ${alasan}` : ''}`,
    {
      actorId: (req as any).user.id,
      role: 'admin',
      classCode: cls.code,
      metadata: { dibuka: nextState, alasan: alasan || '' },
    }
  );
  return res.json({ success: true, pendaftaran_dibuka: nextState });
});

app.post('/api/admin/classes/:code/regenerate-code', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const { code } = req.params;
  const { alasan } = req.body || {};
  const db = readDb();
  const cls = (db.classes || []).find((c: any) => c.code.toUpperCase() === code.toUpperCase());
  if (!cls) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Kelas tidak ditemukan.' });
  }
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let newCode = 'MT-';
  for (let i = 0; i < 4; i++) {
    newCode += chars[Math.floor(Math.random() * chars.length)];
  }
  const oldCode = cls.code;
  cls.code = newCode;
  for (const u of db.users || []) {
    if (u.classCode === oldCode) u.classCode = newCode;
    if (Array.isArray(u.assignedClasses)) {
      u.assignedClasses = u.assignedClasses.map((cc: string) => (cc === oldCode ? newCode : cc));
    }
  }
  syncDbClassStudents(db);
  writeDb(db);
  logAudit(
    (req as any).user.name,
    'REGENERATE_KODE_KELAS',
    `Admin membuat ulang kode kelas ${cls.name} (${oldCode} → ${newCode})${alasan ? ` · Alasan: ${alasan}` : ''}`,
    {
      actorId: (req as any).user.id,
      role: 'admin',
      classCode: newCode,
      metadata: { oldCode, newCode, alasan: alasan || '' },
    }
  );
  return res.json({ success: true, newCode });
});

app.get('/api/admin/activity', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const { role, user, classCode, action, from, to } = req.query;
  const db = readDb();
  let logs: any[] = [...(db.auditLogs || [])];

  if (role && role !== 'all') {
    logs = logs.filter(l => String(l.role || '').toLowerCase() === String(role).toLowerCase());
  }
  if (user && String(user).trim()) {
    const q = String(user).trim().toLowerCase();
    logs = logs.filter(l =>
      String(l.actor || '').toLowerCase().includes(q) ||
      String(l.actorId || '').toLowerCase() === q
    );
  }
  if (classCode && classCode !== 'all') {
    logs = logs.filter(l => String(l.classCode || '') === String(classCode) || String(l.details || '').includes(String(classCode)));
  }
  if (action && action !== 'all') {
    const act = String(action).toLowerCase();
    logs = logs.filter(l => String(l.action || '').toLowerCase().includes(act));
  }
  if (from) {
    const fromMs = new Date(String(from)).getTime();
    if (!Number.isNaN(fromMs)) {
      logs = logs.filter(l => new Date(l.timestamp).getTime() >= fromMs);
    }
  }
  if (to) {
    const toMs = new Date(String(to)).getTime() + 86_399_999;
    if (!Number.isNaN(toMs)) {
      logs = logs.filter(l => new Date(l.timestamp).getTime() <= toMs);
    }
  }

  // Strip sensitive fields to enforce metadata-only privacy
  const safeLogs = logs.map(l => ({
    id: l.id,
    waktu: l.timestamp,
    aktor_id: l.actorId || null,
    aktor_nama: l.actor || 'Sistem',
    peran: l.role || 'sistem',
    kelas_kode: l.classCode || null,
    aksi: l.action,
    keterangan: l.details,
    ip_address: l.ip || null,
    metadata: l.metadata || {},
  }));

  // Hourly histogram (0..23)
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
  const byRole: Record<string, number> = { admin: 0, guru: 0, siswa: 0, sistem: 0 };
  for (const item of safeLogs) {
    const h = new Date(item.waktu).getHours();
    if (!Number.isNaN(h) && hourly[h]) hourly[h].count += 1;
    const r = String(item.peran || 'sistem').toLowerCase();
    byRole[r] = (byRole[r] || 0) + 1;
  }

  return res.json({
    success: true,
    logs: safeLogs,
    hourly,
    byRole,
  });
});

app.get('/api/admin/security-events', authMiddleware, requireRole(['admin']), (_req: Request, res: Response) => {
  const db = readDb();
  return res.json({
    success: true,
    events: db.securityEvents || [],
    rules: db.detectionRules || DEFAULT_DETECTION_RULES,
  });
});

app.post('/api/admin/security-events/:id/status', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const { id } = req.params;
  const { status, catatan } = req.body || {};
  const validStatuses = ['Baru', 'Ditinjau', 'Selesai', 'Diabaikan'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'INVALID_STATUS', message: 'Status peristiwa tidak valid.' });
  }
  const db = readDb();
  const evt = (db.securityEvents || []).find((e: any) => e.id === id);
  if (!evt) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Peristiwa keamanan tidak ditemukan.' });
  }
  evt.status = status;
  if (catatan && String(catatan).trim()) evt.catatan_admin = String(catatan).trim();
  evt.ditinjau_oleh = (req as any).user.id;
  evt.ditinjau_at = new Date().toISOString();
  writeDb(db);

  logAudit(
    (req as any).user.name,
    'TINJAU_PERISTIWA_KEAMANAN',
    `Admin menandai peristiwa "${evt.jenis}" sebagai ${status}${catatan ? ` · Catatan: ${catatan}` : ''}`,
    { actorId: (req as any).user.id, role: 'admin', metadata: { eventId: id, status } }
  );

  return res.json({ success: true, event: evt });
});

app.post('/api/admin/security-events/scan', authMiddleware, requireRole(['admin']), (_req: Request, res: Response) => {
  const db = readDb();
  const rules = db.detectionRules || [];
  let createdCount = 0;

  // Check teacher registration surge rule
  const surgeRule = rules.find((r: any) => r.id === 'lonjakan_pendaftar' && r.aktif);
  if (surgeRule) {
    const windowMs = (surgeRule.jendela_menit || 15) * 60_000;
    const recentPending = (db.users || []).filter(
      (u: any) =>
        u.role === 'guru' &&
        mapStatusToIndo(u.status) === 'menunggu' &&
        Date.now() - new Date(u.createdAt || 0).getTime() <= windowMs
    );
    if (recentPending.length >= (surgeRule.ambang_nilai || 5)) {
      recordSecurityEvent({
        keparahan: surgeRule.keparahan || 'Sedang',
        jenis: 'lonjakan_pendaftar',
        ringkasan: `Lonjakan ${recentPending.length} pendaftar guru menunggu dalam ${surgeRule.jendela_menit} menit`,
        detail: { jumlah: recentPending.length, jendela_menit: surgeRule.jendela_menit },
      });
      createdCount += 1;
    }
  }

  return res.json({ success: true, detectedCount: createdCount });
});

app.get('/api/admin/detection-rules', authMiddleware, requireRole(['admin']), (_req: Request, res: Response) => {
  const db = readDb();
  return res.json({ success: true, rules: db.detectionRules || DEFAULT_DETECTION_RULES });
});

app.put('/api/admin/detection-rules/:id', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const { id } = req.params;
  const { aktif, ambang_nilai, jendela_menit } = req.body || {};
  const db = readDb();
  if (!Array.isArray(db.detectionRules)) {
    db.detectionRules = DEFAULT_DETECTION_RULES.map(r => ({ ...r }));
  }
  const rule = db.detectionRules.find((r: any) => r.id === id);
  if (!rule) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Aturan deteksi tidak ditemukan.' });
  }
  if (typeof aktif === 'boolean') rule.aktif = aktif;
  if (typeof ambang_nilai === 'number') rule.ambang_nilai = Math.max(1, Math.round(ambang_nilai));
  if (typeof jendela_menit === 'number') rule.jendela_menit = Math.max(1, Math.round(jendela_menit));
  rule.updated_at = new Date().toISOString();
  writeDb(db);

  logAudit((req as any).user.name, 'UBAH_ATURAN_DETEKSI', `Admin memperbarui aturan deteksi "${rule.nama}" (ambang: ${rule.ambang_nilai}, jendela: ${rule.jendela_menit} mnt)`, {
    actorId: (req as any).user.id,
    role: 'admin',
    metadata: { ruleId: id, aktif: rule.aktif, ambang_nilai: rule.ambang_nilai, jendela_menit: rule.jendela_menit },
  });
  return res.json({ success: true, rule });
});

app.post('/api/admin/backup', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const db = readDb();
  const payload = {
    version: 'mathtrace-backup-v1',
    created_at: new Date().toISOString(),
    created_by: (req as any).user.name,
    source: 'server-database',
    tables: {
      users: (db.users || []).map((u: any) => ({ ...u })),
      classes: db.classes || [],
      questionBank: db.questionBank || [],
      auditLogs: db.auditLogs || [],
      securityEvents: db.securityEvents || [],
      detectionRules: db.detectionRules || [],
    },
  };
  logAudit((req as any).user.name, 'BACKUP_DIBUAT', 'Admin mengunduh cadangan penuh database platform (JSON)', {
    actorId: (req as any).user.id,
    role: 'admin',
    metadata: {
      usersCount: payload.tables.users.length,
      classesCount: payload.tables.classes.length,
    },
  });
  return res.json({ success: true, backup: payload });
});

app.post('/api/admin/restore', authMiddleware, requireRole(['admin']), (req: Request, res: Response) => {
  const { backup } = req.body || {};
  if (!backup || typeof backup !== 'object' || !backup.tables) {
    return res.status(400).json({ error: 'INVALID_BACKUP', message: 'Format berkas cadangan JSON tidak valid.' });
  }
  const db = readDb();
  const tables = backup.tables;
  const restoredCounts: Record<string, number> = {};

  if (Array.isArray(tables.users)) {
    db.users = tables.users;
    restoredCounts.users = tables.users.length;
  }
  if (Array.isArray(tables.classes)) {
    db.classes = tables.classes;
    restoredCounts.classes = tables.classes.length;
  }
  if (Array.isArray(tables.questionBank)) {
    db.questionBank = tables.questionBank;
    restoredCounts.questionBank = tables.questionBank.length;
  }
  if (Array.isArray(tables.detectionRules)) {
    db.detectionRules = tables.detectionRules;
    restoredCounts.detectionRules = tables.detectionRules.length;
  }
  if (Array.isArray(tables.securityEvents)) {
    db.securityEvents = tables.securityEvents;
    restoredCounts.securityEvents = tables.securityEvents.length;
  }
  syncDbClassStudents(db);
  writeDb(db);

  logAudit((req as any).user.name, 'RESTORE_DILAKUKAN', 'Admin memulihkan basis data platform dari berkas cadangan JSON', {
    actorId: (req as any).user.id,
    role: 'admin',
    metadata: restoredCounts,
  });

  return res.json({ success: true, restoredCounts });
});

/* ============================================================
   CLASSES APIS (Admin & Guru)
============================================================ */
app.get('/api/classes', authMiddleware, (req: Request, res: Response) => {
  const user = (req as any).user as SessionUser;
  const db = readDb();

  // If student: return only their class
  if (user.role === 'siswa') {
    const studentClass = db.classes.find((c: any) => c.code === user.classCode);
    return res.json({ classes: studentClass ? [studentClass] : [] });
  }

  // Admin and Guru: return classes list
  return res.json({ classes: db.classes });
});

app.post('/api/classes', authMiddleware, requireRole(['admin', 'guru']), (req: Request, res: Response) => {
  const { code, name, grade } = req.body;
  if (!code || !name) {
    return res.status(400).json({ error: 'MISSING_FIELDS', message: 'Kode dan nama kelas wajib diisi.' });
  }

  const cleanCode = code.trim().toUpperCase();
  const db = readDb();

  if (db.classes.some((c: any) => c.code === cleanCode)) {
    return res.status(400).json({ error: 'CODE_EXISTS', message: 'Kode kelas sudah terdaftar.' });
  }

  const newClass = {
    code: cleanCode,
    name: name.trim(),
    grade: grade || 'Kelas X SMA / Fase E',
    academicYear: '2025/2026',
    isActive: true,
    studentCount: 0,
    students: []
  };

  db.classes.push(newClass);
  writeDb(db);
  logAudit((req as any).user.name, 'CLASS_CREATED', `Membuat kelas baru: ${name} (${cleanCode})`);

  return res.json({ success: true, class: newClass });
});

app.put('/api/classes/:code/toggle', authMiddleware, requireRole(['admin', 'guru']), (req: Request, res: Response) => {
  const { code } = req.params;
  const db = readDb();
  const cls = db.classes.find((c: any) => c.code.toUpperCase() === code.toUpperCase());

  if (!cls) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Kelas tidak ditemukan.' });
  }

  cls.isActive = !cls.isActive;
  writeDb(db);
  logAudit((req as any).user.name, 'CLASS_TOGGLED', `Mengubah status kelas ${cls.name} (${cls.code}) menjadi ${cls.isActive ? 'AKTIF' : 'NONAKTIF'}`);

  return res.json({ success: true, class: cls });
});

app.put('/api/classes/:code/rename', authMiddleware, requireRole(['admin', 'guru']), (req: Request, res: Response) => {
  const { code } = req.params;
  const { name } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'MISSING_NAME', message: 'Nama kelas tidak boleh kosong.' });
  }

  const db = readDb();
  const cls = db.classes.find((c: any) => c.code.toUpperCase() === code.toUpperCase());

  if (!cls) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Kelas tidak ditemukan.' });
  }

  cls.name = name.trim();
  writeDb(db);
  logAudit((req as any).user.name, 'CLASS_RENAMED', `Mengubah nama kelas ${cls.code} menjadi ${cls.name}`);

  return res.json({ success: true, class: cls });
});

app.delete('/api/classes/:code', authMiddleware, requireRole(['admin', 'guru']), (req: Request, res: Response) => {
  const { code } = req.params;
  const db = readDb();
  const index = db.classes.findIndex((c: any) => c.code.toUpperCase() === code.toUpperCase());

  if (index === -1) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Kelas tidak ditemukan.' });
  }

  const removed = db.classes.splice(index, 1)[0];
  writeDb(db);
  logAudit((req as any).user.name, 'CLASS_DELETED', `Menghapus kelas ${removed.name} (${removed.code})`);

  return res.json({ success: true, message: `Kelas ${removed.name} (${removed.code}) berhasil dihapus.` });
});

/* ============================================================
   TEACHER STUDENT ACCOUNT MANAGEMENT APIS (Fallback Persistence)
============================================================ */
app.get('/api/teacher/students', authMiddleware, requireRole(['admin', 'guru']), (_req: Request, res: Response) => {
  const db = readDb();
  const students = (db.users || [])
    .filter((u: any) => u.role === 'siswa')
    .map((u: any) => ({
      id: u.id,
      username: u.username,
      name: u.name,
      role: 'siswa',
      classCode: u.classCode || '12345E',
      className: u.className || 'X-A',
      status: u.status || 'active',
      createdAt: u.createdAt || new Date().toISOString(),
    }));
  return res.json({ success: true, students });
});

app.post('/api/teacher/students', authMiddleware, requireRole(['admin', 'guru']), (req: Request, res: Response) => {
  const { username, password, name, classCode, className } = req.body;
  if (!username || !password || !name) {
    return res.status(400).json({ error: 'MISSING_FIELDS', message: 'Username, password, dan nama siswa wajib diisi.' });
  }

  const db = readDb();
  if (db.users.some((u: any) => u.username.toLowerCase() === String(username).trim().toLowerCase())) {
    return res.status(400).json({ error: 'USERNAME_EXISTS', message: 'Username tersebut sudah digunakan.' });
  }

  const newStudent = {
    id: `usr_siswa_${Date.now()}`,
    username: String(username).trim(),
    password: hashPassword(String(password)),
    role: 'siswa',
    name: String(name).trim(),
    classCode: classCode || '12345E',
    className: className || 'X-A',
    createdAt: new Date().toISOString(),
    status: 'active',
  };

  db.users.push(newStudent);
  syncDbClassStudents(db);
  writeDb(db);
  logAudit((req as any).user.name, 'STUDENT_CREATED', `Menambahkan akun siswa: ${newStudent.name} (${newStudent.username})`);

  return res.json({
    success: true,
    student: {
      id: newStudent.id,
      username: newStudent.username,
      name: newStudent.name,
      role: 'siswa',
      classCode: newStudent.classCode,
      className: newStudent.className,
      status: newStudent.status,
      createdAt: newStudent.createdAt,
    },
  });
});

app.put('/api/teacher/students/:id', authMiddleware, requireRole(['admin', 'guru']), (req: Request, res: Response) => {
  const { id } = req.params;
  const { name, username, classCode, className, status, newPassword } = req.body;
  const db = readDb();
  const target = db.users.find((u: any) => u.id === id && u.role === 'siswa');
  if (!target) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Akun siswa tidak ditemukan.' });
  }

  if (username && db.users.some((u: any) => u.id !== id && u.username.toLowerCase() === String(username).trim().toLowerCase())) {
    return res.status(400).json({ error: 'USERNAME_EXISTS', message: 'Username sudah dipakai akun lain.' });
  }

  if (name) target.name = String(name).trim();
  if (username) target.username = String(username).trim();
  if (classCode) target.classCode = classCode;
  if (className) target.className = className;
  if (status === 'active' || status === 'inactive') target.status = status;
  if (newPassword && String(newPassword).trim()) target.password = hashPassword(String(newPassword));

  syncDbClassStudents(db);
  writeDb(db);
  logAudit((req as any).user.name, 'STUDENT_UPDATED', `Memperbarui akun siswa: ${target.name} (${target.username})`);

  return res.json({
    success: true,
    student: {
      id: target.id,
      username: target.username,
      name: target.name,
      role: 'siswa',
      classCode: target.classCode,
      className: target.className,
      status: target.status,
      createdAt: target.createdAt,
    },
  });
});

app.delete('/api/teacher/students/:id', authMiddleware, requireRole(['admin', 'guru']), (req: Request, res: Response) => {
  const { id } = req.params;
  const db = readDb();
  const idx = db.users.findIndex((u: any) => u.id === id && u.role === 'siswa');
  if (idx === -1) {
    return res.status(404).json({ error: 'NOT_FOUND', message: 'Akun siswa tidak ditemukan.' });
  }
  const removed = db.users.splice(idx, 1)[0];
  syncDbClassStudents(db);
  writeDb(db);
  logAudit((req as any).user.name, 'STUDENT_DELETED', `Menghapus akun siswa: ${removed.name} (${removed.username})`);
  return res.json({ success: true });
});

/* ============================================================
   TEACHER QUESTION BANK & FILE PARSING APIS
============================================================ */
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }
});

function normalizeHeaderKey(rawKey: string): string {
  const k = (rawKey || '').toString().toLowerCase().trim().replace(/[^a-z0-9]/g, '');
  if (k.includes('materi') && !k.includes('sub')) return 'materi';
  if (k.includes('submateri') || k.includes('subtopik') || k.includes('subtopic')) return 'submateri';
  if (k.includes('pertanyaan') || k.includes('soal') || k.includes('question')) return 'questionText';
  if (k === 'a' || k === 'opsia' || k === 'pilihana' || k === 'optiona') return 'optA';
  if (k === 'b' || k === 'opsib' || k === 'pilihanb' || k === 'optionb') return 'optB';
  if (k === 'c' || k === 'opsic' || k === 'pilihanc' || k === 'optionc') return 'optC';
  if (k === 'd' || k === 'opsid' || k === 'pilihand' || k === 'optiond') return 'optD';
  if (k === 'e' || k === 'opsie' || k === 'pilihane' || k === 'optione') return 'optE';
  if (k.includes('kunci') || k.includes('jawaban') || k.includes('correct') || k.includes('key')) return 'correctKey';
  if (k.includes('bahas') || k.includes('jelas') || k.includes('explain')) return 'explanation';
  if (k.includes('sulit') || k.includes('kesulitan') || k.includes('diff')) return 'difficulty';
  if (k.includes('skor') || k.includes('nilai') || k.includes('score') || k.includes('poin')) return 'score';
  return k;
}

async function parseSpreadsheetBuffer(buffer: Buffer, originalName: string): Promise<any[]> {
  const workbook = new ExcelJS.Workbook();
  const items: any[] = [];

  if (originalName.toLowerCase().endsWith('.csv')) {
    await workbook.csv.read(buffer as any);
  } else {
    await workbook.xlsx.load(buffer as any);
  }

  for (const sheet of workbook.worksheets) {
    if (sheet.rowCount === 0) continue;
    const headerRow = sheet.getRow(1);
    const headers = headerRow.values as any[];
    if (!headers || headers.length < 2) continue;

    for (let rIdx = 2; rIdx <= sheet.rowCount; rIdx++) {
      const row = sheet.getRow(rIdx);
      const rawRow: Record<string, any> = {};
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const header = headers[colNumber];
        if (header != null) rawRow[String(header)] = cell.value;
      });
      const mapped: Record<string, any> = {};

      for (const [key, val] of Object.entries(rawRow)) {
        const normKey = normalizeHeaderKey(key);
        mapped[normKey] = val;
      }

      const qText = (mapped.questionText || '').toString().trim();
      const optA = (mapped.optA || '').toString().trim();
      const optB = (mapped.optB || '').toString().trim();
      const optC = (mapped.optC || '').toString().trim();
      const optD = (mapped.optD || '').toString().trim();
      const optE = (mapped.optE || '').toString().trim();

      if (!qText && !optA && !optB) continue;

      let rawKey = (mapped.correctKey || '').toString().toUpperCase().trim();
      if (rawKey.startsWith('A') || rawKey.includes('A')) rawKey = 'A';
      else if (rawKey.startsWith('B') || rawKey.includes('B')) rawKey = 'B';
      else if (rawKey.startsWith('C') || rawKey.includes('C')) rawKey = 'C';
      else if (rawKey.startsWith('D') || rawKey.includes('D')) rawKey = 'D';
      else if (rawKey.startsWith('E') || rawKey.includes('E')) rawKey = 'E';

      const materi = (mapped.materi || 'Eksponen dan Logaritma').toString().trim();
      const submateri = (mapped.submateri || 'Umum').toString().trim();
      const explanation = (mapped.explanation || '').toString().trim();
      const difficultyRaw = (mapped.difficulty || 'Sedang').toString().trim();
      const score = parseInt(mapped.score, 10) || 10;

      const warnings: string[] = [];
      if (!qText) warnings.push('Teks pertanyaan tidak boleh kosong');
      if (!optA || !optB || !optC || !optD) warnings.push('Pilihan A, B, C, D minimal harus terisi');
      if (!['A', 'B', 'C', 'D', 'E'].includes(rawKey)) warnings.push('Kunci jawaban tidak valid (harus A, B, C, D, atau E)');
      if (!explanation) warnings.push('Pembahasan belum terisi');

      const diff = difficultyRaw.toLowerCase().includes('dasar') ? 'Dasar' : difficultyRaw.toLowerCase().includes('tantangan') ? 'Tantangan' : 'Sedang';

      items.push({
        tempId: `imp-xl-${Date.now()}-${items.length}`,
        materi,
        submateri,
        questionText: qText,
        optA: optA || 'Pilihan A',
        optB: optB || 'Pilihan B',
        optC: optC || 'Pilihan C',
        optD: optD || 'Pilihan D',
        optE: optE || '',
        correctKey: ['A', 'B', 'C', 'D', 'E'].includes(rawKey) ? rawKey : 'A',
        explanation: explanation || 'Pembahasan hasil impor spreadsheet.',
        difficulty: diff,
        score,
        isValid: warnings.length === 0,
        warnings
      });
    }
  }

  return items;
}

const ai = new GoogleGenAI({});

async function parseDocumentWithGemini(buffer: Buffer, mimeType: string, filename: string): Promise<any[]> {
  try {
    let parts: any[] = [];

    const promptText = `
Anda adalah sistem AI ekstraksi Bank Soal Matematika SMA (MATH:TRACE).
Tugas Anda: Baca SELURUH isi dokumen Word ini dari awal hingga akhir tanpa ada soal yang terlewat.
Ekstrak SEMUA soal pilihan ganda maupun uraian beserta pilihan A, B, C, D, E (jika ada), kunci jawaban, pembahasan, materi, submateri, tingkat kesulitan, dan skor.

Hasilkan respon HANYA berupa JSON Array murni yang valid tanpa format markdown tambahan:
[
  {
    "materi": "Eksponen dan Logaritma",
    "submateri": "Sifat Eksponen",
    "questionText": "Nilai dari 2^3 x 2^2 adalah...",
    "optA": "8",
    "optB": "16",
    "optC": "32",
    "optD": "64",
    "optE": "128",
    "correctKey": "C",
    "explanation": "2^3 x 2^2 = 2^(3+2) = 2^5 = 32",
    "difficulty": "Dasar",
    "score": 10
  }
]
Ketentuan:
- Hasilkan SELURUH soal yang ada dalam file.
- Format rumus matematika, eksponen, akar, pecahan, logaritma dengan rapi.
- correctKey HARUS salah satu dari 'A', 'B', 'C', 'D', atau 'E'.
- Jika soal hanya memiliki 4 pilihan (A-D), isi optE dengan "".
- difficulty HARUS 'Dasar', 'Sedang', atau 'Tantangan'.
`;

    if (filename.toLowerCase().endsWith('.docx') || mimeType.includes('wordprocessingml')) {
      const result = await mammoth.extractRawText({ buffer });
      const extractedText = result.value || '';
      parts = [{ text: promptText + "\n\nIsi Dokumen Word:\n" + extractedText }];
    } else {
      const textContent = buffer.toString('utf-8');
      parts = [{ text: promptText + "\n\nIsi Teks Dokumen:\n" + textContent }];
    }

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [{ role: 'user', parts }],
      config: {
        responseMimeType: 'application/json'
      }
    });

    const responseText = response.text || '[]';
    const parsedRaw = JSON.parse(responseText);

    if (!Array.isArray(parsedRaw)) {
      throw new Error("Respon AI bukan array soal.");
    }

    return parsedRaw.map((q: any, idx: number) => {
      const materi = q.materi || 'Eksponen dan Logaritma';
      const submateri = q.submateri || 'Umum';
      const questionText = q.questionText || q.question || '';
      const optA = q.optA || q.options?.A || 'Pilihan A';
      const optB = q.optB || q.options?.B || 'Pilihan B';
      const optC = q.optC || q.options?.C || 'Pilihan C';
      const optD = q.optD || q.options?.D || 'Pilihan D';
      const optE = q.optE || q.options?.E || '';
      let correctKey = (q.correctKey || q.correct_answer || 'A').toString().toUpperCase().trim();
      if (!['A', 'B', 'C', 'D', 'E'].includes(correctKey)) correctKey = 'A';

      const explanation = q.explanation || q.pembahasan || 'Pembahasan hasil ekstraksi AI.';
      const difficulty = ['Dasar', 'Sedang', 'Tantangan'].includes(q.difficulty) ? q.difficulty : 'Sedang';
      const score = parseInt(q.score, 10) || 10;

      const warnings: string[] = [];
      if (!questionText) warnings.push('Teks pertanyaan tidak boleh kosong');
      if (!optA || !optB || !optC || !optD) warnings.push('Pilihan A, B, C, D harus lengkap');
      if (!explanation) warnings.push('Pembahasan belum terisi');

      return {
        tempId: `imp-ai-${Date.now()}-${idx}`,
        materi,
        submateri,
        questionText,
        optA,
        optB,
        optC,
        optD,
        optE,
        correctKey: correctKey as 'A' | 'B' | 'C' | 'D' | 'E',
        explanation,
        difficulty,
        score,
        isValid: warnings.length === 0,
        warnings
      };
    });
  } catch (err) {
    console.error("Gemini document parsing failed:", err);
    throw err;
  }
}

// Multi-format File Parsing Endpoint
app.post('/api/teacher/parse-file', authMiddleware, requireRole(['admin', 'guru']), upload.single('file'), async (req: Request, res: Response) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'NO_FILE', message: 'Harap unggah file soal terlebih dahulu.' });
    }

    const { originalname, buffer, mimetype } = req.file;
    const lowerName = originalname.toLowerCase();

    if (lowerName.endsWith('.pdf') || mimetype.includes('pdf')) {
      return res.status(400).json({ 
        error: 'PDF_DISABLED', 
        message: 'Format file PDF telah dinonaktifkan. Silakan gunakan format Excel (.xlsx), CSV (.csv), atau Word (.docx).' 
      });
    }

    let items: any[] = [];

    if (lowerName.endsWith('.xlsx') || mimetype.includes('spreadsheet') || mimetype.includes('excel') || lowerName.endsWith('.csv') || mimetype.includes('csv')) {
      items = await parseSpreadsheetBuffer(buffer, originalname);
    } else {
      items = await parseDocumentWithGemini(buffer, mimetype, originalname);
    }

    logAudit((req as any).user.name, 'FILE_PARSED', `Mengekstrak ${items.length} soal dari file ${originalname}`);

    return res.json({
      success: true,
      filename: originalname,
      questionsCount: items.length,
      questions: items
    });
  } catch (err: any) {
    console.error("Error parsing file:", err);
    return res.status(500).json({ error: 'PARSE_FAILED', message: err.message || 'Gagal membaca dan memproses isi file.' });
  }
});

// Bulk Save Question Bank Endpoint
app.post('/api/teacher/question-bank/bulk', authMiddleware, requireRole(['admin', 'guru']), (req: Request, res: Response) => {
  const { questions } = req.body;
  if (!Array.isArray(questions) || questions.length === 0) {
    return res.status(400).json({ error: 'INVALID_DATA', message: 'Data soal tidak valid atau kosong.' });
  }

  const db = readDb();
  if (!db.questionBank) db.questionBank = [];

  questions.forEach((item: any) => {
    db.questionBank.push({
      id: `q_bnk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      caseId: item.caseId || '01',
      question: item.question,
      createdAt: new Date().toISOString(),
      author: (req as any).user.name
    });
  });

  writeDb(db);
  logAudit((req as any).user.name, 'BANK_QUESTIONS_BULK_SAVED', `Menyimpan ${questions.length} soal baru ke Bank Soal`);

  return res.json({ success: true, count: questions.length });
});

// AI Question Generator Endpoint (Gemini Server-Side)
const aiGeneratorClient = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

app.post('/api/teacher/generate-questions-ai', authMiddleware, requireRole(['admin', 'guru']), async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'MISSING_API_KEY',
        message: 'Kunci API Gemini belum tersedia di server. Silakan periksa panel Settings > Secrets.',
      });
    }

    const {
      materi,
      submateri,
      questionType = 'mc',
      difficulty = 'Sedang',
      count = 3,
      score = 10,
      extraPrompt = '',
    } = req.body || {};

    if (!materi) {
      return res.status(400).json({ error: 'MISSING_TOPIC', message: 'Materi bab wajib dipilih.' });
    }

    const safeCount = Math.min(5, Math.max(1, Number(count) || 3));
    const safeType = questionType === 'essay' ? 'essay' : 'mc';
    const safeDiff = ['Mudah', 'Sedang', 'Sulit', 'Dasar', 'Tantangan'].includes(difficulty) ? difficulty : 'Sedang';
    const safeScore = Math.min(100, Math.max(1, Number(score) || 10));

    const prompt = `
Anda adalah pakar penyusun soal Matematika SMA Fase E / Kelas X Kurikulum Merdeka untuk platform MATH:TRACE.
Buat tepat ${safeCount} butir soal matematika dalam Bahasa Indonesia yang jelas, akurat secara matematis, dan bebas ambigu.

Spesifikasi Soal:
- Bab / Materi: ${String(materi)}
- Subbab / Fokus Topik: ${submateri ? String(submateri) : 'Umum sesuai bab'}
- Jenis Soal: ${safeType === 'mc' ? 'Pilihan Ganda 5 opsi (A, B, C, D, E)' : 'Essay / Uraian analitis'}
- Tingkat Kesulitan: ${safeDiff}
${extraPrompt ? `- Catatan Tambahan Guru: ${String(extraPrompt)}` : ''}

Aturan:
1. Untuk jenis Pilihan Ganda, sertakan tepat 5 pilihan jawaban (optA, optB, optC, optD, optE) yang masuk akal (pengecoh berasal dari miskonsepsi umum siswa), lalu tentukan correctKey ('A', 'B', 'C', 'D', atau 'E') dan explanation (pembahasan langkah demi langkah).
2. Untuk jenis Essay, isi optA, optB, optC, optD, optE dengan string '-', correctKey dengan 'A', dan isi explanation dengan kunci jawaban lengkap serta rubrik penilaian langkah penyelesaian.
3. Isi submateri dengan nama subbab yang spesifik.
`;

    const response = await aiGeneratorClient.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              submateri: { type: Type.STRING },
              questionText: { type: Type.STRING },
              optA: { type: Type.STRING },
              optB: { type: Type.STRING },
              optC: { type: Type.STRING },
              optD: { type: Type.STRING },
              optE: { type: Type.STRING },
              correctKey: { type: Type.STRING },
              explanation: { type: Type.STRING },
            },
            required: ['submateri', 'questionText', 'optA', 'optB', 'optC', 'optD', 'optE', 'correctKey', 'explanation'],
          },
        },
      },
    });

    const rawText = (response.text ?? '[]').trim();
    const parsed = JSON.parse(rawText);

    if (!Array.isArray(parsed)) {
      throw new Error('Format respon AI tidak berupa daftar soal.');
    }

    const generated = parsed.map((item: any, idx: number) => {
      const rawKey = String(item.correctKey || 'A').toUpperCase().trim();
      const validKey = (['A', 'B', 'C', 'D', 'E'].includes(rawKey) ? rawKey : 'A') as 'A' | 'B' | 'C' | 'D' | 'E';
      return {
        tempId: `ai-gen-${Date.now()}-${idx}`,
        questionType: safeType,
        submateri: String(item.submateri || submateri || 'Umum').trim(),
        questionText: String(item.questionText || '').trim(),
        optA: String(item.optA || 'Pilihan A').trim(),
        optB: String(item.optB || 'Pilihan B').trim(),
        optC: String(item.optC || 'Pilihan C').trim(),
        optD: String(item.optD || 'Pilihan D').trim(),
        optE: String(item.optE || 'Pilihan E').trim(),
        correctKey: validKey,
        explanation: String(item.explanation || 'Pembahasan oleh AI.').trim(),
        difficulty: safeDiff,
        score: safeScore,
      };
    }).filter((q: any) => q.questionText.length > 0);

    logAudit((req as any).user.name, 'AI_QUESTIONS_GENERATED', `Membuat ${generated.length} soal AI untuk materi ${materi}`);

    return res.json({
      success: true,
      questions: generated,
    });
  } catch (err: any) {
    console.error('AI question generation error:', err);
    return res.status(500).json({
      error: 'AI_GENERATION_FAILED',
      message: err?.message || 'Gagal menghasilkan soal dengan AI. Silakan coba lagi.',
    });
  }
});

// AI Rubric Grading & Thinking-Process Trace Endpoint
app.post('/api/teacher/grade-with-ai', authMiddleware, requireRole(['admin', 'guru']), async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'MISSING_API_KEY',
        message: 'Kunci API Gemini belum tersedia di server.',
      });
    }

    const { question, rubric = '', studentAnswer = '', maxScore = 10, confidence = 'sure' } = req.body || {};
    if (!question) {
      return res.status(400).json({ error: 'MISSING_QUESTION', message: 'Pertanyaan wajib disertakan.' });
    }

    const numericMax = Math.max(1, Number(maxScore) || 10);

    const prompt = `
Anda adalah asisten evaluator diagnostik matematika SMA (MATH:TRACE).
Tugas Anda menilai jawaban siswa dan menelusuri alur berpikir serta potensi miskonsepsi berdasarkan Kunci/Rubrik Jawaban dari guru.

Pertanyaan (format LaTeX/teks):
${String(question)}

Kunci / Rubrik Jawaban Acuan Guru:
${rubric ? String(rubric) : '(Tidak ada rubrik khusus — gunakan prinsip matematika baku yang benar)'}

Jawaban Siswa:
${studentAnswer ? String(studentAnswer) : '(Siswa tidak menuliskan jawaban)'}

Tingkat Keyakinan Siswa: ${confidence === 'sure' ? 'Yakin' : 'Tidak Yakin'}
Skor Maksimal: ${numericMax}

Berikan hasil evaluasi JSON terstruktur dalam Bahasa Indonesia:
- suggestedScore: angka bulat antara 0 sampai ${numericMax}
- traceInsight: analisis singkat cara berpikir/langkah siswa (1-2 kalimat)
- feedback: umpan balik konstruktif untuk siswa (1-2 kalimat)
- misconceptionDetected: boolean apakah ada miskonsepsi konseptual
`;

    const response = await aiGeneratorClient.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestedScore: { type: Type.INTEGER },
            traceInsight: { type: Type.STRING },
            feedback: { type: Type.STRING },
            misconceptionDetected: { type: Type.BOOLEAN },
          },
          required: ['suggestedScore', 'traceInsight', 'feedback', 'misconceptionDetected'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const clampedScore = Math.max(0, Math.min(numericMax, Math.round(Number(parsed.suggestedScore) || 0)));

    return res.json({
      success: true,
      suggestedScore: clampedScore,
      traceInsight: String(parsed.traceInsight || '').trim(),
      feedback: String(parsed.feedback || '').trim(),
      misconceptionDetected: Boolean(parsed.misconceptionDetected),
    });
  } catch (err: any) {
    console.error('AI rubric grading error:', err);
    return res.status(500).json({
      error: 'AI_GRADE_FAILED',
      message: err?.message || 'Gagal menilai dengan AI.',
    });
  }
});


/* ============================================================
   STARTUP & VITE INTEGRATION
============================================================ */
async function startServer() {
  const isProduction = process.env.NODE_ENV === 'production';
  app.get('/favicon.ico', (_req, res) => res.status(204).end());

  if (!isProduction) {
    // Mount Vite dev server in middleware mode
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files in production
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`MATH:TRACE full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});
