# Zed: quick guide

The Epitech extension makes Zed handle the Epitech C Coding Style: Banana's
errors as you type, formatting on save, quick fixes, and the same snippets as
the Neovim and VS Code versions.

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/cempack/epitech.nvim/main/zed/install.sh | bash
```

The script installs the extension and sets Zed up for it: Epitech formatting
for C, `.h` files treated as C, inlay hints on, `epitech` in the command
palette. It keeps the settings you
already have (and a `settings.json.bak`; a symlinked `settings.json` stays a
symlink, the file behind it is the one written), adds the Epitech tasks to Zed's
task picker and sets up the daily update. Then restart Zed. Works on Linux
and macOS; the daily update needs a systemd user session (Arch, Ubuntu…), and
elsewhere, macOS included, you run `epitech-zed update`.

The first time you open a `.c` file, the extension downloads its language
server (a few seconds), and updates it from then on. You need `epiclang` for
Banana's errors and clang-format 21+ for formatting; the
[toolkit](https://github.com/cempack/epitech-toolkit) installs both.

## What you get

- **Banana's errors** underlined as you type (`ctrl-shift-m` lists them all).
  Hover one to read the rule and how to fix it.
- **Save = formatted** the way Banana wants.
- **Meters** as inlay hints: `13/20 lines · 2/4 args` after each function,
  `depth 3 ✗ C-C1` on code nested too deep.
- **Hints** for what graders check: magic numbers, missing `static`, `const`.
- **Snippets**: type `main`, `fn`, `sw`, `fori`…

## The tools: `ctrl-shift-p`, type `epitech`, Enter

Zed extensions can't add commands, so the tools are Zed tasks. The
installer makes `epitech` in the command palette an alias of `task: spawn`:
`ctrl-shift-p`, type `epitech`, Enter, and the task list opens with the
`epitech: …` tasks (`alt-shift-t` opens it too), or use their `alt-e`
shortcuts. Each task runs in Zed's terminal and asks what it needs:

| Task | Keys | Does |
|---|---|---|
| **epitech: new project** | `alt-e p` | a project that passes Banana: Makefile, header, `main.c`, error file, libmy, a Criterion test; asks the name and the libraries (CSFML, ncurses, math) |
| **epitech: new bootstrap** | `alt-e b` | the subject's `bootstrap/`, from anywhere in the project |
| **epitech: new file** | `alt-e n` | a `.c`/`.h` with its Epitech header (and guard), added to the Makefile |
| **epitech: add header and guard** | `alt-e h` | on the file you're in |
| **epitech: add libmy functions** | `alt-e l` | pick from your Pool libmy; what they call comes along, into `lib/my` and `my.h` |
| **epitech: sync header prototypes** | `alt-e s` | the project header's prototypes from your `.c` files: `1 added · 1 changed · 0 removed` (also a source action in `ctrl-.`) |
| **epitech: check project** | `alt-e c` | Banana and every rule on all tracked files, before you push |
| **epitech: make**, **make re**, **make debug**, **make tests_run**, **make fclean** | `alt-e m`, `alt-e r` (re), `alt-e t` (tests_run) | at the project's root, even from a subfolder or `bootstrap/` |
| **epitech: update the extension** | | right now instead of waiting for the daily update |

`alt-e e` opens the whole list. The installer offers these shortcuts (in
`keymap.json`, replacing only its own `alt-e` keys: a key you bound to your
own task is kept); say no and the tasks are
still in the task picker.

The same tools work from any terminal: `epitech-zed new-project`, `epitech-zed check`…

## Quick fixes: `ctrl-.`

On a line with a problem, `ctrl-.` offers the fix: add `void`, one statement
per line, turn a number into a `#define`, make a pointer `const`, pass a struct by pointer (calls included), move a
typedef or macro to the header, copy a libmy function you call but don't
have yet into `lib/my`… Select statements and `ctrl-.` offers **Extract
to a function** (C-F4): they become a `static` function named
`<function>_part`; rename it with clangd (`F2`). Select functions and it
offers **Move … to src/<function>.c** (C-O3), with the Makefile and the
header following. Anywhere in
a file it also offers the header, an include guard, adding the file to the
Makefile, and silencing warnings for a file or project.

## Restructure

The same five refactorings exist in Neovim and VS Code
([parity](parity.md)):

| Do | How |
|---|---|
| Sync the header's prototypes | `alt-e s`, or `ctrl-.` → **Epitech: sync the header's prototypes** |
| Move a typedef, macro or prototype to the header (C-H1) | `ctrl-.` on it |
| Pass a struct by pointer, calls included (C-F7) | `ctrl-.` on the parameter |
| Extract statements into a function (C-F4) | select them, `ctrl-.`; it's named `<function>_part`, rename with `F2` |
| Move functions to another file (C-O3) | select them, `ctrl-.` → **Move … to src/<function>.c** |
| Copy a libmy function you call | `ctrl-.` on the call, or `alt-e l` |

## Updates

The language server updates itself whenever Zed starts. The extension
itself updates once a day (a systemd timer the installer sets up; you get
a notification, then restart Zed). `epitech-zed version` shows what you have.

## Settings

In `~/.config/zed/settings.json`:

```json
"lsp": {
  "epitech": {
    "settings": { "hints": { "magicNumbers": false } }
  }
}
```

The names are the VS Code extension's, without the `epitech.` prefix.

## If something's off

- **Nothing happens?** Check Zed's log (`zed: open log`) for `epitech`; the
  server needs Node, which Zed provides.
- **No Banana errors?** Install `epiclang` (`epitech doctor`).
