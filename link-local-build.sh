#!/bin/bash
set -euo pipefail

source_app="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/local-build/Zote.app"
applications="$HOME/Applications"
destination="$applications/Zote.app"
notebook_library="$HOME/Library/Application Support/Code Notes/notebooks.json"

bundle_id() {
  /usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$1/Contents/Info.plist"
}

[[ "$(bundle_id "$source_app")" == local.zain.code-notes ]]
/usr/bin/codesign --verify --deep "$source_app"
if /usr/bin/pgrep -x CodeNotes >/dev/null 2>&1; then
  printf 'Quit Zote with Command-Q, then run this command again.\n' >&2
  exit 1
fi
if [[ -L "$destination" ]]; then
  if [[ "$(/usr/bin/readlink "$destination")" != "$source_app" ]]; then
    printf 'Zote already points to a different location. No changes made.\n' >&2
    exit 1
  fi
else
  [[ -d "$destination" && "$(bundle_id "$destination")" == local.zain.code-notes ]]
  backup="$(/usr/bin/mktemp -d "$applications/.Zote-before-local-build.XXXXXX")"
  if [[ -f "$notebook_library" ]]; then
    /bin/cp -p "$notebook_library" "$backup/Previous notebooks.json"
  fi
  /bin/mv "$destination" "$backup/Previous Zote.app"
  if ! /bin/ln -s "$source_app" "$destination"; then
    /bin/mv "$backup/Previous Zote.app" "$destination"
    exit 1
  fi
  printf 'Previous Zote app and notebook backup saved in %s\n' "$backup"
fi
/usr/bin/open "$destination"
