# Feature parity

What each editor offers, read from the code (`lua/epitech/`,
`vscode/src/extension.js`, `vscode/server/server.js` with `cli.js` behind
Zed's tasks). ✓ means it's there; otherwise how it's done, or **missing**.
The logic is written once (Lua for Neovim, `vscode/src/` for VS Code and
Zed) and `vscode/test/` checks the JavaScript against the Lua.

| Feature | Neovim | VS Code | Zed |
|---|---|---|---|
| Format on save (Banana layout) | ✓ formatter for conform/none-ls | ✓ | ✓ |
| Banana's reports as diagnostics | ✓ | ✓ | ✓ |
| Rule explanations | ✓ `<leader>cE` float, `:EpitechRules` | ✓ hover, Explain action | ✓ hover |
| Function and depth meters | ✓ virtual text | ✓ decorations | ✓ inlay hints |
| File budget (C-O3) | ✓ winbar or lualine | ✓ status bar | ✓ inlay hint on line 1 |
| Hints (C-G9, C-A4, C-A1, C-A2, names) | ✓ | ✓ | ✓ |
| Makefile checks and fixes | ✓ | ✓ | ✓ |
| Fixes: `(void)`, declarations, one statement, switch, static, const | ✓ | ✓ | ✓ |
| Number → macro (C-G9) | ✓ asks the name | ✓ asks the name | ✓ suggested name |
| `(void)` everywhere | ✓ project | ✓ file | ✓ file |
| Sync header prototypes | ✓ `:EpitechSyncHeader` | ✓ command | ✓ source action, task |
| Move to header (C-H1) | ✓ | ✓ | ✓ (asks the header with buttons) |
| Pass struct by pointer (C-F7) | ✓ call sites from clangd, else git | ✓ call sites from git | ✓ call sites from git |
| Extract to a function | ✓ asks the name | ✓ asks the name | ✓ `<function>_part`, rename with clangd |
| Move functions to another file | ✓ `:EpitechMoveTo` | ✓ command, right-click menu | ✓ code action to `<dir>/<function>.c` |
| libmy: add functions | ✓ `:EpitechLib` | ✓ command | ✓ task |
| libmy: action on a missing `my_*` call | ✓ | ✓ | ✓ |
| New project, bootstrap, new file | ✓ | ✓ | ✓ tasks, source actions |
| Header and include guard | ✓ | ✓ | ✓ actions, task |
| Snippets | ✓ blink.cmp, LuaSnip | ✓ | ✓ |
| Project check | ✓ quickfix or Trouble | ✓ sidebar, Problems | ✓ task, source action |
| Untrack build products (C-O1) | ✓ | ✓ | ✓ after a check |
| Silence a file or project | ✓ | ✓ | ✓ |
| make → problems (sub-makes too) | ✓ quickfix | `$gcc` task: no sub-make paths | terminal only |
| Unit tests: failures at their line | ✓ `:EpitechTest` | ✓ Testing view | missing |
| Coverage in the editor | ✓ signs | ✓ coverage view | missing |
| Pre-push hook | ✓ `:EpitechHooks` | missing | missing |
| lazygit entry | ✓ `:EpitechLazygit` | missing | missing |
| Onboarding | README | ✓ walkthrough | install script |
| Setup check | missing | walkthrough steps | missing |
| Last check in the status line | missing | ✓ status bar | n/a |
| Toggle the meters | setup option only | ✓ command | Zed's inlay hint toggle |
| Updates | lazy.nvim | ✓ daily check | ✓ daily timer |
