import { describe, expect, it } from 'vitest';
import { ALL_VICA_HEROES } from '../src/data/heroes';
import { VICA_CALLS } from '../src/data/calls';
import type { CallDefinition, MissionReport } from '../src/game/models/types';
import {
  createInitialCampaign,
  enterIntermissionAction,
  startNextShiftAction,
} from '../src/game/systems/CampaignEngine';
import {
  createEmptyMissionDiversityMemory,
  generateTrivialMissionsBatch,
} from '../src/game/systems/TrivialMissionEngine';

function createDeterministicRng(seed = 1337): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe('Gerador Estrutural de Missões Triviais — Testes de Aceitação (30+ Missões)', () => {
  it('simula 36 missões triviais ao longo de múltiplos turnos e cumpre TODOS os critérios de diversidade (Seção 16)', () => {
    const campaign = createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' });
    const rng = createDeterministicRng(2026);
    const existingIds = new Set<string>();
    let memory = createEmptyMissionDiversityMemory();

    // Relatórios reais anteriores para habilitar consequências legítimas (Seção 5.11)
    const pastReports: MissionReport[] = [
      {
        id: 'rep_past_1',
        dispatchId: 'd1',
        callId: 'call_m018',
        callCode: 'M-018',
        callTitle: 'O Super que Não Sabia',
        category: 'disaster',
        outcome: 'resolved',
        timestampMs: 5000,
        displayedChance: 0.85,
        coverage: 1,
        rewardsGranted: { credits: 175, xp: 65, reputation: 8 },
        activeSynergies: [],
        agentEntries: [],
        affinityChanges: [],
      },
      {
        id: 'rep_past_2',
        dispatchId: 'd2',
        callId: 'call_m019',
        callCode: 'M-019',
        callTitle: 'Apagão Oportunista',
        category: 'crime',
        outcome: 'resolved',
        timestampMs: 9000,
        displayedChance: 0.82,
        coverage: 0.95,
        rewardsGranted: { credits: 190, xp: 70, reputation: 7 },
        activeSynergies: [],
        agentEntries: [],
        affinityChanges: [],
      },
    ];

    const generated: CallDefinition[] = [];
    for (let shift = 1; shift <= 12; shift++) {
      const batch = generateTrivialMissionsBatch(shift, 3, existingIds, rng, {
        memory,
        agents: campaign.agents,
        recentReports: shift >= 2 ? pastReports : [],
      });
      generated.push(...batch.calls);
      memory = batch.nextMemory;
    }

    expect(generated).toHaveLength(36);
    expect(memory.totalGenerated).toBe(36);

    const metas = generated.map((c) => c.trivialMeta!);
    expect(metas.every(Boolean)).toBe(true);

    // 1. Não são dominadas por combate ou vilões
    const combatCount = metas.filter((m) => m.requiresCombat).length;
    const villainCount = metas.filter((m) => m.involvesVillain).length;
    expect(combatCount).toBeLessThanOrEqual(8); // minoria clara
    expect(villainCount).toBeLessThanOrEqual(8);

    // 2. Existem muitas ocorrências SEM combate e SEM vilões
    expect(metas.filter((m) => !m.requiresCombat).length).toBeGreaterThanOrEqual(26);
    expect(metas.filter((m) => !m.involvesVillain).length).toBeGreaterThanOrEqual(26);
    // Missões sem combate têm requisito de combate = 0
    for (const call of generated) {
      if (!call.trivialMeta!.requiresCombat) {
        expect(call.requirements.combat).toBe(0);
      }
    }

    // 3. Cobertura ampla de famílias (pelo menos 10 das 12 famílias presentes em 36 missões!)
    const uniqueFamilies = new Set(metas.map((m) => m.family));
    expect(uniqueFamilies.size).toBeGreaterThanOrEqual(10);
    expect(uniqueFamilies.has('community_service')).toBe(true);
    expect(uniqueFamilies.has('social_mediation')).toBe(true);
    expect(uniqueFamilies.has('comedic_absurd')).toBe(true);
    expect(uniqueFamilies.has('local_mystery')).toBe(true);
    expect(uniqueFamilies.has('rescue_assistance')).toBe(true);
    expect(uniqueFamilies.has('bureaucratic_institutional')).toBe(true);

    // 4. Nenhuma família domina excessivamente (nenhuma > 25% do total)
    for (const [, count] of Object.entries(memory.repertoireCounts.families)) {
      expect(count).toBeLessThanOrEqual(Math.ceil(generated.length * 0.25));
    }

    // 5. Premissas variam em causa, objetivo, obstáculo e estrutura de resolução (não só troca de local)
    const uniqueCauses = new Set(metas.map((m) => m.cause));
    const uniqueObjectives = new Set(metas.map((m) => m.objective));
    const uniqueResolutions = new Set(metas.map((m) => m.resolutionStructure));
    const uniqueCores = new Set(metas.map((m) => m.coreId));
    expect(uniqueCauses.size).toBeGreaterThanOrEqual(8);
    expect(uniqueObjectives.size).toBeGreaterThanOrEqual(8);
    expect(uniqueResolutions.size).toBeGreaterThanOrEqual(7);
    expect(uniqueCores.size).toBeGreaterThanOrEqual(24);

    // 6. Anti-repetição próxima: nenhum coreId repete imediatamente em missões consecutivas
    for (let i = 1; i < metas.length; i++) {
      expect(metas[i].coreId).not.toBe(metas[i - 1].coreId);
    }

    // 7. Não favorece continuamente o mesmo herói nas ocorrências pessoais
    const featuredCounts = Object.values(memory.repertoireCounts.featuredHeroIds);
    if (featuredCounts.length > 0) {
      const maxFeat = Math.max(...featuredCounts);
      const minFeat = Math.min(...featuredCounts);
      expect(maxFeat - minFeat).toBeLessThanOrEqual(1);
    }

    // 8. Ocorrências de consequência (mission_aftermath) citam relatórios reais e NUNCA disparam sem histórico!
    const noHistoryBatch = generateTrivialMissionsBatch(1, 10, new Set(), createDeterministicRng(99), {
      agents: campaign.agents,
      recentReports: [],
    });
    expect(noHistoryBatch.calls.some((c) => c.trivialMeta?.family === 'mission_aftermath')).toBe(
      false,
    );
  });

  it('persiste e evolui missionDiversityMemory entre turnos da campanha preenchendo as lacunas (e imediatamente no modo Livre/Aleatório)', () => {
    const rng = createDeterministicRng(77);
    // Modo Aleatório: preenche lacunas já no Turno 1!
    const randState = createInitialCampaign(1000, VICA_CALLS, { mode: 'random', randomFn: rng });
    expect(randState.missionDiversityMemory).toBeDefined();
    expect(randState.missionDiversityMemory!.totalGenerated).toBeGreaterThanOrEqual(2);

    // Campanha Skyfall: Turno 1 tem missões scriptadas iniciais; Turnos 2 e 3 preenchem lacunas e acumulam memória!
    let state = createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall', randomFn: rng });
    expect(state.missionDiversityMemory).toBeDefined();

    state = startNextShiftAction(enterIntermissionAction(state), VICA_CALLS, rng);
    const afterT2 = state.missionDiversityMemory!.totalGenerated;
    expect(afterT2).toBeGreaterThanOrEqual(2);

    state = startNextShiftAction(enterIntermissionAction(state), VICA_CALLS, rng);
    expect(state.missionDiversityMemory!.totalGenerated).toBeGreaterThan(afterT2);
  });

  it('garante os 11 retratos PNG transparentes atualizados (incluindo Vector e Dumbell) e foco calibrado', () => {
    const expectedPortraits: Array<{ heroId: string; file: string }> = [
      { heroId: 'agent_cygni', file: 'davey.png' },
      { heroId: 'agent_vector', file: 'vector.png' },
      { heroId: 'agent_ember', file: 'ember.png' },
      { heroId: 'agent_trevor', file: 'general.png' },
      { heroId: 'agent_hai', file: 'dumbell.png' },
      { heroId: 'agent_yuriko', file: 'yuriko.png' },
      { heroId: 'agent_sofia', file: 'sofia.png' },
      { heroId: 'agent_reaver', file: 'reaver.png' },
      { heroId: 'agent_eddie', file: 'eddie.png' },
      { heroId: 'agent_nick', file: 'touchdown.png' },
      { heroId: 'agent_crow', file: 'shifter.png' },
      { heroId: 'agent_latex', file: 'latexman.png' },
      { heroId: 'agent_vladimpala', file: 'vladimpala.png' },
      { heroId: 'agent_ervas', file: 'ervas.png' },
      { heroId: 'agent_headshot', file: 'headshot.png' },
      { heroId: 'agent_pedro', file: 'pedro.png' },
      { heroId: 'agent_zumbi', file: 'zumbi.png' },
    ];

    for (const item of expectedPortraits) {
      const hero = ALL_VICA_HEROES.find((h) => h.id === item.heroId);
      expect(hero).toBeDefined();
      expect(hero!.portraitPath).toBe(`/art/heroes/${item.file}`);
      expect(hero!.portraitFocus).toBeDefined();
      expect(hero!.portraitFocus!.x).toBeGreaterThan(20);
      expect(hero!.portraitFocus!.y).toBeGreaterThan(10);
      expect(hero!.portraitFocus!.zoom).toBeGreaterThanOrEqual(1.5);
    }

    expect(ALL_VICA_HEROES.find((h) => h.id === 'agent_latex')!.portraitPlaceholder.accentColor).toBe('#a1a1aa');
    expect(ALL_VICA_HEROES.find((h) => h.id === 'agent_latex')!.portraitPlaceholder.secondaryColor).toBe('#09090b');
    expect(ALL_VICA_HEROES.find((h) => h.id === 'agent_vladimpala')!.portraitPlaceholder.accentColor).toBe('#dc143c');
    expect(ALL_VICA_HEROES.find((h) => h.id === 'agent_zumbi')!.portraitPlaceholder.accentColor).toBe('#6b8e23');
  });
});
