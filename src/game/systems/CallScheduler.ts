import { clamp } from '../calculations/AgentStatsService';
import { GAME_CONFIG } from '../config/gameConfig';
import type {
  AgentState,
  CallDefinition,
  CallInstance,
  CampaignBossSlot,
  CampaignModeId,
  MissionDiversityMemory,
  MissionReport,
  ScheduledFollowUpCall,
} from '../models/types';
import {
  generateProceduralCallsForShift,
  generateProceduralCallsWithMemory,
} from './MissionGenerator';
import type { RandomFn } from './ProbabilityResolver';
import { createEmptyMissionDiversityMemory } from './TrivialMissionEngine';

/**
 * Curva oficial de número de ocorrências por turno:
 * - Turnos 1 a 3  -> 6
 * - Turnos 4 a 6  -> 7
 * - Turnos 7 a 10 -> 8
 * - Turnos 11 a 14 -> 9
 * - Turnos 15 a 18 -> 10
 * - Turno 19 -> 11
 * - Turno 20 -> 12
 * - Turno 21+: +1 ocorrência total a cada 2 turnos (T22=13, T24=14...)
 */
export function getTargetCallsForShift(shiftNumber: number): number {
  if (shiftNumber <= 3) return 6;
  if (shiftNumber <= 6) return 7;
  if (shiftNumber <= 10) return 8;
  if (shiftNumber <= 14) return 9;
  if (shiftNumber <= 18) return 10;
  if (shiftNumber === 19) return 11;
  if (shiftNumber === 20) return 12;
  return 12 + Math.floor((shiftNumber - 20) / 2);
}

/**
 * Seleciona as ocorrências do Turno considerando:
 * 1) Continuações (Parte 2/3) agendadas de turnos anteriores (`scheduledNextShiftCalls`).
 * 2) Turno Especial **SPIDER CRISIS — Ravenswood** quando o Chefão deste turno é `boss_aranha_gigante`!
 * 3) Missão de Foreshadowing do Chefão que desbloqueia neste turno (ou no turno pré-Reaver!).
 * 4) Mix de missões scriptadas/catálogo + Autogerador Procedural que escala com o turno (incluindo triviais no começo e requisitos >10 depois).
 */
export interface BuildShiftCallsOptions {
  campaignMode?: CampaignModeId;
  bossLineup?: readonly CampaignBossSlot[];
  scheduledFollowUps?: readonly ScheduledFollowUpCall[];
  randomFn?: RandomFn;
  missionDiversityMemory?: MissionDiversityMemory;
  agents?: readonly AgentState[];
  recentReports?: readonly MissionReport[];
}

export function buildShiftCallDefinitionsWithMemory(
  allDefinitions: readonly CallDefinition[],
  shiftNumber: number,
  options: BuildShiftCallsOptions = {},
): { definitions: CallDefinition[]; nextDiversityMemory: MissionDiversityMemory } {
  let diversityMemory = options.missionDiversityMemory ?? createEmptyMissionDiversityMemory();

  // Listas pequenas customizadas (testes unitários) passam direto
  if (allDefinitions.length <= 3) {
    return { definitions: [...allDefinitions], nextDiversityMemory: diversityMemory };
  }

  const mode = options.campaignMode ?? 'skyfall';
  const rng = options.randomFn ?? Math.random;
  const bossLineup = options.bossLineup ?? [];
  const scheduled = (options.scheduledFollowUps ?? []).filter(
    (s) => s.triggerShift === shiftNumber,
  );
  const targetCount = getTargetCallsForShift(shiftNumber);
  const bossThisShift = bossLineup.find((b) => b.unlockAtShift === shiftNumber);

  // Checar se ESTE turno pertence ao Arco do Submundo na Campanha Supernovas (Turnos 4, 5 e 6)!
  // Nestes turnos, TODAS as ocorrências (principais e triviais) devem ser temáticas do Submundo!
  if (mode === 'supernovas' && shiftNumber >= 4 && shiftNumber <= 6) {
    const pickedUnderworld: CallDefinition[] = [];
    const usedUnderworld = new Set<string>();
    const pushUnder = (def: CallDefinition | undefined) => {
      if (!def || usedUnderworld.has(def.id)) return;
      usedUnderworld.add(def.id);
      pickedUnderworld.push({ ...def });
    };

    const exactUnder = allDefinitions.filter(
      (c) => c.isUnderworldCall && !c.isFollowUpOnly && c.dayNumber === shiftNumber,
    );
    for (const def of exactUnder) {
      if (pickedUnderworld.length >= targetCount) break;
      pushUnder(def);
    }

    if (bossThisShift) {
      const bossUnder = allDefinitions.find(
        (c) => c.foreshadowBossId === bossThisShift.bossId && c.isUnderworldCall && !c.isFollowUpOnly,
      );
      pushUnder(bossUnder);
    }

    const neededUnder = Math.max(0, targetCount - pickedUnderworld.length);
    if (neededUnder > 0) {
      const procUnder = generateProceduralCallsForShift(
        shiftNumber,
        neededUnder,
        usedUnderworld,
        rng,
        'underworld',
      );
      for (const pc of procUnder) {
        if (pickedUnderworld.length >= targetCount) break;
        pickedUnderworld.push(pc);
      }
    }

    const spacingSec = 20;
    return {
      definitions: pickedUnderworld.map((def, idx) => ({
        ...def,
        spawnAtSec: idx < 2 ? 0 : (idx - 1) * spacingSec,
      })),
      nextDiversityMemory: diversityMemory,
    };
  }

  // Checar se ESTE turno é o turno de Spider Crisis (turno do Boss Aranha Gigante!)
  if (bossThisShift?.bossId === 'boss_aranha_gigante') {
    const spiderCalls = allDefinitions.filter(
      (c) => c.isSpiderCrisis && !c.isFollowUpOnly,
    );
    if (spiderCalls.length > 0) {
      const pickedSpider = spiderCalls.map((def) => ({ ...def }));
      const usedSpider = new Set(pickedSpider.map((c) => c.id));
      const extraNeeded = Math.max(0, targetCount - pickedSpider.length);
      if (extraNeeded > 0) {
        const procExtras = generateProceduralCallsWithMemory(
          shiftNumber,
          extraNeeded,
          usedSpider,
          rng,
          'standard',
          {
            memory: diversityMemory,
            agents: options.agents,
            recentReports: options.recentReports,
          },
        );
        diversityMemory = procExtras.nextMemory;
        pickedSpider.push(
          ...procExtras.calls.map((c) => ({
            ...c,
            isSpiderCrisis: true,
            title: `🕷 ${c.title} (Ravenswood)`,
          })),
        );
      }
      return {
        definitions: pickedSpider.map((def, idx) => ({
          ...def,
          spawnAtSec: idx < 2 ? 0 : (idx - 1) * 20,
        })),
        nextDiversityMemory: diversityMemory,
      };
    }
  }

  const picked: CallDefinition[] = [];
  const usedIds = new Set<string>();

  const addDef = (def: CallDefinition | undefined, extraNote?: string) => {
    if (!def || usedIds.has(def.id)) return;
    usedIds.add(def.id);
    picked.push({
      ...def,
      description: extraNote ? `${def.description} [${extraNote}]` : def.description,
    });
  };

  // 1) Injetar continuações (Parte 2/3) agendadas do turno anterior
  for (const follow of scheduled) {
    const def = allDefinitions.find((c) => c.id === follow.callId);
    addDef(def, `Continuação ${follow.partLabel}: ${follow.narrativeNote}`);
  }

  // 2) Turno pré-Reaver (um turno antes do Boss Reaver): garantir a missão especial pré-Reaver!
  const reaverSlot = bossLineup.find((b) => b.bossId === 'boss_reaver');
  if (reaverSlot && shiftNumber === reaverSlot.unlockAtShift - 1) {
    const preReaverDef = allDefinitions.find((c) => c.isPreReaverTrap && !c.isFollowUpOnly);
    addDef(preReaverDef);
  }

  // 3) Se há um Chefão agendado para este turno (T3, T6, T9, T12, T15, T18...), garantir a missão de foreshadowing dele!
  if (bossThisShift) {
    const foreshadowDef = allDefinitions.find(
      (c) =>
        c.foreshadowBossId === bossThisShift.bossId &&
        !c.isFollowUpOnly &&
        !c.isSpiderCrisis &&
        !(c.isPreReaverTrap && reaverSlot && shiftNumber === reaverSlot.unlockAtShift),
    );
    addDef(foreshadowDef);
  }

  // 4) Pool elegível (exclui followUpOnly, Spider Crisis fora do turno especial, Submundo fora de T4-T6 e preReaver fora do turno pré-Reaver)
  const basePool = allDefinitions.filter(
    (c) => !c.isFollowUpOnly && !c.isSpiderCrisis && !c.isPreReaverTrap && !c.isUnderworldCall,
  );
  const isRandomMode = mode === 'random' || mode === 'custom' || mode === 'os_piores';

  if (!isRandomMode) {
    const exactDay = basePool.filter(
      (c) =>
        c.dayNumber === shiftNumber &&
        (c.campaignFocus === 'any' || c.campaignFocus === mode),
    );
    for (const def of exactDay) {
      if (picked.length >= targetCount) break;
      addDef(def);
    }
  }

  // 5) Gerar missões triviais variadas com o Motor Estrutural + Memória de Diversidade!
  const proceduralQuota = Math.min(
    Math.max(0, targetCount - picked.length),
    shiftNumber <= 3 ? 2 : shiftNumber >= 10 ? 4 : 3,
  );
  if (proceduralQuota > 0) {
    const procBatch = generateProceduralCallsWithMemory(
      shiftNumber,
      proceduralQuota,
      usedIds,
      rng,
      'standard',
      {
        memory: diversityMemory,
        agents: options.agents,
        recentReports: options.recentReports,
      },
    );
    diversityMemory = procBatch.nextMemory;
    for (const pc of procBatch.calls) {
      if (picked.length >= targetCount) break;
      picked.push(pc);
    }
  }

  // 6) Completar restante com missões do catálogo adequadas à faixa de dificuldade do turno
  const maxTier = shiftNumber <= 3 ? 2 : shiftNumber <= 6 ? 2 : shiftNumber <= 10 ? 3 : 4;
  const minTier = shiftNumber <= 3 ? 1 : shiftNumber <= 8 ? 1 : 2;

  const tierCandidates = basePool.filter((c) => {
    if (usedIds.has(c.id)) return false;
    const t = c.difficultyTier ?? 1;
    if (t < minTier || t > maxTier) return false;
    if (!isRandomMode && c.campaignFocus && c.campaignFocus !== 'any' && c.campaignFocus !== mode) {
      return false;
    }
    return true;
  });

  const shuffled = [...tierCandidates];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }

  for (const def of shuffled) {
    if (picked.length >= targetCount) break;
    addDef(def);
  }

  // 7) Se ainda faltar (ex.: Turnos 15–30+ com 10–14 ocorrências!), completar com o Motor Estrutural!
  const remainingNeeded = targetCount - picked.length;
  if (remainingNeeded > 0) {
    const moreProc = generateProceduralCallsWithMemory(
      shiftNumber,
      remainingNeeded,
      usedIds,
      rng,
      'standard',
      {
        memory: diversityMemory,
        agents: options.agents,
        recentReports: options.recentReports,
      },
    );
    diversityMemory = moreProc.nextMemory;
    for (const pc of moreProc.calls) {
      if (picked.length >= targetCount) break;
      picked.push(pc);
    }
  }

  const spacingSec = targetCount >= 10 ? 18 : targetCount >= 8 ? 20 : 22;
  return {
    definitions: picked.map((def, idx) => ({
      ...def,
      spawnAtSec: idx < 2 ? 0 : (idx - 1) * spacingSec,
    })),
    nextDiversityMemory: diversityMemory,
  };
}

export function buildShiftCallDefinitions(
  allDefinitions: readonly CallDefinition[],
  shiftNumber: number,
  options: BuildShiftCallsOptions = {},
): CallDefinition[] {
  return buildShiftCallDefinitionsWithMemory(allDefinitions, shiftNumber, options).definitions;
}

/** Compatibilidade retroativa */
export function getCallDefinitionsForDay(
  allDefinitions: readonly CallDefinition[],
  dayNumber: number,
  campaignMode: CampaignModeId = 'skyfall',
  bossLineup: readonly CampaignBossSlot[] = [],
  scheduledFollowUps: readonly ScheduledFollowUpCall[] = [],
  randomFn: RandomFn = Math.random,
): CallDefinition[] {
  return buildShiftCallDefinitions(allDefinitions, dayNumber, {
    campaignMode,
    bossLineup,
    scheduledFollowUps,
    randomFn,
  });
}

/**
 * Instancia uma ocorrência com escalonamento suave por turno e nível médio do elenco.
 * Permite que missões em turnos avançados (Turno 10+) cobrem atributos ACIMA de 10 (até 20)!
 */
export function instantiateCall(
  def: CallDefinition,
  spawnedAtMs: number,
  shiftNumber = 1,
  avgRosterLevel = 0,
  deadlineBonusSec = 0,
  followUpOriginNote?: string,
): CallInstance {
  const idSuffix = shiftNumber > 1 && !def.isProcedural ? `_d${shiftNumber}` : '';
  const maxStat = GAME_CONFIG.stats.max;

  // Missões procedurais já nascem calibradas para o shiftNumber!
  let scaledRequirements: CallDefinition['requirements'];
  if (def.isProcedural) {
    scaledRequirements = { ...def.requirements };
  } else {
    const tierShift = Math.max(0, Math.floor((shiftNumber - 1) / 3));
    const levelBoost = Math.max(0, Math.floor(avgRosterLevel * 0.45));
    const lateShiftExtra = shiftNumber >= 10 ? Math.floor((shiftNumber - 8) / 2) : 0;
    const statBoost = def.isSpiderCrisis
      ? Math.min(5, 2 + Math.floor(avgRosterLevel * 0.3))
      : Math.min(
          8,
          Math.max(0, tierShift + levelBoost + lateShiftExtra - ((def.difficultyTier ?? 1) - 1)),
        );

    scaledRequirements =
      statBoost > 0
        ? {
            combat: clamp(
              def.requirements.combat + (def.requirements.combat >= 3 ? statBoost : 0),
              0,
              maxStat,
            ),
            vigor: clamp(
              def.requirements.vigor + (def.requirements.vigor >= 3 ? statBoost : 0),
              0,
              maxStat,
            ),
            agility: clamp(
              def.requirements.agility + (def.requirements.agility >= 3 ? statBoost : 0),
              0,
              maxStat,
            ),
            charisma: clamp(
              def.requirements.charisma + (def.requirements.charisma >= 3 ? statBoost : 0),
              0,
              maxStat,
            ),
            intellect: clamp(
              def.requirements.intellect + (def.requirements.intellect >= 3 ? statBoost : 0),
              0,
              maxStat,
            ),
          }
        : { ...def.requirements };
  }

  const effectiveDeadlineSec = def.deadlineSec + deadlineBonusSec;
  const rewardMult = 1 + (shiftNumber - 1) * 0.08;

  return {
    ...def,
    id: `${def.id}${idSuffix}`,
    code: def.code,
    deadlineSec: effectiveDeadlineSec,
    requirements: scaledRequirements,
    rewards: {
      credits: def.isProcedural
        ? def.rewards.credits
        : Math.round(def.rewards.credits * rewardMult),
      xp: def.isProcedural
        ? def.rewards.xp
        : Math.round(def.rewards.xp * (1 + (shiftNumber - 1) * 0.05)),
      reputation: def.rewards.reputation,
    },
    status: 'open',
    spawnedAtMs,
    expiresAtMs: spawnedAtMs + effectiveDeadlineSec * 1000,
    activeDispatchId: null,
    followUpOriginNote,
  };
}

export function getCallsToSpawn(
  shiftDefinitions: readonly CallDefinition[],
  alreadySpawnedIds: readonly string[],
  existingCalls: readonly CallInstance[],
  shiftElapsedMs: number,
  shiftNumber: number,
  avgRosterLevel = 0,
  deadlineBonusSec = 0,
): CallInstance[] {
  const spawnedSet = new Set(alreadySpawnedIds);
  const completedIds = new Set(
    existingCalls
      .filter((c) => c.status === 'resolved' || c.status === 'failed' || c.status === 'missed')
      .map((c) => c.id),
  );

  const newlySpawned: CallInstance[] = [];
  const elapsedSec = shiftElapsedMs / 1000;

  for (const def of shiftDefinitions) {
    const instId = shiftNumber > 1 && !def.isProcedural ? `${def.id}_d${shiftNumber}` : def.id;
    if (spawnedSet.has(instId)) continue;
    if (elapsedSec < def.spawnAtSec) continue;
    if (def.unlockAfterCallId && !completedIds.has(def.unlockAfterCallId)) continue;

    newlySpawned.push(
      instantiateCall(def, shiftElapsedMs, shiftNumber, avgRosterLevel, deadlineBonusSec),
    );
  }

  return newlySpawned;
}
