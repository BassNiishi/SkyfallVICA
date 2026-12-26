import { clamp, getAffinityTier } from '../calculations/AgentStatsService';
import { GAME_CONFIG } from '../config/gameConfig';
import {
  ALL_STAT_KEYS,
  type AffinityChangeEntry,
  type AgentState,
  type SocialIntelligenceState,
  type StatKey,
} from '../models/types';
import type { RandomFn } from './ProbabilityResolver';
import { computePairPersonalityCompatibility } from './RomanceService';

/** Chave canônica ordenada para afinidade entre dois agentes quaisquer */
export function getPairAffinityKey(agentA: string, agentB: string): string {
  return agentA < agentB ? `${agentA}::${agentB}` : `${agentB}::${agentA}`;
}

export function getPairAffinity(
  pairAffinities: Record<string, number> | undefined,
  agentA: string,
  agentB: string,
): number {
  if (!pairAffinities || agentA === agentB) return 0;
  return pairAffinities[getPairAffinityKey(agentA, agentB)] ?? 0;
}

export function setPairAffinity(
  pairAffinities: Record<string, number>,
  agentA: string,
  agentB: string,
  value: number,
): Record<string, number> {
  if (agentA === agentB) return pairAffinities;
  const key = getPairAffinityKey(agentA, agentB);
  return {
    ...pairAffinities,
    [key]: clamp(Math.round(value), 0, GAME_CONFIG.affinity.maxPoints),
  };
}

/**
 * Sincroniza `agent.affinity` com o mapa global `pairAffinities` APENAS para heróis que estão no elenco atual.
 * Garante que nunca exista afinidade gerada com heróis ausentes (ex.: Touchdown fora da equipe).
 */
export function syncAgentAffinitiesFromPairs(
  agents: AgentState[],
  pairAffinities: Record<string, number>,
): AgentState[] {
  const rosterIds = agents.map((a) => a.id);
  return agents.map((agent) => {
    const synced: Record<string, number> = {};
    for (const mateId of rosterIds) {
      if (mateId === agent.id) continue;
      const pts = getPairAffinity(pairAffinities, agent.id, mateId);
      if (pts > 0) {
        synced[mateId] = pts;
      }
    }
    return {
      ...agent,
      affinity: synced,
    };
  });
}

export function getXpNeededForLevel(level: number): number {
  const safeLevel = Math.max(0, level);
  return (
    GAME_CONFIG.progression.baseXpForLevelZero +
    safeLevel * GAME_CONFIG.progression.xpIncrementPerLevel
  );
}

export function getDispatcherXpNeeded(rank: number): number {
  return (
    GAME_CONFIG.progression.dispatcherBaseXp +
    (Math.max(1, rank) - 1) * GAME_CONFIG.progression.dispatcherXpIncrement
  );
}

export interface AgentXpResult {
  updatedAgent: AgentState;
  xpGained: number;
  leveledUp: boolean;
  levelsGained: number;
  newLevel: number;
  unlockedAbilities: string[];
  randomStatsGained: StatKey[];
}

export function grantAgentExperience(
  agent: AgentState,
  amount: number,
  randomFn: RandomFn = Math.random,
): AgentXpResult {
  const safeXp = Math.max(0, Math.round(amount));
  if (agent.level >= GAME_CONFIG.progression.maxLevel) {
    return {
      updatedAgent: agent,
      xpGained: 0,
      leveledUp: false,
      levelsGained: 0,
      newLevel: agent.level,
      unlockedAbilities: [],
      randomStatsGained: [],
    };
  }

  let experience = agent.experience + safeXp;
  let level = agent.level;
  let unspentStatPoints = agent.unspentStatPoints;
  let levelsGained = 0;
  const previousLevel = agent.level;
  const nextStats = { ...agent.stats };
  const randomStatsGained: StatKey[] = [];

  while (
    level < GAME_CONFIG.progression.maxLevel &&
    experience >= getXpNeededForLevel(level)
  ) {
    experience -= getXpNeededForLevel(level);
    level += 1;
    levelsGained += 1;

    if (agent.randomStatOnLevelUp) {
      const candidates = ALL_STAT_KEYS.filter((k) => nextStats[k] < GAME_CONFIG.stats.max);
      if (candidates.length > 0) {
        const idx = Math.min(candidates.length - 1, Math.floor(randomFn() * candidates.length));
        const chosen = candidates[idx];
        nextStats[chosen] += 1;
        randomStatsGained.push(chosen);
      }
    } else {
      unspentStatPoints += GAME_CONFIG.progression.statPointsPerLevel;
    }
  }

  if (level >= GAME_CONFIG.progression.maxLevel) {
    experience = 0;
  }

  const unlockedAbilities = agent.abilities
    .filter((ab) => ab.unlockLevel > previousLevel && ab.unlockLevel <= level)
    .map((ab) => ab.name);

  return {
    updatedAgent: {
      ...agent,
      stats: nextStats,
      experience,
      level,
      unspentStatPoints,
    },
    xpGained: safeXp,
    leveledUp: levelsGained > 0,
    levelsGained,
    newLevel: level,
    unlockedAbilities,
    randomStatsGained,
  };
}

export function spendStatPoint(agent: AgentState, statKey: StatKey): AgentState | null {
  if (agent.randomStatOnLevelUp) return null;
  if (agent.unspentStatPoints <= 0) return null;
  if (agent.stats[statKey] >= GAME_CONFIG.stats.max) return null;

  return {
    ...agent,
    stats: {
      ...agent.stats,
      [statKey]: agent.stats[statKey] + 1,
    },
    unspentStatPoints: agent.unspentStatPoints - 1,
  };
}

export function grantDispatcherExperience(
  currentXp: number,
  currentRank: number,
  amount: number,
): { dispatcherXp: number; dispatcherRank: number } {
  let xp = currentXp + Math.max(0, Math.round(amount));
  let rank = currentRank;
  while (xp >= getDispatcherXpNeeded(rank)) {
    xp -= getDispatcherXpNeeded(rank);
    rank += 1;
  }
  return { dispatcherXp: xp, dispatcherRank: rank };
}

/**
 * Aplica ganho de afinidade universal entre TODOS os pares de heróis que atuaram juntos!
 * Sincroniza `agent.affinity` automaticamente (inclusive para o Touchdown se ele participou).
 */
export function applyMissionAffinityGains(
  agents: AgentState[],
  pairAffinities: Record<string, number>,
  participatingIds: string[],
  success: boolean,
  isBossVictory = false,
  social?: SocialIntelligenceState,
): {
  updatedAgents: AgentState[];
  updatedPairAffinities: Record<string, number>;
  changes: AffinityChangeEntry[];
} {
  if (participatingIds.length < 2) {
    return { updatedAgents: agents, updatedPairAffinities: pairAffinities, changes: [] };
  }

  const baseDelta = isBossVictory
    ? GAME_CONFIG.affinity.gainOnBossVictory
    : success
      ? GAME_CONFIG.affinity.gainOnSuccess
      : GAME_CONFIG.affinity.gainOnFailure;

  const agentMap = new Map(agents.map((a) => [a.id, a]));
  let nextPairs = { ...pairAffinities };
  const changes: AffinityChangeEntry[] = [];

  for (let i = 0; i < participatingIds.length; i++) {
    for (let j = i + 1; j < participatingIds.length; j++) {
      const idA = participatingIds[i];
      const idB = participatingIds[j];
      const agA = agentMap.get(idA);
      const agB = agentMap.get(idB);
      if (!agA || !agB) continue;

      const pairKey = getPairAffinityKey(idA, idB);
      const compat = computePairPersonalityCompatibility(idA, idB, social?.heroPairs?.[pairKey]);
      const delta = Math.max(1, Math.round(baseDelta * compat.affinityGainMultiplier));

      const prev = getPairAffinity(nextPairs, idA, idB);
      const next = clamp(prev + delta, 0, GAME_CONFIG.affinity.maxPoints);
      const actualDelta = next - prev;
      if (actualDelta <= 0) continue;

      nextPairs = setPairAffinity(nextPairs, idA, idB, next);
      changes.push({
        fromAgentId: idA,
        fromCodename: agA.codename,
        toAgentId: idB,
        toCodename: agB.codename,
        delta: actualDelta,
        newValue: next,
        previousTier: getAffinityTier(prev).level,
        newTier: getAffinityTier(next).level,
      });
    }
  }

  const updatedAgents = syncAgentAffinitiesFromPairs(agents, nextPairs);
  return { updatedAgents, updatedPairAffinities: nextPairs, changes };
}
