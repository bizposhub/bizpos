import type { Timestamp } from 'firebase/firestore';

export type MemberRole = 'owner' | 'kasir' | 'staf';
export type MemberStatus = 'active' | 'revoked';

export type OrderSource = 'qr_catalog' | 'pos_direct';
export type OrderType = 'dine_in' | 'takeaway';
export type OrderStatus = 'baru' | 'dikonfirmasi' | 'diproses' | 'selesai' | 'dibatalkan';
export type PaymentStatus = 'belum_dibayar' | 'dibayar' | 'dikembalikan';
export type PaymentMethod = 'tunai' | 'qris' | 'transfer' | 'ewallet';
export type StockLogReason = 'sale' | 'cancel_restore' | 'manual_adjust';
export type IngredientUnit = 'gram' | 'ml' | 'pcs' | 'kg' | 'liter' | 'pack' | 'sachet';
export type IngredientLogReason = 'restock' | 'usage' | 'waste' | 'adjust';

export interface RecipeItem {
  ingredientId: string;
  ingredientName: string;
  unit: IngredientUnit;
  amount: number;
}

export interface Ingredient {
  id: string;
  businessId: string;
  name: string;
  unit: IngredientUnit;
  stock: number;
  minStock: number;
  costPerUnit?: number;
  supplier?: string;
  isActive: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface IngredientLog {
  id: string;
  businessId: string;
  ingredientId: string;
  ingredientName: string;
  unit: IngredientUnit;
  changeQty: number;
  previousStock: number;
  newStock: number;
  reason: IngredientLogReason;
  orderId?: string;
  orderNumber?: string;
  note?: string;
  actorUid: string;
  actorName: string;
  createdAt: Timestamp | null;
}

export interface PaymentMethodsConfig {
  tunaiEnabled: boolean;
  qrisEnabled: boolean;
  qrisLabel?: string;
  qrisAccountInfo?: string;
  transferEnabled: boolean;
  transferBankInfo?: string;
  ewalletEnabled: boolean;
  ewalletInfo?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  activeBusinessId?: string | null;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface UserMembership {
  businessId: string;
  businessName: string;
  businessSlug: string;
  role: MemberRole;
  status: MemberStatus;
  joinedAt: Timestamp | null;
}

export interface Business {
  id: string;
  name: string;
  slug: string;
  category: string;
  tagline?: string;
  address?: string;
  phone?: string;
  logoUrl?: string;
  ownerUid: string;
  isActive: boolean;
  receiptFooter?: string;
  taxEnabled: boolean;
  taxRatePercent: number;
  allowCashierCancel: boolean;
  allowCashierReports: boolean;
  paymentMethods: PaymentMethodsConfig;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface BusinessMember {
  uid: string;
  businessId: string;
  email: string;
  displayName: string;
  role: MemberRole;
  status: MemberStatus;
  invitedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StaffInvite {
  id: string;
  businessId: string;
  businessName: string;
  businessSlug: string;
  email: string;
  role: 'kasir' | 'staf';
  status: 'pending' | 'accepted' | 'revoked';
  invitedBy: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Category {
  id: string;
  businessId: string;
  name: string;
  imageUrl?: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface Product {
  id: string;
  businessId: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description?: string;
  price: number;
  stock: number;
  lowStockThreshold: number;
  imageUrl?: string;
  sku?: string;
  recipeItems?: RecipeItem[];
  isAvailable: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface OrderItem {
  productId: string;
  name: string;
  unitPrice: number;
  qty: number;
  note?: string;
  lineTotal: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  trackingCode: string;
  idempotencyKey: string;
  businessId: string;
  source: OrderSource;
  orderType: OrderType;
  tableLabel?: string;
  customerName?: string;
  orderNote?: string;
  items: OrderItem[];
  itemCount: number;
  subtotal: number;
  taxRatePercent: number;
  taxAmount: number;
  total: number;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  paymentReference?: string;
  cashTendered?: number;
  changeAmount?: number;
  paymentConfirmedBy?: string;
  paymentConfirmedName?: string;
  cancelReason?: string;
  cancelledBy?: string;
  refundReason?: string;
  refundedBy?: string;
  stockDeducted: boolean;
  stockRestored: boolean;
  createdByUid?: string;
  createdByName?: string;
  dateKey: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PublicOrderStatus {
  trackingCode: string;
  orderId: string;
  orderNumber: string;
  businessId: string;
  businessName: string;
  businessSlug: string;
  orderType: OrderType;
  tableLabel?: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  itemCount: number;
  itemSummary: string;
  subtotal: number;
  taxAmount: number;
  total: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StockLog {
  id: string;
  businessId: string;
  productId: string;
  productName: string;
  orderId?: string;
  orderNumber?: string;
  changeQty: number;
  previousStock: number;
  newStock: number;
  reason: StockLogReason;
  note?: string;
  actorUid: string;
  actorName: string;
  createdAt: Timestamp | null;
}

export interface DiningTable {
  id: string;
  businessId: string;
  label: string;
  note?: string;
  createdAt: Timestamp | null;
}

export interface CartItem {
  product: Product;
  qty: number;
  note: string;
}

export type AppView =
  | 'landing'
  | 'onboarding'
  | 'catalog'
  | 'track'
  | 'dashboard'
  | 'orders'
  | 'pos'
  | 'products'
  | 'ingredients'
  | 'qr'
  | 'reports'
  | 'team'
  | 'printer'
  | 'settings'
  | 'about';
