import { Download, FileCode2, XCircle } from 'lucide-react';
import type { AspectRatio } from '../types/scene';

interface ExportBarProps {
  aspectRatio: AspectRatio;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  isExporting: boolean;
  isBusy: boolean;
  exportProgress: number;
  exportStatus: string;
  onExportMp4: () => void;
  onCancelExport: () => void;
  onExportHtml: () => void;
}

export function ExportBar({
  aspectRatio,
  onAspectRatioChange,
  isExporting,
  isBusy,
  exportProgress,
  exportStatus,
  onExportMp4,
  onCancelExport,
  onExportHtml,
}: ExportBarProps) {
  return (
    <section aria-label="Export video" className="vf-card flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-[var(--vf-secondary)] mr-1.5">Aspect</span>
          {(['16:9', '9:16'] as const).map((ratio) => (
            <button
              key={ratio}
              type="button"
              aria-pressed={aspectRatio === ratio}
              disabled={isBusy}
              onClick={() => onAspectRatioChange(ratio)}
              className={`h-8 rounded-md border px-2.5 text-xs font-mono tabular-nums transition-colors ${
                aspectRatio === ratio
                  ? 'border-[var(--vf-accent)] bg-[var(--vf-raised)] font-medium text-[var(--vf-text)]'
                  : 'border-[var(--vf-border)] text-[var(--vf-muted)] hover:text-[var(--vf-text)]'
              } disabled:opacity-50`}
            >
              {ratio}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onExportHtml}
            disabled={isBusy}
            title="Download standalone HTML composition"
            className="vf-btn-secondary inline-flex h-9 items-center gap-2 px-3.5 text-xs disabled:opacity-50"
          >
            <FileCode2 className="h-4 w-4 text-[var(--vf-secondary)]" strokeWidth={1.5} aria-hidden="true" />
            Export HTML
          </button>

          {isExporting ? (
            <button
              type="button"
              onClick={onCancelExport}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#dc2626] px-3.5 text-xs font-medium text-white"
            >
              <XCircle className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              Cancel ({exportProgress}%)
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={onExportMp4}
              className="vf-btn-primary inline-flex h-9 items-center gap-2 px-4 text-xs disabled:opacity-50"
            >
              <Download className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              Export MP4
            </button>
          )}
        </div>
      </div>

      {isExporting && (
        <progress
          aria-label="Video export progress"
          className="vf-progress w-full"
          max={100}
          value={exportProgress}
        />
      )}

      {exportStatus && (
        <p role="status" className="text-xs text-[var(--vf-secondary)]">
          {exportStatus}
        </p>
      )}
    </section>
  );
}
