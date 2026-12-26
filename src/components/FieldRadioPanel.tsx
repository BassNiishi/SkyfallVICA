import { useEffect, useRef, useState } from 'react';
import type { AgentState, ShiftChatterEntry } from '../game/models/types';

interface FieldRadioPanelProps {
  activeAgents: readonly AgentState[];
  entries: readonly ShiftChatterEntry[];
  onSendMessage: (targetAgentId: string | 'all', message: string) => { ok: boolean; error?: string };
  onOpenFullHistory: () => void;
}

const QUICK_RADIO_PROMPTS = [
  { id: 'q_status', label: '📍 Pedir status', text: 'Qual o status da posição de vocês agora?' },
  { id: 'q_praise', label: '⭐ Incentivar', text: 'Ótimo trabalho lá fora, confio totalmente em vocês!' },
  { id: 'q_health', label: '✚ Checar saúde', text: 'Alguém ferido ou precisando de suporte médico?' },
  { id: 'q_focus', label: '⚡ Cobrar foco', text: 'Disciplina no canal — foco total nas ocorrências!' },
];

export function FieldRadioPanel({
  activeAgents,
  entries,
  onSendMessage,
  onOpenFullHistory,
}: FieldRadioPanelProps) {
  const [targetId, setTargetId] = useState<string | 'all'>('all');
  const [draft, setDraft] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);

  // Manter seleção válida se herói cair/sair
  const selectableAgents = activeAgents.filter((a) => a.availabilityStatus !== 'downed');
  const effectiveTarget =
    targetId === 'all' || selectableAgents.some((a) => a.id === targetId) ? targetId : 'all';

  // Exibir mensagens em ordem cronológica (mais recente no final, estilo chat ao vivo!)
  const chronological = [...entries].reverse();

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [entries.length]);

  const submitText = (textToSend: string) => {
    const res = onSendMessage(effectiveTarget, textToSend);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Não foi possível transmitir no rádio.');
      return;
    }
    setErrorMsg(null);
    setDraft('');
  };

  return (
    <section className="field-radio-panel" aria-label="Rádio de Campo em Tempo Real">
      <div className="field-radio-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span className="field-radio-live-dot" aria-hidden="true" />
          <span className="mono" style={{ fontSize: '0.69rem', color: 'var(--accent-cyan)', letterSpacing: '0.06em', fontWeight: 700 }}>
            📻 RÁDIO DE CAMPO AO VIVO ({entries.length})
          </span>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          style={{ padding: '2px 8px', fontSize: '0.66rem' }}
          onClick={onOpenFullHistory}
        >
          Histórico Completo
        </button>
      </div>

      {/* Seleção de canal/destinatário */}
      <div className="radio-targets-bar" role="group" aria-label="Canal do rádio">
        <button
          type="button"
          className={`radio-target-chip ${effectiveTarget === 'all' ? 'active' : ''}`}
          onClick={() => setTargetId('all')}
        >
          📡 Todos
        </button>
        {selectableAgents.map((ag) => (
          <button
            key={ag.id}
            type="button"
            className={`radio-target-chip ${effectiveTarget === ag.id ? 'active' : ''}`}
            style={{
              borderColor:
                effectiveTarget === ag.id ? ag.portraitPlaceholder.accentColor : undefined,
              color: ag.portraitPlaceholder.accentColor,
            }}
            onClick={() => setTargetId(ag.id)}
          >
            {ag.codename}
          </button>
        ))}
      </div>

      {/* Feed ao vivo */}
      <div ref={feedRef} className="field-radio-feed">
        {chronological.length === 0 ? (
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic', padding: '6px 2px' }}>
            Frequência aberta. Fale com a equipe em tempo real abaixo ou despache heróis para ouvir relatórios de campo!
          </div>
        ) : (
          chronological.map((entry) => (
            <div
              key={entry.id}
              className={`radio-msg-row ${entry.kind === 'operator_radio' ? 'from-operator' : ''}`}
              style={{ borderLeftColor: entry.accentColor }}
            >
              <strong style={{ color: entry.accentColor }}>{entry.codename}:</strong>{' '}
              <span>{entry.text}</span>
            </div>
          ))
        )}
      </div>

      {/* Atalhos rápidos + barra de mensagem em tempo real */}
      <div className="radio-quick-row">
        {QUICK_RADIO_PROMPTS.map((q) => (
          <button
            key={q.id}
            type="button"
            className="radio-quick-btn"
            onClick={() => submitText(q.text)}
          >
            {q.label}
          </button>
        ))}
      </div>

      <form
        className="radio-input-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) submitText(draft);
        }}
      >
        <input
          type="text"
          className="radio-text-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={
            effectiveTarget === 'all'
              ? 'Fale no rádio com a equipe em tempo real...'
              : `Falar no rádio com ${selectableAgents.find((a) => a.id === effectiveTarget)?.codename ?? 'herói'}...`
          }
          maxLength={220}
          aria-label="Mensagem de rádio em tempo real"
        />
        <button type="submit" className="btn btn-sm btn-primary" disabled={!draft.trim()}>
          Transmitir
        </button>
      </form>

      {errorMsg && (
        <div style={{ fontSize: '0.7rem', color: '#fda4af' }} role="alert">
          {errorMsg}
        </div>
      )}
    </section>
  );
}
