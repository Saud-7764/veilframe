import { ShieldCheck, Film, Lock, Eye, EyeOff } from 'lucide-react';
import type { RedactionResult, SlideDrafts, VaultEntry } from '../types/scene';

export const EMPTY_SLIDE_DRAFTS: SlideDrafts = [
  { title: '', subtitle: '' },
  { title: '', subtitle: '' },
  { title: '', subtitle: '' },
  { title: '', subtitle: '' },
];

export const SAMPLE_SLIDE_NOTES: SlideDrafts = [
  { title: 'Project Helios', subtitle: 'Q4 2026 launch across enterprise teams' },
  { title: '$2.4M ARR', subtitle: '18,400 active teams onboarded' },
  { title: '42% MoM growth', subtitle: 'Rollout expanding across Acme Corp' },
  { title: 'Executive briefing', subtitle: 'Contact founders@helios-internal.io' },
];

export const SAMPLE_CONFIDENTIAL_MEMO = SAMPLE_SLIDE_NOTES.map(
  (s) => `${s.title} — ${s.subtitle}`
).join('. ');

const SLIDE_META = [
  { label: 'Slide 1 · Hook', titlePh: 'Slide 1 title', subPh: 'Slide 1 subtitle' },
  { label: 'Slide 2 · Metric', titlePh: 'Slide 2 title or key stat', subPh: 'Slide 2 subtitle' },
  { label: 'Slide 3 · Card', titlePh: 'Slide 3 title', subPh: 'Slide 3 subtitle' },
  { label: 'Slide 4 · CTA', titlePh: 'Slide 4 title', subPh: 'Slide 4 subtitle or contact' },
] as const;

interface PrivacyPanelProps {
  slideDrafts: SlideDrafts;
  onSlideFieldChange: (index: 0 | 1 | 2 | 3, field: 'title' | 'subtitle', value: string) => void;
  onReplaceSlides: (slides: SlideDrafts) => void;
  redaction: RedactionResult | null;
  anonymizedSlides?: SlideDrafts;
  nanoStatus: 'available' | 'downloadable' | 'downloading' | 'unavailable';
  isRedacting: boolean;
  isGenerating: boolean;
  isBusy: boolean;
  onRedact: () => void;
  onToggleEntry: (id: string) => void;
  onGenerate: () => void;
}

export function PrivacyPanel({
  slideDrafts,
  onSlideFieldChange,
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
  const combinedRaw = slideDrafts.map((s) => `${s.title}\n${s.subtitle}`).join('\n');
  const hasAnyText = slideDrafts.some((s) => s.title.trim().length > 0 || s.subtitle.trim().length > 0);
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
            Slide copy (stays on device)
          </span>
          <div className="flex items-center gap-3">
            {hasAnyText && (
              <button
                type="button"
                onClick={() =>
                  onReplaceSlides([
                    { title: '', subtitle: '' },
                    { title: '', subtitle: '' },
                    { title: '', subtitle: '' },
                    { title: '', subtitle: '' },
                  ])
                }
                disabled={isBusy}
                className="text-xs text-[var(--vf-muted)] hover:text-[var(--vf-text)] disabled:opacity-50"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onReplaceSlides([
                  { ...SAMPLE_SLIDE_NOTES[0] },
                  { ...SAMPLE_SLIDE_NOTES[1] },
                  { ...SAMPLE_SLIDE_NOTES[2] },
                  { ...SAMPLE_SLIDE_NOTES[3] },
                ])
              }
              disabled={isBusy}
              className="text-xs font-medium text-[var(--vf-accent)] hover:underline disabled:opacity-50"
            >
              Load sample
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {SLIDE_META.map((meta, i) => {
            const idx = i as 0 | 1 | 2 | 3;
            const titleId = `slide-title-${idx + 1}`;
            const subId = `slide-sub-${idx + 1}`;
            return (
              <fieldset
                key={titleId}
                className="flex flex-col gap-1.5 rounded-lg border border-[var(--vf-border)] bg-[var(--vf-raised)]/40 p-2.5"
              >
                <legend className="px-1 font-mono text-[11px] text-[var(--vf-muted)]">
                  {meta.label}
                </legend>
                <label htmlFor={titleId} className="sr-only">
                  {meta.label} title
                </label>
                <input
                  id={titleId}
                  name={`veilcut-slide-${idx + 1}-title`}
                  type="text"
                  autoComplete="off"
                  maxLength={80}
                  value={slideDrafts[idx].title}
                  disabled={isBusy}
                  onChange={(e) => onSlideFieldChange(idx, 'title', e.target.value)}
                  placeholder={meta.titlePh}
                  className="h-9 w-full rounded-md border border-[var(--vf-border)] bg-[var(--vf-raised)] px-3 text-sm font-medium text-[var(--vf-text)] placeholder:text-[var(--vf-muted)] disabled:opacity-50"
                />
                <label htmlFor={subId} className="sr-only">
                  {meta.label} subtitle
                </label>
                <textarea
                  id={subId}
                  name={`veilcut-slide-${idx + 1}-subtitle`}
                  autoComplete="off"
                  rows={2}
                  maxLength={140}
                  value={slideDrafts[idx].subtitle}
                  disabled={isBusy}
                  onChange={(e) => onSlideFieldChange(idx, 'subtitle', e.target.value)}
                  placeholder={meta.subPh}
                  className="w-full rounded-md border border-[var(--vf-border)] bg-[var(--vf-raised)] px-3 py-2 text-xs leading-relaxed text-[var(--vf-text)] placeholder:text-[var(--vf-muted)] disabled:opacity-50"
                />
              </fieldset>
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
                    .map((s, idx) => {
                      const t = s.title.trim() || '(empty)';
                      const sub = s.subtitle.trim() || '(empty)';
                      return `Slide ${idx + 1}\n  Title: ${t}\n  Subtitle: ${sub}`;
                    })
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
