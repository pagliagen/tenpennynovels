/** La rendita non spesa si accumula fino a questo numero di settimane */
export const MAX_ACCUMULATED_WEEKS = 4;

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const creditCap = (maxWeekly: number): number => maxWeekly * MAX_ACCUMULATED_WEEKS;

export interface CreditState {
  maxWeekly: number;
  currentAvailable: number;
  nextResetDate: Date;
}

/**
 * Accredita le settimane scadute, comprese quelle perse a server spento.
 * `null` se non è ancora scaduto nulla. Un saldo già oltre il tetto non cala.
 */
export function accrueCredit(
  credit: CreditState,
  now: Date
): { currentAvailable: number; nextResetDate: Date; weeks: number } | null {
  const overdue = now.getTime() - credit.nextResetDate.getTime();
  if (overdue < 0) return null;

  const weeks = Math.floor(overdue / WEEK_MS) + 1;
  const accrued = Math.min(credit.currentAvailable + weeks * credit.maxWeekly, creditCap(credit.maxWeekly));
  return {
    weeks,
    currentAvailable: Math.max(credit.currentAvailable, accrued),
    nextResetDate: new Date(credit.nextResetDate.getTime() + weeks * WEEK_MS)
  };
}
