#!/bin/sh
# This repository is public. Only the kinds of file listed here may be committed; everything else is refused.
# With --all, checks every file already tracked.
export LC_ALL=C
allow='^(\.gitignore|\.nojekyll|\.githooks/pre-commit|README\.md|LICENSE|package(-lock)?\.json|manifest\.webmanifest'
allow="$allow|[a-z0-9-]+\.(html|css|js)|js/([a-z0-9-]+/)*[a-z0-9-]+\.js|scripts/[a-z0-9-]+\.(sh|mjs)"
allow="$allow|tests/[a-z0-9-]+(\.test)?\.mjs|tests/vectors\.json|vendor/[a-z0-9._-]+\.(js|mjs|wasm)|vendor/(eng|ita)\.traineddata\.gz|vendor/LICENSES\.md"
allow="$allow|mac/Package\.swift|mac/Sources/([A-Za-z0-9-]+/)+[A-Za-z0-9-]+\.swift|icons/icon-(180|192|512)\.png)\$"
if [ "$1" = --all ]; then list() { git ls-files -z; }; else list() { git diff --cached --name-only --diff-filter=d -z; }; fi
list >/dev/null || exit 2
bad=$(list | tr '\0' '\n' | grep -vE "$allow")
[ -z "$bad" ] && exit 0
{ echo "Refused. These aren't on the list of files allowed in this public repository:"; printf '%s\n' "$bad"; } >&2
exit 1
