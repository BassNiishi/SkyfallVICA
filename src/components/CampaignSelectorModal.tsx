import { useState } from 'react';
import { ALL_VICA_HEROES, calculateHeroOvr, CAMPAIGN_PRESETS } from '../data/heroes';
import {
  ALL_STAT_KEYS,
  STAT_SHORT_LABELS,
  type CampaignModeId,
  type HeroFaction,
} from '../game/models/types';
import type { CampaignStartOptions } from '../game/systems/CampaignEngine';
import { HeroAvatarPlaceholder } from './HeroAvatarPlaceholder';

interface CampaignSelectorModalProps {
  hasExistingSave: boolean;
  onConfirmStart: (options: CampaignStartOptions) => Promise<void>;
  onClose: () => void;
}

const FACTION_LABELS: Record<HeroFaction | 'all', string> = {
  all: 'Todos',
  skyfall: 'Skyfall',
  supernovas: 'Supernovas',
  os_piores: 'Os Piores',
  extra: 'Outros Oficiais',
};

export function CampaignSelectorModal({
  hasExistingSave,
  onConfirmStart,
  onClose,
}: CampaignSelectorModalProps) {
  const [selectedMode, setSelectedMode] = useState<CampaignModeId>('skyfall');
  const [customIds, setCustomIds] = useState<string[]>([]);
  const [factionFilter, setFactionFilter] = useState<HeroFaction | 'all'>('all');
  const [starting, setStarting] = useState(false);

  const selectedPreset = CAMPAIGN_PRESETS.find((p) => p.id === selectedMode)!;

  const toggleCustomHero = (heroId: string) => {
    if (customIds.includes(heroId)) {
      setCustomIds(customIds.filter((id) => id !== heroId));
      return;
    }
    if (customIds.length >= 5) return;
    setCustomIds([...customIds, heroId]);
  };

  const canStart = selectedMode !== 'custom' || customIds.length === 5;

  const handleStart = async () => {
    if (!canStart) return;
    setStarting(true);
    try {
      await onConfirmStart({
        mode: selectedMode,
        customHeroIds: selectedMode === 'custom' ? customIds : undefined,
      });
    } finally {
      setStarting(false);
    }
  };

  // No Modo Livre todos os heróis oficiais (incluindo Reaver e Singularidade) ficam liberados!
  const selectableCustomHeroes = ALL_VICA_HEROES;
  const filteredPool =
    factionFilter === 'all'
      ? selectableCustomHeroes
      : selectableCustomHeroes.filter((h) => h.faction === factionFilter);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="campaign-select-title"
    >
      <div className="modal-card" style={{ maxWidth: 880 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <span className="badge badge-cyan">Novo Jogo • 5 Modos de Campanha</span>
            <h2 id="campaign-select-title" className="modal-title" style={{ marginTop: 4 }}>
              Escolha sua Campanha VICA
            </h2>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            ✕ Cancelar
          </button>
        </div>

        {hasExistingSave && (
          <div className="banner banner-warning">
            <span>
              ⚠ Atenção: já existe uma campanha salva neste navegador. Confirmar um Novo Jogo
              substituirá o progresso anterior.
            </span>
          </div>
        )}

        {/* Cards das 5 Campanhas */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 9,
          }}
        >
          {CAMPAIGN_PRESETS.map((preset) => {
            const isSelected = preset.id === selectedMode;
            const badgeCls =
              preset.id === 'os_piores'
                ? 'badge-rose'
                : preset.id === 'supernovas'
                  ? 'badge-violet'
                  : preset.id === 'random'
                    ? 'badge-amber'
                    : preset.id === 'custom'
                      ? 'badge-emerald'
                      : 'badge-cyan';

            return (
              <button
                key={preset.id}
                type="button"
                className={`call-card ${isSelected ? 'selected' : ''}`}
                onClick={() => setSelectedMode(preset.id)}
              >
                {preset.bannerPath && (
                  <div className="campaign-card-banner">
                    <img
                      src={preset.bannerPath}
                      alt={`Arte oficial da ${preset.name}`}
                      loading="lazy"
                    />
                  </div>
                )}
                <div className="call-card-top">
                  <strong style={{ fontSize: '0.95rem' }}>{preset.name}</strong>
                  <span className={`badge ${badgeCls}`}>{preset.difficultyLabel}</span>
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--accent-cyan)', fontWeight: 600 }}>
                  {preset.tagline}
                </div>
                <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Prévia do Elenco Inicial (Skyfall / Supernovas / Os Piores) */}
        {selectedPreset.startingHeroIds && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: '0.8rem', letterSpacing: '0.04em' }}>
              ELENCO INICIAL — {selectedPreset.name.toUpperCase()} ({selectedPreset.startingHeroIds.length}{' '}
              HERÓIS):
            </strong>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                gap: 8,
              }}
            >
              {selectedPreset.startingHeroIds.map((id) => {
                const hero = ALL_VICA_HEROES.find((h) => h.id === id);
                if (!hero) return null;
                return (
                  <div
                    key={hero.id}
                    style={{
                      background: 'var(--bg-card)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 9,
                      padding: 9,
                      display: 'flex',
                      gap: 9,
                      alignItems: 'center',
                    }}
                  >
                    <HeroAvatarPlaceholder agent={hero} size={42} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.82rem' }}>{hero.name}</div>
                      <div
                        className="hero-codename"
                        style={{ color: hero.portraitPlaceholder.accentColor }}
                      >
                        "{hero.codename}" • OVR {calculateHeroOvr(hero.baseStats)}
                      </div>
                      <div className="mono" style={{ fontSize: '0.66rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                        {ALL_STAT_KEYS.map((k) => `${STAT_SHORT_LABELS[k]} ${hero.baseStats[k]}`).join(' • ')}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Campanha Aleatória */}
        {selectedMode === 'random' && (
          <div className="banner banner-info">
            <span>
              🎲 <strong>Sorteio Oficial:</strong> ao iniciar, 5 heróis serão sorteados
              aleatoriamente entre todos os <strong>{ALL_VICA_HEROES.length} personagens</strong>{' '}
              (Skyfall, Supernovas, Os Piores e Extras). Os demais ficam disponíveis para
              contratação na Base VICA!
            </span>
          </div>
        )}

        {/* Seletor da Campanha Livre (escolher 5 personagens) */}
        {selectedMode === 'custom' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong style={{ fontSize: '0.82rem' }}>
                ESCOLHA EXATAMENTE 5 HERÓIS ({customIds.length} / 5 selecionados)
              </strong>
              <div className="tab-row">
                {(['all', 'skyfall', 'supernovas', 'os_piores', 'extra'] as const).map((fac) => (
                  <button
                    key={fac}
                    type="button"
                    className={`btn btn-sm ${factionFilter === fac ? 'btn-active' : ''}`}
                    onClick={() => setFactionFilter(fac)}
                  >
                    {FACTION_LABELS[fac]}
                  </button>
                ))}
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
                gap: 8,
                maxHeight: 270,
                overflowY: 'auto',
                paddingRight: 4,
              }}
            >
              {filteredPool.map((hero) => {
                const picked = customIds.includes(hero.id);
                const disabled = !picked && customIds.length >= 5;
                return (
                  <button
                    key={hero.id}
                    type="button"
                    disabled={disabled}
                    className={`call-card ${picked ? 'selected' : ''}`}
                    style={{ opacity: disabled ? 0.5 : 1, padding: '8px 10px' }}
                    onClick={() => toggleCustomHero(hero.id)}
                  >
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <HeroAvatarPlaceholder agent={hero} size={38} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.8rem' }}>{hero.name}</div>
                        <div
                          className="hero-codename"
                          style={{ color: hero.portraitPlaceholder.accentColor }}
                        >
                          "{hero.codename}"
                        </div>
                        <div className="mono" style={{ fontSize: '0.64rem', color: 'var(--text-secondary)' }}>
                          {ALL_STAT_KEYS.map((k) => `${STAT_SHORT_LABELS[k]}${hero.baseStats[k]}`).join(' ')}
                        </div>
                      </div>
                      {picked && <span className="badge badge-emerald">✓</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
          <button type="button" className="btn" onClick={onClose} disabled={starting}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: '10px 20px', fontSize: '0.9rem' }}
            disabled={!canStart || starting}
            onClick={handleStart}
          >
            {starting
              ? 'Iniciando...'
              : selectedMode === 'custom' && customIds.length < 5
                ? `Selecione mais ${5 - customIds.length} herói(s)`
                : `INICIAR ${selectedPreset.name.toUpperCase()} →`}
          </button>
        </div>
      </div>
    </div>
  );
}
