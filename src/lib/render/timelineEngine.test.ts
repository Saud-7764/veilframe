import { describe, it, expect } from 'vitest';
import {
  evaluateRenderState,
  getSceneWindows,
  getTotalDuration,
} from './timelineEngine';
import { formatAnimatedMetric } from './canvasRenderer';
import { buildHyperframesHtml, escapeHtml } from '../export/hyperframesHtml';
import type { SceneGraph } from '../../types/scene';

const GRAPH: SceneGraph = {
  version: 1,
  title: 'Test <script>alert(1)</script>',
  palette: 'obsidian-cyan',
  aspectRatio: '16:9',
  scenes: [
    { id: '1', template: 'hook', kicker: 'K1', headline: 'H1', body: 'B1', durationSec: 2.0, easing: 'expo.out' },
    { id: '2', template: 'metric', kicker: 'K2', headline: 'H2', metricValue: '$2.4M', body: 'B2', durationSec: 2.0, easing: 'power2.out' },
    { id: '3', template: 'card', kicker: 'K3', headline: 'H3', body: 'B3', durationSec: 2.0, easing: 'power3.inOut' },
    { id: '4', template: 'cta', kicker: 'K4', headline: 'H4', ctaLabel: 'Go', body: 'B4', durationSec: 2.0, easing: 'back.out(1.4)' },
  ],
};

describe('timelineEngine, canvasRenderer & hyperframesHtml', () => {
  it('evaluates t = 0 with visible opacity and seeks deterministically across scenes', () => {
    expect(getTotalDuration(GRAPH)).toBe(8.0);
    expect(getSceneWindows(GRAPH)[1].start).toBe(2.0);

    const s0 = evaluateRenderState(GRAPH, 0);
    expect(s0.sceneIndex).toBe(0);
    expect(s0.opacity).toBe(1);
    expect(s0.headlineProgress).toBe(1);
    expect(s0.chartProgress).toBe(1);

    const s1 = evaluateRenderState(GRAPH, 3.0);
    expect(s1.sceneIndex).toBe(1);
    expect(s1.metricProgress).toBe(1);
    expect(s1.chartProgress).toBe(1);

    // Backward seek remains order-independent
    const back = evaluateRenderState(GRAPH, 0.8);
    expect(back.sceneIndex).toBe(0);
    expect(back.opacity).toBe(1);
  });

  it('formats multi-comma metrics and skips un-rehydrated tokens', () => {
    expect(formatAnimatedMetric('$1,250,000', 0.5)).toBe('$625,000');
    expect(formatAnimatedMetric('{{REVENUE_1}}', 0)).toBe('{{REVENUE_1}}');
  });

  it('escapes HTML entities in standalone HyperFrames export', () => {
    expect(escapeHtml('<script>"x"</script>')).toBe('&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
    const html = buildHyperframesHtml(GRAPH);
    expect(html).toContain('data-composition-id="veilcut-main"');
    expect(html).not.toContain('<script>alert(1)</script>');
  });
});
