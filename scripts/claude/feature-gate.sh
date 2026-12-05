#!/usr/bin/env bash
# Stop hook + helper. Lists unchecked boxes for a feature ID in docs/PLAN.md.
#   As a Stop hook: reads the ID from .claude/state/current-feature; exits 2 (blocks) while boxes are open.
#   As a helper:   feature-gate.sh F2.3   -> prints open boxes, exits 1 if any.
# Boxes starting with **You:** are ignored (Federico ticks those).
set -uo pipefail
ROOT="${CLAUDE_PROJECT_DIR:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
PLAN="$ROOT/docs/PLAN.md"
STATE="$ROOT/.claude/state"
MODE=helper
ID="${1:-}"

if [ -z "$ID" ]; then
  MODE=hook
  cat >/dev/null 2>&1 || true                       # consume hook JSON on stdin
  [ -f "$STATE/current-feature" ] || exit 0         # no active feature: allow stop
  [ -f "$STATE/blocked" ] && exit 0                 # honest blocker recorded: allow stop
  ID="$(tr -d '[:space:]' < "$STATE/current-feature")"
fi
[ -f "$PLAN" ] || exit 0

# An ID with no heading has no boxes to find, which must not read as "all ticked".
if ! awk -v id="$ID" '/^#### / && ($2 == id || index($2, id ".") == 1) { found = 1 } END { exit !found }' "$PLAN"; then
  MSG="docs/PLAN.md has no \"#### $ID\" heading, so its boxes cannot be checked. Use the ID exactly as the plan writes it."
  if [ "$MODE" = hook ]; then echo "$MSG" >&2; exit 2; else echo "$MSG"; exit 1; fi
fi

OPEN="$(awk -v id="$ID" '
  /^#### / { h=$2; insec = (h == id || index(h, id ".") == 1); next }
  /^#{1,3} / { insec = 0 }
  insec && /^- \[ \]/ && $0 !~ /\*\*You:\*\*/ { print }
' "$PLAN")"

if [ -n "$OPEN" ]; then
  MSG="Feature $ID still has unchecked boxes in docs/PLAN.md:
$OPEN
Finish them with evidence and tick them. If you are truly blocked, write the reason to .claude/state/blocked and ask Federico."
  if [ "$MODE" = hook ]; then echo "$MSG" >&2; exit 2; else echo "$MSG"; exit 1; fi
fi
[ "$MODE" = helper ] && echo "All boxes for $ID are ticked."
exit 0
