import { describe, it, expect } from 'vitest';
import { buildTimeline, createInitialRenderState, getTotalDuration } from './timelineEngine';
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

describe('timelineEngine & hyperframesHtml', () => {
  it('seeks deterministically across scenes', () => {
    const state = createInitialRenderState();
    const tl = buildTimeline(GRAPH, state);
    expect(getTotalDuration(GRAPH)).toBe(8.0);

    tl.seek(0.8, false);
    expect(state.sceneIndex).toBe(0);
    expect(state.opacity).toBe(1);

    tl.seek(3.0, false);
    expect(state.sceneIndex).toBe(1);
    expect(state.metricProgress).toBe(1);
    tl.kill();
  });

  it('escapes HTML entities in standalone HyperFrames export', () => {
    expect(escapeHtml('<script>"x"</script>')).toBe('&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
    const html = buildHyperframesHtml(GRAPH);
    expect(html).toContain('data-composition-id="veilframe-main"');
    expect(html).not.toContain('<script>alert(1)</script>');
  });
});
