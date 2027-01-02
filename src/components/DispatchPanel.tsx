import { useEffect, useState } from 'react';
import { VICA_SYNERGIES } from '../data/synergies';
import {
  createZeroStats,
  getInjuryAdjustedStats,
} from '../game/calculations/AgentStatsService';
import { evaluateTeamForCall } from '../game/calculations/CompatibilityCalculator';
import { isAgentSelectable } from '../game/calculations/TeamBuilder';
import { GAME_CONFIG } from '../game/config/gameConfig';
import {
  ALL_STAT_KEYS,
  STAT_LABELS,
  STAT_SHORT_LABELS,
  type AgentState,
  type CallInstance,
  type DispatchRecord,
  type FacilityLevels,
  type SlotAssignment,
  type SocialIntelligenceState,
} from '../game/models/types';
import {
  commitAutonomousVolunteerToAssignments,
  evaluateMissionVolunteers,
} from '../game/systems/social/AutonomousVolunteerService';
import { HeroAvatarPlaceholder } from './HeroAvatarPlaceholder';
import { RadarChart } from './RadarChart';

interface DispatchPanelProps {
  call: CallInstance | null;
  agents: AgentState[];
  dispatches: DispatchRecord[];
  facilities: FacilityLevels;
  pairAffinities: Record<string, number>;
  social?: SocialIntelligenceState;
  deployedHeroIdsThisShift: readonly string[];
  activeShiftHeroIds?: readonly string[];
  assignments: SlotAssignment[];
  clockMs: number;
  onChangeAssignments: (next: SlotAssignment[]) => void;
  onConfirmDispatch: () => void;
  onOpenComplication: (callId: string) => void;
  onReinforceSofiaPortal?: (callId: string) => void;
  onSetWildcardCopyTarget?: (targetHeroId: string | null) => void;
  onBackToMap?: () => void;
}

const SLOT_NAMES = ['Slot 1 — Comando / Vanguarda', 'Slot 2 — Flanco', 'Slot 3 — Suporte'];

export function DispatchPanel({
  call,
  agents,
  dispatches,
  facilities,
  pairAffinities,
  social,
  deployedHeroIdsThisShift,
  activeShiftHeroIds,
  assignments,
  clockMs,
  onChangeAssignments,
  onConfirmDispatch,
  onOpenComplication,
  onReinforceSofiaPortal,
  onSetWildcardCopyTarget,
  onBackToMap,
}: DispatchPanelProps) {
  const [openPickerSlot, setOpenPickerSlot] = useState<number | null>(null);

  useEffect(() => {
    setOpenPickerSlot(null);
  }, [call?.id]);

  if (!call) {
    return (
      <aside className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Painel de Despacho</h2>
          {onBackToMap && (
            <button type="button" className="btn btn-sm mobile-only-tab" onClick={onBackToMap}>
              ← Voltar ao Radar
            </button>
          )}
        </div>
        <div style={{ padding: '36px 12px', textAlign: 'center', color: 'var(--text-secondary)' }}>
          Selecione uma ocorrência no mapa tático ou na lista ao lado para inspecionar requisitos e
          montar sua equipe da VICA.
        </div>
      </aside>
    );
  }

  const agentMap = new Map(agents.map((a) => [a.id, a]));
  const activeDispatch = call.activeDispatchId
    ? dispatches.find((d) => d.id === call.activeDispatchId)
    : undefined;

  const isOpen = call.status === 'open';
  const evaluation = isOpen
    ? evaluateTeamForCall(
        call,
        assignments,
        agents,
        VICA_SYNERGIES,
        clockMs,
        facilities,
        pairAffinities,
        deployedHeroIdsThisShift,
      )
    : null;

  const displayTeamStats =
    activeDispatch?.teamStatsSnapshot ?? evaluation?.aggregatedStats ?? createZeroStats();

  const remainingDeadlineSec = Math.max(0, Math.ceil((call.expiresAtMs - clockMs) / 1000));

  const activeSet =
    activeShiftHeroIds && activeShiftHeroIds.length > 0 ? new Set(activeShiftHeroIds) : null;
  const shiftAgents = activeSet ? agents.filter((a) => activeSet.has(a.id)) : agents;

  const volunteersForThisCall = isOpen
    ? shiftAgents.filter((a) => a.volunteeredCallId === call.id)
    : [];

  // Voluntários autônomos motivados por relacionamentos (casal, proteção, sinergia ou rivalidade!)
  const autonomousProposals = isOpen
    ? evaluateMissionVolunteers(
        call,
        assignments,
        shiftAgents,
        social,
        deployedHeroIdsThisShift,
        facilities,
      )
    : [];

  const handleMoveSlot = (slotIdx: number, delta: -1 | 1) => {
    const targetSlot = slotIdx + delta;
    if (targetSlot < 0 || targetSlot >= call.maxSlots) return;
    const next = assignments
      .map((item) => {
        if (item.slot === slotIdx) return { ...item, slot: targetSlot };
        if (item.slot === targetSlot) return { ...item, slot: slotIdx };
        return item;
      })
      .sort((a, b) => a.slot - b.slot);
    onChangeAssignments(next);
  };

  const handleRemoveAgent = (agentId: string) => {
    const existing = assignments.find((a) => a.agentId === agentId);
    if (existing?.locked) return;
    // Preserva os índices dos slots restantes (permite deixar o Slot 2 Flanco vazio com Eddie no Slot 3 Suporte!)
    const filtered = assignments
      .filter((a) => a.agentId !== agentId)
      .sort((a, b) => a.slot - b.slot);
    onChangeAssignments(filtered);
  };

  const handleAssignHeroToSlot = (slotIdx: number, agentId: string) => {
    const existingInSlot = assignments.find((a) => a.slot === slotIdx);
    if (existingInSlot?.locked) return;
    const existingAgent = assignments.find((a) => a.agentId === agentId);
    if (existingAgent?.locked) return;
    const withoutAgent = assignments.filter((a) => a.agentId !== agentId && a.slot !== slotIdx);
    const next = [...withoutAgent, { agentId, slot: slotIdx, selectionType: 'manual' as const }].sort(
      (a, b) => a.slot - b.slot,
    );
    onChangeAssignments(next);
    setOpenPickerSlot(null);
  };

  const handleClearUnlocked = () => {
    const keptLocked = assignments
      .filter((a) => a.locked)
      .sort((a, b) => a.slot - b.slot)
      .map((item, idx) => ({ ...item, slot: idx }));
    onChangeAssignments(keptLocked);
  };

  return (
    <aside className="panel" aria-label="Detalhes da ocorrência e montagem de equipe">
      {onBackToMap && (
        <div className="mobile-only-tab" style={{ justifyContent: 'flex-start' }}>
          <button type="button" className="btn btn-sm" onClick={onBackToMap}>
            ← Voltar ao Radar & Chamados
          </button>
        </div>
      )}
      <div className="panel-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className="call-code">{call.code}</span>
            {call.partLabel && <span className="badge badge-cyan">🔗 {call.partLabel}</span>}
            {call.isSpiderCrisis && <span className="badge badge-rose">🕷 Spider Crisis</span>}
            <span className="badge badge-muted">{call.sector.name}</span>
            {call.isFinalProtocol && <span className="badge badge-rose">RNG Sem Assistência</span>}
          </div>
          <h2 className="panel-title" style={{ marginTop: 4 }}>
            {call.title}
          </h2>
        </div>
      </div>

      <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-primary)', lineHeight: 1.52 }}>
        {call.description}
      </p>

      <div
        className="ability-mini"
        style={{ borderLeftColor: 'var(--accent-amber)', background: 'rgba(245, 158, 11, 0.08)' }}
      >
        🕵 <strong>Relatório de Campo Sigiloso:</strong> os atributos exigidos e a chance de
        sucesso não são revelados antes do despacho. Leia atentamente a sinopse acima para deduzir a
        melhor equipe!
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <span className="badge badge-emerald">Verba: ${call.rewards.credits}</span>
        <span className="badge badge-cyan">+{call.rewards.xp} XP</span>
        <span className="badge badge-muted">+{call.rewards.reputation} Rep</span>
        {call.tags.includes('superhuman_threat') && (
          <span className="badge badge-violet">⚡ Ameaça Super-Humana</span>
        )}
        {call.complication && (
          <span className="badge badge-amber">⚠ Risco de Complicação em Campo</span>
        )}
      </div>

      {volunteersForThisCall.length > 0 && (
        <div
          className="ability-mini"
          style={{
            borderLeftColor: 'var(--accent-emerald)',
            background: 'rgba(16, 185, 129, 0.1)',
          }}
        >
          <strong>✋ Auto-Oferecimento:</strong>{' '}
          {volunteersForThisCall.map((v) => v.codename).join(', ')} pediu para assumir esta missão!
        </div>
      )}

      {autonomousProposals.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {autonomousProposals.map((prop) => {
            const hero = agentMap.get(prop.heroId);
            if (!hero) return null;
            const reasonBadge =
              prop.volunteerReason === 'romantic_partner'
                ? '❤️ Acompanhar Parceiro'
                : prop.volunteerReason === 'wants_to_protect'
                  ? '🛡️ Proteger Colega'
                  : prop.volunteerReason === 'rival_challenge'
                    ? '⚡ Desafio de Rival'
                    : prop.volunteerReason === 'high_synergy_partner'
                      ? '💎 Sinergia de Dupla'
                      : '✋ Quer Acompanhar';
            return (
              <div
                key={`${prop.heroId}_${prop.targetHeroId}`}
                className="ability-mini"
                style={{
                  borderLeftColor: hero.portraitPlaceholder.accentColor,
                  background: 'rgba(56, 189, 248, 0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <HeroAvatarPlaceholder agent={hero} size={26} />
                    <strong style={{ color: hero.portraitPlaceholder.accentColor }}>
                      {hero.codename}
                    </strong>
                    <span className="badge badge-violet">{reasonBadge}</span>
                  </div>
                  {prop.canAutoCommit ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-emerald"
                      onClick={() => {
                        const res = commitAutonomousVolunteerToAssignments(
                          assignments,
                          prop,
                          call.maxSlots,
                        );
                        if (res.ok) onChangeAssignments(res.assignments);
                      }}
                    >
                      🔒 Aceitar Voluntário
                    </button>
                  ) : (
                    <span className="badge badge-muted">{prop.blockedReason ?? 'Sem vaga'}</span>
                  )}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-primary)', fontStyle: 'italic' }}>
                  {prop.quote}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Radar mostrando APENAS os atributos montados pela sua equipe (requisitos ocultos!) */}
      <div className="radar-box">
        <RadarChart teamStats={displayTeamStats} hideRequirements size={172} />
        <div className="stat-compare-list">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '0.7rem',
              color: 'var(--text-muted)',
              marginBottom: 2,
            }}
          >
            <span>ATRIBUTO</span>
            <span>SUA EQUIPE</span>
          </div>
          {ALL_STAT_KEYS.map((key) => {
            const val = displayTeamStats[key];
            const fillPct = Math.min(100, (val / GAME_CONFIG.stats.max) * 100);
            return (
              <div key={key} className="stat-compare-row">
                <span style={{ color: val > 0 ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
                  {STAT_LABELS[key]}
                </span>
                <div className="stat-compare-bar">
                  <div
                    className="stat-compare-fill"
                    style={{
                      width: `${fillPct}%`,
                      background: val > 10 ? 'var(--accent-emerald)' : 'var(--accent-cyan)',
                    }}
                  />
                </div>
                <span
                  className="mono"
                  style={{
                    textAlign: 'right',
                    fontWeight: 700,
                    color: val > 10 ? 'var(--accent-emerald)' : 'var(--accent-cyan)',
                  }}
                >
                  {val}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Slots ordenados */}
      {isOpen ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.04em' }}>
              FORMAÇÃO DA EQUIPE ({assignments.length}/{call.maxSlots} SLOTS)
            </span>
            {assignments.some((a) => !a.locked) && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleClearUnlocked}
              >
                Limpar
              </button>
            )}
          </div>

          <div className="slot-list">
            {Array.from({ length: call.maxSlots }).map((_, slotIdx) => {
              const assigned = assignments.find((a) => a.slot === slotIdx);
              const agent = assigned ? agentMap.get(assigned.agentId) : undefined;
              const isPickerOpen = openPickerSlot === slotIdx;
              const assignedOtherIds = new Set(
                assignments.filter((a) => a.slot !== slotIdx).map((a) => a.agentId),
              );
              const availableForPicker = shiftAgents.filter(
                (a) => isAgentSelectable(a) && !assignedOtherIds.has(a.id),
              );

              return (
                <div key={slotIdx} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div
                    className={`slot-row clickable ${agent ? 'filled' : ''} ${
                      isPickerOpen ? 'picker-open' : ''
                    }`}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isPickerOpen}
                    aria-label={`${SLOT_NAMES[slotIdx] ?? `Slot ${slotIdx + 1}`}: clique para escolher herói`}
                    onClick={() => {
                      if (assigned?.locked) return;
                      setOpenPickerSlot(isPickerOpen ? null : slotIdx);
                    }}
                    onKeyDown={(e) => {
                      if (assigned?.locked) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setOpenPickerSlot(isPickerOpen ? null : slotIdx);
                      }
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                      {agent ? (
                        <>
                          <HeroAvatarPlaceholder agent={agent} size={36} />
                          <div>
                            <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                              {agent.name}{' '}
                              <span style={{ color: agent.portraitPlaceholder.accentColor }}>
                                "{agent.codename}"
                              </span>
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                              <span>
                                {SLOT_NAMES[slotIdx] ?? `Slot ${slotIdx + 1}`}
                                {assigned?.locked ? '' : ' • clique para trocar'}
                              </span>
                              {assigned?.locked && (
                                <span className="badge badge-amber" title={assigned.volunteerQuote}>
                                  🔒 Voluntário Comprometido
                                </span>
                              )}
                            </div>
                          </div>
                        </>
                      ) : (
                        <div style={{ fontSize: '0.79rem', color: 'var(--text-secondary)' }}>
                          <strong>{SLOT_NAMES[slotIdx] ?? `Slot ${slotIdx + 1}`}</strong> — Clique
                          aqui para escolher um herói (ou escale abaixo)
                        </div>
                      )}
                    </div>

                    <div
                      style={{ display: 'flex', gap: 4, alignItems: 'center', flexShrink: 0 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {agent && slotIdx > 0 && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => handleMoveSlot(slotIdx, -1)}
                          aria-label={`Mover ${agent.codename} para slot acima`}
                        >
                          ↑
                        </button>
                      )}
                      {agent && slotIdx < call.maxSlots - 1 && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => handleMoveSlot(slotIdx, 1)}
                          aria-label={`Mover ${agent.codename} para slot abaixo`}
                        >
                          ↓
                        </button>
                      )}
                      {agent && !assigned?.locked && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => handleRemoveAgent(agent.id)}
                          aria-label={`Remover ${agent.codename} da equipe`}
                        >
                          ✕
                        </button>
                      )}
                      {!assigned?.locked && (
                        <span
                          className="mono text-muted"
                          style={{ fontSize: '0.75rem', paddingLeft: 4 }}
                          aria-hidden="true"
                        >
                          {isPickerOpen ? '▲' : '▼'}
                        </span>
                      )}
                    </div>
                  </div>

                  {isPickerOpen && (
                    <div
                      className="slot-picker-drawer"
                      role="listbox"
                      aria-label={`Heróis disponíveis para ${SLOT_NAMES[slotIdx] ?? `Slot ${slotIdx + 1}`}`}
                    >
                      <div className="slot-picker-header">
                        <span>Escolha um herói disponível para o Slot {slotIdx + 1}:</span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setOpenPickerSlot(null)}
                        >
                          Fechar
                        </button>
                      </div>

                      {availableForPicker.length === 0 ? (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', padding: '6px 4px' }}>
                          Nenhum outro herói disponível no momento.
                        </div>
                      ) : (
                        <div className="slot-picker-list">
                          {availableForPicker.map((cand) => {
                            const eff = getInjuryAdjustedStats(cand);
                            const isCurrent = agent?.id === cand.id;
                            const isVolunteer = cand.volunteeredCallId === call.id;
                            const refuses = cand.refusedCallIds.includes(call.id);

                            return (
                              <button
                                key={cand.id}
                                type="button"
                                role="option"
                                aria-selected={isCurrent}
                                className={`slot-picker-option ${isCurrent ? 'current' : ''}`}
                                onClick={() => handleAssignHeroToSlot(slotIdx, cand.id)}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <HeroAvatarPlaceholder agent={cand} size={30} />
                                  <div style={{ textAlign: 'left' }}>
                                    <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                                      {cand.name}{' '}
                                      <span style={{ color: cand.portraitPlaceholder.accentColor }}>
                                        "{cand.codename}"
                                      </span>{' '}
                                      <span className="text-muted" style={{ fontWeight: 500 }}>
                                        Nv.{cand.level}
                                      </span>
                                    </div>
                                    <div className="mono" style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                                      {ALL_STAT_KEYS.map((k) => `${STAT_SHORT_LABELS[k]} ${eff[k]}`).join(' • ')}
                                    </div>
                                  </div>
                                </div>

                                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                  {isCurrent && <span className="badge badge-cyan">Atual</span>}
                                  {isVolunteer && <span className="badge badge-emerald">✋ Voluntário</span>}
                                  {refuses && <span className="badge badge-rose">⛔ Recusa</span>}
                                  {cand.injuryLevel === 1 && (
                                    <span className="badge badge-rose">Ferido</span>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        activeDispatch && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>EQUIPE EM CAMPO</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {activeDispatch.assignments.map((a) => {
                const ag = agentMap.get(a.agentId);
                if (!ag) return null;
                return (
                  <div
                    key={a.agentId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      background: 'var(--bg-card)',
                      padding: '5px 8px',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.78rem',
                    }}
                  >
                    <HeroAvatarPlaceholder agent={ag} size={28} />
                    <span>
                      S{a.slot + 1}: <strong>{ag.codename}</strong>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )
      )}

      {/* Seletor de Cópia Perfeita do Wildcard (Nv.5+ — escalação ou reserva) */}
      {isOpen &&
        onSetWildcardCopyTarget &&
        assignments.some((a) => a.agentId === 'agent_wildcard') &&
        (() => {
          const wc = agentMap.get('agent_wildcard');
          if (!wc || wc.level < 5) return null;
          const copyable = agents.filter((a) => a.id !== wc.id && a.injuryLevel < 2);
          return (
            <div
              className="mimic-box"
              style={{
                borderColor: 'rgba(250, 204, 21, 0.5)',
                background: 'rgba(250, 204, 21, 0.08)',
              }}
            >
              <strong style={{ color: '#fde047', fontSize: '0.78rem' }}>
                🧬 Wildcard — Cópia Perfeita (Nv.5): Escolha o Alvo
              </strong>
              <select
                className="dispatch-slot-select"
                value={wc.wildcardPerfectCopyTargetId ?? ''}
                onChange={(e) => onSetWildcardCopyTarget(e.target.value || null)}
                aria-label="Alvo de Cópia Perfeita do Wildcard"
              >
                <option value="">Automático (Melhor encaixe do elenco ou reserva)</option>
                {copyable.map((cand) => {
                  const inReserve = activeSet && !activeSet.has(cand.id);
                  return (
                    <option key={cand.id} value={cand.id}>
                      {cand.codename} ({cand.name}){inReserve ? ' [Reserva]' : ''} — CMB {cand.stats.combat} / VIG {cand.stats.vigor} / AGI {cand.stats.agility} / CAR {cand.stats.charisma} / INT {cand.stats.intellect}
                    </option>
                  );
                })}
              </select>
            </div>
          );
        })()}

      {/* Previsão de Mimetismo do Nick */}
      {(evaluation?.nickMimic ?? activeDispatch?.nickMimic) &&
        (() => {
          const mimic = (evaluation?.nickMimic ?? activeDispatch?.nickMimic)!;
          const copiedList = Object.entries(mimic.copiedStats)
            .map(([k, v]) => `+${v} ${STAT_LABELS[k as keyof typeof STAT_LABELS]}`)
            .join(', ');
          return (
            <div className="mimic-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: '#fcd34d' }}>
                  ★ Mimetismo de Touchdown → {mimic.targetName}
                </strong>
                <span className="badge badge-amber">
                  Nv.{mimic.tier.level} {mimic.tier.name} ({mimic.affinityPoints}/100)
                </span>
              </div>
              {mimic.tier.level === 0 ? (
                <span style={{ color: 'var(--text-secondary)' }}>
                  Afinidade abaixo de 25: Nick ainda não copia atributos deste aliado. Envie-os
                  juntos em missões para desbloquear Nível 1!
                </span>
              ) : (
                <>
                  <span>
                    Atributos copiados: <strong>{copiedList}</strong> • Bônus de sintonia:{' '}
                    <strong>+{Math.round(mimic.copiedChanceBonus * 100)}%</strong>
                  </span>
                  {mimic.copiedStyleLabel && (
                    <span style={{ color: '#fde68a' }}>✦ {mimic.copiedStyleLabel}</span>
                  )}
                </>
              )}
            </div>
          );
        })()}

      {/* Modificadores e Sinergias ativos */}
      {(() => {
        const mods = activeDispatch?.activeModifiers ?? evaluation?.activeModifiers ?? [];
        const syns = activeDispatch?.activeSynergies ?? evaluation?.activeSynergies ?? [];
        if (mods.length === 0 && syns.length === 0) return null;
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {syns.map((s) => (
              <div key={s.id} className="ability-mini" style={{ borderLeftColor: 'var(--accent-emerald)' }}>
                <strong>Sinergia — {s.name}:</strong> {s.description}
              </div>
            ))}
            {mods.map((m) => (
              <div key={m.id} className="ability-mini" style={{ borderLeftColor: 'var(--accent-cyan)' }}>
                <strong>{m.name}:</strong> {m.description}
              </div>
            ))}
          </div>
        );
      })()}

      {/* Caixa de despacho e tempo (SEM revelar % de chance previamente!) */}
      <div className="chance-summary-box">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', letterSpacing: '0.06em' }}>
              PREVISÃO DE CAMPO
            </div>
            <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--accent-cyan)' }}>
              {assignments.length === 0 && isOpen
                ? 'Monte sua formação acima'
                : `${assignments.length} agente(s) prontos — Chance confidencial`}
            </div>
          </div>

          <div style={{ textAlign: 'right', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
            {isOpen && evaluation && (
              <div>
                Tempo est.:{' '}
                <strong
                  className="mono"
                  style={{ color: evaluation.fitsDeadline ? 'var(--text-primary)' : 'var(--accent-rose)' }}
                >
                  {Math.round(evaluation.travelDurationMs / 1000)}s +{' '}
                  {Math.round(evaluation.workDurationMs / 1000)}s ={' '}
                  {Math.round(evaluation.totalDurationMs / 1000)}s
                </strong>{' '}
                / Prazo {remainingDeadlineSec}s
              </div>
            )}
          </div>
        </div>

        {isOpen && evaluation && evaluation.warnings.length > 0 && (
          <div style={{ fontSize: '0.75rem', color: '#fcd34d' }}>
            ℹ {evaluation.warnings.join(' ')}
          </div>
        )}

        {isOpen && evaluation && !evaluation.fitsDeadline && assignments.length > 0 && (
          <div style={{ fontSize: '0.76rem', color: '#fda4af' }}>
            ⚠ Aviso: o tempo estimado ultrapassa o prazo restante — a ocorrência pode expirar antes
            de concluir!
          </div>
        )}

        {isOpen && evaluation && evaluation.errors.length > 0 && assignments.length > 0 && (
          <div style={{ fontSize: '0.76rem', color: '#fda4af' }}>{evaluation.errors.join(' ')}</div>
        )}

        {isOpen && (
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', padding: '11px 14px', fontSize: '0.9rem' }}
            disabled={!evaluation?.valid}
            onClick={onConfirmDispatch}
          >
            CONFIRMAR DESPACHO DA EQUIPE
          </button>
        )}

        {call.status === 'awaiting_complication' && (
          <button
            type="button"
            className="btn btn-danger"
            style={{ width: '100%', padding: '11px 14px' }}
            onClick={() => onOpenComplication(call.id)}
          >
            ⚠ RESOLVER COMPLICAÇÃO EM CAMPO
          </button>
        )}

        {onReinforceSofiaPortal &&
          activeDispatch &&
          !activeDispatch.resolved &&
          (call.status === 'traveling' ||
            call.status === 'working' ||
            call.status === 'awaiting_complication') &&
          activeDispatch.assignments.length < call.maxSlots &&
          (() => {
            const sofia = agentMap.get('agent_sofia');
            if (
              !sofia ||
              sofia.level < 5 ||
              sofia.sofiaPortalReinforceUsed ||
              sofia.availabilityStatus !== 'available' ||
              sofia.injuryLevel >= 2
            ) {
              return null;
            }
            if (activeSet && !activeSet.has('agent_sofia')) return null;
            if (activeDispatch.assignments.some((a) => a.agentId === 'agent_sofia')) return null;
            return (
              <button
                type="button"
                className="btn btn-primary"
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: 'linear-gradient(135deg, #6d28d9, #9333ea)',
                  borderColor: '#c084fc',
                }}
                onClick={() => onReinforceSofiaPortal(call.id)}
              >
                🌀 TRAVESSIA FÚNEBRE — Reforçar com Shinigami Girl (1×/Turno)
              </button>
            );
          })()}
      </div>
    </aside>
  );
}
