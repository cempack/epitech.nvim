#!/usr/bin/env bash
# Tests zed/install.sh's merges into Zed's files: trailing commas outside
# strings, symlinked settings, and the user's own alt-e bindings. Every run
# uses a temporary HOME, a local archive and env -i, so the real home is never
# touched. Exits non-zero on the first failure. Not part of test/run.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCRIPT="${ZED_INSTALL:-$ROOT/zed/install.sh}"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT

fail() { echo "FAIL: $*" >&2; exit 1; }

# A minimal extension archive: the installer needs epitech/extension.wasm and
# an epitech-zed script inside it.
mkdir -p "$T/pkg/epitech"
: > "$T/pkg/epitech/extension.wasm"
printf 'version = "0.0.0"\n' > "$T/pkg/epitech/extension.toml"
printf '#!/bin/sh\n' > "$T/pkg/epitech-zed"
tar -czf "$T/epitech-zed.tar.gz" -C "$T/pkg" epitech epitech-zed

# Runs the installer with HOME=$1 (extra VAR=value arguments after it).
# setsid drops the controlling terminal, so its questions take their defaults.
install_into() {
    local home="$1"; shift
    local -a runner=()
    if command -v setsid >/dev/null; then runner=(setsid -w); fi
    "${runner[@]}" env -i HOME="$home" XDG_CONFIG_HOME="$home/.config" \
        XDG_DATA_HOME="$home/.local/share" PATH=/usr/bin:/bin \
        EPITECH_ZED_ARCHIVE="$T/epitech-zed.tar.gz" "$@" \
        bash "$SCRIPT" </dev/null >/dev/null 2>"$home.err" \
        || { cat "$home.err" >&2; fail "installer exited non-zero for $home"; }
}

# Fails with MESSAGE unless EXPR holds for FILE, parsed as strict JSON (so a
# leftover trailing comma fails too). EXPR sees the document as `d`.
json_check() {
    python3 -c '
import json, sys
d = json.load(open(sys.argv[1], encoding="utf-8"))
sys.exit(0 if eval(sys.argv[2]) else 1)
' "$1" "$2" || fail "$3"
}

# 1. Trailing commas go, commas inside strings stay.
h="$T/commas"
mkdir -p "$h/.config/zed"
cat > "$h/.config/zed/tasks.json" <<'JSON'
[
  { "label": "mine", "command": "echo", "args": ["a, }", "b, ]"], },
]
JSON
cat > "$h/.config/zed/keymap.json" <<'JSON'
[
  { "context": "Editor", "bindings": { "ctrl-x": ["note", "NOTE a, }"], }, },
]
JSON
cat > "$h/.config/zed/settings.json" <<'JSON'
{ "note": "a, } ]", "languages": { "C": { "tab_size": 4 } }, }
JSON
install_into "$h" REWRITE=1
json_check "$h/.config/zed/tasks.json" \
    'd[0]["args"] == ["a, }", "b, ]"] if d[0]["label"] == "mine" else False' \
    "tasks.json: a string with ', }' was changed"
json_check "$h/.config/zed/tasks.json" \
    'any(t.get("label") == "epitech: new project" for t in d)' \
    "tasks.json: Epitech tasks missing"
json_check "$h/.config/zed/keymap.json" \
    'd[0]["bindings"]["ctrl-x"] == ["note", "NOTE a, }"]' \
    "keymap.json: a string with ', }' was changed"
json_check "$h/.config/zed/settings.json" \
    'd["note"] == "a, } ]"' \
    "settings.json: a string with ', } ]' was changed"
echo "ok: trailing commas dropped only outside strings"

# 2. A symlinked settings.json stays a link; the target is rewritten and the
#    backup is a copy of the original next to it.
h="$T/link"
mkdir -p "$h/.config/zed" "$h/dotfiles"
printf '{\n  "theme": "One"\n}\n' > "$h/dotfiles/settings.json"
ln -s "$h/dotfiles/settings.json" "$h/.config/zed/settings.json"
cp "$h/dotfiles/settings.json" "$T/link-original.json"
install_into "$h"
[ -L "$h/.config/zed/settings.json" ] || fail "settings.json is no longer a symlink"
cmp -s "$h/dotfiles/settings.json.bak" "$T/link-original.json" \
    || fail "backup next to the target is not a copy of the original"
json_check "$h/dotfiles/settings.json" \
    'd["theme"] == "One" and "command_aliases" in d' \
    "the symlink target was not merged"
echo "ok: symlinked settings.json keeps its link, backup is a copy"

# 3. The user's own alt-e bindings survive; only ours are replaced.
h="$T/keys"
mkdir -p "$h/.config/zed"
cat > "$h/.config/zed/keymap.json" <<'JSON'
[
  {
    "context": "Workspace",
    "bindings": {
      "alt-e c": ["task::Spawn", { "task_name": "build all" }],
      "alt-e m": ["task::Spawn", { "task_name": "epitech: make" }],
      "ctrl-q": "quit"
    }
  }
]
JSON
install_into "$h"
json_check "$h/.config/zed/keymap.json" \
    '(sum(1 for b in d for k in b.get("bindings", {}) if k == "alt-e c") == 1 and any(b.get("bindings", {}).get("alt-e c") == ["task::Spawn", {"task_name": "build all"}] for b in d))' \
    "the user's own alt-e c binding was dropped or duplicated"
json_check "$h/.config/zed/keymap.json" \
    '(any(b.get("bindings", {}).get("alt-e m") == ["task::Spawn", {"task_name": "epitech: make"}] for b in d) and any("alt-e p" in b.get("bindings", {}) for b in d) and any(b.get("bindings", {}).get("ctrl-q") == "quit" for b in d))' \
    "our alt-e m was not refreshed, or the user's ctrl-q or our alt-e p is missing"
grep -q "kept your own alt-e c" "$h.err" || fail "no 'kept your own alt-e c' warning"
echo "ok: a user's own task::Spawn on an alt-e key is kept with a warning"
