#!/usr/bin/env bash
# PreToolUse hook for Bash and PowerShell: blocks commands that break the solo trunk-based flow
# or touch secret files (.env*, keys, secrets/).
set -uo pipefail
INPUT="$(cat)"
if command -v jq >/dev/null 2>&1; then
  CMD="$(printf '%s' "$INPUT" | jq -r '.tool_input.command // ""' 2>/dev/null)"
else
  CMD="$(printf '%s' "$INPUT" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(String(JSON.parse(s).tool_input?.command??""))}catch{}})' 2>/dev/null)"
fi
deny() { echo "Blocked by bash-guard: $1" >&2; exit 2; }
[[ "$CMD" =~ --no-verify ]]                                  && deny "--no-verify skips the git hooks. Fix the failure instead."
[[ "$CMD" =~ git[[:space:]]+push.*(--force|[[:space:]]-f([[:space:]]|$)) ]] && deny "no force pushes to main. Use git revert."
[[ "$CMD" =~ git[[:space:]]+(checkout[[:space:]]+-b|switch[[:space:]]+-c|branch[[:space:]]+[^-[:space:]]) ]] && deny "work happens on main only (no branches)."
[[ "$CMD" =~ git[[:space:]]+(reset[[:space:]]+--hard[[:space:]]+origin|rebase[[:space:]]+-i|commit[[:space:]].*--amend) ]] && deny "no history rewrites on main."
# Secret files: shell access to .env*, keys and secrets/ (Read/Edit deny rules don't cover the shell).
SCMD="${CMD//.env.example/}"
[[ "$SCMD" =~ (^|[[:space:]/\\\'\"=\<\>])\.env(\.[A-Za-z0-9_-]+)?([[:space:]\'\";|\&\)\>]|$) ]] && deny "no shell access to .env files. Ask Federico if a value is needed."
[[ "$SCMD" =~ [A-Za-z0-9_-]\.(pem|p12|pfx)([[:space:]\'\";|\&\)]|$) || "$SCMD" =~ id_(rsa|ed25519|ecdsa) ]] && deny "no shell access to key files."
[[ "$SCMD" =~ (^|[[:space:]/\'\"])secrets/ ]] && deny "no shell access to secrets/."
[[ "$SCMD" =~ (^|[[:space:];|\&])(printenv|env[[:space:]]*($|[;|\&])|Get-ChildItem[[:space:]]+[Ee]nv:|gci[[:space:]]+[Ee]nv:|dir[[:space:]]+[Ee]nv:) ]] && deny "don't dump environment variables."
exit 0
