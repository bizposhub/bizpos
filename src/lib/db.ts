import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  generateOrderNumber,
  generateSafeId,
  generateTrackingCode,
  PRODUCT_IMAGE_PRESETS,
  slugify,
  toDateKey,
} from './constants';
import type {
  Business,
  BusinessMember,
  Category,
  DiningTable,
  Ingredient,
  IngredientLog,
  IngredientLogReason,
  IngredientUnit,
  MemberRole,
  Order,
  OrderItem,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentMethodsConfig,
  PaymentStatus,
  Product,
  PublicOrderStatus,
  RecipeItem,
  StaffInvite,
  StockLog,
  UserMembership,
  UserProfile,
} from '../types/pos';

function cleanUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result;
}

export function makeInviteId(businessId: string, email: string): string {
  const emailKey = email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `${businessId}__${emailKey}`;
}

export function defaultPaymentMethods(): PaymentMethodsConfig {
  return {
    tunaiEnabled: true,
    qrisEnabled: true,
    qrisLabel: 'QRIS Toko',
    qrisAccountInfo: 'Tunjukkan QRIS meja kasir atau konfirmasi ke kasir setelah bayar.',
    transferEnabled: true,
    transferBankInfo: 'BCA / Mandiri — Silakan konfirmasi bukti transfer ke kasir.',
    ewalletEnabled: true,
    ewalletInfo: 'GoPay / OVO / DANA / ShopeePay — Konfirmasi ke kasir setelah dana terkirim.',
  };
}

// =========================================================
// USER PROFILE & MEMBERSHIPS
// =========================================================
export async function ensureUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<UserProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const normalizedEmail = email.trim().toLowerCase();
  const safeName = (displayName || normalizedEmail.split('@')[0] || 'Pengguna').trim().slice(0, 100) || 'Pengguna';

  try {
    const profile = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        return snap.data() as UserProfile;
      }
      const payload = {
        uid,
        email: normalizedEmail,
        displayName: safeName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      tx.set(ref, payload);
      return {
        uid,
        email: normalizedEmail,
        displayName: safeName,
        createdAt: null,
        updatedAt: null,
      } as UserProfile;
    });
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateActiveBusinessId(uid: string, businessId: string | null): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      activeBusinessId: businessId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listUserMemberships(uid: string): Promise<UserMembership[]> {
  const path = `userMemberships/${uid}/businesses`;
  try {
    const q = query(collection(db, path), limit(20));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as UserMembership)
      .filter((m) => m.status === 'active');
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listPendingInvitesForEmail(email: string): Promise<StaffInvite[]> {
  const path = 'invites';
  try {
    const q = query(
      collection(db, path),
      where('email', '==', email.trim().toLowerCase()),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as StaffInvite)
      .filter((i) => i.status === 'pending');
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function acceptStaffInvite(
  invite: StaffInvite,
  uid: string,
  email: string,
  displayName: string
): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  const safeName = (displayName || normalizedEmail.split('@')[0] || 'Staf').slice(0, 100);
  const path = `invites/${invite.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'invites', invite.id), {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'businesses', invite.businessId, 'members', uid), {
      uid,
      businessId: invite.businessId,
      email: normalizedEmail,
      displayName: safeName,
      role: invite.role,
      status: 'active',
      invitedBy: invite.invitedBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userMemberships', uid, 'businesses', invite.businessId), {
      businessId: invite.businessId,
      businessName: invite.businessName,
      businessSlug: invite.businessSlug,
      role: invite.role,
      status: 'active',
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', uid), {
      activeBusinessId: invite.businessId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// =========================================================
// BUSINESS CREATION & SETTINGS
// =========================================================
export async function createBusinessWithOwner(params: {
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  name: string;
  slug: string;
  category: string;
  tagline?: string;
  address?: string;
  phone?: string;
}): Promise<Business> {
  const cleanSlug = slugify(params.slug || params.name);
  if (cleanSlug.length < 2) {
    throw new Error('Alamat tautan katalog minimal 2 karakter huruf atau angka.');
  }

  // Check if slug already exists
  const slugRef = doc(db, 'businessSlugs', cleanSlug);
  const existingSlug = await getDoc(slugRef);
  if (existingSlug.exists()) {
    throw new Error('SLUG_SUDAH_DIPAKAI');
  }

  const businessId = generateSafeId('biz');
  const normalizedEmail = params.ownerEmail.trim().toLowerCase();
  const safeOwnerName = (params.ownerName || normalizedEmail.split('@')[0] || 'Owner').slice(0, 100);
  const pm = defaultPaymentMethods();

  const businessData = cleanUndefined({
    id: businessId,
    name: params.name.trim().slice(0, 100),
    slug: cleanSlug,
    category: params.category.trim().slice(0, 40),
    tagline: params.tagline?.trim().slice(0, 160) || undefined,
    address: params.address?.trim().slice(0, 240) || undefined,
    phone: params.phone?.trim().slice(0, 40) || undefined,
    ownerUid: params.ownerUid,
    isActive: true,
    receiptFooter: 'Terima kasih atas kunjungan Anda.',
    taxEnabled: false,
    taxRatePercent: 0,
    allowCashierCancel: false,
    allowCashierReports: false,
    paymentMethods: pm,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'businesses', businessId), businessData);
    batch.set(slugRef, {
      slug: cleanSlug,
      businessId,
      ownerUid: params.ownerUid,
      isActive: true,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'businesses', businessId, 'members', params.ownerUid), {
      uid: params.ownerUid,
      businessId,
      email: normalizedEmail,
      displayName: safeOwnerName,
      role: 'owner',
      status: 'active',
      invitedBy: params.ownerUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'userMemberships', params.ownerUid, 'businesses', businessId), {
      businessId,
      businessName: params.name.trim().slice(0, 100),
      businessSlug: cleanSlug,
      role: 'owner',
      status: 'active',
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', params.ownerUid), {
      activeBusinessId: businessId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      ...(businessData as unknown as Business),
      createdAt: null,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `businesses/${businessId}`);
  }
}

export async function getBusinessById(businessId: string): Promise<Business | null> {
  const path = `businesses/${businessId}`;
  try {
    const snap = await getDoc(doc(db, 'businesses', businessId));
    if (!snap.exists()) return null;
    return snap.data() as Business;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getBusinessBySlug(slug: string): Promise<Business | null> {
  const cleanSlug = slugify(slug);
  if (!cleanSlug) return null;
  const slugPath = `businessSlugs/${cleanSlug}`;
  try {
    const slugSnap = await getDoc(doc(db, 'businessSlugs', cleanSlug));
    if (!slugSnap.exists()) return null;
    const data = slugSnap.data() as { businessId: string; isActive: boolean };
    if (!data.isActive) return null;
    return await getBusinessById(data.businessId);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, slugPath);
  }
}

export async function updateBusinessSettings(
  businessId: string,
  updates: Partial<{
    name: string;
    category: string;
    tagline: string;
    address: string;
    phone: string;
    logoUrl: string;
    isActive: boolean;
    receiptFooter: string;
    taxEnabled: boolean;
    taxRatePercent: number;
    allowCashierCancel: boolean;
    allowCashierReports: boolean;
    paymentMethods: PaymentMethodsConfig;
  }>
): Promise<void> {
  const path = `businesses/${businessId}`;
  try {
    const cleanPm = updates.paymentMethods
      ? cleanUndefined({
          tunaiEnabled: updates.paymentMethods.tunaiEnabled,
          qrisEnabled: updates.paymentMethods.qrisEnabled,
          qrisLabel: updates.paymentMethods.qrisLabel?.trim().slice(0, 80) || undefined,
          qrisAccountInfo: updates.paymentMethods.qrisAccountInfo?.trim().slice(0, 200) || undefined,
          transferEnabled: updates.paymentMethods.transferEnabled,
          transferBankInfo: updates.paymentMethods.transferBankInfo?.trim().slice(0, 240) || undefined,
          ewalletEnabled: updates.paymentMethods.ewalletEnabled,
          ewalletInfo: updates.paymentMethods.ewalletInfo?.trim().slice(0, 240) || undefined,
        })
      : undefined;

    const payload = cleanUndefined({
      name: updates.name !== undefined ? updates.name.trim().slice(0, 100) : undefined,
      category: updates.category !== undefined ? updates.category.trim().slice(0, 40) : undefined,
      tagline: updates.tagline !== undefined ? updates.tagline.trim().slice(0, 160) : undefined,
      address: updates.address !== undefined ? updates.address.trim().slice(0, 240) : undefined,
      phone: updates.phone !== undefined ? updates.phone.trim().slice(0, 40) : undefined,
      logoUrl:
        updates.logoUrl !== undefined
          ? updates.logoUrl === ''
            ? ''
            : (updates.logoUrl.startsWith('/') ||
                updates.logoUrl.startsWith('https://') ||
                /^data:image\/(jpeg|jpg|png|webp);base64,/.test(updates.logoUrl)) &&
              updates.logoUrl.length <= 65000
              ? updates.logoUrl
              : undefined
          : undefined,
      isActive: updates.isActive,
      receiptFooter: updates.receiptFooter !== undefined ? updates.receiptFooter.trim().slice(0, 200) : undefined,
      taxEnabled: updates.taxEnabled,
      taxRatePercent: updates.taxRatePercent !== undefined ? Math.max(0, Math.min(30, Number(updates.taxRatePercent))) : undefined,
      allowCashierCancel: updates.allowCashierCancel,
      allowCashierReports: updates.allowCashierReports,
      paymentMethods: cleanPm,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'businesses', businessId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================
// TEAM & INVITES
// =========================================================
export async function listBusinessMembers(businessId: string): Promise<BusinessMember[]> {
  const path = `businesses/${businessId}/members`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs.map((d) => d.data() as BusinessMember);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listBusinessInvites(businessId: string): Promise<StaffInvite[]> {
  const path = 'invites';
  try {
    const q = query(
      collection(db, path),
      where('businessId', '==', businessId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StaffInvite);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createStaffInvite(params: {
  business: Business;
  email: string;
  role: 'kasir' | 'staf';
  invitedByUid: string;
}): Promise<StaffInvite> {
  const normalizedEmail = params.email.trim().toLowerCase();
  const inviteId = makeInviteId(params.business.id, normalizedEmail);
  const path = `invites/${inviteId}`;
  try {
    const payload = {
      id: inviteId,
      businessId: params.business.id,
      businessName: params.business.name.slice(0, 100),
      businessSlug: params.business.slug,
      email: normalizedEmail,
      role: params.role,
      status: 'pending' as const,
      invitedBy: params.invitedByUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'invites', inviteId), payload);
    return { ...payload, createdAt: null, updatedAt: null };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokeStaffInvite(inviteId: string): Promise<void> {
  const path = `invites/${inviteId}`;
  try {
    await updateDoc(doc(db, 'invites', inviteId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateMemberRoleOrStatus(
  businessId: string,
  memberUid: string,
  updates: { role?: MemberRole; status?: 'active' | 'revoked'; displayName?: string }
): Promise<void> {
  const path = `businesses/${businessId}/members/${memberUid}`;
  try {
    const batch = writeBatch(db);
    batch.update(
      doc(db, 'businesses', businessId, 'members', memberUid),
      cleanUndefined({
        role: updates.role,
        status: updates.status,
        displayName: updates.displayName?.slice(0, 100),
        updatedAt: serverTimestamp(),
      })
    );
    const membershipUpdates = cleanUndefined({
      role: updates.role,
      status: updates.status,
    });
    if (Object.keys(membershipUpdates).length > 0) {
      batch.update(doc(db, 'userMemberships', memberUid, 'businesses', businessId), membershipUpdates);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================
// CATEGORIES & PRODUCTS
// =========================================================
export async function listCategories(businessId: string, publicOnly = false): Promise<Category[]> {
  const path = `businesses/${businessId}/categories`;
  try {
    const q = publicOnly
      ? query(collection(db, path), where('isActive', '==', true), limit(50))
      : query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Category)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCategory(params: {
  businessId: string;
  id?: string;
  name: string;
  imageUrl?: string;
  sortOrder: number;
  isActive: boolean;
}): Promise<string> {
  const categoryId = params.id || generateSafeId('cat');
  const path = `businesses/${params.businessId}/categories/${categoryId}`;
  const safeUrl =
    params.imageUrl !== undefined
      ? params.imageUrl === ''
        ? ''
        : (params.imageUrl.startsWith('/') ||
            params.imageUrl.startsWith('https://') ||
            /^data:image\/(jpeg|jpg|png|webp);base64,/.test(params.imageUrl)) &&
          params.imageUrl.length <= 65000
          ? params.imageUrl
          : undefined
      : undefined;

  try {
    const base = cleanUndefined({
      name: params.name.trim().slice(0, 60),
      imageUrl: safeUrl,
      sortOrder: Math.max(0, Math.min(10000, Number(params.sortOrder) || 0)),
      isActive: params.isActive,
      updatedAt: serverTimestamp(),
    });

    if (params.id) {
      await updateDoc(doc(db, 'businesses', params.businessId, 'categories', categoryId), base);
    } else {
      await setDoc(doc(db, 'businesses', params.businessId, 'categories', categoryId), {
        id: categoryId,
        businessId: params.businessId,
        ...base,
        createdAt: serverTimestamp(),
      });
    }
    return categoryId;
  } catch (error) {
    handleFirestoreError(error, params.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteCategory(businessId: string, categoryId: string): Promise<void> {
  const path = `businesses/${businessId}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'businesses', businessId, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listProducts(businessId: string, publicOnly = false): Promise<Product[]> {
  const path = `businesses/${businessId}/products`;
  try {
    const q = publicOnly
      ? query(collection(db, path), where('isActive', '==', true), limit(100))
      : query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Product)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveProduct(params: {
  businessId: string;
  id?: string;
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
}): Promise<string> {
  const productId = params.id || generateSafeId('prd');
  const path = `businesses/${params.businessId}/products/${productId}`;
  const stockNum = Math.max(0, Math.round(Number(params.stock) || 0));
  const priceNum = Math.max(0, Math.round(Number(params.price) || 0));
  const safeUrl =
    params.imageUrl !== undefined
      ? params.imageUrl === ''
        ? ''
        : (params.imageUrl.startsWith('/') ||
            params.imageUrl.startsWith('https://') ||
            /^data:image\/(jpeg|jpg|png|webp);base64,/.test(params.imageUrl)) &&
          params.imageUrl.length <= 150000
          ? params.imageUrl.trim()
          : undefined
      : undefined;
  const cleanRecipe = Array.isArray(params.recipeItems)
    ? params.recipeItems
        .filter((r) => r && r.ingredientId && Number(r.amount) > 0)
        .slice(0, 15)
        .map((r) => ({
          ingredientId: r.ingredientId,
          ingredientName: r.ingredientName.trim().slice(0, 100),
          unit: r.unit,
          amount: Math.max(0.01, Number(r.amount)),
        }))
    : undefined;

  try {
    const base = cleanUndefined({
      categoryId: params.categoryId,
      categoryName: params.categoryName.trim().slice(0, 60),
      name: params.name.trim().slice(0, 100),
      description: params.description?.trim().slice(0, 300) || undefined,
      price: priceNum,
      stock: stockNum,
      lowStockThreshold: Math.max(0, Math.round(Number(params.lowStockThreshold) || 5)),
      imageUrl: safeUrl,
      sku: params.sku?.trim().slice(0, 40) || undefined,
      recipeItems: cleanRecipe,
      isAvailable: stockNum > 0 ? params.isAvailable : false,
      isActive: params.isActive,
      sortOrder: Math.max(0, Math.min(10000, Number(params.sortOrder) || 0)),
      updatedAt: serverTimestamp(),
    });

    if (params.id) {
      await updateDoc(doc(db, 'businesses', params.businessId, 'products', productId), base);
    } else {
      await setDoc(doc(db, 'businesses', params.businessId, 'products', productId), {
        id: productId,
        businessId: params.businessId,
        ...base,
        createdAt: serverTimestamp(),
      });
    }
    return productId;
  } catch (error) {
    handleFirestoreError(error, params.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteProduct(businessId: string, productId: string): Promise<void> {
  const path = `businesses/${businessId}/products/${productId}`;
  try {
    await deleteDoc(doc(db, 'businesses', businessId, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adjustProductStock(params: {
  businessId: string;
  productId: string;
  newStock: number;
  note?: string;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const productRef = doc(db, 'businesses', params.businessId, 'products', params.productId);
  const logId = generateSafeId('stk');
  const logRef = doc(db, 'businesses', params.businessId, 'stockLogs', logId);
  const targetStock = Math.max(0, Math.round(params.newStock));
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(productRef);
      if (!snap.exists()) throw new Error('Produk tidak ditemukan.');
      const prod = snap.data() as Product;
      const diff = targetStock - prod.stock;
      tx.update(productRef, {
        stock: targetStock,
        isAvailable: targetStock > 0 ? prod.isAvailable : false,
        updatedAt: serverTimestamp(),
      });
      tx.set(
        logRef,
        cleanUndefined({
          id: logId,
          businessId: params.businessId,
          productId: prod.id,
          productName: prod.name.slice(0, 100),
          changeQty: diff,
          previousStock: prod.stock,
          newStock: targetStock,
          reason: 'manual_adjust',
          note: params.note?.trim().slice(0, 200) || undefined,
          actorUid: params.actorUid,
          actorName: params.actorName.slice(0, 100),
          createdAt: serverTimestamp(),
        })
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, productRef.path);
  }
}

/**
 * User-triggered starter menu seeding (<= 8 docs, strictly explicit user button!)
 */
export async function seedStarterCatalog(businessId: string): Promise<void> {
  const batch = writeBatch(db);
  const catCoffee = generateSafeId('cat');
  const catFood = generateSafeId('cat');
  const catPastry = generateSafeId('cat');

  const categories = [
    { id: catCoffee, name: 'Kopi & Minuman', sortOrder: 1 },
    { id: catFood, name: 'Makanan Utama', sortOrder: 2 },
    { id: catPastry, name: 'Pastry & Camilan', sortOrder: 3 },
  ];

  for (const c of categories) {
    batch.set(doc(db, 'businesses', businessId, 'categories', c.id), {
      id: c.id,
      businessId,
      name: c.name,
      sortOrder: c.sortOrder,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const starterProducts = [
    {
      categoryId: catCoffee,
      categoryName: 'Kopi & Minuman',
      name: 'Es Kopi Susu Gula Aren',
      description: 'Espresso arabika pilihan, susu segar creamy, dan gula aren murni.',
      price: 25000,
      stock: 40,
      imageUrl: PRODUCT_IMAGE_PRESETS[0].url,
      sortOrder: 1,
    },
    {
      categoryId: catCoffee,
      categoryName: 'Kopi & Minuman',
      name: 'Iced Ceremonial Matcha',
      description: 'Matcha Jepang otentik berpadu susu dingin lembut dan seimbang.',
      price: 32000,
      stock: 25,
      imageUrl: PRODUCT_IMAGE_PRESETS[1].url,
      sortOrder: 2,
    },
    {
      categoryId: catCoffee,
      categoryName: 'Kopi & Minuman',
      name: 'Es Teh Lychee',
      description: 'Teh seduh wangi dengan buah leci segar dan daun mint.',
      price: 22000,
      stock: 30,
      imageUrl: PRODUCT_IMAGE_PRESETS[4].url,
      sortOrder: 3,
    },
    {
      categoryId: catFood,
      categoryName: 'Makanan Utama',
      name: 'Nasi Goreng Kampung',
      description: 'Nasi goreng rempah rumahan dengan telur mata sapi dan kerupuk.',
      price: 38000,
      stock: 20,
      imageUrl: PRODUCT_IMAGE_PRESETS[2].url,
      sortOrder: 4,
    },
    {
      categoryId: catPastry,
      categoryName: 'Pastry & Camilan',
      name: 'Butter Croissant',
      description: 'Croissant mentega renyah berlapis dipanggang segar setiap pagi.',
      price: 24000,
      stock: 15,
      imageUrl: PRODUCT_IMAGE_PRESETS[3].url,
      sortOrder: 5,
    },
  ];

  for (const p of starterProducts) {
    const pid = generateSafeId('prd');
    batch.set(doc(db, 'businesses', businessId, 'products', pid), {
      id: pid,
      businessId,
      categoryId: p.categoryId,
      categoryName: p.categoryName,
      name: p.name,
      description: p.description,
      price: p.price,
      stock: p.stock,
      lowStockThreshold: 5,
      imageUrl: p.imageUrl,
      isAvailable: true,
      isActive: true,
      sortOrder: p.sortOrder,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Add 3 default QR dining tables
  ['Meja 01', 'Meja 02', 'Meja 03'].forEach((label) => {
    const tid = generateSafeId('tbl');
    batch.set(doc(db, 'businesses', businessId, 'tables', tid), {
      id: tid,
      businessId,
      label,
      createdAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `businesses/${businessId}/products`);
  }
}

// =========================================================
// TABLES (OPTIONAL QR MEJA)
// =========================================================
export async function listDiningTables(businessId: string): Promise<DiningTable[]> {
  const path = `businesses/${businessId}/tables`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(50)));
    return snap.docs
      .map((d) => d.data() as DiningTable)
      .sort((a, b) => a.label.localeCompare(b.label, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addDiningTable(businessId: string, label: string, note?: string): Promise<DiningTable> {
  const id = generateSafeId('tbl');
  const path = `businesses/${businessId}/tables/${id}`;
  try {
    const payload = cleanUndefined({
      id,
      businessId,
      label: label.trim().slice(0, 30),
      note: note?.trim().slice(0, 120) || undefined,
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'businesses', businessId, 'tables', id), payload);
    return { ...(payload as unknown as DiningTable), createdAt: null };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteDiningTable(businessId: string, tableId: string): Promise<void> {
  const path = `businesses/${businessId}/tables/${tableId}`;
  try {
    await deleteDoc(doc(db, 'businesses', businessId, 'tables', tableId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================
// ORDERS (ATOMIC, IDEMPOTENT, SERVER-PRICE VALIDATED)
// =========================================================
export interface CreateOrderInput {
  business: Business;
  idempotencyKey: string; // Prevents double transactions!
  source: 'qr_catalog' | 'pos_direct';
  orderType: OrderType;
  tableLabel?: string;
  customerName?: string;
  orderNote?: string;
  items: { productId: string; qty: number; note?: string }[];
  paymentMethod: PaymentMethod;
  // For pos_direct immediate settlement only:
  markPaidNow?: boolean;
  completeNow?: boolean;
  cashTendered?: number;
  paymentReference?: string;
  actorUid?: string;
  actorName?: string;
}

export async function submitOrder(input: CreateOrderInput): Promise<{
  orderId: string;
  orderNumber: string;
  trackingCode: string;
  total: number;
  subtotal: number;
  taxAmount: number;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  changeAmount: number;
}> {
  const orderId = input.idempotencyKey;
  const orderRef = doc(db, 'businesses', input.business.id, 'orders', orderId);
  const trackingCode = generateTrackingCode();
  const orderNumber = generateOrderNumber();
  const isPosDirect = input.source === 'pos_direct';
  const markPaid = isPosDirect && Boolean(input.markPaidNow);
  const completeNow = isPosDirect && Boolean(input.completeNow) && markPaid;

  const orderStatus: OrderStatus = completeNow
    ? 'selesai'
    : markPaid
      ? 'dikonfirmasi'
      : 'baru';
  const paymentStatus: PaymentStatus = markPaid ? 'dibayar' : 'belum_dibayar';

  try {
    const result = await runTransaction(db, async (tx) => {
      // 1. Idempotency check
      const existingOrder = await tx.get(orderRef);
      if (existingOrder.exists()) {
        throw new Error('DUPLICATE_ORDER');
      }

      // 2. Read fresh product documents & business config inside transaction
      const bizSnap = await tx.get(doc(db, 'businesses', input.business.id));
      if (!bizSnap.exists()) {
        throw new Error('Usaha tidak ditemukan.');
      }
      const liveBiz = bizSnap.data() as Business;
      if (!liveBiz.isActive) {
        throw new Error('Toko sedang tidak menerima pesanan.');
      }

      const productSnaps = await Promise.all(
        input.items.map((it) => tx.get(doc(db, 'businesses', input.business.id, 'products', it.productId)))
      );

      const validatedItems: OrderItem[] = [];
      let subtotal = 0;
      let itemCount = 0;
      const stockUpdates: { ref: ReturnType<typeof doc>; prod: Product; newStock: number; qty: number }[] = [];

      for (let i = 0; i < input.items.length; i++) {
        const reqItem = input.items[i];
        const snap = productSnaps[i];
        if (!snap.exists()) {
          throw new Error('PRODUK_HABIS: Salah satu produk sudah tidak tersedia.');
        }
        const prod = snap.data() as Product;
        const qty = Math.max(1, Math.min(99, Math.round(reqItem.qty)));

        if (!prod.isActive || !prod.isAvailable || prod.stock <= 0) {
          throw new Error(`PRODUK_HABIS: ${prod.name} sedang habis.`);
        }
        if (qty > prod.stock) {
          throw new Error(`STOK_TIDAK_CUKUP: Sisa stok ${prod.name} hanya ${prod.stock}.`);
        }

        const unitPrice = Math.round(prod.price);
        const lineTotal = unitPrice * qty;
        subtotal += lineTotal;
        itemCount += qty;

        const orderItem: OrderItem = {
          productId: prod.id,
          name: prod.name.slice(0, 100),
          unitPrice,
          qty,
          lineTotal,
        };
        if (reqItem.note?.trim()) {
          orderItem.note = reqItem.note.trim().slice(0, 160);
        }
        validatedItems.push(orderItem);

        if (completeNow) {
          stockUpdates.push({
            ref: snap.ref,
            prod,
            qty,
            newStock: Math.max(0, prod.stock - qty),
          });
        }
      }

      const taxRatePercent = liveBiz.taxEnabled ? Math.max(0, Math.min(30, liveBiz.taxRatePercent || 0)) : 0;
      const taxAmount = Math.round((subtotal * taxRatePercent) / 100);
      const total = subtotal + taxAmount;

      let cashTendered: number | undefined;
      let changeAmount = 0;
      if (markPaid && input.paymentMethod === 'tunai') {
        cashTendered = Math.round(input.cashTendered ?? total);
        if (cashTendered < total) {
          throw new Error('Nominal tunai kurang dari total pembayaran.');
        }
        changeAmount = cashTendered - total;
      }

      const orderDoc = cleanUndefined({
        id: orderId,
        orderNumber,
        trackingCode,
        idempotencyKey: orderId,
        businessId: input.business.id,
        source: input.source,
        orderType: input.orderType,
        tableLabel: input.tableLabel?.trim().slice(0, 30) || undefined,
        customerName: input.customerName?.trim().slice(0, 80) || undefined,
        orderNote: input.orderNote?.trim().slice(0, 300) || undefined,
        items: validatedItems,
        itemCount,
        subtotal,
        taxRatePercent,
        taxAmount,
        total,
        orderStatus,
        paymentStatus,
        paymentMethod: input.paymentMethod,
        paymentReference: markPaid && input.paymentReference?.trim() ? input.paymentReference.trim().slice(0, 100) : undefined,
        cashTendered: markPaid && input.paymentMethod === 'tunai' ? cashTendered : undefined,
        changeAmount: markPaid && input.paymentMethod === 'tunai' ? changeAmount : undefined,
        paymentConfirmedBy: markPaid ? input.actorUid : undefined,
        paymentConfirmedName: markPaid ? input.actorName?.slice(0, 100) : undefined,
        stockDeducted: completeNow,
        stockRestored: false,
        createdByUid: isPosDirect ? input.actorUid : undefined,
        createdByName: isPosDirect ? input.actorName?.slice(0, 100) : undefined,
        dateKey: toDateKey(new Date()),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const itemSummary = validatedItems
        .map((it) => `${it.qty}x ${it.name}`)
        .join(', ')
        .slice(0, 300);

      const publicOrderDoc = cleanUndefined({
        trackingCode,
        orderId,
        orderNumber,
        businessId: input.business.id,
        businessName: liveBiz.name.slice(0, 100),
        businessSlug: liveBiz.slug,
        orderType: input.orderType,
        tableLabel: input.tableLabel?.trim().slice(0, 30) || undefined,
        orderStatus,
        paymentStatus,
        paymentMethod: input.paymentMethod,
        itemCount,
        itemSummary,
        subtotal,
        taxAmount,
        total,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Write order + public tracking atomically
      tx.set(orderRef, orderDoc);
      tx.set(doc(db, 'publicOrders', trackingCode), publicOrderDoc);

      // Deduct stock if completed directly at POS
      if (completeNow && input.actorUid) {
        for (const u of stockUpdates) {
          tx.update(u.ref, {
            stock: u.newStock,
            isAvailable: u.newStock > 0 ? u.prod.isAvailable : false,
            updatedAt: serverTimestamp(),
          });
          const logId = generateSafeId('stk');
          tx.set(
            doc(db, 'businesses', input.business.id, 'stockLogs', logId),
            cleanUndefined({
              id: logId,
              businessId: input.business.id,
              productId: u.prod.id,
              productName: u.prod.name.slice(0, 100),
              orderId,
              orderNumber,
              changeQty: -u.qty,
              previousStock: u.prod.stock,
              newStock: u.newStock,
              reason: 'sale',
              note: 'Transaksi kasir langsung selesai',
              actorUid: input.actorUid,
              actorName: (input.actorName || 'Kasir').slice(0, 100),
              createdAt: serverTimestamp(),
            })
          );
        }
      }

      return {
        orderId,
        orderNumber,
        trackingCode,
        total,
        subtotal,
        taxAmount,
        orderStatus,
        paymentStatus,
        changeAmount,
      };
    });

    return result;
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('PRODUK_HABIS:') ||
        error.message.includes('STOK_TIDAK_CUKUP:') ||
        error.message.includes('DUPLICATE_ORDER') ||
        error.message.includes('Nominal tunai kurang') ||
        error.message.includes('Toko sedang tidak'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, orderRef.path);
  }
}

export function subscribeBusinessOrders(
  businessId: string,
  onData: (orders: Order[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = `businesses/${businessId}/orders`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as Order));
    },
    (error) => {
      if (onError) onError(error);
      else console.error('Daftar pesanan belum bisa diperbarui.');
    }
  );
}

export function subscribePublicOrder(
  trackingCode: string,
  onData: (order: PublicOrderStatus | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const cleanCode = trackingCode.trim().toUpperCase();
  return onSnapshot(
    doc(db, 'publicOrders', cleanCode),
    (snap) => {
      if (!snap.exists()) onData(null);
      else onData(snap.data() as PublicOrderStatus);
    },
    (error) => {
      if (onError) onError(error);
      else console.error('Status pesanan belum bisa dimuat.');
    }
  );
}

function aggregateOrderItemQuantities(items: OrderItem[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const item of items) {
    if (!item.productId) continue;
    totals.set(item.productId, (totals.get(item.productId) || 0) + Math.max(0, item.qty));
  }
  return totals;
}

export async function confirmOrderPayment(params: {
  businessId: string;
  order: Order;
  paymentMethod: PaymentMethod;
  cashTendered?: number;
  paymentReference?: string;
  completeOrder?: boolean;
  actorUid: string;
  actorName: string;
}): Promise<{ changeAmount: number }> {
  const orderRef = doc(db, 'businesses', params.businessId, 'orders', params.order.id);
  const publicRef = doc(db, 'publicOrders', params.order.trackingCode);
  const safeActorName = (params.actorName || 'Kasir').trim().slice(0, 100) || 'Kasir';

  try {
    return await runTransaction(db, async (tx) => {
      const [orderSnap, publicSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(publicRef),
      ]);
      if (!orderSnap.exists()) throw new Error('Pesanan tidak ditemukan.');
      const liveOrder = orderSnap.data() as Order;
      if (liveOrder.orderStatus === 'dibatalkan') {
        throw new Error('Pesanan yang dibatalkan tidak dapat dibayar.');
      }

      let changeAmount = 0;
      let cashTendered: number | undefined;
      if (params.paymentMethod === 'tunai') {
        cashTendered = Math.round(params.cashTendered ?? liveOrder.total);
        if (cashTendered < liveOrder.total) {
          throw new Error('Nominal tunai kurang dari total tagihan.');
        }
        changeAmount = cashTendered - liveOrder.total;
      }

      const nextStatus: OrderStatus = params.completeOrder
        ? 'selesai'
        : liveOrder.orderStatus === 'baru'
          ? 'dikonfirmasi'
          : liveOrder.orderStatus;

      const shouldDeduct = nextStatus === 'selesai' && !liveOrder.stockDeducted;
      const qtyByProduct = shouldDeduct ? aggregateOrderItemQuantities(liveOrder.items) : new Map<string, number>();
      const productEntries = Array.from(qtyByProduct.entries());
      const productSnaps = shouldDeduct
        ? await Promise.all(
            productEntries.map(([productId]) =>
              tx.get(doc(db, 'businesses', params.businessId, 'products', productId))
            )
          )
        : [];

      const orderUpdate = cleanUndefined({
        paymentStatus: 'dibayar' as PaymentStatus,
        paymentMethod: params.paymentMethod,
        paymentReference: params.paymentReference?.trim().slice(0, 100) || undefined,
        cashTendered: params.paymentMethod === 'tunai' ? cashTendered : undefined,
        changeAmount: params.paymentMethod === 'tunai' ? changeAmount : undefined,
        paymentConfirmedBy: params.actorUid,
        paymentConfirmedName: safeActorName,
        orderStatus: nextStatus,
        stockDeducted: shouldDeduct ? true : Boolean(liveOrder.stockDeducted),
        updatedAt: serverTimestamp(),
      });

      tx.update(orderRef, orderUpdate);
      if (publicSnap.exists()) {
        tx.update(publicRef, {
          paymentStatus: 'dibayar',
          paymentMethod: params.paymentMethod,
          orderStatus: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }

      if (shouldDeduct) {
        for (let i = 0; i < productEntries.length; i++) {
          const [, totalQty] = productEntries[i];
          const pSnap = productSnaps[i];
          if (!pSnap?.exists() || totalQty <= 0) continue;
          const prod = pSnap.data() as Product;
          const currentStock = Number.isFinite(prod.stock) ? prod.stock : 0;
          const newStock = Math.max(0, currentStock - totalQty);
          tx.update(pSnap.ref, {
            stock: newStock,
            isAvailable: newStock > 0 ? Boolean(prod.isAvailable) : false,
            updatedAt: serverTimestamp(),
          });
          const logId = generateSafeId('stk');
          tx.set(
            doc(db, 'businesses', params.businessId, 'stockLogs', logId),
            cleanUndefined({
              id: logId,
              businessId: params.businessId,
              productId: prod.id,
              productName: prod.name.slice(0, 100),
              orderId: liveOrder.id,
              orderNumber: liveOrder.orderNumber,
              changeQty: -totalQty,
              previousStock: currentStock,
              newStock,
              reason: 'sale',
              note: 'Stok berkurang saat transaksi selesai',
              actorUid: params.actorUid,
              actorName: safeActorName,
              createdAt: serverTimestamp(),
            })
          );
        }
      }

      return { changeAmount };
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('Nominal tunai kurang') || error.message.includes('dibatalkan'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, orderRef.path);
  }
}

export async function updateOrderStatus(params: {
  businessId: string;
  order: Order;
  nextStatus: Exclude<OrderStatus, 'dibatalkan'>;
  actorUid: string;
  actorName: string;
  deductStockIfCompleting?: boolean;
}): Promise<void> {
  const orderRef = doc(db, 'businesses', params.businessId, 'orders', params.order.id);
  const publicRef = doc(db, 'publicOrders', params.order.trackingCode);
  const safeActorName = (params.actorName || 'Kasir').trim().slice(0, 100) || 'Kasir';

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, publicSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(publicRef),
      ]);
      if (!orderSnap.exists()) throw new Error('Pesanan tidak ditemukan.');
      const liveOrder = orderSnap.data() as Order;
      if (liveOrder.orderStatus === 'dibatalkan') {
        throw new Error('Pesanan yang dibatalkan tidak dapat diubah.');
      }

      const shouldDeduct =
        Boolean(params.deductStockIfCompleting) &&
        params.nextStatus === 'selesai' &&
        !liveOrder.stockDeducted;

      const qtyByProduct = shouldDeduct ? aggregateOrderItemQuantities(liveOrder.items) : new Map<string, number>();
      const productEntries = Array.from(qtyByProduct.entries());
      const productSnaps = shouldDeduct
        ? await Promise.all(
            productEntries.map(([productId]) =>
              tx.get(doc(db, 'businesses', params.businessId, 'products', productId))
            )
          )
        : [];

      const updateFields: Record<string, unknown> = {
        orderStatus: params.nextStatus,
        updatedAt: serverTimestamp(),
      };
      if (shouldDeduct) {
        updateFields.stockDeducted = true;
      }

      tx.update(orderRef, updateFields);
      if (publicSnap.exists()) {
        tx.update(publicRef, {
          orderStatus: params.nextStatus,
          updatedAt: serverTimestamp(),
        });
      }

      if (shouldDeduct) {
        for (let i = 0; i < productEntries.length; i++) {
          const [, totalQty] = productEntries[i];
          const pSnap = productSnaps[i];
          if (!pSnap?.exists() || totalQty <= 0) continue;
          const prod = pSnap.data() as Product;
          const currentStock = Number.isFinite(prod.stock) ? prod.stock : 0;
          const newStock = Math.max(0, currentStock - totalQty);
          tx.update(pSnap.ref, {
            stock: newStock,
            isAvailable: newStock > 0 ? Boolean(prod.isAvailable) : false,
            updatedAt: serverTimestamp(),
          });
          const logId = generateSafeId('stk');
          tx.set(
            doc(db, 'businesses', params.businessId, 'stockLogs', logId),
            cleanUndefined({
              id: logId,
              businessId: params.businessId,
              productId: prod.id,
              productName: prod.name.slice(0, 100),
              orderId: liveOrder.id,
              orderNumber: liveOrder.orderNumber,
              changeQty: -totalQty,
              previousStock: currentStock,
              newStock,
              reason: 'sale',
              note: 'Stok berkurang saat pesanan selesai',
              actorUid: params.actorUid,
              actorName: safeActorName,
              createdAt: serverTimestamp(),
            })
          );
        }
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, orderRef.path);
  }
}

export async function cancelOrder(params: {
  businessId: string;
  order: Order;
  reason: string;
  restoreStock: boolean;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const orderRef = doc(db, 'businesses', params.businessId, 'orders', params.order.id);
  const publicRef = doc(db, 'publicOrders', params.order.trackingCode);
  const safeActorName = (params.actorName || 'Kasir').trim().slice(0, 100) || 'Kasir';

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, publicSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(publicRef),
      ]);
      if (!orderSnap.exists()) throw new Error('Pesanan tidak ditemukan.');
      const liveOrder = orderSnap.data() as Order;
      if (liveOrder.orderStatus === 'dibatalkan') {
        throw new Error('Pesanan sudah dibatalkan sebelumnya.');
      }

      const shouldRestore =
        params.restoreStock && Boolean(liveOrder.stockDeducted) && !liveOrder.stockRestored;

      const qtyByProduct = shouldRestore ? aggregateOrderItemQuantities(liveOrder.items) : new Map<string, number>();
      const productEntries = Array.from(qtyByProduct.entries());
      const productSnaps = shouldRestore
        ? await Promise.all(
            productEntries.map(([productId]) =>
              tx.get(doc(db, 'businesses', params.businessId, 'products', productId))
            )
          )
        : [];

      tx.update(orderRef, {
        orderStatus: 'dibatalkan',
        cancelReason: params.reason.trim().slice(0, 240),
        cancelledBy: params.actorUid,
        stockRestored: shouldRestore ? true : Boolean(liveOrder.stockRestored),
        updatedAt: serverTimestamp(),
      });
      if (publicSnap.exists()) {
        tx.update(publicRef, {
          orderStatus: 'dibatalkan',
          updatedAt: serverTimestamp(),
        });
      }

      if (shouldRestore) {
        for (let i = 0; i < productEntries.length; i++) {
          const [, totalQty] = productEntries[i];
          const pSnap = productSnaps[i];
          if (!pSnap?.exists() || totalQty <= 0) continue;
          const prod = pSnap.data() as Product;
          const currentStock = Number.isFinite(prod.stock) ? prod.stock : 0;
          const newStock = currentStock + totalQty;
          tx.update(pSnap.ref, {
            stock: newStock,
            isAvailable: true,
            updatedAt: serverTimestamp(),
          });
          const logId = generateSafeId('stk');
          tx.set(
            doc(db, 'businesses', params.businessId, 'stockLogs', logId),
            cleanUndefined({
              id: logId,
              businessId: params.businessId,
              productId: prod.id,
              productName: prod.name.slice(0, 100),
              orderId: liveOrder.id,
              orderNumber: liveOrder.orderNumber,
              changeQty: totalQty,
              previousStock: currentStock,
              newStock,
              reason: 'cancel_restore',
              note: `Pembatalan: ${params.reason.trim().slice(0, 150)}`,
              actorUid: params.actorUid,
              actorName: safeActorName,
              createdAt: serverTimestamp(),
            })
          );
        }
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, orderRef.path);
  }
}

export async function refundOrderPayment(params: {
  businessId: string;
  order: Order;
  reason: string;
  actorUid: string;
}): Promise<void> {
  const orderRef = doc(db, 'businesses', params.businessId, 'orders', params.order.id);
  const publicRef = doc(db, 'publicOrders', params.order.trackingCode);

  try {
    await runTransaction(db, async (tx) => {
      const [orderSnap, publicSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(publicRef),
      ]);
      if (!orderSnap.exists()) throw new Error('Pesanan tidak ditemukan.');
      tx.update(orderRef, {
        paymentStatus: 'dikembalikan',
        refundReason: params.reason.trim().slice(0, 240),
        refundedBy: params.actorUid,
        updatedAt: serverTimestamp(),
      });
      if (publicSnap.exists()) {
        tx.update(publicRef, {
          paymentStatus: 'dikembalikan',
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, orderRef.path);
  }
}

export async function listStockLogs(businessId: string): Promise<StockLog[]> {
  const path = `businesses/${businessId}/stockLogs`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StockLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// =========================================================
// RAW MATERIALS / INGREDIENTS (BAHAN BAKU)
// =========================================================
export async function listIngredients(businessId: string): Promise<Ingredient[]> {
  const path = `businesses/${businessId}/ingredients`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(150)));
    return snap.docs
      .map((d) => d.data() as Ingredient)
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveIngredient(params: {
  businessId: string;
  id?: string;
  name: string;
  unit: IngredientUnit;
  stock: number;
  minStock: number;
  costPerUnit?: number;
  supplier?: string;
  isActive: boolean;
}): Promise<string> {
  const id = params.id || generateSafeId('ing');
  const path = `businesses/${params.businessId}/ingredients/${id}`;
  const stockNum = Math.max(0, Number(params.stock) || 0);
  const minNum = Math.max(0, Number(params.minStock) || 0);
  const costNum =
    params.costPerUnit !== undefined && Number.isFinite(Number(params.costPerUnit))
      ? Math.max(0, Number(params.costPerUnit))
      : undefined;

  try {
    const payload = cleanUndefined({
      name: params.name.trim().slice(0, 100),
      unit: params.unit,
      stock: Number(stockNum.toFixed(2)),
      minStock: Number(minNum.toFixed(2)),
      costPerUnit: costNum,
      supplier: params.supplier?.trim().slice(0, 120) || undefined,
      isActive: params.isActive,
      updatedAt: serverTimestamp(),
    });

    if (params.id) {
      await updateDoc(doc(db, 'businesses', params.businessId, 'ingredients', id), payload);
    } else {
      await setDoc(doc(db, 'businesses', params.businessId, 'ingredients', id), {
        id,
        businessId: params.businessId,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, params.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteIngredient(businessId: string, ingredientId: string): Promise<void> {
  const path = `businesses/${businessId}/ingredients/${ingredientId}`;
  try {
    await deleteDoc(doc(db, 'businesses', businessId, 'ingredients', ingredientId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adjustIngredientStock(params: {
  businessId: string;
  ingredientId: string;
  newStock: number;
  reason: IngredientLogReason;
  note?: string;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const ingRef = doc(db, 'businesses', params.businessId, 'ingredients', params.ingredientId);
  const logId = generateSafeId('ilg');
  const logRef = doc(db, 'businesses', params.businessId, 'ingredientLogs', logId);
  const targetStock = Number(Math.max(0, Number(params.newStock) || 0).toFixed(2));

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ingRef);
      if (!snap.exists()) throw new Error('Bahan baku tidak ditemukan.');
      const ing = snap.data() as Ingredient;
      const diff = Number((targetStock - ing.stock).toFixed(2));
      tx.update(ingRef, {
        stock: targetStock,
        updatedAt: serverTimestamp(),
      });
      tx.set(
        logRef,
        cleanUndefined({
          id: logId,
          businessId: params.businessId,
          ingredientId: ing.id,
          ingredientName: ing.name.slice(0, 100),
          unit: ing.unit,
          changeQty: diff,
          previousStock: ing.stock,
          newStock: targetStock,
          reason: params.reason,
          note: params.note?.trim().slice(0, 200) || undefined,
          actorUid: params.actorUid,
          actorName: params.actorName.slice(0, 100),
          createdAt: serverTimestamp(),
        })
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, ingRef.path);
  }
}

export async function listIngredientLogs(businessId: string): Promise<IngredientLog[]> {
  const path = `businesses/${businessId}/ingredientLogs`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as IngredientLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function seedStarterIngredients(businessId: string): Promise<void> {
  const starter: {
    name: string;
    unit: IngredientUnit;
    stock: number;
    minStock: number;
    costPerUnit: number;
    supplier: string;
  }[] = [
    { name: 'Biji Kopi Arabika', unit: 'gram', stock: 1200, minStock: 300, costPerUnit: 250, supplier: 'Roastery Lokal' },
    { name: 'Susu Segar UHT', unit: 'ml', stock: 4000, minStock: 1000, costPerUnit: 22, supplier: 'Distributor Susu' },
    { name: 'Gula Aren Cair', unit: 'ml', stock: 1500, minStock: 400, costPerUnit: 35, supplier: 'Petani Aren' },
    { name: 'Cup Dingin 16oz + Tutup', unit: 'pcs', stock: 120, minStock: 30, costPerUnit: 850, supplier: 'Toko Kemasan' },
    { name: 'Bubuk Matcha Ceremonial', unit: 'gram', stock: 180, minStock: 80, costPerUnit: 950, supplier: 'Importir Teh' },
    { name: 'Mentega Croissant', unit: 'gram', stock: 500, minStock: 150, costPerUnit: 180, supplier: 'Toko Bahan Kue' },
  ];

  const batch = writeBatch(db);
  for (const item of starter) {
    const id = generateSafeId('ing');
    batch.set(doc(db, 'businesses', businessId, 'ingredients', id), {
      id,
      businessId,
      name: item.name,
      unit: item.unit,
      stock: item.stock,
      minStock: item.minStock,
      costPerUnit: item.costPerUnit,
      supplier: item.supplier,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `businesses/${businessId}/ingredients`);
  }
}

/**
 * Safely deduct linked raw material stock when an order is completed.
 * Aggregates usage per ingredient across all items and clamps stock at 0.
 */
export async function deductIngredientsForOrder(params: {
  businessId: string;
  orderId: string;
  orderNumber: string;
  items: { productId: string; qty: number }[];
  products: Product[];
  actorUid: string;
  actorName: string;
}): Promise<number> {
  const usageMap = new Map<string, number>();
  for (const item of params.items) {
    const prod = params.products.find((p) => p.id === item.productId);
    if (!prod?.recipeItems?.length) continue;
    for (const r of prod.recipeItems) {
      if (!r.ingredientId || r.amount <= 0) continue;
      const totalUse = r.amount * item.qty;
      usageMap.set(r.ingredientId, (usageMap.get(r.ingredientId) || 0) + totalUse);
    }
  }
  if (usageMap.size === 0) return 0;

  let deductedCount = 0;
  try {
    await runTransaction(db, async (tx) => {
      const entries = Array.from(usageMap.entries());
      const snaps = await Promise.all(
        entries.map(([ingId]) => tx.get(doc(db, 'businesses', params.businessId, 'ingredients', ingId)))
      );

      for (let i = 0; i < entries.length; i++) {
        const [, amountUsedRaw] = entries[i];
        const snap = snaps[i];
        if (!snap.exists()) continue;
        const ing = snap.data() as Ingredient;
        const amountUsed = Number(amountUsedRaw.toFixed(2));
        const nextStock = Number(Math.max(0, ing.stock - amountUsed).toFixed(2));
        const actualDiff = Number((nextStock - ing.stock).toFixed(2));
        tx.update(snap.ref, {
          stock: nextStock,
          updatedAt: serverTimestamp(),
        });
        const logId = generateSafeId('ilg');
        tx.set(
          doc(db, 'businesses', params.businessId, 'ingredientLogs', logId),
          cleanUndefined({
            id: logId,
            businessId: params.businessId,
            ingredientId: ing.id,
            ingredientName: ing.name.slice(0, 100),
            unit: ing.unit,
            changeQty: actualDiff,
            previousStock: ing.stock,
            newStock: nextStock,
            reason: 'usage',
            orderId: params.orderId,
            orderNumber: params.orderNumber,
            note: 'Pemakaian otomatis dari transaksi',
            actorUid: params.actorUid,
            actorName: params.actorName.slice(0, 100),
            createdAt: serverTimestamp(),
          })
        );
        deductedCount += 1;
      }
    });
  } catch {
    // Non-fatal: do not block completed sale if ingredient sync hits a network hiccup.
    console.error('Stok bahan baku belum berhasil diperbarui otomatis.');
  }
  return deductedCount;
}

export interface BusinessBackupSnapshot {
  version: number;
  exportedAt: string;
  business: Business | null;
  categories: Category[];
  products: Product[];
  ingredients: Ingredient[];
  tables: DiningTable[];
  orders: Order[];
  stockLogs: StockLog[];
  ingredientLogs: IngredientLog[];
}

export async function exportBusinessBackup(businessId: string): Promise<BusinessBackupSnapshot> {
  const ordersPath = `businesses/${businessId}/orders`;
  try {
    const [business, categories, products, ingredients, tables, stockLogs, ingredientLogs, ordersSnap] =
      await Promise.all([
        getBusinessById(businessId),
        listCategories(businessId, false),
        listProducts(businessId, false),
        listIngredients(businessId),
        listDiningTables(businessId),
        listStockLogs(businessId),
        listIngredientLogs(businessId),
        getDocs(query(collection(db, ordersPath), orderBy('createdAt', 'desc'), limit(500))),
      ]);

    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      business,
      categories,
      products,
      ingredients,
      tables,
      orders: ordersSnap.docs.map((d) => d.data() as Order),
      stockLogs,
      ingredientLogs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, ordersPath);
  }
}
