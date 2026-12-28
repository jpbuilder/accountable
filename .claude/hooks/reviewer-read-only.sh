#!/bin/sh
# Claude Code PreToolUse hook for the reviewer subagent: let its Bash run only commands that
# read. Every command in a pipeline or list must be on the allowed list, git only with
# subcommands that read, and no output redirection to a file. It still allows searching
# (grep, rg, git grep, git show), or reviews miss things.
input=$(cat)
reason=$(printf '%s' "$input" | node -e '
let s = "";
process.stdin.on("data", (d) => (s += d)).on("end", () => {
  let data;
  try { data = JSON.parse(s); } catch { return; }
  if (data.tool_name !== "Bash") return;
  const cmd = String((data.tool_input || {}).command || "");
  const allowed = new Set(["cat", "head", "tail", "grep", "rg", "ls", "find", "wc", "sort", "uniq",
    "cut", "tr", "diff", "pwd", "echo", "printf", "sed", "nl", "file", "stat", "tree", "basename", "dirname", "true"]);
  const gitRead = new Set(["diff", "log", "show", "grep", "status", "branch", "blame", "ls-files",
    "ls-tree", "rev-parse", "merge-base", "shortlog", "describe", "cat-file", "rev-list", "name-rev", "whatchanged"]);
  // Blank out quoted text first, so a | or > inside a grep pattern is not read as shell syntax.
  // Command substitution inside double quotes still runs, so check for it before blanking.
  // (\x27 is a single quote: this script sits inside a single-quoted shell string.)
  const noSingle = cmd.replace(/\x27[^\x27]*\x27/g, "\x27\x27");
  if (/[`]|\$\(/.test(noSingle)) { process.stdout.write("command substitution"); return; }
  const unquoted = noSingle.replace(/"(\\.|[^"\\])*"/g, "\"\"");
  // Redirection to a file (allow 2>&1 and >/dev/null).
  const stripped = unquoted.replace(/\d?>&\d/g, "").replace(/\d?>\s*\/dev\/null/g, "");
  if (/>/.test(stripped)) { process.stdout.write("output redirection to a file"); return; }
  const parts = stripped.split(/\|\||&&|[|;&\n]/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const words = part.split(/\s+/).filter((w) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(w));
    const [prog, ...rest] = words;
    if (!prog) continue;
    if (prog === "cd") continue;
    if (prog === "git") {
      const sub = rest.find((w) => !w.startsWith("-"));
      if (!gitRead.has(sub)) { process.stdout.write(`git ${sub || ""} (only git commands that read are allowed)`); return; }
      if (sub === "branch" && rest.some((w) => /^-(d|D|m|M|c|C|-delete|-move|-copy|f|-force)$/.test(w))) {
        process.stdout.write("git branch with a flag that changes branches"); return;
      }
      continue;
    }
    if (!allowed.has(prog)) { process.stdout.write(`${prog} (not on the read-only list)`); return; }
    if (prog === "sed" && rest.some((w) => /^-[a-zA-Z]*i/.test(w) || w === "--in-place")) { process.stdout.write("sed -i"); return; }
    if (prog === "find" && rest.some((w) => /^-(delete|exec|execdir|ok|okdir|fprint|fprintf|fls)$/.test(w))) { process.stdout.write(`find ${rest.find((w) => /^-(delete|exec|execdir|ok|okdir|fprint|fprintf|fls)$/.test(w))}`); return; }
    if (prog === "sort" && rest.some((w) => /^-o|^--output/.test(w))) { process.stdout.write("sort -o"); return; }
  }
});')
if [ -n "$reason" ]; then
  echo "Blocked for the reviewer: $reason. The reviewer only reads; report the finding instead." >&2
  exit 2
fi
exit 0
