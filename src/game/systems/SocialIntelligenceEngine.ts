import type { BossDefinition } from '../../data/bosses';
import { getHeroSocialProfile, getVillainSocialProfile } from '../../data/socialProfiles';
import { clamp } from '../calculations/AgentStatsService';
import type {
  AgentState,
  CallInstance,
  HeroEmotionalState,
  HeroPairRelation,
  NarrativeMemory,
  OperatorRelation,
  SocialIntelligenceState,
  SocialScene,
  SocialSceneLine,
  TeamPerception,
  VillainRelation,
} from '../models/types';
import type { RandomFn } from './ProbabilityResolver';
import { getPairAffinity, getPairAffinityKey, setPairAffinity, syncAgentAffinitiesFromPairs } from './ProgressionService';
import {
  advancePairRomance,
  computePairPersonalityCompatibility,
  computeRomanceStage,
  evaluateRomanceEligibility,
  isExclusiveRomancePair,
} from './RomanceService';
import { buildPairConversation } from './PairDialogueBuilder';
import {
  buildInitialDirectedRelations,
  classifyRivalryKind,
  getDirectedKey,
  getDirectedRelation,
  updateDirectedRelation,
} from './social/DirectedRelationService';
import {
  advanceConversationOneTurn,
  createOrganicConversation,
} from './social/ConversationDirector';
import { planSocialInitiative } from './social/IntentPlanner';
import { evaluateAutonomousRomanticScene } from './social/RomanticAutonomyEngine';
import {
  applySignatureVoice,
  formatRemixIncompleteSpeech,
} from './social/UtteranceRealizer';
import { g, groupAll, pairGroup } from './social/PronounHelper';

export function getVillainRelationKey(heroId: string, bossId: string): string {
  return `${heroId}::${bossId}`;
}

export function createDefaultPairRelation(baseAffinity = 15): HeroPairRelation {
  return {
    friendship: clamp(baseAffinity, 0, 100),
    trust: clamp(Math.round(baseAffinity * 0.8 + 15), 0, 100),
    respect: clamp(Math.round(baseAffinity * 0.7 + 22), 0, 100),
    rivalry: 10,
    resentment: 0,
    admiration: clamp(Math.round(baseAffinity * 0.5 + 10), 0, 100),
    attraction: 0,
  };
}

export function createDefaultOperatorRelation(agent: AgentState): OperatorRelation {
  const sat = agent.satisfaction;
  return {
    leadershipTrust: clamp(sat + 2, 0, 100),
    professionalRespect: clamp(sat + 5, 0, 100),
    loyalty: clamp(sat, 0, 100),
    gratitude: 20,
    frustration: clamp(Math.max(0, 55 - sat), 0, 100),
    closeness: clamp(Math.round(sat * 0.6), 0, 100),
  };
}

export function createDefaultTeamPerception(agent: AgentState): TeamPerception {
  const isMisfit = agent.faction === 'os_piores' || agent.startsAsSpy || agent.id === 'agent_reaver';
  return {
    belonging: isMisfit ? 32 : 52,
    integration: isMisfit ? 28 : 50,
    perceivedMorale: clamp(agent.satisfaction, 10, 90),
    isolation: isMisfit ? 48 : 20,
  };
}

export function createDefaultEmotion(agent: AgentState): HeroEmotionalState {
  return {
    mood: agent.startsAsSpy
      ? 'Desconfiado'
      : agent.satisfaction < 35
        ? 'Irritado'
        : 'Focado',
    stress: agent.startsAsSpy ? 75 : 22,
    fatigue: 10,
    frustration: agent.satisfaction < 35 ? 45 : 15,
    guilt: 0,
    motivation: clamp(agent.satisfaction + 8, 10, 95),
    professionalSatisfaction: clamp(agent.satisfaction, 5, 95),
    senseOfUsefulness: 50,
    recognition: 45,
    benchedStreak: 0,
    selectedStreak: 0,
  };
}

export function createInitialSocialState(
  agents: readonly AgentState[],
  pairAffinities: Record<string, number>,
): SocialIntelligenceState {
  const heroPairs: Record<string, HeroPairRelation> = {};
  const operatorRelations: Record<string, OperatorRelation> = {};
  const teamPerceptions: Record<string, TeamPerception> = {};
  const emotions: Record<string, HeroEmotionalState> = {};

  for (const agent of agents) {
    operatorRelations[agent.id] = createDefaultOperatorRelation(agent);
    teamPerceptions[agent.id] = createDefaultTeamPerception(agent);
    emotions[agent.id] = createDefaultEmotion(agent);
  }

  for (let i = 0; i < agents.length; i++) {
    for (let j = i + 1; j < agents.length; j++) {
      const a = agents[i];
      const b = agents[j];
      const key = getPairAffinityKey(a.id, b.id);
      const baseAff = getPairAffinity(pairAffinities, a.id, b.id);
      const rel = createDefaultPairRelation(baseAff || 16);
      // Nuances canônicas iniciais (incluindo exclusividade romântica de Eddie⇄Scarlet e Yuriko⇄Touchdown)
      const romElig = evaluateRomanceEligibility(a, b);
      if (romElig.exclusive) {
        rel.romanceExclusive = true;
      }
      if ((a.id === 'agent_eddie' && b.id === 'agent_ember') || (a.id === 'agent_ember' && b.id === 'agent_eddie')) {
        rel.attraction = 38;
        rel.romanceStage = computeRomanceStage(a, b, rel, baseAff);
      }
      if ((a.id === 'agent_yuriko' && b.id === 'agent_nick') || (a.id === 'agent_nick' && b.id === 'agent_yuriko')) {
        rel.attraction = 26;
        rel.respect = Math.max(rel.respect, 36);
        rel.romanceStage = computeRomanceStage(a, b, rel, baseAff);
      }
      if ((a.id === 'agent_void' && b.id === 'agent_zap') || (a.id === 'agent_zap' && b.id === 'agent_void')) {
        rel.rivalry = 55;
        rel.resentment = 35;
      }
      if ((a.id === 'agent_eddie' && b.id === 'agent_trevor') || (a.id === 'agent_trevor' && b.id === 'agent_eddie')) {
        rel.friendship = 60;
        rel.trust = 55;
        rel.rivalry = 22;
      }
      heroPairs[key] = rel;
    }
  }

  const directedRelations = buildInitialDirectedRelations(agents, heroPairs, pairAffinities);

  return {
    heroPairs,
    directedRelations,
    operatorRelations,
    teamPerceptions,
    villainRelations: {},
    emotions,
    memories: [],
    breakScenes: [],
    recentTopicKeys: [],
    utteranceHistoryByHero: {},
    activeRadioConversation: null,
  };
}

export function ensureAgentInSocialState(
  social: SocialIntelligenceState,
  agent: AgentState,
  roster: readonly AgentState[],
): SocialIntelligenceState {
  const heroPairs = { ...social.heroPairs };
  const operatorRelations = { ...social.operatorRelations };
  const teamPerceptions = { ...social.teamPerceptions };
  const emotions = { ...social.emotions };

  if (!operatorRelations[agent.id]) {
    operatorRelations[agent.id] = createDefaultOperatorRelation(agent);
  }
  if (!teamPerceptions[agent.id]) {
    teamPerceptions[agent.id] = createDefaultTeamPerception(agent);
  }
  if (!emotions[agent.id]) {
    emotions[agent.id] = createDefaultEmotion(agent);
  }

  for (const mate of roster) {
    if (mate.id === agent.id) continue;
    const key = getPairAffinityKey(agent.id, mate.id);
    if (!heroPairs[key]) {
      const rel = createDefaultPairRelation(12);
      if (
        (agent.id === 'agent_eddie' && mate.id === 'agent_ember') ||
        (agent.id === 'agent_ember' && mate.id === 'agent_eddie')
      ) {
        rel.attraction = 40;
        rel.romanceExclusive = true;
      }
      if (
        (agent.id === 'agent_yuriko' && mate.id === 'agent_nick') ||
        (agent.id === 'agent_nick' && mate.id === 'agent_yuriko')
      ) {
        rel.attraction = 28;
        rel.romanceExclusive = true;
      }
      heroPairs[key] = rel;
    }
  }

  const directedRelations = {
    ...(social.directedRelations ?? {}),
  };
  for (const mate of roster) {
    if (mate.id === agent.id) continue;
    const kAB = getDirectedKey(agent.id, mate.id);
    const kBA = getDirectedKey(mate.id, agent.id);
    if (!directedRelations[kAB]) {
      directedRelations[kAB] = getDirectedRelation(social, agent.id, mate.id, 12);
    }
    if (!directedRelations[kBA]) {
      directedRelations[kBA] = getDirectedRelation(social, mate.id, agent.id, 12);
    }
  }

  return {
    ...social,
    heroPairs,
    directedRelations,
    operatorRelations,
    teamPerceptions,
    emotions,
  };
}

function appendMemory(
  memories: NarrativeMemory[],
  mem: NarrativeMemory,
): NarrativeMemory[] {
  // Mantém até 80 memórias mais relevantes, preservando sempre memórias 'landmark'!
  const next = [mem, ...memories];
  if (next.length <= 80) return next;
  const landmarks = next.filter((m) => m.importance === 'landmark');
  const others = next.filter((m) => m.importance !== 'landmark').slice(0, Math.max(20, 80 - landmarks.length));
  return [...landmarks, ...others].sort((a, b) => b.shiftNumber - a.shiftNumber);
}

/**
 * Fluxo 16.3 — Escala do Turno:
 * Heróis selecionados vs não selecionados interpretam a decisão conforme sua personalidade!
 */
export function processShiftSelectionSocial(
  social: SocialIntelligenceState,
  agents: readonly AgentState[],
  selectedIds: readonly string[],
  shiftNumber: number,
): SocialIntelligenceState {
  const selectedSet = new Set(selectedIds);
  const emotions = { ...social.emotions };
  const operatorRelations = { ...social.operatorRelations };
  let memories = [...social.memories];

  for (const agent of agents) {
    const profile = getHeroSocialProfile(agent.id);
    const emo = { ...(emotions[agent.id] ?? createDefaultEmotion(agent)) };
    const opRel = { ...(operatorRelations[agent.id] ?? createDefaultOperatorRelation(agent)) };

    if (selectedSet.has(agent.id)) {
      emo.selectedStreak += 1;
      emo.benchedStreak = 0;
      emo.senseOfUsefulness = clamp(emo.senseOfUsefulness + 7, 0, 100);
      emo.recognition = clamp(emo.recognition + 5, 0, 100);
      if (emo.selectedStreak >= 4) {
        emo.fatigue = clamp(emo.fatigue + 12, 0, 100);
        emo.mood = g(agent, 'Sobrecarregado', 'Sobrecarregada', { situation: 'tense' });
      } else {
        emo.mood = g(agent, 'Motivado', 'Motivada', { situation: 'playful' });
        emo.professionalSatisfaction = clamp(emo.professionalSatisfaction + 4, 0, 100);
      }
      opRel.leadershipTrust = clamp(opRel.leadershipTrust + 2, 0, 100);
    } else {
      emo.benchedStreak += 1;
      emo.selectedStreak = 0;
      emo.fatigue = clamp(emo.fatigue - 20, 0, 100);
      if (profile.appreciatesRest) {
        emo.stress = clamp(emo.stress - 14, 0, 100);
        emo.mood = g(agent, 'Aliviado (Descansando)', 'Aliviada (Descansando)', { situation: 'casual' });
        opRel.gratitude = clamp(opRel.gratitude + 4, 0, 100);
      } else if (profile.ambition >= 65 || emo.benchedStreak >= 2) {
        emo.frustration = clamp(emo.frustration + (profile.ambition >= 75 ? 16 : 9), 0, 100);
        emo.senseOfUsefulness = clamp(emo.senseOfUsefulness - 10, 0, 100);
        emo.professionalSatisfaction = clamp(emo.professionalSatisfaction - 7, 0, 100);
        emo.mood = g(agent, 'Preterido', 'Preterida', { situation: 'tense' });
        opRel.frustration = clamp(opRel.frustration + 8, 0, 100);
        memories = appendMemory(memories, {
          id: `mem_bench_${agent.id}_t${shiftNumber}`,
          category: 'personal',
          type: 'benched',
          summary: `${agent.codename} ficou fora da escala no Turno ${shiftNumber} e sentiu que suas habilidades não foram valorizadas.`,
          shiftNumber,
          participants: [agent.id],
          knownByIds: [agent.id],
          source: 'witnessed',
          importance: emo.benchedStreak >= 2 ? 'significant' : 'everyday',
          emotionalImpact: -10,
        });
      } else {
        emo.mood = 'Em Reserva';
      }
    }

    emotions[agent.id] = emo;
    operatorRelations[agent.id] = opRel;
  }

  return {
    ...social,
    emotions,
    operatorRelations,
    memories,
  };
}

/**
 * Fluxo 16.1 — Event Processor pós-missão:
 * Registra fatos reais da missão, respeita limites de conhecimento (só quem participou presenciou)
 * e atualiza emoções, relação com o Operador e pares multidimensionais.
 */
export function processMissionOutcomeSocial(
  social: SocialIntelligenceState,
  agents: readonly AgentState[],
  call: CallInstance,
  participatingIds: readonly string[],
  outcome: 'resolved' | 'failed',
  injuredIds: readonly string[],
  intruderIds: readonly string[],
  shiftNumber: number,
  specialNote?: string,
): SocialIntelligenceState {
  const heroPairs = { ...social.heroPairs };
  const operatorRelations = { ...social.operatorRelations };
  const emotions = { ...social.emotions };
  const teamPerceptions = { ...social.teamPerceptions };
  let memories = [...social.memories];

  const injuredSet = new Set(injuredIds);
  const intruderSet = new Set(intruderIds);
  const agentMap = new Map(agents.map((a) => [a.id, a]));

  // Atualizar emoções individuais e relação com Operador
  for (const id of participatingIds) {
    const ag = agentMap.get(id);
    if (!ag) continue;
    const emo = { ...(emotions[id] ?? createDefaultEmotion(ag)) };
    const opRel = { ...(operatorRelations[id] ?? createDefaultOperatorRelation(ag)) };
    const tp = { ...(teamPerceptions[id] ?? createDefaultTeamPerception(ag)) };

    if (outcome === 'resolved') {
      emo.stress = clamp(emo.stress - 6, 0, 100);
      emo.motivation = clamp(emo.motivation + 6, 0, 100);
      emo.professionalSatisfaction = clamp(emo.professionalSatisfaction + 6, 0, 100);
      emo.mood = injuredSet.has(id)
        ? g(ag, 'Aliviado mas Ferido', 'Aliviada mas Ferida', { situation: 'serious' })
        : g(ag, 'Satisfeito', 'Satisfeita', { situation: 'playful' });
      opRel.leadershipTrust = clamp(opRel.leadershipTrust + 4, 0, 100);
      opRel.professionalRespect = clamp(opRel.professionalRespect + 3, 0, 100);
      tp.belonging = clamp(tp.belonging + 4, 0, 100);
      tp.isolation = clamp(tp.isolation - 3, 0, 100);
    } else {
      emo.stress = clamp(emo.stress + 14, 0, 100);
      emo.frustration = clamp(emo.frustration + 12, 0, 100);
      emo.guilt = clamp(emo.guilt + (getHeroSocialProfile(id).conflictStyle === 'diplomatic' ? 12 : 4), 0, 100);
      emo.mood = g(ag, 'Frustrado', 'Frustrada', { situation: 'tense' });
      opRel.leadershipTrust = clamp(opRel.leadershipTrust - 6, 0, 100);
      opRel.frustration = clamp(opRel.frustration + 8, 0, 100);
      tp.perceivedMorale = clamp(tp.perceivedMorale - 5, 0, 100);
    }

    if (injuredSet.has(id)) {
      emo.stress = clamp(emo.stress + 15, 0, 100);
      emo.fatigue = clamp(emo.fatigue + 18, 0, 100);
      opRel.frustration = clamp(opRel.frustration + 6, 0, 100);
    }

    emotions[id] = emo;
    operatorRelations[id] = opRel;
    teamPerceptions[id] = tp;
  }

  // Atualizar pares multidimensionais entre participantes
  for (let i = 0; i < participatingIds.length; i++) {
    for (let j = i + 1; j < participatingIds.length; j++) {
      const aId = participatingIds[i];
      const bId = participatingIds[j];
      const key = getPairAffinityKey(aId, bId);
      const rel = { ...(heroPairs[key] ?? createDefaultPairRelation(15)) };

      const hasIntruder = intruderSet.has(aId) || intruderSet.has(bId);
      if (hasIntruder) {
        rel.trust = clamp(rel.trust - 12, 0, 100);
        rel.resentment = clamp(rel.resentment + 18, 0, 100);
        rel.rivalry = clamp(rel.rivalry + 10, 0, 100);
      } else if (outcome === 'resolved') {
        rel.friendship = clamp(rel.friendship + 6, 0, 100);
        rel.trust = clamp(rel.trust + 6, 0, 100);
        rel.respect = clamp(rel.respect + 5, 0, 100);
        rel.resentment = clamp(rel.resentment - 3, 0, 100);

        // Todos os pares elegíveis para romance evoluem atração e estágio romântico naturalmente ao atuarem juntos!
        const heroA = agentMap.get(aId);
        const heroB = agentMap.get(bId);
        if (heroA && heroB) {
          const noBounds = Boolean(social.noRomanceBounds);
          const elig = evaluateRomanceEligibility(heroA, heroB, noBounds);
          if (elig.eligible) {
            const compat = computePairPersonalityCompatibility(aId, bId, rel);
            const attrGain = elig.exclusive
              ? 10
              : compat.score >= 64
                ? 8
                : 6;
            rel.attraction = clamp((rel.attraction ?? 0) + attrGain, 0, 100);
            rel.romanceExclusive = elig.exclusive;
            const estAff = Math.max(heroA.affinity[bId] ?? 0, rel.friendship);
            const nextStage = computeRomanceStage(heroA, heroB, rel, estAff, noBounds);
            if (nextStage !== 'none') {
              rel.romanceStage = nextStage;
              if (nextStage === 'dating' && !rel.romanceStartedShift) {
                rel.romanceStartedShift = shiftNumber;
              }
            }
          }
        }
      } else {
        rel.resentment = clamp(rel.resentment + 7, 0, 100);
        rel.rivalry = clamp(rel.rivalry + 5, 0, 100);
        rel.trust = clamp(rel.trust - 4, 0, 100);
      }

      heroPairs[key] = rel;
    }
  }

  // Registrar memória apenas para quem presenciou (ou coletiva se marcante!)
  if (outcome === 'failed' || injuredIds.length > 0 || intruderIds.length > 0 || specialNote) {
    const names = participatingIds
      .map((id) => agentMap.get(id)?.codename ?? id)
      .join(', ');
    memories = appendMemory(memories, {
      id: `mem_call_${call.id}_t${shiftNumber}_${Date.now()}`,
      category: specialNote ? 'historical' : intruderIds.length > 0 ? 'relational' : 'personal',
      type: specialNote ? 'story_event' : intruderIds.length > 0 ? 'intrusion_conflict' : outcome === 'failed' ? 'mission_failure' : 'mission_injury',
      summary:
        specialNote ??
        (intruderIds.length > 0
          ? `Na ocorrência "${call.title}", houve invasão de escala (${intruderIds.map((id) => agentMap.get(id)?.codename ?? id).join(', ')}) gerando atrito com ${names}.`
          : `Na ocorrência "${call.title}" (${outcome === 'resolved' ? 'Sucesso' : 'Fracasso'}), ${names} enfrentaram forte pressão${injuredIds.length > 0 ? ` com ferimentos em ${injuredIds.map((id) => agentMap.get(id)?.codename ?? id).join(', ')}` : ''}.`),
      shiftNumber,
      participants: [...participatingIds],
      knownByIds: specialNote ? agents.map((a) => a.id) : [...participatingIds],
      source: 'witnessed',
      importance: specialNote ? 'landmark' : 'significant',
      emotionalImpact: outcome === 'resolved' ? 8 : -14,
    });
  }

  let nextDirectedState: SocialIntelligenceState = {
    ...social,
    heroPairs,
    operatorRelations,
    teamPerceptions,
    emotions,
    memories,
  };

  // Atualizar relações direcionais (A → B e B → A de forma individualizada conforme personalidade e resultado!)
  for (let i = 0; i < participatingIds.length; i++) {
    for (let j = 0; j < participatingIds.length; j++) {
      if (i === j) continue;
      const fromId = participatingIds[i];
      const toId = participatingIds[j];
      const fromHero = agentMap.get(fromId);
      const toHero = agentMap.get(toId);
      if (!fromHero || !toHero) continue;

      const profFrom = getHeroSocialProfile(fromId);
      const curDir = getDirectedRelation(nextDirectedState, fromId, toId);
      const rivKind = classifyRivalryKind(curDir);
      const toWasIntruder = intruderSet.has(toId);
      const fromWasInjured = injuredSet.has(fromId);

      if (toWasIntruder) {
        nextDirectedState = updateDirectedRelation(
          nextDirectedState,
          fromId,
          toId,
          { trust: -12, resentment: 16, rivalry: 8, synergy: -6 },
          { shiftNumber, agents },
        );
      } else if (outcome === 'resolved') {
        // Rivalidade hostil não vira amizade/sinergia automaticamente por uma missão só
        if (rivKind === 'hostile') {
          nextDirectedState = updateDirectedRelation(
            nextDirectedState,
            fromId,
            toId,
            { respect: 4, resentment: -3 },
            { shiftNumber, agents },
          );
        } else {
          const noBounds = Boolean(social.noRomanceBounds);
          const elig = evaluateRomanceEligibility(fromHero, toHero, noBounds);
          const attrDelta = elig.eligible
            ? elig.exclusive
              ? 8
              : curDir.friendship >= 40 || curDir.admiration >= 45
                ? 6
                : 3
            : 0;
          const rivalryShift =
            rivKind === 'healthy' || rivKind === 'competitive'
              ? profFrom.ambition >= 70
                ? 3
                : -2
              : 0;
          nextDirectedState = updateDirectedRelation(
            nextDirectedState,
            fromId,
            toId,
            {
              friendship: profFrom.conflictStyle === 'diplomatic' ? 5 : 3,
              trust: 5,
              respect: 4,
              synergy: 6,
              intimacy: curDir.friendship >= 45 ? 4 : 2,
              attraction: attrDelta,
              rivalry: rivalryShift,
              resentment: -3,
            },
            { shiftNumber, agents },
          );
        }
      } else {
        // Fracasso interpretado individualmente: confrontadores culpam colega, diplomáticos sentem empatia
        const blameResent =
          profFrom.conflictStyle === 'confrontational' || fromWasInjured ? 9 : 3;
        nextDirectedState = updateDirectedRelation(
          nextDirectedState,
          fromId,
          toId,
          {
            trust: -4,
            resentment: blameResent,
            rivalry: profFrom.ambition >= 70 ? 5 : 2,
          },
          { shiftNumber, agents },
        );
      }
    }
  }

  return nextDirectedState;
}

/**
 * Fluxo 16.4 — Boss Fight: Reconhecimento do Vilão antes do confronto!
 */
export function generateVillainBossIntroLines(
  social: SocialIntelligenceState,
  boss: BossDefinition,
  heroes: readonly AgentState[],
): string[] {
  const vProfile = getVillainSocialProfile(boss.id);
  const lines: string[] = [];

  // Verificar se o vilão já enfrentou algum desses heróis antes!
  let recognizedRematch = false;
  for (const hero of heroes) {
    const rel = social.villainRelations[getVillainRelationKey(hero.id, boss.id)];
    if (rel && rel.encounters > 0) {
      recognizedRematch = true;
      if (rel.villainWins > rel.heroWins) {
        lines.push(`${boss.name} encara ${hero.codename}: ${vProfile.tauntAfterVillainWin}`);
      } else {
        lines.push(`${boss.name} reconhece ${hero.codename}: ${vProfile.tauntAfterHeroWin}`);
      }
      break;
    }
  }

  if (!recognizedRematch) {
    lines.push(vProfile.tauntFirstMeet);
  }

  // Checar falas pessoais especiais (ex.: Marshall -> Nick, Labareda -> Ember, Yuriko -> General)
  for (const hero of heroes) {
    const special = vProfile.specialHeroTaunts?.[hero.id];
    if (special) {
      lines.push(special);
    }
  }

  return lines;
}

export interface HeroBossReply {
  agentId: string;
  codename: string;
  message: string;
}

/**
 * Gera respostas orgânicas (0 a 2) dos heróis às provocações do vilão durante uma Boss Fight,
 * respeitando a personalidade de cada um — heróis frios/reservados muitas vezes preferem ficar calados!
 */
export function generateHeroBossReplies(
  social: SocialIntelligenceState | undefined,
  boss: BossDefinition,
  heroes: readonly AgentState[],
  randomFn: RandomFn = Math.random,
  stage: 'intro' | 'phase2' = 'intro',
): HeroBossReply[] {
  const vProfile = getVillainSocialProfile(boss.id);
  const replies: HeroBossReply[] = [];

  // Chance base de querer responder conforme personalidade individual
  const getSpeakProbability = (hero: AgentState, wasDirectlyTaunted: boolean): number => {
    const prof = getHeroSocialProfile(hero.id);
    // Heróis calados/reservados frequentemente ignoram o vilão
    const silentArchetypes = new Set([
      'agent_sofia',
      'agent_yuriko',
      'agent_kael',
      'agent_tyler',
      'agent_vector',
      'agent_zumbi',
    ]);
    let prob = silentArchetypes.has(hero.id)
      ? 0.24
      : prof.conflictStyle === 'avoidant'
        ? 0.32
        : prof.conflictStyle === 'confrontational' || prof.praiseStyle === 'loves_praise'
          ? 0.72
          : 0.52;

    if (wasDirectlyTaunted) prob += 0.28;
    if (stage === 'phase2') prob *= 0.65;
    return clamp(prob, 0.1, 0.92);
  };

  const buildReplyText = (hero: AgentState, isRematch: boolean): string => {
    // Respostas específicas icônicas por herói x vilão
    if (hero.id === 'agent_eddie' && boss.id === 'boss_jake') {
      return `${hero.codename}: "Relaxe, faísca! Esses fones têm isolamento acústico e uma batida bem mais rápida que seus raios!"`;
    }
    if (hero.id === 'agent_ember' && boss.id === 'boss_labareda') {
      return `${hero.codename}: "Pode aumentar o calor o quanto quiser, Ashley — hoje quem apaga esse incêndio sou eu."`;
    }
    if (hero.id === 'agent_nick' && boss.id === 'boss_marshall') {
      return `${hero.codename}: "Eu não vou deixar você destruir a cidade em nome da mamãe, pai!"`;
    }
    if (hero.id === 'agent_void' && boss.id === 'boss_marshall') {
      return `${hero.codename}: "Eu não sou uma cópia sua nem vou viver na sua sombra ou na do Nick, pai! Mostra o que você tem!"`;
    }
    if (hero.id === 'agent_trevor' && boss.id === 'boss_yuriko') {
      return `${hero.codename}: "Você conhece as regras de engajamento, Yuriko. Abaixe a lâmina antes que a situação piore."`;
    }
    if (hero.id === 'agent_zap' && boss.id === 'boss_jake') {
      return `${hero.codename}: "CARAMBA, TIO-AVÔ JAKE?! Eu nunca imaginei ter que dar choque em parente no meio da rua!"`;
    }
    if (hero.id === 'agent_mistshot' && boss.id === 'boss_jake') {
      return `${hero.codename}: "Você pode ser meu tio-avô, Jake, mas minhas lanças de gelo não vão hesitar se você ameaçar civis."`;
    }
    if (hero.id === 'agent_kael' && boss.id === 'boss_reaver') {
      return `${hero.codename}: "...Então é você mesmo. O monstro de quem a minha mãe passou a vida inteira me protegendo. Eu não sou igual a você!"`;
    }

    if (stage === 'phase2') {
      const phase2Map: Record<string, string> = {
        agent_eddie: `${hero.codename}: "Opa, segunda fase do chefe! Segura o refrão que agora o som vai estourar!"`,
        agent_nick: `${hero.codename}: "Fiquem juntos! Não deixem ${boss.name} quebrar a nossa formação agora!"`,
        agent_trevor: `${hero.codename}: "Atenção, mudança de padrão do alvo! Reagrupem e mantenham disciplina!"`,
        agent_ember: `${hero.codename}: "Finalmente tá ficando interessante, ${boss.name}. Vamos ver quem aguenta o calor!"`,
        agent_hai: `${hero.codename}: "Clássico chefe com Fase 2! Ei jogador, torce aí que agora o negócio ficou sério!"`,
        agent_void: `${hero.codename}: "Pode liberar o poder que tiver, ${boss.name} — ainda não chega aos meus pés!"`,
        agent_ervas: `E.R.V.A.S.: "Ernesto Raimundo Venceslau Armando da Silva!" — 🦜 Maya: "Ele disse pra segurar firme que o bicho ficou furioso!"`,
        agent_remix: `${hero.codename}: "C-cuidado q-que e-ele tá v-vindo c-com t-tud..."`,
      };
      if (phase2Map[hero.id]) return phase2Map[hero.id];
      return `${hero.codename}: "Mantenham a guarda alta — ${boss.name} está indo com tudo agora!"`;
    }

    const customByHero: Record<string, string> = {
      agent_eddie: isRematch
        ? `${hero.codename}: "Olha só quem voltou pro bis! Já deixei sua trilha de derrota no repeat, ${boss.name}!"`
        : `${hero.codename}: "Belo discurso de vilão, ${boss.name}, nota 6! Agora aumenta o som que a festa começou!"`,
      agent_nick: isRematch
        ? `${hero.codename}: "Da última vez eu aprendi seu ritmo, ${boss.name}. Desta vez ninguém vai recuar!"`
        : `${hero.codename}: "Pode latir o quanto quiser, ${boss.name}. Este esquadrão não abandona ninguém!"`,
      agent_yuriko: `${hero.codename}: "Você fala demais, ${boss.name}. Isso expõe o tempo do seu ataque."`,
      agent_sofia: `${hero.codename}: "...O silêncio virá logo para você, ${boss.name}."`,
      agent_trevor: `${hero.codename}: "Sem conversa fiada com alvo hostil. Esquadrão, executar plano tático!"`,
      agent_cygni: `Cygni: Davey: "Calculando padrão de ${boss.name}..." — Tate: "Menos papo, Davey, bora atravessar a guarda desse cara!"`,
      agent_ember: `${hero.codename}: *apaga o cigarro* "Fala menos, ${boss.name}. Vamos ver se você aguenta quando eu subir a temperatura."`,
      agent_hai: `${hero.codename}: "Adoro um bom monólogo de vilão! Ei, você aí na tela, fica olhando o que eu vou fazer com a massa de ${boss.name}!"`,
      agent_crow: `${hero.codename}: "Ameaças vazias não alteram a química do combate, ${boss.name}. Iniciando neutralização."`,
      agent_reaver: `${hero.codename}: "Cheiro de presa barulhenta... Reaver protege o bando contra ${boss.name}!"`,
      agent_vector: hero.spyRedeemed
        ? `${hero.codename}: "Seus vetores são lentos demais, ${boss.name}. Isso acaba aqui."`
        : `${hero.codename}: "Tsc... sai da frente antes que eu perca a paciência, ${boss.name}."`,
      agent_void: `${hero.codename}: "Você ousa me ameaçar, ${boss.name}? Ajoelhe-se diante da gravidade!"`,
      agent_tyler: `${hero.codename}: "...Cala a boca e luta, ${boss.name}."`,
      agent_onfire: `${hero.codename}: "A gente não veio brigar à toa, ${boss.name}, mas não vamos deixar você ferir inocentes!"`,
      agent_antonella: `${hero.codename}: "Nossa, que roteiro cafona, ${boss.name}! Deixa que eu roubo o palco hoje!"`,
      agent_cyberpunk: `${hero.codename}: "Haha, já gravei sua cara de assustado pro meu servidor, ${boss.name}!"`,
      agent_echolight: `${hero.codename}: "Foco no alvo. Vamos encerrar a ameaça de ${boss.name} com precisão."`,
      agent_frostbite: `${hero.codename}: "Calma aí, ${boss.name}, tá nervoso demais — deixa eu esfriar sua cabeça com umas teias de gelo!"`,
      agent_zap: `${hero.codename}: "EITA, UM CHEFÃO DE VERDADE!! Posso dar o primeiro choque nele?!"`,
      agent_mistshot: `${hero.codename}: "Fala parado aí, ${boss.name}... facilita muito pra minha mira."`,
      agent_kael: `${hero.codename}: "...Não vou deixar você passar daqui."`,
      agent_cornelio: `${hero.codename}: "Como ousa subestimar meus 30 centímetros de pura imponência, ${boss.name}?! Vai pagar caro!"`,
      agent_espremedor: `${hero.codename}: "Pode rir se quiser, ${boss.name} — quero ver continuar rindo depois de sentir meus dedões!"`,
      agent_remix: `${hero.codename}: "V-você v-vai s-se a-arrepender, ${boss.name}, e-eu v-vou t-te..."`,
      agent_ervas: `E.R.V.A.S.: "Ernesto Raimundo Venceslau Armando da Silva!" — 🦜 Maya: "Ele mandou avisar que sua bravata não assusta ninguém, ${boss.name}!"`,
      agent_focototal: `${hero.codename}: "Tô de olho em você, ${boss.name}! ...Quer dizer, um olho em você e o outro naquela árvore ali!"`,
      agent_latex: `${hero.codename}: "Ui, ${boss.name}, que tensão toda é essa? Deixa que eu te estico todinho!"`,
      agent_pedro: `${hero.codename}: "Olha o estrago que você tá fazendo na obra pública, ${boss.name}! Hoje você vai sentir a dor do trabalhador!"`,
      agent_vladimpala: hero.isSoberForShift
        ? `${hero.codename}: "Sóbrio e sem paciência. Vou acabar com você rápido, ${boss.name}."`
        : `${hero.codename}: "*Hic!* Ô ${boss.name}, você tá derrubando minha Skol Beats — agora ficou pessoal!"`,
      agent_headshot: `${hero.codename}: "Pela última vez, é MINDSET — e já calculei três formas de derrubar ${boss.name}!"`,
      agent_zumbi: `${hero.codename}: "*Tropeça numa pedra que ricocheteia quase acertando ${boss.name}* '...Uhh?'"`,
    };

    return (
      customByHero[hero.id] ??
      `${hero.codename}: "A VICA não recua diante de ameaças, ${boss.name}!"`
    );
  };

  // Ordenar dando prioridade a quem o vilão provocou diretamente (para parecer uma réplica natural!)
  const ordered = [...heroes].sort((a, b) => {
    const aTaunted = vProfile.specialHeroTaunts?.[a.id] ? 1 : 0;
    const bTaunted = vProfile.specialHeroTaunts?.[b.id] ? 1 : 0;
    return bTaunted - aTaunted;
  });

  const maxReplies = stage === 'intro' ? 2 : 1;
  for (const hero of ordered) {
    if (replies.length >= maxReplies) break;
    // Evitar duplicar os diálogos dramáticos já scriptados de Marshall/Nick e Labareda/Ember na intro
    if (stage === 'intro' && boss.id === 'boss_marshall' && hero.id === 'agent_nick') continue;
    if (stage === 'intro' && boss.id === 'boss_labareda' && hero.id === 'agent_ember') continue;

    const wasTaunted = Boolean(vProfile.specialHeroTaunts?.[hero.id]);
    const prob = getSpeakProbability(hero, wasTaunted);
    if (randomFn() < prob) {
      const rel = social?.villainRelations?.[getVillainRelationKey(hero.id, boss.id)];
      const isRematch = Boolean(rel && rel.encounters > 0);
      replies.push({
        agentId: hero.id,
        codename: hero.codename,
        message: buildReplyText(hero, isRematch),
      });
    }
  }

  return replies;
}

/**
 * Atualiza memória dos vilões e dos heróis após uma Boss Fight.
 */
export function processBossBattleSocial(
  social: SocialIntelligenceState,
  agents: readonly AgentState[],
  boss: BossDefinition,
  participantIds: readonly string[],
  victory: boolean,
  downedIds: readonly string[],
  shiftNumber: number,
  trinityDied: boolean,
): SocialIntelligenceState {
  const villainRelations = { ...social.villainRelations };
  const emotions = { ...social.emotions };
  const operatorRelations = { ...social.operatorRelations };
  let memories = [...social.memories];
  const downedSet = new Set(downedIds);
  const agentMap = new Map(agents.map((a) => [a.id, a]));

  for (const heroId of participantIds) {
    const key = getVillainRelationKey(heroId, boss.id);
    const prev: VillainRelation = villainRelations[key] ?? {
      encounters: 0,
      heroWins: 0,
      villainWins: 0,
      rivalry: 20,
      respect: 15,
      resentment: 15,
      trauma: 0,
      wantsRematch: false,
      lastShiftEncountered: shiftNumber,
    };

    villainRelations[key] = {
      encounters: prev.encounters + 1,
      heroWins: prev.heroWins + (victory ? 1 : 0),
      villainWins: prev.villainWins + (victory ? 0 : 1),
      rivalry: clamp(prev.rivalry + 22, 0, 100),
      respect: clamp(prev.respect + (victory ? 18 : 8), 0, 100),
      resentment: clamp(prev.resentment + (downedSet.has(heroId) ? 25 : 10), 0, 100),
      trauma: clamp(prev.trauma + (downedSet.has(heroId) ? 24 : !victory ? 14 : 0), 0, 100),
      wantsRematch: !victory || downedSet.has(heroId),
      lastShiftEncountered: shiftNumber,
    };

    const ag = agentMap.get(heroId);
    if (ag) {
      const emo = { ...(emotions[heroId] ?? createDefaultEmotion(ag)) };
      const opRel = { ...(operatorRelations[heroId] ?? createDefaultOperatorRelation(ag)) };
      if (victory) {
        emo.mood = downedSet.has(heroId)
          ? g(ag, 'Exausto mas Vitorioso', 'Exausta mas Vitoriosa', { situation: 'combat' })
          : 'Confiante';
        emo.motivation = clamp(emo.motivation + 12, 0, 100);
        opRel.leadershipTrust = clamp(opRel.leadershipTrust + 8, 0, 100);
      } else {
        emo.mood = g(ag, 'Abalado', 'Abalada', { situation: 'tense' });
        emo.stress = clamp(emo.stress + 22, 0, 100);
        opRel.leadershipTrust = clamp(opRel.leadershipTrust - 7, 0, 100);
      }
      emotions[heroId] = emo;
      operatorRelations[heroId] = opRel;
    }
  }

  // Impacto profundo da morte da Trinity em Nick Rossi ("Touchdown")
  if (trinityDied) {
    const nick = agentMap.get('agent_nick');
    if (nick) {
      const emo = { ...(emotions.agent_nick ?? createDefaultEmotion(nick)) };
      emo.mood = 'Em Luto Profundo';
      emo.stress = clamp(emo.stress + 38, 0, 100);
      emo.guilt = clamp(emo.guilt + 40, 0, 100);
      emo.motivation = clamp(emo.motivation - 18, 0, 100);
      emotions.agent_nick = emo;
    }
    memories = appendMemory(memories, {
      id: `mem_trinity_death_t${shiftNumber}`,
      category: 'historical',
      type: 'trinity_death',
      summary:
        'Durante o confronto contra Marshall Rossi no subsolo do Colégio St. Bernard (Millewood), Trinity — mãe de Nick "Touchdown" Rossi — não resistiu à doença. A perda marcou Nick e toda a equipe.',
      shiftNumber,
      participants: Array.from(new Set([...participantIds, 'agent_nick'])),
      knownByIds: agents.map((a) => a.id),
      source: 'witnessed',
      importance: 'landmark',
      emotionalImpact: -30,
    });
  }

  const names = participantIds.map((id) => agentMap.get(id)?.codename ?? id).join(', ');
  memories = appendMemory(memories, {
    id: `mem_boss_${boss.id}_t${shiftNumber}_${Date.now()}`,
    category: 'collective',
    type: victory ? 'boss_victory' : 'boss_defeat',
    summary: `Confronto contra ${boss.name} ("${boss.codename}") em ${boss.locationName}: ${victory ? 'Vitória' : 'Derrota'} com ${names}.${downedIds.length > 0 ? ` Feridos graves: ${downedIds.map((id) => agentMap.get(id)?.codename ?? id).join(', ')}.` : ''}`,
    shiftNumber,
    participants: [...participantIds],
    knownByIds: agents.map((a) => a.id),
    source: 'witnessed',
    importance: 'landmark',
    emotionalImpact: victory ? 18 : -18,
  });

  return {
    ...social,
    villainRelations,
    emotions,
    operatorRelations,
    memories,
  };
}

/**
 * Fluxo 16.2 — Social Simulation Agent + Narrative Director:
 * Gera de 1 a 3 cenas sociais orgânicas e não-repetitivas no Break entre turnos!
 */
export function generateBreakSocialScenes(
  social: SocialIntelligenceState,
  agents: readonly AgentState[],
  shiftNumber: number,
  trinityDeceased: boolean,
  generalDeparted: boolean,
  randomFn: RandomFn = Math.random,
  activeShiftHeroIds?: readonly string[],
): SocialIntelligenceState {
  const scenes: SocialScene[] = [];
  const recentTopics = new Set(social.recentTopicKeys.slice(-16));
  const usedInScenes = new Set<string>();
  const nextTopics = [...social.recentTopicKeys];

  const activeSet = activeShiftHeroIds ? new Set(activeShiftHeroIds) : null;
  const didGoOnShift = (hero: AgentState): boolean => {
    if (activeSet) return activeSet.has(hero.id);
    return (social.emotions[hero.id]?.benchedStreak ?? 0) === 0;
  };

  const canPairInteract = (a: AgentState, b: AgentState): boolean => {
    if (a.id === b.id) return false;
    if (a.refusesWomen && b.gender === 'female') return false;
    if (b.refusesWomen && a.gender === 'female') return false;
    return true;
  };

  const speakErvasSafe = (agent: AgentState, normalText: string, parrotMeaning: string): string => {
    if (agent.id === 'agent_ervas') {
      return `"Ernesto Raimundo Venceslau Armando da Silva." — 🦜 Maya: "${parrotMeaning}"`;
    }
    if (agent.id === 'agent_remix') {
      return formatRemixIncompleteSpeech(normalText);
    }
    return normalText;
  };

  // 1. Cena prioritária de Luto (Trinity) ou Saída do General
  const nick = agents.find((a) => a.id === 'agent_nick');
  if (trinityDeceased && nick && !recentTopics.has('trinity_grief')) {
    usedInScenes.add(nick.id);
    nextTopics.push('trinity_grief');
    const supporter = agents.find((a) => a.id !== nick.id && canPairInteract(nick, a));
    if (supporter) usedInScenes.add(supporter.id);
    scenes.push({
      id: `scene_trinity_t${shiftNumber}`,
      shiftNumber,
      kind: 'direct_operator',
      title: 'Silêncio no Alojamento — Luto por Trinity',
      contextTag: 'Evento Marcante • Família Rossi',
      participantIds: supporter ? [nick.id, supporter.id] : [nick.id],
      lines: [
        {
          speakerId: nick.id,
          speakerName: nick.codename,
          accentColor: nick.portraitPlaceholder.accentColor,
          text: '"Eu olhei nos olhos do meu pai no subsolo do St. Bernard... e mesmo assim a minha mãe partiu. Não sei se consigo ser o capitão que vocês esperam agora."',
        },
        ...(supporter
          ? [
              {
                speakerId: supporter.id,
                speakerName: supporter.codename,
                accentColor: supporter.portraitPlaceholder.accentColor,
                text: speakErvasSafe(
                  supporter,
                  '"Nick, ninguém aqui espera que você seja de aço. A gente segura essa barra junto com você."',
                  'Ele disse que o capitão não precisa chorar escondido — estamos do seu lado!',
                ),
              },
            ]
          : []),
      ],
      options: [
        {
          id: 'opt_trinity_empathy',
          label: '"Tire o tempo que precisar, Nick. A VICA inteira sente pela Trinity."',
          intent: 'empathize',
        },
        {
          id: 'opt_trinity_honor',
          label: '"Sua mãe tinha orgulho do herói que você virou. Honre isso com a equipe."',
          intent: 'praise',
        },
        {
          id: 'opt_trinity_space',
          label: 'Deixar a equipe consolar Nick em silêncio sem interferir.',
          intent: 'ignore',
        },
      ],
      resolved: false,
    });
  }

  const eddie = agents.find((a) => a.id === 'agent_eddie');
  if (generalDeparted && eddie && !recentTopics.has('general_departed')) {
    usedInScenes.add(eddie.id);
    nextTopics.push('general_departed');
    scenes.push({
      id: `scene_general_left_t${shiftNumber}`,
      shiftNumber,
      kind: 'direct_operator',
      title: 'A Cadeira Vazia do General',
      contextTag: 'Consequência • Conflito dos Irmãos Blake',
      participantIds: [eddie.id],
      lines: [
        {
          speakerId: eddie.id,
          speakerName: eddie.codename,
          accentColor: eddie.portraitPlaceholder.accentColor,
          text: '"Trevor entregou o distintivo na portaria e nem olhou pra trás... Tudo porque a gente explodiu no rádio naquela missão."',
        },
      ],
      options: [
        {
          id: 'opt_eddie_support',
          label: '"A tensão estava no limite antes da Spider Crisis. Não se destrua por isso, Eddie."',
          intent: 'empathize',
        },
        {
          id: 'opt_eddie_firm',
          label: '"Precisamos de disciplina agora mais do que nunca. Assuma a responsabilidade."',
          intent: 'firm',
        },
        {
          id: 'opt_eddie_own',
          label: '"A culpa foi minha por colocar vocês dois juntos sob pressão."',
          intent: 'take_responsibility',
        },
      ],
      resolved: false,
    });
  }

  // 2. Cenário A: Herói ambicioso preterido (não selecionado no turno)
  const benchedHero = agents.find((a) => {
    if (usedInScenes.has(a.id)) return false;
    const emo = social.emotions[a.id];
    const prof = getHeroSocialProfile(a.id);
    return emo && emo.benchedStreak >= 1 && (prof.ambition >= 65 || emo.frustration >= 35);
  });
  if (benchedHero && scenes.length < 3 && !recentTopics.has(`bench_${benchedHero.id}`)) {
    usedInScenes.add(benchedHero.id);
    nextTopics.push(`bench_${benchedHero.id}`);
    scenes.push({
      id: `scene_bench_${benchedHero.id}_t${shiftNumber}`,
      shiftNumber,
      kind: 'benched_reaction',
      title: `${benchedHero.codename} Questiona a Escala`,
      contextTag: 'Interação Direta • Escala do Turno',
      participantIds: [benchedHero.id],
      lines: [
        {
          speakerId: benchedHero.id,
          speakerName: benchedHero.codename,
          accentColor: benchedHero.portraitPlaceholder.accentColor,
          text: speakErvasSafe(
            benchedHero,
            `"Operador, posso perguntar por que fiquei esquentando banco no Turno ${shiftNumber}? Eu não vim pra VICA pra ficar olhando radar enquanto outros ficam com o crédito."`,
            'Ele ficou triste achando que não foi chamado porque não confiam nele!',
          ),
        },
      ],
      options: [
        {
          id: 'opt_bench_trust',
          label: '"Eu confio em você — estava poupando sua energia para ameaças maiores."',
          intent: 'praise',
        },
        {
          id: 'opt_bench_apology',
          label: '"Você tem razão. Vou rever minha escala no próximo turno."',
          intent: 'take_responsibility',
        },
        {
          id: 'opt_bench_firm',
          label: '"A escala segue necessidade tática, não ego individual."',
          intent: 'firm',
        },
      ],
      resolved: false,
    });
  }

  // 3. Cenário B: Discussão observada entre dois heróis com atrito/ressentimento (ou falha recente)
  let conflictPair: [AgentState, AgentState] | null = null;
  let highestTension = 14;
  for (let i = 0; i < agents.length; i++) {
    for (let j = i + 1; j < agents.length; j++) {
      const a = agents[i];
      const b = agents[j];
      if (usedInScenes.has(a.id) || usedInScenes.has(b.id)) continue;
      if (!canPairInteract(a, b)) continue;
      const key = getPairAffinityKey(a.id, b.id);
      const rel = social.heroPairs[key];
      const tension = (rel?.resentment ?? 0) + (rel?.rivalry ?? 0) * 0.7;
      if (tension > highestTension && !recentTopics.has(`conflict_${key}`)) {
        highestTension = tension;
        conflictPair = [a, b];
      }
    }
  }
  if (conflictPair && scenes.length < 3) {
    const [a, b] = conflictPair;
    const pairKey = getPairAffinityKey(a.id, b.id);
    const aWent = didGoOnShift(a);
    const bWent = didGoOnShift(b);
    const bothWent = aWent && bWent;
    const bothBenched = !aWent && !bWent;

    usedInScenes.add(a.id);
    usedInScenes.add(b.id);
    nextTopics.push(`conflict_${pairKey}`);
    scenes.push({
      id: `scene_conflict_${pairKey}_t${shiftNumber}`,
      shiftNumber,
      kind: 'observed_conflict',
      title: bothBenched
        ? `Atrito na Sala de Espera: ${a.codename} vs ${b.codename}`
        : `Atrito no Corredor: ${a.codename} vs ${b.codename}`,
      contextTag: bothBenched
        ? 'Interação na Base • Reservas do Turno'
        : 'Interação Observada • Mediação de Conflito',
      participantIds: [a.id, b.id],
      lines: [
        {
          speakerId: a.id,
          speakerName: a.codename,
          accentColor: a.portraitPlaceholder.accentColor,
          text: speakErvasSafe(
            a,
            bothWent
              ? `"Se você tivesse seguido o combinado lá fora, ${b.codename}, ninguém precisaria se arriscar dobrado pra consertar sua bagunça!"`
              : bothBenched
                ? `"Ficar preso no banco já é ruim o bastante sem ter que aguentar suas provocações na sala de treino, ${b.codename}!"`
                : `"Você nem saiu da base nesse turno, ${b.codename}, e ainda quer dar palpite em como o pessoal operou lá fora?"`,
            bothBenched
              ? `Ele perdeu a paciência com ${b.codename} enquanto os dois esperavam no banco!`
              : `Ele acha que ${b.codename} passou do limite na discussão!`,
          ),
        },
        {
          speakerId: b.id,
          speakerName: b.codename,
          accentColor: b.portraitPlaceholder.accentColor,
          text: speakErvasSafe(
            b,
            bothWent
              ? `"Ah, claro! Porque você nunca erra um cálculo, não é, ${a.codename}?"`
              : bothBenched
                ? `"Se você treinasse metade do tempo que passa reclamando da escala, talvez o Operador te chamasse, ${a.codename}!"`
                : `"Acompanhei tudo pelos monitores da base, ${a.codename} — e dava pra ver daqui que faltou calma!"`,
            'Ele respondeu na lata defendendo o próprio ponto de vista!',
          ),
        },
      ],
      options: [
        {
          id: 'opt_conf_mediate',
          label: `"${pairGroup(a, b, 'Os dois', 'As duas', { situation: 'tense' }, { situation: 'tense' })} fizeram sua parte sob pressão. Vamos deixar isso para trás."`,
          intent: 'mediate',
        },
        {
          id: 'opt_conf_resp',
          label: '"A responsabilidade foi minha. Eu deveria ter previsto esse cenário na escala."',
          intent: 'take_responsibility',
        },
        {
          id: 'opt_conf_push',
          label: `"Talvez vocês ${pairGroup(a, b, 'dois', 'duas', { situation: 'tense' }, { situation: 'tense' })} precisem aprender a trabalhar ${pairGroup(a, b, 'juntos', 'juntas', { situation: 'tense' }, { situation: 'tense' })} de verdade."`,
          intent: 'push_cooperation',
        },
        {
          id: 'opt_conf_ignore',
          label: 'Não interferir — deixar que resolvam entre si.',
          intent: 'ignore',
        },
      ],
      resolved: false,
    });
  }

  // 3b. Iniciativa romântica autônoma, Encontro de casal ou Tensão amorosa real (Seção 5)
  let workingSocial: SocialIntelligenceState = social;
  if (scenes.length < 2 && agents.length >= 2) {
    const romScene = evaluateAutonomousRomanticScene(
      workingSocial,
      agents,
      shiftNumber,
      usedInScenes,
      randomFn,
    );
    if (romScene) {
      workingSocial = romScene.social;
      for (const pid of romScene.scene.participantIds) {
        usedInScenes.add(pid);
      }
      const pKey = getPairAffinityKey(romScene.initiator.id, romScene.recipient.id);
      nextTopics.push(
        romScene.kind === 'date_event'
          ? `rom_date_${pKey}`
          : romScene.kind === 'relationship_tension'
            ? `rom_tension_${pKey}`
            : `rom_init_${romScene.initiator.id}_${romScene.recipient.id}`,
      );
      scenes.push(romScene.scene);
    }
  }

  // 4. Cenário C: Aproximação espontânea / Conversa cotidiana com Estado Persistente (`ConversationState`)
  if (scenes.length < 2 && agents.length >= 2) {
    const organicPlan = planSocialInitiative(
      workingSocial,
      agents,
      shiftNumber,
      usedInScenes,
      randomFn,
    );
    const candidates = agents.filter((a) => !usedInScenes.has(a.id));
    const useOrganicConversation =
      organicPlan !== null &&
      (organicPlan.motive === 'everyday_chat' ||
        organicPlan.motive === 'curiosity_low_aff' ||
        organicPlan.motive === 'rival_banter' ||
        organicPlan.motive === 'hostile_friction' ||
        organicPlan.motive === 'comfort_isolated' ||
        organicPlan.motive === 'synergy_checkin' ||
        organicPlan.motive === 'reunion_gap' ||
        (organicPlan.motive === 'seek_close_friend' && randomFn() < 0.7)) &&
      // Mantém coerência especial quando ambos os escolhidos ficaram no banco!
      (didGoOnShift(organicPlan.initiator) || didGoOnShift(organicPlan.target));

    if (useOrganicConversation && organicPlan) {
      const built = createOrganicConversation(
        workingSocial,
        agents,
        organicPlan,
        shiftNumber,
        randomFn,
      );
      workingSocial = built.social;
      const conv = built.conversation;
      const pKey = getPairAffinityKey(organicPlan.initiator.id, organicPlan.target.id);
      nextTopics.push(`init_pair_${pKey}`);
      for (const pid of conv.participants) usedInScenes.add(pid);

      const categoryMap = {
        everyday: 'everyday' as const,
        teasing: 'friendship' as const,
        personal: 'friendship' as const,
        relationship: 'romance_initiative' as const,
        base_life: 'everyday' as const,
        rivalry: 'rivalry' as const,
        mission_echo: 'everyday' as const,
      };

      const isCasualEveryday =
        organicPlan.motive === 'everyday_chat' ||
        organicPlan.motive === 'curiosity_low_aff' ||
        organicPlan.motive === 'reunion_gap';

      scenes.push({
        id: `scene_org_${conv.id}`,
        shiftNumber,
        kind:
          organicPlan.motive === 'hostile_friction' ? 'observed_conflict' : 'observed_bonding',
        sceneCategory: categoryMap[conv.topicDomain],
        title:
          organicPlan.motive === 'rival_banter'
            ? `⚡ Provocação na Base: ${organicPlan.initiator.codename} & ${organicPlan.target.codename}`
            : organicPlan.motive === 'hostile_friction'
              ? `💢 Clima Tenso: ${organicPlan.initiator.codename} vs ${organicPlan.target.codename}`
              : `☕ Vida na Base: ${organicPlan.initiator.codename} & ${organicPlan.target.codename}`,
        contextTag: `Assunto: ${conv.currentTopic} • Clima: ${conv.emotionalClimate}`,
        participantIds: conv.participants,
        lines: conv.turns.map((t) => ({
          speakerId: t.speakerId,
          speakerName: t.speakerName,
          accentColor: t.accentColor,
          text: t.text,
          isInternalThought: t.isSilence,
        })),
        conversationState: conv,
        noRelationshipImpact: isCasualEveryday,
        options: [
          {
            id: 'opt_org_observe',
            label: `Apenas observar de longe — deixar ${pairGroup(organicPlan.initiator, organicPlan.target, 'eles', 'elas')} viverem a rotina sem interferir.`,
            intent: 'ignore',
          },
          {
            id: 'opt_org_join_warm',
            label: '"É bom ver vocês respirando um pouco fora das sirenes."',
            intent: 'praise',
          },
          {
            id: 'opt_org_firm',
            label: '"Foco no próximo turno — não percam o ritmo na base."',
            intent: 'firm',
          },
        ],
        resolved: false,
      });
    } else if (candidates.length >= 2) {
      // Prioriza casais ativos (dating/spark) ou duplas de alta afinidade que ainda não conversaram recentemente!
      const noBounds = Boolean(social.noRomanceBounds);
      const validPairs: Array<{ a: AgentState; b: AgentState; weight: number }> = [];
      for (let i = 0; i < candidates.length; i++) {
        for (let j = i + 1; j < candidates.length; j++) {
          const a = candidates[i];
          const b = candidates[j];
          if (!canPairInteract(a, b)) continue;
          const pKey = getPairAffinityKey(a.id, b.id);
          const rel = social.heroPairs[pKey];
          const aff = a.affinity[b.id] ?? rel?.friendship ?? 0;
          const stg = computeRomanceStage(a, b, rel, aff, noBounds);
          let weight = 10;
          if (stg === 'dating') weight += 36;
          else if (stg === 'spark') weight += 24;
          else if (aff >= 70) weight += 14;
          if (recentTopics.has(`break_pair_${pKey}`)) weight = Math.max(2, Math.floor(weight * 0.25));
          validPairs.push({ a, b, weight });
        }
      }
      if (validPairs.length > 0) {
        const totalW = validPairs.reduce((s, p) => s + p.weight, 0);
        let roll = randomFn() * totalW;
        let picked = validPairs[0];
        for (const vp of validPairs) {
          roll -= vp.weight;
          if (roll <= 0) {
            picked = vp;
            break;
          }
        }
        const chosenA = picked.a;
        const chosenB = picked.b;
        const pairKey = getPairAffinityKey(chosenA.id, chosenB.id);
        nextTopics.push(`break_pair_${pairKey}`);
      const isEddieEmber =
        (chosenA.id === 'agent_eddie' && chosenB.id === 'agent_ember') ||
        (chosenA.id === 'agent_ember' && chosenB.id === 'agent_eddie');
      const isYurikoNick =
        (chosenA.id === 'agent_yuriko' && chosenB.id === 'agent_nick') ||
        (chosenA.id === 'agent_nick' && chosenB.id === 'agent_yuriko');
      const isNaySofia =
        (chosenA.id === 'agent_crow' && chosenB.id === 'agent_sofia') ||
        (chosenA.id === 'agent_sofia' && chosenB.id === 'agent_crow');
      const isKaelReaver =
        (chosenA.id === 'agent_kael' && chosenB.id === 'agent_reaver') ||
        (chosenA.id === 'agent_reaver' && chosenB.id === 'agent_kael');
      const isCyberTyler =
        (chosenA.id === 'agent_cyberpunk' && chosenB.id === 'agent_tyler') ||
        (chosenA.id === 'agent_tyler' && chosenB.id === 'agent_cyberpunk');
      const romElig = evaluateRomanceEligibility(chosenA, chosenB, noBounds);
      const currentRel = social.heroPairs[pairKey];
      const currentAff = chosenA.affinity[chosenB.id] ?? currentRel?.friendship ?? 0;
      const currentRomStage = computeRomanceStage(
        chosenA,
        chosenB,
        currentRel,
        currentAff,
        noBounds,
      );
      const isRomanceScene =
        currentRomStage === 'dating' ||
        currentRomStage === 'spark' ||
        isEddieEmber ||
        isYurikoNick ||
        isNaySofia ||
        isCyberTyler ||
        (romElig.eligible && currentAff >= 40 && (currentRel?.attraction ?? 0) >= 24);

      const dynamicRomConv =
        currentRomStage === 'dating' || currentRomStage === 'spark'
          ? buildPairConversation(chosenA, chosenB, {
              relation: currentRel,
              affinityPoints: currentAff,
              romanceStage: currentRomStage,
              noBounds,
              context: 'break',
              variationIndex: shiftNumber,
            })
          : null;

      const sceneTitle = isEddieEmber
        ? currentRomStage === 'dating'
          ? '❤️ Casal no Terraço: Ember & Playlist'
          : '💘 Intervalo no Terraço: Ember & Playlist'
        : isYurikoNick
          ? currentRomStage === 'dating'
            ? '❤️ Momento Privado: Yatagarasu & Touchdown'
            : '💘 Treino Noturno: Yatagarasu & Touchdown'
          : isNaySofia
            ? currentRomStage === 'dating'
              ? '❤️ Silêncio Compartilhado: Shifter & Shinigami Girl'
              : '💘 Chá no Laboratório: Shifter & Shinigami Girl'
            : isKaelReaver && currentRomStage === 'none'
              ? '🩸 Sangue & Origem: Min-Jun Kael & Reaver'
              : isCyberTyler
                ? currentRomStage === 'dating'
                  ? '❤️ Casal na Rede: Cyberpunk & Tyler Blake'
                  : '💘 Tela & Espada: Cyberpunk & Tyler Blake'
                : dynamicRomConv
                  ? dynamicRomConv.title
                  : isRomanceScene
                    ? `💘 Clima na Base: ${chosenA.codename} & ${chosenB.codename}`
                    : `Convivência na Base: ${chosenA.codename} & ${chosenB.codename}`;

      const sceneLines: SocialSceneLine[] = isEddieEmber
        ? [
            {
              speakerId: 'agent_ember',
              speakerName: 'Ember',
              accentColor: '#ef4444',
              text:
                currentRomStage === 'dating'
                  ? '"Ei, loirinho... promete que não vai fazer graça demais no próximo turno. Não tô a fim de te buscar na ala médica de novo."'
                  : '"Sobreviveu a mais um turno sem derrubar o fone, Eddie? Até que você não é tão desastrado quanto parece."',
            },
            {
              speakerId: 'agent_eddie',
              speakerName: 'Playlist',
              accentColor: '#22c55e',
              text:
                currentRomStage === 'dating'
                  ? '"Prometo, Scarlet. E depois do expediente o café e a playlist lenta são por minha conta ;)"'
                  : (currentRel?.attraction ?? 0) >= 48
                    ? '"Hehe, se quiser continuar me observando tão de perto, Scarlet, eu pago o café depois do expediente."'
                    : '"Q-que?! E-eu tava totalmente no controle! *tenta esconder o rosto vermelho atrás da caneca*"',
            },
          ]
        : isYurikoNick
          ? [
              {
                speakerId: 'agent_nick',
                speakerName: 'Touchdown',
                accentColor: '#f97316',
                text:
                  currentRomStage === 'dating'
                    ? '"Trouxe chá verde sem açúcar do jeito que você gosta, Yuriko. Mesmo nos dias pesados, olhar pra você me dá calma."'
                    : '"Yuriko, obrigado por cobrir meu flanco hoje. Sei que você prefere agir sozinha, mas... eu gosto de lutar do seu lado."',
              },
              {
                speakerId: 'agent_yuriko',
                speakerName: 'Yatagarasu',
                accentColor: '#6366f1',
                text:
                  currentRomStage === 'dating'
                    ? '*toca de leve a mão de Nick antes de pegar a xícara* "...Você é o único nesta fundação com quem eu abaixo a guarda, Nick."'
                    : (currentRel?.attraction ?? 0) >= 42
                      ? '*desvia o olhar por um segundo, suavizando o tom* "...Com você na retaguarda, o risco é aceitável. Fique vivo, capitão."'
                      : '"Você fala demais, Rossi. ...Mas sua postura defensiva melhorou."',
              },
            ]
          : isNaySofia
            ? [
                {
                  speakerId: 'agent_crow',
                  speakerName: 'Shifter',
                  accentColor: '#cbd5e1',
                  text: '*ajusta o frasco de chá sobre a bancada, levemente corada* "Notei que a energia sombria pesa menos quando há silêncio. Você... gostaria de ficar aqui comigo um pouco, Sofia?"',
                },
                {
                  speakerId: 'agent_sofia',
                  speakerName: 'Shinigami Girl',
                  accentColor: '#9333ea',
                  text: '*olha para as próprias mãos e depois sorri discretamente sob a máscara* "...Sim, Nay. Perto de você o silêncio não parece solidão."',
                },
              ]
            : isKaelReaver
              ? [
                  {
                    speakerId: 'agent_kael',
                    speakerName: 'Min-Jun Kael',
                    accentColor: '#dc2626',
                    text: '"Eu cresci ouvindo que meu pai era um predador sem alma. Agora você senta nesse refeitório tentando usar um garfo... o que eu deveria sentir olhando pra você, Reaver?"',
                  },
                  {
                    speakerId: 'agent_reaver',
                    speakerName: 'Reaver',
                    accentColor: '#e11d48',
                    text: '*abaixa as garras devagar, voz calma e ingênua* "Reaver não sabe ser pai ainda... mas Reaver sente orgulho do sangue forte de Kael. Reaver quer aprender a ser humano por você."',
                  },
                ]
              : isCyberTyler
                ? [
                    {
                      speakerId: 'agent_cyberpunk',
                      speakerName: 'Cyberpunk',
                      accentColor: '#2dd4bf',
                      text: '[Avatar surge no monitor inclinado] "Oi, espadachim mal-humorado~ Quase derrubei o energético vendo você lutar hoje..."',
                    },
                    {
                      speakerId: 'agent_tyler',
                      speakerName: 'Tyler Blake',
                      accentColor: '#818cf8',
                      text: '"Você provoca o tempo todo atrás da tela, Cyberpunk. Por que foge toda vez que eu chego perto de falar sério?" — Cyberpunk: "E-ei!! Quem disse que eu tô fugindo?! *tela pisca vermelha*"',
                    },
                  ]
                : dynamicRomConv
                  ? dynamicRomConv.lines
                  : (() => {
                    const aWent = didGoOnShift(chosenA);
                    const bWent = didGoOnShift(chosenB);
                    const bothBenched = !aWent && !bWent;
                    const bothWent = aWent && bWent;

                    // Irmãos Void & Eddie ou Void & Nick (sem citar Shauna!)
                    const isVoidEddie =
                      (chosenA.id === 'agent_void' && chosenB.id === 'agent_eddie') ||
                      (chosenA.id === 'agent_eddie' && chosenB.id === 'agent_void');
                    const isVoidNick =
                      (chosenA.id === 'agent_void' && chosenB.id === 'agent_nick') ||
                      (chosenA.id === 'agent_nick' && chosenB.id === 'agent_void');

                    if (isVoidEddie && !recentTopics.has('break_void_eddie')) {
                      nextTopics.push('break_void_eddie');
                      return [
                        {
                          speakerId: 'agent_void',
                          speakerName: 'Void',
                          accentColor: '#a855f7',
                          text: '"Acha mesmo que pode continuar bancando o irmão mais velho descolado comigo, Eddie? Eu treino o dobro do que você!"',
                        },
                        {
                          speakerId: 'agent_eddie',
                          speakerName: 'Playlist',
                          accentColor: '#22c55e',
                          text: '"Haha, relaxa, maninho! Pode treinar o triplo se quiser — contanto que você não esqueça de respirar de vez em quando."',
                        },
                      ];
                    }

                    if (isVoidNick && !recentTopics.has('break_void_nick')) {
                      nextTopics.push('break_void_nick');
                      return [
                        {
                          speakerId: 'agent_void',
                          speakerName: 'Void',
                          accentColor: '#a855f7',
                          text: '"Todo mundo na VICA olha pra mim e vê o irmão mais novo do Touchdown. Eu vou provar que sou forte por conta própria, Nick."',
                        },
                        {
                          speakerId: 'agent_nick',
                          speakerName: 'Touchdown',
                          accentColor: '#f97316',
                          text: '"Adam, eu sei melhor do que ninguém o tamanho do seu potencial. Eu não quero que você fique na minha sombra — quero te ver brilhar do meu lado."',
                        },
                      ];
                    }

                    // 1) AMBOS FICARAM NO BANCO (NÃO ESCALADOS): diálogos variados de Base/Reserva que NUNCA fingem que foram ao turno e NUNCA repetem iguais!
                    if (bothBenched) {
                      const benchVariants: Array<{
                        key: string;
                        lineA: string;
                        mayaA: string;
                        lineB: string;
                        mayaB: string;
                      }> = [
                        {
                          key: 'bench_bond_monitors',
                          lineA: `"Acompanhando tudo pelos telões da base com você foi menos entediante, ${chosenB.codename}. Pelo menos deu pra estudar o padrão das crises."`,
                          mayaA: `Ele curtiu assistir o turno da sala de comando com ${chosenB.codename}!`,
                          lineB: `"Verdade, ${chosenA.codename}. Ficar na reserva dá uma agonia, mas no próximo turno voltamos ${pairGroup(chosenA, chosenB, 'descansados', 'descansadas')} e com o dobro de gás!"`,
                          mayaB: 'Ele concordou que no próximo turno vai mostrar serviço!',
                        },
                        {
                          key: 'bench_bond_sparring',
                          lineA: `"Bom treino no simulador enquanto o resto do pessoal tava na rua, ${chosenB.codename}. Não dá pra enferrujar só porque ficamos fora da escala."`,
                          mayaA: `Ele adorou treinar na sala de simulação com ${chosenB.codename}!`,
                          lineB: `"Concordo, ${chosenA.codename}! Quando o Operador finalmente chamar a gente, ninguém vai dizer que ficamos parados."`,
                          mayaB: 'Ele tá se sentindo muito mais forte depois do treino!',
                        },
                        {
                          key: 'bench_bond_coffee',
                          lineA: `"Sobrou só a gente na copa da VICA durante esse turno, ${chosenB.codename}... pelo menos o café tava fresco hoje."`,
                          mayaA: `Ele dividiu café e biscoito com ${chosenB.codename} na copa!`,
                          lineB: `"Haha, tem que ver o lado bom de ficar na base, ${chosenA.codename}: ninguém voltou chamuscado hoje. Vamos ver se o Operador escala a gente no próximo."`,
                          mayaB: 'Ele riu e disse que tá pronto pro próximo chamado!',
                        },
                        {
                          key: 'bench_bond_gear',
                          lineA: `"Aproveitei a folga forçada pra calibrar o equipamento e trocar ideia com você, ${chosenB.codename}. Valeu pela companhia na reserva."`,
                          mayaA: `Ele agradeceu ${chosenB.codename} pela parceria na base!`,
                          lineB: `"Qualquer hora, ${chosenA.codename}. Quem fica de fora num turno geralmente decide o seguinte."`,
                          mayaB: 'Ele fez joinha todo confiante!',
                        },
                      ];
                      const pickedBench =
                        benchVariants.find((v) => !recentTopics.has(v.key)) ??
                        benchVariants[(shiftNumber + chosenA.id.length) % benchVariants.length];
                      nextTopics.push(pickedBench.key);

                      return [
                        {
                          speakerId: chosenA.id,
                          speakerName: chosenA.codename,
                          accentColor: chosenA.portraitPlaceholder.accentColor,
                          text: speakErvasSafe(
                            chosenA,
                            chosenA.id === 'agent_hai'
                              ? `"Ficamos no banco assistindo tudo pelos monitores, ${chosenB.codename}! Ei jogador, coloca a gente pra jogar no próximo turno, vai!"`
                              : pickedBench.lineA,
                            pickedBench.mayaA,
                          ),
                        },
                        {
                          speakerId: chosenB.id,
                          speakerName: chosenB.codename,
                          accentColor: chosenB.portraitPlaceholder.accentColor,
                          text: speakErvasSafe(
                            chosenB,
                            chosenB.id === 'agent_hai'
                              ? `"Relaxa ${chosenA.codename}, enquanto a gente tá no banco ninguém leva dano e o café da base é de graça!"`
                              : pickedBench.lineB,
                            pickedBench.mayaB,
                          ),
                        },
                      ];
                    }

                    // 2) UM FOI AO TURNO E O OUTRO FICOU NA BASE: diálogo coerente de recepção pós-turno!
                    if (!bothWent) {
                      const activeHero = aWent ? chosenA : chosenB;
                      const reserveHero = aWent ? chosenB : chosenA;
                      const mixedKey = `mixed_bond_${shiftNumber % 3}`;
                      nextTopics.push(mixedKey);
                      const mixedSets = [
                        {
                          resLine: `"${g(activeHero, 'Bem-vindo', 'Bem-vinda')} de volta do turno, ${activeHero.codename}! Vi tudo pelos monitores da base — parecia puxado lá fora."`,
                          actLine: `"Valeu, ${reserveHero.codename}. Dá um alívio voltar pra base e encontrar gente descansada pronta pra render a gente."`,
                        },
                        {
                          resLine: `"Fiquei de reserva hoje, ${activeHero.codename}, mas já separei água e os relatórios do próximo setor pra você."`,
                          actLine: `"Salvou minha vida, ${reserveHero.codename}! Se o Operador te escalar comigo no próximo turno, a gente fecha fácil."`,
                        },
                        {
                          resLine: `"Como tava o clima nas ruas hoje, ${activeHero.codename}? Daqui da base parecia um caos total."`,
                          actLine: `"Foi intenso, ${reserveHero.codename}, mas seguramos a linha. Aproveita que você tá ${g(reserveHero, 'inteiro', 'inteira')} pro próximo turno!"`,
                        },
                      ];
                      const pickM = mixedSets[shiftNumber % mixedSets.length];
                      return [
                        {
                          speakerId: reserveHero.id,
                          speakerName: reserveHero.codename,
                          accentColor: reserveHero.portraitPlaceholder.accentColor,
                          text: speakErvasSafe(
                            reserveHero,
                            pickM.resLine,
                            `Ele deu boas-vindas pra ${activeHero.codename} que voltou da missão!`,
                          ),
                        },
                        {
                          speakerId: activeHero.id,
                          speakerName: activeHero.codename,
                          accentColor: activeHero.portraitPlaceholder.accentColor,
                          text: speakErvasSafe(
                            activeHero,
                            pickM.actLine,
                            `Ele contou pra ${reserveHero.codename} como foi intenso lá fora!`,
                          ),
                        },
                      ];
                    }

                    // 3) AMBOS FORAM AO TURNO: diálogos variados pós-campo (sem repetir a mesma frase todo turno!)
                    const fieldVariants = [
                      {
                        key: 'field_bond_cover',
                        lineA: `"Valeu pela cobertura no último turno, ${chosenB.codename}. Esse trabalho fica menos pesado quando dá pra confiar em quem tá do lado."`,
                        lineB: `"Tamo no mesmo barco, ${chosenA.codename}. Se o Operador escalar a gente junto de novo, a gente dá conta."`,
                      },
                      {
                        key: 'field_bond_rhythm',
                        lineA: `"Nosso tempo de resposta lá fora melhorou muito hoje, ${chosenB.codename}. Dá pra sentir a equipe encaixando de verdade."`,
                        lineB: `"Concordo, ${chosenA.codename}! Quando a gente não precisa nem explicar o próximo passo no rádio, o serviço flui."`,
                      },
                      {
                        key: 'field_bond_debrief',
                        lineA: `"Sobrevivemos a mais um turno inteiro nas ruas, ${chosenB.codename}. A adrenalina mal baixou ainda!"`,
                        lineB: `"Pois é, ${chosenA.codename} — mas com você segurando o outro flanco eu fico bem mais ${g(chosenB, 'tranquilo', 'tranquila')}."`,
                      },
                    ];
                    const pickedField =
                      fieldVariants.find((v) => !recentTopics.has(v.key)) ??
                      fieldVariants[shiftNumber % fieldVariants.length];
                    nextTopics.push(pickedField.key);

                    return [
                      {
                        speakerId: chosenA.id,
                        speakerName: chosenA.codename,
                        accentColor: chosenA.portraitPlaceholder.accentColor,
                        text: speakErvasSafe(
                          chosenA,
                          chosenA.id === 'agent_hai'
                            ? `"Ei ${chosenB.codename}, repara se o jogador lá em cima vai clicar na opção legal ou deixar a gente no vácuo! Haha!"`
                            : pickedField.lineA,
                          `Ele agradeceu muito ${chosenB.codename} pela parceria e ofereceu um biscoito!`,
                        ),
                      },
                      {
                        speakerId: chosenB.id,
                        speakerName: chosenB.codename,
                        accentColor: chosenB.portraitPlaceholder.accentColor,
                        text: speakErvasSafe(
                          chosenB,
                          chosenB.id === 'agent_hai'
                            ? `"Relaxa ${chosenA.codename}! Se der ruim, eu zero o peso do prédio e a gente ainda ganha XP extra!"`
                            : pickedField.lineB,
                          'Ele sorriu e disse que sempre vai proteger os colegas!',
                        ),
                      },
                    ];
                  })();

      scenes.push({
        id: `scene_bond_${pairKey}_t${shiftNumber}`,
        shiftNumber,
        kind: 'observed_bonding',
        title: sceneTitle,
        contextTag: isRomanceScene
          ? 'Vínculo Romântico • Break Social'
          : 'Interação Espontânea • Break Social',
        participantIds: [chosenA.id, chosenB.id],
        lines: sceneLines,
        options: [
          {
            id: 'opt_bond_praise',
            label: isRomanceScene
              ? `"Vocês ${pairGroup(chosenA, chosenB, 'dois', 'duas', { situation: 'romantic' }, { situation: 'romantic' })} combinam mais do que tentam esconder. Fico feliz de ver essa sintonia na base."`
              : `"É essa sintonia que mantém a VICA de pé. Excelente trabalho ${pairGroup(chosenA, chosenB, 'dos dois', 'das duas')}."`,
            intent: 'praise',
          },
          {
            id: 'opt_bond_push',
            label: '"Aproveitem o ritmo e treinem uma jogada combinada para o próximo turno."',
            intent: 'push_cooperation',
          },
          {
            id: 'opt_bond_firm',
            label: '"Menos conversa paralela no corredor — mantenham o foco estritamente profissional."',
            intent: 'firm',
          },
          {
            id: 'opt_bond_observe',
            label: `Apenas observar de longe e ${pairGroup(chosenA, chosenB, 'deixá-los', 'deixá-las')} conversar em paz.`,
            intent: 'ignore',
          },
        ],
        resolved: false,
      });
      }
    }
  }

  return {
    ...workingSocial,
    breakScenes: scenes.slice(0, 3),
    recentTopicKeys: nextTopics.slice(-14),
  };
}

/**
 * Permite que o jogador continue observando uma conversa ativa no Break Social
 * (os personagens evoluem o assunto, mudam de tema ou ficam em silêncio de forma autônoma!).
 */
export function advanceBreakSceneConversation(
  social: SocialIntelligenceState,
  agents: readonly AgentState[],
  sceneId: string,
  randomFn: RandomFn = Math.random,
): { social: SocialIntelligenceState; ok: boolean } {
  const idx = social.breakScenes.findIndex((s) => s.id === sceneId);
  if (idx === -1) return { social, ok: false };
  const scene = social.breakScenes[idx];
  if (!scene.conversationState || scene.resolved || scene.conversationState.turns.length >= 6) {
    return { social, ok: false };
  }

  const stepped = advanceConversationOneTurn(
    social,
    agents,
    scene.conversationState,
    scene.shiftNumber,
    randomFn,
  );
  if (!stepped) return { social, ok: false };

  const updatedScene: SocialScene = {
    ...scene,
    conversationState: stepped.conversation,
    contextTag: `Assunto: ${stepped.conversation.currentTopic} • Clima: ${stepped.conversation.emotionalClimate}`,
    lines: [
      ...scene.lines,
      {
        speakerId: stepped.turn.speakerId,
        speakerName: stepped.turn.speakerName,
        accentColor: stepped.turn.accentColor,
        text: stepped.turn.text,
        isInternalThought: stepped.turn.isSilence,
      },
    ],
  };

  return {
    ok: true,
    social: {
      ...stepped.social,
      breakScenes: stepped.social.breakScenes.map((s, i) => (i === idx ? updatedScene : s)),
    },
  };
}

/**
 * Resolve uma intervenção do Operador em uma cena do Break Social.
 * Cada personagem interpreta individualmente a escolha do Operador (conforme sua personalidade)!
 */
export function resolveSocialSceneChoice(
  social: SocialIntelligenceState,
  agents: AgentState[],
  pairAffinities: Record<string, number>,
  sceneId: string,
  optionId: string,
): {
  social: SocialIntelligenceState;
  agents: AgentState[];
  pairAffinities: Record<string, number>;
  ok: boolean;
  error?: string;
} {
  const sceneIdx = social.breakScenes.findIndex((s) => s.id === sceneId);
  if (sceneIdx === -1) {
    return { social, agents, pairAffinities, ok: false, error: 'Cena social não encontrada.' };
  }
  const scene = social.breakScenes[sceneIdx];
  if (scene.resolved) {
    return { social, agents, pairAffinities, ok: false, error: 'Esta interação já foi concluída.' };
  }
  const option = scene.options.find((o) => o.id === optionId);
  if (!option) {
    return { social, agents, pairAffinities, ok: false, error: 'Opção inválida.' };
  }

  const heroPairs = { ...social.heroPairs };
  const operatorRelations = { ...social.operatorRelations };
  const emotions = { ...social.emotions };
  let nextPairs = { ...pairAffinities };
  let memories = [...social.memories];
  const resolutionLines: SocialSceneLine[] = [];
  const satDeltas: Record<string, number> = {};

  const participants = scene.participantIds
    .map((id) => agents.find((a) => a.id === id))
    .filter((a): a is AgentState => Boolean(a));

  for (const hero of participants) {
    const profile = getHeroSocialProfile(hero.id);
    const opRel = { ...(operatorRelations[hero.id] ?? createDefaultOperatorRelation(hero)) };
    const emo = { ...(emotions[hero.id] ?? createDefaultEmotion(hero)) };

    let satDelta = 0;
    let reply = '';

    if (option.intent === 'praise') {
      if (profile.praiseStyle === 'tsundere') {
        satDelta = 7;
        opRel.closeness = clamp(opRel.closeness + 5, 0, 100);
        reply = applySignatureVoice(
          hero,
          hero.id === 'agent_cornelio'
            ? '"H-hmph! Não ache que elogios baratos funcionam comigo... mas continue falando assim!"'
            : '"Tsc... não precisa fazer discurso bonito. Só continua fazendo sua parte."',
          'Ele tentou disfarçar, mas gostou muito!',
        );
      } else if (profile.praiseStyle === 'skeptical') {
        satDelta = 2;
        opRel.professionalRespect = clamp(opRel.professionalRespect + 4, 0, 100);
        reply = applySignatureVoice(
          hero,
          profile.dna.verbosity === 'laconic'
            ? '"Anotado. Resultados valem mais que palavras."'
            : '"Palavras são fáceis, operador. Veremos como isso se sustenta no próximo turno."',
          'Ele manteve a postura séria, mas anotou o elogio.',
        );
      } else {
        satDelta = 6;
        opRel.gratitude = clamp(opRel.gratitude + 6, 0, 100);
        emo.recognition = clamp(emo.recognition + 8, 0, 100);
        reply = applySignatureVoice(
          hero,
          profile.dna.verbosity === 'laconic'
            ? `"...Agradeço, operador."`
            : profile.dna.humorStyle === 'meta_4th_wall'
              ? `"Aê! Elogio aprovado pela produção — minha moral agradece!"`
              : `"Valeu por enxergar a gente além dos relatórios, operador. Isso ajuda de verdade."`,
          'Ele ficou todo orgulhoso!',
        );
      }
    } else if (option.intent === 'take_responsibility') {
      if (profile.conflictStyle === 'confrontational') {
        satDelta = 7;
        opRel.professionalRespect = clamp(opRel.professionalRespect + 10, 0, 100);
        opRel.frustration = clamp(opRel.frustration - 10, 0, 100);
        reply = '"Pelo menos você assume quando erra. Respeito isso."';
      } else {
        satDelta = 5;
        opRel.leadershipTrust = clamp(opRel.leadershipTrust + 7, 0, 100);
        reply = '"Não precisa carregar tudo sozinho, operador. Vamos ajustar juntos no próximo turno."';
      }
    } else if (option.intent === 'empathize') {
      satDelta = 10;
      emo.stress = clamp(emo.stress - 12, 0, 100);
      opRel.closeness = clamp(opRel.closeness + 10, 0, 100);
      reply =
        hero.id === 'agent_ervas'
          ? '"Ernesto Raimundo Venceslau Armando da Silva." — 🦜 Papagaia: "Ele disse que você é gente boa demais!"'
          : '"...Valeu por parar pra ouvir. Eu realmente precisava disso."';
    } else if (option.intent === 'mediate') {
      if (profile.conflictStyle === 'diplomatic') {
        satDelta = 6;
        emo.frustration = clamp(emo.frustration - 8, 0, 100);
        reply = '"Justo. Não adianta ficarmos brigando com tanta coisa acontecendo lá fora."';
      } else {
        satDelta = -2;
        opRel.frustration = clamp(opRel.frustration + 5, 0, 100);
        reply = '"Parece que você só quer varrer o problema pra baixo do tapete, mas ok..."';
      }
    } else if (option.intent === 'push_cooperation') {
      if (profile.ambition >= 70) {
        satDelta = 4;
        emo.motivation = clamp(emo.motivation + 8, 0, 100);
        reply = '"Se é desafio de equipe que você quer, então vamos mostrar quem entrega mais."';
      } else {
        satDelta = 6;
        reply =
          hero.id === 'agent_ervas'
            ? '"Ernesto Raimundo Venceslau Armando da Silva." — 🦜 Papagaia: "Ele topou treinar junto!"'
            : '"Boa ideia. Vamos alinhar nosso ritmo antes do próximo turno."';
      }
    } else if (option.intent === 'firm') {
      if (profile.conflictStyle === 'confrontational') {
        satDelta = -6;
        opRel.frustration = clamp(opRel.frustration + 12, 0, 100);
        emo.frustration = clamp(emo.frustration + 10, 0, 100);
        reply = '"Ótimo saber exatamente onde eu fico na sua lista de prioridades, operador."';
      } else {
        satDelta = 2;
        opRel.professionalRespect = clamp(opRel.professionalRespect + 5, 0, 100);
        reply = '"Entendido, operador. Vou focar no trabalho."';
      }
    } else {
      // ignore / observe — autonomia: nem toda observação precisa alterar afinidade ou moral!
      satDelta = scene.noRelationshipImpact ? 0 : scene.kind === 'observed_bonding' ? 2 : -1;
      reply =
        scene.kind === 'observed_bonding'
          ? `"(${groupAll(participants, 'Eles', 'Elas')} seguiram conversando naturalmente sem pressão da central.)"`
          : '"(O clima esfriou um pouco sozinho, mas o subtexto ainda ficou no ar.)"';
    }

    satDeltas[hero.id] = satDelta;
    operatorRelations[hero.id] = opRel;
    emotions[hero.id] = emo;

    resolutionLines.push({
      speakerId: hero.id,
      speakerName: hero.codename,
      accentColor: hero.portraitPlaceholder.accentColor,
      text:
        hero.id === 'agent_remix' && option.intent !== 'ignore'
          ? formatRemixIncompleteSpeech(reply)
          : reply,
    });
  }

  // Atualizar relação entre a dupla caso sejam 2 participantes
  if (participants.length === 2) {
    const [a, b] = participants;
    const key = getPairAffinityKey(a.id, b.id);
    const rel = { ...(heroPairs[key] ?? createDefaultPairRelation(15)) };
    let pairDelta = 0;

    if (option.intent === 'push_cooperation' || option.intent === 'praise') {
      rel.friendship = clamp(rel.friendship + 7, 0, 100);
      rel.trust = clamp(rel.trust + 6, 0, 100);
      rel.resentment = clamp(rel.resentment - 6, 0, 100);
      pairDelta = 7;
    } else if (option.intent === 'mediate' || option.intent === 'take_responsibility') {
      rel.resentment = clamp(rel.resentment - 10, 0, 100);
      rel.trust = clamp(rel.trust + 5, 0, 100);
      pairDelta = 5;
    } else if (option.intent === 'ignore' && scene.kind === 'observed_conflict') {
      rel.rivalry = clamp(rel.rivalry + 6, 0, 100);
      pairDelta = -2;
    } else if (option.intent === 'ignore' && scene.kind === 'observed_bonding') {
      if (!scene.noRelationshipImpact) {
        rel.friendship = clamp(rel.friendship + 3, 0, 100);
        pairDelta = 3;
      }
    }

    heroPairs[key] = rel;
    if (pairDelta !== 0) {
      const cur = getPairAffinity(nextPairs, a.id, b.id);
      nextPairs = setPairAffinity(nextPairs, a.id, b.id, cur + pairDelta);
    }

    // Se for um par elegível para romance e a cena foi positiva/observada em paz, avança o romance!
    if (
      scene.kind === 'observed_bonding' &&
      (option.intent === 'praise' || option.intent === 'ignore' || option.intent === 'push_cooperation')
    ) {
      const updatedAff = getPairAffinity(nextPairs, a.id, b.id);
      const romRes = advancePairRomance(
        { ...social, heroPairs },
        a,
        b,
        updatedAff,
        isExclusiveRomancePair(a.id, b.id) ? 16 : 10,
        scene.shiftNumber,
      );
      if (romRes.accepted) {
        heroPairs[key] = romRes.social.heroPairs[key];
        if (romRes.newStage === 'dating' && romRes.previousStage !== 'dating') {
          resolutionLines.push({
            speakerId: a.id,
            speakerName: `${a.codename} ❤️ ${b.codename}`,
            accentColor: '#f43f5e',
            text: `O vínculo entre ${a.codename} e ${b.codename} evoluiu oficialmente para um Relacionamento Romântico!`,
          });
        }
      }
    }
  }

  const outcomeSummary = `Intervenção concluída (${participants.map((p) => `${p.codename} ${(satDeltas[p.id] ?? 0) >= 0 ? '+' : ''}${satDeltas[p.id] ?? 0} Moral`).join(' • ')}).`;

  memories = appendMemory(memories, {
    id: `mem_social_${scene.id}`,
    category: 'relational',
    type: scene.kind,
    summary: `${scene.title}: Operador escolheu "${option.label}" → ${outcomeSummary}`,
    shiftNumber: scene.shiftNumber,
    participants: [...scene.participantIds],
    knownByIds: [...scene.participantIds],
    source: 'witnessed',
    importance: 'significant',
    emotionalImpact: Object.values(satDeltas).reduce((acc, v) => acc + v, 0),
  });

  const nextAgents = syncAgentAffinitiesFromPairs(
    agents.map((ag) => {
      const delta = satDeltas[ag.id];
      if (!delta) return ag;
      return {
        ...ag,
        satisfaction: clamp(ag.satisfaction + delta, 0, 100),
      };
    }),
    nextPairs,
  );

  const nextScenes = social.breakScenes.map((s, idx) =>
    idx === sceneIdx
      ? {
          ...s,
          resolved: true,
          chosenOptionId: option.id,
          resolutionLines,
          outcomeSummary,
        }
      : s,
  );

  return {
    ok: true,
    agents: nextAgents,
    pairAffinities: nextPairs,
    social: {
      ...social,
      heroPairs,
      operatorRelations,
      emotions,
      memories,
      breakScenes: nextScenes,
    },
  };
}
