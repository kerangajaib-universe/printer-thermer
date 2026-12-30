import {useRef, useState, type ChangeEvent} from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  Bold,
  Check,
  Columns2,
  Download,
  Image as ImageIcon,
  Loader2,
  Minus,
  Plus,
  Printer,
  Trash2,
  Type,
  Underline,
  X,
} from 'lucide-react';
import type {BluetoothPrinterState} from '../hooks/useBluetoothPrinter';
import type {
  EntryKind,
  EntryTextSize,
  PaperWidth,
  ReceiptAlign,
  ReceiptFont,
  ThermerEntry,
  ThermerReceipt,
} from '../types/thermer';
import {downloadReceiptPng} from '../utils/receiptCanvas';
import {
  alignReceiptColons,
  DEFAULT_IMAGE_MARGIN_BOTTOM,
  DEFAULT_IMAGE_MARGIN_TOP,
  DEFAULT_IMAGE_SIZE,
  formatRowNumber,
  getPaperCharWidth,
} from '../utils/thermerParser';
import {ReceiptPreviewPaper} from './ReceiptPreviewPaper';

const RECEIPT_FONT_STORAGE_KEY = 'thermer_web_receipt_font';

const TEXT_SIZE_OPTIONS: Array<{
  value: EntryTextSize;
  label: string;
  title: string;
}> = [
  {value: 'normal', label: 'Normal', title: 'Ukuran Normal'},
  {value: 'double_height', label: 'Tinggi 2x', title: 'Tinggi 2x (Double Height)'},
  {value: 'double_both', label: 'Besar 2x', title: 'Besar 2x (Double Width & Height)'},
];

interface ReceiptEditorViewProps {
  receipt: ThermerReceipt;
  entries: ThermerEntry[];
  printer: BluetoothPrinterState;
  onBack: () => void;
  onRenameReceipt: (newName: string) => void;
  onUpdateEntry: (entryId: number, patch: Partial<ThermerEntry>) => void;
  onAddEntry: (kind: EntryKind) => number;
  onDeleteEntry: (entryId: number) => void;
  onMoveEntry: (entryId: number, direction: 'up' | 'down') => void;
  onReplaceEntries: (nextEntries: ThermerEntry[]) => void;
}

export function ReceiptEditorView({
  receipt,
  entries,
  printer,
  onBack,
  onRenameReceipt,
  onUpdateEntry,
  onAddEntry,
  onDeleteEntry,
  onMoveEntry,
  onReplaceEntries,
}: ReceiptEditorViewProps) {
  const [selectedEntryId, setSelectedEntryId] = useState<number | null>(null);
  const [mobileTab, setMobileTab] = useState<'editor' | 'preview'>('editor');
  const [paperWidth, setPaperWidth] = useState<PaperWidth>('50mm');
  const [receiptFont, setReceiptFont] = useState<ReceiptFont>(() => {
    try {
      const saved = localStorage.getItem(RECEIPT_FONT_STORAGE_KEY);
      if (saved === 'Anonymous Pro' || saved === 'Inconsolata') {
        return saved;
      }
    } catch {
      // Ignore storage read errors.
    }
    return 'Inconsolata';
  });
  const [pngBusy, setPngBusy] = useState(false);
  const [editorNotice, setEditorNotice] = useState<{
    tone: 'success' | 'info';
    text: string;
  } | null>(null);
  const [actionMessage, setActionMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const activeLogoEntryIdRef = useRef<number | null>(null);

  const handleAlignColons = () => {
    setActionMessage(null);
    const {entries: aligned, alignedCount, colonColumn} = alignReceiptColons(
      entries,
      getPaperCharWidth(paperWidth),
    );
    if (alignedCount < 2) {
      setEditorNotice({
        tone: 'info',
        text: 'Tidak ditemukan minimal 2 baris rata kiri berformat "label : nilai" untuk disejajarkan.',
      });
      return;
    }
    const changed = aligned.some(
      (row, i) =>
        row.text !== entries[i]?.text ||
        row.kind !== entries[i]?.kind ||
        row.align !== entries[i]?.align,
    );
    if (changed) {
      onReplaceEntries(aligned);
      setEditorNotice({
        tone: 'success',
        text: `${alignedCount} baris tanda titik dua (:) berhasil disejajarkan di kolom ${colonColumn}.`,
      });
    } else {
      setEditorNotice({
        tone: 'success',
        text: `Semua ${alignedCount} baris titik dua (:) sudah sejajar rapi di kolom ${colonColumn}.`,
      });
    }
  };

  const handleAdd = (kind: EntryKind) => {
    const newId = onAddEntry(kind);
    setSelectedEntryId(newId);
    setMobileTab('editor');
  };

  const handleLogoFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const targetId = activeLogoEntryIdRef.current;
    event.target.value = '';
    if (!file || targetId === null) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateEntry(targetId, {imageDataUrl: reader.result, kind: 'image'});
      }
    };
    reader.readAsDataURL(file);
  };

  const handleBluetoothPrint = async () => {
    setActionMessage(null);
    await printer.print(entries, paperWidth);
  };

  const handleBrowserPrint = () => {
    setActionMessage(null);
    printer.clearMessages();
    document.body.classList.toggle('print-80mm', paperWidth === '80mm');
    window.print();
  };

  const handleReceiptFontChange = (font: ReceiptFont) => {
    setReceiptFont(font);
    try {
      localStorage.setItem(RECEIPT_FONT_STORAGE_KEY, font);
    } catch {
      // Ignore storage write errors.
    }
  };

  const handleDownloadPng = async () => {
    setPngBusy(true);
    setActionMessage(null);
    printer.clearMessages();
    try {
      await downloadReceiptPng(receipt.name, entries, paperWidth, receiptFont);
      setActionMessage({
        tone: 'success',
        text: `Gambar nota (${paperWidth}, ${receiptFont}) berhasil diunduh dalam format PNG.`,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal membuat gambar PNG nota.';
      console.error('[Thermer Web] PNG Export Error:', err);
      setActionMessage({tone: 'error', text: msg});
    } finally {
      setPngBusy(false);
    }
  };

  const isBusy = pngBusy || printer.connecting || printer.printing;

  return (
    <div className="flex flex-1 flex-col">
      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={handleLogoFileChange}
        className="sr-only"
        aria-label="Pilih gambar logo nota"
      />

      {/* Editor Sub-header */}
      <div className="border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              aria-label="Kembali ke Daftar Nota"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Daftar Nota</span>
            </button>

            <label htmlFor="receipt-title-input" className="sr-only">
              Nama nota
            </label>
            <input
              id="receipt-title-input"
              type="text"
              value={receipt.name}
              onChange={(event) => onRenameReceipt(event.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-base font-semibold text-slate-900 transition-colors hover:border-slate-200 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden text-xs text-slate-500 sm:inline">
              {entries.length} baris · Tersimpan otomatis
            </span>

            {/* Mobile/tablet mode switcher */}
            <div
              role="tablist"
              aria-label="Mode tampilan editor nota"
              className="inline-flex rounded-lg bg-slate-100 p-1 lg:hidden"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'editor'}
                onClick={() => setMobileTab('editor')}
                className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  mobileTab === 'editor'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Editor
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileTab === 'preview'}
                onClick={() => setMobileTab('preview')}
                className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  mobileTab === 'preview'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pratinjau
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_460px] lg:items-start print:block print:p-0">
        {/* LEFT COLUMN: Numbered Line Editor */}
        <section
          aria-label="Editor baris nota"
          className={`${mobileTab === 'editor' ? 'block' : 'hidden'} lg:block space-y-4 print:hidden`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-sm font-semibold text-slate-900">
              Baris Nota ({entries.length})
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAlignColons}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 whitespace-nowrap"
              >
                <AlignJustify className="h-3.5 w-3.5" aria-hidden="true" />
                Rapikan Titik Dua (:)
              </button>
              <p className="hidden text-xs text-slate-500 sm:block">
                Klik baris untuk mengedit
              </p>
            </div>
          </div>

          {editorNotice && (
            <div
              role="status"
              className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                editorNotice.tone === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
              }`}
            >
              <div className="flex items-start gap-2">
                {editorNotice.tone === 'success' && (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                )}
                <span>{editorNotice.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setEditorNotice(null)}
                aria-label="Tutup pemberitahuan"
                className="rounded p-0.5 opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {entries.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-slate-700">
                  Belum ada baris di nota ini.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Tekan tombol &ldquo;+ Teks&rdquo;, &ldquo;+ 2 Kolom&rdquo;, &ldquo;+ Garis&rdquo;, atau &ldquo;+ Gambar&rdquo; di bawah untuk mulai.
                </p>
              </div>
            ) : (
              entries.map((entry, idx) => {
                const isSelected = selectedEntryId === entry.id;
                const lineNo = formatRowNumber(idx);

                return (
                  <div
                    key={entry.id}
                    className={`transition-colors ${
                      isSelected ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    {/* Compact clickable row header */}
                    <div className="flex items-start gap-2 px-3 py-2.5 sm:px-4">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedEntryId(isSelected ? null : entry.id)
                        }
                        aria-expanded={isSelected}
                        aria-label={`Edit baris ${lineNo}`}
                        className="flex min-h-[36px] min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-blue-600 rounded"
                      >
                        <span className="w-7 shrink-0 font-mono text-xs font-medium text-slate-400 tabular-nums">
                          {lineNo}
                        </span>

                        <div className="min-w-0 flex-1 font-mono text-[13px] text-slate-900">
                          {entry.kind === 'divider' && (
                            <span className="block truncate text-slate-500">
                              {entry.dividerChar.repeat(24)} (Garis pemisah)
                            </span>
                          )}

                          {entry.kind === 'image' && (
                            <span className="inline-flex items-center gap-2 text-xs text-slate-600 tabular-nums">
                              <ImageIcon className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                              {entry.imageDataUrl
                                ? `Gambar / Logo terpasang · ${entry.imageSize ?? DEFAULT_IMAGE_SIZE}%`
                                : `[Placeholder Logo / Gambar] · ${entry.imageSize ?? DEFAULT_IMAGE_SIZE}%`}
                            </span>
                          )}

                          {entry.kind === 'two_column' && (() => {
                            const leftAlign = entry.leftAlign ?? 0;
                            const rightAlign = entry.rightAlign ?? 2;
                            const alignCls = (a: ReceiptAlign) =>
                              a === 1 ? 'text-center' : a === 2 ? 'text-right' : 'text-left';
                            const isDefaultSplit = leftAlign === 0 && rightAlign === 2;
                            return (
                              <div
                                className={
                                  isDefaultSplit
                                    ? 'flex items-baseline justify-between gap-3'
                                    : 'grid grid-cols-2 items-baseline gap-3'
                                }
                              >
                                <span
                                  className={`truncate whitespace-pre ${alignCls(leftAlign)} ${
                                    entry.leftBold ? 'font-bold' : ''
                                  }`}
                                >
                                  {entry.leftText || '(kolom kiri kosong)'}
                                </span>
                                <span
                                  className={`truncate whitespace-pre tabular-nums ${
                                    isDefaultSplit ? 'shrink-0' : ''
                                  } ${alignCls(rightAlign)} ${
                                    entry.rightBold ? 'font-bold' : ''
                                  }`}
                                >
                                  {entry.rightText || '(kanan)'}
                                </span>
                              </div>
                            );
                          })()}

                          {entry.kind === 'text' && (
                            <div
                              className={`flex items-center gap-2 ${
                                entry.align === 1
                                  ? 'justify-center'
                                  : entry.align === 2
                                    ? 'justify-end'
                                    : 'justify-start'
                              }`}
                            >
                              <span
                                className={`truncate whitespace-pre ${entry.bold ? 'font-bold' : ''} ${
                                  entry.underline ? 'underline' : ''
                                }`}
                              >
                                {entry.text || '(baris kosong)'}
                              </span>
                              {(entry.size === 'double_height' ||
                                entry.size === 'double_both') && (
                                <span className="shrink-0 font-sans text-[11px] font-medium text-blue-700">
                                  {entry.size === 'double_height' ? '2x Tinggi' : '2x Besar'}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </button>

                      {/* Reorder & Delete controls */}
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => onMoveEntry(entry.id, 'up')}
                          disabled={idx === 0}
                          aria-label={`Pindah baris ${lineNo} ke atas`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveEntry(entry.id, 'down')}
                          disabled={idx === entries.length - 1}
                          aria-label={`Pindah baris ${lineNo} ke bawah`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedEntryId === entry.id) {
                              setSelectedEntryId(null);
                            }
                            onDeleteEntry(entry.id);
                          }}
                          aria-label={`Hapus baris ${lineNo}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Inline Editor Panel */}
                    {isSelected && (
                      <div className="border-t border-blue-100/80 bg-white px-4 py-3.5 sm:pl-14">
                        {entry.kind === 'text' && (
                          <div className="space-y-3">
                            <label htmlFor={`edit-text-${entry.id}`} className="sr-only">
                              Isi teks baris {lineNo}
                            </label>
                            <textarea
                              id={`edit-text-${entry.id}`}
                              rows={Math.max(1, entry.text.split('\n').length)}
                              value={entry.text}
                              onChange={(event) =>
                                onUpdateEntry(entry.id, {text: event.target.value})
                              }
                              placeholder="Ketik teks baris nota…"
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                                {([0, 1, 2] as ReceiptAlign[]).map((a) => {
                                  const Icon =
                                    a === 0 ? AlignLeft : a === 1 ? AlignCenter : AlignRight;
                                  const label =
                                    a === 0 ? 'Rata Kiri' : a === 1 ? 'Rata Tengah' : 'Rata Kanan';
                                  return (
                                    <button
                                      key={a}
                                      type="button"
                                      onClick={() => onUpdateEntry(entry.id, {align: a})}
                                      aria-label={label}
                                      aria-pressed={entry.align === a}
                                      className={`inline-flex h-8 w-9 items-center justify-center rounded-md transition-colors ${
                                        entry.align === a
                                          ? 'bg-white text-blue-700 shadow-sm'
                                          : 'text-slate-600 hover:text-slate-900'
                                      }`}
                                    >
                                      <Icon className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                  );
                                })}
                              </div>

                              <button
                                type="button"
                                aria-pressed={entry.bold}
                                onClick={() => onUpdateEntry(entry.id, {bold: !entry.bold})}
                                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                                  entry.bold
                                    ? 'border-blue-700 bg-blue-50 text-blue-800'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <Bold className="h-3.5 w-3.5" aria-hidden="true" />
                                Tebal
                              </button>

                              <button
                                type="button"
                                aria-pressed={entry.underline}
                                onClick={() =>
                                  onUpdateEntry(entry.id, {underline: !entry.underline})
                                }
                                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                                  entry.underline
                                    ? 'border-blue-700 bg-blue-50 text-blue-800'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <Underline className="h-3.5 w-3.5" aria-hidden="true" />
                                Garis Bawah
                              </button>

                              <div
                                role="group"
                                aria-label={`Ukuran teks baris ${lineNo}`}
                                className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                              >
                                {TEXT_SIZE_OPTIONS.map((opt) => {
                                  const active = (entry.size ?? 'normal') === opt.value;
                                  return (
                                    <button
                                      key={opt.value}
                                      type="button"
                                      title={opt.title}
                                      aria-label={opt.title}
                                      aria-pressed={active}
                                      onClick={() =>
                                        onUpdateEntry(entry.id, {size: opt.value})
                                      }
                                      className={`inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                                        active
                                          ? 'bg-white text-blue-700 shadow-sm'
                                          : 'text-slate-600 hover:text-slate-900'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>

                              {entry.text.includes(':') && (
                                <button
                                  type="button"
                                  onClick={handleAlignColons}
                                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 whitespace-nowrap"
                                >
                                  <AlignJustify className="h-3.5 w-3.5" aria-hidden="true" />
                                  Sejajarkan (:)
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {entry.kind === 'two_column' && (() => {
                          const leftAlign = entry.leftAlign ?? 0;
                          const rightAlign = entry.rightAlign ?? 2;
                          const inputAlignCls = (a: ReceiptAlign) =>
                            a === 1 ? 'text-center' : a === 2 ? 'text-right' : 'text-left';

                          return (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <label
                                    htmlFor={`edit-left-${entry.id}`}
                                    className="text-xs font-medium text-slate-600"
                                  >
                                    Kolom Kiri
                                  </label>
                                  <div className="flex items-center gap-1">
                                    <div
                                      role="group"
                                      aria-label={`Posisi teks kolom kiri baris ${lineNo}`}
                                      className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5"
                                    >
                                      {([0, 1, 2] as ReceiptAlign[]).map((a) => {
                                        const Icon =
                                          a === 0 ? AlignLeft : a === 1 ? AlignCenter : AlignRight;
                                        const label =
                                          a === 0
                                            ? 'Kolom kiri rata kiri'
                                            : a === 1
                                              ? 'Kolom kiri rata tengah'
                                              : 'Kolom kiri rata kanan';
                                        return (
                                          <button
                                            key={a}
                                            type="button"
                                            title={label}
                                            aria-label={label}
                                            aria-pressed={leftAlign === a}
                                            onClick={() =>
                                              onUpdateEntry(entry.id, {leftAlign: a})
                                            }
                                            className={`inline-flex h-6 w-7 items-center justify-center rounded transition-colors ${
                                              leftAlign === a
                                                ? 'bg-white text-blue-700 shadow-sm'
                                                : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                          >
                                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                          </button>
                                        );
                                      })}
                                    </div>
                                    <button
                                      type="button"
                                      aria-label={`Tebal kolom kiri baris ${lineNo}`}
                                      aria-pressed={entry.leftBold}
                                      onClick={() =>
                                        onUpdateEntry(entry.id, {leftBold: !entry.leftBold})
                                      }
                                      className={`inline-flex h-7 items-center gap-1 rounded px-2 text-xs font-medium ${
                                        entry.leftBold
                                          ? 'bg-blue-100 text-blue-800'
                                          : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                                      }`}
                                    >
                                      <Bold className="h-3 w-3" aria-hidden="true" />
                                      B
                                    </button>
                                  </div>
                                </div>
                                <input
                                  id={`edit-left-${entry.id}`}
                                  type="text"
                                  value={entry.leftText}
                                  onChange={(event) =>
                                    onUpdateEntry(entry.id, {leftText: event.target.value})
                                  }
                                  placeholder="Nama item / label"
                                  className={`min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100 ${inputAlignCls(leftAlign)}`}
                                />
                              </div>

                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <label
                                    htmlFor={`edit-right-${entry.id}`}
                                    className="text-xs font-medium text-slate-600"
                                  >
                                    Kolom Kanan
                                  </label>
                                  <div className="flex items-center gap-1">
                                    <div
                                      role="group"
                                      aria-label={`Posisi teks kolom kanan baris ${lineNo}`}
                                      className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5"
                                    >
                                      {([0, 1, 2] as ReceiptAlign[]).map((a) => {
                                        const Icon =
                                          a === 0 ? AlignLeft : a === 1 ? AlignCenter : AlignRight;
                                        const label =
                                          a === 0
                                            ? 'Kolom kanan rata kiri'
                                            : a === 1
                                              ? 'Kolom kanan rata tengah'
                                              : 'Kolom kanan rata kanan';
                                        return (
                                          <button
                                            key={a}
                                            type="button"
                                            title={label}
                                            aria-label={label}
                                            aria-pressed={rightAlign === a}
                                            onClick={() =>
                                              onUpdateEntry(entry.id, {rightAlign: a})
                                            }
                                            className={`inline-flex h-6 w-7 items-center justify-center rounded transition-colors ${
                                              rightAlign === a
                                                ? 'bg-white text-blue-700 shadow-sm'
                                                : 'text-slate-600 hover:text-slate-900'
                                            }`}
                                          >
                                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                                          </button>
                                        );
                                      })}
                                    </div>
                                    <button
                                      type="button"
                                      aria-label={`Tebal kolom kanan baris ${lineNo}`}
                                      aria-pressed={entry.rightBold}
                                      onClick={() =>
                                        onUpdateEntry(entry.id, {rightBold: !entry.rightBold})
                                      }
                                      className={`inline-flex h-7 items-center gap-1 rounded px-2 text-xs font-medium ${
                                        entry.rightBold
                                          ? 'bg-blue-100 text-blue-800'
                                          : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                                      }`}
                                    >
                                      <Bold className="h-3 w-3" aria-hidden="true" />
                                      B
                                    </button>
                                  </div>
                                </div>
                                <input
                                  id={`edit-right-${entry.id}`}
                                  type="text"
                                  value={entry.rightText}
                                  onChange={(event) =>
                                    onUpdateEntry(entry.id, {rightText: event.target.value})
                                  }
                                  placeholder="Harga / nilai"
                                  className={`min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100 ${inputAlignCls(rightAlign)}`}
                                />
                              </div>

                            <div className="sm:col-span-2 flex flex-wrap items-center gap-2 pt-1">
                              <span className="text-xs font-medium text-slate-600">
                                Ukuran teks:
                              </span>
                              <div
                                role="group"
                                aria-label={`Ukuran teks baris ${lineNo}`}
                                className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                              >
                                {TEXT_SIZE_OPTIONS.map((opt) => {
                                  const active = (entry.size ?? 'normal') === opt.value;
                                  return (
                                    <button
                                      key={opt.value}
                                      type="button"
                                      title={opt.title}
                                      aria-label={opt.title}
                                      aria-pressed={active}
                                      onClick={() =>
                                        onUpdateEntry(entry.id, {size: opt.value})
                                      }
                                      className={`inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
                                        active
                                          ? 'bg-white text-blue-700 shadow-sm'
                                          : 'text-slate-600 hover:text-slate-900'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                          );
                        })()}

                        {entry.kind === 'divider' && (
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-medium text-slate-600">
                              Gaya garis:
                            </span>
                            {(['-', '_', '*'] as const).map((ch) => (
                              <button
                                key={ch}
                                type="button"
                                aria-pressed={entry.dividerChar === ch}
                                onClick={() =>
                                  onUpdateEntry(entry.id, {
                                    dividerChar: ch,
                                    text: ch.repeat(3),
                                  })
                                }
                                className={`min-h-[36px] rounded-lg border px-3.5 py-1 font-mono text-xs font-medium transition-colors ${
                                  entry.dividerChar === ch
                                    ? 'border-blue-700 bg-blue-50 text-blue-800'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                {ch.repeat(6)}
                              </button>
                            ))}
                          </div>
                        )}

                        {entry.kind === 'image' && (
                          <div className="space-y-4">
                            <div className="flex flex-wrap items-center gap-4">
                              {entry.imageDataUrl ? (
                                <img
                                  src={entry.imageDataUrl}
                                  alt="Pratinjau logo"
                                  className="h-16 w-16 rounded-lg border border-slate-200 bg-slate-50 object-contain p-1"
                                />
                              ) : (
                                <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 text-slate-400">
                                  <ImageIcon className="h-6 w-6" aria-hidden="true" />
                                </div>
                              )}

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    activeLogoEntryIdRef.current = entry.id;
                                    logoInputRef.current?.click();
                                  }}
                                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                  {entry.imageDataUrl ? 'Ganti Gambar' : 'Pilih Gambar'}
                                </button>
                                {entry.imageDataUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateEntry(entry.id, {imageDataUrl: null})
                                    }
                                    className="inline-flex min-h-[38px] items-center rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                                  >
                                    Hapus Gambar
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Logo size, vertical spacing, and alignment controls */}
                            <div className="grid grid-cols-1 gap-3.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-3">
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs">
                                  <label
                                    htmlFor={`logo-size-${entry.id}`}
                                    className="font-medium text-slate-700"
                                  >
                                    Ukuran Logo
                                  </label>
                                  <span className="font-mono text-slate-600 tabular-nums">
                                    {entry.imageSize ?? DEFAULT_IMAGE_SIZE}%
                                  </span>
                                </div>
                                <input
                                  id={`logo-size-${entry.id}`}
                                  type="range"
                                  min={15}
                                  max={100}
                                  step={5}
                                  value={entry.imageSize ?? DEFAULT_IMAGE_SIZE}
                                  onChange={(event) =>
                                    onUpdateEntry(entry.id, {
                                      imageSize: Number(event.target.value),
                                    })
                                  }
                                  className="w-full accent-blue-700"
                                />
                              </div>

                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs">
                                  <label
                                    htmlFor={`logo-top-${entry.id}`}
                                    className="font-medium text-slate-700"
                                  >
                                    Jarak Atas
                                  </label>
                                  <span className="font-mono text-slate-600 tabular-nums">
                                    {entry.imageMarginTop ?? DEFAULT_IMAGE_MARGIN_TOP}px
                                  </span>
                                </div>
                                <input
                                  id={`logo-top-${entry.id}`}
                                  type="range"
                                  min={0}
                                  max={48}
                                  step={2}
                                  value={entry.imageMarginTop ?? DEFAULT_IMAGE_MARGIN_TOP}
                                  onChange={(event) =>
                                    onUpdateEntry(entry.id, {
                                      imageMarginTop: Number(event.target.value),
                                    })
                                  }
                                  className="w-full accent-blue-700"
                                />
                              </div>

                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between text-xs">
                                  <label
                                    htmlFor={`logo-bottom-${entry.id}`}
                                    className="font-medium text-slate-700"
                                  >
                                    Jarak Bawah
                                  </label>
                                  <span className="font-mono text-slate-600 tabular-nums">
                                    {entry.imageMarginBottom ?? DEFAULT_IMAGE_MARGIN_BOTTOM}px
                                  </span>
                                </div>
                                <input
                                  id={`logo-bottom-${entry.id}`}
                                  type="range"
                                  min={0}
                                  max={48}
                                  step={2}
                                  value={entry.imageMarginBottom ?? DEFAULT_IMAGE_MARGIN_BOTTOM}
                                  onChange={(event) =>
                                    onUpdateEntry(entry.id, {
                                      imageMarginBottom: Number(event.target.value),
                                    })
                                  }
                                  className="w-full accent-blue-700"
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-medium text-slate-600">
                                  Posisi:
                                </span>
                                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                                  {([0, 1, 2] as ReceiptAlign[]).map((a) => {
                                    const Icon =
                                      a === 0 ? AlignLeft : a === 1 ? AlignCenter : AlignRight;
                                    const label =
                                      a === 0 ? 'Rata Kiri' : a === 1 ? 'Rata Tengah' : 'Rata Kanan';
                                    return (
                                      <button
                                        key={a}
                                        type="button"
                                        onClick={() => onUpdateEntry(entry.id, {align: a})}
                                        aria-label={label}
                                        aria-pressed={entry.align === a}
                                        className={`inline-flex h-8 w-9 items-center justify-center rounded-md transition-colors ${
                                          entry.align === a
                                            ? 'bg-white text-blue-700 shadow-sm'
                                            : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                      >
                                        <Icon className="h-4 w-4" aria-hidden="true" />
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateEntry(entry.id, {
                                    imageSize: DEFAULT_IMAGE_SIZE,
                                    imageMarginTop: DEFAULT_IMAGE_MARGIN_TOP,
                                    imageMarginBottom: DEFAULT_IMAGE_MARGIN_BOTTOM,
                                    align: 1,
                                  })
                                }
                                className="text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline"
                              >
                                Reset Ukuran &amp; Jarak
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Add new row toolbar */}
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Tambah Baris:
              </span>
              <button
                type="button"
                onClick={() => handleAdd('text')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 whitespace-nowrap"
              >
                <Type className="h-3.5 w-3.5" aria-hidden="true" />
                + Teks
              </button>
              <button
                type="button"
                onClick={() => handleAdd('two_column')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 whitespace-nowrap"
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                + 2 Kolom
              </button>
              <button
                type="button"
                onClick={() => handleAdd('divider')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 whitespace-nowrap"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                + Garis
              </button>
              <button
                type="button"
                onClick={() => handleAdd('image')}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 whitespace-nowrap"
              >
                <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                + Gambar
              </button>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Live Receipt Preview & Print / Export Actions */}
        <aside
          aria-label="Pratinjau dan cetak nota"
          className={`${mobileTab === 'preview' ? 'block' : 'hidden'} lg:block lg:sticky lg:top-20 space-y-4 print:block`}
        >
          <ReceiptPreviewPaper
            entries={entries}
            paperWidth={paperWidth}
            receiptFont={receiptFont}
            onPaperWidthChange={setPaperWidth}
            onReceiptFontChange={handleReceiptFontChange}
          />

          {/* Bluetooth connection status & Print / Export action buttons */}
          <div className="space-y-2.5 print:hidden">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2 text-xs">
                {printer.connected ? (
                  <>
                    <BluetoothConnected
                      className="h-4 w-4 shrink-0 text-emerald-700"
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium text-emerald-900">
                      Terhubung: {printer.deviceName}
                    </span>
                  </>
                ) : (
                  <>
                    <BluetoothOff
                      className="h-4 w-4 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                    <span className="font-medium text-slate-600">
                      Belum Terhubung
                    </span>
                  </>
                )}
              </div>

              {printer.connected ? (
                <button
                  type="button"
                  disabled={printer.printing}
                  onClick={printer.disconnect}
                  className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  Putuskan
                </button>
              ) : (
                <button
                  type="button"
                  disabled={printer.connecting || printer.printing}
                  onClick={() => {
                    setActionMessage(null);
                    void printer.connect();
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-800 transition-colors hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {printer.connecting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      Menghubungkan…
                    </>
                  ) : (
                    <>
                      <Bluetooth className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Hubungkan Printer
                    </>
                  )}
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                void handleBluetoothPrint();
              }}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60"
            >
              {printer.printing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span className="tabular-nums">
                    Sedang mencetak...
                    {printer.progress
                      ? ` (${printer.progress.sent}/${printer.progress.total})`
                      : ''}
                  </span>
                </>
              ) : printer.connecting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Menghubungkan Bluetooth…
                </>
              ) : (
                <>
                  <Bluetooth className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Cetak via Bluetooth
                </>
              )}
            </button>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                disabled={isBusy}
                onClick={handleBrowserPrint}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 whitespace-nowrap"
              >
                <Printer className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
                Print Browser / PDF
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={handleDownloadPng}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 whitespace-nowrap"
              >
                {pngBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Membuat PNG…
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
                    Simpan sebagai Gambar (PNG)
                  </>
                )}
              </button>
            </div>

            {printer.lastError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950"
              >
                <span>{printer.lastError}</span>
              </div>
            )}

            {!printer.lastError && printer.lastSuccess && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-900"
              >
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>{printer.lastSuccess}</span>
              </div>
            )}

            {actionMessage && (
              <div
                role={actionMessage.tone === 'error' ? 'alert' : 'status'}
                className={`flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
                  actionMessage.tone === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-amber-200 bg-amber-50 text-amber-950'
                }`}
              >
                {actionMessage.tone === 'success' && (
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                )}
                <span>{actionMessage.text}</span>
              </div>
            )}

            {!printer.supported && !printer.lastError && (
              <p className="px-1 text-[11px] leading-relaxed text-slate-500">
                Web Bluetooth tidak tersedia di browser ini. Untuk mencetak langsung ke printer thermal, gunakan Google Chrome di Android atau Desktop (HTTPS).
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
