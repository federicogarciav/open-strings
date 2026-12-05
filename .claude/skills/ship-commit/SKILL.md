---
name: ship-commit
description: Ships built Open Strings work straight to main. Runs every test suite, checks the tests were not weakened, launches independent reviewer subagents in parallel to hunt bugs, verifies and fixes confirmed findings, then commits, pushes and watches CI. Use when the user runs /ship-commit, optionally with a feature ID.
argument-hint: [feature-id, optional]
disable-model-invocation: true
---

# Ship $ARGUMENTS

Branch and sync state:
!`git branch --show-current 2>/dev/null; git status --short --branch 2>/dev/null | head -25`

## Rules
- Solo trunk-based: work on `main` only. No branches, no PRs, no `--force`, no `--no-verify`, no history rewrites.
- Nothing gets committed unless every suite below is green.
- Reviewers report. You verify before you fix. Fix only confirmed findings, each with a failing test first.
- Don't change test config, thresholds or snapshots to get green. If one of them really needs to change, ask Federico.

## Checklist
Copy this into your first reply and keep it updated:

```
- [ ] 1 Scope
- [ ] 2 Preconditions
- [ ] 3 Full suite
- [ ] 4 Test integrity
- [ ] 5 Parallel review
- [ ] 6 Verify and fix
- [ ] 7 Re-verify
- [ ] 8 Commit
- [ ] 9 Push and watch CI
- [ ] 10 Report
```

## Steps

**1. Scope**
- If an ID was given, ship that ID.
- Otherwise ship every sub-feature in `docs/PLAN.md` with `Status: built`.
- Run `git fetch` and make sure you are on `main`. If `main` is behind `origin/main`, run `git pull --rebase` first.
- If nothing is built and the tree is clean, say so and stop.

**2. Preconditions**
- Every non-**You:** box for each ID in scope must be ticked. Check with `CLAUDE_PROJECT_DIR=. scripts/claude/feature-gate.sh <ID>`.
- If any box is open, stop and tell Federico to run `/feature-start <ID>`.
- Make sure the diff contains only files that belong to those IDs. Ask about anything else.

**3. Full suite**
- Run `npm run check:full`.
- If `src/theory` or `src/engine` changed, also run `npm run test:mutation`. The score must be at least 75%.
- Everything must be green before review. If something fails and the fix is clearly small and in scope, fix it. Otherwise stop and report.

**4. Test integrity**
Run `git diff HEAD -- '*.test.*' 'e2e/**' vitest.* playwright.* stryker.* lighthouserc.json package.json` and `git diff HEAD --stat`. Flag any of these:
- a test file deleted, or the number of `it(`/`test(` calls going down
- `.only`, `.skip`, `.todo`, `.fails`, or tests commented out
- assertions removed or loosened, or tautologies like `expect(true)`
- thresholds or budgets lowered, or files excluded from coverage
- snapshot or screenshot baselines changed without a matching UI change

Each flag needs a clear reason in the commit body. Otherwise revert it.

**5. Parallel review**
- Launch these subagents **in parallel, in a single message**, each with the diff range (`git diff origin/main`) and the IDs in scope:
  - `spec-reviewer`
  - `bug-hunter`
  - `test-auditor`
  - `ux-reviewer` (only if UI files changed)
  - `theory-reviewer` (only if `src/theory`, generators or `content/` changed)
- Ask each one for findings as `severity (critical/high/medium/low) | confidence 0-100 | file:line | problem | suggested fix`, capped at 10.

**6. Verify and fix**
- Drop findings below 80 confidence unless they are critical.
- For each finding left, confirm it by reading the code or, better, by writing a test that fails because of it. Unconfirmed findings are dropped and listed as such.
- Fix the confirmed findings, smallest change first. The new test stays in the suite.
- Don't fix style nits or speculative refactors. List them in the report.

**7. Re-verify**
If anything changed after step 3, run `npm run check:full` again (plus the mutation run if it applies). It must be green.

**8. Commit**
- Set `Status: shipped` on each ID in `docs/PLAN.md`.
- Make one commit per sub-feature when the files separate cleanly (`git add <paths>`). Otherwise make one commit for all of them.
- Use Conventional Commits with the ID, for example `feat(F3.2): degree-colored fretboard markers`. Content units use `content(C4): intervals unit`.
- The commit body covers:
  - the boxes completed
  - the test counts per suite
  - the review findings that were fixed
  - the reason for any integrity flags
- The Lefthook pre-commit hook must pass. Never bypass it.

**9. Push and watch CI**
- Run `git push origin main`. The pre-push hook runs `npm run check`.
- Then run `gh run watch "$(gh run list --branch main --limit 1 --json databaseId -q '.[0].databaseId')" --exit-status`.
- If CI fails:
  - If the fix is obvious and small, fix forward and push again.
  - Otherwise run `git revert <sha>`, push, and report.
- Main must end green.

**10. Report**
Keep it under 15 lines and cover:
- the commits, with their SHAs and IDs
- the suite results
- review findings: fixed, dropped and deferred
- the **You:** boxes still open
- the live URL
- the next ID in the plan

Run the `humanizer` skill on the report and the commit messages before posting or committing.
