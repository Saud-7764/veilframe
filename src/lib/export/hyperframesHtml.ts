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
      const bulletsHtml =
        scene.template === 'card' && scene.bullets && scene.bullets.length > 0
          ? `<ul class="bullets">${scene.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
          : '';
      const captionHtml =
        graph.captionsEnabled !== false && scene.caption
          ? `<div class="caption">${escapeHtml(scene.caption)}</div>`
          : '';
      const ctaHtml =
        scene.template === 'cta' && scene.ctaLabel
          ? `<div class="cta">${escapeHtml(scene.ctaLabel)}</div>`
          : '';

      return `    <section class="clip scene template-${scene.template}" data-scene-index="${idx}" data-start="${start}" data-duration="${dur}" data-track-index="0">
      <div class="${scene.template === 'card' ? 'card-box' : 'plain-box'}">
        <div class="kicker">${escapeHtml(scene.kicker)}</div>
        ${metricHtml}
        <h1>${escapeHtml(scene.headline)}</h1>
        <p>${escapeHtml(scene.body)}</p>
        ${bulletsHtml}
        ${ctaHtml}
      </div>
      ${captionHtml}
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
      max-height: 84vh;
      aspect-ratio: ${width} / ${height};
      background: ${palette.bg};
      background-image:
        radial-gradient(circle at 82% 18%, ${palette.gridStroke}, transparent 60%),
        linear-gradient(${palette.gridStroke} 1px, transparent 1px),
        linear-gradient(90deg, ${palette.gridStroke} 1px, transparent 1px);
      background-size: 100% 100%, 72px 72px, 72px 72px;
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
      opacity: 0;
      pointer-events: none;
    }
    .plain-box, .card-box {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .template-hook .plain-box, .template-cta .plain-box {
      align-items: center;
      text-align: center;
    }
    .card-box {
      background: ${palette.surface};
      border: 2px solid ${palette.accent};
      border-radius: 20px;
      padding: 36px;
    }
    .kicker { color: ${palette.accent}; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; font-size: 14px; }
    h1 { font-size: clamp(22px, 4vw, 54px); line-height: 1.12; }
    .metric { color: ${palette.accent}; font-size: clamp(32px, 6vw, 84px); font-weight: 800; }
    .metric-label { color: ${palette.textMuted}; font-size: 16px; font-weight: 600; }
    p { color: ${palette.textMuted}; font-size: clamp(14px, 2vw, 22px); max-width: 60ch; line-height: 1.4; }
    .bullets { list-style: none; display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
    .bullets li { background: ${palette.bg}; border: 1px solid ${palette.gridStroke}; border-radius: 8px; padding: 10px 14px; font-size: 15px; color: ${palette.textPrimary}; }
    .caption { position: absolute; left: 50%; bottom: 8%; transform: translateX(-50%); background: ${palette.surface}; border: 1px solid ${palette.gridStroke}; border-radius: 10px; padding: 8px 16px; font-size: 14px; color: ${palette.textPrimary}; max-width: 78%; text-align: center; }
    .cta { padding: 12px 24px; border-radius: 12px; background: ${palette.accent}; color: ${palette.bg}; font-weight: 700; }
    #bar { position: absolute; left: 0; bottom: 0; height: 4px; width: 0%; background: ${palette.accent}; }
    .controls { display: flex; gap: 12px; align-items: center; font-size: 14px; }
    button { padding: 8px 16px; border-radius: 8px; border: 1px solid ${palette.accent}; background: transparent; color: ${palette.textPrimary}; cursor: pointer; }
  </style>
</head>
<body>
  <div id="root" data-composition-id="veilcut-main" data-width="${width}" data-height="${height}" data-duration="${totalDuration.toFixed(3)}">
${sceneMarkup}
    <div id="bar"></div>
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
      const bar = document.getElementById('bar');
      const btn = document.getElementById('toggle');
      let t = 0;
      let playing = false;
      let lastTs = 0;

      function seek(timeSec) {
        t = Math.max(0, Math.min(total, timeSec));
        clips.forEach(function (el, idx) {
          const s = Number(el.dataset.start || 0);
          const d = Number(el.dataset.duration || 0);
          const isLast = idx === clips.length - 1;
          const active = isLast ? (t >= s) : (t >= s && t < s + d);
          el.style.opacity = active ? '1' : '0';
          el.style.transform = active ? 'translateY(0)' : 'translateY(12px)';
        });
        bar.style.width = ((t / Math.max(0.001, total)) * 100).toFixed(2) + '%';
        clock.textContent = t.toFixed(2) + 's / ' + total.toFixed(2) + 's';
      }

      window.__timelines = window.__timelines || {};
      window.__timelines['veilcut-main'] = { seek: seek };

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
