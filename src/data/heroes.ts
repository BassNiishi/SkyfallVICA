import {
  ALL_STAT_KEYS,
  type AgentDefinition,
  type AgentState,
  type CampaignModeId,
  type HeroRarity,
  type StatKey,
  type StatVector,
} from '../game/models/types';

export interface HeroRaritySpec {
  id: HeroRarity;
  label: string;
  minOvr: number;
  maxOvr: number;
  weight: number;
  color: string;
  badgeClass: string;
}

export const HERO_RARITY_TIERS: readonly HeroRaritySpec[] = [
  {
    id: 'common',
    label: 'Comum',
    minOvr: 0,
    maxOvr: 7,
    weight: 45,
    color: '#94a3b8',
    badgeClass: 'badge-muted',
  },
  {
    id: 'uncommon',
    label: 'Incomum',
    minOvr: 8,
    maxOvr: 9,
    weight: 34,
    color: '#38bdf8',
    badgeClass: 'badge-cyan',
  },
  {
    id: 'rare',
    label: 'Raro',
    minOvr: 10,
    maxOvr: 11,
    weight: 14,
    color: '#a855f7',
    badgeClass: 'badge-violet',
  },
  {
    id: 'epic',
    label: 'Épico',
    minOvr: 12,
    maxOvr: 99,
    weight: 7,
    color: '#f59e0b',
    badgeClass: 'badge-amber',
  },
];

export function calculateHeroOvr(stats: StatVector): number {
  return stats.combat + stats.vigor + stats.agility + stats.charisma + stats.intellect;
}

export function getHeroRarity(hero: Pick<AgentDefinition, 'baseStats'>): HeroRaritySpec {
  const ovr = calculateHeroOvr(hero.baseStats);
  return (
    HERO_RARITY_TIERS.find((t) => ovr >= t.minOvr && ovr <= t.maxOvr) ?? HERO_RARITY_TIERS[0]
  );
}

/**
 * Calcula atributos escalados para heróis-boss recrutáveis:
 * - Yatagarasu: Soma (OVR) sempre +1 acima da média da equipe
 * - Reaver: Soma (OVR) sempre +2 acima da média da equipe
 */
export function buildScaledBossRecruitProfile(
  hero: AgentDefinition,
  currentTeam: readonly AgentState[],
): { stats: StatVector; level: number; targetOvr: number } {
  if (!hero.scaleOvrBonusOverTeam || currentTeam.length === 0) {
    return {
      stats: { ...hero.baseStats },
      level: 0,
      targetOvr: calculateHeroOvr(hero.baseStats),
    };
  }

  const avgTeamOvr =
    currentTeam.reduce((acc, a) => acc + calculateHeroOvr(a.stats), 0) / currentTeam.length;
  const avgTeamLevel = Math.round(
    currentTeam.reduce((acc, a) => acc + a.level, 0) / currentTeam.length,
  );
  const targetOvr = Math.max(
    5,
    Math.min(90, Math.round(avgTeamOvr) + hero.scaleOvrBonusOverTeam),
  );

  const baseTotal = Math.max(1, calculateHeroOvr(hero.baseStats));
  const scaled: StatVector = { combat: 0, vigor: 0, agility: 0, charisma: 0, intellect: 0 };

  for (const k of ALL_STAT_KEYS) {
    scaled[k] = Math.min(20, Math.floor((hero.baseStats[k] / baseTotal) * targetOvr));
  }

  const priorityOrder: StatKey[] = [...ALL_STAT_KEYS].sort(
    (a, b) => hero.baseStats[b] - hero.baseStats[a],
  );

  let currentSum = calculateHeroOvr(scaled);
  let safety = 0;
  while (currentSum < targetOvr && safety < 100) {
    safety += 1;
    let added = false;
    for (const key of priorityOrder) {
      if (currentSum >= targetOvr) break;
      if (hero.id === 'agent_reaver' && key === 'charisma' && currentSum < 40) continue;
      if (scaled[key] < 20) {
        scaled[key] += 1;
        currentSum += 1;
        added = true;
      }
    }
    if (!added) {
      for (const key of ALL_STAT_KEYS) {
        if (currentSum < targetOvr && scaled[key] < 20) {
          scaled[key] += 1;
          currentSum += 1;
        }
      }
    }
  }

  while (currentSum > targetOvr && safety < 200) {
    safety += 1;
    for (const key of [...priorityOrder].reverse()) {
      if (currentSum > targetOvr && scaled[key] > 0) {
        scaled[key] -= 1;
        currentSum -= 1;
      }
    }
  }

  return {
    stats: scaled,
    level: Math.max(0, Math.min(10, avgTeamLevel)),
    targetOvr: calculateHeroOvr(scaled),
  };
}

export interface CampaignPresetDefinition {
  id: CampaignModeId;
  name: string;
  tagline: string;
  difficultyLabel: string;
  description: string;
  bannerPath?: string;
  startingHeroIds?: readonly string[];
  teamSize: number;
}

/**
 * Pool oficial completa de 21 heróis da VICA (zero personagens inventados):
 * - 6 Skyfall (5 iniciais + Yatagarasu desbloqueável após Boss Fight exclusivo na Skyfall)
 * - 6 Supernovas: Tyler Blake, On Fire, Antonella Diamant, Cyberpunk, Void, Echolight
 * - 5 Os Piores: Latex Man, Pedro Pedreiro, Zumbi Específico, Vladimpala, Headshot
 * - 4 Extras Oficiais: Frostbite (Homem-Aranha de Gelo), Mist Shot, Zap, Reaver (recrutável após derrotar Boss Reaver)
 *
 * Curva de habilidades unificada:
 * - Nível 0: Sem habilidade ativa (apenas atributos base)
 * - Nível 1: Passiva / 1ª habilidade
 * - Nível 3: 1ª habilidade tática
 * - Nível 5: 2ª habilidade tática
 * - Nível 10: Habilidade Suprema (Forte)
 */
export const ALL_VICA_HEROES: readonly AgentDefinition[] = [
  // =========================================================================
  // SKYFALL (5 iniciais + Yatagarasu boss recrutável)
  // =========================================================================
  {
    id: 'agent_nick',
    gender: 'male',
    name: 'Nick Rossi',
    codename: 'Touchdown',
    title: 'Capitão Mimético',
    faction: 'skyfall',
    portraitPath: '/art/heroes/touchdown.png',
    portraitFocus: { x: 37, y: 17, zoom: 1.76 },
    description:
      'Líder nato, coração grande e capitão do time de futebol americano nas horas vagas. Copia habilidades e estilo de luta dos companheiros conforme a afinidade.',
    portraitPlaceholder: {
      initials: 'NR',
      code: 'SKY-01',
      accentColor: '#f97316',
      secondaryColor: '#9a3412',
      emblem: 'shield-star',
      roleLabel: 'LÍDER / MIMETISMO',
    },
    baseStats: {
      combat: 2,
      vigor: 2,
      agility: 1,
      charisma: 3,
      intellect: 1,
    },
    preferredCategories: ['disaster', 'calamity'],
    recruitCost: 1750,
    initialAffinity: {
      agent_eddie: 22,
      agent_trevor: 18,
      agent_cygni: 16,
      agent_sofia: 12,
    },
    abilities: [
      {
        id: 'nick_mimetismo_equipe',
        name: 'Passiva: Mimetismo de Equipe',
        description:
          'Copia atributos e o estilo de luta do aliado de maior afinidade na mesma equipe (Nv.1: 20% top stat; Nv.2: 35% + estilo; Nv.3: 50% top 2 — sem bônus extra de %).',
        unlockLevel: 1,
        effectType: 'affinity_mimic',
        condition: { minTeamSize: 2 },
      },
      {
        id: 'nick_discurso_vestiario',
        name: 'Discurso de Capitão',
        description:
          'Em equipes com 2+ agentes, eleva o moral coletivo: +1 Carisma à equipe.',
        unlockLevel: 3,
        effectType: 'team_stat_bonus',
        condition: { minTeamSize: 2 },
        statBonuses: { charisma: 1 },
      },
      {
        id: 'nick_jogada_ensaiada',
        name: 'Jogada Ensaiada',
        description:
          'Coordenação perfeita em campo: +1 Combate e +1 Vigor à equipe.',
        unlockLevel: 5,
        effectType: 'team_stat_bonus',
        condition: { minTeamSize: 2 },
        statBonuses: { combat: 1, vigor: 1 },
      },
      {
        id: 'nick_ultimo_quarto',
        name: 'Suprema: Virada no Último Quarto',
        description:
          'Despacho: se a missão falhar, Nick toma o golpe no lugar de toda a equipe (apenas fica Ferido — nunca sofre mais de 1 dano). Boss: puxa a atenção do chefe, ganha regeneração, defesa e imunidade a controle de grupo.',
        unlockLevel: 10,
        effectType: 'team_failure_sacrifice',
        condition: { minTeamSize: 2 },
      },
    ],
  },
  {
    id: 'agent_eddie',
    gender: 'male',
    name: 'Eddie Blake',
    codename: 'Playlist',
    title: 'Herói Sonoro',
    faction: 'skyfall',
    portraitPath: '/art/heroes/eddie.png',
    portraitFocus: { x: 38, y: 19, zoom: 1.72 },
    description:
      'Carismático, caótico e de bom coração. Herói sonoro com poderes ligados à manipulação e geração de construtos acústicos. Fica sem graça com os flertes da Ember no início, mas retribui quando criam intimidade.',
    portraitPlaceholder: {
      initials: 'EB',
      code: 'SKY-02',
      accentColor: '#22c55e',
      secondaryColor: '#15803d',
      emblem: 'soundwave',
      roleLabel: 'HERÓI SONORO / SOM',
    },
    baseStats: {
      combat: 2,
      vigor: 1,
      agility: 3,
      charisma: 2,
      intellect: 1,
    },
    preferredCategories: ['disaster', 'crime'],
    recruitCost: 1550,
    abilities: [
      {
        id: 'eddie_drop_frequencia',
        name: 'Passiva: Drop de Frequência',
        description:
          'Despacho: reduz o tempo de deslocamento dele e dos despachados com ele em 20%. Boss: aumenta velocidade de ataque e movimento.',
        unlockLevel: 1,
        effectType: 'travel_reduction_pct',
        value: 0.2,
        mimicStyleTag: 'sonic_speed',
      },
      {
        id: 'eddie_sintonia_palco',
        name: 'Sintonia de Palco',
        description:
          'Despacho (Slot 1 — Vanguarda): +1 Vigor. Boss: ativa de autobuff de ataque e defesa.',
        unlockLevel: 3,
        effectType: 'stat_bonus',
        condition: { slotIndex: 0 },
        statBonuses: { vigor: 1 },
      },
      {
        id: 'eddie_ressonancia_maxima',
        name: 'Construto',
        description:
          'Despacho: com Eddie no Suporte (Slot 3) e Flanco (Slot 2) vazio, cria 1 Construto no Flanco (CMB 2, VIG 2, AGI 1 — não conta como herói extra para passivas). Boss: escudo para toda a equipe.',
        unlockLevel: 5,
        effectType: 'sonic_flank_construct',
        condition: { slotIndex: 2 },
        statBonuses: { combat: 2, vigor: 2, agility: 1 },
      },
      {
        id: 'eddie_overdrive_sismico',
        name: 'Suprema: Concerto Hipersônico',
        description:
          'Despacho: no início do turno, aplica escudo sonoro individual em cada aliado (dura 1 min) que bloqueia o primeiro dano. Boss: carrega por 3s (interrompível por Stun) e dispara um feixe sônico colossal por 5s.',
        unlockLevel: 10,
        effectType: 'shift_start_team_shield',
      },
    ],
  },
  {
    id: 'agent_sofia',
    gender: 'female',
    name: 'Sofia Valentine',
    codename: 'Shinigami Girl',
    title: 'Avatar da Morte',
    faction: 'skyfall',
    portraitPath: '/art/heroes/sofia.png',
    portraitFocus: { x: 44, y: 19, zoom: 1.82 },
    description:
      'Avatar do Cavaleiro do Apocalipse da Morte e maior feiticeira da Terra. Domina magia da morte, regeneração e transformação espectral.',
    portraitPlaceholder: {
      initials: 'SV',
      code: 'SKY-03',
      accentColor: '#9333ea',
      secondaryColor: '#4c1d95',
      emblem: 'scythe',
      roleLabel: 'ARCANA / MORTE',
    },
    baseStats: {
      combat: 4,
      vigor: 3,
      agility: 2,
      charisma: 0,
      intellect: 0,
    },
    preferredCategories: ['calamity', 'terrorism'],
    recruitCost: 2250,
    abilities: [
      {
        id: 'sofia_regeneracao_funebre',
        name: 'Passiva: Regeneração Fúnebre',
        description:
          'Ignora o primeiro ferimento que sofreria no turno e reduz seu próprio descanso em 25%.',
        unlockLevel: 1,
        effectType: 'injury_immunity_first',
        value: 0.25,
        mimicStyleTag: 'death_ward',
      },
      {
        id: 'sofia_transformacao_ceifador',
        name: 'Forma do Cavaleiro',
        description:
          'Despacho: em risco Alto ou Crítico, ganha +3 Combate, mas o descanso pós-missão aumenta 30% (multiplicativo: 0,75 × 1,30 = 0,975). Boss: transformação espectral por 6s (alcance 50px, +25% vel. ataque, Getsuga a cada 2 golpes e imune a lentidão).',
        unlockLevel: 3,
        effectType: 'high_risk_stat_with_rest_penalty',
        condition: { riskLevels: ['high', 'critical'] },
        statBonuses: { combat: 3 },
        value: 1.3,
      },
      {
        id: 'sofia_colheita_sombria',
        name: 'Travessia Fúnebre',
        description:
          'Despacho (Portais): sozinha, deslocamento mínimo (3s); ou 1× por turno pode reforçar uma missão já em andamento com vaga livre (chega na hora e recalcula a chance). Boss (Domínio da Morte): zona de 4s no chão (25% ATK/0,5s, 1 Marca/s, -10% ATK no boss e 30% roubo de vida).',
        unlockLevel: 5,
        effectType: 'portal_solo_min_travel_and_reinforce',
      },
      {
        id: 'sofia_eclipse_apocalipse',
        name: 'Suprema: Decreto do Quarto Cavaleiro',
        description:
          'Despacho (só quando vai sozinha): +10% chance (Baixo/Normal), +15% (Alto) ou +20% (Crítico) e ignora o teto de risco (mantendo 94% se faltarem requisitos). Boss: braço demoníaco agarra e empurra o boss (280% + 30%/marca), interrompe AoE carregado e atordoa na borda.',
        unlockLevel: 10,
        effectType: 'solo_risk_bonus_ignore_cap',
      },
    ],
  },
  {
    id: 'agent_yuriko',
    gender: 'female',
    name: 'Yuriko Murakami',
    codename: 'Yatagarasu',
    title: 'Infiltradora Anti-Super',
    faction: 'skyfall',
    portraitPath: '/art/heroes/yuriko.png',
    portraitFocus: { x: 52, y: 16, zoom: 1.88 },
    description:
      'Fria e calculista, heroína ninja com reflexos, agilidade e força acima do ápice humano. Utiliza ataques munidos de composto anti-super que neutraliza poderes. (Boss exclusivo da Campanha Skyfall — recrutável após derrotá-la!)',
    portraitPlaceholder: {
      initials: 'YM',
      code: 'SKY-04',
      accentColor: '#6366f1',
      secondaryColor: '#312e81',
      emblem: 'shuriken',
      roleLabel: 'COMBATE / ANTI-SUPER',
    },
    baseStats: {
      combat: 4,
      vigor: 2,
      agility: 4,
      charisma: 1,
      intellect: 2,
    },
    preferredCategories: ['terrorism', 'crime'],
    recruitCost: 2200,
    unlockAfterBossId: 'boss_yuriko',
    bossLockOnlyInMode: 'skyfall',
    scaleOvrBonusOverTeam: 1,
    abilities: [
      {
        id: 'yuriko_composto_antisuper',
        name: 'Passiva: Composto Anti-Super',
        description:
          'Contra ameaças super-humanas, neutraliza poderes inimigos: +2 Combate.',
        unlockLevel: 1,
        effectType: 'stat_bonus',
        condition: { callTags: ['superhuman_threat'] },
        statBonuses: { combat: 2 },
        mimicStyleTag: 'anti_super',
      },
      {
        id: 'yuriko_corte_silencioso',
        name: 'Corte Silencioso',
        description:
          'Posicionada no Slot 2+ (Flanco), ganha +1 Agilidade e reduz o tempo de execução em 15%.',
        unlockLevel: 3,
        effectType: 'work_reduction_pct',
        condition: { minSlotIndex: 1 },
        statBonuses: { agility: 1 },
      },
      {
        id: 'yuriko_selo_neural',
        name: 'Selo Neural Yatagarasu',
        description:
          'Domínio letal em Terrorismo ou Calamidades: +2 Combate.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        condition: { callCategories: ['terrorism', 'calamity'] },
        statBonuses: { combat: 2 },
      },
      {
        id: 'yuriko_eclipse_corvo',
        name: 'Suprema: Execução das Três Garras',
        description:
          'Neutralização absoluta de meta-humanos: +3 Combate, +2 Agilidade.',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 3, agility: 2 },
      },
    ],
  },
  {
    id: 'agent_trevor',
    gender: 'male',
    name: 'Trevor Blake',
    codename: 'General',
    title: 'Estrategista Veterano',
    faction: 'skyfall',
    portraitPath: '/art/heroes/general.png',
    portraitFocus: { x: 40, y: 20, zoom: 1.74 },
    description:
      'O mais experiente da equipe. Sem superpoderes, compensa com treinamento militar de elite, comando de campo e arsenal de apetrechos táticos.',
    portraitPlaceholder: {
      initials: 'TB',
      code: 'SKY-05',
      accentColor: '#14b8a6',
      secondaryColor: '#115e59',
      emblem: 'chevron',
      roleLabel: 'ESTRATÉGIA / APETRECHOS',
    },
    baseStats: {
      combat: 2,
      vigor: 2,
      agility: 2,
      charisma: 2,
      intellect: 2,
    },
    preferredCategories: ['crime', 'terrorism'],
    recruitCost: 1700,
    abilities: [
      {
        id: 'trevor_comando_tatico',
        name: 'Passiva: Comando Tático',
        description:
          'No Slot 1 (Comando) com 1+ aliado, concede +1 Combate e +1 Intelecto à equipe (impõe disciplina a insubordinados).',
        unlockLevel: 1,
        effectType: 'team_stat_bonus',
        condition: { slotIndex: 0, minTeamSize: 2 },
        statBonuses: { combat: 1, intellect: 1 },
        mimicStyleTag: 'tactical_command',
      },
      {
        id: 'trevor_apetrechos_vica',
        name: 'Arsenal de Apetrechos',
        description:
          'Compensa a maior lacuna de atributo da equipe em +1 ponto com equipamento tático dedicado.',
        unlockLevel: 3,
        effectType: 'tactical_gap_fill',
        value: 1,
      },
      {
        id: 'trevor_protocolo_veterano',
        name: 'Doutrina de Campo',
        description:
          'No Slot 1 (Comando), adiciona +1 em Combate e Vigor da equipe.',
        unlockLevel: 5,
        effectType: 'team_stat_bonus',
        condition: { slotIndex: 0 },
        statBonuses: { combat: 1, vigor: 1 },
      },
      {
        id: 'trevor_plano_mestre',
        name: 'Suprema: Operação Xeque-Mate',
        description:
          'Coordenação militar impecável: +2 Intelecto, +1 Combate e +1 Vigor à equipe.',
        unlockLevel: 10,
        effectType: 'team_stat_bonus',
        statBonuses: { intellect: 2, combat: 1, vigor: 1 },
      },
    ],
  },
  {
    id: 'agent_cygni',
    gender: 'male',
    name: 'Davey / Tate Acker',
    codename: 'Cygni',
    title: 'Controlador de Densidade',
    faction: 'skyfall',
    portraitPath: '/art/heroes/davey.png',
    portraitFocus: { x: 47, y: 17, zoom: 1.85 },
    description:
      'Manipula a densidade corporal para endurecer ou atravessar paredes. Davey é um nerd de computador perspicaz — e dentro da sua cabeça mora o irmão Tate, sempre trazendo um segundo ponto de vista.',
    portraitPlaceholder: {
      initials: 'DT',
      code: 'SKY-06',
      accentColor: '#3b82f6',
      secondaryColor: '#1e3a8a',
      emblem: 'density',
      roleLabel: 'DENSIDADE / INTELECTO',
    },
    /** Nerf equilibrado no Davey: mais focado em Intelecto/utilidade e menos dominante no início */
    baseStats: {
      combat: 1,
      vigor: 3,
      agility: 1,
      charisma: 1,
      intellect: 4,
    },
    preferredCategories: ['crime', 'disaster'],
    recruitCost: 1600,
    abilities: [
      {
        id: 'cygni_densidade_variavel',
        name: 'Passiva: Densidade Variável',
        description:
          'Atravessa paredes ou reforça a postura: reduz tempo de execução em 10% e ganha +1 Agilidade.',
        unlockLevel: 1,
        effectType: 'work_reduction_pct',
        statBonuses: { agility: 1 },
      },
      {
        id: 'cygni_segunda_opiniao',
        name: 'Segunda Opinião (Tate)',
        description:
          'Os comentários de Tate revelam ângulos ocultos: cobre +1 na maior lacuna da equipe.',
        unlockLevel: 3,
        effectType: 'tactical_gap_fill',
        value: 1,
      },
      {
        id: 'cygni_massa_critica',
        name: 'Alternância de Fase',
        description:
          'Alterna entre rigidez e leveza em crises: +1 Vigor, +1 Intelecto.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        statBonuses: { vigor: 1, intellect: 1 },
      },
      {
        id: 'cygni_intangibilidade',
        name: 'Suprema: Fase Fantasma Sincronizada',
        description:
          'Davey e Tate em sintonia total: ignora 1º ferimento do turno, +2 Vigor, +2 Intelecto.',
        unlockLevel: 10,
        effectType: 'injury_immunity_first',
        statBonuses: { vigor: 2, intellect: 2 },
      },
    ],
  },

  // =========================================================================
  // SUPERNOVAS (6)
  // =========================================================================
  {
    id: 'agent_tyler',
    gender: 'male',
    name: 'Tyler Blake',
    codename: 'Tyler Blake',
    title: 'Espadachim da Magia Negra',
    faction: 'supernovas',
    portraitPath: '/art/heroes/tyler.png',
    portraitFocus: { x: 48, y: 19, zoom: 1.78 },
    description:
      'Irmão mais velho de Samantha (On Fire). Sem sua mutação original por um pacto demoníaco do pai, domina esgrima e Magia Negra ensinada por Shinigami. Solitário, revoltado e letal.',
    portraitPlaceholder: {
      initials: 'TB',
      code: 'SUP-01',
      accentColor: '#818cf8',
      secondaryColor: '#1e1b4b',
      emblem: 'darkblade',
      roleLabel: 'ESGRIMA / MAGIA NEGRA',
    },
    baseStats: {
      combat: 3,
      vigor: 2,
      agility: 2,
      charisma: 0,
      intellect: 2,
    },
    preferredCategories: ['crime', 'terrorism'],
    recruitCost: 1850,
    abilities: [
      {
        id: 'tyler_lamina_negra',
        name: 'Passiva: Lâmina & Carapaça Negra',
        description:
          'Reveste corpo e espada em magia negra: +1 Combate em Crimes e Terrorismo.',
        unlockLevel: 1,
        effectType: 'stat_bonus',
        condition: { callCategories: ['crime', 'terrorism'] },
        statBonuses: { combat: 1 },
      },
      {
        id: 'tyler_instinto_sombrio',
        name: 'Instinto Sombrio',
        description:
          'Em ocorrências de risco Alto ou Crítico, +2 Vigor e +1 Agilidade com a Carapaça Compartilhada.',
        unlockLevel: 3,
        effectType: 'stat_bonus',
        condition: { riskLevels: ['high', 'critical'] },
        statBonuses: { vigor: 2, agility: 1 },
      },
      {
        id: 'tyler_portal_tartaro',
        name: 'Portal do Tártaro',
        description:
          'Abre fenda direta para a prisão da Morte: +2 Intelecto em Terrorismo e Calamidades.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        condition: { callCategories: ['terrorism', 'calamity'] },
        statBonuses: { intellect: 2 },
      },
      {
        id: 'tyler_eclipse_lamina',
        name: 'Suprema: Lâmina do Abismo',
        description:
          'Domínio absoluto de esgrima e magia negra: +3 Combate, +2 Intelecto.',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 3, intellect: 2 },
      },
    ],
  },
  {
    id: 'agent_onfire',
    gender: 'female',
    name: 'Samantha "Sam" Blake',
    codename: 'On Fire',
    title: 'Violinista Piro-Acústica',
    faction: 'supernovas',
    portraitPath: '/art/heroes/onfire.png',
    portraitFocus: { x: 45, y: 19, zoom: 1.76 },
    description:
      'Irmã mais nova de Tyler Blake. Materializa energia sonora e fogo pelo violino. Empática e bondosa (TEA grau 1 com Hiperfoco), luta para proteger quem ama.',
    portraitPlaceholder: {
      initials: 'SB',
      code: 'SUP-02',
      accentColor: '#fb923c',
      secondaryColor: '#9a3412',
      emblem: 'violin-flame',
      roleLabel: 'SOM & FOGO / EMPATIA',
    },
    baseStats: {
      combat: 2,
      vigor: 1,
      agility: 2,
      charisma: 3,
      intellect: 1,
    },
    preferredCategories: ['disaster', 'calamity'],
    recruitCost: 1650,
    abilities: [
      {
        id: 'onfire_sinfonia_empatica',
        name: 'Passiva: Sinfonia de Fogo',
        description:
          'Combina violino e empatia: +2 Carisma e +1 Combate em Desastres.',
        unlockLevel: 1,
        effectType: 'stat_bonus',
        condition: { callCategories: ['disaster'] },
        statBonuses: { charisma: 2, combat: 1 },
      },
      {
        id: 'onfire_hiperfoco_protetor',
        name: 'Hiperfoco & Escudo Sonoro',
        description:
          'Em equipe com aliados, cria escudo sonoro que dá +1 Vigor à equipe.',
        unlockLevel: 3,
        effectType: 'team_stat_bonus',
        condition: { minTeamSize: 2 },
        statBonuses: { vigor: 1 },
      },
      {
        id: 'onfire_acorde_incandescente',
        name: 'Acorde Incandescente',
        description:
          'Domina a escala do violino: +2 Combate e -15% tempo de execução em Desastres e Calamidades.',
        unlockLevel: 5,
        effectType: 'work_reduction_pct',
        condition: { callCategories: ['disaster', 'calamity'] },
        statBonuses: { combat: 2 },
        value: 0.15,
      },
      {
        id: 'onfire_concerto_fenix',
        name: 'Suprema: Réquiem da Fênix',
        description:
          'Chama sonora protetora: +2 Combate, +2 Carisma, +1 Vigor à equipe.',
        unlockLevel: 10,
        effectType: 'team_stat_bonus',
        statBonuses: { combat: 2, charisma: 2, vigor: 1 },
      },
    ],
  },
  {
    id: 'agent_antonella',
    gender: 'female',
    name: 'Antônio Dornelas',
    codename: 'Antonella Diamant',
    title: 'Carbocinética de Palco',
    faction: 'supernovas',
    portraitPath: '/art/heroes/antonella.png',
    portraitFocus: { x: 53, y: 20, zoom: 1.82 },
    description:
      'Heroína travesti carioca que combina carbocinese (armadura de grafeno e armas de carbono do asfalto), artes marciais e presença artística. Forte senso de justiça pelos vulneráveis.',
    portraitPlaceholder: {
      initials: 'AD',
      code: 'SUP-03',
      accentColor: '#e2e8f0',
      secondaryColor: '#1e293b',
      emblem: 'diamond',
      roleLabel: 'CARBONO / PRESENÇA',
    },
    baseStats: {
      combat: 2,
      vigor: 2,
      agility: 1,
      charisma: 3,
      intellect: 1,
    },
    preferredCategories: ['crime', 'disaster'],
    recruitCost: 1750,
    abilities: [
      {
        id: 'antonella_armadura_grafeno',
        name: 'Passiva: Armadura de Grafeno',
        description:
          'Moldando carbono do asfalto urbano, ganha +2 Vigor em Crimes e Desastres.',
        unlockLevel: 1,
        effectType: 'stat_bonus',
        condition: { callCategories: ['crime', 'disaster'] },
        statBonuses: { vigor: 2 },
      },
      {
        id: 'antonella_presenca_palco',
        name: 'Performance de Combate',
        description:
          'No Slot 1 (Vanguarda), inspira aliados e desconcerta rivais: +2 Carisma à equipe.',
        unlockLevel: 3,
        effectType: 'team_stat_bonus',
        condition: { slotIndex: 0 },
        statBonuses: { charisma: 2 },
      },
      {
        id: 'antonella_segundo_impacto',
        name: 'Segundo Impacto de Carbono',
        description:
          'Golpe marcial reforçado por grafeno: +2 Combate em risco Alto ou Crítico.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        condition: { riskLevels: ['high', 'critical'] },
        statBonuses: { combat: 2 },
      },
      {
        id: 'antonella_diamante_absoluto',
        name: 'Suprema: Apoteose de Diamante',
        description:
          'Indestrutível sob os holofotes: +3 Vigor, +2 Combate, +2 Carisma.',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { vigor: 3, combat: 2, charisma: 2 },
      },
    ],
  },
  {
    id: 'agent_cyberpunk',
    gender: 'female',
    name: 'Identidade Oculta',
    codename: 'Cyberpunk',
    title: 'Hacker Tecnomante Remota',
    faction: 'supernovas',
    portraitPath: '/art/heroes/cyberpunk.png',
    portraitFocus: { x: 50, y: 19, zoom: 1.72 },
    description:
      'Hacker anarquista que atua remotamente via avatar provocativo. Irônica e flertadeira por trás das telas, mas no fundo tímida e reservada quando o assunto fica sério. Tem uma queda especial por Tyler.',
    portraitPlaceholder: {
      initials: 'CP',
      code: 'SUP-04',
      accentColor: '#e879f9',
      secondaryColor: '#0e7490',
      emblem: 'cyber',
      roleLabel: 'HACKING / REMOTA',
    },
    baseStats: {
      combat: 1,
      vigor: 1,
      agility: 2,
      charisma: 0,
      intellect: 4,
    },
    preferredCategories: ['crime', 'terrorism'],
    recruitCost: 1800,
    abilities: [
      {
        id: 'cyberpunk_presenca_digital',
        name: 'Passiva: Presença Digital Remota',
        description:
          'Opera à distância sem estar fisicamente no local: ignora o 1º ferimento do turno e reduz próprio descanso em 25%.',
        unlockLevel: 1,
        effectType: 'injury_immunity_first',
        value: 0.25,
      },
      {
        id: 'cyberpunk_olho_rede',
        name: 'Infiltração & Olho da Rede',
        description:
          'Hackeia sistemas próximos: -18% tempo de execução em Crimes/Terrorismo e +1 Intelecto.',
        unlockLevel: 3,
        effectType: 'work_reduction_pct',
        condition: { callCategories: ['crime', 'terrorism'] },
        statBonuses: { intellect: 1 },
        value: 0.18,
      },
      {
        id: 'cyberpunk_contra_ataque',
        name: 'Contra-Ataque Digital',
        description:
          'Inverte rastreamentos inimigos: +2 Intelecto à equipe.',
        unlockLevel: 5,
        effectType: 'team_stat_bonus',
        statBonuses: { intellect: 2 },
      },
      {
        id: 'cyberpunk_root_global',
        name: 'Suprema: Acesso Root Global',
        description:
          'Assume o controle de toda infraestrutura urbana: +3 Intelecto à equipe.',
        unlockLevel: 10,
        effectType: 'team_stat_bonus',
        statBonuses: { intellect: 3 },
      },
    ],
  },
  {
    id: 'agent_void',
    gender: 'male',
    name: 'Adam Rossi',
    codename: 'Void',
    title: 'Controlador Gravitacional',
    faction: 'supernovas',
    portraitPath: '/art/heroes/void.png',
    portraitFocus: { x: 53, y: 17, zoom: 1.82 },
    description:
      'Irmão mais novo do Símbolo da Paz da Terra e veterano dos Supernovas. Manipula gravidade (implosões, peso extra, mini buracos negros). Competitivo, orgulhoso e impaciente.',
    portraitPlaceholder: {
      initials: 'AR',
      code: 'SUP-05',
      accentColor: '#a855f7',
      secondaryColor: '#3b0764',
      emblem: 'gravity',
      roleLabel: 'GRAVIDADE / FORÇA',
    },
    baseStats: {
      combat: 4,
      vigor: 4,
      agility: 1,
      charisma: 0,
      intellect: 0,
    },
    preferredCategories: ['calamity', 'terrorism'],
    recruitCost: 2150,
    abilities: [
      {
        id: 'void_gravicinese',
        name: 'Passiva: Gravicinese Esmagadora',
        description:
          'Impõe peso gravitacional aos alvos: +1 Combate e +1 Vigor em ameaças Normal, Alto ou Crítico.',
        unlockLevel: 1,
        effectType: 'stat_bonus',
        condition: { riskLevels: ['normal', 'high', 'critical'] },
        statBonuses: { combat: 1, vigor: 1 },
      },
      {
        id: 'void_peso_extra',
        name: 'Presença Dominante',
        description:
          'No Slot 1 (Vanguarda), impõe gravidade em área: +1 Combate à equipe.',
        unlockLevel: 3,
        effectType: 'team_stat_bonus',
        condition: { slotIndex: 0 },
        statBonuses: { combat: 1 },
      },
      {
        id: 'void_singularidade',
        name: 'Mini Buraco Negro',
        description:
          'Força gravidade extrema em crises críticas: +2 Combate, +1 Vigor em risco Alto/Crítico.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        condition: { riskLevels: ['high', 'critical'] },
        statBonuses: { combat: 2, vigor: 1 },
      },
      {
        id: 'void_horizonte_eventos',
        name: 'Suprema: Horizonte de Eventos',
        description:
          'Colapso gravitacional controlado: +3 Combate, +2 Vigor.',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 3, vigor: 2 },
      },
    ],
  },
  {
    id: 'agent_echolight',
    gender: 'male',
    name: 'Gabriel Acker',
    codename: 'Echolight',
    title: 'Guardião dos Anéis de Energia',
    faction: 'supernovas',
    portraitPath: '/art/heroes/echolight.png',
    portraitFocus: { x: 56, y: 16, zoom: 1.82 },
    description:
      'Gabriel Acker — filho adotivo de Davey Acker (Cygni, embora o irmão Tate faça questão de dizer que é "só o tio maluco", não o pai!). É o herói mais completo, experiente, bem-humorado e esforçado dos Supernovas. Cria e manipula anéis de energia multifuncionais para ataque, defesa, suporte e controle.',
    portraitPlaceholder: {
      initials: 'EL',
      code: 'SUP-06',
      accentColor: '#38bdf8',
      secondaryColor: '#0c4a6e',
      emblem: 'rings',
      roleLabel: 'VERSÁTIL / SUPORTE',
    },
    baseStats: {
      combat: 3,
      vigor: 2,
      agility: 3,
      charisma: 2,
      intellect: 2,
    },
    preferredCategories: ['disaster', 'calamity'],
    recruitCost: 2200,
    abilities: [
      {
        id: 'echolight_aneis_multi',
        name: 'Passiva: Anéis Multifuncionais',
        description:
          'Adapta seus anéis de energia ao que o time mais precisa: cobre +1 na maior lacuna da equipe.',
        unlockLevel: 1,
        effectType: 'tactical_gap_fill',
        value: 1,
      },
      {
        id: 'echolight_lider_esforcado',
        name: 'Liderança Bem-Humorada',
        description:
          'No Slot 1 com aliados, eleva todos: +1 Combate, +1 Carisma à equipe.',
        unlockLevel: 3,
        effectType: 'team_stat_bonus',
        condition: { slotIndex: 0, minTeamSize: 2 },
        statBonuses: { combat: 1, charisma: 1 },
      },
      {
        id: 'echolight_dominio_aneis',
        name: 'Controle Total de Área',
        description:
          'Anéis em plena sincronia: -18% tempo de execução e +1 Combate, +1 Vigor e +1 Agilidade.',
        unlockLevel: 5,
        effectType: 'work_reduction_pct',
        statBonuses: { combat: 1, vigor: 1, agility: 1 },
      },
      {
        id: 'echolight_coroa_estelar',
        name: 'Suprema: Constelação de Anéis',
        description:
          'Projeção energética de liga principal: +1 em todos os atributos da equipe.',
        unlockLevel: 10,
        effectType: 'team_stat_bonus',
        statBonuses: { combat: 1, vigor: 1, agility: 1, charisma: 1, intellect: 1 },
      },
    ],
  },

  // =========================================================================
  // OS PIORES (5 — MODO DIFÍCIL)
  // =========================================================================
  {
    id: 'agent_latex',
    gender: 'male',
    name: 'Rogério Virgulino',
    codename: 'Latex Man',
    title: 'Herói Maleável Inconveniente',
    faction: 'os_piores',
    portraitPath: '/art/heroes/latexman.png',
    portraitFocus: { x: 50, y: 24, zoom: 1.75 },
    description:
      'Corpo maleável como látex, mente suja e piadas constantes de duplo sentido com transformações "sugestivas". Mal visto pelo público e quase alinhado a vilão, mas no fundo tenta fazer o bem.',
    portraitPlaceholder: {
      initials: 'RV',
      code: 'PIO-01',
      accentColor: '#a1a1aa',
      secondaryColor: '#09090b',
      emblem: 'latex',
      roleLabel: 'ELÁSTICO / POLÊMICO',
    },
    baseStats: {
      combat: 1,
      vigor: 2,
      agility: 1,
      charisma: 1,
      intellect: 0,
    },
    preferredCategories: ['crime'],
    recruitCost: 950,
    abilities: [
      {
        id: 'latex_duplo_sentido',
        name: 'Passiva: Transformações "Sugestivas"',
        description:
          'Sua elasticidade dá +1 Agilidade, mas sua má fama aplica -4% de chance em ocorrências de multidão/resgate (até atingir Nv.5).',
        unlockLevel: 1,
        effectType: 'crowd_penalty',
        statBonuses: { agility: 1 },
        value: -0.04,
      },
      {
        id: 'latex_amortecimento',
        name: 'Corpo de Látex',
        description:
          'Absorve impactos elásticos e ignora o primeiro ferimento que sofreria no turno.',
        unlockLevel: 3,
        effectType: 'injury_immunity_first',
        value: 0.15,
      },
      {
        id: 'latex_redencao',
        name: 'Herói Improvável',
        description:
          'Finalmente conquista algum respeito: +2 Combate, +2 Vigor (anulando a má fama).',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        statBonuses: { combat: 2, vigor: 2 },
      },
      {
        id: 'latex_elastico_supremo',
        name: 'Suprema: Polímero Indestrutível',
        description:
          'Domínio total do corpo elástico sem constranger o público: +3 Vigor, +2 Agilidade.',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { vigor: 3, agility: 2 },
      },
    ],
  },
  {
    id: 'agent_pedro',
    gender: 'male',
    initialSatisfaction: 52,
    name: 'Pedro Martins',
    codename: 'Pedro Pedreiro',
    title: 'Mestre da Secagem Rápida',
    faction: 'os_piores',
    portraitPath: '/art/heroes/pedro.png',
    portraitFocus: { x: 47, y: 15, zoom: 1.85 },
    description:
      'Ex-ajudante de pedreiro demitido que faz cimento secar mais rápido e consegue sentir e compartilhar a dor dos outros. Fraco em combate, mas muito gente fina — carrega a dor do trabalhador não reconhecido.',
    portraitPlaceholder: {
      initials: 'PM',
      code: 'PIO-02',
      accentColor: '#eab308',
      secondaryColor: '#713f12',
      emblem: 'trowel',
      roleLabel: 'OBRA / EMPATIA',
    },
    baseStats: {
      combat: 0,
      vigor: 2,
      agility: 0,
      charisma: 2,
      intellect: 0,
    },
    preferredCategories: ['disaster'],
    recruitCost: 900,
    abilities: [
      {
        id: 'pedro_cimento_rapido',
        name: 'Passiva: Secagem Instantânea de Cimento',
        description:
          'Em Desastres, contém estruturas e vazamentos: +2 Vigor e -18% tempo de execução.',
        unlockLevel: 1,
        effectType: 'work_reduction_pct',
        condition: { callCategories: ['disaster'] },
        statBonuses: { vigor: 2 },
        value: 0.18,
      },
      {
        id: 'pedro_compartilhar_dor',
        name: 'Dor do Trabalhador',
        description:
          'Compartilha a dor dos colegas e alivia o peso da equipe: +5% de chance e reduz fadiga.',
        unlockLevel: 3,
        effectType: 'success_chance_flat',
        value: 0.05,
      },
      {
        id: 'pedro_mestre_obras',
        name: 'Reconhecimento Merecido',
        description:
          'Finalmente valorizado pela VICA: +2 Vigor, +2 Carisma em qualquer ocorrência!',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        statBonuses: { vigor: 2, charisma: 2 },
      },
      {
        id: 'pedro_fortaleza_concreto',
        name: 'Suprema: Muralha do Trabalhador',
        description:
          'Erge estruturas sólidas instantâneas e compartilha coragem: +3 Vigor, +2 Carisma à equipe.',
        unlockLevel: 10,
        effectType: 'team_stat_bonus',
        statBonuses: { vigor: 3, charisma: 2 },
      },
    ],
  },
  {
    id: 'agent_zumbi',
    gender: 'male',
    name: 'Michel Teló',
    codename: 'Zumbi Específico',
    title: 'Anomalia do Caos Ambulante',
    faction: 'os_piores',
    portraitPath: '/art/heroes/zumbi.png',
    portraitFocus: { x: 43, y: 17, zoom: 1.78 },
    description:
      'Personagem totalmente caos: começa com 1 em tudo (e 0 em Intelecto) e recebe +1 em um atributo ALEATÓRIO ao subir de nível. Coisas extremamente específicas e inexplicáveis acontecem perto dele.',
    portraitPlaceholder: {
      initials: 'MT',
      code: 'PIO-03',
      accentColor: '#6b8e23',
      secondaryColor: '#2c3e10',
      emblem: 'skull-dice',
      roleLabel: 'CAOS / PROBABILIDADE',
    },
    baseStats: {
      combat: 1,
      vigor: 1,
      agility: 0,
      charisma: 0,
      intellect: 0,
    },
    preferredCategories: ['calamity', 'crime'],
    recruitCost: 850,
    randomStatOnLevelUp: true,
    abilities: [
      {
        id: 'zumbi_coincidencia',
        name: 'Passiva: Coincidência Extremamente Específica',
        description:
          'Quando a cobertura da equipe é baixa (<65%), um acaso bizarro soma +14% de chance inexplicável!',
        unlockLevel: 1,
        effectType: 'low_coverage_chaos',
        value: 0.14,
      },
      {
        id: 'zumbi_ja_esta_morto',
        name: 'Corpo Morto-Vivo',
        description:
          'Despacho: pode se ferir e sofrer debuffs, mas NUNCA é incapacitado. Boss: uma vida extra após morrer (volta com 50% do HP).',
        unlockLevel: 3,
        effectType: 'never_incapacitated',
      },
      {
        id: 'zumbi_anomalia_estatistica',
        name: 'Anomalia Estatística Pura',
        description:
          'O universo simplesmente desiste de fazer sentido ao redor dele: +12% de chance plana!',
        unlockLevel: 5,
        effectType: 'success_chance_flat',
        value: 0.12,
      },
      {
        id: 'zumbi_milagre_absurdo',
        name: 'Suprema: Evento de 1 em 1 Bilhão',
        description:
          'Um meteoro de borracha resolve o problema por acidente: +20% de chance plana em qualquer crise!',
        unlockLevel: 10,
        effectType: 'success_chance_flat',
        value: 0.2,
      },
    ],
  },
  {
    id: 'agent_vladimpala',
    gender: 'male',
    name: 'Vladimpala',
    codename: 'Vladimpala',
    title: 'Vampiro Alcoólatra (Skol Beats)',
    faction: 'os_piores',
    portraitPath: '/art/heroes/vladimpala.png',
    portraitFocus: { x: 43, y: 17, zoom: 1.82 },
    description:
      'Nascido das sombras com força, morcegos e controle mental — mas vive bêbado obcecado por Skol Beats, ignorando ordens e quebrando coisas. Precisa consumir sangue (ele detesta!) entre turnos para ficar sóbrio.',
    portraitPlaceholder: {
      initials: 'VL',
      code: 'PIO-04',
      accentColor: '#dc143c',
      secondaryColor: '#58111a',
      emblem: 'bat',
      roleLabel: 'VAMPIRO / SKOL BEATS',
    },
    baseStats: {
      combat: 2,
      vigor: 2,
      agility: 2,
      charisma: 1,
      intellect: 0,
    },
    preferredCategories: ['terrorism', 'crime'],
    recruitCost: 1050,
    startsDrunk: true,
    abilities: [
      {
        id: 'vlad_bebado_sobrio',
        name: 'Passiva: Sóbrio pelo Sangue',
        description:
          'Quando sóbrio (após consumir sangue na Base), desperta seu poder vampírico: +3 CMB, +2 AGI, +2 CAR! (Bêbado: -6% chance).',
        unlockLevel: 1,
        effectType: 'drunk_vampire',
      },
      {
        id: 'vlad_enxame_morcegos',
        name: 'Forma de Morcegos',
        description:
          'Mesmo meio tonto, voa rápido: reduz tempo de deslocamento da equipe em 20%.',
        unlockLevel: 3,
        effectType: 'travel_reduction_pct',
        value: 0.2,
      },
      {
        id: 'vlad_lorde_sombras',
        name: 'Lorde das Sombras (Funcional)',
        description:
          'Desperta seu sangue ancestral: +2 Combate, +2 Vigor.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        statBonuses: { combat: 2, vigor: 2 },
      },
      {
        id: 'vlad_dracula_sobrio',
        name: 'Suprema: Monarca da Noite',
        description:
          'Domínio vampírico pleno com hipnose em massa: +3 Combate, +2 Agilidade, +2 Carisma.',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 3, agility: 2, charisma: 2 },
      },
    ],
  },
  {
    id: 'agent_headshot',
    gender: 'male',
    initialSatisfaction: 48,
    name: 'Robson Junior',
    codename: 'Headshot',
    title: 'Gênio Incompreendido ("Mindset")',
    faction: 'os_piores',
    portraitPath: '/art/heroes/headshot.png',
    portraitFocus: { x: 47, y: 16, zoom: 1.72 },
    description:
      'Seu verdadeiro nome de herói é "Mindset", mas todo mundo chama de Headshot. Tem QI elevado e é o cérebro (e maior alvo de bullying) da equipe dos Piores.',
    portraitPlaceholder: {
      initials: 'RJ',
      code: 'PIO-05',
      accentColor: '#3b82f6',
      secondaryColor: '#1e3a8a',
      emblem: 'brain',
      roleLabel: 'QI ELEVADO / "MINDSET"',
    },
    baseStats: {
      combat: 0,
      vigor: 0,
      agility: 0,
      charisma: 0,
      intellect: 3,
    },
    preferredCategories: ['crime', 'disaster'],
    recruitCost: 950,
    abilities: [
      {
        id: 'headshot_mindset',
        name: 'Passiva: "Meu Nome é Mindset!"',
        description:
          'No Slot 2+ (fora da linha de frente), usa seu QI elevado para compensar +1 na maior lacuna da equipe.',
        unlockLevel: 1,
        effectType: 'tactical_gap_fill',
        condition: { minSlotIndex: 1 },
        value: 1,
      },
      {
        id: 'headshot_analise',
        name: 'Cálculo Sob Bullying',
        description:
          'Ganha +2 Intelecto e reduz tempo de execução em 15% em qualquer ocorrência.',
        unlockLevel: 3,
        effectType: 'work_reduction_pct',
        statBonuses: { intellect: 2 },
        value: 0.15,
      },
      {
        id: 'headshot_redencao',
        name: 'Mente Tática',
        description:
          'Prova que é o cérebro da equipe: +2 Intelecto à equipe!',
        unlockLevel: 5,
        effectType: 'team_stat_bonus',
        statBonuses: { intellect: 2 },
      },
      {
        id: 'headshot_mindset_supremo',
        name: 'Suprema: Intelecto Nível Gênio',
        description:
          'Todos finalmente o chamam de Mindset: +3 Intelecto, +1 Combate à equipe.',
        unlockLevel: 10,
        effectType: 'team_stat_bonus',
        statBonuses: { intellect: 3, combat: 1 },
      },
    ],
  },

  // =========================================================================
  // EXTRAS OFICIAIS (Frostbite Homem-Aranha de Gelo, Mist Shot, Zap, Reaver)
  // =========================================================================
  {
    id: 'agent_frostbite',
    gender: 'male',
    name: 'Carlos Praça',
    codename: 'Frostbite',
    title: 'Acrobata das Teias de Gelo',
    faction: 'supernovas',
    portraitPath: '/art/heroes/frostbite.png',
    portraitFocus: { x: 51, y: 21, zoom: 1.76 },
    description:
      'Estudante e entregador paulistano inspirado no clássico herói aracnídeo — mas dispara linhas e teias de GELO em vez de teia comum! Balança entre prédios, possui senso térmico de perigo e grande senso de responsabilidade.',
    portraitPlaceholder: {
      initials: 'CP',
      code: 'EXT-01',
      accentColor: '#60a5fa',
      secondaryColor: '#1e3a8a',
      emblem: 'snowflake',
      roleLabel: 'TEIAS DE GELO / ACROBACIA',
    },
    baseStats: {
      combat: 2,
      vigor: 2,
      agility: 4,
      charisma: 1,
      intellect: 1,
    },
    preferredCategories: ['disaster', 'crime'],
    recruitCost: 1850,
    abilities: [
      {
        id: 'frostbite_sentido_glacial',
        name: 'Passiva: Sentido Glacial',
        description:
          'Arrepio súbito avisa perigos milissegundos antes: ignora 1º ferimento do turno e ganha +1 Agilidade.',
        unlockLevel: 1,
        effectType: 'injury_immunity_first',
        statBonuses: { agility: 1 },
        mimicStyleTag: 'ice_web',
      },
      {
        id: 'frostbite_linhas_gelo',
        name: 'Lançador de Linhas de Gelo',
        description:
          'Balança entre prédios com cabos de gelo instantâneo: -22% deslocamento da equipe e +1 Agilidade.',
        unlockLevel: 3,
        effectType: 'travel_reduction_pct',
        statBonuses: { agility: 1 },
        value: 0.22,
      },
      {
        id: 'frostbite_casulo_crio',
        name: 'Casulo de Teia Criogênica',
        description:
          'Imobiliza criminosos e estabiliza escombros com redes de gelo sólido: +2 Combate e +1 Vigor em Crimes/Desastres.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        condition: { callCategories: ['disaster', 'crime'] },
        statBonuses: { combat: 2, vigor: 1 },
      },
      {
        id: 'frostbite_responsabilidade_max',
        name: 'Suprema: Grande Responsabilidade Gélida',
        description:
          'Cobre o quarteirão inteiro com teias de gelo acrobáticas: +2 Combate, +3 Agilidade.',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 2, agility: 3 },
      },
    ],
  },
  {
    id: 'agent_mistshot',
    gender: 'female',
    name: 'Artemis Willians',
    codename: 'Mist Shot',
    title: 'Atiradora Criocinética',
    faction: 'supernovas',
    portraitPath: '/art/heroes/mistshot.png',
    portraitFocus: { x: 48, y: 18, zoom: 1.78 },
    description:
      'Filha do Ice Age e vice-campeã regional de xadrez. Cria projéteis de gelo ultra-duro com pontaria cirúrgica e leitura estratégica implacável.',
    portraitPlaceholder: {
      initials: 'AW',
      code: 'EXT-02',
      accentColor: '#93c5fd',
      secondaryColor: '#1e3a8a',
      emblem: 'crosshair',
      roleLabel: 'PRECISÃO / XADREZ',
    },
    baseStats: {
      combat: 3,
      vigor: 1,
      agility: 2,
      charisma: 1,
      intellect: 2,
    },
    preferredCategories: ['crime', 'terrorism'],
    recruitCost: 1750,
    abilities: [
      {
        id: 'mistshot_precisao',
        name: 'Passiva: Precisão Cirúrgica',
        description:
          'No Slot 2+ (Retaguarda), dispara projéteis de gelo: +2 Combate.',
        unlockLevel: 1,
        effectType: 'stat_bonus',
        condition: { minSlotIndex: 1 },
        statBonuses: { combat: 2 },
      },
      {
        id: 'mistshot_xadrez',
        name: 'Mente de Estrategista',
        description:
          'Revela pontos fracos do terreno: +1 Intelecto e -15% tempo de execução.',
        unlockLevel: 3,
        effectType: 'work_reduction_pct',
        statBonuses: { intellect: 1 },
        value: 0.15,
      },
      {
        id: 'mistshot_municao_especial',
        name: 'Munição Congelante',
        description:
          'Equipa aliados com gelo endurecido: +1 Combate à equipe.',
        unlockLevel: 5,
        effectType: 'team_stat_bonus',
        statBonuses: { combat: 1 },
      },
      {
        id: 'mistshot_xeque_mate_gelo',
        name: 'Suprema: Disparo Zero Absoluto',
        description:
          'Tiro criogênico perfeito calculado 8 jogadas à frente: +3 Combate, +2 Intelecto.',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 3, intellect: 2 },
      },
    ],
  },
  {
    id: 'agent_zap',
    gender: 'male',
    name: 'Zero Ollson',
    codename: 'Zap',
    title: 'Relâmpago Hiperativo',
    faction: 'supernovas',
    portraitPath: '/art/heroes/zap.png',
    portraitFocus: { x: 45, y: 20, zoom: 1.75 },
    description:
      'Ex-aluno do projeto Rising Stars, neto de supervilão, piadista e skatista hiperativo com poderes elétricos e climáticos. Sinapses aceleradas, zero paciência.',
    portraitPlaceholder: {
      initials: 'ZO',
      code: 'EXT-03',
      accentColor: '#c084fc',
      secondaryColor: '#4c1d95',
      emblem: 'bolt',
      roleLabel: 'ELETRICIDADE / ZOOMIES',
    },
    baseStats: {
      combat: 2,
      vigor: 1,
      agility: 3,
      charisma: 1,
      intellect: 1,
    },
    preferredCategories: ['disaster', 'crime'],
    recruitCost: 1450,
    abilities: [
      {
        id: 'zap_sinapses',
        name: 'Passiva: Sinapses Aceleradas',
        description:
          'Zoomies elétricos reduzem o deslocamento da equipe em 20% e dão +1 Agilidade.',
        unlockLevel: 1,
        effectType: 'travel_reduction_pct',
        statBonuses: { agility: 1 },
        value: 0.2,
      },
      {
        id: 'zap_piadoca',
        name: 'Piada no Momento Certo',
        description:
          'Desconcerta inimigos com piadocas: +2 Carisma em Crimes e Desastres.',
        unlockLevel: 3,
        effectType: 'stat_bonus',
        condition: { callCategories: ['crime', 'disaster'] },
        statBonuses: { charisma: 2 },
      },
      {
        id: 'zap_clima_instavel',
        name: 'Tempestade Elétrica',
        description:
          'Invoca chuva e trovões: +2 Combate, +1 Agilidade.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        statBonuses: { combat: 2, agility: 1 },
      },
      {
        id: 'zap_hiper_tempestade',
        name: 'Suprema: Circuito Atmosférico',
        description:
          'Aceleração elétrica máxima: +3 Agilidade, +2 Combate.',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { agility: 3, combat: 2 },
      },
    ],
  },
  {
    id: 'agent_reaver',
    gender: 'other',
    name: 'Reaver',
    codename: 'Reaver',
    title: 'Predador Alienígena Adaptativo',
    faction: 'skyfall',
    portraitPath: '/art/heroes/reaver.png',
    portraitFocus: { x: 50, y: 16, zoom: 1.86 },
    description:
      'Alienígena que se adapta consumindo formas de vida e agregando DNA. Após ingerir humanos, despertou uma consciência ingênua e busca aprender como se controlar e ser mais humano. Carapaça resistente, cauda com lâmina e instintos de caçador — altíssimo Combate, bom Vigor e Agilidade, mas Carisma e Intelecto bem baixos. (Recrutável apenas após derrotar o Boss Reaver!)',
    portraitPlaceholder: {
      initials: 'RV',
      code: 'EXT-04',
      accentColor: '#e11d48',
      secondaryColor: '#7f1d1d',
      emblem: 'claw',
      roleLabel: 'ALIEN / PREDADOR DNA',
    },
    baseStats: {
      combat: 5,
      vigor: 4,
      agility: 3,
      charisma: 0,
      intellect: 1,
    },
    preferredCategories: ['calamity', 'terrorism'],
    recruitCost: 2400,
    unlockAfterBossId: 'boss_reaver',
    scaleOvrBonusOverTeam: 2,
    abilities: [
      {
        id: 'reaver_carapaca_dna',
        name: 'Passiva: Carapaça Adaptativa',
        description:
          'Placas quitinosas evoluídas absorvem golpes: +1 Vigor e reduz próprio descanso em 20%.',
        unlockLevel: 1,
        effectType: 'rest_reduction_pct',
        statBonuses: { vigor: 1 },
        mimicStyleTag: 'predator',
      },
      {
        id: 'reaver_cauda_lamina',
        name: 'Cauda Lâmina de Carapaça',
        description:
          'Ataque letal com a cauda articulada: +2 Combate em Calamidades, Terrorismo e Crimes.',
        unlockLevel: 3,
        effectType: 'stat_bonus',
        condition: { callCategories: ['calamity', 'terrorism', 'crime'] },
        statBonuses: { combat: 2 },
      },
      {
        id: 'reaver_instinto_cacador',
        name: 'Instintos de Caçador',
        description:
          'Fareja presas e antecipa ataques: -18% deslocamento e +2 Agilidade contra ameaças super-humanas.',
        unlockLevel: 5,
        effectType: 'travel_reduction_pct',
        condition: { callTags: ['superhuman_threat'] },
        statBonuses: { agility: 2 },
        value: 0.18,
      },
      {
        id: 'reaver_humanidade_apex',
        name: 'Suprema: Evolução Consciente',
        description:
          'Reaver aprende a canalizar seu DNA predador para proteger humanos: ignora 1º ferimento, +3 Combate, +2 Vigor.',
        unlockLevel: 10,
        effectType: 'injury_immunity_first',
        statBonuses: { combat: 3, vigor: 2 },
      },
    ],
  },

  // =========================================================================
  // NOVOS RECRUTAS EXCLUSIVOS — OS PIORES (5)
  // =========================================================================
  {
    id: 'agent_cornelio',
    gender: 'male',
    name: 'Cornélio de Souza',
    codename: 'Gigante Cornélio',
    title: 'Tirano de 30 Centímetros',
    faction: 'os_piores',
    portraitPath: '/art/heroes/cornelio.png',
    portraitFocus: { x: 54, y: 17, zoom: 1.78 },
    description:
      'Controla a mente de todos que forem menores que ele em estatura — pena que sua mutação o deixou com apenas 30cm! Odeia heróis e tudo ligado a eles. Completamente tsundere: finge detestar elogios, mas adora ser bajulado.',
    portraitPlaceholder: {
      initials: 'GC',
      code: 'PIO-06',
      accentColor: '#ea580c',
      secondaryColor: '#431407',
      emblem: 'crown',
      roleLabel: '30CM / TSUNDERE',
    },
    baseStats: { combat: 0, vigor: 0, agility: 2, charisma: 1, intellect: 1 },
    preferredCategories: ['crime'],
    recruitCost: 750,
    abilities: [
      {
        id: 'cornelio_tsundere',
        name: 'Passiva: "N-Não Me Elogie!"',
        description: 'Pequeno demais para ser acertado facilmente: +1 Agilidade e reduz tempo de execução em 10%.',
        unlockLevel: 1,
        effectType: 'work_reduction_pct',
        value: 0.1,
        statBonuses: { agility: 1 },
      },
      {
        id: 'cornelio_infiltracao',
        name: 'Acesso de 30 Centímetros',
        description: 'Entra por frestas e dutos impossíveis: +2 Intelecto em Crimes e Desastres.',
        unlockLevel: 3,
        effectType: 'stat_bonus',
        condition: { callCategories: ['crime', 'disaster'] },
        statBonuses: { intellect: 2 },
      },
      {
        id: 'cornelio_controle_mini',
        name: 'Domínio de Criaturas Menores',
        description: 'Recruta enxames e animais pequenos da cidade: +2 Carisma.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        statBonuses: { charisma: 2 },
      },
      {
        id: 'cornelio_pequeno_tirano',
        name: 'Suprema: Ego Colossal de 30cm',
        description: 'Finalmente provando que tamanho não importa: +3 Agilidade, +2 Carisma!',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { agility: 3, charisma: 2 },
      },
    ],
  },
  {
    id: 'agent_espremedor',
    gender: 'male',
    name: 'Jeremy Sniles',
    codename: 'Espremedor',
    title: 'Mestre dos Dedões Gigantes',
    faction: 'os_piores',
    portraitPath: '/art/heroes/espremedor.png',
    portraitFocus: { x: 47, y: 19, zoom: 1.65 },
    description:
      'Controla tamanho e largura dos dedões das mãos e pés para espremer inimigos como cravos! Engraçado e descolado, mas no seu debut um vilão riu tanto que poupou sua vida. Sonha em finalmente ser levado a sério.',
    portraitPlaceholder: {
      initials: 'JS',
      code: 'PIO-07',
      accentColor: '#f97316',
      secondaryColor: '#991b1b',
      emblem: 'thumb',
      roleLabel: 'DEDÕES / CARISMA',
    },
    baseStats: { combat: 1, vigor: 1, agility: 0, charisma: 2, intellect: 0 },
    preferredCategories: ['crime', 'disaster'],
    recruitCost: 780,
    abilities: [
      {
        id: 'espremedor_dedao',
        name: 'Passiva: Dedão Telescópico',
        description: 'Desconcerta vilões que subestimam o poder ridículo dele: +1 Combate e +1 Carisma.',
        unlockLevel: 1,
        effectType: 'stat_bonus',
        statBonuses: { combat: 1, charisma: 1 },
      },
      {
        id: 'espremedor_cravo',
        name: 'Pressão de Cravo',
        description: 'Imobiliza alvos com pinça gigante de dedões: +2 Combate em Crimes e Terrorismo.',
        unlockLevel: 3,
        effectType: 'stat_bonus',
        condition: { callCategories: ['crime', 'terrorism'] },
        statBonuses: { combat: 2 },
      },
      {
        id: 'espremedor_serio',
        name: '"Me Levem a Sério!"',
        description: 'Determinação genuína inspira o grupo: +2 Vigor.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        statBonuses: { vigor: 2 },
      },
      {
        id: 'espremedor_supremo',
        name: 'Suprema: Respeito Esmagador',
        description: 'Ninguém ri mais do Espremedor: +3 Combate, +2 Vigor!',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 3, vigor: 2 },
      },
    ],
  },
  {
    id: 'agent_remix',
    gender: 'female',
    name: 'Carmen Tulipp',
    codename: 'Remix',
    title: 'Voz Supersônica Gaguejante',
    faction: 'os_piores',
    portraitPath: '/art/heroes/remix.png',
    portraitFocus: { x: 54, y: 19, zoom: 1.72 },
    description:
      'Possui um poder de voz supersônica devastador — mas apenas quando consegue concluir uma frase completa, algo praticamente impossível porque a gagueira crônica a impede de finalizar qualquer frase, sempre deixando um pedaço faltando no final.',
    portraitPlaceholder: {
      initials: 'CT',
      code: 'PIO-08',
      accentColor: '#ec4899',
      secondaryColor: '#831843',
      emblem: 'mic',
      roleLabel: 'VOZ / GAGUEIRA',
    },
    baseStats: { combat: 1, vigor: 1, agility: 1, charisma: 1, intellect: 1 },
    preferredCategories: ['disaster', 'crime'],
    recruitCost: 820,
    unlockAfterShift: 2,
    abilities: [
      {
        id: 'remix_ritmo',
        name: 'Passiva: Gagueira Rítmica',
        description: 'As sílabas repetidas criam pulsos acústicos imprevisíveis: +1 Carisma.',
        unlockLevel: 1,
        effectType: 'stat_bonus',
        statBonuses: { charisma: 1 },
      },
      {
        id: 'remix_eco',
        name: 'Eco Entrecortado',
        description: 'Usa rimas curtas para soltar rajadas sônicas parciais: +2 Combate e +1 Agilidade.',
        unlockLevel: 3,
        effectType: 'stat_bonus',
        statBonuses: { combat: 2, agility: 1 },
      },
      {
        id: 'remix_respiracao',
        name: 'Treino de Fonoaudiologia',
        description: 'Consegue emplacar frases curtas sob pressão: +2 Combate.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        statBonuses: { combat: 2 },
      },
      {
        id: 'remix_frase_completa',
        name: 'Suprema: FRASE COMPLETA SUPERSÔNICA!',
        description: 'Carmen pronuncia uma frase inteira sem gaguejar — onda acústica colossal: +4 Combate, +2 Carisma!',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 4, charisma: 2 },
      },
    ],
  },
  {
    id: 'agent_ervas',
    gender: 'male',
    refusesWomen: true,
    name: 'Ernesto Raimundo Venceslau Armando da Silva',
    codename: 'E.R.V.A.S.',
    title: 'Colosso & Maya (Papagaia Telepata)',
    faction: 'os_piores',
    portraitPath: '/art/heroes/ervas.png',
    portraitFocus: { x: 58, y: 17, zoom: 1.52 },
    description:
      'Grandão e fortão cuja única frase que sabe falar e repete constantemente é seu próprio nome completo ("Ernesto Raimundo Venceslau Armando da Silva.") e desenvolveu pavor de mulheres pela mutação. Sua fiel escudeira — uma papagaia mutante telepata chamada Maya — fala em voz alta tudo o que Ernesto realmente pensa!',
    portraitPlaceholder: {
      initials: 'ER',
      code: 'PIO-09',
      accentColor: '#65a30d',
      secondaryColor: '#365314',
      emblem: 'parrot',
      roleLabel: 'FORÇA / MAYA',
    },
    baseStats: { combat: 2, vigor: 2, agility: 0, charisma: 0, intellect: 0 },
    preferredCategories: ['disaster', 'terrorism'],
    recruitCost: 850,
    unlockAfterShift: 4,
    abilities: [
      {
        id: 'ervas_papagaia',
        name: 'Passiva: Maya, Papagaia Telepata',
        description: 'Maya traduz as intenções gentis de Ernesto: +1 Intelecto e +1 Carisma em equipe.',
        unlockLevel: 1,
        effectType: 'stat_bonus',
        statBonuses: { intellect: 1, charisma: 1 },
      },
      {
        id: 'ervas_muralha',
        name: 'Muralha "E.R.V.A.S.!"',
        description: 'Bloqueia ameaças com o próprio corpo: +2 Vigor e ignora o 1º ferimento do turno.',
        unlockLevel: 3,
        effectType: 'injury_immunity_first',
        statBonuses: { vigor: 2 },
      },
      {
        id: 'ervas_coragem',
        name: 'Conselho da Maya',
        description: 'Encorajado pela papagaia Maya, dá tudo de si: +2 Combate, +2 Vigor.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        statBonuses: { combat: 2, vigor: 2 },
      },
      {
        id: 'ervas_supremo',
        name: 'Suprema: "E.R.V.A.S.!!" ABSOLUTO',
        description: 'Supera seus medos para proteger o time inteiro: +3 Combate, +3 Vigor!',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 3, vigor: 3 },
      },
    ],
  },
  {
    id: 'agent_focototal',
    gender: 'male',
    name: 'Luke Kennet',
    codename: 'Foco Total',
    title: 'Raio Desintegrador Vesgo',
    faction: 'os_piores',
    portraitPath: '/art/heroes/focototal.png',
    portraitFocus: { x: 47, y: 16, zoom: 1.82 },
    description:
      'Seus olhos disparam raios desintegrativos devastadores — mas apenas quando ambos olham na mesma direção, o que quase nunca acontece porque ele é vesgo.',
    portraitPlaceholder: {
      initials: 'LK',
      code: 'PIO-10',
      accentColor: '#a855f7',
      secondaryColor: '#3b0764',
      emblem: 'eye',
      roleLabel: 'DESINTEGRAÇÃO / VESGO',
    },
    baseStats: { combat: 1, vigor: 0, agility: 2, charisma: 0, intellect: 1 },
    preferredCategories: ['terrorism', 'calamity'],
    recruitCost: 840,
    unlockAfterShift: 5,
    abilities: [
      {
        id: 'foco_divergente',
        name: 'Passiva: Visão Periférica Dupla',
        description: 'Cada olho vigia um lado do quarteirão: +1 Agilidade e +1 Intelecto.',
        unlockLevel: 1,
        effectType: 'stat_bonus',
        statBonuses: { agility: 1, intellect: 1 },
      },
      {
        id: 'foco_acidental',
        name: 'Feixe Acidental',
        description: 'Quando a cobertura é baixa (<65%), os olhos alinham por 1 segundo e pulverizam o obstáculo!',
        unlockLevel: 3,
        effectType: 'low_coverage_chaos',
        value: 0.14,
      },
      {
        id: 'foco_lente',
        name: 'Óculos Prismáticos da VICA',
        description: 'Lentes experimentais canalizam os feixes: +3 Combate em Terrorismo e Calamidades.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        condition: { callCategories: ['terrorism', 'calamity'] },
        statBonuses: { combat: 3 },
      },
      {
        id: 'foco_alinhamento',
        name: 'Suprema: ALINHAMENTO OCULAR PERFEITO',
        description: 'Ambos os olhos convergem no alvo — desintegração pura: +5 Combate!',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 5 },
      },
    ],
  },

  // =========================================================================
  // NOVOS RECRUTAS EXCLUSIVOS — CAMPANHA SKYFALL (4)
  // =========================================================================
  {
    id: 'agent_hai',
    gender: 'male',
    name: 'Hai Nguyen',
    codename: 'Dumbell',
    title: 'Manipulador de Massa Sem Limites',
    faction: 'skyfall',
    portraitPath: '/art/heroes/dumbell.png',
    portraitFocus: { x: 50, y: 17, zoom: 1.8 },
    description:
      'Manipula indefinidamente a massa de qualquer coisa que tocar (inclusive a si mesmo, pessoas e objetos). Especialista em resgate urbano e selvagem — é super bem-humorado, encara o campo como um playground e vive quebrando a quarta parede comentando o próprio jogo!',
    portraitPlaceholder: {
      initials: 'HN',
      code: 'SKY-07',
      accentColor: '#84cc16',
      secondaryColor: '#365314',
      emblem: 'mass',
      roleLabel: 'MASSA / RESGATE',
    },
    baseStats: { combat: 2, vigor: 3, agility: 2, charisma: 1, intellect: 1 },
    preferredCategories: ['disaster', 'calamity'],
    recruitCost: 1450,
    abilities: [
      {
        id: 'hai_massa_toque',
        name: 'Passiva: Toque de Massa Variável',
        description: 'Deixa escombros leves como pluma em Desastres/Resgates: +2 Vigor e -15% execução.',
        unlockLevel: 1,
        effectType: 'work_reduction_pct',
        condition: { callCategories: ['disaster'] },
        statBonuses: { vigor: 2 },
        value: 0.15,
      },
      {
        id: 'hai_playground',
        name: 'Playground Urbano & Selvagem',
        description: 'Usa o ambiente inteiro como brinquedo tático: +1 Agilidade, +1 Combate e -15% deslocamento.',
        unlockLevel: 3,
        effectType: 'travel_reduction_pct',
        statBonuses: { agility: 1, combat: 1 },
        value: 0.15,
      },
      {
        id: 'hai_resgate_pluma',
        name: 'Assistência Peso-Pena',
        description: 'Reduz o peso dos colegas e civis no campo: +1 Vigor à equipe.',
        unlockLevel: 5,
        effectType: 'team_stat_bonus',
        statBonuses: { vigor: 1 },
      },
      {
        id: 'hai_massa_infinita',
        name: 'Suprema: Massa Colossal Indefinida',
        description: 'Nem o próprio Hai sabe o limite: +3 Combate, +3 Vigor!',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 3, vigor: 3 },
      },
    ],
  },
  {
    id: 'agent_ember',
    gender: 'female',
    name: 'Scarlet del Carmo',
    codename: 'Ember',
    title: 'Calorimetria & Chamas',
    faction: 'skyfall',
    portraitPath: '/art/heroes/ember.png',
    portraitFocus: { x: 50, y: 17, zoom: 1.86 },
    description:
      'Capitã das líderes de torcida, ácida e bruta quando necessário (especialmente com homens). Controla a calorimetria, dando ou tirando calor das coisas — e nos níveis altos cria chamas! Viciada em cigarro (pulmão fraco), carrega traumas da irmã mais velha e tem uma quedinha pelo Eddie Blake.',
    portraitPlaceholder: {
      initials: 'SC',
      code: 'SKY-08',
      accentColor: '#ef4444',
      secondaryColor: '#991b1b',
      emblem: 'flame',
      roleLabel: 'CALORIMETRIA / CHAMAS',
    },
    baseStats: { combat: 1, vigor: 2, agility: 2, charisma: 3, intellect: 1 },
    preferredCategories: ['crime', 'disaster'],
    recruitCost: 1500,
    unlockAfterShift: 2,
    abilities: [
      {
        id: 'ember_calorimetria',
        name: 'Passiva: Controle Calorimétrico',
        description: 'Rouba ou injeta calor em equipamentos e inimigos: +1 Combate, +1 Carisma.',
        unlockLevel: 1,
        effectType: 'stat_bonus',
        statBonuses: { combat: 1, charisma: 1 },
      },
      {
        id: 'ember_acida',
        name: '"Você Não Sabe Pelo Que Passei"',
        description: 'Atitude ácida e impiedosa contra ameaças super-humanas: +2 Combate e +1 Agilidade.',
        unlockLevel: 3,
        effectType: 'stat_bonus',
        condition: { callTags: ['superhuman_threat'] },
        statBonuses: { combat: 2, agility: 1 },
      },
      {
        id: 'ember_chamas',
        name: 'Ignição de Chamas',
        description: 'Evolui da calorimetria para criar fogo vivo: +2 Combate, +1 Vigor.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        statBonuses: { combat: 2, vigor: 1 },
      },
      {
        id: 'ember_chama_propria',
        name: 'Suprema: Chama Própria',
        description: '"Eu não sou igual à minha irmã!" — calor solar absoluto sob controle: +3 Combate, +2 Carisma.',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 3, charisma: 2 },
      },
    ],
  },
  {
    id: 'agent_vector',
    gender: 'male',
    name: 'Lee Makarov',
    codename: 'Vector',
    title: 'Velocista & Manipulador de Vetores',
    faction: 'skyfall',
    portraitPath: '/art/heroes/vector.png',
    portraitFocus: { x: 40, y: 23, zoom: 1.72 },
    description:
      'Velocista com treinamento militar capaz de manipular vetores de força e movimento. Possui atributos absurdos, mas inicialmente atua como espião infiltrado (1% de satisfação: sabota missões, ataca aliados e foge pelo mapa) enquanto sua irmã mais nova é mantida refém. Salve-a no 6º turno com ele na equipe para torná-lo um aliado leal de vez!',
    portraitPlaceholder: {
      initials: 'LM',
      code: 'SKY-09',
      accentColor: '#facc15',
      secondaryColor: '#713f12',
      emblem: 'vector',
      roleLabel: 'VETORES / ESPIÃO',
    },
    baseStats: { combat: 6, vigor: 3, agility: 5, charisma: 4, intellect: 2 },
    preferredCategories: ['terrorism', 'calamity'],
    recruitCost: 1950,
    unlockAfterBossId: 'boss_labareda',
    bossLockOnlyInMode: 'skyfall',
    startsAsSpy: true,
    startingLevel: 6,
    abilities: [
      {
        id: 'vector_espiao_vetorial',
        name: 'Passiva: Manipulação Vetorial / Duplo Jogo',
        description:
          'Enquanto espião não-redimido: sabota operações (-18% chance) e pode ferir colegas. Após salvar sua irmã: -25% deslocamento!',
        unlockLevel: 1,
        effectType: 'spy_saboteur',
        value: 0.25,
      },
      {
        id: 'vector_balistico',
        name: 'Velocidade Balística',
        description: 'Redireciona impulsos físicos em alta velocidade: +2 Agilidade e -18% execução.',
        unlockLevel: 3,
        effectType: 'work_reduction_pct',
        statBonuses: { agility: 2 },
        value: 0.18,
      },
      {
        id: 'vector_inversao',
        name: 'Inversão de Impulso',
        description: 'Devolve ataques inimigos com força dobrada: +2 Combate e ignora 1º ferimento do turno.',
        unlockLevel: 5,
        effectType: 'injury_immunity_first',
        statBonuses: { combat: 2 },
      },
      {
        id: 'vector_zero_vetorial',
        name: 'Suprema: Domínio Absoluto de Vetores',
        description: 'Redimido e imparável: +3 Combate, +3 Agilidade!',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 3, agility: 3 },
      },
    ],
  },
  {
    id: 'agent_crow',
    gender: 'female',
    name: 'Nay Rosenfold',
    codename: 'Shifter',
    title: 'Ninja da Tabela Periódica',
    faction: 'skyfall',
    portraitPath: '/art/heroes/shifter.png',
    portraitFocus: { x: 55, y: 21, zoom: 1.84 },
    description:
      'Vinda de uma família rica da União Europeia, combina treinamento ninja de elite, estudo acadêmico intenso e a habilidade de manipular elementos da tabela periódica para sintetizar objetos e armas em campo.',
    portraitPlaceholder: {
      initials: 'NR',
      code: 'SKY-10',
      accentColor: '#cbd5e1',
      secondaryColor: '#334155',
      emblem: 'atom',
      roleLabel: 'ELEMENTOS / NINJA',
    },
    baseStats: { combat: 3, vigor: 2, agility: 3, charisma: 1, intellect: 3 },
    preferredCategories: ['terrorism', 'crime'],
    recruitCost: 2100,
    unlockAfterBossId: 'boss_marshall',
    bossLockOnlyInMode: 'skyfall',
    abilities: [
      {
        id: 'crow_tabela',
        name: 'Passiva: Síntese da Tabela Periódica',
        description: 'Cria o material exato que falta para a missão: cobre +1 na maior lacuna de atributo da equipe.',
        unlockLevel: 1,
        effectType: 'tactical_gap_fill',
        value: 1,
      },
      {
        id: 'crow_titanio',
        name: 'Ninjutsu de Titânio',
        description: 'No Slot 2+ (Flanco), cria armas de liga leve: +2 Combate e -15% execução.',
        unlockLevel: 3,
        effectType: 'work_reduction_pct',
        condition: { minSlotIndex: 1 },
        statBonuses: { combat: 2 },
        value: 0.15,
      },
      {
        id: 'crow_reacao',
        name: 'Reação Química Tática',
        description: 'Neutraliza compostos e blindagens inimigas: +2 Intelecto.',
        unlockLevel: 5,
        effectType: 'stat_bonus',
        statBonuses: { intellect: 2 },
      },
      {
        id: 'crow_transmutacao',
        name: 'Suprema: Transmutação Elementar Plena',
        description: 'Domina todos os elementos conhecidos: +2 Combate, +2 Agilidade, +2 Intelecto.',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 2, agility: 2, intellect: 2 },
      },
    ],
  },

  // =========================================================================
  // NOVO RECRUTA EXCLUSIVO — CAMPANHA SUPERNOVAS (1)
  // =========================================================================
  {
    id: 'agent_kael',
    gender: 'male',
    name: 'Min-Jun Kael',
    codename: 'Kael',
    title: 'Hemocinético Tóxico',
    faction: 'supernovas',
    portraitPath: '/art/heroes/kael.png',
    portraitFocus: { x: 50, y: 17, zoom: 1.82 },
    description:
      'Reservado, quieto e observador. Domina hemocinese de sangue tóxico e ultra-resistente (cria armas letais, envenena inimigos e acelera a própria circulação; regenera apenas cortes leves e perde força a longa distância). Carrega ressentimento profundo do pai ausente — um "alien psicopata" — enquanto uma energia divina materna dorme em seus níveis mais altos.',
    portraitPlaceholder: {
      initials: 'MK',
      code: 'SUP-07',
      accentColor: '#ef4444',
      secondaryColor: '#7f1d1d',
      emblem: 'blood',
      roleLabel: 'HEMOCINESE / TÓXICO',
    },
    baseStats: { combat: 3, vigor: 3, agility: 2, charisma: 0, intellect: 2 },
    preferredCategories: ['terrorism', 'crime'],
    recruitCost: 1650,
    unlockAfterShift: 2,
    abilities: [
      {
        id: 'kael_circulacao',
        name: 'Passiva: Circulação & Sangue Tóxico',
        description: 'Acelera o fluxo sanguíneo em combate próximo: +1 Combate, +1 Vigor e -15% descanso.',
        unlockLevel: 1,
        effectType: 'rest_reduction_pct',
        statBonuses: { combat: 1, vigor: 1 },
      },
      {
        id: 'kael_armas_sangue',
        name: 'Armas de Sangue Endurecido',
        description: 'Forja lâminas letais e envenena alvos de perto: +2 Combate em Crimes/Terrorismo.',
        unlockLevel: 3,
        effectType: 'stat_bonus',
        condition: { callCategories: ['crime', 'terrorism'] },
        statBonuses: { combat: 2 },
      },
      {
        id: 'kael_escudo_hemo',
        name: 'Proteção Sanguínea Resistente',
        description: 'Regeneração ligeira e couraça de sangue: ignora o 1º ferimento do turno e +2 Vigor.',
        unlockLevel: 5,
        effectType: 'injury_immunity_first',
        statBonuses: { vigor: 2 },
      },
      {
        id: 'kael_despertar_divino',
        name: 'Suprema: Herança Divina Materna',
        description: 'A energia divina da mãe desperta e estabiliza o sangue volátil: +3 Combate, +2 Vigor, +2 Intelecto!',
        unlockLevel: 10,
        effectType: 'stat_bonus',
        statBonuses: { combat: 3, vigor: 2, intellect: 2 },
      },
    ],
  },
  {
    id: 'agent_ruptura',
    gender: 'male',
    name: 'Lucas Mendes',
    codename: 'Ruptura',
    title: 'Mutante Instável do HR • Energia & Carne',
    faction: 'supernovas',
    portraitPath: '/art/heroes/ruptura.png',
    portraitFocus: { x: 48, y: 17, zoom: 1.76 },
    description:
      'Adolescente comum que despertou poderes traumáticos no Hospital Regional de Ravensville (HR) e se transformou numa criatura instável de carne e energia mutante. Não é malvado — apenas assustado, confuso e inexperiente, mas de coração gigante quando acolhido pela equipe.',
    portraitPlaceholder: {
      initials: 'RP',
      code: 'SUP-08',
      accentColor: '#f43f5e',
      secondaryColor: '#4c0519',
      emblem: 'rupture',
      roleLabel: 'MUTANTE INSTÁVEL / HR',
    },
    baseStats: { combat: 1, vigor: 3, agility: 1, charisma: 0, intellect: 1 },
    preferredCategories: ['disaster', 'calamity'],
    recruitCost: 550,
    initialSatisfaction: 46,
    abilities: [
      {
        id: 'ruptura_carapaca_instavel',
        name: 'Passiva: Casca de Energia Mutante',
        description:
          'Sua forma mutante absorve impactos pesados: +1 Vigor em Desastres e Calamidades.',
        unlockLevel: 1,
        effectType: 'stat_bonus',
        condition: { callCategories: ['disaster', 'calamity'] },
        statBonuses: { vigor: 1 },
      },
      {
        id: 'ruptura_descarga_panico',
        name: 'Pulso de Ruptura',
        description:
          'Canaliza a energia instável em ondas de choque defensivas: +2 Combate em ocorrências de risco Alto ou Crítico.',
        unlockLevel: 3,
        effectType: 'stat_bonus',
        condition: { riskLevels: ['high', 'critical'] },
        statBonuses: { combat: 2 },
      },
      {
        id: 'ruptura_protecao_grata',
        name: 'Gratidão do Sobrevivente',
        description:
          'Quando acompanhado por colegas, luta para nunca mais machucar inocentes: +1 Vigor e +1 Carisma à equipe.',
        unlockLevel: 5,
        effectType: 'team_stat_bonus',
        condition: { minTeamSize: 2 },
        statBonuses: { vigor: 1, charisma: 1 },
      },
      {
        id: 'ruptura_estabilizacao',
        name: 'Suprema: Forma Estabilizada',
        description:
          'Aprende finalmente a domar a dor e a energia do despertar: ignora 1º ferimento do turno, +2 Combate e +3 Vigor.',
        unlockLevel: 10,
        effectType: 'injury_immunity_first',
        statBonuses: { combat: 2, vigor: 3 },
      },
    ],
  },
  {
    id: 'agent_singularidade',
    gender: 'male',
    name: 'Victor Dexter White',
    codename: 'Singularidade',
    title: 'Dr. White • Cientista Blindado Sem Poderes',
    faction: 'supernovas',
    portraitPath: '/art/heroes/singularidade.png',
    portraitFocus: { x: 56, y: 18, zoom: 1.78 },
    description:
      'Mente brilhante nascida na subferia que aprendeu física, química e medicina lendo jornais antes de ser resgatado por um benfeitor influente. Extremamente amigável, simpático e cauteloso — compensa a ausência de superpoderes com armadura modular e apetrechos científicos de ponta.',
    portraitPlaceholder: {
      initials: 'SG',
      code: 'SUP-09',
      accentColor: '#e0f2fe',
      secondaryColor: '#38bdf8',
      emblem: 'singularity',
      roleLabel: 'DR. WHITE / CIÊNCIA & ARMADURA',
    },
    baseStats: { combat: 2, vigor: 1, agility: 2, charisma: 3, intellect: 4 },
    preferredCategories: ['terrorism', 'disaster', 'calamity'],
    recruitCost: 2100,
    unlockAfterBossId: 'boss_conde_vlad',
    bossLockOnlyInMode: 'supernovas',
    initialSatisfaction: 62,
    abilities: [
      {
        id: 'sing_preparo_cauteloso',
        name: 'Passiva: Preparo Científico',
        description:
          'Sem superpoderes, Dr. White nunca entra sem plano B: reduz tempo de execução em 12% e concede +1 Intelecto à equipe.',
        unlockLevel: 1,
        effectType: 'work_reduction_pct',
        value: 0.12,
        statBonuses: { intellect: 1 },
      },
      {
        id: 'sing_armadura_branca',
        name: 'Armadura Modular Branca',
        description:
          'Sensores médicos e propulsores estabilizados: +2 Vigor e +1 Combate em qualquer ocorrência.',
        unlockLevel: 3,
        effectType: 'stat_bonus',
        statBonuses: { vigor: 2, combat: 1 },
      },
      {
        id: 'sing_diplomacia_cientifica',
        name: 'Rede de Inteligência',
        description:
          'Carisma e contatos adquiridos nos centros de pesquisa: +2 Carisma e +1 Intelecto à equipe quando em dupla ou trio.',
        unlockLevel: 5,
        effectType: 'team_stat_bonus',
        condition: { minTeamSize: 2 },
        statBonuses: { charisma: 2, intellect: 1 },
      },
      {
        id: 'sing_matriz_singularidade',
        name: 'Suprema: Matriz Singularidade',
        description:
          'Auge tecnológico de Victor Dexter White: ignora 1º ferimento do turno e adiciona +2 Intelecto, +2 Combate e +1 Carisma.',
        unlockLevel: 10,
        effectType: 'injury_immunity_first',
        statBonuses: { intellect: 2, combat: 2, charisma: 1 },
      },
    ],
  },
  {
    id: 'agent_wildcard',
    gender: 'male',
    name: 'Nathan Rossi',
    codename: 'Wildcard',
    title: 'Coringa Mimético • Filho de Touchdown & Yatagarasu',
    faction: 'supernovas',
    portraitPath: '/art/heroes/wildcard.png',
    portraitFocus: { x: 50, y: 21, zoom: 1.85 },
    description:
      'Filho de Nick "Touchdown" Rossi e Yuriko "Yatagarasu" Murakami, irmão de Yukari ("Spectra"), sobrinho de Adam ("Void") e neto de Marshall Rossi. Despertou tarde (aos 12 anos) o poder de copiar habilidades por toque e armazenar assinaturas energéticas no seu cinto — "Wildcard" é tanto "coringa" quanto a repescagem da NFL. Muito tímido com colegas de equipe, mas tem empatia sem igual com civis sob o uniforme e postura fria e calculista contra vilões.',
    portraitPlaceholder: {
      initials: 'WC',
      code: 'SUP-10',
      accentColor: '#facc15',
      secondaryColor: '#1e3a8a',
      emblem: 'wildcard',
      roleLabel: 'CORINGA MIMÉTICO / CINTO DE DNA',
    },
    baseStats: { combat: 2, vigor: 2, agility: 1, charisma: 3, intellect: 1 },
    preferredCategories: ['disaster', 'crime', 'calamity'],
    recruitCost: 1850,
    unlockAfterShift: 2,
    initialSatisfaction: 56,
    abilities: [
      {
        id: 'wildcard_assinatura_curinga',
        name: 'Passiva: Assinatura Curinga',
        description:
          'Ativa desde o Nv.0 (única exceção da VICA): Wildcard armazena as assinaturas energéticas dos heróis despachados no mesmo turno que ele. No fim de cada missão (com 1+ aliado), seu cinto seleciona aleatoriamente uma dessas assinaturas, tornando seus atributos básicos idênticos aos do aliado até a próxima missão.',
        unlockLevel: 0,
        effectType: 'wildcard_signature',
        condition: { minTeamSize: 2 },
      },
      {
        id: 'wildcard_efeito_domino',
        name: 'Ativa: Efeito Dominó',
        description:
          'Wildcard toca em um companheiro e reproduz suas características mais marcantes, potencializando temporariamente suas capacidades. Em equipes com 2+ heróis, um aliado aleatório recebe +1 nos seus dois atributos mais elevados durante a missão.',
        unlockLevel: 3,
        effectType: 'wildcard_domino',
        condition: { minTeamSize: 2 },
      },
      {
        id: 'wildcard_copia_perfeita',
        name: 'Ativa: Cópia Perfeita',
        description:
          'Wildcard reproduz completamente a estrutura de atributos de outra pessoa, assumindo temporariamente os mesmos valores atuais de CMB, VIG, AGI, CAR e INT do alvo. Pode copiar personagens que estejam escalados ou na reserva.',
        unlockLevel: 5,
        effectType: 'wildcard_perfect_copy',
      },
      {
        id: 'wildcard_todos_por_um',
        name: 'Suprema: Todos por Um',
        description:
          'Wildcard libera simultaneamente os padrões de poder armazenados em seu cinto. Todos os aliados recebem +1 em todos os atributos durante a missão; em equipes com 4 ou mais heróis, o bônus aumenta para +2 nos dois atributos mais elevados de cada integrante.',
        unlockLevel: 10,
        effectType: 'wildcard_all_for_one',
        condition: { minTeamSize: 2 },
      },
    ],
  },
  {
    id: 'agent_spectra',
    gender: 'female',
    name: 'Yukari Rossi',
    codename: 'Spectra',
    title: 'Telecinética Tática • Filha de Touchdown & Yatagarasu',
    faction: 'supernovas',
    portraitPath: '/art/heroes/spectra.png',
    portraitFocus: { x: 48, y: 24, zoom: 1.85 },
    description:
      'Filha de Nick "Touchdown" Rossi e Yuriko "Yatagarasu" Murakami, irmã de Nathan ("Wildcard"), sobrinha de Adam ("Void") e neta de Marshall Rossi. Cresceu lidando com leitura de mentes descontrolada até dominá-la e evoluir para uma telecinese completa e avassaladora (estilo tático de domínio espacial). Sempre sonhou em ser policial e treinou combate tático/militar com o "Tio Trevor". Extrovertida, leve, animada e especialista em neutralizar chefes.',
    portraitPlaceholder: {
      initials: 'SP',
      code: 'SUP-11',
      accentColor: '#ec4899',
      secondaryColor: '#facc15',
      emblem: 'spectra',
      roleLabel: 'TELECINESE & TÁTICA POLICIAL',
    },
    baseStats: { combat: 2, vigor: 1, agility: 2, charisma: 2, intellect: 2 },
    preferredCategories: ['crime', 'terrorism', 'calamity'],
    recruitCost: 1850,
    unlockAfterShift: 2,
    initialSatisfaction: 60,
    abilities: [
      {
        id: 'spectra_leitura_cognitiva',
        name: 'Passiva: Leitura Cognitiva',
        description:
          'Spectra interpreta pensamentos e intenções alheias, antecipando ameaças antes que aconteçam: +10% de chance de sucesso em qualquer missão com risco de falha (e antecipa golpes de Chefes na Aeronave).',
        unlockLevel: 1,
        effectType: 'success_chance_flat',
        value: 0.1,
      },
      {
        id: 'spectra_supressao_telecinetica',
        name: 'Ativa: Supressão Telecinética',
        description:
          'Utilizando sua telecinese, Spectra restringe movimentos ofensivos e mobilidade dos adversários em missões de combate ou confrontos contra chefes: inimigos sofrem -2 Combate e -1 Agilidade.',
        unlockLevel: 3,
        effectType: 'enemy_stat_debuff',
        condition: { callCategories: ['crime', 'terrorism', 'calamity'] },
        statBonuses: { combat: -2, agility: -1 },
      },
      {
        id: 'spectra_campo_contencao',
        name: 'Ativa: Campo de Contenção',
        description:
          'Spectra cria um campo telecinético ao redor dos companheiros, desviando projéteis e amortecendo impactos: +2 Vigor e +1 Combate para toda a equipe (2+ heróis) e escudo telecinético contra Chefes.',
        unlockLevel: 5,
        effectType: 'team_stat_bonus',
        condition: { minTeamSize: 2 },
        statBonuses: { vigor: 2, combat: 1 },
      },
      {
        id: 'spectra_controle_absoluto',
        name: 'Suprema: Controle Absoluto',
        description:
          'Spectra domina todo o ambiente em combates contra chefes ou missões de alto risco: a equipe recebe +2 Intelecto e +2 Combate enquanto os inimigos sofrem -2 Combate e -2 Agilidade.',
        unlockLevel: 10,
        effectType: 'boss_field_control',
        condition: { riskLevels: ['high', 'critical'] },
        statBonuses: { intellect: 2, combat: 2 },
      },
    ],
  },
];

/** Campanha Skyfall inicia com 5 heróis — Yatagarasu e Reaver desbloqueiam após seus Boss Fights! */
export const SKYFALL_STARTING_IDS = [
  'agent_nick',
  'agent_eddie',
  'agent_sofia',
  'agent_trevor',
  'agent_cygni',
] as const;

export const SUPERNOVAS_STARTING_IDS = [
  'agent_tyler',
  'agent_onfire',
  'agent_antonella',
  'agent_cyberpunk',
  'agent_void',
  'agent_echolight',
] as const;

export const OS_PIORES_STARTING_IDS = [
  'agent_latex',
  'agent_pedro',
  'agent_zumbi',
  'agent_vladimpala',
  'agent_headshot',
] as const;

export const CAMPAIGN_PRESETS: readonly CampaignPresetDefinition[] = [
  {
    id: 'skyfall',
    name: 'Campanha Skyfall',
    bannerPath: '/art/campaigns/skyfall.jpg',
    tagline: 'Esquadrão Principal VICA • 5 Iniciais • 6 Chefões Exclusivos',
    difficultyLabel: 'Padrão',
    description:
      'Conta a história de como um bando de adolescentes, guiados por um agente secreto experiente, se tornaram os heróis mais conhecidos da Terra, num mundo que tinha recém sido agraciado com Super Poderes. Mutações essas provenientes de um Meteoro que aterrissou na Terra!',
    startingHeroIds: SKYFALL_STARTING_IDS,
    teamSize: 5,
  },
  {
    id: 'supernovas',
    name: 'Campanha Supernovas',
    bannerPath: '/art/campaigns/supernovas.jpg',
    tagline: 'Nova Geração • 6 Heróis • 10 Chefões Próprios (Turnos 1–30)',
    difficultyLabel: 'Tática',
    description:
      'Muitos anos depois da Campanha Skyfall, essa equipe é composta por descendentes dos heróis da Skyfall, além de jovens promissores! Enquanto toda a equipe Skyfall está lidando com ameaças interplanetárias, esses jovens vão ter que se provar dignos de proteger a Terra.',
    startingHeroIds: SUPERNOVAS_STARTING_IDS,
    teamSize: 6,
  },
  {
    id: 'os_piores',
    name: 'Campanha Os Piores',
    bannerPath: '/art/campaigns/os_piores.jpg',
    tagline: 'MODO DIFÍCIL • Caos & Redenção • Chefões Aleatórios',
    difficultyLabel: 'Difícil',
    description:
      'Um grupo excêntrico de super-humanos, em sua maioria com poderes inúteis, luta para se tornar uma equipe funcional, serem respeitados e fazer o bem. Era pra ser uma experiência de comédia e desenvolvimento de personagens... mas o time é muito... muito... ruim...',
    startingHeroIds: OS_PIORES_STARTING_IDS,
    teamSize: 5,
  },
  {
    id: 'random',
    name: 'Campanha Aleatória',
    bannerPath: '/art/campaigns/random.jpg',
    tagline: 'Modo Hardcore Infinito • Recrutamento Aleatório (OVR)',
    difficultyLabel: 'Hardcore',
    description:
      'Modo hardcore e infinito do game. Comece com um time aleatório e gaste seus recursos para recrutar aleatoriamente personagens pra equipe! É a experiência mais desafiadora e perder pra um boss aqui é GAME-OVER!',
    teamSize: 5,
  },
  {
    id: 'custom',
    name: 'Campanha Livre',
    bannerPath: '/art/campaigns/custom.jpg',
    tagline: 'Monte Seu Esquadrão • Liberdade Total',
    difficultyLabel: 'Livre',
    description:
      'Aqui você vai poder jogar com os personagens que quiser, todos ficam liberados para serem recrutados. É o modo que te dá a maior liberdade de todas, nele você também pode enfrentar todos os bosses.',
    teamSize: 5,
  },
];

export const VICA_HEROES: readonly AgentDefinition[] = SKYFALL_STARTING_IDS.map(
  (id) => ALL_VICA_HEROES.find((h) => h.id === id)!,
);

export function getHeroById(id: string): AgentDefinition | undefined {
  return ALL_VICA_HEROES.find((h) => h.id === id);
}
