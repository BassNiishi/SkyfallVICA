import type {
  CommunicativeIntent,
  HeroUtteranceRecord,
  SocialIntelligenceState,
} from '../../models/types';

const MAX_HISTORY_PER_HERO = 16;

export function getHeroUtteranceHistory(
  social: SocialIntelligenceState | undefined,
  heroId: string,
): HeroUtteranceRecord[] {
  return social?.utteranceHistoryByHero?.[heroId] ?? [];
}

/**
 * Penaliza (0..1) repetir a mesma intenção consecutivamente ou a mesma família estrutural,
 * garantindo que a diversidade venha de MUDANÇAS REAIS de intenção e abordagem.
 */
export function getIntentFreshnessWeight(
  history: readonly HeroUtteranceRecord[],
  intent: CommunicativeIntent,
): number {
  if (history.length === 0) return 1.0;
  const recent = history.slice(-6);
  const last = recent[recent.length - 1];
  if (last?.intent === intent) return 0.12;
  const occurrences = recent.filter((r) => r.intent === intent).length;
  if (occurrences >= 2) return 0.28;
  if (occurrences === 1) return 0.65;
  return 1.15;
}

export function wasLexicalKeyUsedRecently(
  history: readonly HeroUtteranceRecord[],
  lexicalKey: string,
  windowSize = 10,
): boolean {
  return history.slice(-windowSize).some((r) => r.lexicalKey === lexicalKey);
}

export function wasStructureFamilyUsedRecently(
  history: readonly HeroUtteranceRecord[],
  structureFamily: string,
  windowSize = 4,
): boolean {
  return history.slice(-windowSize).some((r) => r.structureFamily === structureFamily);
}

export function recordHeroUtterance(
  social: SocialIntelligenceState,
  heroId: string,
  entry: HeroUtteranceRecord,
): SocialIntelligenceState {
  const map = social.utteranceHistoryByHero ?? {};
  const prev = map[heroId] ?? [];
  const next = [...prev, entry].slice(-MAX_HISTORY_PER_HERO);
  return {
    ...social,
    utteranceHistoryByHero: {
      ...map,
      [heroId]: next,
    },
  };
}
