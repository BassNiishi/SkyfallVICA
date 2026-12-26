import { openDB, type IDBPDatabase } from 'idb';
import { generateCampaignBossLineup } from '../data/bosses';
import { VICA_CALLS } from '../data/calls';
import { INITIAL_FACILITIES } from '../data/facilities';
import { ALL_VICA_HEROES } from '../data/heroes';
import { GAME_CONFIG } from '../game/config/gameConfig';
import type { CampaignState } from '../game/models/types';
import { buildShiftCallDefinitions } from '../game/systems/CallScheduler';
import { createInitialSocialState } from '../game/systems/SocialIntelligenceEngine';
import { buildInitialDirectedRelations } from '../game/systems/social/DirectedRelationService';
import { createEmptyMissionDiversityMemory } from '../game/systems/TrivialMissionEngine';

const DB_NAME = 'vica-dispatch-db';
const DB_VERSION = 1;
const STORE_NAME = 'campaigns';

export const SAVE_SLOT_IDS = ['slot_1', 'slot_2', 'slot_3', 'slot_4', 'slot_5'] as const;
export type SaveSlotId = (typeof SAVE_SLOT_IDS)[number];

const ACTIVE_SLOT_STORAGE_KEY = 'vica_active_save_slot_v1';

export interface SaveSlotSummary {
  slotId: SaveSlotId;
  label: string;
  empty: boolean;
  incompatible?: boolean;
  campaignName?: string;
  shiftNumber?: number;
  dayPhase?: 'shift' | 'intermission';
  credits?: number;
  resolvedCount?: number;
  rosterSize?: number;
  lastSavedAt?: number;
}

export interface LoadCampaignResult {
  status: 'ok' | 'empty' | 'incompatible' | 'corrupted' | 'error';
  state: CampaignState | null;
  slotId?: SaveSlotId;
  message?: string;
}

export function getActiveSaveSlotId(): SaveSlotId {
  try {
    const stored = window.localStorage.getItem(ACTIVE_SLOT_STORAGE_KEY);
    if (stored && SAVE_SLOT_IDS.includes(stored as SaveSlotId)) {
      return stored as SaveSlotId;
    }
  } catch {
    // ignore in SSR / test environment
  }
  return 'slot_1';
}

export function setActiveSaveSlotId(slotId: SaveSlotId): void {
  try {
    window.localStorage.setItem(ACTIVE_SLOT_STORAGE_KEY, slotId);
  } catch {
    // ignore
  }
}

async function getDb(): Promise<IDBPDatabase> {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    },
  });
}

export function validateCampaignState(data: unknown): {
  valid: boolean;
  incompatibleVersion?: boolean;
  reason?: string;
} {
  if (!data || typeof data !== 'object') {
    return { valid: false, reason: 'Formato de dados inválido.' };
  }

  const record = data as Record<string, unknown>;
  if (typeof record.schemaVersion !== 'number') {
    return { valid: false, reason: 'Versão do esquema de salvamento ausente.' };
  }

  if (record.schemaVersion !== GAME_CONFIG.schemaVersion) {
    return {
      valid: false,
      incompatibleVersion: true,
      reason: `Versão de save incompatível (encontrada v${record.schemaVersion}, esperada v${GAME_CONFIG.schemaVersion}).`,
    };
  }

  if (
    typeof record.campaignId !== 'string' ||
    typeof record.clockMs !== 'number' ||
    !Array.isArray(record.agents) ||
    !Array.isArray(record.calls) ||
    !Array.isArray(record.dispatches) ||
    typeof record.credits !== 'number' ||
    typeof record.reputation !== 'number' ||
    !record.facilities ||
    typeof record.facilities !== 'object'
  ) {
    return { valid: false, reason: 'Campos essenciais da campanha estão ausentes ou corrompidos.' };
  }

  if (record.agents.length === 0) {
    return { valid: false, reason: 'Elenco de agentes vazio no arquivo salvo.' };
  }

  return { valid: true };
}

function normalizeLoadedCampaign(loaded: CampaignState): CampaignState {
  const mode = loaded.campaignMode ?? 'skyfall';
  const lineup =
    Array.isArray(loaded.campaignBossLineup) && loaded.campaignBossLineup.length > 0
      ? loaded.campaignBossLineup
      : generateCampaignBossLineup(mode);
  const pairAffinities =
    loaded.pairAffinities && typeof loaded.pairAffinities === 'object'
      ? loaded.pairAffinities
      : {};
  const heroDefsById = new Map(ALL_VICA_HEROES.map((hero) => [hero.id, hero]));
  const syncedAgents = loaded.agents.map((agent) => {
    const def = heroDefsById.get(agent.id);
    if (!def) return agent;
    return {
      ...agent,
      name: def.name,
      codename: def.codename,
      gender: def.gender,
      description: def.description,
      portraitPath: def.portraitPath,
      portraitFocus: def.portraitFocus,
      portraitPlaceholder: def.portraitPlaceholder,
    };
  });

  return {
    ...loaded,
    agents: syncedAgents,
    campaignMode: mode,
    campaignName: loaded.campaignName ?? 'Campanha Skyfall',
    dayPhase: loaded.dayPhase === 'intermission' ? 'intermission' : 'shift',
    shiftTotalCalls: typeof loaded.shiftTotalCalls === 'number' ? loaded.shiftTotalCalls : 6,
    currentShiftCallDefs:
      Array.isArray(loaded.currentShiftCallDefs) && loaded.currentShiftCallDefs.length > 0
        ? loaded.currentShiftCallDefs
        : buildShiftCallDefinitions(VICA_CALLS, loaded.shiftNumber ?? 1, {
            campaignMode: mode,
            bossLineup: lineup,
          }),
    deployedHeroIdsThisShift: Array.isArray(loaded.deployedHeroIdsThisShift)
      ? loaded.deployedHeroIdsThisShift
      : [],
    activeShiftHeroIds:
      Array.isArray(loaded.activeShiftHeroIds) && loaded.activeShiftHeroIds.length > 0
        ? loaded.activeShiftHeroIds
        : loaded.agents.slice(0, 5).map((a) => a.id),
    statLabTrainingsRemaining:
      typeof loaded.statLabTrainingsRemaining === 'number' ? loaded.statLabTrainingsRemaining : 0,
    statLabTrainedHeroIds: Array.isArray(loaded.statLabTrainedHeroIds)
      ? loaded.statLabTrainedHeroIds
      : [],
    departedHeroIds: Array.isArray(loaded.departedHeroIds) ? loaded.departedHeroIds : [],
    trinityDeceased: Boolean(loaded.trinityDeceased),
    rupturaUnlocked: Boolean(loaded.rupturaUnlocked),
    shiftHistoryLog: Array.isArray(loaded.shiftHistoryLog) ? loaded.shiftHistoryLog : [],
    battleLogHistory: Array.isArray(loaded.battleLogHistory) ? loaded.battleLogHistory : [],
    social:
      loaded.social && typeof loaded.social === 'object'
        ? {
            ...loaded.social,
            directedRelations:
              loaded.social.directedRelations ??
              buildInitialDirectedRelations(syncedAgents, loaded.social.heroPairs ?? {}, pairAffinities),
            utteranceHistoryByHero: loaded.social.utteranceHistoryByHero ?? {},
          }
        : createInitialSocialState(syncedAgents, pairAffinities),
    missionDiversityMemory:
      loaded.missionDiversityMemory && typeof loaded.missionDiversityMemory === 'object'
        ? loaded.missionDiversityMemory
        : createEmptyMissionDiversityMemory(),
    scheduledNextShiftCalls: Array.isArray(loaded.scheduledNextShiftCalls)
      ? loaded.scheduledNextShiftCalls
      : [],
    campaignBossLineup: lineup,
    pairAffinities,
    facilities: {
      ...INITIAL_FACILITIES,
      ...(loaded.facilities ?? {}),
    },
    intermissionChatsRemaining:
      typeof loaded.intermissionChatsRemaining === 'number'
        ? loaded.intermissionChatsRemaining
        : 0,
    chattedHeroIdsThisIntermission: Array.isArray(loaded.chattedHeroIdsThisIntermission)
      ? loaded.chattedHeroIdsThisIntermission
      : [],
    defeatedBossIds: Array.isArray(loaded.defeatedBossIds) ? loaded.defeatedBossIds : [],
    resolvedCallBaseIds: Array.isArray(loaded.resolvedCallBaseIds)
      ? loaded.resolvedCallBaseIds
      : [],
    announcedBossIds: Array.isArray(loaded.announcedBossIds) ? loaded.announcedBossIds : [],
    bossUnlockBannerDismissed: Boolean(loaded.bossUnlockBannerDismissed),
    bossRetryShiftByBossId:
      loaded.bossRetryShiftByBossId && typeof loaded.bossRetryShiftByBossId === 'object'
        ? loaded.bossRetryShiftByBossId
        : {},
    isGameOver: Boolean(loaded.isGameOver),
    gameOverReason: loaded.gameOverReason,
    intermissionTutorialSeen: Boolean(loaded.intermissionTutorialSeen),
    shiftChatter: Array.isArray(loaded.shiftChatter) ? loaded.shiftChatter : [],
  };
}

export async function saveCampaignToSlot(
  slotId: SaveSlotId,
  state: CampaignState,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const db = await getDb();
    const payload: CampaignState = {
      ...state,
      schemaVersion: GAME_CONFIG.schemaVersion,
      lastRealTimestampMs: Date.now(),
    };
    await db.put(STORE_NAME, payload, slotId);
    setActiveSaveSlotId(slotId);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Falha ao salvar no navegador: ${err.message}`
          : 'Falha desconhecida ao salvar campanha.',
    };
  }
}

export async function loadCampaignFromSlot(slotId: SaveSlotId): Promise<LoadCampaignResult> {
  try {
    const db = await getDb();
    let raw = await db.get(STORE_NAME, slotId);
    // Migração suave: se slot_1 estiver vazio, checar antiga chave única 'active_campaign'
    if ((raw === undefined || raw === null) && slotId === 'slot_1') {
      raw = await db.get(STORE_NAME, 'active_campaign');
    }
    if (raw === undefined || raw === null) {
      return { status: 'empty', state: null, slotId };
    }

    const check = validateCampaignState(raw);
    if (!check.valid) {
      return {
        status: check.incompatibleVersion ? 'incompatible' : 'corrupted',
        state: null,
        slotId,
        message: check.reason,
      };
    }

    const normalized = normalizeLoadedCampaign(raw as CampaignState);
    setActiveSaveSlotId(slotId);
    return { status: 'ok', state: normalized, slotId };
  } catch (err) {
    return {
      status: 'error',
      state: null,
      slotId,
      message:
        err instanceof Error
          ? `Erro ao acessar armazenamento local: ${err.message}`
          : 'Erro desconhecido ao carregar campanha.',
    };
  }
}

export async function deleteSaveSlot(slotId: SaveSlotId): Promise<void> {
  const db = await getDb();
  await db.delete(STORE_NAME, slotId);
  if (slotId === 'slot_1') {
    await db.delete(STORE_NAME, 'active_campaign');
  }
}

export async function listSaveSlots(): Promise<SaveSlotSummary[]> {
  try {
    const db = await getDb();
    const results: SaveSlotSummary[] = [];
    for (let i = 0; i < SAVE_SLOT_IDS.length; i++) {
      const slotId = SAVE_SLOT_IDS[i];
      let raw = await db.get(STORE_NAME, slotId);
      if ((raw === undefined || raw === null) && slotId === 'slot_1') {
        raw = await db.get(STORE_NAME, 'active_campaign');
      }
      const label = `Slot ${i + 1}`;
      if (raw === undefined || raw === null) {
        results.push({ slotId, label, empty: true });
        continue;
      }
      const check = validateCampaignState(raw);
      if (!check.valid) {
        results.push({
          slotId,
          label,
          empty: false,
          incompatible: true,
          campaignName: check.incompatibleVersion ? 'Save de versão anterior' : 'Save corrompido',
        });
        continue;
      }
      const st = raw as CampaignState;
      results.push({
        slotId,
        label,
        empty: false,
        campaignName: st.campaignName ?? 'Campanha VICA',
        shiftNumber: st.shiftNumber ?? 1,
        dayPhase: st.dayPhase ?? 'shift',
        credits: st.credits ?? 0,
        resolvedCount: st.statsSummary?.resolved ?? 0,
        rosterSize: st.agents?.length ?? 0,
        lastSavedAt: st.lastRealTimestampMs ?? st.createdAtMs,
      });
    }
    return results;
  } catch {
    return SAVE_SLOT_IDS.map((slotId, i) => ({
      slotId,
      label: `Slot ${i + 1}`,
      empty: true,
    }));
  }
}

// Funções retrocompatíveis operando no slot ativo
export async function saveCampaign(
  state: CampaignState,
  slotId: SaveSlotId = getActiveSaveSlotId(),
): Promise<{ ok: boolean; error?: string }> {
  return saveCampaignToSlot(slotId, state);
}

export async function loadCampaign(
  slotId: SaveSlotId = getActiveSaveSlotId(),
): Promise<LoadCampaignResult> {
  return loadCampaignFromSlot(slotId);
}

export async function deleteCampaign(slotId: SaveSlotId = getActiveSaveSlotId()): Promise<void> {
  return deleteSaveSlot(slotId);
}

export function exportCampaignToJson(state: CampaignState): string {
  return JSON.stringify(
    {
      ...state,
      schemaVersion: GAME_CONFIG.schemaVersion,
    },
    null,
    2,
  );
}

export function importCampaignFromJson(jsonText: string): LoadCampaignResult {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    const check = validateCampaignState(parsed);
    if (!check.valid) {
      return {
        status: check.incompatibleVersion ? 'incompatible' : 'corrupted',
        state: null,
        message: check.reason,
      };
    }
    return { status: 'ok', state: normalizeLoadedCampaign(parsed as CampaignState) };
  } catch {
    return {
      status: 'corrupted',
      state: null,
      message: 'O JSON importado não pôde ser interpretado.',
    };
  }
}
