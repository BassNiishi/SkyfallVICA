import { STAT_LABELS, type MissionReport } from '../game/models/types';
import { LOYALTY_LABELS } from '../game/systems/SatisfactionService';

interface MissionReportModalProps {
  reports: MissionReport[];
  activeReportId: string | null;
  onSelectReport: (id: string) => void;
  onClose: () => void;
}

export function MissionReportModal({
  reports,
  activeReportId,
  onSelectReport,
  onClose,
}: MissionReportModalProps) {
  const selected = reports.find((r) => r.id === activeReportId) ?? reports[0] ?? null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <div className="modal-card" style={{ maxWidth: 760 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 id="report-title" className="modal-title">
            Relatórios de Operações VICA ({reports.length})
          </h2>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            ✕ Fechar
          </button>
        </div>

        {reports.length === 0 ? (
          <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-secondary)' }}>
            Nenhum relatório registrado ainda. Despache sua primeira equipe para receber o debrief!
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '210px 1fr', gap: 14 }}>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                maxHeight: 420,
                overflowY: 'auto',
                paddingRight: 4,
              }}
            >
              {reports.map((rep) => (
                <button
                  key={rep.id}
                  type="button"
                  className={`call-card ${selected?.id === rep.id ? 'selected' : ''}`}
                  style={{ padding: '8px 10px' }}
                  onClick={() => onSelectReport(rep.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                    <span className="call-code">{rep.callCode}</span>
                    <span
                      className={`badge ${
                        rep.outcome === 'resolved'
                          ? 'badge-emerald'
                          : rep.outcome === 'failed'
                            ? 'badge-rose'
                            : 'badge-amber'
                      }`}
                    >
                      {rep.outcome === 'resolved'
                        ? 'Sucesso'
                        : rep.outcome === 'failed'
                          ? 'Falha'
                          : 'Expirada'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', fontWeight: 600 }}>{rep.callTitle}</div>
                </button>
              ))}
            </div>

            {selected && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="call-code">{selected.callCode}</span>
                  <span
                    className={`badge ${
                      selected.outcome === 'resolved'
                        ? 'badge-emerald'
                        : selected.outcome === 'failed'
                          ? 'badge-rose'
                          : 'badge-amber'
                    }`}
                  >
                    {selected.outcome === 'resolved'
                      ? 'OCORRÊNCIA RESOLVIDA'
                      : selected.outcome === 'failed'
                        ? 'FALHA OPERACIONAL'
                        : 'OCORRÊNCIA EXPIRADA (MISSED)'}
                  </span>
                </div>

                <h3 style={{ margin: 0, fontSize: '1.02rem' }}>{selected.callTitle}</h3>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: '0.8rem' }}>
                  {selected.outcome !== 'missed' && (
                    <>
                      <span className="badge badge-cyan">
                        Chance: {Math.round(selected.displayedChance * 100)}%
                      </span>
                      <span className="badge badge-muted">
                        Cobertura: {Math.round(selected.coverage * 100)}%
                      </span>
                    </>
                  )}
                  <span className="badge badge-emerald">
                    Verba: {selected.rewardsGranted.credits >= 0 ? '+' : ''}$
                    {selected.rewardsGranted.credits}
                  </span>
                  <span className="badge badge-cyan">+{selected.rewardsGranted.xp} XP</span>
                  <span className="badge badge-muted">
                    Reputação: {selected.rewardsGranted.reputation >= 0 ? '+' : ''}
                    {selected.rewardsGranted.reputation}
                  </span>
                </div>

                {selected.complicationSummary && (
                  <div className="ability-mini" style={{ borderLeftColor: 'var(--accent-amber)' }}>
                    <strong>Complicação em Campo:</strong> {selected.complicationSummary}
                  </div>
                )}

                {selected.foreshadowNote && (
                  <div className="mimic-box" style={{ borderColor: '#facc15', background: 'rgba(250, 204, 21, 0.12)' }}>
                    <strong style={{ color: '#fef08a' }}>📋 Relato de Campo:</strong>
                    <span>{selected.foreshadowNote}</span>
                  </div>
                )}

                {selected.followUpTriggeredNote && (
                  <div className="mimic-box" style={{ borderColor: '#38bdf8', background: 'rgba(56, 189, 248, 0.12)' }}>
                    <strong style={{ color: '#bae6fd' }}>🔗 Continuação de Missão Disparada:</strong>
                    <span>{selected.followUpTriggeredNote}</span>
                  </div>
                )}

                {selected.activeSynergies.length > 0 && (
                  <div className="ability-mini" style={{ borderLeftColor: 'var(--accent-emerald)' }}>
                    <strong>Sinergias ativadas:</strong> {selected.activeSynergies.join(', ')}
                  </div>
                )}

                {selected.agentEntries.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <strong style={{ fontSize: '0.8rem' }}>Desempenho dos Agentes</strong>
                    {selected.agentEntries.map((ag) => (
                      <div
                        key={ag.agentId}
                        style={{
                          background: 'var(--bg-card)',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: 8,
                          padding: '8px 10px',
                          fontSize: '0.78rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                          <span>
                            <strong>{ag.codename}</strong> • +{ag.xpGained} XP{' '}
                            {ag.leveledUp && (
                              <span className="badge badge-amber">
                                SUBIU PARA NV.{ag.newLevel}
                                {ag.randomStatsGained && ag.randomStatsGained.length > 0
                                  ? ` (🎲 +1 ${ag.randomStatsGained.map((k) => STAT_LABELS[k]).join(', ')})`
                                  : ' (+1 PONTO)'}
                                !
                              </span>
                            )}
                          </span>
                          <span>
                            <span
                              className={`badge ${
                                ag.newLoyaltyTier === 'loyal'
                                  ? 'badge-emerald'
                                  : ag.newLoyaltyTier === 'stable'
                                    ? 'badge-cyan'
                                    : ag.newLoyaltyTier === 'discontent'
                                      ? 'badge-amber'
                                      : 'badge-rose'
                              }`}
                            >
                              Moral {ag.satisfactionDelta >= 0 ? `+${ag.satisfactionDelta}` : ag.satisfactionDelta}{' '}
                              → {LOYALTY_LABELS[ag.newLoyaltyTier]} ({ag.newSatisfaction}%)
                            </span>
                          </span>
                        </div>

                        {ag.unlockedAbilities.length > 0 && (
                          <div style={{ color: '#6ee7b7', fontWeight: 600 }}>
                            🔓 Nova habilidade desbloqueada: {ag.unlockedAbilities.join(', ')}
                          </div>
                        )}

                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          {ag.injuryPreventedByAbility && (
                            <span className="badge badge-cyan">Ferimento Evitado!</span>
                          )}
                          {ag.injuryApplied && (
                            <span className="badge badge-rose">
                              {ag.newInjuryLevel >= 2 ? 'INCAPACITADO' : 'FERIDO (-1 stats)'}
                            </span>
                          )}
                          {ag.restDurationSec > 0 && (
                            <span className="text-muted">Descanso: {ag.restDurationSec}s</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {selected.affinityChanges.length > 0 && (
                  <div className="mimic-box">
                    <strong style={{ color: '#fcd34d' }}>★ Evolução de Afinidade da Equipe</strong>
                    {selected.affinityChanges.map((af) => (
                      <div key={`${af.fromAgentId}_${af.toAgentId}`}>
                        <strong>{af.fromCodename ?? af.fromAgentId}</strong> ↔{' '}
                        <strong>{af.toCodename}</strong>: +{af.delta} pts ({af.newValue}/100)
                        {af.newTier > af.previousTier && (
                          <span className="badge badge-emerald" style={{ marginLeft: 6 }}>
                            NOVO NÍVEL {af.newTier}!
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {selected.outcome === 'missed' && (
                  <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    O prazo expirou antes da conclusão. Ocorrências expiradas custam reputação da
                    VICA e reduzem a satisfação de heróis que se voluntariaram para elas.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Voltar à Central
          </button>
        </div>
      </div>
    </div>
  );
}
