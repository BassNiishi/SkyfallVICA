import type {
  AgentState,
  CallCategory,
  CallInstance,
  DispatchRecord,
} from '../game/models/types';

interface TacticalMapProps {
  agents: AgentState[];
  calls: CallInstance[];
  dispatches: DispatchRecord[];
  selectedCallId: string | null;
  clockMs: number;
  onSelectCall: (callId: string) => void;
}

const HQ_POS = { x: 50, y: 50 };

function getCategoryColor(category: CallCategory): string {
  switch (category) {
    case 'disaster':
      return '#f59e0b';
    case 'crime':
      return '#38bdf8';
    case 'terrorism':
      return '#a855f7';
    case 'calamity':
      return '#f43f5e';
  }
}

export function TacticalMap({
  agents,
  calls,
  dispatches,
  selectedCallId,
  clockMs,
  onSelectCall,
}: TacticalMapProps) {
  const agentMap = new Map(agents.map((a) => [a.id, a]));
  const wanderingAgents = agents.filter(
    (a) => a.availabilityStatus === 'wandering' && a.wanderPos,
  );
  const visibleCalls = calls.filter(
    (c) =>
      c.status === 'open' ||
      c.status === 'traveling' ||
      c.status === 'working' ||
      c.status === 'awaiting_complication',
  );

  return (
    <div className="tactical-map-wrapper" aria-label="Mapa Tático da jurisdição VICA">
      <svg className="map-svg" viewBox="0 0 600 300" preserveAspectRatio="xMidYMid meet">
        {/* Grade topográfica */}
        <g stroke="rgba(148, 163, 184, 0.1)" strokeWidth="1">
          {[60, 120, 180, 240, 300, 360, 420, 480, 540].map((x) => (
            <line key={`v-${x}`} x1={x} y1={0} x2={x} y2={300} />
          ))}
          {[50, 100, 150, 200, 250].map((y) => (
            <line key={`h-${y}`} x1={0} y1={y} x2={600} y2={y} />
          ))}
        </g>

        {/* Contornos estilizados de setores urbanos */}
        <path
          d="M 40 245 Q 160 215 260 240 T 560 210"
          fill="none"
          stroke="rgba(34, 211, 238, 0.14)"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <circle
          cx={HQ_POS.x * 6}
          cy={HQ_POS.y * 3}
          r="95"
          fill="none"
          stroke="rgba(34, 211, 238, 0.14)"
          strokeDasharray="6 6"
        />
        <circle
          cx={HQ_POS.x * 6}
          cy={HQ_POS.y * 3}
          r="165"
          fill="none"
          stroke="rgba(148, 163, 184, 0.08)"
          strokeDasharray="4 8"
        />

        {/* Rótulos de setor */}
        <g fill="rgba(148, 163, 184, 0.34)" fontFamily="JetBrains Mono, monospace" fontSize="9">
          <text x="16" y="20">SETOR NOROESTE // PERÍMETRO</text>
          <text x="445" y="20">DISTRITO FINANCEIRO</text>
          <text x="16" y="288">TÚNEL OESTE</text>
          <text x="462" y="288">DOCAS DO LESTE</text>
        </g>

        {/* Linhas de deslocamento e ícones coloridos individuais por personagem! */}
        {visibleCalls.map((call) => {
          if (!call.activeDispatchId) return null;
          const dispatch = dispatches.find((d) => d.id === call.activeDispatchId);
          if (!dispatch) return null;
          const tx = call.sector.x * 6;
          const ty = call.sector.y * 3;
          const sx = HQ_POS.x * 6;
          const sy = HQ_POS.y * 3;

          const travelProgress =
            call.status === 'traveling'
              ? Math.max(
                  0,
                  Math.min(1, (clockMs - dispatch.dispatchedAtMs) / Math.max(1, dispatch.travelDurationMs)),
                )
              : 1;

          const teamMembers = dispatch.assignments
            .map((a) => agentMap.get(a.agentId))
            .filter((a): a is AgentState => Boolean(a));
          const leadColor = teamMembers[0]?.portraitPlaceholder.accentColor ?? '#22d3ee';

          const curX = sx + (tx - sx) * travelProgress;
          const curY = sy + (ty - sy) * travelProgress;

          return (
            <g key={`route-${call.id}`}>
              <line
                x1={sx}
                y1={sy}
                x2={tx}
                y2={ty}
                stroke={leadColor}
                strokeOpacity="0.55"
                strokeWidth="2"
                strokeDasharray="5 4"
              />
              {teamMembers.map((hero, idx) => {
                const spread = (idx - (teamMembers.length - 1) / 2) * 14;
                const heroX =
                  call.status === 'traveling'
                    ? curX + spread * 0.7
                    : tx + Math.cos((idx * Math.PI * 2) / Math.max(1, teamMembers.length) + clockMs / 2500) * 18;
                const heroY =
                  call.status === 'traveling'
                    ? curY - Math.abs(spread) * 0.35
                    : ty + Math.sin((idx * Math.PI * 2) / Math.max(1, teamMembers.length) + clockMs / 2500) * 18;
                const color = hero.portraitPlaceholder.accentColor;

                return (
                  <g key={`mv-${call.id}-${hero.id}`} transform={`translate(${heroX}, ${heroY})`}>
                    <circle
                      r="9.5"
                      fill="#070b12"
                      stroke={color}
                      strokeWidth="2.2"
                    />
                    <circle r="7.5" fill={color} fillOpacity="0.26" />
                    <text
                      x="0"
                      y="3"
                      textAnchor="middle"
                      fill="#f8fafc"
                      fontFamily="Chakra Petch, sans-serif"
                      fontSize="7.5"
                      fontWeight="700"
                    >
                      {hero.portraitPlaceholder.initials}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}

        {/* Heróis "passeando" pelo mapa (insatisfeitos / insubordinados / bêbado / espião) */}
        {wanderingAgents.map((hero) => {
          const basePos = hero.wanderPos!;
          const driftX = Math.sin(clockMs / 1800 + hero.id.length) * 12;
          const driftY = Math.cos(clockMs / 2100 + hero.id.length) * 8;
          const wx = Math.max(24, Math.min(576, basePos.x * 6 + driftX));
          const wy = Math.max(24, Math.min(276, basePos.y * 3 + driftY));
          const color = hero.portraitPlaceholder.accentColor;

          return (
            <g key={`wander-${hero.id}`} transform={`translate(${wx}, ${wy})`}>
              <circle r="13" fill={color} fillOpacity="0.16" stroke={color} strokeDasharray="3 2" strokeWidth="1.4" />
              <circle r="9.5" fill="#070b12" stroke={color} strokeWidth="2.2" />
              <text
                x="0"
                y="3"
                textAnchor="middle"
                fill="#f8fafc"
                fontFamily="Chakra Petch, sans-serif"
                fontSize="7.5"
                fontWeight="700"
              >
                {hero.portraitPlaceholder.initials}
              </text>
              <text
                x="0"
                y="21"
                textAnchor="middle"
                fill={color}
                fontFamily="JetBrains Mono, monospace"
                fontSize="7"
                fontWeight="700"
              >
                🚶 {hero.codename}
              </text>
            </g>
          );
        })}

        {/* Base VICA */}
        <g transform={`translate(${HQ_POS.x * 6}, ${HQ_POS.y * 3})`}>
          <polygon
            points="0,-10 9,-5 9,5 0,10 -9,5 -9,-5"
            fill="#0e7490"
            stroke="#22d3ee"
            strokeWidth="1.6"
          />
          <text
            x="0"
            y="22"
            textAnchor="middle"
            fill="#67e8f9"
            fontFamily="Chakra Petch, sans-serif"
            fontSize="9.5"
            fontWeight="700"
          >
            BASE VICA
          </text>
        </g>

        {/* Marcadores das ocorrências */}
        {visibleCalls.map((call) => {
          const cx = call.sector.x * 6;
          const cy = call.sector.y * 3;
          const color = getCategoryColor(call.category);
          const isSelected = call.id === selectedCallId;
          const isUrgent = call.status === 'awaiting_complication' || call.risk === 'critical';

          return (
            <g
              key={call.id}
              className="map-pin"
              transform={`translate(${cx}, ${cy})`}
              onClick={() => onSelectCall(call.id)}
              role="button"
              tabIndex={0}
              aria-label={`Selecionar ocorrência ${call.code}: ${call.title}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectCall(call.id);
                }
              }}
            >
              {(call.status === 'open' || isUrgent) && (
                <circle
                  cx={0}
                  cy={0}
                  r={12}
                  fill="none"
                  stroke={call.status === 'awaiting_complication' ? '#f43f5e' : color}
                  strokeWidth="2"
                  className="pulse-ring"
                />
              )}
              {isSelected && (
                <circle
                  cx={0}
                  cy={0}
                  r={15}
                  fill="none"
                  stroke="#eef4fb"
                  strokeWidth="1.8"
                  strokeDasharray="3 2"
                />
              )}
              <circle
                cx={0}
                cy={0}
                r={9.5}
                fill={call.status === 'open' ? color : '#0d1522'}
                stroke={color}
                strokeWidth="2.4"
              />
              <text
                x={0}
                y={3.5}
                textAnchor="middle"
                fill={call.status === 'open' ? '#070b12' : color}
                fontFamily="JetBrains Mono, monospace"
                fontWeight="700"
                fontSize="8.5"
              >
                {call.status === 'awaiting_complication'
                  ? '!'
                  : call.status === 'working'
                    ? '⚙'
                    : call.status === 'traveling'
                      ? '»'
                      : call.maxSlots}
              </text>
              <rect
                x={-30}
                y={13}
                width={60}
                height={14}
                rx={3}
                fill="#070b12"
                fillOpacity="0.86"
                stroke={isSelected ? '#22d3ee' : 'rgba(148,163,184,0.25)'}
                strokeWidth="0.8"
              />
              <text
                x={0}
                y={22.5}
                textAnchor="middle"
                fill="#eef4fb"
                fontFamily="JetBrains Mono, monospace"
                fontSize="8"
                fontWeight="600"
              >
                {call.code}
              </text>
            </g>
          );
        })}
      </svg>

      {visibleCalls.length === 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            pointerEvents: 'none',
          }}
        >
          <span className="badge badge-emerald" style={{ padding: '6px 12px', fontSize: '0.78rem' }}>
            Nenhum incidente ativo no radar — aguardando novas chamadas
          </span>
        </div>
      )}
    </div>
  );
}
