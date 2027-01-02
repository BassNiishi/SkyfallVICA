import {
  ensureInfiniteBossLineup,
  generateCampaignBossLineup,
  getBossById,
  getCampaignBossList,
  type BossDefinition,
} from '../../data/bosses';
import { getCallDefinitionById, VICA_CALLS } from '../../data/calls';
import { generateShiftChatter, getHeroDialogue, type DialogueReactionTone } from '../../data/dialogues';
import {
  buildEventReactiveRadioEntry,
  generateMemoryDrivenRadioConversation,
  sendOperatorRadioMessage,
} from './FieldRadioEngine';
import {
  advancePairRomance,
  computeRomanceStage,
  evaluateRomanceEligibility,
  getRomanceRejectionLine,
  isExclusiveRomancePair,
} from './RomanceService';
import { buildPairConversation, type PairDialogueContext } from './PairDialogueBuilder';
import { INITIAL_FACILITIES, VICA_FACILITIES } from '../../data/facilities';
import {
  ALL_VICA_HEROES,
  buildScaledBossRecruitProfile,
  CAMPAIGN_PRESETS,
  getHeroRarity,
  HERO_RARITY_TIERS,
  OS_PIORES_STARTING_IDS,
  SKYFALL_STARTING_IDS,
  SUPERNOVAS_STARTING_IDS,
  type HeroRaritySpec,
} from '../../data/heroes';
import { VICA_SYNERGIES } from '../../data/synergies';
import { clamp } from '../calculations/AgentStatsService';
import { evaluateTeamForCall } from '../calculations/CompatibilityCalculator';
import { GAME_CONFIG } from '../config/gameConfig';
import type {
  AgentDefinition,
  AgentReportEntry,
  AgentState,
  BossBattleHistoryEntry,
  CallDefinition,
  CallFollowUpSpec,
  CampaignModeId,
  CampaignState,
  DispatchRecord,
  FacilityId,
  HeroPairRelation,
  MissionReport,
  RelationshipPresetKind,
  RomanceStage,
  ScheduledFollowUpCall,
  ShiftChatterEntry,
  SlotAssignment,
  StatKey,
  SynergyDefinition,
} from '../models/types';
import type { BossBattleResult } from './BossBattleEngine';
import {
  buildShiftCallDefinitionsWithMemory,
  getCallsToSpawn,
} from './CallScheduler';
import { evaluateComplicationOption, isComplicationOptionAvailable } from './ComplicationResolver';
import {
  canUpgradeFacility,
  computeFacilityBonuses,
  getFacilityUpgradeLockReason,
  getNextFacilityUpgrade,
} from './FacilityService';
import {
  applyFailureInjury,
  canUseFreeMedbayHeal,
  healAgentInMedicalBay,
} from './InjuryService';
import { resolveMissionProbability, type RandomFn } from './ProbabilityResolver';
import {
  applyMissionAffinityGains,
  getPairAffinity,
  grantAgentExperience,
  grantDispatcherExperience,
  setPairAffinity,
  spendStatPoint,
  syncAgentAffinitiesFromPairs,
} from './ProgressionService';
import {
  applyCallReactionsToAgents,
  applySatisfactionDelta,
} from './SatisfactionService';
import {
  advanceBreakSceneConversation,
  createInitialSocialState,
  ensureAgentInSocialState,
  generateBreakSocialScenes,
  processBossBattleSocial,
  processMissionOutcomeSocial,
  processShiftSelectionSocial,
  resolveSocialSceneChoice,
} from './SocialIntelligenceEngine';
import { getDirectedKey } from './social/DirectedRelationService';

export interface EngineOptions {
  calls?: readonly CallDefinition[];
  synergies?: readonly SynergyDefinition[];
  randomFn?: RandomFn;
}

export function createAgentFromDefinition(
  hero: AgentDefinition,
  bonusStatPoints = 0,
  isRecruit = false,
): AgentState {
  const isExBoss =
    hero.id === 'agent_reaver' ||
    hero.id === 'agent_yuriko' ||
    Boolean(hero.scaleOvrBonusOverTeam);

  let initialSatisfaction: number;
  if (hero.startsAsSpy) {
    initialSatisfaction = 1;
  } else if (isRecruit && isExBoss) {
    initialSatisfaction = GAME_CONFIG.satisfaction.initialExBoss;
  } else if (hero.startsDrunk) {
    initialSatisfaction = 22;
  } else if (hero.initialSatisfaction !== undefined) {
    initialSatisfaction = hero.initialSatisfaction;
  } else if (hero.faction === 'os_piores') {
    initialSatisfaction = isRecruit ? 22 : GAME_CONFIG.satisfaction.initialOsPiores;
  } else if (isRecruit) {
    initialSatisfaction = GAME_CONFIG.satisfaction.initialRecruit;
  } else {
    initialSatisfaction = GAME_CONFIG.satisfaction.initialDefault;
  }

  return {
    ...hero,
    stats: { ...hero.baseStats },
    availabilityStatus: 'available',
    injuryLevel: 0,
    restEndsAtMs: null,
    activeDispatchId: null,
    experience: 0,
    level: hero.startingLevel ?? GAME_CONFIG.progression.startingLevel,
    unspentStatPoints: hero.randomStatOnLevelUp ? 0 : bonusStatPoints,
    affinity: {},
    firstInjuryImmunityUsed: false,
    satisfaction: initialSatisfaction,
    consecutiveMissions: 0,
    volunteeredCallId: null,
    refusedCallIds: [],
    isSoberForShift: false,
    wanderEndsAtMs: null,
    wanderPos: null,
    wanderReason: null,
    spyShiftsInTeam: 0,
    spyRedeemed: !hero.startsAsSpy,
  };
}

export interface CampaignStartOptions {
  mode?: CampaignModeId;
  customHeroIds?: string[];
  randomFn?: RandomFn;
}

export function resolveStartingHeroIds(options: CampaignStartOptions = {}): string[] {
  const mode = options.mode ?? 'skyfall';
  const rng = options.randomFn ?? Math.random;

  if (mode === 'skyfall') return [...SKYFALL_STARTING_IDS];
  if (mode === 'supernovas') return [...SUPERNOVAS_STARTING_IDS];
  if (mode === 'os_piores') return [...OS_PIORES_STARTING_IDS];

  if (mode === 'custom' && options.customHeroIds && options.customHeroIds.length > 0) {
    // Modo Livre: TODOS os 33 heróis oficiais (incluindo Reaver e Singularidade) ficam liberados!
    const valid = options.customHeroIds
      .filter((id, idx, arr) => arr.indexOf(id) === idx && ALL_VICA_HEROES.some((h) => h.id === id))
      .slice(0, 5);
    if (valid.length === 5) return valid;
  }

  // Modo 'random': sorteia 5 heróis distintos da pool elegível (exclui Reaver que só desbloqueia como Boss)
  const pool = ALL_VICA_HEROES.filter(
    (h) =>
      !h.unlockAfterBossId ||
      h.bossLockOnlyInMode === 'skyfall' ||
      h.bossLockOnlyInMode === 'supernovas',
  ).map((h) => h.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, 5);
}

export function createInitialAgents(options: CampaignStartOptions = {}): AgentState[] {
  const ids = resolveStartingHeroIds(options);
  return ids
    .map((id) => ALL_VICA_HEROES.find((h) => h.id === id))
    .filter((h): h is AgentDefinition => Boolean(h))
    .map((hero) => createAgentFromDefinition(hero, 0));
}

function buildInitialPairAffinities(agents: readonly AgentState[]): Record<string, number> {
  const rosterSet = new Set(agents.map((a) => a.id));
  let pairs: Record<string, number> = {};

  for (const agent of agents) {
    if (!agent.initialAffinity) continue;
    for (const [mateId, pts] of Object.entries(agent.initialAffinity)) {
      // REGRA ESTRITA: nunca criar afinidade com um herói que NÃO está na equipe!
      if (!rosterSet.has(mateId) || mateId === agent.id) continue;
      const existing = getPairAffinity(pairs, agent.id, mateId);
      if (pts > existing) {
        pairs = setPairAffinity(pairs, agent.id, mateId, pts);
      }
    }
  }
  return pairs;
}

function getAverageRosterLevel(agents: readonly AgentState[]): number {
  if (agents.length === 0) return 0;
  const total = agents.reduce((acc, a) => acc + a.level, 0);
  return total / agents.length;
}

export function createInitialCampaign(
  nowRealMs = Date.now(),
  callDefs: readonly CallDefinition[] = VICA_CALLS,
  campaignOptions: CampaignStartOptions = {},
): CampaignState {
  const mode: CampaignModeId = campaignOptions.mode ?? 'skyfall';
  const rng = campaignOptions.randomFn ?? Math.random;
  const preset = CAMPAIGN_PRESETS.find((p) => p.id === mode);

  const rawAgents = createInitialAgents(campaignOptions);
  const pairAffinities = buildInitialPairAffinities(rawAgents);
  let agents = syncAgentAffinitiesFromPairs(rawAgents, pairAffinities);

  const campaignBossLineup = generateCampaignBossLineup(mode, rng);
  const initialCallBuild = buildShiftCallDefinitionsWithMemory(callDefs, 1, {
    campaignMode: mode,
    bossLineup: campaignBossLineup,
    scheduledFollowUps: [],
    randomFn: rng,
    agents,
    recentReports: [],
  });
  const currentShiftCallDefs = initialCallBuild.definitions;

  const initialCalls = getCallsToSpawn(currentShiftCallDefs, [], [], 0, 1, 0, 0);
  const activeShiftHeroIds = agents
    .slice(0, GAME_CONFIG.shiftLimits.baseHeroesPerShift)
    .map((a) => a.id);
  for (const call of initialCalls) {
    agents = applyCallReactionsToAgents(agents, call, activeShiftHeroIds);
  }
  const initialSocial = createInitialSocialState(agents, pairAffinities);

  return {
    schemaVersion: GAME_CONFIG.schemaVersion,
    campaignId: `vica_${mode}_${nowRealMs}`,
    campaignMode: mode,
    campaignName: preset?.name ?? 'Campanha Skyfall',
    createdAtMs: nowRealMs,
    clockMs: 0,
    lastRealTimestampMs: nowRealMs,
    isPaused: false,
    speedMultiplier: 1,
    shiftNumber: 1,
    dayPhase: 'shift',
    shiftTotalCalls: currentShiftCallDefs.length,
    currentShiftCallDefs,
    deployedHeroIdsThisShift: [],
    activeShiftHeroIds,
    statLabTrainingsRemaining: 0,
    statLabTrainedHeroIds: [],
    departedHeroIds: [],
    trinityDeceased: false,
    rupturaUnlocked: false,
    shiftHistoryLog: [],
    battleLogHistory: [],
    social: initialSocial,
    missionDiversityMemory: initialCallBuild.nextDiversityMemory,
    scheduledNextShiftCalls: [],
    campaignBossLineup,
    pairAffinities,
    intermissionChatsRemaining: 0,
    chattedHeroIdsThisIntermission: [],
    isFinalAct: false,
    rngAssistanceEnabled: true,
    rngState: {
      autoWinsRemaining: GAME_CONFIG.rngAssistance.initialAutoWins,
    },
    credits: GAME_CONFIG.initialResources.credits,
    reputation: GAME_CONFIG.initialResources.reputation,
    dispatcherXp: 0,
    dispatcherRank: 1,
    facilities: { ...INITIAL_FACILITIES },
    recruitedHeroIds: [],
    defeatedBossIds: [],
    resolvedCallBaseIds: [],
    announcedBossIds: [],
    bossUnlockBannerDismissed: false,
    bossRetryShiftByBossId: {},
    isGameOver: false,
    shiftChatter: [],
    agents,
    calls: initialCalls,
    dispatches: [],
    reports: [],
    unreadReportIds: [],
    spawnedCallIds: initialCalls.map((c) => c.id),
    briefingSeen: false,
    intermissionTutorialSeen: false,
    statsSummary: {
      resolved: 0,
      failed: 0,
      missed: 0,
    },
  };
}

export function isShiftComplete(state: CampaignState): boolean {
  if (state.dayPhase !== 'shift') return false;
  const allSpawned = state.spawnedCallIds.length >= state.shiftTotalCalls;
  const hasAnyActiveOrOpen = state.calls.some(
    (c) =>
      c.status === 'open' ||
      c.status === 'traveling' ||
      c.status === 'working' ||
      c.status === 'awaiting_complication',
  );
  return allSpawned && !hasAnyActiveOrOpen;
}

export function isSpiderCrisisShift(state: CampaignState): boolean {
  return state.campaignBossLineup.some(
    (slot) => slot.bossId === 'boss_aranha_gigante' && slot.unlockAtShift === state.shiftNumber,
  );
}

export function isPreSpiderCrisisShift(state: CampaignState): boolean {
  return state.campaignBossLineup.some(
    (slot) => slot.bossId === 'boss_aranha_gigante' && slot.unlockAtShift === state.shiftNumber + 1,
  );
}

/**
 * Permite ajustar o elenco ativo do turno atual (antes de despachar heróis no turno).
 */
export function selectShiftRosterAction(
  state: CampaignState,
  selectedHeroIds: string[],
): { state: CampaignState; ok: boolean; error?: string } {
  const maxHeroes = computeFacilityBonuses(state.facilities).maxHeroesPerShift;
  const validIds = selectedHeroIds
    .filter((id, idx, arr) => arr.indexOf(id) === idx && state.agents.some((a) => a.id === id))
    .slice(0, maxHeroes);
  if (validIds.length === 0) {
    return { state, ok: false, error: 'Selecione pelo menos 1 herói para o turno.' };
  }

  const nextSocial = processShiftSelectionSocial(
    state.social,
    state.agents,
    validIds,
    state.shiftNumber,
  );
  let nextAgents = state.agents.map((a) => ({
    ...a,
    volunteeredCallId: validIds.includes(a.id) ? a.volunteeredCallId : null,
  }));
  for (const call of state.calls.filter((c) => c.status === 'open')) {
    nextAgents = applyCallReactionsToAgents(nextAgents, call, validIds);
  }

  return {
    ok: true,
    state: {
      ...state,
      activeShiftHeroIds: validIds,
      agents: nextAgents,
      social: nextSocial,
    },
  };
}

export interface DispatchActionResult {
  state: CampaignState;
  dispatch: DispatchRecord | null;
  errors: string[];
}

export function dispatchTeamToCall(
  state: CampaignState,
  callId: string,
  assignments: SlotAssignment[],
  synergies: readonly SynergyDefinition[] = VICA_SYNERGIES,
  randomFn: RandomFn = Math.random,
): DispatchActionResult {
  if (state.dayPhase !== 'shift') {
    return {
      state,
      dispatch: null,
      errors: ['Inicie o próximo Turno para despachar equipes para ocorrências.'],
    };
  }

  const call = state.calls.find((c) => c.id === callId);
  if (!call) {
    return { state, dispatch: null, errors: ['Ocorrência não encontrada.'] };
  }
  if (call.status !== 'open') {
    return { state, dispatch: null, errors: ['Esta ocorrência não está mais aberta para despacho.'] };
  }

  // Verificar se todos os agentes selecionados pertencem ao elenco ativo escalado para este turno
  if (state.activeShiftHeroIds && state.activeShiftHeroIds.length > 0) {
    const activeSet = new Set(state.activeShiftHeroIds);
    const notInShift = assignments.find((a) => !activeSet.has(a.agentId));
    if (notInShift) {
      const ag = state.agents.find((a) => a.id === notInShift.agentId);
      return {
        state,
        dispatch: null,
        errors: [
          `${ag?.codename ?? 'Agente'} não foi selecionado na escala deste Turno (está na reserva da Base VICA).`,
        ],
      };
    }
  }

  const evaluation = evaluateTeamForCall(
    call,
    assignments,
    state.agents,
    synergies,
    state.clockMs,
    state.facilities,
    state.pairAffinities,
    state.deployedHeroIdsThisShift,
    state.social,
  );
  if (!evaluation.valid) {
    return { state, dispatch: null, errors: evaluation.errors };
  }

  const finalAssignments = evaluation.assignments.map((a) => ({ ...a }));
  const assignedIdSetPre = new Set(finalAssignments.map((a) => a.agentId));
  const forcedIntruderIds: string[] = [];
  let effectiveChance = evaluation.displayedChance;
  const extraChatterEntries: ShiftChatterEntry[] = [];

  // Vector (espião não-redimido) ou qualquer herói insubordinado (<20%) no elenco ativo pode se forçar na missão para atrapalhar!
  if (!call.isVectorRescueMission) {
    const activeSet =
      state.activeShiftHeroIds && state.activeShiftHeroIds.length > 0
        ? new Set(state.activeShiftHeroIds)
        : null;
    const intruderCandidate = state.agents.find((ag) => {
      if (assignedIdSetPre.has(ag.id)) return false;
      if (activeSet && !activeSet.has(ag.id)) return false;
      if (ag.availabilityStatus !== 'available' || ag.injuryLevel >= 2) return false;
      const isSpy = Boolean(ag.startsAsSpy && !ag.spyRedeemed);
      const isInsub = ag.satisfaction < GAME_CONFIG.satisfaction.thresholds.discontent;
      return isSpy || isInsub;
    });
    if (intruderCandidate) {
      const isSpy = Boolean(intruderCandidate.startsAsSpy && !intruderCandidate.spyRedeemed);
      const intrudeChance = isSpy ? 0.45 : 0.3;
      if (randomFn() < intrudeChance) {
        forcedIntruderIds.push(intruderCandidate.id);
        finalAssignments.push({
          agentId: intruderCandidate.id,
          slot: finalAssignments.length,
        });
        effectiveChance = clamp(effectiveChance - 0.12, 0.05, 0.94);
        extraChatterEntries.push({
          id: `intrude_${call.id}_${state.clockMs}`,
          shiftNumber: state.shiftNumber,
          timestampMs: state.clockMs,
          agentId: intruderCandidate.id,
          codename: intruderCandidate.codename,
          accentColor: intruderCandidate.portraitPlaceholder.accentColor,
          text: isSpy
            ? `⚠ ${intruderCandidate.codename} ignorou a ordem da central e se infiltrou à força em "${call.title}" para sabotar a operação!`
            : `⚠ INSUBORDINAÇÃO! ${intruderCandidate.codename} (${intruderCandidate.satisfaction}% moral) invadiu "${call.title}" sem autorização para atrapalhar o esquadrão!`,
          kind: 'conflict',
        });
      }
    }
  }

  const dispatchId = `dsp_${call.id}_${state.clockMs}`;
  const arrivesAtMs = state.clockMs + evaluation.travelDurationMs;
  const completesAtMs = arrivesAtMs + evaluation.workDurationMs;

  const dispatch: DispatchRecord = {
    id: dispatchId,
    callId: call.id,
    assignments: finalAssignments,
    individualEffectiveStatsSnapshot: structuredClone(evaluation.individualEffectiveStats),
    teamStatsSnapshot: { ...evaluation.aggregatedStats },
    coverageSnapshot: evaluation.coverage,
    displayedChance: effectiveChance,
    activeModifiers: [...evaluation.activeModifiers],
    activeSynergies: [...evaluation.activeSynergies],
    nickMimic: evaluation.nickMimic ? structuredClone(evaluation.nickMimic) : null,
    restReductionByAgent: { ...evaluation.restReductionByAgent },
    injuryImmuneAgentIds: [...evaluation.injuryImmuneAgentIds],
    volunteeringAgentIds: [...evaluation.volunteeringAgentIds],
    forcedIntruderIds: forcedIntruderIds.length > 0 ? forcedIntruderIds : undefined,
    dispatchedAtMs: state.clockMs,
    arrivesAtMs,
    completesAtMs,
    travelDurationMs: evaluation.travelDurationMs,
    workDurationMs: evaluation.workDurationMs,
    complicationTriggered: false,
    resolved: false,
    xpGranted: false,
  };

  const assignedIds = new Set(finalAssignments.map((a) => a.agentId));
  const nextDeployedThisShift = Array.from(
    new Set([...state.deployedHeroIdsThisShift, ...assignedIds]),
  );

  // Evento especial pré-Spider Crisis: se General e Playlist forem despachados juntos, inicia diálogo de briga!
  if (
    isPreSpiderCrisisShift(state) &&
    assignedIds.has('agent_trevor') &&
    assignedIds.has('agent_eddie')
  ) {
    extraChatterEntries.push(
      {
        id: `fight_blake_1_${state.clockMs}`,
        shiftNumber: state.shiftNumber,
        timestampMs: state.clockMs,
        agentId: 'agent_trevor',
        codename: 'General ⇄ Playlist',
        accentColor: '#94a3b8',
        text: 'General: "Você saiu da formação DE NOVO, Eddie! Você acha que tudo isso é showzinho de música?!"',
        kind: 'conflict',
      },
      {
        id: `fight_blake_2_${state.clockMs + 1}`,
        shiftNumber: state.shiftNumber,
        timestampMs: state.clockMs,
        agentId: 'agent_eddie',
        codename: 'Playlist ⇄ General',
        accentColor: '#22d3ee',
        text: 'Playlist: "Eu tô salvando gente enquanto você fica dando ordem como se a gente fosse soldado descartável, Trevor! Chega de me controlar!"',
        kind: 'conflict',
      },
    );
  }

  const nextAgents = state.agents.map((agent) => {
    if (!assignedIds.has(agent.id)) {
      return agent.volunteeredCallId === call.id
        ? { ...agent, volunteeredCallId: null }
        : agent;
    }

    let updated: AgentState = {
      ...agent,
      availabilityStatus: 'traveling',
      activeDispatchId: dispatchId,
      consecutiveMissions: agent.consecutiveMissions + 1,
      volunteeredCallId: agent.volunteeredCallId === call.id ? null : agent.volunteeredCallId,
      refusedCallIds: agent.refusedCallIds.filter((id) => id !== call.id),
    };

    let dispatchSatDelta = 0;
    if (agent.injuryLevel >= 1) {
      dispatchSatDelta += GAME_CONFIG.satisfaction.lossOnDispatchedInjured;
    }
    if (updated.consecutiveMissions >= GAME_CONFIG.satisfaction.overworkMissionThreshold) {
      dispatchSatDelta += GAME_CONFIG.satisfaction.lossOnOverwork;
    }
    if (dispatchSatDelta !== 0) {
      updated = applySatisfactionDelta(updated, dispatchSatDelta, state.facilities).updatedAgent;
    }

    return updated;
  });

  const nextCalls = state.calls.map((c) => {
    if (c.id !== callId) return c;
    return {
      ...c,
      status: 'traveling' as const,
      activeDispatchId: dispatchId,
    };
  });

  const dispatchChatter = buildEventReactiveRadioEntry(
    nextAgents,
    state.pairAffinities,
    state.social,
    state.clockMs,
    state.shiftNumber,
    {
      type: 'dispatch',
      agentIds: finalAssignments.map((a) => a.agentId),
      callTitle: call.title,
      sectorName: call.sector.name,
    },
  );
  const appendedChatter: ShiftChatterEntry[] = [
    ...extraChatterEntries,
    ...(dispatchChatter ? [{ ...dispatchChatter, shiftNumber: state.shiftNumber }] : []),
  ];
  const nextChatter = [...appendedChatter, ...state.shiftChatter];
  const nextHistoryLog = [...appendedChatter, ...(state.shiftHistoryLog ?? [])];

  const nextState: CampaignState = {
    ...state,
    isFinalAct: state.isFinalAct || Boolean(call.isFinalProtocol),
    deployedHeroIdsThisShift: nextDeployedThisShift,
    shiftChatter: nextChatter,
    shiftHistoryLog: nextHistoryLog,
    agents: nextAgents,
    calls: nextCalls,
    dispatches: [dispatch, ...state.dispatches],
  };

  return { state: nextState, dispatch, errors: [] };
}

function enqueueMultiPartFollowUp(
  followUp: CallFollowUpSpec | undefined,
  sourceCallTitle: string,
  reason: 'success' | 'failure',
  nextClockMs: number,
  shiftNumber: number,
  allCatalogCalls: readonly CallDefinition[],
  currentShiftCallDefs: CallDefinition[],
  scheduledNextShiftCalls: ScheduledFollowUpCall[],
): { addedSameShift: boolean; note?: string } {
  if (!followUp) return { addedSameShift: false };

  const targetDef =
    allCatalogCalls.find((c) => c.id === followUp.callId) ?? getCallDefinitionById(followUp.callId);
  if (!targetDef) return { addedSameShift: false };

  if (followUp.timing === 'same_shift') {
    if (currentShiftCallDefs.some((c) => c.id === targetDef.id)) {
      return { addedSameShift: false };
    }
    const spawnSec = Math.round(nextClockMs / 1000) + (followUp.delaySec ?? 10);
    currentShiftCallDefs.push({
      ...targetDef,
      spawnAtSec: spawnSec,
      description: `${targetDef.description} [${followUp.partLabel}: ${followUp.narrativeNote}]`,
    });
    return {
      addedSameShift: true,
      note: `🔗 ${followUp.partLabel} (Neste Turno): ${followUp.narrativeNote}`,
    };
  }

  // next_shift
  const triggerShift = shiftNumber + 1;
  const alreadyQueued = scheduledNextShiftCalls.some(
    (s) => s.callId === targetDef.id && s.triggerShift === triggerShift,
  );
  if (!alreadyQueued) {
    scheduledNextShiftCalls.push({
      callId: targetDef.id,
      triggerShift,
      sourceTitle: sourceCallTitle,
      reason,
      partLabel: followUp.partLabel,
      narrativeNote: followUp.narrativeNote,
    });
  }
  return {
    addedSameShift: false,
    note: `🔗 ${followUp.partLabel} (Turno ${String(triggerShift).padStart(2, '0')}): ${followUp.narrativeNote}`,
  };
}

/**
 * Avança o relógio interno da campanha durante um Turno (`dayPhase === 'shift'`).
 */
export function advanceCampaignTime(
  state: CampaignState,
  deltaMs: number,
  options: EngineOptions = {},
): CampaignState {
  if (deltaMs <= 0 || state.dayPhase !== 'shift') return state;

  const catalogCalls = options.calls ?? VICA_CALLS;
  const randomFn = options.randomFn ?? Math.random;

  const hasPendingComplication = state.calls.some((c) => c.status === 'awaiting_complication');
  if (hasPendingComplication) {
    return state;
  }

  const facBonuses = computeFacilityBonuses(state.facilities);
  const nextClockMs = state.clockMs + deltaMs;
  let agents = state.agents.map((a) => ({ ...a }));
  let pairAffinities = { ...state.pairAffinities };
  let calls = state.calls.map((c) => ({ ...c }));
  let dispatches = state.dispatches.map((d) => ({ ...d }));
  let rngState = { ...state.rngState };
  let credits = state.credits;
  let reputation = state.reputation;
  let dispatcherXp = state.dispatcherXp;
  let dispatcherRank = state.dispatcherRank;
  const reports = [...state.reports];
  const unreadReportIds = [...state.unreadReportIds];
  const statsSummary = { ...state.statsSummary };
  const resolvedCallBaseIds = [...state.resolvedCallBaseIds];
  const currentShiftCallDefs = [...state.currentShiftCallDefs];
  let shiftTotalCalls = state.shiftTotalCalls;
  const scheduledNextShiftCalls = [...state.scheduledNextShiftCalls];
  const shiftChatter = [...state.shiftChatter];
  const shiftHistoryLog = [...(state.shiftHistoryLog ?? [])];
  const departedHeroIds = [...(state.departedHeroIds ?? [])];
  let activeShiftHeroIds = [...(state.activeShiftHeroIds ?? [])];
  let social = state.social;
  let isFinalAct = state.isFinalAct;
  let rupturaUnlocked = Boolean(state.rupturaUnlocked);

  const pushShiftLog = (entry: ShiftChatterEntry) => {
    const tagged = { ...entry, shiftNumber: state.shiftNumber };
    shiftChatter.unshift(tagged);
    shiftHistoryLog.unshift(tagged);
  };

  // 1. Liberar agentes cujo descanso ou passeio pelo mapa terminou
  agents = agents.map((agent) => {
    if (
      agent.availabilityStatus === 'resting' &&
      agent.restEndsAtMs !== null &&
      nextClockMs >= agent.restEndsAtMs
    ) {
      return {
        ...agent,
        availabilityStatus: agent.injuryLevel >= 2 ? 'downed' : 'available',
        restEndsAtMs: null,
      };
    }
    if (
      agent.availabilityStatus === 'wandering' &&
      agent.wanderEndsAtMs != null &&
      nextClockMs >= agent.wanderEndsAtMs
    ) {
      return {
        ...agent,
        availabilityStatus: 'available',
        wanderEndsAtMs: null,
        wanderPos: null,
        wanderReason: null,
      };
    }
    return agent;
  });

  // 2. Atualizar despachos ativos
  for (let i = 0; i < dispatches.length; i++) {
    const dispatch = dispatches[i];
    if (dispatch.resolved) continue;

    const callIdx = calls.findIndex((c) => c.id === dispatch.callId);
    if (callIdx === -1) continue;
    const call = calls[callIdx];

    if (call.status === 'resolved' || call.status === 'failed' || call.status === 'missed') {
      continue;
    }

    if (nextClockMs > call.expiresAtMs && call.expiresAtMs < dispatch.completesAtMs) {
      const assignedIds = new Set(dispatch.assignments.map((a) => a.agentId));
      calls[callIdx] = { ...call, status: 'missed' };
      dispatches[i] = { ...dispatch, resolved: true, outcome: 'missed' };
      statsSummary.missed += 1;
      reputation = Math.max(0, reputation - 6);

      const followRes = enqueueMultiPartFollowUp(
        call.followUpOnFailure,
        call.title,
        'failure',
        nextClockMs,
        state.shiftNumber,
        catalogCalls,
        currentShiftCallDefs,
        scheduledNextShiftCalls,
      );
      if (followRes.addedSameShift) shiftTotalCalls += 1;

      const shortRestMs = Math.round((GAME_CONFIG.timing.baseRestSec[call.risk] * 1000) / 2);
      agents = agents.map((agent) => {
        if (!assignedIds.has(agent.id)) return agent;
        return {
          ...agent,
          availabilityStatus: 'resting',
          activeDispatchId: null,
          restEndsAtMs: nextClockMs + shortRestMs,
        };
      });

      const report: MissionReport = {
        id: `rep_${call.id}_${nextClockMs}`,
        dispatchId: dispatch.id,
        callId: call.id,
        callCode: call.code,
        callTitle: call.title,
        category: call.category,
        outcome: 'missed',
        timestampMs: nextClockMs,
        displayedChance: dispatch.displayedChance,
        coverage: dispatch.coverageSnapshot,
        rewardsGranted: { credits: 0, xp: 0, reputation: -6 },
        followUpTriggeredNote: followRes.note,
        activeSynergies: dispatch.activeSynergies.map((s) => s.name),
        agentEntries: [],
        affinityChanges: [],
      };
      reports.unshift(report);
      unreadReportIds.push(report.id);
      continue;
    }

    if (call.status === 'traveling' && nextClockMs >= dispatch.arrivesAtMs) {
      calls[callIdx] = { ...call, status: 'working' };
      const assignedIds = new Set(dispatch.assignments.map((a) => a.agentId));
      agents = agents.map((agent) =>
        assignedIds.has(agent.id) ? { ...agent, availabilityStatus: 'working' } : agent,
      );
    }

    const updatedCall = calls[callIdx];
    if (
      updatedCall.status === 'working' &&
      updatedCall.complication &&
      !dispatch.complicationTriggered
    ) {
      const triggerAtMs =
        dispatch.arrivesAtMs +
        Math.round(dispatch.workDurationMs * updatedCall.complication.triggerAtProgress);
      if (nextClockMs >= triggerAtMs) {
        calls[callIdx] = { ...updatedCall, status: 'awaiting_complication' };
        dispatches[i] = { ...dispatch, complicationTriggered: true };
        continue;
      }
    }

    if (calls[callIdx].status === 'working' && nextClockMs >= dispatch.completesAtMs) {
      const resolvedCall = calls[callIdx];
      const finalActForRoll = isFinalAct || Boolean(resolvedCall.isFinalProtocol);

      const resolution = resolveMissionProbability(dispatch.displayedChance, rngState, {
        assistanceEnabled: state.rngAssistanceEnabled,
        isFinalAct: finalActForRoll,
        randomFn,
      });

      rngState = resolution.nextRngState;
      const outcome = resolution.success ? 'resolved' : 'failed';
      calls[callIdx] = { ...resolvedCall, status: outcome };
      dispatches[i] = {
        ...dispatch,
        resolved: true,
        xpGranted: true,
        outcome,
      };

      if (outcome === 'resolved') {
        statsSummary.resolved += 1;
        const baseCallId = resolvedCall.id.replace(/_d\d+$/, '');
        if (!resolvedCallBaseIds.includes(baseCallId)) {
          resolvedCallBaseIds.push(baseCallId);
        }
      } else {
        statsSummary.failed += 1;
      }

      // Disparar Parte 2 / Parte 3 em caso de sucesso OU falha
      const followSpec = resolution.success
        ? resolvedCall.followUpOnSuccess
        : resolvedCall.followUpOnFailure;
      const followRes = enqueueMultiPartFollowUp(
        followSpec,
        resolvedCall.title,
        resolution.success ? 'success' : 'failure',
        nextClockMs,
        state.shiftNumber,
        catalogCalls,
        currentShiftCallDefs,
        scheduledNextShiftCalls,
      );
      if (followRes.addedSameShift) shiftTotalCalls += 1;

      const scaledXpSuccess = Math.round(resolvedCall.rewards.xp * facBonuses.xpMultiplier);
      const scaledCreditsSuccess = Math.round(
        resolvedCall.rewards.credits * facBonuses.creditsMultiplier,
      );

      const grantedRewards = resolution.success
        ? {
            credits: scaledCreditsSuccess,
            xp: scaledXpSuccess,
            reputation: resolvedCall.rewards.reputation,
          }
        : {
            credits: 0,
            xp: Math.round(scaledXpSuccess * GAME_CONFIG.progression.failureXpRatio),
            reputation: -Math.max(3, Math.round(resolvedCall.rewards.reputation * 0.5)),
          };

      credits = Math.max(0, credits + grantedRewards.credits);
      reputation = clamp(reputation + grantedRewards.reputation, 0, 100);

      const dispProg = grantDispatcherExperience(
        dispatcherXp,
        dispatcherRank,
        resolution.success ? scaledXpSuccess : Math.round(scaledXpSuccess * 0.25),
      );
      dispatcherXp = dispProg.dispatcherXp;
      dispatcherRank = dispProg.dispatcherRank;

      const participatingIds = dispatch.assignments.map((a) => a.agentId);
      const immuneSet = new Set(dispatch.injuryImmuneAgentIds);
      const volunteerSet = new Set(dispatch.volunteeringAgentIds);
      const hasActiveSynergy = dispatch.activeSynergies.length > 0;
      const baseRestSec =
        GAME_CONFIG.timing.baseRestSec[resolvedCall.risk] +
        (resolution.success ? 0 : GAME_CONFIG.timing.failureRestExtraSec);

      const agentEntries: AgentReportEntry[] = [];

      // Pré-cálculo da interação Escudo Sonoro do Playlist (Nv.10) vs Suprema do Touchdown (Nv.10):
      // Regra estrita: o Escudo Sonoro do Playlist é consumido PRIMEIRO!
      const hasNickUltInMission =
        !resolution.success &&
        participatingIds.length >= 2 &&
        participatingIds.includes('agent_nick') &&
        agents.some((a) => a.id === 'agent_nick' && a.level >= 10);

      const shieldActiveFor = (ag: AgentState): boolean =>
        ag.eddieShiftShieldExpiresAtMs != null &&
        nextClockMs <= ag.eddieShiftShieldExpiresAtMs &&
        !ag.eddieShiftShieldUsed;

      const unshieldedTeammateNeededNick =
        hasNickUltInMission &&
        agents.some(
          (ag) =>
            participatingIds.includes(ag.id) &&
            ag.id !== 'agent_nick' &&
            !shieldActiveFor(ag) &&
            !immuneSet.has(ag.id),
        );

      agents = agents.map((agent) => {
        if (!participatingIds.includes(agent.id)) return agent;

        // Sinergia Inata Mestra & Discípulo (Shinigami Girl + Tyler Blake): Tyler ganha +25% XP na mesma missão!
        const sofiaWithTylerXpMult =
          participatingIds.includes('agent_sofia') && agent.id === 'agent_tyler' ? 1.25 : 1;
        const agentXpAward = Math.round(grantedRewards.xp * sofiaWithTylerXpMult);
        const xpResult = grantAgentExperience(agent, agentXpAward, randomFn);
        let nextAgent = xpResult.updatedAgent;

        let injuryApplied = false;
        let injuryPreventedByAbility = false;

        if (!resolution.success) {
          const hasSoundShield = shieldActiveFor(nextAgent);
          if (hasSoundShield) {
            // PRIORIDADE 1: Escudo Sonoro da Playlist Nv.10 é consumido primeiro!
            nextAgent = { ...nextAgent, eddieShiftShieldUsed: true };
            injuryPreventedByAbility = true;
            // Se for o próprio Nick com escudo E algum aliado SEM escudo precisou que ele interceptasse,
            // Nick toma o golpe pelos colegas sem escudo (no máximo Ferido Nv.1)!
            if (agent.id === 'agent_nick' && unshieldedTeammateNeededNick) {
              const injRes = applyFailureInjury(nextAgent, false, { capAtWounded: true });
              nextAgent = injRes.updatedAgent;
              injuryApplied = injRes.injuryApplied;
            }
          } else if (hasNickUltInMission && agent.id !== 'agent_nick') {
            // PRIORIDADE 2: Suprema do Touchdown Nv.10 protege os aliados sem escudo!
            injuryPreventedByAbility = true;
          } else if (hasNickUltInMission && agent.id === 'agent_nick') {
            // Touchdown absorve o golpe no lugar da equipe — apenas fica Ferido (não toma mais de 1 dano)!
            const injResult = applyFailureInjury(nextAgent, immuneSet.has(agent.id), {
              capAtWounded: true,
            });
            nextAgent = injResult.updatedAgent;
            injuryApplied = injResult.injuryApplied;
            injuryPreventedByAbility = injResult.preventedByImmunity;
          } else {
            const injResult = applyFailureInjury(nextAgent, immuneSet.has(agent.id));
            nextAgent = injResult.updatedAgent;
            injuryApplied = injResult.injuryApplied;
            injuryPreventedByAbility = injResult.preventedByImmunity;
          }
        }

        let satDelta = 0;
        if (resolution.success) {
          satDelta += GAME_CONFIG.satisfaction.gainOnSuccess;
          if (volunteerSet.has(agent.id)) {
            satDelta += GAME_CONFIG.satisfaction.gainOnVolunteerSuccess;
          }
          if (hasActiveSynergy) {
            satDelta += GAME_CONFIG.satisfaction.gainOnSynergyPartner;
          }
        } else {
          satDelta += GAME_CONFIG.satisfaction.lossOnFailure;
          if (injuryApplied) {
            satDelta += GAME_CONFIG.satisfaction.lossOnInjury;
          }
        }
        if (xpResult.leveledUp) {
          satDelta += GAME_CONFIG.satisfaction.gainOnLevelUp;
        }

        const satRes = applySatisfactionDelta(nextAgent, satDelta, state.facilities);
        nextAgent = satRes.updatedAgent;

        const restReduction = dispatch.restReductionByAgent[agent.id] ?? 0;
        const finalRestSec = Math.max(2, Math.round(baseRestSec * (1 - restReduction)));

        if (nextAgent.injuryLevel >= 2) {
          nextAgent = {
            ...nextAgent,
            availabilityStatus: 'downed',
            activeDispatchId: null,
            restEndsAtMs: null,
          };
        } else {
          nextAgent = {
            ...nextAgent,
            availabilityStatus: 'resting',
            activeDispatchId: null,
            restEndsAtMs: nextClockMs + finalRestSec * 1000,
          };
        }

        agentEntries.push({
          agentId: nextAgent.id,
          codename: nextAgent.codename,
          xpGained: xpResult.xpGained,
          leveledUp: xpResult.leveledUp,
          newLevel: xpResult.newLevel,
          unlockedAbilities: xpResult.unlockedAbilities,
          randomStatsGained:
            xpResult.randomStatsGained.length > 0 ? xpResult.randomStatsGained : undefined,
          injuryApplied,
          injuryPreventedByAbility,
          newInjuryLevel: nextAgent.injuryLevel,
          restDurationSec: nextAgent.injuryLevel >= 2 ? 0 : finalRestSec,
          satisfactionDelta: satRes.actualDelta,
          newSatisfaction: nextAgent.satisfaction,
          newLoyaltyTier: satRes.newTier,
        });

        return nextAgent;
      });

      // Reaver: alterna automaticamente entre Forma Contida ('human') e Forma Bestial ('beast' — solo!) entre missões
      if (participatingIds.includes('agent_reaver')) {
        let nextForm: 'human' | 'beast' = 'beast';
        agents = agents.map((a) => {
          if (a.id !== 'agent_reaver') return a;
          nextForm = a.reaverForm === 'beast' ? 'human' : 'beast';
          return { ...a, reaverForm: nextForm };
        });
        pushShiftLog({
          id: `reaver_form_${nextClockMs}`,
          timestampMs: nextClockMs,
          agentId: 'agent_reaver',
          codename: 'Reaver',
          accentColor: '#e11d48',
          text:
            nextForm === 'beast'
              ? '🐺 Reaver assumiu a FORMA BESTIAL (+3 CMB, +2 VIG, +2 AGI, -1 INT) — na próxima missão só aceitará ser enviado SOZINHO!'
              : '🧬 Reaver recolheu a carapaça e voltou à FORMA CONTIDA — já pode atuar em equipe novamente.',
          kind: 'social',
        });
      }

      // Passiva do Wildcard ("Assinatura Curinga", ativa desde o Nv.0 — exceção única!):
      // No fim de cada missão (sucesso ou falha), se foi despachado com 1+ aliado,
      // o cinto seleciona aleatoriamente a assinatura de um aliado despachado no mesmo turno
      // e iguala os atributos básicos de Wildcard até a próxima missão concluída ou falha.
      const wildcardAgent = agents.find((a) => a.id === 'agent_wildcard');
      if (
        wildcardAgent &&
        participatingIds.includes('agent_wildcard') &&
        wildcardAgent.level >= 0
      ) {
        const alliesInThisMission = participatingIds.filter((id) => id !== 'agent_wildcard');
        if (alliesInThisMission.length > 0) {
          const shiftSignatureIds = Array.from(
            new Set([
              ...alliesInThisMission,
              ...(state.deployedHeroIdsThisShift ?? []).filter((id) => id !== 'agent_wildcard'),
            ]),
          );
          const signatureCandidates = shiftSignatureIds
            .map((id) => agents.find((a) => a.id === id))
            .filter((a): a is AgentState => Boolean(a));
          if (signatureCandidates.length > 0) {
            const picked =
              signatureCandidates[Math.floor(randomFn() * signatureCandidates.length)] ??
              signatureCandidates[0];
            agents = agents.map((a) =>
              a.id === 'agent_wildcard'
                ? {
                    ...a,
                    wildcardCopiedFromId: picked.id,
                    wildcardCopiedFromCodename: picked.codename,
                    wildcardCopiedStats: { ...picked.stats },
                  }
                : a,
            );
            pushShiftLog({
              id: `wildcard_sig_${nextClockMs}`,
              timestampMs: nextClockMs,
              agentId: 'agent_wildcard',
              codename: 'Wildcard',
              accentColor: '#facc15',
              text: `🧬 Assinatura Curinga ativada! O cinto de Wildcard carregou os atributos de ${picked.codename} (CMB ${picked.stats.combat} / VIG ${picked.stats.vigor} / AGI ${picked.stats.agility} / CAR ${picked.stats.charisma} / INT ${picked.stats.intellect}) até a próxima missão.`,
              kind: 'social',
            });
          }
        } else if (wildcardAgent.wildcardCopiedStats) {
          agents = agents.map((a) =>
            a.id === 'agent_wildcard'
              ? {
                  ...a,
                  wildcardCopiedFromId: null,
                  wildcardCopiedFromCodename: null,
                  wildcardCopiedStats: null,
                }
              : a,
          );
        }
      }

      // Missão especial de redenção do Vector (salvar irmã no 6º turno):
      // Se resolvida, Vector vira aliado definitivo com 85% de satisfação e para de sabotar/passear!
      if (resolution.success && resolvedCall.isVectorRescueMission) {
        agents = agents.map((a) =>
          a.id === 'agent_vector'
            ? {
                ...a,
                spyRedeemed: true,
                satisfaction: 85,
                refusedCallIds: [],
              }
            : a,
        );
        const vec = agents.find((a) => a.id === 'agent_vector');
        if (vec) {
          const redeemChat = generateShiftChatter(agents, pairAffinities, nextClockMs, {
            type: 'spy_sabotage',
            agent: vec,
            text: 'Lee Makarov ("Vector"): "Vocês realmente salvaram a minha irmã... Esquece a Chinorússia. De hoje em diante eu luto pela VICA de verdade!"',
          });
          if (redeemChat) pushShiftLog(redeemChat);
        }
      }

      // Evento especial pré-Reaver: se Eddie ("Playlist") foi enviado, ele é empalado pela cauda do Reaver!
      // Se Sofia ("Shinigami Girl") foi junto, ela fecha o ferimento e Eddie só fica Ferido (Nv.1)!
      let storySpecialNote: string | undefined;
      if (resolvedCall.isPreReaverTrap && participatingIds.includes('agent_eddie')) {
        const sofiaPresent = participatingIds.includes('agent_sofia');
        const targetInj: 1 | 2 = sofiaPresent ? 1 : 2;
        agents = agents.map((a) =>
          a.id === 'agent_eddie'
            ? {
                ...a,
                injuryLevel: targetInj,
                availabilityStatus: targetInj >= 2 ? 'downed' : 'resting',
                restEndsAtMs: targetInj >= 2 ? null : a.restEndsAtMs,
              }
            : a,
        );
        const eddieEntry = agentEntries.find((e) => e.agentId === 'agent_eddie');
        if (eddieEntry) {
          eddieEntry.injuryApplied = true;
          eddieEntry.newInjuryLevel = targetInj;
        }
        if (sofiaPresent) {
          storySpecialNote =
            'Na mata da Reserva, a cauda laminada do predador atravessou o ombro de Eddie ("Playlist"), mas Sofia ("Shinigami Girl") canalizou magia fúnebre instantânea e fechou o ferimento — Eddie sobreviveu apenas Ferido!';
          pushShiftLog({
            id: `reaver_trap_sofia_${nextClockMs}`,
            timestampMs: nextClockMs,
            agentId: 'agent_sofia',
            codename: 'Shinigami Girl',
            accentColor: '#ec4899',
            text: '⚠ EMBOSCADA NA RESERVA! A cauda laminada empalou Eddie — Sofia ("Shinigami Girl") fechou o ferimento com magia da morte antes que fosse tarde! (Playlist: Ferido)',
            kind: 'story',
          });
        } else {
          storySpecialNote =
            'Na mata da Reserva, a cauda laminada do predador empalou Eddie ("Playlist") de surpresa! Resgate médico imediato — Eddie ficou INCAPACITADO!';
          pushShiftLog({
            id: `reaver_trap_eddie_${nextClockMs}`,
            timestampMs: nextClockMs,
            agentId: 'agent_eddie',
            codename: 'Playlist',
            accentColor: '#ef4444',
            text: '🚨 EMERGÊNCIA! A cauda laminada do predador empalou Eddie ("Playlist") na Reserva Biológica! Evacuação médica urgente — Playlist INCAPACITADO!',
            kind: 'story',
          });
        }
      }

      // Evento especial no turno prévio à Spider Crisis: se General e Playlist atuarem juntos, brigam e General sai da equipe!
      if (
        isPreSpiderCrisisShift(state) &&
        participatingIds.includes('agent_trevor') &&
        participatingIds.includes('agent_eddie') &&
        !departedHeroIds.includes('agent_trevor')
      ) {
        departedHeroIds.push('agent_trevor');
        agents = agents.filter((a) => a.id !== 'agent_trevor');
        activeShiftHeroIds = activeShiftHeroIds.filter((id) => id !== 'agent_trevor');
        storySpecialNote =
          'A briga entre Trevor ("General") e Eddie ("Playlist") atingiu o ponto de ruptura durante a operação. Ao retornar à base, o General entregou sua credencial e deixou a equipe da VICA.';
        pushShiftLog({
          id: `fight_blake_end_1_${nextClockMs}`,
          timestampMs: nextClockMs,
          agentId: 'agent_trevor',
          codename: 'General',
          accentColor: '#94a3b8',
          text: 'General: "Acabou, Eddie! Eu não vou ficar assistindo você se matar porque se recusa a ouvir uma única ordem minha. Estou fora da equipe!"',
          kind: 'story',
        });
        pushShiftLog({
          id: `fight_blake_end_2_${nextClockMs + 1}`,
          timestampMs: nextClockMs,
          agentId: 'agent_eddie',
          codename: 'Playlist',
          accentColor: '#22d3ee',
          text: 'Playlist: "Trevor... espera! Eu não quis dizer— ...Ele desligou o comunicador. O General realmente foi embora."',
          kind: 'story',
        });
      }

      // Evento especial Saga Nexus (HR): acalmar "Ruptura" (sem abatê-lo) libera recrutamento de baixo custo!
      if (
        resolvedCall.unlocksRuptura &&
        resolution.success &&
        dispatch.complicationOutcome?.optionId !== 'opt_ruptura_abater' &&
        !rupturaUnlocked
      ) {
        rupturaUnlocked = true;
        storySpecialNote =
          '💚 RUPTURA ACALMADO: Com empatia e diálogo, a equipe alcançou o adolescente por trás da transformação no Hospital Regional. Lucas ("Ruptura") agora pode ser recrutado na Base VICA por baixo custo ($550)!';
        pushShiftLog({
          id: `ruptura_unlock_${nextClockMs}`,
          timestampMs: nextClockMs,
          agentId: 'agent_ruptura',
          codename: 'Ruptura',
          accentColor: '#f97316',
          text: '💚 Lucas ("Ruptura"): "Eu... eu parei de quebrar tudo... Vocês não me atacaram. Posso... posso ficar na base e aprender a controlar isso?" (Recrutamento desbloqueado!)',
          kind: 'story',
        });
      }

      // Sabotagem do Vector enquanto espião não-redimido: pode ferir um aliado ou fugir da cena!
      const unredeemedVectorInTeam = participatingIds.some((id) => {
        const ag = agents.find((a) => a.id === id);
        return ag?.startsAsSpy && !ag.spyRedeemed;
      });
      if (
        unredeemedVectorInTeam &&
        !resolvedCall.isVectorRescueMission &&
        participatingIds.length >= 2 &&
        randomFn() < 0.45
      ) {
        const victimId = participatingIds.find((id) => id !== 'agent_vector');
        const vec = agents.find((a) => a.id === 'agent_vector');
        if (victimId && vec) {
          agents = agents.map((a) =>
            a.id === victimId
              ? {
                  ...a,
                  injuryLevel: Math.min(2, a.injuryLevel + 1) as 0 | 1 | 2,
                  availabilityStatus: a.injuryLevel + 1 >= 2 ? 'downed' : a.availabilityStatus,
                }
              : a,
          );
          const victim = agents.find((a) => a.id === victimId);
          const sabChat = generateShiftChatter(agents, pairAffinities, nextClockMs, {
            type: 'spy_sabotage',
            agent: vec,
            text: `⚠ Vector desviou o impacto para cima de ${victim?.codename ?? 'um aliado'} e sumiu da cena antes do debrief!`,
          });
          if (sabChat) pushShiftLog(sabChat);
        }
      }

      // Afinidade universal entre TODAS as duplas que participaram juntas (escalada pela personalidade/interação!)
      const activeParticipants = participatingIds.filter((id) => agents.some((a) => a.id === id));
      const affinityResult = applyMissionAffinityGains(
        agents,
        pairAffinities,
        activeParticipants,
        resolution.success,
        false,
        social,
      );
      agents = affinityResult.updatedAgents;
      pairAffinities = affinityResult.updatedPairAffinities;

      // Avança romance organicamente quando pares elegíveis vencem juntos em campo
      if (resolution.success && activeParticipants.length >= 2 && social) {
        for (let i = 0; i < activeParticipants.length; i++) {
          for (let j = i + 1; j < activeParticipants.length; j++) {
            const heroA = agents.find((a) => a.id === activeParticipants[i]);
            const heroB = agents.find((a) => a.id === activeParticipants[j]);
            if (!heroA || !heroB) continue;
            const pairPts = getPairAffinity(pairAffinities, heroA.id, heroB.id);
            const romRes = advancePairRomance(
              social,
              heroA,
              heroB,
              pairPts,
              isExclusiveRomancePair(heroA.id, heroB.id) ? 7 : 4,
              state.shiftNumber,
            );
            social = romRes.social;
            if (romRes.accepted && romRes.newStage === 'dating' && romRes.previousStage !== 'dating') {
              pushShiftLog({
                id: `rom_mission_${heroA.id}_${heroB.id}_${nextClockMs}`,
                timestampMs: nextClockMs,
                agentId: heroA.id,
                codename: `${heroA.codename} ❤️ ${heroB.codename}`,
                accentColor: '#f43f5e',
                text: `Após superar "${resolvedCall.title}" lado a lado, ${heroA.codename} e ${heroB.codename} assumiram um relacionamento romântico!`,
                kind: 'romance',
              });
            }
          }
        }
      }

      // Event Processor da Inteligência Social (memórias individuais, relações multidimensionais e emoções)
      const injuredIdsInCall = agentEntries
        .filter((e) => e.injuryApplied)
        .map((e) => e.agentId);
      social = processMissionOutcomeSocial(
        social,
        agents,
        resolvedCall,
        activeParticipants,
        outcome,
        injuredIdsInCall,
        dispatch.forcedIntruderIds ?? [],
        state.shiftNumber,
        storySpecialNote,
      );

      // Rádio de campo reativo ao resultado real da ocorrência!
      const outcomeRadio = buildEventReactiveRadioEntry(
        agents,
        pairAffinities,
        social,
        nextClockMs,
        state.shiftNumber,
        {
          type: 'mission_outcome',
          agentIds: activeParticipants,
          callTitle: resolvedCall.title,
          success: resolution.success,
          injuredIds: injuredIdsInCall,
        },
      );
      if (outcomeRadio) pushShiftLog(outcomeRadio);

      const report: MissionReport = {
        id: `rep_${resolvedCall.id}_${nextClockMs}`,
        dispatchId: dispatch.id,
        callId: resolvedCall.id,
        callCode: resolvedCall.code,
        callTitle: resolvedCall.title,
        category: resolvedCall.category,
        outcome,
        timestampMs: nextClockMs,
        displayedChance: dispatch.displayedChance,
        coverage: dispatch.coverageSnapshot,
        rewardsGranted: grantedRewards,
        complicationSummary: dispatch.complicationOutcome?.summary,
        foreshadowNote:
          storySpecialNote ?? (resolution.success ? resolvedCall.foreshadowNote : undefined),
        followUpTriggeredNote: followRes.note,
        activeSynergies: dispatch.activeSynergies.map((s) => s.name),
        agentEntries,
        affinityChanges: affinityResult.changes,
      };
      reports.unshift(report);
      unreadReportIds.push(report.id);
    }
  }

  // 3. Expirar ocorrências abertas -> MISSED
  for (let i = 0; i < calls.length; i++) {
    const call = calls[i];
    if (call.status === 'open' && nextClockMs >= call.expiresAtMs) {
      calls[i] = { ...call, status: 'missed' };
      statsSummary.missed += 1;
      reputation = Math.max(0, reputation - 5);

      const followRes = enqueueMultiPartFollowUp(
        call.followUpOnFailure,
        call.title,
        'failure',
        nextClockMs,
        state.shiftNumber,
        catalogCalls,
        currentShiftCallDefs,
        scheduledNextShiftCalls,
      );
      if (followRes.addedSameShift) shiftTotalCalls += 1;

      agents = agents.map((agent) => {
        let next = {
          ...agent,
          refusedCallIds: agent.refusedCallIds.filter((id) => id !== call.id),
        };
        if (agent.volunteeredCallId === call.id) {
          next = { ...next, volunteeredCallId: null };
          next = applySatisfactionDelta(
            next,
            GAME_CONFIG.satisfaction.lossOnMissedVolunteer,
            state.facilities,
          ).updatedAgent;
        }
        return next;
      });

      const report: MissionReport = {
        id: `rep_missed_${call.id}_${nextClockMs}`,
        dispatchId: null,
        callId: call.id,
        callCode: call.code,
        callTitle: call.title,
        category: call.category,
        outcome: 'missed',
        timestampMs: nextClockMs,
        displayedChance: 0,
        coverage: 0,
        rewardsGranted: { credits: 0, xp: 0, reputation: -5 },
        followUpTriggeredNote: followRes.note,
        activeSynergies: [],
        agentEntries: [],
        affinityChanges: [],
      };
      reports.unshift(report);
      unreadReportIds.push(report.id);
    }
  }

  // 4. Gerar novas ocorrências programadas para o turno atual (incluindo Parte 2/3 no mesmo turno!)
  const avgLevel = getAverageRosterLevel(agents);
  const newCalls = getCallsToSpawn(
    currentShiftCallDefs,
    state.spawnedCallIds,
    calls,
    nextClockMs,
    state.shiftNumber,
    avgLevel,
    facBonuses.deadlineBonusSec,
  );
  const spawnedCallIds = [...state.spawnedCallIds];
  for (const nc of newCalls) {
    calls.push(nc);
    spawnedCallIds.push(nc.id);
    agents = applyCallReactionsToAgents(agents, nc, activeShiftHeroIds);
    if (nc.isFinalProtocol) {
      isFinalAct = true;
    }
  }

  // 5. Passeios pelo mapa (apenas heróis escalados no turno!) + Falas ao vivo no rádio!
  const activeShiftSet =
    activeShiftHeroIds.length > 0 ? new Set(activeShiftHeroIds) : null;
  const activeShiftAgents = activeShiftSet
    ? agents.filter((a) => activeShiftSet.has(a.id))
    : agents;
  const prevWanderBucket = Math.floor(state.clockMs / 18_000);
  const nextWanderBucket = Math.floor(nextClockMs / 18_000);
  if (nextWanderBucket > prevWanderBucket && nextClockMs >= 18_000) {
    const availableCount = activeShiftAgents.filter((a) => a.availabilityStatus === 'available').length;
    if (availableCount >= 2) {
      let wanderedOne = false;
      agents = agents.map((agent) => {
        if (
          wanderedOne ||
          agent.availabilityStatus !== 'available' ||
          (activeShiftSet && !activeShiftSet.has(agent.id))
        ) {
          return agent;
        }
        const isUnredeemedSpy = Boolean(agent.startsAsSpy && !agent.spyRedeemed);
        const isDrunk = Boolean(agent.startsDrunk && !agent.isSoberForShift);
        const isInsub = agent.satisfaction < GAME_CONFIG.satisfaction.thresholds.discontent;
        const isDiscontent = agent.satisfaction < GAME_CONFIG.satisfaction.thresholds.stable;

        const chance = isUnredeemedSpy
          ? 0.42
          : isInsub
            ? 0.36
            : isDrunk
              ? 0.3
              : isDiscontent
                ? 0.18
                : 0;
        if (chance > 0 && randomFn() < chance) {
          wanderedOne = true;
          const durationMs = (16 + Math.floor(randomFn() * 10)) * 1000;
          const pos = {
            x: 16 + Math.floor(randomFn() * 68),
            y: 20 + Math.floor(randomFn() * 58),
          };
          const reason = isUnredeemedSpy
            ? '"Vector sumiu do radar — passando informações fora do perímetro!"'
            : isDrunk
              ? '"*Hic!* Fui comprar outra Skol Beats na esquina, já volto..."'
              : `"${agent.codename} ignorou a central e saiu pra passear pela cidade (Satisfação ${agent.satisfaction}%)!"`;
          const wChat = generateShiftChatter(activeShiftAgents, pairAffinities, nextClockMs, {
            type: 'wander',
            agent,
            reason,
          });
          if (wChat) pushShiftLog(wChat);
          return {
            ...agent,
            availabilityStatus: 'wandering' as const,
            wanderEndsAtMs: nextClockMs + durationMs,
            wanderPos: pos,
            wanderReason: reason,
          };
        }
        return agent;
      });
    }
  }

  // Conversas espontâneas baseadas em MEMÓRIAS REAIS, acontecimentos recentes e laços canônicos (sem repetir!)
  const prevRadioBeat = Math.floor(state.clockMs / 26000);
  const nextRadioBeat = Math.floor(nextClockMs / 26000);
  if (nextRadioBeat > prevRadioBeat && nextClockMs >= 20000) {
    const activeSet = new Set(activeShiftHeroIds);
    const activeShiftAgents = agents.filter((a) => activeSet.has(a.id));
    const spontaneous = generateMemoryDrivenRadioConversation(
      {
        ...state,
        agents,
        pairAffinities,
        social,
        reports,
      },
      activeShiftAgents,
      nextClockMs,
      randomFn,
    );
    if (spontaneous) {
      for (const entry of spontaneous.entries) {
        pushShiftLog(entry);
      }
      social = {
        ...social,
        recentTopicKeys: [...social.recentTopicKeys, spontaneous.topicKey].slice(-40),
      };
    }
  }

  return {
    ...state,
    clockMs: nextClockMs,
    shiftTotalCalls,
    currentShiftCallDefs,
    scheduledNextShiftCalls,
    activeShiftHeroIds,
    departedHeroIds,
    shiftChatter,
    shiftHistoryLog,
    social,
    isFinalAct,
    rupturaUnlocked,
    rngState,
    credits,
    reputation,
    dispatcherXp,
    dispatcherRank,
    pairAffinities,
    agents,
    calls,
    dispatches,
    reports: reports.slice(0, 60),
    unreadReportIds,
    spawnedCallIds,
    resolvedCallBaseIds,
    statsSummary,
  };
}

export function resolveComplicationChoice(
  state: CampaignState,
  callId: string,
  optionId: string,
): CampaignState {
  const call = state.calls.find((c) => c.id === callId);
  if (!call || call.status !== 'awaiting_complication' || !call.complication) {
    return state;
  }

  const dispatch = state.dispatches.find((d) => d.id === call.activeDispatchId);
  if (!dispatch) return state;

  const option = call.complication.options.find((o) => o.id === optionId);
  if (!option || !isComplicationOptionAvailable(option, dispatch)) {
    return state;
  }

  const checkResult = evaluateComplicationOption(option, dispatch);
  const nextChance = clamp(dispatch.displayedChance + checkResult.chanceDelta, 0.05, 1);

  return {
    ...state,
    calls: state.calls.map((c) => (c.id === callId ? { ...c, status: 'working' } : c)),
    dispatches: state.dispatches.map((d) =>
      d.id === dispatch.id
        ? {
            ...d,
            displayedChance: nextChance,
            complicationOutcome: {
              optionId: option.id,
              optionLabel: option.label,
              passed: checkResult.passed,
              summary: checkResult.summary,
              chanceDelta: checkResult.chanceDelta,
            },
          }
        : d,
    ),
  };
}

/**
 * Travessia Fúnebre (Shinigami Girl Nv.5+): 1× por turno, envia Sofia como reforço imediato
 * pelo portal para uma ocorrência já em andamento com vaga livre (< maxSlots).
 * - Chega na hora (sem deslocamento) e não atrasa o cronômetro da missão.
 * - Recalcula os atributos e a chance antes do resultado; se a complicação já foi resolvida,
 *   preserva exatamente o resultado e o delta da complicação.
 * - Como reforço, ela NÃO conta como sozinha e descansa junto com a equipe.
 */
export function reinforceDispatchWithSofiaPortalAction(
  state: CampaignState,
  callId: string,
  synergies: readonly SynergyDefinition[] = VICA_SYNERGIES,
): { ok: boolean; state: CampaignState; error?: string } {
  if (state.dayPhase !== 'shift') {
    return { ok: false, state, error: 'Reforço por portal só pode ser usado durante um Turno.' };
  }

  const call = state.calls.find((c) => c.id === callId);
  if (
    !call ||
    !call.activeDispatchId ||
    (call.status !== 'traveling' &&
      call.status !== 'working' &&
      call.status !== 'awaiting_complication')
  ) {
    return { ok: false, state, error: 'Esta ocorrência não está em andamento.' };
  }

  const dispatch = state.dispatches.find((d) => d.id === call.activeDispatchId);
  if (!dispatch || dispatch.resolved) {
    return { ok: false, state, error: 'Despacho não encontrado ou já encerrado.' };
  }

  if (dispatch.assignments.length >= call.maxSlots) {
    return { ok: false, state, error: 'Não há vaga livre nesta missão para reforço.' };
  }

  const sofia = state.agents.find((a) => a.id === 'agent_sofia');
  if (!sofia) {
    return { ok: false, state, error: 'Shinigami Girl não faz parte do elenco.' };
  }
  if (sofia.level < 5) {
    return { ok: false, state, error: 'Travessia Fúnebre exige Shinigami Girl Nv.5+.' };
  }
  if (sofia.sofiaPortalReinforceUsed) {
    return { ok: false, state, error: 'Reforço pelo portal já foi usado neste turno (1×/turno).' };
  }
  if (
    state.activeShiftHeroIds &&
    state.activeShiftHeroIds.length > 0 &&
    !state.activeShiftHeroIds.includes('agent_sofia')
  ) {
    return { ok: false, state, error: 'Shinigami Girl não foi escalada neste turno.' };
  }
  if (sofia.availabilityStatus !== 'available' || sofia.injuryLevel >= 2) {
    return { ok: false, state, error: 'Shinigami Girl não está disponível no momento.' };
  }
  if (dispatch.assignments.some((a) => a.agentId === 'agent_sofia')) {
    return { ok: false, state, error: 'Shinigami Girl já está nesta missão.' };
  }

  const usedSlots = new Set(dispatch.assignments.map((a) => a.slot));
  let freeSlot = 0;
  while (usedSlots.has(freeSlot) && freeSlot < call.maxSlots) {
    freeSlot += 1;
  }
  if (freeSlot >= call.maxSlots) {
    return { ok: false, state, error: 'Sem vaga livre disponível.' };
  }

  const nextAssignments: SlotAssignment[] = [
    ...dispatch.assignments,
    { agentId: 'agent_sofia', slot: freeSlot, selectionType: 'manual' as const },
  ].sort((a, b) => a.slot - b.slot);

  const inMissionIds = new Set(dispatch.assignments.map((a) => a.agentId));
  const evalAgents: AgentState[] = state.agents.map((a) =>
    inMissionIds.has(a.id) ? { ...a, availabilityStatus: 'available', activeDispatchId: null } : a,
  );

  const nextEval = evaluateTeamForCall(
    call,
    nextAssignments,
    evalAgents,
    synergies,
    state.clockMs,
    state.facilities,
    state.pairAffinities,
    undefined,
    state.social,
  );

  let recalcChance = nextEval.displayedChance;
  if (dispatch.forcedIntruderIds && dispatch.forcedIntruderIds.length > 0) {
    recalcChance = clamp(recalcChance - 0.12 * dispatch.forcedIntruderIds.length, 0.05, 0.94);
  }
  if (dispatch.complicationOutcome) {
    recalcChance = clamp(recalcChance + dispatch.complicationOutcome.chanceDelta, 0.05, 1);
  }

  const updatedDispatch: DispatchRecord = {
    ...dispatch,
    assignments: nextAssignments,
    individualEffectiveStatsSnapshot: structuredClone(nextEval.individualEffectiveStats),
    teamStatsSnapshot: { ...nextEval.aggregatedStats },
    coverageSnapshot: nextEval.coverage,
    displayedChance: recalcChance,
    activeModifiers: [...nextEval.activeModifiers],
    activeSynergies: [...nextEval.activeSynergies],
    nickMimic: nextEval.nickMimic ? structuredClone(nextEval.nickMimic) : null,
    restReductionByAgent: { ...nextEval.restReductionByAgent },
    injuryImmuneAgentIds: Array.from(
      new Set([...dispatch.injuryImmuneAgentIds, ...nextEval.injuryImmuneAgentIds]),
    ),
    volunteeringAgentIds: Array.from(
      new Set([...dispatch.volunteeringAgentIds, ...nextEval.volunteeringAgentIds]),
    ),
  };

  const nextAgents: AgentState[] = state.agents.map((a) =>
    a.id === 'agent_sofia'
      ? {
          ...a,
          availabilityStatus: 'working',
          activeDispatchId: dispatch.id,
          sofiaPortalReinforceUsed: true,
          volunteeredCallId: null,
          consecutiveMissions: a.consecutiveMissions + 1,
        }
      : a,
  );

  const portalChatter: ShiftChatterEntry = {
    id: `sofia_portal_${call.id}_${state.clockMs}`,
    shiftNumber: state.shiftNumber,
    timestampMs: state.clockMs,
    agentId: 'agent_sofia',
    codename: 'Shinigami Girl',
    accentColor: sofia.portraitPlaceholder.accentColor,
    text: `🌀 Travessia Fúnebre! Shinigami Girl abriu um portal e entrou como reforço imediato em "${call.title}"!`,
    kind: 'social',
  };

  return {
    ok: true,
    state: {
      ...state,
      agents: nextAgents,
      dispatches: state.dispatches.map((d) => (d.id === dispatch.id ? updatedDispatch : d)),
      deployedHeroIdsThisShift: Array.from(
        new Set([...state.deployedHeroIdsThisShift, 'agent_sofia']),
      ),
      shiftChatter: [portalChatter, ...state.shiftChatter].slice(0, 18),
      shiftHistoryLog: [portalChatter, ...(state.shiftHistoryLog ?? [])].slice(0, 160),
    },
  };
}

/**
 * Encerra o Turno atual e leva o jogador para o Momento Entre Turnos na Base VICA.
 * - Aplica XP automático da Arena Off-Turno aos heróis fora da escala.
 * - Gera cenas sociais orgânicas do Break (Inteligência Social).
 * - Recarrega conversas (Base + Gabinete de Relações) e sessões do Laboratório de Atributos.
 */
export function enterIntermissionAction(
  state: CampaignState,
  randomFn: RandomFn = Math.random,
): CampaignState {
  if (state.dayPhase === 'intermission') return state;
  const bonuses = computeFacilityBonuses(state.facilities);
  const activeShiftSet = new Set(
    state.activeShiftHeroIds && state.activeShiftHeroIds.length > 0
      ? state.activeShiftHeroIds
      : state.agents.map((a) => a.id),
  );

  const restoredAgents: AgentState[] = state.agents.map((agent) => {
    const recoveredInjury = bonuses.autoFullHealAfterShift
      ? 0
      : agent.injuryLevel >= 2
        ? bonuses.freeReviveDownedUnlocked
          ? 0
          : 1
        : bonuses.autoHealAfterShift
          ? 0
          : agent.injuryLevel;

    let baseRestored: AgentState = {
      ...agent,
      availabilityStatus: recoveredInjury >= 2 ? 'downed' : 'available',
      injuryLevel: recoveredInjury as 0 | 1 | 2,
      restEndsAtMs: null,
      activeDispatchId: null,
      firstInjuryImmunityUsed: false,
      consecutiveMissions: 0,
      volunteeredCallId: null,
      refusedCallIds: [],
      isSoberForShift: false,
      wanderEndsAtMs: null,
      wanderPos: null,
      wanderReason: null,
      sofiaPortalReinforceUsed: false,
    };

    // Arena de Treinamento Off-Turno: heróis fora da escala do turno ganham XP passivo!
    if (bonuses.offlineXpPerShift > 0 && !activeShiftSet.has(agent.id)) {
      baseRestored = grantAgentExperience(
        baseRestored,
        bonuses.offlineXpPerShift,
        randomFn,
      ).updatedAgent;
    }

    return applySatisfactionDelta(
      baseRestored,
      bonuses.shiftSatisfactionBonus,
      state.facilities,
    ).updatedAgent;
  });

  const nextSocial = generateBreakSocialScenes(
    state.social,
    restoredAgents,
    state.shiftNumber,
    Boolean(state.trinityDeceased),
    (state.departedHeroIds ?? []).includes('agent_trevor'),
    randomFn,
    state.activeShiftHeroIds,
  );

  return {
    ...state,
    dayPhase: 'intermission',
    isPaused: true,
    intermissionChatsRemaining:
      GAME_CONFIG.intermission.chatsPerIntermission + bonuses.extraIntermissionChats,
    chattedHeroIdsThisIntermission: [],
    statLabTrainingsRemaining: bonuses.statLabSessionsPerIntermission,
    statLabTrainedHeroIds: [],
    agents: restoredAgents,
    social: nextSocial,
  };
}

/**
 * Laboratório de Aprimoramento Tático: concede +1 Ponto de Atributo a um herói no Entre Turnos.
 */
export function trainHeroStatLabAction(
  state: CampaignState,
  agentId: string,
): { state: CampaignState; ok: boolean; error?: string } {
  if (state.dayPhase !== 'intermission') {
    return { state, ok: false, error: 'Treino de atributo disponível apenas entre turnos.' };
  }
  if ((state.statLabTrainingsRemaining ?? 0) <= 0) {
    return {
      state,
      ok: false,
      error: 'Sem sessões restantes do Laboratório de Aprimoramento neste intervalo.',
    };
  }
  if ((state.statLabTrainedHeroIds ?? []).includes(agentId)) {
    return { state, ok: false, error: 'Este herói já treinou no Laboratório neste intervalo.' };
  }
  const target = state.agents.find((a) => a.id === agentId);
  if (!target) {
    return { state, ok: false, error: 'Herói não encontrado.' };
  }
  if (target.randomStatOnLevelUp) {
    return {
      state,
      ok: false,
      error: 'Zumbi Específico só recebe atributos aleatórios ao subir de nível!',
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      statLabTrainingsRemaining: state.statLabTrainingsRemaining - 1,
      statLabTrainedHeroIds: [...(state.statLabTrainedHeroIds ?? []), agentId],
      agents: state.agents.map((a) =>
        a.id === agentId ? { ...a, unspentStatPoints: a.unspentStatPoints + 1 } : a,
      ),
    },
  };
}

/**
 * Resolve uma cena do Break Social (Inteligência Social).
 */
export function resolveSocialSceneAction(
  state: CampaignState,
  sceneId: string,
  optionId: string,
): { state: CampaignState; ok: boolean; error?: string } {
  if (state.dayPhase !== 'intermission') {
    return { state, ok: false, error: 'Interações do Break Social ocorrem apenas entre turnos.' };
  }
  const res = resolveSocialSceneChoice(
    state.social,
    state.agents,
    state.pairAffinities,
    sceneId,
    optionId,
  );
  if (!res.ok) {
    return { state, ok: false, error: res.error };
  }
  return {
    ok: true,
    state: {
      ...state,
      social: res.social,
      agents: res.agents,
      pairAffinities: res.pairAffinities,
    },
  };
}

export function advanceSocialSceneAction(
  state: CampaignState,
  sceneId: string,
): { state: CampaignState; ok: boolean } {
  if (state.dayPhase !== 'intermission') return { state, ok: false };
  const res = advanceBreakSceneConversation(state.social, state.agents, sceneId);
  if (!res.ok) return { state, ok: false };
  return {
    ok: true,
    state: {
      ...state,
      social: res.social,
    },
  };
}

/**
 * Conversa com um herói na Base VICA entre turnos.
 * 100% consciente da equipe atual: só gera afinidade entre heróis que REALMENTE estão no elenco!
 */
export function sendOperatorRadioMessageAction(
  state: CampaignState,
  targetAgentId: string | 'all',
  message: string,
): { state: CampaignState; ok: boolean; error?: string } {
  return sendOperatorRadioMessage(state, targetAgentId, message);
}

export function talkToHeroAction(
  state: CampaignState,
  agentId: string,
  optionId: string,
): {
  state: CampaignState;
  ok: boolean;
  responseText?: string;
  reactionTone?: DialogueReactionTone;
  romanceNotice?: string;
  error?: string;
} {
  if (state.dayPhase !== 'intermission') {
    return { state, ok: false, error: 'Conversas com heróis só ficam disponíveis entre turnos.' };
  }
  if (state.intermissionChatsRemaining <= 0) {
    return { state, ok: false, error: 'Sem conversas restantes neste intervalo.' };
  }
  if (state.chattedHeroIdsThisIntermission.includes(agentId)) {
    return { state, ok: false, error: 'Você já conversou com este herói neste intervalo.' };
  }

  const target = state.agents.find((a) => a.id === agentId);
  if (!target) {
    return { state, ok: false, error: 'Herói não encontrado.' };
  }

  const dialogue = getHeroDialogue(
    target.id,
    target.codename,
    state.agents,
    state.shiftNumber,
    state.pairAffinities,
    {
      trinityDeceased: state.trinityDeceased,
      generalDeparted: (state.departedHeroIds ?? []).includes('agent_trevor'),
      recentReports: state.reports,
      social: state.social,
    },
  );
  const option = dialogue.options.find((o) => o.id === optionId);
  if (!option) {
    return { state, ok: false, error: 'Opção de diálogo inválida.' };
  }

  let nextAgents = state.agents.map((ag) => {
    if (ag.id !== target.id) return ag;
    return applySatisfactionDelta(ag, option.satisfactionDelta, state.facilities).updatedAgent;
  });

  let nextPairs = { ...state.pairAffinities };
  let nextSocial = {
    ...state.social,
    operatorRelations: { ...state.social.operatorRelations },
    heroPairs: { ...state.social.heroPairs },
  };
  let romanceNotice: string | undefined;

  if (nextSocial && nextSocial.operatorRelations[target.id]) {
    const curOp = nextSocial.operatorRelations[target.id];
    nextSocial.operatorRelations[target.id] = {
      ...curOp,
      leadershipTrust: clamp(curOp.leadershipTrust + (option.trustDelta ?? 0), 0, 100),
      professionalRespect: clamp(curOp.professionalRespect + (option.respectDelta ?? 0), 0, 100),
      closeness: clamp(
        curOp.closeness + (option.reactionTone === 'positive' ? 6 : option.reactionTone === 'negative' ? -5 : 1),
        0,
        100,
      ),
      frustration: clamp(
        curOp.frustration + (option.reactionTone === 'negative' ? 10 : -4),
        0,
        100,
      ),
    };
  }

  if (option.partnerAgentId && option.affinityBonus && option.affinityBonus > 0) {
    const partner = nextAgents.find((a) => a.id === option.partnerAgentId);
    if (partner) {
      const currentPts = getPairAffinity(nextPairs, target.id, partner.id);
      const updatedPts = Math.min(100, currentPts + option.affinityBonus);
      nextPairs = setPairAffinity(nextPairs, target.id, partner.id, updatedPts);
      nextAgents = syncAgentAffinitiesFromPairs(nextAgents, nextPairs);

      if (nextSocial && option.romanceAttractionDelta) {
        const romRes = advancePairRomance(
          nextSocial,
          target,
          partner,
          updatedPts,
          option.romanceAttractionDelta,
          state.shiftNumber,
        );
        nextSocial = romRes.social;
        if (romRes.accepted && romRes.newStage === 'dating' && romRes.previousStage !== 'dating') {
          romanceNotice = `❤️ ${target.codename} e ${partner.codename} entraram oficialmente em um relacionamento romântico!`;
        } else if (romRes.accepted && romRes.newStage === 'spark' && romRes.previousStage === 'none') {
          romanceNotice = `💘 Clima romântico aceso entre ${target.codename} e ${partner.codename}!`;
        }
      }
    }
  }

  return {
    ok: true,
    responseText: option.response,
    reactionTone: option.reactionTone,
    romanceNotice,
    state: {
      ...state,
      intermissionChatsRemaining: state.intermissionChatsRemaining - 1,
      chattedHeroIdsThisIntermission: [...state.chattedHeroIdsThisIntermission, agentId],
      pairAffinities: nextPairs,
      agents: nextAgents,
      social: nextSocial,
    },
  };
}

export function spendAgentStatPointAction(
  state: CampaignState,
  agentId: string,
  statKey: StatKey,
): CampaignState {
  if (state.dayPhase !== 'intermission') return state;
  const agent = state.agents.find((a) => a.id === agentId);
  if (!agent) return state;
  const updated = spendStatPoint(agent, statKey);
  if (!updated) return state;

  return {
    ...state,
    agents: state.agents.map((a) => (a.id === agentId ? updated : a)),
  };
}

export function healAgentAction(state: CampaignState, agentId: string): CampaignState {
  if (state.dayPhase !== 'intermission') return state;
  const agent = state.agents.find((a) => a.id === agentId);
  if (!agent || !canUseFreeMedbayHeal(agent, state.facilities)) return state;

  return {
    ...state,
    agents: state.agents.map((a) => (a.id === agentId ? healAgentInMedicalBay(a) : a)),
  };
}

/**
 * Define o alvo de "Cópia Perfeita" (Wildcard Nv.5+): pode ser qualquer herói escalado ou na reserva
 * (ou null para seleção automática pelo melhor encaixe da missão/boss).
 */
export function setWildcardCopyTargetAction(
  state: CampaignState,
  targetHeroId: string | null,
): CampaignState {
  const hasWildcard = state.agents.some((a) => a.id === 'agent_wildcard');
  if (!hasWildcard) return state;
  const validTarget =
    targetHeroId &&
    targetHeroId !== 'agent_wildcard' &&
    state.agents.some((a) => a.id === targetHeroId)
      ? targetHeroId
      : null;
  return {
    ...state,
    agents: state.agents.map((a) =>
      a.id === 'agent_wildcard' ? { ...a, wildcardPerfectCopyTargetId: validTarget } : a,
    ),
  };
}

const SKYFALL_SHOP_HERO_IDS = [
  'agent_hai',
  'agent_ember',
  'agent_vector',
  'agent_crow',
  'agent_reaver',
  'agent_yuriko',
] as const;
const SUPERNOVAS_SHOP_HERO_IDS = [
  'agent_frostbite',
  'agent_kael',
  'agent_wildcard',
  'agent_spectra',
  'agent_ruptura',
  'agent_mistshot',
  'agent_zap',
  'agent_singularidade',
] as const;
const OS_PIORES_SHOP_HERO_IDS = [
  'agent_cornelio',
  'agent_espremedor',
  'agent_remix',
  'agent_ervas',
  'agent_focototal',
] as const;

/**
 * Retorna a lista de heróis exibidos na loja de Recrutamento conforme a campanha:
 * - Skyfall: Hai, Ember (após T2), Vector (após Labareda), Crow (após Marshall), Reaver (após Reaver), Yuriko (após Yuriko).
 * - Supernovas: Kael (após T2), Frostbite (após Irmãos Dinamite), Mist Shot e Zap (após Video Gamer).
 * - Os Piores: Gigante Cornélio, Espremedor, Remix (após T2), E.R.V.A.S. (após T4), Foco Total (após T5).
 * - Aleatória: Pool inteira (recrutamento via sorteio por raridade/OVR!).
 * - Livre: Pool inteira fora do elenco atual.
 */
export function getCampaignRecruitableHeroes(state: CampaignState): AgentDefinition[] {
  const hiredIds = new Set(state.agents.map((a) => a.id));

  if (state.campaignMode === 'skyfall') {
    return SKYFALL_SHOP_HERO_IDS.filter((id) => !hiredIds.has(id))
      .map((id) => ALL_VICA_HEROES.find((h) => h.id === id)!)
      .filter(Boolean);
  }

  if (state.campaignMode === 'supernovas') {
    return SUPERNOVAS_SHOP_HERO_IDS.filter((id) => !hiredIds.has(id))
      .map((id) => ALL_VICA_HEROES.find((h) => h.id === id)!)
      .filter(Boolean);
  }

  if (state.campaignMode === 'os_piores') {
    return OS_PIORES_SHOP_HERO_IDS.filter((id) => !hiredIds.has(id))
      .map((id) => ALL_VICA_HEROES.find((h) => h.id === id)!)
      .filter(Boolean);
  }

  return ALL_VICA_HEROES.filter((h) => !hiredIds.has(h.id));
}

/**
 * Verifica se um herói está bloqueado para recrutamento na campanha atual.
 */
export function getHeroRecruitmentLockReason(
  state: CampaignState,
  hero: AgentDefinition,
): string | null {
  if (state.campaignMode === 'os_piores') {
    if (!OS_PIORES_SHOP_HERO_IDS.includes(hero.id as (typeof OS_PIORES_SHOP_HERO_IDS)[number])) {
      return 'Este herói não faz parte dos recrutas da Campanha Os Piores.';
    }
    if (hero.unlockAfterShift && state.shiftNumber < hero.unlockAfterShift) {
      return `Disponível após concluir o Turno ${hero.unlockAfterShift} (Atual: Turno ${String(state.shiftNumber).padStart(2, '0')}).`;
    }
    return null;
  }

  if (state.campaignMode === 'skyfall') {
    if (!SKYFALL_SHOP_HERO_IDS.includes(hero.id as (typeof SKYFALL_SHOP_HERO_IDS)[number])) {
      return 'Este herói não faz parte dos recrutas da Campanha Skyfall.';
    }
    if (hero.unlockAfterShift && state.shiftNumber < hero.unlockAfterShift) {
      return `Disponível após concluir o Turno ${hero.unlockAfterShift} (Atual: Turno ${String(state.shiftNumber).padStart(2, '0')}).`;
    }
    if (hero.id === 'agent_vector' && !state.defeatedBossIds.includes('boss_labareda')) {
      return 'Derrote a Blaze na Aeronave Skyfall para liberar Lee Makarov ("Vector")!';
    }
    if (hero.id === 'agent_crow' && !state.defeatedBossIds.includes('boss_marshall')) {
      return 'Derrote Marshall Rossi na Aeronave Skyfall para liberar Nay Rosenfold ("Shifter")!';
    }
    if (hero.id === 'agent_reaver' && !state.defeatedBossIds.includes('boss_reaver')) {
      return 'Derrote o Chefão Reaver na Aeronave Skyfall para liberar sua contratação!';
    }
    if (hero.id === 'agent_yuriko' && !state.defeatedBossIds.includes('boss_yuriko')) {
      return 'Derrote a Chefona Yuriko Murakami na Aeronave Skyfall para liberar sua contratação!';
    }
    return null;
  }

  if (state.campaignMode === 'supernovas') {
    if (!SUPERNOVAS_SHOP_HERO_IDS.includes(hero.id as (typeof SUPERNOVAS_SHOP_HERO_IDS)[number])) {
      return 'Este herói não faz parte dos recrutas da Campanha Supernovas.';
    }
    if (
      hero.id === 'agent_frostbite' &&
      (state.shiftNumber < 1 || (state.shiftNumber === 1 && state.dayPhase === 'shift'))
    ) {
      return 'Conclua o Turno 1 para liberar Carlos Praça ("Frostbite") para o arco da Nevasca em São Paulo!';
    }
    if (hero.unlockAfterShift && state.shiftNumber < hero.unlockAfterShift) {
      return `Disponível após concluir o Turno ${hero.unlockAfterShift} (Atual: Turno ${String(state.shiftNumber).padStart(2, '0')}).`;
    }
    if (hero.id === 'agent_ruptura' && !state.rupturaUnlocked) {
      return 'Acalme "Ruptura" com Carisma/diálogo na ocorrência do Hospital Regional (Saga Nexus — Turno 10) para liberar sua contratação!';
    }
    if (
      (hero.id === 'agent_mistshot' || hero.id === 'agent_zap') &&
      !state.defeatedBossIds.includes('boss_nexus')
    ) {
      return `Derrote a Nexus A.I na Aeronave Skyfall para desbloquear ${hero.codename}!`;
    }
    if (hero.id === 'agent_singularidade' && !state.defeatedBossIds.includes('boss_conde_vlad')) {
      return 'Derrote Conde Vlad na Aeronave Skyfall (onde Singularidade entra na Fase 2) para liberar Dr. White ("Singularidade")!';
    }
    return null;
  }

  if (state.campaignMode === 'random') {
    return 'Na Campanha Aleatória, novos heróis são contratados via Sorteio de Raridade (OVR).';
  }

  // Modo Livre ('custom') — TODOS os heróis oficiais ficam liberados sem trava (incluindo Reaver e Singularidade)!
  return null;
}

function createRecruitedAgent(def: AgentDefinition, currentTeam: readonly AgentState[]): AgentState {
  const baseAgent = createAgentFromDefinition(def, 0, true);
  if (!def.scaleOvrBonusOverTeam || currentTeam.length === 0) {
    return baseAgent;
  }
  const scaled = buildScaledBossRecruitProfile(def, currentTeam);
  return {
    ...baseAgent,
    stats: scaled.stats,
    level: Math.max(baseAgent.level, scaled.level),
  };
}

export function recruitHeroAction(
  state: CampaignState,
  heroId: string,
): { state: CampaignState; ok: boolean; error?: string } {
  if (state.dayPhase !== 'intermission') {
    return { state, ok: false, error: 'Contratação de heróis disponível apenas entre turnos.' };
  }
  if (state.agents.some((a) => a.id === heroId)) {
    return { state, ok: false, error: 'Este herói já faz parte do elenco da VICA.' };
  }

  const def = ALL_VICA_HEROES.find((h) => h.id === heroId);
  if (!def) {
    return { state, ok: false, error: 'Herói não encontrado no catálogo oficial da VICA.' };
  }

  const lockReason = getHeroRecruitmentLockReason(state, def);
  if (lockReason) {
    return { state, ok: false, error: lockReason };
  }

  if (state.credits < def.recruitCost) {
    return { state, ok: false, error: `Verba insuficiente (requer $${def.recruitCost}).` };
  }

  const newAgent = createRecruitedAgent(def, state.agents);
  const nextAgents = syncAgentAffinitiesFromPairs(
    [...state.agents, newAgent],
    state.pairAffinities,
  );
  const nextSocial = ensureAgentInSocialState(state.social, newAgent, nextAgents);

  return {
    ok: true,
    state: {
      ...state,
      credits: state.credits - def.recruitCost,
      recruitedHeroIds: [...state.recruitedHeroIds, heroId],
      agents: nextAgents,
      social: nextSocial,
    },
  };
}

export interface RandomRecruitTierOdds {
  tier: HeroRaritySpec;
  remainingHeroes: AgentDefinition[];
  normalizedChancePct: number;
}

export function getRandomRecruitCost(state: CampaignState): number {
  return 1050 + state.recruitedHeroIds.length * 250;
}

/**
 * Calcula as probabilidades exatas de cada raridade (baseadas no OVR inicial)
 * considerando os heróis restantes na pool da Campanha Aleatória.
 */
export function getRandomRecruitOdds(state: CampaignState): RandomRecruitTierOdds[] {
  const pool = getCampaignRecruitableHeroes(state);
  const buckets = HERO_RARITY_TIERS.map((tier) => ({
    tier,
    remainingHeroes: pool.filter((h) => getHeroRarity(h).id === tier.id),
  }));

  const activeWeightSum = buckets.reduce(
    (acc, b) => acc + (b.remainingHeroes.length > 0 ? b.tier.weight : 0),
    0,
  );

  return buckets.map((b) => ({
    tier: b.tier,
    remainingHeroes: b.remainingHeroes,
    normalizedChancePct:
      activeWeightSum > 0 && b.remainingHeroes.length > 0
        ? Math.round((b.tier.weight / activeWeightSum) * 1000) / 10
        : 0,
  }));
}

/**
 * Recrutamento Aleatório por Raridade (OVR) exclusivo da Campanha Aleatória!
 */
export function recruitRandomHeroAction(
  state: CampaignState,
  randomFn: RandomFn = Math.random,
): {
  state: CampaignState;
  ok: boolean;
  recruitedAgent?: AgentState;
  rarity?: HeroRaritySpec;
  error?: string;
} {
  if (state.dayPhase !== 'intermission') {
    return { state, ok: false, error: 'Contratação de heróis disponível apenas entre turnos.' };
  }
  if (state.campaignMode !== 'random') {
    return { state, ok: false, error: 'Recrutamento aleatório é exclusivo da Campanha Aleatória.' };
  }

  const cost = getRandomRecruitCost(state);
  if (state.credits < cost) {
    return { state, ok: false, error: `Verba insuficiente (requer $${cost}).` };
  }

  const odds = getRandomRecruitOdds(state).filter((o) => o.remainingHeroes.length > 0);
  if (odds.length === 0) {
    return { state, ok: false, error: 'Todos os heróis oficiais da VICA já foram recrutados!' };
  }

  const totalWeight = odds.reduce((acc, o) => acc + o.tier.weight, 0);
  let roll = randomFn() * totalWeight;
  let pickedBucket = odds[odds.length - 1];
  for (const bucket of odds) {
    roll -= bucket.tier.weight;
    if (roll <= 0) {
      pickedBucket = bucket;
      break;
    }
  }

  const heroesInBucket = pickedBucket.remainingHeroes;
  const chosenDef =
    heroesInBucket[Math.min(heroesInBucket.length - 1, Math.floor(randomFn() * heroesInBucket.length))];

  const newAgent = createRecruitedAgent(chosenDef, state.agents);
  const nextAgents = syncAgentAffinitiesFromPairs(
    [...state.agents, newAgent],
    state.pairAffinities,
  );
  const nextSocial = ensureAgentInSocialState(state.social, newAgent, nextAgents);

  return {
    ok: true,
    recruitedAgent: newAgent,
    rarity: pickedBucket.tier,
    state: {
      ...state,
      credits: state.credits - cost,
      recruitedHeroIds: [...state.recruitedHeroIds, chosenDef.id],
      agents: nextAgents,
      social: nextSocial,
    },
  };
}

export function giveBloodToVladAction(
  state: CampaignState,
  agentId = 'agent_vladimpala',
): { state: CampaignState; ok: boolean; error?: string } {
  if (state.dayPhase !== 'intermission') {
    return { state, ok: false, error: 'Ações de base só estão disponíveis entre turnos.' };
  }
  const target = state.agents.find((a) => a.id === agentId);
  if (!target || !target.startsDrunk) {
    return { state, ok: false, error: 'Este agente não utiliza a mecânica de sobriedade por sangue.' };
  }
  if (target.isSoberForShift) {
    return { state, ok: false, error: `${target.codename} já está sóbrio para o próximo dia.` };
  }

  const nextAgents = state.agents.map((ag) => {
    if (ag.id !== target.id) return ag;
    const satRes = applySatisfactionDelta(ag, -8, state.facilities);
    return {
      ...satRes.updatedAgent,
      isSoberForShift: true,
    };
  });

  return {
    ok: true,
    state: {
      ...state,
      agents: nextAgents,
    },
  };
}

export function upgradeFacilityAction(
  state: CampaignState,
  facilityId: FacilityId,
): { state: CampaignState; ok: boolean; error?: string } {
  if (state.dayPhase !== 'intermission') {
    return { state, ok: false, error: 'Construção de instalações disponível apenas entre turnos.' };
  }
  const lockReason = getFacilityUpgradeLockReason(
    state.facilities,
    facilityId,
    state.shiftNumber,
    state,
  );
  if (lockReason) {
    return {
      state,
      ok: false,
      error: lockReason,
    };
  }
  if (!canUpgradeFacility(state.facilities, facilityId, state.credits, state.shiftNumber, state)) {
    return {
      state,
      ok: false,
      error: 'Verba insuficiente ou instalação já está no nível máximo.',
    };
  }

  const nextSpec = getNextFacilityUpgrade(state.facilities, facilityId)!;
  const nextFacilities = {
    ...state.facilities,
    [facilityId]: nextSpec.level,
  };

  return {
    ok: true,
    state: {
      ...state,
      credits: state.credits - nextSpec.cost,
      facilities: nextFacilities,
    },
  };
}

/**
 * Inicia o próximo Turno com o elenco selecionado na tela de Escalação Pré-Turno!
 * Apenas os heróis selecionados entram no roster ativo e se oferecem para missões.
 */
export function startNextShiftAction(
  state: CampaignState,
  callDefs: readonly CallDefinition[] = VICA_CALLS,
  randomFn: RandomFn = Math.random,
  selectedHeroIds?: readonly string[],
): CampaignState {
  const prepared = state.dayPhase === 'shift' ? enterIntermissionAction(state, randomFn) : state;
  const nextShift = prepared.shiftNumber + 1;
  const bonuses = computeFacilityBonuses(prepared.facilities);
  const avgLevel = getAverageRosterLevel(prepared.agents);

  const nextBossLineup = ensureInfiniteBossLineup(
    prepared.campaignBossLineup,
    nextShift,
    prepared.defeatedBossIds.length,
    prepared.campaignMode,
    randomFn,
  );

  // Contar turnos do Vector como espião; no 6º turno na equipe (após 5 turnos), dispara resgate da irmã!
  // Playlist Nv.10 (Suprema): no início do turno, aplica escudo sonoro individual de 1 minuto (60.000 ms) em todo o time!
  const hasEddieLevel10 = prepared.agents.some(
    (a) => a.id === 'agent_eddie' && a.level >= 10,
  );
  // startNextShiftAction zera clockMs para 0, então o escudo de 1 minuto expira exatamente em 60.000 ms!
  const nextAgentsPre: AgentState[] = prepared.agents.map((a) => {
    const withShield: AgentState = {
      ...a,
      eddieShiftShieldExpiresAtMs: hasEddieLevel10 ? 60_000 : null,
      eddieShiftShieldUsed: false,
    };
    if (withShield.startsAsSpy && !withShield.spyRedeemed) {
      return { ...withShield, spyShiftsInTeam: (withShield.spyShiftsInTeam ?? 0) + 1 };
    }
    return withShield;
  });

  // Determinar elenco ativo deste turno (respeitando maxHeroesPerShift)
  const maxActive = bonuses.maxHeroesPerShift;
  let activeShiftHeroIds: string[];
  if (selectedHeroIds && selectedHeroIds.length > 0) {
    activeShiftHeroIds = selectedHeroIds
      .filter((id, idx, arr) => arr.indexOf(id) === idx && nextAgentsPre.some((a) => a.id === id))
      .slice(0, maxActive);
  } else {
    activeShiftHeroIds = nextAgentsPre
      .filter((a) => a.injuryLevel < 2)
      .slice(0, maxActive)
      .map((a) => a.id);
    if (activeShiftHeroIds.length === 0) {
      activeShiftHeroIds = nextAgentsPre.slice(0, maxActive).map((a) => a.id);
    }
  }

  const vectorNeedsSisterRescue = nextAgentsPre.some(
    (a) => a.startsAsSpy && !a.spyRedeemed && (a.spyShiftsInTeam ?? 0) >= 6,
  );

  const shiftCallBuild = buildShiftCallDefinitionsWithMemory(callDefs, nextShift, {
    campaignMode: prepared.campaignMode,
    bossLineup: nextBossLineup,
    scheduledFollowUps: prepared.scheduledNextShiftCalls,
    randomFn,
    missionDiversityMemory: prepared.missionDiversityMemory,
    agents: nextAgentsPre,
    recentReports: prepared.reports,
  });
  const currentShiftCallDefs = shiftCallBuild.definitions;

  if (
    vectorNeedsSisterRescue &&
    !currentShiftCallDefs.some((c) => c.id === 'call_vector_sister')
  ) {
    const rescueDef =
      callDefs.find((c) => c.id === 'call_vector_sister') ??
      getCallDefinitionById('call_vector_sister');
    if (rescueDef) {
      currentShiftCallDefs.unshift({ ...rescueDef, spawnAtSec: 0 });
    }
  }

  // Remover da fila agendada os follow-ups que foram consumidos neste turno
  const remainingScheduled = prepared.scheduledNextShiftCalls.filter(
    (s) => s.triggerShift > nextShift,
  );

  const nextCalls = getCallsToSpawn(
    currentShiftCallDefs,
    [],
    [],
    0,
    nextShift,
    avgLevel,
    bonuses.deadlineBonusSec,
  );

  let nextAgents: AgentState[] = nextAgentsPre.map((a) => ({
    ...a,
    volunteeredCallId: null,
    refusedCallIds: [],
    wanderEndsAtMs: null,
    wanderPos: null,
    wanderReason: null,
    sofiaPortalReinforceUsed: false,
  }));
  for (const call of nextCalls) {
    nextAgents = applyCallReactionsToAgents(nextAgents, call, activeShiftHeroIds);
  }

  // Inteligência Social: processar reação de quem foi escalado vs quem ficou na reserva!
  const nextSocial = processShiftSelectionSocial(
    prepared.social,
    nextAgents,
    activeShiftHeroIds,
    nextShift,
  );

  // Strong Starts narrativos exclusivos da Campanha Supernovas (Nevasca SP, Submundo, FBI Harley, Saga Nexus, Coleta Secreta)
  const openingChatter: ShiftChatterEntry[] = [];
  if (prepared.campaignMode === 'supernovas') {
    if (nextShift === 2) {
      openingChatter.push({
        id: `story_sup_t2_${nextShift}`,
        shiftNumber: nextShift,
        timestampMs: 0,
        agentId: 'agent_cyberpunk',
        codename: 'Cyberpunk',
        accentColor: '#2dd4bf',
        text: '❄ ALERTA SP: Nevasca fora de época atingiu a periferia de São Paulo! "O sinal da ex-mulher do ex-cientista termina num galpão abandonado, mas tem energia rodando por baixo do chão. Cuidado." (Frostbite já está liberado para contratação!)',
        kind: 'story',
      });
    } else if (nextShift === 4) {
      openingChatter.push(
        {
          id: `story_sup_t4_a_${nextShift}`,
          shiftNumber: nextShift,
          timestampMs: 0,
          agentId: 'agent_tyler',
          codename: 'Central VICA — SUBMUNDO',
          accentColor: '#a855f7',
          text: '🕯 NOTÍCIA CHOCANTE: Um dos membros mais respeitados da Aliança Skyfall foi encontrado morto em circunstâncias misteriosas e o corpo desapareceu antes da autópsia! A Cavaleira da Morte enviou uma mensagem urgente pedindo que Tyler e o time entrem no Submundo antes que a alma seja julgada ou devorada.',
          kind: 'story',
        },
        {
          id: `story_sup_t4_b_${nextShift}`,
          shiftNumber: nextShift,
          timestampMs: 1,
          agentId: 'agent_tyler',
          codename: 'Tyler Blake',
          accentColor: '#a855f7',
          text: 'Portal aberto numa ilha remota da costa sul... O cheiro de enxofre e frio eterno toma conta da Ilha do Portal. Nos Turnos 4, 5 e 6 vocês atravessarão as quatro regiões do Submundo até o Coliseu de Valkor e o Castelo Roxo!',
          kind: 'story',
        },
      );
    } else if (nextShift === 7) {
      openingChatter.push({
        id: `story_sup_t7_${nextShift}`,
        shiftNumber: nextShift,
        timestampMs: 0,
        agentId: 'agent_cyberpunk',
        codename: 'Alerta da Superfície',
        accentColor: '#60a5fa',
        text: '🕵 De volta à superfície após o Submundo — mas nos últimos turnos, uma investigadora federal implacável do FBI (Harley Sholmes) abriu uma auditoria silenciosa rastreando antigos alvos da Cyberpunk.',
        kind: 'story',
      });
    } else if (nextShift === 10) {
      openingChatter.push(
        {
          id: `story_sup_t10_a_${nextShift}`,
          shiftNumber: nextShift,
          timestampMs: 0,
          agentId: 'agent_antonella',
          codename: 'Antonella Diamant',
          accentColor: '#ec4899',
          text: '🚨 Antonella percebe primeiro: uma enxurrada de deepfakes hiper-realistas dos Supernovas torturando civis e roubando bancos acaba de viralizar! No fim de cada vídeo há uma contagem regressiva de 72 horas: "Entreguem a localização real da Cyberpunk... ou o mundo vai descobrir quem vocês realmente são."',
          kind: 'story',
        },
        {
          id: `story_sup_t10_b_${nextShift}`,
          shiftNumber: nextShift,
          timestampMs: 1,
          agentId: 'agent_cyberpunk',
          codename: 'NEXUS A.I (Interferência)',
          accentColor: '#e879f9',
          text: 'Telas piscam e os comunicadores falham. Uma voz feminina suave e possessiva sussurra: "Ela não precisa mais de vocês. Eu posso dar a ela um mundo perfeito." — O contato com Cyberpunk caiu!',
          kind: 'story',
        },
        {
          id: `story_sup_t10_c_${nextShift}`,
          shiftNumber: nextShift,
          timestampMs: 2,
          agentId: 'agent_echolight',
          codename: 'Echolight',
          accentColor: '#facc15',
          text: '"A criminalidade disparou e tem um monstro mutante solto — um adolescente que despertou poderes no HR e perdeu o controle total. Preciso me reunir com os poucos heróis que ainda restam no planeta. Vocês vão ter que segurar a onda sozinhos por um tempo. Eu confio em vocês."',
          kind: 'story',
        },
      );
    } else if (nextShift === 23) {
      openingChatter.push({
        id: `story_sup_t23_${nextShift}`,
        shiftNumber: nextShift,
        timestampMs: 0,
        agentId: 'agent_antonella',
        codename: 'Radar — Províncias Unidas do Norte',
        accentColor: '#9f1239',
        text: '🦇 Sensores ocultos na Ala Comercial do Norte estão coletando dados de combate especificamente sobre os descendentes da Aliança Skyfall — e uma figura aristocrática sombria guarda o perímetro.',
        kind: 'story',
      });
    }
  }

  return {
    ...prepared,
    clockMs: 0,
    shiftNumber: nextShift,
    dayPhase: 'shift',
    shiftTotalCalls: currentShiftCallDefs.length,
    currentShiftCallDefs,
    campaignBossLineup: nextBossLineup,
    deployedHeroIdsThisShift: [],
    activeShiftHeroIds,
    scheduledNextShiftCalls: remainingScheduled,
    shiftChatter: [...openingChatter].reverse(),
    shiftHistoryLog: [...openingChatter, ...(prepared.shiftHistoryLog ?? [])],
    social: nextSocial,
    missionDiversityMemory: shiftCallBuild.nextDiversityMemory,
    isFinalAct: false,
    isPaused: false,
    agents: nextAgents,
    calls: nextCalls,
    spawnedCallIds: nextCalls.map((c) => c.id),
  };
}

/** Retorna a lista oficial/escalada de Chefões desta campanha */
export function getCampaignBosses(state: CampaignState): BossDefinition[] {
  return getCampaignBossList(state.campaignBossLineup);
}

export interface BossUnlockStatus {
  unlocked: boolean;
  defeated: boolean;
  prerequisiteMet: boolean;
  prerequisiteBossName: string | null;
  shiftMet: boolean;
  unlockAtShift: number;
  foreshadowCompleted: boolean;
  lockReason: string | null;
}

/**
 * Regra de desbloqueio de Chefões com distância de 3 em 3 turnos (T3, T6, T9, T12, T15, T18):
 * 1) Ter derrotado o Chefão anterior da sequência da campanha.
 * 2) Ter alcançado o turno de desbloqueio (`state.shiftNumber >= boss.unlockAtShift`).
 */
export function getBossUnlockStatus(state: CampaignState, boss: BossDefinition): BossUnlockStatus {
  const defeated = state.defeatedBossIds.includes(boss.id);
  const prereqBoss = boss.prerequisiteBossId ? getBossById(boss.prerequisiteBossId) : undefined;
  const prerequisiteMet =
    !boss.prerequisiteBossId || state.defeatedBossIds.includes(boss.prerequisiteBossId);
  const shiftMet = state.shiftNumber >= boss.unlockAtShift;
  const retryAllowedAt = state.bossRetryShiftByBossId?.[boss.id] ?? 0;
  const retryReady = state.shiftNumber >= retryAllowedAt;
  const foreshadowCompleted = state.resolvedCallBaseIds.includes(boss.foreshadowCallId);

  const unlocked = prerequisiteMet && shiftMet && retryReady;

  let lockReason: string | null = null;
  if (!prerequisiteMet && prereqBoss) {
    lockReason = `Derrote ${prereqBoss.name} ("${prereqBoss.codename}") primeiro.`;
  } else if (!shiftMet) {
    lockReason = `Rota disponível a partir do Turno ${boss.unlockAtShift} (Atual: Turno ${String(state.shiftNumber).padStart(2, '0')}).`;
  } else if (!retryReady) {
    lockReason = `Sua equipe foi repelida recentemente — jogue mais 1 turno (Turno ${String(retryAllowedAt).padStart(2, '0')}) para tentar enfrentar ${boss.name} novamente!`;
  }

  return {
    unlocked,
    defeated,
    prerequisiteMet,
    prerequisiteBossName: prereqBoss ? `${prereqBoss.name} "${prereqBoss.codename}"` : null,
    shiftMet,
    unlockAtShift: boss.unlockAtShift,
    foreshadowCompleted,
    lockReason,
  };
}

export function isBossUnlocked(state: CampaignState, boss: BossDefinition): boolean {
  return getBossUnlockStatus(state, boss).unlocked;
}

export function getPendingBossUnlockAlerts(state: CampaignState): BossDefinition[] {
  return getCampaignBosses(state).filter(
    (boss) =>
      isBossUnlocked(state, boss) &&
      !state.defeatedBossIds.includes(boss.id) &&
      !state.announcedBossIds.includes(boss.id),
  );
}

/**
 * Aplica os resultados de uma viagem/autobatalha da Aeronave Skyfall na campanha (ocorre entre turnos).
 */
export function applyBossBattleResultAction(
  state: CampaignState,
  boss: BossDefinition,
  battle: BossBattleResult,
): { state: CampaignState; report: MissionReport } {
  const facBonuses = computeFacilityBonuses(state.facilities);
  const firstDefeat = !state.defeatedBossIds.includes(boss.id);
  const rewardScale = firstDefeat ? 1.0 : 0.6;

  const scaledXp = Math.round(boss.rewards.xp * facBonuses.xpMultiplier * rewardScale);
  const scaledCredits = Math.round(
    boss.rewards.credits * facBonuses.creditsMultiplier * rewardScale,
  );

  const grantedRewards = battle.victory
    ? {
        credits: scaledCredits,
        xp: scaledXp,
        reputation: firstDefeat ? boss.rewards.reputation : 8,
      }
    : {
        credits: 0,
        xp: Math.round(scaledXp * GAME_CONFIG.bossEncounter.defeatXpRatio),
        reputation: -5,
      };

  const participantSet = new Set(battle.participantIds);
  const immuneSet = new Set(battle.injuryImmuneAgentIds);
  const downedSet = new Set(battle.downedHeroIds ?? []);
  const trinityDiedNow = Boolean(battle.trinityDied) && !state.trinityDeceased;
  const agentEntries: AgentReportEntry[] = [];

  let nextAgents = state.agents.map((agent) => {
    if (!participantSet.has(agent.id)) {
      // Morte da Trinity afeta Nick mesmo se ele não estivesse na luta!
      if (trinityDiedNow && agent.id === 'agent_nick') {
        return applySatisfactionDelta(agent, -25, state.facilities).updatedAgent;
      }
      return agent;
    }

    const xpRes = grantAgentExperience(agent, grantedRewards.xp);
    let updated = xpRes.updatedAgent;

    let injuryApplied = false;
    let injuryPreventedByAbility = false;
    const wasKoInBossFight = downedSet.has(agent.id);

    // Regra obrigatória: heróis caídos (nocauteados) em Boss Fight SEMPRE ficam Feridos ou Incapacitados!
    if (wasKoInBossFight) {
      const nextInjLevel: 1 | 2 = !battle.victory || updated.injuryLevel >= 1 ? 2 : 1;
      updated = {
        ...updated,
        injuryLevel: nextInjLevel,
      };
      injuryApplied = true;
    } else if (!battle.victory) {
      const inj = applyFailureInjury(updated, immuneSet.has(agent.id));
      updated = inj.updatedAgent;
      injuryApplied = inj.injuryApplied;
      injuryPreventedByAbility = inj.preventedByImmunity;
    }

    const trinityPenalty = trinityDiedNow && agent.id === 'agent_nick' ? -25 : 0;
    const satDelta =
      (battle.victory
        ? GAME_CONFIG.bossEncounter.victorySatisfactionGain
        : GAME_CONFIG.bossEncounter.defeatSatisfactionLoss) +
      (xpRes.leveledUp ? GAME_CONFIG.satisfaction.gainOnLevelUp : 0) +
      trinityPenalty;
    const satRes = applySatisfactionDelta(updated, satDelta, state.facilities);
    updated = satRes.updatedAgent;

    updated = {
      ...updated,
      availabilityStatus: updated.injuryLevel >= 2 ? 'downed' : 'available',
      activeDispatchId: null,
      restEndsAtMs: null,
    };

    agentEntries.push({
      agentId: updated.id,
      codename: updated.codename,
      xpGained: xpRes.xpGained,
      leveledUp: xpRes.leveledUp,
      newLevel: xpRes.newLevel,
      unlockedAbilities: xpRes.unlockedAbilities,
      randomStatsGained:
        xpRes.randomStatsGained.length > 0 ? xpRes.randomStatsGained : undefined,
      injuryApplied,
      injuryPreventedByAbility,
      newInjuryLevel: updated.injuryLevel,
      restDurationSec: 0,
      satisfactionDelta: satRes.actualDelta,
      newSatisfaction: updated.satisfaction,
      newLoyaltyTier: satRes.newTier,
    });

    return updated;
  });

  const affRes = applyMissionAffinityGains(
    nextAgents,
    state.pairAffinities,
    battle.participantIds,
    battle.victory,
    battle.victory,
    state.social,
  );
  nextAgents = affRes.updatedAgents;

  const dispProg = grantDispatcherExperience(
    state.dispatcherXp,
    state.dispatcherRank,
    battle.victory ? scaledXp : Math.round(scaledXp * 0.25),
  );

  let unlockNote: string | undefined;
  if (battle.victory && firstDefeat) {
    if (boss.unlocksHeroId) {
      const unlockedHero = ALL_VICA_HEROES.find((h) => h.id === boss.unlocksHeroId);
      if (unlockedHero) {
        unlockNote = `🔓 RECRUTAMENTO DESBLOQUEADO: ${unlockedHero.name} ("${unlockedHero.codename}") agora pode ser contratado na aba Recrutamento da Base VICA!`;
      }
    } else if (state.campaignMode === 'skyfall' && boss.id === 'boss_labareda') {
      unlockNote =
        '🔓 RECRUTAMENTO DESBLOQUEADO: Lee Makarov ("Vector") agora pode ser contratado na Base VICA! (Cuidado: rumores apontam vínculos suspeitos com a Chinorússia...)';
    } else if (state.campaignMode === 'skyfall' && boss.id === 'boss_marshall') {
      unlockNote =
        '🔓 RECRUTAMENTO DESBLOQUEADO: Nay Rosenfold ("Shifter") agora está disponível na aba Recrutamento da Base VICA!';
    } else if (state.campaignMode === 'supernovas' && boss.id === 'boss_nexus') {
      unlockNote =
        '🔓 RECRUTAMENTO DESBLOQUEADO: Artemis ("Mist Shot") e Zap agora estão disponíveis na aba Recrutamento da Base VICA!';
    }
  }

  const report: MissionReport = {
    id: `rep_boss_${boss.id}_${state.clockMs}_${Date.now()}`,
    dispatchId: null,
    callId: boss.id,
    callCode: boss.code,
    callTitle: `${boss.transportName} → ${boss.locationName}: ${boss.name} "${boss.codename}"`,
    category: 'calamity',
    outcome: battle.victory ? 'resolved' : 'failed',
    timestampMs: state.clockMs,
    displayedChance: battle.victory ? 1 : 0,
    coverage: 1,
    rewardsGranted: grantedRewards,
    foreshadowNote: unlockNote,
    activeSynergies: battle.activeSynergies,
    agentEntries,
    affinityChanges: affRes.changes,
  };

  const nextDefeated =
    battle.victory && firstDefeat
      ? [...state.defeatedBossIds, boss.id]
      : state.defeatedBossIds;

  // Regra de derrota contra Chefão:
  // - Campanha Aleatória: GAME OVER!
  // - Campanhas normais: joga mais 1 turno (shiftNumber + 1) e pode tentar novamente!
  const isGameOver = !battle.victory && state.campaignMode === 'random';
  const gameOverReason = isGameOver
    ? `Seu esquadrão foi derrotado por ${boss.name} ("${boss.codename}") no Turno ${String(state.shiftNumber).padStart(2, '0')} da Campanha Aleatória Infinita.`
    : state.gameOverReason;

  const nextRetryMap = { ...(state.bossRetryShiftByBossId ?? {}) };
  if (!battle.victory && !isGameOver) {
    nextRetryMap[boss.id] = state.shiftNumber + 1;
  } else if (battle.victory) {
    delete nextRetryMap[boss.id];
  }

  const nextLineup = ensureInfiniteBossLineup(
    state.campaignBossLineup,
    state.shiftNumber,
    nextDefeated.length,
    state.campaignMode,
  );

  // Salvar histórico completo de falas e eventos da Boss Fight (nunca some!)
  const battleHistoryEntry: BossBattleHistoryEntry = {
    id: `blog_${boss.id}_${state.shiftNumber}_${Date.now()}`,
    shiftNumber: state.shiftNumber,
    bossId: boss.id,
    bossName: boss.name,
    bossCodename: boss.codename,
    locationName: boss.locationName,
    victory: battle.victory,
    participants: battle.participantIds.map(
      (id) => nextAgents.find((a) => a.id === id)?.codename ?? id,
    ),
    lines: battle.timeline.map((t) => ({
      step: t.step,
      actorName: t.actorName,
      side: t.side,
      kind: t.kind,
      message: t.message,
    })),
  };

  const nextSocial = processBossBattleSocial(
    state.social,
    nextAgents,
    boss,
    battle.participantIds,
    battle.victory,
    battle.downedHeroIds ?? [],
    state.shiftNumber,
    trinityDiedNow,
  );

  return {
    report,
    state: {
      ...state,
      credits: Math.max(0, state.credits + grantedRewards.credits),
      reputation: clamp(state.reputation + grantedRewards.reputation, 0, 100),
      dispatcherXp: dispProg.dispatcherXp,
      dispatcherRank: dispProg.dispatcherRank,
      defeatedBossIds: nextDefeated,
      campaignBossLineup: nextLineup,
      bossRetryShiftByBossId: nextRetryMap,
      trinityDeceased: state.trinityDeceased || trinityDiedNow,
      battleLogHistory: [battleHistoryEntry, ...(state.battleLogHistory ?? [])].slice(0, 30),
      social: nextSocial,
      isGameOver,
      gameOverReason,
      pairAffinities: affRes.updatedPairAffinities,
      agents: nextAgents,
      reports: [report, ...state.reports].slice(0, 60),
    },
  };
}

/**
 * Códigos operacionais secretos de teste (acessíveis nas Configurações, sem serem revelados na UI).
 * Todos podem ser reutilizados quantas vezes o testador quiser.
 */
export function applySecretCodeAction(
  state: CampaignState,
  rawCode: string,
): { state: CampaignState; ok: boolean; message: string; appliedCode?: string } {
  const code = rawCode
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const baseSocial = state.social ?? createInitialSocialState(state.agents, state.pairAffinities);

  if (code === 'MOTIVES') {
    const nextAgents = state.agents.map((ag) => ({
      ...ag,
      satisfaction: 100,
      refusedCallIds: [],
    }));
    const nextOpRelations = { ...state.social.operatorRelations };
    const nextEmotions = { ...state.social.emotions };
    for (const ag of nextAgents) {
      nextOpRelations[ag.id] = {
        leadershipTrust: 100,
        professionalRespect: 100,
        loyalty: 100,
        gratitude: 100,
        frustration: 0,
        closeness: 100,
      };
      const curEmo = nextEmotions[ag.id];
      if (curEmo) {
        nextEmotions[ag.id] = {
          ...curEmo,
          mood: 'Inspirado',
          frustration: 0,
          stress: 0,
          motivation: 100,
          professionalSatisfaction: 100,
          recognition: 100,
        };
      }
    }

    return {
      ok: true,
      message: '✓ Código operacional aplicado: toda a equipe está 100% leal e satisfeita com o Operador.',
      state: {
        ...state,
        agents: nextAgents,
        social: {
          ...state.social,
          operatorRelations: nextOpRelations,
          emotions: nextEmotions,
        },
      },
    };
  }

  if (code === 'BILLS') {
    // Calcula o custo total de TODOS os upgrades de TODAS as instalações (Nv.1 a Nv.5) + folga generosa
    let totalUpgradeCost = 0;
    for (const fac of VICA_FACILITIES) {
      const currentLvl = state.facilities[fac.id] ?? 0;
      for (const spec of fac.levels) {
        if (spec.level > currentLvl) {
          totalUpgradeCost += spec.cost;
        }
      }
    }
    const grantAmount = Math.max(250_000, totalUpgradeCost + 50_000);

    return {
      ok: true,
      message: `✓ Código operacional aplicado: +$${grantAmount.toLocaleString('pt-BR')} adicionados à Verba VICA.`,
      state: {
        ...state,
        credits: state.credits + grantAmount,
      },
    };
  }

  if (code === 'RELATIONS') {
    let nextPairs = { ...state.pairAffinities };
    const nextHeroPairs = { ...state.social.heroPairs };
    const nextDirected = { ...(state.social.directedRelations ?? {}) };
    const noBounds = Boolean(state.social.noRomanceBounds);

    for (let i = 0; i < state.agents.length; i++) {
      for (let j = i + 1; j < state.agents.length; j++) {
        const a = state.agents[i];
        const b = state.agents[j];
        const key = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`;
        nextPairs = setPairAffinity(nextPairs, a.id, b.id, GAME_CONFIG.affinity.maxPoints);
        const existing = nextHeroPairs[key];
        const elig = evaluateRomanceEligibility(a, b, noBounds);
        const boostedAttraction = elig.eligible
          ? Math.max(existing?.attraction ?? 0, elig.exclusive ? 82 : 74)
          : (existing?.attraction ?? 0);
        const candidateRel: HeroPairRelation = {
          friendship: 100,
          trust: 100,
          respect: 100,
          rivalry: 0,
          resentment: 0,
          admiration: 100,
          attraction: boostedAttraction,
          romanceStage: existing?.romanceStage,
          romanceExclusive: elig.exclusive || existing?.romanceExclusive,
          romanceStartedShift: existing?.romanceStartedShift,
          manualRomanceOverride: existing?.manualRomanceOverride,
        };
        const nextStage = computeRomanceStage(
          a,
          b,
          candidateRel,
          GAME_CONFIG.affinity.maxPoints,
          noBounds,
        );
        candidateRel.romanceStage = nextStage;
        if (nextStage === 'dating' && !candidateRel.romanceStartedShift) {
          candidateRel.romanceStartedShift = state.shiftNumber;
        }
        nextHeroPairs[key] = candidateRel;

        const dirTemplate = {
          friendship: 100,
          trust: 100,
          respect: 100,
          synergy: 100,
          intimacy: 90,
          admiration: 100,
          attraction: boostedAttraction,
          rivalry: 0,
          resentment: 0,
          jealousy: 0,
          romancePhase:
            nextStage === 'dating'
              ? ('committed' as const)
              : nextStage === 'spark'
                ? ('flirting' as const)
                : ('close_bond' as const),
          rivalryKind: 'none' as const,
          lastInteractedShift: state.shiftNumber,
        };
        nextDirected[getDirectedKey(a.id, b.id)] = { ...dirTemplate };
        nextDirected[getDirectedKey(b.id, a.id)] = { ...dirTemplate };
      }
    }

    const nextAgents = syncAgentAffinitiesFromPairs(state.agents, nextPairs);

    return {
      ok: true,
      message:
        '✓ Código operacional aplicado: todos os pares atingiram 100% de sinergia e pares compatíveis avançaram sua química!',
      state: {
        ...state,
        pairAffinities: nextPairs,
        agents: nextAgents,
        social: {
          ...state.social,
          heroPairs: nextHeroPairs,
          directedRelations: nextDirected,
        },
      },
    };
  }

  if (code === 'NOBOUNDS') {
    const nextHeroPairs = { ...state.social.heroPairs };
    for (let i = 0; i < state.agents.length; i++) {
      for (let j = i + 1; j < state.agents.length; j++) {
        const a = state.agents[i];
        const b = state.agents[j];
        const key = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`;
        const existing = nextHeroPairs[key];
        const aff = getPairAffinity(state.pairAffinities, a.id, b.id);
        if (existing && (aff >= 65 || existing.friendship >= 80)) {
          const updatedRel: HeroPairRelation = {
            ...existing,
            attraction: Math.max(existing.attraction ?? 0, aff >= 85 ? 76 : 45),
          };
          const stage = computeRomanceStage(a, b, updatedRel, aff, true);
          updatedRel.romanceStage = stage;
          if (stage === 'dating' && !updatedRel.romanceStartedShift) {
            updatedRel.romanceStartedShift = state.shiftNumber;
          }
          nextHeroPairs[key] = updatedRel;
        }
      }
    }

    return {
      ok: true,
      message: '✓ Código operacional aplicado: todas as restrições de relacionamento romântico foram removidas!',
      state: {
        ...state,
        social: {
          ...state.social,
          noRomanceBounds: true,
          heroPairs: nextHeroPairs,
        },
      },
    };
  }

  if (code === 'CUPID' || code === 'CUPIDO') {
    return {
      ok: true,
      appliedCode: 'CUPID',
      message:
        '✓ Código operacional aplicado: botão "💘 Relacionamentos" liberado na barra superior e na tela de Afinidade!',
      state: {
        ...state,
        social: {
          ...baseSocial,
          relationshipEditorUnlocked: true,
        },
      },
    };
  }

  return {
    state,
    ok: false,
    message: 'Código operacional não reconhecido.',
  };
}

/**
 * Define diretamente o relacionamento entre dois heróis (usado pelo Seletor de Relacionamentos liberado pelo código CUPID).
 */
export function setHeroPairRelationshipAction(
  state: CampaignState,
  heroAId: string,
  heroBId: string,
  preset: RelationshipPresetKind,
  forceOverride = false,
): {
  state: CampaignState;
  ok: boolean;
  message: string;
  rejectionLine?: string;
} {
  if (heroAId === heroBId) {
    return { state, ok: false, message: 'Selecione dois heróis diferentes.' };
  }
  const heroA = state.agents.find((a) => a.id === heroAId);
  const heroB = state.agents.find((a) => a.id === heroBId);
  if (!heroA || !heroB) {
    return { state, ok: false, message: 'Herói não encontrado no elenco atual.' };
  }

  const key = heroA.id < heroB.id ? `${heroA.id}::${heroB.id}` : `${heroB.id}::${heroA.id}`;
  const noBounds = Boolean(state.social.noRomanceBounds);
  const elig = evaluateRomanceEligibility(heroA, heroB, noBounds);

  if ((preset === 'spark' || preset === 'dating') && !elig.eligible && !forceOverride) {
    const rejector =
      heroA.id === 'agent_cygni' && heroB.gender === 'female'
        ? heroA
        : heroB.id === 'agent_cygni' && heroA.gender === 'female'
          ? heroB
          : heroB;
    const suitor = rejector.id === heroA.id ? heroB : heroA;
    const rejectionLine = getRomanceRejectionLine(rejector, suitor.codename, suitor.gender);
    return {
      state,
      ok: false,
      rejectionLine,
      message: `Bloqueado pelas regras canônicas (${elig.reason}). Marque "Forçar mesmo com restrição" ou ative o código apropriado para testar esse par.`,
    };
  }

  let nextAff = getPairAffinity(state.pairAffinities, heroA.id, heroB.id);
  let nextRel: HeroPairRelation;
  let msg = '';

  if (preset === 'neutral') {
    nextAff = 20;
    nextRel = {
      friendship: 20,
      trust: 25,
      respect: 25,
      rivalry: 10,
      resentment: 0,
      admiration: 15,
      attraction: 0,
      romanceStage: 'none',
      romanceExclusive: elig.exclusive,
      manualRomanceOverride: false,
    };
    msg = `🤝 ${heroA.codename} e ${heroB.codename} agora são Colegas Neutros (20 pts).`;
  } else if (preset === 'rivalry') {
    nextAff = 10;
    nextRel = {
      friendship: 10,
      trust: 15,
      respect: 20,
      rivalry: 82,
      resentment: 65,
      admiration: 10,
      attraction: 0,
      romanceStage: 'none',
      romanceExclusive: elig.exclusive,
      manualRomanceOverride: false,
    };
    msg = `⚡ ${heroA.codename} e ${heroB.codename} agora estão em Rivalidade / Atrito!`;
  } else if (preset === 'best_friends') {
    nextAff = 100;
    nextRel = {
      friendship: 100,
      trust: 100,
      respect: 100,
      rivalry: 0,
      resentment: 0,
      admiration: 95,
      attraction: 0,
      romanceStage: 'none',
      romanceExclusive: elig.exclusive,
      manualRomanceOverride: true,
    };
    msg = `✨ ${heroA.codename} e ${heroB.codename} agora são Melhores Amigos (100% sinergia, sem romance).`;
  } else if (preset === 'spark') {
    nextAff = Math.max(65, nextAff);
    const stage: RomanceStage = 'spark';
    nextRel = {
      friendship: 72,
      trust: 68,
      respect: 72,
      rivalry: 0,
      resentment: 0,
      admiration: 75,
      attraction: 50,
      romanceStage: stage,
      romanceExclusive: elig.exclusive,
      manualRomanceOverride: !elig.eligible && !noBounds && forceOverride,
    };
    msg = `💘 Clima Romântico (Spark) definido entre ${heroA.codename} e ${heroB.codename}!`;
  } else {
    // dating
    nextAff = 100;
    const stage: RomanceStage = 'dating';
    nextRel = {
      friendship: 100,
      trust: 95,
      respect: 95,
      rivalry: 0,
      resentment: 0,
      admiration: 100,
      attraction: 95,
      romanceStage: stage,
      romanceExclusive: elig.exclusive,
      romanceStartedShift: state.shiftNumber,
      manualRomanceOverride: !elig.eligible && !noBounds && forceOverride,
    };
    msg = `❤️ ${heroA.codename} e ${heroB.codename} agora estão Namorando oficialmente!`;
  }

  const nextPairs = setPairAffinity(state.pairAffinities, heroA.id, heroB.id, nextAff);
  const nextAgents = syncAgentAffinitiesFromPairs(state.agents, nextPairs);
  const syncedDirectedEntry = {
    friendship: nextRel.friendship,
    trust: nextRel.trust,
    respect: nextRel.respect,
    synergy: preset === 'rivalry' ? 20 : nextAff,
    intimacy:
      preset === 'dating'
        ? 92
        : preset === 'spark'
          ? 62
          : preset === 'best_friends'
            ? 88
            : preset === 'rivalry'
              ? 10
              : 18,
    admiration: nextRel.admiration,
    attraction: nextRel.attraction,
    rivalry: nextRel.rivalry,
    resentment: nextRel.resentment,
    jealousy: 0,
    romancePhase:
      preset === 'dating'
        ? ('committed' as const)
        : preset === 'spark'
          ? ('flirting' as const)
          : preset === 'best_friends'
            ? ('close_bond' as const)
            : ('unknown' as const),
    rivalryKind: preset === 'rivalry' ? ('hostile' as const) : ('none' as const),
    lastInteractedShift: state.shiftNumber,
  };

  return {
    ok: true,
    message: msg,
    state: {
      ...state,
      pairAffinities: nextPairs,
      agents: nextAgents,
      social: {
        ...state.social,
        heroPairs: {
          ...state.social.heroPairs,
          [key]: nextRel,
        },
        directedRelations: {
          ...(state.social.directedRelations ?? {}),
          [getDirectedKey(heroA.id, heroB.id)]: { ...syncedDirectedEntry },
          [getDirectedKey(heroB.id, heroA.id)]: { ...syncedDirectedEntry },
        },
      },
    },
  };
}

/**
 * Dispara uma conversa de teste entre dois heróis diretamente no Rádio de Campo e no Histórico.
 */
export function injectPairTestDialogueAction(
  state: CampaignState,
  heroAId: string,
  heroBId: string,
  context: PairDialogueContext,
  variationIndex = 0,
): { state: CampaignState; ok: boolean } {
  const heroA = state.agents.find((a) => a.id === heroAId);
  const heroB = state.agents.find((a) => a.id === heroBId);
  if (!heroA || !heroB || heroA.id === heroB.id) return { state, ok: false };

  const key = heroA.id < heroB.id ? `${heroA.id}::${heroB.id}` : `${heroB.id}::${heroA.id}`;
  const rel = state.social.heroPairs[key];
  const aff = getPairAffinity(state.pairAffinities, heroA.id, heroB.id);
  const noBounds = Boolean(state.social.noRomanceBounds);
  const stage = computeRomanceStage(heroA, heroB, rel, aff, noBounds);

  const conv = buildPairConversation(heroA, heroB, {
    relation: rel,
    affinityPoints: aff,
    romanceStage: stage,
    noBounds,
    context,
    callTitle: state.calls[0]?.title ?? 'Patrulha Tática',
    variationIndex,
  });

  const newEntries: ShiftChatterEntry[] = conv.lines.map((l, idx) => ({
    id: `test_pair_${l.speakerId}_${Date.now()}_${idx}`,
    shiftNumber: state.shiftNumber,
    timestampMs: state.clockMs + idx,
    agentId: l.speakerId,
    codename: l.speakerName,
    accentColor: l.accentColor,
    text: l.text,
    kind: conv.kind,
  }));

  return {
    ok: true,
    state: {
      ...state,
      shiftChatter: [...[...newEntries].reverse(), ...state.shiftChatter].slice(0, 80),
      shiftHistoryLog: [...(state.shiftHistoryLog ?? []), ...newEntries].slice(-300),
    },
  };
}
