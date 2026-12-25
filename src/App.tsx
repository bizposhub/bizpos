import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleProvider } from './lib/firebase';
import {
  ensureUserProfile,
  getBusinessById,
  listPendingInvitesForEmail,
  listUserMemberships,
  updateActiveBusinessId,
} from './lib/db';
import type { Business, MemberRole, StaffInvite, UserMembership } from './types/pos';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { AppUpdateManager } from './components/ui/AppUpdateManager';
import { OfflineIndicator } from './components/ui/OfflineIndicator';
import { LandingView } from './components/LandingView';
import { OnboardingView } from './components/OnboardingView';
import { CatalogView } from './components/CatalogView';
import { TrackOrderView } from './components/TrackOrderView';
import { WorkspaceShell } from './components/WorkspaceShell';

interface RouteState {
  mode: 'home' | 'catalog' | 'track' | 'workspace';
  slug?: string;
  table?: string;
  trackingCode?: string;
}

function parseHashRoute(): RouteState {
  const raw = window.location.hash || '#/';
  const cleaned = raw.startsWith('#') ? raw.slice(1) : raw;
  const [pathPart, queryPart] = cleaned.split('?');
  const params = new URLSearchParams(queryPart || '');

  const catalogMatch = pathPart.match(/^\/katalog\/([^/]+)$/);
  if (catalogMatch) {
    return {
      mode: 'catalog',
      slug: decodeURIComponent(catalogMatch[1]),
      table: params.get('meja') || undefined,
    };
  }

  const trackMatch = pathPart.match(/^\/lacak\/([^/]+)$/);
  if (trackMatch) {
    return {
      mode: 'track',
      trackingCode: decodeURIComponent(trackMatch[1]).toUpperCase(),
    };
  }

  if (pathPart === '/panel') {
    return { mode: 'workspace' };
  }

  return { mode: 'home' };
}

function BizPOSApp() {
  const [route, setRoute] = useState<RouteState>(() => parseHashRoute());
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');

  const [memberships, setMemberships] = useState<UserMembership[]>([]);
  const [pendingInvites, setPendingInvites] = useState<StaffInvite[]>([]);
  const [activeBusiness, setActiveBusiness] = useState<Business | null>(null);
  const [activeRole, setActiveRole] = useState<MemberRole>('owner');
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const hydratingRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);

  const navigateHash = useCallback((hash: string) => {
    window.location.hash = hash;
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const hydrateUserWorkspace = useCallback(async (firebaseUser: User, force = false) => {
    if (!firebaseUser.email) return;
    if (!force && hydratingRef.current && hydratingRef.current.uid === firebaseUser.uid) {
      await hydratingRef.current.promise;
      return;
    }

    const task = (async () => {
      setWorkspaceLoading(true);
      try {
        const profile = await ensureUserProfile(
          firebaseUser.uid,
          firebaseUser.email!,
          firebaseUser.displayName || firebaseUser.email!.split('@')[0]
        );
        const [mList, invList] = await Promise.all([
          listUserMemberships(firebaseUser.uid),
          listPendingInvitesForEmail(firebaseUser.email!),
        ]);
        setMemberships(mList);
        setPendingInvites(invList);

        if (mList.length > 0) {
          const preferred =
            mList.find((m) => m.businessId === profile.activeBusinessId) || mList[0];
          const biz = await getBusinessById(preferred.businessId);
          if (biz) {
            setActiveBusiness(biz);
            setActiveRole(preferred.role);
          } else {
            setActiveBusiness(null);
          }
        } else {
          setActiveBusiness(null);
        }
      } catch {
        console.error('Data usaha belum berhasil dimuat.');
      } finally {
        setWorkspaceLoading(false);
        if (hydratingRef.current?.uid === firebaseUser.uid) {
          hydratingRef.current = null;
        }
      }
    })();

    hydratingRef.current = { uid: firebaseUser.uid, promise: task };
    await task;
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthReady(true);
      if (fbUser) {
        void hydrateUserWorkspace(fbUser);
      } else {
        hydratingRef.current = null;
        setMemberships([]);
        setPendingInvites([]);
        setActiveBusiness(null);
      }
    });
    return unsub;
  }, [hydrateUserWorkspace]);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        navigateHash('#/panel');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Gagal masuk dengan Google. Pastikan popup diizinkan dan coba lagi.');
      }
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    navigateHash('#/');
  };

  const handleSelectBusiness = async (businessId: string) => {
    if (!user) return;
    const target = memberships.find((m) => m.businessId === businessId);
    if (!target) return;
    setWorkspaceLoading(true);
    try {
      const biz = await getBusinessById(businessId);
      if (biz) {
        setActiveBusiness(biz);
        setActiveRole(target.role);
        await updateActiveBusinessId(user.uid, businessId);
      }
    } finally {
      setWorkspaceLoading(false);
    }
  };

  // Public Catalog route (no login required!)
  if (route.mode === 'catalog' && route.slug) {
    return (
      <CatalogView
        slug={route.slug}
        initialTable={route.table}
        onBackHome={() => navigateHash(user && activeBusiness ? '#/panel' : '#/')}
        onOrderCreated={(trackingCode) => navigateHash(`#/lacak/${encodeURIComponent(trackingCode)}`)}
      />
    );
  }

  // Public Order Tracking route (no login required!)
  if (route.mode === 'track' && route.trackingCode) {
    return (
      <TrackOrderView
        trackingCode={route.trackingCode}
        onBackCatalog={(slug) => navigateHash(`#/katalog/${encodeURIComponent(slug)}`)}
        onBackHome={() => navigateHash('#/')}
      />
    );
  }

  // Authenticated Panel route
  if (route.mode === 'workspace') {
    if (!authReady || (user && workspaceLoading)) {
      return (
        <div className="min-h-screen bg-[#F2F5F3] flex items-center justify-center p-6">
          <div className="text-center space-y-3">
            <div className="w-9 h-9 rounded-full border-[3px] border-[#C6E0D3] border-t-[#00704A] animate-spin mx-auto" />
            <p className="text-sm font-medium text-[#52635B]">Menyiapkan ruang kerja BizPOS...</p>
          </div>
        </div>
      );
    }

    if (!user) {
      return (
        <LandingView
          onSignIn={() => void handleSignIn()}
          onOpenTrack={(code) => navigateHash(`#/lacak/${encodeURIComponent(code)}`)}
          onOpenCatalogSlug={(slug) => navigateHash(`#/katalog/${encodeURIComponent(slug)}`)}
          authLoading={!authReady}
          isSignedIn={false}
          onEnterWorkspace={() => navigateHash('#/panel')}
        />
      );
    }

    if (!activeBusiness) {
      return (
        <OnboardingView
          uid={user.uid}
          email={user.email || ''}
          displayName={user.displayName || user.email?.split('@')[0] || 'Owner'}
          pendingInvites={pendingInvites}
          onBusinessReady={(biz) => {
            setActiveBusiness(biz);
            setActiveRole('owner');
            void hydrateUserWorkspace(user);
          }}
          onInviteAccepted={() => void hydrateUserWorkspace(user)}
          onSignOut={() => void handleSignOut()}
        />
      );
    }

    return (
      <WorkspaceShell
        business={activeBusiness}
        role={activeRole}
        memberships={memberships}
        userUid={user.uid}
        userName={user.displayName || user.email?.split('@')[0] || 'Pengguna'}
        userEmail={user.email || ''}
        onSelectBusiness={(id) => void handleSelectBusiness(id)}
        onBusinessUpdated={(next) => setActiveBusiness(next)}
        onOpenCatalog={(slug, table) =>
          navigateHash(
            table
              ? `#/katalog/${encodeURIComponent(slug)}?meja=${encodeURIComponent(table)}`
              : `#/katalog/${encodeURIComponent(slug)}`
          )
        }
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  // Default Landing Page
  return (
    <>
      {authError && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm p-3.5 rounded-xl bg-[#FBEAEA] border border-[#E8C1C1] text-[#8B2626] text-xs shadow-lg">
          {authError}
        </div>
      )}
      <LandingView
        onSignIn={() => void handleSignIn()}
        onOpenTrack={(code) => navigateHash(`#/lacak/${encodeURIComponent(code)}`)}
        onOpenCatalogSlug={(slug) => navigateHash(`#/katalog/${encodeURIComponent(slug)}`)}
        authLoading={!authReady}
        isSignedIn={Boolean(user)}
        onEnterWorkspace={() => navigateHash('#/panel')}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BizPOSApp />
      <AppUpdateManager />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
