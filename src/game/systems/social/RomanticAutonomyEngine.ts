import { getHeroSocialProfile } from '../../../data/socialProfiles';
import type {
  AgentState,
  SocialIntelligenceState,
  SocialScene,
  SocialSceneLine,
} from '../../models/types';
import type { RandomFn } from '../ProbabilityResolver';
import {
  evaluateRomanceEligibility,
  getRomanceRejectionLine,
} from '../RomanceService';
import {
  classifyRivalryKind,
  getDirectedRelation,
  updateDirectedRelation,
} from './DirectedRelationService';
import { applySignatureVoice } from './UtteranceRealizer';
import { g, pairGroup } from './PronounHelper';

export type RomanticResponseKind =
  | 'accept'
  | 'need_time'
  | 'gentle_reject'
  | 'direct_reject'
  | 'oblivious';

export interface RomanticInitiativeResult {
  initiator: AgentState;
  recipient: AgentState;
  kind: 'confession' | 'date_invite' | 'date_event' | 'relationship_tension';
  responseKind: RomanticResponseKind;
  scene: SocialScene;
  social: SocialIntelligenceState;
}

/**
 * Seção 5.3 — Reciprocidade e Consentimento real:
 * O destinatário avalia SEUS PRÓPRIOS sentimentos direcionais (B → A) e personalidade.
 * Atração unilateral NUNCA força reciprocidade; rejeição é respeitada sem destruir a amizade!
 */
export function evaluateRomanticResponse(
  social: SocialIntelligenceState,
  initiator: AgentState,
  recipient: AgentState,
  noBounds = false,
): RomanticResponseKind {
  const elig = evaluateRomanceEligibility(initiator, recipient, noBounds);
  if (!elig.eligible) {
    return getHeroSocialProfile(recipient.id).conflictStyle === 'confrontational'
      ? 'direct_reject'
      : 'gentle_reject';
  }

  const relBtoA = getDirectedRelation(social, recipient.id, initiator.id);
  const profB = getHeroSocialProfile(recipient.id);

  // Reciprocidade clara: atração + confiança/intimidade suficientes
  if (relBtoA.attraction >= 52 && relBtoA.trust >= 42 && relBtoA.resentment < 30) {
    return 'accept';
  }

  // Algum interesse, mas tímido ou precisa de mais tempo
  if (relBtoA.attraction >= 34 && relBtoA.friendship >= 40) {
    return profB.dna.rejectionFear >= 68 || relBtoA.intimacy < 35 ? 'need_time' : 'accept';
  }

  // Personalidade muito distraída/caótica pode nem entender a intenção de primeira
  if ((recipient.id === 'agent_zumbi' || recipient.id === 'agent_hai') && relBtoA.attraction < 30) {
    return 'oblivious';
  }

  // Sem atração suficiente -> rejeição coerente com a personalidade (sem obrigar briga!)
  if (profB.conflictStyle === 'confrontational' || profB.dna.verbosity === 'laconic') {
    return 'direct_reject';
  }
  return 'gentle_reject';
}

/**
 * Seção 5.2, 5.4, 5.5 e 5.6 — Gera iniciativa romântica autônoma, convite para encontro,
 * encontro efetivo de casal ou tensão/reconciliação realista (nunca drama aleatório!).
 */
export function evaluateAutonomousRomanticScene(
  social: SocialIntelligenceState,
  agents: readonly AgentState[],
  shiftNumber: number,
  excludeIds: ReadonlySet<string>,
  randomFn: RandomFn = Math.random,
): RomanticInitiativeResult | null {
  const pool = agents.filter((a) => !excludeIds.has(a.id) && a.availabilityStatus !== 'downed');
  if (pool.length < 2) return null;

  const noBounds = Boolean(social.noRomanceBounds);
  const recentTopics = new Set(social.recentTopicKeys.slice(-12));

  for (const a of pool) {
    const profA = getHeroSocialProfile(a.id);
    for (const b of pool) {
      if (a.id === b.id) continue;
      if ((a.refusesWomen && b.gender === 'female') || (b.refusesWomen && a.gender === 'female')) {
        continue;
      }

      const relAtoB = getDirectedRelation(social, a.id, b.id);
      const relBtoA = getDirectedRelation(social, b.id, a.id);
      const pairKey = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`;
      const isAlreadyCouple =
        relAtoB.romancePhase === 'committed' && relBtoA.romancePhase === 'committed';

      // A) Conflito amoroso REAL (somente se casal estabelecido tiver ressentimento/ciúme alto!)
      if (
        isAlreadyCouple &&
        (relAtoB.resentment >= 42 || relAtoB.jealousy >= 55 || relAtoB.trust < 36) &&
        !recentTopics.has(`rom_tension_${pairKey}`)
      ) {
        const lines: SocialSceneLine[] = [
          {
            speakerId: a.id,
            speakerName: a.codename,
            accentColor: a.portraitPlaceholder.accentColor,
            text: applySignatureVoice(
              a,
              relAtoB.jealousy >= 55
                ? `"Preciso ser ${g(a, 'honesto', 'honesta', { situation: 'tense' })} com você, ${b.codename}... tenho me sentido desconfortável vendo você tão distante comigo e tão ${g(b, 'próximo', 'próxima', { situation: 'tense' })} dos outros."`
                : `"A gente precisa conversar de verdade, ${b.codename}. Ultimamente parece que estamos correndo em direções opostas."`,
              `Ele está chateado e pediu uma conversa séria com ${b.codename}.`,
            ),
          },
          {
            speakerId: b.id,
            speakerName: b.codename,
            accentColor: b.portraitPlaceholder.accentColor,
            text: applySignatureVoice(
              b,
              `"Não foge de mim agora, ${a.codename}. Se estamos juntos, temos que resolver isso cara a cara — sem guardar rancor."`,
              `Ele respondeu pedindo calma para resolverem isso juntos.`,
            ),
          },
        ];

        const nextSocial = updateDirectedRelation(
          updateDirectedRelation(social, a.id, b.id, { resentment: -8, trust: 4 }, { shiftNumber, agents }),
          b.id,
          a.id,
          { resentment: -8, trust: 4 },
          { shiftNumber, agents },
        );

        const scene: SocialScene = {
          id: `scene_rom_tension_${pairKey}_t${shiftNumber}`,
          shiftNumber,
          kind: 'observed_conflict',
          sceneCategory: 'conflict',
          title: `💔 Conversa Séria de Casal: ${a.codename} & ${b.codename}`,
          contextTag: 'Relacionamento • Conflito & Reconciliação',
          participantIds: [a.id, b.id],
          lines,
          options: [
            {
              id: 'opt_rom_space',
              label: `Dar privacidade para que ${pairGroup(a, b, 'eles', 'elas', { situation: 'tense' }, { situation: 'tense' })} resolvam a relação entre si.`,
              intent: 'ignore',
            },
            {
              id: 'opt_rom_empathize',
              label: '"A pressão dos turnos cobra caro de qualquer relação. Respirem e ouçam um ao outro."',
              intent: 'empathize',
            },
          ],
          resolved: false,
          romanticMeta: { initiatorId: a.id, recipientId: b.id, kind: 'relationship_tension' },
        };

        return {
          initiator: a,
          recipient: b,
          kind: 'relationship_tension',
          responseKind: 'accept',
          scene,
          social: nextSocial,
        };
      }

      // B) Encontro (Date) orgânico de casal ou flerte avançado (Seção 5.4)
      if (
        (isAlreadyCouple || (relAtoB.romancePhase === 'dating_casual' && relBtoA.attraction >= 48)) &&
        !recentTopics.has(`rom_date_${pairKey}`) &&
        randomFn() < 0.35
      ) {
        const activityA = profA.dna.everydayInterests[shiftNumber % profA.dna.everydayInterests.length] ?? 'um café fora da base';
        const hasRivalry = classifyRivalryKind(relAtoB) !== 'none';
        const lines: SocialSceneLine[] = [
          {
            speakerId: a.id,
            speakerName: a.codename,
            accentColor: a.portraitPlaceholder.accentColor,
            text: applySignatureVoice(
              a,
              hasRivalry
                ? `"Bora sair um pouco dessa base, ${b.codename}? Topa ${activityA} — e quem perder a aposta paga o lanche!"`
                : `"Separei um tempo longe dos alarmes pra gente, ${b.codename}. Que tal ${activityA} só nós ${pairGroup(a, b, 'dois', 'duas', { situation: 'romantic' }, { situation: 'romantic' })} hoje?"`,
              `Ele convidou ${b.codename} para um encontro especial fora da rotina!`,
            ),
          },
          {
            speakerId: b.id,
            speakerName: b.codename,
            accentColor: b.portraitPlaceholder.accentColor,
            text: applySignatureVoice(
              b,
              hasRivalry
                ? `"Fechado, ${a.codename}! Só não reclama quando eu ganhar a aposta e o jantar no mesmo encontro."`
                : `"Eu estava torcendo pra você chamar, ${a.codename}. Vai ser ótimo desligar o rádio por uma noite."`,
              `Ele aceitou o encontro com um sorrisão enorme!`,
            ),
          },
        ];

        const nextSocial = updateDirectedRelation(
          updateDirectedRelation(
            social,
            a.id,
            b.id,
            { intimacy: 6, friendship: 4, attraction: 5, trust: 4 },
            { romancePhase: 'committed', shiftNumber, agents },
          ),
          b.id,
          a.id,
          { intimacy: 6, friendship: 4, attraction: 5, trust: 4 },
          { romancePhase: 'committed', shiftNumber, agents },
        );

        const scene: SocialScene = {
          id: `scene_date_${pairKey}_t${shiftNumber}`,
          shiftNumber,
          kind: 'observed_bonding',
          sceneCategory: 'date',
          title: `🌙 Encontro Fora de Serviço: ${a.codename} & ${b.codename}`,
          contextTag: 'Encontro Romântico • Vida Própria',
          participantIds: [a.id, b.id],
          lines,
          options: [
            {
              id: 'opt_date_privacy',
              label: `${pairGroup(a, b, 'Deixá-los', 'Deixá-las', { situation: 'romantic' }, { situation: 'romantic' })} aproveitar o encontro em paz sem interferir.`,
              intent: 'ignore',
            },
            {
              id: 'opt_date_bless',
              label: '"Aproveitem a folga — vocês merecem um respiro fora do plantão."',
              intent: 'praise',
            },
          ],
          resolved: false,
          romanticMeta: { initiatorId: a.id, recipientId: b.id, kind: 'date_event' },
        };

        return {
          initiator: a,
          recipient: b,
          kind: 'date_event',
          responseKind: 'accept',
          scene,
          social: nextSocial,
        };
      }

      // C) Iniciativa romântica / Declaração / Convite para sair (pode ser UNILATERAL e REJEITADA!)
      const alreadyTriedRecently =
        relAtoB.rejectedOnceShift !== undefined && shiftNumber - relAtoB.rejectedOnceShift < 4;
      const braveEnough =
        relAtoB.attraction >= 58 &&
        relAtoB.trust >= 38 &&
        relAtoB.attraction - profA.dna.rejectionFear * 0.28 >= 36;

      if (
        !isAlreadyCouple &&
        !alreadyTriedRecently &&
        braveEnough &&
        !recentTopics.has(`rom_init_${a.id}_${b.id}`) &&
        randomFn() < 0.42
      ) {
        const responseKind = evaluateRomanticResponse(social, a, b, noBounds);
        const initKind = relAtoB.intimacy >= 52 ? 'confession' : 'date_invite';
        const activity = profA.dna.everydayInterests[0] ?? 'um café fora da base';

        const openerText = applySignatureVoice(
          a,
          initKind === 'confession'
            ? profA.dna.affectionStyle === 'awkward_shy'
              ? `"${b.codename}, posso falar em particular? ...Eu sei que talvez seja súbito, mas comecei a sentir algo bem maior do que amizade por você."`
              : `"Olha, ${b.codename}, não sou de ficar escondendo o que sinto: eu tô completamente ${g(a, 'interessado', 'interessada', { situation: 'romantic' })} em você. Quer tentar algo de verdade comigo?"`
            : `"Ei ${b.codename}... tô querendo sair um pouco dessa base pra ${activity}. Você... toparia ir comigo, tipo um encontro?"`,
          `Ele tomou coragem e abriu o coração pra ${b.codename}!`,
        );

        let replyText: string;
        let nextSocial = social;

        if (responseKind === 'accept') {
          replyText = applySignatureVoice(
            b,
            initKind === 'confession'
              ? `"Você não faz ideia de há quanto tempo eu queria ouvir isso, ${a.codename}... sim, eu quero tentar com você."`
              : `"Pensei que você nunca fosse chamar, ${a.codename}. Combinado — quero muito sair com você."`,
            `Ele aceitou todo feliz — é recíproco!`,
          );
          const targetPhase = initKind === 'confession' ? 'committed' : 'dating_casual';
          nextSocial = updateDirectedRelation(
            updateDirectedRelation(
              social,
              a.id,
              b.id,
              { attraction: 10, intimacy: 10, trust: 6, friendship: 4 },
              { romancePhase: targetPhase, shiftNumber, agents },
            ),
            b.id,
            a.id,
            { attraction: 10, intimacy: 10, trust: 6, friendship: 4 },
            { romancePhase: targetPhase, shiftNumber, agents },
          );
        } else if (responseKind === 'need_time') {
          replyText = applySignatureVoice(
            b,
            `"...Fiquei ${g(b, 'surpreso', 'surpresa', { situation: 'romantic' })}, ${a.codename}. Eu gosto muito de você, de verdade — mas preciso de um pouco de tempo pra entender meus sentimentos com calma."`,
            `Ele pediu um tempinho pra pensar, com carinho.`,
          );
          nextSocial = updateDirectedRelation(
            updateDirectedRelation(
              social,
              a.id,
              b.id,
              { intimacy: 4, trust: 3 },
              { romancePhase: 'date_invited', shiftNumber, agents },
            ),
            b.id,
            a.id,
            { attraction: 8, intimacy: 4, trust: 3 },
            { romancePhase: 'curious', shiftNumber, agents },
          );
        } else if (responseKind === 'oblivious') {
          replyText = applySignatureVoice(
            b,
            `"Opa, sair pra comer depois do turno?! Bora!! Vou chamar o pessoal todo também — espera, por que você tá com essa cara?!"`,
            `Ele nem percebeu que era um convite romântico!`,
          );
          nextSocial = updateDirectedRelation(
            social,
            a.id,
            b.id,
            { friendship: 2 },
            { shiftNumber, agents },
          );
        } else {
          // Rejeição gentil ou direta (preservando amizade sempre que possível!)
          const elig = evaluateRomanceEligibility(a, b, noBounds);
          replyText = !elig.eligible
            ? getRomanceRejectionLine(b, a.codename, a.gender)
            : responseKind === 'direct_reject'
              ? applySignatureVoice(
                  b,
                  `"Prefiro ser ${g(b, 'honesto', 'honesta', { situation: 'serious' })} com você agora, ${a.codename}: eu respeito você, mas não sinto o mesmo. Não quero alimentar falsa expectativa."`,
                  `Ele recusou direto, mas com respeito.`,
                )
              : applySignatureVoice(
                  b,
                  `"Você é muito importante pra mim, ${a.codename}, e eu valorizo demais a nossa amizade... mas não consigo corresponder desse jeito. Espero que continuemos ${pairGroup(a, b, 'próximos', 'próximas')}."`,
                  `Ele recusou com gentileza para não perder a amizade.`,
                );
          // Rejeição NÃO destrói automaticamente a amizade! Reduz atração gradualmente e registra cooldown.
          nextSocial = updateDirectedRelation(
            social,
            a.id,
            b.id,
            { attraction: -12, intimacy: -3 },
            { rejectedOnceShift: shiftNumber, shiftNumber, agents },
          );
        }

        const scene: SocialScene = {
          id: `scene_rom_init_${a.id}_${b.id}_t${shiftNumber}`,
          shiftNumber,
          kind: 'observed_bonding',
          sceneCategory: 'romance_initiative',
          title:
            responseKind === 'accept'
              ? `❤️ Iniciativa Romântica: ${a.codename} & ${b.codename}`
              : `💘 Conversa Particular: ${a.codename} & ${b.codename}`,
          contextTag:
            responseKind === 'accept'
              ? 'Romance Orgânico • Recíproco'
              : responseKind === 'need_time'
                ? 'Romance Orgânico • Em Reflexão'
                : 'Iniciativa Romântica • Resposta Honesta',
          participantIds: [a.id, b.id],
          lines: [
            {
              speakerId: a.id,
              speakerName: a.codename,
              accentColor: a.portraitPlaceholder.accentColor,
              text: openerText,
            },
            {
              speakerId: b.id,
              speakerName: b.codename,
              accentColor: b.portraitPlaceholder.accentColor,
              text: replyText,
            },
          ],
          options: [
            {
              id: 'opt_rom_observe',
              label: `Apenas respeitar o momento particular ${pairGroup(a, b, 'deles', 'delas', { situation: 'romantic' }, { situation: 'romantic' })} sem interferir.`,
              intent: 'ignore',
            },
            {
              id: 'opt_rom_support',
              label:
                responseKind === 'accept'
                  ? `"Fico feliz ${pairGroup(a, b, 'pelos dois', 'pelas duas', { situation: 'romantic' }, { situation: 'romantic' })}. Só mantenham a cabeça no lugar lá fora."`
                  : '"Coragem falar a verdade cara a cara. A base segue unida."',
              intent: 'empathize',
            },
          ],
          resolved: false,
          noRelationshipImpact: responseKind !== 'accept',
          romanticMeta: { initiatorId: a.id, recipientId: b.id, kind: initKind },
        };

        return {
          initiator: a,
          recipient: b,
          kind: initKind,
          responseKind,
          scene,
          social: nextSocial,
        };
      }
    }
  }

  return null;
}
