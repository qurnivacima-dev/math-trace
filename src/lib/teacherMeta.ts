export interface TeacherRegistrationMeta {
  sekolah?: string | null;
  nip_nuptk?: string | null;
  bukti_path?: string | null;
  status_override?: 'menunggu' | 'aktif' | 'ditolak' | 'nonaktif';
  alasan_status?: string | null;
  updated_at?: string;
}

const STORAGE_KEY = 'mathtrace_teacher_reg_meta_v1';

function readMetaMap(): Record<string, TeacherRegistrationMeta> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeMetaMap(map: Record<string, TeacherRegistrationMeta>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function saveTeacherMeta(
  id: string | null | undefined,
  username: string | null | undefined,
  meta: TeacherRegistrationMeta
): void {
  const map = readMetaMap();
  const payload: TeacherRegistrationMeta = {
    ...(id && map[`id:${id}`] ? map[`id:${id}`] : {}),
    ...(username && map[`u:${username.trim().toLowerCase()}`]
      ? map[`u:${username.trim().toLowerCase()}`]
      : {}),
    ...meta,
    updated_at: new Date().toISOString(),
  };
  if (id) map[`id:${id}`] = payload;
  if (username && username.trim()) map[`u:${username.trim().toLowerCase()}`] = payload;
  writeMetaMap(map);
}

export function getTeacherMeta(
  id?: string | null,
  username?: string | null
): TeacherRegistrationMeta | null {
  const map = readMetaMap();
  if (id && map[`id:${id}`]) return map[`id:${id}`];
  if (username && username.trim() && map[`u:${username.trim().toLowerCase()}`]) {
    return map[`u:${username.trim().toLowerCase()}`];
  }
  return null;
}

export function deleteTeacherMeta(id?: string | null, username?: string | null): void {
  const map = readMetaMap();
  if (id) delete map[`id:${id}`];
  if (username && username.trim()) delete map[`u:${username.trim().toLowerCase()}`];
  writeMetaMap(map);
}
