import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bluetooth,
  BluetoothConnected,
  ChevronDown,
  ChevronUp,
  Coffee,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Wallet,
} from 'lucide-react';
import type {
  AppView,
  Business,
  CartItem,
  Category,
  Ingredient,
  Order,
  OrderType,
  Product,
} from '../../types/pos';
import { formatRupiah, generateSafeId, ORDER_TYPE_LABEL, safeImageUrl, toDateKey } from '../../lib/constants';
import { deductIngredientsForOrder, submitOrder } from '../../lib/db';
import { parseUserFriendlyError } from '../../lib/firebase';
import {
  bluetoothPrinter,
  loadPrinterSettings,
  printOrderReceipt,
  type BluetoothPrinterState,
} from '../../lib/printer';
import { ProductImage } from '../ui/ProductImage';
import { ReceiptModal } from '../ui/ReceiptModal';
import { PaymentModal } from './PaymentModal';

interface PosViewProps {
  business: Business;
  categories: Category[];
  products: Product[];
  ingredients: Ingredient[];
  actorUid: string;
  actorName: string;
  onRefreshProducts: () => void;
  onRefreshIngredients: () => void;
  onNavigate: (view: AppView) => void;
}

export function PosView({
  business,
  categories,
  products,
  ingredients,
  actorUid,
  actorName,
  onRefreshProducts,
  onRefreshIngredients,
  onNavigate,
}: PosViewProps) {
  const [selectedCat, setSelectedCat] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [tableLabel, setTableLabel] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateSafeId('pos'));
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [receiptPrintNotice, setReceiptPrintNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [alertExpanded, setAlertExpanded] = useState(false);
  const [btState, setBtState] = useState<BluetoothPrinterState>(() => bluetoothPrinter.getState());

  useEffect(() => bluetoothPrinter.subscribe(setBtState), []);

  const lowStockMenus = useMemo(
    () => products.filter((p) => p.isActive && p.stock <= p.lowStockThreshold),
    [products],
  );
  const lowStockIngredients = useMemo(
    () => ingredients.filter((i) => i.isActive && i.stock <= i.minStock),
    [ingredients],
  );
  const ingredientMap = useMemo(() => {
    const map = new Map<string, Ingredient>();
    for (const i of ingredients) map.set(i.id, i);
    return map;
  }, [ingredients]);
  const totalAlerts = lowStockMenus.length + lowStockIngredients.length;

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (!p.isActive) return false;
      const catOk = selectedCat === 'all' || p.categoryId === selectedCat;
      const qOk = !q || p.name.toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [products, selectedCat, searchQuery]);

  const subtotal = cart.reduce((s, c) => s + c.product.price * c.qty, 0);
  const itemCount = cart.reduce((s, c) => s + c.qty, 0);
  const taxRate = business.taxEnabled ? business.taxRatePercent : 0;
  const taxAmount = Math.round((subtotal * taxRate) / 100);
  const grandTotal = subtotal + taxAmount;

  const addProduct = (product: Product) => {
    if (!product.isAvailable || product.stock <= 0) return;
    setErrorMsg('');
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === product.id);
      if (idx >= 0) {
        if (prev[idx].qty >= product.stock) return prev;
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 };
        return copy;
      }
      return [...prev, { product, qty: 1, note: '' }];
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.product.id === productId ? { ...c, qty: Math.min(c.product.stock, c.qty + delta) } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const updateNote = (productId: string, note: string) => {
    setCart((prev) => prev.map((c) => (c.product.id === productId ? { ...c, note } : c)));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-[#0E1512]">
            Kasir <span className="text-[#00704A]">Langsung</span>
          </h1>
          <p className="text-sm text-[#52635B]">
            Ketuk tombol hijau atau kartu menu untuk menambahkan ke keranjang.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => onNavigate('printer')}
            className={`min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
              btState.connected
                ? 'bg-[#EAF4EF] border-[#C6E0D3] text-[#005A3B]'
                : 'bg-white border-[#DCE5DF] text-[#52635B] hover:border-[#00704A]/40 hover:text-[#00704A]'
            }`}
          >
            {btState.connected ? (
              <BluetoothConnected className="w-4 h-4 shrink-0" />
            ) : (
              <Bluetooth className="w-4 h-4 shrink-0" />
            )}
            <span>
              {btState.connected
                ? btState.deviceName || 'BT Terhubung'
                : 'Atur Printer'}
            </span>
          </button>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#7A8B83] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari menu atau SKU..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white border border-[#DCE5DF] text-sm text-[#0E1512] placeholder:text-[#7A8B83] shadow-xs focus:border-[#00704A]"
            />
          </div>
        </div>
      </div>

      {/* Automatic Low-Stock Alert Banner */}
      {totalAlerts > 0 && (
        <div className="rounded-2xl bg-[#FDF4E7] border border-[#F2D5A7] overflow-hidden">
          <button
            type="button"
            onClick={() => setAlertExpanded((v) => !v)}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-[#F2D5A7]/60 text-[#9A5B13] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-[#7A4A10]">
                  Peringatan Stok: {lowStockMenus.length} menu &amp; {lowStockIngredients.length} bahan baku hampir habis / habis
                </p>
                <p className="text-[11px] text-[#9A5B13] truncate">
                  Ketuk untuk melihat daftar yang perlu segera diisi ulang.
                </p>
              </div>
            </div>
            {alertExpanded ? (
              <ChevronUp className="w-4 h-4 text-[#9A5B13] shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#9A5B13] shrink-0" />
            )}
          </button>

          {alertExpanded && (
            <div className="px-4 pb-4 pt-1 border-t border-[#F2D5A7]/70 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {lowStockMenus.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-bold text-[#7A4A10]">Menu Menipis / Habis</p>
                  <div className="flex flex-wrap gap-1.5">
                    {lowStockMenus.map((m) => (
                      <span
                        key={m.id}
                        className={`px-2.5 py-1 rounded-lg font-semibold border ${
                          m.stock <= 0
                            ? 'bg-[#FDECEC] text-[#B42318] border-[#F8CACA]'
                            : 'bg-white text-[#9A5B13] border-[#F2D5A7]'
                        }`}
                      >
                        {m.name} ({m.stock <= 0 ? 'Habis' : `sisa ${m.stock}`})
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {lowStockIngredients.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-[#7A4A10]">Bahan Baku Menipis</p>
                    <button
                      type="button"
                      onClick={() => onNavigate('ingredients')}
                      className="text-[11px] font-bold text-[#00704A] hover:underline"
                    >
                      Kelola Bahan →
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {lowStockIngredients.map((i) => (
                      <span
                        key={i.id}
                        className={`px-2.5 py-1 rounded-lg font-semibold border ${
                          i.stock <= 0
                            ? 'bg-[#FDECEC] text-[#B42318] border-[#F8CACA]'
                            : 'bg-white text-[#9A5B13] border-[#F2D5A7]'
                        }`}
                      >
                        {i.name} ({i.stock <= 0 ? 'Habis' : `${i.stock} ${i.unit}`})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-[#FDECEC] border border-[#F8CACA] text-[#B42318] text-sm font-medium">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Explore Categories (Tall Rounded Pills matching reference) + Menu Grid */}
        <div className="min-w-0 lg:col-span-7 xl:col-span-8 space-y-5">
          <div className="flex items-stretch gap-3 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCat('all')}
              className={`min-w-[82px] px-2.5 pt-2.5 pb-3.5 rounded-full flex flex-col items-center gap-2 shrink-0 transition-all border ${
                selectedCat === 'all'
                  ? 'bg-[#00704A] border-[#00704A] text-white shadow-[0_12px_22px_-12px_rgba(0,112,74,0.65)]'
                  : 'bg-white border-[#E0E8E3] text-[#0E1512] hover:border-[#00704A]/40'
              }`}
            >
              <span
                className={`w-11 h-11 rounded-full flex items-center justify-center ${
                  selectedCat === 'all' ? 'bg-white text-[#00704A]' : 'bg-[#EAF4EF] text-[#00704A]'
                }`}
              >
                <Coffee className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-bold whitespace-nowrap">Semua</span>
            </button>
            {categories.filter((c) => c.isActive).map((cat) => {
              const active = selectedCat === cat.id;
              const catThumb = safeImageUrl(cat.imageUrl);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCat(cat.id)}
                  className={`min-w-[82px] max-w-[116px] px-2.5 pt-2.5 pb-3.5 rounded-full flex flex-col items-center gap-2 shrink-0 transition-all border ${
                    active
                      ? 'bg-[#00704A] border-[#00704A] text-white shadow-[0_12px_22px_-12px_rgba(0,112,74,0.65)]'
                      : 'bg-white border-[#E0E8E3] text-[#0E1512] hover:border-[#00704A]/40'
                  }`}
                >
                  <span
                    className={`w-11 h-11 rounded-full overflow-hidden flex items-center justify-center font-display text-sm font-extrabold ${
                      active ? 'bg-white text-[#00704A]' : 'bg-[#EAF4EF] text-[#00704A]'
                    }`}
                  >
                    {catThumb ? (
                      <img
                        src={catThumb}
                        alt={cat.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      cat.name.slice(0, 1).toUpperCase()
                    )}
                  </span>
                  <span className="text-[11px] font-bold truncate max-w-full">{cat.name}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5 sm:gap-4">
            {filteredProducts.map((p) => {
              const outOfStock = !p.isAvailable || p.stock <= 0;
              const isLowMenu = !outOfStock && p.stock <= p.lowStockThreshold;
              const hasLowIng =
                !outOfStock &&
                Boolean(
                  p.recipeItems?.some((r) => {
                    const ing = ingredientMap.get(r.ingredientId);
                    return ing && ing.isActive && ing.stock <= ing.minStock;
                  }),
                );
              const inCart = cart.find((c) => c.product.id === p.id)?.qty || 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addProduct(p)}
                  className={`group text-left ui-card overflow-hidden flex flex-col transition-all duration-150 active:scale-[0.98] ${
                    outOfStock
                      ? 'opacity-60 cursor-not-allowed'
                      : inCart > 0
                        ? 'ring-2 ring-[#00704A] hover:-translate-y-0.5'
                        : isLowMenu
                          ? 'border-[#F2D5A7] hover:-translate-y-0.5'
                          : 'hover:-translate-y-0.5 hover:border-[#00704A]/35'
                  }`}
                >
                  <div className="relative aspect-[4/3.6] w-full bg-[#F6F9F7] overflow-hidden">
                    <ProductImage src={p.imageUrl} alt={p.name} className="w-full h-full" />
                    {inCart > 0 && (
                      <span className="absolute top-2.5 right-2.5 min-w-[26px] h-[26px] px-1.5 rounded-lg bg-[#0E1512] text-white font-mono text-xs font-bold flex items-center justify-center tabular-nums shadow-sm">
                        {inCart}
                      </span>
                    )}
                    {!outOfStock && (isLowMenu || hasLowIng) && (
                      <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#9A5B13] text-white text-[10px] font-bold shadow-sm">
                        <AlertTriangle className="w-3 h-3" />
                        {isLowMenu ? `Sisa ${p.stock}` : 'Bahan menipis'}
                      </span>
                    )}
                    {outOfStock && (
                      <span className="absolute inset-0 bg-[#0E1512]/60 flex items-center justify-center text-white text-xs font-bold">
                        Habis
                      </span>
                    )}
                  </div>

                  <div className="p-3.5 flex-1 flex flex-col gap-2 w-full">
                    <div>
                      <p className="text-sm font-bold text-[#0E1512] line-clamp-1 leading-snug">
                        {p.name}
                      </p>
                      <p
                        className={`text-[11px] truncate mt-0.5 ${
                          isLowMenu ? 'text-[#9A5B13] font-semibold' : 'text-[#7A8B83]'
                        }`}
                      >
                        {p.categoryName} · Stok {p.stock}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-auto pt-1">
                      <span className="font-mono text-xs font-extrabold text-[#0E1512] tabular-nums truncate">
                        {formatRupiah(p.price)}
                      </span>
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          outOfStock
                            ? 'bg-[#E6ECE8] text-[#7A8B83]'
                            : 'bg-[#00704A] text-white group-hover:bg-[#005A3B]'
                        }`}
                      >
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Cart Sidebar with iconic Dark Obsidian Bottom Summary Sheet */}
        <aside className="min-w-0 lg:col-span-5 xl:col-span-4 ui-card flex flex-col lg:sticky lg:top-6 overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6ECE8] flex items-center justify-between gap-2">
            <h2 className="font-extrabold text-base text-[#0E1512] flex items-center gap-2">
              Keranjang
              <span className="px-2 py-0.5 rounded-lg bg-[#EAF4EF] text-[#00704A] font-mono text-xs font-bold tabular-nums">
                {itemCount}
              </span>
            </h2>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs font-semibold text-[#7A8B83] hover:text-[#B42318]"
              >
                Kosongkan
              </button>
            )}
          </div>

          <div className="p-4 space-y-3 max-h-[320px] overflow-y-auto no-scrollbar">
            {cart.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <span className="w-12 h-12 rounded-2xl bg-[#EAF4EF] text-[#00704A] flex items-center justify-center mx-auto">
                  <ShoppingBag className="w-5 h-5" />
                </span>
                <p className="text-xs font-medium text-[#7A8B83]">Belum ada menu dipilih.</p>
              </div>
            ) : (
              cart.map((item) => (
                <div key={item.product.id} className="p-2.5 rounded-2xl bg-[#F6F9F7] border border-[#E6ECE8] flex gap-3">
                  <div className="w-14 h-14 rounded-xl overflow-hidden bg-white shrink-0">
                    <ProductImage src={item.product.imageUrl} alt={item.product.name} className="w-full h-full" />
                  </div>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-[#0E1512] truncate">{item.product.name}</p>
                      <span className="font-mono text-xs font-bold text-[#00704A] tabular-nums shrink-0">
                        {formatRupiah(item.product.price * item.qty)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateQty(item.product.id, -1)}
                          aria-label="Kurangi"
                          className="w-7 h-7 rounded-lg bg-[#0E1512] text-white flex items-center justify-center hover:bg-[#1D2B25]"
                        >
                          {item.qty === 1 ? <Trash2 className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                        </button>
                        <span className="w-6 text-center font-mono text-xs font-bold text-[#0E1512] tabular-nums">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(item.product.id, 1)}
                          disabled={item.qty >= item.product.stock}
                          aria-label="Tambah"
                          className="w-7 h-7 rounded-lg bg-[#00704A] text-white flex items-center justify-center hover:bg-[#005A3B] disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                        </button>
                      </div>
                      <input
                        type="text"
                        maxLength={160}
                        value={item.note}
                        onChange={(e) => updateNote(item.product.id, e.target.value)}
                        placeholder="Catatan..."
                        className="flex-1 min-w-0 min-h-[28px] px-2.5 rounded-lg border border-[#DCE5DF] bg-white text-[11px] text-[#0E1512]"
                      />
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Order Meta Inputs */}
          <div className="px-4 pb-4 space-y-2.5 border-t border-[#E6ECE8] pt-3 bg-white">
            <div className="grid grid-cols-2 gap-2">
              {(['dine_in', 'takeaway'] as OrderType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setOrderType(t)}
                  className={`min-h-[36px] rounded-xl text-xs font-bold transition-colors ${
                    orderType === t
                      ? 'bg-[#EAF4EF] text-[#00704A] border border-[#00704A]/40'
                      : 'bg-[#F6F9F7] text-[#52635B] border border-[#E0E8E3]'
                  }`}
                >
                  {ORDER_TYPE_LABEL[t]}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                maxLength={30}
                value={tableLabel}
                onChange={(e) => setTableLabel(e.target.value)}
                placeholder="No. Meja"
                className="min-h-[38px] px-3 rounded-xl border border-[#DCE5DF] bg-[#F6F9F7] text-xs text-[#0E1512]"
              />
              <input
                type="text"
                maxLength={80}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Nama pelanggan"
                className="min-h-[38px] px-3 rounded-xl border border-[#DCE5DF] bg-[#F6F9F7] text-xs text-[#0E1512]"
              />
            </div>

            <input
              type="text"
              maxLength={300}
              value={orderNote}
              onChange={(e) => setOrderNote(e.target.value)}
              placeholder="Catatan pesanan (opsional)"
              className="w-full min-h-[38px] px-3 rounded-xl border border-[#DCE5DF] bg-[#F6F9F7] text-xs text-[#0E1512]"
            />
          </div>

          {/* Iconic Dark Obsidian Checkout Sheet matching the reference */}
          <div className="ui-dark-sheet rounded-t-[26px] p-5 space-y-4">
            <div className="w-10 h-1 rounded-full bg-[#00704A] mx-auto" />
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-white/65">
                <span>Subtotal</span>
                <span className="font-mono font-semibold tabular-nums text-white/90">{formatRupiah(subtotal)}</span>
              </div>
              {taxAmount > 0 && (
                <div className="flex justify-between text-white/65">
                  <span>Pajak ({taxRate}%)</span>
                  <span className="font-mono font-semibold tabular-nums text-white/90">{formatRupiah(taxAmount)}</span>
                </div>
              )}
              <div className="flex justify-between items-baseline text-base font-extrabold text-white pt-2 border-t border-white/10">
                <span>Total</span>
                <span className="font-mono tabular-nums text-lg">{formatRupiah(grandTotal)}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={cart.length === 0}
              onClick={() => setPayModalOpen(true)}
              className="ui-coral-btn w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-40"
            >
              <Wallet className="w-4 h-4" />
              Checkout &amp; Bayar
            </button>
          </div>
        </aside>
      </div>

      {payModalOpen && (
        <PaymentModal
          business={business}
          title="Pembayaran Kasir Langsung"
          total={grandTotal}
          onClose={() => setPayModalOpen(false)}
          onConfirm={async ({ paymentMethod, cashTendered, paymentReference, completeOrder }) => {
            try {
              const res = await submitOrder({
                business,
                idempotencyKey,
                source: 'pos_direct',
                orderType,
                tableLabel: orderType === 'dine_in' ? tableLabel : '',
                customerName,
                orderNote,
                items: cart.map((c) => ({ productId: c.product.id, qty: c.qty, note: c.note })),
                paymentMethod,
                markPaidNow: true,
                completeNow: completeOrder,
                cashTendered,
                paymentReference,
                actorUid,
                actorName,
              });

              const builtOrder: Order = {
                id: res.orderId,
                orderNumber: res.orderNumber,
                trackingCode: res.trackingCode,
                idempotencyKey,
                businessId: business.id,
                source: 'pos_direct',
                orderType,
                tableLabel: orderType === 'dine_in' ? tableLabel : undefined,
                customerName: customerName || undefined,
                orderNote: orderNote || undefined,
                items: cart.map((c) => ({
                  productId: c.product.id,
                  name: c.product.name,
                  unitPrice: c.product.price,
                  qty: c.qty,
                  note: c.note || undefined,
                  lineTotal: c.product.price * c.qty,
                })),
                itemCount,
                subtotal: res.subtotal,
                taxRatePercent: taxRate,
                taxAmount: res.taxAmount,
                total: res.total,
                orderStatus: res.orderStatus,
                paymentStatus: res.paymentStatus,
                paymentMethod,
                paymentReference,
                cashTendered: paymentMethod === 'tunai' ? cashTendered : undefined,
                changeAmount: paymentMethod === 'tunai' ? res.changeAmount : undefined,
                paymentConfirmedBy: actorUid,
                paymentConfirmedName: actorName,
                stockDeducted: completeOrder,
                stockRestored: false,
                dateKey: toDateKey(new Date()),
                createdAt: null,
                updatedAt: null,
              };

              setCart([]);
              setTableLabel('');
              setCustomerName('');
              setOrderNote('');
              setIdempotencyKey(generateSafeId('pos'));
              setPayModalOpen(false);

              if (completeOrder) {
                const deducted = await deductIngredientsForOrder({
                  businessId: business.id,
                  orderId: res.orderId,
                  orderNumber: res.orderNumber,
                  items: builtOrder.items,
                  products,
                  actorUid,
                  actorName,
                });
                onRefreshProducts();
                if (deducted > 0) onRefreshIngredients();
              }

              const printerSettings = loadPrinterSettings(business.id);
              if (printerSettings.autoPrint) {
                const printRes = await printOrderReceipt(business, builtOrder, printerSettings);
                setReceiptPrintNotice({ ok: printRes.ok, text: printRes.message });
              } else {
                setReceiptPrintNotice(null);
              }
              setReceiptOrder(builtOrder);
            } catch (err) {
              throw new Error(parseUserFriendlyError(err, 'Transaksi belum berhasil disimpan.'));
            }
          }}
        />
      )}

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
    </div>
  );
}
