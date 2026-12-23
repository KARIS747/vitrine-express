import React, { useState, useEffect } from 'react';
import { Store, Category, Product, InAppNotification } from '../types';
import { dbService, StoreSettingsPayload } from '../services/db';
import { formatFCFA, formatDate } from '../utils/formatters';
import { planPrice, PLANS } from '../utils/plans';
import { useLanguage } from '../utils/i18n';
import { AvailabilityBadge } from '../components/AvailabilityBadge';
import { AddProductModal } from '../components/AddProductModal';
import { EditProductModal } from '../components/EditProductModal';
import { CategoryManagerModal } from '../components/CategoryManagerModal';
import { QRPosterModal } from '../components/QRPosterModal';
import { StoreSettingsModal } from '../components/StoreSettingsModal';
import { NotificationCenterModal } from '../components/NotificationCenterModal';
import {
  ArrowUpRight,
  Bell,
  Copy,
  Gift,
  Plus,
  QrCode,
  Share2,
  Trash2,
  Edit3,
  Layers,
  Settings2,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Loader2,
  LogOut,
  MessageCircle,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

interface MerchantDashboardViewProps {
  store: Store;
  categories: Category[];
  products: Product[];
  onRefresh: () => void | Promise<void>;
  onPreviewStorefront: () => void;
  onLogout: () => void;
}

export const MerchantDashboardView: React.FC<MerchantDashboardViewProps> = ({
  store,
  categories,
  products,
  onRefresh,
  onPreviewStorefront,
  onLogout,
}) => {
  const { t, language } = useLanguage();
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isQRModalOpen, setIsQRModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [payingPlan, setPayingPlan] = useState<'pro' | 'premium' | null>(null);
  const [paymentTarget, setPaymentTarget] = useState<'pro' | 'premium' | null>(null);
  const [paymentPhone, setPaymentPhone] = useState('');
  const [paymentOperator, setPaymentOperator] = useState<'orange_money' | 'mtn_money'>('mtn_money');
  const [paymentEmail, setPaymentEmail] = useState('');
  const [isConfirmingPayment, setIsConfirmingPayment] = useState(false);

  const hasPromoDiscount =
    Number(store.referral_discount_eligible) === 1 && Number(store.referral_discount_used) === 0;
  const isCameroonStore = !store.country || /cameroun|cameroon/i.test(store.country);
  const trialDaysLeft = store.trial_ends_at
    ? Math.max(0, Math.ceil((new Date(store.trial_ends_at).getTime() - Date.now()) / 86400000))
    : 0;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentStatus = params.get('payment');
    const txId = params.get('tx');
    if (!paymentStatus) return;

    const cleanUrl = `${window.location.pathname}`;
    window.history.replaceState({}, '', cleanUrl);

    if (paymentStatus === 'error') {
      toast.error(language === 'fr' ? 'Le paiement n’a pas abouti ou a été annulé.' : 'Payment failed or was cancelled.');
      return;
    }

    if (paymentStatus === 'success') {
      (async () => {
        setIsConfirmingPayment(true);
        if (txId) {
          for (let attempt = 0; attempt < 6; attempt += 1) {
            const res = await dbService.getMerchantPaymentStatus(txId);
            if (res.success && res.transaction?.status === 'paid') {
              setIsConfirmingPayment(false);
              toast.success(language === 'fr' ? 'Paiement confirmé ! Votre abonnement est actif.' : 'Payment confirmed! Your subscription is active.');
              await onRefresh();
              return;
            }
            await new Promise((resolve) => setTimeout(resolve, 3000));
          }
        }
        setIsConfirmingPayment(false);
        toast.info(language === 'fr' ? 'Paiement en cours de confirmation...' : 'Payment confirmation in progress...');
        await onRefresh();
      })();
    }
  }, []);

  const handleOnlinePayment = (plan: 'pro' | 'premium') => {
    setPaymentTarget(plan);
    setPaymentPhone(store.whatsapp_number ?? '');
    setPaymentOperator('mtn_money');
    setPaymentEmail(store.contact_email ?? '');
  };

  const startOnlinePayment = async () => {
    if (!paymentTarget) return;
    const plan = paymentTarget;
    setPayingPlan(plan);
    const res = await dbService.initMerchantPayment(plan, 12, {
      email: paymentEmail.trim() || undefined,
      operator: isCameroonStore ? paymentOperator : undefined,
      phone: isCameroonStore ? paymentPhone.replace(/\D/g, '') || undefined : undefined,
    });
    if (res.success && res.checkoutUrl) {
      window.location.href = res.checkoutUrl;
      return;
    }
    setPayingPlan(null);
    toast.error(res.error || (language === 'fr' ? 'Impossible de lancer le paiement' : 'Unable to start payment'));
  };
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [restockModalProduct, setRestockModalProduct] = useState<Product | null>(null);
  const [tempRestockDate, setTempRestockDate] = useState('');
  const [isNotifModalOpen, setIsNotifModalOpen] = useState(false);
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showOnboarding, setShowOnboarding] = useState(() => {
    if (products.length > 0) return false;
    try {
      return localStorage.getItem(`ve_onboarding_${store.id}`) !== 'done';
    } catch {
      return false;
    }
  });

  const dismissOnboarding = () => {
    try {
      localStorage.setItem(`ve_onboarding_${store.id}`, 'done');
    } catch {
      // silent
    }
    setShowOnboarding(false);
  };

  useEffect(() => {
    dbService.getMerchantNotifications().then((res) => {
      if (res.success) {
        setNotifications(res.notifications);
        setUnreadCount(res.unreadCount);
      }
    });
  }, [store.id]);

  const handleMarkAllAsRead = async () => {
    await dbService.markNotificationRead(undefined, true);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  };

  const handleMarkAsRead = async (id: string) => {
    await dbService.markNotificationRead(id, false);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
  };

  const rawMax = store.max_products;
  const maxProducts = rawMax && rawMax > 0 ? rawMax : 999;
  const planLabel =
    maxProducts <= 8
      ? (language === 'fr' ? 'Formule Découverte · 8 articles' : 'Discovery Plan · 8 items')
      : maxProducts <= 30
        ? (language === 'fr' ? 'Formule Pro · 30 articles' : 'Pro Plan · 30 items')
        : (language === 'fr' ? 'Formule Premium · articles illimités' : 'Premium Plan · unlimited items');
  const currentCount = products.length;
  const percentUsed = Math.min(100, Math.round((currentCount / maxProducts) * 100));
  const isLimitReached = currentCount >= maxProducts;

  const inStockCount = products.filter(p => Boolean(p.is_available)).length;
  const arrivingCount = products.filter(p => !p.is_available).length;

  const handleAddProduct = async (productData: Omit<Product, 'id' | 'store_id' | 'created_at'>) => {
    const res = await dbService.addProduct(store.id, productData);
    if (res.success) {
      onRefresh();
      return true;
    } else {
      toast.error(res.error || (language === 'fr' ? "Erreur lors de l'ajout" : 'Error adding product'));
      return false;
    }
  };

  const handleUpdateProduct = async (updated: Product) => {
    const res = await dbService.updateProduct(updated);
    if (res.success) {
      onRefresh();
      return true;
    } else {
      toast.error(res.error || (language === 'fr' ? 'Erreur lors de la mise à jour' : 'Error updating product'));
      return false;
    }
  };

  const handleSaveStoreSettings = async (settings: StoreSettingsPayload) => {
    const res = await dbService.updateStoreSettings(store.id, settings);
    if (res.success) {
      toast.success(language === 'fr' ? 'Boutique mise à jour !' : 'Store updated!');
      await onRefresh();
      return true;
    }

    toast.error(res.error || (language === 'fr' ? 'Erreur lors de la mise à jour de la boutique' : 'Error updating store'));
    return false;
  };

  const handleDeleteProduct = async (productId: string) => {
    const confirmMsg = t.merchant.deleteConfirm;
    if (!window.confirm(confirmMsg)) {
      return;
    }

    const result = await dbService.deleteProduct(productId);
    if (result.success) {
      toast.success(language === 'fr' ? 'Article supprimé' : 'Item deleted');
      await onRefresh();
    } else {
      toast.error(result.error ?? (language === 'fr' ? 'Erreur lors de la suppression' : 'Error deleting item'));
    }
  };

  const handleToggleStock = async (product: Product) => {
    if (Boolean(product.is_available)) {
      setRestockModalProduct(product);
      setTempRestockDate('');
      return;
    }

    const result = await dbService.setProductAvailability(product.id, true, null);
    if (result.success) {
      toast.success(
        language === 'fr'
          ? `${product.name} est de nouveau en stock`
          : `${product.name} is back in stock`,
      );
      await onRefresh();
    } else {
      toast.error(result.error ?? (language === 'fr' ? 'Erreur de mise à jour du stock' : 'Stock update error'));
    }
  };

  const handleConfirmRestockDate = async () => {
    if (!restockModalProduct) return;
    if (!tempRestockDate) {
      toast.error(
        language === 'fr'
          ? 'Veuillez choisir une date de réapprovisionnement'
          : 'Please choose a restock date',
      );
      return;
    }

    const result = await dbService.setProductAvailability(
      restockModalProduct.id,
      false,
      tempRestockDate,
    );
    if (result.success) {
      toast.success(
        language === 'fr'
          ? `${restockModalProduct.name} arrive le ${formatDate(tempRestockDate)}`
          : `${restockModalProduct.name} arriving on ${formatDate(tempRestockDate, language)}`,
      );
      setRestockModalProduct(null);
      await onRefresh();
    } else {
      toast.error(result.error ?? (language === 'fr' ? 'Erreur de mise à jour du stock' : 'Stock update error'));
    }
  };

  const handleCopyStoreLink = async () => {
    const url = `${window.location.origin}/boutique/${store.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(
        language === 'fr'
          ? 'Lien copié ! Vous pouvez le coller sur votre statut WhatsApp.'
          : 'Link copied! Paste it on your WhatsApp status.',
      );
    } catch {
      toast.error(language === 'fr' ? 'Impossible de copier le lien automatiquement.' : 'Could not copy the link automatically.');
    }
  };

  return (
    <div className="min-h-screen bg-warm-50 dark:bg-ink-950 py-6 sm:py-8 px-4 sm:px-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Header Card */}
        <div className="bg-white dark:bg-ink-900 rounded-3xl p-5 sm:p-7 border border-ink-100 dark:border-ink-800 shadow-subtle flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-warm-100 border border-ink-100 p-1 shrink-0 overflow-hidden">
              {store.logo_url ? (
                <img
                  src={store.logo_url}
                  alt={store.name}
                  className="w-full h-full object-cover rounded-xl"
                />
              ) : (
                <div className="w-full h-full rounded-xl bg-gradient-to-br from-brand-600 to-brand-800 text-white flex items-center justify-center font-display font-bold text-2xl">
                  {store.name.charAt(0).toUpperCase()}
                </div>
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display font-bold text-xl sm:text-2xl text-ink-950 dark:text-white">
                  {store.name}
                </h1>
                <span className="text-[11px] font-semibold bg-brand-50 text-brand-800 border border-brand-200 px-2 py-0.5 rounded-full">
                  {language === 'fr' ? 'Espace Gérant' : 'Merchant Space'}
                </span>
              </div>
              <p className="text-xs text-ink-500 mt-0.5">
                {planLabel} • {language === 'fr' ? 'Expire le' : 'Expires on'}{' '}
                <strong>{formatDate(store.expires_at, language)}</strong>
              </p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setIsNotifModalOpen(true)}
              className="relative px-3 py-2 rounded-xl border border-ink-200 dark:border-ink-700 hover:bg-warm-100 dark:hover:bg-ink-800 text-xs font-semibold text-ink-800 dark:text-ink-100 flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Centre de notifications"
            >
              <Bell className="w-3.5 h-3.5 text-brand-700" />
              <span>{language === 'fr' ? 'Notifications' : 'Notifications'}</span>
              {unreadCount > 0 && (
                <span className="ml-1 px-1.5 py-0.2 rounded-full bg-red-600 text-white font-mono text-[10px] font-bold">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setIsSettingsModalOpen(true)}
              className="px-3.5 py-2 rounded-xl border border-ink-200 dark:border-ink-700 hover:bg-warm-100 dark:hover:bg-ink-800 text-xs font-semibold text-ink-800 dark:text-ink-100 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5 text-brand-700" />
              <span>{t.merchant.myStoreBtn}</span>
            </button>

            <button
              onClick={() => setIsCategoryModalOpen(true)}
              className="px-3.5 py-2 rounded-xl border border-ink-200 dark:border-ink-700 hover:bg-warm-100 dark:hover:bg-ink-800 text-xs font-semibold text-ink-800 dark:text-ink-100 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-brand-700" />
              <span>{t.merchant.manageCategoriesBtn}</span>
            </button>

            <button
              onClick={onPreviewStorefront}
              className="px-3.5 py-2 rounded-xl border border-ink-200 dark:border-ink-700 hover:bg-warm-100 dark:hover:bg-ink-800 text-xs font-semibold text-ink-800 dark:text-ink-100 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{t.merchant.viewPublicStore}</span>
            </button>

            <button
              onClick={() => setIsQRModalOpen(true)}
              className="px-3.5 py-2 rounded-xl border border-ink-200 dark:border-ink-700 hover:bg-warm-100 dark:hover:bg-ink-800 text-xs font-semibold text-ink-800 dark:text-ink-100 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5 text-brand-700" />
              <span>{t.merchant.printQrBtn}</span>
            </button>

            <button
              onClick={() => void handleCopyStoreLink()}
              className="px-3.5 py-2 rounded-xl border border-ink-200 dark:border-ink-700 hover:bg-warm-100 dark:hover:bg-ink-800 text-xs font-semibold text-ink-800 dark:text-ink-100 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>{language === 'fr' ? 'Copier lien statut WhatsApp' : 'Copy WhatsApp status link'}</span>
            </button>

            <button
              onClick={onLogout}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-ink-500 hover:text-red-700 hover:bg-red-50 border border-transparent hover:border-red-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t.merchant.logoutBtn}</span>
            </button>
          </div>
        </div>

        {/* Onboarding Guide — first-time merchant */}
        {showOnboarding && (
          <div className="bg-white dark:bg-ink-900 rounded-3xl border border-brand-200 dark:border-brand-800 shadow-subtle overflow-hidden">
            <div className="flex items-start justify-between px-5 pt-5 pb-4 border-b border-brand-100 bg-brand-50/60">
              <div>
                <p className="text-[11px] font-bold text-brand-700 uppercase tracking-widest mb-0.5">
                  {language === 'fr' ? 'Guide de démarrage' : 'Getting started'}
                </p>
                <h2 className="font-display font-bold text-base sm:text-lg text-ink-950 dark:text-white">
                  {language === 'fr'
                    ? 'Bienvenue dans votre espace gérant'
                    : 'Welcome to your merchant space'}
                </h2>
                <p className="text-xs text-ink-500 mt-0.5 max-w-lg">
                  {language === 'fr'
                    ? 'Suivez ces 3 étapes pour mettre en ligne votre vitrine en moins de 5 minutes.'
                    : 'Follow these 3 steps to publish your storefront in under 5 minutes.'}
                </p>
              </div>
              <button
                onClick={dismissOnboarding}
                className="p-1.5 rounded-lg text-ink-400 hover:text-ink-700 hover:bg-brand-100 transition-colors cursor-pointer shrink-0 ml-4"
                title={language === 'fr' ? 'Fermer le guide' : 'Close guide'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-ink-100">
              {/* Step 1 */}
              <div className="p-5 flex flex-col gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-brand-700 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span className="font-display font-semibold text-sm text-ink-950 dark:text-white">
                    {language === 'fr' ? 'Créez vos catégories' : 'Create your categories'}
                  </span>
                </div>
                <p className="text-xs text-ink-500 leading-relaxed">
                  {language === 'fr'
                    ? 'Regroupez vos articles par famille : vêtements, chaussures, accessoires… Les catégories aident vos clients à naviguer rapidement.'
                    : 'Group your items by type: clothing, shoes, accessories… Categories help customers navigate quickly.'}
                </p>
                <button
                  onClick={() => { dismissOnboarding(); setIsCategoryModalOpen(true); }}
                  className="mt-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs self-start"
                >
                  <Layers className="w-3.5 h-3.5" />
                  {language === 'fr' ? 'Ouvrir les catégories' : 'Open categories'}
                </button>
              </div>

              {/* Step 2 */}
              <div className="p-5 flex flex-col gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-ink-800 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span className="font-display font-semibold text-sm text-ink-950 dark:text-white">
                    {language === 'fr' ? 'Ajoutez vos articles' : 'Add your items'}
                  </span>
                </div>
                <p className="text-xs text-ink-500 leading-relaxed">
                  {language === 'fr'
                    ? 'Renseignez le nom, le prix, une photo et l\'état du stock (en rayon ou en arrivage). Vos clients voient tout en temps réel.'
                    : 'Enter a name, price, photo and stock status. Your customers see everything in real time.'}
                </p>
                <button
                  onClick={() => { dismissOnboarding(); setIsAddModalOpen(true); }}
                  className="mt-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ink-950 hover:bg-black text-white text-xs font-semibold transition-colors cursor-pointer shadow-xs self-start"
                >
                  <Plus className="w-3.5 h-3.5 text-brand-400" />
                  {language === 'fr' ? 'Ajouter un article' : 'Add an item'}
                </button>
              </div>

              {/* Step 3 */}
              <div className="p-5 flex flex-col gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-ink-300 text-ink-700 text-[11px] font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span className="font-display font-semibold text-sm text-ink-950 dark:text-white">
                    {language === 'fr' ? 'Partagez votre vitrine' : 'Share your storefront'}
                  </span>
                </div>
                <p className="text-xs text-ink-500 leading-relaxed">
                  {language === 'fr'
                    ? 'Copiez votre lien et collez-le dans votre statut WhatsApp, ou imprimez le QR code à afficher en boutique.'
                    : 'Copy your link and paste it on your WhatsApp status, or print the QR code to display in-store.'}
                </p>
                <div className="mt-auto flex flex-wrap gap-2">
                  <button
                    onClick={() => { void handleCopyStoreLink(); }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold transition-colors cursor-pointer shadow-xs"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    {language === 'fr' ? 'Copier le lien' : 'Copy link'}
                  </button>
                  <button
                    onClick={() => { dismissOnboarding(); setIsQRModalOpen(true); }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-ink-200 hover:bg-warm-100 text-ink-800 text-xs font-semibold transition-colors cursor-pointer shadow-xs"
                  >
                    <QrCode className="w-3.5 h-3.5 text-brand-700" />
                    {language === 'fr' ? 'QR Code' : 'QR Code'}
                  </button>
                </div>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-ink-100 bg-warm-50/50 dark:bg-ink-950/40 flex justify-end">
              <button
                onClick={dismissOnboarding}
                className="text-xs text-ink-400 hover:text-ink-700 font-medium transition-colors cursor-pointer"
              >
                {language === 'fr' ? 'J\'ai compris, ne plus afficher ce guide' : 'Got it, hide this guide'}
              </button>
            </div>
          </div>
        )}

        {/* Quota & Statistics Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Strict 20 Products Quota Gauge */}
          <div className="bg-white dark:bg-ink-900 rounded-2xl p-5 border border-ink-100 dark:border-ink-800 shadow-subtle flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink-400 uppercase tracking-wider">
                {t.merchant.quotaLabel}
              </span>
              <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                isLimitReached ? 'bg-amber-100 text-amber-800' : 'bg-brand-50 text-brand-800'
              }`}>
                {currentCount} / {maxProducts}
              </span>
            </div>

            <div className="my-3">
              <div className="w-full h-2.5 rounded-full bg-warm-100 overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 rounded-full ${
                    isLimitReached ? 'bg-amber-500' : 'bg-brand-600'
                  }`}
                  style={{ width: `${percentUsed}%` }}
                />
              </div>
            </div>

            <p className="text-[11px] text-ink-500">
              {isLimitReached ? (
                <strong className="text-amber-700">
                  {language === 'fr'
                    ? `Limite de ${maxProducts} produits atteinte.`
                    : `Limit of ${maxProducts} products reached.`}
                </strong>
              ) : (
                language === 'fr'
                  ? `Il vous reste ${maxProducts - currentCount} places pour ajouter de nouveaux produits.`
                  : `You have ${maxProducts - currentCount} slots left to add new products.`
              )}
            </p>

            {(isLimitReached || maxProducts < PLANS.premium.maxProducts) && (
              <div className={`mt-3 p-3 rounded-xl border flex flex-col gap-2.5 ${
                isLimitReached ? 'bg-amber-50/80 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800' : 'bg-warm-50 dark:bg-ink-950/40 border-ink-200 dark:border-ink-700'
              }`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className={`text-xs font-bold flex items-center gap-1 ${
                      isLimitReached ? 'text-amber-950 dark:text-amber-200' : 'text-ink-900 dark:text-white'
                    }`}>
                      <ArrowUpRight className={`w-3.5 h-3.5 ${isLimitReached ? 'text-amber-600' : 'text-brand-600'}`} />
                      {maxProducts < PLANS.pro.maxProducts ? 'Passer au Plan Pro ou Premium' : 'Passer au Plan Premium (Illimité)'}
                    </span>
                    <span className={`text-[11px] ${isLimitReached ? 'text-amber-800 dark:text-amber-300' : 'text-ink-500 dark:text-ink-400'}`}>
                      Payez en ligne (Orange Money, MTN MoMo) ou via un conseiller :
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {maxProducts < PLANS.pro.maxProducts && (
                    <button
                      type="button"
                      disabled={payingPlan !== null}
                      onClick={() => handleOnlinePayment('pro')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white text-xs font-semibold shadow-xs transition-colors"
                    >
                      {payingPlan === 'pro' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CreditCard className="w-3.5 h-3.5" />
                      )}
                      <span>Plan Pro · {formatFCFA(planPrice('pro', hasPromoDiscount))}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={payingPlan !== null}
                    onClick={() => handleOnlinePayment('premium')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold shadow-xs transition-colors"
                  >
                    {payingPlan === 'premium' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CreditCard className="w-3.5 h-3.5" />
                    )}
                    <span>Plan Premium · {formatFCFA(planPrice('premium', hasPromoDiscount))}</span>
                  </button>
                  <a
                    href={`https://wa.me/237681266058?text=${encodeURIComponent(`Bonjour, je suis la boutique ${store.name} (${store.slug}). J'ai ${maxProducts} produits et je souhaite passer au Plan ${maxProducts < PLANS.pro.maxProducts ? 'Pro' : 'Premium'}. Je préfère finaliser avec un agent : pouvez-vous me dire comment faire un dépôt ?`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>{language === 'fr' ? 'Finaliser avec un agent' : 'Finish with an agent'}</span>
                  </a>
                </div>
              </div>
            )}
          </div>

          {trialDaysLeft > 0 && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
              <Gift className="w-3.5 h-3.5 shrink-0 text-amber-600" />
              <span className="font-semibold">
                {language === 'fr'
                  ? `Essai Pro · ${trialDaysLeft} jour${trialDaysLeft > 1 ? 's' : ''} restant${trialDaysLeft > 1 ? 's' : ''}`
                  : `Pro trial · ${trialDaysLeft} day${trialDaysLeft > 1 ? 's' : ''} left`}
              </span>
              <span className="text-amber-800">
                {language === 'fr'
                  ? 'Après l’essai, retour à 8 articles : vos produits restent en ligne et votre boutique reste accessible.'
                  : 'After the trial, back to 8 items: your products stay online and your store stays accessible.'}
              </span>
            </div>
          )}

          {isConfirmingPayment && (
            <div className="flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-xs font-medium text-brand-800">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {language === 'fr'
                ? 'Vérification du paiement auprès de GeniusPay...'
                : 'Verifying payment with GeniusPay...'}
            </div>
          )}

          {/* In Stock Count */}
          <div className="bg-white dark:bg-ink-900 rounded-2xl p-5 border border-ink-100 dark:border-ink-800 shadow-subtle flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-ink-400 uppercase tracking-wider block">
                {t.merchant.statusInStock}
              </span>
              <span className="font-display font-bold text-2xl text-ink-950 dark:text-white">
                {inStockCount}
              </span>
              <span className="text-[11px] text-emerald-700 block mt-0.5">
                {language === 'fr'
                  ? 'Disponibles immédiatement pour vos clients'
                  : 'Immediately available to your customers'}
              </span>
            </div>
          </div>

          {/* Arriving / Pending Count */}
          <div className="bg-white dark:bg-ink-900 rounded-2xl p-5 border border-ink-100 dark:border-ink-800 shadow-subtle flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Clock className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-semibold text-ink-400 uppercase tracking-wider block">
                {t.merchant.statusRestocking}
              </span>
              <span className="font-display font-bold text-2xl text-ink-950 dark:text-white">
                {arrivingCount}
              </span>
              <span className="text-[11px] text-amber-700 block mt-0.5">
                {language === 'fr'
                  ? "Avec date d'arrivage affichée aux clients"
                  : 'Restock date shown to customers'}
              </span>
            </div>
          </div>
        </div>

        {/* Product Management Section */}
        <div className="bg-white dark:bg-ink-900 rounded-3xl border border-ink-100 dark:border-ink-800 shadow-subtle overflow-hidden">
          {/* Section Toolbar */}
          <div className="p-5 border-b border-ink-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-warm-50/50 dark:bg-ink-950/40">
            <div>
              <h2 className="font-display font-bold text-lg text-ink-950 dark:text-white">
                {language === 'fr' ? `Mes Articles (${products.length})` : `My Items (${products.length})`}
              </h2>
              <p className="text-xs text-ink-500 mt-0.5">
                {language === 'fr'
                  ? 'Mettez à jour vos disponibilités en 1 clic pour éviter que les clients ne demandent inutilement sur WhatsApp.'
                  : "Update availability in 1 click so customers always know what's in stock."}
              </p>
            </div>

            <button
              onClick={() => setIsAddModalOpen(true)}
              disabled={isLimitReached}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-ink-950 hover:bg-black text-white text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4 text-brand-400" />
              <span>{t.merchant.addProductBtn}</span>
            </button>
          </div>

          {/* Product Items List */}
          <div className="divide-y divide-ink-100/80">
            {products.length === 0 && (
              <div className="p-10 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-warm-100 text-ink-400 flex items-center justify-center mb-3">
                  <Layers className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-ink-900">
                  {t.merchant.noProductsYet}
                </p>
                <p className="text-xs text-ink-500 mt-1 max-w-xs leading-relaxed">
                  {t.merchant.noProductsYetDesc}
                </p>
                <button
                  onClick={() => setIsAddModalOpen(true)}
                  disabled={isLimitReached}
                  className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {language === 'fr' ? 'Ajouter mon premier article' : 'Add my first item'}
                </button>
              </div>
            )}

            {products.map((product) => {
              const isAvailable = Boolean(product.is_available);

              return (
                <div key={product.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-warm-50/40 dark:bg-ink-800/40 transition-colors">
                  {/* Photo & Info */}
                  <div className="flex items-center gap-3.5">
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-warm-100 border border-ink-100 shrink-0 overflow-hidden">
                      <img
                        src={product.image_url}
                        alt={product.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div>
                      <h4 className="font-display font-semibold text-sm sm:text-base text-ink-950 dark:text-white">
                        {product.name}
                      </h4>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="font-bold text-xs sm:text-sm text-brand-700">
                          {formatFCFA(product.price, language)}
                        </span>
                        <span>•</span>
                        <AvailabilityBadge
                          isAvailable={product.is_available}
                          restockDate={product.restock_date}
                          size="sm"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Quick Controls */}
                  <div className="flex items-center gap-2.5 self-end sm:self-center">
                    {/* Quick stock switcher button */}
                    <button
                      onClick={() => handleToggleStock(product)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border cursor-pointer ${
                        isAvailable
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-amber-50 hover:text-amber-800 hover:border-amber-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-200'
                      }`}
                      title={language === 'fr' ? "Changer l'état du stock" : 'Toggle stock status'}
                    >
                      {isAvailable ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {language === 'fr' ? 'En rayon' : 'In stock'}
                        </>
                      ) : (
                        <>
                          <Clock className="w-3.5 h-3.5" />
                          {language === 'fr' ? 'En arrivage' : 'Restocking'}
                        </>
                      )}
                    </button>

                    {/* Edit button */}
                    <button
                      onClick={() => setEditingProduct(product)}
                      className="p-2 rounded-xl text-ink-600 hover:text-ink-950 dark:hover:text-white hover:bg-warm-100 transition-colors cursor-pointer border border-ink-200/80"
                      title={t.merchant.editProduct}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>

                    {/* Delete item */}
                    <button
                      onClick={() => handleDeleteProduct(product.id)}
                      className="p-2 rounded-xl text-ink-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      title={t.merchant.deleteProduct}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Add Product Modal */}
      <AddProductModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSave={handleAddProduct}
        categories={categories}
        store={store}
        currentProductCount={products.length}
      />

      {/* Edit Product Modal */}
      <EditProductModal
        product={editingProduct}
        isOpen={Boolean(editingProduct)}
        onClose={() => setEditingProduct(null)}
        onSave={handleUpdateProduct}
        categories={categories}
        store={store}
      />

      {/* Store Settings Modal */}
      <StoreSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        store={store}
        onSave={handleSaveStoreSettings}
      />

      {/* Category Manager Modal */}
      <CategoryManagerModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        categories={categories}
        store={store}
        onRefresh={onRefresh}
      />

      {/* QR Code & Poster Modal */}
      <QRPosterModal
        isOpen={isQRModalOpen}
        onClose={() => setIsQRModalOpen(false)}
        store={store}
      />

      {/* Restock Date Picker Prompt Modal */}
      {paymentTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/60 backdrop-blur-xs"
          onClick={() => { if (payingPlan === null) setPaymentTarget(null); }}
        >
          <div
            className="bg-white dark:bg-ink-900 rounded-3xl p-6 max-w-sm w-full border border-ink-100 dark:border-ink-800 shadow-elevated"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 className="font-display font-bold text-lg text-ink-950 dark:text-white">
              {language === 'fr'
                ? `Payer le Plan ${paymentTarget === 'pro' ? 'Pro' : 'Premium'}`
                : `Pay for the ${paymentTarget === 'pro' ? 'Pro' : 'Premium'} plan`}
            </h3>
            <p className="text-xs text-ink-500 mt-1">
              {language === 'fr'
                ? `Montant : ${formatFCFA(planPrice(paymentTarget, hasPromoDiscount))}. Vous serez redirigé vers GeniusPay, notre partenaire de paiement.`
                : `Amount: ${formatFCFA(planPrice(paymentTarget, hasPromoDiscount))}. You will be redirected to GeniusPay, our payment partner.`}
            </p>

            {isCameroonStore && (
              <div className="mt-4">
                <p className="block text-xs font-semibold text-ink-700 dark:text-ink-200 mb-1.5">
                  {language === 'fr' ? 'Moyen de paiement' : 'Payment method'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { id: 'orange_money' as const, label: 'Orange Money', active: 'border-orange-500 bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-700' },
                    { id: 'mtn_money' as const, label: 'MTN MoMo', active: 'border-yellow-500 bg-yellow-50 text-yellow-800 dark:bg-yellow-950/40 dark:text-yellow-300 dark:border-yellow-700' },
                  ]).map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setPaymentOperator(option.id)}
                      aria-pressed={paymentOperator === option.id}
                      className={`min-h-10 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        paymentOperator === option.id
                          ? option.active
                          : 'border-ink-200 dark:border-ink-700 bg-white dark:bg-ink-900 text-ink-500 dark:text-ink-300 hover:bg-warm-50 dark:hover:bg-ink-800'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {paymentOperator === 'orange_money' && (
                  <p className="mt-1.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-400">
                    {language === 'fr'
                      ? 'Orange Money : choisissez-le sur la page de paiement (cela évite la demande d’OTP). Si ça bloque, essayez MTN MoMo ou un agent.'
                      : 'Orange Money: pick it on the payment page (this avoids the OTP request). If it blocks, try MTN MoMo or an agent.'}
                  </p>
                )}
              </div>
            )}

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="payment-phone" className="block text-xs font-semibold text-ink-700 dark:text-ink-200 mb-1">
                  {language === 'fr' ? 'Numéro Mobile Money' : 'Mobile Money number'}
                </label>
                <input
                  id="payment-phone"
                  type="tel"
                  value={paymentPhone}
                  onChange={(event) => setPaymentPhone(event.target.value)}
                  placeholder="Ex : 237699000000"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 bg-white dark:bg-ink-800 text-ink-950 dark:text-ink-100 text-sm outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
                />
              </div>
              <div>
                <label htmlFor="payment-email" className="block text-xs font-semibold text-ink-700 dark:text-ink-200 mb-1">
                  {language === 'fr' ? 'Email (optionnel)' : 'Email (optional)'}
                </label>
                <input
                  id="payment-email"
                  type="email"
                  value={paymentEmail}
                  onChange={(event) => setPaymentEmail(event.target.value)}
                  placeholder="votre@email.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 bg-white dark:bg-ink-800 text-ink-950 dark:text-ink-100 text-sm outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
                />
              </div>
            </div>

            <ol className="mt-3 space-y-1.5 text-xs text-ink-600 dark:text-ink-300 list-decimal pl-4">
              {(language === 'fr'
                ? [
                    'Choisissez Orange Money ou MTN MoMo (Stripe est proposé par défaut).',
                    'Renseignez votre email et votre numéro Mobile Money.',
                    'Validez le paiement avec votre code PIN Mobile Money.',
                  ]
                : [
                    'Choose Orange Money or MTN MoMo (Stripe is shown by default).',
                    'Enter your email and your Mobile Money number.',
                    'Confirm the payment with your Mobile Money PIN.',
                  ]
              ).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ol>

            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-900">
              {language === 'fr' ? 'Le paiement en ligne bloque ? ' : 'Online payment stuck? '}
              <a
                href={`https://wa.me/237681266058?text=${encodeURIComponent(
                  language === 'fr'
                    ? `Bonjour, je suis la boutique ${store.name} (${store.slug}). Je veux payer mon abonnement ${paymentTarget === 'pro' ? 'Pro' : 'Premium'} mais le paiement en ligne ne fonctionne pas.`
                    : `Hello, I am ${store.name} (${store.slug}). I want to pay for my ${paymentTarget === 'pro' ? 'Pro' : 'Premium'} subscription but online payment is not working.`,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold underline underline-offset-2"
              >
                {language === 'fr' ? 'finalise avec un agent sur WhatsApp' : 'finish with an agent on WhatsApp'}
              </a>
            </p>

            <div className="flex items-center gap-2 mt-5">
              <button
                type="button"
                onClick={() => setPaymentTarget(null)}
                disabled={payingPlan !== null}
                className="flex-1 min-h-11 rounded-xl border border-ink-200 dark:border-ink-700 text-sm font-medium text-ink-700 dark:text-ink-200 hover:bg-warm-100 dark:hover:bg-ink-800 transition-colors disabled:opacity-50"
              >
                {language === 'fr' ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void startOnlinePayment()}
                disabled={payingPlan !== null}
                className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {payingPlan !== null ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                {language === 'fr' ? 'Continuer' : 'Continue'}
              </button>
            </div>
          </div>
        </div>
      )}

      {restockModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-ink-900 rounded-3xl p-6 max-w-sm w-full border border-ink-100 dark:border-ink-800 shadow-elevated">
            <h3 className="font-display font-bold text-lg text-ink-950 dark:text-white">
              {language === 'fr' ? 'Date de réapprovisionnement' : 'Restock date'}
            </h3>
            <p className="text-xs text-ink-500 mt-1">
              {language === 'fr'
                ? `À quelle date prévoyez-vous le retour en stock de `
                : `When do you expect `}
              <strong>{restockModalProduct.name}</strong>
              {language === 'fr' ? ' ?' : ' to be back in stock?'}
            </p>

            <div className="my-4">
              <input
                type="date"
                value={tempRestockDate}
                onChange={(e) => setTempRestockDate(e.target.value)}
                min={new Date().toISOString().split('T')[0]}
                className="w-full px-3.5 py-2.5 rounded-xl border border-ink-200 text-sm outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setRestockModalProduct(null)}
                className="flex-1 py-2 rounded-xl border border-ink-200 text-xs font-semibold text-ink-700 hover:bg-warm-100 cursor-pointer"
              >
                {language === 'fr' ? 'Annuler' : 'Cancel'}
              </button>
              <button
                onClick={handleConfirmRestockDate}
                className="flex-1 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer shadow-xs"
              >
                {language === 'fr' ? 'Valider la date' : 'Confirm date'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Centre de notifications */}
      <NotificationCenterModal
        isOpen={isNotifModalOpen}
        onClose={() => setIsNotifModalOpen(false)}
        notifications={notifications}
        onMarkAllAsRead={handleMarkAllAsRead}
        onMarkAsRead={handleMarkAsRead}
      />
    </div>
  );
};
