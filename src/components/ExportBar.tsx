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
    <section
      aria-label="Export Video"
      className="flex flex-col gap-3 rounded-xl border border-slate-300/70 dark:border-slate-800 bg-[var(--vf-surface)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold mr-1">Aspect:</span>
          {(['16:9', '9:16'] as const).map((ratio) => (
            <button
              key={ratio}
              type="button"
              aria-pressed={aspectRatio === ratio}
              disabled={isBusy}
              onClick={() => onAspectRatioChange(ratio)}
              className={`rounded-md border px-2.5 py-1 text-xs font-mono ${
                aspectRatio === ratio
                  ? 'border-sky-600 dark:border-cyan-400 bg-sky-500/15 font-bold'
                  : 'border-slate-300 dark:border-slate-700'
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
            title="Download standalone HTML/JS composition"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:border-sky-600 dark:hover:border-cyan-400 disabled:opacity-50"
          >
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            Export .HTML
          </button>

          {isExporting ? (
            <button
              type="button"
              onClick={onCancelExport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 text-white px-3 py-2 text-xs font-semibold"
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel ({exportProgress}%)
            </button>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={onExportMp4}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 dark:bg-cyan-400 text-white dark:text-slate-950 px-3.5 py-2 text-xs font-bold hover:opacity-90 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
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
        <p role="status" className="text-xs text-[var(--vf-muted)]">
          {exportStatus}
        </p>
      )}
    </section>
  );
}
