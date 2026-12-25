import { useEffect, useState } from 'react';
import { History, Package, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Business, Category, Ingredient, MemberRole, Product, RecipeItem, StockLog } from '../../types/pos';
import { formatDateTimeId, formatRupiah, PRODUCT_IMAGE_PRESETS, safeImageUrl } from '../../lib/constants';
import {
  adjustProductStock,
  deleteCategory,
  deleteProduct,
  listStockLogs,
  saveCategory,
  saveProduct,
  seedStarterCatalog,
} from '../../lib/db';
import { parseUserFriendlyError } from '../../lib/firebase';
import { CATEGORY_PHOTO_UPLOAD_OPTIONS, PRODUCT_PHOTO_UPLOAD_OPTIONS } from '../../lib/imageUpload';
import { ImageUploadField } from '../ui/ImageUploadField';
import { ProductImage } from '../ui/ProductImage';

interface ProductsViewProps {
  business: Business;
  categories: Category[];
  products: Product[];
  ingredients: Ingredient[];
  role: MemberRole;
  actorUid: string;
  actorName: string;
  onRefresh: () => Promise<void>;
}

export function ProductsView({
  business,
  categories,
  products,
  ingredients,
  role,
  actorUid,
  actorName,
  onRefresh,
}: ProductsViewProps) {
  const isOwner = role === 'owner';
  const [tab, setTab] = useState<'products' | 'categories' | 'logs'>('products');
  const [stockLogs, setStockLogs] = useState<StockLog[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Product modal state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [pName, setPName] = useState('');
  const [pCatId, setPCatId] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pPrice, setPPrice] = useState('25000');
  const [pStock, setPStock] = useState('20');
  const [pLowStock, setPLowStock] = useState('5');
  const [pSku, setPSku] = useState('');
  const [pImageUrl, setPImageUrl] = useState(PRODUCT_IMAGE_PRESETS[0].url);
  const [pAvailable, setPAvailable] = useState(true);
  const [pActive, setPActive] = useState(true);
  const [pRecipe, setPRecipe] = useState<RecipeItem[]>([]);
  const [pickIngId, setPickIngId] = useState('');
  const [pickIngAmount, setPickIngAmount] = useState('');

  // Quick stock adjustment modal
  const [stockTarget, setStockTarget] = useState<Product | null>(null);
  const [stockValue, setStockValue] = useState('');
  const [stockNote, setStockNote] = useState('');

  // Category form state
  const [catName, setCatName] = useState('');
  const [catImageUrl, setCatImageUrl] = useState('');
  const [editingCat, setEditingCat] = useState<Category | null>(null);

  useEffect(() => {
    if (tab === 'logs') {
      void listStockLogs(business.id).then(setStockLogs).catch(() => setStockLogs([]));
    }
  }, [tab, business.id]);

  const openNewProduct = () => {
    setEditingProduct(null);
    setPName('');
    setPCatId(categories[0]?.id || '');
    setPDesc('');
    setPPrice('25000');
    setPStock('20');
    setPLowStock('5');
    setPSku('');
    setPImageUrl(PRODUCT_IMAGE_PRESETS[0].url);
    setPAvailable(true);
    setPActive(true);
    setPRecipe([]);
    setPickIngId(ingredients[0]?.id || '');
    setPickIngAmount('');
    setErrorMsg('');
    setProductModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setPName(p.name);
    setPCatId(p.categoryId);
    setPDesc(p.description || '');
    setPPrice(String(p.price));
    setPStock(String(p.stock));
    setPLowStock(String(p.lowStockThreshold));
    setPSku(p.sku || '');
    setPImageUrl(p.imageUrl || '');
    setPAvailable(p.isAvailable);
    setPActive(p.isActive);
    setPRecipe(p.recipeItems ? [...p.recipeItems] : []);
    setPickIngId(ingredients[0]?.id || '');
    setPickIngAmount('');
    setErrorMsg('');
    setProductModalOpen(true);
  };

  const handleAddRecipeItem = () => {
    const ing = ingredients.find((i) => i.id === pickIngId);
    const amt = Number(pickIngAmount);
    if (!ing || !Number.isFinite(amt) || amt <= 0) return;
    setPRecipe((prev) => {
      const idx = prev.findIndex((r) => r.ingredientId === ing.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], amount: amt };
        return next;
      }
      if (prev.length >= 15) return prev;
      return [
        ...prev,
        { ingredientId: ing.id, ingredientName: ing.name, unit: ing.unit, amount: amt },
      ];
    });
    setPickIngAmount('');
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setErrorMsg('');
    const cat = categories.find((c) => c.id === pCatId);
    if (!cat) {
      setErrorMsg('Pilih kategori produk terlebih dahulu.');
      return;
    }
    setBusy(true);
    try {
      await saveProduct({
        businessId: business.id,
        id: editingProduct?.id,
        categoryId: cat.id,
        categoryName: cat.name,
        name: pName,
        description: pDesc,
        price: Number(pPrice),
        stock: Number(pStock),
        lowStockThreshold: Number(pLowStock),
        sku: pSku,
        imageUrl: pImageUrl,
        recipeItems: pRecipe.length > 0 ? pRecipe : undefined,
        isAvailable: pAvailable,
        isActive: pActive,
        sortOrder: editingProduct?.sortOrder ?? products.length + 1,
      });
      setProductModalOpen(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Gagal menyimpan produk.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    if (!isOwner) return;
    setErrorMsg('');
    setBusy(true);
    try {
      await deleteProduct(business.id, p.id);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Gagal menghapus produk.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockTarget) return;
    setErrorMsg('');
    setBusy(true);
    try {
      await adjustProductStock({
        businessId: business.id,
        productId: stockTarget.id,
        newStock: Number(stockValue),
        note: stockNote,
        actorUid,
        actorName,
      });
      setStockTarget(null);
      setStockNote('');
      await onRefresh();
      if (tab === 'logs') setStockLogs(await listStockLogs(business.id));
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Gagal memperbarui stok.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !catName.trim()) return;
    setErrorMsg('');
    setBusy(true);
    try {
      await saveCategory({
        businessId: business.id,
        id: editingCat?.id,
        name: catName,
        imageUrl: catImageUrl,
        sortOrder: editingCat?.sortOrder ?? categories.length + 1,
        isActive: editingCat?.isActive ?? true,
      });
      setCatName('');
      setCatImageUrl('');
      setEditingCat(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Gagal menyimpan kategori.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSeedStarter = async () => {
    if (!isOwner) return;
    setBusy(true);
    setErrorMsg('');
    try {
      await seedStarterCatalog(business.id);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Gagal menambahkan menu contoh.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#0E1512]">
            Katalog &amp; Stok Produk
          </h1>
          <p className="text-sm text-[#52635B]">
            {isOwner
              ? 'Kelola kategori, foto, harga, ketersediaan, dan stok sederhana produk.'
              : 'Lihat daftar produk dan stok. Perubahan harga hanya dapat dilakukan oleh Owner.'}
          </p>
        </div>

        {isOwner && tab === 'products' && (
          <div className="flex gap-2">
            {products.length === 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSeedStarter}
                className="min-h-[44px] px-4 rounded-xl border border-[#DCE5DF] bg-white text-sm font-medium text-[#0E1512] hover:bg-[#EAF4EF]"
              >
                Isi Menu Contoh
              </button>
            )}
            <button
              type="button"
              onClick={openNewProduct}
              disabled={categories.length === 0}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 rounded-xl bg-[#00704A] text-white text-sm font-semibold hover:bg-[#005A3B] disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              Tambah Produk
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-[#FDECEC] border border-[#F8CACA] text-[#B42318] text-sm">
          {errorMsg}
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#E6ECE8] rounded-xl self-start w-fit">
        {[
          { id: 'products', label: `Produk (${products.length})` },
          { id: 'categories', label: `Kategori (${categories.length})` },
          { id: 'logs', label: 'Riwayat Stok' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              tab === t.id
                ? 'bg-white text-[#00704A] shadow-xs'
                : 'text-[#52635B] hover:text-[#0E1512]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'products' && (
        <>
          {categories.length === 0 && isOwner && (
            <div className="p-4 rounded-xl bg-[#FEF3C7] border border-[#FDE68A] text-sm text-[#92400E]">
              Tambahkan minimal satu kategori terlebih dahulu di tab <strong>Kategori</strong>, atau klik <strong>Isi Menu Contoh</strong>.
            </div>
          )}
          <div className="bg-white border border-[#E0E8E3] rounded-2xl overflow-hidden">
            {products.length === 0 ? (
              <div className="p-12 text-center text-sm text-[#52635B] space-y-2">
                <Package className="w-8 h-8 text-[#C6E0D3] mx-auto" />
                <p>Belum ada produk di katalog Anda.</p>
              </div>
            ) : (
              <div className="w-full overflow-x-auto no-scrollbar">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-[#F2F5F3] text-[11px] uppercase tracking-wider text-[#52635B] border-b border-[#E0E8E3]">
                    <tr>
                      <th className="text-left font-bold px-4 py-3">Produk</th>
                      <th className="hidden md:table-cell text-left font-bold px-3 py-3">Kategori</th>
                      <th className="hidden sm:table-cell text-right font-bold px-3 py-3 whitespace-nowrap">Harga</th>
                      <th className="text-right font-bold px-3 py-3 whitespace-nowrap">Stok</th>
                      <th className="hidden sm:table-cell text-left font-bold px-3 py-3">Status</th>
                      <th className="text-right font-bold px-4 py-3 whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6ECE8]">
                    {products.map((p) => {
                      const isEmpty = !p.isAvailable || p.stock <= 0;
                      const isLow = !isEmpty && p.stock <= p.lowStockThreshold;
                      return (
                        <tr key={p.id} className="hover:bg-[#F6F9F7] transition-colors">
                          <td className="px-4 py-3 align-middle">
                            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                              <ProductImage
                                src={p.imageUrl}
                                alt={p.name}
                                className="w-10 h-10 rounded-lg shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-bold text-[#0E1512] truncate max-w-[130px] sm:max-w-[220px]">
                                  {p.name}
                                </p>
                                <p className="text-[11px] text-[#7A8B83] truncate sm:hidden mt-0.5">
                                  <span className="font-mono text-[#0E1512] font-semibold">{formatRupiah(p.price)}</span>
                                  {' · '}
                                  <span className={isEmpty ? 'text-[#B42318]' : isLow ? 'text-[#9A5B13]' : 'text-[#00704A]'}>
                                    {!p.isActive ? 'Disembunyikan' : isEmpty ? 'Habis' : isLow ? 'Menipis' : 'Tersedia'}
                                  </span>
                                </p>
                                <p className="hidden sm:block md:hidden text-[11px] text-[#7A8B83] truncate mt-0.5">
                                  {p.categoryName}
                                </p>
                                {p.sku && (
                                  <p className="hidden md:block font-mono text-[10px] text-[#7A8B83] mt-0.5">{p.sku}</p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="hidden md:table-cell px-3 py-3 text-xs text-[#52635B] whitespace-nowrap align-middle">
                            {p.categoryName}
                          </td>
                          <td className="hidden sm:table-cell px-3 py-3 text-right font-mono font-semibold text-[#0E1512] tabular-nums whitespace-nowrap align-middle">
                            {formatRupiah(p.price)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap align-middle">
                            <span
                              className={
                                p.stock <= 0
                                  ? 'text-[#B42318] font-extrabold'
                                  : p.stock <= p.lowStockThreshold
                                    ? 'text-[#9A5B13] font-bold'
                                    : 'text-[#0E1512] font-semibold'
                              }
                            >
                              {p.stock}
                            </span>
                          </td>
                          <td className="hidden sm:table-cell px-3 py-3 whitespace-nowrap text-xs align-middle">
                            {!p.isActive ? (
                              <span className="inline-block px-2 py-0.5 rounded-lg bg-[#F2F5F3] text-[#7A8B83] border border-[#DCE5DF] text-[10px] font-bold">
                                Tersembunyi
                              </span>
                            ) : isEmpty ? (
                              <span className="inline-block px-2 py-0.5 rounded-lg bg-[#FDECEC] text-[#B42318] border border-[#F8CACA] text-[10px] font-bold">
                                Habis
                              </span>
                            ) : isLow ? (
                              <span className="inline-block px-2 py-0.5 rounded-lg bg-[#FDF4E7] text-[#9A5B13] border border-[#F2D5A7] text-[10px] font-bold">
                                Menipis
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded-lg bg-[#EAF4EF] text-[#005A3B] border border-[#C6E0D3] text-[10px] font-bold">
                                Tersedia
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap align-middle">
                            <div className="inline-flex items-center justify-end gap-1">
                              {(isOwner || role === 'kasir') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setStockTarget(p);
                                    setStockValue(String(p.stock));
                                    setStockNote('');
                                  }}
                                  className="min-h-[32px] px-2 sm:px-2.5 rounded-lg text-[11px] font-bold border border-[#DCE5DF] bg-[#EAF4EF] text-[#005A3B] hover:bg-[#D7EBE2]"
                                >
                                  Stok
                                </button>
                              )}
                              {isOwner && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditProduct(p)}
                                    title={`Ubah ${p.name}`}
                                    aria-label={`Ubah ${p.name}`}
                                    className="w-8 h-8 rounded-lg border border-[#DCE5DF] bg-white flex items-center justify-center text-[#52635B] hover:bg-[#EAF4EF] hover:text-[#00704A] shrink-0"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteProduct(p)}
                                    title={`Hapus ${p.name}`}
                                    aria-label={`Hapus ${p.name}`}
                                    className="w-8 h-8 rounded-lg border border-[#DCE5DF] bg-white flex items-center justify-center text-[#7A8B83] hover:bg-[#FDECEC] hover:text-[#B42318] shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {tab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {isOwner && (
            <form
              onSubmit={handleSaveCategory}
              className="lg:col-span-5 bg-white border border-[#E0E8E3] rounded-2xl p-6 space-y-4 h-fit"
            >
              <h2 className="font-semibold text-base text-[#0E1512]">
                {editingCat ? 'Ubah Kategori' : 'Tambah Kategori Baru'}
              </h2>
              <div>
                <label htmlFor="cat-name" className="block text-xs font-medium text-[#52635B] mb-1.5">
                  Nama Kategori
                </label>
                <input
                  id="cat-name"
                  type="text"
                  required
                  maxLength={60}
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Contoh: Minuman Dingin"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
                />
              </div>
              <ImageUploadField
                label="Foto Kategori (opsional)"
                helperText="Ambil dari galeri HP/komputer (JPG, PNG, WebP). Tampil di tombol kategori POS & katalog."
                value={catImageUrl}
                onChange={setCatImageUrl}
                options={CATEGORY_PHOTO_UPLOAD_OPTIONS}
                variant="circle"
                emptyLabel="Pilih dari Galeri"
              />
              <div className="flex gap-2">
                {editingCat && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCat(null);
                      setCatName('');
                      setCatImageUrl('');
                    }}
                    className="min-h-[44px] px-4 rounded-xl border border-[#DCE5DF] text-sm text-[#0E1512]"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#00704A] text-white text-sm font-semibold hover:bg-[#005A3B]"
                >
                  {editingCat ? 'Simpan Perubahan' : 'Simpan Kategori'}
                </button>
              </div>
            </form>
          )}

          <div className={`${isOwner ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white border border-[#E0E8E3] rounded-2xl divide-y divide-[#E6ECE8]`}>
            {categories.length === 0 ? (
              <p className="p-8 text-center text-sm text-[#52635B]">Belum ada kategori.</p>
            ) : (
              categories.map((cat) => {
                const catThumb = safeImageUrl(cat.imageUrl);
                return (
                  <div key={cat.id} className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-full overflow-hidden border border-[#DCE5DF] bg-[#EAF4EF] text-[#00704A] flex items-center justify-center font-display font-extrabold text-sm shrink-0">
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
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-[#0E1512] truncate">{cat.name}</p>
                        <p className="text-xs text-[#52635B]">
                          {products.filter((p) => p.categoryId === cat.id).length} produk
                        </p>
                      </div>
                    </div>
                    {isOwner && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCat(cat);
                            setCatName(cat.name);
                            setCatImageUrl(cat.imageUrl || '');
                          }}
                          aria-label={`Ubah kategori ${cat.name}`}
                          className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#0E1512] hover:bg-[#EAF4EF] hover:text-[#00704A]"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await deleteCategory(business.id, cat.id);
                              await onRefresh();
                            } catch (err) {
                              setErrorMsg(parseUserFriendlyError(err));
                            } finally {
                              setBusy(false);
                            }
                          }}
                          aria-label={`Hapus kategori ${cat.name}`}
                          className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#B42318] hover:bg-[#FDECEC]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="bg-white border border-[#E0E8E3] rounded-2xl overflow-hidden">
          {stockLogs.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#52635B]">
              <History className="w-8 h-8 text-[#C6E0D3] mx-auto mb-2" />
              Belum ada riwayat perubahan stok.
            </div>
          ) : (
            <div className="w-full overflow-x-auto no-scrollbar">
              <table className="w-full text-xs">
                <thead className="bg-[#F2F5F3] text-[11px] uppercase tracking-wider text-[#52635B] border-b border-[#E0E8E3]">
                  <tr>
                    <th className="hidden md:table-cell text-left font-bold px-4 py-3">Waktu</th>
                    <th className="text-left font-bold px-4 py-3">Produk</th>
                    <th className="text-right font-bold px-3 py-3 whitespace-nowrap">Perubahan</th>
                    <th className="text-right font-bold px-4 py-3 whitespace-nowrap">Akhir</th>
                    <th className="hidden sm:table-cell text-left font-bold px-3 py-3">Alasan</th>
                    <th className="hidden lg:table-cell text-left font-bold px-4 py-3">Petugas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6ECE8]">
                  {stockLogs.map((log) => {
                    const reasonText =
                      log.reason === 'sale'
                        ? `Penjualan ${log.orderNumber || ''}`
                        : log.reason === 'cancel_restore'
                          ? `Pembatalan ${log.orderNumber || ''}`
                          : log.note || 'Penyesuaian manual';
                    return (
                      <tr key={log.id} className="hover:bg-[#F6F9F7]">
                        <td className="hidden md:table-cell px-4 py-3 font-mono whitespace-nowrap text-[#52635B]">
                          {formatDateTimeId(log.createdAt ? log.createdAt.toDate() : null)}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#0E1512] truncate max-w-[150px] sm:max-w-[220px]">
                            {log.productName}
                          </p>
                          <p className="md:hidden text-[10px] text-[#7A8B83] mt-0.5 truncate max-w-[180px]">
                            <span className="sm:hidden">{reasonText} · </span>
                            {formatDateTimeId(log.createdAt ? log.createdAt.toDate() : null)}
                          </p>
                        </td>
                        <td
                          className={`px-3 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            log.changeQty < 0 ? 'text-[#B42318]' : 'text-[#00704A]'
                          }`}
                        >
                          {log.changeQty > 0 ? `+${log.changeQty}` : log.changeQty}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-[#0E1512] tabular-nums whitespace-nowrap">
                          {log.newStock}
                        </td>
                        <td className="hidden sm:table-cell px-3 py-3 text-[#52635B]">{reasonText}</td>
                        <td className="hidden lg:table-cell px-4 py-3 text-[#52635B]">{log.actorName}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Product Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1512]/65 backdrop-blur-xs p-4">
          <div className="bg-white border border-[#E0E8E3] rounded-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#E0E8E3]">
              <h2 className="font-display text-2xl font-bold text-[#0E1512]">
                {editingProduct ? 'Ubah Produk' : 'Tambah Produk Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#52635B] hover:bg-[#EAF4EF]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#52635B] mb-1">Nama Produk *</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52635B] mb-1">Kategori *</label>
                  <select
                    required
                    value={pCatId}
                    onChange={(e) => setPCatId(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52635B] mb-1">Deskripsi</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                  className="w-full p-3 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52635B] mb-1">Harga (Rp) *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={pPrice}
                    onChange={(e) => setPPrice(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DCE5DF] bg-white text-sm font-mono tabular-nums focus:border-[#00704A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52635B] mb-1">Stok *</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={pStock}
                    onChange={(e) => setPStock(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DCE5DF] bg-white text-sm font-mono tabular-nums focus:border-[#00704A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52635B] mb-1">Batas Menipis</label>
                  <input
                    type="number"
                    min={0}
                    value={pLowStock}
                    onChange={(e) => setPLowStock(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DCE5DF] bg-white text-sm font-mono tabular-nums focus:border-[#00704A]"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <ImageUploadField
                  label="Foto Produk"
                  helperText="Unggah langsung dari galeri HP/komputer (JPG, PNG, WebP). Otomatis dikompresi agar hemat penyimpanan."
                  value={pImageUrl}
                  onChange={setPImageUrl}
                  options={PRODUCT_PHOTO_UPLOAD_OPTIONS}
                  variant="landscape"
                  emptyLabel="Unggah Foto Produk"
                />
                <div className="space-y-1">
                  <p className="text-[11px] font-medium text-[#7A8B83]">Atau pilih contoh cepat:</p>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {PRODUCT_IMAGE_PRESETS.map((preset) => (
                      <button
                        key={preset.url}
                        type="button"
                        onClick={() => setPImageUrl(preset.url)}
                        className={`w-16 h-12 rounded-lg overflow-hidden border-2 shrink-0 transition-colors ${
                          pImageUrl === preset.url ? 'border-[#00704A]' : 'border-transparent hover:border-[#C6E0D3]'
                        }`}
                        title={preset.label}
                      >
                        <img src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Recipe / Ingredient linkage */}
              <div className="p-3.5 rounded-xl bg-[#F6F9F7] border border-[#E0E8E3] space-y-2.5">
                <div>
                  <p className="text-xs font-bold text-[#0E1512]">Resep / Bahan Baku per 1 Porsi (Opsional)</p>
                  <p className="text-[11px] text-[#52635B]">
                    Stok bahan akan berkurang otomatis setiap transaksi selesai.
                  </p>
                </div>
                {ingredients.length === 0 ? (
                  <p className="text-[11px] text-[#7A8B83]">
                    Tambahkan bahan baku di menu Bahan Baku terlebih dahulu untuk menghubungkan resep.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={pickIngId}
                        onChange={(e) => setPickIngId(e.target.value)}
                        className="flex-1 min-h-[38px] px-2.5 rounded-lg border border-[#DCE5DF] bg-white text-xs"
                      >
                        {ingredients
                          .filter((i) => i.isActive)
                          .map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.name} ({i.unit})
                            </option>
                          ))}
                      </select>
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        value={pickIngAmount}
                        onChange={(e) => setPickIngAmount(e.target.value)}
                        placeholder="Takaran"
                        className="sm:w-28 min-h-[38px] px-2.5 rounded-lg border border-[#DCE5DF] bg-white text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={handleAddRecipeItem}
                        className="min-h-[38px] px-3 rounded-lg bg-[#00704A] text-white text-xs font-bold hover:bg-[#005A3B] shrink-0"
                      >
                        + Tambah
                      </button>
                    </div>
                    {pRecipe.length > 0 && (
                      <div className="space-y-1.5">
                        {pRecipe.map((r) => (
                          <div
                            key={r.ingredientId}
                            className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-white border border-[#E0E8E3] text-xs"
                          >
                            <span className="font-semibold text-[#0E1512] truncate">
                              {r.ingredientName}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-[#00704A] font-bold">
                                {r.amount} {r.unit}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPRecipe((prev) =>
                                    prev.filter((item) => item.ingredientId !== r.ingredientId),
                                  )
                                }
                                aria-label={`Hapus ${r.ingredientName}`}
                                className="text-[#7A8B83] hover:text-[#B42318]"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="flex flex-wrap gap-5 pt-1">
                <label className="flex items-center gap-2 text-sm text-[#0E1512]">
                  <input
                    type="checkbox"
                    checked={pAvailable}
                    onChange={(e) => setPAvailable(e.target.checked)}
                    className="w-4 h-4 accent-[#00704A]"
                  />
                  Tersedia untuk dipesan
                </label>
                <label className="flex items-center gap-2 text-sm text-[#0E1512]">
                  <input
                    type="checkbox"
                    checked={pActive}
                    onChange={(e) => setPActive(e.target.checked)}
                    className="w-4 h-4 accent-[#00704A]"
                  />
                  Tampilkan di katalog publik
                </label>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="flex-1 min-h-[46px] rounded-xl border border-[#DCE5DF] text-sm font-medium text-[#0E1512]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 min-h-[46px] rounded-xl bg-[#00704A] text-white text-sm font-semibold hover:bg-[#005A3B]"
                >
                  {busy ? 'Menyimpan...' : 'Simpan Produk'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {stockTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1512]/65 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveStock}
            className="bg-white border border-[#E0E8E3] rounded-2xl w-full max-w-sm p-6 space-y-4 shadow-2xl"
          >
            <h2 className="font-display text-2xl font-bold text-[#0E1512]">
              Sesuaikan Stok
            </h2>
            <p className="text-sm text-[#52635B]">
              <strong>{stockTarget.name}</strong> (saat ini: <span className="font-mono">{stockTarget.stock}</span>)
            </p>
            <div>
              <label className="block text-xs font-medium text-[#52635B] mb-1">Jumlah Stok Baru</label>
              <input
                type="number"
                min={0}
                required
                value={stockValue}
                onChange={(e) => setStockValue(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white font-mono text-lg font-semibold focus:border-[#00704A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52635B] mb-1">Catatan (opsional)</label>
              <input
                type="text"
                maxLength={200}
                value={stockNote}
                onChange={(e) => setStockNote(e.target.value)}
                placeholder="Restok pagi / opname"
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setStockTarget(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#DCE5DF] text-sm font-medium text-[#0E1512]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[44px] rounded-xl bg-[#00704A] text-white text-sm font-semibold hover:bg-[#005A3B]"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
