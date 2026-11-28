import { proratedPrice, type PlanId } from "./plans";

/** Commission parrain = 10 % du montant d'abonnement réellement encaissé. */
export const REFERRAL_COMMISSION_RATE = 0.1;

export function normalizeReferralCode(value: unknown): string {
  return String(value ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

export function generateReferralCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = '';
  for (const byte of bytes) {
    suffix += alphabet[byte % alphabet.length];
  }
  return `REF${suffix}`;
}

/** Codes générés (REF…) ou codes promo globaux : réduction affichée côté client. */
export function looksLikeDiscountCode(value: unknown): boolean {
  const code = normalizeReferralCode(value);
  if (!code) return false;
  return code.startsWith('REF') && code.length >= 6;
}

export function referralCommission(amountPaid: number): number {
  const amount = Math.max(0, Math.round(Number(amountPaid) || 0));
  if (amount <= 0) return 0;
  return Math.round(amount * REFERRAL_COMMISSION_RATE);
}

/**
 * Calcule le montant attendu d'un renouvellement en appliquant la réduction
 * parrain uniquement sur les 12 premiers mois (la 1ère année).
 */
export function calculateRenewalExpectedAmount(
  plan: PlanId,
  months: number,
  options: { hasGlobalPromo: boolean; hasFirstYearReferral: boolean },
): number {
  if (plan === 'decouverte') return 0;
  if (options.hasGlobalPromo) {
    return proratedPrice(plan, months, true);
  }
  if (options.hasFirstYearReferral) {
    const discountedMonths = Math.min(months, 12);
    const regularMonths = Math.max(0, months - 12);
    return (
      proratedPrice(plan, discountedMonths, true) +
      (regularMonths > 0 ? proratedPrice(plan, regularMonths, false) : 0)
    );
  }
  return proratedPrice(plan, months, false);
}
