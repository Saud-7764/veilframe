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
  const safeMaxLines = Math.max(1, maxLines);
  if (!clean) return { fontSize: startPx, lines: [] };

  let fontSize = Math.max(minPx, startPx);
  while (true) {
    ctx.font = `${weight} ${fontSize}px ${FONT_STACK}`;
    const lines = wrapWords(ctx, clean, maxWidth);
    if (lines.length <= safeMaxLines || fontSize <= minPx) {
      if (lines.length > safeMaxLines) {
        const clamped = lines.slice(0, safeMaxLines);
        let last = clamped[safeMaxLines - 1];
        while (last.length > 1 && ctx.measureText(`${last}...`).width > maxWidth) {
          last = last.slice(0, -1);
        }
        clamped[safeMaxLines - 1] = `${last.trimEnd()}...`;
        return { fontSize, lines: clamped };
      }
      return { fontSize, lines };
    }
    fontSize = Math.max(minPx, fontSize - 2);
  }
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

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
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

export function formatAnimatedMetric(raw: string, progress: number): string {
  if (/\{\{[^}]*\}\}/.test(raw)) return raw;
  const m = raw.match(/^(.*?)(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:[.,]\d+)?)(.*)$/);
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
  const contentW = width - padX * 2;
  const scaleFactor = isVertical ? width / 1080 : width / 1280;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, state.opacity));
  const cx = width / 2;
  const cy = height / 2;
  ctx.translate(cx, cy + state.translateY * scaleFactor);
  ctx.scale(state.scale, state.scale);
  ctx.translate(-cx, -cy);

  const isCentered = scene.template === 'hook' || scene.template === 'cta';
  const align: CanvasTextAlign = isCentered ? 'center' : 'left';
  const anchorX = isCentered
    ? cx
    : scene.template === 'card'
      ? padX + Math.round(44 * scaleFactor)
      : padX;
  const textMaxW =
    scene.template === 'card' ? contentW - Math.round(88 * scaleFactor) : contentW;

  // Vertical centering offset so 9:16 and 16:9 feel balanced
  const baseTop = Math.round(height * (isVertical ? 0.28 : 0.2));

  if (scene.template === 'card') {
    const cardY = Math.round(height * (isVertical ? 0.22 : 0.14));
    const cardH = Math.round(height * (isVertical ? 0.56 : 0.72));
    ctx.fillStyle = palette.surface;
    roundedRectPath(ctx, padX, cardY, contentW, cardH, Math.round(24 * scaleFactor));
    ctx.fill();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = Math.max(2, Math.round(2.5 * scaleFactor));
    ctx.stroke();
  }

  let cursorY = baseTop;

  // Kicker fitted within textMaxW
  const kickerFit = fitText(
    ctx,
    scene.kicker.toUpperCase(),
    textMaxW,
    1,
    Math.round(18 * scaleFactor),
    Math.round(12 * scaleFactor),
    '700'
  );
  ctx.fillStyle = palette.accent;
  cursorY = drawLines(
    ctx,
    kickerFit.lines,
    anchorX,
    cursorY,
    Math.round(kickerFit.fontSize * 1.4),
    align
  );
  cursorY += Math.round(14 * scaleFactor);

  // Metric template callout + metricLabel
  if (scene.template === 'metric' && scene.metricValue) {
    const animatedMetric = formatAnimatedMetric(scene.metricValue, state.metricProgress);
    const metricFit = fitText(
      ctx,
      animatedMetric,
      textMaxW,
      1,
      Math.round((isVertical ? 112 : 104) * scaleFactor),
      Math.round(40 * scaleFactor),
      '800'
    );
    ctx.fillStyle = palette.accent;
    cursorY = drawLines(
      ctx,
      metricFit.lines,
      anchorX,
      cursorY,
      Math.round(metricFit.fontSize * 1.08),
      align
    );

    if (scene.metricLabel) {
      const labelFit = fitText(
        ctx,
        scene.metricLabel,
        textMaxW,
        1,
        Math.round(22 * scaleFactor),
        Math.round(14 * scaleFactor),
        '600'
      );
      ctx.fillStyle = palette.textMuted;
      cursorY = drawLines(
        ctx,
        labelFit.lines,
        anchorX,
        cursorY + Math.round(4 * scaleFactor),
        Math.round(labelFit.fontSize * 1.3),
        align
      );
    }
    cursorY += Math.round(16 * scaleFactor);
  }

  // Headline
  const headStart = Math.round((scene.template === 'hook' ? 70 : 52) * scaleFactor);
  const headFit = fitText(
    ctx,
    scene.headline,
    textMaxW,
    isVertical ? 4 : 3,
    headStart,
    Math.round(24 * scaleFactor),
    '800'
  );
  ctx.fillStyle = palette.textPrimary;
  cursorY = drawLines(
    ctx,
    headFit.lines,
    anchorX,
    cursorY,
    Math.round(headFit.fontSize * 1.15),
    align
  );
  cursorY += Math.round(16 * scaleFactor);

  // Body
  const bodyFit = fitText(
    ctx,
    scene.body,
    textMaxW,
    isVertical ? 5 : 3,
    Math.round(26 * scaleFactor),
    Math.round(15 * scaleFactor),
    '400'
  );
  ctx.fillStyle = palette.textMuted;
  cursorY = drawLines(
    ctx,
    bodyFit.lines,
    anchorX,
    cursorY,
    Math.round(bodyFit.fontSize * 1.35),
    align
  );

  // Accent bar for hook
  if (scene.template === 'hook') {
    const barW = Math.round(120 * scaleFactor);
    const barH = Math.max(4, Math.round(5 * scaleFactor));
    ctx.fillStyle = palette.accent;
    roundedRectPath(ctx, cx - barW / 2, cursorY + Math.round(20 * scaleFactor), barW, barH, 3);
    ctx.fill();
  }

  // CTA button fitted via fitText
  if (scene.template === 'cta' && scene.ctaLabel) {
    cursorY += Math.round(28 * scaleFactor);
    const ctaFit = fitText(
      ctx,
      scene.ctaLabel,
      textMaxW - Math.round(48 * scaleFactor),
      1,
      Math.round(22 * scaleFactor),
      Math.round(14 * scaleFactor),
      '700'
    );
    ctx.font = `700 ${ctaFit.fontSize}px ${FONT_STACK}`;
    const label = ctaFit.lines[0] ?? scene.ctaLabel;
    const textW = ctx.measureText(label).width;
    const btnW = Math.min(textMaxW, textW + Math.round(56 * scaleFactor));
    const btnH = Math.round(54 * scaleFactor);
    const btnX = cx - btnW / 2;

    ctx.fillStyle = palette.accent;
    roundedRectPath(ctx, btnX, cursorY, btnW, btnH, Math.round(14 * scaleFactor));
    ctx.fill();
    ctx.fillStyle = palette.bg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cursorY + btnH / 2);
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

  const barH = Math.max(4, Math.round(height * 0.006));
  const sceneRatio = (state.sceneIndex + state.localProgress) / graph.scenes.length;
  ctx.fillStyle = palette.gridStroke;
  ctx.fillRect(0, height - barH, width, barH);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, height - barH, Math.round(width * Math.min(1, Math.max(0, sceneRatio))), barH);
}
