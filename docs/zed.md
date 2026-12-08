# Zed: quick guide

The Epitech extension makes Zed handle the Epitech C Coding Style: Banana's
errors as you type, formatting on save, quick fixes, and the same snippets as
the Neovim and VS Code versions.

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/cempack/epitech.nvim/main/zed/install.sh | bash
```

The script installs the extension and sets Zed up for it: Epitech formatting
for C, `.h` files treated as C, inlay hints on. It keeps the settings you
already have (and a `settings.json.bak`). Then restart Zed.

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

## Quick fixes: `ctrl-.`

On a line with a problem, `ctrl-.` offers the fix: add `void`, one statement
per line, turn a number into a `#define`, make a pointer `const`… Anywhere in
a file it also offers:

- add the Epitech header, or an include guard to a `.h`
- add this file to the Makefile
- set up `bootstrap/`, or create a new project (plain or CSFML)
- check the whole project
- ignore warnings for this file or project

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
