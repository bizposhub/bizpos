import type { MemberRole, OrderStatus, PaymentMethod, PaymentStatus } from '../types/pos';

export const HERO_IMAGE = '/src/assets/images/hero_bizpos_cafe_1797949900830.jpg';

export const PRODUCT_IMAGE_PRESETS = [
  {
    label: 'Kopi Susu Gula Aren',
    url: '/src/assets/images/menu_kopi_susu_1797949901201.jpg',
  },
  {
    label: 'Matcha Latte',
    url: '/src/assets/images/menu_matcha_latte_1797949901481.jpg',
  },
  {
    label: 'Nasi Goreng Kampung',
    url: '/src/assets/images/menu_nasi_goreng_1797949901793.jpg',
  },
  {
    label: 'Butter Croissant',
    url: '/src/assets/images/menu_butter_croissant_1797949901893.jpg',
  },
  {
    label: 'Es Teh Lychee',
    url: '/src/assets/images/menu_es_teh_lychee_1797949903796.jpg',
  },
];

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; colorClass: string; dotClass: string; step: number }
> = {
  baru: {
    label: 'Baru',
    colorClass: 'bg-[#EAF4EF] text-[#00704A] border-[#C6E0D3]',
    dotClass: 'bg-[#00704A]',
    step: 1,
  },
  dikonfirmasi: {
    label: 'Dikonfirmasi',
    colorClass: 'bg-[#E8ECEA] text-[#0E1512] border-[#C9D3CE]',
    dotClass: 'bg-[#0E1512]',
    step: 2,
  },
  diproses: {
    label: 'Diproses',
    colorClass: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
    dotClass: 'bg-[#D97706]',
    step: 3,
  },
  selesai: {
    label: 'Selesai',
    colorClass: 'bg-[#E9F9F0] text-[#0E6B3A] border-[#BCEAD0]',
    dotClass: 'bg-[#16A34A]',
    step: 4,
  },
  dibatalkan: {
    label: 'Dibatalkan',
    colorClass: 'bg-[#FDECEC] text-[#B42318] border-[#F8CACA]',
    dotClass: 'bg-[#B42318]',
    step: 0,
  },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; colorClass: string }
> = {
  belum_dibayar: {
    label: 'Belum Dibayar',
    colorClass: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  },
  dibayar: {
    label: 'Dibayar',
    colorClass: 'bg-[#EAF4EF] text-[#00704A] border-[#C6E0D3]',
  },
  dikembalikan: {
    label: 'Dikembalikan',
    colorClass: 'bg-[#FDECEC] text-[#B42318] border-[#F8CACA]',
  },
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  tunai: 'Tunai',
  qris: 'QRIS',
  transfer: 'Transfer Bank',
  ewallet: 'Dompet Digital',
};

export const ROLE_LABEL: Record<MemberRole, string> = {
  owner: 'Owner',
  kasir: 'Kasir',
  staf: 'Staf',
};

export const BUSINESS_CATEGORIES = [
  'Kafe & Kedai Kopi',
  'Restoran',
  'Warung Makan',
  'Toko Roti & Kue',
  'Toko Kecil / Retail',
  'Minuman & Dessert',
];

export const ORDER_TYPE_LABEL = {
  dine_in: 'Makan di Tempat',
  takeaway: 'Bawa Pulang',
} as const;

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatDateTimeId(date: Date | null | undefined): string {
  if (!date) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatShortTime(date: Date | null | undefined): string {
  if (!date) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function toDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60);
}

export function generateSafeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  return `${prefix}_${rand}`;
}

export function generateOrderNumber(): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `BP-${yy}${mm}${dd}-${suffix}`;
}

export function generateTrackingCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'TRK';
  for (let i = 0; i < 7; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function safeImageUrl(url: string | undefined): string {
  if (!url) return '';
  if (
    url.startsWith('/') ||
    url.startsWith('https://') ||
    /^data:image\/(jpeg|jpg|png|webp);base64,/.test(url)
  ) {
    return url;
  }
  return '';
}

export function buildCatalogUrl(slug: string, tableLabel?: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  const hash = tableLabel
    ? `#/katalog/${encodeURIComponent(slug)}?meja=${encodeURIComponent(tableLabel)}`
    : `#/katalog/${encodeURIComponent(slug)}`;
  return `${base}${hash}`;
}

export function buildTrackUrl(trackingCode: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/lacak/${encodeURIComponent(trackingCode)}`;
}
