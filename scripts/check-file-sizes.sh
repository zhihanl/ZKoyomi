#!/bin/sh
# Fails when a source file outgrows the size budget the shell refactor set:
# 800 lines for any file under src/, 1,000 for the shell itself. Files listed
# in ALLOWED predate the budget and are outside the refactor's scope.
set -eu

LIMIT=800
SHELL_LIMIT=1000
ALLOWED="src/lib/server/ical/write.ts"

status=0
for file in $(find src -type f \( -name '*.ts' -o -name '*.svelte' \) | sort); do
	lines=$(wc -l <"$file" | tr -d ' ')
	limit=$LIMIT
	case "$file" in
	src/routes/_components/AppShell.svelte) limit=$SHELL_LIMIT ;;
	esac
	for allowed in $ALLOWED; do
		[ "$file" = "$allowed" ] && limit=999999
	done
	if [ "$lines" -gt "$limit" ]; then
		echo "$file has $lines lines (limit $limit)" >&2
		status=1
	fi
done
exit $status
