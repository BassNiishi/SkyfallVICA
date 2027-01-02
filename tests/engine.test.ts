import { describe, expect, it } from 'vitest';
import { VICA_CALLS } from '../src/data/calls';
import { getHeroDialogue } from '../src/data/dialogues';
import { ALL_VICA_HEROES, calculateHeroOvr } from '../src/data/heroes';
import { VICA_SYNERGIES } from '../src/data/synergies';
import {
  computeAffinityMimic,
  getAffinityTier,
  getInjuryAdjustedStats,
  getUnlockedAbilities,
} from '../src/game/calculations/AgentStatsService';
import {
  calculateBaseProbability,
  calculateWeightedCoverage,
  evaluateTeamForCall,
  suggestBestTeamForCall,
} from '../src/game/calculations/CompatibilityCalculator';
import { evaluateSynergies } from '../src/game/calculations/SynergyService';
import { aggregateTeamStats } from '../src/game/calculations/TeamStatAggregator';
import { GAME_CONFIG } from '../src/game/config/gameConfig';
import type { CallInstance } from '../src/game/models/types';
import { getTargetCallsForShift } from '../src/game/systems/CallScheduler';
import {
  advanceCampaignTime,
  applySecretCodeAction,
  createInitialCampaign,
  dispatchTeamToCall,
  enterIntermissionAction,
  getCampaignRecruitableHeroes,
  getRandomRecruitOdds,
  giveBloodToVladAction,
  healAgentAction,
  injectPairTestDialogueAction,
  isSpiderCrisisShift,
  recruitHeroAction,
  recruitRandomHeroAction,
  resolveComplicationChoice,
  resolveSocialSceneAction,
  sendOperatorRadioMessageAction,
  setHeroPairRelationshipAction,
  spendAgentStatPointAction,
  startNextShiftAction,
  talkToHeroAction,
  trainHeroStatLabAction,
  upgradeFacilityAction,
} from '../src/game/systems/CampaignEngine';
import { buildPairConversation } from '../src/game/systems/PairDialogueBuilder';
import {
  advancePairRomance,
  computeRomanceStage,
  evaluateRomanceEligibility,
  getExclusivePartnerId,
} from '../src/game/systems/RomanceService';
import { computeFacilityBonuses } from '../src/game/systems/FacilityService';
import { evaluateComplicationOption } from '../src/game/systems/ComplicationResolver';
import { resolveMissionProbability } from '../src/game/systems/ProbabilityResolver';
import {
  getPairAffinity,
  getXpNeededForLevel,
  grantAgentExperience,
} from '../src/game/systems/ProgressionService';
import {
  applyCallReactionsToAgents,
  getLoyaltyTier,
} from '../src/game/systems/SatisfactionService';

function makeTestCall(overrides: Partial<CallInstance> = {}): CallInstance {
  return {
    id: 'test_call',
    code: 'TST-01',
    title: 'Ocorrência de Teste',
    description: 'Teste unitário',
    category: 'crime',
    tags: [],
    sector: { name: 'Setor Teste', x: 50, y: 50 },
    requirements: { combat: 4, vigor: 3, agility: 2, charisma: 1, intellect: 3 },
    maxSlots: 3,
    deadlineSec: 60,
    travelSec: 8,
    workSec: 12,
    risk: 'normal',
    rewards: { credits: 120, xp: 90, reputation: 5 },
    spawnAtSec: 0,
    status: 'open',
    spawnedAtMs: 0,
    expiresAtMs: 60_000,
    activeDispatchId: null,
    ...overrides,
  };
}

describe('Motor de Regras VICA — Atributos, Agregação e Cobertura', () => {
  it('agrega corretamente um único agente e soma atributos acima de 10 (até teto 20)', () => {
    const single = aggregateTeamStats([
      { combat: 7, vigor: 2, agility: 3, charisma: 1, intellect: 4 },
    ]);
    expect(single).toEqual({ combat: 7, vigor: 2, agility: 3, charisma: 1, intellect: 4 });

    const pair = aggregateTeamStats([
      { combat: 7, vigor: 6, agility: 8, charisma: 5, intellect: 6 },
      { combat: 6, vigor: 5, agility: 7, charisma: 4, intellect: 6 },
    ]);
    expect(pair).toEqual({ combat: 13, vigor: 11, agility: 15, charisma: 9, intellect: 12 });

    const capped = aggregateTeamStats([
      { combat: 15, vigor: 15, agility: 15, charisma: 15, intellect: 15 },
      { combat: 12, vigor: 12, agility: 12, charisma: 12, intellect: 12 },
    ]);
    expect(capped).toEqual({ combat: 20, vigor: 20, agility: 20, charisma: 20, intellect: 20 });
  });

  it('reduz cada atributo em 1 por ferimento, nunca abaixo de 1', () => {
    const campaign = createInitialCampaign(1000);
    const sofia = {
      ...campaign.agents.find((a) => a.id === 'agent_sofia')!,
      stats: { combat: 5, vigor: 4, agility: 5, charisma: 1, intellect: 3 },
      injuryLevel: 1 as const,
    };

    const adjusted = getInjuryAdjustedStats(sofia);
    expect(adjusted).toEqual({ combat: 4, vigor: 3, agility: 4, charisma: 1, intellect: 2 });

    const severelyInjured = { ...sofia, injuryLevel: 2 as const };
    const adjusted2 = getInjuryAdjustedStats(severelyInjured);
    expect(adjusted2.charisma).toBe(1);
    expect(adjusted2.combat).toBe(3);
  });

  it('calcula cobertura zero, parcial, total e requisitos zerados sem divisão por zero', () => {
    const req = { combat: 6, vigor: 4, agility: 2, charisma: 1, intellect: 3 };

    expect(
      calculateWeightedCoverage(
        { combat: 0, vigor: 0, agility: 0, charisma: 0, intellect: 0 },
        req,
      ),
    ).toBe(0);

    expect(
      calculateWeightedCoverage(
        { combat: 6, vigor: 2, agility: 2, charisma: 1, intellect: 3 },
        req,
      ),
    ).toBeCloseTo(14 / 16, 5);

    expect(
      calculateWeightedCoverage(
        { combat: 10, vigor: 10, agility: 10, charisma: 10, intellect: 10 },
        req,
      ),
    ).toBe(1);

    expect(
      calculateWeightedCoverage(
        { combat: 3, vigor: 3, agility: 3, charisma: 3, intellect: 3 },
        { combat: 0, vigor: 0, agility: 0, charisma: 0, intellect: 0 },
      ),
    ).toBe(1);
  });

  it('mantém probabilidade entre 0 e 1 e monotonicamente crescente com a cobertura', () => {
    const model = GAME_CONFIG.probability.defaultModel;
    let prev = -1;
    for (let cov = 0; cov <= 1.001; cov += 0.1) {
      const p = calculateBaseProbability(cov, model);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThanOrEqual(1);
      expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
    }
  });
});

describe('Progressão Procedural a partir do Nível 0, Habilidades (1/3/5/10) e Afinidade Universal', () => {
  it('inicia heróis no Nível 0 SEM habilidades e desbloqueia nos níveis 1, 3, 5 e 10 com XP cadenciado', () => {
    const campaign = createInitialCampaign(1000);
    const eddie = campaign.agents.find((a) => a.id === 'agent_eddie')!;
    const cygni = campaign.agents.find((a) => a.id === 'agent_cygni')!;

    for (const hero of ALL_VICA_HEROES) {
      expect(hero.abilities.map((a) => a.unlockLevel)).toEqual(
        hero.id === 'agent_wildcard' ? [0, 3, 5, 10] : [1, 3, 5, 10],
      );
    }

    expect(cygni.baseStats).toEqual({ combat: 1, vigor: 3, agility: 1, charisma: 1, intellect: 4 });
    expect(eddie.baseStats).toEqual({ combat: 2, vigor: 1, agility: 3, charisma: 2, intellect: 1 });
    expect(eddie.level).toBe(0);
    expect(getUnlockedAbilities(eddie)).toHaveLength(0);

    expect(getXpNeededForLevel(0)).toBe(200);
    const xpRes = grantAgentExperience(eddie, getXpNeededForLevel(0));
    expect(xpRes.leveledUp).toBe(true);
    expect(xpRes.newLevel).toBe(1);
    expect(xpRes.updatedAgent.unspentStatPoints).toBe(1);
    expect(xpRes.unlockedAbilities).toHaveLength(1);
    expect(getUnlockedAbilities(xpRes.updatedAgent)[0].id).toBe('eddie_drop_frequencia');

    const call = makeTestCall({ category: 'crime', travelSec: 20 });
    const evalLv0 = evaluateTeamForCall(call, [{ agentId: 'agent_eddie', slot: 0 }], campaign.agents, VICA_SYNERGIES, 0);
    const upgraded = campaign.agents.map((a) => (a.id === 'agent_eddie' ? xpRes.updatedAgent : a));
    const evalLv1 = evaluateTeamForCall(call, [{ agentId: 'agent_eddie', slot: 0 }], upgraded, VICA_SYNERGIES, 0);
    expect(evalLv1.travelDurationMs).toBeLessThan(evalLv0.travelDurationMs);
  });

  it('exige afinidade mínima (35+) para sinergias, aplica OU taxa (+8% inicial) OU atributos (+1 inicial, máx +3) sem misturar', () => {
    const call = makeTestCall();
    // Abaixo de 35 de afinidade: sinergia ainda bloqueada (precisam se conhecer primeiro!)
    const locked = evaluateSynergies(
      ['agent_eddie', 'agent_trevor'],
      call,
      VICA_SYNERGIES,
      { 'agent_eddie::agent_trevor': 20 },
    );
    expect(locked.activeSynergies).toHaveLength(0);

    // Em 35+ (Nv.1): Dinastia Blake (modo 'chance') ativa 1x com +8% e 0 atributos
    const res = evaluateSynergies(
      ['agent_eddie', 'agent_trevor', 'agent_eddie'],
      call,
      VICA_SYNERGIES,
      { 'agent_eddie::agent_trevor': 35 },
    );
    expect(res.activeSynergies.filter((s) => s.id === 'syn_irmaos_blake')).toHaveLength(1);
    expect(res.bonusChance).toBeCloseTo(0.08, 5);
    expect(Object.values(res.statBonuses).reduce((a, b) => a + b, 0)).toBe(0);

    // Sinergia de 'stats' (Dupla Analítica): Nv.1 dá +1 atributo e 0% chance; Nv.3 dá no MÁXIMO +3 atributos e 0% chance
    const statsLv1 = evaluateSynergies(
      ['agent_trevor', 'agent_cygni'],
      call,
      VICA_SYNERGIES,
      { 'agent_cygni::agent_trevor': 35 },
    );
    expect(statsLv1.bonusChance).toBe(0);
    expect(Object.values(statsLv1.statBonuses).reduce((a, b) => a + b, 0)).toBe(1);

    const statsLv3 = evaluateSynergies(
      ['agent_trevor', 'agent_cygni'],
      call,
      VICA_SYNERGIES,
      { 'agent_cygni::agent_trevor': 100 },
    );
    expect(statsLv3.bonusChance).toBe(0);
    expect(Object.values(statsLv3.statBonuses).reduce((a, b) => a + b, 0)).toBe(3);

    // Sinergia universal entre qualquer par com 40+ de afinidade
    const sup = createInitialCampaign(1000, [call], { mode: 'supernovas' });
    const pairKey = 'agent_onfire::agent_void';
    const evalCombo = evaluateTeamForCall(
      call,
      [
        { agentId: 'agent_onfire', slot: 0 },
        { agentId: 'agent_void', slot: 1 },
      ],
      sup.agents,
      VICA_SYNERGIES,
      0,
      sup.facilities,
      { [pairKey]: 40 },
    );
    expect(evalCombo.activeSynergies.some((s) => s.isAffinityCombo)).toBe(true);
  });

  it('gera afinidade universal entre colegas reais, NUNCA gera afinidade com Touchdown ausente, e diálogos respeitam a equipe', () => {
    let sup = createInitialCampaign(1000, [makeTestCall({ id: 'c1', travelSec: 2, workSec: 3 })], {
      mode: 'supernovas',
    });
    expect(sup.agents.some((a) => a.id === 'agent_nick')).toBe(false);
    expect(Object.keys(sup.pairAffinities).some((k) => k.includes('agent_nick'))).toBe(false);

    const samDialogue = getHeroDialogue('agent_onfire', 'On Fire', sup.agents, 1);
    const pairOpt = samDialogue.options.find((o) => o.partnerAgentId)!;
    expect(pairOpt.partnerAgentId).not.toBe('agent_nick');
    expect(sup.agents.some((a) => a.id === pairOpt.partnerAgentId)).toBe(true);

    const d = dispatchTeamToCall(sup, 'c1', [
      { agentId: 'agent_tyler', slot: 0 },
      { agentId: 'agent_onfire', slot: 1 },
    ]);
    sup = advanceCampaignTime(d.state, 8000, { calls: [], randomFn: () => 0.01 });
    expect(getPairAffinity(sup.pairAffinities, 'agent_tyler', 'agent_onfire')).toBeGreaterThanOrEqual(
      6,
    );
    expect(Object.keys(sup.pairAffinities).some((k) => k.includes('agent_nick'))).toBe(false);

    const sky = createInitialCampaign(1000);
    const nick = sky.agents.find((a) => a.id === 'agent_nick')!;
    const sofia = sky.agents.find((a) => a.id === 'agent_sofia')!;
    const nickT2 = { ...nick, affinity: { ...nick.affinity, agent_sofia: 55 } };
    const tier2 = computeAffinityMimic(nickT2, [sofia], makeTestCall())!;
    expect(tier2.tier.level).toBe(2);
    expect(tier2.copiedStyleLabel).toContain('Espectral');
    expect(getAffinityTier(80).name).toBe('Irmão de Campo');
  });

  it('turnos escalam ocorrências conforme tabela oficial (6->12+), Spider Crisis no Turno 18 e missões multi-parte', () => {
    const state = createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' });
    expect(state.shiftNumber).toBe(1);
    expect(state.shiftTotalCalls).toBe(6);

    expect(getTargetCallsForShift(1)).toBe(6);
    expect(getTargetCallsForShift(3)).toBe(6);
    expect(getTargetCallsForShift(4)).toBe(7);
    expect(getTargetCallsForShift(6)).toBe(7);
    expect(getTargetCallsForShift(7)).toBe(8);
    expect(getTargetCallsForShift(10)).toBe(8);
    expect(getTargetCallsForShift(11)).toBe(9);
    expect(getTargetCallsForShift(14)).toBe(9);
    expect(getTargetCallsForShift(15)).toBe(10);
    expect(getTargetCallsForShift(18)).toBe(10);
    expect(getTargetCallsForShift(19)).toBe(11);
    expect(getTargetCallsForShift(20)).toBe(12);
    expect(getTargetCallsForShift(22)).toBe(13);
    expect(getTargetCallsForShift(24)).toBe(14);

    const m002 = { ...VICA_CALLS.find((c) => c.id === 'call_m002')!, spawnAtSec: 0, travelSec: 2, workSec: 3 };
    let chainState = createInitialCampaign(1000, [m002], { mode: 'skyfall' });
    const dOk = dispatchTeamToCall(chainState, 'call_m002', [
      { agentId: 'agent_eddie', slot: 0 },
      { agentId: 'agent_cygni', slot: 1 },
    ]);
    chainState = advanceCampaignTime(dOk.state, 8000, { calls: VICA_CALLS, randomFn: () => 0.01 });
    expect(chainState.currentShiftCallDefs.some((c) => c.id === 'call_m002_p2')).toBe(true);
    expect(chainState.shiftTotalCalls).toBe(2);

    let failState = { ...createInitialCampaign(1000, [m002], { mode: 'skyfall' }), rngAssistanceEnabled: false };
    const dFail = dispatchTeamToCall(failState, 'call_m002', [{ agentId: 'agent_eddie', slot: 0 }]);
    failState = advanceCampaignTime(dFail.state, 8000, { calls: VICA_CALLS, randomFn: () => 0.999 });
    expect(failState.scheduledNextShiftCalls.some((s) => s.callId === 'call_m002_fail')).toBe(true);

    const preSpider = enterIntermissionAction({ ...state, shiftNumber: 17 });
    const spiderShift = startNextShiftAction(preSpider, VICA_CALLS);
    expect(spiderShift.shiftNumber).toBe(18);
    expect(isSpiderCrisisShift(spiderShift)).toBe(true);
    expect(spiderShift.currentShiftCallDefs.every((c) => c.isSpiderCrisis)).toBe(true);
  });
});

describe('Fases Dia/Turno vs Entre Turnos — Instalações de Bônus Único, Limite por Turno e Recrutamento', () => {
  it('bloqueia gestão durante o turno, aplica limite de heróis por turno e desbloqueia Expansão de Efetivo só após Turno 6', () => {
    let state = createInitialCampaign(1000, [
      makeTestCall({ id: 'c1', travelSec: 2, workSec: 3, rewards: { credits: 100, xp: 100, reputation: 5 } }),
      makeTestCall({ id: 'c2', travelSec: 2, workSec: 3 }),
    ]);
    state = { ...state, credits: 7000 };

    expect(state.dayPhase).toBe('shift');
    expect(upgradeFacilityAction(state, 'training_center').ok).toBe(false);
    expect(recruitHeroAction(state, 'agent_frostbite').ok).toBe(false);

    state = enterIntermissionAction(state);
    expect(upgradeFacilityAction(state, 'roster_expansion').ok).toBe(false);

    const satBefore = state.agents.find((a) => a.id === 'agent_eddie')!.satisfaction;
    const chatRes = talkToHeroAction(state, 'agent_eddie', 'agent_eddie_opt_empathy');
    expect(chatRes.ok).toBe(true);
    expect(chatRes.state.agents.find((a) => a.id === 'agent_eddie')!.satisfaction).toBeGreaterThan(
      satBefore,
    );

    const upTc = upgradeFacilityAction(chatRes.state, 'training_center');
    expect(upTc.ok).toBe(true);
    const upFin = upgradeFacilityAction(upTc.state, 'finance_office');
    expect(upFin.ok).toBe(true);

    // Na Skyfall, Frostbite NÃO está na loja — apenas os 6 reforços exclusivos da Skyfall!
    expect(getCampaignRecruitableHeroes(upFin.state).map((h) => h.id)).toEqual([
      'agent_hai',
      'agent_ember',
      'agent_vector',
      'agent_crow',
      'agent_reaver',
      'agent_yuriko',
    ]);
    expect(recruitHeroAction(upFin.state, 'agent_frostbite').ok).toBe(false);
    // Hai já está liberado desde o começo; Ember só após Turno 2!
    expect(recruitHeroAction(upFin.state, 'agent_ember').ok).toBe(false);
    expect(recruitHeroAction(upFin.state, 'agent_hai').ok).toBe(true);

    // Após derrotar Boss Yuriko na Skyfall, Yatagarasu escala sua Soma (OVR) para +1 acima da média da equipe!
    const avgSkyOvr = Math.round(
      upFin.state.agents.reduce((acc, a) => acc + calculateHeroOvr(a.stats), 0) /
        upFin.state.agents.length,
    );
    const skyWithYurikoUnlocked = {
      ...upFin.state,
      defeatedBossIds: ['boss_yuriko', 'boss_reaver'],
    };
    const recYuriko = recruitHeroAction(skyWithYurikoUnlocked, 'agent_yuriko');
    expect(recYuriko.ok).toBe(true);
    const hiredYuriko = recYuriko.state.agents.find((a) => a.id === 'agent_yuriko')!;
    expect(calculateHeroOvr(hiredYuriko.stats)).toBe(avgSkyOvr + 1);
    expect(recYuriko.state.agents).toHaveLength(6);

    // Reaver escala sua Soma (OVR) para +2 acima da média da equipe atual!
    const avgBeforeReaver = Math.round(
      recYuriko.state.agents.reduce((acc, a) => acc + calculateHeroOvr(a.stats), 0) /
        recYuriko.state.agents.length,
    );
    const recReaver = recruitHeroAction(recYuriko.state, 'agent_reaver');
    expect(recReaver.ok).toBe(true);
    const hiredReaver = recReaver.state.agents.find((a) => a.id === 'agent_reaver')!;
    expect(calculateHeroOvr(hiredReaver.stats)).toBe(avgBeforeReaver + 2);

    const inShift = {
      ...recYuriko.state,
      dayPhase: 'shift' as const,
      deployedHeroIdsThisShift: [
        'agent_nick',
        'agent_eddie',
        'agent_sofia',
        'agent_trevor',
        'agent_cygni',
      ],
    };
    const blockedReserve = dispatchTeamToCall(inShift, 'c1', [{ agentId: 'agent_yuriko', slot: 0 }]);
    expect(blockedReserve.dispatch).toBeNull();
    expect(blockedReserve.errors[0]).toContain('não foi selecionado na escala');

    const blocked6th = dispatchTeamToCall(
      { ...inShift, activeShiftHeroIds: [] },
      'c1',
      [{ agentId: 'agent_yuriko', slot: 0 }],
    );
    expect(blocked6th.dispatch).toBeNull();
    expect(blocked6th.errors[0]).toContain('Limite de efetivo');

    const afterShift6 = enterIntermissionAction({ ...recYuriko.state, shiftNumber: 6, credits: 5000 });
    const upExp = upgradeFacilityAction(afterShift6, 'roster_expansion');
    expect(upExp.ok).toBe(true);
    expect(upExp.state.facilities.roster_expansion).toBe(1);

    const testShift = { ...upFin.state, dayPhase: 'shift' as const };
    const creditsBefore = testShift.credits;
    const d = dispatchTeamToCall(testShift, 'c1', [{ agentId: 'agent_eddie', slot: 0 }]);
    const after = advanceCampaignTime(d.state, 8000, { calls: [], randomFn: () => 0.01 });
    expect(after.credits).toBe(creditsBefore + 106);
    expect(after.reports[0].agentEntries[0].xpGained).toBe(106);
  });

  it('aplica regras de recrutamento por campanha (Supernovas, Os Piores, Aleatória por raridade OVR) e novos stats Nv.0', () => {
    const skyfall = createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' });
    expect(skyfall.agents.map((a) => a.codename)).toEqual([
      'Touchdown',
      'Playlist',
      'Shinigami Girl',
      'General',
      'Cygni',
    ]);

    // Supernovas: Frostbite (após T1), Kael (após T2), Ruptura (calmar no HR), Mist Shot (Artemis) & Zap (após Nexus A.I), Singularidade (após Conde Vlad)
    let supernovas = enterIntermissionAction({
      ...createInitialCampaign(1000, VICA_CALLS, { mode: 'supernovas' }),
      credits: 12000,
    });
    expect(supernovas.agents).toHaveLength(6);
    expect(supernovas.intermissionTutorialSeen).toBe(false);
    expect(getCampaignRecruitableHeroes(supernovas).map((h) => h.id)).toEqual([
      'agent_frostbite',
      'agent_kael',
      'agent_wildcard',
      'agent_spectra',
      'agent_ruptura',
      'agent_mistshot',
      'agent_zap',
      'agent_singularidade',
    ]);
    // Frostbite já está liberado logo após o Turno 1!
    expect(recruitHeroAction(supernovas, 'agent_frostbite').ok).toBe(true);
    expect(recruitHeroAction(supernovas, 'agent_kael').ok).toBe(false);
    expect(recruitHeroAction({ ...supernovas, shiftNumber: 2 }, 'agent_kael').ok).toBe(true);
    expect(recruitHeroAction(supernovas, 'agent_ruptura').ok).toBe(false);
    expect(recruitHeroAction({ ...supernovas, rupturaUnlocked: true }, 'agent_ruptura').ok).toBe(true);
    expect(recruitHeroAction(supernovas, 'agent_mistshot').ok).toBe(false);
    expect(recruitHeroAction(supernovas, 'agent_zap').ok).toBe(false);
    expect(recruitHeroAction(supernovas, 'agent_singularidade').ok).toBe(false);

    // Derrotar Video Gamer NÃO libera mais Mist Shot nem Zap; agora exigem Nexus A.I!
    supernovas = { ...supernovas, defeatedBossIds: ['boss_videogamer'] };
    expect(recruitHeroAction(supernovas, 'agent_mistshot').ok).toBe(false);
    expect(recruitHeroAction(supernovas, 'agent_zap').ok).toBe(false);

    supernovas = { ...supernovas, defeatedBossIds: ['boss_nexus'] };
    expect(recruitHeroAction(supernovas, 'agent_mistshot').ok).toBe(true);
    expect(recruitHeroAction(supernovas, 'agent_zap').ok).toBe(true);
    expect(recruitHeroAction(supernovas, 'agent_singularidade').ok).toBe(false);

    supernovas = { ...supernovas, defeatedBossIds: ['boss_nexus', 'boss_conde_vlad'] };
    expect(recruitHeroAction(supernovas, 'agent_singularidade').ok).toBe(true);

    // Os Piores: 5 reforços exclusivos (Cornélio, Espremedor, Remix T2, E.R.V.A.S. T4, Foco Total T5)
    let piores = createInitialCampaign(1000, VICA_CALLS, { mode: 'os_piores' });
    expect(piores.agents).toHaveLength(5);
    expect(getCampaignRecruitableHeroes(piores).map((h) => h.id)).toEqual([
      'agent_cornelio',
      'agent_espremedor',
      'agent_remix',
      'agent_ervas',
      'agent_focototal',
    ]);
    const pioresInter = enterIntermissionAction({ ...piores, credits: 5000 });
    expect(recruitHeroAction(pioresInter, 'agent_cornelio').ok).toBe(true);
    expect(recruitHeroAction(pioresInter, 'agent_ervas').ok).toBe(false);
    expect(recruitHeroAction({ ...pioresInter, shiftNumber: 4 }, 'agent_ervas').ok).toBe(true);

    const zumbi = piores.agents.find((a) => a.id === 'agent_zumbi')!;
    expect(zumbi.stats).toEqual({ combat: 1, vigor: 1, agility: 0, charisma: 0, intellect: 0 });
    const zumbiUp = grantAgentExperience(zumbi, getXpNeededForLevel(0), () => 0.99);
    expect(zumbiUp.leveledUp).toBe(true);
    expect(zumbiUp.randomStatsGained).toEqual(['intellect']);

    piores = enterIntermissionAction(piores);
    const vladBefore = piores.agents.find((a) => a.id === 'agent_vladimpala')!;
    const bloodRes = giveBloodToVladAction(piores, 'agent_vladimpala');
    expect(bloodRes.ok).toBe(true);
    expect(bloodRes.state.agents.find((a) => a.id === 'agent_vladimpala')!.isSoberForShift).toBe(true);
    expect(bloodRes.state.agents.find((a) => a.id === 'agent_vladimpala')!.satisfaction).toBe(
      vladBefore.satisfaction - 8,
    );

    // Campanha Aleatória: recrutamento aleatório por raridade OVR (4 tiers somando 100%)
    const randCamp = enterIntermissionAction({
      ...createInitialCampaign(1000, VICA_CALLS, { mode: 'random', randomFn: () => 0.4 }),
      credits: 3000,
    });
    const odds = getRandomRecruitOdds(randCamp);
    expect(odds).toHaveLength(4);
    const sumPct = odds.reduce((acc, o) => acc + o.normalizedChancePct, 0);
    expect(sumPct).toBeCloseTo(100, 0);

    const pull = recruitRandomHeroAction(randCamp, () => 0.1);
    expect(pull.ok).toBe(true);
    expect(pull.recruitedAgent).toBeDefined();
    expect(pull.state.agents).toHaveLength(6);
  });

  it('cura ferimentos gratuitamente na Ala Médica no Entre Turnos', () => {
    const callFail = makeTestCall({ id: 'c_f', travelSec: 2, workSec: 3, risk: 'high' });
    let state = createInitialCampaign(1000, [callFail]);
    state = {
      ...state,
      rngAssistanceEnabled: false,
      credits: 1500,
      agents: state.agents.map((a) => (a.id === 'agent_sofia' ? { ...a, level: 1 } : a)),
    };

    const d = dispatchTeamToCall(state, 'c_f', [
      { agentId: 'agent_sofia', slot: 0 },
      { agentId: 'agent_eddie', slot: 1 },
    ]);
    state = advanceCampaignTime(d.state, 8_000, { calls: [], randomFn: () => 0.999 });

    expect(state.agents.find((a) => a.id === 'agent_sofia')!.injuryLevel).toBe(0);
    expect(state.agents.find((a) => a.id === 'agent_eddie')!.injuryLevel).toBe(1);

    state = enterIntermissionAction(state);
    const withMed = upgradeFacilityAction(state, 'medbay').state;
    const creditsAfterBuild = withMed.credits;
    const healed = healAgentAction(withMed, 'agent_eddie');

    expect(healed.agents.find((a) => a.id === 'agent_eddie')!.injuryLevel).toBe(0);
    expect(healed.credits).toBe(creditsAfterBuild);
  });
});

describe('Mecânica de Satisfação & Lealdade — Auto-Oferecimento, Recusa e Insubordinação', () => {
  it('herói Leal (>=75) se auto-oferece para ocorrência compatível e recebe +1 no melhor atributo', () => {
    const state = createInitialCampaign(1000, []);
    const disasterCall = makeTestCall({ id: 'c_dis', category: 'disaster' });
    const loyalAgents = state.agents.map((a) =>
      a.id === 'agent_eddie' ? { ...a, satisfaction: 82 } : a,
    );

    const reacted = applyCallReactionsToAgents(loyalAgents, disasterCall);
    const eddie = reacted.find((a) => a.id === 'agent_eddie')!;
    expect(getLoyaltyTier(eddie.satisfaction)).toBe('loyal');
    expect(eddie.volunteeredCallId).toBe('c_dis');

    const evalRes = evaluateTeamForCall(
      disasterCall,
      [{ agentId: 'agent_eddie', slot: 0 }],
      reacted,
      VICA_SYNERGIES,
      0,
    );
    expect(evalRes.volunteeringAgentIds).toContain('agent_eddie');
    // Base agility 3 + 1 por voluntariado = 4
    expect(evalRes.individualEffectiveStats.agent_eddie.agility).toBe(4);
    expect(evalRes.satisfactionBonusChance).toBeCloseTo(GAME_CONFIG.satisfaction.loyalChanceBonus, 5);
  });

  it('herói Insubordinado (<20) recusa despacho solo, mas coopera se liderado por General no Slot 1 ou Touchdown (Afinidade 50+)', () => {
    const crimeCall = makeTestCall({ id: 'c_crm', category: 'crime', risk: 'normal' });
    let state = createInitialCampaign(1000, []);

    const agentsWithRebel = state.agents.map((a) =>
      a.id === 'agent_eddie' ? { ...a, satisfaction: 12 } : a,
    );
    const reacted = applyCallReactionsToAgents(agentsWithRebel, crimeCall);
    const eddie = reacted.find((a) => a.id === 'agent_eddie')!;

    expect(getLoyaltyTier(eddie.satisfaction)).toBe('insubordinate');
    expect(eddie.refusedCallIds).toContain('c_crm');

    state = { ...state, calls: [crimeCall], agents: reacted };

    const solo = dispatchTeamToCall(state, 'c_crm', [{ agentId: 'agent_eddie', slot: 0 }]);
    expect(solo.dispatch).toBeNull();
    expect(solo.errors[0]).toContain('RECUSOU');

    const withGeneral = dispatchTeamToCall(state, 'c_crm', [
      { agentId: 'agent_trevor', slot: 0 },
      { agentId: 'agent_eddie', slot: 1 },
    ]);
    expect(withGeneral.dispatch).not.toBeNull();
    expect(withGeneral.errors).toHaveLength(0);
  });

  it('construir Área de Lazer no Entre Turnos eleva satisfação ao encerrar o turno', () => {
    let state = createInitialCampaign(1000);
    state = enterIntermissionAction({
      ...state,
      credits: 1000,
      agents: state.agents.map((a) => ({ ...a, satisfaction: 35 })),
    });

    const upLounge = upgradeFacilityAction(state, 'lounge');
    expect(upLounge.ok).toBe(true);
    expect(upLounge.state.facilities.lounge).toBe(1);

    const satBeforeShiftEnd = upLounge.state.agents[0].satisfaction;
    const nextIntermission = enterIntermissionAction({
      ...upLounge.state,
      dayPhase: 'shift',
    });
    expect(nextIntermission.agents[0].satisfaction).toBe(satBeforeShiftEnd + 7);
  });
});

describe('Assistência de RNG, Complicações, Tempo e Regras de Despacho', () => {
  it('consome 3 sucessos automáticos acima de 76%, reativa após falha >76%, eleva 1%-14% para 15% e desliga no Ato Final', () => {
    let rngState = { autoWinsRemaining: 3 };

    for (let i = 0; i < 3; i++) {
      const res = resolveMissionProbability(0.8, rngState, {
        assistanceEnabled: true,
        isFinalAct: false,
        randomFn: () => 0.99,
      });
      expect(res.success).toBe(true);
      expect(res.usedAutoWin).toBe(true);
      rngState = res.nextRngState;
    }
    expect(rngState.autoWinsRemaining).toBe(0);

    const realFail = resolveMissionProbability(0.8, rngState, {
      assistanceEnabled: true,
      isFinalAct: false,
      randomFn: () => 0.95,
    });
    expect(realFail.success).toBe(false);
    expect(realFail.nextRngState.autoWinsRemaining).toBe(3);

    const lowFloor = resolveMissionProbability(0.05, rngState, {
      assistanceEnabled: true,
      isFinalAct: false,
      randomFn: () => 0.14,
    });
    expect(lowFloor.effectiveChance).toBe(0.15);
    expect(lowFloor.success).toBe(true);

    const finalMode = resolveMissionProbability(0.8, { autoWinsRemaining: 3 }, {
      assistanceEnabled: true,
      isFinalAct: true,
      randomFn: () => 0.95,
    });
    expect(finalMode.success).toBe(false);
    expect(finalMode.usedAutoWin).toBe(false);
  });

  it('impede despacho simultâneo do mesmo agente e despacho de agente incapacitado', () => {
    const call1 = makeTestCall({ id: 'c1' });
    const call2 = makeTestCall({ id: 'c2' });
    const state = createInitialCampaign(1000, [call1, call2]);

    const d1 = dispatchTeamToCall(state, 'c1', [{ agentId: 'agent_eddie', slot: 0 }]);
    expect(d1.errors).toHaveLength(0);

    const d2 = dispatchTeamToCall(d1.state, 'c2', [{ agentId: 'agent_eddie', slot: 0 }]);
    expect(d2.errors.length).toBeGreaterThan(0);

    const withDowned = {
      ...state,
      agents: state.agents.map((a) =>
        a.id === 'agent_trevor'
          ? { ...a, injuryLevel: 2 as const, availabilityStatus: 'downed' as const }
          : a,
      ),
    };
    const d3 = dispatchTeamToCall(withDowned, 'c1', [{ agentId: 'agent_trevor', slot: 0 }]);
    expect(d3.errors.length).toBeGreaterThan(0);
  });

  it('distingue ocorrência expirada (missed) de ocorrência fracassada (failed)', () => {
    const callExp = makeTestCall({ id: 'c_exp', deadlineSec: 10 });
    const callFail = makeTestCall({ id: 'c_fail', deadlineSec: 60, travelSec: 2, workSec: 3 });

    let state = createInitialCampaign(1000, [callExp, callFail]);
    state = { ...state, rngAssistanceEnabled: false };

    const d = dispatchTeamToCall(state, 'c_fail', [{ agentId: 'agent_eddie', slot: 0 }]);
    state = advanceCampaignTime(d.state, 12_000, {
      calls: [],
      randomFn: () => 0.999,
    });

    expect(state.calls.find((c) => c.id === 'c_exp')!.status).toBe('missed');
    expect(state.calls.find((c) => c.id === 'c_fail')!.status).toBe('failed');
    expect(state.statsSummary.missed).toBe(1);
    expect(state.statsSummary.failed).toBe(1);
  });

  it('usa teste binário >= threshold em complicações e permite bypass especial de herói', () => {
    const callWithComp = {
      ...VICA_CALLS.find((c) => c.id === 'call_m004')!,
      spawnAtSec: 0,
    };
    let state = createInitialCampaign(1000, [callWithComp]);

    const d = dispatchTeamToCall(state, 'call_m004', [
      { agentId: 'agent_eddie', slot: 0 },
      { agentId: 'agent_nick', slot: 1 },
    ]);
    expect(d.dispatch).not.toBeNull();

    const optAcalmar = callWithComp.complication!.options.find((o) => o.id === 'opt_acalmar_jovem')!;
    const check = evaluateComplicationOption(optAcalmar, d.dispatch!);
    expect(check.passed).toBe(d.dispatch!.teamStatsSnapshot.charisma >= 6);

    const triggerMs = d.dispatch!.travelDurationMs + Math.round(d.dispatch!.workDurationMs * 0.6);
    state = advanceCampaignTime(d.state, triggerMs, { calls: [] });
    expect(state.calls.find((c) => c.id === 'call_m004')!.status).toBe('awaiting_complication');

    const afterChoice = resolveComplicationChoice(state, 'call_m004', 'opt_playlist_bypass');
    expect(afterChoice.calls.find((c) => c.id === 'call_m004')!.status).toBe('working');
    expect(afterChoice.dispatches[0].complicationOutcome?.passed).toBe(true);
  });

  it('não concede XP duas vezes e respeita descanso individual em conclusões simultâneas', () => {
    const c1 = makeTestCall({ id: 'c1', travelSec: 2, workSec: 4, risk: 'low' });
    const c2 = makeTestCall({ id: 'c2', travelSec: 2, workSec: 4, risk: 'critical' });
    let state = createInitialCampaign(1000, [c1, c2]);

    const d1 = dispatchTeamToCall(state, 'c1', [{ agentId: 'agent_sofia', slot: 0 }]);
    const d2 = dispatchTeamToCall(d1.state, 'c2', [{ agentId: 'agent_trevor', slot: 0 }]);

    state = advanceCampaignTime(d2.state, 8000, { calls: [], randomFn: () => 0.01 });
    const sofiaXp1 = state.agents.find((a) => a.id === 'agent_sofia')!.experience;
    const sofiaLevel1 = state.agents.find((a) => a.id === 'agent_sofia')!.level;

    state = advanceCampaignTime(state, 16_000, { calls: [], randomFn: () => 0.01 });
    const sofia = state.agents.find((a) => a.id === 'agent_sofia')!;
    const trevor = state.agents.find((a) => a.id === 'agent_trevor')!;

    expect(sofia.experience).toBe(sofiaXp1);
    expect(sofia.level).toBe(sofiaLevel1);
    expect(sofia.availabilityStatus).toBe('available');
    expect(trevor.availabilityStatus).toBe('resting');

    state = advanceCampaignTime(state, 20_000, { calls: [] });
    expect(state.agents.find((a) => a.id === 'agent_trevor')!.availabilityStatus).toBe('available');
  });

  it('distribui ponto de atributo ganho por XP no Entre Turnos e sugere equipe válida', () => {
    const campaign = createInitialCampaign(1000);
    const eddie = campaign.agents.find((a) => a.id === 'agent_eddie')!;
    const xpRes = grantAgentExperience(eddie, getXpNeededForLevel(0));
    expect(xpRes.leveledUp).toBe(true);
    expect(xpRes.updatedAgent.unspentStatPoints).toBe(1);

    const stateWithPoint = enterIntermissionAction({
      ...campaign,
      agents: campaign.agents.map((a) => (a.id === 'agent_eddie' ? xpRes.updatedAgent : a)),
    });
    const spent = spendAgentStatPointAction(stateWithPoint, 'agent_eddie', 'combat');
    expect(spent.agents.find((a) => a.id === 'agent_eddie')!.stats.combat).toBe(
      eddie.stats.combat + 1,
    );

    const suggestion = suggestBestTeamForCall(
      campaign.calls[0],
      campaign.agents,
      VICA_SYNERGIES,
      campaign.clockMs,
      campaign.facilities,
    );
    expect(suggestion).not.toBeNull();
    expect(suggestion!.evaluation.valid).toBe(true);
  });

  it('valida os 35 heróis oficiais (incluindo Ruptura, Singularidade, Wildcard e Spectra), Sofia Valentine, Playlist Herói Sonoro, passeio pelo mapa e arco espião do Vector', () => {
    expect(ALL_VICA_HEROES).toHaveLength(35);
    const ruptura = ALL_VICA_HEROES.find((h) => h.id === 'agent_ruptura')!;
    const singularidade = ALL_VICA_HEROES.find((h) => h.id === 'agent_singularidade')!;
    const cornelio = ALL_VICA_HEROES.find((h) => h.id === 'agent_cornelio')!;
    expect(ruptura.name).toBe('Lucas Mendes');
    expect(ruptura.codename).toBe('Ruptura');
    expect(ruptura.baseStats).toEqual({ combat: 1, vigor: 3, agility: 1, charisma: 0, intellect: 1 });
    expect(ruptura.recruitCost).toBeLessThanOrEqual(600);
    expect(singularidade.name).toBe('Victor Dexter White');
    expect(singularidade.baseStats).toEqual({ combat: 2, vigor: 1, agility: 2, charisma: 3, intellect: 4 });
    expect(calculateHeroOvr(singularidade.baseStats)).toBe(12);
    expect(cornelio.name).toBe('Cornélio de Souza');
    expect(cornelio.codename).toBe('Gigante Cornélio');

    // Pertencimento corrigido: Zap, Kael, Mist Shot e Frostbite -> Supernovas; Reaver -> Skyfall
    for (const id of ['agent_zap', 'agent_kael', 'agent_mistshot', 'agent_frostbite']) {
      expect(ALL_VICA_HEROES.find((h) => h.id === id)?.faction).toBe('supernovas');
    }
    expect(ALL_VICA_HEROES.find((h) => h.id === 'agent_reaver')?.faction).toBe('skyfall');

    // Supernovas Turnos 4, 5 e 6: EXCLUSIVAMENTE missões temáticas do Submundo + Strong Starts no T4 e T10!
    const supBase = createInitialCampaign(1000, VICA_CALLS, { mode: 'supernovas' });
    for (const targetShift of [4, 5, 6]) {
      const pre = enterIntermissionAction({ ...supBase, shiftNumber: targetShift - 1 });
      const uwShift = startNextShiftAction(pre, VICA_CALLS);
      expect(uwShift.shiftNumber).toBe(targetShift);
      expect(uwShift.currentShiftCallDefs.length).toBeGreaterThanOrEqual(7);
      expect(uwShift.currentShiftCallDefs.every((c) => c.isUnderworldCall)).toBe(true);
      if (targetShift === 4) {
        expect(uwShift.shiftChatter.some((c) => c.text.includes('Cavaleira da Morte'))).toBe(true);
      }
    }

    // Turno 10 Supernovas: Strong Start da Saga Nexus (deepfakes 72h + Echolight + HR Ruptura) + acalmar Ruptura libera recrutamento!
    const preT10 = enterIntermissionAction({ ...supBase, shiftNumber: 9 });
    const t10 = startNextShiftAction(preT10, VICA_CALLS);
    expect(t10.shiftChatter.some((c) => c.text.includes('deepfakes'))).toBe(true);
    expect(t10.currentShiftCallDefs.some((c) => c.id === 'call_sup_ruptura')).toBe(true);

    const rupturaCallDef = {
      ...VICA_CALLS.find((c) => c.id === 'call_sup_ruptura')!,
      spawnAtSec: 0,
      travelSec: 2,
      workSec: 4,
    };
    let rupState = createInitialCampaign(1000, [rupturaCallDef], { mode: 'supernovas' });
    const dRup = dispatchTeamToCall(rupState, 'call_sup_ruptura', [
      { agentId: 'agent_onfire', slot: 0 },
      { agentId: 'agent_antonella', slot: 1 },
    ]);
    const compTriggerMs =
      dRup.dispatch!.arrivesAtMs + Math.ceil(dRup.dispatch!.workDurationMs * 0.6);
    rupState = advanceCampaignTime(dRup.state, compTriggerMs, {
      calls: [rupturaCallDef],
      randomFn: () => 0.01,
    });
    expect(rupState.calls[0].status).toBe('awaiting_complication');
    rupState = resolveComplicationChoice(rupState, 'call_sup_ruptura', 'opt_ruptura_onfire');
    rupState = advanceCampaignTime(rupState, dRup.dispatch!.workDurationMs + 2000, {
      calls: [rupturaCallDef],
      randomFn: () => 0.01,
    });
    expect(rupState.rupturaUnlocked).toBe(true);

    // Sigilo canônico: nenhum texto de herói ou missão pode mencionar "Delacroix"
    expect(JSON.stringify(ALL_VICA_HEROES).toLowerCase()).not.toContain('delacroix');
    expect(JSON.stringify(VICA_CALLS).toLowerCase()).not.toContain('delacroix');
    const playlist = ALL_VICA_HEROES.find((h) => h.id === 'agent_eddie')!;
    const sofia = ALL_VICA_HEROES.find((h) => h.id === 'agent_sofia')!;
    expect(playlist.title).toBe('Herói Sonoro');
    expect(sofia.name).toBe('Sofia Valentine');

    // Ember + Playlist: inicialmente envergonhado (<45), depois flerta de volta (>=45)
    const sky = createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' });
    const emberDef = ALL_VICA_HEROES.find((h) => h.id === 'agent_ember')!;
    const interWithEmber = enterIntermissionAction({ ...sky, shiftNumber: 3, credits: 5000 });
    const hiredEmber = recruitHeroAction(interWithEmber, emberDef.id);
    expect(hiredEmber.ok).toBe(true);

    const shyDialogue = getHeroDialogue(
      'agent_eddie',
      'Playlist',
      hiredEmber.state.agents,
      1,
      { 'agent_eddie::agent_ember': 10 },
    );
    const shyOpt = shyDialogue.options.find((o) => o.partnerAgentId === 'agent_ember')!;
    expect(shyOpt.response).toContain('Q-que?!');

    const flirtBackDialogue = getHeroDialogue(
      'agent_eddie',
      'Playlist',
      hiredEmber.state.agents,
      1,
      { 'agent_eddie::agent_ember': 55 },
    );
    const flirtOpt = flirtBackDialogue.options.find((o) => o.partnerAgentId === 'agent_ember')!;
    expect(flirtOpt.response).toContain('brincar com fogo');

    // Herói passeando pelo mapa fica indisponível para despacho e retorna quando o tempo expira
    const cTest = makeTestCall({ id: 'c_wander' });
    const stateWandering = {
      ...createInitialCampaign(1000, [cTest]),
      agents: createInitialCampaign(1000, [cTest]).agents.map((a) =>
        a.id === 'agent_eddie'
          ? {
              ...a,
              availabilityStatus: 'wandering' as const,
              wanderEndsAtMs: 15_000,
              wanderPos: { x: 40, y: 40 },
              wanderReason: 'Saiu para espairecer',
            }
          : a,
      ),
    };
    const blockedWander = dispatchTeamToCall(stateWandering, 'c_wander', [
      { agentId: 'agent_eddie', slot: 0 },
    ]);
    expect(blockedWander.dispatch).toBeNull();
    expect(blockedWander.errors[0]).toContain('passear');

    const recovered = advanceCampaignTime(stateWandering, 16_000, { calls: [] });
    expect(recovered.agents.find((a) => a.id === 'agent_eddie')!.availabilityStatus).toBe('available');

    // Arco espião do Vector: começa com 1% de satisfação, sabota (-18%), no 6º turno gera missão da irmã e se redime!
    const interAfterLabareda = enterIntermissionAction({
      ...sky,
      shiftNumber: 6,
      credits: 6000,
      defeatedBossIds: ['boss_jake', 'boss_labareda'],
    });
    const recVec = recruitHeroAction(interAfterLabareda, 'agent_vector');
    expect(recVec.ok).toBe(true);
    const vecAgent = recVec.state.agents.find((a) => a.id === 'agent_vector')!;
    expect(vecAgent.satisfaction).toBe(1);
    expect(vecAgent.spyRedeemed).toBe(false);

    const evalSabotage = evaluateTeamForCall(
      cTest,
      [{ agentId: 'agent_vector', slot: 0 }],
      recVec.state.agents,
      VICA_SYNERGIES,
      0,
    );
    expect(
      evalSabotage.activeModifiers.some(
        (m) => m.name.includes('Sabotagem') || m.description.includes('Sabotagem'),
      ),
    ).toBe(true);

    // Simular 5 turnos já concluídos -> ao iniciar o 6º turno com Vector na equipe, injeta call_vector_sister!
    const pre6thShift = {
      ...recVec.state,
      agents: recVec.state.agents.map((a) =>
        a.id === 'agent_vector' ? { ...a, spyShiftsInTeam: 5 } : a,
      ),
    };
    const shift6WithVector = startNextShiftAction(pre6thShift, VICA_CALLS);
    expect(shift6WithVector.currentShiftCallDefs.some((c) => c.id === 'call_vector_sister')).toBe(
      true,
    );

    // Resolver a missão da irmã redime Vector permanentemente!
    const rescueDef = {
      ...VICA_CALLS.find((c) => c.id === 'call_vector_sister')!,
      spawnAtSec: 0,
      travelSec: 2,
      workSec: 3,
    };
    const rescueShift = {
      ...shift6WithVector,
      activeShiftHeroIds: ['agent_vector', 'agent_nick', 'agent_eddie', 'agent_sofia', 'agent_trevor'],
      calls: [
        {
          ...rescueDef,
          status: 'open' as const,
          spawnedAtMs: 0,
          expiresAtMs: 90_000,
          activeDispatchId: null,
        },
      ],
    };
    const dRescue = dispatchTeamToCall(rescueShift, 'call_vector_sister', [
      { agentId: 'agent_vector', slot: 0 },
      { agentId: 'agent_nick', slot: 1 },
    ]);
    expect(dRescue.dispatch).not.toBeNull();
    const afterRescue = advanceCampaignTime(dRescue.state, 8000, {
      calls: [],
      randomFn: () => 0.01,
    });
    const redeemedVec = afterRescue.agents.find((a) => a.id === 'agent_vector')!;
    expect(redeemedVec.spyRedeemed).toBe(true);
    expect(redeemedVec.satisfaction).toBeGreaterThanOrEqual(80);
  });

  it('valida novas regras: 0 skills mistas stat+%, cap >10, <100% se incompleto, Shifter, Vector Nv.6, E.R.V.A.S., lealdade, 3 novas instalações, eventos scriptados e Inteligência Social', () => {
    // 1. Nenhuma habilidade pode somar statBonuses e % de chance na mesma habilidade
    for (const hero of ALL_VICA_HEROES) {
      for (const ab of hero.abilities) {
        if (ab.effectType === 'stat_bonus' || ab.effectType === 'team_stat_bonus') {
          expect(ab.value).toBeUndefined();
        }
      }
    }

    // 2. Crow renomeada para Shifter, Sofia para Shinigami Girl, Vector entra no Nível 6
    const shifter = ALL_VICA_HEROES.find((h) => h.id === 'agent_crow')!;
    expect(shifter.codename).toBe('Shifter');
    const sofia = ALL_VICA_HEROES.find((h) => h.id === 'agent_sofia')!;
    expect(sofia.codename).toBe('Shinigami Girl');
    const vecDef = ALL_VICA_HEROES.find((h) => h.id === 'agent_vector')!;
    expect(vecDef.startingLevel).toBe(6);

    // 3. Requisitos incompletos NUNCA atingem 100% de chance (mesmo com sinergia e moral!)
    const strictCall = makeTestCall({
      id: 'c_strict',
      requirements: { combat: 3, vigor: 4, agility: 4, charisma: 2, intellect: 1 },
    });
    const sky = createInitialCampaign(1000, [strictCall], { mode: 'skyfall' });
    const boostedAgents = sky.agents.map((a) =>
      a.id === 'agent_eddie'
        ? { ...a, satisfaction: 90, stats: { combat: 5, vigor: 3, agility: 6, charisma: 5, intellect: 5 } } // falta 1 VIG (3 < 4)!
        : a,
    );
    const evalIncomplete = evaluateTeamForCall(
      strictCall,
      [{ agentId: 'agent_eddie', slot: 0 }],
      boostedAgents,
      VICA_SYNERGIES,
      0,
    );
    expect(evalIncomplete.allRequirementsMet).toBe(false);
    expect(evalIncomplete.displayedChance).toBeLessThan(1);

    // 4. E.R.V.A.S. recusa ir em missão com mulheres
    const piores = enterIntermissionAction({
      ...createInitialCampaign(1000, VICA_CALLS, { mode: 'os_piores' }),
      shiftNumber: 5,
      credits: 6000,
    });
    // Lealdade inicial: Os Piores 26 (Vlad 22), exceto Pedro (52) e Headshot (48)
    const freshPiores = createInitialCampaign(1000, VICA_CALLS, { mode: 'os_piores' });
    expect(freshPiores.agents.find((a) => a.id === 'agent_latex')!.satisfaction).toBe(26);
    expect(freshPiores.agents.find((a) => a.id === 'agent_pedro')!.satisfaction).toBe(52);
    expect(freshPiores.agents.find((a) => a.id === 'agent_headshot')!.satisfaction).toBe(48);

    const h1 = recruitHeroAction(piores, 'agent_ervas').state;
    const h2 = recruitHeroAction(h1, 'agent_remix').state; // Carmen Tulipp (female)
    const testShiftErvas = {
      ...h2,
      dayPhase: 'shift' as const,
      activeShiftHeroIds: ['agent_ervas', 'agent_remix'],
      calls: [strictCall],
    };
    const ervasWithWoman = dispatchTeamToCall(testShiftErvas, 'c_strict', [
      { agentId: 'agent_ervas', slot: 0 },
      { agentId: 'agent_remix', slot: 1 },
    ]);
    expect(ervasWithWoman.dispatch).toBeNull();
    expect(ervasWithWoman.errors[0]).toContain('Ernesto Raimundo Venceslau Armando da Silva');

    // 5. Novas Instalações: Arena Off-Turno, Lab de Pontos de Atributo e Gabinete de Relações
    let base = enterIntermissionAction({
      ...createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' }),
      credits: 10000,
    });
    base = upgradeFacilityAction(base, 'offline_dojo').state;
    base = upgradeFacilityAction(base, 'stat_lab').state;
    base = upgradeFacilityAction(base, 'social_hub').state;
    const nextShiftBenched = startNextShiftAction(base, VICA_CALLS, () => 0.4, [
      'agent_nick',
      'agent_eddie',
      'agent_sofia',
      'agent_trevor',
    ]);
    // Cygni ficou de fora -> ao encerrar o turno ganha +60 XP da Arena Off-Turno + Lab libera 1 treino + Social Hub dá 3 chats!
    const afterBenchedInter = enterIntermissionAction(nextShiftBenched);
    expect(afterBenchedInter.agents.find((a) => a.id === 'agent_cygni')!.experience).toBe(60);
    expect(afterBenchedInter.statLabTrainingsRemaining).toBe(1);
    expect(afterBenchedInter.intermissionChatsRemaining).toBe(3);

    const labRes = trainHeroStatLabAction(afterBenchedInter, 'agent_nick');
    expect(labRes.ok).toBe(true);
    expect(labRes.state.agents.find((a) => a.id === 'agent_nick')!.unspentStatPoints).toBe(1);

    // Inteligência Social: Break Social gera cenas e resolve com consequências
    expect(afterBenchedInter.social.breakScenes.length).toBeGreaterThan(0);
    const firstScene = afterBenchedInter.social.breakScenes[0];
    const socialRes = resolveSocialSceneAction(
      afterBenchedInter,
      firstScene.id,
      firstScene.options[0].id,
    );
    expect(socialRes.ok).toBe(true);
    expect(socialRes.state.social.breakScenes[0].resolved).toBe(true);

    // 6. Evento Pré-Reaver: Eddie sozinho fica Incapacitado (2); com Sofia fica apenas Ferido (1)
    const reaverTrapDef = {
      ...VICA_CALLS.find((c) => c.id === 'call_sky_reaver')!,
      spawnAtSec: 0,
      travelSec: 2,
      workSec: 3,
    };
    const trapSoloState = createInitialCampaign(1000, [reaverTrapDef], { mode: 'skyfall' });
    const dTrapSolo = dispatchTeamToCall(trapSoloState, 'call_sky_reaver', [
      { agentId: 'agent_eddie', slot: 0 },
    ], VICA_SYNERGIES, () => 0.99);
    const afterTrapSolo = advanceCampaignTime(dTrapSolo.state, 8000, { calls: [], randomFn: () => 0.01 });
    expect(afterTrapSolo.agents.find((a) => a.id === 'agent_eddie')!.injuryLevel).toBe(2);

    const trapSofiaState = createInitialCampaign(1000, [reaverTrapDef], { mode: 'skyfall' });
    const dTrapSofia = dispatchTeamToCall(trapSofiaState, 'call_sky_reaver', [
      { agentId: 'agent_eddie', slot: 0 },
      { agentId: 'agent_sofia', slot: 1 },
    ], VICA_SYNERGIES, () => 0.99);
    const afterTrapSofia = advanceCampaignTime(dTrapSofia.state, 8000, { calls: [], randomFn: () => 0.01 });
    expect(afterTrapSofia.agents.find((a) => a.id === 'agent_eddie')!.injuryLevel).toBe(1);

    // 7. Turno prévio à Spider Crisis (Turno 17): General + Playlist juntos -> briga e General sai da equipe!
    const preSpiderBase = {
      ...createInitialCampaign(1000, [makeTestCall({ id: 'c_ps', travelSec: 2, workSec: 3 })], {
        mode: 'skyfall',
      }),
      shiftNumber: 17,
    };
    const dPreSpider = dispatchTeamToCall(
      preSpiderBase,
      'c_ps',
      [
        { agentId: 'agent_trevor', slot: 0 },
        { agentId: 'agent_eddie', slot: 1 },
      ],
      VICA_SYNERGIES,
      () => 0.99,
    );
    expect(dPreSpider.state.shiftChatter.some((c) => c.kind === 'conflict')).toBe(true);
    const afterPreSpider = advanceCampaignTime(dPreSpider.state, 8000, {
      calls: [],
      randomFn: () => 0.01,
    });
    expect(afterPreSpider.departedHeroIds).toContain('agent_trevor');
    expect(afterPreSpider.agents.some((a) => a.id === 'agent_trevor')).toBe(false);
  });
});

describe('Rádio de Campo ao Vivo, Hai "Dumbell", 4 Opções Reativas e Exclusividade Romântica', () => {
  it('atualiza Hai Nguyen com codinome Dumbell e falas de quebra da quarta parede', () => {
    const hai = ALL_VICA_HEROES.find((h) => h.id === 'agent_hai')!;
    expect(hai.name).toBe('Hai Nguyen');
    expect(hai.codename).toBe('Dumbell');

    const camp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_hai', 'agent_eddie', 'agent_nick', 'agent_sofia', 'agent_trevor'],
    });
    const radioRes = sendOperatorRadioMessageAction(camp, 'agent_hai', 'Como estão as coisas aí, Dumbell?');
    expect(radioRes.ok).toBe(true);
    expect(radioRes.state.shiftChatter.some((c) => c.agentId === 'agent_hai')).toBe(true);

    const inter = enterIntermissionAction(camp);
    const dlg = getHeroDialogue('agent_hai', 'Dumbell', inter.agents, 1, inter.pairAffinities, {
      recentReports: inter.reports,
      social: inter.social,
    });
    expect(dlg.options).toHaveLength(4);
    expect(dlg.greeting.toLowerCase()).toContain('dumbell');
  });

  it('permite conversar em tempo real no rádio durante o turno sem falas pré-programadas aleatórias', () => {
    let camp = createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' });
    // Avançar tempo ocioso não gera falas pré-programadas aleatórias
    camp = advanceCampaignTime(camp, 35_000, { calls: [], randomFn: () => 0.99 });
    expect(camp.shiftChatter.filter((c) => c.kind === 'banter')).toHaveLength(0);

    // Operador envia mensagem ao vivo no rádio e recebe resposta reativa do herói
    const res = sendOperatorRadioMessageAction(camp, 'agent_eddie', 'Ótimo trabalho hoje, Playlist!');
    expect(res.ok).toBe(true);
    expect(res.state.shiftChatter.some((c) => c.kind === 'operator_radio')).toBe(true);
    expect(res.state.shiftChatter.some((c) => c.agentId === 'agent_eddie')).toBe(true);
  });

  it('gera 4 opções reativas (positivas, neutras e negativas conforme a personalidade do herói)', () => {
    const camp = createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' });
    const inter = enterIntermissionAction(camp);
    const eddieDlg = getHeroDialogue('agent_eddie', 'Playlist', inter.agents, 1, inter.pairAffinities, {
      recentReports: inter.reports,
      social: inter.social,
    });
    expect(eddieDlg.options).toHaveLength(4);
    expect(eddieDlg.options.some((o) => o.reactionTone === 'positive')).toBe(true);
    expect(eddieDlg.options.some((o) => o.reactionTone === 'negative')).toBe(true);

    // Escolher uma opção registra resposta e aplica efeito sem quebrar
    const talkRes = talkToHeroAction(inter, 'agent_eddie', eddieDlg.options[0].id);
    expect(talkRes.ok).toBe(true);
    expect(talkRes.responseText).toBeTruthy();
  });

  it('impõe exclusividade romântica estrita para Eddie⇄Scarlet e Yuriko⇄Touchdown', () => {
    expect(getExclusivePartnerId('agent_eddie')).toBe('agent_ember');
    expect(getExclusivePartnerId('agent_ember')).toBe('agent_eddie');
    expect(getExclusivePartnerId('agent_yuriko')).toBe('agent_nick');
    expect(getExclusivePartnerId('agent_nick')).toBe('agent_yuriko');

    const camp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_eddie', 'agent_ember', 'agent_yuriko', 'agent_nick', 'agent_sofia'],
    });
    const eddie = camp.agents.find((a) => a.id === 'agent_eddie')!;
    const ember = camp.agents.find((a) => a.id === 'agent_ember')!;
    const yuriko = camp.agents.find((a) => a.id === 'agent_yuriko')!;
    const nick = camp.agents.find((a) => a.id === 'agent_nick')!;
    const sofia = camp.agents.find((a) => a.id === 'agent_sofia')!;

    // Casais exclusivos são elegíveis entre si
    expect(evaluateRomanceEligibility(eddie, ember).eligible).toBe(true);
    expect(evaluateRomanceEligibility(yuriko, nick).eligible).toBe(true);

    // Nenhum dos 4 aceita flerte/romance com terceiros!
    expect(evaluateRomanceEligibility(eddie, sofia).eligible).toBe(false);
    expect(evaluateRomanceEligibility(ember, nick).eligible).toBe(false);
    expect(evaluateRomanceEligibility(yuriko, eddie).eligible).toBe(false);
    expect(evaluateRomanceEligibility(nick, sofia).eligible).toBe(false);

    // Eddie ⇄ Scarlet e Yuriko ⇄ Touchdown evoluem progressivamente ('spark' -> 'dating') com múltiplas interações!
    const social = camp.social!;
    const blockedRes = advancePairRomance(social, eddie, sofia, 90, 50, 2);
    expect(blockedRes.accepted).toBe(false);
    expect(blockedRes.exclusiveBlocked).toBe(true);

    const sparkRes = advancePairRomance(social, eddie, ember, 40, 25, 2);
    expect(sparkRes.accepted).toBe(true);
    expect(sparkRes.newStage).toBe('spark');

    const datingRes = advancePairRomance(sparkRes.social, eddie, ember, 80, 45, 3);
    expect(datingRes.accepted).toBe(true);
    expect(datingRes.newStage).toBe('dating');

    const yurikoSpark = advancePairRomance(datingRes.social, yuriko, nick, 40, 30, 2);
    expect(yurikoSpark.accepted).toBe(true);
    expect(yurikoSpark.newStage).toBe('spark');

    const yurikoDating = advancePairRomance(yurikoSpark.social, yuriko, nick, 80, 45, 3);
    expect(yurikoDating.accepted).toBe(true);
    expect(yurikoDating.newStage).toBe('dating');
  });

  it('trava Laboratório de Aprimoramento Tático no Nv.1 mais caro e libera Nv.2/3/4/5 ao enfrentar Bosses dos Turnos 6, 9, 12 e 15', () => {
    let state = enterIntermissionAction({
      ...createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' }),
      credits: 60000,
    });

    // Nível 1 custa $2200 e funciona desde o começo
    const lv1 = upgradeFacilityAction(state, 'stat_lab');
    expect(lv1.ok).toBe(true);
    expect(lv1.state.facilities.stat_lab).toBe(1);
    expect(lv1.state.credits).toBe(60000 - 2200);

    // Nível 2 BLOQUEADO antes de enfrentar o Boss do Turno 6 (Labareda)
    const lv2Blocked = upgradeFacilityAction(lv1.state, 'stat_lab');
    expect(lv2Blocked.ok).toBe(false);
    expect(lv2Blocked.error).toContain('Turno 6');

    // Enfrentar o Boss do Turno 6 (mesmo sem vencer — via battleLogHistory) libera Nv.2!
    const bossT6 = lv1.state.campaignBossLineup.find((b) => b.unlockAtShift === 6)!;
    const bossT9 = lv1.state.campaignBossLineup.find((b) => b.unlockAtShift === 9)!;
    const bossT12 = lv1.state.campaignBossLineup.find((b) => b.unlockAtShift === 12)!;
    const bossT15 = lv1.state.campaignBossLineup.find((b) => b.unlockAtShift === 15)!;

    state = {
      ...lv1.state,
      battleLogHistory: [
        {
          id: 'log_t6',
          shiftNumber: 6,
          bossId: bossT6.bossId,
          bossName: 'Labareda',
          bossCodename: 'Ashley Del Carmo',
          locationName: 'Setor Industrial',
          victory: false,
          participants: ['Touchdown'],
          lines: [],
        },
      ],
    };
    const lv2 = upgradeFacilityAction(state, 'stat_lab');
    expect(lv2.ok).toBe(true);
    expect(lv2.state.facilities.stat_lab).toBe(2);

    // Nv.3 ainda bloqueado até enfrentar o Boss do Turno 9
    expect(upgradeFacilityAction(lv2.state, 'stat_lab').ok).toBe(false);

    // Enfrentando Bosses T9, T12 e T15 libera Nv.3, Nv.4 e Nv.5 sequencialmente
    const lv3 = upgradeFacilityAction(
      { ...lv2.state, defeatedBossIds: [...lv2.state.defeatedBossIds, bossT9.bossId] },
      'stat_lab',
    );
    expect(lv3.ok).toBe(true);
    expect(lv3.state.facilities.stat_lab).toBe(3);
    expect(upgradeFacilityAction(lv3.state, 'stat_lab').ok).toBe(false);

    const lv4 = upgradeFacilityAction(
      { ...lv3.state, defeatedBossIds: [...lv3.state.defeatedBossIds, bossT12.bossId] },
      'stat_lab',
    );
    expect(lv4.ok).toBe(true);
    expect(lv4.state.facilities.stat_lab).toBe(4);
    expect(upgradeFacilityAction(lv4.state, 'stat_lab').ok).toBe(false);

    const lv5 = upgradeFacilityAction(
      { ...lv4.state, defeatedBossIds: [...lv4.state.defeatedBossIds, bossT15.bossId] },
      'stat_lab',
    );
    expect(lv5.ok).toBe(true);
    expect(lv5.state.facilities.stat_lab).toBe(5);
  });

  it('oculta status de recrutamento no Nv.0 e evolui Setor de Inteligência & Triagem do Nv.0 ao Nv.5', () => {
    let state = enterIntermissionAction({
      ...createInitialCampaign(1000, VICA_CALLS, { mode: 'custom' }),
      credits: 20000,
    });
    expect(computeFacilityBonuses(state.facilities).recruitmentIntelLevel).toBe(0);

    for (let lvl = 1; lvl <= 5; lvl += 1) {
      const res = upgradeFacilityAction(state, 'intel_scouting');
      expect(res.ok).toBe(true);
      state = res.state;
      expect(state.facilities.intel_scouting).toBe(lvl);
      expect(computeFacilityBonuses(state.facilities).recruitmentIntelLevel).toBe(lvl);
    }
  });

  it('valida novos retratos (ER.V.A.S., On Fire, Tyler, Void), Cygni mesmo sexo, Nay⇄Sofia, Cyberpunk Simbionte, família Blake/Reaver-Kael e rádio por memória sem repetição', () => {
    const ervas = ALL_VICA_HEROES.find((h) => h.id === 'agent_ervas')!;
    const onfire = ALL_VICA_HEROES.find((h) => h.id === 'agent_onfire')!;
    const tyler = ALL_VICA_HEROES.find((h) => h.id === 'agent_tyler')!;
    const voidHero = ALL_VICA_HEROES.find((h) => h.id === 'agent_void')!;
    const cygni = ALL_VICA_HEROES.find((h) => h.id === 'agent_cygni')!;
    const sofia = ALL_VICA_HEROES.find((h) => h.id === 'agent_sofia')!;
    const crow = ALL_VICA_HEROES.find((h) => h.id === 'agent_crow')!;
    const cyber = ALL_VICA_HEROES.find((h) => h.id === 'agent_cyberpunk')!;
    const kael = ALL_VICA_HEROES.find((h) => h.id === 'agent_kael')!;
    const reaver = ALL_VICA_HEROES.find((h) => h.id === 'agent_reaver')!;
    const eddie = ALL_VICA_HEROES.find((h) => h.id === 'agent_eddie')!;
    const ember = ALL_VICA_HEROES.find((h) => h.id === 'agent_ember')!;

    expect(ervas.portraitPath).toBe('/art/heroes/ervas.png');
    expect(onfire.portraitPath).toBe('/art/heroes/onfire.png');
    expect(onfire.gender).toBe('female');
    expect(tyler.portraitPath).toBe('/art/heroes/tyler.png');
    expect(voidHero.portraitPath).toBe('/art/heroes/void.png');

    // Cygni rejeita qualquer avanço feminino (atração pelo mesmo sexo)
    expect(evaluateRomanceEligibility(cygni, sofia).eligible).toBe(false);
    expect(evaluateRomanceEligibility(cygni, cyber).eligible).toBe(false);

    // Nay (Shifter) & Sofia têm química orgânica elegível
    expect(evaluateRomanceEligibility(crow, sofia).eligible).toBe(true);

    // Cyberpunk (Simbionte) pode flertar com Tyler ou outro masculino não-exclusivo compatível
    expect(evaluateRomanceEligibility(cyber, tyler).eligible).toBe(true);
    expect(evaluateRomanceEligibility(cyber, voidHero).eligible).toBe(true);
    // Mas NUNCA com Eddie ou Nick (exclusivos!)
    expect(evaluateRomanceEligibility(cyber, eddie).eligible).toBe(false);

    // Pais e filhos NUNCA entram em romance (Eddie/Scarlet -> Tyler/Sam; Reaver -> Kael)
    expect(evaluateRomanceEligibility(eddie, onfire).eligible).toBe(false);
    expect(evaluateRomanceEligibility(ember, tyler).eligible).toBe(false);
    expect(evaluateRomanceEligibility(reaver, kael).eligible).toBe(false);

    // Conversa espontânea no rádio: Tyler reconhece Eddie jovem e NÃO repete no próximo beat!
    let mixCamp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_tyler', 'agent_eddie', 'agent_crow', 'agent_sofia', 'agent_kael'],
    });
    mixCamp = advanceCampaignTime(mixCamp, 27_000, { calls: [], randomFn: () => 0.2 });
    const countAfterFirst = mixCamp.shiftChatter.length;
    expect(countAfterFirst).toBeGreaterThanOrEqual(2);
    expect(mixCamp.social.recentTopicKeys.some((k) => k.includes('radio_blake_young'))).toBe(true);

    // No segundo beat, muda de assunto (ex.: Nay & Sofia) sem repetir o diálogo anterior!
    mixCamp = advanceCampaignTime(mixCamp, 27_000, { calls: [], randomFn: () => 0.2 });
    expect(mixCamp.social.recentTopicKeys.some((k) => k.includes('radio_nay_sofia'))).toBe(true);
  });

  it('aplica códigos secretos repetíveis de teste (MOTIVES, BILLS, RELATIONS) e rejeita códigos inválidos', () => {
    let camp = createInitialCampaign(1000, VICA_CALLS, { mode: 'os_piores' });

    expect(applySecretCodeAction(camp, 'INVALIDO').ok).toBe(false);

    // MOTIVES: 100% lealdade e satisfação com o Operador (repetível)
    const m1 = applySecretCodeAction(camp, 'motives');
    expect(m1.ok).toBe(true);
    expect(m1.state.agents.every((a) => a.satisfaction === 100)).toBe(true);
    expect(m1.state.social.operatorRelations[m1.state.agents[0].id].loyalty).toBe(100);
    expect(applySecretCodeAction(m1.state, 'MOTIVES').ok).toBe(true);

    // BILLS: verba suficiente para comprar todos os upgrades (repetível)
    const b1 = applySecretCodeAction(m1.state, 'BILLS');
    expect(b1.ok).toBe(true);
    expect(b1.state.credits).toBeGreaterThanOrEqual(250_000);
    const b2 = applySecretCodeAction(b1.state, 'bills');
    expect(b2.ok).toBe(true);
    expect(b2.state.credits).toBeGreaterThan(b1.state.credits);

    // RELATIONS: 100% sinergia entre todos os pares da equipe (repetível)
    const r1 = applySecretCodeAction(b2.state, 'RELATIONS');
    expect(r1.ok).toBe(true);
    const a0 = r1.state.agents[0].id;
    const a1 = r1.state.agents[1].id;
    expect(getPairAffinity(r1.state.pairAffinities, a0, a1)).toBe(100);
    expect(applySecretCodeAction(r1.state, 'relations').ok).toBe(true);

    // NOBOUNDS: remove TODOS os limitadores de romance (exclusividade, família, orientação, fobia)
    const nbCamp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_eddie', 'agent_sofia', 'agent_cygni', 'agent_tyler', 'agent_ervas'],
    });
    const ed = nbCamp.agents.find((a) => a.id === 'agent_eddie')!;
    const so = nbCamp.agents.find((a) => a.id === 'agent_sofia')!;
    const cy = nbCamp.agents.find((a) => a.id === 'agent_cygni')!;
    const ty = nbCamp.agents.find((a) => a.id === 'agent_tyler')!;
    const er = nbCamp.agents.find((a) => a.id === 'agent_ervas')!;
    expect(evaluateRomanceEligibility(ed, so, false).eligible).toBe(false);
    expect(evaluateRomanceEligibility(cy, so, false).eligible).toBe(false);
    expect(evaluateRomanceEligibility(ed, ty, false).eligible).toBe(false);
    expect(evaluateRomanceEligibility(er, so, false).eligible).toBe(false);

    const nbRes = applySecretCodeAction(nbCamp, 'nobounds');
    expect(nbRes.ok).toBe(true);
    expect(nbRes.state.social.noRomanceBounds).toBe(true);
    expect(evaluateRomanceEligibility(ed, so, true).eligible).toBe(true);
    expect(evaluateRomanceEligibility(cy, so, true).eligible).toBe(true);
    expect(evaluateRomanceEligibility(ed, ty, true).eligible).toBe(true);
    expect(evaluateRomanceEligibility(er, so, true).eligible).toBe(true);
    const freeRom = advancePairRomance(nbRes.state.social, ed, so, 70, 65, 2);
    expect(freeRom.accepted).toBe(true);
    expect(freeRom.newStage).toBe('dating');
  });

  it('diferencia falas de heróis não escalados no Break Social (sem repetir) e aplica parentesco do Adam Rossi com Nick, Eddie e Marshall', () => {
    const camp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_void', 'agent_eddie', 'agent_nick', 'agent_tyler', 'agent_onfire'],
    });
    const voidHero = camp.agents.find((a) => a.id === 'agent_void')!;
    const eddie = camp.agents.find((a) => a.id === 'agent_eddie')!;
    const nick = camp.agents.find((a) => a.id === 'agent_nick')!;
    const tyler = camp.agents.find((a) => a.id === 'agent_tyler')!;
    const onfire = camp.agents.find((a) => a.id === 'agent_onfire')!;

    // Adam (Void) é irmão mais novo de Nick e de Eddie (e tio de Tyler/Sam) -> bloqueado de romance entre família!
    expect(evaluateRomanceEligibility(voidHero, eddie).eligible).toBe(false);
    expect(evaluateRomanceEligibility(voidHero, nick).eligible).toBe(false);
    expect(evaluateRomanceEligibility(voidHero, tyler).eligible).toBe(false);
    expect(evaluateRomanceEligibility(voidHero, onfire).eligible).toBe(false);

    // Dois heróis NÃO escalados no turno (activeShiftHeroIds vazio para eles) NÃO falam "cobertura no último turno"
    // e variam o diálogo se acontecer de novo em turnos seguintes!
    const benchCamp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_pedro', 'agent_headshot', 'agent_latex', 'agent_remix', 'agent_espremedor'],
    });
    const benchShift1 = {
      ...benchCamp,
      activeShiftHeroIds: ['agent_latex'], // pedro, headshot, remix, espremedor ficaram fora da escala!
    };
    const inter1 = enterIntermissionAction(benchShift1, () => 0.0);
    const bond1 = inter1.social.breakScenes.find((s) => s.kind === 'observed_bonding')!;
    expect(bond1).toBeDefined();
    const text1 = bond1.lines.map((l) => l.text).join(' ');
    expect(text1).not.toContain('Valeu pela cobertura no último turno');

    // Repetindo em um segundo turno sem escalar os mesmos heróis -> texto diferente!
    const inter2 = enterIntermissionAction(
      { ...inter1, dayPhase: 'shift', shiftNumber: 2, activeShiftHeroIds: ['agent_latex'] },
      () => 0.0,
    );
    const bond2 = inter2.social.breakScenes.find((s) => s.kind === 'observed_bonding')!;
    expect(bond2).toBeDefined();
    const text2 = bond2.lines.map((l) => l.text).join(' ');
    expect(text2).not.toContain('Valeu pela cobertura no último turno');
    expect(text2).not.toBe(text1);
  });

  it('corrige entrosamento em 100% (RELATIONS + NOBOUNDS + missões) e valida código secreto CUPID com Seletor & Testador de Relacionamentos', () => {
    const camp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_eddie', 'agent_ember', 'agent_crow', 'agent_sofia', 'agent_nick'],
    });

    // 1. RELATIONS agora também eleva atração e evolui romance dos pares compatíveis (não fica travado em 0!)
    const relRes = applySecretCodeAction(camp, 'RELATIONS');
    expect(relRes.ok).toBe(true);
    const eddieEmberKey = 'agent_eddie::agent_ember';
    const crowSofiaKey = 'agent_crow::agent_sofia';
    const ed = relRes.state.agents.find((a) => a.id === 'agent_eddie')!;
    const em = relRes.state.agents.find((a) => a.id === 'agent_ember')!;
    const cr = relRes.state.agents.find((a) => a.id === 'agent_crow')!;
    const so = relRes.state.agents.find((a) => a.id === 'agent_sofia')!;
    expect(relRes.state.social.heroPairs[eddieEmberKey].attraction).toBeGreaterThanOrEqual(70);
    expect(computeRomanceStage(ed, em, relRes.state.social.heroPairs[eddieEmberKey], 100, false)).toBe('dating');
    expect(computeRomanceStage(cr, so, relRes.state.social.heroPairs[crowSofiaKey], 100, false)).toBe('dating');

    // 2. NOBOUNDS aplicado DEPOIS de RELATIONS também libera e evolui pares que antes eram bloqueados (ex.: Eddie + Sofia)
    const nbAfterRel = applySecretCodeAction(relRes.state, 'NOBOUNDS');
    expect(nbAfterRel.ok).toBe(true);
    const eddieSofiaKey = 'agent_eddie::agent_sofia';
    expect(
      computeRomanceStage(ed, so, nbAfterRel.state.social.heroPairs[eddieSofiaKey], 100, true),
    ).toBe('dating');

    // 3. Código CUPID desbloqueia o Seletor de Relacionamentos
    const cupidRes = applySecretCodeAction(camp, 'cupid');
    expect(cupidRes.ok).toBe(true);
    expect(cupidRes.state.social.relationshipEditorUnlocked).toBe(true);

    // 4. Sem forceOverride, tentar colocar Eddie + Sofia em namoro mostra a recusa canônica; com forceOverride aplica direto!
    const blockedSet = setHeroPairRelationshipAction(
      cupidRes.state,
      'agent_eddie',
      'agent_sofia',
      'dating',
      false,
    );
    expect(blockedSet.ok).toBe(false);
    expect(blockedSet.rejectionLine).toBeTruthy();

    const forcedSet = setHeroPairRelationshipAction(
      cupidRes.state,
      'agent_eddie',
      'agent_sofia',
      'dating',
      true,
    );
    expect(forcedSet.ok).toBe(true);
    expect(
      computeRomanceStage(
        ed,
        so,
        forcedSet.state.social.heroPairs[eddieSofiaKey],
        100,
        false,
      ),
    ).toBe('dating');

    // 5. Testador de diálogos gera falas distintas para namoro e injeta no Rádio/Histórico
    const conv0 = buildPairConversation(ed, so, {
      relation: forcedSet.state.social.heroPairs[eddieSofiaKey],
      affinityPoints: 100,
      romanceStage: 'dating',
      context: 'radio',
      variationIndex: 0,
    });
    const conv1 = buildPairConversation(ed, so, {
      relation: forcedSet.state.social.heroPairs[eddieSofiaKey],
      affinityPoints: 100,
      romanceStage: 'dating',
      context: 'radio',
      variationIndex: 1,
    });
    expect(conv0.lines).toHaveLength(2);
    expect(conv0.lines[0].text).not.toBe(conv1.lines[0].text);

    const injected = injectPairTestDialogueAction(
      forcedSet.state,
      'agent_eddie',
      'agent_sofia',
      'radio',
      0,
    );
    expect(injected.ok).toBe(true);
    expect(injected.state.shiftChatter.length).toBeGreaterThan(forcedSet.state.shiftChatter.length);
  });
});
