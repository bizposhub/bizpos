import type { Business, Order } from '../types/pos';
import {
  formatDateTimeId,
  formatRupiah,
  ORDER_STATUS_META,
  ORDER_TYPE_LABEL,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
} from './constants';

export type PrinterMode = 'bluetooth' | 'browser';
export type PrinterPaperWidth = 58 | 80;

export interface PrinterSettings {
  mode: PrinterMode;
  autoPrint: boolean;
  paperWidth: PrinterPaperWidth;
  copies: 1 | 2;
  feedLines: number;
  showAddress: boolean;
  showPhone: boolean;
  showCustomer: boolean;
  showTrackingCode: boolean;
  openDrawer: boolean;
  autoFallbackBrowser: boolean;
  lastDeviceName?: string;
}

export const DEFAULT_PRINTER_SETTINGS: PrinterSettings = {
  mode: 'bluetooth',
  autoPrint: false,
  paperWidth: 58,
  copies: 1,
  feedLines: 3,
  showAddress: true,
  showPhone: true,
  showCustomer: true,
  showTrackingCode: true,
  openDrawer: false,
  autoFallbackBrowser: true,
};

function settingsKey(businessId: string): string {
  return `bizpos:printer_settings:${businessId}`;
}

export function loadPrinterSettings(businessId: string): PrinterSettings {
  try {
    const raw = window.localStorage.getItem(settingsKey(businessId));
    if (!raw) return { ...DEFAULT_PRINTER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<PrinterSettings>;
    return {
      mode: parsed.mode === 'browser' ? 'browser' : 'bluetooth',
      autoPrint: Boolean(parsed.autoPrint),
      paperWidth: parsed.paperWidth === 80 ? 80 : 58,
      copies: parsed.copies === 2 ? 2 : 1,
      feedLines:
        typeof parsed.feedLines === 'number'
          ? Math.max(1, Math.min(8, Math.round(parsed.feedLines)))
          : 3,
      showAddress: parsed.showAddress !== false,
      showPhone: parsed.showPhone !== false,
      showCustomer: parsed.showCustomer !== false,
      showTrackingCode: parsed.showTrackingCode !== false,
      openDrawer: Boolean(parsed.openDrawer),
      autoFallbackBrowser: parsed.autoFallbackBrowser !== false,
      lastDeviceName: typeof parsed.lastDeviceName === 'string' ? parsed.lastDeviceName : undefined,
    };
  } catch {
    return { ...DEFAULT_PRINTER_SETTINGS };
  }
}

export function savePrinterSettings(businessId: string, next: PrinterSettings): void {
  try {
    window.localStorage.setItem(settingsKey(businessId), JSON.stringify(next));
  } catch {
    // Ignore storage quota errors in restricted browsing modes.
  }
}

// =========================================================
// MINIMAL WEB BLUETOOTH TYPES (avoid extra @types packages)
// =========================================================
interface BleCharacteristic {
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
  };
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
}

interface BleService {
  getCharacteristics(): Promise<BleCharacteristic[]>;
}

interface BleGattServer {
  connected: boolean;
  connect(): Promise<BleGattServer>;
  disconnect(): void;
  getPrimaryServices(): Promise<BleService[]>;
}

interface BleDevice {
  name?: string;
  gatt?: BleGattServer;
  addEventListener(type: 'gattserverdisconnected', listener: () => void): void;
  removeEventListener(type: 'gattserverdisconnected', listener: () => void): void;
}

interface NavigatorBluetooth {
  requestDevice(options: {
    acceptAllDevices?: boolean;
    optionalServices?: string[];
  }): Promise<BleDevice>;
}

// Common GATT service UUIDs used by 58mm / 80mm thermal Bluetooth printers
const PRINTER_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9f94d2071588',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f5',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
];

export interface BluetoothPrinterState {
  supported: boolean;
  connected: boolean;
  connecting: boolean;
  deviceName: string | null;
  error: string;
}

class BluetoothThermalPrinterManager {
  private device: BleDevice | null = null;
  private characteristic: BleCharacteristic | null = null;
  private connecting = false;
  private error = '';
  private listeners = new Set<(state: BluetoothPrinterState) => void>();

  private handleDisconnected = () => {
    this.characteristic = null;
    this.error = 'Koneksi printer Bluetooth terputus.';
    this.emit();
  };

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  getState(): BluetoothPrinterState {
    const connected = Boolean(this.device?.gatt?.connected && this.characteristic);
    return {
      supported: this.isSupported(),
      connected,
      connecting: this.connecting,
      deviceName: this.device?.name || null,
      error: this.error,
    };
  }

  subscribe(listener: (state: BluetoothPrinterState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const snapshot = this.getState();
    this.listeners.forEach((fn) => fn(snapshot));
  }

  async connect(): Promise<{ ok: boolean; deviceName?: string; error?: string }> {
    if (!this.isSupported()) {
      const msg =
        'Browser ini belum mendukung koneksi Bluetooth langsung. Gunakan Google Chrome atau Edge di Android, Windows, atau Mac — atau pilih mode Cetak Browser.';
      this.error = msg;
      this.emit();
      return { ok: false, error: msg };
    }

    this.connecting = true;
    this.error = '';
    this.emit();

    try {
      const navBt = (navigator as unknown as { bluetooth: NavigatorBluetooth }).bluetooth;
      const device = await navBt.requestDevice({
        acceptAllDevices: true,
        optionalServices: PRINTER_SERVICE_UUIDS,
      });

      if (this.device) {
        this.device.removeEventListener('gattserverdisconnected', this.handleDisconnected);
      }

      if (!device.gatt) {
        throw new Error('Perangkat Bluetooth ini tidak mendukung layanan cetak.');
      }

      device.addEventListener('gattserverdisconnected', this.handleDisconnected);
      const server = await device.gatt.connect();
      const services = await server.getPrimaryServices();

      let writable: BleCharacteristic | null = null;
      for (const service of services) {
        try {
          const chars = await service.getCharacteristics();
          for (const ch of chars) {
            if (ch.properties.write || ch.properties.writeWithoutResponse) {
              writable = ch;
              break;
            }
          }
          if (writable) break;
        } catch {
          // Continue scanning other services.
        }
      }

      if (!writable) {
        device.gatt.disconnect();
        throw new Error(
          'Saluran cetak tidak ditemukan pada perangkat ini. Pastikan yang dipilih adalah printer thermal Bluetooth.',
        );
      }

      this.device = device;
      this.characteristic = writable;
      this.connecting = false;
      this.error = '';
      this.emit();
      return { ok: true, deviceName: device.name || 'Printer Bluetooth' };
    } catch (err) {
      this.connecting = false;
      const raw = err instanceof Error ? err.message : '';
      const cancelled = raw.toLowerCase().includes('cancel');
      const msg = cancelled
        ? ''
        : raw || 'Gagal menghubungkan printer Bluetooth. Pastikan printer menyala dan dekat.';
      this.error = msg;
      this.emit();
      return { ok: false, error: msg };
    }
  }

  disconnect(): void {
    try {
      if (this.device?.gatt?.connected) {
        this.device.gatt.disconnect();
      }
      this.device?.removeEventListener('gattserverdisconnected', this.handleDisconnected);
    } catch {
      // Ignore disconnect errors.
    }
    this.device = null;
    this.characteristic = null;
    this.error = '';
    this.emit();
  }

  async writeBytes(data: Uint8Array): Promise<void> {
    if (!this.device?.gatt?.connected || !this.characteristic) {
      throw new Error('Printer Bluetooth belum terhubung.');
    }

    const ch = this.characteristic;
    const chunkSize = 100;
    for (let offset = 0; offset < data.length; offset += chunkSize) {
      const slice = data.slice(offset, offset + chunkSize);
      if (ch.properties.writeWithoutResponse && ch.writeValueWithoutResponse) {
        await ch.writeValueWithoutResponse(slice);
      } else {
        await ch.writeValue(slice);
      }
      // Small delay prevents buffer overflow on entry-level 58mm printers
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
}

export const bluetoothPrinter = new BluetoothThermalPrinterManager();

// =========================================================
// RECEIPT TEXT & ESC/POS BYTE ENCODER
// =========================================================
function sanitizeAscii(text: string): string {
  return text
    .replace(/[—–]/g, '-')
    .replace(/[·•]/g, ' ')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
}

function wrapText(text: string, width: number): string[] {
  const clean = sanitizeAscii(text);
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + (current ? ' ' : '') + w).length <= width) {
      current = current ? `${current} ${w}` : w;
    } else {
      if (current) lines.push(current);
      if (w.length > width) {
        for (let i = 0; i < w.length; i += width) {
          lines.push(w.slice(i, i + width));
        }
        current = '';
      } else {
        current = w;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function padPair(left: string, right: string, width: number): string {
  const l = sanitizeAscii(left);
  const r = sanitizeAscii(right);
  if (l.length + r.length + 1 <= width) {
    return l + ' '.repeat(width - l.length - r.length) + r;
  }
  const maxLeft = Math.max(1, width - r.length - 1);
  return l.slice(0, maxLeft) + ' ' + r;
}

function centerLine(text: string, width: number): string {
  const clean = sanitizeAscii(text).slice(0, width);
  const pad = Math.max(0, Math.floor((width - clean.length) / 2));
  return ' '.repeat(pad) + clean;
}

export function buildReceiptLines(
  business: Business,
  order: Order,
  settings: PrinterSettings,
): string[] {
  const width = settings.paperWidth === 80 ? 48 : 32;
  const divider = '-'.repeat(width);
  const createdDate = order.createdAt ? order.createdAt.toDate() : new Date();
  const lines: string[] = [];

  lines.push(centerLine(business.name, width));
  if (settings.showAddress && business.address) {
    wrapText(business.address, width).forEach((l) => lines.push(centerLine(l, width)));
  }
  if (settings.showPhone && business.phone) {
    lines.push(centerLine(`Telp: ${business.phone}`, width));
  }
  lines.push(divider);

  lines.push(padPair('No. Pesanan', order.orderNumber, width));
  if (settings.showTrackingCode) {
    lines.push(padPair('Kode Lacak', order.trackingCode, width));
  }
  lines.push(padPair('Waktu', formatDateTimeId(createdDate), width));
  lines.push(
    padPair(
      'Layanan',
      `${ORDER_TYPE_LABEL[order.orderType]}${order.tableLabel ? ` - ${order.tableLabel}` : ''}`,
      width,
    ),
  );
  if (settings.showCustomer && order.customerName) {
    lines.push(padPair('Pelanggan', order.customerName, width));
  }
  if (order.paymentConfirmedName) {
    lines.push(padPair('Kasir', order.paymentConfirmedName, width));
  }

  lines.push(divider);
  for (const item of order.items) {
    wrapText(item.name, width).forEach((l) => lines.push(l));
    lines.push(
      padPair(`${item.qty} x ${formatRupiah(item.unitPrice)}`, formatRupiah(item.lineTotal), width),
    );
    if (item.note) {
      wrapText(`Catatan: ${item.note}`, width).forEach((l) => lines.push(`  ${l}`.slice(0, width)));
    }
  }

  lines.push(divider);
  lines.push(padPair('Subtotal', formatRupiah(order.subtotal), width));
  if (order.taxAmount > 0) {
    lines.push(padPair(`Pajak (${order.taxRatePercent}%)`, formatRupiah(order.taxAmount), width));
  }
  lines.push(padPair('TOTAL', formatRupiah(order.total), width));
  lines.push(divider);

  lines.push(padPair('Metode', PAYMENT_METHOD_LABEL[order.paymentMethod], width));
  lines.push(padPair('Bayar', PAYMENT_STATUS_META[order.paymentStatus].label, width));
  lines.push(padPair('Status', ORDER_STATUS_META[order.orderStatus].label, width));
  if (order.paymentMethod === 'tunai' && order.cashTendered !== undefined) {
    lines.push(padPair('Tunai', formatRupiah(order.cashTendered), width));
    lines.push(padPair('Kembali', formatRupiah(order.changeAmount || 0), width));
  }
  if (order.paymentReference) {
    lines.push(padPair('Ref', order.paymentReference, width));
  }

  lines.push(divider);
  const footer = business.receiptFooter || 'Terima kasih atas kunjungan Anda.';
  wrapText(footer, width).forEach((l) => lines.push(centerLine(l, width)));
  return lines;
}

export function encodeEscPos(lines: string[], settings: PrinterSettings): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: number[] = [];

  const push = (...bytes: number[]) => chunks.push(...bytes);
  const pushText = (str: string) => {
    const encoded = encoder.encode(str);
    for (let i = 0; i < encoded.length; i++) chunks.push(encoded[i]);
  };

  for (let copy = 0; copy < settings.copies; copy++) {
    // Initialize printer
    push(0x1b, 0x40);
    // Standard font A, left align
    push(0x1b, 0x4d, 0x00);
    push(0x1b, 0x61, 0x00);

    lines.forEach((line, idx) => {
      const isStoreTitle = idx === 0;
      const isTotalLine = line.startsWith('TOTAL ');
      if (isStoreTitle || isTotalLine) {
        push(0x1b, 0x45, 0x01); // Bold ON
      }
      pushText(`${line}\n`);
      if (isStoreTitle || isTotalLine) {
        push(0x1b, 0x45, 0x00); // Bold OFF
      }
    });

    // Feed lines
    const feeds = Math.max(1, Math.min(8, settings.feedLines));
    push(0x1b, 0x64, feeds);

    // Partial cut (GS V 66 0)
    push(0x1d, 0x56, 0x42, 0x00);
  }

  // Optional cash drawer kick pulse (pin 2)
  if (settings.openDrawer) {
    push(0x1b, 0x70, 0x00, 0x19, 0xfa);
  }

  return new Uint8Array(chunks);
}

export interface PrintResult {
  ok: boolean;
  via: 'bluetooth' | 'browser' | 'none';
  message: string;
}

export async function printOrderReceipt(
  business: Business,
  order: Order,
  settings: PrinterSettings,
  options?: { forceBrowser?: boolean; forceBluetooth?: boolean },
): Promise<PrintResult> {
  const useBluetooth = options?.forceBluetooth
    ? true
    : options?.forceBrowser
      ? false
      : settings.mode === 'bluetooth';

  if (useBluetooth) {
    const btState = bluetoothPrinter.getState();
    if (btState.connected) {
      try {
        const lines = buildReceiptLines(business, order, settings);
        const bytes = encodeEscPos(lines, settings);
        await bluetoothPrinter.writeBytes(bytes);
        return {
          ok: true,
          via: 'bluetooth',
          message: `Struk berhasil dicetak ke ${btState.deviceName || 'printer Bluetooth'}.`,
        };
      } catch {
        if (settings.autoFallbackBrowser && !options?.forceBluetooth) {
          window.print();
          return {
            ok: true,
            via: 'browser',
            message: 'Printer Bluetooth terputus, dialihkan ke cetak browser.',
          };
        }
        return {
          ok: false,
          via: 'none',
          message: 'Gagal mengirim struk ke printer Bluetooth. Periksa koneksi printer.',
        };
      }
    }

    if (options?.forceBluetooth) {
      return {
        ok: false,
        via: 'none',
        message: 'Printer Bluetooth belum terhubung. Buka menu Printer untuk menyambungkan.',
      };
    }

    if (settings.autoFallbackBrowser) {
      window.print();
      return {
        ok: true,
        via: 'browser',
        message: 'Printer Bluetooth belum terhubung, menggunakan cetak browser.',
      };
    }

    return {
      ok: false,
      via: 'none',
      message: 'Printer Bluetooth belum terhubung. Sambungkan di menu Printer.',
    };
  }

  window.print();
  return {
    ok: true,
    via: 'browser',
    message: 'Jendela cetak browser dibuka.',
  };
}

export async function printTestReceipt(
  business: Business,
  settings: PrinterSettings,
): Promise<PrintResult> {
  const width = settings.paperWidth === 80 ? 48 : 32;
  const divider = '-'.repeat(width);
  const ruler = '1234567890'.repeat(Math.ceil(width / 10)).slice(0, width);
  const lines = [
    centerLine(business.name, width),
    centerLine('TES CETAK PRINTER', width),
    divider,
    padPair('Lebar Kertas', `${settings.paperWidth}mm (${width} kar)`, width),
    padPair('Cetak Otomatis', settings.autoPrint ? 'Aktif' : 'Manual', width),
    padPair('Rangkap', `${settings.copies}x`, width),
    padPair('Waktu', formatDateTimeId(new Date()), width),
    divider,
    ruler,
    divider,
    centerLine('Printer siap digunakan!', width),
  ];

  const btState = bluetoothPrinter.getState();
  if (!btState.connected) {
    return {
      ok: false,
      via: 'none',
      message: 'Printer Bluetooth belum terhubung. Hubungkan terlebih dahulu.',
    };
  }

  try {
    const bytes = encodeEscPos(lines, { ...settings, copies: 1, openDrawer: false });
    await bluetoothPrinter.writeBytes(bytes);
    return {
      ok: true,
      via: 'bluetooth',
      message: `Tes cetak berhasil dikirim ke ${btState.deviceName || 'printer Bluetooth'}.`,
    };
  } catch {
    return {
      ok: false,
      via: 'none',
      message: 'Tes cetak gagal. Pastikan kertas tersedia dan printer menyala.',
    };
  }
}

export function buildSamplePreviewLines(business: Business, settings: PrinterSettings): string[] {
  const sampleOrder: Order = {
    id: 'sample',
    orderNumber: 'POS-2026-0042',
    trackingCode: 'BZP88K',
    idempotencyKey: 'sample',
    businessId: business.id,
    source: 'pos_direct',
    orderType: 'dine_in',
    tableLabel: 'Meja 03',
    customerName: 'Budi Santoso',
    items: [
      {
        productId: 'p1',
        name: 'Es Kopi Susu Gula Aren',
        unitPrice: 25000,
        qty: 2,
        note: 'Es sedikit',
        lineTotal: 50000,
      },
      {
        productId: 'p2',
        name: 'Butter Croissant',
        unitPrice: 24000,
        qty: 1,
        lineTotal: 24000,
      },
    ],
    itemCount: 3,
    subtotal: 74000,
    taxRatePercent: business.taxEnabled ? business.taxRatePercent : 0,
    taxAmount: business.taxEnabled ? Math.round((74000 * business.taxRatePercent) / 100) : 0,
    total: 74000 + (business.taxEnabled ? Math.round((74000 * business.taxRatePercent) / 100) : 0),
    orderStatus: 'selesai',
    paymentStatus: 'dibayar',
    paymentMethod: 'tunai',
    cashTendered: 100000,
    changeAmount:
      100000 -
      (74000 + (business.taxEnabled ? Math.round((74000 * business.taxRatePercent) / 100) : 0)),
    paymentConfirmedName: 'Kasir',
    stockDeducted: true,
    stockRestored: false,
    dateKey: '2026-12-25',
    createdAt: null,
    updatedAt: null,
  };
  return buildReceiptLines(business, sampleOrder, settings);
}
