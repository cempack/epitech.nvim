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

## If something's off

- **No Banana errors?** Install `epiclang` (`epitech doctor` tells you how).
- **Not formatting?** Run **Epitech: Get Started**: its walkthrough sets
  Epitech as the C formatter.
- Settings: `Ctrl+,` and search "epitech".
