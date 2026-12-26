import { getHeroSocialProfile } from '../../../data/socialProfiles';
import type {
  AgentState,
  BehavioralSubtext,
  CommunicativeIntent,
  ConversationState,
  ConversationTopicDomain,
  DirectedHeroRelation,
  HeroUtteranceRecord,
  SocialIntelligenceState,
} from '../../models/types';
import type { RandomFn } from '../ProbabilityResolver';
import {
  classifyRivalryKind,
  computeAffinityToneTier,
  getDirectedRelation,
} from './DirectedRelationService';
import { getIntentFreshnessWeight } from './RepetitionGuard';

export interface PlannedSocialInitiative {
  initiator: AgentState;
  target: AgentState;
  bystander?: AgentState;
  motive:
    | 'seek_close_friend'
    | 'romantic_approach'
    | 'rival_banter'
    | 'comfort_isolated'
    | 'synergy_checkin'
    | 'reunion_gap'
    | 'curiosity_low_aff'
    | 'everyday_chat'
    | 'hostile_friction';
  topicDomain: ConversationTopicDomain;
  topicLabel: string;
}

/**
 * Motor de Decisão Social (Seção 4 e Seção 10):
 * Avalia motivos reais para um personagem procurar outro (sem monopolizar o Break
 * apenas com melhores amigos e permitindo interações de baixa afinidade por curiosidade/conflito).
 */
export function planSocialInitiative(
  social: SocialIntelligenceState,
  agents: readonly AgentState[],
  shiftNumber: number,
  excludeIds: ReadonlySet<string>,
  randomFn: RandomFn = Math.random,
): PlannedSocialInitiative | null {
  const pool = agents.filter((a) => !excludeIds.has(a.id) && a.availabilityStatus !== 'downed');
  if (pool.length < 2) return null;

  const recentTopics = new Set(social.recentTopicKeys.slice(-10));
  const candidates: Array<{ plan: PlannedSocialInitiative; score: number }> = [];

  for (const a of pool) {
    const profA = getHeroSocialProfile(a.id);
    const emoA = social.emotions[a.id];

    for (const b of pool) {
      if (a.id === b.id) continue;
      if ((a.refusesWomen && b.gender === 'female') || (b.refusesWomen && a.gender === 'female')) {
        continue;
      }

      const relAtoB = getDirectedRelation(social, a.id, b.id);
      const toneAtoB = computeAffinityToneTier(relAtoB);
      const rivalryKind = classifyRivalryKind(relAtoB);
      const tpB = social.teamPerceptions[b.id];
      const emoB = social.emotions[b.id];
      const pairKey = a.id < b.id ? `${a.id}::${b.id}` : `${b.id}::${a.id}`;

      // Anti-monopólio: se esse par acabou de conversar, reduz drasticamente o peso
      const recentlyInteracted =
        recentTopics.has(`init_pair_${pairKey}`) ||
        (relAtoB.lastInteractedShift ?? -99) >= shiftNumber;
      const monopolyFactor = recentlyInteracted ? 0.22 : 1.0;

      // Personalidade influencia iniciativa: extrovertidos puxam mais, lacônicos observam mais
      const driveFactor = 0.55 + (profA.dna.initiationDrive / 100) * 0.7;

      // 1) Interesse romântico ou casal estabelecido
      if (
        relAtoB.attraction >= 48 ||
        relAtoB.romancePhase === 'committed' ||
        relAtoB.romancePhase === 'dating_casual'
      ) {
        const interest =
          profA.dna.everydayInterests[shiftNumber % profA.dna.everydayInterests.length] ??
          'tempo livre na base';
        candidates.push({
          plan: {
            initiator: a,
            target: b,
            motive: 'romantic_approach',
            topicDomain: 'relationship',
            topicLabel: `Aproximação pessoal (${interest})`,
          },
          score: (24 + relAtoB.attraction * 0.35) * driveFactor * monopolyFactor,
        });
      }

      // 2) Rivalidade saudável / competitiva / hostil
      if (rivalryKind !== 'none') {
        candidates.push({
          plan: {
            initiator: a,
            target: b,
            motive: rivalryKind === 'hostile' ? 'hostile_friction' : 'rival_banter',
            topicDomain: 'rivalry',
            topicLabel:
              rivalryKind === 'hostile'
                ? 'Tensão mal resolvida na base'
                : 'Disputa de desempenho e provocação',
          },
          score: (20 + relAtoB.rivalry * 0.3) * driveFactor * monopolyFactor,
        });
      }

      // 3) Melhor amigo / vínculo forte (compartilhar novidade ou conversa cotidiana)
      if (toneAtoB === 'deep_bond' || toneAtoB === 'close') {
        const interest =
          profA.dna.everydayInterests[(shiftNumber + a.id.length) % profA.dna.everydayInterests.length] ??
          'rotina na copa';
        candidates.push({
          plan: {
            initiator: a,
            target: b,
            motive: 'seek_close_friend',
            topicDomain: 'everyday',
            topicLabel: interest,
          },
          score: (18 + relAtoB.friendship * 0.25) * driveFactor * monopolyFactor,
        });
      }

      // 4) Perceber colega isolado/estressado e decidir se aproximar
      if (
        ((tpB?.isolation ?? 20) >= 42 || (emoB?.stress ?? 20) >= 52 || b.injuryLevel > 0) &&
        profA.conflictStyle === 'diplomatic'
      ) {
        candidates.push({
          plan: {
            initiator: a,
            target: b,
            motive: 'comfort_isolated',
            topicDomain: 'personal',
            topicLabel: 'Checar como o colega está aguentando a rotina',
          },
          score: 26 * driveFactor * monopolyFactor,
        });
      }

      // 5) Parceiro de alta sinergia profissional (mesmo com amizade baixa!)
      if (relAtoB.synergy >= 62) {
        candidates.push({
          plan: {
            initiator: a,
            target: b,
            motive: 'synergy_checkin',
            topicDomain: 'base_life',
            topicLabel: 'Ajuste de ritmo e rotina de treino',
          },
          score: (15 + relAtoB.synergy * 0.18) * driveFactor * monopolyFactor,
        });
      }

      // 6) Curiosidade / conversa cotidiana entre colegas com baixa afinidade (evita guetos sociais!)
      const gapShifts = shiftNumber - (relAtoB.lastInteractedShift ?? 0);
      const interest =
        profA.dna.everydayInterests[(shiftNumber + b.id.length) % profA.dna.everydayInterests.length] ??
        'café da base';
      candidates.push({
        plan: {
          initiator: a,
          target: b,
          motive: gapShifts >= 3 ? 'reunion_gap' : toneAtoB === 'stranger' ? 'curiosity_low_aff' : 'everyday_chat',
          topicDomain: 'everyday',
          topicLabel: interest,
        },
        score:
          (12 + Math.min(10, gapShifts * 2) - (emoA?.fatigue ?? 10) * 0.08) *
          driveFactor *
          monopolyFactor,
      });
    }
  }

  if (candidates.length === 0) return null;

  // Seleção probabilística ponderada (limiares orientam probabilidade, não são gatilhos rígidos!)
  const total = candidates.reduce((acc, c) => acc + Math.max(1, c.score), 0);
  let roll = randomFn() * total;
  let picked = candidates[0].plan;
  for (const c of candidates) {
    roll -= Math.max(1, c.score);
    if (roll <= 0) {
      picked = c.plan;
      break;
    }
  }

  // Possível 3º participante (observador / interrupção natural na conversa!)
  const bystanderCandidates = pool.filter(
    (c) =>
      c.id !== picked.initiator.id &&
      c.id !== picked.target.id &&
      !(c.refusesWomen && (picked.initiator.gender === 'female' || picked.target.gender === 'female')),
  );
  if (bystanderCandidates.length > 0 && randomFn() < 0.45) {
    const bystander = bystanderCandidates[Math.floor(randomFn() * bystanderCandidates.length)];
    picked = { ...picked, bystander };
  }

  return picked;
}

/**
 * Requisito 1 — Intenção ANTES do diálogo:
 * Decide o que o personagem realmente pretende fazer nesta fala (provocar, brincar,
 * consolar, demonstrar interesse, desconversar, discordar, chamar atenção, compartilhar,
 * demonstrar insegurança, assunto cotidiano, comentário solto ou observar em silêncio).
 */
export function planCommunicativeIntent(
  speaker: AgentState,
  target: AgentState | undefined,
  relSpeakerToTarget: DirectedHeroRelation | undefined,
  subtext: BehavioralSubtext,
  conversation: ConversationState | undefined,
  history: readonly HeroUtteranceRecord[],
  randomFn: RandomFn = Math.random,
  isReply = false,
): CommunicativeIntent {
  const profile = getHeroSocialProfile(speaker.id);
  const dna = profile.dna;
  const lastTurn = conversation?.turns[conversation.turns.length - 1];
  const rivalryKind = relSpeakerToTarget ? classifyRivalryKind(relSpeakerToTarget) : 'none';
  const tone = relSpeakerToTarget ? computeAffinityToneTier(relSpeakerToTarget) : 'stranger';

  const weights: Record<CommunicativeIntent, number> = {
    provoke: 6,
    joke: 10,
    console: 5,
    show_interest: 8,
    deflect: 7,
    disagree: 6,
    seek_attention: 6,
    share_experience: 9,
    show_insecurity: 5,
    everyday_smalltalk: 14,
    idle_remark: 7,
    silent_observe: 6,
  };

  // 1) Personalidade molda intenções naturais
  if (dna.verbosity === 'laconic') {
    weights.silent_observe += 14;
    weights.deflect += 8;
    weights.everyday_smalltalk -= 6;
  }
  if (dna.humorStyle === 'playful' || dna.humorStyle === 'meta_4th_wall' || dna.humorStyle === 'inappropriate') {
    weights.joke += 16;
    weights.provoke += 7;
  }
  if (dna.humorStyle === 'dry_sarcasm') {
    weights.provoke += 10;
    weights.deflect += 7;
  }
  if (dna.initiationDrive >= 75) {
    weights.seek_attention += 8;
    weights.everyday_smalltalk += 8;
    weights.silent_observe -= 4;
  }
  if (dna.affectionStyle === 'awkward_shy' || dna.affectionStyle === 'tsundere_denial') {
    weights.deflect += 9;
    weights.show_insecurity += 6;
  }

  // 2) Subtexto vindo da memória (sem citar a memória!)
  if (subtext.undercurrent === 'resentful_quiet' || subtext.undercurrent === 'guarded_distrust') {
    weights.deflect += 16;
    weights.disagree += 12;
    weights.silent_observe += 12;
    weights.joke -= 7;
  } else if (subtext.undercurrent === 'wounded_pride') {
    weights.provoke += 12;
    weights.seek_attention += 10;
    weights.disagree += 8;
  } else if (subtext.undercurrent === 'lingering_grief' || subtext.undercurrent === 'protective_guilt') {
    weights.show_insecurity += 14;
    weights.silent_observe += 10;
    weights.deflect += 8;
    weights.joke -= 8;
  } else if (subtext.undercurrent === 'unspoken_jealousy') {
    weights.provoke += 14;
    weights.deflect += 10;
  } else if (subtext.undercurrent === 'restless_boredom') {
    weights.idle_remark += 14;
    weights.everyday_smalltalk += 10;
    weights.provoke += 6;
  }

  // 3) Relação direcional com o interlocutor (A → B)
  if (relSpeakerToTarget) {
    if (rivalryKind === 'hostile') {
      weights.disagree += 18;
      weights.provoke += 16;
      weights.silent_observe += 10;
      weights.show_interest = 1;
      weights.console = 1;
    } else if (rivalryKind === 'competitive') {
      weights.provoke += 18;
      weights.seek_attention += 10;
      weights.disagree += 8;
    } else if (rivalryKind === 'healthy') {
      weights.provoke += 15;
      weights.joke += 14;
    }

    if (relSpeakerToTarget.attraction >= 45) {
      weights.show_interest += 18;
      if (dna.affectionStyle === 'teasing' || rivalryKind !== 'none') {
        weights.provoke += 10;
        weights.joke += 10;
      } else if (dna.affectionStyle === 'awkward_shy' || dna.affectionStyle === 'tsundere_denial') {
        weights.deflect += 10;
        weights.show_insecurity += 8;
      }
    }

    if (tone === 'deep_bond' || tone === 'close') {
      weights.share_experience += 12;
      weights.joke += 10;
      weights.console += 8;
      weights.show_insecurity += 8;
    } else if (tone === 'stranger') {
      weights.everyday_smalltalk += 10;
      weights.show_insecurity = 2;
      weights.console = 3;
    }
  }

  // 4) Reação ao que ACABOU de acontecer na conversa
  if (isReply && lastTurn) {
    weights.idle_remark = 1; // réplica não é comentário solto
    if (lastTurn.intent === 'provoke') {
      weights.disagree += 12;
      weights.joke += 10;
      weights.provoke += 10;
      weights.deflect += 8;
    } else if (lastTurn.intent === 'show_insecurity') {
      weights.console += 22;
      weights.share_experience += 8;
    } else if (lastTurn.intent === 'show_interest') {
      if ((relSpeakerToTarget?.attraction ?? 0) >= 40) {
        weights.show_interest += 18;
        weights.joke += 10;
      } else {
        weights.deflect += 18;
        weights.everyday_smalltalk += 10;
      }
    } else if (lastTurn.intent === 'everyday_smalltalk' || lastTurn.intent === 'joke') {
      weights.joke += 12;
      weights.share_experience += 10;
      weights.everyday_smalltalk += 10;
    } else if (lastTurn.intent === 'silent_observe') {
      weights.everyday_smalltalk += 12;
      weights.deflect += 8;
    }
  } else if (!target) {
    // Comentário solto no rádio sem alvo específico
    weights.idle_remark += 18;
    weights.everyday_smalltalk += 14;
    weights.silent_observe += 8;
  }

  // 5) Controle anti-repetição: aplica freshness por histórico individual do herói!
  const entries = (Object.keys(weights) as CommunicativeIntent[]).map((intent) => ({
    intent,
    score: Math.max(0.5, weights[intent]) * getIntentFreshnessWeight(history, intent),
  }));

  const total = entries.reduce((acc, e) => acc + e.score, 0);
  let roll = randomFn() * total;
  for (const e of entries) {
    roll -= e.score;
    if (roll <= 0) return e.intent;
  }
  return entries[0].intent;
}
