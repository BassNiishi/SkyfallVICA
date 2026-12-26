import { useState } from 'react';
import {
  ALL_STAT_KEYS,
  STAT_SHORT_LABELS,
  type AgentState,
  type CampaignState,
} from '../game/models/types';
import { computeFacilityBonuses } from '../game/systems/FacilityService';
import { getLoyaltyTier, LOYALTY_LABELS } from '../game/systems/SatisfactionService';
import { HeroAvatarPlaceholder } from './HeroAvatarPlaceholder';

interface ShiftRosterSelectorModalProps {
  state: CampaignState;
  targetShiftNumber: number;
  onConfirm: (selectedHeroIds: string[]) => void;
  onCancel: () => void;
}

export function ShiftRosterSelectorModal({
  state,
  targetShiftNumber,
  onConfirm,
  onCancel,
}: ShiftRosterSelectorModalProps) {
  const bonuses = computeFacilityBonuses(state.facilities);
  const maxHeroes = bonuses.maxHeroesPerShift;

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const healthy = state.agents.filter((a) => a.injuryLevel < 2).map((a) => a.id);
    return (healthy.length > 0 ? healthy : state.agents.map((a) => a.id)).slice(0, maxHeroes);
  });

  const toggleHero = (heroId: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(heroId)) {
        return prev.filter((id) => id !== heroId);
      }
      if (prev.length >= maxHeroes) return prev;
      return [...prev, heroId];
    });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shift-roster-title"
    >
      <div className="modal-card" style={{ maxWidth: 780 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <span className="badge badge-cyan">
              ESCALAÇÃO DO TURNO {String(targetShiftNumber).padStart(2, '0')}
            </span>
            <h2 id="shift-roster-title" className="modal-title" style={{ marginTop: 6 }}>
              Selecione os Heróis Ativos ({selectedIds.length}/{maxHeroes})
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              Apenas os heróis escolhidos aparecerão no elenco operacional e poderão se oferecer para
              missões neste turno. Heróis na reserva descansam
              {bonuses.offlineXpPerShift > 0
                ? ` e ganham +${bonuses.offlineXpPerShift} XP automático na Arena Off-Turno!`
                : ' (construa a Arena Off-Turno para ganharem XP fora da escala).'}
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={onCancel}>
            ✕
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))',
            gap: 8,
            maxHeight: '55vh',
            overflowY: 'auto',
            paddingRight: 4,
          }}
        >
          {state.agents.map((agent: AgentState) => {
            const isSel = selectedIds.includes(agent.id);
            const isDowned = agent.injuryLevel >= 2;
            const loyalty = getLoyaltyTier(agent.satisfaction);
            const emo = state.social?.emotions?.[agent.id];
            const disabled = !isSel && (selectedIds.length >= maxHeroes || isDowned);

            return (
              <button
                key={agent.id}
                type="button"
                className={`hero-card ${isSel ? 'selected' : ''}`}
                disabled={disabled}
                onClick={() => toggleHero(agent.id)}
                style={{
                  textAlign: 'left',
                  opacity: isDowned ? 0.55 : isSel ? 1 : 0.85,
                  borderColor: isSel ? agent.portraitPlaceholder.accentColor : undefined,
                }}
              >
                <div className="hero-card-top">
                  <HeroAvatarPlaceholder agent={agent} size={40} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '0.84rem',
                        color: agent.portraitPlaceholder.accentColor,
                      }}
                    >
                      {agent.codename}
                    </div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                      Nv.{agent.level} • {LOYALTY_LABELS[loyalty]} ({agent.satisfaction}%)
                    </div>
                    {emo && (
                      <div style={{ fontSize: '0.65rem', color: 'var(--text-secondary)' }}>
                        Humor: {emo.mood}
                      </div>
                    )}
                  </div>
                  <span className={`badge ${isSel ? 'badge-emerald' : 'badge-muted'}`}>
                    {isDowned ? 'Incap.' : isSel ? '✓ Ativo' : 'Reserva'}
                  </span>
                </div>

                <div className="hero-stats-grid" style={{ marginTop: 4 }}>
                  {ALL_STAT_KEYS.map((k) => (
                    <div key={k} className="stat-chip">
                      <span className="stat-chip-label">{STAT_SHORT_LABELS[k]}</span>
                      <span className="stat-chip-val">{agent.stats[k]}</span>
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            paddingTop: 6,
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
            {state.agents.length - selectedIds.length} herói(s) ficarão na reserva da Base VICA.
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onCancel}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={selectedIds.length === 0}
              onClick={() => onConfirm(selectedIds)}
            >
              ▶ Iniciar Turno {String(targetShiftNumber).padStart(2, '0')} ({selectedIds.length} Heróis)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
