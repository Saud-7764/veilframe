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
    const lineStart = (i / n) * 0.35;
    const lineP = Math.max(0, Math.min(1, (progress - lineStart) / Math.max(0.25, 1 - lineStart)));
    ctx.save();
    ctx.globalAlpha = baseAlpha * lineP;
    ctx.fillText(line, x, y + (1 - lineP) * 14);
    ctx.restore();
    y += lineHeight;
  });

  return y;
}

function drawActiveWordLines(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  anchorX: number,
  startY: number,
  lineHeight: number,
  fontSize: number,
  bodyProgress: number,
  localProgress: number,
  isIdleFrame: boolean,
  palette: PaletteTokens,
  align: CanvasTextAlign = 'left',
  baseAlpha = 1
): number {
  const lineWords = lines.map((l) => l.split(/\s+/).filter(Boolean));
  const totalWords = lineWords.reduce((acc, w) => acc + w.length, 0);
  if (totalWords === 0) return startY;

  const activeWordIdx = isIdleFrame
    ? -1
    : Math.min(totalWords - 1, Math.floor(Math.min(0.999, localProgress / 0.85) * totalWords));

  let y = startY;
  let globalWordIdx = 0;

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.font = `400 ${fontSize}px ${FONT_STACK}`;
  const spaceW = ctx.measureText(' ').width;

  lineWords.forEach((words, lineIdx) => {
    const lineStart = (lineIdx / Math.max(1, lineWords.length)) * 0.35;
    const lineP = Math.max(0, Math.min(1, (bodyProgress - lineStart) / Math.max(0.25, 1 - lineStart)));

    const totalLineW =
      words.reduce((sum, w) => sum + ctx.measureText(w).width, 0) +
      Math.max(0, words.length - 1) * spaceW;
    let wx = align === 'center' ? anchorX - totalLineW / 2 : anchorX;
    const wy = y + (1 - lineP) * 12;

    for (const word of words) {
      const wWidth = ctx.measureText(word).width;
      ctx.save();
      if (isIdleFrame) {
        ctx.fillStyle = palette.textMuted;
        ctx.globalAlpha = baseAlpha * lineP;
      } else if (globalWordIdx === activeWordIdx) {
        ctx.fillStyle = palette.accent;
        ctx.globalAlpha = baseAlpha * lineP;
        ctx.fillRect(wx, wy + fontSize + 2, wWidth, Math.max(2, Math.round(fontSize * 0.1)));
      } else if (globalWordIdx < activeWordIdx) {
        ctx.fillStyle = palette.textPrimary;
        ctx.globalAlpha = baseAlpha * lineP * 0.94;
      } else {
        ctx.fillStyle = palette.textMuted;
        ctx.globalAlpha = baseAlpha * lineP * 0.62;
      }
      ctx.fillText(word, wx, wy);
      ctx.restore();

      wx += wWidth + spaceW;
      globalWordIdx += 1;
    }
    y += lineHeight;
  });

  return y;
}

/**
 * Layer 1: Parallax grid + orbiting ambient spotlight
 */
function drawBackgroundLayer(
  ctx: CanvasRenderingContext2D,
  palette: PaletteTokens,
  width: number,
  height: number,
  state: SceneRenderState
) {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  // Orbiting radial spotlight driven by globalTime
  const angle = state.globalTime * 0.55;
  const spotX = width * (0.76 + Math.cos(angle) * 0.08);
  const spotY = height * (0.22 + Math.sin(angle) * 0.07);
  const glowRadius = Math.max(width, height) * (0.52 + state.accentPulse * 0.08);

  const grad = ctx.createRadialGradient(spotX, spotY, 0, spotX, spotY, glowRadius);
  grad.addColorStop(0, palette.gridStroke);
  grad.addColorStop(1, 'transparent');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Secondary subtle bottom-left rim light
  const rim = ctx.createRadialGradient(
    width * 0.14,
    height * 0.88,
    0,
    width * 0.14,
    height * 0.88,
    Math.max(width, height) * 0.42
  );
  rim.addColorStop(0, palette.gridStroke);
  rim.addColorStop(1, 'transparent');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, width, height);

  // Parallax drifting grid
  ctx.strokeStyle = palette.gridStroke;
  ctx.lineWidth = 1;
  const step = Math.round(Math.min(width, height) / 10);
  const driftX = (state.globalTime * 16) % step;
  const driftY = (state.globalTime * 10) % step;
  ctx.beginPath();
  for (let gx = driftX; gx < width; gx += step) {
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
  }
  for (let gy = driftY; gy < height; gy += step) {
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
  }
  ctx.stroke();
}

/**
 * Animated sparkline chart for 'metric' scenes
 */
function drawSparkline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  progress: number,
  palette: PaletteTokens
) {
  const pts = [
    [0.0, 0.86],
    [0.18, 0.72],
    [0.36, 0.76],
    [0.54, 0.48],
    [0.74, 0.34],
    [1.0, 0.1],
  ];

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y - 12, w * Math.max(0.02, progress), h + 24);
  ctx.clip();

  // Area fill under curve
  ctx.beginPath();
  ctx.moveTo(x + pts[0][0] * w, y + h);
  for (const [px, py] of pts) {
    ctx.lineTo(x + px * w, y + py * h);
  }
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  const areaGrad = ctx.createLinearGradient(0, y, 0, y + h);
  areaGrad.addColorStop(0, palette.gridStroke);
  areaGrad.addColorStop(1, 'transparent');
  ctx.fillStyle = areaGrad;
  ctx.fill();

  // Crisp stroke
  ctx.beginPath();
  pts.forEach(([px, py], i) => {
    const cx = x + px * w;
    const cy = y + py * h;
    if (i === 0) ctx.moveTo(cx, cy);
    else ctx.lineTo(cx, cy);
  });
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = Math.max(2.5, Math.round(w * 0.008));
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  // Glowing endpoint indicator
  if (progress > 0.85) {
    const endX = x + w;
    const endY = y + pts[pts.length - 1][1] * h;
    ctx.save();
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(endX, endY, Math.max(4, Math.round(w * 0.015)), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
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
  ctx.translate(cx + state.translateX * scaleFactor, cy + state.translateY * scaleFactor);
  ctx.scale(state.scale, state.scale);
  ctx.translate(-cx, -cy);

  const isCentered = scene.template === 'hook' || scene.template === 'cta';
  const align: CanvasTextAlign = isCentered ? 'center' : 'left';
  const anchorX = isCentered
    ? cx
    : scene.template === 'card'
      ? padX + Math.round(48 * scaleFactor)
      : padX;
  const textMaxW =
    scene.template === 'card'
      ? contentW - Math.round(96 * scaleFactor)
      : scene.template === 'metric' && !isVertical
        ? Math.round(contentW * 0.62)
        : contentW;

  const baseTop = Math.round(height * (isVertical ? 0.25 : 0.19));

  // Layer 2: Card surface + left accent bar + animated border glow
  if (scene.template === 'card') {
    const cardY = Math.round(height * (isVertical ? 0.2 : 0.14));
    const cardH = Math.round(height * (isVertical ? 0.58 : 0.72));
    ctx.fillStyle = palette.surface;
    roundedRectPath(ctx, padX, cardY, contentW, cardH, Math.round(24 * scaleFactor));
    ctx.fill();

    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = Math.max(2, Math.round(2.5 * scaleFactor));
    ctx.stroke();

    // Left vertical accent stripe
    const stripeW = Math.max(5, Math.round(7 * scaleFactor));
    ctx.fillStyle = palette.accent;
    roundedRectPath(
      ctx,
      padX + Math.round(18 * scaleFactor),
      cardY + Math.round(28 * scaleFactor),
      stripeW,
      cardH - Math.round(56 * scaleFactor),
      4
    );
    ctx.fill();
  }

  let cursorY = baseTop;

  // Kicker pill with staggered reveal
  const kickerFit = fitText(
    ctx,
    scene.kicker.toUpperCase(),
    textMaxW,
    1,
    Math.round(17 * scaleFactor),
    Math.round(12 * scaleFactor),
    '700'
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

  // Metric template: animated count-up + metricLabel + right/bottom sparkline
  if (scene.template === 'metric') {
    if (scene.metricValue) {
      const animatedMetric = formatAnimatedMetric(scene.metricValue, state.metricProgress);
      const metricFit = fitText(
        ctx,
        animatedMetric,
        textMaxW,
        1,
        Math.round((isVertical ? 108 : 100) * scaleFactor),
        Math.round(40 * scaleFactor),
        '800'
      );
      ctx.fillStyle = palette.accent;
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
    }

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
      cursorY = drawLinesStaggered(
        ctx,
        labelFit.lines,
        anchorX,
        cursorY + Math.round(4 * scaleFactor),
        Math.round(labelFit.fontSize * 1.3),
        state.headlineProgress,
        align,
        state.opacity
      );
    }

    // Draw kinetic sparkline on right (16:9) or below metric (9:16)
    if (!isVertical) {
      const chartW = Math.round(contentW * 0.32);
      const chartH = Math.round(height * 0.28);
      drawSparkline(
        ctx,
        width - padX - chartW,
        baseTop + Math.round(52 * scaleFactor),
        chartW,
        chartH,
        state.chartProgress,
        palette
      );
    }

    cursorY += Math.round(16 * scaleFactor);
  }

  // Headline (staggered line-by-line reveal)
  const headStart = Math.round((scene.template === 'hook' ? 72 : 52) * scaleFactor);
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
  cursorY = drawLinesStaggered(
    ctx,
    headFit.lines,
    anchorX,
    cursorY,
    Math.round(headFit.fontSize * 1.15),
    state.headlineProgress,
    align,
    state.opacity
  );
  cursorY += Math.round(16 * scaleFactor);

  // Body (active-word kinetic captions)
  const bodyFit = fitText(
    ctx,
    scene.body,
    textMaxW,
    isVertical ? 5 : 3,
    Math.round(26 * scaleFactor),
    Math.round(15 * scaleFactor),
    '400'
  );
  cursorY = drawActiveWordLines(
    ctx,
    bodyFit.lines,
    anchorX,
    cursorY,
    Math.round(bodyFit.fontSize * 1.35),
    bodyFit.fontSize,
    state.bodyProgress,
    state.localProgress,
    state.sceneIndex === 0 && state.globalTime === 0,
    palette,
    align,
    state.opacity
  );

  // Vertical sparkline placement for 9:16 metric scenes
  if (scene.template === 'metric' && isVertical) {
    drawSparkline(
      ctx,
      padX,
      cursorY + Math.round(28 * scaleFactor),
      contentW,
      Math.round(190 * scaleFactor),
      state.chartProgress,
      palette
    );
  }

  // Expanding accent underline bar for hook
  if (scene.template === 'hook') {
    const fullW = Math.round(140 * scaleFactor);
    const barW = Math.max(12, Math.round(fullW * state.headlineProgress));
    const barH = Math.max(4, Math.round(5 * scaleFactor));
    ctx.fillStyle = palette.accent;
    roundedRectPath(ctx, cx - barW / 2, cursorY + Math.round(22 * scaleFactor), barW, barH, 3);
    ctx.fill();
  }

  // Animated CTA pill with directional arrow
  if (scene.template === 'cta' && scene.ctaLabel) {
    cursorY += Math.round(28 * scaleFactor);
    const ctaText = `${scene.ctaLabel} →`;
    const ctaFit = fitText(
      ctx,
      ctaText,
      textMaxW - Math.round(48 * scaleFactor),
      1,
      Math.round(22 * scaleFactor),
      Math.round(14 * scaleFactor),
      '700'
    );
    ctx.font = `700 ${ctaFit.fontSize}px ${FONT_STACK}`;
    const label = ctaFit.lines[0] ?? ctaText;
    const textW = ctx.measureText(label).width;
    const btnW = Math.min(textMaxW, textW + Math.round(56 * scaleFactor));
    const btnH = Math.round(54 * scaleFactor);
    const ctaScale = 0.9 + 0.1 * state.ctaProgress;

    ctx.save();
    ctx.globalAlpha = state.opacity * state.ctaProgress;
    ctx.translate(cx, cursorY + btnH / 2);
    ctx.scale(ctaScale, ctaScale);
    ctx.fillStyle = palette.accent;
    roundedRectPath(ctx, -btnW / 2, -btnH / 2, btnW, btnH, Math.round(14 * scaleFactor));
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
 * Layer 3: Foreground scene counter HUD + progress bar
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
  const padX = Math.round(width * 0.05);
  const padY = Math.round(height * 0.05);

  const badgeText = `0${state.sceneIndex + 1} / 0${graph.scenes.length}`;
  ctx.save();
  ctx.font = `700 ${Math.round(13 * scaleFactor)}px ${FONT_STACK}`;
  const tw = ctx.measureText(badgeText).width;
  const bw = tw + Math.round(24 * scaleFactor);
  const bh = Math.round(28 * scaleFactor);
  ctx.fillStyle = palette.surface;
  roundedRectPath(ctx, width - padX - bw, padY, bw, bh, Math.round(8 * scaleFactor));
  ctx.fill();
  ctx.strokeStyle = palette.gridStroke;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = palette.textMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, width - padX - bw / 2, padY + bh / 2);
  ctx.restore();

  const barH = Math.max(4, Math.round(height * 0.006));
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
  drawBackgroundLayer(ctx, palette, width, height, state);
  const scene = graph.scenes[state.sceneIndex] ?? graph.scenes[0];
  drawSceneContent(ctx, scene, state, palette, width, height);
  drawForegroundHud(ctx, graph, state, palette, width, height);
}
