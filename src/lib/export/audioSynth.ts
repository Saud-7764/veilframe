import type { SceneGraph } from '../../types/scene';

const SAMPLE_RATE = 48000;
const CHANNELS = 2;

export async function synthesizeSceneAudio(graph: SceneGraph): Promise<AudioBuffer> {
  const totalDurationSec = graph.scenes.reduce((sum, s) => sum + s.durationSec, 0);
  const frameCount = Math.max(1, Math.ceil(totalDurationSec * SAMPLE_RATE));
  const ctx = new OfflineAudioContext(CHANNELS, frameCount, SAMPLE_RATE);

  // Subtle warm studio pad (guard createBiquadFilter for lightweight unit test mocks)
  let padDest: AudioNode = ctx.destination;
  if (typeof ctx.createBiquadFilter === 'function') {
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(620, 0);
    padFilter.connect(ctx.destination);
    padDest = padFilter;
  }

  const chordProgression = [
    [130.81, 196.0, 246.94],
    [146.83, 220.0, 261.63],
    [164.81, 246.94, 293.66],
    [130.81, 196.0, 261.63],
  ];

  // Intro soft swell: 0..0.55s
  {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130.81, 0);
    osc.frequency.exponentialRampToValueAtTime(261.63, 0.55);
    gain.gain.setValueAtTime(0.0001, 0);
    gain.gain.linearRampToValueAtTime(0.08, 0.3);
    gain.gain.exponentialRampToValueAtTime(0.0001, 0.55);
    osc.connect(gain).connect(ctx.destination);
    osc.start(0);
    osc.stop(0.58);
  }

  let cursor = 0;
  for (let i = 0; i < graph.scenes.length; i++) {
    const dur = Math.max(0.4, graph.scenes[i].durationSec);
    const t = cursor;
    const notes = chordProgression[i % chordProgression.length];

    for (const freq of notes) {
      const padOsc = ctx.createOscillator();
      const padGain = ctx.createGain();
      padOsc.type = 'sine';
      padOsc.frequency.setValueAtTime(freq, t);
      padGain.gain.setValueAtTime(0.0001, t);
      padGain.gain.linearRampToValueAtTime(0.022, t + Math.min(0.4, dur * 0.25));
      padGain.gain.linearRampToValueAtTime(0.018, t + Math.max(0.2, dur - 0.25));
      padGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      padOsc.connect(padGain).connect(padDest);
      padOsc.start(t);
      padOsc.stop(t + dur + 0.02);
    }

    // Tactile scene marker pulse
    const pulseOsc = ctx.createOscillator();
    const pulseGain = ctx.createGain();
    pulseOsc.type = 'sine';
    pulseOsc.frequency.setValueAtTime(293.66, t);
    pulseOsc.frequency.exponentialRampToValueAtTime(146.83, t + 0.14);
    pulseGain.gain.setValueAtTime(0.0001, t);
    pulseGain.gain.linearRampToValueAtTime(0.075, t + 0.015);
    pulseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    pulseOsc.connect(pulseGain).connect(ctx.destination);
    pulseOsc.start(t);
    pulseOsc.stop(t + 0.17);

    // Resolving harmonic chime on closing CTA scene
    if (i === graph.scenes.length - 1) {
      const triad = [523.25, 659.25, 783.99];
      for (const freq of triad) {
        const chimeOsc = ctx.createOscillator();
        const chimeGain = ctx.createGain();
        chimeOsc.type = 'sine';
        chimeOsc.frequency.setValueAtTime(freq, t);
        chimeGain.gain.setValueAtTime(0.0001, t);
        chimeGain.gain.linearRampToValueAtTime(0.055, t + 0.04);
        chimeGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
        chimeOsc.connect(chimeGain).connect(ctx.destination);
        chimeOsc.start(t);
        chimeOsc.stop(t + 0.57);
      }
    }

    cursor += graph.scenes[i].durationSec;
  }

  return ctx.startRendering();
}
