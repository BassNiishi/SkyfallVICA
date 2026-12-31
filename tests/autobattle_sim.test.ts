import { describe, expect, it } from 'vitest';
import { ALL_VICA_BOSSES, getBossById } from '../src/data/bosses';
import { VICA_CALLS } from '../src/data/calls';
import { ALL_VICA_HEROES, getHeroById } from '../src/data/heroes';
import { VICA_SYNERGIES } from '../src/data/synergies';
import { evaluateAgentAbilities, getInjuryAdjustedStats } from '../src/game/calculations/AgentStatsService';
import { validateTeamAssignments } from '../src/game/calculations/TeamBuilder';
import { BOSS_BATTLE_PROFILES, getBossBattleProfile } from '../src/game/autobattle/data/bossBattleProfiles';
import { getHeroBattleProfile, HERO_BATTLE_PROFILES } from '../src/game/autobattle/data/heroBattleProfiles';
import { buildPlaybackIndex, samplePlaybackFrame } from '../src/game/autobattle/render/AutobattlePlayback';
import { runAutobattleSimulation } from '../src/game/autobattle/sim/AutobattleSimulator';
import type { AgentState, CallInstance } from '../src/game/models/types';
import {
  advanceCampaignTime,
  createAgentFromDefinition,
  createInitialCampaign,
  dispatchTeamToCall,
  enterIntermissionAction,
  startNextShiftAction,
} from '../src/game/systems/CampaignEngine';
import { applyFailureInjury } from '../src/game/systems/InjuryService';

function makeSquad(ids: string[], level = 3, overrides: Partial<AgentState> = {}): AgentState[] {
  return ids.map((id) => {
    const def = getHeroById(id)!;
    const base = createAgentFromDefinition(def, 0, false);
    const boostedStats = { ...base.stats };
    if (level > 0) {
      boostedStats.combat += Math.floor(level * 0.5);
      boostedStats.vigor += Math.floor(level * 0.4);
      boostedStats.agility += Math.floor(level * 0.3);
    }
    return {
      ...base,
      level,
      stats: boostedStats,
      satisfaction: 75,
      ...overrides,
    };
  });
}

describe('Autobattle Animado (Etapa 1 — Simulação Pura 20 ticks/s)', () => {
  it('possui perfis declarativos para todos os 35 heróis e cenários únicos para todos os 16 chefões', () => {
    for (const hero of ALL_VICA_HEROES) {
      expect(HERO_BATTLE_PROFILES[hero.id], `Perfil ausente para ${hero.id}`).toBeDefined();
      const prof = getHeroBattleProfile(hero.id);
      expect(['tanque', 'melee', 'ranged', 'suporte']).toContain(prof.papel);
      expect(prof.skill.cooldown).toBeGreaterThan(0);
      expect(prof.ultimate.name.length).toBeGreaterThan(2);
    }

    const themeSet = new Set<string>();
    for (const boss of ALL_VICA_BOSSES) {
      expect(BOSS_BATTLE_PROFILES[boss.id], `Perfil ausente para ${boss.id}`).toBeDefined();
      const bProf = getBossBattleProfile(boss.id);
      expect(bProf.arena.name.length).toBeGreaterThan(3);
      themeSet.add(bProf.arena.themeId);
    }
    // Cada um dos 16 chefões tem cenário específico único!
    expect(themeSet.size).toBe(ALL_VICA_BOSSES.length);
  });

  it('é 100% determinística: mesma seed e mesmos dados produzem exatamente a mesma luta e eventos', () => {
    const boss = getBossById('boss_jake')!;
    const squad = makeSquad(['agent_nick', 'agent_eddie', 'agent_sofia', 'agent_trevor', 'agent_cygni'], 3);

    const runA = runAutobattleSimulation({ heroes: squad, boss, seed: 20261230 });
    const runB = runAutobattleSimulation({ heroes: squad, boss, seed: 20261230 });

    expect(runA.victory).toBe(runB.victory);
    expect(runA.totalTicks).toBe(runB.totalTicks);
    expect(runA.bossFinalHp).toBe(runB.bossFinalHp);
    expect(runA.mvpHeroId).toBe(runB.mvpHeroId);
    expect(runA.heroPerformance).toEqual(runB.heroPerformance);
    expect(runA.events).toEqual(runB.events);
  });

  it('emite todos os eventos obrigatórios (move, attack, skill, ultimate, damage, heal, status, death, phase_change, end) e respeita limite de 1 ultimate por herói (Nv.10)', () => {
    const boss = getBossById('boss_jake')!;
    const squad = makeSquad(['agent_nick', 'agent_eddie', 'agent_sofia', 'agent_trevor', 'agent_cygni'], 10);
    const res = runAutobattleSimulation({ heroes: squad, boss, seed: 4242 });

    const types = new Set(res.events.map((e) => e.type));
    expect(types.has('move')).toBe(true);
    expect(types.has('attack')).toBe(true);
    expect(types.has('skill')).toBe(true);
    expect(types.has('ultimate')).toBe(true);
    expect(types.has('damage')).toBe(true);
    expect(types.has('heal')).toBe(true);
    expect(types.has('status')).toBe(true);
    expect(types.has('death')).toBe(true);
    expect(types.has('phase_change')).toBe(true);
    expect(types.has('end')).toBe(true);

    // Boss telegraph de AoE no chão deve existir
    const hasTelegraph = res.events.some((e) => e.type === 'skill' && e.isTelegraph === true);
    expect(hasTelegraph).toBe(true);

    // Cada herói pode usar sua ultimate no MÁXIMO 1 vez por luta!
    const ultCounts: Record<string, number> = {};
    for (const ev of res.events) {
      if (ev.type === 'ultimate') {
        ultCounts[ev.actorId] = (ultCounts[ev.actorId] ?? 0) + 1;
        expect(ultCounts[ev.actorId]).toBeLessThanOrEqual(1);
      }
    }
  });

  it('reflete fielmente heróis feridos (HP/ATK reduzidos) e heróis incapacitados/ausentes', () => {
    const boss = getBossById('boss_jake')!;
    const healthy = makeSquad(['agent_nick', 'agent_trevor'], 3, { injuryLevel: 0 });
    const injured = makeSquad(['agent_nick', 'agent_trevor'], 3, { injuryLevel: 1 });
    const withDowned = [
      ...makeSquad(['agent_nick'], 3, { injuryLevel: 0 }),
      ...makeSquad(['agent_trevor'], 3, { injuryLevel: 2, availabilityStatus: 'downed' }),
    ];

    const resHealthy = runAutobattleSimulation({ heroes: healthy, boss, seed: 77 });
    const resInjured = runAutobattleSimulation({ heroes: injured, boss, seed: 77 });
    const resDowned = runAutobattleSimulation({ heroes: withDowned, boss, seed: 77 });

    const nickHealthy = resHealthy.initialUnits.find((u) => u.id === 'agent_nick')!;
    const nickInjured = resInjured.initialUnits.find((u) => u.id === 'agent_nick')!;
    expect(nickInjured.maxHp).toBeLessThan(nickHealthy.maxHp);
    expect(nickInjured.atk).toBeLessThan(nickHealthy.atk);

    // Herói incapacitado não entra na arena
    expect(resDowned.initialUnits.some((u) => u.id === 'agent_trevor')).toBe(false);
    expect(resDowned.initialUnits.filter((u) => u.side === 'hero')).toHaveLength(1);
  });

  it('dispara Fúria do Boss ao estourar 60 segundos e encerra a luta sem travar', () => {
    const tankyBoss = {
      ...getBossById('boss_aranha_gigante')!,
      maxHp: 50000,
      stats: { combat: 1, vigor: 10, agility: 1, charisma: 1, intellect: 1 },
    };
    const stallingSquad = makeSquad(['agent_antonella', 'agent_trevor', 'agent_onfire', 'agent_echolight'], 4);
    const res = runAutobattleSimulation({ heroes: stallingSquad, boss: tankyBoss, seed: 999 });

    expect(res.enrageTriggered).toBe(true);
    expect(res.events.some((e) => e.type === 'phase_change' && e.phase === 3)).toBe(true);
    expect(res.events[res.events.length - 1].type).toBe('end');
  });

  it('preserva eventos canônicos (Singularidade na Fase 2 do Conde Vlad e adaptador legacyResult)', () => {
    const condeVlad = getBossById('boss_conde_vlad')!;
    const supernovas = makeSquad(['agent_tyler', 'agent_onfire', 'agent_antonella', 'agent_spectra'], 6);
    const res = runAutobattleSimulation({ heroes: supernovas, boss: condeVlad, seed: 1234 });

    expect(res.phase2Triggered).toBe(true);
    const reinforced = res.events.some(
      (e) => e.type === 'status' && e.status === 'reinforcement' && e.sourceId === 'agent_singularidade',
    );
    expect(reinforced).toBe(true);
    expect(res.legacyResult.participantIds).toContain('agent_singularidade');
    expect(res.mvpHeroId).not.toBeNull();
  });

  it('Etapa 2: interpolação de playback gera frames suaves e pular para durationSec dá exatamente o mesmo resultado', () => {
    const boss = getBossById('boss_jake')!;
    const squad = makeSquad(['agent_nick', 'agent_eddie', 'agent_sofia', 'agent_trevor', 'agent_cygni'], 3);
    const res = runAutobattleSimulation({ heroes: squad, boss, seed: 2026 });
    const index = buildPlaybackIndex(res);

    const frameStart = samplePlaybackFrame(index, 0);
    const frameMid = samplePlaybackFrame(index, res.durationSec * 0.5);
    const frameEndSkip = samplePlaybackFrame(index, res.durationSec);

    expect(frameStart.finished).toBe(false);
    expect(frameMid.units.length).toBeGreaterThanOrEqual(6);
    expect(frameEndSkip.finished).toBe(true);

    const endBoss = frameEndSkip.units.find((u) => u.side === 'boss')!;
    expect(endBoss.hp).toBe(res.bossFinalHp);
    expect(endBoss.alive).toBe(!res.victory);
  });

  it('Ajustes Mecânicos (Despacho): Playlist Nv.03 (+1 VIG Slot 1), Nv.05 Construto no Flanco vazio, Nv.10 Escudo 1min consumido ANTES da Suprema do Touchdown Nv.10', () => {
    const testCall: CallInstance = {
      id: 'call_mech_test',
      code: 'MEC-01',
      title: 'Teste Mecânico',
      description: 'Teste',
      category: 'crime',
      tags: ['combat'],
      sector: { name: 'Centro', x: 50, y: 50 },
      requirements: { combat: 6, vigor: 6, agility: 6, charisma: 4, intellect: 4 },
      maxSlots: 3,
      deadlineSec: 300,
      travelSec: 2,
      workSec: 2,
      risk: 'high',
      rewards: { credits: 100, xp: 50, reputation: 5 },
      spawnAtSec: 0,
      status: 'open',
      spawnedAtMs: 0,
      expiresAtMs: 300_000,
      activeDispatchId: null,
    };

    // 1. Playlist Nv.03: +1 VIG apenas no Slot 1 (index 0)
    const eddieLv3 = makeSquad(['agent_eddie'], 3)[0];
    const map1 = new Map([[eddieLv3.id, eddieLv3]]);
    const evalSlot0 = evaluateAgentAbilities([{ agentId: eddieLv3.id, slot: 0 }], map1, testCall);
    const evalSlot1 = evaluateAgentAbilities([{ agentId: eddieLv3.id, slot: 1 }], map1, testCall);
    expect(evalSlot0.individualStats[eddieLv3.id].vigor).toBe(eddieLv3.stats.vigor + 1);
    expect(evalSlot1.individualStats[eddieLv3.id].vigor).toBe(eddieLv3.stats.vigor);

    // 2. Playlist Nv.05: no Suporte (Slot 3 / index 2) com Flanco (Slot 2 / index 1) vazio -> cria Construto (+2 CMB, +2 VIG, +1 AGI)
    // E NÃO conta como herói extra para passivas que exigem minTeamSize: 2 (como Nick!)
    const eddieLv5 = makeSquad(['agent_eddie'], 5)[0];
    const nickLv3 = makeSquad(['agent_nick'], 3)[0];
    const map2 = new Map([
      [eddieLv5.id, eddieLv5],
      [nickLv3.id, nickLv3],
    ]);
    // Eddie sozinho no Slot 2 (Suporte) com Slot 1 (Flanco) vazio: ativa Construto!
    const evalConstruct = evaluateAgentAbilities([{ agentId: eddieLv5.id, slot: 2 }], map2, testCall);
    expect(evalConstruct.teamStatBonuses).toEqual({ combat: 2, vigor: 2, agility: 1, charisma: 0, intellect: 0 });
    // Com Nick no Slot 1 (Flanco ocupado): Construto NÃO aparece!
    const evalFlankOccupied = evaluateAgentAbilities(
      [
        { agentId: nickLv3.id, slot: 1 },
        { agentId: eddieLv5.id, slot: 2 },
      ],
      map2,
      testCall,
    );
    expect(evalFlankOccupied.activeModifiers.some((m) => m.id === 'eddie_ressonancia_maxima')).toBe(false);

    // 3. Playlist Nv.10 Escudo de 1 min vs Suprema do Touchdown Nv.10 em missão que FALHA:
    // Regra: o Escudo Sonoro do Playlist é consumido PRIMEIRO!
    let camp = createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' });
    camp = {
      ...camp,
      agents: camp.agents.map((a) =>
        a.id === 'agent_eddie' || a.id === 'agent_nick' ? { ...a, level: 10, satisfaction: 85 } : a,
      ),
    };
    camp = startNextShiftAction(enterIntermissionAction(camp), VICA_CALLS);
    const eddieStart = camp.agents.find((a) => a.id === 'agent_eddie')!;
    const nickStart = camp.agents.find((a) => a.id === 'agent_nick')!;
    expect(eddieStart.eddieShiftShieldExpiresAtMs).toBe(camp.clockMs + 60_000);
    expect(nickStart.eddieShiftShieldUsed).toBe(false);

    const failCall: CallInstance = { ...testCall, id: 'call_fail_shield_test', requirements: { combat: 15, vigor: 15, agility: 15, charisma: 15, intellect: 15 }, spawnedAtMs: camp.clockMs, expiresAtMs: camp.clockMs + 120_000 };
    const campWithCall = { ...camp, rngAssistanceEnabled: false, calls: [failCall] };
    const disp = dispatchTeamToCall(
      campWithCall,
      failCall.id,
      [
        { agentId: 'agent_nick', slot: 0 },
        { agentId: 'agent_eddie', slot: 1 },
      ],
      VICA_SYNERGIES,
      () => 0.99,
    );
    expect(disp.errors).toEqual([]);
    // Forçar falha (rng 0.999) dentro do 1 minuto de escudo -> escudos consumidos PRIMEIRO e ninguém se fere!
    const afterFail1 = advanceCampaignTime(disp.state, 25_000, {
      synergies: VICA_SYNERGIES,
      randomFn: () => 0.999,
    });
    const eddieAfter1 = afterFail1.agents.find((a) => a.id === 'agent_eddie')!;
    const nickAfter1 = afterFail1.agents.find((a) => a.id === 'agent_nick')!;
    expect(eddieAfter1.eddieShiftShieldUsed).toBe(true);
    expect(nickAfter1.eddieShiftShieldUsed).toBe(true);
    expect(eddieAfter1.injuryLevel).toBe(0);
    expect(nickAfter1.injuryLevel).toBe(0);

    // Segunda falha (agora SEM escudos!): Suprema do Touchdown intercepta pela equipe (Eddie 0 dano, Nick no máx Ferido Nv.1!)
    const failCall2: CallInstance = { ...testCall, id: 'call_fail_nick_ult', requirements: { combat: 15, vigor: 15, agility: 15, charisma: 15, intellect: 15 }, spawnedAtMs: afterFail1.clockMs, expiresAtMs: afterFail1.clockMs + 120_000 };
    const campReady2 = {
      ...afterFail1,
      rngAssistanceEnabled: false,
      calls: [failCall2],
      agents: afterFail1.agents.map((a) => ({
        ...a,
        availabilityStatus: 'available' as const,
        restEndsAtMs: null,
        injuryLevel: a.id === 'agent_nick' ? (1 as const) : a.injuryLevel, // Mesmo já ferido, Nick NÃO pode tomar mais de 1 dano!
      })),
    };
    const disp2 = dispatchTeamToCall(
      campReady2,
      failCall2.id,
      [
        { agentId: 'agent_nick', slot: 0 },
        { agentId: 'agent_eddie', slot: 1 },
      ],
      VICA_SYNERGIES,
      () => 0.99,
    );
    const afterFail2 = advanceCampaignTime(disp2.state, 25_000, {
      synergies: VICA_SYNERGIES,
      randomFn: () => 0.999,
    });
    const eddieAfter2 = afterFail2.agents.find((a) => a.id === 'agent_eddie')!;
    const nickAfter2 = afterFail2.agents.find((a) => a.id === 'agent_nick')!;
    expect(eddieAfter2.injuryLevel).toBe(0);
    expect(nickAfter2.injuryLevel).toBe(1); // Nunca sobe para incapacitado (2)!
  });

  it('Ajustes Mecânicos: Shinigami+Zumbi (+1 todos stats), Zumbi Nv.03 (nunca incapacitado + revive 50% na Boss Fight) e Reaver (Forma Bestial solo no Despacho + 50% HP na Boss Fight)', () => {
    // 1. Shinigami Girl + Zumbi Específico: +1 em TODOS os 5 atributos do Zumbi
    const sofia = makeSquad(['agent_sofia'], 2)[0];
    const zumbi = makeSquad(['agent_zumbi'], 3)[0];
    const testCall: CallInstance = {
      id: 'call_sz',
      code: 'SZ-01',
      title: 'Teste Sofia Zumbi',
      description: 'Teste',
      category: 'calamity',
      tags: [],
      sector: { name: 'Centro', x: 50, y: 50 },
      requirements: { combat: 4, vigor: 4, agility: 4, charisma: 4, intellect: 4 },
      maxSlots: 3,
      deadlineSec: 300,
      travelSec: 2,
      workSec: 2,
      risk: 'normal',
      rewards: { credits: 100, xp: 50, reputation: 5 },
      spawnAtSec: 0,
      status: 'open',
      spawnedAtMs: 0,
      expiresAtMs: 300_000,
      activeDispatchId: null,
    };
    const evalSZ = evaluateAgentAbilities(
      [
        { agentId: sofia.id, slot: 0 },
        { agentId: zumbi.id, slot: 1 },
      ],
      new Map([
        [sofia.id, sofia],
        [zumbi.id, zumbi],
      ]),
      testCall,
    );
    expect(evalSZ.individualStats[zumbi.id].combat).toBe(zumbi.stats.combat + 1);
    expect(evalSZ.individualStats[zumbi.id].intellect).toBe(zumbi.stats.intellect + 1);

    // 2. Zumbi Nv.03 no Despacho: pode ficar ferido (1), mas NUNCA incapacitado (2)!
    const firstHit = applyFailureInjury(zumbi, false);
    expect(firstHit.updatedAgent.injuryLevel).toBe(1);
    const secondHit = applyFailureInjury(firstHit.updatedAgent, false);
    expect(secondHit.updatedAgent.injuryLevel).toBe(1);
    expect(secondHit.updatedAgent.availabilityStatus).not.toBe('downed');

    // 3. Reaver em Forma Bestial no Despacho: +3 CMB, +2 VIG, +2 AGI, -1 INT e SÓ aceita ir sozinho!
    const reaverHuman = { ...makeSquad(['agent_reaver'], 2)[0], reaverForm: 'human' as const };
    const reaverBeast = { ...reaverHuman, reaverForm: 'beast' as const };
    expect(getInjuryAdjustedStats(reaverBeast).combat).toBe(reaverHuman.stats.combat + 3);
    expect(getInjuryAdjustedStats(reaverBeast).intellect).toBe(Math.max(0, reaverHuman.stats.intellect - 1));

    const valDuo = validateTeamAssignments(
      testCall,
      [
        { agentId: reaverBeast.id, slot: 0 },
        { agentId: sofia.id, slot: 1 },
      ],
      new Map([
        [reaverBeast.id, reaverBeast],
        [sofia.id, sofia],
      ]),
    );
    expect(valDuo.valid).toBe(false);
    expect(valDuo.errors.some((e) => e.includes('Forma Bestial'))).toBe(true);

    // 4. Boss Fight: Playlist Nv.10 feixe canalizado + Touchdown Nv.05 marca + Zumbi Nv.03 revive 50% + Reaver Forma Bestial em 50% HP!
    const hardBoss = getBossById('boss_marshall')!;
    const squadBoss = [
      { ...makeSquad(['agent_nick'], 10)[0], affinity: { agent_eddie: 60 } },
      makeSquad(['agent_eddie'], 10)[0],
      makeSquad(['agent_zumbi'], 5)[0],
      makeSquad(['agent_reaver'], 5)[0],
      makeSquad(['agent_sofia'], 5)[0],
    ];
    const sim = runAutobattleSimulation({ heroes: squadBoss, boss: hardBoss, seed: 8888 });
    // Touchdown copiou ataque básico à distância do Playlist (ranged!)
    const nickSnap = sim.initialUnits.find((u) => u.id === 'agent_nick')!;
    expect(nickSnap.range).toBeGreaterThanOrEqual(100);
    // Playlist canalizou o feixe sônico gigante (channel_start)
    expect(sim.events.some((e) => e.type === 'status' && e.status === 'channel_start' && e.sourceId === 'agent_eddie')).toBe(true);
    // Touchdown marcou o boss (Jogada Ensaiada)
    expect(sim.events.some((e) => e.type === 'status' && e.status === 'marked')).toBe(true);

    // Testar especificamente Zumbi revive + Reaver transformação Bestial em luta mais dura
    const soloDuo = [makeSquad(['agent_zumbi'], 3)[0], makeSquad(['agent_reaver'], 3)[0]];
    const toughSim = runAutobattleSimulation({ heroes: soloDuo, boss: hardBoss, seed: 3030 });
    expect(toughSim.events.some((e) => e.type === 'status' && e.status === 'revive' && e.targetId === 'agent_zumbi')).toBe(true);
    expect(toughSim.events.some((e) => e.type === 'status' && e.status === 'transform' && e.targetId === 'agent_reaver')).toBe(true);
  });
});
