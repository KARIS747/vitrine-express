import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Store } from '../types';
import { dbService } from '../services/db';
import { downloadStoreAccessPdf } from '../utils/accessSheet';
import { toast } from 'sonner';
import { useLanguage } from '../utils/i18n';
import { isPromoCode, planPrice, type PlanId } from '../utils/plans';
import {
  isEmailValid as checkEmailValid,
  isLocationValid,
  isNameValid as checkNameValid,
  isPhoneValid as checkPhoneValid,
  isPinMatch as checkPinMatch,
  isPinValid as checkPinValid,
  isStepValid,
  nextStep,
  normalizePhone,
  previousStep,
  type RegistrationValues,
  type WizardStep,
} from '../utils/registrationWizard';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  HeartHandshake,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  ShoppingBag,
  Store as StoreIcon,
  Tag,
} from 'lucide-react';

interface RegisterViewProps {
  onSuccess: (store: Store) => void;
  onNavigateToLogin: () => void;
  onNavigateHome: () => void;
  onOpenStore: (slug: string) => void;
}

const COUNTRIES = [
  'Cameroun',
  'Côte d’Ivoire',
  'Sénégal',
  'Gabon',
  'Congo',
  'RDC',
  'Bénin',
  'Togo',
  'Mali',
  'Guinée',
  'Burkina Faso',
  'Tchad',
  'Centrafrique',
  'France',
  'Autre',
];

const CITIES = ['Douala', 'Yaoundé', 'Bafoussam', 'Garoua', 'Kribi', 'Bamenda', 'Autre'];

export const RegisterView: React.FC<RegisterViewProps> = ({
  onSuccess,
  onNavigateToLogin,
  onNavigateHome,
  onOpenStore,
}) => {
  const { t, language } = useLanguage();

  // Form State
  const [storeName, setStoreName] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [country, setCountry] = useState('Cameroun');
  const [customCountry, setCustomCountry] = useState('');
  const [city, setCity] = useState('Douala');
  const [customCity, setCustomCity] = useState('');
  const [quarter, setQuarter] = useState('');
  const [contactPreference, setContactPreference] = useState<'whatsapp' | 'email'>('whatsapp');
  const [contactEmail, setContactEmail] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<PlanId>('decouverte');
  const [promoCode, setPromoCode] = useState('');
  const [currentStep, setCurrentStep] = useState<WizardStep>(1);

  // UI State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [storeExistsNotice, setStoreExistsNotice] = useState(false);
  const [createdStore, setCreatedStore] = useState<Store | null>(null);
  const [createdPin, setCreatedPin] = useState('');
  const [isCopied, setIsCopied] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isPayingOnline, setIsPayingOnline] = useState(false);
  const [successStep, setSuccessStep] = useState<1 | 2 | 3>(1);

  const handlePayPendingPlan = async (plan: 'pro' | 'premium') => {
    setIsPayingOnline(true);
    const res = await dbService.initMerchantPayment(plan, 12);
    if (res.success && res.checkoutUrl) {
      window.location.href = res.checkoutUrl;
      return;
    }
    setIsPayingOnline(false);
    toast.error(res.error || 'Impossible de lancer le paiement en ligne.');
  };
  const [pendingPlanInfo, setPendingPlanInfo] = useState<{
    plan: 'decouverte' | 'pro' | 'premium';
    promoCode: string;
    promoApplied: boolean;
    priceDue: number;
  } | null>(null);

  const [discountCheck, setDiscountCheck] = useState<{
    code: string;
    status: 'idle' | 'checking' | 'valid' | 'invalid';
    type: 'promo' | 'referral' | null;
  }>({ code: '', status: 'idle', type: null });

  const cleanPromo = promoCode.trim().toUpperCase();

  useEffect(() => {
    if (!cleanPromo) {
      setDiscountCheck({ code: '', status: 'idle', type: null });
      return;
    }
    if (isPromoCode(cleanPromo)) {
      setDiscountCheck({ code: cleanPromo, status: 'valid', type: 'promo' });
      return;
    }
    if (cleanPromo.length < 4) {
      setDiscountCheck({ code: cleanPromo, status: 'idle', type: null });
      return;
    }

    let cancelled = false;
    setDiscountCheck({ code: cleanPromo, status: 'checking', type: null });
    const timer = window.setTimeout(() => {
      void dbService.validateDiscountCode(cleanPromo).then((res) => {
        if (cancelled) return;
        setDiscountCheck({
          code: cleanPromo,
          status: res.valid ? 'valid' : 'invalid',
          type: res.type,
        });
      });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cleanPromo]);

  const isPromoValid =
    isPromoCode(cleanPromo) ||
    (discountCheck.code === cleanPromo && discountCheck.status === 'valid');
  const isCheckingPromo =
    discountCheck.code === cleanPromo && discountCheck.status === 'checking';
  const isPromoInvalid =
    discountCheck.code === cleanPromo && discountCheck.status === 'invalid';
  const proPrice = planPrice('pro', isPromoValid);
  const premiumPrice = planPrice('premium', isPromoValid);

  const previewSlug = useMemo(() => {
    return storeName
      .toLowerCase()
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
  }, [storeName]);

  const values: RegistrationValues = {
    storeName,
    whatsappNumber,
    country,
    customCountry,
    city,
    customCity,
    contactPreference,
    contactEmail,
    pinCode,
    pinConfirm,
    selectedPlan,
    promoCode,
  };

  const isNameValid = checkNameValid(values);
  const cleanPhone = normalizePhone(values.whatsappNumber);
  const isPhoneValid = checkPhoneValid(values);
  const isEmailValid = checkEmailValid(values);
  const isPinValid = checkPinValid(values);
  const isPinMatch = checkPinMatch(values);
  const isLocationValidStep = isLocationValid(values);
  const stepValid = isStepValid(currentStep, values);

  const stepTitles = [
    t.register.step1Title,
    t.register.step2Title,
    t.register.step3Title,
    t.register.step4Title,
    t.register.step5Title,
  ];
  const stepHints = [
    t.register.step1Hint,
    t.register.step2Hint,
    t.register.step3Hint,
    t.register.step4Hint,
    t.register.step5Hint,
  ];
  const stepNames = [
    t.register.step1,
    t.register.step2,
    t.register.step3,
    t.register.step4,
    t.register.step5,
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (currentStep < 5) {
      if (stepValid) {
        setCurrentStep(nextStep(currentStep));
      }
      return;
    }

    if (!isNameValid) {
      toast.error('Veuillez entrer un nom de boutique valide (au moins 2 lettres).');
      return;
    }

    if (!isPhoneValid) {
      toast.error('Numéro WhatsApp invalide (8 à 15 chiffres).');
      return;
    }

    if (!isLocationValidStep) {
      toast.error(
        language === 'fr'
          ? 'Précisez votre pays personnalisé.'
          : 'Please enter your custom country.',
      );
      return;
    }

    if (contactPreference === 'email' && !isEmailValid) {
      toast.error('Veuillez renseigner une adresse email valide.');
      return;
    }

    if (!isPinValid) {
      toast.error('Le code PIN doit comporter au moins 4 chiffres.');
      return;
    }

    if (!isPinMatch) {
      toast.error('Les deux codes PIN ne correspondent pas.');
      return;
    }

    const effectiveCountry = country === 'Autre' ? customCountry.trim() : country;
    const effectiveCity = city === 'Autre' ? (customCity.trim() || 'Autre') : city;
    const params = new URLSearchParams(window.location.search);
    const campaign = params.get('utm_campaign') || params.get('utm_source') || undefined;

    setIsSubmitting(true);
    try {
      const res = await dbService.registerStore({
        storeName: storeName.trim(),
        whatsappNumber: cleanPhone,
        country: effectiveCountry || 'Cameroun',
        city: effectiveCity,
        quarter: quarter.trim(),
        contactPreference,
        contactEmail: contactPreference === 'email' ? contactEmail.trim() : undefined,
        pinCode: pinCode.trim(),
        selectedPlan,
        promoCode: promoCode.trim(),
        campaign,
      });

      if (!res.success || !res.store) {
        if (res.code === 'store_exists') setStoreExistsNotice(true);
        toast.error(res.error || 'Erreur lors de la création de la boutique.');
        return;
      }

      if (res.resumed) {
        toast.success('Vous avez déjà une boutique : reconnecté à votre espace.');
        onSuccess(res.store);
        return;
      }

      toast.success('Boutique créée avec succès. Bienvenue sur VitrineExpress !');
      setCreatedStore(res.store);
      setCreatedPin(pinCode.trim());
      setPendingPlanInfo({
        plan: selectedPlan,
        promoCode: cleanPromo,
        promoApplied: Boolean(res.promoApplied),
        priceDue: res.priceDue ?? (selectedPlan === 'pro' ? proPrice : selectedPlan === 'premium' ? premiumPrice : 0),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyStoreUrl = () => {
    if (!createdStore) return;
    const url = `${window.location.origin}/boutique/${encodeURIComponent(createdStore.slug)}`;
    navigator.clipboard.writeText(url).then(() => {
      setIsCopied(true);
      toast.success('Lien copié dans le presse-papier');
      setTimeout(() => setIsCopied(false), 2500);
    });
  };

  const handleDownloadAccessSheet = async () => {
    if (!createdStore || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      const storeUrl = `${window.location.origin}/boutique/${encodeURIComponent(createdStore.slug)}`;
      await downloadStoreAccessPdf({
        store: createdStore,
        pinCode: createdPin,
        expiresAt: createdStore.expires_at,
        storeUrl,
      });
      toast.success('Fiche d’accès PDF téléchargée !');
    } catch (error) {
      console.error(error);
      toast.error('Impossible de générer la fiche PDF pour le moment.');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  // ==========================================================
  // ÉCRAN DE CONFIRMATION (Boutique créée avec succès)
  // ==========================================================
  if (createdStore) {
    const fullStoreUrl = `${window.location.origin}/boutique/${encodeURIComponent(createdStore.slug)}`;
    const shareText = `Découvrez ma vitrine en ligne sur VitrineExpress : ${fullStoreUrl}`;
    const waShareUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;
    const hasPaidPlanPending = Boolean(pendingPlanInfo && pendingPlanInfo.plan !== 'decouverte');
    const totalSuccessSteps = hasPaidPlanPending ? 3 : 2;
    const displayStep = hasPaidPlanPending ? successStep : successStep === 1 ? 1 : 2;

    return (
      <div className="min-h-[calc(100vh-3.5rem)] bg-warm-50 dark:bg-ink-950 py-10 px-4 sm:px-6 flex items-center justify-center transition-colors">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="w-full max-w-lg bg-white dark:bg-ink-900 rounded-2xl border border-ink-150 dark:border-ink-800 shadow-elevated p-6 sm:p-8 text-center relative overflow-hidden"
        >
          {/* Stepper indicator */}
          <div className="flex items-center justify-center gap-2 mb-4">
            {Array.from({ length: totalSuccessSteps }).map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx + 1 <= displayStep ? 'w-8 bg-emerald-600' : 'w-4 bg-ink-200 dark:bg-ink-700'
                }`}
              />
            ))}
            <span className="ml-2 text-[11px] font-mono text-ink-400">
              {displayStep}/{totalSuccessSteps}
            </span>
          </div>

          {successStep === 1 && (
            <>
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/80 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h1 className="font-display font-bold text-2xl text-ink-950 dark:text-white">
                Vitrine créée avec succès
              </h1>
              {hasPaidPlanPending && pendingPlanInfo ? (
                <p className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-semibold">
                  Encore une étape : finaliser votre {pendingPlanInfo.plan === 'pro' ? 'Plan Pro (30 articles)' : 'Plan Premium (Illimité)'}
                </p>
              ) : null}
              <p className="text-sm text-ink-600 dark:text-ink-400 mt-2 max-w-md mx-auto">
                Gardez précieusement vos accès pour gérer <strong className="text-ink-900 dark:text-white">{createdStore.name}</strong>.
              </p>

              <div className="mt-5 p-4 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/60 text-left flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
                <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="w-full">
                  <p className="font-semibold text-ink-950 dark:text-white">Vos identifiants de connexion :</p>
                  <div className="mt-1 space-y-0.5 text-[11px] text-amber-900 dark:text-amber-300">
                    <p>• Nom de boutique : <strong className="font-semibold text-ink-950 dark:text-white">{createdStore.name}</strong></p>
                    <p>• Numéro WhatsApp : <strong className="font-semibold text-ink-950 dark:text-white">{createdStore.whatsapp_number}</strong></p>
                    <p>• Code PIN secret : <strong className="font-mono text-xs text-ink-950 dark:text-white">{createdPin}</strong></p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDownloadAccessSheet()}
                    disabled={isDownloadingPdf}
                    className="mt-3 w-full inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-white dark:bg-ink-900 border border-amber-300/80 dark:border-amber-700/70 text-ink-900 dark:text-white text-xs font-semibold hover:bg-amber-100/70 dark:hover:bg-ink-800 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                  >
                    {isDownloadingPdf ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-amber-600" />
                    )}
                    <span>{isDownloadingPdf ? 'Génération du PDF...' : 'Télécharger ma fiche d’accès (PDF)'}</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSuccessStep(hasPaidPlanPending ? 2 : 3)}
                className="mt-6 w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm shadow-xs transition-colors cursor-pointer"
              >
                <span>{hasPaidPlanPending ? 'Continuer vers le paiement' : 'Continuer'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          )}

          {successStep === 2 && hasPaidPlanPending && pendingPlanInfo && (
            <>
              <div className="w-14 h-14 rounded-2xl bg-brand-50 dark:bg-brand-950/50 border border-brand-200 dark:border-brand-800 text-brand-600 dark:text-brand-400 flex items-center justify-center mx-auto mb-4">
                <CreditCard className="w-7 h-7" />
              </div>
              <h2 className="font-display font-bold text-xl text-ink-950 dark:text-white">
                {pendingPlanInfo.plan === 'pro' ? 'Activer votre Plan Pro (30 articles)' : 'Activer votre Plan Premium (Illimité)'}
              </h2>
              <p className="text-sm text-ink-600 dark:text-ink-400 mt-2">
                Montant : <strong className="font-mono text-ink-950 dark:text-white">{pendingPlanInfo.priceDue.toLocaleString('fr-FR')} FCFA / an</strong>
              </p>

              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={isPayingOnline}
                  onClick={() => handlePayPendingPlan(pendingPlanInfo.plan as 'pro' | 'premium')}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors shadow-xs cursor-pointer"
                >
                  {isPayingOnline ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                  <span>Payer en ligne maintenant ({pendingPlanInfo.priceDue.toLocaleString('fr-FR')} FCFA)</span>
                </button>
                <a
                  href={`https://wa.me/237681266058?text=${encodeURIComponent(
                    `Bonjour, je viens de créer la boutique ${createdStore.name} sur VitrineExpress et je souhaite activer le ${
                      pendingPlanInfo.plan === 'pro' ? 'Plan Pro (30 articles)' : 'Plan Premium (Illimité)'
                    }${
                      pendingPlanInfo.promoApplied ? ` avec le code promo ${pendingPlanInfo.promoCode}` : ''
                    } (${pendingPlanInfo.priceDue.toLocaleString('fr-FR')} FCFA). Voici le lien : ${fullStoreUrl}. Comment puis-je régler par Orange Money ou MTN MoMo ?`,
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-medium text-xs transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Ou finaliser avec un conseiller sur WhatsApp</span>
                </a>
              </div>

              <div className="mt-6 flex items-center justify-between gap-3 pt-4 border-t border-ink-100 dark:border-ink-800">
                <button
                  type="button"
                  onClick={() => setSuccessStep(1)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-500 hover:text-ink-800 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Retour</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSuccessStep(3)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-700 dark:text-ink-300 hover:text-emerald-600 cursor-pointer"
                >
                  <span>Passer pour l’instant</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}

          {successStep === 3 && (
            <>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold mb-3">
                Votre vitrine est en ligne
              </span>
              <h2 className="font-display font-bold text-xl text-ink-950 dark:text-white">
                Partagez votre lien et gérez vos produits
              </h2>

              <div className="mt-5 p-4 rounded-2xl bg-warm-50 dark:bg-ink-950/70 border border-ink-150 dark:border-ink-800 text-left">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-ink-400 dark:text-ink-500 block mb-1">
                  Votre lien public à partager :
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-semibold text-brand-800 dark:text-brand-300 truncate flex-1 select-all">
                    {fullStoreUrl}
                  </span>
                  <button
                    type="button"
                    onClick={copyStoreUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-ink-900 border border-ink-200 dark:border-ink-700 text-ink-800 dark:text-ink-200 text-xs font-semibold hover:bg-warm-100 dark:hover:bg-ink-800 transition-colors cursor-pointer shrink-0"
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{isCopied ? 'Copié !' : 'Copier'}</span>
                  </button>
                </div>
              </div>

              <a
                href={waShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-950/60 transition-colors cursor-pointer"
              >
                <MessageCircle className="w-4 h-4 text-emerald-600" />
                <span>Partager dans mon statut WhatsApp</span>
              </a>

              <div className="mt-6 flex flex-col gap-3">
                <button
                  onClick={() => onSuccess(createdStore)}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm shadow-xs transition-colors cursor-pointer"
                >
                  <span>Accéder à mon espace commerçant</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  onClick={() => onOpenStore(createdStore.slug)}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl border border-ink-200 dark:border-ink-700 bg-white dark:bg-ink-900 hover:bg-warm-100 dark:hover:bg-ink-800 text-ink-800 dark:text-ink-200 font-medium text-xs shadow-xs transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Voir la vitrine publique</span>
                </button>
              </div>

              <div className="mt-4 pt-3 border-t border-ink-100 dark:border-ink-800 text-left">
                <button
                  type="button"
                  onClick={() => setSuccessStep(hasPaidPlanPending ? 2 : 1)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-500 hover:text-ink-800 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Retour</span>
                </button>
              </div>
            </>
          )}
        </motion.div>
      </div>
    );
  }

  // ==========================================================
  // FORMULAIRE DE CRÉATION INTERACTIF
  // ==========================================================
  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-warm-50 dark:bg-ink-950 py-8 px-4 sm:px-6 transition-colors">
      <div className="max-w-2xl mx-auto">
        {/* En-tête */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold mb-3">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Formule Découverte · Gratuite sans engagement</span>
          </div>

          <h1 className="font-display font-bold text-3xl sm:text-4xl text-ink-950 dark:text-white tracking-tight">
            Lancez votre vitrine en 1 minute
          </h1>
          <p className="text-sm text-ink-600 dark:text-ink-400 mt-2 max-w-md mx-auto">
            Remplissez ces quelques informations. Votre catalogue WhatsApp sera disponible instantanément.
          </p>
        </div>

        <div className="mb-5 border-b border-ledger-line pb-4 dark:border-ink-800">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <p className="font-ledger-mono text-[11px] tracking-[0.12em] text-ledger-green dark:text-emerald-400">
                {String(currentStep).padStart(2, '0')} / 05 · {stepNames[currentStep - 1]}
              </p>
              <h2 className="mt-2 font-registry text-2xl leading-tight text-ledger-ink dark:text-white sm:text-3xl">
                {stepTitles[currentStep - 1]}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-ledger-muted dark:text-ink-400">
                {stepHints[currentStep - 1]}
              </p>
            </div>
            <div className="flex gap-1.5" aria-hidden="true">
              {stepNames.map((name, index) => {
                const step = (index + 1) as WizardStep;
                return (
                  <span
                    key={name}
                    className={`h-0.5 w-6 rounded-full transition-colors duration-150 motion-reduce:transition-none ${
                      step <= currentStep ? 'bg-ledger-green' : 'bg-ledger-line dark:bg-ink-700'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* ==================================================== */}
        {/* APERÇU EN DIRECT DE LA VITRINE                       */}
        {/* ==================================================== */}
        <div className="mb-6 p-4 rounded-xl bg-warm-50 dark:bg-ink-900/60 border border-ink-200 dark:border-ink-800">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-500 dark:text-ink-400 flex items-center gap-1.5">
              <StoreIcon className="w-3.5 h-3.5 text-emerald-600" />
              Aperçu en direct
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
              {selectedPlan === 'decouverte' && 'Formule Découverte · 8 articles'}
              {selectedPlan === 'pro' && 'Formule Pro · 30 articles'}
              {selectedPlan === 'premium' && 'Formule Premium · illimité'}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-700 text-white font-display font-semibold text-base flex items-center justify-center shrink-0">
              {storeName.trim() ? storeName.trim().charAt(0).toUpperCase() : 'V'}
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-display font-semibold text-sm text-ink-950 dark:text-white truncate">
                {storeName.trim() || 'Nom de votre commerce'}
              </h2>
              <p className="text-[11px] text-ink-500 dark:text-ink-400 truncate">
                {(country === 'Autre' ? customCountry.trim() : country) ? `${country === 'Autre' ? (customCountry.trim() || 'Pays') : country} · ` : ''}{city === 'Autre' ? (customCity.trim() || 'Ville') : city}{quarter.trim() ? ` • ${quarter.trim()}` : ''} · Commandes directes WhatsApp
              </p>
              <p className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 truncate mt-0.5">
                /boutique/{previewSlug || 'identifiant'}
              </p>
            </div>
          </div>
        </div>

        {/* ==================================================== */}
        {/* FORMULAIRE                                           */}
        {/* ==================================================== */}
        <div className="bg-white dark:bg-ink-900 rounded-3xl border border-ink-100 dark:border-ink-800 shadow-elevated p-6 sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            {storeExistsNotice && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                <p className="font-semibold">Cette boutique existe déjà.</p>
                <p className="mt-0.5 leading-relaxed">
                  Si c'est la vôtre (par exemple après un rechargement pendant le paiement), connectez-vous avec votre code PIN : votre boutique et vos accès sont conservés.
                </p>
                <button
                  type="button"
                  onClick={onNavigateToLogin}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white transition-colors hover:bg-amber-700 cursor-pointer"
                >
                  Aller à la connexion
                </button>
              </div>
            )}
            {currentStep === 1 && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="store-name" className="text-xs font-semibold text-ink-700 dark:text-ink-300 uppercase tracking-wider">
                  Nom officiel de votre commerce *
                </label>
                {isNameValid && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400"
                  >
                    <Check className="w-3 h-3" /> Parfait
                  </motion.span>
                )}
              </div>
              <div className="relative">
                <StoreIcon className="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="store-name"
                  type="text"
                  required
                  placeholder="Ex: Douala Kicks, Glamour Beauté, Chez Mama..."
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 text-xs text-ink-900 dark:text-white placeholder:text-ink-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/10 bg-warm-50/50 dark:bg-ink-950 transition-colors"
                />
              </div>
            </div>
            )}

            {currentStep === 2 && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="store-whatsapp" className="text-xs font-semibold text-ink-700 dark:text-ink-300 uppercase tracking-wider">
                  Numéro WhatsApp pour recevoir vos commandes *
                </label>
                {isPhoneValid && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400"
                  >
                    <Check className="w-3 h-3" /> Numéro valide
                  </motion.span>
                )}
              </div>
              <div className="relative">
                <Phone className="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="store-whatsapp"
                  type="tel"
                  required
                  placeholder="Ex: 699123456 ou 237699123456"
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 text-xs text-ink-900 dark:text-white placeholder:text-ink-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/10 bg-warm-50/50 dark:bg-ink-950 transition-colors"
                />
              </div>
              <p className="text-[11px] text-ink-400 dark:text-ink-500 mt-1">
                Vos clients cliqueront dessus pour vous envoyer directement leur panier de commande WhatsApp.
              </p>
            </div>
            )}

            {currentStep === 3 && (
            <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="store-country" className="block text-xs font-semibold text-ink-700 dark:text-ink-300 uppercase tracking-wider mb-1.5">
                  Pays *
                </label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    id="store-country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 text-xs text-ink-900 dark:text-white focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/10 bg-warm-50/50 dark:bg-ink-950 cursor-pointer transition-colors"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c} className="dark:bg-ink-900">{c}</option>
                    ))}
                  </select>
                </div>
                {country === 'Autre' && (
                  <input
                    type="text"
                    placeholder="Précisez votre pays"
                    value={customCountry}
                    onChange={(e) => setCustomCountry(e.target.value)}
                    className="mt-2 w-full px-3 py-2 rounded-xl border border-ink-200 dark:border-ink-700 text-xs text-ink-900 dark:text-white placeholder:text-ink-400 focus:outline-none focus:border-brand-600 bg-warm-50/50 dark:bg-ink-950"
                  />
                )}
              </div>

              <div>
                <label htmlFor="store-city" className="block text-xs font-semibold text-ink-700 dark:text-ink-300 uppercase tracking-wider mb-1.5">
                  Ville *
                </label>
                <select
                  id="store-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 text-xs text-ink-900 dark:text-white focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/10 bg-warm-50/50 dark:bg-ink-950 cursor-pointer transition-colors"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c} className="dark:bg-ink-900">{c}</option>
                  ))}
                </select>
                {city === 'Autre' && (
                  <input
                    type="text"
                    placeholder="Précisez votre ville"
                    value={customCity}
                    onChange={(e) => setCustomCity(e.target.value)}
                    className="mt-2 w-full px-3 py-2 rounded-xl border border-ink-200 dark:border-ink-700 text-xs text-ink-900 dark:text-white placeholder:text-ink-400 focus:outline-none focus:border-brand-600 bg-warm-50/50 dark:bg-ink-950"
                  />
                )}
              </div>

              <div>
                <label htmlFor="store-quarter" className="block text-xs font-semibold text-ink-700 dark:text-ink-300 uppercase tracking-wider mb-1.5">
                  Quartier (optionnel)
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="store-quarter"
                    type="text"
                    placeholder="Nom du quartier..."
                    autoComplete="off"
                    spellCheck={false}
                    value={quarter}
                    onChange={(e) => setQuarter(e.target.value)}
                    className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 text-xs text-ink-900 dark:text-white placeholder:text-ink-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/10 bg-warm-50/50 dark:bg-ink-950 transition-colors"
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-ink-100 dark:border-ink-800">
              <label className="block text-xs font-semibold text-ink-700 dark:text-ink-300 uppercase tracking-wider mb-1">
                Comment préférez-vous être contacté ? *
              </label>
              <p className="text-[11px] text-ink-500 dark:text-ink-400 mb-3">
                Pour l'assistance technique, les conseils gratuits et vos futures options Pro :
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setContactPreference('whatsapp')}
                  className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                    contactPreference === 'whatsapp'
                      ? 'border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/30 ring-2 ring-emerald-600/20 shadow-xs'
                      : 'border-ink-200 dark:border-ink-700 hover:border-ink-300 bg-white dark:bg-ink-900'
                  }`}
                >
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    contactPreference === 'whatsapp' ? 'bg-emerald-600 text-white' : 'bg-warm-100 dark:bg-ink-800 text-ink-600 dark:text-ink-300'
                  }`}>
                    <MessageCircle className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-ink-950 dark:text-white block">Par WhatsApp</span>
                    <span className="text-[10px] text-ink-500 dark:text-ink-400">Direct et immédiat</span>
                  </div>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setContactPreference('email')}
                  className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                    contactPreference === 'email'
                      ? 'border-brand-600 bg-brand-50/60 dark:bg-brand-950/30 ring-2 ring-brand-600/20 shadow-xs'
                      : 'border-ink-200 dark:border-ink-700 hover:border-ink-300 bg-white dark:bg-ink-900'
                  }`}
                >
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    contactPreference === 'email' ? 'bg-brand-600 text-white' : 'bg-warm-100 dark:bg-ink-800 text-ink-600 dark:text-ink-300'
                  }`}>
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-ink-950 dark:text-white block">Par Email</span>
                    <span className="text-[10px] text-ink-500 dark:text-ink-400">Courrier électronique</span>
                  </div>
                </motion.button>
              </div>

              {/* Champ Email animé */}
              <AnimatePresence>
                {contactPreference === 'email' && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="mt-3 overflow-hidden"
                  >
                    <label htmlFor="contact-email" className="block text-xs font-medium text-ink-700 dark:text-ink-300 mb-1">
                      Votre adresse email de contact *
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="contact-email"
                        type="email"
                        required
                        placeholder="votre-boutique@gmail.com"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 text-xs text-ink-900 dark:text-white placeholder:text-ink-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/10 bg-warm-50/50 dark:bg-ink-950 transition-colors"
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            </>
            )}

            {currentStep === 4 && (
            <div className="pt-3 border-t border-ink-100 dark:border-ink-800">
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-ink-700 dark:text-ink-300 uppercase tracking-wider">
                  Votre code PIN secret *
                </label>
                {isPinMatch && (
                  <motion.span
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400"
                  >
                    <Check className="w-3 h-3" /> Codes conformes
                  </motion.span>
                )}
              </div>
              <p className="text-[11px] text-ink-500 dark:text-ink-400 mb-3">
                Un code à 4 chiffres (ex: 1234) pour accéder à votre espace marchand sur votre téléphone.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      required
                      maxLength={12}
                      placeholder="Code PIN (4 chiffres)"
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value)}
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 text-xs text-ink-900 dark:text-white placeholder:text-ink-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/10 bg-warm-50/50 dark:bg-ink-950 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin(!showPin)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-600 dark:hover:text-ink-200 cursor-pointer"
                    >
                      {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPin ? 'text' : 'password'}
                      inputMode="numeric"
                      required
                      maxLength={12}
                      placeholder="Confirmez le code PIN"
                      value={pinConfirm}
                      onChange={(e) => setPinConfirm(e.target.value)}
                      className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 text-xs text-ink-900 dark:text-white placeholder:text-ink-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/10 bg-warm-50/50 dark:bg-ink-950 transition-colors"
                    />
                  </div>
                </div>
              </div>
            </div>
            )}

            {currentStep === 5 && (
            <>
            <div className="pt-3 border-t border-ink-100 dark:border-ink-800">
              <label className="block text-xs font-semibold text-ink-700 dark:text-ink-300 uppercase tracking-wider mb-1">
                Choisissez votre formule de départ
              </label>
              <p className="text-[11px] text-ink-500 dark:text-ink-400 mb-3">
                Commencez gratuitement ou optez pour une formule avec plus de capacité.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Découverte */}
                <button
                  type="button"
                  onClick={() => setSelectedPlan('decouverte')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer relative ${
                    selectedPlan === 'decouverte'
                      ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/30 ring-1 ring-emerald-600'
                      : 'border-ink-200 dark:border-ink-800 hover:border-ink-300 dark:hover:border-ink-700 bg-warm-50/30 dark:bg-ink-950'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-ink-950 dark:text-white">Découverte</span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300">
                      0 FCFA
                    </span>
                  </div>
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">8 articles</p>
                  <p className="text-[10px] text-ink-500 dark:text-ink-400 mt-1">Catalogue WhatsApp gratuit à vie</p>
                </button>

                {/* Pro */}
                <button
                  type="button"
                  onClick={() => setSelectedPlan('pro')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer relative ${
                    selectedPlan === 'pro'
                      ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/30 ring-1 ring-emerald-600'
                      : 'border-ink-200 dark:border-ink-800 hover:border-ink-300 dark:hover:border-ink-700 bg-warm-50/30 dark:bg-ink-950'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-ink-950 dark:text-white">Plan Pro</span>
                    {isPromoValid ? (
                      <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <span className="line-through text-ink-400 mr-1">8 000</span>
                        5 000 FCFA
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold text-ink-700 dark:text-ink-300">
                        8 000 FCFA/an
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">30 articles</p>
                  <p className="text-[10px] text-ink-500 dark:text-ink-400 mt-1">Boutiques en croissance</p>
                </button>

                {/* Premium */}
                <button
                  type="button"
                  onClick={() => setSelectedPlan('premium')}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer relative ${
                    selectedPlan === 'premium'
                      ? 'border-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/30 ring-1 ring-emerald-600'
                      : 'border-ink-200 dark:border-ink-800 hover:border-ink-300 dark:hover:border-ink-700 bg-warm-50/30 dark:bg-ink-950'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-ink-950 dark:text-white">Premium</span>
                    {isPromoValid ? (
                      <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <span className="line-through text-ink-400 mr-1">20 000</span>
                        14 000 FCFA
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold text-ink-700 dark:text-ink-300">
                        20 000 FCFA/an
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">Articles illimités</p>
                  <p className="text-[10px] text-ink-500 dark:text-ink-400 mt-1">Grands catalogues</p>
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="promo-code" className="text-xs font-semibold text-ink-700 dark:text-ink-300 uppercase tracking-wider">
                  Code promo ou de parrainage (optionnel)
                </label>
                {isCheckingPromo && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-400">
                    <Loader2 className="w-3 h-3 animate-spin" /> Vérification...
                  </span>
                )}
                {isPromoValid && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    <Check className="w-3 h-3" /> -3 000 FCFA sur Pro / -6 000 FCFA sur Premium
                    {discountCheck.type === 'referral' ? ' (1ère année)' : ''}
                  </span>
                )}
                {isPromoInvalid && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    <AlertCircle className="w-3 h-3" /> Code introuvable ou inactif
                  </span>
                )}
              </div>
              <div className="relative">
                <Tag className="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="promo-code"
                  type="text"
                  placeholder="Ex: CODEPROMO"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-ink-200 dark:border-ink-700 text-xs font-mono uppercase text-ink-900 dark:text-white placeholder:text-ink-400 focus:outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/10 bg-warm-50/50 dark:bg-ink-950 transition-colors"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-ink-500 dark:text-ink-400">
                Un code partenaire valide réduit votre 1ère année d&apos;abonnement et rémunère le promoteur qui vous a recommandé.
              </p>
            </div>
            </>
            )}

            <div className="flex items-center justify-between gap-3 pt-5 border-t border-ink-100 dark:border-ink-800">
              {currentStep > 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentStep(previousStep(currentStep))}
                  className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded-xl border border-ink-200 dark:border-ink-700 bg-white dark:bg-ink-900 text-ink-700 dark:text-ink-200 text-xs font-semibold hover:bg-warm-100 dark:hover:bg-ink-800 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {t.register.back}
                </button>
              ) : (
                <span className="text-[11px] text-ink-400 dark:text-ink-500">{t.register.step1}</span>
              )}

              {currentStep < 5 ? (
                <button
                  key="wizard-next-button"
                  type="button"
                  disabled={!stepValid}
                  onClick={() => setCurrentStep(nextStep(currentStep))}
                  className="inline-flex items-center gap-1.5 min-h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {t.register.next}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  key="wizard-submit-button"
                  type="submit"
                  disabled={isSubmitting || !stepValid}
                  className="inline-flex items-center justify-center gap-2 min-h-11 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-wait"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{t.register.creating}</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {selectedPlan === 'decouverte'
                          ? 'Créer ma vitrine et obtenir mon lien'
                          : selectedPlan === 'pro'
                          ? `Créer ma vitrine · Plan Pro (${proPrice.toLocaleString('fr-FR')} FCFA/an)`
                          : `Créer ma vitrine · Plan Premium (${premiumPrice.toLocaleString('fr-FR')} FCFA/an)`}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Réassurance */}
            <div className="flex items-center justify-center gap-4 text-[11px] text-ink-500 dark:text-ink-400 pt-1">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Sans carte bancaire
              </span>
              <span>•</span>
              <span className="inline-flex items-center gap-1">
                <StoreIcon className="w-3.5 h-3.5 text-emerald-600" /> 8 articles inclus
              </span>
              <span>•</span>
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" /> Commandes WhatsApp
              </span>
            </div>

            {/* Lien connexion si déjà inscrit */}
            <div className="text-center pt-2 border-t border-ink-100 dark:border-ink-800">
              <p className="text-xs text-ink-500 dark:text-ink-400">
                Vous avez déjà une boutique enregistrée ?{' '}
                <button
                  type="button"
                  onClick={onNavigateToLogin}
                  className="font-semibold text-brand-700 dark:text-brand-400 hover:underline underline-offset-2 cursor-pointer"
                >
                  Se connecter à l'espace marchand
                </button>
              </p>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
