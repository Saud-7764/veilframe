import { useEffect, useRef, useState } from 'react';
import { Play, Pause, RotateCcw, Repeat } from 'lucide-react';
import { ASPECT_DIMENSIONS, type SceneGraph } from '../types/scene';
import { renderSceneAtTime } from '../lib/render/canvasRenderer';
import {
  buildTimeline,
  createInitialRenderState,
  getTotalDuration,
} from '../lib/render/timelineEngine';

interface StagePreviewProps {
  graph: SceneGraph;
}

export function StagePreview({ graph }: StagePreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const rafRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [isVisible, setIsVisible] = useState(true);

  const { width, height } = ASPECT_DIMENSIONS[graph.aspectRatio];
  const totalDuration = getTotalDuration(graph);

  // Build deterministic GSAP timeline whenever graph changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const state = createInitialRenderState();
    const draw = () => {
      renderSceneAtTime(ctx, graph, state, width, height);
    };

    const tl = buildTimeline(graph, state, draw);
    tlRef.current = tl;
    const clampedT = Math.min(currentTime, totalDuration);
    tl.seek(clampedT, false);
    draw();

    return () => {
      tl.kill();
      tlRef.current = null;
    };
  }, [graph, width, height, totalDuration]);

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

  // Playback rAF loop
  useEffect(() => {
    if (!isPlaying || !isVisible) {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      return;
    }

    let lastTs = 0;
    const tick = (ts: number) => {
      const tl = tlRef.current;
      if (!tl) return;
      const dt = lastTs ? (ts - lastTs) / 1000 : 0;
      lastTs = ts;

      setCurrentTime((prev) => {
        let next = prev + dt;
        if (next >= totalDuration) {
          if (loop) {
            next = 0;
          } else {
            next = totalDuration;
            setIsPlaying(false);
            setStatusMsg('Playback finished');
          }
        }
        tl.seek(next, false);
        return next;
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying, isVisible, loop, totalDuration]);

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
    setCurrentTime(val);
    tlRef.current?.seek(val, false);
  };

  const handleRestart = () => {
    setCurrentTime(0);
    tlRef.current?.seek(0, false);
    setStatusMsg('Restarted timeline');
  };

  return (
    <div
      ref={containerRef}
      className="stage-container flex flex-col gap-3 rounded-xl border border-slate-300/60 dark:border-slate-800 bg-[var(--vf-surface)] p-4"
    >
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold">Live Canvas Stage ({graph.aspectRatio})</span>
        <span className="font-mono text-[var(--vf-muted)]">
          {currentTime.toFixed(2)}s / {totalDuration.toFixed(2)}s
        </span>
      </div>

      <div className="flex items-center justify-center rounded-lg bg-slate-950 p-2 overflow-hidden">
        <canvas
          id="stage-canvas"
          ref={canvasRef}
          width={width}
          height={height}
          className={
            graph.aspectRatio === '9:16'
              ? 'max-h-[420px] w-auto rounded'
              : 'w-full max-h-[420px] object-contain rounded'
          }
        />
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
          step={0.02}
          value={currentTime}
          onChange={(e) => handleScrub(Number(e.target.value))}
          className="w-full cursor-pointer"
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <div
          ref={toolbarRef}
          role="toolbar"
          {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
          aria-label="Playback controls"
          aria-controls="stage-canvas"
          className="flex items-center gap-2"
        >
          <div role="group" aria-label="Transport" className="flex items-center gap-1.5">
            <button
              type="button"
              aria-pressed={isPlaying}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              title={isPlaying ? 'Pause' : 'Play'}
              onClick={() => {
                setIsPlaying((p) => {
                  const next = !p;
                  setStatusMsg(next ? 'Playing preview' : 'Paused preview');
                  return next;
                });
              }}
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

          <span role="separator" aria-orientation="vertical" className="h-5 w-px bg-slate-300 dark:bg-slate-700" />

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
        </div>

        <p role="status" className="text-[11px] text-[var(--vf-muted)]">
          {statusMsg}
        </p>
      </div>
    </div>
  );
}
