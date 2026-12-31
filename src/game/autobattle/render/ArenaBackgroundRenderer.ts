import {
  AUTOBATTLE_ARENA_HEIGHT,
  AUTOBATTLE_ARENA_WIDTH,
  type BossArenaVisualConfig,
} from '../types';

/**
 * Renderizador pixel-art (resolução interna 320x180, imageSmoothingEnabled = false)
 * com 16 cenários temáticos exclusivos — um para cada chefão da VICA.
 */
export function drawBossArenaBackground(
  ctx: CanvasRenderingContext2D,
  arena: BossArenaVisualConfig,
  timeSec: number,
  phase: 1 | 2 | 3,
): void {
  const W = AUTOBATTLE_ARENA_WIDTH;
  const H = AUTOBATTLE_ARENA_HEIGHT;
  const horizonY = 52;

  // 1. Céu / parede de fundo em bandas pixeladas (sem gradiente borrado)
  ctx.fillStyle = arena.skyTop;
  ctx.fillRect(0, 0, W, 24);
  ctx.fillStyle = arena.skyBottom;
  ctx.fillRect(0, 24, W, horizonY - 24);

  // Tinta de tensão na Fase 2 ou Fúria 60s
  if (phase >= 2) {
    ctx.fillStyle = phase === 3 ? 'rgba(220, 38, 38, 0.24)' : 'rgba(249, 115, 22, 0.12)';
    ctx.fillRect(0, 0, W, horizonY);
  }

  // 2. Chão principal da arena (estilo Teamfight Manager — piso texturizado + borda)
  ctx.fillStyle = arena.floorPrimary;
  ctx.fillRect(0, horizonY, W, H - horizonY);

  // Moldura/mureta divisória no horizonte
  ctx.fillStyle = '#0c101a';
  ctx.fillRect(0, horizonY - 2, W, 4);
  ctx.fillStyle = arena.borderAccent;
  ctx.fillRect(0, horizonY - 1, W, 1);

  // 3. Cenário específico de cada um dos 16 chefões!
  switch (arena.themeId) {
    case 'streets_electric': {
      // Prédios urbanos das Províncias Unidas + postes + faixa de pedestre
      const bldgs = [10, 38, 72, 108, 152, 198, 242, 278];
      bldgs.forEach((bx, idx) => {
        const bh = 22 + ((idx * 13) % 24);
        const bw = 24 + ((idx * 7) % 14);
        ctx.fillStyle = '#111d38';
        ctx.fillRect(bx, horizonY - bh, bw, bh);
        ctx.fillStyle = idx % 2 === 0 ? '#fde047' : '#38bdf8';
        for (let wy = horizonY - bh + 4; wy < horizonY - 4; wy += 6) {
          for (let wx = bx + 3; wx < bx + bw - 4; wx += 6) {
            if ((wx + wy) % 3 !== 0) ctx.fillRect(wx, wy, 2, 3);
          }
        }
      });
      // Asfalto com faixas amarelas e faixa de pedestre
      ctx.fillStyle = arena.floorSecondary;
      ctx.fillRect(14, 62, W - 28, H - 74);
      ctx.fillStyle = '#e2e8f0';
      for (let sy = 70; sy < 152; sy += 14) {
        ctx.fillRect(146, sy, 28, 7);
      }
      ctx.fillStyle = '#facc15';
      for (let sx = 24; sx < W - 24; sx += 26) {
        if (sx < 136 || sx > 180) ctx.fillRect(sx, 108, 14, 2);
      }
      break;
    }

    case 'rooftop_fire': {
      // Silhueta de arranha-céus à noite + mureta de concreto + chamas nas bordas
      for (let i = 0; i < 11; i++) {
        const bx = i * 30;
        const bh = 18 + ((i * 17) % 28);
        ctx.fillStyle = '#160d1f';
        ctx.fillRect(bx, horizonY - bh, 24, bh);
        ctx.fillStyle = '#fb923c';
        ctx.fillRect(bx + 5, horizonY - bh + 5, 3, 3);
        ctx.fillRect(bx + 14, horizonY - bh + 11, 3, 3);
      }
      // Piso laje quadriculado + dutos de ar
      ctx.fillStyle = arena.floorSecondary;
      for (let y = 62; y < H - 12; y += 18) {
        for (let x = 16; x < W - 16; x += 24) {
          ctx.fillRect(x, y, 22, 16);
        }
      }
      // Chamas pixeladas pulsando nas bordas do terraço
      const flick = Math.floor(timeSec * 8) % 3;
      for (let fx = 12; fx < W - 12; fx += 24) {
        ctx.fillStyle = '#ea580c';
        ctx.fillRect(fx, horizonY + 1, 8, 4 + flick);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(fx + 2, horizonY + 2, 4, 2 + (flick % 2));
        ctx.fillStyle = '#ea580c';
        ctx.fillRect(fx + 6, H - 7 - flick, 8, 5 + flick);
      }
      break;
    }

    case 'st_bernard_lab': {
      // Subsolo do Colégio St. Bernard: 3 cápsulas esmeralda de contenção (Trinity!) + grades metálicas
      const pods = [46, 146, 246];
      pods.forEach((px, i) => {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(px - 2, 10, 32, 40);
        ctx.fillStyle = i === 1 ? '#10b981' : '#0d9488';
        ctx.fillRect(px + 2, 14, 24, 32);
        // Bolha subindo no tanque
        const by = 42 - ((Math.floor(timeSec * 14 + i * 11) % 24));
        ctx.fillStyle = '#a7f3d0';
        ctx.fillRect(px + 10, by, 3, 3);
      });
      // Grade metálica + anéis gravitacionais roxos no centro
      ctx.fillStyle = arena.floorSecondary;
      for (let gx = 16; gx < W - 16; gx += 16) {
        ctx.fillRect(gx, horizonY + 4, 1, H - horizonY - 12);
      }
      for (let gy = horizonY + 12; gy < H - 8; gy += 16) {
        ctx.fillRect(16, gy, W - 32, 1);
      }
      ctx.strokeStyle = 'rgba(129, 140, 248, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(160, 112, 74, 30, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(160, 112, 44, 17, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'france_forest': {
      // Reserva Biológica da França (vibe Teamfight Manager 2!): pinheiros, cabana, clareira verde e pedras
      for (let tx = 8; tx < W; tx += 22) {
        ctx.fillStyle = '#14331b';
        ctx.fillRect(tx + 6, 36, 4, 16);
        ctx.fillStyle = '#1f5228';
        ctx.fillRect(tx, 22, 16, 16);
        ctx.fillStyle = '#2d6e36';
        ctx.fillRect(tx + 3, 14, 10, 10);
      }
      // Cabana de madeira iluminada ao fundo esquerdo
      ctx.fillStyle = '#5c3a21';
      ctx.fillRect(24, 30, 26, 20);
      ctx.fillStyle = '#3d2412';
      ctx.fillRect(21, 26, 32, 5);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(34, 37, 6, 6);
      // Gramado com tufos e pedras de clareira
      ctx.fillStyle = arena.floorSecondary;
      ctx.fillRect(26, 66, W - 52, 86);
      ctx.fillStyle = '#1e3f1d';
      for (let gx = 20; gx < W - 20; gx += 28) {
        ctx.fillRect(gx, 74 + ((gx * 7) % 68), 4, 2);
      }
      ctx.fillStyle = '#64748b';
      ctx.fillRect(14, 60, 10, 8);
      ctx.fillRect(W - 26, 142, 12, 8);
      break;
    }

    case 'night_harbor': {
      // Distrito Portuário & Laboratório Noturno da Yuriko
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(20, 14, 70, 38);
      ctx.fillRect(210, 18, 86, 34);
      ctx.fillStyle = '#22c55e';
      for (let wx = 26; wx < 84; wx += 12) {
        ctx.fillRect(wx, 24, 6, 8);
      }
      // Guindaste portuário
      ctx.fillStyle = '#334155';
      ctx.fillRect(138, 12, 4, 40);
      ctx.fillRect(118, 14, 46, 3);
      // Piso molhado de concreto + brilho verde anti-super
      ctx.fillStyle = arena.floorSecondary;
      for (let px = 16; px < W - 16; px += 32) {
        ctx.fillRect(px, 64, 28, 86);
      }
      ctx.fillStyle = 'rgba(34, 197, 94, 0.16)';
      ctx.fillRect(90, 92, 140, 34);
      break;
    }

    case 'spider_city': {
      // Ravenswood — Spider Crisis: prédios sombrios e teias brancas cruzando o chão!
      for (let i = 0; i < 10; i++) {
        const bx = i * 32;
        const bh = 20 + ((i * 19) % 26);
        ctx.fillStyle = '#1d1038';
        ctx.fillRect(bx, horizonY - bh, 26, bh);
      }
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.35)';
      ctx.lineWidth = 1;
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(160, 108);
        ctx.lineTo(160 + Math.cos(ang) * 145, 108 + Math.sin(ang) * 62);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(160, 108, 92, 38, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(160, 108, 48, 20, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'snow_lab': {
      // Laboratório Nevado de SP (Dr. Cataclisma): teto de vidro rachado + 3 geradores criogênicos
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(40, 0);
      ctx.lineTo(160, 36);
      ctx.lineTo(280, 0);
      ctx.stroke();
      // Piso nevado
      ctx.fillStyle = arena.floorSecondary;
      ctx.fillRect(18, 62, W - 36, 94);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(28, 70, W - 56, 78);
      // 3 geradores de tempestade
      const gens = [
        [36, 68],
        [270, 68],
        [154, 142],
      ];
      for (const [gx, gy] of gens) {
        ctx.fillStyle = '#0369a1';
        ctx.fillRect(gx, gy, 12, 12);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(gx + 3, gy + 3, 6, 6);
      }
      break;
    }

    case 'underworld_coliseum': {
      // Coliseu da Guerra (Teamfight Manager 1 arena clássica de pedra e areia!)
      ctx.fillStyle = '#451a1a';
      ctx.fillRect(0, 14, W, horizonY - 14);
      // Pilares e braseiros flamejantes
      for (let px = 16; px < W - 16; px += 46) {
        ctx.fillStyle = '#78716c';
        ctx.fillRect(px, 16, 14, 36);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(px + 3, 12, 8, 5);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(px + 5, 10 + (Math.floor(timeSec * 6) % 2), 4, 4);
      }
      // Arena de areia circular com linhas gravadas (igual à imagem de referência!)
      ctx.fillStyle = arena.floorSecondary;
      ctx.fillRect(14, 58, W - 28, H - 68);
      ctx.fillStyle = arena.floorPrimary;
      ctx.fillRect(22, 64, W - 44, H - 80);
      ctx.strokeStyle = 'rgba(127, 29, 29, 0.55)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(160, 110, 112, 42, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'server_nexus':
    case 'arcade_mall':
    case 'fbi_command': {
      // Arenas cyber / neon / comando tático com grade luminosa e servidores/monitores
      for (let sx = 12; sx < W - 16; sx += 26) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(sx, 12, 18, 38);
        ctx.fillStyle = arena.borderAccent;
        const blink = (Math.floor(timeSec * 4) + sx) % 3 === 0;
        ctx.fillRect(sx + 3, 18, 12, 3);
        ctx.fillRect(sx + 3, 26, blink ? 10 : 6, 3);
        ctx.fillRect(sx + 3, 34, 8, 3);
      }
      ctx.strokeStyle = `${arena.borderAccent}44`;
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= W; gx += 20) {
        ctx.beginPath();
        ctx.moveTo(gx, horizonY);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = horizonY; gy <= H; gy += 16) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }
      break;
    }

    default: {
      // Demais arenas temáticas (Zona Leste, Fronteira RJ/SP, Emissora/Templo, Ala Norte, Complexo Industrial)
      for (let i = 0; i < 9; i++) {
        const bx = 8 + i * 35;
        const bh = 16 + ((i * 15) % 24);
        ctx.fillStyle = 'rgba(10, 14, 24, 0.72)';
        ctx.fillRect(bx, horizonY - bh, 26, bh);
        ctx.fillStyle = `${arena.borderAccent}88`;
        ctx.fillRect(bx + 4, horizonY - bh + 5, 18, 2);
      }
      ctx.fillStyle = arena.floorSecondary;
      ctx.fillRect(16, 60, W - 32, H - 72);
      ctx.strokeStyle = `${arena.borderAccent}55`;
      ctx.lineWidth = 1;
      ctx.strokeRect(18, 62, W - 36, H - 76);
      ctx.beginPath();
      ctx.ellipse(160, 110, 88, 34, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }

  // 4. Partículas ambiente leves e determinísticas (neve, faíscas, brasas, dados, morcegos, chuva)
  const particleCount = 16;
  for (let i = 0; i < particleCount; i++) {
    const seed = i * 47 + 13;
    const px = (seed * 19 + Math.floor(timeSec * (18 + (i % 4) * 7))) % W;
    let py = (seed * 11 + Math.floor(timeSec * (22 + (i % 3) * 9))) % H;

    if (arena.ambientFx === 'embers' || arena.ambientFx === 'heat' || arena.ambientFx === 'ash') {
      py = H - ((seed * 13 + Math.floor(timeSec * 28)) % H);
      ctx.fillStyle = i % 2 === 0 ? '#fb923c' : '#fde047';
      ctx.fillRect(px, py, 2, 2);
    } else if (arena.ambientFx === 'snow') {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(px, py, 2, 2);
    } else if (arena.ambientFx === 'rain') {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.fillRect(px, py, 1, 5);
    } else if (arena.ambientFx === 'sparks') {
      ctx.fillStyle = i % 2 === 0 ? '#f43f5e' : '#38bdf8';
      ctx.fillRect(px, (seed * 7) % H, 2, 1);
    } else if (arena.ambientFx === 'data' || arena.ambientFx === 'pixels' || arena.ambientFx === 'scanlines') {
      ctx.fillStyle = `${arena.borderAccent}99`;
      ctx.fillRect(px, py, 2, 3);
    } else if (arena.ambientFx === 'bats') {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(px, (py % 48) + 4, 4, 2);
    } else if (arena.ambientFx === 'leaves') {
      ctx.fillStyle = '#86efac';
      ctx.fillRect(px, py, 2, 2);
    } else {
      ctx.fillStyle = `${arena.borderAccent}66`;
      ctx.fillRect(px, py, 2, 2);
    }
  }
}
