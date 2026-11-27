import gsap from 'gsap';
import type { SceneGraph, SceneRenderState } from '../../types/scene';

export function getTotalDuration(graph: SceneGraph): number {
  return graph.scenes.reduce((sum, s) => sum + s.durationSec, 0);
}

export function createInitialRenderState(): SceneRenderState {
  return {
    sceneIndex: 0,
    localProgress: 0,
    opacity: 1,
    translateY: 0,
    scale: 1,
    metricProgress: 1,
    accentPulse: 0,
  };
}

export function buildTimeline(
  graph: SceneGraph,
  state: SceneRenderState,
  onUpdate?: () => void
): gsap.core.Timeline {
  const tl = gsap.timeline({
    paused: true,
    onUpdate,
  });

  let offset = 0;
  graph.scenes.forEach((scene, idx) => {
    const dur = scene.durationSec;
    const enterDur = Math.min(0.55, dur * 0.3);
    const exitDur = Math.min(0.35, dur * 0.2);
    const holdDur = Math.max(0.1, dur - enterDur - exitDur);

    tl.set(
      state,
      {
        sceneIndex: idx,
        localProgress: 0,
        opacity: 0,
        translateY: 28,
        scale: 0.96,
        metricProgress: 0,
        accentPulse: 0,
      },
      offset
    );

    tl.to(
      state,
      {
        opacity: 1,
        translateY: 0,
        scale: 1,
        metricProgress: 1,
        accentPulse: 1,
        localProgress: enterDur / dur,
        duration: enterDur,
        ease: scene.easing,
      },
      offset
    );

    tl.to(
      state,
      {
        localProgress: (enterDur + holdDur) / dur,
        accentPulse: 0.25,
        duration: holdDur,
        ease: 'none',
      },
      offset + enterDur
    );

    tl.to(
      state,
      {
        opacity: idx === graph.scenes.length - 1 ? 1 : 0,
        translateY: idx === graph.scenes.length - 1 ? 0 : -16,
        localProgress: 1,
        duration: exitDur,
        ease: 'power2.in',
      },
      offset + enterDur + holdDur
    );

    offset += dur;
  });

  return tl;
}
