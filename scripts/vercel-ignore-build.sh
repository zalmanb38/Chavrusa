#!/usr/bin/env bash
# Vercel "Ignored Build Step". Exit 0 = SKIP the build, exit 1 = BUILD.
# Skipped builds do not count toward the daily deployment limit.
# Policy: docs/operations/deployment-workflow.md. Fails open: when unsure, build.
set -u

ENV_NAME="${VERCEL_ENV:-preview}"
BRANCH="${VERCEL_GIT_COMMIT_REF:-}"
MSG="${VERCEL_GIT_COMMIT_MESSAGE:-}"

skip() { echo "[ignore-build] SKIP: $1"; exit 0; }
build() { echo "[ignore-build] BUILD: $1"; exit 1; }

# Paths that never change the running app (case patterns).
non_app() {
  case "$1" in
    docs/*|supabase/*|.github/*|*.md|AGENTS.md|CLAUDE.md|THIRD_PARTY_NOTICES.md|LICENSE*) return 0 ;;
    *) return 1 ;;
  esac
}

if [ "$ENV_NAME" != "production" ]; then
  # Preview: non-deploying branches never build.
  case "$BRANCH" in
    research/*|docs/*|notes/*|codex-review/*) skip "non-deploying branch '$BRANCH'" ;;
  esac
  # Previews are on request only: preview/* branch or [preview] in the latest commit message.
  case "$BRANCH" in
    preview/*) : ;;
    *)
      case "$MSG" in
        *"[preview]"*) : ;;
        *) skip "Preview not requested (use a preview/ branch or put [preview] in the commit message)" ;;
      esac ;;
  esac
  case "$MSG" in
    *"[skip deploy]"*|*"[skip ci]"*) skip "commit asks to skip deploy" ;;
  esac
fi

# Path rule (Production and requested Previews): skip when only non-app files changed.
BASE="${VERCEL_GIT_PREVIOUS_SHA:-}"
if [ -z "$BASE" ] || ! git cat-file -e "$BASE^{commit}" 2>/dev/null; then
  BASE="HEAD^"
fi
if ! git rev-parse -q --verify "$BASE" >/dev/null 2>&1; then
  build "cannot find base commit; building to be safe"
fi
FILES="$(git diff --name-only "$BASE" HEAD 2>/dev/null)" || build "diff failed; building to be safe"
[ -z "$FILES" ] && build "no changed files detected; building to be safe"

while IFS= read -r f; do
  [ -z "$f" ] && continue
  if ! non_app "$f"; then
    build "app file changed: $f"
  fi
done <<< "$FILES"
skip "only non-app files changed (docs, supabase, .github, markdown)"
