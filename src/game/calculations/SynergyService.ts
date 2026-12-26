import { GAME_CONFIG } from '../config/gameConfig';
import {
  ALL_STAT_KEYS,
  STAT_LABELS,
  type ActiveSynergySummary,
  type AgentState,
  type CallDefinition,
  type SocialIntelligenceState,
  type StatKey,
  type StatVector,
  type SynergyBonusMode,
  type SynergyDefinition,
} from '../models/types';
import { getPairAffinity, getPairAffinityKey } from '../systems/ProgressionService';
import { computePairPersonalityCompatibility } from '../systems/RomanceService';
import { classifyRivalryKind, getDirectedRelation } from '../systems/social/DirectedRelationService';
import { checkCondition, clamp, createZeroStats } from './AgentStatsService';

export interface SynergyEvaluationResult {
  activeSynergies: ActiveSynergySummary[];
  bonusChance: number;
  statBonuses: StatVector;
  travelReductionPct: number;
  workReductionPct: number;
  restReductionPct: number;
}

export function getSynergyLevelFromPoints(points: number): 0 | 1 | 2 | 3 {
  if (points >= GAME_CONFIG.affinity.duoComboTier3Min) return 3;
  if (points >= GAME_CONFIG.affinity.duoComboTier2Min) return 2;
  if (points >= GAME_CONFIG.affinity.duoComboTier1Min) return 1;
  return 0;
}

/**
 * Escala estritamente os atributos de uma sinergia de 'stats':
 * - Nv.1 (35+): +1 atributo total
 * - Nv.2 (68+): +2 atributos totais
 * - Nv.3 (95+): +3 atributos totais (TETO RIGOROSO: nunca passa de 3!)
 */
export function buildScaledSynergyStats(
  level: 1 | 2 | 3,
  primaryStat: StatKey,
  secondaryStat?: StatKey,
): Partial<StatVector> {
  const cappedTotal = Math.min(GAME_CONFIG.affinity.maxSynergyStatBonus, level);
  if (!secondaryStat || secondaryStat === primaryStat) {
    return { [primaryStat]: cappedTotal };
  }
  if (cappedTotal === 1) {
    return { [primaryStat]: 1 };
  }
  if (cappedTotal === 2) {
    return { [primaryStat]: 1, [secondaryStat]: 1 };
  }
  return { [primaryStat]: 2, [secondaryStat]: 1 };
}

/**
 * Escala estritamente a taxa de acerto de uma sinergia de 'chance':
 * - Nv.1 (35+): +8%
 * - Nv.2 (68+): +12% (+1–2% se química/interação alta)
 * - Nv.3 (95+): +16% (+1–2% se química/interação alta)
 */
export function computeScaledSynergyChance(
  level: 1 | 2 | 3,
  chanceChemistryBonus: number,
): number {
  if (level === 1) {
    return GAME_CONFIG.affinity.tier1ChanceBonus;
  }
  if (level === 2) {
    return Number((GAME_CONFIG.affinity.tier2ChanceBonus + chanceChemistryBonus).toFixed(3));
  }
  return Number((GAME_CONFIG.affinity.tier3ChanceBonus + chanceChemistryBonus).toFixed(3));
}

function formatStatBonusesText(bonuses: Partial<StatVector>): string {
  return ALL_STAT_KEYS.filter((k) => (bonuses[k] ?? 0) > 0)
    .map((k) => `+${bonuses[k]} ${STAT_LABELS[k]}`)
    .join(', ');
}

function getBestSharedStats(a: AgentState, b: AgentState): [StatKey, StatKey] {
  const ranked = [...ALL_STAT_KEYS].sort((k1, k2) => {
    const diff = b.stats[k2] + a.stats[k2] - (b.stats[k1] + a.stats[k1]);
    return diff !== 0 ? diff : k1.localeCompare(k2);
  });
  return [ranked[0] ?? 'combat', ranked[1] ?? 'vigor'];
}

/** Determina deterministicamente se uma sinergia universal de dupla dá 'stats' OU 'chance' (nunca ambos!) */
export function getDynamicPairBonusMode(idA: string, idB: string): SynergyBonusMode {
  const key = getPairAffinityKey(idA, idB);
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) % 997;
  }
  return hash % 2 === 0 ? 'stats' : 'chance';
}

/**
 * Avalia sinergias explícitas (`VICA_SYNERGIES`) e sinergias universais entre QUALQUER dupla:
 * - Exige >= 35 pontos de afinidade (os heróis precisam se conhecer primeiro!).
 * - Escala conforme o nível de sinergia (Nv.1 / Nv.2 / Nv.3) e a compatibilidade de personalidade/interações.
 * - Regra estrita: CADA sinergia dá OU Taxa de Acerto (+8% inicial) OU Atributos (+1 inicial, máx +3) — NUNCA ambos!
 * - Sem empilhamento duplo para o mesmo par entre sinergia nomeada e combo universal.
 */
export function evaluateSynergies(
  assignedAgentIds: string[],
  call: CallDefinition,
  synergies: readonly SynergyDefinition[],
  pairAffinities: Record<string, number> = {},
  agentMap?: Map<string, AgentState>,
  social?: SocialIntelligenceState,
): SynergyEvaluationResult {
  const uniqueIds = new Set(assignedAgentIds);
  const activeSynergies: ActiveSynergySummary[] = [];
  const appliedIds = new Set<string>();
  const coveredPairs = new Set<string>();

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

    const condMet = checkCondition(syn.condition, {
      teamSize: uniqueIds.size,
      call,
    });
    if (!condMet) continue;

    const isNegativeConflict = (syn.effect.successChanceFlat ?? 0) < 0;

    if (syn.requiredAgentIds.length === 2) {
      const [idA, idB] = syn.requiredAgentIds;
      const pairKey = getPairAffinityKey(idA, idB);
      const pts = getPairAffinity(pairAffinities, idA, idB);
      const rel = social?.heroPairs?.[pairKey];
      const dirAB = getDirectedRelation(social, idA, idB, pts);
      const dirBA = getDirectedRelation(social, idB, idA, pts);
      const isHostileRivalry =
        classifyRivalryKind(dirAB) === 'hostile' || classifyRivalryKind(dirBA) === 'hostile';
      const compat = computePairPersonalityCompatibility(idA, idB, rel);

      // Rivalidade hostil (ressentimento alto + baixa confiança) bloqueia sinergia positiva!
      if (!isNegativeConflict && isHostileRivalry) continue;

      // Conflitos negativos (ex.: Void vs Zap) só atuam enquanto ainda NÃO construíram sinergia (< 35)
      if (isNegativeConflict) {
        if (pts >= GAME_CONFIG.affinity.duoComboTier1Min) continue;
        appliedIds.add(syn.id);
        const pen = syn.effect.successChanceFlat ?? -0.06;
        bonusChance += pen;
        activeSynergies.push({
          id: syn.id,
          name: syn.name,
          description: syn.description,
          bonusChance: pen,
          bonusMode: 'chance',
          compatibilityLabel: compat.label,
        });
        continue;
      }

      const requiredMin = syn.minPairAffinity ?? GAME_CONFIG.affinity.duoComboTier1Min;
      if (pts < requiredMin) continue;

      const level = getSynergyLevelFromPoints(pts);
      if (level === 0) continue;

      appliedIds.add(syn.id);
      coveredPairs.add(pairKey);

      travelReductionPct += syn.effect.travelReductionPct ?? 0;
      workReductionPct += syn.effect.workReductionPct ?? 0;
      restReductionPct += syn.effect.restReductionPct ?? 0;

      const mode: SynergyBonusMode =
        syn.effect.bonusMode ??
        (syn.effect.primaryStat || syn.effect.statBonuses ? 'stats' : 'chance');

      if (mode === 'stats') {
        const agA = agentMap?.get(idA);
        const agB = agentMap?.get(idB);
        const [fallbackPrimary, fallbackSecondary] =
          agA && agB ? getBestSharedStats(agA, agB) : (['combat', 'vigor'] as [StatKey, StatKey]);
        const scaledStats = buildScaledSynergyStats(
          level,
          syn.effect.primaryStat ?? fallbackPrimary,
          syn.effect.secondaryStat ?? fallbackSecondary,
        );
        for (const k of ALL_STAT_KEYS) {
          statBonuses[k] += scaledStats[k] ?? 0;
        }
        activeSynergies.push({
          id: syn.id,
          name: `${syn.name} (Nv.${level})`,
          description: `Afinidade ${pts}/100 • ${compat.label}: ${formatStatBonusesText(scaledStats)} (apenas atributos, máx. +3).`,
          bonusChance: 0,
          statBonuses: scaledStats,
          bonusMode: 'stats',
          synergyLevel: level,
          compatibilityLabel: compat.label,
        });
      } else {
        const scaledChance = computeScaledSynergyChance(level, compat.chanceChemistryBonus);
        bonusChance += scaledChance;
        activeSynergies.push({
          id: syn.id,
          name: `${syn.name} (Nv.${level})`,
          description: `Afinidade ${pts}/100 • ${compat.label}: +${Math.round(scaledChance * 100)}% taxa de acerto (apenas chance).`,
          bonusChance: scaledChance,
          bonusMode: 'chance',
          synergyLevel: level,
          compatibilityLabel: compat.label,
        });
      }
      continue;
    }
  }

  // 2) Sinergias universais para QUALQUER par sem sinergia nomeada ativa
  const idList = [...uniqueIds];
  for (let i = 0; i < idList.length; i++) {
    for (let j = i + 1; j < idList.length; j++) {
      const idA = idList[i];
      const idB = idList[j];
      const pairKey = getPairAffinityKey(idA, idB);
      if (coveredPairs.has(pairKey)) continue;

      const pts = getPairAffinity(pairAffinities, idA, idB);
      const dirAB = getDirectedRelation(social, idA, idB, pts);
      const dirBA = getDirectedRelation(social, idB, idA, pts);
      const isHostileRivalry =
        classifyRivalryKind(dirAB) === 'hostile' || classifyRivalryKind(dirBA) === 'hostile';
      if (isHostileRivalry) {
        const agA = agentMap?.get(idA);
        const agB = agentMap?.get(idB);
        const pairLabel =
          agA && agB ? `${agA.codename} vs ${agB.codename}` : 'Atrito em Campo';
        bonusChance -= 0.04;
        activeSynergies.push({
          id: `hostile_friction_${idA}_${idB}`,
          name: `Atrito Hostil: ${pairLabel}`,
          description: 'Rivalidade hostil e ressentimento atrapalham a cooperação (-4% chance; sem sinergia positiva).',
          bonusChance: -0.04,
          bonusMode: 'chance',
          compatibilityLabel: 'Rivalidade Hostil',
        });
        continue;
      }

      const level = getSynergyLevelFromPoints(pts);
      if (level === 0) continue;

      const agA = agentMap?.get(idA);
      const agB = agentMap?.get(idB);
      const pairLabel =
        agA && agB ? `${agA.codename} + ${agB.codename}` : 'Dupla Sincronizada';
      const rel = social?.heroPairs?.[pairKey];
      const compat = computePairPersonalityCompatibility(idA, idB, rel);
      const mode = getDynamicPairBonusMode(idA, idB);

      if (mode === 'stats') {
        const [pStat, sStat] =
          agA && agB ? getBestSharedStats(agA, agB) : (['combat', 'vigor'] as [StatKey, StatKey]);
        const scaledStats = buildScaledSynergyStats(level, pStat, sStat);
        for (const k of ALL_STAT_KEYS) {
          statBonuses[k] += scaledStats[k] ?? 0;
        }
        activeSynergies.push({
          id: `duo_combo_t${level}_${idA}_${idB}`,
          name: `Sinergia de Dupla: ${pairLabel} (Nv.${level})`,
          description: `Afinidade ${pts}/100 • ${compat.label}: ${formatStatBonusesText(scaledStats)} (apenas atributos).`,
          bonusChance: 0,
          statBonuses: scaledStats,
          bonusMode: 'stats',
          synergyLevel: level,
          compatibilityLabel: compat.label,
          isAffinityCombo: true,
        });
      } else {
        const scaledChance = computeScaledSynergyChance(level, compat.chanceChemistryBonus);
        bonusChance += scaledChance;
        activeSynergies.push({
          id: `duo_combo_t${level}_${idA}_${idB}`,
          name: `Sinergia de Dupla: ${pairLabel} (Nv.${level})`,
          description: `Afinidade ${pts}/100 • ${compat.label}: +${Math.round(scaledChance * 100)}% taxa de acerto (apenas chance).`,
          bonusChance: scaledChance,
          bonusMode: 'chance',
          synergyLevel: level,
          compatibilityLabel: compat.label,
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
