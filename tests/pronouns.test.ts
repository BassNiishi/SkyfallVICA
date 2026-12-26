import { describe, expect, it } from 'vitest';
import { getHeroDialogue } from '../src/data/dialogues';
import { ALL_VICA_HEROES } from '../src/data/heroes';
import { INITIAL_FACILITIES } from '../src/data/facilities';
import type { AgentState, CallInstance } from '../src/game/models/types';
import { buildPairConversation } from '../src/game/systems/PairDialogueBuilder';
import { createInitialSocialState } from '../src/game/systems/SocialIntelligenceEngine';
import { evaluateMissionVolunteers } from '../src/game/systems/social/AutonomousVolunteerService';
import { updateDirectedRelation } from '../src/game/systems/social/DirectedRelationService';
import {
  g,
  isDualPronounHero,
  pairGroup,
  pronouns,
  resolveGrammaticalGender,
} from '../src/game/systems/social/PronounHelper';
import { evaluateAutonomousRomanticScene } from '../src/game/systems/social/RomanticAutonomyEngine';
import {
  formatRemixIncompleteSpeech,
  interpretOperatorMessageForHero,
  realizeSocialUtterance,
} from '../src/game/systems/social/UtteranceRealizer';

function makeAgent(heroId: string, overrides: Partial<AgentState> = {}): AgentState {
  const def = ALL_VICA_HEROES.find((h) => h.id === heroId);
  if (!def) throw new Error(`Herói não encontrado: ${heroId}`);
  return {
    ...def,
    stats: { ...def.baseStats },
    availabilityStatus: 'available',
    injuryLevel: 0,
    restEndsAtMs: null,
    activeDispatchId: null,
    experience: 0,
    level: 1,
    unspentStatPoints: 0,
    affinity: {},
    firstInjuryImmunityUsed: false,
    satisfaction: 70,
    consecutiveMissions: 0,
    volunteeredCallId: null,
    refusedCallIds: [],
    ...overrides,
  };
}

const DUMMY_CALL: CallInstance = {
  id: 'call_pronoun_test',
  code: 'T-01',
  title: 'Teste de Patrulha',
  description: 'Ocorrência de verificação',
  category: 'crime',
  tags: ['street_crime'],
  sector: { name: 'Centro', x: 50, y: 50 },
  requirements: { combat: 2, vigor: 2, agility: 2, charisma: 2, intellect: 2 },
  maxSlots: 3,
  deadlineSec: 60,
  travelSec: 5,
  workSec: 8,
  risk: 'high',
  rewards: { credits: 100, xp: 10, reputation: 2 },
  spawnAtSec: 0,
  status: 'open',
  spawnedAtMs: 0,
  expiresAtMs: 60_000,
  activeDispatchId: null,
};

describe('Sistema de Pronomes e Concordância Gramatical de Gênero', () => {
  it('apenas Antonella/Antônio (agent_antonella) pode alternar pronomes conforme situação e humor', () => {
    const dualHeroes = ALL_VICA_HEROES.filter((h) => isDualPronounHero(h));
    expect(dualHeroes.map((h) => h.id)).toEqual(['agent_antonella']);

    const antonella = makeAgent('agent_antonella');
    // Padrão e contextos leves/românticos/motivados -> feminino
    expect(resolveGrammaticalGender(antonella)).toBe('female');
    expect(resolveGrammaticalGender(antonella, { situation: 'playful' })).toBe('female');
    expect(resolveGrammaticalGender(antonella, { situation: 'romantic' })).toBe('female');
    expect(resolveGrammaticalGender(antonella, { mood: 'Motivada' })).toBe('female');

    // Situações sérias/combate/tensas ou humor sério/frustrado -> masculino
    expect(resolveGrammaticalGender(antonella, { situation: 'serious' })).toBe('male');
    expect(resolveGrammaticalGender(antonella, { situation: 'combat' })).toBe('male');
    expect(resolveGrammaticalGender(antonella, { situation: 'tense' })).toBe('male');
    expect(resolveGrammaticalGender(antonella, { mood: 'Frustrado' })).toBe('male');

    // Todos os demais 32 heróis NUNCA alternam pronome independente de humor/situação/seed
    for (const def of ALL_VICA_HEROES) {
      if (def.id === 'agent_antonella') continue;
      const expected = def.gender === 'female' ? 'female' : 'male';
      for (const situation of ['casual', 'playful', 'romantic', 'serious', 'combat', 'tense'] as const) {
        expect(resolveGrammaticalGender(def, { situation, seed: 1 })).toBe(expected);
        expect(resolveGrammaticalGender(def, { situation, mood: 'Frustrado', seed: 4 })).toBe(expected);
      }
    }
  });

  it('flexiona corretamente singular e pares (ele/ela, eles/elas, dois/duas)', () => {
    const sofia = makeAgent('agent_sofia');
    const nay = makeAgent('agent_crow');
    const nick = makeAgent('agent_nick');

    expect(pronouns(sofia).subj).toBe('ela');
    expect(pronouns(nick).subj).toBe('ele');
    expect(g(sofia, 'ferido', 'ferida')).toBe('ferida');
    expect(g(nick, 'ferido', 'ferida')).toBe('ferido');

    expect(pairGroup(sofia, nay, 'eles', 'elas')).toBe('elas');
    expect(pairGroup(sofia, nay, 'pelos dois', 'pelas duas')).toBe('pelas duas');
    expect(pairGroup(sofia, nick, 'eles', 'elas')).toBe('eles');
    expect(pairGroup(sofia, nick, 'pelos dois', 'pelas duas')).toBe('pelos dois');
  });

  it('nunca gera "ele(a)" nem adjetivos masculinos errados para heroínas em voluntariado autônomo', () => {
    const nick = makeAgent('agent_nick');
    const yuriko = makeAgent('agent_yuriko');
    const sofia = makeAgent('agent_sofia');
    const agents = [nick, yuriko, sofia];

    let social = createInitialSocialState(agents, {});
    // Nick é parceiro romântico da Yuriko (feminina)
    social = updateDirectedRelation(
      social,
      'agent_nick',
      'agent_yuriko',
      { attraction: 85, intimacy: 80, trust: 80, friendship: 85 },
      { romancePhase: 'committed', shiftNumber: 3, agents },
    );
    // Sofia é rival da Yuriko
    social = updateDirectedRelation(
      social,
      'agent_sofia',
      'agent_yuriko',
      { rivalry: 75, respect: 60 },
      { shiftNumber: 3, agents },
    );

    const proposals = evaluateMissionVolunteers(
      DUMMY_CALL,
      [{ agentId: 'agent_yuriko', slot: 0 }],
      agents,
      social,
      ['agent_yuriko'],
      INITIAL_FACILITIES,
    );

    expect(proposals.length).toBeGreaterThan(0);
    for (const prop of proposals) {
      expect(prop.quote).not.toContain('ele(a)');
      if (prop.volunteerReason === 'romantic_partner') {
        expect(prop.quote).toContain('enquanto ela arrisca');
      }
      if (prop.volunteerReason === 'rival_challenge') {
        expect(prop.quote).toContain('sozinha');
        expect(prop.quote).not.toContain('sozinho');
      }
    }
  });

  it('usa concordância feminina correta para heroínas em PairDialogueBuilder, dialogues e UtteranceRealizer', () => {
    const sofia = makeAgent('agent_sofia', { injuryLevel: 1 });
    const nay = makeAgent('agent_crow');
    const nick = makeAgent('agent_nick');
    const zap = makeAgent('agent_zap');

    // 1) PairDialogueBuilder: Nick falando com Sofia (feminina)
    const convNickSofia = buildPairConversation(nick, sofia, {
      affinityPoints: 80,
      romanceStage: 'none',
      context: 'break',
      variationIndex: 1, // second = nick replying to sofia
    });
    const nickReply = convNickSofia.lines.find((l) => l.speakerId === 'agent_nick')?.text ?? '';
    expect(nickReply).toContain('uma parceira');
    expect(nickReply).not.toContain('um parceiro');

    // Zap em rivalidade com Sofia -> "lerda" e "chata", não "lerdo"/"chato"
    const convZapSofia = buildPairConversation(zap, sofia, {
      relation: {
        friendship: 10,
        trust: 10,
        respect: 10,
        rivalry: 70,
        resentment: 60,
        admiration: 10,
        attraction: 0,
        romanceStage: 'none',
      },
      affinityPoints: 10,
      romanceStage: 'none',
      context: 'break',
      variationIndex: 0,
    });
    const zapLine = convZapSofia.lines.find((l) => l.speakerId === 'agent_zap')?.text ?? '';
    expect(zapLine).toContain('lerda');
    expect(zapLine).not.toContain('lerdo');

    // 2) dialogues.ts: diálogo de heroína ferida -> "inteira" e "acomodada"
    const dlgSofia = getHeroDialogue('agent_sofia', 'Shinigami Girl', [sofia, nay], 2, {});
    const allLabels = dlgSofia.options.map((o) => o.label).join(' ');
    expect(allLabels).toContain('inteira');
    expect(allLabels).not.toContain(' inteiro ');
    expect(allLabels).not.toContain('acomodado');
    expect(allLabels).not.toContain('vocês dois');

    // 3) UtteranceRealizer: Sofia falando sobre si mesma e respondendo ao operador
    const subtext = {
      undercurrent: 'relaxed_ease' as const,
      intensity: 0.2,
      avoidedHeroIds: [] as string[],
      guardUp: false,
      emotionalWeight: 0,
      prefersShortReply: false,
    };
    const yurikoInjured = makeAgent('agent_yuriko', { injuryLevel: 1 });
    const opHealth = interpretOperatorMessageForHero({
      hero: yurikoInjured,
      operatorIntent: 'health_concern',
      rawMessage: 'Você está bem?',
      subtext,
      history: [],
      activeMissionTitle: null,
      shiftNumber: 2,
    });
    expect(opHealth.utterance.text).toContain('ferida');
    expect(opHealth.utterance.text).toContain('Obrigada');
    expect(opHealth.utterance.text).not.toContain('ferido');

    const sofiaHealthy = makeAgent('agent_sofia', { injuryLevel: 0 });
    const opHealthy = interpretOperatorMessageForHero({
      hero: sofiaHealthy,
      operatorIntent: 'health_concern',
      rawMessage: 'Como está?',
      subtext,
      history: [],
      activeMissionTitle: null,
      shiftNumber: 2,
    });
    expect(opHealthy.utterance.text).toContain('Inteira');
    expect(opHealthy.utterance.text).not.toContain('Inteiro');

    const uttInsec = realizeSocialUtterance({
      speaker: sofia,
      target: nay,
      intent: 'show_insecurity',
      relSpeakerToTarget: {
        friendship: 80,
        trust: 80,
        respect: 80,
        synergy: 70,
        intimacy: 80,
        admiration: 75,
        attraction: 60,
        rivalry: 0,
        resentment: 0,
        jealousy: 0,
        romancePhase: undefined,
      },
      subtext,
      history: [],
      shiftNumber: 2,
      seed: 1,
    });
    expect(uttInsec.text).toContain('sincera');
    expect(uttInsec.text).not.toContain('sincero');
  });

  it('usa concordância feminina para casal de duas heroínas no RomanticAutonomyEngine', () => {
    const nay = makeAgent('agent_crow');
    const sofia = makeAgent('agent_sofia');
    const agents = [nay, sofia];
    let social = createInitialSocialState(agents, {});
    social = updateDirectedRelation(
      social,
      'agent_crow',
      'agent_sofia',
      { attraction: 80, trust: 75, intimacy: 75, friendship: 80 },
      { romancePhase: 'committed', shiftNumber: 3, agents },
    );
    social = updateDirectedRelation(
      social,
      'agent_sofia',
      'agent_crow',
      { attraction: 80, trust: 75, intimacy: 75, friendship: 80 },
      { romancePhase: 'committed', shiftNumber: 3, agents },
    );

    const dateRes = evaluateAutonomousRomanticScene(social, agents, 4, new Set(), () => 0.05);
    expect(dateRes).not.toBeNull();
    const combined = [
      ...dateRes!.scene.lines.map((l) => l.text),
      ...dateRes!.scene.options.map((o) => o.label),
    ].join(' ');
    expect(combined).toContain('Deixá-las');
    expect(combined).not.toContain('Deixá-los');
    expect(combined).not.toContain('nós dois');
  });

  it('Remix (Carmen) gagueja e nunca termina frase nenhuma nem diz "deixa pra lá"/"esquece"', () => {
    const remix = makeAgent('agent_remix');
    const pedro = makeAgent('agent_pedro');

    const formatted = formatRemixIncompleteSpeech(
      '"Estou chegando no setor para conter a ocorrência com a equipe."',
    );
    expect(formatted.endsWith('..."')).toBe(true);
    expect(formatted.toLowerCase()).not.toContain('deixa');
    expect(formatted.toLowerCase()).not.toContain('esquece');
    expect(formatted).not.toContain('equipe');

    const dlg = getHeroDialogue('agent_remix', 'Remix', [remix, pedro], 2, {});
    const remixLines = [dlg.greeting, ...dlg.options.map((o) => o.response)];
    for (const line of remixLines) {
      const clean = line.replace(/"$/g, '').trim();
      expect(clean.endsWith('...')).toBe(true);
      expect(clean.toLowerCase()).not.toContain('deixa');
      expect(clean.toLowerCase()).not.toContain('esquece');
    }

    for (const stage of ['none', 'spark', 'dating'] as const) {
      const conv = buildPairConversation(remix, pedro, {
        affinityPoints: 80,
        romanceStage: stage,
        context: 'break',
        variationIndex: 0,
      });
      const remixSpeech = conv.lines.find((l) => l.speakerId === 'agent_remix')?.text ?? '';
      expect(remixSpeech.endsWith('..."')).toBe(true);
      expect(remixSpeech.toLowerCase()).not.toContain('deixa');
      expect(remixSpeech.toLowerCase()).not.toContain('esquece');
    }
  });
});
