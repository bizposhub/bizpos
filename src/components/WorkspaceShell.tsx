import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Boxes,
  ChevronDown,
  ClipboardList,
  ExternalLink,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  QrCode,
  Settings,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import type {
  AppView,
  Business,
  Category,
  Ingredient,
  MemberRole,
  Order,
  Product,
  UserMembership,
} from '../types/pos';
import {
  listCategories,
  listIngredients,
  listProducts,
  subscribeBusinessOrders,
} from '../lib/db';
import { ROLE_LABEL, safeImageUrl } from '../lib/constants';
import { DashboardView } from './workspace/DashboardView';
import { OrdersView } from './workspace/OrdersView';
import { PosView } from './workspace/PosView';
import { ProductsView } from './workspace/ProductsView';
import { IngredientsView } from './workspace/IngredientsView';
import { QrView } from './workspace/QrView';
import { ReportsView } from './workspace/ReportsView';
import { TeamView } from './workspace/TeamView';
import { PrinterSettingsView } from './workspace/PrinterSettingsView';
import { SettingsView } from './workspace/SettingsView';
import { AboutHelpView } from './workspace/AboutHelpView';
import { PWAInstallButton } from './ui/PWAInstallButton';

interface WorkspaceShellProps {
  business: Business;
  role: MemberRole;
  memberships: UserMembership[];
  userUid: string;
  userName: string;
  userEmail: string;
  onSelectBusiness: (businessId: string) => void;
  onBusinessUpdated: (biz: Business) => void;
  onOpenCatalog: (slug: string, table?: string) => void;
  onSignOut: () => void;
}

interface NavItem {
  id: AppView;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: number;
}

type NavGroupId = 'operasional' | 'katalog' | 'kelola';

interface NavGroup {
  id: NavGroupId;
  label: string;
  items: NavItem[];
}

const VIEW_TO_GROUP: Partial<Record<AppView, NavGroupId>> = {
  dashboard: 'operasional',
  pos: 'operasional',
  orders: 'operasional',
  products: 'katalog',
  ingredients: 'katalog',
  qr: 'katalog',
  reports: 'kelola',
  printer: 'kelola',
  team: 'kelola',
  settings: 'kelola',
  about: 'kelola',
};

const SIDEBAR_PREF_KEY = 'bizpos:sidebar_mode';

function readStoredSidebarPref(): 'expanded' | 'collapsed' | null {
  try {
    const val = window.localStorage.getItem(SIDEBAR_PREF_KEY);
    return val === 'expanded' || val === 'collapsed' ? val : null;
  } catch {
    return null;
  }
}

export function WorkspaceShell({
  business,
  role,
  memberships,
  userUid,
  userName,
  userEmail,
  onSelectBusiness,
  onBusinessUpdated,
  onOpenCatalog,
  onSignOut,
}: WorkspaceShellProps) {
  const defaultTab: AppView = role === 'owner' ? 'dashboard' : role === 'kasir' ? 'pos' : 'orders';
  const [activeView, setActiveView] = useState<AppView>(defaultTab);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Auto-adapt: desktop (>=1280px) expands, tablet (768px-1279px) collapses to icon rail.
  // Users can still override with the toggle button.
  const [isWideScreen, setIsWideScreen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [manualPref, setManualPref] = useState<'expanded' | 'collapsed' | null>(() =>
    typeof window !== 'undefined' ? readStoredSidebarPref() : null
  );

  const isCollapsed = manualPref ? manualPref === 'collapsed' : !isWideScreen;

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1280px)');
    const onChange = (e: MediaQueryListEvent) => setIsWideScreen(e.matches);
    setIsWideScreen(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const toggleSidebar = () => {
    const next: 'expanded' | 'collapsed' = isCollapsed ? 'expanded' : 'collapsed';
    setManualPref(next);
    try {
      window.localStorage.setItem(SIDEBAR_PREF_KEY, next);
    } catch {
      // Ignore storage errors in restricted browsing modes.
    }
  };

  const [orders, setOrders] = useState<Order[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState('');

  const loadIngredients = async () => {
    try {
      const ings = await listIngredients(business.id);
      setIngredients(ings);
    } catch {
      console.error('Daftar bahan baku belum berhasil dimuat.');
    }
  };

  const loadCatalog = async () => {
    try {
      const [cats, prods, ings] = await Promise.all([
        listCategories(business.id, false),
        listProducts(business.id, false),
        listIngredients(business.id).catch(() => [] as Ingredient[]),
      ]);
      setCategories(cats);
      setProducts(prods);
      setIngredients(ings);
    } catch {
      console.error('Daftar menu belum berhasil dimuat.');
      setDataError('Daftar menu belum bisa dimuat sekarang. Coba muat ulang halaman.');
    }
  };

  useEffect(() => {
    setActiveView(role === 'owner' ? 'dashboard' : role === 'kasir' ? 'pos' : 'orders');
  }, [business.id, role]);

  useEffect(() => {
    setLoadingData(true);
    setDataError('');
    void loadCatalog().finally(() => setLoadingData(false));

    const unsub = subscribeBusinessOrders(
      business.id,
      (list) => setOrders(list),
      () => setDataError('Daftar pesanan belum bisa diperbarui otomatis. Periksa koneksi internetmu.')
    );
    return unsub;
  }, [business.id]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const newOrdersCount = useMemo(
    () => orders.filter((o) => o.orderStatus === 'baru').length,
    [orders]
  );

  const lowIngredientsCount = useMemo(
    () => ingredients.filter((i) => i.isActive && i.stock <= i.minStock).length,
    [ingredients]
  );

  const navGroups = useMemo<NavGroup[]>(() => {
    const showAnalytics = role === 'owner' || (role === 'kasir' && business.allowCashierReports);

    const operasionalItems: NavItem[] = [];
    if (showAnalytics) {
      operasionalItems.push({ id: 'dashboard', label: 'Ringkasan', icon: LayoutDashboard });
    }
    if (role === 'owner' || role === 'kasir') {
      operasionalItems.push({ id: 'pos', label: 'Kasir POS', icon: ShoppingBag });
    }
    operasionalItems.push({
      id: 'orders',
      label: 'Pesanan',
      icon: ClipboardList,
      badge: newOrdersCount > 0 ? newOrdersCount : undefined,
    });

    const katalogItems: NavItem[] = [
      { id: 'products', label: 'Katalog', icon: Package },
      {
        id: 'ingredients',
        label: 'Bahan Baku',
        icon: Boxes,
        badge: lowIngredientsCount > 0 ? lowIngredientsCount : undefined,
      },
      { id: 'qr', label: 'QR Meja', icon: QrCode },
    ];

    const kelolaItems: NavItem[] = [];
    if (showAnalytics) {
      kelolaItems.push({ id: 'reports', label: 'Laporan', icon: BarChart3 });
    }
    if (role === 'owner' || role === 'kasir') {
      kelolaItems.push({ id: 'printer', label: 'Printer', icon: Printer });
    }
    if (role === 'owner') {
      kelolaItems.push({ id: 'team', label: 'Tim', icon: Users });
      kelolaItems.push({ id: 'settings', label: 'Pengaturan', icon: Settings });
    }
    kelolaItems.push({ id: 'about', label: 'Tentang & Bantuan', icon: HelpCircle });

    const groups: NavGroup[] = [
      { id: 'operasional', label: 'Operasional', items: operasionalItems },
      { id: 'katalog', label: 'Menu & Meja', items: katalogItems },
    ];
    if (kelolaItems.length > 0) {
      groups.push({ id: 'kelola', label: 'Laporan & Usaha', items: kelolaItems });
    }
    return groups;
  }, [role, business.allowCashierReports, newOrdersCount, lowIngredientsCount]);

  const [openGroups, setOpenGroups] = useState<Record<NavGroupId, boolean>>(() => ({
    operasional: true,
    katalog: true,
    kelola: VIEW_TO_GROUP[defaultTab] === 'kelola',
  }));

  useEffect(() => {
    const targetGroup = VIEW_TO_GROUP[activeView];
    if (!targetGroup) return;
    setOpenGroups((prev) => (prev[targetGroup] ? prev : { ...prev, [targetGroup]: true }));
  }, [activeView]);

  const toggleGroup = (groupId: NavGroupId) => {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const navigate = (v: AppView) => {
    setActiveView(v);
    setDrawerOpen(false);
  };

  const userInitials = useMemo(() => {
    const parts = (userName || 'U').trim().split(/\s+/);
    return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'BP';
  }, [userName]);

  const storeLogoUrl = useMemo(() => safeImageUrl(business.logoUrl), [business.logoUrl]);

  const renderSidebarContent = (compact: boolean, inDrawer: boolean) => (
    <div className="flex flex-col h-full bg-[#00704A] text-white select-none">
      {/* Brand header */}
      <div
        className={`flex items-center shrink-0 ${
          compact ? 'pt-4 pb-2.5 px-2 justify-center flex-col gap-2' : 'pt-5 pb-3.5 px-5 justify-between gap-2'
        }`}
      >
        {compact ? (
          <button
            type="button"
            onClick={toggleSidebar}
            title="Perlebar menu samping"
            aria-label="Perlebar menu samping"
            className="w-10 h-10 rounded-xl bg-white text-[#00704A] font-display font-extrabold text-sm flex items-center justify-center shadow-xs hover:bg-[#EAF4EF] transition-colors"
          >
            BP
          </button>
        ) : (
          <span className="font-display text-2xl font-extrabold tracking-tight text-white truncate">
            BizPOS
          </span>
        )}

        {inDrawer ? (
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Tutup menu"
            className="w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center hover:bg-white/25 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleSidebar}
            title={compact ? 'Perlebar menu samping' : 'Ringkas menu samping'}
            aria-label={compact ? 'Perlebar menu samping' : 'Ringkas menu samping'}
            className="w-8 h-8 rounded-lg bg-white/15 text-white flex items-center justify-center hover:bg-white/25 transition-colors shrink-0"
          >
            {compact ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Circular profile avatar */}
      <div
        className={`flex flex-col items-center text-center shrink-0 ${
          compact ? 'pb-2.5 px-2' : 'pb-3.5 px-5'
        }`}
      >
        <div
          title={`${business.name} · ${userName} (${ROLE_LABEL[role]})`}
          className={`rounded-full bg-white text-[#00704A] ring-4 ring-white/15 shadow-sm flex items-center justify-center font-extrabold overflow-hidden transition-all ${
            compact ? 'w-10 h-10 text-xs' : 'w-14 h-14 text-base mb-2'
          }`}
        >
          {storeLogoUrl ? (
            <img
              src={storeLogoUrl}
              alt={`Logo ${business.name}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            userInitials
          )}
        </div>

        {!compact && (
          <>
            <p className="font-bold text-sm text-white truncate max-w-full">{userName}</p>
            <p className="text-[11px] font-medium text-white/75 truncate max-w-full">
              {ROLE_LABEL[role]}
            </p>

            <div className="w-full mt-3 space-y-1.5">
              {memberships.length > 1 ? (
                <select
                  value={business.id}
                  onChange={(e) => onSelectBusiness(e.target.value)}
                  aria-label="Pilih usaha"
                  className="w-full min-h-[36px] px-3 rounded-xl bg-white/15 text-xs font-semibold text-white border border-white/20 focus:bg-white focus:text-[#0E1512]"
                >
                  {memberships.map((m) => (
                    <option key={m.businessId} value={m.businessId} className="text-[#0E1512]">
                      {m.businessName}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs font-semibold text-white/90 truncate">{business.name}</p>
              )}
              <button
                type="button"
                onClick={() => onOpenCatalog(business.slug)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-white/80 hover:text-white underline-offset-2 hover:underline"
              >
                Buka katalog <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </>
        )}

        {compact && (
          <button
            type="button"
            onClick={() => onOpenCatalog(business.slug)}
            title={`Buka katalog ${business.name}`}
            aria-label={`Buka katalog ${business.name}`}
            className="mt-2 w-8 h-8 rounded-lg bg-white/15 text-white flex items-center justify-center hover:bg-white/25 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Navigation (Accordion groups in expanded mode, grouped dividers in compact rail) */}
      <nav
        aria-label="Menu utama"
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden no-scrollbar ${
          compact ? 'py-1 px-0 space-y-1.5' : 'py-1.5 pl-3 pr-0 space-y-1'
        }`}
      >
        {navGroups.map((group, groupIndex) => {
          const isOpen = compact || openGroups[group.id];
          const groupBadge = group.items.reduce((sum, it) => sum + (it.badge || 0), 0);
          const hasActiveItem = group.items.some((it) => it.id === activeView);

          return (
            <div
              key={group.id}
              className={
                compact && groupIndex > 0 ? 'pt-1.5 border-t border-white/15' : ''
              }
            >
              {!compact && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={isOpen}
                  className={`w-full min-h-[32px] pl-3 pr-4 flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider rounded-l-xl transition-colors ${
                    hasActiveItem ? 'text-white' : 'text-white/65 hover:text-white'
                  }`}
                >
                  <span className="truncate">{group.label}</span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {!isOpen && groupBadge > 0 && (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#0E1512] text-white font-mono text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {groupBadge > 99 ? '99+' : groupBadge}
                      </span>
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>
              )}

              <div
                className={
                  compact
                    ? 'space-y-1'
                    : `grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                        isOpen ? 'grid-rows-[1fr] opacity-100 mt-0.5' : 'grid-rows-[0fr] opacity-0'
                      }`
                }
              >
                <div className={compact ? '' : 'overflow-hidden space-y-0.5'}>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(item.id)}
                        title={compact ? item.label : undefined}
                        aria-label={item.badge ? `${item.label} (${item.badge} baru)` : item.label}
                        aria-current={active ? 'page' : undefined}
                        tabIndex={isOpen ? 0 : -1}
                        className={`relative w-full flex items-center transition-colors whitespace-nowrap ${
                          compact
                            ? 'min-h-[40px] justify-center px-1.5'
                            : 'min-h-[42px] justify-between gap-2 pl-3 pr-5 text-sm'
                        } ${
                          active
                            ? 'font-bold text-white'
                            : 'font-medium text-white/75 hover:text-white'
                        }`}
                      >
                        <span className={`flex items-center min-w-0 ${compact ? '' : 'gap-3'}`}>
                          <span
                            className={`relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-all ${
                              active
                                ? 'bg-white text-[#00704A] shadow-sm'
                                : 'bg-white/12 text-white/85 hover:bg-white/22'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                            {compact && item.badge !== undefined && (
                              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#0E1512] text-white font-mono text-[10px] font-bold flex items-center justify-center tabular-nums shadow-xs">
                                {item.badge > 99 ? '99+' : item.badge}
                              </span>
                            )}
                          </span>
                          {!compact && <span className="truncate">{item.label}</span>}
                        </span>
                        {!compact && item.badge !== undefined && (
                          <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#0E1512] text-white font-mono text-[11px] font-bold flex items-center justify-center tabular-nums shrink-0">
                            {item.badge > 99 ? '99+' : item.badge}
                          </span>
                        )}
                        {active && (
                          <span
                            aria-hidden="true"
                            className="absolute right-0 top-1.5 bottom-1.5 w-1 rounded-l-full bg-white pointer-events-none"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className={`mt-auto shrink-0 space-y-2 ${compact ? 'p-2.5 flex flex-col items-center' : 'p-4'}`}>
        {!compact && <PWAInstallButton variant="sidebar" />}
        <button
          type="button"
          onClick={onSignOut}
          title={compact ? 'Keluar' : undefined}
          aria-label="Keluar"
          className={`min-h-[42px] inline-flex items-center rounded-xl text-sm font-semibold text-white/85 hover:bg-white/15 hover:text-white transition-colors ${
            compact ? 'justify-center w-10 h-10 p-0' : 'w-full justify-start gap-3 px-3'
          }`}
        >
          <span className="w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
            <LogOut className="w-4 h-4" />
          </span>
          {!compact && <span>Keluar</span>}
        </button>
        {!compact && (
          <p className="mt-2 px-2 text-[10px] text-white/55 truncate">{userEmail}</p>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#00704A] text-[#0E1512]">
      {/* Auto-adaptive Tablet Rail / Desktop Sidebar */}
      <aside
        className={`hidden md:block shrink-0 sticky top-0 h-[100dvh] transition-[width] duration-200 ease-out overflow-hidden ${
          isCollapsed ? 'w-[76px]' : 'w-60'
        }`}
      >
        {renderSidebarContent(isCollapsed, false)}
      </aside>

      {/* Mobile Drawer Sidebar (< md) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="dialog" aria-modal="true" aria-label="Menu navigasi">
          <div className="w-72 max-w-[84vw] h-full shadow-2xl">
            {renderSidebarContent(false, true)}
          </div>
          <button
            type="button"
            aria-label="Tutup menu"
            className="flex-1 bg-[#0E1512]/50 cursor-default"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      )}

      {/* Clean Off-White Rounded Main Workspace Canvas */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#F2F5F3] md:rounded-l-[28px] xl:rounded-l-[32px] shadow-[0_0_40px_rgba(14,21,18,0.12)] overflow-x-clip">
        {/* Mobile Top Bar (< md) */}
        <header className="md:hidden sticky top-0 z-30 h-14 bg-[#00704A] px-3.5 flex items-center justify-between gap-2.5 text-white shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka menu navigasi"
              className="relative w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center hover:bg-white/25 shrink-0"
            >
              <Menu className="w-4 h-4" />
              {newOrdersCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-white ring-2 ring-[#0E1512]" />
              )}
            </button>
            {storeLogoUrl && (
              <img
                src={storeLogoUrl}
                alt={`Logo ${business.name}`}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover bg-white ring-2 ring-white/25 shrink-0"
              />
            )}
            <span className="font-display text-base sm:text-lg font-extrabold truncate">
              {business.name}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="topbar" />
            <span className="text-[11px] font-bold text-white/90 shrink-0 px-2.5 py-1 rounded-lg bg-white/15">
              {ROLE_LABEL[role]}
            </span>
          </div>
        </header>

        <main className="flex-1 min-w-0 p-3.5 sm:p-5 md:p-6 xl:p-8 max-w-[1320px] w-full mx-auto animate-route-in">
          {dataError && (
            <div className="mb-5 p-3.5 rounded-2xl bg-[#FDECEC] border border-[#F8CACA] text-[#B42318] text-sm font-medium flex flex-wrap items-center justify-between gap-3">
              <span>{dataError}</span>
              <button
                type="button"
                onClick={() => {
                  setDataError('');
                  setLoadingData(true);
                  void loadCatalog().finally(() => setLoadingData(false));
                }}
                className="min-h-[34px] px-4 rounded-xl bg-white text-[#B42318] border border-[#F8CACA] text-xs font-bold hover:bg-[#FFF5F5] shrink-0"
              >
                Coba lagi
              </button>
            </div>
          )}

          {loadingData ? (
            <div className="py-24 text-center space-y-3">
              <div className="w-9 h-9 rounded-full border-[3px] border-[#D7EBE2] border-t-[#00704A] animate-spin mx-auto" />
              <p className="text-sm font-medium text-[#52635B]">Memuat data usaha...</p>
            </div>
          ) : (
            <>
              {activeView === 'dashboard' && (
                <DashboardView
                  business={business}
                  orders={orders}
                  products={products}
                  onNavigate={navigate}
                />
              )}
              {activeView === 'pos' && (
                <PosView
                  business={business}
                  categories={categories}
                  products={products}
                  ingredients={ingredients}
                  actorUid={userUid}
                  actorName={userName}
                  onRefreshProducts={() => void loadCatalog()}
                  onRefreshIngredients={() => void loadIngredients()}
                  onNavigate={navigate}
                />
              )}
              {activeView === 'orders' && (
                <OrdersView
                  business={business}
                  orders={orders}
                  products={products}
                  role={role}
                  actorUid={userUid}
                  actorName={userName}
                  onRefreshProducts={() => void loadCatalog()}
                  onRefreshIngredients={() => void loadIngredients()}
                />
              )}
              {activeView === 'products' && (
                <ProductsView
                  business={business}
                  categories={categories}
                  products={products}
                  ingredients={ingredients}
                  role={role}
                  actorUid={userUid}
                  actorName={userName}
                  onRefresh={loadCatalog}
                />
              )}
              {activeView === 'ingredients' && (
                <IngredientsView
                  business={business}
                  ingredients={ingredients}
                  products={products}
                  role={role}
                  actorUid={userUid}
                  actorName={userName}
                  onRefresh={loadIngredients}
                />
              )}
              {activeView === 'qr' && (
                <QrView
                  business={business}
                  role={role}
                  onOpenCatalog={onOpenCatalog}
                />
              )}
              {activeView === 'reports' && (
                <ReportsView business={business} orders={orders} />
              )}
              {activeView === 'printer' && (role === 'owner' || role === 'kasir') && (
                <PrinterSettingsView business={business} />
              )}
              {activeView === 'team' && role === 'owner' && (
                <TeamView business={business} currentUid={userUid} />
              )}
              {activeView === 'settings' && role === 'owner' && (
                <SettingsView business={business} onUpdated={onBusinessUpdated} />
              )}
              {activeView === 'about' && <AboutHelpView />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
