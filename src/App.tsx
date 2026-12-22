import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Store, Category, Product, ViewMode } from './types';
import { dbService, MerchantSession } from './services/db';
import { Navbar } from './components/Navbar';
import { LandingView } from './views/LandingView';
import { StorefrontSkeleton } from './components/StorefrontSkeleton';
import { NotFoundView } from './views/NotFoundView';
import { LegalView } from './views/LegalView';
import { ReferralCodesView } from './views/ReferralCodesView';

const MerchantDashboardView = lazy(() =>
  import('./views/MerchantDashboardView').then((module) => ({ default: module.MerchantDashboardView })),
);
const MerchantLoginView = lazy(() =>
  import('./views/MerchantLoginView').then((module) => ({ default: module.MerchantLoginView })),
);
const LicenseManagerView = lazy(() =>
  import('./views/LicenseManagerView').then((module) => ({ default: module.LicenseManagerView })),
);
const StorefrontView = lazy(() =>
  import('./views/StorefrontView').then((module) => ({ default: module.StorefrontView })),
);
const RegisterView = lazy(() =>
  import('./views/RegisterView').then((module) => ({ default: module.RegisterView })),
);
import { updatePageSeo } from './utils/seo';
import { trackEvent } from './utils/analytics';
import { Toaster, toast } from 'sonner';
import { AlertCircle, Home, RefreshCw, Store as StoreIcon, WifiOff } from 'lucide-react';
import posthog from 'posthog-js';

interface StoreData {
  store: Store;
  categories: Category[];
  products: Product[];
  isOffline?: boolean;
}

function viewFromPath(): ViewMode {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/') {
    if (new URLSearchParams(window.location.search).get('store')) return 'storefront';
    return 'landing';
  }
  if (path === '/karis-hq') return 'admin';
  if (path === '/codes-parrainage') return 'referrals';
  if (path === '/creer-boutique' || path === '/register') return 'register';
  if (path === '/merchant' || path.startsWith('/merchant/')) return 'merchant';
  if (path.startsWith('/boutique/')) return 'storefront';
  if (path === '/cgu-cgv') return 'terms';
  if (path === '/confidentialite') return 'privacy';
  return 'not-found';
}

function slugFromLocation(): string | null {
  const match = window.location.pathname.match(/^\/boutique\/([^/]+)\/?$/);
  if (match) return decodeURIComponent(match[1]);
  return new URLSearchParams(window.location.search).get('store');
}

function storePath(slug: string): string {
  return `/boutique/${encodeURIComponent(slug)}`;
}

const ViewFallback: React.FC<{ label?: string }> = ({ label }) => (
  <div className="min-h-[60vh] flex flex-col items-center justify-center p-4">
    <div className="w-8 h-8 border-[3px] border-ink-200 border-t-brand-600 rounded-full animate-spin mb-3" />
    <span className="text-xs text-ink-500">{label ?? 'Chargement...'}</span>
  </div>
);

export const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<ViewMode>(() => viewFromPath());
  const [activeStore, setActiveStore] = useState<Store | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(() => viewFromPath() === 'storefront');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [publicStores, setPublicStores] = useState<Store[]>([]);
  const [isStoresLoading, setIsStoresLoading] = useState(() => viewFromPath() === 'landing');

  const [merchantSession, setMerchantSession] = useState<MerchantSession | null>(
    () => dbService.getMerchantSession(),
  );
  const [merchantData, setMerchantData] = useState<StoreData | null>(null);
  const [isMerchantLoading, setIsMerchantLoading] = useState(false);

  const [isOfflineData, setIsOfflineData] = useState(false);

  const loadLandingStores = useCallback(async () => {
    setIsStoresLoading(true);
    try {
      const res = await dbService.getAllStores();
      setPublicStores(res.stores);
      if (res.isOffline) {
        setIsOfflineData(true);
      }
    } finally {
      setIsStoresLoading(false);
    }
  }, []);

  const loadPublicStore = useCallback(async (targetSlug?: string) => {
    const requestedSlug = targetSlug || slugFromLocation();

    if (!requestedSlug) {
      setActiveStore(null);
      setLoadError(null);
      setCurrentView('landing');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);

    try {
      const data = await dbService.getStoreBySlug(requestedSlug);

      if (!data) {
        setActiveStore(null);
        setLoadError("Cette vitrine est actuellement indisponible ou introuvable.");
        return;
      }

      setActiveStore(data.store);
      setCategories(data.categories);
      setProducts(data.products);
      if (data.isOffline) {
        setIsOfflineData(true);
      } else {
        setIsOfflineData(false);
      }

      // Update dynamic SEO for storefront
      updatePageSeo({
        title: `${data.store.name} — Vitrine Officielle & Catalogue`,
        description: data.store.description || data.store.tagline || `Découvrez le catalogue et commandez sur WhatsApp chez ${data.store.name} à ${data.store.city}.`,
        canonicalPath: storePath(data.store.slug),
        image: data.store.banner_url || data.store.logo_url,
      });

      if (viewFromPath() === 'storefront') {
        window.history.replaceState({}, '', storePath(data.store.slug));
      }
    } catch (error) {
      console.error(error);
      setActiveStore(null);
      setLoadError("Impossible de charger la vitrine. Vérifiez votre connexion puis réessayez.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadMerchantData = useCallback(async (): Promise<StoreData | null> => {
    const session = dbService.getMerchantSession();
    setMerchantSession(session);

    if (!session) {
      setMerchantData(null);
      return null;
    }

    setIsMerchantLoading(true);
    try {
      const validation = await dbService.validateMerchantSession();
      if (!validation.valid) {
        dbService.clearMerchantSession();
        setMerchantSession(null);
        setMerchantData(null);
        toast.error("Votre session a expiré. Reconnectez-vous.");
        return null;
      }

      const data = await dbService.getStoreBySlug(session.storeSlug);
      if (!data) {
        dbService.clearMerchantSession();
        setMerchantSession(null);
        setMerchantData(null);
        toast.error("Votre session a expiré. Reconnectez-vous.");
        return null;
      }
      setMerchantData(data);
      if (validation.offline && data.isOffline) setIsOfflineData(true);
      return data;
    } finally {
      setIsMerchantLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialView = viewFromPath();
    if (initialView === 'storefront') {
      void loadPublicStore();
    } else if (initialView === 'landing') {
      void loadLandingStores();
      const params = new URLSearchParams(window.location.search);
      const campaign = params.get('utm_campaign') || params.get('utm_source');
      if (campaign) {
        try {
          const key = `ve_landing_tracked_${campaign}`;
          if (!sessionStorage.getItem(key)) {
            sessionStorage.setItem(key, '1');
            trackEvent('landing_open', { campaign });
          }
        } catch {
          trackEvent('landing_open', { campaign });
        }
      }
    } else if (initialView === 'terms') {
      updatePageSeo({
        title: 'CGU/CGV — VitrineExpress',
        description: 'Conditions générales d’utilisation et de vente de VitrineExpress.',
        canonicalPath: '/cgu-cgv',
      });
    } else if (initialView === 'privacy') {
      updatePageSeo({
        title: 'Politique de confidentialité — VitrineExpress',
        description: 'Données collectées, finalités, sécurité et droits des utilisateurs VitrineExpress.',
        canonicalPath: '/confidentialite',
      });
    }

    const session = dbService.getMerchantSession();
    if (session) void loadMerchantData();
  }, [loadLandingStores, loadMerchantData, loadPublicStore]);

  useEffect(() => {
    const trackWhatsAppClick = (event: MouseEvent) => {
      if (currentView !== 'storefront') return;
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest<HTMLAnchorElement>('a[href^="https://wa.me/"]');
      if (!anchor) return;
      trackEvent('whatsapp_order_click', { storeRef: slugFromLocation() });
    };

    document.addEventListener('click', trackWhatsAppClick);
    return () => document.removeEventListener('click', trackWhatsAppClick);
  }, [currentView]);

  useEffect(() => {
    const onPopState = () => {
      const nextView = viewFromPath();
      setCurrentView(nextView);
      setSearchQuery('');

      if (nextView === 'merchant') {
        void loadMerchantData();
      } else if (nextView === 'storefront') {
        void loadPublicStore();
      } else if (nextView === 'landing') {
        setLoadError(null);
        void loadLandingStores();
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [loadLandingStores, loadMerchantData, loadPublicStore]);

  const navigate = (view: ViewMode) => {
    setSearchQuery('');

    if (view === 'landing') {
      setCurrentView('landing');
      setLoadError(null);
      window.history.pushState({}, '', '/');
      updatePageSeo({
        title: 'VitrineExpress — Vitrines Produits & Commandes WhatsApp',
        description: 'Scannez, découvrez et commandez : vitrines WhatsApp rapides et élégantes pour les commerçants.',
        canonicalPath: '/',
      });
      void loadLandingStores();
      return;
    }

    if (view === 'storefront') {
      const slug = activeStore?.slug ?? merchantData?.store?.slug;
      if (slug) {
        setCurrentView('storefront');
        window.history.pushState({}, '', storePath(slug));
      } else {
        setCurrentView('landing');
        setLoadError(null);
        window.history.pushState({}, '', '/');
        void loadLandingStores();
      }
      return;
    }

    if (view === 'merchant') {
      setCurrentView('merchant');
      window.history.pushState({}, '', '/merchant');
      updatePageSeo({
        title: 'Espace Gérant & Gestion de Boutique',
        description: 'Connectez-vous à votre espace gérant VitrineExpress pour gérer vos produits, stocks et commandes.',
        canonicalPath: '/merchant',
      });
      if (merchantSession) void loadMerchantData();
      return;
    }

    if (view === 'register') {
      setCurrentView('register');
      window.history.pushState({}, '', '/creer-boutique');
      updatePageSeo({
        title: 'Créer ma vitrine gratuite — VitrineExpress',
        description: 'Créez votre vitrine WhatsApp en ligne en 1 minute. Plan Découverte gratuit 8 produits, zéro frais cachés.',
        canonicalPath: '/creer-boutique',
      });
      return;
    }

    if (view === 'admin') {
      setCurrentView('admin');
      window.history.pushState({}, '', '/karis-hq');
      updatePageSeo({
        title: 'Administration Plateforme',
        description: 'Gestion des licences et des boutiques VitrineExpress.',
        canonicalPath: '/karis-hq',
      });
      return;
    }

    if (view === 'terms') {
      setCurrentView('terms');
      window.history.pushState({}, '', '/cgu-cgv');
      updatePageSeo({
        title: 'CGU/CGV — VitrineExpress',
        description: 'Conditions générales d’utilisation et de vente de VitrineExpress.',
        canonicalPath: '/cgu-cgv',
      });
      return;
    }

    if (view === 'privacy') {
      setCurrentView('privacy');
      window.history.pushState({}, '', '/confidentialite');
      updatePageSeo({
        title: 'Politique de confidentialité — VitrineExpress',
        description: 'Données collectées, finalités, sécurité et droits des utilisateurs VitrineExpress.',
        canonicalPath: '/confidentialite',
      });
      return;
    }

    if (view === 'referrals') {
      setCurrentView('referrals');
      window.history.pushState({}, '', '/codes-parrainage');
      updatePageSeo({
        title: 'Codes partenaires — Administration VitrineExpress',
        description: 'Gestion des codes de parrainage VitrineExpress.',
        canonicalPath: '/codes-parrainage',
      });
      return;
    }

    if (view === 'not-found') {
      setCurrentView('not-found');
      updatePageSeo({
        title: 'Page non trouvée (404)',
        description: 'La page demandée est introuvable sur VitrineExpress.',
      });
      return;
    }
  };

  const openStoreBySlug = useCallback(async (slug: string): Promise<boolean> => {
    try {
      const data = await dbService.getStoreBySlug(slug);
      if (!data) return false;

      setActiveStore(data.store);
      setCategories(data.categories);
      setProducts(data.products);
      if (data.isOffline) {
        setIsOfflineData(true);
      } else {
        setIsOfflineData(false);
      }
      setSearchQuery('');
      setLoadError(null);
      setCurrentView('storefront');
      window.history.pushState({}, '', storePath(data.store.slug));
      window.scrollTo(0, 0);
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleSelectStore = (store: Store) => {
    void openStoreBySlug(store.slug).then((opened) => {
      if (!opened) {
        toast.error("Cette boutique n'est pas accessible publiquement.");
      }
    });
  };

  const handleMerchantLogin = async (store: Store) => {
    const data = await dbService.getStoreBySlug(store.slug);
    if (!data) {
      toast.error("Impossible de charger votre espace. Contactez l'équipe VitrineExpress.");
      return;
    }

    if (import.meta.env.VITE_POSTHOG_PROJECT_TOKEN) {
      posthog.identify(data.store.id, {
        store_name: data.store.name,
        city: data.store.city,
      });
    }
    setMerchantSession(dbService.getMerchantSession());
    setMerchantData(data);
    setActiveStore(data.store);
    setCategories(data.categories);
    setProducts(data.products);
    setCurrentView('merchant');
    window.history.pushState({}, '', '/merchant');
    toast.success(`Bienvenue dans l'espace de ${data.store.name} !`);
  };

  const handleMerchantLogout = () => {
    if (import.meta.env.VITE_POSTHOG_PROJECT_TOKEN) posthog.reset();
    dbService.logoutMerchant();
    setMerchantSession(null);
    setMerchantData(null);
    setSearchQuery('');
    setCurrentView('landing');
    window.history.pushState({}, '', '/');
    void loadLandingStores();
  };

  const refreshMerchant = async () => {
    const data = await loadMerchantData();
    if (data) {
      setActiveStore(data.store);
      setCategories(data.categories);
      setProducts(data.products);
      if (data.isOffline) {
        setIsOfflineData(true);
      } else {
        setIsOfflineData(false);
      }
    }
  };

  if (currentView === 'storefront' && isLoading) {
    return (
      <div className="min-h-screen bg-warm-50 dark:bg-ink-950 flex flex-col font-sans pt-6 transition-colors">
        <StorefrontSkeleton count={8} />
      </div>
    );
  }

  if (currentView === 'storefront' && (loadError || !activeStore)) {
    return (
      <div className="min-h-screen bg-warm-50 dark:bg-ink-950 flex flex-col items-center justify-center p-4 transition-colors">
        <Toaster position="top-right" richColors />
        <div className="bg-white dark:bg-ink-900 rounded-3xl p-6 sm:p-8 max-w-md w-full border border-ink-100 dark:border-ink-800 shadow-elevated text-center">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center mx-auto mb-4 border border-amber-200 dark:border-amber-800">
            <AlertCircle className="w-7 h-7" />
          </div>
          <h1 className="font-display font-bold text-xl text-ink-950 dark:text-white">
            Vitrine indisponible
          </h1>
          <p className="text-sm text-ink-500 dark:text-ink-400 mt-2 leading-relaxed">
            {loadError ?? "Cette boutique n'est pas accessible pour le moment."}
          </p>
          <div className="mt-5 flex flex-col sm:flex-row gap-2">
            <button
              onClick={() => navigate('landing')}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-ink-950 dark:bg-white text-white dark:text-ink-950 text-xs font-semibold hover:bg-black transition-colors cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              Retour à l'accueil
            </button>
            <button
              onClick={() => void loadPublicStore()}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 text-ink-700 dark:text-ink-200 text-xs font-semibold hover:bg-warm-100 dark:hover:bg-ink-800 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Réessayer
            </button>
          </div>
          <button
            onClick={() => navigate('merchant')}
            className="mt-4 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-ink-500 dark:text-ink-400 hover:text-ink-950 dark:hover:text-white transition-colors cursor-pointer"
          >
            <StoreIcon className="w-3.5 h-3.5" />
            Espace gérant
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-warm-50 dark:bg-ink-950 text-ink-950 dark:text-ink-100 flex flex-col font-sans transition-colors">
      <Toaster position="top-right" richColors />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-ledger-ink focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-ledger-surface"
      >
        Aller au contenu
      </a>

      <Navbar
        currentView={currentView}
        onNavigate={navigate}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
      />

      {isOfflineData && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 px-4 py-1.5 text-center text-xs text-amber-800 font-medium flex items-center justify-center gap-1.5">
          <WifiOff className="w-3.5 h-3.5 text-amber-600" />
          <span>Mode hors-ligne : affichage des données sauvegardées en cache</span>
        </div>
      )}

      <div id="main-content" tabIndex={-1} className="flex flex-1 flex-col outline-none">
      {currentView === 'landing' && (
        <LandingView
          stores={publicStores}
          isLoadingStores={isStoresLoading}
          onOpenStoreBySlug={openStoreBySlug}
          onMerchantLogin={() => navigate('merchant')}
          onCreateStore={() => navigate('register')}
        />
      )}

      {currentView === 'storefront' && activeStore && (
        <Suspense fallback={<ViewFallback />}>
          <StorefrontView
            store={activeStore}
            categories={categories}
            products={products}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onGoHome={() => navigate('landing')}
            onMerchantLogin={() => navigate('merchant')}
          />
        </Suspense>
      )}

      {currentView === 'not-found' && (
        <NotFoundView
          onGoHome={() => navigate('landing')}
          onGoMerchant={() => navigate('merchant')}
          attemptedPath={window.location.pathname}
        />
      )}

      {currentView === 'terms' && <LegalView kind="terms" onGoHome={() => navigate('landing')} />}
      {currentView === 'privacy' && <LegalView kind="privacy" onGoHome={() => navigate('landing')} />}
      {currentView === 'referrals' && <ReferralCodesView onBack={() => navigate('admin')} />}

      <Suspense fallback={<ViewFallback />}>
        {currentView === 'register' && (
          <RegisterView
            onSuccess={handleMerchantLogin}
            onNavigateToLogin={() => navigate('merchant')}
            onNavigateHome={() => navigate('landing')}
            onOpenStore={openStoreBySlug}
          />
        )}

        {currentView === 'merchant' && (
          merchantSession ? (
            merchantData ? (
              <MerchantDashboardView
                store={merchantData.store}
                categories={merchantData.categories}
                products={merchantData.products}
                onRefresh={refreshMerchant}
                onPreviewStorefront={() => navigate('storefront')}
                onLogout={handleMerchantLogout}
              />
            ) : (
              <ViewFallback label={isMerchantLoading ? 'Chargement de votre espace...' : 'Session introuvable'} />
            )
          ) : (
            <MerchantLoginView
              onLoginSuccess={handleMerchantLogin}
              onBack={() => navigate('landing')}
            />
          )
        )}

        {currentView === 'admin' && (
          <LicenseManagerView
            onSelectStore={handleSelectStore}
            onBackToHome={() => navigate('landing')}
          />
        )}
      </Suspense>
      </div>

    </div>
  );
};
