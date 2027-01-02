import { useCallback, useEffect, useRef, useState } from 'react';
import type { BossDefinition } from '../data/bosses';
import { VICA_CALLS } from '../data/calls';
import { VICA_SYNERGIES } from '../data/synergies';
import type { BossBattleResult } from '../game/systems/BossBattleEngine';
import {
  advanceCampaignTime,
  advanceSocialSceneAction,
  applyBossBattleResultAction,
  applySecretCodeAction,
  createInitialCampaign,
  dispatchTeamToCall,
  enterIntermissionAction,
  giveBloodToVladAction,
  healAgentAction,
  injectPairTestDialogueAction,
  recruitHeroAction,
  recruitRandomHeroAction,
  reinforceDispatchWithSofiaPortalAction,
  resolveComplicationChoice,
  resolveSocialSceneAction,
  selectShiftRosterAction,
  sendOperatorRadioMessageAction,
  setHeroPairRelationshipAction,
  setWildcardCopyTargetAction,
  spendAgentStatPointAction,
  startNextShiftAction,
  talkToHeroAction,
  trainHeroStatLabAction,
  upgradeFacilityAction,
  type CampaignStartOptions,
} from '../game/systems/CampaignEngine';
import type {
  CampaignState,
  FacilityId,
  RelationshipPresetKind,
  SlotAssignment,
  StatKey,
} from '../game/models/types';
import type { PairDialogueContext } from '../game/systems/PairDialogueBuilder';
import {
  deleteSaveSlot,
  exportCampaignToJson,
  getActiveSaveSlotId,
  importCampaignFromJson,
  listSaveSlots,
  loadCampaignFromSlot,
  saveCampaignToSlot,
  setActiveSaveSlotId,
  type SaveSlotId,
  type SaveSlotSummary,
} from '../storage/campaignStorage';
import type { UserSettings } from '../storage/settingsStorage';

export interface SaveStatusInfo {
  status: 'loading' | 'saved' | 'saving' | 'error';
  message?: string;
  lastSavedAt?: number;
}

export function useCampaign(isInGame: boolean) {
  const [state, setState] = useState<CampaignState>(() => createInitialCampaign());
  const [activeSlotId, setActiveSlotIdState] = useState<SaveSlotId>(() => getActiveSaveSlotId());
  const [saveSlots, setSaveSlots] = useState<SaveSlotSummary[]>([]);
  const [hasSavedCampaign, setHasSavedCampaign] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [saveInfo, setSaveInfo] = useState<SaveStatusInfo>({ status: 'loading' });
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const activeSlotRef = useRef(activeSlotId);
  activeSlotRef.current = activeSlotId;
  const inGameRef = useRef(isInGame);
  inGameRef.current = isInGame;
  const hasSavedRef = useRef(hasSavedCampaign);
  hasSavedRef.current = hasSavedCampaign;

  const refreshSaveSlots = useCallback(async () => {
    const list = await listSaveSlots();
    setSaveSlots(list);
    return list;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const slot = getActiveSaveSlotId();
      const [result, slots] = await Promise.all([loadCampaignFromSlot(slot), listSaveSlots()]);
      if (!active) return;

      setSaveSlots(slots);
      setActiveSlotIdState(slot);

      if (result.status === 'ok' && result.state) {
        setState(result.state);
        setHasSavedCampaign(true);
        setSaveInfo({ status: 'saved', lastSavedAt: Date.now() });
      } else if (result.status === 'incompatible' || result.status === 'corrupted') {
        setStorageWarning(
          `${result.message ?? 'Save antigo detectado.'} Inicie um Novo Jogo ou escolha outro slot de save.`,
        );
        setState(createInitialCampaign());
        setHasSavedCampaign(false);
        setSaveInfo({ status: 'saved', lastSavedAt: Date.now() });
      } else if (result.status === 'error') {
        setStorageWarning(result.message ?? 'Armazenamento local indisponível.');
        setHasSavedCampaign(false);
        setSaveInfo({ status: 'error', message: result.message });
      } else {
        setHasSavedCampaign(false);
        setSaveInfo({ status: 'saved', lastSavedAt: Date.now() });
      }

      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const persistNow = useCallback(
    async (nextState: CampaignState, targetSlot: SaveSlotId = activeSlotRef.current) => {
      setSaveInfo((prev) => ({ ...prev, status: 'saving' }));
      const res = await saveCampaignToSlot(targetSlot, nextState);
      if (res.ok) {
        setActiveSlotIdState(targetSlot);
        setHasSavedCampaign(true);
        setSaveInfo({ status: 'saved', lastSavedAt: Date.now() });
        void refreshSaveSlots();
      } else {
        setSaveInfo({ status: 'error', message: res.error });
      }
    },
    [refreshSaveSlots],
  );

  useEffect(() => {
    if (!hydrated) return;
    const id = window.setInterval(() => {
      if (inGameRef.current && hasSavedRef.current) {
        void persistNow(stateRef.current, activeSlotRef.current);
      }
    }, 4500);

    const handleBeforeUnload = () => {
      if (hasSavedRef.current) {
        void saveCampaignToSlot(activeSlotRef.current, stateRef.current);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hydrated, persistNow]);

  useEffect(() => {
    if (!hydrated) return;
    let lastTickReal = performance.now();

    const interval = window.setInterval(() => {
      const now = performance.now();
      const rawDelta = now - lastTickReal;
      lastTickReal = now;

      if (!inGameRef.current) return;

      const current = stateRef.current;
      if (current.dayPhase !== 'shift' || current.isPaused || !current.briefingSeen) return;

      const hasPendingComplication = current.calls.some(
        (c) => c.status === 'awaiting_complication',
      );
      if (hasPendingComplication) return;

      const simDelta = Math.min(rawDelta, 1000) * current.speedMultiplier;
      if (simDelta <= 0) return;

      setState((prev) => advanceCampaignTime(prev, simDelta, { calls: VICA_CALLS }));
    }, 250);

    return () => window.clearInterval(interval);
  }, [hydrated]);

  const showFeedback = useCallback((msg: string) => {
    setActionFeedback(msg);
    window.setTimeout(() => {
      setActionFeedback((curr) => (curr === msg ? null : curr));
    }, 3600);
  }, []);

  const commitState = useCallback(
    (updater: (prev: CampaignState) => CampaignState, immediateSave = true) => {
      setState((prev) => {
        const next = updater(prev);
        if (immediateSave && next !== prev) {
          void persistNow(next, activeSlotRef.current);
        }
        return next;
      });
    },
    [persistNow],
  );

  const startNewCampaign = useCallback(
    async (
      settings: UserSettings,
      campaignOptions: CampaignStartOptions = {},
      targetSlot: SaveSlotId = activeSlotRef.current,
    ) => {
      setActiveSaveSlotId(targetSlot);
      setActiveSlotIdState(targetSlot);
      await deleteSaveSlot(targetSlot);
      const fresh = createInitialCampaign(Date.now(), VICA_CALLS, campaignOptions);
      fresh.speedMultiplier = settings.defaultSpeed;
      fresh.rngAssistanceEnabled = settings.rngAssistanceByDefault;
      fresh.briefingSeen = false;
      fresh.intermissionTutorialSeen = false;
      setState(fresh);
      setStorageWarning(null);
      await persistNow(fresh, targetSlot);
    },
    [persistNow],
  );

  const loadSlot = useCallback(
    async (slotId: SaveSlotId): Promise<{ ok: boolean; error?: string }> => {
      const res = await loadCampaignFromSlot(slotId);
      if (res.status !== 'ok' || !res.state) {
        return { ok: false, error: res.message ?? 'Slot vazio ou incompatível.' };
      }
      setActiveSlotIdState(slotId);
      setState(res.state);
      setHasSavedCampaign(true);
      setStorageWarning(null);
      setSaveInfo({ status: 'saved', lastSavedAt: Date.now() });
      await refreshSaveSlots();
      return { ok: true };
    },
    [refreshSaveSlots],
  );

  const saveToSlot = useCallback(
    async (slotId: SaveSlotId) => {
      await persistNow(stateRef.current, slotId);
      showFeedback(`Campanha gravada no ${slotId.replace('slot_', 'Slot ')}!`);
    },
    [persistNow, showFeedback],
  );

  const deleteSavedCampaign = useCallback(
    async (slotId: SaveSlotId = activeSlotRef.current) => {
      await deleteSaveSlot(slotId);
      const slots = await refreshSaveSlots();
      if (slotId === activeSlotRef.current) {
        const firstOther = slots.find((s) => !s.empty && !s.incompatible);
        if (firstOther) {
          await loadSlot(firstOther.slotId);
        } else {
          setHasSavedCampaign(false);
          setState(createInitialCampaign());
        }
      }
      setStorageWarning(null);
    },
    [loadSlot, refreshSaveSlots],
  );

  const dispatchTeam = useCallback(
    (callId: string, assignments: SlotAssignment[]): { ok: boolean; errors: string[] } => {
      const result = dispatchTeamToCall(stateRef.current, callId, assignments, VICA_SYNERGIES);
      if (!result.dispatch) {
        return { ok: false, errors: result.errors };
      }
      setState(result.state);
      void persistNow(result.state);
      if (result.dispatch.forcedIntruderIds && result.dispatch.forcedIntruderIds.length > 0) {
        showFeedback('⚠ Alerta de Insubordinação! Um agente invadiu a missão por conta própria!');
      } else {
        showFeedback('Equipe despachada! Acompanhe o deslocamento no mapa tático.');
      }
      return { ok: true, errors: [] };
    },
    [persistNow, showFeedback],
  );

  const reinforceWithSofiaPortal = useCallback(
    (callId: string): { ok: boolean; error?: string } => {
      const res = reinforceDispatchWithSofiaPortalAction(stateRef.current, callId, VICA_SYNERGIES);
      if (!res.ok) {
        if (res.error) showFeedback(res.error);
        return { ok: false, error: res.error };
      }
      setState(res.state);
      void persistNow(res.state);
      showFeedback('🌀 Travessia Fúnebre! Shinigami Girl entrou imediatamente pelo portal!');
      return { ok: true };
    },
    [persistNow, showFeedback],
  );

  const togglePause = useCallback(() => {
    commitState((prev) => ({ ...prev, isPaused: !prev.isPaused }), false);
  }, [commitState]);

  const setSpeed = useCallback(
    (speedMultiplier: 1 | 2 | 4) => {
      commitState((prev) => ({ ...prev, speedMultiplier, isPaused: false }), false);
    },
    [commitState],
  );

  const stepForwardSeconds = useCallback(
    (seconds: number) => {
      commitState(
        (prev) => advanceCampaignTime(prev, seconds * 1000, { calls: VICA_CALLS }),
        true,
      );
    },
    [commitState],
  );

  const chooseComplicationOption = useCallback(
    (callId: string, optionId: string) => {
      commitState((prev) => resolveComplicationChoice(prev, callId, optionId), true);
    },
    [commitState],
  );

  const enterIntermission = useCallback(() => {
    commitState((prev) => enterIntermissionAction(prev), true);
    showFeedback('Turno encerrado! Bem-vindo ao intervalo na Base VICA.');
  }, [commitState, showFeedback]);

  const talkToHero = useCallback(
    (agentId: string, optionId: string) => {
      const res = talkToHeroAction(stateRef.current, agentId, optionId);
      if (!res.ok) {
        if (res.error) showFeedback(res.error);
        return { ok: false, error: res.error };
      }
      setState(res.state);
      void persistNow(res.state);
      if (res.romanceNotice) {
        showFeedback(res.romanceNotice);
      } else {
        showFeedback('Conversa concluída! A reação foi registrada na relação com a equipe.');
      }
      return {
        ok: true,
        responseText: res.responseText,
        reactionTone: res.reactionTone,
        romanceNotice: res.romanceNotice,
      };
    },
    [persistNow, showFeedback],
  );

  const sendRadioMessage = useCallback(
    (targetAgentId: string | 'all', message: string) => {
      const res = sendOperatorRadioMessageAction(stateRef.current, targetAgentId, message);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      setState(res.state);
      void persistNow(res.state);
      return { ok: true };
    },
    [persistNow],
  );

  const resolveSocialScene = useCallback(
    (sceneId: string, optionId: string) => {
      const res = resolveSocialSceneAction(stateRef.current, sceneId, optionId);
      if (!res.ok) {
        if (res.error) showFeedback(res.error);
        return { ok: false, error: res.error };
      }
      setState(res.state);
      void persistNow(res.state);
      showFeedback('Interação do Break Social registrada na memória da equipe!');
      return { ok: true };
    },
    [persistNow, showFeedback],
  );

  const advanceSocialScene = useCallback(
    (sceneId: string) => {
      const res = advanceSocialSceneAction(stateRef.current, sceneId);
      if (!res.ok) return false;
      setState(res.state);
      void persistNow(res.state);
      return true;
    },
    [persistNow],
  );

  const trainHeroStatLab = useCallback(
    (agentId: string) => {
      const res = trainHeroStatLabAction(stateRef.current, agentId);
      if (!res.ok) {
        if (res.error) showFeedback(res.error);
        return;
      }
      setState(res.state);
      void persistNow(res.state);
      showFeedback('🧬 +1 Ponto de Atributo concedido pelo Laboratório de Aprimoramento!');
    },
    [persistNow, showFeedback],
  );

  const selectShiftRoster = useCallback(
    (selectedHeroIds: string[]) => {
      const res = selectShiftRosterAction(stateRef.current, selectedHeroIds);
      if (!res.ok) {
        if (res.error) showFeedback(res.error);
        return false;
      }
      setState(res.state);
      void persistNow(res.state);
      showFeedback(`Escala do Turno atualizada (${selectedHeroIds.length} heróis ativos).`);
      return true;
    },
    [persistNow, showFeedback],
  );

  const spendStatPoint = useCallback(
    (agentId: string, statKey: StatKey) => {
      commitState((prev) => spendAgentStatPointAction(prev, agentId, statKey), true);
    },
    [commitState],
  );

  const healAgent = useCallback(
    (agentId: string) => {
      commitState((prev) => healAgentAction(prev, agentId), true);
      showFeedback('Agente tratado gratuitamente na Ala Médica Automatizada!');
    },
    [commitState, showFeedback],
  );

  const recruitHero = useCallback(
    (heroId: string) => {
      const res = recruitHeroAction(stateRef.current, heroId);
      if (!res.ok) {
        if (res.error) showFeedback(res.error);
        return;
      }
      setState(res.state);
      void persistNow(res.state);
      showFeedback('Novo super-humano recrutado para o elenco da VICA!');
    },
    [persistNow, showFeedback],
  );

  const recruitRandomHero = useCallback(() => {
    const res = recruitRandomHeroAction(stateRef.current);
    if (!res.ok) {
      if (res.error) showFeedback(res.error);
      return { ok: false, error: res.error };
    }
    setState(res.state);
    void persistNow(res.state);
    if (res.recruitedAgent && res.rarity) {
      showFeedback(
        `[${res.rarity.label}] ${res.recruitedAgent.name} ("${res.recruitedAgent.codename}") recrutado para a equipe!`,
      );
    }
    return { ok: true, agent: res.recruitedAgent, rarity: res.rarity };
  }, [persistNow, showFeedback]);

  const giveBloodToVlad = useCallback(
    (agentId: string) => {
      const res = giveBloodToVladAction(stateRef.current, agentId);
      if (!res.ok) {
        if (res.error) showFeedback(res.error);
        return;
      }
      setState(res.state);
      void persistNow(res.state);
      showFeedback('Vladimpala consumiu a Bolsa de Sangue (-8 Moral) e ficará SÓBRIO no próximo turno!');
    },
    [persistNow, showFeedback],
  );

  const setWildcardCopyTarget = useCallback(
    (targetHeroId: string | null) => {
      const next = setWildcardCopyTargetAction(stateRef.current, targetHeroId);
      setState(next);
      void persistNow(next);
    },
    [persistNow],
  );

  const upgradeFacility = useCallback(
    (facilityId: FacilityId) => {
      const res = upgradeFacilityAction(stateRef.current, facilityId);
      if (!res.ok) {
        if (res.error) showFeedback(res.error);
        return;
      }
      setState(res.state);
      void persistNow(res.state);
      showFeedback('Instalação da Base VICA construída/aprimorada com sucesso!');
    },
    [persistNow, showFeedback],
  );

  const dismissBriefing = useCallback(() => {
    commitState((prev) => ({ ...prev, briefingSeen: true, isPaused: false }), true);
  }, [commitState]);

  const dismissIntermissionTutorial = useCallback(() => {
    commitState((prev) => ({ ...prev, intermissionTutorialSeen: true }), true);
  }, [commitState]);

  const markReportsRead = useCallback(
    (reportId?: string) => {
      commitState(
        (prev) => ({
          ...prev,
          unreadReportIds: reportId
            ? prev.unreadReportIds.filter((id) => id !== reportId)
            : [],
        }),
        false,
      );
    },
    [commitState],
  );

  const toggleRngAssistance = useCallback(() => {
    commitState(
      (prev) => ({ ...prev, rngAssistanceEnabled: !prev.rngAssistanceEnabled }),
      true,
    );
  }, [commitState]);

  const applySecretCode = useCallback(
    (rawCode: string): { ok: boolean; message: string; appliedCode?: string } => {
      // Valida primeiro no estado atual e aplica via updater funcional para evitar qualquer corrida com o clock de 250ms!
      const preview = applySecretCodeAction(stateRef.current, rawCode);
      if (!preview.ok) {
        return { ok: false, message: preview.message };
      }
      setState((prev) => {
        const applied = applySecretCodeAction(prev, rawCode);
        const nextState = applied.ok ? applied.state : prev;
        stateRef.current = nextState;
        void persistNow(nextState);
        return nextState;
      });
      showFeedback(preview.message);
      return { ok: true, message: preview.message, appliedCode: preview.appliedCode };
    },
    [persistNow, showFeedback],
  );

  const setPairRelationship = useCallback(
    (
      heroAId: string,
      heroBId: string,
      preset: RelationshipPresetKind,
      forceOverride = false,
    ): { ok: boolean; message: string; rejectionLine?: string } => {
      const res = setHeroPairRelationshipAction(
        stateRef.current,
        heroAId,
        heroBId,
        preset,
        forceOverride,
      );
      if (!res.ok) {
        return { ok: false, message: res.message, rejectionLine: res.rejectionLine };
      }
      setState(res.state);
      void persistNow(res.state);
      showFeedback(res.message);
      return { ok: true, message: res.message };
    },
    [persistNow, showFeedback],
  );

  const injectPairTestDialogue = useCallback(
    (
      heroAId: string,
      heroBId: string,
      context: PairDialogueContext,
      variationIndex = 0,
    ): boolean => {
      const res = injectPairTestDialogueAction(
        stateRef.current,
        heroAId,
        heroBId,
        context,
        variationIndex,
      );
      if (!res.ok) return false;
      setState(res.state);
      void persistNow(res.state);
      showFeedback('📡 Conversa de teste transmitida no Rádio de Campo e salva no Histórico!');
      return true;
    },
    [persistNow, showFeedback],
  );

  const startNextShift = useCallback(
    (selectedHeroIds?: string[]) => {
      commitState(
        (prev) => startNextShiftAction(prev, VICA_CALLS, Math.random, selectedHeroIds),
        true,
      );
      showFeedback('Novo Turno iniciado! Apenas os heróis escalados entram em serviço.');
    },
    [commitState, showFeedback],
  );

  const completeBossBattle = useCallback(
    (boss: BossDefinition, result: BossBattleResult) => {
      const outcome = applyBossBattleResultAction(stateRef.current, boss, result);
      setState(outcome.state);
      void persistNow(outcome.state);
      showFeedback(
        result.victory
          ? `Vitória contra ${boss.name} em ${boss.locationName}! Recompensas, memórias e XP aplicados.`
          : `${boss.name} repeliu o esquadrão. Verifique os ferimentos na Base VICA.`,
      );
      return outcome.report;
    },
    [persistNow, showFeedback],
  );

  const dismissBossUnlockBanner = useCallback(
    (bossId?: string) => {
      commitState(
        (prev) => ({
          ...prev,
          bossUnlockBannerDismissed: true,
          announcedBossIds:
            bossId && !prev.announcedBossIds.includes(bossId)
              ? [...prev.announcedBossIds, bossId]
              : prev.announcedBossIds,
        }),
        true,
      );
    },
    [commitState],
  );

  const exportSave = useCallback(() => {
    return exportCampaignToJson(stateRef.current);
  }, []);

  const importSave = useCallback(
    async (jsonText: string): Promise<{ ok: boolean; error?: string }> => {
      const result = importCampaignFromJson(jsonText);
      if (result.status !== 'ok' || !result.state) {
        return { ok: false, error: result.message ?? 'Arquivo de save inválido.' };
      }
      setState(result.state);
      await persistNow(result.state, activeSlotRef.current);
      return { ok: true };
    },
    [persistNow],
  );

  const manualSave = useCallback(async () => {
    await persistNow(stateRef.current, activeSlotRef.current);
  }, [persistNow]);

  return {
    state,
    activeSlotId,
    saveSlots,
    hasSavedCampaign,
    hydrated,
    saveInfo,
    storageWarning,
    clearStorageWarning: () => setStorageWarning(null),
    actionFeedback,
    startNewCampaign,
    loadSlot,
    saveToSlot,
    deleteSavedCampaign,
    refreshSaveSlots,
    dispatchTeam,
    reinforceWithSofiaPortal,
    togglePause,
    setSpeed,
    stepForwardSeconds,
    chooseComplicationOption,
    enterIntermission,
    talkToHero,
    sendRadioMessage,
    resolveSocialScene,
    advanceSocialScene,
    trainHeroStatLab,
    selectShiftRoster,
    spendStatPoint,
    healAgent,
    recruitHero,
    recruitRandomHero,
    giveBloodToVlad,
    setWildcardCopyTarget,
    upgradeFacility,
    dismissBriefing,
    dismissIntermissionTutorial,
    markReportsRead,
    toggleRngAssistance,
    applySecretCode,
    setPairRelationship,
    injectPairTestDialogue,
    startNextShift,
    completeBossBattle,
    dismissBossUnlockBanner,
    exportSave,
    importSave,
    manualSave,
  };
}
