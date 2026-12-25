import { useMemo, useState } from 'react';
import { Banknote, CheckSquare, CreditCard, QrCode, Smartphone, X } from 'lucide-react';
import type { Business, Order, PaymentMethod } from '../../types/pos';
import { formatRupiah, PAYMENT_METHOD_LABEL } from '../../lib/constants';

interface PaymentModalProps {
  business: Business;
  title: string;
  orderNumber?: string;
  total: number;
  initialMethod?: PaymentMethod;
  onConfirm: (payload: {
    paymentMethod: PaymentMethod;
    cashTendered?: number;
    paymentReference?: string;
    completeOrder: boolean;
  }) => Promise<void>;
  onClose: () => void;
  existingOrder?: Order;
}

const METHOD_ICONS: Record<PaymentMethod, typeof Banknote> = {
  tunai: Banknote,
  qris: QrCode,
  transfer: CreditCard,
  ewallet: Smartphone,
};

export function PaymentModal({
  business,
  title,
  orderNumber,
  total,
  initialMethod,
  onConfirm,
  onClose,
}: PaymentModalProps) {
  const enabledMethods = useMemo<PaymentMethod[]>(() => {
    const list: PaymentMethod[] = [];
    if (business.paymentMethods.tunaiEnabled) list.push('tunai');
    if (business.paymentMethods.qrisEnabled) list.push('qris');
    if (business.paymentMethods.transferEnabled) list.push('transfer');
    if (business.paymentMethods.ewalletEnabled) list.push('ewallet');
    return list.length > 0 ? list : ['tunai'];
  }, [business]);

  const defaultMethod =
    initialMethod && enabledMethods.includes(initialMethod)
      ? initialMethod
      : enabledMethods[0];

  const [method, setMethod] = useState<PaymentMethod>(defaultMethod);
  const [cashInput, setCashInput] = useState<string>(String(Math.round(total)));
  const [reference, setReference] = useState('');
  const [fundsVerified, setFundsVerified] = useState(false);
  const [completeOrder, setCompleteOrder] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const cashTendered = Math.max(0, Math.round(Number(cashInput.replace(/[^0-9]/g, '')) || 0));
  const changeAmount = cashTendered - total;

  const quickCashOptions = useMemo(() => {
    const base = [total];
    for (const denom of [20000, 50000, 100000, 150000, 200000, 500000]) {
      if (denom >= total && !base.includes(denom)) base.push(denom);
    }
    return base.slice(0, 4);
  }, [total]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (method === 'tunai' && cashTendered < total) {
      setError('Nominal uang tunai kurang dari total tagihan.');
      return;
    }
    if (method !== 'tunai' && !fundsVerified) {
      setError('Centang konfirmasi bahwa dana non-tunai telah diterima.');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm({
        paymentMethod: method,
        cashTendered: method === 'tunai' ? cashTendered : undefined,
        paymentReference: method !== 'tunai' ? reference.trim() || undefined : undefined,
        completeOrder,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses pembayaran.');
      setSubmitting(false);
    }
  };

  const pm = business.paymentMethods;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1512]/65 backdrop-blur-xs p-4">
      <div className="bg-white border border-[#E0E8E3] rounded-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E0E8E3]">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#0E1512] leading-tight">
              {title}
            </h2>
            {orderNumber && (
              <p className="text-xs font-mono text-[#52635B] mt-0.5">{orderNumber}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pembayaran"
            className="min-w-[42px] min-h-[42px] rounded-xl flex items-center justify-center text-[#52635B] hover:bg-[#EAF4EF] hover:text-[#00704A]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="p-4 rounded-xl bg-[#0E1512] text-white flex items-center justify-between">
            <span className="text-sm text-white/70">Total Tagihan</span>
            <span className="font-mono text-2xl font-bold tabular-nums text-[#5BB893]">
              {formatRupiah(total)}
            </span>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-[#FDECEC] border border-[#F8CACA] text-[#B42318] text-xs">
              {error}
            </div>
          )}

          {/* Method Selector */}
          <div className="space-y-2">
            <span className="block text-xs font-medium text-[#52635B]">Metode Pembayaran</span>
            <div className="grid grid-cols-2 gap-2.5">
              {enabledMethods.map((m) => {
                const Icon = METHOD_ICONS[m];
                const active = method === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMethod(m);
                      setError('');
                      setFundsVerified(false);
                    }}
                    className={`min-h-[52px] px-4 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                      active
                        ? 'bg-[#00704A] text-white border-[#00704A]'
                        : 'bg-white text-[#0E1512] border-[#DCE5DF] hover:bg-[#EAF4EF]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${active ? 'text-white' : 'text-[#52635B]'}`} />
                    {PAYMENT_METHOD_LABEL[m]}
                  </button>
                );
              })}
            </div>
          </div>

          {method === 'tunai' ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="cash-input" className="block text-xs font-medium text-[#52635B] mb-1.5">
                  Uang Diterima (Rp)
                </label>
                <input
                  id="cash-input"
                  type="number"
                  min={0}
                  step={500}
                  value={cashInput}
                  onChange={(e) => setCashInput(e.target.value)}
                  className="w-full min-h-[52px] px-4 rounded-xl border border-[#DCE5DF] bg-white font-mono text-xl font-semibold tabular-nums text-[#0E1512] focus:border-[#00704A]"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {quickCashOptions.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setCashInput(String(amt))}
                    className={`min-h-[42px] px-2 rounded-lg border text-xs font-mono font-medium tabular-nums transition-colors ${
                      cashTendered === amt
                        ? 'bg-[#EAF4EF] border-[#00704A] text-[#00704A]'
                        : 'bg-white border-[#E0E8E3] text-[#52635B] hover:bg-[#F2F5F3]'
                    }`}
                  >
                    {amt === total ? 'Uang Pas' : formatRupiah(amt)}
                  </button>
                ))}
              </div>

              <div className="p-3.5 rounded-xl bg-[#F2F5F3] border border-[#E0E8E3] flex items-center justify-between">
                <span className="text-sm text-[#52635B]">Kembalian</span>
                <span
                  className={`font-mono text-lg font-bold tabular-nums ${
                    changeAmount < 0 ? 'text-[#B42318]' : 'text-[#0E1512]'
                  }`}
                >
                  {changeAmount < 0 ? `Kurang ${formatRupiah(Math.abs(changeAmount))}` : formatRupiah(changeAmount)}
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-[#F2F5F3] border border-[#E0E8E3] text-xs text-[#52635B] space-y-1">
                <p className="font-semibold text-[#0E1512]">
                  Instruksi {PAYMENT_METHOD_LABEL[method]}
                </p>
                {method === 'qris' && (
                  <p>{pm.qrisAccountInfo || 'Pastikan pembayaran QRIS sudah masuk ke rekening usaha.'}</p>
                )}
                {method === 'transfer' && (
                  <p>{pm.transferBankInfo || 'Cek mutasi rekening sebelum mengonfirmasi.'}</p>
                )}
                {method === 'ewallet' && (
                  <p>{pm.ewalletInfo || 'Cek notifikasi dompet digital sebelum mengonfirmasi.'}</p>
                )}
              </div>

              <div>
                <label htmlFor="pay-ref" className="block text-xs font-medium text-[#52635B] mb-1.5">
                  Nomor Referensi / Catatan Bukti (opsional)
                </label>
                <input
                  id="pay-ref"
                  type="text"
                  maxLength={100}
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Contoh: REF-88219 / nama pengirim"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm font-mono focus:border-[#00704A]"
                />
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-[#C6E0D3] bg-[#EAF4EF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={fundsVerified}
                  onChange={(e) => setFundsVerified(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#00704A]"
                />
                <span className="text-xs text-[#005A3B] leading-relaxed font-medium flex items-center gap-1.5">
                  <CheckSquare className="w-4 h-4 shrink-0" />
                  Saya memastikan dana {PAYMENT_METHOD_LABEL[method]} telah diterima.
                </span>
              </label>
            </div>
          )}

          <label className="flex items-center gap-2.5 text-sm text-[#52635B] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={completeOrder}
              onChange={(e) => setCompleteOrder(e.target.checked)}
              className="w-4 h-4 accent-[#00704A]"
            />
            <span>Sekaligus selesaikan pesanan &amp; kurangi stok produk</span>
          </label>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[50px] rounded-xl border border-[#DCE5DF] text-[#0E1512] text-sm font-medium hover:bg-[#F2F5F3]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 min-h-[50px] rounded-xl bg-[#00704A] text-white text-sm font-semibold hover:bg-[#005A3B] transition-colors disabled:opacity-60"
            >
              {submitting ? 'Menyimpan...' : 'Konfirmasi Lunas'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
