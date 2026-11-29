#!/bin/sh
# Claude Code PreToolUse hook: block any edit to .env (and .env.*, except .env.example), which
# holds the real secrets and is git-ignored. It covers the file tools by path, and Bash commands
# that name a .env file alongside a command or operator that writes.
input=$(cat)
reason=$(printf '%s' "$input" | node -e '
let s = "";
process.stdin.on("data", (d) => (s += d)).on("end", () => {
  let data;
  try { data = JSON.parse(s); } catch { return; }
  const tool = data.tool_name || "";
  const args = data.tool_input || {};
  const isEnv = (p) => {
    const name = String(p).split(/[\\/]/).pop();
    return name === ".env" || (name.startsWith(".env.") && name !== ".env.example");
  };
  if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) {
    const p = args.file_path || args.notebook_path || "";
    if (p && isEnv(p)) process.stdout.write(`${tool} on ${p}`);
  } else if (tool === "Bash") {
    const cmd = String(args.command || "");
    const names = cmd.match(/(^|[\s"'\''=\/<>])\.env(\.[\w.-]+)?(?=$|[\s"'\'';|&)<>])/g) || [];
    const touchesEnv = names.some((n) => isEnv(n.replace(/^[\s"'\''=\/<>]/, "")));
    const writes = /(>>?|\btee\b|\bsed\s+-i|\bperl\s+-[a-z]*i|\bmv\b|\bcp\b|\brm\b|\btruncate\b|\bchmod\b|\bln\b|\bdd\b|\binstall\b|\bwriteFile|\bopen\()/.test(cmd);
    if (touchesEnv && writes) process.stdout.write("a Bash command that writes to a .env file");
  }
});')
if [ -n "$reason" ]; then
  echo "Blocked: $reason. .env holds the real secrets; only the owner edits it." >&2
  exit 2
fi
exit 0
