import type { SynergyDefinition } from '../game/models/types';

export const VICA_SYNERGIES: readonly SynergyDefinition[] = [
  // Skyfall
  {
    id: 'syn_irmaos_blake',
    name: 'Dinastia Blake',
    description:
      'Eddie e Trevor operam em sincronia intuitiva: +6% de chance de sucesso e -15% de descanso.',
    requiredAgentIds: ['agent_eddie', 'agent_trevor'],
    effect: {
      successChanceFlat: 0.06,
      restReductionPct: 0.15,
    },
  },
  {
    id: 'syn_aco_e_sombra',
    name: 'Aço & Ceifa',
    description:
      'Yuriko e Sofia formam uma dupla devastadora em ameaças de risco Alto ou Crítico: +7% de chance de sucesso.',
    requiredAgentIds: ['agent_yuriko', 'agent_sofia'],
    condition: { riskLevels: ['high', 'critical'] },
    effect: { successChanceFlat: 0.07 },
  },
  {
    id: 'syn_protocolo_contencao',
    name: 'Protocolo de Contenção',
    description:
      'Trevor coordena os pontos cegos para Yuriko: +5% de chance e -10% de execução em Crimes ou Terrorismo.',
    requiredAgentIds: ['agent_trevor', 'agent_yuriko'],
    condition: { callCategories: ['crime', 'terrorism'] },
    effect: { successChanceFlat: 0.05, workReductionPct: 0.1 },
  },
  {
    id: 'syn_espetaculo_urbano',
    name: 'Frente Carismática',
    description:
      'Eddie e Nick acalmam civis em pânico enquanto improvisam: +1 Carisma coletivo e +4% de chance em Desastres.',
    requiredAgentIds: ['agent_eddie', 'agent_nick'],
    condition: { callCategories: ['disaster'] },
    effect: { statBonuses: { charisma: 1 }, successChanceFlat: 0.04 },
  },
  {
    id: 'syn_cerebro_skyfall',
    name: 'Dupla Analítica (General & Cygni)',
    description:
      'Trevor, Davey e a voz de Tate fecham brechas táticas: +1 Intelecto e +4% de chance.',
    requiredAgentIds: ['agent_trevor', 'agent_cygni'],
    effect: { statBonuses: { intellect: 1 }, successChanceFlat: 0.04 },
  },
  {
    id: 'syn_reaver_humanidade',
    name: 'Guia da Humanidade (Touchdown & Reaver)',
    description:
      'Nick ensina Reaver a proteger pessoas em vez de caçar: +2 Combate, +1 Carisma e +7% de chance!',
    requiredAgentIds: ['agent_nick', 'agent_reaver'],
    effect: { statBonuses: { combat: 2, charisma: 1 }, successChanceFlat: 0.07 },
  },
  {
    id: 'syn_reaver_shinigami',
    name: 'Predador & Morte (Reaver & Shinigami Girl)',
    description:
      'Sofia compreende o instinto sombrio de Reaver e o canaliza em risco Alto/Crítico: +2 Combate e +7% chance.',
    requiredAgentIds: ['agent_sofia', 'agent_reaver'],
    condition: { riskLevels: ['high', 'critical'] },
    effect: { statBonuses: { combat: 2 }, successChanceFlat: 0.07 },
  },

  // Supernovas
  {
    id: 'syn_sam_tyler',
    name: 'Irmãos Blake — Proteção',
    description:
      'Sam protege Tyler com hiperfoco e Tyler luta mais focado: +1 Combate, +1 Vigor e +7% de chance.',
    requiredAgentIds: ['agent_onfire', 'agent_tyler'],
    effect: { statBonuses: { combat: 1, vigor: 1 }, successChanceFlat: 0.07 },
  },
  {
    id: 'syn_sam_antonella',
    name: 'Empatia + Performance',
    description:
      'On Fire e Antonella criam uma aura de acolhimento: +2 Carisma e +5% de chance.',
    requiredAgentIds: ['agent_onfire', 'agent_antonella'],
    effect: { statBonuses: { charisma: 2 }, successChanceFlat: 0.05 },
  },
  {
    id: 'syn_tyler_cyberpunk',
    name: 'Quedinha & Tensão Digital',
    description:
      'Cyberpunk se supera no hacking para impressionar Tyler: +2 Intelecto e +6% de chance.',
    requiredAgentIds: ['agent_tyler', 'agent_cyberpunk'],
    effect: { statBonuses: { intellect: 2 }, successChanceFlat: 0.06 },
  },
  {
    id: 'syn_tyler_antonella',
    name: 'Sombra & Palco',
    description:
      'Antonella tira Tyler da própria cabeça e reduz o desgaste mágico dele: +5% chance e -15% descanso.',
    requiredAgentIds: ['agent_tyler', 'agent_antonella'],
    effect: { successChanceFlat: 0.05, restReductionPct: 0.15 },
  },
  {
    id: 'syn_antonella_cyberpunk',
    name: 'Arte & Anarquia',
    description:
      'Performance urbana + invasão digital: +2 Carisma, +1 Intelecto e +5% de chance.',
    requiredAgentIds: ['agent_antonella', 'agent_cyberpunk'],
    effect: { statBonuses: { charisma: 2, intellect: 1 }, successChanceFlat: 0.05 },
  },
  {
    id: 'syn_void_echolight',
    name: 'Veteranos dos Supernovas',
    description:
      'Void e Echolight quase prontos para a liga principal: +1 Combate, +1 Vigor e +5% de chance.',
    requiredAgentIds: ['agent_void', 'agent_echolight'],
    effect: { statBonuses: { combat: 1, vigor: 1 }, successChanceFlat: 0.05 },
  },
  {
    id: 'syn_void_antonella',
    name: 'Ego & Presença de Palco',
    description:
      'Antonella mantém o ego de Adam sob controle: +1 Combate, +1 Carisma e +4% de chance.',
    requiredAgentIds: ['agent_void', 'agent_antonella'],
    effect: { statBonuses: { combat: 1, charisma: 1 }, successChanceFlat: 0.04 },
  },
  {
    id: 'syn_mestra_aprendiz',
    name: 'Mestra & Aprendiz da Morte',
    description:
      'Shinigami Girl e Tyler Blake combinam magia negra suprema: +2 Combate, +1 Intelecto e +8% de chance!',
    requiredAgentIds: ['agent_sofia', 'agent_tyler'],
    effect: { statBonuses: { combat: 2, intellect: 1 }, successChanceFlat: 0.08 },
  },
  {
    id: 'syn_mistshot_frostbite',
    name: 'Teias & Precisão Gélida',
    description:
      'Frostbite prende os alvos em teias de gelo para Mist Shot cravar o disparo: +1 Combate, +1 Agilidade e +6% chance.',
    requiredAgentIds: ['agent_mistshot', 'agent_frostbite'],
    effect: { statBonuses: { combat: 1, agility: 1 }, successChanceFlat: 0.06 },
  },
  {
    id: 'syn_playlist_frostbite',
    name: 'Acrobacia & Batida Urbana',
    description:
      'Frostbite balança nos cabos de gelo no ritmo dos construtos de Playlist: -15% deslocamento e +5% chance!',
    requiredAgentIds: ['agent_eddie', 'agent_frostbite'],
    effect: { travelReductionPct: 0.15, successChanceFlat: 0.05 },
  },
  {
    id: 'syn_tyler_frostbite',
    name: 'Rivalidade Respeitosa',
    description:
      'Tyler e Frostbite competem pra ver quem resolve mais rápido: +2 Combate e +4% chance.',
    requiredAgentIds: ['agent_tyler', 'agent_frostbite'],
    effect: { statBonuses: { combat: 2 }, successChanceFlat: 0.04 },
  },
  {
    id: 'syn_void_zap_conflito',
    name: 'Conflito: Ódio ao Pirralho',
    description:
      'Adam (Void) não suporta a hiperatividade do Zero (Zap): -6% de chance de sucesso pelo atrito em campo!',
    requiredAgentIds: ['agent_void', 'agent_zap'],
    effect: { successChanceFlat: -0.06 },
  },

  // Os Piores
  {
    id: 'syn_piores_pedro_headshot',
    name: 'Os Únicos Sensatos dos Piores',
    description:
      'Pedro Pedreiro respeita Robson e chama ele de "Mindset": +1 Intelecto, +1 Carisma e +7% de chance!',
    requiredAgentIds: ['agent_pedro', 'agent_headshot'],
    effect: { statBonuses: { intellect: 1, charisma: 1 }, successChanceFlat: 0.07 },
  },
  {
    id: 'syn_piores_caos_total',
    name: 'Caos Inexplicável dos Piores',
    description:
      'Zumbi Específico + Vladimpala criam uma confusão tão absurda que confunde os inimigos: +6% chance.',
    requiredAgentIds: ['agent_zumbi', 'agent_vladimpala'],
    effect: { successChanceFlat: 0.06 },
  },
  {
    id: 'syn_eddie_ember',
    name: 'Fogo & Frequência (Playlist & Ember)',
    description:
      'Entre flertes ácidos e batidas sonoras, Eddie e Scarlet entram em sintonia explosiva: +2 Carisma, +1 Combate e +6% chance!',
    requiredAgentIds: ['agent_eddie', 'agent_ember'],
    effect: { statBonuses: { charisma: 2, combat: 1 }, successChanceFlat: 0.06 },
  },
  {
    id: 'syn_crow_yuriko',
    name: 'Lâminas & Elementos (Shifter & Yatagarasu)',
    description:
      'Treinamento ninja de elite somado à tabela periódica e composto anti-super: +2 Combate, +1 Intelecto e +7% chance.',
    requiredAgentIds: ['agent_crow', 'agent_yuriko'],
    effect: { statBonuses: { combat: 2, intellect: 1 }, successChanceFlat: 0.07 },
  },
  {
    id: 'syn_hai_nick',
    name: 'Playground de Resgate (Hai & Touchdown)',
    description:
      'Hai zera a massa de escombros enquanto Nick coordena os civis: +2 Vigor e +6% chance em Desastres.',
    requiredAgentIds: ['agent_hai', 'agent_nick'],
    condition: { callCategories: ['disaster'] },
    effect: { statBonuses: { vigor: 2 }, successChanceFlat: 0.06 },
  },
  {
    id: 'syn_kael_tyler',
    name: 'Sangue & Lâmina Negra (Kael & Tyler)',
    description:
      'Dois jovens quietos carregando legados sombrios dos pais: +2 Combate, +1 Vigor e +7% chance!',
    requiredAgentIds: ['agent_kael', 'agent_tyler'],
    effect: { statBonuses: { combat: 2, vigor: 1 }, successChanceFlat: 0.07 },
  },
  {
    id: 'syn_ervas_headshot',
    name: 'Papagaia & Mindset (E.R.V.A.S. & Headshot)',
    description:
      'A papagaia telepata traduz os planos de Robson enquanto Ernesto segura a linha: +2 Vigor, +1 Intelecto e +7% chance!',
    requiredAgentIds: ['agent_ervas', 'agent_headshot'],
    effect: { statBonuses: { vigor: 2, intellect: 1 }, successChanceFlat: 0.07 },
  },
  {
    id: 'syn_cornelio_espremedor',
    name: 'Orgulho dos Subestimados (Cornélio & Espremedor)',
    description:
      'Ninguém leva os dois a sério — até tomarem um golpe surpresa: +2 Carisma, +1 Combate e +6% chance!',
    requiredAgentIds: ['agent_cornelio', 'agent_espremedor'],
    effect: { statBonuses: { charisma: 2, combat: 1 }, successChanceFlat: 0.06 },
  },
];
