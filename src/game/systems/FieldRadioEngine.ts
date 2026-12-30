import { clamp } from '../calculations/AgentStatsService';
import type {
  AgentState,
  CallInstance,
  CampaignState,
  ShiftChatterEntry,
  SocialIntelligenceState,
} from '../models/types';
import {
  getPairAffinity,
  getPairAffinityKey,
  setPairAffinity,
  syncAgentAffinitiesFromPairs,
} from './ProgressionService';
import {
  advancePairRomance,
  computePairPersonalityCompatibility,
  computeRomanceStage,
  evaluateRomanceEligibility,
  getCanonicalFamilyBond,
  getExclusivePartnerId,
  getRomanceRejectionLine,
  isExclusiveRomancePair,
} from './RomanceService';
import { buildPairConversation } from './PairDialogueBuilder';
import { applySatisfactionDelta } from './SatisfactionService';
import { createOrganicConversation } from './social/ConversationDirector';
import { classifyRivalryKind, getDirectedRelation } from './social/DirectedRelationService';
import { planCommunicativeIntent, planSocialInitiative } from './social/IntentPlanner';
import { getHeroUtteranceHistory, recordHeroUtterance } from './social/RepetitionGuard';
import { interpretHeroSubtext } from './social/SubtextInterpreter';
import {
  formatRemixIncompleteSpeech,
  interpretOperatorMessageForHero,
  realizeSocialUtterance,
} from './social/UtteranceRealizer';

export type RadioMessageIntent =
  | 'praise'
  | 'harsh_order'
  | 'check_status'
  | 'health_concern'
  | 'romance_flirt'
  | 'banter_joke'
  | 'apology_empathy'
  | 'tactical_plan'
  | 'general';

function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function classifyRadioIntent(rawText: string): RadioMessageIntent {
  const txt = normalizeText(rawText);
  if (/(namor|flert|beij|casal|apaixon|gosta d|shipp|crush|romanc|encontro|sair junto)/.test(txt)) {
    return 'romance_flirt';
  }
  if (/(desculp|perd|foi mal|sinto muito|triste|calma|respira|tudo bem|forca|estou aqui)/.test(txt)) {
    return 'apology_empathy';
  }
  if (/(ferid|machuc|sangr|saude|medico|dói|doi|descans|cansad|como voce ta|como vc ta|esta bem)/.test(txt)) {
    return 'health_concern';
  }
  if (/(parabens|mandou bem|otimo|excelente|incrivel|orgulho|brabo|mitou|bom trabalho|boa|valeu|obrigad|confio)/.test(txt)) {
    return 'praise';
  }
  if (/(acorda|foca|para de|larga|obedece|ordem|sem graca|chega|lento|erro|vacil|cobra|disciplina|serio)/.test(txt)) {
    return 'harsh_order';
  }
  if (/(status|posicao|relatorio|como esta|chegando|quanto falta|situacao|o que ta vendo|onde)/.test(txt)) {
    return 'check_status';
  }
  if (/(plano|estrategia|cuidado|flanco|recua|avanca|tatica|alvo|missao|boss|chefe)/.test(txt)) {
    return 'tactical_plan';
  }
  if (/(haha|kkk|rsrs|piada|engracad|cafe|biscoito|skol|musica|playlist|jogo|jogador|tela|quarta parede|zoeira)/.test(txt)) {
    return 'banter_joke';
  }
  return 'general';
}

function findMentionedHero(
  rawText: string,
  candidates: readonly AgentState[],
  excludeId?: string,
): AgentState | undefined {
  const txt = normalizeText(rawText);
  return candidates.find((ag) => {
    if (ag.id === excludeId) return false;
    const cod = normalizeText(ag.codename);
    const first = normalizeText(ag.name.split(' ')[0] ?? '');
    return (
      (cod.length >= 3 && txt.includes(cod)) ||
      (first.length >= 3 && txt.includes(first))
    );
  });
}

function getHeroCurrentMissionTitle(agent: AgentState, calls: readonly CallInstance[], state: CampaignState): string | null {
  const activeDispatch = state.dispatches.find(
    (d) =>
      d.assignments.some((a) => a.agentId === agent.id) &&
      calls.some(
        (c) =>
          c.id === d.callId &&
          (c.status === 'traveling' || c.status === 'working' || c.status === 'awaiting_complication'),
      ),
  );
  if (!activeDispatch) return null;
  const call = calls.find((c) => c.id === activeDispatch.callId);
  return call ? `"${call.title}" (${call.sector.name})` : null;
}

function applyCharacterSpeechQuirk(hero: AgentState, baseReply: string, mayaTranslation?: string): string {
  if (hero.id === 'agent_ervas') {
    return `"Ernesto Raimundo Venceslau Armando da Silva." — 🦜 Maya: "${mayaTranslation ?? baseReply}"`;
  }
  if (hero.id === 'agent_remix') {
    return formatRemixIncompleteSpeech(baseReply);
  }
  return baseReply;
}

interface HeroRadioReaction {
  reply: string;
  satDelta: number;
  trustDelta: number;
  respectDelta: number;
  kind: ShiftChatterEntry['kind'];
  affinityPartnerId?: string;
  affinityDelta?: number;
  romanceAttractionDelta?: number;
  recordUtterance?: {
    intent: import('../models/types').CommunicativeIntent;
    structureFamily: string;
    lexicalKey: string;
  };
}

function buildLiveHeroRadioReaction(
  hero: AgentState,
  intent: RadioMessageIntent,
  rawMessage: string,
  state: CampaignState,
  mentionedTeammate?: AgentState,
): HeroRadioReaction {
  const activeMission = getHeroCurrentMissionTitle(hero, state.calls, state);
  const subtext = interpretHeroSubtext(state.social, hero, state.agents, mentionedTeammate?.id);
  const history = getHeroUtteranceHistory(state.social, hero.id);

  // Caso especial: Vector espião antes da redenção
  if (hero.startsAsSpy && !hero.spyRedeemed) {
    if (intent === 'harsh_order') {
      return {
        reply: '"Abaixa o tom no meu ouvido, operador. Só estou nessa frequência porque ainda me convém."',
        satDelta: -3,
        trustDelta: -4,
        respectDelta: -2,
        kind: 'spy',
      };
    }
    return {
      reply: activeMission
        ? `"Recebido sobre ${activeMission}. Não precisa ficar checando minha coleira no rádio."`
        : '"Na escuta. Se não tiver nada útil sobre a minha irmã, libera o canal."',
      satDelta: intent === 'apology_empathy' ? 2 : 0,
      trustDelta: intent === 'apology_empathy' ? 3 : 0,
      respectDelta: 0,
      kind: 'spy',
    };
  }

  // Caso especial: Hai Nguyen "Dumbell" — humor + quebra da quarta parede em tempo real!
  if (hero.id === 'agent_hai') {
    if (intent === 'romance_flirt') {
      return {
        reply: mentionedTeammate
          ? `"Opa! O jogador tá tentando ativar rota de romance comigo e com ${mentionedTeammate.codename} AO VIVO no turno?! Segura esse mouse aí, cupido!"`
          : '"Calma aí, quem tá digitando no teclado! Minha única paquera agora é zerar a gravidade desse turno!"',
        satDelta: 4,
        trustDelta: 4,
        respectDelta: 2,
        kind: 'banter',
      };
    }
    if (intent === 'harsh_order') {
      return {
        reply: '"Eita, modo chefe rígido ativado! Relaxa, operador — eu prometo não quebrar a interface nem derrubar o prédio em cima do mapa tático!"',
        satDelta: -1,
        trustDelta: 0,
        respectDelta: 2,
        kind: 'banter',
      };
    }
    if (activeMission) {
      return {
        reply: `"Tô aqui em ${activeMission} deixando um caminhão mais leve que algodão-doce! E ei — você aí na tela, tá curtindo a minha barra de progresso?"`,
        satDelta: 4,
        trustDelta: 4,
        respectDelta: 3,
        kind: 'banter',
      };
    }
    return {
      reply: `"Na escuta, chefe! Inclusive, que legal que agora dá pra digitar no rádio ao vivo em vez daquelas falas repetidas — parabéns pro dev... quer dizer, pra VICA! Haha!"`,
      satDelta: 4,
      trustDelta: 5,
      respectDelta: 3,
      kind: 'banter',
    };
  }

  // Caso especial: Romance / Flerte no rádio (com exclusividade rigorosa, salvo código NOBOUNDS!)
  if (intent === 'romance_flirt') {
    const noBounds = Boolean(state.social?.noRomanceBounds);
    const exclId = noBounds ? null : getExclusivePartnerId(hero.id);
    const partnerInRoster = mentionedTeammate
      ? mentionedTeammate
      : exclId
        ? state.agents.find((a) => a.id === exclId)
        : undefined;

    if (partnerInRoster) {
      const elig = evaluateRomanceEligibility(hero, partnerInRoster, noBounds);
      if (!elig.eligible) {
        return {
          reply: getRomanceRejectionLine(hero, partnerInRoster.codename, partnerInRoster.gender),
          satDelta: elig.reason === 'exclusive_locked' ? -2 : -1,
          trustDelta: -1,
          respectDelta: 0,
          kind: 'banter',
        };
      }

      // Nay (Shifter) & Sofia (Shinigami Girl): ótima química, mas ambas tímidas!
      if (
        (hero.id === 'agent_crow' && partnerInRoster.id === 'agent_sofia') ||
        (hero.id === 'agent_sofia' && partnerInRoster.id === 'agent_crow')
      ) {
        return {
          reply:
            hero.id === 'agent_crow'
              ? '*toca a gola do uniforme, discretamente corada* "E-eu apenas aprecio a calma e a precisão da Sofia, operador... não exagere no rádio."'
              : '*desvia o olhar por um instante, voz baixa* "...A Nay é... diferente dos outros aqui. Ela não me olha com medo. Mas este canal é aberto, operador."',
          satDelta: 4,
          trustDelta: 4,
          respectDelta: 2,
          kind: 'romance',
          affinityPartnerId: partnerInRoster.id,
          affinityDelta: 5,
          romanceAttractionDelta: 8,
        };
      }

      // Cyberpunk: flerta fácil com homens de boa química (especialmente Tyler), mas fica tímida se ficar sério!
      if (hero.id === 'agent_cyberpunk' && partnerInRoster.gender === 'male') {
        const isTyler = partnerInRoster.id === 'agent_tyler';
        return {
          reply: isTyler
            ? '"Hihi, o Tyler todo bravinho me deixa elétrica atrás dessa tela... m-mas ei! Se ele olhar sério pra mim eu desligo a câmera na hora, tá?!"'
            : `"Haha, não consigo evitar, chefia — ${partnerInRoster.codename} tem um charme perigoso... só não inventa de falar de namoro sério que eu travo!"`,
          satDelta: 4,
          trustDelta: 3,
          respectDelta: 1,
          kind: 'romance',
          affinityPartnerId: partnerInRoster.id,
          affinityDelta: 5,
          romanceAttractionDelta: 7,
        };
      }

      const key = getPairAffinityKey(hero.id, partnerInRoster.id);
      const rel = state.social?.heroPairs?.[key];
      const aff = getPairAffinity(state.pairAffinities, hero.id, partnerInRoster.id);
      const stage = computeRomanceStage(hero, partnerInRoster, rel, aff, noBounds);

      if (isExclusiveRomancePair(hero.id, partnerInRoster.id)) {
        if (hero.id === 'agent_eddie') {
          return {
            reply:
              stage === 'dating'
                ? `"Haha, deixa a Scarlet ouvir você falando isso no canal aberto! Ela sabe que eu já sou todo dela mesmo ;)"`
                : stage === 'spark'
                  ? `"E-ei, operador, canal aberto! ...Mas admito que a Scarlet deixa qualquer turno mais quente."`
                  : `"Q-que isso no rádio, chefia?! A Scarlet tá na escuta!! *som de microfone batendo na mesa*"`,
            satDelta: 5,
            trustDelta: 4,
            respectDelta: 1,
            kind: 'romance',
            affinityPartnerId: partnerInRoster.id,
            affinityDelta: 5,
            romanceAttractionDelta: 8,
          };
        }
        if (hero.id === 'agent_ember') {
          return {
            reply:
              stage === 'dating'
                ? `"Tsc... cuida da central, operador. O Eddie já sabe muito bem o que eu sinto — e ninguém mais chega perto."`
                : `"Olha a boca nesse rádio... *tenta esconder um sorriso* Se o Eddie parar de tropeçar no fone, quem sabe depois do turno."`,
            satDelta: 4,
            trustDelta: 3,
            respectDelta: 2,
            kind: 'romance',
            affinityPartnerId: partnerInRoster.id,
            affinityDelta: 5,
            romanceAttractionDelta: 8,
          };
        }
        if (hero.id === 'agent_yuriko') {
          return {
            reply:
              stage === 'dating'
                ? `"...Este canal é tático, operador. Mas sim — se o Nick precisar de mim em qualquer setor, eu estarei lá."`
                : `"...Não misture frequência de combate com especulação pessoal. ...Mas o Nick é o único aqui em quem confio de olhos fechados."`,
            satDelta: stage === 'dating' ? 4 : 2,
            trustDelta: 3,
            respectDelta: 2,
            kind: 'romance',
            affinityPartnerId: partnerInRoster.id,
            affinityDelta: 5,
            romanceAttractionDelta: 8,
          };
        }
        if (hero.id === 'agent_nick') {
          return {
            reply:
              stage === 'dating'
                ? `"Haha, operador! A Yuriko vai me olhar feio depois, mas... ter ela ao meu lado muda tudo neste trabalho."`
                : `"O-opa, rádio aberto! Eu tenho um respeito imenso pela Yuriko — e... bom, você me pegou, ela é especial demais."`,
            satDelta: 5,
            trustDelta: 5,
            respectDelta: 2,
            kind: 'romance',
            affinityPartnerId: partnerInRoster.id,
            affinityDelta: 5,
            romanceAttractionDelta: 8,
          };
        }
      }

      return {
        reply: applyCharacterSpeechQuirk(
          hero,
          `"Haha, o operador virou cupido agora? Trabalhar com ${partnerInRoster.codename} realmente tem um clima diferente..."`,
          `Ele ficou sem graça quando você citou ${partnerInRoster.codename}!`,
        ),
        satDelta: 3,
        trustDelta: 2,
        respectDelta: 0,
        kind: 'romance',
        affinityPartnerId: partnerInRoster.id,
        affinityDelta: 4,
        romanceAttractionDelta: 6,
      };
    }

    // Flerte sem citar o par exclusivo
    if (exclId) {
      return {
        reply: getRomanceRejectionLine(hero),
        satDelta: -2,
        trustDelta: -1,
        respectDelta: 0,
        kind: 'banter',
      };
    }
  }

  // Caso especial: menção explícita a colega (incluindo laços familiares canônicos!)
  if (mentionedTeammate && intent !== 'romance_flirt') {
    const familyBond = getCanonicalFamilyBond(hero.id, mentionedTeammate.id);
    if (familyBond === 'parents_and_child_blake') {
      const isKid = hero.id === 'agent_tyler' || hero.id === 'agent_onfire';
      return {
        reply: isKid
          ? `"Espera... trabalhar lado a lado com ${mentionedTeammate.codename} tão jovem assim ainda dá um nó na minha cabeça! ${hero.id === 'agent_onfire' ? 'É tão estranho ver eles antes de tudo...' : 'Não vou deixar eles saberem demais sobre o futuro.'}"`
          : `"Espera aí, ${mentionedTeammate.codename} fica me olhando como se já me conhecesse há vinte anos... e por que tem tanta coisa parecida comigo e ${hero.id === 'agent_ember' ? 'com o Eddie' : 'com a Scarlet'}?!"`,
        satDelta: 3,
        trustDelta: 3,
        respectDelta: 2,
        kind: 'social',
        affinityPartnerId: mentionedTeammate.id,
        affinityDelta: 5,
      };
    }
    if (familyBond === 'father_and_son_reaver_kael') {
      return {
        reply:
          hero.id === 'agent_kael'
            ? '"...Eu não pedi pra dividir equipe com o Reaver. Minha mãe passou a vida inteira tentando me manter longe dele... mas admito que ele não parece o monstro das notícias."'
            : '"Reaver sente cheiro do próprio sangue em Kael... Kael tem medo de Reaver, mas Reaver nunca vai machucar o filhote!"',
        satDelta: 2,
        trustDelta: 3,
        respectDelta: 2,
        kind: 'social',
        affinityPartnerId: mentionedTeammate.id,
        affinityDelta: 4,
      };
    }
    if (familyBond === 'adoptive_father_son_davey_echolight') {
      return {
        reply:
          hero.id === 'agent_echolight'
            ? '"O Davey sempre foi o melhor pai adotivo que eu poderia ter — só não chama o Tate de pai na frente dele que ele surta na hora!"'
            : 'Davey: "Ver o Gabriel liderando desse jeito me enche de orgulho de pai!" — Tate: "Ei, pai é VOCÊ, Davey! Eu sou só o tio estiloso!"',
        satDelta: 4,
        trustDelta: 3,
        respectDelta: 3,
        kind: 'social',
        affinityPartnerId: mentionedTeammate.id,
        affinityDelta: 5,
      };
    }

    const relToMate = getDirectedRelation(state.social, hero.id, mentionedTeammate.id);
    const chosenIntent = planCommunicativeIntent(
      hero,
      mentionedTeammate,
      relToMate,
      subtext,
      state.social?.activeRadioConversation ?? undefined,
      history,
      Math.random,
      false,
    );
    const realized = realizeSocialUtterance({
      speaker: hero,
      target: mentionedTeammate,
      intent: chosenIntent,
      relSpeakerToTarget: relToMate,
      subtext,
      history,
      shiftNumber: state.shiftNumber,
      seed: rawMessage.length,
    });
    const compat = computePairPersonalityCompatibility(
      hero.id,
      mentionedTeammate.id,
      state.social?.heroPairs?.[getPairAffinityKey(hero.id, mentionedTeammate.id)],
    );
    return {
      reply: realized.text,
      satDelta: 2,
      trustDelta: 2,
      respectDelta: 1,
      kind: chosenIntent === 'provoke' || chosenIntent === 'disagree' ? 'conflict' : 'social',
      affinityPartnerId: mentionedTeammate.id,
      affinityDelta: compat.score >= 64 ? 3 : 1,
      recordUtterance: {
        intent: realized.intent,
        structureFamily: realized.structureFamily,
        lexicalKey: realized.lexicalKey,
      },
    };
  }

  // Interpretação completa e não-padronizada da fala do Operador (DNA × Subtexto × Relação com Operador × Anti-Repetição!)
  const opInterp = interpretOperatorMessageForHero({
    hero,
    operatorIntent: intent,
    rawMessage,
    opRel: state.social?.operatorRelations?.[hero.id],
    subtext,
    history,
    activeMissionTitle: activeMission,
    shiftNumber: state.shiftNumber,
  });

  return {
    reply: opInterp.utterance.text,
    satDelta: opInterp.satDelta,
    trustDelta: opInterp.trustDelta,
    respectDelta: opInterp.respectDelta,
    kind: opInterp.kind,
    recordUtterance: {
      intent: opInterp.utterance.intent,
      structureFamily: opInterp.utterance.structureFamily,
      lexicalKey: opInterp.utterance.lexicalKey,
    },
  };
}

/**
 * Transmite uma mensagem ao vivo do Operador no Rádio de Campo durante o Turno,
 * gerando respostas reativas imediatas e atualizando moral, confiança, afinidade e romance.
 */
export function sendOperatorRadioMessage(
  state: CampaignState,
  targetAgentId: string | 'all',
  rawMessage: string,
): { state: CampaignState; ok: boolean; error?: string } {
  const trimmed = rawMessage.trim();
  if (!trimmed) {
    return { state, ok: false, error: 'Digite uma mensagem para transmitir no rádio.' };
  }

  const activeSet = new Set(state.activeShiftHeroIds ?? state.agents.map((a) => a.id));
  const onDutyAgents = state.agents.filter(
    (a) => activeSet.has(a.id) && a.availabilityStatus !== 'downed',
  );
  if (onDutyAgents.length === 0) {
    return { state, ok: false, error: 'Nenhum herói ativo no rádio neste momento.' };
  }

  const intent = classifyRadioIntent(trimmed);
  const mentionedHero = findMentionedHero(trimmed, onDutyAgents);

  // Selecionar quem responde: herói específico, herói mencionado no texto, ou 1-2 heróis em plantão
  let responders: AgentState[] = [];
  if (targetAgentId !== 'all') {
    const exact = onDutyAgents.find((a) => a.id === targetAgentId);
    if (!exact) {
      return { state, ok: false, error: 'Herói selecionado não está disponível na frequência.' };
    }
    responders = [exact];
  } else if (mentionedHero) {
    responders = [mentionedHero];
  } else {
    // Escolhe 1 herói contextualmente relevante (em campo ou mais comunicativo / ferido / líder)
    const inField = onDutyAgents.filter(
      (a) => a.availabilityStatus === 'traveling' || a.availabilityStatus === 'working',
    );
    const injured = onDutyAgents.filter((a) => a.injuryLevel > 0);
    const pool =
      intent === 'health_concern' && injured.length > 0
        ? injured
        : inField.length > 0
          ? inField
          : onDutyAgents;
    const idx = Math.abs(Math.floor(state.clockMs / 1000) + trimmed.length) % pool.length;
    responders = [pool[idx]];
  }

  const targetLabel =
    targetAgentId === 'all'
      ? 'OPERADOR → EQUIPE'
      : `OPERADOR → ${responders[0].codename.toUpperCase()}`;

  const opEntry: ShiftChatterEntry = {
    id: `op_radio_${state.clockMs}_${Math.floor(Math.random() * 10000)}`,
    shiftNumber: state.shiftNumber,
    timestampMs: state.clockMs,
    agentId: 'operator',
    codename: targetLabel,
    accentColor: '#38bdf8',
    text: `"${trimmed}"`,
    kind: 'operator_radio',
  };

  const nextEntries: ShiftChatterEntry[] = [opEntry];
  let nextAgents = [...state.agents];
  let nextPairs = { ...state.pairAffinities };
  let nextSocial: SocialIntelligenceState = {
    ...state.social,
    operatorRelations: { ...state.social.operatorRelations },
    heroPairs: { ...state.social.heroPairs },
  };
  const lastEffectMap = { ...(state.lastRadioEffectMsByHero ?? {}) };

  for (const hero of responders) {
    const otherMentioned = findMentionedHero(trimmed, state.agents, hero.id);
    const reaction = buildLiveHeroRadioReaction(hero, intent, trimmed, state, otherMentioned);

    if (reaction.recordUtterance) {
      nextSocial = recordHeroUtterance(nextSocial, hero.id, {
        intent: reaction.recordUtterance.intent,
        structureFamily: reaction.recordUtterance.structureFamily,
        topicDomain: intent === 'romance_flirt' ? 'relationship' : 'everyday',
        lexicalKey: reaction.recordUtterance.lexicalKey,
        shiftNumber: state.shiftNumber,
      });
    }

    nextEntries.push({
      id: `hero_radio_${hero.id}_${state.clockMs}_${Math.floor(Math.random() * 10000)}`,
      shiftNumber: state.shiftNumber,
      timestampMs: state.clockMs,
      agentId: hero.id,
      codename: hero.codename,
      accentColor: hero.portraitPlaceholder.accentColor,
      text: reaction.reply,
      kind: reaction.kind,
    });

    // Ciúme instantâneo da Yuriko se alguém tentar flertar/empurrar romance pro Nick com outra pessoa (exceto se NOBOUNDS estiver ativo)!
    if (
      !state.social?.noRomanceBounds &&
      intent === 'romance_flirt' &&
      hero.id === 'agent_nick' &&
      otherMentioned &&
      otherMentioned.id !== 'agent_yuriko'
    ) {
      const yurikoOnDuty = onDutyAgents.find((a) => a.id === 'agent_yuriko');
      if (yurikoOnDuty) {
        if (reaction.recordUtterance) {
      nextSocial = recordHeroUtterance(nextSocial, hero.id, {
        intent: reaction.recordUtterance.intent,
        structureFamily: reaction.recordUtterance.structureFamily,
        topicDomain: intent === 'romance_flirt' ? 'relationship' : 'everyday',
        lexicalKey: reaction.recordUtterance.lexicalKey,
        shiftNumber: state.shiftNumber,
      });
    }

    nextEntries.push({
          id: `yuriko_jealous_${state.clockMs}_${Math.floor(Math.random() * 10000)}`,
          shiftNumber: state.shiftNumber,
          timestampMs: state.clockMs,
          agentId: yurikoOnDuty.id,
          codename: yurikoOnDuty.codename,
          accentColor: yurikoOnDuty.portraitPlaceholder.accentColor,
          text: `"Mantenha distância do Nick, ${otherMentioned.codename} — e operador, não teste minha paciência nesse canal."`,
          kind: 'conflict',
        });
      }
    }

    // Cooldown suave de 18s de simulação por herói para efeitos mecânicos (evita farm infinito sem travar conversa!)
    const prevEffectMs = lastEffectMap[hero.id] ?? -999_999;
    const canApplyEffects = state.clockMs - prevEffectMs >= 18_000 || reaction.satDelta < 0;

    if (canApplyEffects) {
      lastEffectMap[hero.id] = state.clockMs;
      if (reaction.satDelta !== 0) {
        nextAgents = nextAgents.map((ag) =>
          ag.id === hero.id
            ? applySatisfactionDelta(ag, reaction.satDelta, state.facilities).updatedAgent
            : ag,
        );
      }

      if (nextSocial) {
        const curOp = nextSocial.operatorRelations[hero.id];
        if (curOp) {
          nextSocial.operatorRelations[hero.id] = {
            ...curOp,
            leadershipTrust: clamp(curOp.leadershipTrust + reaction.trustDelta, 0, 100),
            professionalRespect: clamp(curOp.professionalRespect + reaction.respectDelta, 0, 100),
            closeness: clamp(curOp.closeness + (reaction.satDelta > 0 ? 3 : -1), 0, 100),
          };
        }
      }

      if (reaction.affinityPartnerId && reaction.affinityDelta && reaction.affinityDelta > 0) {
        const partner = nextAgents.find((a) => a.id === reaction.affinityPartnerId);
        if (partner) {
          const curPts = getPairAffinity(nextPairs, hero.id, partner.id);
          const updatedPts = Math.min(100, curPts + reaction.affinityDelta);
          nextPairs = setPairAffinity(nextPairs, hero.id, partner.id, updatedPts);
          nextAgents = syncAgentAffinitiesFromPairs(nextAgents, nextPairs);

          if (nextSocial && reaction.romanceAttractionDelta) {
            const romRes = advancePairRomance(
              nextSocial,
              hero,
              partner,
              updatedPts,
              reaction.romanceAttractionDelta,
              state.shiftNumber,
            );
            nextSocial = romRes.social;
            if (romRes.accepted && romRes.newStage === 'dating' && romRes.previousStage !== 'dating') {
              if (reaction.recordUtterance) {
      nextSocial = recordHeroUtterance(nextSocial, hero.id, {
        intent: reaction.recordUtterance.intent,
        structureFamily: reaction.recordUtterance.structureFamily,
        topicDomain: intent === 'romance_flirt' ? 'relationship' : 'everyday',
        lexicalKey: reaction.recordUtterance.lexicalKey,
        shiftNumber: state.shiftNumber,
      });
    }

    nextEntries.push({
                id: `rom_radio_${hero.id}_${partner.id}_${state.clockMs}`,
                shiftNumber: state.shiftNumber,
                timestampMs: state.clockMs,
                agentId: hero.id,
                codename: `${hero.codename} ❤️ ${partner.codename}`,
                accentColor: '#f43f5e',
                text: `O clima no rádio selou de vez: ${hero.codename} e ${partner.codename} entraram oficialmente em um relacionamento romântico!`,
                kind: 'romance',
              });
            }
          }
        }
      }
    }
  }

  // Mais recentes primeiro no feed ao vivo e adicionados ao histórico completo
  const reversedNew = [...nextEntries].reverse();
  return {
    ok: true,
    state: {
      ...state,
      agents: nextAgents,
      pairAffinities: nextPairs,
      social: nextSocial,
      lastRadioEffectMsByHero: lastEffectMap,
      shiftChatter: [...reversedNew, ...state.shiftChatter].slice(0, 80),
      shiftHistoryLog: [...(state.shiftHistoryLog ?? []), ...nextEntries].slice(-300),
    },
  };
}

/**
 * Gera falas dinâmicas baseadas em ACONTECIMENTOS REAIS do turno (despacho, resultado, ferimento, romance)
 * — substituindo completamente as antigas falas pré-programadas aleatórias de espera!
 */
export function buildEventReactiveRadioEntry(
  agents: readonly AgentState[],
  pairAffinities: Record<string, number>,
  social: SocialIntelligenceState | undefined,
  clockMs: number,
  shiftNumber: number,
  event:
    | { type: 'dispatch'; agentIds: string[]; callTitle: string; sectorName: string }
    | { type: 'mission_outcome'; agentIds: string[]; callTitle: string; success: boolean; injuredIds: string[] },
): ShiftChatterEntry | null {
  const team = event.agentIds
    .map((id) => agents.find((a) => a.id === id))
    .filter((a): a is AgentState => Boolean(a));
  if (team.length === 0) return null;

  const id = `evt_radio_${clockMs}_${Math.floor(Math.random() * 10000)}`;

  if (event.type === 'dispatch') {
    // Reação dinâmica de QUALQUER casal ativo (dating/spark) ou par exclusivo quando despachados juntos!
    if (team.length >= 2) {
      const noBounds = Boolean(social?.noRomanceBounds);
      for (let i = 0; i < team.length; i++) {
        for (let j = i + 1; j < team.length; j++) {
          const a = team[i];
          const b = team[j];
          const key = getPairAffinityKey(a.id, b.id);
          const rel = social?.heroPairs?.[key];
          const aff = getPairAffinity(pairAffinities, a.id, b.id);
          const stage = computeRomanceStage(a, b, rel, aff, noBounds);
          const dirAB = getDirectedRelation(social, a.id, b.id, aff);
          const dirBA = getDirectedRelation(social, b.id, a.id, aff);
          const isHostile =
            classifyRivalryKind(dirAB) === 'hostile' || classifyRivalryKind(dirBA) === 'hostile';

          if (isHostile) {
            return {
              id,
              shiftNumber,
              timestampMs: clockMs,
              agentId: a.id,
              codename: `💢 ${a.codename} vs ${b.codename}`,
              accentColor: '#f43f5e',
              text: `${a.codename}: "Tinha mesmo que me colocar com ${b.codename} em ${event.callTitle}, operador?" — ${b.codename}: "Fica no seu canto que eu resolvo o meu lado."`,
              kind: 'conflict',
            };
          }

          if (stage === 'none' && !isExclusiveRomancePair(a.id, b.id)) continue;

          const conv = buildPairConversation(a, b, {
            relation: rel,
            affinityPoints: aff,
            romanceStage: stage,
            noBounds,
            context: 'dispatch',
            callTitle: event.callTitle,
            variationIndex: Math.floor(clockMs / 1000) + shiftNumber,
          });
          const mergedText = conv.lines
            .map((l) => `${l.speakerName}: ${l.text}`)
            .join(' — ');
          return {
            id,
            shiftNumber,
            timestampMs: clockMs,
            agentId: a.id,
            codename:
              stage === 'dating'
                ? `❤️ ${a.codename} ⇄ ${b.codename}`
                : stage === 'spark'
                  ? `💘 ${a.codename} ⇄ ${b.codename}`
                  : `${a.codename} ⇄ ${b.codename}`,
            accentColor: stage === 'dating' ? '#f43f5e' : a.portraitPlaceholder.accentColor,
            text: mergedText,
            kind: stage === 'dating' ? 'romance' : 'flirt',
          };
        }
      }
    }

    const lead = team[0];
    const mateNames = team.slice(1).map((m) => m.codename).join(' e ');
    const teamTag = mateNames ? ` com ${mateNames}` : '';
    const line =
      lead.id === 'agent_hai'
        ? `"Indo pra "${event.callTitle}"${teamTag}! Ei jogador, já prepara o dedo que essa aqui vai ser fácil demais!"`
        : applyCharacterSpeechQuirk(
            lead,
            `"Deslocando para "${event.callTitle}" (${event.sectorName})${teamTag}. Rádio aberto, operador!"`,
            `Ele tá correndo pra "${event.callTitle}"${teamTag}!`,
          );

    return {
      id,
      shiftNumber,
      timestampMs: clockMs,
      agentId: lead.id,
      codename: lead.codename,
      accentColor: lead.portraitPlaceholder.accentColor,
      text: line,
      kind: 'dispatch',
    };
  }

  // Reação ao resultado real da missão (sucesso, falha ou ferimento!)
  const injuredHero = event.injuredIds
    .map((iid) => team.find((a) => a.id === iid))
    .find((a): a is AgentState => Boolean(a));

  if (injuredHero) {
    return {
      id,
      shiftNumber,
      timestampMs: clockMs,
      agentId: injuredHero.id,
      codename: injuredHero.codename,
      accentColor: injuredHero.portraitPlaceholder.accentColor,
      text: applyCharacterSpeechQuirk(
        injuredHero,
        `"Argh... tomei um golpe pesado em "${event.callTitle}". Voltando pra base — fala comigo no rádio se precisar."`,
        `Ele se machucou feio em "${event.callTitle}" e tá voltando mancando!`,
      ),
      kind: 'conflict',
    };
  }

  const lead = team[0];
  if (event.success) {
    return {
      id,
      shiftNumber,
      timestampMs: clockMs,
      agentId: lead.id,
      codename: lead.codename,
      accentColor: lead.portraitPlaceholder.accentColor,
      text:
        lead.id === 'agent_hai'
          ? `"Missão "${event.callTitle}" concluída! Olha o XP e a verba subindo ali em cima — sou ou não sou o melhor custo-benefício desse elenco?"`
          : applyCharacterSpeechQuirk(
              lead,
              `"Ocorrência "${event.callTitle}" resolvida! Retornando à base VICA."`,
              `Ele mandou ver e resolveu "${event.callTitle}"!`,
            ),
      kind: 'dispatch',
    };
  }

  return {
    id,
    shiftNumber,
    timestampMs: clockMs,
    agentId: lead.id,
    codename: lead.codename,
    accentColor: lead.portraitPlaceholder.accentColor,
    text:
      lead.id === 'agent_hai'
        ? `"Ei, que RNG cruel em "${event.callTitle}"!! Juro que eu apertei os botões certos aqui!"`
        : applyCharacterSpeechQuirk(
            lead,
            `"Droga... não conseguimos conter "${event.callTitle}" a tempo. Retornando pra reagrupar."`,
            `Ele voltou bem chateado porque "${event.callTitle}" escapou!`,
          ),
    kind: 'conflict',
  };
}


/**
 * Gera conversas espontâneas e NÃO-REPETITIVAS no Rádio de Campo durante o turno,
 * motivadas por MEMÓRIAS REAIS, acontecimentos recentes do turno e laços canônicos da equipe
 * (tanto herói ↔ herói quanto herói → Operador!).
 */
export function generateMemoryDrivenRadioConversation(
  state: CampaignState,
  activeShiftAgents: readonly AgentState[],
  clockMs: number,
  randomFn: () => number,
): { entries: ShiftChatterEntry[]; topicKey: string } | null {
  const onDuty = activeShiftAgents.filter((a) => a.availabilityStatus !== 'downed');
  if (onDuty.length === 0) return null;

  const usedTopics = new Set(state.social?.recentTopicKeys ?? []);
  const byId = new Map(onDuty.map((a) => [a.id, a]));
  const makeEntry = (
    agent: AgentState,
    text: string,
    kind: ShiftChatterEntry['kind'],
    offsetIdx: number,
  ): ShiftChatterEntry => ({
    id: `spont_${agent.id}_${clockMs}_${offsetIdx}_${Math.floor(randomFn() * 9999)}`,
    shiftNumber: state.shiftNumber,
    timestampMs: clockMs + offsetIdx,
    agentId: agent.id,
    codename: agent.codename,
    accentColor: agent.portraitPlaceholder.accentColor,
    text,
    kind,
  });

  // 1) Tyler / Sam ("On Fire") encontrando versões jovens dos pais (Eddie / Scarlet) em Campanha Livre/Aleatória
  const kidsBlake = [byId.get('agent_tyler'), byId.get('agent_onfire')].filter(
    (a): a is AgentState => Boolean(a),
  );
  const parentsBlake = [byId.get('agent_eddie'), byId.get('agent_ember')].filter(
    (a): a is AgentState => Boolean(a),
  );
  if (kidsBlake.length > 0 && parentsBlake.length > 0) {
    const kid = kidsBlake[0];
    const parent = parentsBlake[0];
    const topicKey = `radio_blake_young_${kid.id}_${parent.id}`;
    if (!usedTopics.has(topicKey)) {
      if (kid.id === 'agent_onfire' && parent.id === 'agent_ember') {
        return {
          topicKey,
          entries: [
            makeEntry(
              kid,
              '"Espera... mãe?! Você ainda tava usando essa jaqueta e fumando nessa época?! Que bizarro ver você tão jovem assim!"',
              'social',
              0,
            ),
            makeEntry(
              parent,
              '*quase derruba o cigarro* "C-como é que é?! Eu não sou mãe de ninguém, garota! ...Espera, por que esse violino tem a mesma energia que eu e o Eddie?!"',
              'social',
              1,
            ),
          ],
        };
      }
      return {
        topicKey,
        entries: [
          makeEntry(
            kid,
            parent.id === 'agent_eddie'
              ? `"Olhar pro meu pai jovem sem uma única ruga e com esse fone retrô tá dando curto-circuito na minha cabeça..."`
              : `"Espera... mãe, você era ainda mais ácida nessa idade? É estranho demais lutar ao seu lado assim."`,
            'social',
            0,
          ),
          makeEntry(
            parent,
            parent.id === 'agent_eddie'
              ? `"Ôpa, calma lá, ${kid.codename}! 'PAI'?! Eu mal terminei de pagar meu fone novo! ...Peraí, você tem os olhos da Scarlet?!"`
              : `"Ei! Quem você tá chamando de mãe no canal aberto?! ...Espera, esse sobrenome Blake... nem brinca comigo!"`,
            'social',
            1,
          ),
        ],
      };
    }
  }

  // 2) Min-Jun Kael & Reaver (Pai & Filho!)
  const kael = byId.get('agent_kael');
  const reaver = byId.get('agent_reaver');
  if (kael && reaver) {
    const topicKey = `radio_kael_reaver_t${Math.ceil(state.shiftNumber / 3)}`;
    if (!usedTopics.has(topicKey)) {
      return {
        topicKey,
        entries: [
          makeEntry(
            kael,
            '"...Não se aproxima demais de mim no campo, Reaver. Minha mãe passou a vida inteira tentando me manter longe de tudo que você representa."',
            'social',
            0,
          ),
          makeEntry(
            reaver,
            '"Reaver sente o mesmo sangue forte em Kael... Reaver era fera antes. Agora Reaver tenta aprender a ser bom... para proteger o filhote."',
            'social',
            1,
          ),
        ],
      };
    }
  }

  // 2b) Gabriel Acker ("Echolight") & Davey/Cygni (Pai adotivo = SÓ Davey, NÃO Tate!)
  const echo = byId.get('agent_echolight');
  const cygni = byId.get('agent_cygni');
  if (echo && cygni) {
    const topicKey = `radio_davey_echo_adoptive_t${Math.ceil(state.shiftNumber / 3)}`;
    if (!usedTopics.has(topicKey)) {
      return {
        topicKey,
        entries: [
          makeEntry(
            echo,
            '"Ei Davey, ainda é maluco operar lado a lado com o meu pai adotivo no auge da juventude! Valeu por sempre ter acreditado em mim."',
            'social',
            0,
          ),
          makeEntry(
            cygni,
            'Davey: "Puxa, Gabriel... eu fico todo emocionado ouvindo isso!" — Tate: "Ôpa, só esclarecendo pro rádio inteiro: filho adotivo SÓ do Davey, beleza?! Eu sou o tio maneiro na cabeça dele!"',
            'banter',
            1,
          ),
        ],
      };
    }
  }

  // 2c) Dinâmica de Bullying / Apoio com Robson Junior ("Headshot" / "Mindset") no comunicador!
  // Personalidades brincalhonas/sarcásticas zoam enquanto a sinergia é baixa; empáticos o defendem;
  // conforme a sinergia sobe (30+ suaviza, 60+ para completamente e passam a chamá-lo de Mindset!).
  const headshot = byId.get('agent_headshot');
  if (headshot && onDuty.length >= 2) {
    const teaserIds = new Set([
      'agent_latex',
      'agent_vladimpala',
      'agent_cornelio',
      'agent_cyberpunk',
      'agent_ember',
      'agent_void',
      'agent_eddie',
      'agent_zap',
      'agent_espremedor',
      'agent_focototal',
      'agent_vector',
    ]);
    const empatheticIds = new Set([
      'agent_pedro',
      'agent_onfire',
      'agent_nick',
      'agent_echolight',
      'agent_sofia',
      'agent_ruptura',
      'agent_singularidade',
      'agent_remix',
      'agent_hai',
      'agent_antonella',
    ]);

    const otherAgents = onDuty.filter((a) => a.id !== 'agent_headshot');
    const teasers = otherAgents.filter((a) => teaserIds.has(a.id));
    const defenders = otherAgents.filter((a) => empatheticIds.has(a.id));

    if (teasers.length > 0) {
      const teaser = teasers[(state.shiftNumber + Math.floor(clockMs / 25000)) % teasers.length];
      const aff = getPairAffinity(state.pairAffinities, teaser.id, 'agent_headshot');
      const stageTag = aff >= 60 ? 'respect' : aff >= 30 ? 'softening' : 'bullying';
      const topicKey = `radio_headshot_${stageTag}_${teaser.id}_t${state.shiftNumber}`;

      if (!usedTopics.has(topicKey)) {
        if (stageTag === 'bullying') {
          const bullyLines: Record<string, string> = {
            agent_latex: '"Aê HEADSHOT! Cuidado pra não entortar o pescoço carregando esse cabeção de planilha no corredor, haha!"',
            agent_vladimpala: '"*Hic!* Ô Headshot, se eu jogar uma pedra pro alto ela entra em órbita da tua testa? Hahaha!"',
            agent_cornelio: '"Hmph! Mesmo com 30 centímetros eu imponho mais respeito que o tal do \'Headshot\' e seus óculos de nerd!"',
            agent_cyberpunk: '"Hihi, acabei de renomear o seu login da VICA pra HEADSHOT_NERD.exe, docinho — de nada~"',
            agent_ember: '"Relaxa aí, Headshot, a gente sabe que sua única arma em campo é apontar a prancheta pros vilões."',
            agent_void: '"Fica fora da minha linha, Headshot — ninguém aqui pediu palestra de estatística no meio do turno."',
            agent_eddie: '"Haha, calma aí Headshot! Prometo não deixar o grave do fone bagunçar seu penteado de biblioteca!"',
            agent_zap: '"EAE HEADSHOT!! Se você piscar eu já dei três voltas no quarteirão antes de você terminar a conta!"',
            agent_espremedor: '"Pelo menos o meu apelido fui eu que escolhi, né Headshot?! Haha, brinks... mais ou menos!"',
            agent_focototal: '"Ô Headshot, juro que tô tentando mirar no vilão, mas o brilho dos teus óculos tá me distraindo!"',
            agent_vector: '"Tsc... sai da frequência, Headshot. Teoria de escritório não acompanha velocidade real."',
          };
          const entries: ShiftChatterEntry[] = [
            makeEntry(
              teaser,
              bullyLines[teaser.id] ?? `"Ei Headshot, larga essa planilha um segundo e tenta acompanhar o ritmo do pessoal!"`,
              'banter',
              0,
            ),
            makeEntry(
              headshot,
              '"PELA MILÉSIMA VEZ, O MEU CODINOME É MINDSET!! Eu não escolhi \'Headshot\' — e meus cálculos são o único motivo de esse esquadrão ainda estar de pé!"',
              'conflict',
              1,
            ),
          ];
          if (defenders.length > 0) {
            const def = defenders[0];
            const defendText =
              def.id === 'agent_pedro'
                ? '"Ôpa, pega leve com o garoto! Eu só chamo ele de Mindset — sem o QI dele a gente já tinha quebrado a parede errada!"'
                : def.id === 'agent_onfire'
                  ? '"Ei, não precisa pegar no pé dele! Eu acho Mindset um nome super legal, Robson!"'
                  : `"Deixa ele em paz, ${teaser.codename}. O trabalho do Mindset aqui vale ouro pro time."`;
            entries.push(
              makeEntry(
                def,
                applyCharacterSpeechQuirk(def, defendText, 'Ele defendeu o Mindset e pediu respeito!'),
                'social',
                2,
              ),
            );
          }
          return { topicKey, entries };
        }

        if (stageTag === 'softening') {
          return {
            topicKey,
            entries: [
              makeEntry(
                teaser,
                `"Valeu pela rota alternativa, Head— opa, quer dizer... Mindset. Foi mal, força do hábito — mas tua leitura salvou a gente agora."`,
                'social',
                0,
              ),
              makeEntry(
                headshot,
                '"E-espera... você se corrigiu sozinho e me chamou de Mindset?! ...Anotado no meu caderno. Obrigado, de verdade!"',
                'social',
                1,
              ),
            ],
          };
        }

        // stageTag === 'respect' (Sinergia 60+: o bullying acabou completamente!)
        return {
          topicKey,
          entries: [
            makeEntry(
              teaser,
              `"Chega de apelido idiota — pode falar a próxima jogada, Mindset. Você provou faz tempo que é o cérebro desse esquadrão."`,
              'social',
              0,
            ),
            makeEntry(
              headshot,
              `"Valeu demais, ${teaser.codename}! Ouvir vocês me chamando de Mindset no canal aberto finalmente faz tudo valer a pena!"`,
              'social',
              1,
            ),
          ],
        };
      }
    } else if (defenders.length > 0) {
      const def = defenders[state.shiftNumber % defenders.length];
      const topicKey = `radio_headshot_support_${def.id}_t${state.shiftNumber}`;
      if (!usedTopics.has(topicKey)) {
        return {
          topicKey,
          entries: [
            makeEntry(
              def,
              applyCharacterSpeechQuirk(
                def,
                def.id === 'agent_pedro'
                  ? '"Ô Mindset, trouxe um cafezinho coado pra você! Fica tranquilo que aqui comigo ninguém te chama daquele apelido chato não."'
                  : `"Seus cálculos no último chamado foram impecáveis, Mindset. A equipe tem sorte de ter você no rádio."`,
                'Ele elogiou os cálculos do Mindset!',
              ),
              'social',
              0,
            ),
            makeEntry(
              headshot,
              `"Muito obrigado, ${def.codename}! Trabalhar com quem respeita meu nome real muda o turno inteiro!"`,
              'social',
              1,
            ),
          ],
        };
      }
    }
  }
  const ember = byId.get('agent_ember');
  const eddie = byId.get('agent_eddie');
  const sofia = byId.get('agent_sofia');
  if (ember && eddie && sofia) {
    const eddieSofiaAff = getPairAffinity(state.pairAffinities, 'agent_eddie', 'agent_sofia');
    const topicKey = `radio_scarlet_sofia_jealousy_cycle_${Math.floor(state.shiftNumber / 4)}`;
    if (eddieSofiaAff >= 35 && !usedTopics.has(topicKey) && randomFn() < 0.45) {
      return {
        topicKey,
        entries: [
          makeEntry(
            ember,
            '"Curioso como você e a Sofia estão super sincronizados ultimamente, né Eddie? Só não esquece quem realmente esquenta esse esquadrão."',
            'social',
            0,
          ),
          makeEntry(
            eddie,
            '"Haha, relaxa, Scarlet! A Sofia salvou minha pele no campo, mas você sabe perfeitamente que só existe uma dona do meu coração."',
            'romance',
            1,
          ),
          makeEntry(
            sofia,
            '"...Não tenho interesse algum no seu namorado, Scarlet. Apenas garanto que ele não morra antes da hora."',
            'social',
            2,
          ),
        ],
      };
    }
  }

  // 4) Cyberpunk (Simbionte) flertando com Nick -> Nick recusa + Yuriko fica ciumenta!
  const cyber = byId.get('agent_cyberpunk');
  const nick = byId.get('agent_nick');
  const yuriko = byId.get('agent_yuriko');
  if (cyber && nick && yuriko) {
    const topicKey = `radio_yuriko_jealous_cyber_nick`;
    if (!usedTopics.has(topicKey)) {
      return {
        topicKey,
        entries: [
          makeEntry(
            cyber,
            '"Ei capitãozinho~ Tô adorando essa sua postura de líder no monitor... que tal um treino privado depois?"',
            'flirt',
            0,
          ),
          makeEntry(
            nick,
            '"O-opa, agradeço a brincadeira, Cyberpunk, mas meu coração já tem dona aqui!"',
            'banter',
            1,
          ),
          makeEntry(
            yuriko,
            '"Se o seu avatar encostar um pixel a mais no Nick, Cyberpunk, eu pessoalmente vou encontrar o seu servidor e cortar os cabos."',
            'conflict',
            2,
          ),
        ],
      };
    }
  }

  // 5) Cyberpunk (Simbionte) flertando com Tyler (ou outro masculino compatível) — e ficando tímida quando fica sério!
  if (cyber) {
    const tyler = byId.get('agent_tyler');
    const maleCandidate =
      tyler ??
      onDuty.find(
        (m) =>
          m.id !== cyber.id &&
          (state.social?.noRomanceBounds ||
            (m.gender === 'male' &&
              m.id !== 'agent_eddie' &&
              m.id !== 'agent_nick' &&
              m.id !== 'agent_ervas')) &&
          evaluateRomanceEligibility(cyber, m, Boolean(state.social?.noRomanceBounds)).eligible,
      );
    if (maleCandidate) {
      const topicKey = `radio_cyber_symbiont_${maleCandidate.id}`;
      if (!usedTopics.has(topicKey)) {
        return {
          topicKey,
          entries: [
            makeEntry(
              cyber,
              maleCandidate.id === 'agent_tyler'
                ? '"Hihi, Tyler todo sério afiando a espada... quase frita meus circuitos olhando pra você~"'
                : `"Ei ${maleCandidate.codename}, adorei a sua performance hoje — tô pensando em te mandar uns atalhos VIP..."`,
              'flirt',
              0,
            ),
            makeEntry(
              maleCandidate,
              maleCandidate.id === 'agent_tyler'
                ? '"...Se você aparecer pessoalmente em vez de provocar por tela, a gente conversa, Cyberpunk." — Cyberpunk: "E-ei!! Pera aí, não era pra responder tão sério! *avatar cora e minimiza*"'
                : `"Se quiser conversar sem o avatar de piada depois do turno, tô por aqui." — Cyberpunk: "H-hmph! T-tá bom, deixa eu voltar pros servidores!"`,
              'romance',
              1,
            ),
          ],
        };
      }
    }
  }

  // 6) Nay (Shifter) & Sofia (Shinigami Girl) — química boa, ambas tímidas!
  const crow = byId.get('agent_crow');
  if (crow && sofia) {
    const topicKey = `radio_nay_sofia_shy_t${Math.ceil(state.shiftNumber / 3)}`;
    if (!usedTopics.has(topicKey)) {
      return {
        topicKey,
        entries: [
          makeEntry(
            crow,
            '"Sofia... sintetizei um chá de camomila sem aditivos no laboratório. Se quiser dividir quando o turno encerrar... sem pressão."',
            'romance',
            0,
          ),
          makeEntry(
            sofia,
            '"...Você sempre presta atenção nos detalhes silenciosos, Nay. Eu... gostaria disso. Obrigada."',
            'romance',
            1,
          ),
        ],
      };
    }
  }

  // 7) Zap ou Artemis ("Mist Shot") lembrando do Tio-Avô Jake após enfrentá-lo!
  const jakeNephew = byId.get('agent_zap') ?? byId.get('agent_mistshot');
  const facedJake =
    state.defeatedBossIds.includes('boss_jake') ||
    (state.battleLogHistory ?? []).some((b) => b.bossId === 'boss_jake');
  if (jakeNephew && facedJake) {
    const topicKey = `radio_jake_family_${jakeNephew.id}`;
    if (!usedTopics.has(topicKey)) {
      return {
        topicKey,
        entries: [
          makeEntry(
            jakeNephew,
            jakeNephew.id === 'agent_zap'
              ? '"Operador, ainda tô meio pirado de ter trocado raios com o meu tio-avô Jake... família de super-humanos é uma loucura total!"'
              : '"Operador, enfrentar o tio-avô Jake em campo mexeu mais comigo do que eu esperava. Como a VICA lida quando a ameaça tem o nosso próprio sangue?"',
            'social',
            0,
          ),
        ],
      };
    }
  }

  // 7b) Irmãos Rossi/Blake: Adam ("Void") com seus irmãos mais velhos Eddie ("Playlist") ou Nick ("Touchdown")
  const voidHero = byId.get('agent_void');
  if (voidHero && eddie) {
    const topicKey = `radio_void_eddie_brothers`;
    if (!usedTopics.has(topicKey)) {
      return {
        topicKey,
        entries: [
          makeEntry(
            voidHero,
            '"Não ache que só porque você é meu irmão mais velho eu vou aceitar ficar atrás de você no placar de hoje, Eddie!"',
            'banter',
            0,
          ),
          makeEntry(
            eddie,
            '"Haha, relaxa, maninho! A gravidade pode ser sua, mas o ritmo desse esquadrão ainda é meu — vamos ver quem fecha mais ocorrências!"',
            'banter',
            1,
          ),
        ],
      };
    }
  }
  if (voidHero && nick) {
    const topicKey = `radio_void_nick_brothers`;
    if (!usedTopics.has(topicKey)) {
      return {
        topicKey,
        entries: [
          makeEntry(
            voidHero,
            '"Para de me vigiar como se eu ainda fosse o caçula indefeso, Nick. Eu consigo segurar qualquer setor sozinho!"',
            'social',
            0,
          ),
          makeEntry(
            nick,
            '"Eu nunca duvidei da sua força, Adam — você é incrível. Só não me pede pra deixar de cuidar do meu irmão mais novo."',
            'social',
            1,
          ),
        ],
      };
    }
  }

  // 7c) Conversas espontâneas de QUALQUER casal ativo (dating/spark) ou melhores amigos (75%+ afinidade) em plantão!
  if (onDuty.length >= 2) {
    const noBounds = Boolean(state.social?.noRomanceBounds);
    const activeRomPairs: Array<{ a: AgentState; b: AgentState; stage: 'dating' | 'spark'; aff: number; key: string }> = [];
    const activeHighFriendPairs: Array<{ a: AgentState; b: AgentState; aff: number; key: string }> = [];

    for (let i = 0; i < onDuty.length; i++) {
      for (let j = i + 1; j < onDuty.length; j++) {
        const a = onDuty[i];
        const b = onDuty[j];
        if ((a.refusesWomen && b.gender === 'female') || (b.refusesWomen && a.gender === 'female')) continue;
        const pKey = getPairAffinityKey(a.id, b.id);
        const rel = state.social?.heroPairs?.[pKey];
        const aff = getPairAffinity(state.pairAffinities, a.id, b.id);
        const stg = computeRomanceStage(a, b, rel, aff, noBounds);
        if (stg === 'dating' || stg === 'spark') {
          activeRomPairs.push({ a, b, stage: stg, aff, key: pKey });
        } else if (aff >= 75) {
          activeHighFriendPairs.push({ a, b, aff, key: pKey });
        }
      }
    }

    const romCandidate = activeRomPairs.find(
      (p) => !usedTopics.has(`radio_rom_${p.key}_${p.stage}_t${state.shiftNumber}`),
    );
    if (romCandidate) {
      const rel = state.social?.heroPairs?.[romCandidate.key];
      const conv = buildPairConversation(romCandidate.a, romCandidate.b, {
        relation: rel,
        affinityPoints: romCandidate.aff,
        romanceStage: romCandidate.stage,
        noBounds,
        context: 'radio',
        variationIndex: state.shiftNumber + Math.floor(clockMs / 30000),
      });
      return {
        topicKey: `radio_rom_${romCandidate.key}_${romCandidate.stage}_t${state.shiftNumber}`,
        entries: conv.lines.map((l, idx) => {
          const ag = byId.get(l.speakerId) ?? romCandidate.a;
          return makeEntry(ag, l.text, conv.kind, idx);
        }),
      };
    }

    const bffCandidate = activeHighFriendPairs.find(
      (p) => !usedTopics.has(`radio_bff_${p.key}_t${state.shiftNumber}`),
    );
    if (bffCandidate) {
      const rel = state.social?.heroPairs?.[bffCandidate.key];
      const conv = buildPairConversation(bffCandidate.a, bffCandidate.b, {
        relation: rel,
        affinityPoints: bffCandidate.aff,
        romanceStage: 'none',
        noBounds,
        context: 'radio',
        variationIndex: state.shiftNumber + Math.floor(clockMs / 30000),
      });
      return {
        topicKey: `radio_bff_${bffCandidate.key}_t${state.shiftNumber}`,
        entries: conv.lines.map((l, idx) => {
          const ag = byId.get(l.speakerId) ?? bffCandidate.a;
          return makeEntry(ag, l.text, conv.kind, idx);
        }),
      };
    }
  }

  // 8) Conversas espontâneas cotidianas, provocações de rivalidade ou comentários soltos (NUNCA recita mem.summary literalmente!)
  if (onDuty.length >= 2 && state.social) {
    const plan = planSocialInitiative(state.social, onDuty, state.shiftNumber, new Set(), randomFn);
    if (plan) {
      const topicKey = `radio_org_${plan.initiator.id}_${plan.target.id}_${plan.motive}_s${Math.floor(clockMs / 35000)}`;
      if (!usedTopics.has(topicKey)) {
        const built = createOrganicConversation(
          state.social,
          onDuty,
          plan,
          state.shiftNumber,
          randomFn,
        );
        return {
          topicKey,
          entries: built.conversation.turns.map((turn, idx) => {
            const ag = byId.get(turn.speakerId) ?? plan.initiator;
            const kind: ShiftChatterEntry['kind'] =
              turn.intent === 'provoke' || turn.intent === 'disagree'
                ? 'conflict'
                : turn.intent === 'show_interest'
                  ? 'romance'
                  : 'social';
            return makeEntry(ag, turn.text, kind, idx);
          }),
        };
      }
    }
  }

  // 9) Comentário solto autônomo (sem esperar resposta) ou silêncio observador no canal
  const soloSpeaker = onDuty[Math.floor(randomFn() * onDuty.length)];
  if (soloSpeaker && state.social) {
    const soloKey = `radio_idle_${soloSpeaker.id}_t${state.shiftNumber}_${Math.floor(clockMs / 40000)}`;
    if (!usedTopics.has(soloKey)) {
      const sub = interpretHeroSubtext(state.social, soloSpeaker, onDuty);
      const hist = getHeroUtteranceHistory(state.social, soloSpeaker.id);
      const utt = realizeSocialUtterance({
        speaker: soloSpeaker,
        intent: randomFn() < 0.72 ? 'idle_remark' : 'silent_observe',
        subtext: sub,
        history: hist,
        shiftNumber: state.shiftNumber,
        seed: Math.floor(clockMs / 1000),
      });
      return {
        topicKey: soloKey,
        entries: [makeEntry(soloSpeaker, utt.text, 'banter', 0)],
      };
    }
  }

  return null;
}
