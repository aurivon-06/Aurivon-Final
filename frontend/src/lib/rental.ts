/**
 * Hardcoded Rental Pricing Configuration (Internal Preview)
 * Formula: total = days * RENTAL_X_FACTOR * cost
 *
 * Once approved by internal reviewers, these rates can be moved to
 * `marketplace_settings` in the Admin Panel.
 */
export const RENTAL_PROFIT_RATE = 0.04; // 4% platform & jeweller margin per day
export const RENTAL_DEPRECIATION_RATE = 0.03; // 3% wear, polishing & refurbishment per day
export const RENTAL_RISK_RATE = 0.03; // 3% damage / loss risk buffer per day

export const RENTAL_X_FACTOR = Number(
  (RENTAL_PROFIT_RATE + RENTAL_DEPRECIATION_RATE + RENTAL_RISK_RATE).toFixed(4)
); // 0.10 (10% of item cost per day)

export const MIN_RENTAL_DAYS = 1;
export const MAX_RENTAL_DAYS = 30;

export interface RentalQuote {
  days: number;
  xFactor: number;
  dailyRate: number;
  total: number;
}

export function clampRentalDays(days: number): number {
  if (!Number.isFinite(days)) return MIN_RENTAL_DAYS;
  return Math.min(MAX_RENTAL_DAYS, Math.max(MIN_RENTAL_DAYS, Math.round(days)));
}

export function calculateRentalQuote(cost: number, days: number): RentalQuote {
  const safeDays = clampRentalDays(days);
  const safeCost = Math.max(0, Number(cost) || 0);
  const dailyRate = Math.round(safeCost * RENTAL_X_FACTOR * 100) / 100;
  const total = Math.round(safeDays * RENTAL_X_FACTOR * safeCost * 100) / 100;

  return {
    days: safeDays,
    xFactor: RENTAL_X_FACTOR,
    dailyRate,
    total,
  };
}
