#!/usr/bin/env bash
# Installs the Epitech extension for Zed, with nothing else to set up:
#
#   curl -fsSL https://raw.githubusercontent.com/cempack/epitech.nvim/main/zed/install.sh | bash
#
# It puts the extension in Zed's extensions folder, points C at it (formatter,
# inlay hints for the meters, .h files as C) in Zed's settings, and checks for
# clang-format 21 or newer, which the formatter needs. Zed runs the language
# server on its own Node and downloads it on first use.
#
# It also installs epitech-zed (the tools: new project, bootstrap, new file,
# header, libmy, check, make) with tasks for them in Zed's task picker
# (ctrl-shift-p, type epitech, Enter: an alias for "task: spawn"; or
# alt-shift-t), and a daily timer that updates the
# extension (epitech-zed update does it by hand).
# EPITECH_ZED_ARCHIVE=path/to/epitech-zed.tar.gz installs a local build;
# EPITECH_ZED_UPDATE=1 asks nothing (the updater runs it that way).
set -euo pipefail

REPO="cempack/epitech.nvim"
URL="https://github.com/$REPO/releases/latest/download/epitech-zed.tar.gz"

bold=$'\e[1m' dim=$'\e[2m' green=$'\e[32m' yellow=$'\e[33m' red=$'\e[31m' reset=$'\e[0m'
[ -t 2 ] || { bold='' dim='' green='' yellow='' red='' reset=''; }
ok() { printf '  %s✓%s %s\n' "$green" "$reset" "$*" >&2; }
warn() { printf '  %s!%s %s\n' "$yellow" "$reset" "$*" >&2; }
die() { printf '  %s✗%s %s\n' "$red" "$reset" "$*" >&2; exit 1; }

# Asks on the terminal even when the script comes through a pipe; no
# terminal means the default.
ask() {
    local answer=""
    if [ -z "${EPITECH_ZED_UPDATE:-}" ] && [ -r /dev/tty ] && { exec 3</dev/tty; } 2>/dev/null; then
        printf '  %s?%s %s %s[%s]%s ' "$bold" "$reset" "$1" "$dim" "$2" "$reset" >&2
        read -r answer <&3 || true
        exec 3<&-
    fi
    answer="${answer:-$2}"
    case "$answer" in [yY]*) return 0 ;; *) return 1 ;; esac
}

zed_dirs() {
    case "$(uname -s)" in
        Darwin)
            data="$HOME/Library/Application Support/Zed"
            config="$HOME/.config/zed"
            ;;
        *)
            if [ -d "$HOME/.var/app/dev.zed.Zed" ] && ! command -v zed >/dev/null && ! command -v zeditor >/dev/null; then
                data="$HOME/.var/app/dev.zed.Zed/data/zed"
                config="$HOME/.var/app/dev.zed.Zed/config/zed"
            else
                data="${XDG_DATA_HOME:-$HOME/.local/share}/zed"
                config="${XDG_CONFIG_HOME:-$HOME/.config}/zed"
            fi
            ;;
    esac
}

tmp=""
trap '[ -z "$tmp" ] || rm -rf "$tmp"' EXIT

install_extension() {
    local archive
    tmp="$(mktemp -d)"
    if [ -n "${EPITECH_ZED_ARCHIVE:-}" ]; then
        archive="$EPITECH_ZED_ARCHIVE"
    else
        archive="$tmp/epitech-zed.tar.gz"
        curl -fsSL "$URL" -o "$archive" || die "couldn't download $URL"
    fi
    tar -xzf "$archive" -C "$tmp" || die "the archive is damaged"
    [ -f "$tmp/epitech/extension.wasm" ] || die "the archive has no extension.wasm"
    mkdir -p "$data/extensions/installed"
    rm -rf "$data/extensions/installed/epitech.new"
    mv "$tmp/epitech" "$data/extensions/installed/epitech.new"
    rm -rf "$data/extensions/installed/epitech"
    mv "$data/extensions/installed/epitech.new" "$data/extensions/installed/epitech"
    ok "extension installed in ${data/#$HOME/~}/extensions/installed/epitech"
}

TOOLS_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/epitech-zed/bin"
TOOLS="$TOOLS_DIR/epitech-zed"

install_tools() {
    mkdir -p "$TOOLS_DIR"
    if [ -f "$tmp/epitech-zed" ]; then
        install -m 755 "$tmp/epitech-zed" "$TOOLS"
    elif curl -fsSL "https://raw.githubusercontent.com/$REPO/main/zed/epitech-zed" -o "$TOOLS.new"; then
        chmod 755 "$TOOLS.new" && mv "$TOOLS.new" "$TOOLS"
    else
        warn "couldn't download epitech-zed: the Epitech tasks won't work"
        return
    fi
    if [ -d "$HOME/.local/bin" ]; then
        ln -sf "$TOOLS" "$HOME/.local/bin/epitech-zed"
    fi
    ok "epitech-zed installed (the tools behind the \"epitech: ...\" tasks)"
}

# Zed's global tasks: every "epitech: ..." entry is ours and replaced; the
# user's own tasks are kept.
configure_tasks() {
    command -v python3 >/dev/null || { warn "no python3 to add the Epitech tasks to Zed"; return; }
    mkdir -p "$config"
    local status=0
    TASKS="$config/tasks.json" TOOLS="$TOOLS" python3 - <<'PY' || status=$?
import json, os, shutil, sys

path, tools = os.environ["TASKS"], os.environ["TOOLS"]
def task(label, *args, hide="never"):
    return {"label": f"epitech: {label}", "command": tools, "args": list(args), "reveal": "always", "hide": hide,
            "use_new_terminal": False, "allow_concurrent_runs": False, "tags": ["epitech"]}
here = "${ZED_DIRNAME:.}"
ours = [
    task("new project", "new-project", "$ZED_WORKTREE_ROOT"),
    task("new bootstrap", "bootstrap", here),
    task("new file", "new-file", here),
    task("add header and guard", "header", "$ZED_FILE", hide="on_success"),
    task("add libmy functions", "lib", here),
    task("sync header prototypes", "sync-header", here),
    task("check project", "check", here),
    task("make", "make", here),
    task("make re", "make", here, "re"),
    task("make debug", "make", here, "debug"),
    task("make tests_run", "make", here, "tests_run"),
    task("make fclean", "make", here, "fclean", hide="on_success"),
    task("update the extension", "update"),
]
try:
    text = open(path, encoding="utf-8").read()
except FileNotFoundError:
    text = "[]"

def strip(text):
    out, i, n = [], 0, len(text)
    while i < n:
        c = text[i]
        if c == '"':
            j = i + 1
            while j < n and text[j] != '"':
                j += 2 if text[j] == "\\" else 1
            out.append(text[i:j + 1]); i = j + 1
        elif text.startswith("//", i):
            while i < n and text[i] != "\n":
                i += 1
        elif text.startswith("/*", i):
            i = text.find("*/", i + 2); i = n if i < 0 else i + 2
        elif c in "}]":
            # A trailing comma: the last token before the closer is a comma.
            k = len(out) - 1
            while k >= 0 and out[k].isspace():
                k -= 1
            if k >= 0 and out[k] == ",":
                del out[k]
            out.append(c); i += 1
        else:
            out.append(c); i += 1
    return "".join(out)

plain = strip(text)
try:
    current = json.loads(plain.strip() or "[]")
except json.JSONDecodeError:
    sys.exit(3)
if not isinstance(current, list):
    sys.exit(3)
mine = lambda t: isinstance(t, dict) and str(t.get("label", "")).startswith("epitech: ")
merged = [t for t in current if not mine(t)] + ours
if merged == current:
    sys.exit(0)
if plain.strip() != text.strip() and os.environ.get("REWRITE") != "1":
    sys.exit(4)
# Write through a symlink (dotfiles) instead of replacing it; the backup is a copy.
target = os.path.realpath(path)
if os.path.exists(target):
    shutil.copy2(target, path + ".bak")
with open(target, "w", encoding="utf-8") as out:
    json.dump(merged, out, indent=2, ensure_ascii=False)
    out.write("\n")
sys.exit(5)
PY
    case "$status" in
        0 | 5) ok "Epitech tasks in Zed (ctrl-shift-p, type epitech, Enter)" ;;
        4)
            if ask "Zed's tasks.json has comments, which rewriting it drops (a .bak is kept). Rewrite?" n; then
                REWRITE=1 configure_tasks
            else
                warn "tasks.json left alone: the Epitech tasks aren't in the task picker"
            fi
            ;;
        *) warn "${config/#$HOME/~}/tasks.json doesn't parse: the Epitech tasks aren't in the task picker" ;;
    esac
}

# alt-e shortcuts for the Epitech tasks (Zed's command palette can't list
# them), in one Workspace block of keymap.json. Our alt-e bindings are
# replaced, everything else the user has is kept. The updater only refreshes
# them when they're already there.
configure_keys() {
    command -v python3 >/dev/null || return
    mkdir -p "$config"
    local keymap="$config/keymap.json" status=0
    if [ -n "${EPITECH_ZED_UPDATE:-}" ]; then
        grep -q '"epitech: ' "$keymap" 2>/dev/null || return 0
    elif [ -z "${REWRITE:-}" ] && ! ask "Add alt-e shortcuts for the Epitech tasks (alt-e p new project, alt-e c check…)?" y; then
        return
    fi
    KEYMAP="$keymap" python3 - <<'PY' || status=$?
import json, os, shutil, sys

path = os.environ["KEYMAP"]
keys = {
    "alt-e p": "new project", "alt-e b": "new bootstrap", "alt-e n": "new file", "alt-e h": "add header and guard",
    "alt-e l": "add libmy functions", "alt-e s": "sync header prototypes", "alt-e c": "check project",
    "alt-e m": "make", "alt-e r": "make re", "alt-e t": "make tests_run",
}
ours = {key: ["task::Spawn", {"task_name": f"epitech: {name}"}] for key, name in keys.items()}
ours["alt-e e"] = "task::Spawn"
try:
    text = open(path, encoding="utf-8").read()
except FileNotFoundError:
    text = "[]"

def strip(text):
    out, i, n = [], 0, len(text)
    while i < n:
        c = text[i]
        if c == '"':
            j = i + 1
            while j < n and text[j] != '"':
                j += 2 if text[j] == "\\" else 1
            out.append(text[i:j + 1]); i = j + 1
        elif text.startswith("//", i):
            while i < n and text[i] != "\n":
                i += 1
        elif text.startswith("/*", i):
            i = text.find("*/", i + 2); i = n if i < 0 else i + 2
        elif c in "}]":
            # A trailing comma: the last token before the closer is a comma.
            k = len(out) - 1
            while k >= 0 and out[k].isspace():
                k -= 1
            if k >= 0 and out[k] == ",":
                del out[k]
            out.append(c); i += 1
        else:
            out.append(c); i += 1
    return "".join(out)

plain = strip(text)
try:
    current = json.loads(plain.strip() or "[]")
except json.JSONDecodeError:
    sys.exit(3)
if not isinstance(current, list):
    sys.exit(3)
# Ours: a task::Spawn of one of our "epitech: ..." tasks (an older label
# included). The user's own task on one of our keys stays.
def is_ours(value):
    return (isinstance(value, list) and len(value) == 2 and value[0] == "task::Spawn" and isinstance(value[1], dict)
            and str(value[1].get("task_name", "")).startswith("epitech: "))
merged, taken = [], set()
for block in current:
    if not isinstance(block, dict) or not isinstance(block.get("bindings"), dict):
        merged.append(block)
        continue
    bindings = {}
    for key, value in block["bindings"].items():
        if key in ours and (value == ours[key] or is_ours(value)):
            continue
        if key in ours:
            taken.add(key)
        bindings[key] = value
    if bindings or not block["bindings"]:
        merged.append({**block, "bindings": bindings})
merged.append({"context": "Workspace", "bindings": {k: v for k, v in ours.items() if k not in taken}})
if merged == current:
    sys.exit(0)
if plain.strip() != text.strip() and os.environ.get("REWRITE") != "1":
    sys.exit(4)
# Write through a symlink (dotfiles) instead of replacing it; the backup is a copy.
target = os.path.realpath(path)
if os.path.exists(target):
    shutil.copy2(target, path + ".bak")
with open(target, "w", encoding="utf-8") as out:
    json.dump(merged, out, indent=2, ensure_ascii=False)
    out.write("\n")
if taken:
    print(f"  ! kept your own {', '.join(sorted(taken))}: no Epitech task there", file=sys.stderr)
sys.exit(5)
PY
    case "$status" in
        0 | 5) ok "alt-e shortcuts for the Epitech tasks (alt-e e lists them all)" ;;
        4)
            if [ -z "${EPITECH_ZED_UPDATE:-}" ] \
                && ask "Zed's keymap.json has comments, which rewriting it drops (a .bak is kept). Rewrite?" n; then
                REWRITE=1 configure_keys
            else
                warn "keymap.json left alone: no alt-e shortcuts"
            fi
            ;;
        *) warn "${config/#$HOME/~}/keymap.json doesn't parse: no alt-e shortcuts" ;;
    esac
}

# A daily systemd timer runs epitech-zed update --quiet: Zed doesn't update
# extensions installed outside its registry.
install_timer() {
    if [ "$(uname -s)" != Linux ] || ! command -v systemctl >/dev/null \
        || ! systemctl --user show-environment >/dev/null 2>&1; then
        warn "no systemd user session: update with epitech-zed update"
        return
    fi
    local units="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
    mkdir -p "$units"
    # systemd unquotes the path and expands % and $: escape them.
    local exec_path="$TOOLS"
    exec_path="${exec_path//\\/\\\\}"
    exec_path="${exec_path//\"/\\\"}"
    exec_path="${exec_path//%/%%}"
    exec_path="${exec_path//\$/\$\$}"
    cat > "$units/epitech-zed-update.service" <<UNIT
[Unit]
Description=Update the Epitech extension for Zed
After=network-online.target

[Service]
Type=oneshot
ExecStart="$exec_path" update --quiet
UNIT
    cat > "$units/epitech-zed-update.timer" <<'UNIT'
[Unit]
Description=Update the Epitech extension for Zed every day

[Timer]
OnCalendar=daily
RandomizedDelaySec=1h
Persistent=true

[Install]
WantedBy=timers.target
UNIT
    if systemctl --user daemon-reload && systemctl --user enable --now epitech-zed-update.timer >/dev/null 2>&1; then
        ok "updates itself every day (epitech-zed update to do it now)"
    else
        warn "couldn't start the update timer: update with epitech-zed update"
    fi
}

SNIPPET='{
  "file_types": { "C": ["h"] },
  "command_aliases": { "epitech": "task: spawn" },
  "languages": {
    "C": {
      "formatter": { "language_server": { "name": "epitech" } },
      "format_on_save": "on",
      "tab_size": 4,
      "inlay_hints": { "enabled": true }
    }
  }
}'

# Merges SNIPPET into settings.json without dropping anything the user set
# for C. Zed's settings allow comments, which a rewrite would lose: ask first.
configure() {
    local settings="$config/settings.json"
    if ! command -v python3 >/dev/null; then
        warn "no python3 to edit Zed's settings: add this to ${settings/#$HOME/~} yourself"
        printf '%s\n' "$SNIPPET" >&2
        return
    fi
    mkdir -p "$config"
    local status=0
    SETTINGS="$settings" SNIPPET="$SNIPPET" python3 - <<'PY' || status=$?
import json, os, shutil, sys

path = os.environ["SETTINGS"]
want = json.loads(os.environ["SNIPPET"])
try:
    text = open(path, encoding="utf-8").read()
except FileNotFoundError:
    text = "{}"

def strip(text):
    # Comments and trailing commas, outside strings.
    out, i, n = [], 0, len(text)
    while i < n:
        c = text[i]
        if c == '"':
            j = i + 1
            while j < n and text[j] != '"':
                j += 2 if text[j] == "\\" else 1
            out.append(text[i:j + 1]); i = j + 1
        elif text.startswith("//", i):
            while i < n and text[i] != "\n":
                i += 1
        elif text.startswith("/*", i):
            i = text.find("*/", i + 2); i = n if i < 0 else i + 2
        elif c in "}]":
            # A trailing comma: the last token before the closer is a comma.
            k = len(out) - 1
            while k >= 0 and out[k].isspace():
                k -= 1
            if k >= 0 and out[k] == ",":
                del out[k]
            out.append(c); i += 1
        else:
            out.append(c); i += 1
    return "".join(out)

plain = strip(text)
try:
    current = json.loads(plain or "{}")
except json.JSONDecodeError as error:
    print(f"settings.json doesn't parse ({error})", file=sys.stderr)
    sys.exit(3)

kept = []

def merge(base, extra, where=""):
    for key, value in extra.items():
        if key not in base:
            base[key] = value
        elif isinstance(base[key], dict) and isinstance(value, dict):
            merge(base[key], value, where + key + ".")
        elif isinstance(base[key], list) and isinstance(value, list):
            base[key] += [item for item in value if item not in base[key]]
        elif base[key] != value:
            # Anything the user already set wins, but say so.
            kept.append(f"{where}{key} = {json.dumps(base[key])}")
    return base

merged = merge(json.loads(json.dumps(current)), want)
for item in kept:
    print(f"  ! kept your {item}: Epitech's setting is in this snippet", file=sys.stderr)
if kept:
    print(os.environ["SNIPPET"], file=sys.stderr)
if merged == current:
    sys.exit(0)
if plain.strip() != text.strip() and os.environ.get("REWRITE") != "1":
    sys.exit(4)
# Write through a symlink (dotfiles) instead of replacing it; the backup is a copy.
target = os.path.realpath(path)
if os.path.exists(target):
    shutil.copy2(target, path + ".bak")
with open(target, "w", encoding="utf-8") as out:
    json.dump(merged, out, indent=2, ensure_ascii=False)
    out.write("\n")
sys.exit(5)
PY
    case "$status" in
        0) ok "Zed's settings already point C at Epitech" ;;
        5) ok "Zed's settings updated (C formatter, meters as inlay hints, .h as C)" ;;
        4)
            if ask "Zed's settings have comments, which rewriting them drops (a .bak is kept). Rewrite?" n; then
                REWRITE=1 SETTINGS="$settings" configure_again
            else
                warn "settings left alone: add this to ${settings/#$HOME/~} yourself"
                printf '%s\n' "$SNIPPET" >&2
            fi
            ;;
        *)
            warn "couldn't edit ${settings/#$HOME/~}: add this yourself"
            printf '%s\n' "$SNIPPET" >&2
            ;;
    esac
}

configure_again() {
    export REWRITE
    configure
}

clang_format_ok() {
    local version
    version="$(clang-format --version 2>/dev/null | sed -n 's/.*version \([0-9]*\).*/\1/p')"
    [ -n "$version" ] && [ "$version" -ge 21 ]
}

check_clang_format() {
    if clang_format_ok; then
        ok "clang-format $(clang-format --version | sed -n 's/.*version \([0-9.]*\).*/\1/p') found"
        return
    fi
    local tool=""
    if command -v uv >/dev/null; then
        tool="uv tool install --force clang-format"
    elif command -v pipx >/dev/null; then
        tool="pipx install --force clang-format"
    fi
    if [ -n "$tool" ] && ask "The formatter needs clang-format 21 or newer. Install it with ${tool%% *}?" y; then
        $tool >/dev/null 2>&1 && clang_format_ok && { ok "clang-format installed"; return; }
        warn "that didn't work: install clang-format 21 or newer, then restart Zed"
    else
        warn "the formatter needs clang-format 21 or newer (pip install 'clang-format>=21'); everything else works without it"
    fi
}

main() {
    printf '\n  %sEpitech for Zed%s\n\n' "$bold" "$reset" >&2
    command -v curl >/dev/null || [ -n "${EPITECH_ZED_ARCHIVE:-}" ] || die "curl is required"
    zed_dirs
    install_extension
    install_tools
    configure
    configure_tasks
    configure_keys
    [ -z "${EPITECH_ZED_UPDATE:-}" ] || return 0
    install_timer
    check_clang_format
    command -v epiclang >/dev/null || warn "epiclang not found: Banana's reports are off (hints, meters, fixes and formatting still work)"
    printf '\n  %sRestart Zed%s, then open a .c file. The first one downloads the language server.\n' "$bold" "$reset" >&2
    printf '  The tools: %sctrl-shift-p%s, type %sepitech%s, Enter: new project, new file, check project...\n\n' \
        "$bold" "$reset" "$bold" "$reset" >&2
}

main "$@"
