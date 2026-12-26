import { useState } from 'react';
import { VICA_SYNERGIES } from '../data/synergies';
import { getAffinityTier } from '../game/calculations/AgentStatsService';
import {
  buildScaledSynergyStats,
  computeScaledSynergyChance,
  getDynamicPairBonusMode,
  getSynergyLevelFromPoints,
} from '../game/calculations/SynergyService';
import { GAME_CONFIG } from '../game/config/gameConfig';
import {
  ALL_STAT_KEYS,
  STAT_LABELS,
  type AgentState,
  type RelationshipPresetKind,
  type SocialIntelligenceState,
} from '../game/models/types';
import {
  buildPairConversation,
  type PairDialogueContext,
} from '../game/systems/PairDialogueBuilder';
import { getPairAffinity, getPairAffinityKey } from '../game/systems/ProgressionService';
import {
  computePairPersonalityCompatibility,
  computeRomanceStage,
  evaluateRomanceEligibility,
  getCanonicalFamilyBond,
  isExclusiveRomancePair,
} from '../game/systems/RomanceService';
import { HeroAvatarPlaceholder } from './HeroAvatarPlaceholder';

interface AffinityModalProps {
  agents: AgentState[];
  pairAffinities: Record<string, number>;
  social?: SocialIntelligenceState;
  onSetPairRelationship?: (
    heroAId: string,
    heroBId: string,
    preset: RelationshipPresetKind,
    forceOverride?: boolean,
  ) => { ok: boolean; message: string; rejectionLine?: string };
  onInjectPairTestDialogue?: (
    heroAId: string,
    heroBId: string,
    context: PairDialogueContext,
    variationIndex?: number,
  ) => boolean;
  onClose: () => void;
}

const STYLE_DESC: Record<string, string> = {
  agent_eddie: 'Cadência Sonora (-15% deslocamento da equipe)',
  agent_yuriko: 'Tática Anti-Super (+8% vs Super-Humanos ou +1 Combate)',
  agent_sofia: 'Proteção Espectral (Nick ganha imunidade a ferimento na missão)',
  agent_trevor: 'Leitura Militar (+1 Intelecto)',
  agent_frostbite: 'Teias de Gelo (-15% deslocamento)',
  agent_reaver: 'Instinto Predador (+2 Combate)',
};

const ELIG_REASON_LABELS: Record<string, string> = {
  canonical_exclusive: '🔒 Par Exclusivo Canônico',
  organic_compatible: '✨ Compatível para Romance',
  symbiont_flirt: '👾 Química pelo Simbionte',
  exclusive_locked: '🚫 Bloqueado (Exclusividade Canônica)',
  orientation_mismatch: '🚫 Bloqueado (Orientação)',
  background_incompatible: '🚫 Restrito (Vínculo/Background)',
};

export function AffinityModal({
  agents,
  pairAffinities,
  social,
  onSetPairRelationship,
  onInjectPairTestDialogue,
  onClose,
}: AffinityModalProps) {
  const nick = agents.find((a) => a.id === 'agent_nick');
  const editorUnlocked = Boolean(social?.relationshipEditorUnlocked);

  const [heroAId, setHeroAId] = useState<string>(agents[0]?.id ?? '');
  const [heroBId, setHeroBId] = useState<string>(agents[1]?.id ?? agents[0]?.id ?? '');
  const [forceOverride, setForceOverride] = useState<boolean>(true);
  const [previewContext, setPreviewContext] = useState<PairDialogueContext | 'rejection'>('radio');
  const [variationIdx, setVariationIdx] = useState<number>(0);
  const [editorFeedback, setEditorFeedback] = useState<{
    ok: boolean;
    message: string;
    rejectionLine?: string;
  } | null>(null);

  const pairs: Array<{ a: AgentState; b: AgentState; pts: number }> = [];
  for (let i = 0; i < agents.length; i++) {
    for (let j = i + 1; j < agents.length; j++) {
      const a = agents[i];
      const b = agents[j];
      pairs.push({ a, b, pts: getPairAffinity(pairAffinities, a.id, b.id) });
    }
  }
  pairs.sort((x, y) => y.pts - x.pts);

  const selA = agents.find((a) => a.id === heroAId) ?? agents[0];
  const selB =
    agents.find((a) => a.id === heroBId && a.id !== selA?.id) ??
    agents.find((a) => a.id !== selA?.id);
  const selPairKey = selA && selB ? getPairAffinityKey(selA.id, selB.id) : '';
  const selRel = selPairKey ? social?.heroPairs?.[selPairKey] : undefined;
  const selPts = selA && selB ? getPairAffinity(pairAffinities, selA.id, selB.id) : 0;
  const noBounds = Boolean(social?.noRomanceBounds);
  const selStage =
    selA && selB ? computeRomanceStage(selA, selB, selRel, selPts, noBounds) : 'none';
  const selCanonicalElig =
    selA && selB ? evaluateRomanceEligibility(selA, selB, false) : null;
  const selFamily = selA && selB ? getCanonicalFamilyBond(selA.id, selB.id) : null;

  const previewConv =
    selA && selB
      ? buildPairConversation(selA, selB, {
          relation: selRel,
          affinityPoints: selPts,
          romanceStage: selStage,
          noBounds,
          context: previewContext === 'rejection' ? 'radio' : previewContext,
          callTitle: 'Ocorrência de Teste Tático',
          variationIndex: variationIdx,
          forceRejectionPreview: previewContext === 'rejection',
        })
      : null;

  const applyPreset = (preset: RelationshipPresetKind) => {
    if (!selA || !selB || !onSetPairRelationship) return;
    const res = onSetPairRelationship(selA.id, selB.id, preset, forceOverride);
    setEditorFeedback(res);
    setPreviewContext('radio');
    setVariationIdx((v) => v + 1);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="affinity-title">
      <div className="modal-card" style={{ maxWidth: 860 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span className="badge badge-amber">Sinergias, Química & Relacionamentos</span>
            <h2 id="affinity-title" className="modal-title" style={{ marginTop: 6 }}>
              Vínculos da Equipe, Sinergias & Romance
            </h2>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Fechar">
            ✕ Fechar
          </button>
        </div>

        {/* SELETOR & TESTADOR DE RELACIONAMENTOS (liberado por código operacional) */}
        {editorUnlocked && selA && selB && onSetPairRelationship && (
          <section
            style={{
              background: 'rgba(244, 63, 94, 0.08)',
              border: '1px solid rgba(244, 63, 94, 0.45)',
              borderRadius: 12,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <strong style={{ fontSize: '0.88rem', color: '#fda4af' }}>
                💘 Seletor de Relacionamento & Testador de Diálogos
              </strong>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {selCanonicalElig && (
                  <span className="badge badge-muted">
                    {ELIG_REASON_LABELS[selCanonicalElig.reason] ?? selCanonicalElig.reason}
                  </span>
                )}
                {selFamily && <span className="badge badge-cyan">🧬 Vínculo Familiar</span>}
                {selStage === 'dating' ? (
                  <span className="badge badge-rose">❤️ Namorando</span>
                ) : selStage === 'spark' ? (
                  <span className="badge badge-violet">💘 Clima Romântico</span>
                ) : (
                  <span className="badge badge-muted">Sem Romance Ativo</span>
                )}
              </div>
            </div>

            {/* Seleção do Par */}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                className="dispatch-slot-select"
                style={{ flex: '1 1 180px' }}
                value={selA.id}
                onChange={(e) => {
                  setHeroAId(e.target.value);
                  setEditorFeedback(null);
                  setVariationIdx(0);
                }}
                aria-label="Selecionar Herói A"
              >
                {agents.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.codename} ({ag.name})
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="btn btn-sm"
                title="Inverter ordem do par"
                onClick={() => {
                  const prevA = selA.id;
                  setHeroAId(selB.id);
                  setHeroBId(prevA);
                  setVariationIdx((v) => v + 1);
                }}
              >
                ⇄
              </button>

              <select
                className="dispatch-slot-select"
                style={{ flex: '1 1 180px' }}
                value={selB.id}
                onChange={(e) => {
                  setHeroBId(e.target.value);
                  setEditorFeedback(null);
                  setVariationIdx(0);
                }}
                aria-label="Selecionar Herói B"
              >
                {agents
                  .filter((ag) => ag.id !== selA.id)
                  .map((ag) => (
                    <option key={ag.id} value={ag.id}>
                      {ag.codename} ({ag.name})
                    </option>
                  ))}
              </select>
            </div>

            {/* Botões de Preset de Relacionamento */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" className="btn btn-sm" onClick={() => applyPreset('neutral')}>
                🤝 Neutro
              </button>
              <button type="button" className="btn btn-sm btn-danger" onClick={() => applyPreset('rivalry')}>
                ⚡ Rivalidade
              </button>
              <button type="button" className="btn btn-sm btn-emerald" onClick={() => applyPreset('best_friends')}>
                ✨ Melhores Amigos (100%)
              </button>
              <button type="button" className="btn btn-sm btn-amber" onClick={() => applyPreset('spark')}>
                💘 Clima (Spark)
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => applyPreset('dating')}>
                ❤️ Namorando
              </button>

              <label
                style={{
                  marginLeft: 'auto',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: '0.73rem',
                  color: 'var(--text-secondary)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={forceOverride}
                  onChange={(e) => setForceOverride(e.target.checked)}
                />
                Forçar mesmo se restrito
              </label>
            </div>

            {editorFeedback && (
              <div
                className={`banner ${editorFeedback.ok ? 'banner-emerald' : 'banner-warning'}`}
                style={{ padding: '6px 10px', fontSize: '0.76rem', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
              >
                <span>{editorFeedback.message}</span>
                {editorFeedback.rejectionLine && (
                  <span style={{ color: '#fde68a', fontStyle: 'italic' }}>
                    {editorFeedback.rejectionLine}
                  </span>
                )}
              </div>
            )}

            {/* Prévia Instantânea de Diálogos Entre o Par */}
            {previewConv && (
              <div
                style={{
                  background: 'rgba(7, 11, 18, 0.72)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${previewContext === 'radio' ? 'btn-active' : ''}`}
                      onClick={() => setPreviewContext('radio')}
                    >
                      📡 Rádio
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${previewContext === 'dispatch' ? 'btn-active' : ''}`}
                      onClick={() => setPreviewContext('dispatch')}
                    >
                      🚀 Despacho
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${previewContext === 'break' ? 'btn-active' : ''}`}
                      onClick={() => setPreviewContext('break')}
                    >
                      🏛 Intervalo
                    </button>
                    {selCanonicalElig && !selCanonicalElig.eligible && (
                      <button
                        type="button"
                        className={`btn btn-sm ${previewContext === 'rejection' ? 'btn-active' : ''}`}
                        onClick={() => setPreviewContext('rejection')}
                      >
                        🚫 Recusa Canônica
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setVariationIdx((v) => v + 1)}
                    >
                      🔄 Outra Fala
                    </button>
                    {onInjectPairTestDialogue && previewContext !== 'rejection' && (
                      <button
                        type="button"
                        className="btn btn-sm btn-emerald"
                        onClick={() =>
                          onInjectPairTestDialogue(selA.id, selB.id, previewContext, variationIdx)
                        }
                      >
                        📡 Enviar pro Rádio
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                  {previewConv.title} • <span style={{ color: '#fda4af' }}>{previewConv.badge}</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {previewConv.lines.map((line, idx) => {
                    const speakerAgent = agents.find((a) => a.id === line.speakerId);
                    return (
                      <div
                        key={`${line.speakerId}_${idx}`}
                        style={{
                          display: 'flex',
                          gap: 8,
                          alignItems: 'flex-start',
                          background: 'rgba(15, 23, 42, 0.72)',
                          borderLeft: `3px solid ${line.accentColor}`,
                          borderRadius: 6,
                          padding: '7px 9px',
                          fontSize: '0.8rem',
                          lineHeight: 1.45,
                        }}
                      >
                        {speakerAgent && <HeroAvatarPlaceholder agent={speakerAgent} size={28} />}
                        <div>
                          <strong style={{ color: line.accentColor }}>{line.speakerName}:</strong>{' '}
                          <span>{line.text}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}

        <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Os heróis precisam se conhecer primeiro em missões, rádio e conversas para desbloquear
          sinergias (<strong>{GAME_CONFIG.affinity.duoComboTier1Min}+ pts</strong>). A química de
          personalidade acelera o vínculo e escala o bônus — sempre concedendo{' '}
          <strong>OU Taxa de Acerto OU Atributos</strong> (nunca ambos, com limite máximo de{' '}
          <strong>+3 atributos</strong>).
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 8 }}>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: '8px 10px', fontSize: '0.75rem' }}>
            <strong style={{ color: '#fcd34d' }}>
              ★ Sinergia Nv.1 ({GAME_CONFIG.affinity.duoComboTier1Min}+ pts)
            </strong>
            <div style={{ color: 'var(--text-secondary)', marginTop: 3 }}>
              +1 atributo <strong>OU</strong> +8% taxa de acerto.
            </div>
          </div>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: '8px 10px', fontSize: '0.75rem' }}>
            <strong style={{ color: '#38bdf8' }}>
              ✦ Sinergia Nv.2 ({GAME_CONFIG.affinity.duoComboTier2Min}+ pts)
            </strong>
            <div style={{ color: 'var(--text-secondary)', marginTop: 3 }}>
              +2 atributos <strong>OU</strong> +12% a +14% chance (conforme química).
            </div>
          </div>
          <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 8, padding: '8px 10px', fontSize: '0.75rem' }}>
            <strong style={{ color: '#34d399' }}>
              💎 Sinergia Nv.3 ({GAME_CONFIG.affinity.duoComboTier3Min}+ pts)
            </strong>
            <div style={{ color: 'var(--text-secondary)', marginTop: 3 }}>
              +3 atributos (máx.) <strong>OU</strong> +16% a +18% chance.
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
            <strong>★ Passiva Exclusiva do Touchdown (Nv.1+):</strong> Nick copia atributos e estilo
            do aliado com maior afinidade na missão (25+ = 20% top stat; 50+ = 35% + estilo; 75+ =
            50% top 2 stats).
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 340, overflowY: 'auto', paddingRight: 4 }}>
          {pairs.map(({ a, b, pts }) => {
            const pairKey = getPairAffinityKey(a.id, b.id);
            const rel = social?.heroPairs?.[pairKey];
            const compat = computePairPersonalityCompatibility(a.id, b.id, rel);
            const synLevel = getSynergyLevelFromPoints(pts);
            const romanceStage = computeRomanceStage(a, b, rel, pts, noBounds);
            const isExclCouple = !noBounds && isExclusiveRomancePair(a.id, b.id);

            const namedSyn = VICA_SYNERGIES.find(
              (s) =>
                s.requiredAgentIds.length === 2 &&
                s.requiredAgentIds.includes(a.id) &&
                s.requiredAgentIds.includes(b.id) &&
                (s.effect.successChanceFlat ?? 0) >= 0,
            );
            const mode = namedSyn?.effect.bonusMode ?? getDynamicPairBonusMode(a.id, b.id);

            let bonusPreviewText = `Bloqueada (desbloqueia em ${GAME_CONFIG.affinity.duoComboTier1Min} pts • ${
              mode === 'stats' ? '+1 atributo' : '+8% chance'
            })`;
            if (synLevel !== 0) {
              if (mode === 'stats') {
                const pStat = namedSyn?.effect.primaryStat ?? 'combat';
                const sStat = namedSyn?.effect.secondaryStat ?? 'vigor';
                const statsMap = buildScaledSynergyStats(synLevel, pStat, sStat);
                const parts = ALL_STAT_KEYS.filter((k) => (statsMap[k] ?? 0) > 0).map(
                  (k) => `+${statsMap[k]} ${STAT_LABELS[k]}`,
                );
                bonusPreviewText = `Ativa (Atributos): ${parts.join(', ')}`;
              } else {
                const pct = Math.round(
                  computeScaledSynergyChance(synLevel, compat.chanceChemistryBonus) * 100,
                );
                bonusPreviewText = `Ativa (Taxa de Acerto): +${pct}% de chance`;
              }
            }

            const includesNick = a.id === 'agent_nick' || b.id === 'agent_nick';
            const nickPartner = a.id === 'agent_nick' ? b : a;
            const nickTier = includesNick ? getAffinityTier(pts) : null;

            return (
              <div
                key={`${a.id}_${b.id}`}
                style={{
                  background: 'var(--bg-card)',
                  border: `1px solid ${
                    romanceStage === 'dating'
                      ? 'rgba(244, 63, 94, 0.55)'
                      : 'var(--border-subtle)'
                  }`,
                  borderRadius: 10,
                  padding: '10px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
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
                    {romanceStage === 'dating' && (
                      <span className="badge badge-rose">
                        ❤️ Namorando{isExclCouple ? ' • Exclusivo' : ''}
                      </span>
                    )}
                    {romanceStage === 'spark' && (
                      <span className="badge badge-violet">
                        💘 Clima Romântico{isExclCouple ? ' • Exclusivo' : ''}
                      </span>
                    )}
                    {romanceStage === 'none' && isExclCouple && (
                      <span className="badge badge-muted">🔒 Par Exclusivo</span>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {editorUnlocked && (
                      <button
                        type="button"
                        className="btn btn-sm btn-amber"
                        onClick={() => {
                          setHeroAId(a.id);
                          setHeroBId(b.id);
                          setEditorFeedback(null);
                          setVariationIdx(0);
                        }}
                      >
                        💘 Selecionar / Testar
                      </button>
                    )}
                    <span className="badge badge-muted">
                      {compat.label} ({compat.score}%)
                    </span>
                    {synLevel === 3 ? (
                      <span className="badge badge-emerald">💎 Sinergia Nv.3</span>
                    ) : synLevel === 2 ? (
                      <span className="badge badge-cyan">✦ Sinergia Nv.2</span>
                    ) : synLevel === 1 ? (
                      <span className="badge badge-amber">★ Sinergia Nv.1</span>
                    ) : (
                      <span className="badge badge-muted">🔒 Se conhecendo</span>
                    )}
                    <span className="mono" style={{ fontSize: '0.8rem' }}>
                      {pts} / {GAME_CONFIG.affinity.maxPoints}
                    </span>
                  </div>
                </div>

                <div style={{ fontSize: '0.74rem', color: synLevel > 0 ? 'var(--accent-emerald)' : 'var(--text-secondary)' }}>
                  {namedSyn ? <strong>{namedSyn.name}: </strong> : null}
                  {bonusPreviewText}
                </div>

                {includesNick && nickTier && (
                  <div style={{ fontSize: '0.72rem', color: '#fcd34d' }}>
                    Mimetismo Touchdown: <strong>Nv.{nickTier.level} ({nickTier.name})</strong> •{' '}
                    {STYLE_DESC[nickPartner.id] ?? 'Sintonia de Equipe'}
                  </div>
                )}

                <div className="progress-track" style={{ height: 6 }}>
                  <div
                    className="progress-fill"
                    style={{
                      width: `${pts}%`,
                      background:
                        romanceStage === 'dating'
                          ? '#f43f5e'
                          : synLevel >= 3
                            ? 'var(--accent-emerald)'
                            : synLevel === 2
                              ? 'var(--accent-cyan)'
                              : synLevel === 1
                                ? 'var(--accent-amber)'
                                : '#64748b',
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
