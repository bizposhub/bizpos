import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Clock,
  CreditCard,
  Loader2,
  ReceiptText,
  Send,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AppView, Business, Order, PaymentMethod, Product } from '../../types/pos';
import { formatRupiah, ORDER_TYPE_LABEL, PAYMENT_METHOD_LABEL, toDateKey } from '../../lib/constants';
import { auth } from '../../lib/firebase';

interface DashboardViewProps {
  business: Business;
  orders: Order[];
  products: Product[];
  onNavigate: (view: AppView) => void;
}

type RangeKey = 'today' | '7d' | '30d' | 'all';

interface AiInsightResult {
  headline: string;
  summary: string;
  highlights: { title: string; detail: string; priority: string }[];
  answer: string;
}

const RANGE_LABELS: Record<RangeKey, string> = {
  today: 'Hari Ini',
  '7d': '7 Hari',
  '30d': '30 Hari',
  all: 'Semua',
};

const PIPELINE_STAGES = [
  { key: 'baru', label: 'Baru', color: '#00704A' },
  { key: 'dikonfirmasi', label: 'Konfirmasi', color: '#0E1512' },
  { key: 'diproses', label: 'Proses', color: '#D97706' },
  { key: 'selesai', label: 'Selesai', color: '#16A34A' },
] as const;

const PIE_COLORS = ['#00704A', '#0E1512', '#5B9A7F', '#9BC5B2'];

export function DashboardView({ business, orders, products, onNavigate }: DashboardViewProps) {
  const [range, setRange] = useState<RangeKey>('7d');
  const [pulseActive, setPulseActive] = useState(false);
  const [pulseNotice, setPulseNotice] = useState('');

  const [aiQuestion, setAiQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiResult, setAiResult] = useState<AiInsightResult | null>(null);

  const prevOrderCountRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number>(0);

  const triggerOrderPulse = (message: string) => {
    setPulseActive(true);
    setPulseNotice(message);
    window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => {
      setPulseActive(false);
    }, 2600);
  };

  useEffect(() => {
    const newCount = orders.filter((o) => o.orderStatus === 'baru').length;
    if (prevOrderCountRef.current !== null && newCount > prevOrderCountRef.current) {
      triggerOrderPulse(`${newCount} pesanan baru masuk`);
    }
    prevOrderCountRef.current = newCount;
  }, [orders]);

  useEffect(() => {
    return () => window.clearTimeout(pulseTimerRef.current);
  }, []);

  const filteredPaid = useMemo(() => {
    const today = new Date();
    const todayKey = toDateKey(today);
    const cutoff = new Date(today);
    if (range === '7d') cutoff.setDate(today.getDate() - 6);
    if (range === '30d') cutoff.setDate(today.getDate() - 29);
    const cutoffKey = toDateKey(cutoff);

    return orders.filter((o) => {
      if (o.paymentStatus !== 'dibayar' || o.orderStatus === 'dibatalkan') return false;
      if (range === 'all') return true;
      if (range === 'today') return o.dateKey === todayKey;
      return o.dateKey >= cutoffKey && o.dateKey <= todayKey;
    });
  }, [orders, range]);

  const activeOrdersCount = useMemo(
    () =>
      orders.filter(
        (o) => o.orderStatus === 'baru' || o.orderStatus === 'dikonfirmasi' || o.orderStatus === 'diproses'
      ).length,
    [orders]
  );

  const unpaidCount = useMemo(
    () => orders.filter((o) => o.paymentStatus === 'belum_dibayar' && o.orderStatus !== 'dibatalkan').length,
    [orders]
  );

  const totalRevenue = filteredPaid.reduce((s, o) => s + o.total, 0);
  const txCount = filteredPaid.length;
  const avgOrder = txCount > 0 ? Math.round(totalRevenue / txCount) : 0;

  const topProducts = useMemo(() => {
    const map = new Map<string, { name: string; qty: number; revenue: number }>();
    for (const o of filteredPaid) {
      for (const it of o.items) {
        const cur = map.get(it.productId) || { name: it.name, qty: 0, revenue: 0 };
        cur.qty += it.qty;
        cur.revenue += it.lineTotal;
        map.set(it.productId, cur);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);
  }, [filteredPaid]);

  const methodBreakdown = useMemo(() => {
    const totals: Record<PaymentMethod, number> = {
      tunai: 0,
      qris: 0,
      transfer: 0,
      ewallet: 0,
    };
    for (const o of filteredPaid) {
      totals[o.paymentMethod] += o.total;
    }
    return (Object.keys(totals) as PaymentMethod[]).map((k, idx) => ({
      method: k,
      label: PAYMENT_METHOD_LABEL[k],
      amount: totals[k],
      pct: totalRevenue > 0 ? Math.round((totals[k] / totalRevenue) * 100) : 0,
      color: PIE_COLORS[idx % PIE_COLORS.length],
    }));
  }, [filteredPaid, totalRevenue]);

  const dailySeries = useMemo(() => {
    const days: { dateKey: string; label: string; amount: number; count: number }[] = [];
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dk = toDateKey(d);
      const label = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short' }).format(d);
      days.push({ dateKey: dk, label, amount: 0, count: 0 });
    }
    for (const o of orders) {
      if (o.paymentStatus !== 'dibayar' || o.orderStatus === 'dibatalkan') continue;
      const slot = days.find((d) => d.dateKey === o.dateKey);
      if (slot) {
        slot.amount += o.total;
        slot.count += 1;
      }
    }
    return days;
  }, [orders]);

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.isActive && p.stock <= p.lowStockThreshold),
    [products]
  );

  const nonZeroPie = methodBreakdown.filter((m) => m.amount > 0);

  const stageOrders = useMemo(() => {
    const grouped: Record<'baru' | 'dikonfirmasi' | 'diproses' | 'selesai', Order[]> = {
      baru: [],
      dikonfirmasi: [],
      diproses: [],
      selesai: [],
    };
    const sorted = [...orders]
      .filter((o) => o.orderStatus !== 'dibatalkan')
      .sort((a, b) => {
        const ta = a.updatedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0;
        const tb = b.updatedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
    for (const o of sorted) {
      if (o.orderStatus !== 'dibatalkan') {
        grouped[o.orderStatus].push(o);
      }
    }
    return grouped;
  }, [orders]);

  const runAiInsights = async (customQuestion?: string) => {
    setAiLoading(true);
    setAiError('');
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        throw new Error('Silakan masuk kembali untuk memuat ringkasan penjualan.');
      }
      const response = await fetch('/api/ai-insights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          businessName: business.name,
          businessCategory: business.category,
          rangeLabel: RANGE_LABELS[range],
          question: customQuestion || '',
          metrics: {
            totalRevenue,
            txCount,
            avgOrder,
            activeOrdersCount,
            unpaidCount,
            topProducts,
            paymentBreakdown: methodBreakdown.map(({ label, amount, pct }) => ({
              label,
              amount,
              pct,
            })),
            lowStock: lowStockProducts.slice(0, 6).map((p) => ({ name: p.name, stock: p.stock })),
            dailyRevenue: dailySeries.map(({ label, amount }) => ({ label, amount })),
          },
        }),
      });
      const data = (await response.json()) as AiInsightResult & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Gagal memuat ringkasan.');
      }
      setAiResult(data);
      if (customQuestion) setAiQuestion('');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gagal menghubungi layanan ringkasan.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleQuestionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuestion.trim() || aiLoading) return;
    void runAiInsights(aiQuestion.trim());
  };

  return (
    <div className="space-y-6 text-[#0E1512]">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#52635B] mb-1">
            {business.category} · Ringkasan penjualan
          </p>
          <h1 className="font-display text-3xl md:text-[2.1rem] font-extrabold tracking-tight text-[#0E1512]">
            {business.name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E0E8E3] rounded-2xl self-start max-w-full">
          {(['today', '7d', '30d', 'all'] as RangeKey[]).map((key) => {
            const active = range === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                className={`min-h-[34px] px-3 sm:px-4 rounded-xl text-xs font-bold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#00704A] text-white'
                    : 'text-[#52635B] hover:text-[#0E1512] hover:bg-[#F2F5F3]'
                }`}
              >
                {RANGE_LABELS[key]}
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div
          className={`ui-card p-5 flex flex-col justify-between gap-3 ${
            pulseActive ? 'pulse-ring-sun' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#52635B]">Total omzet</span>
            <span className="w-9 h-9 rounded-xl bg-[#EAF4EF] text-[#00704A] flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="font-mono text-xl md:text-2xl font-bold tabular-nums text-[#0E1512] truncate">
              {formatRupiah(totalRevenue)}
            </p>
            <p className="text-[11px] text-[#7A8B83] mt-1">Transaksi lunas</p>
          </div>
        </div>

        <div className="ui-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#52635B]">Transaksi</span>
            <span className="w-9 h-9 rounded-xl bg-[#0E1512] text-white flex items-center justify-center shrink-0">
              <ReceiptText className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="font-mono text-2xl font-bold tabular-nums text-[#0E1512]">{txCount}</p>
            <p className="text-[11px] text-[#7A8B83] mt-1">Rata-rata {formatRupiah(avgOrder)}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className={`text-left ui-card p-5 flex flex-col justify-between gap-3 hover:-translate-y-0.5 transition-transform ${
            pulseActive ? 'pulse-ring-sun' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-xs font-semibold text-[#52635B]">Pesanan berjalan</span>
            <span className="w-9 h-9 rounded-xl bg-[#E9F9F0] text-[#0E6B3A] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="font-mono text-2xl font-bold tabular-nums text-[#0E1512]">
              {activeOrdersCount}
            </p>
            <p className="text-[11px] font-bold text-[#00704A] mt-1 inline-flex items-center gap-1">
              Lihat antrean <ArrowRight className="w-3 h-3" />
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className={`text-left ui-card p-5 flex flex-col justify-between gap-3 hover:-translate-y-0.5 transition-transform ${
            pulseActive ? 'pulse-ring-coral' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-xs font-semibold text-[#52635B]">Belum dibayar</span>
            <span className="w-9 h-9 rounded-xl bg-[#FDECEC] text-[#B42318] flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="font-mono text-2xl font-bold tabular-nums text-[#B42318]">
              {unpaidCount}
            </p>
            <p className="text-[11px] text-[#7A8B83] mt-1">Menunggu kasir</p>
          </div>
        </button>
      </div>

      {/* Live Order Pipeline + AI Summary Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
        <section
          className={`min-w-0 lg:col-span-7 ui-card p-4 sm:p-5 md:p-6 flex flex-col gap-4 ${
            pulseActive ? 'pulse-ring-sun' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-[#0E1512]">Alur pesanan pelanggan</h2>
              <p className="text-xs text-[#7A8B83]">
                {pulseActive && pulseNotice
                  ? pulseNotice
                  : `${activeOrdersCount} pesanan berjalan dari data toko`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => triggerOrderPulse('Pratinjau tanda pesanan masuk')}
              className="ui-sun-btn min-h-[34px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Bell className="w-3.5 h-3.5" />
              Cek notifikasi
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-3 flex-1">
            {PIPELINE_STAGES.map((stage) => {
              const items = stageOrders[stage.key];
              return (
                <div
                  key={stage.key}
                  className="ui-card-soft p-3 flex flex-col gap-2.5 min-h-[210px]"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E0E8E3]">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0E1512]">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: stage.color }}
                      />
                      {stage.label}
                    </span>
                    <span className="font-mono text-xs font-bold text-[#0E1512] tabular-nums">
                      {items.length}
                    </span>
                  </div>

                  {items.length === 0 ? (
                    <p className="text-[11px] text-[#7A8B83] py-6 text-center">Kosong</p>
                  ) : (
                    <div className="space-y-2">
                      {items.slice(0, 4).map((o) => {
                        const displayName =
                          o.customerName?.trim() ||
                          (o.tableLabel ? `Meja ${o.tableLabel}` : ORDER_TYPE_LABEL[o.orderType]);
                        return (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => onNavigate('orders')}
                            className="w-full text-left rounded-xl bg-white hover:border-[#00704A] border border-[#E0E8E3] px-2.5 py-2 transition-colors space-y-1"
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-xs font-bold text-[#0E1512] truncate">
                                {displayName}
                              </span>
                              <span className="font-mono text-[10px] font-semibold text-[#52635B] shrink-0">
                                {o.itemCount}×
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-1.5 text-[10px]">
                              <span
                                className={`font-semibold ${
                                  o.paymentStatus === 'dibayar'
                                    ? 'text-[#00704A]'
                                    : 'text-[#B45309]'
                                }`}
                              >
                                {o.paymentStatus === 'dibayar' ? 'Lunas' : 'Belum bayar'}
                              </span>
                              <span className="font-mono font-semibold text-[#0E1512] tabular-nums">
                                {formatRupiah(o.total)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                      {items.length > 4 && (
                        <button
                          type="button"
                          onClick={() => onNavigate('orders')}
                          className="w-full text-center text-[11px] font-semibold text-[#52635B] hover:text-[#00704A] pt-0.5"
                        >
                          +{items.length - 4} lainnya
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#E6ECE8]">
            <span className="text-[11px] text-[#7A8B83]">
              Status pesanan terpisah dari status pembayaran
            </span>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-bold text-[#00704A] inline-flex items-center gap-1 whitespace-nowrap hover:text-[#005A3B] transition-colors"
            >
              Kelola antrean <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        <section
          className={`min-w-0 lg:col-span-5 ui-card p-4 sm:p-5 md:p-6 flex flex-col justify-between gap-4 ${
            pulseActive ? 'pulse-ring-coral' : ''
          }`}
        >
          <div className="space-y-3 flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-[#0E1512]">Ringkasan penjualan</h2>
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void runAiInsights()}
                className="ui-coral-btn min-h-[36px] px-4 rounded-xl text-xs font-bold disabled:opacity-60 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                {aiResult ? 'Perbarui' : 'Buat ringkasan'}
              </button>
            </div>

            {aiError && (
              <div className="p-3 rounded-xl bg-[#FDECEC] border border-[#F8CACA] text-[#B42318] text-xs leading-relaxed">
                {aiError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {aiLoading && !aiResult ? (
                <div className="py-10 text-center text-xs text-[#52635B]">
                  Menyusun ringkasan dari data toko...
                </div>
              ) : aiResult ? (
                <div className="space-y-3">
                  <div>
                    <p className="text-sm font-bold text-[#0E1512] leading-snug">
                      {aiResult.headline}
                    </p>
                    <p className="text-xs text-[#52635B] leading-relaxed mt-1">
                      {aiResult.summary}
                    </p>
                  </div>

                  <div className="divide-y divide-[#E6ECE8] border-t border-b border-[#E6ECE8]">
                    {aiResult.highlights.map((h, i) => (
                      <div key={i} className="py-2.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-[#0E1512]">{h.title}</span>
                          <span
                            className={`text-[11px] font-semibold capitalize shrink-0 ${
                              h.priority === 'tinggi'
                                ? 'text-[#B42318]'
                                : h.priority === 'sedang'
                                  ? 'text-[#B45309]'
                                  : 'text-[#00704A]'
                            }`}
                          >
                            {h.priority}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#52635B] leading-relaxed">{h.detail}</p>
                      </div>
                    ))}
                  </div>

                  {aiResult.answer && (
                    <div className="p-3.5 rounded-xl bg-[#EAF4EF] border border-[#C6E0D3] text-xs text-[#0E1512] leading-relaxed">
                      {aiResult.answer}
                    </div>
                  )}
                </div>
              ) : (
                <div className="py-10 text-center space-y-1.5">
                  <p className="text-sm font-semibold text-[#0E1512]">
                    Belum ada ringkasan untuk periode ini.
                  </p>
                  <p className="text-xs text-[#7A8B83]">
                    Tekan Buat ringkasan atau tulis pertanyaan di bawah.
                  </p>
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleQuestionSubmit} className="flex gap-2 pt-3 border-t border-[#E6ECE8]">
            <input
              type="text"
              value={aiQuestion}
              onChange={(e) => setAiQuestion(e.target.value)}
              placeholder="Tulis pertanyaan soal penjualan atau stok"
              className="flex-1 min-h-[42px] px-4 rounded-xl bg-[#F2F5F3] border border-[#DCE5DF] text-xs text-[#0E1512] placeholder:text-[#7A8B83] focus:border-[#00704A]"
            />
            <button
              type="submit"
              disabled={aiLoading || !aiQuestion.trim()}
              aria-label="Kirim pertanyaan"
              className="ui-sun-btn min-h-[42px] min-w-[42px] rounded-xl disabled:opacity-45 inline-flex items-center justify-center shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>
      </div>

      {/* Analytics Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6">
        <section className="min-w-0 lg:col-span-8 ui-card p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-[#0E1512]">Omzet 7 hari terakhir</h2>
              <p className="text-xs text-[#7A8B83]">Hanya transaksi lunas</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-bold text-[#00704A] inline-flex items-center gap-1 whitespace-nowrap hover:text-[#005A3B] transition-colors"
            >
              Laporan lengkap <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="dashRevenueEmeraldGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00704A" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#00704A" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E0E8E3" vertical={false} />
                <XAxis dataKey="label" stroke="#7A8B83" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis
                  stroke="#7A8B83"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}rb` : String(v))}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0E1512',
                    borderColor: '#0E1512',
                    borderRadius: '12px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                    boxShadow: '0 10px 24px -10px rgba(14,21,18,0.35)',
                  }}
                  itemStyle={{ color: '#FFFFFF' }}
                  labelStyle={{ color: '#9BC5B2' }}
                  formatter={(value: unknown) => [formatRupiah(Number(value)), 'Omzet']}
                />
                <Area
                  type="monotone"
                  dataKey="amount"
                  stroke="#00704A"
                  strokeWidth={2.5}
                  fill="url(#dashRevenueEmeraldGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="min-w-0 lg:col-span-4 ui-card p-4 sm:p-6 space-y-4">
          <h2 className="text-base font-extrabold text-[#0E1512]">Komposisi pembayaran</h2>
          {nonZeroPie.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-[#7A8B83] text-center px-4">
              Belum ada transaksi lunas pada rentang waktu ini.
            </div>
          ) : (
            <div className="h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={nonZeroPie}
                    dataKey="amount"
                    nameKey="label"
                    innerRadius={52}
                    outerRadius={76}
                    paddingAngle={4}
                    stroke="none"
                  >
                    {nonZeroPie.map((entry) => (
                      <Cell key={entry.method} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0E1512',
                      borderColor: '#0E1512',
                      borderRadius: '12px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                      boxShadow: '0 10px 24px -10px rgba(14,21,18,0.35)',
                    }}
                    itemStyle={{ color: '#FFFFFF' }}
                    labelStyle={{ color: '#9BC5B2' }}
                    formatter={(val: unknown) => [formatRupiah(Number(val)), 'Nominal']}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="space-y-2">
            {methodBreakdown.map((m) => (
              <div key={m.method} className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 text-[#52635B] font-medium">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: m.color }}
                  />
                  {m.label}
                </span>
                <span className="font-mono font-semibold tabular-nums text-[#0E1512]">
                  {formatRupiah(m.amount)} ({m.pct}%)
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Bottom Row: Top Products Chart + Low Stock Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6">
        <section className="min-w-0 lg:col-span-7 ui-card p-4 sm:p-6 space-y-4">
          <h2 className="text-base font-extrabold text-[#0E1512]">Produk terlaris</h2>
          {topProducts.length === 0 ? (
            <p className="text-sm text-[#7A8B83] py-8 text-center">
              Belum ada data penjualan produk pada rentang waktu ini.
            </p>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topProducts}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E0E8E3" horizontal={false} />
                  <XAxis type="number" stroke="#7A8B83" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={120}
                    stroke="#0E1512"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0E1512',
                      borderColor: '#0E1512',
                      borderRadius: '12px',
                      color: '#FFFFFF',
                      fontSize: '12px',
                      boxShadow: '0 10px 24px -10px rgba(14,21,18,0.35)',
                    }}
                    itemStyle={{ color: '#FFFFFF' }}
                    labelStyle={{ color: '#9BC5B2' }}
                    formatter={(val: unknown) => [`${val} terjual`, 'Jumlah']}
                  />
                  <Bar dataKey="qty" fill="#00704A" radius={[0, 8, 8, 0]} barSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="min-w-0 lg:col-span-5 ui-card p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#0E1512]">Stok menipis atau habis</h2>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-xs font-bold text-[#B42318] hover:underline"
            >
              Kelola stok
            </button>
          </div>
          {lowStockProducts.length === 0 ? (
            <p className="text-sm text-[#7A8B83] py-8 text-center">
              Semua stok produk berada di atas batas minimum.
            </p>
          ) : (
            <div className="divide-y divide-[#E6ECE8]">
              {lowStockProducts.slice(0, 5).map((p) => (
                <div key={p.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-[#B42318] shrink-0" />
                    <span className="truncate font-semibold text-[#0E1512]">{p.name}</span>
                  </div>
                  <span
                    className={`font-mono text-xs font-bold tabular-nums shrink-0 ${
                      p.stock <= 0 ? 'text-[#B42318]' : 'text-[#B45309]'
                    }`}
                  >
                    {p.stock <= 0 ? 'Habis' : `Sisa ${p.stock}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
