import { useEffect, useMemo, useRef, useState } from 'react';
import { Shield } from 'lucide-react';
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
      body: 'Load the sample memo on the left to test the full hybrid pipeline.',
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
  const [offlineMode, setOfflineMode] = useState(false);
  const [nanoStatus, setNanoStatus] = useState<
    'available' | 'downloadable' | 'downloading' | 'unavailable'
  >('unavailable');

  const [isRedacting, setIsRedacting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState('');
  const [telemetry, setTelemetry] = useState<TelemetryEvent[]>([]);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    detectNanoAvailability().then(setNanoStatus);
  }, []);

  const displayGraph = useMemo<SceneGraph>(() => {
    const withAspect = { ...cloudGraph, aspectRatio };
    if (!redaction) return withAspect;
    return rehydrateSceneGraph(withAspect, redaction.entries);
  }, [cloudGraph, aspectRatio, redaction]);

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

  const handleRedact = async () => {
    setIsRedacting(true);
    try {
      const res = await redactLocally(rawText);
      setRedaction(res);
      pushTelemetry({
        step: 'redact',
        inferenceSource: res.inferenceSource,
        latencyMs: res.latencyMs,
        detail: `Masked ${res.metadata.length} secrets`,
      });
    } finally {
      setIsRedacting(false);
    }
  };

  const handleToggleEntry = (id: string) => {
    if (!redaction) return;
    const nextEntries = redaction.entries.map((e) =>
      e.id === id ? { ...e, enabled: !e.enabled } : e
    );
    saveVaultEntries(nextEntries);
    setRedaction(
      rebuildRedactionFromEntries(
        redaction.rawText,
        nextEntries,
        redaction.inferenceSource,
        redaction.latencyMs
      )
    );
  };

  const handleGenerate = async () => {
    if (!redaction) return;
    setIsGenerating(true);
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
    } finally {
      setIsGenerating(false);
    }
  };

  const handleMicroEdit = async (instruction: string) => {
    setIsEditing(true);
    try {
      const res = await runMicroEdit(instruction, cloudGraph);
      setCloudGraph(res.graph);
      pushTelemetry({
        step: 'micro-edit',
        inferenceSource: res.inferenceSource,
        latencyMs: res.latencyMs,
        detail: instruction,
      });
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
      <header className="border-b border-slate-300/60 dark:border-slate-800 bg-[var(--vf-surface)] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Shield className="h-5 w-5 text-cyan-500" aria-hidden="true" />
          <div>
            <h1 className="text-base font-bold leading-tight">VeilFrame</h1>
            <p className="text-[11px] text-[var(--vf-muted)]">
              Zero-Leak Hybrid Motion Studio · Firebase AI Logic + Chrome Gemini Nano
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-mono">
          <span className="rounded-full border border-slate-300/60 dark:border-slate-700 px-2.5 py-0.5">
            Cloud: {isCloudConfigured ? 'Firebase AI Ready' : 'Local Fallback (No .env)'}
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
        <div className="lg:col-span-5 flex flex-col gap-4">
          <PrivacyPanel
            rawText={rawText}
            onRawTextChange={setRawText}
            redaction={redaction}
            nanoStatus={nanoStatus}
            isRedacting={isRedacting}
            isGenerating={isGenerating}
            isExporting={isExporting}
            onRedact={handleRedact}
            onToggleEntry={handleToggleEntry}
            onGenerate={handleGenerate}
          />
          <MicroDirectorBar
            offlineMode={offlineMode}
            onToggleOffline={() => setOfflineMode((o) => !o)}
            isEditing={isEditing}
            isExporting={isExporting}
            onApplyEdit={handleMicroEdit}
            telemetry={telemetry}
          />
        </div>

        <div className="lg:col-span-7 flex flex-col gap-4">
          <StagePreview graph={displayGraph} />
          <ExportBar
            aspectRatio={aspectRatio}
            onAspectRatioChange={setAspectRatio}
            isExporting={isExporting}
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
