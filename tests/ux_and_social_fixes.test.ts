import { describe, expect, it } from 'vitest';
import { VICA_CALLS } from '../src/data/calls';
import { ALL_VICA_HEROES } from '../src/data/heroes';
import { HERO_SOCIAL_PROFILES } from '../src/data/socialProfiles';
import { validateTeamAssignments } from '../src/game/calculations/TeamBuilder';
import {
  createInitialCampaign,
  getHeroRecruitmentLockReason,
  recruitHeroAction,
} from '../src/game/systems/CampaignEngine';
import { generateMemoryDrivenRadioConversation } from '../src/game/systems/FieldRadioEngine';
import { buildPairConversation } from '../src/game/systems/PairDialogueBuilder';
import { setPairAffinity } from '../src/game/systems/ProgressionService';
import {
  evaluateRomanceEligibility,
  getCanonicalFamilyBond,
} from '../src/game/systems/RomanceService';
import {
  getInsubordinationOverrideHint,
  isInsubordinationOverridden,
} from '../src/game/systems/SatisfactionService';
import { createOrganicConversation } from '../src/game/systems/social/ConversationDirector';
import {
  formatInterestInSlot,
  isInfinitiveVerbPhrase,
  realizeSocialUtterance,
} from '../src/game/systems/social/UtteranceRealizer';

describe('Correções de Qualidade de Vida, Lore, Insubordinação e Inteligência Social', () => {
  it('Os Piores usa incentivo do Pedro Pedreiro (nunca exige General ou Touchdown)', () => {
    const camp = createInitialCampaign(1000, VICA_CALLS, { mode: 'os_piores' });
    const latex = camp.agents.find((a) => a.id === 'agent_latex')!;
    const pedro = camp.agents.find((a) => a.id === 'agent_pedro')!;

    // Dica contextual n'Os Piores menciona Pedro Pedreiro, nunca General nem Touchdown
    const hint = getInsubordinationOverrideHint(camp.agents, latex.id);
    expect(hint).toContain('Pedro Pedreiro');
    expect(hint).not.toContain('General');
    expect(hint).not.toContain('Touchdown');

    // Sem Pedro Pedreiro, Latex Man recusando é barrado com dica do Pedro Pedreiro
    const call = camp.calls[0];
    const agentsWithRefusal = camp.agents.map((a) =>
      a.id === 'agent_latex' ? { ...a, refusedCallIds: [call.id], satisfaction: 15 } : a,
    );
    const soloCheck = validateTeamAssignments(
      call,
      [{ agentId: latex.id, slot: 0 }],
      new Map(agentsWithRefusal.map((a) => [a.id, a])),
    );
    expect(soloCheck.valid).toBe(false);
    expect(soloCheck.errors[0]).toContain('Pedro Pedreiro');
    expect(soloCheck.errors[0]).not.toContain('General');

    // Com Pedro Pedreiro na escala, Latex Man coopera!
    const agentMap = new Map(agentsWithRefusal.map((a) => [a.id, a]));
    const override = isInsubordinationOverridden(
      agentMap.get(latex.id)!,
      [
        { agentId: pedro.id, slot: 0 },
        { agentId: latex.id, slot: 1 },
      ],
      agentMap,
    );
    expect(override.overridden).toBe(true);
    expect(override.reason).toContain('Pedro Pedreiro');
  });

  it('Modo Livre (custom) libera TODOS os heróis oficiais, incluindo Reaver e Singularidade', () => {
    const customCamp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_reaver', 'agent_singularidade', 'agent_eddie', 'agent_nick', 'agent_sofia'],
    });
    expect(customCamp.agents.some((a) => a.id === 'agent_reaver')).toBe(true);
    expect(customCamp.agents.some((a) => a.id === 'agent_singularidade')).toBe(true);

    const otherCustom = {
      ...createInitialCampaign(1000, VICA_CALLS, {
        mode: 'custom',
        customHeroIds: ['agent_eddie', 'agent_nick', 'agent_sofia', 'agent_trevor', 'agent_cygni'],
      }),
      dayPhase: 'intermission' as const,
      credits: 20_000,
    };

    const reaverDef = ALL_VICA_HEROES.find((h) => h.id === 'agent_reaver')!;
    const singDef = ALL_VICA_HEROES.find((h) => h.id === 'agent_singularidade')!;
    expect(getHeroRecruitmentLockReason(otherCustom, reaverDef)).toBeNull();
    expect(getHeroRecruitmentLockReason(otherCustom, singDef)).toBeNull();

    const recReaver = recruitHeroAction(otherCustom, 'agent_reaver');
    expect(recReaver.ok).toBe(true);
    const recSing = recruitHeroAction(recReaver.state, 'agent_singularidade');
    expect(recSing.ok).toBe(true);
  });

  it('Gabriel Acker (Echolight) é filho adotivo apenas do Davey (Cygni), não do Tate', () => {
    const echoDef = ALL_VICA_HEROES.find((h) => h.id === 'agent_echolight')!;
    expect(echoDef.name).toBe('Gabriel Acker');
    expect(getCanonicalFamilyBond('agent_echolight', 'agent_cygni')).toBe(
      'adoptive_father_son_davey_echolight',
    );

    const camp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_echolight', 'agent_cygni', 'agent_nick', 'agent_eddie', 'agent_sofia'],
    });
    const echo = camp.agents.find((a) => a.id === 'agent_echolight')!;
    const cygni = camp.agents.find((a) => a.id === 'agent_cygni')!;

    expect(evaluateRomanceEligibility(echo, cygni, false).eligible).toBe(false);

    const conv = buildPairConversation(echo, cygni, {
      affinityPoints: 50,
      romanceStage: 'none',
      context: 'break',
    });
    const joined = conv.lines.map((l) => l.text).join(' ');
    expect(joined).toContain('Davey');
    expect(joined).toContain('Tate');
    expect(joined.toLowerCase()).toContain('só do davey');
  });

  it('nunca repete a mesma frase entre iniciador e resposta em conversas cotidianas (stranger ou não)', () => {
    const camp = createInitialCampaign(1000, VICA_CALLS, { mode: 'skyfall' });
    const eddie = camp.agents.find((a) => a.id === 'agent_eddie')!;
    const nick = camp.agents.find((a) => a.id === 'agent_nick')!;

    const { conversation } = createOrganicConversation(
      camp.social,
      camp.agents,
      {
        initiator: eddie,
        target: nick,
        motive: 'curiosity_low_aff',
        topicDomain: 'everyday',
        topicLabel: 'rotina na base',
      },
      1,
      () => 0.1,
    );

    expect(conversation.turns.length).toBeGreaterThanOrEqual(2);
    const t1 = conversation.turns[0].text.toLowerCase();
    const t2 = conversation.turns[1].text.toLowerCase();
    expect(t1).not.toBe(t2);
    expect(t2).not.toContain('ainda tô pegando o ritmo dessa base');
  });

  it('nunca gera construções sem sentido como "mexendo com [verbo]" com everydayInterests', () => {
    expect(isInfinitiveVerbPhrase('checar se a Sam está bem')).toBe(true);
    expect(isInfinitiveVerbPhrase('afiar a espada no pátio')).toBe(true);
    expect(isInfinitiveVerbPhrase('jantar coletivo da base')).toBe(false);
    expect(isInfinitiveVerbPhrase('café preto puro')).toBe(false);

    const camp = createInitialCampaign(1000, VICA_CALLS, {
      mode: 'custom',
      customHeroIds: ['agent_tyler', 'agent_void', 'agent_headshot', 'agent_eddie', 'agent_nick'],
    });
    const tyler = camp.agents.find((a) => a.id === 'agent_tyler')!;
    const voidHero = camp.agents.find((a) => a.id === 'agent_void')!;

    for (const hero of [tyler, voidHero]) {
      const interests = HERO_SOCIAL_PROFILES[hero.id].dna.everydayInterests;
      for (const intr of interests) {
        const spent = formatInterestInSlot(intr, 'spending', hero);
        expect(spent).not.toMatch(/mexendo com (afiar|passar|bater|treinar|comparar|checar|provar)/i);
      }
      const utt = realizeSocialUtterance({
        speaker: hero,
        target: camp.agents.find((a) => a.id === 'agent_headshot'),
        intent: 'share_experience',
        subtext: {
          undercurrent: 'relaxed_ease',
          intensity: 0.2,
          avoidedHeroIds: [],
        },
        history: [],
        shiftNumber: 1,
        seed: 2,
      });
      expect(utt.text).not.toContain('mexendo com checar');
      expect(utt.text).not.toContain('mexendo com provar');
      expect(utt.text).not.toContain('mexendo com passar');
    }
  });

  it('Headshot sofre bullying de colegas brincalhões em baixa sinergia, é defendido por empáticos e o bullying para em alta sinergia', () => {
    const camp = createInitialCampaign(1000, VICA_CALLS, { mode: 'os_piores' });

    // Sinergia baixa (<30): Latex Man zoa Headshot, Headshot rebate ("MINDSET!!"), Pedro Pedreiro defende!
    const lowSyn = {
      ...camp,
      pairAffinities: setPairAffinity(camp.pairAffinities, 'agent_latex', 'agent_headshot', 5),
    };
    const lowRadio = generateMemoryDrivenRadioConversation(lowSyn, lowSyn.agents, 25_000, () => 0.1);
    expect(lowRadio).not.toBeNull();
    expect(lowRadio!.topicKey).toContain('radio_headshot_bullying');
    const lowText = lowRadio!.entries.map((e) => e.text).join(' ');
    expect(lowText).toContain('MINDSET');
    expect(lowRadio!.entries.some((e) => e.agentId === 'agent_pedro')).toBe(true);

    // Sinergia média (30-59): bullying suaviza e colega já se corrige para "Mindset"
    const midSyn = {
      ...camp,
      pairAffinities: {
        ...camp.pairAffinities,
        ...setPairAffinity(
          setPairAffinity(
            setPairAffinity({}, 'agent_latex', 'agent_headshot', 42),
            'agent_vladimpala',
            'agent_headshot',
            42,
          ),
          'agent_zumbi',
          'agent_headshot',
          42,
        ),
      },
    };
    const midRadio = generateMemoryDrivenRadioConversation(midSyn, midSyn.agents, 25_000, () => 0.1);
    expect(midRadio).not.toBeNull();
    expect(midRadio!.topicKey).toContain('radio_headshot_softening');

    // Sinergia alta (60+): bullying acaba completamente e todos respeitam "Mindset"
    const hiSyn = {
      ...camp,
      pairAffinities: {
        ...camp.pairAffinities,
        ...setPairAffinity(
          setPairAffinity({}, 'agent_latex', 'agent_headshot', 75),
          'agent_vladimpala',
          'agent_headshot',
          75,
        ),
      },
    };
    const hiRadio = generateMemoryDrivenRadioConversation(hiSyn, hiSyn.agents, 25_000, () => 0.1);
    expect(hiRadio).not.toBeNull();
    expect(hiRadio!.topicKey).toContain('radio_headshot_respect');
    const hiText = hiRadio!.entries.map((e) => e.text).join(' ');
    expect(hiText).toContain('Mindset');
  });
});
