import { useState } from 'react';
import type { CampaignState } from '../game/models/types';
import type { SaveSlotId, SaveSlotSummary } from '../storage/campaignStorage';
import type { UserSettings } from '../storage/settingsStorage';

interface SaveSettingsModalProps {
  state: CampaignState;
  hasSavedCampaign: boolean;
  activeSlotId: SaveSlotId;
  saveSlots: SaveSlotSummary[];
  inGame: boolean;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onManualSave: () => Promise<void>;
  onSaveToSlot: (slotId: SaveSlotId) => Promise<void>;
  onLoadSlot: (slotId: SaveSlotId) => Promise<{ ok: boolean; error?: string }>;
  onDeleteSlot: (slotId: SaveSlotId) => Promise<void>;
  onExportSave: () => string;
  onImportSave: (json: string) => Promise<{ ok: boolean; error?: string }>;
  onToggleRngAssistance: () => void;
  onApplySecretCode: (code: string) => { ok: boolean; message: string; appliedCode?: string };
  onOpenRelationshipEditor?: () => void;
  onClose: () => void;
}

export function SaveSettingsModal({
  state,
  hasSavedCampaign,
  activeSlotId,
  saveSlots,
  inGame,
  settings,
  onUpdateSettings,
  onManualSave,
  onSaveToSlot,
  onLoadSlot,
  onDeleteSlot,
  onExportSave,
  onImportSave,
  onToggleRngAssistance,
  onApplySecretCode,
  onOpenRelationshipEditor,
  onClose,
}: SaveSettingsModalProps) {
  const [importText, setImportText] = useState('');
  const [secretCodeInput, setSecretCodeInput] = useState('');
  const [codeFeedback, setCodeFeedback] = useState<{ ok: boolean; message: string; appliedCode?: string } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmDeleteSlot, setConfirmDeleteSlot] = useState<SaveSlotId | null>(null);

  const handleCopyExport = async () => {
    const json = onExportSave();
    try {
      await navigator.clipboard.writeText(json);
      setStatusMsg('JSON do save copiado para a área de transferência!');
    } catch {
      setImportText(json);
      setStatusMsg('Save gerado na caixa abaixo — copie manualmente.');
    }
  };

  const handleImport = async () => {
    if (!importText.trim()) return;
    const res = await onImportSave(importText);
    setStatusMsg(res.ok ? 'Save importado com sucesso no slot ativo!' : res.error ?? 'Erro ao importar.');
  };

  const rngActive = inGame ? state.rngAssistanceEnabled : settings.rngAssistanceByDefault;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="save-title">
      <div className="modal-card" style={{ maxWidth: 660 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 id="save-title" className="modal-title">
            ⚙ Configurações & 5 Slots de Save
          </h2>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            ✕ Fechar
          </button>
        </div>

        {/* Gerenciador de 5 Slots */}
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <strong style={{ fontSize: '0.84rem' }}>💾 Slots de Campanha (5 Slots)</strong>
            <span className="badge badge-cyan">
              Ativo: {activeSlotId.replace('slot_', 'Slot ')}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {saveSlots.map((slot) => {
              const isActive = slot.slotId === activeSlotId;
              return (
                <div
                  key={slot.slotId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    padding: '7px 10px',
                    borderRadius: 8,
                    background: 'rgba(7, 11, 18, 0.5)',
                    border: `1px solid ${isActive ? 'var(--accent-cyan)' : 'var(--border-subtle)'}`,
                  }}
                >
                  <div style={{ fontSize: '0.78rem' }}>
                    <strong>{slot.label}</strong>{' '}
                    {isActive && <span className="badge badge-cyan">Ativo</span>}
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                      {slot.empty
                        ? 'Slot vazio'
                        : slot.incompatible
                          ? 'Save de versão anterior (incompatível)'
                          : `${slot.campaignName} • Turno ${String(slot.shiftNumber ?? 1).padStart(2, '0')} • Verba $${slot.credits ?? 0} • ${slot.resolvedCount ?? 0} resolvida(s)`}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    {inGame && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={async () => {
                          await onSaveToSlot(slot.slotId);
                          setStatusMsg(`Campanha salva no ${slot.label}!`);
                        }}
                      >
                        Salvar
                      </button>
                    )}
                    {!slot.empty && !slot.incompatible && (
                      <button
                        type="button"
                        className="btn btn-sm btn-emerald"
                        onClick={async () => {
                          const res = await onLoadSlot(slot.slotId);
                          setStatusMsg(res.ok ? `${slot.label} carregado!` : res.error ?? 'Erro ao carregar.');
                        }}
                      >
                        Carregar
                      </button>
                    )}
                    {!slot.empty &&
                      (confirmDeleteSlot === slot.slotId ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={async () => {
                            await onDeleteSlot(slot.slotId);
                            setConfirmDeleteSlot(null);
                            setStatusMsg(`${slot.label} apagado.`);
                          }}
                        >
                          Confirmar
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => setConfirmDeleteSlot(slot.slotId)}
                        >
                          Apagar
                        </button>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Configurações de Jogabilidade */}
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 10,
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            fontSize: '0.82rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <strong>Assistência de RNG (Proteção anti-frustração)</strong>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                Eleva chances entre 1–14% para 15% e protege até 3 sucessos acima de 76% (desliga no
                Protocolo Crítico).
              </div>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${rngActive ? 'btn-emerald' : ''}`}
              onClick={() => {
                onUpdateSettings({ rngAssistanceByDefault: !rngActive });
                if (inGame) onToggleRngAssistance();
              }}
            >
              {rngActive ? 'Ativada' : 'Desativada'}
            </button>
          </div>

          <div className="divider" />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <strong>Velocidade padrão da simulação</strong>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                Define a velocidade inicial do relógio ao começar uma nova campanha.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 5 }}>
              {([1, 2, 4] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  className={`btn btn-sm ${settings.defaultSpeed === spd ? 'btn-active' : ''}`}
                  onClick={() => onUpdateSettings({ defaultSpeed: spd })}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          <div className="divider" />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <div>
              <strong>Reduzir animações visuais</strong>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                Desativa o pulso dos marcadores no mapa tático e suaviza transições.
              </div>
            </div>
            <button
              type="button"
              className={`btn btn-sm ${settings.reducedMotion ? 'btn-emerald' : ''}`}
              onClick={() => onUpdateSettings({ reducedMotion: !settings.reducedMotion })}
            >
              {settings.reducedMotion ? 'Ativada' : 'Desativada'}
            </button>
          </div>

          <div className="divider" />

          {/* Terminal discreto de códigos operacionais (sem revelar os códigos!) */}
          <form
            style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!inGame || !secretCodeInput.trim()) return;
              const res = onApplySecretCode(secretCodeInput);
              setCodeFeedback(res);
              setStatusMsg(res.message);
              if (res.ok) setSecretCodeInput('');
            }}
          >
            <div>
              <strong>Terminal Operacional VICA</strong>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                {inGame
                  ? 'Insira um código de autorização de teste, se possuir.'
                  : 'Inicie ou carregue uma campanha para utilizar códigos de autorização.'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                type="text"
                className="radio-text-input"
                value={secretCodeInput}
                disabled={!inGame}
                onChange={(e) => setSecretCodeInput(e.target.value)}
                placeholder="Digite o código..."
                autoComplete="off"
                aria-label="Código operacional VICA"
              />
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                disabled={!inGame || !secretCodeInput.trim()}
              >
                Aplicar
              </button>
            </div>
            {codeFeedback && (
              <div
                className={`banner ${codeFeedback.ok ? 'banner-emerald' : 'banner-warning'}`}
                style={{ padding: '7px 10px', fontSize: '0.76rem', flexWrap: 'wrap', gap: 8 }}
                role="status"
              >
                <span>{codeFeedback.message}</span>
                {codeFeedback.appliedCode === 'CUPID' && onOpenRelationshipEditor && (
                  <button
                    type="button"
                    className="btn btn-sm btn-amber"
                    onClick={() => {
                      onClose();
                      onOpenRelationshipEditor();
                    }}
                  >
                    💘 Abrir Seletor de Relacionamentos →
                  </button>
                )}
              </div>
            )}
          </form>
        </div>

        {/* Exportar / Importar */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {inGame && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                await onManualSave();
                setStatusMsg(`Campanha gravada no ${activeSlotId.replace('slot_', 'Slot ')}.`);
              }}
            >
              💾 Salvar Agora
            </button>
          )}
          <button
            type="button"
            className="btn"
            disabled={!hasSavedCampaign && !inGame}
            onClick={handleCopyExport}
          >
            📤 Exportar Save (JSON)
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label htmlFor="import-json" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Importar backup de campanha (JSON) no slot ativo:
          </label>
          <textarea
            id="import-json"
            rows={2}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Cole um JSON exportado da VICA aqui..."
            style={{
              width: '100%',
              background: '#070b12',
              border: '1px solid var(--border-subtle)',
              borderRadius: 8,
              padding: 8,
              fontFamily: 'var(--font-mono)',
              fontSize: '0.74rem',
            }}
          />
          <div>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!importText.trim()}
              onClick={handleImport}
            >
              📥 Importar Save
            </button>
          </div>
        </div>

        {statusMsg && <div className="banner banner-info">{statusMsg}</div>}
      </div>
    </div>
  );
}
