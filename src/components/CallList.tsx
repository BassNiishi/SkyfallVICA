import { useState } from 'react';
import type { CallCategory, CallInstance, DispatchRecord, RiskLevel } from '../game/models/types';

interface CallListProps {
  calls: CallInstance[];
  dispatches: DispatchRecord[];
  selectedCallId: string | null;
  clockMs: number;
  onSelectCall: (callId: string) => void;
}

const CATEGORY_LABEL: Record<CallCategory, string> = {
  disaster: 'Desastre',
  crime: 'Crime',
  terrorism: 'Terrorismo',
  calamity: 'Calamidade',
};

const CATEGORY_BADGE: Record<CallCategory, string> = {
  disaster: 'badge-amber',
  crime: 'badge-cyan',
  terrorism: 'badge-violet',
  calamity: 'badge-rose',
};

const RISK_LABEL: Record<RiskLevel, string> = {
  low: 'Risco Baixo',
  normal: 'Risco Normal',
  high: 'Risco Alto',
  critical: 'Risco Crítico',
};

export function CallList({
  calls,
  dispatches,
  selectedCallId,
  clockMs,
  onSelectCall,
}: CallListProps) {
  const [tab, setTab] = useState<'open' | 'active' | 'closed'>('open');

  const openCalls = calls.filter((c) => c.status === 'open');
  const activeCalls = calls.filter(
    (c) =>
      c.status === 'traveling' || c.status === 'working' || c.status === 'awaiting_complication',
  );
  const closedCalls = calls.filter(
    (c) => c.status === 'resolved' || c.status === 'failed' || c.status === 'missed',
  );

  const visibleList = tab === 'open' ? openCalls : tab === 'active' ? activeCalls : closedCalls;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="tab-row" role="tablist" aria-label="Filtro de ocorrências">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'open'}
          className={`btn btn-sm ${tab === 'open' ? 'btn-active' : ''}`}
          onClick={() => setTab('open')}
        >
          Abertas ({openCalls.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'active'}
          className={`btn btn-sm ${tab === 'active' ? 'btn-active' : ''}`}
          onClick={() => setTab('active')}
        >
          Em Andamento ({activeCalls.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'closed'}
          className={`btn btn-sm ${tab === 'closed' ? 'btn-active' : ''}`}
          onClick={() => setTab('closed')}
        >
          Encerradas ({closedCalls.length})
        </button>
      </div>

      <div className="call-list">
        {visibleList.length === 0 ? (
          <div
            style={{
              padding: '22px 14px',
              textAlign: 'center',
              color: 'var(--text-muted)',
              fontSize: '0.84rem',
              border: '1px dashed var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
            }}
          >
            {tab === 'open'
              ? 'Nenhuma ocorrência aberta no momento. Avance o relógio ou aguarde o próximo alerta.'
              : tab === 'active'
                ? 'Nenhuma equipe em campo no momento.'
                : 'Nenhuma ocorrência encerrada ainda neste turno.'}
          </div>
        ) : (
          visibleList.map((call) => {
            const isSelected = call.id === selectedCallId;
            const remainingMs = Math.max(0, call.expiresAtMs - clockMs);
            const totalDeadlineMs = Math.max(1, call.deadlineSec * 1000);
            const deadlinePct = Math.max(0, Math.min(100, (remainingMs / totalDeadlineMs) * 100));
            const dispatch = call.activeDispatchId
              ? dispatches.find((d) => d.id === call.activeDispatchId)
              : undefined;

            let phaseLabel = '';
            let phasePct = 0;
            if (dispatch && call.status === 'traveling') {
              const rem = Math.max(0, Math.ceil((dispatch.arrivesAtMs - clockMs) / 1000));
              phaseLabel = `Deslocando (${rem}s)`;
              phasePct = Math.min(
                100,
                ((clockMs - dispatch.dispatchedAtMs) / Math.max(1, dispatch.travelDurationMs)) * 100,
              );
            } else if (dispatch && call.status === 'working') {
              const rem = Math.max(0, Math.ceil((dispatch.completesAtMs - clockMs) / 1000));
              phaseLabel = `Executando (${rem}s)`;
              phasePct = Math.min(
                100,
                ((clockMs - dispatch.arrivesAtMs) / Math.max(1, dispatch.workDurationMs)) * 100,
              );
            } else if (call.status === 'awaiting_complication') {
              phaseLabel = 'COMPLICAÇÃO — AÇÃO NECESSÁRIA!';
              phasePct = 50;
            }

            return (
              <button
                key={call.id}
                type="button"
                className={`call-card ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectCall(call.id)}
              >
                <div className="call-card-top">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className="call-code">{call.code}</span>
                    <span className={`badge ${CATEGORY_BADGE[call.category]}`}>
                      {CATEGORY_LABEL[call.category]}
                    </span>
                    <span
                      className={`badge ${
                        call.risk === 'critical' || call.risk === 'high'
                          ? 'badge-rose'
                          : 'badge-muted'
                      }`}
                    >
                      {RISK_LABEL[call.risk]}
                    </span>
                  </div>

                  {call.status === 'open' && (
                    <span
                      className="mono"
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        color: remainingMs < 25_000 ? 'var(--accent-rose)' : 'var(--accent-amber)',
                      }}
                    >
                      ⏱ {Math.ceil(remainingMs / 1000)}s
                    </span>
                  )}
                  {call.status === 'resolved' && <span className="badge badge-emerald">Resolvida</span>}
                  {call.status === 'failed' && <span className="badge badge-rose">Falha</span>}
                  {call.status === 'missed' && <span className="badge badge-amber">Expirada</span>}
                </div>

                <h3 className="call-title">{call.title}</h3>

                <div className="call-meta">
                  <span>📍 {call.sector.name}</span>
                  <span>👥 {call.maxSlots} vaga(s)</span>
                  <span>💵 ${call.rewards.credits}</span>
                  <span>✦ {call.rewards.xp} XP</span>
                  {call.tags.includes('superhuman_threat') && (
                    <span style={{ color: '#d8b4fe', fontWeight: 600 }}>⚡ Super-Humano</span>
                  )}
                </div>

                {call.status === 'open' && (
                  <div className="progress-track" title="Prazo restante">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${deadlinePct}%`,
                        background:
                          deadlinePct < 30
                            ? 'var(--accent-rose)'
                            : deadlinePct < 60
                              ? 'var(--accent-amber)'
                              : 'var(--accent-cyan)',
                      }}
                    />
                  </div>
                )}

                {phaseLabel && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        color:
                          call.status === 'awaiting_complication'
                            ? 'var(--accent-rose)'
                            : 'var(--accent-cyan)',
                      }}
                    >
                      <span>{phaseLabel}</span>
                      {dispatch && (
                        <span className="mono">{Math.round(dispatch.displayedChance * 100)}%</span>
                      )}
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${phasePct}%`,
                          background:
                            call.status === 'awaiting_complication'
                              ? 'var(--accent-rose)'
                              : call.status === 'working'
                                ? 'var(--accent-emerald)'
                                : 'var(--accent-cyan)',
                        }}
                      />
                    </div>
                  </div>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
