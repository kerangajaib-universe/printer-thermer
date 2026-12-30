import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignTextInWidth,
  formatEntriesWithAlignedColons,
  formatRowNumber,
  formatTwoColumnLine,
  isNumericByteMapJson,
  normalizeImageContent,
  parseSavedEntryRow,
} from './thermerParser';
import {
  buildEscPosBytes,
  chunkBytes,
  DEFAULT_BLE_CHUNK_SIZE,
  imageDataToEscPosRaster,
  KNOWN_PRINTER_SERVICES,
} from './escPos';

test('parseSavedEntryRow parses JSON ltext/rtext with independent bold flags', () => {
  const entry = parseSavedEntryRow({
    _id: 1,
    savedlistid: 10,
    boldstatus: 0,
    content: JSON.stringify({ltext: 'TOTAL', rtext: 'Rp 54.000', lbold: 1, rbold: 0}),
    align: 0,
    sort: 1,
  });
  assert.equal(entry.kind, 'two_column');
  assert.equal(entry.leftText, 'TOTAL');
  assert.equal(entry.rightText, 'Rp 54.000');
  assert.equal(entry.leftBold, true);
  assert.equal(entry.rightBold, false);
});

test('parseSavedEntryRow cleans 000h4tKD8Uj and splits h4sFw8Uj tokens', () => {
  const withDigits = parseSavedEntryRow({
    _id: 2,
    savedlistid: 10,
    content: '000h4tKD8Uj0h4sFw8Uj1h4sFw8Uj2x Kopi Susuh4sFw8Uj36.000',
    sort: 2,
  });
  assert.equal(withDigits.kind, 'two_column');
  assert.equal(withDigits.leftText, '2x Kopi Susu');
  assert.equal(withDigits.rightText, '36.000');
  assert.equal(withDigits.leftBold, false);
  assert.equal(withDigits.rightBold, true);

  const plainTokens = parseSavedEntryRow({
    _id: 3,
    savedlistid: 10,
    content: '000h4tKD8UjSelamat h4sFw8UjBerbelanja',
    sort: 3,
  });
  assert.equal(plainTokens.kind, 'text');
  assert.equal(plainTokens.text, 'Selamat Berbelanja');
});

test('parseSavedEntryRow parses dividers ---, ___, and ***', () => {
  for (const [raw, expected] of [
    ['---', '-'],
    ['___', '_'],
    ['***', '*'],
  ] as const) {
    const entry = parseSavedEntryRow({_id: 4, savedlistid: 1, content: raw});
    assert.equal(entry.kind, 'divider');
    assert.equal(entry.dividerChar, expected);
  }
});

test('parseSavedEntryRow detects JSON image objects and normalizes imgcontent', () => {
  assert.equal(isNumericByteMapJson({'0': 48, '1': 49}), true);
  assert.equal(isNumericByteMapJson({ltext: 'a', rtext: 'b'}), false);

  const sampleB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAEElEQVR42g==';
  const entry = parseSavedEntryRow({
    _id: 5,
    savedlistid: 1,
    content: '{"0":48,"1":49,"2":50}',
    imgcontent: sampleB64,
  });
  assert.equal(entry.kind, 'image');
  assert.equal(entry.imageDataUrl, `data:image/png;base64,${sampleB64}`);

  const placeholder = parseSavedEntryRow({
    _id: 6,
    savedlistid: 1,
    content: '{"0":48,"1":49}',
    imgcontent: null,
  });
  assert.equal(placeholder.kind, 'image');
  assert.equal(placeholder.imageDataUrl, null);
});

test('parseSavedEntryRow preserves align, boldstatus, and underlinestatus for plain text', () => {
  const entry = parseSavedEntryRow({
    _id: 7,
    savedlistid: 1,
    boldstatus: 1,
    underlinestatus: 1,
    align: 1,
    content: 'TOKO MAJU JAYA',
  });
  assert.equal(entry.kind, 'text');
  assert.equal(entry.text, 'TOKO MAJU JAYA');
  assert.equal(entry.align, 1);
  assert.equal(entry.bold, true);
  assert.equal(entry.underline, true);
});

test('formatRowNumber and formatTwoColumnLine format receipt text cleanly', () => {
  assert.equal(formatRowNumber(0), '01');
  assert.equal(formatRowNumber(8), '09');
  assert.equal(formatRowNumber(9), '10');
  const line = formatTwoColumnLine('TOTAL', 'Rp 50.000', 32);
  assert.equal(line.length, 32);
  assert.ok(line.startsWith('TOTAL'));
  assert.ok(line.endsWith('Rp 50.000'));
});

test('normalizeImageContent accepts raw base64, data URL, and Uint8Array PNG', () => {
  assert.equal(normalizeImageContent(null), null);
  assert.equal(
    normalizeImageContent('data:image/png;base64,AAAA'),
    'data:image/png;base64,AAAA',
  );
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  const url = normalizeImageContent(pngBytes);
  assert.ok(url?.startsWith('data:image/png;base64,'));
});

test('buildEscPosBytes emits init, Font A, Double Height/Both with reset, and 4-line feed', () => {
  const entries = [
    {
      ...parseSavedEntryRow({_id: 1, savedlistid: 1, content: 'SPBU 64.739.01', align: 1, boldstatus: 1}),
      size: 'double_height' as const,
    },
    parseSavedEntryRow({_id: 2, savedlistid: 1, content: '---'}),
    {
      ...parseSavedEntryRow({
        _id: 3,
        savedlistid: 1,
        content: JSON.stringify({ltext: 'TOTAL', rtext: '50.000', lbold: 1, rbold: 1}),
      }),
      size: 'double_both' as const,
    },
  ];
  const bytes = buildEscPosBytes(entries, '50mm');
  // ESC @ init + ESC M 0 Font A at start
  assert.deepEqual(Array.from(bytes.slice(0, 5)), [0x1b, 0x40, 0x1b, 0x4d, 0x00]);

  const containsSeq = (haystack: Uint8Array, seq: number[]) => {
    for (let i = 0; i <= haystack.length - seq.length; i += 1) {
      let match = true;
      for (let j = 0; j < seq.length; j += 1) {
        if (haystack[i + j] !== seq[j]) {
          match = false;
          break;
        }
      }
      if (match) return true;
    }
    return false;
  };

  assert.equal(containsSeq(bytes, [0x1b, 0x21, 0x10]), true, 'Missing Double Height ESC ! 0x10');
  assert.equal(containsSeq(bytes, [0x1b, 0x21, 0x30]), true, 'Missing Double Both ESC ! 0x30');
  assert.equal(containsSeq(bytes, [0x1b, 0x21, 0x00]), true, 'Missing Normal reset ESC ! 0x00');

  // ESC d 4 (feed 4 lines) at end
  assert.deepEqual(Array.from(bytes.slice(-3)), [0x1b, 0x64, 0x04]);

  // 50mm divider should repeat '-' 32 times
  const text50 = new TextDecoder('latin1').decode(bytes);
  assert.ok(text50.includes('-'.repeat(32)));

  // 80mm divider should repeat '-' 48 times
  const bytes80 = buildEscPosBytes(
    [parseSavedEntryRow({_id: 1, savedlistid: 1, content: '---'})],
    '80mm',
  );
  const text80 = new TextDecoder('latin1').decode(bytes80);
  assert.ok(text80.includes('-'.repeat(48)));
});

test('chunkBytes splits payload into <= 20-byte chunks and preserves all bytes', () => {
  assert.equal(DEFAULT_BLE_CHUNK_SIZE, 20);
  const input = new Uint8Array(53);
  for (let i = 0; i < input.length; i += 1) {
    input[i] = i;
  }
  const chunks = chunkBytes(input);
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].length, 20);
  assert.equal(chunks[1].length, 20);
  assert.equal(chunks[2].length, 13);

  const merged = new Uint8Array(chunks.reduce((acc, c) => acc + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  assert.deepEqual(Array.from(merged), Array.from(input));
  assert.deepEqual(chunkBytes(new Uint8Array(0)), []);
});

test('KNOWN_PRINTER_SERVICES includes all required thermal BLE service UUIDs', () => {
  const required = [
    '000018f0-0000-1000-8000-00805f9b34fb',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    '0000ff00-0000-1000-8000-00805f9b34fb',
    '0000ae30-0000-1000-8000-00805f9b34fb',
  ];
  for (const uuid of required) {
    assert.ok(KNOWN_PRINTER_SERVICES.includes(uuid), `Missing UUID ${uuid}`);
  }
});

test('formatEntriesWithAlignedColons aligns consecutive label:value rows and preserves timestamps/totals', () => {
  const entries = [
    parseSavedEntryRow({_id: 1, savedlistid: 1, content: 'Telp: 0812-3456-7890', align: 1}),
    parseSavedEntryRow({_id: 2, savedlistid: 1, content: 'Shift : 1', align: 0}),
    parseSavedEntryRow({_id: 3, savedlistid: 1, content: 'No. Trans: 492011', align: 0}),
    parseSavedEntryRow({_id: 4, savedlistid: 1, content: 'Pulau/Pompa   : 2', align: 0}),
    parseSavedEntryRow({_id: 5, savedlistid: 1, content: 'Waktu : 29/12/2026 14:30', align: 0}),
    parseSavedEntryRow({_id: 6, savedlistid: 1, content: '---'}),
    parseSavedEntryRow({
      _id: 7,
      savedlistid: 1,
      content: JSON.stringify({ltext: 'TOTAL', rtext: 'Rp 100.000', lbold: 1, rbold: 1}),
    }),
  ];

  const aligned = formatEntriesWithAlignedColons(entries, 32);
  // Centered row untouched
  assert.equal(aligned[0].text, 'Telp: 0812-3456-7890');
  // Every colon in rows 1..4 should sit at the exact same index (12 = "Pulau/Pompa ".length)
  const colonIdx = aligned[1].text.indexOf(':');
  assert.equal(colonIdx, 12);
  assert.equal(aligned[2].text.indexOf(':'), colonIdx);
  assert.equal(aligned[3].text.indexOf(':'), colonIdx);
  assert.equal(aligned[4].text.indexOf(':'), colonIdx);
  assert.equal(aligned[4].text, 'Waktu       : 29/12/2026 14:30');
  // Standard two-column TOTAL stays two_column
  assert.equal(aligned[6].kind, 'two_column');

  // buildEscPosBytes MUST preserve exact editor text verbatim (no silent mutation)
  const rawEscText = new TextDecoder('latin1').decode(
    buildEscPosBytes(
      [
        parseSavedEntryRow({_id: 1, savedlistid: 1, content: 'Shift: 1', align: 0}),
        parseSavedEntryRow({_id: 2, savedlistid: 1, content: 'Pulau/Pompa: 2', align: 0}),
      ],
      '50mm',
    ),
  );
  assert.ok(rawEscText.includes('Shift: 1'));
  assert.ok(rawEscText.includes('Pulau/Pompa: 2'));
  assert.ok(!rawEscText.includes('Shift       : 1'));

  // Passing explicitly aligned entries prints aligned colons
  const alignedEscText = new TextDecoder('latin1').decode(buildEscPosBytes(aligned, '50mm'));
  assert.ok(alignedEscText.includes('Shift       : 1'));
  assert.ok(alignedEscText.includes('Pulau/Pompa : 2'));
});

test('imageDataToEscPosRaster emits GS v 0 bands, handles transparency over white, and captures green logo color', () => {
  // 8x2 image: row 0 = [black, white, transparent, pertamina-green, white, white, white, white]
  //            row 1 = all white
  const rgba = new Uint8ClampedArray(8 * 2 * 4);
  const setPx = (x: number, y: number, r: number, g: number, b: number, a: number) => {
    const i = (y * 8 + x) * 4;
    rgba[i] = r;
    rgba[i + 1] = g;
    rgba[i + 2] = b;
    rgba[i + 3] = a;
  };
  for (let y = 0; y < 2; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      setPx(x, y, 255, 255, 255, 255);
    }
  }
  setPx(0, 0, 0, 0, 0, 255); // black -> bit 7 (0x80)
  setPx(2, 0, 0, 0, 0, 0); // transparent -> composited to white -> 0
  setPx(3, 0, 0x8c, 0xc6, 0x3f, 255); // Pertamina green -> bit 4 (0x10)

  const raster = imageDataToEscPosRaster(rgba, 8, 2);
  // Header: GS v 0 m(0) xL(1) xH(0) yL(2) yH(0)
  assert.deepEqual(Array.from(raster.slice(0, 8)), [0x1d, 0x76, 0x30, 0x00, 1, 0, 2, 0]);
  assert.equal(raster[8], 0b10010000);
  assert.equal(raster[9], 0x00);

  // Band slicing splits 5 rows into 2+2+1 when bandHeight=2
  const tall = new Uint8ClampedArray(8 * 5 * 4).fill(255);
  const banded = imageDataToEscPosRaster(tall, 8, 5, {bandHeight: 2});
  // Each 2-row band = 8 header + 2 data = 10 bytes; final 1-row band = 8 + 1 = 9 bytes
  assert.equal(banded.length, 10 + 10 + 9);
  assert.deepEqual(Array.from(banded.slice(20, 28)), [0x1d, 0x76, 0x30, 0x00, 1, 0, 1, 0]);
});

test('buildEscPosBytes prints raster bitmap instead of literal [LOGO] text', () => {
  const imgEntry = {
    ...parseSavedEntryRow({_id: 99, savedlistid: 1, content: '{"0":48}', imgcontent: null}),
    imageMarginTop: 10,
    imageMarginBottom: 6,
  };
  // Without raster map: should NOT print "[LOGO]" text
  const emptyText = new TextDecoder('latin1').decode(buildEscPosBytes([imgEntry], '50mm'));
  assert.equal(emptyText.includes('[LOGO]'), false);

  // With raster map: emits ESC J feed + GS v 0 raster bytes + ESC J bottom feed
  const fakeRaster = new Uint8Array([0x1d, 0x76, 0x30, 0x00, 1, 0, 1, 0, 0xff]);
  const map = new Map<number, Uint8Array>([[99, fakeRaster]]);
  const out = buildEscPosBytes([imgEntry], '50mm', map);
  const outArr = Array.from(out);
  const hasSeq = (seq: number[]) =>
    outArr.some((_, i) => seq.every((b, j) => outArr[i + j] === b));

  assert.equal(hasSeq([0x1b, 0x4a, 20]), true, 'Missing top ESC J feed');
  assert.equal(hasSeq([0x1d, 0x76, 0x30, 0x00, 1, 0, 1, 0, 0xff]), true, 'Missing GS v 0 raster');
  assert.equal(hasSeq([0x1b, 0x4a, 12]), true, 'Missing bottom ESC J feed');
  assert.equal(new TextDecoder('latin1').decode(out).includes('[LOGO]'), false);
});

test('formatEntriesWithAlignedColons aligns two_column rows that use colon markers', () => {
  const entries = [
    parseSavedEntryRow({
      _id: 1,
      savedlistid: 1,
      content: JSON.stringify({ltext: 'Jenis BBM', rtext: ': PERTALITE'}),
    }),
    parseSavedEntryRow({
      _id: 2,
      savedlistid: 1,
      content: JSON.stringify({ltext: 'Volume:', rtext: '10.00 L'}),
    }),
  ];
  const aligned = formatEntriesWithAlignedColons(entries, 32);
  assert.equal(aligned[0].kind, 'text');
  assert.equal(aligned[1].kind, 'text');
  assert.equal(aligned[0].text, 'Jenis BBM : PERTALITE');
  assert.equal(aligned[1].text, 'Volume    : 10.00 L');
});

test('formatEntriesWithAlignedColons aligns multi-line blocks and keeps one column across dividers', () => {
  const entries = [
    parseSavedEntryRow({
      _id: 1,
      savedlistid: 1,
      align: 0,
      content: 'SPBU PERTAMINA\nShift: 1\nNo. Trans: 12345',
    }),
    parseSavedEntryRow({_id: 2, savedlistid: 1, content: '---'}),
    parseSavedEntryRow({
      _id: 3,
      savedlistid: 1,
      align: 0,
      content: 'Pulau/Pompa: 2',
    }),
    {
      ...parseSavedEntryRow({
        _id: 4,
        savedlistid: 1,
        align: 0,
        content: 'Volume: 10.00 L',
      }),
      size: 'double_height' as const,
    },
  ];
  const aligned = formatEntriesWithAlignedColons(entries, 32);
  const lines0 = aligned[0].text.split('\n');
  assert.equal(lines0[0], 'SPBU PERTAMINA');
  assert.equal(lines0[1], 'Shift       : 1');
  assert.equal(lines0[2], 'No. Trans   : 12345');
  assert.equal(aligned[2].text, 'Pulau/Pompa : 2');
  assert.equal(aligned[3].text, 'Volume      : 10.00 L');
  // All colons sit at index 12 across the whole receipt
  assert.equal(lines0[1].indexOf(':'), 12);
  assert.equal(lines0[2].indexOf(':'), 12);
  assert.equal(aligned[2].text.indexOf(':'), 12);
  assert.equal(aligned[3].text.indexOf(':'), 12);
});

test('alignTextInWidth and buildEscPosBytes support independent left/center/right alignment per column', () => {
  assert.equal(alignTextInWidth('ITEM', 10, 0), 'ITEM      ');
  assert.equal(alignTextInWidth('ITEM', 10, 1), '   ITEM   ');
  assert.equal(alignTextInWidth('ITEM', 10, 2), '      ITEM');

  const row = {
    ...parseSavedEntryRow({
      _id: 1,
      savedlistid: 1,
      content: JSON.stringify({ltext: 'KIRI', rtext: 'KANAN'}),
    }),
    leftAlign: 1 as const,
    rightAlign: 0 as const,
  };
  const escText = new TextDecoder('latin1').decode(buildEscPosBytes([row], '50mm'));
  // 50mm = 32 chars -> 16 + 16 (separated by ESC E bold command between columns)
  assert.ok(escText.includes('      KIRI      '));
  assert.ok(escText.includes('KANAN           '));
});
