import { describe, expect, it } from 'vitest';
import { getBossById } from '../src/data/bosses';
import { VICA_CALLS } from '../src/data/calls';
import { ALL_VICA_HEROES, getHeroById } from '../src/data/heroes';
import { VICA_SYNERGIES } from '../src/data/synergies';
import { evaluateAgentAbilities, getInjuryAdjustedStats } from '../src/game/calculations/AgentStatsService';
import { evaluateTeamForCall } from '../src/game/calculations/CompatibilityCalculator';
import type { AgentState, CallInstance } from '../src/game/models/types';
import { simulateBossBattle, validateBossSquad } from '../src/game/systems/BossBattleEngine';
import {
  advanceCampaignTime,
  createAgentFromDefinition,
  createInitialCampaign,
  dispatchTeamToCall,
  getCampaignRecruitableHeroes,
  getHeroRecruitmentLockReason,
  setWildcardCopyTargetAction,
} from '../src/game/systems/CampaignEngine';
import { buildPairConversation } from '../src/game/systems/PairDialogueBuilder';
import { evaluateRomanceEligibility, getCanonicalFamilyBond } from '../src/game/systems/RomanceService';

function makeTestCall(overrides: Partial<CallInstance> = {}): CallInstance {
  return {
    id: 'test_call_ws',
    code: 'TST-WS',
    title: 'Operação de Teste Rossi',
    description: 'Teste de habilidades de Wildcard e Spectra.',
    category: 'crime',
    tags: ['combat', 'superhuman_threat'],
    sector: { name: 'Centro', x: 50, y: 50 },
    requirements: { combat: 6, vigor: 4, agility: 5, charisma: 2, intellect: 3 },
    maxSlots: 4,
    deadlineSec: 300,
    travelSec: 4,
    workSec: 6,
    risk: 'high',
    rewards: { credits: 200, xp: 100, reputation: 5 },
    spawnAtSec: 0,
    status: 'open',
    spawnedAtMs: 0,
    expiresAtMs: 300_000,
    activeDispatchId: null,
    ...overrides,
  };
}

function makeHero(id: string, level = 0, statsOverride?: Partial<AgentState['stats']>): AgentState {
  const def = getHeroById(id)!;
  const ag = createAgentFromDefinition(def, 0, false);
  return {
    ...ag,
    level,
    stats: statsOverride ? { ...ag.stats, ...statsOverride } : { ...ag.stats },
  };
}

describe('Wildcard (Nathan Rossi) & Spectra (Yukari Rossi)', () => {
  it('existem no catálogo oficial com atributos, custos, gênero, retratos e desbloqueio no Turno 3 da Supernovas', () => {
    const wc = getHeroById('agent_wildcard');
    const sp = getHeroById('agent_spectra');
    expect(wc).toBeDefined();
    expect(sp).toBeDefined();
    expect(ALL_VICA_HEROES.length).toBeGreaterThanOrEqual(35);

    expect(wc!.name).toBe('Nathan Rossi');
    expect(wc!.gender).toBe('male');
    expect(wc!.baseStats).toEqual({ combat: 2, vigor: 2, agility: 1, charisma: 3, intellect: 1 });
    expect(wc!.recruitCost).toBe(1850);
    expect(wc!.portraitPath).toBe('/art/heroes/wildcard.png');

    expect(sp!.name).toBe('Yukari Rossi');
    expect(sp!.gender).toBe('female');
    expect(sp!.baseStats).toEqual({ combat: 2, vigor: 1, agility: 2, charisma: 2, intellect: 2 });
    expect(sp!.recruitCost).toBe(1850);
    expect(sp!.portraitPath).toBe('/art/heroes/spectra.png');

    // Campanha Supernovas: bloqueados no Turno 1, liberados livremente após concluir o Turno 2 (para o Turno 3+)
    const supShift1 = createInitialCampaign(1000, VICA_CALLS, { mode: 'supernovas' });
    const shopIds = getCampaignRecruitableHeroes(supShift1).map((h) => h.id);
    expect(shopIds).toContain('agent_wildcard');
    expect(shopIds).toContain('agent_spectra');
    expect(getHeroRecruitmentLockReason(supShift1, wc!)).toContain('Turno 2');
    expect(getHeroRecruitmentLockReason(supShift1, sp!)).toContain('Turno 2');

    const supReadyForShift3 = { ...supShift1, shiftNumber: 2, dayPhase: 'intermission' as const };
    expect(getHeroRecruitmentLockReason(supReadyForShift3, wc!)).toBeNull();
    expect(getHeroRecruitmentLockReason(supReadyForShift3, sp!)).toBeNull();

    // Modo Livre: liberados desde o início
    const freeState = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_tyler', 'agent_onfire', 'agent_void', 'agent_cyberpunk', 'agent_antonella'],
    });
    expect(getHeroRecruitmentLockReason(freeState, wc!)).toBeNull();
    expect(getHeroRecruitmentLockReason(freeState, sp!)).toBeNull();
  });

  it('Wildcard Nv.1 Assinatura Curinga copia aleatoriamente os atributos de um aliado no fim da missão até a próxima missão', () => {
    const baseState = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_wildcard', 'agent_void', 'agent_cyberpunk', 'agent_tyler', 'agent_onfire'],
    });
    const call = makeTestCall({ id: 'call_wc_sig', travelSec: 2, workSec: 2, maxSlots: 2 });
    const stateWithLvl1 = {
      ...baseState,
      calls: [call],
      agents: baseState.agents.map((a) =>
        a.id === 'agent_wildcard'
          ? { ...a, level: 1, satisfaction: 80 }
          : a.id === 'agent_void'
            ? { ...a, level: 1, satisfaction: 80, stats: { combat: 6, vigor: 5, agility: 2, charisma: 1, intellect: 1 } }
            : a,
      ),
    };

    const disp = dispatchTeamToCall(
      stateWithLvl1,
      call.id,
      [
        { agentId: 'agent_wildcard', slot: 0 },
        { agentId: 'agent_void', slot: 1 },
      ],
      VICA_SYNERGIES,
      () => 0.1,
    );
    expect(disp.errors).toEqual([]);
    expect(disp.dispatch).not.toBeNull();

    // Avançar tempo até concluir a missão
    const afterEnd = advanceCampaignTime(disp.state, 20_000, {
      synergies: VICA_SYNERGIES,
      randomFn: () => 0.01,
    });
    const wcAfter = afterEnd.agents.find((a) => a.id === 'agent_wildcard')!;
    expect(wcAfter.wildcardCopiedFromId).toBe('agent_void');
    expect(wcAfter.wildcardCopiedStats).toEqual({ combat: 6, vigor: 5, agility: 2, charisma: 1, intellect: 1 });
    expect(getInjuryAdjustedStats(wcAfter)).toEqual({ combat: 6, vigor: 5, agility: 2, charisma: 1, intellect: 1 });
  });

  it('Wildcard Nv.3 Efeito Dominó, Nv.5 Cópia Perfeita (incluindo reserva!) e Nv.10 Todos por Um (2-3 vs 4+ heróis)', () => {
    const call = makeTestCall();
    const wc3 = makeHero('agent_wildcard', 3);
    const ally = makeHero('agent_void', 0, { combat: 5, vigor: 4, agility: 1, charisma: 0, intellect: 0 });
    const map3 = new Map([wc3, ally].map((a) => [a.id, a]));

    // Nv.3 Efeito Dominó: +1 nos 2 maiores atributos do aliado (CMB e VIG)
    const res3 = evaluateAgentAbilities(
      [
        { agentId: wc3.id, slot: 0 },
        { agentId: ally.id, slot: 1 },
      ],
      map3,
      call,
    );
    expect(res3.individualStats[ally.id].combat).toBe(6);
    expect(res3.individualStats[ally.id].vigor).toBe(5);

    // Nv.5 Cópia Perfeita: pode copiar um herói na RESERVA (não escalado na missão!)
    const reserveHero = makeHero('agent_singularidade', 4, {
      combat: 4,
      vigor: 3,
      agility: 3,
      charisma: 5,
      intellect: 8,
    });
    const wc5: AgentState = {
      ...makeHero('agent_wildcard', 5),
      wildcardPerfectCopyTargetId: reserveHero.id,
    };
    const map5 = new Map([wc5, ally, reserveHero].map((a) => [a.id, a]));
    const res5 = evaluateAgentAbilities([{ agentId: wc5.id, slot: 0 }], map5, call);
    expect(res5.individualStats[wc5.id]).toEqual(reserveHero.stats);

    // Testar ação de estado setWildcardCopyTargetAction
    const camp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_wildcard', 'agent_void', 'agent_spectra', 'agent_tyler', 'agent_onfire'],
    });
    const updatedCamp = setWildcardCopyTargetAction(camp, 'agent_void');
    expect(updatedCamp.agents.find((a) => a.id === 'agent_wildcard')?.wildcardPerfectCopyTargetId).toBe(
      'agent_void',
    );

    // Nv.10 Todos por Um com 4 heróis: +1 geral e +2 nos 2 maiores atributos de cada integrante
    const wc10 = makeHero('agent_wildcard', 10);
    const h2 = makeHero('agent_tyler', 0, { combat: 4, vigor: 3, agility: 2, charisma: 0, intellect: 1 });
    const h3 = makeHero('agent_onfire', 0, { combat: 1, vigor: 1, agility: 2, charisma: 4, intellect: 3 });
    const h4 = makeHero('agent_cyberpunk', 0, { combat: 1, vigor: 1, agility: 3, charisma: 0, intellect: 5 });
    const map10 = new Map([wc10, h2, h3, h4].map((a) => [a.id, a]));
    const res10 = evaluateAgentAbilities(
      [
        { agentId: wc10.id, slot: 0 },
        { agentId: h2.id, slot: 1 },
        { agentId: h3.id, slot: 2 },
        { agentId: h4.id, slot: 3 },
      ],
      map10,
      call,
    );
    // h2 tinha CMB 4 (top1), VIG 3 (top2), AGI 2, CAR 0, INT 1 -> com +2 nos top 2 e +1 nos demais (mais possível Dominó se escolhido)
    expect(res10.individualStats[h2.id].combat).toBeGreaterThanOrEqual(6);
    expect(res10.individualStats[h2.id].vigor).toBeGreaterThanOrEqual(5);
    expect(res10.individualStats[h2.id].charisma).toBeGreaterThanOrEqual(1);
    expect(res10.individualStats[h4.id].intellect).toBeGreaterThanOrEqual(7);
    expect(res10.individualStats[h4.id].agility).toBeGreaterThanOrEqual(5);
  });

  it('Spectra aplica Leitura Cognitiva (+10%), Supressão Telecinética (-2 CMB/-1 AGI), Campo de Contenção e Controle Absoluto (Especialista Anti-Chefe)', () => {
    const call = makeTestCall({
      category: 'calamity',
      risk: 'critical',
      requirements: { combat: 8, vigor: 5, agility: 6, charisma: 2, intellect: 5 },
    });
    const sp10 = makeHero('agent_spectra', 10);
    const ally = makeHero('agent_tyler', 1);
    const evalRes = evaluateTeamForCall(
      call,
      [
        { agentId: sp10.id, slot: 0 },
        { agentId: ally.id, slot: 1 },
      ],
      [sp10, ally],
      VICA_SYNERGIES,
      0,
    );

    // +10% da passiva Leitura Cognitiva
    expect(evalRes.abilityBonusChance).toBeCloseTo(0.1, 3);
    // Requisitos inimigos reduzidos por Supressão (-2 CMB, -1 AGI) + Controle Absoluto (-2 CMB, -2 AGI) = -4 CMB, -3 AGI
    expect(evalRes.effectiveRequirements?.combat).toBe(4);
    expect(evalRes.effectiveRequirements?.agility).toBe(3);

    // Em Boss Fight contra Marshall Rossi: perks anti-chefe e diálogo de neta/avô!
    const marshall = getBossById('boss_marshall')!;
    const squad = [
      { agentId: sp10.id, slot: 0 },
      { agentId: makeHero('agent_wildcard', 5).id, slot: 1 },
      { agentId: makeHero('agent_void', 5).id, slot: 2 },
      { agentId: makeHero('agent_tyler', 5).id, slot: 3 },
    ];
    const allFighters = [
      sp10,
      makeHero('agent_wildcard', 5),
      makeHero('agent_void', 5),
      makeHero('agent_tyler', 5),
    ];
    const bossVal = validateBossSquad(marshall, squad, allFighters);
    expect(bossVal.valid).toBe(true);
    expect(bossVal.activeDispatchPerks.some((p) => p.includes('Spectra — Supressão Telecinética'))).toBe(true);
    expect(bossVal.activeDispatchPerks.some((p) => p.includes('Spectra — Suprema Controle Absoluto'))).toBe(true);

    const sim = simulateBossBattle(marshall, squad, allFighters, {
      randomFn: () => 0.35,
      dialogueRandomFn: () => 0.2,
    });
    expect(sim.timeline.some((l) => l.message.includes('DOMÍNIO PSÍQUICO'))).toBe(true);
    expect(sim.timeline.some((l) => l.message.includes('avô Marshall'))).toBe(true);
  });

  it('respeita parentesco canônico da família Rossi e bloqueia romance entre parentes/irmãos', () => {
    const wc = makeHero('agent_wildcard', 1);
    const sp = makeHero('agent_spectra', 1);
    const nick = makeHero('agent_nick', 1);
    const yuriko = makeHero('agent_yuriko', 1);
    const voidHero = makeHero('agent_void', 1);
    const trevor = makeHero('agent_trevor', 1);

    expect(getCanonicalFamilyBond(wc.id, sp.id)).toBe('siblings');
    expect(getCanonicalFamilyBond(wc.id, nick.id)).toBe('parents_and_child_rossi');
    expect(getCanonicalFamilyBond(sp.id, yuriko.id)).toBe('parents_and_child_rossi');
    expect(getCanonicalFamilyBond(voidHero.id, wc.id)).toBe('uncle_and_nephew');
    expect(getCanonicalFamilyBond(voidHero.id, sp.id)).toBe('uncle_and_nephew');
    expect(getCanonicalFamilyBond(trevor.id, sp.id)).toBe('uncle_and_nephew');

    expect(evaluateRomanceEligibility(wc, sp, false).eligible).toBe(false);
    expect(evaluateRomanceEligibility(wc, nick, false).eligible).toBe(false);
    expect(evaluateRomanceEligibility(sp, yuriko, false).eligible).toBe(false);
    expect(evaluateRomanceEligibility(wc, voidHero, false).eligible).toBe(false);
    expect(evaluateRomanceEligibility(sp, trevor, false).eligible).toBe(false);

    const sibConv = buildPairConversation(wc, sp, { affinityPoints: 60, context: 'radio' });
    expect(sibConv.title).toContain('Irmãos Rossi');

    const trevorConv = buildPairConversation(trevor, sp, { affinityPoints: 60, context: 'radio' });
    expect(trevorConv.lines.some((l) => l.text.includes('Tio Trevor'))).toBe(true);
  });
});
