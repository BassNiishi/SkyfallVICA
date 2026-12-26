import { getBossById } from '../../data/bosses';
import { getFacilityDefinition } from '../../data/facilities';
import { GAME_CONFIG } from '../config/gameConfig';
import type {
  CampaignState,
  FacilityId,
  FacilityLevels,
  FacilityLevelSpec,
} from '../models/types';

export interface FacilityBonuses {
  xpMultiplier: number;
  offlineXpPerShift: number;
  statLabSessionsPerIntermission: number;
  extraIntermissionChats: number;
  /** Nível de inteligência de recrutamento (0 = sigiloso; 1..5 revela OVR, atributos, habilidades e dossiê completo) */
  recruitmentIntelLevel: 0 | 1 | 2 | 3 | 4 | 5;
  creditsMultiplier: number;
  travelReductionPct: number;
  restReductionPct: number;
  deadlineBonusSec: number;
  shiftSatisfactionBonus: number;
  freeMedbayHealUnlocked: boolean;
  autoHealAfterShift: boolean;
  freeReviveDownedUnlocked: boolean;
  autoFullHealAfterShift: boolean;
  maxHeroesPerShift: number;
  /** Mantidos neutros para compatibilidade limpa */
  affinityMultiplier: number;
  baseChanceBonus: number;
  shiftPassiveAffinityBonus: number;
  satisfactionLossMultiplier: number;
  recruitBonusStatPoints: number;
  autoHealAfterRest: boolean;
}

const XP_CURVE = [1.0, 1.06, 1.12, 1.19, 1.26, 1.35] as const;
const OFFLINE_XP_CURVE = [0, 60, 125, 195, 275, 360] as const;
const LOUNGE_CURVE = [3, 7, 10, 14, 18, 23] as const;
const REST_CURVE = [0, 0.08, 0.15, 0.22, 0.29, 0.36] as const;
const CREDITS_CURVE = [1.0, 1.06, 1.12, 1.19, 1.26, 1.34] as const;
const TRAVEL_CURVE = [0, 0.07, 0.14, 0.21, 0.28, 0.35] as const;
const DEADLINE_CURVE = [0, 10, 20, 32, 44, 58] as const;

/**
 * Calcula os bônus das 11 instalações de bônus único (níveis 1 a 5).
 */
export function computeFacilityBonuses(facilities: FacilityLevels): FacilityBonuses {
  const tc = Math.min(5, Math.max(0, facilities.training_center ?? 0));
  const dojo = Math.min(5, Math.max(0, facilities.offline_dojo ?? 0));
  const statLab = Math.min(5, Math.max(0, facilities.stat_lab ?? 0));
  const socialHub = Math.min(5, Math.max(0, facilities.social_hub ?? 0));
  const intelScouting = Math.min(5, Math.max(0, facilities.intel_scouting ?? 0)) as 0 | 1 | 2 | 3 | 4 | 5;
  const lounge = Math.min(5, Math.max(0, facilities.lounge ?? 0));
  const rest = Math.min(5, Math.max(0, facilities.rest_quarters ?? 0));
  const med = Math.min(5, Math.max(0, facilities.medbay ?? 0));
  const finance = Math.min(5, Math.max(0, facilities.finance_office ?? 0));
  const hangar = Math.min(5, Math.max(0, facilities.hangar ?? 0));
  const comms = Math.min(5, Math.max(0, facilities.comms_tower ?? 0));
  const expansion = Math.min(5, Math.max(0, facilities.roster_expansion ?? 0));

  return {
    xpMultiplier: XP_CURVE[tc],
    offlineXpPerShift: OFFLINE_XP_CURVE[dojo],
    statLabSessionsPerIntermission: statLab,
    extraIntermissionChats: socialHub,
    recruitmentIntelLevel: intelScouting,
    shiftSatisfactionBonus: LOUNGE_CURVE[lounge],
    restReductionPct: REST_CURVE[rest],
    freeMedbayHealUnlocked: med >= 1,
    autoHealAfterShift: med >= 2,
    autoHealAfterRest: false,
    freeReviveDownedUnlocked: med >= 3,
    autoFullHealAfterShift: med >= 5,
    creditsMultiplier: CREDITS_CURVE[finance],
    travelReductionPct: TRAVEL_CURVE[hangar],
    deadlineBonusSec: DEADLINE_CURVE[comms],
    maxHeroesPerShift: GAME_CONFIG.shiftLimits.baseHeroesPerShift + expansion,

    affinityMultiplier: 1.0,
    baseChanceBonus: 0,
    shiftPassiveAffinityBonus: 0,
    satisfactionLossMultiplier: 1.0,
    recruitBonusStatPoints: 0,
  };
}

export function getNextFacilityUpgrade(
  facilities: FacilityLevels,
  facilityId: FacilityId,
): FacilityLevelSpec | null {
  const currentLevel = facilities[facilityId] ?? 0;
  if (currentLevel >= 5) return null;
  const def = getFacilityDefinition(facilityId);
  return def.levels.find((lvl) => lvl.level === currentLevel + 1) ?? null;
}

export function isFacilityUnlockedForShift(facilityId: FacilityId, shiftNumber: number): boolean {
  const def = getFacilityDefinition(facilityId);
  if (def.minShiftToUnlock === undefined) return true;
  return shiftNumber >= def.minShiftToUnlock;
}

export type FacilityBossProgressContext = Pick<
  CampaignState,
  'campaignBossLineup' | 'defeatedBossIds' | 'battleLogHistory' | 'social'
>;

/**
 * Verifica se o jogador já enfrentou (venceu ou batalhou) o Boss do Turno exigido
 * (ex.: Boss do Turno 6, Turno 9, Turno 12 ou Turno 15 para evoluir o Laboratório de Atributos).
 */
export function hasFacedBossAtShift(
  bossContext: FacilityBossProgressContext | undefined,
  requiredBossShift: number,
): boolean {
  if (!bossContext) return false;
  const matchingSlots = (bossContext.campaignBossLineup ?? []).filter(
    (slot) => slot.unlockAtShift >= requiredBossShift,
  );
  if (matchingSlots.length === 0) return false;

  const defeatedSet = new Set(bossContext.defeatedBossIds ?? []);
  const battledIds = new Set((bossContext.battleLogHistory ?? []).map((b) => b.bossId));
  const villainRelKeys = Object.keys(bossContext.social?.villainRelations ?? {});

  return matchingSlots.some(
    (slot) =>
      defeatedSet.has(slot.bossId) ||
      battledIds.has(slot.bossId) ||
      villainRelKeys.some((k) => k.endsWith(`::${slot.bossId}`)),
  );
}

/**
 * Retorna se o próximo nível de uma instalação está liberado (turno mínimo + boss enfrentado).
 */
export function getFacilityUpgradeLockReason(
  facilities: FacilityLevels,
  facilityId: FacilityId,
  shiftNumber: number,
  bossContext?: FacilityBossProgressContext,
): string | null {
  const def = getFacilityDefinition(facilityId);
  if (def.minShiftToUnlock !== undefined && shiftNumber < def.minShiftToUnlock) {
    return `Disponível após concluir o Turno ${def.minShiftToUnlock} (Atual: Turno ${String(shiftNumber).padStart(2, '0')}).`;
  }

  const next = getNextFacilityUpgrade(facilities, facilityId);
  if (!next) return null;

  if (next.requiredBossShift !== undefined) {
    if (!hasFacedBossAtShift(bossContext, next.requiredBossShift)) {
      const slot = (bossContext?.campaignBossLineup ?? []).find(
        (s) => s.unlockAtShift === next.requiredBossShift,
      );
      const bossName = slot ? getBossById(slot.bossId)?.name : undefined;
      return `Nível ${next.level} bloqueado: enfrente o Boss do Turno ${next.requiredBossShift}${
        bossName ? ` (${bossName})` : ''
      } na Aeronave Skyfall para liberar.`;
    }
  }

  return null;
}

export function canUpgradeFacility(
  facilities: FacilityLevels,
  facilityId: FacilityId,
  credits: number,
  shiftNumber = 1,
  bossContext?: FacilityBossProgressContext,
): boolean {
  if (getFacilityUpgradeLockReason(facilities, facilityId, shiftNumber, bossContext) !== null) {
    return false;
  }
  const next = getNextFacilityUpgrade(facilities, facilityId);
  if (!next) return false;
  return credits >= next.cost;
}
