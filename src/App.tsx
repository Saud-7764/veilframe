import { useEffect, useMemo, useRef, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';
import { ExportBar } from './components/ExportBar';
import { MicroDirectorBar } from './components/MicroDirectorBar';
import { PrivacyPanel } from './components/PrivacyPanel';
import { StagePreview } from './components/StagePreview';
import { choreographVideo } from './lib/ai/director';
import { runMicroEdit } from './lib/ai/microDirector';
import { buildHyperframesHtml } from './lib/export/hyperframesHtml';
import { exportSceneGraphToVideo } from './lib/export/mp4Exporter';
import { detectNanoAvailability, isCloudConfigured } from './lib/firebase';
import {
  rebuildRedactionFromEntries,
  redactLocally,
  rehydrateSceneGraph,
  saveVaultEntries,
} from './lib/privacy/redact';
import type {
  AspectRatio,
  InputMode,
  PaletteId,
  PipelinePhase,
  RedactionResult,
  SceneGraph,
  SceneNode,
  SlideDrafts,
  TelemetryEvent,
} from './types/scene';

const INITIAL_GRAPH: SceneGraph = {
  version: 1,
  title: 'VeilCut Preview',
  palette: 'obsidian-cyan',
  aspectRatio: '16:9',
  captionsEnabled: true,
  scenes: [
    {
      id: 'scene-1',
      template: 'hook',
      kicker: 'PRIVATE MOTION STUDIO',
      headline: 'Confidential notes to MP4',
      body: 'Sensitive figures stay on device. Cloud sees only anonymized tokens.',
      caption: 'Turn private launch briefs into studio MP4 without leaking sensitive data.',
      durationSec: 3.0,
      easing: 'expo.out',
    },
    {
      id: 'scene-2',
      template: 'metric',
      kicker: 'PRIVACY BOUNDARY',
      headline: 'Raw secrets uploaded',
      metricValue: '0 KB',
      metricLabel: 'Verified before Cloud call',
      chartData: [18, 35, 56, 80, 100],
      body: 'Indexed semantic placeholders protect revenue, clients, and dates.',
      caption: 'Zero bytes of confidential revenue, client, or person entities leave your browser.',
      durationSec: 3.0,
      easing: 'power3.inOut',
    },
    {
      id: 'scene-3',
      template: 'card',
      kicker: 'OFFLINE DIRECTOR',
      headline: 'Instant timeline edits',
      body: 'Adjust pacing, palette, and copy locally without network round-trips.',
      bullets: [
        'On-device Nano PII vault redacts before network calls',
        'Cloud Gemini choreographs motion, charts, and bullets',
        'Browser rehydrates secrets locally into MP4 and HTML',
      ],
      caption: 'Gemini Nano edits timelines locally at zero inference cost.',
      durationSec: 3.0,
      easing: 'power2.out',
    },
    {
      id: 'scene-4',
      template: 'cta',
      kicker: 'WEBCODECS EXPORT',
      headline: 'Ready to render in browser',
      body: 'Scan your notes, generate four scenes, and export an MP4 locally.',
      ctaLabel: 'Export MP4',
      caption: 'Rehydrate secrets locally and export an H.264 MP4 or standalone HTML.',
      durationSec: 2.5,
      easing: 'back.out(1.4)',
    },
  ],
};

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function App() {
  const [inputMode, setInputMode] = useState<InputMode>('brief');
  const [briefText, setBriefText] = useState('');
  const [slideDrafts, setSlideDrafts] = useState<SlideDrafts>([
    { title: '', subtitle: '', durationSec: 3.0 },
    { title: '', subtitle: '', durationSec: 3.5 },
    { title: '', subtitle: '', durationSec: 3.0 },
    { title: '', subtitle: '', durationSec: 2.5 },
  ]);
  const [privacyPreviewMode, setPrivacyPreviewMode] = useState<'local' | 'cloud'>('local');
  const [redaction, setRedaction] = useState<RedactionResult | null>(null);
  const [cloudGraph, setCloudGraph] = useState<SceneGraph>(INITIAL_GRAPH);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [offlineMode, setOfflineMode] = useState(!isCloudConfigured);
  const [nanoStatus, setNanoStatus] = useState<
    'available' | 'downloadable' | 'downloading' | 'unavailable'
  >('unavailable');

  const [phase, setPhase] = useState<PipelinePhase>('idle');
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState('');
  const [editFeedback, setEditFeedback] = useState('');
  const [errorBanner, setErrorBanner] = useState('');
  const [telemetry, setTelemetry] = useState<TelemetryEvent[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const isRedacting = phase === 'redacting';
  const isGenerating = phase === 'generating';
  const isEditing = phase === 'editing';
  const isExporting = phase === 'exporting';
  const isBusy = phase !== 'idle';
  const rawText = useMemo(
    () =>
      inputMode === 'brief'
        ? briefText
        : slideDrafts.map((s) => `${s.title}\n${s.subtitle}`).join('\n'),
    [inputMode, briefText, slideDrafts]
  );

  useEffect(() => {
    let active = true;
    const syncNano = () => {
      void detectNanoAvailability().then((status) => {
        if (active) setNanoStatus(status);
      });
    };
    syncNano();
    if (nanoStatus !== 'downloadable' && nanoStatus !== 'downloading') {
      return () => {
        active = false;
      };
    }
    const timer = setInterval(syncNano, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [nanoStatus]);

  const anonymizedSlides = useMemo<SlideDrafts | undefined>(() => {
    if (inputMode !== 'slides' || !redaction || redaction.rawText !== rawText) return undefined;
    return slideDrafts.map((s) => ({
      title: rebuildRedactionFromEntries(
        s.title,
        redaction.entries,
        redaction.inferenceSource,
        redaction.latencyMs
      ).anonymizedText,
      subtitle: rebuildRedactionFromEntries(
        s.subtitle,
        redaction.entries,
        redaction.inferenceSource,
        redaction.latencyMs
      ).anonymizedText,
      durationSec: s.durationSec,
    })) as SlideDrafts;
  }, [inputMode, slideDrafts, redaction, rawText]);

  const hasVaultTokens = useMemo(
    () =>
      cloudGraph.scenes.some((s) =>
        /\{\{[A-Z]+_\d+\}\}/.test(
          `${s.headline} ${s.body} ${s.metricValue ?? ''} ${s.ctaLabel ?? ''} ${(s.bullets ?? []).join(' ')}`
        )
      ),
    [cloudGraph]
  );

  const displayGraph = useMemo<SceneGraph>(() => {
    const withAspect = { ...cloudGraph, aspectRatio };
    if (privacyPreviewMode === 'cloud' || !redaction || redaction.rawText !== rawText) {
      return withAspect;
    }
    return rehydrateSceneGraph(withAspect, redaction.entries);
  }, [cloudGraph, aspectRatio, privacyPreviewMode, redaction, rawText]);

  const pushTelemetry = (ev: Omit<TelemetryEvent, 'id' | 'timestamp' | 'rawSecretBytesUploaded'>) => {
    setTelemetry((prev) => [
      {
        ...ev,
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        timestamp: Date.now(),
        rawSecretBytesUploaded: 0,
      },
      ...prev.slice(0, 19),
    ]);
  };

  const handleInputModeChange = (nextMode: InputMode) => {
    if (phase !== 'idle') return;
    setInputMode(nextMode);
    setRedaction(null);
    setPrivacyPreviewMode('local');
  };

  const handleBriefTextChange = (nextText: string) => {
    setBriefText(nextText);
    if (!nextText.trim()) {
      setRedaction(null);
      setCloudGraph(INITIAL_GRAPH);
      setPrivacyPreviewMode('local');
      return;
    }
    if (redaction && redaction.rawText !== nextText) {
      setRedaction(null);
    }
  };

  const applySlideDrafts = (nextSlides: SlideDrafts) => {
    setSlideDrafts(nextSlides);
    const hasAny = nextSlides.some((s) => s.title.trim() || s.subtitle.trim());
    if (!hasAny) {
      setRedaction(null);
      setCloudGraph(INITIAL_GRAPH);
      setPrivacyPreviewMode('local');
      return;
    }
    const nextRaw = nextSlides.map((s) => `${s.title}\n${s.subtitle}`).join('\n');
    if (redaction && redaction.rawText !== nextRaw) {
      setRedaction(null);
    }
  };

  const handleSlideFieldChange = (
    index: 0 | 1 | 2 | 3,
    field: 'title' | 'subtitle',
    value: string
  ) => {
    const nextSlides = slideDrafts.map((s, i) =>
      i === index ? { ...s, [field]: value } : s
    ) as SlideDrafts;
    applySlideDrafts(nextSlides);
  };

  const handleSlideDurationChange = (index: 0 | 1 | 2 | 3, durationSec: number) => {
    setSlideDrafts(
      (prev) =>
        prev.map((s, i) => (i === index ? { ...s, durationSec } : s)) as SlideDrafts
    );
    setCloudGraph((prev) => ({
      ...prev,
      scenes: prev.scenes.map((scene, i) =>
        i === index ? { ...scene, durationSec } : scene
      ) as SceneGraph['scenes'],
    }));
  };

  const handleRedact = async () => {
    if (phase !== 'idle') return;
    setPhase('redacting');
    setErrorBanner('');
    try {
      const [res, latestNano] = await Promise.all([
        redactLocally(rawText),
        detectNanoAvailability(),
      ]);
      setNanoStatus(latestNano);
      setRedaction(res);
      pushTelemetry({
        step: 'redact',
        inferenceSource: res.inferenceSource,
        latencyMs: res.latencyMs,
        detail: `${res.metadata.length} masked`,
      });
    } catch (err) {
      setErrorBanner(`Redaction failed: ${(err as Error).message}`);
    } finally {
      setPhase('idle');
    }
  };

  const handleToggleEntry = (id: string) => {
    if (phase !== 'idle' || !redaction || redaction.rawText !== rawText) return;
    const nextEntries = redaction.entries.map((e) =>
      e.id === id ? { ...e, enabled: !e.enabled } : e
    );
    saveVaultEntries(nextEntries);
    setRedaction(
      rebuildRedactionFromEntries(
        rawText,
        nextEntries,
        redaction.inferenceSource,
        redaction.latencyMs
      )
    );
  };

  const handleGenerate = async () => {
    if (phase !== 'idle' || !redaction || redaction.rawText !== rawText) return;
    setPhase('generating');
    setErrorBanner('');
    try {
      const res = await choreographVideo({
        anonymizedText: redaction.anonymizedText,
        anonymizedSlides: inputMode === 'slides' ? anonymizedSlides : undefined,
        metadata: redaction.metadata,
        aspectRatio,
        offlineMode,
      });
      setCloudGraph(res.graph);
      setPrivacyPreviewMode('local');
      pushTelemetry({
        step: 'choreograph',
        inferenceSource: res.inferenceSource,
        latencyMs: res.latencyMs,
        detail: res.cached ? 'Cached layout' : '4 scenes built',
      });
    } catch (err) {
      setErrorBanner(`Storyboard generation failed: ${(err as Error).message}`);
    } finally {
      setPhase('idle');
    }
  };

  const handleMicroEdit = async (instruction: string) => {
    if (phase !== 'idle') return;
    setPhase('editing');
    setEditFeedback('');
    setErrorBanner('');
    try {
      const res = await runMicroEdit(instruction, cloudGraph);
      if (!res.changed) {
        setEditFeedback(
          'No matching edit found — try duration, palette, easing, or headline'
        );
        return;
      }
      setCloudGraph(res.graph);
      pushTelemetry({
        step: 'micro-edit',
        inferenceSource: res.inferenceSource,
        latencyMs: res.latencyMs,
        detail: instruction,
      });
    } catch (err) {
      setErrorBanner(`Scene edit failed: ${(err as Error).message}`);
    } finally {
      setPhase('idle');
    }
  };

  const handlePaletteChange = (palette: PaletteId) => {
    setCloudGraph((prev) => ({ ...prev, palette }));
  };

  const handleToggleCaptions = () => {
    setCloudGraph((prev) => ({
      ...prev,
      captionsEnabled: prev.captionsEnabled === false,
    }));
  };

  const handleUpdateScene = (index: number, patch: Partial<SceneNode>) => {
    setCloudGraph((prev) => ({
      ...prev,
      scenes: prev.scenes.map((scene, i) =>
        i === index ? { ...scene, ...patch } : scene
      ) as SceneGraph['scenes'],
    }));
    if (patch.durationSec !== undefined) {
      const nextDur = patch.durationSec;
      setSlideDrafts(
        (prev) =>
          prev.map((s, i) => (i === index ? { ...s, durationSec: nextDur } : s)) as SlideDrafts
      );
    }
  };

  const handleExportMp4 = async () => {
    if (phase !== 'idle') return;
    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('exporting');
    setExportProgress(0);
    setExportStatus('Rendering frames');
    setErrorBanner('');

    try {
      const res = await exportSceneGraphToVideo({
        graph: displayGraph,
        onProgress: setExportProgress,
        signal: controller.signal,
      });
      downloadBlob(res.blob, `veilcut-export.${res.ext}`);
      setExportStatus(
        `Exported ${res.ext.toUpperCase()} (${(res.blob.size / 1024).toFixed(0)} KB)`
      );
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setExportStatus('Export cancelled');
      } else {
        setExportStatus(`Export failed: ${(err as Error).message}`);
      }
    } finally {
      abortRef.current = null;
      setPhase('idle');
    }
  };

  const handleExportHtml = () => {
    const html = buildHyperframesHtml(displayGraph);
    downloadBlob(new Blob([html], { type: 'text/html' }), 'veilcut-composition.html');
    setExportStatus('Exported standalone HTML');
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="h-14 border-b border-[var(--vf-border)] bg-[var(--vf-surface)] px-6 flex items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-base font-semibold tracking-tight">VeilCut</h1>
          <span className="hidden sm:inline text-xs text-[var(--vf-muted)]">
            Zero-leak motion studio
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="hidden md:inline-flex items-center gap-1.5 font-mono text-[12px] text-[var(--vf-muted)]">
            <span
              className={`h-2 w-2 rounded-full ${
                isCloudConfigured && !offlineMode
                  ? 'bg-[#4cc38a]'
                  : 'bg-[var(--vf-muted)]'
              }`}
              aria-hidden="true"
            />
            {isCloudConfigured
              ? offlineMode
                ? 'Offline'
                : 'Firebase AI'
              : 'Local only'}
          </span>

          <button
            type="button"
            aria-pressed={offlineMode}
            disabled={isBusy}
            onClick={() => setOfflineMode((o) => !o)}
            className="vf-btn-secondary inline-flex h-8 items-center gap-1.5 px-3 text-xs disabled:opacity-50"
          >
            {offlineMode ? (
              <WifiOff className="h-4 w-4 text-[var(--vf-secondary)]" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Wifi className="h-4 w-4 text-[var(--vf-secondary)]" strokeWidth={1.5} aria-hidden="true" />
            )}
            {offlineMode ? 'Offline mode' : 'Online'}
          </button>
        </div>
      </header>

      {errorBanner && (
        <div
          role="alert"
          className="mx-auto mt-4 w-full max-w-[1440px] px-6 text-xs text-[#dc2626] dark:text-[#e5484d]"
        >
          <div className="rounded-lg border border-current/25 bg-current/5 px-3 py-2">
            {errorBanner}
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-[1440px] flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 p-6">
        <div className="order-2 lg:order-1 lg:col-span-5 flex flex-col gap-5">
          <PrivacyPanel
            inputMode={inputMode}
            onInputModeChange={handleInputModeChange}
            briefText={briefText}
            onBriefTextChange={handleBriefTextChange}
            slideDrafts={slideDrafts}
            onSlideFieldChange={handleSlideFieldChange}
            onSlideDurationChange={handleSlideDurationChange}
            onReplaceSlides={applySlideDrafts}
            redaction={redaction}
            anonymizedSlides={anonymizedSlides}
            nanoStatus={nanoStatus}
            isRedacting={isRedacting}
            isGenerating={isGenerating}
            isBusy={isBusy}
            onRedact={handleRedact}
            onToggleEntry={handleToggleEntry}
            onGenerate={handleGenerate}
          />
          <MicroDirectorBar
            isEditing={isEditing}
            isBusy={isBusy}
            editFeedback={editFeedback}
            onApplyEdit={handleMicroEdit}
            telemetry={telemetry}
          />
        </div>

        <div className="order-1 lg:order-2 lg:col-span-7 flex flex-col gap-5">
          <StagePreview
            graph={displayGraph}
            privacyPreviewMode={privacyPreviewMode}
            onPrivacyPreviewModeChange={setPrivacyPreviewMode}
            hasVaultTokens={hasVaultTokens}
            onPaletteChange={handlePaletteChange}
            onToggleCaptions={handleToggleCaptions}
            onUpdateScene={handleUpdateScene}
          />
          <ExportBar
            aspectRatio={aspectRatio}
            onAspectRatioChange={setAspectRatio}
            isExporting={isExporting}
            isBusy={isBusy}
            exportProgress={exportProgress}
            exportStatus={exportStatus}
            onExportMp4={handleExportMp4}
            onCancelExport={() => abortRef.current?.abort()}
            onExportHtml={handleExportHtml}
          />
        </div>
      </main>
    </div>
  );
}
export default App;
