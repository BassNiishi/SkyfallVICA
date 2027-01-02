import type { SpriteState } from '../types';
import type { RenderedUnitState } from './AutobattlePlayback';
import { drawUnitHealthAndStatusOverlay } from './PlaceholderSpriteRenderer';

/**
 * ETAPA 4 — Carregador de Sprite Sheets PNG + JSON para o Autobattle Pixel-Art.
 *
 * Como funciona a troca de placeholder pela arte final:
 *   Basta colocar os arquivos na pasta `public/art/sprites/`:
 *     - `<spriteId>.png` (sprite sheet em pixel art)
 *     - `<spriteId>.json` (mapa de frames por estado)
 *   Zero mudança no código! Enquanto um personagem não tiver PNG+JSON, o motor
 *   desenha automaticamente o placeholder geométrico sem erros no console.
 *
 * Padrão de dimensões:
 *   - Heróis (e formas alternativas como `agent_sofia_spectral`): 48×48 px por frame
 *   - Chefões (bosses): 96×96 px por frame
 *   - Estados suportados: idle, walk, attack, skill, ultimate, hurt, death
 */

export interface SpriteFrameRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteStateTrack {
  /** Linha na grade da sprite sheet (usado quando `frames` é um número) */
  row?: number;
  /** Coluna inicial na grade (padrão 0) */
  startCol?: number;
  /** Quantidade de frames (grade uniforme) OU lista explícita de retângulos (Aseprite/TexturePacker) */
  frames: number | SpriteFrameRect[];
  /** FPS específico deste estado (se omitido, usa o `fps` global do manifest) */
  fps?: number;
  /** Se verdadeiro, repete em loop; se falso, trava no último frame (ex.: death) */
  loop?: boolean;
}

export interface SpriteSheetManifest {
  frameWidth: number;
  frameHeight: number;
  fps?: number;
  /** Deslocamento vertical opcional dos pés do personagem (padrão: base do frame) */
  anchorYOffset?: number;
  /** Escala de desenho na arena 320x180 (padrão: 0.65 para 48x48 e 0.58 para 96x96) */
  drawScale?: number;
  states: Partial<Record<SpriteState, SpriteStateTrack>>;
}

interface LoadedSpriteSheetEntry {
  status: 'loading' | 'ready' | 'missing';
  image?: HTMLImageElement;
  manifest?: SpriteSheetManifest;
}

const spriteSheetCache = new Map<string, LoadedSpriteSheetEntry>();

/**
 * Valida e normaliza um JSON de manifest de sprite sheet (100% puro e testável em Node/Vitest).
 */
export function parseSpriteSheetManifest(raw: unknown): SpriteSheetManifest | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const frameWidth = typeof obj.frameWidth === 'number' && obj.frameWidth > 0 ? obj.frameWidth : 0;
  const frameHeight = typeof obj.frameHeight === 'number' && obj.frameHeight > 0 ? obj.frameHeight : 0;
  if (frameWidth <= 0 || frameHeight <= 0) return null;
  if (!obj.states || typeof obj.states !== 'object') return null;

  const rawStates = obj.states as Record<string, unknown>;
  const states: Partial<Record<SpriteState, SpriteStateTrack>> = {};
  const validKeys: SpriteState[] = ['idle', 'walk', 'attack', 'skill', 'ultimate', 'hurt', 'death'];

  for (const key of validKeys) {
    const st = rawStates[key];
    if (!st || typeof st !== 'object') continue;
    const stObj = st as Record<string, unknown>;
    if (typeof stObj.frames === 'number' && stObj.frames > 0) {
      states[key] = {
        row: typeof stObj.row === 'number' ? stObj.row : 0,
        startCol: typeof stObj.startCol === 'number' ? stObj.startCol : 0,
        frames: Math.floor(stObj.frames),
        fps: typeof stObj.fps === 'number' && stObj.fps > 0 ? stObj.fps : undefined,
        loop: typeof stObj.loop === 'boolean' ? stObj.loop : key === 'idle' || key === 'walk',
      };
    } else if (Array.isArray(stObj.frames) && stObj.frames.length > 0) {
      const rects: SpriteFrameRect[] = [];
      for (const r of stObj.frames) {
        if (
          r &&
          typeof r === 'object' &&
          typeof (r as SpriteFrameRect).x === 'number' &&
          typeof (r as SpriteFrameRect).y === 'number' &&
          typeof (r as SpriteFrameRect).w === 'number' &&
          typeof (r as SpriteFrameRect).h === 'number'
        ) {
          rects.push(r as SpriteFrameRect);
        }
      }
      if (rects.length > 0) {
        states[key] = {
          frames: rects,
          fps: typeof stObj.fps === 'number' && stObj.fps > 0 ? stObj.fps : undefined,
          loop: typeof stObj.loop === 'boolean' ? stObj.loop : key === 'idle' || key === 'walk',
        };
      }
    }
  }

  if (Object.keys(states).length === 0) return null;

  return {
    frameWidth,
    frameHeight,
    fps: typeof obj.fps === 'number' && obj.fps > 0 ? obj.fps : 8,
    anchorYOffset: typeof obj.anchorYOffset === 'number' ? obj.anchorYOffset : 0,
    drawScale: typeof obj.drawScale === 'number' && obj.drawScale > 0 ? obj.drawScale : undefined,
    states,
  };
}

/**
 * Calcula exatamente qual retângulo (x, y, w, h) da sprite sheet deve ser desenhado
 * para o estado e tempo decorrido atuais. Faz fallback para `idle` se o estado faltar no JSON.
 */
export function resolveSpriteFrameRect(
  manifest: SpriteSheetManifest,
  state: SpriteState,
  stateElapsedSec: number,
): SpriteFrameRect | null {
  const track = manifest.states[state] ?? manifest.states.idle ?? Object.values(manifest.states)[0];
  if (!track) return null;

  const fps = track.fps ?? manifest.fps ?? 8;
  const rawIdx = Math.max(0, Math.floor(Math.max(0, stateElapsedSec) * fps));
  const loop = track.loop ?? (state === 'idle' || state === 'walk');

  if (Array.isArray(track.frames)) {
    const count = track.frames.length;
    if (count === 0) return null;
    const idx = loop ? rawIdx % count : Math.min(count - 1, rawIdx);
    return track.frames[idx];
  }

  const count = Math.max(1, track.frames);
  const idx = loop ? rawIdx % count : Math.min(count - 1, rawIdx);
  const col = (track.startCol ?? 0) + idx;
  const row = track.row ?? 0;

  return {
    x: col * manifest.frameWidth,
    y: row * manifest.frameHeight,
    w: manifest.frameWidth,
    h: manifest.frameHeight,
  };
}

/**
 * Dispara o carregamento assíncrono (em cache) de `/art/sprites/<spriteId>.json` + `.png`.
 * Silencioso em caso de 404 (apenas marca como `'missing'` para usar o placeholder sem lag).
 */
export function ensureSpriteSheetLoaded(spriteId: string, onLoaded?: () => void): void {
  if (!spriteId || typeof window === 'undefined' || typeof fetch === 'undefined') return;
  if (spriteSheetCache.has(spriteId)) return;

  spriteSheetCache.set(spriteId, { status: 'loading' });

  const jsonUrl = `/art/sprites/${spriteId}.json`;
  const pngUrl = `/art/sprites/${spriteId}.png`;

  void (async () => {
    try {
      const resp = await fetch(jsonUrl, { cache: 'force-cache' });
      if (!resp.ok) {
        spriteSheetCache.set(spriteId, { status: 'missing' });
        return;
      }
      const contentType = resp.headers.get('content-type') ?? '';
      // Evita interpretar o fallback index.html do Vite/Vercel como JSON
      if (contentType.includes('text/html')) {
        spriteSheetCache.set(spriteId, { status: 'missing' });
        return;
      }
      const rawJson: unknown = await resp.json();
      const manifest = parseSpriteSheetManifest(rawJson);
      if (!manifest) {
        spriteSheetCache.set(spriteId, { status: 'missing' });
        return;
      }

      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        spriteSheetCache.set(spriteId, { status: 'ready', image: img, manifest });
        onLoaded?.();
      };
      img.onerror = () => {
        spriteSheetCache.set(spriteId, { status: 'missing' });
      };
      img.src = pngUrl;
    } catch {
      spriteSheetCache.set(spriteId, { status: 'missing' });
    }
  })();
}

export function getLoadedSpriteSheetCount(): number {
  let count = 0;
  for (const entry of spriteSheetCache.values()) {
    if (entry.status === 'ready') count += 1;
  }
  return count;
}

/**
 * Tenta desenhar a unidade usando sua sprite sheet PNG+JSON carregada.
 * Retorna `true` se desenhou a sprite real; retorna `false` se o arquivo não existir
 * (neste caso, o chamador desenha o placeholder geométrico!).
 */
export function drawLoadedSpriteSheetUnit(
  ctx: CanvasRenderingContext2D,
  unit: RenderedUnitState,
  timeSec: number,
  phase: 1 | 2 | 3,
): boolean {
  const entry = spriteSheetCache.get(unit.sprite);
  if (!entry || entry.status !== 'ready' || !entry.image || !entry.manifest) {
    return false;
  }

  const rect = resolveSpriteFrameRect(entry.manifest, unit.spriteState, unit.stateElapsedSec);
  if (!rect) return false;

  const isBoss = unit.side === 'boss';
  const baseX = Math.round(unit.x);
  const baseY = Math.round(unit.y);
  const defaultScale = isBoss ? 0.56 : 0.62;
  const scale = entry.manifest.drawScale ?? defaultScale;
  const drawW = Math.round(rect.w * scale);
  const drawH = Math.round(rect.h * scale);
  const footY = baseY + (isBoss ? 12 : 8) + (entry.manifest.anchorYOffset ?? 0);
  const r = isBoss ? 18 : 11;

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Sombra elíptica no chão
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.ellipse(baseX, baseY + (isBoss ? 12 : 7), isBoss ? 18 : 9, isBoss ? 5 : 3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Aura de Ultimate / Fase 2 / Fúria / Forma Bestial / Forma Espectral
  if (unit.alive && (unit.spriteState === 'ultimate' || unit.beastActive || unit.spectralFormActive || (isBoss && phase >= 2))) {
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
    ctx.ellipse(baseX, baseY + 2, r + 4 + pulse, r * 0.6 + 3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Desenho do frame da sprite sheet com espelhamento horizontal por `facing`
  ctx.save();
  ctx.translate(baseX, footY - drawH / 2);
  if (unit.facing < 0) {
    ctx.scale(-1, 1);
  }
  if (!unit.alive) {
    ctx.globalAlpha = 0.55;
  }
  if (unit.hurtFlash > 0.35) {
    ctx.filter = 'brightness(2.4)';
  }
  ctx.drawImage(
    entry.image,
    rect.x,
    rect.y,
    rect.w,
    rect.h,
    -Math.round(drawW / 2),
    -Math.round(drawH / 2),
    drawW,
    drawH,
  );
  ctx.restore();

  if (unit.alive) {
    drawUnitHealthAndStatusOverlay(ctx, unit, baseX, baseY - 2, r);
  }

  ctx.restore();
  return true;
}
