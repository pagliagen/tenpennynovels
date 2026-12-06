import type { SuccessDegree } from '@modules/game/utils/successDegrees';

const RANK: Record<SuccessDegree, number> = { fumble: 0, failure: 0, normal: 1, hard: 2, extreme: 3, critical: 4 };

/**
 * Cosa percepisce chi si difende da una bugia (regolamento, scontri sociali):
 * conta la differenza fra i gradi di successo, non il solo grado del difensore.
 * `none` se la bugia riesce o se anche la difesa fallisce.
 */
export function lieDetection(
  attack: SuccessDegree,
  defense: SuccessDegree,
  attackerWins: boolean
): 'none' | 'suspicion' | 'certainty' {
  if (attackerWins || RANK[defense] === 0) return 'none';
  if (defense === 'critical' || RANK[defense] - RANK[attack] >= 2) return 'certainty';
  return 'suspicion';
}
