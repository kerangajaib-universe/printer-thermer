import {Image as ImageIcon} from 'lucide-react';
import type {PaperWidth, ReceiptFont, ThermerEntry} from '../types/thermer';
import {
  DEFAULT_IMAGE_MARGIN_BOTTOM,
  DEFAULT_IMAGE_MARGIN_TOP,
  DEFAULT_IMAGE_SIZE,
  getPaperCharWidth,
} from '../utils/thermerParser';

interface ReceiptPreviewPaperProps {
  entries: ThermerEntry[];
  paperWidth: PaperWidth;
  receiptFont: ReceiptFont;
  onPaperWidthChange: (width: PaperWidth) => void;
  onReceiptFontChange: (font: ReceiptFont) => void;
}

export function ReceiptPreviewPaper({
  entries,
  paperWidth,
  receiptFont,
  onPaperWidthChange,
  onReceiptFontChange,
}: ReceiptPreviewPaperProps) {
  const charWidth = getPaperCharWidth(paperWidth);

  const fontClass =
    receiptFont === 'Anonymous Pro'
      ? "font-['Anonymous_Pro',ui-monospace,SFMono-Regular,Menlo,monospace]"
      : "font-['Inconsolata',ui-monospace,SFMono-Regular,Menlo,monospace]";

  const getOriginClass = (align: 0 | 1 | 2) => {
    if (align === 1) return 'origin-center';
    if (align === 2) return 'origin-right';
    return 'origin-left';
  };

  return (
    <div className="flex flex-col items-center">
      {/* Paper width & font controls */}
      <div className="mb-4 flex w-full flex-wrap items-center justify-between gap-2.5 print:hidden">
        <span className="text-sm font-semibold text-slate-900">Pratinjau Struk</span>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="receipt-font-select" className="sr-only">
            Pilih font struk
          </label>
          <select
            id="receipt-font-select"
            value={receiptFont}
            onChange={(event) => onReceiptFontChange(event.target.value as ReceiptFont)}
            className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
          >
            <option value="Inconsolata">Inconsolata (Default)</option>
            <option value="Anonymous Pro">Anonymous Pro</option>
          </select>

          <div
            role="group"
            aria-label="Ukuran kertas thermal"
            className="inline-flex items-center rounded-lg bg-slate-200/70 p-1"
          >
            <button
              type="button"
              onClick={() => onPaperWidthChange('50mm')}
              aria-pressed={paperWidth === '50mm'}
              className={`min-h-[30px] rounded-md px-2.5 py-1 font-mono text-xs font-medium transition-colors whitespace-nowrap ${
                paperWidth === '50mm'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              50mm
            </button>
            <button
              type="button"
              onClick={() => onPaperWidthChange('80mm')}
              aria-pressed={paperWidth === '80mm'}
              className={`min-h-[30px] rounded-md px-2.5 py-1 font-mono text-xs font-medium transition-colors whitespace-nowrap ${
                paperWidth === '80mm'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              80mm
            </button>
          </div>
        </div>
      </div>

      {/* Thermal receipt paper sheet */}
      <div className="flex w-full justify-center overflow-x-auto rounded-xl border border-slate-200 bg-slate-100/90 p-5 sm:p-6 print:border-0 print:bg-white print:p-0">
        <div
          id="thermal-receipt-print"
          data-paper-width={paperWidth}
          data-receipt-font={receiptFont}
          className={`w-full rounded-sm border border-slate-200 bg-white px-4 py-6 text-[#1a1a1a] shadow-sm transition-all leading-[1.25] ${fontClass} ${
            paperWidth === '80mm'
              ? 'max-w-[390px] text-[14px]'
              : 'max-w-[260px] text-[13.5px]'
          }`}
        >
          {entries.length === 0 ? (
            <p className="py-6 text-center text-xs italic text-slate-400">
              Nota kosong — tambahkan baris untuk melihat pratinjau.
            </p>
          ) : (
            <div className="space-y-0.5">
              {entries.map((entry) => {
                const size = entry.size ?? 'normal';
                const isDoubleHeight = size === 'double_height';
                const isDoubleBoth = size === 'double_both';

                const sizeMarginClass = isDoubleHeight || isDoubleBoth ? 'my-[7px]' : '';
                const transformClass = isDoubleBoth
                  ? 'inline-block scale-x-[1.6] scale-y-[1.8]'
                  : isDoubleHeight
                    ? 'inline-block scale-x-[0.92] scale-y-[1.8]'
                    : 'inline-block scale-x-[0.92]';

                if (entry.kind === 'divider') {
                  return (
                    <div
                      key={entry.id}
                      aria-hidden="true"
                      className="overflow-hidden text-center whitespace-nowrap text-[#1a1a1a] select-none"
                    >
                      <span className="inline-block scale-x-[0.92] origin-center">
                        {entry.dividerChar.repeat(charWidth)}
                      </span>
                    </div>
                  );
                }

                if (entry.kind === 'image') {
                  const imgSize = Math.min(100, Math.max(15, entry.imageSize ?? DEFAULT_IMAGE_SIZE));
                  const marginTop = Math.min(48, Math.max(0, entry.imageMarginTop ?? DEFAULT_IMAGE_MARGIN_TOP));
                  const marginBottom = Math.min(48, Math.max(0, entry.imageMarginBottom ?? DEFAULT_IMAGE_MARGIN_BOTTOM));
                  const justifyClass =
                    entry.align === 0
                      ? 'justify-start'
                      : entry.align === 2
                        ? 'justify-end'
                        : 'justify-center';
                  return (
                    <div
                      key={entry.id}
                      className={`flex ${justifyClass}`}
                      style={{paddingTop: `${marginTop}px`, paddingBottom: `${marginBottom}px`}}
                    >
                      {entry.imageDataUrl ? (
                        <img
                          src={entry.imageDataUrl}
                          alt="Logo nota"
                          className="h-auto max-w-full object-contain"
                          style={{width: `${imgSize}%`}}
                        />
                      ) : (
                        <div
                          className="flex flex-col items-center justify-center rounded border border-dashed border-slate-300 px-3 py-3 text-[11px] text-slate-500"
                          style={{width: `${imgSize}%`}}
                        >
                          <ImageIcon className="mb-1 h-4 w-4 text-slate-400" aria-hidden="true" />
                          <span>[Logo / Gambar]</span>
                        </div>
                      )}
                    </div>
                  );
                }

                if (entry.kind === 'two_column') {
                  const leftAlign = entry.leftAlign ?? 0;
                  const rightAlign = entry.rightAlign ?? 2;
                  const isDefaultSplit = leftAlign === 0 && rightAlign === 2;
                  const colAlignClass = (a: 0 | 1 | 2) =>
                    a === 1 ? 'text-center' : a === 2 ? 'text-right' : 'text-left';

                  if (isDefaultSplit) {
                    return (
                      <div
                        key={entry.id}
                        className={`flex items-baseline justify-between gap-2 ${sizeMarginClass}`}
                      >
                        <span
                          className={`min-w-0 text-left origin-left ${transformClass} ${
                            entry.leftBold ? 'font-bold' : 'font-normal'
                          } ${entry.underline ? 'underline' : ''}`}
                        >
                          {entry.leftText || '\u00A0'}
                        </span>
                        <span
                          className={`shrink-0 text-right tabular-nums origin-right ${transformClass} ${
                            entry.rightBold ? 'font-bold' : 'font-normal'
                          } ${entry.underline ? 'underline' : ''}`}
                        >
                          {entry.rightText || '\u00A0'}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={entry.id}
                      className={`grid grid-cols-2 items-baseline gap-2 ${sizeMarginClass}`}
                    >
                      <div className={`min-w-0 ${colAlignClass(leftAlign)}`}>
                        <span
                          className={`${transformClass} ${getOriginClass(leftAlign)} ${
                            entry.leftBold ? 'font-bold' : 'font-normal'
                          } ${entry.underline ? 'underline' : ''}`}
                        >
                          {entry.leftText || '\u00A0'}
                        </span>
                      </div>
                      <div className={`min-w-0 tabular-nums ${colAlignClass(rightAlign)}`}>
                        <span
                          className={`${transformClass} ${getOriginClass(rightAlign)} ${
                            entry.rightBold ? 'font-bold' : 'font-normal'
                          } ${entry.underline ? 'underline' : ''}`}
                        >
                          {entry.rightText || '\u00A0'}
                        </span>
                      </div>
                    </div>
                  );
                }

                const alignClass =
                  entry.align === 1
                    ? 'text-center'
                    : entry.align === 2
                      ? 'text-right'
                      : 'text-left';

                return (
                  <div
                    key={entry.id}
                    className={`whitespace-pre-wrap break-words ${alignClass} ${sizeMarginClass}`}
                  >
                    <span
                      className={`${transformClass} ${getOriginClass(entry.align)} ${
                        entry.bold ? 'font-bold' : 'font-normal'
                      } ${entry.underline ? 'underline' : ''}`}
                    >
                      {entry.text || '\u00A0'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <p className="mt-2.5 text-center text-xs text-slate-500 tabular-nums print:hidden">
        {receiptFont} · {paperWidth} · ±{charWidth} karakter/baris
      </p>
    </div>
  );
}
