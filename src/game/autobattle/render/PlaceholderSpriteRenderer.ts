import type { RenderedTelegraph, RenderedUnitState } from './AutobattlePlayback';

/**
 * Desenha o aviso visual no chão (telegraph) dos ataques em área do Boss.
 */
export function drawGroundTelegraph(ctx: CanvasRenderingContext2D, tele: RenderedTelegraph): void {
  const x = Math.round(tele.x);
  const y = Math.round(tele.y);
  const rx = Math.round(tele.radius);
  const ry = Math.round(tele.radius * 0.56);

  ctx.save();
  // Área de perigo externa
  ctx.fillStyle = `rgba(239, 68, 68, ${0.14 + tele.progress * 0.22})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Anel interno que cresce até estourar (estilo Teamfight Manager / MMO)
  ctx.fillStyle = 'rgba(248, 113, 113, 0.28)';
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(2, rx * tele.progress), Math.max(2, ry * tele.progress), 0, 0, Math.PI * 2);
  ctx.fill();

  // Borda pixelada vermelha
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Renderizador de Placeholders Geométricos Pixel-Art (Etapa 2):
 * - Caixa lógica de 48x48 para heróis e 96x96 para boss (pronta para trocar por sprite sheets PNG+JSON na Etapa 4!)
 * - Formas geométricas distintas por papel (tanque, melee, ranged, suporte, boss) com iniciais, sombra e barras de HP.
 */
export function drawPlaceholderUnit(
  ctx: CanvasRenderingContext2D,
  unit: RenderedUnitState,
  timeSec: number,
  phase: 1 | 2 | 3,
): void {
  const isBoss = unit.side === 'boss';
  const baseX = Math.round(unit.x);
  const baseY = Math.round(unit.y);

  // Animação sutil por estado de sprite (idle, walk, attack, skill, ultimate, hurt, death)
  let offsetX = 0;
  let offsetY = 0;
  if (unit.spriteState === 'walk') {
    offsetY = Math.round(Math.sin(timeSec * 14) * 1.5);
  } else if (unit.spriteState === 'idle') {
    offsetY = Math.round(Math.sin(timeSec * 4 + baseX) * 0.8);
  } else if (unit.spriteState === 'attack' || unit.spriteState === 'skill') {
    offsetX = unit.facing * 4;
    offsetY = -1;
  } else if (unit.spriteState === 'ultimate') {
    offsetY = -4;
  } else if (unit.spriteState === 'hurt') {
    offsetX = -unit.facing * 2;
  }

  const drawX = baseX + offsetX;
  const drawY = baseY + offsetY;
  const r = isBoss ? 15 : 8; // Boss visual ~30-34px dentro do slot 96x96; Herói ~16-18px dentro do slot 48x48

  ctx.save();

  // Sombra elíptica no chão
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(baseX, baseY + (isBoss ? 12 : 7), isBoss ? 16 : 8, isBoss ? 5 : 3, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!unit.alive) {
    // Estado DEATH: forma abatida e semitransparente no chão
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = '#334155';
    ctx.fillRect(baseX - r, baseY + 2, r * 2, isBoss ? 8 : 5);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 6px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('KO', baseX, baseY + 7);
    ctx.restore();
    return;
  }

  // Aura de Ultimate / Skill / Fase 2 / Fúria / Forma Bestial do Reaver / Forma Espectral da Sofia!
  if (unit.spriteState === 'ultimate' || unit.beastActive || unit.spectralFormActive || (isBoss && phase >= 2)) {
    ctx.strokeStyle = unit.spectralFormActive
      ? '#c084fc'
      : unit.beastActive
        ? '#f43f5e'
        : isBoss && phase === 3
          ? '#ef4444'
          : unit.accentColor;
    ctx.lineWidth = isBoss || unit.beastActive || unit.spectralFormActive ? 2 : 1;
    const pulse = Math.sin(timeSec * 10) * 2;
    ctx.beginPath();
    ctx.ellipse(drawX, drawY + (isBoss ? 2 : 0), r + 4 + pulse, r * 0.8 + 3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Mira de Boss Marcado (Jogada Ensaiada do Touchdown Nv.05)
  if (isBoss && unit.marked) {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(drawX, drawY - 4, r + 6, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Forma geométrica distinta por papel
  const fillMain = unit.hurtFlash > 0.35 ? '#ffffff' : unit.accentColor;
  ctx.fillStyle = fillMain;
  ctx.strokeStyle = '#070b12';
  ctx.lineWidth = 1.5;

  ctx.beginPath();
  if (isBoss) {
    // Boss: octógono imponente com coroa/pontas
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const rad = i % 2 === 0 ? r + 2 : r - 1;
      const px = drawX + Math.cos(a) * rad;
      const py = drawY - 4 + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else if (unit.role === 'tanque') {
    // Tanque: escudo/hexágono robusto
    ctx.moveTo(drawX - r, drawY - r - 1);
    ctx.lineTo(drawX + r, drawY - r - 1);
    ctx.lineTo(drawX + r, drawY + 1);
    ctx.lineTo(drawX, drawY + r);
    ctx.lineTo(drawX - r, drawY + 1);
    ctx.closePath();
  } else if (unit.role === 'melee') {
    // Melee: losango dinâmico
    ctx.moveTo(drawX, drawY - r - 2);
    ctx.lineTo(drawX + r + 1, drawY - 1);
    ctx.lineTo(drawX, drawY + r);
    ctx.lineTo(drawX - r - 1, drawY - 1);
    ctx.closePath();
  } else if (unit.role === 'ranged') {
    // Ranged: triângulo tático apontando na direção do alvo
    ctx.moveTo(drawX + unit.facing * (r + 2), drawY - 1);
    ctx.lineTo(drawX - unit.facing * r, drawY - r);
    ctx.lineTo(drawX - unit.facing * r, drawY + r - 1);
    ctx.closePath();
  } else {
    // Suporte: círculo/octógono suave
    ctx.arc(drawX, drawY - 1, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  // Escudo visual ciano se houver shield > 0
  if (unit.shield > 0) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(drawX, drawY - (isBoss ? 4 : 1), r + 3, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Iniciais nítidas dentro do placeholder
  ctx.fillStyle = unit.hurtFlash > 0.35 ? '#0f172a' : '#090d16';
  ctx.font = isBoss ? 'bold 9px monospace' : 'bold 7px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(unit.initials, drawX, drawY - (isBoss ? 4 : 1));

  drawUnitHealthAndStatusOverlay(ctx, unit, drawX, drawY, r);

  ctx.restore();
}

/**
 * Desenha o overlay padrão de barra de HP, Escudo, STUN e Contador de Marcas da Morte (0 a 5)
 * — reutilizado tanto pelos placeholders quanto pelos sprite sheets PNG+JSON finais (Etapa 4)!
 */
export function drawUnitHealthAndStatusOverlay(
  ctx: CanvasRenderingContext2D,
  unit: RenderedUnitState,
  drawX: number,
  drawY: number,
  r: number,
): void {
  const isBoss = unit.side === 'boss';

  // Indicador de STUN acima da cabeça
  if (unit.stunned) {
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 6px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('STUN', drawX, drawY - r - (isBoss ? 18 : 11));
  }

  // Barra de HP + Escudo sobre o personagem (estilo Teamfight Manager!)
  const barW = isBoss ? 36 : 20;
  const barH = isBoss ? 4 : 3;
  const barX = Math.round(drawX - barW / 2);
  const barY = Math.round(drawY - r - (isBoss ? 11 : 7));

  ctx.fillStyle = '#070b12';
  ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);

  const hpRatio = Math.max(0, Math.min(1, unit.hp / Math.max(1, unit.maxHp)));
  ctx.fillStyle = isBoss ? '#e11d48' : hpRatio > 0.45 ? '#22c55e' : hpRatio > 0.22 ? '#f59e0b' : '#ef4444';
  ctx.fillRect(barX, barY, Math.round(barW * hpRatio), barH);

  if (unit.shield > 0) {
    const shRatio = Math.min(1, unit.shield / Math.max(1, unit.maxHp));
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(barX, barY, Math.max(2, Math.round(barW * shRatio)), 1);
  }

  // Contador de Marcas da Morte (0 a 5) sobre o Boss (Shinigami Girl)!
  if (isBoss && unit.deathMarks > 0) {
    const maxMarks = 5;
    const pipSize = 4;
    const gap = 2;
    const totalW = maxMarks * pipSize + (maxMarks - 1) * gap;
    const startX = Math.round(drawX - totalW / 2);
    const pipY = barY - 7;
    for (let i = 0; i < maxMarks; i++) {
      const px = startX + i * (pipSize + gap);
      ctx.fillStyle = '#090d16';
      ctx.fillRect(px - 1, pipY - 1, pipSize + 2, pipSize + 2);
      ctx.fillStyle = i < unit.deathMarks ? '#c084fc' : '#1e293b';
      ctx.fillRect(px, pipY, pipSize, pipSize);
    }
  }
}
