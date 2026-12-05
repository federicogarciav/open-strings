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
# Other ways to say the same two things. Quoted text (commit messages) is not a flag, so drop it first.
QUOTED="\"[^\"]*\"|'[^']*'"
BARE="$CMD"
while [[ "$BARE" =~ $QUOTED ]]; do BARE="${BARE/"${BASH_REMATCH[0]}"/_}"; done
SEG=$'[^;|&\n]' # stays within one command of a chain
GIT='git([[:space:]]+-[cC][[:space:]]+[^[:space:]]+)*[[:space:]]+'
SHORT_N="${GIT}commit(${SEG}*)?[[:space:]]-[a-zA-Z]*n[a-zA-Z]*([[:space:];|&)]|$)"
HOOKS_OFF='(^|[[:space:];|&])([$]env:)?LEFTHOOK[[:space:]]*=[[:space:]]*["'\'']?(0|false)'
HOOKS_PATH="(-c[[:space:]]+core\.hookspath=|git[[:space:]]+config${SEG}*core\.hookspath[[:space:]]+[^[:space:];|&-])"
PLUS_REF="git[[:space:]]+push${SEG}*[[:space:]][\"']?[+][^[:space:]]"
[[ "$BARE" =~ $SHORT_N ]]                                    && deny "git commit -n skips the git hooks. Fix the failure instead."
[[ "$CMD" =~ $HOOKS_OFF ]]                                   && deny "LEFTHOOK=0 skips the git hooks. Fix the failure instead."
shopt -s nocasematch
[[ "$BARE" =~ $HOOKS_PATH ]]                                 && deny "core.hooksPath skips the git hooks."
shopt -u nocasematch
[[ "$CMD" =~ $PLUS_REF ]]                                    && deny "a +refspec is a force push. Use git revert."
[[ "$CMD" =~ git[[:space:]]+(checkout[[:space:]]+-b|switch[[:space:]]+-c|branch[[:space:]]+[^-[:space:]]) ]] && deny "work happens on main only (no branches)."
[[ "$CMD" =~ git[[:space:]]+(reset[[:space:]]+--hard[[:space:]]+origin|rebase[[:space:]]+-i|commit[[:space:]].*--amend) ]] && deny "no history rewrites on main."
# Secret files: shell access to .env*, keys and secrets/ (Read/Edit deny rules don't cover the shell).
SCMD="${CMD//.env.example/}"
[[ "$SCMD" =~ (^|[[:space:]/\\\'\"=\<\>])\.env(\.[A-Za-z0-9_*?-]+)?([[:space:]\'\";|\&\)\>*?]|$) ]] && deny "no shell access to .env files. Ask Federico if a value is needed."
# Windows paths: either separator, any case.
SLASHED="${SCMD//\\//}"
shopt -s nocasematch
[[ "$SLASHED" =~ [A-Za-z0-9_*-]\.(pem|key|p12|pfx)([[:space:]\'\";|\&\)]|$) || "$SLASHED" =~ id_(rsa|ed25519|ecdsa) ]] && deny "no shell access to key files."
[[ "$SLASHED" =~ (^|[[:space:]/\'\"])secrets/ ]] && deny "no shell access to secrets/."
shopt -u nocasematch
[[ "$SCMD" =~ (^|[[:space:];|\&])(printenv|env[[:space:]]*($|[;|\&])|Get-ChildItem[[:space:]]+[Ee]nv:|gci[[:space:]]+[Ee]nv:|dir[[:space:]]+[Ee]nv:) ]] && deny "don't dump environment variables."
exit 0
