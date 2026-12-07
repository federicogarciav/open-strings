import { Component, createContext, useContext, type ComponentType, type ReactNode } from 'react';
import { z } from 'zod';
import { useSettingsStore } from '../../storage';
import { TUNINGS, type Tuning, type TuningId } from '../../theory';

/** The lesson's own tuning, when its frontmatter sets one. Diagrams use it over the settings. */
export const LessonTuning = createContext<TuningId | undefined>(undefined);

/** The tuning a lesson diagram draws in: the lesson's own, or the one in the settings. */
export function useDiagramTuning(): Tuning {
  const lesson = useContext(LessonTuning);
  const settings = useSettingsStore((s) => s.settings.tuning);
  return TUNINGS[lesson ?? settings];
}

/**
 * Shown in place of a diagram whose props are wrong, in development only, so a writer sees the
 * problem straight away. A production build draws nothing instead (content:check stops bad props
 * from shipping).
 */
export function DiagramError({ name, message }: { name: string; message: string }) {
  if (!import.meta.env.DEV) return null;
  return (
    <div
      role="note"
      data-diagram-error={name}
      className="rounded-ui border border-error bg-surface p-3 text-caption text-error"
    >
      <p className="font-semibold">{`<${name}> can't be drawn`}</p>
      <pre className="mt-1 font-sans whitespace-pre-wrap">{message}</pre>
    </div>
  );
}

/** Catches what src/theory throws for props that pass the schema but have no answer. */
class DiagramBoundary extends Component<
  { name: string; children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    const { error } = this.state;
    return error ? (
      <DiagramError name={this.props.name} message={error.message} />
    ) : (
      this.props.children
    );
  }
}

/**
 * A lesson diagram with checked props. Authors write the props in MDX, so nothing about their
 * types is known until runtime: the schema checks them, and a bad set shows DiagramError.
 */
export function defineDiagram<S extends z.ZodType<object>>(
  name: string,
  schema: S,
  Render: ComponentType<z.infer<S>>,
) {
  function Diagram(props: Record<string, unknown>) {
    const result = schema.safeParse(props);
    if (!result.success)
      return <DiagramError name={name} message={z.prettifyError(result.error)} />;
    return (
      <DiagramBoundary name={name}>
        <Render {...(result.data as z.infer<S> & object)} />
      </DiagramBoundary>
    );
  }
  Diagram.displayName = name;
  return Diagram;
}
