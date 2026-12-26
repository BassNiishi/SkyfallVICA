import { clamp } from '../calculations/AgentStatsService';
import { GAME_CONFIG } from '../config/gameConfig';
import type { CallCategory, CallDefinition, RiskLevel, StatKey, StatVector } from '../models/types';
import type { RandomFn } from './ProbabilityResolver';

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

const PROCEDURAL_TEMPLATES: readonly ProceduralMissionTemplate[] = [
  // TRIVIAIS / TURNOS INICIAIS (Turnos 1–4)
  {
    idPrefix: 'proc_elevador',
    codePrefix: 'TRV',
    title: 'Elevador Travado no Centro Comercial',
    description:
      'Oito civis ficaram presos entre o 14º e o 15º andar após queda de energia. Alguém com fôlego e resistência física precisa forçar a porta mecânica enquanto acalma o pânico lá dentro.',
    category: 'disaster',
    tags: ['rescue', 'crowd_control'],
    primaryStats: ['vigor', 'charisma'],
    minShift: 1,
    maxShift: 5,
    baseRisk: 'low',
    maxSlots: 2,
    sectors: [
      { name: 'Galeria Central', x: 46, y: 54 },
      { name: 'Torre Comercial Norte', x: 58, y: 36 },
    ],
  },
  {
    idPrefix: 'proc_batedor_drones',
    codePrefix: 'TRV',
    title: 'Furto de Drones de Entrega',
    description:
      'Um pequeno bando de ladrões de telhado está interceptando drones comerciais no ar. Exige agilidade pura pelos becos e um pouco de raciocínio técnico para rastrear o sinal do controle.',
    category: 'crime',
    tags: ['investigation'],
    primaryStats: ['agility', 'intellect'],
    minShift: 1,
    maxShift: 6,
    baseRisk: 'low',
    maxSlots: 2,
    sectors: [
      { name: 'Telhados do Bairro Novo', x: 34, y: 42 },
      { name: 'Distrito Logístico', x: 68, y: 58 },
    ],
  },
  {
    idPrefix: 'proc_semaforo_caos',
    codePrefix: 'TRV',
    title: 'Colapso na Rede de Semáforos',
    description:
      'Um vírus amador bagunçou todos os cruzamentos da avenida principal na hora do rush. Precisamos de mente analítica para limpar o servidor e presença carismática para organizar os motoristas enfurecidos.',
    category: 'disaster',
    tags: ['crowd_control', 'investigation'],
    primaryStats: ['intellect', 'charisma'],
    minShift: 1,
    maxShift: 6,
    baseRisk: 'low',
    maxSlots: 2,
    sectors: [
      { name: 'Avenida das Nações', x: 52, y: 62 },
      { name: 'Trevo Metropolitano', x: 28, y: 48 },
    ],
  },
  {
    idPrefix: 'proc_briga_porto',
    codePrefix: 'TRV',
    title: 'Confusão no Galpão de Cargas',
    description:
      'Contrabandistas armados com pés-de-cabra encurralaram vigias noturnos num depósito. Um confronto direto exige boa capacidade de luta e vigor para segurar o tranco sem deixar civis se machucarem.',
    category: 'crime',
    tags: ['rescue'],
    primaryStats: ['combat', 'vigor'],
    minShift: 1,
    maxShift: 7,
    baseRisk: 'low',
    maxSlots: 2,
    sectors: [
      { name: 'Doca 04', x: 78, y: 64 },
      { name: 'Armazém Sul', x: 40, y: 74 },
    ],
  },
  // INTERMEDIÁRIAS (Turnos 3–12)
  {
    idPrefix: 'proc_fuga_blindado',
    codePrefix: 'OPR',
    title: 'Perseguição ao Carro-Forte Clandestino',
    description:
      'Mercenários roubaram módulos de contenção da VICA em um furgão blindado veloz. Será preciso perseguição em alta velocidade pelas vias expressas e poder ofensivo firme para parar a blindagem.',
    category: 'crime',
    tags: ['superhuman_threat'],
    primaryStats: ['agility', 'combat'],
    secondaryStat: 'vigor',
    minShift: 3,
    baseRisk: 'normal',
    maxSlots: 3,
    sectors: [
      { name: 'Via Expressa Leste', x: 74, y: 38 },
      { name: 'Anel Rodoviário', x: 24, y: 66 },
    ],
  },
  {
    idPrefix: 'proc_refens_museu',
    codePrefix: 'OPR',
    title: 'Negociação Tensa no Museu de Ciências',
    description:
      'Um ex-pesquisador desesperado trancou visitantes na ala de física ameaçando detonar um protótipo instável. Negociação delicada e leitura científica do aparelho são vitais para encerrar sem baixas.',
    category: 'terrorism',
    tags: ['crowd_control', 'investigation'],
    primaryStats: ['charisma', 'intellect'],
    secondaryStat: 'agility',
    minShift: 3,
    baseRisk: 'normal',
    maxSlots: 3,
    sectors: [
      { name: 'Museu de Ciências', x: 48, y: 28 },
      { name: 'Planetário Central', x: 64, y: 44 },
    ],
  },
  {
    idPrefix: 'proc_desabamento_metro',
    codePrefix: 'OPR',
    title: 'Desabamento Parcial no Túnel do Metrô',
    description:
      'Vigas de concreto cederam sobre dois vagões lotados. Exige resistência sobre-humana para sustentar a estrutura, rapidez para guiar as saídas de emergência e calma para conter o pânico.',
    category: 'disaster',
    tags: ['rescue', 'crowd_control'],
    primaryStats: ['vigor', 'agility'],
    secondaryStat: 'charisma',
    minShift: 4,
    baseRisk: 'high',
    maxSlots: 3,
    sectors: [
      { name: 'Estação Subterrânea 07', x: 44, y: 58 },
      { name: 'Linha Azul — Trecho B', x: 60, y: 70 },
    ],
  },
  {
    idPrefix: 'proc_celula_metas',
    codePrefix: 'OPR',
    title: 'Célula Hostil de Meta-Humanos',
    description:
      'Três criminosos super-humanos recém-despertos estão saqueando um laboratório farmacêutico e enfrentando a polícia local. Prepare uma equipe forte em combate direto, resistência e análise tática.',
    category: 'terrorism',
    tags: ['superhuman_threat'],
    primaryStats: ['combat', 'vigor'],
    secondaryStat: 'intellect',
    minShift: 5,
    baseRisk: 'high',
    maxSlots: 3,
    sectors: [
      { name: 'Polo Farmacêutico', x: 26, y: 34 },
      { name: 'Laboratório BioV', x: 76, y: 50 },
    ],
  },
  // AVANÇADAS / ESCALA ACIMA DE 10 (Turnos 8+)
  {
    idPrefix: 'proc_fissura_energetica',
    codePrefix: 'CRI',
    title: 'Colapso no Reator Subterrâneo',
    description:
      'Um núcleo experimental superaqueceu abaixo do distrito industrial, liberando ondas de choque e radiação. Exige intelecto extremo para reverter o código do núcleo, vigor colossal para suportar o calor e velocidade para evacuar técnicos.',
    category: 'calamity',
    tags: ['rescue', 'investigation'],
    primaryStats: ['intellect', 'vigor'],
    secondaryStat: 'agility',
    minShift: 8,
    baseRisk: 'critical',
    maxSlots: 3,
    sectors: [
      { name: 'Usina Experimental Sul', x: 30, y: 78 },
      { name: 'Subestação Ômega', x: 82, y: 30 },
    ],
  },
  {
    idPrefix: 'proc_cerco_sindicato',
    codePrefix: 'CRI',
    title: 'Cerco Armado do Sindicato Mercenário',
    description:
      'Esquadrões de elite equipados com exoesqueletos invadiram a praça cívica exigindo a libertação de presos super-humanos. Combate feroz de linha de frente, resistência brutal e autoridade para proteger a multidão.',
    category: 'terrorism',
    tags: ['superhuman_threat', 'crowd_control'],
    primaryStats: ['combat', 'vigor'],
    secondaryStat: 'charisma',
    minShift: 9,
    baseRisk: 'critical',
    maxSlots: 3,
    sectors: [
      { name: 'Praça Cívica', x: 54, y: 40 },
      { name: 'Tribunal Metropolitano', x: 38, y: 24 },
    ],
  },
  {
    idPrefix: 'proc_enxame_drones_militares',
    codePrefix: 'CRI',
    title: 'Enxame Autônomo de Drones Militares',
    description:
      'Dezenas de drones de combate hackeados estão varrendo o espaço aéreo da cidade em formação sincronizada. Exige agilidade relâmpago para interceptá-los no ar, alto poder de fogo e contra-invasão eletrônica precisa.',
    category: 'calamity',
    tags: ['superhuman_threat', 'investigation'],
    primaryStats: ['agility', 'combat'],
    secondaryStat: 'intellect',
    minShift: 10,
    baseRisk: 'critical',
    maxSlots: 3,
    sectors: [
      { name: 'Corredor Aéreo Central', x: 66, y: 26 },
      { name: 'Ponte Internacional', x: 20, y: 52 },
    ],
  },
];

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
 * - Turnos 1–3: gera ocorrências triviais/fáceis (requisitos 2–5)
 * - Turnos 4–9: escala para 5–10
 * - Turnos 10+: escala ACIMA de 10 (até 18–20 em turnos avançados!)
 * - theme = 'underworld': gera exclusivamente ocorrências do Submundo (almas, demônios, Torre da Fome, Coliseu)!
 */
export function generateProceduralCallsForShift(
  shiftNumber: number,
  count: number,
  existingIds: Set<string>,
  randomFn: RandomFn = Math.random,
  theme: 'standard' | 'underworld' = 'standard',
): CallDefinition[] {
  if (count <= 0) return [];

  const sourceTemplates = theme === 'underworld' ? UNDERWORLD_TEMPLATES : PROCEDURAL_TEMPLATES;
  const eligible = sourceTemplates.filter(
    (t) => shiftNumber >= t.minShift && (!t.maxShift || shiftNumber <= t.maxShift),
  );
  const pool = eligible.length > 0 ? [...eligible] : [...sourceTemplates];

  // Embaralhar pool
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(randomFn() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const results: CallDefinition[] = [];
  const maxCap = GAME_CONFIG.stats.max;

  // Curva de atributo principal conforme o turno (passa de 10 a partir do Turno 10!)
  const primaryBase =
    shiftNumber <= 2
      ? 2 + Math.floor(shiftNumber * 0.5) // 2..3 (trivial/fácil)
      : shiftNumber <= 5
        ? 4 + Math.floor((shiftNumber - 2) * 0.8) // 4..6
        : shiftNumber <= 9
          ? 6 + Math.floor((shiftNumber - 5) * 0.9) // 6..9
          : 10 + Math.floor((shiftNumber - 9) * 0.75); // 10, 11, 12, 13... até 20!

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

    const baseCredits = Math.round(115 + shiftNumber * 26 + (risk === 'critical' ? 95 : risk === 'high' ? 45 : 0));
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
      campaignFocus: theme === 'underworld' ? 'supernovas' : 'any',
      isUnderworldCall: theme === 'underworld' ? true : undefined,
      isProcedural: true,
      spawnAtSec: 0,
    });
  }

  return results;
}
