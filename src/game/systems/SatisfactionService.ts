import { clamp } from '../calculations/AgentStatsService';
import { GAME_CONFIG } from '../config/gameConfig';
import {
  ALL_STAT_KEYS,
  type AgentState,
  type CallInstance,
  type FacilityLevels,
  type LoyaltyTier,
  type SlotAssignment,
  type StatKey,
} from '../models/types';
import { computeFacilityBonuses } from './FacilityService';

export function getLoyaltyTier(satisfaction: number): LoyaltyTier {
  const { loyal, stable, discontent } = GAME_CONFIG.satisfaction.thresholds;
  if (satisfaction >= loyal) return 'loyal';
  if (satisfaction >= stable) return 'stable';
  if (satisfaction >= discontent) return 'discontent';
  return 'insubordinate';
}

export const LOYALTY_LABELS: Record<LoyaltyTier, string> = {
  loyal: 'Leal',
  stable: 'Estável',
  discontent: 'Descontente',
  insubordinate: 'Insubordinado',
};

export function getSatisfactionChanceModifier(agent: AgentState): number {
  const tier = getLoyaltyTier(agent.satisfaction);
  switch (tier) {
    case 'loyal':
      return GAME_CONFIG.satisfaction.loyalChanceBonus;
    case 'stable':
      return 0;
    case 'discontent':
      return GAME_CONFIG.satisfaction.discontentChancePenalty;
    case 'insubordinate':
      return GAME_CONFIG.satisfaction.insubordinateChancePenalty;
  }
}

export function getAgentBestStatKey(agent: AgentState): StatKey {
  let bestKey: StatKey = 'combat';
  let bestVal = -1;
  for (const key of ALL_STAT_KEYS) {
    if (agent.stats[key] > bestVal) {
      bestVal = agent.stats[key];
      bestKey = key;
    }
  }
  return bestKey;
}

/**
 * Verifica se a recusa/insubordinação de um agente está sendo contornada por liderança ou incentivo:
 * - Trevor "General" Blake no Slot 1 (Comando) impõe disciplina militar; OU
 * - Nick "Touchdown" Rossi na mesma equipe com afinidade >= 50 (Sintonia) convence o colega; OU
 * - Pedro Martins ("Pedro Pedreiro") na mesma equipe (quando não insubordinado) incentiva os colegas
 *   com camaradagem trabalhadora (principal mecânica de cooperação na campanha Os Piores!).
 */
export function isInsubordinationOverridden(
  agent: AgentState,
  assignments: SlotAssignment[],
  agentMap: Map<string, AgentState>,
): { overridden: boolean; reason?: string } {
  const hasTrevorInSlot0 = assignments.some(
    (a) => a.agentId === 'agent_trevor' && a.slot === 0 && a.agentId !== agent.id,
  );
  if (hasTrevorInSlot0) {
    return {
      overridden: true,
      reason: `General no Comando impôs disciplina e convenceu ${agent.codename} a cooperar.`,
    };
  }

  const nickAssignment = assignments.find(
    (a) => a.agentId === 'agent_nick' && a.agentId !== agent.id,
  );
  if (nickAssignment) {
    const nick = agentMap.get('agent_nick');
    if (nick && (nick.affinity[agent.id] ?? 0) >= 50) {
      return {
        overridden: true,
        reason: `Sintonia com Touchdown convenceu ${agent.codename} a entrar em campo.`,
      };
    }
  }

  const pedroAssignment = assignments.find(
    (a) => a.agentId === 'agent_pedro' && a.agentId !== agent.id,
  );
  if (pedroAssignment) {
    const pedro = agentMap.get('agent_pedro');
    if (pedro && getLoyaltyTier(pedro.satisfaction) !== 'insubordinate') {
      return {
        overridden: true,
        reason: `Incentivo do Pedro Pedreiro convenceu ${agent.codename} a dar uma força na ocorrência.`,
      };
    }
  }

  return { overridden: false };
}

/**
 * Monta o texto contextual de como contornar insubordinação mostrando APENAS os líderes/incentivadores
 * que realmente existem no elenco atual (ex.: Pedro Pedreiro n'Os Piores; General/Touchdown na Skyfall).
 */
export function getInsubordinationOverrideHint(
  roster: readonly Pick<AgentState, 'id'>[],
  subjectAgentId?: string,
): string {
  const hasTrevor = roster.some((a) => a.id === 'agent_trevor' && a.id !== subjectAgentId);
  const hasNick = roster.some((a) => a.id === 'agent_nick' && a.id !== subjectAgentId);
  const hasPedro = roster.some((a) => a.id === 'agent_pedro' && a.id !== subjectAgentId);

  const options: string[] = [];
  if (hasTrevor) options.push('General no Slot 1');
  if (hasNick) options.push('Touchdown (Sintonia 50+)');
  if (hasPedro) options.push('incentivo do Pedro Pedreiro na escala');

  if (options.length === 0) {
    return 'eleve a Satisfação no Break/Rádio para cooperar';
  }
  if (options.length === 1) {
    return `requer ${options[0]}`;
  }
  if (options.length === 2) {
    return `requer ${options[0]} ou ${options[1]}`;
  }
  return `requer ${options[0]}, ${options[1]} ou ${options[2]}`;
}

/**
 * Determina se um herói se auto-oferece (Leal) ou recusa (Descontente/Insubordinado)
 * para uma ocorrência recém-aberta.
 */
export function applyCallReactionsToAgents(
  agents: AgentState[],
  call: CallInstance,
  activeShiftHeroIds?: readonly string[],
): AgentState[] {
  let volunteerAssigned = false;
  const activeSet =
    activeShiftHeroIds && activeShiftHeroIds.length > 0 ? new Set(activeShiftHeroIds) : null;

  return agents.map((agent) => {
    // Apenas heróis selecionados para o turno atual podem se oferecer ou recusar missões do turno!
    if (activeSet && !activeSet.has(agent.id)) {
      return agent;
    }

    // Evento especial pré-Reaver: Eddie ("Playlist") sempre se oferece para a missão!
    if (
      call.isPreReaverTrap &&
      agent.id === 'agent_eddie' &&
      agent.availabilityStatus === 'available' &&
      agent.injuryLevel < 2
    ) {
      volunteerAssigned = true;
      return {
        ...agent,
        volunteeredCallId: call.id,
      };
    }

    const tier = getLoyaltyTier(agent.satisfaction);

    // 1. Insubordinado (<20): recusa qualquer ocorrência que não seja Calamidade crítica
    if (tier === 'insubordinate' && call.risk !== 'critical') {
      const nextRefused = agent.refusedCallIds.includes(call.id)
        ? agent.refusedCallIds
        : [...agent.refusedCallIds, call.id];
      return {
        ...agent,
        refusedCallIds: nextRefused,
        volunteeredCallId: agent.volunteeredCallId === call.id ? null : agent.volunteeredCallId,
      };
    }

    // 2. Descontente (20-39): recusa ocorrências de risco baixo ou se estiver ferido/sobrecarregado
    if (
      tier === 'discontent' &&
      (call.risk === 'low' ||
        agent.injuryLevel >= 1 ||
        agent.consecutiveMissions >= GAME_CONFIG.satisfaction.overworkMissionThreshold)
    ) {
      const nextRefused = agent.refusedCallIds.includes(call.id)
        ? agent.refusedCallIds
        : [...agent.refusedCallIds, call.id];
      return {
        ...agent,
        refusedCallIds: nextRefused,
      };
    }

    // 3. Leal (>=75): auto-oferece para missões da sua categoria preferida ou risco crítico
    if (
      !volunteerAssigned &&
      tier === 'loyal' &&
      agent.availabilityStatus === 'available' &&
      agent.injuryLevel === 0 &&
      agent.volunteeredCallId === null &&
      (agent.preferredCategories.includes(call.category) || call.risk === 'critical')
    ) {
      volunteerAssigned = true;
      return {
        ...agent,
        volunteeredCallId: call.id,
      };
    }

    return agent;
  });
}

export function applySatisfactionDelta(
  agent: AgentState,
  rawDelta: number,
  facilities: FacilityLevels,
): { updatedAgent: AgentState; actualDelta: number; newTier: LoyaltyTier } {
  const bonuses = computeFacilityBonuses(facilities);
  const adjustedDelta =
    rawDelta < 0 ? Math.round(rawDelta * bonuses.satisfactionLossMultiplier) : Math.round(rawDelta);

  const nextSatisfaction = clamp(
    agent.satisfaction + adjustedDelta,
    GAME_CONFIG.satisfaction.min,
    GAME_CONFIG.satisfaction.max,
  );
  const actualDelta = nextSatisfaction - agent.satisfaction;
  const newTier = getLoyaltyTier(nextSatisfaction);

  return {
    updatedAgent: {
      ...agent,
      satisfaction: nextSatisfaction,
      // Se caiu abaixo de Leal, cancela auto-oferecimento
      volunteeredCallId: newTier === 'loyal' ? agent.volunteeredCallId : null,
      // Se subiu para Estável ou Leal, limpa recusas antigas
      refusedCallIds: newTier === 'loyal' || newTier === 'stable' ? [] : agent.refusedCallIds,
    },
    actualDelta,
    newTier,
  };
}
