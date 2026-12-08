import { INTERVAL_NAMES, interval, intervalLongName } from '../../theory';
import { defineDiagram } from './diagram';
import { intervalTableSchema as schema } from './schemas';

/** One name per half step: the tritone is listed as the augmented 4th. */
const EVERY_HALF_STEP = INTERVAL_NAMES.filter((n) => n !== 'd5');

/**
 * `<IntervalTable />`: interval names by the half steps they span, smallest first, counted by
 * src/theory. `intervals` picks the rows.
 */
export const IntervalTable = defineDiagram('IntervalTable', schema, function IntervalTableView(p) {
  const rows = (p.intervals ?? EVERY_HALF_STEP)
    .map((name) => ({ name, halfSteps: interval(name).semitones }))
    .sort((a, b) => a.halfSteps - b.halfSteps);
  return (
    <table className="w-full border-collapse rounded-ui bg-surface text-body">
      <caption className="sr-only">{p.label ?? 'Intervals by half steps'}</caption>
      <thead>
        <tr className="text-caption text-muted">
          <th scope="col" className="w-28 px-3 py-1 text-right font-semibold">
            Half steps
          </th>
          <th scope="col" className="px-3 py-1 text-left font-semibold">
            Interval
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name} className="border-t border-border">
            <td className="px-3 py-1 text-right font-semibold tabular-nums">{r.halfSteps}</td>
            <td className="px-3 py-1">{intervalLongName(r.name)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
});
