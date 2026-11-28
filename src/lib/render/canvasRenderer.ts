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
  baseAlpha = 1,
  clipMask = true,
  clipWidth = 2000
): number {
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  let y = startY;
  const n = Math.max(1, lines.length);

  lines.forEach((line, i) => {
    const lineStart = (i / n) * 0.22;
    const lineP = Math.max(0, Math.min(1, (progress - lineStart) / Math.max(0.28, 1 - lineStart)));
    ctx.save();
    if (clipMask) {
      const clipX = align === 'center' ? x - clipWidth / 2 : x - 8;
      ctx.beginPath();
      ctx.rect(clipX, y - 4, clipWidth + 16, lineHeight + 6);
      ctx.clip();
    }
    ctx.globalAlpha = baseAlpha * lineP;
    const offset = (1 - lineP) * Math.min(lineHeight * 0.72, 28);
    ctx.fillText(line, x, y + offset);
    ctx.restore();
    y += lineHeight;
  });

  return y;
}

/**
 * Editorial studio backdrop: calibrated vignette, precision grid marks, and corner crop ticks
 */
function drawBackgroundLayer(
  ctx: CanvasRenderingContext2D,
  palette: PaletteTokens,
  state: SceneRenderState,
  width: number,
  height: number
) {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle traveling key-light radial gradient (calibrated low alpha, zero neon blobs)
  const driftX = width * (0.28 + 0.44 * ((state.sceneIndex + state.localProgress) / 4));
  const driftY = height * (state.sceneIndex % 2 === 0 ? 0.24 : 0.72);
  const grad = ctx.createRadialGradient(driftX, driftY, 0, driftX, driftY, Math.max(width, height) * 0.65);
  grad.addColorStop(0, `${palette.accent}14`);
  grad.addColorStop(0.55, `${palette.accent}05`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural dot matrix across canvas
  const step = Math.round(Math.min(width, height) * 0.065);
  ctx.fillStyle = palette.gridStroke;
  for (let gx = step; gx < width - step * 0.5; gx += step) {
    for (let gy = step; gy < height - step * 0.5; gy += step) {
      ctx.fillRect(gx, gy, 1.5, 1.5);
    }
  }

  // Precision safe frame + corner registration brackets
  const marginX = Math.round(width * 0.045);
  const marginY = Math.round(height * 0.055);
  const frameW = width - marginX * 2;
  const frameH = height - marginY * 2;
  ctx.strokeStyle = palette.gridStroke;
  ctx.lineWidth = 1;
  roundedRectPath(ctx, marginX, marginY, frameW, frameH, 12);
  ctx.stroke();

  const tick = Math.round(Math.min(width, height) * 0.018);
  ctx.strokeStyle = palette.accent;
  ctx.globalAlpha = 0.35 + 0.25 * state.accentPulse;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(marginX, marginY + tick);
  ctx.lineTo(marginX, marginY);
  ctx.lineTo(marginX + tick, marginY);
  ctx.moveTo(width - marginX - tick, marginY);
  ctx.lineTo(width - marginX, marginY);
  ctx.lineTo(width - marginX, marginY + tick);
  ctx.moveTo(marginX, height - marginY - tick);
  ctx.lineTo(marginX, height - marginY);
  ctx.lineTo(marginX + tick, height - marginY);
  ctx.moveTo(width - marginX - tick, height - marginY);
  ctx.lineTo(width - marginX, height - marginY);
  ctx.lineTo(width - marginX, height - marginY - tick);
  ctx.stroke();
  ctx.globalAlpha = 1;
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

function drawAnimatedChart(
  ctx: CanvasRenderingContext2D,
  values: number[],
  x: number,
  y: number,
  w: number,
  h: number,
  progress: number,
  palette: PaletteTokens,
  scaleFactor: number
) {
  if (values.length < 3) return;
  ctx.save();

  // Chart card surface
  ctx.fillStyle = palette.surface;
  roundedRectPath(ctx, x, y, w, h, Math.round(14 * scaleFactor));
  ctx.fill();
  ctx.strokeStyle = palette.gridStroke;
  ctx.lineWidth = 1;
  ctx.stroke();

  const pad = Math.round(24 * scaleFactor);
  const innerX = x + pad;
  const innerY = y + pad;
  const innerW = w - pad * 2;
  const innerH = h - pad * 2;

  // Baseline & mid guide
  ctx.strokeStyle = palette.gridStroke;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(innerX, innerY + innerH);
  ctx.lineTo(innerX + innerW, innerY + innerH);
  ctx.moveTo(innerX, innerY + innerH * 0.5);
  ctx.lineTo(innerX + innerW, innerY + innerH * 0.5);
  ctx.stroke();

  const n = values.length;
  const gap = Math.round(12 * scaleFactor);
  const barW = Math.max(8, (innerW - gap * (n - 1)) / n);
  const pts: Array<{ px: number; py: number }> = [];

  values.forEach((rawVal, i) => {
    const start = (i / n) * 0.35;
    const p = Math.max(0, Math.min(1, (progress - start) / Math.max(0.25, 1 - start)));
    const val = Math.max(4, Math.min(100, rawVal));
    const barH = Math.max(4, (val / 100) * (innerH * 0.86) * p);
    const bx = innerX + i * (barW + gap);
    const by = innerY + innerH - barH;
    const isPeak = i === n - 1;

    ctx.fillStyle = isPeak ? palette.accent : `${palette.accent}55`;
    roundedRectPath(ctx, bx, by, barW, barH, Math.round(6 * scaleFactor));
    ctx.fill();
    pts.push({ px: bx + barW / 2, py: by });
  });

  // Kinetic trend polyline overlay + peak pulse node
  if (pts.length >= 2 && progress > 0.15) {
    ctx.strokeStyle = palette.textPrimary;
    ctx.globalAlpha = 0.7 * Math.min(1, progress * 1.2);
    ctx.lineWidth = Math.max(1.5, 2 * scaleFactor);
    ctx.beginPath();
    pts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.px, pt.py);
      else ctx.lineTo(pt.px, pt.py);
    });
    ctx.stroke();

    const peak = pts[pts.length - 1];
    ctx.fillStyle = palette.accent;
    ctx.globalAlpha = Math.min(1, progress * 1.2);
    ctx.beginPath();
    ctx.arc(peak.px, peak.py, Math.max(3.5, 4.5 * scaleFactor), 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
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
  const padX = Math.round(width * 0.085);
  const contentW = width - padX * 2;
  const scaleFactor = isVertical ? width / 1080 : width / 1280;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, state.opacity));
  const cx = width / 2;
  const cy = height / 2;
  const cameraDriftScale = state.scale * (1 + (1 - state.localProgress) * 0.012);
  ctx.translate(cx + state.translateX * scaleFactor, cy + state.translateY * scaleFactor);
  ctx.scale(cameraDriftScale, cameraDriftScale);
  ctx.translate(-cx, -cy);

  const hasChart = scene.template === 'metric' && Array.isArray(scene.chartData) && scene.chartData.length >= 3;
  const isSplitMetric = hasChart && !isVertical;
  const isCentered = scene.template === 'hook' || scene.template === 'cta';
  const align: CanvasTextAlign = isCentered ? 'center' : 'left';
  const anchorX = isCentered
    ? cx
    : scene.template === 'card'
      ? padX + Math.round(40 * scaleFactor)
      : padX;
  const textMaxW =
    scene.template === 'card'
      ? contentW - Math.round(80 * scaleFactor)
      : isSplitMetric
        ? Math.round(contentW * 0.52)
        : contentW;

  const baseTop = Math.round(height * (isVertical ? 0.22 : 0.19));

  // Card template: raised surface with subtle hairline + top accent hairline reveal
  if (scene.template === 'card') {
    const cardY = Math.round(height * (isVertical ? 0.18 : 0.15));
    const cardH = Math.round(height * (isVertical ? 0.64 : 0.7));
    ctx.fillStyle = palette.surface;
    roundedRectPath(ctx, padX, cardY, contentW, cardH, Math.round(16 * scaleFactor));
    ctx.fill();

    ctx.strokeStyle = palette.gridStroke;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    roundedRectPath(
      ctx,
      padX + Math.round(28 * scaleFactor),
      cardY,
      Math.max(24, Math.round((contentW - Math.round(56 * scaleFactor)) * state.kickerProgress)),
      2,
      1
    );
    ctx.fill();
  }

  let cursorY = baseTop;

  // Kicker pill eyebrow
  const kickerText =
    scene.kicker.charAt(0).toUpperCase() + scene.kicker.slice(1).toLowerCase();
  const kickerFit = fitText(
    ctx,
    kickerText,
    textMaxW,
    1,
    Math.round(16 * scaleFactor),
    Math.round(13 * scaleFactor),
    '500'
  );
  if (kickerFit.lines.length > 0) {
    ctx.fillStyle = palette.accent;
    cursorY = drawLinesStaggered(
      ctx,
      kickerFit.lines,
      anchorX,
      cursorY,
      Math.round(kickerFit.fontSize * 1.4),
      state.kickerProgress,
      align,
      state.opacity,
      true,
      textMaxW
    );
    cursorY += Math.round(14 * scaleFactor);
  }

  // Metric template: large counter + rule + optional split animated trend chart
  if (scene.template === 'metric' && scene.metricValue) {
    const animatedMetric = formatAnimatedMetric(scene.metricValue, state.metricProgress);
    const metricFit = fitText(
      ctx,
      animatedMetric,
      textMaxW,
      1,
      Math.round((isVertical ? 104 : 88) * scaleFactor),
      Math.round(38 * scaleFactor),
      '600'
    );
    ctx.fillStyle = palette.textPrimary;
    cursorY = drawLinesStaggered(
      ctx,
      metricFit.lines,
      anchorX,
      cursorY,
      Math.round(metricFit.fontSize * 1.08),
      Math.max(0.25, state.chartProgress),
      align,
      state.opacity,
      true,
      textMaxW
    );

    const ruleW = Math.round(Math.min(240 * scaleFactor, textMaxW * 0.55));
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
        Math.round(19 * scaleFactor),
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
        state.opacity,
        true,
        textMaxW
      );
    }

    cursorY += Math.round(14 * scaleFactor);
  }

  // Headline (masked kinetic line reveal)
  if (scene.headline.trim()) {
    const headStart = Math.round((scene.template === 'hook' ? 68 : 44) * scaleFactor);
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
      state.opacity,
      true,
      textMaxW
    );
    cursorY += Math.round(14 * scaleFactor);
  }

  // Body (masked reveal)
  const bodyFit = fitText(
    ctx,
    scene.body,
    textMaxW,
    isVertical ? 5 : 3,
    Math.round(23 * scaleFactor),
    Math.round(15 * scaleFactor),
    '400'
  );
  if (bodyFit.lines.length > 0) {
    ctx.fillStyle = palette.textMuted;
    cursorY = drawLinesStaggered(
      ctx,
      bodyFit.lines,
      anchorX,
      cursorY,
      Math.round(bodyFit.fontSize * 1.4),
      state.bodyProgress,
      align,
      state.opacity,
      true,
      textMaxW
    );
  }

  // Animated chart column for Metric scene
  if (hasChart && scene.chartData) {
    if (isSplitMetric) {
      const chartX = padX + Math.round(contentW * 0.56);
      const chartW = contentW - Math.round(contentW * 0.56);
      const chartH = Math.round(height * 0.5);
      const chartY = Math.round((height - chartH) / 2);
      drawAnimatedChart(ctx, scene.chartData, chartX, chartY, chartW, chartH, state.chartProgress, palette, scaleFactor);
    } else {
      const chartY = cursorY + Math.round(26 * scaleFactor);
      const chartH = Math.round(height * 0.22);
      drawAnimatedChart(ctx, scene.chartData, padX, chartY, contentW, chartH, state.chartProgress, palette, scaleFactor);
    }
  }

  // Staggered kinetic highlight pills on Card scene
  if (scene.template === 'card' && scene.bullets && scene.bullets.length > 0) {
    let rowY = cursorY + Math.round(24 * scaleFactor);
    const rowH = Math.round(44 * scaleFactor);
    const rowGap = Math.round(10 * scaleFactor);
    const items = scene.bullets.slice(0, 3);
    items.forEach((bullet, idx) => {
      const itemStart = idx * 0.16;
      const itemP = Math.max(0, Math.min(1, (state.bodyProgress - itemStart) / Math.max(0.3, 1 - itemStart)));
      ctx.save();
      ctx.globalAlpha = state.opacity * itemP;
      const slideX = (1 - itemP) * Math.round(18 * scaleFactor);

      ctx.fillStyle = palette.bg;
      roundedRectPath(ctx, anchorX + slideX, rowY, textMaxW, rowH, Math.round(9 * scaleFactor));
      ctx.fill();
      ctx.strokeStyle = palette.gridStroke;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = `500 ${Math.round(13 * scaleFactor)}px ${MONO_STACK}`;
      ctx.fillStyle = palette.accent;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`0${idx + 1}`, anchorX + slideX + Math.round(14 * scaleFactor), rowY + rowH / 2);

      const bulletFit = fitText(
        ctx,
        bullet,
        textMaxW - Math.round(64 * scaleFactor),
        1,
        Math.round(17 * scaleFactor),
        Math.round(13 * scaleFactor),
        '500'
      );
      ctx.font = `500 ${bulletFit.fontSize}px ${FONT_STACK}`;
      ctx.fillStyle = palette.textPrimary;
      ctx.fillText(bulletFit.lines[0] ?? bullet, anchorX + slideX + Math.round(48 * scaleFactor), rowY + rowH / 2);
      ctx.restore();
      rowY += rowH + rowGap;
    });
  }

  // Expanding geometric horizontal rule + flank ticks on Hook scene
  if (scene.template === 'hook') {
    const fullW = Math.round(140 * scaleFactor);
    const barW = Math.max(12, Math.round(fullW * state.headlineProgress));
    const barH = Math.max(2, Math.round(2.5 * scaleFactor));
    const ruleY = cursorY + Math.round(26 * scaleFactor);
    ctx.fillStyle = palette.accent;
    roundedRectPath(ctx, cx - barW / 2, ruleY, barW, barH, 2);
    ctx.fill();
  }

  // Framing button for CTA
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
    const ctaScale = 0.94 + 0.06 * state.ctaProgress;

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
 * Studio HUD: privacy state indicator + timecode + scene index + timeline hairline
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
  const hasCloudTokens = graph.scenes.some((s) =>
    /\{\{[A-Z]+_\d+\}\}/.test(`${s.headline} ${s.body} ${s.metricValue ?? ''} ${s.ctaLabel ?? ''}`)
  );

  ctx.save();
  ctx.font = `500 ${Math.round(12 * scaleFactor)}px ${MONO_STACK}`;
  ctx.fillStyle = hasCloudTokens ? palette.accent : palette.textMuted;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(hasCloudTokens ? 'CLOUD PAYLOAD · TOKENIZED' : `${state.globalTime.toFixed(2)}s`, padX, padY);

  const badgeText = `0${state.sceneIndex + 1} / 0${graph.scenes.length}`;
  ctx.font = `400 ${Math.round(13 * scaleFactor)}px ${MONO_STACK}`;
  ctx.fillStyle = palette.textMuted;
  ctx.textAlign = 'right';
  ctx.fillText(badgeText, width - padX, padY);
  ctx.restore();

  const barH = Math.max(2, Math.round(height * 0.004));
  const sceneRatio = (state.sceneIndex + state.localProgress) / graph.scenes.length;
  ctx.fillStyle = palette.gridStroke;
  ctx.fillRect(0, height - barH, width, barH);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(0, height - barH, Math.round(width * Math.min(1, Math.max(0, sceneRatio))), barH);
}

function drawCaptionsOverlay(
  ctx: CanvasRenderingContext2D,
  scene: SceneNode,
  state: SceneRenderState,
  palette: PaletteTokens,
  width: number,
  height: number
) {
  const text = scene.caption?.trim();
  if (!text) return;

  const isVertical = height > width;
  const scaleFactor = isVertical ? width / 1080 : width / 1280;
  const maxW = Math.round(width * 0.78);
  const capFit = fitText(
    ctx,
    text,
    maxW - Math.round(32 * scaleFactor),
    2,
    Math.round((isVertical ? 22 : 18) * scaleFactor),
    Math.round(13 * scaleFactor),
    '500'
  );
  if (capFit.lines.length === 0) return;

  const lineH = Math.round(capFit.fontSize * 1.38);
  const padX = Math.round(18 * scaleFactor);
  const padY = Math.round(10 * scaleFactor);
  ctx.font = `500 ${capFit.fontSize}px ${FONT_STACK}`;
  const widest = Math.max(...capFit.lines.map((l) => ctx.measureText(l).width));
  const boxW = Math.min(maxW, widest + padX * 2);
  const boxH = capFit.lines.length * lineH + padY * 2;
  const boxX = (width - boxW) / 2;
  const boxY = Math.round(height * (isVertical ? 0.87 : 0.85)) - boxH / 2;

  ctx.save();
  ctx.globalAlpha = Math.max(0.15, Math.min(1, state.opacity * (0.4 + 0.6 * state.bodyProgress)));
  ctx.fillStyle = palette.surface;
  roundedRectPath(ctx, boxX, boxY, boxW, boxH, Math.round(10 * scaleFactor));
  ctx.fill();
  ctx.strokeStyle = palette.gridStroke;
  ctx.lineWidth = 1;
  ctx.stroke();

  const allWords = capFit.lines.join(' ').split(/\s+/).filter(Boolean);
  const activeCount = Math.max(1, Math.ceil(allWords.length * Math.min(1, state.localProgress * 1.15)));
  let wordIdx = 0;

  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  capFit.lines.forEach((line, li) => {
    const lineWords = line.split(/\s+/).filter(Boolean);
    const lineW = ctx.measureText(line).width;
    let cursorX = (width - lineW) / 2;
    const drawY = boxY + padY + li * lineH;

    lineWords.forEach((w, wi) => {
      const tokenStr = wi < lineWords.length - 1 ? `${w} ` : w;
      const isSpoken = wordIdx < activeCount;
      ctx.fillStyle = isSpoken ? palette.textPrimary : palette.textMuted;
      ctx.fillText(tokenStr, cursorX, drawY);
      cursorX += ctx.measureText(tokenStr).width;
      wordIdx += 1;
    });
  });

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
  drawBackgroundLayer(ctx, palette, state, width, height);
  const scene = graph.scenes[state.sceneIndex] ?? graph.scenes[0];
  drawSceneContent(ctx, scene, state, palette, width, height);
  if (graph.captionsEnabled !== false) {
    drawCaptionsOverlay(ctx, scene, state, palette, width, height);
  }
  drawForegroundHud(ctx, graph, state, palette, width, height);
}
