import { useState } from 'react';
import { Wand2, Activity } from 'lucide-react';
import type { TelemetryEvent } from '../types/scene';

export const EDIT_CHIPS = [
  'Make Scene 2 faster',
  'Switch to emerald dark',
  'Make Scene 1 bouncy',
] as const;

interface MicroDirectorBarProps {
  isEditing: boolean;
  isBusy: boolean;
  editFeedback: string;
  onApplyEdit: (instruction: string) => void;
  telemetry: TelemetryEvent[];
}

export function MicroDirectorBar({
  isEditing,
  isBusy,
  editFeedback,
  onApplyEdit,
  telemetry,
}: MicroDirectorBarProps) {
  const [instruction, setInstruction] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!instruction.trim() || isBusy) return;
    onApplyEdit(instruction.trim());
    setInstruction('');
  };

  const formatSource = (src: TelemetryEvent['inferenceSource']) => {
    if (src === 'ON_DEVICE') return 'NANO';
    if (src === 'IN_CLOUD') return 'CLOUD';
    return 'LOCAL';
  };

  return (
    <section
      aria-label="Offline Micro-Director and Telemetry"
      className="flex flex-col gap-3 rounded-xl border border-slate-300/70 dark:border-slate-800 bg-[var(--vf-surface)] p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wand2 className="h-4 w-4 text-sky-600 dark:text-cyan-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold">3. Offline Micro-Director</h2>
        </div>
        <span className="text-[11px] font-mono text-[var(--vf-muted)]">
          Always local · \$0
        </span>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <label htmlFor="micro-edit-input" className="sr-only">
          Micro-edit instruction
        </label>
        <input
          id="micro-edit-input"
          type="text"
          value={instruction}
          disabled={isBusy}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder='e.g. "Make Scene 2 faster" or "Scene 1 headline \"Launch\""'
          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!instruction.trim() || isBusy}
          className="rounded-lg bg-sky-700 dark:bg-cyan-400 text-white dark:text-slate-950 px-3 py-2 text-xs font-semibold disabled:opacity-50"
        >
          {isEditing ? 'Applying...' : 'Apply'}
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {EDIT_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={isBusy}
            onClick={() => onApplyEdit(chip)}
            className="rounded-full border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] hover:border-sky-600 dark:hover:border-cyan-400 disabled:opacity-50"
          >
            {chip}
          </button>
        ))}
      </div>

      {editFeedback && (
        <p role="status" className="text-xs text-amber-800 dark:text-amber-300 font-medium">
          {editFeedback}
        </p>
      )}

      <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--vf-muted)] mb-1.5">
          <Activity className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Hybrid Telemetry HUD (0 raw secret bytes uploaded)</span>
        </div>
        <ul className="flex flex-col gap-1 max-h-36 overflow-y-auto text-[11px] font-mono">
          {telemetry.length === 0 && (
            <li className="text-[var(--vf-muted)]">No inference calls yet.</li>
          )}
          {telemetry.map((ev) => (
            <li
              key={ev.id}
              className="flex items-center justify-between gap-2 rounded bg-slate-100/80 dark:bg-slate-900/70 px-2 py-1"
            >
              <span className="truncate">
                [{ev.step}] {ev.detail}
              </span>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                  ev.inferenceSource === 'ON_DEVICE'
                    ? 'bg-emerald-500/20 text-emerald-900 dark:text-emerald-300'
                    : ev.inferenceSource === 'IN_CLOUD'
                      ? 'bg-sky-500/20 text-sky-900 dark:text-cyan-300'
                      : 'bg-amber-500/20 text-amber-900 dark:text-amber-300'
                }`}
              >
                {formatSource(ev.inferenceSource)} · {ev.latencyMs}ms
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
