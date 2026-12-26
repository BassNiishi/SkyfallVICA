interface BriefingModalProps {
  onStart: () => void;
}

export function BriefingModal({ onStart }: BriefingModalProps) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="briefing-title">
      <div className="modal-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="vica-crest" aria-hidden="true">
            VICA
          </div>
          <div>
            <span className="badge badge-cyan">Acesso Autorizado • Nível Operador</span>
            <h2 id="briefing-title" className="modal-title" style={{ marginTop: 4 }}>
              Bem-vindo à Fundação VICA
            </h2>
          </div>
        </div>

        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          A <strong>VICA</strong> registra super-humanos e coordena equipes para conter{' '}
          <strong>desastres</strong>, <strong>crimes</strong>, <strong>terrorismo</strong> e{' '}
          <strong>calamidades</strong>. Seu trabalho é dividido em <strong>Turnos</strong> e{' '}
          <strong>Momentos Entre Turnos na Base VICA</strong>.
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 10,
            fontSize: '0.8rem',
          }}
        >
          <div className="ability-mini" style={{ borderLeftColor: 'var(--accent-cyan)' }}>
            <strong>1. Durante o Turno (Só Missões)</strong>
            <br />
            Leia atentamente a <strong>sinopse</strong> de cada ocorrência para deduzir os atributos
            necessários (requisitos e % de chance ficam ocultos!). O <strong>Turno 01</strong> traz
            6 ocorrências e escala conforme os turnos avançam.
          </div>
          <div className="ability-mini" style={{ borderLeftColor: 'var(--accent-emerald)' }}>
            <strong>2. Entre Turnos & Break Social</strong>
            <br />
            Ao encerrar o turno, acompanhe interações espontâneas da equipe, distribua pontos de
            atributo, evolua instalações (Nv.1–5), contrate reforços e escale o próximo turno!
          </div>
          <div className="ability-mini" style={{ borderLeftColor: 'var(--accent-amber)' }}>
            <strong>3. ✈ Aeronave Skyfall (Chefões)</strong>
            <br />
            A partir do <strong>Turno 03</strong>, a <strong>Aeronave Skyfall</strong> libera
            viagens entre turnos até o território de cada chefão — com memória dos confrontos!
          </div>
          <div className="ability-mini" style={{ borderLeftColor: 'var(--accent-violet)' }}>
            <strong>4. Inteligência Social & Lealdade</strong>
            <br />
            Heróis têm emoções, memórias e opiniões sobre o Operador. Insubordinados podem invadir
            missões ou sair passeando; cuide das relações no Break Social!
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: '10px 20px', fontSize: '0.9rem' }}
            onClick={onStart}
          >
            ASSUMIR CONSOLE — INICIAR TURNO 01
          </button>
        </div>
      </div>
    </div>
  );
}
