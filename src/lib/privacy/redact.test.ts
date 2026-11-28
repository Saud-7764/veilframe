import { describe, it, expect, beforeEach } from 'vitest';
import {
  loadVaultEntries,
  rebuildRedactionFromEntries,
  redactLocally,
  rehydrateSceneGraph,
  rehydrateText,
} from './redact';
import type { SceneGraph } from '../../types/scene';

describe('redactLocally & vault', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('masks emails, revenue, metrics, dates, and project names locally', async () => {
    const raw =
      'Project Helios hits $2.4M ARR in Q4 2026 with 18,400 active teams across Acme Corp and 42% MoM growth. Contact founders@helios-internal.io.';
    const res = await redactLocally(raw);

    expect(res.rawSecretBytesUploaded).toBe(0);
    expect(res.anonymizedText).not.toContain('$2.4M');
    expect(res.anonymizedText).not.toContain('Helios');
    expect(res.anonymizedText).not.toContain('18,400');
    expect(res.anonymizedText).not.toContain('Acme Corp');
    expect(res.anonymizedText).not.toContain('founders@helios-internal.io');
    expect(res.entries.length).toBeGreaterThanOrEqual(5);
  });

  it('restores originalValue when entry.enabled is toggled false', async () => {
    const raw = 'Project Helios hits $2.4M ARR.';
    const res = await redactLocally(raw);
    const toggled = res.entries.map((e) =>
      e.originalValue.includes('$2.4M') ? { ...e, enabled: false } : e
    );
    const rebuilt = rebuildRedactionFromEntries(raw, toggled);
    expect(rebuilt.anonymizedText).toContain('$2.4M');
    expect(rebuilt.metadata.some((m) => m.category === 'REVENUE')).toBe(false);
  });

  it('rehydrates $2.4M safely without $-backreference corruption', async () => {
    const res = await redactLocally('Project Helios hits $2.4M ARR.');
    const revEntry = res.entries.find((e) => e.category === 'REVENUE')!;
    const out = rehydrateText(`Revenue: ${revEntry.token}`, res.entries);
    expect(out).toBe(`Revenue: ${revEntry.originalValue}`);

    const graph: SceneGraph = {
      version: 1,
      title: revEntry.token,
      palette: 'obsidian-cyan',
      aspectRatio: '16:9',
      scenes: [
        { id: '1', template: 'hook', kicker: 'K', headline: revEntry.token, body: 'B', caption: `Now at ${revEntry.token}`, durationSec: 2, easing: 'expo.out' },
        { id: '2', template: 'metric', kicker: 'K', headline: 'H', metricValue: revEntry.token, body: 'B', durationSec: 2, easing: 'expo.out' },
        { id: '3', template: 'card', kicker: 'K', headline: 'H', body: 'B', durationSec: 2, easing: 'expo.out' },
        { id: '4', template: 'cta', kicker: 'K', headline: 'H', body: 'B', durationSec: 2, easing: 'expo.out' },
      ],
    };
    const rehydrated = rehydrateSceneGraph(graph, res.entries);
    expect(rehydrated.scenes[0].caption).toBe(`Now at ${revEntry.originalValue}`);
    expect(rehydrated.scenes[1].metricValue).toBe(revEntry.originalValue);
  });

  it('returns [] cleanly on corrupt localStorage JSON', () => {
    localStorage.setItem('veilcut:vault:v1', '{not-valid-json');
    expect(loadVaultEntries()).toEqual([]);
  });
});
