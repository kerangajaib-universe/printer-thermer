import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Check, X} from 'lucide-react';
import {AppHeader} from './components/AppHeader';
import {ReceiptListView} from './components/ReceiptListView';
import {ReceiptEditorView} from './components/ReceiptEditorView';
import {useBluetoothPrinter} from './hooks/useBluetoothPrinter';
import type {EntryKind, ThermerDatabase, ThermerEntry} from './types/thermer';
import {clearThermerDb, loadThermerDb, saveThermerDb} from './utils/storage';
import {
  createSampleThermerDbBytes,
  readThermerSqliteBytes,
} from './utils/thermerDb';

export default function App() {
  const printer = useBluetoothPrinter();
  const [database, setDatabase] = useState<ThermerDatabase | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [activeReceiptId, setActiveReceiptId] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saveTimeoutRef = useRef<number | null>(null);

  // Restore persisted database from IndexedDB (with localStorage fallback) on load.
  useEffect(() => {
    let cancelled = false;
    loadThermerDb()
      .then((saved) => {
        if (!cancelled && saved) {
          setDatabase(saved);
        }
      })
      .catch((err) => {
        console.warn('[Thermer Web] Gagal memuat data tersimpan:', err);
      })
      .finally(() => {
        if (!cancelled) {
          setHydrated(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced auto-save to IndexedDB whenever database state changes.
  const persistDatabase = useCallback((nextDb: ThermerDatabase) => {
    if (saveTimeoutRef.current !== null) {
      window.clearTimeout(saveTimeoutRef.current);
    }
    saveTimeoutRef.current = window.setTimeout(() => {
      void saveThermerDb(nextDb);
    }, 150);
  }, []);

  const updateDatabase = useCallback(
    (updater: (prev: ThermerDatabase) => ThermerDatabase) => {
      setDatabase((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        persistDatabase(next);
        return next;
      });
    },
    [persistDatabase],
  );

  const handleImportFile = useCallback(
    async (file: File) => {
      setImporting(true);
      setError(null);
      try {
        const buffer = await file.arrayBuffer();
        const uint8Array = new Uint8Array(buffer);
        const parsed = await readThermerSqliteBytes(uint8Array, file.name, false);
        setDatabase(parsed);
        setActiveReceiptId(null);
        await saveThermerDb(parsed);
      } catch (err) {
        console.error('[Thermer Web] Import error:', err);
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        setActiveReceiptId(null);
      } finally {
        setImporting(false);
      }
    },
    [],
  );

  const handleLoadSample = useCallback(async () => {
    setImporting(true);
    setError(null);
    try {
      const sampleBytes = await createSampleThermerDbBytes();
      const parsed = await readThermerSqliteBytes(
        sampleBytes,
        'contoh_backup_thermer.db',
        true,
      );
      setDatabase(parsed);
      setActiveReceiptId(null);
      await saveThermerDb(parsed);
    } catch (err) {
      console.error('[Thermer Web] Sample load error:', err);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  }, []);

  const handleClearDatabase = useCallback(async () => {
    setDatabase(null);
    setActiveReceiptId(null);
    setError(null);
    await clearThermerDb();
  }, []);

  const handleCreateReceipt = useCallback(() => {
    const newId = Date.now();
    updateDatabase((prev) => {
      const defaultCategoryId = prev.categories[0]?.id ?? null;
      return {
        ...prev,
        receipts: [
          {
            id: newId,
            name: `Nota Baru ${prev.receipts.length + 1}`,
            entriesCount: 1,
            sort: 0,
            categoryId: defaultCategoryId,
          },
          ...prev.receipts,
        ],
        entriesByReceiptId: {
          ...prev.entriesByReceiptId,
          [newId]: [
            {
              id: newId + 1,
              savedListId: newId,
              sort: 1,
              kind: 'text',
              align: 1,
              text: 'NAMA TOKO ANDA',
              bold: true,
              underline: false,
              leftText: '',
              rightText: '',
              leftBold: false,
              rightBold: false,
              dividerChar: '-',
              imageDataUrl: null,
            },
          ],
        },
      };
    });
    setActiveReceiptId(newId);
  }, [updateDatabase]);

  const activeReceipt = useMemo(() => {
    if (!database || activeReceiptId === null) return null;
    return database.receipts.find((r) => r.id === activeReceiptId) ?? null;
  }, [database, activeReceiptId]);

  const activeEntries = useMemo(() => {
    if (!database || activeReceiptId === null) return [];
    return database.entriesByReceiptId[activeReceiptId] ?? [];
  }, [database, activeReceiptId]);

  const handleRenameReceipt = useCallback(
    (newName: string) => {
      if (activeReceiptId === null) return;
      updateDatabase((prev) => ({
        ...prev,
        receipts: prev.receipts.map((r) =>
          r.id === activeReceiptId ? {...r, name: newName} : r,
        ),
      }));
    },
    [activeReceiptId, updateDatabase],
  );

  const handleUpdateEntry = useCallback(
    (entryId: number, patch: Partial<ThermerEntry>) => {
      if (activeReceiptId === null) return;
      updateDatabase((prev) => {
        const list = prev.entriesByReceiptId[activeReceiptId] ?? [];
        return {
          ...prev,
          entriesByReceiptId: {
            ...prev.entriesByReceiptId,
            [activeReceiptId]: list.map((item) =>
              item.id === entryId ? {...item, ...patch} : item,
            ),
          },
        };
      });
    },
    [activeReceiptId, updateDatabase],
  );

  const handleAddEntry = useCallback(
    (kind: EntryKind): number => {
      const newId = Date.now() + Math.floor(Math.random() * 1000);
      if (activeReceiptId === null) return newId;

      const newEntry: ThermerEntry = {
        id: newId,
        savedListId: activeReceiptId,
        sort: activeEntries.length + 1,
        kind,
        align: kind === 'image' ? 1 : 0,
        text: kind === 'text' ? 'Baris teks baru' : kind === 'divider' ? '---' : '',
        bold: false,
        underline: false,
        leftText: kind === 'two_column' ? 'Item Baru' : '',
        rightText: kind === 'two_column' ? '0' : '',
        leftBold: false,
        rightBold: false,
        dividerChar: '-',
        imageDataUrl: null,
      };

      updateDatabase((prev) => {
        const nextList = [...(prev.entriesByReceiptId[activeReceiptId] ?? []), newEntry];
        return {
          ...prev,
          receipts: prev.receipts.map((r) =>
            r.id === activeReceiptId ? {...r, entriesCount: nextList.length} : r,
          ),
          entriesByReceiptId: {
            ...prev.entriesByReceiptId,
            [activeReceiptId]: nextList,
          },
        };
      });
      return newId;
    },
    [activeReceiptId, activeEntries.length, updateDatabase],
  );

  const handleDeleteEntry = useCallback(
    (entryId: number) => {
      if (activeReceiptId === null) return;
      updateDatabase((prev) => {
        const nextList = (prev.entriesByReceiptId[activeReceiptId] ?? []).filter(
          (item) => item.id !== entryId,
        );
        return {
          ...prev,
          receipts: prev.receipts.map((r) =>
            r.id === activeReceiptId ? {...r, entriesCount: nextList.length} : r,
          ),
          entriesByReceiptId: {
            ...prev.entriesByReceiptId,
            [activeReceiptId]: nextList,
          },
        };
      });
    },
    [activeReceiptId, updateDatabase],
  );

  const handleMoveEntry = useCallback(
    (entryId: number, direction: 'up' | 'down') => {
      if (activeReceiptId === null) return;
      updateDatabase((prev) => {
        const list = [...(prev.entriesByReceiptId[activeReceiptId] ?? [])];
        const idx = list.findIndex((item) => item.id === entryId);
        if (idx === -1) return prev;
        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= list.length) return prev;
        const [moved] = list.splice(idx, 1);
        list.splice(targetIdx, 0, moved);
        return {
          ...prev,
          entriesByReceiptId: {
            ...prev.entriesByReceiptId,
            [activeReceiptId]: list.map((item, i) => ({...item, sort: i + 1})),
          },
        };
      });
    },
    [activeReceiptId, updateDatabase],
  );

  const handleReplaceEntries = useCallback(
    (nextEntries: ThermerEntry[]) => {
      if (activeReceiptId === null) return;
      updateDatabase((prev) => ({
        ...prev,
        receipts: prev.receipts.map((r) =>
          r.id === activeReceiptId ? {...r, entriesCount: nextEntries.length} : r,
        ),
        entriesByReceiptId: {
          ...prev.entriesByReceiptId,
          [activeReceiptId]: nextEntries.map((item, i) => ({...item, sort: i + 1})),
        },
      }));
    },
    [activeReceiptId, updateDatabase],
  );

  if (!hydrated) {
    return (
      <div className="flex min-h-screen flex-col bg-slate-50">
        <AppHeader
          importing={false}
          printer={printer}
          onImportFile={handleImportFile}
          onGoHome={() => setActiveReceiptId(null)}
        />
        <div className="flex flex-1 items-center justify-center p-8 text-sm text-slate-500">
          Memuat data tersimpan…
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <AppHeader
        importing={importing}
        printer={printer}
        onImportFile={handleImportFile}
        onGoHome={() => setActiveReceiptId(null)}
      />

      {!activeReceipt && (printer.lastError || printer.lastSuccess) && (
        <div className="mx-auto w-full max-w-[1440px] px-4 pt-4 sm:px-6 print:hidden">
          <div
            role={printer.lastError ? 'alert' : 'status'}
            className={`flex items-start justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
              printer.lastError
                ? 'border-amber-200 bg-amber-50 text-amber-950'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <div className="flex items-start gap-2">
              {!printer.lastError && printer.lastSuccess && (
                <Check
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                  aria-hidden="true"
                />
              )}
              <span>{printer.lastError || printer.lastSuccess}</span>
            </div>
            <button
              type="button"
              onClick={printer.clearMessages}
              aria-label="Tutup pemberitahuan Bluetooth"
              className="rounded p-0.5 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {activeReceipt ? (
        <ReceiptEditorView
          receipt={activeReceipt}
          entries={activeEntries}
          printer={printer}
          onBack={() => setActiveReceiptId(null)}
          onRenameReceipt={handleRenameReceipt}
          onUpdateEntry={handleUpdateEntry}
          onAddEntry={handleAddEntry}
          onDeleteEntry={handleDeleteEntry}
          onMoveEntry={handleMoveEntry}
          onReplaceEntries={handleReplaceEntries}
        />
      ) : (
        <ReceiptListView
          database={database}
          importing={importing}
          error={error}
          onDismissError={() => setError(null)}
          onImportFile={handleImportFile}
          onLoadSample={handleLoadSample}
          onSelectReceipt={setActiveReceiptId}
          onCreateReceipt={handleCreateReceipt}
          onClearDatabase={handleClearDatabase}
        />
      )}
    </div>
  );
}
