import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const safeCode =
    rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('Missing or insufficient permissions')
      ? 'permission_denied'
      : rawMessage.includes('Quota exceeded')
        ? 'quota_exceeded'
        : 'request_failed';

  const errInfo: FirestoreErrorInfo = {
    error: safeCode === 'permission_denied'
      ? 'Missing or insufficient permissions'
      : safeCode === 'quota_exceeded'
        ? 'Quota exceeded'
        : 'Permintaan tidak dapat diproses.',
    authInfo: {
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
    },
    operationType,
    path,
  };
  const segments = (path || '').split('/').filter(Boolean);
  const resourceLabel = segments.length >= 3 ? segments[2] : segments[0] || 'data';
  console.error(`Koneksi data bermasalah (${operationType} ${resourceLabel}: ${safeCode})`);
  throw new Error(JSON.stringify(errInfo));
}

export function parseUserFriendlyError(
  error: unknown,
  fallback = 'Maaf, prosesnya belum berhasil. Coba ulangi sebentar lagi.'
): string {
  if (!error) return fallback;
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('Quota exceeded')) {
    return 'Pemakaian harian sedang penuh. Silakan coba lagi besok.';
  }
  if (raw.includes('Missing or insufficient permissions') || raw.includes('PERMISSION_DENIED')) {
    return 'Akun ini belum punya izin untuk melakukan tindakan tersebut.';
  }
  if (raw.includes('STOK_TIDAK_CUKUP:')) {
    return raw.split('STOK_TIDAK_CUKUP:')[1].trim();
  }
  if (raw.includes('PRODUK_HABIS:')) {
    return raw.split('PRODUK_HABIS:')[1].trim();
  }
  if (raw.includes('SLUG_SUDAH_DIPAKAI')) {
    return 'Nama tautan katalog sudah dipakai usaha lain. Coba pakai nama berbeda.';
  }
  if (raw.includes('DUPLICATE_ORDER')) {
    return 'Pesanan ini sudah masuk sebelumnya, jadi tidak dicatat dua kali.';
  }
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed.error) {
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return 'Akun ini belum punya izin untuk melakukan tindakan tersebut.';
      }
      if (parsed.error.includes('Quota exceeded')) {
        return 'Pemakaian harian sedang penuh. Silakan coba lagi besok.';
      }
      return fallback;
    }
  } catch {
    // Plain message
  }
  if (raw.length < 140 && !raw.startsWith('{') && !/[A-Z_]{5,}/.test(raw)) {
    return raw;
  }
  return fallback;
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Koneksi layanan sedang terputus.');
      return false;
    }
    return true;
  }
}

void testConnection();
