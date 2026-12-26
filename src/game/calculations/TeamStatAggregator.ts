import { GAME_CONFIG } from '../config/gameConfig';
import { ALL_STAT_KEYS, type StatKey, type StatVector } from '../models/types';
import { clamp, createZeroStats } from './AgentStatsService';

/**
 * Soma atributos efetivos dos agentes por dimensão, aplica bônus de equipe/sinergia
 * e opcionalmente preenche a maior lacuna de requisito (ex.: Arsenal de Apetrechos).
 * Cada dimensão é limitada ao teto configurado (10).
 */
export function aggregateTeamStats(
  individualStatsList: StatVector[],
  teamBonusStats?: Partial<StatVector>,
  requirements?: StatVector,
  tacticalGapFillPoints = 0,
): StatVector {
  if (individualStatsList.length === 0) {
    return createZeroStats();
  }

  const totals = createZeroStats();

  for (const stats of individualStatsList) {
    for (const key of ALL_STAT_KEYS) {
      totals[key] += stats[key];
    }
  }

  if (teamBonusStats) {
    for (const key of ALL_STAT_KEYS) {
      totals[key] += teamBonusStats[key] ?? 0;
    }
  }

  // Aplicar preenchimento tático de lacuna (antes do clamp final)
  if (tacticalGapFillPoints > 0 && requirements) {
    for (let i = 0; i < tacticalGapFillPoints; i++) {
      let biggestGapKey: StatKey | null = null;
      let biggestGapValue = 0;
      for (const key of ALL_STAT_KEYS) {
        const cappedCurrent = Math.min(totals[key], GAME_CONFIG.stats.max);
        const gap = requirements[key] - cappedCurrent;
        if (gap > biggestGapValue) {
          biggestGapValue = gap;
          biggestGapKey = key;
        }
      }
      if (biggestGapKey) {
        totals[biggestGapKey] += 1;
      }
    }
  }

  for (const key of ALL_STAT_KEYS) {
    totals[key] = clamp(totals[key], GAME_CONFIG.stats.min, GAME_CONFIG.stats.max);
  }

  return totals;
}
