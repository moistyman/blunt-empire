#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
MOISTYLLM_API_KEY="$(grep -m1 . "/home/moistyman/.config/llm/key" | tr -d '[:space:]')"
export MOISTYLLM_API_KEY
exec opencode "$@"
