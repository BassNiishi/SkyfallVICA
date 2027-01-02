import { GAME_CONFIG } from '../config/gameConfig';
import {
  ALL_STAT_KEYS,
  STAT_LABELS,
  type AbilityCondition,
  type AbilityDefinition,
  type ActiveModifierSummary,
  type AffinityTier,
  type AgentState,
  type CallDefinition,
  type NickMimicBreakdown,
  type SlotAssignment,
  type StatKey,
  type StatVector,
} from '../models/types';
import { getAgentBestStatKey } from '../systems/SatisfactionService';

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function createZeroStats(): StatVector {
  return {
    combat: 0,
    vigor: 0,
    agility: 0,
    charisma: 0,
    intellect: 0,
  };
}

export function getAffinityTier(points: number): AffinityTier {
  const clamped = clamp(points, 0, GAME_CONFIG.affinity.maxPoints);
  const tiers = GAME_CONFIG.affinity.tiers;
  let selected = tiers[0];
  for (const tier of tiers) {
    if (clamped >= tier.minPoints) {
      selected = tier;
    }
  }
  return selected;
}

export function getUnlockedAbilities(agent: AgentState): AbilityDefinition[] {
  return agent.abilities.filter((ab) => agent.level >= ab.unlockLevel);
}

/**
 * Calcula atributos efetivos individuais aplicando penalidade de ferimentos
 * (-1 por nível de ferimento, com piso 1 para stats >= 1; preserva 0 para Zumbi Específico Intelecto 0).
 * Para Wildcard com assinatura ativa no cinto (Passiva Nv.1), utiliza os atributos da assinatura copiada.
 */
export function getInjuryAdjustedStats(agent: AgentState): StatVector {
  const penalty = agent.injuryLevel * GAME_CONFIG.stats.injuryPenaltyPerLevel;
  const sourceStats = agent.wildcardCopiedStats ?? agent.stats;
  const isReaverBeast = agent.id === 'agent_reaver' && agent.reaverForm === 'beast';
  const beastDelta: StatVector = isReaverBeast
    ? { combat: 3, vigor: 2, agility: 2, charisma: 0, intellect: -1 }
    : { combat: 0, vigor: 0, agility: 0, charisma: 0, intellect: 0 };
  const result = createZeroStats();
  for (const key of ALL_STAT_KEYS) {
    const base = Math.max(0, sourceStats[key] + beastDelta[key]);
    if (base <= 0) {
      result[key] = 0;
    } else {
      result[key] = clamp(base - penalty, GAME_CONFIG.stats.injuredFloor, GAME_CONFIG.stats.max);
    }
  }
  return result;
}

export function checkCondition(
  condition: AbilityCondition | undefined,
  ctx: {
    slotIndex?: number;
    teamSize: number;
    call: CallDefinition;
  },
): boolean {
  if (!condition) return true;

  if (condition.slotIndex !== undefined && ctx.slotIndex !== condition.slotIndex) {
    return false;
  }
  if (condition.minSlotIndex !== undefined && (ctx.slotIndex ?? -1) < condition.minSlotIndex) {
    return false;
  }
  if (condition.minTeamSize !== undefined && ctx.teamSize < condition.minTeamSize) {
    return false;
  }
  if (
    condition.callCategories &&
    condition.callCategories.length > 0 &&
    !condition.callCategories.includes(ctx.call.category)
  ) {
    return false;
  }
  if (condition.callTags && condition.callTags.length > 0) {
    const hasMatch = condition.callTags.some((tag) => ctx.call.tags.includes(tag));
    if (!hasMatch) return false;
  }
  if (
    condition.riskLevels &&
    condition.riskLevels.length > 0 &&
    !condition.riskLevels.includes(ctx.call.risk)
  ) {
    return false;
  }
  return true;
}

function getSortedStats(stats: StatVector): Array<{ key: StatKey; value: number }> {
  return [...ALL_STAT_KEYS]
    .map((key) => ({ key, value: stats[key] }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Calcula o mimetismo por afinidade de Nick "Touchdown" Rossi.
 */
export function computeAffinityMimic(
  mimicAgent: AgentState,
  teammates: AgentState[],
  _call?: CallDefinition,
): NickMimicBreakdown | null {
  if (teammates.length === 0) return null;

  let bestTarget = teammates[0];
  let bestPoints = mimicAgent.affinity[bestTarget.id] ?? 0;

  for (const mate of teammates.slice(1)) {
    const pts = mimicAgent.affinity[mate.id] ?? 0;
    if (pts > bestPoints) {
      bestPoints = pts;
      bestTarget = mate;
    }
  }

  const tier = getAffinityTier(bestPoints);
  const targetStats = getInjuryAdjustedStats(bestTarget);
  const sorted = getSortedStats(targetStats);

  const copiedStats: Partial<StatVector> = {};
  if (tier.copyRatio > 0 && sorted.length > 0 && sorted[0].value > 0) {
    const top1 = sorted[0];
    copiedStats[top1.key] = Math.max(1, Math.floor(top1.value * tier.copyRatio));
    if (tier.copiesTwoStats && sorted.length > 1 && sorted[1].value > 0) {
      const top2 = sorted[1];
      copiedStats[top2.key] = Math.max(1, Math.floor(top2.value * tier.copyRatio));
    }
  }

  // Passiva do Touchdown balanceada: nunca soma % de chance junto com atributos!
  let copiedStyleLabel: string | undefined;
  const copiedChanceBonus = 0;
  let copiedTravelReductionPct = 0;
  let copiedInjuryImmunity = false;

  if (tier.copiesStylePassive) {
    const styleAbility = bestTarget.abilities.find((a) => a.mimicStyleTag);
    switch (styleAbility?.mimicStyleTag) {
      case 'sonic_speed':
        copiedStyleLabel = 'Estilo Copiado: Cadência Sonora (-10% deslocamento)';
        copiedTravelReductionPct = 0.1;
        break;
      case 'anti_super':
        copiedStyleLabel = 'Estilo Copiado: Golpe Preciso (+1 Combate)';
        copiedStats.combat = (copiedStats.combat ?? 0) + 1;
        break;
      case 'death_ward':
        copiedStyleLabel = 'Estilo Copiado: Proteção Espectral (imune a ferimento nesta missão)';
        copiedInjuryImmunity = true;
        break;
      case 'tactical_command':
        copiedStyleLabel = 'Estilo Copiado: Leitura Militar (+1 Intelecto)';
        copiedStats.intellect = (copiedStats.intellect ?? 0) + 1;
        break;
      case 'ice_web':
        copiedStyleLabel = 'Estilo Copiado: Teias de Gelo (-10% deslocamento)';
        copiedTravelReductionPct = 0.1;
        break;
      case 'predator':
        copiedStyleLabel = 'Estilo Copiado: Instinto Predador (+1 Combate)';
        copiedStats.combat = (copiedStats.combat ?? 0) + 1;
        break;
      default:
        copiedStyleLabel = 'Estilo Copiado: Ritmo de Equipe (-8% deslocamento)';
        copiedTravelReductionPct = 0.08;
        break;
    }
  }

  return {
    targetAgentId: bestTarget.id,
    targetName: `${bestTarget.name} "${bestTarget.codename}"`,
    affinityPoints: bestPoints,
    tier,
    copiedStats,
    copiedStyleLabel,
    copiedChanceBonus,
    copiedTravelReductionPct,
    copiedInjuryImmunity,
  };
}

export interface TeamAbilitiesResult {
  individualStats: Record<string, StatVector>;
  teamStatBonuses: StatVector;
  enemyStatDebuffs: StatVector;
  abilityBonusChance: number;
  lowCoverageChaosBonus: number;
  travelReductionPct: number;
  forceMinTravel: boolean;
  ignoreRiskCap: boolean;
  workReductionPct: number;
  restReductionByAgent: Record<string, number>;
  restMultiplierByAgent: Record<string, number>;
  injuryImmuneAgentIds: string[];
  volunteeringAgentIds: string[];
  hasTacticalGapFill: number;
  activeModifiers: ActiveModifierSummary[];
  nickMimic: NickMimicBreakdown | null;
}

function stableHashIndex(seed: string, length: number): number {
  if (length <= 1) return 0;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % length;
}

function pickBestCopyCandidateForCall(
  wildcardId: string,
  agentMap: Map<string, AgentState>,
  call: CallDefinition,
): AgentState | null {
  const candidates = Array.from(agentMap.values()).filter(
    (a) => a.id !== wildcardId && a.injuryLevel < 2,
  );
  if (candidates.length === 0) return null;

  let best = candidates[0];
  let bestScore = -1;
  for (const cand of candidates) {
    let score = 0;
    let ovr = 0;
    for (const k of ALL_STAT_KEYS) {
      const val = cand.stats[k];
      ovr += val;
      const req = call.requirements[k];
      score += Math.min(val, req) * 3 + val * 0.25;
    }
    score += ovr * 0.05;
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

export function evaluateAgentAbilities(
  assignments: SlotAssignment[],
  agentMap: Map<string, AgentState>,
  call: CallDefinition,
): TeamAbilitiesResult {
  const individualStats: Record<string, StatVector> = {};
  const teamStatBonuses = createZeroStats();
  const enemyStatDebuffs = createZeroStats();
  let abilityBonusChance = 0;
  let lowCoverageChaosBonus = 0;
  let travelReductionPct = 0;
  let forceMinTravel = false;
  let ignoreRiskCap = false;
  let workReductionPct = 0;
  const restReductionByAgent: Record<string, number> = {};
  const restMultiplierByAgent: Record<string, number> = {};
  const injuryImmuneAgentIds: string[] = [];
  const volunteeringAgentIds: string[] = [];
  let hasTacticalGapFill = 0;
  const activeModifiers: ActiveModifierSummary[] = [];
  let nickMimic: NickMimicBreakdown | null = null;

  const teamAgents: AgentState[] = [];
  for (const a of assignments) {
    const agent = agentMap.get(a.agentId);
    if (agent) {
      teamAgents.push(agent);
      individualStats[agent.id] = getInjuryAdjustedStats(agent);
      restReductionByAgent[agent.id] = 0;
      restMultiplierByAgent[agent.id] = 1;
    }
  }

  const teamSize = teamAgents.length;
  const occupiedSlots = new Set(assignments.map((a) => a.slot));

  // Sinergia inata Shinigami Girl + Zumbi Específico:
  // se Sofia estiver na missão (liderando ou só junto), Zumbi Específico ganha +1 em todos os atributos!
  const hasSofiaInTeam = teamAgents.some((a) => a.id === 'agent_sofia');
  const zumbiInTeam = teamAgents.find((a) => a.id === 'agent_zumbi');
  if (hasSofiaInTeam && zumbiInTeam && individualStats[zumbiInTeam.id]) {
    for (const k of ALL_STAT_KEYS) {
      individualStats[zumbiInTeam.id][k] += 1;
    }
    activeModifiers.push({
      id: 'sofia_zumbi_innate_synergy',
      sourceAgentId: 'agent_sofia',
      name: 'Shinigami Girl + Zumbi Específico: Aura da Morte',
      description:
        'Com Sofia Valentine na missão, Zumbi Específico recebe +1 em todos os atributos (CMB, VIG, AGI, CAR, INT)!',
    });
  }

  // Sinergia inata Mestra & Discípulo (Shinigami Girl + Tyler Blake):
  // Na mesma missão, Tyler ganha Regeneração Fúnebre (ignora 1º ferimento do turno) e +25% de XP!
  const tylerInTeam = teamAgents.find((a) => a.id === 'agent_tyler');
  if (hasSofiaInTeam && tylerInTeam) {
    if (!tylerInTeam.firstInjuryImmunityUsed && !injuryImmuneAgentIds.includes(tylerInTeam.id)) {
      injuryImmuneAgentIds.push(tylerInTeam.id);
    }
    activeModifiers.push({
      id: 'sofia_tyler_mestra_discipulo',
      sourceAgentId: 'agent_sofia',
      name: 'Mestra & Discípulo (Shinigami Girl + Tyler Blake)',
      description:
        'Sinergia inata: Tyler ganha Regeneração Fúnebre (ignora o 1º ferimento do turno) e +25% de XP ao concluir esta missão!',
    });
  }

  for (const assignment of assignments) {
    const agent = agentMap.get(assignment.agentId);
    if (!agent) continue;

    const currentStats = individualStats[agent.id];

    if (agent.volunteeredCallId === call.id) {
      const bestKey = getAgentBestStatKey(agent);
      currentStats[bestKey] += 1;
      volunteeringAgentIds.push(agent.id);
      activeModifiers.push({
        id: `volunteer_${agent.id}`,
        sourceAgentId: agent.id,
        name: `${agent.codename}: Auto-Oferecimento Leal`,
        description: `Voluntariou-se para esta ocorrência: +1 ${STAT_LABELS[bestKey]} por iniciativa própria.`,
      });
    }

    const unlockedAbilities = getUnlockedAbilities(agent);

    // Traço inato de espião do Lee Makarov ("Vector"): antes de salvar a irmã, sabota missões (-18%)!
    if (agent.startsAsSpy && !agent.spyRedeemed && !call.isVectorRescueMission) {
      abilityBonusChance -= 0.18;
      activeModifiers.push({
        id: 'vector_innate_spy_sabotage',
        sourceAgentId: agent.id,
        name: `${agent.codename}: Duplo Jogo / Sabotagem (-18%)`,
        description:
          'Lee Makarov ainda atua como espião infiltrado (1% moral) e atrapalha a operação. Mantenha-o na equipe até o 6º turno para resgatar sua irmã!',
      });
    }

    // Traço inato de alcoolismo/sobriedade do Vladimpala já vale mesmo no Nível 0
    if (agent.startsDrunk && !unlockedAbilities.some((ab) => ab.effectType === 'drunk_vampire')) {
      if (agent.isSoberForShift) {
        applyPartialStats(currentStats, { combat: 2, agility: 1, charisma: 1 });
        activeModifiers.push({
          id: 'vlad_innate_sober',
          sourceAgentId: agent.id,
          name: `${agent.codename}: Vampiro Sóbrio (Sangue)`,
          description: 'Consumiu bolsa de sangue na base: +2 Combate, +1 Agilidade e +1 Carisma!',
        });
      } else {
        abilityBonusChance -= 0.06;
        activeModifiers.push({
          id: 'vlad_innate_drunk',
          sourceAgentId: agent.id,
          name: `${agent.codename}: Bêbado de Skol Beats (-6%)`,
          description:
            'Embriagado em campo. Dê uma Bolsa de Sangue na ficha dele entre turnos para deixá-lo sóbrio!',
        });
      }
    }

    // Assinatura Curinga ativa no cinto do Wildcard (mesmo que esteja sozinho nesta missão)
    if (agent.wildcardCopiedStats && agent.wildcardCopiedFromCodename) {
      activeModifiers.push({
        id: 'wildcard_active_belt_signature',
        sourceAgentId: agent.id,
        name: `${agent.codename}: Cinto Ativo (${agent.wildcardCopiedFromCodename})`,
        description: `Atributos básicos espelhando ${agent.wildcardCopiedFromCodename} até o término desta missão.`,
      });
    }

    for (const ability of unlockedAbilities) {
      const activated = isAbilityActive(ability, {
        slotIndex: assignment.slot,
        teamSize,
        call,
      });
      if (!activated) continue;

      switch (ability.effectType) {
        case 'travel_reduction_pct': {
          travelReductionPct += ability.value ?? 0;
          if (ability.statBonuses) {
            applyPartialStats(currentStats, ability.statBonuses);
          }
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description: ability.description,
          });
          break;
        }

        case 'work_reduction_pct': {
          workReductionPct += ability.value ?? 0;
          if (ability.statBonuses) {
            applyPartialStats(currentStats, ability.statBonuses);
          }
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description: ability.description,
          });
          break;
        }

        case 'stat_bonus': {
          // Regra estrita de balanceamento: habilidades de atributo NÃO somam % de chance juntas
          if (ability.statBonuses) {
            applyPartialStats(currentStats, ability.statBonuses);
          }
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description: ability.description,
          });
          break;
        }

        case 'team_stat_bonus': {
          // Regra estrita de balanceamento: habilidades de atributo NÃO somam % de chance juntas
          if (ability.statBonuses) {
            applyPartialStats(teamStatBonuses, ability.statBonuses);
          }
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description: ability.description,
          });
          break;
        }

        case 'success_chance_flat': {
          abilityBonusChance += ability.value ?? 0;
          if (ability.id === 'pedro_compartilhar_dor') {
            for (const mate of teamAgents) {
              restReductionByAgent[mate.id] = (restReductionByAgent[mate.id] ?? 0) + 0.15;
            }
          }
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description: ability.description,
          });
          break;
        }

        case 'injury_immunity_first': {
          const red = ability.value ?? 0;
          restReductionByAgent[agent.id] = (restReductionByAgent[agent.id] ?? 0) + red;
          if (red > 0) {
            restMultiplierByAgent[agent.id] = (restMultiplierByAgent[agent.id] ?? 1) * (1 - red);
          }
          if (ability.statBonuses) {
            applyPartialStats(currentStats, ability.statBonuses);
          }
          if (!agent.firstInjuryImmunityUsed && !injuryImmuneAgentIds.includes(agent.id)) {
            injuryImmuneAgentIds.push(agent.id);
          }
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description: agent.firstInjuryImmunityUsed
              ? 'Bônus ativo (imunidade de ferimento já usada neste turno).'
              : ability.description,
          });
          break;
        }

        case 'high_risk_stat_with_rest_penalty': {
          if (ability.statBonuses) {
            applyPartialStats(currentStats, ability.statBonuses);
          }
          const mult = ability.value ?? 1.3;
          restMultiplierByAgent[agent.id] = (restMultiplierByAgent[agent.id] ?? 1) * mult;
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description: `Em risco Alto/Crítico: +3 Combate, mas descanso pós-missão ×${mult.toFixed(2)} (multiplicativo).`,
          });
          break;
        }

        case 'portal_solo_min_travel_and_reinforce': {
          if (teamSize === 1) {
            forceMinTravel = true;
            activeModifiers.push({
              id: ability.id,
              sourceAgentId: agent.id,
              name: `${agent.codename}: Travessia Fúnebre (Solo)`,
              description: `Atuando sozinha, abre portal direto: tempo de deslocamento mínimo (${GAME_CONFIG.timing.minTravelSec}s).`,
            });
          }
          break;
        }

        case 'solo_risk_bonus_ignore_cap': {
          // Só ativa quando vai SOZINHA! +10% (Baixo/Normal), +15% (Alto), +20% (Crítico) + ignora riskCaps
          if (teamSize === 1) {
            const soloBonus =
              call.risk === 'critical' ? 0.2 : call.risk === 'high' ? 0.15 : 0.1;
            abilityBonusChance += soloBonus;
            ignoreRiskCap = true;
            activeModifiers.push({
              id: ability.id,
              sourceAgentId: agent.id,
              name: `${agent.codename}: ${ability.name} (+${Math.round(soloBonus * 100)}%)`,
              description: `Sozinha: +${Math.round(soloBonus * 100)}% chance e ignora o teto de risco (mantém 94% se faltarem requisitos).`,
            });
          }
          break;
        }

        case 'rest_reduction_pct': {
          restReductionByAgent[agent.id] =
            (restReductionByAgent[agent.id] ?? 0) + (ability.value ?? 0);
          if (ability.statBonuses) {
            applyPartialStats(currentStats, ability.statBonuses);
          }
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description: ability.description,
          });
          break;
        }

        case 'tactical_gap_fill': {
          hasTacticalGapFill += ability.value ?? 1;
          if (
            ability.id === 'trevor_apetrechos_vica' &&
            (call.category === 'disaster' || call.tags.includes('investigation'))
          ) {
            workReductionPct += 0.15;
          }
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description: ability.description,
          });
          break;
        }

        case 'low_coverage_chaos': {
          lowCoverageChaosBonus += ability.value ?? 0.14;
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description: ability.description,
          });
          break;
        }

        case 'spy_saboteur': {
          if (agent.spyRedeemed || !agent.startsAsSpy) {
            travelReductionPct += ability.value ?? 0.22;
            activeModifiers.push({
              id: `${ability.id}_redeemed`,
              sourceAgentId: agent.id,
              name: `${agent.codename}: Aliado Vetorial Redimido`,
              description:
                'Irmã a salvo! Vetores 100% dedicados à VICA: -22% deslocamento da equipe.',
            });
          }
          break;
        }

        case 'drunk_vampire': {
          if (agent.isSoberForShift) {
            applyPartialStats(currentStats, { combat: 2, agility: 2, charisma: 1 });
            activeModifiers.push({
              id: `${ability.id}_sober`,
              sourceAgentId: agent.id,
              name: `${agent.codename}: Vampiro Sóbrio (Sangue)`,
              description:
                'Consumiu sangue na base: +2 Combate, +2 Agilidade e +1 Carisma!',
            });
          } else {
            const penalty = agent.level >= 3 ? -0.03 : -0.06;
            abilityBonusChance += penalty;
            activeModifiers.push({
              id: `${ability.id}_drunk`,
              sourceAgentId: agent.id,
              name: `${agent.codename}: Bêbado de Skol Beats (${Math.round(penalty * 100)}%)`,
              description:
                'Embriagado e problemático em campo. Dê uma Bolsa de Sangue na ficha dele entre turnos para deixá-lo sóbrio!',
            });
          }
          break;
        }

        case 'crowd_penalty': {
          if (ability.statBonuses) {
            applyPartialStats(currentStats, ability.statBonuses);
          }
          const isPublicCall =
            call.category === 'disaster' ||
            call.tags.includes('crowd_control') ||
            call.tags.includes('rescue');
          if (isPublicCall && agent.level < 5) {
            abilityBonusChance += ability.value ?? -0.04;
            activeModifiers.push({
              id: ability.id,
              sourceAgentId: agent.id,
              name: `${agent.codename}: Má Fama em Público (-4%)`,
              description:
                'Piadas de duplo sentido e transformações inconvenientes incomodam civis (+1 Agilidade, -4% chance).',
            });
          } else {
            activeModifiers.push({
              id: ability.id,
              sourceAgentId: agent.id,
              name: `${agent.codename}: Corpo Maleável`,
              description: '+1 Agilidade elástica.',
            });
          }
          break;
        }

        case 'affinity_mimic': {
          const teammates = teamAgents.filter((t) => t.id !== agent.id);
          const mimic = computeAffinityMimic(agent, teammates, call);
          if (mimic) {
            nickMimic = mimic;
            if (mimic.tier.level >= 1) {
              applyPartialStats(currentStats, mimic.copiedStats);
              abilityBonusChance += mimic.copiedChanceBonus;
              travelReductionPct += mimic.copiedTravelReductionPct;
              if (mimic.copiedInjuryImmunity && !injuryImmuneAgentIds.includes(agent.id)) {
                injuryImmuneAgentIds.push(agent.id);
              }
              activeModifiers.push({
                id: `${ability.id}_${mimic.targetAgentId}`,
                sourceAgentId: agent.id,
                name: `${agent.codename}: Mimetismo (${mimic.tier.name})`,
                description: `Copiando ${mimic.targetName} (Afinidade ${mimic.affinityPoints}/100).`,
              });
            }
          }
          break;
        }

        case 'wildcard_signature': {
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description:
              'Ao concluir ou falhar esta missão, o cinto selecionará aleatoriamente a assinatura de um aliado despachado neste turno.',
          });
          break;
        }

        case 'wildcard_domino': {
          const teammates = teamAgents.filter((t) => t.id !== agent.id);
          if (teammates.length > 0) {
            const chosen = teammates[stableHashIndex(`${call.id}_${agent.id}_domino`, teammates.length)];
            const targetStats = individualStats[chosen.id];
            const topTwo = getSortedStats(targetStats).slice(0, 2);
            const boostedLabels: string[] = [];
            for (const entry of topTwo) {
              targetStats[entry.key] += 1;
              boostedLabels.push(`+1 ${STAT_LABELS[entry.key]}`);
            }
            activeModifiers.push({
              id: `${ability.id}_${chosen.id}`,
              sourceAgentId: agent.id,
              name: `${agent.codename}: Efeito Dominó (${chosen.codename})`,
              description: `${chosen.codename} recebeu ${boostedLabels.join(' e ')} durante a missão.`,
            });
          }
          break;
        }

        case 'wildcard_perfect_copy': {
          const requestedTarget = agent.wildcardPerfectCopyTargetId
            ? agentMap.get(agent.wildcardPerfectCopyTargetId)
            : undefined;
          const validRequested =
            requestedTarget && requestedTarget.id !== agent.id && requestedTarget.injuryLevel < 2
              ? requestedTarget
              : null;
          const copyTarget =
            validRequested ?? pickBestCopyCandidateForCall(agent.id, agentMap, call);
          if (copyTarget) {
            const penalty = agent.injuryLevel * GAME_CONFIG.stats.injuryPenaltyPerLevel;
            for (const key of ALL_STAT_KEYS) {
              const baseVal = copyTarget.stats[key];
              currentStats[key] =
                baseVal <= 0
                  ? 0
                  : clamp(baseVal - penalty, GAME_CONFIG.stats.injuredFloor, GAME_CONFIG.stats.max);
            }
            const inCurrentMission = teamAgents.some((t) => t.id === copyTarget.id);
            activeModifiers.push({
              id: `${ability.id}_${copyTarget.id}`,
              sourceAgentId: agent.id,
              name: `${agent.codename}: Cópia Perfeita (${copyTarget.codename})`,
              description: `Assumiu integralmente os atributos atuais de ${copyTarget.codename} (${inCurrentMission ? 'em campo' : 'da reserva'}).`,
            });
          }
          break;
        }

        case 'wildcard_all_for_one': {
          const teammates = teamAgents.filter((t) => t.id !== agent.id);
          if (teammates.length > 0) {
            const isLargeTeam = teamSize >= 4;
            for (const mate of teammates) {
              const mateStats = individualStats[mate.id];
              const topTwoKeys = new Set(getSortedStats(mateStats).slice(0, 2).map((s) => s.key));
              for (const key of ALL_STAT_KEYS) {
                mateStats[key] += isLargeTeam && topTwoKeys.has(key) ? 2 : 1;
              }
            }
            if (isLargeTeam) {
              const selfTopTwo = getSortedStats(currentStats).slice(0, 2);
              for (const entry of selfTopTwo) {
                currentStats[entry.key] += 2;
              }
            }
            activeModifiers.push({
              id: ability.id,
              sourceAgentId: agent.id,
              name: `${agent.codename}: Suprema — Todos por Um`,
              description: isLargeTeam
                ? 'Equipe de 4+ heróis: +1 em todos os atributos e +2 nos 2 maiores atributos de cada integrante!'
                : 'Todos os aliados receberam +1 em todos os atributos (CMB, VIG, AGI, CAR, INT)!',
            });
          }
          break;
        }

        case 'enemy_stat_debuff': {
          if (ability.statBonuses) {
            applyPartialStats(enemyStatDebuffs, ability.statBonuses);
          }
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description: ability.description,
          });
          break;
        }

        case 'boss_field_control': {
          if (ability.statBonuses) {
            applyPartialStats(teamStatBonuses, ability.statBonuses);
          }
          applyPartialStats(enemyStatDebuffs, { combat: -2, agility: -2 });
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description:
              'Equipe recebe +2 Intelecto e +2 Combate enquanto inimigos sofrem -2 Combate e -2 Agilidade!',
          });
          break;
        }

        case 'sonic_flank_construct': {
          // Eddie no Suporte (Slot 3 / index 2) cria 1 Construto na vaga de Flanco (Slot 2 / index 1) se estiver vazia!
          // Não conta como herói extra para passivas/habilidades de aliados.
          if (assignment.slot === 2 && !occupiedSlots.has(1)) {
            applyPartialStats(teamStatBonuses, { combat: 2, vigor: 2, agility: 1 });
            activeModifiers.push({
              id: ability.id,
              sourceAgentId: agent.id,
              name: `${agent.codename}: Construto Sonoro no Flanco`,
              description:
                'Flanco vazio preenchido por 1 Construto Sonoro (+2 CMB, +2 VIG, +1 AGI — não conta como herói extra para passivas).',
            });
          }
          break;
        }

        case 'team_failure_sacrifice': {
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description:
              'Se a missão falhar, Nick absorve o golpe no lugar de toda a equipe (apenas fica Ferido, nunca incapacitado — escudos do Playlist são consumidos antes).',
          });
          break;
        }

        case 'shift_start_team_shield': {
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description:
              'Escudo sonoro individual aplicado a cada aliado no início do turno (1 min) — consome-se primeiro ao bloquear dano.',
          });
          break;
        }

        case 'never_incapacitated': {
          activeModifiers.push({
            id: ability.id,
            sourceAgentId: agent.id,
            name: `${agent.codename}: ${ability.name}`,
            description:
              'Pode se ferir e receber debuffs, mas NUNCA fica incapacitado em falhas de missão.',
          });
          break;
        }

        default:
          break;
      }
    }

    for (const key of ALL_STAT_KEYS) {
      currentStats[key] = clamp(currentStats[key], GAME_CONFIG.stats.min, GAME_CONFIG.stats.max);
    }
  }

  // Re-clamp final para garantir limites após buffs concedidos por Wildcard (Efeito Dominó / Todos por Um)
  for (const ag of teamAgents) {
    const st = individualStats[ag.id];
    if (!st) continue;
    for (const key of ALL_STAT_KEYS) {
      st[key] = clamp(st[key], GAME_CONFIG.stats.min, GAME_CONFIG.stats.max);
    }
  }

  return {
    individualStats,
    teamStatBonuses,
    enemyStatDebuffs,
    abilityBonusChance,
    lowCoverageChaosBonus,
    travelReductionPct: clamp(travelReductionPct, 0, 0.65),
    forceMinTravel,
    ignoreRiskCap,
    workReductionPct: clamp(workReductionPct, 0, 0.65),
    restReductionByAgent,
    restMultiplierByAgent,
    injuryImmuneAgentIds,
    volunteeringAgentIds,
    hasTacticalGapFill,
    activeModifiers,
    nickMimic,
  };
}

function isAbilityActive(
  ability: AbilityDefinition,
  ctx: { slotIndex: number; teamSize: number; call: CallDefinition },
): boolean {
  if (ability.id === 'spectra_supressao_telecinetica') {
    const isCombatTag = ctx.call.tags.some((t) =>
      ['combat', 'superhuman_threat', 'boss_foreshadow', 'gang', 'villain', 'crisis'].includes(t),
    );
    return isCombatTag || checkCondition(ability.condition, ctx);
  }
  return checkCondition(ability.condition, ctx);
}

function applyPartialStats(target: StatVector, delta: Partial<StatVector>): void {
  for (const key of ALL_STAT_KEYS) {
    const val = delta[key];
    if (typeof val === 'number') {
      target[key] += val;
    }
  }
}
