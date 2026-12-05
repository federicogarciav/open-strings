---
name: feature-start
description: Builds one Open Strings feature from docs/PLAN.md by its ID (F2.3 for one sub-feature, F2 for all of F2, C4 for a content unit). Writes tests first, implements, ticks the plan's boxes, and only finishes when every box for that ID is ticked. Use when the user runs /feature-start <ID>.
argument-hint: <feature-id e.g. F2.3>
disable-model-invocation: true
---

# Feature start: $ARGUMENTS

Recent history:
!`git log --oneline -5 2>/dev/null || echo "no commits yet"`

Working tree:
!`git status --short 2>/dev/null | head -20`

## Rules
- `docs/PLAN.md` is the source of truth. Do what the boxes say, no more. Extra ideas go in your final report, not the code.
- Tick a box only when it is done **and** you have evidence (a passing test you ran, a command output, a screenshot from a Playwright run). Never tick a box you skipped.
- Never reword, delete or weaken a box. If a box is wrong or impossible, ask Federico. If he agrees to a change, edit the box and add a row to the **Plan changes** table.
- Never skip, delete or loosen a test, coverage threshold or lint rule to get green. If a test looks wrong, explain why and ask.
- Boxes starting with **You:** are Federico's. Don't tick them; list them at the end.
- No commits, no pushes, no branches. `/ship-commit` does that.
- New dependency not named in the plan: say why before adding it.

## Checklist
Copy this into your first reply and keep it updated:

```
- [ ] 1 Load and arm the gate
- [ ] 2 Plan
- [ ] 3 Red: tests written and failing
- [ ] 4 Green: implementation
- [ ] 5 Tick boxes with evidence
- [ ] 6 Verify: npm run check (and check:full if needed)
- [ ] 7 Self-review
- [ ] 8 Close and report
```

## Steps

**1. Load and arm the gate**
- Find `$ARGUMENTS` in `docs/PLAN.md`. A sub-feature is a `#### <ID> ...` heading. A parent ID (`F2`) means every `#### F2.x` in order. A content ID like `C4` without a block: create it from the C1 template in section 13 first.
- Unknown ID: stop and list the valid IDs.
- Read every section named in the block's `Read:` line, plus section 10 (testing) and CLAUDE.md.
- Check dependencies: earlier sub-features in the same feature, and the features it builds on, should be `built` or `shipped`. If not, say which ones and ask before going on.
- Arm the Stop gate and mark progress:
  ```bash
  mkdir -p .claude/state && echo "$ARGUMENTS" > .claude/state/current-feature && rm -f .claude/state/blocked
  ```
  Set `Status: in progress` on each sub-feature you're building.

**2. Plan**
Explore the code you'll touch. Post a short plan: files to add or change, and each Tasks/Tests/Done-when box mapped to a concrete test or check. If the plan needs anything the boxes don't cover (scope, data model, new dependency), ask first. Otherwise go.

**3. Red**
Write the tests from the **Tests** boxes first, in the suite named (section 10 says where each suite lives). Run just those files and confirm they fail for the expected reason. A test that passes before the code exists is testing nothing: fix it.

**4. Green**
Implement the **Tasks** in small steps. Re-run the relevant test file after each step, not the whole suite. Follow CLAUDE.md (theory math only in `src/theory`, storage only through repositories, tokens not hex values, 44 px tap targets).

**5. Tick boxes**
Tick each box in `docs/PLAN.md` as it becomes true. For UI boxes, check it in a real browser through Playwright at 390x844 and in landscape.

**6. Verify**
Run `npm run check`. Also run `npm run check:full` if you touched UI flows, routing, the service worker, audio or content. Show the commands and a summary of the output (suite, passed, failed, coverage). Fix until green. If theory or engine code changed, run `npm run test:mutation` on those files. The score must be at least 75%.

**7. Self-review**
Read your own `git diff` and check:
- nothing outside this ID's scope changed
- no `.only`, `.skip`, `.todo` or commented-out tests
- no test deleted and no assertion loosened
- no hardcoded hex values, no `Math.random`, no direct `localStorage`
- every new function in `src/theory` or `src/engine` has a test
- no TODOs left in the code without a box for them

**8. Close and report**
- Every non-**You:** box for the ID must be ticked. The Stop hook won't let you finish otherwise.
- Set `Status: built`, then `rm -f .claude/state/current-feature`.
- Report in under 15 lines:
  - what you built
  - the test counts each suite added
  - the coverage on the touched modules
  - the **You:** boxes waiting for Federico
  - anything deferred or worth doing next
- Run the `humanizer` skill on the report (and on any prose you added to `docs/PLAN.md`) before posting it.
- End with: "Ready for `/ship-commit`."

## If you are truly blocked
This covers things like a missing credential, a decision only Federico can make, or a box that contradicts another box. In that case:

```bash
echo "<one-line reason>" > .claude/state/blocked
```

Then stop and ask Federico one clear question. Never use this to skip work that is just hard.
