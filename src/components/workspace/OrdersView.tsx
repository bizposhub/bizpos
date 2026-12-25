import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChefHat,
  Printer,
  RotateCcw,
  Search,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { Business, MemberRole, Order, OrderStatus, Product } from '../../types/pos';
import {
  formatDateTimeId,
  formatRupiah,
  ORDER_STATUS_META,
  ORDER_TYPE_LABEL,
  PAYMENT_METHOD_LABEL,
} from '../../lib/constants';
import {
  cancelOrder,
  confirmOrderPayment,
  deductIngredientsForOrder,
  refundOrderPayment,
  updateOrderStatus,
} from '../../lib/db';
import { parseUserFriendlyError } from '../../lib/firebase';
import { loadPrinterSettings, printOrderReceipt } from '../../lib/printer';
import { OrderStatusText, PaymentStatusText } from '../ui/StatusBadges';
import { ReceiptModal } from '../ui/ReceiptModal';
import { PaymentModal } from './PaymentModal';

interface OrdersViewProps {
  business: Business;
  orders: Order[];
  products: Product[];
  role: MemberRole;
  actorUid: string;
  actorName: string;
  onRefreshProducts: () => void;
  onRefreshIngredients: () => void;
}

const FILTER_OPTIONS: { value: 'all' | OrderStatus; label: string }[] = [
  { value: 'all', label: 'Semua' },
  { value: 'baru', label: 'Baru' },
  { value: 'dikonfirmasi', label: 'Dikonfirmasi' },
  { value: 'diproses', label: 'Diproses' },
  { value: 'selesai', label: 'Selesai' },
  { value: 'dibatalkan', label: 'Dibatalkan' },
];

export function OrdersView({
  business,
  orders,
  products,
  role,
  actorUid,
  actorName,
  onRefreshProducts,
  onRefreshIngredients,
}: OrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [payOrder, setPayOrder] = useState<Order | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [receiptPrintNotice, setReceiptPrintNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [restoreStock, setRestoreStock] = useState(true);
  const [refundTarget, setRefundTarget] = useState<Order | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const canProcessPayment = role === 'owner' || role === 'kasir';
  const canCancel = role === 'owner' || (role === 'kasir' && business.allowCashierCancel);
  const canRefund = role === 'owner';

  const productPriceMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) map.set(p.id, p.price);
    return map;
  }, [products]);

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orders.filter((o) => {
      const statusOk = statusFilter === 'all' || o.orderStatus === statusFilter;
      const textOk =
        !q ||
        o.orderNumber.toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.tableLabel || '').toLowerCase().includes(q) ||
        o.items.some((it) => it.name.toLowerCase().includes(q));
      return statusOk && textOk;
    });
  }, [orders, statusFilter, searchQuery]);

  const hasPriceMismatch = (order: Order): boolean => {
    if (order.source !== 'qr_catalog' || order.orderStatus === 'selesai' || order.orderStatus === 'dibatalkan') {
      return false;
    }
    return order.items.some((it) => {
      const current = productPriceMap.get(it.productId);
      return current !== undefined && Math.round(current) !== Math.round(it.unitPrice);
    });
  };

  const handleAdvanceStatus = async (order: Order, nextStatus: Exclude<OrderStatus, 'dibatalkan'>) => {
    setErrorMsg('');
    setBusyId(order.id);
    try {
      await updateOrderStatus({
        businessId: business.id,
        order,
        nextStatus,
        actorUid,
        actorName,
        deductStockIfCompleting: canProcessPayment && nextStatus === 'selesai',
      });
      if (nextStatus === 'selesai') {
        if (canProcessPayment && !order.stockDeducted) {
          const deducted = await deductIngredientsForOrder({
            businessId: business.id,
            orderId: order.id,
            orderNumber: order.orderNumber,
            items: order.items,
            products,
            actorUid,
            actorName,
          });
          if (deducted > 0) onRefreshIngredients();
        }
        onRefreshProducts();
      }
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Gagal memperbarui status pesanan.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || !cancelReason.trim()) return;
    setErrorMsg('');
    setBusyId(cancelTarget.id);
    try {
      await cancelOrder({
        businessId: business.id,
        order: cancelTarget,
        reason: cancelReason.trim(),
        restoreStock,
        actorUid,
        actorName,
      });
      if (restoreStock && cancelTarget.stockDeducted) onRefreshProducts();
      setCancelTarget(null);
      setCancelReason('');
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Gagal membatalkan pesanan.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundTarget || !refundReason.trim()) return;
    setErrorMsg('');
    setBusyId(refundTarget.id);
    try {
      await refundOrderPayment({
        businessId: business.id,
        order: refundTarget,
        reason: refundReason.trim(),
        actorUid,
      });
      setRefundTarget(null);
      setRefundReason('');
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Gagal mencatat pengembalian dana.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#0E1512]">
            Antrean &amp; Daftar Pesanan
          </h1>
          <p className="text-sm text-[#52635B]">
            Status pesanan dan pembayaran dipisah supaya lebih gampang dicek saat ramai.
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-[#7A8B83] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari no. pesanan, meja, menu..."
            className="w-full min-h-[42px] pl-10 pr-4 rounded-xl border border-[#DCE5DF] bg-white text-sm text-[#0E1512] focus:border-[#00704A]"
          />
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-[#FDECEC] border border-[#F8CACA] text-[#B42318] text-sm">
          {errorMsg}
        </div>
      )}

      {/* Filter Segmented Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {FILTER_OPTIONS.map((opt) => {
          const count =
            opt.value === 'all'
              ? orders.length
              : orders.filter((o) => o.orderStatus === opt.value).length;
          const active = statusFilter === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setStatusFilter(opt.value)}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-2 transition-colors ${
                active
                  ? 'bg-[#00704A] text-white'
                  : 'bg-white border border-[#E0E8E3] text-[#52635B] hover:bg-[#EAF4EF] hover:text-[#00704A]'
              }`}
            >
              <span>{opt.label}</span>
              <span className={`font-mono tabular-nums ${active ? 'text-white/80' : 'text-[#7A8B83]'}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <div className="bg-white border border-[#E0E8E3] rounded-2xl p-12 text-center">
          <p className="text-sm text-[#52635B]">
            Belum ada pesanan pada filter {statusFilter === 'all' ? 'ini' : ORDER_STATUS_META[statusFilter].label}.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredOrders.map((order) => {
            const createdDate = order.createdAt ? order.createdAt.toDate() : null;
            const mismatch = hasPriceMismatch(order);
            const isBusy = busyId === order.id;

            return (
              <article
                key={order.id}
                className="bg-white border border-[#E0E8E3] rounded-2xl p-5 flex flex-col gap-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-base font-bold text-[#0E1512] tabular-nums">
                        {order.orderNumber}
                      </span>
                      <span className="text-xs text-[#52635B]">
                        {order.source === 'qr_catalog' ? 'QR Katalog' : 'Kasir Langsung'}
                        {' · '}
                        {ORDER_TYPE_LABEL[order.orderType]}
                        {order.tableLabel ? ` · ${order.tableLabel}` : ''}
                      </span>
                    </div>
                    <p className="text-xs text-[#7A8B83] mt-1">
                      {formatDateTimeId(createdDate)}
                      {order.customerName ? ` · ${order.customerName}` : ''}
                    </p>
                  </div>

                  {/* Separate Order Status & Payment Status */}
                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-[#7A8B83]">Pesanan:</span>
                      <OrderStatusText status={order.orderStatus} />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-[#7A8B83]">Bayar:</span>
                      <PaymentStatusText status={order.paymentStatus} />
                    </div>
                  </div>
                </div>

                {mismatch && (
                  <div className="p-2.5 rounded-xl bg-[#FEF3C7] border border-[#FDE68A] text-xs text-[#92400E] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Harga katalog berubah sejak pesanan dibuat. Periksa ulang sebelum konfirmasi bayar.
                  </div>
                )}

                <div className="bg-[#F2F5F3] border border-[#E0E8E3] rounded-xl p-3.5 space-y-2">
                  {order.items.map((it, idx) => (
                    <div key={`${it.productId}-${idx}`} className="flex justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-[#00704A] mr-1.5">
                          {it.qty}x
                        </span>
                        <span className="font-medium text-[#0E1512]">{it.name}</span>
                        {it.note && (
                          <p className="text-[11px] text-[#00704A] italic pl-5 mt-0.5">
                            {it.note}
                          </p>
                        )}
                      </div>
                      <span className="font-mono tabular-nums text-[#52635B] shrink-0">
                        {formatRupiah(it.lineTotal)}
                      </span>
                    </div>
                  ))}
                  {order.orderNote && (
                    <p className="text-[11px] text-[#52635B] pt-2 border-t border-[#DCE5DF]">
                      Catatan: {order.orderNote}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-sm pt-1">
                  <div className="text-xs text-[#52635B]">
                    Metode: <span className="font-medium text-[#0E1512]">{PAYMENT_METHOD_LABEL[order.paymentMethod]}</span>
                    {order.stockDeducted && ' · Stok terpotong'}
                    {order.stockRestored && ' · Stok dikembalikan'}
                  </div>
                  <span className="font-mono text-lg font-bold text-[#0E1512] tabular-nums">
                    {formatRupiah(order.total)}
                  </span>
                </div>

                {order.cancelReason && (
                  <p className="text-xs text-[#B42318] bg-[#FDECEC] rounded-lg px-3 py-2">
                    Alasan batal: {order.cancelReason}
                  </p>
                )}
                {order.refundReason && (
                  <p className="text-xs text-[#6E2C2C] bg-[#F3EEEE] rounded-lg px-3 py-2">
                    Alasan refund: {order.refundReason}
                  </p>
                )}

                {/* Action Bar */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E6ECE8]">
                  {order.orderStatus === 'baru' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAdvanceStatus(order, 'dikonfirmasi')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#EAF4EF] text-[#00704A] border border-[#C6E0D3] text-xs font-semibold hover:bg-[#D7EBE2] disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Konfirmasi
                    </button>
                  )}

                  {(order.orderStatus === 'baru' || order.orderStatus === 'dikonfirmasi') && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAdvanceStatus(order, 'diproses')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] text-xs font-semibold hover:bg-[#FDE68A] disabled:opacity-50"
                    >
                      <ChefHat className="w-3.5 h-3.5" />
                      Proses
                    </button>
                  )}

                  {canProcessPayment &&
                    order.paymentStatus === 'belum_dibayar' &&
                    order.orderStatus !== 'dibatalkan' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setPayOrder(order)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#00704A] text-white text-xs font-semibold hover:bg-[#005A3B] disabled:opacity-50"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        Terima Bayar
                      </button>
                    )}

                  {(order.orderStatus === 'dikonfirmasi' || order.orderStatus === 'diproses') && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAdvanceStatus(order, 'selesai')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[#00704A] text-[#00704A] text-xs font-semibold hover:bg-[#EAF4EF] disabled:opacity-50"
                    >
                      Selesaikan
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setReceiptOrder(order)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[#DCE5DF] text-[#0E1512] text-xs font-medium hover:bg-[#F2F5F3]"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Struk
                  </button>

                  {canCancel && order.orderStatus !== 'dibatalkan' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setCancelTarget(order);
                        setRestoreStock(order.stockDeducted);
                        setCancelReason('');
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl text-[#B42318] text-xs font-medium hover:bg-[#FDECEC] ml-auto"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Batalkan
                    </button>
                  )}

                  {canRefund && order.paymentStatus === 'dibayar' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setRefundTarget(order);
                        setRefundReason('');
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl text-[#6E2C2C] text-xs font-medium hover:bg-[#F3EEEE]"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Refund
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Payment Modal */}
      {payOrder && (
        <PaymentModal
          business={business}
          title="Konfirmasi Pembayaran"
          orderNumber={payOrder.orderNumber}
          total={payOrder.total}
          initialMethod={payOrder.paymentMethod}
          existingOrder={payOrder}
          onClose={() => setPayOrder(null)}
          onConfirm={async ({ paymentMethod, cashTendered, paymentReference, completeOrder }) => {
            await confirmOrderPayment({
              businessId: business.id,
              order: payOrder,
              paymentMethod,
              cashTendered,
              paymentReference,
              completeOrder,
              actorUid,
              actorName,
            });
            if (completeOrder) {
              if (!payOrder.stockDeducted) {
                const deducted = await deductIngredientsForOrder({
                  businessId: business.id,
                  orderId: payOrder.id,
                  orderNumber: payOrder.orderNumber,
                  items: payOrder.items,
                  products,
                  actorUid,
                  actorName,
                });
                if (deducted > 0) onRefreshIngredients();
              }
              onRefreshProducts();
            }
            const updated: Order = {
              ...payOrder,
              paymentStatus: 'dibayar',
              paymentMethod,
              cashTendered,
              changeAmount: paymentMethod === 'tunai' && cashTendered ? cashTendered - payOrder.total : undefined,
              paymentReference,
              paymentConfirmedName: actorName,
              orderStatus: completeOrder ? 'selesai' : payOrder.orderStatus === 'baru' ? 'dikonfirmasi' : payOrder.orderStatus,
            };
            setPayOrder(null);
            const printerSettings = loadPrinterSettings(business.id);
            if (printerSettings.autoPrint) {
              const printRes = await printOrderReceipt(business, updated, printerSettings);
              setReceiptPrintNotice({ ok: printRes.ok, text: printRes.message });
            } else {
              setReceiptPrintNotice(null);
            }
            setReceiptOrder(updated);
          }}
        />
      )}

      {/* Receipt Modal */}
      {receiptOrder && (
        <ReceiptModal
          business={business}
          order={receiptOrder}
          initialPrintNotice={receiptPrintNotice}
          onClose={() => {
            setReceiptOrder(null);
            setReceiptPrintNotice(null);
          }}
        />
      )}

      {/* Cancel Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1512]/65 backdrop-blur-xs p-4">
          <form
            onSubmit={handleConfirmCancel}
            className="bg-white border border-[#E0E8E3] rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl"
          >
            <h2 className="font-display text-2xl font-bold text-[#B42318]">
              Batalkan Pesanan {cancelTarget.orderNumber}
            </h2>
            <p className="text-xs text-[#52635B]">
              Pembatalan dicatat atas nama Anda dan tidak dapat dikembalikan ke status aktif.
            </p>
            <div>
              <label htmlFor="cancel-reason" className="block text-xs font-medium text-[#52635B] mb-1.5">
                Alasan Pembatalan *
              </label>
              <textarea
                id="cancel-reason"
                required
                maxLength={240}
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Mis: Pelanggan membatalkan / bahan habis"
                className="w-full p-3 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
              />
            </div>
            {cancelTarget.stockDeducted && (
              <label className="flex items-center gap-2.5 text-sm text-[#52635B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={restoreStock}
                  onChange={(e) => setRestoreStock(e.target.checked)}
                  className="w-4 h-4 accent-[#00704A]"
                />
                <span>Kembalikan stok produk yang sudah terpotong</span>
              </label>
            )}
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#DCE5DF] text-sm font-medium text-[#0E1512]"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={busyId === cancelTarget.id}
                className="flex-1 min-h-[44px] rounded-xl bg-[#B42318] text-white text-sm font-semibold hover:bg-[#912018]"
              >
                Ya, Batalkan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Refund Modal (Owner Only) */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1512]/65 backdrop-blur-xs p-4">
          <form
            onSubmit={handleConfirmRefund}
            className="bg-white border border-[#E0E8E3] rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl"
          >
            <h2 className="font-display text-2xl font-bold text-[#0E1512]">
              Catat Pengembalian Dana
            </h2>
            <p className="text-xs text-[#52635B]">
              Pesanan <span className="font-mono font-semibold">{refundTarget.orderNumber}</span> sebesar{' '}
              <span className="font-mono font-semibold">{formatRupiah(refundTarget.total)}</span> akan ditandai berstatus <strong>Dikembalikan</strong>.
            </p>
            <div>
              <label htmlFor="refund-reason" className="block text-xs font-medium text-[#52635B] mb-1.5">
                Alasan Pengembalian Dana *
              </label>
              <textarea
                id="refund-reason"
                required
                maxLength={240}
                rows={3}
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Mis: Dana dikembalikan tunai kepada pelanggan"
                className="w-full p-3 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
              />
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#DCE5DF] text-sm font-medium text-[#0E1512]"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={busyId === refundTarget.id}
                className="flex-1 min-h-[44px] rounded-xl bg-[#0E1512] text-white text-sm font-semibold hover:bg-[#1D2B25]"
              >
                Simpan Refund
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
