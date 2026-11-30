import { proratedPrice, type PlanId } from "./plans";

export interface ReferralRateOptions {
  hasGlobalPromo: boolean;
  hasFirstYearReferral: boolean;
}

export function normalizeReferralCode(value: unknown): string {
  return String(value ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidReferralCode(value: unknown): boolean {
  return /^[A-Z0-9]{4,16}$/.test(normalizeReferralCode(value));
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

export function referralCommission(amountPaid: number, ratePct: number): number {
  const amount = Math.max(0, Math.round(Number(amountPaid) || 0));
  const rate = Math.max(0, Math.min(50, Math.round(Number(ratePct) || 0)));
  if (amount <= 0 || rate <= 0) return 0;
  return Math.round((amount * rate) / 100);
}

export function calculateRenewalExpectedAmount(
  plan: PlanId,
  months: number,
  options: ReferralRateOptions,
): number {
  if (plan === 'decouverte') return 0;
  if (options.hasGlobalPromo) return proratedPrice(plan, months, true);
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
