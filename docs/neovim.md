# Neovim: quick guide

epitech.nvim makes Neovim handle the Epitech C Coding Style for you: it
formats, shows Banana's verdict, warns before a function gets too long, and
fixes most violations in one key. This page is the short version; the
[README](../README.md) has everything.

## Install

The easy way is [epitech-toolkit](https://github.com/cempack/epitech-toolkit),
which installs Neovim, LazyVim, this plugin and everything it needs:

```sh
bash <(curl -fsSL https://raw.githubusercontent.com/cempack/epitech-toolkit/main/install.sh)
```

Already have LazyVim? Copy the spec from the README's
[Install](../README.md#install-neovim) section.

## What you get, without doing anything

- **Save = formatted.** The file is laid out the way Banana wants.
- **Banana's errors as you save**, underlined, with the rule (`[Banana] C-L1`).
- **Meters** after each function: `13/20 lines · 2/4 args`, yellow near the
  limit, red past it. `depth 3 ✗ C-C1` on code nested too deep.
- **Hints** for what graders check and Banana can't: magic numbers,
  functions that could be `static`, pointers that could be `const`.

## The keys you'll use

| Key | Does |
|---|---|
| `<leader>ca` | fix what's under the cursor (add `void`, split a line, make a macro…) |
| `<leader>cE` | explain the rule under the cursor, with an example |
| `<leader>cN` | new `.c`/`.h` file: header, guard, added to the Makefile |
| `<leader>cM` | `make`, errors in a list you can jump through |
| `<leader>cT` | run the Criterion tests, failures at their line, coverage |
| `<leader>cB` | check the whole project before you push |
| `<leader>cb` | set up the subject's `bootstrap/` |

And a few commands: `:EpitechNew my_ls` (a whole project that passes Banana),
`:EpitechLib my_strdup` (copy a libmy function in), `:EpitechHooks` (stop
`git push` while a Fatal or Major is left).

## Restructure

The same five refactorings exist in VS Code and Zed
([parity](parity.md)):

| Do | How |
|---|---|
| Sync the header's prototypes | `:EpitechSyncHeader` |
| Move a typedef, macro or prototype to the header (C-H1) | `<leader>ca` on it |
| Pass a struct by pointer, calls included (C-F7) | `<leader>ca` on the parameter |
| Extract statements into a function (C-F4) | select them, `<leader>ca` (or `:'<,'>EpitechExtract name`) |
| Move functions to another file (C-O3) | select them, `:'<,'>EpitechMoveTo src/x.c` |
| Copy a libmy function you call | `<leader>ca` on the call, or `:EpitechLib` |

## If something's off

- **No Banana errors?** `epiclang` isn't installed: run `epitech doctor`.
- **Not formatting?** You need clang-format 21 or newer: `clang-format --version`.
- **A file you didn't write?** `:EpitechIgnore` silences it.
