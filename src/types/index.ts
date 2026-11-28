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
  referral_code?: string | null;
  referred_by_store_id?: string | null;
  referred_by_name?: string | null;
  referrals_count?: number;
  referral_credits_due?: number;
  referral_discount_available?: boolean | number;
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

export type ViewMode = 'landing' | 'register' | 'storefront' | 'merchant' | 'admin' | 'print-poster' | 'terms' | 'privacy' | 'not-found';
