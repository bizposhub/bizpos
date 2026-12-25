import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
  Info,
  MapPin,
} from 'lucide-react';
import { getBusinessBySlug, listCategories, listProducts, submitOrder } from '../lib/db';
import {
  formatRupiah,
  generateSafeId,
  ORDER_TYPE_LABEL,
  PAYMENT_METHOD_LABEL,
  safeImageUrl,
} from '../lib/constants';
import { parseUserFriendlyError } from '../lib/firebase';
import type {
  Business,
  CartItem,
  Category,
  OrderType,
  PaymentMethod,
  Product,
} from '../types/pos';
import { ProductImage } from './ui/ProductImage';

interface CatalogViewProps {
  slug: string;
  initialTable?: string;
  onBackHome: () => void;
  onOrderCreated: (trackingCode: string) => void;
}

export function CatalogView({
  slug,
  initialTable,
  onBackHome,
  onOrderCreated,
}: CatalogViewProps) {
  const [business, setBusiness] = useState<Business | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);

  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [tableLabel, setTableLabel] = useState(initialTable || '');
  const [customerName, setCustomerName] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('tunai');
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateSafeId('ord'));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const biz = await getBusinessBySlug(slug);
        if (!active) return;
        if (!biz) {
          setLoadError('Katalog usaha tidak ditemukan atau sedang tidak aktif.');
          setLoading(false);
          return;
        }
        setBusiness(biz);
        const [cats, prods] = await Promise.all([
          listCategories(biz.id, true),
          listProducts(biz.id, true),
        ]);
        if (!active) return;
        setCategories(cats);
        setProducts(prods);

        const pm = biz.paymentMethods;
        if (pm.tunaiEnabled) setPaymentMethod('tunai');
        else if (pm.qrisEnabled) setPaymentMethod('qris');
        else if (pm.transferEnabled) setPaymentMethod('transfer');
        else if (pm.ewalletEnabled) setPaymentMethod('ewallet');
      } catch (err) {
        if (!active) return;
        setLoadError(parseUserFriendlyError(err, 'Gagal memuat katalog usaha.'));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [slug, retryTick]);

  const enabledMethods = useMemo<PaymentMethod[]>(() => {
    if (!business) return ['tunai'];
    const list: PaymentMethod[] = [];
    if (business.paymentMethods.tunaiEnabled) list.push('tunai');
    if (business.paymentMethods.qrisEnabled) list.push('qris');
    if (business.paymentMethods.transferEnabled) list.push('transfer');
    if (business.paymentMethods.ewalletEnabled) list.push('ewallet');
    return list.length > 0 ? list : ['tunai'];
  }, [business]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const catMatch = selectedCategory === 'all' || p.categoryId === selectedCategory;
      const q = searchQuery.trim().toLowerCase();
      const textMatch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q);
      return catMatch && textMatch;
    });
  }, [products, selectedCategory, searchQuery]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cart) map.set(c.product.id, c.qty);
    return map;
  }, [cart]);

  const totalItems = cart.reduce((sum, c) => sum + c.qty, 0);
  const subtotal = cart.reduce((sum, c) => sum + c.product.price * c.qty, 0);
  const taxRate = business?.taxEnabled ? business.taxRatePercent : 0;
  const taxAmount = Math.round((subtotal * taxRate) / 100);
  const grandTotal = subtotal + taxAmount;

  const addToCart = (product: Product) => {
    if (!product.isAvailable || product.stock <= 0) return;
    setSubmitError('');
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === product.id);
      if (idx >= 0) {
        const current = prev[idx];
        if (current.qty >= product.stock) return prev;
        const next = [...prev];
        next[idx] = { ...current, qty: current.qty + 1 };
        return next;
      }
      return [...prev, { product, qty: 1, note: '' }];
    });
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.product.id !== productId) return c;
          const nextQty = Math.min(c.product.stock, c.qty + delta);
          return { ...c, qty: nextQty };
        })
        .filter((c) => c.qty > 0)
    );
  };

  const updateCartNote = (productId: string, note: string) => {
    setCart((prev) =>
      prev.map((c) => (c.product.id === productId ? { ...c, note: note.slice(0, 160) } : c))
    );
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business || cart.length === 0 || submitting) return;
    setSubmitError('');
    setSubmitting(true);

    try {
      const res = await submitOrder({
        business,
        idempotencyKey,
        source: 'qr_catalog',
        orderType,
        tableLabel: orderType === 'dine_in' ? tableLabel : '',
        customerName,
        orderNote,
        items: cart.map((c) => ({
          productId: c.product.id,
          qty: c.qty,
          note: c.note,
        })),
        paymentMethod,
      });
      setCart([]);
      setCartOpen(false);
      setIdempotencyKey(generateSafeId('ord'));
      onOrderCreated(res.trackingCode);
    } catch (err) {
      setSubmitError(parseUserFriendlyError(err, 'Gagal mengirim pesanan. Silakan periksa stok dan coba lagi.'));
      if (err instanceof Error && err.message.includes('PRODUK_HABIS')) {
        setIdempotencyKey(generateSafeId('ord'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F2F5F3] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-9 h-9 rounded-full border-[3px] border-[#C6E0D3] border-t-[#00704A] animate-spin mx-auto" />
          <p className="text-sm font-medium text-[#52635B]">Memuat katalog menu...</p>
        </div>
      </div>
    );
  }

  if (loadError || !business) {
    return (
      <div className="min-h-screen bg-[#F2F5F3] flex items-center justify-center p-6">
        <div className="max-w-md w-full ui-card p-8 text-center">
          <h1 className="font-display text-2xl font-extrabold text-[#0E1512] mb-2">
            Katalog tidak tersedia
          </h1>
          <p className="text-sm text-[#52635B] mb-6">{loadError || 'Usaha tidak ditemukan.'}</p>
          <div className="flex flex-col sm:flex-row gap-2 justify-center">
            <button
              type="button"
              onClick={() => setRetryTick((t) => t + 1)}
              className="ui-sun-btn min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold"
            >
              Coba lagi
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="ui-coral-btn min-h-[44px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold"
            >
              <ArrowLeft className="w-4 h-4" />
              Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }

  const pmConfig = business.paymentMethods;

  return (
    <div className="min-h-screen bg-[#F2F5F3] text-[#0E1512] pb-24">
      {/* Crisp Emerald Header */}
      <header className="sticky top-0 z-30 bg-[#00704A] text-white shadow-sm">
        <div className="max-w-6xl mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              aria-label="Kembali"
              className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-white hover:bg-white/25 shrink-0 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            {safeImageUrl(business.logoUrl) && (
              <img
                src={safeImageUrl(business.logoUrl)}
                alt={`Logo ${business.name}`}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover bg-white ring-2 ring-white/25 shrink-0"
              />
            )}
            <h1 className="font-display text-xl md:text-2xl font-extrabold truncate leading-tight">
              {business.name}
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl bg-white text-[#0E1512] text-sm font-bold shadow-sm hover:bg-[#EAF4EF] transition-colors shrink-0 whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4 text-[#00704A]" />
            <span>Keranjang</span>
            {totalItems > 0 && (
              <span className="font-mono text-xs bg-[#0E1512] text-white px-2 py-0.5 rounded-lg tabular-nums">
                {totalItems}
              </span>
            )}
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 md:px-8 pt-6 space-y-6">
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-bold text-[#00704A]">
              {business.category}
              {initialTable ? ` · Pesan dari ${initialTable}` : ' · Pemesanan mandiri tanpa akun'}
            </p>
            <h2 className="font-display text-3xl md:text-4xl font-extrabold text-[#0E1512] leading-tight">
              Pilih Menu <span className="text-[#00704A]">Favorit</span>
            </h2>
            {business.tagline && (
              <p className="text-sm text-[#52635B] max-w-xl">{business.tagline}</p>
            )}
            {business.address && (
              <p className="text-xs text-[#7A8B83] inline-flex items-center gap-1 pt-0.5">
                <MapPin className="w-3.5 h-3.5" />
                {business.address}
              </p>
            )}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#7A8B83] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari menu..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white border border-[#DCE5DF] text-sm shadow-xs focus:border-[#00704A]"
            />
          </div>
        </section>

        {/* Tall Vertical Pill Category Tabs matching reference */}
        <div className="flex items-stretch gap-3 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`min-w-[84px] px-2.5 pt-2.5 pb-3.5 rounded-full flex flex-col items-center gap-2 shrink-0 transition-all border ${
              selectedCategory === 'all'
                ? 'bg-[#00704A] border-[#00704A] text-white shadow-[0_12px_22px_-12px_rgba(0,112,74,0.65)]'
                : 'bg-white border-[#E0E8E3] text-[#0E1512] hover:border-[#00704A]/40'
            }`}
          >
            <span
              className={`w-11 h-11 rounded-full flex items-center justify-center ${
                selectedCategory === 'all' ? 'bg-white text-[#00704A]' : 'bg-[#EAF4EF] text-[#00704A]'
              }`}
            >
              <ShoppingBag className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-bold whitespace-nowrap">Semua</span>
          </button>
          {categories.map((cat) => {
            const active = selectedCategory === cat.id;
            const catThumb = safeImageUrl(cat.imageUrl);
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`min-w-[84px] max-w-[116px] px-2.5 pt-2.5 pb-3.5 rounded-full flex flex-col items-center gap-2 shrink-0 transition-all border ${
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

        {/* Product Grid matching reference card anatomy */}
        {filteredProducts.length === 0 ? (
          <div className="ui-card p-10 text-center">
            <p className="text-sm text-[#7A8B83]">Belum ada menu yang cocok dengan pencarian ini.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredProducts.map((product) => {
              const outOfStock = !product.isAvailable || product.stock <= 0;
              const inCartQty = cartQtyMap.get(product.id) || 0;

              return (
                <article
                  key={product.id}
                  className={`ui-card p-4 flex flex-col transition-transform duration-150 ${
                    outOfStock ? 'opacity-65' : 'hover:-translate-y-0.5'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <h3 className="text-base font-extrabold text-[#0E1512] leading-snug">
                      {product.name}
                    </h3>
                    <span className="font-mono text-[11px] font-semibold text-[#7A8B83] shrink-0">
                      {outOfStock ? 'Habis' : `Stok ${product.stock}`}
                    </span>
                  </div>
                  {product.description && (
                    <p className="text-xs text-[#52635B] line-clamp-2 leading-relaxed mb-3">
                      {product.description}
                    </p>
                  )}

                  <div className="relative aspect-[4/3] rounded-xl bg-[#F6F9F7] overflow-hidden mb-3">
                    <ProductImage
                      src={product.imageUrl}
                      alt={product.name}
                      className="w-full h-full"
                    />
                    {outOfStock && (
                      <div className="absolute inset-0 bg-[#0E1512]/55 flex items-center justify-center">
                        <span className="px-4 py-1.5 rounded-lg bg-white text-[#B42318] text-xs font-bold">
                          Habis
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 mt-auto">
                    <span className="font-mono text-base font-extrabold text-[#0E1512] tabular-nums">
                      {formatRupiah(product.price)}
                    </span>

                    {outOfStock ? (
                      <button
                        type="button"
                        disabled
                        className="min-h-[34px] px-4 rounded-lg bg-[#E6ECE8] text-[#7A8B83] text-xs font-bold cursor-not-allowed"
                      >
                        Habis
                      </button>
                    ) : inCartQty > 0 ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateCartQty(product.id, -1)}
                          aria-label={`Kurangi ${product.name}`}
                          className="w-8 h-8 rounded-lg bg-[#0E1512] text-white flex items-center justify-center hover:bg-[#1D2B25]"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center font-mono text-xs font-bold tabular-nums">
                          {inCartQty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(product.id, 1)}
                          disabled={inCartQty >= product.stock}
                          aria-label={`Tambah ${product.name}`}
                          className="w-8 h-8 rounded-lg bg-[#00704A] text-white flex items-center justify-center disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addToCart(product)}
                        aria-label={`Tambah ${product.name}`}
                        className="ui-coral-btn w-9 h-9 rounded-lg flex items-center justify-center"
                      >
                        <Plus className="w-4 h-4 stroke-[2.5]" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Dark Obsidian Floating Cart Bar */}
      {totalItems > 0 && !cartOpen && (
        <div className="fixed bottom-4 left-4 right-4 z-30 max-w-xl mx-auto">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="ui-dark-sheet w-full min-h-[54px] px-5 rounded-2xl flex items-center justify-between gap-4 shadow-[0_18px_34px_-14px_rgba(14,21,18,0.65)] hover:bg-[#17221D] transition-colors"
          >
            <div className="flex items-center gap-3 text-left">
              <span className="font-mono text-xs font-extrabold bg-[#00704A] text-white px-2.5 py-1 rounded-lg tabular-nums">
                {totalItems}
              </span>
              <span className="text-sm font-bold">Lihat Keranjang</span>
            </div>
            <span className="font-mono text-base font-extrabold tabular-nums">
              {formatRupiah(grandTotal)}
            </span>
          </button>
        </div>
      )}

      {/* Cart & Checkout Drawer with iconic dark bottom sheet */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#0E1512]/50 backdrop-blur-xs">
          <div className="w-full max-w-md bg-[#F2F5F3] h-full flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 bg-white border-b border-[#E0E8E3]">
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Tutup keranjang"
                className="w-9 h-9 rounded-lg bg-[#00704A] flex items-center justify-center text-white hover:bg-[#005A3B]"
              >
                <X className="w-4 h-4" />
              </button>
              <h2 className="font-display text-lg font-extrabold text-[#0E1512]">
                Keranjang Saya
              </h2>
              <span className="font-mono text-xs font-bold text-[#00704A] bg-[#EAF4EF] px-2.5 py-1 rounded-lg tabular-nums">
                {totalItems}
              </span>
            </div>

            {cart.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <ShoppingBag className="w-10 h-10 text-[#9FB0A7] mb-3" />
                <p className="text-sm text-[#52635B]">Keranjang Anda masih kosong.</p>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="ui-coral-btn mt-4 min-h-[44px] px-6 rounded-xl text-sm font-bold"
                >
                  Pilih Menu
                </button>
              </div>
            ) : (
              <form onSubmit={handleCheckout} className="flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 no-scrollbar">
                  {submitError && (
                    <div className="p-3.5 rounded-2xl bg-[#FDECEC] border border-[#F8CACA] text-[#B42318] text-xs leading-relaxed">
                      {submitError}
                    </div>
                  )}

                  <div className="space-y-3">
                    {cart.map((item) => (
                      <div key={item.product.id} className="bg-white rounded-2xl border border-[#E0E8E3] p-3 flex gap-3 shadow-xs">
                        <div className="w-16 h-16 rounded-xl overflow-hidden bg-[#F6F9F7] shrink-0">
                          <ProductImage src={item.product.imageUrl} alt={item.product.name} className="w-full h-full" />
                        </div>
                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold text-[#0E1512] leading-snug truncate">
                              {item.product.name}
                            </p>
                            <span className="font-mono text-sm font-bold text-[#00704A] tabular-nums shrink-0">
                              {formatRupiah(item.product.price * item.qty)}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => updateCartQty(item.product.id, -1)}
                                aria-label="Kurangi"
                                className="w-7 h-7 rounded-lg bg-[#0E1512] flex items-center justify-center text-white"
                              >
                                {item.qty === 1 ? <Trash2 className="w-3.5 h-3.5" /> : <Minus className="w-3.5 h-3.5" />}
                              </button>
                              <span className="w-6 text-center font-mono text-xs font-bold tabular-nums">
                                {item.qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateCartQty(item.product.id, 1)}
                                disabled={item.qty >= item.product.stock}
                                aria-label="Tambah"
                                className="w-7 h-7 rounded-lg bg-[#00704A] text-white flex items-center justify-center disabled:opacity-40"
                              >
                                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                              </button>
                            </div>
                            <input
                              type="text"
                              maxLength={160}
                              value={item.note}
                              onChange={(e) => updateCartNote(item.product.id, e.target.value)}
                              placeholder="Catatan..."
                              className="flex-1 min-w-0 min-h-[30px] px-3 rounded-lg border border-[#DCE5DF] bg-[#F6F9F7] text-xs"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="bg-white rounded-2xl border border-[#E0E8E3] p-4 space-y-3">
                    <div className="space-y-2">
                      <span className="block text-xs font-bold text-[#0E1512]">Jenis Pesanan</span>
                      <div className="grid grid-cols-2 gap-2">
                        {(['dine_in', 'takeaway'] as OrderType[]).map((type) => (
                          <button
                            key={type}
                            type="button"
                            onClick={() => setOrderType(type)}
                            className={`min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                              orderType === type
                                ? 'bg-[#00704A] text-white'
                                : 'bg-[#F6F9F7] text-[#52635B] border border-[#E0E8E3]'
                            }`}
                          >
                            {ORDER_TYPE_LABEL[type]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {orderType === 'dine_in' && (
                        <div>
                          <label htmlFor="cust-table" className="block text-xs font-bold text-[#0E1512] mb-1">
                            Nomor Meja
                          </label>
                          <input
                            id="cust-table"
                            type="text"
                            maxLength={30}
                            value={tableLabel}
                            onChange={(e) => setTableLabel(e.target.value)}
                            placeholder="Meja 04"
                            className="w-full min-h-[40px] px-3.5 rounded-xl border border-[#DCE5DF] bg-[#F6F9F7] text-sm"
                          />
                        </div>
                      )}
                      <div className={orderType === 'takeaway' ? 'sm:col-span-2' : ''}>
                        <label htmlFor="cust-name" className="block text-xs font-bold text-[#0E1512] mb-1">
                          Nama Pemesan
                        </label>
                        <input
                          id="cust-name"
                          type="text"
                          maxLength={80}
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Agar mudah dipanggil"
                          className="w-full min-h-[40px] px-3.5 rounded-xl border border-[#DCE5DF] bg-[#F6F9F7] text-sm"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="order-note" className="block text-xs font-bold text-[#0E1512] mb-1">
                        Catatan Pesanan
                      </label>
                      <input
                        id="order-note"
                        type="text"
                        maxLength={300}
                        value={orderNote}
                        onChange={(e) => setOrderNote(e.target.value)}
                        placeholder="Es sedikit, gula terpisah, dll."
                        className="w-full min-h-[40px] px-3.5 rounded-xl border border-[#DCE5DF] bg-[#F6F9F7] text-sm"
                      />
                    </div>

                    <div className="space-y-2.5 pt-1">
                      <span className="block text-xs font-bold text-[#0E1512]">
                        Metode Pembayaran
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        {enabledMethods.map((method) => (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setPaymentMethod(method)}
                            className={`min-h-[40px] rounded-xl text-xs font-bold transition-colors ${
                              paymentMethod === method
                                ? 'bg-[#EAF4EF] text-[#00704A] border border-[#00704A]'
                                : 'bg-[#F6F9F7] text-[#52635B] border border-[#E0E8E3]'
                            }`}
                          >
                            {PAYMENT_METHOD_LABEL[method]}
                          </button>
                        ))}
                      </div>

                      <div className="p-3 rounded-xl bg-[#EAF4EF] border border-[#C6E0D3] text-xs text-[#13201A] space-y-1">
                        <p className="font-bold text-[#00704A] flex items-center gap-1.5">
                          <Info className="w-3.5 h-3.5 shrink-0" />
                          Status pembayaran dikonfirmasi kasir
                        </p>
                        {paymentMethod === 'tunai' && (
                          <p>Silakan bayar tunai di kasir dengan menyebutkan nomor pesanan Anda.</p>
                        )}
                        {paymentMethod === 'qris' && (
                          <p>{pmConfig.qrisAccountInfo || 'Pembayaran QRIS diverifikasi manual oleh kasir setelah dana diterima.'}</p>
                        )}
                        {paymentMethod === 'transfer' && (
                          <p>{pmConfig.transferBankInfo || 'Silakan tunjukkan bukti transfer ke kasir untuk konfirmasi.'}</p>
                        )}
                        {paymentMethod === 'ewallet' && (
                          <p>{pmConfig.ewalletInfo || 'Silakan konfirmasi pembayaran dompet digital kepada kasir.'}</p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Iconic Dark Obsidian Checkout Sheet */}
                <div className="ui-dark-sheet rounded-t-[28px] p-5 space-y-4 shadow-[0_-16px_30px_-18px_rgba(14,21,18,0.45)]">
                  <div className="w-10 h-1 rounded-full bg-[#00704A] mx-auto" />
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between text-white/65">
                      <span>Subtotal ({totalItems} item)</span>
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
                    type="submit"
                    disabled={submitting}
                    className="ui-coral-btn w-full min-h-[50px] rounded-xl text-sm font-bold disabled:opacity-60"
                  >
                    {submitting ? 'Mengirim Pesanan...' : 'Kirim Pesanan'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
