#!/usr/bin/env bash
# Publishes a generated bot PR for the widget-guide, widget-tools and linear-issue-skill workflows.
#   generated-pr.sh publish <branch> <committer name> <title> <body file> <file>...
#     commits the files onto <branch>, force-pushes it with lease, and opens or
#     updates its one open PR. When main moved while the job ran, the commit
#     goes on the latest main, so the PR doesn't conflict with it (ENG-21661).
#   generated-pr.sh contains-main <branch>
#     prints yes when the fetched <branch> includes the checked-out main, else no.
#   generated-pr.sh close <branch> <comment>
#     closes the branch's open PR with the comment, when one is open.
#   generated-pr.sh open <branch>
#     prints the number of the branch's open PR, or nothing.
#   generated-pr.sh ticket <branch> <kind>
#     files or reuses the Fixy ticket for the branch's open PR (ENG-20297).
# Needs GH_TOKEN, and LINEAR_API_KEY for ticket; GitHub Actions sets the rest.
set -euo pipefail

git_auth() {
  git -c credential.helper= -c 'credential.helper=!gh auth git-credential' "$@"
}

open_pr() {
  gh api "repos/$GITHUB_REPOSITORY/pulls?head=$GITHUB_REPOSITORY_OWNER:$1&state=open" --jq ".[0].$2 // empty"
}

command=$1
branch=$2
case "$command" in
  publish)
    name=$3 title=$4 body=$5
    shift 5
    git config user.name "$name"
    git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
    git switch -c "$branch"
    git commit -m "$title" -- "$@"
    git_auth fetch --no-tags origin refs/heads/main:refs/remotes/origin/main
    generated=$(git rev-parse HEAD)
    base=$(git rev-parse HEAD^)
    if [[ "$base" != "$(git rev-parse origin/main)" ]]; then
      # Safe only when main's copies of the files are still the run's base or
      # the pending branch's, which the run read, so the output already has them.
      if git diff --quiet "$base" origin/main -- "$@" ||
        { git rev-parse -q --verify "refs/remotes/origin/$branch" > /dev/null &&
          git diff --quiet "refs/remotes/origin/$branch" origin/main -- "$@"; }; then
        echo "Main moved while this job ran; committing on the latest main."
        git reset -q --hard origin/main
        git restore --source="$generated" --staged --worktree -- "$@"
        if git diff --cached --quiet; then
          echo "The latest main already has this output; no push."
          exit 0
        fi
        git commit -m "$title"
      else
        echo "Main changed these files while this job ran, so the PR keeps this job's base; a rerun from the new main rebuilds it."
      fi
    fi
    git_auth push --force-with-lease origin "$branch"
    number=$(open_pr "$branch" number)
    if [[ -n "$number" ]]; then
      gh api -X PATCH "repos/$GITHUB_REPOSITORY/pulls/$number" -f title="$title" -F body=@"$body" --jq .html_url
    else
      gh api -X POST "repos/$GITHUB_REPOSITORY/pulls" -f title="$title" -f head="$branch" -f base=main -F body=@"$body" --jq .html_url
    fi
    ;;
  contains-main)
    if git merge-base --is-ancestor HEAD "refs/remotes/origin/$branch"; then
      echo yes
    else
      status=$?
      [[ "$status" == 1 ]] || exit "$status"
      echo no
    fi
    ;;
  open)
    open_pr "$branch" number
    ;;
  close)
    number=$(open_pr "$branch" number)
    if [[ -n "$number" ]]; then
      gh api -X POST "repos/$GITHUB_REPOSITORY/issues/$number/comments" -f body="$3" > /dev/null
      gh api -X PATCH "repos/$GITHUB_REPOSITORY/pulls/$number" -f state=closed --jq .html_url
    fi
    ;;
  ticket)
    url=$(open_pr "$branch" html_url)
    if [[ -z "$url" ]]; then
      echo "No open PR on $branch; no ticket."
      exit 0
    fi
    pnpm exec tsx scripts/generated-pr-ticket.ts --kind "$3" --pr "$url"
    ;;
  *)
    echo "Usage: generated-pr.sh publish|contains-main|open|close|ticket <branch> ..." >&2
    exit 2
    ;;
esac
