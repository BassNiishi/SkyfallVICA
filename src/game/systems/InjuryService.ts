import type { AgentState, FacilityLevels, InjuryLevel } from '../models/types';
import { computeFacilityBonuses } from './FacilityService';

export interface InjuryApplicationResult {
  updatedAgent: AgentState;
  injuryApplied: boolean;
  preventedByImmunity: boolean;
}

/**
 * Aplica consequência de falha a um agente:
 * - Se imune (ex.: Sofia Regeneração Fúnebre ou Nick copiando Sofia), previne o ferimento.
 * - Nível 0 -> 1 (ferido: -1 em todos os atributos).
 * - Nível 1 -> 2 (incapacitado / downed: não pode ser despachado).
 */
export function applyFailureInjury(
  agent: AgentState,
  isImmuneInMission: boolean,
  options?: { capAtWounded?: boolean },
): InjuryApplicationResult {
  if (isImmuneInMission) {
    const usesFirstImmunity = agent.abilities.some(
      (a) => a.effectType === 'injury_immunity_first',
    );
    return {
      updatedAgent: {
        ...agent,
        firstInjuryImmunityUsed: usesFirstImmunity ? true : agent.firstInjuryImmunityUsed,
      },
      injuryApplied: false,
      preventedByImmunity: true,
    };
  }

  const hasNeverIncapacitated = agent.abilities.some(
    (a) => a.effectType === 'never_incapacitated' && agent.level >= a.unlockLevel,
  );
  const capAtWounded = Boolean(options?.capAtWounded || hasNeverIncapacitated);
  const nextInjuryLevel: InjuryLevel =
    capAtWounded ? 1 : agent.injuryLevel === 0 ? 1 : 2;
  const nextStatus = nextInjuryLevel >= 2 ? 'downed' : agent.availabilityStatus;

  return {
    updatedAgent: {
      ...agent,
      injuryLevel: nextInjuryLevel,
      availabilityStatus: nextStatus,
      restEndsAtMs: nextInjuryLevel >= 2 ? null : agent.restEndsAtMs,
    },
    injuryApplied: true,
    preventedByImmunity: false,
  };
}

/**
 * Cura na Ala Médica Automatizada é GRATUITA quando a instalação está construída:
 * - Ala Médica Nv.1+: cura ferimento leve (injuryLevel === 1) gratuitamente.
 * - Ala Médica Nv.3: também reabilita agentes incapacitados (injuryLevel >= 2) gratuitamente.
 */
export function canUseFreeMedbayHeal(agent: AgentState, facilities: FacilityLevels): boolean {
  if (agent.injuryLevel === 0) return false;
  if (agent.availabilityStatus === 'traveling' || agent.availabilityStatus === 'working') {
    return false;
  }
  const bonuses = computeFacilityBonuses(facilities);
  if (agent.injuryLevel === 1) {
    return bonuses.freeMedbayHealUnlocked;
  }
  return bonuses.freeReviveDownedUnlocked;
}

export function healAgentInMedicalBay(agent: AgentState): AgentState {
  const nextStatus =
    agent.availabilityStatus === 'downed' || agent.availabilityStatus === 'resting'
      ? 'available'
      : agent.availabilityStatus;

  return {
    ...agent,
    injuryLevel: 0,
    availabilityStatus: nextStatus,
    restEndsAtMs: null,
  };
}
