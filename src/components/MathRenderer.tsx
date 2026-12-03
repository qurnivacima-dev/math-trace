import React, { useMemo } from 'react';
import katex from 'katex';

interface MathRendererProps {
  text: string;
  className?: string;
  inline?: boolean;
}

type Segment =
  | { kind: 'text'; value: string }
  | { kind: 'math'; value: string; display: boolean };

const LATEX_COMMAND_REGEX =
  /\\(frac|dfrac|tfrac|sqrt|int|sum|lim|prod|sin|cos|tan|cot|sec|csc|log|ln|alpha|beta|gamma|delta|theta|pi|sigma|omega|Delta|Sigma|Omega|le|leq|ge|geq|ne|neq|approx|pm|mp|times|div|cdot|infty|in|notin|subset|cup|cap|to|rightarrow|leftarrow|Rightarrow|text|mathrm|mathbf|left|right|overline|underline)\b/;

/**
 * Splits a string containing either:
 * 1) Explicit delimiters ($$...$$, $...$, \[...\], \(...\)), OR
 * 2) MathLive LaTeX output with \text{...} prose + inline math expressions, OR
 * 3) Raw math LaTeX expressions
 * into prose text segments (which wrap naturally) and KaTeX-rendered math spans.
 */
function parseSegments(input: string): Segment[] {
  const raw = (input || '').trim();
  if (!raw) return [];

  // 1. Check explicit delimiters first: $$...$$, \[...\], $...$, \(...\)
  const hasDelimiters =
    /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$/.test(raw);

  if (hasDelimiters) {
    const tokenRegex =
      /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$)/g;
    const parts: Segment[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = tokenRegex.exec(raw)) !== null) {
      if (match.index > lastIndex) {
        parts.push({ kind: 'text', value: raw.slice(lastIndex, match.index) });
      }
      const token = match[0];
      if (token.startsWith('$$') && token.endsWith('$$')) {
        parts.push({ kind: 'math', value: token.slice(2, -2), display: true });
      } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
        parts.push({ kind: 'math', value: token.slice(2, -2), display: true });
      } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
        parts.push({ kind: 'math', value: token.slice(2, -2), display: false });
      } else if (token.startsWith('$') && token.endsWith('$')) {
        parts.push({ kind: 'math', value: token.slice(1, -1), display: false });
      }
      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < raw.length) {
      parts.push({ kind: 'text', value: raw.slice(lastIndex) });
    }
    return parts;
  }

  // 2. Check MathLive mixed output containing \text{...}
  if (raw.includes('\\text{')) {
    const segments: Segment[] = [];
    let i = 0;
    let mathBuf = '';

    const flushMath = () => {
      const cleaned = mathBuf.trim();
      if (cleaned) {
        segments.push({ kind: 'math', value: cleaned, display: false });
      }
      mathBuf = '';
    };

    while (i < raw.length) {
      if (raw.startsWith('\\text{', i)) {
        flushMath();
        i += 6; // skip "\text{"
        let depth = 1;
        let textContent = '';
        while (i < raw.length && depth > 0) {
          const ch = raw[i];
          if (ch === '\\' && i + 1 < raw.length && (raw[i + 1] === '{' || raw[i + 1] === '}')) {
            textContent += raw[i + 1];
            i += 2;
            continue;
          }
          if (ch === '{') depth++;
          else if (ch === '}') {
            depth--;
            if (depth === 0) {
              i++;
              break;
            }
          }
          textContent += ch;
          i++;
        }
        if (textContent) {
          segments.push({ kind: 'text', value: textContent });
        }
      } else {
        mathBuf += raw[i];
        i++;
      }
    }
    flushMath();
    return segments;
  }

  // 3. If raw string is a multi-word prose sentence, extract inline math commands rather than turning the whole sentence into math
  const words = raw.split(/\s+/).filter(Boolean);
  const isMultiWordSentence = words.length > 2;

  if (isMultiWordSentence && LATEX_COMMAND_REGEX.test(raw)) {
    const inlineMathRegex =
      /(\\[a-zA-Z]+(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|\[[^\]]*\])*(?:\^[0-9a-zA-Z{}]|_\{[^{}]*\}|_[0-9a-zA-Z])*(?:\s*[-+*=<>]\s*[0-9a-zA-Z\\]+)*|[a-zA-Z0-9)\]}]\s*[\^_]\s*(?:\{[^{}]+\}|[a-zA-Z0-9+-]+))/g;

    const parts: Segment[] = [];
    let lastIndex = 0;
    let m: RegExpExecArray | null;

    while ((m = inlineMathRegex.exec(raw)) !== null) {
      if (m.index > lastIndex) {
        parts.push({ kind: 'text', value: raw.slice(lastIndex, m.index) });
      }
      parts.push({ kind: 'math', value: m[0], display: false });
      lastIndex = inlineMathRegex.lastIndex;
    }

    if (lastIndex < raw.length) {
      parts.push({ kind: 'text', value: raw.slice(lastIndex) });
    }

    if (parts.length > 0) {
      return parts;
    }
  }

  // 4. Standalone pure math expression (without delimiters, e.g. "x^2 + 5 = 10" or "\frac{1}{2}")
  // Never treat plain prose with "/" or "-" (e.g. "Benar / Salah" or "Ya/Tidak") as math italics
  const hasRealMathOperator =
    /[=<>^_+]/.test(raw) && !/[a-zA-Z]{3,}\s+[a-zA-Z]{3,}/.test(raw);
  const looksLikePureLatex =
    LATEX_COMMAND_REGEX.test(raw) ||
    (/^[a-zA-Z0-9)\]}\s\^_+*=<>|.,;:\-\(\)\\]+$/.test(raw) && hasRealMathOperator);

  if (looksLikePureLatex && (!isMultiWordSentence || raw.startsWith('\\'))) {
    return [{ kind: 'math', value: raw, display: false }];
  }

  // 5. Plain text (wraps naturally, keeps spaces, no math italicization)
  return [{ kind: 'text', value: raw }];
}

function renderKatexHtml(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return latex;
  }
}

export const MathRenderer: React.FC<MathRendererProps> = ({
  text,
  className = '',
  inline = false,
}) => {
  const segments = useMemo(() => parseSegments(text), [text]);

  if (!text) return null;

  const Wrapper = inline ? 'span' : 'div';

  return (
    <Wrapper className={`math-rendered-content break-words ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.kind === 'text') {
          return (
            <span key={idx} className="whitespace-pre-wrap">
              {seg.value}
            </span>
          );
        }
        const html = renderKatexHtml(seg.value, seg.display);
        return (
          <span
            key={idx}
            className={
              seg.display
                ? 'block my-2 overflow-x-auto py-1 text-center'
                : 'inline-block align-middle mx-0.5'
            }
            // Safe because katex.renderToString has trust: false and strict sanitization
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </Wrapper>
  );
};
