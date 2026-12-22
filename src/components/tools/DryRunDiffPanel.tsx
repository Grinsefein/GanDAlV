import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react';
import type { ToolChangePreview } from '../../types/contacts';
import { M3Switch } from '../m3';

interface DryRunDiffPanelProps {
  previews: ToolChangePreview[];
  dryRunEnabled: boolean;
  actionLabel?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  onApply: (selected: ToolChangePreview[]) => void;
  disabled?: boolean;
}

export const DryRunDiffPanel: React.FC<DryRunDiffPanelProps> = ({
  previews,
  dryRunEnabled,
  actionLabel,
  emptyTitle = 'Keine Änderungen erforderlich',
  emptyDescription = 'Alle geprüften Kontakte entsprechen bereits den gewählten Regeln.',
  onApply,
  disabled = false,
}) => {
  const [selectedUids, setSelectedUids] = useState<Set<string>>(() => new Set(previews.map((p) => p.uid)));

  useEffect(() => {
    setSelectedUids(new Set(previews.map((p) => p.uid)));
  }, [previews]);

  if (previews.length === 0) {
    return (
      <div className="rounded-3xl bg-[var(--m3-surface-container-low)] px-6 py-10 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-[var(--m3-success)]" />
        <h3 className="mt-3 text-base font-bold text-[var(--m3-on-surface)]">{emptyTitle}</h3>
        <p className="mt-1 mx-auto max-w-md text-sm text-[var(--m3-on-surface-variant)]">{emptyDescription}</p>
      </div>
    );
  }

  const selectedList = previews.filter((p) => selectedUids.has(p.uid));
  const allSelected = selectedList.length === previews.length;

  const toggleAll = () => {
    if (allSelected) {
      setSelectedUids(new Set());
    } else {
      setSelectedUids(new Set(previews.map((p) => p.uid)));
    }
  };

  const toggleOne = (uid: string) => {
    setSelectedUids((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const btnText =
    actionLabel ||
    `Backup erstellen & ${selectedList.length} ${selectedList.length === 1 ? 'Änderung' : 'Änderungen'} anwenden`;

  return (
    <div className="space-y-4 m3-animate-expand">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 rounded-3xl bg-[var(--m3-surface-container-low)] px-5 py-4">
        <div className="flex min-w-0 flex-1 items-start md:items-center gap-2.5 text-sm text-[var(--m3-on-surface-variant)]">
          <ShieldCheck className="h-4.5 w-4.5 text-[var(--m3-success)] shrink-0 mt-0.5 md:mt-0" />
          <div className="min-w-0">
            <p className="font-semibold text-[var(--m3-on-surface)] tabular-nums">
              {selectedList.length} von {previews.length} {previews.length === 1 ? 'Vorschlag' : 'Vorschlägen'} ausgewählt
            </p>
            <p className="text-xs text-[var(--m3-on-surface-variant)]">
              Vor dem Speichern wird automatisch ein lokaler Wiederherstellungspunkt erstellt.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {dryRunEnabled && (
            <button
              type="button"
              onClick={toggleAll}
              className="rounded-full bg-[var(--m3-surface-container-high)] px-3.5 py-2 text-xs font-semibold text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-highest)] cursor-pointer whitespace-nowrap"
            >
              {allSelected ? 'Alle abwählen' : 'Alle auswählen'}
            </button>
          )}
          <button
            type="button"
            disabled={disabled || selectedList.length === 0}
            onClick={() => onApply(selectedList)}
            className="m3-transition m3-press inline-flex items-center gap-2 rounded-full bg-[var(--m3-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--m3-on-primary)] hover:opacity-92 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            {btnText}
          </button>
        </div>
      </div>

      {dryRunEnabled && (
        <div className="space-y-2.5 max-h-[52vh] overflow-y-auto max-lg:no-scrollbar pr-0.5">
          {previews.map((item) => {
            const checked = selectedUids.has(item.uid);
            return (
              <div
                key={`${item.action}-${item.uid}`}
                className="rounded-2xl bg-[var(--m3-surface-container-low)] p-4 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-sm font-semibold text-[var(--m3-on-surface)] truncate">
                        {item.fullName}
                      </span>
                      <span className="text-xs text-[var(--m3-on-surface-variant)]">
                        {item.action === 'delete'
                          ? 'Löschen'
                          : item.action === 'move'
                            ? 'Verschieben'
                            : 'Aktualisieren'}
                        {item.reason ? ` · ${item.reason}` : ''}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {item.fieldDiffs.map((diff, i) => (
                        <div
                          key={`${diff.field}-${i}`}
                          className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs leading-relaxed"
                        >
                          <span className="font-semibold text-[var(--m3-on-surface-variant)] min-w-[92px]">
                            {diff.field}:
                          </span>
                          <span className="text-[var(--m3-on-surface-variant)] line-through decoration-[var(--m3-error)]/70 break-all">
                            {diff.before}
                          </span>
                          <ArrowRight className="h-3 w-3 text-[var(--m3-primary)] shrink-0 self-center" aria-hidden="true" />
                          <span className="font-semibold text-[var(--m3-on-surface)] break-all">
                            {diff.after}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="shrink-0 pt-0.5">
                    <M3Switch
                      inline
                      checked={checked}
                      onChange={() => toggleOne(item.uid)}
                      ariaLabel={`${item.fullName} für Übernahme auswählen`}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
