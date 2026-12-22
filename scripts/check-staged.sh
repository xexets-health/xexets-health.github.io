#!/bin/sh
# Refuses commits containing documents, images outside icons/, or private folders.
list=$(git -c core.quotePath=false diff --cached --name-only --diff-filter=ACMR) || exit 2
bad=$(printf '%s\n' "$list" | awk '
  { n = tolower($0) }
  n ~ /^(docs|private)\// { print; next }
  n ~ /^icons\/[^\/]+\.(png|jpe?g|gif)$/ { next }
  n ~ /\.(pdf|jpe?g|png|heic|tiff?|gif|docx?|xlsx?|csv|zip|dcm|one)$/ { print }')
[ -z "$bad" ] && exit 0
{ echo "Commit refused. These look like private files:"; printf '%s\n' "$bad"; } >&2
exit 1
