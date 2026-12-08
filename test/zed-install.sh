#!/usr/bin/env bash
# Tests zed/install.sh and zed/epitech-zed against throwaway directories: a
# local archive (EPITECH_ZED_ARCHIVE), a fake systemctl, curl, clang-format
# and notify-send, and a HOME that is never the real one. No network, no
# terminal (setsid), nothing outside the temporary directory is touched.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
for tool in python3 tar setsid; do
    command -v "$tool" >/dev/null || { echo "Skipping Zed installer tests: $tool is missing"; exit 0; }
done

T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
fail() { echo "zed-install: FAIL: $*" >&2; exit 1; }
eq() { [ "$1" = "$2" ] || fail "$3: expected [$2], got [$1]"; }

# The archive package.sh would build, without the wasm.
mkdir -p "$T/pkg/epitech"
echo wasm > "$T/pkg/epitech/extension.wasm"
printf 'id = "epitech"\nversion = "1.2.3"\n' > "$T/pkg/epitech/extension.toml"
cp "$root/zed/epitech-zed" "$T/pkg/epitech-zed"
tar -czf "$T/epitech-zed.tar.gz" -C "$T/pkg" epitech epitech-zed

fake="$T/fake"
mkdir -p "$fake"
printf '#!/bin/sh\nexit 0\n' > "$fake/systemctl"
printf '#!/bin/sh\nexit 0\n' > "$fake/notify-send"
printf '#!/bin/sh\necho "clang-format version 21.1.0"\n' > "$fake/clang-format"
cat > "$fake/curl" <<CURL
#!/bin/sh
# curl -fsSL URL -o FILE: the release list, or the installer.
while [ \$# -gt 0 ]; do case "\$1" in -o) out="\$2"; shift ;; -*) ;; *) url="\$1" ;; esac; shift; done
case "\$url" in
    *api.github.com*) echo '[{"tag_name": "vscode-v9.9.9"}]' > "\$out" ;;
    *zed/install.sh) cp "$root/zed/install.sh" "\$out" ;;
    *) exit 22 ;;
esac
CURL
chmod +x "$fake"/*

# A fresh sandbox: $home (HOME), a data and config home whose names hold a
# space and a percent sign, which a systemd unit must quote.
sandbox() {
    home="$T/$1/home"
    export_data="$T/$1/data dir%x"
    export_config="$T/$1/config dir"
    mkdir -p "$home" "$export_data" "$export_config/zed"
    zed="$export_config/zed"
}

# install [VAR=value...]: runs the installer in the sandbox, stderr in $T/err.
install() {
    setsid -w env -i HOME="$home" XDG_DATA_HOME="$export_data" XDG_CONFIG_HOME="$export_config" \
        PATH="$fake:/usr/bin:/bin" EPITECH_ZED_ARCHIVE="$T/epitech-zed.tar.gz" "$@" \
        bash "$root/zed/install.sh" </dev/null >/dev/null 2>"$T/err" || { cat "$T/err" >&2; fail "installer exited non-zero"; }
}

py() { python3 -c "import json,sys; d=json.load(open(sys.argv[1])); $2" "$1"; }

# A trailing comma goes, a comma inside a string stays (C settings, tasks
# and keymap alike), and the file is rewritten once the comments are accepted.
sandbox strings
cat > "$zed/settings.json" <<'JSON'
{
  // a comment
  "NOTE": "a, }",
  "other": ["x, ]", "y",],
}
JSON
printf '[{"label": "mine, }", "command": "true",}, // c\n]\n' > "$zed/tasks.json"
printf '[{"context": "Editor", "bindings": {"ctrl-x": "a, ]",}}, /* c */]\n' > "$zed/keymap.json"
install REWRITE=1
eq "$(py "$zed/settings.json" 'print(d["NOTE"])')" "a, }" "settings string"
eq "$(py "$zed/settings.json" 'print(d["other"][0])')" "x, ]" "settings list string"
eq "$(py "$zed/tasks.json" 'print(d[0]["label"])')" "mine, }" "tasks string"
eq "$(py "$zed/keymap.json" 'print(d[0]["bindings"]["ctrl-x"])')" "a, ]" "keymap string"
eq "$(py "$zed/settings.json" 'print(d["languages"]["C"]["tab_size"])')" 4 "settings merged"

# No comments, only strings that look like trailing commas: nothing to ask
# about, so the file is rewritten without REWRITE.
sandbox plain
printf '{"NOTE": "a, }"}\n' > "$zed/settings.json"
install
eq "$(py "$zed/settings.json" 'print(d["NOTE"])')" "a, }" "settings string, no comments"
[ -f "$zed/settings.json.bak" ] || fail "no settings.json.bak"

# Symlinked files (dotfiles) stay symlinks: the content is written through
# them and the backup is a plain copy.
sandbox links
mkdir -p "$T/links/dotfiles"
for f in settings tasks keymap; do
    case "$f" in settings) echo '{"theme": "One"}' ;; *) echo '[]' ;; esac > "$T/links/dotfiles/$f.json"
    ln -s "$T/links/dotfiles/$f.json" "$zed/$f.json"
done
install
for f in settings tasks keymap; do
    [ -L "$zed/$f.json" ] || fail "$f.json is no longer a symlink"
    [ -f "$zed/$f.json.bak" ] && [ ! -L "$zed/$f.json.bak" ] || fail "$f.json.bak is not a plain file"
    [ -L "$T/links/dotfiles/$f.json.bak" ] || [ ! -e "$T/links/dotfiles/$f.json.bak" ] || fail "backup in dotfiles"
done
eq "$(py "$T/links/dotfiles/settings.json" 'print(d["theme"], d["languages"]["C"]["tab_size"])')" "One 4" "settings through the link"
eq "$(py "$T/links/dotfiles/tasks.json" 'print(len(d))')" 13 "tasks through the link"
eq "$(py "$T/links/dotfiles/keymap.json" 'print(d[-1]["bindings"]["alt-e e"])')" "task::Spawn" "keymap through the link"

# The user's own task::Spawn on one of our keys is kept (and reported); ours,
# old label or not, is replaced.
sandbox keys
cat > "$zed/keymap.json" <<'JSON'
[{"context": "Workspace", "bindings": {
  "alt-e p": ["task::Spawn", {"task_name": "my build"}],
  "alt-e c": ["task::Spawn", {"task_name": "epitech: old label"}],
  "alt-e e": "task::Spawn",
  "alt-e x": "editor::Copy"
}}]
JSON
install
eq "$(py "$zed/keymap.json" 'print(json.dumps([b["bindings"].get("alt-e p") for b in d if "alt-e p" in b["bindings"]]))')" '[["task::Spawn", {"task_name": "my build"}]]' "user's task kept"
eq "$(py "$zed/keymap.json" 'print(json.dumps([b["bindings"]["alt-e c"] for b in d if "alt-e c" in b["bindings"]]))')" '[["task::Spawn", {"task_name": "epitech: check project"}]]' "our task replaced"
eq "$(py "$zed/keymap.json" 'print(sum("alt-e x" in b["bindings"] for b in d))')" 1 "other key kept"
grep -q "kept your own alt-e p" "$T/err" || fail "no warning for the user's alt-e p"

# The systemd unit quotes the path and doubles the percent sign.
unit="$export_config/systemd/user/epitech-zed-update.service"
[ -f "$unit" ] || fail "no service unit"
eq "$(sed -n 's/^ExecStart=//p' "$unit")" "\"$T/keys/data dir%%x/epitech-zed/bin/epitech-zed\" update --quiet" "ExecStart"

# update --quiet with the extension missing (extension.toml gone) installs it
# instead of exiting silently.
rm -rf "$export_data/zed/extensions/installed/epitech"
setsid -w env -i HOME="$home" XDG_DATA_HOME="$export_data" XDG_CONFIG_HOME="$export_config" \
    PATH="$fake:/usr/bin:/bin" EPITECH_ZED_ARCHIVE="$T/epitech-zed.tar.gz" \
    "$export_data/epitech-zed/bin/epitech-zed" update --quiet </dev/null >/dev/null 2>&1 || fail "update --quiet exited non-zero"
[ -f "$export_data/zed/extensions/installed/epitech/extension.toml" ] || fail "update --quiet did not install the extension"

# Up to date: says so, exits 0 (the installed 1.2.3 differs from the fake 9.9.9,
# so make them match first).
sed -i 's/^version = .*/version = "9.9.9"/' "$export_data/zed/extensions/installed/epitech/extension.toml"
out="$(setsid -w env -i HOME="$home" XDG_DATA_HOME="$export_data" XDG_CONFIG_HOME="$export_config" PATH="$fake:/usr/bin:/bin" \
    "$export_data/epitech-zed/bin/epitech-zed" update </dev/null 2>&1)" || fail "update exited non-zero"
case "$out" in *"up to date (9.9.9)"*) ;; *) fail "update output: $out" ;; esac

echo "zed-install: ok"
