#!/bin/bash
# SessionStart hook (.claude/settings.json), in Claude Code cloud sessions only: installs the dependencies when the
# lock file changed, and warns about a generated branch name or a git identity that would make Claude the author of the
# commits (the git hooks refuse both). Hooks don't run in sessions with several repositories: see AGENTS.md.

[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 1

hashes=node_modules/.cloud-session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  npm ci --no-audit --no-fund && sha256sum package.json package-lock.json > "$hashes"
fi

case "$(git branch --show-current)" in
  claude/* | ccr-*)
    echo "The branch of this session has a generated name: rename it after the change before the first push," \
      "git branch -m <type>/<short-description> (AGENTS.md)."
    ;;
esac
case "$(git var GIT_AUTHOR_IDENT)" in
  *'<noreply@anthropic.com>'*)
    echo "Git would make Claude the author of the commits, which the git hooks refuse: ask the person to set" \
      "GIT_AUTHOR_* and GIT_COMMITTER_* in their own cloud environment (docs/claude-code-cloud.md)." \
      "Never invent an identity, never skip the hooks."
    ;;
esac
exit 0
