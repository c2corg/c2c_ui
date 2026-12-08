#!/bin/bash
# `npm run lint:changed`: the checks of `npm run lint:no-fix` (CI) on the files changed on this branch only, with the
# same ignore files: committed since the base (origin/master, or $LINT_BASE for a fork or another remote name), staged,
# unstaged and untracked. The type check is still the whole project's (an export renamed breaks its importers),
# incremental. With --fix, fixes instead of checking: ESLint first, then Prettier, as `npm run lint`. Needs bash.

fix=$([ "$1" = "--fix" ] && echo 1)
base=$(git merge-base "${LINT_BASE:-origin/master}" HEAD) || exit 1
mapfile -t files < <({ git diff --name-only --diff-filter=ACMR "$base"; git ls-files --others --exclude-standard; } | sort -u)
pick() { printf '%s\n' "${files[@]}" | grep -E "$1"; }
mapfile -t fmt < <(pick '\.(ts|js|mjs|json|css|md|html|vue)$')
mapfile -t style < <(pick '^src/.*\.(vue|css)$')
mapfile -t es < <(pick '^(src|e2e|tools)/.*\.(js|mjs|ts|vue)$|^[^/]+\.ts$')
mapfile -t md < <(pick '\.md$')

rc=0
[ ${#es[@]} -gt 0 ] && { npx eslint --no-warn-ignored ${fix:+--fix} "${es[@]}" || rc=1; }
[ ${#fmt[@]} -gt 0 ] && { npx prettier --ignore-unknown "$([ "$fix" ] && echo --write || echo --check)" "${fmt[@]}" || rc=1; }
[ ${#style[@]} -gt 0 ] && { npx stylelint --allow-empty-input ${fix:+--fix} "${style[@]}" || rc=1; }
[ ${#md[@]} -gt 0 ] && { npx markdownlint-cli2 ${fix:+--fix} "${md[@]}" "#node_modules" "#dist" || rc=1; }
npm run type-check || rc=1
exit $rc
