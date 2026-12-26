import { clamp } from '../../calculations/AgentStatsService';
import type {
  AgentState,
  DirectedHeroRelation,
  HeroPairRelation,
  RivalryKind,
  RomanceLifecyclePhase,
  SocialIntelligenceState,
} from '../../models/types';
import { getPairAffinityKey } from '../ProgressionService';
import { computeRomanceStage, getCanonicalFamilyBond } from '../RomanceService';

export function getDirectedKey(fromId: string, toId: string): string {
  return `${fromId}->${toId}`;
}

export function createDefaultDirectedRelation(baseAffinity = 15): DirectedHeroRelation {
  return {
    friendship: clamp(baseAffinity, 0, 100),
    trust: clamp(Math.round(baseAffinity * 0.75 + 14), 0, 100),
    respect: clamp(Math.round(baseAffinity * 0.65 + 20), 0, 100),
    synergy: clamp(Math.round(baseAffinity * 0.85 + 10), 0, 100),
    intimacy: clamp(Math.round(baseAffinity * 0.45), 0, 100),
    admiration: clamp(Math.round(baseAffinity * 0.5 + 10), 0, 100),
    attraction: 0,
    rivalry: 8,
    resentment: 0,
    jealousy: 0,
    romancePhase: 'unknown',
    rivalryKind: 'none',
    lastInteractedShift: 0,
  };
}

/**
 * Classifica o tipo real de rivalidade com base nas dimensões independentes:
 * - Hostil: ressentimento alto ou confiança muito baixa com rivalidade
 * - Competitiva: rivalidade forte buscando superação/reconhecimento
 * - Saudável: rivalidade com respeito/amizade mútuos
 */
export function classifyRivalryKind(rel: DirectedHeroRelation): RivalryKind {
  if (rel.rivalry < 30 && rel.resentment < 40) return 'none';
  if (rel.resentment >= 45 || (rel.rivalry >= 50 && rel.trust < 25 && rel.respect < 45)) {
    return 'hostile';
  }
  if (rel.rivalry >= 30 && rel.resentment < 30 && (rel.respect >= 60 || rel.friendship >= 55)) {
    return 'healthy';
  }
  return rel.rivalry >= 35 ? 'competitive' : 'none';
}

export type AffinityToneTier = 'stranger' | 'intermediate' | 'close' | 'deep_bond';

/**
 * Determina o grau comportamental de proximidade na perspectiva de `fromId` para `toId`
 * (permite tratamento assimétrico: A vê B como melhor amigo, B vê A como conhecido!).
 */
export function computeAffinityToneTier(rel: DirectedHeroRelation): AffinityToneTier {
  const warmth =
    rel.friendship * 0.42 + rel.intimacy * 0.34 + rel.trust * 0.24 - rel.resentment * 0.35;
  if (warmth >= 76) return 'deep_bond';
  if (warmth >= 55) return 'close';
  if (warmth >= 30) return 'intermediate';
  return 'stranger';
}

export function inferRomancePhase(rel: DirectedHeroRelation): RomanceLifecyclePhase {
  if (rel.romancePhase === 'committed' && (rel.resentment >= 45 || rel.trust < 35)) {
    return 'strained';
  }
  if (rel.romancePhase === 'committed' || rel.romancePhase === 'dating_casual') {
    return rel.romancePhase;
  }
  if (rel.attraction >= 68 && rel.intimacy >= 50 && rel.trust >= 50) return 'flirting';
  if (rel.attraction >= 45) return 'romantic_interest';
  if (rel.intimacy >= 55 && rel.friendship >= 60) return 'close_bond';
  if (rel.friendship >= 35) return 'approaching';
  if (rel.attraction >= 20 || rel.admiration >= 35) return 'curious';
  return 'unknown';
}

/**
 * Garante acesso seguro à relação direcional A → B, derivando da relação simétrica
 * caso ainda não exista (compatibilidade 100% com saves anteriores!).
 */
export function getDirectedRelation(
  social: SocialIntelligenceState | undefined,
  fromId: string,
  toId: string,
  fallbackAffinity = 15,
): DirectedHeroRelation {
  const dKey = getDirectedKey(fromId, toId);
  const existing = social?.directedRelations?.[dKey];
  if (existing) {
    return {
      ...existing,
      rivalryKind: classifyRivalryKind(existing),
      romancePhase: existing.romancePhase ?? inferRomancePhase(existing),
    };
  }

  const symKey = getPairAffinityKey(fromId, toId);
  const sym = social?.heroPairs?.[symKey];
  if (!sym) {
    return createDefaultDirectedRelation(fallbackAffinity);
  }

  const derived: DirectedHeroRelation = {
    friendship: sym.friendship,
    trust: sym.trust,
    respect: sym.respect,
    synergy: clamp(Math.round((sym.trust + sym.respect + fallbackAffinity) / 3), 0, 100),
    intimacy: clamp(
      Math.round(
        sym.friendship * 0.55 +
          sym.trust * 0.35 +
          (sym.romanceStage === 'dating' ? 25 : sym.romanceStage === 'spark' ? 10 : 0),
      ),
      0,
      100,
    ),
    admiration: sym.admiration,
    attraction: sym.attraction,
    rivalry: sym.rivalry,
    resentment: sym.resentment,
    jealousy: 0,
    romancePhase:
      sym.romanceStage === 'dating'
        ? 'committed'
        : sym.romanceStage === 'spark'
          ? 'flirting'
          : 'approaching',
    lastInteractedShift: 0,
  };
  derived.rivalryKind = classifyRivalryKind(derived);
  return derived;
}

/**
 * Inicializa as relações direcionais (com nuances canônicas assimétricas!) para todo o elenco.
 */
export function buildInitialDirectedRelations(
  agents: readonly AgentState[],
  heroPairs: Record<string, HeroPairRelation>,
  pairAffinities: Record<string, number>,
): Record<string, DirectedHeroRelation> {
  const directed: Record<string, DirectedHeroRelation> = {};

  for (const a of agents) {
    for (const b of agents) {
      if (a.id === b.id) continue;
      const symKey = getPairAffinityKey(a.id, b.id);
      const sym = heroPairs[symKey];
      const baseAff = pairAffinities[symKey] ?? 16;
      const rel = createDefaultDirectedRelation(baseAff);

      if (sym) {
        rel.friendship = sym.friendship;
        rel.trust = sym.trust;
        rel.respect = sym.respect;
        rel.admiration = sym.admiration;
        rel.attraction = sym.attraction;
        rel.rivalry = sym.rivalry;
        rel.resentment = sym.resentment;
        rel.synergy = clamp(Math.round((sym.trust + sym.respect + baseAff) / 3), 0, 100);
        rel.intimacy = clamp(Math.round(sym.friendship * 0.5 + sym.trust * 0.3), 0, 100);
      }

      // Nuances assimétricas canônicas!
      if (a.id === 'agent_ember' && b.id === 'agent_eddie') {
        rel.attraction = Math.max(rel.attraction, 44);
        rel.intimacy = Math.max(rel.intimacy, 26);
        rel.romancePhase = 'flirting';
      } else if (a.id === 'agent_eddie' && b.id === 'agent_ember') {
        rel.attraction = Math.max(rel.attraction, 34);
        rel.admiration = Math.max(rel.admiration, 45);
        rel.intimacy = Math.max(rel.intimacy, 18);
        rel.romancePhase = 'curious';
      }

      if (a.id === 'agent_nick' && b.id === 'agent_yuriko') {
        rel.attraction = Math.max(rel.attraction, 30);
        rel.respect = Math.max(rel.respect, 55);
        rel.admiration = Math.max(rel.admiration, 50);
      } else if (a.id === 'agent_yuriko' && b.id === 'agent_nick') {
        rel.attraction = Math.max(rel.attraction, 24);
        rel.trust = Math.max(rel.trust, 36);
        rel.jealousy = 20;
      }

      // Cyberpunk tem queda inicial por Tyler, enquanto Tyler é mais reservado
      if (a.id === 'agent_cyberpunk' && b.id === 'agent_tyler') {
        rel.attraction = Math.max(rel.attraction, 48);
        rel.intimacy = 18;
        rel.romancePhase = 'romantic_interest';
      } else if (a.id === 'agent_tyler' && b.id === 'agent_cyberpunk') {
        rel.attraction = Math.max(rel.attraction, 16);
        rel.respect = Math.max(rel.respect, 42);
      }

      // Nay e Sofia: química tímida mútua
      if (
        (a.id === 'agent_crow' && b.id === 'agent_sofia') ||
        (a.id === 'agent_sofia' && b.id === 'agent_crow')
      ) {
        rel.attraction = Math.max(rel.attraction, 28);
        rel.respect = Math.max(rel.respect, 48);
        rel.intimacy = Math.max(rel.intimacy, 25);
      }

      // Rivalidade competitiva / hostil canônica: Void <-> Zap, Void -> Nick/Eddie (irmãos)
      if ((a.id === 'agent_void' && b.id === 'agent_zap') || (a.id === 'agent_zap' && b.id === 'agent_void')) {
        rel.rivalry = 65;
        rel.resentment = a.id === 'agent_void' ? 42 : 28;
        rel.respect = 38;
      }
      if (a.id === 'agent_void' && (b.id === 'agent_nick' || b.id === 'agent_eddie')) {
        rel.rivalry = 52;
        rel.respect = b.id === 'agent_nick' ? 58 : 44;
        rel.friendship = 42;
      }

      // Família: amizade/confiança natural sem atração
      if (getCanonicalFamilyBond(a.id, b.id)) {
        rel.attraction = 0;
        rel.friendship = Math.max(rel.friendship, 45);
      }

      rel.rivalryKind = classifyRivalryKind(rel);
      rel.romancePhase = rel.romancePhase ?? inferRomancePhase(rel);
      directed[getDirectedKey(a.id, b.id)] = rel;
    }
  }

  return directed;
}

/**
 * Atualiza suavemente uma relação direcional (A → B) sem movimentos exagerados,
 * recalculando automaticamente `rivalryKind` e sincronizando a visão agregada em `heroPairs`.
 */
export function updateDirectedRelation(
  social: SocialIntelligenceState,
  fromId: string,
  toId: string,
  deltas: Partial<
    Pick<
      DirectedHeroRelation,
      | 'friendship'
      | 'trust'
      | 'respect'
      | 'synergy'
      | 'intimacy'
      | 'admiration'
      | 'attraction'
      | 'rivalry'
      | 'resentment'
      | 'jealousy'
    >
  >,
  options?: {
    romancePhase?: RomanceLifecyclePhase;
    shiftNumber?: number;
    rejectedOnceShift?: number;
    agents?: readonly AgentState[];
    affinityPoints?: number;
  },
): SocialIntelligenceState {
  const cur = getDirectedRelation(social, fromId, toId);
  const next: DirectedHeroRelation = {
    ...cur,
    friendship: clamp(cur.friendship + (deltas.friendship ?? 0), 0, 100),
    trust: clamp(cur.trust + (deltas.trust ?? 0), 0, 100),
    respect: clamp(cur.respect + (deltas.respect ?? 0), 0, 100),
    synergy: clamp(cur.synergy + (deltas.synergy ?? 0), 0, 100),
    intimacy: clamp(cur.intimacy + (deltas.intimacy ?? 0), 0, 100),
    admiration: clamp(cur.admiration + (deltas.admiration ?? 0), 0, 100),
    attraction: clamp(cur.attraction + (deltas.attraction ?? 0), 0, 100),
    rivalry: clamp(cur.rivalry + (deltas.rivalry ?? 0), 0, 100),
    resentment: clamp(cur.resentment + (deltas.resentment ?? 0), 0, 100),
    jealousy: clamp(cur.jealousy + (deltas.jealousy ?? 0), 0, 100),
    lastInteractedShift: options?.shiftNumber ?? cur.lastInteractedShift,
    rejectedOnceShift: options?.rejectedOnceShift ?? cur.rejectedOnceShift,
  };
  next.rivalryKind = classifyRivalryKind(next);
  next.romancePhase = options?.romancePhase ?? inferRomancePhase(next);

  const dKey = getDirectedKey(fromId, toId);
  const nextDirected: Record<string, DirectedHeroRelation> = {
    ...(social.directedRelations ?? {}),
    [dKey]: next,
  };

  // Sincronizar visão agregada simétrica `heroPairs` (média dos dois sentidos!)
  const rev = getDirectedRelation({ ...social, directedRelations: nextDirected }, toId, fromId);
  const symKey = getPairAffinityKey(fromId, toId);
  const prevSym = social.heroPairs[symKey];
  const mergedSym: HeroPairRelation = {
    friendship: Math.round((next.friendship + rev.friendship) / 2),
    trust: Math.round((next.trust + rev.trust) / 2),
    respect: Math.round((next.respect + rev.respect) / 2),
    rivalry: Math.round((next.rivalry + rev.rivalry) / 2),
    resentment: Math.round((next.resentment + rev.resentment) / 2),
    admiration: Math.round((next.admiration + rev.admiration) / 2),
    // Atração simétrica reflete reciprocidade (mínimo ponderado + média) para evitar romance forçado unilateral!
    attraction: Math.round(Math.min(next.attraction, rev.attraction) * 0.65 + ((next.attraction + rev.attraction) / 2) * 0.35),
    romanceStage: prevSym?.romanceStage,
    romanceExclusive: prevSym?.romanceExclusive,
    romanceStartedShift: prevSym?.romanceStartedShift,
    manualRomanceOverride: prevSym?.manualRomanceOverride,
  };

  if (next.romancePhase === 'committed' && rev.romancePhase === 'committed') {
    mergedSym.romanceStage = 'dating';
    mergedSym.romanceStartedShift = mergedSym.romanceStartedShift ?? options?.shiftNumber ?? 1;
  } else if (options?.agents && !mergedSym.manualRomanceOverride) {
    const hA = options.agents.find((a) => a.id === fromId);
    const hB = options.agents.find((a) => a.id === toId);
    if (hA && hB) {
      mergedSym.romanceStage = computeRomanceStage(
        hA,
        hB,
        mergedSym,
        options.affinityPoints ?? mergedSym.friendship,
        Boolean(social.noRomanceBounds),
      );
    }
  }

  return {
    ...social,
    directedRelations: nextDirected,
    heroPairs: {
      ...social.heroPairs,
      [symKey]: mergedSym,
    },
  };
}
