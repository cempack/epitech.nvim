# VS Code: quick guide

The Epitech extension makes VS Code (or VSCodium, Cursor, Windsurf) handle
the Epitech C Coding Style: it formats on save, shows Banana's errors, and
fixes most of them from the light bulb. Short version here; the
[extension's README](../vscode/README.md) has everything.

## Install

One line, no other setup needed:

```sh
curl -fsSL https://raw.githubusercontent.com/cempack/epitech.nvim/main/vscode/install.sh | bash
```

It finds every VS Code–like editor you have, installs the extension, and
offers to install clang-format 21 if yours is older. After that the
extension updates itself. [epitech-toolkit](https://github.com/cempack/epitech-toolkit)
also installs it.

You also need `epiclang` for Banana's errors (the toolkit installs it).

## What you get

- **Save = formatted** the way Banana wants.
- **Banana's errors** in the Problems panel. Hover one to read the rule with
  an example.
- **Meters** next to each function: `13/20 lines · 2/4 args`, yellow near
  the limit, red past it; functions per file in the status bar.
- **Hints** for what graders check: magic numbers, missing `static`, `const`.
- **Your tests** in the Testing view (the flask icon): run them, see each
  failure at its line, and coverage in the editor.
- **Snippets**: type `main`, `fn`, `sw`, `fori`…

## Everyday use

| Do | How |
|---|---|
| Fix an error | `Ctrl+.` on it, pick the fix |
| New project | `Ctrl+Shift+P` → **Epitech: New Project** |
| Bootstrap | **Epitech: New Bootstrap** (or right-click a folder) |
| New file with header | **Epitech: New Source File** (added to the Makefile) |
| Build | `Ctrl+Shift+B` (make, errors in Problems) |
| Check before pushing | the Epitech icon in the sidebar, or **Epitech: Check the Whole Project** |

## Restructure

The same five refactorings exist in Neovim and Zed ([parity](parity.md)):

| Do | How |
|---|---|
| Sync the header's prototypes | **Epitech: Sync the Header's Prototypes** |
| Move a typedef, macro or prototype to the header (C-H1) | `Ctrl+.` on it |
| Pass a struct by pointer, calls included (C-F7) | `Ctrl+.` on the parameter |
| Extract statements into a function (C-F4) | select them, `Ctrl+.`, type the name |
| Move functions to another file (C-O3) | select them, right-click → **Epitech: Move Functions to Another File** |
| Copy a libmy function you call | `Ctrl+.` on the call, or **Epitech: Add libmy Functions** |

## If something's off

- **No Banana errors?** Install `epiclang` (`epitech doctor` tells you how).
- **Not formatting?** The formatter needs clang-format 21 or newer, and C
  files must use Epitech as their formatter (the default: check that
  `"[c]": { "editor.defaultFormatter": "cempack.epitech" }` isn't overridden
  in your settings).
- Settings: `Ctrl+,` and search "epitech".
