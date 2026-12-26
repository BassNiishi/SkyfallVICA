import { GAME_CONFIG } from '../config/gameConfig';
import {
  ALL_STAT_KEYS,
  STAT_LABELS,
  type ActiveSynergySummary,
  type AgentState,
  type CallDefinition,
  type StatKey,
  type StatVector,
  type SynergyDefinition,
} from '../models/types';
import { getPairAffinity } from '../systems/ProgressionService';
import { checkCondition, clamp, createZeroStats } from './AgentStatsService';

export interface SynergyEvaluationResult {
  activeSynergies: ActiveSynergySummary[];
  bonusChance: number;
  statBonuses: StatVector;
  travelReductionPct: number;
  workReductionPct: number;
  restReductionPct: number;
}

function getBestSharedStat(a: AgentState, b: AgentState): StatKey {
  let best: StatKey = 'combat';
  let bestSum = -1;
  for (const k of ALL_STAT_KEYS) {
    const s = a.stats[k] + b.stats[k];
    if (s > bestSum) {
      bestSum = s;
      best = k;
    }
  }
  return best;
}

/**
 * Avalia:
 * 1) Sinergias explícitas configuradas em `VICA_SYNERGIES` (respeitando `minPairAffinity` quando existir).
 * 2) Skills em Conjunto (Combo) geradas automaticamente pela **Afinidade Universal** entre QUALQUER dupla
 *    presente na equipe (>= 30: Sincronia de Dupla; >= 65: Técnica Combinada)!
 */
export function evaluateSynergies(
  assignedAgentIds: string[],
  call: CallDefinition,
  synergies: readonly SynergyDefinition[],
  pairAffinities: Record<string, number> = {},
  agentMap?: Map<string, AgentState>,
): SynergyEvaluationResult {
  const uniqueIds = new Set(assignedAgentIds);
  const activeSynergies: ActiveSynergySummary[] = [];
  const appliedIds = new Set<string>();

  let bonusChance = 0;
  const statBonuses = createZeroStats();
  let travelReductionPct = 0;
  let workReductionPct = 0;
  let restReductionPct = 0;

  // 1) Sinergias explícitas
  for (const syn of synergies) {
    if (appliedIds.has(syn.id)) continue;

    const hasAllMembers = syn.requiredAgentIds.every((id) => uniqueIds.has(id));
    if (!hasAllMembers) continue;

    if (syn.minPairAffinity && syn.requiredAgentIds.length === 2) {
      const pts = getPairAffinity(pairAffinities, syn.requiredAgentIds[0], syn.requiredAgentIds[1]);
      if (pts < syn.minPairAffinity) continue;
    }

    const condMet = checkCondition(syn.condition, {
      teamSize: uniqueIds.size,
      call,
    });
    if (!condMet) continue;

    appliedIds.add(syn.id);
    const chanceVal = syn.effect.successChanceFlat ?? 0;
    bonusChance += chanceVal;
    travelReductionPct += syn.effect.travelReductionPct ?? 0;
    workReductionPct += syn.effect.workReductionPct ?? 0;
    restReductionPct += syn.effect.restReductionPct ?? 0;

    if (syn.effect.statBonuses) {
      for (const key of ALL_STAT_KEYS) {
        statBonuses[key] += syn.effect.statBonuses[key] ?? 0;
      }
    }

    activeSynergies.push({
      id: syn.id,
      name: syn.name,
      description: syn.description,
      bonusChance: chanceVal,
    });
  }

  // 2) Skills em Conjunto universais desbloqueadas por Afinidade entre QUALQUER par na equipe
  const idList = [...uniqueIds];
  for (let i = 0; i < idList.length; i++) {
    for (let j = i + 1; j < idList.length; j++) {
      const idA = idList[i];
      const idB = idList[j];
      const pts = getPairAffinity(pairAffinities, idA, idB);
      if (pts < GAME_CONFIG.affinity.duoComboTier1Min) continue;

      const agA = agentMap?.get(idA);
      const agB = agentMap?.get(idB);
      const pairLabel =
        agA && agB ? `${agA.codename} + ${agB.codename}` : 'Dupla Sincronizada';
      const comboStat = agA && agB ? getBestSharedStat(agA, agB) : 'combat';

      if (pts >= GAME_CONFIG.affinity.duoComboTier2Min) {
        bonusChance += 0.07;
        statBonuses[comboStat] += 1;
        workReductionPct += 0.08;
        activeSynergies.push({
          id: `duo_combo_t2_${idA}_${idB}`,
          name: `Skill em Conjunto: ${pairLabel} (Nv.2)`,
          description: `Afinidade ${pts}/100: técnica combinada concede +1 ${STAT_LABELS[comboStat]}, -8% execução e +7% de chance.`,
          bonusChance: 0.07,
          isAffinityCombo: true,
        });
      } else {
        bonusChance += 0.04;
        statBonuses[comboStat] += 1;
        activeSynergies.push({
          id: `duo_combo_t1_${idA}_${idB}`,
          name: `Sincronia em Dupla: ${pairLabel} (Nv.1)`,
          description: `Afinidade ${pts}/100: cobertura mútua concede +1 ${STAT_LABELS[comboStat]} e +4% de chance.`,
          bonusChance: 0.04,
          isAffinityCombo: true,
        });
      }
    }
  }

  return {
    activeSynergies,
    bonusChance,
    statBonuses,
    travelReductionPct: clamp(travelReductionPct, 0, 0.5),
    workReductionPct: clamp(workReductionPct, 0, 0.5),
    restReductionPct: clamp(restReductionPct, 0, 0.5),
  };
}
