import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Boxes,
  History,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Business,
  Ingredient,
  IngredientLog,
  IngredientLogReason,
  IngredientUnit,
  MemberRole,
  Product,
} from '../../types/pos';
import { formatDateTimeId, formatRupiah } from '../../lib/constants';
import {
  adjustIngredientStock,
  deleteIngredient,
  listIngredientLogs,
  saveIngredient,
  seedStarterIngredients,
} from '../../lib/db';
import { parseUserFriendlyError } from '../../lib/firebase';

interface IngredientsViewProps {
  business: Business;
  ingredients: Ingredient[];
  products: Product[];
  role: MemberRole;
  actorUid: string;
  actorName: string;
  onRefresh: () => Promise<void>;
}

const UNIT_OPTIONS: { value: IngredientUnit; label: string }[] = [
  { value: 'gram', label: 'Gram (gr)' },
  { value: 'ml', label: 'Mililiter (ml)' },
  { value: 'pcs', label: 'Pcs / Buah' },
  { value: 'kg', label: 'Kilogram (kg)' },
  { value: 'liter', label: 'Liter (L)' },
  { value: 'pack', label: 'Pack' },
  { value: 'sachet', label: 'Sachet' },
];

const REASON_META: Record<IngredientLogReason, { label: string; className: string }> = {
  restock: { label: 'Restok Masuk', className: 'bg-[#EAF4EF] text-[#005A3B] border-[#C6E0D3]' },
  usage: { label: 'Pemakaian', className: 'bg-[#EEF2F6] text-[#334155] border-[#CBD5E1]' },
  waste: { label: 'Rusak / Buang', className: 'bg-[#FDECEC] text-[#B42318] border-[#F8CACA]' },
  adjust: { label: 'Penyesuaian', className: 'bg-[#FDF4E7] text-[#9A5B13] border-[#F2D5A7]' },
};

function formatQty(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

export function IngredientsView({
  business,
  ingredients,
  products,
  role,
  actorUid,
  actorName,
  onRefresh,
}: IngredientsViewProps) {
  const isOwner = role === 'owner';
  const canAdjust = role === 'owner' || role === 'kasir';

  const [tab, setTab] = useState<'list' | 'logs'>('list');
  const [filter, setFilter] = useState<'all' | 'low' | 'empty'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [logs, setLogs] = useState<IngredientLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Create / edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Ingredient | null>(null);
  const [fName, setFName] = useState('');
  const [fUnit, setFUnit] = useState<IngredientUnit>('gram');
  const [fStock, setFStock] = useState('0');
  const [fMinStock, setFMinStock] = useState('100');
  const [fCost, setFCost] = useState('');
  const [fSupplier, setFSupplier] = useState('');

  // Quick stock adjust modal
  const [adjustTarget, setAdjustTarget] = useState<Ingredient | null>(null);
  const [adjustMode, setAdjustMode] = useState<'restock' | 'subtract' | 'waste' | 'set'>('restock');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustNote, setAdjustNote] = useState('');

  useEffect(() => {
    if (tab !== 'logs') return;
    setLoadingLogs(true);
    void listIngredientLogs(business.id)
      .then(setLogs)
      .catch(() => setLogs([]))
      .finally(() => setLoadingLogs(false));
  }, [tab, business.id]);

  // Count how many active menu items use each ingredient
  const usageCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      if (!p.isActive || !p.recipeItems) continue;
      for (const r of p.recipeItems) {
        map.set(r.ingredientId, (map.get(r.ingredientId) || 0) + 1);
      }
    }
    return map;
  }, [products]);

  const stats = useMemo(() => {
    const active = ingredients.filter((i) => i.isActive);
    const empty = active.filter((i) => i.stock <= 0).length;
    const low = active.filter((i) => i.stock > 0 && i.stock <= i.minStock).length;
    const safe = active.length - empty - low;
    return { total: active.length, safe, low, empty };
  }, [ingredients]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ingredients.filter((i) => {
      if (!i.isActive) return false;
      const qOk =
        !q || i.name.toLowerCase().includes(q) || (i.supplier || '').toLowerCase().includes(q);
      if (!qOk) return false;
      if (filter === 'empty') return i.stock <= 0;
      if (filter === 'low') return i.stock > 0 && i.stock <= i.minStock;
      return true;
    });
  }, [ingredients, searchQuery, filter]);

  const openNew = () => {
    setEditing(null);
    setFName('');
    setFUnit('gram');
    setFStock('500');
    setFMinStock('100');
    setFCost('');
    setFSupplier('');
    setErrorMsg('');
    setModalOpen(true);
  };

  const openEdit = (ing: Ingredient) => {
    setEditing(ing);
    setFName(ing.name);
    setFUnit(ing.unit);
    setFStock(String(ing.stock));
    setFMinStock(String(ing.minStock));
    setFCost(ing.costPerUnit !== undefined ? String(ing.costPerUnit) : '');
    setFSupplier(ing.supplier || '');
    setErrorMsg('');
    setModalOpen(true);
  };

  const openAdjust = (ing: Ingredient, mode: 'restock' | 'subtract' | 'waste' | 'set' = 'restock') => {
    setAdjustTarget(ing);
    setAdjustMode(mode);
    setAdjustAmount(mode === 'set' ? String(ing.stock) : '');
    setAdjustNote('');
    setErrorMsg('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !fName.trim()) return;
    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      await saveIngredient({
        businessId: business.id,
        id: editing?.id,
        name: fName,
        unit: fUnit,
        stock: Number(fStock),
        minStock: Number(fMinStock),
        costPerUnit: fCost.trim() ? Number(fCost) : undefined,
        supplier: fSupplier,
        isActive: true,
      });
      setModalOpen(false);
      setInfoMsg(editing ? 'Data bahan baku diperbarui.' : 'Bahan baku baru berhasil ditambahkan.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Bahan baku belum berhasil disimpan.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (ing: Ingredient) => {
    if (!isOwner) return;
    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      await deleteIngredient(business.id, ing.id);
      setInfoMsg(`${ing.name} dihapus dari daftar bahan baku.`);
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Bahan baku belum bisa dihapus.'));
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || !canAdjust) return;
    const num = Math.max(0, Number(adjustAmount) || 0);
    let nextStock = adjustTarget.stock;
    let reason: IngredientLogReason = 'adjust';

    if (adjustMode === 'restock') {
      nextStock = adjustTarget.stock + num;
      reason = 'restock';
    } else if (adjustMode === 'subtract') {
      nextStock = Math.max(0, adjustTarget.stock - num);
      reason = 'usage';
    } else if (adjustMode === 'waste') {
      nextStock = Math.max(0, adjustTarget.stock - num);
      reason = 'waste';
    } else {
      nextStock = num;
      reason = 'adjust';
    }

    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      await adjustIngredientStock({
        businessId: business.id,
        ingredientId: adjustTarget.id,
        newStock: nextStock,
        reason,
        note: adjustNote,
        actorUid,
        actorName,
      });
      setAdjustTarget(null);
      setInfoMsg(`Stok ${adjustTarget.name} diperbarui menjadi ${formatQty(nextStock)} ${adjustTarget.unit}.`);
      await onRefresh();
      if (tab === 'logs') setLogs(await listIngredientLogs(business.id));
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Stok bahan baku belum bisa diperbarui.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSeedStarter = async () => {
    if (!isOwner) return;
    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      await seedStarterIngredients(business.id);
      setInfoMsg('Contoh bahan baku berhasil ditambahkan. Hubungkan ke resep menu di halaman Katalog.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Contoh bahan baku belum bisa dimuat.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold text-[#0E1512]">
            Stok <span className="text-[#00704A]">Bahan Baku</span>
          </h1>
          <p className="text-sm text-[#52635B]">
            Pantau stok bahan produksi, catat barang masuk/keluar, dan sambungkan ke resep menu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOwner && ingredients.length === 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSeedStarter()}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl bg-white border border-[#DCE5DF] text-xs font-bold text-[#00704A] hover:bg-[#EAF4EF] disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              Muat Contoh Bahan
            </button>
          )}
          {isOwner && (
            <button
              type="button"
              onClick={openNew}
              className="ui-coral-btn min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl text-sm font-bold"
            >
              <Plus className="w-4 h-4" />
              Tambah Bahan
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-[#FDECEC] border border-[#F8CACA] text-[#B42318] text-sm font-medium">
          {errorMsg}
        </div>
      )}
      {infoMsg && (
        <div className="p-3.5 rounded-2xl bg-[#EAF4EF] border border-[#C6E0D3] text-[#005A3B] text-sm font-medium">
          {infoMsg}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="ui-card p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#7A8B83]">Total Bahan</p>
          <p className="font-mono text-2xl font-extrabold text-[#0E1512] mt-1 tabular-nums">{stats.total}</p>
        </div>
        <div className="ui-card p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#00704A]">Stok Aman</p>
          <p className="font-mono text-2xl font-extrabold text-[#00704A] mt-1 tabular-nums">{stats.safe}</p>
        </div>
        <div className="ui-card p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#9A5B13]">Hampir Habis</p>
          <p className="font-mono text-2xl font-extrabold text-[#9A5B13] mt-1 tabular-nums">{stats.low}</p>
        </div>
        <div className="ui-card p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#B42318]">Habis</p>
          <p className="font-mono text-2xl font-extrabold text-[#B42318] mt-1 tabular-nums">{stats.empty}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-white border border-[#DCE5DF] p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab('list')}
            className={`min-h-[38px] inline-flex items-center gap-2 px-4 rounded-lg text-xs font-bold transition-colors ${
              tab === 'list' ? 'bg-[#00704A] text-white' : 'text-[#52635B] hover:text-[#0E1512]'
            }`}
          >
            <Boxes className="w-4 h-4" />
            Daftar Bahan
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`min-h-[38px] inline-flex items-center gap-2 px-4 rounded-lg text-xs font-bold transition-colors ${
              tab === 'logs' ? 'bg-[#00704A] text-white' : 'text-[#52635B] hover:text-[#0E1512]'
            }`}
          >
            <History className="w-4 h-4" />
            Riwayat Stok
          </button>
        </div>

        {tab === 'list' && (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-none sm:w-64">
              <Search className="w-4 h-4 text-[#7A8B83] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari bahan atau pemasok..."
                className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-white border border-[#DCE5DF] text-xs text-[#0E1512]"
              />
            </div>
            {(['all', 'low', 'empty'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold border transition-colors ${
                  filter === f
                    ? 'bg-[#0E1512] text-white border-[#0E1512]'
                    : 'bg-white text-[#52635B] border-[#DCE5DF] hover:border-[#00704A]/40'
                }`}
              >
                {f === 'all' ? 'Semua' : f === 'low' ? 'Hampir Habis' : 'Habis'}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Content */}
      {tab === 'list' ? (
        filtered.length === 0 ? (
          <div className="ui-card p-10 text-center space-y-2">
            <span className="w-12 h-12 rounded-2xl bg-[#EAF4EF] text-[#00704A] flex items-center justify-center mx-auto">
              <Boxes className="w-5 h-5" />
            </span>
            <p className="text-sm font-bold text-[#0E1512]">
              {ingredients.length === 0
                ? 'Belum ada data bahan baku'
                : 'Tidak ada bahan yang cocok dengan filter'}
            </p>
            <p className="text-xs text-[#7A8B83] max-w-md mx-auto">
              {ingredients.length === 0
                ? 'Tambahkan bahan seperti biji kopi, susu, gula, atau kemasan agar kasir mendapat peringatan otomatis saat stok mulai menipis.'
                : 'Ubah kata kunci pencarian atau pilih filter "Semua".'}
            </p>
          </div>
        ) : (
          <div className="bg-white border border-[#E0E8E3] rounded-2xl overflow-hidden">
            <div className="w-full overflow-x-auto no-scrollbar">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-[#F2F5F3] border-b border-[#E0E8E3] text-[11px] text-[#52635B] uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 font-bold">Bahan Baku</th>
                    <th className="hidden md:table-cell px-3 py-3 font-bold">Pemasok</th>
                    <th className="px-3 py-3 font-bold text-right whitespace-nowrap">Stok</th>
                    <th className="hidden sm:table-cell px-3 py-3 font-bold text-right whitespace-nowrap">Batas Min.</th>
                    <th className="hidden lg:table-cell px-3 py-3 font-bold text-right whitespace-nowrap">Harga / Satuan</th>
                    <th className="hidden sm:table-cell px-3 py-3 font-bold">Status</th>
                    <th className="px-4 py-3 font-bold text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6ECE8]">
                  {filtered.map((ing) => {
                    const isEmpty = ing.stock <= 0;
                    const isLow = !isEmpty && ing.stock <= ing.minStock;
                    const linkedMenus = usageCountMap.get(ing.id) || 0;
                    const statusLabel = isEmpty ? 'Habis' : isLow ? 'Hampir Habis' : 'Aman';
                    const statusClass = isEmpty
                      ? 'bg-[#FDECEC] text-[#B42318] border-[#F8CACA]'
                      : isLow
                        ? 'bg-[#FDF4E7] text-[#9A5B13] border-[#F2D5A7]'
                        : 'bg-[#EAF4EF] text-[#005A3B] border-[#C6E0D3]';

                    return (
                      <tr key={ing.id} className="hover:bg-[#F6F9F7] transition-colors">
                        <td className="px-4 py-3 align-middle">
                          <div className="min-w-0">
                            <p className="font-bold text-[#0E1512] truncate max-w-[160px] sm:max-w-[240px]">
                              {ing.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#7A8B83] mt-0.5">
                              {linkedMenus > 0 && <span>{linkedMenus} menu</span>}
                              <span className="sm:hidden">Min {formatQty(ing.minStock)} {ing.unit}</span>
                              <span className={`sm:hidden font-semibold ${isEmpty ? 'text-[#B42318]' : isLow ? 'text-[#9A5B13]' : 'text-[#00704A]'}`}>
                                · {statusLabel}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="hidden md:table-cell px-3 py-3 text-xs text-[#52635B] max-w-[160px] truncate align-middle">
                          {ing.supplier || '-'}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap align-middle">
                          <span
                            className={`font-extrabold ${
                              isEmpty ? 'text-[#B42318]' : isLow ? 'text-[#9A5B13]' : 'text-[#0E1512]'
                            }`}
                          >
                            {formatQty(ing.stock)}
                          </span>{' '}
                          <span className="text-[11px] font-medium text-[#52635B]">{ing.unit}</span>
                        </td>
                        <td className="hidden sm:table-cell px-3 py-3 text-right font-mono text-xs text-[#52635B] tabular-nums whitespace-nowrap align-middle">
                          {formatQty(ing.minStock)} {ing.unit}
                        </td>
                        <td className="hidden lg:table-cell px-3 py-3 text-right font-mono text-xs text-[#52635B] tabular-nums whitespace-nowrap align-middle">
                          {ing.costPerUnit !== undefined && ing.costPerUnit > 0
                            ? formatRupiah(ing.costPerUnit)
                            : '-'}
                        </td>
                        <td className="hidden sm:table-cell px-3 py-3 whitespace-nowrap align-middle">
                          <span className={`inline-block px-2 py-0.5 rounded-lg border text-[10px] font-bold ${statusClass}`}>
                            {statusLabel}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap align-middle">
                          <div className="inline-flex items-center justify-end gap-1">
                            {canAdjust && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openAdjust(ing, 'restock')}
                                  title={`Restok ${ing.name}`}
                                  aria-label={`Restok ${ing.name}`}
                                  className="min-h-[32px] inline-flex items-center gap-1 px-2 sm:px-2.5 rounded-lg bg-[#EAF4EF] text-[#005A3B] text-[11px] font-bold hover:bg-[#D7EBE2]"
                                >
                                  <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span className="hidden xl:inline">Restok</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openAdjust(ing, 'subtract')}
                                  title={`Pakai ${ing.name}`}
                                  aria-label={`Pakai ${ing.name}`}
                                  className="min-h-[32px] inline-flex items-center gap-1 px-2 sm:px-2.5 rounded-lg bg-[#F6F9F7] text-[#0E1512] border border-[#DCE5DF] text-[11px] font-bold hover:bg-[#EAF0EC]"
                                >
                                  <ArrowDownCircle className="w-3.5 h-3.5 shrink-0" />
                                  <span className="hidden xl:inline">Pakai</span>
                                </button>
                              </>
                            )}
                            {isOwner && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEdit(ing)}
                                  title={`Edit ${ing.name}`}
                                  aria-label={`Edit ${ing.name}`}
                                  className="w-8 h-8 rounded-lg border border-[#DCE5DF] bg-white text-[#52635B] hover:text-[#00704A] hover:border-[#00704A]/40 flex items-center justify-center shrink-0"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleDelete(ing)}
                                  title={`Hapus ${ing.name}`}
                                  aria-label={`Hapus ${ing.name}`}
                                  className="w-8 h-8 rounded-lg border border-[#DCE5DF] bg-white text-[#7A8B83] hover:text-[#B42318] hover:border-[#F8CACA] flex items-center justify-center shrink-0 disabled:opacity-50"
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
          </div>
        )
      ) : (
        <div className="bg-white border border-[#E0E8E3] rounded-2xl overflow-hidden">
          {loadingLogs ? (
            <div className="p-10 text-center text-sm text-[#52635B]">Memuat riwayat stok bahan...</div>
          ) : logs.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#7A8B83]">
              Belum ada catatan keluar/masuk bahan baku.
            </div>
          ) : (
            <div className="w-full overflow-x-auto no-scrollbar">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F2F5F3] border-b border-[#E0E8E3] text-[11px] text-[#52635B] uppercase tracking-wider">
                  <tr>
                    <th className="hidden md:table-cell px-4 py-3 font-bold">Waktu</th>
                    <th className="px-4 py-3 font-bold">Bahan</th>
                    <th className="hidden sm:table-cell px-3 py-3 font-bold">Jenis</th>
                    <th className="px-3 py-3 font-bold text-right whitespace-nowrap">Perubahan</th>
                    <th className="px-4 py-3 font-bold text-right whitespace-nowrap">Saldo Akhir</th>
                    <th className="hidden lg:table-cell px-4 py-3 font-bold">Petugas / Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6ECE8]">
                  {logs.map((log) => {
                    const meta = REASON_META[log.reason] || REASON_META.adjust;
                    return (
                      <tr key={log.id} className="hover:bg-[#F6F9F7]">
                        <td className="hidden md:table-cell px-4 py-3 font-mono text-[11px] text-[#52635B] whitespace-nowrap">
                          {log.createdAt ? formatDateTimeId(log.createdAt.toDate()) : '-'}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-bold text-[#0E1512] truncate max-w-[150px] sm:max-w-[220px]">
                            {log.ingredientName}
                          </p>
                          <p className="md:hidden text-[10px] text-[#7A8B83] mt-0.5">
                            <span className="sm:hidden font-semibold text-[#52635B]">{meta.label} · </span>
                            {log.createdAt ? formatDateTimeId(log.createdAt.toDate()) : '-'}
                          </p>
                        </td>
                        <td className="hidden sm:table-cell px-3 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold ${meta.className}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td
                          className={`px-3 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                            log.changeQty >= 0 ? 'text-[#00704A]' : 'text-[#B42318]'
                          }`}
                        >
                          {log.changeQty >= 0 ? `+${formatQty(log.changeQty)}` : formatQty(log.changeQty)} {log.unit}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-[#0E1512] tabular-nums whitespace-nowrap">
                          {formatQty(log.newStock)} {log.unit}
                        </td>
                        <td className="hidden lg:table-cell px-4 py-3 text-[#52635B]">
                          <span className="font-semibold text-[#0E1512]">{log.actorName}</span>
                          {log.orderNumber ? ` · ${log.orderNumber}` : ''}
                          {log.note ? ` — ${log.note}` : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Low stock helper note */}
      {(stats.low > 0 || stats.empty > 0) && (
        <div className="p-3.5 rounded-2xl bg-[#FDF4E7] border border-[#F2D5A7] text-[#7A4A10] text-xs font-medium flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Ada <strong>{stats.low + stats.empty}</strong> bahan baku yang sudah mencapai batas minimum.
            Peringatan ini juga ditampilkan otomatis di panel <strong>Kasir POS</strong> agar tim segera menyiapkan restok.
          </span>
        </div>
      )}

      {/* Add / Edit Ingredient Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1512]/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md rounded-2xl bg-white border border-[#E0E8E3] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#E0E8E3] flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#0E1512]">
                {editing ? 'Edit Bahan Baku' : 'Tambah Bahan Baku'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-xl text-[#52635B] hover:bg-[#EAF4EF] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[#0E1512] mb-1">Nama Bahan</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={fName}
                  onChange={(e) => setFName(e.target.value)}
                  placeholder="Contoh: Biji Kopi Arabika"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DCE5DF] text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1512] mb-1">Satuan</label>
                  <select
                    value={fUnit}
                    onChange={(e) => setFUnit(e.target.value as IngredientUnit)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-[#DCE5DF] text-sm bg-white"
                  >
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1512] mb-1">Stok Saat Ini</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={fStock}
                    onChange={(e) => setFStock(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DCE5DF] text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0E1512] mb-1">
                    Batas Peringatan
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={fMinStock}
                    onChange={(e) => setFMinStock(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DCE5DF] text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0E1512] mb-1">
                    Harga / Satuan (Opsional)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={fCost}
                    onChange={(e) => setFCost(e.target.value)}
                    placeholder="Rp"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DCE5DF] text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1512] mb-1">
                  Pemasok (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={fSupplier}
                  onChange={(e) => setFSupplier(e.target.value)}
                  placeholder="Contoh: Toko Bahan Kue Sejahtera"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DCE5DF] text-sm"
                />
              </div>
            </div>
            <div className="px-5 py-4 bg-[#F2F5F3] border-t border-[#E0E8E3] flex gap-2.5">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex-1 min-h-[42px] rounded-xl bg-white border border-[#DCE5DF] text-sm font-semibold text-[#0E1512]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[42px] rounded-xl bg-[#00704A] text-white text-sm font-bold hover:bg-[#005A3B] disabled:opacity-60"
              >
                {busy ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Adjust Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1512]/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleAdjustSubmit}
            className="w-full max-w-md rounded-2xl bg-white border border-[#E0E8E3] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#E0E8E3] flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-[#0E1512]">Ubah Stok Bahan</h2>
                <p className="text-xs text-[#52635B]">
                  {adjustTarget.name} · Saat ini {formatQty(adjustTarget.stock)} {adjustTarget.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="w-9 h-9 rounded-xl text-[#52635B] hover:bg-[#EAF4EF] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {([
                  { id: 'restock', label: '+ Restok Masuk' },
                  { id: 'subtract', label: '- Pemakaian' },
                  { id: 'waste', label: '- Rusak / Buang' },
                  { id: 'set', label: 'Atur Jumlah Akhir' },
                ] as const).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setAdjustMode(m.id);
                      if (m.id === 'set') setAdjustAmount(String(adjustTarget.stock));
                      else setAdjustAmount('');
                    }}
                    className={`min-h-[38px] rounded-xl text-xs font-bold border transition-colors ${
                      adjustMode === m.id
                        ? 'bg-[#00704A] text-white border-[#00704A]'
                        : 'bg-[#F6F9F7] text-[#52635B] border-[#DCE5DF]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1512] mb-1">
                  {adjustMode === 'set'
                    ? `Stok Akhir (${adjustTarget.unit})`
                    : `Jumlah (${adjustTarget.unit})`}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={adjustAmount}
                  onChange={(e) => setAdjustAmount(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DCE5DF] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#0E1512] mb-1">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={adjustNote}
                  onChange={(e) => setAdjustNote(e.target.value)}
                  placeholder="Contoh: Kiriman pagi dari pemasok"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DCE5DF] text-sm"
                />
              </div>
            </div>
            <div className="px-5 py-4 bg-[#F2F5F3] border-t border-[#E0E8E3] flex gap-2.5">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="flex-1 min-h-[42px] rounded-xl bg-white border border-[#DCE5DF] text-sm font-semibold text-[#0E1512]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[42px] rounded-xl bg-[#00704A] text-white text-sm font-bold hover:bg-[#005A3B] disabled:opacity-60"
              >
                {busy ? 'Menyimpan...' : 'Simpan Stok'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
