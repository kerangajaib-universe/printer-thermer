import {useCallback, useEffect, useRef, useState} from 'react';
import type {PaperWidth, ThermerEntry} from '../types/thermer';
import {
  buildEscPosBytesAsync,
  connectBluetoothPrinter,
  disconnectBluetoothPrinter,
  getBluetoothUnavailableMessage,
  isWebBluetoothSupported,
  sendEscPosChunked,
  type ConnectedPrinterHandle,
} from '../utils/escPos';

export interface PrintProgress {
  sent: number;
  total: number;
}

export interface BluetoothPrinterState {
  supported: boolean;
  connected: boolean;
  deviceName: string | null;
  connecting: boolean;
  printing: boolean;
  progress: PrintProgress | null;
  lastError: string | null;
  lastSuccess: string | null;
  connect: () => Promise<ConnectedPrinterHandle | null>;
  disconnect: () => void;
  print: (entries: ThermerEntry[], paperWidth: PaperWidth) => Promise<void>;
  clearMessages: () => void;
}

function formatBluetoothError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'NotFoundError') {
      return 'Pemilihan perangkat Bluetooth dibatalkan.';
    }
    if (err.name === 'SecurityError') {
      return 'Akses Bluetooth ditolak browser. Pastikan halaman dibuka melalui HTTPS di Google Chrome.';
    }
    if (err.name === 'NetworkError') {
      return `Koneksi GATT ke printer terputus atau gagal: ${err.message}`;
    }
    return err.message;
  }
  return String(err);
}

export function useBluetoothPrinter(): BluetoothPrinterState {
  const handleRef = useRef<ConnectedPrinterHandle | null>(null);
  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [progress, setProgress] = useState<PrintProgress | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastSuccess, setLastSuccess] = useState<string | null>(null);

  const supported = isWebBluetoothSupported();

  const handleUnexpectedDisconnect = useCallback(() => {
    handleRef.current = null;
    setDeviceName(null);
    setPrinting(false);
    setProgress(null);
  }, []);

  useEffect(() => {
    return () => {
      disconnectBluetoothPrinter(handleRef.current);
      handleRef.current = null;
    };
  }, []);

  const connect = useCallback(async (): Promise<ConnectedPrinterHandle | null> => {
    setLastError(null);
    setLastSuccess(null);

    if (!isWebBluetoothSupported()) {
      setLastError(getBluetoothUnavailableMessage());
      return null;
    }

    setConnecting(true);
    try {
      // Disconnect previous handle if switching devices.
      if (handleRef.current) {
        disconnectBluetoothPrinter(handleRef.current);
        handleRef.current = null;
        setDeviceName(null);
      }
      const handle = await connectBluetoothPrinter(handleUnexpectedDisconnect);
      handleRef.current = handle;
      setDeviceName(handle.deviceName);
      setLastSuccess(`Terhubung ke printer: ${handle.deviceName}`);
      return handle;
    } catch (err) {
      const msg = formatBluetoothError(err);
      setLastError(msg);
      return null;
    } finally {
      setConnecting(false);
    }
  }, [handleUnexpectedDisconnect]);

  const disconnect = useCallback(() => {
    disconnectBluetoothPrinter(handleRef.current);
    handleRef.current = null;
    setDeviceName(null);
    setProgress(null);
    setLastError(null);
    setLastSuccess('Koneksi printer Bluetooth diputuskan.');
  }, []);

  const print = useCallback(
    async (entries: ThermerEntry[], paperWidth: PaperWidth): Promise<void> => {
      setLastError(null);
      setLastSuccess(null);

      let activeHandle = handleRef.current;
      // Reconnect if handle is missing or GATT dropped silently.
      if (!activeHandle || activeHandle.device.gatt?.connected === false) {
        activeHandle = await connect();
        if (!activeHandle) {
          return;
        }
      }

      setPrinting(true);
      setProgress(null);
      try {
        const payload = await buildEscPosBytesAsync(entries, paperWidth);
        await sendEscPosChunked(activeHandle, payload, {
          onProgress: (sent, total) => setProgress({sent, total}),
        });
        setLastSuccess(
          `Nota berhasil dikirim ke ${activeHandle.deviceName} (${payload.byteLength} byte).`,
        );
      } catch (err) {
        const msg = formatBluetoothError(err);
        setLastError(msg);
        if (err instanceof Error && err.name === 'NetworkError') {
          handleRef.current = null;
          setDeviceName(null);
        }
      } finally {
        setPrinting(false);
        setProgress(null);
      }
    },
    [connect],
  );

  const clearMessages = useCallback(() => {
    setLastError(null);
    setLastSuccess(null);
  }, []);

  return {
    supported,
    connected: deviceName !== null,
    deviceName,
    connecting,
    printing,
    progress,
    lastError,
    lastSuccess,
    connect,
    disconnect,
    print,
    clearMessages,
  };
}
