import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, Repeat, Volume2, VolumeX } from 'lucide-react';
import { ASPECT_DIMENSIONS, type SceneGraph } from '../types/scene';
import { synthesizeSceneAudio } from '../lib/export/audioSynth';
import { renderSceneAtTime } from '../lib/render/canvasRenderer';
import {
  evaluateRenderState,
  getSceneWindows,
  getTotalDuration,
} from '../lib/render/timelineEngine';

interface StagePreviewProps {
  graph: SceneGraph;
}

export function StagePreview({ graph }: StagePreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const timeRef = useRef(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [isVisible, setIsVisible] = useState(true);

  const { width, height } = ASPECT_DIMENSIONS[graph.aspectRatio];
  const totalDuration = getTotalDuration(graph);
  const sceneWindows = useMemo(() => getSceneWindows(graph), [graph]);

  const activeSceneIndex = useMemo(() => {
    for (const w of sceneWindows) {
      if (currentTime < w.end || w.index === sceneWindows.length - 1) {
        return w.index;
      }
    }
    return 0;
  }, [sceneWindows, currentTime]);

  const drawFrame = useCallback(
    (t: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const state = evaluateRenderState(graph, t);
      renderSceneAtTime(ctx, graph, state, width, height);
    },
    [graph, width, height]
  );

  const stopAudio = useCallback(() => {
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.stop();
        audioSourceRef.current.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      audioSourceRef.current = null;
    }
  }, []);

  const startAudioFrom = useCallback(
    async (offsetSec: number) => {
      stopAudio();
      if (muted || typeof AudioContext === 'undefined') return;
      try {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioContext();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        const buf = audioBufferRef.current;
        if (!buf || offsetSec >= buf.duration) return;

        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = loop;
        src.connect(ctx.destination);
        src.start(0, Math.max(0, offsetSec));
        audioSourceRef.current = src;
      } catch {
        // Audio preview is optional enhancement
      }
    },
    [muted, loop, stopAudio]
  );

  // Pre-render synth audio buffer when graph changes
  useEffect(() => {
    let cancelled = false;
    if (typeof OfflineAudioContext !== 'undefined') {
      synthesizeSceneAudio(graph)
        .then((buf) => {
          if (!cancelled) audioBufferRef.current = buf;
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [graph]);

  // Redraw and clamp currentTime whenever graph or duration changes
  useEffect(() => {
    const clamped = Math.min(timeRef.current, totalDuration);
    if (clamped !== timeRef.current) {
      timeRef.current = clamped;
      setCurrentTime(clamped);
    }
    drawFrame(clamped);
  }, [drawFrame, totalDuration]);

  // Efficient background processing: pause animation when off-screen
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if ('oncontentvisibilityautostatechange' in el) {
      const handler = (e: Event) => {
        const skipped = (e as Event & { skipped?: boolean }).skipped;
        setIsVisible(!skipped);
        if (skipped) setIsPlaying(false);
      };
      el.addEventListener('contentvisibilityautostatechange', handler);
      return () => el.removeEventListener('contentvisibilityautostatechange', handler);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setIsVisible(entry.isIntersecting);
          if (!entry.isIntersecting) setIsPlaying(false);
        }
      },
      { rootMargin: '150px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Playback rAF loop (zero side effects inside React state updaters)
  useEffect(() => {
    if (!isPlaying || !isVisible) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopAudio();
      return;
    }

    void startAudioFrom(timeRef.current);
    let lastTs = 0;

    const tick = (ts: number) => {
      const dt = lastTs ? (ts - lastTs) / 1000 : 0;
      lastTs = ts;

      let next = timeRef.current + dt;
      if (next >= totalDuration) {
        if (loop) {
          next = 0;
        } else {
          timeRef.current = totalDuration;
          setCurrentTime(totalDuration);
          drawFrame(totalDuration);
          setIsPlaying(false);
          setStatusMsg('Playback finished');
          return;
        }
      }

      timeRef.current = next;
      setCurrentTime(next);
      drawFrame(next);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      stopAudio();
    };
  }, [isPlaying, isVisible, loop, totalDuration, drawFrame, startAudioFrom, stopAudio]);

  // Roving tabindex fallback when native focusgroup is unsupported
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar || 'focusGroup' in HTMLElement.prototype) return;

    const items = Array.from(bar.querySelectorAll<HTMLButtonElement>('button'));
    items.forEach((b, i) => (b.tabIndex = i === 0 ? 0 : -1));

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLButtonElement;
      if (items.includes(target)) {
        items.forEach((b) => (b.tabIndex = b === target ? 0 : -1));
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const idx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (idx === -1) return;
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % items.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + items.length) % items.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = items.length - 1;
      if (nextIdx !== -1) {
        e.preventDefault();
        items[nextIdx].focus();
      }
    };

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const handleScrub = (val: number) => {
    setIsPlaying(false);
    timeRef.current = val;
    setCurrentTime(val);
    drawFrame(val);
  };

  const handleRestart = () => {
    setIsPlaying(false);
    timeRef.current = 0;
    setCurrentTime(0);
    drawFrame(0);
    setStatusMsg('Restarted timeline');
  };

  const handleTogglePlay = () => {
    if (!isPlaying && timeRef.current >= totalDuration) {
      timeRef.current = 0;
      setCurrentTime(0);
      drawFrame(0);
    }
    setIsPlaying((p) => {
      const next = !p;
      setStatusMsg(next ? 'Playing preview' : 'Paused preview');
      return next;
    });
  };

  return (
    <div
      ref={containerRef}
      className="stage-container flex flex-col gap-3 rounded-xl border border-slate-300/70 dark:border-slate-800 bg-[var(--vf-surface)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold">Live Canvas Stage ({graph.aspectRatio})</span>
          <span className="rounded bg-sky-500/15 text-sky-800 dark:text-cyan-300 px-2 py-0.5 font-mono text-[11px]">
            Scene {activeSceneIndex + 1}/4 · {graph.scenes[activeSceneIndex]?.template}
          </span>
        </div>
        <span className="font-mono text-[var(--vf-muted)]">
          {currentTime.toFixed(2)}s / {totalDuration.toFixed(2)}s
        </span>
      </div>

      <div className="flex items-center justify-center rounded-lg bg-slate-950 p-2 overflow-hidden">
        <canvas
          id="stage-canvas"
          ref={canvasRef}
          className={
            graph.aspectRatio === '9:16'
              ? 'aspect-[9/16] max-h-[420px] w-auto max-w-full rounded'
              : 'aspect-video max-h-[420px] w-auto max-w-full rounded'
          }
        />
      </div>

      {/* Scene jump strip */}
      <div className="grid grid-cols-4 gap-1.5" aria-label="Scene timeline">
        {sceneWindows.map((w) => {
          const scene = graph.scenes[w.index];
          const isActive = w.index === activeSceneIndex;
          return (
            <button
              key={scene.id}
              type="button"
              onClick={() => handleScrub(w.start)}
              className={`flex flex-col items-start rounded-md border px-2 py-1 text-left text-[11px] transition ${
                isActive
                  ? 'border-sky-600 dark:border-cyan-400 bg-sky-500/10 font-semibold'
                  : 'border-slate-300 dark:border-slate-800 text-[var(--vf-muted)] hover:border-sky-500'
              }`}
            >
              <span className="truncate w-full">
                S{w.index + 1}: {scene.template}
              </span>
              <span className="font-mono text-[10px] opacity-80">{scene.durationSec}s</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-3">
        <label htmlFor="timeline-scrub" className="sr-only">
          Timeline Scrubber
        </label>
        <input
          id="timeline-scrub"
          type="range"
          min={0}
          max={totalDuration}
          step="any"
          value={currentTime}
          onChange={(e) => handleScrub(Number(e.target.value))}
          className="w-full cursor-pointer"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          ref={toolbarRef}
          role="toolbar"
          {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
          aria-label="Playback controls"
          aria-controls="stage-canvas"
          className="flex flex-wrap items-center gap-2"
        >
          <div role="group" aria-label="Transport" className="flex items-center gap-1.5">
            <button
              type="button"
              aria-pressed={isPlaying}
              aria-label="Play"
              title={isPlaying ? 'Pause' : 'Play'}
              onClick={handleTogglePlay}
              className="inline-flex min-h-8 min-w-8 items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium"
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <button
              type="button"
              aria-label="Restart"
              title="Restart"
              onClick={handleRestart}
              className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <span
            role="separator"
            aria-orientation="vertical"
            className="h-5 w-px bg-slate-300 dark:bg-slate-700"
          />

          <button
            type="button"
            aria-pressed={loop}
            aria-label="Loop playback"
            title="Loop playback"
            onClick={() => setLoop((l) => !l)}
            className="inline-flex min-h-8 min-w-8 items-center justify-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs"
          >
            <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Loop</span>
          </button>

          <button
            type="button"
            aria-pressed={muted}
            aria-label="Mute preview audio"
            title={muted ? 'Unmute audio' : 'Mute audio'}
            onClick={() => setMuted((m) => !m)}
            className="inline-flex min-h-8 min-w-8 items-center justify-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{muted ? 'Muted' : 'Audio'}</span>
          </button>
        </div>

        <p role="status" className="text-[11px] text-[var(--vf-muted)]">
          {statusMsg}
        </p>
      </div>
    </div>
  );
}
