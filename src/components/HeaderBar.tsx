import type { CampaignState } from '../game/models/types';
import { computeFacilityBonuses } from '../game/systems/FacilityService';
import type { SaveStatusInfo } from '../hooks/useCampaign';

interface HeaderBarProps {
  state: CampaignState;
  saveInfo: SaveStatusInfo;
  bossUnlocked: boolean;
  nextBossShift: number;
  nextBossName: string;
  onTogglePause: () => void;
  onSetSpeed: (speed: 1 | 2 | 4) => void;
  onStepForward: (sec: number) => void;
  onOpenReports: () => void;
  onOpenAffinity: () => void;
  onOpenTutorial: () => void;
  onOpenSettings: () => void;
  onReturnToMenu: () => void;
}

export function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function HeaderBar({
  state,
  saveInfo,
  bossUnlocked,
  nextBossShift,
  nextBossName,
  onTogglePause,
  onSetSpeed,
  onStepForward,
  onOpenReports,
  onOpenAffinity,
  onOpenTutorial,
  onOpenSettings,
  onReturnToMenu,
}: HeaderBarProps) {
  const unreadCount = state.unreadReportIds.length;
  const isIntermission = state.dayPhase === 'intermission';
  const maxHeroesThisShift = computeFacilityBonuses(state.facilities).maxHeroesPerShift;
  const deployedThisShiftCount = state.deployedHeroIdsThisShift.length;

  return (
    <header className="header-bar">
      <div className="brand-block">
        <div className="vica-crest" aria-hidden="true">
          VICA
        </div>
        <div>
          <h1 className="brand-title">
            {state.campaignName}
            <span className="badge badge-cyan">Turno {String(state.shiftNumber).padStart(2, '0')}</span>
            <span className={`badge ${isIntermission ? 'badge-emerald' : 'badge-amber'}`}>
              {isIntermission ? 'Entre Turnos • Base VICA' : 'Em Turno • Só Missões'}
            </span>
            {state.isFinalAct && !isIntermission && (
              <span className="badge badge-rose">Protocolo Crítico</span>
            )}
          </h1>
          <div className="brand-sub">
            Fundação Secreta de Contenção Super-Humana • Operador Rank {state.dispatcherRank}
          </div>
        </div>
      </div>

      <div className="telemetry-strip">
        <div className="telemetry-pill">
          <span className="telemetry-pill-label">Verba VICA</span>
          <span className="telemetry-pill-value" style={{ color: 'var(--accent-emerald)' }}>
            ${state.credits}
          </span>
        </div>
        <div className="telemetry-pill">
          <span className="telemetry-pill-label">Reputação</span>
          <span className="telemetry-pill-value" style={{ color: 'var(--accent-cyan)' }}>
            {state.reputation}%
          </span>
        </div>
        <div className="telemetry-pill">
          <span className="telemetry-pill-label">Balanço</span>
          <span className="telemetry-pill-value" style={{ fontSize: '0.8rem' }}>
            <span style={{ color: 'var(--accent-emerald)' }}>{state.statsSummary.resolved}✓</span>{' '}
            <span style={{ color: 'var(--accent-rose)' }}>{state.statsSummary.failed}✗</span>{' '}
            <span style={{ color: 'var(--accent-amber)' }}>{state.statsSummary.missed}⏱</span>
          </span>
        </div>

        {!isIntermission && (
          <div className="clock-controls" role="group" aria-label="Controles de tempo da simulação">
            <span className="clock-readout" title="Tempo decorrido no turno">
              {formatClock(state.clockMs)}
            </span>
            <button
              type="button"
              className={`btn btn-sm ${state.isPaused ? 'btn-amber' : ''}`}
              onClick={onTogglePause}
              aria-label={state.isPaused ? 'Retomar relógio' : 'Pausar relógio'}
              title="Pausar ou retomar turno (Atalho: Espaço)"
            >
              {state.isPaused ? '▶ Retomar' : '⏸ Pausar'}
            </button>
            {([1, 2, 4] as const).map((spd, idx) => (
              <button
                key={spd}
                type="button"
                className={`btn btn-sm ${!state.isPaused && state.speedMultiplier === spd ? 'btn-active' : ''}`}
                onClick={() => onSetSpeed(spd)}
                aria-label={`Velocidade ${spd}x`}
                title={`Velocidade ${spd}x (Atalho: tecla ${idx + 1})`}
              >
                {spd}x
              </button>
            ))}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onStepForward(10)}
              title="Avançar 10 segundos na simulação (Atalho: tecla 4)"
            >
              +10s
            </button>
          </div>
        )}

        {state.social?.relationshipEditorUnlocked && (
          <button
            type="button"
            className="btn btn-amber"
            onClick={onOpenAffinity}
            title="Abrir Seletor & Testador de Relacionamentos"
          >
            💘 Relacionamentos
          </button>
        )}

        <button
          type="button"
          className="btn"
          onClick={onOpenTutorial}
          title={
            isIntermission
              ? 'Abrir Guia da Base VICA (Pós-Turno) e Tutorial de Turno'
              : 'Abrir Tutorial de Como Jogar o Turno'
          }
        >
          ❓ Tutorial
        </button>

        <button type="button" className="btn" onClick={onOpenReports}>
          📋 Relatórios
          {unreadCount > 0 && <span className="badge badge-rose">{unreadCount}</span>}
        </button>

        <button
          type="button"
          className="btn"
          onClick={onOpenSettings}
          title={
            saveInfo.status === 'saved'
              ? 'Progresso salvo automaticamente • Abrir Configurações'
              : saveInfo.message ?? 'Abrir Configurações e Salvamento'
          }
        >
          {saveInfo.status === 'saving'
            ? '⟳ Salvando...'
            : saveInfo.status === 'error'
              ? '⚠ Config'
              : '⚙ Config'}
        </button>

        <button
          type="button"
          className="btn"
          onClick={onReturnToMenu}
          title="Voltar ao Menu Principal (salva o progresso automaticamente)"
        >
          ☰ Menu
        </button>
      </div>

      {/* Aviso de bloqueio de gestão durante o turno */}
      {!isIntermission && (
        <div className="main-tabs-bar" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="badge badge-cyan">📡 Em Turno — Despacho de Missões</span>
            <span
              className={`badge ${
                deployedThisShiftCount >= maxHeroesThisShift ? 'badge-rose' : 'badge-emerald'
              }`}
              title="Limite de heróis distintos que podem atuar neste turno (amplie após o Turno 6 com Expansão de Efetivo)"
            >
              👥 Efetivo do Turno: {deployedThisShiftCount}/{maxHeroesThisShift}
            </span>
            <span className="badge badge-muted">
              🔒 Base VICA & ✈ Aeronave Skyfall abrem entre turnos
            </span>
          </div>
          <span className="mono text-muted" style={{ fontSize: '0.73rem' }}>
            Próximo Boss ({nextBossName}):{' '}
            {bossUnlocked
              ? '✈ Liberado no Entre Turnos!'
              : `Turno ${state.shiftNumber}/${nextBossShift}`}
          </span>
        </div>
      )}
    </header>
  );
}
