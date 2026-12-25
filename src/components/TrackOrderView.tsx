import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Clock, RefreshCw } from 'lucide-react';
import { subscribePublicOrder } from '../lib/db';
import {
  formatDateTimeId,
  formatRupiah,
  ORDER_STATUS_META,
  ORDER_TYPE_LABEL,
  PAYMENT_METHOD_LABEL,
} from '../lib/constants';
import type { PublicOrderStatus } from '../types/pos';
import { OrderStatusText, PaymentStatusText } from './ui/StatusBadges';

interface TrackOrderViewProps {
  trackingCode: string;
  onBackCatalog: (slug: string) => void;
  onBackHome: () => void;
}

const STEPS: { key: PublicOrderStatus['orderStatus']; label: string; desc: string }[] = [
  { key: 'baru', label: 'Diterima', desc: 'Pesanan masuk ke antrean toko' },
  { key: 'dikonfirmasi', label: 'Dikonfirmasi', desc: 'Kasir telah mencatat pesanan Anda' },
  { key: 'diproses', label: 'Diproses', desc: 'Menu sedang disiapkan' },
  { key: 'selesai', label: 'Selesai', desc: 'Pesanan siap disajikan atau diambil' },
];

export function TrackOrderView({
  trackingCode,
  onBackCatalog,
  onBackHome,
}: TrackOrderViewProps) {
  const [order, setOrder] = useState<PublicOrderStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    setLoading(true);
    setLoadError(false);
    const unsub = subscribePublicOrder(
      trackingCode,
      (data) => {
        setOrder(data);
        setLoadError(false);
        setLoading(false);
      },
      () => {
        setOrder(null);
        setLoadError(true);
        setLoading(false);
      }
    );
    return unsub;
  }, [trackingCode, retryTick]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F2F5F3] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin text-[#00704A] mx-auto" />
          <p className="text-sm font-medium text-[#52635B]">Memuat status pesanan...</p>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#F2F5F3] flex items-center justify-center p-6">
        <div className="max-w-md w-full ui-card p-8 text-center space-y-4">
          <h1 className="font-display text-2xl font-extrabold text-[#0E1512]">
            Belum bisa memuat status
          </h1>
          <p className="text-sm text-[#52635B]">
            Koneksi sedang terganggu. Periksa jaringan internet lalu coba lagi.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            <button
              type="button"
              onClick={() => setRetryTick((t) => t + 1)}
              className="ui-sun-btn min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold"
            >
              <RefreshCw className="w-4 h-4" />
              Coba lagi
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-white border border-[#DCE5DF] text-sm font-bold text-[#0E1512]"
            >
              Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-[#F2F5F3] flex items-center justify-center p-6">
        <div className="max-w-md w-full ui-card p-8 text-center">
          <h1 className="font-display text-2xl font-extrabold text-[#0E1512] mb-2">
            Pesanan tidak ditemukan
          </h1>
          <p className="text-sm text-[#52635B] mb-6">
            Pastikan kode lacak <span className="font-mono font-bold text-[#0E1512]">{trackingCode}</span> sudah benar.
          </p>
          <button
            type="button"
            onClick={onBackHome}
            className="ui-coral-btn min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Beranda
          </button>
        </div>
      </div>
    );
  }

  const currentStep = ORDER_STATUS_META[order.orderStatus].step;
  const isCancelled = order.orderStatus === 'dibatalkan';
  const createdDate = order.createdAt ? order.createdAt.toDate() : null;
  const progressPct = isCancelled ? 0 : Math.min(100, Math.round((currentStep / 4) * 100));
  const ringRadius = 40;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressPct / 100);

  return (
    <div className="min-h-screen bg-[#F2F5F3] text-[#0E1512]">
      <header className="bg-white border-b border-[#E0E8E3]">
        <div className="max-w-2xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onBackCatalog(order.businessSlug)}
            aria-label="Kembali ke Menu"
            className="w-9 h-9 rounded-lg bg-[#00704A] text-white flex items-center justify-center hover:bg-[#005A3B] shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="font-display text-base font-extrabold truncate text-[#0E1512]">{order.businessName}</span>
          <span className="w-9 shrink-0" aria-hidden="true" />
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-5 py-8 space-y-6">
        <section className="ui-card p-6 md:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-5">
            <div className="text-center sm:text-left space-y-1">
              <p className="text-xs font-bold text-[#7A8B83]">Nomor Pesanan</p>
              <h1 className="font-mono text-3xl font-extrabold text-[#0E1512] tabular-nums tracking-tight">
                {order.orderNumber}
              </h1>
              <p className="text-xs text-[#52635B]">
                Kode Lacak: <span className="font-mono font-bold text-[#00704A]">{order.trackingCode}</span> · {formatDateTimeId(createdDate)}
              </p>
            </div>

            {/* Circular Progress Ring */}
            <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
              <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r={ringRadius}
                  fill="none"
                  stroke="#E6ECE8"
                  strokeWidth="8"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={ringRadius}
                  fill="none"
                  stroke={isCancelled ? '#B42318' : '#00704A'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                {isCancelled ? (
                  <Clock className="w-6 h-6 text-[#B42318]" />
                ) : (
                  <>
                    <span className="font-mono text-lg font-extrabold text-[#0E1512] tabular-nums leading-none">
                      {progressPct}%
                    </span>
                    <span className="text-[10px] font-semibold text-[#7A8B83] mt-0.5">
                      Tahap {currentStep}/4
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="ui-card-soft p-3.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#52635B]">Status Pesanan</span>
              <OrderStatusText status={order.orderStatus} />
            </div>
            <div className="ui-card-soft p-3.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#52635B]">Status Pembayaran</span>
              <PaymentStatusText status={order.paymentStatus} />
            </div>
          </div>

          {/* Vertical dashed timeline */}
          {!isCancelled && (
            <div className="pt-2 pl-2">
              <ol className="relative space-y-5">
                {STEPS.map((st, idx) => {
                  const done = currentStep >= idx + 1;
                  const isCurrent = currentStep === idx + 1;
                  const isLast = idx === STEPS.length - 1;
                  return (
                    <li key={st.key} className="relative flex items-start gap-4">
                      {!isLast && (
                        <span
                          aria-hidden="true"
                          className={`absolute left-[13px] top-7 bottom-[-20px] border-l-2 border-dashed ${
                            currentStep > idx + 1 ? 'border-[#00704A]' : 'border-[#D4DDD8]'
                          }`}
                        />
                      )}
                      <span
                        className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                          done
                            ? isCurrent
                              ? 'bg-[#0E1512] text-white'
                              : 'bg-[#00704A] text-white'
                            : 'bg-[#E6ECE8] text-[#7A8B83]'
                        }`}
                      >
                        {done ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <span className="text-[11px] font-bold">{idx + 1}</span>}
                      </span>
                      <div className="pt-0.5">
                        <p className={`text-sm font-bold leading-none ${done ? 'text-[#0E1512]' : 'text-[#7A8B83]'}`}>
                          {st.label}
                        </p>
                        <p className="text-xs text-[#52635B] mt-1">{st.desc}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}
        </section>

        <section className="ui-card p-6 space-y-4">
          <h2 className="font-extrabold text-base text-[#0E1512]">Ringkasan Pesanan</h2>
          <div className="ui-card-soft text-sm text-[#52635B] leading-relaxed p-4">
            {order.itemSummary}
          </div>

          <div className="space-y-2 text-sm border-t border-[#E6ECE8] pt-4">
            <div className="flex justify-between">
              <span className="text-[#52635B]">Layanan</span>
              <span className="font-semibold text-[#0E1512]">
                {ORDER_TYPE_LABEL[order.orderType]}
                {order.tableLabel ? ` · ${order.tableLabel}` : ''}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#52635B]">Metode Bayar</span>
              <span className="font-semibold text-[#0E1512]">{PAYMENT_METHOD_LABEL[order.paymentMethod]}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#52635B]">Subtotal ({order.itemCount} item)</span>
              <span className="font-mono font-semibold tabular-nums">{formatRupiah(order.subtotal)}</span>
            </div>
            {order.taxAmount > 0 && (
              <div className="flex justify-between">
                <span className="text-[#52635B]">Pajak</span>
                <span className="font-mono font-semibold tabular-nums">{formatRupiah(order.taxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-extrabold text-[#0E1512] pt-2 border-t border-[#E6ECE8]">
              <span>Total Tagihan</span>
              <span className="font-mono tabular-nums text-[#00704A]">{formatRupiah(order.total)}</span>
            </div>
          </div>

          {order.paymentStatus === 'belum_dibayar' && !isCancelled && (
            <p className="text-xs text-[#0E1512] bg-[#EAF4EF] border border-[#C6E0D3] rounded-2xl p-3.5 leading-relaxed">
              Pembayaran Anda belum dikonfirmasi. Silakan selesaikan pembayaran di kasir dengan menyebutkan nomor pesanan <strong>{order.orderNumber}</strong>.
            </p>
          )}
        </section>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => onBackCatalog(order.businessSlug)}
            className="ui-coral-btn min-h-[48px] px-7 rounded-xl text-sm font-bold"
          >
            Pesan Menu Lainnya
          </button>
        </div>
      </main>
    </div>
  );
}
