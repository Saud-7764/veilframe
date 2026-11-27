import { describe, it, expect, vi, afterEach } from 'vitest';
import { synthesizeSceneAudio } from './audioSynth';
import type { SceneGraph } from '../../types/scene';

const GRAPH: SceneGraph = {
  version: 1,
  title: 'Audio Test',
  palette: 'obsidian-cyan',
  aspectRatio: '16:9',
  scenes: [
    { id: '1', template: 'hook', kicker: 'K', headline: 'H1', body: 'B1', durationSec: 2.0, easing: 'expo.out' },
    { id: '2', template: 'metric', kicker: 'K', headline: 'H2', body: 'B2', durationSec: 2.0, easing: 'expo.out' },
    { id: '3', template: 'card', kicker: 'K', headline: 'H3', body: 'B3', durationSec: 2.0, easing: 'expo.out' },
    { id: '4', template: 'cta', kicker: 'K', headline: 'H4', body: 'B4', durationSec: 2.0, easing: 'expo.out' },
  ],
};

describe('audioSynth', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('allocates OfflineAudioContext matching totalDurationSec * 48000', async () => {
    let capturedFrames = 0;
    let capturedRate = 0;

    class MockOfflineAudioContext {
      destination = {};
      constructor(_ch: number, length: number, sampleRate: number) {
        capturedFrames = length;
        capturedRate = sampleRate;
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
          connect: vi.fn().mockReturnValue({ connect: vi.fn() }),
          start: vi.fn(),
          stop: vi.fn(),
        };
      }
      createGain() {
        return {
          gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
          connect: vi.fn(),
        };
      }
      startRendering() {
        return Promise.resolve({ duration: capturedFrames / capturedRate } as AudioBuffer);
      }
    }

    vi.stubGlobal('OfflineAudioContext', MockOfflineAudioContext);
    const buf = await synthesizeSceneAudio(GRAPH);
    expect(capturedRate).toBe(48000);
    expect(capturedFrames).toBe(8 * 48000);
    expect(buf.duration).toBe(8);
  });
});
