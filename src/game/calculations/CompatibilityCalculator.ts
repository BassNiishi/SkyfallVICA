import { INITIAL_FACILITIES } from '../../data/facilities';
import { GAME_CONFIG } from '../config/gameConfig';
import {
  ALL_STAT_KEYS,
  type AgentState,
  type CallInstance,
  type FacilityLevels,
  type ProbabilityModelConfig,
  type SlotAssignment,
  type SocialIntelligenceState,
  type StatVector,
  type SynergyDefinition,
  type TeamEvaluation,
  type TeamSuggestion,
} from '../models/types';
import { computeFacilityBonuses } from '../systems/FacilityService';
import { getSatisfactionChanceModifier } from '../systems/SatisfactionService';
import { clamp, createZeroStats, evaluateAgentAbilities } from './AgentStatsService';
import { evaluateSynergies } from './SynergyService';
import { isAgentSelectable, validateTeamAssignments } from './TeamBuilder';
import { aggregateTeamStats } from './TeamStatAggregator';

/**
 * Fórmula substituta configurável e substituível (cobertura ponderada dos requisitos).
 * Trata requisitos todos zerados retornando 1 sem divisão por zero.
 */
export function calculateWeightedCoverage(
  teamStats: StatVector,
  requirements: StatVector,
  weights?: Partial<StatVector>,
): number {
  let numerator = 0;
  let denominator = 0;

  for (const key of ALL_STAT_KEYS) {
    const w = weights?.[key] ?? 1;
    const req = Math.max(0, requirements[key]);
    const teamVal = Math.max(0, teamStats[key]);
    numerator += w * Math.min(teamVal, req);
    denominator += w * req;
  }

  if (denominator <= 0) {
    return 1;
  }

  return clamp(numerator / denominator, 0, 1);
}

/**
 * Converte cobertura [0, 1] em probabilidade base usando curva configurável.
 */
export function calculateBaseProbability(
  coverage: number,
  model: ProbabilityModelConfig,
): number {
  const safeCoverage = clamp(coverage, 0, 1);
  const raw = model.minimum + (model.maximum - model.minimum) * Math.pow(safeCoverage, model.gamma);
  return clamp(raw, 0, 1);
}

export function resolveProbabilityModel(call: CallInstance): ProbabilityModelConfig {
  const base = GAME_CONFIG.probability.defaultModel;
  const riskCap = GAME_CONFIG.probability.riskCaps[call.risk];
  return {
    type: 'weighted_coverage',
    minimum: call.probabilityModel?.minimum ?? base.minimum,
    maximum: call.probabilityModel?.maximum ?? Math.min(base.maximum, riskCap),
    gamma: call.probabilityModel?.gamma ?? base.gamma,
  };
}

/**
 * Pipeline completo de avaliação de equipe:
 * 1-5: atributos base, ferimentos, habilidades desbloqueadas, slots, voluntariado e mimetismo
 * 6: agregação por dimensão limitada a 10
 * 7: cobertura ponderada e chance base
 * 8-9: bônus de sinergias, habilidades, satisfação/lealdade e instalações VICA, clamp em [0, 1]
 */
export function evaluateTeamForCall(
  call: CallInstance,
  assignments: SlotAssignment[],
  allAgents: readonly AgentState[],
  synergies: readonly SynergyDefinition[],
  clockMs: number,
  facilities: FacilityLevels = INITIAL_FACILITIES,
  pairAffinities: Record<string, number> = {},
  deployedHeroIdsThisShift?: readonly string[],
  social?: SocialIntelligenceState,
): TeamEvaluation {
  const agentMap = new Map(allAgents.map((a) => [a.id, a]));
  const validation = validateTeamAssignments(call, assignments, agentMap);
  const facBonuses = computeFacilityBonuses(facilities);

  if (deployedHeroIdsThisShift && assignments.length > 0) {
    const alreadyDeployed = new Set(deployedHeroIdsThisShift);
    const newHeroes = assignments
      .map((a) => a.agentId)
      .filter((id, idx, arr) => arr.indexOf(id) === idx && !alreadyDeployed.has(id));
    if (alreadyDeployed.size + newHeroes.length > facBonuses.maxHeroesPerShift) {
      validation.valid = false;
      validation.errors.push(
        `Limite de efetivo do turno atingido (${alreadyDeployed.size}/${facBonuses.maxHeroesPerShift} heróis distintos). Use agentes já em serviço neste turno ou construa Expansão de Efetivo após o Turno 6.`,
      );
    }
  }

  if (assignments.length === 0) {
    const baseTravelMs =
      Math.max(
        GAME_CONFIG.timing.minTravelSec,
        Math.round(call.travelSec * (1 - facBonuses.travelReductionPct)),
      ) * 1000;
    const baseWorkMs = call.workSec * 1000;
    return {
      valid: false,
      errors: validation.errors,
      warnings: validation.warnings,
      assignments: [],
      individualEffectiveStats: {},
      aggregatedStats: createZeroStats(),
      coverage: 0,
      allRequirementsMet: false,
      baseChance: 0,
      synergyBonusChance: 0,
      abilityBonusChance: 0,
      satisfactionBonusChance: 0,
      facilityBonusChance: facBonuses.baseChanceBonus,
      displayedChance: 0,
      travelDurationMs: baseTravelMs,
      workDurationMs: baseWorkMs,
      totalDurationMs: baseTravelMs + baseWorkMs,
      restReductionByAgent: {},
      injuryImmuneAgentIds: [],
      activeModifiers: [],
      activeSynergies: [],
      nickMimic: null,
      fitsDeadline: clockMs + baseTravelMs + baseWorkMs <= call.expiresAtMs,
      volunteeringAgentIds: [],
      overriddenInsubordinationIds: [],
    };
  }

  const orderedAssignments = [...assignments].sort((a, b) => a.slot - b.slot);
  const abilitiesResult = evaluateAgentAbilities(orderedAssignments, agentMap, call);
  const assignedIds = orderedAssignments.map((a) => a.agentId);
  const synergyResult = evaluateSynergies(
    assignedIds,
    call,
    synergies,
    pairAffinities,
    agentMap,
    social,
  );

  const combinedTeamBonus = createZeroStats();
  for (const key of ALL_STAT_KEYS) {
    combinedTeamBonus[key] =
      abilitiesResult.teamStatBonuses[key] + synergyResult.statBonuses[key];
  }

  const individualStatsList = orderedAssignments
    .map((a) => abilitiesResult.individualStats[a.agentId])
    .filter((s): s is StatVector => Boolean(s));

  const effectiveRequirements: StatVector = { ...call.requirements };
  for (const key of ALL_STAT_KEYS) {
    effectiveRequirements[key] = Math.max(
      0,
      call.requirements[key] + abilitiesResult.enemyStatDebuffs[key],
    );
  }

  const aggregatedStats = aggregateTeamStats(
    individualStatsList,
    combinedTeamBonus,
    effectiveRequirements,
    abilitiesResult.hasTacticalGapFill,
  );

  const coverage = calculateWeightedCoverage(aggregatedStats, effectiveRequirements, call.weights);
  const allRequirementsMet = ALL_STAT_KEYS.every(
    (key) => aggregatedStats[key] >= effectiveRequirements[key],
  );
  const baseModel = resolveProbabilityModel(call);
  // Decreto do Quarto Cavaleiro (Sofia sozinha): ignora o teto de risco (riskCaps -> 1.0)!
  const model: ProbabilityModelConfig = abilitiesResult.ignoreRiskCap
    ? { ...baseModel, maximum: 1.0 }
    : baseModel;
  const baseChance = calculateBaseProbability(coverage, model);

  let satisfactionBonusChance = 0;
  for (const id of assignedIds) {
    const ag = agentMap.get(id);
    if (ag) {
      satisfactionBonusChance += getSatisfactionChanceModifier(ag);
    }
  }

  const facilityBonusChance = facBonuses.baseChanceBonus;
  const chaosBonus =
    coverage < 0.65 && abilitiesResult.lowCoverageChaosBonus > 0
      ? abilitiesResult.lowCoverageChaosBonus
      : 0;

  const rawFinalChance =
    baseChance +
    synergyResult.bonusChance +
    abilitiesResult.abilityBonusChance +
    chaosBonus +
    satisfactionBonusChance +
    facilityBonusChance;

  // Regra estrita: se NÃO preencheu completamente todos os requisitos da missão,
  // a chance NUNCA pode chegar a 100%!
  const maxAllowedChance = allRequirementsMet
    ? 1
    : GAME_CONFIG.probability.incompleteRequirementsMaxChance;
  const displayedChance = clamp(rawFinalChance, 0, maxAllowedChance);

  const totalTravelReduction = clamp(
    abilitiesResult.travelReductionPct +
      synergyResult.travelReductionPct +
      facBonuses.travelReductionPct,
    0,
    0.72,
  );
  const totalWorkReduction = clamp(
    abilitiesResult.workReductionPct + synergyResult.workReductionPct,
    0,
    0.7,
  );

  const travelSec = abilitiesResult.forceMinTravel
    ? GAME_CONFIG.timing.minTravelSec
    : Math.max(
        GAME_CONFIG.timing.minTravelSec,
        Math.round(call.travelSec * (1 - totalTravelReduction)),
      );
  const workSec = Math.max(
    GAME_CONFIG.timing.minWorkSec,
    Math.round(call.workSec * (1 - totalWorkReduction)),
  );

  const travelDurationMs = travelSec * 1000;
  const workDurationMs = workSec * 1000;
  const totalDurationMs = travelDurationMs + workDurationMs;

  const restReductionByAgent: Record<string, number> = {};
  const restMultiplierByAgent: Record<string, number> = {};
  for (const id of assignedIds) {
    const abilMult = abilitiesResult.restMultiplierByAgent[id] ?? 1;
    const extraRed = clamp(synergyResult.restReductionPct + facBonuses.restReductionPct, 0, 0.7);
    const totalMult = clamp(abilMult * (1 - extraRed), 0.25, 1.5);
    restMultiplierByAgent[id] = Math.round(totalMult * 1000) / 1000;
    // Mantém compatibilidade com restReductionByAgent (1 - totalMult, podendo ser negativo se descanso subir!)
    restReductionByAgent[id] = Math.round((1 - totalMult) * 1000) / 1000;
  }

  const fitsDeadline = clockMs + totalDurationMs <= call.expiresAtMs;

  return {
    valid: validation.valid,
    errors: validation.errors,
    warnings: validation.warnings,
    assignments: orderedAssignments,
    individualEffectiveStats: abilitiesResult.individualStats,
    aggregatedStats,
    coverage,
    allRequirementsMet,
    baseChance,
    synergyBonusChance: synergyResult.bonusChance,
    abilityBonusChance: abilitiesResult.abilityBonusChance,
    satisfactionBonusChance,
    facilityBonusChance,
    displayedChance,
    travelDurationMs,
    workDurationMs,
    totalDurationMs,
    restReductionByAgent,
    injuryImmuneAgentIds: abilitiesResult.injuryImmuneAgentIds,
    activeModifiers: abilitiesResult.activeModifiers,
    activeSynergies: synergyResult.activeSynergies,
    nickMimic: abilitiesResult.nickMimic,
    fitsDeadline,
    volunteeringAgentIds: abilitiesResult.volunteeringAgentIds,
    overriddenInsubordinationIds: validation.overriddenInsubordinationIds,
    effectiveRequirements,
    restMultiplierByAgent,
  };
}

/**
 * Sugestor tático de equipe. Considera também voluntários leais e recusas de insubordinados.
 */
export function suggestBestTeamForCall(
  call: CallInstance,
  allAgents: readonly AgentState[],
  synergies: readonly SynergyDefinition[],
  clockMs: number,
  facilities: FacilityLevels = INITIAL_FACILITIES,
  pairAffinities: Record<string, number> = {},
  deployedHeroIdsThisShift?: readonly string[],
): TeamSuggestion | null {
  const facBonuses = computeFacilityBonuses(facilities);
  const alreadyDeployed = deployedHeroIdsThisShift ? new Set(deployedHeroIdsThisShift) : null;
  const selectable = allAgents.filter((a) => {
    if (!isAgentSelectable(a)) return false;
    if (
      alreadyDeployed &&
      alreadyDeployed.size >= facBonuses.maxHeroesPerShift &&
      !alreadyDeployed.has(a.id)
    ) {
      return false;
    }
    return true;
  });
  if (selectable.length === 0) return null;

  const candidates: SlotAssignment[][] = [];
  const maxTeamSize = Math.min(call.maxSlots, selectable.length);

  // Limitar busca combinatória caso o elenco cresça com recrutas (máx 8 top candidatos por relevância)
  const rankedPool =
    selectable.length > 7
      ? [...selectable]
          .sort((a, b) => {
            const scoreA =
              (a.volunteeredCallId === call.id ? 20 : 0) +
              a.stats.combat +
              a.stats.vigor +
              a.stats.agility +
              a.stats.charisma +
              a.stats.intellect -
              (a.refusedCallIds.includes(call.id) ? 15 : 0);
            const scoreB =
              (b.volunteeredCallId === call.id ? 20 : 0) +
              b.stats.combat +
              b.stats.vigor +
              b.stats.agility +
              b.stats.charisma +
              b.stats.intellect -
              (b.refusedCallIds.includes(call.id) ? 15 : 0);
            return scoreB - scoreA;
          })
          .slice(0, 7)
      : selectable;

  function permute(current: AgentState[], remaining: AgentState[], targetSize: number) {
    if (current.length === targetSize) {
      candidates.push(current.map((agent, idx) => ({ agentId: agent.id, slot: idx })));
      return;
    }
    for (let i = 0; i < remaining.length; i++) {
      const next = remaining[i];
      const rest = [...remaining.slice(0, i), ...remaining.slice(i + 1)];
      permute([...current, next], rest, targetSize);
    }
  }

  for (let size = 1; size <= maxTeamSize; size++) {
    permute([], rankedPool, size);
  }

  let best: TeamSuggestion | null = null;
  const { alphaSuccess, betaAgents, lambdaRisk, muOpportunity } = GAME_CONFIG.optimizer;

  for (const assignments of candidates) {
    const evaluation = evaluateTeamForCall(
      call,
      assignments,
      allAgents,
      synergies,
      clockMs,
      facilities,
      pairAffinities,
      deployedHeroIdsThisShift,
    );
    if (!evaluation.valid) continue;

    let injuredCount = 0;
    for (const a of assignments) {
      const agent = selectable.find((x) => x.id === a.agentId);
      if (agent && agent.injuryLevel > 0) injuredCount += 1;
    }

    const deadlinePenalty = evaluation.fitsDeadline ? 0 : 45;
    const volunteerBonus = evaluation.volunteeringAgentIds.length * 6;
    const riskScore = (1 - evaluation.displayedChance) * (1 + injuredCount * 0.7);
    const opportunityCost = assignments.length > 1 ? assignments.length - 1 : 0;

    const score =
      alphaSuccess * evaluation.displayedChance -
      betaAgents * assignments.length -
      lambdaRisk * riskScore -
      muOpportunity * opportunityCost -
      deadlinePenalty +
      volunteerBonus;

    if (!best || score > best.score) {
      const reasons: string[] = [
        `Chance estimada de ${Math.round(evaluation.displayedChance * 100)}% com ${assignments.length} agente(s)`,
      ];
      if (evaluation.volunteeringAgentIds.length > 0) {
        reasons.push('Inclui herói que se auto-ofereceu (+1 no melhor atributo)');
      }
      if (evaluation.activeSynergies.length > 0) {
        reasons.push(
          `Sinergia ativa: ${evaluation.activeSynergies.map((s) => s.name).join(', ')}`,
        );
      }
      if (evaluation.nickMimic && evaluation.nickMimic.tier.level >= 1) {
        reasons.push(
          `Touchdown copia ${evaluation.nickMimic.targetName} (${evaluation.nickMimic.tier.name})`,
        );
      }
      best = { assignments, evaluation, score, reasons };
    }
  }

  return best;
}
