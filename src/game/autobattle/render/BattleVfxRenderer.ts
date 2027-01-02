import type {
  RenderedAoEBlast,
  RenderedDeathZone,
  RenderedFloatingText,
  RenderedGetsugaWave,
  RenderedProjectile,
  RenderedShoveArm,
  RenderedSonicChannel,
} from './AutobattlePlayback';

/**
 * Renderizador de Efeitos Visuais Pixel-Art (Etapa 3):
 * - Projéteis por elemento/poder
 * - Explosões de AoE & ondas de choque
 * - Feixe Sônico Colossal da Ultimate do Playlist (3s carga + 5s raio gigante estilo Vel'Koz)
 * - Números flutuantes de dano, crítico, cura, escudo e status
 */
export function drawProjectile(ctx: CanvasRenderingContext2D, p: RenderedProjectile): void {
  const x = Math.round(p.fromX + (p.toX - p.fromX) * p.progress);
  const y = Math.round(p.fromY + (p.toY - p.fromY) * p.progress);
  const tailT = Math.max(0, p.progress - 0.16);
  const tx = Math.round(p.fromX + (p.toX - p.fromX) * tailT);
  const ty = Math.round(p.fromY + (p.toY - p.fromY) * tailT);

  ctx.save();
  switch (p.style) {
    case 'sonic': {
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#bbf7d0';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(tx, ty, 3, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'fire': {
      ctx.strokeStyle = '#ea580c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(x - 2, y - 2, 4, 4);
      break;
    }
    case 'electric': {
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo((tx + x) / 2, (ty + y) / 2 - 3);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 1, y - 1, 3, 3);
      break;
    }
    case 'psychic': {
      ctx.fillStyle = '#ec4899';
      ctx.fillRect(x - 3, y - 3, 6, 6);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 4, y - 4, 8, 8);
      break;
    }
    case 'ice': {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(x - 2, y - 2, 4, 4);
      break;
    }
    case 'cyber':
    case 'laser': {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 1, y - 1, 2, 2);
      break;
    }
    case 'shuriken': {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x - 2, y - 1, 5, 2);
      ctx.fillRect(x - 1, y - 2, 2, 5);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(x, y, 1, 1);
      break;
    }
    case 'ring': {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    default: {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x - 1, y - 1, 3, 3);
      break;
    }
  }
  ctx.restore();
}

export function drawAoEBlast(ctx: CanvasRenderingContext2D, blast: RenderedAoEBlast): void {
  const x = Math.round(blast.x);
  const y = Math.round(blast.y);
  const alpha = Math.max(0, 1 - blast.progress);
  const curRx = Math.max(4, Math.round(blast.radius * (0.4 + blast.progress * 0.75)));
  const curRy = Math.max(3, Math.round(curRx * 0.56));

  ctx.save();
  ctx.globalAlpha = alpha * 0.45;
  ctx.fillStyle = blast.color;
  ctx.beginPath();
  ctx.ellipse(x, y, curRx, curRy, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = alpha * 0.9;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(x, y, curRx, curRy, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Desenha a Ultimate do Playlist (Eddie Blake):
 * - Fase 'charging' (3s): anéis sônicos convergentes + barra de carga amarela/verde (pode ser interrompida por Stun!)
 * - Fase 'firing' (5s): feixe sônico COLOSSAL (muito longo e largo, estilo Vel'Koz) atravessando a arena!
 */
export function drawSonicChannelAndBeam(
  ctx: CanvasRenderingContext2D,
  ch: RenderedSonicChannel,
  timeSec: number,
): void {
  const sx = Math.round(ch.x);
  const sy = Math.round(ch.y);

  ctx.save();
  if (ch.phase === 'charging') {
    // Anéis sônicos convergindo durante os 3 segundos de carregamento
    const ringR = Math.max(4, Math.round((1 - (ch.progress * 3) % 1) * 26));
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(sx, sy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(3, ringR - 7), 0, Math.PI * 2);
    ctx.stroke();

    // Linha-mira pontilhada até o boss
    ctx.strokeStyle = 'rgba(74, 222, 128, 0.45)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ch.targetX, ch.targetY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Barra de carga 3s acima do Playlist
    const bw = 28;
    const bx = sx - 14;
    const by = sy - 22;
    ctx.fillStyle = '#070b12';
    ctx.fillRect(bx - 1, by - 1, bw + 2, 5);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(bx, by, Math.round(bw * ch.progress), 3);
    ctx.restore();
    return;
  }

  // FASE 'firing' (5s): FEIXE SÔNICO COLOSSAL ESTILO VEL'KOZ (MUITO LONGO E LARGO!)
  const ang = Math.atan2(ch.targetY - sy, ch.targetX - sx);
  const beamLen = 340; // atravessa toda a arena 320x180!
  const ex = sx + Math.cos(ang) * beamLen;
  const ey = sy + Math.sin(ang) * beamLen;
  const pulse = Math.sin(timeSec * 28) * 2.5;

  // Aura externa verde-esmeralda (bem larga!)
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(21, 128, 61, 0.55)';
  ctx.lineWidth = 22 + pulse;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Corpo vibrante verde neon
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 14 + pulse * 0.6;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Núcleo branco incandescente
  ctx.strokeStyle = '#f0fdf4';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Ondas acústicas viajando ao longo do feixe
  for (let i = 0; i < 6; i++) {
    const t = ((timeSec * 3.4 + i / 6) % 1) * 0.85;
    const wx = sx + Math.cos(ang) * (beamLen * t);
    const wy = sy + Math.sin(ang) * (beamLen * t);
    ctx.strokeStyle = '#bbf7d0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(wx, wy, 9, ang - 0.9, ang + 0.9);
    ctx.stroke();
  }

  // Impacto ressonante no Boss
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(Math.round(ch.targetX), Math.round(ch.targetY), 14 + pulse, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

export function drawFloatingText(ctx: CanvasRenderingContext2D, ft: RenderedFloatingText): void {
  const x = Math.round(ft.x);
  const y = Math.round(ft.y - ft.progress * 16);
  const alpha = ft.progress < 0.7 ? 1 : Math.max(0, 1 - (ft.progress - 0.7) / 0.3);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let color = '#f8fafc';
  let font = 'bold 7px monospace';
  if (ft.kind === 'crit') {
    color = '#fde047';
    font = 'bold 9px monospace';
  } else if (ft.kind === 'heal' || ft.kind === 'revive') {
    color = '#4ade80';
    font = 'bold 8px monospace';
  } else if (ft.kind === 'shield') {
    color = '#38bdf8';
  } else if (ft.kind === 'transform') {
    color = '#fb7185';
    font = 'bold 8px monospace';
  } else if (ft.kind === 'status') {
    color = '#fcd34d';
    font = 'bold 6px monospace';
  }

  ctx.font = font;
  // Contorno pixelado escuro para máxima legibilidade em qualquer cenário
  ctx.fillStyle = '#050811';
  ctx.fillText(ft.text, x - 1, y);
  ctx.fillText(ft.text, x + 1, y);
  ctx.fillText(ft.text, x, y - 1);
  ctx.fillText(ft.text, x, y + 1);

  ctx.fillStyle = color;
  ctx.fillText(ft.text, x, y);
  ctx.restore();
}

/**
 * Desenha o Domínio da Morte (Shinigami Girl Nv.05): círculo espectral persistente no chão.
 */
export function drawDeathZone(
  ctx: CanvasRenderingContext2D,
  zone: RenderedDeathZone,
  timeSec: number,
): void {
  const x = Math.round(zone.x);
  const y = Math.round(zone.y);
  const rx = Math.round(zone.radius);
  const ry = Math.round(zone.radius * 0.56);
  const fade = zone.progress > 0.85 ? Math.max(0, (1 - zone.progress) / 0.15) : 1;
  const pulse = Math.sin(timeSec * 8) * 1.5;

  ctx.save();
  ctx.globalAlpha = fade * 0.34;
  ctx.fillStyle = '#4c1d95';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = fade * 0.78;
  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(x, y, rx + pulse * 0.5, ry + pulse * 0.3, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Anel rúnico interno girando
  ctx.strokeStyle = '#f0abfc';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.ellipse(x, y, Math.round(rx * 0.65), Math.round(ry * 0.65), 0, timeSec * 2, timeSec * 2 + Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/**
 * Desenha o Getsuga (Shinigami Girl 3º golpe / 2º na Forma do Cavaleiro):
 * onda espectral crescente em linha que atravessa o alvo!
 */
export function drawGetsugaWave(
  ctx: CanvasRenderingContext2D,
  wave: RenderedGetsugaWave,
): void {
  const ang = Math.atan2(wave.toY - wave.fromY, wave.toX - wave.fromX);
  const travel = wave.length * wave.progress;
  const cx = Math.round(wave.fromX + Math.cos(ang) * travel);
  const cy = Math.round(wave.fromY + Math.sin(ang) * travel);
  const alpha = Math.max(0, 1 - wave.progress * 0.75);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.rotate(ang);

  // Crescente espectral roxo/negro
  ctx.strokeStyle = '#2e1065';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(-4, 0, 13, -1.05, 1.05);
  ctx.stroke();

  ctx.strokeStyle = '#c084fc';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(-3, 0, 12, -0.95, 0.95);
  ctx.stroke();

  ctx.strokeStyle = '#faf5ff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(-2, 0, 11, -0.7, 0.7);
  ctx.stroke();

  ctx.restore();
}

/**
 * Desenha o Decreto do Quarto Cavaleiro (Shinigami Girl Nv.10):
 * braço demoníaco alongado (estilo Massive Shove) agarrando e empurrando o boss!
 */
export function drawShoveArm(
  ctx: CanvasRenderingContext2D,
  arm: RenderedShoveArm,
): void {
  const sx = Math.round(arm.fromX);
  const sy = Math.round(arm.fromY);
  const reach = Math.min(1, arm.progress * 2.2);
  const ex = Math.round(sx + (arm.toX - sx) * reach);
  const ey = Math.round(sy + (arm.toY - sy) * reach);
  const alpha = arm.progress > 0.75 ? Math.max(0, (1 - arm.progress) / 0.25) : 1;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';

  // Braço sombrio externo
  ctx.strokeStyle = '#1e1b4b';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Veias demoníacas púrpuras
  ctx.strokeStyle = '#9333ea';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Núcleo espectral carmesim/violeta
  ctx.strokeStyle = '#f43f5e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  // Garra demoníaca gigante na ponta
  ctx.fillStyle = '#581c87';
  ctx.strokeStyle = '#e879f9';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ex, ey, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Impacto de parede se bateu na borda da arena!
  if (arm.wallSlam) {
    const r = Math.round(12 + arm.progress * 18);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ex, ey, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}
