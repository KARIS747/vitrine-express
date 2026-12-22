export interface Store {
  id: string;
  slug: string;
  name: string;
  tagline?: string;
  description?: string;
  whatsapp_number: string;
  phone_call?: string;
  contact_preference?: 'whatsapp' | 'email';
  contact_email?: string;
  country?: string;
  city: string;
  quarter?: string;
  address_notes?: string;
  logo_url?: string;
  banner_url?: string;
  theme_primary?: string;
  theme_accent?: string;
  license_key?: string;
  max_products: number; // Défaut: 20
  expires_at: string;
  is_active: number | boolean;
  created_at?: string;
  current_products_count?: number;
  price_paid?: number;
  amount_due?: number;
  plan?: 'decouverte' | 'pro' | 'premium';
  license_status?: string;
  referred_by_code_id?: string | null;
  referral_discount_eligible?: number;
  referral_discount_code_snapshot?: string | null;
  referral_discount_partner_name_snapshot?: string | null;
  referral_discount_granted_at?: string | null;
  referral_discount_used?: number;
  trial_ends_at?: string | null;
  referral_discount_available?: boolean | number;
  referred_by_name?: string | null;
  referral_code?: string | null;
  referral_partner_name?: string | null;
  referral_credit_status?: 'due' | 'paid' | 'cancelled' | null;
  referral_credit_due?: number;
  referral_credit_paid?: number;
}

export interface ReferralCodeSummary {
  id: string;
  code: string;
  partnerName: string;
  commissionRatePct: number;
  status: 'active' | 'disabled';
  origin: 'external' | 'legacy';
  referralsCount: number;
  creditsDue: number;
  creditsPaid: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReferralCodeDetail extends ReferralCodeSummary {
  partner: {
    id: string;
    name: string;
    whatsapp: string | null;
    email: string | null;
    note: string | null;
  };
  filleuls: { storeId: string; storeName: string; createdAt: string }[];
  credits: {
    id: string;
    referredStoreId: string | null;
    storeName: string | null;
    amount: number;
    commissionRatePct: number;
    status: 'due' | 'paid' | 'cancelled';
    note: string;
    createdAt: string;
  }[];
}

export interface Category {
  id: string;
  store_id: string;
  name: string;
  slug: string;
  sort_order: number;
}

export interface Product {
  id: string;
  store_id: string;
  category_id?: string | null;
  name: string;
  description?: string;
  price: number; // En FCFA
  image_url: string;
  images?: string | string[] | null; // Galerie JSON (images[0] = couverture)
  is_available: boolean | number;
  restock_date?: string | null; // Format YYYY-MM-DD
  is_featured?: boolean | number;
  sort_order?: number;
  created_at?: string;
}

export interface License {
  id: string;
  license_key: string;
  store_id?: string;
  client_name: string;
  client_phone: string;
  price_paid: number;
  max_products: number;
  duration_months: number;
  expires_at: string;
  status: 'active' | 'expired' | 'revoked';
  created_at?: string;
}

export interface InAppNotification {
  id: string;
  storeId?: string | null;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'tip';
  linkUrl?: string | null;
  createdAt: string;
  isRead?: boolean;
}

export type ViewMode = 'landing' | 'register' | 'storefront' | 'merchant' | 'admin' | 'referrals' | 'print-poster' | 'terms' | 'privacy' | 'not-found';
