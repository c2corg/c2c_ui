#!/bin/sh
# The person behind a change is its author, Claude is credited with a Co-Authored-By trailer: refuses the commits
# authored by Claude <noreply@anthropic.com> and the generated branch names (claude/..., ccr-...) of Claude Code cloud
# sessions. The same script in each c2corg repository, with the same check on the pull requests.
#   check-authorship.sh commit   from the pre-commit hook
#   check-authorship.sh push     from the pre-push hook (its standard input), or from the pre-push stage of the
#                                pre-commit framework (PRE_COMMIT_* variables)

identity="Set your own git identity first. In a Claude Code cloud session: GIT_AUTHOR_NAME, GIT_AUTHOR_EMAIL,
GIT_COMMITTER_NAME and GIT_COMMITTER_EMAIL in the environment variables of your own cloud environment (not a shared
one: every session there would commit under your name). Never invent an identity, never skip the hooks."

check_branch() {
  case "$1" in
    claude/* | ccr-*)
      echo "Push refused: $1 is a generated branch name. Name the branch after the change:" >&2
      echo "  git branch -m <type>/<short-description>   (e.g. fix/mobile-menu-alignment)" >&2
      return 1
      ;;
  esac
}

# $@: the commits to check, as git log takes them.
check_commits() {
  claude=$(git log --format='%h %ae %s' "$@" | grep ' noreply@anthropic\.com ' || true)
  [ -z "$claude" ] && return 0
  echo "Push refused: commits authored by Claude <noreply@anthropic.com>:" >&2
  echo "$claude" | sed 's/ noreply@anthropic\.com / /; s/^/  /' >&2
  echo "$identity" >&2
  echo "Then give them your name: git rebase --exec 'git commit --amend --no-edit --reset-author' <base branch>" >&2
  return 1
}

case "$1" in
  commit)
    case "$(git var GIT_AUTHOR_IDENT)" in
      *'<noreply@anthropic.com>'*)
        echo "Commit refused: its author would be Claude <noreply@anthropic.com>." >&2
        echo "$identity" >&2
        exit 1
        ;;
    esac
    ;;
  push)
    status=0
    if [ -n "${PRE_COMMIT_TO_REF-}" ]; then
      check_branch "${PRE_COMMIT_REMOTE_BRANCH#refs/heads/}" || status=1
      if [ -n "${PRE_COMMIT_FROM_REF-}" ]; then
        check_commits "$PRE_COMMIT_FROM_REF..$PRE_COMMIT_TO_REF" --not --remotes || status=1
      else
        check_commits "$PRE_COMMIT_TO_REF" --not --remotes || status=1
      fi
    else
      while read -r _local_ref local_sha remote_ref remote_sha; do
        # A deleted branch: nothing to check.
        case "$local_sha" in *[!0]*) ;; *) continue ;; esac
        check_branch "${remote_ref#refs/heads/}" || status=1
        case "$remote_sha" in
          *[!0]*) check_commits "$remote_sha..$local_sha" --not --remotes || status=1 ;;
          *) check_commits "$local_sha" --not --remotes || status=1 ;;
        esac
      done
    fi
    exit $status
    ;;
  *)
    echo "usage: $0 commit|push" >&2
    exit 2
    ;;
esac
