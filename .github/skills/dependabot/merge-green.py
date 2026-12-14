#!/usr/bin/env python3
"""
Merge the open dependabot PRs whose checks are all green, list the others as JSON.

The merge method is the repository's setting: squash if allowed, else merge commit, else rebase.

Usage: python3 .github/skills/dependabot/merge-green.py [--merge] [--repo owner/name]

Default is a dry run. With --merge, PRs are merged one at a time, mergeability is re-read before each merge
(each merge can make the next PR conflict in package-lock.json) and `@dependabot rebase` is commented on the
PRs found conflicting. The JSON list of non-green PRs (number, title, head sha, reason, state) goes to stdout,
progress goes to stderr. Needs an authenticated `gh` (REST only: `gh pr` and GraphQL are blocked).
"""
import argparse
import json
import subprocess
import sys
import time

OK = {"success", "neutral", "skipped"}


def gh(*args, paginate=False):
    cmd = ["gh", "api", *(["--paginate"] if paginate else []), *args]
    out = subprocess.run(cmd, capture_output=True, text=True)
    if out.returncode:
        raise RuntimeError(out.stderr.strip() or out.stdout.strip())
    return json.loads(out.stdout) if out.stdout.strip() else None


def log(msg):
    print(msg, file=sys.stderr)


def checks_state(repo, sha):
    """Return (green, reason)."""
    runs = gh(f"repos/{repo}/commits/{sha}/check-runs?per_page=100")["check_runs"]
    status = gh(f"repos/{repo}/commits/{sha}/status")
    bad = []
    for r in runs:
        if r["status"] != "completed":
            bad.append(f"{r['name']}: {r['status']}")
        elif r["conclusion"] not in OK:
            bad.append(f"{r['name']}: {r['conclusion']}")
    for s in status["statuses"]:
        if s["state"] != "success":
            bad.append(f"{s['context']}: {s['state']}")
    if not runs and not status["statuses"]:
        bad.append("no checks reported")
    return not bad, "; ".join(bad)


def mergeable(repo, n):
    """The mergeable flag is computed lazily: poll until it is not null."""
    for _ in range(10):
        pr = gh(f"repos/{repo}/pulls/{n}")
        if pr["state"] != "open":
            return pr, "closed"
        if pr["mergeable"] is not None:
            return pr, "ok" if pr["mergeable"] else "conflicting"
        time.sleep(3)
    return pr, "unknown"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--merge", action="store_true", help="really merge (default: dry run)")
    ap.add_argument("--dry-run", action="store_true", help="explicit dry run (the default)")
    ap.add_argument("--repo", default="c2corg/c2c_ui")
    a = ap.parse_args()
    real = a.merge and not a.dry_run
    repo = a.repo
    info = gh(f"repos/{repo}")  # squash is preferred, but this repository only allows merge commits
    method = next(m for m in ("squash", "merge", "rebase") if info[f"allow_{m}_commit" if m == "merge" else f"allow_{m}_merge"])

    prs = gh(f"repos/{repo}/pulls?state=open&per_page=100", paginate=True)
    prs = sorted((p for p in prs if p["user"]["login"] == "dependabot[bot]"), key=lambda p: p["number"])
    merged, rest = [], []
    for p in prs:
        n, title = p["number"], p["title"]
        green, reason = checks_state(repo, p["head"]["sha"])
        if not green:
            log(f"#{n} not green: {reason}")
            rest.append({"number": n, "title": title, "sha": p["head"]["sha"], "reason": reason})
            continue
        pr, state = mergeable(repo, n)
        if state != "ok":
            log(f"#{n} green but {state}")
            if state == "conflicting" and real:
                gh("-X", "POST", f"repos/{repo}/issues/{n}/comments", "-f", "body=@dependabot rebase")
            rest.append({"number": n, "title": title, "sha": p["head"]["sha"], "reason": state})
            continue
        if not real:
            log(f"#{n} green, would merge: {title}")
            merged.append(n)
            continue
        try:
            gh("-X", "PUT", f"repos/{repo}/pulls/{n}/merge", "-f", f"merge_method={method}", "-f", f"sha={pr['head']['sha']}")
            log(f"#{n} merged: {title}")
            merged.append(n)
            time.sleep(5)  # let GitHub recompute mergeability of the others
        except RuntimeError as e:
            log(f"#{n} merge failed: {e}")
            rest.append({"number": n, "title": title, "sha": p["head"]["sha"], "reason": f"merge failed: {e}"})
    log(f"{'merged' if real else 'would merge'}: {merged}")
    print(json.dumps(rest, indent=2))


main()
