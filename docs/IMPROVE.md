# Improve the harness

Run this at Deploy, after the review fixes and before the merge.

1. Look at what went wrong on this change: the review's findings, what the person corrected and what the checks caught. Read the change's entry in `docs/STATUS.md`, the commits on the branch (`git log main..HEAD`), any uncommitted review fixes (`git diff`), and the plan's Risks.
2. Record them in the change's entry in `docs/STATUS.md`: each review finding with its fix, and each failure the checks caught. The review is otherwise only in the chat, and the next round needs it to see what happened twice.
3. For a mistake that has happened twice, compare with earlier changes' entries in `docs/STATUS.md`, then add the correction to AGENTS.md or docs/REVIEW.md, or suggest a change to docs/STANDARDS.md for the person to make. If a tool can catch it, add it to the checks instead.
4. Remove anything out of date.
5. Improve this file, so that the next round makes a better change. Keep this as the last step.
