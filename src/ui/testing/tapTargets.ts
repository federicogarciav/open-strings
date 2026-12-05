// Test helper: every interactive element must be at least 44x44 px (docs/PLAN.md section 7).

export const MIN_TAP = 44;

const INTERACTIVE =
  'button, a[href], input, select, textarea, [role="button"], [role="tab"], [tabindex]:not([tabindex="-1"])';

/** Interactive elements inside `root` that are visible but smaller than 44x44, as readable strings. */
export function smallTapTargets(root: ParentNode): string[] {
  return [...root.querySelectorAll<HTMLElement>(INTERACTIVE)]
    .filter((el) => el.getClientRects().length > 0)
    .map((el) => ({ el, rect: el.getBoundingClientRect() }))
    .filter(({ rect }) => rect.width < MIN_TAP || rect.height < MIN_TAP)
    .map(({ el, rect }) => {
      const name = el.getAttribute('aria-label') ?? el.textContent?.trim() ?? el.tagName;
      return `${el.tagName.toLowerCase()} "${name}" is ${rect.width}x${rect.height}`;
    });
}

/** How many interactive elements `root` has, so a check can't pass by finding none. */
export function countTapTargets(root: ParentNode): number {
  return [...root.querySelectorAll<HTMLElement>(INTERACTIVE)].filter(
    (el) => el.getClientRects().length > 0,
  ).length;
}
