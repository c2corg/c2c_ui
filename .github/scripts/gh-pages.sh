#!/usr/bin/env bash
# Publishes the previews of https://c2corg.github.io/c2c_ui/<folder>/ on the gh-pages branch, for ci.yml,
# gh-pages-fork-preview.yml and gh-pages-cleanup.yml. Run it from a checkout of gh-pages:
#   gh-pages.sh deploy <folder> <site dir> <message>  deploys the build in <site dir> to <folder>
#   gh-pages.sh remove <folder> <message>             removes <folder>
#   gh-pages.sh comment <folder> <sha>                comments the preview URL on pull request $PR
#   gh-pages.sh pending <folder> <sha> <run url>     comments the link to approve the deploy on pull request $PR
#   gh-pages.sh sweep                                 removes the folders of no open pull request, but master
# For a pull request, deploy, comment and pending read $PR, $REPO and $GH_TOKEN (gh); sweep reads $REPO and $GH_TOKEN.
set -euo pipefail

pr_state() {
  gh pr view "$PR" --repo "$REPO" --json state --jq .state
}

# gh-pages is kept as a single parentless commit holding the current site: one commit per deploy made the repository
# ~1 GB to clone (#5084). It is force-pushed with a lease on the commit we started from, so another deploy or clean-up
# pushed meanwhile (each in its own folder) is never overwritten: start again from it and redo this folder only. No
# rebase: two deploys of the same folder rewrite the same hashed assets
publish() { # $1: folder, $2: commit message, $3: the build to deploy, none to remove the folder
  local folder=$1 message=$2 site=${3-} base commit attempt
  case $folder in '' | .* | */* | *..*)
    echo "::error::Invalid preview folder: '$folder'"
    return 1
    ;;
  esac
  for attempt in 1 2 3 4 5; do
    base=$(git rev-parse HEAD)
    rm -rf -- "$folder"
    [ -z "$site" ] || cp -R "$site" "$folder"
    # no Jekyll: it hides the files starting with "_", like Vite's _plugin-vue_export-helper chunk
    touch .nojekyll
    git add -A .
    # nothing to commit: unchanged build (e.g. a pull request touching only CI config), or no folder to remove
    git diff --cached --quiet && return 0
    commit=$(git commit-tree "$(git write-tree)" -m "$message")
    if git push --force-with-lease=gh-pages:"$base" origin "$commit:refs/heads/gh-pages"; then
      git reset -q --hard "$commit"
      return 0
    fi
    sleep $((attempt * 5))
    git fetch origin gh-pages
    git reset -q --hard origin/gh-pages
  done
  return 1
}

# A single comment per pull request, found by its marker and updated by later runs
marker='<!-- gh-pages-preview -->'
upsert_comment() { # $1: the text below the marker
  [ "$(pr_state)" = OPEN ] || return 0
  local body="$marker
$1" id
  id=$(gh api --paginate "repos/$REPO/issues/$PR/comments" \
    --jq ".[] | select(.user.login == \"github-actions[bot]\" and (.body | startswith(\"$marker\"))) | .id" | head -n 1)
  if [ -n "$id" ]; then
    gh api --method PATCH "repos/$REPO/issues/comments/$id" -f body="$body" > /dev/null
  else
    gh api --method POST "repos/$REPO/issues/$PR/comments" -f body="$body" > /dev/null
  fi
}

git config user.email "action@github.com"
git config user.name "GitHub Action"

# Listed after the checkout of gh-pages: a folder found there was deployed for a pull request opened before, so one
# missing from the list is closed. A failed listing fails the job (set -e) before anything is removed
sweep() {
  local open folder
  # the folder names of ci.yml: pr-<number> for a fork, else the branch with its "/" replaced by "-"
  open=$(gh api --paginate "repos/$REPO/pulls?state=open&per_page=100" \
    --jq '.[] | if .head.repo.full_name == .base.repo.full_name then .head.ref | gsub("/"; "-")
      else "pr-\(.number)" end')
  for folder in */; do
    folder=${folder%/}
    if [ "$folder" != master ] && ! grep -qxF -- "$folder" <<< "$open"; then
      publish "$folder" "Remove $folder preview"
    fi
  done
}

case $1 in
deploy)
  publish "$2" "$4" "$3"
  # the pull request closed since its deploy started (e.g. while waiting for its approval): its clean-up may have run
  # before this push, found no folder, and left this one behind. Remove it. A failed lookup fails the job (set -e)
  if [ -n "${PR-}" ]; then
    state=$(pr_state)
    if [ "$state" = CLOSED ] || [ "$state" = MERGED ]; then
      publish "$2" "Remove $2 preview (pull request closed during the deploy)"
    fi
  fi
  ;;
remove) publish "$2" "$3" ;;
sweep) sweep ;;
comment)
  upsert_comment ":rocket: Preview deployed: https://c2corg.github.io/c2c_ui/$2/ (commit $3, may take a minute to be served)"
  ;;
pending)
  upsert_comment ":hourglass: Preview of commit $3 awaits a maintainer: [review the deployment]($4).

Once approved: https://c2corg.github.io/c2c_ui/$2/"
  ;;
*)
  echo "Usage: $0 deploy|remove|comment|pending|sweep ..." >&2
  exit 1
  ;;
esac
