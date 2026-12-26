import { getAffinityTier } from '../game/calculations/AgentStatsService';
import { GAME_CONFIG } from '../game/config/gameConfig';
import type { AgentState } from '../game/models/types';
import { getPairAffinity } from '../game/systems/ProgressionService';
import { HeroAvatarPlaceholder } from './HeroAvatarPlaceholder';

interface AffinityModalProps {
  agents: AgentState[];
  pairAffinities: Record<string, number>;
  onClose: () => void;
}

const STYLE_DESC: Record<string, string> = {
  agent_eddie: 'Cadência Sonora (-15% deslocamento da equipe)',
  agent_yuriko: 'Tática Anti-Super (+8% vs Super-Humanos ou +1 Combate)',
  agent_sofia: 'Proteção Espectral (Nick ganha imunidade a ferimento na missão)',
  agent_trevor: 'Leitura Militar (+1 Intelecto e +5% chance de sucesso)',
  agent_frostbite: 'Teias de Gelo (-15% deslocamento e +1 Agilidade)',
  agent_reaver: 'Instinto Predador (+2 Combate)',
};

export function AffinityModal({ agents, pairAffinities, onClose }: AffinityModalProps) {
  const nick = agents.find((a) => a.id === 'agent_nick');

  // Montar todos os pares do elenco atual ordenados por afinidade
  const pairs: Array<{ a: AgentState; b: AgentState; pts: number }> = [];
  for (let i = 0; i < agents.length; i++) {
    for (let j = i + 1; j < agents.length; j++) {
      const a = agents[i];
      const b = agents[j];
      pairs.push({ a, b, pts: getPairAffinity(pairAffinities, a.id, b.id) });
    }
  }
  pairs.sort((x, y) => y.pts - x.pts);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="affinity-title">
      <div className="modal-card" style={{ maxWidth: 780 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span className="badge badge-amber">Afinidade Universal & Skills em Conjunto</span>
            <h2 id="affinity-title" className="modal-title" style={{ marginTop: 6 }}>
              Vínculos da Equipe & Técnicas Combinadas
            </h2>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Fechar">
            ✕ Fechar
          </button>
        </div>

        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          <strong>Todos os heróis</strong> desenvolvem afinidade entre si ao concluir missões juntos
          (+{GAME_CONFIG.affinity.gainOnSuccess} em sucesso, +{GAME_CONFIG.affinity.gainOnFailure}{' '}
          em falha, +{GAME_CONFIG.affinity.gainOnBossVictory} em Boss) e nas{' '}
          <strong>conversas entre turnos</strong>. Afinidade alta libera{' '}
          <strong>Skills em Conjunto (Combo)</strong> automaticamente quando a dupla atua lado a lado!
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: '8px 10px', fontSize: '0.76rem' }}>
            <strong style={{ color: '#fcd34d' }}>
              ★ Combo Nv.1 — Sincronia ({GAME_CONFIG.affinity.duoComboTier1Min}+ pts)
            </strong>
            <div style={{ color: 'var(--text-secondary)', marginTop: 3 }}>
              +1 no melhor atributo da dupla e +4% de chance quando escalados juntos (+8% dano em Boss).
            </div>
          </div>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: '8px 10px', fontSize: '0.76rem' }}>
            <strong style={{ color: '#34d399' }}>
              ✦ Combo Nv.2 — Técnica Combinada ({GAME_CONFIG.affinity.duoComboTier2Min}+ pts)
            </strong>
            <div style={{ color: 'var(--text-secondary)', marginTop: 3 }}>
              +1 no atributo principal, -8% tempo de execução e +7% de chance (+bônus ampliado em Boss).
            </div>
          </div>
        </div>

        {nick && (
          <div
            className="mimic-box"
            style={{
              borderColor: 'rgba(245, 158, 11, 0.4)',
              background: 'rgba(245, 158, 11, 0.08)',
              fontSize: '0.78rem',
            }}
          >
            <strong>★ Passiva Exclusiva do Touchdown (Nv.1+):</strong> Nick também copia atributos e
            estilo do aliado com maior afinidade na missão (25+ = 25% top stat; 50+ = 50% + estilo +
            contém insubordinação; 75+ = 75% top 2 stats).
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 360, overflowY: 'auto', paddingRight: 4 }}>
          {pairs.map(({ a, b, pts }) => {
            const comboTier =
              pts >= GAME_CONFIG.affinity.duoComboTier2Min
                ? 2
                : pts >= GAME_CONFIG.affinity.duoComboTier1Min
                  ? 1
                  : 0;
            const includesNick = a.id === 'agent_nick' || b.id === 'agent_nick';
            const nickPartner = a.id === 'agent_nick' ? b : a;
            const nickTier = includesNick ? getAffinityTier(pts) : null;

            return (
              <div
                key={`${a.id}_${b.id}`}
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  padding: '10px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <HeroAvatarPlaceholder agent={a} size={34} />
                    <span
                      style={{
                        fontWeight: 700,
                        fontSize: '0.84rem',
                        color: a.portraitPlaceholder.accentColor,
                      }}
                    >
                      {a.codename}
                    </span>
                    <span className="text-muted">⇄</span>
                    <HeroAvatarPlaceholder agent={b} size={34} />
                    <span
                      style={{
                        fontWeight: 700,
                        fontSize: '0.84rem',
                        color: b.portraitPlaceholder.accentColor,
                      }}
                    >
                      {b.codename}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    {comboTier === 2 ? (
                      <span className="badge badge-emerald">✦ Combo Nv.2 Ativo</span>
                    ) : comboTier === 1 ? (
                      <span className="badge badge-cyan">★ Combo Nv.1 Ativo</span>
                    ) : (
                      <span className="badge badge-muted">Em formação</span>
                    )}
                    <span className="mono" style={{ fontSize: '0.8rem' }}>
                      {pts} / {GAME_CONFIG.affinity.maxPoints}
                    </span>
                  </div>
                </div>

                {includesNick && nickTier && (
                  <div style={{ fontSize: '0.72rem', color: '#fcd34d' }}>
                    Mimetismo Touchdown: <strong>Nv.{nickTier.level} ({nickTier.name})</strong> •{' '}
                    {STYLE_DESC[nickPartner.id] ?? 'Sintonia de Equipe (+4% chance)'}
                  </div>
                )}

                <div className="progress-track" style={{ height: 6 }}>
                  <div
                    className="progress-fill"
                    style={{
                      width: `${pts}%`,
                      background:
                        comboTier === 2
                          ? 'var(--accent-emerald)'
                          : comboTier === 1
                            ? 'var(--accent-cyan)'
                            : 'var(--accent-amber)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
