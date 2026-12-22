import React, { useState } from 'react';
import { Store } from '../types';
import { dbService } from '../services/db';
import { toast } from 'sonner';
import { useLanguage } from '../utils/i18n';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  Loader2,
  ShieldCheck,
  Store as StoreIcon,
} from 'lucide-react';

const SUPPORT_WHATSAPP = '237681266058';
const SUPPORT_EMAIL = 'vitrineexpress15@gmail.com';

interface MerchantLoginViewProps {
  onLoginSuccess: (store: Store) => void;
  onBack: () => void;
}

export const MerchantLoginView: React.FC<MerchantLoginViewProps> = ({
  onLoginSuccess,
  onBack,
}) => {
  const { t, language } = useLanguage();
  const [identifier, setIdentifier] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!identifier.trim() || !pinCode.trim()) {
      setError(
        language === 'fr'
          ? 'Renseignez le nom de votre boutique (ou votre numéro WhatsApp) et votre code PIN.'
          : 'Please enter your store name (or WhatsApp number) and PIN code.',
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await dbService.loginMerchant(identifier.trim(), pinCode.trim(), rememberDevice);
      if (!result.success || !result.store) {
        setError(result.error ?? t.merchant.loginError);
        toast.error(result.error ?? t.merchant.loginError);
        return;
      }
      onLoginSuccess(result.store);
    } finally {
      setIsSubmitting(false);
    }
  };

  const featurePoints =
    language === 'fr'
      ? [
          'Un catalogue clair, pensé pour WhatsApp',
          'Les arrivages affichés avec leur date',
          'Un lien et un QR code à partager',
        ]
      : [
          'A clean catalog, built for WhatsApp',
          'Restock dates displayed for your customers',
          'A shareable link and QR code',
        ];

  const canRequestPinReset = identifier.trim().length > 0;
  const forgotPinUrl = `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(
    t.merchant.forgotPinMessage.replace(
      '{identifier}',
      canRequestPinReset ? ` « ${identifier.trim()} »` : '',
    ),
  )}`;

  return (
    <div className="flex-1 min-h-[calc(100vh-3.5rem)] grid lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-ink-950 text-white p-10 xl:p-14">
        <div className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-brand-500/15 blur-3xl" />
        <div className="absolute bottom-0 -left-24 w-80 h-80 rounded-full bg-amber-400/10 blur-3xl" />

        <div className="relative">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/5 border border-white/10 text-[11px] font-medium text-white/70">
            <ShieldCheck className="w-3.5 h-3.5 text-brand-400" />
            {t.merchant.loginTitle}
          </div>
          <h1 className="font-display font-bold text-4xl xl:text-5xl leading-[1.1] tracking-tight mt-6 max-w-md">
            {language === 'fr' ? (
              <>
                Votre boutique,
                <br />
                <span className="text-brand-400">toujours à jour.</span>
              </>
            ) : (
              <>
                Your store,
                <br />
                <span className="text-brand-400">always up to date.</span>
              </>
            )}
          </h1>
          <p className="text-sm text-white/55 leading-relaxed mt-5 max-w-sm">
            {t.merchant.loginSubtitle}
          </p>
        </div>

        <div className="relative space-y-4 max-w-sm">
          {featurePoints.map((item) => (
            <div key={item} className="flex items-start gap-3 text-sm text-white/70">
              <span className="w-5 h-5 rounded-full bg-brand-500/20 text-brand-300 flex items-center justify-center shrink-0 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-brand-400" />
              </span>
              {item}
            </div>
          ))}
        </div>
      </section>

      <section className="flex items-center justify-center bg-warm-50 dark:bg-ink-950 px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-500 hover:text-ink-950 dark:hover:text-white transition-colors mb-6 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {language === 'fr' ? "Retour à l'accueil" : 'Back to home'}
          </button>

          <div className="bg-white dark:bg-ink-900 rounded-3xl border border-ink-100 dark:border-ink-800 shadow-elevated p-6 sm:p-8">
            <div className="w-12 h-12 rounded-2xl bg-brand-50 text-brand-700 border border-brand-100 flex items-center justify-center mb-5">
              <StoreIcon className="w-6 h-6" />
            </div>

            <h2 className="font-display font-bold text-2xl text-ink-950 dark:text-white tracking-tight">
              {language === 'fr' ? 'Espace gérant' : 'Merchant portal'}
            </h2>
            <p className="text-xs text-ink-500 mt-1.5 leading-relaxed">
              {language === 'fr'
                ? 'Connectez-vous avec le nom de votre boutique (ou votre numéro WhatsApp) et votre code PIN secret.'
                : 'Sign in with your store name (or WhatsApp number) and your secret PIN code.'}
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-ink-600 uppercase tracking-wider mb-1.5">
                  {t.merchant.licenseKeyLabel}
                </label>
                <div className="relative">
                  <StoreIcon className="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={identifier}
                    onChange={(event) => setIdentifier(event.target.value)}
                    placeholder={t.merchant.licenseKeyPlaceholder}
                    autoCapitalize="characters"
                    autoComplete="username"
                    spellCheck={false}
                    className="w-full pl-10 pr-3.5 py-3 rounded-xl border border-ink-200 dark:border-ink-700 bg-white dark:bg-ink-800 text-sm text-ink-950 dark:text-ink-100 font-medium tracking-wide outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/10 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-ink-600 uppercase tracking-wider mb-1.5">
                  {t.merchant.pinLabel}
                </label>
                <div className="relative">
                  <LockKeyhole className="w-4 h-4 text-ink-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPin ? 'text' : 'password'}
                    value={pinCode}
                    onChange={(event) => setPinCode(event.target.value)}
                    placeholder={t.merchant.pinPlaceholder}
                    autoComplete="current-password"
                    inputMode="numeric"
                    className="w-full pl-10 pr-11 py-3 rounded-xl border border-ink-200 dark:border-ink-700 bg-white dark:bg-ink-800 text-sm text-ink-950 dark:text-ink-100 font-mono tracking-[0.25em] outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-600/10 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((visible) => !visible)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-ink-400 hover:text-ink-700 cursor-pointer"
                    aria-label={showPin
                      ? (language === 'fr' ? 'Masquer le code PIN' : 'Hide PIN code')
                      : (language === 'fr' ? 'Afficher le code PIN' : 'Show PIN code')}
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={!canRequestPinReset}
                  onClick={() => window.open(forgotPinUrl, '_blank', 'noopener,noreferrer')}
                  className={`inline-flex items-center gap-1.5 mt-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                    canRequestPinReset
                      ? 'text-brand-700 hover:text-brand-900 cursor-pointer'
                      : 'text-ink-400 cursor-not-allowed'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {t.merchant.forgotPin}
                </button>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-ink-600 dark:text-ink-300 select-none cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(event) => setRememberDevice(event.target.checked)}
                  className="w-4 h-4 rounded border-ink-300 text-brand-600 focus:ring-brand-600/40 accent-brand-600 cursor-pointer"
                />
                {language === 'fr' ? 'Se souvenir de moi sur cet appareil' : 'Remember me on this device'}
              </label>

              {error && (
                <div className="px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-ink-950 dark:bg-brand-600 hover:bg-black dark:hover:bg-brand-500 text-white text-sm font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t.merchant.loginLoading}
                  </>
                ) : (
                  t.merchant.loginBtn
                )}
              </button>
            </form>

            <p className="text-[11px] text-ink-400 mt-5 leading-relaxed">
              {language === 'fr'
                ? 'Vos accès sont confidentiels. Si vous les avez perdus, contactez l\'équipe VitrineExpress pour les récupérer.'
                : 'Your credentials are confidential. If you have lost them, contact the VitrineExpress team to recover them.'}{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="underline underline-offset-2 hover:text-ink-600"
              >
                {SUPPORT_EMAIL}
              </a>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
