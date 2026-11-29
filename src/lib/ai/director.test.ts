import { describe, it, expect } from 'vitest';
import {
  buildFallbackStoryboard,
  choreographVideo,
  validateCloudTokens,
} from './director';
import type { SceneGraph, TokenMetadata } from '../../types/scene';

describe('director token validation & offline fallback', () => {
  const metadata: TokenMetadata[] = [
    { token: '{{PRODUCT_1}}', category: 'PRODUCT', charLen: 6 },
    { token: '{{REVENUE_1}}', category: 'REVENUE', charLen: 9 },
  ];

  it('strips hallucinated {{...}} tokens not present in metadata', () => {
    const graph: SceneGraph = {
      version: 1,
      title: '{{PRODUCT_1}} {{FAKE_99}}',
      palette: 'obsidian-cyan',
      aspectRatio: '16:9',
      scenes: [
        { id: '1', template: 'hook', kicker: 'INTRO', headline: '{{PRODUCT_1}}', body: 'By {{BOGUS_1}}', durationSec: 3, easing: 'expo.out' },
        { id: '2', template: 'metric', kicker: 'STAT', headline: 'Growth', metricValue: '{{REVENUE_1}}', body: 'Solid', durationSec: 3, easing: 'expo.out' },
        { id: '3', template: 'card', kicker: 'CARD', headline: 'Scale', body: 'Details', durationSec: 3, easing: 'expo.out' },
        { id: '4', template: 'cta', kicker: 'CTA', headline: 'Go', body: 'Now', ctaLabel: 'Start', durationSec: 2.5, easing: 'expo.out' },
      ],
    };

    const cleaned = validateCloudTokens(graph, metadata);
    expect(cleaned.title).toBe('{{PRODUCT_1}}');
    expect(cleaned.scenes[0].body).toBe('By');
    expect(cleaned.scenes[1].metricValue).toBe('{{REVENUE_1}}');
  });

  it('returns deterministic 4-scene fallback when offlineMode=true', async () => {
    const res = await choreographVideo({
      anonymizedText: '{{PRODUCT_1}} reached {{REVENUE_1}}.',
      metadata,
      aspectRatio: '9:16',
      offlineMode: true,
    });
    expect(res.inferenceSource).toBe('LOCAL_RULE');
    expect(res.graph.scenes).toHaveLength(4);
    expect(res.graph.aspectRatio).toBe('9:16');
    expect(res.graph.scenes[1].chartData?.length).toBeGreaterThanOrEqual(3);
    expect(res.graph.scenes[2].bullets?.length).toBeGreaterThanOrEqual(1);
    expect(res.graph.scenes[0].caption?.length).toBeGreaterThan(0);
    expect(buildFallbackStoryboard('x', metadata, '16:9').scenes[0].headline).toBe('{{PRODUCT_1}}');
  });

  it('never slices mid-{{TOKEN}} in fallback storyboard summary', () => {
    const longAnon =
      'Project {{PRODUCT_1}} hits {{REVENUE_1}} in {{DATE_1}} with {{METRIC_1}} active teams across {{CLIENT_1}} and {{METRIC_2}} MoM growth.';
    const fb = buildFallbackStoryboard(longAnon, metadata, '16:9');
    expect(fb.scenes[0].body).not.toMatch(/\{\{[^}]*$/);
  });

  it('maps dedicated per-slide title, subtitle, and duration inputs 1:1 without inventing boilerplate', async () => {
    const slides = [
      { title: 'First slide title', subtitle: 'First slide subtitle', durationSec: 2.0 },
      { title: 'Plain stat title', subtitle: 'Second slide subtitle', durationSec: 5.5 },
      { title: '', subtitle: '', durationSec: 4.0 },
      { title: 'Reach out anytime', subtitle: 'Direct team reply', durationSec: 1.5 },
    ] as [
      { title: string; subtitle: string; durationSec: number },
      { title: string; subtitle: string; durationSec: number },
      { title: string; subtitle: string; durationSec: number },
      { title: string; subtitle: string; durationSec: number },
    ];
    const res = await choreographVideo({
      anonymizedText: slides.map((s) => `${s.title}\n${s.subtitle}`).join('\n'),
      anonymizedSlides: slides,
      metadata: [],
      aspectRatio: '16:9',
      offlineMode: true,
    });
    expect(res.graph.scenes[0].headline).toBe('First slide title');
    expect(res.graph.scenes[0].body).toBe('First slide subtitle');
    expect(res.graph.scenes[0].durationSec).toBe(2.0);
    expect(res.graph.scenes[1].headline).toBe('Plain stat title');
    expect(res.graph.scenes[1].body).toBe('Second slide subtitle');
    expect(res.graph.scenes[1].metricValue).toBeUndefined();
    expect(res.graph.scenes[1].durationSec).toBe(5.5);
    expect(res.graph.scenes[2].headline).toBe('');
    expect(res.graph.scenes[2].body).toBe('');
    expect(res.graph.scenes[2].durationSec).toBe(4.0);
    expect(res.graph.scenes[3].headline).toBe('Reach out anytime');
    expect(res.graph.scenes[3].body).toBe('Direct team reply');
    expect(res.graph.scenes[3].ctaLabel).toBeUndefined();
    expect(res.graph.scenes[3].durationSec).toBe(1.5);
  });
});
