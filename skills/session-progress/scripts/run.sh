#!/bin/sh
# Run from the checkout so progress and project discovery keep their normal scope.
base=$(CDPATH='' cd -P "$(dirname "$0")" && pwd) || exit 1
case "$1" in
  install|progress) target="$base/$1.mjs"; shift; set -- "$target" "$@" ;;
  -e) ;;
  *) echo 'Use run.sh install or run.sh progress.' >&2; exit 1 ;;
esac
system=$(command -v node 2>/dev/null)
basic=
selected=
for candidate in "$system" /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node \
    "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node" \
    "$HOME/Library/Application Support/Antigravity/bin/agy-node" \
    "${XDG_CONFIG_HOME:-$HOME/.config}/Antigravity/bin/agy-node"; do
  case "$candidate" in
    /*) ;;
    *) continue ;;
  esac
  [ -x "$candidate" ] || continue
  level=$("$candidate" "$base/node-runtime.cjs" 2>/dev/null) || continue
  case "$level" in
    full) selected=$candidate; break ;;
    basic) basic=${basic:-$candidate} ;;
  esac
done
selected=${selected:-$basic}
if [ -z "$selected" ]; then
  echo 'Session Progress needs Node.js 18.3+ (22.13+ with node:sqlite for Antigravity). Install Node.js 24 from https://nodejs.org/ and retry.' >&2
  exit 1
fi
SESSION_PROGRESS_RUNNER=launcher
if [ "$selected" = "$system" ]; then
  SESSION_PROGRESS_RUNNER=node
fi
export SESSION_PROGRESS_RUNNER
exec "$selected" "$@"
