import { STAT_LABELS, type CallInstance, type DispatchRecord } from '../game/models/types';
import {
  evaluateComplicationOption,
  isComplicationOptionAvailable,
} from '../game/systems/ComplicationResolver';

interface ComplicationModalProps {
  call: CallInstance;
  dispatch: DispatchRecord;
  onChooseOption: (callId: string, optionId: string) => void;
}

export function ComplicationModal({
  call,
  dispatch,
  onChooseOption,
}: ComplicationModalProps) {
  const complication = call.complication;
  if (!complication) return null;

  const dispatchedIds = new Set(dispatch.assignments.map((a) => a.agentId));
  // Mostra sempre opções gerais (por atributo) + apenas bypasses específicos de heróis PRESENTES no despacho!
  const visibleOptions = complication.options.filter(
    (opt) => !opt.bypassAgentId || dispatchedIds.has(opt.bypassAgentId),
  );

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="comp-title"
    >
      <div className="modal-card" style={{ borderColor: 'var(--accent-rose)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="badge badge-rose">⚠ Interceptação de Campo</span>
          <span className="call-code">{call.code}</span>
        </div>

        <h2 id="comp-title" className="modal-title">
          {complication.title}
        </h2>

        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          {complication.description}
        </p>

        <div
          style={{
            background: 'rgba(7, 11, 18, 0.55)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 8,
            padding: '8px 10px',
            fontSize: '0.76rem',
            color: 'var(--text-secondary)',
          }}
        >
          <strong>Teste de limiar binário (Regra VICA):</strong> opções de atributo passam
          automaticamente se a equipe atingir o valor exigido no snapshot do despacho. Chance atual
          da missão: <strong className="mono">{Math.round(dispatch.displayedChance * 100)}%</strong>.
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {visibleOptions.map((opt) => {
            const available = isComplicationOptionAvailable(opt, dispatch);
            const preview = evaluateComplicationOption(opt, dispatch);
            const isSpecial = Boolean(opt.bypassAgentId);

            return (
              <button
                key={opt.id}
                type="button"
                className={`option-btn ${isSpecial ? 'special' : ''}`}
                disabled={!available}
                onClick={() => onChooseOption(call.id, opt.id)}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <strong style={{ fontSize: '0.88rem' }}>{opt.label}</strong>
                  {isSpecial ? (
                    <span className={`badge ${available ? 'badge-amber' : 'badge-muted'}`}>
                      {available ? 'Disponível na Equipe' : 'Agente Ausente'}
                    </span>
                  ) : opt.requiredStat && opt.threshold !== undefined ? (
                    <span className={`badge ${preview.passed ? 'badge-emerald' : 'badge-rose'}`}>
                      Equipe {STAT_LABELS[opt.requiredStat]} {dispatch.teamStatsSnapshot[opt.requiredStat]}/
                      {opt.threshold} — {preview.passed ? 'PASSA' : 'FALHA'}
                    </span>
                  ) : null}
                </div>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {opt.description}
                </span>
                <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--accent-cyan)' }}>
                  {preview.passed
                    ? `Efeito previsto: +${Math.round(opt.onPassChanceDelta * 100)}% chance`
                    : `Efeito previsto: ${Math.round(opt.onFailChanceDelta * 100)}% chance`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
