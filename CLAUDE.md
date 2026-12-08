# CLAUDE.md

Guidance for Claude Code in the epitech.nvim repository. Read it fully before the first change. Section 2 (ground rules) is not optional, and section 6 lists facts that were checked by running code, so trust them over memory.

**Quick start:** read §2, run `test/run` (§4), then work through the milestones in §8 and §9 in order. Each milestone ends with green tests, an updated README and one commit per feature.

---

## 1. What this repo is

epitech.nvim is a Neovim plugin for the **Epitech C Coding Style v7.1**, built for LazyVim but usable with any lazy.nvim setup. Today it:

- formats C files and headers so their layout passes Banana (`epiclang`): `format_buffer()` runs clang-format with `epitech.clang-format`, then Lua passes handle what clang-format can't (C-G3 preprocessor nesting, C-L3 spacing inside `#define`, C-L6 blank lines, `**` comment prefixes, continuation indentation);
- inserts Epitech headers for about 40 filetypes (`:EpitechHeader`, `<leader>cH`);
- wraps headers in include guards (`:EpitechGuard`, `<leader>cG`);
- sets 4-space indentation for C buffers (`after/ftplugin/c.lua`).

It deliberately leaves rules about structure and meaning to epiclang. The roadmap in this file fills that gap: live Banana diagnostics, budget meters, hints for the rules Banana never checks, code actions that fix violations, and project-level tools.

Owner: Elliot (GitHub `cempack`), an Epitech student. He uses LazyVim, lazygit and Hardtime. His machine has epiclang and `~/.vim/epitech.vim` (installed by his `epitech-toolkit` setup (formerly epitech-dump-arch), which also installs this plugin and updates it weekly through lazy.nvim).

---

## 2. Ground rules

1. **The formatter runs `dofile` on a Lua file inside `nvim --clean`.** `formatter()` builds a command like `nvim --clean --headless -u ~/.vim/epitech.vim -c "lua dofile('<path>').format_stdout()" -`. In that process the plugin is on neither `runtimepath` nor `package.path`, so the file it runs must not `require("epitech.…")` anything. Today that file is `lua/epitech/init.lua`. Milestone 0 (§8.0) moves the formatter to `lua/epitech/format.lua`, which must stay free of requires; after that move, `init.lua` may require modules. Until then, a top-level `require` in `init.lua` breaks format-on-save. `test/nvim.lua` runs the formatter subprocess, so the suite does catch it.
2. **Never write plugin files into the student's repository.** C-O1 forbids unnecessary files in the repo, and graders see everything that's tracked. Per-project state goes in `vim.fn.stdpath("data") .. "/epitech.nvim/"`. The plugin only creates files in a project when the user explicitly asks for them (scaffolding, new source files, header edits), plus the untracked `.git/hooks/pre-push` from `:EpitechHooks`.
3. **Respect the user's setup.** `setup()` already defines a command or keymap only when the user hasn't defined one with the same name or left-hand side. Do the same for every new command and mapping. Every feature can be turned off through `setup(opts)`.
4. **No new hard dependencies.** The baseline is Neovim ≥ 0.11.2 and its bundled C Treesitter parser. Trouble, Snacks, lualine, blink.cmp, LuaSnip and clangd are optional: use `pcall(require, …)` or `vim.fn.exists(":Trouble") == 2`, with a plain-Neovim fallback (quickfix list, `vim.ui.select`, a statusline function).
5. **Banana is the source of truth.** When Banana's behaviour is unknown (how it counts function lines, whether `switch` adds depth…), measure it with a calibration test against the real epiclang (§10) and record the answer in the rules table's `notes`. A temporary guess gets a `-- calibrate:` comment, never silence. If Elliot has a local clone of Epitech's `banana-coding-style-checker` repo (accessible to Epitech students), read it instead of guessing.
6. **Hints are hints.** Anything that guesses at a rule a grader checks uses severity HINT in its own namespace and can be switched off. When Banana already reports the same code on the same line, drop the hint.
7. **A fix is safe or it isn't offered.** A code action appears only when its rewrite keeps the program's meaning. When the plugin can't be sure, it shows a hint explaining why there is no fix. Every fix is idempotent (no action is offered on its own output), and its output passes the formatter unchanged.
8. **Generated C follows the style and Elliot's taste**: braces on every block, even one-line bodies; 4-space indentation; `(void)` for empty parameter lists; one statement per line; plain, classic C with no clever shortcuts. Tests run generated code through `format_buffer()` and expect no change.
9. **Tests for everything** (§4). `test/run` must pass on a machine without epiclang; tests that need epiclang are gated exactly like the formatter tests are today.
10. **The VS Code extension follows the plugin.** `vscode/` (plain JavaScript, no build step) ports the formatter, Banana, the meters, headers, guards, the hints, the fixes, scaffolding, the project check and the Criterion parser; it runs without Neovim. Data lives once, at the repository root, for both: `shared/rules.json`, `shared/comment_styles.json`, `shared/naming.json`, `epitech.clang-format`, `snippets/`, `templates/` (the libmy and `templates/project/print_error.c`). A change to a ported piece (`format.lua`, `scaffold.lua`, `lib.lua`, `makefile.lua`, `budget.lua`, `banana.parse`, `header.lua`, `project.root`, `hints/*.lua`, `fixes/{void,decl,one_stmt,switch,static,const,macro,makefile}.lua`, `check.repository`, `tests.parse`) goes to `vscode/src/` in the same commit; `vscode/test/` runs the JS against the Lua on every fixture and fails when they differ. New features get a VS Code side when they make sense without Neovim. CI publishes the extension on every push to `main` that touches it (§13).
11. **Commits**: conventional commits as in the history (`feat:`, `fix:`, `test:`, `docs:`, `refactor:`), one feature per commit, README updated in the same commit. Lua style follows the existing code: 2-space indentation, `local function`, comments that explain *why* and cite the rule code (`-- C-L6: …`).

---

## 3. Repository map

Today:

```
after/ftplugin/c.lua        C buffer options (4 spaces, expandtab, comment leaders)
epitech.clang-format        clang-format 21 style for the layout rules
lua/epitech/init.lua        everything: formatter, headers, guards, setup()
test/run                    runs every test (luac -p, then headless nvim scripts)
test/nvim.lua               setup, headers, guards, formatter subprocess
test/header-filetypes.lua   headers for non-C filetypes
test/format-guard.lua       guards + formatter, checked by epiclang (gated)
test/format-style.lua       formatter output, checked by epiclang (gated)
shared/                     data both editors read: rules.json, comment_styles.json
vscode/                     the VS Code extension (src/, test/, scripts/vendor.js)
.github/workflows/ci.yml    test/run on every push; publishes the extension from main
```

Target. Create these as you go; keep the names unless there's a reason not to:

```
lua/epitech/
  init.lua            setup(opts), commands, keymaps, public API (re-exports)
  format.lua          the formatter, moved from init.lua; must never require anything
  config.lua          defaults, validation, merge
  header.lua          comment styles, header detection and insertion, include guards
  project.lua         root, project name, header choice, compile flags, per-project state
  rules.lua           the rules table (data only)
  ts.lua              Treesitter helpers and the function finder
  lsp.lua             the in-process language server (the "fix menu")
  banana.lua          epiclang runner and output parser
  explain.lua         rule float and :EpitechRules
  budget.lua          function budget, file budget, depth meter
  hints/init.lua      hint runner: debounce, namespace, dedup against Banana
  hints/magic.lua  hints/static.lua  hints/types.lua  hints/naming.lua  hints/makefile.lua
  fixes/init.lua      fix registry used by lsp.lua
  fixes/void.lua  fixes/decl.lua  fixes/one_stmt.lua  fixes/switch.lua  fixes/struct_ptr.lua
  fixes/macro.lua  fixes/static.lua  fixes/move_header.lua  fixes/makefile.lua
  header_sync.lua     :EpitechSyncHeader
  makefile.lua        Makefile edits (SRC += …)
  scaffold.lua        :EpitechNew, :EpitechBootstrap, :EpitechNewFile
  split.lua           :EpitechMoveTo
  check.lua           :EpitechCheck and its CI mode
  hooks.lua           :EpitechHooks, :EpitechLazygit
scripts/check.lua     headless entry point for the git hook and lazygit
snippets/package.json
snippets/c.json
test/helpers.lua      shared assertions, temp projects, fake epiclang
test/fixtures/…       C files, Makefiles and expected outputs
```

---

## 4. Tests

- Run everything with `test/run`. It syntax-checks every Lua file with `luac -p`, then runs each script with `nvim --clean --headless -u NONE -l test/<name>.lua` and `EPITECH_NVIM_DIR` set.
- Requirements: Neovim ≥ 0.11.2, clang-format ≥ 21 (older versions can't load `epitech.clang-format`) and `luac`. epiclang and `~/.vim/epitech.vim` are optional: tests that need them are skipped when either is missing, like `format-guard.lua` and `format-style.lua` today. epiclang isn't publicly available, so expect those tests to skip on any machine other than Elliot's.

**Fresh machine** (a cloud container, CI). These steps set up the suite on Ubuntu:

```sh
# Neovim 0.11 from the official release (it ships the C Treesitter parser)
curl -L -o /tmp/nvim.tar.gz https://github.com/neovim/neovim/releases/download/v0.11.4/nvim-linux-x86_64.tar.gz
tar -xzf /tmp/nvim.tar.gz -C /opt
ln -sf /opt/nvim-linux-x86_64/bin/nvim /usr/local/bin/nvim

# clang-format 21 (add --break-system-packages where pip asks for it)
pip install "clang-format>=21,<22"
```

When no Lua is installed, this stand-in for `luac -p` checks syntax with Neovim's LuaJIT. Save it as `luac` on `PATH` and make it executable:

```sh
#!/bin/sh
# Stand-in for `luac -p`: syntax-checks each file with Neovim's LuaJIT.
[ "$1" = "-p" ] && shift
for file in "$@"; do
    LUAC_FILE="$file" nvim --clean --headless \
        +'lua local ok, err = loadfile(os.getenv("LUAC_FILE")) if not ok then io.stderr:write(err .. "\n") os.exit(1) end os.exit(0)' \
        || exit 1
done
```

The coding style PDF is not in this repository and must never be committed: it's Epitech's document. §5 is the reference; if Elliot provides a copy, keep it outside the repo.
- A new test file starts with the first three lines of `test/nvim.lua` (runtimepath and `package.path`), uses plain `assert` plus `assert_equal`, prints one line on success, and gets added to `test/run` (inside the gated block if it needs epiclang).

Add `test/helpers.lua` in Milestone 0:

- `assert_equal(actual, expected, label)`, moved from `test/nvim.lua`.
- `temp_project(files)` creates a temp directory from `{ ["src/main.c"] = { …lines }, … }`, runs `git init` and `git add -A` (several features rely on `git ls-files`), and returns the root plus a `cleanup()`.
- `with_fake_epiclang(stderr_lines, fn)` writes an `epiclang` script to a temp bin directory that prints the given lines to stderr and exits 0, prepends that directory to `vim.env.PATH`, runs `fn`, then restores `PATH`. The runner, the parser, the project check and the hook can then be tested anywhere; the real tool is only needed for calibration.
- `buffer(name, lines)` creates a named buffer with filetype `c` and makes it current.

Code actions are tested through the real LSP path: start the server on a buffer, `client:request_sync("textDocument/codeAction", params, 1000, buf)`, apply with `vim.lsp.util.apply_workspace_edit(action.edit, client.offset_encoding)` (verified in §6.3). Fixtures live in `test/fixtures/fixes/<fix>/<case>.before.c` and `.after.c`. Each fix test checks three things: the output matches `.after.c`, no action for the same rule is offered on the output (idempotence), and `format_buffer()` leaves the output unchanged.

Calibration tests (§10) go in `test/calibrate.lua`, run only when epiclang exists, and print what they measured.

---

## 5. The coding style in one table

**Severity.** Fatal: the project is rejected and not graded at all. Major: structural, fix first. Minor: presentation, repeated violations hurt. Info: good practice. Rules that aren't written in the PDF ("implicit rules") count as Info.

**Checked by.** Banana (🍌, automatic), Grader (👤, a person reads the code), or Both. Banana fully checks 27 rules, partly checks 8, and never checks 7.

| Code | Name | Severity | Checked by | In short |
|---|---|---|---|---|
| C-O1 | Contents of the repository | Major | Banana | No compiled (`.o`, `.a`, `.so`…), temporary (`*~`, `#*#`) or unnecessary files in the repo. |
| C-O2 | File extension | Major | Grader | C sources only use `.c` and `.h`. |
| C-O3 | File coherence | Major | Both | One logical entity per file; at most 10 functions per file, at most 5 of them non-static. |
| C-O4 | Naming files and folders | Minor | Both | English snake_case names that say what the file holds (`string_toolbox.c`, not `string.c`); abbreviations only if still clear. |
| C-G1 | File header | Minor | Banana | Every `.c`, `.h` and Makefile starts with the Epitech header, with a meaningful description. |
| C-G2 | Separation of functions | Minor | Banana | Exactly one empty line between function implementations. |
| C-G3 | Indentation of preprocessor directives | Minor | Banana | Directives are indented by nesting level (4 spaces), independently of the code. |
| C-G4 | Global variables | Major | Banana | No global variables, only `const` globals. |
| C-G5 | include | Major | Banana | `#include` only header files. |
| C-G6 | Line endings | Minor | Banana | Unix line endings, no `\r` anywhere, no line ending with a backslash. |
| C-G7 | Trailing spaces | Minor | Banana | No trailing whitespace. |
| C-G8 | Leading/trailing lines | Minor | Banana | No empty lines at the start of a file, at most one at the end. |
| C-G9 | Constant values | Minor | Grader | Non-trivial constants go in a macro or a global constant. |
| C-G10 | Inline assembly | Fatal | Banana | Never use inline assembly. |
| C-F1 | Coherence of functions | Minor | Grader | A function does one thing, at one level of abstraction. |
| C-F2 | Naming functions | Minor | Both | English snake_case names that contain a verb and say what the function does. |
| C-F3 | Number of columns | Major | Banana | At most 80 columns per line, the newline included, tabs counting as several columns; Makefiles too. |
| C-F4 | Number of lines | Major | Banana | A function body has at most 20 lines. |
| C-F5 | Number of parameters | Major | Banana | At most 4 parameters; variadics may not be used to get around that. |
| C-F6 | Functions without parameters | Major | Banana | Write `(void)`, never `()`. |
| C-F7 | Structures as parameters | Major | Banana | Pass structs by pointer, never by copy. |
| C-F8 | Comments inside a function | Minor | Banana | No comments inside function bodies; put one above the function instead. |
| C-F9 | Nested functions | Major | Banana | No nested functions (a GNU extension). |
| C-L1 | Code line content | Major | Both | One statement per line (a `for` loop's three parts excepted); no assignment inside a condition, no `cond && f();` tricks. |
| C-L2 | Indentation | Minor | Both | 4 spaces per level, no tabs, one level per scope. |
| C-L3 | Spaces | Minor | Banana | Single spaces as separators, around binary and ternary operators, after commas and keywords; none before a call's `(`, a `;` or a `,`. |
| C-L4 | Curly brackets | Minor | Banana | Opening brace at the end of the line, except function definitions (own line); closing brace alone, except `else`, `do while`, struct and enum. |
| C-L5 | Variable declarations | Major | Banana | Declare at the start of the function, one variable per statement (`for` initializers excepted). |
| C-L6 | Blank lines | Minor | Banana | One blank line after the declarations and no other blank line inside a function. |
| C-V1 | Naming identifiers | Minor | Both | English snake_case; typedef names end in `_t`; macros, global constants and enum values in UPPER_SNAKE_CASE. |
| C-V2 | Structures | Major | Grader | A struct groups data that forms a coherent entity and stays small. |
| C-V3 | Pointers | Minor | Banana | The `*` sticks to the name (`int *a`), with matching rules for casts (`(int *) ptr`). |
| C-C1 | Conditional branching | Major | Banana | At most 3 branches per `if` chain; no nesting depth of 3 or more, where `else if` counts as an `if` inside an `else`. |
| C-C2 | Ternary operators | Major | Both | Simple ternaries only, never nested or chained, and their value must be used. |
| C-C3 | goto | Major | Banana | No `goto`. |
| C-H1 | Content | Major | Both | Prototypes, types, structs, enums, global declarations, macros and `static inline` functions only appear in headers; no conditional preprocessing in `.c` files. |
| C-H2 | Include guard | Major | Banana | Headers use `#ifndef` / `#define` / `#endif` guards. |
| C-H3 | Macros | Major | Banana | A macro is one statement on one line, and not a shortcut for a long expression. |
| C-A1 | Constant pointers | Info | Grader | Mark pointed-to data `const` when the function doesn't modify it. |
| C-A2 | Typing | Info | Grader | Use the most precise type (`size_t`, `uint8_t`, `ptrdiff_t`…). |
| C-A3 | Line break at the end of file | Info | Banana | Files end with a newline. |
| C-A4 | static | Info | Grader | Functions and globals used only in their own file are `static`. |

**Language extensions.** The PDF lists `__attribute__((noreturn))` (use `[[noreturn]]`), `#pragma once` (use `#ifndef`/`#define`/`#endif`) and `\e` (use `\x1B`) as unsupported: Banana's behaviour on them is undefined.

**Makefile header.** The PDF's Makefile example shows `###` on the inner header lines, while Epitech's official Vim config (Epitech/vim-epitech, `epitech.vim`) writes `##`. The plugin writes `##`, as the official config and the existing tests do. Detection must accept both.

---

## 6. Verified facts

These were checked by running code (Neovim 0.11.4, clang-format 21.1.8, October 2026). Re-check them if versions change.

### 6.1 epiclang

- The existing tests run `epiclang -x c -fsyntax-only <file>`, which works for `.h` files too.
- A clean file gives exit code 0 and empty stderr. Violations are clang warnings on **stderr**, and the exit code stays 0.
- Line format (from cs2's parser and the epiclang-macos README):
  `src/main.c:3:50: warning: [Banana] [Major] multiple statements on the same line (C-L1)`.
  Some entries may have no line or column (cs2's regex allows `file: warning: …`). Levels are `Fatal`, `Major`, `Minor`, `Info`. Codes can have two digits (`C-G10`).
- Errors in a header are printed again for every file that includes it.
- Other compiler output (real errors, `1 warning generated.`) is mixed in. Ignore every line without `[Banana]`; clangd already shows compile errors.
- Measured on Elliot's machine (§10): epiclang prints every warning **twice** in one run, each followed by clang's source excerpt (`   8 | int computeSum(…)` and a `^` line), and a header's warnings come after `In file included from …:8:` with the header's absolute path (when included through an absolute `-I`). It never reports C-O4. It counts a tab as 4 columns for C-F3 (`100-character line` for a tab and 96 characters). Run on a Makefile, it reads it as C (C-G4 on `all:`, C-L2 on recipe tabs, C-G1 even with a correct `##` header), so it can't check Makefiles.
- `#include "my.h"` only resolves with `-I include`, or with the flags from `compile_commands.json`.
- Lua patterns, tested on the lines above:

```lua
local WITH_POS = "^(.-):(%d+):(%d+): %a+: %[Banana%] %[(%a+)%] (.-) %((C%-%u%d+)%)%s*$"
local NO_POS = "^(.-): %a+: %[Banana%] %[(%a+)%] (.-) %((C%-%u%d+)%)%s*$"
-- path, line, col, level, message, code = line:match(WITH_POS)
-- path, level, message, code = line:match(NO_POS)
```

### 6.2 Treesitter C (the parser bundled with Neovim 0.11.4)

Neovim ships the C parser (`lib/nvim/parser/c.so`), so nvim-treesitter is not needed. Shapes observed by dumping trees:

| Code | Tree |
|---|---|
| `#pragma once` | `preproc_call` (`preproc_directive` `#pragma`, `preproc_arg` `once`) |
| `#define BUFFER_SIZE 4096` | `preproc_def` (`identifier`, `preproc_arg`) |
| `typedef struct player_s {…} player_t;` | `type_definition` > `struct_specifier`, then `type_identifier` `player_t` |
| `__attribute__((noreturn)) void die(void);` | `declaration` > `attribute_specifier` |
| `int print_help();` | `declaration` > `function_declarator` > `parameter_list` with **no children** |
| `int f(void)` | `parameter_list` with one `parameter_declaration` whose type is `primitive_type` `void`; not a parameter |
| `static char *dup_str(char const *s, int a, ...)` | `function_definition` with `storage_class_specifier` `static`; `pointer_declarator` wraps the `function_declarator`; `...` is `variadic_parameter` |
| `int i, j = 0;` | one `declaration` with an `identifier` (`i`) and an `init_declarator` (`j`, value) |
| `char buffer[4096];` | `declaration` > `array_declarator` > `number_literal` |
| `a = j = i = 0;` | right-nested `assignment_expression`s |
| `str[i++] = 'A';` | `assignment_expression` > `subscript_expression` > `update_expression` |
| `if ((fd = open(p, O_RDONLY)) == -1)` | `if_statement` > `parenthesized_expression` > `binary_expression` > `parenthesized_expression` > `assignment_expression`; `-1` is one `number_literal` |
| `else if (…)` | `if_statement` > `else_clause` > `if_statement` |
| `else {…}` | `else_clause` > `compound_statement` |
| `switch` | `switch_statement` > `compound_statement` > `case_statement`s (`default:` is a `case_statement` without a value) |
| `player.name` | `field_expression` (`identifier`, `field_identifier`); the `.` or `->` is an anonymous child |
| `(a != c) && my_putstr("…");` | `expression_statement` > `binary_expression` with a `call_expression` operand |
| `"\e[31m"` | `string_literal` > `escape_sequence` `\e` |
| `NULL`, `// text` | `null`, `comment` |

Always search down the declarator chain for the `function_declarator`, because pointer-returning functions wrap it. To confirm a shape, use the dump script in the appendix.

### 6.3 An in-process language server works

`vim.lsp.start({ cmd = fn })` accepts a Lua function that receives `dispatchers` and returns `{ request, notify, is_closing, terminate }` (`vim.lsp.rpc.PublicClient`). Returning `positionEncoding = "utf-8"` from `initialize` makes ranges byte-based, which matches Treesitter. `vim.lsp.buf.code_action()` (LazyVim's `<leader>ca`) merges this client's actions with clangd's. Client-side commands go in `vim.lsp.commands[name] = function(command, ctx) … end`; use them for fixes that need input. The skeleton in §8.3 was run: it offered the C-F6 action, `offset_encoding` came back as `utf-8`, and applying the edit produced `int print_help(void);`.

### 6.4 Snippets in blink.cmp (LazyVim's default completion)

blink's snippet source loads every path in `sources.providers.snippets.opts.search_paths`. A path containing a VS Code–style `package.json` (`contributes.snippets[]` with `language` and `path`) is loaded through that manifest. The default list is `{ vim.fn.stdpath("config") .. "/snippets" }`, and setting the option replaces it, so keep the default when adding the plugin's folder. LuaSnip users load the same folder with `require("luasnip.loaders.from_vscode").lazy_load({ paths = { dir } })`. Don't use VS Code regex transforms in snippet bodies: Neovim's snippet expansion doesn't support them.

### 6.5 Neovim APIs to lean on

`vim.fs.root(buf, { ".git", "Makefile" })`, `vim.system` (async, `:kill()`), `vim.diagnostic.set`, `nvim_buf_set_extmark` (`virt_text`, `virt_text_pos = "eol"`, `virt_lines`), the window-local `winbar` option, `vim.ui.select` and `vim.ui.input` (LazyVim routes them to Snacks), `vim.lsp.util.open_floating_preview`, `vim.fn.setqflist({}, " ", { title = …, items = … })`, `vim.json.decode`, `vim.uv`. Neovim 0.11 also has `vim.diagnostic.config({ virtual_lines = true })`; that's the user's choice, so never change their diagnostic config.

### 6.6 Neovim 0.12 (checked with 0.12.5 on Elliot's machine)

- `vim.glob.to_lpeg("#*#")` no longer matches `#notes.c#` (`*.o`, `*~` and `vgcore.*` still match). The project check matches its C-O1 patterns with a plain Lua pattern instead.
- `vim.system` raises an error when `cwd` doesn't exist (0.11 didn't get there in practice). `project.files` returns nil for a missing root, which happens when a check finishes after its project was deleted.

---

### 6.7 CSFML

- CSFML 3 installs its headers in `/usr/include/CSFML/` (`#include <CSFML/Graphics.h>`), CSFML 2 in `/usr/include/SFML/`. Checked November 2026: Arch `csfml 1:3.0.0-1`; Ubuntu 26.04 `libcsfml-dev 3.0.0-1` (what Epitech's PPA `epitech-cpool` pulls); Ubuntu 24.04 `2.6.0`. The library names (`-lcsfml-graphics`…) are the same.

## 7. Configuration

`require("epitech").setup(opts)`. Calling `setup()` with no argument must keep working: the README spec and the dump call it that way.

```lua
{
  diagnostics = {
    enabled = true,
    cmd = "epiclang",
    args = { "-x", "c", "-fsyntax-only" }, -- include flags are added per project
    events = { "BufWritePost", "BufReadPost" },
  },
  explain = { keymap = "<leader>cE" },
  budget = {
    functions = true,          -- "13/20 lines · 2/4 args" after each signature
    file = "winbar",           -- "winbar" | "lualine" (component only) | false
    depth = true,
    max_lines = 20, warn_lines = 17,
    max_args = 4,
    max_functions = 10, max_non_static = 5,
    max_depth = 3, show_depth_from = 2,
    max_branches = 3,
  },
  hints = {
    enabled = true,
    severity = vim.diagnostic.severity.HINT,
    magic_numbers = { enabled = true, allow = { 0, 1, -1, 84 } },
    static = true,
    types = true,
    naming = { enabled = true, verbs = nil, vague_files = nil }, -- nil = built-in lists
  },
  makefile = { enabled = true, tab_width = 8 },
  fixes = { enabled = true },
  check = { keymap = "<leader>cB", fail_on = { "fatal", "major" } },
  scaffold = { keymap = "<leader>cN", cc = "epiclang", cflags = "" },
}
```

`84` is in the default allow list because it's Epitech's conventional error exit code; without it, every `return 84;` would light up. `makefile.tab_width = 8` is a conservative guess for how wide a recipe tab is; see §10.

Validation: an unknown key gives one warning through `vim.notify`; a wrong type raises an error naming the key path.

**Keymaps** (only set when free, each configurable or disabled with `false`): `<leader>cE` explains the rule under the cursor, `<leader>cB` runs the project check and `<leader>cN` creates a source file (asked for by Elliot); the existing `<leader>cH` and `<leader>cG` stay. Everything else is a command. LazyVim already uses `<leader>ca` (code actions, where the fixes appear), `<leader>cd`, `<leader>cf`, `<leader>cr`, `<leader>cR`, `<leader>cs`, `<leader>cS`, and its clangd extra uses `<leader>ch`; don't take those.

**Highlight groups** (defined with `default = true` so colorschemes can override): `EpitechBudgetOk` → `Comment`, `EpitechBudgetNear` → `DiagnosticWarn`, `EpitechBudgetOver` → `DiagnosticError`, `EpitechWinbar` → `WinBar`.

**Namespaces**: `epitech.banana`, `epitech.hints`, `epitech.makefile`, `epitech.budget`, `epitech.depth`.

---

## 8. Groundwork and shared pieces

### 8.0 Milestone 0: groundwork

1. **Move the formatter** (`format_buffer`, `format_stdout` and their helpers, `style_file`) to `lua/epitech/format.lua`. It computes the plugin directory from its own path, keeps its own small C header check, and requires nothing. `formatter()` now runs `dofile` on `format.lua`. `init.lua` re-exports `format_buffer` and `format_stdout`. `format_buffer()` only works on the current buffer today; give it an optional `buf` argument, because header sync, fixes and tests need to format other buffers. Existing tests pass unchanged.
2. **Move headers and guards** (`comment_styles`, `header_lines`, `existing_header`, `has_header`, the guard helpers including the `#pragma once` fix from §13) to `lua/epitech/header.lua`. Keep `insert_header` and `insert_guard` exported from `init.lua`.
3. **`config.lua`**: the defaults in §7, a deep merge, and validation.
4. **`project.lua`**:
   - `root(buf)`: `vim.fs.root(buf, { ".git", "Makefile" })`, falling back to the file's directory.
   - `name(root)`: `NAME = …` from the Makefile, else the project line (line 3) of an existing Epitech header, else the directory name.
   - `include_flags(root, file)`: from `compile_commands.json` when present (keep `-I`, `-isystem`, `-D`, `-std=`; drop `-c`, `-o <x>` and the file itself), else `-I<root>/include` when that directory exists, plus `-I<root>`.
   - `state(root)` and `save_state(root, tbl)`: JSON in `stdpath("data")/epitech.nvim/projects.json`, keyed by the absolute root.
   - `project_header(root)`: the remembered choice, else `include/<name>.h`, else the only `.h` in `include/`, else ask with `vim.ui.select` and remember the answer.
5. **`test/helpers.lua`** (§4).

### 8.1 Rules table: `lua/epitech/rules.lua`

Data only, one entry per rule in PDF order:

```lua
{
  code = "C-L1",
  title = "Code line content",
  severity = "major",          -- "fatal" | "major" | "minor" | "info"
  checker = "both",            -- "banana" | "grader" | "both"
  summary = "One statement per line; a for loop's three parts are the only exception.",
  bad = { "a++; b++;" },
  good = { "a++;", "b++;" },
  notes = nil,                 -- calibration results, e.g. "blank lines count toward C-F4"
}
```

Also export `by_code`, `extensions` (the three unsupported constructs with their replacements) and `severity_rank = { fatal = 1, major = 2, minor = 3, info = 4 }`. Write summaries and examples in your own short words, from §5 (and the PDF when Elliot provides one; never paste its text).

**Tests:** 42 entries with unique codes; severity and checker match §5 exactly (hard-code the expected map in the test); every entry has a non-empty `summary`, `bad` and `good`.

### 8.2 Function finder: `lua/epitech/ts.lua`

```lua
---@class epitech.Function
---@field name string
---@field node TSNode            function_definition
---@field is_static boolean
---@field params TSNode[]        parameter_declaration nodes, (void) excluded
---@field variadic boolean
---@field param_list TSNode
---@field signature_row integer  0-based row holding the function name
---@field body TSNode            compound_statement
---@field body_lines integer     lines strictly between { and } (calibrate, §10)
---@field start_row integer
---@field end_row integer

M.parser(buf)                -- pcall around vim.treesitter.get_parser; nil without a C parser
M.functions(buf)             -- epitech.Function[]
M.prototypes(buf)            -- { name, node, row, empty_params }[] for declarations with a function_declarator
M.function_declarator(node)  -- walks pointer_declarator / parenthesized_declarator chains
M.text(node, source)
M.project_functions(root)    -- { [name] = { file, is_static, row } } over tracked .c files
```

Cache per buffer by `vim.b[buf].changedtick`, so budgets, hints and fixes share one walk per edit. `project_functions` parses file contents with `vim.treesitter.get_string_parser` and caches per file by modification time.

**Tests:** a fixture with a static function, a pointer-returning one, `(void)`, `()`, a variadic, a signature spread over two lines, and Epitech's `{` on its own line.

### 8.3 Fix menu: `lua/epitech/lsp.lua` and `lua/epitech/fixes/init.lua`

An in-process language server named `epitech`, started for `c` and `make` buffers (FileType autocmd) when `fixes.enabled` is on. It implements only:

- `initialize` → `{ capabilities = { codeActionProvider = { codeActionKinds = { "quickfix", "refactor.rewrite" } }, positionEncoding = "utf-8" }, serverInfo = { name = "epitech.nvim" } }`
- `textDocument/codeAction` → asks every registered fix for actions in `params.range`
- `shutdown` → `nil`; the `exit` notification calls `dispatchers.on_exit(0, 15)`
- any other request → a `nil` result

No text sync is needed: fixes read the buffer directly through `vim.uri_to_bufnr`.

Fix modules return:

```lua
{
  id = "void",
  rules = { "C-F6" },
  actions = function(buf, range) return {} end, -- lsp.CodeAction[]
}
```

An action is either edit-based (`edit = { changes = { [uri] = { { range = …, newText = … } } } }`, ranges straight from Treesitter: 0-based rows, byte columns) or command-based (`command = { title = …, command = "epitech.<id>", arguments = { … } }`), with the command handled client-side in `vim.lsp.commands["epitech.<id>"]`. Use commands when the fix needs input (a macro name, a header) or touches files on disk.

This skeleton was run on Neovim 0.11.4 and applied an edit successfully:

```lua
local function create_server(dispatchers)
  local closing, next_id = false, 0
  local srv = {}

  function srv.request(method, params, callback)
    next_id = next_id + 1
    local result
    if method == "initialize" then
      result = {
        capabilities = { codeActionProvider = true, positionEncoding = "utf-8" },
        serverInfo = { name = "epitech.nvim" },
      }
    elseif method == "textDocument/codeAction" then
      local buf = vim.uri_to_bufnr(params.textDocument.uri)
      result = require("epitech.fixes").actions(buf, params.range)
    end
    vim.schedule(function()
      callback(nil, result)
    end)
    return true, next_id
  end

  function srv.notify(method)
    if method == "exit" then
      dispatchers.on_exit(0, 15)
    end
    return true
  end

  function srv.is_closing()
    return closing
  end

  function srv.terminate()
    closing = true
  end

  return srv
end

vim.lsp.start({ name = "epitech", cmd = create_server, root_dir = root }, { bufnr = buf })
```

`:checkhealth vim.lsp` and `:LspInfo` will list a client called `epitech`; that's expected, so mention it in the README.

---

## 9. Features

Build them in this order. Each section gives the rules involved, what the user sees, how to build it, edge cases, tests, and when it's done.

### Milestone 1: live feedback

#### 9.1 Live Banana diagnostics (`banana.lua`)

**Rules:** every rule Banana checks.

**User sees:** when a C file or header is opened or saved, Banana's complaints appear as normal diagnostics (signs, virtual text, `]d`, Trouble), with `source = "Banana"` and `code = "C-L1"`.

**Build:**
- Autocmds on `diagnostics.events` for C buffers (`.h` files are filetype `c` through the README's `vim.filetype.add`).
- Resolve the root and include flags (`project.lua`), then run `vim.system({ cmd, args…, flags…, file }, { cwd = root, text = true }, on_exit)`. Keep one job per buffer and kill the previous one when a new save comes in.
- Parse stderr with the §6.1 patterns. Keep entries whose path, resolved against the root, is this buffer's file; drop the rest (header repeats). Entries without a position go on line 0, column 0.
- Severity: Fatal and Major → ERROR, Minor → WARN, Info → INFO. Prefix Fatal messages with `FATAL: `, since a fatal means the project isn't graded.
- `vim.diagnostic.set(ns_banana, buf, diags)` inside `vim.schedule`.
- epiclang missing: one `vim.notify` per session ("epiclang not found: live Banana diagnostics are off"), then nothing.
- Expose `M.run(buf)` and a pure `M.parse(stderr, file, root)` for tests and for §9.21.

**Edge cases:** an unnamed buffer is skipped; a file outside any project uses its own directory as root.

**Tests:** `parse()` on canned output containing header repeats, an entry without position, a real clang error and `N warnings generated.`; an end-to-end run with the fake epiclang; a gated real run on `test/fixtures/banana/bad.c` that expects at least C-L1 and C-F2.

**Done when:** saving that fixture with the real epiclang shows exactly the codes epiclang prints for it, at the right positions, and nothing for other files.

#### 9.2 Rule explainer (`explain.lua`)

**Rules:** all 42.

**User sees:** `<leader>cE` (or `:EpitechExplain [code]`) on a line with a Banana diagnostic or an epitech hint opens a float:

```
C-L1 · Code line content                 Major · 🍌👤
One statement per line; a for loop's three parts are
the only exception.
✗  a++; b++;
✓  a++;
   b++;
```

With several codes on the line, use the one under the cursor column, else ask with `vim.ui.select`. With no diagnostic on the line, open the picker. `:EpitechRules` lists all rules in `vim.ui.select` (`C-L1  Code line content  (Major)`); choosing one opens the float.

**Build:** `vim.lsp.util.open_floating_preview(lines, "markdown", { border = "rounded", focus_id = "epitech_explain" })`, with the examples in a fenced `c` block so they get highlighted. A pure `M.lines(rule, diagnostic)` builds the content.

**Tests:** the rules table test (§8.1); `M.lines()` output for one rule with and without a diagnostic; the picker gets 42 items.

### Milestone 2: budgets

#### 9.3 Function budget (`budget.lua`)

**Rules:** C-F4, C-F5.

**User sees:** at the end of each function's signature line, `13/20 lines · 2/4 args`. Dim below `warn_lines`, warning color from `warn_lines`, error color past `max_lines`; the args part turns red past `max_args`. A variadic shows as `2/4 args + …`.

**Build:** extmarks in `epitech.budget` on `signature_row`, the line with the function name (in Epitech style the `{` is on the next line). Update with a 150 ms debounce on `BufEnter`, `TextChanged`, `TextChangedI` and `InsertLeave`.

**Calibrate (§10):** whether blank lines, comment lines, the C-L6 blank line and the continuation lines of a multi-line statement count toward the 20.

**Tests:** a fixture with 13-, 17-, 20- and 21-line bodies and 0, 1, 4 and 5 parameters → expected extmark texts and highlight groups; the gated calibration test.

**Done when:** the meter agrees with epiclang's C-F4 and C-F5 verdicts on every calibration fixture.

#### 9.4 File budget (`budget.lua`)

**Rules:** C-O3.

**User sees:** a winbar `src/parser.c   functions 8/10 · non-static 5/5`; each count turns to the warning color at its limit and the error color past it. With `budget.file = "lualine"` there's no winbar and `require("epitech").file_budget()` returns the text for a lualine component.

**Build:** set a window-local winbar only when the window's winbar is empty or was set by the plugin (`vim.w[win].epitech_winbar = true`), on `BufWinEnter` and `WinEnter`, and clear it when the window switches to a non-C buffer. Use `%{%v:lua.require'epitech.budget'.winbar()%}`, cached per `changedtick`. For headers, show the bar only when they define functions (`static inline`).

**Tests:** the winbar string on fixtures; a user-defined winbar is never overwritten.

#### 9.5 Nesting depth meter (`budget.lua`)

**Rules:** C-C1.

**User sees:** at the end of control statements from depth `show_depth_from` (2) on: `depth 2`, `depth 2 (else + if)` on an `else if`, and `depth 3 ✗ C-C1` in the error color from `max_depth`. On the first `if` of a chain with more than 3 branches: `4 branches ✗ C-C1`.

**Depth rule**, from the PDF's own unfolded examples: inside a function body, an `if`, `while`, `for` or `do` sits one level below the nearest enclosing control statement (the function's top level is 0). An `if` that is the direct child of an `else_clause` is nested in the `else` of the previous `if`, so it sits one level below that `if`. Expected results:

| Code | Depths |
|---|---|
| `while { for { if } }` | 1, 2, 3 → violation |
| `if / else if / else if` | 1, 2, 3 → violation |
| `if {} else if { while {} }` | 1, 2, 3 → violation |
| `if / else if / else` | 1, 2 → fine |
| `while { if }` | 1, 2 → fine |

**Branches:** 1 + the number of `else if` + 1 if there's a final `else`. More than 3 is a violation (`if / else if / else if / else` = 4).

**`switch`:** unknown whether Banana counts it. Count it as a level until §10 says otherwise.

**Tests:** a fixture with every row of the table → expected labels per row; the gated calibration test.

### Milestone 3: hints for what Banana can't see

`hints/init.lua` runs the hint modules on `BufEnter`, `TextChanged`, `TextChangedI` and `InsertLeave` with a 250 ms debounce (the subprocess-based static check runs on `BufWritePost` instead), writes to `epitech.hints` with `hints.severity`, `source = "epitech.nvim"` and `code = "C-…"`, and drops a hint when `epitech.banana` has the same code on the same line. `:EpitechHints on|off` toggles them. Hint modules are pure: `run(src, path, ctx) -> diagnostics`, so §9.21 can call them on files that aren't open.

#### 9.6 Magic numbers (`hints/magic.lua`, `fixes/macro.lua`)

**Rules:** C-G9 (grader), with C-H1 deciding where macros go.

**User sees:** a hint on number literals inside function bodies that aren't in `allow`: `C-G9 name this number?`. Code action **Extract 4096 into a macro…** asks for a name with `vim.ui.input` (prefilled when there's an obvious one, such as `BUFFER_SIZE` for an array size), checks it against `^[A-Z][A-Z0-9_]*$`, and offers an existing project macro with the same value first.

**Build:** query `(number_literal)` under `function_definition` bodies; `#define`s, enums and global `const`s are outside bodies, so they're never flagged. The fix, a client-side command, inserts `#define NAME value` into the project header inside the guard (after the last `#define`, else right after the guard's own `#define`, indented by the C-G3 logic), then replaces this literal, or every identical literal in the file when the user picks "all N occurrences". It adds `#include "<header>.h"` to the `.c` if it's missing.

**Tests:** hints on a fixture (flags 4096; not 0, 1, -1, 84; nothing in `#define`s or global consts); the fix result; idempotence; name validation.

#### 9.7 Could be static (`hints/static.lua`, `fixes/static.lua`)

**Rules:** C-A4 (grader), C-O3.

**User sees:** a hint on non-static functions that no other file uses: `C-A4 only used in this file`. Code actions: **Add static**, plus **Add static and remove the prototype from include/x.h** when a header declares it.

**Build:** for each non-static function other than `main`, run `git grep -l -w -F -- <name>` in the root (async, on save, cached per file and `changedtick`). A mention in another `.c` file means it's used elsewhere; a prototype in a header alone doesn't. The fix inserts `static ` at the start of the definition (keeping `static inline` order if relevant). Offer prototype removal only when the definition comes before every use in its own file; otherwise removing it would break compilation.

**Tests:** a temp project where `a.c` has a helper used only internally and `b.c` uses another file's function → expected hints and edits.

#### 9.8 Const and precise types (`hints/types.lua`)

**Rules:** C-A1, C-A2 (both grader, Info).

**User sees:** `C-A1 str is never modified → char const *str` on the parameter and `C-A2 holds a length → size_t?` on `int len = my_strlen(str);`. Code action for C-A1: **Make str const**, which rewrites the parameter as `char const *str` (the PDF's examples put `const` after the type) in the definition and in the header prototype.

**C-A1 detection** (pointer parameter `p`, one pointer level in v1). The hint appears only when none of these happen:
- a write through it: `*p = …`, `*p += …`, `p[i] = …`, `(*p)++`, `p[i]++`, `p->f = …`, `p->f++`;
- `p` passed to a function, unless that function's prototype (project headers, via the finder) takes `const` at that position;
- `p` returned, or assigned to another non-const pointer.

When any use is unclear, there's no hint.

**C-A2:** `int` variables initialized or assigned from `strlen(`, `my_strlen(` or `sizeof` get a hint. No fix in v1: changing a type ripples into comparisons and format strings.

**Tests:** positive and negative fixtures for each condition above.

#### 9.9 Naming coach (`hints/naming.lua`)

**Rules:** C-F2, C-O4, C-V1 (all checked partly by Banana, partly by a grader).

**User sees:** hints on function names with no verb (`C-F2 no verb → get_vowels_number?`, with a suggestion only when one is obvious), on vague file names at line 1 (`C-O4 vague name: utils.c`), on typedef names without `_t`, and on macros, enum values or global constants that aren't UPPER_SNAKE_CASE (C-V1). The Banana dedup rule applies, so whatever Banana already reports for C-V1 doesn't show twice.

**Verb check:** split on `_`, ignore a leading `my`, and accept the name when one word is a verb from the list or starts with one (`putstr`). Skip the lib/my classics (`my_strlen`, `my_putstr`, `my_getnbr`, `my_revstr`, `my_strcpy`, `my_strdup`…) and `main`. Starting verb list (configurable): get, set, is, has, can, create, init, new, free, destroy, delete, remove, add, insert, append, push, pop, put, print, display, show, write, read, open, close, load, save, parse, handle, process, compute, calculate, count, find, search, check, validate, update, apply, build, make, convert, copy, dup, move, swap, sort, fill, clear, reset, run, exec, start, stop, alloc, draw, render, split, join, trim, format, concat, compare, match, send, receive, connect, wait, toggle, enable, disable, list, dump, eval, solve, generate, pick, select, filter, merge, sum, reverse, rotate.

**Vague file names** (configurable): utils, util, tools, tool, misc, helpers, helper, functions, funcs, algo, algorithm, string, strings, stuff, common, temp, tmp, new, old.

**Tests:** fixtures for each case, with negatives (`my_strlen`, `get_x`, `pixel_t`).

#### 9.10 Makefile checks (`hints/makefile.lua`, `fixes/makefile.lua`)

**Rules:** C-G1, C-F3, C-G6, C-G7, C-G8, C-A3.

**User sees:** diagnostics in `Makefile` buffers on open, save and edit. These aren't guesses, so they use the rule's real severity (Major → ERROR, Minor → WARN, Info → INFO) in `epitech.makefile`: missing header on line 1; lines wider than 79 visible columns with tabs expanded to `makefile.tab_width` (message `C-F3 86/80 columns`, counting the newline as the PDF says); trailing whitespace; `\r`; leading empty lines; more than one trailing empty line; a missing final newline (only possible when `fixendofline` is off).

**Fixes:** **Add the Epitech header** (reuses header insertion with the make style, asking for project and description), **Split into SRC += lines** for an over-long `SRC = …` line (also converts a backslash-continued assignment), **Remove trailing spaces**.

**Build note:** header detection accepts `##` and `###` inner prefixes (§5).

**Tests:** a fixture Makefile with each problem; each fix's output; the tab-width computation.

### Milestone 4: fixes

#### 9.11 `()` to `(void)` (`fixes/void.lua`)

**Rules:** C-F6 (Major, Banana).

**User sees:** on a line with an empty parameter list, the code action **Add void (C-F6)**. `:EpitechFixAll C-F6` applies it to every tracked `.c` and `.h` in the project and reports `3 functions fixed in 2 files`.

**Build:** query `(function_declarator parameters: (parameter_list) @p)` where `@p` has no named children (this covers definitions, prototypes, `main()` and pointer-returning functions). The edit inserts `void` between the parentheses. The project-wide command edits loaded buffers through the same edits and other files on disk; it skips a file whose buffer has unsaved changes and says so.

**Tests:** before/after fixtures for a definition, a header prototype, a pointer-returning function and `main()`; idempotence; the `:EpitechFixAll` message.

#### 9.12 Declarations to the top (`fixes/decl.lua`)

**Rules:** C-L5 (Major, Banana), C-L6.

**User sees:** on a declaration that isn't at the start of its function, or that declares several variables, the action **Move declarations to the top (C-L5)**, applied to the whole function.

**Algorithm per function:**
1. Collect the `declaration` nodes in the body at any depth, except `for` initializers.
2. Split multi-declarators: `int i, j = 0;` → `int i;` and `int j = 0;`, each keeping its own pointer or array part (`char *a, b[4];` → `char *a;` and `char b[4];`).
3. Declarations before the first statement stay where they are. The others move: `type name;` goes to the end of the leading block, and an initializer stays in place as `name = value;`.
4. Refuse, with a hint saying why, when: an array has an initializer list (`int t[3] = {1, 2, 3};` can't become an assignment); a `const` variable has an initializer; two moved declarations share a name (shadowing).
5. Keep the original order and emit the C-L6 blank line after the declarations.

**Tests:** a mid-function declaration with an initializer, a multi-declarator, a declaration in a nested block, a `for` initializer left alone, and the three refusals.

#### 9.13 One statement per line (`fixes/one_stmt.lua`)

**Rules:** C-L1 (Major, Banana and grader).

Each pattern is its own action, offered on the line:

- **Chained assignment** `a = b = c = v;` (right-nested, plain `=` only): when `v` has no side effects (a literal, identifier or constant) → `a = v;`, `b = v;`, `c = v;` in source order; otherwise → `c = v;`, `b = c;`, `a = b;`. Compound operators (`+=`) are left alone.
- **Increment inside a statement:** `str[i++] = x;` → `str[i] = x;` then `i++;`. In general: postfix updates of plain identifiers used nowhere else in the statement move after it; prefix updates move before it. When the same identifier appears twice (`s[i++] = t[i]`), refuse with a hint saying the line's behaviour is undefined.
- **Assignment inside an `if` condition:** `if ((x = f()) != NULL)` → `x = f();` before the `if`, and the condition becomes `x != NULL`. Only for a plain `if`, not an `else if` (the assignment would run before the earlier conditions), and only when the assignment always runs (not on the right side of `&&` or `||`).
- **`while ((c = getchar()) != EOF)`:** a hint, no fix. A safe rewrite needs the assignment before the loop and at the end of the body, and a `continue` breaks that.
- **`&&` / `||` used as an `if`** (the PDF's sneaky example): `a && f();` → `if (a) {` `f();` `}`; `a || f();` → `if (!(a)) {` `f();` `}`, dropping the parentheses when `a` is a simple operand. Braces always.

**Tests:** before/after for every pattern; each refusal produces a hint and no action.

#### 9.14 Long if-chain to switch (`fixes/switch.lua`)

**Rules:** C-C1 (Major, Banana).

**User sees:** on the first `if` of a chain with more than 3 branches, or one whose `else if`s reach depth 3, the action **Convert to switch (C-C1)** when the chain is eligible.

**Eligible when:** every condition is `x == K` or `K == x` on the same `x` (an identifier or a field expression without side effects), optionally `x == K1 || x == K2` (several case labels), where every `K` is a `number_literal`, a `char_literal` or an UPPER_SNAKE identifier, and all `K`s differ. A final `else` becomes `default:`.

**Generation:** each branch → `case K:`, its statements, then `break;` unless it already ends in `return`, `break`, `continue` or `exit(…)`. Refuse when a branch contains a `break` or `continue` that isn't inside its own loop or switch, because it would now act on the new `switch`. Follow the formatter's case indentation (`IndentCaseLabels` and `IndentCaseBlocks` are on).

**Tests:** a my_ls-style flag chain on `char`, a numeric chain, `||` combinations, refusal on `<`, refusal on a side effect in a condition, refusal on an inner `break`.

#### 9.15 Pass structs by pointer (`fixes/struct_ptr.lua`)

**Rules:** C-F7 (Major, Banana), C-A1.

**User sees:** on a function definition with a struct parameter passed by value (`struct s x`, or a typedef that resolves to a struct), the action **Pass x by pointer (C-F7)**.

**Build:**
1. A parameter is a struct when its type has a `struct_specifier`, or a `type_identifier` that the project's typedef index (a Treesitter scan of the headers for `type_definition` with a `struct_specifier`) marks as a struct.
2. The parameter becomes `T const *x` when the body never writes to it (no assignment to `x.f`, no `x.f++`, no `&x` passed to a non-const parameter, no assignment to `x`), else `T *x`.
3. In the body, `x.f` becomes `x->f` (a `field_expression` with a `.` on the identifier `x`), and bare uses of `x` as a value become `*x`.
4. The matching prototype in the headers gets the same parameter rewrite.
5. Call sites come from clangd (`textDocument/references` on the function name, through `vim.lsp.get_clients({ bufnr = buf, name = "clangd" })`), falling back to `git grep -w`. The argument at that position gets `&` when it's an lvalue (identifier, field expression, subscript); other calls go to the quickfix list for a manual fix, and the user is told.
6. Apply everything as one `WorkspaceEdit` across files.

**Tests:** a temp project with a header, the definition and two call sites (one lvalue, one rvalue) → expected edits and one quickfix entry.

### Milestone 5: headers and project

#### 9.16 Header sync (`header_sync.lua`)

**Rules:** C-H1 (Major, Banana and grader), C-A4.

**User sees:** `:EpitechSyncHeader` updates the project header's prototype block and reports `1 added · 1 changed · 0 removed`.

**Build:**
- The header and its source directories come from the project state. The first run asks for the header (`project_header`) and which directories feed it (default `{ "src" }`; `lib/` usually has its own header).
- Collect the non-static, non-`main` function definitions from tracked `.c` files in those directories. A prototype is the definition's text from its start to the end of its declarator, whitespace collapsed, plus `;`.
- The block lives inside the include guard, between two markers:

  ```c
  /* epitech.nvim: prototypes (:EpitechSyncHeader) */
  /* src/parse_args.c */
  int parse_args(int ac, char **av);
  /* epitech.nvim: end of prototypes */
  ```

  With `group_by_file`, a `/* path */` line opens each file's group; files are sorted and functions keep their order in the file.
- First run without markers: insert the block before the guard's `#endif`, and delete the prototypes elsewhere in the header that the block now contains. Other declarations are left alone.
- Counts compare by function name. Write through the header's buffer when it's loaded (so undo works), else to the file, then run `format_buffer` on it so long prototypes wrap at 80 columns.

**Tests:** first run on a temp project (adoption of existing prototypes), a second run with no changes, a rename (one removed, one added), static functions and `main` excluded, group comments.

#### 9.17 Move to header (`fixes/move_header.lua`)

**Rules:** C-H1 (Major, Banana and grader).

**User sees:** a hint `C-H1 belongs in a header` on top-level type definitions, struct and enum declarations, macros and non-static prototypes in `.c` files, with the action **Move to include/x.h**.

**Build:** the target is `include/<basename>.h` when it exists, else the project header. Insert before the prototypes marker when present (types must come before the prototypes that use them), else before `#endif`, indented by the C-G3 logic. Add `#include "x.h"` to the `.c` when missing.

**Edge cases:** a prototype of a **static** function must not go to a header; offer **Move the definition above its first use** instead, and delete the prototype. Non-const global variables are C-G4, which Banana reports; don't touch them.

**Tests:** a struct typedef moved inside the guard; a macro moved; a prototype moved into the marker block; the static-prototype case.

#### 9.18 Project scaffolding (`scaffold.lua`, `makefile.lua`)

**Rules:** C-O1, C-G1, and everything in the templates.

**User sees:** `:EpitechNew [name]` in an empty directory (or the current one) creates:

```
Makefile             header; NAME, SRC as SRC += lines, OBJ, CFLAGS, all, $(NAME), clean, fclean, re, tests_run, .PHONY
include/<name>.h     header, include guard, empty prototypes block
src/main.c           header, int main(int ac, char **av) returning 0
tests/test_<name>.c  Criterion skeleton
.gitignore           *.o *.a *.so *.gcda *.gcno vgcore.* *~ #*# <name> unit_tests
```

It refuses when a Makefile already exists, unless called as `:EpitechNew!`. `:EpitechNewFile src/x.c` creates the file with a header (project name from `project.name`), adds `SRC += src/x.c` to the Makefile and opens it. For a `.h` it adds a header and a guard and leaves the Makefile alone.

**Makefile template** (recipe lines start with a real tab):

```make
##
## EPITECH PROJECT, <year>
## <name>
## File description:
## Makefile
##

NAME = <name>

SRC += src/main.c

TESTS_SRC += tests/test_<name>.c

OBJ = $(SRC:.c=.o)

UT_SRC = $(filter-out src/main.c, $(SRC)) $(TESTS_SRC)

UT_FLAGS = --coverage -lcriterion

CFLAGS += -Wall -Wextra -I include

all: $(NAME)

$(NAME): $(OBJ)
	$(CC) -o $(NAME) $(OBJ)

clean:
	$(RM) $(OBJ) *.gcda *.gcno

fclean: clean
	$(RM) $(NAME) unit_tests

re: fclean all

tests_run:
	$(CC) -o unit_tests $(UT_SRC) $(CFLAGS) $(UT_FLAGS)
	./unit_tests

.PHONY: all clean fclean re tests_run
```

(Superseded by Elliot's template, see §13: generated Makefiles use backslash-continued lists.) Every line stays under 80 columns with tabs counted at `makefile.tab_width`.

**`makefile.lua`:** `add_source(root, path)` finds the last `SRC` assignment (`^SRC%s*[+:]?=`), follows its backslash continuations and inserts `SRC += path` after it. When `SRC` uses `$(wildcard` or doesn't exist, it changes nothing and tells the user what to add. `remove_source(root, path)` removes a `SRC += path` line or the path from a `SRC =` list.

**Tests:** run `:EpitechNew` in a temp directory and compare every file with expected templates (with the year filled in); the Makefile passes §9.10 and every C file passes header detection; `add_source` and `remove_source` on several Makefile layouts.

#### 9.19 Split a file (`split.lua`)

**Rules:** C-O3.

**User sees:** select whole functions in a `.c` in visual mode, then `:'<,'>EpitechMoveTo src/print_long.c`. The functions move to the new (or existing) file along with any static helpers only they use; a new file gets its header and the source file's `#include`s; `SRC` and the header are updated.

**Build:**
1. Take every function that intersects the selection (function finder).
2. For each static function the moved ones call: used only by moved functions → it moves too; used by both files → it has to become non-static, which counts against the 5 non-static limit (C-O3), so ask first.
3. A new file gets the Epitech header (ask for the description with `vim.ui.input`), the source file's `#include` lines and the functions separated by one blank line (C-G2).
4. Then `makefile.add_source` and `header_sync.run`.

**Tests:** in a temp project, move two functions plus a private helper; the shared-helper case asks; check the resulting texts.

#### 9.20 Epitech snippets (`snippets/`)

**Rules:** C-F6, C-V1, C-L1, C-L4, C-L5.

**User sees:** completion items in C buffers:

| Prefix | Expands to |
|---|---|
| `main` | `int main(int ac, char **av)` with `return 0;` |
| `fn` | a `/* ** description */` block above a function with `(void)` as placeholder |
| `sfn` | the same, `static` |
| `tdef` | `typedef struct name_s {` … `} name_t;` |
| `tenum` | `typedef enum name_e {` … `} name_t;` with an UPPER_SNAKE value |
| `sw` | a `switch` with two cases, `default:` and `break;`s |
| `fori` | `for (int i = 0; i < n; i++) {` … `}` |
| `ife` | `if` / `else` with braces |
| `mal` | `ptr = malloc(sizeof(type) * (size));` followed by a braced `NULL` check returning `NULL` |

**Files:** `snippets/package.json`:

```json
{
  "name": "epitech-snippets",
  "contributes": {
    "snippets": [{ "language": "c", "path": "./c.json" }]
  }
}
```

and `snippets/c.json` in VS Code's format. Expose `require("epitech").snippets_dir()`. README spec for blink.cmp, keeping the default search path (§6.4):

```lua
{
  "saghen/blink.cmp",
  opts = function(_, opts)
    local providers = vim.tbl_get(opts, "sources", "providers") or {}
    local snippets = providers.snippets or {}
    snippets.opts = snippets.opts or {}
    snippets.opts.search_paths = snippets.opts.search_paths or { vim.fn.stdpath("config") .. "/snippets" }
    table.insert(snippets.opts.search_paths, require("epitech").snippets_dir())
    opts.sources = opts.sources or {}
    opts.sources.providers = providers
    providers.snippets = snippets
  end,
}
```

LuaSnip alternative: `require("luasnip.loaders.from_vscode").lazy_load({ paths = { require("epitech").snippets_dir() } })`.

**Tests:** the JSON parses; each snippet, expanded with its placeholder defaults (`${1:x}` → `x`, `$0` → empty) in a function or file context, comes out of `format_buffer` unchanged; a gated epiclang run on the expanded file reports nothing for the snippet lines.

### Milestone 6: project check and push guard

#### 9.21 Whole-project check (`check.lua`, `scripts/check.lua`)

**Rules:** all, plus the repository rules C-O1, C-O2 and C-O4.

**User sees:** `:EpitechCheck` (`<leader>cB`) checks every tracked `.c` and `.h` (`git ls-files`) and opens Trouble (`Trouble qflist open`) or the quickfix list, titled `Epitech check: 0 fatal · 3 major · 5 minor · 2 info · 4 hints`, sorted by severity, then file, then line. Repository entries:
- C-O1: tracked `*.o`, `*.a`, `*.so`, `*~`, `#*#`, `vgcore.*`, `*.gcda`, `*.gcno`;
- C-O2: sources with other extensions (`*.cpp`, `*.cc`, `*.cxx`, `*.hpp`, `*.hh`, `*.inl`, `*.inc`);
- C-O4: path segments that aren't snake_case before the extension (skip `Makefile`, `README.md`, `LICENSE` and dotfiles).

`:EpitechCheck untrack` runs `git rm --cached` on the C-O1 files and appends their patterns to `.gitignore`, after a confirmation through `vim.ui.select`.

**Build:**
- Run epiclang per file with a concurrency limit of `vim.uv.available_parallelism()`, reuse `banana.parse`, and deduplicate on (file, line, column, code).
- Run the hint modules on each file's contents (they're pure, see Milestone 3).
- `--ci` mode prints `path:line:col: [Level] message (CODE)` lines and a summary, and exits 1 when any level in `check.fail_on` occurs. Hints never fail the check.
- `scripts/check.lua` runs as `nvim --clean --headless -l scripts/check.lua [--ci] [root]`. It sets `package.path` from its own location (the trick the tests use), requires `epitech.check`, waits for the jobs with `vim.wait`, and exits with `os.exit(code)`.

**Tests:** a temp project and the fake epiclang printing canned output for two files plus a header repeated twice → expected entries (deduplicated), order and title counts; the repository checks (tracked `main.o`, `Utils.c`, `x.cpp`); `--ci` exit codes through `vim.system({ "nvim", "--clean", "--headless", "-l", … })`.

#### 9.22 Push guard (`hooks.lua`)

**User sees:** `:EpitechHooks` installs a pre-push hook in the current repo. A `git push` from the terminal or lazygit then stops while a Fatal or Major is left: `epitech.nvim: 2 Major left, push stopped. Run :EpitechCheck to see them, or git push --no-verify to skip.` `:EpitechHooks remove` deletes it. `:EpitechLazygit` shows the YAML for a lazygit key that runs the check.

**Build:**
- Hooks directory: `git rev-parse --git-path hooks` (handles worktrees).
- When a `pre-push` exists without the plugin's marker comment, ask: **Chain** (run the existing one, then the check), **Replace**, or **Cancel**.
- Hook content, with absolute paths resolved at install time (`vim.v.progpath` for nvim, so git clients without the user's PATH still work), made executable with `vim.uv.fs_chmod(path, 493)`:

  ```sh
  #!/bin/sh
  # Installed by epitech.nvim (:EpitechHooks). Delete this file to remove it.
  root="$(git rev-parse --show-toplevel)" || exit 0
  exec "/usr/bin/nvim" --clean --headless -l "/home/<user>/.local/share/nvim/lazy/epitech.nvim/scripts/check.lua" --ci "$root"
  ```

- When `setup()` finds that the current repo's hook is the plugin's but points to a path that no longer exists (plugin reinstalled), warn once and suggest `:EpitechHooks`.
- lazygit: `:EpitechLazygit` adds this entry to the user's lazygit config (Elliot's choice; it used to only show it), marked with a comment so it can be updated or removed with `:EpitechLazygit remove`:

  ```yaml
  customCommands:
    - key: "B"
      context: "files"
      description: "Banana check"
      command: "nvim --clean --headless -l /path/to/epitech.nvim/scripts/check.lua --ci ."
      output: terminal
  ```

  `output: terminal` is the current lazygit key; older versions used `subprocess: true`. Check `lazygit --version` against lazygit's Custom_Command_Keybindings documentation before relying on it.

**Tests:** in a temp git repo: install → the file exists, is executable and contains the marker and the paths; an existing foreign hook goes through chain, replace and cancel (with `vim.ui.select` stubbed); running the hook against a temp project whose fake epiclang prints a Major exits 1, and a clean one exits 0.

---

## 10. Calibration against the real epiclang

`test/calibrate.lua`, gated on epiclang. Elliot's machine has it. Measure each item, record the answer in `rules.lua` `notes`, adjust the code, and add a test that pins the measured behaviour.

**Done** (first run on Elliot's machine, epiclang as installed there, Neovim 0.12.5): 1. C-F4 counts every line between the braces (blank, the C-L6 blank, comment and continuation lines); 2. `...` counts as a parameter, so four parameters plus `...` is a C-F5 violation (the meter now counts it); 3. `switch` and `do while` add a level and `else { if }` counts like `else if`; 4. four branches are flagged, three aren't; 5. a header's entries repeat with the header's path and stay off the `.c`; 6. C-O4 isn't reported by epiclang at all; 7. nothing for C-G9, C-A1, C-A2, C-A4; 8. a Makefile is read as C, so Banana-through-epiclang doesn't check Makefiles and `makefile.tab_width` stays 8. Also measured: a tab is 4 columns for C-F3. All of it is pinned in `test/calibrate.lua`. The items:

1. **C-F4 line counting.** Generate bodies of 20 and 21 lines made of (a) only statements, (b) declarations plus the C-L6 blank line, (c) a statement spread over two lines, (d) a comment line (also a C-F8 violation; check whether it counts). Find the threshold in each case.
2. **C-F5 variadics.** Does `(int a, int b, int c, int d, ...)` count as 5?
3. **C-C1 depth.** Do `switch` and `case` add a level (`while { switch { case: if {} } }`)? Does `do while` count? Does a plain `else { if }` behave like `else if`?
4. **C-C1 branches.** `if / else if / else if / else` (4) is flagged and `if / else if / else` (3) isn't?
5. **Header repeats.** A `.c` including a bad header: confirm the repeated lines and their paths.
6. **File-level messages.** Trigger C-O4 with a bad file name: are there line and column numbers?
7. **Grader-only rules.** Confirm Banana prints nothing for C-G9, C-A1, C-A2 and C-A4 violations.
8. **Makefiles.** Does anything in Banana check Makefiles (header, columns, tab width, backslash continuations)? If nothing does, `makefile.tab_width` stays a conservative 8 and generated Makefiles keep avoiding backslashes anyway.

---

## 11. README updates

Per feature: what it does, its commands and keys, its config keys, and its requirements (epiclang for live diagnostics and the check; git for the static hint, the check and the hook; clangd for call sites in §9.15; Trouble optional). Keep the existing install spec working and add the blink.cmp snippet spec (§9.20) and a lualine example for the file budget.

---

## 12. Definition of done (every feature)

- [ ] Code in its module, wired through `config` and `setup()` without overriding the user's commands or keys
- [ ] Works without the optional plugins
- [ ] Tests added to `test/run`, passing without epiclang; gated tests wherever Banana's behaviour matters
- [ ] Generated C passes `format_buffer()` unchanged
- [ ] README section
- [ ] One conventional commit

---

## 13. Already done

- **`#pragma once` is no longer treated as an include guard.** `has_guard()` used to count it as one, so `:EpitechGuard` said "already has an include guard" on files using a construct the coding style lists as unsupported. Now `:EpitechGuard` removes `#pragma once` and wraps the file in `#ifndef`/`#define`/`#endif`, or only removes it when a real guard already exists, with a notification either way. Covered by three cases in `test/nvim.lua` and a "pragma once" case in `test/format-guard.lua`. Commit `fix: replace #pragma once instead of treating it as an include guard`.
- **§8.0.1 The formatter lives in `lua/epitech/format.lua`.** It requires nothing (a test in `test/nvim.lua` greps for `require`), exports `path`, `style_file` and `indent_preprocessor`, and `format_buffer(buf)` formats any buffer (current by default). `formatter()` runs `dofile` on it; `init.lua` re-exports `format_buffer` and `format_stdout` and may now require modules. Commit `refactor: move the formatter to lua/epitech/format.lua`.
- **§8.0.2 Headers and guards live in `lua/epitech/header.lua`.** It exports `comment_styles`, `header_lines`, `existing_header(lines)` (returns start row, style, project, description), `has_header(buf)`, `has_guard(lines)`, `insert_header` and `insert_guard`, and reuses `format.indent_preprocessor` for C-G3. `init.lua` re-exports `insert_header` and `insert_guard`. Commit `refactor: move headers and include guards to lua/epitech/header.lua`.
- **§8.0.5 `test/helpers.lua`** (done before §8.0.3 and §8.0.4, whose tests use it). Load it with `dofile(plugin .. "/test/helpers.lua")`. `assert_equal` moved out of `test/nvim.lua`; `temp_project(files)` returns the real path of the root; `with_fake_epiclang(lines, fn)` calls `fn(calls)`, where `calls()` returns the argument lists the fake was run with; `buffer(name, lines)` replaces any buffer with the same name. `test/helpers-check.lua` tests them. `test/run` now exports a temporary `XDG_DATA_HOME`. Commit `test: add shared test helpers`.
- **§8.0.3 `lua/epitech/config.lua`.** `defaults` (§7, plus `header.keymap` and `guard.keymap` so the existing mappings can be moved or disabled like the others), `merge(opts)`, `setup(opts)` and `options`. Lists (`args`, `events`, `allow`, `fail_on`, `verbs`, `vague_files`) replace the default and have their item types checked; `budget.file` and `check.fail_on` take only their listed values; any `keymap` is a string or `false`; `feature = false` is short for `{ enabled = false }`. Unknown keys: dropped, with one `vim.notify` warning listing all of them. Wrong type: `error()` naming the key path. `setup()` in `init.lua` goes through it. Tested in `test/config.lua`. Commit `feat: add setup options with defaults and validation`.
- **§8.0.4 `lua/epitech/project.lua`.** `root(buf_or_path)` (`.git` has priority over a nearer `Makefile`: `vim.fs.root` treats a marker list as a priority order in 0.11), `files(root, pathspecs)` (`git ls-files`, nil outside git), `name(root)` (`NAME` ignoring `$(…)` values and `#` comments, then the Makefile's header, then the first tracked C file's header, then the directory), `include_flags(root, file)` (`compile_commands.json` at the root or in `build/`, cached by mtime; `arguments` or a shell-split `command`; include paths made absolute against the entry's `directory`; a file without an entry, such as a header, uses the first entry), `state_file()`, `state(root)`, `save_state(root, tbl)` and `project_header(root, callback)` (async because of `vim.ui.select`; the choices are the tracked `.h` files plus `include/<name>.h`). Tested in `test/project.lua`. Commit `feat: add project detection and per-project state`.
- **§8.1 `lua/epitech/rules.lua`.** `rules` (42 entries in PDF order, own wording), `by_code`, `extensions`, `severity_rank`. Entries may carry `lang` (`"sh"`, `"text"`) when their examples aren't C. `notes` are all nil: epiclang wasn't available for the §10 calibration in the session that wrote it. Tested in `test/rules.lua` against a hard-coded copy of §5. Commit `feat: add the coding style rules table`.
- **§8.2 `lua/epitech/ts.lua`.** As specified, plus string variants for files that aren't open (`parse_string`, `collect_functions(root, source)`, `collect_prototypes`, `parse_file(path)` cached by mtime), `describe(node, source)`, `declared_name`, `is_void_param`, `has_storage_class` and `cached(buf, key, compute)`, the per-`changedtick` cache other modules reuse. Each function also carries its `declarator`. `body_lines` (lines strictly between the braces) has a `-- calibrate:` comment. Tested in `test/ts.lua` with `test/fixtures/ts/functions.c`. Commit `feat: add the Treesitter function finder`.
- **§8.3 `lua/epitech/lsp.lua` and `lua/epitech/fixes/init.lua`.** The skeleton, with one change: `terminate()` also calls `dispatchers.on_exit`, otherwise `client:stop(true)` leaves the client in the list forever. A failing fix returns an LSP error instead of an empty menu. `fixes/init.lua` holds `modules` (ids under `fixes/`, appended as each fix lands), `register`, `list`, `actions`, and helpers for fix modules: `range(node)`, `position_range`, `touches(node, range)` (row overlap), `action(title, rule, buf, edits, kind)` and `command_action(…)` (both put `data = { rule = … }` on the action), `apply(buf, edits)`, `indent(buf, row)`. A fix module may set `filetypes` (default `{ "c" }`). `test/helpers.lua` gained `rows`, `code_actions`, `apply_action`, `actions_for` and `check_fix(fix, case, row, title, rule)` (result, idempotence, formatter). Tested in `test/lsp.lua`. Commit `feat: add the epitech language server for code actions`.
- **§9.1 `lua/epitech/banana.lua`.** `ns`, `parse(stderr, file, root)` (file nil keeps every entry; entries are deduplicated on path, position, code and message; `user_data = { path, level }`), `command()`, `available()` (the once-per-session notice), `run(buf, on_done)`, `setup(options)`. After setting diagnostics it calls `require("epitech.hints").refresh(buf)` when that module is loaded, for the dedup. `test/banana.lua` (fake epiclang) and the gated `test/banana-real.lua` with `test/fixtures/banana/bad.c`. `test/run` now has a `run` helper and an epiclang-only gated block. Commit `feat: show Banana's reports as live diagnostics`.
- **§9.2 `lua/epitech/explain.lua`.** `lines(rule, diagnostic)` (header padded to 56 columns, a `› Source: message` line with a diagnostic, the summary wrapped without splitting `inline code`, `notes` as a "Measured:" line, then `✗` and `✓` each followed by a fenced block in the rule's `lang`), `show`, `pick`, `explain(code?)`, `complete`. Any diagnostic whose code is a rule code counts, whatever its source. `:EpitechExplain [code]`, `:EpitechRules`, `explain.keymap`. Tested in `test/explain.lua`. Commit `feat: explain coding style rules in a float`.
- **§9.3 `lua/epitech/budget.lua`, function budget.** `ns`, `highlights()` (the §7 groups, `default = true`, redefined on `ColorScheme`), `function_chunks(fn, options)`, `update(buf)`, `schedule(buf)` (150 ms timer per buffer), `setup`. A variadic whose `...` would be one parameter too many gets the warning color (`-- calibrate:`). `test/budget.lua` with `test/fixtures/budget/functions.c`. The gated `test/calibrate.lua` measures §10 items 1 (C-F4 with statements, declarations plus blank line, a continuation line, a comment line, at 20 and 21 lines) and 2 (C-F5 with `...`), printing Banana's verdict next to the plugin's and failing on disagreement. Commit `feat: show each function's line and parameter budget`.
- **§9.4 File budget in `budget.lua`.** `file_counts(buf)`, `file_text(buf)` (re-exported as `require("epitech").file_budget()`), `winbar()` (cached with `ts.cached(buf, "winbar", …)`), `WINBAR`, `update_winbar(win)` on `BufWinEnter`, `WinEnter` and `FileType`. The plugin owns a winbar only while `vim.w.epitech_winbar` is set and the value is still `WINBAR`; it sets it with `nvim_set_option_value(…, { scope = "local" })` because `vim.wo[win].winbar = …` would also set the global value. Window-local options are remembered per buffer, which the tests account for. Commit `feat: show the file budget in the winbar`.
- **§9.5 Depth meter in `budget.lua`.** `depth_ns`, `branches(if_node)`, `depths(body)` (entries `{ node, depth, else_if, branches }`), `depth_chunks(entry, options)` (depth `max_depth - 1` in the warning color, from `max_depth` in the error color with `✗ C-C1`), labels on one row joined with ` · `. `switch` counts as a level (`-- calibrate:`). `test/calibrate.lua` now also covers §10 items 3 and 4 (the table's rows, `switch`/`case`, `do while`, a plain `else { if }`, 3 and 4 branches). Commit `feat: show nesting depth and branch counts`.
- **§9.6 Hint runner and magic numbers.** `hints/init.lua`: `ns`, `modules` (ids under `hints/`, each `{ id, enabled(options), run(src, path, ctx) }`), `collect(src, path, ctx)` (ctx: `root`, optional `options`, `tree`, `buf`; adds severity and source), `dedup(hints, banana)` (keeps `user_data.keep`), `refresh(buf)` (uses the buffer's own tree), `schedule`, `toggle`, `is_active`, `setup`; `:EpitechHints [on|off]`. `fixes/init.lua` gained `hints(src, path, ctx)` for fix modules' optional `hints` (explanations of refused fixes, marked `keep`) and now loads `modules` even after a manual `register`. `hints/magic.lua`: `value(text)`, `literals(tree, source, allow)`; Treesitter parses `-5` as one `number_literal`, so negative literals are reported whole. `fixes/macro.lua` (command `epitech.macro`): `suggest`, `existing`, `insert_define` (a negative value gets parentheses), `extract`. New shared helpers: `util.lua` (`normalize`, `loaded_buffer`, `edit_file`, `read_lines`, `relative`, `ensure_include`, `notify`), `header.guard_name`, `header.guard_rows`, `header.new_header`, `project.include_name`. Tested in `test/magic.lua` with `test/fixtures/hints/magic.c`. Commit `feat: hint at magic numbers and extract them into macros`.
- **§9.7 `hints/static.lua` and `fixes/static.lua`.** One `git grep -o -w -F --untracked -e … -- '*.c'` for all candidates; `used_elsewhere(root, path, names, on_done?)` (synchronous without `on_done`, for the check), `search(buf, root, on_done)` on `BufWritePost`/`BufEnter`, `cache` per file holding the tick of the last search (the set stays usable while editing), `cached_used(buf)`, `candidates`. The runner passes `ctx.static_used`. Deviation from the spec, for ground rule 7: a static definition after a non-static prototype doesn't compile, so **Add static** also makes the file's own prototypes static and is only offered when no header declares the function; with a header prototype the only action is **Add static and remove the prototype from …** (when nothing uses the function before its definition), else nothing. `ts.header_prototypes(root)` added. Tested in `test/static.lua`. Commit `feat: hint at functions that could be static`.
- **§9.8 `hints/types.lua` and `fixes/const.lua`.** C-A1 classifies every use of the parameter and stays quiet when one is unclear. Beyond the spec's list: struct members read through the pointer are only safe in comparisons and arithmetic (a member could be an array that decays into a non-const pointer when copied out or passed on), `&p[i]` and `&p->f` are unclear, and a built-in table (`const_params`) covers the libc functions whose pointer parameters are const (`write` at 2, `strlen` at 1…); other callees are looked up in the file's prototypes and definitions and the project's headers. `const_text(param, source)` writes `T const *name`. The fix is `fixes/const.lua` (spec map had no file for it). `test/calibrate.lua` covers §10 item 7. Tested in `test/types.lua` with `test/fixtures/hints/types.c`. Commit `feat: hint at const pointers and size_t lengths`.
- **§9.9 `hints/naming.lua`.** `verbs`, `vague_files`, `classics` (the lib/my names, plus `main`), `has_verb`, `is_upper_snake` (leading underscores allowed, for `_GNU_SOURCE`), `upper_snake`. The verb suggestion is `get_<name>` and only shown for functions returning a value. Typedef suggestions drop a trailing `_s`/`_e`. A global constant is a top-level declaration whose object is const (`const int MAX = 4;`, not `const char *name;`). Tested in `test/naming.lua` with `test/fixtures/hints/naming.c`. Commit `feat: coach function, file, typedef and macro names`.
- **§9.10 `hints/makefile.lua` and `fixes/makefile.lua`.** The Makefile module has its own runner (`ns`, `refresh`, `schedule`, `setup`; not in `hints.modules`) and a pure `run(src, path, ctx)` on the text as on disk; `buffer_text(buf)` rebuilds that from `fileformat`, `eol` and `fixeol`. `width(line, tab_width)`. `header.existing_header` now accepts `###` inner lines and returns the canonical make style. The split keeps the original operator on its first line (so `SRC = …` still resets an earlier value) and refuses values with `$`, `(` or `)`. The header action runs `insert_header` in the buffer (command `epitech.makefile_header`). `test/calibrate.lua` now covers §10 items 5, 6 and 8 too, so it's complete. Tested in `test/makefile.lua`. Commit `feat: check Makefiles against the coding style`.
- **§9.11 `fixes/void.lua` and `:EpitechFixAll`.** `edits(tree, source)` skips function pointers and function typedefs (only `function_declarator`s naming an identifier): `(void)` would change which functions they accept. `fixes/init.lua` gained `fix_all(code, root)` and `fix_all_codes()`; a fix module opts in with `fix_all(buf) -> edits` and `fix_all_noun`. Unmodified loaded buffers are edited but not saved. Tested in `test/void.lua` with `test/fixtures/fixes/void/`. Commit `feat: add (void) to empty parameter lists`.
- **§9.12 `fixes/decl.lua`.** `plan(fn, source)` (nil, `{ refused = { node, reason } }` or `{ leading, moved, indent }`), `edits(fn, plan, source)`, `actions`, `hints`. Refusals beyond the spec's three: any `initializer_list`, a `static` with an initializer (runs once), `extern`, a variable-length array (size not a number, `sizeof` or an UPPER_SNAKE macro), a comment between the leading declarations, and a moved name already declared anywhere in the function (parameters included). The blank lines right after a moved declaration go with it (C-L6 allows only the top one). Tested in `test/decl.lua` with `test/fixtures/fixes/decl/`. Commit `feat: move declarations to the top of functions`.
- **§9.13 `fixes/one_stmt.lua`.** `findings(tree, source)` returns `{ node, title, edits }` or `{ node, refused }` per statement; actions and hints come from it. Chain targets must be side-effect free (`pure`), since the second form reads them again. Updates are written back postfix (`x = ++i;` gives `i++;` then `x = i;`). The `&&` form drops one pair of parentheses around its left side. Any assignment operator can leave an `if` condition, not just `=`. An update on the right of `&&`/`||` or in a ternary branch isn't moved (silently: the `&&`-to-`if` action covers it). Tested in `test/one_stmt.lua` with `test/fixtures/fixes/one_stmt/`. Commit `feat: split lines holding several statements`.
- **§9.14 `fixes/switch.lua`.** `plan(if_node, depth, source)` and `plans(tree, source)`, using `budget.depths` and the `budget` limits to decide what counts as a C-C1 problem. Beyond the spec: duplicate constants (compared by value for numbers) and a declaration in a branch (illegal after a case label before C23) refuse too; the refusal hints only cover chains whose conditions are otherwise eligible. Action kind `refactor.rewrite`. Tested in `test/switch.lua` with `test/fixtures/fixes/switch/`. Commit `feat: convert long if chains to switch`.
- **§9.15 `fixes/struct_ptr.lua`.** Command `epitech.struct_ptr` (args: uri, signature row, parameter index). Deviation for ground rule 7: the spec's `T *x` for a function that writes to its copy would make those writes reach the caller, so such functions (and ones taking `&x`, calling themselves, or declaring another `x`) get a hint, and the parameter is always `T const *x`. A dereference argument `f(*p)` becomes `f(p)` instead of `f(&*p)`. `struct_typedefs(root, tree, source)` caches each header's typedefs by its text. clangd's references are converted from its position encoding; any clangd failure falls back to `git grep -l -w -F --untracked`. Tested in `test/struct_ptr.lua` (the git grep path; no clangd in the test environment). Commit `feat: pass structs by pointer`.
- **§9.16 `lua/epitech/header_sync.lua`.** `BEGIN`, `END`, `prototype(fn, source)`, `collect(root, dirs)`, `block(groups, group_by_file)`, `update(buf, groups, group_by_file)` (returns counts, or nil and a reason when there's no guard), `summary`, `run(root, on_done)`. Directories are saved as `header_dirs` in the project state. Prototypes are compared with all whitespace removed, so a prototype the formatter wrapped still counts as unchanged; prototypes adopted from elsewhere in the header count as existing. A second run with nothing to do doesn't touch the file. Files under the directories are found with `git ls-files dir/*.c` and read from loaded buffers when open. Tested in `test/header_sync.lua`. Commit `feat: sync the project header's prototypes`.
- **§9.17 `fixes/move_header.lua`.** `items(tree, source)` (top-level only), `target(root, file)` (include/<basename>.h, else the remembered header, else asked at run time, which the title says), `insert(path, lines)`, `move(buf, row, path)`, `static_edits(tree, buf, item)` (or **Remove the static prototype** when the definition already comes first). The C-H1 hint comes from the fix module's `hints` with `user_data.keep = false`, so it's deduplicated against Banana like any guess; `fixes.hints` now only defaults `keep` to true. A directive's node ends at column 0 of the next row, which the row helpers account for. Global variables (C-G4) are not touched. Tested in `test/move_header.lua`. Commit `feat: move header content out of .c files`.
- **§9.18 `lua/epitech/scaffold.lua` and `lua/epitech/makefile.lua`.** `scaffold.templates(name)`, `new(name, dir, force)` (also remembers `include/<name>.h` and `{ "src" }` as the project header and its directories), `new_file(path, root, on_done)`. `main.c` and the test include the project header. The `.gitignore` writes `\#*#`: a line starting with `#` is a comment in `.gitignore`. `makefile.add_source(root, path, variable)` / `remove_source(root, path, variable)` (variable defaults to `SRC`; `:EpitechNewFile` uses `TESTS_SRC` under `tests/` when the Makefile has it); `remove_source` rebuilds continued lists so no dangling backslash is left. Tested in `test/scaffold.lua`. Commit `feat: scaffold projects and source files`.
- **§9.19 `lua/epitech/split.lua`.** `plan(buf, first, last)` (moved functions in file order, `shared` statics that must lose `static`, the moved functions' static prototypes) and `move_to(path, first, last, buf, on_done)`. A static helper follows when every function mentioning it moves (repeated until stable); a moved static function still used by the source is shared too. Function comments move with their function. `project.files(root, pathspecs, { untracked = true })` now exists, and header sync uses it so files created by the plugin count before `git add`. Tested in `test/split.lua`. Commit `feat: move functions to another file`.
- **§9.20 `snippets/` and `snippets_dir()`.** Every placeholder that ends up alone on a line has a default (`${5:return 0;}`, `${3:break;}`), because an empty indented line wouldn't survive the formatter; `$0` sits after the last `}`. `test/snippet_expand.lua` expands them and wraps the body snippets in a function; `test/snippets.lua` checks the JSON, the manifest, `vim.snippet.expand` (same text as the defaults) and the formatter; the gated `test/snippets-real.lua` checks Banana says nothing on the snippet lines. Commit `feat: add Epitech snippets`.
- **§9.21 `lua/epitech/check.lua` and `scripts/check.lua`.** `run(root, on_done)` (result: `entries` `{ path, lnum, col, level, code, message }` with 1-based positions and the code prefix stripped from messages, `counts`, `title`, `banana`), `repository(files)`, `unwanted_pattern`, `sort`, `title`, `format_entry`, `failures`, `open`, `untrack`. Beyond the spec: tracked Makefiles get the §9.10 checks at each rule's own severity; hints are read from disk like Banana and deduplicated against its entries; Banana entries outside the root are dropped. `scripts/check.lua` takes `--ci`, `--hook` (the push-stopped message for §9.22) and a root. `.gitignore` gets `\\#*#` for the `#*#` pattern. `test/run` now syntax-checks `scripts/` too. Tested in `test/check.lua` (fake epiclang, the script through `vim.system`). Commit `feat: check the whole project`.
- **§9.22 `lua/epitech/hooks.lua`.** `MARKER`, `script_path`, `hooks_dir` (`git rev-parse --git-path hooks`), `content(chain)`, `install(root, on_done)`, `remove(root)`, `stale(root)`, `check_stale()` (deferred from `setup()`, warns once), `lazygit_version`, `lazygit_yaml(version)`, `show_lazygit()` (a float). Chaining renames the existing hook to `pre-push.local`, which runs first with the same arguments and stdin; `remove` puts it back. The hook passes `--hook` to the check script for the push-stopped message. lazygit replaced `subprocess`/`stream`/`showOutput` with `output` in 0.51.0 (PR #4525), so older versions get `subprocess: true`. Tested in `test/hooks.lua` (the hook really runs, with the fake epiclang). Commit `feat: guard pushes with a pre-push hook`.
- **Caches for the hint runner.** `project.files` caches tracked-file lists until `.git/index` changes (never with `untracked`) and sorts its result; `ts.header_prototypes` parses each header text once. Hints run on every pause in typing, so these keep `git` and header parsing out of the loop. Commit `perf: cache file lists and header parses for hints`.
- **README reorganized** once every feature was in: intro, install and requirements (git, epiclang and the optional clangd, Trouble, blink.cmp/LuaSnip), a commands table, one section per feature in the order a user meets them, the full `setup()` defaults, highlight groups and namespaces. Commit `docs: reorganize the README around the finished features`.
- **Neovim 0.12 fixes** (§6.6): C-O1 patterns matched without `vim.glob`, and `project.files` returns nil for a missing root. Found by the first full run on Elliot's machine (Neovim 0.12.5, clang-format 22.1.8). Commit `fix: keep the project check working on Neovim 0.12`.
- **Type snippets checked in a header.** `test/snippets-real.lua` expanded `tdef` and `tenum` in a `.c` file, where Banana rightly reports C-H1 (typedefs belong in headers); they're now checked in a `.h` with an include guard. Commit `test: check the type snippets against Banana in a header`.
- **§10 calibration done** on Elliot's machine (results in §10 and §6.1, notes in `rules.lua` for C-O4, C-G9, C-F3, C-F4, C-F5, C-C1, C-A1, C-A2, C-A4). The only code change it called for: the function meter counts a variadic `...` as a parameter (`5/4 args (…)` in the error color). The `-- calibrate:` guesses in `ts.lua` and `budget.lua` became comments citing the measurement. `test/calibrate.lua` now pins C-F5 both ways, C-O4 not being reported, the 4-column tab and the Makefile being read as C. Commit `feat: calibrate the meters against the real epiclang`.
- **C-A1 false positive on `va_list *args` fixed** (Elliot's report: `va_arg(*args, int)` got the hint, but `va_list` is an array type, so `*args` decays into a pointer to his data, and `va_arg` writes through it). A dereference used as a value now only counts as a copy when the pointee is a primitive, a struct/union/enum, or a project typedef of one; `va_arg`, `va_start`, `va_end` and `va_copy` count as writes. The typedef scan moved from `fixes/struct_ptr.lua` to `ts.typedefs(root, tree, source)` (`{ [name] = "struct" | "union" | "enum" | "scalar" | "other" }`, aliases resolved, unknown names such as `va_list` are `other`); `struct_ptr.struct_typedefs` filters it. Tested in `test/types.lua`. Commit `fix: don't suggest const when a dereference may be an array`.
- **C-L1 splits keep brace-less bodies together.** `while (*src) *dest++ = *src++;` used to become three lines, two of them outside the loop. `replace_statement` now wraps the lines in braces when the statement is the body of an `if`, `else`, `while`, `for` or `do` without braces (from the end of the header to the `else` or `do`'s `while`), and gives up when a comment is in the way or the parent is a label. `(a = b) && f();` keeps the assignment's parentheses: `if ((a = b))`. Fixtures `loop_body`, `if_body`, `else_body`, `do_body`, `if_assign_body`, `and_assign` in `test/fixtures/fixes/one_stmt/`. Commit `fix: keep split statements inside brace-less bodies`.
- **C-A4 only for functions their file uses.** A function nothing calls got `only used in this file`, and **Add static** then gave `-Wunused-function` (an error with `-Werror`). `static.used_here(tree, source, fns)` counts any mention outside the function's own definition (recursion isn't a use) and its prototypes; `static.local_only(tree, source, used)` is what the hint and the fix offer. Tested in `test/static.lua`. Commit `fix: don't suggest static for functions nothing uses`.
- **No C-A1 or C-F7 change on functions stored as function pointers.** my_printf-style tables (`{'s', print_str}`) fix a function's parameter types: `const` or a pointer parameter made the table's initializer an incompatible pointer type, an error since GCC 14. `ts.value_names(node, source)` (identifiers neither called nor declared), `ts.project_value_names(root, except)` (tracked `.c` and `.h` files, cached with `parse_file`) and `ts.pointer_uses(root, path, tree, source)` (a predicate; other files only for non-static functions). C-A1 skips those functions silently; C-F7 refuses with a hint. `types.const_candidates` takes the file's path as a fourth argument. Tested in `test/types.lua` and `test/struct_ptr.lua`. Commit `fix: leave functions stored as function pointers alone`.
- **Fewer obvious magic numbers.** `if (ac != 2)`, `nb % 10` and `len / 2` lit up in every project. `magic.literals` now skips a number compared with `ac`/`argc`, used as an index of `av`/`argv`, 2 or 10 as either operand of `*` (`*=`) or the right one of `/` and `%` (`/=`, `%=`), and the whole initializer of a `const` local. The allow list (§7) is unchanged. Tested in `test/magic.lua`. Commit `fix: don't flag argument counts, halving and decimal digits as magic`. Later, 0 to 2 as the first argument of `write`, `read`, `close`, `dup`, `dup2`, `isatty` and `fstat` too (`magic.lua` `FD_CALLS`), commit `fix: don't flag standard file descriptors as magic`.
- **More verbs for C-F2.** `dispatch`, `skip_spaces` and `shell_loop` got `no verb → get_dispatch?`. `naming.verbs` gained about 120 verbs from student projects, leaving out words that start common nouns (`play`, `win`, `map`, `link`, `hash`, `hit`, `use`, `pad`, `score`…), since `has_verb` matches prefixes. `has_verb` also accepts a conversion, a `to` word between two others (`str_to_int`). Tested in `test/naming.lua`. Commit `fix: know more verbs in function names`.
- **No errors without git or with a missing directory.** `vim.system` throws when the program or the working directory doesn't exist, so a new file in a directory not created yet (or a machine without git) raised an error on every pause in typing. `util.system(cmd, opts, on_exit)` turns that into a failed run (`code = -1`); `project.files`, the static search, `hooks.hooks_dir`, struct_ptr's `git grep` and `check.untrack` use it. A failed `git grep` (anything but exit 0 or 1) now means nothing is known: before, outside a repository, every function a file used got the C-A4 hint. Tested in `test/static.lua`. Commit `fix: stay quiet when git or the directory is missing`.
- **Extract to a function (`fixes/extract.lua`)**, asked for by Elliot (it was in §14). clangd's "Extract to function" is C++ only (checked with clangd 22.1.1: offered on a `.cpp`, nothing on the same `.c`). The code action **Extract to a function… (C-F4)** (kind `refactor.extract`, only for a real selection, not the cursor alone) and `:'<,'>EpitechExtract [name]` run `extract(buf, first, last, name?)`: `plan(buf, first, last)` (nil when the rows aren't statements of a function body, `{ refused = reason }`, or the plan), `check_name`, `texts(plan, name)`, `apply`. The selection snaps to the statements of the deepest block (compound statement or case) its rows fall in. Variables resolve to their innermost declaration in scope; each one declared outside the selection is moved (declared at the top, single declarator, literal or no initializer, used nowhere else, no loop around the selection), passed as a pointer (array), by pointer (struct or union by type, `.` applied to it, address taken, or written and read afterwards, where a loop around the selection counts as afterwards; uses become `*x`, `(*x)` before a postfix, `x->f`, `&x` becomes `x`), or by value. A selection reaching the end of the function keeps its returns (`return name(…);`, the outer return type). Refused, with the reason as the action's title and a notification: an earlier `return`, a `break`/`continue` leaving the selection, `goto` and labels, preprocessor lines, a variable declared inside and used after, two variables with one name, more than 4 parameters, part of the top declarations, `sizeof`/`&` on an array, multi-dimensional arrays, a `register` variable needing a pointer, an unnamed struct type, statements sharing a line with other code. The new function and, past 79 columns, the call go through `format_buffer` on a scratch buffer (the call inside as many bare blocks as it's deep). Neovim 0.11 ignores an action's `disabled` field, hence the refusal titles. Tested in `test/extract.lua` with `test/fixtures/fixes/extract/`. Commit `feat: extract statements into a new function`.
- **`:EpitechLazygit` edits lazygit's config** (Elliot asked for it instead of a float to copy from). `hooks.lazygit_config()` (first file of `$LG_CONFIG_FILE`, else `lazygit --print-config-dir`, else `$XDG_CONFIG_HOME/lazygit`), `LAZYGIT_MARKER` (a comment above the entry), `lazygit_add(lines, version)` (appends a `customCommands:` block, turns `customCommands: []` into one, or puts the entry first in an existing list with its indentation; an existing entry is replaced in place; nil and a reason when another command uses `B` or the list is inline), `lazygit_remove(lines)` (also drops a `customCommands:` left empty), `lazygit(remove)` (writes `config.yml.bak` first). `show_lazygit` is gone. Tested in `test/hooks.lua`. Commit `feat: add the check to lazygit's config`.
- **Elliot's Makefile template for `:EpitechNew`** (replaces the §9.18 template, which he found odd): `CC = epiclang` (`scaffold.cc`), `CPPFLAGS = -I./include`, an optional `CFLAGS` line (`scaffold.cflags`, now empty by default), `SRC = … \\` and `TEST_SRC = … \\` lists with two-tab continuation lines, `unit_tests` (coverage, Criterion) and `tests_run` (runs them, `fclean`, keeps the exit code), `clean` removing `.gcno`/`.gcda`, `re: fclean $(NAME)`. `scaffold.makefile(name, sources, tests)` and `scaffold.base(name)`: a `lib<x>.a` name builds with `ar rc` and links the tests with `-L. -l<x>`, with `include/<x>.h`, `src/<x>.c` and `tests/test_<x>.c`. Backslash continuations in Makefiles are fine (Banana doesn't read Makefiles, §10), so `makefile.add_source` now adds a line to a continued list in its indentation (a single `SRC += x` line still gets another one), `:EpitechNewFile` uses `TEST_SRC` or `TESTS_SRC`, and the Makefile split fix is only offered when a line is over 80 columns. Tested in `test/scaffold.lua` and `test/makefile.lua`. Commit `feat: use Elliot's Makefile template for new projects`.
- **New projects include their header through `include/`**: `src/main.c`, a library's `src/<x>.c` and `tests/test_<x>.c` write `#include "../include/<x>.h"` (Elliot's choice; it resolves from the file's own directory, with or without `-I`). Commit `feat: include the project header through include/ in new projects`.
- **`<leader>cN` creates a file** (`scaffold.keymap`): `scaffold.new_file()` without a path asks for it with `vim.ui.input` (`New file: `, empty), then for the description as before; `:EpitechNewFile` takes its path as optional. Tested in `test/scaffold.lua`. Commit `feat: add <leader>cN to create a source file`.
- **Header sync without markers** (Elliot didn't want plugin comments in his headers). `header_sync.update(buf, groups, owned)` returns the counts and the new owned set: a prototype of a wanted function is rewritten in place (a later duplicate is deleted), new ones go after the last synced prototype (or before `#endif` with a blank line around them), and a prototype is removed only when its name is in `owned`, the names the sync wrote or adopted on earlier runs, saved as `header_synced` in the project state. A hand-written prototype for a function that doesn't exist yet is never removed. Headers with the old `BEGIN`/`END` markers lose them (and their `/* file.c */` lines) on the next sync, their prototypes counting as owned. `header_sync.group_by_file` and `block()` are gone; `:EpitechNew` writes no markers; `move_header.insert` puts types before the header's first prototype. Supersedes the marker block of §9.16. Tested in `test/header_sync.lua`, `test/move_header.lua`, `test/scaffold.lua`. Commit `feat: sync header prototypes without markers`.
- **`:EpitechNew` writes `int main(void)`** (Elliot: unused `ac`/`av` don't belong in a fresh main; the `main` snippet keeps them for programs that read arguments). Commit `fix: start new projects with int main(void)`.
- **Library picker for `:EpitechNew`** (Elliot's request). `scaffold.libraries` (CSFML graphics with window and system, CSFML audio, CSFML network, each also adding `-lcsfml-system`; ncurses; math), `library_flags(chosen)` (in list order, each flag once), `pick_libraries(on_done)` (`vim.ui.select` with `Done` first and `[x]`/`[ ]` items toggled one pick at a time; closing it cancels), `create(name, dir, force)` behind the command (refuses an existing Makefile before asking). `makefile(name, sources, tests, ldlibs)` writes `LDLIBS = …` (one flag per continuation line past 79 columns) and always puts `$(LDLIBS)` in the program's link line and in `unit_tests` (after `-lcriterion` for a library). `new(name, dir, force, ldlibs)`. Tested in `test/scaffold.lua`. Commit `feat: pick the libraries a new project links`.
- **`:EpitechIgnore` / `:EpitechUnignore [file|project]`** (Elliot's request), `lua/epitech/ignore.lua`: `ignored(buf_or_path)` (cached per buffer until its name or the ignore list changes, since the winbar asks on every redraw), `ignored_path(root, relative)`, `set(scope, ignore, buf)` (reads the state fresh so other features' keys survive, then clears or redraws every loaded buffer). Stored as `ignored = true` and `ignored_files` (relative paths) in the project state. Gated: `banana.run`, `hints.refresh`, the Makefile runner, `budget.update` and the winbar, `fixes.actions`, `check.run` (so the push guard too) and the conform formatter's `condition`. Tested in `test/ignore.lua`. Commit `feat: ignore the rules in a file or project`.
- **Ignoring only silences warnings** (Elliot: the style must still apply). The formatter's `condition` and `fixes.actions` no longer look at `ignore.ignored`, so an ignored file is still formatted and still gets code actions; Banana, hints, the Makefile checks, meters, winbar, `:EpitechCheck` and the push guard stay quiet. Messages say "Epitech warnings off/back on". Tested in `test/ignore.lua`. Commit `fix: keep formatting and fixes in ignored files`.

- **libmy (`lua/epitech/lib.lua`, `fixes/lib.lua`, `templates/my/`)**, asked for by Elliot: the Pool's libmy with its prototypes (his list: days 03 to 08 plus the word-array sorts; not `my_showmem`, not the linked lists, which need `mylist.h`), one function per file under `templates/my/`, each including `../../include/my.h`. `catalog()` parses them (prototype through `header_sync.prototype`, `deps` = other catalog functions called), `resolve(names)`, `templates(project, names)`, `file_lines(name, project, include)`, `header_lines` (formatted, so long prototypes wrap), `makefile`, `header_path(root)` (`include/my.h`, else an existing `lib/my/my.h`), `relative_from(dir, path)`, `missing(root, names)`, `add(root, names)`, `command(names)`. `:EpitechLib [name…]`, and the code action **Add <name> to lib/my** on a call to a missing one (also includes `my.h`). `util.format_lines` moved out of `fixes/extract.lua`. Every template passes the formatter with no hint; `test/lib.lua` builds them with `-Wall -Wextra -Werror` and runs `test/fixtures/lib/check.c` when a C compiler exists. Commit `feat: add the Pool's libmy, one function at a time`.

- **An error file in new projects** (Elliot's request, from his my_cat's `print_error`). A program from `:EpitechNew` gets `src/print_error.c` (`scaffold.error_file(name)`): a static `get_error_message(errno)` (a `switch` over seven errno values, since an if chain that long breaks C-C1), a static `put_error` writing to `STDERR_FILENO` (libmy only writes to the standard output), `print_error(subject)` and `print_error_message(message)`, both returning `EXIT_ERROR`. The project header gets `PROGRAM_NAME`, `EXIT_ERROR 84` and the two prototypes; `lib.templates(name, scaffold.ERROR_FILE_LIB)` (`my_strlen`) gives the project its `lib/my`, and `scaffold.makefile(…, with_lib)` builds and cleans it and links `-L./lib/my -lmy`. Option `scaffold.error_file` (default true). `test/scaffold.lua` builds the project and runs `print_error` when a C compiler exists. Commit `feat: start new projects with an error file and their libmy`.

- **clangd's includes fixed (`lua/epitech/clangd.lua`)**, Elliot's report: completing `malloc`, `write`, `printf`… added odd headers. LazyVim runs clangd with `--header-insertion=iwyu`, which inserts the declaring header, often internal on glibc/clang 18+ (`<malloc.h>`, `<__stddef_size_t.h>`, `<bits/…>`) or a library's sub-header. `attach(client)` (on `LspAttach`, clangd only) wraps the client's `request` (both `client:request` and the deprecated dot form) so completion, resolve and code action handlers get fixed results: `header(path, symbol)` keeps public C/POSIX headers and quoted ones, maps `SFML/<Module>/…` to `SFML/<Module>.h` and Criterion internals to `criterion/criterion.h`, replaces an internal header with the public one from `SYMBOLS` (dropping it when the file already includes it), else drops it; `fix_completion`, `fix_code_actions` (`Include <…> for symbol …` titles). Option `clangd.fix_includes` (read at each request). Not checked against a real clangd: running the downloaded binary was refused in the session that wrote it, so `test/clangd.lua` uses an in-process server named `clangd` answering the same shapes. Commit `fix: correct the headers clangd inserts`.

- **Wrapped lines one level below their statement** (Elliot's report: Banana said `level 4 indentation (should be 3)` on the arguments of a call wrapped inside a wrapped `if` condition; clang-format nests continuation indentation per parenthesis and broke right after `parse_file_arguments(`). `epitech.clang-format` gained `PenaltyBreakOpenParenthesis` and `PenaltyBreakBeforeFirstCallParameter` (200: wrap after a comma instead; 300 and more made clang-format split a parameter, `(char const` then `*first_argument` aligned under it, in function-pointer typedefs) and `PenaltyReturnTypeOnItsOwnLine` (10000: without it the open-paren penalty put `static void` alone on a line). `format.lua` `flatten_continuations` (after the other passes; the C-L6 pass reparses when it joined lines): `continuation_units(root)` finds each statement, control header (`if`/`while`/`switch` condition, `for` header, `do while` condition) and function signature; every wrapped line of a unit goes to the first line's indent + 4, then a line is joined to the one above when it fits in 79 columns and starts with a comparison or `)`, or follows `,` or `(` (`&&`, `||` and arithmetic breaks stay). Typedefs are units too. Units with initializer lists, struct/enum bodies, statement blocks, comments, directives or a line ending in `\\` (a string continued on the next line, whose leading spaces belong to the string) are left as clang-format made them. Audited by formatting a stress file and every `.c`/`.h` in the repo: same tokens (adjacent string literals compared joined, since clang-format splits long strings), idempotent, nothing over 79 columns. Tested in `test/format-wrap.lua` (exact outputs, idempotence, 79 columns) and the gated `test/format-style.lua` (Banana silent on the reported case). Commit `fix: wrap long lines one level below their statement`.

- **Fixes wrap the lines they push past 79 columns** (found auditing the wrap fix: **Convert to switch** indents branch bodies 4 more spaces, and `void`, `const` or a longer macro name lengthen a line, so a fix's output could be rewrapped by the formatter, against ground rule 7). `fixes.action` runs `wrapped_edits(buf, edits)`: it applies the edits to a scratch copy, and only when a changed line is over 79 columns formats the result (`util.format_lines`) and, if the formatter changed nothing outside the lines the edits changed (`common_ends`), replaces the edits with one edit to the formatted lines; otherwise (a file that isn't formatted) the plain edits stay. Command-based fixes that edit other files (`const`, `struct_ptr` prototypes in headers) don't go through it. Tested with `test/fixtures/fixes/switch/long_line.*` and three cases in `test/void.lua`. Commit `fix: wrap the lines a fix pushes past 79 columns`.

- **Wrapped lines follow Banana's parenthesis depth** (Elliot's second report: after the flat +1 layout, Banana said `level 3 indentation (should be 4)` on `file_arguments) == -1)`). Measured from his two reports: Banana expects a wrapped line at the statement's level plus one per `(`/`[` still open at the line's start (`|| parse_file_arguments(…,` inside `if (` only: +1; `file_arguments) == -1)` inside `if (` and `parse_file_arguments(`: +2). `format.lua` `bracket_delta(text)` counts brackets outside string and character literals, and `flatten_continuations` indents each wrapped line by `4 * max(1, depth)`; the `max(1, …)` for a line outside any parenthesis (`x = a` / `+ b;`) is a guess with a `-- calibrate:` comment, measured by new C-L2 cases in `test/calibrate.lua` (two parentheses at +2 and +1, no parenthesis at +1 and +0). A statement the deeper indentation would push past 79 columns keeps clang-format's layout. Supersedes the "one level below" rule of the entry above. Tested in `test/format-wrap.lua`. Commit `fix: indent wrapped lines by their parenthesis depth`.

- **`:EpitechMake` (`lua/epitech/make.lua`)**, Elliot's request. `make.parse(lines, root)` reads make's merged stdout and stderr: `file:line:col: error|warning|note|fatal error:` (ANSI colors stripped), `make[N]: Entering/Leaving directory` for sub-makes, the linker's `main.c:(.text+…): undefined reference`, `No rule to make target`, and make's `[Makefile:12: demo] Error 1` only when nothing else explains the failure; duplicates dropped (epiclang prints its warnings twice). `run(args, root, on_done)` (through `sh -c 'exec make "$@" 2>&1'` to keep the order), `show(title, items)` (quickfix, Trouble when present, nothing opened when empty), `make(args, root, on_done)`, `targets(root)` for completion. Keymap `make.keymap` = `<leader>cM` (LazyVim's `<leader>cm` is Mason). Tested in `test/make.lua` (canned output and a real failing build through `make -C lib/my`). Commit `feat: run make and list its errors`.
- **`:EpitechTest` and coverage signs (`lua/epitech/tests.lua`)**, Elliot's request (it was in §14). With a `unit_tests` rule: `make unit_tests`, `./unit_tests`, then `gcovr -r root --json -` when `tests.coverage` and gcovr is installed, then `make fclean` and any leftover `.gcda`/`.gcno` removed (`tests.fclean`), as `tests_run` does; else `make tests_run`. `parse(lines, root)` reads Criterion's `[----] file:line: …` blocks, the `[FAIL] suite::name: status` lines (crash, timeout) and the synthesis; `parse_coverage(json, root)` (gcovr 8's `files[].lines[]`, `gcovr/noncode` skipped, `tests/` left out); `draw(buf)` puts `▎` signs in `epitech.coverage` (`EpitechCoverageHit` → `DiagnosticOk`, `EpitechCoverageMissed` → `DiagnosticError`) and `BufWinEnter` redraws them; `toggle` behind `:EpitechCoverage [on|off]`. Keymap `tests.keymap` = `<leader>cT`. Tested in `test/tests.lua` with a runner printing Criterion's format (Criterion isn't in the test environment) built with `--coverage`, so gcovr is real when installed (checked with gcovr 8.8). Commit `feat: run the unit tests with failures and coverage in the editor`.

- **README rewritten around the workflow** (Elliot: less filler, show the features and how to use them): a pitch with the meters as seen in the editor, install and a requirements table, then Start a project, Write, Fix (a before → after table), Restructure, Build and test, Deliver, a commands and keys table, the full defaults, snippets and the Lua API; 780 lines down to about 370. Details that only explain edge cases live in this file's entries and the code comments. Commit `docs: rewrite the README around what you do with the plugin`.

- **C-O4 skips Makefiles in subdirectories** (Elliot's report: `lib/my/Makefile isn't snake_case`). `check.repository` compared `name_exceptions` with the whole path, so only a root `Makefile` was skipped; the exceptions now apply to the last path segment, and the directories above are still checked. Tested in `test/check.lua`. Commit `fix: don't flag Makefiles in subdirectories as non-snake_case`.

- **`make debug` in new projects** (Elliot: no `-g3` in the default build). `scaffold.makefile` adds `debug: CFLAGS += $(debug_cflags)` and `debug: re` (a target-specific variable applies to everything the target builds) and `debug` in `.PHONY`; option `scaffold.debug_cflags` (default `-g3`, `""` for no rule). A `CFLAGS=` on make's command line overrides the rule, so the test doesn't pass one. Tested in `test/scaffold.lua` (the rule, its absence, and `readelf` showing `.debug_info` only after `make debug`). Commit `feat: add make debug to new projects`.

- **Headers included by name** (Elliot's request; supersedes the `../include/` entry above). `:EpitechNew` writes `#include "<name>.h"` and `#include "my.h"` in `src/` and `tests/` (the Makefile's `CPPFLAGS = -I./include` finds them; `lib/my` keeps `../../include/my.h`, its Makefile passes no `-I`). `project.build_include_dirs(root, file)`: the `-I` directories the build really passes (compile_commands.json's, else the `-I` flags written in the root Makefile, `-I$(VAR)` skipped, normalized); `project.include_name` now only uses those, so a project without `-I` gets `../include/x.h` from macro, move-to-header and libmy fixes instead of a bare name that doesn't compile. `clangd.compile_command(root, file)` and `send_include_dirs(client, bufs)` give clangd those directories through its `compilationDatabaseChanges` setting (`workspace/didChangeConfiguration`) on `LspAttach` and when a Makefile is saved, unless the project has `compile_commands.json` or `compile_flags.txt`; option `clangd.include_dirs`. `clangd.fix_code_actions` now rewrites any action whose edits add an `#include <…>` (include-cleaner's `#include <bits/…>` fix, symbol taken from its diagnostic), and a system header clangd spells as a quoted absolute path is treated as `<…>`. Not checked against a real clangd (no binary in the test environment): `test/clangd.lua` checks the notification the fake server receives. Commit `feat: include project headers by name and tell clangd about include/`.

- **One root per project in a repository** (Elliot's report: in `mysudo/bootstrap`, clangd didn't find `include/bootstrap.h` and the plugin's commands wrote to `mysudo`). `project.root` used the git root first; now the nearest Makefile directory inside the repository wins, climbing to the Makefile above while the current one is a sub-build of it (`sub_build(dir, parent)`: under a `lib/` or `libs/` directory, `NAME = lib*.a`, or its relative path named in the parent Makefile as a whole word); outside any Makefile, the repository's root; a Makefile above the repository doesn't count. Supersedes §8.0.4's `.git` priority. `project.files` finds `.git/index` through `vim.fs.root`, since the root may be below the repository's. `<leader>cN`'s prompt is `scaffold.new_file_prompt(root)` (`New file in bootstrap/: `). Tested in `test/project.lua` (a repository with two projects, a lib/my and a directory built with `$(MAKE) -C`). Commit `fix: treat each Makefile directory in a repository as its own project`.

- **No unused-include warnings on project headers** (Elliot's report: `Included header assets.h is not used directly` on `myhunter.h`, which includes it for the files including it). `clangd.attach` also wraps the client's `textDocument/publishDiagnostics` handler (falling back to `vim.lsp.handlers` at each call) and filters pulled `textDocument/diagnostic` reports: a diagnostic with code `unused-includes` is dropped in a `.h`, and in a `.c` when its line is a quoted `#include`; code actions whose diagnostics are all dropped ones (clangd's "remove #include directive") go too. Option `clangd.quiet_unused_includes`; `FIXERS` now maps each method to the option that turns it on. Tested in `test/clangd.lua` (the fake server pushes the warnings). Commit `fix: drop clangd's unused-include warnings on project headers`.

- **VS Code extension (`vscode/`) with a shared codebase** (Elliot's request: an extension doing most of what the plugin does, standalone, shipped by epitech-dump-arch). Data moved to the repository root for both editors: `shared/rules.json` (`rules.lua` reads it), `shared/comment_styles.json` (`header.lua`), `templates/project/print_error.c` (`scaffold.error_file`, `@BASE@` placeholder). The extension is plain CommonJS with Treesitter's C grammar as WebAssembly (`web-tree-sitter` 0.25.10, `tree-sitter-c` 0.24.1, the grammar Neovim bundles): `src/format.js` (format.lua line for line: 1-based rows, byte lengths, Lua's `%s`), `parser.js`, `ts.js` (function finder, byte column to UTF-16), `budget.js`, `banana.js` (parse, run with `project.includeFlags`), `header.js` (header, guard), `project.js` (root with sub-builds, name, include flags, `compile_commands.json`), `scaffold.js` (templates, libmy catalog, Makefile `addSource`), `fixes.js` (`(void)`), `rules.js`, `data.js` (repository files in a checkout, `data/` in the package), `extension.js` (formatter, Banana diagnostics with rule hovers, decorations, status bar, code actions, commands: header, guard, new project with a library pick, new file, project check, explain, fix all `(void)`, toggle meters; `configurationDefaults` set `.h` to C and the formatter as C's default). Tests (`node --test`): `format.test.js` runs `format.lua` through nvim and the JS on every `.c`/`.h` fixture and template, as is and scrambled (indentation stripped, trailing spaces, doubled blank lines), plus `test/fixtures/stress.c`; `scaffold.test.js` compares `templates()` with Lua's for three projects and an options set; `modules.test.js` compares meters, guards, Banana parsing, project roots; `extension.test.js` activates `extension.js` against `test/fake-vscode.js` (a stand-in `vscode` module) and drives formatting, a fake epiclang, hover, code action, meters, header, guard, new project, new file and the rule preview. Not run in a real VS Code: the session couldn't run a downloaded VS Code build. `test/run` runs the extension's tests when node and `vscode/node_modules` exist. `.github/workflows/ci.yml`: `test/run` on pushes and PRs; on `main`, when `vscode/`, `shared/`, `snippets/`, `templates/`, the style or `format.lua` changed since the push's `before`, packages with `vsce` (`scripts/vendor.js` copies the wasm files and shared data) as version `0.1.<run number>` and publishes release `vscode-v<version>` with `epitech.vsix`. epitech-dump-arch's `lib/vscode.sh` installs it from there. Commit `feat: add a VS Code extension sharing the plugin's data and tests`.

- **New files go to the project they're typed into** (Elliot's report: from `repo/bootstrap`, `<leader>cN` created the file at the repository's root and added it to the root Makefile). `scaffold.new_file` took the current buffer's root, which for a file tree or terminal buffer is the current directory's, the repository. Now the root is `project.root` of the typed path itself (normalized, so `../sudo/src/x.c` works), and without a path the base comes from `scaffold.base_folder(on_done)`: the current file's project, else the projects under the current directory (`scaffold.projects(dir)`: Makefile directories that are their own root), asked with `vim.ui.select` when there are several. The VS Code extension does the same (`project.projects`, `baseFolder`). Tested in `test/scaffold.lua` and `vscode/test/extension.test.js`. Commit `fix: create new files in the project they're typed into`.

- **VS Code extension, a lot further** (Elliot: "make the extension a hell of a lot better"). Ported with conformance tests against the Lua: the hints (`vscode/src/hints/{magic,static,types,naming}.js`, the runner and Banana dedup in `hints/index.js`; the word lists moved to `shared/naming.json`, which `naming.lua` reads), the Makefile checks (`makefile.js`) and every edit-based fix (`fixes/{decl,one_stmt,switch,static,const,void}.js`, `fixes/edits.js` with the 79-column rewrap of `fixes.action`), macro extraction (`fixes/macro.js`, the prompts in `extension.js`), the Makefile fixes, `check.js` (repository rules, Banana, hints, Makefiles) and `tests.js` (Criterion discovery and output, gcovr). `test/hints.test.js` compares the hints of every `.c`/`.h` in the repository with `hints.collect`; `test/fixes.test.js` compares, for every row of every C fixture, the actions and their resulting text with `fixes.actions` (and the refusal hints with `fixes.hints`), and checks each `.after.c`. Found on the way: web-tree-sitter columns are UTF-16 units already (it parses JavaScript strings), so `ts.position` no longer converts from bytes. Per-file project data (`ts.fileFacts`) is plain data cached by mtime, since a freed web-tree-sitter tree invalidates its nodes. VS Code side: hints in their own diagnostic collection (severity setting), diagnostic codes linking to the rule, an Explain action on every rule-coded diagnostic, the Testing view (Criterion tests from `tests/`, `make unit_tests`, `./unit_tests --verbose [--filter]`, failures at their lines, a Coverage profile with gcovr through `FileCoverage`/`StatementCoverage`, `make fclean` afterwards), a task provider (`make`, `re`, `debug`, `clean`, `fclean`, `tests_run`, `$gcc`), an activity-bar sidebar with the project check by rule (and a welcome view), a status-bar check summary, Untrack (C-O1), ignore file/project in `globalState` (`ignore.js`), a six-step walkthrough (`walkthrough/*.md`), an icon, format on save for C, engines `^1.88`. `test/fake-vscode.js` gained the Testing, tasks, tree and coverage APIs; `test/extension.test.js` drives them (a Criterion stand-in built by `make unit_tests`). Still not run in a real VS Code. Commit `feat: bring the plugin's hints, fixes and tests to the VS Code extension`.

- **The VS Code extension updates itself** (Elliot's request, for machines without epitech-dump-arch). `vscode/src/update.js`: `latest()` (GitHub's latest-release API, tag `vscode-v<version>`, asset `epitech.vsix`), `newer(a, b)`, `download(url)`, `managedByDump(home)` (`~/.local/bin/epitech` exists, or the old `epitech-upgrade`), `setFetch` for tests. `extension.checkForUpdates(context, silent)`: once a day after activation (`globalState` `epitech.lastUpdateCheck`, setting `epitech.updates.check`) and on **Epitech: Check for Updates**; a newer release offers **Update now** (download, `workbench.extensions.installExtension` with the file, then a reload) and either **Run epitech upgrade** (toolkit installed) or **Install all the tools** (types the installer's command in a terminal, Enter left to the user). Tested in `vscode/test/modules.test.js` and `extension.test.js` with a fake GitHub. Commit `feat: let the VS Code extension update itself`.

---
- **CSFML 3 headers in the clangd fix (`lua/epitech/clangd.lua`)**: CSFML 3 keeps its headers in `CSFML/<Module>/…` (§6.7), and `header()` only mapped `SFML/<Module>/…`, so on a current install clangd's `<CSFML/Graphics/RenderWindow.h>` went through unchanged. The pattern is now `^(C?SFML)/(%a+)/` and keeps the prefix. `test/clangd.lua` covers both layouts. Commit `fix: map CSFML 3's sub-headers to their module header`.
- **Coverage from clang builds (`lua/epitech/tests.lua`, `vscode/src/extension.js`)**: gcovr reads `.gcda` files with GCC's gcov, which fails on clang's, and the Makefile `:EpitechNew` writes uses `CC = epiclang` (clang): coverage signs never showed for those projects. `M.gcovr()` runs gcovr, and when it fails, again with `--gcov-executable "llvm-cov gcov"` (no `vim.fn` in that fast callback: without llvm-cov the retry just fails). The extension does the same. clang counts a closing brace as a line where gcc doesn't, so `test/tests.lua`'s clang case checks lines, not the count. Commit `fix: read coverage from clang builds through llvm-cov`.

- **`:EpitechBootstrap` (`scaffold.lua`)**, Elliot's request: setting up a bootstrap meant `cd bootstrap/` and `:EpitechNew`, which wrote a whole project (tests, error file, libmy). `BOOTSTRAP`, `bootstrap_makefile()` (`CC`, `CPPFLAGS = -I./include`, `CFLAGS` from `scaffold.cflags` and `scaffold.debug_cflags` since nothing grades it, an empty `LDLIBS =` to fill in, `all clean fclean re`), `bootstrap_templates()` (Makefile, `include/bootstrap.h`, `src/main.c`, a `.gitignore` of its own for `*.o`, `vgcore.*` and the binary, so the project's `.gitignore` isn't touched), `bootstrap_parent(source)` (the project root, or the folder above when that root is `bootstrap/`), `bootstrap(dir, force)` (keeps files already there, refuses once a Makefile exists unless `!`, remembers `include/bootstrap.h`, opens `src/main.c`), `bootstrap_command(force)`. Keymap `scaffold.bootstrap_keymap` = `<leader>cb`. The VS Code extension has **Epitech: New Bootstrap** (`scaffold.bootstrapTemplates`, `createBootstrap`, `bootstrapParent`; also on Explorer folders). epi (cempack/epi) writes the same files when it clones a project with a bootstrap: keep the two in step. Tested in `test/scaffold.lua` (files, formatter, Makefile checks, a build whose products git ignores, from inside `bootstrap/`, `!`), `vscode/test/scaffold.test.js` (against the Lua) and `extension.test.js`. Commit `feat: set up a light bootstrap/ with :EpitechBootstrap`.

- **Zed extension (`zed/`) and the language server (`vscode/server/server.js`)**, Elliot's request ("as good as the VS Code and Neovim ones, public, installable with one script"). The server is the VS Code extension's `src/` spoken over LSP with `vscode-languageserver` 9: Banana on open and save plus hints and Makefile checks (250 ms debounce) as diagnostics, formatting, hovers with the rule, the meters as inlay hints (file budget at line 1), code actions (every edit fix; macro extraction with the suggested name or an existing macro, since LSP has no input box; header, guard, `(void)` for the file, add to the Makefile; source actions for bootstrap, new project, project check, silence file/project) and their `workspace/executeCommand`s. Settings: initializationOptions and `workspace/configuration` (`epitech` section), the VS Code names without the prefix, nested. Ignored files live in `$XDG_STATE_HOME/epitech-lsp/state.json`. `vscode/scripts/package-server.js` makes `dist/epitech-lsp.tar.gz` (server, src, vendor, data, its npm dependencies). The Zed extension (Rust, `zed_extension_api` 0.7.0, wasm32-wasip2) downloads that asset from the latest release into its work directory (`epitech-lsp-<version>/`, older ones deleted, the newest on disk used offline) and runs it with `node_binary_path()`; `lsp.epitech.binary.path` overrides. `zed/package.sh` builds `dist/epitech-zed.tar.gz` as Zed installs an extension (extension.toml plus `[lib] kind = "Rust"`, `extension.wasm`); `zed/snippets/c.json` is a copy of `snippets/c.json` (a test compares them: the registry builds only `zed/`). CI attaches the vsix, the server and the Zed archive to every `vscode-v` release. `zed/install.sh` and `vscode/install.sh` are the curl-pipe installers (Zed: extension into `installed/epitech`, settings merged keeping the user's values and reporting the ones kept, asks before dropping comments; both offer clang-format 21 through uv or pipx). `update.js` now picks the highest `vscode-v` release with a vsix from the release list instead of GitHub's latest. Tested in `vscode/test/server.test.js` (the server over stdio). Not on the Zed registry yet (asks Elliot first). Commit `feat: add a Zed extension running the Epitech language server`.

- **Header sync refuses without a file list** (bug hunt): `collect` turned a failed `git ls-files` (no repository) or a directory matching no `.c` file (`scr`, a missing folder) into an empty list, so every prototype the sync owned was removed (`0 added · 0 changed · 1 removed`). `header_sync.collect` now returns nil and a reason in both cases (`./src/` is read as `src`), and `run` tells the user and changes nothing. Tested in `test/header_sync.lua`. Commit `fix: don't remove synced prototypes when no source file is found`.

- **`git ls-files -z`** (bug hunt): without `-z`, git quotes paths with non-ASCII or special characters (`"caf\303\251.c"`), so `project.files` returned names matching no file: header sync skipped `src/café.c` and removed its prototype, the check and Banana got nonexistent paths. Both `project.files` (Lua) and `files` (`vscode/src/project.js`) pass `-z` and split on NUL. Tested in `test/project.lua` and `vscode/test/modules.test.js`. Commit `fix: list files with git ls-files -z`.

- **Convert to switch keeps each statement once** (bug hunt): `reindent` copied whole source lines, so `if (x == 1) { a(); b(); }` put the `if` line under `case 1:` once per statement, and the next branch's `else if` line too (a syntax error, and `a()` run twice). It now takes only the statement's own text from its first and last rows. In the same commit, case labels that C would reject are refused: a character and a number with the same value (`'a'` and `97`, `'\n'` and `0xA`; `char_value` reads plain, octal, hex and the usual escapes) count as duplicates, and an UPPER_SNAKE identifier the file declares as a variable (`static const int LIMIT`) isn't a constant. Lua and `vscode/src/fixes/switch.js`. Tested with `test/fixtures/fixes/switch/one_line.*`, refusals in `test/switch.lua`, and `vscode/test/fixtures/switch_labels.c` (the JS conformance test). Commit `fix: convert one-line branches and equal labels to switch correctly`.

- **Declarations to the top: three more refusals** (bug hunt). The edits replace whole lines, so a declaration sharing its line with other code (`if (a) { int t = a; a = g; g = t; }`, `int x; int y, z;`) lost that code: refused (`it shares its line with other code`). A multi-declarator with an inline body (`struct p { int x; } a, b;`) was split into two definitions of the type, and a moved one would leave its block: refused. A moved variable could hide a global or a function used elsewhere in the function (`g = 1; { int g = 2; … }`): `captures` refuses when a use of the name sits before the declaration or outside its block, unless a closer declaration covers that use (`shielded`: an earlier one in an enclosing block, or a `for` initializer; another moved one is still refused as declared twice). Lua and `vscode/src/fixes/decl.js` (`plan(fn, lines)`). Tested in `test/decl.lua` and `vscode/test/fixtures/decl_refusals.c`. Commit `fix: refuse declaration moves that would lose or change code`.

- **Pass by pointer refuses escaping members** (bug hunt): the `&` check only saw `&s`, so `g(&s.x)` became `g(&s->x)` on a `T const *`, and `strcpy(s.name, "hi")` wrote into the caller's struct once `name` (an array) decayed through the pointer. `body_edits` now refuses the address of any member chain (`&s.x`, `&s.name[i]`) and a bare member that `struct_ptr.array_fields(root, tree, source)` (field declarations with an array declarator in the project's headers and the file, cached per header text) knows as an array; `s.name[i]` stays fine. Tested in `test/struct_ptr.lua`. Commit `fix: don't pass structs by pointer when a member escapes`.

- **Move to header keeps shared lines and sees table uses** (bug hunt): the C-H1 fix removes whole rows, so `struct s {int a;}; int g;` took `int g;` with it; an item sharing its first or last row with other code now gets no action, and its hint adds `(no automatic fix: it shares its line with other code)`. The static-prototype fix only counted function definitions as uses, so a file-scope table above the definition (`static void (*const TABLE[])(void) = {&one};`) was missed and the prototype was simply deleted, which doesn't compile: every top-level item but the prototype itself now counts. Tested in `test/move_header.lua`. Commit `fix: move header items only when they own their lines`.

- **Project names `my` and `42sh`** (bug hunt): for a program named `my`, libmy's `include/my.h` was overwritten by the project header, so `print_error.c` called an undeclared `my_strlen`; the project header now also carries libmy's prototypes in that case. A name starting with a digit gave `Test(42sh, placeholder)`, which isn't an identifier: the suite becomes `test_42sh`. Lua and `vscode/src/scaffold.js`. Tested in `test/scaffold.lua` (the `my` project builds with `-Werror`) and `vscode/test/scaffold.test.js` (both names against the Lua). Commit `fix: scaffold projects named my or starting with a digit`.

- **New projects keep the files already there** (bug hunt): `:EpitechNew` without a Makefile, and the extension's **New Project** (which always passed `force`), overwrote a hand-written `.gitignore` or `src/main.c` silently. Without `!` (`force`), `scaffold.new` and `create` (`vscode/src/scaffold.js`) now write only missing files and the message lists the kept ones; the extension forces only after the user agreed to overwrite an existing Makefile's project. README updated. Tested in `test/scaffold.lua` and `vscode/test/scaffold.test.js`. Commit `fix: keep existing files when creating a project`.

- **The check skips tracked files deleted from disk** (bug hunt): `rm main.c` without `git rm` made `file_hints` call `vim.fn.readfile` on a missing file inside a scheduled callback; the error left `on_done` uncalled, so the pre-push hook waited its full 30 minutes. `check.run` now only checks sources that exist, `file_hints` reads with `io.open` (as `makefile_entries` does), and `scripts/check.lua` reports a check that never finished instead of indexing nil. The extension's `check.run` skipped nothing either and threw ENOENT; same filter there. Tested in `test/check.lua` (the script with a deleted file) and `vscode/test/modules.test.js`. Commit `fix: skip tracked files deleted from disk in the project check`.

- **Push guard and lazygit edits keep the user's files** (bug hunt): the lazygit command put the script path raw into a YAML string run by a shell, so a path with a space or `"` broke it; `lazygit_yaml` now shell-quotes the path and escapes the command for YAML's double quotes. **Chain** renamed the foreign hook over an existing `pre-push.local`; it now refuses and says so. `config.yml.bak` was rewritten on every change, so after add then remove it held the plugin's version; it's only written from a config without the plugin's marker. `stale()` read single-quoted words with a pattern that broke on `'\''`; `hooks.shell_words(line)` parses them. Tested in `test/hooks.lua`. Commit `fix: quote the lazygit command and keep existing hook files`.

- **C names that are Object.prototype's** (bug hunt, VS Code extension): plain-object tables looked up by a C identifier hit `Object.prototype`, so a call to `valueOf(buf)` threw in `types.js` (`CONST_PARAMS[name].includes is not a function`) and every hint of the file was lost; `constructor(s)` counted as a length function, `one_stmt.js`'s identifier counts and `makeLookup`'s signatures read inherited functions, and a C function named `constructor` never made it into `ts.projectFunctions`. Constant tables are read with `Object.hasOwn`, per-file maps are `Map`s. Tested by `vscode/test/fixtures/prototype_names.c` through the hint and fix conformance tests. Commit `fix: don't look C names up in Object.prototype`.

- **No C-A1 on `*dest++ = c`** (bug hunt): `safe_use` treated every `p++`/`++p` as safe, so the my_strcpy loop got `dest is never modified → char const *dest`, a fix that doesn't compile. An update is now judged by what's done with its value, like pointer arithmetic: alone as a statement or a `for` step it's safe, under `*` it's the access that decides, as an argument the callee's const-ness, anything else is unclear. Lua and `vscode/src/hints/types.js`. Tested with three functions added to `test/fixtures/hints/types.c` (also in the JS conformance test). Commit `fix: don't suggest const for pointers written through p++`.

- **Functions returning function pointers are found** (bug hunt): `ts.describe` took the first `function_declarator` and wanted an identifier inside it, so `int (*get(void))(int)` and `int (f)(void)` were dropped: no meters, no C-F4/C-F5/C-O3 counts, no hints. `own_declarator` now descends to the declarator that names the function (through parentheses and pointers), and every function carries `name_node` (`nameNode` in JS), which the C-A4 and C-F2 hints and struct_ptr's clangd lookup use instead of re-deriving it. Extract refuses a tail selection in such a function (its return type wraps around the name). Lua and `vscode/src/ts.js`. Tested in `test/ts.lua` and `vscode/test/fixtures/fn_pointers.c`. Commit `fix: find functions that return function pointers`.

- **Extension and server host fixes** (bug hunt). **Untrack** ignored `git rm --cached`'s exit code, so a refusal (staged changes) still rewrote `.gitignore` and said the files were untracked; it now shows git's error and stops (the server already did). A project check only set Banana's entries for files that had some, so a file that came out clean kept the previous run's; the extension drops the project's other Banana entries, and the server clears the files its last check published (`checkedFiles`). `includeRow` put an `#include` at the header's start + 7, inside the code when no blank line follows the header; it's now after the header or its blank line, as the server does, and Lua's `util.ensure_include` finds a header that starts on line 2 (it only looked at line 1). When the C parser fails to load, `activate` registered nothing; every contributed command now exists (Check for Updates and the walkthrough work, the others say why they can't). Tested in `vscode/test/extension.test.js` (the fake's diagnostic collections gained `forEach`), `vscode/test/server.test.js` and `test/nvim.lua`. Commit `fix: report git failures and clear stale entries in the extension`.

## 14. Not in scope

Considered and not picked: a habit tracker for broken rules, a guard for the other unsupported syntax (`__attribute__`, `\e`, `#if` in `.c` files), a fix that moves comments out of functions, a forbidden-functions checker, Valgrind results in quickfix, a Criterion test runner and a review by a local model. Don't build them unless Elliot asks.

---

## Appendix: dumping a Treesitter tree

Use this to confirm a node shape before writing a query (`nvim --clean --headless -l dump.lua file.c`):

```lua
local src = table.concat(vim.fn.readfile(arg[1]), "\n")
local root = vim.treesitter.get_string_parser(src, "c"):parse()[1]:root()

local function walk(node, depth)
  if node:named() then
    local row = node:range()
    local leaf = node:named_child_count() == 0
      and " " .. vim.treesitter.get_node_text(node, src):gsub("\n", "\\n")
      or ""
    print(string.rep("  ", depth) .. node:type() .. " [" .. (row + 1) .. "]" .. leaf)
  end
  for child in node:iter_children() do
    walk(child, depth + (node:named() and 1 or 0))
  end
end

walk(root, 0)
```

- **Zed tools and self-update** (Elliot: "where are the tools in the Zed one, like epitech new"; "has Zed's extension its self updater, does it work on Ubuntu"). Zed extensions can't add commands, so `vscode/server/cli.js` exposes them for a terminal (`new-project` with a name and library picker, `bootstrap`, `new-file`, `header`, `lib`, `check`, `make` at the project root; one shared readline so piped or typed-ahead answers aren't lost) and `zed/epitech-zed` runs it on any Node 18+ (yours, else Zed's own `node/node-v*`), with the newest server Zed downloaded (else its own copy). `zed/install.sh` installs it (`~/.local/share/epitech-zed/bin`, linked from `~/.local/bin`), merges 12 `epitech: …` tasks into Zed's global `tasks.json` (its own entries replaced, the user's kept) and a daily systemd user timer running `epitech-zed update --quiet` (reinstalls when the latest `vscode-v` release differs, notifies). `EPITECH_ZED_UPDATE=1` makes the installer ask nothing. `vscode/src/lib.js` ports `lib.lua`'s add. Zed's server picker sorts versions numerically (`v0.1.9` < `v0.1.16`) and keeps the copy on disk when a release has no server. Checked on a clean Ubuntu 24.04 container (install, tasks, Zed's Node, a project). Tested in `vscode/test/cli.test.js` and `zed/src/lib.rs`.

- **libmy rebuilt from Elliot's own code** (Elliot: "use our actual lib files … go through my lib files and all the Pool PDFs, ask if some are missing, and make their code better"). `templates/my/` now holds 48 functions: the day 07 list (from `~/Epitech/tek1/pool/subjects/day07.pdf`), days 05/08/09/10 extras he picked, his project helpers (`my_nbrlen`, `my_abs`), the day 07 parameter programs as functions (`my_print_params(ac, av)`…), and `my_getnbr_base`/`my_putnbr_base` (never written, he asked for them). Each starts from his newest version (`pool/day07/lib/my`, later projects' `lib/my`), improved: `my_getnbr` reads `INT_MIN` and only skips signs; `my_strcmp`/`my_strncmp` compare as unsigned; `my_strstr` returns `NULL`; `my_find_prime_sup` reuses `my_is_prime`; `my_sort_int_array`, `my_showstr`, `my_showmem` were stubs and are written (`my_showmem` prints `xxd`'s layout); `my_str_to_word_array` keeps his `(src, sep)` signature, splits on tabs too when `sep` is a space, and frees what it built when a `malloc` fails; sorts are insertion sorts; constants are named so no C-G9 hint shows. **Companion headers**: a template including `../../include/<x>.h` other than `my.h` (`info_param.h`, kept as `templates/my/info_param.h`) gets it written next to `my.h` and included by `my.h` right after the guard's `#define` (`lib.headers`, `lib.companion_lines`; JS `scaffold.libHeaders`, `companionLines`, `lib.js addIncludes`). `shared/naming.json` classics gained the Pool names without a verb. `test/fixtures/lib/check.c` checks every function's behaviour (edge cases: `INT_MIN`, overflow, unsigned compare, empty words). Commit `feat(libmy): rebuild the lib from Elliot's own Pool code`.

- **Header sync in VS Code and Zed, and `docs/parity.md`** (Elliot: "absolute parity for all extensions"). `docs/parity.md` is the feature × editor matrix, read from the code. `vscode/src/header_sync.js` ports `header_sync.lua` on lines (`prototype`, `collect(root, dirs, read?)`, `update(lines, groups, owned, formatOptions)` → `{ lines, counts, owned }` or `{ error }`, `defaultDirs`, `run(root, options)`); `vscode/src/state.js` is the JavaScript side's per-project state (`$XDG_STATE_HOME/epitech-lsp/projects.json`, or `EPITECH_STATE_FILE`; same keys as `project.state`: `header`, `header_dirs`, `header_synced`), shared by the extension, the server and the CLI; `vscode/src/util.js` holds `guardRows`, `ensureInclude`, `includeName` (project.include_name), `formatLines`, `topRow`, `knownProjectHeader` (remembered, `include/<name>.h`, the only `.h` in `include/`), `headerChoices`. `vscode/src/commands.js` is the VS Code side of the multi-file features (`readOpen`, `writeFiles`: open documents through a WorkspaceEdit, others on disk); **Epitech: Sync the Header's Prototypes** asks for the header (when several) and the directories once. The server's source action **Epitech: sync the header's prototypes (C-H1)** picks the header through `window/showMessageRequest` buttons; `cli.js sync-header` and the Zed task **epitech: sync header prototypes**. Tested in `vscode/test/refactor.test.js` (update and collect against the Lua on the same inputs), `extension.test.js`, `server.test.js`, `cli.test.js`. Commit `feat: sync header prototypes in VS Code and Zed`.

- **Move to header (C-H1) in VS Code and Zed**. `vscode/src/fixes/move_header.js` ports `fixes/move_header.lua`: `items`, `target` (include/<file>.h, else the remembered header in `state.js`), `insert(headerFile, lines, moved)`, `move(source, file, row, headerFile, headerLines)` → `{ source, header }` (new lines of both), the static-prototype edits as a plain action, and the hints with `keep: false`. `fixes.hints` now marks every fix hint `keep` unless the module says `false`, and `hints.collect` includes the fix modules' hints as Lua's does (`fixes: false` leaves them out; `hints.test.js` passes it, the plugin side runs with `fixes.enabled = false`), so the project check counts them too. The command action `epitech.moveToHeader` (row) runs in `commands.js` (asks the header when unknown) and in the server (header through message buttons); the server now offers any fix module's command action whose command it implements (`COMMANDS`). `fixes.test.js` compares C-H1's edit actions and hints too; `refactor.test.js` moves a macro, a typedef, a prototype and an item into an empty header with both implementations on copies of one project and compares every file. Commit `feat: move items to the header (C-H1) in VS Code and Zed`.

- **libmy in VS Code and Zed's code actions**. `vscode/src/fixes/lib.js` ports `fixes/lib.lua`: `calls`, `actions` (command `epitech.lib` with the name, for a catalog function the project lacks), `includePath` (lib.relative_from inside `lib/`, else `util.includeName`), `addTo(lines, file, root, name, formatOptions)` (`lib.add`, then the `#include` unless a `my.h` is included). VS Code: **Epitech: Add libmy Functions** (multi-pick of the missing ones, with their prototypes) and the action's command; the server runs `epitech.lib` too. `refactor.test.js` picks a catalog function with dependencies (whatever the catalog holds, no hard-coded names) and compares every file after the Lua and JS adds. Commit `feat: add libmy functions from VS Code and from a call in Zed`.

- **Pass a struct by pointer (C-F7) in VS Code and Zed**. `vscode/src/fixes/struct_ptr.js` ports `fixes/struct_ptr.lua` (`candidates`, the refusal hints, `convert(source, file, projectRoot, row, index, read?)` → `{ name, changes: { file: edits }, manual: [{ file, line, column, text }] }`); call sites come from `git grep` only (no clangd in either host). The command action `epitech.structPtr` (signature row, parameter index) applies one WorkspaceEdit; VS Code offers **Show** for the places left to fix by hand (a pick that jumps to them), the server names up to five in its message. `refactor.test.js` compares titles, hints and the files after converting with both implementations; the extension and server tests check the edits reach the header and the caller. Found on the way: the extension test's `subProject` ran `git add -A` from the repository root, which fails once a nested repository exists (`fresh/` from the new-project test), so it now adds `.` only. Commit `feat: pass structs by pointer in VS Code and Zed`.

- **alt-e shortcuts for the Zed tasks** (Elliot's choice: Zed's command palette can't list tasks; only the vim crate registers palette interceptors, and `zed_extension_api` 0.7 has no command or action API, only language servers, slash commands, context servers, docs and debug adapters). `zed/install.sh` asks (default yes) and merges one Workspace block into `keymap.json` like the tasks: `alt-e p` new project, `b` bootstrap, `n` new file, `h` header and guard, `l` libmy, `s` sync header, `c` check, `m` make, `r` make re, `t` make tests_run, `alt-e e` the whole list. Only bindings of ours (a `task::Spawn` on one of those keys) are replaced; a key the user bound to something else is kept and reported; a file with comments is asked about; with `EPITECH_ZED_UPDATE=1` it only refreshes a keymap that already has them. The installer also aliases `epitech` to `task: spawn` in the palette (`command_aliases`). Commit `feat(zed): alt-e shortcuts for the Epitech tasks`.

- **Extract to a function (C-F4) in VS Code and Zed**. `vscode/src/fixes/extract.js` ports `fixes/extract.lua` on a source string: `plan(root, source, first, last, projectRoot)`, `texts`, `checkName`, `apply` (the new lines), `defaultName` (`<function>_part`, numbered when taken), `extract(source, first, last, name?, projectRoot, formatOptions)` → `{ lines, name }` or `{ error }`, `validateName`. Fix actions now get `range.endCharacter` and `range.empty` from both hosts (the action is only offered on a real selection, as in Lua). VS Code asks the name in an input box (prefilled with the default, checked as it's typed) and shows a refused extraction as a disabled action with the reason; the server (Zed) extracts under the default name, since LSP has no input box. `refactor.test.js` runs both implementations on every row pair of every `test/fixtures/fixes/extract/` fixture and test/extract.lua's refusal file (plan or refusal, the name checks, and the extracted file), so they agree on all of them. Commit `feat: extract to a function in VS Code and Zed`.

- **Move functions to another file (C-O3) in VS Code and Zed**. `vscode/src/split.js` ports `split.lua` on lines: `plan(root, first, last)`, `extract(lines, plan)`, `targetLines`, `resolveTarget`, `preview` (moved and shared names before asking), `move(source, file, root, first, last, target, { description, targetExisting, makefileLines })` → `{ source, target, makefile?, makefileError?, moved, relative, file }`. VS Code: **Epitech: Move Functions to Another File** (palette and editor context menu with a selection) asks the path (default `<dir>/<first function>.c`), confirms shared statics in a modal, asks the description of a new file, writes everything, then syncs the header when it's known. The server offers `Move <names> to <dir>/<first function>.c (C-O3)` (kind `refactor.move`) on a selection, description `Moved from <file>`. `refactor.test.js` moves a function with a private and a shared helper to a new file and to an existing one with both implementations (header sync included) and compares every file. Commit `feat: move functions to another file in VS Code and Zed`.

- **The JavaScript tests clean up after themselves** (a run left over a hundred `epitech-*` directories in `/tmp`). `vscode/test/tmp.js` `tempDir(prefix)` makes a directory (real path) and removes it when the test file's process exits (node --test runs each file in its own process); every test, `lua.js`'s `XDG_DATA_HOME` and `cli.test.js`'s state directory use it. The extension removes the downloaded `.vsix` once it's installed (or failed), and the update test checks it. A full `npm test` leaves nothing in the temp directory. Commit `test: remove the temporary directories the JavaScript tests create`.

- **Guides describe the finished parity**: `docs/neovim.md`, `docs/vscode.md` and `docs/zed.md` each have a Restructure table with the same six rows (sync header, move to header, pass by pointer, extract, move functions, libmy) in that editor's terms; the README's VS Code and Zed sections list the refactorings, and the Zed one the tasks (`ctrl-shift-p` → `epitech` → Enter) and the `alt-e` shortcuts. Commit `docs: describe the same refactorings in every editor's guide`.

- **The Zed installer keeps what's yours**: the trailing-comma cleanup in `zed/install.sh`'s three merges (settings, tasks, keymap) works on its tokens, so a `, }` inside a string stays; the merges write through a symlinked file (dotfiles) and back it up with a copy; an `alt-e` binding is replaced only when it's ours (equal, or a `task::Spawn` of an `epitech: ` task), a user's own task is kept with the "kept your own" warning; the timer's `ExecStart` quotes the path and escapes `%`, `$`, `\` and `"`; `epitech-zed update` reinstalls when `extension.toml` is missing instead of exiting silently under `set -e`. `test/zed-install.sh` covers the first three (temp HOME, local archive, not in `test/run`: it needs clang-format 21 to stay offline). Commit `fix(zed): keep strings, symlinks and the user's own keys in the installer`.

- **Bug-hunt fixes in the plugin, ported to VS Code**: `move_header.lua`'s `shares_line` (and `sharesLine` in `fixes/move_header.js`) counts a `;` right after the item's closing brace as part of it, so a plain `struct point { … };` gets **Move to header**; `header_sync.lua` (and `header_sync.js`) apply edits on one header row last column first, so two prototypes on a row don't corrupt each other; `drop_markers` treats a BEGIN without END as no block; `insert_define` (and `insertDefine`) goes past a define's backslash-continued lines; the blocking `:wait()`s in `format.lua`, `project.lua`, `check.lua` and `hooks.lua` wait at most 30 s and Banana in the project check at most 120 s (with a warning). Header sync keeps matching subfolders (`src/*.c` is `src/io/run.c` too, as `test/header_sync.lua` has always said). Tests: `test/move_header.lua`, `test/header_sync.lua`, `test/magic.lua`, `vscode/test/fixtures/plain_struct.c` (Lua/JS parity), the `sameRow` case in `vscode/test/refactor.test.js`, `vscode/test/macro-define.test.js`. Commit `fix: plain structs move to the header, same-row prototypes, continued defines, bounded waits`.

- **VS Code extension hardening from the bug hunt**: **Check the Whole Project** leaves out files silenced with "Ignore the Rules in This Project" and skips the Makefile checks when `epitech.makefile.enabled` is off, as `check.lua` does (`check.run` options `ignored(file)`, `makefile`); clang-format runs with a 64 MiB buffer and a 30 s limit (a file over 1 MiB failed with ENOBUFS); Banana is killed after 120 s and its output so far is used; `git ls-files` and `git grep` stop after 30 s; the update check and the `.vsix` download give up after 60 s, and a failed download removes its temporary directory; a non-array `epitech.diagnostics.args` falls back to the default arguments instead of an unhandled rejection. Tested in `vscode/test/robustness.test.js`. Commit `fix(vscode): silenced files out of the project check, big files formatted, time limits everywhere`.

- **The Zed extension is versioned like its releases** (`zed/extension.toml` and `zed/Cargo.toml` at 0.1.32, the `vscode-v` release line) for its submission to the Zed extension registry (`zed-industries/extensions`, id `epitech`, `path = "zed"`): the registry's version must match `extension.toml` at the submitted commit, and an installer-built copy (CI writes the release version) and a registry one then agree. Commit `chore(zed): version the extension like its releases`.
