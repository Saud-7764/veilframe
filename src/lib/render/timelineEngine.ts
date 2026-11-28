import gsap from 'gsap';
import type { SceneGraph, SceneRenderState } from '../../types/scene';

export interface SceneWindow {
  index: number;
  start: number;
  end: number;
  duration: number;
}

export function getTotalDuration(graph: SceneGraph): number {
  return graph.scenes.reduce((sum, s) => sum + s.durationSec, 0);
}

export function getSceneWindows(graph: SceneGraph): SceneWindow[] {
  let cursor = 0;
  return graph.scenes.map((scene, index) => {
    const start = cursor;
    const end = cursor + scene.durationSec;
    cursor = end;
    return { index, start, end, duration: scene.durationSec };
  });
}

export function createInitialRenderState(): SceneRenderState {
  return {
    sceneIndex: 0,
    globalTime: 0,
    localProgress: 0,
    opacity: 1,
    translateY: 0,
    translateX: 0,
    scale: 1,
    metricProgress: 1,
    accentPulse: 0.45,
    kickerProgress: 1,
    headlineProgress: 1,
    bodyProgress: 1,
    ctaProgress: 1,
    chartProgress: 1,
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function staggerEase(
  localT: number,
  delaySec: number,
  durSec: number,
  easeFn: (p: number) => number
): number {
  if (localT <= delaySec) return 0;
  return clamp01(easeFn(clamp01((localT - delaySec) / Math.max(0.05, durSec))));
}

/**
 * Pure, stateless, order-independent evaluator for any timestamp t.
 * Implements multi-beat staggered choreography (hyperframes-animation pattern)
 * while keeping t = 0 crisp and readable on idle/restart.
 */
export function evaluateRenderState(graph: SceneGraph, timeSec: number): SceneRenderState {
  const total = getTotalDuration(graph);
  const clampedT = Math.max(0, Math.min(total, timeSec));
  const windows = getSceneWindows(graph);

  let active = windows[windows.length - 1];
  for (const w of windows) {
    if (clampedT < w.end || w.index === windows.length - 1) {
      active = w;
      break;
    }
  }

  const scene = graph.scenes[active.index];
  const localT = Math.max(0, Math.min(active.duration, clampedT - active.start));
  const localProgress = active.duration > 0 ? localT / active.duration : 1;

  // Idle / t = 0 frame renders fully composed so initial preview is never blank
  if (active.index === 0 && localT === 0) {
    return {
      ...createInitialRenderState(),
      globalTime: 0,
      accentPulse: 0.65,
    };
  }

  const easeFn = gsap.parseEase(scene.easing) || ((p: number) => p);
  const exitEase = gsap.parseEase('power2.in') || ((p: number) => p);

  const kickerProgress = staggerEase(localT, 0.0, Math.min(0.32, active.duration * 0.2), easeFn);
  const headlineProgress = staggerEase(localT, 0.08, Math.min(0.44, active.duration * 0.28), easeFn);
  const chartProgress = staggerEase(localT, 0.14, Math.min(0.75, active.duration * 0.45), easeFn);
  const bodyProgress = staggerEase(localT, 0.22, Math.min(0.42, active.duration * 0.26), easeFn);
  const ctaProgress = staggerEase(localT, 0.3, Math.min(0.38, active.duration * 0.24), easeFn);

  const enterDur = Math.min(0.42, active.duration * 0.22);
  const exitDur = Math.min(0.32, active.duration * 0.18);
  const holdEnd = active.duration - exitDur;

  if (localT < enterDur && enterDur > 0) {
    const p = clamp01(easeFn(localT / enterDur));
    const minOpacity = active.index === 0 ? 0.45 : 0.2;
    const hookBeat = active.index === 0 ? Math.sin(clamp01(localT / 0.35) * Math.PI) : 0;
    return {
      sceneIndex: active.index,
      globalTime: clampedT,
      localProgress,
      opacity: minOpacity + (1 - minOpacity) * p,
      translateY: 16 * (1 - p),
      translateX: active.index % 2 === 1 ? 24 * (1 - p) : 0,
      scale: 0.97 + 0.03 * p + 0.03 * hookBeat,
      metricProgress: chartProgress,
      accentPulse: clamp01(p + 0.5 * hookBeat),
      kickerProgress,
      headlineProgress,
      bodyProgress,
      ctaProgress,
      chartProgress,
    };
  }

  if (localT > holdEnd && exitDur > 0 && active.index < graph.scenes.length - 1) {
    const exitP = clamp01(exitEase((localT - holdEnd) / exitDur));
    return {
      sceneIndex: active.index,
      globalTime: clampedT,
      localProgress,
      opacity: Math.max(0, 1 - exitP),
      translateY: -12 * exitP,
      translateX: active.index % 2 === 0 ? -28 * exitP : 0,
      scale: 1 + 0.025 * exitP,
      metricProgress: 1,
      accentPulse: 0.25 * (1 - exitP),
      kickerProgress: 1,
      headlineProgress: 1,
      bodyProgress: 1,
      ctaProgress: 1,
      chartProgress: 1,
    };
  }

  // Subtle living pulse synced to beat midpoint
  const beatPulse = 0.25 + 0.15 * Math.sin(localProgress * Math.PI * 2);

  return {
    sceneIndex: active.index,
    globalTime: clampedT,
    localProgress,
    opacity: 1,
    translateY: 0,
    translateX: 0,
    scale: 1,
    metricProgress: chartProgress,
    accentPulse: beatPulse,
    kickerProgress,
    headlineProgress,
    bodyProgress,
    ctaProgress,
    chartProgress,
  };
}
