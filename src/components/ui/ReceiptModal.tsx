import { useEffect, useRef, useState } from 'react';
import { Bluetooth, CheckCircle2, Loader2, Printer, X } from 'lucide-react';
import type { Business, Order } from '../../types/pos';
import {
  formatDateTimeId,
  formatRupiah,
  ORDER_STATUS_META,
  ORDER_TYPE_LABEL,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
  safeImageUrl,
} from '../../lib/constants';
import {
  bluetoothPrinter,
  loadPrinterSettings,
  printOrderReceipt,
  type BluetoothPrinterState,
} from '../../lib/printer';

interface ReceiptModalProps {
  business: Business;
  order: Order;
  onClose: () => void;
  initialPrintNotice?: { ok: boolean; text: string } | null;
}

export function ReceiptModal({ business, order, onClose, initialPrintNotice = null }: ReceiptModalProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const createdDate = order.createdAt ? order.createdAt.toDate() : new Date();
  const [btState, setBtState] = useState<BluetoothPrinterState>(() => bluetoothPrinter.getState());
  const [printingBt, setPrintingBt] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(initialPrintNotice);

  useEffect(() => bluetoothPrinter.subscribe(setBtState), []);

  useEffect(() => {
    setNotice(initialPrintNotice);
  }, [initialPrintNotice]);

  const handlePrintBrowser = () => {
    window.print();
  };

  const handlePrintBluetooth = async () => {
    setPrintingBt(true);
    setNotice(null);
    try {
      const settings = loadPrinterSettings(business.id);
      if (!btState.connected) {
        const connected = await bluetoothPrinter.connect();
        if (!connected.ok) {
          if (connected.error) {
            setNotice({ ok: false, text: connected.error });
          }
          return;
        }
      }
      const res = await printOrderReceipt(business, order, settings, { forceBluetooth: true });
      setNotice({ ok: res.ok, text: res.message });
    } finally {
      setPrintingBt(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1512]/65 backdrop-blur-xs p-4">
      <div className="bg-white border border-[#E0E8E3] rounded-2xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="no-print flex items-center justify-between px-5 py-4 border-b border-[#E0E8E3]">
          <div className="flex items-center gap-2 text-[#0E1512]">
            <CheckCircle2 className="w-5 h-5 text-[#00704A]" />
            <h2 className="font-semibold text-base">Struk Digital</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup struk"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#52635B] hover:bg-[#EAF4EF] hover:text-[#00704A]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Thermal Receipt Area */}
        <div ref={sheetRef} className="receipt-print-sheet px-6 py-6 bg-white text-[#0E1512]">
          <div className="text-center pb-4 border-b border-dashed border-[#DCE5DF]">
            {safeImageUrl(business.logoUrl) && (
              <img
                src={safeImageUrl(business.logoUrl)}
                alt={`Logo ${business.name}`}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full object-cover mx-auto mb-2 border border-[#E0E8E3]"
              />
            )}
            <h3 className="font-display text-2xl font-bold tracking-tight text-[#0E1512]">
              {business.name}
            </h3>
            {business.address && (
              <p className="text-xs text-[#52635B] mt-1">{business.address}</p>
            )}
            {business.phone && (
              <p className="text-xs text-[#52635B] font-mono tabular-nums mt-0.5">
                Telp: {business.phone}
              </p>
            )}
          </div>

          <div className="py-3.5 border-b border-dashed border-[#DCE5DF] space-y-1.5 text-xs">
            <div className="flex justify-between gap-4">
              <span className="text-[#52635B]">No. Pesanan</span>
              <span className="font-mono font-semibold tabular-nums">{order.orderNumber}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#52635B]">Kode Lacak</span>
              <span className="font-mono tabular-nums">{order.trackingCode}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#52635B]">Waktu</span>
              <span className="font-mono tabular-nums">{formatDateTimeId(createdDate)}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-[#52635B]">Layanan</span>
              <span>
                {ORDER_TYPE_LABEL[order.orderType]}
                {order.tableLabel ? ` · ${order.tableLabel}` : ''}
              </span>
            </div>
            {order.customerName && (
              <div className="flex justify-between gap-4">
                <span className="text-[#52635B]">Pelanggan</span>
                <span>{order.customerName}</span>
              </div>
            )}
            {order.paymentConfirmedName && (
              <div className="flex justify-between gap-4">
                <span className="text-[#52635B]">Kasir</span>
                <span>{order.paymentConfirmedName}</span>
              </div>
            )}
          </div>

          <div className="py-3.5 border-b border-dashed border-[#DCE5DF] space-y-2.5">
            {order.items.map((item, idx) => (
              <div key={`${item.productId}-${idx}`} className="text-xs">
                <div className="flex justify-between gap-3">
                  <span className="font-medium text-[#0E1512]">{item.name}</span>
                  <span className="font-mono tabular-nums font-medium shrink-0">
                    {formatRupiah(item.lineTotal)}
                  </span>
                </div>
                <div className="text-[11px] text-[#52635B] font-mono tabular-nums mt-0.5">
                  {item.qty} x {formatRupiah(item.unitPrice)}
                </div>
                {item.note && (
                  <p className="text-[11px] text-[#00704A] italic mt-0.5">
                    Catatan: {item.note}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="py-3.5 border-b border-dashed border-[#DCE5DF] space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#52635B]">Subtotal</span>
              <span className="font-mono tabular-nums">{formatRupiah(order.subtotal)}</span>
            </div>
            {order.taxAmount > 0 && (
              <div className="flex justify-between">
                <span className="text-[#52635B]">Pajak ({order.taxRatePercent}%)</span>
                <span className="font-mono tabular-nums">{formatRupiah(order.taxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold text-[#0E1512] pt-1.5 border-t border-[#E0E8E3]">
              <span>Total</span>
              <span className="font-mono tabular-nums">{formatRupiah(order.total)}</span>
            </div>
          </div>

          <div className="py-3.5 border-b border-dashed border-[#DCE5DF] space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#52635B]">Metode Bayar</span>
              <span className="font-medium">{PAYMENT_METHOD_LABEL[order.paymentMethod]}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#52635B]">Status Pembayaran</span>
              <span className="font-semibold">{PAYMENT_STATUS_META[order.paymentStatus].label}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#52635B]">Status Pesanan</span>
              <span className="font-semibold">{ORDER_STATUS_META[order.orderStatus].label}</span>
            </div>
            {order.paymentMethod === 'tunai' && order.cashTendered !== undefined && (
              <>
                <div className="flex justify-between">
                  <span className="text-[#52635B]">Uang Diterima</span>
                  <span className="font-mono tabular-nums">{formatRupiah(order.cashTendered)}</span>
                </div>
                <div className="flex justify-between font-semibold text-[#0E1512]">
                  <span>Kembalian</span>
                  <span className="font-mono tabular-nums">{formatRupiah(order.changeAmount || 0)}</span>
                </div>
              </>
            )}
            {order.paymentReference && (
              <div className="flex justify-between gap-4">
                <span className="text-[#52635B]">Referensi</span>
                <span className="font-mono text-[11px] truncate">{order.paymentReference}</span>
              </div>
            )}
          </div>

          <p className="text-center text-xs text-[#52635B] pt-4 leading-relaxed">
            {business.receiptFooter || 'Terima kasih atas kunjungan Anda.'}
          </p>
        </div>

        <div className="no-print px-5 py-4 border-t border-[#E0E8E3] bg-[#F2F5F3] space-y-2.5">
          {notice && (
            <div
              className={`px-3 py-2 rounded-xl text-xs font-medium border ${
                notice.ok
                  ? 'bg-[#EAF4EF] border-[#C6E0D3] text-[#005A3B]'
                  : 'bg-[#FDECEC] border-[#F8CACA] text-[#B42318]'
              }`}
            >
              {notice.text}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {btState.supported && (
              <button
                type="button"
                disabled={printingBt}
                onClick={() => void handlePrintBluetooth()}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#00704A] text-white text-xs sm:text-sm font-bold hover:bg-[#005A3B] transition-colors disabled:opacity-60"
              >
                {printingBt ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Bluetooth className="w-4 h-4" />
                )}
                {btState.connected ? 'Cetak Bluetooth' : 'Sambung & Cetak BT'}
              </button>
            )}
            <button
              type="button"
              onClick={handlePrintBrowser}
              className={`flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors ${
                btState.supported
                  ? 'bg-white border border-[#DCE5DF] text-[#0E1512] hover:bg-[#EAF4EF]'
                  : 'bg-[#00704A] text-white hover:bg-[#005A3B]'
              }`}
            >
              <Printer className="w-4 h-4" />
              Cetak Browser
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[40px] px-4 rounded-xl border border-[#DCE5DF] bg-white text-[#52635B] text-xs font-semibold hover:text-[#0E1512] transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
