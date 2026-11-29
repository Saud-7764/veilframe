import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Repeat,
  Volume2,
  VolumeX,
  Captions,
  Mic,
  Sliders,
} from 'lucide-react';
import {
  ASPECT_DIMENSIONS,
  PALETTE_IDS,
  type PaletteId,
  type SceneGraph,
  type SceneNode,
  type TransportState,
} from '../types/scene';
import { PALETTES } from '../lib/render/palettes';
import { clampDuration } from '../lib/ai/microDirector';
import { synthesizeSceneAudio } from '../lib/export/audioSynth';
import { renderSceneAtTime } from '../lib/render/canvasRenderer';
import {
  evaluateRenderState,
  getSceneWindows,
  getTotalDuration,
} from '../lib/render/timelineEngine';

interface StagePreviewProps {
  graph: SceneGraph;
  privacyPreviewMode: 'local' | 'cloud';
  onPrivacyPreviewModeChange: (mode: 'local' | 'cloud') => void;
  hasVaultTokens: boolean;
  onPaletteChange: (palette: PaletteId) => void;
  onToggleCaptions: () => void;
  onUpdateScene: (index: number, patch: Partial<SceneNode>) => void;
}

export function StagePreview({
  graph,
  privacyPreviewMode,
  onPrivacyPreviewModeChange,
  hasVaultTokens,
  onPaletteChange,
  onToggleCaptions,
  onUpdateScene,
}: StagePreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const timeRef = useRef(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const [transportState, setTransportState] = useState<TransportState>('paused');
  const [loop, setLoop] = useState(true);
  const [muted, setMuted] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [showInspector, setShowInspector] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [isVisible, setIsVisible] = useState(true);
  const [audioVersion, setAudioVersion] = useState(0);
  const spokenKeyRef = useRef<string>('');
  const isPlaying = transportState === 'playing';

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

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (!isPlaying || muted || !voiceEnabled) {
      window.speechSynthesis.cancel();
      spokenKeyRef.current = '';
      return;
    }
    const text = graph.scenes[activeSceneIndex]?.caption?.trim() ?? '';
    const nextKey = `${activeSceneIndex}::${text}`;
    if (spokenKeyRef.current === nextKey) return;
    spokenKeyRef.current = nextKey;
    if (!text) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.06;
    window.speechSynthesis.speak(utter);
  }, [isPlaying, muted, voiceEnabled, activeSceneIndex, graph.scenes]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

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
        src.loop = false;
        src.connect(ctx.destination);
        src.start(0, Math.max(0, offsetSec));
        audioSourceRef.current = src;
      } catch {
        // Audio preview is optional
      }
    },
    [muted, stopAudio]
  );

  useEffect(() => {
    let cancelled = false;
    if (typeof OfflineAudioContext !== 'undefined') {
      synthesizeSceneAudio(graph)
        .then((buf) => {
          if (!cancelled) {
            audioBufferRef.current = buf;
            setAudioVersion((v) => v + 1);
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [graph]);

  useEffect(() => {
    const clamped = Math.min(timeRef.current, totalDuration);
    if (clamped !== timeRef.current) {
      timeRef.current = clamped;
      setCurrentTime(clamped);
    }
    drawFrame(clamped);
  }, [drawFrame, totalDuration]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if ('oncontentvisibilityautostatechange' in el) {
      const handler = (e: Event) => {
        const skipped = (e as Event & { skipped?: boolean }).skipped;
        setIsVisible(!skipped);
        if (skipped) setTransportState((t) => (t === 'playing' ? 'paused' : t));
      };
      el.addEventListener('contentvisibilityautostatechange', handler);
      return () => el.removeEventListener('contentvisibilityautostatechange', handler);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setIsVisible(entry.isIntersecting);
          if (!entry.isIntersecting) {
            setTransportState((t) => (t === 'playing' ? 'paused' : t));
          }
        }
      },
      { rootMargin: '150px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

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
          void startAudioFrom(0);
        } else {
          timeRef.current = totalDuration;
          setCurrentTime(totalDuration);
          drawFrame(totalDuration);
          setTransportState('ended');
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
  }, [isPlaying, isVisible, loop, audioVersion, totalDuration, drawFrame, startAudioFrom, stopAudio]);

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
    setTransportState(val >= totalDuration ? 'ended' : 'paused');
    timeRef.current = val;
    setCurrentTime(val);
    drawFrame(val);
  };

  const handleRestart = () => {
    setTransportState('paused');
    timeRef.current = 0;
    setCurrentTime(0);
    drawFrame(0);
    setStatusMsg('Restarted');
  };

  const handleTogglePlay = () => {
    if (transportState !== 'playing' && (transportState === 'ended' || timeRef.current >= totalDuration)) {
      timeRef.current = 0;
      setCurrentTime(0);
      drawFrame(0);
    }
    setTransportState((prev) => {
      const next: TransportState = prev === 'playing' ? 'paused' : 'playing';
      setStatusMsg(next === 'playing' ? 'Playing' : 'Paused');
      return next;
    });
  };

  return (
    <div ref={containerRef} className="stage-container vf-card flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="text-sm font-medium">Stage</span>
          <span className="font-mono text-[12px] text-[var(--vf-muted)]">
            Scene {activeSceneIndex + 1}/4 · {graph.scenes[activeSceneIndex]?.template}
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          {hasVaultTokens && (
            <div
              role="group"
              aria-label="Privacy stage lens"
              className="inline-flex rounded-md border border-[var(--vf-border)] bg-[var(--vf-raised)] p-0.5 text-[11px]"
            >
              <button
                type="button"
                aria-pressed={privacyPreviewMode === 'local'}
                onClick={() => onPrivacyPreviewModeChange('local')}
                className={`rounded px-2 py-0.5 font-medium transition-colors ${
                  privacyPreviewMode === 'local'
                    ? 'bg-[var(--vf-surface)] text-[var(--vf-text)]'
                    : 'text-[var(--vf-muted)] hover:text-[var(--vf-text)]'
                }`}
              >
                Local view
              </button>
              <button
                type="button"
                aria-pressed={privacyPreviewMode === 'cloud'}
                onClick={() => onPrivacyPreviewModeChange('cloud')}
                className={`rounded px-2 py-0.5 font-mono transition-colors ${
                  privacyPreviewMode === 'cloud'
                    ? 'bg-[var(--vf-surface)] text-[var(--vf-accent)]'
                    : 'text-[var(--vf-muted)] hover:text-[var(--vf-text)]'
                }`}
              >
                Cloud view
              </button>
            </div>
          )}
          <span className="font-mono text-[12px] tabular-nums text-[var(--vf-secondary)]">
            {currentTime.toFixed(2)}s / {totalDuration.toFixed(2)}s
          </span>
        </div>
      </div>

      <div className="flex items-center justify-center rounded-[10px] bg-[#090b10] p-2 overflow-hidden">
        <canvas
          id="stage-canvas"
          ref={canvasRef}
          className={
            graph.aspectRatio === '9:16'
              ? 'aspect-[9/16] max-h-[460px] w-auto max-w-full rounded-[6px]'
              : 'aspect-video max-h-[460px] w-auto max-w-full rounded-[6px]'
          }
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" aria-label="Scene timeline">
        {sceneWindows.map((w) => {
          const scene = graph.scenes[w.index];
          const isActive = w.index === activeSceneIndex;
          return (
            <div
              key={scene.id}
              className={`flex flex-col gap-1.5 rounded-lg border px-2.5 py-2 text-xs transition-colors ${
                isActive
                  ? 'border-[var(--vf-accent)] bg-[var(--vf-raised)] text-[var(--vf-text)]'
                  : 'border-[var(--vf-border)] text-[var(--vf-muted)] hover:text-[var(--vf-text)]'
              }`}
            >
              <button
                type="button"
                onClick={() => handleScrub(w.start)}
                className="truncate text-left font-medium hover:underline"
              >
                {w.index + 1}. {scene.template}
              </button>
              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  aria-label={`Decrease slide ${w.index + 1} duration`}
                  disabled={scene.durationSec <= 1.5}
                  onClick={() =>
                    onUpdateScene(w.index, { durationSec: clampDuration(scene.durationSec - 0.5) })
                  }
                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--vf-border)] bg-[var(--vf-surface)] font-mono text-xs disabled:opacity-40"
                >
                  −
                </button>
                <label className="inline-flex items-center gap-0.5 font-mono text-[11px] tabular-nums">
                  <span className="sr-only">Slide {w.index + 1} duration seconds</span>
                  <input
                    type="number"
                    min={1.5}
                    max={8}
                    step={0.5}
                    value={scene.durationSec}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        onUpdateScene(w.index, { durationSec: clampDuration(val) });
                      }
                    }}
                    className="w-11 rounded border border-[var(--vf-border)] bg-[var(--vf-surface)] py-0.5 text-center font-mono text-[11px] text-[var(--vf-text)]"
                  />
                  <span>s</span>
                </label>
                <button
                  type="button"
                  aria-label={`Increase slide ${w.index + 1} duration`}
                  disabled={scene.durationSec >= 8}
                  onClick={() =>
                    onUpdateScene(w.index, { durationSec: clampDuration(scene.durationSec + 0.5) })
                  }
                  className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--vf-border)] bg-[var(--vf-surface)] font-mono text-xs disabled:opacity-40"
                >
                  +
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-3">
        <label htmlFor="timeline-scrub" className="sr-only">
          Timeline scrubber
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

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--vf-border)] pt-3">
        <div className="flex items-center gap-1.5" role="group" aria-label="Theme palette">
          <span className="text-[11px] text-[var(--vf-muted)] mr-1">Theme</span>
          {PALETTE_IDS.map((pid) => {
            const pal = PALETTES[pid];
            const active = graph.palette === pid;
            return (
              <button
                key={pid}
                type="button"
                aria-pressed={active}
                aria-label={pal.label}
                title={pal.label}
                onClick={() => onPaletteChange(pid)}
                className={`inline-flex h-6 items-center gap-1.5 rounded-md border px-2 text-[11px] transition-colors ${
                  active
                    ? 'border-[var(--vf-accent)] bg-[var(--vf-raised)] font-medium text-[var(--vf-text)]'
                    : 'border-[var(--vf-border)] text-[var(--vf-muted)] hover:text-[var(--vf-text)]'
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full border border-white/20"
                  style={{ backgroundColor: pal.accent }}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">{pal.label.split(' ')[0]}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          aria-expanded={showInspector}
          onClick={() => setShowInspector((s) => !s)}
          className="inline-flex h-6 items-center gap-1 rounded-md border border-[var(--vf-border)] bg-[var(--vf-raised)] px-2 text-[11px] text-[var(--vf-secondary)] hover:text-[var(--vf-text)]"
        >
          <Sliders className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
          Edit scene {activeSceneIndex + 1}
        </button>
      </div>

      {showInspector && graph.scenes[activeSceneIndex] && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border border-[var(--vf-border)] bg-[var(--vf-raised)]/40 p-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--vf-muted)]">Headline</span>
            <input
              type="text"
              maxLength={80}
              value={graph.scenes[activeSceneIndex].headline}
              onChange={(e) => onUpdateScene(activeSceneIndex, { headline: e.target.value })}
              className="h-8 rounded border border-[var(--vf-border)] bg-[var(--vf-raised)] px-2.5 text-xs text-[var(--vf-text)]"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--vf-muted)]">
              Duration ({graph.scenes[activeSceneIndex].durationSec.toFixed(1)}s)
            </span>
            <input
              type="range"
              min={1.5}
              max={8}
              step={0.5}
              value={graph.scenes[activeSceneIndex].durationSec}
              onChange={(e) =>
                onUpdateScene(activeSceneIndex, { durationSec: Number(e.target.value) })
              }
              className="h-8 cursor-pointer"
            />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-[11px] text-[var(--vf-muted)]">Subtitle / body</span>
            <input
              type="text"
              maxLength={140}
              value={graph.scenes[activeSceneIndex].body}
              onChange={(e) => onUpdateScene(activeSceneIndex, { body: e.target.value })}
              className="h-8 rounded border border-[var(--vf-border)] bg-[var(--vf-raised)] px-2.5 text-xs text-[var(--vf-text)]"
            />
          </label>
          <label className="flex flex-col gap-1 sm:col-span-2">
            <span className="text-[11px] text-[var(--vf-muted)]">Voiceover &amp; caption line</span>
            <input
              type="text"
              maxLength={160}
              value={graph.scenes[activeSceneIndex].caption ?? ''}
              onChange={(e) => onUpdateScene(activeSceneIndex, { caption: e.target.value })}
              placeholder="Spoken narration and timed caption text"
              className="h-8 rounded border border-[var(--vf-border)] bg-[var(--vf-raised)] px-2.5 text-xs text-[var(--vf-text)]"
            />
          </label>
        </div>
      )}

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
              className="vf-btn-secondary inline-flex h-9 items-center justify-center gap-2 px-3 text-xs"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 text-[var(--vf-secondary)]" strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 text-[var(--vf-secondary)]" strokeWidth={1.5} aria-hidden="true" />
              )}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <button
              type="button"
              aria-label="Restart"
              title="Restart"
              onClick={handleRestart}
              className="vf-btn-secondary inline-flex h-9 w-9 items-center justify-center text-xs"
            >
              <RotateCcw className="h-4 w-4 text-[var(--vf-secondary)]" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>

          <span
            role="separator"
            aria-orientation="vertical"
            className="h-5 w-px bg-[var(--vf-border)]"
          />

          <button
            type="button"
            aria-pressed={loop}
            aria-label="Loop playback"
            title="Loop playback"
            onClick={() => setLoop((l) => !l)}
            className="vf-btn-secondary inline-flex h-9 items-center justify-center gap-1.5 px-3 text-xs"
          >
            <Repeat className="h-4 w-4 text-[var(--vf-secondary)]" strokeWidth={1.5} aria-hidden="true" />
            <span>Loop</span>
          </button>

          <button
            type="button"
            aria-pressed={graph.captionsEnabled !== false}
            aria-label="Toggle captions"
            title="Toggle captions overlay"
            onClick={onToggleCaptions}
            className="vf-btn-secondary inline-flex h-9 items-center justify-center gap-1.5 px-3 text-xs"
          >
            <Captions className="h-4 w-4 text-[var(--vf-secondary)]" strokeWidth={1.5} aria-hidden="true" />
            <span>CC</span>
          </button>

          <button
            type="button"
            aria-pressed={voiceEnabled}
            aria-label="Toggle browser voiceover"
            title="Speak captions during preview"
            onClick={() => setVoiceEnabled((v) => !v)}
            className="vf-btn-secondary inline-flex h-9 items-center justify-center gap-1.5 px-3 text-xs"
          >
            <Mic className="h-4 w-4 text-[var(--vf-secondary)]" strokeWidth={1.5} aria-hidden="true" />
            <span>{voiceEnabled ? 'Voice on' : 'Voice'}</span>
          </button>

          <button
            type="button"
            aria-pressed={muted}
            aria-label="Mute preview audio"
            title={muted ? 'Unmute audio' : 'Mute audio'}
            onClick={() => setMuted((m) => !m)}
            className="vf-btn-secondary inline-flex h-9 items-center justify-center gap-1.5 px-3 text-xs"
          >
            {muted ? (
              <VolumeX className="h-4 w-4 text-[var(--vf-secondary)]" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4 text-[var(--vf-secondary)]" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>{muted ? 'Muted' : 'Audio'}</span>
          </button>
        </div>

        <p role="status" className="text-xs text-[var(--vf-muted)]">
          {statusMsg}
        </p>
      </div>
    </div>
  );
}
