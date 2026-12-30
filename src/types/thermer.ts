export type PaperWidth = '50mm' | '80mm';

export type ReceiptFont = 'Inconsolata' | 'Anonymous Pro';

export type EntryTextSize = 'normal' | 'double_height' | 'double_both';

export type ReceiptAlign = 0 | 1 | 2; // 0 = kiri, 1 = tengah, 2 = kanan

export type EntryKind = 'text' | 'two_column' | 'divider' | 'image';

export interface ThermerCategory {
  id: number;
  name: string;
  sort: number;
}

export interface ThermerReceipt {
  id: number;
  name: string;
  entriesCount: number;
  sort: number;
  categoryId: number | null;
}

export interface ThermerEntry {
  id: number;
  savedListId: number;
  sort: number;
  kind: EntryKind;
  align: ReceiptAlign;
  // Text sizing (ESC/POS: normal, double height 0x10, double width+height 0x30)
  size?: EntryTextSize;
  // Text row
  text: string;
  bold: boolean;
  underline: boolean;
  // Two-column row (ltext / rtext or tokenized)
  leftText: string;
  rightText: string;
  leftBold: boolean;
  rightBold: boolean;
  leftAlign?: ReceiptAlign; // 0 = kiri (default), 1 = tengah, 2 = kanan
  rightAlign?: ReceiptAlign; // 0 = kiri, 1 = tengah, 2 = kanan (default)
  // Divider row
  dividerChar: '-' | '_' | '*';
  // Image row
  imageDataUrl: string | null;
  imageSize?: number; // percentage of printable width (20-100, default 70)
  imageMarginTop?: number; // px (0-48, default 8)
  imageMarginBottom?: number; // px (0-48, default 8)
  // Raw source reference
  rawType?: string | number | null;
}

export interface ThermerDatabase {
  fileName: string;
  importedAt: string;
  isSample?: boolean;
  categories: ThermerCategory[];
  receipts: ThermerReceipt[];
  entriesByReceiptId: Record<number, ThermerEntry[]>;
}

export interface RawSavedEntryRow {
  _id: number;
  savedlistid: number;
  boldstatus?: number | string | null;
  underlinestatus?: number | string | null;
  type?: number | string | null;
  content?: string | Uint8Array | null;
  align?: number | string | null;
  sort?: number | string | null;
  imgcontent?: string | Uint8Array | null;
}
