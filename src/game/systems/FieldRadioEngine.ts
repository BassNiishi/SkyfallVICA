import { getHeroSocialProfile } from '../../data/socialProfiles';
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
  getExclusivePartnerId,
  getRomanceRejectionLine,
  isExclusiveRomancePair,
} from './RomanceService';
import { applySatisfactionDelta } from './SatisfactionService';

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
    const trimmed = baseReply.replace(/^"|"$/g, '');
    const words = trimmed.split(' ');
    const cut = words.slice(0, Math.max(3, Math.min(words.length - 1, 7))).join(' ');
    return `"${cut.replace(/^([a-zA-ZÀ-ÿ])/, '$1-$1')}... a-ah, d-deixa pra lá..."`;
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
}

function buildLiveHeroRadioReaction(
  hero: AgentState,
  intent: RadioMessageIntent,
  rawMessage: string,
  state: CampaignState,
  mentionedTeammate?: AgentState,
): HeroRadioReaction {
  const profile = getHeroSocialProfile(hero.id);
  const activeMission = getHeroCurrentMissionTitle(hero, state.calls, state);
  const recentReport = state.reports[0];
  const heroInLastReport =
    recentReport?.agentEntries.some((entry) => entry.agentId === hero.id) ?? false;
  const emo = state.social?.emotions?.[hero.id];
  const mood = emo?.mood ?? 'Focado';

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

  // Caso especial: Romance / Flerte no rádio (com exclusividade rigorosa!)
  if (intent === 'romance_flirt') {
    const exclId = getExclusivePartnerId(hero.id);
    const partnerInRoster = mentionedTeammate
      ? mentionedTeammate
      : exclId
        ? state.agents.find((a) => a.id === exclId)
        : undefined;

    if (partnerInRoster) {
      const elig = evaluateRomanceEligibility(hero, partnerInRoster);
      if (!elig.eligible) {
        return {
          reply: getRomanceRejectionLine(hero, partnerInRoster.codename),
          satDelta: elig.reason === 'exclusive_locked' ? -2 : -1,
          trustDelta: -1,
          respectDelta: 0,
          kind: 'banter',
        };
      }

      const key = getPairAffinityKey(hero.id, partnerInRoster.id);
      const rel = state.social?.heroPairs?.[key];
      const aff = getPairAffinity(state.pairAffinities, hero.id, partnerInRoster.id);
      const stage = computeRomanceStage(hero, partnerInRoster, rel, aff);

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

  // Reação a elogio / incentivo
  if (intent === 'praise') {
    if (profile.praiseStyle === 'tsundere') {
      return {
        reply: applyCharacterSpeechQuirk(
          hero,
          hero.id === 'agent_cornelio'
            ? '"H-hmph! Claro que eu sou excelente, não precisava confirmar no rádio... mas continue elogiando!"'
            : activeMission
              ? `"Tsc... economiza os aplausos até eu terminar ${activeMission}. Mas valeu."`
              : '"Não precisa puxar meu saco no rádio... só me manda pra onde importa."',
          'Ele fingiu que não ligou pro elogio, mas tá sorrindo de orelha a orelha!',
        ),
        satDelta: 5,
        trustDelta: 4,
        respectDelta: 3,
        kind: 'banter',
        affinityPartnerId: mentionedTeammate?.id,
        affinityDelta: mentionedTeammate ? 3 : 0,
      };
    }
    if (profile.praiseStyle === 'skeptical') {
      return {
        reply: applyCharacterSpeechQuirk(
          hero,
          activeMission
            ? `"Reconhecimento anotado. Mantendo foco total em ${activeMission}."`
            : '"Palavras não vencem ocorrências, operador — mas agradeço a leitura precisa."',
          'Ele agradeceu mantendo a postura séria!',
        ),
        satDelta: 3,
        trustDelta: 3,
        respectDelta: 4,
        kind: 'banter',
        affinityPartnerId: mentionedTeammate?.id,
        affinityDelta: mentionedTeammate ? 3 : 0,
      };
    }
    return {
      reply: applyCharacterSpeechQuirk(
        hero,
        activeMission
          ? `"Valeu pela moral no rádio, operador! Vou dar tudo em ${activeMission}!"`
          : heroInLastReport && recentReport?.outcome === 'resolved'
            ? `"Aquele resultado em "${recentReport.callTitle}" deu um gás absurdo! Manda a próxima!"`
            : `"Ouvir isso da central renova o fôlego na hora! Tô pronto pro que vier!"`,
        'Ele ficou super animado com seu elogio no rádio!',
      ),
      satDelta: 5,
      trustDelta: 5,
      respectDelta: 3,
      kind: 'banter',
      affinityPartnerId: mentionedTeammate?.id,
      affinityDelta: mentionedTeammate ? 4 : 0,
    };
  }

  // Reação a cobrança dura / ordem rígida
  if (intent === 'harsh_order') {
    if (profile.conflictStyle === 'confrontational') {
      return {
        reply: applyCharacterSpeechQuirk(
          hero,
          activeMission
            ? `"Eu sei exatamente o que estou fazendo em ${activeMission}. Me deixa trabalhar sem gritar no meu ouvido."`
            : '"Baixa a bola, operador. Eu não respondo bem a bronca gratuita no rádio."',
          'Ele fechou a cara — não gostou nada desse tom rígido!',
        ),
        satDelta: -5,
        trustDelta: -4,
        respectDelta: -2,
        kind: 'conflict',
      };
    }
    if (hero.id === 'agent_trevor' || hero.id === 'agent_yuriko' || hero.id === 'agent_crow') {
      return {
        reply: '"Cobrança firme e objetiva. É assim que uma central deve operar. Copiado."',
        satDelta: 2,
        trustDelta: 2,
        respectDelta: 5,
        kind: 'banter',
      };
    }
    return {
      reply: applyCharacterSpeechQuirk(
        hero,
        '"Entendido... vou apertar o passo aqui, operador. Não precisa pesar tanto o clima."',
        'Ele ficou meio tenso com a cobrança, mas disse que vai se esforçar!',
      ),
      satDelta: -3,
      trustDelta: -2,
      respectDelta: 1,
      kind: 'banter',
    };
  }

  // Reação a preocupação com saúde / ferimento
  if (intent === 'health_concern') {
    if (hero.injuryLevel > 0) {
      return {
        reply: applyCharacterSpeechQuirk(
          hero,
          '"Ainda tô sentindo o baque do ferimento, não vou mentir... obrigado por perguntar antes de me jogar em outra fogueira."',
          'Ele tá dolorido ainda, mas agradeceu muito você se importar!',
        ),
        satDelta: 5,
        trustDelta: 6,
        respectDelta: 3,
        kind: 'social',
      };
    }
    return {
      reply: applyCharacterSpeechQuirk(
        hero,
        hero.id === 'agent_nick' && state.trinityDeceased
          ? '"Fisicamente tô inteiro, operador... a cabeça ainda pesa pela minha mãe, mas falar com você ajuda a manter o foco."'
          : `"Inteiro e pronto aqui (humor: ${mood.toLowerCase()}). Valeu por checar o canal!"`,
        'Ele tá inteirão e agradeceu você conferir como ele tá!',
      ),
      satDelta: 4,
      trustDelta: 4,
      respectDelta: 2,
      kind: 'social',
    };
  }

  // Reação a pedido de status / plano tático
  if (intent === 'check_status' || intent === 'tactical_plan') {
    if (hero.availabilityStatus === 'wandering') {
      return {
        reply: applyCharacterSpeechQuirk(
          hero,
          '"Tô dando uma volta pra esfriar a cabeça... volto pro canal quando eu achar que dá."',
          'Ele ainda tá passeando pela cidade e desconversou!',
        ),
        satDelta: 1,
        trustDelta: 1,
        respectDelta: 0,
        kind: 'wander',
      };
    }
    if (activeMission) {
      return {
        reply: applyCharacterSpeechQuirk(
          hero,
          `"Em ação em ${activeMission}. Condições sob controle — ${mentionedTeammate ? `coordenando direto com ${mentionedTeammate.codename}!` : 'seguindo o seu direcionamento no rádio!'}"`,
          `Ele disse que tá segurando firme em ${activeMission}!`,
        ),
        satDelta: 2,
        trustDelta: 3,
        respectDelta: 4,
        kind: 'dispatch',
        affinityPartnerId: mentionedTeammate?.id,
        affinityDelta: mentionedTeammate ? 3 : 0,
      };
    }
    if (hero.availabilityStatus === 'resting') {
      return {
        reply: applyCharacterSpeechQuirk(
          hero,
          '"Recuperando o fôlego do último despacho na base. Assim que o cronômetro zerar, pode me mandar de volta."',
          'Ele tá tomando água e recuperando o fôlego pra próxima!',
        ),
        satDelta: 2,
        trustDelta: 2,
        respectDelta: 2,
        kind: 'banter',
      };
    }
    const openCalls = state.calls.filter((c) => c.status === 'open');
    const nextCallHint = openCalls[0]
      ? `Tô de olho em "${openCalls[0].title}" — se precisar, me escala!`
      : 'Canal limpo na base, aguardando a próxima ocorrência.';
    return {
      reply: applyCharacterSpeechQuirk(
        hero,
        `"Posição pronta na base. ${nextCallHint}"`,
        `Ele tá de prontidão! ${nextCallHint}`,
      ),
      satDelta: 2,
      trustDelta: 2,
      respectDelta: 3,
      kind: 'banter',
    };
  }

  // Empatia / desculpas
  if (intent === 'apology_empathy') {
    return {
      reply: applyCharacterSpeechQuirk(
        hero,
        heroInLastReport && recentReport?.outcome !== 'resolved'
          ? `"Aquela falha em "${recentReport.callTitle}" ainda tá entalada, mas ouvir você assumir o peso junto faz diferença."`
          : '"Valeu por falar aberto assim no rádio, operador. A gente segue junto nesse turno."',
        'Ele ficou bem mais leve depois de ouvir você!',
      ),
      satDelta: 5,
      trustDelta: 6,
      respectDelta: 4,
      kind: 'social',
    };
  }

  // Resposta contextual geral mencionando colega ou comentário livre do Operador
  if (mentionedTeammate) {
    const compat = computePairPersonalityCompatibility(
      hero.id,
      mentionedTeammate.id,
      state.social?.heroPairs?.[getPairAffinityKey(hero.id, mentionedTeammate.id)],
    );
    return {
      reply: applyCharacterSpeechQuirk(
        hero,
        compat.score >= 64
          ? `"Pode deixar que eu cubro ${mentionedTeammate.codename} lá fora — nossa sintonia tá cada vez melhor."`
          : `"Com ${mentionedTeammate.codename}? A gente pensa bem diferente, mas se você coordenar bem, dá pra fazer funcionar."`,
        `Ele olhou pra ${mentionedTeammate.codename} e fez joinha!`,
      ),
      satDelta: 2,
      trustDelta: 2,
      respectDelta: 2,
      kind: 'banter',
      affinityPartnerId: mentionedTeammate.id,
      affinityDelta: compat.score >= 64 ? 4 : 2,
    };
  }

  const shortEcho = rawMessage.length > 48 ? `${rawMessage.slice(0, 48)}...` : rawMessage;
  return {
    reply: applyCharacterSpeechQuirk(
      hero,
      activeMission
        ? `"Copiado no rádio ("${shortEcho}"). Mantendo o ritmo aqui em ${activeMission}!"`
        : `"Na escuta, operador! ("${shortEcho}") — tô atento ao painel de ocorrências."`,
      'Ele ouviu seu recado no rádio e deu sinal de positivo!',
    ),
    satDelta: 2,
    trustDelta: 2,
    respectDelta: 1,
    kind: 'banter',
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
    // Reação dinâmica de casais exclusivos quando despachados juntos
    if (team.length >= 2) {
      for (let i = 0; i < team.length; i++) {
        for (let j = i + 1; j < team.length; j++) {
          const a = team[i];
          const b = team[j];
          if (!isExclusiveRomancePair(a.id, b.id)) continue;
          const key = getPairAffinityKey(a.id, b.id);
          const stage = computeRomanceStage(
            a,
            b,
            social?.heroPairs?.[key],
            getPairAffinity(pairAffinities, a.id, b.id),
          );
          if ((a.id === 'agent_eddie' && b.id === 'agent_ember') || (a.id === 'agent_ember' && b.id === 'agent_eddie')) {
            return {
              id,
              shiftNumber,
              timestampMs: clockMs,
              agentId: 'agent_eddie',
              codename: stage === 'dating' ? '❤️ Playlist ⇄ Ember' : 'Playlist ⇄ Ember',
              accentColor: '#ef4444',
              text:
                stage === 'dating'
                  ? `Ember: "Fica colado em mim em ${event.callTitle}, Eddie." — Playlist: "Sempre na mesma frequência, amor."`
                  : stage === 'spark'
                    ? `Ember: "Vamos ver se você acompanha meu fogo em ${event.callTitle}, Eddie." — Playlist: "Aposto um café que eu chego lá primeiro, Scarlet ;)"`
                    : `Ember: "Tenta não se distrair em ${event.callTitle}, loirinho." — Playlist: "E-eu tô 100% focado! *aumenta o volume do fone*"`,
              kind: stage === 'dating' ? 'romance' : 'flirt',
            };
          }
          if ((a.id === 'agent_yuriko' && b.id === 'agent_nick') || (a.id === 'agent_nick' && b.id === 'agent_yuriko')) {
            return {
              id,
              shiftNumber,
              timestampMs: clockMs,
              agentId: 'agent_yuriko',
              codename: stage === 'dating' ? '❤️ Yatagarasu ⇄ Touchdown' : 'Yatagarasu ⇄ Touchdown',
              accentColor: '#6366f1',
              text:
                stage === 'dating'
                  ? `Touchdown: "Cubro suas costas em ${event.callTitle}, Yuriko." — Yatagarasu: "E eu neutralizo quem tentar encostar em você, Nick."`
                  : stage === 'spark'
                    ? `Touchdown: "Bora resolver ${event.callTitle} juntos, Yuriko." — Yatagarasu: "...Não se arrisque à toa, Rossi."`
                    : `Touchdown: "Pronta pra ${event.callTitle}, Yatagarasu?" — Yatagarasu: "Mantenha o ritmo e não atrapalhe a minha linha de corte."`,
              kind: stage === 'dating' ? 'romance' : 'dispatch',
            };
          }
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
