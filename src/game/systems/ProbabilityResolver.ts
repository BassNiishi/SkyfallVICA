import { GAME_CONFIG } from '../config/gameConfig';
import type { RngState } from '../models/types';
import { clamp } from '../calculations/AgentStatsService';

export type RandomFn = () => number;

export interface RngAssistanceResult {
  effectiveChance: number;
  forceSuccess: boolean;
}

export interface ProbabilityResolutionResult {
  success: boolean;
  displayedChance: number;
  effectiveChance: number;
  roll: number;
  usedAutoWin: boolean;
  nextRngState: RngState;
}

/**
 * Módulo separado e configurável de assistência de RNG (baseado na especificação seção 5):
 * - Chances entre 1% e 14% são elevadas para 15%.
 * - Chances acima de 76% podem virar sucesso automático enquanto houver cargas (padrão 3).
 * - Se falhar acima de 76% sem cargas, reativa 3 cargas.
 * - Desativado completamente quando `isFinalAct` ou `!assistanceEnabled`.
 */
export function applyRngAssistance(
  displayedChance: number,
  rngState: RngState,
  assistanceEnabled: boolean,
  isFinalAct: boolean,
): RngAssistanceResult {
  const safeChance = clamp(displayedChance, 0, 1);

  if (!assistanceEnabled || isFinalAct) {
    return {
      effectiveChance: safeChance,
      forceSuccess: false,
    };
  }

  const cfg = GAME_CONFIG.rngAssistance;
  let adjusted = safeChance;

  if (adjusted >= cfg.lowChanceFloorMin && adjusted <= cfg.lowChanceFloorMax) {
    adjusted = cfg.lowChanceFloorValue;
  }

  if (adjusted > cfg.autoWinThreshold && rngState.autoWinsRemaining > 0) {
    return {
      effectiveChance: adjusted,
      forceSuccess: true,
    };
  }

  return {
    effectiveChance: adjusted,
    forceSuccess: false,
  };
}

/**
 * Resolve o resultado de uma ocorrência de forma determinística quando `randomFn` é injetada.
 */
export function resolveMissionProbability(
  displayedChance: number,
  rngState: RngState,
  options: {
    assistanceEnabled: boolean;
    isFinalAct: boolean;
    randomFn?: RandomFn;
  },
): ProbabilityResolutionResult {
  const randomFn = options.randomFn ?? Math.random;
  const safeDisplayed = clamp(displayedChance, 0, 1);
  const assistance = applyRngAssistance(
    safeDisplayed,
    rngState,
    options.assistanceEnabled,
    options.isFinalAct,
  );

  const nextRngState: RngState = {
    autoWinsRemaining: rngState.autoWinsRemaining,
  };

  if (assistance.forceSuccess) {
    nextRngState.autoWinsRemaining = Math.max(0, nextRngState.autoWinsRemaining - 1);
    return {
      success: true,
      displayedChance: safeDisplayed,
      effectiveChance: assistance.effectiveChance,
      roll: 0,
      usedAutoWin: true,
      nextRngState,
    };
  }

  const roll = clamp(randomFn(), 0, 0.999999999);
  const success = roll < assistance.effectiveChance;

  if (
    options.assistanceEnabled &&
    !options.isFinalAct &&
    safeDisplayed > GAME_CONFIG.rngAssistance.autoWinThreshold &&
    !success
  ) {
    nextRngState.autoWinsRemaining = GAME_CONFIG.rngAssistance.initialAutoWins;
  }

  return {
    success,
    displayedChance: safeDisplayed,
    effectiveChance: assistance.effectiveChance,
    roll,
    usedAutoWin: false,
    nextRngState,
  };
}
