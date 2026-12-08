#!/usr/bin/env bash
# Installs the Epitech extension in VS Code (and VSCodium, Cursor, Windsurf…
# when they're there), without the rest of epitech-toolkit:
#
#   curl -fsSL https://raw.githubusercontent.com/cempack/epitech.nvim/main/vscode/install.sh | bash
#
# It also checks for clang-format 21 or newer, which the formatter needs.
# The extension then updates itself. EPITECH_VSIX=path/to/epitech.vsix
# installs a local build.
set -euo pipefail

URL="https://github.com/cempack/epitech.nvim/releases/latest/download/epitech.vsix"
EDITORS="code codium code-oss vscodium cursor windsurf code-insiders"

bold=$'\e[1m' dim=$'\e[2m' green=$'\e[32m' yellow=$'\e[33m' red=$'\e[31m' reset=$'\e[0m'
[ -t 2 ] || { bold='' dim='' green='' yellow='' red='' reset=''; }
ok() { printf '  %s✓%s %s\n' "$green" "$reset" "$*" >&2; }
warn() { printf '  %s!%s %s\n' "$yellow" "$reset" "$*" >&2; }
die() { printf '  %s✗%s %s\n' "$red" "$reset" "$*" >&2; exit 1; }

ask() {
    local answer=""
    if [ -r /dev/tty ] && { exec 3</dev/tty; } 2>/dev/null; then
        printf '  %s?%s %s %s[%s]%s ' "$bold" "$reset" "$1" "$dim" "$2" "$reset" >&2
        read -r answer <&3 || true
        exec 3<&-
    fi
    answer="${answer:-$2}"
    case "$answer" in [yY]*) return 0 ;; *) return 1 ;; esac
}

tmp=""
trap '[ -z "$tmp" ] || rm -rf "$tmp"' EXIT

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
        warn "that didn't work: install clang-format 21 or newer, then reload VS Code"
    else
        warn "the formatter needs clang-format 21 or newer (pip install 'clang-format>=21'); everything else works without it"
    fi
}

main() {
    printf '\n  %sEpitech for VS Code%s\n\n' "$bold" "$reset" >&2
    local found=() editor vsix
    for editor in $EDITORS; do
        command -v "$editor" >/dev/null && found+=("$editor")
    done
    [ "${#found[@]}" -gt 0 ] || die "no VS Code found (looked for: $EDITORS)"

    if [ -n "${EPITECH_VSIX:-}" ]; then
        vsix="$EPITECH_VSIX"
    else
        command -v curl >/dev/null || die "curl is required"
        tmp="$(mktemp -d)"
        vsix="$tmp/epitech.vsix"
        curl -fsSL "$URL" -o "$vsix" || die "couldn't download $URL"
    fi

    local installed=0
    for editor in "${found[@]}"; do
        if "$editor" --install-extension "$vsix" --force >/dev/null 2>&1; then
            ok "installed in $editor"
            installed=$((installed + 1))
        else
            warn "$editor refused the extension"
        fi
    done
    [ "$installed" -gt 0 ] || die "no editor took the extension"

    check_clang_format
    command -v epiclang >/dev/null || warn "epiclang not found: Banana's reports are off (hints, meters, fixes and formatting still work)"
    printf '\n  %sReload VS Code%s, then open a .c file. The extension updates itself from now on.\n\n' "$bold" "$reset" >&2
}

main "$@"
