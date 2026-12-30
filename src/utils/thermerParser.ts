import type {RawSavedEntryRow, ReceiptAlign, ThermerEntry} from '../types/thermer';
import {bytesToDataUrl, detectImageMimeType} from './formatters';

export const TOKEN_SEPARATOR = 'h4sFw8Uj';
export const TOKEN_PREFIX_CLEAN = '000h4tKD8Uj';

function normalizeAlign(rawAlign: unknown): ReceiptAlign {
  const num = Number(rawAlign);
  if (num === 1) return 1;
  if (num === 2) return 2;
  return 0;
}

function isTruthyFlag(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val === 1;
  if (typeof val === 'string') {
    const trimmed = val.trim().toLowerCase();
    return trimmed === '1' || trimmed === 'true';
  }
  return false;
}

/**
 * Convert raw SQLite `imgcontent` (base64 string, data URL, or Uint8Array BLOB)
 * into a safe browser-renderable data URL.
 */
export function normalizeImageContent(imgContent: unknown): string | null {
  if (!imgContent) {
    return null;
  }

  if (imgContent instanceof Uint8Array) {
    if (imgContent.byteLength === 0) return null;
    const mime = detectImageMimeType(imgContent) ?? 'image/png';
    return bytesToDataUrl(imgContent, mime);
  }

  if (typeof imgContent !== 'string') {
    return null;
  }

  const trimmed = imgContent.trim();
  if (!trimmed) return null;

  if (/^data:image\/(png|jpeg|jpg|gif|webp);base64,/i.test(trimmed)) {
    return trimmed.replace(/\s+/g, '');
  }

  // Raw base64 payload (strip whitespace/newlines from Android Base64.DEFAULT)
  const cleaned = trimmed.replace(/\s+/g, '');
  if (cleaned.length < 16 || !/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
    return null;
  }
  const mime = cleaned.startsWith('/9j/')
    ? 'image/jpeg'
    : cleaned.startsWith('R0lGOD')
      ? 'image/gif'
      : cleaned.startsWith('UklGR')
        ? 'image/webp'
        : 'image/png';
  return `data:${mime};base64,${cleaned}`;
}

/**
 * Check whether a parsed JSON object looks like a raw byte-array image placeholder
 * emitted by Thermer (e.g. {"0":48,"1":49,...}).
 */
export function isNumericByteMapJson(obj: Record<string, unknown>): boolean {
  const keys = Object.keys(obj);
  if (keys.length === 0) return false;
  if ('ltext' in obj && 'rtext' in obj) return false;
  const sampleKeys = keys.slice(0, 12);
  return sampleKeys.every((k) => /^\d+$/.test(k) && typeof obj[k] === 'number');
}

function parseDividerChar(text: string): '-' | '_' | '*' | null {
  const trimmed = text.trim();
  if (/^-{3,}$/.test(trimmed)) return '-';
  if (/^_{3,}$/.test(trimmed)) return '_';
  if (/^\*{3,}$/.test(trimmed)) return '*';
  return null;
}

/**
 * Parse a single raw row from Thermer's `savedentries` table into a structured ThermerEntry.
 * Handles:
 * 1. JSON image objects ({"0":48,...}) and base64/BLOB `imgcontent`.
 * 2. Divider strings (---, ___, ***).
 * 3. JSON 2-column rows ({ ltext, rtext, lbold, rbold }).
 * 4. Token-delimited rows containing `h4sFw8Uj` or `000h4tKD8Uj`.
 * 5. Plain text rows honoring `align` (0/1/2), `boldstatus`, and `underlinestatus`.
 */
export function parseSavedEntryRow(row: RawSavedEntryRow): ThermerEntry {
  const align = normalizeAlign(row.align);
  const bold = isTruthyFlag(row.boldstatus);
  const underline = isTruthyFlag(row.underlinestatus);
  const imageDataUrl = normalizeImageContent(row.imgcontent);

  let rawContent = '';
  if (typeof row.content === 'string') {
    rawContent = row.content;
  } else if (row.content instanceof Uint8Array) {
    rawContent = new TextDecoder().decode(row.content);
  }

  const trimmed = rawContent.trim();

  const base: ThermerEntry = {
    id: Number(row._id),
    savedListId: Number(row.savedlistid),
    sort: Number(row.sort ?? row._id ?? 0),
    kind: 'text',
    align,
    size: 'normal',
    text: rawContent,
    bold,
    underline,
    leftText: '',
    rightText: '',
    leftBold: bold,
    rightBold: bold,
    dividerChar: '-',
    imageDataUrl,
    rawType: row.type ?? null,
  };

  // Rule 1: Image JSON (e.g. {"0":48,...}) or explicit image row with imgcontent
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Record<string, unknown>;

        if (isNumericByteMapJson(record)) {
          return {
            ...base,
            kind: 'image',
            align: row.align === undefined || row.align === null ? 1 : align,
            text: '',
          };
        }

        // Rule 2 (JSON 2-column): { ltext, rtext, lbold, rbold }
        if ('ltext' in record && 'rtext' in record) {
          const leftBold =
            'lbold' in record ? isTruthyFlag(record.lbold) : bold;
          const rightBold =
            'rbold' in record ? isTruthyFlag(record.rbold) : bold;
          return {
            ...base,
            kind: 'two_column',
            text: '',
            leftText: String(record.ltext ?? ''),
            rightText: String(record.rtext ?? ''),
            leftBold,
            rightBold,
          };
        }
      }
    } catch {
      // Not valid JSON; continue with other parsing rules.
    }
  }

  // Also treat rows with non-empty imageDataUrl and empty content as image rows.
  if (imageDataUrl && trimmed.length === 0) {
    return {
      ...base,
      kind: 'image',
      align: 1,
      text: '',
    };
  }

  // Rule 3: Divider (---, ___, ***)
  const dividerChar = parseDividerChar(trimmed);
  if (dividerChar) {
    return {
      ...base,
      kind: 'divider',
      dividerChar,
      text: dividerChar.repeat(3),
    };
  }

  // Rule 4: Token-delimited content (`h4sFw8Uj` or `000h4tKD8Uj`)
  if (
    rawContent.includes(TOKEN_SEPARATOR) ||
    rawContent.includes(TOKEN_PREFIX_CLEAN)
  ) {
    const cleaned = rawContent.split(TOKEN_PREFIX_CLEAN).join('');
    const parts = cleaned
      .split(TOKEN_SEPARATOR)
      .map((part) => part.trim())
      .filter((part) => part.length > 0);

    // Count leading pure-digit style flag tokens (e.g. ["0", "1", "Item", "10.000"])
    let leadingDigits = 0;
    while (leadingDigits < parts.length && /^\d+$/.test(parts[leadingDigits])) {
      leadingDigits += 1;
    }

    const remainingTextParts = parts.slice(leadingDigits);
    if (leadingDigits > 0 && remainingTextParts.length >= 2) {
      const leftText = remainingTextParts[remainingTextParts.length - 2];
      const rightText = remainingTextParts[remainingTextParts.length - 1];
      const leftBold =
        leadingDigits >= 2 ? parts[0] === '1' : parts[0] === '1' || bold;
      const rightBold =
        leadingDigits >= 2 ? parts[1] === '1' : bold;
      return {
        ...base,
        kind: 'two_column',
        text: '',
        leftText,
        rightText,
        leftBold,
        rightBold,
      };
    }

    // Also handle 2-column token string with digits at very start followed by fewer parts
    return {
      ...base,
      kind: 'text',
      text: parts.join(' '),
    };
  }

  // Rule 5: Plain text row (if row unexpectedly also has an imageDataUrl, attach it cleanly)
  return base;
}

/**
 * Format 0-based row index as 2-digit receipt line number ("01", "02", ..., "10", "100").
 */
export function formatRowNumber(index: number): string {
  return String(index + 1).padStart(2, '0');
}

/**
 * Format a two-column thermal printer line padded with spaces for exact monospace width.
 */
export function formatTwoColumnLine(
  leftText: string,
  rightText: string,
  charWidth: number,
): string {
  const left = leftText ?? '';
  const right = rightText ?? '';
  const gap = charWidth - left.length - right.length;
  if (gap >= 1) {
    return `${left}${' '.repeat(gap)}${right}`;
  }
  return `${left} ${right}`;
}

export function getPaperCharWidth(paperWidth: '50mm' | '80mm'): number {
  return paperWidth === '80mm' ? 48 : 32;
}

export const DEFAULT_IMAGE_SIZE = 45;
export const DEFAULT_IMAGE_MARGIN_TOP = 8;
export const DEFAULT_IMAGE_MARGIN_BOTTOM = 8;

interface ColonParts {
  label: string;
  value: string;
}

/**
 * Extract `label : value` from a left-aligned receipt row while avoiding
 * standalone timestamps (e.g. "14:30:05") or URLs ("https://...").
 */
export function parseColonParts(entry: ThermerEntry): ColonParts | null {
  const size = entry.size ?? 'normal';
  if (size !== 'normal') return null;

  if (entry.kind === 'text') {
    if (entry.align !== 0) return null;
    const raw = entry.text;
    // Skip multi-line text blocks so individual lines stay predictable.
    if (raw.includes('\n')) return null;
    const match = raw.match(/^([^:]{1,22}?)\s*:\s*(.*)$/);
    if (!match) return null;
    const label = match[1].trim();
    const value = match[2].trim();
    if (!label) return null;
    if (/^\d+$/.test(label)) return null; // skip time like 12:30
    if (/^https?$/i.test(label)) return null; // skip URLs
    return {label, value};
  }

  if (entry.kind === 'two_column') {
    const left = entry.leftText.trim();
    const right = entry.rightText.trim();
    if (!left) return null;
    if (left.endsWith(':')) {
      const label = left.slice(0, -1).trim();
      if (!label || label.length > 22) return null;
      return {label, value: right};
    }
    if (right.startsWith(':')) {
      if (left.length > 22) return null;
      return {label: left, value: right.slice(1).trim()};
    }
  }

  return null;
}

/**
 * Align `:` separators across contiguous groups of 2 or more `label : value`
 * rows so every colon lines up at the exact same monospace column.
 */
export function formatEntriesWithAlignedColons(
  entries: ThermerEntry[],
  maxCharWidth: number = 32,
): ThermerEntry[] {
  const result = entries.map((e) => ({...e}));
  let i = 0;

  while (i < result.length) {
    const parsedStart = parseColonParts(result[i]);
    if (!parsedStart) {
      i += 1;
      continue;
    }

    const group: Array<{index: number; parts: ColonParts}> = [];
    while (i < result.length) {
      const parts = parseColonParts(result[i]);
      if (!parts) break;
      group.push({index: i, parts});
      i += 1;
    }

    // Only align when there are at least 2 consecutive colon rows to line up.
    if (group.length < 2) {
      continue;
    }

    const rawMaxLabel = Math.max(...group.map((g) => g.parts.label.length));
    // Keep room for " : " plus reasonable value width on narrow thermal paper.
    const maxAllowedLabel = Math.max(4, maxCharWidth - 8);
    const padLabelLen = Math.min(rawMaxLabel, maxAllowedLabel);

    for (const item of group) {
      const paddedLabel =
        item.parts.label.length < padLabelLen
          ? item.parts.label.padEnd(padLabelLen, ' ')
          : item.parts.label;
      const entry = result[item.index];
      const alignedText = item.parts.value
        ? `${paddedLabel} : ${item.parts.value}`
        : `${paddedLabel} :`;

      if (entry.kind === 'text') {
        entry.text = alignedText;
      } else if (entry.kind === 'two_column') {
        entry.kind = 'text';
        entry.align = 0;
        entry.bold = entry.leftBold || entry.rightBold;
        entry.text = alignedText;
      }
    }
  }

  return result;
}

