import { Store, Product, Category, InAppNotification, ReferralCodeSummary, ReferralCodeDetail } from '../types';
import type { PlanId } from '../utils/plans';

// ============================================================
//  dbService — API Cloudflare Pages + D1
//  Aucune donnée métier n'est stockée dans le navigateur.
// ============================================================

const API_BASE = '/api';

export interface MerchantSession {
  storeId: string;
  storeSlug: string;
}

export interface ApiResult<T = undefined> {
  success: boolean;
  error?: string;
  data?: T;
}

export interface CreatedStoreAccess {
  store: Store;
  licenseKey: string;
  pinCode: string;
  expiresAt: string;
  plan?: PlanId;
  pricePaid?: number;
  promoApplied?: boolean;
}

export interface CreateReferralCodePayload {
  partnerName: string;
  code?: string;
  commissionRatePct?: number;
  whatsapp?: string | null;
  email?: string | null;
  note?: string | null;
}

export interface AdminStoreDetail {
  store: Store;
  payments: {
    id: string;
    plan: string;
    months: number;
    amount: number;
    status: string;
    note: string | null;
    created_at: string;
  }[];
  credits: {
    id: string;
    amount: number;
    status: string;
    note: string | null;
    created_at: string;
    code_id: string | null;
    code: string | null;
  }[];
  transactions: {
    id: string;
    plan: string;
    amount: number;
    status: string;
    provider: string;
    provider_reference: string | null;
    created_at: string;
    paid_at: string | null;
  }[];
}

export interface AdminErrorEntry {
  id: string;
  source: 'client' | 'server';
  message: string;
  stack: string | null;
  url: string | null;
  user_agent: string | null;
  store_id: string | null;
  release: string | null;
  created_at: string;
}

export interface AdminErrorSummary {
  errors: AdminErrorEntry[];
  totals: { total: number; client: number; server: number; last24h: number };
}

export interface AdminAnalytics {
  totals: {
    landingOpens: number;
    storeCreated: number;
    whatsappClicks: number;
    stores: number;
    storesWithProducts: number;
    storesActive: number;
    storesExpired: number;
    storesFree: number;
    storesPro: number;
    storesPremium: number;
    referredStores: number;
    referralDue: number;
    referralPaid: number;
  };
  campaigns: { campaign: string; total: number }[];
  daily: { day: string; landingOpens: number; storeCreated: number; whatsappClicks: number }[];
  recentStores: {
    id: string;
    name: string;
    slug: string;
    created_at: string;
    max_products: number;
    referral_code: string | null;
    referral_partner_name: string | null;
  }[];
}

export interface StoreSettingsPayload {
  name: string;
  tagline: string;
  description: string;
  whatsappNumber: string;
  phoneCall: string;
  city: string;
  quarter: string;
  addressNotes: string;
  logoUrl: string;
  bannerUrl: string;
  themePrimary: string;
  themeAccent: string;
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string, remember = false) {
  try {
    if (remember) {
      localStorage.setItem(key, value);
    } else {
      sessionStorage.setItem(key, value);
    }
  } catch {
    // Stockage peut être indisponible (navigation privée restrictive).
  }
}

function removeStorage(key: string) {
  try {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
}

async function parseJson(response: Response): Promise<any> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return { error: "Réponse serveur invalide" };
  }
}

function loadMerchantSession(): MerchantSession | null {
  try {
    const raw = readStorage('ve_merchant_session');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.storeId || !parsed?.storeSlug) {
      removeStorage('ve_merchant_session');
      return null;
    }
    return {
      storeId: String(parsed.storeId),
      storeSlug: String(parsed.storeSlug),
    };
  } catch {
    return null;
  }
}

class DatabaseService {
  // Marqueur non sensible : le cookie de session reste HttpOnly côté serveur.
  private adminAuthenticated = readStorage('ve_admin_session_hint') === '1';
  private merchantSession: MerchantSession | null = loadMerchantSession();

  // ----------------------------------------------------------
  //  SESSIONS
  // ----------------------------------------------------------

  isAdminAuthenticated(): boolean {
    return this.adminAuthenticated;
  }

  private setAdminAuthenticated(remember = false) {
    this.adminAuthenticated = true;
    writeStorage('ve_admin_session_hint', '1', remember);
  }

  clearAdminKey() {
    this.adminAuthenticated = false;
    removeStorage('ve_admin_session_hint');
    void fetch(`${API_BASE}/admin/logout`, { method: 'POST' }).catch(() => {});
  }

  setMerchantSession(storeId: string, storeSlug: string) {
    this.merchantSession = { storeId, storeSlug };
    writeStorage('ve_merchant_session', JSON.stringify(this.merchantSession));
  }

  getMerchantSession(): MerchantSession | null {
    return this.merchantSession;
  }

  clearMerchantSession() {
    this.merchantSession = null;
    removeStorage('ve_merchant_session');
  }

  async validateMerchantSession(): Promise<{ valid: boolean; offline?: boolean }> {
    if (!this.merchantSession) return { valid: false };
    try {
      const res = await fetch(`${API_BASE}/merchant/session`);
      if (res.status === 401 || res.status === 403) return { valid: false };
      return { valid: true, offline: !res.ok };
    } catch {
      // Pas de réseau : on conserve la session locale pour le mode hors-ligne.
      return { valid: true, offline: true };
    }
  }

  logoutMerchant() {
    void fetch(`${API_BASE}/merchant/logout`, { method: 'POST' }).catch(() => {});
    this.clearMerchantSession();
  }

  // ----------------------------------------------------------
  //  VITRINE PUBLIQUE
  // ----------------------------------------------------------

  async getAllStores(): Promise<{ stores: Store[]; isOffline?: boolean }> {
    const cacheKey = 've_cache_all_stores';
    try {
      const res = await fetch(`${API_BASE}/stores`);
      const data = await parseJson(res);
      if (res.ok) {
        const stores = Array.isArray(data) ? data : (data.stores ?? []);
        try {
          localStorage.setItem(cacheKey, JSON.stringify({ stores, cachedAt: Date.now() }));
        } catch {}
        return { stores };
      }
    } catch {
      // Échec réseau : fallback sur le cache local
    }

    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed?.stores)) {
          return { stores: parsed.stores, isOffline: true };
        }
      }
    } catch {}

    return { stores: [] };
  }

  async getStoreBySlug(slug: string): Promise<{ store: Store; categories: Category[]; products: Product[]; isOffline?: boolean } | null> {
    const cacheKey = `ve_cache_store_${slug.toLowerCase()}`;
    try {
      const res = await fetch(`${API_BASE}/stores/${encodeURIComponent(slug)}`);
      const data = await parseJson(res);
      if (res.ok && !data.error && data.store) {
        const payload = {
          store: data.store,
          categories: data.categories ?? [],
          products: data.products ?? [],
        };
        try {
          localStorage.setItem(cacheKey, JSON.stringify({ ...payload, cachedAt: Date.now() }));
        } catch {}
        return payload;
      }
    } catch {
      // Échec réseau : on tente le fallback depuis le cache local persistant
    }

    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.store) {
          return {
            store: parsed.store,
            categories: parsed.categories ?? [],
            products: parsed.products ?? [],
            isOffline: true,
          };
        }
      }
    } catch {}

    return null;
  }

  // ----------------------------------------------------------
  //  AUTHENTIFICATION BOUTIQUIER
  // ----------------------------------------------------------

  async loginMerchant(identifier: string, pinCode: string, rememberDevice = false): Promise<{ success: boolean; store?: Store; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/merchant/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey: identifier, pinCode, rememberDevice }),
      });
      const data = await parseJson(res);
      if (!res.ok || !data.success || !data.store) {
        return { success: false, error: data.error ?? 'Identifiants invalides' };
      }

      this.setMerchantSession(data.store.id, data.store.slug);

      return { success: true, store: data.store };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  // ----------------------------------------------------------
  //  INSCRIPTION AUTONOME (Plan Gratuit 8 produits)
  // ----------------------------------------------------------

  async registerStore(payload: {
    storeName: string;
    whatsappNumber: string;
    country?: string;
    city?: string;
    quarter?: string;
    contactPreference: 'whatsapp' | 'email';
    contactEmail?: string;
    pinCode: string;
    selectedPlan?: 'decouverte' | 'pro' | 'premium';
    promoCode?: string;
    campaign?: string;
  }): Promise<{
    success: boolean;
    store?: Store;
    licenseKey?: string;
    pinCode?: string;
    selectedPlan?: string;
    promoCode?: string;
    promoApplied?: boolean;
    priceDue?: number;
    message?: string;
    resumed?: boolean;
    code?: string;
    error?: string;
  }> {
    try {
      const res = await fetch(`${API_BASE}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJson(res);
      if (!res.ok || !data.success || !data.store) {
        return {
          success: false,
          error: data.error ?? 'Erreur lors de la création de la boutique',
          code: data.code,
        };
      }

      this.setMerchantSession(data.store.id, data.store.slug);

      return {
        success: true,
        store: data.store,
        licenseKey: data.licenseKey,
        pinCode: data.pinCode,
        selectedPlan: data.selectedPlan,
        promoCode: data.promoCode,
        promoApplied: data.promoApplied,
        priceDue: data.priceDue,
        message: data.message,
        resumed: Boolean(data.resumed),
      };
    } catch {
      return { success: false, error: 'Erreur réseau lors de la création de la boutique' };
    }
  }

  // ----------------------------------------------------------
  //  BOUTIQUE (boutiquier authentifié)
  // ----------------------------------------------------------

  async updateStoreSettings(
    storeId: string,
    settings: StoreSettingsPayload
  ): Promise<{ success: boolean; store?: Store; error?: string }> {
    const session = this.getMerchantSession();
    if (!session) return { success: false, error: 'Session expirée, reconnectez-vous' };

    try {
      const res = await fetch(`${API_BASE}/merchant/store`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          settings,
        }),
      });
      const data = await parseJson(res);
      if (!res.ok || !data.success) {
        return { success: false, error: data.error ?? 'Erreur lors de la mise à jour de la boutique' };
      }
      return { success: true, store: data.store };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  // ----------------------------------------------------------
  //  PRODUITS (boutiquier authentifié)
  // ----------------------------------------------------------

  async addProduct(
    storeId: string,
    productData: Omit<Product, 'id' | 'store_id' | 'created_at'>
  ): Promise<{ success: boolean; product?: Product; error?: string }> {
    const session = this.getMerchantSession();
    if (!session) return { success: false, error: 'Session expirée, reconnectez-vous' };

    try {
      const res = await fetch(`${API_BASE}/merchant/products`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          product: {
            name: productData.name,
            description: productData.description,
            price: productData.price,
            imageUrl: productData.image_url,
            images: productData.images,
            categoryId: productData.category_id,
            isAvailable: productData.is_available,
            restockDate: productData.restock_date,
            isFeatured: productData.is_featured,
            sortOrder: productData.sort_order,
          },
        }),
      });
      const data = await parseJson(res);
      if (!res.ok) return { success: false, error: data.error ?? "Erreur lors de l'ajout" };
      return { success: true, product: data.product };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async updateProduct(product: Product): Promise<{ success: boolean; error?: string }> {
    const session = this.getMerchantSession();
    if (!session) return { success: false, error: 'Session expirée' };

    try {
      const res = await fetch(`${API_BASE}/merchant/products`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: session.storeId,
          product: {
            id: product.id,
            name: product.name,
            description: product.description,
            price: product.price,
            imageUrl: product.image_url,
            images: product.images,
            categoryId: product.category_id,
            isAvailable: product.is_available,
            restockDate: product.restock_date,
            isFeatured: product.is_featured,
            sortOrder: product.sort_order,
          },
        }),
      });
      const data = await parseJson(res);
      return res.ok
        ? { success: true }
        : { success: false, error: data.error ?? 'Erreur lors de la mise à jour' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async setProductAvailability(
    productId: string,
    isAvailable: boolean,
    restockDate?: string | null,
  ): Promise<{ success: boolean; product?: Product; error?: string }> {
    const session = this.getMerchantSession();
    if (!session) return { success: false, error: 'Session expirée' };

    try {
      const res = await fetch(`${API_BASE}/merchant/products`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: session.storeId,
          product: {
            id: productId,
            toggleAvailability: true,
            isAvailable,
            restockDate: isAvailable ? null : (restockDate ?? null),
          },
        }),
      });
      const data = await parseJson(res);
      if (!res.ok) return { success: false, error: data.error ?? 'Erreur de mise à jour du stock' };
      return { success: true, product: data.product };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async deleteProduct(productId: string): Promise<{ success: boolean; error?: string }> {
    const session = this.getMerchantSession();
    if (!session) return { success: false, error: 'Session expirée' };

    try {
      const res = await fetch(`${API_BASE}/merchant/products`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: session.storeId,
          productId,
        }),
      });
      const data = await parseJson(res);
      return res.ok
        ? { success: true }
        : { success: false, error: data.error ?? 'Erreur lors de la suppression' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  // ----------------------------------------------------------
  //  CATÉGORIES (boutiquier authentifié)
  // ----------------------------------------------------------

  async addCategory(storeId: string, name: string): Promise<{ success: boolean; category?: Category; error?: string }> {
    const session = this.getMerchantSession();
    if (!session) return { success: false, error: 'Session expirée' };

    try {
      const res = await fetch(`${API_BASE}/merchant/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          name,
        }),
      });
      const data = await parseJson(res);
      if (!res.ok) return { success: false, error: data.error ?? "Erreur d'ajout" };
      return { success: true, category: data.category };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async deleteCategory(storeId: string, categoryId: string): Promise<{ success: boolean; error?: string }> {
    const session = this.getMerchantSession();
    if (!session) return { success: false, error: 'Session expirée' };

    try {
      const res = await fetch(`${API_BASE}/merchant/categories`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: storeId || session.storeId,
          categoryId,
        }),
      });
      const data = await parseJson(res);
      return res.ok
        ? { success: true }
        : { success: false, error: data.error ?? 'Erreur lors de la suppression' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  // ----------------------------------------------------------
  //  ADMIN
  // ----------------------------------------------------------

  async loginAdmin(key: string, remember = false): Promise<{ success: boolean; stores?: Store[]; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminKey: key, rememberDevice: remember }),
      });
      const data = await parseJson(res);
      if (!res.ok || !data.success) {
        return { success: false, error: data.error ?? 'Clé administrateur invalide' };
      }
      this.setAdminAuthenticated(remember);
      const storesResult = await this.getAdminStores();
      return {
        success: true,
        stores: storesResult.stores,
        error: storesResult.error,
      };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async getAdminStores(): Promise<{ success: boolean; stores: Store[]; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/licenses`);
      const data = await parseJson(res);
      if (res.status === 401) {
        this.clearAdminKey();
        return { success: false, stores: [], error: data.error ?? 'Session administrateur expirée' };
      }
      if (!res.ok) {
        return { success: false, stores: [], error: data.error ?? 'Erreur de chargement' };
      }
      return { success: true, stores: data.stores ?? [] };
    } catch {
      return { success: false, stores: [], error: 'Erreur réseau' };
    }
  }

  async getAdminAnalytics(): Promise<{ success: boolean; analytics?: AdminAnalytics; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/analytics`);
      const data = await parseJson(res);
      if (res.status === 401) {
        this.clearAdminKey();
        return { success: false, error: data.error ?? 'Session administrateur expirée' };
      }
      if (!res.ok) {
        return { success: false, error: data.error ?? 'Erreur de chargement des statistiques' };
      }
      return { success: true, analytics: data as AdminAnalytics };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async getAdminStoreDetail(storeId: string): Promise<{ success: boolean; detail?: AdminStoreDetail; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/licenses?storeId=${encodeURIComponent(storeId)}`);
      const data = await parseJson(res);
      if (res.status === 401) {
        this.clearAdminKey();
        return { success: false, error: data.error ?? 'Session administrateur expirée' };
      }
      if (!res.ok || !data.detail) {
        return { success: false, error: data.error ?? 'Erreur de chargement de la boutique' };
      }
      return { success: true, detail: data.detail as AdminStoreDetail };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async getAdminErrors(): Promise<{ success: boolean; summary?: AdminErrorSummary; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/errors`);
      const data = await parseJson(res);
      if (res.status === 401) {
        this.clearAdminKey();
        return { success: false, error: data.error ?? 'Session administrateur expirée' };
      }
      if (!res.ok) {
        return { success: false, error: data.error ?? 'Erreur de chargement des erreurs' };
      }
      return {
        success: true,
        summary: {
          errors: data.errors ?? [],
          totals: data.totals ?? { total: 0, client: 0, server: 0, last24h: 0 },
        },
      };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async getAllStoresAdmin(): Promise<Store[]> {
    const result = await this.getAdminStores();
    return result.stores;
  }

  async createStoreByAdmin(params: {
    name: string;
    slug?: string;
    whatsappNumber: string;
    phoneCall?: string;
    city: string;
    quarter?: string;
    pinCode?: string;
    maxProducts?: number;
    durationMonths?: number;
    plan?: PlanId;
    promoCode?: string;
  }): Promise<CreatedStoreAccess> {
    const res = await fetch(`${API_BASE}/admin/licenses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        storeName: params.name,
        slug: params.slug,
        whatsappNumber: params.whatsappNumber,
        phoneCall: params.phoneCall,
        city: params.city,
        quarter: params.quarter,
        pinCode: params.pinCode ?? '',
        maxProducts: params.maxProducts,
        durationMonths: params.durationMonths ?? 12,
        plan: params.plan,
        promoCode: params.promoCode,
      }),
    });

    const data = await parseJson(res);
    if (!res.ok || !data.success || !data.store) {
      if (res.status === 401) {
        this.clearAdminKey();
      }
      throw new Error(data.error ?? 'Erreur création boutique');
    }

    return {
      store: data.store,
      licenseKey: data.licenseKey,
      pinCode: data.pinCode,
      expiresAt: data.expiresAt,
      plan: data.plan,
      pricePaid: data.pricePaid,
      promoApplied: data.promoApplied,
    };
  }

  async toggleStoreStatus(storeId: string): Promise<{ success: boolean; store?: Store; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/licenses`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ storeId, action: 'toggleStatus' }),
      });
      const data = await parseJson(res);
      return res.ok
        ? { success: true, store: data.store }
        : { success: false, error: data.error ?? 'Erreur de mise à jour' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async resetStorePin(storeId: string): Promise<{ success: boolean; store?: Store; pinCode?: string; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/licenses`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ storeId, action: 'resetPin' }),
      });
      const data = await parseJson(res);
      if (res.status === 401) {
        this.clearAdminKey();
      }
      if (!res.ok || !data.success || !data.store || !data.pinCode) {
        return { success: false, error: data.error ?? 'Erreur de réinitialisation du PIN' };
      }
      return { success: true, store: data.store, pinCode: data.pinCode };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async renewStoreLicense(
    storeId: string,
    additionalMonths = 12,
    options?: {
      plan?: PlanId;
      promoCode?: string;
      amountPaid?: number;
      paymentOperator?: string;
      paymentReference?: string;
      note?: string;
    },
  ): Promise<{ success: boolean; store?: Store; error?: string; amountPaid?: number; referralCommission?: number }> {
    try {
      const res = await fetch(`${API_BASE}/admin/licenses`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          storeId,
          action: 'renew',
          additionalMonths,
          ...(options?.plan ? { plan: options.plan } : {}),
          ...(options?.promoCode ? { promoCode: options.promoCode } : {}),
          ...(options?.amountPaid !== undefined ? { amountPaid: options.amountPaid } : {}),
          ...(options?.paymentOperator ? { paymentOperator: options.paymentOperator } : {}),
          ...(options?.paymentReference ? { paymentReference: options.paymentReference } : {}),
          ...(options?.note ? { note: options.note } : {}),
        }),
      });
      const data = await parseJson(res);
      return res.ok
        ? {
            success: true,
            store: data.store,
            amountPaid: data.amountPaid,
            referralCommission: data.referralCommission,
          }
        : { success: false, error: data.error ?? 'Erreur de renouvellement' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async updateStoreQuota(storeId: string, maxProducts: number): Promise<{ success: boolean; store?: Store; error?: string; warning?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/licenses`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ storeId, action: 'updateQuota', maxProducts }),
      });
      const data = await parseJson(res);
      if (res.status === 401) {
        this.clearAdminKey();
      }
      return res.ok
        ? { success: true, store: data.store, warning: data.warning }
        : { success: false, error: data.error ?? 'Erreur de mise à jour du quota' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async deleteStoreAsAdmin(storeId: string): Promise<{ success: boolean; error?: string; referralDue?: number; referralPaid?: number }> {
    try {
      const res = await fetch(`${API_BASE}/admin/licenses?storeId=${encodeURIComponent(storeId)}`, {
        method: 'DELETE',
      });
      const data = await parseJson(res);
      if (res.status === 401) {
        this.clearAdminKey();
      }
      return res.ok
        ? {
            success: true,
            referralDue: Number(data.referralCreditsKept?.due) || 0,
            referralPaid: Number(data.referralCreditsKept?.paid) || 0,
          }
        : { success: false, error: data.error ?? 'Erreur de suppression' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async listReferralCodes(): Promise<{ success: boolean; codes: ReferralCodeSummary[]; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/referral-codes`);
      const data = await parseJson(res);
      if (res.status === 401) this.clearAdminKey();
      return res.ok
        ? { success: true, codes: data.codes ?? [] }
        : { success: false, codes: [], error: data.error ?? 'Erreur de chargement des codes' };
    } catch {
      return { success: false, codes: [], error: 'Erreur réseau' };
    }
  }

  async createReferralCode(payload: CreateReferralCodePayload): Promise<{ success: boolean; code?: ReferralCodeDetail; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/referral-codes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJson(res);
      if (res.status === 401) this.clearAdminKey();
      return res.ok
        ? { success: true, code: data.code }
        : { success: false, error: data.error ?? 'Erreur de création du code' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async getReferralCode(codeId: string): Promise<{ success: boolean; code?: ReferralCodeDetail; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/referral-codes/${encodeURIComponent(codeId)}`);
      const data = await parseJson(res);
      if (res.status === 401) this.clearAdminKey();
      return res.ok
        ? { success: true, code: data.code }
        : { success: false, error: data.error ?? 'Code introuvable' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async updateReferralCode(codeId: string, payload: unknown): Promise<{ success: boolean; code?: ReferralCodeDetail; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/referral-codes/${encodeURIComponent(codeId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJson(res);
      if (res.status === 401) this.clearAdminKey();
      return res.ok
        ? { success: true, code: data.code }
        : { success: false, error: data.error ?? 'Erreur de mise à jour du code' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async deleteReferralCode(codeId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/referral-codes/${encodeURIComponent(codeId)}`, {
        method: 'DELETE',
      });
      const data = await parseJson(res);
      if (res.status === 401) this.clearAdminKey();
      return res.ok
        ? { success: true }
        : { success: false, error: data.error ?? 'Erreur de suppression du code' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async markReferralCreditsPaid(codeId: string): Promise<{ success: boolean; markedPaid?: number; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/referral-codes/${encodeURIComponent(codeId)}/mark-paid`, {
        method: 'POST',
      });
      const data = await parseJson(res);
      if (res.status === 401) this.clearAdminKey();
      return res.ok
        ? { success: true, markedPaid: data.markedPaid }
        : { success: false, error: data.error ?? 'Erreur de marquage des commissions' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async validateDiscountCode(code: string): Promise<{ valid: boolean; type: 'promo' | 'referral' | null; referrerName?: string | null }> {
    const clean = code.trim().toUpperCase();
    if (!clean) return { valid: false, type: null };
    try {
      const res = await fetch(`${API_BASE}/register?code=${encodeURIComponent(clean)}`);
      const data = await parseJson(res);
      if (!res.ok) return { valid: false, type: null };
      return {
        valid: Boolean(data.valid),
        type: data.type === 'promo' || data.type === 'referral' ? data.type : null,
        referrerName: data.referrerName ?? null,
      };
    } catch {
      return { valid: false, type: null };
    }
  }

  // ----------------------------------------------------------
  //  NOTIFICATIONS IN-APP
  // ----------------------------------------------------------

  async getMerchantNotifications(): Promise<{ success: boolean; notifications: InAppNotification[]; unreadCount: number; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/merchant/notifications`);
      const data = await parseJson(res);
      if (!res.ok || !data.success) {
        return { success: false, notifications: [], unreadCount: 0, error: data.error ?? 'Erreur lors du chargement des notifications' };
      }
      return { success: true, notifications: data.notifications ?? [], unreadCount: data.unreadCount ?? 0 };
    } catch {
      return { success: false, notifications: [], unreadCount: 0, error: 'Erreur réseau' };
    }
  }

  async markNotificationRead(notificationId?: string, markAllRead = false): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/merchant/notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationId, markAllRead }),
      });
      const data = await parseJson(res);
      return res.ok ? { success: true } : { success: false, error: data.error ?? 'Erreur lors du marquage' };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async sendAdminNotification(payload: {
    storeId?: string | null;
    title: string;
    message: string;
    type?: string;
    linkUrl?: string;
  }): Promise<{ success: boolean; notification?: any; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJson(res);
      return res.ok ? { success: true, notification: data.notification } : { success: false, error: data.error ?? "Erreur d'envoi" };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async getAdminNotifications(): Promise<{ success: boolean; notifications: any[]; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/admin/notifications`);
      const data = await parseJson(res);
      return res.ok ? { success: true, notifications: data.notifications ?? [] } : { success: false, notifications: [], error: data.error ?? 'Erreur' };
    } catch {
      return { success: false, notifications: [], error: 'Erreur réseau' };
    }
  }

  // ----------------------------------------------------------
  //  PAIEMENTS EN LIGNE (GENIUSPAY)
  // ----------------------------------------------------------

  async initMerchantPayment(
    plan: 'pro' | 'premium',
    months = 12,
    options: { email?: string; operator?: 'orange_money' | 'mtn_money'; phone?: string } = {},
  ): Promise<{
    success: boolean;
    transactionId?: string;
    checkoutUrl?: string;
    amount?: number;
    promoApplied?: boolean;
    error?: string;
  }> {
    try {
      const res = await fetch(`${API_BASE}/merchant/payments/init`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan,
          months,
          email: options.email?.trim() || undefined,
          operator: options.operator,
          phone: options.phone?.trim() || undefined,
        }),
      });
      const data = await parseJson(res);
      if (!res.ok || !data.success || !data.checkoutUrl) {
        return { success: false, error: data.error ?? 'Impossible de lancer le paiement en ligne' };
      }
      return {
        success: true,
        transactionId: data.transactionId,
        checkoutUrl: data.checkoutUrl,
        amount: data.amount,
        promoApplied: Boolean(data.promoApplied),
      };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }

  async getMerchantPaymentStatus(
    txId: string,
  ): Promise<{ success: boolean; transaction?: any; error?: string }> {
    try {
      const res = await fetch(`${API_BASE}/merchant/payments/${encodeURIComponent(txId)}`);
      const data = await parseJson(res);
      if (!res.ok || !data.success) {
        return { success: false, error: data.error ?? 'Transaction introuvable' };
      }
      return { success: true, transaction: data.transaction };
    } catch {
      return { success: false, error: 'Erreur réseau' };
    }
  }
}

export const dbService = new DatabaseService();
