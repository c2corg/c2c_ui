# ui (c2corg/c2c_ui)

The Vue.js frontend of camptocamp.org: Vue 3, Vue Router, Pinia, Bulma (CSS), TypeScript, Vite. Node: LTS (as CI).

## Layout

- `src/views`: pages, by domain; `src/components`; `src/stores` (Pinia); `src/js/vue-plugins/router.ts` (lazy routes).
- `src/assets/css`: global styles and Bulma ([README](src/assets/css/README.md)).
- `src/translations`: `<lang>.json`, synced from Transifex. `tools/`: scripts (each documents itself in its header).
- `e2e/`: Playwright tests against a local API ([README](e2e/README.md)). `docker/`: the production image (Nginx).
- Skills: `.github/skills/` (`.claude/skills` links to it).

## i18n

- Mark strings with `$gettext('msgid')` / `$gettext('msgid', 'msgctx')`, or `<span v-translate>` in templates.
- Whole sentences, values as placeholders: `$gettext('Printed on %{date}', { date })`, plurals with
  `$ngettext('%{n} day', '%{n} days', n)`, links or markup inside a sentence with `<translated-parts :message>` and
  a named slot per placeholder. Never build a sentence by concatenating translated fragments.
- `npm run messages:extract` writes `src/translations/c2corg_ui-client.pot`: never commit it, CI pushes it to Transifex.
- Translations only written in `<lang>.json` are erased by the next Transifex sync: see the `i18n-translate` skill.
  Never commit the `<lang>.json` files: translations go to Transifex, and the `retrieve-i18n` workflow brings them
  back in its "Update translations from transifex" pull request.
- A pull request that adds or changes messages comes with their translations (fr, de, it, es), without waiting to be
  asked: follow "With a pull request" in the `i18n-translate` skill. Transifex only knows the messages of `master`, so
  they are written before the merge, and uploaded after it. Without access to Transifex, ask the user for it. None of
  this blocks opening the pull request, but it must be done before the release.
- The build splits each `<lang>.json` into dictionaries keyed by message hashes, outside the JS bundles: a core one,
  which `index.html` requests with the app, and one per view, requested with its page. Wrap a new lazy view of the router
  in `translatedView()` (`tools/vite-plugin-translations.ts`, `src/js/translations.ts`, `src/js/view-translations.ts`).

## Dark mode

- The site has a light and a dark theme (`html[data-theme='dark']`): any design or CSS change must take both into
  account, and be checked in both in a browser before it is done.
- Use the color tokens (`--app-surface`, `--c2c-text`...), never a fixed color for a surface or its text, and set the
  background and the text color together: a fixed white background under the text of the theme is unreadable in dark.
  Which token to use: "The dark theme" in [src/assets/css/README.md](src/assets/css/README.md).

## Commands

- `npm ci`; `npm run serve` (dev server on :8080, on the production API by default: see the README for the backend).
- `npm run lint` fixes; `npm run lint:no-fix` checks (Prettier, Stylelint, ESLint, markdownlint, `type-check`).
  Markdown: 120 columns outside code blocks (`.markdownlint.json`, also what Codacy checks on the pull requests).
- `npm run lint:changed` (`-- --fix` to fix): the same checks on the branch's changed files only (the type check stays
  whole, incremental). Use it while working; `lint:no-fix` before a pull request. It diffs against `origin/master`:
  from a fork, or if the c2corg remote is not `origin`, set `LINT_BASE` (e.g. `LINT_BASE=upstream/master`). It is a
  bash script: on Windows, run it from Git Bash or WSL.
- `npm test` (Vitest, `*.spec.ts` next to the code); `npm run e2e` (Playwright, see [e2e/README.md](e2e/README.md)).
- Before a pull request, what CI runs: `npm run lint:no-fix && npm test && npm run build`.

## Pull requests

- Release: merge a pull request that only bumps the version (`npm version <level> --no-git-tag-version`, title
  `chore: release X.Y.Z`): the CI of `master` tags it, publishes the image and creates the GitHub release.
- Branch from `master`. Title `<type>(<scope>): ...`, types: feat, fix, docs, style, refactor, perf, test, chore,
  revert, i18n (`semantic-pull-request.yml`). Releases follow SemVer (`package.json` version = tag).
- Name branches after the change, `<type>/<short-description>` (e.g. `fix/mobile-more-menu-alignment`), never the
  generated `claude/...` or `ccr-...` names of Claude Code cloud sessions.
- Commits are authored by the person behind the change; a `Co-Authored-By: Claude` trailer is optional. The git
  hooks and the pull request check refuse a generated branch name and commits by `Claude <noreply@anthropic.com>`:
  rename the branch, or ask the person to set their identity (`docs/claude-code-cloud.md`). Never invent a git
  identity, never skip the hooks (`--no-verify`).
- Start the description from `.github/pull_request_template.md` (`gh pr create --body` ignores it) and keep its
  translation checkboxes up to date, also after the merge. Tick them when there is no new message.
- Open the pull request as a draft while still pushing to it, and mark it ready for review when done: CI and CodeQL
  do not run on drafts.

## Local API and demo database

The API with the anonymized dev database runs from a checkout of [v6_api](https://github.com/c2corg/v6_api): its dev
container, or the same stack from a terminal (README, "Without VS Code"), on `http://localhost:6543`. Then
`C2C_BACKEND=localhost npm run serve` (README). The production API answers HTTP 429 after many page loads in a row.
The e2e user: [e2e/README.md](e2e/README.md) (from another container: `python - development.ini < e2e/create-user.py`).

## Claude Code cloud sessions

- UI only: `.claude/settings.json` runs `npm ci` at startup (`tools/cloud-session-start.sh`).
- UI + API: attach both repositories to the session. Hooks don't run then: run `npm ci` here, and the v6_api README
  steps there (Docker is available).
- The environment (allowed domains, Navitia and Météo-France secrets, setup script):
  [docs/claude-code-cloud.md](docs/claude-code-cloud.md). The Transifex MCP server is a claude.ai connector.
- Running v6_api's stack (Docker daemon, Elasticsearch and certificate fixes) and pushing a branch (record
  `origin/<branch>`, or the stop hook reports it unpushed): [docs/claude-code-cloud.md](docs/claude-code-cloud.md).
- `gh pr` / `gh issue` (GraphQL) are blocked by the GitHub proxy: use `gh api`.

## Testing (lessons learned)

- **Worktrees need their own `node_modules`** (`npm ci`): a symlink to another checkout's makes Vite deny the files
  outside the root ("Denied ID .../node_modules/..."), and a few spec files fail for no reason.
- **Specs touching the screen store need `matchMedia`**: jsdom has none and `src/stores/screen.ts` calls it directly.
  Stub it by width with `vi.stubGlobal('matchMedia', ...)` (see `src/App.spec.ts`,
  `src/js/composables/side-menu.spec.ts`).
- **Screenshots at exact sizes**: see the `ui-screenshots` skill (the VS Code browser clamps the viewport).
- **Node version matters for specs**: `sessionStorage` is a global only on recent Node (Node 26 has it, Node 22 and
  24 do not). CI runs `lts/*`, where the spec passes, so a spec using it in the node environment fails locally with
  `ReferenceError: sessionStorage is not defined`. Check a failure against `origin/master` before blaming a
  dependency bump. Run the suite on Node 26, e.g. `npx -y -p node@26 -c 'node node_modules/vitest/vitest.mjs run'`,
  or stub the missing global as `src/stores/moderation-count.spec.ts` does.
- **Dependabot bumps that must move together**: `ag-grid-community` and `ag-grid-vue3` (one alone fails the type check),
  and `github/codeql-action` `init` and `analyze` (CodeQL refuses two versions in one workflow). Bump them in one pull
  request, or the lone dependabot pull request fails.
