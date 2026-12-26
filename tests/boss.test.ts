import { describe, expect, it } from 'vitest';
import {
  ALL_VICA_BOSSES,
  ensureInfiniteBossLineup,
  generateCampaignBossLineup,
  getBossById,
  resolveBossForSlot,
} from '../src/data/bosses';
import { VICA_CALLS } from '../src/data/calls';
import {
  simulateBossBattle,
  validateBossSquad,
} from '../src/game/systems/BossBattleEngine';
import {
  applyBossBattleResultAction,
  createInitialCampaign,
  enterIntermissionAction,
  getBossUnlockStatus,
  getCampaignBosses,
  getHeroRecruitmentLockReason,
  isBossUnlocked,
  recruitHeroAction,
} from '../src/game/systems/CampaignEngine';
import { ALL_VICA_HEROES } from '../src/data/heroes';

describe('Aeronave Skyfall — Chefões por Campanha, Distância de 3 Turnos e Aleatório Inteligente', () => {
  it('Campanha Skyfall tem 6 chefões próprios (3 em 3 turnos), Jake Grená, Yuriko exclusiva e Reaver recrutáveis só após vencer', () => {
    const state = createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' });
    const bosses = getCampaignBosses(state);

    expect(bosses.map((b) => b.id)).toEqual([
      'boss_jake',
      'boss_labareda',
      'boss_marshall',
      'boss_reaver',
      'boss_yuriko',
      'boss_aranha_gigante',
    ]);
    expect(bosses.map((b) => b.unlockAtShift)).toEqual([3, 6, 9, 12, 15, 18]);

    // Skyfall NÃO começa com Yuriko jogável
    expect(state.agents.some((a) => a.id === 'agent_yuriko')).toBe(false);

    // Cor Grená no Jake
    const jake = bosses[0];
    expect(jake.accentColor.toLowerCase()).toBe('#8b1e3f');
    expect(jake.locationName).toContain('Províncias Unidas');
    expect(jake.maxParticipants).toBe(5);

    // Bloqueado nos turnos 1 e 2; libera no turno 3
    expect(isBossUnlocked(state, jake)).toBe(false);
    const shift2 = { ...state, shiftNumber: 2 };
    expect(isBossUnlocked(shift2, jake)).toBe(false);
    const shift3 = { ...state, shiftNumber: 3 };
    expect(isBossUnlocked(shift3, jake)).toBe(true);

    // Labareda (Turno 6) exige derrotar Jake + chegar ao Turno 6
    const labaredaBoss = bosses[1];
    expect(isBossUnlocked(shift3, labaredaBoss)).toBe(false);
    expect(getBossUnlockStatus(shift3, labaredaBoss).lockReason).toContain('Jake');

    const shift6AfterJake = { ...state, shiftNumber: 6, defeatedBossIds: ['boss_jake'] };
    expect(isBossUnlocked(shift6AfterJake, labaredaBoss)).toBe(true);

    // Yuriko é a 5ª chefe (Turno 15) após Reaver
    const yurikoBoss = bosses[4];
    expect(yurikoBoss.id).toBe('boss_yuriko');
    expect(yurikoBoss.unlockAtShift).toBe(15);

    // Yuriko e Reaver bloqueados para recrutamento na Skyfall antes de derrotá-los
    const yurikoHero = ALL_VICA_HEROES.find((h) => h.id === 'agent_yuriko')!;
    const reaverHero = ALL_VICA_HEROES.find((h) => h.id === 'agent_reaver')!;
    const inter = enterIntermissionAction({ ...state, credits: 5000 });
    expect(getHeroRecruitmentLockReason(inter, yurikoHero)).not.toBeNull();
    expect(getHeroRecruitmentLockReason(inter, reaverHero)).not.toBeNull();
    expect(recruitHeroAction(inter, 'agent_yuriko').ok).toBe(false);
    expect(recruitHeroAction(inter, 'agent_reaver').ok).toBe(false);

    // Após derrotar ambos os bosses, contratação é liberada!
    const afterBosses = { ...inter, defeatedBossIds: ['boss_yuriko', 'boss_reaver'] };
    expect(recruitHeroAction(afterBosses, 'agent_yuriko').ok).toBe(true);
    expect(recruitHeroAction(afterBosses, 'agent_reaver').ok).toBe(true);
  });

  it('Campanha Supernovas tem seus 10 vilões próprios (T3..T30, Diabo com labareda, Valkor 6 heróis, Conde Vlad + Singularidade) e Aleatória usa aleatório inteligente', () => {
    const sup = createInitialCampaign(1000, VICA_CALLS, { mode: 'supernovas' });
    const supBosses = getCampaignBosses(sup);
    expect(supBosses.map((b) => b.id)).toEqual([
      'boss_cataclisma',
      'boss_valkor',
      'boss_dinamite',
      'boss_nexus',
      'boss_videogamer',
      'boss_willkill',
      'boss_lombard_mafra',
      'boss_conde_vlad',
      'boss_harley',
      'boss_toni',
    ]);
    expect(supBosses.map((b) => b.unlockAtShift)).toEqual([3, 6, 9, 12, 15, 18, 21, 24, 27, 30]);

    // Valkor permite 6 heróis; Conde Vlad permite 4 heróis; Diabo tem codinome 'Diabo' e ícone labareda ('flame')
    expect(supBosses[1].id).toBe('boss_valkor');
    expect(supBosses[1].maxParticipants).toBe(6);
    expect(supBosses[7].id).toBe('boss_conde_vlad');
    expect(supBosses[7].maxParticipants).toBe(4);
    expect(supBosses[9].id).toBe('boss_toni');
    expect(supBosses[9].codename).toBe('Diabo');
    expect(supBosses[9].iconType).toBe('flame');

    // Na Campanha Supernovas, Frostbite libera logo após o Turno 1 (no Entre Turnos do T1 já está liberado!)
    const frostHero = ALL_VICA_HEROES.find((h) => h.id === 'agent_frostbite')!;
    expect(getHeroRecruitmentLockReason(sup, frostHero)).toContain('Turno 1');
    const supInterT1 = enterIntermissionAction({ ...sup, credits: 5000 });
    expect(getHeroRecruitmentLockReason(supInterT1, frostHero)).toBeNull();
    expect(recruitHeroAction(supInterT1, 'agent_frostbite').ok).toBe(true);

    // Boss Fight Conde Vlad (4 heróis) faz Singularidade entrar dinamicamente na Fase 2 como 5º aliado!
    const vladBoss = supBosses[7];
    const strongSupAgents = sup.agents.map((a) => ({
      ...a,
      level: 8,
      stats: { combat: 9, vigor: 8, agility: 8, charisma: 6, intellect: 8 },
    }));
    const vladSquad = strongSupAgents.slice(0, 4).map((a, idx) => ({ agentId: a.id, slot: idx }));
    const vladBattle = simulateBossBattle(vladBoss, vladSquad, strongSupAgents, {
      facilities: sup.facilities,
      pairAffinities: sup.pairAffinities,
      randomFn: () => 0.35,
    });
    expect(vladBattle.timeline.some((e) => e.actorId === 'agent_singularidade')).toBe(true);
    expect(vladBattle.timeline.some((e) => e.message.includes('Singularidade'))).toBe(true);
    // Singularidade é convidado na Fase 2 e não polui os participantIds do elenco do jogador
    expect(vladBattle.participantIds).toHaveLength(4);
    expect(vladBattle.participantIds).not.toContain('agent_singularidade');

    // Campanha Aleatória Infinita: expande automaticamente além do Turno 18 até incluir todos os 15 bosses elegíveis e depois Ciclo 2+!
    const randLineup = generateCampaignBossLineup('random', () => 0.42);
    const extended = ensureInfiniteBossLineup(randLineup, 51, 15, 'random', () => 0.3);
    expect(extended.length).toBeGreaterThanOrEqual(16);
    const uniqueBaseBosses = new Set(extended.map((s) => s.bossId));
    expect(uniqueBaseBosses.size).toBe(15); // Todos os 15 chefes não-exclusivos enfrentados!
    const lateSlot = extended[extended.length - 1];
    expect(lateSlot.unlockAtShift).toBeGreaterThan(18);
    expect(resolveBossForSlot(lateSlot)!.maxHp).toBeGreaterThan(1000);

    // Aleatório inteligente em múltiplas seeds: nunca inclui Yuriko; Aranha Gigante nunca <= Turno 6!
    for (let s = 0; s < 10; s++) {
      let seed = (s + 1) * 0.13;
      const lineup = generateCampaignBossLineup('random', () => {
        seed = (seed + 0.37) % 1;
        return seed;
      });
      expect(lineup.some((slot) => slot.bossId === 'boss_yuriko')).toBe(false);
      const spiderSlot = lineup.find((slot) => slot.bossId === 'boss_aranha_gigante');
      if (spiderSlot) {
        expect(spiderSlot.unlockAtShift).toBeGreaterThan(6);
      }
    }

    // Escalonamento dinâmico: se Jake aparecer no Turno 12, seu HP e atributos sobem!
    const baseJake = ALL_VICA_BOSSES.find((b) => b.id === 'boss_jake')!;
    const lateJake = resolveBossForSlot({
      bossId: 'boss_jake',
      order: 4,
      unlockAtShift: 12,
      prerequisiteBossId: 'boss_labareda',
    })!;
    expect(lateJake.maxHp).toBeGreaterThan(baseJake.maxHp);
    expect(lateJake.stats.combat).toBeGreaterThan(baseJake.stats.combat);
  });

  it('executa a autobatalha contra Jake com habilidades desbloqueadas, afinidade universal e recompensas', () => {
    let state = enterIntermissionAction(createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' }));
    const jake = getCampaignBosses(state)[0];
    expect(state.agents).toHaveLength(5);

    // Evoluir elenco para Nv.3 simulando progresso até o Turno 3
    state = {
      ...state,
      shiftNumber: 3,
      pairAffinities: {
        ...state.pairAffinities,
        'agent_eddie::agent_trevor': 40,
        'agent_cygni::agent_trevor': 40,
      },
      agents: state.agents.map((a) => ({
        ...a,
        level: 3,
        stats: {
          combat: Math.min(10, a.stats.combat + 2),
          vigor: Math.min(10, a.stats.vigor + 1),
          agility: a.stats.agility,
          charisma: a.stats.charisma,
          intellect: a.stats.intellect,
        },
      })),
    };

    const squad = state.agents.map((a, idx) => ({ agentId: a.id, slot: idx }));
    const validation = validateBossSquad(jake, squad, state.agents);
    expect(validation.valid).toBe(true);
    expect(validation.activeDispatchPerks.some((p) => p.includes('Drop de Frequência'))).toBe(true);

    let seed = 0;
    const deterministicRng = () => {
      seed = (seed + 0.23) % 1;
      return seed;
    };

    const result = simulateBossBattle(jake, squad, state.agents, {
      facilities: state.facilities,
      pairAffinities: state.pairAffinities,
      randomFn: deterministicRng,
    });

    expect(result.timeline.length).toBeGreaterThan(5);
    expect(result.participantIds).toHaveLength(5);
    expect(result.victory).toBe(true);

    const creditsBefore = state.credits;
    const applied = applyBossBattleResultAction(state, jake, result);
    expect(applied.state.defeatedBossIds).toContain('boss_jake');
    expect(applied.state.credits).toBe(creditsBefore + jake.rewards.credits);
    // Afinidade universal cresceu entre todos os 5 participantes (C(5,2) = 10 pares!)
    expect(applied.report.affinityChanges.length).toBe(10);
  });

  it('derrota contra chefão gera Game Over APENAS na Campanha Aleatória; nas campanhas normais libera revanche no próximo turno + interação Ember vs Labareda', () => {
    // 1. Campanha Skyfall: derrota NÃO é Game Over, agenda revanche para shiftNumber + 1
    let sky = enterIntermissionAction({
      ...createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' }),
      shiftNumber: 6,
      credits: 6000,
      defeatedBossIds: ['boss_jake'],
    });
    const hiredEmber = recruitHeroAction(sky, 'agent_ember');
    expect(hiredEmber.ok).toBe(true);
    sky = hiredEmber.state;

    const labareda = getCampaignBosses(sky)[1];
    expect(labareda.id).toBe('boss_labareda');

    // Ember contra Labareda dispara a revelação das irmãs Del Carmo e o perk especial
    const squadWithEmber = [
      { agentId: 'agent_ember', slot: 0 },
      { agentId: 'agent_nick', slot: 1 },
    ];
    const validation = validateBossSquad(labareda, squadWithEmber, sky.agents);
    expect(validation.valid).toBe(true);
    expect(validation.activeDispatchPerks.some((p) => p.includes('Ashley'))).toBe(true);

    const simLoss = simulateBossBattle(labareda, squadWithEmber, sky.agents, {
      facilities: sky.facilities,
      pairAffinities: sky.pairAffinities,
      randomFn: () => 0.99,
    });
    expect(simLoss.timeline.some((e) => e.message.includes('Ashley'))).toBe(true);

    const forcedLoss = { ...simLoss, victory: false };
    const afterSkyLoss = applyBossBattleResultAction(sky, labareda, forcedLoss);
    expect(afterSkyLoss.state.isGameOver).toBe(false);
    expect(afterSkyLoss.state.bossRetryShiftByBossId[labareda.id]).toBe(7);
    expect(getBossUnlockStatus(afterSkyLoss.state, labareda).unlocked).toBe(false);
    expect(
      getBossUnlockStatus({ ...afterSkyLoss.state, shiftNumber: 7 }, labareda).unlocked,
    ).toBe(true);

    // 2. Campanha Aleatória: derrota contra chefão É GAME OVER!
    const rand = enterIntermissionAction({
      ...createInitialCampaign(1000, VICA_CALLS, { mode: 'random', randomFn: () => 0.4 }),
      shiftNumber: 3,
    });
    const randBoss = getCampaignBosses(rand)[0];
    const randLoss = applyBossBattleResultAction(rand, randBoss, {
      ...forcedLoss,
      bossId: randBoss.id,
      bossName: randBoss.codename,
      participantIds: [rand.agents[0].id],
    });
    expect(randLoss.state.isGameOver).toBe(true);
    expect(randLoss.state.gameOverReason).toContain(randBoss.codename);
  });

  it('nerfa chefes de 4 heróis (Dinamite), fere/incapacita caídos em Boss Fight mesmo em vitória, e executa morte da Trinity na luta vs Marshall com histórico salvo', () => {
    const dinamite = ALL_VICA_BOSSES.find((b) => b.id === 'boss_dinamite')!;
    const marshallRef = ALL_VICA_BOSSES.find((b) => b.id === 'boss_marshall')!;
    expect(dinamite.maxParticipants).toBe(4);
    expect(dinamite.maxHp).toBeLessThan(marshallRef.maxHp);

    // Luta contra Marshall Rossi no subsolo do Colégio St. Bernard (Millewood): Trinity morre e afeta Nick!
    const sky = enterIntermissionAction({
      ...createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' }),
      shiftNumber: 9,
      defeatedBossIds: ['boss_jake', 'boss_labareda'],
    });
    const marshall = getCampaignBosses(sky)[2];
    expect(marshall.id).toBe('boss_marshall');
    expect(marshall.locationName).toContain('St. Bernard');
    expect(marshall.locationName).toContain('Millewood');

    const nickSatBefore = sky.agents.find((a) => a.id === 'agent_nick')!.satisfaction;
    const simMarshall = simulateBossBattle(
      marshall,
      [
        { agentId: 'agent_nick', slot: 0 },
        { agentId: 'agent_eddie', slot: 1 },
      ],
      sky.agents,
      {
        facilities: sky.facilities,
        pairAffinities: sky.pairAffinities,
        social: sky.social,
        randomFn: () => 0.4,
      },
    );
    expect(simMarshall.trinityDied).toBe(true);
    expect(simMarshall.timeline.some((e) => e.message.includes('Trinity'))).toBe(true);

    // Forçar vitória com Eddie nocauteado para testar ferimento em vitória + morte da Trinity + histórico salvo
    const mockVictoryWithKo = {
      ...simMarshall,
      victory: true,
      survivingHeroIds: ['agent_nick'],
      downedHeroIds: ['agent_eddie'],
    };
    const applied = applyBossBattleResultAction(sky, marshall, mockVictoryWithKo);
    expect(applied.state.trinityDeceased).toBe(true);
    // Eddie caiu na Boss Fight -> ficou Ferido (Nv.1) mesmo vencendo!
    expect(applied.state.agents.find((a) => a.id === 'agent_eddie')!.injuryLevel).toBe(1);
    // Nick sofreu queda de satisfação pela morte da Trinity (-25 + 14 vitória = líquido negativo!)
    expect(applied.state.agents.find((a) => a.id === 'agent_nick')!.satisfaction).toBeLessThan(
      nickSatBefore,
    );
    // Histórico completo da Boss Fight foi salvo!
    expect(applied.state.battleLogHistory.length).toBe(1);
    expect(applied.state.battleLogHistory[0].lines.length).toBeGreaterThan(3);
  });

  it('permite que heróis respondam ao vilão conforme personalidade (e que heróis calados possam ficar em silêncio)', () => {
    const jake = getBossById('boss_jake')!;
    const sky = createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' });

    // Com RNG favorável à fala: Playlist retruca Jake sobre os fones!
    const vocalBattle = simulateBossBattle(
      jake,
      [
        { agentId: 'agent_eddie', slot: 0 },
        { agentId: 'agent_nick', slot: 1 },
      ],
      sky.agents,
      {
        facilities: sky.facilities,
        pairAffinities: sky.pairAffinities,
        social: sky.social,
        dialogueRandomFn: () => 0.1,
      },
    );
    expect(
      vocalBattle.timeline.some(
        (e) => e.side === 'hero' && e.kind === 'phase' && e.actorId === 'agent_eddie',
      ),
    ).toBe(true);

    // Com herói silencioso (Shinigami Girl) e RNG alto: ela prefere ficar calada sem responder ao vilão!
    const silentBattle = simulateBossBattle(
      jake,
      [{ agentId: 'agent_sofia', slot: 0 }],
      sky.agents,
      {
        facilities: sky.facilities,
        pairAffinities: sky.pairAffinities,
        social: sky.social,
        dialogueRandomFn: () => 0.95,
      },
    );
    expect(
      silentBattle.timeline.some(
        (e) => e.side === 'hero' && e.kind === 'phase' && e.actorId === 'agent_sofia',
      ),
    ).toBe(false);
  });
});
