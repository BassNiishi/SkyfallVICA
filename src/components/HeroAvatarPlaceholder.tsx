import { useState } from 'react';
import type { AgentDefinition, EmblemType } from '../game/models/types';

interface HeroAvatarPlaceholderProps {
  agent: Pick<
    AgentDefinition,
    'name' | 'codename' | 'portraitPlaceholder' | 'portraitPath' | 'portraitFocus'
  >;
  size?: number;
  showPlaceholderTag?: boolean;
}

function renderEmblemPath(emblem: EmblemType) {
  switch (emblem) {
    case 'soundwave':
      return (
        <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" fill="none">
          <line x1="20" y1="32" x2="20" y2="48" />
          <line x1="28" y1="24" x2="28" y2="56" />
          <line x1="36" y1="16" x2="36" y2="64" />
          <line x1="44" y1="26" x2="44" y2="54" />
          <line x1="52" y1="30" x2="52" y2="50" />
          <line x1="60" y1="35" x2="60" y2="45" />
        </g>
      );
    case 'shield-star':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="none">
          <path d="M40 14 L60 22 V41 C60 54 51 62 40 67 C29 62 20 54 20 41 V22 Z" />
          <polygon
            points="40,26 43,35 52,35 45,40 48,49 40,44 32,49 35,40 28,35 37,35"
            fill="currentColor"
            opacity="0.7"
          />
        </g>
      );
    case 'shuriken':
      return (
        <g stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.22">
          <path d="M40 12 L46 34 L68 40 L46 46 L40 68 L34 46 L12 40 L34 34 Z" />
          <circle cx="40" cy="40" r="5" fill="#0d1522" />
        </g>
      );
    case 'scythe':
      return (
        <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" fill="none">
          <path d="M26 64 L50 18" />
          <path d="M50 18 C64 20 68 34 56 44 C52 34 46 28 34 28 Z" fill="currentColor" fillOpacity="0.28" />
          <circle cx="30" cy="56" r="3" fill="currentColor" />
        </g>
      );
    case 'chevron':
      return (
        <g stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <polyline points="22,30 40,18 58,30" />
          <polyline points="22,44 40,32 58,44" />
          <polyline points="22,58 40,46 58,58" />
        </g>
      );
    case 'density':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="none">
          <rect x="20" y="20" width="26" height="26" rx="4" fill="currentColor" fillOpacity="0.2" />
          <rect x="34" y="34" width="26" height="26" rx="4" strokeDasharray="4 2" />
        </g>
      );
    case 'darkblade':
      return (
        <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" fill="none">
          <line x1="22" y1="60" x2="58" y2="18" />
          <line x1="28" y1="42" x2="42" y2="54" />
          <path d="M58 18 L52 30 L46 24 Z" fill="currentColor" fillOpacity="0.35" />
        </g>
      );
    case 'violin-flame':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="currentColor" fillOpacity="0.2">
          <path d="M40 14 C52 26 58 38 52 52 C48 60 32 60 28 52 C22 38 28 26 40 14 Z" />
          <line x1="40" y1="22" x2="40" y2="62" strokeWidth="1.8" />
        </g>
      );
    case 'diamond':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="currentColor" fillOpacity="0.22">
          <polygon points="40,14 62,34 40,66 18,34" />
          <line x1="18" y1="34" x2="62" y2="34" />
        </g>
      );
    case 'cyber':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round">
          <rect x="24" y="24" width="32" height="32" rx="4" />
          <line x1="40" y1="12" x2="40" y2="24" />
          <line x1="40" y1="56" x2="40" y2="68" />
          <line x1="12" y1="40" x2="24" y2="40" />
          <line x1="56" y1="40" x2="68" y2="40" />
        </g>
      );
    case 'gravity':
      return (
        <g stroke="currentColor" strokeWidth="2" fill="none">
          <circle cx="40" cy="40" r="10" fill="currentColor" fillOpacity="0.35" />
          <ellipse cx="40" cy="40" rx="24" ry="10" transform="rotate(-25 40 40)" />
          <ellipse cx="40" cy="40" rx="24" ry="10" transform="rotate(25 40 40)" />
        </g>
      );
    case 'rings':
      return (
        <g stroke="currentColor" strokeWidth="2.3" fill="none">
          <circle cx="34" cy="38" r="14" />
          <circle cx="48" cy="42" r="14" />
        </g>
      );
    case 'snowflake':
      return (
        <g stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <line x1="40" y1="14" x2="40" y2="66" />
          <line x1="14" y1="40" x2="66" y2="40" />
          <line x1="22" y1="22" x2="58" y2="58" />
          <line x1="58" y1="22" x2="22" y2="58" />
        </g>
      );
    case 'crosshair':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="none">
          <circle cx="40" cy="40" r="18" />
          <line x1="40" y1="14" x2="40" y2="28" />
          <line x1="40" y1="52" x2="40" y2="66" />
          <line x1="14" y1="40" x2="28" y2="40" />
          <line x1="52" y1="40" x2="66" y2="40" />
        </g>
      );
    case 'bolt':
      return (
        <polygon
          points="44,12 22,44 38,44 34,68 58,34 42,34"
          stroke="currentColor"
          strokeWidth="2.4"
          fill="currentColor"
          fillOpacity="0.26"
          strokeLinejoin="round"
        />
      );
    case 'brain':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="currentColor" fillOpacity="0.18">
          <circle cx="34" cy="38" r="14" />
          <circle cx="46" cy="38" r="14" />
        </g>
      );
    case 'latex':
      return (
        <path
          d="M20 46 Q30 18 40 40 T60 34"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          fill="none"
        />
      );
    case 'trowel':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="currentColor" fillOpacity="0.22">
          <polygon points="40,16 58,46 22,46" />
          <line x1="40" y1="46" x2="40" y2="64" strokeWidth="3" />
        </g>
      );
    case 'bat':
      return (
        <path
          d="M14 38 Q26 24 34 36 L40 28 L46 36 Q54 24 66 38 Q54 42 48 52 L40 44 L32 52 Q26 42 14 38 Z"
          stroke="currentColor"
          strokeWidth="2"
          fill="currentColor"
          fillOpacity="0.28"
        />
      );
    case 'skull-dice':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="none">
          <rect x="20" y="20" width="40" height="40" rx="8" fill="currentColor" fillOpacity="0.16" />
          <circle cx="32" cy="32" r="3" fill="currentColor" />
          <circle cx="48" cy="32" r="3" fill="currentColor" />
          <circle cx="40" cy="44" r="3" fill="currentColor" />
        </g>
      );
    case 'claw':
      return (
        <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" fill="none">
          <path d="M22 60 Q28 34 38 16" />
          <path d="M36 62 Q42 36 50 18" />
          <path d="M50 58 Q56 38 62 24" />
        </g>
      );
    case 'crown':
      return (
        <path
          d="M16 56 L22 26 L34 42 L40 22 L46 42 L58 26 L64 56 Z"
          stroke="currentColor"
          strokeWidth="2.2"
          fill="currentColor"
          fillOpacity="0.24"
          strokeLinejoin="round"
        />
      );
    case 'thumb':
      return (
        <g stroke="currentColor" strokeWidth="2.4" fill="currentColor" fillOpacity="0.22">
          <rect x="28" y="20" width="24" height="40" rx="12" />
          <line x1="33" y1="34" x2="47" y2="34" />
        </g>
      );
    case 'mic':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round">
          <rect x="31" y="16" width="18" height="28" rx="9" fill="currentColor" fillOpacity="0.22" />
          <path d="M24 38 C24 50 56 50 56 38" />
          <line x1="40" y1="48" x2="40" y2="64" />
          <line x1="30" y1="64" x2="50" y2="64" />
        </g>
      );
    case 'parrot':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="currentColor" fillOpacity="0.22">
          <path d="M26 56 C24 34 34 20 48 20 C56 20 60 26 58 34 L66 38 L56 42 C54 54 44 60 26 56 Z" />
          <circle cx="48" cy="29" r="2.5" fill="currentColor" />
        </g>
      );
    case 'eye':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="none">
          <path d="M14 40 Q40 16 66 40 Q40 64 14 40 Z" fill="currentColor" fillOpacity="0.16" />
          <circle cx="36" cy="40" r="8" fill="currentColor" fillOpacity="0.35" />
          <circle cx="46" cy="38" r="3" fill="currentColor" />
        </g>
      );
    case 'mass':
      return (
        <g stroke="currentColor" strokeWidth="2.4" fill="currentColor" fillOpacity="0.22">
          <polygon points="40,14 62,32 54,62 26,62 18,32" />
          <circle cx="40" cy="42" r="7" fill="none" />
        </g>
      );
    case 'vector':
      return (
        <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <line x1="16" y1="60" x2="62" y2="18" />
          <polyline points="44,18 62,18 62,36" />
          <line x1="20" y1="30" x2="48" y2="58" strokeDasharray="4 4" />
        </g>
      );
    case 'singularity':
      return (
        <g stroke="currentColor" strokeWidth="2.1" fill="none">
          <circle cx="40" cy="40" r="8" fill="currentColor" fillOpacity="0.45" />
          <circle cx="40" cy="40" r="19" strokeDasharray="5 3" />
          <ellipse cx="40" cy="40" rx="28" ry="10" transform="rotate(-30 40 40)" />
          <ellipse cx="40" cy="40" rx="28" ry="10" transform="rotate(30 40 40)" />
        </g>
      );
    case 'rupture':
      return (
        <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <polygon points="40,14 62,38 50,64 26,60 18,34" fill="currentColor" fillOpacity="0.18" />
          <polyline points="38,16 34,36 46,42 36,62" />
        </g>
      );
    case 'wildcard':
      return (
        <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <polyline points="16,22 26,58 40,30 54,58 64,22" />
          <circle cx="40" cy="56" r="5" fill="currentColor" fillOpacity="0.35" />
        </g>
      );
    case 'spectra':
      return (
        <g stroke="currentColor" strokeWidth="2.2" fill="none">
          <circle cx="40" cy="40" r="7" fill="currentColor" fillOpacity="0.4" />
          <circle cx="40" cy="40" r="17" strokeDasharray="6 4" />
          <circle cx="40" cy="40" r="27" strokeOpacity="0.65" />
          <path d="M35 33 C45 30 46 38 40 40 C34 42 35 50 45 47" strokeWidth="2.4" />
        </g>
      );
    case 'atom':
      return (
        <g stroke="currentColor" strokeWidth="2" fill="none">
          <circle cx="40" cy="40" r="5" fill="currentColor" />
          <ellipse cx="40" cy="40" rx="26" ry="10" transform="rotate(30 40 40)" />
          <ellipse cx="40" cy="40" rx="26" ry="10" transform="rotate(-30 40 40)" />
          <ellipse cx="40" cy="40" rx="26" ry="10" transform="rotate(90 40 40)" />
        </g>
      );
    case 'flame':
      return (
        <path
          d="M40 12 C50 26 60 36 58 52 C56 62 49 68 40 68 C31 68 24 62 22 52 C20 38 30 30 34 22 C36 28 38 22 40 12 Z"
          stroke="currentColor"
          strokeWidth="2.2"
          fill="currentColor"
          fillOpacity="0.28"
          strokeLinejoin="round"
        />
      );
    case 'blood':
      return (
        <path
          d="M40 14 C52 32 58 44 58 52 C58 62 50 68 40 68 C30 68 22 62 22 52 C22 44 28 32 40 14 Z"
          stroke="currentColor"
          strokeWidth="2.2"
          fill="currentColor"
          fillOpacity="0.3"
        />
      );
  }
}

export function HeroAvatarPlaceholder({
  agent,
  size = 54,
  showPlaceholderTag = false,
}: HeroAvatarPlaceholderProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const { initials, code, accentColor, secondaryColor, emblem } = agent.portraitPlaceholder;

  if (agent.portraitPath && !imgFailed) {
    const borderPx = size >= 56 ? 2 : 1.5;
    const fx = agent.portraitFocus?.x ?? 50;
    const fy = agent.portraitFocus?.y ?? 20;
    const zoom = agent.portraitFocus?.zoom ?? 1.8;
    const safeId = code.replace(/[^a-zA-Z0-9_-]/g, '');
    const isDarkTheme = accentColor.toLowerCase() === '#111116' || accentColor.toLowerCase() === '#000000';
    const glowColor = isDarkTheme ? '#a1a1aa' : accentColor;
    const frameBg = isDarkTheme
      ? 'linear-gradient(135deg, #09090b 0%, #e4e4e7 24%, #18181b 55%, #000000 100%)'
      : `linear-gradient(135deg, ${accentColor} 0%, #f8fafc 22%, ${accentColor} 52%, ${secondaryColor} 100%)`;

    return (
      <div
        className="cyber-portrait-frame"
        style={{
          width: size,
          height: size,
          padding: borderPx,
          background: frameBg,
          filter: `drop-shadow(0 0 ${size >= 56 ? 8 : 5}px ${glowColor}88)`,
          flexShrink: 0,
        }}
        title={`${agent.name} "${agent.codename}" (${code})`}
      >
        <div
          className="cyber-portrait-inner"
          style={{
            background: `linear-gradient(180deg, #060914 0%, ${secondaryColor}66 65%, #04060d 100%)`,
          }}
        >
          {/* Fundo Cyberpunk Neon Dinâmico nas cores individuais do herói */}
          <svg
            className="cyber-portrait-bg"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <radialGradient id={`cyber-halo-${safeId}`} cx="50%" cy="46%" r="54%">
                <stop offset="0%" stopColor={accentColor} stopOpacity="0.62" />
                <stop offset="48%" stopColor={secondaryColor} stopOpacity="0.34" />
                <stop offset="100%" stopColor="#040711" stopOpacity="0.96" />
              </radialGradient>
              <linearGradient id={`cyber-beam-${safeId}`} x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor={accentColor} stopOpacity="0.78" />
                <stop offset="100%" stopColor={accentColor} stopOpacity="0" />
              </linearGradient>
            </defs>

            <rect width="100" height="100" fill={`url(#cyber-halo-${safeId})`} />

            {/* Horizonte cyberpunk / silhueta de arranha-céus */}
            <g fill="#050814" fillOpacity="0.88">
              <rect x="0" y="34" width="13" height="66" />
              <rect x="11" y="48" width="11" height="52" />
              <rect x="20" y="60" width="9" height="40" />
              <rect x="71" y="56" width="10" height="44" />
              <rect x="79" y="42" width="11" height="58" />
              <rect x="88" y="28" width="12" height="72" />
            </g>

            {/* Filetes de neon e janelas iluminadas nas torres */}
            <g fill={accentColor} opacity="0.72">
              <rect x="3" y="40" width="2.2" height="2.2" />
              <rect x="7" y="40" width="2.2" height="2.2" />
              <rect x="3" y="46" width="2.2" height="2.2" />
              <rect x="7" y="52" width="2.2" height="2.2" />
              <rect x="3" y="58" width="2.2" height="2.2" />
              <rect x="14" y="54" width="2" height="2" />
              <rect x="18" y="60" width="2" height="2" />
              <rect x="82" y="48" width="2" height="2" />
              <rect x="86" y="54" width="2" height="2" />
              <rect x="91" y="34" width="2.2" height="2.2" />
              <rect x="95" y="40" width="2.2" height="2.2" />
              <rect x="91" y="46" width="2.2" height="2.2" />
              <rect x="95" y="52" width="2.2" height="2.2" />
              <rect x="91" y="58" width="2.2" height="2.2" />
            </g>

            {/* Letreiros verticais e feixes neon cyberpunk */}
            <rect x="10.5" y="36" width="1.4" height="32" fill={`url(#cyber-beam-${safeId})`} />
            <rect x="88" y="30" width="1.4" height="38" fill={`url(#cyber-beam-${safeId})`} />
            <line
              x1="0"
              y1="82"
              x2="100"
              y2="82"
              stroke={accentColor}
              strokeOpacity="0.28"
              strokeWidth="0.9"
            />
            <line
              x1="18"
              y1="8"
              x2="18"
              y2="38"
              stroke={accentColor}
              strokeOpacity="0.24"
              strokeWidth="0.8"
            />
            <line
              x1="82"
              y1="6"
              x2="82"
              y2="34"
              stroke={accentColor}
              strokeOpacity="0.24"
              strokeWidth="0.8"
            />
          </svg>

          {/* Recorte transparente do herói centralizado no rosto */}
          <img
            src={agent.portraitPath}
            alt={`Retrato de ${agent.name} (${agent.codename})`}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="cyber-portrait-img"
            style={{
              width: `${zoom * 100}%`,
              transform: `translate(-${fx}%, -${fy}%)`,
              filter: `drop-shadow(0 0 3px ${accentColor}cc)`,
            }}
          />

          {/* Vinheta neon + scanlines sutis */}
          <div
            className="cyber-portrait-sheen"
            style={{
              boxShadow: `inset 0 0 ${size >= 56 ? 12 : 8}px ${accentColor}44`,
            }}
            aria-hidden="true"
          />
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 3,
        flexShrink: 0,
      }}
      title={`Placeholder visual de ${agent.name} "${agent.codename}" (${code})`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 80 80"
        role="img"
        aria-label={`Placeholder de retrato: ${agent.name} ${agent.codename}`}
        style={{
          borderRadius: 10,
          border: `1.5px solid ${accentColor}`,
          background: `linear-gradient(145deg, ${secondaryColor}55, #080d14)`,
          display: 'block',
        }}
      >
        <defs>
          <pattern
            id={`hatch-${code}`}
            width="8"
            height="8"
            patternTransform="rotate(45 0 0)"
            patternUnits="userSpaceOnUse"
          >
            <line x1="0" y1="0" x2="0" y2="8" stroke={accentColor} strokeOpacity="0.14" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="80" height="80" fill={`url(#hatch-${code})`} />
        <g style={{ color: accentColor }} opacity="0.45">
          {renderEmblemPath(emblem)}
        </g>
        <text
          x="40"
          y="46"
          textAnchor="middle"
          fill="#f8fafc"
          fontFamily="Chakra Petch, sans-serif"
          fontWeight="700"
          fontSize="24"
          letterSpacing="1"
        >
          {initials}
        </text>
        <rect x="10" y="61" width="60" height="13" rx="3" fill="#070b12" fillOpacity="0.82" />
        <text
          x="40"
          y="70.5"
          textAnchor="middle"
          fill={accentColor}
          fontFamily="JetBrains Mono, monospace"
          fontWeight="700"
          fontSize="8.5"
        >
          {code}
        </text>
      </svg>
      {showPlaceholderTag && (
        <span
          style={{
            fontSize: '0.58rem',
            fontFamily: 'var(--font-mono)',
            color: 'var(--text-muted)',
            letterSpacing: '0.05em',
          }}
        >
          [PLACEHOLDER]
        </span>
      )}
    </div>
  );
}
