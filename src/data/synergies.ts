import type { SynergyDefinition } from '../game/models/types';

/**
 * Regras oficiais de Sinergia VICA:
 * 1) Heróis precisam se conhecer primeiro — todas as sinergias positivas exigem >= 35 pontos de afinidade (Nv.1),
 *    evoluindo em 68+ (Nv.2) e 95+ (Nv.3), com velocidade e escala influenciadas pela personalidade e interações!
 * 2) Exclusão estrita: cada sinergia concede OU Taxa de Acerto ('chance': Nv.1 +8%, Nv.2 +12–14%, Nv.3 +16–18%)
 *    OU Atributos ('stats': Nv.1 +1, Nv.2 +2, Nv.3 +3 MÁXIMO) — NUNCA ambos ao mesmo tempo!
 */
export const VICA_SYNERGIES: readonly SynergyDefinition[] = [
  // Skyfall
  {
    id: 'syn_irmaos_blake',
    name: 'Dinastia Blake',
    description:
      'Eddie e Trevor operam em sincronia intuitiva quando se entendem em campo (Taxa de Acerto: +8% no Nv.1, escalando com afinidade e química).',
    requiredAgentIds: ['agent_eddie', 'agent_trevor'],
    minPairAffinity: 35,
    effect: {
      bonusMode: 'chance',
      restReductionPct: 0.12,
    },
  },
  {
    id: 'syn_aco_e_sombra',
    name: 'Aço & Ceifa',
    description:
      'Yuriko e Sofia formam uma dupla letal em ameaças de risco Alto ou Crítico (Taxa de Acerto: +8% no Nv.1, escalando com vínculo).',
    requiredAgentIds: ['agent_yuriko', 'agent_sofia'],
    minPairAffinity: 35,
    condition: { riskLevels: ['high', 'critical'] },
    effect: { bonusMode: 'chance' },
  },
  {
    id: 'syn_protocolo_contencao',
    name: 'Protocolo de Contenção',
    description:
      'Trevor coordena pontos cegos para Yuriko em Crimes ou Terrorismo (Taxa de Acerto: +8% no Nv.1, escalando com afinidade).',
    requiredAgentIds: ['agent_trevor', 'agent_yuriko'],
    minPairAffinity: 35,
    condition: { callCategories: ['crime', 'terrorism'] },
    effect: { bonusMode: 'chance', workReductionPct: 0.1 },
  },
  {
    id: 'syn_espetaculo_urbano',
    name: 'Frente Carismática',
    description:
      'Eddie e Nick acalmam civis em pânico enquanto improvisam em Desastres (Atributos: +1 Carisma no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_eddie', 'agent_nick'],
    minPairAffinity: 35,
    condition: { callCategories: ['disaster'] },
    effect: { bonusMode: 'stats', primaryStat: 'charisma', secondaryStat: 'agility' },
  },
  {
    id: 'syn_cerebro_skyfall',
    name: 'Dupla Analítica (General & Cygni)',
    description:
      'Trevor, Davey e a voz de Tate fecham brechas táticas (Atributos: +1 Intelecto no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_trevor', 'agent_cygni'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'intellect', secondaryStat: 'vigor' },
  },
  {
    id: 'syn_eddie_ember',
    name: 'Fogo & Frequência (Playlist & Ember)',
    description:
      'A química exclusiva entre Eddie e Scarlet acende o campo (Taxa de Acerto: +8% no Nv.1, escalando com afinidade e romance).',
    requiredAgentIds: ['agent_eddie', 'agent_ember'],
    minPairAffinity: 35,
    effect: { bonusMode: 'chance' },
  },
  {
    id: 'syn_yuriko_nick',
    name: 'Escudo & Lâmina (Touchdown & Yatagarasu)',
    description:
      'A sintonia exclusiva de Nick e Yuriko equilibra liderança e precisão letal (Atributos: +1 Combate no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_yuriko', 'agent_nick'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'combat', secondaryStat: 'agility' },
  },
  {
    id: 'syn_reaver_humanidade',
    name: 'Guia da Humanidade (Touchdown & Reaver)',
    description:
      'Nick ensina Reaver a proteger pessoas em vez de caçar (Atributos: +1 Combate no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_nick', 'agent_reaver'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'combat', secondaryStat: 'charisma' },
  },
  {
    id: 'syn_reaver_shinigami',
    name: 'Predador & Morte (Reaver & Shinigami Girl)',
    description:
      'Sofia canaliza o instinto sombrio de Reaver em risco Alto/Crítico (Taxa de Acerto: +8% no Nv.1, escalando com vínculo).',
    requiredAgentIds: ['agent_sofia', 'agent_reaver'],
    minPairAffinity: 35,
    condition: { riskLevels: ['high', 'critical'] },
    effect: { bonusMode: 'chance' },
  },
  {
    id: 'syn_crow_yuriko',
    name: 'Lâminas & Elementos (Shifter & Yatagarasu)',
    description:
      'Treinamento ninja de elite somado à tabela periódica e composto anti-super (Atributos: +1 Combate no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_crow', 'agent_yuriko'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'combat', secondaryStat: 'intellect' },
  },
  {
    id: 'syn_hai_nick',
    name: 'Playground de Resgate (Dumbell & Touchdown)',
    description:
      'Dumbell zera a massa de escombros fazendo piada enquanto Nick coordena os civis em Desastres (Atributos: +1 Vigor no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_hai', 'agent_nick'],
    minPairAffinity: 35,
    condition: { callCategories: ['disaster'] },
    effect: { bonusMode: 'stats', primaryStat: 'vigor', secondaryStat: 'charisma' },
  },

  // Supernovas
  {
    id: 'syn_sam_tyler',
    name: 'Irmãos Blake — Proteção',
    description:
      'Sam protege Tyler com hiperfoco e Tyler luta mais focado (Atributos: +1 Combate no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_onfire', 'agent_tyler'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'combat', secondaryStat: 'vigor' },
  },
  {
    id: 'syn_sam_antonella',
    name: 'Empatia + Performance',
    description:
      'On Fire e Antonella criam uma aura de acolhimento (Atributos: +1 Carisma no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_onfire', 'agent_antonella'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'charisma', secondaryStat: 'intellect' },
  },
  {
    id: 'syn_tyler_cyberpunk',
    name: 'Quedinha & Tensão Digital',
    description:
      'Cyberpunk se supera no hacking para impressionar Tyler (Atributos: +1 Intelecto no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_tyler', 'agent_cyberpunk'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'intellect', secondaryStat: 'agility' },
  },
  {
    id: 'syn_tyler_antonella',
    name: 'Sombra & Palco',
    description:
      'Antonella tira Tyler da própria cabeça e reduz o desgaste mágico (Taxa de Acerto: +8% no Nv.1, escalando com vínculo).',
    requiredAgentIds: ['agent_tyler', 'agent_antonella'],
    minPairAffinity: 35,
    effect: { bonusMode: 'chance', restReductionPct: 0.12 },
  },
  {
    id: 'syn_antonella_cyberpunk',
    name: 'Arte & Anarquia',
    description:
      'Performance urbana + invasão digital coordenada (Taxa de Acerto: +8% no Nv.1, escalando com afinidade).',
    requiredAgentIds: ['agent_antonella', 'agent_cyberpunk'],
    minPairAffinity: 35,
    effect: { bonusMode: 'chance' },
  },
  {
    id: 'syn_void_echolight',
    name: 'Veteranos dos Supernovas',
    description:
      'Void e Echolight quase prontos para a liga principal (Atributos: +1 Combate no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_void', 'agent_echolight'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'combat', secondaryStat: 'vigor' },
  },
  {
    id: 'syn_void_antonella',
    name: 'Ego & Presença de Palco',
    description:
      'Antonella mantém o ego de Adam sob controle (Atributos: +1 Carisma no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_void', 'agent_antonella'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'charisma', secondaryStat: 'combat' },
  },
  {
    id: 'syn_mestra_aprendiz',
    name: 'Mestra & Discípulo (Shinigami Girl & Tyler Blake)',
    description:
      'Sinergia inata: na mesma missão, Tyler ganha Regeneração Fúnebre (ignora o 1º ferimento do turno) e +25% de XP. Na Boss Fight, cada acerto de habilidade do Tyler aplica 1 Marca da Morte no boss.',
    requiredAgentIds: ['agent_sofia', 'agent_tyler'],
    minPairAffinity: 0,
    effect: { bonusMode: 'chance', successChanceFlat: 0 },
  },
  {
    id: 'syn_mistshot_frostbite',
    name: 'Teias & Precisão Gélida',
    description:
      'Frostbite prende os alvos em teias de gelo para Mist Shot cravar o disparo (Atributos: +1 Combate no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_mistshot', 'agent_frostbite'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'combat', secondaryStat: 'agility' },
  },
  {
    id: 'syn_playlist_frostbite',
    name: 'Acrobacia & Batida Urbana',
    description:
      'Frostbite balança nos cabos de gelo no ritmo dos construtos de Playlist (Taxa de Acerto: +8% no Nv.1 + deslocamento ágil).',
    requiredAgentIds: ['agent_eddie', 'agent_frostbite'],
    minPairAffinity: 35,
    effect: { bonusMode: 'chance', travelReductionPct: 0.12 },
  },
  {
    id: 'syn_tyler_frostbite',
    name: 'Rivalidade Respeitosa',
    description:
      'Tyler e Frostbite competem pra ver quem resolve mais rápido (Atributos: +1 Combate no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_tyler', 'agent_frostbite'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'combat', secondaryStat: 'agility' },
  },
  {
    id: 'syn_kael_tyler',
    name: 'Sangue & Lâmina Negra (Kael & Tyler)',
    description:
      'Dois jovens quietos carregando legados sombrios dos pais (Atributos: +1 Combate no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_kael', 'agent_tyler'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'combat', secondaryStat: 'vigor' },
  },
  {
    id: 'syn_irmaos_rossi',
    name: 'Irmãos Rossi (Wildcard & Spectra)',
    description:
      'Nathan e Yukari unem mimetismo de DNA e controle telecinético em perfeita sintonia (Atributos: +1 Combate no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_wildcard', 'agent_spectra'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'combat', secondaryStat: 'intellect' },
  },
  {
    id: 'syn_spectra_trevor',
    name: 'Escola Tática do Tio Trevor (Spectra & General)',
    description:
      'A disciplina policial/militar ensinada por Trevor encontra a telecinese de Yukari (Taxa de Acerto: +8% no Nv.1).',
    requiredAgentIds: ['agent_spectra', 'agent_trevor'],
    minPairAffinity: 35,
    effect: { bonusMode: 'chance' },
  },
  {
    id: 'syn_wildcard_nick',
    name: 'Repescagem & Capitão (Wildcard & Touchdown)',
    description:
      'Pai e filho mimetizam a equipe em dobro sem deixar a cobrança atrapalhar (Atributos: +1 Carisma no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_wildcard', 'agent_nick'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'charisma', secondaryStat: 'combat' },
  },
  {
    id: 'syn_void_sobrinhos_rossi',
    name: 'Tio & Sobrinha Telecinética (Void & Spectra)',
    description:
      'Gravicinese e telecinese esmagam a mobilidade de qualquer ameaça (Atributos: +1 Combate no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_void', 'agent_spectra'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'combat', secondaryStat: 'vigor' },
  },
  {
    id: 'syn_void_zap_conflito',
    name: 'Conflito: Ódio ao Pirralho',
    description:
      'Adam (Void) não suporta a hiperatividade do Zero (Zap) antes de criarem respeito mútuo: -6% de chance de sucesso!',
    requiredAgentIds: ['agent_void', 'agent_zap'],
    minPairAffinity: 0,
    effect: { bonusMode: 'chance', successChanceFlat: -0.06 },
  },

  // Os Piores
  {
    id: 'syn_piores_pedro_headshot',
    name: 'Os Únicos Sensatos dos Piores',
    description:
      'Pedro Pedreiro respeita Robson e chama ele de "Mindset" (Atributos: +1 Intelecto no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_pedro', 'agent_headshot'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'intellect', secondaryStat: 'charisma' },
  },
  {
    id: 'syn_piores_caos_total',
    name: 'Caos Inexplicável dos Piores',
    description:
      'Zumbi Específico + Vladimpala criam uma confusão tão absurda que desconcerta os inimigos (Taxa de Acerto: +8% no Nv.1).',
    requiredAgentIds: ['agent_zumbi', 'agent_vladimpala'],
    minPairAffinity: 35,
    effect: { bonusMode: 'chance' },
  },
  {
    id: 'syn_sofia_zumbi',
    name: 'Aura da Morte & Morto-Vivo (Shinigami & Zumbi)',
    description:
      'A magia da Morte de Sofia Valentine fortalece Zumbi Específico em missões e Boss Fights (+1 em todos os atributos de Zumbi + afinidade).',
    requiredAgentIds: ['agent_sofia', 'agent_zumbi'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'combat', secondaryStat: 'vigor' },
  },
  {
    id: 'syn_ervas_headshot',
    name: 'Maya & Mindset (E.R.V.A.S. & Headshot)',
    description:
      'A papagaia telepata Maya traduz os planos de Robson enquanto Ernesto segura a linha (Atributos: +1 Vigor no Nv.1 até +3 máx).',
    requiredAgentIds: ['agent_ervas', 'agent_headshot'],
    minPairAffinity: 35,
    effect: { bonusMode: 'stats', primaryStat: 'vigor', secondaryStat: 'intellect' },
  },
  {
    id: 'syn_cornelio_espremedor',
    name: 'Orgulho dos Subestimados (Cornélio & Espremedor)',
    description:
      'Ninguém leva os dois a sério — até tomarem um golpe surpresa (Taxa de Acerto: +8% no Nv.1, escalando com vínculo).',
    requiredAgentIds: ['agent_cornelio', 'agent_espremedor'],
    minPairAffinity: 35,
    effect: { bonusMode: 'chance' },
  },
];
