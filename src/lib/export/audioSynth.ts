import type { SceneGraph } from '../../types/scene';

const SAMPLE_RATE = 48000;
const CHANNELS = 2;

export async function synthesizeSceneAudio(graph: SceneGraph): Promise<AudioBuffer> {
  const totalDurationSec = graph.scenes.reduce((sum, s) => sum + s.durationSec, 0);
  const frameCount = Math.max(1, Math.ceil(totalDurationSec * SAMPLE_RATE));
  const ctx = new OfflineAudioContext(CHANNELS, frameCount, SAMPLE_RATE);

  // Intro riser: 0..0.6s sine sweep 140Hz -> 420Hz
  {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, 0);
    osc.frequency.exponentialRampToValueAtTime(420, 0.6);
    gain.gain.setValueAtTime(0.0001, 0);
    gain.gain.linearRampToValueAtTime(0.14, 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, 0.6);
    osc.connect(gain).connect(ctx.destination);
    osc.start(0);
    osc.stop(0.62);
  }

  // Scene pulses at each scene boundary
  let cursor = 0;
  for (let i = 0; i < graph.scenes.length; i++) {
    const t = cursor;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.15);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.17);

    // Outro chime at final scene start
    if (i === graph.scenes.length - 1) {
      const triad = [523.25, 659.25, 783.99];
      for (const freq of triad) {
        const chimeOsc = ctx.createOscillator();
        const chimeGain = ctx.createGain();
        chimeOsc.type = 'sine';
        chimeOsc.frequency.setValueAtTime(freq, t);
        chimeGain.gain.setValueAtTime(0.0001, t);
        chimeGain.gain.linearRampToValueAtTime(0.08, t + 0.04);
        chimeGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
        chimeOsc.connect(chimeGain).connect(ctx.destination);
        chimeOsc.start(t);
        chimeOsc.stop(t + 0.52);
      }
    }

    cursor += graph.scenes[i].durationSec;
  }

  return ctx.startRendering();
}
