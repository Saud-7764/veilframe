import { useState } from 'react';
import { SlidersHorizontal, Activity } from 'lucide-react';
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
    if (src === 'ON_DEVICE') return 'Nano';
    if (src === 'IN_CLOUD') return 'Cloud';
    return 'Local';
  };

  return (
    <section
      aria-label="Scene edits and telemetry"
      className="vf-card flex flex-col gap-4 p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-[var(--vf-muted)]" strokeWidth={1.5} aria-hidden="true" />
          <h2 className="text-sm font-medium">Scene edits</h2>
        </div>
        <span className="font-mono text-[12px] text-[var(--vf-muted)]">
          On-device · $0
        </span>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <label htmlFor="micro-edit-input" className="sr-only">
          Scene edit instruction
        </label>
        <input
          id="micro-edit-input"
          type="text"
          value={instruction}
          disabled={isBusy}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder="Make Scene 2 faster"
          className="h-9 flex-1 rounded-lg border border-[var(--vf-border)] bg-[var(--vf-raised)] px-3 text-xs text-[var(--vf-text)] placeholder:text-[var(--vf-muted)] disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!instruction.trim() || isBusy}
          className="vf-btn-primary h-9 px-3.5 text-xs disabled:opacity-50"
        >
          {isEditing ? 'Applying' : 'Apply'}
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {EDIT_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={isBusy}
            onClick={() => onApplyEdit(chip)}
            className="rounded-md border border-[var(--vf-border)] bg-[var(--vf-raised)] px-2.5 py-1 text-[11px] text-[var(--vf-secondary)] transition-colors hover:text-[var(--vf-text)] disabled:opacity-50"
          >
            {chip}
          </button>
        ))}
      </div>

      {editFeedback && (
        <p role="status" className="text-xs text-[var(--vf-secondary)]">
          {editFeedback}
        </p>
      )}

      <div className="border-t border-[var(--vf-border)] pt-3">
        <div className="flex items-center justify-between text-xs text-[var(--vf-muted)] mb-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Activity className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            Inference log
          </span>
          <span className="font-mono text-[11px] tabular-nums">0 secret bytes sent</span>
        </div>
        <ul className="flex flex-col gap-1 max-h-36 overflow-y-auto text-[12px] font-mono">
          {telemetry.length === 0 && (
            <li className="text-[var(--vf-muted)]">No runs yet</li>
          )}
          {telemetry.map((ev) => (
            <li
              key={ev.id}
              className="flex h-7 items-center justify-between gap-2 rounded-md bg-[var(--vf-raised)] px-2.5"
            >
              <span className="truncate text-[var(--vf-secondary)]">
                {ev.step} · {ev.detail}
              </span>
              <span className="shrink-0 tabular-nums text-[11px] text-[var(--vf-text)]">
                {formatSource(ev.inferenceSource)} · {ev.latencyMs}ms
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
