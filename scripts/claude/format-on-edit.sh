#!/usr/bin/env bash
# PostToolUse hook for Edit|Write: runs Prettier on the edited file. Never blocks.
# Parses the hook JSON with Node, so jq isn't needed.
f="$(node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(String(JSON.parse(s).tool_input?.file_path??""))}catch{}})' 2>/dev/null)"
[ -n "$f" ] && npx --no-install prettier --write --ignore-unknown "$f" >/dev/null 2>&1
exit 0
