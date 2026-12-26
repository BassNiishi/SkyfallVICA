import { describe, expect, it } from 'vitest';
import { VICA_CALLS } from '../src/data/calls';
import { ALL_VICA_HEROES } from '../src/data/heroes';
import { getHeroSocialProfile, HERO_SOCIAL_PROFILES } from '../src/data/socialProfiles';
import { VICA_SYNERGIES } from '../src/data/synergies';
import { evaluateSynergies } from '../src/game/calculations/SynergyService';
import type { CallInstance } from '../src/game/models/types';
import {
  createInitialCampaign,
  enterIntermissionAction,
} from '../src/game/systems/CampaignEngine';
import {
  buildEventReactiveRadioEntry,
  generateMemoryDrivenRadioConversation,
  sendOperatorRadioMessage,
} from '../src/game/systems/FieldRadioEngine';
import {
  commitAutonomousVolunteerToAssignments,
  evaluateMissionVolunteers,
} from '../src/game/systems/social/AutonomousVolunteerService';
import {
  advanceConversationOneTurn,
  createOrganicConversation,
} from '../src/game/systems/social/ConversationDirector';
import {
  classifyRivalryKind,
  computeAffinityToneTier,
  getDirectedRelation,
  updateDirectedRelation,
} from '../src/game/systems/social/DirectedRelationService';
import {
  planCommunicativeIntent,
  planSocialInitiative,
} from '../src/game/systems/social/IntentPlanner';
import {
  getIntentFreshnessWeight,
  recordHeroUtterance,
} from '../src/game/systems/social/RepetitionGuard';
import {
  evaluateAutonomousRomanticScene,
  evaluateRomanticResponse,
} from '../src/game/systems/social/RomanticAutonomyEngine';
import { interpretHeroSubtext } from '../src/game/systems/social/SubtextInterpreter';
import {
  interpretOperatorMessageForHero,
  realizeSocialUtterance,
} from '../src/game/systems/social/UtteranceRealizer';

function makeOpenCall(overrides: Partial<CallInstance> = {}): CallInstance {
  return {
    id: 'call_social_test',
    code: 'T-SOC',
    title: 'Ocorrência de Teste Social',
    description: 'Teste comportamental de escala e autonomia.',
    category: 'crime',
    risk: 'high',
    sector: { name: 'Centro', x: 50, y: 50 },
    requirements: { combat: 3, vigor: 3, agility: 3, charisma: 2, intellect: 2 },
    maxSlots: 2,
    spawnAtSec: 0,
    deadlineSec: 120,
    travelSec: 10,
    workSec: 10,
    rewards: { credits: 200, xp: 80, reputation: 5 },
    tags: [],
    status: 'open',
    spawnedAtMs: 0,
    expiresAtMs: 120_000,
    activeDispatchId: null,
    ...overrides,
  };
}

describe('Simulação Avançada de Inteligência Social, Relacionamentos Direcionais & Autonomia (Testes A–H)', () => {
  it('cobre todos os 31 heróis com DNA comunicativo executável, subtexto sem recitar memória e controle anti-repetição', () => {
    // Todos os 31 heróis oficiais possuem perfil próprio (sem fallback genérico!)
    for (const hero of ALL_VICA_HEROES) {
      expect(HERO_SOCIAL_PROFILES[hero.id]).toBeDefined();
      const prof = getHeroSocialProfile(hero.id);
      expect(prof.dna.everydayInterests.length).toBeGreaterThanOrEqual(3);
    }

    const camp = createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' });
    const eddie = camp.agents.find((a) => a.id === 'agent_eddie')!;
    const sofia = camp.agents.find((a) => a.id === 'agent_sofia')!;

    // Memória vira SUBTEXTO (nunca é recitada literalmente no rádio espontâneo!)
    const withMem = {
      ...camp,
      social: {
        ...camp.social,
        memories: [
          {
            id: 'mem_literal_guard',
            category: 'personal' as const,
            type: 'mission_failure',
            summary: 'CÓDIGO_INTERNO_DE_LOG_QUE_NUNCA_DEVE_SER_RECITADO',
            shiftNumber: 1,
            participants: [eddie.id],
            knownByIds: [eddie.id],
            source: 'witnessed' as const,
            importance: 'significant' as const,
            emotionalImpact: -15,
          },
        ],
      },
    };

    const sub = interpretHeroSubtext(withMem.social, eddie, withMem.agents);
    expect(sub.undercurrent).toBe('protective_guilt');

    const radioSpont = generateMemoryDrivenRadioConversation(withMem, withMem.agents, 30_000, () => 0.4);
    expect(radioSpont).not.toBeNull();
    const joinedRadio = radioSpont!.entries.map((e) => e.text).join(' ');
    expect(joinedRadio).not.toContain('CÓDIGO_INTERNO_DE_LOG_QUE_NUNCA_DEVE_SER_RECITADO');

    // Controle anti-repetição penaliza intenção repetida consecutivamente
    const histAfter1 = recordHeroUtterance(withMem.social, eddie.id, {
      intent: 'joke',
      structureFamily: 'joke_situational',
      topicDomain: 'everyday',
      lexicalKey: 'joke_1',
      shiftNumber: 1,
    });
    const freshnessSame = getIntentFreshnessWeight(
      histAfter1.utteranceHistoryByHero![eddie.id],
      'joke',
    );
    const freshnessNew = getIntentFreshnessWeight(
      histAfter1.utteranceHistoryByHero![eddie.id],
      'everyday_smalltalk',
    );
    expect(freshnessSame).toBeLessThan(freshnessNew);

    // Operador NÃO é Q&A: herói ressentido/frustrado desconversa ou silencia mesmo diante de elogio!
    const frustratedSocial = {
      ...camp.social,
      operatorRelations: {
        ...camp.social.operatorRelations,
        [sofia.id]: {
          leadershipTrust: 20,
          professionalRespect: 30,
          loyalty: 25,
          gratitude: 0,
          frustration: 72,
          closeness: 10,
        },
      },
    };
    const opReply = interpretOperatorMessageForHero({
      hero: sofia,
      operatorIntent: 'praise',
      rawMessage: 'Parabéns Sofia, excelente trabalho!',
      opRel: frustratedSocial.operatorRelations[sofia.id],
      subtext: interpretHeroSubtext(frustratedSocial, sofia, camp.agents),
      history: [],
      activeMissionTitle: null,
      shiftNumber: 2,
    });
    expect(['silent_observe', 'deflect']).toContain(opReply.utterance.intent);
    expect(opReply.satDelta).toBeLessThanOrEqual(1);

    // Enviar mensagem no rádio grava histórico anti-repetição do herói!
    const radioRes = sendOperatorRadioMessage(camp, eddie.id, 'Ótimo trabalho hoje, Eddie!');
    expect(radioRes.ok).toBe(true);
    expect(radioRes.state.social.utteranceHistoryByHero?.[eddie.id]?.length).toBeGreaterThanOrEqual(1);
  });

  it('Teste A & Teste G: amizade elevada muda a linguagem e relações são DIRECIONAIS (A→B ≠ B→A)', () => {
    const camp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_hai', 'agent_crow', 'agent_sofia', 'agent_frostbite', 'agent_pedro'],
    });
    const hai = camp.agents.find((a) => a.id === 'agent_hai')!;
    const crow = camp.agents.find((a) => a.id === 'agent_crow')!;

    // Assimétrico (Teste G): Hai considera Crow melhor amiga (amizade 92, intimidade 85),
    // mas Crow considera Hai apenas colega distante (amizade 22, intimidade 10)!
    let social = updateDirectedRelation(
      camp.social,
      hai.id,
      crow.id,
      { friendship: 92, intimacy: 85, trust: 85 },
      { shiftNumber: 3 },
    );
    social = updateDirectedRelation(
      social,
      crow.id,
      hai.id,
      { friendship: -30, intimacy: -30, trust: -10 },
      { shiftNumber: 3 },
    );

    const relHaiToCrow = getDirectedRelation(social, hai.id, crow.id);
    const relCrowToHai = getDirectedRelation(social, crow.id, hai.id);
    expect(computeAffinityToneTier(relHaiToCrow)).toBe('deep_bond');
    expect(computeAffinityToneTier(relCrowToHai)).toBe('stranger');

    // Estado persistente de conversa registra os turnos e avança sem quebrar assimetria!
    const plan = planSocialInitiative(social, [hai, crow], 3, new Set(), () => 0.2)!;
    expect(plan).not.toBeNull();
    const built = createOrganicConversation(social, [hai, crow], plan, 3, () => 0.35);
    expect(built.conversation.turns.length).toBeGreaterThanOrEqual(2);
    expect(built.conversation.currentTopic.length).toBeGreaterThan(0);

    const advanced = advanceConversationOneTurn(
      built.social,
      [hai, crow],
      built.conversation,
      3,
      () => 0.5,
    );
    expect(advanced).not.toBeNull();
    expect(advanced!.conversation.turns.length).toBe(built.conversation.turns.length + 1);
  });

  it('Teste B: interesse romântico unilateral permite rejeição honesta SEM destruir a amizade', () => {
    const camp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_frostbite', 'agent_mistshot', 'agent_hai', 'agent_pedro', 'agent_echolight'],
    });
    const frost = camp.agents.find((a) => a.id === 'agent_frostbite')!;
    const mist = camp.agents.find((a) => a.id === 'agent_mistshot')!;

    // Frostbite tem alta atração (82) e intimidade por Mist Shot; Mist Shot tem amizade (65), mas atração ZERO (5)!
    let social = updateDirectedRelation(
      camp.social,
      frost.id,
      mist.id,
      { friendship: 70, trust: 70, intimacy: 65, attraction: 82 },
      { shiftNumber: 4 },
    );
    social = updateDirectedRelation(
      social,
      mist.id,
      frost.id,
      { friendship: 65, trust: 65, intimacy: 40, attraction: 5 },
      { shiftNumber: 4 },
    );

    const responseKind = evaluateRomanticResponse(social, frost, mist, false);
    expect(['gentle_reject', 'direct_reject']).toContain(responseKind);

    const romScene = evaluateAutonomousRomanticScene(social, [frost, mist], 4, new Set(), () => 0.1);
    expect(romScene).not.toBeNull();
    expect(['gentle_reject', 'direct_reject']).toContain(romScene!.responseKind);

    // A amizade NÃO foi destruída pela rejeição, e o cooldown de tentativa foi gravado!
    const afterFrostToMist = getDirectedRelation(romScene!.social, frost.id, mist.id);
    expect(afterFrostToMist.friendship).toBeGreaterThanOrEqual(60);
    expect(afterFrostToMist.rejectedOnceShift).toBe(4);
  });

  it('Teste C, D & F: voluntários autônomos (casal, rivalidade saudável, alta sinergia) travam a vaga e respeitam regras de missão', () => {
    const camp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_eddie', 'agent_ember', 'agent_void', 'agent_zap', 'agent_cygni'],
    });
    const eddie = camp.agents.find((a) => a.id === 'agent_eddie')!;
    const ember = camp.agents.find((a) => a.id === 'agent_ember')!;
    const voidHero = camp.agents.find((a) => a.id === 'agent_void')!;
    const zap = camp.agents.find((a) => a.id === 'agent_zap')!;
    const cygni = camp.agents.find((a) => a.id === 'agent_cygni')!;
    const call = makeOpenCall({ maxSlots: 2 });

    // Teste C (Relacionamento estabelecido): Eddie e Ember namorando -> Ember se voluntaria ao selecionar Eddie!
    let social = updateDirectedRelation(
      camp.social,
      ember.id,
      eddie.id,
      { friendship: 90, trust: 90, intimacy: 88, attraction: 95 },
      { romancePhase: 'committed', shiftNumber: 3 },
    );
    const coupleProps = evaluateMissionVolunteers(
      call,
      [{ agentId: eddie.id, slot: 0 }],
      camp.agents,
      social,
      [],
      camp.facilities,
    );
    const emberProp = coupleProps.find((p) => p.heroId === ember.id);
    expect(emberProp).toBeDefined();
    expect(emberProp!.volunteerReason).toBe('romantic_partner');
    expect(emberProp!.locked).toBe(true);

    const committed = commitAutonomousVolunteerToAssignments(
      [{ agentId: eddie.id, slot: 0 }],
      emberProp!,
      call.maxSlots,
    );
    expect(committed.ok).toBe(true);
    expect(committed.assignments.find((a) => a.agentId === ember.id)?.locked).toBe(true);

    // Respeita limite de vagas: com 2/2 ocupados, canAutoCommit vira false!
    const fullProps = evaluateMissionVolunteers(
      call,
      committed.assignments,
      camp.agents,
      social,
      [],
      camp.facilities,
    );
    for (const p of fullProps) {
      expect(p.canAutoCommit).toBe(false);
    }

    // Teste D (Rivalidade saudável): Void e Zap com rivalidade 65 + respeito 70 -> Zap se oferece para competir!
    social = updateDirectedRelation(
      social,
      zap.id,
      voidHero.id,
      { rivalry: 65, respect: 70, resentment: -50, trust: 55 },
      { shiftNumber: 3 },
    );
    expect(classifyRivalryKind(getDirectedRelation(social, zap.id, voidHero.id))).toBe('healthy');
    const rivalProps = evaluateMissionVolunteers(
      call,
      [{ agentId: voidHero.id, slot: 0 }],
      camp.agents,
      social,
      [],
      camp.facilities,
    );
    const zapProp = rivalProps.find((p) => p.heroId === zap.id);
    expect(zapProp).toBeDefined();
    expect(zapProp!.volunteerReason).toBe('rival_challenge');

    // Teste F (Alta sinergia mesmo com amizade baixa!): Cygni tem sinergia 85 com Eddie e amizade só 25!
    social = updateDirectedRelation(
      camp.social,
      cygni.id,
      eddie.id,
      { synergy: 85, friendship: 25, trust: 60, attraction: 0, rivalry: 0 },
      { shiftNumber: 3 },
    );
    const synProps = evaluateMissionVolunteers(
      call,
      [{ agentId: eddie.id, slot: 0 }],
      [eddie, cygni],
      social,
      [],
      camp.facilities,
    );
    expect(synProps.find((p) => p.heroId === cygni.id)?.volunteerReason).toBe('high_synergy_partner');

    // Herói incapacitado/descansando NÃO pode se voluntariar (regra de validade 7.5)!
    const downedCygni = { ...cygni, availabilityStatus: 'downed' as const, injuryLevel: 2 as const };
    const invalidProps = evaluateMissionVolunteers(
      call,
      [{ agentId: eddie.id, slot: 0 }],
      [eddie, downedCygni],
      social,
      [],
      camp.facilities,
    );
    expect(invalidProps).toHaveLength(0);
  });

  it('Teste E & Teste H: rivalidade hostil bloqueia sinergia positiva, e rivalidade + romance coexistem sem apagar a competição', () => {
    const camp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_void', 'agent_zap', 'agent_eddie', 'agent_ember', 'agent_nick'],
    });
    const voidHero = camp.agents.find((a) => a.id === 'agent_void')!;
    const zap = camp.agents.find((a) => a.id === 'agent_zap')!;
    const eddie = camp.agents.find((a) => a.id === 'agent_eddie')!;
    const ember = camp.agents.find((a) => a.id === 'agent_ember')!;
    const call = makeOpenCall();

    // Teste E: Rivalidade HOSTIL (ressentimento 80, confiança 12) -> SEM sinergia positiva + desconforto no despacho!
    let social = updateDirectedRelation(
      camp.social,
      voidHero.id,
      zap.id,
      { rivalry: 85, resentment: 80, trust: -50 },
      { shiftNumber: 2 },
    );
    expect(classifyRivalryKind(getDirectedRelation(social, voidHero.id, zap.id))).toBe('hostile');

    const synRes = evaluateSynergies(
      [voidHero.id, zap.id],
      call,
      VICA_SYNERGIES,
      { 'agent_void::agent_zap': 50 },
      new Map(camp.agents.map((a) => [a.id, a])),
      social,
    );
    expect(synRes.bonusChance).toBeLessThan(0);
    expect(synRes.activeSynergies.some((s) => s.id.startsWith('hostile_friction'))).toBe(true);

    const dispatchRadio = buildEventReactiveRadioEntry(
      camp.agents,
      { 'agent_void::agent_zap': 50 },
      social,
      5000,
      2,
      { type: 'dispatch', agentIds: [voidHero.id, zap.id], callTitle: call.title, sectorName: 'Centro' },
    );
    expect(dispatchRadio?.kind).toBe('conflict');

    // Teste H: Rivalidade + Romance coexistem (atração 74 + rivalidade 62 + respeito 75)
    social = updateDirectedRelation(
      social,
      ember.id,
      eddie.id,
      { attraction: 74, rivalry: 62, respect: 75, trust: 60, resentment: -50, friendship: 70 },
      { shiftNumber: 3 },
    );
    const relRivalRom = getDirectedRelation(social, ember.id, eddie.id);
    expect(classifyRivalryKind(relRivalRom)).toBe('healthy');
    expect(relRivalRom.attraction).toBeGreaterThanOrEqual(70);

    const intent = planCommunicativeIntent(
      ember,
      eddie,
      relRivalRom,
      interpretHeroSubtext(social, ember, camp.agents, eddie.id),
      undefined,
      [],
      () => 0.1,
    );
    expect(['provoke', 'joke', 'show_interest']).toContain(intent);

    const utt = realizeSocialUtterance({
      speaker: ember,
      target: eddie,
      intent: 'provoke',
      relSpeakerToTarget: relRivalRom,
      subtext: interpretHeroSubtext(social, ember, camp.agents, eddie.id),
      history: [],
      shiftNumber: 3,
    });
    expect(utt.text.length).toBeGreaterThan(15);

    // Break Social gera cena orgânica com estado persistente no intervalo!
    const inter = enterIntermissionAction(camp, () => 0.4);
    expect(inter.social.breakScenes.length).toBeGreaterThan(0);
  });
});
