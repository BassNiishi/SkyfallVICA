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
  // Família Blake (Eddie & Scarlet são pais de Tyler & Sam; Trevor é irmão de Eddie)
  ['agent_eddie', 'agent_trevor'],
  ['agent_eddie', 'agent_tyler'],
  ['agent_eddie', 'agent_onfire'],
  ['agent_ember', 'agent_tyler'],
  ['agent_ember', 'agent_onfire'],
  ['agent_trevor', 'agent_tyler'],
  ['agent_trevor', 'agent_onfire'],
  ['agent_tyler', 'agent_onfire'],
  // Reaver é pai biológico de Min-Jun Kael
  ['agent_reaver', 'agent_kael'],
  // Davey Acker (Cygni) é pai adotivo de Gabriel Acker (Echolight) — apenas do Davey, não do Tate!
  ['agent_cygni', 'agent_echolight'],
  // Família Rossi / Blake (Nick, Eddie e Adam são irmãos — Adam é irmão mais novo de Nick e de Eddie!)
  ['agent_nick', 'agent_void'],
  ['agent_eddie', 'agent_void'],
  ['agent_ember', 'agent_void'],
  ['agent_tyler', 'agent_void'],
  ['agent_onfire', 'agent_void'],
  // Família Rossi (Nick "Touchdown" & Yuriko "Yatagarasu" são pais de Nathan "Wildcard" & Yukari "Spectra"; Adam "Void" é tio; Trevor é "Tio Trevor")
  ['agent_nick', 'agent_wildcard'],
  ['agent_nick', 'agent_spectra'],
  ['agent_yuriko', 'agent_wildcard'],
  ['agent_yuriko', 'agent_spectra'],
  ['agent_wildcard', 'agent_spectra'],
  ['agent_void', 'agent_wildcard'],
  ['agent_void', 'agent_spectra'],
  ['agent_trevor', 'agent_wildcard'],
  ['agent_trevor', 'agent_spectra'],
];

/** Personagens que por background não iniciam/aceitam romance aleatório */
const NON_ROMANTIC_HERO_IDS = new Set<string>([
  'agent_reaver',
  'agent_zumbi',
  'agent_cornelio',
  'agent_vladimpala',
]);

/** Pares orgânicos não-exclusivos com química canônica / de background */
const ORGANIC_ROMANCE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['agent_tyler', 'agent_cyberpunk'], // Queda especial da Cyberpunk por Tyler!
  ['agent_crow', 'agent_sofia'], // Nay (Shifter) e Sofia (Shinigami Girl) — boa química, ambas tímidas!
  ['agent_antonella', 'agent_void'],
  ['agent_hai', 'agent_crow'],
  ['agent_frostbite', 'agent_mistshot'],
  ['agent_pedro', 'agent_remix'],
  ['agent_cygni', 'agent_hai'], // Cygni (atração pelo mesmo sexo)
  ['agent_cygni', 'agent_frostbite'],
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

/** Verifica parentesco canônico para impedir romance e alimentar diálogos reativos */
export function getCanonicalFamilyBond(
  idA: string,
  idB: string,
):
  | 'parents_and_child_blake'
  | 'parents_and_child_rossi'
  | 'father_and_son_reaver_kael'
  | 'adoptive_father_son_davey_echolight'
  | 'siblings'
  | 'uncle_and_nephew'
  | null {
  const parentsBlake = new Set(['agent_eddie', 'agent_ember']);
  const kidsBlake = new Set(['agent_tyler', 'agent_onfire']);
  if ((parentsBlake.has(idA) && kidsBlake.has(idB)) || (parentsBlake.has(idB) && kidsBlake.has(idA))) {
    return 'parents_and_child_blake';
  }
  const parentsRossi = new Set(['agent_nick', 'agent_yuriko']);
  const kidsRossi = new Set(['agent_wildcard', 'agent_spectra']);
  if ((parentsRossi.has(idA) && kidsRossi.has(idB)) || (parentsRossi.has(idB) && kidsRossi.has(idA))) {
    return 'parents_and_child_rossi';
  }
  if ((idA === 'agent_reaver' && idB === 'agent_kael') || (idA === 'agent_kael' && idB === 'agent_reaver')) {
    return 'father_and_son_reaver_kael';
  }
  if (
    (idA === 'agent_cygni' && idB === 'agent_echolight') ||
    (idA === 'agent_echolight' && idB === 'agent_cygni')
  ) {
    return 'adoptive_father_son_davey_echolight';
  }
  if (
    matchesPair(
      [
        ['agent_eddie', 'agent_trevor'],
        ['agent_tyler', 'agent_onfire'],
        ['agent_nick', 'agent_void'],
        ['agent_eddie', 'agent_void'],
        ['agent_wildcard', 'agent_spectra'],
      ],
      idA,
      idB,
    )
  ) {
    return 'siblings';
  }
  if (
    matchesPair(
      [
        ['agent_void', 'agent_tyler'],
        ['agent_void', 'agent_onfire'],
        ['agent_trevor', 'agent_tyler'],
        ['agent_trevor', 'agent_onfire'],
        ['agent_void', 'agent_wildcard'],
        ['agent_void', 'agent_spectra'],
        ['agent_trevor', 'agent_wildcard'],
        ['agent_trevor', 'agent_spectra'],
      ],
      idA,
      idB,
    )
  ) {
    return 'uncle_and_nephew';
  }
  return null;
}

export interface RomanceEligibility {
  eligible: boolean;
  exclusive: boolean;
  reason:
    | 'canonical_exclusive'
    | 'organic_compatible'
    | 'symbiont_flirt'
    | 'exclusive_locked'
    | 'orientation_mismatch'
    | 'background_incompatible';
}

/**
 * Avalia se dois heróis podem flertar ou entrar em relacionamento romântico:
 * - Exclusividade absoluta de Eddie⇄Scarlet e Yuriko⇄Touchdown
 * - Cygni sente atração pelo mesmo sexo (rejeita qualquer avanço feminino)
 * - Nay (Shifter) & Sofia (Shinigami Girl) têm ótima química (ambas tímidas)
 * - Cyberpunk tem queda por Tyler e (pelo Simbionte) pode flertar com qualquer homem com boa química
 * - Proíbe vínculos familiares (Pais/Filhos Blake, Reaver/Kael, irmãos) e E.R.V.A.S. com mulheres
 */
export function evaluateRomanceEligibility(
  heroA: Pick<AgentState, 'id' | 'gender' | 'refusesWomen'>,
  heroB: Pick<AgentState, 'id' | 'gender' | 'refusesWomen'>,
  noBounds = false,
): RomanceEligibility {
  if (heroA.id === heroB.id) {
    return { eligible: false, exclusive: false, reason: 'background_incompatible' };
  }

  // Código secreto NOBOUNDS: remove todos os limitadores de relacionamento!
  if (noBounds) {
    return { eligible: true, exclusive: false, reason: 'organic_compatible' };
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

  // Cygni (Davey/Tate) sente atração pelo mesmo sexo -> rejeita qualquer avanço feminino!
  if (
    (heroA.id === 'agent_cygni' && heroB.gender === 'female') ||
    (heroB.id === 'agent_cygni' && heroA.gender === 'female')
  ) {
    return { eligible: false, exclusive: false, reason: 'orientation_mismatch' };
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

  // Cyberpunk + Simbionte: pode flertar com QUALQUER personagem masculino com boa química!
  const isCyberAndMale =
    (heroA.id === 'agent_cyberpunk' && heroB.gender === 'male') ||
    (heroB.id === 'agent_cyberpunk' && heroA.gender === 'male');
  if (isCyberAndMale) {
    const compat = computePairPersonalityCompatibility(heroA.id, heroB.id);
    if (compat.score >= 50) {
      return { eligible: true, exclusive: false, reason: 'symbiont_flirt' };
    }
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
  noBounds = false,
): RomanceStage {
  if (!relation) return 'none';

  // Override manual via Seletor de Relacionamentos (código CUPID)
  if (relation.manualRomanceOverride) {
    return relation.romanceStage ?? 'none';
  }

  const check = evaluateRomanceEligibility(heroA, heroB, noBounds);
  if (!check.eligible) return 'none';

  if (relation.resentment >= 35 && !noBounds) return 'none';

  const involvesCyberpunk = heroA.id === 'agent_cyberpunk' || heroB.id === 'agent_cyberpunk';
  const isNaySofia =
    (heroA.id === 'agent_crow' && heroB.id === 'agent_sofia') ||
    (heroA.id === 'agent_sofia' && heroB.id === 'agent_crow');

  const datingAffMin = noBounds
    ? 55
    : check.exclusive
      ? 60
      : involvesCyberpunk
        ? 72
        : isNaySofia
          ? 64
          : 68;
  const datingAttrMin = noBounds
    ? 52
    : check.exclusive
      ? 56
      : involvesCyberpunk
        ? 64
        : isNaySofia
          ? 54
          : 60;
  const datingTrustMin = noBounds ? 35 : involvesCyberpunk ? 58 : 42;

  if (
    relation.romanceStage === 'dating' ||
    (affinityPoints >= datingAffMin &&
      relation.attraction >= datingAttrMin &&
      relation.trust >= datingTrustMin)
  ) {
    return 'dating';
  }

  const sparkAffMin = noBounds
    ? 18
    : check.exclusive
      ? 20
      : involvesCyberpunk
        ? 22
        : isNaySofia
          ? 26
          : 34;
  const sparkAttrMin = noBounds
    ? 20
    : check.exclusive
      ? 22
      : involvesCyberpunk
        ? 22
        : isNaySofia
          ? 24
          : 30;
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

export function computePairPersonalityCompatibility(
  idA: string,
  idB: string,
  relation?: HeroPairRelation,
): PairCompatibilitySummary {
  const pA = getHeroSocialProfile(idA);
  const pB = getHeroSocialProfile(idB);

  let score = 52;

  if (isExclusiveRomancePair(idA, idB)) {
    score += 18;
  } else if (matchesPair(ORGANIC_ROMANCE_PAIRS, idA, idB)) {
    score += 14;
  }

  // Química especial Nay (Shifter) & Sofia (Shinigami Girl)
  if (
    (idA === 'agent_crow' && idB === 'agent_sofia') ||
    (idA === 'agent_sofia' && idB === 'agent_crow')
  ) {
    score += 8;
  }

  // Laço familiar Blake gera sintonia natural (mas não romântica)
  if (getCanonicalFamilyBond(idA, idB) === 'parents_and_child_blake') {
    score += 12;
  }
  // Tensão emocional inicial entre Kael e Reaver até se entenderem
  if (getCanonicalFamilyBond(idA, idB) === 'father_and_son_reaver_kael') {
    score -= 10;
  }

  if (pA.conflictStyle === 'diplomatic' || pB.conflictStyle === 'diplomatic') {
    score += 10;
  }
  if (pA.conflictStyle === 'confrontational' && pB.conflictStyle === 'confrontational') {
    score -= 14;
  }
  if (pA.conflictStyle === 'avoidant' && pB.conflictStyle === 'avoidant') {
    score += 6;
  }

  if (pA.praiseStyle === pB.praiseStyle) {
    score += 6;
  }
  if (
    (pA.praiseStyle === 'humble' && pB.praiseStyle === 'loves_praise') ||
    (pB.praiseStyle === 'humble' && pA.praiseStyle === 'loves_praise')
  ) {
    score += 8;
  }

  if (pA.ambition >= 80 && pB.ambition >= 80) {
    score -= 10;
  }

  if (
    (idA === 'agent_void' && idB === 'agent_zap') ||
    (idA === 'agent_zap' && idB === 'agent_void')
  ) {
    score -= 30;
  }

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
  } else if (getCanonicalFamilyBond(idA, idB) === 'parents_and_child_blake') {
    label = '🧬 Laço Familiar Blake';
  } else if (getCanonicalFamilyBond(idA, idB) === 'father_and_son_reaver_kael') {
    label = '🩸 Sangue de Pai & Filho';
  } else if (score >= 82) {
    label = 'Sintonia Rara';
  } else if (score >= 64) {
    label = 'Boa Química';
  } else if (score <= 38) {
    label = 'Choque de Personalidade';
  }

  const affinityGainMultiplier = Number((0.75 + (score / 100) * 0.6).toFixed(2));
  const chanceChemistryBonus = score >= 82 ? 0.02 : score >= 64 ? 0.01 : 0;

  return {
    score,
    label,
    affinityGainMultiplier,
    chanceChemistryBonus,
  };
}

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
  orientationBlocked: boolean;
} {
  const noBounds = Boolean(social.noRomanceBounds);
  const elig = evaluateRomanceEligibility(heroA, heroB, noBounds);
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
      orientationBlocked: elig.reason === 'orientation_mismatch',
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

  const nextStage = computeRomanceStage(heroA, heroB, updatedRel, affinityPoints, noBounds);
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
    orientationBlocked: false,
  };
}

export function getRomanceRejectionLine(
  hero: AgentState,
  suitorCodename?: string,
  suitorGender?: AgentState['gender'],
): string {
  if (hero.id === 'agent_cygni' && suitorGender === 'female') {
    return suitorCodename
      ? `Davey: "Ôpa, valeu pelo carinho, ${suitorCodename}, mas eu curto caras — fico só na amizade mesmo!" — Tate: "É isso aí, parceria de campo 100%, romance feminino 0%!"`
      : 'Davey: "Agradeço a intenção, mas eu sinto atração por caras — melhor deixar isso claro!" — Tate: "Manda a próxima missão que o Davey já ficou sem graça!"';
  }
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
  return '"Prefiro manter tudo estritamente profissional por aqui, operador."';
}
