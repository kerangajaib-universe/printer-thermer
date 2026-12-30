import type {PaperWidth, ThermerEntry} from '../types/thermer';
import {
  alignTextInWidth,
  DEFAULT_IMAGE_MARGIN_BOTTOM,
  DEFAULT_IMAGE_MARGIN_TOP,
  DEFAULT_IMAGE_SIZE,
  formatTwoColumnLine,
  getPaperCharWidth,
} from './thermerParser';

// ESC/POS byte constants
const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

export const DEFAULT_BLE_CHUNK_SIZE = 20;
export const DEFAULT_BLE_CHUNK_DELAY_MS = 30;

/**
 * Common BLE GATT service UUIDs for 50mm/80mm thermal printers
 * (Xprinter, Panda, RPP02N, iWare, EPPOS, VSC, etc.).
 */
export const KNOWN_PRINTER_SERVICES: readonly string[] = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
];

function encodeAsciiSafe(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 0x0a) {
      out.push(LF);
    } else if (code >= 0x20 && code <= 0x7e) {
      out.push(code);
    } else if (code === 0x2013 || code === 0x2014) {
      out.push(0x2d); // en/em dash -> hyphen
    } else if (code === 0x2018 || code === 0x2019) {
      out.push(0x27);
    } else if (code === 0x201c || code === 0x201d) {
      out.push(0x22);
    } else {
      out.push(code < 0x100 ? code : 0x3f);
    }
  }
  return out;
}

/**
 * Split a Uint8Array payload into small chunks (default 20 bytes)
 * so Bluetooth thermal printer buffers never overflow.
 */
export function chunkBytes(
  payload: Uint8Array,
  chunkSize: number = DEFAULT_BLE_CHUNK_SIZE,
): Uint8Array<ArrayBuffer>[] {
  const safeSize = Math.max(1, Math.min(50, Math.floor(chunkSize)));
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  for (let offset = 0; offset < payload.length; offset += safeSize) {
    const end = Math.min(payload.length, offset + safeSize);
    const copy = new Uint8Array(new ArrayBuffer(end - offset));
    copy.set(payload.subarray(offset, end));
    chunks.push(copy);
  }
  return chunks;
}

export const DEFAULT_RASTER_THRESHOLD = 190;
export const DEFAULT_RASTER_BAND_HEIGHT = 24;

export function getPaperDotWidth(paperWidth: PaperWidth): number {
  return paperWidth === '80mm' ? 576 : 384;
}

/**
 * Pure RGBA -> ESC/POS raster bitmap encoder (`GS v 0`).
 * Composites alpha over white so transparent PNG logos (e.g. Pertamina)
 * stay crisp instead of turning solid black. Slices tall images into
 * horizontal bands to prevent small printer SRAM buffer overflows.
 */
export function imageDataToEscPosRaster(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  options?: {
    threshold?: number;
    bandHeight?: number;
  },
): Uint8Array {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const threshold = options?.threshold ?? DEFAULT_RASTER_THRESHOLD;
  const bandHeight = Math.max(1, Math.floor(options?.bandHeight ?? DEFAULT_RASTER_BAND_HEIGHT));
  const bytesPerRow = Math.ceil(safeW / 8);
  const xL = bytesPerRow & 0xff;
  const xH = (bytesPerRow >> 8) & 0xff;

  const out: number[] = [];

  for (let startY = 0; startY < safeH; startY += bandHeight) {
    const sliceH = Math.min(bandHeight, safeH - startY);
    const yL = sliceH & 0xff;
    const yH = (sliceH >> 8) & 0xff;

    // GS v 0 m xL xH yL yH (m = 0x00 normal density)
    out.push(GS, 0x76, 0x30, 0x00, xL, xH, yL, yH);

    for (let dy = 0; dy < sliceH; dy += 1) {
      const y = startY + dy;
      for (let byteX = 0; byteX < bytesPerRow; byteX += 1) {
        let byteVal = 0;
        for (let bit = 0; bit < 8; bit += 1) {
          const x = byteX * 8 + bit;
          if (x >= safeW) continue;
          const idx = (y * safeW + x) * 4;
          const alpha = (rgba[idx + 3] ?? 255) / 255;
          const r = rgba[idx] * alpha + 255 * (1 - alpha);
          const g = rgba[idx + 1] * alpha + 255 * (1 - alpha);
          const b = rgba[idx + 2] * alpha + 255 * (1 - alpha);
          const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
          if (luminance < threshold) {
            byteVal |= 0x80 >> bit;
          }
        }
        out.push(byteVal);
      }
    }
  }

  return new Uint8Array(out);
}

/**
 * Load an image data URL / URL into an offscreen Canvas scaled to the user's
 * configured percentage width and encode it as ESC/POS raster bytes.
 */
export async function loadImageToEscPosRaster(
  imageDataUrl: string,
  paperWidth: PaperWidth,
  imageSizePercent: number = DEFAULT_IMAGE_SIZE,
): Promise<Uint8Array> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new Error('Canvas tidak tersedia untuk mengonversi logo ke format printer.');
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gagal memuat gambar logo untuk dicetak ke printer.'));
    el.src = imageDataUrl;
  });

  if (img.width <= 0 || img.height <= 0) {
    throw new Error('Ukuran gambar logo tidak valid.');
  }

  const maxDots = getPaperDotWidth(paperWidth);
  const clampedSize = Math.min(100, Math.max(15, imageSizePercent));
  const rawTargetW = Math.max(24, Math.min(maxDots, Math.round(maxDots * (clampedSize / 100))));
  // Align width to a clean multiple of 8 dots for universal printer compatibility.
  const targetW = Math.max(8, Math.min(maxDots, Math.round(rawTargetW / 8) * 8));
  const targetH = Math.max(8, Math.round(targetW * (img.height / img.width)));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Konteks Canvas 2D tidak tersedia untuk mengonversi logo.');
  }

  // Fill solid white background before drawing so transparent PNGs print cleanly.
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const imageData = ctx.getImageData(0, 0, targetW, targetH);
  return imageDataToEscPosRaster(imageData.data, targetW, targetH);
}

/**
 * Emit ESC J n vertical paper feed in dots (0-255).
 */
function pushFeedDots(bytes: number[], pxMargin: number): void {
  let remaining = Math.max(0, Math.round(pxMargin * 2));
  while (remaining > 0) {
    const step = Math.min(255, remaining);
    bytes.push(ESC, 0x4a, step);
    remaining -= step;
  }
}

/**
 * Convert receipt entries into a raw ESC/POS Uint8Array buffer:
 * - Preserves exact text as typed in the editor (no silent space injection)
 * - Init: [0x1B, 0x40], Font A: [0x1B, 0x4D, 0x00]
 * - Align: left [0x1B, 0x61, 0x00], center [0x1B, 0x61, 0x01], right [0x1B, 0x61, 0x02]
 * - Bold: on [0x1B, 0x45, 0x01], off [0x1B, 0x45, 0x00]
 * - Size: Normal [0x1B, 0x21, 0x00], Double Height [0x1B, 0x21, 0x10], Double Both [0x1B, 0x21, 0x30]
 * - Image: GS v 0 raster bitmap bytes when provided via `rasterByEntryId`
 * - End: Feed 4 lines [0x1B, 0x64, 0x04]
 */
export function buildEscPosBytes(
  entries: ThermerEntry[],
  paperWidth: PaperWidth = '50mm',
  rasterByEntryId?: ReadonlyMap<number, Uint8Array>,
): Uint8Array {
  const charWidth = getPaperCharWidth(paperWidth); // 32 (50mm) or 48 (80mm)
  const bytes: number[] = [];

  // Initialize printer & explicitly select hardware Font A (12x24 dots)
  bytes.push(ESC, 0x40);
  bytes.push(ESC, 0x4d, 0x00);

  for (const entry of entries) {
    const size = entry.size ?? 'normal';

    if (entry.kind === 'divider') {
      bytes.push(ESC, 0x21, 0x00);
      bytes.push(ESC, 0x61, 0x00);
      bytes.push(ESC, 0x45, 0x00);
      bytes.push(ESC, 0x2d, 0x00);
      bytes.push(...encodeAsciiSafe(entry.dividerChar.repeat(charWidth)));
      bytes.push(LF);
      continue;
    }

    if (entry.kind === 'image') {
      const raster = rasterByEntryId?.get(entry.id);
      if (!raster || raster.length === 0) {
        // Do not print literal "[LOGO]" text when an image is missing or empty placeholder.
        continue;
      }
      const topGap = Math.min(48, Math.max(0, entry.imageMarginTop ?? DEFAULT_IMAGE_MARGIN_TOP));
      const bottomGap = Math.min(48, Math.max(0, entry.imageMarginBottom ?? DEFAULT_IMAGE_MARGIN_BOTTOM));

      pushFeedDots(bytes, topGap);
      bytes.push(ESC, 0x21, 0x00);
      bytes.push(ESC, 0x45, 0x00);
      bytes.push(ESC, 0x2d, 0x00);
      bytes.push(ESC, 0x61, entry.align);
      for (let i = 0; i < raster.length; i += 1) {
        bytes.push(raster[i]);
      }
      bytes.push(LF);
      pushFeedDots(bytes, bottomGap);
      continue;
    }

    const modeByte =
      size === 'double_both' ? 0x30 : size === 'double_height' ? 0x10 : 0x00;
    const effectiveCharWidth =
      size === 'double_both' ? Math.floor(charWidth / 2) : charWidth;

    if (entry.kind === 'two_column') {
      bytes.push(ESC, 0x61, 0x00);
      bytes.push(ESC, 0x2d, entry.underline ? 0x01 : 0x00);
      if (modeByte !== 0x00) {
        bytes.push(ESC, 0x21, modeByte);
      }

      const leftAlign = entry.leftAlign ?? 0;
      const rightAlign = entry.rightAlign ?? 2;
      const isDefaultSplit = leftAlign === 0 && rightAlign === 2;

      if (isDefaultSplit) {
        if (entry.leftBold === entry.rightBold) {
          bytes.push(ESC, 0x45, entry.leftBold ? 0x01 : 0x00);
          const line = formatTwoColumnLine(
            entry.leftText,
            entry.rightText,
            effectiveCharWidth,
          );
          bytes.push(...encodeAsciiSafe(line));
        } else {
          const left = entry.leftText ?? '';
          const right = entry.rightText ?? '';
          const gap = Math.max(1, effectiveCharWidth - left.length - right.length);
          bytes.push(ESC, 0x45, entry.leftBold ? 0x01 : 0x00);
          bytes.push(...encodeAsciiSafe(left));
          bytes.push(ESC, 0x45, 0x00);
          bytes.push(...encodeAsciiSafe(' '.repeat(gap)));
          bytes.push(ESC, 0x45, entry.rightBold ? 0x01 : 0x00);
          bytes.push(...encodeAsciiSafe(right));
        }
      } else {
        const leftW = Math.floor(effectiveCharWidth / 2);
        const rightW = effectiveCharWidth - leftW;
        const leftPart = alignTextInWidth(entry.leftText ?? '', leftW, leftAlign);
        const rightPart = alignTextInWidth(entry.rightText ?? '', rightW, rightAlign);
        bytes.push(ESC, 0x45, entry.leftBold ? 0x01 : 0x00);
        bytes.push(...encodeAsciiSafe(leftPart));
        bytes.push(ESC, 0x45, entry.rightBold ? 0x01 : 0x00);
        bytes.push(...encodeAsciiSafe(rightPart));
      }

      if (modeByte !== 0x00) {
        bytes.push(ESC, 0x21, 0x00);
      }
      bytes.push(ESC, 0x45, 0x00);
      bytes.push(ESC, 0x2d, 0x00);
      bytes.push(LF);
      continue;
    }

    // Plain text row
    bytes.push(ESC, 0x61, entry.align);
    bytes.push(ESC, 0x45, entry.bold ? 0x01 : 0x00);
    bytes.push(ESC, 0x2d, entry.underline ? 0x01 : 0x00);
    if (modeByte !== 0x00) {
      bytes.push(ESC, 0x21, modeByte);
    }
    bytes.push(...encodeAsciiSafe(entry.text));
    if (modeByte !== 0x00) {
      bytes.push(ESC, 0x21, 0x00);
    }
    bytes.push(ESC, 0x45, 0x00);
    bytes.push(ESC, 0x2d, 0x00);
    bytes.push(LF);
  }

  // Feed 4 lines at end of receipt (ESC d 4)
  bytes.push(ESC, 0x64, 0x04);

  return new Uint8Array(bytes);
}

/**
 * Async ESC/POS builder for real Bluetooth printing: loads and converts all
 * logo/image entries into ESC/POS `GS v 0` raster bitmap bytes before building
 * the full payload.
 */
export async function buildEscPosBytesAsync(
  entries: ThermerEntry[],
  paperWidth: PaperWidth = '50mm',
): Promise<Uint8Array> {
  const rasterByEntryId = new Map<number, Uint8Array>();

  for (const entry of entries) {
    if (entry.kind !== 'image' || !entry.imageDataUrl) continue;
    const sizePercent = entry.imageSize ?? DEFAULT_IMAGE_SIZE;
    const raster = await loadImageToEscPosRaster(
      entry.imageDataUrl,
      paperWidth,
      sizePercent,
    );
    rasterByEntryId.set(entry.id, raster);
  }

  return buildEscPosBytes(entries, paperWidth, rasterByEntryId);
}

export interface BluetoothCharacteristicLike {
  properties?: {write?: boolean; writeWithoutResponse?: boolean};
  writeValue: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
}

interface BluetoothServiceLike {
  getCharacteristics: () => Promise<BluetoothCharacteristicLike[]>;
}

interface BluetoothGattServerLike {
  connected?: boolean;
  getPrimaryServices: () => Promise<BluetoothServiceLike[]>;
}

export interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connected?: boolean;
    connect: () => Promise<BluetoothGattServerLike>;
    disconnect?: () => void;
  };
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface BluetoothNavigatorLike {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      optionalServices?: string[];
    }) => Promise<BluetoothDeviceLike>;
  };
}

export interface ConnectedPrinterHandle {
  device: BluetoothDeviceLike;
  characteristic: BluetoothCharacteristicLike;
  deviceName: string;
}

export function isWebBluetoothSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  return Boolean((navigator as unknown as BluetoothNavigatorLike).bluetooth);
}

export function getBluetoothUnavailableMessage(): string {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Web Bluetooth membutuhkan koneksi HTTPS yang aman. Silakan buka aplikasi ini melalui HTTPS menggunakan Google Chrome di Android atau Desktop.';
  }
  return 'Browser ini tidak mendukung Web Bluetooth API (misalnya Safari di iPhone/iPad atau Firefox). Silakan gunakan Google Chrome di Android atau Desktop untuk mencetak via Bluetooth, atau gunakan "Print Browser / PDF" maupun "Simpan sebagai Gambar (PNG)".';
}

/**
 * Prompt the user to select a thermal printer via Web Bluetooth, connect to its GATT server,
 * and auto-detect the first writable characteristic across known ESC/POS printer services.
 */
export async function connectBluetoothPrinter(
  onDisconnected?: () => void,
): Promise<ConnectedPrinterHandle> {
  if (!isWebBluetoothSupported()) {
    throw new Error(getBluetoothUnavailableMessage());
  }

  const nav = navigator as unknown as BluetoothNavigatorLike;
  const device = await nav.bluetooth!.requestDevice({
    acceptAllDevices: true,
    optionalServices: [...KNOWN_PRINTER_SERVICES],
  });

  if (!device.gatt) {
    throw new Error('Perangkat Bluetooth yang dipilih tidak memiliki layanan GATT.');
  }

  if (onDisconnected && device.addEventListener) {
    device.addEventListener('gattserverdisconnected', onDisconnected);
  }

  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();

  let writableChar: BluetoothCharacteristicLike | null = null;
  for (const service of services) {
    try {
      const chars = await service.getCharacteristics();
      for (const ch of chars) {
        if (ch.properties?.write || ch.properties?.writeWithoutResponse) {
          writableChar = ch;
          break;
        }
      }
    } catch {
      // Some protected services reject getCharacteristics(); continue scanning others.
    }
    if (writableChar) break;
  }

  if (!writableChar) {
    device.gatt.disconnect?.();
    throw new Error(
      'Tidak ditemukan characteristic tulis (write / writeWithoutResponse) pada printer Bluetooth ini. Pastikan perangkat yang dipilih adalah printer thermal.',
    );
  }

  return {
    device,
    characteristic: writableChar,
    deviceName: device.name || 'Printer Thermal BLE',
  };
}

export function disconnectBluetoothPrinter(handle: ConnectedPrinterHandle | null): void {
  if (!handle) return;
  try {
    handle.device.gatt?.disconnect?.();
  } catch {
    // Ignore disconnect cleanup errors.
  }
}

/**
 * Transmit ESC/POS bytes in small 20-byte chunks with 30ms pauses between packets
 * to prevent printer buffer overflow and garbled output.
 */
export async function sendEscPosChunked(
  handle: ConnectedPrinterHandle,
  payload: Uint8Array,
  options?: {
    chunkSize?: number;
    delayMs?: number;
    onProgress?: (sentChunks: number, totalChunks: number) => void;
  },
): Promise<void> {
  const chunks = chunkBytes(payload, options?.chunkSize ?? DEFAULT_BLE_CHUNK_SIZE);
  const delayMs = options?.delayMs ?? DEFAULT_BLE_CHUNK_DELAY_MS;
  const {characteristic} = handle;

  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    if (
      characteristic.properties?.writeWithoutResponse &&
      characteristic.writeValueWithoutResponse
    ) {
      await characteristic.writeValueWithoutResponse(chunk);
    } else {
      await characteristic.writeValue(chunk);
    }
    options?.onProgress?.(i + 1, chunks.length);
    if (i < chunks.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}
