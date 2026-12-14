---
name: dependabot
description: Merge the open dependabot pull requests whose checks are green, and coalesce the others (failing, pending, conflicting) into one pull request that fixes what the bumps break. Use when asked to process, merge or clean up the dependabot PRs.
---

# Dependabot pull requests

Scope: open pull requests authored by `dependabot[bot]`. `gh pr` and GraphQL are blocked by the GitHub proxy: use
`gh api` (REST) only.

## 1. Merge the green ones

```sh
python3 .github/skills/dependabot/merge-green.py            # dry run (default)
python3 .github/skills/dependabot/merge-green.py --merge    # really merge
```

- A PR is green only if every check run completed with `success`, `neutral` or `skipped` and every commit status is
  `success`. Pending, failing or missing checks make it non-green.
- PRs are merged one at a time with the method the repository allows (it reads `allow_*_merge`: this repository
  allows **merge commits only**, `merge_method=squash` answers HTTP 405). The head SHA is passed to the merge call,
  so a PR rebased meanwhile is not merged unchecked.
- `mergeable` is computed lazily (`null` at first): the script polls until it is set, before each merge.
- Each merge can make the next PRs conflict in `package-lock.json`. Conflicting PRs get a `@dependabot rebase`
  comment (with `--merge` only) and are listed as non-green.
- stdout is the JSON list of non-green PRs (`number`, `title`, `sha`, `reason`), progress is on stderr.

## 2. Coalesce the others

1. `git checkout -b chore/deps-coalesce origin/master` (after the merges; branch names are `<type>/<description>`).
2. Apply every bump: `npm install --save-exact <pkg>@<version>` (the repository pins exact versions: without
   `--save-exact` npm writes `^x.y.z`; check `git diff package.json`). GitHub Actions and Docker bumps: edit
   `.github/workflows/*` and `docker/*`.
3. `npm ci && npm run lint:no-fix && npm test && npm run build`, fix what the bumps break. If one bump cannot be
   fixed, drop it and say so in the pull request.
4. One commit, one pull request titled `chore(deps): ...`, with a `Supersedes #N` line per dependabot PR (they
   close when their change reaches `master`, or close them by hand).

## Lessons learned

- Squash merge is disabled here: use the merge method, not `merge_method=squash`.
- Right after a merge, other PRs are conflicting on `package-lock.json`: asking dependabot to rebase is cheap, but
  its answer takes minutes, hence the coalescing pull request.
- vue-router 5.5.3 warns `VUE_ROUTER_R0122` when a param is `undefined`, and the test setup turns warnings into
  failures: pass `null` to remove an optional param (`Markdown.vue`).
