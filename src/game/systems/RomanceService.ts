import { getHeroSocialProfile } from '../../data/socialProfiles';
import { clamp } from '../calculations/AgentStatsService';
import type {
  AgentState,
  HeroPairRelation,
  RomanceStage,
  SocialIntelligenceState,
} from '../models/types';
import { getPairAffinityKey } from './ProgressionService';

/**
 * Casais canônicos com EXCLUSIVIDADE RIGOROSA:
 * - Eddie ("Playlist") ⇄ Scarlet ("Ember")
 * - Yuriko ("Yatagarasu") ⇄ Nick ("Touchdown")
 * Nenhum desses 4 personagens flerta nem aceita iniciativa romântica de qualquer outro personagem.
 */
export const EXCLUSIVE_ROMANCE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['agent_eddie', 'agent_ember'],
  ['agent_yuriko', 'agent_nick'],
];

/** Pares bloqueados por vínculo familiar / lore incompatível para romance */
const FORBIDDEN_ROMANCE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['agent_eddie', 'agent_trevor'],
  ['agent_eddie', 'agent_tyler'],
  ['agent_trevor', 'agent_tyler'],
  ['agent_tyler', 'agent_onfire'],
  ['agent_eddie', 'agent_onfire'],
  ['agent_trevor', 'agent_onfire'],
];

/** Personagens que por background não iniciam/aceitam romance aleatório */
const NON_ROMANTIC_HERO_IDS = new Set<string>([
  'agent_reaver',
  'agent_zumbi',
  'agent_cornelio',
  'agent_vladimpala',
]);

/** Pares orgânicos não-exclusivos com química de background compatível */
const ORGANIC_ROMANCE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['agent_tyler', 'agent_cyberpunk'],
  ['agent_antonella', 'agent_void'],
  ['agent_hai', 'agent_crow'],
  ['agent_frostbite', 'agent_mistshot'],
  ['agent_sofia', 'agent_cygni'],
  ['agent_pedro', 'agent_remix'],
];

function matchesPair(
  list: ReadonlyArray<readonly [string, string]>,
  idA: string,
  idB: string,
): boolean {
  return list.some(([x, y]) => (x === idA && y === idB) || (x === idB && y === idA));
}

export function getExclusivePartnerId(heroId: string): string | null {
  for (const [a, b] of EXCLUSIVE_ROMANCE_PAIRS) {
    if (a === heroId) return b;
    if (b === heroId) return a;
  }
  return null;
}

export function isExclusiveRomancePair(idA: string, idB: string): boolean {
  return matchesPair(EXCLUSIVE_ROMANCE_PAIRS, idA, idB);
}

export interface RomanceEligibility {
  eligible: boolean;
  exclusive: boolean;
  reason: 'canonical_exclusive' | 'organic_compatible' | 'exclusive_locked' | 'background_incompatible';
}

/**
 * Avalia se dois heróis podem flertar ou entrar em relacionamento romântico,
 * aplicando a trava de exclusividade estrita de Eddie⇄Scarlet e Yuriko⇄Touchdown.
 */
export function evaluateRomanceEligibility(
  heroA: Pick<AgentState, 'id' | 'gender' | 'refusesWomen'>,
  heroB: Pick<AgentState, 'id' | 'gender' | 'refusesWomen'>,
): RomanceEligibility {
  if (heroA.id === heroB.id) {
    return { eligible: false, exclusive: false, reason: 'background_incompatible' };
  }

  if (isExclusiveRomancePair(heroA.id, heroB.id)) {
    return { eligible: true, exclusive: true, reason: 'canonical_exclusive' };
  }

  // Regra estrita: Eddie, Scarlet, Yuriko e Touchdown NUNCA flertam nem aceitam iniciativa de outros!
  if (getExclusivePartnerId(heroA.id) !== null || getExclusivePartnerId(heroB.id) !== null) {
    return { eligible: false, exclusive: false, reason: 'exclusive_locked' };
  }

  if (matchesPair(FORBIDDEN_ROMANCE_PAIRS, heroA.id, heroB.id)) {
    return { eligible: false, exclusive: false, reason: 'background_incompatible' };
  }

  if (NON_ROMANTIC_HERO_IDS.has(heroA.id) || NON_ROMANTIC_HERO_IDS.has(heroB.id)) {
    return { eligible: false, exclusive: false, reason: 'background_incompatible' };
  }

  // E.R.V.A.S. tem fobia severa de mulheres
  if (
    (heroA.refusesWomen && heroB.gender === 'female') ||
    (heroB.refusesWomen && heroA.gender === 'female')
  ) {
    return { eligible: false, exclusive: false, reason: 'background_incompatible' };
  }

  if (matchesPair(ORGANIC_ROMANCE_PAIRS, heroA.id, heroB.id)) {
    return { eligible: true, exclusive: false, reason: 'organic_compatible' };
  }

  // Outros pares compatíveis por personalidade podem desenvolver clima com interação intensa
  const compat = computePairPersonalityCompatibility(heroA.id, heroB.id);
  if (compat.score >= 68) {
    return { eligible: true, exclusive: false, reason: 'organic_compatible' };
  }

  return { eligible: false, exclusive: false, reason: 'background_incompatible' };
}

/**
 * Calcula estágio atual de romance com base em elegibilidade, afinidade e métricas sociais reais.
 */
export function computeRomanceStage(
  heroA: Pick<AgentState, 'id' | 'gender' | 'refusesWomen'>,
  heroB: Pick<AgentState, 'id' | 'gender' | 'refusesWomen'>,
  relation: HeroPairRelation | undefined,
  affinityPoints: number,
): RomanceStage {
  const check = evaluateRomanceEligibility(heroA, heroB);
  if (!check.eligible || !relation) return 'none';

  if (relation.resentment >= 35) return 'none';

  // Namoro / Relacionamento Romântico oficial
  const datingAffMin = check.exclusive ? 65 : 75;
  const datingAttrMin = check.exclusive ? 62 : 70;
  if (
    relation.romanceStage === 'dating' ||
    (affinityPoints >= datingAffMin &&
      relation.attraction >= datingAttrMin &&
      relation.trust >= 48)
  ) {
    return 'dating';
  }

  // Clima / Flerte mútuo
  const sparkAffMin = check.exclusive ? 22 : 42;
  const sparkAttrMin = check.exclusive ? 28 : 42;
  if (affinityPoints >= sparkAffMin && relation.attraction >= sparkAttrMin) {
    return 'spark';
  }

  return 'none';
}

export interface PairCompatibilitySummary {
  /** 0..100 compatibilidade de personalidade + interação */
  score: number;
  label: string;
  /** Multiplicador no ganho de pontos de sinergia/afinidade (0.80x a 1.35x) */
  affinityGainMultiplier: number;
  /** Bônus sutil de química em sinergias de CHANCE nos níveis 2 e 3 (0 a +0.02) */
  chanceChemistryBonus: number;
}

/**
 * Calcula compatibilidade de personalidade (e interações reais quando `relation` é fornecida)
 * entre dois heróis — influencia o desbloqueio e a escala das sinergias.
 */
export function computePairPersonalityCompatibility(
  idA: string,
  idB: string,
  relation?: HeroPairRelation,
): PairCompatibilitySummary {
  const pA = getHeroSocialProfile(idA);
  const pB = getHeroSocialProfile(idB);

  let score = 52;

  // Casais canônicos têm química natural crescente
  if (isExclusiveRomancePair(idA, idB)) {
    score += 18;
  } else if (matchesPair(ORGANIC_ROMANCE_PAIRS, idA, idB)) {
    score += 12;
  }

  // Estilos de conflito
  if (pA.conflictStyle === 'diplomatic' || pB.conflictStyle === 'diplomatic') {
    score += 10;
  }
  if (pA.conflictStyle === 'confrontational' && pB.conflictStyle === 'confrontational') {
    score -= 14;
  }
  if (pA.conflictStyle === 'avoidant' && pB.conflictStyle === 'avoidant') {
    score += 4;
  }

  // Estilos de reconhecimento / elogio
  if (pA.praiseStyle === pB.praiseStyle) {
    score += 6;
  }
  if (
    (pA.praiseStyle === 'humble' && pB.praiseStyle === 'loves_praise') ||
    (pB.praiseStyle === 'humble' && pA.praiseStyle === 'loves_praise')
  ) {
    score += 8;
  }

  // Diferença de ambição extrema gera atrito se ambos forem orgulhosos
  if (pA.ambition >= 80 && pB.ambition >= 80) {
    score -= 10;
  }

  // Conflito canônico Void vs Zap
  if (
    (idA === 'agent_void' && idB === 'agent_zap') ||
    (idA === 'agent_zap' && idB === 'agent_void')
  ) {
    score -= 30;
  }

  // Interações reais da campanha ajustam a química dinamicamente!
  if (relation) {
    score += Math.round((relation.trust - 30) * 0.2);
    score += Math.round((relation.friendship - 25) * 0.18);
    score += Math.round((relation.respect - 30) * 0.12);
    score -= Math.round(relation.resentment * 0.35);
    score -= Math.round(Math.max(0, relation.rivalry - 25) * 0.18);
    if (relation.romanceStage === 'dating') {
      score += 15;
    } else if (relation.romanceStage === 'spark') {
      score += 8;
    }
  }

  score = clamp(Math.round(score), 15, 100);

  let label = 'Sintonia Profissional';
  if (relation?.romanceStage === 'dating') {
    label = '❤️ Casal em Sintonia';
  } else if (score >= 82) {
    label = 'Sintonia Rara';
  } else if (score >= 64) {
    label = 'Boa Química';
  } else if (score <= 38) {
    label = 'Choque de Personalidade';
  }

  // Multiplicador de ganho de pontos de sinergia (0.8x até 1.35x)
  const affinityGainMultiplier = Number((0.75 + (score / 100) * 0.6).toFixed(2));

  // Química extra para sinergias de chance em níveis altos (+0% até +2%)
  const chanceChemistryBonus = score >= 82 ? 0.02 : score >= 64 ? 0.01 : 0;

  return {
    score,
    label,
    affinityGainMultiplier,
    chanceChemistryBonus,
  };
}

/**
 * Atualiza o estado de romance de um par no SocialIntelligenceState após uma interação positiva/romântica.
 */
export function advancePairRomance(
  social: SocialIntelligenceState,
  heroA: AgentState,
  heroB: AgentState,
  affinityPoints: number,
  attractionDelta: number,
  shiftNumber: number,
): {
  social: SocialIntelligenceState;
  accepted: boolean;
  newStage: RomanceStage;
  previousStage: RomanceStage;
  exclusiveBlocked: boolean;
} {
  const elig = evaluateRomanceEligibility(heroA, heroB);
  const key = getPairAffinityKey(heroA.id, heroB.id);
  const existing = social.heroPairs[key] ?? {
    friendship: 20,
    trust: 25,
    respect: 25,
    rivalry: 10,
    resentment: 0,
    admiration: 15,
    attraction: 0,
    romanceStage: 'none' as RomanceStage,
    romanceExclusive: elig.exclusive,
  };

  if (!elig.eligible) {
    return {
      social,
      accepted: false,
      newStage: 'none',
      previousStage: 'none',
      exclusiveBlocked: elig.reason === 'exclusive_locked',
    };
  }

  const prevStage = existing.romanceStage ?? 'none';
  const updatedRel: HeroPairRelation = {
    ...existing,
    attraction: clamp(existing.attraction + attractionDelta, 0, 100),
    friendship: clamp(existing.friendship + Math.max(2, Math.round(attractionDelta * 0.4)), 0, 100),
    trust: clamp(existing.trust + Math.max(1, Math.round(attractionDelta * 0.3)), 0, 100),
    romanceExclusive: elig.exclusive,
  };

  const nextStage = computeRomanceStage(heroA, heroB, updatedRel, affinityPoints);
  updatedRel.romanceStage = nextStage;
  if (nextStage === 'dating' && !updatedRel.romanceStartedShift) {
    updatedRel.romanceStartedShift = shiftNumber;
  }

  return {
    social: {
      ...social,
      heroPairs: {
        ...social.heroPairs,
        [key]: updatedRel,
      },
    },
    accepted: true,
    newStage: nextStage,
    previousStage: prevStage,
    exclusiveBlocked: false,
  };
}

export function getRomanceRejectionLine(hero: AgentState, suitorCodename?: string): string {
  if (hero.id === 'agent_eddie') {
    return suitorCodename
      ? `"Ôpa, valeu o carinho, mas meu coração já tem dona — e ela sabe tacar fogo em quem chega perto demais, né ${suitorCodename}?"`
      : '"Haha, calma lá! Meu fone só sintoniza numa frequência de fogo — a Scarlet já tomou conta da minha cabeça."';
  }
  if (hero.id === 'agent_ember') {
    return suitorCodename
      ? `*dá uma tragada e olha de lado* "Poupa seu fôlego, ${suitorCodename}. Eu já tenho um loiro barulhento me dando dor de cabeça o suficiente."`
      : '"Tira o cavalinho da chuva. O único idiota que tem passe livre comigo usa fone verde."';
  }
  if (hero.id === 'agent_yuriko') {
    return suitorCodename
      ? `"Sem interesse, ${suitorCodename}. Minha atenção pessoal não está disponível para mais ninguém além do Nick."`
      : '"Recuso. Não desperdice tempo com investidas — só existe uma pessoa nesta base em quem confio desse jeito."';
  }
  if (hero.id === 'agent_nick') {
    return suitorCodename
      ? `"Fico lisonjeado, ${suitorCodename}, de verdade, mas... meu coração já escolheu a Yuriko. Não vou enganar ninguém."`
      : '"Agradeço o elogio, mas eu já tenho olhos só pra Yuriko. Capitão tem que ser honesto."';
  }
  if (hero.id === 'agent_ervas') {
    return '"Ernesto Raimundo Venceslau Armando da Silva!" — 🦜 Maya: "Ele entrou em pânico total e disse que tá fora de cogitação!"';
  }
  return `"Prefiro manter tudo estritamente profissional por aqui, operador."`;
}
