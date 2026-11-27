import type { SceneGraph, SceneNode, SceneRenderState } from '../../types/scene';
import { PALETTES, type PaletteTokens } from './palettes';

const FONT_STACK = 'Inter, system-ui, -apple-system, sans-serif';

export interface FitTextResult {
  fontSize: number;
  lines: string[];
}

export function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
  startPx: number,
  minPx: number,
  weight: '400' | '600' | '700' | '800' = '700'
): FitTextResult {
  const clean = text.trim();
  if (!clean) return { fontSize: startPx, lines: [] };

  let fontSize = startPx;
  while (fontSize >= minPx) {
    ctx.font = `${weight} ${fontSize}px ${FONT_STACK}`;
    const lines = wrapWords(ctx, clean, maxWidth);
    if (lines.length <= maxLines || fontSize === minPx) {
      if (lines.length > maxLines) {
        const clamped = lines.slice(0, maxLines);
        let last = clamped[maxLines - 1];
        while (last.length > 1 && ctx.measureText(`${last}...`).width > maxWidth) {
          last = last.slice(0, -1);
        }
        clamped[maxLines - 1] = `${last.trimEnd()}...`;
        return { fontSize, lines: clamped };
      }
      return { fontSize, lines };
    }
    fontSize -= 2;
  }
  return { fontSize: minPx, lines: [clean] };
}

function wrapWords(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        let slice = '';
        for (const ch of word) {
          if (ctx.measureText(slice + ch).width <= maxWidth) {
            slice += ch;
          } else {
            if (slice) lines.push(slice);
            slice = ch;
          }
        }
        current = slice;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  startY: number,
  lineHeight: number,
  align: CanvasTextAlign = 'left'
): number {
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  let y = startY;
  for (const line of lines) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  palette: PaletteTokens,
  width: number,
  height: number,
  pulse: number
) {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle ambient glow
  const glowRadius = Math.max(width, height) * (0.48 + pulse * 0.06);
  const grad = ctx.createRadialGradient(
    width * 0.82,
    height * 0.18,
    0,
    width * 0.82,
    height * 0.18,
    glowRadius
  );
  grad.addColorStop(0, palette.gridStroke);
  grad.addColorStop(1, 'transparent');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle geometric grid
  ctx.strokeStyle = palette.gridStroke;
  ctx.lineWidth = 1;
  const step = Math.round(Math.min(width, height) / 10);
  ctx.beginPath();
  for (let gx = step; gx < width; gx += step) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
  }
  for (let gy = step; gy < height; gy += step) {
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
  }
  ctx.stroke();
}

function formatAnimatedMetric(raw: string, progress: number): string {
  const m = raw.match(/^(.*?)(\d+(?:[.,]\d+)?)(.*)$/);
  if (!m) return raw;
  const prefix = m[1];
  const numStr = m[2];
  const suffix = m[3];
  const hasComma = numStr.includes(',');
  const cleanNum = Number(numStr.replace(/,/g, ''));
  if (!Number.isFinite(cleanNum)) return raw;
  const decimals = numStr.includes('.') ? numStr.split('.')[1].length : 0;
  const val = cleanNum * Math.max(0, Math.min(1, progress));
  const formatted = val.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping: hasComma,
  });
  return `${prefix}${formatted}${suffix}`;
}

function drawSceneContent(
  ctx: CanvasRenderingContext2D,
  scene: SceneNode,
  state: SceneRenderState,
  palette: PaletteTokens,
  width: number,
  height: number
) {
  const isVertical = height > width;
  const padX = Math.round(width * 0.08);
  const padY = Math.round(height * 0.1);
  const contentW = width - padX * 2;
  const scaleFactor = isVertical ? width / 1080 : width / 1280;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, state.opacity));
  const cx = width / 2;
  const cy = height / 2;
  ctx.translate(cx, cy + state.translateY * scaleFactor);
  ctx.scale(state.scale, state.scale);
  ctx.translate(-cx, -cy);

  // Kicker pill
  const kickerPx = Math.round(18 * scaleFactor);
  ctx.font = `700 ${kickerPx}px ${FONT_STACK}`;
  ctx.fillStyle = palette.accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const kickerY = scene.template === 'card' ? padY + Math.round(28 * scaleFactor) : padY + Math.round(height * 0.08);
  const kickerX = scene.template === 'card' ? padX + Math.round(36 * scaleFactor) : padX;

  if (scene.template === 'card') {
    const cardY = padY;
    const cardH = height - padY * 2;
    ctx.fillStyle = palette.surface;
    ctx.beginPath();
    ctx.roundRect(padX, cardY, contentW, cardH, Math.round(24 * scaleFactor));
    ctx.fill();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = Math.max(2, Math.round(2 * scaleFactor));
    ctx.stroke();
  }

  ctx.fillStyle = palette.accent;
  ctx.fillText(scene.kicker.toUpperCase(), kickerX, kickerY);

  let cursorY = kickerY + Math.round(42 * scaleFactor);
  const textMaxW = scene.template === 'card' ? contentW - Math.round(72 * scaleFactor) : contentW;

  if (scene.template === 'metric' && scene.metricValue) {
    const animatedMetric = formatAnimatedMetric(scene.metricValue, state.metricProgress);
    const metricFit = fitText(
      ctx,
      animatedMetric,
      textMaxW,
      1,
      Math.round((isVertical ? 116 : 108) * scaleFactor),
      Math.round(44 * scaleFactor),
      '800'
    );
    ctx.fillStyle = palette.accent;
    cursorY = drawLines(ctx, metricFit.lines, kickerX, cursorY, Math.round(metricFit.fontSize * 1.12));
    cursorY += Math.round(12 * scaleFactor);
  }

  const headStart = Math.round((scene.template === 'hook' ? 68 : 54) * scaleFactor);
  const headFit = fitText(
    ctx,
    scene.headline,
    textMaxW,
    isVertical ? 4 : 3,
    headStart,
    Math.round(26 * scaleFactor),
    '800'
  );
  ctx.fillStyle = palette.textPrimary;
  cursorY = drawLines(ctx, headFit.lines, kickerX, cursorY, Math.round(headFit.fontSize * 1.15));
  cursorY += Math.round(18 * scaleFactor);

  const bodyFit = fitText(
    ctx,
    scene.body,
    textMaxW,
    isVertical ? 5 : 3,
    Math.round(28 * scaleFactor),
    Math.round(16 * scaleFactor),
    '400'
  );
  ctx.fillStyle = palette.textMuted;
  cursorY = drawLines(ctx, bodyFit.lines, kickerX, cursorY, Math.round(bodyFit.fontSize * 1.35));

  if (scene.template === 'cta' && scene.ctaLabel) {
    cursorY += Math.round(28 * scaleFactor);
    const btnFontPx = Math.round(24 * scaleFactor);
    ctx.font = `700 ${btnFontPx}px ${FONT_STACK}`;
    const textW = ctx.measureText(scene.ctaLabel).width;
    const btnW = Math.min(textMaxW, textW + Math.round(56 * scaleFactor));
    const btnH = Math.round(58 * scaleFactor);
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.roundRect(kickerX, cursorY, btnW, btnH, Math.round(14 * scaleFactor));
    ctx.fill();
    ctx.fillStyle = palette.bg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(scene.ctaLabel, kickerX + btnW / 2, cursorY + btnH / 2, btnW - 24);
  }

  ctx.restore();
}

export function renderSceneAtTime(
  ctx: CanvasRenderingContext2D,
  graph: SceneGraph,
  state: SceneRenderState,
  width: number,
  height: number
) {
  const palette = PALETTES[graph.palette];
  drawBackground(ctx, palette, width, height, state.accentPulse);
  const scene = graph.scenes[state.sceneIndex] ?? graph.scenes[0];
  drawSceneContent(ctx, scene, state, palette, width, height);

  // Subtle bottom progress bar
  const barH = Math.max(4, Math.round(height * 0.006));
  const sceneRatio = (state.sceneIndex + state.localProgress) / graph.scenes.length;
  ctx.fillStyle = palette.gridStroke;
  ctx.fillRect(0, height - barH, width, barH);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, height - barH, Math.round(width * Math.min(1, Math.max(0, sceneRatio))), barH);
}
