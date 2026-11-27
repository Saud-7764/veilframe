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
    localProgress: 0,
    opacity: 1,
    translateY: 0,
    scale: 1,
    metricProgress: 1,
    accentPulse: 0.4,
  };
}

/**
 * Pure, stateless, order-independent evaluator for any timestamp t.
 * Guarantees t = 0 renders a crisp visible frame (never opacity: 0)
 * and prevents floating-point overlap when scrubbing backward.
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

  const enterDur = Math.min(0.45, active.duration * 0.25);
  const exitDur = Math.min(0.3, active.duration * 0.18);
  const holdEnd = active.duration - exitDur;
  const easeFn = gsap.parseEase(scene.easing) || ((p: number) => p);

  // Scene 0 at t = 0 starts immediately legible (opacity 1, full scale) so idle/restart isn't blank
  if (active.index === 0 && localT === 0) {
    return {
      sceneIndex: 0,
      localProgress: 0,
      opacity: 1,
      translateY: 0,
      scale: 1,
      metricProgress: 1,
      accentPulse: 0.65,
    };
  }

  if (localT < enterDur && enterDur > 0) {
    const p = easeFn(localT / enterDur);
    const minOpacity = active.index === 0 ? 0.35 : 0.15;
    return {
      sceneIndex: active.index,
      localProgress,
      opacity: minOpacity + (1 - minOpacity) * Math.min(1, p),
      translateY: 22 * (1 - p),
      scale: 0.96 + 0.04 * p,
      metricProgress: Math.min(1, p),
      accentPulse: Math.max(0, Math.min(1, p)),
    };
  }

  if (localT > holdEnd && exitDur > 0 && active.index < graph.scenes.length - 1) {
    const exitP = (localT - holdEnd) / exitDur;
    return {
      sceneIndex: active.index,
      localProgress,
      opacity: Math.max(0, 1 - exitP),
      translateY: -14 * exitP,
      scale: 1,
      metricProgress: 1,
      accentPulse: 0.25 * (1 - exitP),
    };
  }

  return {
    sceneIndex: active.index,
    localProgress,
    opacity: 1,
    translateY: 0,
    scale: 1,
    metricProgress: 1,
    accentPulse: 0.3,
  };
}
