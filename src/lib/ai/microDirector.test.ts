import { describe, it, expect } from 'vitest';
import { applyScenePatch, hasActionablePatch, parseRulePatch, runMicroEdit } from './microDirector';
import type { SceneGraph } from '../../types/scene';

const BASE_GRAPH: SceneGraph = {
  version: 1,
  title: 'Test',
  palette: 'obsidian-cyan',
  aspectRatio: '16:9',
  scenes: [
    { id: '1', template: 'hook', kicker: 'K', headline: 'H1', body: 'B1', durationSec: 3.0, easing: 'expo.out' },
    { id: '2', template: 'metric', kicker: 'K', headline: 'H2', body: 'B2', durationSec: 4.0, easing: 'power3.inOut' },
    { id: '3', template: 'card', kicker: 'K', headline: 'H3', body: 'B3', durationSec: 3.0, easing: 'power2.out' },
    { id: '4', template: 'cta', kicker: 'K', headline: 'H4', body: 'B4', durationSec: 2.5, easing: 'back.out(1.4)' },
  ],
};

describe('microDirector rule parser & patch application', () => {
  it('parses scene duration, quoted headlines without palette false-positives, and flags no-ops', () => {
    const patch = parseRulePatch('Make Scene 2 faster', BASE_GRAPH);
    expect(patch.targetSceneIndex).toBe(1);
    expect(patch.durationSec).toBe(3.0);
    expect(hasActionablePatch(patch)).toBe(true);

    const updated = applyScenePatch(BASE_GRAPH, patch);
    expect(updated.scenes[1].durationSec).toBe(3.0);

    const copyPatch = parseRulePatch("Make Scene 2 headline 'Green Energy'", BASE_GRAPH);
    expect(copyPatch.headline).toBe('Green Energy');
    expect(copyPatch.palette).toBeUndefined();

    const noop = parseRulePatch('Add a 3D dinosaur', BASE_GRAPH);
    expect(hasActionablePatch(noop)).toBe(false);
  });

  it('switches global palette and scene easing offline', async () => {
    const res1 = await runMicroEdit('Switch to emerald dark', BASE_GRAPH);
    expect(res1.changed).toBe(true);
    expect(res1.inferenceSource).toBe('LOCAL_RULE');
    expect(res1.graph.palette).toBe('emerald-dark');

    const res2 = await runMicroEdit('Make Scene 1 bouncy', res1.graph);
    expect(res2.graph.scenes[0].easing).toBe('back.out(1.4)');
  });
});
