import { TUNINGS, type TuningId } from '../../theory';
import { GuitarIcon } from '../../ui';

/** "Drop D" from "Drop D (D A D G B E)": the name without its notes. */
export const tuningShortName = (id: TuningId): string => TUNINGS[id].name.replace(/\s*\(.*\)$/, '');

/** The tuning a drill plays in (section 9: each drill uses the current tuning). */
export function TuningBadge({ tuning }: { tuning: TuningId }) {
  return (
    <span
      data-testid="tuning-badge"
      className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-ui border border-border bg-surface px-3 text-caption font-semibold text-text"
    >
      <GuitarIcon size={16} className="text-gold" />
      <span className="sr-only">Tuning: </span>
      {tuningShortName(tuning)}
    </span>
  );
}
