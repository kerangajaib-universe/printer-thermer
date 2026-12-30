import type {PaperWidth, ThermerEntry} from '../types/thermer';
import {
  DEFAULT_IMAGE_MARGIN_BOTTOM,
  DEFAULT_IMAGE_MARGIN_TOP,
  formatEntriesWithAlignedColons,
  formatTwoColumnLine,
  getPaperCharWidth,
} from './thermerParser';

// ESC/POS byte constants
const ESC = 0x1b;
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

/**
 * Convert receipt entries into a raw ESC/POS Uint8Array buffer:
 * - Init: [0x1B, 0x40], Font A: [0x1B, 0x4D, 0x00]
 * - Align: left [0x1B, 0x61, 0x00], center [0x1B, 0x61, 0x01], right [0x1B, 0x61, 0x02]
 * - Bold: on [0x1B, 0x45, 0x01], off [0x1B, 0x45, 0x00]
 * - Size: Normal [0x1B, 0x21, 0x00], Double Height [0x1B, 0x21, 0x10], Double Both [0x1B, 0x21, 0x30]
 * - End: Feed 4 lines [0x1B, 0x64, 0x04]
 */
export function buildEscPosBytes(
  entries: ThermerEntry[],
  paperWidth: PaperWidth = '50mm',
): Uint8Array {
  const charWidth = getPaperCharWidth(paperWidth); // 32 (50mm) or 48 (80mm)
  const bytes: number[] = [];

  // Initialize printer & explicitly select hardware Font A (12x24 dots)
  bytes.push(ESC, 0x40);
  bytes.push(ESC, 0x4d, 0x00);

  const alignedEntries = formatEntriesWithAlignedColons(entries, charWidth);

  for (const entry of alignedEntries) {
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
      const topGap = entry.imageMarginTop ?? DEFAULT_IMAGE_MARGIN_TOP;
      const bottomGap = entry.imageMarginBottom ?? DEFAULT_IMAGE_MARGIN_BOTTOM;
      if (topGap >= 24) bytes.push(LF);
      bytes.push(ESC, 0x21, 0x00);
      bytes.push(ESC, 0x61, entry.align);
      bytes.push(ESC, 0x45, 0x00);
      bytes.push(ESC, 0x2d, 0x00);
      bytes.push(...encodeAsciiSafe('[LOGO]'));
      bytes.push(LF);
      if (bottomGap >= 24) bytes.push(LF);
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
