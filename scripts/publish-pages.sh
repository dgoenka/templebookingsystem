#!/usr/bin/env bash
# Fallback publisher for the public website on GitHub Pages when GitHub
# Actions is unavailable: builds apps/web locally and pushes the static
# output to the gh-pages branch. Pages source must be "Deploy from a
# branch" -> gh-pages / (root) -- enable once with:
#   gh api -X PUT repos/dgoenka/templebookingsystem/pages \
#     -f 'source[branch]=gh-pages' -f 'source[path]=/'
#
# Usage:  API_URL=https://temple-api.onrender.com/api ./scripts/publish-pages.sh
set -euo pipefail

API_URL="${API_URL:?Set API_URL to the deployed API base, e.g. https://temple-api.onrender.com/api}"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

echo "==> Building @garba/shared and @garba/web for GitHub Pages subpath"
npm run build:shared
VITE_BASE_PATH=/templebookingsystem/ VITE_API_URL="$API_URL" npm run build:web
cp apps/web/dist/index.html apps/web/dist/404.html

echo "==> Publishing apps/web/dist to gh-pages branch"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"; rm -rf "$REPO_ROOT/.pages-worktree" 2>/dev/null || true' EXIT

git worktree add --detach "$REPO_ROOT/.pages-worktree" origin/gh-pages 2>/dev/null \
  || git worktree add --detach "$REPO_ROOT/.pages-worktree" --orphan gh-pages

# Wipe the worktree root (keep .git file), copy the fresh build in.
find "$REPO_ROOT/.pages-worktree" -mindepth 1 -maxdepth 1 ! -name '.git' -exec rm -rf {} +
cp -R apps/web/dist/. "$REPO_ROOT/.pages-worktree/"

cd "$REPO_ROOT/.pages-worktree"
git add -A
if git diff --cached --quiet; then
  echo "No changes to publish."
else
  git commit -m "Publish website to GitHub Pages ($(date -u +%Y-%m-%dT%H:%M:%SZ))"
  git push origin HEAD:gh-pages
  echo "Published: https://dgoenka.github.io/templebookingsystem/"
fi
