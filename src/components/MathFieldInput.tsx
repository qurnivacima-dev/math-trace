/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { MathfieldElement } from 'mathlive';
import 'mathlive/fonts.css';
import 'mathlive/static.css';
import { Keyboard, Sigma, Type as TypeIcon } from 'lucide-react';

// Prevent 404 requests for static sounds/fonts in Vite SPA; fonts are bundled via mathlive/fonts.css
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;

interface MathFieldInputProps {
  value: string;
  onChange: (latexValue: string) => void;
  placeholder?: string;
  defaultMode?: 'text' | 'math';
  compact?: boolean;
  hasError?: boolean;
  ariaLabel?: string;
}

const CUSTOM_MATH_KEYBOARD_LAYOUT = {
  label: 'Matematika',
  tooltip: 'Simbol & Rumus Matematika Lengkap',
  rows: [
    [
      { latex: '\\frac{#@}{#?}', label: '<span style="font-size:13px">a/b</span>', tooltip: 'Pecahan' },
      { latex: '\\sqrt{#@}', label: '√□', tooltip: 'Akar Kuadrat' },
      { latex: '\\sqrt[#?]{#@}', label: 'ⁿ√□', tooltip: 'Akar Pangkat n' },
      { latex: '#@^{#?}', label: 'xⁿ', tooltip: 'Pangkat' },
      { latex: '#@_{#?}', label: 'xₙ', tooltip: 'Subskrip' },
      { latex: '\\int_{#?}^{#?}', label: '∫', tooltip: 'Integral Tentu' },
      { latex: '\\sum_{#?}^{#?}', label: '∑', tooltip: 'Sigma Penjumlahan' },
      { latex: '\\lim_{x\\to #?}', label: 'lim', tooltip: 'Limit' },
      { latex: '\\log_{#?}\\left(#@\\right)', label: 'log', tooltip: 'Logaritma' },
      '[backspace]',
    ],
    [
      { latex: '\\sin\\left(#@\\right)', label: 'sin', tooltip: 'Sinus' },
      { latex: '\\cos\\left(#@\\right)', label: 'cos', tooltip: 'Kosinus' },
      { latex: '\\tan\\left(#@\\right)', label: 'tan', tooltip: 'Tangen' },
      { latex: '\\alpha', label: 'α', tooltip: 'Alpha' },
      { latex: '\\beta', label: 'β', tooltip: 'Beta' },
      { latex: '\\theta', label: 'θ', tooltip: 'Theta' },
      { latex: '\\pi', label: 'π', tooltip: 'Pi' },
      { latex: '\\Delta', label: 'Δ', tooltip: 'Delta' },
      { latex: '\\infty', label: '∞', tooltip: 'Tak Hingga' },
      { latex: '\\pm', label: '±', tooltip: 'Plus Minus' },
    ],
    [
      { latex: '\\le', label: '≤', tooltip: 'Lebih Kecil atau Sama Dengan' },
      { latex: '\\ge', label: '≥', tooltip: 'Lebih Besar atau Sama Dengan' },
      { latex: '\\ne', label: '≠', tooltip: 'Tidak Sama Dengan' },
      { latex: '\\approx', label: '≈', tooltip: 'Mendekati' },
      { latex: '\\times', label: '×', tooltip: 'Kali' },
      { latex: '\\div', label: '÷', tooltip: 'Bagi' },
      { latex: '\\cdot', label: '·', tooltip: 'Titik Kali' },
      { latex: '=', label: '=', tooltip: 'Sama Dengan' },
      { latex: '\\left(#@\\right)', label: '( )', tooltip: 'Kurung Buka Tutup' },
      { latex: '\\left|#0\\right|', label: '|x|', tooltip: 'Nilai Mutlak' },
    ],
    [
      '[7]', '[8]', '[9]', '[4]', '[5]', '[6]', '[1]', '[2]', '[3]', '[0]',
    ],
    [
      { latex: 'x', label: 'x' },
      { latex: 'y', label: 'y' },
      { latex: 'n', label: 'n' },
      { latex: '+', label: '+' },
      { latex: '-', label: '−' },
      { latex: '.', label: '.' },
      { latex: ',', label: ',' },
      '[left]',
      '[right]',
      '[hide-keyboard]',
    ],
  ],
};

const WRAP_CSS_TEXT = `
  :host {
    display: block !important;
    width: 100% !important;
    max-width: 100% !important;
  }
  .ML__container {
    display: flex !important;
    align-items: flex-start !important;
    width: 100% !important;
    min-width: 0 !important;
  }
  .ML__content {
    display: block !important;
    align-self: flex-start !important;
    overflow: visible !important;
    width: 100% !important;
    min-width: 0 !important;
  }
  .ML__latex {
    display: block !important;
    width: 100% !important;
    max-width: 100% !important;
    white-space: normal !important;
    word-wrap: break-word !important;
    overflow-wrap: anywhere !important;
    line-height: 1.65 !important;
  }
  .ML__latex > .ML__base {
    display: block !important;
    width: 100% !important;
    max-width: 100% !important;
    white-space: normal !important;
    overflow-wrap: anywhere !important;
  }
  .ML__text {
    white-space: pre-wrap !important;
    overflow-wrap: anywhere !important;
  }
  .ML__mfrac,
  .ML__sqrt,
  .ML__left-right,
  .ML__msubsup,
  .ML__vlist-t,
  .ML__op-group {
    white-space: nowrap !important;
  }
`;

let cachedWrapSheet: CSSStyleSheet | null = null;
let keyboardLayoutsConfigured = false;

function injectWrappingStyles(mf: MathfieldElement) {
  const sr = mf.shadowRoot;
  if (!sr) return;
  try {
    if ('adoptedStyleSheets' in sr && typeof CSSStyleSheet !== 'undefined') {
      if (!cachedWrapSheet) {
        cachedWrapSheet = new CSSStyleSheet();
        cachedWrapSheet.replaceSync(WRAP_CSS_TEXT);
      }
      if (!sr.adoptedStyleSheets.includes(cachedWrapSheet)) {
        sr.adoptedStyleSheets = [...sr.adoptedStyleSheets, cachedWrapSheet];
      }
      return;
    }
  } catch {
    // Fallback to <style> tag below
  }
  if (!sr.querySelector('style[data-mathtrace-wrap]')) {
    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-mathtrace-wrap', 'true');
    styleEl.textContent = WRAP_CSS_TEXT;
    sr.appendChild(styleEl);
  }
}

function ensureVirtualKeyboardConfigured() {
  const vk = window.mathVirtualKeyboard;
  if (!vk || keyboardLayoutsConfigured) return;
  try {
    vk.layouts = [
      CUSTOM_MATH_KEYBOARD_LAYOUT as any,
      'numeric',
      'symbols',
      'alphabetic',
      'greek',
    ];
    keyboardLayoutsConfigured = true;
  } catch {
    // Fallback to default MathLive layouts if custom layout structure is rejected
  }
}

function filterTextModeKeybindings(mf: MathfieldElement) {
  try {
    const current = mf.keybindings;
    if (!Array.isArray(current)) return;
    mf.keybindings = current.filter(kb => {
      if (kb.ifMode !== 'text') return true;
      const cmd = Array.isArray(kb.command) ? kb.command[0] : kb.command;
      const targetMode = Array.isArray(kb.command) ? kb.command[1] : '';
      // Do not allow plain quote or Escape in text mode to silently switch into math/latex mode
      if (
        (kb.key === 'shift+[Quote]' && cmd === 'switchMode' && targetMode === 'math') ||
        (kb.key === '[Escape]' && cmd === 'switchMode' && targetMode === 'latex')
      ) {
        return false;
      }
      return true;
    });
  } catch {
    // Ignore if keybindings cannot be customized
  }
}

export const MathFieldInput: React.FC<MathFieldInputProps> = ({
  value,
  onChange,
  placeholder = '',
  defaultMode = 'text',
  compact = false,
  hasError = false,
  ariaLabel,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mfRef = useRef<MathfieldElement | null>(null);
  const onChangeRef = useRef(onChange);
  const lastEmittedRef = useRef<string>(value);
  const prevValuePropRef = useRef<string>(value);
  const blurTimerRef = useRef<number | null>(null);
  const [currentMode, setCurrentMode] = useState<'math' | 'text' | 'latex'>(defaultMode);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState<boolean>(false);

  onChangeRef.current = onChange;

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const mf = new MathfieldElement();
    // Critical inside iframe: 'sandboxed' mounts VirtualKeyboard locally instead of VirtualKeyboardProxy
    mf.mathVirtualKeyboardPolicy = 'sandboxed';
    ensureVirtualKeyboardConfigured();

    mf.defaultMode = defaultMode;
    mf.smartMode = false;
    mf.smartFence = true;
    mf.smartSuperscript = true;
    mf.mathModeSpace = '\\:';
    filterTextModeKeybindings(mf);

    if (ariaLabel) {
      mf.setAttribute('aria-label', ariaLabel);
    }
    mf.value = value || '';
    lastEmittedRef.current = value || '';
    prevValuePropRef.current = value || '';

    mf.className = `mathtrace-mathfield w-full block outline-none ${
      compact ? 'mathtrace-mathfield-compact' : ''
    }`;

    injectWrappingStyles(mf);

    const clearPendingBlur = () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
    };

    const handleInput = () => {
      const nextVal = mf.value;
      lastEmittedRef.current = nextVal;
      prevValuePropRef.current = nextVal;
      onChangeRef.current(nextVal);
    };

    const syncMode = () => {
      setCurrentMode(mf.mode);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.stopPropagation();
      }
    };

    const handleFocus = () => {
      clearPendingBlur();
      ensureVirtualKeyboardConfigured();
      setCurrentMode(mf.mode);
      const vk = window.mathVirtualKeyboard as any;
      if (vk) {
        vk.connect?.();
        vk.update?.(mf);
        vk.show({ animate: true });
        setIsKeyboardVisible(true);
      }
    };

    const handleBlur = () => {
      clearPendingBlur();
      blurTimerRef.current = window.setTimeout(() => {
        const activeEl = document.activeElement;
        const isStillMathField = activeEl?.tagName === 'MATH-FIELD';
        const isInsideVk = Boolean(activeEl?.closest?.('.ML__keyboard'));
        if (!isStillMathField && !isInsideVk) {
          const vk = window.mathVirtualKeyboard;
          if (vk?.visible) {
            vk.hide({ animate: true });
          }
          setIsKeyboardVisible(false);
        }
      }, 160);
    };

    const handleVkToggle = () => {
      const vk = window.mathVirtualKeyboard;
      if (vk) {
        const focused = document.activeElement === mf || (typeof mf.hasFocus === 'function' && mf.hasFocus());
        setIsKeyboardVisible(Boolean(vk.visible) && focused);
      }
    };

    mf.addEventListener('input', handleInput);
    mf.addEventListener('mode-change', syncMode);
    mf.addEventListener('selection-change', syncMode);
    mf.addEventListener('keydown', handleKeyDown);
    mf.addEventListener('focus', handleFocus);
    mf.addEventListener('blur', handleBlur);

    const vkInstance = window.mathVirtualKeyboard;
    vkInstance?.addEventListener('virtual-keyboard-toggle', handleVkToggle);

    container.innerHTML = '';
    container.appendChild(mf);
    mfRef.current = mf;

    return () => {
      clearPendingBlur();
      const wasFocused = document.activeElement === mf || (typeof mf.hasFocus === 'function' && mf.hasFocus());
      mf.removeEventListener('input', handleInput);
      mf.removeEventListener('mode-change', syncMode);
      mf.removeEventListener('selection-change', syncMode);
      mf.removeEventListener('keydown', handleKeyDown);
      mf.removeEventListener('focus', handleFocus);
      mf.removeEventListener('blur', handleBlur);
      vkInstance?.removeEventListener('virtual-keyboard-toggle', handleVkToggle);
      if (wasFocused && vkInstance?.visible) {
        vkInstance.hide({ animate: false });
      }
      mfRef.current = null;
      container.innerHTML = '';
    };
  }, [defaultMode, compact, ariaLabel]);

  // Sync external value updates only when prop value changes externally (e.g. form reset or question selection)
  useEffect(() => {
    const mf = mfRef.current;
    if (!mf) return;
    if (value !== prevValuePropRef.current) {
      prevValuePropRef.current = value || '';
      if (mf.value !== (value || '')) {
        mf.value = value || '';
        lastEmittedRef.current = value || '';
      }
    }
  }, [value]);

  const handleContainerClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const mf = mfRef.current;
    if (mf && document.activeElement !== mf) {
      mf.focus();
    }
  };

  const handleToggleKeyboard = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const mf = mfRef.current;
    if (!mf) return;

    const vk = window.mathVirtualKeyboard as any;
    const wasThisFieldFocused =
      document.activeElement === mf || (typeof mf.hasFocus === 'function' && mf.hasFocus());
    const wasVisible = Boolean(vk?.visible);

    if (wasThisFieldFocused && wasVisible) {
      vk?.hide({ animate: true });
      setIsKeyboardVisible(false);
      return;
    }

    mf.focus();
    ensureVirtualKeyboardConfigured();
    if (vk) {
      vk.connect?.();
      vk.update?.(mf);
      vk.show({ animate: true });
      setIsKeyboardVisible(true);
    } else {
      try {
        mf.executeCommand('showVirtualKeyboard');
      } catch {
        // fallback
      }
    }
  };

  const handleToggleMode = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const mf = mfRef.current;
    if (!mf) return;
    mf.focus();
    const nextMode = mf.mode === 'text' ? 'math' : 'text';
    mf.executeCommand(['switchMode', nextMode]);
    setCurrentMode(mf.mode);
    if (nextMode === 'math') {
      ensureVirtualKeyboardConfigured();
      const vk = window.mathVirtualKeyboard as any;
      if (vk) {
        vk.connect?.();
        vk.update?.(mf);
        vk.show({ animate: true });
        setIsKeyboardVisible(true);
      }
    }
  };

  const isEmpty = (value || '').replace(/\\text\{([^}]*)\}/g, '$1').trim().length === 0;

  return (
    <div
      onClick={handleContainerClick}
      className={`relative rounded-xl border bg-[var(--bg-panel-muted)] transition-colors focus-within:border-[var(--accent-lime)] cursor-text ${
        hasError
          ? 'border-red-500 ring-1 ring-red-500/30'
          : 'border-[var(--border-subtle)]'
      }`}
    >
      {placeholder && isEmpty && (
        <span
          aria-hidden="true"
          style={{ fontFamily: "'Inter', system-ui, -apple-system, sans-serif" }}
          className={`pointer-events-none select-none absolute not-italic font-normal tracking-normal leading-relaxed text-[var(--text-muted)] z-0 ${
            compact
              ? 'left-3 right-20 top-2.5 text-xs truncate'
              : 'left-3.5 right-24 top-3 text-xs sm:text-sm'
          }`}
        >
          {placeholder}
        </span>
      )}

      <div
        ref={hostRef}
        className={`relative z-[1] ${compact ? 'pr-20 py-1.5 pl-3 min-h-[44px]' : 'pr-24 py-2.5 pl-3.5 min-h-[86px]'}`}
      />

      {/* Right-corner controls: Mode toggle (Teks / Rumus) & Virtual Keyboard icon */}
      <div className="absolute right-2 top-2 flex items-center gap-1 z-10">
        <button
          type="button"
          onMouseDown={e => e.preventDefault()}
          onClick={handleToggleMode}
          title={
            currentMode === 'text'
              ? 'Sedang dalam mode Teks. Klik untuk menyisipkan Rumus (Alt+=)'
              : 'Sedang dalam mode Rumus. Klik untuk mengetik Teks biasa (Alt+=)'
          }
          className={`px-2 py-1 rounded-lg border text-[10px] font-mono-code font-bold flex items-center gap-1 cursor-pointer transition-colors ${
            currentMode === 'math'
              ? 'border-[var(--accent-lime)] bg-[var(--accent-lime-bg)] text-[var(--accent-lime)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          {currentMode === 'math' ? (
            <>
              <Sigma className="w-3 h-3" />
              {!compact && <span>Rumus</span>}
            </>
          ) : (
            <>
              <TypeIcon className="w-3 h-3" />
              {!compact && <span>Teks</span>}
            </>
          )}
        </button>

        <button
          type="button"
          onMouseDown={e => e.preventDefault()}
          onClick={handleToggleKeyboard}
          title="Buka / Tutup Keyboard Matematika Virtual"
          aria-label="Keyboard Matematika Virtual"
          className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
            isKeyboardVisible
              ? 'border-[var(--accent-lime)] bg-[var(--accent-lime)] text-[var(--accent-lime-contrast)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:border-[var(--accent-lime)] hover:text-[var(--accent-lime)]'
          }`}
        >
          <Keyboard className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
