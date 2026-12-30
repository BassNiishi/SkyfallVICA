import { useState } from 'react';
import { type BossDefinition } from '../data/bosses';
import { getHeroDialogue, type DialogueReactionTone } from '../data/dialogues';
import { VICA_FACILITIES } from '../data/facilities';
import { getHeroSocialProfile } from '../data/socialProfiles';
import { getExclusivePartnerId } from '../game/systems/RomanceService';
import {
  buildScaledBossRecruitProfile,
  calculateHeroOvr,
  getHeroRarity,
  type HeroRaritySpec,
} from '../data/heroes';
import { getInjuryAdjustedStats } from '../game/calculations/AgentStatsService';
import { GAME_CONFIG } from '../game/config/gameConfig';
import {
  ALL_STAT_KEYS,
  STAT_LABELS,
  STAT_SHORT_LABELS,
  type AgentState,
  type CampaignState,
  type FacilityId,
  type HeroFaction,
  type MissionReport,
  type StatKey,
} from '../game/models/types';
import type { BossBattleResult } from '../game/systems/BossBattleEngine';
import {
  canUpgradeFacility,
  computeFacilityBonuses,
  getFacilityUpgradeLockReason,
  getNextFacilityUpgrade,
  isFacilityUnlockedForShift,
} from '../game/systems/FacilityService';
import {
  getBossUnlockStatus,
  getCampaignBosses,
  getCampaignRecruitableHeroes,
  getHeroRecruitmentLockReason,
  getRandomRecruitCost,
  getRandomRecruitOdds,
} from '../game/systems/CampaignEngine';
import { canUseFreeMedbayHeal } from '../game/systems/InjuryService';
import { getXpNeededForLevel } from '../game/systems/ProgressionService';
import { getLoyaltyTier, LOYALTY_LABELS } from '../game/systems/SatisfactionService';
import { AerovaneSkyfallScreen } from './AerovaneSkyfallScreen';
import { HeroAvatarPlaceholder } from './HeroAvatarPlaceholder';
import { TextHistoryPanel } from './TextHistoryPanel';

export type IntermissionTab = 'social' | 'dossier' | 'facilities' | 'recruit' | 'history' | 'skyfall';

interface IntermissionHubProps {
  state: CampaignState;
  activeTab: IntermissionTab;
  onChangeTab: (tab: IntermissionTab) => void;
  onSpendStatPoint: (agentId: string, statKey: StatKey) => void;
  onTrainStatLab: (agentId: string) => void;
  onHealAgent: (agentId: string) => void;
  onTalkToHero: (
    agentId: string,
    optionId: string,
  ) => {
    ok: boolean;
    responseText?: string;
    reactionTone?: DialogueReactionTone;
    romanceNotice?: string;
    error?: string;
  };
  onResolveSocialScene: (sceneId: string, optionId: string) => { ok: boolean; error?: string };
  onAdvanceSocialScene?: (sceneId: string) => boolean;
  onUpgradeFacility: (facilityId: FacilityId) => void;
  onRecruitHero: (heroId: string) => void;
  onRecruitRandomHero: () => {
    ok: boolean;
    agent?: AgentState;
    rarity?: HeroRaritySpec;
    error?: string;
  };
  onGiveBloodToVlad: (agentId: string) => void;
  onSetWildcardCopyTarget?: (targetHeroId: string | null) => void;
  onCompleteBossBattle: (boss: BossDefinition, result: BossBattleResult) => MissionReport;
  onOpenAffinity: () => void;
  onStartNextDay: () => void;
}

export function IntermissionHub({
  state,
  activeTab,
  onChangeTab,
  onSpendStatPoint,
  onTrainStatLab,
  onHealAgent,
  onTalkToHero,
  onResolveSocialScene,
  onAdvanceSocialScene,
  onUpgradeFacility,
  onRecruitHero,
  onRecruitRandomHero,
  onGiveBloodToVlad,
  onSetWildcardCopyTarget,
  onCompleteBossBattle,
  onOpenAffinity,
  onStartNextDay,
}: IntermissionHubProps) {
  const [selectedHeroId, setSelectedHeroId] = useState<string>(state.agents[0]?.id ?? 'agent_eddie');
  const [recruitFaction, setRecruitFaction] = useState<HeroFaction | 'all'>('all');
  const [lastRandomPull, setLastRandomPull] = useState<{
    agent: AgentState;
    rarity: HeroRaritySpec;
  } | null>(null);
  const [lastDialogueReply, setLastDialogueReply] = useState<{
    agentId: string;
    codename: string;
    text: string;
    reactionTone?: DialogueReactionTone;
    romanceNotice?: string;
  } | null>(null);

  const selectedHero =
    state.agents.find((a) => a.id === selectedHeroId) ?? state.agents[0] ?? null;

  const recruitablePool = getCampaignRecruitableHeroes(state);
  const filteredRecruits =
    state.campaignMode === 'custom' && recruitFaction !== 'all'
      ? recruitablePool.filter((h) => h.faction === recruitFaction)
      : recruitablePool;
  const randomRecruitCost = getRandomRecruitCost(state);
  const randomRecruitOdds = getRandomRecruitOdds(state);
  const totalUnspentPoints = state.agents.reduce((acc, a) => acc + a.unspentStatPoints, 0);
  const injuredCount = state.agents.filter((a) => a.injuryLevel === 1).length;
  const downedCount = state.agents.filter(
    (a) => a.injuryLevel >= 2 || a.availabilityStatus === 'downed',
  ).length;
  const totalFacilityLevels = Object.values(state.facilities).reduce<number>((a, b) => a + b, 0);
  const facBonuses = computeFacilityBonuses(state.facilities);
  const intelLevel = facBonuses.recruitmentIntelLevel;
  const maxIntermissionChats =
    GAME_CONFIG.intermission.chatsPerIntermission + facBonuses.extraIntermissionChats;
  const pendingSocialScenes = (state.social?.breakScenes ?? []).filter((s) => !s.resolved).length;
  const campaignBosses = getCampaignBosses(state);
  const activeUnlockedBoss = campaignBosses.find((b) => {
    const st = getBossUnlockStatus(state, b);
    return st.unlocked && !st.defeated;
  });
  const anyBossUnlocked = campaignBosses.some((b) => getBossUnlockStatus(state, b).unlocked);
  const firstBossShift = campaignBosses[0]?.unlockAtShift ?? 3;

  const handleChooseDialogue = (agentId: string, codename: string, optionId: string) => {
    const res = onTalkToHero(agentId, optionId);
    if (res.ok && res.responseText) {
      setLastDialogueReply({
        agentId,
        codename,
        text: res.responseText,
        reactionTone: res.reactionTone,
        romanceNotice: res.romanceNotice,
      });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Faixa superior do Entre Turnos */}
      <section className="panel" style={{ gap: 12 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-emerald">🏛 Entre Turnos — Base VICA</span>
              <span className="badge badge-cyan">Fim do Turno {String(state.shiftNumber).padStart(2, '0')}</span>
              <span className="badge badge-amber">
                💬 Conversas: {state.intermissionChatsRemaining}/{maxIntermissionChats}
              </span>
              {(state.statLabTrainingsRemaining ?? 0) > 0 && (
                <span className="badge badge-violet">
                  🧬 Lab Atributos: {state.statLabTrainingsRemaining} treino(s)
                </span>
              )}
              {totalUnspentPoints > 0 && (
                <span className="badge badge-amber">★ {totalUnspentPoints} Ponto(s) de Atributo</span>
              )}
            </div>
            <h2 className="panel-title" style={{ marginTop: 6, fontSize: '1.15rem' }}>
              Intervalo na Base VICA — Prepare sua Equipe para o Turno{' '}
              {String(state.shiftNumber + 1).padStart(2, '0')}
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Acompanhe o Break Social vivo da equipe, converse com heróis, distribua pontos de
              atributo, aprimore instalações (Nv.1–5), contrate reforços e viaje na{' '}
              <strong>Aeronave Skyfall</strong>.
            </p>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: '12px 20px', fontSize: '0.92rem' }}
            onClick={onStartNextDay}
          >
            ▶ ESCALAR & INICIAR TURNO {String(state.shiftNumber + 1).padStart(2, '0')} →
          </button>
        </div>

        {/* Abas do Entre Turnos */}
        <nav className="main-tabs-bar" aria-label="Atividades entre turnos na Base VICA">
          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'social' ? 'btn-active' : ''}`}
            onClick={() => onChangeTab('social')}
          >
            💬 Convivência ({(state.social?.breakScenes ?? []).length})
            {pendingSocialScenes > 0 && <span className="badge badge-amber">{pendingSocialScenes}</span>}
          </button>

          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'dossier' ? 'btn-active' : ''}`}
            onClick={() => onChangeTab('dossier')}
          >
            📋 Fichas & Relações ({state.agents.length})
            {downedCount > 0 && <span className="badge badge-rose">☠ {downedCount}</span>}
            {injuredCount > 0 && <span className="badge badge-amber">🩹 {injuredCount}</span>}
            {totalUnspentPoints > 0 && <span className="badge badge-amber">+{totalUnspentPoints}</span>}
          </button>

          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'facilities' ? 'btn-active' : ''}`}
            onClick={() => onChangeTab('facilities')}
          >
            🏗 Instalações ({totalFacilityLevels}/{VICA_FACILITIES.length * 5})
          </button>

          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'recruit' ? 'btn-active' : ''}`}
            onClick={() => onChangeTab('recruit')}
          >
            🧬 Contratar ({recruitablePool.length})
          </button>

          <button
            type="button"
            className={`btn btn-sm ${activeTab === 'history' ? 'btn-active' : ''}`}
            onClick={() => onChangeTab('history')}
          >
            📜 Histórico ({(state.shiftHistoryLog?.length ?? 0) + (state.battleLogHistory?.length ?? 0)})
          </button>

          <button
            type="button"
            className={`btn btn-sm ${
              activeTab === 'skyfall' ? 'btn-amber' : anyBossUnlocked ? 'btn-primary' : ''
            }`}
            onClick={() => onChangeTab('skyfall')}
          >
            {anyBossUnlocked
              ? `✈ Aeronave Skyfall (${state.defeatedBossIds.length}/${campaignBosses.length})`
              : `🔒 Aeronave Skyfall (Turno ${state.shiftNumber}/${firstBossShift})`}
            {activeUnlockedBoss && <span className="badge badge-amber">{activeUnlockedBoss.name}</span>}
          </button>

          <button type="button" className="btn btn-sm btn-amber" onClick={onOpenAffinity}>
            {state.social?.relationshipEditorUnlocked
              ? '💘 Selecionar Relacionamento & Sinergias'
              : '★ Afinidade & Combos'}
          </button>
        </nav>
      </section>

      {/* ABA 0: CONVIVÊNCIA / BREAK SOCIAL (INTELIGÊNCIA SOCIAL) */}
      {activeTab === 'social' && (
        <div className="ops-grid">
          <section className="panel">
            <div className="panel-header">
              <div>
                <h3 className="panel-title">💬 Break Social — Vida na Base VICA</h3>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  Interações espontâneas entre heróis, questionamentos de escala e mediação de
                  conflitos. Cada personagem interpreta sua escolha conforme a própria personalidade!
                </span>
              </div>
              <span className="badge badge-cyan">
                Turno {String(state.shiftNumber).padStart(2, '0')}
              </span>
            </div>

            {(state.social?.breakScenes ?? []).length === 0 ? (
              <div style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
                A base está em silêncio tranquilo neste intervalo. Aproveite para conversar
                individualmente nas Fichas ou ajustar suas instalações!
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {(state.social?.breakScenes ?? []).map((scene) => (
                  <article
                    key={scene.id}
                    style={{
                      background: 'var(--bg-card)',
                      border: `1px solid ${scene.resolved ? 'var(--border-subtle)' : 'rgba(34, 211, 238, 0.45)'}`,
                      borderRadius: 10,
                      padding: 13,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                      <div>
                        <span className="badge badge-violet">{scene.contextTag}</span>
                        <h4 style={{ margin: '5px 0 0', fontSize: '0.95rem' }}>{scene.title}</h4>
                      </div>
                      <span className={`badge ${scene.resolved ? 'badge-emerald' : 'badge-amber'}`}>
                        {scene.resolved ? '✓ Concluída' : 'Aguardando Intervenção'}
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {scene.lines.map((line, i) => (
                        <div
                          key={i}
                          style={{
                            background: 'rgba(7, 11, 18, 0.55)',
                            borderLeft: `3px solid ${line.accentColor ?? 'var(--accent-cyan)'}`,
                            borderRadius: '0 8px 8px 0',
                            padding: '8px 10px',
                            fontSize: '0.82rem',
                            lineHeight: 1.45,
                          }}
                        >
                          <strong style={{ color: line.accentColor ?? 'var(--accent-cyan)' }}>
                            {line.speakerName}:
                          </strong>{' '}
                          {line.text}
                        </div>
                      ))}
                    </div>

                    {!scene.resolved ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {scene.conversationState &&
                          scene.conversationState.turns.length < 6 &&
                          onAdvanceSocialScene && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                                💬 Conversa em andamento ({scene.conversationState.turns.length} falas
                                {scene.conversationState.topicShifts > 0
                                  ? ` • ${scene.conversationState.topicShifts} mudança(s) de assunto`
                                  : ''}
                                )
                              </span>
                              <button
                                type="button"
                                className="btn btn-sm btn-emerald"
                                onClick={() => onAdvanceSocialScene(scene.id)}
                              >
                                👂 Continuar ouvindo
                              </button>
                            </div>
                          )}
                        <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                          Como o Operador reage? (Você também pode apenas observar sem interferir!)
                        </span>
                        {scene.options.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            className="option-btn"
                            onClick={() => onResolveSocialScene(scene.id, opt.id)}
                          >
                            <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{opt.label}</span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {(scene.resolutionLines ?? []).map((rl, idx) => (
                          <div
                            key={idx}
                            className="ability-mini"
                            style={{ borderLeftColor: rl.accentColor ?? 'var(--accent-emerald)' }}
                          >
                            <strong style={{ color: rl.accentColor ?? 'var(--accent-emerald)' }}>
                              {rl.speakerName}:
                            </strong>{' '}
                            {rl.text}
                          </div>
                        ))}
                        {scene.outcomeSummary && (
                          <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-emerald)' }}>
                            ✦ {scene.outcomeSummary}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Memórias Persistentes da Campanha */}
          <aside className="panel">
            <div className="panel-header">
              <h3 className="panel-title">🧠 Memória Narrativa da Equipe</h3>
              <span className="badge badge-muted">
                {(state.social?.memories ?? []).length} registro(s)
              </span>
            </div>
            {(state.social?.memories ?? []).length === 0 ? (
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Acontecimentos marcantes de missões, escalas, discussões e Boss Fights ficam
                gravados na memória individual e coletiva dos heróis e vilões.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, maxHeight: '60vh', overflowY: 'auto' }}>
                {(state.social?.memories ?? []).slice(0, 20).map((mem) => (
                  <div
                    key={mem.id}
                    className="ability-mini"
                    style={{
                      borderLeftColor:
                        mem.importance === 'landmark'
                          ? 'var(--accent-amber)'
                          : mem.emotionalImpact < 0
                            ? 'var(--accent-rose)'
                            : 'var(--accent-emerald)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginBottom: 2 }}>
                      <strong style={{ fontSize: '0.72rem' }}>
                        Turno {String(mem.shiftNumber).padStart(2, '0')} •{' '}
                        {mem.importance === 'landmark'
                          ? '★ MARCANTE'
                          : mem.importance === 'significant'
                            ? 'Significativo'
                            : 'Cotidiano'}
                      </strong>
                      <span className="mono text-muted" style={{ fontSize: '0.66rem' }}>
                        {mem.category}
                      </span>
                    </div>
                    <div>{mem.summary}</div>
                  </div>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* ABA 1: FICHAS DOS HERÓIS & CONVERSAS */}
      {activeTab === 'dossier' && selectedHero && (
        <div className="ops-grid">
          {/* Lista de Heróis à esquerda */}
          <section className="panel">
            <div className="panel-header">
              <h3 className="panel-title">Elenco da VICA — Selecione uma Ficha</h3>
              <span className="mono text-muted" style={{ fontSize: '0.75rem' }}>
                {state.agents.length} agente(s)
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
              {state.agents.map((ag) => {
                const isSelected = ag.id === selectedHero.id;
                const loyalty = getLoyaltyTier(ag.satisfaction);
                const chatted = state.chattedHeroIdsThisIntermission.includes(ag.id);
                const isDowned = ag.injuryLevel >= 2 || ag.availabilityStatus === 'downed';
                const isInjured = !isDowned && ag.injuryLevel === 1;

                return (
                  <button
                    key={ag.id}
                    type="button"
                    className={`call-card ${isSelected ? 'selected' : ''}`}
                    style={
                      !isSelected
                        ? isDowned
                          ? { borderColor: 'rgba(244, 63, 94, 0.6)', background: 'rgba(244, 63, 94, 0.08)' }
                          : isInjured
                            ? { borderColor: 'rgba(245, 158, 11, 0.55)', background: 'rgba(245, 158, 11, 0.06)' }
                            : undefined
                        : undefined
                    }
                    onClick={() => setSelectedHeroId(ag.id)}
                  >
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <HeroAvatarPlaceholder agent={ag} size={46} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{ag.name}</div>
                        <div
                          className="hero-codename"
                          style={{ color: ag.portraitPlaceholder.accentColor }}
                        >
                          "{ag.codename}" • Nv.{ag.level} • OVR {calculateHeroOvr(ag.stats)}
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                          {isDowned && (
                            <span className="badge badge-rose">☠ Incapacitado</span>
                          )}
                          {isInjured && (
                            <span className="badge badge-amber">🩹 Ferido (-1 stats)</span>
                          )}
                          <span
                            className={`badge ${
                              loyalty === 'loyal'
                                ? 'badge-emerald'
                                : loyalty === 'stable'
                                  ? 'badge-cyan'
                                  : loyalty === 'discontent'
                                    ? 'badge-amber'
                                    : 'badge-rose'
                            }`}
                          >
                            {LOYALTY_LABELS[loyalty]} {ag.satisfaction}%
                          </span>
                          {ag.unspentStatPoints > 0 && (
                            <span className="badge badge-amber">+{ag.unspentStatPoints} pt</span>
                          )}
                          {chatted && <span className="badge badge-muted">💬 Conversou</span>}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Ficha Detalhada + Conversa à direita */}
          <aside className="panel">
            {(() => {
              const effStats = getInjuryAdjustedStats(selectedHero);
              const xpNeeded = getXpNeededForLevel(selectedHero.level);
              const xpPct =
                selectedHero.level >= GAME_CONFIG.progression.maxLevel
                  ? 100
                  : Math.min(100, (selectedHero.experience / Math.max(1, xpNeeded)) * 100);
              const loyalty = getLoyaltyTier(selectedHero.satisfaction);
              const canFreeHeal = canUseFreeMedbayHeal(selectedHero, state.facilities);
              const alreadyChatted = state.chattedHeroIdsThisIntermission.includes(selectedHero.id);
              const dialogue = getHeroDialogue(
                selectedHero.id,
                selectedHero.codename,
                state.agents,
                state.shiftNumber,
                state.pairAffinities,
                {
                  trinityDeceased: state.trinityDeceased,
                  generalDeparted: (state.departedHeroIds ?? []).includes('agent_trevor'),
                  recentReports: state.reports,
                  social: state.social,
                },
              );
              const heroEmo = state.social?.emotions?.[selectedHero.id];
              const heroOpRel = state.social?.operatorRelations?.[selectedHero.id];
              const canUseStatLab =
                (state.statLabTrainingsRemaining ?? 0) > 0 &&
                !selectedHero.randomStatOnLevelUp &&
                !(state.statLabTrainedHeroIds ?? []).includes(selectedHero.id);

              return (
                <>
                  <div className="panel-header">
                    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                      <HeroAvatarPlaceholder agent={selectedHero} size={62} showPlaceholderTag />
                      <div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          FICHA OFICIAL VICA • {selectedHero.portraitPlaceholder.code}
                        </div>
                        <h3 className="panel-title" style={{ fontSize: '1.1rem', marginTop: 2 }}>
                          {selectedHero.name}{' '}
                          <span style={{ color: selectedHero.portraitPlaceholder.accentColor }}>
                            "{selectedHero.codename}"
                          </span>
                        </h3>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 2 }}>
                          <span>
                            {selectedHero.title} • Nível {selectedHero.level} •{' '}
                            <strong>OVR {calculateHeroOvr(selectedHero.stats)}</strong>
                          </span>
                          {(selectedHero.injuryLevel >= 2 || selectedHero.availabilityStatus === 'downed') && (
                            <span className="badge badge-rose">☠ INCAPACITADO</span>
                          )}
                          {selectedHero.injuryLevel === 1 && selectedHero.availabilityStatus !== 'downed' && (
                            <span className="badge badge-amber">🩹 FERIDO (-1 stats)</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {selectedHero.injuryLevel > 0 && canFreeHeal && (
                      <button
                        type="button"
                        className="btn btn-sm btn-emerald"
                        onClick={() => onHealAgent(selectedHero.id)}
                      >
                        ✚ Curar na Ala Médica (Grátis)
                      </button>
                    )}
                  </div>

                  {(selectedHero.injuryLevel >= 2 || selectedHero.availabilityStatus === 'downed') && (
                    <div
                      className="banner banner-warning"
                      style={{
                        borderColor: 'rgba(244, 63, 94, 0.6)',
                        background: 'rgba(244, 63, 94, 0.12)',
                        color: '#fecdd3',
                      }}
                    >
                      <span>
                        <strong>☠ Agente Incapacitado:</strong> {selectedHero.codename} está fora
                        de combate e não pode ser escalado até se recuperar (ou ser tratado na Ala
                        Médica Automatizada).
                      </span>
                    </div>
                  )}

                  {selectedHero.injuryLevel === 1 && selectedHero.availabilityStatus !== 'downed' && (
                    <div className="banner banner-warning">
                      <span>
                        <strong>🩹 Agente Ferido:</strong> {selectedHero.codename} sofre{' '}
                        <strong>-1 em todos os atributos</strong> em campo. Cure na Ala Médica ou
                        poupe este herói para evitar que fique incapacitado.
                      </span>
                    </div>
                  )}

                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                    {selectedHero.description}
                  </p>

                  {selectedHero.portraitPath && (
                    <div
                      className="hero-full-art-box"
                      style={{
                        borderColor: `${selectedHero.portraitPlaceholder.accentColor}88`,
                        background: `radial-gradient(circle at 50% 34%, ${selectedHero.portraitPlaceholder.accentColor}38 0%, ${selectedHero.portraitPlaceholder.secondaryColor}44 45%, #060913 88%)`,
                        boxShadow: `inset 0 0 26px ${selectedHero.portraitPlaceholder.accentColor}26`,
                      }}
                    >
                      <img
                        src={selectedHero.portraitPath}
                        alt={`Arte completa de ${selectedHero.name} (${selectedHero.codename})`}
                        loading="lazy"
                        style={{
                          filter: `drop-shadow(0 0 10px ${selectedHero.portraitPlaceholder.accentColor}77)`,
                        }}
                      />
                    </div>
                  )}

                  {selectedHero.startsDrunk && (
                    <div
                      className="mimic-box"
                      style={{
                        borderColor: 'rgba(192, 132, 252, 0.5)',
                        background: 'rgba(192, 132, 252, 0.1)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ color: '#e9d5ff' }}>
                          {selectedHero.isSoberForShift
                            ? '🩸 Vladimpala SÓBRIO para o próximo turno!'
                            : '🍺 Estado Atual: Bêbado de Skol Beats (-6% chance)'}
                        </strong>
                        {!selectedHero.isSoberForShift ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => onGiveBloodToVlad(selectedHero.id)}
                          >
                            🩸 Dar Bolsa de Sangue (-8 Moral → Sóbrio!)
                          </button>
                        ) : (
                          <span className="badge badge-emerald">+3 CMB / +2 AGI / +2 CAR / +8%</span>
                        )}
                      </div>
                      <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                        Vladimpala detesta sangue (perde 8 de Satisfação), mas fica sóbrio durante
                        todo o próximo dia!
                      </span>
                    </div>
                  )}

                  {selectedHero.id === 'agent_wildcard' && (
                    <div
                      className="mimic-box"
                      style={{
                        borderColor: 'rgba(250, 204, 21, 0.5)',
                        background: 'rgba(250, 204, 21, 0.08)',
                      }}
                    >
                      <strong style={{ color: '#fde047' }}>
                        🧬 Cinto de Assinatura Curinga:{' '}
                        {selectedHero.wildcardCopiedFromCodename
                          ? `Copiando ${selectedHero.wildcardCopiedFromCodename}`
                          : 'Aguardando missão com aliado (Nv.1+)'}
                      </strong>
                      {selectedHero.level >= 5 && onSetWildcardCopyTarget && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                          <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                            Cópia Perfeita (Nv.5 — vale em missões e Boss Fights, incluindo heróis da reserva):
                          </span>
                          <select
                            className="dispatch-slot-select"
                            value={selectedHero.wildcardPerfectCopyTargetId ?? ''}
                            onChange={(e) => onSetWildcardCopyTarget(e.target.value || null)}
                            aria-label="Alvo de Cópia Perfeita na ficha"
                          >
                            <option value="">Automático (Melhor encaixe)</option>
                            {state.agents
                              .filter((a) => a.id !== selectedHero.id && a.injuryLevel < 2)
                              .map((cand) => (
                                <option key={cand.id} value={cand.id}>
                                  {cand.codename} ({cand.name}) — CMB {cand.stats.combat} / VIG {cand.stats.vigor} / AGI {cand.stats.agility} / CAR {cand.stats.charisma} / INT {cand.stats.intellect}
                                </option>
                              ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  {selectedHero.randomStatOnLevelUp && (
                    <div className="ability-mini" style={{ borderLeftColor: '#84cc16' }}>
                      <strong>🎲 Progressão Caótica (Zumbi Específico):</strong> ao subir de nível
                      por XP, recebe automaticamente <strong>+1 em um atributo aleatório</strong> em
                      vez de distribuição manual!
                    </div>
                  )}

                  {/* XP & Satisfação */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div className="telemetry-pill">
                      <span className="telemetry-pill-label">Experiência (Nível {selectedHero.level})</span>
                      <span className="telemetry-pill-value" style={{ fontSize: '0.82rem' }}>
                        {selectedHero.level >= GAME_CONFIG.progression.maxLevel
                          ? 'NÍVEL MÁXIMO'
                          : `${selectedHero.experience} / ${xpNeeded} XP`}
                      </span>
                      <div className="progress-track" style={{ height: 5, marginTop: 4 }}>
                        <div
                          className="progress-fill"
                          style={{
                            width: `${xpPct}%`,
                            background: selectedHero.portraitPlaceholder.accentColor,
                          }}
                        />
                      </div>
                    </div>

                    <div className="telemetry-pill">
                      <span className="telemetry-pill-label">Satisfação & Lealdade</span>
                      <span className="telemetry-pill-value" style={{ fontSize: '0.82rem' }}>
                        {LOYALTY_LABELS[loyalty]} ({selectedHero.satisfaction}%)
                      </span>
                      <div className="progress-track" style={{ height: 5, marginTop: 4 }}>
                        <div
                          className="progress-fill"
                          style={{
                            width: `${selectedHero.satisfaction}%`,
                            background:
                              loyalty === 'loyal'
                                ? 'var(--accent-emerald)'
                                : loyalty === 'stable'
                                  ? 'var(--accent-cyan)'
                                  : loyalty === 'discontent'
                                    ? 'var(--accent-amber)'
                                    : 'var(--accent-rose)',
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Atributos + Distribuição de Pontos + Laboratório de Aprimoramento */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                      <strong style={{ fontSize: '0.78rem' }}>ATRIBUTOS DO HERÓI (CAP: {GAME_CONFIG.stats.max})</strong>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        {canUseStatLab && (
                          <button
                            type="button"
                            className="btn btn-sm btn-amber"
                            onClick={() => onTrainStatLab(selectedHero.id)}
                          >
                            🧬 Lab: +1 Ponto ({state.statLabTrainingsRemaining})
                          </button>
                        )}
                        {selectedHero.unspentStatPoints > 0 && (
                          <span className="badge badge-amber">
                            ★ {selectedHero.unspentStatPoints} Ponto(s) — clique +1
                          </span>
                        )}
                      </div>
                    </div>
                    {heroEmo && heroOpRel && (
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 6,
                          fontSize: '0.7rem',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <span className="badge badge-muted">Humor: {heroEmo.mood}</span>
                        <span className="badge badge-cyan">
                          Confiança no Operador: {heroOpRel.leadershipTrust}%
                        </span>
                        <span className="badge badge-violet">
                          Respeito: {heroOpRel.professionalRespect}%
                        </span>
                        {heroOpRel.frustration >= 35 && (
                          <span className="badge badge-rose">
                            Frustração: {heroOpRel.frustration}%
                          </span>
                        )}
                      </div>
                    )}
                    <div className="hero-stats-grid">
                      {ALL_STAT_KEYS.map((key) => {
                        const baseVal = selectedHero.stats[key];
                        const effVal = effStats[key];
                        const canUp =
                          selectedHero.unspentStatPoints > 0 && baseVal < GAME_CONFIG.stats.max;
                        return (
                          <div key={key} className="stat-chip" style={{ padding: '7px 4px' }}>
                            <span className="stat-chip-label">{STAT_LABELS[key]}</span>
                            <span className="stat-chip-val" style={{ fontSize: '1rem' }}>
                              {effVal}
                            </span>
                            {canUp && (
                              <button
                                type="button"
                                className="btn btn-sm btn-emerald"
                                style={{ padding: '1px 7px', fontSize: '0.7rem', marginTop: 3 }}
                                onClick={() => onSpendStatPoint(selectedHero.id, key)}
                                aria-label={`Aumentar ${key} de ${selectedHero.codename}`}
                              >
                                +1
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Habilidades */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <strong style={{ fontSize: '0.78rem' }}>HABILIDADES (MODO DISPATCH & AUTOBATALHA)</strong>
                    {selectedHero.abilities.map((ab) => {
                      const unlocked = selectedHero.level >= ab.unlockLevel;
                      return (
                        <div
                          key={ab.id}
                          className="ability-mini"
                          style={{
                            borderLeftColor: unlocked
                              ? selectedHero.portraitPlaceholder.accentColor
                              : 'var(--border-subtle)',
                            opacity: unlocked ? 1 : 0.55,
                          }}
                        >
                          <strong>
                            {unlocked ? '✓ ' : `🔒 [Desbloqueia Nv.${ab.unlockLevel}] `}
                            {ab.name}:
                          </strong>{' '}
                          {ab.description}
                        </div>
                      );
                    })}
                  </div>

                  {/* Conversa Entre Turnos */}
                  <div className="divider" />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong
                        style={{
                          fontSize: '0.82rem',
                          color: selectedHero.portraitPlaceholder.accentColor,
                        }}
                      >
                        💬 Conversar com {selectedHero.codename}
                      </strong>
                      <span className="badge badge-muted">
                        Restantes: {state.intermissionChatsRemaining}
                      </span>
                    </div>

                    {lastDialogueReply && lastDialogueReply.agentId === selectedHero.id ? (
                      <div
                        className={`banner ${
                          lastDialogueReply.reactionTone === 'negative'
                            ? 'banner-warning'
                            : lastDialogueReply.reactionTone === 'neutral'
                              ? 'banner-info'
                              : 'banner-emerald'
                        }`}
                        style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 5 }}
                      >
                        <strong style={{ color: selectedHero.portraitPlaceholder.accentColor }}>
                          {lastDialogueReply.codename}:
                        </strong>
                        <span>"{lastDialogueReply.text}"</span>
                        {lastDialogueReply.romanceNotice && (
                          <span style={{ fontSize: '0.76rem', color: '#fda4af', fontWeight: 700 }}>
                            {lastDialogueReply.romanceNotice}
                          </span>
                        )}
                      </div>
                    ) : alreadyChatted ? (
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        Você já conversou com {selectedHero.codename} neste intervalo.
                      </div>
                    ) : state.intermissionChatsRemaining <= 0 ? (
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        Você já usou todas as conversas deste intervalo. Inicie o próximo turno para
                        conversar novamente depois do turno (ou construa o Gabinete de Relações)!
                      </div>
                    ) : (
                      <>
                        <div
                          style={{
                            background: 'rgba(7, 11, 18, 0.55)',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: 8,
                            padding: '9px 11px',
                            fontSize: '0.82rem',
                            fontStyle: 'italic',
                            color: 'var(--text-primary)',
                          }}
                        >
                          "{dialogue.greeting}"
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {dialogue.options.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              className="option-btn"
                              onClick={() =>
                                handleChooseDialogue(selectedHero.id, selectedHero.codename, opt.id)
                              }
                            >
                              <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>{opt.label}</span>
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </>
              );
            })()}
          </aside>
        </div>
      )}

      {/* ABA 2: INSTALAÇÕES DA BASE VICA */}
      {activeTab === 'facilities' && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">🏗 Instalações da Base VICA</h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Use a Verba das missões (${state.credits} disponíveis) para construir e melhorar a
                infraestrutura da VICA.
              </span>
            </div>
            <span className="badge badge-emerald">Verba: ${state.credits}</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 12 }}>
            {VICA_FACILITIES.map((fac) => {
              const currentLevel = state.facilities[fac.id] ?? 0;
              const nextSpec = getNextFacilityUpgrade(state.facilities, fac.id);
              const shiftUnlocked = isFacilityUnlockedForShift(fac.id, state.shiftNumber);
              const upgradeLockReason = getFacilityUpgradeLockReason(
                state.facilities,
                fac.id,
                state.shiftNumber,
                state,
              );
              const affordable = canUpgradeFacility(
                state.facilities,
                fac.id,
                state.credits,
                state.shiftNumber,
                state,
              );

              return (
                <article
                  key={fac.id}
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 10,
                    padding: 13,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    opacity: shiftUnlocked ? 1 : 0.72,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <div>
                      <strong style={{ fontSize: '0.94rem' }}>
                        {fac.icon} {fac.name}
                      </strong>
                      <div style={{ fontSize: '0.68rem', color: 'var(--accent-cyan)' }}>
                        Bônus Único: {fac.categoryLabel}
                      </div>
                    </div>
                    <span className={`badge ${currentLevel > 0 ? 'badge-emerald' : 'badge-muted'}`}>
                      Nv.{currentLevel} / 5
                    </span>
                  </div>

                  {upgradeLockReason && (
                    <div className="banner banner-warning" style={{ padding: '6px 9px', fontSize: '0.74rem' }}>
                      <span>🔒 {upgradeLockReason}</span>
                    </div>
                  )}

                  <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                    {fac.description}
                  </p>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {fac.levels.map((spec) => {
                      const unlocked = currentLevel >= spec.level;
                      const isNext = currentLevel + 1 === spec.level;
                      return (
                        <div
                          key={spec.level}
                          className="ability-mini"
                          style={{
                            borderLeftColor: unlocked
                              ? 'var(--accent-emerald)'
                              : isNext
                                ? 'var(--accent-cyan)'
                                : 'var(--border-subtle)',
                            opacity: unlocked || isNext ? 1 : 0.6,
                          }}
                        >
                          <strong>
                            {unlocked ? '✓ ' : isNext ? '→ ' : '🔒 '}Nv.{spec.level} (${spec.cost}):
                          </strong>{' '}
                          {spec.summary}
                        </div>
                      );
                    })}
                  </div>

                  <div style={{ marginTop: 'auto', paddingTop: 4 }}>
                    {nextSpec ? (
                      <button
                        type="button"
                        className={`btn btn-sm ${affordable ? 'btn-primary' : ''}`}
                        style={{ width: '100%' }}
                        disabled={!affordable}
                        onClick={() => onUpgradeFacility(fac.id)}
                      >
                        {upgradeLockReason
                          ? `🔒 Nv.${nextSpec.level} Bloqueado`
                          : `${currentLevel === 0 ? 'Construir' : 'Aprimorar para'} Nv.${nextSpec.level} ($${nextSpec.cost})`}
                      </button>
                    ) : (
                      <span className="badge badge-emerald" style={{ width: '100%', justifyContent: 'center', padding: 6 }}>
                        ★ Nível Máximo
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* ABA 3: CONTRATAR NOVOS HERÓIS (REGRAS EXCLUSIVAS POR CAMPANHA) */}
      {activeTab === 'recruit' && (
        <section className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                🧬 Recrutamento VICA — {state.campaignName} ({recruitablePool.length})
              </h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {state.campaignMode === 'skyfall'
                  ? 'Reforços exclusivos Skyfall: Hai (imediato), Ember (Turno 2), Vector Nv.6 (após Blaze — inicia como espião!), Shifter (após Marshall Rossi), Reaver e Yuriko (após seus chefões).'
                  : state.campaignMode === 'supernovas'
                    ? 'Reforços exclusivos Supernovas: Kael (Turno 2), Frostbite (após Irmãos Dinamite), Mist Shot e Zap (após Video Gamer).'
                    : state.campaignMode === 'os_piores'
                      ? 'Reforços exclusivos d’Os Piores: Gigante Cornélio e Espremedor (início), Remix (Turno 2), E.R.V.A.S. (Turno 4) e Foco Total (Turno 5).'
                      : state.campaignMode === 'random'
                        ? 'Recrutamento Aleatório por Raridade (baseado no OVR inicial de cada herói). Cada sorteio traz um reforço ainda não contratado!'
                        : 'No Modo Livre, contrate qualquer um dos heróis oficiais disponíveis na pool da VICA.'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className={`badge ${intelLevel > 0 ? 'badge-cyan' : 'badge-muted'}`}>
                🔍 Inteligência de Triagem: Nv.{intelLevel}/5
              </span>
              {intelLevel < 5 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onChangeTab('facilities')}
                >
                  🏗 Aprimorar Triagem
                </button>
              )}
              <span className="badge badge-emerald">Verba: ${state.credits}</span>
            </div>
          </div>

          {intelLevel < 5 && (
            <div className="banner banner-info" style={{ fontSize: '0.78rem' }}>
              <span>
                🔍 <strong>Dossiês Sigilosos (Triagem Nv.{intelLevel}/5):</strong>{' '}
                {intelLevel === 0
                  ? 'Os atributos, habilidades e perfil técnico dos candidatos estão ocultos. Construa o Setor de Inteligência & Triagem em Instalações para revelá-los!'
                  : intelLevel === 1
                    ? 'OVR, raridade e o maior atributo revelados. Aprimore para Nv.2 para ver todos os 5 atributos.'
                    : intelLevel === 2
                      ? 'Todos os 5 atributos revelados. Aprimore para Nv.3 para revelar habilidades iniciais (Nv.1/Nv.3).'
                      : intelLevel === 3
                        ? 'Habilidades iniciais reveladas. Aprimore para Nv.4 para ver todas as 4 habilidades.'
                        : 'Todas as habilidades reveladas. Aprimore para Nv.5 para o Dossiê Completo (psicologia, lealdade e alertas ocultos).'}
              </span>
            </div>
          )}

          {/* MODO ALEATÓRIO: Recrutamento Aleatório por Raridade (OVR) */}
          {state.campaignMode === 'random' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  padding: 16,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div>
                  <span className="badge badge-amber">🎲 Sorteio de Reforço VICA (Por OVR)</span>
                  <h4 style={{ margin: '6px 0 4px', fontSize: '1rem' }}>
                    Recrutar Herói Aleatório da Pool ({recruitablePool.length} restantes)
                  </h4>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    As chances de cada raridade são calculadas a partir do OVR inicial dos heróis.
                    Yatagarasu (+1 OVR) e Reaver (+2 OVR) escalam automaticamente com sua equipe!
                  </p>
                </div>

                <button
                  type="button"
                  className={`btn ${state.credits >= randomRecruitCost && recruitablePool.length > 0 ? 'btn-primary' : ''}`}
                  style={{ padding: '12px 20px', fontSize: '0.9rem' }}
                  disabled={state.credits < randomRecruitCost || recruitablePool.length === 0}
                  onClick={() => {
                    const res = onRecruitRandomHero();
                    if (res.ok && res.agent && res.rarity) {
                      setLastRandomPull({ agent: res.agent, rarity: res.rarity });
                    }
                  }}
                >
                  {recruitablePool.length === 0
                    ? '✓ Pool Completa!'
                    : `🎲 Sortear Herói ($${randomRecruitCost})`}
                </button>
              </div>

              {lastRandomPull && (
                <div
                  className="mimic-box"
                  style={{
                    borderColor: lastRandomPull.rarity.color,
                    background: 'rgba(15, 23, 42, 0.75)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <HeroAvatarPlaceholder agent={lastRandomPull.agent} size={56} />
                  <div style={{ flex: 1 }}>
                    <span className={`badge ${lastRandomPull.rarity.badgeClass}`}>
                      ★ NOVO REFORÇO • {lastRandomPull.rarity.label.toUpperCase()}
                    </span>
                    <div style={{ fontWeight: 700, fontSize: '1rem', marginTop: 4 }}>
                      {lastRandomPull.agent.name}{' '}
                      <span style={{ color: lastRandomPull.agent.portraitPlaceholder.accentColor }}>
                        ("{lastRandomPull.agent.codename}")
                      </span>{' '}
                      — OVR{' '}
                      {calculateHeroOvr(lastRandomPull.agent.stats)} • Nv.
                      {lastRandomPull.agent.level}
                    </div>
                    <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                      {ALL_STAT_KEYS.map(
                        (k) => `${STAT_SHORT_LABELS[k]} ${lastRandomPull.agent.stats[k]}`,
                      ).join(' • ')}
                    </div>
                  </div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
                {randomRecruitOdds.map((bucket) => (
                  <div
                    key={bucket.tier.id}
                    style={{
                      background: 'var(--bg-card)',
                      border: `1px solid ${bucket.tier.color}55`,
                      borderRadius: 10,
                      padding: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ color: bucket.tier.color }}>{bucket.tier.label}</strong>
                      <span className={`badge ${bucket.tier.badgeClass}`}>
                        {bucket.normalizedChancePct}%
                      </span>
                    </div>
                    <div className="mono text-muted" style={{ fontSize: '0.7rem' }}>
                      OVR inicial {bucket.tier.minOvr}–{bucket.tier.maxOvr === 99 ? '12+' : bucket.tier.maxOvr} •{' '}
                      {bucket.remainingHeroes.length} restante(s)
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      {bucket.remainingHeroes.length > 0
                        ? bucket.remainingHeroes
                            .map((h) =>
                              intelLevel >= 1
                                ? `${h.codename} (OVR ${calculateHeroOvr(h.baseStats)})`
                                : `${h.codename} (OVR ??)`,
                            )
                            .join(', ')
                        : 'Todos já contratados!'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* MODO LIVRE: filtro por facção */}
          {state.campaignMode === 'custom' && (
            <div className="tab-row">
              {(
                [
                  ['all', 'Todos'],
                  ['skyfall', 'Skyfall'],
                  ['supernovas', 'Supernovas'],
                  ['os_piores', 'Os Piores'],
                  ['extra', 'Outros Oficiais'],
                ] as const
              ).map(([fac, label]) => (
                <button
                  key={fac}
                  type="button"
                  className={`btn btn-sm ${recruitFaction === fac ? 'btn-active' : ''}`}
                  onClick={() => setRecruitFaction(fac)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {/* LOJA DIRETA (Skyfall / Supernovas / Os Piores / Livre) */}
          {state.campaignMode !== 'random' &&
            (filteredRecruits.length === 0 ? (
              <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
                Todos os reforços disponíveis desta campanha já fazem parte do seu elenco!
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 12 }}>
                {filteredRecruits.map((hero) => {
                  const cost = hero.recruitCost;
                  const lockReason = getHeroRecruitmentLockReason(state, hero);
                  const canHire = !lockReason && state.credits >= cost;
                  const scaledPreview = hero.scaleOvrBonusOverTeam
                    ? buildScaledBossRecruitProfile(hero, state.agents)
                    : null;
                  const previewStats = scaledPreview ? scaledPreview.stats : hero.baseStats;
                  const previewOvr = calculateHeroOvr(previewStats);
                  const rarity = getHeroRarity(hero);
                  const topStatKey = [...ALL_STAT_KEYS].sort(
                    (a, b) => previewStats[b] - previewStats[a],
                  )[0];
                  const socialProf = intelLevel >= 5 ? getHeroSocialProfile(hero.id) : null;
                  const initialSatEst =
                    hero.initialSatisfaction ??
                    (hero.unlockAfterBossId
                      ? GAME_CONFIG.satisfaction.initialExBoss
                      : hero.faction === 'os_piores'
                        ? GAME_CONFIG.satisfaction.initialOsPiores
                        : GAME_CONFIG.satisfaction.initialRecruit);
                  const hiddenAlerts: string[] = [];
                  if (hero.startsAsSpy) hiddenAlerts.push('⚠ Alerta Crítico: Suspeita de espionagem/sabotagem');
                  if (hero.refusesWomen) hiddenAlerts.push('⚠ Comportamento: Recusa atuar ou conversar com mulheres');
                  if (hero.startsDrunk) hiddenAlerts.push('🍺 Alerta: Alcoolismo severo (requer sangue para sobriedade)');
                  if (hero.randomStatOnLevelUp) hiddenAlerts.push('🎲 Mutação Caótica: Atributos sobem aleatoriamente');
                  if (getExclusivePartnerId(hero.id)) hiddenAlerts.push('🔒 Vínculo: Exclusividade romântica canônica');

                  const CAT_LABELS: Record<string, string> = {
                    disaster: 'Desastre',
                    crime: 'Crime',
                    terrorism: 'Terrorismo',
                    calamity: 'Calamidade',
                  };

                  return (
                    <article
                      key={hero.id}
                      style={{
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 10,
                        padding: 13,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        opacity: lockReason ? 0.72 : 1,
                      }}
                    >
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <HeroAvatarPlaceholder agent={hero} size={48} showPlaceholderTag />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: '0.94rem' }}>{hero.name}</div>
                          <div className="hero-codename" style={{ color: hero.portraitPlaceholder.accentColor }}>
                            "{hero.codename}" • {intelLevel >= 1 ? `OVR ${previewOvr}` : 'OVR ??'}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {hero.title} •{' '}
                            {intelLevel >= 1
                              ? scaledPreview
                                ? `Escala +${hero.scaleOvrBonusOverTeam} OVR acima do time (Nv.${scaledPreview.level})`
                                : `Entra no Nv.${hero.startingLevel ?? 0} • ${rarity.label}`
                              : 'Classificação & Nível: SIGILOSO'}
                          </div>
                        </div>
                        <span className={`badge ${lockReason ? 'badge-rose' : 'badge-amber'}`}>
                          {lockReason
                            ? hero.unlockAfterShift && state.shiftNumber < hero.unlockAfterShift
                              ? `🔒 Turno ${hero.unlockAfterShift}`
                              : '🔒 Boss'
                            : `$${cost}`}
                        </span>
                      </div>

                      {lockReason && (
                        <div className="banner banner-warning" style={{ padding: '6px 9px', fontSize: '0.74rem' }}>
                          <span>🔒 {lockReason}</span>
                        </div>
                      )}

                      <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                        {hero.description}
                      </p>

                      {/* Atributos: Sigilosos no Nv.0, só o maior no Nv.1, todos os 5 a partir do Nv.2 */}
                      <div className="hero-stats-grid">
                        {ALL_STAT_KEYS.map((key) => {
                          const revealed = intelLevel >= 2 || (intelLevel === 1 && key === topStatKey);
                          return (
                            <div
                              key={key}
                              className="stat-chip"
                              style={!revealed ? { opacity: 0.6 } : undefined}
                            >
                              <span className="stat-chip-label">{STAT_SHORT_LABELS[key]}</span>
                              <span
                                className="stat-chip-val"
                                style={!revealed ? { color: 'var(--text-muted)' } : undefined}
                              >
                                {revealed ? previewStats[key] : '?'}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Habilidades: ocultas em Nv.0-2, Nv.1+3 em Nv.3, todas as 4 em Nv.4+ */}
                      {intelLevel < 3 ? (
                        <div
                          className="ability-mini"
                          style={{ borderLeftColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                        >
                          <strong>🔒 Habilidades Classificadas:</strong>{' '}
                          {intelLevel === 0
                            ? 'Construa o Setor de Inteligência & Triagem (Nv.1–5) em Instalações para descriptografar atributos, habilidades e dossiê completo.'
                            : 'Aprimore o Setor de Inteligência & Triagem para Nv.3+ para revelar as habilidades deste candidato.'}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {hero.abilities.map((ab) => {
                            const abilityVisible = intelLevel >= 4 || ab.unlockLevel <= 3;
                            if (!abilityVisible) {
                              return (
                                <div
                                  key={ab.id}
                                  className="ability-mini"
                                  style={{ borderLeftColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                                >
                                  <strong>🔒 [Nv.{ab.unlockLevel}] CLASSIFICADO:</strong> Aprimore o
                                  Setor de Inteligência para Nv.4 para revelar.
                                </div>
                              );
                            }
                            return (
                              <div
                                key={ab.id}
                                className="ability-mini"
                                style={{
                                  borderLeftColor:
                                    scaledPreview && scaledPreview.level >= ab.unlockLevel
                                      ? hero.portraitPlaceholder.accentColor
                                      : 'var(--border-subtle)',
                                }}
                              >
                                <strong>
                                  {scaledPreview && scaledPreview.level >= ab.unlockLevel
                                    ? `[Nv.${ab.unlockLevel}] `
                                    : `🔒 [Nv.${ab.unlockLevel}] `}
                                  {ab.name}:
                                </strong>{' '}
                                {ab.description}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Dossiê Completo VICA (Nv.5 do Setor de Inteligência & Triagem) */}
                      {intelLevel >= 5 && socialProf && (
                        <div
                          className="ability-mini"
                          style={{
                            borderLeftColor: 'var(--accent-cyan)',
                            background: 'rgba(56, 189, 248, 0.06)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 3,
                          }}
                        >
                          <strong style={{ color: 'var(--accent-cyan)' }}>
                            🔍 Dossiê Completo VICA (Triagem Nv.5)
                          </strong>
                          <div>
                            <strong>Lealdade inicial:</strong> {initialSatEst}% •{' '}
                            <strong>Preferências:</strong>{' '}
                            {hero.preferredCategories.map((c) => CAT_LABELS[c] ?? c).join(', ')}
                          </div>
                          <div>
                            <strong>Perfil:</strong> {socialProf.temperament} ({socialProf.values})
                          </div>
                          {hiddenAlerts.length > 0 && (
                            <div style={{ color: '#fcd34d', fontWeight: 600 }}>
                              {hiddenAlerts.join(' • ')}
                            </div>
                          )}
                        </div>
                      )}

                      <div style={{ marginTop: 'auto', paddingTop: 4 }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${canHire ? 'btn-primary' : ''}`}
                          style={{ width: '100%' }}
                          disabled={!canHire}
                          onClick={() => onRecruitHero(hero.id)}
                        >
                          {lockReason
                            ? hero.unlockAfterShift && state.shiftNumber < hero.unlockAfterShift
                              ? `🔒 Libera após o Turno ${hero.unlockAfterShift}`
                              : '🔒 Derrote o Boss para Contratar'
                            : `Contratar por $${cost}`}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ))}
        </section>
      )}

      {/* ABA 4: HISTÓRICO COMPLETO DE FALAS & BOSS FIGHTS */}
      {activeTab === 'history' && (
        <TextHistoryPanel
          shiftHistoryLog={state.shiftHistoryLog ?? []}
          battleLogHistory={state.battleLogHistory ?? []}
          currentShiftNumber={state.shiftNumber}
        />
      )}

      {/* ABA 5: AERONAVE SKYFALL (VIAGEM PARA OS CHEFÕES SEQUENCIAIS) */}
      {activeTab === 'skyfall' && (
        <AerovaneSkyfallScreen
          campaignState={state}
          agents={state.agents}
          facilities={state.facilities}
          onCompleteBattle={onCompleteBossBattle}
          onReturnToDispatch={() => onChangeTab('dossier')}
        />
      )}
    </div>
  );
}
