import type {PaperWidth, ReceiptFont, ThermerEntry} from '../types/thermer';
import {getPaperCharWidth} from './thermerParser';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(' ');
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current);
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

async function ensureReceiptFontLoaded(fontName: ReceiptFont): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) {
    return;
  }
  try {
    await Promise.allSettled([
      document.fonts.load(`400 13.5px "${fontName}"`),
      document.fonts.load(`700 13.5px "${fontName}"`),
    ]);
    await document.fonts.ready;
  } catch {
    // Proceed with fallback monospace if font loading is unavailable.
  }
}

/**
 * Render an authentic SPBU-style thermal receipt onto a crisp 2x DPI HTML5 Canvas PNG.
 * Uses deep thermal ink (#1a1a1a), tight 1.25 line-height, condensed scaleX(0.92),
 * and proper Double Height (scaleY 1.8) / Double Both rendering.
 */
export async function renderReceiptToPngBlob(
  entries: ThermerEntry[],
  paperWidth: PaperWidth,
  receiptFont: ReceiptFont = 'Inconsolata',
): Promise<Blob> {
  await ensureReceiptFontLoaded(receiptFont);

  const scale = 2;
  const widthPx = paperWidth === '80mm' ? 460 : 280;
  const padX = paperWidth === '80mm' ? 18 : 16;
  const padY = 24;
  const contentWidth = widthPx - padX * 2;
  const fontSize = paperWidth === '80mm' ? 14 : 13.5;
  const baseLineHeight = Math.round(fontSize * 1.25); // tight thermal line spacing
  const charWidth = getPaperCharWidth(paperWidth);
  const inkColor = '#1a1a1a';
  const baseScaleX = 0.92;
  const fontFamily = `"${receiptFont}", ui-monospace, SFMono-Regular, Menlo, monospace`;

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) {
    throw new Error('Canvas 2D tidak tersedia pada browser ini.');
  }

  interface RenderBlock {
    kind: ThermerEntry['kind'];
    height: number;
    entry: ThermerEntry;
    lines?: string[];
    scaleX: number;
    scaleY: number;
    extraPadY: number;
    image?: HTMLImageElement | null;
    imgDrawW?: number;
    imgDrawH?: number;
  }

  const blocks: RenderBlock[] = [];
  let totalHeight = padY * 2;

  for (const entry of entries) {
    const size = entry.size ?? 'normal';
    const scaleX = size === 'double_both' ? baseScaleX * 1.8 : baseScaleX;
    const scaleY = size === 'normal' ? 1 : 1.8;
    const extraPadY = size === 'normal' ? 0 : 7;

    if (entry.kind === 'divider') {
      const h = baseLineHeight;
      blocks.push({kind: 'divider', height: h, entry, scaleX: baseScaleX, scaleY: 1, extraPadY: 0});
      totalHeight += h;
      continue;
    }

    if (entry.kind === 'image') {
      let img: HTMLImageElement | null = null;
      let drawW = 0;
      let drawH = 0;
      if (entry.imageDataUrl) {
        try {
          img = await loadImage(entry.imageDataUrl);
          const maxImgW = contentWidth * 0.65;
          const maxImgH = 140;
          const ratio = Math.min(maxImgW / img.width, maxImgH / img.height, 1);
          drawW = Math.max(24, Math.round(img.width * ratio));
          drawH = Math.max(24, Math.round(img.height * ratio));
        } catch {
          img = null;
        }
      }
      const h = img ? drawH + 14 : 42;
      blocks.push({
        kind: 'image',
        height: h,
        entry,
        scaleX: 1,
        scaleY: 1,
        extraPadY: 0,
        image: img,
        imgDrawW: drawW,
        imgDrawH: drawH,
      });
      totalHeight += h;
      continue;
    }

    if (entry.kind === 'two_column') {
      const rowH = Math.ceil(baseLineHeight * scaleY) + extraPadY;
      blocks.push({kind: 'two_column', height: rowH, entry, scaleX, scaleY, extraPadY});
      totalHeight += rowH;
      continue;
    }

    mctx.font = `${entry.bold ? '700' : '400'} ${fontSize}px ${fontFamily}`;
    const unscaledMaxW = contentWidth / scaleX;
    const wrapped = wrapTextLines(mctx, entry.text || ' ', unscaledMaxW);
    const lineStep = Math.ceil(baseLineHeight * scaleY) + (size === 'normal' ? 0 : 4);
    const h = wrapped.length * lineStep + extraPadY;
    blocks.push({kind: 'text', height: h, entry, lines: wrapped, scaleX, scaleY, extraPadY});
    totalHeight += h;
  }

  const canvas = document.createElement('canvas');
  canvas.width = widthPx * scale;
  canvas.height = Math.max(120, totalHeight) * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal membuat konteks gambar Canvas.');
  }

  ctx.scale(scale, scale);

  // Crisp thermal paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, totalHeight);

  // Subtle hairline frame
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, widthPx - 1, totalHeight - 1);

  ctx.textBaseline = 'middle';
  let y = padY;

  for (const block of blocks) {
    const {entry, scaleX, scaleY, extraPadY} = block;
    const size = entry.size ?? 'normal';

    if (block.kind === 'divider') {
      ctx.save();
      ctx.translate(widthPx / 2, y + block.height / 2);
      ctx.scale(baseScaleX, 1);
      ctx.fillStyle = inkColor;
      ctx.font = `400 ${fontSize}px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.fillText(entry.dividerChar.repeat(charWidth), 0, 0, contentWidth / baseScaleX);
      ctx.restore();
      y += block.height;
      continue;
    }

    if (block.kind === 'image') {
      if (block.image && block.imgDrawW && block.imgDrawH) {
        const x = (widthPx - block.imgDrawW) / 2;
        ctx.drawImage(block.image, x, y + 7, block.imgDrawW, block.imgDrawH);
      } else {
        ctx.strokeStyle = '#94A3B8';
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(padX + 20, y + 4, contentWidth - 40, block.height - 8);
        ctx.setLineDash([]);
        ctx.fillStyle = '#64748B';
        ctx.font = `400 11px ${fontFamily}`;
        ctx.textAlign = 'center';
        ctx.fillText('[LOGO / GAMBAR]', widthPx / 2, y + block.height / 2);
      }
      y += block.height;
      continue;
    }

    if (block.kind === 'two_column') {
      const centerY = y + block.height / 2;

      // Left column
      ctx.save();
      ctx.translate(padX, centerY);
      ctx.scale(scaleX, scaleY);
      ctx.fillStyle = inkColor;
      ctx.font = `${entry.leftBold ? '700' : '400'} ${fontSize}px ${fontFamily}`;
      ctx.textAlign = 'left';
      ctx.fillText(entry.leftText, 0, 0, (contentWidth * 0.65) / scaleX);
      ctx.restore();

      // Right column
      ctx.save();
      ctx.translate(widthPx - padX, centerY);
      ctx.scale(scaleX, scaleY);
      ctx.fillStyle = inkColor;
      ctx.font = `${entry.rightBold ? '700' : '400'} ${fontSize}px ${fontFamily}`;
      ctx.textAlign = 'right';
      ctx.fillText(entry.rightText, 0, 0, (contentWidth * 0.55) / scaleX);
      ctx.restore();

      y += block.height;
      continue;
    }

    // Text row
    const lineStep = Math.ceil(baseLineHeight * scaleY) + (size === 'normal' ? 0 : 4);
    let anchorX = padX;
    let textAlign: CanvasTextAlign = 'left';
    if (entry.align === 1) {
      anchorX = widthPx / 2;
      textAlign = 'center';
    } else if (entry.align === 2) {
      anchorX = widthPx - padX;
      textAlign = 'right';
    }

    let lineY = y + extraPadY / 2 + lineStep / 2;
    for (const line of block.lines ?? ['']) {
      ctx.save();
      ctx.translate(anchorX, lineY);
      ctx.scale(scaleX, scaleY);
      ctx.fillStyle = inkColor;
      ctx.font = `${entry.bold ? '700' : '400'} ${fontSize}px ${fontFamily}`;
      ctx.textAlign = textAlign;
      ctx.fillText(line, 0, 0, contentWidth / scaleX);

      if (entry.underline && line.trim().length > 0) {
        const w = Math.min(ctx.measureText(line).width, contentWidth / scaleX);
        let startX = 0;
        if (textAlign === 'center') startX = -w / 2;
        else if (textAlign === 'right') startX = -w;
        ctx.fillRect(startX, fontSize * 0.45, w, 1);
      }
      ctx.restore();
      lineY += lineStep;
    }

    y += block.height;
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Gagal mengekspor nota ke format PNG.'));
    }, 'image/png');
  });
}

export async function downloadReceiptPng(
  receiptName: string,
  entries: ThermerEntry[],
  paperWidth: PaperWidth,
  receiptFont: ReceiptFont = 'Inconsolata',
): Promise<void> {
  const blob = await renderReceiptToPngBlob(entries, paperWidth, receiptFont);
  const url = URL.createObjectURL(blob);
  const safeName =
    receiptName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'nota-thermer';

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeName}-${paperWidth}.png`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
