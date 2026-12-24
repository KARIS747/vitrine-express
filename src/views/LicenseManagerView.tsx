import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Store } from '../types';
import { dbService, AdminAnalytics, AdminErrorSummary, AdminStoreDetail, CreatedStoreAccess } from '../services/db';
import { formatDate, formatFCFA } from '../utils/formatters';
import { downloadStoreAccessPdf } from '../utils/accessSheet';
import {
  clampMonths,
  isPromoCode,
  PLAN_IDS,
  PLANS,
  planFromQuota,
  planLabel,
  planPrice,
  proratedPrice,
  type PlanId,
} from '../utils/plans';
import { calculateRenewalExpectedAmount } from '../utils/referral';
import { useFocusTrap } from '../utils/useFocusTrap';
import { Sparkline } from '../components/admin/Sparkline';
import { RingMeter } from '../components/admin/RingMeter';
import { PlanBadge } from '../components/admin/PlanBadge';
import { StatusPill } from '../components/admin/StatusPill';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  FileDown,
  Gift,
  Info,
  KeyRound,
  Loader2,
  LogOut,
  MapPin,
  MessageCircle,
  MessageSquare,
  MoreHorizontal,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Store as StoreIcon,
  Trash2,
  X,
} from 'lucide-react';

interface LicenseManagerViewProps {
  onSelectStore: (store: Store) => void;
  onBackToHome: () => void;
}

const EMPTY_FORM = {
  name: '',
  whatsapp: '',
  city: 'Douala',
  quarter: '',
  pin: '',
  plan: 'decouverte' as PlanId,
  promoCode: '',
  maxProducts: PLANS.decouverte.maxProducts,
  durationMonths: 12,
};

const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ledger-green/50 focus-visible:ring-offset-2 focus-visible:ring-offset-ledger-paper';

const FIELD =
  'w-full min-h-11 rounded-lg border border-ledger-line bg-ledger-surface px-3 text-sm text-ledger-ink outline-none transition-colors focus:border-ledger-green focus:ring-2 focus:ring-ledger-green/15';

const LABEL = 'block text-sm font-medium text-ledger-ink mb-1.5';

type StoreStatus = 'active' | 'expired' | 'suspended';
type StatusFilter = 'all' | 'active' | 'expiring' | 'suspended';
type SortOption = 'status' | 'recent' | 'oldest' | 'expiry' | 'name' | 'plan';
type PlanFilter = 'all' | PlanId;
type ReferralFilter = 'all' | 'referred' | 'credit-due';

const PLAN_DOT: Record<PlanId, string> = {
  decouverte: 'bg-plan-decouverte',
  pro: 'bg-plan-pro',
  premium: 'bg-plan-premium',
};

const PLAN_MONOGRAM: Record<PlanId, string> = {
  decouverte: 'bg-plan-decouverte/10 text-plan-decouverte',
  pro: 'bg-plan-pro/10 text-plan-pro',
  premium: 'bg-plan-premium/10 text-plan-premium',
};

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'status', label: 'Statut puis échéance' },
  { value: 'recent', label: 'Inscription récente' },
  { value: 'oldest', label: 'Inscription ancienne' },
  { value: 'expiry', label: 'Échéance proche' },
  { value: 'name', label: 'Nom (A-Z)' },
  { value: 'plan', label: 'Formule' },
];

function storeCreatedAt(store: Store): number {
  const raw = String(store.created_at ?? '').trim().replace(' ', 'T');
  if (!raw) return 0;
  const value = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(raw) ? raw : `${raw}Z`).getTime();
  return Number.isNaN(value) ? 0 : value;
}

interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'green' | 'red' | 'brass';
  onConfirm: () => void;
}

function daysUntil(dateString?: string | null): number {
  if (!dateString) return 0;
  const target = new Date(dateString).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.ceil((target - Date.now()) / (1000 * 60 * 60 * 24));
}

function getStoreStatus(store: Store): StoreStatus {
  if (!store.is_active) return 'suspended';
  if (new Date(store.expires_at).getTime() <= Date.now()) return 'expired';
  return 'active';
}

function shortSerial(store: Store): string {
  const id = store.id.replace(/[^a-z0-9]/gi, '');
  return id.slice(-4).toUpperCase() || '0000';
}

function shortDateTime(value?: string | null): string {
  const raw = String(value ?? '').trim().replace(' ', 'T');
  if (!raw) return '—';
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(raw) ? raw : `${raw}Z`);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const PAGE_SIZE = 12;

function todayLabel(): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

async function copyText(text: string, successMessage: string) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    toast.success(successMessage);
  } catch {
    toast.error('Impossible de copier dans le presse-papiers');
  }
}

function buildOnboardingMessage(store: Store, pinCode?: string) {
  const plan = store.plan ?? planFromQuota(store.max_products);
  const lines = [
    `Bonjour, votre vitrine ${store.name} est activée sur VitrineExpress.`,
    '',
    `Vitrine publique : ${window.location.origin}/boutique/${store.slug}`,
    `Espace de gestion : ${window.location.origin}/merchant`,
    '',
    'Identifiants d\'accès commerçant :',
    `Identifiant : ${store.name} (ou ${store.whatsapp_number})`,
  ];
  if (pinCode) lines.push(`Code PIN secret : ${pinCode}`);
  lines.push(
    '',
    `Formule : ${planLabel(plan)}`,
    `Quota : jusqu'à ${store.max_products} articles`,
    `Validité : jusqu'au ${formatDate(store.expires_at)}`,
    '',
    'Premiers pas recommandés :',
    '1. Connectez-vous sur votre espace de gestion.',
    '2. Publiez vos photos de produits, prix et arrivages.',
    '3. Téléchargez votre affiche QR code pour votre comptoir.',
    '',
    'Support technique : l\'équipe VitrineExpress sur WhatsApp.',
  );
  return lines.join('\n');
}

export const LicenseManagerView: React.FC<LicenseManagerViewProps> = ({
  onSelectStore,
  onBackToHome,
}) => {
  const [isAuthenticated, setIsAuthenticated] = useState(() => dbService.isAdminAuthenticated());
  const [adminKeyInput, setAdminKeyInput] = useState('');
  const [showAdminKey, setShowAdminKey] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [stores, setStores] = useState<Store[]>([]);
  const [analytics, setAnalytics] = useState<AdminAnalytics>({
    totals: {
      landingOpens: 0,
      storeCreated: 0,
      whatsappClicks: 0,
      stores: 0,
      storesWithProducts: 0,
      storesActive: 0,
      storesExpired: 0,
      storesFree: 0,
      storesPro: 0,
      storesPremium: 0,
      referredStores: 0,
      referralDue: 0,
      referralPaid: 0,
    },
    campaigns: [],
    recentStores: [],
    daily: [],
  });
  const [errorSummary, setErrorSummary] = useState<AdminErrorSummary | null>(null);
  const createPanelRef = useRef<HTMLDivElement>(null);
  const createdAccessRef = useRef<HTMLDivElement>(null);
  const pdfModalRef = useRef<HTMLDivElement>(null);
  const confirmModalRef = useRef<HTMLDivElement>(null);
  const deleteModalRef = useRef<HTMLDivElement>(null);
  const quotaModalRef = useRef<HTMLFormElement>(null);
  const renewModalRef = useRef<HTMLFormElement>(null);
  const notifModalRef = useRef<HTMLDivElement>(null);
  const detailDrawerRef = useRef<HTMLElement>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [planFilter, setPlanFilter] = useState<PlanFilter>('all');
  const [referralFilter, setReferralFilter] = useState<ReferralFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('status');
  const [actionId, setActionId] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [detailTarget, setDetailTarget] = useState<Store | null>(null);
  const [detailData, setDetailData] = useState<AdminStoreDetail | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Store | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [isCreating, setIsCreating] = useState(false);
  const [createdAccess, setCreatedAccess] = useState<CreatedStoreAccess | null>(null);
  const [pdfTarget, setPdfTarget] = useState<Store | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [quotaTarget, setQuotaTarget] = useState<Store | null>(null);
  const [quotaValue, setQuotaValue] = useState('8');
  const [renewTarget, setRenewTarget] = useState<Store | null>(null);
  const [renewPlan, setRenewPlan] = useState<PlanId>('decouverte');
  const [renewMonths, setRenewMonths] = useState('12');
  const [renewPromo, setRenewPromo] = useState('');
  const [renewOperator, setRenewOperator] = useState('');
  const [renewReference, setRenewReference] = useState('');
  const [renewNote, setRenewNote] = useState('');

  const [isNotifModalOpen, setIsNotifModalOpen] = useState(false);
  const [notifTargetStoreId, setNotifTargetStoreId] = useState<string>('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifType, setNotifType] = useState<'info' | 'success' | 'warning' | 'tip'>('info');
  const [notifLinkUrl, setNotifLinkUrl] = useState('');
  const [isSendingNotif, setIsSendingNotif] = useState(false);

  useFocusTrap(createPanelRef, isCreateOpen, () => setIsCreateOpen(false));
  useFocusTrap(createdAccessRef, Boolean(createdAccess), () => setCreatedAccess(null));
  useFocusTrap(pdfModalRef, Boolean(pdfTarget), () => { if (!isGeneratingPdf) setPdfTarget(null); });
  useFocusTrap(confirmModalRef, Boolean(confirmRequest), () => setConfirmRequest(null));
  useFocusTrap(deleteModalRef, Boolean(deleteTarget), () => { if (!isDeleting) setDeleteTarget(null); });
  useFocusTrap(quotaModalRef, Boolean(quotaTarget), () => setQuotaTarget(null));
  useFocusTrap(renewModalRef, Boolean(renewTarget), () => setRenewTarget(null));
  useFocusTrap(notifModalRef, isNotifModalOpen, () => setIsNotifModalOpen(false));
  useFocusTrap(detailDrawerRef, Boolean(detailTarget), () => setDetailTarget(null));

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifMessage.trim()) {
      toast.error('Veuillez renseigner un titre et un message');
      return;
    }

    setIsSendingNotif(true);
    try {
      const result = await dbService.sendAdminNotification({
        storeId: notifTargetStoreId || null,
        title: notifTitle.trim(),
        message: notifMessage.trim(),
        type: notifType,
        linkUrl: notifLinkUrl.trim() || undefined,
      });

      if (result.success) {
        toast.success(notifTargetStoreId ? 'Notification ciblée envoyée' : 'Notification diffusée à toutes les boutiques');
        setIsNotifModalOpen(false);
        setNotifTitle('');
        setNotifMessage('');
        setNotifLinkUrl('');
        setNotifTargetStoreId('');
      } else {
        toast.error(result.error ?? "Erreur lors de l'envoi");
      }
    } finally {
      setIsSendingNotif(false);
    }
  };

  const loadAnalytics = useCallback(async () => {
    const result = await dbService.getAdminAnalytics();
    if (result.success && result.analytics) {
      setAnalytics(result.analytics);
    }
  }, []);

  const loadErrors = useCallback(async () => {
    const result = await dbService.getAdminErrors();
    if (result.success && result.summary) {
      setErrorSummary(result.summary);
    }
  }, []);

  const loadStores = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    const [result] = await Promise.all([dbService.getAdminStores(), loadAnalytics(), loadErrors()]);
    if (result.success) {
      setStores(result.stores);
    } else {
      setError(result.error ?? 'Erreur de chargement');
      if (!dbService.isAdminAuthenticated()) {
        setIsAuthenticated(false);
      }
    }
    setIsLoading(false);
  }, [loadAnalytics, loadErrors]);

  useEffect(() => {
    if (isAuthenticated) void loadStores();
  }, [isAuthenticated, loadStores]);

  const handleLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!adminKeyInput.trim()) return;

    setIsLoggingIn(true);
    setError(null);
    try {
      const result = await dbService.loginAdmin(adminKeyInput.trim(), rememberDevice);
      if (!result.success) {
        setError(result.error ?? 'Clé administrateur invalide');
        toast.error(result.error ?? 'Clé administrateur invalide');
        return;
      }
      setStores(result.stores ?? []);
      setIsAuthenticated(true);
      setAdminKeyInput('');
      toast.success('Registre déverrouillé');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    dbService.clearAdminKey();
    setIsAuthenticated(false);
    setStores([]);
    setError(null);
  };

  const handleCreateStore = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.name.trim() || !form.whatsapp.trim()) {
      toast.error('Renseignez le nom et le numéro WhatsApp de la boutique');
      return;
    }
    if (form.pin.trim() && form.pin.trim().length < 4) {
      toast.error('Le code PIN doit contenir au moins 4 caractères');
      return;
    }
    if (form.maxProducts < 1 || form.maxProducts > PLANS.premium.maxProducts) {
      toast.error(`Entrez un quota entre 1 et ${PLANS.premium.maxProducts} articles`);
      return;
    }

    setIsCreating(true);
    try {
      const access = await dbService.createStoreByAdmin({
        name: form.name.trim(),
        whatsappNumber: form.whatsapp.trim(),
        city: form.city,
        quarter: form.quarter.trim(),
        pinCode: form.pin,
        plan: form.plan,
        promoCode: form.promoCode.trim(),
        maxProducts: form.maxProducts,
        durationMonths: form.durationMonths,
      });

      setStores((current) => [access.store, ...current]);
      setCreatedAccess(access);
      setIsCreateOpen(false);
      setForm(EMPTY_FORM);
      toast.success(`Boutique ${access.store.name} créée`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erreur de création';
      toast.error(message);
      if (!dbService.isAdminAuthenticated()) setIsAuthenticated(false);
    } finally {
      setIsCreating(false);
    }
  };

  const handleToggleStatus = async (store: Store) => {
    const isActive = Boolean(store.is_active);
    setActionId(store.id);
    try {
      const result = await dbService.toggleStoreStatus(store.id);
      if (result.success && result.store) {
        setStores((current) => current.map((item) => item.id === store.id ? { ...item, ...result.store } : item));
        toast.success(isActive ? `${store.name} suspendue` : `${store.name} réactivée`);
      } else {
        toast.error(result.error ?? 'Erreur de mise à jour');
        if (!dbService.isAdminAuthenticated()) setIsAuthenticated(false);
      }
    } finally {
      setActionId(null);
    }
  };

  const updatePlan = (plan: PlanId) =>
    setForm((current) => ({
      ...current,
      plan,
      maxProducts: PLANS[plan].maxProducts,
      promoCode: plan === 'decouverte' ? '' : current.promoCode,
    }));

  const openRenewDialog = (store: Store) => {
    setMenuOpenId(null);
    setRenewTarget(store);
    setRenewPlan(store.plan ?? planFromQuota(store.max_products));
    setRenewMonths('12');
    setRenewPromo('');
    setRenewOperator('');
    setRenewReference('');
    setRenewNote('');
  };

  const submitRenew = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!renewTarget) return;

    const target = renewTarget;
    const months = clampMonths(renewMonths);
    const promo = isPromoCode(renewPromo) ? renewPromo.trim().toUpperCase() : '';
    const expected = calculateRenewalExpectedAmount(renewPlan, months, {
      hasGlobalPromo: Boolean(promo),
      hasFirstYearReferral: Boolean(target.referral_discount_available),
    });

    setRenewTarget(null);
    setActionId(target.id);
    try {
      const result = await dbService.renewStoreLicense(target.id, months, {
        plan: renewPlan,
        promoCode: promo || undefined,
        paymentOperator: renewOperator.trim() || undefined,
        paymentReference: renewReference.trim() || undefined,
        note: renewNote.trim() || undefined,
      });
      if (result.success && result.store) {
        await loadStores();
        const commissionNote = result.referralCommission
          ? ` · commission parrain ${formatFCFA(result.referralCommission)}`
          : '';
        toast.success(
          `Abonnement de ${target.name} prolongé de ${months} mois · ${formatFCFA(result.amountPaid ?? expected)} encaissés${commissionNote}`,
        );
      } else {
        toast.error(result.error ?? 'Erreur de renouvellement');
        if (!dbService.isAdminAuthenticated()) setIsAuthenticated(false);
      }
    } finally {
      setActionId(null);
    }
  };

  const handleUpdateQuota = async (store: Store, newQuota: number) => {
    setActionId(store.id);
    try {
      const result = await dbService.updateStoreQuota(store.id, newQuota);
      if (result.success && result.store) {
        setStores((current) => current.map((item) => item.id === store.id ? { ...item, ...result.store } : item));
        toast.success(`Quota de ${store.name} ajusté à ${newQuota} articles`);
        if (result.warning) toast.warning(result.warning);
      } else {
        toast.error(result.error ?? 'Erreur de mise à jour du quota');
        if (!dbService.isAdminAuthenticated()) setIsAuthenticated(false);
      }
    } finally {
      setActionId(null);
    }
  };

  const handleResetPin = async (store: Store) => {
    setActionId(store.id);
    try {
      const result = await dbService.resetStorePin(store.id);
      if (result.success && result.store && result.pinCode) {
        setStores((current) => current.map((item) => item.id === store.id ? { ...item, ...result.store } : item));
        setCreatedAccess({
          store: result.store,
          licenseKey: result.store.license_key ?? '',
          pinCode: result.pinCode,
          expiresAt: result.store.expires_at,
        });
        toast.success(`Nouveau PIN généré pour ${store.name}`);
      } else {
        toast.error(result.error ?? 'Erreur de réinitialisation du PIN');
        if (!dbService.isAdminAuthenticated()) setIsAuthenticated(false);
      }
    } finally {
      setActionId(null);
    }
  };

  const handleDownloadAccessPdf = async (
    store: Store,
    pinCode?: string | null,
    expiresAt?: string | null,
  ) => {
    setIsGeneratingPdf(true);
    try {
      await downloadStoreAccessPdf({ store, pinCode, expiresAt });
      toast.success('Fiche PDF téléchargée');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Impossible de générer la fiche PDF';
      toast.error(message);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handlePdfWithoutPin = async () => {
    if (!pdfTarget) return;
    const target = pdfTarget;
    setPdfTarget(null);
    await handleDownloadAccessPdf(target, null);
  };

  const handlePdfWithNewPin = async () => {
    if (!pdfTarget) return;
    const target = pdfTarget;

    setIsGeneratingPdf(true);
    try {
      const result = await dbService.resetStorePin(target.id);
      if (!result.success || !result.store || !result.pinCode) {
        throw new Error(result.error ?? 'Erreur de réinitialisation du PIN');
      }

      setStores((current) => current.map((item) => (
        item.id === target.id ? { ...item, ...result.store } : item
      )));
      setPdfTarget(null);

      const access: CreatedStoreAccess = {
        store: result.store,
        licenseKey: result.store.license_key ?? '',
        pinCode: result.pinCode,
        expiresAt: result.store.expires_at,
      };
      setCreatedAccess(access);

      await downloadStoreAccessPdf({
        store: result.store,
        pinCode: result.pinCode,
        expiresAt: result.store.expires_at,
      });
      toast.success('Nouveau PIN généré et fiche PDF téléchargée');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Impossible de générer la fiche PDF';
      toast.error(message);
      if (!dbService.isAdminAuthenticated()) setIsAuthenticated(false);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const requestToggleStatus = (store: Store) => {
    const isActive = Boolean(store.is_active);
    setMenuOpenId(null);
    setConfirmRequest({
      title: isActive ? 'Suspendre cette vitrine ?' : 'Réactiver cette vitrine ?',
      message: isActive
        ? `${store.name} ne sera plus accessible publiquement jusqu'à réactivation.`
        : `${store.name} redeviendra accessible publiquement.`,
      confirmLabel: isActive ? 'Suspendre' : 'Réactiver',
      tone: isActive ? 'red' : 'green',
      onConfirm: () => void handleToggleStatus(store),
    });
  };

  const requestResetPin = (store: Store) => {
    setMenuOpenId(null);
    setConfirmRequest({
      title: 'Générer un nouveau PIN ?',
      message: `L'ancien PIN de ${store.name} ne fonctionnera plus et le nouveau s'affichera une seule fois. Vérifiez que la demande vient bien du numéro enregistré (${store.whatsapp_number}) et transmettez le PIN à ce numéro uniquement.`,
      confirmLabel: 'Générer le PIN',
      tone: 'red',
      onConfirm: () => void handleResetPin(store),
    });
  };

  const requestDeleteStore = (store: Store) => {
    setMenuOpenId(null);
    setDeleteTarget(store);
    setDeleteConfirmText('');
  };

  const openStoreDetail = async (store: Store) => {
    setMenuOpenId(null);
    setDetailTarget(store);
    setDetailData(null);
    setIsDetailLoading(true);
    try {
      const result = await dbService.getAdminStoreDetail(store.id);
      if (result.success && result.detail) {
        setDetailData(result.detail);
      } else {
        toast.error(result.error ?? 'Impossible de charger la boutique');
      }
    } finally {
      setIsDetailLoading(false);
    }
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'),
    );
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      setMenuOpenId(null);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  };

  const handleDeleteStore = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    if (deleteConfirmText.trim() !== target.slug) {
      toast.error(`Saisissez « ${target.slug} » pour confirmer`);
      return;
    }
    setIsDeleting(true);
    try {
      const result = await dbService.deleteStoreAsAdmin(target.id);
      if (result.success) {
        setStores((current) => current.filter((item) => item.id !== target.id));
        setDeleteTarget(null);
        setDeleteConfirmText('');
        await loadAnalytics();
        toast.success(`${target.name} supprimée définitivement`);
        if ((result.referralDue ?? 0) > 0) {
          toast.warning(`Commission parrain conservée : ${formatFCFA(result.referralDue ?? 0)} due`);
        }
      } else {
        toast.error(result.error ?? 'Erreur de suppression');
        if (!dbService.isAdminAuthenticated()) setIsAuthenticated(false);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const openQuotaDialog = (store: Store) => {
    setMenuOpenId(null);
    setQuotaTarget(store);
    setQuotaValue(String(store.max_products || PLANS.decouverte.maxProducts));
  };

  const submitQuota = (event: React.FormEvent) => {
    event.preventDefault();
    if (!quotaTarget) return;
    const newQuota = parseInt(quotaValue.trim(), 10);
    if (Number.isNaN(newQuota) || newQuota < 1 || newQuota > PLANS.premium.maxProducts) {
      toast.error(`Veuillez entrer un nombre valide entre 1 et ${PLANS.premium.maxProducts} articles`);
      return;
    }
    const target = quotaTarget;
    setQuotaTarget(null);
    void handleUpdateQuota(target, newQuota);
  };

  const filteredStores = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const priority: Record<StoreStatus, number> = { expired: 0, active: 1, suspended: 2 };
    const planOf = (store: Store) => store.plan ?? planFromQuota(store.max_products);
    return stores
      .filter((store) => {
        const days = daysUntil(store.expires_at);
        const matchesStatus =
          statusFilter === 'all' ||
          (statusFilter === 'suspended' && !store.is_active) ||
          (statusFilter === 'expiring' && Boolean(store.is_active) && days < 30) ||
          (statusFilter === 'active' && Boolean(store.is_active) && days >= 30);
        if (!matchesStatus) return false;
        if (planFilter !== 'all' && planOf(store) !== planFilter) return false;
        const hasReferral = Boolean(store.referral_code || store.referral_partner_name);
        if (referralFilter === 'referred' && !hasReferral) return false;
        if (referralFilter === 'credit-due' && !(Number(store.referral_credit_due) > 0)) return false;
        if (!query) return true;
        return (
          store.name.toLowerCase().includes(query) ||
          store.city.toLowerCase().includes(query) ||
          store.slug.toLowerCase().includes(query) ||
          (store.whatsapp_number ?? '').includes(query) ||
          (store.referral_code ?? '').toLowerCase().includes(query) ||
          (store.referral_partner_name ?? '').toLowerCase().includes(query)
        );
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'recent':
            return storeCreatedAt(b) - storeCreatedAt(a);
          case 'oldest':
            return storeCreatedAt(a) - storeCreatedAt(b);
          case 'expiry':
            return new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime();
          case 'name':
            return a.name.localeCompare(b.name, 'fr');
          case 'plan': {
            const order: Record<PlanId, number> = { premium: 0, pro: 1, decouverte: 2 };
            return order[planOf(a)] - order[planOf(b)] || a.name.localeCompare(b.name, 'fr');
          }
          default: {
            const statusDiff = priority[getStoreStatus(a)] - priority[getStoreStatus(b)];
            if (statusDiff !== 0) return statusDiff;
            return new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime();
          }
        }
      });
  }, [searchQuery, statusFilter, planFilter, referralFilter, sortBy, stores]);

  const pageCount = Math.max(1, Math.ceil(filteredStores.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pagedStores = filteredStores.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, statusFilter, planFilter, referralFilter, sortBy]);

  const enRegleCount = stores.filter((store) => Boolean(store.is_active) && daysUntil(store.expires_at) >= 30).length;
  const aEcheanceCount = stores.filter((store) => Boolean(store.is_active) && daysUntil(store.expires_at) < 30).length;
  const suspenduesCount = stores.filter((store) => !store.is_active).length;
  const recordedRevenue = stores.reduce((total, store) => total + (Number(store.price_paid) || 0), 0);
  const outstandingRevenue = stores.reduce((total, store) => total + (Number(store.amount_due) || 0), 0);
  const hasActiveFilter =
    statusFilter !== 'all' ||
    planFilter !== 'all' ||
    referralFilter !== 'all' ||
    sortBy !== 'status' ||
    searchQuery.trim().length > 0;

  const segments: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'active', label: 'En règle', count: enRegleCount },
    { key: 'expiring', label: 'À échéance', count: aEcheanceCount },
    { key: 'suspended', label: 'Suspendues', count: suspenduesCount },
  ];

  const planCounts: { key: PlanId; label: string; count: number; dot: string; bar: string }[] = [
    { key: 'decouverte', label: 'Découverte', count: analytics.totals.storesFree, dot: 'bg-plan-decouverte', bar: 'bg-plan-decouverte' },
    { key: 'pro', label: 'Pro', count: analytics.totals.storesPro, dot: 'bg-plan-pro', bar: 'bg-plan-pro' },
    { key: 'premium', label: 'Premium', count: analytics.totals.storesPremium, dot: 'bg-plan-premium', bar: 'bg-plan-premium' },
  ];
  const planTotal = planCounts.reduce((total, plan) => total + plan.count, 0);
  const sumDaily = (key: 'landingOpens' | 'storeCreated' | 'whatsappClicks') =>
    analytics.daily.reduce((total, day) => total + day[key], 0);
  const kpis = [
    {
      label: 'Liens ouverts',
      value: sumDaily('landingOpens'),
      series: analytics.daily.map((day) => day.landingOpens),
      tone: 'green' as const,
    },
    {
      label: 'Inscriptions',
      value: sumDaily('storeCreated'),
      series: analytics.daily.map((day) => day.storeCreated),
      tone: 'brass' as const,
    },
    {
      label: 'Clics WhatsApp',
      value: sumDaily('whatsappClicks'),
      series: analytics.daily.map((day) => day.whatsappClicks),
      tone: 'green' as const,
    },
  ];
  const referredCount = stores.filter((store) => Boolean(store.referral_code || store.referral_partner_name)).length;
  const creditDueCount = stores.filter((store) => Number(store.referral_credit_due) > 0).length;
  const planStoreCount = (plan: PlanId) =>
    stores.filter((store) => (store.plan ?? planFromQuota(store.max_products)) === plan).length;
  const chipClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ring-1 ring-inset transition-colors cursor-pointer ${FOCUS} ${
      active
        ? 'bg-ledger-ink text-ledger-surface ring-ledger-ink'
        : 'bg-ledger-surface text-ledger-muted ring-ledger-line hover:text-ledger-ink hover:ring-ledger-muted/40'
    }`;
  const chipCountClass = (active: boolean) =>
    `tabular-nums ${active ? 'text-ledger-surface/70' : 'text-ledger-muted/70'}`;
  const referralTotal = analytics.totals.referralDue + analytics.totals.referralPaid;
  const referralShare = (amount: number) =>
    referralTotal > 0 ? `${Math.round((amount / referralTotal) * 100)}%` : '0%';

  if (!isAuthenticated) {
    return (
      <div className="ledger-grid flex-1 min-h-[calc(100vh-3.5rem)] bg-ledger-paper font-ledger text-ledger-ink flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md">
          <button
            onClick={onBackToHome}
            className={`inline-flex items-center gap-1.5 text-sm text-ledger-muted hover:text-ledger-ink transition-colors mb-6 cursor-pointer ${FOCUS}`}
          >
            <ArrowLeft className="w-4 h-4" />
            Retour à l'accueil
          </button>

          <div className="overflow-hidden rounded-2xl bg-ledger-surface shadow-card">
            <div className="border-b border-ledger-line px-6 py-6">
              <div className="flex items-center gap-2 text-ledger-green">
                <ShieldCheck className="w-5 h-5" />
                <span className="text-sm font-medium">Administration</span>
              </div>
              <h1 className="font-registry font-semibold text-3xl tracking-tight mt-3">
                Registre des boutiques
              </h1>
              <p className="text-sm text-ledger-muted mt-1.5 leading-relaxed">
                Espace d'administration VitrineExpress. Saisissez la clé configurée sur le serveur
                pour gérer les boutiques et les échéances.
              </p>
            </div>

            <form onSubmit={handleLogin} className="px-6 py-6 space-y-4">
              <div>
                <label htmlFor="admin-key" className={LABEL}>
                  Clé administrateur
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-ledger-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-key"
                    type={showAdminKey ? 'text' : 'password'}
                    value={adminKeyInput}
                    onChange={(event) => setAdminKeyInput(event.target.value)}
                    placeholder="Saisir la clé"
                    autoComplete="current-password"
                    autoFocus
                    className={`${FIELD} pl-10 pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminKey((visible) => !visible)}
                    className={`absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-md text-ledger-muted hover:text-ledger-ink hover:bg-ledger-paper cursor-pointer ${FOCUS}`}
                    aria-label={showAdminKey ? 'Masquer la clé' : 'Afficher la clé'}
                  >
                    {showAdminKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  id="remember-admin"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="w-4 h-4 rounded border-ledger-line text-ledger-green focus:ring-ledger-green/40 accent-ledger-green cursor-pointer"
                />
                <label htmlFor="remember-admin" className="text-sm text-ledger-muted select-none cursor-pointer">
                  Rester connecté sur cet appareil
                </label>
              </div>

              {error && (
                <div className="px-3.5 py-2.5 rounded-md bg-ledger-red-soft border border-ledger-red/30 text-sm text-ledger-red leading-relaxed">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoggingIn || !adminKeyInput.trim()}
                className={`w-full inline-flex items-center justify-center gap-2 min-h-11 rounded-md bg-ledger-green text-ledger-surface text-sm font-semibold transition-colors hover:bg-ledger-green/90 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${FOCUS}`}
              >
                {isLoggingIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Vérification...
                  </>
                ) : (
                  'Déverrouiller le registre'
                )}
              </button>
            </form>
          </div>

          <p className="mt-4 text-xs text-ledger-muted text-center">
            Accès réservé à l'équipe VitrineExpress.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="ledger-grid flex-1 bg-ledger-paper font-ledger text-ledger-ink">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="flex items-center justify-between gap-3 text-sm text-ledger-muted">
          <button
            onClick={onBackToHome}
            className={`inline-flex items-center gap-1.5 hover:text-ledger-ink transition-colors cursor-pointer ${FOCUS}`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="whitespace-nowrap">Retour à l'accueil</span>
          </button>
          <div className="flex items-center gap-4">
            <span className="font-registry text-base text-ledger-ink whitespace-nowrap">{todayLabel()}</span>
            <button
              onClick={handleLogout}
              className={`inline-flex items-center gap-1.5 hover:text-ledger-ink transition-colors cursor-pointer ${FOCUS}`}
            >
              <LogOut className="w-4 h-4" />
              <span className="whitespace-nowrap">Verrouiller</span>
            </button>
          </div>
        </div>

        <header className="mt-4 pb-2">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="font-registry font-semibold text-3xl sm:text-4xl tracking-tight">
                Registre des boutiques
              </h1>
              <p className="text-sm text-ledger-muted mt-1.5 max-w-md leading-relaxed">
                Créez les vitrines, transmettez les accès et suivez les échéances.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setIsNotifModalOpen(true)}
                className={`inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-lg border border-ledger-line bg-ledger-surface text-sm font-medium text-ledger-ink transition-colors hover:bg-ledger-paper cursor-pointer ${FOCUS}`}
              >
                <Bell className="w-4 h-4 text-ledger-brass" />
                Diffuser une notification
              </button>
              <button
                onClick={() => setIsCreateOpen(true)}
                className={`inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-lg bg-ledger-green text-ledger-surface text-sm font-semibold transition-colors hover:bg-ledger-green/90 cursor-pointer ${FOCUS}`}
              >
                <Plus className="w-4 h-4" />
                Créer une boutique
              </button>
            </div>
          </div>
        </header>

        <section className="ledger-rise mt-5 overflow-hidden rounded-2xl bg-ledger-ink text-ledger-surface shadow-lift">
          <div className="flex flex-wrap items-end justify-between gap-3 px-5 pt-5">
            <div>
              <p className="text-xs text-ledger-surface/60">30 derniers jours</p>
              <h2 className="font-registry text-2xl leading-tight">Le registre en un regard</h2>
            </div>
            <span className="rounded-full bg-ledger-surface/10 px-3 py-1 text-xs text-ledger-surface/80">
              {analytics.totals.stores} boutique{analytics.totals.stores > 1 ? 's' : ''} au total
            </span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-px bg-ledger-surface/10 sm:grid-cols-4">
            {kpis.map((kpi) => (
              <div key={kpi.label} className="bg-ledger-ink px-5 py-4">
                <p className="text-xs text-ledger-surface/60">{kpi.label}</p>
                <p className="mt-1 font-registry text-3xl leading-none tabular-nums">{kpi.value}</p>
                <Sparkline
                  values={kpi.series}
                  tone={kpi.tone}
                  label={`${kpi.label} sur les 30 derniers jours`}
                  className="mt-3 h-8 w-full"
                />
              </div>
            ))}
            <div className="bg-ledger-ink px-5 py-4">
              <p className="text-xs text-ledger-surface/60">Boutiques</p>
              <p className="mt-1 font-registry text-3xl leading-none tabular-nums">{analytics.totals.stores}</p>
              <div className="mt-3 flex h-8 flex-col justify-center gap-1.5">
                {planCounts.map((plan) => (
                  <span key={plan.key} className="inline-flex items-center gap-1.5 text-xs text-ledger-surface/70">
                    <span className={`h-1.5 w-1.5 rounded-full ${plan.dot}`} />
                    {plan.label}
                    <span className="tabular-nums text-ledger-surface">{plan.count}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <section className="ledger-rise rounded-2xl bg-ledger-surface p-5 shadow-card">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-registry text-lg text-ledger-ink">Formules</h2>
              <span className="text-xs text-ledger-muted">{planTotal} boutique{planTotal > 1 ? 's' : ''}</span>
            </div>
            <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-ledger-line/60">
              {planCounts.map((plan) => (
                <div
                  key={plan.key}
                  className={plan.bar}
                  style={{ width: planTotal > 0 ? `${(plan.count / planTotal) * 100}%` : '0%' }}
                  title={`${plan.label} : ${plan.count}`}
                />
              ))}
            </div>
            <ul className="mt-3 grid grid-cols-3 gap-2">
              {planCounts.map((plan) => (
                <li key={plan.key} className="min-w-0">
                  <span className="flex items-center gap-1.5 text-xs text-ledger-muted">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${plan.dot}`} />
                    <span className="truncate">{plan.label}</span>
                  </span>
                  <span className="mt-0.5 block font-registry text-xl leading-none tabular-nums text-ledger-ink">{plan.count}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="ledger-rise rounded-2xl bg-ledger-surface p-5 shadow-card" style={{ animationDelay: '80ms' }}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-registry text-lg text-ledger-ink">Parrainage</h2>
              <span className="text-xs text-ledger-muted">{analytics.totals.referredStores} parrainée{analytics.totals.referredStores > 1 ? 's' : ''}</span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-ledger-muted">À verser</p>
                <p className={`mt-1 font-registry text-2xl leading-none tabular-nums ${analytics.totals.referralDue > 0 ? 'text-ledger-red' : 'text-ledger-ink'}`}>
                  {analytics.totals.referralDue > 0 ? formatFCFA(analytics.totals.referralDue) : '—'}
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ledger-line/60">
                  <div className="h-full rounded-full bg-ledger-red" style={{ width: referralShare(analytics.totals.referralDue) }} />
                </div>
              </div>
              <div>
                <p className="text-xs text-ledger-muted">Versées</p>
                <p className="mt-1 font-registry text-2xl leading-none tabular-nums text-ledger-green">
                  {analytics.totals.referralPaid > 0 ? formatFCFA(analytics.totals.referralPaid) : '—'}
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ledger-line/60">
                  <div className="h-full rounded-full bg-plan-premium" style={{ width: referralShare(analytics.totals.referralPaid) }} />
                </div>
              </div>
            </div>
            {analytics.recentStores[0] && (
              <p className="mt-4 inline-flex items-center gap-1.5 text-xs text-ledger-muted">
                <CalendarDays className="w-3.5 h-3.5" />
                Dernière inscription :
                <span className="font-medium text-ledger-ink">{analytics.recentStores[0].name}</span>
              </p>
            )}
          </section>
        </div>

        <section className="ledger-rise mt-4 rounded-2xl bg-ledger-surface p-5 shadow-card">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-registry text-lg text-ledger-ink">Erreurs récentes</h2>
            <span className="text-xs text-ledger-muted">
              {errorSummary
                ? `${errorSummary.totals.last24h} sur 24 h · ${errorSummary.totals.total} au total`
                : '…'}
            </span>
          </div>
          {errorSummary && errorSummary.errors.length > 0 ? (
            <ul className="mt-3 divide-y divide-ledger-line/70">
              {errorSummary.errors.slice(0, 6).map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-xs">
                  <span className={`shrink-0 rounded-full px-2 py-0.5 font-medium ${entry.source === 'server' ? 'bg-ledger-red-soft text-ledger-red' : 'bg-ledger-brass-soft text-ledger-brass'}`}>
                    {entry.source === 'server' ? 'serveur' : 'client'}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-ledger-mono text-ledger-ink" title={entry.stack ?? entry.message}>
                    {entry.message}
                  </span>
                  <span className="shrink-0 tabular-nums text-ledger-muted">{entry.created_at}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ledger-muted">Aucune erreur enregistrée.</p>
          )}
        </section>

        <div className="mt-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setStatusFilter('all')}
              aria-pressed={statusFilter === 'all'}
              className={chipClass(statusFilter === 'all')}
            >
              Toutes
              <span className={chipCountClass(statusFilter === 'all')}>{stores.length}</span>
            </button>
            {segments.map((segment) => {
              const isActive = statusFilter === segment.key;
              return (
                <button
                  key={segment.key}
                  onClick={() => setStatusFilter((current) => current === segment.key ? 'all' : segment.key)}
                  aria-pressed={isActive}
                  className={chipClass(isActive)}
                >
                  {segment.label}
                  <span className={chipCountClass(isActive)}>{segment.count}</span>
                </button>
              );
            })}
            <span className="mx-1 h-5 w-px bg-ledger-line" aria-hidden="true" />
            <button
              onClick={() => setPlanFilter('all')}
              aria-pressed={planFilter === 'all'}
              className={chipClass(planFilter === 'all')}
            >
              Toutes formules
            </button>
            {PLAN_IDS.map((planId) => {
              const isActive = planFilter === planId;
              return (
                <button
                  key={planId}
                  onClick={() => setPlanFilter((current) => current === planId ? 'all' : planId)}
                  aria-pressed={isActive}
                  className={chipClass(isActive)}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${PLAN_DOT[planId]}`} aria-hidden="true" />
                  {PLANS[planId].label}
                  <span className={chipCountClass(isActive)}>{planStoreCount(planId)}</span>
                </button>
              );
            })}
            <span className="mx-1 h-5 w-px bg-ledger-line" aria-hidden="true" />
            <button
              onClick={() => setReferralFilter((current) => current === 'referred' ? 'all' : 'referred')}
              aria-pressed={referralFilter === 'referred'}
              className={chipClass(referralFilter === 'referred')}
            >
              <Gift className="h-3.5 w-3.5" aria-hidden="true" />
              Parrainées
              <span className={chipCountClass(referralFilter === 'referred')}>{referredCount}</span>
            </button>
            <button
              onClick={() => setReferralFilter((current) => current === 'credit-due' ? 'all' : 'credit-due')}
              aria-pressed={referralFilter === 'credit-due'}
              className={chipClass(referralFilter === 'credit-due')}
            >
              Commission due
              <span className={chipCountClass(referralFilter === 'credit-due')}>{creditDueCount}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:max-w-xs">
              <Search className="w-4 h-4 text-ledger-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Nom, téléphone, clé, ville..."
                className="w-full min-h-10 rounded-full border border-ledger-line bg-ledger-surface pl-9 pr-3 text-sm text-ledger-ink outline-none transition-colors focus:border-ledger-green focus:ring-2 focus:ring-ledger-green/15"
              />
            </div>
            <select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as SortOption)}
              aria-label="Trier les boutiques"
              className="min-h-10 rounded-full border border-ledger-line bg-ledger-surface px-3 text-xs text-ledger-ink outline-none transition-colors focus:border-ledger-green focus:ring-2 focus:ring-ledger-green/15 cursor-pointer"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            {hasActiveFilter && (
              <button
                onClick={() => {
                  setStatusFilter('all');
                  setPlanFilter('all');
                  setReferralFilter('all');
                  setSortBy('status');
                  setSearchQuery('');
                }}
                className={`min-h-10 px-3 text-xs text-ledger-muted hover:text-ledger-ink transition-colors cursor-pointer ${FOCUS}`}
              >
                Effacer
              </button>
            )}
            <button
              onClick={() => void loadStores()}
              disabled={isLoading}
              className={`h-10 w-10 inline-flex items-center justify-center rounded-full border border-ledger-line bg-ledger-surface text-ledger-muted hover:text-ledger-ink hover:bg-ledger-paper transition-colors disabled:opacity-50 cursor-pointer ${FOCUS}`}
              title="Rafraîchir"
              aria-label="Rafraîchir la liste"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ledger-muted">
              <span>{filteredStores.length} affichée{filteredStores.length > 1 ? 's' : ''}</span>
              <span className="inline-flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-ledger-brass" />
                Encaissé
                <span className="text-ledger-ink font-medium tabular-nums">
                  {recordedRevenue > 0 ? formatFCFA(recordedRevenue) : '—'}
                </span>
              </span>
              {outstandingRevenue > 0 && (
                <span className="inline-flex items-center gap-1.5 text-ledger-red">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Reste dû
                  <span className="font-medium tabular-nums">{formatFCFA(outstandingRevenue)}</span>
                </span>
              )}
            </span>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-start justify-between gap-3 p-4 rounded-md bg-ledger-red-soft border border-ledger-red/30">
            <div className="flex items-start gap-2.5 text-sm text-ledger-red">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            <button
              onClick={() => void loadStores()}
              className={`text-sm font-semibold text-ledger-red hover:opacity-80 underline underline-offset-2 cursor-pointer shrink-0 ${FOCUS}`}
            >
              Réessayer
            </button>
          </div>
        )}

        <div className="mt-4 space-y-3">
          {isLoading && stores.length === 0 ? (
            <div className="rounded-2xl bg-ledger-surface p-12 shadow-card flex flex-col items-center justify-center">
              <div className="w-7 h-7 border-2 border-ledger-line border-t-ledger-green rounded-full animate-spin mb-3" />
              <span className="text-sm text-ledger-muted">Chargement du registre...</span>
            </div>
          ) : filteredStores.length === 0 ? (
            <div className="rounded-2xl bg-ledger-surface p-12 shadow-card flex flex-col items-center justify-center text-center">
              <div className="w-12 h-12 rounded-2xl bg-ledger-paper text-ledger-muted flex items-center justify-center mb-3">
                <StoreIcon className="w-5 h-5" />
              </div>
              <p className="font-registry text-lg text-ledger-ink">
                {stores.length === 0 ? 'Aucune boutique au registre' : 'Aucun résultat'}
              </p>
              <p className="text-sm text-ledger-muted mt-1 max-w-xs leading-relaxed">
                {stores.length === 0
                  ? 'Créez la première vitrine pour démarrer votre activité.'
                  : 'Modifiez la recherche ou retirez un filtre.'}
              </p>
            </div>
          ) : (
            filteredStores.map((store, index) => {
              const status = getStoreStatus(store);
              const days = daysUntil(store.expires_at);
              const currentProducts = store.current_products_count ?? 0;
              const isBusy = actionId === store.id;
              const isMenuOpen = menuOpenId === store.id;
              const canPreview = Boolean(store.is_active) && days > 0;
              const plan = store.plan ?? planFromQuota(store.max_products);
              const expiryTone = days <= 0 ? '#A33A2C' : days < 30 ? '#D98E24' : '#0E9F6E';
              const quotaRatio = store.max_products > 0 ? currentProducts / store.max_products : 0;
              const quotaTone = currentProducts >= store.max_products ? '#A33A2C' : quotaRatio >= 0.8 ? '#D98E24' : '#0E9F6E';

              return (
                <article
                  key={store.id}
                  className={`ledger-rise relative rounded-2xl bg-ledger-surface p-4 shadow-card transition-shadow hover:shadow-lift ${isMenuOpen ? 'z-30' : ''}`}
                  style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
                >
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div className={`h-12 w-12 shrink-0 overflow-hidden rounded-xl flex items-center justify-center ${PLAN_MONOGRAM[plan]}`}>
                        {store.logo_url ? (
                          <img src={store.logo_url} alt={store.name} className="h-full w-full object-cover" />
                        ) : (
                          <span className="font-registry font-semibold text-lg">{store.name.charAt(0).toUpperCase()}</span>
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h2 className="font-registry text-lg leading-tight text-ledger-ink truncate">{store.name}</h2>
                          <span className="font-ledger-mono text-xs text-ledger-muted">#{shortSerial(store)}</span>
                          <PlanBadge plan={plan} />
                          <StatusPill status={status} />
                        </div>
                        <div className="mt-1 flex items-center gap-1 text-xs text-ledger-muted">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{store.city}{store.quarter ? `, ${store.quarter}` : ''}</span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          {(store.referral_code || store.referral_partner_name) && (
                            <span className="inline-flex flex-wrap items-center gap-1.5 text-ledger-muted">
                              <Gift className="w-3.5 h-3.5 shrink-0 text-ledger-brass" />
                              <span className="font-ledger-mono text-ledger-ink">{store.referral_code ?? 'CODE'}</span>
                              {store.referral_partner_name && <span>· {store.referral_partner_name}</span>}
                              {Number(store.referral_credit_due) > 0 ? (
                                <span className="font-medium text-ledger-red">· {formatFCFA(Number(store.referral_credit_due))} à verser</span>
                              ) : store.referral_credit_status === 'paid' ? (
                                <span className="font-medium text-ledger-green">· commission versée</span>
                              ) : null}
                            </span>
                          )}
                          {Number(store.amount_due) > 0 && (
                            <span className="font-medium text-ledger-red">{formatFCFA(Number(store.amount_due))} dû</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-5 lg:shrink-0">
                      <div className="flex flex-col items-center gap-1">
                        <RingMeter
                          value={Math.max(0, Math.min(days, 365))}
                          max={365}
                          tone={expiryTone}
                          label={days > 0 ? `${days} jours restants` : 'Abonnement échu'}
                          center={days > 0 ? `${days}j` : '0'}
                        />
                        <span className="text-xs text-ledger-muted">échéance</span>
                        <span className="font-ledger-mono text-xs tabular-nums text-ledger-ink">{formatDate(store.expires_at)}</span>
                      </div>
                      <div className="flex flex-col items-center gap-1">
                        <RingMeter
                          value={currentProducts}
                          max={store.max_products}
                          tone={quotaTone}
                          label={`${currentProducts} articles sur ${store.max_products}`}
                          center={currentProducts}
                        />
                        <span className="text-xs text-ledger-muted">quota</span>
                        <span className="font-ledger-mono text-xs tabular-nums text-ledger-ink">/ {store.max_products}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 lg:justify-end">
                      <button
                        onClick={() => openRenewDialog(store)}
                        disabled={isBusy}
                        className={`inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 rounded-full border border-ledger-line bg-ledger-surface text-ledger-ink text-sm font-medium transition-colors hover:bg-ledger-paper disabled:opacity-50 cursor-pointer ${FOCUS}`}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                        Renouveler
                      </button>

                      <div className="relative">
                        <button
                          onClick={() => setMenuOpenId(isMenuOpen ? null : store.id)}
                          onKeyDown={(event) => {
                            if (event.key === 'ArrowDown') {
                              event.preventDefault();
                              setMenuOpenId(store.id);
                              requestAnimationFrame(() => {
                                document
                                  .querySelector<HTMLElement>(`[data-menu="${store.id}"] [role="menuitem"]:not([disabled])`)
                                  ?.focus();
                              });
                            } else if (event.key === 'Escape') {
                              setMenuOpenId(null);
                            }
                          }}
                          aria-haspopup="menu"
                          aria-expanded={isMenuOpen}
                          aria-label={`Autres actions pour ${store.name}`}
                          className={`h-10 w-10 inline-flex items-center justify-center rounded-full border border-ledger-line text-ledger-muted hover:text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>

                        {isMenuOpen && (
                          <>
                            <div className="fixed inset-0 z-30" onClick={() => setMenuOpenId(null)} />
                            <div
                              role="menu"
                              data-menu={store.id}
                              onKeyDown={handleMenuKeyDown}
                              className="absolute top-full mt-1 z-40 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-ledger-line bg-ledger-surface py-1.5 shadow-lift left-1/2 -translate-x-1/2 sm:left-auto sm:right-0 sm:translate-x-0"
                            >
                              <p className="px-3 pt-1.5 pb-1 text-xs font-medium text-ledger-muted/80">Gérer</p>
                              <button
                                role="menuitem"
                                onClick={() => void openStoreDetail(store)}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 min-h-10 text-sm text-left text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                              >
                                <Info className="w-4 h-4 text-ledger-muted" />
                                Voir les détails
                              </button>
                              <button
                                role="menuitem"
                                onClick={() => {
                                  setMenuOpenId(null);
                                  onSelectStore(store);
                                }}
                                disabled={!canPreview}
                                title={!canPreview ? "Voir la vitrine nécessite une boutique active et en cours de validité" : "Voir la vitrine"}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 min-h-10 text-sm text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${Boolean(canPreview) ? 'text-ledger-ink hover:bg-ledger-paper' : 'text-ledger-muted'} ${FOCUS}`}
                              >
                                <StoreIcon className="w-4 h-4 text-ledger-muted" />
                                Voir la vitrine
                              </button>
                              <button
                                role="menuitem"
                                onClick={() => {
                                  setMenuOpenId(null);
                                  void copyText(buildOnboardingMessage(store), 'Message d’accueil copié');
                                }}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 min-h-10 text-sm text-left text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                                title="Copier le lien et la clé (le PIN n'est plus réaffiché)"
                              >
                                <MessageSquare className="w-4 h-4 text-ledger-green" />
                                Copier les accès
                              </button>
                              <button
                                role="menuitem"
                                onClick={() => {
                                  setMenuOpenId(null);
                                  setPdfTarget(store);
                                }}
                                disabled={!store.license_key}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 min-h-10 text-sm text-left text-ledger-ink hover:bg-ledger-paper transition-colors disabled:opacity-50 cursor-pointer ${FOCUS}`}
                              >
                                <FileDown className="w-4 h-4 text-ledger-muted" />
                                Fiche d'accès PDF
                              </button>
                              <button
                                role="menuitem"
                                onClick={() => openQuotaDialog(store)}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 min-h-10 text-sm text-left text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                              >
                                <Package className="w-4 h-4 text-ledger-muted" />
                                Modifier le quota
                              </button>
                              <button
                                role="menuitem"
                                onClick={() => requestResetPin(store)}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 min-h-10 text-sm text-left text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                              >
                                <KeyRound className="w-4 h-4 text-ledger-muted" />
                                Générer un nouveau PIN
                              </button>
                              <div className="my-1 border-t border-ledger-line" />
                              <p className="px-3 pt-1.5 pb-1 text-xs font-medium text-ledger-muted/80">Statut</p>
                              <button
                                role="menuitem"
                                onClick={() => requestToggleStatus(store)}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 min-h-10 text-sm text-left transition-colors cursor-pointer hover:bg-ledger-paper ${Boolean(store.is_active) ? 'text-ledger-red' : 'text-ledger-green'} ${FOCUS}`}
                              >
                                {Boolean(store.is_active) ? (
                                  <AlertTriangle className="w-4 h-4" />
                                ) : (
                                  <CheckCircle2 className="w-4 h-4" />
                                )}
                                {Boolean(store.is_active) ? 'Suspendre la vitrine' : 'Réactiver la vitrine'}
                              </button>
                              <div className="my-1 border-t border-ledger-line" />
                              <button
                                role="menuitem"
                                onClick={() => requestDeleteStore(store)}
                                className={`w-full flex items-center gap-2.5 px-3 py-2.5 min-h-10 text-sm text-left text-ledger-red hover:bg-ledger-red-soft/50 transition-colors cursor-pointer ${FOCUS}`}
                              >
                                <Trash2 className="w-4 h-4" />
                                Supprimer la boutique
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {filteredStores.length > PAGE_SIZE && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-ledger-muted">
            <span className="tabular-nums">
              {(currentPage - 1) * PAGE_SIZE + 1}–{Math.min(currentPage * PAGE_SIZE, filteredStores.length)} sur {filteredStores.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPage(Math.max(1, currentPage - 1))}
                disabled={currentPage <= 1}
                className={`inline-flex items-center gap-1 min-h-9 px-3 rounded-full border border-ledger-line bg-ledger-surface disabled:opacity-40 disabled:cursor-not-allowed hover:text-ledger-ink transition-colors cursor-pointer ${FOCUS}`}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Précédent
              </button>
              <span className="px-1 tabular-nums">{currentPage} / {pageCount}</span>
              <button
                onClick={() => setPage(Math.min(pageCount, currentPage + 1))}
                disabled={currentPage >= pageCount}
                className={`inline-flex items-center gap-1 min-h-9 px-3 rounded-full border border-ledger-line bg-ledger-surface disabled:opacity-40 disabled:cursor-not-allowed hover:text-ledger-ink transition-colors cursor-pointer ${FOCUS}`}
              >
                Suivant
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {detailTarget && (() => {
        const store = detailData?.store ?? detailTarget;
        const plan = store.plan ?? planFromQuota(store.max_products);
        const days = daysUntil(store.expires_at);
        return (
          <div className="fixed inset-0 z-50 flex sm:justify-end">
            <div
              className="absolute inset-0 bg-ledger-ink/40 dark:bg-black/50 backdrop-blur-[1px]"
              onClick={() => setDetailTarget(null)}
            />
            <aside ref={detailDrawerRef} className="relative flex h-full w-full flex-col border-l border-ledger-line bg-ledger-surface shadow-lift sm:max-w-md sm:rounded-l-2xl">
              <header className="flex items-start justify-between gap-3 border-b border-ledger-line px-5 py-4">
                <div className="min-w-0">
                  <p className="text-xs text-ledger-muted">Fiche boutique</p>
                  <h2 className="mt-0.5 truncate font-registry text-xl font-semibold text-ledger-ink">{store.name}</h2>
                  <p className="mt-0.5 text-xs text-ledger-muted">
                    {store.city}{store.quarter ? `, ${store.quarter}` : ''} · inscrite le {shortDateTime(store.created_at)}
                  </p>
                </div>
                <button
                  onClick={() => setDetailTarget(null)}
                  className={`h-9 w-9 shrink-0 inline-flex items-center justify-center rounded-md text-ledger-muted hover:text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                  aria-label="Fermer"
                >
                  <X className="w-5 h-5" />
                </button>
              </header>

              <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
                {isDetailLoading || !detailData ? (
                  <div className="flex flex-col items-center justify-center py-16 text-sm text-ledger-muted">
                    <Loader2 className="mb-3 h-6 w-6 animate-spin text-ledger-green" />
                    Chargement de la fiche...
                  </div>
                ) : (
                  <>
                    <section>
                      <div className="flex flex-wrap items-center gap-2">
                        <PlanBadge plan={plan} />
                        <StatusPill status={getStoreStatus(store)} />
                        {Number(store.amount_due) > 0 && (
                          <span className="text-xs font-medium text-ledger-red">{formatFCFA(Number(store.amount_due))} dû</span>
                        )}
                      </div>
                      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                        <div>
                          <dt className="text-ledger-muted">Quota</dt>
                          <dd className="mt-0.5 font-ledger-mono text-sm text-ledger-ink">{store.current_products_count ?? 0} / {store.max_products}</dd>
                        </div>
                        <div>
                          <dt className="text-ledger-muted">Échéance</dt>
                          <dd className={`mt-0.5 font-ledger-mono text-sm ${days <= 0 ? 'text-ledger-red' : 'text-ledger-ink'}`}>
                            {formatDate(store.expires_at)} {days > 0 ? `(${days} j)` : '(échu)'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-ledger-muted">WhatsApp</dt>
                          <dd className="mt-0.5 font-ledger-mono text-sm text-ledger-ink">{store.whatsapp_number}</dd>
                        </div>
                        <div>
                          <dt className="text-ledger-muted">Vitrine</dt>
                          <dd className="mt-0.5 truncate font-ledger-mono text-sm text-ledger-ink">/boutique/{store.slug}</dd>
                        </div>
                        <div>
                          <dt className="text-ledger-muted">Encaissé</dt>
                          <dd className="mt-0.5 font-ledger-mono text-sm text-ledger-ink">{formatFCFA(Number(store.price_paid) || 0)}</dd>
                        </div>
                        <div>
                          <dt className="text-ledger-muted">Parrain</dt>
                          <dd className="mt-0.5 text-sm text-ledger-ink">
                            {store.referral_code ? `${store.referral_code} · ${store.referral_partner_name ?? 'partenaire'}` : '—'}
                          </dd>
                        </div>
                      </dl>
                    </section>

                    <section>
                      <h3 className="flex items-center gap-2 text-xs font-medium text-ledger-muted">
                        <Gift className="h-3.5 w-3.5 text-ledger-brass" />
                        Commissions parrain
                      </h3>
                      {detailData.credits.length === 0 ? (
                        <p className="mt-2 text-xs text-ledger-muted">Aucune commission.</p>
                      ) : (
                        <ul className="mt-2 divide-y divide-ledger-line/70">
                          {detailData.credits.map((credit) => (
                            <li key={credit.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-2 text-xs">
                              <span className="font-ledger-mono text-ledger-ink">{credit.code ?? credit.code_id ?? 'Code'}</span>
                              <span className="tabular-nums text-ledger-ink">{formatFCFA(Number(credit.amount) || 0)}</span>
                              <span className={`rounded-full px-1.5 py-0.5 font-medium ${credit.status === 'paid' ? 'bg-ledger-green-soft text-ledger-green' : credit.status === 'due' ? 'bg-ledger-red-soft text-ledger-red' : 'bg-ledger-paper text-ledger-muted'}`}>
                                {credit.status === 'paid' ? 'versée' : credit.status === 'due' ? 'due' : 'annulée'}
                              </span>
                              <span className="ml-auto text-ledger-muted">{shortDateTime(credit.created_at)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    <section>
                      <h3 className="flex items-center gap-2 text-xs font-medium text-ledger-muted">
                        <Coins className="h-3.5 w-3.5 text-ledger-brass" />
                        Paiements de licence
                      </h3>
                      {detailData.payments.length === 0 ? (
                        <p className="mt-2 text-xs text-ledger-muted">Aucun paiement enregistré.</p>
                      ) : (
                        <ul className="mt-2 divide-y divide-ledger-line/70">
                          {detailData.payments.map((payment) => (
                            <li key={payment.id} className="py-2 text-xs">
                              <div className="flex flex-wrap items-baseline gap-x-2">
                                <span className="font-medium text-ledger-ink">{planLabel(payment.plan as PlanId)}</span>
                                <span className="tabular-nums text-ledger-ink">{formatFCFA(Number(payment.amount) || 0)}</span>
                                <span className={`rounded-full px-1.5 py-0.5 font-medium ${payment.status === 'paid' ? 'bg-ledger-green-soft text-ledger-green' : payment.status === 'due' ? 'bg-ledger-red-soft text-ledger-red' : 'bg-ledger-paper text-ledger-muted'}`}>
                                  {payment.status}
                                </span>
                                <span className="ml-auto text-ledger-muted">{shortDateTime(payment.created_at)}</span>
                              </div>
                              {payment.note && <p className="mt-1 line-clamp-2 text-ledger-muted">{payment.note}</p>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    <section>
                      <h3 className="flex items-center gap-2 text-xs font-medium text-ledger-muted">
                        <CreditCard className="h-3.5 w-3.5 text-ledger-green" />
                        Transactions en ligne
                      </h3>
                      {detailData.transactions.length === 0 ? (
                        <p className="mt-2 text-xs text-ledger-muted">Aucune transaction en ligne.</p>
                      ) : (
                        <ul className="mt-2 divide-y divide-ledger-line/70">
                          {detailData.transactions.map((transaction) => (
                            <li key={transaction.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-2 text-xs">
                              <span className="font-medium text-ledger-ink">{planLabel(transaction.plan as PlanId)}</span>
                              <span className="tabular-nums text-ledger-ink">{formatFCFA(Number(transaction.amount) || 0)}</span>
                              <span className={`rounded-full px-1.5 py-0.5 font-medium ${transaction.status === 'paid' ? 'bg-ledger-green-soft text-ledger-green' : transaction.status === 'pending' ? 'bg-ledger-brass-soft text-ledger-brass' : 'bg-ledger-red-soft text-ledger-red'}`}>
                                {transaction.status}
                              </span>
                              <span className="ml-auto font-ledger-mono text-ledger-muted">{transaction.provider_reference ?? shortDateTime(transaction.created_at)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  </>
                )}
              </div>

              <footer className="border-t border-ledger-line px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => { setDetailTarget(null); openRenewDialog(store); }}
                    className={`inline-flex items-center gap-1.5 min-h-10 rounded-full border border-ledger-line px-3.5 text-sm font-medium text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Renouveler
                  </button>
                  <button
                    onClick={() => { setDetailTarget(null); setPdfTarget(store); }}
                    className={`inline-flex items-center gap-1.5 min-h-10 rounded-full border border-ledger-line px-3.5 text-sm font-medium text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Fiche PDF
                  </button>
                  <button
                    onClick={() => void copyText(buildOnboardingMessage(store), 'Message d’accueil copié')}
                    className={`inline-flex items-center gap-1.5 min-h-10 rounded-full border border-ledger-line px-3.5 text-sm font-medium text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Copier les accès
                  </button>
                </div>
              </footer>
            </aside>
          </div>
        );
      })()}

      {isCreateOpen && (
        <div className="fixed inset-0 z-50 flex sm:justify-end">
          <div className="absolute inset-0 bg-ledger-ink/40 dark:bg-black/50 backdrop-blur-[1px]" onClick={() => setIsCreateOpen(false)} />
          <div ref={createPanelRef} className="relative flex h-full w-full flex-col border-l border-ledger-line bg-ledger-surface shadow-lift sm:max-w-md sm:rounded-l-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-ledger-line px-5 py-4">
              <div>
                <h2 className="font-registry font-semibold text-xl text-ledger-ink">Créer une boutique</h2>
                <p className="text-xs text-ledger-muted mt-1">
                  Un abonnement annuel et une catégorie par défaut sont générés.
                </p>
              </div>
              <button
                onClick={() => setIsCreateOpen(false)}
                className={`h-9 w-9 inline-flex items-center justify-center rounded-md text-ledger-muted hover:text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateStore} className="flex flex-1 flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
              <div className="flex items-center gap-2 pt-1 text-xs font-medium text-ledger-muted">
                <span>Identité</span>
                <span className="h-px flex-1 bg-ledger-line" aria-hidden="true" />
              </div>
              <div>
                <label className={LABEL} htmlFor="store-name">Nom de la boutique</label>
                <input
                  id="store-name"
                  type="text"
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  placeholder="Ex : Kamer Kicks Akwa"
                  required
                  className={FIELD}
                />
              </div>

              <div>
                <label className={LABEL} htmlFor="store-whatsapp">Numéro WhatsApp</label>
                <input
                  id="store-whatsapp"
                  type="tel"
                  value={form.whatsapp}
                  onChange={(event) => setForm({ ...form, whatsapp: event.target.value })}
                  placeholder="237699000000"
                  required
                  className={FIELD}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL} htmlFor="store-city">Ville</label>
                  <select
                    id="store-city"
                    value={form.city}
                    onChange={(event) => setForm({ ...form, city: event.target.value })}
                    className={FIELD}
                  >
                    <option value="Douala">Douala</option>
                    <option value="Yaoundé">Yaoundé</option>
                    <option value="Bafoussam">Bafoussam</option>
                    <option value="Garoua">Garoua</option>
                    <option value="Kribi">Kribi</option>
                    <option value="Buea">Buea</option>
                    <option value="Limbe">Limbe</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL} htmlFor="store-quarter">Quartier</label>
                  <input
                    id="store-quarter"
                    type="text"
                    value={form.quarter}
                    onChange={(event) => setForm({ ...form, quarter: event.target.value })}
                    placeholder="Ex : Akwa"
                    className={FIELD}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1 text-xs font-medium text-ledger-muted">
                <span>Formule</span>
                <span className="h-px flex-1 bg-ledger-line" aria-hidden="true" />
              </div>
              <div>
                <label className={LABEL}>Formule</label>
                <div className="grid grid-cols-3 gap-2">
                  {PLAN_IDS.map((planId) => {
                    const definition = PLANS[planId];
                    const active = form.plan === planId;
                    return (
                      <button
                        key={planId}
                        type="button"
                        onClick={() => updatePlan(planId)}
                        aria-pressed={active}
                        className={`flex flex-col items-center justify-center min-h-11 rounded-md border text-center cursor-pointer ${FOCUS} ${
                          active
                            ? 'border-ledger-green bg-ledger-green/10 text-ledger-ink'
                            : 'border-ledger-line bg-ledger-surface text-ledger-muted hover:bg-ledger-paper'
                        }`}
                      >
                        <span className="text-xs font-semibold font-ledger-mono">{definition.label}</span>
                        <span className="text-xs text-ledger-muted">
                          {definition.maxProducts} art. · {definition.price > 0 ? formatFCFA(definition.price) : 'Gratuit'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {form.plan !== 'decouverte' && (
                <div>
                  <label className={LABEL} htmlFor="store-promo">Code promo (optionnel)</label>
                  <input
                    id="store-promo"
                    type="text"
                    value={form.promoCode}
                    onChange={(event) => setForm({ ...form, promoCode: event.target.value.toUpperCase() })}
                    placeholder="Ex : VIP237"
                    className={`${FIELD} font-ledger-mono`}
                  />
                </div>
              )}

              <div className="flex items-center gap-2 pt-1 text-xs font-medium text-ledger-muted">
                <span>Accès & durée</span>
                <span className="h-px flex-1 bg-ledger-line" aria-hidden="true" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className={LABEL} htmlFor="store-pin">PIN</label>
                  <input
                    id="store-pin"
                    type="text"
                    value={form.pin}
                    onChange={(event) => setForm({ ...form, pin: event.target.value })}
                    placeholder="Auto"
                    minLength={4}
                    maxLength={12}
                    className={`${FIELD} font-ledger-mono`}
                  />
                </div>
                <div>
                  <label className={LABEL} htmlFor="store-quota">Quota</label>
                  <input
                    id="store-quota"
                    type="number"
                    min={1}
                    max={PLANS.premium.maxProducts}
                    value={form.maxProducts}
                    onChange={(event) => setForm({ ...form, maxProducts: Number(event.target.value) })}
                    className={FIELD}
                  />
                </div>
                <div>
                  <label className={LABEL} htmlFor="store-months">Mois</label>
                  <input
                    id="store-months"
                    type="number"
                    min={1}
                    max={36}
                    value={form.durationMonths}
                    onChange={(event) => setForm({ ...form, durationMonths: Number(event.target.value) })}
                    className={FIELD}
                  />
                </div>
              </div>

              <div className="flex items-baseline justify-between gap-3 p-3 rounded-md bg-ledger-paper border border-ledger-line text-xs text-ledger-ink leading-relaxed">
                <span className="font-ledger-mono shrink-0">Résumé</span>
                <span>{planLabel(form.plan)} · {formatFCFA(planPrice(form.plan, isPromoCode(form.promoCode)))} · {form.maxProducts} articles · {form.durationMonths} mois</span>
              </div>

              <div className="p-3 rounded-md bg-ledger-paper border border-ledger-line text-xs text-ledger-muted leading-relaxed">
                Le lien de la vitrine sera <span className="font-ledger-mono text-ledger-ink">/boutique/identifiant</span>,
                généré automatiquement à partir du nom.
              </div>

              </div>
              <div className="flex items-center gap-2 border-t border-ledger-line px-5 py-4 bg-ledger-surface">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  className={`flex-1 min-h-11 rounded-md border border-ledger-line text-sm font-medium text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 rounded-md bg-ledger-green text-ledger-surface text-sm font-semibold transition-colors hover:bg-ledger-green/90 disabled:opacity-50 cursor-pointer ${FOCUS}`}
                >
                  {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  Créer la boutique
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {createdAccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="fixed inset-0 bg-ledger-ink/50 dark:bg-black/60 backdrop-blur-[2px]" onClick={() => setCreatedAccess(null)} />
          <div ref={createdAccessRef} className="relative my-auto w-full max-w-md overflow-hidden rounded-2xl bg-ledger-surface shadow-lift">
            <div className="border-b border-ledger-line px-6 py-5">
              <div className="flex items-center justify-between text-xs font-ledger-mono text-ledger-muted">
                <span>Acte d'accès</span>
                <span>#{shortSerial(createdAccess.store)}</span>
              </div>
              <h2 className="font-registry font-semibold text-2xl text-ledger-ink mt-2">
                {createdAccess.store.name} est en ligne
              </h2>
              <p className="text-sm text-ledger-muted mt-1">Transmettez ces accès au commerçant.</p>
            </div>

            <div className="px-6 py-5 space-y-4">
              <dl className="border-y border-dashed border-ledger-line divide-y divide-dashed divide-ledger-line">
                <div className="py-2.5">
                  <dt className="text-sm text-ledger-muted">Vitrine</dt>
                  <dd className="text-xs font-ledger-mono text-ledger-ink break-all mt-1">
                    {window.location.origin}/boutique/{createdAccess.store.slug}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="text-sm text-ledger-muted shrink-0">Code PIN</dt>
                  <dd className="text-sm font-ledger-mono text-ledger-ink">{createdAccess.pinCode}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="text-sm text-ledger-muted shrink-0">Validité</dt>
                  <dd className="text-xs font-ledger-mono text-ledger-ink">
                    {formatDate(createdAccess.expiresAt)}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="text-sm text-ledger-muted shrink-0">Formule</dt>
                  <dd className="text-xs text-ledger-ink">
                    {createdAccess.plan ? `${planLabel(createdAccess.plan)} · ${formatFCFA(createdAccess.pricePaid ?? 0)}` : '—'}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="text-sm text-ledger-muted shrink-0">Quota</dt>
                  <dd className="text-xs font-ledger-mono text-ledger-ink">
                    {createdAccess.store.max_products} articles
                  </dd>
                </div>
              </dl>

              <p className="text-xs text-ledger-muted leading-relaxed">
                Le PIN ne sera plus affiché en clair par la suite. Conservez cette fiche ou transmettez-la
                immédiatement.
              </p>

              <button
                onClick={() => void handleDownloadAccessPdf(
                  createdAccess.store,
                  createdAccess.pinCode,
                  createdAccess.expiresAt,
                )}
                disabled={isGeneratingPdf}
                className={`w-full inline-flex items-center justify-center gap-2 min-h-11 rounded-md bg-ledger-brass text-ledger-ink text-sm font-semibold transition-colors hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${FOCUS}`}
              >
                {isGeneratingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                Télécharger la fiche PDF
              </button>

              <div className="flex flex-col sm:flex-row gap-2">
                <a
                  href={`https://wa.me/${createdAccess.store.whatsapp_number.replace(/\D/g, '')}?text=${encodeURIComponent(
                    buildOnboardingMessage(
                      createdAccess.store,
                      createdAccess.pinCode,
                    )
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 rounded-md bg-ledger-green text-ledger-surface text-sm font-semibold transition-colors hover:bg-ledger-green/90 cursor-pointer ${FOCUS}`}
                >
                  <MessageCircle className="w-4 h-4" />
                  Envoyer par WhatsApp
                </a>
                <button
                  onClick={() => void copyText(
                    buildOnboardingMessage(
                      createdAccess.store,
                      createdAccess.pinCode,
                    ),
                    'Message d’accueil copié',
                  )}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 rounded-md border border-ledger-line text-sm font-medium text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                >
                  <Copy className="w-4 h-4" />
                  Copier les accès
                </button>
              </div>

              <button
                onClick={() => setCreatedAccess(null)}
                className={`w-full min-h-10 text-sm text-ledger-muted hover:text-ledger-ink transition-colors cursor-pointer ${FOCUS}`}
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {pdfTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div
            onClick={() => {
              if (!isGeneratingPdf) setPdfTarget(null);
            }}
            className="fixed inset-0 bg-ledger-ink/50 dark:bg-black/60 backdrop-blur-[2px]"
          />
          <div ref={pdfModalRef} className="relative my-auto w-full max-w-md overflow-hidden rounded-2xl bg-ledger-surface shadow-lift">
            <div className="flex items-start justify-between gap-3 border-b border-ledger-line px-5 py-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-md bg-ledger-brass-soft text-ledger-brass border border-ledger-brass/30 flex items-center justify-center shrink-0">
                  <FileDown className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-registry font-semibold text-xl text-ledger-ink">Fiche d'accès PDF</h2>
                  <p className="text-xs text-ledger-muted mt-0.5">{pdfTarget.name}</p>
                </div>
              </div>
              <button
                onClick={() => setPdfTarget(null)}
                disabled={isGeneratingPdf}
                className={`h-9 w-9 inline-flex items-center justify-center rounded-md text-ledger-muted hover:text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer disabled:opacity-50 ${FOCUS}`}
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-5 space-y-4">
              <p className="text-sm text-ledger-muted leading-relaxed">
                Cette fiche contient le lien de la vitrine, les instructions de gestion et la
                mention de confidentialité.
              </p>

              <dl className="border-y border-dashed border-ledger-line divide-y divide-dashed divide-ledger-line">
                <div className="py-2.5">
                  <dt className="text-sm text-ledger-muted">Lien public</dt>
                  <dd className="text-xs font-ledger-mono text-ledger-ink break-all mt-1">
                    {window.location.origin}/boutique/{pdfTarget.slug}
                  </dd>
                </div>
              </dl>

              <div className="p-3 rounded-md bg-ledger-brass-soft border border-ledger-brass/30 text-xs text-ledger-ink leading-relaxed">
                Le PIN actuel n'est jamais réaffiché. Pour l'inclure dans le PDF, un nouveau PIN
                sera généré et l'ancien ne fonctionnera plus. Transmettez le PDF uniquement au
                numéro enregistré ({pdfTarget.whatsapp_number}).
              </div>

              <div className="space-y-2 pt-1">
                <button
                  onClick={() => void handlePdfWithNewPin()}
                  disabled={isGeneratingPdf}
                  className={`w-full inline-flex items-center justify-center gap-2 min-h-11 rounded-md bg-ledger-brass text-ledger-ink text-sm font-semibold transition-colors hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${FOCUS}`}
                >
                  {isGeneratingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                  {isGeneratingPdf ? 'Génération...' : 'Nouveau PIN et fiche PDF'}
                </button>

                <button
                  onClick={() => void handlePdfWithoutPin()}
                  disabled={isGeneratingPdf}
                  className={`w-full inline-flex items-center justify-center gap-2 min-h-11 rounded-md border border-ledger-line text-sm font-medium text-ledger-ink hover:bg-ledger-paper transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${FOCUS}`}
                >
                  <FileDown className="w-4 h-4" />
                  Télécharger sans PIN
                </button>

                <button
                  onClick={() => setPdfTarget(null)}
                  disabled={isGeneratingPdf}
                  className={`w-full min-h-10 text-sm text-ledger-muted hover:text-ledger-ink transition-colors cursor-pointer disabled:opacity-50 ${FOCUS}`}
                >
                  Annuler
                </button>
              </div>

              <p className="text-xs text-ledger-muted leading-relaxed text-center">
                Le PDF se termine par une note de confidentialité.
              </p>
            </div>
          </div>
        </div>
      )}

      {confirmRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-ledger-ink/50 dark:bg-black/60 backdrop-blur-[2px]" onClick={() => setConfirmRequest(null)} />
          <div
            ref={confirmModalRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            className="relative w-full max-w-sm rounded-2xl bg-ledger-surface p-6 shadow-lift"
          >
            <h2 id="confirm-title" className="font-registry font-semibold text-xl text-ledger-ink">
              {confirmRequest.title}
            </h2>
            <p className="text-sm text-ledger-muted mt-2 leading-relaxed">{confirmRequest.message}</p>
            <div className="flex items-center gap-2 mt-5">
              <button
                onClick={() => setConfirmRequest(null)}
                className={`flex-1 min-h-11 rounded-md border border-ledger-line text-sm font-medium text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
              >
                Annuler
              </button>
              <button
                onClick={() => {
                  confirmRequest.onConfirm();
                  setConfirmRequest(null);
                }}
                className={`flex-1 min-h-11 rounded-md text-sm font-semibold transition-colors hover:brightness-95 cursor-pointer ${FOCUS} ${
                  confirmRequest.tone === 'red'
                    ? 'bg-ledger-red text-ledger-surface'
                    : confirmRequest.tone === 'green'
                      ? 'bg-ledger-green text-ledger-surface'
                      : 'bg-ledger-brass text-ledger-ink'
                }`}
              >
                {confirmRequest.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-ledger-ink/50 dark:bg-black/60 backdrop-blur-[2px]"
            onClick={() => { if (!isDeleting) setDeleteTarget(null); }}
          />
          <div
            ref={deleteModalRef}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-title"
            className="relative w-full max-w-md rounded-2xl bg-ledger-surface p-6 shadow-lift"
          >
            <h2 id="delete-title" className="font-registry font-semibold text-xl text-ledger-ink">
              Supprimer {deleteTarget.name} ?
            </h2>
            <p className="text-sm text-ledger-muted mt-2 leading-relaxed">
              Action irréversible : la vitrine, ses {deleteTarget.current_products_count ?? 0} articles,
              catégories, abonnement, paiements, notifications, sessions et transactions en ligne
              seront définitivement effacés.
            </p>
            {(Number(deleteTarget.referral_credit_due) > 0 || Number(deleteTarget.referral_credit_paid) > 0) && (
              <p className="mt-2 text-xs leading-relaxed text-ledger-brass">
                Les commissions de parrainage sont conservées pour le partenaire
                {Number(deleteTarget.referral_credit_due) > 0
                  ? ` (${formatFCFA(Number(deleteTarget.referral_credit_due))} encore dues)`
                  : ''}.
              </p>
            )}
            <label htmlFor="delete-confirm" className={`${LABEL} mt-4`}>
              Saisissez <span className="font-ledger-mono text-ledger-ink">{deleteTarget.slug}</span> pour confirmer
            </label>
            <input
              id="delete-confirm"
              value={deleteConfirmText}
              onChange={(event) => setDeleteConfirmText(event.target.value)}
              placeholder={deleteTarget.slug}
              autoFocus
              disabled={isDeleting}
              className={`${FIELD} font-ledger-mono`}
            />
            <div className="flex items-center gap-2 mt-5">
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                className={`flex-1 min-h-11 rounded-md border border-ledger-line text-sm font-medium text-ledger-ink hover:bg-ledger-paper transition-colors disabled:opacity-50 cursor-pointer ${FOCUS}`}
              >
                Annuler
              </button>
              <button
                onClick={() => void handleDeleteStore()}
                disabled={isDeleting || deleteConfirmText.trim() !== deleteTarget.slug}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-11 rounded-md bg-ledger-red text-ledger-surface text-sm font-semibold transition-colors hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${FOCUS}`}
              >
                {isDeleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}

      {quotaTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-ledger-ink/50 dark:bg-black/60 backdrop-blur-[2px]" onClick={() => setQuotaTarget(null)} />
          <form
            ref={quotaModalRef}
            onSubmit={submitQuota}
            className="relative w-full max-w-sm rounded-2xl bg-ledger-surface p-6 shadow-lift"
          >
            <h2 className="font-registry font-semibold text-xl text-ledger-ink">Modifier le quota</h2>
            <p className="text-sm text-ledger-muted mt-2 leading-relaxed">
              {quotaTarget.name} peut publier jusqu'à {quotaTarget.max_products} articles actuellement.
            </p>
            <div className="mt-4">
              <label htmlFor="quota-input" className={LABEL}>
                Nouveau quota d'articles
              </label>
              <input
                id="quota-input"
                type="number"
                min={1}
                max={500}
                value={quotaValue}
                onChange={(event) => setQuotaValue(event.target.value)}
                autoFocus
                className={FIELD}
              />
              <p className="text-xs text-ledger-muted mt-1.5">Entre 1 et {PLANS.premium.maxProducts} articles.</p>
            </div>
            <div className="flex items-center gap-2 mt-5">
              <button
                type="button"
                onClick={() => setQuotaTarget(null)}
                className={`flex-1 min-h-11 rounded-md border border-ledger-line text-sm font-medium text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
              >
                Annuler
              </button>
              <button
                type="submit"
                className={`flex-1 min-h-11 rounded-md bg-ledger-green text-ledger-surface text-sm font-semibold transition-colors hover:bg-ledger-green/90 cursor-pointer ${FOCUS}`}
              >
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {renewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-ledger-ink/50 dark:bg-black/60 backdrop-blur-[2px]" onClick={() => setRenewTarget(null)} />
          <form
            ref={renewModalRef}
            onSubmit={submitRenew}
            className="relative w-full max-w-sm rounded-2xl bg-ledger-surface p-6 shadow-lift space-y-4"
          >
            <h2 className="font-registry font-semibold text-xl text-ledger-ink">Renouveler l'abonnement</h2>
            <p className="text-sm text-ledger-muted leading-relaxed">
              {renewTarget.name} sera prolongée. Ce renouvellement ne réactive pas une boutique suspendue.
            </p>
            {Number(renewTarget.amount_due) > 0 && (
              <p className="text-xs text-ledger-red">
                Solde dû actuel : {formatFCFA(Number(renewTarget.amount_due))}
              </p>
            )}

            <div>
              <label className={LABEL}>Formule</label>
              <div className="grid grid-cols-3 gap-2">
                {PLAN_IDS.map((planId) => {
                  const definition = PLANS[planId];
                  const active = renewPlan === planId;
                  return (
                    <button
                      key={planId}
                      type="button"
                      onClick={() => setRenewPlan(planId)}
                      aria-pressed={active}
                      className={`flex flex-col items-center justify-center min-h-11 rounded-md border text-center cursor-pointer ${FOCUS} ${
                        active
                          ? 'border-ledger-green bg-ledger-green/10 text-ledger-ink'
                          : 'border-ledger-line bg-ledger-surface text-ledger-muted hover:bg-ledger-paper'
                      }`}
                    >
                      <span className="text-xs font-semibold font-ledger-mono">{definition.label}</span>
                      <span className="text-xs text-ledger-muted">
                        {definition.maxProducts} art. · {definition.price > 0 ? formatFCFA(definition.price) : 'Gratuit'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {renewPlan !== 'decouverte' && renewTarget.referral_discount_available ? (
              <div className="rounded-md border border-ledger-green/30 bg-ledger-green/10 px-3 py-2 text-xs text-ledger-green">
                Réduction parrain 1ère année appliquée automatiquement (12 premiers mois).
              </div>
            ) : renewTarget.referred_by_name ? (
              <div className="rounded-md border border-ledger-line bg-ledger-paper px-3 py-2 text-xs text-ledger-muted">
                Filleul de {renewTarget.referred_by_name} · réduction parrain 1ère année déjà utilisée.
              </div>
            ) : null}

            {renewPlan !== 'decouverte' && (
              <div>
                <label className={LABEL} htmlFor="renew-promo">Code promo (optionnel)</label>
                <input
                  id="renew-promo"
                  type="text"
                  value={renewPromo}
                  onChange={(event) => setRenewPromo(event.target.value.toUpperCase())}
                  placeholder="Ex : VIP237"
                  className={`${FIELD} font-ledger-mono`}
                />
              </div>
            )}

            <div className="border-t border-ledger-line pt-4 space-y-3">
              <p className="text-xs text-ledger-muted">
                Renseignez ces informations si le règlement a déjà été reçu sur WhatsApp.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={LABEL} htmlFor="renew-operator">Opérateur (optionnel)</label>
                  <select
                    id="renew-operator"
                    value={renewOperator}
                    onChange={(event) => setRenewOperator(event.target.value)}
                    className={FIELD}
                  >
                    <option value="">Non précisé</option>
                    <option value="MTN MoMo">MTN MoMo</option>
                    <option value="Orange Money">Orange Money</option>
                    <option value="Espèces">Espèces</option>
                    <option value="Virement">Virement</option>
                  </select>
                </div>
                <div>
                  <label className={LABEL} htmlFor="renew-reference">Référence (optionnelle)</label>
                  <input
                    id="renew-reference"
                    type="text"
                    value={renewReference}
                    onChange={(event) => setRenewReference(event.target.value)}
                    placeholder="Ex : TXN-123456"
                    className={`${FIELD} font-ledger-mono`}
                  />
                </div>
              </div>
              <div>
                <label className={LABEL} htmlFor="renew-note">Note interne (optionnelle)</label>
                <input
                  id="renew-note"
                  type="text"
                  value={renewNote}
                  onChange={(event) => setRenewNote(event.target.value)}
                  placeholder="Ex : capture reçue sur WhatsApp"
                  className={FIELD}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={LABEL} htmlFor="renew-months">Mois</label>
                <input
                  id="renew-months"
                  type="number"
                  min={1}
                  max={36}
                  value={renewMonths}
                  onChange={(event) => setRenewMonths(event.target.value)}
                  autoFocus
                  className={FIELD}
                />
              </div>
              <div className="flex flex-col justify-center px-1">
                <span className="text-sm text-ledger-ink font-medium">
                  {formatFCFA(
                    calculateRenewalExpectedAmount(renewPlan, clampMonths(renewMonths), {
                      hasGlobalPromo: isPromoCode(renewPromo),
                      hasFirstYearReferral: Boolean(renewTarget.referral_discount_available),
                    }),
                  )}
                </span>
                <span className="text-xs text-ledger-muted">Montant à encaisser</span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setRenewTarget(null)}
                className={`flex-1 min-h-11 rounded-md border border-ledger-line text-sm font-medium text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={Boolean(renewTarget && actionId === renewTarget.id)}
                className={`flex-1 min-h-11 rounded-md bg-ledger-brass text-ledger-ink text-sm font-semibold transition-colors hover:brightness-95 disabled:opacity-50 cursor-pointer ${FOCUS}`}
              >
                Enregistrer le renouvellement
              </button>
            </div>
          </form>
        </div>
      )}

      {isNotifModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="absolute inset-0 bg-ledger-ink/50 dark:bg-black/60 backdrop-blur-[2px]" onClick={() => setIsNotifModalOpen(false)} />
          <div ref={notifModalRef} className="relative my-auto w-full max-w-lg overflow-hidden rounded-2xl bg-ledger-surface shadow-lift">
            <div className="flex items-start justify-between gap-3 border-b border-ledger-line px-5 py-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-md bg-ledger-brass-soft text-ledger-brass flex items-center justify-center shrink-0">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-registry font-semibold text-xl text-ledger-ink">
                    Diffuser une notification
                  </h2>
                  <p className="text-xs text-ledger-muted mt-0.5">
                    Envoyez un message in-app aux commerçants.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNotifModalOpen(false)}
                className={`h-9 w-9 inline-flex items-center justify-center rounded-md text-ledger-muted hover:text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSendNotification} className="px-5 py-5 space-y-4">
              <div>
                <label htmlFor="notif-target" className={LABEL}>Destinataire</label>
                <select
                  id="notif-target"
                  value={notifTargetStoreId}
                  onChange={(e) => setNotifTargetStoreId(e.target.value)}
                  className={FIELD}
                >
                  <option value="">Toutes les boutiques</option>
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.city})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="notif-type" className={LABEL}>Type</label>
                  <select
                    id="notif-type"
                    value={notifType}
                    onChange={(e) => setNotifType(e.target.value as typeof notifType)}
                    className={FIELD}
                  >
                    <option value="info">Information</option>
                    <option value="tip">Conseil de vente</option>
                    <option value="warning">Alerte</option>
                    <option value="success">Succès</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="notif-link" className={LABEL}>Lien optionnel</label>
                  <input
                    id="notif-link"
                    type="url"
                    placeholder="https://..."
                    value={notifLinkUrl}
                    onChange={(e) => setNotifLinkUrl(e.target.value)}
                    className={FIELD}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="notif-title" className={LABEL}>Titre</label>
                <input
                  id="notif-title"
                  type="text"
                  required
                  placeholder="Ex : Conseil du weekend pour vos commandes WhatsApp"
                  value={notifTitle}
                  onChange={(e) => setNotifTitle(e.target.value)}
                  className={FIELD}
                />
              </div>

              <div>
                <label htmlFor="notif-message" className={LABEL}>Message</label>
                <textarea
                  id="notif-message"
                  required
                  rows={3}
                  placeholder="Rédigez votre message aux commerçants..."
                  value={notifMessage}
                  onChange={(e) => setNotifMessage(e.target.value)}
                  className={`${FIELD} py-2.5 resize-none`}
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsNotifModalOpen(false)}
                  className={`flex-1 min-h-11 rounded-md border border-ledger-line text-sm font-medium text-ledger-ink hover:bg-ledger-paper transition-colors cursor-pointer ${FOCUS}`}
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isSendingNotif}
                  className={`flex-1 min-h-11 rounded-md bg-ledger-green text-ledger-surface text-sm font-semibold transition-colors hover:bg-ledger-green/90 disabled:opacity-50 cursor-pointer ${FOCUS}`}
                >
                  {isSendingNotif ? 'Envoi...' : 'Envoyer la notification'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
