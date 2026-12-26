import type {
  AgentState,
  BehavioralSubtext,
  SocialIntelligenceState,
} from '../../models/types';
import { getDirectedRelation } from './DirectedRelationService';

/**
 * Interpreta memórias, emoções e relações direcionais como SUBTEXTO COMPORTAMENTAL,
 * sem nunca converter memórias literalmente em recitação de log!
 */
export function interpretHeroSubtext(
  social: SocialIntelligenceState | undefined,
  hero: AgentState,
  roster: readonly AgentState[],
  targetId?: string,
): BehavioralSubtext {
  if (!social) {
    return { undercurrent: 'relaxed_ease', intensity: 15, avoidedHeroIds: [] };
  }

  const emo = social.emotions[hero.id];
  const opRel = social.operatorRelations[hero.id];
  const heroMemories = social.memories.filter(
    (m) => m.participants.includes(hero.id) || m.knownByIds.includes(hero.id),
  );

  const avoidedHeroIds: string[] = [];
  for (const mate of roster) {
    if (mate.id === hero.id) continue;
    const rel = getDirectedRelation(social, hero.id, mate.id);
    if (rel.resentment >= 45 || (rel.rivalry >= 55 && rel.trust < 30)) {
      avoidedHeroIds.push(mate.id);
    }
    if (hero.refusesWomen && mate.gender === 'female') {
      avoidedHeroIds.push(mate.id);
    }
  }

  // 1) Luto persistente (ex.: perda da Trinity para Nick ou colegas muito próximos)
  if (
    emo?.mood === 'Em Luto Profundo' ||
    (hero.id === 'agent_nick' && heroMemories.some((m) => m.type === 'trinity_death'))
  ) {
    return {
      undercurrent: 'lingering_grief',
      intensity: Math.max(60, emo?.guilt ?? 65),
      avoidedHeroIds,
    };
  }

  // 2) Ressentimento silencioso direcionado ao alvo específico
  if (targetId) {
    const targetRel = getDirectedRelation(social, hero.id, targetId);
    if (targetRel.resentment >= 40) {
      return {
        undercurrent: 'resentful_quiet',
        intensity: targetRel.resentment,
        avoidedHeroIds,
      };
    }
    if (targetRel.jealousy >= 38) {
      return {
        undercurrent: 'unspoken_jealousy',
        intensity: targetRel.jealousy,
        avoidedHeroIds,
      };
    }
    if (targetRel.trust <= 24 && targetRel.rivalry >= 40) {
      return {
        undercurrent: 'guarded_distrust',
        intensity: 65,
        avoidedHeroIds,
      };
    }
  }

  // 3) Orgulho ferido por ter ficado fora da escala ou cobrança recente
  if ((emo?.benchedStreak ?? 0) >= 1 && (emo?.frustration ?? 0) >= 30) {
    return {
      undercurrent: 'wounded_pride',
      intensity: Math.min(95, (emo?.frustration ?? 35) + (emo?.benchedStreak ?? 1) * 12),
      avoidedHeroIds,
    };
  }

  // 4) Culpa protetora (falha recente ou ferimento próprio/de aliado)
  if (
    (emo?.guilt ?? 0) >= 22 ||
    hero.injuryLevel > 0 ||
    heroMemories.slice(0, 4).some((m) => m.type === 'mission_failure' && m.participants.includes(hero.id))
  ) {
    return {
      undercurrent: 'protective_guilt',
      intensity: Math.max(42, emo?.guilt ?? 45, emo?.stress ?? 35),
      avoidedHeroIds,
    };
  }

  // 5) Desconfiança com o Operador ou espião não redimido
  if ((hero.startsAsSpy && !hero.spyRedeemed) || (opRel?.frustration ?? 0) >= 45 || (opRel?.leadershipTrust ?? 60) < 35) {
    return {
      undercurrent: 'guarded_distrust',
      intensity: Math.max(55, opRel?.frustration ?? 55),
      avoidedHeroIds,
    };
  }

  // 6) Gratidão silenciosa (confiança/proximidade alta e estresse baixo)
  if ((opRel?.gratitude ?? 0) >= 45 || (emo?.recognition ?? 0) >= 68) {
    return {
      undercurrent: 'quiet_gratitude',
      intensity: Math.max(45, opRel?.gratitude ?? 50),
      avoidedHeroIds,
    };
  }

  // 7) Tédio inquieto quando descansado e sem crise recente
  if ((emo?.fatigue ?? 20) <= 15 && (emo?.stress ?? 20) <= 22 && (emo?.benchedStreak ?? 0) >= 1) {
    return {
      undercurrent: 'restless_boredom',
      intensity: 40,
      avoidedHeroIds,
    };
  }

  return {
    undercurrent: 'relaxed_ease',
    intensity: 20,
    avoidedHeroIds,
  };
}
