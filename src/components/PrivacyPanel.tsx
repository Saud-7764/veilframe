import { ShieldCheck, Film, Lock, Eye, EyeOff } from 'lucide-react';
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
  isBusy: boolean;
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
  isBusy,
  onRedact,
  onToggleEntry,
  onGenerate,
}: PrivacyPanelProps) {
  const isRedactionFresh = redaction !== null && redaction.rawText === rawText;

  return (
    <section aria-label="Privacy guard and notes" className="vf-card flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[var(--vf-muted)]" strokeWidth={1.5} aria-hidden="true" />
          <h2 className="text-sm font-medium">Privacy guard</h2>
        </div>
        <span className="font-mono text-[12px] text-[var(--vf-muted)]">
          {nanoStatus === 'available' ? 'Nano ready' : `Nano ${nanoStatus}`}
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <label htmlFor="raw-brief" className="text-xs text-[var(--vf-secondary)]">
            Source notes (stays on device)
          </label>
          <div className="flex items-center gap-3">
            {rawText && (
              <button
                type="button"
                onClick={() => onRawTextChange('')}
                disabled={isBusy}
                className="text-xs text-[var(--vf-muted)] hover:text-[var(--vf-text)] disabled:opacity-50"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => onRawTextChange(SAMPLE_CONFIDENTIAL_MEMO)}
              disabled={isBusy}
              className="text-xs font-medium text-[var(--vf-accent)] hover:underline disabled:opacity-50"
            >
              Load sample
            </button>
          </div>
        </div>
        <textarea
          id="raw-brief"
          name="veilcut-notes"
          autoComplete="off"
          rows={4}
          value={rawText}
          disabled={isBusy}
          onChange={(e) => onRawTextChange(e.target.value)}
          placeholder="Paste confidential notes, figures, or client names"
          className="w-full rounded-lg border border-[var(--vf-border)] bg-[var(--vf-raised)] p-3 text-sm leading-relaxed text-[var(--vf-text)] placeholder:text-[var(--vf-muted)] disabled:opacity-50"
        />
      </div>

      <button
        type="button"
        onClick={onRedact}
        disabled={!rawText.trim() || isBusy}
        className="vf-btn-primary inline-flex h-9 items-center justify-center gap-2 px-4 text-xs disabled:opacity-50"
      >
        <Lock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        {isRedacting ? 'Scanning locally' : 'Scan and redact'}
      </button>

      {isRedactionFresh && (
        <div className="flex flex-col gap-3 border-t border-[var(--vf-border)] pt-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--vf-secondary)]">
              {redaction.entries.filter((e) => e.enabled).length} masked
            </span>
            <span className="font-mono text-[12px] tabular-nums text-[var(--vf-muted)]">
              {redaction.inferenceSource === 'ON_DEVICE' ? 'Nano' : 'Local regex'} ·{' '}
              {redaction.latencyMs}ms
            </span>
          </div>

          {redaction.entries.length === 0 ? (
            <p className="text-xs text-[var(--vf-muted)]">
              No sensitive entities detected
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {redaction.entries.map((entry: VaultEntry) => (
                <button
                  key={entry.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => onToggleEntry(entry.id)}
                  aria-pressed={entry.enabled}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-mono transition-colors disabled:opacity-50 ${
                    entry.enabled
                      ? 'border-[var(--vf-border)] bg-[var(--vf-raised)] text-[var(--vf-text)]'
                      : 'border-[var(--vf-border)] bg-transparent text-[var(--vf-muted)] line-through'
                  }`}
                  title={entry.enabled ? 'Click to unmask' : 'Click to mask'}
                >
                  {entry.enabled ? (
                    <EyeOff className="h-3.5 w-3.5 text-[var(--vf-muted)]" strokeWidth={1.5} aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5 text-[var(--vf-muted)]" strokeWidth={1.5} aria-hidden="true" />
                  )}
                  <span>{entry.token}</span>
                  <span className="text-[var(--vf-muted)]">{entry.originalValue}</span>
                </button>
              ))}
            </div>
          )}

          <details className="rounded-lg border border-[var(--vf-border)] bg-[var(--vf-raised)] p-3 text-xs">
            <summary className="cursor-pointer font-medium text-[var(--vf-secondary)]">
              Outbound cloud payload (0 raw secret bytes)
            </summary>
            <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-[var(--vf-text)]">
              {redaction.anonymizedText}
            </pre>
          </details>

          <button
            type="button"
            onClick={onGenerate}
            disabled={isBusy}
            className="vf-btn-primary inline-flex h-9 items-center justify-center gap-2 px-4 text-xs disabled:opacity-50"
          >
            <Film className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            {isGenerating ? 'Generating storyboard' : 'Generate 4-scene video'}
          </button>
        </div>
      )}
    </section>
  );
}
