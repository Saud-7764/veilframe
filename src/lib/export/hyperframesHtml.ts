import { ASPECT_DIMENSIONS, type SceneGraph } from '../../types/scene';
import { PALETTES } from '../render/palettes';

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildHyperframesHtml(graph: SceneGraph): string {
  const palette = PALETTES[graph.palette];
  const { width, height } = ASPECT_DIMENSIONS[graph.aspectRatio];
  const totalDuration = graph.scenes.reduce((sum, s) => sum + s.durationSec, 0);

  let cursor = 0;
  const sceneMarkup = graph.scenes
    .map((scene, idx) => {
      const start = Number(cursor.toFixed(3));
      const dur = Number(scene.durationSec.toFixed(3));
      cursor += scene.durationSec;

      const metricHtml =
        scene.template === 'metric' && scene.metricValue
          ? `<div class="metric">${escapeHtml(scene.metricValue)}</div><div class="metric-label">${escapeHtml(scene.metricLabel ?? '')}</div>`
          : '';
      const ctaHtml =
        scene.template === 'cta' && scene.ctaLabel
          ? `<div class="cta">${escapeHtml(scene.ctaLabel)}</div>`
          : '';

      return `    <section class="clip scene" data-scene-index="${idx}" data-start="${start}" data-duration="${dur}" data-track-index="0">
      <div class="kicker">${escapeHtml(scene.kicker)}</div>
      <h1>${escapeHtml(scene.headline)}</h1>
      ${metricHtml}
      <p>${escapeHtml(scene.body)}</p>
      ${ctaHtml}
    </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(graph.title)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: #05070c;
      color: ${palette.textPrimary};
      font-family: Inter, system-ui, -apple-system, sans-serif;
      display: grid;
      place-items: center;
      min-height: 100vh;
      gap: 12px;
      padding: 16px;
    }
    #root {
      position: relative;
      width: min(92vw, ${width}px);
      aspect-ratio: ${width} / ${height};
      background: ${palette.bg};
      border: 1px solid ${palette.gridStroke};
      border-radius: 14px;
      overflow: hidden;
    }
    .scene {
      position: absolute;
      inset: 0;
      padding: 8%;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 16px;
      opacity: 0;
      transition: opacity 0.25s ease;
    }
    .scene.active { opacity: 1; }
    .kicker { color: ${palette.accent}; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; font-size: 14px; }
    h1 { font-size: clamp(24px, 4vw, 56px); line-height: 1.1; }
    .metric { color: ${palette.accent}; font-size: clamp(32px, 6vw, 84px); font-weight: 800; }
    .metric-label { color: ${palette.textMuted}; font-size: 18px; }
    p { color: ${palette.textMuted}; font-size: clamp(14px, 2vw, 24px); max-width: 60ch; line-height: 1.4; }
    .cta { align-self: flex-start; padding: 12px 24px; border-radius: 999px; background: ${palette.accent}; color: ${palette.bg}; font-weight: 700; }
    .controls { display: flex; gap: 12px; align-items: center; font-size: 14px; }
    button { padding: 8px 16px; border-radius: 8px; border: 1px solid ${palette.accent}; background: transparent; color: ${palette.textPrimary}; cursor: pointer; }
  </style>
</head>
<body>
  <div id="root" data-composition-id="veilframe-main" data-width="${width}" data-height="${height}" data-duration="${totalDuration.toFixed(3)}">
${sceneMarkup}
  </div>
  <div class="controls">
    <button id="toggle" type="button">Play</button>
    <span id="clock">0.00s / ${totalDuration.toFixed(2)}s</span>
  </div>
  <script>
    (function () {
      const clips = Array.from(document.querySelectorAll('.clip'));
      const total = ${totalDuration.toFixed(3)};
      const clock = document.getElementById('clock');
      const btn = document.getElementById('toggle');
      let t = 0;
      let playing = false;
      let lastTs = 0;

      function seek(timeSec) {
        t = Math.max(0, Math.min(total, timeSec));
        for (const el of clips) {
          const s = Number(el.dataset.start || 0);
          const d = Number(el.dataset.duration || 0);
          el.classList.toggle('active', t >= s && (t < s + d || (t === total && s + d >= total)));
        }
        clock.textContent = t.toFixed(2) + 's / ' + total.toFixed(2) + 's';
      }

      window.__timelines = window.__timelines || {};
      window.__timelines['veilframe-main'] = { seek };

      function tick(now) {
        if (!playing) return;
        const dt = lastTs ? (now - lastTs) / 1000 : 0;
        lastTs = now;
        const next = t + dt;
        seek(next >= total ? 0 : next);
        requestAnimationFrame(tick);
      }

      btn.addEventListener('click', function () {
        playing = !playing;
        btn.textContent = playing ? 'Pause' : 'Play';
        lastTs = 0;
        if (playing) requestAnimationFrame(tick);
      });

      seek(0);
    })();
  </script>
</body>
</html>`;
}
