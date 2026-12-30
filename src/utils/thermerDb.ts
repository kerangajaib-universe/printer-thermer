import initSqlJsModule, {type Database, type SqlJsStatic} from 'sql.js';
import type {
  RawSavedEntryRow,
  ThermerCategory,
  ThermerDatabase,
  ThermerEntry,
  ThermerReceipt,
} from '../types/thermer';
import {parseSavedEntryRow} from './thermerParser';

export const SQL_JS_VERSION = '1.17.0';

// Ordered list of official CDNs matching the installed sql.js version.
const WASM_CDN_BASES = [
  `https://cdnjs.cloudflare.com/ajax/libs/sql.js/${SQL_JS_VERSION}`,
  `https://cdn.jsdelivr.net/npm/sql.js@${SQL_JS_VERSION}/dist`,
];

let cachedEnginePromise: Promise<SqlJsStatic> | null = null;

function resolveInitSqlJs(): (config?: {
  locateFile?: (file: string) => string;
  wasmBinary?: ArrayBuffer;
}) => Promise<SqlJsStatic> {
  const mod = initSqlJsModule as unknown as
    | ((config?: object) => Promise<SqlJsStatic>)
    | {default?: (config?: object) => Promise<SqlJsStatic>};
  if (typeof mod === 'function') {
    return mod;
  }
  if (mod && typeof mod.default === 'function') {
    return mod.default;
  }
  throw new Error('Fungsi initSqlJs tidak ditemukan pada bundle sql.js.');
}

async function fetchWasmBinaryWithFallback(fileName: string): Promise<ArrayBuffer | null> {
  for (const base of WASM_CDN_BASES) {
    const url = `${base}/${fileName}`;
    try {
      const res = await fetch(url);
      if (res.ok) {
        return await res.arrayBuffer();
      }
      console.warn(`[Thermer Web] CDN WASM returned HTTP ${res.status}: ${url}`);
    } catch (err) {
      console.warn(`[Thermer Web] Gagal memuat WASM dari ${url}:`, err);
    }
  }
  return null;
}

/**
 * Initialize sql.js cleanly with CDN WASM fallback and defensive ESM/CJS default unwrap.
 */
export function loadThermerSqlEngine(): Promise<SqlJsStatic> {
  if (!cachedEnginePromise) {
    cachedEnginePromise = (async () => {
      const initFn = resolveInitSqlJs();
      // Try locateFile against cdnjs first, fallback to explicit wasmBinary fetch from jsDelivr.
      try {
        return await initFn({
          locateFile: (file: string) => `${WASM_CDN_BASES[0]}/${file}`,
        });
      } catch (primaryErr) {
        console.warn('[Thermer Web] Primary CDN locateFile failed, trying fallback WASM binary:', primaryErr);
        const binary =
          (await fetchWasmBinaryWithFallback('sql-wasm-browser.wasm')) ??
          (await fetchWasmBinaryWithFallback('sql-wasm.wasm'));
        if (!binary) {
          throw primaryErr;
        }
        return await initFn({wasmBinary: binary});
      }
    })().catch((err: unknown) => {
      cachedEnginePromise = null;
      throw err;
    });
  }
  return cachedEnginePromise;
}

function queryObjects(db: Database, sql: string): Array<Record<string, unknown>> {
  const result = db.exec(sql);
  if (result.length === 0) {
    return [];
  }
  const {columns, values} = result[0];
  return values.map((row) => {
    const obj: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      obj[col] = row[idx];
    });
    return obj;
  });
}

function getTableNames(db: Database): Set<string> {
  const rows = queryObjects(
    db,
    `SELECT name FROM sqlite_master WHERE type = 'table'`,
  );
  return new Set(rows.map((r) => String(r.name).toLowerCase()));
}

/**
 * Parse a Thermer SQLite database from raw Uint8Array bytes into structured state.
 * Preserves and surfaces authentic `err.message` on any SQLite failure.
 */
export async function readThermerSqliteBytes(
  uint8Array: Uint8Array,
  fileName: string,
  isSample: boolean = false,
): Promise<ThermerDatabase> {
  if (!uint8Array || uint8Array.byteLength === 0) {
    throw new Error('File kosong (0 byte). Pastikan file backup .db valid.');
  }

  const SQL = await loadThermerSqlEngine();
  let db: Database | null = null;

  try {
    db = new SQL.Database(uint8Array);
    const tableNames = getTableNames(db);

    const hasCategories = tableNames.has('categories');
    const hasSavedList = tableNames.has('savedlist');
    const hasSavedEntries = tableNames.has('savedentries');

    if (!hasSavedList && !hasSavedEntries) {
      const foundList = Array.from(tableNames).join(', ') || '(tidak ada tabel)';
      throw new Error(
        `Struktur database tidak cocok dengan Thermer. Tabel savedlist/savedentries tidak ditemukan. Tabel yang ada: ${foundList}`,
      );
    }

    const categories: ThermerCategory[] = hasCategories
      ? queryObjects(db, `SELECT * FROM categories ORDER BY sort ASC, _id ASC`).map(
          (row) => ({
            id: Number(row._id),
            name: String(row.name ?? 'Tanpa Kategori'),
            sort: Number(row.sort ?? 0),
          }),
        )
      : [];

    const receipts: ThermerReceipt[] = hasSavedList
      ? queryObjects(db, `SELECT * FROM savedlist ORDER BY sort ASC, _id ASC`).map(
          (row) => ({
            id: Number(row._id),
            name: String(row.name ?? 'Nota Tanpa Nama'),
            entriesCount: Number(row.entriescount ?? 0),
            sort: Number(row.sort ?? 0),
            categoryId:
              row.categoryid === null || row.categoryid === undefined
                ? null
                : Number(row.categoryid),
          }),
        )
      : [];

    const entriesByReceiptId: Record<number, ThermerEntry[]> = {};
    receipts.forEach((r) => {
      entriesByReceiptId[r.id] = [];
    });

    if (hasSavedEntries) {
      const rawEntries = queryObjects(
        db,
        `SELECT * FROM savedentries ORDER BY savedlistid ASC, sort ASC, _id ASC`,
      );

      for (const raw of rawEntries) {
        const entry = parseSavedEntryRow({
          _id: Number(raw._id),
          savedlistid: Number(raw.savedlistid),
          boldstatus: raw.boldstatus as number | string | null,
          underlinestatus: raw.underlinestatus as number | string | null,
          type: raw.type as number | string | null,
          content: raw.content as string | Uint8Array | null,
          align: raw.align as number | string | null,
          sort: raw.sort as number | string | null,
          imgcontent: raw.imgcontent as string | Uint8Array | null,
        } satisfies RawSavedEntryRow);

        if (!entriesByReceiptId[entry.savedListId]) {
          entriesByReceiptId[entry.savedListId] = [];
        }
        entriesByReceiptId[entry.savedListId].push(entry);
      }
    }

    // Sync actual entries count so UI always reflects loaded lines accurately.
    const syncedReceipts = receipts.map((r) => ({
      ...r,
      entriesCount: entriesByReceiptId[r.id]?.length ?? r.entriesCount,
    }));

    return {
      fileName,
      importedAt: new Date().toISOString(),
      isSample,
      categories,
      receipts: syncedReceipts,
      entriesByReceiptId,
    };
  } catch (err) {
    console.error('[Thermer Web] Error membaca file .db:', err);
    throw err instanceof Error ? err : new Error(String(err));
  } finally {
    if (db) {
      db.close();
    }
  }
}

// Crisp high-contrast 48x48 monochrome geometric PNG logo sample for thermal preview.
const SAMPLE_LOGO_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAYAAABXAvmHAAABEklEQVR4nO2aQQ7CMBAD+wOO/IH//69cEYTEu7YTusFSL5XW9kQF0YTjvLiO1QVYSQFu9wd0KUUDoKVdMGkAtrgKJAygLs6ChADc5TMQEMCs4hmQIYA6VO3XBXB/ABX+FIBKFoBZ5dm8JsDs8kxuGMAtGkBZnp1DOsAAbAkVRBdAtfpOj3cfCEAV7FgIKcCovMqvCcAGouVVnjCAYqWc3jQAOufypwB6M8g9NoMCiD42rpx9AUYzP/8IRedc/vW/Rtkgl+cHALtSEQjW71V7/JhzBGc9ugCq8JYPO//Np94rpRrCWf4su62yAiKbV3drETFmQRT+tbfXs6GqC9EeR0wzIaLa75hVDcLq/1eD1bo8wBMi91U3DUMYIwAAAABJRU5ErkJggg==';

/**
 * Create a realistic Thermer SQLite backup binary in memory testing all 3 tables
 * (`categories`, `savedlist`, `savedentries`) and all 5 content formats.
 */
export async function createSampleThermerDbBytes(): Promise<Uint8Array> {
  const SQL = await loadThermerSqlEngine();
  const db = new SQL.Database();
  try {
    db.run(`
      CREATE TABLE categories (
        _id INTEGER PRIMARY KEY,
        name TEXT,
        sort INTEGER
      );
      CREATE TABLE savedlist (
        _id INTEGER PRIMARY KEY,
        name TEXT,
        entriescount INTEGER,
        sort INTEGER,
        categoryid INTEGER
      );
      CREATE TABLE savedentries (
        _id INTEGER PRIMARY KEY,
        savedlistid INTEGER,
        boldstatus INTEGER,
        underlinestatus INTEGER,
        type TEXT,
        content TEXT,
        align INTEGER,
        sort INTEGER,
        imgcontent TEXT
      );
    `);

    const insertCat = db.prepare(`INSERT INTO categories (_id, name, sort) VALUES (?, ?, ?)`);
    insertCat.run([1, 'Kasir', 1]);
    insertCat.run([2, 'Laundry', 2]);
    insertCat.run([3, 'Pengiriman', 3]);
    insertCat.free();

    const insertList = db.prepare(
      `INSERT INTO savedlist (_id, name, entriescount, sort, categoryid) VALUES (?, ?, ?, ?, ?)`,
    );
    insertList.run([1, 'Kopi Sudut Nusantara - Struk Kasir', 14, 1, 1]);
    insertList.run([2, 'Bersih Kilat Laundry', 10, 2, 2]);
    insertList.run([3, 'Label Pengiriman Paket', 7, 3, 3]);
    insertList.free();

    const insertEntry = db.prepare(
      `INSERT INTO savedentries (_id, savedlistid, boldstatus, underlinestatus, type, content, align, sort, imgcontent)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    // Receipt 1: Full showcase of all 5 parsing formats!
    const r1: Array<[number, number, number, string, string, number, number, string | null]> = [
      [1, 0, 0, 'image', '{"0":48,"1":49,"2":50}', 1, 1, SAMPLE_LOGO_BASE64],
      [1, 1, 0, 'text', 'KOPI SUDUT NUSANTARA', 1, 2, null],
      [1, 0, 0, 'text', 'Jl. Diponegoro No. 42, Bandung', 1, 3, null],
      [1, 0, 0, 'text', 'Telp: 0812-3456-7890', 1, 4, null],
      [1, 0, 0, 'text', '---', 0, 5, null],
      [1, 0, 0, 'json', JSON.stringify({ltext: 'No. Nota', rtext: 'INV-2026-0142', lbold: 0, rbold: 1}), 0, 6, null],
      [1, 0, 0, 'json', JSON.stringify({ltext: 'Kasir', rtext: 'Rina', lbold: 0, rbold: 0}), 0, 7, null],
      [1, 0, 0, 'text', '___', 0, 8, null],
      [1, 0, 0, 'token', '000h4tKD8Uj0h4sFw8Uj0h4sFw8Uj2x Es Kopi Susu Arenh4sFw8Uj36.000', 0, 9, null],
      [1, 0, 0, 'token', '000h4tKD8Uj0h4sFw8Uj0h4sFw8Uj1x Croissant Mentegah4sFw8Uj18.000', 0, 10, null],
      [1, 0, 0, 'text', '---', 0, 11, null],
      [1, 1, 0, 'json', JSON.stringify({ltext: 'TOTAL', rtext: 'Rp 54.000', lbold: 1, rbold: 1}), 0, 12, null],
      [1, 0, 1, 'text', 'LUNAS · QRIS', 1, 13, null],
      [1, 0, 0, 'text', 'Terima kasih atas kunjungan Anda!', 1, 14, null],
    ];

    // Receipt 2: Laundry
    const r2: Array<[number, number, number, string, string, number, number, string | null]> = [
      [2, 1, 0, 'text', 'BERSIH KILAT LAUNDRY', 1, 1, null],
      [2, 0, 0, 'text', 'Jl. Melati No. 15, Jakarta Selatan', 1, 2, null],
      [2, 0, 0, 'text', '***', 0, 3, null],
      [2, 0, 0, 'json', JSON.stringify({ltext: 'Pelanggan', rtext: 'Budi Santoso', lbold: 0, rbold: 1}), 0, 4, null],
      [2, 0, 0, 'json', JSON.stringify({ltext: 'Cuci Kering 3 Kg', rtext: '24.000', lbold: 0, rbold: 0}), 0, 5, null],
      [2, 0, 0, 'json', JSON.stringify({ltext: 'Setrika Uap 3 Kg', rtext: '15.000', lbold: 0, rbold: 0}), 0, 6, null],
      [2, 0, 0, 'text', '---', 0, 7, null],
      [2, 1, 0, 'token', '1h4sFw8Uj1h4sFw8UjTotal Bayarh4sFw8UjRp 39.000', 0, 8, null],
      [2, 0, 0, 'text', 'Estimasi selesai: Besok 17.00', 1, 9, null],
      [2, 0, 0, 'text', 'Harap bawa nota saat pengambilan.', 1, 10, null],
    ];

    // Receipt 3: Shipping label
    const r3: Array<[number, number, number, string, string, number, number, string | null]> = [
      [3, 1, 1, 'text', 'LABEL PENGIRIMAN', 1, 1, null],
      [3, 0, 0, 'text', '---', 0, 2, null],
      [3, 1, 0, 'text', 'Kepada: Dewi Lestari', 0, 3, null],
      [3, 0, 0, 'text', 'Jl. Pahlawan No. 88, Surabaya', 0, 4, null],
      [3, 0, 0, 'text', 'HP: 0813-2244-5566', 0, 5, null],
      [3, 0, 0, 'text', '___', 0, 6, null],
      [3, 0, 0, 'json', JSON.stringify({ltext: 'Berat', rtext: '1.2 Kg', lbold: 0, rbold: 1}), 0, 7, null],
    ];

    let nextId = 1;
    for (const row of [...r1, ...r2, ...r3]) {
      insertEntry.run([nextId, ...row]);
      nextId += 1;
    }
    insertEntry.free();

    return db.export();
  } finally {
    db.close();
  }
}
