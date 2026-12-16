#!/bin/sh
# Installs dependencies into the mounted node_modules volume only when the
# lockfile changed since the last install, so repeated Docker recipes skip the
# reinstall that `npm ci` would otherwise perform every time.
set -eu
stamp=node_modules/.package-lock.sha256
current=$(sha256sum package-lock.json | cut -d' ' -f1)
if [ -f "$stamp" ] && [ "$(cat "$stamp")" = "$current" ] && [ -d node_modules/.bin ]; then
	echo "Dependencies unchanged; skipping npm ci."
	exit 0
fi
npm ci
printf '%s\n' "$current" > "$stamp"
