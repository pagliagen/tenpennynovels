import cron from 'node-cron';
import { logger } from '@shared/utils/logger';
import { FinancialUtils } from './FinancialUtils';
import { CharacterFinances } from '../models/CharacterFinances';
import { accrueCredit } from '../utils/weeklyCredit';

/**
 * Rendita settimanale. A decidere chi ha diritto all'accredito è la scadenza
 * scritta sul record (`creditLine.nextResetDate`), non l'orario del cron: per
 * questo il controllo gira ogni ora e all'avvio, e rieseguirlo non raddoppia nulla.
 */
export class CreditLineResetService {
  private static isInitialized = false;

  static async initialize(): Promise<void> {
    if (this.isInitialized) return;
    this.isInitialized = true;

    cron.schedule('0 * * * *', () => void this.run());
    logger.info('✅ Weekly credit CRON job initialized (hourly check)');
    await this.run();
  }

  private static async run(): Promise<void> {
    try {
      await this.accrueDueCreditLines();
    } catch (error) {
      logger.error('Weekly credit accrual failed', { error });
    }
  }

  static async accrueDueCreditLines(now = new Date()): Promise<number> {
    const due = await CharacterFinances.find({ 'creditLine.nextResetDate': { $lte: now } })
      .select('creditLine')
      .lean();
    let updated = 0;

    for (const finances of due) {
      const next = accrueCredit(finances.creditLine, now);
      if (!next) continue;

      // Scrive solo se nel frattempo nessuno ha speso: altrimenti ci si riprova al giro dopo
      const result = await CharacterFinances.updateOne(
        {
          _id: finances._id,
          'creditLine.nextResetDate': finances.creditLine.nextResetDate,
          'creditLine.currentAvailable': finances.creditLine.currentAvailable
        },
        {
          $set: {
            'creditLine.currentAvailable': next.currentAvailable,
            'creditLine.nextResetDate': next.nextResetDate,
            'creditLine.lastResetDate': now
          }
        }
      );
      updated += result.modifiedCount;
    }

    if (updated > 0) logger.info('Weekly credit accrued', { characters: updated });
    return updated;
  }

  /** Avvio manuale da pannello: accredita solo le scadenze già maturate */
  static async triggerManualReset(): Promise<{ success: boolean; message: string; resetCount?: number }> {
    try {
      const resetCount = await this.accrueDueCreditLines();
      return { success: true, message: 'Rendite maturate accreditate', resetCount };
    } catch (error: unknown) {
      logger.error('Manual credit accrual failed', { error });
      return { success: false, message: 'Accredito delle rendite non riuscito' };
    }
  }

  static getStatus(): { isInitialized: boolean; nextResetDate: Date } {
    return {
      isInitialized: this.isInitialized,
      nextResetDate: FinancialUtils.getNextSundayMidnight()
    };
  }
}
