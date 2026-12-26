import { getHeroSocialProfile } from '../../../data/socialProfiles';
import type {
  AgentState,
  ConversationClimate,
  ConversationState,
  ConversationTurn,
  SocialIntelligenceState,
} from '../../models/types';
import type { RandomFn } from '../ProbabilityResolver';
import {
  classifyRivalryKind,
  getDirectedRelation,
  updateDirectedRelation,
} from './DirectedRelationService';
import { planCommunicativeIntent, type PlannedSocialInitiative } from './IntentPlanner';
import { getHeroUtteranceHistory, recordHeroUtterance } from './RepetitionGuard';
import { interpretHeroSubtext } from './SubtextInterpreter';
import { realizeSocialUtterance } from './UtteranceRealizer';

function deriveClimate(
  relAtoB: ReturnType<typeof getDirectedRelation>,
  intentA: string,
  intentB: string,
): ConversationClimate {
  const riv = classifyRivalryKind(relAtoB);
  if (riv === 'hostile' || intentA === 'disagree' || intentB === 'disagree') return 'tense';
  if (intentA === 'show_interest' || intentB === 'show_interest') {
    return relAtoB.attraction >= 55 ? 'warm' : 'awkward';
  }
  if (intentA === 'joke' || intentB === 'joke' || riv === 'healthy') return 'playful';
  if (intentA === 'deflect' || intentB === 'deflect' || intentA === 'silent_observe') return 'guarded';
  return 'relaxed';
}

/**
 * Cria uma conversa social orgânica com ESTADO PERSISTENTE (`ConversationState`),
 * contendo 2 ou 3 participantes, intenções explícitas antes de cada fala,
 * respeito à assimetria A→B ≠ B→A, possíveis interrupções de 3º herói e mudança de assunto!
 */
export function createOrganicConversation(
  social: SocialIntelligenceState,
  agents: readonly AgentState[],
  plan: PlannedSocialInitiative,
  shiftNumber: number,
  randomFn: RandomFn = Math.random,
): { conversation: ConversationState; social: SocialIntelligenceState } {
  const { initiator, target, bystander } = plan;
  const relAtoB = getDirectedRelation(social, initiator.id, target.id);
  const relBtoA = getDirectedRelation(social, target.id, initiator.id);

  const subA = interpretHeroSubtext(social, initiator, agents, target.id);
  const subB = interpretHeroSubtext(social, target, agents, initiator.id);

  let nextSocial = social;
  const histA = getHeroUtteranceHistory(nextSocial, initiator.id);
  const histB = getHeroUtteranceHistory(nextSocial, target.id);

  // Turno 1: Intenção do iniciador -> Realização da fala
  const intentA = planCommunicativeIntent(
    initiator,
    target,
    relAtoB,
    subA,
    undefined,
    histA,
    randomFn,
    false,
  );
  const uttA = realizeSocialUtterance({
    speaker: initiator,
    target,
    intent: intentA,
    relSpeakerToTarget: relAtoB,
    subtext: subA,
    history: histA,
    shiftNumber,
    seed: Math.floor(randomFn() * 1000),
  });
  nextSocial = recordHeroUtterance(nextSocial, initiator.id, {
    intent: intentA,
    structureFamily: uttA.structureFamily,
    topicDomain: plan.topicDomain,
    lexicalKey: uttA.lexicalKey,
    shiftNumber,
  });

  const turn1: ConversationTurn = {
    speakerId: initiator.id,
    speakerName: initiator.codename,
    accentColor: initiator.portraitPlaceholder.accentColor,
    intent: intentA,
    text: uttA.text,
    addressedToId: target.id,
    expectsReply: uttA.expectsReply,
    isSilence: uttA.isSilence,
  };

  const participants = bystander
    ? [initiator.id, target.id, bystander.id]
    : [initiator.id, target.id];

  const baseState: ConversationState = {
    id: `conv_${initiator.id}_${target.id}_t${shiftNumber}_${Math.floor(randomFn() * 9999)}`,
    participants,
    currentTopic: plan.topicLabel,
    topicDomain: plan.topicDomain,
    emotionalClimate: 'relaxed',
    turns: [turn1],
    participantIntents: { [initiator.id]: intentA },
    engagement: {
      [initiator.id]: intentA === 'silent_observe' ? 'observing' : 'engaged',
      [target.id]: 'engaged',
      ...(bystander ? { [bystander.id]: 'observing' } : {}),
    },
    sharedReferences: [plan.topicLabel],
    pendingTopics: [],
    topicShifts: 0,
  };

  // Turno 2: Réplica do alvo (avaliando sua PRÓPRIA relação B → A e o que A acabou de dizer!)
  const intentB = planCommunicativeIntent(
    target,
    initiator,
    relBtoA,
    subB,
    baseState,
    histB,
    randomFn,
    true,
  );
  const uttB = realizeSocialUtterance({
    speaker: target,
    target: initiator,
    intent: intentB,
    relSpeakerToTarget: relBtoA,
    subtext: subB,
    conversation: baseState,
    history: histB,
    shiftNumber,
    seed: Math.floor(randomFn() * 1000) + 17,
  });
  nextSocial = recordHeroUtterance(nextSocial, target.id, {
    intent: intentB,
    structureFamily: uttB.structureFamily,
    topicDomain: plan.topicDomain,
    lexicalKey: uttB.lexicalKey,
    shiftNumber,
  });

  const turn2: ConversationTurn = {
    speakerId: target.id,
    speakerName: target.codename,
    accentColor: target.portraitPlaceholder.accentColor,
    intent: intentB,
    text: uttB.text,
    addressedToId: initiator.id,
    expectsReply: uttB.expectsReply,
    isSilence: uttB.isSilence,
  };

  baseState.turns.push(turn2);
  baseState.participantIntents[target.id] = intentB;
  baseState.engagement[target.id] =
    intentB === 'silent_observe'
      ? 'observing'
      : intentB === 'deflect'
        ? 'avoiding'
        : 'engaged';
  baseState.emotionalClimate = deriveClimate(relAtoB, intentA, intentB);

  if (intentB === 'deflect') {
    baseState.topicShifts += 1;
    baseState.pendingTopics.push(baseState.currentTopic);
    const profB = getHeroSocialProfile(target.id);
    baseState.currentTopic = profB.dna.everydayInterests[0] ?? 'assunto desviado';
  }

  // Turno 3 opcional: Interrupção natural de um 3º participante (ou observação silenciosa!)
  if (bystander) {
    const profC = getHeroSocialProfile(bystander.id);
    const relCtoA = getDirectedRelation(nextSocial, bystander.id, initiator.id);
    const subC = interpretHeroSubtext(nextSocial, bystander, agents, initiator.id);
    const histC = getHeroUtteranceHistory(nextSocial, bystander.id);
    const wantsToChimeIn = randomFn() < profC.dna.initiationDrive / 115;

    const intentC = wantsToChimeIn
      ? planCommunicativeIntent(
          bystander,
          initiator,
          relCtoA,
          subC,
          baseState,
          histC,
          randomFn,
          true,
        )
      : 'silent_observe';

    const uttC = realizeSocialUtterance({
      speaker: bystander,
      target: initiator,
      intent: intentC,
      relSpeakerToTarget: relCtoA,
      subtext: subC,
      conversation: baseState,
      history: histC,
      shiftNumber,
      seed: Math.floor(randomFn() * 1000) + 41,
    });
    nextSocial = recordHeroUtterance(nextSocial, bystander.id, {
      intent: intentC,
      structureFamily: uttC.structureFamily,
      topicDomain: plan.topicDomain,
      lexicalKey: uttC.lexicalKey,
      shiftNumber,
    });

    baseState.turns.push({
      speakerId: bystander.id,
      speakerName: bystander.codename,
      accentColor: bystander.portraitPlaceholder.accentColor,
      intent: intentC,
      text: uttC.text,
      addressedToId: initiator.id,
      expectsReply: false,
      isSilence: uttC.isSilence,
    });
    baseState.participantIntents[bystander.id] = intentC;
    baseState.engagement[bystander.id] = uttC.isSilence ? 'disinterested' : 'engaged';
  }

  // Marca lastInteractedShift suavemente (SEM inflar afinidade automaticamente por conversa casual!)
  nextSocial = updateDirectedRelation(nextSocial, initiator.id, target.id, {}, { shiftNumber });
  nextSocial = updateDirectedRelation(nextSocial, target.id, initiator.id, {}, { shiftNumber });

  return {
    conversation: baseState,
    social: nextSocial,
  };
}

/**
 * Avança mais 1 turno natural em uma conversa já existente (permite continuar ouvindo
 * uma cena no Break Social ou estender um tópico no Rádio de Campo!).
 */
export function advanceConversationOneTurn(
  social: SocialIntelligenceState,
  agents: readonly AgentState[],
  conversation: ConversationState,
  shiftNumber: number,
  randomFn: RandomFn = Math.random,
): { conversation: ConversationState; turn: ConversationTurn; social: SocialIntelligenceState } | null {
  const lastTurn = conversation.turns[conversation.turns.length - 1];
  const candidateIds = conversation.participants.filter((id) => id !== lastTurn?.speakerId);
  if (candidateIds.length === 0) return null;

  const speakerId = candidateIds[Math.floor(randomFn() * candidateIds.length)];
  const targetId = lastTurn?.speakerId ?? conversation.participants.find((id) => id !== speakerId);
  const speaker = agents.find((a) => a.id === speakerId);
  const target = targetId ? agents.find((a) => a.id === targetId) : undefined;
  if (!speaker) return null;

  const rel = target ? getDirectedRelation(social, speaker.id, target.id) : undefined;
  const sub = interpretHeroSubtext(social, speaker, agents, target?.id);
  const hist = getHeroUtteranceHistory(social, speaker.id);
  const intent = planCommunicativeIntent(
    speaker,
    target,
    rel,
    sub,
    conversation,
    hist,
    randomFn,
    true,
  );
  const utt = realizeSocialUtterance({
    speaker,
    target,
    intent,
    relSpeakerToTarget: rel,
    subtext: sub,
    conversation,
    history: hist,
    shiftNumber,
    seed: conversation.turns.length * 29 + shiftNumber,
  });

  const nextSocial = recordHeroUtterance(social, speaker.id, {
    intent,
    structureFamily: utt.structureFamily,
    topicDomain: conversation.topicDomain,
    lexicalKey: utt.lexicalKey,
    shiftNumber,
  });

  const turn: ConversationTurn = {
    speakerId: speaker.id,
    speakerName: speaker.codename,
    accentColor: speaker.portraitPlaceholder.accentColor,
    intent,
    text: utt.text,
    addressedToId: target?.id,
    expectsReply: utt.expectsReply,
    isSilence: utt.isSilence,
  };

  const shifted = intent === 'deflect' || (intent === 'everyday_smalltalk' && conversation.topicDomain !== 'everyday');
  const nextConv: ConversationState = {
    ...conversation,
    turns: [...conversation.turns, turn].slice(-10),
    participantIntents: {
      ...conversation.participantIntents,
      [speaker.id]: intent,
    },
    engagement: {
      ...conversation.engagement,
      [speaker.id]: utt.isSilence ? 'observing' : intent === 'deflect' ? 'avoiding' : 'engaged',
    },
    topicShifts: conversation.topicShifts + (shifted ? 1 : 0),
    pendingTopics: shifted
      ? [...conversation.pendingTopics, conversation.currentTopic].slice(-4)
      : conversation.pendingTopics,
  };

  return {
    conversation: nextConv,
    turn,
    social: nextSocial,
  };
}
