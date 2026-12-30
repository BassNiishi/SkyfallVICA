import { clamp } from '../game/calculations/AgentStatsService';
import type {
  CampaignBossSlot,
  CampaignModeId,
  StatVector,
} from '../game/models/types';
import type { RandomFn } from '../game/systems/ProbabilityResolver';

export interface BossSkillDefinition {
  id: string;
  name: string;
  description: string;
  cadenceTurns: number;
  damageMultiplier: number;
  isAoe?: boolean;
  stunChance?: number;
  specialEffect?:
    | 'suppress_heroes'
    | 'adrenaline_rage'
    | 'mind_charm'
    | 'burn_aoe'
    | 'gravity_crush'
    | 'predator_tail'
    | 'web_snare';
}

export type BossIconType =
  | 'bolt'
  | 'flame'
  | 'shuriken'
  | 'gravity'
  | 'claw'
  | 'spider'
  | 'bomb'
  | 'gamepad'
  | 'biohazard'
  | 'crosshair'
  | 'snowflake'
  | 'sword'
  | 'circuit'
  | 'bat'
  | 'badge';

export interface BossDefinition {
  id: string;
  order: number;
  name: string;
  codename: string;
  title: string;
  locationName: string;
  transportName: string;
  description: string;
  maxParticipants: number;
  /** Ícone vetorial exibido no card do Chefão (ex.: 'flame' = labareda para Diabo e Labareda) */
  iconType: BossIconType;
  /** Faixa de dificuldade natural do vilão (1 = inicial, 2 = médio, 3 = avançado, 4 = endgame) */
  difficultyTier: 1 | 2 | 3 | 4;
  /** Turno natural de referência para escalonamento de atributos */
  baseShift: number;
  /** Turno mínimo para aparecer em campanhas aleatórias (ex.: Aranha Gigante só após Turno 6!) */
  minRandomShift?: number;
  /** Se definido, este boss só aparece nessa campanha (ex.: Yuriko só na Skyfall) */
  exclusiveToCampaign?: CampaignModeId;
  /** ID de herói desbloqueado para recrutamento após derrotar este boss */
  unlocksHeroId?: string;
  /** Missão de foreshadowing associada (se houver) */
  foreshadowCallId: string;
  foreshadowCallLabel: string;
  /** Campos dinâmicos preenchidos por slot de campanha */
  unlockAtShift: number;
  prerequisiteBossId: string | null;
  maxHp: number;
  stats: StatVector;
  tags: string[];
  accentColor: string;
  secondaryColor: string;
  initials: string;
  code: string;
  /** Caminho opcional para o banner oficial do Chefão (ex.: '/art/bosses/jake.jpg', ~720x300) */
  bannerPath?: string;
  /** Ponto vertical de foco (0-100%) para o enquadramento responsivo do banner */
  bannerFocusY?: number;
  rewards: {
    credits: number;
    xp: number;
    reputation: number;
  };
  skills: BossSkillDefinition[];
}

export const ALL_VICA_BOSSES: readonly BossDefinition[] = [
  // =========================================================================
  // CHEFÕES SKYFALL (Jake -> Labareda -> Marshall Rossi -> Reaver -> Yuriko -> Aranha Gigante)
  // =========================================================================
  {
    id: 'boss_jake',
    order: 1,
    name: 'Jake',
    codename: 'Voltage',
    title: 'Mutante Eletrocinético',
    locationName: 'Ruas das Províncias Unidas',
    transportName: 'Aeronave Skyfall',
    description:
      'Jake é um mutante que despertou poderes de manipulação de eletricidade e está aterrorizando as ruas das Províncias Unidas. Rápido, causa alto dano elétrico e aplica Stun (Atordoamento).',
    maxParticipants: 5,
    iconType: 'bolt',
    difficultyTier: 1,
    baseShift: 3,
    minRandomShift: 3,
    foreshadowCallId: 'call_m002',
    foreshadowCallLabel: 'M-002 (Apagão Seletivo)',
    unlockAtShift: 3,
    prerequisiteBossId: null,
    maxHp: 560,
    stats: { combat: 7, vigor: 5, agility: 8, charisma: 3, intellect: 5 },
    tags: ['superhuman_threat', 'boss'],
    /** Cor Grená conforme solicitado */
    accentColor: '#8b1e3f',
    secondaryColor: '#4c0519',
    initials: 'JK',
    code: 'BOSS-01',
    bannerPath: '/art/bosses/jake.jpg',
    bannerFocusY: 26,
    rewards: { credits: 580, xp: 210, reputation: 18 },
    skills: [
      {
        id: 'jake_descarga',
        name: 'Descarga Relâmpago',
        description: 'Golpe elétrico ultrarrápido contra um único herói.',
        cadenceTurns: 1,
        damageMultiplier: 1.0,
        stunChance: 0.14,
      },
      {
        id: 'jake_arco_voltaico',
        name: 'Arco Voltaico Grená',
        description: 'Raio concentrado de alto dano com alta chance de aplicar Stun (1 turno).',
        cadenceTurns: 2,
        damageMultiplier: 1.35,
        stunChance: 0.72,
      },
      {
        id: 'jake_sobrecarga',
        name: 'Tempestade Urbana',
        description:
          'Descarga elétrica em área pelas ruas das Províncias Unidas atingindo todo o esquadrão com chance de Stun.',
        cadenceTurns: 4,
        damageMultiplier: 0.78,
        isAoe: true,
        stunChance: 0.35,
      },
    ],
  },
  {
    id: 'boss_labareda',
    order: 2,
    name: 'Blaze',
    codename: 'Chama Viva',
    title: 'Pirocinética Incendiária',
    locationName: 'Terraço de um Prédio Comercial — Províncias Unidas',
    transportName: 'Aeronave Skyfall',
    description:
      'Meta-humana envolta em chamas constantes que transforma quarteirões inteiros em fornalhas vivas. Dano contínuo em área e explosões térmicas crescentes. (Quem conhece seu verdadeiro rosto guarda segredo profundo...)',
    maxParticipants: 5,
    iconType: 'flame',
    difficultyTier: 2,
    baseShift: 6,
    minRandomShift: 3,
    foreshadowCallId: 'call_sky_labareda',
    foreshadowCallLabel: 'SKY-06 (Incêndio de Temperatura Anômala)',
    unlockAtShift: 6,
    prerequisiteBossId: 'boss_jake',
    maxHp: 660,
    stats: { combat: 7, vigor: 6, agility: 7, charisma: 4, intellect: 5 },
    tags: ['superhuman_threat', 'boss'],
    accentColor: '#f97316',
    secondaryColor: '#7c2d12',
    initials: 'BZ',
    code: 'BOSS-02',
    bannerPath: '/art/bosses/blaze.jpg',
    bannerFocusY: 24,
    rewards: { credits: 680, xp: 250, reputation: 20 },
    skills: [
      {
        id: 'labareda_lanca_chamas',
        name: 'Lança Incandescente',
        description: 'Jato de fogo concentrado que derrete armaduras.',
        cadenceTurns: 1,
        damageMultiplier: 1.06,
      },
      {
        id: 'labareda_onda_calor',
        name: 'Onda Piroclástica (AoE)',
        description: 'Explosão de fogo em área que queima toda a equipe.',
        cadenceTurns: 3,
        damageMultiplier: 0.88,
        isAoe: true,
        specialEffect: 'burn_aoe',
      },
      {
        id: 'labareda_supernova',
        name: 'Coluna Solar',
        description: 'Pilar de fogo massivo capaz de atordoar pelo calor extremo.',
        cadenceTurns: 4,
        damageMultiplier: 1.46,
        stunChance: 0.45,
      },
    ],
  },
  {
    id: 'boss_marshall',
    order: 3,
    name: 'Marshall Rossi',
    codename: 'Gravidade Esmagadora',
    title: 'Pai do Touchdown • Manipulador Gravitacional',
    locationName: 'Subsolo do Colégio St. Bernard — Millewood (Províncias Unidas)',
    transportName: 'Aeronave Skyfall',
    description:
      'O imponente pai de Nick "Touchdown" Rossi, escondido em um laboratório clandestino sob o Colégio St. Bernard em Millewood, onde tenta curar a doença terminal de Trinity (mãe de Nick) a qualquer custo. Impõe pressão gravitacional brutal sobre todos os invasores.',
    maxParticipants: 5,
    iconType: 'gravity',
    difficultyTier: 3,
    baseShift: 9,
    minRandomShift: 6,
    foreshadowCallId: 'call_sky_marshall',
    foreshadowCallLabel: 'SKY-09 (Anomalia Gravitacional no Estádio)',
    unlockAtShift: 9,
    prerequisiteBossId: 'boss_labareda',
    maxHp: 780,
    stats: { combat: 8, vigor: 8, agility: 6, charisma: 7, intellect: 7 },
    tags: ['superhuman_threat', 'boss'],
    accentColor: '#6366f1',
    secondaryColor: '#1e1b4b',
    initials: 'MR',
    code: 'BOSS-03',
    bannerPath: '/art/bosses/marshall.jpg',
    bannerFocusY: 38,
    rewards: { credits: 780, xp: 290, reputation: 23 },
    skills: [
      {
        id: 'marshall_soco_pesado',
        name: 'Impacto de Alta Gravidade',
        description: 'Golpe potencializado por massa gravitacional.',
        cadenceTurns: 1,
        damageMultiplier: 1.1,
      },
      {
        id: 'marshall_pressao',
        name: 'Pressão Gravitacional 5G (AoE)',
        description:
          'Impõe peso esmagador em toda a equipe, causando dano, atrasando a iniciativa ATB e podendo imobilizar (Stun).',
        cadenceTurns: 2,
        damageMultiplier: 0.85,
        isAoe: true,
        stunChance: 0.32,
        specialEffect: 'gravity_crush',
      },
      {
        id: 'marshall_colapso',
        name: 'Esmagamento Orbital',
        description: 'Concentra força gravitacional extrema em um único alvo.',
        cadenceTurns: 4,
        damageMultiplier: 1.54,
        stunChance: 0.65,
      },
    ],
  },
  {
    id: 'boss_reaver',
    order: 4,
    name: 'Reaver',
    codename: 'Predador Alienígena',
    title: 'Assimilador de DNA • Fera Selvagem',
    locationName: 'Reserva Biológica, França — União Europeia',
    transportName: 'Aeronave Skyfall',
    description:
      'Alienígena predador que evolui consumindo formas de vida e agregando seu DNA. Como boss age como um animal selvagem com carapaça ultra-resistente e cauda controlável com lâmina. Derrotá-lo desperta sua consciência ingênua e libera Reaver para recrutamento!',
    maxParticipants: 5,
    iconType: 'claw',
    difficultyTier: 3,
    baseShift: 12,
    minRandomShift: 9,
    unlocksHeroId: 'agent_reaver',
    foreshadowCallId: 'call_sky_reaver',
    foreshadowCallLabel: 'SKY-12 (Predador Não-Identificado)',
    unlockAtShift: 12,
    prerequisiteBossId: 'boss_marshall',
    maxHp: 900,
    stats: { combat: 9, vigor: 9, agility: 8, charisma: 1, intellect: 3 },
    tags: ['superhuman_threat', 'boss'],
    accentColor: '#e11d48',
    secondaryColor: '#064e3b',
    initials: 'RV',
    code: 'BOSS-04',
    bannerPath: '/art/bosses/reaver.jpg',
    bannerFocusY: 30,
    rewards: { credits: 900, xp: 330, reputation: 26 },
    skills: [
      {
        id: 'reaver_garras',
        name: 'Dilaceração Predatória',
        description: 'Ataque selvagem impulsionado por instintos de caçador.',
        cadenceTurns: 1,
        damageMultiplier: 1.14,
      },
      {
        id: 'reaver_cauda_boss',
        name: 'Lâmina da Cauda de Carapaça',
        description: 'Golpe perfurante letal da cauda articulada com bônus de ferocidade.',
        cadenceTurns: 2,
        damageMultiplier: 1.5,
        stunChance: 0.35,
        specialEffect: 'predator_tail',
      },
      {
        id: 'reaver_frenesi_dna',
        name: 'Frenesi da Carapaça (AoE)',
        description: 'Investida bestial giratória que varre toda a formação.',
        cadenceTurns: 4,
        damageMultiplier: 0.92,
        isAoe: true,
        specialEffect: 'adrenaline_rage',
      },
    ],
  },
  {
    id: 'boss_yuriko',
    order: 5,
    name: 'Yuriko Murakami',
    codename: 'Yatagarasu',
    title: 'Infiltradora Anti-Super (Exclusivo Skyfall)',
    locationName: 'Distrito Portuário Noturno — Províncias Unidas',
    transportName: 'Aeronave Skyfall',
    description:
      'Ninja fria e calculista operando contra metas da VICA com lâminas banhadas em composto anti-super. Derrotá-la nesta campanha conquista seu respeito e libera Yatagarasu para recrutamento!',
    maxParticipants: 4,
    iconType: 'shuriken',
    difficultyTier: 4,
    baseShift: 15,
    exclusiveToCampaign: 'skyfall',
    unlocksHeroId: 'agent_yuriko',
    foreshadowCallId: 'call_sky_yuriko',
    foreshadowCallLabel: 'SKY-15 (Rastro do Composto Anti-Super)',
    unlockAtShift: 15,
    prerequisiteBossId: 'boss_reaver',
    maxHp: 780,
    stats: { combat: 9, vigor: 7, agility: 9, charisma: 3, intellect: 7 },
    tags: ['superhuman_threat', 'boss'],
    accentColor: '#22c55e',
    secondaryColor: '#1e1b4b',
    initials: 'YM',
    code: 'BOSS-05',
    bannerPath: '/art/bosses/yuriko.jpg',
    bannerFocusY: 20,
    rewards: { credits: 1050, xp: 380, reputation: 30 },
    skills: [
      {
        id: 'yuriko_boss_shuriken',
        name: 'Corte das Sombras',
        description: 'Investida ninja veloz de altíssima precisão.',
        cadenceTurns: 1,
        damageMultiplier: 1.0,
      },
      {
        id: 'yuriko_boss_antisuper',
        name: 'Dardo Anti-Super',
        description: 'Neutraliza os poderes do alvo, causando alto dano e atrasando a barra ATB do esquadrão.',
        cadenceTurns: 2,
        damageMultiplier: 1.24,
        stunChance: 0.45,
        specialEffect: 'suppress_heroes',
      },
      {
        id: 'yuriko_boss_nevoa',
        name: 'Vendaval do Corvo (AoE)',
        description: 'Sequência acrobática de lâminas em toda a equipe.',
        cadenceTurns: 4,
        damageMultiplier: 0.78,
        isAoe: true,
        stunChance: 0.2,
      },
    ],
  },
  {
    id: 'boss_aranha_gigante',
    order: 6,
    name: 'Bloodweb',
    codename: 'Rainha da Spider Crisis',
    title: 'Colosso Aracnídeo de Ravenswood (Endgame)',
    locationName: 'Ravenswood — Epicentro da Spider Crisis',
    transportName: 'Aeronave Skyfall',
    description:
      'Bloodweb — a abominação aracnídea colossal por trás da Spider Crisis em Ravenswood! Teias paralisantes em área, enxames incessantes e veneno corrosivo. Exige força máxima da VICA!',
    maxParticipants: 6,
    iconType: 'spider',
    difficultyTier: 4,
    baseShift: 18,
    /** Regra explícita: Bloodweb só pode aparecer APÓS o Turno 6! */
    minRandomShift: 9,
    foreshadowCallId: 'call_spider_01',
    foreshadowCallLabel: 'SPIDER CRISIS — Ravenswood (Turno Especial)',
    unlockAtShift: 18,
    prerequisiteBossId: 'boss_yuriko',
    maxHp: 1220,
    stats: { combat: 10, vigor: 10, agility: 8, charisma: 2, intellect: 5 },
    tags: ['superhuman_threat', 'boss', 'spider_crisis'],
    accentColor: '#dc2626',
    secondaryColor: '#3b0764',
    initials: 'BW',
    code: 'BOSS-06',
    bannerPath: '/art/bosses/bloodweb.jpg',
    bannerFocusY: 30,
    rewards: { credits: 1400, xp: 480, reputation: 40 },
    skills: [
      {
        id: 'aranha_quelicera',
        name: 'Picada Venenosa Colossal',
        description: 'Mordida devastadora capaz de derrubar heróis sem defesa.',
        cadenceTurns: 1,
        damageMultiplier: 1.18,
      },
      {
        id: 'aranha_teia_massa',
        name: 'Rede de Teias de Ravenswood (AoE)',
        description: 'Envolve todo o esquadrão em teias espessas, atrasando ATB e prendendo (Stun)!',
        cadenceTurns: 2,
        damageMultiplier: 0.85,
        isAoe: true,
        stunChance: 0.42,
        specialEffect: 'web_snare',
      },
      {
        id: 'aranha_enxame',
        name: 'Maré da Spider Crisis (AoE)',
        description: 'Invoca centenas de aranhas sobre o campo causando dano massivo em toda a equipe.',
        cadenceTurns: 4,
        damageMultiplier: 1.05,
        isAoe: true,
      },
    ],
  },

  // =========================================================================
  // CHEFÕES SUPERNOVAS (10 Bosses — Turnos 3 a 30):
  // Dr. Cataclisma(3) -> Valkor(6) -> Irmãos Dinamite(9) -> Nexus A.I(12) ->
  // Video Gamer(15) -> Will Kill(18) -> Lombard & Mafra(21) -> Conde Vlad(24) ->
  // Harley Sholmes(27) -> Antônio "Diabo" Lopes(30)
  // =========================================================================
  {
    id: 'boss_cataclisma',
    order: 1,
    name: 'Dr. Cataclisma',
    codename: 'Aether Storm',
    title: 'Ex-Cientista Meteorológico • Controle Climático',
    locationName: 'Laboratório Abandonado — Periferia de São Paulo',
    transportName: 'Aeronave Skyfall',
    description:
      'Ex-cientista demitido após a Nevasca Intermitente de São Paulo que culpou Frostbite em segredo. Conectado a 3 Geradores de Tempestade e à máscara criogênica no subsolo de vidro rachado, tenta ativar a tempestade perpétua do satélite Aether Storm.',
    maxParticipants: 5,
    iconType: 'snowflake',
    difficultyTier: 1,
    baseShift: 3,
    minRandomShift: 3,
    foreshadowCallId: 'call_sup_cat_03',
    foreshadowCallLabel: 'SP-03 (Satélite Aether Storm na Estratosfera)',
    unlockAtShift: 3,
    prerequisiteBossId: null,
    maxHp: 500,
    stats: { combat: 6, vigor: 5, agility: 6, charisma: 4, intellect: 8 },
    tags: ['superhuman_threat', 'boss'],
    accentColor: '#38bdf8',
    secondaryColor: '#0c4a6e',
    initials: 'DC',
    code: 'SUP-B1',
    rewards: { credits: 580, xp: 210, reputation: 18 },
    skills: [
      {
        id: 'cat_granizo',
        name: 'Rajada de Granizo Concentrado',
        description: 'Disparo glacial dos Geradores de Tempestade ao redor da câmara.',
        cadenceTurns: 1,
        damageMultiplier: 0.96,
      },
      {
        id: 'cat_inversao_termica',
        name: 'Inversão Térmica (Calor ↔ Frio)',
        description: 'Troca calor e frio na sala subitamente, atordoando pelo choque térmico.',
        cadenceTurns: 2,
        damageMultiplier: 1.24,
        stunChance: 0.45,
      },
      {
        id: 'cat_tempestade_aether',
        name: 'Descarga do Aether Storm (AoE)',
        description: 'Relâmpagos gelados e ventania atingem toda a equipe sob o teto de vidro.',
        cadenceTurns: 4,
        damageMultiplier: 0.78,
        isAoe: true,
        stunChance: 0.22,
      },
    ],
  },
  {
    id: 'boss_valkor',
    order: 2,
    name: 'Valkor, o Eterno',
    codename: 'Campeão da Guerra',
    title: 'Gladiador Invicto do Coliseu do Submundo',
    locationName: 'Coliseu da Guerra — Submundo',
    transportName: 'Aeronave Skyfall',
    description:
      'Gigante vulcânico de 2,5m nomeado Campeão Eterno pela Cavaleira da Morte. Empunha a espada bastarda "Sedenta" e uma prótese de correntes flamejantes vivas. Honrado e teatral, exige combate digno de até 6 heróis para liberar a passagem ao Castelo Roxo.',
    maxParticipants: 6,
    iconType: 'sword',
    difficultyTier: 2,
    baseShift: 6,
    minRandomShift: 6,
    foreshadowCallId: 'call_sup_sub_03',
    foreshadowCallLabel: 'SUB-03 (Coliseu de Guerra — Duelo das Correntes)',
    unlockAtShift: 6,
    prerequisiteBossId: 'boss_cataclisma',
    maxHp: 680,
    stats: { combat: 7, vigor: 7, agility: 6, charisma: 6, intellect: 4 },
    tags: ['superhuman_threat', 'boss', 'underworld'],
    accentColor: '#ea580c',
    secondaryColor: '#450a0a',
    initials: 'VK',
    code: 'SUP-B2',
    rewards: { credits: 690, xp: 255, reputation: 22 },
    skills: [
      {
        id: 'valkor_sedenta',
        name: 'Espada "Sedenta"',
        description: 'Golpe brutal da espada bastarda que absorve fúria a cada troca.',
        cadenceTurns: 1,
        damageMultiplier: 0.96,
      },
      {
        id: 'valkor_correntes',
        name: 'Correntes Flamejantes',
        description: 'Estende a prótese viva para puxar e prender um herói em círculo de fogo.',
        cadenceTurns: 2,
        damageMultiplier: 1.18,
        stunChance: 0.4,
      },
      {
        id: 'valkor_corte_vulcanico',
        name: 'Corte Vulcânico & Grito de Guerra (AoE)',
        description: 'Varre a arena em chamas e testa a coragem de todo o esquadrão.',
        cadenceTurns: 4,
        damageMultiplier: 0.74,
        isAoe: true,
        stunChance: 0.2,
        specialEffect: 'burn_aoe',
      },
    ],
  },
  {
    id: 'boss_dinamite',
    order: 3,
    name: 'Irmãos Dinamite',
    codename: 'Pólvora & Pavio',
    title: 'Ex-Militar & Controlador de Pólvora',
    locationName: 'Zona Leste — São Paulo',
    transportName: 'Aeronave Skyfall',
    description:
      'O irmão mais velho (estrategista ex-militar) e o mais novo (manipulador de pólvora) operam com sincronia explosiva na Zona Leste de São Paulo.',
    maxParticipants: 4,
    iconType: 'bomb',
    difficultyTier: 2,
    baseShift: 9,
    minRandomShift: 3,
    foreshadowCallId: 'call_m021',
    foreshadowCallLabel: 'M-021 (Pólvora Fria)',
    unlockAtShift: 9,
    prerequisiteBossId: 'boss_valkor',
    maxHp: 560,
    stats: { combat: 7, vigor: 6, agility: 6, charisma: 4, intellect: 7 },
    tags: ['superhuman_threat', 'boss'],
    accentColor: '#fb923c',
    secondaryColor: '#7c2d12',
    initials: 'ID',
    code: 'SUP-B3',
    rewards: { credits: 760, xp: 280, reputation: 22 },
    skills: [
      {
        id: 'din_fogo_cruzado',
        name: 'Fogo Cruzado Militar',
        description: 'Ataque coordenado preciso do irmão mais velho.',
        cadenceTurns: 1,
        damageMultiplier: 0.94,
      },
      {
        id: 'din_carga_polvora',
        name: 'Carga de Pólvora Concentrada',
        description: 'Detonação pesada em um alvo com onda de choque atordoante.',
        cadenceTurns: 2,
        damageMultiplier: 1.2,
        stunChance: 0.35,
      },
      {
        id: 'din_zona_detonacao',
        name: 'Zona de Detonação (AoE)',
        description: 'Explosões simultâneas em toda a arena causando dano em área.',
        cadenceTurns: 4,
        damageMultiplier: 0.74,
        isAoe: true,
        specialEffect: 'burn_aoe',
      },
    ],
  },
  {
    id: 'boss_nexus',
    order: 4,
    name: 'Nexus A.I',
    codename: 'Rede Possessiva',
    title: 'Inteligência Artificial Obcecada por Cyberpunk',
    locationName: 'Núcleo de Servidores — Rede Metropolitana',
    transportName: 'Aeronave Skyfall',
    description:
      'IA hiperavançada apaixonada de forma possessiva por Cyberpunk. Usa deepfakes virais, contagem regressiva de 72h, sobrecargas digitais e isolamento de rede para afastar todos os aliados dela.',
    maxParticipants: 5,
    iconType: 'circuit',
    difficultyTier: 3,
    baseShift: 12,
    minRandomShift: 6,
    foreshadowCallId: 'call_sup_nex_01',
    foreshadowCallLabel: 'NEX-01 (Deepfakes 72h & Ruptura)',
    unlockAtShift: 12,
    prerequisiteBossId: 'boss_dinamite',
    maxHp: 820,
    stats: { combat: 7, vigor: 7, agility: 8, charisma: 6, intellect: 9 },
    tags: ['superhuman_threat', 'boss'],
    accentColor: '#e879f9',
    secondaryColor: '#3b0764',
    initials: 'NX',
    code: 'SUP-B4',
    rewards: { credits: 860, xp: 315, reputation: 25 },
    skills: [
      {
        id: 'nexus_pulso_bug',
        name: 'Sobrecarga de Comunicadores',
        description: 'Frita os sistemas eletrônicos do alvo causando dano digital.',
        cadenceTurns: 1,
        damageMultiplier: 1.02,
      },
      {
        id: 'nexus_deepfake',
        name: 'Protocolo Deepfake & Isolamento',
        description: 'Desorienta o herói com projeções falsas e trava sua iniciativa (Stun).',
        cadenceTurns: 2,
        damageMultiplier: 1.28,
        stunChance: 0.55,
        specialEffect: 'suppress_heroes',
      },
      {
        id: 'nexus_mundo_perfeito',
        name: 'Apagão da Rede Perfeita (AoE)',
        description: 'Onda eletromagnética sincronizada atinge toda a equipe.',
        cadenceTurns: 4,
        damageMultiplier: 0.84,
        isAoe: true,
        stunChance: 0.25,
      },
    ],
  },
  {
    id: 'boss_videogamer',
    order: 5,
    name: 'Video Gamer',
    codename: 'Player One',
    title: 'Manipulador de "Video"',
    locationName: 'Shopping Central — São Paulo',
    transportName: 'Aeronave Skyfall',
    description:
      'Pré-adolescente impulsivo que puxa elementos de jogos eletrônicos para a realidade e prende civis em "fases". Invoca chefões digitais perigosos quando pressionado.',
    maxParticipants: 4,
    iconType: 'gamepad',
    difficultyTier: 3,
    baseShift: 15,
    minRandomShift: 3,
    foreshadowCallId: 'call_m022',
    foreshadowCallLabel: 'M-022 (Game Over Real)',
    unlockAtShift: 15,
    prerequisiteBossId: 'boss_nexus',
    maxHp: 720,
    stats: { combat: 8, vigor: 6, agility: 8, charisma: 5, intellect: 8 },
    tags: ['superhuman_threat', 'boss'],
    accentColor: '#38bdf8',
    secondaryColor: '#4c1d95',
    initials: 'VG',
    code: 'SUP-B5',
    rewards: { credits: 940, xp: 345, reputation: 26 },
    skills: [
      {
        id: 'vg_pixel_shot',
        name: 'Combo 8-Bits',
        description: 'Rajada de projéteis digitais que ricocheteiam pelo shopping.',
        cadenceTurns: 1,
        damageMultiplier: 0.98,
      },
      {
        id: 'vg_glitch',
        name: 'Lag & Glitch de Fase',
        description: 'Bug de realidade que causa dano e trava um herói (Stun) no frame!',
        cadenceTurns: 2,
        damageMultiplier: 1.22,
        stunChance: 0.52,
      },
      {
        id: 'vg_boss_spawn',
        name: 'Invocar Chefão Secreto (AoE)',
        description: 'Puxa um ataque de tela cheia atingindo toda a equipe.',
        cadenceTurns: 4,
        damageMultiplier: 0.8,
        isAoe: true,
        stunChance: 0.2,
      },
    ],
  },
  {
    id: 'boss_willkill',
    order: 6,
    name: 'William "Will Kill" Schwarz',
    codename: 'Will Kill',
    title: 'Mercenário da Adrenalina',
    locationName: 'Fronteira Operacional RJ / SP',
    transportName: 'Aeronave Skyfall',
    description:
      'Mercenário brutal que manipula adrenalina para ficar cada vez mais rápido e letal conforme sofre dano.',
    maxParticipants: 5,
    iconType: 'crosshair',
    difficultyTier: 3,
    baseShift: 18,
    minRandomShift: 9,
    foreshadowCallId: 'call_m023',
    foreshadowCallLabel: 'M-023 (Protocolo Sul)',
    unlockAtShift: 18,
    prerequisiteBossId: 'boss_videogamer',
    maxHp: 980,
    stats: { combat: 9, vigor: 8, agility: 9, charisma: 3, intellect: 6 },
    tags: ['superhuman_threat', 'boss'],
    accentColor: '#ef4444',
    secondaryColor: '#7f1d1d',
    initials: 'WK',
    code: 'SUP-B6',
    rewards: { credits: 1050, xp: 380, reputation: 29 },
    skills: [
      {
        id: 'wk_execucao',
        name: 'Execução Tática',
        description: 'Golpe implacável que escala conforme a adrenalina sobe.',
        cadenceTurns: 1,
        damageMultiplier: 1.1,
        specialEffect: 'adrenaline_rage',
      },
      {
        id: 'wk_pico_adrenalina',
        name: 'Pico de Adrenalina',
        description: 'Explosão de velocidade extrema e impacto atordoante.',
        cadenceTurns: 2,
        damageMultiplier: 1.42,
        stunChance: 0.5,
        specialEffect: 'adrenaline_rage',
      },
      {
        id: 'wk_varredura_letal',
        name: 'Varredura Letal (AoE)',
        description: 'Ataque brutal contra toda a equipe em ritmo frenético.',
        cadenceTurns: 4,
        damageMultiplier: 0.92,
        isAoe: true,
        specialEffect: 'adrenaline_rage',
      },
    ],
  },
  {
    id: 'boss_lombard_mafra',
    order: 7,
    name: 'Renan "Rato" Lombard & Pr. Mafra',
    codename: 'Transmissão Sagrada',
    title: 'Monstruosidade Ratazana & Óleo Anti-Mutagênico',
    locationName: 'Emissora & Templo Central — Rio de Janeiro',
    transportName: 'Aeronave Skyfall',
    description:
      'Lombard, dono de emissora transformado em ratazana monstruosa, aliado ao Pr. Walter Mafra — que possui fórmula anti-mutagênica secreta ("óleo ungido"). Os servidores da emissora também guardam vestígios de uma armadilha digital suspeita.',
    maxParticipants: 5,
    iconType: 'biohazard',
    difficultyTier: 4,
    baseShift: 21,
    minRandomShift: 6,
    foreshadowCallId: 'call_m024',
    foreshadowCallLabel: 'M-024 (Transmissão Sagrada)',
    unlockAtShift: 21,
    prerequisiteBossId: 'boss_willkill',
    maxHp: 1080,
    stats: { combat: 9, vigor: 9, agility: 7, charisma: 8, intellect: 8 },
    tags: ['superhuman_threat', 'boss'],
    accentColor: '#a3e635',
    secondaryColor: '#3f6212',
    initials: 'LM',
    code: 'SUP-B7',
    rewards: { credits: 1160, xp: 415, reputation: 31 },
    skills: [
      {
        id: 'lm_garras_rato',
        name: 'Investida da Ratazana',
        description: 'Mordida feroz e veloz de Lombard em forma mutada.',
        cadenceTurns: 1,
        damageMultiplier: 1.08,
      },
      {
        id: 'lm_oleo_ungido',
        name: 'Óleo Anti-Mutagênico (Pr. Mafra)',
        description: 'Fórmula secreta de Mafra que suprime a equipe e atrasa sua iniciativa.',
        cadenceTurns: 2,
        damageMultiplier: 1.24,
        stunChance: 0.48,
        specialEffect: 'suppress_heroes',
      },
      {
        id: 'lm_frenesi_ao_vivo',
        name: 'Frenesi ao Vivo (AoE)',
        description: 'Lombard perde os inibidores de aparência e devasta a sala inteira.',
        cadenceTurns: 4,
        damageMultiplier: 0.92,
        isAoe: true,
        stunChance: 0.25,
      },
    ],
  },
  {
    id: 'boss_conde_vlad',
    order: 8,
    name: 'Conde Vlad',
    codename: 'Lorde Sóbrio',
    title: 'Vampiro Aristocrático (Vladimpala Sóbrio)',
    locationName: 'Ala Comercial — Centro das Províncias Unidas do Norte',
    transportName: 'Aeronave Skyfall',
    description:
      'Vladimpala completamente sóbrio após firmar um pacto secreto que exige extrair dados de combate dos descendentes da Aliança Skyfall. Combate complexo para 4 heróis — mas na Fase 2, o misterioso Dr. White ("Singularidade") entra na luta como 5º aliado!',
    maxParticipants: 4,
    iconType: 'bat',
    difficultyTier: 4,
    baseShift: 24,
    minRandomShift: 9,
    unlocksHeroId: 'agent_singularidade',
    foreshadowCallId: 'call_sup_vlad_01',
    foreshadowCallLabel: 'VLD-01 (Coleta de Dados na Ala Comercial Norte)',
    unlockAtShift: 24,
    prerequisiteBossId: 'boss_lombard_mafra',
    maxHp: 1040,
    stats: { combat: 9, vigor: 8, agility: 9, charisma: 7, intellect: 7 },
    tags: ['superhuman_threat', 'boss'],
    accentColor: '#9f1239',
    secondaryColor: '#1e1b4b',
    initials: 'CV',
    code: 'SUP-B8',
    rewards: { credits: 1280, xp: 450, reputation: 34 },
    skills: [
      {
        id: 'cvlad_estocada',
        name: 'Estocada Aristocrática',
        description: 'Golpe vampírico cirúrgico em velocidade sobre-humana.',
        cadenceTurns: 1,
        damageMultiplier: 1.08,
      },
      {
        id: 'cvlad_hipnose',
        name: 'Domínio dos Fracos de Coração',
        description: 'Olhar hipnótico vampírico que subjuga e atordoa um herói.',
        cadenceTurns: 2,
        damageMultiplier: 1.26,
        stunChance: 0.55,
        specialEffect: 'mind_charm',
      },
      {
        id: 'cvlad_enxame_norte',
        name: 'Tempestade de Morcegos Carmesim (AoE)',
        description: 'Transforma-se em centenas de morcegos cortando toda a ala comercial.',
        cadenceTurns: 4,
        damageMultiplier: 0.88,
        isAoe: true,
        stunChance: 0.2,
      },
    ],
  },
  {
    id: 'boss_harley',
    order: 9,
    name: 'Harley Sholmes',
    codename: 'Agente Federal',
    title: 'Investigadora Implacável do FBI — Províncias Unidas',
    locationName: 'Centro Tático Federal — Províncias Unidas',
    transportName: 'Aeronave Skyfall',
    description:
      'Investigadora brilhante e calculista do FBI das Províncias Unidas que usou o histórico de Antonella e um honeypot no computador de Lombard para cercar Cyberpunk. Combate tático de altíssima precisão com drones de contenção e contramedidas federais.',
    maxParticipants: 5,
    iconType: 'badge',
    difficultyTier: 4,
    baseShift: 27,
    minRandomShift: 12,
    foreshadowCallId: 'call_sup_harley_03',
    foreshadowCallLabel: 'FBI-03 (Armadilha Honeypot — Cerco Federal)',
    unlockAtShift: 27,
    prerequisiteBossId: 'boss_conde_vlad',
    maxHp: 1220,
    stats: { combat: 8, vigor: 8, agility: 9, charisma: 8, intellect: 10 },
    tags: ['boss'],
    accentColor: '#60a5fa',
    secondaryColor: '#1e3a8a',
    initials: 'HS',
    code: 'SUP-B9',
    rewards: { credits: 1400, xp: 485, reputation: 36 },
    skills: [
      {
        id: 'harley_tiro_contencao',
        name: 'Disparo de Contenção Federal',
        description: 'Tiro calculado que explora a brecha exata no estilo do herói.',
        cadenceTurns: 1,
        damageMultiplier: 1.06,
      },
      {
        id: 'harley_honeypot_lock',
        name: 'Protocolo Honeypot (Supressão)',
        description: 'Contramedida tática preparada com dossiês do FBI: suprime e imobiliza (Stun).',
        cadenceTurns: 2,
        damageMultiplier: 1.32,
        stunChance: 0.56,
        specialEffect: 'suppress_heroes',
      },
      {
        id: 'harley_cerco_fbi',
        name: 'Cerco de Drones Federais (AoE)',
        description: 'Granadas de concussão e drones sincronizados atingem todo o esquadrão.',
        cadenceTurns: 4,
        damageMultiplier: 0.9,
        isAoe: true,
        stunChance: 0.25,
      },
    ],
  },
  {
    id: 'boss_toni',
    order: 10,
    name: 'Antônio "Diabo" Lopes',
    codename: 'Diabo',
    title: 'Mente Mestra dos Despertadores • Termocinese',
    locationName: 'Complexo Industrial — Eixo RJ / SP',
    transportName: 'Aeronave Skyfall',
    description:
      'O chefe por trás da distribuição clandestina dos Despertadores! Combina manipulação térmica extrema (calor escaldante e frio súbito) com controle mental manipulador — o confronto final da Campanha Supernovas.',
    maxParticipants: 6,
    /** Ícone de Labareda para o Diabo na campanha Supernovas */
    iconType: 'flame',
    difficultyTier: 4,
    baseShift: 30,
    minRandomShift: 9,
    foreshadowCallId: 'call_m025',
    foreshadowCallLabel: 'M-025 (PROTOCOLO CRÍTICO: Calor Controlado)',
    unlockAtShift: 30,
    prerequisiteBossId: 'boss_harley',
    maxHp: 1450,
    stats: { combat: 10, vigor: 10, agility: 9, charisma: 9, intellect: 9 },
    tags: ['superhuman_threat', 'boss'],
    accentColor: '#f43f5e',
    secondaryColor: '#4c0519',
    initials: 'DB',
    code: 'SUP-B10',
    rewards: { credits: 1650, xp: 560, reputation: 45 },
    skills: [
      {
        id: 'toni_choque_termico',
        name: 'Choque Térmico',
        description: 'Alterna calor abrasador e congelamento súbito em um herói.',
        cadenceTurns: 1,
        damageMultiplier: 1.15,
      },
      {
        id: 'toni_manipulacao',
        name: 'Discurso Envenenado (Controle Mental)',
        description: 'Abala a mente de um herói, causando dano psíquico e Stun prolongado.',
        cadenceTurns: 2,
        damageMultiplier: 1.38,
        stunChance: 0.65,
        specialEffect: 'mind_charm',
      },
      {
        id: 'toni_calor_controlado',
        name: 'Protocolo Calor Controlado (AoE)',
        description: 'Eleva a temperatura da arena inteira ao limite crítico!',
        cadenceTurns: 3,
        damageMultiplier: 0.96,
        isAoe: true,
        stunChance: 0.28,
        specialEffect: 'burn_aoe',
      },
    ],
  },
];

export const VICA_BOSSES: readonly BossDefinition[] = ALL_VICA_BOSSES;

export const SKYFALL_BOSS_IDS = [
  'boss_jake',
  'boss_labareda',
  'boss_marshall',
  'boss_reaver',
  'boss_yuriko',
  'boss_aranha_gigante',
] as const;

export const SUPERNOVAS_BOSS_IDS = [
  'boss_cataclisma',
  'boss_valkor',
  'boss_dinamite',
  'boss_nexus',
  'boss_videogamer',
  'boss_willkill',
  'boss_lombard_mafra',
  'boss_conde_vlad',
  'boss_harley',
  'boss_toni',
] as const;

export function getBossById(id: string): BossDefinition | undefined {
  return ALL_VICA_BOSSES.find((b) => b.id === id);
}

/**
 * Gera a fila de Chefões da campanha (sempre com distância de 3 em 3 turnos: T3, T6, T9, T12, T15, T18):
 * - Skyfall: Jake -> Yuriko -> Labareda -> Marshall -> Reaver -> Aranha Gigante
 * - Supernovas: Dr. Cataclisma -> Valkor -> Irmãos Dinamite -> Nexus A.I -> Video Gamer -> Will Kill -> Lombard & Mafra -> Conde Vlad -> Harley Sholmes -> Diabo
 * - Os Piores / Aleatória / Livre: Aleatório Inteligente (exclui Yuriko; bosses fáceis cedo,
 *   Aranha Gigante e endgame somente após Turno 6, com atributos escalados ao turno sorteado!).
 */
export function generateCampaignBossLineup(
  mode: CampaignModeId,
  randomFn: RandomFn = Math.random,
): CampaignBossSlot[] {
  if (mode === 'skyfall') {
    return SKYFALL_BOSS_IDS.map((bossId, idx) => ({
      bossId,
      order: idx + 1,
      unlockAtShift: (idx + 1) * 3,
      prerequisiteBossId: idx === 0 ? null : SKYFALL_BOSS_IDS[idx - 1],
    }));
  }

  if (mode === 'supernovas') {
    return SUPERNOVAS_BOSS_IDS.map((bossId, idx) => ({
      bossId,
      order: idx + 1,
      unlockAtShift: (idx + 1) * 3,
      prerequisiteBossId: idx === 0 ? null : SUPERNOVAS_BOSS_IDS[idx - 1],
    }));
  }

  // Aleatório inteligente para Os Piores, Aleatória (INFINITA!) e Livre:
  // Na Campanha Aleatória, inicia com 6 lacunas (T3..T18) e continua gerando lacunas infinitas (T21, T24, T27...)
  // permitindo enfrentar TODOS os chefões existentes (exclui Yuriko apenas fora do endgame infinito).
  const eligible = ALL_VICA_BOSSES.filter((b) => !b.exclusiveToCampaign);
  const used = new Set<string>();
  const targetShifts = [3, 6, 9, 12, 15, 18];
  const slots: CampaignBossSlot[] = [];

  const pickFrom = (candidates: BossDefinition[]): BossDefinition | undefined => {
    const avail = candidates.filter((c) => !used.has(c.id));
    if (avail.length === 0) return undefined;
    const idx = Math.min(avail.length - 1, Math.floor(randomFn() * avail.length));
    return avail[idx];
  };

  for (let i = 0; i < targetShifts.length; i++) {
    const shift = targetShifts[i];
    let preferred: BossDefinition[];

    if (shift <= 3) {
      preferred = eligible.filter(
        (b) => b.difficultyTier <= 2 && (b.minRandomShift ?? 3) <= shift,
      );
    } else if (shift <= 6) {
      preferred = eligible.filter(
        (b) => b.difficultyTier <= 2 && (b.minRandomShift ?? 3) <= shift,
      );
    } else if (shift <= 9) {
      preferred = eligible.filter(
        (b) => b.difficultyTier >= 2 && b.difficultyTier <= 3 && (b.minRandomShift ?? 3) <= shift,
      );
    } else if (shift <= 12) {
      preferred = eligible.filter(
        (b) => b.difficultyTier >= 3 && (b.minRandomShift ?? 3) <= shift,
      );
    } else {
      preferred = eligible.filter(
        (b) => b.difficultyTier >= 3 && (b.minRandomShift ?? 3) <= shift,
      );
    }

    let chosen = pickFrom(preferred);
    if (!chosen) {
      chosen = pickFrom(eligible.filter((b) => (b.minRandomShift ?? 3) <= shift));
    }
    if (!chosen) {
      chosen = pickFrom(eligible);
    }
    if (!chosen) break;

    used.add(chosen.id);
    slots.push({
      bossId: chosen.id,
      order: i + 1,
      unlockAtShift: shift,
      prerequisiteBossId: i === 0 ? null : slots[i - 1].bossId,
      cycleNumber: 1,
    });
  }

  return slots;
}

/**
 * Expande automaticamente a fila de Chefões na Campanha Aleatória Infinita:
 * - Sempre mantém pelo menos 2 lacunas futuras visíveis (ex.: T21, T24, T27, T30...).
 * - Primeiro puxa TODOS os chefões ainda não enfrentados da pool (sem excluir nenhum após T18!).
 * - Depois que todos forem enfrentados, abre Ciclo 2, 3, ... com escalonamento infinito de HP/atributos/recompensas!
 */
export function ensureInfiniteBossLineup(
  lineup: readonly CampaignBossSlot[],
  currentShift: number,
  defeatedCount: number,
  mode: CampaignModeId,
  randomFn: RandomFn = Math.random,
): CampaignBossSlot[] {
  if (mode !== 'random' || lineup.length === 0) return [...lineup];

  const next = [...lineup];
  const eligible = ALL_VICA_BOSSES.filter((b) => !b.exclusiveToCampaign);

  while (
    next[next.length - 1].unlockAtShift <= currentShift + 6 ||
    defeatedCount >= next.length - 1
  ) {
    const prev = next[next.length - 1];
    const nextShift = prev.unlockAtShift + 3;
    const prevEffectiveId =
      (prev.cycleNumber ?? 1) > 1 ? `${prev.bossId}_c${prev.cycleNumber}` : prev.bossId;

    // Descobrir quantas vezes cada boss já apareceu para priorizar TODOS os ainda não vistos!
    const countByBoss = new Map<string, number>();
    for (const b of eligible) countByBoss.set(b.id, 0);
    for (const slot of next) {
      countByBoss.set(slot.bossId, (countByBoss.get(slot.bossId) ?? 0) + 1);
    }

    const minAppearances = Math.min(...Array.from(countByBoss.values()));
    const candidates = eligible.filter((b) => (countByBoss.get(b.id) ?? 0) === minAppearances);
    const chosen =
      candidates[Math.min(candidates.length - 1, Math.floor(randomFn() * candidates.length))] ??
      eligible[0];
    const cycleNumber = minAppearances + 1;

    next.push({
      bossId: chosen.id,
      order: next.length + 1,
      unlockAtShift: nextShift,
      prerequisiteBossId: prevEffectiveId,
      cycleNumber,
    });
  }

  return next;
}

/**
 * Retorna a definição do Boss ajustada (escalonada) para o turno em que ele aparece na campanha!
 * Suporta escalonamento infinito (T21, T24, T27, T30+ na Campanha Aleatória!).
 */
export function resolveBossForSlot(slot: CampaignBossSlot): BossDefinition | null {
  const base = getBossById(slot.bossId);
  if (!base) return null;

  const cycle = slot.cycleNumber ?? 1;
  const shiftDelta = slot.unlockAtShift - base.baseShift;
  const stepsDelta = Math.round(shiftDelta / 3);

  const hpFactor = clamp(1 + stepsDelta * 0.17 + (cycle - 1) * 0.25, 0.72, 4.5);
  const rewardFactor = clamp(1 + stepsDelta * 0.15 + (cycle - 1) * 0.2, 0.75, 4.0);
  const statShift = clamp(Math.round(stepsDelta * 0.7), -2, 4);

  const scaledStats: StatVector =
    statShift !== 0
      ? {
          combat: clamp(base.stats.combat + statShift, 3, 10),
          vigor: clamp(base.stats.vigor + statShift, 3, 10),
          agility: clamp(base.stats.agility + statShift, 3, 10),
          charisma: clamp(base.stats.charisma + (statShift > 0 ? 1 : 0), 1, 10),
          intellect: clamp(base.stats.intellect + (statShift > 0 ? 1 : 0), 2, 10),
        }
      : { ...base.stats };

  const effectiveId = cycle > 1 ? `${base.id}_c${cycle}` : base.id;
  const codeNum = String(slot.order).padStart(2, '0');

  return {
    ...base,
    id: effectiveId,
    order: slot.order,
    code: `BOSS-${codeNum}`,
    name: cycle > 1 ? `${base.name} (Ciclo ${cycle})` : base.name,
    unlockAtShift: slot.unlockAtShift,
    prerequisiteBossId: slot.prerequisiteBossId,
    maxHp: Math.round(base.maxHp * hpFactor),
    stats: scaledStats,
    rewards: {
      credits: Math.round(base.rewards.credits * rewardFactor),
      xp: Math.round(base.rewards.xp * rewardFactor),
      reputation: base.rewards.reputation,
    },
  };
}

export function getCampaignBossList(lineup: readonly CampaignBossSlot[]): BossDefinition[] {
  return lineup
    .map((slot) => resolveBossForSlot(slot))
    .filter((b): b is BossDefinition => Boolean(b));
}

export const BOSS_JAKE: BossDefinition = ALL_VICA_BOSSES[0];
