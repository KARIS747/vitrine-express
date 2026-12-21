import { PLANS } from "./plans";

export const TRIAL_DAYS = 30;
const DAY_MS = 24 * 3600 * 1000;

export function trialEndDate(from: Date = new Date()): string {
  return new Date(from.getTime() + TRIAL_DAYS * DAY_MS).toISOString();
}

export function trialDaysLeft(trialEndsAt: unknown): number {
  const value = String(trialEndsAt ?? "").trim();
  if (!value) return 0;
  const target = new Date(value).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.max(0, Math.ceil((target - Date.now()) / DAY_MS));
}

/*
 * Rétrogradation douce à la fin de l'essai Pro : la boutique repasse au quota
 * Découverte (8 articles) sans perdre ses produits, sa vitrine ni l'accès au
 * tableau de bord. Les boutiques payantes ne sont jamais concernées : leur
 * trial_ends_at est effacé dès qu'un paiement est enregistré.
 */
export async function expireTrialIfNeeded(db: any, store: any): Promise<any> {
  const trialEndsAt = String(store?.trial_ends_at ?? "").trim();
  if (!trialEndsAt || trialEndsAt > new Date().toISOString()) return store;

  const currentQuota = Number(store?.max_products) || 0;
  const nextQuota = Math.min(currentQuota, PLANS.decouverte.maxProducts);

  try {
    if (currentQuota > PLANS.decouverte.maxProducts) {
      await db.batch([
        db
          .prepare(`
            UPDATE stores
            SET max_products = ?, trial_ends_at = NULL, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
          `)
          .bind(nextQuota, store.id),
        db
          .prepare(`UPDATE licenses SET max_products = ? WHERE store_id = ?`)
          .bind(nextQuota, store.id),
      ]);
    } else {
      await db
        .prepare(`UPDATE stores SET trial_ends_at = NULL WHERE id = ?`)
        .bind(store.id)
        .run();
    }
  } catch {
    // La rétrogradation ne doit jamais bloquer la connexion.
  }

  return { ...store, max_products: nextQuota, trial_ends_at: null };
}
