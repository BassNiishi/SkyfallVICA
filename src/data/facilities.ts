import type { FacilityDefinition, FacilityId, FacilityLevels } from '../game/models/types';

/**
 * Instalações reformuladas da Base VICA (Níveis 1 a 5):
 * - REGRA ESTRITA: Nenhuma instalação concede 2 bônus diferentes (cada uma foca em 1 única ação!).
 * - Inclui 3 instalações dedicadas novas:
 *   1) Arena de Treinamento Off-Turno (XP passivo mesmo fora do turno)
 *   2) Laboratório de Aprimoramento Tático (ganhar Pontos de Atributo entre turnos)
 *   3) Gabinete de Relações & Convivência (mais interações do Operador entre turnos)
 * - Expansão de Efetivo Operacional ampliada até +5 agentes (até 10 ativos/turno) com preços maiores!
 */
export const VICA_FACILITIES: readonly FacilityDefinition[] = [
  {
    id: 'training_center',
    name: 'Centro de Treinamento',
    icon: '🎯',
    categoryLabel: 'Progressão em Campo (XP)',
    description: 'Simuladores táticos focados exclusivamente em ampliar o XP obtido nas missões.',
    levels: [
      { level: 1, cost: 750, summary: '+6% XP em todas as missões concluídas.' },
      { level: 2, cost: 1450, summary: '+12% XP em todas as missões concluídas.' },
      { level: 3, cost: 2400, summary: '+19% XP em todas as missões concluídas.' },
      { level: 4, cost: 3600, summary: '+26% XP em todas as missões concluídas.' },
      { level: 5, cost: 5200, summary: '+35% XP em todas as missões concluídas.' },
    ],
  },
  {
    id: 'offline_dojo',
    name: 'Arena de Treinamento Off-Turno',
    icon: '🥋',
    categoryLabel: 'XP Passivo (Fora do Turno)',
    description:
      'Sala de treino automatizada dedicada exclusivamente a conceder XP para heróis que ficaram fora da escala do turno.',
    levels: [
      { level: 1, cost: 850, summary: '+60 XP automático ao fim do turno para heróis fora da escala.' },
      { level: 2, cost: 1650, summary: '+125 XP automático ao fim do turno para heróis fora da escala.' },
      { level: 3, cost: 2700, summary: '+195 XP automático ao fim do turno para heróis fora da escala.' },
      { level: 4, cost: 4000, summary: '+275 XP automático ao fim do turno para heróis fora da escala.' },
      { level: 5, cost: 5600, summary: '+360 XP automático ao fim do turno para heróis fora da escala.' },
    ],
  },
  {
    id: 'stat_lab',
    name: 'Laboratório de Aprimoramento Tático',
    icon: '🧬',
    categoryLabel: 'Pontos de Atributo',
    description:
      'Unidade de bio-calibração de altíssimo custo dedicada exclusivamente a gerar Pontos de Atributo extras entre turnos. Inicialmente limitado ao Nível 1 — os níveis 2, 3, 4 e 5 liberam ao enfrentar os Bosses dos Turnos 6, 9, 12 e 15.',
    levels: [
      { level: 1, cost: 2200, summary: '1 treino de +1 Ponto de Atributo disponível por intervalo.' },
      {
        level: 2,
        cost: 4500,
        requiredBossShift: 6,
        summary: '2 treinos de +1 Ponto de Atributo por intervalo (libera ao enfrentar o Boss do Turno 6).',
      },
      {
        level: 3,
        cost: 7200,
        requiredBossShift: 9,
        summary: '3 treinos de +1 Ponto de Atributo por intervalo (libera ao enfrentar o Boss do Turno 9).',
      },
      {
        level: 4,
        cost: 10500,
        requiredBossShift: 12,
        summary: '4 treinos de +1 Ponto de Atributo por intervalo (libera ao enfrentar o Boss do Turno 12).',
      },
      {
        level: 5,
        cost: 14500,
        requiredBossShift: 15,
        summary: '5 treinos de +1 Ponto de Atributo por intervalo (libera ao enfrentar o Boss do Turno 15).',
      },
    ],
  },
  {
    id: 'social_hub',
    name: 'Gabinete de Relações & Convivência',
    icon: '💬',
    categoryLabel: 'Interações Entre Turnos',
    description:
      'Sala dedicada exclusivamente a ampliar o número de conversas individuais que o Operador pode ter com heróis entre turnos.',
    levels: [
      { level: 1, cost: 650, summary: '+1 interação extra do Operador entre turnos.' },
      { level: 2, cost: 1300, summary: '+2 interações extras do Operador entre turnos.' },
      { level: 3, cost: 2200, summary: '+3 interações extras do Operador entre turnos.' },
      { level: 4, cost: 3300, summary: '+4 interações extras do Operador entre turnos.' },
      { level: 5, cost: 4700, summary: '+5 interações extras do Operador entre turnos.' },
    ],
  },
  {
    id: 'intel_scouting',
    name: 'Setor de Inteligência & Triagem',
    icon: '🔍',
    categoryLabel: 'Inteligência de Recrutamento',
    description:
      'Divisão secreta dedicada exclusivamente a descriptografar dossiês de candidatos a recrutamento — revelando OVR, atributos, habilidades e alertas comportamentais ocultos.',
    levels: [
      {
        level: 1,
        cost: 750,
        summary: 'Revela OVR, raridade, nível inicial e o maior atributo de cada candidato no recrutamento.',
      },
      {
        level: 2,
        cost: 1500,
        summary: 'Revela todos os 5 atributos (CMB, VIG, AGI, CAR, INT) dos candidatos a contratar.',
      },
      {
        level: 3,
        cost: 2500,
        summary: 'Revela também as habilidades iniciais (Nv.1 e Nv.3) dos candidatos.',
      },
      {
        level: 4,
        cost: 3800,
        summary: 'Revela todas as 4 habilidades (Nv.1, Nv.3, Nv.5 e Suprema Nv.10) dos candidatos.',
      },
      {
        level: 5,
        cost: 5400,
        summary:
          'Dossiê Completo VICA: revela também perfil psicológico, lealdade inicial, especialidades e alertas ocultos (espião, fobia, caos, etc.).',
      },
    ],
  },
  {
    id: 'lounge',
    name: 'Área de Lazer',
    icon: '🛋',
    categoryLabel: 'Moral & Satisfação',
    description: 'Espaço de convivência focado exclusivamente na recuperação de satisfação entre turnos.',
    levels: [
      { level: 1, cost: 650, summary: '+4 Satisfação para o elenco ao encerrar cada turno.' },
      { level: 2, cost: 1350, summary: '+7 Satisfação para o elenco ao encerrar cada turno.' },
      { level: 3, cost: 2300, summary: '+11 Satisfação para o elenco ao encerrar cada turno.' },
      { level: 4, cost: 3500, summary: '+15 Satisfação para o elenco ao encerrar cada turno.' },
      { level: 5, cost: 5000, summary: '+20 Satisfação para o elenco ao encerrar cada turno.' },
    ],
  },
  {
    id: 'rest_quarters',
    name: 'Alojamento de Recuperação',
    icon: '🛏',
    categoryLabel: 'Descanso Pós-Missão',
    description: 'Dormitórios isolados que reduzem exclusivamente o tempo de descanso após ocorrências.',
    levels: [
      { level: 1, cost: 700, summary: '-8% tempo de descanso pós-missão.' },
      { level: 2, cost: 1400, summary: '-15% tempo de descanso pós-missão.' },
      { level: 3, cost: 2350, summary: '-22% tempo de descanso pós-missão.' },
      { level: 4, cost: 3500, summary: '-29% tempo de descanso pós-missão.' },
      { level: 5, cost: 4900, summary: '-36% tempo de descanso pós-missão.' },
    ],
  },
  {
    id: 'medbay',
    name: 'Ala Médica VICA',
    icon: '✚',
    categoryLabel: 'Saúde & Ferimentos',
    description: 'Unidade biomédica dedicada exclusivamente ao tratamento gratuito de ferimentos na Base.',
    levels: [
      { level: 1, cost: 800, summary: 'Libera cura gratuita de agentes Feridos (Nv.1) no Entre Turnos.' },
      { level: 2, cost: 1600, summary: 'Cura automaticamente agentes Feridos (Nv.1) ao encerrar o turno.' },
      { level: 3, cost: 2700, summary: 'Reabilita gratuitamente até agentes Incapacitados (Nv.2) no Entre Turnos.' },
      { level: 4, cost: 4100, summary: 'Incapacitados (Nv.2) se recuperam para Ferido (Nv.1) já no fim do turno + cura gratuita.' },
      { level: 5, cost: 5900, summary: 'Cura automática completa de todos os feridos e incapacitados ao encerrar o turno.' },
    ],
  },
  {
    id: 'finance_office',
    name: 'Departamento de Contratos',
    icon: '💰',
    categoryLabel: 'Verba VICA',
    description: 'Auditoria governamental focada exclusivamente em ampliar a verba paga pelas missões.',
    levels: [
      { level: 1, cost: 850, summary: '+6% Verba VICA por missão concluída.' },
      { level: 2, cost: 1700, summary: '+12% Verba VICA por missão concluída.' },
      { level: 3, cost: 2800, summary: '+19% Verba VICA por missão concluída.' },
      { level: 4, cost: 4200, summary: '+26% Verba VICA por missão concluída.' },
      { level: 5, cost: 6000, summary: '+34% Verba VICA por missão concluída.' },
    ],
  },
  {
    id: 'hangar',
    name: 'Hangar de Deslocamento',
    icon: '🚁',
    categoryLabel: 'Mobilidade',
    description: 'Aeronaves leves de resposta rápida que encurtam exclusivamente o tempo de viagem.',
    levels: [
      { level: 1, cost: 720, summary: '-7% tempo de deslocamento até as ocorrências.' },
      { level: 2, cost: 1450, summary: '-14% tempo de deslocamento até as ocorrências.' },
      { level: 3, cost: 2450, summary: '-21% tempo de deslocamento até as ocorrências.' },
      { level: 4, cost: 3650, summary: '-28% tempo de deslocamento até as ocorrências.' },
      { level: 5, cost: 5100, summary: '-35% tempo de deslocamento até as ocorrências.' },
    ],
  },
  {
    id: 'comms_tower',
    name: 'Torre de Comunicações',
    icon: '📡',
    categoryLabel: 'Tempo de Resposta',
    description: 'Triagem antecipada de chamados que estende exclusivamente o prazo (deadline) das ocorrências.',
    levels: [
      { level: 1, cost: 680, summary: '+10s de prazo (deadline) em novas ocorrências.' },
      { level: 2, cost: 1380, summary: '+20s de prazo (deadline) em novas ocorrências.' },
      { level: 3, cost: 2350, summary: '+32s de prazo (deadline) em novas ocorrências.' },
      { level: 4, cost: 3500, summary: '+44s de prazo (deadline) em novas ocorrências.' },
      { level: 5, cost: 4900, summary: '+58s de prazo (deadline) em novas ocorrências.' },
    ],
  },
  {
    id: 'roster_expansion',
    name: 'Expansão de Efetivo Operacional',
    icon: '👥',
    categoryLabel: 'Ativos por Turno (Pós-Turno 6)',
    description:
      'Centro de coordenação ampliado que aumenta exclusivamente a quantidade de agentes ativos que podem ser escalados no turno. Desbloqueia após concluir o Turno 6.',
    minShiftToUnlock: 6,
    levels: [
      { level: 1, cost: 1800, summary: '+1 Agente ativo por turno (até 6 heróis na escala).' },
      { level: 2, cost: 3400, summary: '+2 Agentes ativos por turno (até 7 heróis na escala).' },
      { level: 3, cost: 5400, summary: '+3 Agentes ativos por turno (até 8 heróis na escala).' },
      { level: 4, cost: 7800, summary: '+4 Agentes ativos por turno (até 9 heróis na escala).' },
      { level: 5, cost: 11000, summary: '+5 Agentes ativos por turno (até 10 heróis na escala).' },
    ],
  },
];

export const INITIAL_FACILITIES: FacilityLevels = {
  training_center: 0,
  offline_dojo: 0,
  stat_lab: 0,
  social_hub: 0,
  intel_scouting: 0,
  lounge: 0,
  rest_quarters: 0,
  medbay: 0,
  finance_office: 0,
  hangar: 0,
  comms_tower: 0,
  roster_expansion: 0,
};

export function getFacilityDefinition(id: FacilityId): FacilityDefinition {
  return VICA_FACILITIES.find((f) => f.id === id)!;
}
