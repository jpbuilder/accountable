#!/bin/sh
# Claude Code Stop hook: when the agent finishes a turn, run `npm run check:quick`. On a failure,
# exit 2 so the output goes back to the agent to fix. It blocks once only: when the agent is
# already continuing because of this hook (stop_hook_active), it lets the agent stop, so it
# cannot loop forever.
input=$(cat)
active=$(printf '%s' "$input" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(String(JSON.parse(s).stop_hook_active===true))}catch{process.stdout.write("false")}})')
if [ "$active" = "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-$(dirname "$0")/../..}" || exit 0
if output=$(npm run check:quick 2>&1); then
  exit 0
fi

{
  echo "npm run check:quick failed. Fix the cause without weakening any rule, then finish."
  echo "Last lines of the output:"
  printf '%s\n' "$output" | tail -n 60
} >&2
exit 2
