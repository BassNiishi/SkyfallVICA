import { useState } from 'react';
import { getInjuryAdjustedStats } from '../game/calculations/AgentStatsService';
import { getAgentUnavailableReason, isAgentSelectable } from '../game/calculations/TeamBuilder';
import { GAME_CONFIG } from '../game/config/gameConfig';
import {
  ALL_STAT_KEYS,
  STAT_SHORT_LABELS,
  type AgentState,
  type CallInstance,
  type DispatchRecord,
  type SlotAssignment,
} from '../game/models/types';
import { getXpNeededForLevel } from '../game/systems/ProgressionService';
import {
  getInsubordinationOverrideHint,
  getLoyaltyTier,
  LOYALTY_LABELS,
} from '../game/systems/SatisfactionService';
import { HeroAvatarPlaceholder } from './HeroAvatarPlaceholder';

interface RosterPanelProps {
  agents: AgentState[];
  calls: CallInstance[];
  selectedCall: CallInstance | null;
  assignments: SlotAssignment[];
  dispatches: DispatchRecord[];
  clockMs: number;
  onToggleAgentSelection: (agentId: string) => void;
}

/**
 * Painel operacional do Elenco DURANTE O TURNO (foco exclusivo em escalar para missões).
 * Fichas completas, distribuição de pontos, conversas e Ala Médica ocorrem no Entre Turnos.
 */
export function RosterPanel({
  agents,
  calls,
  selectedCall,
  assignments,
  dispatches,
  clockMs,
  onToggleAgentSelection,
}: RosterPanelProps) {
  const [filter, setFilter] = useState<'all' | 'available' | 'busy' | 'injured'>('all');

  const assignedIds = new Set(assignments.map((a) => a.agentId));
  const canSelectIntoCall = selectedCall !== null && selectedCall.status === 'open';
  const callMap = new Map(calls.map((c) => [c.id, c]));

  const filteredAgents = agents.filter((agent) => {
    if (filter === 'available') return isAgentSelectable(agent);
    if (filter === 'busy') {
      return (
        agent.availabilityStatus === 'traveling' ||
        agent.availabilityStatus === 'working' ||
        agent.availabilityStatus === 'resting' ||
        agent.availabilityStatus === 'wandering'
      );
    }
    if (filter === 'injured') return agent.injuryLevel > 0;
    return true;
  });

  return (
    <section className="panel" aria-label="Elenco Operacional em Turno">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Elenco em Plantão ({agents.length} Agentes)</h2>
          <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
            Durante o turno, escale heróis para ocorrências • Pontos de atributo, fichas e conversas
            ficam disponíveis ao encerrar o dia
          </span>
        </div>

        <div className="tab-row">
          {(
            [
              ['all', 'Todos'],
              ['available', 'Disponíveis'],
              ['busy', 'Em Campo / Descanso'],
              ['injured', 'Feridos'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`btn btn-sm ${filter === id ? 'btn-active' : ''}`}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="roster-grid">
        {filteredAgents.map((agent) => {
          const selectable = isAgentSelectable(agent);
          const isInSelection = assignedIds.has(agent.id);
          const effectiveStats = getInjuryAdjustedStats(agent);
          const unavailableReason = getAgentUnavailableReason(agent);
          const xpNeeded = getXpNeededForLevel(agent.level);
          const xpPct =
            agent.level >= GAME_CONFIG.progression.maxLevel
              ? 100
              : Math.min(100, (agent.experience / Math.max(1, xpNeeded)) * 100);

          const loyaltyTier = getLoyaltyTier(agent.satisfaction);
          const loyaltyBadgeCls =
            loyaltyTier === 'loyal'
              ? 'badge-emerald'
              : loyaltyTier === 'stable'
                ? 'badge-cyan'
                : loyaltyTier === 'discontent'
                  ? 'badge-amber'
                  : 'badge-rose';

          const volunteeredCall = agent.volunteeredCallId
            ? callMap.get(agent.volunteeredCallId)
            : undefined;
          const refusesSelectedCall =
            selectedCall !== null && agent.refusedCallIds.includes(selectedCall.id);

          let statusBadge = { label: 'Disponível', cls: 'badge-emerald' };
          if (agent.injuryLevel >= 2 || agent.availabilityStatus === 'downed') {
            statusBadge = { label: 'Incapacitado', cls: 'badge-rose' };
          } else if (agent.availabilityStatus === 'traveling') {
            const dsp = dispatches.find((d) => d.id === agent.activeDispatchId);
            const rem = dsp ? Math.max(0, Math.ceil((dsp.arrivesAtMs - clockMs) / 1000)) : 0;
            statusBadge = { label: `Deslocando ${rem}s`, cls: 'badge-cyan' };
          } else if (agent.availabilityStatus === 'working') {
            const dsp = dispatches.find((d) => d.id === agent.activeDispatchId);
            const rem = dsp ? Math.max(0, Math.ceil((dsp.completesAtMs - clockMs) / 1000)) : 0;
            statusBadge = { label: `Em Campo ${rem}s`, cls: 'badge-violet' };
          } else if (agent.availabilityStatus === 'wandering') {
            const rem = agent.wanderEndsAtMs
              ? Math.max(0, Math.ceil((agent.wanderEndsAtMs - clockMs) / 1000))
              : 0;
            statusBadge = { label: `🚶 Passeando ${rem}s`, cls: 'badge-rose' };
          } else if (agent.availabilityStatus === 'resting') {
            const rem = agent.restEndsAtMs
              ? Math.max(0, Math.ceil((agent.restEndsAtMs - clockMs) / 1000))
              : 0;
            statusBadge = { label: `Descanso ${rem}s`, cls: 'badge-amber' };
          }

          const isSlotsFull =
            selectedCall !== null &&
            assignments.length >= selectedCall.maxSlots &&
            !isInSelection;

          return (
            <article
              key={agent.id}
              className={`hero-card ${isInSelection ? 'selected-for-call' : ''} ${
                !selectable ? 'unavailable' : ''
              }`}
            >
              <div className="hero-card-header">
                <HeroAvatarPlaceholder agent={agent} size={50} showPlaceholderTag />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h3 className="hero-name">{agent.name}</h3>
                  <div
                    className="hero-codename"
                    style={{ color: agent.portraitPlaceholder.accentColor }}
                  >
                    "{agent.codename}"
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                    {agent.title} • <strong style={{ color: 'var(--text-primary)' }}>Nv.{agent.level}</strong>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                <span className={`badge ${statusBadge.cls}`}>{statusBadge.label}</span>
                <span className={`badge ${loyaltyBadgeCls}`}>
                  {LOYALTY_LABELS[loyaltyTier]} {agent.satisfaction}%
                </span>
                {agent.injuryLevel === 1 && (
                  <span className="badge badge-rose">Ferido (-1 stats)</span>
                )}
                {agent.unspentStatPoints > 0 && (
                  <span className="badge badge-amber" title="Distribua ao encerrar o turno na Base VICA">
                    ★ +{agent.unspentStatPoints} pt (Entre Turnos)
                  </span>
                )}
                {agent.wildcardCopiedFromCodename && (
                  <span
                    className="badge badge-amber"
                    title="Passiva Assinatura Curinga ativa até a próxima missão"
                  >
                    🧬 Cinto: {agent.wildcardCopiedFromCodename}
                  </span>
                )}
                {agent.id === 'agent_reaver' && (
                  <span
                    className={`badge ${agent.reaverForm === 'beast' ? 'badge-rose' : 'badge-cyan'}`}
                    title={
                      agent.reaverForm === 'beast'
                        ? 'Forma Bestial: +3 CMB, +2 VIG, +2 AGI, -1 INT (só aceita ir SOZINHO!)'
                        : 'Forma Contida: atua normalmente em equipe'
                    }
                  >
                    {agent.reaverForm === 'beast' ? '🐺 Forma Bestial (Solo)' : '🧬 Forma Contida'}
                  </span>
                )}
                {agent.eddieShiftShieldExpiresAtMs != null &&
                  !agent.eddieShiftShieldUsed &&
                  clockMs <= agent.eddieShiftShieldExpiresAtMs && (
                    <span
                      className="badge badge-emerald"
                      title="Escudo Sonoro do Playlist Nv.10 — bloqueia o primeiro dano sofrido"
                    >
                      🛡 Escudo Sonoro ({Math.max(1, Math.ceil((agent.eddieShiftShieldExpiresAtMs - clockMs) / 1000))}s)
                    </span>
                  )}
              </div>

              {volunteeredCall && volunteeredCall.status === 'open' && (
                <div
                  style={{
                    fontSize: '0.71rem',
                    padding: '4px 7px',
                    borderRadius: 6,
                    background: 'rgba(16, 185, 129, 0.14)',
                    border: '1px solid rgba(16, 185, 129, 0.4)',
                    color: '#a7f3d0',
                  }}
                >
                  ✋ Auto-ofereceu para <strong>{volunteeredCall.code}</strong> (+1 melhor stat!)
                </div>
              )}

              {refusesSelectedCall && (
                <div
                  style={{
                    fontSize: '0.71rem',
                    padding: '4px 7px',
                    borderRadius: 6,
                    background: 'rgba(244, 63, 94, 0.14)',
                    border: '1px solid rgba(244, 63, 94, 0.45)',
                    color: '#fecdd3',
                  }}
                >
                  ⛔ Recusa <strong>{selectedCall!.code}</strong> (Insubordinação —{' '}
                  {getInsubordinationOverrideHint(agents, agent.id)})
                </div>
              )}

              {/* XP & Satisfação */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.64rem',
                      color: 'var(--text-muted)',
                      marginBottom: 2,
                    }}
                  >
                    <span>XP (Nv.{agent.level})</span>
                    <span className="mono">
                      {agent.level >= GAME_CONFIG.progression.maxLevel
                        ? 'MAX'
                        : `${agent.experience}/${xpNeeded}`}
                    </span>
                  </div>
                  <div className="progress-track" style={{ height: 4 }}>
                    <div
                      className="progress-fill"
                      style={{
                        width: `${xpPct}%`,
                        background: agent.portraitPlaceholder.accentColor,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.64rem',
                      color: 'var(--text-muted)',
                      marginBottom: 2,
                    }}
                  >
                    <span>SATISFAÇÃO</span>
                    <span className="mono">{agent.satisfaction}%</span>
                  </div>
                  <div className="progress-track" style={{ height: 4 }}>
                    <div
                      className="progress-fill"
                      style={{
                        width: `${agent.satisfaction}%`,
                        background:
                          loyaltyTier === 'loyal'
                            ? 'var(--accent-emerald)'
                            : loyaltyTier === 'stable'
                              ? 'var(--accent-cyan)'
                              : loyaltyTier === 'discontent'
                                ? 'var(--accent-amber)'
                                : 'var(--accent-rose)',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Cinco atributos */}
              <div className="hero-stats-grid">
                {ALL_STAT_KEYS.map((key) => {
                  const baseVal = agent.stats[key];
                  const effVal = effectiveStats[key];
                  const injuredPenalty = effVal < baseVal;
                  return (
                    <div key={key} className="stat-chip" title={`${key}: base ${baseVal}`}>
                      <span className="stat-chip-label">{STAT_SHORT_LABELS[key]}</span>
                      <span
                        className="stat-chip-val"
                        style={{
                          color: injuredPenalty ? 'var(--accent-rose)' : 'var(--text-primary)',
                        }}
                      >
                        {effVal}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Habilidades desbloqueadas */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 'auto' }}>
                {agent.abilities.map((ab) => {
                  const unlocked = agent.level >= ab.unlockLevel;
                  return (
                    <div
                      key={ab.id}
                      className="ability-mini"
                      style={{
                        borderLeftColor: unlocked
                          ? agent.portraitPlaceholder.accentColor
                          : 'var(--border-subtle)',
                        opacity: unlocked ? 1 : 0.48,
                      }}
                    >
                      <strong>
                        {unlocked ? '' : `🔒 [Nv.${ab.unlockLevel}] `}
                        {ab.name}:
                      </strong>{' '}
                      {ab.description}
                    </div>
                  );
                })}
              </div>

              {unavailableReason && (
                <div style={{ fontSize: '0.7rem', color: '#fda4af' }}>ℹ {unavailableReason}</div>
              )}

              <button
                type="button"
                className={`btn btn-sm ${isInSelection ? 'btn-danger' : 'btn-primary'}`}
                style={{ width: '100%' }}
                disabled={!canSelectIntoCall || (!isInSelection && (!selectable || isSlotsFull))}
                onClick={() => onToggleAgentSelection(agent.id)}
              >
                {isInSelection
                  ? 'Remover da Equipe'
                  : !canSelectIntoCall
                    ? 'Selecione Ocorrência'
                    : isSlotsFull
                      ? 'Slots Cheios'
                      : refusesSelectedCall
                        ? 'Escalar (Recusando)'
                        : '+ Escalar'}
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
