/**
 * Weapon Service
 *
 * Centralized weapon resolution for combat system.
 * Priority order:
 * 1. CharacterInventory.isEquipped flag (preferred)
 * 2. Character.equipment array (legacy fallback)
 * 3. Nessuna arma: chi chiama ripiega sulle mani nude
 */

import { Character } from '@core/character/models/Character';
import { CharacterInventory, Item } from '@features/oggetti/api';
import { logger } from '../logger';
import type { WeaponProfile } from '../utils/damageCalculator';

export class WeaponService {
  /**
   * Tutte le armi equipaggiate: quale si usa lo decide l'abilità d'attacco.
   * Letta a ogni colpo, senza cache: chi cambia arma deve vederlo subito.
   */
  static async getEquippedWeapons(characterId: string): Promise<WeaponProfile[]> {
    try {
      // CharacterInventory (preferred - has isEquipped flag)
      const inventory = await CharacterInventory.findOne({ characterId }).lean();
      let itemIds: unknown[] = (inventory?.items ?? [])
        .filter((item: any) => item.isEquipped)
        .map((item: any) => item.itemId);

      // Fallback: Character.equipment array (legacy support)
      if (itemIds.length === 0) {
        const character = await Character.findById(characterId).select('equipment').lean();
        itemIds = character?.equipment ?? [];
      }
      if (itemIds.length === 0) return [];

      const items = await Item.find({ _id: { $in: itemIds as string[] }, category: 'weapons' })
        .select('name weaponStats')
        .lean();

      return items
        .filter((item: any) => item.weaponStats?.damageFormula && item.weaponStats?.skill)
        .map((item: any) => ({
          name: item.name,
          skill: item.weaponStats.skill,
          damageFormula: item.weaponStats.damageFormula,
          applyBonusDamage: Boolean(item.weaponStats.applyBonusDamage),
          halfBonusDamage: Boolean(item.weaponStats.halfBonusDamage)
        }));
    } catch (error) {
      logger.error('[WeaponService] Error getting equipped weapons:', error);
      return []; // Graceful degradation - mani nude
    }
  }
}
