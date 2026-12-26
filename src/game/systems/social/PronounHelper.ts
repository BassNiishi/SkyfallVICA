import type { AgentState } from '../../models/types';

export type GrammaticalGender = 'male' | 'female';

export type PronounSituation =
  | 'casual'
  | 'playful'
  | 'romantic'
  | 'serious'
  | 'combat'
  | 'tense';

export interface PronounContext {
  mood?: string;
  situation?: PronounSituation;
  /** Semente determinística para variação situacional de personagens de pronome duplo (apenas Antonella/Antônio) */
  seed?: number;
}

export type HeroGenderLike = Pick<AgentState, 'id' | 'gender'>;

/** Único herói atualmente permitido a alternar entre masculino e feminino conforme situação e humor */
export const DUAL_PRONOUN_HERO_IDS = new Set<string>(['agent_antonella']);

const MASCULINE_TRIGGER_MOODS = [
  'tenso',
  'sério',
  'serio',
  'frustrado',
  'frustrada',
  'irritado',
  'irritada',
  'sobrecarregado',
  'sobrecarregada',
  'preterido',
  'preterida',
  'abalado',
  'abalada',
  'exausto',
  'exausta',
  'frio',
  'hostil',
];

export function isDualPronounHero(heroOrId: HeroGenderLike | string): boolean {
  const id = typeof heroOrId === 'string' ? heroOrId : heroOrId.id;
  return DUAL_PRONOUN_HERO_IDS.has(id);
}

/**
 * Resolve o gênero gramatical de um personagem para diálogos, narrações e adjetivos em PT-BR.
 *
 * Regras estritas:
 * - Apenas Antonella Diamant / Antônio (`agent_antonella`) pode alternar entre feminino e masculino
 *   conforme situação e humor (padrão feminino; alterna para masculino em situações sérias/tensas/combate
 *   ou humores sérios/frustrados, e ocasionalmente em contextos neutros pela semente).
 * - Todas as demais heroínas (`gender === 'female'`) SEMPRE usam feminino.
 * - Todos os demais heróis (`gender === 'male'` ou `'other'`, como o Reaver) SEMPRE usam masculino.
 */
export function resolveGrammaticalGender(
  hero: HeroGenderLike,
  ctx?: PronounContext,
): GrammaticalGender {
  if (hero.id === 'agent_antonella') {
    if (ctx?.situation === 'serious' || ctx?.situation === 'combat' || ctx?.situation === 'tense') {
      return 'male';
    }
    if (ctx?.situation === 'playful' || ctx?.situation === 'romantic') {
      return 'female';
    }
    if (ctx?.mood) {
      const m = ctx.mood.toLowerCase();
      if (MASCULINE_TRIGGER_MOODS.some((kw) => m.includes(kw))) {
        return 'male';
      }
      if (
        m.includes('motiv') ||
        m.includes('satisf') ||
        m.includes('confi') ||
        m.includes('alivi') ||
        m.includes('calmo') ||
        m.includes('animad')
      ) {
        return 'female';
      }
    }
    if (ctx?.seed !== undefined && Math.abs(Math.floor(ctx.seed)) % 3 === 1) {
      return 'male';
    }
    return 'female';
  }

  return hero.gender === 'female' ? 'female' : 'male';
}

/**
 * Flexiona uma palavra ou trecho conforme o gênero gramatical do personagem.
 * Ex.: `g(hero, 'sozinho', 'sozinha')`, `g(hero, 'ele', 'ela')`.
 */
export function g(
  hero: HeroGenderLike,
  masculine: string,
  feminine: string,
  ctx?: PronounContext,
): string {
  return resolveGrammaticalGender(hero, ctx) === 'female' ? feminine : masculine;
}

/**
 * Concordância em português para um par de personagens:
 * usa feminino plural apenas quando AMBOS resolvem para feminino; caso contrário, masculino plural.
 */
export function pairGroup(
  heroA: HeroGenderLike,
  heroB: HeroGenderLike,
  masculinePlural: string,
  femininePlural: string,
  ctxA?: PronounContext,
  ctxB?: PronounContext,
): string {
  const gA = resolveGrammaticalGender(heroA, ctxA);
  const gB = resolveGrammaticalGender(heroB, ctxB);
  return gA === 'female' && gB === 'female' ? femininePlural : masculinePlural;
}

/**
 * Concordância em português para um grupo de personagens (2 ou mais):
 * usa feminino plural somente quando todos os integrantes resolvem para feminino.
 */
export function groupAll(
  heroes: readonly HeroGenderLike[],
  masculinePlural: string,
  femininePlural: string,
  ctx?: PronounContext,
): string {
  if (heroes.length === 0) return masculinePlural;
  return heroes.every((h) => resolveGrammaticalGender(h, ctx) === 'female')
    ? femininePlural
    : masculinePlural;
}

export interface PortuguesePronounSet {
  gender: GrammaticalGender;
  /** ele / ela */
  subj: string;
  /** Ele / Ela */
  Subj: string;
  /** dele / dela */
  dele: string;
  /** nele / nela */
  nele: string;
  /** o / a */
  art: string;
  /** O / A */
  Art: string;
  /** do / da */
  doPrep: string;
  /** no / na */
  noPrep: string;
  /** ao / à */
  aoPrep: string;
  /** pro / pra */
  proPrep: string;
  /** pelo / pela */
  peloPrep: string;
  /** um / uma */
  um: string;
  /** -lo / -la */
  lo: string;
  /** -o / -a */
  clitic: string;
}

export function pronouns(hero: HeroGenderLike, ctx?: PronounContext): PortuguesePronounSet {
  const gender = resolveGrammaticalGender(hero, ctx);
  if (gender === 'female') {
    return {
      gender,
      subj: 'ela',
      Subj: 'Ela',
      dele: 'dela',
      nele: 'nela',
      art: 'a',
      Art: 'A',
      doPrep: 'da',
      noPrep: 'na',
      aoPrep: 'à',
      proPrep: 'pra',
      peloPrep: 'pela',
      um: 'uma',
      lo: 'la',
      clitic: 'a',
    };
  }
  return {
    gender,
    subj: 'ele',
    Subj: 'Ele',
    dele: 'dele',
    nele: 'nele',
    art: 'o',
    Art: 'O',
    doPrep: 'do',
    noPrep: 'no',
    aoPrep: 'ao',
    proPrep: 'pro',
    peloPrep: 'pelo',
    um: 'um',
    lo: 'lo',
    clitic: 'o',
  };
}
