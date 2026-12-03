/**
 * Normalizes ISO or Postgres timestamp strings so naive UTC timestamps
 * (without a trailing Z or +/-offset) are reliably parsed as UTC.
 */
export function normalizeUtcTimestamp(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') {
    return new Date().toISOString();
  }

  let s = raw.trim();
  if (!s) return new Date().toISOString();

  // Replace space between date and time with 'T' (e.g. "2026-11-25 09:16:12+00")
  s = s.replace(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/, '$1T$2');

  // Normalize short Postgres offsets like "+00" or "+07" -> "+00:00" / "+07:00"
  s = s.replace(/([+-]\d{2})$/, '$1:00');
  s = s.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');

  // If it's a date+time string without any timezone designator, treat as UTC
  const hasTz = /(?:Z|[+-]\d{2}:\d{2})$/i.test(s);
  if (!hasTz && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) {
    s = `${s}Z`;
  }

  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString();
  }
  return parsed.toISOString();
}

export function parseTimestamp(raw?: string | Date | null): Date {
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? new Date() : raw;
  }
  return new Date(normalizeUtcTimestamp(raw));
}

export function getRealtimeTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (
      !tz ||
      tz === 'UTC' ||
      tz === 'Etc/UTC' ||
      tz === 'GMT' ||
      tz === 'Etc/GMT' ||
      tz === 'Universal'
    ) {
      return 'Asia/Jakarta';
    }
    return tz;
  } catch {
    return 'Asia/Jakarta';
  }
}

export function formatRealtimeDateTime(
  raw?: string | Date | null,
  options?: { includeZone?: boolean; includeSeconds?: boolean }
): string {
  const date = parseTimestamp(raw);
  const timeZone = getRealtimeTimeZone();
  const formatOpts: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone,
    ...(options?.includeSeconds ? { second: '2-digit' } : {}),
    ...(options?.includeZone ? { timeZoneName: 'short' } : {}),
  };
  return date.toLocaleString('id-ID', formatOpts);
}
