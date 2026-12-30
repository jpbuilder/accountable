# Review policy

Every change is reviewed against this policy before it merges. The reviewer reports its findings and doesn't change any code.

## Passes

Make a separate pass over every change for each of these:

- **Bugs:** the code does what it's meant to, including when something goes wrong. Check that delayed work, such as a timer or a server reply, can't land after a newer action and undo it. This caused the pipeline's overlapping moves on the MVP and the list search sending the page back on dark mode.
- **Security:** no secrets or personal data are exposed, and nobody can do what they shouldn't. For each setting that holds a secret, check what is printed or raised when its value is badly written, not only when it is right.
- **Matches the spec and plan.md:** the change does what the spec (`docs/spec.md` and the area files in `docs/specs/` that the change touches) and its own `docs/changes/<branch name>/plan.md` say, with nothing missing and nothing extra.
- **Described by the spec:** flag any code that neither `docs/spec.md` nor an area file in `docs/specs/` describes, and any area file the change affects but leaves out of date. Use the index in `docs/spec.md` to find the right file.
- **Follows STANDARDS.md:** the change follows the coding standards in `docs/STANDARDS.md`.

## Important

An Important finding must be fixed before the change merges. A finding is Important if the change breaks behavior that should work, leaks data or breaks a rule in AGENTS.md.

## Nits

A nit is a small point, such as style or naming, that doesn't block the merge. Report at most five per review.