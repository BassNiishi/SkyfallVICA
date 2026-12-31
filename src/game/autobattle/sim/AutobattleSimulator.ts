import { INITIAL_FACILITIES } from '../../../data/facilities';
import { ALL_VICA_HEROES } from '../../../data/heroes';
import { VICA_SYNERGIES } from '../../../data/synergies';
import {
  clamp,
  computeAffinityMimic,
  getInjuryAdjustedStats,
  getUnlockedAbilities,
} from '../../calculations/AgentStatsService';
import { evaluateSynergies } from '../../calculations/SynergyService';
import { GAME_CONFIG } from '../../config/gameConfig';
import {
  ALL_STAT_KEYS,
  type AgentState,
  type CallInstance,
  type StatVector,
} from '../../models/types';
import type { BossBattleLogEntry, BossBattleResult, CombatantFrame } from '../../systems/BossBattleEngine';
import { computeFacilityBonuses } from '../../systems/FacilityService';
import { getLoyaltyTier } from '../../systems/SatisfactionService';
import { getBossBattleProfile } from '../data/bossBattleProfiles';
import { getHeroBattleProfile } from '../data/heroBattleProfiles';
import {
  AUTOBATTLE_ARENA_HEIGHT,
  AUTOBATTLE_ARENA_WIDTH,
  AUTOBATTLE_DT,
  AUTOBATTLE_ENRAGE_SEC,
  AUTOBATTLE_MAX_SIM_SEC,
  AUTOBATTLE_TICK_RATE,
  type AutobattleEvent,
  type AutobattleInput,
  type AutobattleResult,
  type BattleRole,
  type BattleUnitInitialSnapshot,
  type HeroBattlePerformance,
  type HeroBattleProfile,
  type HeroSkillConfig,
  type ProjectileStyle,
  type UltimateCondition,
} from '../types';
import { createSeededRng } from './seededRng';

const ARENA_MIN_X = 26;
const ARENA_MAX_X = 294;
const ARENA_MIN_Y = 64;
const ARENA_MAX_Y = 152;

interface SimHero {
  agent: AgentState;
  profile: HeroBattleProfile;
  id: string;
  name: string;
  codename: string;
  role: BattleRole;
  slot: number;
  x: number;
  y: number;
  facing: -1 | 1;
  hp: number;
  maxHp: number;
  shield: number;
  atk: number;
  def: number;
  speed: number;
  range: number;
  basicIsRanged: boolean;
  basicProjectileStyle?: ProjectileStyle;
  baseAttackCooldown: number;
  attackCd: number;
  skillCd: number;
  skill2Cd: number;
  hasSkill1: boolean;
  hasSkill2: boolean;
  hasUltimate: boolean;
  ultimateUsed: boolean;
  stunTimer: number;
  buffAtkPct: number;
  buffTimer: number;
  buffDefBonus: number;
  buffDefTimer: number;
  atkSpeedBuffPct: number;
  atkSpeedBuffTimer: number;
  regenPerSec: number;
  regenTimer: number;
  regenAccum: number;
  ccImmuneTimer: number;
  tauntOverrideTimer: number;
  reviveAvailable: boolean;
  reaverBeastActive: boolean;
  /** Canalização da Ultimate do Playlist: 3s carga -> 5s feixe gigante estilo Vel'Koz (interrompível por Stun!) */
  channelPhase: 'none' | 'charging' | 'firing';
  channelTimer: number;
  beamPulseTimer: number;
  critChance: number;
  dodgeChance: number;
  stunResist: number;
  tauntWeight: number;
  lifestealRatio: number;
  deathSaveAvailable: boolean;
  alive: boolean;
  flankAngle: number;
  damageDealt: number;
  healingDone: number;
  shieldGranted: number;
  damageTaken: number;
  skillsUsed: number;
  lastEmittedX: number;
  lastEmittedY: number;
}

interface SimBoss {
  id: string;
  name: string;
  codename: string;
  x: number;
  y: number;
  facing: -1 | 1;
  hp: number;
  maxHp: number;
  baseAtk: number;
  def: number;
  baseSpeed: number;
  attackRange: number;
  basicCooldown: number;
  attackCd: number;
  aoeCd: number;
  aoeCooldown: number;
  aoeRadius: number;
  aoeWindupSec: number;
  aoeName: string;
  aoeStunSec: number;
  stunTimer: number;
  debuffAtkPct: number;
  debuffSpeedPct: number;
  debuffTimer: number;
  /** Marca da Jogada Ensaiada (Touchdown Nv.05): aliados causam +24% dano no alvo marcado por 4s */
  markedTimer: number;
  phase2: boolean;
  enraged: boolean;
  enrageStacks: number;
  enrageNextStackSec: number;
  lastEmittedX: number;
  lastEmittedY: number;
}

interface ActiveAoeTelegraph {
  skillId: string;
  skillName: string;
  x: number;
  y: number;
  radius: number;
  resolveTick: number;
  damageMult: number;
  stunSec: number;
}

function dist(x1: number, y1: number, x2: number, y2: number): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function makeSyntheticCall(input: AutobattleInput): CallInstance {
  const { boss } = input;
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

function computeInitialHeroPosition(role: BattleRole, roleIndex: number, roleTotal: number): { x: number; y: number } {
  const baseX =
    role === 'tanque' ? 92 : role === 'melee' ? 74 : role === 'ranged' ? 50 : 38;
  const spread = roleTotal <= 1 ? 0 : (roleIndex / (roleTotal - 1) - 0.5) * 62;
  return {
    x: clamp(baseX, ARENA_MIN_X, ARENA_MAX_X),
    y: clamp(108 + spread, ARENA_MIN_Y + 8, ARENA_MAX_Y - 8),
  };
}

function checkUltimateCondition(
  cond: UltimateCondition,
  hero: SimHero,
  heroes: readonly SimHero[],
  boss: SimBoss,
  timeSec: number,
): boolean {
  const alive = heroes.filter((h) => h.alive);
  switch (cond) {
    case 'boss_phase2':
      return boss.phase2 || timeSec >= 20;
    case 'boss_below_65':
      return boss.hp <= boss.maxHp * 0.65 || timeSec >= 16;
    case '2_allies_below_40': {
      const lowCount = alive.filter((h) => h.hp / h.maxHp <= 0.45).length;
      return lowCount >= Math.min(2, alive.length) || (boss.phase2 && alive.some((h) => h.hp / h.maxHp <= 0.55));
    }
    case '1_ally_below_35':
      return alive.some((h) => h.hp / h.maxHp <= 0.4) || boss.phase2;
    case 'self_below_55':
      return hero.hp / hero.maxHp <= 0.55 || boss.phase2;
    case 'after_10s':
      return timeSec >= 10;
    default:
      return boss.phase2;
  }
}

/**
 * Simulação pura e determinística (20 ticks/s, sem DOM/Canvas) de uma Boss Fight animada.
 * Regra de progressão: Nv.01 Passiva, Nv.03 Ativa 1, Nv.05 Ativa 2, Nv.10 Ultimate (1x/luta).
 */
export function runAutobattleSimulation(input: AutobattleInput): AutobattleResult {
  const rng = createSeededRng(input.seed);
  const bossDef = input.boss;
  const bossProfile = getBossBattleProfile(bossDef.id);
  const facilities = input.facilities ?? INITIAL_FACILITIES;
  const synergies = input.synergies ?? VICA_SYNERGIES;
  const pairAffinities = input.pairAffinities ?? {};
  const facBonuses = computeFacilityBonuses(facilities);
  const ignoreLocks = Boolean(input.ignoreLevelLocks);

  const orderedHeroes: Array<{ agent: AgentState; slot: number }> = input.assignments
    ? [...input.assignments]
        .sort((a, b) => a.slot - b.slot)
        .map((a) => ({
          agent: input.heroes.find((h) => h.id === a.agentId),
          slot: a.slot,
        }))
        .filter((x): x is { agent: AgentState; slot: number } => Boolean(x.agent && x.agent.injuryLevel < 2))
    : input.heroes
        .filter((h) => h.injuryLevel < 2 && h.availabilityStatus !== 'downed')
        .slice(0, bossDef.maxParticipants)
        .map((agent, idx) => ({ agent, slot: idx }));

  const rosterPool = input.allRosterAgents ?? input.heroes;
  const agentMap = new Map(rosterPool.map((a) => [a.id, a]));
  for (const h of orderedHeroes) {
    agentMap.set(h.agent.id, h.agent);
  }

  const teamAgents = orderedHeroes.map((h) => h.agent);
  const syntheticCall = makeSyntheticCall(input);
  const synRes = evaluateSynergies(
    teamAgents.map((a) => a.id),
    syntheticCall,
    synergies,
    pairAffinities,
    agentMap,
    input.social,
  );

  // Passivas Nv.01 globais
  const hasEddiePassive = teamAgents.some(
    (a) => a.id === 'agent_eddie' && (a.level >= 1 || ignoreLocks),
  );
  const hasOtherSpeedPassive = teamAgents.some((a) =>
    getUnlockedAbilities(a).some(
      (ab) =>
        ab.id === 'frostbite_linhas_gelo' ||
        ab.id === 'zap_sinapses' ||
        ab.id === 'vlad_enxame_morcegos',
    ),
  );
  const hasSofiaInTeam = teamAgents.some((a) => a.id === 'agent_sofia');
  const hasSpectraRead = teamAgents.some(
    (a) => a.id === 'agent_spectra' && (a.level >= 1 || ignoreLocks),
  );
  const hasSpectraSuppress = teamAgents.some(
    (a) => a.id === 'agent_spectra' && (a.level >= 3 || ignoreLocks),
  );
  const hasSpectraContainment =
    teamAgents.length >= 2 &&
    teamAgents.some((a) => a.id === 'agent_spectra' && (a.level >= 5 || ignoreLocks));
  const hasSpectraAbsolute = teamAgents.some(
    (a) => a.id === 'agent_spectra' && (a.level >= 10 || ignoreLocks),
  );
  const hasTrevorSlot0 = orderedHeroes.some(
    (h) => h.slot === 0 && teamAgents.length >= 2 && getUnlockedAbilities(h.agent).some((ab) => ab.id === 'trevor_comando_tatico'),
  );

  // Wildcard Nv.05 Cópia Perfeita / Nv.10 Todos por Um
  const wildcardAgent = teamAgents.find((a) => a.id === 'agent_wildcard');
  const wildcardHasLv5 = Boolean(wildcardAgent && (wildcardAgent.level >= 5 || ignoreLocks));
  let wildcardCopiedStats: StatVector | null = null;
  if (wildcardAgent && wildcardHasLv5) {
    const reqTarget = wildcardAgent.wildcardPerfectCopyTargetId
      ? agentMap.get(wildcardAgent.wildcardPerfectCopyTargetId)
      : undefined;
    const validReq = reqTarget && reqTarget.id !== wildcardAgent.id && reqTarget.injuryLevel < 2 ? reqTarget : null;
    const bestRoster = Array.from(agentMap.values())
      .filter((a) => a.id !== wildcardAgent.id && a.injuryLevel < 2)
      .sort((a, b) => {
        const ovrA = ALL_STAT_KEYS.reduce((s, k) => s + a.stats[k], 0);
        const ovrB = ALL_STAT_KEYS.reduce((s, k) => s + b.stats[k], 0);
        return ovrB - ovrA;
      })[0];
    const picked = validReq ?? bestRoster;
    if (picked) wildcardCopiedStats = { ...picked.stats };
  }

  // Touchdown Nv.01 Mimetismo: copia atributos E o ataque básico do aliado de maior afinidade!
  const nickInTeam = teamAgents.find((a) => a.id === 'agent_nick');
  const nickMimic =
    nickInTeam && teamAgents.length >= 2 && (nickInTeam.level >= 1 || ignoreLocks)
      ? computeAffinityMimic(
          nickInTeam,
          teamAgents.filter((t) => t.id !== 'agent_nick'),
          syntheticCall,
        )
      : null;
  const nickCopiedBasicProfile = nickMimic
    ? getHeroBattleProfile(nickMimic.targetAgentId)
    : null;

  const teamCharismaSum = teamAgents.reduce((sum, a) => sum + getInjuryAdjustedStats(a).charisma, 0);
  const teamCritAura = Math.min(0.18, teamCharismaSum * 0.01);
  const synergyDmgBonus = synRes.activeSynergies.length * 0.07;

  const roleBuckets: Record<BattleRole, string[]> = { tanque: [], melee: [], ranged: [], suporte: [] };
  for (const h of orderedHeroes) {
    const prof = getHeroBattleProfile(h.agent.id);
    roleBuckets[prof.papel].push(h.agent.id);
  }

  const injuryImmuneAgentIds: string[] = [];
  let meleeFlankCounter = 0;

  const heroes: SimHero[] = orderedHeroes.map(({ agent, slot }) => {
    const profile = getHeroBattleProfile(agent.id);
    const unlockedIds = new Set(getUnlockedAbilities(agent).map((ab) => ab.id));
    // Reaver na boss fight inicia em forma normal e entra em Forma Bestial em <= 50% HP!
    const stats =
      agent.id === 'agent_reaver'
        ? getInjuryAdjustedStats({ ...agent, reaverForm: 'human' })
        : { ...getInjuryAdjustedStats(agent) };

    // Sinergia Shinigami Girl + Zumbi Específico: +1 em todos os 5 atributos para Zumbi!
    if (agent.id === 'agent_zumbi' && hasSofiaInTeam) {
      for (const k of ALL_STAT_KEYS) {
        stats[k] = clamp(stats[k] + 1, 0, GAME_CONFIG.stats.max);
      }
    }

    if (agent.id === 'agent_wildcard' && wildcardCopiedStats) {
      const pen = agent.injuryLevel * GAME_CONFIG.stats.injuryPenaltyPerLevel;
      for (const k of ALL_STAT_KEYS) {
        stats[k] = wildcardCopiedStats[k] <= 0 ? 0 : clamp(wildcardCopiedStats[k] - pen, 1, GAME_CONFIG.stats.max);
      }
    }
    if (agent.id === 'agent_nick' && nickMimic && nickMimic.tier.level >= 1) {
      for (const k of ALL_STAT_KEYS) {
        const b = nickMimic.copiedStats[k];
        if (b) stats[k] = clamp(stats[k] + b, 1, GAME_CONFIG.stats.max);
      }
    }
    if (hasTrevorSlot0) {
      stats.combat = clamp(stats.combat + 1, 1, GAME_CONFIG.stats.max);
      stats.intellect = clamp(stats.intellect + 1, 1, GAME_CONFIG.stats.max);
    }
    if (hasSpectraContainment) {
      stats.vigor = clamp(stats.vigor + 2, 1, GAME_CONFIG.stats.max);
      stats.combat = clamp(stats.combat + 1, 1, GAME_CONFIG.stats.max);
    }
    if (hasSpectraAbsolute) {
      stats.intellect = clamp(stats.intellect + 2, 1, GAME_CONFIG.stats.max);
      stats.combat = clamp(stats.combat + 2, 1, GAME_CONFIG.stats.max);
    }
    if (unlockedIds.has('vlad_bebado_sobrio') && agent.isSoberForShift) {
      stats.combat = clamp(stats.combat + 3, 1, GAME_CONFIG.stats.max);
      stats.agility = clamp(stats.agility + 2, 1, GAME_CONFIG.stats.max);
    }

    const hasFirstImmunity = getUnlockedAbilities(agent).some((ab) => ab.effectType === 'injury_immunity_first');
    if (hasFirstImmunity && !agent.firstInjuryImmunityUsed) {
      injuryImmuneAgentIds.push(agent.id);
    }

    const loyalty = getLoyaltyTier(agent.satisfaction);
    const loyaltyMult =
      loyalty === 'loyal' ? 1.08 : loyalty === 'discontent' ? 0.92 : loyalty === 'insubordinate' ? 0.86 : 1.0;
    const emberVsBlaze = bossDef.id === 'boss_labareda' && agent.id === 'agent_ember';
    const spyMod = agent.startsAsSpy && !agent.spyRedeemed ? 0.82 : 1.0;
    const drunkMod = unlockedIds.has('vlad_bebado_sobrio') && !agent.isSoberForShift ? 0.9 : 1.0;

    const maxHp = Math.round(
      (105 + stats.vigor * 26 + agent.level * 5 + (profile.papel === 'tanque' ? 45 : profile.papel === 'melee' ? 16 : 0)) *
        (agent.injuryLevel === 1 ? 0.84 : 1),
    );
    const atk = Math.round(
      (12 + stats.combat * 4.2 + stats.intellect * 1.2 + agent.level * 0.9) *
        (1 + synergyDmgBonus + facBonuses.baseChanceBonus * 1.8 + (emberVsBlaze ? 0.32 : 0)) *
        loyaltyMult *
        spyMod *
        drunkMod,
    );
    const def = Math.round(
      4 +
        stats.vigor * 2.1 +
        (profile.papel === 'tanque' ? 6 : 0) +
        (emberVsBlaze ? 8 : 0) +
        (hasSpectraAbsolute ? 4 : 0),
    );

    // Playlist Nv.01 Drop de Frequência: velocidade de ataque (+15%) E movimento (+18%)!
    const moveSpeedMult = (hasEddiePassive ? 1.18 : 1) * (hasOtherSpeedPassive ? 1.1 : 1);
    const atkSpeedPassiveMult = hasEddiePassive ? 1.15 : 1;
    const speed = Math.round((profile.baseSpeed + stats.agility * 2.6) * moveSpeedMult);
    const attackCooldown = clamp(
      profile.attackCooldown / ((1 + stats.agility * 0.028) * atkSpeedPassiveMult),
      0.48,
      1.35,
    );

    // Touchdown Nv.01 copia também o ataque básico (alcance & projétil) do aliado de maior afinidade!
    const copiedRanged =
      agent.id === 'agent_nick' && nickCopiedBasicProfile
        ? nickCopiedBasicProfile.papel === 'ranged' || nickCopiedBasicProfile.papel === 'suporte'
        : profile.papel === 'ranged' || profile.papel === 'suporte';
    const effectiveRange =
      agent.id === 'agent_nick' && nickCopiedBasicProfile
        ? Math.max(profile.range, nickCopiedBasicProfile.range)
        : profile.range;
    const effectiveBasicProj =
      agent.id === 'agent_nick' && nickCopiedBasicProfile
        ? nickCopiedBasicProfile.projectileStyle
        : profile.projectileStyle;

    const bucket = roleBuckets[profile.papel];
    const roleIdx = Math.max(0, bucket.indexOf(agent.id));
    const pos = computeInitialHeroPosition(profile.papel, roleIdx, bucket.length);

    let flankAngle = Math.PI;
    if (profile.papel === 'melee') {
      const angles = [-2.25, 2.25, -1.45, 1.45, Math.PI];
      flankAngle = angles[meleeFlankCounter % angles.length];
      meleeFlankCounter += 1;
    }

    const startShield = hasSpectraContainment ? 24 : 0;
    const hasSkill1 = ignoreLocks || agent.level >= 3;
    const hasSkill2 = ignoreLocks || agent.level >= 5;
    const hasUltimate = ignoreLocks || agent.level >= 10;
    const zumbiHasRevive = agent.id === 'agent_zumbi' && (ignoreLocks || agent.level >= 3);

    return {
      agent,
      profile,
      id: agent.id,
      name: agent.name,
      codename: agent.codename,
      role: profile.papel,
      slot,
      x: pos.x,
      y: pos.y,
      facing: 1,
      hp: maxHp,
      maxHp,
      shield: startShield,
      atk,
      def,
      speed,
      range: effectiveRange,
      basicIsRanged: copiedRanged,
      basicProjectileStyle: effectiveBasicProj,
      baseAttackCooldown: attackCooldown,
      attackCd: round1(0.35 + rng() * 0.35),
      skillCd: round1(profile.skill.cooldown * 0.4 + rng() * 0.5),
      skill2Cd: round1((profile.skill2?.cooldown ?? 7) * 0.65 + rng() * 0.6),
      hasSkill1,
      hasSkill2,
      hasUltimate,
      ultimateUsed: false,
      stunTimer: 0,
      buffAtkPct: 0,
      buffTimer: 0,
      buffDefBonus: 0,
      buffDefTimer: 0,
      atkSpeedBuffPct: 0,
      atkSpeedBuffTimer: 0,
      regenPerSec: 0,
      regenTimer: 0,
      regenAccum: 0,
      ccImmuneTimer: 0,
      tauntOverrideTimer: 0,
      reviveAvailable: zumbiHasRevive,
      reaverBeastActive: false,
      channelPhase: 'none',
      channelTimer: 0,
      beamPulseTimer: 0,
      critChance: clamp(
        0.08 +
          teamCritAura +
          stats.intellect * 0.022 +
          (hasSpectraRead ? 0.1 : 0) +
          (unlockedIds.has('zumbi_coincidencia') ? 0.18 : 0),
        0.05,
        0.65,
      ),
      dodgeChance: clamp(
        stats.agility * 0.018 + (agent.id === 'agent_spectra' && hasSpectraRead ? 0.12 : 0),
        0.02,
        0.35,
      ),
      stunResist: clamp(
        0.1 +
          stats.vigor * 0.05 +
          (hasTrevorSlot0 ? 0.15 : 0) +
          (hasSpectraRead ? 0.18 : 0) +
          (loyalty === 'loyal' ? 0.1 : 0),
        0.1,
        0.88,
      ),
      tauntWeight: profile.papel === 'tanque' ? 3.2 : profile.papel === 'melee' ? 1.4 : 0.75,
      lifestealRatio: unlockedIds.has('sofia_transformacao_ceifador') ? 0.2 : 0,
      deathSaveAvailable:
        hasFirstImmunity || Boolean(nickMimic?.copiedInjuryImmunity && agent.id === 'agent_nick'),
      alive: true,
      flankAngle,
      damageDealt: 0,
      healingDone: 0,
      shieldGranted: startShield,
      damageTaken: 0,
      skillsUsed: 0,
      lastEmittedX: pos.x,
      lastEmittedY: pos.y,
    };
  });

  const spectraCombatDebuff = (hasSpectraSuppress ? 2 : 0) + (hasSpectraAbsolute ? 2 : 0);
  const spectraAgilityDebuff = (hasSpectraSuppress ? 1 : 0) + (hasSpectraAbsolute ? 2 : 0);
  const effBossCombat = Math.max(2, bossDef.stats.combat - spectraCombatDebuff);
  const effBossAgility = Math.max(1, bossDef.stats.agility - spectraAgilityDebuff);
  const realTimeBossMaxHp = Math.round(bossDef.maxHp * 3.8);

  const boss: SimBoss = {
    id: bossDef.id,
    name: bossDef.name,
    codename: bossDef.codename,
    x: 248,
    y: 108,
    facing: -1,
    hp: realTimeBossMaxHp,
    maxHp: realTimeBossMaxHp,
    baseAtk: Math.round(32 + effBossCombat * 7.2),
    def: Math.round(7 + bossDef.stats.vigor * 2.2),
    baseSpeed: Math.round(bossProfile.moveSpeed + effBossAgility * 2.0),
    attackRange: bossProfile.attackRange,
    basicCooldown: Math.max(0.85, bossProfile.basicCooldown * 0.82),
    attackCd: 0.6,
    aoeCd: 2.5,
    aoeCooldown: bossProfile.aoeCooldown,
    aoeRadius: bossProfile.aoeRadius,
    aoeWindupSec: bossProfile.aoeWindupSec,
    aoeName: bossProfile.aoeName,
    aoeStunSec: bossProfile.aoeStunSec,
    stunTimer: 0,
    debuffAtkPct: 0,
    debuffSpeedPct: 0,
    debuffTimer: 0,
    markedTimer: 0,
    phase2: false,
    enraged: false,
    enrageStacks: 0,
    enrageNextStackSec: AUTOBATTLE_ENRAGE_SEC + 5,
    lastEmittedX: 248,
    lastEmittedY: 108,
  };

  const toSnapshot = (h: SimHero): BattleUnitInitialSnapshot => ({
    id: h.id,
    name: h.name,
    codename: h.codename,
    side: 'hero',
    role: h.role,
    x: h.x,
    y: h.y,
    hp: h.hp,
    maxHp: h.maxHp,
    shield: h.shield,
    atk: h.atk,
    def: h.def,
    speed: h.speed,
    range: h.range,
    accentColor: h.agent.portraitPlaceholder.accentColor,
    secondaryColor: h.agent.portraitPlaceholder.secondaryColor,
    initials: h.agent.portraitPlaceholder.initials,
    portraitPath: h.agent.portraitPath,
    sprite: h.profile.sprite,
    skillName: h.profile.skill.name,
    skillCooldown: h.profile.skill.cooldown,
    skill2Name: h.profile.skill2?.name,
    skill2Cooldown: h.profile.skill2?.cooldown,
    ultimateName: h.profile.ultimate.name,
    injuryLevel: h.agent.injuryLevel,
    level: h.agent.level,
  });

  const bossSnapshot: BattleUnitInitialSnapshot = {
    id: boss.id,
    name: boss.name,
    codename: boss.codename,
    side: 'boss',
    role: 'boss',
    x: boss.x,
    y: boss.y,
    hp: boss.hp,
    maxHp: boss.maxHp,
    shield: 0,
    atk: boss.baseAtk,
    def: boss.def,
    speed: boss.baseSpeed,
    range: boss.attackRange,
    accentColor: bossDef.accentColor,
    secondaryColor: bossDef.secondaryColor,
    initials: bossDef.initials,
    sprite: bossProfile.sprite,
    skillName: boss.aoeName,
    skillCooldown: boss.aoeCooldown,
    ultimateName: bossProfile.phase2Label,
  };

  const initialUnits: BattleUnitInitialSnapshot[] = [...heroes.map(toSnapshot), bossSnapshot];
  const events: AutobattleEvent[] = [];
  const legacyTimeline: BossBattleLogEntry[] = [];
  let legacyStep = 0;
  let stunsSuffered = 0;
  let trinityDied = false;
  let activeTelegraph: ActiveAoeTelegraph | null = null;

  const pushLegacy = (
    actorId: string,
    actorName: string,
    side: 'hero' | 'boss' | 'system',
    kind: BossBattleLogEntry['kind'],
    message: string,
  ) => {
    legacyStep += 1;
    const hFrames: CombatantFrame[] = heroes.map((h) => ({
      id: h.id,
      name: h.name,
      codename: h.codename,
      hp: h.hp,
      maxHp: h.maxHp,
      shield: h.shield,
      atb: 0,
      stunnedTurns: h.stunTimer > 0 ? 1 : 0,
      alive: h.alive,
      slot: h.slot,
      accentColor: h.agent.portraitPlaceholder.accentColor,
    }));
    legacyTimeline.push({
      step: legacyStep,
      actorId,
      actorName,
      side,
      kind,
      message,
      bossState: {
        id: boss.id,
        name: boss.name,
        codename: boss.codename,
        hp: boss.hp,
        maxHp: boss.maxHp,
        atb: 0,
        phase2: boss.phase2,
        antiSuperStacks: boss.debuffTimer > 0 ? 1 : 0,
        vulnerableTurns: boss.markedTimer > 0 ? 1 : 0,
      },
      heroesState: hFrames,
    });
  };

  pushLegacy(
    'system',
    'VICA',
    'system',
    'phase',
    `Esquadrão de ${heroes.length} herói(s) desembarcou em ${bossProfile.arena.name} contra ${boss.name} "${boss.codename}" (Seed #${input.seed}).`,
  );

  const applyDamageToBoss = (
    tick: number,
    timeSec: number,
    source: SimHero,
    rawDmg: number,
    forceCrit = false,
  ): number => {
    if (boss.hp <= 0) return 0;
    const isCrit = forceCrit || rng() < source.critChance;
    const defMit = 1 - boss.def / (boss.def + 46);
    const atkBuff = (1 + (source.buffTimer > 0 ? source.buffAtkPct : 0)) * (source.reaverBeastActive ? 1.35 : 1);
    const markedMult = boss.markedTimer > 0 ? 1.24 : 1;
    const finalDmg = Math.max(4, Math.round(rawDmg * atkBuff * markedMult * (isCrit ? 1.45 : 1) * defMit));
    boss.hp = Math.max(0, boss.hp - finalDmg);
    source.damageDealt += finalDmg;

    events.push({
      tick,
      timeSec,
      type: 'damage',
      sourceId: source.id,
      targetId: boss.id,
      amount: finalDmg,
      absorbedByShield: 0,
      isCrit,
      targetHp: boss.hp,
      targetMaxHp: boss.maxHp,
      targetShield: 0,
      x: round1(boss.x),
      y: round1(boss.y),
    });

    if (source.lifestealRatio > 0 && source.alive && source.hp < source.maxHp) {
      const healAmt = Math.max(3, Math.round(finalDmg * source.lifestealRatio));
      source.hp = Math.min(source.maxHp, source.hp + healAmt);
      source.healingDone += healAmt;
      events.push({
        tick,
        timeSec,
        type: 'heal',
        sourceId: source.id,
        targetId: source.id,
        amount: healAmt,
        targetHp: source.hp,
        targetMaxHp: source.maxHp,
        x: round1(source.x),
        y: round1(source.y),
      });
    }

    if (boss.hp <= 0) {
      events.push({
        tick,
        timeSec,
        type: 'death',
        unitId: boss.id,
        killerId: source.id,
        x: round1(boss.x),
        y: round1(boss.y),
      });
    }
    return finalDmg;
  };

  const applyDamageToHero = (
    tick: number,
    timeSec: number,
    target: SimHero,
    rawDmg: number,
    stunSec = 0,
  ): void => {
    if (!target.alive) return;
    if (rng() < target.dodgeChance) {
      events.push({
        tick,
        timeSec,
        type: 'status',
        sourceId: boss.id,
        targetId: target.id,
        status: 'buff',
        label: 'ESQUIVA!',
        x: round1(target.x),
        y: round1(target.y),
      });
      return;
    }

    const totalDef =
      target.def +
      (target.buffDefTimer > 0 ? target.buffDefBonus : 0) +
      (target.reaverBeastActive ? 10 : 0);
    const defMit = 1 - totalDef / (totalDef + 36);
    const bossDebuffMult = 1 - (boss.debuffTimer > 0 ? boss.debuffAtkPct : 0);
    const phaseMult = boss.phase2 ? bossProfile.phase2AtkMult : 1;
    const enrageMult = boss.enraged ? 1.65 + boss.enrageStacks * 0.2 : 1;
    let dmg = Math.max(5, Math.round(rawDmg * defMit * bossDebuffMult * phaseMult * enrageMult));

    let absorbed = 0;
    if (target.shield > 0) {
      absorbed = Math.min(target.shield, dmg);
      target.shield -= absorbed;
      dmg -= absorbed;
    }
    target.hp = Math.max(0, target.hp - dmg);
    target.damageTaken += dmg + absorbed;

    events.push({
      tick,
      timeSec,
      type: 'damage',
      sourceId: boss.id,
      targetId: target.id,
      amount: dmg,
      absorbedByShield: absorbed,
      isCrit: false,
      targetHp: target.hp,
      targetMaxHp: target.maxHp,
      targetShield: target.shield,
      x: round1(target.x),
      y: round1(target.y),
    });

    // Reaver: entra em Forma Bestial quando chega a 50% do HP (+atk speed, dano, defesa e velocidade)!
    if (
      target.id === 'agent_reaver' &&
      !target.reaverBeastActive &&
      target.hp > 0 &&
      target.hp <= target.maxHp * 0.5
    ) {
      target.reaverBeastActive = true;
      events.push({
        tick,
        timeSec,
        type: 'status',
        sourceId: target.id,
        targetId: target.id,
        status: 'transform',
        label: '🐺 FORMA BESTIAL!',
        x: round1(target.x),
        y: round1(target.y),
      });
      pushLegacy(
        target.id,
        target.codename,
        'hero',
        'phase',
        '🐺 Reaver chegou a 50% HP e assumiu a FORMA BESTIAL (+Atk Speed, Dano, Defesa e Velocidade)!',
      );
    }

    // Zumbi Específico Nv.03 (Corpo Morto-Vivo): uma vida extra após morrer -> volta com 50% HP!
    if (target.hp === 0 && target.reviveAvailable) {
      target.reviveAvailable = false;
      const reviveHp = Math.max(24, Math.round(target.maxHp * 0.5));
      target.hp = reviveHp;
      target.healingDone += reviveHp;
      events.push({
        tick,
        timeSec,
        type: 'status',
        sourceId: target.id,
        targetId: target.id,
        status: 'revive',
        label: '🧟 REVIVEU (50% HP)!',
        x: round1(target.x),
        y: round1(target.y),
      });
      events.push({
        tick,
        timeSec,
        type: 'heal',
        sourceId: target.id,
        targetId: target.id,
        amount: reviveHp,
        targetHp: target.hp,
        targetMaxHp: target.maxHp,
        x: round1(target.x),
        y: round1(target.y),
      });
      pushLegacy(
        target.id,
        target.codename,
        'hero',
        'heal',
        `🧟 ${target.codename} ativou Corpo Morto-Vivo e levantou com 50% do HP (${reviveHp})!`,
      );
      return;
    }

    if (target.hp === 0 && target.deathSaveAvailable) {
      target.deathSaveAvailable = false;
      target.hp = Math.max(18, Math.round(target.maxHp * 0.14));
      events.push({
        tick,
        timeSec,
        type: 'status',
        sourceId: target.id,
        targetId: target.id,
        status: 'death_save',
        label: 'SOBREVIVEU!',
        x: round1(target.x),
        y: round1(target.y),
      });
      pushLegacy(target.id, target.codename, 'hero', 'skill', `${target.codename} resistiu a um golpe fatal!`);
    } else if (target.hp === 0) {
      target.alive = false;
      target.channelPhase = 'none';
      events.push({
        tick,
        timeSec,
        type: 'death',
        unitId: target.id,
        killerId: boss.id,
        x: round1(target.x),
        y: round1(target.y),
      });
      pushLegacy(target.id, target.codename, 'hero', 'ko', `${target.codename} foi derrubado por ${boss.name}!`);
      return;
    }

    // Controle de grupo (Stun): bloqueado se imune (Touchdown Nv.10); interrompe canalização do Playlist!
    if (stunSec > 0) {
      if (target.ccImmuneTimer > 0) {
        events.push({
          tick,
          timeSec,
          type: 'status',
          sourceId: target.id,
          targetId: target.id,
          status: 'buff',
          label: 'IMUNE CC!',
          x: round1(target.x),
          y: round1(target.y),
        });
      } else if (rng() > target.stunResist) {
        target.stunTimer = Math.max(target.stunTimer, stunSec);
        stunsSuffered += 1;
        events.push({
          tick,
          timeSec,
          type: 'status',
          sourceId: boss.id,
          targetId: target.id,
          status: 'stun',
          durationSec: stunSec,
          label: 'STUN!',
          x: round1(target.x),
          y: round1(target.y),
        });
        if (target.channelPhase !== 'none') {
          target.channelPhase = 'none';
          target.channelTimer = 0;
          events.push({
            tick,
            timeSec,
            type: 'status',
            sourceId: boss.id,
            targetId: target.id,
            status: 'channel_interrupted',
            label: 'FEIXE INTERROMPIDO!',
            x: round1(target.x),
            y: round1(target.y),
          });
          pushLegacy(
            target.id,
            target.codename,
            'boss',
            'stun',
            `⚡ O carregamento do Feixe Sônico de ${target.codename} foi INTERROMPIDO por Stun!`,
          );
        }
      }
    }
  };

  // Executa uma skill ativa (Nv.03 ou Nv.05) de um herói
  const tryCastHeroSkill = (
    tick: number,
    timeSec: number,
    h: SimHero,
    sk: HeroSkillConfig,
    dBoss: number,
  ): boolean => {
    const skillRange = sk.range ?? Math.max(h.range + 16, 48);

    if (sk.tipo === 'heal') {
      const injuredAlly = [...heroes.filter((a) => a.alive)].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (!injuredAlly || injuredAlly.hp >= injuredAlly.maxHp * 0.92) return false;
      const healAmt = Math.round(sk.valor + h.atk * 0.65);
      const before = injuredAlly.hp;
      injuredAlly.hp = Math.min(injuredAlly.maxHp, injuredAlly.hp + healAmt);
      h.healingDone += Math.max(injuredAlly.hp - before, Math.round(healAmt * 0.4));
      events.push({
        tick,
        timeSec,
        type: 'skill',
        actorId: h.id,
        targetId: injuredAlly.id,
        skillId: sk.id,
        skillName: sk.name,
        x: round1(h.x),
        y: round1(h.y),
        targetX: round1(injuredAlly.x),
        targetY: round1(injuredAlly.y),
      });
      events.push({
        tick,
        timeSec,
        type: 'heal',
        sourceId: h.id,
        targetId: injuredAlly.id,
        amount: healAmt,
        targetHp: injuredAlly.hp,
        targetMaxHp: injuredAlly.maxHp,
        x: round1(injuredAlly.x),
        y: round1(injuredAlly.y),
      });
      if (sk.shieldAmount) {
        injuredAlly.shield += sk.shieldAmount;
        h.shieldGranted += sk.shieldAmount;
      }
      return true;
    }

    if (sk.tipo === 'shield') {
      const targets = sk.alvo === 'equipe' ? heroes.filter((a) => a.alive) : [h];
      const shieldAmt = Math.round((sk.shieldAmount ?? sk.valor) + h.def * 0.9);
      events.push({
        tick,
        timeSec,
        type: 'skill',
        actorId: h.id,
        skillId: sk.id,
        skillName: sk.name,
        x: round1(h.x),
        y: round1(h.y),
      });
      for (const t of targets) {
        t.shield += shieldAmt;
        h.shieldGranted += shieldAmt;
        events.push({
          tick,
          timeSec,
          type: 'status',
          sourceId: h.id,
          targetId: t.id,
          status: 'shield',
          value: shieldAmt,
          label: `+${shieldAmt} ESC`,
          x: round1(t.x),
          y: round1(t.y),
        });
      }
      return true;
    }

    if (sk.tipo === 'buff_team_atk_speed') {
      // Touchdown Nv.03 Discurso de Capitão: grito que dá velocidade de ataque à equipe por 4s!
      events.push({
        tick,
        timeSec,
        type: 'skill',
        actorId: h.id,
        skillId: sk.id,
        skillName: sk.name,
        x: round1(h.x),
        y: round1(h.y),
      });
      for (const ally of heroes.filter((a) => a.alive)) {
        ally.atkSpeedBuffPct = Math.max(ally.atkSpeedBuffPct, sk.valor);
        ally.atkSpeedBuffTimer = Math.max(ally.atkSpeedBuffTimer, 4.0);
        events.push({
          tick,
          timeSec,
          type: 'status',
          sourceId: h.id,
          targetId: ally.id,
          status: 'buff',
          durationSec: 4.0,
          label: `+${Math.round(sk.valor * 100)}% VEL.ATK`,
          x: round1(ally.x),
          y: round1(ally.y),
        });
      }
      return true;
    }

    if (sk.tipo === 'self_buff_atk_def') {
      // Playlist Nv.03 Sintonia de Palco (ou Reaver Instinto): autobuff de ataque e defesa!
      events.push({
        tick,
        timeSec,
        type: 'skill',
        actorId: h.id,
        skillId: sk.id,
        skillName: sk.name,
        x: round1(h.x),
        y: round1(h.y),
      });
      h.buffAtkPct = Math.max(h.buffAtkPct, sk.valor);
      h.buffTimer = Math.max(h.buffTimer, 4.5);
      h.buffDefBonus = Math.max(h.buffDefBonus, 10);
      h.buffDefTimer = Math.max(h.buffDefTimer, 4.5);
      events.push({
        tick,
        timeSec,
        type: 'status',
        sourceId: h.id,
        targetId: h.id,
        status: 'buff',
        durationSec: 4.5,
        label: '+ATK / +DEF',
        x: round1(h.x),
        y: round1(h.y),
      });
      return true;
    }

    if (sk.tipo === 'mark_boss_dash') {
      // Touchdown Nv.05 Jogada Ensaiada: investida no boss + marca alvo por 4s (+24% dano dos aliados!)
      if (dBoss > 96) return false;
      const ang = Math.atan2(boss.y - h.y, boss.x - h.x);
      h.x = clamp(boss.x - Math.cos(ang) * 28, ARENA_MIN_X, ARENA_MAX_X);
      h.y = clamp(boss.y - Math.sin(ang) * 24, ARENA_MIN_Y, ARENA_MAX_Y);
      events.push({
        tick,
        timeSec,
        type: 'move',
        unitId: h.id,
        x: round1(h.x),
        y: round1(h.y),
        facing: boss.x >= h.x ? 1 : -1,
      });
      events.push({
        tick,
        timeSec,
        type: 'skill',
        actorId: h.id,
        targetId: boss.id,
        skillId: sk.id,
        skillName: sk.name,
        x: round1(h.x),
        y: round1(h.y),
        targetX: round1(boss.x),
        targetY: round1(boss.y),
      });
      boss.markedTimer = Math.max(boss.markedTimer, 4.0);
      events.push({
        tick,
        timeSec,
        type: 'status',
        sourceId: h.id,
        targetId: boss.id,
        status: 'marked',
        durationSec: 4.0,
        label: '🎯 MARCADO (+24% DANO)',
        x: round1(boss.x),
        y: round1(boss.y),
      });
      applyDamageToBoss(tick, timeSec, h, h.atk * sk.valor);
      return true;
    }

    if (sk.tipo === 'buff_team') {
      events.push({
        tick,
        timeSec,
        type: 'skill',
        actorId: h.id,
        skillId: sk.id,
        skillName: sk.name,
        x: round1(h.x),
        y: round1(h.y),
      });
      for (const ally of heroes.filter((a) => a.alive)) {
        ally.buffAtkPct = Math.max(ally.buffAtkPct, 0.16);
        ally.buffTimer = Math.max(ally.buffTimer, 4.5);
      }
      if (dBoss <= skillRange + 20) {
        applyDamageToBoss(tick, timeSec, h, h.atk * sk.valor);
      }
      return true;
    }

    if (dBoss > skillRange + (sk.tipo === 'dash_strike' ? 42 : 0)) return false;

    if (sk.tipo === 'dash_strike' && dBoss > h.range) {
      const ang = Math.atan2(boss.y - h.y, boss.x - h.x);
      h.x = clamp(boss.x - Math.cos(ang) * Math.max(24, h.range - 4), ARENA_MIN_X, ARENA_MAX_X);
      h.y = clamp(boss.y - Math.sin(ang) * Math.max(20, h.range - 6), ARENA_MIN_Y, ARENA_MAX_Y);
      events.push({
        tick,
        timeSec,
        type: 'move',
        unitId: h.id,
        x: round1(h.x),
        y: round1(h.y),
        facing: boss.x >= h.x ? 1 : -1,
      });
    }

    events.push({
      tick,
      timeSec,
      type: 'skill',
      actorId: h.id,
      targetId: boss.id,
      skillId: sk.id,
      skillName: sk.name,
      x: round1(h.x),
      y: round1(h.y),
      targetX: round1(boss.x),
      targetY: round1(boss.y),
      projectileStyle: h.profile.projectileStyle,
    });
    const dealt = applyDamageToBoss(tick, timeSec, h, h.atk * sk.valor);
    if (sk.lifestealPct && dealt > 0) {
      const healAmt = Math.max(5, Math.round(dealt * sk.lifestealPct));
      h.hp = Math.min(h.maxHp, h.hp + healAmt);
      h.healingDone += healAmt;
      events.push({
        tick,
        timeSec,
        type: 'heal',
        sourceId: h.id,
        targetId: h.id,
        amount: healAmt,
        targetHp: h.hp,
        targetMaxHp: h.maxHp,
        x: round1(h.x),
        y: round1(h.y),
      });
    }
    if (sk.shieldAmount) {
      h.shield += sk.shieldAmount;
      h.shieldGranted += sk.shieldAmount;
    }
    if (sk.debuffAtkPct || sk.debuffSpeedPct) {
      boss.debuffAtkPct = Math.max(boss.debuffAtkPct, sk.debuffAtkPct ?? 0);
      boss.debuffSpeedPct = Math.max(boss.debuffSpeedPct, sk.debuffSpeedPct ?? 0);
      boss.debuffTimer = Math.max(boss.debuffTimer, 4.5);
      events.push({
        tick,
        timeSec,
        type: 'status',
        sourceId: h.id,
        targetId: boss.id,
        status: 'debuff',
        durationSec: 4.5,
        label: 'ENFRAQUECIDO',
        x: round1(boss.x),
        y: round1(boss.y),
      });
    }
    if (sk.stunSec && boss.hp > 0) {
      boss.stunTimer = Math.max(boss.stunTimer, sk.stunSec);
      events.push({
        tick,
        timeSec,
        type: 'status',
        sourceId: h.id,
        targetId: boss.id,
        status: 'stun',
        durationSec: sk.stunSec,
        label: 'STUN!',
        x: round1(boss.x),
        y: round1(boss.y),
      });
    }
    return true;
  };

  const maxTicks = AUTOBATTLE_MAX_SIM_SEC * AUTOBATTLE_TICK_RATE;
  let finalTick = 0;

  for (let tick = 1; tick <= maxTicks; tick++) {
    finalTick = tick;
    const timeSec = round1(tick * AUTOBATTLE_DT);
    const aliveHeroes = heroes.filter((h) => h.alive);
    if (boss.hp <= 0 || aliveHeroes.length === 0) break;

    // 1. Atualizar timers
    boss.attackCd = Math.max(0, boss.attackCd - AUTOBATTLE_DT);
    boss.aoeCd = Math.max(0, boss.aoeCd - AUTOBATTLE_DT);
    boss.stunTimer = Math.max(0, boss.stunTimer - AUTOBATTLE_DT);
    boss.markedTimer = Math.max(0, boss.markedTimer - AUTOBATTLE_DT);
    if (boss.debuffTimer > 0) {
      boss.debuffTimer = Math.max(0, boss.debuffTimer - AUTOBATTLE_DT);
      if (boss.debuffTimer === 0) {
        boss.debuffAtkPct = 0;
        boss.debuffSpeedPct = 0;
      }
    }

    for (const h of aliveHeroes) {
      h.attackCd = Math.max(0, h.attackCd - AUTOBATTLE_DT);
      h.skillCd = Math.max(0, h.skillCd - AUTOBATTLE_DT);
      h.skill2Cd = Math.max(0, h.skill2Cd - AUTOBATTLE_DT);
      h.stunTimer = Math.max(0, h.stunTimer - AUTOBATTLE_DT);
      h.ccImmuneTimer = Math.max(0, h.ccImmuneTimer - AUTOBATTLE_DT);
      h.tauntOverrideTimer = Math.max(0, h.tauntOverrideTimer - AUTOBATTLE_DT);

      if (h.buffTimer > 0) {
        h.buffTimer = Math.max(0, h.buffTimer - AUTOBATTLE_DT);
        if (h.buffTimer === 0) h.buffAtkPct = 0;
      }
      if (h.buffDefTimer > 0) {
        h.buffDefTimer = Math.max(0, h.buffDefTimer - AUTOBATTLE_DT);
        if (h.buffDefTimer === 0) h.buffDefBonus = 0;
      }
      if (h.atkSpeedBuffTimer > 0) {
        h.atkSpeedBuffTimer = Math.max(0, h.atkSpeedBuffTimer - AUTOBATTLE_DT);
        if (h.atkSpeedBuffTimer === 0) h.atkSpeedBuffPct = 0;
      }
      if (h.regenTimer > 0) {
        h.regenTimer = Math.max(0, h.regenTimer - AUTOBATTLE_DT);
        h.regenAccum += h.regenPerSec * AUTOBATTLE_DT;
        if (h.regenAccum >= 10) {
          const tickHeal = Math.floor(h.regenAccum);
          h.regenAccum -= tickHeal;
          if (h.hp < h.maxHp) {
            h.hp = Math.min(h.maxHp, h.hp + tickHeal);
            h.healingDone += tickHeal;
            events.push({
              tick,
              timeSec,
              type: 'heal',
              sourceId: h.id,
              targetId: h.id,
              amount: tickHeal,
              targetHp: h.hp,
              targetMaxHp: h.maxHp,
              x: round1(h.x),
              y: round1(h.y),
            });
          }
        }
      }
    }

    // 2. Resolver AoE do Boss telegrafado no chão
    if (activeTelegraph && tick >= activeTelegraph.resolveTick) {
      const aoe = activeTelegraph;
      activeTelegraph = null;
      events.push({
        tick,
        timeSec,
        type: 'skill',
        actorId: boss.id,
        skillId: aoe.skillId,
        skillName: aoe.skillName,
        x: round1(boss.x),
        y: round1(boss.y),
        targetX: aoe.x,
        targetY: aoe.y,
        aoeRadius: aoe.radius,
        isTelegraph: false,
        projectileStyle: bossProfile.projectileStyle,
      });
      let hitCount = 0;
      for (const h of aliveHeroes) {
        if (dist(h.x, h.y, aoe.x, aoe.y) <= aoe.radius + 8) {
          applyDamageToHero(tick, timeSec, h, boss.baseAtk * aoe.damageMult, aoe.stunSec);
          hitCount += 1;
        }
      }
      pushLegacy(
        boss.id,
        boss.name,
        'boss',
        'skill',
        `${boss.name} detonou ${aoe.skillName} na arena (${hitCount} herói(s) atingido(s))!`,
      );
      if (heroes.every((h) => !h.alive)) break;
    }

    // 3. Checar Fase 2 (< 50% HP)
    if (!boss.phase2 && boss.hp > 0 && boss.hp <= boss.maxHp * 0.5) {
      boss.phase2 = true;
      events.push({
        tick,
        timeSec,
        type: 'phase_change',
        bossId: boss.id,
        phase: 2,
        label: bossProfile.phase2Label,
        bossHp: boss.hp,
        bossMaxHp: boss.maxHp,
      });
      pushLegacy(boss.id, boss.name, 'boss', 'phase', `⚡ ${bossProfile.phase2Label}`);

      if (boss.id === 'boss_valkor') {
        const healAmt = Math.round(boss.maxHp * 0.08);
        boss.hp = Math.min(boss.maxHp, boss.hp + healAmt);
        events.push({
          tick,
          timeSec,
          type: 'heal',
          sourceId: boss.id,
          targetId: boss.id,
          amount: healAmt,
          targetHp: boss.hp,
          targetMaxHp: boss.maxHp,
          x: round1(boss.x),
          y: round1(boss.y),
        });
      } else if (boss.id === 'boss_marshall' && !input.trinityAlreadyDeceased && !trinityDied) {
        trinityDied = true;
        events.push({
          tick,
          timeSec,
          type: 'status',
          sourceId: boss.id,
          targetId: boss.id,
          status: 'story',
          label: 'Monitores vitais de Trinity entraram em linha reta!',
          x: round1(boss.x),
          y: round1(boss.y),
        });
        pushLegacy(
          'system',
          'SISTEMA MÉDICO',
          'system',
          'ko',
          '💔 Os monitores vitais de Trinity entraram em linha reta durante o confronto no subsolo do St. Bernard!',
        );
      } else if (boss.id === 'boss_conde_vlad' && !heroes.some((h) => h.id === 'agent_singularidade')) {
        const singDef = ALL_VICA_HEROES.find((h) => h.id === 'agent_singularidade');
        if (singDef) {
          const singProfile = getHeroBattleProfile(singDef.id);
          const guestAgent: AgentState = {
            ...singDef,
            stats: { ...singDef.baseStats },
            availabilityStatus: 'available',
            injuryLevel: 0,
            restEndsAtMs: null,
            activeDispatchId: null,
            experience: 0,
            level: 5,
            unspentStatPoints: 0,
            affinity: {},
            firstInjuryImmunityUsed: false,
            satisfaction: 80,
            consecutiveMissions: 0,
            volunteeredCallId: null,
            refusedCallIds: [],
          };
          const guestHero: SimHero = {
            agent: guestAgent,
            profile: singProfile,
            id: singDef.id,
            name: singDef.name,
            codename: singDef.codename,
            role: singProfile.papel,
            slot: heroes.length,
            x: 34,
            y: 108,
            facing: 1,
            hp: 240,
            maxHp: 240,
            shield: 36,
            atk: 26,
            def: 12,
            speed: 52,
            range: singProfile.range,
            basicIsRanged: true,
            basicProjectileStyle: singProfile.projectileStyle,
            baseAttackCooldown: 0.92,
            attackCd: 0.2,
            skillCd: 1.5,
            skill2Cd: 3.0,
            hasSkill1: true,
            hasSkill2: true,
            hasUltimate: false,
            ultimateUsed: false,
            stunTimer: 0,
            buffAtkPct: 0,
            buffTimer: 0,
            buffDefBonus: 0,
            buffDefTimer: 0,
            atkSpeedBuffPct: 0,
            atkSpeedBuffTimer: 0,
            regenPerSec: 0,
            regenTimer: 0,
            regenAccum: 0,
            ccImmuneTimer: 0,
            tauntOverrideTimer: 0,
            reviveAvailable: false,
            reaverBeastActive: false,
            channelPhase: 'none',
            channelTimer: 0,
            beamPulseTimer: 0,
            critChance: 0.22,
            dodgeChance: 0.12,
            stunResist: 0.35,
            tauntWeight: 0.9,
            lifestealRatio: 0,
            deathSaveAvailable: true,
            alive: true,
            flankAngle: Math.PI,
            damageDealt: 0,
            healingDone: 0,
            shieldGranted: 36,
            damageTaken: 0,
            skillsUsed: 0,
            lastEmittedX: 34,
            lastEmittedY: 108,
          };
          heroes.push(guestHero);
          for (const ally of heroes) {
            if (ally.alive) {
              ally.shield += 24;
              guestHero.shieldGranted += 24;
            }
          }
          events.push({
            tick,
            timeSec,
            type: 'status',
            sourceId: guestHero.id,
            targetId: guestHero.id,
            status: 'reinforcement',
            label: 'REFORÇO: Dr. White ("Singularidade") entrou na arena!',
            x: guestHero.x,
            y: guestHero.y,
            reinforcementUnit: toSnapshot(guestHero),
          });
          pushLegacy(
            guestHero.id,
            guestHero.codename,
            'hero',
            'phase',
            '⚪ REFORÇO SURPRESA! Dr. White ("Singularidade") entrou como 5º participante na Fase 2!',
          );
        }
      }
    }

    // 4. Checar Fúria do Chefe após 60 segundos
    if (!boss.enraged && timeSec >= AUTOBATTLE_ENRAGE_SEC) {
      boss.enraged = true;
      events.push({
        tick,
        timeSec,
        type: 'phase_change',
        bossId: boss.id,
        phase: 3,
        label: 'FÚRIA EXTREMA (60s) — PODER DO CHEFE SEM LIMITE!',
        bossHp: boss.hp,
        bossMaxHp: boss.maxHp,
      });
      events.push({
        tick,
        timeSec,
        type: 'status',
        sourceId: boss.id,
        targetId: boss.id,
        status: 'enrage',
        label: 'FÚRIA!',
        x: round1(boss.x),
        y: round1(boss.y),
      });
      pushLegacy(boss.id, boss.name, 'boss', 'phase', `🔥 LIMITE DE 60s ATINGIDO! ${boss.name} entrou em FÚRIA!`);
    } else if (boss.enraged && timeSec >= boss.enrageNextStackSec) {
      boss.enrageStacks += 1;
      boss.enrageNextStackSec += 5;
    }

    // 5. IA e ações de cada herói
    for (const h of heroes) {
      if (!h.alive || boss.hp <= 0) continue;
      if (h.stunTimer > 0) continue;

      // 5.0 Canalização ativa do Feixe Sônico Colossal (Playlist Nv.10 — 3s carga + 5s feixe!)
      if (h.channelPhase === 'charging') {
        h.channelTimer = Math.max(0, h.channelTimer - AUTOBATTLE_DT);
        h.facing = boss.x >= h.x ? 1 : -1;
        if (h.channelTimer <= 0) {
          h.channelPhase = 'firing';
          h.channelTimer = 5.0;
          h.beamPulseTimer = 0;
          events.push({
            tick,
            timeSec,
            type: 'status',
            sourceId: h.id,
            targetId: boss.id,
            status: 'channel_beam',
            durationSec: 5.0,
            label: 'FEIXE HIPERSÔNICO (5s)!',
            x: round1(h.x),
            y: round1(h.y),
            targetX: round1(boss.x),
            targetY: round1(boss.y),
          });
        }
        continue;
      }

      if (h.channelPhase === 'firing') {
        h.channelTimer = Math.max(0, h.channelTimer - AUTOBATTLE_DT);
        h.beamPulseTimer -= AUTOBATTLE_DT;
        h.facing = boss.x >= h.x ? 1 : -1;
        if (h.beamPulseTimer <= 0) {
          h.beamPulseTimer = 0.5;
          applyDamageToBoss(tick, timeSec, h, h.atk * h.profile.ultimate.valor, true);
          if (boss.hp <= 0) break;
        }
        if (h.channelTimer <= 0) {
          h.channelPhase = 'none';
        }
        continue;
      }

      const dBoss = dist(h.x, h.y, boss.x, boss.y);

      // 5a. Ultimate (Nv.10, máximo 1x por luta!)
      if (
        h.hasUltimate &&
        !h.ultimateUsed &&
        checkUltimateCondition(h.profile.ultimate.condicao, h, heroes, boss, timeSec)
      ) {
        h.ultimateUsed = true;
        const ult = h.profile.ultimate;
        events.push({
          tick,
          timeSec,
          type: 'ultimate',
          actorId: h.id,
          actorName: h.name,
          actorCodename: h.codename,
          portraitPath: h.agent.portraitPath,
          accentColor: h.agent.portraitPlaceholder.accentColor,
          ultimateId: ult.id,
          ultimateName: ult.name,
          x: round1(h.x),
          y: round1(h.y),
          targetId: boss.id,
        });
        pushLegacy(h.id, h.codename, 'hero', 'skill', `🌟 ULTIMATE! ${h.codename} ativou ${ult.name}!`);

        if (ult.tipo === 'tank_taunt_regen_cc_immune') {
          // Touchdown Nv.10: puxa atenção do boss, ganha regeneração de vida, defesa e imunidade a CC!
          const dur = ult.valor;
          h.tauntOverrideTimer = Math.max(h.tauntOverrideTimer, dur);
          h.ccImmuneTimer = Math.max(h.ccImmuneTimer, dur);
          h.buffDefBonus = Math.max(h.buffDefBonus, 14);
          h.buffDefTimer = Math.max(h.buffDefTimer, dur);
          h.regenPerSec = Math.max(h.regenPerSec, h.maxHp * 0.065);
          h.regenTimer = Math.max(h.regenTimer, dur);
          if (ult.shieldAmount) {
            h.shield += ult.shieldAmount;
            h.shieldGranted += ult.shieldAmount;
          }
          events.push({
            tick,
            timeSec,
            type: 'status',
            sourceId: h.id,
            targetId: h.id,
            status: 'buff',
            durationSec: dur,
            label: 'TAUNT + REGEN + IMUNE CC!',
            x: round1(h.x),
            y: round1(h.y),
          });
        } else if (ult.tipo === 'channeled_sonic_beam') {
          // Playlist Nv.10: carrega por 3s (interrompível por Stun) e dispara feixe gigante por 5s!
          h.channelPhase = 'charging';
          h.channelTimer = 3.0;
          events.push({
            tick,
            timeSec,
            type: 'status',
            sourceId: h.id,
            targetId: boss.id,
            status: 'channel_start',
            durationSec: 3.0,
            label: 'CARREGANDO FEIXE (3s)...',
            x: round1(h.x),
            y: round1(h.y),
            targetX: round1(boss.x),
            targetY: round1(boss.y),
          });
        } else if (ult.tipo === 'burst_damage' || ult.tipo === 'execute_damage' || ult.tipo === 'boss_suppress') {
          const execBonus = ult.tipo === 'execute_damage' ? 1 + (1 - boss.hp / boss.maxHp) * 0.45 : 1;
          const dealt = applyDamageToBoss(tick, timeSec, h, h.atk * ult.valor * execBonus, true);
          if (ult.lifestealPct && dealt > 0) {
            const healAmt = Math.max(8, Math.round(dealt * ult.lifestealPct));
            h.hp = Math.min(h.maxHp, h.hp + healAmt);
            h.healingDone += healAmt;
            events.push({
              tick,
              timeSec,
              type: 'heal',
              sourceId: h.id,
              targetId: h.id,
              amount: healAmt,
              targetHp: h.hp,
              targetMaxHp: h.maxHp,
              x: round1(h.x),
              y: round1(h.y),
            });
          }
          if (ult.stunSec && boss.hp > 0) {
            boss.stunTimer = Math.max(boss.stunTimer, ult.stunSec);
            events.push({
              tick,
              timeSec,
              type: 'status',
              sourceId: h.id,
              targetId: boss.id,
              status: 'stun',
              durationSec: ult.stunSec,
              label: 'ATORDOADO!',
              x: round1(boss.x),
              y: round1(boss.y),
            });
          }
          if (ult.debuffAtkPct || ult.debuffSpeedPct) {
            boss.debuffAtkPct = Math.max(boss.debuffAtkPct, ult.debuffAtkPct ?? 0);
            boss.debuffSpeedPct = Math.max(boss.debuffSpeedPct, ult.debuffSpeedPct ?? 0);
            boss.debuffTimer = Math.max(boss.debuffTimer, 6.5);
            events.push({
              tick,
              timeSec,
              type: 'status',
              sourceId: h.id,
              targetId: boss.id,
              status: 'debuff',
              durationSec: 6.5,
              label: 'SUPRIMIDO!',
              x: round1(boss.x),
              y: round1(boss.y),
            });
          }
          if (ult.shieldAmount) {
            for (const ally of heroes.filter((a) => a.alive)) {
              ally.shield += ult.shieldAmount;
              h.shieldGranted += ult.shieldAmount;
            }
          }
        } else if (ult.tipo === 'heal_area') {
          for (const ally of heroes.filter((a) => a.alive)) {
            const healAmt = Math.round(ult.valor + h.atk * 0.8);
            const before = ally.hp;
            ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
            h.healingDone += Math.max(ally.hp - before, Math.round(healAmt * 0.35));
            events.push({
              tick,
              timeSec,
              type: 'heal',
              sourceId: h.id,
              targetId: ally.id,
              amount: healAmt,
              targetHp: ally.hp,
              targetMaxHp: ally.maxHp,
              x: round1(ally.x),
              y: round1(ally.y),
            });
            if (ult.shieldAmount) {
              ally.shield += ult.shieldAmount;
              h.shieldGranted += ult.shieldAmount;
            }
          }
        } else if (ult.tipo === 'shield_area') {
          const shieldAmt = Math.round((ult.shieldAmount ?? ult.valor) + h.def * 1.4);
          for (const ally of heroes.filter((a) => a.alive)) {
            ally.shield += shieldAmt;
            h.shieldGranted += shieldAmt;
            events.push({
              tick,
              timeSec,
              type: 'status',
              sourceId: h.id,
              targetId: ally.id,
              status: 'shield',
              value: shieldAmt,
              label: `+${shieldAmt} ESCUDO`,
              x: round1(ally.x),
              y: round1(ally.y),
            });
          }
        } else if (ult.tipo === 'team_overdrive') {
          for (const ally of heroes.filter((a) => a.alive)) {
            ally.buffAtkPct = Math.max(ally.buffAtkPct, 0.28);
            ally.buffTimer = Math.max(ally.buffTimer, 7.0);
            if (ult.shieldAmount) {
              ally.shield += ult.shieldAmount;
              h.shieldGranted += ult.shieldAmount;
            }
            events.push({
              tick,
              timeSec,
              type: 'status',
              sourceId: h.id,
              targetId: ally.id,
              status: 'buff',
              durationSec: 7.0,
              label: 'OVERDRIVE +28%',
              x: round1(ally.x),
              y: round1(ally.y),
            });
          }
        }
        h.attackCd = Math.max(h.attackCd, 0.5);
        continue;
      }

      // 5b. Ativa 1 (Nv.03) com cooldown
      if (h.hasSkill1 && h.skillCd <= 0) {
        if (tryCastHeroSkill(tick, timeSec, h, h.profile.skill, dBoss)) {
          h.skillCd = h.profile.skill.cooldown;
          h.skillsUsed += 1;
          h.attackCd = Math.max(h.attackCd, 0.35);
          if (boss.hp <= 0) break;
        }
      }

      // 5c. Ativa 2 (Nv.05) com cooldown
      if (h.hasSkill2 && h.profile.skill2 && h.skill2Cd <= 0 && boss.hp > 0) {
        if (tryCastHeroSkill(tick, timeSec, h, h.profile.skill2, dist(h.x, h.y, boss.x, boss.y))) {
          h.skill2Cd = h.profile.skill2.cooldown;
          h.skillsUsed += 1;
          h.attackCd = Math.max(h.attackCd, 0.35);
          if (boss.hp <= 0) break;
        }
      }

      // 5d. Movimentação por papel (com desvio tático de AoE no chão!)
      const effMoveSpeed = h.speed * (h.reaverBeastActive ? 1.35 : 1);
      let desiredX = h.x;
      let desiredY = h.y;
      const inDangerZone =
        activeTelegraph !== null &&
        dist(h.x, h.y, activeTelegraph.x, activeTelegraph.y) <= activeTelegraph.radius + 6;

      if (inDangerZone && activeTelegraph && (h.role !== 'tanque' || h.hp / h.maxHp < 0.45)) {
        const awayAng = Math.atan2(h.y - activeTelegraph.y || 0.2, h.x - activeTelegraph.x || -1);
        desiredX = activeTelegraph.x + Math.cos(awayAng) * (activeTelegraph.radius + 18);
        desiredY = activeTelegraph.y + Math.sin(awayAng) * (activeTelegraph.radius + 18);
      } else if (h.role === 'tanque') {
        desiredX = boss.x - 28;
        desiredY = boss.y + (h.slot % 2 === 0 ? -8 : 8);
      } else if (h.role === 'melee') {
        desiredX = boss.x + Math.cos(h.flankAngle) * Math.max(24, h.range - 4);
        desiredY = boss.y + Math.sin(h.flankAngle) * Math.max(20, h.range - 8);
      } else if (h.role === 'ranged') {
        if (dBoss < h.range * 0.58) {
          const ang = Math.atan2(h.y - boss.y, h.x - boss.x);
          desiredX = boss.x + Math.cos(ang) * (h.range * 0.88);
          desiredY = boss.y + Math.sin(ang) * (h.range * 0.88);
        } else if (dBoss > h.range * 0.96) {
          const ang = Math.atan2(h.y - boss.y, h.x - boss.x);
          desiredX = boss.x + Math.cos(ang) * (h.range * 0.85);
          desiredY = boss.y + Math.sin(ang) * (h.range * 0.85);
        }
      } else {
        if (dBoss < 76) {
          const ang = Math.atan2(h.y - boss.y, h.x - boss.x);
          desiredX = boss.x + Math.cos(ang) * 96;
          desiredY = boss.y + Math.sin(ang) * 78;
        } else if (dBoss > h.range) {
          const ang = Math.atan2(h.y - boss.y, h.x - boss.x);
          desiredX = boss.x + Math.cos(ang) * (h.range * 0.88);
          desiredY = boss.y + Math.sin(ang) * (h.range * 0.88);
        }
      }

      desiredX = clamp(desiredX, ARENA_MIN_X, ARENA_MAX_X);
      desiredY = clamp(desiredY, ARENA_MIN_Y, ARENA_MAX_Y);
      const moveDist = dist(h.x, h.y, desiredX, desiredY);
      if (moveDist > 2.5) {
        const stepPx = Math.min(moveDist, effMoveSpeed * AUTOBATTLE_DT);
        const nx = (desiredX - h.x) / moveDist;
        const ny = (desiredY - h.y) / moveDist;
        h.x = clamp(h.x + nx * stepPx, ARENA_MIN_X, ARENA_MAX_X);
        h.y = clamp(h.y + ny * stepPx, ARENA_MIN_Y, ARENA_MAX_Y);
        h.facing = boss.x >= h.x ? 1 : -1;

        if (tick % 2 === 0 || dist(h.x, h.y, h.lastEmittedX, h.lastEmittedY) >= 4) {
          h.lastEmittedX = h.x;
          h.lastEmittedY = h.y;
          events.push({
            tick,
            timeSec,
            type: 'move',
            unitId: h.id,
            x: round1(h.x),
            y: round1(h.y),
            facing: h.facing,
          });
        }
      }

      // 5e. Ataque básico se estiver no alcance (aplica bônus de atkSpeed do Discurso de Capitão + Reaver Bestial!)
      if (h.attackCd <= 0 && dist(h.x, h.y, boss.x, boss.y) <= h.range + 4) {
        const atkSpdMult =
          (1 + (h.atkSpeedBuffTimer > 0 ? h.atkSpeedBuffPct : 0)) *
          (h.reaverBeastActive ? 1.3 : 1);
        h.attackCd = Math.max(0.35, h.baseAttackCooldown / atkSpdMult);
        h.facing = boss.x >= h.x ? 1 : -1;
        events.push({
          tick,
          timeSec,
          type: 'attack',
          actorId: h.id,
          targetId: boss.id,
          fromX: round1(h.x),
          fromY: round1(h.y),
          toX: round1(boss.x),
          toY: round1(boss.y),
          ranged: h.basicIsRanged,
          projectileStyle: h.basicIsRanged ? h.basicProjectileStyle : undefined,
        });
        applyDamageToBoss(tick, timeSec, h, h.atk);
        if (boss.hp <= 0) break;
      }
    }

    if (boss.hp <= 0) break;

    // 6. IA do Boss
    const currentAlive = heroes.filter((h) => h.alive);
    if (currentAlive.length === 0) break;

    if (boss.stunTimer <= 0) {
      // Se algum herói tiver Taunt Absoluto ativo (Touchdown Nv.10), puxa 100% da atenção do Boss!
      const forcedTaunter = currentAlive.find((c) => c.tauntOverrideTimer > 0);
      let targetHero = forcedTaunter ?? currentAlive[0];
      if (!forcedTaunter) {
        let bestPriority = -Infinity;
        for (const cand of currentAlive) {
          const d = dist(boss.x, boss.y, cand.x, cand.y);
          const prio = cand.tauntWeight * 45 - d * 0.45;
          if (prio > bestPriority) {
            bestPriority = prio;
            targetHero = cand;
          }
        }
      }

      if (!activeTelegraph && boss.aoeCd <= 0) {
        const aoeTarget = forcedTaunter ?? currentAlive[Math.floor(rng() * currentAlive.length)] ?? targetHero;
        const windup = boss.phase2 ? Math.max(0.95, boss.aoeWindupSec * 0.88) : boss.aoeWindupSec;
        const resolveTick = tick + Math.round(windup * AUTOBATTLE_TICK_RATE);
        activeTelegraph = {
          skillId: `${boss.id}_aoe`,
          skillName: boss.aoeName,
          x: round1(aoeTarget.x),
          y: round1(aoeTarget.y),
          radius: boss.aoeRadius,
          resolveTick,
          damageMult: boss.phase2 ? 1.38 : 1.18,
          stunSec: boss.aoeStunSec,
        };
        boss.aoeCd = boss.phase2 ? boss.aoeCooldown * 0.82 : boss.aoeCooldown;
        events.push({
          tick,
          timeSec,
          type: 'skill',
          actorId: boss.id,
          targetId: aoeTarget.id,
          skillId: activeTelegraph.skillId,
          skillName: activeTelegraph.skillName,
          x: round1(boss.x),
          y: round1(boss.y),
          targetX: activeTelegraph.x,
          targetY: activeTelegraph.y,
          aoeRadius: activeTelegraph.radius,
          windupSec: round1(windup),
          isTelegraph: true,
        });
      }

      const dTarget = dist(boss.x, boss.y, targetHero.x, targetHero.y);
      if (dTarget > boss.attackRange - 4) {
        const effSpeed =
          boss.baseSpeed *
          (boss.phase2 ? bossProfile.phase2SpeedMult : 1) *
          (boss.enraged ? 1.4 : 1) *
          (1 - (boss.debuffTimer > 0 ? boss.debuffSpeedPct : 0));
        const stepPx = Math.min(dTarget - (boss.attackRange - 6), effSpeed * AUTOBATTLE_DT);
        const nx = (targetHero.x - boss.x) / dTarget;
        const ny = (targetHero.y - boss.y) / dTarget;
        boss.x = clamp(boss.x + nx * stepPx, ARENA_MIN_X + 12, ARENA_MAX_X - 12);
        boss.y = clamp(boss.y + ny * stepPx, ARENA_MIN_Y, ARENA_MAX_Y);
        boss.facing = targetHero.x >= boss.x ? 1 : -1;

        if (tick % 2 === 0 || dist(boss.x, boss.y, boss.lastEmittedX, boss.lastEmittedY) >= 4) {
          boss.lastEmittedX = boss.x;
          boss.lastEmittedY = boss.y;
          events.push({
            tick,
            timeSec,
            type: 'move',
            unitId: boss.id,
            x: round1(boss.x),
            y: round1(boss.y),
            facing: boss.facing,
          });
        }
      }

      if (boss.attackCd <= 0 && dist(boss.x, boss.y, targetHero.x, targetHero.y) <= boss.attackRange + 4) {
        const speedMult =
          (boss.phase2 ? bossProfile.phase2SpeedMult : 1) *
          (boss.enraged ? 1.45 : 1) *
          (1 - (boss.debuffTimer > 0 ? boss.debuffSpeedPct : 0));
        boss.attackCd = Math.max(0.55, boss.basicCooldown / Math.max(0.5, speedMult));
        boss.facing = targetHero.x >= boss.x ? 1 : -1;

        events.push({
          tick,
          timeSec,
          type: 'attack',
          actorId: boss.id,
          targetId: targetHero.id,
          fromX: round1(boss.x),
          fromY: round1(boss.y),
          toX: round1(targetHero.x),
          toY: round1(targetHero.y),
          ranged: boss.attackRange >= 54,
          projectileStyle: boss.attackRange >= 54 ? bossProfile.projectileStyle : undefined,
        });
        applyDamageToHero(tick, timeSec, targetHero, boss.baseAtk, bossDef.skills[0]?.stunChance ? 0.5 : 0);
      }
    }
  }

  const victory = boss.hp <= 0;
  const durationSec = round1(finalTick * AUTOBATTLE_DT);

  const heroPerformance: HeroBattlePerformance[] = heroes.map((h) => {
    const mvpScore = Math.round(
      h.damageDealt + h.healingDone * 1.15 + h.shieldGranted * 0.45 + (h.alive ? 70 : 0),
    );
    return {
      heroId: h.id,
      name: h.name,
      codename: h.codename,
      role: h.role,
      accentColor: h.agent.portraitPlaceholder.accentColor,
      damageDealt: h.damageDealt,
      healingDone: h.healingDone,
      shieldGranted: h.shieldGranted,
      damageTaken: h.damageTaken,
      skillsUsed: h.skillsUsed,
      ultimateUsed: h.ultimateUsed,
      survived: h.alive,
      finalHp: h.hp,
      maxHp: h.maxHp,
      mvpScore,
    };
  });

  const mvpSorted = [...heroPerformance].sort((a, b) => b.mvpScore - a.mvpScore);
  const mvpHeroId = mvpSorted[0]?.heroId ?? null;

  events.push({
    tick: finalTick,
    timeSec: durationSec,
    type: 'end',
    victory,
    reason: victory ? 'boss_defeated' : boss.enraged ? 'enrage_wipe' : 'squad_wiped',
    durationSec,
    mvpHeroId,
  });

  pushLegacy(
    'system',
    'VICA',
    'system',
    'ko',
    victory
      ? `🏆 VITÓRIA! ${boss.name} "${boss.codename}" derrotado em ${durationSec}s! MVP: ${mvpSorted[0]?.codename ?? 'Esquadrão'}.`
      : `💀 DERROTA! O esquadrão caiu em ${bossProfile.arena.name} aos ${durationSec}s.`,
  );

  const damageDealtByHero: Record<string, number> = {};
  for (const perf of heroPerformance) {
    damageDealtByHero[perf.heroId] = perf.damageDealt;
  }

  const legacyResult: BossBattleResult = {
    bossId: boss.id,
    bossName: boss.name,
    victory,
    totalSteps: legacyTimeline.length,
    participantIds: heroes.map((h) => h.id),
    survivingHeroIds: heroes.filter((h) => h.alive).map((h) => h.id),
    downedHeroIds: heroes.filter((h) => !h.alive).map((h) => h.id),
    trinityDied,
    damageDealtByHero,
    stunsSuffered,
    activeSynergies: synRes.activeSynergies.map((s) => s.name),
    activeDispatchPerks: [],
    nickMimic,
    injuryImmuneAgentIds,
    timeline: legacyTimeline,
  };

  return {
    seed: input.seed,
    tickRate: AUTOBATTLE_TICK_RATE,
    arenaWidth: AUTOBATTLE_ARENA_WIDTH,
    arenaHeight: AUTOBATTLE_ARENA_HEIGHT,
    arenaTheme: bossProfile.arena,
    totalTicks: finalTick,
    durationSec,
    victory,
    bossId: boss.id,
    bossName: boss.name,
    bossCodename: boss.codename,
    bossFinalHp: boss.hp,
    bossMaxHp: boss.maxHp,
    phase2Triggered: boss.phase2,
    enrageTriggered: boss.enraged,
    initialUnits,
    events,
    heroPerformance,
    mvpHeroId,
    legacyResult,
  };
}
