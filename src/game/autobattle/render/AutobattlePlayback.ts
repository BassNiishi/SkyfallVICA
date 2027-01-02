import type {
  AutobattleResult,
  BattleRole,
  BattleUnitInitialSnapshot,
  ProjectileStyle,
  SpriteState,
} from '../types';

export interface RenderedUnitState {
  id: string;
  name: string;
  codename: string;
  side: 'hero' | 'boss';
  role: BattleRole | 'boss';
  x: number;
  y: number;
  facing: -1 | 1;
  hp: number;
  maxHp: number;
  shield: number;
  alive: boolean;
  spriteState: SpriteState;
  stateElapsedSec: number;
  hurtFlash: number; // 0..1
  accentColor: string;
  secondaryColor: string;
  initials: string;
  portraitPath?: string;
  sprite: string;
  level: number;
  skillName: string;
  skillCooldown: number;
  skillCdRemaining: number;
  skill2Name?: string;
  skill2Cooldown?: number;
  skill2CdRemaining: number;
  ultimateName: string;
  ultimateUsed: boolean;
  stunned: boolean;
  buffed: boolean;
  debuffed: boolean;
  marked: boolean;
  beastActive: boolean;
  spectralFormActive: boolean;
  deathMarks: number;
}

export interface RenderedDeathZone {
  id: string;
  x: number;
  y: number;
  radius: number;
  progress: number; // 0..1
}

export interface RenderedGetsugaWave {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  length: number;
  progress: number; // 0..1
  color: string;
}

export interface RenderedShoveArm {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number; // 0..1
  wallSlam: boolean;
}

export interface RenderedTelegraph {
  id: string;
  skillName: string;
  x: number;
  y: number;
  radius: number;
  progress: number;
}

export interface RenderedProjectile {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number; // 0..1
  style: ProjectileStyle;
  color: string;
}

export interface RenderedAoEBlast {
  id: string;
  x: number;
  y: number;
  radius: number;
  progress: number; // 0..1
  color: string;
}

export interface RenderedFloatingText {
  id: string;
  text: string;
  x: number;
  y: number;
  progress: number; // 0..1
  kind: 'damage' | 'crit' | 'heal' | 'shield' | 'status' | 'transform' | 'revive';
}

export interface RenderedSonicChannel {
  actorId: string;
  phase: 'charging' | 'firing';
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  progress: number; // 0..1
}

export interface RenderedFrameState {
  timeSec: number;
  phase: 1 | 2 | 3;
  phaseLabel: string | null;
  units: RenderedUnitState[];
  telegraphs: RenderedTelegraph[];
  projectiles: RenderedProjectile[];
  blasts: RenderedAoEBlast[];
  floatingTexts: RenderedFloatingText[];
  sonicChannels: RenderedSonicChannel[];
  deathZones: RenderedDeathZone[];
  getsugaWaves: RenderedGetsugaWave[];
  shoveArms: RenderedShoveArm[];
  screenShake: number; // 0..4 px
  finished: boolean;
}

interface MoveTrackEntry {
  timeSec: number;
  x: number;
  y: number;
  facing: -1 | 1;
}

export interface PlaybackIndex {
  result: AutobattleResult;
  moveTracks: Map<string, MoveTrackEntry[]>;
  initialMap: Map<string, BattleUnitInitialSnapshot>;
}

export function buildPlaybackIndex(result: AutobattleResult): PlaybackIndex {
  const moveTracks = new Map<string, MoveTrackEntry[]>();
  const initialMap = new Map<string, BattleUnitInitialSnapshot>();

  for (const u of result.initialUnits) {
    initialMap.set(u.id, u);
    moveTracks.set(u.id, [{ timeSec: 0, x: u.x, y: u.y, facing: u.side === 'hero' ? 1 : -1 }]);
  }

  for (const ev of result.events) {
    if (ev.type === 'status' && ev.status === 'reinforcement' && ev.reinforcementUnit) {
      const ru = ev.reinforcementUnit;
      initialMap.set(ru.id, ru);
      moveTracks.set(ru.id, [{ timeSec: ev.timeSec, x: ru.x, y: ru.y, facing: 1 }]);
    } else if (ev.type === 'move') {
      const list = moveTracks.get(ev.unitId);
      if (list) {
        list.push({ timeSec: ev.timeSec, x: ev.x, y: ev.y, facing: ev.facing });
      }
    }
  }

  return { result, moveTracks, initialMap };
}

function samplePosition(
  track: MoveTrackEntry[] | undefined,
  timeSec: number,
  fallbackX: number,
  fallbackY: number,
): { x: number; y: number; facing: -1 | 1; isMoving: boolean } {
  if (!track || track.length === 0) {
    return { x: fallbackX, y: fallbackY, facing: 1, isMoving: false };
  }
  if (timeSec <= track[0].timeSec) {
    return { x: track[0].x, y: track[0].y, facing: track[0].facing, isMoving: false };
  }
  const last = track[track.length - 1];
  if (timeSec >= last.timeSec) {
    return { x: last.x, y: last.y, facing: last.facing, isMoving: false };
  }

  let lo = 0;
  let hi = track.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (track[mid].timeSec <= timeSec) lo = mid;
    else hi = mid;
  }
  const a = track[lo];
  const b = track[hi];
  const span = b.timeSec - a.timeSec;
  if (span <= 0.0001 || span > 0.45) {
    return { x: a.x, y: a.y, facing: a.facing, isMoving: false };
  }
  const t = Math.max(0, Math.min(1, (timeSec - a.timeSec) / span));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    facing: b.facing,
    isMoving: Math.hypot(b.x - a.x, b.y - a.y) > 0.8,
  };
}

/**
 * Reconstrói o estado visual completo (posições interpoladas, projéteis, números flutuantes,
 * explosões AoE, feixe sônico gigante, flash de dano e tremida de tela) em qualquer `playheadSec`.
 */
export function samplePlaybackFrame(index: PlaybackIndex, playheadSec: number): RenderedFrameState {
  const { result, moveTracks } = index;
  const clampedTime = Math.max(0, Math.min(result.durationSec, playheadSec));

  const unitMap = new Map<string, RenderedUnitState>();
  const makeRendered = (u: BattleUnitInitialSnapshot): RenderedUnitState => ({
    id: u.id,
    name: u.name,
    codename: u.codename,
    side: u.side,
    role: u.role,
    x: u.x,
    y: u.y,
    facing: u.side === 'hero' ? 1 : -1,
    hp: u.hp,
    maxHp: u.maxHp,
    shield: u.shield,
    alive: true,
    spriteState: 'idle',
    stateElapsedSec: clampedTime,
    hurtFlash: 0,
    accentColor: u.accentColor,
    secondaryColor: u.secondaryColor,
    initials: u.initials,
    portraitPath: u.portraitPath,
    sprite: u.sprite,
    level: u.level ?? 0,
    skillName: u.skillName,
    skillCooldown: u.skillCooldown,
    skillCdRemaining: 0,
    skill2Name: u.skill2Name,
    skill2Cooldown: u.skill2Cooldown,
    skill2CdRemaining: 0,
    ultimateName: u.ultimateName,
    ultimateUsed: false,
    stunned: false,
    buffed: false,
    debuffed: false,
    marked: false,
    beastActive: false,
    spectralFormActive: false,
    deathMarks: 0,
  });

  for (const u of result.initialUnits) {
    unitMap.set(u.id, makeRendered(u));
  }

  let phase: 1 | 2 | 3 = 1;
  let phaseLabel: string | null = null;
  let screenShake = 0;

  const telegraphs: RenderedTelegraph[] = [];
  const projectiles: RenderedProjectile[] = [];
  const blasts: RenderedAoEBlast[] = [];
  const floatingTexts: RenderedFloatingText[] = [];
  const deathZones: RenderedDeathZone[] = [];
  const getsugaWaves: RenderedGetsugaWave[] = [];
  const shoveArms: RenderedShoveArm[] = [];
  const channelStateByHero = new Map<
    string,
    { phase: 'charging' | 'firing'; startSec: number; endSec: number; x: number; y: number; tx: number; ty: number }
  >();

  const lastActionTime = new Map<string, { state: SpriteState; at: number }>();
  const lastSkill1Time = new Map<string, number>();
  const lastSkill2Time = new Map<string, number>();
  const lastHurtTime = new Map<string, number>();
  const stunUntil = new Map<string, number>();
  const buffUntil = new Map<string, number>();
  const debuffUntil = new Map<string, number>();
  const markedUntil = new Map<string, number>();
  const spectralUntil = new Map<string, number>();
  const deathMarksByUnit = new Map<string, number>();
  const beastSet = new Set<string>();
  let lastAoeCancelSec = -1;

  for (let idx = 0; idx < result.events.length; idx++) {
    const ev = result.events[idx];
    if (ev.timeSec > clampedTime) break;
    const age = clampedTime - ev.timeSec;

    switch (ev.type) {
      case 'attack': {
        lastActionTime.set(ev.actorId, { state: 'attack', at: ev.timeSec });
        const actor = unitMap.get(ev.actorId);
        if (ev.isGetsuga && age >= 0 && age < 0.36) {
          getsugaWaves.push({
            id: `getsuga_${ev.tick}_${idx}`,
            fromX: ev.fromX,
            fromY: ev.fromY - 3,
            toX: ev.toX,
            toY: ev.toY - 3,
            length: ev.lineLength ?? 70,
            progress: Math.min(1, age / 0.36),
            color: actor?.accentColor ?? '#a855f7',
          });
        } else if (ev.ranged && age >= 0 && age < (ev.isBoomerang ? 0.44 : 0.28)) {
          const dur = ev.isBoomerang ? 0.44 : 0.28;
          const rawProg = Math.min(1, age / dur);
          const boomProg = ev.isBoomerang
            ? rawProg <= 0.5
              ? rawProg * 2
              : (1 - rawProg) * 2
            : rawProg;
          projectiles.push({
            id: `proj_${ev.tick}_${idx}`,
            fromX: ev.fromX,
            fromY: ev.fromY - 4,
            toX: ev.toX,
            toY: ev.toY - 4,
            progress: boomProg,
            style: ev.projectileStyle ?? 'laser',
            color: actor?.accentColor ?? '#38bdf8',
          });
        }
        if (ev.aoeRadius && age >= 0 && age < 0.28) {
          blasts.push({
            id: `atk_blast_${ev.tick}_${idx}`,
            x: ev.toX,
            y: ev.toY,
            radius: ev.aoeRadius,
            progress: Math.min(1, age / 0.28),
            color: actor?.accentColor ?? '#f97316',
          });
        }
        break;
      }
      case 'skill': {
        lastActionTime.set(ev.actorId, { state: 'skill', at: ev.timeSec });
        const actor = unitMap.get(ev.actorId);
        if (!ev.isTelegraph) {
          if (actor && actor.skill2Name && ev.skillName === actor.skill2Name) {
            lastSkill2Time.set(ev.actorId, ev.timeSec);
          } else {
            lastSkill1Time.set(ev.actorId, ev.timeSec);
          }

          if (ev.aoeRadius && ev.targetX !== undefined && ev.targetY !== undefined && age < 0.45) {
            blasts.push({
              id: `blast_${ev.tick}_${idx}`,
              x: ev.targetX,
              y: ev.targetY,
              radius: ev.aoeRadius,
              progress: Math.min(1, age / 0.45),
              color: actor?.accentColor ?? '#ef4444',
            });
            screenShake = Math.max(screenShake, (1 - age / 0.45) * 3.5);
          } else if (ev.targetX !== undefined && ev.targetY !== undefined && age < 0.3) {
            if (ev.projectileStyle) {
              projectiles.push({
                id: `skproj_${ev.tick}_${idx}`,
                fromX: ev.x,
                fromY: ev.y - 4,
                toX: ev.targetX,
                toY: ev.targetY - 4,
                progress: Math.min(1, age / 0.3),
                style: ev.projectileStyle,
                color: actor?.accentColor ?? '#facc15',
              });
            }
          }
        } else if (ev.windupSec && ev.targetX !== undefined && ev.targetY !== undefined && ev.aoeRadius) {
          const endT = ev.timeSec + ev.windupSec;
          if (clampedTime >= ev.timeSec && clampedTime < endT) {
            telegraphs.push({
              id: `${ev.skillId}_${ev.tick}`,
              skillName: ev.skillName,
              x: ev.targetX,
              y: ev.targetY,
              radius: ev.aoeRadius,
              progress: Math.max(0, Math.min(1, (clampedTime - ev.timeSec) / ev.windupSec)),
            });
          }
        }
        break;
      }
      case 'ultimate': {
        const u = unitMap.get(ev.actorId);
        if (u) u.ultimateUsed = true;
        lastActionTime.set(ev.actorId, { state: 'ultimate', at: ev.timeSec });
        if (age < 0.55) {
          blasts.push({
            id: `ult_blast_${ev.tick}_${idx}`,
            x: ev.x,
            y: ev.y,
            radius: 36,
            progress: Math.min(1, age / 0.55),
            color: ev.accentColor,
          });
          screenShake = Math.max(screenShake, (1 - age / 0.55) * 3.2);
        }
        break;
      }
      case 'damage': {
        const t = unitMap.get(ev.targetId);
        if (t) {
          t.hp = ev.targetHp;
          t.shield = ev.targetShield;
          lastHurtTime.set(ev.targetId, ev.timeSec);
        }
        if (age < 0.75) {
          const jitterX = ((idx * 17) % 13) - 6;
          if (ev.amount > 0) {
            floatingTexts.push({
              id: `dmg_${ev.tick}_${idx}`,
              text: ev.isCrit ? `${ev.amount}!` : `${ev.amount}`,
              x: ev.x + jitterX,
              y: ev.y - 14,
              progress: age / 0.75,
              kind: ev.isCrit ? 'crit' : 'damage',
            });
          } else if (ev.absorbedByShield > 0) {
            floatingTexts.push({
              id: `shd_${ev.tick}_${idx}`,
              text: `(${ev.absorbedByShield})`,
              x: ev.x + jitterX,
              y: ev.y - 14,
              progress: age / 0.75,
              kind: 'shield',
            });
          }
          if (ev.isCrit && age < 0.16) {
            screenShake = Math.max(screenShake, 2.0 * (1 - age / 0.16));
          }
        }
        break;
      }
      case 'heal': {
        const t = unitMap.get(ev.targetId);
        if (t) t.hp = ev.targetHp;
        if (age < 0.8) {
          floatingTexts.push({
            id: `heal_${ev.tick}_${idx}`,
            text: `+${ev.amount}`,
            x: ev.x + (((idx * 11) % 9) - 4),
            y: ev.y - 16,
            progress: age / 0.8,
            kind: 'heal',
          });
        }
        break;
      }
      case 'status': {
        if (ev.status === 'reinforcement' && ev.reinforcementUnit) {
          unitMap.set(ev.reinforcementUnit.id, makeRendered(ev.reinforcementUnit));
        } else if (ev.status === 'shield' && ev.value) {
          const t = unitMap.get(ev.targetId);
          if (t) t.shield += ev.value;
        } else if (ev.status === 'stun' && ev.durationSec) {
          stunUntil.set(ev.targetId, Math.max(stunUntil.get(ev.targetId) ?? 0, ev.timeSec + ev.durationSec));
        } else if (ev.status === 'buff' && ev.durationSec) {
          buffUntil.set(ev.targetId, Math.max(buffUntil.get(ev.targetId) ?? 0, ev.timeSec + ev.durationSec));
        } else if (ev.status === 'debuff' && ev.durationSec) {
          debuffUntil.set(ev.targetId, Math.max(debuffUntil.get(ev.targetId) ?? 0, ev.timeSec + ev.durationSec));
        } else if (ev.status === 'marked' && ev.durationSec) {
          markedUntil.set(ev.targetId, Math.max(markedUntil.get(ev.targetId) ?? 0, ev.timeSec + ev.durationSec));
        } else if (ev.status === 'transform') {
          beastSet.add(ev.targetId);
        } else if (ev.status === 'spectral_form' && ev.durationSec) {
          spectralUntil.set(
            ev.targetId,
            Math.max(spectralUntil.get(ev.targetId) ?? 0, ev.timeSec + ev.durationSec),
          );
        } else if (ev.status === 'death_marks') {
          deathMarksByUnit.set(ev.targetId, ev.stacks ?? 0);
        } else if (ev.status === 'death_zone' && ev.durationSec && ev.radius) {
          const endT = ev.timeSec + ev.durationSec;
          if (clampedTime >= ev.timeSec && clampedTime < endT) {
            deathZones.push({
              id: `dz_${ev.tick}_${idx}`,
              x: ev.x,
              y: ev.y,
              radius: ev.radius,
              progress: Math.max(0, Math.min(1, (clampedTime - ev.timeSec) / ev.durationSec)),
            });
          }
        } else if (ev.status === 'shove_arm' && ev.targetX !== undefined && ev.targetY !== undefined) {
          const dur = ev.durationSec ?? 0.6;
          if (age >= 0 && age < dur) {
            shoveArms.push({
              id: `shove_${ev.tick}_${idx}`,
              fromX: ev.x,
              fromY: ev.y - 3,
              toX: ev.targetX,
              toY: ev.targetY - 3,
              progress: Math.min(1, age / dur),
              wallSlam: Boolean(ev.wallSlam),
            });
            if (ev.wallSlam) {
              screenShake = Math.max(screenShake, (1 - age / dur) * 4.0);
            }
          }
        } else if (ev.status === 'aoe_cancelled') {
          lastAoeCancelSec = ev.timeSec;
          telegraphs.length = 0;
        } else if (ev.status === 'channel_start' && ev.durationSec) {
          channelStateByHero.set(ev.sourceId, {
            phase: 'charging',
            startSec: ev.timeSec,
            endSec: ev.timeSec + ev.durationSec,
            x: ev.x,
            y: ev.y,
            tx: ev.targetX ?? 248,
            ty: ev.targetY ?? 108,
          });
        } else if (ev.status === 'channel_beam' && ev.durationSec) {
          channelStateByHero.set(ev.sourceId, {
            phase: 'firing',
            startSec: ev.timeSec,
            endSec: ev.timeSec + ev.durationSec,
            x: ev.x,
            y: ev.y,
            tx: ev.targetX ?? 248,
            ty: ev.targetY ?? 108,
          });
        } else if (ev.status === 'channel_interrupted') {
          channelStateByHero.delete(ev.targetId);
        }

        if (
          age < 0.9 &&
          [
            'stun',
            'root',
            'death_save',
            'revive',
            'transform',
            'spectral_form',
            'marked',
            'aoe_cancelled',
            'miss',
            'channel_interrupted',
          ].includes(ev.status)
        ) {
          floatingTexts.push({
            id: `st_${ev.tick}_${idx}`,
            text: ev.label,
            x: ev.x,
            y: ev.y - 20,
            progress: age / 0.9,
            kind:
              ev.status === 'transform'
                ? 'transform'
                : ev.status === 'revive' || ev.status === 'death_save'
                  ? 'revive'
                  : 'status',
          });
        }
        break;
      }
      case 'death': {
        const u = unitMap.get(ev.unitId);
        if (u) {
          u.alive = false;
          u.hp = 0;
        }
        channelStateByHero.delete(ev.unitId);
        if (age < 0.4) {
          screenShake = Math.max(screenShake, 2.8 * (1 - age / 0.4));
        }
        break;
      }
      case 'phase_change': {
        phase = ev.phase;
        phaseLabel = ev.label;
        if (age < 0.5) {
          screenShake = Math.max(screenShake, 3.8 * (1 - age / 0.5));
        }
        break;
      }
      default:
        break;
    }
  }

  // Posições interpoladas + estado de sprite + cooldowns de 2 skills
  const units: RenderedUnitState[] = [];
  for (const u of unitMap.values()) {
    const sampled = samplePosition(moveTracks.get(u.id), clampedTime, u.x, u.y);
    u.x = sampled.x;
    u.y = sampled.y;
    u.facing = sampled.facing;
    u.stunned = (stunUntil.get(u.id) ?? 0) > clampedTime;
    u.buffed = (buffUntil.get(u.id) ?? 0) > clampedTime;
    u.debuffed = (debuffUntil.get(u.id) ?? 0) > clampedTime;
    u.marked = (markedUntil.get(u.id) ?? 0) > clampedTime;
    u.beastActive = beastSet.has(u.id);
    u.spectralFormActive = (spectralUntil.get(u.id) ?? 0) > clampedTime;
    if (u.spectralFormActive && u.id === 'agent_sofia') {
      u.sprite = 'agent_sofia_spectral';
    }
    u.deathMarks = deathMarksByUnit.get(u.id) ?? 0;

    const sk1Last = lastSkill1Time.get(u.id);
    if (sk1Last !== undefined) {
      u.skillCdRemaining = Math.max(0, u.skillCooldown - (clampedTime - sk1Last));
    }
    const sk2Last = lastSkill2Time.get(u.id);
    if (sk2Last !== undefined && u.skill2Cooldown) {
      u.skill2CdRemaining = Math.max(0, u.skill2Cooldown - (clampedTime - sk2Last));
    }

    const hurtAt = lastHurtTime.get(u.id);
    if (hurtAt !== undefined && clampedTime - hurtAt < 0.18) {
      u.hurtFlash = 1 - (clampedTime - hurtAt) / 0.18;
    }

    const chan = channelStateByHero.get(u.id);
    const isChannelingNow = chan && clampedTime >= chan.startSec && clampedTime < chan.endSec;

    if (!u.alive) {
      u.spriteState = 'death';
      u.stateElapsedSec = 0;
    } else if (isChannelingNow) {
      u.spriteState = 'ultimate';
      u.stateElapsedSec = clampedTime - chan.startSec;
    } else {
      const act = lastActionTime.get(u.id);
      if (act && clampedTime - act.at < (act.state === 'ultimate' ? 0.65 : 0.32)) {
        u.spriteState = act.state;
        u.stateElapsedSec = clampedTime - act.at;
      } else if (u.hurtFlash > 0.35) {
        u.spriteState = 'hurt';
        u.stateElapsedSec = hurtAt !== undefined ? clampedTime - hurtAt : 0;
      } else if (sampled.isMoving) {
        u.spriteState = 'walk';
        u.stateElapsedSec = clampedTime;
      } else {
        u.spriteState = 'idle';
        u.stateElapsedSec = clampedTime;
      }
    }

    units.push(u);
  }

  // Montar canais sônicos ativos (Playlist Nv.10 — carga 3s + feixe 5s) rastreando posição atual do Boss!
  const bossUnit = unitMap.get(result.bossId);
  const sonicChannels: RenderedSonicChannel[] = [];
  for (const [actorId, ch] of channelStateByHero.entries()) {
    if (clampedTime >= ch.startSec && clampedTime < ch.endSec) {
      const actor = unitMap.get(actorId);
      if (actor && actor.alive) {
        const progress = Math.max(0, Math.min(1, (clampedTime - ch.startSec) / Math.max(0.1, ch.endSec - ch.startSec)));
        sonicChannels.push({
          actorId,
          phase: ch.phase,
          x: actor.x,
          y: actor.y - 3,
          targetX: bossUnit?.x ?? ch.tx,
          targetY: (bossUnit?.y ?? ch.ty) - 4,
          progress,
        });
        if (ch.phase === 'firing') {
          screenShake = Math.max(screenShake, 1.4);
        }
      }
    }
  }

  units.sort((a, b) => a.y - b.y);

  const activeTelegraphs =
    lastAoeCancelSec >= 0 ? telegraphs.filter((t) => !t.id.includes('cancelled')) : telegraphs;

  return {
    timeSec: clampedTime,
    phase,
    phaseLabel,
    units,
    telegraphs: activeTelegraphs,
    projectiles,
    blasts,
    floatingTexts,
    sonicChannels,
    deathZones,
    getsugaWaves,
    shoveArms,
    screenShake,
    finished: clampedTime >= result.durationSec,
  };
}
