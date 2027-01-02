import { useEffect, useMemo, useState } from 'react';
import { AffinityModal } from '../components/AffinityModal';
import { CallList } from '../components/CallList';
import { CampaignSelectorModal } from '../components/CampaignSelectorModal';
import { ComplicationModal } from '../components/ComplicationModal';
import { DispatchPanel } from '../components/DispatchPanel';
import { FieldRadioPanel } from '../components/FieldRadioPanel';
import { HeaderBar } from '../components/HeaderBar';
import { IntermissionHub, type IntermissionTab } from '../components/IntermissionHub';
import { MainMenu } from '../components/MainMenu';
import { MissionReportModal } from '../components/MissionReportModal';
import { RosterPanel } from '../components/RosterPanel';
import { SaveSettingsModal } from '../components/SaveSettingsModal';
import { ShiftRosterSelectorModal } from '../components/ShiftRosterSelectorModal';
import { TacticalMap } from '../components/TacticalMap';
import { TextHistoryPanel } from '../components/TextHistoryPanel';
import { TutorialModal, type TutorialMode } from '../components/TutorialModal';
import { isAgentSelectable } from '../game/calculations/TeamBuilder';
import type { SlotAssignment } from '../game/models/types';
import type { SaveSlotId } from '../storage/campaignStorage';
import {
  getCampaignBosses,
  getPendingBossUnlockAlerts,
  isBossUnlocked,
  isShiftComplete,
  isSpiderCrisisShift,
  type CampaignStartOptions,
} from '../game/systems/CampaignEngine';
import { useCampaign } from '../hooks/useCampaign';
import {
  loadUserSettings,
  saveUserSettings,
  type UserSettings,
} from '../storage/settingsStorage';

type ScreenView = 'menu' | 'game';
type ShiftViewTab = 'ops' | 'dispatch' | 'roster' | 'history';

export function App() {
  const [screen, setScreen] = useState<ScreenView>('menu');
  const [intermissionTab, setIntermissionTab] = useState<IntermissionTab>('social');
  const [shiftTab, setShiftTab] = useState<ShiftViewTab>('ops');
  const [targetNewGameSlot, setTargetNewGameSlot] = useState<SaveSlotId | undefined>(undefined);
  const [showShiftRosterModal, setShowShiftRosterModal] = useState(false);
  const [settings, setSettings] = useState<UserSettings>(() => loadUserSettings());

  const {
    state,
    activeSlotId,
    saveSlots,
    hasSavedCampaign,
    hydrated,
    saveInfo,
    storageWarning,
    clearStorageWarning,
    actionFeedback,
    startNewCampaign,
    loadSlot,
    saveToSlot,
    deleteSavedCampaign,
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
  } = useCampaign(screen === 'game');

  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const [assignments, setAssignments] = useState<SlotAssignment[]>([]);
  const [showAffinityModal, setShowAffinityModal] = useState(false);
  const [showReportsModal, setShowReportsModal] = useState(false);
  const [activeReportId, setActiveReportId] = useState<string | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showCampaignSelector, setShowCampaignSelector] = useState(false);
  const [manualTutorialMode, setManualTutorialMode] = useState<TutorialMode | null>(null);
  const [openComplicationCallId, setOpenComplicationCallId] = useState<string | null>(null);

  const campaignBosses = useMemo(() => getCampaignBosses(state), [state.campaignBossLineup]);
  const nextUndefeatedBoss = useMemo(
    () =>
      campaignBosses.find((b) => !state.defeatedBossIds.includes(b.id)) ?? campaignBosses[0],
    [campaignBosses, state.defeatedBossIds],
  );
  const bossUnlocked = nextUndefeatedBoss ? isBossUnlocked(state, nextUndefeatedBoss) : false;
  const pendingBossAlerts = useMemo(() => getPendingBossUnlockAlerts(state), [state]);
  const nextAlertBoss = pendingBossAlerts[0] ?? null;
  const shiftFinished = isShiftComplete(state);
  const spiderCrisisActive = isSpiderCrisisShift(state);
  const dayForeshadowClues = useMemo(() => {
    return state.calls
      .filter((c) => c.status === 'resolved' && c.foreshadowNote)
      .map((c) => ({ code: c.code, title: c.title, note: c.foreshadowNote! }));
  }, [state.calls]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', settings.reducedMotion);
  }, [settings.reducedMotion]);

  // Atalhos de teclado durante o Turno: Espaço = Pausar/Retomar, 1 = 1x, 2 = 2x, 3 = 4x, 4 = +10s
  useEffect(() => {
    if (screen !== 'game' || state.dayPhase !== 'shift') return;
    const isModalBlocking =
      showAffinityModal ||
      showReportsModal ||
      showSettingsModal ||
      showCampaignSelector ||
      showShiftRosterModal ||
      Boolean(openComplicationCallId) ||
      Boolean(manualTutorialMode) ||
      !state.briefingSeen ||
      Boolean(state.isGameOver);
    if (isModalBlocking) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }

      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        togglePause();
      } else if (event.key === '1') {
        event.preventDefault();
        setSpeed(1);
      } else if (event.key === '2') {
        event.preventDefault();
        setSpeed(2);
      } else if (event.key === '3') {
        event.preventDefault();
        setSpeed(4);
      } else if (event.key === '4') {
        event.preventDefault();
        stepForwardSeconds(10);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    screen,
    state.dayPhase,
    state.briefingSeen,
    state.isGameOver,
    showAffinityModal,
    showReportsModal,
    showSettingsModal,
    showCampaignSelector,
    showShiftRosterModal,
    openComplicationCallId,
    manualTutorialMode,
    togglePause,
    setSpeed,
    stepForwardSeconds,
  ]);

  const handleUpdateSettings = (patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveUserSettings(next);
      return next;
    });
  };

  useEffect(() => {
    if (!selectedCallId || !state.calls.some((c) => c.id === selectedCallId)) {
      const firstOpen = state.calls.find((c) => c.status === 'open') ?? state.calls[0] ?? null;
      setSelectedCallId(firstOpen ? firstOpen.id : null);
      setAssignments([]);
    }
  }, [state.calls, selectedCallId]);

  useEffect(() => {
    setAssignments((prev) => {
      const filtered = prev.filter((item) => {
        const ag = state.agents.find((a) => a.id === item.agentId);
        return ag ? isAgentSelectable(ag) : false;
      });
      if (filtered.length === prev.length) return prev;
      return filtered.map((item, idx) => ({ agentId: item.agentId, slot: idx }));
    });
  }, [state.agents]);

  const pendingComplicationCall = useMemo(
    () => state.calls.find((c) => c.status === 'awaiting_complication') ?? null,
    [state.calls],
  );

  useEffect(() => {
    if (screen === 'game' && state.dayPhase === 'shift' && pendingComplicationCall) {
      setOpenComplicationCallId(pendingComplicationCall.id);
    } else {
      setOpenComplicationCallId(null);
    }
  }, [screen, state.dayPhase, pendingComplicationCall]);

  const selectedCall = useMemo(
    () => state.calls.find((c) => c.id === selectedCallId) ?? null,
    [state.calls, selectedCallId],
  );

  const handleSelectCall = (callId: string) => {
    setSelectedCallId(callId);
    setAssignments([]);
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 960px)').matches) {
      setShiftTab('dispatch');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleToggleAgentSelection = (agentId: string) => {
    if (!selectedCall || selectedCall.status !== 'open') return;
    const existing = assignments.find((a) => a.agentId === agentId);
    if (existing) {
      // Voluntário comprometido (locked: true) não pode ser removido pelo Operador!
      if (existing.locked) return;
      const next = assignments
        .filter((a) => a.agentId !== agentId)
        .sort((a, b) => a.slot - b.slot)
        .map((item, idx) => ({ ...item, slot: idx }));
      setAssignments(next);
      return;
    }

    if (assignments.length >= selectedCall.maxSlots) return;
    const agent = state.agents.find((a) => a.id === agentId);
    if (!agent || !isAgentSelectable(agent)) return;

    const usedSlots = new Set(assignments.map((a) => a.slot));
    let nextFreeSlot = 0;
    while (usedSlots.has(nextFreeSlot) && nextFreeSlot < selectedCall.maxSlots) {
      nextFreeSlot += 1;
    }

    setAssignments(
      [...assignments, { agentId, slot: nextFreeSlot }].sort((a, b) => a.slot - b.slot),
    );
  };

  const handleConfirmDispatch = () => {
    if (!selectedCall) return;
    const res = dispatchTeam(selectedCall.id, assignments);
    if (res.ok) {
      setAssignments([]);
      if (typeof window !== 'undefined' && window.matchMedia('(max-width: 960px)').matches) {
        setShiftTab('ops');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const handleOpenReports = (reportId?: string) => {
    setActiveReportId(reportId ?? state.reports[0]?.id ?? null);
    setShowReportsModal(true);
    markReportsRead();
  };

  const handleStartNewGame = async (options: CampaignStartOptions) => {
    await startNewCampaign(settings, options, targetNewGameSlot);
    setTargetNewGameSlot(undefined);
    setAssignments([]);
    setSelectedCallId(null);
    setIntermissionTab('social');
    setShiftTab('ops');
    setShowCampaignSelector(false);
    setScreen('game');
  };

  const handleLoadSlotFromMenu = async (slotId: SaveSlotId) => {
    const res = await loadSlot(slotId);
    if (res.ok) {
      setAssignments([]);
      setSelectedCallId(null);
      setShiftTab('ops');
      setScreen('game');
    }
  };

  const handleContinueGame = () => {
    if (!hasSavedCampaign) return;
    setScreen('game');
  };

  const handleReturnToMenu = async () => {
    await manualSave();
    setScreen('menu');
  };

  const handleEnterIntermission = (targetTab: IntermissionTab = 'social') => {
    setIntermissionTab(targetTab);
    enterIntermission();
  };

  // Apenas os heróis selecionados para o turno atual aparecem no roster operacional!
  const activeShiftAgents = useMemo(() => {
    const activeIds = state.activeShiftHeroIds;
    if (!activeIds || activeIds.length === 0) return state.agents;
    const set = new Set(activeIds);
    const filtered = state.agents.filter((a) => set.has(a.id));
    return filtered.length > 0 ? filtered : state.agents;
  }, [state.agents, state.activeShiftHeroIds]);

  const latestUnreadReport =
    state.unreadReportIds.length > 0
      ? state.reports.find((r) => r.id === state.unreadReportIds[state.unreadReportIds.length - 1])
      : null;

  const complicationCallForModal = openComplicationCallId
    ? state.calls.find((c) => c.id === openComplicationCallId) ?? null
    : null;
  const complicationDispatchForModal = complicationCallForModal?.activeDispatchId
    ? state.dispatches.find((d) => d.id === complicationCallForModal.activeDispatchId) ?? null
    : null;

  if (!hydrated) {
    return (
      <div className="menu-shell">
        <p className="mono text-secondary">Inicializando terminal VICA...</p>
      </div>
    );
  }

  return (
    <>
      {screen === 'menu' ? (
        <MainMenu
          hasSavedCampaign={hasSavedCampaign}
          savedState={hasSavedCampaign ? state : null}
          activeSlotId={activeSlotId}
          saveSlots={saveSlots}
          storageWarning={storageWarning}
          onContinue={handleContinueGame}
          onLoadSlot={handleLoadSlotFromMenu}
          onStartNewInSlot={(slotId) => {
            setTargetNewGameSlot(slotId);
            setShowCampaignSelector(true);
          }}
          onOpenNewGameSelector={() => {
            setTargetNewGameSlot(undefined);
            setShowCampaignSelector(true);
          }}
          onOpenSettings={() => setShowSettingsModal(true)}
          onClearWarning={clearStorageWarning}
        />
      ) : (
        <div className="app-shell">
          <HeaderBar
            state={state}
            saveInfo={saveInfo}
            bossUnlocked={bossUnlocked}
            nextBossShift={nextUndefeatedBoss?.unlockAtShift ?? 3}
            nextBossName={nextUndefeatedBoss?.name ?? 'Chefão'}
            onTogglePause={togglePause}
            onSetSpeed={setSpeed}
            onStepForward={stepForwardSeconds}
            onOpenReports={() => handleOpenReports()}
            onOpenAffinity={() => setShowAffinityModal(true)}
            onOpenTutorial={() => {
              if (state.dayPhase === 'shift' && !state.isPaused) {
                togglePause();
              }
              setManualTutorialMode(state.dayPhase === 'intermission' ? 'intermission' : 'shift');
            }}
            onOpenSettings={() => setShowSettingsModal(true)}
            onReturnToMenu={handleReturnToMenu}
          />

          {/* Aviso dinâmico de desbloqueio para qualquer um dos 6 Bosses da Aeronave Skyfall */}
          {nextAlertBoss && (
            <div className="banner banner-boss-unlock" role="alert">
              <div>
                <strong>
                  ✈ ALERTA VICA — ROTA DE CHEFÃO LIBERADA ({nextAlertBoss.code}: {nextAlertBoss.name})!
                </strong>{' '}
                A <strong>Aeronave Skyfall</strong> liberou voo para{' '}
                <strong>{nextAlertBoss.locationName}</strong> para enfrentar{' '}
                <strong>
                  {nextAlertBoss.name} "{nextAlertBoss.codename}"
                </strong>{' '}
                (até {nextAlertBoss.maxParticipants} heróis)!{' '}
                {state.dayPhase === 'shift'
                  ? 'Encerre este turno para embarcar no momento Entre Turnos!'
                  : 'Clique na aba Aeronave Skyfall para decolar!'}
              </div>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                {state.dayPhase === 'intermission' && (
                  <button
                    type="button"
                    className="btn btn-sm btn-amber"
                    onClick={() => {
                      dismissBossUnlockBanner(nextAlertBoss.id);
                      setIntermissionTab('skyfall');
                    }}
                  >
                    ✈ Abrir Aeronave Skyfall →
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => dismissBossUnlockBanner(nextAlertBoss.id)}
                  aria-label="Fechar aviso"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {storageWarning && (
            <div className="banner banner-warning" role="alert">
              <span>⚠ {storageWarning}</span>
              <button type="button" className="btn btn-sm" onClick={clearStorageWarning}>
                Entendi
              </button>
            </div>
          )}

          {spiderCrisisActive && state.dayPhase === 'shift' && (
            <div className="banner banner-critical" role="alert">
              <span>
                🕷 <strong>SPIDER CRISIS — INVASÃO EM RAVENSWOOD (TURNO CRÍTICO):</strong> Enxames de
                aranhas gigantes tomaram Ravenswood! Resgate civis e sobreviva às ondas de alta
                dificuldade antes do confronto final contra a Bloodweb!
              </span>
            </div>
          )}

          {actionFeedback && (
            <div className="banner banner-info" role="status">
              <span>✦ {actionFeedback}</span>
            </div>
          )}

          {/* FASE 2: ENTRE TURNOS NA BASE VICA */}
          {state.dayPhase === 'intermission' ? (
            <IntermissionHub
              state={state}
              activeTab={intermissionTab}
              onChangeTab={setIntermissionTab}
              onSpendStatPoint={spendStatPoint}
              onTrainStatLab={trainHeroStatLab}
              onHealAgent={healAgent}
              onTalkToHero={talkToHero}
              onResolveSocialScene={resolveSocialScene}
              onAdvanceSocialScene={advanceSocialScene}
              onUpgradeFacility={upgradeFacility}
              onRecruitHero={recruitHero}
              onRecruitRandomHero={recruitRandomHero}
              onGiveBloodToVlad={giveBloodToVlad}
              onSetWildcardCopyTarget={setWildcardCopyTarget}
              onCompleteBossBattle={completeBossBattle}
              onOpenAffinity={() => setShowAffinityModal(true)}
              onStartNextDay={() => setShowShiftRosterModal(true)}
            />
          ) : (
            /* FASE 1: DURANTE O TURNO (INTERFACE POR ABAS & RESPONSIVA MOBILE) */
            <>
              <nav className="shift-tabs-bar" aria-label="Navegação do Turno">
                <button
                  type="button"
                  className={`btn btn-sm shift-tab-btn ${shiftTab === 'ops' ? 'btn-active' : ''}`}
                  onClick={() => setShiftTab('ops')}
                >
                  📡 Radar & Chamados ({state.calls.filter((c) => c.status === 'open').length})
                </button>
                <button
                  type="button"
                  className={`btn btn-sm shift-tab-btn mobile-only-tab ${shiftTab === 'dispatch' ? 'btn-active' : ''}`}
                  onClick={() => setShiftTab('dispatch')}
                >
                  🎯 Despacho {selectedCall ? `(${selectedCall.code})` : ''}
                </button>
                <button
                  type="button"
                  className={`btn btn-sm shift-tab-btn ${shiftTab === 'roster' ? 'btn-active' : ''}`}
                  onClick={() => setShiftTab('roster')}
                >
                  🦸 Elenco Ativo ({activeShiftAgents.length})
                </button>
                <button
                  type="button"
                  className={`btn btn-sm shift-tab-btn ${shiftTab === 'history' ? 'btn-active' : ''}`}
                  onClick={() => setShiftTab('history')}
                >
                  📜 Histórico ({(state.shiftHistoryLog?.length ?? 0) + (state.battleLogHistory?.length ?? 0)})
                </button>
              </nav>
              {latestUnreadReport && !showReportsModal && (
                <div
                  className={`banner ${
                    latestUnreadReport.outcome === 'resolved'
                      ? 'banner-emerald'
                      : latestUnreadReport.outcome === 'failed'
                        ? 'banner-critical'
                        : 'banner-warning'
                  }`}
                  role="status"
                >
                  <span>
                    <strong>
                      [{latestUnreadReport.callCode}] {latestUnreadReport.callTitle}:
                    </strong>{' '}
                    {latestUnreadReport.outcome === 'resolved'
                      ? `Resolvida com sucesso! (+$${latestUnreadReport.rewardsGranted.credits}, +${latestUnreadReport.rewardsGranted.xp} XP)`
                      : latestUnreadReport.outcome === 'failed'
                        ? 'Equipe falhou na contenção — verifique ferimentos e satisfação no elenco.'
                        : 'Prazo expirado antes da conclusão.'}
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleOpenReports(latestUnreadReport.id)}
                    >
                      Ver Relatório
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => markReportsRead(latestUnreadReport.id)}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )}

              {shiftFinished && (
                <div className="banner banner-emerald" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <div>
                      <strong>🌅 Turno {String(state.shiftNumber).padStart(2, '0')} Concluído!</strong>{' '}
                      Todas as {state.shiftTotalCalls} ocorrências do turno foram encerradas ({state.defeatedBossIds.length}/{campaignBosses.length} Chefões neutralizados).
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => handleEnterIntermission('social')}
                    >
                      🏛 Encerrar Turno {String(state.shiftNumber).padStart(2, '0')} → Base VICA →
                    </button>
                  </div>
                  {dayForeshadowClues.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {dayForeshadowClues.map((clue) => (
                        <div
                          key={clue.code}
                          style={{
                            fontSize: '0.78rem',
                            padding: '6px 9px',
                            borderRadius: 6,
                            background: 'rgba(250, 204, 21, 0.14)',
                            border: '1px solid rgba(250, 204, 21, 0.45)',
                            color: '#fef9c3',
                          }}
                        >
                          <strong>[{clue.code} — {clue.title}]</strong> {clue.note}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {shiftTab === 'history' ? (
                <TextHistoryPanel
                  shiftHistoryLog={state.shiftHistoryLog ?? []}
                  battleLogHistory={state.battleLogHistory ?? []}
                  currentShiftNumber={state.shiftNumber}
                />
              ) : shiftTab === 'roster' ? (
                <RosterPanel
                  agents={activeShiftAgents}
                  calls={state.calls}
                  selectedCall={selectedCall}
                  assignments={assignments}
                  dispatches={state.dispatches}
                  clockMs={state.clockMs}
                  onToggleAgentSelection={handleToggleAgentSelection}
                />
              ) : (
                <>
                  <main className={`ops-grid shift-view-${shiftTab}`}>
                    <section className="panel ops-col-map" aria-label="Mapa Tático e Fila de Ocorrências">
                      <div className="panel-header">
                        <h2 className="panel-title">
                          Radar Setorial — Turno {String(state.shiftNumber).padStart(2, '0')} (
                          {state.spawnedCallIds.length}/{state.shiftTotalCalls} ocorrências)
                        </h2>
                        <span className="mono text-muted" style={{ fontSize: '0.75rem' }}>
                          {state.calls.filter((c) => c.status === 'open').length} aberta(s) •{' '}
                          {
                            state.calls.filter(
                              (c) =>
                                c.status === 'traveling' ||
                                c.status === 'working' ||
                                c.status === 'awaiting_complication',
                            ).length
                          }{' '}
                          em campo
                        </span>
                      </div>

                      <TacticalMap
                        agents={activeShiftAgents}
                        calls={state.calls}
                        dispatches={state.dispatches}
                        selectedCallId={selectedCallId}
                        clockMs={state.clockMs}
                        onSelectCall={(cid) => {
                          handleSelectCall(cid);
                        }}
                      />

                      {/* Rádio de Campo em Tempo Real durante o Turno (sem falas pré-programadas fixas!) */}
                      <FieldRadioPanel
                        activeAgents={activeShiftAgents}
                        entries={state.shiftChatter}
                        onSendMessage={sendRadioMessage}
                        onOpenFullHistory={() => setShiftTab('history')}
                      />

                      <CallList
                        calls={state.calls}
                        dispatches={state.dispatches}
                        selectedCallId={selectedCallId}
                        clockMs={state.clockMs}
                        onSelectCall={handleSelectCall}
                      />
                    </section>

                    <div className="ops-col-dispatch">
                      <DispatchPanel
                        call={selectedCall}
                        agents={state.agents}
                        dispatches={state.dispatches}
                        facilities={state.facilities}
                        pairAffinities={state.pairAffinities}
                        social={state.social}
                        deployedHeroIdsThisShift={state.deployedHeroIdsThisShift}
                        activeShiftHeroIds={state.activeShiftHeroIds}
                        assignments={assignments}
                        clockMs={state.clockMs}
                        onChangeAssignments={setAssignments}
                        onConfirmDispatch={handleConfirmDispatch}
                        onOpenComplication={(id) => setOpenComplicationCallId(id)}
                        onReinforceSofiaPortal={(id) => reinforceWithSofiaPortal(id)}
                        onSetWildcardCopyTarget={setWildcardCopyTarget}
                        onBackToMap={() => setShiftTab('ops')}
                      />
                    </div>
                  </main>

                  <div className="desktop-roster-dock">
                    <RosterPanel
                      agents={activeShiftAgents}
                      calls={state.calls}
                      selectedCall={selectedCall}
                      assignments={assignments}
                      dispatches={state.dispatches}
                      clockMs={state.clockMs}
                      onToggleAgentSelection={handleToggleAgentSelection}
                    />
                  </div>
                </>
              )}
            </>
          )}

          {!state.briefingSeen && (
            <TutorialModal
              mode="shift"
              isFirstTime
              shiftNumber={state.shiftNumber}
              allowModeSwitch={false}
              onClose={dismissBriefing}
            />
          )}

          {state.briefingSeen &&
            state.dayPhase === 'intermission' &&
            !state.intermissionTutorialSeen && (
              <TutorialModal
                mode="intermission"
                isFirstTime
                shiftNumber={state.shiftNumber}
                allowModeSwitch={false}
                onJumpToIntermissionTab={(tab) => setIntermissionTab(tab)}
                onClose={dismissIntermissionTutorial}
              />
            )}

          {manualTutorialMode && state.briefingSeen && (
            <TutorialModal
              mode={manualTutorialMode}
              isFirstTime={false}
              shiftNumber={state.shiftNumber}
              allowModeSwitch
              onJumpToIntermissionTab={
                state.dayPhase === 'intermission' ? (tab) => setIntermissionTab(tab) : undefined
              }
              onClose={() => setManualTutorialMode(null)}
            />
          )}

          {showAffinityModal && (
            <AffinityModal
              agents={state.agents}
              pairAffinities={state.pairAffinities}
              social={state.social}
              onSetPairRelationship={setPairRelationship}
              onInjectPairTestDialogue={injectPairTestDialogue}
              onClose={() => setShowAffinityModal(false)}
            />
          )}

          {complicationCallForModal && complicationDispatchForModal && (
            <ComplicationModal
              call={complicationCallForModal}
              dispatch={complicationDispatchForModal}
              onChooseOption={(callId, optId) => {
                chooseComplicationOption(callId, optId);
                setOpenComplicationCallId(null);
              }}
            />
          )}

          {showReportsModal && (
            <MissionReportModal
              reports={state.reports}
              activeReportId={activeReportId}
              onSelectReport={setActiveReportId}
              onClose={() => setShowReportsModal(false)}
            />
          )}

          {/* GAME OVER exclusivo da Campanha Aleatória Infinita ao perder para um Chefão */}
          {state.isGameOver && (
            <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="gameover-title">
              <div className="modal-card" style={{ maxWidth: 540, borderColor: 'var(--accent-rose)', textAlign: 'center' }}>
                <span className="badge badge-rose" style={{ alignSelf: 'center' }}>
                  ☠ FIM DE JOGO — CAMPANHA ALEATÓRIA INFINITA
                </span>
                <h2 id="gameover-title" className="modal-title" style={{ fontSize: '1.5rem', color: '#fda4af' }}>
                  GAME OVER
                </h2>
                <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {state.gameOverReason ??
                    'Seu esquadrão foi derrotado em combate contra um Chefão na Campanha Aleatória.'}
                </p>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
                  <span className="badge badge-cyan">Turnos Sobrevividos: {state.shiftNumber}</span>
                  <span className="badge badge-amber">Chefões Derrotados: {state.defeatedBossIds.length}</span>
                  <span className="badge badge-emerald">Missões Resolvidas: {state.statsSummary.resolved}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setShowCampaignSelector(true);
                    }}
                  >
                    ✦ Iniciar Nova Campanha
                  </button>
                  <button type="button" className="btn" onClick={handleReturnToMenu}>
                    ☰ Voltar ao Menu Principal
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {showShiftRosterModal && (
        <ShiftRosterSelectorModal
          state={state}
          targetShiftNumber={state.shiftNumber + 1}
          onConfirm={(selectedIds) => {
            setShowShiftRosterModal(false);
            setIntermissionTab('social');
            setShiftTab('ops');
            startNextShift(selectedIds);
          }}
          onCancel={() => setShowShiftRosterModal(false)}
        />
      )}

      {showCampaignSelector && (
        <CampaignSelectorModal
          hasExistingSave={hasSavedCampaign}
          onConfirmStart={handleStartNewGame}
          onClose={() => {
            setTargetNewGameSlot(undefined);
            setShowCampaignSelector(false);
          }}
        />
      )}

      {showSettingsModal && (
        <SaveSettingsModal
          state={state}
          hasSavedCampaign={hasSavedCampaign}
          activeSlotId={activeSlotId}
          saveSlots={saveSlots}
          inGame={screen === 'game'}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onManualSave={manualSave}
          onSaveToSlot={saveToSlot}
          onLoadSlot={loadSlot}
          onDeleteSlot={deleteSavedCampaign}
          onExportSave={exportSave}
          onImportSave={importSave}
          onToggleRngAssistance={toggleRngAssistance}
          onApplySecretCode={applySecretCode}
          onOpenRelationshipEditor={() => setShowAffinityModal(true)}
          onClose={() => setShowSettingsModal(false)}
        />
      )}
    </>
  );
}
