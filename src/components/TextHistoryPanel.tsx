import { useState } from 'react';
import type { BossBattleHistoryEntry, ShiftChatterEntry } from '../game/models/types';

interface TextHistoryPanelProps {
  shiftHistoryLog: readonly ShiftChatterEntry[];
  battleLogHistory: readonly BossBattleHistoryEntry[];
  currentShiftNumber: number;
}

const KIND_LABELS: Record<ShiftChatterEntry['kind'], string> = {
  dispatch: 'Despacho',
  banter: 'Rádio',
  flirt: 'Interação',
  romance: '❤️ Romance',
  operator_radio: '📡 Operador',
  wander: 'Passeio',
  spy: 'Espionagem',
  story: 'Evento',
  conflict: 'Conflito',
  boss: 'Boss',
  social: 'Social',
};

export function TextHistoryPanel({
  shiftHistoryLog,
  battleLogHistory,
  currentShiftNumber,
}: TextHistoryPanelProps) {
  const [subTab, setSubTab] = useState<'shifts' | 'bosses'>('shifts');
  const [selectedBossLogId, setSelectedBossLogId] = useState<string | null>(
    battleLogHistory[0]?.id ?? null,
  );

  const activeBossLog =
    battleLogHistory.find((b) => b.id === selectedBossLogId) ?? battleLogHistory[0] ?? null;

  return (
    <section className="panel" aria-label="Histórico Completo de Falas e Combates">
      <div className="panel-header" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 className="panel-title">📜 Histórico Completo de Texto & Diálogos</h2>
          <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
            Todas as falas de rádio, eventos narrativos e diálogos completos de Boss Fights ficam
            salvos aqui — nenhum texto se perde!
          </span>
        </div>
        <div className="tab-row" style={{ margin: 0 }}>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'shifts' ? 'btn-active' : ''}`}
            onClick={() => setSubTab('shifts')}
          >
            📻 Falas dos Turnos ({shiftHistoryLog.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${subTab === 'bosses' ? 'btn-active' : ''}`}
            onClick={() => setSubTab('bosses')}
          >
            ⚔ Logs de Boss Fights ({battleLogHistory.length})
          </button>
        </div>
      </div>

      {subTab === 'shifts' ? (
        shiftHistoryLog.length === 0 ? (
          <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
            Nenhuma transmissão registrada ainda. Despache heróis no Turno{' '}
            {String(currentShiftNumber).padStart(2, '0')} para acompanhar as falas ao vivo!
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              maxHeight: '62vh',
              overflowY: 'auto',
              paddingRight: 4,
            }}
          >
            {shiftHistoryLog.map((entry) => (
              <div
                key={entry.id}
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderLeft: `3px solid ${entry.accentColor}`,
                  borderRadius: 8,
                  padding: '8px 10px',
                  fontSize: '0.8rem',
                  lineHeight: 1.45,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 6,
                    marginBottom: 3,
                    flexWrap: 'wrap',
                  }}
                >
                  <strong style={{ color: entry.accentColor }}>{entry.codename}</strong>
                  <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                    <span className="badge badge-muted">
                      Turno {String(entry.shiftNumber ?? currentShiftNumber).padStart(2, '0')}
                    </span>
                    <span className="badge badge-cyan">{KIND_LABELS[entry.kind] ?? 'Rádio'}</span>
                  </div>
                </div>
                <div style={{ color: 'var(--text-primary)' }}>{entry.text}</div>
              </div>
            ))}
          </div>
        )
      ) : battleLogHistory.length === 0 ? (
        <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
          Nenhuma Boss Fight registrada ainda. Quando você viajar na Aeronave Skyfall, cada fala e
          ação do combate ficará arquivada aqui!
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {battleLogHistory.map((log) => (
              <button
                key={log.id}
                type="button"
                className={`btn btn-sm ${activeBossLog?.id === log.id ? 'btn-active' : ''}`}
                onClick={() => setSelectedBossLogId(log.id)}
              >
                {log.victory ? '✓' : '✗'} {log.bossName} (T{String(log.shiftNumber).padStart(2, '0')})
              </button>
            ))}
          </div>

          {activeBossLog && (
            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 10,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <div>
                  <strong>
                    {activeBossLog.bossName} "{activeBossLog.bossCodename}"
                  </strong>{' '}
                  • <span className="text-secondary">{activeBossLog.locationName}</span>
                </div>
                <span className={`badge ${activeBossLog.victory ? 'badge-emerald' : 'badge-rose'}`}>
                  {activeBossLog.victory ? 'Vitória' : 'Derrota'} • Turno{' '}
                  {String(activeBossLog.shiftNumber).padStart(2, '0')}
                </span>
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Esquadrão: {activeBossLog.participants.join(', ')}
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                  maxHeight: '50vh',
                  overflowY: 'auto',
                  paddingRight: 4,
                }}
              >
                {activeBossLog.lines.map((line) => (
                  <div
                    key={line.step}
                    style={{
                      padding: '6px 9px',
                      borderRadius: 6,
                      background:
                        line.side === 'boss'
                          ? 'rgba(244, 63, 94, 0.08)'
                          : line.side === 'system'
                            ? 'rgba(245, 158, 11, 0.08)'
                            : 'rgba(34, 211, 238, 0.06)',
                      borderLeft: `3px solid ${
                        line.side === 'boss'
                          ? 'var(--accent-rose)'
                          : line.side === 'system'
                            ? 'var(--accent-amber)'
                            : 'var(--accent-cyan)'
                      }`,
                      fontSize: '0.78rem',
                      lineHeight: 1.45,
                    }}
                  >
                    <span className="mono text-muted" style={{ marginRight: 6 }}>
                      #{line.step}
                    </span>
                    <strong>{line.actorName}:</strong> {line.message}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
