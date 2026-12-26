import { clamp } from '../calculations/AgentStatsService';
import { GAME_CONFIG } from '../config/gameConfig';
import type {
  CallCategory,
  CallDefinition,
  MissionDiversityMemory,
  RiskLevel,
  StatKey,
  StatVector,
} from '../models/types';
import type { RandomFn } from './ProbabilityResolver';
import {
  createEmptyMissionDiversityMemory,
  generateTrivialMissionsBatch,
  type TrivialGenerationContext,
} from './TrivialMissionEngine';

interface ProceduralMissionTemplate {
  idPrefix: string;
  codePrefix: string;
  title: string;
  /** Sinopse narrativa que dá pistas claras (sem números!) de quais atributos a missão exige */
  description: string;
  category: CallCategory;
  tags: string[];
  primaryStats: [StatKey, StatKey];
  secondaryStat?: StatKey;
  minShift: number;
  maxShift?: number;
  baseRisk: RiskLevel;
  maxSlots: number;
  sectors: Array<{ name: string; x: number; y: number }>;
}

const UNDERWORLD_TEMPLATES: readonly ProceduralMissionTemplate[] = [
  {
    idPrefix: 'proc_sub_almas',
    codePrefix: 'SUB',
    title: 'Acalmar Almas Atormentadas na Névoa',
    description:
      'Espíritos presos nos rios de ectoplasma azul-prateado estão em desespero e distorcem o caminho de volta ao portal. Exige empatia firme para acalmá-los e resistência ao frio eterno do Submundo.',
    category: 'disaster',
    tags: ['rescue', 'crowd_control'],
    primaryStats: ['charisma', 'vigor'],
    secondaryStat: 'intellect',
    minShift: 1,
    baseRisk: 'normal',
    maxSlots: 3,
    sectors: [
      { name: 'Ilha do Portal — Submundo', x: 22, y: 38 },
      { name: 'Jardins de Obsidiana — Submundo', x: 76, y: 30 },
    ],
  },
  {
    idPrefix: 'proc_sub_demonios',
    codePrefix: 'SUB',
    title: 'Bando de Demônios-Mosca Hostis',
    description:
      'Criaturas de asas translúcidas das Planícies da Praga cercaram a passagem tentando arrancar memórias dos viajantes vivos. Combate direto e agilidade para romper o enxame zumbidor.',
    category: 'calamity',
    tags: ['superhuman_threat'],
    primaryStats: ['combat', 'agility'],
    secondaryStat: 'vigor',
    minShift: 1,
    baseRisk: 'high',
    maxSlots: 3,
    sectors: [
      { name: 'Planícies da Praga — Submundo', x: 34, y: 56 },
      { name: 'Pântano Negro — Submundo', x: 46, y: 72 },
    ],
  },
  {
    idPrefix: 'proc_sub_livros',
    codePrefix: 'SUB',
    title: 'Livros Famintos da Torre da Fome',
    description:
      'Volumes antigos de ouro corroído escaparam das estantes sussurrando segredos para drenar lembranças dos heróis. Intelecto afiado e velocidade para selar os grimórios antes que fechem a escadaria.',
    category: 'terrorism',
    tags: ['investigation'],
    primaryStats: ['intellect', 'agility'],
    secondaryStat: 'charisma',
    minShift: 1,
    baseRisk: 'normal',
    maxSlots: 3,
    sectors: [
      { name: 'Biblioteca das Almas — Torre da Fome', x: 64, y: 34 },
      { name: 'Escadas Flutuantes — Submundo', x: 56, y: 48 },
    ],
  },
  {
    idPrefix: 'proc_sub_gladiadores',
    codePrefix: 'SUB',
    title: 'Patrulha de Guerreiros Caídos do Coliseu',
    description:
      'Estátuas e espíritos de gladiadores das arquibancadas do Coliseu de Guerra despertaram com correntes incandescentes para testar os invasores vivos. Exige força de combate e vigor.',
    category: 'calamity',
    tags: ['superhuman_threat'],
    primaryStats: ['combat', 'vigor'],
    secondaryStat: 'agility',
    minShift: 1,
    baseRisk: 'high',
    maxSlots: 3,
    sectors: [
      { name: 'Arquibancadas do Coliseu — Submundo', x: 74, y: 64 },
      { name: 'Portões de Pedra Vermelha — Submundo', x: 60, y: 70 },
    ],
  },
  {
    idPrefix: 'proc_sub_lanternas',
    codePrefix: 'SUB',
    title: 'Lanternas Roxas do Castelo da Morte',
    description:
      'A névoa gelada ao redor das muralhas de obsidiana ameaça apagar o rastro de retorno da equipe. Decifrar os símbolos das estátuas encapuzadas e manter o grupo unido sob o peso da Morte.',
    category: 'disaster',
    tags: ['investigation', 'rescue'],
    primaryStats: ['intellect', 'charisma'],
    secondaryStat: 'vigor',
    minShift: 1,
    baseRisk: 'normal',
    maxSlots: 3,
    sectors: [
      { name: 'Muralhas do Castelo Roxo — Submundo', x: 80, y: 24 },
      { name: 'Corredor das Chamas Roxas — Submundo', x: 70, y: 42 },
    ],
  },
];

/**
 * Autogerador procedural de missões que escala organicamente com o turno atual.
 * - theme = 'standard': usa o Motor Estrutural de Missões Triviais (12 famílias, 6 eixos causais,
 *   validação semântica, anti-repetição e distribuição balanceada sem domínio de combate/vilões!).
 * - theme = 'underworld': gera exclusivamente ocorrências temáticas do Submundo (Turnos 4–6 Supernovas).
 */
export function generateProceduralCallsWithMemory(
  shiftNumber: number,
  count: number,
  existingIds: Set<string>,
  randomFn: RandomFn = Math.random,
  theme: 'standard' | 'underworld' = 'standard',
  context: TrivialGenerationContext = {},
): { calls: CallDefinition[]; nextMemory: MissionDiversityMemory } {
  const baseMemory = context.memory ?? createEmptyMissionDiversityMemory();
  if (count <= 0) {
    return { calls: [], nextMemory: baseMemory };
  }

  if (theme === 'standard') {
    return generateTrivialMissionsBatch(shiftNumber, count, existingIds, randomFn, context);
  }

  const sourceTemplates = UNDERWORLD_TEMPLATES;
  const eligible = sourceTemplates.filter(
    (t) => shiftNumber >= t.minShift && (!t.maxShift || shiftNumber <= t.maxShift),
  );
  const pool = eligible.length > 0 ? [...eligible] : [...sourceTemplates];

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(randomFn() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const results: CallDefinition[] = [];
  const maxCap = GAME_CONFIG.stats.max;

  const primaryBase =
    shiftNumber <= 2
      ? 2 + Math.floor(shiftNumber * 0.5)
      : shiftNumber <= 5
        ? 4 + Math.floor((shiftNumber - 2) * 0.8)
        : shiftNumber <= 9
          ? 6 + Math.floor((shiftNumber - 5) * 0.9)
          : 10 + Math.floor((shiftNumber - 9) * 0.75);

  for (let i = 0; i < count; i++) {
    const tpl = pool[i % pool.length];
    const variantIdx = Math.floor(i / pool.length) + 1;
    const id = `${tpl.idPrefix}_t${shiftNumber}_${i + 1}`;
    if (existingIds.has(id)) continue;
    existingIds.add(id);

    const sector = tpl.sectors[Math.floor(randomFn() * tpl.sectors.length)] ?? tpl.sectors[0];
    const jitter = randomFn() > 0.5 ? 1 : 0;

    const reqs: StatVector = {
      combat: shiftNumber <= 3 ? 0 : 1,
      vigor: shiftNumber <= 3 ? 0 : 1,
      agility: shiftNumber <= 3 ? 0 : 1,
      charisma: shiftNumber <= 3 ? 0 : 1,
      intellect: shiftNumber <= 3 ? 0 : 1,
    };

    const [p1, p2] = tpl.primaryStats;
    reqs[p1] = clamp(primaryBase + jitter, 2, maxCap);
    reqs[p2] = clamp(Math.max(2, primaryBase - 1 + (jitter === 0 ? 1 : 0)), 2, maxCap);
    if (tpl.secondaryStat) {
      reqs[tpl.secondaryStat] = clamp(Math.max(2, Math.round(primaryBase * 0.65)), 1, maxCap);
    }

    const risk: RiskLevel =
      shiftNumber <= 2
        ? 'low'
        : shiftNumber <= 5
          ? tpl.baseRisk === 'critical'
            ? 'high'
            : tpl.baseRisk
          : shiftNumber >= 12 && tpl.baseRisk === 'normal'
            ? 'high'
            : tpl.baseRisk;

    const baseCredits = Math.round(
      115 + shiftNumber * 26 + (risk === 'critical' ? 95 : risk === 'high' ? 45 : 0),
    );
    const baseXp = Math.round(62 + shiftNumber * 9 + (risk === 'critical' ? 28 : 0));

    results.push({
      id,
      code: `${tpl.codePrefix}-${String(shiftNumber).padStart(2, '0')}${String.fromCharCode(65 + (i % 26))}`,
      title: variantIdx > 1 ? `${tpl.title} (Setor ${variantIdx})` : tpl.title,
      description: tpl.description,
      category: tpl.category,
      tags: [...tpl.tags],
      sector: {
        name: sector.name,
        x: clamp(sector.x + Math.round((randomFn() - 0.5) * 8), 12, 88),
        y: clamp(sector.y + Math.round((randomFn() - 0.5) * 8), 16, 84),
      },
      requirements: reqs,
      maxSlots: shiftNumber >= 8 ? 3 : tpl.maxSlots,
      deadlineSec: shiftNumber <= 3 ? 135 : 145,
      travelSec: 8 + Math.min(5, Math.floor(shiftNumber / 4)),
      workSec: 12 + Math.min(8, Math.floor(shiftNumber / 3)),
      risk,
      rewards: {
        credits: baseCredits,
        xp: baseXp,
        reputation: risk === 'critical' ? 14 : risk === 'high' ? 11 : risk === 'normal' ? 8 : 6,
      },
      difficultyTier: shiftNumber <= 3 ? 1 : shiftNumber <= 7 ? 2 : shiftNumber <= 12 ? 3 : 4,
      campaignFocus: 'supernovas',
      isUnderworldCall: true,
      isProcedural: true,
      spawnAtSec: 0,
    });
  }

  return { calls: results, nextMemory: baseMemory };
}

export function generateProceduralCallsForShift(
  shiftNumber: number,
  count: number,
  existingIds: Set<string>,
  randomFn: RandomFn = Math.random,
  theme: 'standard' | 'underworld' = 'standard',
  context: TrivialGenerationContext = {},
): CallDefinition[] {
  return generateProceduralCallsWithMemory(
    shiftNumber,
    count,
    existingIds,
    randomFn,
    theme,
    context,
  ).calls;
}
