import { clamp } from '../calculations/AgentStatsService';
import { GAME_CONFIG } from '../config/gameConfig';
import type {
  AgentState,
  CallCategory,
  CallDefinition,
  ComplicationDefinition,
  MissionDiversityMemory,
  MissionDiversityRecord,
  MissionReport,
  RiskLevel,
  StatKey,
  StatVector,
  TrivialAntagonismType,
  TrivialMissionCause,
  TrivialMissionFamily,
  TrivialMissionMetadata,
  TrivialMissionObjective,
  TrivialMissionObstacle,
  TrivialMissionTone,
  TrivialNarrativeIntent,
  TrivialResolutionStructure,
} from '../models/types';
import type { RandomFn } from './ProbabilityResolver';

export interface TrivialGenerationContext {
  memory?: MissionDiversityMemory;
  agents?: readonly AgentState[];
  recentReports?: readonly MissionReport[];
}

export interface TrivialGenerationBatchResult {
  calls: CallDefinition[];
  nextMemory: MissionDiversityMemory;
}

interface ObstacleTwist {
  obstacle: TrivialMissionObstacle;
  detail: string;
  secondaryStat: StatKey;
  complicationTitle?: string;
  complicationPrompt?: string;
  optionALabel?: string;
  optionADesc?: string;
  optionAStat?: StatKey;
  optionAPass?: string;
  optionAFail?: string;
  optionBLabel?: string;
  optionBDesc?: string;
  optionBStat?: StatKey;
  optionBPass?: string;
  optionBFail?: string;
}

interface CausalMissionBlueprint {
  coreId: string;
  family: TrivialMissionFamily;
  intent: TrivialNarrativeIntent;
  cause: TrivialMissionCause;
  objective: TrivialMissionObjective;
  antagonismType: TrivialAntagonismType;
  tones: TrivialMissionTone[];
  resolutionStructure: TrivialResolutionStructure;
  requiresCombat: boolean;
  involvesVillain: boolean;
  /** 'standard' | 'aftermath' (exige relatório passado real) | 'personal' (destaca herói do elenco atual) */
  dynamicMode?: 'standard' | 'aftermath' | 'personal';
  category: CallCategory;
  tags: string[];
  primaryStats: [StatKey, StatKey];
  baseRisk: RiskLevel;
  maxSlots: number;
  locationType: string;
  sectors: Array<{ name: string; x: number; y: number }>;
  titleBuilder: (ctx: {
    sectorName: string;
    heroName?: string;
    pastCallTitle?: string;
  }) => string;
  premiseBuilder: (ctx: {
    sectorName: string;
    obstacleDetail: string;
    heroName?: string;
    pastCallTitle?: string;
  }) => string;
  secondaryObjectives: string[];
  failureConsequences: string[];
  narrativeHooks: string[];
  compatibleObstacles: ObstacleTwist[];
}

const RECENT_WINDOW_SIZE = 16;

export function createEmptyMissionDiversityMemory(): MissionDiversityMemory {
  return {
    recentHistory: [],
    repertoireCounts: {
      families: {},
      causes: {},
      objectives: {},
      obstacles: {},
      tones: {},
      resolutionStructures: {},
      antagonisms: {},
      featuredHeroIds: {},
      coreIds: {},
    },
    totalGenerated: 0,
  };
}

function cloneMemory(memory?: MissionDiversityMemory): MissionDiversityMemory {
  if (!memory) return createEmptyMissionDiversityMemory();
  return {
    recentHistory: [...(memory.recentHistory ?? [])],
    repertoireCounts: {
      families: { ...(memory.repertoireCounts?.families ?? {}) },
      causes: { ...(memory.repertoireCounts?.causes ?? {}) },
      objectives: { ...(memory.repertoireCounts?.objectives ?? {}) },
      obstacles: { ...(memory.repertoireCounts?.obstacles ?? {}) },
      tones: { ...(memory.repertoireCounts?.tones ?? {}) },
      resolutionStructures: { ...(memory.repertoireCounts?.resolutionStructures ?? {}) },
      antagonisms: { ...(memory.repertoireCounts?.antagonisms ?? {}) },
      featuredHeroIds: { ...(memory.repertoireCounts?.featuredHeroIds ?? {}) },
      coreIds: { ...(memory.repertoireCounts?.coreIds ?? {}) },
    },
    totalGenerated: memory.totalGenerated ?? 0,
  };
}

function inc(map: Record<string, number>, key: string): void {
  map[key] = (map[key] ?? 0) + 1;
}

export function recordMissionInDiversityMemory(
  memory: MissionDiversityMemory,
  record: MissionDiversityRecord,
): MissionDiversityMemory {
  const next = cloneMemory(memory);
  next.recentHistory = [record, ...next.recentHistory].slice(0, 28);
  inc(next.repertoireCounts.families, record.family);
  inc(next.repertoireCounts.causes, record.cause);
  inc(next.repertoireCounts.objectives, record.objective);
  inc(next.repertoireCounts.obstacles, record.obstacle);
  inc(next.repertoireCounts.resolutionStructures, record.resolutionStructure);
  inc(next.repertoireCounts.antagonisms, record.antagonismType);
  inc(next.repertoireCounts.coreIds, record.coreId);
  for (const t of record.tones) {
    inc(next.repertoireCounts.tones, t);
  }
  if (record.featuredHeroId) {
    inc(next.repertoireCounts.featuredHeroIds, record.featuredHeroId);
  }
  next.totalGenerated += 1;
  return next;
}

// ============================================================================
// REPERTÓRIO ESTRUTURAL CAUSAL — 12 FAMÍLIAS, 36 NÚCLEOS ESTRUTURAIS DISTINTOS
// (Cada núcleo tem causa, objetivo, obstáculos coerentes, tom e abordagem próprios)
// ============================================================================
const CAUSAL_BLUEPRINTS: readonly CausalMissionBlueprint[] = [
  // --------------------------------------------------------------------------
  // 5.1 RESGATE E ASSISTÊNCIA (3 estruturas distintas — 0 combate, 0 vilões)
  // --------------------------------------------------------------------------
  {
    coreId: 'res_elevador_clinico',
    family: 'rescue_assistance',
    intent: 'rescue',
    cause: 'technical_failure',
    objective: 'rescue',
    antagonismType: 'environment',
    tones: ['everyday', 'tense'],
    resolutionStructure: 'technical_rescue',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['rescue', 'crowd_control'],
    primaryStats: ['vigor', 'charisma'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'residential_building',
    sectors: [
      { name: 'Edifício Horizonte', x: 46, y: 54 },
      { name: 'Galeria Comercial Norte', x: 58, y: 36 },
    ],
    titleBuilder: () => 'O Elevador Parou no Pior Momento',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um elevador em ${sectorName} travou entre o 11º e o 12º andar com seis moradores presos — uma senhora tem consulta médica urgente e outro passageiro entrou em crise de claustrofobia. ${obstacleDetail} Exige resgate técnico delicado e comunicação calma.`,
    secondaryObjectives: ['Acalmar o passageiro em pânico', 'Garantir transporte imediato à consulta médica'],
    failureConsequences: ['Atraso no atendimento médico', 'Reclamação formal do condomínio'],
    narrativeHooks: ['A idosa resgatada insistiu em deixar bolinhos caseiros na portaria para a equipe.'],
    compatibleObstacles: [
      {
        obstacle: 'panicking_civilians',
        detail: 'O calor lá dentro disparou e os passageiros começam a forçar a porta por conta própria.',
        secondaryStat: 'charisma',
        complicationTitle: 'Passageiro em Crise de Pânico!',
        complicationPrompt: 'A porta interna entortou e alguém tenta saltar pelo vão estreito antes da trava estabilizar.',
        optionALabel: 'Conduzir respiração guiada pela fresta',
        optionADesc: 'Acalmar o grupo antes de erguer a cabine.',
        optionAStat: 'charisma',
        optionAPass: 'A voz firme da equipe acalmou a cabine inteira (+14% chance).',
        optionAFail: 'O nervosismo atrasou a abertura segura (-8% chance).',
        optionBLabel: 'Travar os cabos manualmente no poço',
        optionBDesc: 'Sustentar a cabine enquanto o técnico destrava o freio.',
        optionBStat: 'vigor',
        optionBPass: 'A cabine ficou imóvel e todos saíram ilesos (+13% chance).',
        optionBFail: 'Um tranco assustou os ocupantes (-9% chance).',
      },
      {
        obstacle: 'restricted_access',
        detail: 'A casa de máquinas está trancada e o zelador saiu com a única chave física.',
        secondaryStat: 'intellect',
      },
    ],
  },
  {
    coreId: 'res_enchente_mobilidade',
    family: 'rescue_assistance',
    intent: 'rescue',
    cause: 'accident',
    objective: 'assist',
    antagonismType: 'environment',
    tones: ['emotional', 'heroic'],
    resolutionStructure: 'coordination',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['rescue'],
    primaryStats: ['vigor', 'agility'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'street',
    sectors: [
      { name: 'Beco das Acácias', x: 30, y: 66 },
      { name: 'Vila Ribeirinha Sul', x: 74, y: 70 },
    ],
    titleBuilder: () => 'Travessia Sob Enxurrada Localizada',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `O rompimento de uma adutora alagou duas quadras em ${sectorName}, isolando um morador cadeirante e uma clínica veterinária no térreo sem energia. ${obstacleDetail} A equipe precisa montar uma travessia segura e retirar pessoas e animais sem choque elétrico.`,
    secondaryObjectives: ['Retirar os animais em gaiolas secas', 'Isolar o quadro de energia alagado'],
    failureConsequences: ['Perda de equipamentos da clínica', 'Risco de hipotermia nos ilhados'],
    narrativeHooks: ['A veterinária ficou impressionada com o cuidado da equipe com um filhote assustado.'],
    compatibleObstacles: [
      {
        obstacle: 'weather',
        detail: 'A chuva forte eleva o nível da água a cada minuto e reduz a visibilidade na rua.',
        secondaryStat: 'vigor',
      },
      {
        obstacle: 'simultaneous_priorities',
        detail: 'Tanto o morador quanto os animais da clínica precisam sair antes que o muro do córrego ceda.',
        secondaryStat: 'intellect',
      },
    ],
  },
  {
    coreId: 'res_animal_guindaste',
    family: 'rescue_assistance',
    intent: 'rescue',
    cause: 'coincidence',
    objective: 'rescue',
    antagonismType: 'environment',
    tones: ['light', 'tense'],
    resolutionStructure: 'speed',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['rescue'],
    primaryStats: ['agility', 'charisma'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'construction_site',
    sectors: [
      { name: 'Obra da Torre Sul', x: 64, y: 42 },
      { name: 'Ponte Ferroviária Antiga', x: 22, y: 50 },
    ],
    titleBuilder: () => 'Resgate no Braço do Guindaste',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um cão-guia assustado por fogos fugiu para dentro de ${sectorName} e acabou preso na passarela estreita de um guindaste a 35 metros do chão. ${obstacleDetail} Exige leveza, agilidade em altura e calma para não fazê-lo saltar.`,
    secondaryObjectives: ['Devolver o animal sem ferimentos ao tutor', 'Impedir curiosos de invadir o canteiro'],
    failureConsequences: ['Ferimento no animal', 'Interdição prolongada da obra'],
    narrativeHooks: ['O tutor agradeceu emocionado — o cão voltou imediatamente a brincar com os heróis.'],
    compatibleObstacles: [
      {
        obstacle: 'hazardous_environment',
        detail: 'Rajadas de vento balançam as vigas molhadas e qualquer movimento brusco assusta o cão.',
        secondaryStat: 'agility',
      },
      {
        obstacle: 'panicking_civilians',
        detail: 'Pedestres abaixo gritam e apontam celulares com flash, deixando o animal ainda mais tenso.',
        secondaryStat: 'charisma',
      },
    ],
  },

  // --------------------------------------------------------------------------
  // 5.2 PROBLEMAS COTIDIANOS AMPLIADOS POR SUPERPODERES (3 estruturas)
  // --------------------------------------------------------------------------
  {
    coreId: 'sup_teleporte_encomendas',
    family: 'superpower_everyday',
    intent: 'everyday',
    cause: 'human_error',
    objective: 'recover',
    antagonismType: 'none',
    tones: ['funny', 'everyday'],
    resolutionStructure: 'investigation',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['investigation'],
    primaryStats: ['intellect', 'agility'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'commercial_space',
    sectors: [
      { name: 'Feira do Bairro Novo', x: 38, y: 46 },
      { name: 'Alameda dos Comerciantes', x: 60, y: 58 },
    ],
    titleBuilder: () => 'Entregas Trocadas pelo Teleporte',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um entregador com teletransporte de curto alcance espirrou durante uma crise alérgica em ${sectorName} e trocou os objetos de seis lojas diferentes — incluindo um bolo de casamento e uma caixa de peças médicas. ${obstacleDetail} É preciso rastrear os saltos e destrocar tudo antes dos compromissos.`,
    secondaryObjectives: ['Recuperar a caixa médica intacta', 'Evitar que o entregador seja multado pela prefeitura'],
    failureConsequences: ['Prejuízo aos pequenos comerciantes', 'Desconfiança local contra trabalhadores meta-humanos'],
    narrativeHooks: ['O confeiteiro ofereceu desconto vitalício na padaria para quem trouxe o bolo de volta inteiro.'],
    compatibleObstacles: [
      {
        obstacle: 'limited_time',
        detail: 'A cerimônia começa em vinte minutos e ninguém sabe em qual telhado o bolo foi parar.',
        secondaryStat: 'agility',
      },
      {
        obstacle: 'incomplete_info',
        detail: 'O entregador só lembra das cores das portas onde encostou, não dos endereços exatos.',
        secondaryStat: 'intellect',
      },
    ],
  },
  {
    coreId: 'sup_bonde_magnetizado',
    family: 'superpower_everyday',
    intent: 'accidental_disaster',
    cause: 'unusual_phenomenon',
    objective: 'repair',
    antagonismType: 'environment',
    tones: ['tense', 'everyday'],
    resolutionStructure: 'creative_powers',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['rescue', 'investigation'],
    primaryStats: ['intellect', 'vigor'],
    baseRisk: 'normal',
    maxSlots: 2,
    locationType: 'public_transit',
    sectors: [
      { name: 'Estação do VLT Central', x: 52, y: 40 },
      { name: 'Terminal Leste', x: 76, y: 54 },
    ],
    titleBuilder: () => 'Bonde Magnetizado em Horário de Pico',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um passageiro que tentou segurar a mochila com magnetismo involuntário deixou toda a carroceria de um vagão em ${sectorName} polarizada — grudando chaves, bicicletas e travando as portas automáticas. ${obstacleDetail} Precisamos desmagnetizar a estrutura e liberar os passageiros sem danificar marca-passos ou celulares.`,
    secondaryObjectives: ['Evitar danos a aparelhos médicos próximos', 'Restabelecer a linha do VLT'],
    failureConsequences: ['Paralisação do transporte por horas', 'Danos eletrônicos aos passageiros'],
    narrativeHooks: ['Um passageiro riu ao ver sua marmita de inox voar e colar perfeitamente na testa de um cartaz publicitário.'],
    compatibleObstacles: [
      {
        obstacle: 'faulty_equipment',
        detail: 'O campo magnético oscila com os trilhos energizados e puxa carrinhos metálicos da plataforma.',
        secondaryStat: 'intellect',
      },
      {
        obstacle: 'panicking_civilians',
        detail: 'Passageiros acham que se trata de um ataque terrorista e empurram as janelas de emergência.',
        secondaryStat: 'charisma',
      },
    ],
  },
  {
    coreId: 'sup_algema_errada',
    family: 'superpower_everyday',
    intent: 'technical_help',
    cause: 'technical_failure',
    objective: 'repair',
    antagonismType: 'malfunction',
    tones: ['funny', 'bureaucratic'],
    resolutionStructure: 'technical_rescue',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['investigation'],
    primaryStats: ['intellect', 'charisma'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'office',
    sectors: [
      { name: 'Anexo Municipal de Eventos', x: 44, y: 30 },
      { name: 'Centro de Treinamento Civil', x: 68, y: 46 },
    ],
    titleBuilder: () => 'Contenção de Treino no Alvo Errado',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Durante uma demonstração de segurança em ${sectorName}, um bracelete de contenção de demonstração travou por engano no pulso de um vereador civil — sem poderes — e ativou o modo anti-fuga que o prende à mesa de palestras. ${obstacleDetail} Precisamos destravar o código com discrição antes que a imprensa transforme o vexame em escândalo.`,
    secondaryObjectives: ['Destravar o equipamento sem machucar o civil', 'Manter a situação longe das câmeras'],
    failureConsequences: ['Vexame público da VICA nos jornais', 'Abertura de inquérito administrativo'],
    narrativeHooks: ['O assessor do vereador tentou subornar a equipe com café requentado em troca de silêncio absoluto.'],
    compatibleObstacles: [
      {
        obstacle: 'discretion_needed',
        detail: 'Dois repórteres locais aguardam do outro lado da cortina achando que o atraso é surpresa do evento.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'faulty_equipment',
        detail: 'O firmware de fábrica exige calibração manual de três pinos sem disparar o alarme sonoro.',
        secondaryStat: 'intellect',
      },
    ],
  },

  // --------------------------------------------------------------------------
  // 5.3 SEGURANÇA PÚBLICA E PREVENÇÃO (3 estruturas)
  // --------------------------------------------------------------------------
  {
    coreId: 'seg_crianca_festival',
    family: 'public_safety',
    intent: 'protection',
    cause: 'coincidence',
    objective: 'locate',
    antagonismType: 'none',
    tones: ['emotional', 'everyday'],
    resolutionStructure: 'coordination',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['rescue', 'crowd_control'],
    primaryStats: ['agility', 'charisma'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'public_event',
    sectors: [
      { name: 'Parque das Lanternas', x: 32, y: 34 },
      { name: 'Feira Cultural da Praça', x: 56, y: 66 },
    ],
    titleBuilder: () => 'Criança Perdida no Festival Lotado',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um menino de seis anos se soltou da mãe durante o desfile de música em ${sectorName}, seguindo uma banda fantasiada em meio a milhares de pessoas. ${obstacleDetail} Exige busca coordenada rápida e jeito acolhedor para não assustar a criança.`,
    secondaryObjectives: ['Reunir mãe e filho sem gerar tumulto', 'Acalmar os organizadores do palco'],
    failureConsequences: ['Pânico nos portões do parque', 'Atraso crítico na localização'],
    narrativeHooks: ['O menino achou que os heróis faziam parte do desfile e pediu um autógrafo no boné.'],
    compatibleObstacles: [
      {
        obstacle: 'incomplete_info',
        detail: 'Há dezenas de crianças usando a mesma capa colorida distribuída na entrada do festival.',
        secondaryStat: 'intellect',
      },
      {
        obstacle: 'panicking_civilians',
        detail: 'Um boato mal contado começou a circular perto dos portões sobre um suposto sequestro.',
        secondaryStat: 'charisma',
      },
    ],
  },
  {
    coreId: 'seg_alarmes_falsos',
    family: 'public_safety',
    intent: 'investigation',
    cause: 'negligence',
    objective: 'verify',
    antagonismType: 'malfunction',
    tones: ['investigative', 'everyday'],
    resolutionStructure: 'investigation',
    requiresCombat: false,
    involvesVillain: false,
    category: 'crime',
    tags: ['investigation'],
    primaryStats: ['intellect', 'agility'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'school',
    sectors: [
      { name: 'Campus Técnico Estadual', x: 48, y: 24 },
      { name: 'Complexo Escolar Leste', x: 72, y: 40 },
    ],
    titleBuilder: () => 'Sequência de Alarmes Falsos no Campus',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Pela quarta vez na semana, sensores de emergência dispararam simultaneamente em ${sectorName}, esgotando os bombeiros locais e criando risco real caso aconteça um incêndio de verdade. ${obstacleDetail} A equipe precisa identificar se é falha elétrica, animal ou brincadeira organizada.`,
    secondaryObjectives: ['Encontrar a causa exata dos disparos', 'Restaurar a confiança dos alunos no protocolo real'],
    failureConsequences: ['Desgaste dos serviços de emergência', 'Desativação perigosa dos sensores'],
    narrativeHooks: ['A causa acabou sendo um ninho de gambás aquecidos junto ao painel central — mais fofura do que crime.'],
    compatibleObstacles: [
      {
        obstacle: 'incomplete_info',
        detail: 'Os registros da portaria estão incompletos e três laboratórios têm fiação compartilhada.',
        secondaryStat: 'intellect',
      },
      {
        obstacle: 'uncooperative_witness',
        detail: 'Um grupo de estudantes acha que vai levar suspensão e esconde o que viu no corredor do sótão.',
        secondaryStat: 'charisma',
      },
    ],
  },
  {
    coreId: 'seg_interdicao_gas',
    family: 'public_safety',
    intent: 'protection',
    cause: 'accident',
    objective: 'guide',
    antagonismType: 'environment',
    tones: ['tense', 'heroic'],
    resolutionStructure: 'planning',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['crowd_control', 'rescue'],
    primaryStats: ['charisma', 'vigor'],
    baseRisk: 'normal',
    maxSlots: 2,
    locationType: 'street',
    sectors: [
      { name: 'Cruzamento da Avenida Central', x: 50, y: 56 },
      { name: 'Largo da Estação Sul', x: 36, y: 74 },
    ],
    titleBuilder: () => 'Cordão de Segurança no Vazamento de Gás',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Uma retroescavadeira perfurou uma tubulação de gás em ${sectorName} bem na saída das escolas e comércios. ${obstacleDetail} Os técnicos precisam de quinze minutos para fechar a válvula — cabe aos heróis orientar a evacuação calma e impedir qualquer faísca no perímetro.`,
    secondaryObjectives: ['Manter motoristas desligando os motores', 'Apoiar o fechamento da válvula'],
    failureConsequences: ['Intoxicação leve de pedestres', 'Princípio de incêndio urbano'],
    narrativeHooks: ['Os técnicos da companhia elogiaram a disciplina da equipe na coordenação da rua.'],
    compatibleObstacles: [
      {
        obstacle: 'conflicting_interests',
        detail: 'Comerciantes se recusam a fechar as portas no horário de maior movimento alegando prejuízo.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'limited_time',
        detail: 'O vento mudou de direção empurrando a nuvem de gás para o ponto de ônibus lotado.',
        secondaryStat: 'agility',
      },
    ],
  },

  // --------------------------------------------------------------------------
  // 5.4 INVESTIGAÇÃO E MISTÉRIO LOCAL (3 estruturas — pistas coerentes!)
  // --------------------------------------------------------------------------
  {
    coreId: 'mis_ruidos_tubulacao',
    family: 'local_mystery',
    intent: 'small_mystery',
    cause: 'unusual_phenomenon',
    objective: 'investigate',
    antagonismType: 'none',
    tones: ['strange', 'investigative'],
    resolutionStructure: 'investigation',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['investigation'],
    primaryStats: ['intellect', 'agility'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'residential_building',
    sectors: [
      { name: 'Conjunto Residencial Aurora', x: 26, y: 44 },
      { name: 'Prédio Histórico São Bento', x: 62, y: 32 },
    ],
    titleBuilder: () => 'Batidas Rítmicas nas Paredes do Prédio',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Moradores de ${sectorName} estão há três noites sem dormir ouvindo batidas metálicas ritmadas vindas de dentro das colunas de água, com medo de ser algum invasor intangível. ${obstacleDetail} Exige investigação minuciosa da planta e escuta acústica para descobrir a origem real.`,
    secondaryObjectives: ['Tranquilizar os moradores idosos', 'Documentar a causa real para a síndica'],
    failureConsequences: ['Boato viral de assombração meta-humana', 'Evacuação desnecessária do prédio'],
    narrativeHooks: ['As batidas eram código Morse improvisado de um equipamento meteorológico antigo caído no duto!'],
    compatibleObstacles: [
      {
        obstacle: 'incomplete_info',
        detail: 'O prédio passou por três reformas sem planta atualizada e o som reverbera por todos os andares.',
        secondaryStat: 'intellect',
      },
      {
        obstacle: 'restricted_access',
        detail: 'O acesso ao poço técnico fica atrás de depósitos abarrotados e estreitos no subsolo.',
        secondaryStat: 'agility',
      },
    ],
  },
  {
    coreId: 'mis_placas_trocadas',
    family: 'local_mystery',
    intent: 'investigation',
    cause: 'misunderstanding',
    objective: 'investigate',
    antagonismType: 'social_friction',
    tones: ['investigative', 'funny'],
    resolutionStructure: 'investigation',
    requiresCombat: false,
    involvesVillain: false,
    category: 'crime',
    tags: ['investigation'],
    primaryStats: ['intellect', 'charisma'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'street',
    sectors: [
      { name: 'Bairro das Oficinas', x: 42, y: 68 },
      { name: 'Distrito Universitário', x: 66, y: 26 },
    ],
    titleBuilder: () => 'O Mistério das Placas Reorganizadas',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Durante a madrugada, alguém girou e trocou placas de sentido único e avisos de desvio em ${sectorName}, criando um nó no trânsito que sempre desvia caminhões para fora de uma única rua residencial. ${obstacleDetail} Descubra o responsável pelas pistas e resolva o impasse de forma justa.`,
    secondaryObjectives: ['Corrigir a sinalização sem multas indevidas', 'Ouvir o motivo por trás da ação'],
    failureConsequences: ['Acidente de trânsito no cruzamento', 'Conflito entre moradores e motoristas'],
    narrativeHooks: ['Os responsáveis eram aposentados da rua tentando impedir caminhões pesados de rachar a creche local.'],
    compatibleObstacles: [
      {
        obstacle: 'uncooperative_witness',
        detail: 'Todo o quarteirão sabe quem foi, mas os vizinhos se recusam a dedurar o responsável.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'incomplete_info',
        detail: 'Nenhuma câmera pegou o rosto, apenas marcas de tinta fresca e um carrinho de mão modificado.',
        secondaryStat: 'intellect',
      },
    ],
  },
  {
    coreId: 'mis_sensores_fantasma',
    family: 'local_mystery',
    intent: 'small_mystery',
    cause: 'technical_failure',
    objective: 'verify',
    antagonismType: 'malfunction',
    tones: ['strange', 'investigative'],
    resolutionStructure: 'investigation',
    requiresCombat: false,
    involvesVillain: false,
    category: 'crime',
    tags: ['investigation'],
    primaryStats: ['intellect', 'vigor'],
    baseRisk: 'normal',
    maxSlots: 2,
    locationType: 'scientific_facility',
    sectors: [
      { name: 'Observatório Municipal', x: 80, y: 28 },
      { name: 'Arquivo Científico Central', x: 24, y: 26 },
    ],
    titleBuilder: () => 'Presença Inexistente nos Sensores',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Os sensores biométricos de ${sectorName} registram passos e temperatura humana toda tarde dentro de uma sala selada a vácuo, levando a segurança a suspeitar de um infiltrador invisível. ${obstacleDetail} Investigue as leituras para provar o que realmente ativa o alarme.`,
    secondaryObjectives: ['Recalibrar o sistema sem desligar a segurança', 'Entregar relatório técnico limpo'],
    failureConsequences: ['Interdição desnecessária da pesquisa', 'Gasto público com falso alerta meta-humano'],
    narrativeHooks: ['Uma reflexão térmica vinda de um novo painel solar do prédio vizinho criava a silhueta exata no sensor.'],
    compatibleObstacles: [
      {
        obstacle: 'restricted_access',
        detail: 'Entrar na sala sem contaminar as amostras exige protocolo rígido e precisão cirúrgica.',
        secondaryStat: 'agility',
      },
      {
        obstacle: 'incomplete_info',
        detail: 'Os logs de temperatura só batem durante vinte minutos quando o sol incide na fachada oeste.',
        secondaryStat: 'intellect',
      },
    ],
  },

  // --------------------------------------------------------------------------
  // 5.5 MEDIAÇÃO E CONFLITOS SOCIAIS (3 estruturas — 0 combate, 0 vilões!)
  // --------------------------------------------------------------------------
  {
    coreId: 'med_vizinho_errado',
    family: 'social_mediation',
    intent: 'interpersonal_conflict',
    cause: 'misunderstanding',
    objective: 'mediate',
    antagonismType: 'social_friction',
    tones: ['everyday', 'bittersweet'],
    resolutionStructure: 'mediation',
    requiresCombat: false,
    involvesVillain: false,
    category: 'crime',
    tags: ['crowd_control', 'investigation'],
    primaryStats: ['charisma', 'intellect'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'residential_building',
    sectors: [
      { name: 'Condomínio Parque Verde', x: 34, y: 58 },
      { name: 'Residencial Bela Vista', x: 66, y: 62 },
    ],
    titleBuilder: () => 'O Vizinho Errado',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Uma moradora de ${sectorName} acusa o vizinho de cima — um civil com poderes menores — de estar causando rachaduras no teto dela de propósito, e o corredor inteiro virou discussão acalorada. ${obstacleDetail} As pistas apontam para um problema estrutural antigo; é preciso investigar e mediar antes que vire agressão.`,
    secondaryObjectives: ['Mostrar a prova técnica sem humilhar ninguém', 'Acalmar o preconceito contra o vizinho'],
    failureConsequences: ['Expulsão injusta do morador', 'Boletim de ocorrência e hostilidade no prédio'],
    narrativeHooks: ['Após verem o laudo do encanamento antigo, os dois vizinhos pediram desculpas e tomaram café juntos.'],
    compatibleObstacles: [
      {
        obstacle: 'conflicting_interests',
        detail: 'A administradora tenta empurrar a culpa para o morador para não pagar o reparo estrutural.',
        secondaryStat: 'intellect',
        complicationTitle: 'Discussão Acalorada no Corredor!',
        complicationPrompt: 'A síndica pressiona pela expulsão imediata enquanto o morador se sente encurralado.',
        optionALabel: 'Mediar ouvindo ambos os lados com calma',
        optionADesc: 'Baixar a tensão emocional antes de mostrar a infiltração real.',
        optionAStat: 'charisma',
        optionAPass: 'A mediação desarmou o preconceito e abriu espaço para o acordo (+16% chance).',
        optionAFail: 'Os ânimos exaltados interromperam a conversa (-9% chance).',
        optionBLabel: 'Provar a falha estrutural no encanamento',
        optionBDesc: 'Exibir a umidade antiga que precede a mudança do vizinho.',
        optionBStat: 'intellect',
        optionBPass: 'A evidência técnica encerrou a acusação injusta na hora (+16% chance).',
        optionBFail: 'Sem acesso à planta, a administradora contestou o argumento (-9% chance).',
      },
      {
        obstacle: 'uncooperative_witness',
        detail: 'O morador acusado já está cansado de desconfiança e se recusa a abrir a porta para explicações.',
        secondaryStat: 'charisma',
      },
    ],
  },
  {
    coreId: 'med_mural_apagado',
    family: 'social_mediation',
    intent: 'social_dilemma',
    cause: 'negligence',
    objective: 'negotiate',
    antagonismType: 'social_friction',
    tones: ['emotional', 'everyday'],
    resolutionStructure: 'negotiation',
    requiresCombat: false,
    involvesVillain: false,
    category: 'crime',
    tags: ['crowd_control'],
    primaryStats: ['charisma', 'intellect'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'community_center',
    sectors: [
      { name: 'Centro Cultural da Vila', x: 44, y: 74 },
      { name: 'Praça das Artes', x: 74, y: 36 },
    ],
    titleBuilder: () => 'O Mural Apagado',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Durante uma reforma apressada em ${sectorName}, pintores cobriram por engano um mural histórico feito por jovens do bairro. Moradores bloquearam a entrada da construtora exigindo restauração imediata enquanto o mestre de obras teme perder o emprego. ${obstacleDetail} Exige escuta e negociação criativa sem intimidação.`,
    secondaryObjectives: ['Alcançar acordo escrito entre artistas e construtora', 'Evitar confronto físico no portão'],
    failureConsequences: ['Cancelamento do projeto comunitário', 'Desgaste da imagem pública local'],
    narrativeHooks: ['A construtora concordou em bancar tintas novas e o bairro convidou os heróis para a reinauguração.'],
    compatibleObstacles: [
      {
        obstacle: 'conflicting_interests',
        detail: 'Ambos os lados têm razões legítimas: os artistas perderam meses de trabalho e a obra tem multa diária.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'panicking_civilians',
        detail: 'Influenciadores chegaram filmando o impasse e insuflando gritos para gerar engajamento.',
        secondaryStat: 'charisma',
      },
    ],
  },
  {
    coreId: 'med_quadra_disputada',
    family: 'social_mediation',
    intent: 'mediation',
    cause: 'social_conflict',
    objective: 'mediate',
    antagonismType: 'social_friction',
    tones: ['everyday', 'inspiring'],
    resolutionStructure: 'mediation',
    requiresCombat: false,
    involvesVillain: false,
    category: 'crime',
    tags: ['crowd_control'],
    primaryStats: ['charisma', 'vigor'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'park',
    sectors: [
      { name: 'Parque Municipal Oeste', x: 20, y: 60 },
      { name: 'Quadra Comunitária Central', x: 54, y: 46 },
    ],
    titleBuilder: () => 'Disputa pela Quadra Comunitária',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um erro de agendamento colocou um torneio juvenil de basquete e uma feira beneficente de idosos no mesmo horário em ${sectorName}. Os coordenadores dos dois grupos estão prestes a cancelar tudo por orgulho e desgaste. ${obstacleDetail} Uma mediação inteligente pode salvar os dois eventos no mesmo espaço.`,
    secondaryObjectives: ['Redividir horários e espaço de forma justa', 'Garantir que ninguém saia prejudicado'],
    failureConsequences: ['Cancelamento da arrecadação beneficente', 'Rixa duradoura no bairro'],
    narrativeHooks: ['Os jovens do basquete acabaram ajudando a carregar as barracas dos idosos no intervalo do jogo.'],
    compatibleObstacles: [
      {
        obstacle: 'limited_resources',
        detail: 'Só existe um gerador de som e metade das cadeiras prometidas pela prefeitura não chegou.',
        secondaryStat: 'intellect',
      },
      {
        obstacle: 'conflicting_interests',
        detail: 'Os dois coordenadores têm histórico antigo de desentendimentos e não aceitam ceder primeiro.',
        secondaryStat: 'charisma',
      },
    ],
  },

  // --------------------------------------------------------------------------
  // 5.6 OCORRÊNCIAS CÔMICAS E ABSURDAS (4 estruturas — humor situacional!)
  // --------------------------------------------------------------------------
  {
    coreId: 'com_robo_limpeza',
    family: 'comedic_absurd',
    intent: 'humor',
    cause: 'technical_failure',
    objective: 'contain',
    antagonismType: 'malfunction',
    tones: ['funny', 'everyday'],
    resolutionStructure: 'technical_rescue',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['crowd_control', 'investigation'],
    primaryStats: ['intellect', 'agility'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'shopping_center',
    sectors: [
      { name: 'Shopping Metrópole', x: 56, y: 64 },
      { name: 'Galeria Paulista', x: 40, y: 38 },
    ],
    titleBuilder: () => 'O Robô que Recolhia Tudo',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um robô de limpeza autônomo de ${sectorName} recebeu uma atualização defeituosa e passou a recolher bolsas, tênis e compras dos clientes como se fossem lixo reciclável — correndo pelos corredores com um compartimento lotado. ${obstacleDetail} A gerência quer desligá-lo e devolver tudo sem evacuar o evento lotado.`,
    secondaryObjectives: ['Devolver um relicário sentimental que o robô engoliu', 'Evitar danos às vitrines'],
    failureConsequences: ['Tumulto na praça de alimentação', 'Reclamações públicas dos clientes'],
    narrativeHooks: ['Um cliente jurou que o robô recusou sua carteira vazia por "baixo valor reciclável".'],
    compatibleObstacles: [
      {
        obstacle: 'faulty_equipment',
        detail: 'O controle remoto travou em modo turbo e o robô desvia de quem tenta bloqueá-lo de frente.',
        secondaryStat: 'intellect',
        complicationTitle: 'Robô em Modo Turbo na Praça de Alimentação!',
        complicationPrompt: 'O robô disparou entre mesas lotadas carregando a bolsa de uma senhora e um carrinho de sorvetes.',
        optionALabel: 'Interceptar o sinal de atualização à distância',
        optionADesc: 'Forçar um rollback limpo no software do robô.',
        optionAStat: 'intellect',
        optionAPass: 'O robô parou suavemente e abriu o compartimento de achados (+16% chance).',
        optionAFail: 'Ele interpretou o comando como "limpeza profunda" e girou em círculos (-8% chance).',
        optionBLabel: 'Cercar o trajeto com agilidade sem assustar clientes',
        optionBDesc: 'Guiá-lo até o corredor de serviço e acionar o botão físico.',
        optionBStat: 'agility',
        optionBPass: 'Encurralado sem derrubar um único copo — tudo devolvido (+15% chance)!',
        optionBFail: 'O piso encerado atrasou a manobra (-8% chance).',
      },
      {
        obstacle: 'panicking_civilians',
        detail: 'Clientes correm atrás do robô tentando puxar suas sacolas, bloqueando o caminho da equipe.',
        secondaryStat: 'charisma',
      },
    ],
  },
  {
    coreId: 'com_mascote_inflavel',
    family: 'comedic_absurd',
    intent: 'absurd_situation',
    cause: 'accident',
    objective: 'contain',
    antagonismType: 'environment',
    tones: ['funny', 'light'],
    resolutionStructure: 'coordination',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['crowd_control'],
    primaryStats: ['agility', 'vigor'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'street',
    sectors: [
      { name: 'Avenida dos Desfiles', x: 46, y: 48 },
      { name: 'Rotatória do Parque', x: 70, y: 52 },
    ],
    titleBuilder: () => 'A Mascote Inflável Fugitiva',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `As cordas de um polvo inflável promocional de 12 metros arrebentaram em ${sectorName}, e o boneco gigante quica alegremente pelo meio do trânsito bloqueando ônibus e cruzamentos. ${obstacleDetail} Precisamos ancorá-lo e esvaziá-lo sem rasgar o equipamento caríssimo da feira infantil.`,
    secondaryObjectives: ['Preservar o inflável sem estourar sobre os fios', 'Liberar os ônibus presos'],
    failureConsequences: ['Bloqueio viário de duas horas', 'Prejuízo à feira beneficente'],
    narrativeHooks: ['Crianças aplaudiram de pé quando os heróis domaram os tentáculos infláveis no meio da avenida.'],
    compatibleObstacles: [
      {
        obstacle: 'weather',
        detail: 'Rajadas de vento empurram o inflável direto na direção dos cabos de iluminação pública.',
        secondaryStat: 'agility',
      },
      {
        obstacle: 'panicking_civilians',
        detail: 'Crianças da feira tentam correr atrás da mascote achando que faz parte da brincadeira.',
        secondaryStat: 'charisma',
      },
    ],
  },
  {
    coreId: 'com_microfone_aberto',
    family: 'comedic_absurd',
    intent: 'humor',
    cause: 'human_error',
    objective: 'repair',
    antagonismType: 'malfunction',
    tones: ['funny', 'tense'],
    resolutionStructure: 'discretion',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['investigation'],
    primaryStats: ['intellect', 'charisma'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'public_event',
    sectors: [
      { name: 'Anfiteatro Comunitário', x: 60, y: 38 },
      { name: 'Feira Gastronômica Central', x: 28, y: 52 },
    ],
    titleBuilder: () => 'O Microfone Aberto',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Durante uma transmissão ao vivo em ${sectorName}, a mesa de som cruzou os canais sem fio e começou a transmitir nos alto-falantes da praça conversas privadas dos bastidores e da enfermaria. ${obstacleDetail} É preciso localizar o transmissor cruzado e encerrar o vazamento com discrição imediata.`,
    secondaryObjectives: ['Evitar exposição constrangedora de civis', 'Não derrubar o discurso principal do evento'],
    failureConsequences: ['Brigas familiares e processos por exposição', 'Cancelamento do evento comunitário'],
    narrativeHooks: ['A equipe cortou o sinal meio segundo antes de o jurado do concurso confessar que odiava a própria receita.'],
    compatibleObstacles: [
      {
        obstacle: 'discretion_needed',
        detail: 'A plateia está rindo e gravando com celulares; desligar a energia geral causaria pânico no palco.',
        secondaryStat: 'intellect',
      },
      {
        obstacle: 'faulty_equipment',
        detail: 'Os repetidores de áudio foram espalhados em quatro barracas sem etiqueta de identificação.',
        secondaryStat: 'agility',
      },
    ],
  },
  {
    coreId: 'com_drones_publicitarios',
    family: 'comedic_absurd',
    intent: 'absurd_situation',
    cause: 'technical_failure',
    objective: 'contain',
    antagonismType: 'malfunction',
    tones: ['funny', 'strange'],
    resolutionStructure: 'creative_powers',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['investigation', 'crowd_control'],
    primaryStats: ['agility', 'intellect'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'commercial_space',
    sectors: [
      { name: 'Calçadão Central', x: 50, y: 60 },
      { name: 'Boulevard das Lojas', x: 36, y: 30 },
    ],
    titleBuilder: () => 'Enxame de Drones Publicitários Apaixonados',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um bug no reconhecimento de cores de uma campanha de marketing em ${sectorName} fez quinze drones com jingles altíssimos perseguirem obsessivamente qualquer pedestre vestindo casaco azul. ${obstacleDetail} Precisamos redirecionar o sinal mestre e recolher os drones sem derrubar ninguém.`,
    secondaryObjectives: ['Recolher todos os drones intactos', 'Acalmar os pedestres perseguidos pelo jingle'],
    failureConsequences: ['Quedas de pedestres na calçada', 'Multa pesada ao comércio local'],
    narrativeHooks: ['O jingle chiclete dos drones ficou preso na cabeça da equipe inteira pelo resto do turno.'],
    compatibleObstacles: [
      {
        obstacle: 'incomplete_info',
        detail: 'A empresa contratada terceirizou o servidor e ninguém no local sabe a senha de desligamento.',
        secondaryStat: 'intellect',
      },
      {
        obstacle: 'simultaneous_priorities',
        detail: 'Um ônibus escolar com uniforme azul acabou de parar bem na esquina do calçadão.',
        secondaryStat: 'agility',
      },
    ],
  },

  // --------------------------------------------------------------------------
  // 5.7 ASSISTÊNCIA COMUNITÁRIA (3 estruturas — 0 combate, 0 vilões!)
  // --------------------------------------------------------------------------
  {
    coreId: 'ass_entrega_medica',
    family: 'community_service',
    intent: 'community_service',
    cause: 'urgent_need',
    objective: 'transport',
    antagonismType: 'environment',
    tones: ['heroic', 'tense'],
    resolutionStructure: 'speed',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['rescue'],
    primaryStats: ['agility', 'vigor'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'hospital',
    sectors: [
      { name: 'Hospital Santa Luzia', x: 76, y: 34 },
      { name: 'Posto de Saúde da Serra', x: 22, y: 32 },
    ],
    titleBuilder: () => 'A Entrega Impossível',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um engavetamento bloqueou todas as vias até ${sectorName}, onde uma equipe médica aguarda com urgência um módulo refrigerado de soro raro que não pode sofrer impactos bruscos. ${obstacleDetail} A missão é transportar a caixa a pé ou por rotas elevadas com precisão e velocidade.`,
    secondaryObjectives: ['Manter a temperatura estável durante todo o percurso', 'Entregar antes da janela cirúrgica'],
    failureConsequences: ['Perda da dose refrigerada', 'Adiamento crítico do procedimento'],
    narrativeHooks: ['A equipe médica enviou uma carta emocionada agradecendo a entrega sem um único grau de variação.'],
    compatibleObstacles: [
      {
        obstacle: 'limited_time',
        detail: 'A bateria térmica do estojo só segura a temperatura ideal por mais doze minutos.',
        secondaryStat: 'agility',
      },
      {
        obstacle: 'hazardous_environment',
        detail: 'O único atalho livre passa por escadarias íngremes e passarelas escorregadias.',
        secondaryStat: 'vigor',
      },
    ],
  },
  {
    coreId: 'ass_mutirao_escola',
    family: 'community_service',
    intent: 'community_service',
    cause: 'accident',
    objective: 'assist',
    antagonismType: 'none',
    tones: ['inspiring', 'everyday'],
    resolutionStructure: 'teamwork',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['rescue'],
    primaryStats: ['vigor', 'charisma'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'school',
    sectors: [
      { name: 'Escola Estadual Primavera', x: 30, y: 76 },
      { name: 'Oficina Juvenil do Bairro', x: 64, y: 74 },
    ],
    titleBuilder: () => 'Mutirão Emergencial da Biblioteca Escolar',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um vendaval arrancou parte da cobertura de ${sectorName} e a chuva ameaça destruir centenas de livros didáticos e computadores doados antes da semana de provas. ${obstacleDetail} Voluntários do bairro pediram apoio para escorar a lona e salvar o acervo a tempo.`,
    secondaryObjectives: ['Proteger os computadores da sala de informática', 'Organizar os voluntários com segurança'],
    failureConsequences: ['Perda do acervo escolar do semestre', 'Suspensão das aulas na comunidade'],
    narrativeHooks: ['Os alunos pintaram uma faixa improvisada agradecendo à VICA no muro da escola.'],
    compatibleObstacles: [
      {
        obstacle: 'weather',
        detail: 'Nova frente fria se aproxima em minutos e o vento dificulta fixar as lonas pesadas.',
        secondaryStat: 'vigor',
      },
      {
        obstacle: 'limited_resources',
        detail: 'Faltam caixas impermeáveis suficientes — a equipe precisa priorizar e improvisar proteção.',
        secondaryStat: 'intellect',
      },
    ],
  },
  {
    coreId: 'ass_suprimentos_isolados',
    family: 'community_service',
    intent: 'community_service',
    cause: 'urgent_need',
    objective: 'transport',
    antagonismType: 'environment',
    tones: ['heroic', 'everyday'],
    resolutionStructure: 'planning',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['rescue'],
    primaryStats: ['vigor', 'intellect'],
    baseRisk: 'normal',
    maxSlots: 2,
    locationType: 'residential_building',
    sectors: [
      { name: 'Encosta do Mirante', x: 82, y: 66 },
      { name: 'Vila das Palmeiras', x: 18, y: 72 },
    ],
    titleBuilder: () => 'Suprimentos para a Comunidade Isolada',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um pequeno deslizamento de terra interditou a única rua asfaltada de ${sectorName}, deixando trinta famílias sem água potável e remédios de uso contínuo até a chegada das máquinas pesadas. ${obstacleDetail} A equipe precisa planejar a rota segura e entregar os kits de porta em porta.`,
    secondaryObjectives: ['Checar se há idosos precisando de medicação extra', 'Sinalizar pontos instáveis do barranco'],
    failureConsequences: ['Desabastecimento noturno na vila', 'Risco de moradores tentarem cruzar o barro sozinhos'],
    narrativeHooks: ['Uma moradora serviu café quente na varanda e insistiu em ouvir histórias da base.'],
    compatibleObstacles: [
      {
        obstacle: 'hazardous_environment',
        detail: 'O solo encharcado exige passos leves e distribuição equilibrada do peso das caixas.',
        secondaryStat: 'agility',
      },
      {
        obstacle: 'incomplete_info',
        detail: 'A lista de receitas médicas da farmácia borrou na chuva e precisa ser confirmada casa por casa.',
        secondaryStat: 'charisma',
      },
    ],
  },

  // --------------------------------------------------------------------------
  // 5.8 PROTEÇÃO E ESCOLTA (3 estruturas — nem toda escolta tem emboscada!)
  // --------------------------------------------------------------------------
  {
    coreId: 'esc_equipamento_sensivel',
    family: 'escort_protection',
    intent: 'protection',
    cause: 'urgent_need',
    objective: 'protect',
    antagonismType: 'environment',
    tones: ['tense', 'everyday'],
    resolutionStructure: 'planning',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['rescue'],
    primaryStats: ['intellect', 'agility'],
    baseRisk: 'normal',
    maxSlots: 2,
    locationType: 'scientific_facility',
    sectors: [
      { name: 'Corredor Científico Leste', x: 70, y: 30 },
      { name: 'Viaduto Tecnológico', x: 42, y: 42 },
    ],
    titleBuilder: () => 'Escolta do Módulo Criogênico Civil',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um caminhão universitário transporta um sensor magnético ultra-sensível por ${sectorName} — não há vilões atrás dele, mas qualquer buraco forte, freada brusca ou interferência elétrica arruína dois anos de pesquisa médica. ${obstacleDetail} A equipe precisa abrir caminho suave e estabilizar o trajeto.`,
    secondaryObjectives: ['Manter vibração abaixo do limite técnico', 'Chegar ao instituto sem fechar a avenida inteira'],
    failureConsequences: ['Perda irreparável do protótipo médico', 'Prejuízo científico para o hospital parceiro'],
    narrativeHooks: ['O trajeto ocorreu sem um único vilão aparecer — e a pesquisadora disse que foi o transporte mais tranquilo da vida dela.'],
    compatibleObstacles: [
      {
        obstacle: 'limited_time',
        detail: 'Um desvio de obra inesperado força o comboio a escolher entre ruas de paralelepípedo ou a via expressa.',
        secondaryStat: 'intellect',
      },
      {
        obstacle: 'faulty_equipment',
        detail: 'Um dos amortecedores do caminhão cedeu e precisa de estabilização constante nas curvas.',
        secondaryStat: 'vigor',
      },
    ],
  },
  {
    coreId: 'esc_equipe_tecnica_viaduto',
    family: 'escort_protection',
    intent: 'protection',
    cause: 'accident',
    objective: 'protect',
    antagonismType: 'environment',
    tones: ['tense', 'heroic'],
    resolutionStructure: 'teamwork',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['rescue'],
    primaryStats: ['vigor', 'agility'],
    baseRisk: 'normal',
    maxSlots: 2,
    locationType: 'construction_site',
    sectors: [
      { name: 'Viaduto da Perimetral', x: 58, y: 50 },
      { name: 'Ponte Metálica Norte', x: 32, y: 22 },
    ],
    titleBuilder: () => 'Proteção de Engenheiros na Estrutura Instável',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Engenheiros civis precisam inspecionar rachaduras críticas sob ${sectorName} antes de liberar o tráfego noturno, mas pedaços de reboco continuam se soltando com o vento. ${obstacleDetail} A missão é garantir a segurança física da equipe técnica até o laudo terminar.`,
    secondaryObjectives: ['Proteger os aparelhos de medição', 'Retirar os técnicos ao menor sinal de colapso'],
    failureConsequences: ['Ferimento em técnico civil', 'Interdição total do viaduto por dias'],
    narrativeHooks: ['Os engenheiros agradeceram por poderem trabalhar em paz sem olhar para o teto a cada segundo.'],
    compatibleObstacles: [
      {
        obstacle: 'hazardous_environment',
        detail: 'Placas soltas ameaçam cair enquanto os técnicos medem o pilar central.',
        secondaryStat: 'vigor',
      },
      {
        obstacle: 'limited_time',
        detail: 'O vento vai intensificar ao pôr do sol e o laudo precisa sair antes disso.',
        secondaryStat: 'agility',
      },
    ],
  },
  {
    coreId: 'esc_testemunha_apreensiva',
    family: 'escort_protection',
    intent: 'protection',
    cause: 'help_request',
    objective: 'protect',
    antagonismType: 'opportunist',
    tones: ['tense', 'emotional'],
    resolutionStructure: 'discretion',
    requiresCombat: false,
    involvesVillain: false,
    category: 'crime',
    tags: ['crowd_control'],
    primaryStats: ['charisma', 'agility'],
    baseRisk: 'normal',
    maxSlots: 2,
    locationType: 'office',
    sectors: [
      { name: 'Fórum Distrital', x: 48, y: 34 },
      { name: 'Terminal Rodoviário Sul', x: 74, y: 60 },
    ],
    titleBuilder: () => 'Acompanhamento Discreto ao Depoimento',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um ex-funcionário que denunciou fraudes em peças de segurança recebeu mensagens intimidadoras e teme atravessar o trajeto até ${sectorName} sozinho. ${obstacleDetail} Ele não quer sirenes nem escândalo — apenas presença discreta, rota segura e apoio emocional até entrar no prédio.`,
    secondaryObjectives: ['Chegar sem chamar atenção de curiosos', 'Acalmar a testemunha durante o percurso'],
    failureConsequences: ['Testemunha desiste de depor por medo', 'Exposição desnecessária da identidade dela'],
    narrativeHooks: ['A testemunha entrou de cabeça erguida no fórum e disse que só conseguiu graças à calma da equipe.'],
    compatibleObstacles: [
      {
        obstacle: 'discretion_needed',
        detail: 'Uniformes chamativos demais atrairiam exatamente os olhares que a testemunha quer evitar.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'incomplete_info',
        detail: 'A entrada principal está cercada por um protesto não relacionado, exigindo rota alternativa.',
        secondaryStat: 'intellect',
      },
    ],
  },

  // --------------------------------------------------------------------------
  // 5.9 CONTENÇÃO DE AMEAÇAS PEQUENAS (3 estruturas — causas variadas!)
  // --------------------------------------------------------------------------
  {
    coreId: 'con_equipamento_onibus',
    family: 'minor_containment',
    intent: 'light_action',
    cause: 'negligence',
    objective: 'contain',
    antagonismType: 'malfunction',
    tones: ['tense', 'light'],
    resolutionStructure: 'investigation',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['investigation', 'rescue'],
    primaryStats: ['intellect', 'agility'],
    baseRisk: 'normal',
    maxSlots: 2,
    locationType: 'public_transit',
    sectors: [
      { name: 'Linha Expressa 402', x: 60, y: 44 },
      { name: 'Corredor de Ônibus Oeste', x: 26, y: 56 },
    ],
    titleBuilder: () => 'O Equipamento Esquecido no Ônibus',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um estagiário esqueceu uma bateria experimental de campo estático dentro de uma mochila num ônibus da ${sectorName}. O aparelho começou a zumbir, desligando o painel do veículo e arrepiando o cabelo dos passageiros. ${obstacleDetail} Precisamos localizar a mochila e neutralizar a carga em movimento.`,
    secondaryObjectives: ['Impedir que o motorista perca o freio eletrônico', 'Devolver o protótipo em segurança'],
    failureConsequences: ['Pane elétrica no ônibus lotado', 'Pequena descarga estática nos passageiros'],
    narrativeHooks: ['O estagiário quase desmaiou de vergonha ao buscar a mochila na central da VICA.'],
    compatibleObstacles: [
      {
        obstacle: 'panicking_civilians',
        detail: 'Três passageiros têm mochilas idênticas e ninguém quer deixar um estranho mexer nas suas coisas.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'limited_time',
        detail: 'O ônibus acabou de entrar num túnel onde o sinal de rádio cai completamente.',
        secondaryStat: 'agility',
      },
    ],
  },
  {
    coreId: 'con_criatura_camaleao',
    family: 'minor_containment',
    intent: 'containment',
    cause: 'accident',
    objective: 'contain',
    antagonismType: 'creature_or_anomaly',
    tones: ['funny', 'strange'],
    resolutionStructure: 'creative_powers',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['investigation', 'rescue'],
    primaryStats: ['agility', 'intellect'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'commercial_space',
    sectors: [
      { name: 'Mercado Municipal de Frutas', x: 44, y: 64 },
      { name: 'Estufa Botânica da Cidade', x: 72, y: 24 },
    ],
    titleBuilder: () => 'Camaleão Bio-Luminescente à Solta',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um pequeno réptil geneticamente alterado para estudos de camuflagem escapou de uma caixa de transporte perto de ${sectorName}. Ele não é agressivo, mas pisca flashes luminosos quando assustado e já derrubou três pirâmides de frutas. ${obstacleDetail} Capture o bicho sem machucá-lo.`,
    secondaryObjectives: ['Devolver o animal sem estresse ao biólogo', 'Indenizar as frutas derrubadas se possível'],
    failureConsequences: ['Fuga do animal para os bueiros', 'Confusão no mercado municipal'],
    narrativeHooks: ['O camaleão escolheu dormir tranquilamente no ombro de quem o capturou com mais delicadeza.'],
    compatibleObstacles: [
      {
        obstacle: 'incomplete_info',
        detail: 'Ele copia perfeitamente a cor das caixas de legumes e só se entrega quando espirra luz neon.',
        secondaryStat: 'intellect',
      },
      {
        obstacle: 'limited_time',
        detail: 'Os caminhões de carga vão abrir os portões em dez minutos e o animal pode sumir na rodovia.',
        secondaryStat: 'agility',
      },
    ],
  },
  {
    coreId: 'con_oportunista_estaleiro',
    family: 'minor_containment',
    intent: 'light_action',
    cause: 'criminal_action',
    objective: 'prevent',
    antagonismType: 'opportunist',
    tones: ['heroic', 'tense'],
    resolutionStructure: 'controlled_force',
    requiresCombat: true,
    involvesVillain: true,
    category: 'crime',
    tags: ['street_crime'],
    primaryStats: ['combat', 'agility'],
    baseRisk: 'normal',
    maxSlots: 2,
    locationType: 'industrial_facility',
    sectors: [
      { name: 'Estaleiro Pequeno Sul', x: 78, y: 74 },
      { name: 'Pátio de Reciclagem Norte', x: 24, y: 38 },
    ],
    titleBuilder: () => 'Contenção de Oportunista no Pátio de Peças',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um pequeno criminoso usando luvas pneumáticas improvisadas invadiu ${sectorName} para desmontar geradores comunitários de emergência e ameaçou o vigia noturno. ${obstacleDetail} É preciso neutralizá-lo com força controlada sem danificar os geradores ao redor.`,
    secondaryObjectives: ['Proteger o vigia noturno', 'Preservar os geradores intactos'],
    failureConsequences: ['Danos aos geradores de emergência do bairro', 'Fuga do invasor com o equipamento'],
    narrativeHooks: ['O vigia agradeceu por não terem destruído a guarita durante a captura.'],
    compatibleObstacles: [
      {
        obstacle: 'hazardous_environment',
        detail: 'Há tambores de óleo e cabos soltos por todo o pátio; qualquer golpe exagerado causa estrago.',
        secondaryStat: 'agility',
      },
      {
        obstacle: 'panicking_civilians',
        detail: 'Dois funcionários ficaram presos atrás de um contêiner bem na linha de fuga do invasor.',
        secondaryStat: 'vigor',
      },
    ],
  },

  // --------------------------------------------------------------------------
  // 5.10 OCORRÊNCIAS BUROCRÁTICAS E INSTITUCIONAIS (3 estruturas — 0 combate!)
  // --------------------------------------------------------------------------
  {
    coreId: 'bur_evacuacao_engano',
    family: 'bureaucratic_institutional',
    intent: 'everyday',
    cause: 'human_error',
    objective: 'verify',
    antagonismType: 'social_friction',
    tones: ['bureaucratic', 'tense'],
    resolutionStructure: 'coordination',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['crowd_control', 'investigation'],
    primaryStats: ['charisma', 'intellect'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'office',
    sectors: [
      { name: 'Centro Administrativo Sul', x: 52, y: 70 },
      { name: 'Torre Cívica Oeste', x: 28, y: 40 },
    ],
    titleBuilder: () => 'Evacuação Ordenada por Engano',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um alerta de simulado foi disparado como emergência real em ${sectorName}, despejando trezentos trabalhadores e uma creche vizinha na calçada sob sol forte — e ninguém tem autorização oficial para liberar o retorno. ${obstacleDetail} A equipe precisa verificar o prédio, alinhar os protocolos e organizar o retorno seguro.`,
    secondaryObjectives: ['Confirmar que não há ameaça real', 'Acompanhar o retorno das crianças da creche'],
    failureConsequences: ['Tumulto no trânsito ao redor', 'Crise de imagem para os órgãos públicos'],
    narrativeHooks: ['Os funcionários brincaram que a VICA resolveu em dez minutos o que três secretarias discutiriam por horas.'],
    compatibleObstacles: [
      {
        obstacle: 'conflicting_interests',
        detail: 'A defesa civil e a segurança privada do prédio dão ordens opostas pelo megafone.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'incomplete_info',
        detail: 'O sistema de crachás travou em modo de bloqueio e precisa de verificação manual andar por andar.',
        secondaryStat: 'intellect',
      },
    ],
  },
  {
    coreId: 'bur_orgaos_contraditorios',
    family: 'bureaucratic_institutional',
    intent: 'mediation',
    cause: 'negligence',
    objective: 'negotiate',
    antagonismType: 'social_friction',
    tones: ['bureaucratic', 'funny'],
    resolutionStructure: 'planning',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['crowd_control'],
    primaryStats: ['intellect', 'charisma'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'street',
    sectors: [
      { name: 'Avenida dos Ministérios', x: 56, y: 28 },
      { name: 'Ponte de Acesso Leste', x: 78, y: 46 },
    ],
    titleBuilder: () => 'Instruções Contraditórias na Interdição',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Dois órgãos municipais interditaram ruas vizinhas em ${sectorName} ao mesmo tempo sem se comunicar, criando um labirinto onde ambulâncias e moradores ficaram presos num quarteirão sem saída. ${obstacleDetail} Cabe à equipe destravar o impasse burocrático no local e reabrir o corredor de emergência.`,
    secondaryObjectives: ['Liberar passagem imediata para a ambulância', 'Alinhar um plano único entre os fiscais'],
    failureConsequences: ['Atraso em atendimentos de emergência', 'Congestionamento generalizado no distrito'],
    narrativeHooks: ['Os dois chefes de turno saíram finalmente trocando telefone para não repetir o caos na semana seguinte.'],
    compatibleObstacles: [
      {
        obstacle: 'conflicting_interests',
        detail: 'Cada fiscal alega que não pode remover seus cones sem assinatura do supervisor do outro setor.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'limited_time',
        detail: 'Uma ambulância sem rota alternativa acabou de entrar na alça interditada.',
        secondaryStat: 'agility',
      },
    ],
  },
  {
    coreId: 'bur_entrega_endereco_errado',
    family: 'bureaucratic_institutional',
    intent: 'technical_help',
    cause: 'human_error',
    objective: 'recover',
    antagonismType: 'none',
    tones: ['bureaucratic', 'everyday'],
    resolutionStructure: 'coordination',
    requiresCombat: false,
    involvesVillain: false,
    category: 'disaster',
    tags: ['investigation'],
    primaryStats: ['intellect', 'vigor'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'industrial_facility',
    sectors: [
      { name: 'Centro de Distribuição Norte', x: 64, y: 22 },
      { name: 'Depósito Municipal 03', x: 34, y: 66 },
    ],
    titleBuilder: () => 'Gerador de Emergência no Endereço Errado',
    premiseBuilder: ({ sectorName, obstacleDetail }) =>
      `Um erro de dígito entregou o gerador portátil destinado ao abrigo de idosos em ${sectorName} — no meio de centenas de paletes idênticos — enquanto a tempestade prevista para a noite ameaça cortar a luz do abrigo. ${obstacleDetail} Localize a carga, regularize a guia e leve o equipamento ao destino certo.`,
    secondaryObjectives: ['Instalar o gerador antes de anoitecer', 'Evitar penalização burocrática ao motorista'],
    failureConsequences: ['Abrigo sem energia elétrica durante a noite', 'Perda do lote no inventário'],
    narrativeHooks: ['O porteiro do abrigo ficou aliviado e mostrou as fotos da equipe no mural da sala de TV.'],
    compatibleObstacles: [
      {
        obstacle: 'incomplete_info',
        detail: 'O código de barras da etiqueta molhou e é preciso cruzar peso, série e manifesto de carga.',
        secondaryStat: 'intellect',
      },
      {
        obstacle: 'limited_resources',
        detail: 'A empilhadeira do galpão quebrou e o gerador pesa quase meia tonelada.',
        secondaryStat: 'vigor',
      },
    ],
  },

  // --------------------------------------------------------------------------
  // 5.11 CONSEQUÊNCIAS DE MISSÕES ANTERIORES (3 estruturas — exige histórico real!)
  // --------------------------------------------------------------------------
  {
    coreId: 'aft_agradecimento_caotico',
    family: 'mission_aftermath',
    intent: 'mission_consequence',
    cause: 'prior_consequence',
    objective: 'assist',
    antagonismType: 'none',
    tones: ['emotional', 'funny'],
    resolutionStructure: 'coordination',
    requiresCombat: false,
    involvesVillain: false,
    dynamicMode: 'aftermath',
    category: 'disaster',
    tags: ['crowd_control'],
    primaryStats: ['charisma', 'intellect'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'community_center',
    sectors: [
      { name: 'Praça da Associação', x: 48, y: 58 },
      { name: 'Salão Comunitário Leste', x: 68, y: 52 },
    ],
    titleBuilder: () => 'Um Agradecimento Complicado',
    premiseBuilder: ({ sectorName, obstacleDetail, pastCallTitle }) =>
      `Moradores ajudados em "${pastCallTitle ?? 'uma ocorrência recente'}" organizaram uma festa surpresa de agradecimento em ${sectorName}, mas a homenagem atraiu gente demais, bloqueou a saída de garagens e uma tenda improvisada começou a tombar. ${obstacleDetail} Ajude a organizar o evento sem partir o coração dos vizinhos.`,
    secondaryObjectives: ['Garantir que a homenagem termine com segurança', 'Liberar as garagens sem clima ruim'],
    failureConsequences: ['Acidente leve na tenda', 'Constrangimento entre os moradores'],
    narrativeHooks: ['Os moradores guardaram um cartaz assinado por todo o quarteirão para levar à Base VICA.'],
    compatibleObstacles: [
      {
        obstacle: 'discretion_needed',
        detail: 'A organizadora quer manter tudo em clima acolhedor sem parecer que a VICA está dando bronca.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'simultaneous_priorities',
        detail: 'O bolo comunitário chegou ao mesmo tempo que um caminhão de entrega tentando passar na rua.',
        secondaryStat: 'agility',
      },
    ],
  },
  {
    coreId: 'aft_equipamento_danificado',
    family: 'mission_aftermath',
    intent: 'mission_consequence',
    cause: 'prior_consequence',
    objective: 'recover',
    antagonismType: 'malfunction',
    tones: ['everyday', 'investigative'],
    resolutionStructure: 'technical_rescue',
    requiresCombat: false,
    involvesVillain: false,
    dynamicMode: 'aftermath',
    category: 'disaster',
    tags: ['investigation'],
    primaryStats: ['intellect', 'vigor'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'street',
    sectors: [
      { name: 'Perímetro Pós-Ocorrência', x: 38, y: 44 },
      { name: 'Galeria Recuperada', x: 60, y: 66 },
    ],
    titleBuilder: () => 'Resíduo Técnico de Operação Anterior',
    premiseBuilder: ({ sectorName, obstacleDetail, pastCallTitle }) =>
      `Após a passagem da equipe em "${pastCallTitle ?? 'uma operação anterior'}", moradores de ${sectorName} encontraram um módulo de contenção danificado ainda emitindo faíscas num terreno baldio. ${obstacleDetail} Recupere e descarregue o equipamento com cuidado antes que curiosos mexam nele.`,
    secondaryObjectives: ['Recuperar o módulo sem descarga elétrica', 'Esclarecer dúvidas dos moradores próximos'],
    failureConsequences: ['Curto-circuito na rede do quarteirão', 'Reclamação formal sobre protocolo da VICA'],
    narrativeHooks: ['Um adolescente curioso devolveu a tampa do aparelho e perguntou como faz para estagiar na VICA.'],
    compatibleObstacles: [
      {
        obstacle: 'faulty_equipment',
        detail: 'A carcaça rachada pode soltar um pulso estático se for levantada no ângulo errado.',
        secondaryStat: 'intellect',
      },
      {
        obstacle: 'unforeseen_consequence',
        detail: 'Um comerciante local aproveitou a visita para cobrar explicações sobre uma placa amassada da última vez.',
        secondaryStat: 'charisma',
      },
    ],
  },
  {
    coreId: 'aft_nova_pista_testemunha',
    family: 'mission_aftermath',
    intent: 'mission_consequence',
    cause: 'prior_consequence',
    objective: 'investigate',
    antagonismType: 'none',
    tones: ['investigative', 'bittersweet'],
    resolutionStructure: 'investigation',
    requiresCombat: false,
    involvesVillain: false,
    dynamicMode: 'aftermath',
    category: 'crime',
    tags: ['investigation'],
    primaryStats: ['intellect', 'charisma'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'commercial_space',
    sectors: [
      { name: 'Cafeteria da Esquina', x: 42, y: 34 },
      { name: 'Livraria do Centro', x: 66, y: 40 },
    ],
    titleBuilder: () => 'Nova Informação Sobre Caso Recente',
    premiseBuilder: ({ sectorName, obstacleDetail, pastCallTitle }) =>
      `Uma testemunha de "${pastCallTitle ?? 'um chamado recente'}" ligou para a VICA pedindo para encontrar a equipe em ${sectorName} porque encontrou um objeto esquecido e notou um detalhe que ninguém viu na hora. ${obstacleDetail} Escute o relato com cuidado e verifique a pista sem alarmar o bairro.`,
    secondaryObjectives: ['Coletar o depoimento completo', 'Conferir a autenticidade da pista encontrada'],
    failureConsequences: ['Perda de informação valiosa para o arquivo', 'Testemunha perde confiança na agência'],
    narrativeHooks: ['A pista rendeu um ótimo relatório técnico — e a testemunha sentiu que realmente fez diferença.'],
    compatibleObstacles: [
      {
        obstacle: 'uncooperative_witness',
        detail: 'A pessoa está nervosa com medo de retaliação e só quer falar se sentir confiança genuína.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'incomplete_info',
        detail: 'O objeto está danificado e exige análise paciente para extrair números de série ou gravações.',
        secondaryStat: 'intellect',
      },
    ],
  },

  // --------------------------------------------------------------------------
  // 5.12 OCORRÊNCIAS PESSOAIS E REPUTACIONAIS (3 estruturas — rotaciona elenco!)
  // --------------------------------------------------------------------------
  {
    coreId: 'per_video_fora_contexto',
    family: 'personal_reputational',
    intent: 'social_dilemma',
    cause: 'misunderstanding',
    objective: 'negotiate',
    antagonismType: 'social_friction',
    tones: ['everyday', 'bittersweet'],
    resolutionStructure: 'negotiation',
    requiresCombat: false,
    involvesVillain: false,
    dynamicMode: 'personal',
    category: 'crime',
    tags: ['crowd_control'],
    primaryStats: ['charisma', 'intellect'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'commercial_space',
    sectors: [
      { name: 'Praça da Imprensa', x: 54, y: 30 },
      { name: 'Galeria da Rádio Local', x: 34, y: 46 },
    ],
    titleBuilder: ({ heroName }) =>
      heroName ? `Vídeo Fora de Contexto Sobre ${heroName}` : 'Vídeo Fora de Contexto Viraliza',
    premiseBuilder: ({ sectorName, obstacleDetail, heroName }) =>
      `Um clipe cortado de oito segundos viralizou acusando ${heroName ?? 'um integrante da equipe'} de ter ignorado um comerciante durante uma patrulha perto de ${sectorName}, quando na verdade a equipe estava evitando um curto-circuito atrás dele. ${obstacleDetail} Converse com o comerciante e esclareça os fatos com transparência.`,
    secondaryObjectives: ['Apresentar o registro completo sem arrogância', 'Reparar a relação com o bairro'],
    failureConsequences: ['Queda na reputação pública da equipe', 'Tensão emocional para o herói citado'],
    narrativeHooks: ['O comerciante postou uma retratação bem-humorada rindo do próprio susto quando viu o vídeo completo.'],
    compatibleObstacles: [
      {
        obstacle: 'conflicting_interests',
        detail: 'Um blog local sensacionalista já está na porta tentando arrancar uma resposta atravessada.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'incomplete_info',
        detail: 'É preciso recuperar a filmagem da câmera da padaria vizinha para mostrar o ângulo completo.',
        secondaryStat: 'intellect',
      },
    ],
  },
  {
    coreId: 'per_reconhecido_em_publico',
    family: 'personal_reputational',
    intent: 'humor',
    cause: 'coincidence',
    objective: 'guide',
    antagonismType: 'none',
    tones: ['funny', 'everyday'],
    resolutionStructure: 'discretion',
    requiresCombat: false,
    involvesVillain: false,
    dynamicMode: 'personal',
    category: 'disaster',
    tags: ['crowd_control'],
    primaryStats: ['charisma', 'agility'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'entertainment',
    sectors: [
      { name: 'Feira Geek da Estação', x: 64, y: 58 },
      { name: 'Largo do Cinema Antigo', x: 30, y: 38 },
    ],
    titleBuilder: ({ heroName }) =>
      heroName ? `Multidão de Fãs Cerca ${heroName}` : 'Herói Reconhecido no Pior Momento',
    premiseBuilder: ({ sectorName, obstacleDetail, heroName }) =>
      `Uma tarefa simples de verificação de sensores perto de ${sectorName} travou completamente depois que fãs reconheceram ${heroName ?? 'um herói da base'} — formando fila de fotos que bloqueou a calçada e atrasou o trabalho. ${obstacleDetail} Lidar com o carinho do público sem ser grosseiro e ainda concluir a inspeção.`,
    secondaryObjectives: ['Concluir a verificação técnica', 'Manter o carisma com os fãs sem causar tumulto'],
    failureConsequences: ['Atraso na inspeção de segurança', 'Fofoca sobre "herói estrelinha" nas redes'],
    narrativeHooks: ['Uma criança fez um desenho rápido da equipe que acabou colado na geladeira da Base VICA.'],
    compatibleObstacles: [
      {
        obstacle: 'panicking_civilians',
        detail: 'Um fã fantasiado parecido foi confundido com o herói real e começou a dar autógrafos errados.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'limited_time',
        detail: 'O sensor precisa ser calibrado antes que a feira ligue os refletores principais.',
        secondaryStat: 'agility',
      },
    ],
  },
  {
    coreId: 'per_pedido_escola_local',
    family: 'personal_reputational',
    intent: 'community_service',
    cause: 'help_request',
    objective: 'assist',
    antagonismType: 'none',
    tones: ['inspiring', 'emotional'],
    resolutionStructure: 'teamwork',
    requiresCombat: false,
    involvesVillain: false,
    dynamicMode: 'personal',
    category: 'disaster',
    tags: ['crowd_control'],
    primaryStats: ['charisma', 'intellect'],
    baseRisk: 'low',
    maxSlots: 2,
    locationType: 'school',
    sectors: [
      { name: 'Ginásio Escolar Nova Geração', x: 46, y: 26 },
      { name: 'Centro Juvenil Esperança', x: 74, y: 68 },
    ],
    titleBuilder: ({ heroName }) =>
      heroName ? `Convite Especial Para ${heroName}` : 'Conversa com Jovens Recém-Despertos',
    premiseBuilder: ({ sectorName, obstacleDetail, heroName }) =>
      `A direção de ${sectorName} pediu especificamente a presença de ${heroName ?? 'um agente da VICA'} para conversar com adolescentes assustados com a presença de super-humanos no bairro após um susto recente. ${obstacleDetail} A missão é acolher, responder dúvidas difíceis e mostrar humanidade.`,
    secondaryObjectives: ['Acalmar um aluno que se sente intimidado por heróis', 'Evitar promessas que a VICA não possa cumprir'],
    failureConsequences: ['Aumento do medo local contra meta-humanos', 'Reunião encerrada em tensão'],
    narrativeHooks: ['O aluno mais quieto da sala saiu sorrindo depois de ouvir a história honesta da equipe.'],
    compatibleObstacles: [
      {
        obstacle: 'uncooperative_witness',
        detail: 'Um pai preocupado interrompe a conversa com perguntas duras sobre responsabilidade e danos colaterais.',
        secondaryStat: 'charisma',
      },
      {
        obstacle: 'unforeseen_consequence',
        detail: 'O projetor da escola queimou bem na hora e o grupo precisa improvisar uma dinâmica ao vivo.',
        secondaryStat: 'intellect',
      },
    ],
  },
];

// ============================================================================
// MOTOR DE PONTUAÇÃO SEMÂNTICA, ANTI-REPETIÇÃO E DISTRIBUIÇÃO (SEÇÕES 7 & 13)
// ============================================================================

interface CandidateMission {
  blueprint: CausalMissionBlueprint;
  obstacle: ObstacleTwist;
  sector: { name: string; x: number; y: number };
  featuredHero?: AgentState;
  sourceReport?: MissionReport;
  semanticSignature: string;
  score: number;
}

function buildSemanticSignature(
  family: TrivialMissionFamily,
  cause: TrivialMissionCause,
  objective: TrivialMissionObjective,
  resolutionStructure: TrivialResolutionStructure,
  antagonismType: TrivialAntagonismType,
): string {
  return `${family}|${cause}|${objective}|${resolutionStructure}|${antagonismType}`;
}

function computeSemanticSimilarity(
  bp: CausalMissionBlueprint,
  obstacle: ObstacleTwist,
  rec: MissionDiversityRecord,
): number {
  let sim = 0;
  if (bp.coreId === rec.coreId) sim += 1.0;
  if (bp.family === rec.family) sim += 0.35;
  if (bp.cause === rec.cause) sim += 0.2;
  if (bp.objective === rec.objective) sim += 0.25;
  if (bp.resolutionStructure === rec.resolutionStructure) sim += 0.25;
  if (bp.antagonismType === rec.antagonismType && bp.antagonismType !== 'none') sim += 0.15;
  if (obstacle.obstacle === rec.obstacle) sim += 0.12;
  return sim;
}

function pickUnderfeaturedHero(
  agents: readonly AgentState[] | undefined,
  memory: MissionDiversityMemory,
  randomFn: RandomFn,
): AgentState | undefined {
  if (!agents || agents.length === 0) return undefined;
  const counts = memory.repertoireCounts.featuredHeroIds;
  const scored = agents.map((ag) => ({
    ag,
    used: counts[ag.id] ?? 0,
    tie: randomFn(),
  }));
  scored.sort((a, b) => (a.used !== b.used ? a.used - b.used : a.tie - b.tie));
  return scored[0]?.ag;
}

function pickEligibleAftermathReport(
  reports: readonly MissionReport[] | undefined,
  memory: MissionDiversityMemory,
): MissionReport | undefined {
  if (!reports || reports.length === 0) return undefined;
  const recentSourceTitles = new Set(
    memory.recentHistory.slice(0, 8).map((h) => h.title),
  );
  // Prioriza relatórios reais resolvidos ou falhos que não sejam missed genérico
  return reports.find(
    (r) =>
      (r.outcome === 'resolved' || r.outcome === 'failed') &&
      !r.callId.startsWith('boss_') &&
      !recentSourceTitles.has(r.callTitle),
  );
}

/**
 * Avalia uma candidata usando os 8 critérios (0–5) da Seção 13 da especificação +
 * penalidades de repetição semântica + balanceamento de distribuição (Seção 7.4).
 */
function evaluateCandidate(
  bp: CausalMissionBlueprint,
  obstacle: ObstacleTwist,
  sector: { name: string; x: number; y: number },
  memory: MissionDiversityMemory,
  shiftNumber: number,
  featuredHero?: AgentState,
  sourceReport?: MissionReport,
): CandidateMission {
  const recentWindow = memory.recentHistory.slice(0, RECENT_WINDOW_SIZE);
  const veryRecent = memory.recentHistory.slice(0, 6);
  const total = Math.max(1, memory.totalGenerated);

  const familyCount = memory.repertoireCounts.families[bp.family] ?? 0;
  const causeCount = memory.repertoireCounts.causes[bp.cause] ?? 0;
  const objCount = memory.repertoireCounts.objectives[bp.objective] ?? 0;
  const resCount = memory.repertoireCounts.resolutionStructures[bp.resolutionStructure] ?? 0;
  const coreCount = memory.repertoireCounts.coreIds[bp.coreId] ?? 0;

  // 1) Originalidade da premissa (0..5)
  const originality = clamp(5 - coreCount * 2.2, 0.5, 5);

  // 2) Diferença semântica das missões recentes (0..5)
  let maxSimRecent = 0;
  let sameFamilyVeryRecent = 0;
  for (let i = 0; i < recentWindow.length; i++) {
    const rec = recentWindow[i];
    const recencyWeight = 1 - i / (RECENT_WINDOW_SIZE + 2);
    const sim = computeSemanticSimilarity(bp, obstacle, rec) * recencyWeight;
    if (sim > maxSimRecent) maxSimRecent = sim;
    if (i < 6 && rec.family === bp.family) sameFamilyVeryRecent += 1;
  }
  const differenceFromRecent = clamp(5 - maxSimRecent * 4.2 - sameFamilyVeryRecent * 1.4, 0, 5);

  // 3) Clareza do objetivo & 4) Coerência causal (estruturalmente garantidos nos blueprints: 4..5)
  const objectiveClarity = 4.5;
  const causalCoherence = bp.dynamicMode === 'aftermath' && !sourceReport ? 0 : 4.8;

  // 5) Potencial de interação com personagens (0..5)
  const heroInteraction =
    bp.dynamicMode === 'personal' && featuredHero
      ? 4.8
      : bp.dynamicMode === 'aftermath' && sourceReport
        ? 4.7
        : obstacle.complicationTitle
          ? 4.3
          : 3.6;

  // 6) Viabilidade mecânica + 7) Adequação à escala trivial (0..5)
  const mechanicalFeasibility = 4.5;
  const trivialScaleFit = bp.baseRisk === 'low' ? 4.8 : 4.2;

  // 8) Variedade de abordagem & sub-representação no repertório (0..5)
  const expectedShare = 1 / 12;
  const familyShare = familyCount / total;
  const underrepresentedBonus = familyCount === 0 ? 3.2 : familyShare < expectedShare ? 1.8 : 0;
  const approachVariety = clamp(
    4.6 - (causeCount / total) * 3 - (objCount / total) * 3 - (resCount / total) * 3,
    0.8,
    5,
  );

  // Regras de distribuição (Seção 7.4):
  // Combate e vilões NÃO podem dominar a janela recente!
  const recentCombatRatio =
    recentWindow.length > 0
      ? recentWindow.filter((r) => r.requiresCombat).length / recentWindow.length
      : 0;
  const recentVillainRatio =
    recentWindow.length > 0
      ? recentWindow.filter((r) => r.involvesVillain).length / recentWindow.length
      : 0;

  let distributionAdjust = 0;
  if (bp.requiresCombat && recentCombatRatio >= 0.25) distributionAdjust -= 4.5;
  if (bp.involvesVillain && recentVillainRatio >= 0.2) distributionAdjust -= 4.5;
  if (!bp.requiresCombat && !bp.involvesVillain) distributionAdjust += 0.9;

  // Evitar repetir o mesmo coreId na janela muito recente (6 missões)
  const coreInVeryRecent = veryRecent.some((r) => r.coreId === bp.coreId);
  const coreInRecent = recentWindow.some((r) => r.coreId === bp.coreId);
  const repeatPenalty = coreInVeryRecent ? 12 : coreInRecent ? 4.5 : 0;

  // Pequeno bônus de cadência para usar aftermath/personal sem exagerar (no máximo 1 a cada ~5)
  const recentAftermath = veryRecent.filter((r) => r.family === 'mission_aftermath').length;
  const recentPersonal = veryRecent.filter((r) => r.family === 'personal_reputational').length;
  let dynamicPenalty = 0;
  if (bp.family === 'mission_aftermath' && recentAftermath >= 1) dynamicPenalty += 5;
  if (bp.family === 'personal_reputational' && recentPersonal >= 1) dynamicPenalty += 4;

  // Evitar turnos iniciais saturados de risco alto
  const earlyBonus = shiftNumber <= 3 && bp.baseRisk === 'low' ? 0.6 : 0;

  const totalScore =
    originality +
    differenceFromRecent * 1.45 +
    objectiveClarity +
    causalCoherence +
    heroInteraction +
    mechanicalFeasibility +
    trivialScaleFit +
    approachVariety +
    underrepresentedBonus +
    distributionAdjust +
    earlyBonus -
    repeatPenalty -
    dynamicPenalty;

  return {
    blueprint: bp,
    obstacle,
    sector,
    featuredHero,
    sourceReport,
    semanticSignature: buildSemanticSignature(
      bp.family,
      bp.cause,
      bp.objective,
      bp.resolutionStructure,
      bp.antagonismType,
    ),
    score: totalScore,
  };
}

function buildComplicationFromTwist(
  callId: string,
  twist: ObstacleTwist,
  primaryBase: number,
): ComplicationDefinition | undefined {
  if (
    !twist.complicationTitle ||
    !twist.complicationPrompt ||
    !twist.optionALabel ||
    !twist.optionAStat ||
    !twist.optionBLabel ||
    !twist.optionBStat
  ) {
    return undefined;
  }
  const threshold = clamp(primaryBase + 1, 3, 14);
  return {
    id: `comp_${callId}`,
    title: twist.complicationTitle,
    description: twist.complicationPrompt,
    triggerAtProgress: 0.55,
    options: [
      {
        id: `opt_${callId}_a`,
        label: `${twist.optionALabel} (${statLabel(twist.optionAStat)} ≥ ${threshold})`,
        description: twist.optionADesc ?? '',
        requiredStat: twist.optionAStat,
        threshold,
        onPassChanceDelta: 0.15,
        onFailChanceDelta: -0.09,
        passSummary: twist.optionAPass ?? 'Abordagem bem-sucedida (+15% chance).',
        failSummary: twist.optionAFail ?? 'A abordagem encontrou resistência (-9% chance).',
      },
      {
        id: `opt_${callId}_b`,
        label: `${twist.optionBLabel} (${statLabel(twist.optionBStat)} ≥ ${threshold})`,
        description: twist.optionBDesc ?? '',
        requiredStat: twist.optionBStat,
        threshold,
        onPassChanceDelta: 0.14,
        onFailChanceDelta: -0.09,
        passSummary: twist.optionBPass ?? 'Solução alternativa eficiente (+14% chance).',
        failSummary: twist.optionBFail ?? 'O obstáculo atrasou a equipe (-9% chance).',
      },
    ],
  };
}

function statLabel(stat: StatKey): string {
  switch (stat) {
    case 'combat':
      return 'Combate';
    case 'vigor':
      return 'Vigor';
    case 'agility':
      return 'Agilidade';
    case 'charisma':
      return 'Carisma';
    case 'intellect':
      return 'Intelecto';
  }
}

/**
 * Pipeline completo (Etapas A -> E / Seção 13):
 * Gera ocorrências triviais estruturalmente variadas, coerentes e balanceadas
 * usando Memória de Diversidade, comparação semântica e validação determinística.
 */
export function generateTrivialMissionsBatch(
  shiftNumber: number,
  count: number,
  existingIds: Set<string>,
  randomFn: RandomFn = Math.random,
  context: TrivialGenerationContext = {},
): TrivialGenerationBatchResult {
  let memory = cloneMemory(context.memory);
  if (count <= 0) {
    return { calls: [], nextMemory: memory };
  }

  const results: CallDefinition[] = [];
  const maxCap = GAME_CONFIG.stats.max;

  // Escala determinística de dificuldade calibrada para o turno atual
  // (e viável para a equipe disponível!)
  const primaryBase =
    shiftNumber <= 2
      ? 2 + Math.floor(shiftNumber * 0.5)
      : shiftNumber <= 5
        ? 4 + Math.floor((shiftNumber - 2) * 0.75)
        : shiftNumber <= 9
          ? 6 + Math.floor((shiftNumber - 5) * 0.85)
          : 10 + Math.floor((shiftNumber - 9) * 0.7);

  for (let i = 0; i < count; i++) {
    const aftermathReport = pickEligibleAftermathReport(context.recentReports, memory);
    const eligibleBlueprints = CAUSAL_BLUEPRINTS.filter((bp) => {
      if (bp.dynamicMode === 'aftermath' && !aftermathReport) return false;
      if (bp.dynamicMode === 'personal' && (!context.agents || context.agents.length === 0)) {
        return false;
      }
      return true;
    });

    // Gerar 5 candidatas de famílias preferencialmente distintas e pontuá-las!
    const pool = [...eligibleBlueprints];
    for (let k = pool.length - 1; k > 0; k--) {
      const j = Math.floor(randomFn() * (k + 1));
      const tmp = pool[k];
      pool[k] = pool[j];
      pool[j] = tmp;
    }

    // Priorizar na seleção de candidatas famílias sub-representadas + variedade
    const rankedPool = pool.sort((a, b) => {
      const fa = memory.repertoireCounts.families[a.family] ?? 0;
      const fb = memory.repertoireCounts.families[b.family] ?? 0;
      if (fa !== fb) return fa - fb;
      return randomFn() - 0.5;
    });

    const candidateSet: CausalMissionBlueprint[] = [];
    const seenFamiliesInBatch = new Set<TrivialMissionFamily>();
    for (const bp of rankedPool) {
      if (candidateSet.length >= 6) break;
      if (!seenFamiliesInBatch.has(bp.family) || candidateSet.length >= 4) {
        candidateSet.push(bp);
        seenFamiliesInBatch.add(bp.family);
      }
    }

    const evaluated: CandidateMission[] = candidateSet.map((bp) => {
      const obstacle =
        bp.compatibleObstacles[Math.floor(randomFn() * bp.compatibleObstacles.length)] ??
        bp.compatibleObstacles[0];
      const sector = bp.sectors[Math.floor(randomFn() * bp.sectors.length)] ?? bp.sectors[0];
      const featuredHero =
        bp.dynamicMode === 'personal'
          ? pickUnderfeaturedHero(context.agents, memory, randomFn)
          : undefined;
      const sourceReport = bp.dynamicMode === 'aftermath' ? aftermathReport : undefined;
      return evaluateCandidate(
        bp,
        obstacle,
        sector,
        memory,
        shiftNumber,
        featuredHero,
        sourceReport,
      );
    });

    evaluated.sort((a, b) => b.score - a.score);
    const chosen = evaluated[0];
    if (!chosen) break;

    const { blueprint: bp, obstacle, sector, featuredHero, sourceReport } = chosen;
    const seqNum = memory.totalGenerated + 1;
    let id = `trv_${bp.coreId}_t${shiftNumber}_${seqNum}`;
    while (existingIds.has(id)) {
      id = `${id}_${Math.floor(randomFn() * 1000)}`;
    }
    existingIds.add(id);

    // Requisitos determinísticos coerentes com a estrutura de resolução
    // Missões SEM COMBATE mantêm `combat: 0` (em turnos baixos/médios) ou mínimo absoluto!
    const jitter = randomFn() > 0.55 ? 1 : 0;
    const baselineOther = shiftNumber <= 4 ? 0 : 1;
    const reqs: StatVector = {
      combat: bp.requiresCombat ? 1 : 0,
      vigor: baselineOther,
      agility: baselineOther,
      charisma: baselineOther,
      intellect: baselineOther,
    };

    const [p1, p2] = bp.primaryStats;
    reqs[p1] = clamp(primaryBase + jitter, 2, maxCap);
    reqs[p2] = clamp(Math.max(2, primaryBase - 1 + (jitter === 0 ? 1 : 0)), 2, maxCap);
    if (obstacle.secondaryStat !== p1 && obstacle.secondaryStat !== p2) {
      reqs[obstacle.secondaryStat] = clamp(Math.max(1, Math.round(primaryBase * 0.55)), 1, maxCap);
    }
    if (!bp.requiresCombat) {
      reqs.combat = 0;
    }

    // Validar viabilidade contra a equipe atual (se disponível): não criar requisitos impossíveis!
    if (context.agents && context.agents.length > 0) {
      const slotCap = Math.min(bp.maxSlots, context.agents.length);
      const statKeys: StatKey[] = ['combat', 'vigor', 'agility', 'charisma', 'intellect'];
      for (const key of statKeys) {
        if (reqs[key] <= 0) continue;
        const topSum = [...context.agents]
          .map((a) => a.stats[key])
          .sort((x, y) => y - x)
          .slice(0, slotCap)
          .reduce((acc, v) => acc + v, 0);
        // Permitir desafio saudável (até +2 acima da soma base para estimular sinergia/evolução), mas nunca impossível
        const maxReasonable = Math.max(2, topSum + 2);
        reqs[key] = Math.min(reqs[key], maxReasonable);
      }
    }

    const risk: RiskLevel =
      shiftNumber <= 3
        ? bp.baseRisk === 'high'
          ? 'normal'
          : bp.baseRisk
        : shiftNumber >= 12 && bp.baseRisk === 'low'
          ? 'normal'
          : bp.baseRisk;

    const baseCredits = Math.round(
      115 + shiftNumber * 25 + (risk === 'high' ? 45 : risk === 'normal' ? 18 : 0),
    );
    const baseXp = Math.round(62 + shiftNumber * 9 + (risk === 'high' ? 14 : 0));

    const title = bp.titleBuilder({
      sectorName: sector.name,
      heroName: featuredHero?.codename,
      pastCallTitle: sourceReport?.callTitle,
    });
    const description = bp.premiseBuilder({
      sectorName: sector.name,
      obstacleDetail: obstacle.detail,
      heroName: featuredHero?.codename,
      pastCallTitle: sourceReport?.callTitle,
    });

    const meta: TrivialMissionMetadata = {
      coreId: bp.coreId,
      family: bp.family,
      intent: bp.intent,
      cause: bp.cause,
      objective: bp.objective,
      obstacle: obstacle.obstacle,
      tones: [...bp.tones],
      resolutionStructure: bp.resolutionStructure,
      antagonismType: bp.antagonismType,
      requiresCombat: bp.requiresCombat,
      involvesVillain: bp.involvesVillain,
      featuredHeroId: featuredHero?.id,
      sourceReportId: sourceReport?.id,
      semanticSignature: chosen.semanticSignature,
      secondaryObjectives: [...bp.secondaryObjectives],
      failureConsequences: [...bp.failureConsequences],
      narrativeHooks: [...bp.narrativeHooks],
    };

    const complication = buildComplicationFromTwist(id, obstacle, primaryBase);
    const hookNote = bp.narrativeHooks[0];

    const callDef: CallDefinition = {
      id,
      code: `TRV-${String(shiftNumber).padStart(2, '0')}${String.fromCharCode(65 + (i % 26))}`,
      title,
      description,
      category: bp.category,
      tags: [...bp.tags],
      sector: {
        name: sector.name,
        x: clamp(sector.x + Math.round((randomFn() - 0.5) * 6), 12, 88),
        y: clamp(sector.y + Math.round((randomFn() - 0.5) * 6), 16, 84),
      },
      requirements: reqs,
      maxSlots: shiftNumber >= 9 ? Math.max(bp.maxSlots, 3) : bp.maxSlots,
      deadlineSec: shiftNumber <= 3 ? 135 : 145,
      travelSec: 8 + Math.min(4, Math.floor(shiftNumber / 4)),
      workSec: 12 + Math.min(7, Math.floor(shiftNumber / 3)),
      risk,
      rewards: {
        credits: baseCredits,
        xp: baseXp,
        reputation: risk === 'high' ? 11 : risk === 'normal' ? 8 : 7,
      },
      complication,
      foreshadowNote: hookNote,
      difficultyTier: shiftNumber <= 3 ? 1 : shiftNumber <= 7 ? 2 : shiftNumber <= 12 ? 3 : 4,
      campaignFocus: 'any',
      isProcedural: true,
      trivialMeta: meta,
      spawnAtSec: 0,
    };

    results.push(callDef);
    memory = recordMissionInDiversityMemory(memory, {
      missionId: id,
      coreId: bp.coreId,
      title,
      family: bp.family,
      intent: bp.intent,
      cause: bp.cause,
      objective: bp.objective,
      locationType: bp.locationType,
      obstacle: obstacle.obstacle,
      antagonismType: bp.antagonismType,
      tones: [...bp.tones],
      resolutionStructure: bp.resolutionStructure,
      requiresCombat: bp.requiresCombat,
      involvesVillain: bp.involvesVillain,
      featuredHeroId: featuredHero?.id,
      semanticSignature: chosen.semanticSignature,
      shiftNumber,
    });
  }

  return { calls: results, nextMemory: memory };
}
