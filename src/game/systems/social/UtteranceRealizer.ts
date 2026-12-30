import { getHeroSocialProfile } from '../../../data/socialProfiles';
import type {
  AgentState,
  BehavioralSubtext,
  CommunicativeIntent,
  ConversationState,
  DirectedHeroRelation,
  HeroUtteranceRecord,
  OperatorRelation,
} from '../../models/types';
import {
  classifyRivalryKind,
  computeAffinityToneTier,
  type AffinityToneTier,
} from './DirectedRelationService';
import {
  wasLexicalKeyUsedRecently,
  wasStructureFamilyUsedRecently,
} from './RepetitionGuard';
import { g, type PronounContext } from './PronounHelper';

export interface RealizedUtterance {
  text: string;
  intent: CommunicativeIntent;
  structureFamily: string;
  lexicalKey: string;
  expectsReply: boolean;
  isSilence: boolean;
}

/**
 * Formata qualquer fala da Remix (Carmen Tulipp): ela gagueja e NUNCA termina a frase,
 * deixando sempre um pedaço faltando no final (sem dizer "ah deixa pra lá" nem "esquece").
 */
export function formatRemixIncompleteSpeech(rawText: string): string {
  const hasQuotes = rawText.startsWith('"') && rawText.endsWith('"');
  const clean = rawText
    .replace(/^"|"$/g, '')
    .replace(/\s*\*[^*]+\*\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return hasQuotes ? '"E-eu..."' : 'E-eu...';

  const words = clean.split(' ').filter(Boolean);
  const keepCount =
    words.length <= 2
      ? words.length
      : Math.max(2, Math.min(words.length - 2, Math.ceil(words.length * 0.62)));
  const sliced = words.slice(0, keepCount);

  const stuttered = sliced.map((w, idx) => {
    const cleanLead = w.replace(/^[.,!?;:—-]+/, '');
    if (!cleanLead || !/^[a-zA-ZÀ-ÿ]/.test(cleanLead)) return w;
    if (idx === 0 || idx === 2 || idx === sliced.length - 1) {
      if (/^[a-zA-ZÀ-ÿ]-[a-zA-ZÀ-ÿ]/i.test(cleanLead)) return w;
      const firstChar = cleanLead[0];
      return `${firstChar}-${firstChar.toLowerCase()}${cleanLead.slice(1)}`;
    }
    return w;
  });

  const lastIdx = stuttered.length - 1;
  const lastWord = stuttered[lastIdx].replace(/[.!?…,:;]+$/g, '');
  if (lastWord.length >= 6) {
    stuttered[lastIdx] = lastWord.slice(0, Math.max(4, lastWord.length - 2));
  } else {
    stuttered[lastIdx] = lastWord;
  }

  const body = `${stuttered.join(' ')}...`;
  return hasQuotes ? `"${body}"` : body;
}

/** Aplica assinaturas verbais obrigatórias dos personagens com quirk de fala único */
export function applySignatureVoice(
  hero: AgentState,
  rawText: string,
  mayaMeaning?: string,
): string {
  if (hero.id === 'agent_ervas') {
    const clean = (mayaMeaning ?? rawText).replace(/^"|"$/g, '');
    return `"Ernesto Raimundo Venceslau Armando da Silva." — 🦜 Maya: "${clean}"`;
  }
  if (hero.id === 'agent_remix' && !rawText.startsWith('*')) {
    return formatRemixIncompleteSpeech(rawText);
  }
  if (hero.id === 'agent_reaver' && !rawText.startsWith('*') && !rawText.includes('Reaver')) {
    const clean = rawText.replace(/^"|"$/g, '');
    return `"Reaver pensa: ${clean}"`;
  }
  if (hero.id === 'agent_cygni' && !rawText.startsWith('Davey:') && !rawText.startsWith('*')) {
    const clean = rawText.replace(/^"|"$/g, '');
    const tateQuips = [
      'Tate: "Boa, Davey — falou bonito agora!"',
      'Tate: "Viu? Quando eu não atrapalho, meu irmão até manda bem."',
      'Tate: "Se der errado a culpa é dele, beleza?"',
      'Tate: "Anota isso aí que hoje o Davey tá inspirado!"',
    ];
    const quip = tateQuips[clean.length % tateQuips.length];
    return `Davey: "${clean}" — ${quip}`;
  }
  if (hero.id === 'agent_zumbi' && !rawText.startsWith('*')) {
    const zumbiQuips = [
      '*pisca um olho de cada vez enquanto uma caneca quase cai mas para de pé* "...Uhh?"',
      '*tropeça no cadarço, acerta o micro-ondas sem querer e esquenta um café perfeito* "...Braaains?"',
      '*dá de ombros e uma moeda cai de pé bem no meio da mesa* "...Mmm!"',
      '*coça a cabeça devagar enquanto o ar-condicionado da sala volta a funcionar sozinho* "...Heh."',
    ];
    return zumbiQuips[rawText.length % zumbiQuips.length];
  }
  return rawText;
}

const NON_VERB_AR_NOUNS = new Set(['jantar', 'almoçar', 'olhar', 'andar', 'lugar', 'colar', 'lar', 'par', 'bar', 'mar', 'ar', 'celular', 'radar', 'altar', 'estelar', 'particular', 'simulador', 'abafador', 'monitor', 'operador', 'corredor', 'visor', 'calor', 'sabor', 'humor', 'motor', 'setor']);

/** Detecta se um interesse cotidiano começa com verbo no infinitivo (ex.: "afiar a espada", "passar café"). */
export function isInfinitiveVerbPhrase(phrase: string): boolean {
  const firstWord = phrase.trim().toLowerCase().split(/\s+/)[0] ?? '';
  if (!firstWord || NON_VERB_AR_NOUNS.has(firstWord)) return false;
  return /^[a-záéíóúâêôãõç]+(ar|er|ir|or)$/.test(firstWord);
}

/**
 * Integra gramaticalmente qualquer item de `everydayInterests` (seja substantivo ou frase verbal)
 * evitando construções sem sentido como "mexendo com [verbo]" ou "precisando de [verbo]".
 */
export function formatInterestInSlot(
  interest: string,
  slot: 'silence' | 'spending' | 'distracted' | 'need' | 'showoff' | 'return' | 'base_mood' | 'reclaim' | 'try_together' | 'focus',
  hero: AgentState,
  ctx?: PronounContext,
): string {
  const isVerb = isInfinitiveVerbPhrase(interest);
  switch (slot) {
    case 'silence':
      return isVerb ? `volta a ${interest}` : `volta a mexer com ${interest}`;
    case 'spending':
      return isVerb
        ? `passei um tempo focado em ${interest}`.replace('focado', g(hero, 'focado', 'focada', ctx))
        : `passei um tempo cuidando de ${interest}`;
    case 'distracted':
      return isVerb
        ? `tava ${g(hero, 'ocupado', 'ocupada', ctx)} tentando ${interest}`
        : `tava ${g(hero, 'distraído', 'distraída', ctx)} com ${interest}`;
    case 'need':
      return isVerb ? `só querendo um tempo pra ${interest}` : `só precisando de ${interest}`;
    case 'showoff':
      return isVerb
        ? `consegui ${interest} sem ninguém atrapalhar`
        : `olha o que eu aprontei hoje com ${interest}`;
    case 'return':
      return isVerb ? `Volto a ${interest}.` : `Volto pra ${interest}.`;
    case 'base_mood':
      return isVerb ? `O turno hoje pede um respiro pra ${interest}.` : `O turno hoje pede ${interest}.`;
    case 'reclaim':
      return isVerb
        ? `sem me ouvir falando sobre ${interest}`
        : `sem ouvir minhas reclamações sobre ${interest}`;
    case 'try_together':
      return isVerb ? `a gente tentou ${interest}` : `a gente resolveu mexer com ${interest}`;
    case 'focus':
      return isVerb ? `pra ${interest}` : `pra curtir ${interest}`;
  }
}

function normalizeForDedupe(text: string): string {
  return text
    .toLowerCase()
    .replace(/["'.,!?;:—\-*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickFreshCandidate<T extends { text: string; structureFamily: string; lexicalKey: string }>(
  candidates: ReadonlyArray<T>,
  history: readonly HeroUtteranceRecord[],
  seed: number,
  conversation?: ConversationState,
): T {
  const prevTurnTexts = new Set(
    (conversation?.turns ?? []).map((t) => normalizeForDedupe(t.text)),
  );
  const notRepeatedInConv = candidates.filter((c) => {
    const norm = normalizeForDedupe(c.text);
    if (prevTurnTexts.has(norm)) return false;
    // Também evita ecoar a mesma frase só trocando o nome do interlocutor!
    for (const prev of prevTurnTexts) {
      const aWords = new Set(norm.split(' ').filter((w) => w.length >= 4));
      const bWords = new Set(prev.split(' ').filter((w) => w.length >= 4));
      if (aWords.size >= 4 && bWords.size >= 4) {
        let overlap = 0;
        for (const w of aWords) if (bWords.has(w)) overlap += 1;
        if (overlap / Math.min(aWords.size, bWords.size) >= 0.72) return false;
      }
    }
    return true;
  });
  const pool = notRepeatedInConv.length > 0 ? notRepeatedInConv : candidates;

  // 1) Prefere candidatos que não repetiram nem lexicalKey nem structureFamily recentemente
  const totallyFresh = pool.filter(
    (c) =>
      !wasLexicalKeyUsedRecently(history, c.lexicalKey) &&
      !wasStructureFamilyUsedRecently(history, c.structureFamily),
  );
  if (totallyFresh.length > 0) {
    return totallyFresh[Math.abs(seed) % totallyFresh.length];
  }
  // 2) Fallback: pelo menos lexicalKey inédito
  const lexFresh = pool.filter((c) => !wasLexicalKeyUsedRecently(history, c.lexicalKey));
  if (lexFresh.length > 0) {
    return lexFresh[Math.abs(seed) % lexFresh.length];
  }
  return pool[Math.abs(seed) % pool.length];
}

function addressPartner(
  hero: AgentState,
  target: AgentState | undefined,
  tone: AffinityToneTier,
  rel?: DirectedHeroRelation,
): string {
  if (!target) return '';
  const dna = getHeroSocialProfile(hero.id).dna;
  const isRomantic =
    (rel?.attraction ?? 0) >= 62 ||
    rel?.romancePhase === 'committed' ||
    rel?.romancePhase === 'dating_casual';
  if ((tone === 'deep_bond' || isRomantic) && dna.petNames.length > 0 && hero.id !== 'agent_yuriko') {
    // Usa apelido só às vezes, não em 100% das falas
    if ((hero.id.length + target.id.length) % 2 === 0) {
      return dna.petNames[0];
    }
  }
  if (tone === 'stranger') {
    // Mais formal/distante com desconhecidos
    return target.codename;
  }
  return target.codename;
}

/**
 * Realizador principal de falas:
 * Combina (Personalidade DNA × Intenção × Relação Direcional A→B × Subtexto × Estado de Conversa)
 * para produzir fala natural, não-repetitiva e coerente com quem está falando!
 */
export function realizeSocialUtterance(params: {
  speaker: AgentState;
  target?: AgentState;
  intent: CommunicativeIntent;
  relSpeakerToTarget?: DirectedHeroRelation;
  subtext: BehavioralSubtext;
  conversation?: ConversationState;
  history: readonly HeroUtteranceRecord[];
  shiftNumber: number;
  seed?: number;
}): RealizedUtterance {
  const { speaker, target, intent, relSpeakerToTarget, subtext, conversation, history, shiftNumber } =
    params;
  const profile = getHeroSocialProfile(speaker.id);
  const dna = profile.dna;
  const tone: AffinityToneTier = relSpeakerToTarget
    ? computeAffinityToneTier(relSpeakerToTarget)
    : 'stranger';
  const rivalryKind = relSpeakerToTarget ? classifyRivalryKind(relSpeakerToTarget) : 'none';
  const hasAttraction = (relSpeakerToTarget?.attraction ?? 0) >= 42;
  const isCouple =
    relSpeakerToTarget?.romancePhase === 'committed' ||
    relSpeakerToTarget?.romancePhase === 'dating_casual';
  const seed = (params.seed ?? 0) + shiftNumber * 7 + history.length * 3 + speaker.id.length;
  const interest = dna.everydayInterests[Math.abs(seed) % dna.everydayInterests.length] ?? 'o café da base';
  const targetName = addressPartner(speaker, target, tone, relSpeakerToTarget);
  const lastTurn = conversation?.turns[conversation.turns.length - 1];

  // 1) SILÊNCIO AUTÔNOMO / OBSERVAÇÃO (Requisito 7)
  const speakerCtx: PronounContext = {
    situation:
      intent === 'provoke' || intent === 'disagree' || subtext.undercurrent === 'resentful_quiet'
        ? 'tense'
        : intent === 'show_interest'
          ? 'romantic'
          : intent === 'joke'
            ? 'playful'
            : 'casual',
    seed,
  };
  const targetCtx: PronounContext = {
    situation: speakerCtx.situation,
    seed: seed + 1,
  };

  if (intent === 'silent_observe') {
    const silences = [
      {
        text:
          subtext.undercurrent === 'resentful_quiet'
            ? `*escuta em silêncio, desvia o olhar e ${formatInterestInSlot(interest, 'silence', speaker, speakerCtx)} sem responder*`
            : dna.verbosity === 'laconic'
              ? `*apenas observa de canto, sem sentir necessidade de dizer nada*`
              : `*acompanha a conversa de longe tomando um gole de café, deixando o assunto seguir*`,
        structureFamily: 'silence_action',
        lexicalKey: `sil_${speaker.id}_${subtext.undercurrent}`,
      },
      {
        text: `*cruza os braços e fica em silêncio por alguns segundos, claramente ${g(speaker, 'perdido', 'perdida', speakerCtx)} nos próprios pensamentos*`,
        structureFamily: 'silence_thoughtful',
        lexicalKey: `sil_thought_${speaker.id}`,
      },
      {
        text: target
          ? `*olha para ${target.codename}, quase diz algo, mas prefere só acenar com a cabeça*`
          : `*fica em silêncio observando o movimento tranquilo da base*`,
        structureFamily: 'silence_nod',
        lexicalKey: `sil_nod_${speaker.id}_${target?.id ?? 'solo'}`,
      },
    ];
    const picked = pickFreshCandidate(silences, history, seed, conversation);
    return {
      ...picked,
      intent,
      expectsReply: false,
      isSilence: true,
    };
  }

  // 2) COMENTÁRIO SOLTO SEM PRECISAR DE RESPOSTA (Requisito 3 e 7)
  if (intent === 'idle_remark') {
    const remarks =
      speaker.id === 'agent_hai'
        ? [
            {
              text: `"Tô testando zerar o peso dessa caneca faz dez minutos — juro que se o jogador não olhar, ela vai parar no teto."`,
              structureFamily: 'idle_meta',
              lexicalKey: 'idle_hai_mug',
            },
            {
              text: `"Silêncio suspeito demais na base hoje... ou tá tudo em paz ou a trilha sonora de chefe vai tocar do nada."`,
              structureFamily: 'idle_meta_2',
              lexicalKey: 'idle_hai_bgm',
            },
          ]
        : [
            {
              text:
                dna.verbosity === 'laconic'
                  ? `"...O café da copa esfriou de novo."`
                  : `"Alguém trocou a marca do café da base ou é impressão minha? Tá com gosto de bateria velha..."`,
              structureFamily: 'idle_coffee',
              lexicalKey: `idle_coffee_${speaker.id}`,
            },
            {
              text:
                dna.verbosity === 'laconic'
                  ? `"...${formatInterestInSlot(interest, 'return', speaker, speakerCtx)}"`
                  : `"Aproveitando cinco minutos de paz ${formatInterestInSlot(interest, 'focus', speaker, speakerCtx)} antes que algum alarme estoure."`,
              structureFamily: 'idle_hobby',
              lexicalKey: `idle_hobby_${interest}`,
            },
            {
              text:
                subtext.undercurrent === 'wounded_pride'
                  ? `"Curioso como o tempo passa devagar quando a gente fica só olhando os outros correrem..."`
                  : `"Pelo menos hoje o corredor não tá cheirando a fumaça nem a ozônio."`,
              structureFamily: 'idle_ambient',
              lexicalKey: `idle_amb_${subtext.undercurrent}`,
            },
          ];
    const picked = pickFreshCandidate(remarks, history, seed, conversation);
    return {
      ...picked,
      text: applySignatureVoice(speaker, picked.text, `Ele comentou sozinho sobre ${interest}!`),
      intent,
      expectsReply: false,
      isSilence: false,
    };
  }

  // 3) PROVOCAR (Diferencia rivalidade saudável vs competitiva vs hostil vs flerte provocativo!)
  if (intent === 'provoke') {
    const candidates: Array<{ text: string; structureFamily: string; lexicalKey: string }> = [];

    if (rivalryKind === 'hostile') {
      candidates.push(
        {
          text:
            dna.irritationStyle === 'cold_cut'
              ? `"Impressionante como você consegue tornar até um corredor vazio desconfortável, ${targetName}."`
              : `"Olha, ${targetName}, se você continuar agindo como ${target ? g(target, 'dono', 'dona', targetCtx) : 'dono'} da base, uma hora alguém perde a paciência."`,
          structureFamily: 'provoke_hostile_direct',
          lexicalKey: `prov_host_${speaker.id}_${target?.id}`,
        },
        {
          text: `"Não precisa fingir simpatia comigo, ${targetName}. A gente sabe muito bem o que pensa um do outro."`,
          structureFamily: 'provoke_hostile_blunt',
          lexicalKey: `prov_host_blunt_${speaker.id}`,
        },
      );
    } else if (rivalryKind === 'healthy' || rivalryKind === 'competitive') {
      // Rivalidade + Atração coexistem! (Teste H)
      if (hasAttraction) {
        candidates.push(
          {
            text: `"Belo tempo no simulador, ${targetName}. Aproveita a vantagem — só não confunde meu sorriso competitivo com moleza."`,
            structureFamily: 'provoke_rival_flirt',
            lexicalKey: `prov_riv_flirt_${speaker.id}`,
          },
          {
            text: `"Tô começando a achar que você só tenta me superar em tudo pra chamar minha atenção, ${targetName}..."`,
            structureFamily: 'provoke_rival_tease',
            lexicalKey: `prov_riv_tease_${speaker.id}`,
          },
        );
      } else {
        candidates.push(
          {
            text:
              lastTurn?.intent === 'provoke'
                ? `"Parabéns pela confiança, ${targetName}. Aproveita enquanto dura — no próximo turno eu viro esse placar."`
                : `"Fiquei sabendo que você se achou ${target ? g(target, 'rápido', 'rápida', targetCtx) : 'rápido'} hoje, ${targetName}. Quer apostar quem fecha mais rápido no próximo?"`,
            structureFamily: 'provoke_rival_score',
            lexicalKey: `prov_riv_score_${speaker.id}`,
          },
          {
            text: `"Relaxa, ${targetName}, não tô com medo de perder — tô com medo de você começar a falar mais do que já fala."`,
            structureFamily: 'provoke_rival_wit',
            lexicalKey: `prov_riv_wit_${speaker.id}`,
          },
        );
      }
    } else if (tone === 'deep_bond' || tone === 'close') {
      candidates.push(
        {
          text: `"Confessa, ${targetName}: você só apareceu aqui porque não consegue ficar meia hora ${formatInterestInSlot(interest, 'reclaim', speaker, speakerCtx)}."`,
          structureFamily: 'provoke_friendly_tease',
          lexicalKey: `prov_close_${speaker.id}`,
        },
        {
          text: `"Nossa, ${targetName}, que milagre você chegar sem derrubar nada hoje. Já vou anotar no calendário."`,
          structureFamily: 'provoke_inside_joke',
          lexicalKey: `prov_inside_${speaker.id}`,
        },
      );
    } else {
      candidates.push({
        text:
          dna.verbosity === 'laconic'
            ? `"Você sempre faz tanto barulho assim, ${targetName}?"`
            : `"Curioso o seu jeito de resolver as coisas, ${targetName}... digamos que eu faria bem diferente."`,
        structureFamily: 'provoke_distant',
        lexicalKey: `prov_dist_${speaker.id}`,
      });
    }

    const picked = pickFreshCandidate(candidates, history, seed, conversation);
    return {
      ...picked,
      text: applySignatureVoice(speaker, picked.text, `Ele deu uma provocada em ${target?.codename ?? 'você'}!`),
      intent,
      expectsReply: true,
      isSilence: false,
    };
  }

  // 4) BRINCAR / PIADA INTERNA
  if (intent === 'joke') {
    const candidates: Array<{ text: string; structureFamily: string; lexicalKey: string }> = [
      {
        text:
          dna.humorStyle === 'meta_4th_wall'
            ? `"Ei ${targetName || 'pessoal'}, se a gente ficar conversando sobre ${interest}, será que o Operador ganha conquista secreta?"`
            : dna.humorStyle === 'dry_sarcasm'
              ? `"Adoro o clima desta base, ${targetName || 'pessoal'}. Quase tão calmo quanto um prédio pegando fogo."`
              : dna.humorStyle === 'inappropriate'
                ? `"Olha, ${targetName || 'pessoal'}, prometo que hoje eu vou me comportar... ou pelo menos tentar não esticar demais a conversa!"`
                : tone === 'deep_bond' || tone === 'close'
                  ? `"Lembra daquela vez que ${formatInterestInSlot(interest, 'try_together', speaker, speakerCtx)} e quase acionou o alarme da copa, ${targetName}? Nunca mais olhei pra micro-ondas igual!"`
                  : `"Se o café da VICA continuar nesse nível, ${targetName || 'pessoal'}, eu vou pedir adicional de periculosidade só pra entrar na copa."`,
        structureFamily: 'joke_situational',
        lexicalKey: `joke_sit_${speaker.id}_${tone}`,
      },
      {
        text:
          dna.humorStyle === 'self_deprecating'
            ? `"Relaxa, ${targetName || 'pessoal'}, eu já passei tanta vergonha aqui que nada mais me abala — nem ${interest}!"`
            : `"Entre nós, ${targetName || 'pessoal'}: eu aposto que a cafeteira da base tem mais poder destrutivo que metade dos vilões."`,
        structureFamily: 'joke_self',
        lexicalKey: `joke_self_${speaker.id}`,
      },
    ];
    const picked = pickFreshCandidate(candidates, history, seed, conversation);
    return {
      ...picked,
      text: applySignatureVoice(speaker, picked.text, `Ele tentou quebrar o gelo com uma piada!`),
      intent,
      expectsReply: true,
      isSilence: false,
    };
  }

  // 5) DEMONSTRAR INTERESSE (romântico ou afetivo, moldado pela personalidade!)
  if (intent === 'show_interest') {
    const candidates: Array<{ text: string; structureFamily: string; lexicalKey: string }> = [];
    if (dna.affectionStyle === 'protective_quiet' || dna.affectionStyle === 'action_over_words') {
      candidates.push(
        {
          text: isCouple
            ? `*deixa uma xícara quente perto de ${targetName}* "...Você não comeu direito hoje. Sente-se comigo um pouco."`
            : `"...Você parecia ${target ? g(target, 'cansado', 'cansada', targetCtx) : 'cansado'}, ${targetName}. Trouxe água. Não precisa agradecer."`,
          structureFamily: 'interest_quiet_care',
          lexicalKey: `int_quiet_${speaker.id}_${isCouple ? 'c' : 's'}`,
        },
        {
          text: isCouple
            ? `"...Não costumo dizer isso em voz alta, ${targetName}, mas ficar perto de você aquieta minha cabeça."`
            : `"...Gosto quando você fica por perto na base, ${targetName}. O barulho diminui."`,
          structureFamily: 'interest_quiet_confess',
          lexicalKey: `int_qconf_${speaker.id}`,
        },
      );
    } else if (dna.affectionStyle === 'tsundere_denial') {
      candidates.push({
        text: isCouple
          ? `"N-não fica se achando só porque eu guardei lugar do meu lado pra você, ${targetName}... anda logo, senta aqui."`
          : `"Tsc, não vai interpretar errado, ${targetName}, mas... até que você não é tão ${target ? g(target, 'chato', 'chata', targetCtx) : 'chato'} quanto o resto dessa sala."`,
        structureFamily: 'interest_tsundere',
        lexicalKey: `int_tsun_${speaker.id}_${isCouple ? 'c' : 's'}`,
      });
    } else if (dna.affectionStyle === 'awkward_shy') {
      candidates.push({
        text: isCouple
          ? `*cora discretamente* "Eu ainda fico um pouco sem graça de falar isso, ${targetName}, mas... estar com você mudou meus dias aqui."`
          : `"E-ei, ${targetName}... eu tava pensando em ${interest} e... bom, lembrei de você. Desculpa se soou estranho."`,
        structureFamily: 'interest_shy',
        lexicalKey: `int_shy_${speaker.id}_${isCouple ? 'c' : 's'}`,
      });
    } else if (dna.affectionStyle === 'teasing') {
      candidates.push({
        text: isCouple
          ? `"Olha quem apareceu pra melhorar meu humor, ${targetName}. E aí, me deve um café depois ou já vai fingir que esqueceu?"`
          : `"Curioso, ${targetName}... toda vez que você entra na sala eu perco o fio da meada. Coincidência demais, né?"`,
        structureFamily: 'interest_teasing',
        lexicalKey: `int_tease_${speaker.id}_${isCouple ? 'c' : 's'}`,
      });
    } else {
      candidates.push({
        text: isCouple
          ? `"Sabe que eu procuro você com os olhos toda vez que chego na base, né, ${targetName}? É bom demais ter você aqui."`
          : `"Eu gosto muito do jeito que a gente conversa, ${targetName}. Sério — queria passar mais tempo contigo fora dos alarmes."`,
        structureFamily: 'interest_warm',
        lexicalKey: `int_warm_${speaker.id}_${isCouple ? 'c' : 's'}`,
      });
    }

    const picked = pickFreshCandidate(candidates, history, seed, conversation);
    return {
      ...picked,
      text: applySignatureVoice(speaker, picked.text, `Ele demonstrou carinho sincero por ${target?.codename ?? 'você'}!`),
      intent,
      expectsReply: true,
      isSilence: false,
    };
  }

  // 6) DESCONVERSAR / DESVIAR DE ASSUNTO (Subtexto de ressentimento, timidez ou desconforto!)
  if (intent === 'deflect') {
    const candidates = [
      {
        text:
          subtext.undercurrent === 'resentful_quiet'
            ? `"Tanto faz, ${targetName || 'pessoal'}. Tenho mais o que fazer do que ficar batendo papo agora."`
            : dna.verbosity === 'laconic'
              ? `"...Não quero falar disso agora. Muda de assunto."`
              : `"Espera — antes que a gente entre nesse assunto, alguém viu onde foi parar a caneca azul da copa? Juro que deixei aqui."`,
        structureFamily: 'deflect_pivot',
        lexicalKey: `def_piv_${speaker.id}_${subtext.undercurrent}`,
      },
      {
        text: `"Ah, deixa isso pra lá, ${targetName || 'operador'}. Tô de boa — só ${formatInterestInSlot(interest, 'distracted', speaker, speakerCtx)}."`,
        structureFamily: 'deflect_casual',
        lexicalKey: `def_cas_${speaker.id}`,
      },
    ];
    const picked = pickFreshCandidate(candidates, history, seed, conversation);
    return {
      ...picked,
      text: applySignatureVoice(speaker, picked.text, `Ele desconversou rápido e olhou pro outro lado!`),
      intent,
      expectsReply: false,
      isSilence: false,
    };
  }

  // 7) DISCORDAR (Moldado por disagreementStyle!)
  if (intent === 'disagree') {
    const candidates = [
      {
        text:
          dna.disagreementStyle === 'blunt_logic'
            ? `"Discordo, ${targetName || 'operador'}. Essa conclusão ignora os fatos básicos e só gera retrabalho."`
            : dna.disagreementStyle === 'defiant'
              ? `"Nem vem, ${targetName || 'operador'}. Eu não vou concordar só pra manter o clima bonito."`
              : dna.disagreementStyle === 'diplomatic_reframe'
                ? `"Entendo de onde você tá vindo, ${targetName || 'operador'}, mas olhando por outro ângulo acho que a gente tá forçando a barra."`
                : dna.disagreementStyle === 'dismissive_joke'
                  ? `"Haha, boa piada, ${targetName || 'operador'} — mas falando sério, eu não compro essa ideia nem a pau."`
                  : `"...Não concordo. Mas não vou gastar energia discutindo agora."`,
        structureFamily: `disagree_${dna.disagreementStyle}`,
        lexicalKey: `dis_${speaker.id}_${dna.disagreementStyle}`,
      },
    ];
    const picked = pickFreshCandidate(candidates, history, seed, conversation);
    return {
      ...picked,
      text: applySignatureVoice(speaker, picked.text, `Ele balançou a cabeça discordando firme!`),
      intent,
      expectsReply: true,
      isSilence: false,
    };
  }

  // 8) CONSOLAR
  if (intent === 'console') {
    const candidates = [
      {
        text:
          dna.affectionStyle === 'protective_quiet' || dna.verbosity === 'laconic'
            ? `"...Respira, ${targetName || 'colega'}. Você não precisa segurar tudo ${target ? g(target, 'sozinho', 'sozinha', targetCtx) : 'sozinho'} hoje."`
            : tone === 'deep_bond' || tone === 'close'
              ? `"Ei ${targetName}, olha pra mim — você sabe que comigo não precisa fingir que tá tudo 100%. Quando quiser desabafar, tô aqui."`
              : `"Calma, ${targetName || 'colega'}. Todo mundo tem dias pesados aqui dentro; não se cobra além da conta."`,
        structureFamily: 'console_support',
        lexicalKey: `cons_${speaker.id}_${tone}`,
      },
    ];
    const picked = pickFreshCandidate(candidates, history, seed, conversation);
    return {
      ...picked,
      text: applySignatureVoice(speaker, picked.text, `Ele deu um tapinha gentil no ombro pra consolar!`),
      intent,
      expectsReply: true,
      isSilence: false,
    };
  }

  // 9) DEMONSTRAR INSEGURANÇA
  if (intent === 'show_insecurity') {
    const candidates = [
      {
        text:
          tone === 'deep_bond' || tone === 'close'
            ? `"Posso ser ${g(speaker, 'sincero', 'sincera', speakerCtx)} com você, ${targetName}? Às vezes eu fico pensando se eu realmente tô dando conta do que esperam de mim aqui..."`
            : `"...Às vezes parece que todo mundo aqui tem certeza absoluta do que faz, menos eu."`,
        structureFamily: 'insecurity_open',
        lexicalKey: `insec_${speaker.id}_${tone}`,
      },
    ];
    const picked = pickFreshCandidate(candidates, history, seed, conversation);
    return {
      ...picked,
      text: applySignatureVoice(speaker, picked.text, `Ele baixou a cabeça meio inseguro...`),
      intent,
      expectsReply: true,
      isSilence: false,
    };
  }

  // 10) CHAMAR ATENÇÃO / COMPARTILHAR EXPERIÊNCIA
  if (intent === 'seek_attention' || intent === 'share_experience') {
    const isReply = Boolean(lastTurn);
    const candidates = isReply
      ? [
          {
            text:
              dna.verbosity === 'laconic'
                ? `"...Faz sentido, ${targetName || 'colega'}. Comigo funciona melhor quando ${formatInterestInSlot(interest, 'spending', speaker, speakerCtx)}."`
                : `"Te entendo totalmente, ${targetName || 'pessoal'}! Hoje mais cedo eu ${formatInterestInSlot(interest, 'spending', speaker, speakerCtx)} e ajudou demais a baixar a poeira."`,
            structureFamily: 'share_exp_reply_empathy',
            lexicalKey: `share_rep_${speaker.id}_${interest}`,
          },
          {
            text: `"Olha, ${targetName || 'pessoal'}, falando nisso: ${formatInterestInSlot(interest, 'showoff', speaker, speakerCtx)} — já garantiu o destaque da semana!"`,
            structureFamily: 'share_exp_reply_pivot',
            lexicalKey: `share_piv_${speaker.id}_${interest}`,
          },
          {
            text: `"Se você achou isso curioso, ${targetName || 'colega'}, precisa ver o caos que tava no corredor mais cedo. Nada nesta base fica parado por cinco minutos!"`,
            structureFamily: 'share_exp_reply_banter',
            lexicalKey: `share_ban_${speaker.id}`,
          },
        ]
      : [
          {
            text:
              intent === 'seek_attention'
                ? `"Ei ${targetName || 'pessoal'}, ${formatInterestInSlot(interest, 'showoff', speaker, speakerCtx)} — juro que ninguém aqui faz igual!"`
                : tone === 'deep_bond' || tone === 'close'
                  ? `"Tava ${g(speaker, 'louco', 'louca', speakerCtx)} pra te contar, ${targetName}: hoje mais cedo ${formatInterestInSlot(interest, 'spending', speaker, speakerCtx)} e finalmente deu tudo certo!"`
                  : `"Curioso, ${targetName || 'pessoal'} — ${formatInterestInSlot(interest, 'spending', speaker, speakerCtx)} e acabou me ajudando a esvaziar a cabeça."`,
            structureFamily: intent === 'seek_attention' ? 'seek_attn_show' : 'share_exp_daily',
            lexicalKey: `${intent}_${speaker.id}_${interest}`,
          },
          {
            text: `"Acabei de descobrir um atalho ótimo na base, ${targetName || 'pessoal'}: dá pra chegar na copa antes de todo mundo quando o alarme silencia."`,
            structureFamily: 'share_exp_base_tip',
            lexicalKey: `share_tip_${speaker.id}`,
          },
          {
            text: `"Sabe o que me salvou do tédio entre os plantões, ${targetName || 'colega'}? Tirei uns minutos ${formatInterestInSlot(interest, 'focus', speaker, speakerCtx)}."`,
            structureFamily: 'share_exp_break_habit',
            lexicalKey: `share_hab_${speaker.id}_${interest}`,
          },
        ];
    const picked = pickFreshCandidate(candidates, history, seed, conversation);
    return {
      ...picked,
      text: applySignatureVoice(speaker, picked.text, `Ele contou todo empolgado sobre o dia dele!`),
      intent,
      expectsReply: !isReply,
      isSilence: false,
    };
  }

  // 11) ASSUNTO COTIDIANO (everyday_smalltalk — diferencia ABERTURA vs RESPOSTA e NUNCA repete a mesma frase!)
  const isReply = Boolean(lastTurn);
  const lastLower = (lastTurn?.text ?? '').toLowerCase();

  let smalltalkCandidates: Array<{ text: string; structureFamily: string; lexicalKey: string }>;
  if (isReply) {
    // RESPOSTAS contextuais e criativas ao que o colega acabou de falar (nunca devolve a mesma pergunta!)
    if (lastLower.includes('terraço') || lastLower.includes('intervalo') || lastLower.includes('rotina')) {
      smalltalkCandidates = [
        {
          text:
            dna.verbosity === 'laconic'
              ? `"...Depende do barulho, ${targetName || 'colega'}. Prefiro o canto mais silencioso longe das telas."`
              : `"Olha, ${targetName || 'colega'}, eu costumo sumir pro terraço quando a copa lota — lá em cima pelo menos dá pra ouvir os próprios pensamentos!"`,
          structureFamily: 'reply_routine_terrace',
          lexicalKey: `st_rep_terr_${speaker.id}`,
        },
        {
          text: `"Eu acabo ficando por perto dos monitores mesmo, ${targetName || 'colega'} — vai que toca alarme e o pessoal sai correndo sem mim."`,
          structureFamily: 'reply_routine_monitors',
          lexicalKey: `st_rep_mon_${speaker.id}`,
        },
        {
          text: `"Normalmente eu desapareço ${formatInterestInSlot(interest, 'focus', speaker, speakerCtx)}, ${targetName || 'colega'}. Se quiser aparecer qualquer hora, o espaço é grande."`,
          structureFamily: 'reply_routine_hobby',
          lexicalKey: `st_rep_hob_${speaker.id}_${interest}`,
        },
      ];
    } else if (lastLower.includes('café') || lastLower.includes('copa') || lastLower.includes('lanche')) {
      smalltalkCandidates = [
        {
          text: `"Aquele café da VICA devia ser classificado como arma química, ${targetName || 'colega'}... mas mesmo assim eu tomo duas canecas por turno."`,
          structureFamily: 'reply_coffee_joke',
          lexicalKey: `st_rep_cof1_${speaker.id}`,
        },
        {
          text:
            dna.verbosity === 'laconic'
              ? `"...Café forte resolve. O resto é detalhe."`
              : `"Se você achar quem escondeu o açúcar da copa, ${targetName || 'colega'}, me avisa que eu resolvo essa ocorrência antes de qualquer assalto!"`,
          structureFamily: 'reply_coffee_banter',
          lexicalKey: `st_rep_cof2_${speaker.id}`,
        },
        {
          text: `"Topo dividir um lanche depois do expediente, ${targetName || 'colega'} — só não me deixa escolher a mesa perto da porta que o ar-condicionado congela."`,
          structureFamily: 'reply_snack_agree',
          lexicalKey: `st_rep_snk_${speaker.id}`,
        },
      ];
    } else if (lastLower.includes('?')) {
      smalltalkCandidates = [
        {
          text:
            dna.verbosity === 'laconic'
              ? `"...Boa pergunta, ${targetName || 'colega'}. Costumo só respirar fundo e ${isInfinitiveVerbPhrase(interest) ? interest : `focar em ${interest}`}."`
              : `"Boa pergunta, ${targetName || 'colega'}! Quando o turno acaba, nada ganha de um tempo livre ${formatInterestInSlot(interest, 'focus', speaker, speakerCtx)}."`,
          structureFamily: 'reply_question_hobby',
          lexicalKey: `st_rep_qh_${speaker.id}_${interest}`,
        },
        {
          text: `"Sinceramente, ${targetName || 'colega'}? Depende se o turno foi tranquilo ou se alguém derrubou metade do quarteirão — mas hoje eu tô até de bom humor."`,
          structureFamily: 'reply_question_mood',
          lexicalKey: `st_rep_qm_${speaker.id}`,
        },
        {
          text: `"Haha, nem me lembra, ${targetName || 'colega'} — eu mal consigo desligar a cabeça cinco minutos antes de começar a pensar no próximo chamado."`,
          structureFamily: 'reply_question_workaholic',
          lexicalKey: `st_rep_qw_${speaker.id}`,
        },
      ];
    } else {
      smalltalkCandidates = [
        {
          text:
            dna.verbosity === 'laconic'
              ? `"...Concordo, ${targetName || 'colega'}. Aproveita enquanto a central tá calma."`
              : `"Pois é, ${targetName || 'colega'}! É raro ter um minuto de paz sem sirene tocando — a gente tem que aproveitar antes que o radar acenda."`,
          structureFamily: 'reply_casual_agree',
          lexicalKey: `st_rep_ag_${speaker.id}`,
        },
        {
          text: `"Falando nisso, ${targetName || 'colega'}, eu tava justamente ${formatInterestInSlot(interest, 'distracted', speaker, speakerCtx)} agora há pouco. Esse lugar nunca deixa a gente entediado."`,
          structureFamily: 'reply_casual_add',
          lexicalKey: `st_rep_add_${speaker.id}_${interest}`,
        },
        {
          text: `"Heh, gostei do jeito que você encara a rotina daqui, ${targetName || 'colega'}. Acho que a gente vai se dar bem em campo."`,
          structureFamily: 'reply_casual_warm',
          lexicalKey: `st_rep_wrm_${speaker.id}`,
        },
      ];
    }
  } else if (tone === 'stranger') {
    // Múltiplas aberturas naturais para colegas que ainda estão se conhecendo (nunca só 1 frase fixa!)
    smalltalkCandidates = [
      {
        text:
          dna.verbosity === 'laconic'
            ? `"${targetName ? `${targetName}. ` : ''}Tudo tranquilo por aqui?"`
            : `"Ainda tô pegando o ritmo dessa base, ${targetName || 'colega'}. Você costuma ficar na copa nos intervalos ou some pro terraço?"`,
        structureFamily: 'smalltalk_stranger_routine',
        lexicalKey: `st_str_rout_${speaker.id}_${target?.id ?? 'x'}`,
      },
      {
        text: `"Ei ${targetName || 'colega'}, pergunta honesta de quem ainda tá conhecendo o esquadrão: o café daqui sempre tem esse gosto ou hoje capricharam no veneno?"`,
        structureFamily: 'smalltalk_stranger_coffee',
        lexicalKey: `st_str_cof_${speaker.id}_${target?.id ?? 'x'}`,
      },
      {
        text: `"Curioso ver como cada um se prepara antes do alarme tocar, ${targetName || 'colega'}. Eu geralmente fico por aqui ${formatInterestInSlot(interest, 'focus', speaker, speakerCtx)} — e você?"`,
        structureFamily: 'smalltalk_stranger_prep',
        lexicalKey: `st_str_prep_${speaker.id}_${interest}`,
      },
      {
        text:
          dna.humorStyle === 'dry_sarcasm'
            ? `"Três minutos sem nenhuma explosão no radar, ${targetName || 'colega'}. Será que a cidade resolveu tirar folga ou é armadilha?"`
            : `"Aí ${targetName || 'colega'}, primeira vez que a gente pega plantão junto sem correria! Como tá achando a estrutura da VICA até agora?"`,
        structureFamily: 'smalltalk_stranger_icebreak',
        lexicalKey: `st_str_ice_${speaker.id}_${target?.id ?? 'x'}`,
      },
      {
        text: `"Não repara se eu parecer ${g(speaker, 'quieto', 'quieta', speakerCtx)} demais no começo, ${targetName || 'colega'} — leva uns turnos até eu decorar o nome de todo mundo."`,
        structureFamily: 'smalltalk_stranger_intro',
        lexicalKey: `st_str_int_${speaker.id}`,
      },
    ];
  } else {
    smalltalkCandidates = [
      {
        text:
          dna.verbosity === 'laconic'
            ? `"${targetName ? `${targetName}. ` : ''}Já passou na copa? ${formatInterestInSlot(interest, 'base_mood', speaker, speakerCtx)}"`
            : `"Ei ${targetName || 'pessoal'}, mudando totalmente de assunto: você também acha que a cadeira da sala de descanso tá torta ou sou só eu?"`,
        structureFamily: 'smalltalk_base_life',
        lexicalKey: `st_base_${speaker.id}`,
      },
      {
        text: `"Tava pensando em ${interest} agora há pouco, ${targetName || 'pessoal'}. O que você faz pra desligar a cabeça quando sai daqui?"`,
        structureFamily: 'smalltalk_hobby',
        lexicalKey: `st_hobby_${speaker.id}_${interest}`,
      },
      {
        text:
          tone === 'deep_bond' || tone === 'close'
            ? `"Você tá com cara de quem dormiu quatro horas de novo, ${targetName}. Bora dividir um lanche antes do próximo plantão."`
            : `"Pelo menos hoje deu pra respirar um pouco fora do barulho das sirenes, né ${targetName || 'colega'}?"`,
        structureFamily: 'smalltalk_warm',
        lexicalKey: `st_warm_${speaker.id}_${tone}`,
      },
      {
        text: `"Aposto um café que antes desse turno acabar alguém vai esquecer o rádio aberto na hora errada, ${targetName || 'colega'}!"`,
        structureFamily: 'smalltalk_radio_bet',
        lexicalKey: `st_rbet_${speaker.id}`,
      },
      {
        text: `"Ei ${targetName || 'colega'}, se a gente pudesse escolher o próximo upgrade da base, você pedia uma cafeteira decente ou poltronas que não rangem?"`,
        structureFamily: 'smalltalk_upgrade_wish',
        lexicalKey: `st_upgw_${speaker.id}`,
      },
    ];
  }

  const picked = pickFreshCandidate(smalltalkCandidates, history, seed, conversation);
  return {
    ...picked,
    text: applySignatureVoice(speaker, picked.text, `Ele puxou um papo tranquilo sobre o dia a dia!`),
    intent,
    expectsReply: !isReply,
    isSilence: false,
  };
}

/**
 * Requisito 4 — Interação real com o Operador (NUNCA Q&A padronizado!):
 * Interpreta o ato comunicativo do Operador através do DNA do herói, relação com o Operador,
 * emoção atual, subtexto e histórico — permitindo discordar, brincar, desconversar,
 * demonstrar desconforto ou ficar em silêncio!
 */
export function interpretOperatorMessageForHero(params: {
  hero: AgentState;
  operatorIntent:
    | 'praise'
    | 'harsh_order'
    | 'check_status'
    | 'health_concern'
    | 'romance_flirt'
    | 'banter_joke'
    | 'apology_empathy'
    | 'tactical_plan'
    | 'general';
  rawMessage: string;
  opRel?: OperatorRelation;
  subtext: BehavioralSubtext;
  history: readonly HeroUtteranceRecord[];
  activeMissionTitle: string | null;
  shiftNumber: number;
}): {
  utterance: RealizedUtterance;
  satDelta: number;
  trustDelta: number;
  respectDelta: number;
  kind: 'banter' | 'social' | 'conflict' | 'dispatch';
} {
  const { hero, operatorIntent, opRel, subtext, history, activeMissionTitle, shiftNumber } = params;
  const profile = getHeroSocialProfile(hero.id);
  const dna = profile.dna;
  const trust = opRel?.leadershipTrust ?? 55;
  const frustration = opRel?.frustration ?? 15;
  const closeness = opRel?.closeness ?? 40;
  const seed = shiftNumber * 13 + params.rawMessage.length + history.length * 5 + hero.id.length;
  const interest = dna.everydayInterests[Math.abs(seed) % dna.everydayInterests.length] ?? 'a pausa do turno';
  const heroCtx: PronounContext = {
    situation:
      operatorIntent === 'harsh_order' || operatorIntent === 'tactical_plan'
        ? 'serious'
        : operatorIntent === 'banter_joke'
          ? 'playful'
          : operatorIntent === 'romance_flirt'
            ? 'romantic'
            : 'casual',
    seed,
  };

  // Se o herói está profundamente frustrado ou com subtexto de ressentimento/desconfiança:
  // ele pode DESCONVERSAR, DISCORDAR ou FICAR EM SILÊNCIO mesmo diante de um elogio!
  if (
    (frustration >= 50 || trust < 32 || subtext.undercurrent === 'resentful_quiet') &&
    (operatorIntent === 'praise' || operatorIntent === 'general' || operatorIntent === 'banter_joke')
  ) {
    const guardedResponses = [
      {
        text:
          dna.irritationStyle === 'passive_silence'
            ? `*o rádio chiou por um segundo, mas ${hero.codename} preferiu não responder agora*`
            : dna.irritationStyle === 'cold_cut'
              ? `"Anotado, operador. Prefiro conversar quando as ações combinarem com o discurso."`
              : `"Agora veio elogio? Tsc... deixa eu terminar o que tô fazendo primeiro."`,
        structureFamily: 'op_guarded_pushback',
        lexicalKey: `op_guard_${hero.id}_${operatorIntent}`,
        isSilence: dna.irritationStyle === 'passive_silence',
      },
      {
        text: `"Tô ouvindo, operador. Só não tô no clima pra conversa fiada hoje."`,
        structureFamily: 'op_guarded_short',
        lexicalKey: `op_gshort_${hero.id}`,
        isSilence: false,
      },
    ];
    const picked = pickFreshCandidate(guardedResponses, history, seed);
    return {
      utterance: {
        ...picked,
        text: picked.isSilence
          ? picked.text
          : applySignatureVoice(hero, picked.text, 'Ele respondeu meio seco, ainda chateado...'),
        intent: picked.isSilence ? 'silent_observe' : 'deflect',
        expectsReply: false,
      },
      satDelta: operatorIntent === 'praise' ? 1 : 0,
      trustDelta: operatorIntent === 'praise' ? 1 : -1,
      respectDelta: 0,
      kind: 'social',
    };
  }

  // Elogio interpretado individualmente (NÃO mais 3 respostas fixas!)
  if (operatorIntent === 'praise') {
    const candidates = [
      {
        text:
          dna.affectionStyle === 'tsundere_denial'
            ? `"Para de fazer propaganda minha no canal aberto, operador... *tenta esconder um sorriso* Mas valeu."`
            : dna.humorStyle === 'meta_4th_wall'
              ? `"Opa! Elogio direto do Operador no rádio ao vivo! Já sinto a barra de moral dando um saltinho aqui!"`
              : dna.verbosity === 'laconic'
                ? `"...Agradeço. Continuo no meu ritmo."`
                : closeness >= 65
                  ? `"Haha, falando assim até parece que eu mereço folga ${formatInterestInSlot(interest, 'focus', hero, heroCtx)} depois do turno, chefe!"`
                  : `"Bom saber que você tá acompanhando de perto, operador. Isso tira um peso das costas."`,
        structureFamily: `op_praise_${dna.affectionStyle}`,
        lexicalKey: `op_praise_${hero.id}_${closeness >= 65 ? 'hi' : 'lo'}`,
      },
      {
        text:
          profile.praiseStyle === 'skeptical'
            ? `"Não precisa dourar a pílula, operador — se o resultado vier no fim do turno, a gente comemora."`
            : `"Valeu pela força no rádio! A propósito, se sobrar um minuto na base depois, preciso te falar sobre ${interest}."`,
        structureFamily: 'op_praise_pivot',
        lexicalKey: `op_ppiv_${hero.id}`,
      },
    ];
    const picked = pickFreshCandidate(candidates, history, seed);
    return {
      utterance: {
        ...picked,
        text: applySignatureVoice(hero, picked.text, 'Ele ficou felizão e deu joinha no rádio!'),
        intent: dna.affectionStyle === 'tsundere_denial' ? 'deflect' : 'share_experience',
        expectsReply: false,
        isSilence: false,
      },
      satDelta: profile.praiseStyle === 'skeptical' ? 2 : 4,
      trustDelta: 3,
      respectDelta: 2,
      kind: 'banter',
    };
  }

  // Cobrança dura / crítica -> pode discordar, rebater com humor, ficar desconfortável ou aceitar
  if (operatorIntent === 'harsh_order') {
    const acceptsFirm =
      hero.id === 'agent_trevor' || hero.id === 'agent_yuriko' || hero.id === 'agent_crow';
    const candidates = [
      {
        text: acceptsFirm
          ? `"Direto e sem rodeios. Prefiro quando o comando cobra com clareza."`
          : dna.disagreementStyle === 'defiant'
            ? `"Calma lá, operador. Quem tá tomando o impacto na rua sou eu — não precisa gritar no meu ouvido."`
            : dna.disagreementStyle === 'dismissive_joke'
              ? `"Eita, alguém acordou sem café na central hoje! Calma, chefe, eu tô cuidando da situação."`
              : dna.disagreementStyle === 'silent_withdrawal'
                ? `"...Entendido." *fica visivelmente mais ${g(hero, 'fechado', 'fechada', heroCtx)} na frequência*`
                : `"Beleza, entendi o recado... mas esse tom pesado não ajuda ninguém a pensar rápido."`,
        structureFamily: `op_harsh_${dna.disagreementStyle}`,
        lexicalKey: `op_harsh_${hero.id}`,
      },
    ];
    const picked = pickFreshCandidate(candidates, history, seed);
    return {
      utterance: {
        ...picked,
        text: applySignatureVoice(hero, picked.text, 'Ele fechou a cara com o tom ríspido...'),
        intent: acceptsFirm ? 'share_experience' : 'disagree',
        expectsReply: false,
        isSilence: false,
      },
      satDelta: acceptsFirm ? 2 : dna.disagreementStyle === 'defiant' ? -5 : -3,
      trustDelta: acceptsFirm ? 2 : -3,
      respectDelta: acceptsFirm ? 4 : -1,
      kind: acceptsFirm ? 'banter' : 'conflict',
    };
  }

  // Zoeira / assunto leve / cotidiano do Operador
  if (operatorIntent === 'banter_joke' || operatorIntent === 'general') {
    const candidates = [
      {
        text:
          dna.verbosity === 'laconic'
            ? activeMissionTitle
              ? `"...Foco em ${activeMissionTitle}. Conversamos depois."`
              : `"...Frequência livre. Eu ${formatInterestInSlot(interest, 'distracted', hero, heroCtx)}."`
            : dna.humorStyle === 'playful' || dna.humorStyle === 'meta_4th_wall'
              ? `"Haha, gostei do clima na central hoje! Só não me distrai demais senão eu começo a falar de ${interest} no meio do plantão!"`
              : dna.humorStyle === 'dry_sarcasm'
                ? `"Olha o Operador puxando assunto... tá entediado olhando o mapa aí dentro, é?"`
                : `"Na escuta, operador! Tava justamente pensando em ${interest} enquanto esperava o próximo sinal."`,
        structureFamily: `op_chat_${dna.humorStyle}`,
        lexicalKey: `op_chat_${hero.id}_${interest}`,
      },
      {
        text:
          subtext.undercurrent === 'protective_guilt'
            ? `"Tô por aqui, operador... só tentando manter a cabeça no lugar hoje."`
            : `"Recebido na frequência. Aproveita esse respiro aí na central que já já toca outro alarme."`,
        structureFamily: 'op_chat_casual',
        lexicalKey: `op_ccas_${hero.id}_${subtext.undercurrent}`,
      },
    ];
    const picked = pickFreshCandidate(candidates, history, seed);
    return {
      utterance: {
        ...picked,
        text: applySignatureVoice(hero, picked.text, `Ele respondeu de boa e comentou sobre ${interest}!`),
        intent: 'everyday_smalltalk',
        expectsReply: false,
        isSilence: false,
      },
      satDelta: 2,
      trustDelta: 2,
      respectDelta: 1,
      kind: 'banter',
    };
  }

  // Demais intenções (empatia, saúde, status, tática) com voz genuína
  const fallbackMap: Record<string, string> = {
    health_concern:
      hero.injuryLevel > 0
        ? dna.affectionStyle === 'action_over_words'
          ? `"...Estou ${g(hero, 'ferido', 'ferida', heroCtx)}, mas ainda me mantenho de pé. ${g(hero, 'Obrigado', 'Obrigada', heroCtx)} por perguntar."`
          : `"Ainda tá doendo um pouco, não vou mentir... valeu por checar antes de me jogar em outra fogueira."`
        : `"${g(hero, 'Inteiro', 'Inteira', heroCtx)} por aqui, operador — ${formatInterestInSlot(interest, 'need', hero, heroCtx)} quando esse turno fechar."`,
    apology_empathy:
      dna.verbosity === 'laconic'
        ? `"...Agradeço a honestidade. Seguimos em frente."`
        : `"Fico mais ${g(hero, 'tranquilo', 'tranquila', heroCtx)} ouvindo você falar aberto assim, operador. A gente segura junto."`,
    check_status: activeMissionTitle
      ? `"Em campo em ${activeMissionTitle}. Tudo sob controle daqui."`
      : `"De prontidão aqui na base — ${formatInterestInSlot(interest, 'distracted', hero, heroCtx)}, mas o rádio tá aberto."`,
    tactical_plan: activeMissionTitle
      ? `"Ajustando a aproximação em ${activeMissionTitle} conforme seu plano."`
      : `"Copiado, operador. Pode mandar a próxima coordenada quando abrir."`,
  };
  const chosenText = fallbackMap[operatorIntent] ?? `"Na escuta, operador."`;
  return {
    utterance: {
      text: applySignatureVoice(hero, chosenText, 'Ele respondeu atento no canal!'),
      intent: operatorIntent === 'apology_empathy' ? 'console' : 'share_experience',
      structureFamily: `op_${operatorIntent}_${hero.id}`,
      lexicalKey: `op_${operatorIntent}_${hero.id}_${shiftNumber}`,
      expectsReply: false,
      isSilence: false,
    },
    satDelta: operatorIntent === 'apology_empathy' || operatorIntent === 'health_concern' ? 4 : 2,
    trustDelta: 3,
    respectDelta: 2,
    kind: operatorIntent === 'check_status' || operatorIntent === 'tactical_plan' ? 'dispatch' : 'social',
  };
}
