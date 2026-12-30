import { ALL_VICA_HEROES, VICA_HEROES } from '../data/heroes';
import type { CampaignState } from '../game/models/types';
import type { SaveSlotId, SaveSlotSummary } from '../storage/campaignStorage';
import { formatClock } from './HeaderBar';
import { HeroAvatarPlaceholder } from './HeroAvatarPlaceholder';

interface MainMenuProps {
  hasSavedCampaign: boolean;
  savedState: CampaignState | null;
  activeSlotId: SaveSlotId;
  saveSlots: SaveSlotSummary[];
  storageWarning: string | null;
  onContinue: () => void;
  onLoadSlot: (slotId: SaveSlotId) => Promise<void>;
  onStartNewInSlot: (slotId: SaveSlotId) => void;
  onOpenNewGameSelector: () => void;
  onOpenSettings: () => void;
  onClearWarning: () => void;
}

export function MainMenu({
  hasSavedCampaign,
  savedState,
  activeSlotId,
  saveSlots,
  storageWarning,
  onContinue,
  onLoadSlot,
  onStartNewInSlot,
  onOpenNewGameSelector,
  onOpenSettings,
  onClearWarning,
}: MainMenuProps) {
  return (
    <div className="menu-shell">
      <div className="menu-card" role="main" aria-labelledby="main-menu-title">
        <div className="menu-header">
          <div className="vica-crest menu-crest" aria-hidden="true">
            VICA
          </div>
          <div>
            <span className="badge badge-cyan">
              Terminal de Comando • {ALL_VICA_HEROES.length} Heróis Oficiais • 5 Campanhas • 5 Slots
            </span>
            <h1 id="main-menu-title" className="menu-title">
              VICA // Central de Despacho
            </h1>
            <p className="menu-subtitle">
              Comande super-humanos da Skyfall, Supernovas ou Os Piores, organize turnos, monitore
              vínculos vivos e opere a bordo da Aeronave Skyfall.
            </p>
          </div>
        </div>

        {/* Faixa com os 5 heróis iniciais da Skyfall */}
        <div className="menu-roster-strip" aria-label="Prévia do Elenco Skyfall">
          {VICA_HEROES.map((hero) => (
            <div key={hero.id} className="menu-hero-chip">
              <HeroAvatarPlaceholder agent={hero} size={40} />
              <div style={{ minWidth: 0 }}>
                <div
                  className="hero-codename"
                  style={{ color: hero.portraitPlaceholder.accentColor, fontSize: '0.69rem' }}
                >
                  {hero.codename}
                </div>
                <div style={{ fontSize: '0.64rem', color: 'var(--text-secondary)' }}>
                  {hero.name}
                </div>
              </div>
            </div>
          ))}
        </div>

        {storageWarning && (
          <div className="banner banner-warning" role="alert">
            <span>⚠ {storageWarning}</span>
            <button type="button" className="btn btn-sm" onClick={onClearWarning}>
              Ok
            </button>
          </div>
        )}

        {/* Ações principais */}
        <div className="menu-actions">
          <button
            type="button"
            className={`btn menu-btn ${hasSavedCampaign ? 'btn-primary' : ''}`}
            disabled={!hasSavedCampaign}
            onClick={onContinue}
          >
            <div className="menu-btn-main">
              <span>▶ Continuar ({activeSlotId.replace('slot_', 'Slot ')})</span>
              {hasSavedCampaign && savedState ? (
                <span className="badge badge-emerald">{savedState.campaignName}</span>
              ) : (
                <span className="badge badge-muted">Sem Save</span>
              )}
            </div>
            {hasSavedCampaign && savedState ? (
              <span className="menu-btn-sub mono">
                Turno {String(savedState.shiftNumber).padStart(2, '0')} (
                {savedState.dayPhase === 'intermission' ? 'Entre Turnos' : 'Em Turno'}) • Tempo{' '}
                {formatClock(savedState.clockMs)} • Verba ${savedState.credits} •{' '}
                {savedState.statsSummary.resolved} resolvida(s)
              </span>
            ) : (
              <span className="menu-btn-sub">
                Inicie um Novo Jogo para escolher entre as 5 campanhas da VICA.
              </span>
            )}
          </button>

          <button
            type="button"
            className={`btn menu-btn ${!hasSavedCampaign ? 'btn-primary' : ''}`}
            onClick={onOpenNewGameSelector}
          >
            <div className="menu-btn-main">
              <span>✦ Novo Jogo</span>
              <span className="badge badge-cyan">5 Campanhas</span>
            </div>
            <span className="menu-btn-sub">
              Escolha entre Skyfall, Supernovas, Os Piores (Modo Difícil), Aleatória ou Livre.
            </span>
          </button>

          <button type="button" className="btn menu-btn" onClick={onOpenSettings}>
            <div className="menu-btn-main">
              <span>⚙ Configurações & Slots</span>
            </div>
            <span className="menu-btn-sub">
              Gerencie os 5 slots de save, velocidade padrão, assistência de RNG e backup JSON.
            </span>
          </button>
        </div>

        {/* Grade rápida dos 5 Slots de Save */}
        {saveSlots.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="mono text-muted" style={{ fontSize: '0.7rem', letterSpacing: '0.06em' }}>
              SLOTS DE SAVE DISPONÍVEIS ({saveSlots.filter((s) => !s.empty && !s.incompatible).length}/5 OCUPADOS)
            </span>
            <div className="save-slots-grid">
              {saveSlots.map((slot) => {
                const isActive = slot.slotId === activeSlotId;
                return (
                  <div
                    key={slot.slotId}
                    style={{
                      background: 'var(--bg-card)',
                      border: `1px solid ${isActive ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
                      borderRadius: 9,
                      padding: '8px 10px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                      <strong style={{ fontSize: '0.78rem' }}>{slot.label}</strong>
                      {isActive && <span className="badge badge-cyan">Ativo</span>}
                    </div>
                    {slot.empty ? (
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Vazio</span>
                    ) : slot.incompatible ? (
                      <span style={{ fontSize: '0.7rem', color: 'var(--accent-amber)' }}>
                        Versão anterior
                      </span>
                    ) : (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', lineHeight: 1.3 }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{slot.campaignName}</div>
                        <div className="mono">
                          Turno {String(slot.shiftNumber ?? 1).padStart(2, '0')} • ${slot.credits ?? 0}
                        </div>
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 4, flexDirection: 'column', marginTop: 'auto' }}>
                      {!slot.empty && !slot.incompatible && (
                        <button
                          type="button"
                          className="btn btn-sm btn-emerald"
                          style={{ flex: 1, fontSize: '0.7rem' }}
                          onClick={() => void onLoadSlot(slot.slotId)}
                        >
                          Carregar
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ flex: 1, fontSize: '0.7rem' }}
                        onClick={() => onStartNewInSlot(slot.slotId)}
                      >
                        {slot.empty ? 'Novo aqui' : 'Sobrescrever'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <footer className="menu-footer">
          <span className="mono">SKYFALL VICA • SISTEMA SOCIAL & TÁTICO</span>
          <span>5 Slots salvos automaticamente no navegador (IndexedDB)</span>
        </footer>
      </div>
    </div>
  );
}
