import React, { useMemo, useState, useEffect } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  X,
  CheckCircle2,
  AlertTriangle,
  Info,
  AlertOctagon,
  Loader2,
  Inbox
} from 'lucide-react';

/* ============================================================
   1. BUTTON
============================================================ */
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'amber' | 'ghost';
  size?: 'sm' | 'md';
  loading?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  type = 'button',
  ...rest
}) => {
  const base =
    'inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap shrink-0 rounded-xl transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99] font-poppins';

  const sizeCls =
    size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-xs sm:text-sm';

  const variantCls = {
    primary:
      'bg-[#5B9A0E] hover:bg-[#4c820b] dark:bg-[var(--accent-lime)] dark:hover:bg-[var(--accent-lime-hover)] text-white dark:text-[var(--accent-lime-contrast)] shadow-xs',
    secondary:
      'bg-[var(--bg-panel)] hover:bg-[var(--bg-panel-muted)] text-[var(--text-primary)] border border-[var(--border-subtle)]',
    danger:
      'bg-red-600 hover:bg-red-700 text-white shadow-xs',
    amber:
      'bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30',
    ghost:
      'bg-transparent hover:bg-[var(--bg-panel-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
  }[variant];

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`${base} ${sizeCls} ${variantCls} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : icon}
      {children && <span>{children}</span>}
    </button>
  );
};

/* ============================================================
   2. TABS
============================================================ */
export interface TabItem<T extends string = string> {
  key: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
}

interface TabsProps<T extends string = string> {
  items: TabItem<T>[];
  activeKey: T;
  onChange: (key: T) => void;
  className?: string;
}

export function Tabs<T extends string = string>({
  items,
  activeKey,
  onChange,
  className = '',
}: TabsProps<T>) {
  return (
    <div
      role="tablist"
      className={`inline-flex flex-wrap items-center gap-1.5 p-1 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-2xl ${className}`}
    >
      {items.map(item => {
        const active = item.key === activeKey;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.key)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
              active
                ? 'bg-[var(--bg-panel)] text-[var(--text-primary)] shadow-xs border border-[var(--border-subtle)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span
                className={`font-mono-code text-[10px] px-1.5 py-0.5 rounded-md tabular-nums ${
                  active
                    ? 'bg-[#5B9A0E]/15 text-[#5B9A0E] dark:bg-[var(--accent-lime-bg)] dark:text-[var(--accent-lime)] font-bold'
                    : 'bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                }`}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ============================================================
   3. BADGE & STATUS BADGE
============================================================ */
export interface BadgeProps {
  tone?: 'neutral' | 'lime' | 'red' | 'amber' | 'orange' | 'sky' | 'purple';
  mono?: boolean;
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  tone = 'neutral',
  mono = false,
  children,
  className = '',
}) => {
  const toneCls = {
    neutral: 'bg-[var(--bg-panel-muted)] text-[var(--text-secondary)] border-[var(--border-subtle)]',
    lime: 'bg-lime-500/12 text-[#4d7c0f] dark:text-[var(--accent-lime)] border-lime-500/30',
    red: 'bg-red-500/12 text-red-700 dark:text-red-400 border-red-500/30',
    amber: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
    orange: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/35',
    sky: 'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/30',
    purple: 'bg-purple-500/12 text-purple-700 dark:text-purple-300 border-purple-500/30',
  }[tone];

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${
        mono ? 'font-mono-code tabular-nums' : 'font-poppins'
      } ${toneCls} ${className}`}
    >
      {children}
    </span>
  );
};

export const StatusBadge: React.FC<{ status: string; className?: string }> = ({
  status,
  className = '',
}) => {
  const s = String(status || '').toLowerCase();

  const map: Record<string, { label: string; tone: BadgeProps['tone'] }> = {
    aktif: { label: 'Aktif', tone: 'lime' },
    active: { label: 'Aktif', tone: 'lime' },
    dibuka: { label: 'Dibuka', tone: 'lime' },
    menunggu: { label: 'Menunggu', tone: 'amber' },
    pending: { label: 'Menunggu', tone: 'amber' },
    ditolak: { label: 'Ditolak', tone: 'red' },
    rejected: { label: 'Ditolak', tone: 'red' },
    nonaktif: { label: 'Nonaktif', tone: 'neutral' },
    inactive: { label: 'Nonaktif', tone: 'neutral' },
    ditutup: { label: 'Ditutup', tone: 'red' },
    baru: { label: 'Baru', tone: 'red' },
    ditinjau: { label: 'Ditinjau', tone: 'amber' },
    selesai: { label: 'Selesai', tone: 'lime' },
    diabaikan: { label: 'Diabaikan', tone: 'neutral' },
    rendah: { label: 'Rendah', tone: 'amber' },
    sedang: { label: 'Sedang', tone: 'orange' },
    tinggi: { label: 'Tinggi', tone: 'red' },
  };

  const resolved = map[s] || { label: status, tone: 'neutral' as const };
  return (
    <Badge tone={resolved.tone} className={className}>
      {resolved.label}
    </Badge>
  );
};

/* ============================================================
   4. MODAL & DRAWER
============================================================ */
export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  variant?: 'dialog' | 'drawer';
  size?: 'md' | 'lg' | 'xl';
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  variant = 'dialog',
  size = 'md',
  children,
  footer,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const widthCls =
    size === 'xl'
      ? 'max-w-3xl'
      : size === 'lg'
      ? 'max-w-2xl'
      : 'max-w-lg';

  if (variant === 'drawer') {
    return (
      <div className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px] animate-fadeIn">
        <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
        <div
          role="dialog"
          aria-modal="true"
          className={`relative z-10 w-full ${widthCls} h-full bg-[var(--bg-panel)] border-l border-[var(--border-subtle)] shadow-2xl flex flex-col`}
        >
          <div className="px-6 py-5 border-b border-[var(--border-subtle)] flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h3 className="text-lg font-extrabold text-[var(--text-primary)] font-display truncate">
                {title}
              </h3>
              {subtitle && (
                <p className="text-xs text-[var(--text-muted)] mt-0.5 font-poppins">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-[var(--bg-panel-muted)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              aria-label="Tutup panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-6 space-y-6">{children}</div>
          {footer && (
            <div className="px-6 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-panel-muted)] flex items-center justify-end gap-2">
              {footer}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] animate-fadeIn">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        className={`relative z-10 w-full ${widthCls} max-h-[90vh] bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl shadow-2xl flex flex-col overflow-hidden`}
      >
        <div className="px-6 py-5 border-b border-[var(--border-subtle)] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-lg font-extrabold text-[var(--text-primary)] font-display">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-[var(--text-muted)] mt-0.5 font-poppins">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-[var(--bg-panel-muted)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            aria-label="Tutup modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6 space-y-4">{children}</div>
        {footer && (
          <div className="px-6 py-4 border-t border-[var(--border-subtle)] bg-[var(--bg-panel-muted)] flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================
   5. TOAST CONTAINER
============================================================ */
export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  description?: string;
}

export const ToastContainer: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map(t => {
        const iconMap = {
          success: <CheckCircle2 className="w-4 h-4 text-[#5B9A0E] dark:text-[var(--accent-lime)] shrink-0 mt-0.5" />,
          error: <AlertOctagon className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />,
          warning: <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />,
          info: <Info className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />,
        }[t.type];

        const borderCls = {
          success: 'border-lime-500/40',
          error: 'border-red-500/50',
          warning: 'border-amber-500/50',
          info: 'border-sky-500/40',
        }[t.type];

        return (
          <div
            key={t.id}
            className={`pointer-events-auto bg-[var(--bg-panel)] border ${borderCls} rounded-2xl p-4 shadow-xl flex items-start gap-3 animate-fadeIn`}
          >
            {iconMap}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-[var(--text-primary)] font-display">
                {t.title}
              </p>
              {t.description && (
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                  {t.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-1 cursor-pointer"
              aria-label="Tutup notifikasi"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

/* ============================================================
   6. EMPTY STATE
============================================================ */
export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => {
  return (
    <div className="py-12 px-6 text-center bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl flex flex-col items-center justify-center space-y-3">
      <div className="w-12 h-12 rounded-2xl bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)]">
        {icon || <Inbox className="w-6 h-6" />}
      </div>
      <div className="space-y-1 max-w-md">
        <h4 className="text-sm font-bold text-[var(--text-primary)] font-display">{title}</h4>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{description}</p>
      </div>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
};

/* ============================================================
   7. REUSABLE DATA TABLE (Search, Filters, Sort, Pagination)
============================================================ */
export interface DataTableColumn<T> {
  key: string;
  header: string;
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  align?: 'left' | 'right' | 'center';
  className?: string;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  rowKey: (row: T) => string;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPredicate?: (row: T, query: string) => boolean;
  filterSlot?: React.ReactNode;
  actionSlot?: React.ReactNode;
  onRowClick?: (row: T) => void;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  defaultSortKey?: string;
  defaultSortDir?: 'asc' | 'desc';
}

export function DataTable<T>({
  data,
  columns,
  rowKey,
  searchPlaceholder = 'Cari data...',
  searchValue,
  onSearchChange,
  searchPredicate,
  filterSlot,
  actionSlot,
  onRowClick,
  pageSize = 10,
  emptyTitle = 'Belum ada data',
  emptyDescription = 'Data tidak ditemukan atau belum tersedia untuk filter saat ini.',
  defaultSortKey,
  defaultSortDir = 'desc',
}: DataTableProps<T>) {
  const [internalSearch, setInternalSearch] = useState('');
  const query = searchValue !== undefined ? searchValue : internalSearch;
  const setQuery = (v: string) => {
    setPage(1);
    if (onSearchChange) onSearchChange(v);
    else setInternalSearch(v);
  };

  const [sortKey, setSortKey] = useState<string | null>(defaultSortKey || null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(defaultSortDir);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !searchPredicate) return data;
    return data.filter(row => searchPredicate(row, q));
  }, [data, query, searchPredicate]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const col = columns.find(c => c.key === sortKey);
    if (!col || !col.sortValue) return filtered;
    const getter = col.sortValue;
    return [...filtered].sort((a, b) => {
      const av = getter(a);
      const bv = getter(b);
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      return sortDir === 'asc'
        ? String(av).localeCompare(String(bv), 'id')
        : String(bv).localeCompare(String(av), 'id');
    });
  }, [filtered, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sorted.slice(start, start + pageSize);
  }, [sorted, safePage, pageSize]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const handleToggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  return (
    <div className="bg-[var(--bg-panel)] border border-[var(--border-subtle)] rounded-3xl shadow-xs overflow-hidden">
      {/* Toolbar */}
      {(searchPredicate || filterSlot || actionSlot) && (
        <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            {searchPredicate && (
              <div className="relative flex-1 min-w-[200px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full pl-9 pr-3 py-2 bg-[var(--bg-panel-muted)] border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[#5B9A0E] dark:focus:border-[var(--accent-lime)] transition-colors"
                />
              </div>
            )}
            {filterSlot}
          </div>
          {actionSlot && <div className="flex items-center gap-2 flex-wrap">{actionSlot}</div>}
        </div>
      )}

      {/* Table or Empty */}
      {paginated.length === 0 ? (
        <div className="p-6">
          <EmptyState title={emptyTitle} description={emptyDescription} />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-panel-muted)]/70">
                {columns.map(col => {
                  const isSorted = sortKey === col.key;
                  const alignCls =
                    col.align === 'right'
                      ? 'text-right'
                      : col.align === 'center'
                      ? 'text-center'
                      : 'text-left';
                  return (
                    <th
                      key={col.key}
                      className={`px-4 py-3.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] font-mono-code whitespace-nowrap ${alignCls} ${col.className || ''}`}
                    >
                      {col.sortable && col.sortValue ? (
                        <button
                          type="button"
                          onClick={() => handleToggleSort(col.key)}
                          className={`inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] transition-colors cursor-pointer ${
                            col.align === 'right' ? 'flex-row-reverse' : ''
                          }`}
                        >
                          <span>{col.header}</span>
                          {isSorted ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-[#5B9A0E] dark:text-[var(--accent-lime)]" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-[#5B9A0E] dark:text-[var(--accent-lime)]" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-45" />
                          )}
                        </button>
                      ) : (
                        col.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
              {paginated.map(row => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`transition-colors ${
                    onRowClick
                      ? 'hover:bg-[var(--bg-panel-muted)]/60 cursor-pointer'
                      : 'hover:bg-[var(--bg-panel-muted)]/40'
                  }`}
                >
                  {columns.map(col => {
                    const alignCls =
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left';
                    return (
                      <td
                        key={col.key}
                        className={`px-4 py-3.5 align-middle text-[var(--text-primary)] ${alignCls} ${col.className || ''}`}
                      >
                        {col.render(row)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {sorted.length > 0 && (
        <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-panel-muted)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--text-muted)] font-mono-code">
          <span className="tabular-nums">
            Menampilkan {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sorted.length)} dari {sorted.length} entri
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:bg-[var(--bg-panel-muted)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 tabular-nums">
              Hal {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] hover:bg-[var(--bg-panel-muted)] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              aria-label="Halaman berikutnya"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
