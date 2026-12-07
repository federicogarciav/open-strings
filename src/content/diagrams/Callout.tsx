import { defineDiagram } from './diagram';
import { calloutSchema as schema } from './schemas';

const TONE = {
  tip: { name: 'Tip', className: 'border-text', eyebrow: 'text-muted' },
  warn: { name: 'Watch out', className: 'border-error', eyebrow: 'text-error' },
} as const;

/** `<Callout tone="tip">`: a short aside, a tip or a warning. */
export const Callout = defineDiagram('Callout', schema, function CalloutView(p) {
  const tone = TONE[p.tone];
  return (
    <aside
      aria-label={tone.name}
      className={`rounded-ui border border-l-4 border-border bg-surface px-3 py-2 ${tone.className}`}
    >
      <p className={`text-caption font-semibold tracking-[0.12em] uppercase ${tone.eyebrow}`}>
        {tone.name}
      </p>
      <div className="text-body [&>p]:m-0">{p.children}</div>
    </aside>
  );
});
