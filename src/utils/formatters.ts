export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    const rounded = kb < 10 ? Math.round(kb * 10) / 10 : Math.round(kb);
    return `${rounded} KB`;
  }
  const mb = kb / 1024;
  const rounded = mb < 10 ? Math.round(mb * 10) / 10 : Math.round(mb);
  return `${rounded} MB`;
}

/**
 * Detect common raster image formats via magic bytes for safe preview inside cell detail modal.
 */
export function detectImageMimeType(data: Uint8Array): string | null {
  if (data.byteLength < 8) {
    return null;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47
  ) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF: 47 49 46 38
  if (
    data[0] === 0x47 &&
    data[1] === 0x49 &&
    data[2] === 0x46 &&
    data[3] === 0x38
  ) {
    return 'image/gif';
  }
  // WEBP: RIFF....WEBP
  if (
    data.byteLength >= 12 &&
    data[0] === 0x52 &&
    data[1] === 0x49 &&
    data[2] === 0x46 &&
    data[3] === 0x46 &&
    data[8] === 0x57 &&
    data[9] === 0x45 &&
    data[10] === 0x42 &&
    data[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Check whether a text string looks like a base64 image data URL.
 */
export function isBase64ImageDataUrl(value: string): boolean {
  return /^data:image\/(png|jpeg|jpg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(
    value.trim(),
  );
}

/**
 * Convert a Uint8Array to a base64 data URL for inline image rendering.
 */
export function bytesToDataUrl(data: Uint8Array, mimeType: string): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < data.length; i += chunkSize) {
    const chunk = data.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

/**
 * Return a restrained text color class for SQL column data types (no pill enclosures).
 */
export function getSqlTypeTextClass(rawType: string): string {
  const upper = rawType.toUpperCase();
  if (upper.includes('BLOB')) {
    return 'text-amber-700';
  }
  if (upper.includes('INT')) {
    return 'text-blue-700';
  }
  if (
    upper.includes('REAL') ||
    upper.includes('FLOAT') ||
    upper.includes('DOUBLE') ||
    upper.includes('DEC') ||
    upper.includes('NUM')
  ) {
    return 'text-emerald-700';
  }
  return 'text-slate-600';
}

export function formatIndonesianNumber(num: number): string {
  return new Intl.NumberFormat('id-ID').format(num);
}
