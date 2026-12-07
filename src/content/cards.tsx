import { Children, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import type { LessonCard } from '../lesson/types';

/** A compiled MDX file's default export, as @mdx-js/rollup builds it. */
export type MdxContent = (props: { components?: Record<string, unknown> }) => ReactNode;

type CardProps = { title: string; children?: ReactNode };

/**
 * `<Card title="...">` in a lesson (docs/PLAN.md section 8). The player shows one card at a time
 * and draws the title itself, so it only reads these. Rendered anywhere else (the diagram gallery,
 * say) it draws a plain titled block.
 */
export function Card({ title, children }: CardProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-4">
      <h2 className="text-heading">{title}</h2>
      {children}
    </section>
  );
}

const isCard = (node: ReactNode): node is ReactElement<CardProps> =>
  isValidElement(node) && node.type === Card;

/**
 * The lesson's cards, read from its compiled MDX. The MDX function only builds elements (it has no
 * hooks), so calling it here is safe; each card's children render later, inside the player.
 */
export function cardsFromContent(
  Content: MdxContent,
  components: Record<string, unknown> = {},
): LessonCard[] {
  const tree = Content({ components: { ...components, Card } });
  const top =
    isValidElement<{ children?: ReactNode }>(tree) && tree.type === Fragment
      ? Children.toArray(tree.props.children)
      : [tree];
  const cards: LessonCard[] = [];
  for (const node of top) {
    if (typeof node === 'string' && node.trim() === '') continue;
    if (!isCard(node)) throw new Error('A lesson has content outside a <Card>, which never shows');
    const { title, children } = node.props;
    cards.push({ title, Body: () => <>{children}</> });
  }
  if (cards.length === 0) throw new Error('A lesson body has no cards');
  return cards;
}
