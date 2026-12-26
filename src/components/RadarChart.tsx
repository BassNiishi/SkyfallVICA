import { ALL_STAT_KEYS, STAT_SHORT_LABELS, type StatVector } from '../game/models/types';

interface RadarChartProps {
  requirements?: StatVector;
  teamStats: StatVector;
  hideRequirements?: boolean;
  size?: number;
}

function polarToCartesian(cx: number, cy: number, radius: number, angleRad: number) {
  return {
    x: cx + radius * Math.cos(angleRad),
    y: cy + radius * Math.sin(angleRad),
  };
}

function buildPolygonPoints(
  stats: StatVector,
  cx: number,
  cy: number,
  maxRadius: number,
  maxScale: number,
): string {
  return ALL_STAT_KEYS.map((key, idx) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / ALL_STAT_KEYS.length;
    const ratio = Math.max(0, Math.min(maxScale, stats[key])) / maxScale;
    const pt = polarToCartesian(cx, cy, maxRadius * ratio, angle);
    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }).join(' ');
}

export function RadarChart({
  requirements,
  teamStats,
  hideRequirements = false,
  size = 180,
}: RadarChartProps) {
  const cx = size / 2;
  const cy = size / 2;
  const maxRadius = size * 0.34;
  const rings = [0.25, 0.5, 0.75, 1];

  const allVals = [
    ...ALL_STAT_KEYS.map((k) => teamStats[k]),
    ...(!hideRequirements && requirements ? ALL_STAT_KEYS.map((k) => requirements[k]) : []),
  ];
  const maxScale = Math.max(10, ...allVals);

  const reqPoints =
    !hideRequirements && requirements
      ? buildPolygonPoints(requirements, cx, cy, maxRadius, maxScale)
      : null;
  const teamPoints = buildPolygonPoints(teamStats, cx, cy, maxRadius, maxScale);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="Gráfico radar dos atributos da equipe"
    >
      {rings.map((r) => {
        const pts = ALL_STAT_KEYS.map((_, idx) => {
          const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / ALL_STAT_KEYS.length;
          const pt = polarToCartesian(cx, cy, maxRadius * r, angle);
          return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
        }).join(' ');
        return (
          <polygon
            key={r}
            points={pts}
            fill="none"
            stroke="rgba(148, 163, 184, 0.18)"
            strokeWidth="1"
          />
        );
      })}

      {ALL_STAT_KEYS.map((key, idx) => {
        const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / ALL_STAT_KEYS.length;
        const end = polarToCartesian(cx, cy, maxRadius, angle);
        const labelPos = polarToCartesian(cx, cy, maxRadius + 18, angle);
        const met =
          !hideRequirements && requirements ? teamStats[key] >= requirements[key] : teamStats[key] > 0;
        return (
          <g key={key}>
            <line
              x1={cx}
              y1={cy}
              x2={end.x}
              y2={end.y}
              stroke="rgba(148, 163, 184, 0.22)"
              strokeWidth="1"
            />
            <text
              x={labelPos.x}
              y={labelPos.y + 3}
              textAnchor="middle"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
              fill={met ? '#6ee7b7' : '#9bb0c9'}
            >
              {STAT_SHORT_LABELS[key]}
            </text>
          </g>
        );
      })}

      {reqPoints && (
        <polygon
          points={reqPoints}
          fill="rgba(245, 158, 11, 0.14)"
          stroke="#f59e0b"
          strokeWidth="1.8"
          strokeDasharray="4 2"
        />
      )}

      <polygon
        points={teamPoints}
        fill="rgba(34, 211, 238, 0.28)"
        stroke="#22d3ee"
        strokeWidth="2.2"
      />
    </svg>
  );
}
