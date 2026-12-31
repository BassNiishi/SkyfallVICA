import { useEffect, useMemo, useRef, useState } from 'react';
import { type BossDefinition } from '../data/bosses';
import { ALL_VICA_HEROES } from '../data/heroes';
import { VICA_SYNERGIES } from '../data/synergies';
import { getInjuryAdjustedStats } from '../game/calculations/AgentStatsService';
import { isAgentSelectable } from '../game/calculations/TeamBuilder';
import {
  ALL_STAT_KEYS,
  STAT_SHORT_LABELS,
  type AgentState,
  type CampaignState,
  type FacilityLevels,
  type MissionReport,
  type SlotAssignment,
} from '../game/models/types';
import {
  simulateBossBattle,
  validateBossSquad,
  type BossBattleResult,
} from '../game/systems/BossBattleEngine';
import { getBossUnlockStatus, getCampaignBosses } from '../game/systems/CampaignEngine';
import { getLoyaltyTier, LOYALTY_LABELS } from '../game/systems/SatisfactionService';
import { runAutobattleSimulation } from '../game/autobattle/sim/AutobattleSimulator';
import type { AutobattleResult } from '../game/autobattle/types';
import { BossAutobattleArena } from './BossAutobattleArena';
import { HeroAvatarPlaceholder } from './HeroAvatarPlaceholder';

interface AerovaneSkyfallScreenProps {
  campaignState: CampaignState;
  agents: AgentState[];
  facilities: FacilityLevels;
  onCompleteBattle: (boss: BossDefinition, result: BossBattleResult) => MissionReport;
  onReturnToDispatch: () => void;
}

function renderBossIcon(boss: BossDefinition) {
  switch (boss.iconType) {
    case 'flame':
      return (
        <g>
          <path
            d="M48 10 C58 24 72 34 70 54 C69 68 59 76 48 76 C37 76 27 68 26 54 C24 38 35 30 39 20 C41 28 45 22 48 10 Z"
            fill={boss.accentColor}
            fillOpacity="0.34"
            stroke={boss.accentColor}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M48 34 C54 43 60 50 58 60 C57 67 53 71 48 71 C43 71 39 67 38 60 C37 51 43 44 48 34 Z"
            fill="#fde047"
            fillOpacity="0.36"
            stroke="#fb923c"
            strokeWidth="1.8"
          />
        </g>
      );
    case 'shuriken':
      return (
        <path
          d="M48 12 L56 38 L82 46 L56 54 L48 80 L40 54 L14 46 L40 38 Z"
          fill={boss.accentColor}
          fillOpacity="0.28"
          stroke={boss.accentColor}
          strokeWidth="2.3"
        />
      );
    case 'gravity':
      return (
        <g stroke={boss.accentColor} strokeWidth="2.2" fill="none">
          <circle cx="48" cy="46" r="13" fill={boss.accentColor} fillOpacity="0.32" />
          <ellipse cx="48" cy="46" rx="30" ry="12" transform="rotate(-24 48 46)" />
          <ellipse cx="48" cy="46" rx="30" ry="12" transform="rotate(24 48 46)" />
        </g>
      );
    case 'claw':
      return (
        <g stroke={boss.accentColor} strokeWidth="3.2" strokeLinecap="round" fill="none">
          <path d="M24 70 Q32 40 44 16" />
          <path d="M42 74 Q50 42 60 18" />
          <path d="M60 68 Q68 44 76 26" />
        </g>
      );
    case 'spider':
      return (
        <g stroke={boss.accentColor} strokeWidth="2.2" fill="none" strokeLinecap="round">
          <circle cx="48" cy="48" r="13" fill={boss.accentColor} fillOpacity="0.34" />
          <circle cx="48" cy="31" r="7" fill={boss.accentColor} fillOpacity="0.4" />
          <path d="M36 42 L18 28 M35 48 L15 48 M37 54 L20 68 M60 42 L78 28 M61 48 L81 48 M59 54 L76 68" />
        </g>
      );
    case 'bomb':
      return (
        <g stroke={boss.accentColor} strokeWidth="2.3" fill="none">
          <circle cx="48" cy="52" r="20" fill={boss.accentColor} fillOpacity="0.28" />
          <path d="M48 32 Q54 20 64 16" strokeLinecap="round" />
          <circle cx="66" cy="16" r="4" fill="#fde047" stroke="#fb923c" />
        </g>
      );
    case 'gamepad':
      return (
        <g stroke={boss.accentColor} strokeWidth="2.2" fill="none">
          <rect x="20" y="30" width="56" height="32" rx="14" fill={boss.accentColor} fillOpacity="0.24" />
          <line x1="34" y1="40" x2="34" y2="52" />
          <line x1="28" y1="46" x2="40" y2="46" />
          <circle cx="60" cy="43" r="2.5" fill={boss.accentColor} />
          <circle cx="66" cy="49" r="2.5" fill={boss.accentColor} />
        </g>
      );
    case 'biohazard':
      return (
        <g stroke={boss.accentColor} strokeWidth="2.3" fill="none">
          <circle cx="48" cy="34" r="11" fill={boss.accentColor} fillOpacity="0.2" />
          <circle cx="37" cy="53" r="11" fill={boss.accentColor} fillOpacity="0.2" />
          <circle cx="59" cy="53" r="11" fill={boss.accentColor} fillOpacity="0.2" />
          <circle cx="48" cy="46" r="4" fill="#070b12" />
        </g>
      );
    case 'crosshair':
      return (
        <g stroke={boss.accentColor} strokeWidth="2.3" fill="none">
          <circle cx="48" cy="46" r="22" fill={boss.accentColor} fillOpacity="0.18" />
          <line x1="48" y1="14" x2="48" y2="34" />
          <line x1="48" y1="58" x2="48" y2="78" />
          <line x1="16" y1="46" x2="36" y2="46" />
          <line x1="60" y1="46" x2="80" y2="46" />
        </g>
      );
    case 'snowflake':
      return (
        <g stroke={boss.accentColor} strokeWidth="2.4" strokeLinecap="round">
          <line x1="48" y1="14" x2="48" y2="78" />
          <line x1="16" y1="46" x2="80" y2="46" />
          <line x1="26" y1="24" x2="70" y2="68" />
          <line x1="70" y1="24" x2="26" y2="68" />
          <circle cx="48" cy="46" r="7" fill={boss.accentColor} fillOpacity="0.3" />
        </g>
      );
    case 'sword':
      return (
        <g stroke={boss.accentColor} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <line x1="22" y1="72" x2="72" y2="18" />
          <line x1="30" y1="50" x2="46" y2="66" />
          <path d="M72 18 L60 22 L68 32 Z" fill={boss.accentColor} fillOpacity="0.4" />
        </g>
      );
    case 'circuit':
      return (
        <g stroke={boss.accentColor} strokeWidth="2.2" fill="none" strokeLinecap="round">
          <rect x="30" y="28" width="36" height="36" rx="6" fill={boss.accentColor} fillOpacity="0.2" />
          <circle cx="48" cy="46" r="7" fill={boss.accentColor} fillOpacity="0.45" />
          <line x1="48" y1="12" x2="48" y2="28" />
          <line x1="48" y1="64" x2="48" y2="80" />
          <line x1="14" y1="46" x2="30" y2="46" />
          <line x1="66" y1="46" x2="82" y2="46" />
        </g>
      );
    case 'bat':
      return (
        <path
          d="M14 44 Q28 26 38 40 L48 30 L58 40 Q68 26 82 44 Q68 50 60 64 L48 54 L36 64 Q28 50 14 44 Z"
          stroke={boss.accentColor}
          strokeWidth="2.2"
          fill={boss.accentColor}
          fillOpacity="0.32"
        />
      );
    case 'badge':
      return (
        <g stroke={boss.accentColor} strokeWidth="2.3" fill="none">
          <path
            d="M48 14 L72 24 V48 C72 62 61 72 48 78 C35 72 24 62 24 48 V24 Z"
            fill={boss.accentColor}
            fillOpacity="0.22"
          />
          <polygon
            points="48,29 52,41 64,41 54,48 58,60 48,53 38,60 42,48 32,41 44,41"
            fill={boss.accentColor}
            fillOpacity="0.55"
          />
        </g>
      );
    case 'bolt':
    default:
      return (
        <polygon
          points="54,10 26,52 46,52 40,86 70,42 50,42"
          fill={boss.accentColor}
          fillOpacity="0.28"
          stroke={boss.accentColor}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      );
  }
}

function BossCyberBanner({
  boss,
  variant = 'full',
}: {
  boss: BossDefinition;
  variant?: 'full' | 'mini';
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!boss.bannerPath || imgFailed) {
    return null;
  }

  const focusY = boss.bannerFocusY ?? 26;
  const frameBg = `linear-gradient(135deg, ${boss.accentColor} 0%, #f8fafc 20%, ${boss.accentColor} 52%, ${boss.secondaryColor} 100%)`;

  return (
    <div
      className={`cyber-boss-banner-frame ${variant === 'mini' ? 'mini' : ''}`}
      style={{
        background: frameBg,
        filter: `drop-shadow(0 0 ${variant === 'mini' ? 6 : 12}px ${boss.accentColor}99)`,
      }}
      title={`Banner oficial de ${boss.name} "${boss.codename}" (${boss.code})`}
    >
      <div className="cyber-boss-banner-inner">
        <img
          src={boss.bannerPath}
          alt={`Banner de chefão: ${boss.name} "${boss.codename}"`}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="cyber-boss-banner-img"
          style={{ objectPosition: `center ${focusY}%` }}
        />
        <div
          className="cyber-portrait-sheen"
          style={{
            boxShadow: `inset 0 0 ${variant === 'mini' ? 10 : 20}px ${boss.accentColor}66`,
          }}
          aria-hidden="true"
        />
        {variant === 'full' && (
          <div
            className="cyber-boss-banner-tag"
            style={{ color: '#f8fafc', borderColor: `${boss.accentColor}aa` }}
          >
            {boss.code} • {boss.codename.toUpperCase()}
          </div>
        )}
      </div>
    </div>
  );
}

function BossAvatarPlaceholder({ boss, size = 86 }: { boss: BossDefinition; size?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, flexShrink: 0 }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 96 96"
        role="img"
        aria-label={`Placeholder de boss: ${boss.name} ${boss.codename}`}
        style={{
          borderRadius: 14,
          border: `2px solid ${boss.accentColor}`,
          background: `linear-gradient(145deg, ${boss.secondaryColor}66, #070b12)`,
          boxShadow: `0 0 24px ${boss.accentColor}38`,
        }}
      >
        <defs>
          <pattern
            id={`boss-grid-${boss.id}`}
            width="10"
            height="10"
            patternUnits="userSpaceOnUse"
          >
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke={boss.accentColor} strokeOpacity="0.14" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="96" height="96" fill={`url(#boss-grid-${boss.id})`} />
        {renderBossIcon(boss)}
        <text
          x="48"
          y="55"
          textAnchor="middle"
          fill="#fefce8"
          fontFamily="Chakra Petch, sans-serif"
          fontWeight="700"
          fontSize="28"
        >
          {boss.initials}
        </text>
        <rect x="14" y="73" width="68" height="15" rx="4" fill="#070b12" fillOpacity="0.88" />
        <text
          x="48"
          y="83.5"
          textAnchor="middle"
          fill={boss.accentColor}
          fontFamily="JetBrains Mono, monospace"
          fontWeight="700"
          fontSize="9"
        >
          {boss.code}
        </text>
      </svg>
      <span
        style={{
          fontSize: '0.6rem',
          fontFamily: 'var(--font-mono)',
          color: 'var(--text-muted)',
        }}
      >
        [PLACEHOLDER BOSS]
      </span>
    </div>
  );
}

export function AerovaneSkyfallScreen({
  campaignState,
  agents,
  facilities,
  onCompleteBattle,
  onReturnToDispatch,
}: AerovaneSkyfallScreenProps) {
  const campaignBosses = useMemo(
    () => getCampaignBosses(campaignState),
    [campaignState.campaignBossLineup],
  );

  const defaultBossId = useMemo(() => {
    const firstActiveUnlocked = campaignBosses.find((b) => {
      const st = getBossUnlockStatus(campaignState, b);
      return st.unlocked && !st.defeated;
    });
    const firstUndefeated = campaignBosses.find((b) => !campaignState.defeatedBossIds.includes(b.id));
    return (firstActiveUnlocked ?? firstUndefeated ?? campaignBosses[0]).id;
  }, [campaignBosses, campaignState.defeatedBossIds.length, campaignState.shiftNumber]);

  const [selectedBossId, setSelectedBossId] = useState<string>(defaultBossId);
  const [assignments, setAssignments] = useState<SlotAssignment[]>([]);
  const [openPickerSlot, setOpenPickerSlot] = useState<number | null>(null);
  const [useAnimatedArena, setUseAnimatedArena] = useState<boolean>(true);
  const [animatedBattle, setAnimatedBattle] = useState<AutobattleResult | null>(null);
  const [battle, setBattle] = useState<BossBattleResult | null>(null);
  const [replayIndex, setReplayIndex] = useState(0);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2>(1);
  const [appliedReport, setAppliedReport] = useState<MissionReport | null>(null);
  const resultAppliedRef = useRef(false);

  const boss = useMemo(
    () => campaignBosses.find((b) => b.id === selectedBossId) ?? campaignBosses[0],
    [campaignBosses, selectedBossId],
  );
  const bossStatus = useMemo(
    () => getBossUnlockStatus(campaignState, boss),
    [campaignState, boss],
  );
  const unlocked = bossStatus.unlocked;
  const defeatedAlready = bossStatus.defeated;
  const unlockableHero = boss.unlocksHeroId
    ? ALL_VICA_HEROES.find((h) => h.id === boss.unlocksHeroId)
    : null;

  const agentMap = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);

  const handleSelectBoss = (bossId: string) => {
    if (battle || animatedBattle) return;
    setSelectedBossId(bossId);
    setAssignments([]);
    setOpenPickerSlot(null);
  };

  const bossRouteBar = (
    <section className="panel" style={{ gap: 10 }}>
      <div className="panel-header" style={{ paddingBottom: 8 }}>
        <div>
          <h2 className="panel-title">
            ✈ Aeronave Skyfall — {campaignState.campaignName} ({campaignState.defeatedBossIds.length}/
            {campaignBosses.length}
            {campaignState.campaignMode === 'random' ? '+ ∞' : ''} chefões derrotados)
          </h2>
          <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
            {campaignState.campaignMode === 'random'
              ? 'Modo Infinito Escalonável: novos chefões continuam surgindo a cada 3 turnos (T3, T6, T9, T12, T15, T18, T21+...) até enfrentar todos e além!'
              : 'Chefões liberam de 3 em 3 turnos (Turnos 3, 6, 9, 12, 15, 18) em sequência!'}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className={`btn btn-sm ${useAnimatedArena ? 'btn-active' : ''}`}
            title="Alterna entre a nova Arena Animada Pixel-Art e o modo clássico de texto"
            onClick={() => setUseAnimatedArena((v) => !v)}
          >
            {useAnimatedArena ? '🎮 Arena Animada: ON' : '📜 Modo Clássico: ON'}
          </button>
          <button type="button" className="btn btn-sm" onClick={onReturnToDispatch}>
            ← Voltar à Base VICA
          </button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: 8 }}>
        {campaignBosses.map((b) => {
          const st = getBossUnlockStatus(campaignState, b);
          const isSel = b.id === boss.id;
          return (
            <button
              key={b.id}
              type="button"
              className={`call-card ${isSel ? 'selected' : ''}`}
              style={{
                padding: '8px 10px',
                opacity: st.unlocked || st.defeated ? 1 : 0.72,
                borderLeft: `3px solid ${b.accentColor}`,
              }}
              onClick={() => handleSelectBoss(b.id)}
            >
              {b.bannerPath && <BossCyberBanner boss={b} variant="mini" />}
              <div className="call-card-top">
                <span className="call-code">{b.code} • T{b.unlockAtShift}</span>
                {st.defeated ? (
                  <span className="badge badge-emerald">✓ Derrotado</span>
                ) : st.unlocked ? (
                  <span className="badge badge-amber">✈ Liberado</span>
                ) : (
                  <span className="badge badge-muted">🔒 Turno {b.unlockAtShift}</span>
                )}
              </div>
              <div style={{ fontWeight: 700, fontSize: '0.82rem' }}>{b.name}</div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                📍 {b.locationName}
              </div>
              <div className="mono" style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                Até {b.maxParticipants} heróis • HP {b.maxHp}
                {b.unlocksHeroId ? ' • 🔓 Recrutável' : ''}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );

  // Limpa da seleção qualquer agente que deixou de estar disponível
  useEffect(() => {
    if (battle || animatedBattle) return;
    setAssignments((prev) => {
      const valid = prev.filter((item) => {
        const ag = agentMap.get(item.agentId);
        return ag ? isAgentSelectable(ag) : false;
      });
      if (valid.length === prev.length) return prev;
      return valid.map((item, idx) => ({ agentId: item.agentId, slot: idx }));
    });
  }, [agentMap, battle]);

  // Reprodução passo a passo da autobatalha
  useEffect(() => {
    if (!battle) return;
    const lastIdx = battle.timeline.length - 1;
    if (replayIndex >= lastIdx) {
      if (!resultAppliedRef.current) {
        resultAppliedRef.current = true;
        const rep = onCompleteBattle(boss, battle);
        setAppliedReport(rep);
      }
      return;
    }

    const delayMs = replaySpeed === 2 ? 260 : 620;
    const timer = window.setTimeout(() => {
      setReplayIndex((idx) => Math.min(lastIdx, idx + 1));
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [battle, replayIndex, replaySpeed, boss, onCompleteBattle]);

  const validation = useMemo(
    () => validateBossSquad(boss, assignments, agents, VICA_SYNERGIES, campaignState.pairAffinities),
    [boss, assignments, agents, campaignState.pairAffinities],
  );

  // Tela bloqueada antes de cumprir pré-requisitos do boss selecionado
  if (!unlocked) {
    const pct = Math.min(100, Math.round((campaignState.shiftNumber / Math.max(1, boss.unlockAtShift)) * 100));
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {bossRouteBar}
        <section className="panel" style={{ gap: 16 }}>
          <div className="panel-header">
            <div>
              <span className="badge badge-amber">🔒 Rota Bloqueada — Hangar da {boss.transportName}</span>
              <h2 className="panel-title" style={{ marginTop: 6, fontSize: '1.2rem' }}>
                ✈ {boss.transportName} — Destino: {boss.locationName}
              </h2>
            </div>
          </div>

          <div
            className="boss-locked-box"
            style={boss.bannerPath ? { flexDirection: 'column', alignItems: 'stretch' } : undefined}
          >
            {boss.bannerPath ? (
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <BossCyberBanner boss={boss} />
              </div>
            ) : (
              <BossAvatarPlaceholder boss={boss} size={96} />
            )}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <span className="badge badge-rose">Alvo {boss.code}: {boss.name} "{boss.codename}"</span>
                <h3 style={{ margin: '6px 0 4px', fontSize: '1.1rem' }}>
                  {boss.title} • Limite do Esquadrão: até {boss.maxParticipants} Heróis
                </h3>
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  {boss.description}
                </p>
              </div>

              <div className="banner banner-warning">
                <span>
                  🔒 <strong>Requisito para liberar esta rota:</strong> {bossStatus.lockReason}
                </span>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: '0.78rem' }}>
                {bossStatus.prerequisiteBossName && (
                  <span className={`badge ${bossStatus.prerequisiteMet ? 'badge-emerald' : 'badge-rose'}`}>
                    {bossStatus.prerequisiteMet ? '✓' : '✕'} Chefe anterior: {bossStatus.prerequisiteBossName}
                  </span>
                )}
                <span className={`badge ${bossStatus.shiftMet ? 'badge-emerald' : 'badge-amber'}`}>
                  {bossStatus.shiftMet ? '✓' : '⏳'} Turno exigido: Turno {String(boss.unlockAtShift).padStart(2, '0')}
                </span>
                {unlockableHero && (
                  <span className="badge badge-cyan">
                    🔓 Recompensa Especial: libera {unlockableHero.codename} para recrutamento!
                  </span>
                )}
              </div>

              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.8rem',
                    marginBottom: 4,
                  }}
                >
                  <strong>Progresso de Turnos até o confronto:</strong>
                  <span className="mono" style={{ color: 'var(--accent-amber)' }}>
                    Turno {String(campaignState.shiftNumber).padStart(2, '0')} / Turno{' '}
                    {String(boss.unlockAtShift).padStart(2, '0')}
                  </span>
                </div>
                <div className="progress-track" style={{ height: 10 }}>
                  <div
                    className="progress-fill"
                    style={{ width: `${pct}%`, background: 'var(--accent-amber)' }}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const handleToggleHero = (agentId: string) => {
    const exists = assignments.some((a) => a.agentId === agentId);
    if (exists) {
      setAssignments(
        assignments
          .filter((a) => a.agentId !== agentId)
          .sort((a, b) => a.slot - b.slot)
          .map((item, idx) => ({ agentId: item.agentId, slot: idx })),
      );
      return;
    }
    if (assignments.length >= boss.maxParticipants) return;
    const ag = agentMap.get(agentId);
    if (!ag || !isAgentSelectable(ag)) return;
    const usedSlots = new Set(assignments.map((a) => a.slot));
    let freeSlot = 0;
    while (usedSlots.has(freeSlot) && freeSlot < boss.maxParticipants) {
      freeSlot += 1;
    }
    setAssignments([...assignments, { agentId, slot: freeSlot }].sort((a, b) => a.slot - b.slot));
  };

  const handleMoveSlot = (slotIdx: number, delta: -1 | 1) => {
    const targetSlot = slotIdx + delta;
    if (targetSlot < 0 || targetSlot >= boss.maxParticipants) return;
    const next = assignments
      .map((item) => {
        if (item.slot === slotIdx) return { ...item, slot: targetSlot };
        if (item.slot === targetSlot) return { ...item, slot: slotIdx };
        return item;
      })
      .sort((a, b) => a.slot - b.slot);
    setAssignments(next);
  };

  const handleAutoFillSquad = () => {
    const selectable = agents.filter(isAgentSelectable);
    // Colocar Trevor no Slot 1 se disponível (ajuda com Comando Tático e disciplina!)
    const sorted = [...selectable].sort((a, b) => {
      if (a.id === 'agent_trevor') return -1;
      if (b.id === 'agent_trevor') return 1;
      const sumA = a.stats.combat + a.stats.vigor + a.stats.agility + a.stats.intellect;
      const sumB = b.stats.combat + b.stats.vigor + b.stats.agility + b.stats.intellect;
      return sumB - sumA;
    });
    const picked = sorted.slice(0, boss.maxParticipants);
    setAssignments(picked.map((ag, idx) => ({ agentId: ag.id, slot: idx })));
    setOpenPickerSlot(null);
  };

  const handleAssignHeroToSlot = (slotIdx: number, agentId: string) => {
    const withoutAgent = assignments.filter((a) => a.agentId !== agentId && a.slot !== slotIdx);
    const next = [...withoutAgent, { agentId, slot: slotIdx }].sort((a, b) => a.slot - b.slot);
    setAssignments(next);
    setOpenPickerSlot(null);
  };

  const handleStartBattle = () => {
    if (!validation.valid) return;
    resultAppliedRef.current = false;
    setAppliedReport(null);

    if (useAnimatedArena) {
      const seed = ((Date.now() ^ (campaignState.shiftNumber * 7919)) >>> 0) || 1337;
      const simResult = runAutobattleSimulation({
        heroes: agents,
        boss,
        seed,
        assignments,
        allRosterAgents: agents,
        facilities,
        pairAffinities: campaignState.pairAffinities,
        synergies: VICA_SYNERGIES,
        social: campaignState.social,
        trinityAlreadyDeceased: campaignState.trinityDeceased,
      });
      setAnimatedBattle(simResult);
      setBattle(null);
      return;
    }

    const result = simulateBossBattle(boss, assignments, agents, {
      facilities,
      synergies: VICA_SYNERGIES,
      pairAffinities: campaignState.pairAffinities,
      social: campaignState.social,
      trinityAlreadyDeceased: campaignState.trinityDeceased,
    });
    setBattle(result);
    setAnimatedBattle(null);
    setReplayIndex(0);
  };

  const handleFinishAnimatedBattle = () => {
    if (!animatedBattle || resultAppliedRef.current) return;
    resultAppliedRef.current = true;
    const rep = onCompleteBattle(boss, animatedBattle.legacyResult);
    setAppliedReport(rep);
  };

  const handleResetToPrep = () => {
    setBattle(null);
    setAnimatedBattle(null);
    setReplayIndex(0);
    setAppliedReport(null);
    resultAppliedRef.current = false;
    setAssignments([]);
  };

  // FASE 2 & 3 (NOVA ARENA ANIMADA PIXEL-ART 320x180)
  if (animatedBattle) {
    return (
      <BossAutobattleArena
        boss={boss}
        result={animatedBattle}
        appliedReport={appliedReport}
        onFinishPlayback={handleFinishAnimatedBattle}
        onReturnToDispatch={onReturnToDispatch}
        onResetToPrep={handleResetToPrep}
      />
    );
  }

  // FASE 2 & 3 (MODO CLÁSSICO ATRÁS DA FLAG)
  if (battle) {
    const currentFrame = battle.timeline[Math.min(replayIndex, battle.timeline.length - 1)];
    const isFinished = replayIndex >= battle.timeline.length - 1;
    const bossHpPct = Math.max(0, Math.min(100, (currentFrame.bossState.hp / currentFrame.bossState.maxHp) * 100));
    const visibleLog = battle.timeline.slice(0, replayIndex + 1).reverse();

    return (
      <section className="panel" style={{ gap: 14 }} aria-label="Arena de Autobatalha — Aerovane Skyfall">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="badge badge-amber">⚡ Autobatalha em Tempo Real</span>
            <h2 className="panel-title">
              ✈ {boss.transportName} → {boss.locationName} — vs {boss.name} "{boss.codename}"
            </h2>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {!isFinished && (
              <>
                <button
                  type="button"
                  className={`btn btn-sm ${replaySpeed === 1 ? 'btn-active' : ''}`}
                  onClick={() => setReplaySpeed(1)}
                >
                  1x
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${replaySpeed === 2 ? 'btn-active' : ''}`}
                  onClick={() => setReplaySpeed(2)}
                >
                  2x
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-amber"
                  onClick={() => setReplayIndex(battle.timeline.length - 1)}
                >
                  ⏭ Pular para o Resultado
                </button>
              </>
            )}
            {isFinished && (
              <button type="button" className="btn btn-sm" onClick={onReturnToDispatch}>
                ← Voltar à Central
              </button>
            )}
          </div>
        </div>

        {/* Card do Boss na Arena */}
        <div
          className={`boss-arena-header ${currentFrame.side === 'boss' ? 'acting-boss' : ''}`}
          style={boss.bannerPath ? { flexDirection: 'column', alignItems: 'stretch' } : undefined}
        >
          {boss.bannerPath ? (
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <BossCyberBanner boss={boss} />
            </div>
          ) : (
            <BossAvatarPlaceholder boss={boss} size={78} />
          )}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <strong style={{ fontSize: '1.1rem', color: boss.accentColor }}>
                  {boss.name} "{boss.codename}"
                </strong>{' '}
                <span className="text-secondary" style={{ fontSize: '0.82rem' }}>
                  • {boss.title}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {currentFrame.bossState.phase2 && (
                  <span className="badge badge-rose">⚡ FASE 2: SOBRECARGA</span>
                )}
                {currentFrame.bossState.antiSuperStacks > 0 && (
                  <span className="badge badge-violet">
                    Anti-Super x{currentFrame.bossState.antiSuperStacks}
                  </span>
                )}
                {currentFrame.bossState.vulnerableTurns > 0 && (
                  <span className="badge badge-amber">
                    Vulnerável (+20% dano)
                  </span>
                )}
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: 3 }}>
                <span>HP DO BOSS</span>
                <span className="mono" style={{ fontWeight: 700, color: boss.accentColor }}>
                  {currentFrame.bossState.hp} / {currentFrame.bossState.maxHp}
                </span>
              </div>
              <div className="progress-track" style={{ height: 12 }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${bossHpPct}%`,
                    background: currentFrame.bossState.phase2
                      ? 'linear-gradient(90deg, #f43f5e, #facc15)'
                      : 'linear-gradient(90deg, #0284c7, #facc15)',
                  }}
                />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: 'var(--text-muted)', marginBottom: 2 }}>
                <span>INICIATIVA ELÉTRICA (ATB)</span>
                <span className="mono">{Math.min(100, currentFrame.bossState.atb)}%</span>
              </div>
              <div className="progress-track" style={{ height: 5 }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.min(100, currentFrame.bossState.atb)}%`,
                    background: '#facc15',
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Grade dos até 5 Heróis em Combate */}
        <div className="boss-heroes-grid">
          {currentFrame.heroesState.map((heroFrame) => {
            const fullAgent = agentMap.get(heroFrame.id);
            const hpPct = Math.max(0, Math.min(100, (heroFrame.hp / Math.max(1, heroFrame.maxHp)) * 100));
            const isActing = currentFrame.actorId === heroFrame.id;

            return (
              <div
                key={heroFrame.id}
                className={`boss-hero-card ${isActing ? 'acting-hero' : ''} ${
                  !heroFrame.alive ? 'ko-hero' : ''
                }`}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {fullAgent && <HeroAvatarPlaceholder agent={fullAgent} size={40} />}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>{heroFrame.codename}</div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                      Slot {(heroFrame.slot ?? 0) + 1}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {!heroFrame.alive && <span className="badge badge-rose">Nocauteado</span>}
                  {heroFrame.alive && heroFrame.stunnedTurns > 0 && (
                    <span className="badge badge-amber">⚡ STUN</span>
                  )}
                  {heroFrame.alive && heroFrame.shield > 0 && (
                    <span className="badge badge-cyan">🛡 +{heroFrame.shield}</span>
                  )}
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', marginBottom: 2 }}>
                    <span>HP</span>
                    <span className="mono">
                      {heroFrame.hp}/{heroFrame.maxHp}
                    </span>
                  </div>
                  <div className="progress-track" style={{ height: 7 }}>
                    <div
                      className="progress-fill"
                      style={{
                        width: `${hpPct}%`,
                        background:
                          hpPct > 50
                            ? 'var(--accent-emerald)'
                            : hpPct > 25
                              ? 'var(--accent-amber)'
                              : 'var(--accent-rose)',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.64rem', color: 'var(--text-muted)', marginBottom: 2 }}>
                    <span>ATB</span>
                    <span className="mono">{Math.min(100, heroFrame.atb)}%</span>
                  </div>
                  <div className="progress-track" style={{ height: 4 }}>
                    <div
                      className="progress-fill"
                      style={{
                        width: `${Math.min(100, heroFrame.atb)}%`,
                        background: heroFrame.accentColor ?? 'var(--accent-cyan)',
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Log Completo em Tempo Real (nenhuma fala some — role para ler tudo!) */}
        <div className="combat-log-box" aria-live="polite" style={{ maxHeight: 300, overflowY: 'auto' }}>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 6, fontWeight: 700 }}>
            HISTÓRICO COMPLETO DA BOSS FIGHT — TODAS AS FALAS E AÇÕES ({currentFrame.step}/{battle.totalSteps})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {visibleLog.map((entry) => {
              const speakingHero =
                entry.side === 'hero' && entry.kind === 'phase'
                  ? agentMap.get(entry.actorId)
                  : undefined;
              return (
                <div
                  key={entry.step}
                  className={`combat-log-line log-${entry.side} log-kind-${entry.kind}`}
                  style={
                    speakingHero
                      ? {
                          borderLeft: `3px solid ${speakingHero.portraitPlaceholder.accentColor}`,
                          background: 'rgba(15, 23, 42, 0.85)',
                          color: '#f8fafc',
                          fontWeight: 600,
                        }
                      : undefined
                  }
                >
                  <span className="mono text-muted" style={{ marginRight: 6 }}>
                    #{entry.step}
                  </span>
                  {entry.message}
                </div>
              );
            })}
          </div>
        </div>

        {/* Resumo Pós-Batalha */}
        {isFinished && (
          <div className={`banner ${battle.victory ? 'banner-emerald' : 'banner-critical'}`} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ fontSize: '1rem' }}>
                {battle.victory
                  ? `🏆 VITÓRIA NA ${boss.locationName.toUpperCase()}! ${boss.name} foi derrotado!`
                  : `⚠ DERROTA — ${boss.name} repeliu o esquadrão!`}
              </strong>
              <span className="mono" style={{ fontSize: '0.78rem' }}>
                Stuns sofridos: {battle.stunsSuffered} • Sobreviventes: {battle.survivingHeroIds.length}/
                {battle.participantIds.length}
              </span>
            </div>

            {appliedReport && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span className="badge badge-emerald">Verba: +${appliedReport.rewardsGranted.credits}</span>
                <span className="badge badge-cyan">XP por herói: +{appliedReport.rewardsGranted.xp}</span>
                <span className="badge badge-muted">
                  Reputação: {appliedReport.rewardsGranted.reputation >= 0 ? '+' : ''}
                  {appliedReport.rewardsGranted.reputation}
                </span>
                {appliedReport.agentEntries.some((a) => a.leveledUp) && (
                  <span className="badge badge-amber">
                    ★ Subiram de nível:{' '}
                    {appliedReport.agentEntries
                      .filter((a) => a.leveledUp)
                      .map((a) => `${a.codename} (Nv.${a.newLevel})`)
                      .join(', ')}
                  </span>
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: '0.78rem' }}>
              {battle.participantIds.map((id) => {
                const ag = agentMap.get(id);
                return (
                  <span key={id} className="badge badge-muted">
                    {ag?.codename ?? id}: {battle.damageDealtByHero[id] ?? 0} dano
                  </span>
                );
              })}
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button type="button" className="btn" onClick={handleResetToPrep}>
                ↺ Nova Formação / Revanche
              </button>
                <button type="button" className="btn btn-primary" onClick={onReturnToDispatch}>
                Voltar à Base VICA
              </button>
            </div>
          </div>
        )}
      </section>
    );
  }

  // FASE 1: Preparação / Escolha dos Heróis para o Boss selecionado
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {bossRouteBar}
      <div className="ops-grid">
        {/* Esquerda: Dossiê do Boss Jake */}
        <section className="panel">
          <div className="panel-header">
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <span className="badge badge-cyan">✈ Transporte: {boss.transportName}</span>
                <span className="badge badge-amber">📍 Destino: {boss.locationName}</span>
                <span className="badge badge-rose">Limite: até {boss.maxParticipants} Heróis</span>
                {defeatedAlready && <span className="badge badge-emerald">✓ Já Derrotado</span>}
              </div>
              <h2 className="panel-title" style={{ marginTop: 4, fontSize: '1.15rem' }}>
                Alvo: {boss.name} "{boss.codename}" — {boss.title}
              </h2>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: boss.bannerPath ? 'column' : 'row',
              gap: 14,
              alignItems: boss.bannerPath ? 'stretch' : 'flex-start',
              flexWrap: 'wrap',
            }}
          >
            {boss.bannerPath ? (
              <div style={{ display: 'flex', justifyContent: 'center' }}>
                <BossCyberBanner boss={boss} />
              </div>
            ) : (
              <BossAvatarPlaceholder boss={boss} size={92} />
            )}
            <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {boss.description}
              </p>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="badge badge-rose">HP: {boss.maxHp}</span>
                <span className="badge badge-violet">⚡ Ameaça Super-Humana</span>
                <span className="badge badge-emerald">
                  Prêmio: +${defeatedAlready ? Math.round(boss.rewards.credits * 0.6) : boss.rewards.credits}
                </span>
                <span className="badge badge-cyan">
                  +{defeatedAlready ? Math.round(boss.rewards.xp * 0.6) : boss.rewards.xp} XP
                </span>
              </div>
              <div className="hero-stats-grid" style={{ maxWidth: 320 }}>
                {ALL_STAT_KEYS.map((key) => (
                  <div key={key} className="stat-chip">
                    <span className="stat-chip-label">{STAT_SHORT_LABELS[key]}</span>
                    <span className="stat-chip-val" style={{ color: boss.accentColor }}>
                      {boss.stats[key]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <strong style={{ fontSize: '0.78rem', letterSpacing: '0.04em' }}>
              HABILIDADES DO BOSS NA AUTOBATALHA
            </strong>
            {boss.skills.map((sk) => (
              <div key={sk.id} className="ability-mini" style={{ borderLeftColor: boss.accentColor }}>
                <strong>⚡ {sk.name}:</strong> {sk.description}
              </div>
            ))}
          </div>

          <div className="ability-mini" style={{ borderLeftColor: 'var(--accent-cyan)' }}>
            <strong>Como os 5 atributos funcionam na Autobatalha:</strong>{' '}
            <strong>CMB</strong> = Dano • <strong>VIG</strong> = HP Máx, Defesa e Resistência a
            Stun • <strong>AGI</strong> = Velocidade (ATB) e Esquiva • <strong>CAR</strong> = Aura
            de Crítico e Suporte • <strong>INT</strong> = Precisão e Habilidades Táticas. Todas as
            habilidades desbloqueadas no modo Dispatch são adaptadas automaticamente!
          </div>
        </section>

        {/* Direita: Montagem do Esquadrão (até 5 Slots) */}
        <aside className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              Esquadrão de Assalto ({assignments.length}/{boss.maxParticipants})
            </h2>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-sm btn-amber" onClick={handleAutoFillSquad}>
                ✦ Auto-Escalar ({boss.maxParticipants})
              </button>
              {assignments.length > 0 && (
                <button type="button" className="btn btn-sm" onClick={() => setAssignments([])}>
                  Limpar
                </button>
              )}
            </div>
          </div>

          <div className="slot-list">
            {Array.from({ length: boss.maxParticipants }).map((_, idx) => {
              const entry = assignments.find((a) => a.slot === idx);
              const ag = entry ? agentMap.get(entry.agentId) : undefined;
              const stats = ag ? getInjuryAdjustedStats(ag) : null;
              const isPickerOpen = openPickerSlot === idx;
              const assignedOtherIds = new Set(
                assignments.filter((a) => a.slot !== idx).map((a) => a.agentId),
              );
              const availableForPicker = agents.filter(
                (a) => isAgentSelectable(a) && !assignedOtherIds.has(a.id),
              );

              return (
                <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div
                    className={`slot-row clickable ${ag ? 'filled' : ''} ${
                      isPickerOpen ? 'picker-open' : ''
                    }`}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isPickerOpen}
                    onClick={() => setOpenPickerSlot(isPickerOpen ? null : idx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setOpenPickerSlot(isPickerOpen ? null : idx);
                      }
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {ag && stats ? (
                        <>
                          <HeroAvatarPlaceholder agent={ag} size={34} />
                          <div>
                            <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                              {ag.name}{' '}
                              <span style={{ color: ag.portraitPlaceholder.accentColor }}>
                                "{ag.codename}"
                              </span>{' '}
                              <span className="text-muted">Nv.{ag.level}</span>
                            </div>
                            <div className="mono" style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                              Slot {idx + 1} {idx === 0 ? '(Comando)' : '(Assalto)'} • HP{' '}
                              {65 + stats.vigor * 18} • Dano ~{10 + stats.combat * 4} • Vel{' '}
                              {Math.round(10 + stats.agility * 2.4)}
                            </div>
                          </div>
                        </>
                      ) : (
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                          <strong>
                            Slot {idx + 1} {idx === 0 ? '— Comando' : '— Assalto'}
                          </strong>{' '}
                          — Clique aqui para escolher um herói (ou selecione abaixo)
                        </span>
                      )}
                    </div>

                    <div
                      style={{ display: 'flex', gap: 4, alignItems: 'center', flexShrink: 0 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {ag && idx > 0 && (
                        <button type="button" className="btn btn-sm" onClick={() => handleMoveSlot(idx, -1)}>
                          ↑
                        </button>
                      )}
                      {ag && idx < boss.maxParticipants - 1 && (
                        <button type="button" className="btn btn-sm" onClick={() => handleMoveSlot(idx, 1)}>
                          ↓
                        </button>
                      )}
                      {ag && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => handleToggleHero(ag.id)}
                        >
                          ✕
                        </button>
                      )}
                      <span className="mono text-muted" style={{ fontSize: '0.75rem', paddingLeft: 4 }}>
                        {isPickerOpen ? '▲' : '▼'}
                      </span>
                    </div>
                  </div>

                  {isPickerOpen && (
                    <div className="slot-picker-drawer" role="listbox">
                      <div className="slot-picker-header">
                        <span>Escolha um herói disponível para o Slot {idx + 1}:</span>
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
                            const isCurrent = ag?.id === cand.id;
                            return (
                              <button
                                key={cand.id}
                                type="button"
                                role="option"
                                aria-selected={isCurrent}
                                className={`slot-picker-option ${isCurrent ? 'current' : ''}`}
                                onClick={() => handleAssignHeroToSlot(idx, cand.id)}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                  <HeroAvatarPlaceholder agent={cand} size={30} />
                                  <div style={{ textAlign: 'left' }}>
                                    <div style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                                      {cand.name}{' '}
                                      <span style={{ color: cand.portraitPlaceholder.accentColor }}>
                                        "{cand.codename}"
                                      </span>{' '}
                                      <span className="text-muted">Nv.{cand.level}</span>
                                    </div>
                                    <div className="mono" style={{ fontSize: '0.68rem', color: 'var(--text-secondary)' }}>
                                      HP {65 + eff.vigor * 18} • CMB {eff.combat} • VIG {eff.vigor} • AGI {eff.agility}
                                    </div>
                                  </div>
                                </div>
                                {isCurrent && <span className="badge badge-cyan">Atual</span>}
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

          {validation.activeSynergies.length > 0 && (
            <div className="ability-mini" style={{ borderLeftColor: 'var(--accent-emerald)' }}>
              <strong>Sinergias ativas (+8% dano cada):</strong>{' '}
              {validation.activeSynergies.join(', ')}
            </div>
          )}

          {validation.activeDispatchPerks.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <strong style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                HABILIDADES DO DISPATCH ADAPTADAS PARA A AUTOBATALHA:
              </strong>
              {validation.activeDispatchPerks.map((perk, idx) => (
                <div key={idx} className="ability-mini" style={{ borderLeftColor: 'var(--accent-cyan)' }}>
                  {perk}
                </div>
              ))}
            </div>
          )}

          {validation.warnings.length > 0 && (
            <div style={{ fontSize: '0.75rem', color: '#fcd34d' }}>
              ℹ {validation.warnings.join(' ')}
            </div>
          )}

          {validation.errors.length > 0 && assignments.length > 0 && (
            <div style={{ fontSize: '0.76rem', color: '#fda4af' }}>
              {validation.errors.join(' ')}
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', padding: '12px 14px', fontSize: '0.92rem' }}
            disabled={!validation.valid}
            onClick={handleStartBattle}
          >
            ✈ DECOLAR NA {boss.transportName.toUpperCase()} → {boss.locationName.toUpperCase()}
          </button>
        </aside>
      </div>

      {/* Seletor rápido do Elenco VICA para o Boss */}
      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">Selecionar Heróis para o Assalto ({agents.length} no Elenco)</h2>
          <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
            Apenas agentes disponíveis podem embarcar na {boss.locationName} (máx. {boss.maxParticipants})
          </span>
        </div>

        <div className="roster-grid">
          {agents.map((ag) => {
            const selectable = isAgentSelectable(ag);
            const selected = assignments.some((a) => a.agentId === ag.id);
            const full = assignments.length >= boss.maxParticipants && !selected;
            const stats = getInjuryAdjustedStats(ag);
            const loyalty = getLoyaltyTier(ag.satisfaction);

            return (
              <article
                key={ag.id}
                className={`hero-card ${selected ? 'selected-for-call' : ''} ${!selectable ? 'unavailable' : ''}`}
              >
                <div className="hero-card-header">
                  <HeroAvatarPlaceholder agent={ag} size={46} />
                  <div style={{ minWidth: 0 }}>
                    <h3 className="hero-name">{ag.name}</h3>
                    <div className="hero-codename" style={{ color: ag.portraitPlaceholder.accentColor }}>
                      "{ag.codename}" • Nv.{ag.level}
                    </div>
                    <span className="badge badge-muted" style={{ marginTop: 2 }}>
                      {LOYALTY_LABELS[loyalty]} {ag.satisfaction}%
                    </span>
                  </div>
                </div>

                <div className="hero-stats-grid">
                  {ALL_STAT_KEYS.map((key) => (
                    <div key={key} className="stat-chip">
                      <span className="stat-chip-label">{STAT_SHORT_LABELS[key]}</span>
                      <span className="stat-chip-val">{stats[key]}</span>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  className={`btn btn-sm ${selected ? 'btn-danger' : 'btn-primary'}`}
                  disabled={!selected && (!selectable || full)}
                  onClick={() => handleToggleHero(ag.id)}
                >
                  {selected
                    ? 'Remover do Assalto'
                    : !selectable
                      ? 'Indisponível'
                      : full
                        ? `Limite (${boss.maxParticipants}) atingido`
                        : '+ Embarcar'}
                </button>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
