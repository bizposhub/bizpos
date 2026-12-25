import { useMemo, useState } from 'react';
import { CalendarDays, Download } from 'lucide-react';
import type { Business, Order, PaymentMethod, PaymentStatus } from '../../types/pos';
import {
  formatDateTimeId,
  formatRupiah,
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
  toDateKey,
} from '../../lib/constants';
import { OrderStatusText, PaymentStatusText } from '../ui/StatusBadges';

interface ReportsViewProps {
  business: Business;
  orders: Order[];
}

function escapeCsvCell(val: string | number | undefined): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatDateKeyId(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return dateKey;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

interface DailyRevenueRow {
  dateKey: string;
  totalOrders: number;
  paidOrders: number;
  unpaidOrders: number;
  cancelledOrders: number;
  itemsSold: number;
  subtotal: number;
  taxAmount: number;
  paidRevenue: number;
  refundedTotal: number;
}

export function ReportsView({ business, orders }: ReportsViewProps) {
  const today = toDateKey(new Date());
  const weekAgoDate = new Date();
  weekAgoDate.setDate(weekAgoDate.getDate() - 30);

  const [startDate, setStartDate] = useState(toDateKey(weekAgoDate));
  const [endDate, setEndDate] = useState(today);
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentStatus>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (startDate && o.dateKey < startDate) return false;
      if (endDate && o.dateKey > endDate) return false;
      if (paymentFilter !== 'all' && o.paymentStatus !== paymentFilter) return false;
      if (methodFilter !== 'all' && o.paymentMethod !== methodFilter) return false;
      return true;
    });
  }, [orders, startDate, endDate, paymentFilter, methodFilter]);

  const paidRevenue = filtered
    .filter((o) => o.paymentStatus === 'dibayar' && o.orderStatus !== 'dibatalkan')
    .reduce((s, o) => s + o.total, 0);
  const paidCount = filtered.filter(
    (o) => o.paymentStatus === 'dibayar' && o.orderStatus !== 'dibatalkan'
  ).length;
  const cancelledCount = filtered.filter((o) => o.orderStatus === 'dibatalkan').length;
  const refundedTotal = filtered
    .filter((o) => o.paymentStatus === 'dikembalikan')
    .reduce((s, o) => s + o.total, 0);

  const dailyRows = useMemo<DailyRevenueRow[]>(() => {
    const map = new Map<string, DailyRevenueRow>();
    for (const o of filtered) {
      const key = o.dateKey || '0000-00-00';
      let row = map.get(key);
      if (!row) {
        row = {
          dateKey: key,
          totalOrders: 0,
          paidOrders: 0,
          unpaidOrders: 0,
          cancelledOrders: 0,
          itemsSold: 0,
          subtotal: 0,
          taxAmount: 0,
          paidRevenue: 0,
          refundedTotal: 0,
        };
        map.set(key, row);
      }
      row.totalOrders += 1;
      if (o.orderStatus === 'dibatalkan') {
        row.cancelledOrders += 1;
      } else if (o.paymentStatus === 'dibayar') {
        row.paidOrders += 1;
        row.itemsSold += o.itemCount;
        row.subtotal += o.subtotal;
        row.taxAmount += o.taxAmount;
        row.paidRevenue += o.total;
      } else if (o.paymentStatus === 'belum_dibayar') {
        row.unpaidOrders += 1;
      }
      if (o.paymentStatus === 'dikembalikan') {
        row.refundedTotal += o.total;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [filtered]);

  const dailyTotals = useMemo(
    () =>
      dailyRows.reduce(
        (acc, r) => ({
          totalOrders: acc.totalOrders + r.totalOrders,
          paidOrders: acc.paidOrders + r.paidOrders,
          cancelledOrders: acc.cancelledOrders + r.cancelledOrders,
          itemsSold: acc.itemsSold + r.itemsSold,
          subtotal: acc.subtotal + r.subtotal,
          taxAmount: acc.taxAmount + r.taxAmount,
          paidRevenue: acc.paidRevenue + r.paidRevenue,
          refundedTotal: acc.refundedTotal + r.refundedTotal,
        }),
        {
          totalOrders: 0,
          paidOrders: 0,
          cancelledOrders: 0,
          itemsSold: 0,
          subtotal: 0,
          taxAmount: 0,
          paidRevenue: 0,
          refundedTotal: 0,
        }
      ),
    [dailyRows]
  );

  const handleExportDailyCsv = () => {
    const header = [
      'Tanggal',
      'Total Transaksi',
      'Transaksi Lunas',
      'Belum Dibayar',
      'Dibatalkan',
      'Item Terjual',
      'Subtotal',
      'Pajak',
      'Omzet Lunas',
      'Total Refund',
    ];
    const rows = dailyRows.map((r) => [
      r.dateKey,
      r.totalOrders,
      r.paidOrders,
      r.unpaidOrders,
      r.cancelledOrders,
      r.itemsSold,
      r.subtotal,
      r.taxAmount,
      r.paidRevenue,
      r.refundedTotal,
    ]);
    const csv =
      '\uFEFF' +
      [header, ...rows].map((row) => row.map((c) => escapeCsvCell(c)).join(',')).join('\r\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pendapatan-harian-${business.slug}-${startDate}-sd-${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const header = [
      'No Pesanan',
      'Tanggal',
      'Sumber',
      'Jenis Layanan',
      'Meja',
      'Pelanggan',
      'Jumlah Item',
      'Subtotal',
      'Pajak',
      'Total',
      'Metode Bayar',
      'Status Pembayaran',
      'Status Pesanan',
      'Catatan/Referensi',
    ];
    const rows = filtered.map((o) => [
      o.orderNumber,
      formatDateTimeId(o.createdAt ? o.createdAt.toDate() : null),
      o.source === 'qr_catalog' ? 'QR Katalog' : 'Kasir Langsung',
      o.orderType === 'dine_in' ? 'Makan di Tempat' : 'Bawa Pulang',
      o.tableLabel || '',
      o.customerName || '',
      o.itemCount,
      o.subtotal,
      o.taxAmount,
      o.total,
      PAYMENT_METHOD_LABEL[o.paymentMethod],
      PAYMENT_STATUS_META[o.paymentStatus].label,
      ORDER_STATUS_META[o.orderStatus].label,
      o.paymentReference || o.cancelReason || '',
    ]);

    const csv =
      '\uFEFF' +
      [header, ...rows].map((row) => row.map((c) => escapeCsvCell(c)).join(',')).join('\r\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-${business.slug}-${startDate}-sd-${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#0E1512]">
            Laporan Penjualan
          </h1>
          <p className="text-sm text-[#52635B]">
            Filter transaksi berdasarkan tanggal, metode pembayaran, atau status lalu ekspor ke CSV.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filtered.length === 0}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-[#00704A] text-white text-sm font-semibold hover:bg-[#005A3B] disabled:opacity-40 whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          Ekspor CSV
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E0E8E3] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label htmlFor="rep-start" className="block text-xs font-medium text-[#52635B] mb-1">
            Dari Tanggal
          </label>
          <input
            id="rep-start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#DCE5DF] bg-white text-sm font-mono focus:border-[#00704A]"
          />
        </div>
        <div>
          <label htmlFor="rep-end" className="block text-xs font-medium text-[#52635B] mb-1">
            Sampai Tanggal
          </label>
          <input
            id="rep-end"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#DCE5DF] bg-white text-sm font-mono focus:border-[#00704A]"
          />
        </div>
        <div>
          <label htmlFor="rep-pay" className="block text-xs font-medium text-[#52635B] mb-1">
            Status Pembayaran
          </label>
          <select
            id="rep-pay"
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value as typeof paymentFilter)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
          >
            <option value="all">Semua Status</option>
            <option value="dibayar">Dibayar</option>
            <option value="belum_dibayar">Belum Dibayar</option>
            <option value="dikembalikan">Dikembalikan</option>
          </select>
        </div>
        <div>
          <label htmlFor="rep-method" className="block text-xs font-medium text-[#52635B] mb-1">
            Metode Bayar
          </label>
          <select
            id="rep-method"
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as typeof methodFilter)}
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
          >
            <option value="all">Semua Metode</option>
            <option value="tunai">Tunai</option>
            <option value="qris">QRIS</option>
            <option value="transfer">Transfer Bank</option>
            <option value="ewallet">Dompet Digital</option>
          </select>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0E1512] text-white rounded-2xl p-5">
          <p className="text-xs text-white/70">Omzet Lunas</p>
          <p className="font-mono text-xl font-bold tabular-nums text-[#5BB893] mt-1">
            {formatRupiah(paidRevenue)}
          </p>
        </div>
        <div className="bg-white border border-[#E0E8E3] rounded-2xl p-5">
          <p className="text-xs text-[#52635B]">Transaksi Lunas</p>
          <p className="font-mono text-xl font-bold tabular-nums text-[#0E1512] mt-1">
            {paidCount}
          </p>
        </div>
        <div className="bg-white border border-[#E0E8E3] rounded-2xl p-5">
          <p className="text-xs text-[#52635B]">Dibatalkan</p>
          <p className="font-mono text-xl font-bold tabular-nums text-[#B42318] mt-1">
            {cancelledCount}
          </p>
        </div>
        <div className="bg-white border border-[#E0E8E3] rounded-2xl p-5">
          <p className="text-xs text-[#52635B]">Total Refund</p>
          <p className="font-mono text-xl font-bold tabular-nums text-[#6E2C2C] mt-1">
            {formatRupiah(refundedTotal)}
          </p>
        </div>
      </div>

      {/* Daily Revenue Table */}
      <section className="bg-white border border-[#E0E8E3] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E0E8E3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#EAF4EF] text-[#00704A] flex items-center justify-center shrink-0">
              <CalendarDays className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-semibold text-base text-[#0E1512] leading-tight">
                Pendapatan Harian
              </h2>
              <p className="text-xs text-[#52635B]">
                Rekap harian omzet lunas ({dailyRows.length} hari aktif pada periode filter)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleExportDailyCsv}
            disabled={dailyRows.length === 0}
            className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-xs font-bold text-[#0E1512] hover:bg-[#EAF4EF] hover:text-[#00704A] disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV Harian
          </button>
        </div>

        {dailyRows.length === 0 ? (
          <p className="p-8 text-center text-sm text-[#52635B]">
            Belum ada data pendapatan harian pada periode ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F2F5F3] text-[#52635B] border-b border-[#E0E8E3]">
                <tr>
                  <th className="text-left font-semibold px-4 py-3 whitespace-nowrap">Tanggal</th>
                  <th className="text-right font-semibold px-3 py-3 whitespace-nowrap">Total Trx</th>
                  <th className="text-right font-semibold px-3 py-3 whitespace-nowrap">Lunas</th>
                  <th className="text-right font-semibold px-3 py-3 whitespace-nowrap">Item Terjual</th>
                  <th className="text-right font-semibold px-3 py-3 whitespace-nowrap">Subtotal</th>
                  <th className="text-right font-semibold px-3 py-3 whitespace-nowrap">Pajak</th>
                  <th className="text-right font-semibold px-4 py-3 whitespace-nowrap">Omzet Lunas</th>
                  <th className="text-right font-semibold px-4 py-3 whitespace-nowrap">Batal / Refund</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6ECE8]">
                {dailyRows.map((row) => (
                  <tr key={row.dateKey} className="hover:bg-[#F6F9F7]">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-semibold text-[#0E1512]">{formatDateKeyId(row.dateKey)}</p>
                      <p className="font-mono text-[10px] text-[#7A8B83]">{row.dateKey}</p>
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#52635B] whitespace-nowrap">
                      {row.totalOrders}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-[#00704A] whitespace-nowrap">
                      {row.paidOrders}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#0E1512] whitespace-nowrap">
                      {row.itemsSold}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#52635B] whitespace-nowrap">
                      {formatRupiah(row.subtotal)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono tabular-nums text-[#52635B] whitespace-nowrap">
                      {formatRupiah(row.taxAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-[#0E1512] whitespace-nowrap">
                      {formatRupiah(row.paidRevenue)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {row.cancelledOrders > 0 || row.refundedTotal > 0 ? (
                        <span className="text-[#B42318]">
                          {row.cancelledOrders > 0 ? `${row.cancelledOrders} batal` : ''}
                          {row.cancelledOrders > 0 && row.refundedTotal > 0 ? ' · ' : ''}
                          {row.refundedTotal > 0 ? formatRupiah(row.refundedTotal) : ''}
                        </span>
                      ) : (
                        <span className="text-[#7A8B83]">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-[#EAF4EF] border-t border-[#C6E0D3] font-semibold text-[#0E1512]">
                <tr>
                  <td className="px-4 py-3 whitespace-nowrap">Total Periode</td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {dailyTotals.totalOrders}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums text-[#00704A] whitespace-nowrap">
                    {dailyTotals.paidOrders}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {dailyTotals.itemsSold}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatRupiah(dailyTotals.subtotal)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatRupiah(dailyTotals.taxAmount)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#005A3B] font-bold whitespace-nowrap">
                    {formatRupiah(dailyTotals.paidRevenue)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-[#B42318] whitespace-nowrap">
                    {dailyTotals.cancelledOrders > 0 || dailyTotals.refundedTotal > 0
                      ? `${dailyTotals.cancelledOrders} batal${
                          dailyTotals.refundedTotal > 0 ? ` · ${formatRupiah(dailyTotals.refundedTotal)}` : ''
                        }`
                      : '-'}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Transaction Table */}
      <div className="bg-white border border-[#E0E8E3] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E0E8E3]">
          <h2 className="font-semibold text-base text-[#0E1512]">Rincian Transaksi</h2>
        </div>
        {filtered.length === 0 ? (
          <p className="p-10 text-center text-sm text-[#52635B]">
            Tidak ada transaksi yang cocok dengan filter tanggal ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F2F5F3] text-[#52635B] border-b border-[#E0E8E3]">
                <tr>
                  <th className="text-left font-medium px-4 py-3">No. Pesanan</th>
                  <th className="text-left font-medium px-4 py-3">Waktu</th>
                  <th className="text-left font-medium px-4 py-3">Sumber</th>
                  <th className="text-left font-medium px-4 py-3">Metode</th>
                  <th className="text-left font-medium px-4 py-3">Pesanan</th>
                  <th className="text-left font-medium px-4 py-3">Pembayaran</th>
                  <th className="text-right font-medium px-4 py-3">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6ECE8]">
                {filtered.map((o) => (
                  <tr key={o.id} className="hover:bg-[#F6F9F7]">
                    <td className="px-4 py-3 font-mono font-semibold text-[#0E1512] whitespace-nowrap">
                      {o.orderNumber}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#52635B] whitespace-nowrap">
                      {formatDateTimeId(o.createdAt ? o.createdAt.toDate() : null)}
                    </td>
                    <td className="px-4 py-3 text-[#52635B] whitespace-nowrap">
                      {o.source === 'qr_catalog' ? 'QR Katalog' : 'Kasir'}
                    </td>
                    <td className="px-4 py-3 text-[#52635B] whitespace-nowrap">
                      {PAYMENT_METHOD_LABEL[o.paymentMethod]}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <OrderStatusText status={o.orderStatus} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <PaymentStatusText status={o.paymentStatus} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-[#0E1512] tabular-nums whitespace-nowrap">
                      {formatRupiah(o.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
