# Open Strings
Phone-first PWA to learn guitar theory and the fretboard. Plan and source of truth: docs/PLAN.md.

## Workflow
- Build with `/feature-start <ID>`, ship with `/ship-commit`. Work on `main` only; no branches, no PRs.
- Tests first (red/green). Never skip, delete or weaken a test or threshold to get green.

## Rules
- TypeScript strict. No `any` without a comment explaining why.
- `src/theory` is pure and framework-free. All note/fret math goes through it. Never hand-compute positions in UI or content.
- Storage only via repositories in `src/storage`. No direct `localStorage`.
- Randomness only via `src/engine/rng.ts` (seeded).
- Mobile first: 390x844 portrait and 844x390 landscape. Min tap target 44 px.
- Design tokens and degree colors from docs/PLAN.md section 7. No raw hex values outside the tokens file.
- Right-handed fretboard: nut left, high e on top, string 1 = high e.
- Run the `humanizer` skill (`.claude/skills/humanizer`) on anything written for Federico to read before he sees it: replies and reports, docs and `docs/PLAN.md` text, commit messages, lesson content. It changes prose only, never code, commands, paths or data.
- Don't add dependencies the plan doesn't name without saying why.
- No secrets or real personal data anywhere (code, tests, content, fixtures, commits). Use `user@example.com`-style placeholders and `import.meta.env` for config. Never read or write `.env*`, keys or `secrets/`. `secret-guard.mjs` blocks this; don't work around it, ask Federico.

## Commands
- `npm run dev`
- `npm run check` (fast: types, lint, unit, component, content)
- `npm run check:full` (check + build + e2e + a11y + offline + Lighthouse)
- `npx vitest run path/to/file.test.ts` (one file)
- `npx playwright test e2e/file.spec.ts --project=iphone-portrait` (one e2e)
- `npm run test:mutation`
