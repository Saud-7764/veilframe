import type { SceneGraph, SceneNode, SceneRenderState } from '../../types/scene';
import { PALETTES, type PaletteTokens } from './palettes';

const FONT_STACK = 'Inter, system-ui, -apple-system, sans-serif';
const MONO_STACK = 'ui-monospace, SFMono-Regular, Menlo, monospace';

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
  weight: '400' | '500' | '600' = '500'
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

function drawLinesStaggered(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  startY: number,
  lineHeight: number,
  progress: number,
  align: CanvasTextAlign = 'left',
  baseAlpha = 1
): number {
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  let y = startY;
  const n = Math.max(1, lines.length);

  lines.forEach((line, i) => {
    const lineStart = (i / n) * 0.25;
    const lineP = Math.max(0, Math.min(1, (progress - lineStart) / Math.max(0.3, 1 - lineStart)));
    ctx.save();
    ctx.globalAlpha = baseAlpha * lineP;
    ctx.fillText(line, x, y + (1 - lineP) * 10);
    ctx.restore();
    y += lineHeight;
  });

  return y;
}

/**
 * Quiet editorial canvas background with subtle safe-frame hairline (no glowing blobs/neon grids)
 */
function drawBackgroundLayer(
  ctx: CanvasRenderingContext2D,
  palette: PaletteTokens,
  width: number,
  height: number
) {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  const marginX = Math.round(width * 0.045);
  const marginY = Math.round(height * 0.055);
  ctx.strokeStyle = palette.gridStroke;
  ctx.lineWidth = 1;
  roundedRectPath(ctx, marginX, marginY, width - marginX * 2, height - marginY * 2, 12);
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
  const padX = Math.round(width * 0.09);
  const contentW = width - padX * 2;
  const scaleFactor = isVertical ? width / 1080 : width / 1280;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, state.opacity));
  const cx = width / 2;
  const cy = height / 2;
  ctx.translate(cx + state.translateX * scaleFactor, cy + state.translateY * scaleFactor);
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

  const baseTop = Math.round(height * (isVertical ? 0.27 : 0.21));

  // Card template: quiet raised surface with 1px hairline border (no neon stroke/stripe)
  if (scene.template === 'card') {
    const cardY = Math.round(height * (isVertical ? 0.22 : 0.16));
    const cardH = Math.round(height * (isVertical ? 0.56 : 0.68));
    ctx.fillStyle = palette.surface;
    roundedRectPath(ctx, padX, cardY, contentW, cardH, Math.round(16 * scaleFactor));
    ctx.fill();

    ctx.strokeStyle = palette.gridStroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  let cursorY = baseTop;

  // Sentence-case kicker in muted secondary tone (no screaming uppercase)
  const kickerText =
    scene.kicker.charAt(0).toUpperCase() + scene.kicker.slice(1).toLowerCase();
  const kickerFit = fitText(
    ctx,
    kickerText,
    textMaxW,
    1,
    Math.round(17 * scaleFactor),
    Math.round(13 * scaleFactor),
    '500'
  );
  ctx.fillStyle = palette.accent;
  cursorY = drawLinesStaggered(
    ctx,
    kickerFit.lines,
    anchorX,
    cursorY,
    Math.round(kickerFit.fontSize * 1.4),
    state.kickerProgress,
    align,
    state.opacity
  );
  cursorY += Math.round(14 * scaleFactor);

  // Metric template: large editorial figure + clean progress bar + metricLabel (only when metricValue is set)
  if (scene.template === 'metric' && scene.metricValue) {
    const animatedMetric = formatAnimatedMetric(scene.metricValue, state.metricProgress);
    const metricFit = fitText(
      ctx,
      animatedMetric,
      textMaxW,
      1,
      Math.round((isVertical ? 104 : 96) * scaleFactor),
      Math.round(40 * scaleFactor),
      '600'
    );
    ctx.fillStyle = palette.textPrimary;
    cursorY = drawLinesStaggered(
      ctx,
      metricFit.lines,
      anchorX,
      cursorY,
      Math.round(metricFit.fontSize * 1.08),
      Math.max(0.2, state.chartProgress),
      align,
      state.opacity
    );

    // Single crisp accent rule under metric
    const ruleW = Math.round(Math.min(260 * scaleFactor, textMaxW * 0.45));
    const ruleH = Math.max(3, Math.round(3 * scaleFactor));
    ctx.fillStyle = palette.gridStroke;
    roundedRectPath(ctx, anchorX, cursorY + Math.round(8 * scaleFactor), ruleW, ruleH, 2);
    ctx.fill();
    ctx.fillStyle = palette.accent;
    roundedRectPath(
      ctx,
      anchorX,
      cursorY + Math.round(8 * scaleFactor),
      Math.max(4, Math.round(ruleW * state.chartProgress)),
      ruleH,
      2
    );
    ctx.fill();
    cursorY += Math.round(22 * scaleFactor);

    if (scene.metricLabel) {
      const labelFit = fitText(
        ctx,
        scene.metricLabel,
        textMaxW,
        1,
        Math.round(20 * scaleFactor),
        Math.round(14 * scaleFactor),
        '400'
      );
      ctx.fillStyle = palette.textMuted;
      cursorY = drawLinesStaggered(
        ctx,
        labelFit.lines,
        anchorX,
        cursorY,
        Math.round(labelFit.fontSize * 1.3),
        state.headlineProgress,
        align,
        state.opacity
      );
    }

    cursorY += Math.round(16 * scaleFactor);
  }

  // Headline (weight 500–600, calm size hierarchy)
  if (scene.headline.trim()) {
    const headStart = Math.round((scene.template === 'hook' ? 68 : 48) * scaleFactor);
    const headFit = fitText(
      ctx,
      scene.headline,
      textMaxW,
      isVertical ? 4 : 3,
      headStart,
      Math.round(24 * scaleFactor),
      '600'
    );
    ctx.fillStyle = palette.textPrimary;
    cursorY = drawLinesStaggered(
      ctx,
      headFit.lines,
      anchorX,
      cursorY,
      Math.round(headFit.fontSize * 1.14),
      state.headlineProgress,
      align,
      state.opacity
    );
    cursorY += Math.round(16 * scaleFactor);
  }

  // Body (clean, calm lines without karaoke underline spam)
  const bodyFit = fitText(
    ctx,
    scene.body,
    textMaxW,
    isVertical ? 5 : 3,
    Math.round(24 * scaleFactor),
    Math.round(15 * scaleFactor),
    '400'
  );
  ctx.fillStyle = palette.textMuted;
  cursorY = drawLinesStaggered(
    ctx,
    bodyFit.lines,
    anchorX,
    cursorY,
    Math.round(bodyFit.fontSize * 1.4),
    state.bodyProgress,
    align,
    state.opacity
  );

  // Subtle accent rule for hook
  if (scene.template === 'hook') {
    const fullW = Math.round(84 * scaleFactor);
    const barW = Math.max(8, Math.round(fullW * state.headlineProgress));
    const barH = Math.max(2, Math.round(2.5 * scaleFactor));
    ctx.fillStyle = palette.accent;
    roundedRectPath(ctx, cx - barW / 2, cursorY + Math.round(24 * scaleFactor), barW, barH, 2);
    ctx.fill();
  }

  // Quiet primary button for CTA (no neon pill)
  if (scene.template === 'cta' && scene.ctaLabel) {
    cursorY += Math.round(28 * scaleFactor);
    const ctaFit = fitText(
      ctx,
      scene.ctaLabel,
      textMaxW - Math.round(48 * scaleFactor),
      1,
      Math.round(20 * scaleFactor),
      Math.round(14 * scaleFactor),
      '500'
    );
    ctx.font = `500 ${ctaFit.fontSize}px ${FONT_STACK}`;
    const label = ctaFit.lines[0] ?? scene.ctaLabel;
    const textW = ctx.measureText(label).width;
    const btnW = Math.min(textMaxW, textW + Math.round(48 * scaleFactor));
    const btnH = Math.round(48 * scaleFactor);
    const ctaScale = 0.96 + 0.04 * state.ctaProgress;

    ctx.save();
    ctx.globalAlpha = state.opacity * state.ctaProgress;
    ctx.translate(cx, cursorY + btnH / 2);
    ctx.scale(ctaScale, ctaScale);
    ctx.fillStyle = palette.textPrimary;
    roundedRectPath(ctx, -btnW / 2, -btnH / 2, btnW, btnH, Math.round(10 * scaleFactor));
    ctx.fill();
    ctx.fillStyle = palette.bg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Quiet monospace scene index + subtle hairline progress bar
 */
function drawForegroundHud(
  ctx: CanvasRenderingContext2D,
  graph: SceneGraph,
  state: SceneRenderState,
  palette: PaletteTokens,
  width: number,
  height: number
) {
  const scaleFactor = height > width ? width / 1080 : width / 1280;
  const padX = Math.round(width * 0.065);
  const padY = Math.round(height * 0.08);

  const badgeText = `${state.sceneIndex + 1} / ${graph.scenes.length}`;
  ctx.save();
  ctx.font = `400 ${Math.round(14 * scaleFactor)}px ${MONO_STACK}`;
  ctx.fillStyle = palette.textMuted;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(badgeText, width - padX, padY);
  ctx.restore();

  const barH = Math.max(2, Math.round(height * 0.004));
  const sceneRatio = (state.sceneIndex + state.localProgress) / graph.scenes.length;
  ctx.fillStyle = palette.gridStroke;
  ctx.fillRect(0, height - barH, width, barH);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, height - barH, Math.round(width * Math.min(1, Math.max(0, sceneRatio))), barH);
}

export function renderSceneAtTime(
  ctx: CanvasRenderingContext2D,
  graph: SceneGraph,
  state: SceneRenderState,
  width: number,
  height: number
) {
  const palette = PALETTES[graph.palette];
  drawBackgroundLayer(ctx, palette, width, height);
  const scene = graph.scenes[state.sceneIndex] ?? graph.scenes[0];
  drawSceneContent(ctx, scene, state, palette, width, height);
  drawForegroundHud(ctx, graph, state, palette, width, height);
}
