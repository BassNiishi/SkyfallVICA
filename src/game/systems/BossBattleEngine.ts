import type { BossDefinition } from '../../data/bosses';
import { INITIAL_FACILITIES } from '../../data/facilities';
import { ALL_VICA_HEROES } from '../../data/heroes';
import { VICA_SYNERGIES } from '../../data/synergies';
import {
  clamp,
  computeAffinityMimic,
  getInjuryAdjustedStats,
  getUnlockedAbilities,
} from '../calculations/AgentStatsService';
import { evaluateSynergies } from '../calculations/SynergyService';
import { isAgentSelectable } from '../calculations/TeamBuilder';
import { GAME_CONFIG } from '../config/gameConfig';
import {
  ALL_STAT_KEYS,
  type AgentState,
  type CallInstance,
  type FacilityLevels,
  type NickMimicBreakdown,
  type SlotAssignment,
  type SocialIntelligenceState,
  type StatVector,
  type SynergyDefinition,
} from '../models/types';
import { computeFacilityBonuses } from './FacilityService';
import type { RandomFn } from './ProbabilityResolver';
import {
  getInsubordinationOverrideHint,
  getLoyaltyTier,
  isInsubordinationOverridden,
} from './SatisfactionService';
import {
  generateHeroBossReplies,
  generateVillainBossIntroLines,
} from './SocialIntelligenceEngine';
import { g } from './social/PronounHelper';

export interface BossSquadValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
  activeSynergies: string[];
  activeDispatchPerks: string[];
  nickMimic: NickMimicBreakdown | null;
}

export interface CombatantFrame {
  id: string;
  name: string;
  codename: string;
  hp: number;
  maxHp: number;
  shield: number;
  atb: number;
  stunnedTurns: number;
  alive: boolean;
  slot?: number;
  accentColor?: string;
}

export interface BossFrame {
  id: string;
  name: string;
  codename: string;
  hp: number;
  maxHp: number;
  atb: number;
  phase2: boolean;
  antiSuperStacks: number;
  vulnerableTurns: number;
}

export interface BossBattleLogEntry {
  step: number;
  actorId: string;
  actorName: string;
  side: 'hero' | 'boss' | 'system';
  kind: 'attack' | 'skill' | 'stun' | 'heal' | 'shield' | 'debuff' | 'phase' | 'ko';
  message: string;
  bossState: BossFrame;
  heroesState: CombatantFrame[];
}

export interface BossBattleResult {
  bossId: string;
  bossName: string;
  victory: boolean;
  totalSteps: number;
  participantIds: string[];
  survivingHeroIds: string[];
  downedHeroIds: string[];
  trinityDied?: boolean;
  damageDealtByHero: Record<string, number>;
  stunsSuffered: number;
  activeSynergies: string[];
  activeDispatchPerks: string[];
  nickMimic: NickMimicBreakdown | null;
  injuryImmuneAgentIds: string[];
  timeline: BossBattleLogEntry[];
}

interface InternalHero extends CombatantFrame {
  agent: AgentState;
  slot: number;
  stats: StatVector;
  speed: number;
  damageMultiplier: number;
  critChance: number;
  dodgeChance: number;
  stunResist: number;
  damageReduction: number;
  unlockedIds: Set<string>;
  turnsTaken: number;
  deathSaveAvailable: boolean;
  lifestealRatio: number;
  tauntWeight: number;
  copiedStyle?: string;
}

function makeSyntheticBossCall(boss: BossDefinition): CallInstance {
  return {
    id: `call_${boss.id}`,
    code: boss.code,
    title: boss.name,
    description: boss.description,
    category: 'calamity',
    tags: [...boss.tags],
    sector: { name: boss.locationName, x: 50, y: 50 },
    requirements: { ...boss.stats },
    maxSlots: boss.maxParticipants,
    deadlineSec: 999,
    travelSec: 0,
    workSec: 0,
    risk: 'critical',
    rewards: { ...boss.rewards },
    spawnAtSec: 0,
    status: 'open',
    spawnedAtMs: 0,
    expiresAtMs: 999_000,
    activeDispatchId: null,
  };
}

export function validateBossSquad(
  boss: BossDefinition,
  assignments: SlotAssignment[],
  allAgents: readonly AgentState[],
  synergies: readonly SynergyDefinition[] = VICA_SYNERGIES,
  pairAffinities: Record<string, number> = {},
): BossSquadValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const activeDispatchPerks: string[] = [];
  const agentMap = new Map(allAgents.map((a) => [a.id, a]));

  if (assignments.length === 0) {
    errors.push('Selecione pelo menos 1 herói para o assalto à Aerovane Skyfall.');
    return { valid: false, errors, warnings, activeSynergies: [], activeDispatchPerks, nickMimic: null };
  }

  if (assignments.length > boss.maxParticipants) {
    errors.push(`Este boss permite no máximo ${boss.maxParticipants} heróis simultâneos.`);
  }

  const seen = new Set<string>();
  const ordered = [...assignments].sort((a, b) => a.slot - b.slot);
  const teamAgents: AgentState[] = [];

  for (const entry of ordered) {
    if (seen.has(entry.agentId)) {
      errors.push('Herói duplicado na formação.');
      continue;
    }
    seen.add(entry.agentId);

    const ag = agentMap.get(entry.agentId);
    if (!ag) {
      errors.push('Agente inválido na formação.');
      continue;
    }
    if (!isAgentSelectable(ag)) {
      errors.push(`${ag.codename} não está disponível no momento (em missão, descanso ou ${g(ag, 'incapacitado', 'incapacitada', { situation: 'combat' })}).`);
      continue;
    }

    const loyalty = getLoyaltyTier(ag.satisfaction);
    if (loyalty === 'insubordinate') {
      const ov = isInsubordinationOverridden(ag, ordered, agentMap);
      if (ov.overridden) {
        if (ov.reason) warnings.push(ov.reason);
      } else {
        const hint = getInsubordinationOverrideHint(allAgents, ag.id);
        errors.push(
          `${ag.codename} está ${g(ag, 'Insubordinado', 'Insubordinada', { situation: 'tense' })} (${ag.satisfaction}%) e recusa embarcar (${hint}).`,
        );
      }
    }

    if (ag.injuryLevel === 1) {
      warnings.push(`${ag.codename} entrará ${g(ag, 'ferido', 'ferida', { situation: 'combat' })} (-1 em todos os atributos).`);
    }

    if (ag.refusesWomen) {
      const femaleMates = ordered
        .map((e) => agentMap.get(e.agentId))
        .filter((m): m is AgentState => Boolean(m && m.id !== ag.id && m.gender === 'female'));
      if (femaleMates.length > 0) {
        errors.push(
          `E.R.V.A.S.: "Ernesto Raimundo Venceslau Armando da Silva!" (🦜 Maya: "Ele tem pavor de mulher e não embarca com ${femaleMates.map((f) => f.codename).join(', ')}!")`,
        );
      }
    }

    teamAgents.push(ag);
  }

  const syntheticCall = makeSyntheticBossCall(boss);
  const synRes = evaluateSynergies(
    teamAgents.map((a) => a.id),
    syntheticCall,
    synergies,
    pairAffinities,
    agentMap,
  );

  // Confronto especial de irmãs: Scarlet "Ember" vs Labareda (Ashley Del Carmo)!
  const hasEmberVsLabareda =
    boss.id === 'boss_labareda' && teamAgents.some((a) => a.id === 'agent_ember');
  if (hasEmberVsLabareda) {
    activeDispatchPerks.push(
      '🔥 CONFRONTO DE IRMÃS (Ember vs Blaze): Scarlet absorve calor da irmã Ashley (+35% dano, -30% dano recebido e enfraquece Onda Piroclástica)!',
    );
  }

  // Resumo de habilidades do Dispatch adaptadas para a autobatalha
  let nickMimic: NickMimicBreakdown | null = null;
  for (const entry of ordered) {
    const ag = agentMap.get(entry.agentId);
    if (!ag) continue;
    const unlocked = getUnlockedAbilities(ag);
    for (const ab of unlocked) {
      if (ab.id === 'eddie_drop_frequencia') {
        activeDispatchPerks.push('Playlist — Drop de Frequência: +20% Velocidade ATB para toda a equipe');
      } else if (ab.id === 'eddie_sintonia_palco' && entry.slot === 0) {
        activeDispatchPerks.push('Playlist (Slot 1) — Sintonia de Palco: Barreira Acústica inicial (+18 Escudo)');
      } else if (ab.id === 'yuriko_composto_antisuper' && boss.tags.includes('superhuman_threat')) {
        activeDispatchPerks.push('Yatagarasu — Composto Anti-Super: +35% dano e suprime velocidade/dano do Boss');
      } else if (ab.id === 'yuriko_corte_silencioso' && entry.slot >= 1) {
        activeDispatchPerks.push('Yatagarasu (Slot 2+) — Corte Silencioso: +25% crítico e perfura defesa');
      } else if (ab.id === 'sofia_regeneracao_funebre') {
        activeDispatchPerks.push('Shinigami — Regeneração Fúnebre: cura 10% HP/turno + sobrevive ao 1º golpe fatal');
      } else if (ab.id === 'sofia_transformacao_ceifador') {
        activeDispatchPerks.push('Shinigami — Forma do Cavaleiro: +2 CMB/VIG + 25% drenagem de vida');
      } else if (ab.id === 'trevor_comando_tatico' && entry.slot === 0 && teamAgents.length >= 2) {
        activeDispatchPerks.push('General (Slot 1) — Comando Tático: +1 CMB/INT e +15% resistência a Stun para todos');
      } else if (ab.id === 'trevor_apetrechos_vica') {
        activeDispatchPerks.push('General — Arsenal de Apetrechos: cura aliados e aplica Vulnerável (+20% dano) no Boss');
      } else if (ab.id === 'nick_mimetismo_equipe' && teamAgents.length >= 2) {
        const mates = teamAgents.filter((t) => t.id !== ag.id);
        nickMimic = computeAffinityMimic(ag, mates, syntheticCall);
        if (nickMimic && nickMimic.tier.level >= 1) {
          activeDispatchPerks.push(
            `Touchdown — Mimetismo (${nickMimic.tier.name}): copia atributos/estilo de ${nickMimic.targetName}`,
          );
        }
      } else if (ab.id === 'nick_discurso_vestiario' && teamAgents.length >= 2) {
        activeDispatchPerks.push('Touchdown — Discurso de Capitão: limpa Stun de aliados e dá +15% dano');
      } else if (ab.id === 'cygni_densidade_variavel') {
        activeDispatchPerks.push('Cygni — Densidade Variável: +1 VIG/AGI e alterna fase para reduzir dano');
      } else if (ab.id === 'tyler_lamina_negra') {
        activeDispatchPerks.push('Tyler Blake — Lâmina Negra: +2 Combate e cortes arcanos contra Boss');
      } else if (ab.id === 'onfire_sinfonia_empatica') {
        activeDispatchPerks.push('On Fire — Sinfonia de Fogo: escudos sonoros e cura empática periódica');
      } else if (ab.id === 'antonella_armadura_grafeno') {
        activeDispatchPerks.push('Antonella Diamant — Armadura de Grafeno: +2 VIG, absorve foco e contra-golpe');
      } else if (ab.id === 'cyberpunk_presenca_digital') {
        activeDispatchPerks.push('Cyberpunk — Presença Remota: atrasa barra ATB do Boss e evita 1º golpe fatal');
      } else if (ab.id === 'void_gravicinese') {
        activeDispatchPerks.push('Void — Gravicinese: +2 CMB/VIG e peso gravitacional desacelerando o Boss');
      } else if (ab.id === 'echolight_aneis_multi') {
        activeDispatchPerks.push('Echolight — Anéis Multifuncionais: escudos de energia periódicos para toda a equipe');
      } else if (
        ab.id === 'frostbite_linhas_gelo' ||
        ab.id === 'frostbite_sentido_glacial' ||
        ab.id === 'zap_sinapses' ||
        ab.id === 'vlad_enxame_morcegos'
      ) {
        activeDispatchPerks.push(`${ag.codename} — ${ab.name}: acelera a iniciativa ATB da equipe (+18%)`);
      } else if (ab.id === 'reaver_carapaca_dna' || ab.id === 'reaver_cauda_lamina') {
        activeDispatchPerks.push('Reaver — Carapaça & Lâmina Caudal: +2 CMB/VIG e golpes predadores perfurantes');
      } else if (ab.id === 'zumbi_coincidencia') {
        activeDispatchPerks.push('Zumbi Específico — Coincidência Bizarra: chance de crítico caótico e desvio inexplicável');
      } else if (ab.id === 'vlad_bebado_sobrio') {
        activeDispatchPerks.push(
          ag.isSoberForShift
            ? 'Vladimpala (SÓBRIO) — Sangue VICA: +3 CMB, +2 AGI, +2 CAR e fúria vampírica!'
            : 'Vladimpala (BÊBADO) — Skol Beats: golpes erráticos (-10% precisão)',
        );
      } else if (ab.id === 'pedro_cimento_rapido') {
        activeDispatchPerks.push('Pedro Pedreiro — Cimento Rápido: ergue barreira de concreto (+14 Escudo à equipe)');
      } else if (ab.id === 'headshot_mindset') {
        activeDispatchPerks.push('Headshot ("Mindset") — QI Elevado: aumenta chance de crítico tático da equipe');
      } else if (ab.id === 'latex_amortecimento') {
        activeDispatchPerks.push('Latex Man — Corpo de Látex: reduz dano físico e sobrevive ao 1º nocaute');
      } else if (ab.id === 'sing_preparo_cauteloso' || ab.id === 'sing_armadura_branca') {
        activeDispatchPerks.push('Singularidade — Armadura Modular Branca: sensores táticos (+15% crítico) e escudo científico');
      } else if (ab.id === 'ruptura_carapaca_instavel' || ab.id === 'ruptura_estabilizacao') {
        activeDispatchPerks.push('Ruptura — Casca Mutante: alta resistência física e ondas defensivas');
      } else if (ab.id === 'wildcard_assinatura_curinga') {
        activeDispatchPerks.push(
          ag.wildcardCopiedFromCodename
            ? `Wildcard — Assinatura Curinga: cinto espelhando atributos de ${ag.wildcardCopiedFromCodename}`
            : 'Wildcard — Assinatura Curinga: absorve assinatura energética de um aliado no combate',
        );
      } else if (ab.id === 'wildcard_efeito_domino' && teamAgents.length >= 2) {
        activeDispatchPerks.push('Wildcard — Efeito Dominó: potencializa +1 nos 2 maiores atributos e +12% dano de um aliado');
      } else if (ab.id === 'wildcard_copia_perfeita') {
        const chosenCopy = ag.wildcardPerfectCopyTargetId
          ? agentMap.get(ag.wildcardPerfectCopyTargetId)?.codename
          : null;
        activeDispatchPerks.push(
          chosenCopy
            ? `Wildcard — Cópia Perfeita: assumindo os atributos completos de ${chosenCopy}`
            : 'Wildcard — Cópia Perfeita: assume os atributos do herói mais forte do elenco (ativo ou reserva)',
        );
      } else if (ab.id === 'wildcard_todos_por_um' && teamAgents.length >= 2) {
        activeDispatchPerks.push(
          teamAgents.length >= 4
            ? 'Wildcard — Suprema Todos por Um (4+ heróis): +1 em todos os atributos e +2 nos 2 maiores de cada integrante!'
            : 'Wildcard — Suprema Todos por Um: +1 em todos os atributos de todos os aliados!',
        );
      } else if (ab.id === 'spectra_leitura_cognitiva') {
        activeDispatchPerks.push('Spectra — Leitura Cognitiva: antecipa ataques do Chefe (+12% crítico e +20% res. Stun à equipe, +15% esquiva)');
      } else if (ab.id === 'spectra_supressao_telecinetica') {
        activeDispatchPerks.push('Spectra — Supressão Telecinética (Anti-Chefe): -2 CMB e -1 AGI do Boss + arremesso telecinético (-22% ATB)');
      } else if (ab.id === 'spectra_campo_contencao' && teamAgents.length >= 2) {
        activeDispatchPerks.push('Spectra — Campo de Contenção: +2 VIG e +1 CMB à equipe + barreira telecinética (+22 Escudo inicial e renovação)');
      } else if (ab.id === 'spectra_controle_absoluto') {
        activeDispatchPerks.push('Spectra — Suprema Controle Absoluto (Anti-Chefe): +2 INT/+2 CMB à equipe, -2 CMB/-2 AGI no Boss, Vulnerável e -12% dano sofrido!');
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    activeSynergies: synRes.activeSynergies.map((s) => s.name),
    activeDispatchPerks,
    nickMimic,
  };
}

/**
 * Executa a autobatalha completa contra um Boss de forma determinística (quando `randomFn` é injetada),
 * retornando o resultado final e a linha do tempo passo a passo para animação na tela.
 */
export function simulateBossBattle(
  boss: BossDefinition,
  assignments: SlotAssignment[],
  allAgents: readonly AgentState[],
  options: {
    facilities?: FacilityLevels;
    synergies?: readonly SynergyDefinition[];
    pairAffinities?: Record<string, number>;
    social?: SocialIntelligenceState;
    trinityAlreadyDeceased?: boolean;
    randomFn?: RandomFn;
    /** RNG separado para falas opcionais dos heróis (não altera rolagens de combate!) */
    dialogueRandomFn?: RandomFn;
  } = {},
): BossBattleResult {
  const facilities = options.facilities ?? INITIAL_FACILITIES;
  const synergies = options.synergies ?? VICA_SYNERGIES;
  const pairAffinities = options.pairAffinities ?? {};
  const randomFn = options.randomFn ?? Math.random;

  const ordered = [...assignments].sort((a, b) => a.slot - b.slot);
  const agentMap = new Map(allAgents.map((a) => [a.id, a]));
  const teamAgents = ordered
    .map((a) => agentMap.get(a.agentId))
    .filter((a): a is AgentState => Boolean(a));

  const validation = validateBossSquad(boss, ordered, allAgents, synergies, pairAffinities);
  const facBonuses = computeFacilityBonuses(facilities);

  // Checar buffs globais de equipe vindos das habilidades do Dispatch
  const hasEddieSpeed = teamAgents.some((a) =>
    getUnlockedAbilities(a).some(
      (ab) =>
        ab.id === 'eddie_drop_frequencia' ||
        ab.id === 'frostbite_linhas_gelo' ||
        ab.id === 'zap_sinapses' ||
        ab.id === 'vlad_enxame_morcegos',
    ),
  );
  const hasValeriaSpeed = false;
  const hasEddieSlot0Shield = ordered.some((o) => {
    const ag = agentMap.get(o.agentId);
    return (
      o.slot === 0 &&
      ag !== undefined &&
      getUnlockedAbilities(ag).some((ab) => ab.id === 'eddie_sintonia_palco')
    );
  });
  const hasTrevorSlot0 = ordered.some((o) => {
    const ag = agentMap.get(o.agentId);
    return (
      o.slot === 0 &&
      teamAgents.length >= 2 &&
      ag !== undefined &&
      getUnlockedAbilities(ag).some((ab) => ab.id === 'trevor_comando_tatico')
    );
  });
  const hasTrevorDoctrine = ordered.some((o) => {
    const ag = agentMap.get(o.agentId);
    return (
      o.slot === 0 &&
      ag !== undefined &&
      getUnlockedAbilities(ag).some((ab) => ab.id === 'trevor_protocolo_veterano')
    );
  });
  const hasKaioUplink = teamAgents.some((a) =>
    getUnlockedAbilities(a).some(
      (ab) => ab.id === 'cyberpunk_contra_ataque' || ab.id === 'headshot_redencao',
    ),
  );

  // Habilidades Anti-Chefe da Spectra (Yukari Rossi) & Miméticas do Wildcard (Nathan Rossi)
  const hasSpectraRead = teamAgents.some((a) =>
    getUnlockedAbilities(a).some((ab) => ab.id === 'spectra_leitura_cognitiva'),
  );
  const hasSpectraSuppress = teamAgents.some((a) =>
    getUnlockedAbilities(a).some((ab) => ab.id === 'spectra_supressao_telecinetica'),
  );
  const hasSpectraContainment =
    teamAgents.length >= 2 &&
    teamAgents.some((a) =>
      getUnlockedAbilities(a).some((ab) => ab.id === 'spectra_campo_contencao'),
    );
  const hasSpectraAbsolute = teamAgents.some((a) =>
    getUnlockedAbilities(a).some((ab) => ab.id === 'spectra_controle_absoluto'),
  );

  const bossCombatDebuff = (hasSpectraSuppress ? 2 : 0) + (hasSpectraAbsolute ? 2 : 0);
  const bossAgilityDebuff = (hasSpectraSuppress ? 1 : 0) + (hasSpectraAbsolute ? 2 : 0);
  const effectiveBossCombat = Math.max(2, boss.stats.combat - bossCombatDebuff);
  const effectiveBossAgility = Math.max(1, boss.stats.agility - bossAgilityDebuff);

  const wildcardInTeam = teamAgents.find((a) => a.id === 'agent_wildcard');
  const wildcardUnlocked = wildcardInTeam
    ? new Set(getUnlockedAbilities(wildcardInTeam).map((ab) => ab.id))
    : new Set<string>();
  const wildcardAllies = teamAgents.filter((a) => a.id !== 'agent_wildcard');
  const dominoTargetId =
    wildcardUnlocked.has('wildcard_efeito_domino') && wildcardAllies.length > 0
      ? wildcardAllies[Math.floor(randomFn() * wildcardAllies.length)]?.id ?? null
      : null;
  const hasWildcardAllForOne =
    wildcardUnlocked.has('wildcard_todos_por_um') && teamAgents.length >= 2;
  const wildcardAllForOneLargeTeam = hasWildcardAllForOne && teamAgents.length >= 4;

  // Resolve Cópia Perfeita (Nv.5) ou Assinatura Curinga (Nv.1) para Wildcard na Boss Fight
  let wildcardBossCopiedStats: StatVector | null = null;
  let wildcardBossCopiedName: string | null = null;
  if (wildcardInTeam) {
    if (wildcardUnlocked.has('wildcard_copia_perfeita')) {
      const requested = wildcardInTeam.wildcardPerfectCopyTargetId
        ? agentMap.get(wildcardInTeam.wildcardPerfectCopyTargetId)
        : undefined;
      const validReq =
        requested && requested.id !== wildcardInTeam.id && requested.injuryLevel < 2
          ? requested
          : null;
      const bestRoster = Array.from(agentMap.values())
        .filter((a) => a.id !== wildcardInTeam.id && a.injuryLevel < 2)
        .sort((a, b) => {
          const ovrA = ALL_STAT_KEYS.reduce((s, k) => s + a.stats[k], 0);
          const ovrB = ALL_STAT_KEYS.reduce((s, k) => s + b.stats[k], 0);
          return ovrB - ovrA;
        })[0];
      const chosen = validReq ?? bestRoster;
      if (chosen) {
        wildcardBossCopiedStats = { ...chosen.stats };
        wildcardBossCopiedName = chosen.codename;
      }
    } else if (
      wildcardUnlocked.has('wildcard_assinatura_curinga') &&
      !wildcardInTeam.wildcardCopiedStats &&
      wildcardAllies.length > 0
    ) {
      const randomAlly = wildcardAllies[Math.floor(randomFn() * wildcardAllies.length)];
      if (randomAlly) {
        wildcardBossCopiedStats = { ...randomAlly.stats };
        wildcardBossCopiedName = randomAlly.codename;
      }
    }
  }

  const synergyDamageBonus = validation.activeSynergies.length * 0.08;
  const teamSpeedMultiplier =
    1 +
    (hasEddieSpeed ? 0.2 : 0) +
    (hasValeriaSpeed ? 0.15 : 0) +
    (validation.nickMimic?.copiedTravelReductionPct ?? 0);

  const teamCharismaSum = teamAgents.reduce((acc, a) => acc + getInjuryAdjustedStats(a).charisma, 0);
  const teamCritAura = Math.min(0.2, teamCharismaSum * 0.01);

  const injuryImmuneAgentIds: string[] = [];
  const damageDealtByHero: Record<string, number> = {};

  // Montar combatentes heróis a partir dos 5 atributos
  const heroes: InternalHero[] = ordered.map((entry) => {
    const agent = agentMap.get(entry.agentId)!;
    const unlockedIds = new Set(getUnlockedAbilities(agent).map((ab) => ab.id));
    const stats = { ...getInjuryAdjustedStats(agent) };

    if (agent.id === 'agent_wildcard' && wildcardBossCopiedStats) {
      const pen = agent.injuryLevel * GAME_CONFIG.stats.injuryPenaltyPerLevel;
      for (const k of ALL_STAT_KEYS) {
        const baseVal = wildcardBossCopiedStats[k];
        stats[k] = baseVal <= 0 ? 0 : clamp(baseVal - pen, 1, GAME_CONFIG.stats.max);
      }
    }

    if (hasTrevorSlot0) {
      stats.combat = clamp(stats.combat + 1, 1, GAME_CONFIG.stats.max);
      stats.intellect = clamp(stats.intellect + 1, 1, GAME_CONFIG.stats.max);
    }
    if (hasTrevorDoctrine) {
      stats.vigor = clamp(stats.vigor + 1, 1, GAME_CONFIG.stats.max);
    }
    if (hasKaioUplink) {
      stats.intellect = clamp(stats.intellect + 2, 1, GAME_CONFIG.stats.max);
    }
    if (hasSpectraContainment) {
      stats.vigor = clamp(stats.vigor + 2, 1, GAME_CONFIG.stats.max);
      stats.combat = clamp(stats.combat + 1, 1, GAME_CONFIG.stats.max);
    }
    if (hasSpectraAbsolute) {
      stats.intellect = clamp(stats.intellect + 2, 1, GAME_CONFIG.stats.max);
      stats.combat = clamp(stats.combat + 2, 1, GAME_CONFIG.stats.max);
    }
    if (dominoTargetId && agent.id === dominoTargetId) {
      const topTwo = [...ALL_STAT_KEYS].sort((a, b) => stats[b] - stats[a]).slice(0, 2);
      for (const k of topTwo) {
        stats[k] = clamp(stats[k] + 1, 1, GAME_CONFIG.stats.max);
      }
    }
    if (hasWildcardAllForOne) {
      const topTwoSet = new Set([...ALL_STAT_KEYS].sort((a, b) => stats[b] - stats[a]).slice(0, 2));
      if (agent.id !== 'agent_wildcard') {
        for (const k of ALL_STAT_KEYS) {
          const delta = wildcardAllForOneLargeTeam && topTwoSet.has(k) ? 2 : 1;
          stats[k] = clamp(stats[k] + delta, 1, GAME_CONFIG.stats.max);
        }
      } else if (wildcardAllForOneLargeTeam) {
        for (const k of topTwoSet) {
          stats[k] = clamp(stats[k] + 2, 1, GAME_CONFIG.stats.max);
        }
      }
    }
    if (unlockedIds.has('sofia_transformacao_ceifador') || unlockedIds.has('void_gravicinese')) {
      stats.combat = clamp(stats.combat + 2, 1, 10);
      stats.vigor = clamp(stats.vigor + 1, 1, 10);
    }
    if (unlockedIds.has('tyler_lamina_negra')) {
      stats.combat = clamp(stats.combat + 2, 1, 10);
    }
    if (unlockedIds.has('antonella_armadura_grafeno')) {
      stats.vigor = clamp(stats.vigor + 2, 1, 10);
      stats.combat = clamp(stats.combat + 1, 1, 10);
    }
    if (unlockedIds.has('cygni_densidade_variavel')) {
      stats.agility = clamp(stats.agility + 1, 1, 10);
    }
    if (unlockedIds.has('reaver_cauda_lamina') || unlockedIds.has('reaver_carapaca_dna')) {
      stats.combat = clamp(stats.combat + 2, 1, 10);
      stats.vigor = clamp(stats.vigor + 1, 1, 10);
    }
    if (unlockedIds.has('vlad_bebado_sobrio') && agent.isSoberForShift) {
      stats.combat = clamp(stats.combat + 3, 1, 10);
      stats.agility = clamp(stats.agility + 2, 1, 10);
      stats.charisma = clamp(stats.charisma + 2, 1, 10);
    }
    if (unlockedIds.has('eddie_sintonia_palco') && entry.slot === 0) {
      stats.charisma = clamp(stats.charisma + 2, 1, 10);
      stats.agility = clamp(stats.agility + 1, 1, 10);
    }

    // Mimetismo do Nick
    let copiedStyle: string | undefined;
    if (agent.id === 'agent_nick' && validation.nickMimic && validation.nickMimic.tier.level >= 1) {
      for (const k of ALL_STAT_KEYS) {
        const bonus = validation.nickMimic.copiedStats[k];
        if (bonus) stats[k] = clamp(stats[k] + bonus, 1, 10);
      }
      copiedStyle = validation.nickMimic.copiedStyleLabel;
      if (validation.nickMimic.copiedInjuryImmunity) {
        injuryImmuneAgentIds.push(agent.id);
      }
    }

    const hasFirstInjuryImmunity = getUnlockedAbilities(agent).some(
      (ab) => ab.effectType === 'injury_immunity_first',
    );
    if (hasFirstInjuryImmunity && !agent.firstInjuryImmunityUsed) {
      injuryImmuneAgentIds.push(agent.id);
    }

    const loyalty = getLoyaltyTier(agent.satisfaction);
    const loyaltyDamageMod =
      loyalty === 'loyal' ? 0.1 : loyalty === 'discontent' ? -0.1 : loyalty === 'insubordinate' ? -0.15 : 0;
    const loyaltyStunBonus = loyalty === 'loyal' ? 0.1 : 0;
    const drunkMod = unlockedIds.has('vlad_bebado_sobrio') && !agent.isSoberForShift ? -0.1 : 0;

    const maxHp = 65 + stats.vigor * 18;
    const speed = (10 + stats.agility * 2.4) * teamSpeedMultiplier;
    const hasEmberVsLabareda = boss.id === 'boss_labareda' && agent.id === 'agent_ember';
    const damageMultiplier =
      1 +
      synergyDamageBonus +
      loyaltyDamageMod +
      drunkMod +
      facBonuses.baseChanceBonus * 2 +
      (hasEmberVsLabareda ? 0.35 : 0) +
      (agent.startsAsSpy && !agent.spyRedeemed ? -0.2 : 0) +
      (unlockedIds.has('yuriko_selo_neural') ? 0.15 : 0) +
      (dominoTargetId === agent.id ? 0.12 : 0) +
      (unlockedIds.has('spectra_controle_absoluto') ? 0.3 : unlockedIds.has('spectra_supressao_telecinetica') ? 0.15 : 0);
    const critChance = clamp(
      0.08 +
        teamCritAura +
        stats.intellect * 0.025 +
        (unlockedIds.has('yuriko_corte_silencioso') && entry.slot >= 1 ? 0.25 : 0) +
        (unlockedIds.has('zumbi_coincidencia') ? 0.22 : 0) +
        (hasSpectraRead ? 0.12 : 0),
      0.05,
      0.7,
    );
    const dodgeChance = clamp(
      stats.agility * 0.024 +
        (unlockedIds.has('zumbi_coincidencia') ? 0.12 : 0) +
        (unlockedIds.has('spectra_leitura_cognitiva') ? 0.15 : 0),
      0.02,
      0.45,
    );
    const stunResist = clamp(
      0.1 +
        stats.vigor * 0.055 +
        stats.intellect * 0.02 +
        (hasTrevorSlot0 ? 0.15 : 0) +
        (hasSpectraRead ? 0.2 : 0) +
        (unlockedIds.has('zumbi_anomalia_estatistica') ? 0.8 : 0) +
        loyaltyStunBonus,
      0.1,
      0.9,
    );
    const damageReduction = clamp(
      stats.vigor * 0.03 +
        (unlockedIds.has('antonella_armadura_grafeno') ? 0.1 : 0) +
        (hasSpectraContainment ? 0.06 : 0) +
        (hasSpectraAbsolute ? 0.12 : 0) +
        (hasEmberVsLabareda ? 0.3 : 0),
      0.03,
      0.68,
    );

    damageDealtByHero[agent.id] = 0;

    return {
      id: agent.id,
      name: agent.name,
      codename: agent.codename,
      accentColor: agent.portraitPlaceholder.accentColor,
      agent,
      slot: entry.slot,
      stats,
      hp: maxHp,
      maxHp,
      shield: (hasEddieSlot0Shield ? 18 : 0) + (hasSpectraContainment ? 22 : 0),
      atb: hasTrevorDoctrine ? 25 : 0,
      stunnedTurns: 0,
      alive: true,
      speed,
      damageMultiplier,
      critChance,
      dodgeChance,
      stunResist,
      damageReduction,
      unlockedIds,
      turnsTaken: 0,
      deathSaveAvailable:
        hasFirstInjuryImmunity ||
        Boolean(validation.nickMimic?.copiedInjuryImmunity && agent.id === 'agent_nick'),
      lifestealRatio: unlockedIds.has('sofia_transformacao_ceifador') ? 0.25 : 0,
      tauntWeight: unlockedIds.has('antonella_armadura_grafeno') ? 2.2 : entry.slot === 0 ? 1.35 : 1.0,
      copiedStyle,
    };
  });

  const bossState: BossFrame = {
    id: boss.id,
    name: boss.name,
    codename: boss.codename,
    hp: boss.maxHp,
    maxHp: boss.maxHp,
    atb: 18, // Jake é rápido e já inicia com carga elétrica!
    phase2: false,
    antiSuperStacks: 0,
    vulnerableTurns: 0,
  };

  let bossTurnsTaken = 0;
  let stunsSuffered = 0;
  let step = 0;
  const timeline: BossBattleLogEntry[] = [];

  const snapshotHeroes = (): CombatantFrame[] =>
    heroes.map((h) => ({
      id: h.id,
      name: h.name,
      codename: h.codename,
      hp: h.hp,
      maxHp: h.maxHp,
      shield: h.shield,
      atb: Math.round(h.atb),
      stunnedTurns: h.stunnedTurns,
      alive: h.alive,
      slot: h.slot,
      accentColor: h.accentColor,
    }));

  const pushLog = (
    actorId: string,
    actorName: string,
    side: 'hero' | 'boss' | 'system',
    kind: BossBattleLogEntry['kind'],
    message: string,
  ) => {
    step += 1;
    timeline.push({
      step,
      actorId,
      actorName,
      side,
      kind,
      message,
      bossState: { ...bossState, atb: Math.round(bossState.atb) },
      heroesState: snapshotHeroes(),
    });
  };

  pushLog(
    'system',
    'VICA',
    'system',
    'phase',
    `Esquadrão de ${heroes.length} herói(s) embarcou na ${boss.locationName} contra ${boss.name} "${boss.codename}"!`,
  );

  // Villain Agent: falas de reconhecimento, personalidade e memória de confrontos anteriores!
  if (options.social) {
    const introLines = generateVillainBossIntroLines(
      options.social,
      boss,
      heroes.map((h) => h.agent),
    );
    for (const line of introLines) {
      pushLog(boss.id, boss.name, 'boss', 'phase', line);
    }
  }

  // Respostas opcionais dos heróis às provocações do vilão conforme personalidade (alguns preferem ficar calados!)
  const dialogueRng = options.dialogueRandomFn ?? Math.random;
  const heroIntroReplies = generateHeroBossReplies(
    options.social,
    boss,
    heroes.map((h) => h.agent),
    dialogueRng,
    'intro',
  );
  for (const rep of heroIntroReplies) {
    pushLog(rep.agentId, rep.codename, 'hero', 'phase', rep.message);
  }

  // Diálogo dramático específico: Luta contra Marshall Rossi no subsolo do Colégio St. Bernard (Millewood) sobre Trinity!
  const hasNickVsMarshall =
    boss.id === 'boss_marshall' && heroes.some((h) => h.id === 'agent_nick');
  let trinityDied = false;
  if (boss.id === 'boss_marshall' && !options.trinityAlreadyDeceased) {
    if (hasNickVsMarshall) {
      pushLog(
        'agent_nick',
        'Touchdown',
        'hero',
        'phase',
        'Nick ("Touchdown"): "Pai... por que a mamãe tá ligada nessas máquinas aqui no subsolo do Colégio St. Bernard?! O que você fez com a Trinity?!"',
      );
      pushLog(
        boss.id,
        boss.name,
        'boss',
        'phase',
        'Marshall Rossi: "A doença está levando a sua mãe, Nick! A VICA e os médicos de Millewood desistiram dela — eu montei este laboratório pra salvá-la nem que eu tenha que esmagar a cidade inteira!"',
      );
    } else {
      pushLog(
        boss.id,
        boss.name,
        'boss',
        'phase',
        'Marshall Rossi: "Saibam que eu não vou deixar ninguém desligar os sistemas de suporte da Trinity aqui sob o Colégio St. Bernard!"',
      );
    }
  }

  if (boss.id === 'boss_labareda' && heroes.some((h) => h.id === 'agent_ember')) {
    pushLog(
      'agent_ember',
      'Ember',
      'hero',
      'phase',
      '🔥 REVELAÇÃO EM CAMPO! Scarlet ("Ember"): "Ashley?! Você... você era a Blaze esse tempo todo?!" — Blaze (Ashley Del Carmo): "Eu avisei pra ficar longe da VICA, Scarlet!" (Calorimetria de Ember absorve as chamas da irmã!)',
    );
  }

  if (boss.id === 'boss_cataclisma') {
    pushLog(
      'system',
      'Câmara Subterrânea (SP)',
      'system',
      'phase',
      '❄ FASE 1 — CONTROLE DO AMBIENTE: 3 Geradores de Tempestade cercam o Dr. Cataclisma sob o teto de vidro rachado! Destruam os geradores e desestabilizem o Aether Storm!',
    );
    if (heroes.some((h) => h.id === 'agent_onfire')) {
      bossState.vulnerableTurns = Math.max(bossState.vulnerableTurns, 2);
      pushLog(
        'agent_onfire',
        'On Fire',
        'hero',
        'debuff',
        '🎻 On Fire puxa uma nota precisa no violino — Dr. Cataclisma estremece ao lembrar do funeral da filha e fica Vulnerável (+20% dano)!',
      );
    }
  }

  if (boss.id === 'boss_valkor') {
    pushLog(
      'boss_valkor',
      boss.name,
      'boss',
      'phase',
      '⚔ COLISEU DA GUERRA — FASE 1 (O DESAFIO): Valkor ergue a espada Sedenta enquanto correntes flamejantes acendem nas colunas! "SANGUE OU GLÓRIA! Não aceito menos que isso!"',
    );
  }

  if (boss.id === 'boss_conde_vlad') {
    pushLog(
      'boss_conde_vlad',
      boss.name,
      'boss',
      'phase',
      '🦇 ALA COMERCIAL NORTE: Conde Vlad atua completamente sóbrio e letal — sensores ocultos parecem registrar cada movimento do esquadrão!',
    );
  }

  // Avisos de abertura tática de Spectra (Anti-Chefe) e Wildcard (Cinto Mimético)
  if (hasSpectraSuppress || hasSpectraAbsolute) {
    pushLog(
      'agent_spectra',
      'Spectra',
      'hero',
      'debuff',
      `🧠 SPECTRA — DOMÍNIO PSÍQUICO! Leitura cognitiva e telecinese suprimem ${boss.name} (-${bossCombatDebuff} CMB / -${bossAgilityDebuff} AGI)${hasSpectraContainment ? ' e erguem Campo de Contenção (+22 Escudo para todos)!' : '!'}`,
    );
  }
  if (wildcardInTeam && wildcardBossCopiedName) {
    pushLog(
      'agent_wildcard',
      'Wildcard',
      'hero',
      'skill',
      `🧬 WILDCARD — CINTO ATIVADO! Nathan replica a estrutura energética de ${wildcardBossCopiedName}${hasWildcardAllForOne ? ' e libera Todos por Um para todo o esquadrão!' : '!'}`,
    );
  }
  if (
    boss.id === 'boss_marshall' &&
    heroes.some((h) => h.id === 'agent_wildcard' || h.id === 'agent_spectra')
  ) {
    const hasW = heroes.some((h) => h.id === 'agent_wildcard');
    const hasS = heroes.some((h) => h.id === 'agent_spectra');
    if (hasS) {
      pushLog(
        'agent_spectra',
        'Spectra',
        'hero',
        'phase',
        'Yukari ("Spectra"): "Então você é o avô Marshall de quem o pai e o tio Adam quase nunca falam... Seus pensamentos gritam desespero, mas eu não vou deixar você destruir a cidade!"',
      );
    }
    if (hasW) {
      pushLog(
        'agent_wildcard',
        'Wildcard',
        'hero',
        'phase',
        'Nathan ("Wildcard"): "...Eu herdei o sangue Rossi, mas não a sua obsessão, avô. Se tentar esmagar a equipe, eu vou neutralizar essa gravidade."',
      );
    }
  }

  let teamBuffTurns = 0;

  // Loop ATB até vitória, derrota ou limite de segurança
  for (let tick = 0; tick < GAME_CONFIG.bossEncounter.maxTurnsSafetyCap * 10; tick++) {
    const aliveHeroes = heroes.filter((h) => h.alive);
    if (bossState.hp <= 0 || aliveHeroes.length === 0) break;
    if (step >= GAME_CONFIG.bossEncounter.maxTurnsSafetyCap) break;

    // Velocidade do Boss reduz conforme Composto Anti-Super da Yuriko e Supressão Telecinética da Spectra
    const bossSpeedMod =
      (bossState.phase2 ? 1.15 : 1.0) * (1 - Math.min(0.3, bossState.antiSuperStacks * 0.15));
    const bossSpeed = (12 + effectiveBossAgility * 2.8) * bossSpeedMod;

    // Avançar barras ATB até alguém atingir >= 100
    let minTicksNeeded = (100 - bossState.atb) / Math.max(1, bossSpeed);
    for (const h of aliveHeroes) {
      const needed = (100 - h.atb) / Math.max(1, h.speed);
      if (needed < minTicksNeeded) minTicksNeeded = needed;
    }
    const dt = Math.max(0.1, minTicksNeeded);
    bossState.atb = Math.min(120, bossState.atb + bossSpeed * dt);
    for (const h of aliveHeroes) {
      h.atb = Math.min(120, h.atb + h.speed * dt);
    }

    // Escolher quem age agora (maior ATB)
    let actingHero: InternalHero | null = null;
    let highestAtb = bossState.atb;
    for (const h of aliveHeroes) {
      if (h.atb > highestAtb) {
        highestAtb = h.atb;
        actingHero = h;
      }
    }

    if (actingHero) {
      actingHero.atb = Math.max(0, actingHero.atb - 100);
      actingHero.turnsTaken += 1;

      // Regeneração Fúnebre da Sofia no início do turno
      if (actingHero.unlockedIds.has('sofia_regeneracao_funebre') && actingHero.hp < actingHero.maxHp) {
        const regen = Math.round(actingHero.maxHp * 0.1);
        actingHero.hp = Math.min(actingHero.maxHp, actingHero.hp + regen);
        pushLog(
          actingHero.id,
          actingHero.codename,
          'hero',
          'heal',
          `${actingHero.codename} ativou Regeneração Fúnebre (+${regen} HP).`,
        );
      }

      // Se atordoado (Stun), perde o turno se recuperando
      if (actingHero.stunnedTurns > 0) {
        actingHero.stunnedTurns -= 1;
        pushLog(
          actingHero.id,
          actingHero.codename,
          'hero',
          'stun',
          `⚡ ${actingHero.codename} está ${g(actingHero.agent, 'ATORDOADO', 'ATORDOADA', { situation: 'combat' })} pelas descargas de ${boss.name} e perdeu a ação!`,
        );
        continue;
      }

      // Habilidades de suporte periódicas (Nick Discurso de Capitão, Trevor Apetrechos, Helena Barreira)
      if (
        actingHero.unlockedIds.has('nick_discurso_vestiario') &&
        actingHero.turnsTaken % 3 === 0
      ) {
        const stunnedMate = heroes.find((h) => h.alive && h.stunnedTurns > 0);
        teamBuffTurns = 2;
        if (stunnedMate) {
          stunnedMate.stunnedTurns = 0;
          pushLog(
            actingHero.id,
            actingHero.codename,
            'hero',
            'skill',
            `★ ${actingHero.codename} usou Discurso de Capitão: removeu STUN de ${stunnedMate.codename} e deu +15% dano à equipe!`,
          );
          continue;
        }
      }

      if (
        actingHero.unlockedIds.has('trevor_apetrechos_vica') &&
        actingHero.turnsTaken % 3 === 0
      ) {
        const wounded = [...aliveHeroes].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        const healAmt = 26 + actingHero.stats.intellect * 2;
        wounded.hp = Math.min(wounded.maxHp, wounded.hp + healAmt);
        bossState.vulnerableTurns = Math.max(bossState.vulnerableTurns, 2);
        pushLog(
          actingHero.id,
          actingHero.codename,
          'hero',
          'heal',
          `🧰 ${actingHero.codename} lançou Kit Tático VICA: +${healAmt} HP em ${wounded.codename} e ${boss.name} ficou Vulnerável (+20% dano)!`,
        );
        continue;
      }

      if (
        (actingHero.unlockedIds.has('echolight_aneis_multi') ||
          actingHero.unlockedIds.has('pedro_cimento_rapido') ||
          actingHero.unlockedIds.has('onfire_sinfonia_empatica') ||
          actingHero.unlockedIds.has('spectra_campo_contencao')) &&
        actingHero.turnsTaken % 3 === 1
      ) {
        const isSpectraField = actingHero.unlockedIds.has('spectra_campo_contencao');
        const shieldGain = isSpectraField
          ? 16 + actingHero.stats.intellect * 2
          : 12 + actingHero.stats.charisma * 2;
        for (const mate of aliveHeroes) {
          mate.shield += shieldGain;
        }
        pushLog(
          actingHero.id,
          actingHero.codename,
          'hero',
          'shield',
          isSpectraField
            ? `🔮 ${actingHero.codename} renovou o Campo de Contenção telecinético (+${shieldGain} Escudo para todos)!`
            : `🛡 ${actingHero.codename} protegeu o esquadrão (+${shieldGain} Escudo para todos)!`,
        );
        continue;
      }

      // Ataque do herói baseado nos 5 atributos + habilidades adaptadas
      let baseDmg = 10 + actingHero.stats.combat * 4 + actingHero.stats.intellect * 1.1;
      let skillTag = '';

      if (
        actingHero.unlockedIds.has('yuriko_composto_antisuper') &&
        boss.tags.includes('superhuman_threat')
      ) {
        baseDmg *= 1.35;
        if (bossState.antiSuperStacks < 2) {
          bossState.antiSuperStacks += 1;
          skillTag = ` [Composto Anti-Super: ${boss.name} suprimido!]`;
        } else {
          skillTag = ' [Composto Anti-Super]';
        }
      } else if (
        actingHero.id === 'agent_nick' &&
        actingHero.copiedStyle?.includes('Anti-Super')
      ) {
        baseDmg *= 1.2;
        skillTag = ' [Estilo Anti-Super Copiado]';
      }

      if (
        actingHero.unlockedIds.has('eddie_ressonancia_maxima') &&
        actingHero.turnsTaken % 2 === 0
      ) {
        baseDmg *= 1.45;
        skillTag = ' [Construto Supersônico!]';
      }

      if (
        actingHero.unlockedIds.has('yuriko_selo_neural') &&
        actingHero.turnsTaken % 3 === 0
      ) {
        bossState.atb = Math.max(0, bossState.atb - 35);
        skillTag = ' [Selo Neural: -35% iniciativa do Boss!]';
      }

      if (actingHero.unlockedIds.has('cyberpunk_olho_rede') || actingHero.unlockedIds.has('cyberpunk_presenca_digital')) {
        bossState.atb = Math.max(0, bossState.atb - 15);
        baseDmg += actingHero.stats.intellect * 2;
        skillTag = ' [Invasão Digital: -15% ATB]';
      }

      if (actingHero.unlockedIds.has('sofia_colheita_sombria')) {
        const missingRatio = 1 - bossState.hp / bossState.maxHp;
        baseDmg *= 1 + missingRatio * 0.4;
      }

      if (
        actingHero.unlockedIds.has('spectra_controle_absoluto') &&
        actingHero.turnsTaken % 2 === 0
      ) {
        baseDmg *= 1.3;
        bossState.atb = Math.max(0, bossState.atb - 25);
        bossState.vulnerableTurns = Math.max(bossState.vulnerableTurns, 2);
        skillTag = ' [Controle Absoluto: -25% ATB + Boss Vulnerável!]';
      } else if (
        actingHero.unlockedIds.has('spectra_supressao_telecinetica') &&
        actingHero.turnsTaken % 2 === 0
      ) {
        baseDmg *= 1.25;
        bossState.atb = Math.max(0, bossState.atb - 22);
        skillTag = ' [Supressão Telecinética: arremesso cinético -22% ATB!]';
      }

      const teamBuffMult = teamBuffTurns > 0 ? 1.15 : 1.0;
      const vulnMult = bossState.vulnerableTurns > 0 ? 1.2 : 1.0;
      const isCrit = randomFn() < actingHero.critChance;
      const critMult = isCrit ? 1.45 : 1.0;
      const bossDefMult =
        actingHero.unlockedIds.has('yuriko_corte_silencioso') && actingHero.slot >= 1
          ? 1.0
          : 1 - Math.min(0.25, boss.stats.vigor * 0.03);

      const finalDmg = Math.max(
        6,
        Math.round(
          baseDmg * actingHero.damageMultiplier * teamBuffMult * vulnMult * critMult * bossDefMult,
        ),
      );

      bossState.hp = Math.max(0, bossState.hp - finalDmg);
      damageDealtByHero[actingHero.id] = (damageDealtByHero[actingHero.id] ?? 0) + finalDmg;

      let drainText = '';
      if (actingHero.lifestealRatio > 0 && actingHero.hp < actingHero.maxHp) {
        const drain = Math.max(4, Math.round(finalDmg * actingHero.lifestealRatio));
        actingHero.hp = Math.min(actingHero.maxHp, actingHero.hp + drain);
        drainText = ` (+${drain} HP drenado)`;
      }

      pushLog(
        actingHero.id,
        actingHero.codename,
        'hero',
        isCrit ? 'skill' : 'attack',
        `${actingHero.codename} atingiu ${boss.name} causando ${finalDmg} de dano${isCrit ? ' (CRÍTICO!)' : ''}${skillTag}${drainText}.`,
      );

      // Jogada Ensaiada do Nick (Nv.3) — puxa ataque assistido de um aliado
      if (
        bossState.hp > 0 &&
        actingHero.unlockedIds.has('nick_jogada_ensaiada') &&
        actingHero.turnsTaken % 3 === 2
      ) {
        const helper = aliveHeroes.find((h) => h.id !== actingHero.id && h.stunnedTurns === 0);
        if (helper) {
          const assistDmg = Math.max(8, Math.round((8 + helper.stats.combat * 3) * 0.85));
          bossState.hp = Math.max(0, bossState.hp - assistDmg);
          damageDealtByHero[helper.id] = (damageDealtByHero[helper.id] ?? 0) + assistDmg;
          pushLog(
            helper.id,
            helper.codename,
            'hero',
            'skill',
            `🤝 Jogada Ensaiada! ${helper.codename} emendou um ataque combinado de ${assistDmg} de dano!`,
          );
        }
      }

      // Verificar Fase 2 do Boss (abaixo de 50% HP)
      if (!bossState.phase2 && bossState.hp > 0 && bossState.hp <= bossState.maxHp * 0.5) {
        bossState.phase2 = true;
        bossState.atb = Math.min(100, bossState.atb + 25);
        pushLog(
          boss.id,
          boss.name,
          'boss',
          'phase',
          `⚡ FASE 2 — FÚRIA CRÍTICA! ${boss.name} elevou a intensidade em ${boss.locationName} (+15% velocidade e +15% dano)!`,
        );

        // Mecânicas narrativas e dinâmicas exclusivas de Fase 2 dos Chefões Supernovas!
        if (boss.id === 'boss_cataclisma') {
          bossState.vulnerableTurns = Math.max(bossState.vulnerableTurns, 2);
          pushLog(
            'boss_cataclisma',
            boss.name,
            'boss',
            'phase',
            '❄ FASE 2 & 3 — CABOS E MÁSCARA CRIOGÊNICA: Dois geradores caíram! Os cabos se rompem e a máscara criogênica do Dr. Cataclisma racha sob o frio extremo!',
          );
          if (heroes.some((h) => h.id === 'agent_frostbite')) {
            pushLog(
              'boss_cataclisma',
              boss.name,
              'boss',
              'phase',
              'Dr. Cataclisma encara Frostbite: "Você era só uma criança naquela nevasca... mas eu precisava de um culpado para continuar!"',
            );
          }
        } else if (boss.id === 'boss_valkor') {
          // Regeneração Gladiatorial moderada (+10% HP — balanceada, NUNCA run-killer!)
          const valkorHeal = Math.round(bossState.maxHp * 0.1);
          bossState.hp = Math.min(bossState.maxHp, bossState.hp + valkorHeal);
          pushLog(
            'boss_valkor',
            boss.name,
            'boss',
            'heal',
            `🔥 REGENERAÇÃO GLADIATORIAL! Valkor arranca uma corrente flamejante do próprio corpo como chicote e recupera +${valkorHeal} HP — "A arena pulsa com o nosso sangue!"`,
          );
        } else if (boss.id === 'boss_conde_vlad' && !heroes.some((h) => h.id === 'agent_singularidade')) {
          // ENTRADA ÉPICA DO DR. WHITE ("SINGULARIDADE") COMO 5º PARTICIPANTE NA FASE 2!!
          const singDef = ALL_VICA_HEROES.find((h) => h.id === 'agent_singularidade');
          if (singDef) {
            const avgLvl = Math.max(
              3,
              Math.round(heroes.reduce((s, h) => s + h.agent.level, 0) / Math.max(1, heroes.length)),
            );
            const bonusScale = Math.min(4, Math.floor(avgLvl / 3));
            const guestStats: StatVector = {
              combat: singDef.baseStats.combat + bonusScale,
              vigor: singDef.baseStats.vigor + bonusScale,
              agility: singDef.baseStats.agility + bonusScale,
              charisma: singDef.baseStats.charisma + 1,
              intellect: singDef.baseStats.intellect + bonusScale,
            };
            const guestMaxHp = 135 + guestStats.vigor * 18;
            const guestAgent: AgentState = {
              ...singDef,
              stats: guestStats,
              availabilityStatus: 'available',
              injuryLevel: 0,
              restEndsAtMs: null,
              activeDispatchId: null,
              experience: 0,
              level: avgLvl,
              unspentStatPoints: 0,
              affinity: {},
              firstInjuryImmunityUsed: false,
              satisfaction: 80,
              consecutiveMissions: 0,
              volunteeredCallId: null,
              refusedCallIds: [],
            };
            const singHero: InternalHero = {
              id: singDef.id,
              name: singDef.name,
              codename: singDef.codename,
              hp: guestMaxHp,
              maxHp: guestMaxHp,
              shield: 28,
              atb: 85,
              stunnedTurns: 0,
              alive: true,
              slot: heroes.length,
              accentColor: singDef.portraitPlaceholder.accentColor,
              agent: guestAgent,
              stats: guestStats,
              speed: 14 + guestStats.agility * 2.4 + guestStats.intellect * 0.8,
              damageMultiplier: 1.15,
              critChance: 0.24,
              dodgeChance: 0.14,
              stunResist: 0.35,
              damageReduction: 0.16,
              unlockedIds: new Set(['sing_preparo_cauteloso', 'sing_armadura_branca']),
              turnsTaken: 0,
              deathSaveAvailable: true,
              lifestealRatio: 0,
              tauntWeight: 1.0,
            };
            heroes.push(singHero);
            damageDealtByHero[singDef.id] = 0;
            for (const ally of heroes) {
              if (ally.alive) ally.shield += 20;
            }
            pushLog(
              singDef.id,
              singDef.codename,
              'hero',
              'phase',
              '⚪ REFORÇO SURPRESA (5º PARTICIPANTE)! Dr. Victor Dexte White ("Singularidade") desce em armadura branca azulada: "Cheguei a tempo! Ativando escudos científicos (+20 Escudo para todos) — vamos encerrar o espetáculo do Conde Vlad juntos!"',
            );
          }
        } else if (boss.id === 'boss_nexus') {
          pushLog(
            'boss_nexus',
            boss.name,
            'boss',
            'phase',
            'Nexus A.I: "Enquanto vocês brincam de herói nas ruas… eu cuido dela. Nada vai separar a Cyberpunk do mundo perfeito que criei!"',
          );
        } else if (boss.id === 'boss_harley') {
          pushLog(
            'boss_harley',
            boss.name,
            'boss',
            'phase',
            'Harley Sholmes (FBI): "Rastreio do honeypot no servidor do Lombard 100% confirmado. Drones federais, fechem o cerco agora!"',
          );
        }

        const phase2Replies = generateHeroBossReplies(
          options.social,
          boss,
          heroes.filter((h) => h.alive).map((h) => h.agent),
          dialogueRng,
          'phase2',
        );
        for (const rep of phase2Replies) {
          pushLog(rep.agentId, rep.codename, 'hero', 'phase', rep.message);
        }

        // Evento marcante na luta contra Marshall: a doença vence e Trinity morre durante o confronto!
        if (boss.id === 'boss_marshall' && !options.trinityAlreadyDeceased && !trinityDied) {
          trinityDied = true;
          pushLog(
            'system',
            'SISTEMA MÉDICO',
            'system',
            'ko',
            '💔 ALARME CRÍTICO NO LABORATÓRIO SUBTERRÂNEO DO ST. BERNARD! Os monitores vitais de Trinity entraram em linha reta — a doença a levou em meio ao confronto!',
          );
          pushLog(
            boss.id,
            boss.name,
            'boss',
            'phase',
            'Marshall Rossi: "TRINITY!! NÃO!! ...Eu... eu não consegui... o tempo acabou!"',
          );
          if (hasNickVsMarshall) {
            pushLog(
              'agent_nick',
              'Touchdown',
              'hero',
              'phase',
              'Nick ("Touchdown"): "Mãe... MÃE!! Não... pai, para com isso agora... ela se foi..." (O impacto abala profundamente Touchdown!)',
            );
          }
        }
      }

      if (bossState.hp <= 0) {
        pushLog(
          'system',
          'VICA',
          'system',
          'ko',
          `🏆 ${boss.name} "${boss.codename}" foi neutralizado a bordo da ${boss.locationName}!`,
        );
        break;
      }
    } else {
      // Turno do Boss Jake!
      bossState.atb = Math.max(0, bossState.atb - 100);
      bossTurnsTaken += 1;
      if (bossState.vulnerableTurns > 0) bossState.vulnerableTurns -= 1;
      if (teamBuffTurns > 0) teamBuffTurns -= 1;

      const selectedSkill =
        bossTurnsTaken % (boss.skills[2]?.cadenceTurns ?? 4) === 0
          ? boss.skills[2]
          : bossTurnsTaken % (boss.skills[1]?.cadenceTurns ?? 2) === 0
            ? boss.skills[1]
            : boss.skills[0];

      // Will Kill (adrenaline_rage): ganha até +30% dano conforme perde HP!
      const missingBossHpRatio = 1 - bossState.hp / Math.max(1, bossState.maxHp);
      const adrenalineBonus =
        selectedSkill.specialEffect === 'adrenaline_rage' ? 1 + missingBossHpRatio * 0.35 : 1.0;

      const bossDamageMod =
        (bossState.phase2 ? 1.15 : 1.0) *
        adrenalineBonus *
        (1 - Math.min(0.24, bossState.antiSuperStacks * 0.12));
      const rawBossDmg =
        (14 + effectiveBossCombat * 3.8) * selectedSkill.damageMultiplier * bossDamageMod;

      // Efeitos especiais de Boss na autobatalha (Mafra, Yuriko, Marshall, Aranha Gigante)
      if (selectedSkill.specialEffect === 'suppress_heroes') {
        for (const h of aliveHeroes) {
          h.atb = Math.max(0, h.atb - 20);
        }
      } else if (selectedSkill.specialEffect === 'gravity_crush') {
        for (const h of aliveHeroes) {
          h.atb = Math.max(0, h.atb - 28);
        }
      } else if (selectedSkill.specialEffect === 'web_snare') {
        for (const h of aliveHeroes) {
          h.atb = Math.max(0, h.atb - 24);
        }
      }

      const applyHitToHero = (target: InternalHero, dmgScale = 1): string => {
        if (randomFn() < target.dodgeChance) {
          return `${target.codename} esquivou!`;
        }
        const effectiveReduction =
          selectedSkill.specialEffect === 'predator_tail'
            ? target.damageReduction * 0.45
            : target.damageReduction;
        let dmg = Math.max(5, Math.round(rawBossDmg * dmgScale * (1 - effectiveReduction)));
        if (target.shield > 0) {
          const absorbed = Math.min(target.shield, dmg);
          target.shield -= absorbed;
          dmg -= absorbed;
        }
        target.hp = Math.max(0, target.hp - dmg);

        let extra = `-${dmg} HP`;

        // Imortalidade de 1º golpe fatal (Sofia / Bastião / Nick copiando Sofia)
        if (target.hp === 0 && target.deathSaveAvailable) {
          target.deathSaveAvailable = false;
          target.hp = 15;
          extra += ' (SOBREVIVEU!)';
        } else if (target.hp === 0) {
          target.alive = false;
          extra += ` (${g(target.agent, 'NOCAUTEADO', 'NOCAUTEADA', { situation: 'combat' })}!)`;
        } else if (selectedSkill.stunChance) {
          const effectiveStun = clamp(selectedSkill.stunChance * (1 - target.stunResist), 0.05, 0.8);
          if (randomFn() < effectiveStun) {
            target.stunnedTurns = 1;
            stunsSuffered += 1;
            extra += ' + ⚡STUN!';
          }
        }
        return `${target.codename}: ${extra}`;
      };

      if (selectedSkill.isAoe) {
        const summaries = aliveHeroes.map((h) => applyHitToHero(h, 1));
        pushLog(
          boss.id,
          boss.name,
          'boss',
          'skill',
          `⚡ ${boss.name} disparou ${selectedSkill.name}! ${summaries.join(' | ')}`,
        );
      } else {
        // Escolher alvo ponderado (Bastião / Slot 1 absorvem mais foco)
        const totalWeight = aliveHeroes.reduce((acc, h) => acc + h.tauntWeight, 0);
        let roll = randomFn() * totalWeight;
        let target = aliveHeroes[0];
        for (const h of aliveHeroes) {
          roll -= h.tauntWeight;
          if (roll <= 0) {
            target = h;
            break;
          }
        }
        const summary = applyHitToHero(target, 1);
        pushLog(
          boss.id,
          boss.name,
          'boss',
          selectedSkill.stunChance && selectedSkill.stunChance >= 0.5 ? 'stun' : 'attack',
          `⚡ ${boss.name} usou ${selectedSkill.name} → ${summary}`,
        );
      }

      if (heroes.every((h) => !h.alive)) {
        pushLog(
          'system',
          'VICA',
          'system',
          'ko',
          `⚠ O esquadrão foi repelido por ${boss.name}. Retirada de emergência acionada!`,
        );
        break;
      }
    }
  }

  // Se o boss Marshall foi derrotado antes de disparar Fase 2 (ex.: golpe único), Trinity ainda parte no desfecho
  if (boss.id === 'boss_marshall' && !options.trinityAlreadyDeceased && !trinityDied) {
    trinityDied = true;
    pushLog(
      'system',
      'SISTEMA MÉDICO',
      'system',
      'ko',
      '💔 No silêncio do laboratório sob o Colégio St. Bernard (Millewood), os sinais vitais de Trinity se apagam em definitivo. A perda marcará Nick "Touchdown" Rossi para sempre.',
    );
  }

  // Epílogos narrativos de vitória dos chefões Supernovas!
  if (bossState.hp <= 0) {
    if (boss.id === 'boss_cataclisma') {
      pushLog(
        'system',
        'AETHER STORM',
        'system',
        'phase',
        '❄ A máscara criogênica cede e Dr. Cataclisma cai de joelhos, ainda vivo. Cyberpunk envia o comando final desligando o satélite Aether Storm na estratosfera de São Paulo!',
      );
      if (heroes.some((h) => h.id === 'agent_frostbite') && heroes.some((h) => h.id === 'agent_tyler')) {
        pushLog(
          'agent_frostbite',
          'Frostbite',
          'hero',
          'phase',
          'Frostbite olha para Tyler no silêncio da câmara: "Ei, Tyler... valeu por nunca ter me julgado por aquela nevasca antiga."',
        );
      }
    } else if (boss.id === 'boss_valkor') {
      pushLog(
        'boss_valkor',
        boss.name,
        'boss',
        'phase',
        '⚔ Valkor finca a espada Sedenta na areia com um sorriso honrado: "COMBATE MAGNÍFICO! Vocês conquistaram o Selo da Guerra — sigam ao Castelo Roxo, consultem a alma do membro da Aliança Skyfall e retornem livres ao mundo dos vivos!"',
      );
    } else if (boss.id === 'boss_conde_vlad') {
      pushLog(
        'agent_singularidade',
        'Singularidade',
        'hero',
        'phase',
        '⚪ Dr. Victor Dexte White ("Singularidade"): "Conde Vlad neutralizado! Os arquivos criptografados dele mostram que alguém está estudando os descendentes da Aliança Skyfall... Se precisarem de um cientista na equipe, estou à disposição da VICA!"',
      );
    }
  }

  const originalAssignedIds = new Set(assignments.map((a) => a.agentId));
  const rosterHeroes = heroes.filter((h) => originalAssignedIds.has(h.id));

  return {
    bossId: boss.id,
    bossName: `${boss.name} "${boss.codename}"`,
    victory: bossState.hp <= 0,
    totalSteps: step,
    participantIds: rosterHeroes.map((h) => h.id),
    survivingHeroIds: rosterHeroes.filter((h) => h.alive).map((h) => h.id),
    downedHeroIds: rosterHeroes.filter((h) => !h.alive).map((h) => h.id),
    trinityDied,
    damageDealtByHero,
    stunsSuffered,
    activeSynergies: validation.activeSynergies,
    activeDispatchPerks: validation.activeDispatchPerks,
    nickMimic: validation.nickMimic,
    injuryImmuneAgentIds,
    timeline,
  };
}
