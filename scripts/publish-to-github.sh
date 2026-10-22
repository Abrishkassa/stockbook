#!/usr/bin/env bash
# Usage: ./scripts/publish-to-github.sh <repo-name>
# Needs the GitHub CLI (gh) logged in:  gh auth login
set -euo pipefail
name="${1:-stockbook}"
git add -A
git commit -m "Initial scaffold" || true
gh repo create "$name" --private --source=. --remote=origin --push
