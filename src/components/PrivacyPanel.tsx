import { ShieldCheck, Film, Lock, Eye, EyeOff } from 'lucide-react';
import type { RedactionResult, VaultEntry } from '../types/scene';

export const SAMPLE_SLIDE_NOTES: [string, string, string, string] = [
  'Project Helios hits Q4 2026 launch',
  '$2.4M ARR with 18,400 active teams',
  '42% MoM growth across Acme Corp rollout',
  'Contact founders@helios-internal.io',
];

export const SAMPLE_CONFIDENTIAL_MEMO = SAMPLE_SLIDE_NOTES.join('. ');

const SLIDE_META = [
  { label: 'Slide 1 · Hook', placeholder: 'Opening statement or title for slide 1' },
  { label: 'Slide 2 · Metric', placeholder: 'Key number, stat, or update for slide 2' },
  { label: 'Slide 3 · Card', placeholder: 'Context or detail note for slide 3' },
  { label: 'Slide 4 · CTA', placeholder: 'Closing action or contact for slide 4' },
] as const;

interface PrivacyPanelProps {
  slideTexts: [string, string, string, string];
  onSlideTextChange: (index: 0 | 1 | 2 | 3, text: string) => void;
  onReplaceSlides: (slides: [string, string, string, string]) => void;
  redaction: RedactionResult | null;
  anonymizedSlides?: [string, string, string, string];
  nanoStatus: 'available' | 'downloadable' | 'downloading' | 'unavailable';
  isRedacting: boolean;
  isGenerating: boolean;
  isBusy: boolean;
  onRedact: () => void;
  onToggleEntry: (id: string) => void;
  onGenerate: () => void;
}

export function PrivacyPanel({
  slideTexts,
  onSlideTextChange,
  onReplaceSlides,
  redaction,
  anonymizedSlides,
  nanoStatus,
  isRedacting,
  isGenerating,
  isBusy,
  onRedact,
  onToggleEntry,
  onGenerate,
}: PrivacyPanelProps) {
  const combinedRaw = slideTexts.join('\n');
  const hasAnyText = slideTexts.some((s) => s.trim().length > 0);
  const isRedactionFresh = redaction !== null && redaction.rawText === combinedRaw;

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

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-xs text-[var(--vf-secondary)]">
            Slide notes (stays on device)
          </span>
          <div className="flex items-center gap-3">
            {hasAnyText && (
              <button
                type="button"
                onClick={() => onReplaceSlides(['', '', '', ''])}
                disabled={isBusy}
                className="text-xs text-[var(--vf-muted)] hover:text-[var(--vf-text)] disabled:opacity-50"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => onReplaceSlides([...SAMPLE_SLIDE_NOTES] as [string, string, string, string])}
              disabled={isBusy}
              className="text-xs font-medium text-[var(--vf-accent)] hover:underline disabled:opacity-50"
            >
              Load sample
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          {SLIDE_META.map((meta, i) => {
            const idx = i as 0 | 1 | 2 | 3;
            const fieldId = `slide-note-${idx + 1}`;
            return (
              <div key={fieldId} className="flex flex-col gap-1">
                <label
                  htmlFor={fieldId}
                  className="font-mono text-[11px] text-[var(--vf-muted)]"
                >
                  {meta.label}
                </label>
                <textarea
                  id={fieldId}
                  name={`veilcut-slide-${idx + 1}`}
                  autoComplete="off"
                  rows={2}
                  value={slideTexts[idx]}
                  disabled={isBusy}
                  onChange={(e) => onSlideTextChange(idx, e.target.value)}
                  placeholder={meta.placeholder}
                  className="w-full rounded-lg border border-[var(--vf-border)] bg-[var(--vf-raised)] px-3 py-2 text-sm leading-relaxed text-[var(--vf-text)] placeholder:text-[var(--vf-muted)] disabled:opacity-50"
                />
              </div>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={onRedact}
        disabled={!hasAnyText || isBusy}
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
              {anonymizedSlides
                ? anonymizedSlides
                    .map((s, idx) => `Slide ${idx + 1}: ${s.trim() || '(empty)'}`)
                    .join('\n')
                : redaction.anonymizedText}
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
