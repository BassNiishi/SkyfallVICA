import type { ComplicationOption, DispatchRecord } from '../models/types';

export interface ComplicationCheckResult {
  passed: boolean;
  bypassedByHero: boolean;
  chanceDelta: number;
  summary: string;
}

/**
 * Testa uma escolha de complicação em campo.
 * Conforme a especificação técnica (Seção 12), testes de limiar são BINÁRIOS (`TeamStat_k >= threshold`),
 * sem aplicar a probabilidade percentual da missão.
 * Opções com `bypassAgentId` são liberadas automaticamente se o agente estiver na equipe.
 */
export function isComplicationOptionAvailable(
  option: ComplicationOption,
  dispatch: DispatchRecord,
): boolean {
  if (option.bypassAgentId) {
    return dispatch.assignments.some((a) => a.agentId === option.bypassAgentId);
  }
  return true;
}

export function evaluateComplicationOption(
  option: ComplicationOption,
  dispatch: DispatchRecord,
): ComplicationCheckResult {
  if (option.bypassAgentId) {
    const present = dispatch.assignments.some((a) => a.agentId === option.bypassAgentId);
    if (present) {
      return {
        passed: true,
        bypassedByHero: true,
        chanceDelta: option.onPassChanceDelta,
        summary: option.passSummary,
      };
    }
    return {
      passed: false,
      bypassedByHero: false,
      chanceDelta: option.onFailChanceDelta,
      summary: option.failSummary || 'Agente necessário não está presente na equipe.',
    };
  }

  if (option.requiredStat !== undefined && option.threshold !== undefined) {
    const teamStat = dispatch.teamStatsSnapshot[option.requiredStat] ?? 0;
    const passed = teamStat >= option.threshold;
    return {
      passed,
      bypassedByHero: false,
      chanceDelta: passed ? option.onPassChanceDelta : option.onFailChanceDelta,
      summary: passed ? option.passSummary : option.failSummary,
    };
  }

  return {
    passed: true,
    bypassedByHero: false,
    chanceDelta: option.onPassChanceDelta,
    summary: option.passSummary,
  };
}
