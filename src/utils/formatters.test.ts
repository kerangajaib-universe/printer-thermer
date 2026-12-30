import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectImageMimeType,
  formatByteSize,
  isBase64ImageDataUrl,
} from './formatters';

test('formatByteSize formats B, KB, and MB cleanly', () => {
  assert.equal(formatByteSize(0), '0 B');
  assert.equal(formatByteSize(512), '512 B');
  assert.equal(formatByteSize(1024), '1 KB');
  assert.equal(formatByteSize(12 * 1024), '12 KB');
  assert.equal(formatByteSize(1.5 * 1024 * 1024), '1.5 MB');
});

test('detectImageMimeType recognizes PNG, JPEG, GIF, WEBP, and rejects arbitrary bytes', () => {
  assert.equal(
    detectImageMimeType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/png',
  );
  assert.equal(
    detectImageMimeType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0])),
    'image/jpeg',
  );
  assert.equal(
    detectImageMimeType(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0])),
    'image/gif',
  );
  assert.equal(
    detectImageMimeType(
      new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]),
    ),
    'image/webp',
  );
  assert.equal(detectImageMimeType(new Uint8Array([1, 2, 3, 4])), null);
});

test('isBase64ImageDataUrl detects valid image data URLs only', () => {
  assert.equal(isBase64ImageDataUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isBase64ImageDataUrl('data:image/jpeg;base64,/9j/4AAQ='), true);
  assert.equal(isBase64ImageDataUrl('data:text/plain;base64,aGVsbG8='), false);
  assert.equal(isBase64ImageDataUrl('plain text'), false);
});
