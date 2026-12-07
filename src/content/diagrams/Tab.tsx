import { defineDiagram } from './diagram';
import { tabSchema as schema, tabLines as lines } from './schemas';

/** `<Tab text={...}>`: a few bars of tab, drawn as written. */
export const Tab = defineDiagram('Tab', schema, function TabView(p) {
  return (
    <pre
      role="img"
      aria-label={p.label ?? 'Guitar tab'}
      className="overflow-x-auto rounded-ui border border-border bg-surface p-3 font-mono text-caption leading-snug"
    >
      {lines(p.text).join('\n')}
    </pre>
  );
});
