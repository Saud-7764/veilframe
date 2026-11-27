import { ShieldCheck, Sparkles, Lock, Eye, EyeOff, Cpu } from 'lucide-react';
import type { RedactionResult, VaultEntry } from '../types/scene';

export const SAMPLE_CONFIDENTIAL_MEMO =
  'Project Helios hits $2.4M ARR in Q4 2026 with 18,400 active teams across Acme Corp and 42% MoM growth. Contact founders@helios-internal.io.';

interface PrivacyPanelProps {
  rawText: string;
  onRawTextChange: (text: string) => void;
  redaction: RedactionResult | null;
  nanoStatus: 'available' | 'downloadable' | 'downloading' | 'unavailable';
  isRedacting: boolean;
  isGenerating: boolean;
  isExporting: boolean;
  onRedact: () => void;
  onToggleEntry: (id: string) => void;
  onGenerate: () => void;
}

export function PrivacyPanel({
  rawText,
  onRawTextChange,
  redaction,
  nanoStatus,
  isRedacting,
  isGenerating,
  isExporting,
  onRedact,
  onToggleEntry,
  onGenerate,
}: PrivacyPanelProps) {
  return (
    <section
      aria-label="Privacy Guard and Brief"
      className="flex flex-col gap-3 rounded-xl border border-slate-300/60 dark:border-slate-800 bg-[var(--vf-surface)] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-cyan-500" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">1. Local Privacy Guard</h2>
        </div>
        <span
          className="inline-flex items-center gap-1 rounded-full border border-slate-300/60 dark:border-slate-700 px-2.5 py-0.5 text-[11px] font-medium"
          title="Chrome Gemini Nano Prompt API status"
        >
          <Cpu className="h-3 w-3" aria-hidden="true" />
          {nanoStatus === 'available' ? 'Nano Ready' : `Nano: ${nanoStatus}`}
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="raw-brief" className="text-xs font-medium text-[var(--vf-muted)]">
            Confidential Notes (stays in browser)
          </label>
          <button
            type="button"
            onClick={() => onRawTextChange(SAMPLE_CONFIDENTIAL_MEMO)}
            disabled={isExporting}
            className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline disabled:opacity-50"
          >
            Load Sample Memo
          </button>
        </div>
        <textarea
          id="raw-brief"
          rows={4}
          value={rawText}
          onChange={(e) => onRawTextChange(e.target.value)}
          placeholder="Paste confidential launch notes, metrics, client names..."
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent p-2.5 text-sm focus:outline-2 focus:outline-cyan-500"
        />
      </div>

      <button
        type="button"
        onClick={onRedact}
        disabled={!rawText.trim() || isRedacting || isExporting}
        className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950 px-3 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-50"
      >
        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        {isRedacting ? 'Scanning Locally...' : 'Scan & Redact Locally'}
      </button>

      {redaction && (
        <div className="flex flex-col gap-2.5 border-t border-slate-200 dark:border-slate-800 pt-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[var(--vf-muted)]">
              Detected Secrets ({redaction.entries.filter((e) => e.enabled).length} masked)
            </span>
            <span className="rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 font-mono text-[11px]">
              {redaction.inferenceSource === 'ON_DEVICE' ? 'Local Nano' : 'Local Regex Guard'} ·{' '}
              {redaction.latencyMs}ms
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {redaction.entries.map((entry: VaultEntry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => onToggleEntry(entry.id)}
                aria-pressed={entry.enabled}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-mono transition ${
                  entry.enabled
                    ? 'border-cyan-500/50 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                    : 'border-slate-300 dark:border-slate-700 opacity-60 line-through'
                }`}
                title={entry.enabled ? 'Click to unmask' : 'Click to mask'}
              >
                {entry.enabled ? (
                  <EyeOff className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <Eye className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{entry.token}</span>
                <span className="opacity-70">({entry.originalValue})</span>
              </button>
            ))}
          </div>

          <details className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 p-2.5 text-xs" open>
            <summary className="cursor-pointer font-semibold text-[var(--vf-muted)]">
              Exact Outbound Cloud Payload (0 raw secrets)
            </summary>
            <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed">
              {redaction.anonymizedText}
            </pre>
          </details>

          <button
            type="button"
            onClick={onGenerate}
            disabled={isGenerating || isExporting}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-600 dark:bg-cyan-400 text-white dark:text-slate-950 px-3 py-2.5 text-xs font-bold hover:opacity-90 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {isGenerating ? 'Choreographing 4 Scenes...' : '2. Generate 4-Scene Video'}
          </button>
        </div>
      )}
    </section>
  );
}
