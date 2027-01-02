import { useEffect, useMemo, useRef, useState } from 'react';
import type { BossDefinition } from '../data/bosses';
import { drawBossArenaBackground } from '../game/autobattle/render/ArenaBackgroundRenderer';
import {
  buildPlaybackIndex,
  samplePlaybackFrame,
  type RenderedUnitState,
} from '../game/autobattle/render/AutobattlePlayback';
import {
  drawAoEBlast,
  drawDeathZone,
  drawFloatingText,
  drawGetsugaWave,
  drawProjectile,
  drawShoveArm,
  drawSonicChannelAndBeam,
} from '../game/autobattle/render/BattleVfxRenderer';
import {
  drawGroundTelegraph,
  drawPlaceholderUnit,
} from '../game/autobattle/render/PlaceholderSpriteRenderer';
import {
  drawLoadedSpriteSheetUnit,
  ensureSpriteSheetLoaded,
} from '../game/autobattle/render/SpriteSheetLoader';
import {
  AUTOBATTLE_ARENA_HEIGHT,
  AUTOBATTLE_ARENA_WIDTH,
  AUTOBATTLE_ENRAGE_SEC,
  type AutobattleResult,
  type BattleRole,
} from '../game/autobattle/types';
import type { MissionReport } from '../game/models/types';

interface BossAutobattleArenaProps {
  boss: BossDefinition;
  result: AutobattleResult;
  appliedReport: MissionReport | null;
  onFinishPlayback: () => void;
  onReturnToDispatch: () => void;
  onResetToPrep: () => void;
}

interface UltimateCutIn {
  key: string;
  actorName: string;
  actorCodename: string;
  ultimateName: string;
  portraitPath?: string;
  accentColor: string;
}

const ROLE_LABELS: Record<BattleRole, string> = {
  tanque: 'TANQUE',
  melee: 'CORPO A CORPO',
  ranged: 'DISTÂNCIA',
  suporte: 'SUPORTE',
};

export function BossAutobattleArena({
  boss,
  result,
  appliedReport,
  onFinishPlayback,
  onReturnToDispatch,
  onResetToPrep,
}: BossAutobattleArenaProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [activeCutIn, setActiveCutIn] = useState<UltimateCutIn | null>(null);
  const [, setSpritesVersion] = useState(0);
  const finishTriggeredRef = useRef(false);
  const shownCutInsRef = useRef<Set<string>>(new Set());

  // Etapa 4: tenta carregar automaticamente sprite sheets PNG+JSON de cada unidade (fallback silencioso para placeholder)
  useEffect(() => {
    const bump = () => setSpritesVersion((v) => v + 1);
    for (const u of result.initialUnits) {
      ensureSpriteSheetLoaded(u.sprite, bump);
      if (u.id === 'agent_sofia') {
        ensureSpriteSheetLoaded('agent_sofia_spectral', bump);
      }
    }
  }, [result]);

  const playbackIndex = useMemo(() => buildPlaybackIndex(result), [result]);

  const ultimateTimeline = useMemo(
    () =>
      result.events.filter(
        (ev): ev is Extract<(typeof result.events)[number], { type: 'ultimate' }> =>
          ev.type === 'ultimate',
      ),
    [result.events],
  );

  useEffect(() => {
    setPlayheadSec(0);
    setIsPaused(false);
    setActiveCutIn(null);
    finishTriggeredRef.current = false;
    shownCutInsRef.current = new Set();
  }, [result]);

  // 1) Detecta Ultimate nova e exibe cut-in (sem timer no mesmo effect para nunca cancelar o cleanup!)
  useEffect(() => {
    if (playheadSec >= result.durationSec || activeCutIn) return;
    const nextUlt = ultimateTimeline.find((u) => {
      const key = `${u.actorId}_${u.tick}`;
      return !shownCutInsRef.current.has(key) && playheadSec >= u.timeSec && playheadSec <= u.timeSec + 0.55;
    });
    if (!nextUlt) return;
    const key = `${nextUlt.actorId}_${nextUlt.tick}`;
    shownCutInsRef.current.add(key);
    setActiveCutIn({
      key,
      actorName: nextUlt.actorName,
      actorCodename: nextUlt.actorCodename,
      ultimateName: nextUlt.ultimateName,
      portraitPath: nextUlt.portraitPath,
      accentColor: nextUlt.accentColor,
    });
  }, [playheadSec, result.durationSec, ultimateTimeline, activeCutIn]);

  // 2) Auto-encerra o cut-in após a pausa curta (900ms em 1x, 550ms em 2x) para retomar a luta!
  useEffect(() => {
    if (!activeCutIn) return;
    const timer = window.setTimeout(() => {
      setActiveCutIn(null);
    }, speed === 2 ? 550 : 900);
    return () => window.clearTimeout(timer);
  }, [activeCutIn?.key, speed]);

  // Loop 60 FPS (pausa durante cut-in de Ultimate ou quando o jogador pausa)
  useEffect(() => {
    if (isPaused || activeCutIn || playheadSec >= result.durationSec) return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setPlayheadSec((prev) => Math.min(result.durationSec, prev + dt * speed));
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPaused, activeCutIn, speed, result.durationSec, playheadSec >= result.durationSec]);

  const frame = useMemo(
    () => samplePlaybackFrame(playbackIndex, playheadSec),
    [playbackIndex, playheadSec],
  );

  useEffect(() => {
    if (frame.finished && !finishTriggeredRef.current) {
      finishTriggeredRef.current = true;
      onFinishPlayback();
    }
  }, [frame.finished, onFinishPlayback]);

  // Renderização Canvas 2D 320x180 pixel-art com VFX completos da Etapa 3!
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, AUTOBATTLE_ARENA_WIDTH, AUTOBATTLE_ARENA_HEIGHT);

    // Tremida de tela (screen shake determinística por frame.timeSec!)
    const shakeX =
      frame.screenShake > 0.1
        ? Math.round(Math.sin(frame.timeSec * 95) * frame.screenShake)
        : 0;
    const shakeY =
      frame.screenShake > 0.1
        ? Math.round(Math.cos(frame.timeSec * 115) * frame.screenShake * 0.7)
        : 0;

    ctx.save();
    ctx.translate(shakeX, shakeY);

    // 1. Cenário específico do Boss
    drawBossArenaBackground(ctx, result.arenaTheme, frame.timeSec, frame.phase);

    // 2. Avisos no chão (telegraphs de AoE) + Domínio da Morte + explosões de AoE
    for (const zone of frame.deathZones) {
      drawDeathZone(ctx, zone, frame.timeSec);
    }
    for (const tele of frame.telegraphs) {
      drawGroundTelegraph(ctx, tele);
    }
    for (const blast of frame.blasts) {
      drawAoEBlast(ctx, blast);
    }

    // 3. Unidades ordenadas por profundidade Y (Etapa 4: Sprite Sheet PNG+JSON ou fallback para Placeholder!)
    for (const unit of frame.units) {
      const drewSprite = drawLoadedSpriteSheetUnit(ctx, unit, frame.timeSec, frame.phase);
      if (!drewSprite) {
        drawPlaceholderUnit(ctx, unit, frame.timeSec, frame.phase);
      }
    }

    // 4. Feixe sônico colossal da Ultimate do Playlist + Braço Demoníaco da Shinigami Girl
    for (const ch of frame.sonicChannels) {
      drawSonicChannelAndBeam(ctx, ch, frame.timeSec);
    }
    for (const arm of frame.shoveArms) {
      drawShoveArm(ctx, arm);
    }

    // 5. Projéteis elementais / poderes em voo + ondas Getsuga
    for (const proj of frame.projectiles) {
      drawProjectile(ctx, proj);
    }
    for (const wave of frame.getsugaWaves) {
      drawGetsugaWave(ctx, wave);
    }

    // 6. Números flutuantes de dano, crítico, cura, escudo e status
    for (const ft of frame.floatingTexts) {
      drawFloatingText(ctx, ft);
    }

    // 7. Escurecimento da arena durante o Cut-In de Ultimate!
    if (activeCutIn) {
      ctx.fillStyle = 'rgba(4, 6, 15, 0.62)';
      ctx.fillRect(-6, -6, AUTOBATTLE_ARENA_WIDTH + 12, AUTOBATTLE_ARENA_HEIGHT + 12);
    }

    ctx.restore();
  }, [frame, result.arenaTheme, activeCutIn]);

  const bossUnit = frame.units.find((u) => u.side === 'boss');
  const heroUnits: RenderedUnitState[] = useMemo(
    () =>
      frame.units
        .filter((u) => u.side === 'hero')
        .sort((a, b) => a.codename.localeCompare(b.codename)),
    [frame.units],
  );

  const bossHp = bossUnit?.hp ?? 0;
  const bossMaxHp = bossUnit?.maxHp ?? result.bossMaxHp;
  const bossHpPct = Math.max(0, Math.min(100, (bossHp / Math.max(1, bossMaxHp)) * 100));

  const recentEvents = useMemo(
    () =>
      result.events
        .filter((ev) => ev.timeSec <= playheadSec && ev.type !== 'move' && ev.type !== 'attack')
        .slice(-16)
        .reverse(),
    [result.events, playheadSec],
  );

  const mvpPerf = result.heroPerformance.find((h) => h.heroId === result.mvpHeroId);

  const handleSkip = () => {
    setActiveCutIn(null);
    setIsPaused(false);
    setPlayheadSec(result.durationSec);
  };

  const handleReplaySameSeed = () => {
    shownCutInsRef.current = new Set();
    setActiveCutIn(null);
    setPlayheadSec(0);
    setIsPaused(false);
  };

  return (
    <section
      className="panel autobattle-panel"
      style={{ gap: 12 }}
      aria-label="Arena Pixel-Art de Autobatalha — Aerovane Skyfall"
    >
      {/* CABEÇALHO & CONTROLES */}
      <div className="panel-header" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="badge badge-amber">⚡ Arena Animada (Etapa 4)</span>
          <h2 className="panel-title">
            📍 {result.arenaTheme.name} — vs {boss.name} "{boss.codename}"
          </h2>
          <span className="badge badge-muted mono">Seed #{result.seed}</span>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {!frame.finished ? (
            <>
              <button
                type="button"
                className={`btn btn-sm ${isPaused ? 'btn-amber' : ''}`}
                onClick={() => setIsPaused((p) => !p)}
              >
                {isPaused ? '▶ Retomar' : '⏸ Pausar'}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${speed === 1 ? 'btn-active' : ''}`}
                onClick={() => setSpeed(1)}
              >
                1x
              </button>
              <button
                type="button"
                className={`btn btn-sm ${speed === 2 ? 'btn-active' : ''}`}
                onClick={() => setSpeed(2)}
              >
                2x
              </button>
              <button type="button" className="btn btn-sm btn-amber" onClick={handleSkip}>
                ⏭ Pular
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-sm" onClick={handleReplaySameSeed}>
                ↻ Repetir (Mesma Seed)
              </button>
              <button type="button" className="btn btn-sm" onClick={onResetToPrep}>
                ⚔ Outro Boss / Formação
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={onReturnToDispatch}>
                ← Voltar à Base VICA
              </button>
            </>
          )}
        </div>
      </div>

      {/* BARRA SUPERIOR DE HP DO BOSS + TIMER + FASE */}
      <div className="autobattle-boss-hud">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ color: boss.accentColor, fontSize: '0.92rem' }}>
              {boss.name} "{boss.codename}"
            </strong>
            <span
              className={`badge ${
                frame.phase === 3 ? 'badge-rose' : frame.phase === 2 ? 'badge-amber' : 'badge-cyan'
              }`}
            >
              {frame.phase === 3 ? '🔥 FÚRIA (60s)' : frame.phase === 2 ? '⚡ FASE 2' : 'FASE 1'}
            </span>
            {bossUnit?.marked && <span className="badge badge-amber">🎯 MARCADO (+24% DANO)</span>}
            {bossUnit && bossUnit.deathMarks > 0 && (
              <span className="badge badge-violet">☠ MARCA DA MORTE: {bossUnit.deathMarks}/5</span>
            )}
          </div>
          <div className="mono" style={{ display: 'flex', gap: 10, fontSize: '0.78rem' }}>
            <span>
              ⏱ {frame.timeSec.toFixed(1)}s / {AUTOBATTLE_ENRAGE_SEC}s
            </span>
            <strong style={{ color: '#fda4af' }}>
              HP {bossHp} / {bossMaxHp} ({Math.round(bossHpPct)}%)
            </strong>
          </div>
        </div>
        <div className="progress-track" style={{ height: 11, marginTop: 5 }}>
          <div
            className="progress-fill"
            style={{
              width: `${bossHpPct}%`,
              background:
                frame.phase === 3
                  ? 'linear-gradient(90deg, #dc2626, #f59e0b)'
                  : frame.phase === 2
                    ? 'linear-gradient(90deg, #e11d48, #f97316)'
                    : boss.accentColor,
              transition: 'width 60ms linear',
            }}
          />
        </div>
      </div>

      {/* CANVAS PIXEL ART 320x180 + CUT-IN DRAMÁTICO DE ULTIMATE */}
      <div className="autobattle-canvas-wrap">
        <canvas
          ref={canvasRef}
          width={AUTOBATTLE_ARENA_WIDTH}
          height={AUTOBATTLE_ARENA_HEIGHT}
          className="autobattle-canvas"
          aria-label={`Arena animada de ${result.arenaTheme.name}`}
        />

        {frame.phase >= 2 && frame.phaseLabel && !frame.finished && !activeCutIn && (
          <div className={`autobattle-phase-pill ${frame.phase === 3 ? 'enrage' : ''}`}>
            {frame.phaseLabel}
          </div>
        )}

        {activeCutIn && (
          <div
            className="autobattle-ult-cutin"
            style={{ borderColor: activeCutIn.accentColor }}
            role="status"
            aria-live="polite"
          >
            {activeCutIn.portraitPath && (
              <img
                src={activeCutIn.portraitPath}
                alt={activeCutIn.actorCodename}
                className="autobattle-ult-portrait"
                style={{ filter: `drop-shadow(0 0 12px ${activeCutIn.accentColor})` }}
              />
            )}
            <div className="autobattle-ult-text">
              <span className="badge badge-amber" style={{ alignSelf: 'flex-start' }}>
                ★ ULTIMATE ATIVADA
              </span>
              <strong style={{ color: activeCutIn.accentColor, fontSize: '1.05rem', letterSpacing: '0.04em' }}>
                {activeCutIn.actorCodename.toUpperCase()}
              </strong>
              <span style={{ fontSize: '0.92rem', fontWeight: 800, color: '#f8fafc' }}>
                {activeCutIn.ultimateName}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* BARRA INFERIOR DOS HERÓIS: HP, ESCUDO, ATIVA 1 (Nv.03), ATIVA 2 (Nv.05) & ULTIMATE (Nv.10) */}
      <div className="autobattle-heroes-strip">
        {heroUnits.map((u) => {
          const hpPct = Math.max(0, Math.min(100, (u.hp / Math.max(1, u.maxHp)) * 100));
          const sk1Unlocked = u.level >= 3;
          const sk2Unlocked = u.level >= 5;
          const ultUnlocked = u.level >= 10;
          const cd1Pct =
            u.skillCooldown > 0
              ? Math.max(0, Math.min(100, ((u.skillCooldown - u.skillCdRemaining) / u.skillCooldown) * 100))
              : 100;
          const cd2Pct =
            u.skill2Cooldown && u.skill2Cooldown > 0
              ? Math.max(0, Math.min(100, ((u.skill2Cooldown - u.skill2CdRemaining) / u.skill2Cooldown) * 100))
              : 100;

          return (
            <div
              key={u.id}
              className={`autobattle-hero-tile ${!u.alive ? 'ko' : ''}`}
              style={{ borderTop: `3px solid ${u.accentColor}` }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                <strong style={{ color: u.accentColor, fontSize: '0.77rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {u.codename} {u.beastActive ? '🐺' : ''}{u.spectralFormActive ? '💀' : ''}
                </strong>
                <span className="badge badge-muted" style={{ fontSize: '0.56rem', padding: '1px 5px' }}>
                  {u.role !== 'boss' ? ROLE_LABELS[u.role] : 'BOSS'}
                </span>
              </div>

              <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.66rem', color: 'var(--text-secondary)' }}>
                <span>{u.alive ? `HP ${u.hp}/${u.maxHp}` : '💀 CAÍDO'}</span>
                {u.shield > 0 && <span style={{ color: '#38bdf8' }}>🛡 +{u.shield}</span>}
              </div>

              <div className="progress-track" style={{ height: 6 }}>
                <div
                  className="progress-fill"
                  style={{
                    width: `${hpPct}%`,
                    background: hpPct > 45 ? '#22c55e' : hpPct > 22 ? '#f59e0b' : '#ef4444',
                  }}
                />
              </div>

              {/* Ativa 1 (Nv.03) + Ativa 2 (Nv.05) + Ultimate (Nv.10) */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 4, alignItems: 'center', marginTop: 2, fontSize: '0.6rem' }}>
                <div>
                  <div style={{ color: sk1Unlocked ? 'var(--text-secondary)' : 'var(--text-muted)' }}>
                    {sk1Unlocked
                      ? u.skillCdRemaining > 0.1
                        ? `S1 ${u.skillCdRemaining.toFixed(1)}s`
                        : 'S1 ✓'
                      : '🔒 Nv.3'}
                  </div>
                  <div className="progress-track" style={{ height: 3 }}>
                    <div
                      className="progress-fill"
                      style={{
                        width: sk1Unlocked ? `${cd1Pct}%` : '0%',
                        background: u.skillCdRemaining <= 0.1 ? '#38bdf8' : '#64748b',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div style={{ color: sk2Unlocked ? 'var(--text-secondary)' : 'var(--text-muted)' }}>
                    {sk2Unlocked
                      ? u.skill2CdRemaining > 0.1
                        ? `S2 ${u.skill2CdRemaining.toFixed(1)}s`
                        : 'S2 ✓'
                      : '🔒 Nv.5'}
                  </div>
                  <div className="progress-track" style={{ height: 3 }}>
                    <div
                      className="progress-fill"
                      style={{
                        width: sk2Unlocked ? `${cd2Pct}%` : '0%',
                        background: u.skill2CdRemaining <= 0.1 ? '#a855f7' : '#64748b',
                      }}
                    />
                  </div>
                </div>

                <span
                  style={{
                    color: !ultUnlocked ? 'var(--text-muted)' : u.ultimateUsed ? '#64748b' : '#fde047',
                    fontWeight: 700,
                  }}
                >
                  {!ultUnlocked ? '🔒10' : u.ultimateUsed ? 'ULT✓' : '★ULT'}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* TELA FINAL COMPLETA: VITÓRIA/DERROTA, DANO, CURA, ESCUDO & MVP */}
      {frame.finished && (
        <div
          className={`banner ${result.victory ? 'banner-success' : 'banner-danger'}`}
          style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: '1rem' }}>
              {result.victory
                ? `🏆 VITÓRIA EM ${result.durationSec.toFixed(1)}s — ${boss.name} neutralizado!`
                : `💀 DERROTA AOS ${result.durationSec.toFixed(1)}s — Esquadrão recuou à Aerovane.`}
            </strong>
            {mvpPerf && (
              <span className="badge badge-amber" style={{ fontSize: '0.76rem' }}>
                ★ MVP: {mvpPerf.codename} ({mvpPerf.damageDealt} dano • {mvpPerf.healingDone} cura)
              </span>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: 8 }}>
            {result.heroPerformance.map((p) => {
              const isMvp = p.heroId === result.mvpHeroId;
              return (
                <div
                  key={p.heroId}
                  style={{
                    background: 'rgba(8, 12, 24, 0.78)',
                    border: `1px solid ${isMvp ? '#facc15' : 'var(--border-subtle)'}`,
                    borderRadius: 8,
                    padding: '7px 9px',
                    fontSize: '0.73rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4 }}>
                    <strong style={{ color: p.accentColor }}>{p.codename}</strong>
                    <span style={{ color: isMvp ? '#fde047' : p.survived ? '#4ade80' : '#fb7185', fontWeight: 700 }}>
                      {isMvp ? '★ MVP' : p.survived ? '✓ Vivo' : '💀 KO'}
                    </span>
                  </div>
                  <div className="mono" style={{ fontSize: '0.67rem', color: 'var(--text-secondary)' }}>
                    ⚔ Dano: <strong>{p.damageDealt}</strong> • 💚 Cura: <strong>{p.healingDone}</strong>
                  </div>
                  <div className="mono" style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                    🛡 Escudo: {p.shieldGranted} • 🩸 Sofrido: {p.damageTaken}
                  </div>
                </div>
              );
            })}
          </div>

          {appliedReport && (
            <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
              Recompensas aplicadas: +${appliedReport.rewardsGranted.credits} • +{appliedReport.rewardsGranted.xp} XP •{' '}
              {appliedReport.rewardsGranted.reputation >= 0 ? '+' : ''}
              {appliedReport.rewardsGranted.reputation} Reputação
            </div>
          )}
        </div>
      )}

      {/* FEED DE EVENTOS */}
      <details style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 700, color: 'var(--text-primary)' }}>
          📜 Log de Eventos da Simulação ({recentEvents.length} recentes • {result.events.length} totais)
        </summary>
        <div
          style={{
            marginTop: 6,
            maxHeight: 150,
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 3,
            background: 'rgba(6, 10, 20, 0.72)',
            padding: 8,
            borderRadius: 8,
            border: '1px solid var(--border-subtle)',
          }}
        >
          {recentEvents.map((ev, idx) => (
            <div key={`${ev.tick}_${ev.type}_${idx}`} className="mono" style={{ fontSize: '0.69rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>[{ev.timeSec.toFixed(1)}s]</span>{' '}
              {ev.type === 'ultimate'
                ? `🌟 ULTIMATE ${ev.actorCodename}: ${ev.ultimateName}!`
                : ev.type === 'skill'
                  ? `⚡ ${ev.actorId} usou ${ev.skillName}${ev.isTelegraph ? ' (Aviso AoE no chão!)' : ''}`
                  : ev.type === 'damage'
                    ? `💥 ${ev.sourceId} → ${ev.targetId}: -${ev.amount}${ev.isCrit ? ' CRIT!' : ''}`
                    : ev.type === 'heal'
                      ? `💚 ${ev.sourceId} curou ${ev.targetId}: +${ev.amount}`
                      : ev.type === 'phase_change'
                        ? `🔥 FASE ${ev.phase}: ${ev.label}`
                        : ev.type === 'death'
                          ? `☠ ${ev.unitId} caiu!`
                          : ev.type === 'status'
                            ? `✦ ${ev.targetId}: ${ev.label}`
                            : ev.type === 'end'
                              ? `🏁 Fim (${ev.victory ? 'Vitória' : 'Derrota'})`
                              : ''}
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}
