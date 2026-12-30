import {useRef, type ChangeEvent} from 'react';
import {
  Bluetooth,
  BluetoothConnected,
  Loader2,
  ReceiptText,
  Upload,
} from 'lucide-react';
import type {BluetoothPrinterState} from '../hooks/useBluetoothPrinter';

interface AppHeaderProps {
  importing: boolean;
  printer: BluetoothPrinterState;
  onImportFile: (file: File) => void;
  onGoHome: () => void;
}

export function AppHeader({
  importing,
  printer,
  onImportFile,
  onGoHome,
}: AppHeaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onImportFile(file);
    }
    event.target.value = '';
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm print:hidden">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <button
          type="button"
          onClick={onGoHome}
          className="flex min-w-0 shrink-0 items-center gap-2 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:gap-2.5"
        >
          <ReceiptText className="h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
          <span className="text-sm font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 sm:text-base">
            Thermer Web
          </span>
        </button>

        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {/* Bluetooth printer status & controls */}
          {printer.connected ? (
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-emerald-800 whitespace-nowrap"
                title={`Terhubung: ${printer.deviceName}`}
              >
                <BluetoothConnected
                  className="h-4 w-4 shrink-0 text-emerald-700"
                  aria-hidden="true"
                />
                <span className="hidden truncate max-w-[150px] md:inline">
                  Terhubung: {printer.deviceName}
                </span>
                <span className="truncate max-w-[84px] md:hidden">
                  {printer.deviceName}
                </span>
              </span>
              <button
                type="button"
                disabled={printer.printing}
                onClick={printer.disconnect}
                className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-60 whitespace-nowrap shrink-0 sm:px-3"
              >
                Putuskan
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="hidden text-xs text-slate-500 whitespace-nowrap shrink-0 lg:inline">
                Belum Terhubung
              </span>
              <button
                type="button"
                disabled={printer.connecting || printer.printing}
                onClick={() => {
                  void printer.connect();
                }}
                aria-label="Hubungkan Printer"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0 sm:px-3 sm:text-sm"
              >
                {printer.connecting ? (
                  <>
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                    <span className="hidden sm:inline">Menghubungkan…</span>
                    <span className="sm:hidden">…</span>
                  </>
                ) : (
                  <>
                    <Bluetooth className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
                    <span className="hidden sm:inline">Hubungkan Printer</span>
                    <span className="sm:hidden">Printer</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Import SQLite DB */}
          <div className="flex items-center shrink-0">
            <input
              ref={inputRef}
              id="thermer-db-upload"
              type="file"
              accept=".db,.sqlite,.sqlite3,.db3"
              onChange={handleChange}
              className="sr-only"
              aria-label="Import file database SQLite Thermer (.db)"
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => inputRef.current?.click()}
              aria-label="Import File .db"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0 sm:gap-2 sm:px-4 sm:text-sm"
            >
              {importing ? (
                <>
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                  <span className="hidden sm:inline">Membaca…</span>
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Import File .db</span>
                  <span className="sm:hidden">Import .db</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
