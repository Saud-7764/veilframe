import { useEffect, useMemo, useRef, useState } from 'react';
import { Shield, Wifi, WifiOff } from 'lucide-react';
import { ExportBar } from './components/ExportBar';
import { MicroDirectorBar } from './components/MicroDirectorBar';
import { PrivacyPanel, SAMPLE_CONFIDENTIAL_MEMO } from './components/PrivacyPanel';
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
  RedactionResult,
  SceneGraph,
  TelemetryEvent,
} from './types/scene';

const INITIAL_GRAPH: SceneGraph = {
  version: 1,
  title: 'VeilFrame Preview',
  palette: 'obsidian-cyan',
  aspectRatio: '16:9',
  scenes: [
    {
      id: 'scene-1',
      template: 'hook',
      kicker: 'ZERO-LEAK MOTION STUDIO',
      headline: 'Private Notes -> 60fps MP4',
      body: 'Secrets stay in Chrome via Gemini Nano. Cloud only designs anonymized layouts.',
      durationSec: 3.0,
      easing: 'expo.out',
    },
    {
      id: 'scene-2',
      template: 'metric',
      kicker: 'PRIVACY GUARANTEE',
      headline: 'Raw Secrets Uploaded',
      metricValue: '0 KB',
      metricLabel: 'Verified before Cloud call',
      body: 'Indexed semantic tokens protect revenue, clients, and unreleased names.',
      durationSec: 3.0,
      easing: 'power3.inOut',
    },
    {
      id: 'scene-3',
      template: 'card',
      kicker: 'HYBRID EXECUTION',
      headline: 'Offline Micro-Director',
      body: 'Edit pacing, palettes, and copy locally with zero network round-trips.',
      durationSec: 3.0,
      easing: 'power2.out',
    },
    {
      id: 'scene-4',
      template: 'cta',
      kicker: 'BROWSER WEBCODECS',
      headline: 'Export Ready in Seconds',
      body: 'Scan your notes on the left, generate scenes, then export MP4.',
      ctaLabel: 'Export MP4 Locally',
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
  const [rawText, setRawText] = useState(SAMPLE_CONFIDENTIAL_MEMO);
  const [redaction, setRedaction] = useState<RedactionResult | null>(null);
  const [cloudGraph, setCloudGraph] = useState<SceneGraph>(INITIAL_GRAPH);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [offlineMode, setOfflineMode] = useState(!isCloudConfigured);
  const [nanoStatus, setNanoStatus] = useState<
    'available' | 'downloadable' | 'downloading' | 'unavailable'
  >('unavailable');

  const [isRedacting, setIsRedacting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState('');
  const [editFeedback, setEditFeedback] = useState('');
  const [errorBanner, setErrorBanner] = useState('');
  const [telemetry, setTelemetry] = useState<TelemetryEvent[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const isBusy = isRedacting || isGenerating || isEditing || isExporting;

  useEffect(() => {
    detectNanoAvailability().then(setNanoStatus);
  }, []);

  const displayGraph = useMemo<SceneGraph>(() => {
    const withAspect = { ...cloudGraph, aspectRatio };
    if (!redaction || redaction.rawText !== rawText) return withAspect;
    return rehydrateSceneGraph(withAspect, redaction.entries);
  }, [cloudGraph, aspectRatio, redaction, rawText]);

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

  const handleRawTextChange = (nextText: string) => {
    setRawText(nextText);
    if (redaction && redaction.rawText !== nextText) {
      setRedaction(null);
    }
  };

  const handleRedact = async () => {
    setIsRedacting(true);
    setErrorBanner('');
    try {
      const res = await redactLocally(rawText);
      setRedaction(res);
      pushTelemetry({
        step: 'redact',
        inferenceSource: res.inferenceSource,
        latencyMs: res.latencyMs,
        detail: `Masked ${res.metadata.length} secrets`,
      });
    } catch (err) {
      setErrorBanner(`Redaction failed: ${(err as Error).message}`);
    } finally {
      setIsRedacting(false);
    }
  };

  const handleToggleEntry = (id: string) => {
    if (!redaction || redaction.rawText !== rawText) return;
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
    if (!redaction || redaction.rawText !== rawText) return;
    setIsGenerating(true);
    setErrorBanner('');
    try {
      const res = await choreographVideo({
        anonymizedText: redaction.anonymizedText,
        metadata: redaction.metadata,
        aspectRatio,
        offlineMode,
      });
      setCloudGraph(res.graph);
      pushTelemetry({
        step: 'choreograph',
        inferenceSource: res.inferenceSource,
        latencyMs: res.latencyMs,
        detail: res.cached ? 'Cached anonymized storyboard' : 'Generated 4-scene layout',
      });
    } catch (err) {
      setErrorBanner(`Storyboard generation failed: ${(err as Error).message}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleMicroEdit = async (instruction: string) => {
    setIsEditing(true);
    setEditFeedback('');
    setErrorBanner('');
    try {
      const res = await runMicroEdit(instruction, cloudGraph);
      if (!res.changed) {
        setEditFeedback(
          'No matching edit found — try duration ("Scene 2 faster"), palette ("emerald dark"), easing ("bouncy"), or headline ("Scene 1 headline \\"Title\\"").'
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
      setErrorBanner(`Micro-edit failed: ${(err as Error).message}`);
    } finally {
      setIsEditing(false);
    }
  };

  const handleExportMp4 = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setIsExporting(true);
    setExportProgress(0);
    setExportStatus('Rendering deterministic frames...');
    setErrorBanner('');

    try {
      const res = await exportSceneGraphToVideo({
        graph: displayGraph,
        onProgress: setExportProgress,
        signal: controller.signal,
      });
      downloadBlob(res.blob, `veilframe-export.${res.ext}`);
      setExportStatus(
        `Exported ${res.ext.toUpperCase()} (${(res.blob.size / 1024).toFixed(0)} KB)`
      );
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setExportStatus('Export cancelled.');
      } else {
        setExportStatus(`Export failed: ${(err as Error).message}`);
      }
    } finally {
      abortRef.current = null;
      setIsExporting(false);
    }
  };

  const handleExportHtml = () => {
    const html = buildHyperframesHtml(displayGraph);
    downloadBlob(new Blob([html], { type: 'text/html' }), 'veilframe-composition.html');
    setExportStatus('Exported standalone HyperFrames .html');
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-slate-300/70 dark:border-slate-800 bg-[var(--vf-surface)] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Shield className="h-5 w-5 text-sky-600 dark:text-cyan-400" aria-hidden="true" />
          <div>
            <h1 className="text-base font-bold leading-tight">VeilFrame</h1>
            <p className="text-[11px] text-[var(--vf-muted)]">
              Zero-Leak Hybrid Motion Studio · Firebase AI Logic + Chrome Gemini Nano
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
          <span className="rounded-full border border-slate-300 dark:border-slate-700 px-2.5 py-0.5">
            {isCloudConfigured
              ? offlineMode
                ? 'Cloud: Paused (Offline Mode)'
                : 'Cloud: Firebase AI Ready'
              : 'Cloud: Offline Fallback'}
          </span>
          <button
            type="button"
            aria-pressed={offlineMode}
            disabled={isBusy}
            onClick={() => setOfflineMode((o) => !o)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold disabled:opacity-50 ${
              offlineMode
                ? 'border-amber-600 bg-amber-500/15 text-amber-900 dark:border-amber-400 dark:text-amber-200'
                : 'border-slate-300 dark:border-slate-700'
            }`}
          >
            {offlineMode ? (
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {offlineMode ? 'Offline Mode: ON' : 'Online (Hybrid)'}
          </button>
        </div>
      </header>

      {errorBanner && (
        <div
          role="alert"
          className="mx-auto mt-3 w-full max-w-7xl px-4 text-xs font-medium text-rose-800 dark:text-rose-200"
        >
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2">
            {errorBanner}
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
        <div className="order-2 lg:order-1 lg:col-span-5 flex flex-col gap-4">
          <PrivacyPanel
            rawText={rawText}
            onRawTextChange={handleRawTextChange}
            redaction={redaction}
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

        <div className="order-1 lg:order-2 lg:col-span-7 flex flex-col gap-4">
          <StagePreview graph={displayGraph} />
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
