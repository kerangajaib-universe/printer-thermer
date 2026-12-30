import {useMemo, useRef, useState, type ChangeEvent} from 'react';
import {
  AlertCircle,
  ChevronRight,
  Plus,
  ReceiptText,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {ThermerDatabase, ThermerReceipt} from '../types/thermer';

interface ReceiptListViewProps {
  database: ThermerDatabase | null;
  importing: boolean;
  error: string | null;
  onDismissError: () => void;
  onImportFile: (file: File) => void;
  onLoadSample: () => void;
  onSelectReceipt: (receiptId: number) => void;
  onCreateReceipt: () => void;
  onClearDatabase: () => void;
}

export function ReceiptListView({
  database,
  importing,
  error,
  onDismissError,
  onImportFile,
  onLoadSample,
  onSelectReceipt,
  onCreateReceipt,
  onClearDatabase,
}: ReceiptListViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<number | 'all'>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const categoryNameMap = useMemo(() => {
    const map = new Map<number, string>();
    database?.categories.forEach((cat) => map.set(cat.id, cat.name));
    return map;
  }, [database]);

  const filteredReceipts = useMemo<ThermerReceipt[]>(() => {
    if (!database) return [];
    const q = searchQuery.trim().toLowerCase();
    return database.receipts.filter((receipt) => {
      if (activeCategoryId !== 'all' && receipt.categoryId !== activeCategoryId) {
        return false;
      }
      if (q && !receipt.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [database, searchQuery, activeCategoryId]);

  const handleEmptyInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onImportFile(file);
    event.target.value = '';
  };

  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col px-4 py-6 sm:px-6 sm:py-8">
      {/* Real err.message alert banner */}
      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-900"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Gagal membaca file database (.db)</p>
            <p className="mt-1 break-words font-mono text-xs text-red-800">
              {error}
            </p>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            aria-label="Tutup pesan error"
            className="rounded-lg p-1 text-red-700 transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-red-600"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {!database ? (
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-center justify-center py-10 text-center sm:py-16">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
            <ReceiptText className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl [text-wrap:balance]">
            Editor &amp; cetak nota thermal Thermer di browser
          </h1>
          <p className="mt-3 max-w-lg text-base leading-relaxed text-slate-600">
            Import file backup <span className="font-mono text-slate-800">.db</span> dari
            aplikasi Thermer untuk mengedit baris nota, melihat pratinjau 50mm/80mm, cetak
            ke printer Bluetooth, PDF, atau simpan sebagai gambar PNG.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".db,.sqlite,.sqlite3,.db3"
            onChange={handleEmptyInputChange}
            className="sr-only"
            aria-label="Pilih file backup Thermer (.db)"
          />

          <div className="mt-7 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-60 sm:w-auto whitespace-nowrap"
            >
              <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
              Import File .db
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={onLoadSample}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 sm:w-auto whitespace-nowrap"
            >
              <ReceiptText className="h-4 w-4 shrink-0" aria-hidden="true" />
              Coba Contoh Nota
            </button>
          </div>

          <p className="mt-6 text-xs text-slate-500">
            Data tersimpan otomatis di browser (IndexedDB) sehingga tidak hilang saat di-refresh
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Header summary & new receipt button */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                Daftar Nota
              </h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums">
                <span className="truncate font-mono text-slate-700">{database.fileName}</span>
                <span aria-hidden="true">·</span>
                <span>{database.receipts.length} nota</span>
                <span aria-hidden="true">·</span>
                <span>{database.categories.length} kategori</span>
                {database.isSample && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-blue-700">Data contoh</span>
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClearDatabase}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Hapus Data
              </button>
              <button
                type="button"
                onClick={onCreateReceipt}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap"
              >
                <Plus className="h-4 w-4 text-blue-700" aria-hidden="true" />
                Nota Baru
              </button>
            </div>
          </div>

          {/* Search bar */}
          <div className="relative">
            <label htmlFor="receipt-search-input" className="sr-only">
              Cari nama nota
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="receipt-search-input"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Cari nama nota…"
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {/* Category filter tabs ("All" + categories table) */}
          <div
            role="tablist"
            aria-label="Filter kategori nota"
            className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeCategoryId === 'all'}
              onClick={() => setActiveCategoryId('all')}
              className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                activeCategoryId === 'all'
                  ? 'bg-blue-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              All
            </button>
            {database.categories.map((cat) => {
              const isActive = activeCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveCategoryId(cat.id)}
                  className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                    isActive
                      ? 'bg-blue-700 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>

          {/* Receipt list */}
          {filteredReceipts.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-700">
                Tidak ada nota yang ditemukan.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Ubah kata kunci pencarian atau pilih kategori &ldquo;All&rdquo;.
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredReceipts.map((receipt) => {
                const catName =
                  receipt.categoryId !== null
                    ? categoryNameMap.get(receipt.categoryId)
                    : undefined;
                const lineCount =
                  database.entriesByReceiptId[receipt.id]?.length ??
                  receipt.entriesCount;

                return (
                  <li key={receipt.id}>
                    <button
                      type="button"
                      onClick={() => onSelectReceipt(receipt.id)}
                      className="group flex min-h-[76px] w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition-colors group-hover:bg-blue-100 group-hover:text-blue-700">
                          <ReceiptText className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {receipt.name}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                            <span>{lineCount} baris</span>
                            {catName && (
                              <>
                                <span className="mx-1.5" aria-hidden="true">·</span>
                                <span>{catName}</span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-700"
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </main>
  );
}
