import type { BossDefinition } from '../../data/bosses';
import type {
  AgentState,
  FacilityLevels,
  SlotAssignment,
  SocialIntelligenceState,
  SynergyDefinition,
} from '../models/types';
import type { BossBattleResult } from '../systems/BossBattleEngine';

export const AUTOBATTLE_TICK_RATE = 20;
export const AUTOBATTLE_DT = 1 / AUTOBATTLE_TICK_RATE;
export const AUTOBATTLE_ARENA_WIDTH = 320;
export const AUTOBATTLE_ARENA_HEIGHT = 180;
export const AUTOBATTLE_ENRAGE_SEC = 60;
export const AUTOBATTLE_MAX_SIM_SEC = 110;

export type BattleRole = 'tanque' | 'melee' | 'ranged' | 'suporte';

export type SpriteState = 'idle' | 'walk' | 'attack' | 'skill' | 'ultimate' | 'hurt' | 'death';

export type ProjectileStyle =
  | 'sonic'
  | 'fire'
  | 'ice'
  | 'electric'
  | 'psychic'
  | 'cyber'
  | 'laser'
  | 'bullet'
  | 'chemical'
  | 'shuriken'
  | 'ring'
  | 'gravity'
  | 'dark';

export type UltimateCondition =
  | 'boss_phase2'
  | '2_allies_below_40'
  | '1_ally_below_35'
  | 'boss_below_65'
  | 'after_10s'
  | 'self_below_55'
  | 'sofia_decreto';

export type BasicAttackPattern =
  | 'single'
  | 'burst'
  | 'pierce_line'
  | 'cone'
  | 'boomerang'
  | 'chain'
  | 'combo_n';

export interface BasicAttackComboSpecial {
  damagePct?: number;
  range?: number;
  lineLength?: number;
  isGetsuga?: boolean;
  knockbackPx?: number;
  pullPx?: number;
  stunSec?: number;
  selfStunSec?: number;
  selfShieldMaxHpPct?: number;
  allyCritBonusPct?: number;
  allyCritDurationSec?: number;
  rangedAllyMarkBonusPct?: number;
  rangedAllyMarkDurationSec?: number;
  rangedAllyMarkRange?: number;
  defShredPct?: number;
  defShredMaxStacks?: number;
  defShredDurationSec?: number;
  jumpPx?: number;
}

export interface BasicAttackConfig {
  name: string;
  pattern: BasicAttackPattern;
  /** Alcance em px (teto 150 px para todos, exceto Mist Shot = 200 px) */
  range: number;
  /** Intervalo base em segundos */
  interval: number;
  /** Multiplicador de dano em fração do ATK (ex.: 0.85 = 85%) */
  damagePct: number;
  ranged: boolean;
  projectileStyle?: ProjectileStyle;
  burstShots?: number;
  burstMinShots?: number;
  burstMaxShots?: number;
  burstDurationSec?: number;
  comboCount?: number;
  comboSpecial?: BasicAttackComboSpecial;
  returnDamagePct?: number;
  allyPassShieldMaxHpPct?: number;
  chainExtraTargets?: number;
  chainDamagePct?: number;
  aoeShockwave?: {
    radius: number;
    damagePct: number;
    chance?: number;
    selfHpCostPct?: number;
  };
  pierceLine?: boolean;
  knockbackPx?: number;
  backstabBonusPct?: number;
  ignoreDefPct?: number;
  lifestealPct?: number;
  dot?: {
    id: string;
    label: string;
    dpsAtkPct: number;
    durationSec: number;
    maxStacks: number;
  };
  slow?: {
    pct: number;
    durationSec: number;
    maxStacks: number;
    atkSpeedToo?: boolean;
    atkSpeedOnly?: boolean;
    freezeAtMaxStacksSec?: number;
    freezeInternalCdSec?: number;
    rootAtMaxStacksSec?: number;
    rootInternalCdSec?: number;
  };
  defShred?: {
    pct: number;
    durationSec: number;
    maxStacks: number;
  };
  elementalCycle?: Array<'fire' | 'ice' | 'acid'>;
  healLowestAllyDamagePct?: number;
  allyDamageVuln?: {
    pct: number;
    durationSec: number;
  };
  copyRandomAllyBasicScale?: number;
  randomZumbiEffects?: {
    chance: number;
  };
  drunkSoberMode?: {
    drunkMissChance: number;
    drunkCritChance: number;
    drunkCritMult: number;
    soberLifestealPct: number;
  };
  bossBasicMissAgainstMePct?: number;
  missChanceWithPity?: {
    baseMissChance: number;
    pityBonusPerMiss: number;
  };
  closeRangePenalty?: {
    minDistPx: number;
    damagePenaltyPct: number;
  };
  stunChance?: {
    chance: number;
    durationSec: number;
  };
  lowHpIntervalOverride?: {
    hpThresholdPct: number;
    intervalSec: number;
  };
  /** Aplica Marca da Morte nos golpes normais (apenas passiva da própria Shinigami Girl) */
  appliesDeathMark?: boolean;
}

export type HeroSkillKind =
  | 'damage'
  | 'damage_aoe'
  | 'heal'
  | 'shield'
  | 'buff_team'
  | 'buff_team_atk_speed'
  | 'mark_boss_dash'
  | 'self_buff_atk_def'
  | 'debuff_boss'
  | 'dash_strike'
  | 'spectral_transform'
  | 'death_zone';

export type HeroUltimateKind =
  | 'burst_damage'
  | 'heal_area'
  | 'shield_area'
  | 'team_overdrive'
  | 'boss_suppress'
  | 'execute_damage'
  | 'tank_taunt_regen_cc_immune'
  | 'channeled_sonic_beam'
  | 'massive_shove';

export interface HeroSkillConfig {
  id: string;
  name: string;
  tipo: HeroSkillKind;
  alvo: 'boss' | 'aliado_menor_hp' | 'equipe' | 'proprio';
  /** Multiplicador ou valor base de poder (escalado pelos atributos reais do herói) */
  valor: number;
  cooldown: number;
  range?: number;
  stunSec?: number;
  shieldAmount?: number;
  debuffAtkPct?: number;
  debuffSpeedPct?: number;
  lifestealPct?: number;
  durationSec?: number;
  zoneRadius?: number;
  tickIntervalSec?: number;
  marksPerSec?: number;
  bonusRangePx?: number;
  bonusAtkSpeedPct?: number;
}

export interface HeroUltimateConfig {
  id: string;
  name: string;
  tipo: HeroUltimateKind;
  valor: number;
  condicao: UltimateCondition;
  stunSec?: number;
  shieldAmount?: number;
  debuffAtkPct?: number;
  debuffSpeedPct?: number;
  lifestealPct?: number;
  castSec?: number;
  range?: number;
  perMarkBonusPct?: number;
  pushPx?: number;
  wallBonusPct?: number;
  wallStunSec?: number;
}

export interface HeroBattleProfile {
  id: string;
  papel: BattleRole;
  /** Velocidade base em pixels/segundo na arena 320x180 */
  baseSpeed: number;
  /** Alcance de ataque básico em pixels na arena 320x180 */
  range: number;
  /** Intervalo base entre ataques básicos (segundos) */
  attackCooldown: number;
  projectileStyle?: ProjectileStyle;
  /** Ataque básico único e declarativo do herói (Balanceamento VICA v1) */
  basicAttack: BasicAttackConfig;
  /** Nv.01: Passiva contínua na boss fight */
  passiveName?: string;
  /** Nv.03: 1ª Ativa com cooldown */
  skill: HeroSkillConfig;
  /** Nv.05: 2ª Ativa com cooldown (substitui o modelo de 1 skill só!) */
  skill2?: HeroSkillConfig;
  /** Nv.10: Suprema (máx. 1x por luta) */
  ultimate: HeroUltimateConfig;
  sprite: string;
  /** Sprite alternativo quando transformado (ex.: Forma do Cavaleiro da Shinigami Girl) */
  alternateSprite?: string;
}

export type BossArenaThemeId =
  | 'streets_electric'
  | 'rooftop_fire'
  | 'st_bernard_lab'
  | 'france_forest'
  | 'night_harbor'
  | 'spider_city'
  | 'snow_lab'
  | 'underworld_coliseum'
  | 'east_zone_mines'
  | 'server_nexus'
  | 'arcade_mall'
  | 'highway_border'
  | 'tv_temple'
  | 'north_plaza'
  | 'fbi_command'
  | 'industrial_furnace';

export interface BossArenaVisualConfig {
  themeId: BossArenaThemeId;
  name: string;
  skyTop: string;
  skyBottom: string;
  floorPrimary: string;
  floorSecondary: string;
  borderAccent: string;
  ambientFx:
    | 'sparks'
    | 'embers'
    | 'gravity_motes'
    | 'leaves'
    | 'rain'
    | 'webs'
    | 'snow'
    | 'ash'
    | 'smoke'
    | 'data'
    | 'pixels'
    | 'dust'
    | 'spotlights'
    | 'bats'
    | 'scanlines'
    | 'heat';
}

export interface BossBattleProfile {
  id: string;
  arena: BossArenaVisualConfig;
  moveSpeed: number;
  attackRange: number;
  basicCooldown: number;
  aoeCooldown: number;
  aoeRadius: number;
  aoeWindupSec: number;
  aoeName: string;
  aoeStunSec: number;
  phase2Label: string;
  phase2SpeedMult: number;
  phase2AtkMult: number;
  projectileStyle?: ProjectileStyle;
  sprite: string;
}

export interface BattleUnitInitialSnapshot {
  id: string;
  name: string;
  codename: string;
  side: 'hero' | 'boss';
  role: BattleRole | 'boss';
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  shield: number;
  atk: number;
  def: number;
  speed: number;
  range: number;
  accentColor: string;
  secondaryColor: string;
  initials: string;
  portraitPath?: string;
  sprite: string;
  skillName: string;
  skillCooldown: number;
  skill2Name?: string;
  skill2Cooldown?: number;
  ultimateName: string;
  injuryLevel?: number;
  level?: number;
}

export type AutobattleEvent =
  | {
      tick: number;
      timeSec: number;
      type: 'move';
      unitId: string;
      x: number;
      y: number;
      facing: -1 | 1;
    }
  | {
      tick: number;
      timeSec: number;
      type: 'attack';
      actorId: string;
      targetId: string;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      ranged: boolean;
      projectileStyle?: ProjectileStyle;
      pattern?: BasicAttackPattern;
      isGetsuga?: boolean;
      lineLength?: number;
      isBoomerang?: boolean;
      aoeRadius?: number;
      burstShots?: number;
      missed?: boolean;
    }
  | {
      tick: number;
      timeSec: number;
      type: 'skill';
      actorId: string;
      targetId?: string;
      skillId: string;
      skillName: string;
      x: number;
      y: number;
      targetX?: number;
      targetY?: number;
      aoeRadius?: number;
      windupSec?: number;
      isTelegraph?: boolean;
      projectileStyle?: ProjectileStyle;
    }
  | {
      tick: number;
      timeSec: number;
      type: 'ultimate';
      actorId: string;
      actorName: string;
      actorCodename: string;
      portraitPath?: string;
      accentColor: string;
      ultimateId: string;
      ultimateName: string;
      x: number;
      y: number;
      targetId?: string;
    }
  | {
      tick: number;
      timeSec: number;
      type: 'damage';
      sourceId: string;
      targetId: string;
      amount: number;
      absorbedByShield: number;
      isCrit: boolean;
      targetHp: number;
      targetMaxHp: number;
      targetShield: number;
      x: number;
      y: number;
    }
  | {
      tick: number;
      timeSec: number;
      type: 'heal';
      sourceId: string;
      targetId: string;
      amount: number;
      targetHp: number;
      targetMaxHp: number;
      x: number;
      y: number;
    }
  | {
      tick: number;
      timeSec: number;
      type: 'status';
      sourceId: string;
      targetId: string;
      status:
        | 'stun'
        | 'root'
        | 'shield'
        | 'buff'
        | 'debuff'
        | 'enrage'
        | 'death_save'
        | 'revive'
        | 'marked'
        | 'transform'
        | 'spectral_form'
        | 'death_marks'
        | 'death_zone'
        | 'shove_arm'
        | 'aoe_cancelled'
        | 'miss'
        | 'channel_start'
        | 'channel_beam'
        | 'channel_interrupted'
        | 'reinforcement'
        | 'story';
      durationSec?: number;
      value?: number;
      stacks?: number;
      radius?: number;
      wallSlam?: boolean;
      label: string;
      x: number;
      y: number;
      targetX?: number;
      targetY?: number;
      reinforcementUnit?: BattleUnitInitialSnapshot;
    }
  | {
      tick: number;
      timeSec: number;
      type: 'death';
      unitId: string;
      killerId: string;
      x: number;
      y: number;
    }
  | {
      tick: number;
      timeSec: number;
      type: 'phase_change';
      bossId: string;
      phase: 2 | 3;
      label: string;
      bossHp: number;
      bossMaxHp: number;
    }
  | {
      tick: number;
      timeSec: number;
      type: 'end';
      victory: boolean;
      reason: 'boss_defeated' | 'squad_wiped' | 'enrage_wipe';
      durationSec: number;
      mvpHeroId: string | null;
    };

export interface HeroBattlePerformance {
  heroId: string;
  name: string;
  codename: string;
  role: BattleRole;
  accentColor: string;
  damageDealt: number;
  healingDone: number;
  shieldGranted: number;
  damageTaken: number;
  skillsUsed: number;
  ultimateUsed: boolean;
  survived: boolean;
  finalHp: number;
  maxHp: number;
  mvpScore: number;
}

export interface AutobattleInput {
  heroes: readonly AgentState[];
  boss: BossDefinition;
  seed: number;
  assignments?: SlotAssignment[];
  allRosterAgents?: readonly AgentState[];
  facilities?: FacilityLevels;
  pairAffinities?: Record<string, number>;
  synergies?: readonly SynergyDefinition[];
  social?: SocialIntelligenceState;
  trinityAlreadyDeceased?: boolean;
  /** Se verdadeiro, libera todas as 4 slots (Nv.1/3/5/10) independente do nível (útil em testes/benchmark) */
  ignoreLevelLocks?: boolean;
}

export interface AutobattleResult {
  seed: number;
  tickRate: number;
  arenaWidth: number;
  arenaHeight: number;
  arenaTheme: BossArenaVisualConfig;
  totalTicks: number;
  durationSec: number;
  victory: boolean;
  bossId: string;
  bossName: string;
  bossCodename: string;
  bossFinalHp: number;
  bossMaxHp: number;
  phase2Triggered: boolean;
  enrageTriggered: boolean;
  initialUnits: BattleUnitInitialSnapshot[];
  events: AutobattleEvent[];
  heroPerformance: HeroBattlePerformance[];
  mvpHeroId: string | null;
  /** Adaptador 100% compatível com applyBossBattleResultAction do CampaignEngine sem alterar saves */
  legacyResult: BossBattleResult;
}
