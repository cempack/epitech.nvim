<p align="center">
  <img src="docs/logo.svg" width="96" alt="">
</p>

<h1 align="center">epitech.nvim</h1>

<p align="center">
  The Epitech C Coding Style in Neovim, VS Code and Zed.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Neovim-0.11+-57A143?style=flat&logo=neovim&logoColor=white" alt="Neovim 0.11+">
  <a href="https://github.com/cempack/epitech.nvim/releases/latest"><img src="https://img.shields.io/github/v/release/cempack/epitech.nvim?style=flat&label=VS%20Code&color=4cc38a" alt="VS Code extension"></a>
  <a href="https://epitech.elliotmoreau.fr"><img src="https://img.shields.io/badge/part_of-epitech--toolkit-4cc38a?style=flat" alt="Part of epitech-toolkit"></a>
  <img src="https://img.shields.io/github/license/cempack/epitech.nvim?style=flat" alt="MIT license">
</p>

Write Epitech C without fighting the coding style. Your editor formats the
code the way Banana wants, shows Banana's errors while you write, warns you
before a function gets too long, and fixes most mistakes in one key. It
works in **Neovim**, **VS Code** and **Zed**, and all three behave the same.
Unofficial; covers the Epitech C Coding Style v7.1.

```c
int parse_args(int ac, char **av, options_t *options)    16/20 lines · 3/4 args
{
    ...
            if (av[i][j] == 'l') {                       depth 2
                ...
            } else if (av[i][j] == 'R') {                depth 3 ✗ C-C1
```

## Start here

Pick your editor. Each guide is one page: install, what you get, the keys
you'll use.

| Editor | Install | Guide |
|---|---|---|
| **Neovim** | [epitech-toolkit](https://github.com/cempack/epitech-toolkit) sets it all up, or [add the plugin](#install-neovim) to LazyVim | [Neovim guide](docs/neovim.md) |
| **VS Code** (and VSCodium, Cursor, Windsurf) | `curl -fsSL https://raw.githubusercontent.com/cempack/epitech.nvim/main/vscode/install.sh \| bash` | [VS Code guide](docs/vscode.md) |
| **Zed** | `curl -fsSL https://raw.githubusercontent.com/cempack/epitech.nvim/main/zed/install.sh \| bash` | [Zed guide](docs/zed.md) |

[docs/parity.md](docs/parity.md) lists every feature and how each editor
offers it.

Every editor needs two programs: `epiclang` (to run Banana) and
`clang-format` 21 or newer (to format).
[epitech-toolkit](https://github.com/cempack/epitech-toolkit) installs both,
and `epitech doctor` tells you what's missing.

## What it does

- **Formats on save**, including what clang-format alone gets wrong
  (preprocessor nesting, the blank line after declarations, wrapped lines).
- **Shows Banana's errors** as you save, with the rule explained on hover.
- **Meters** after each function (`13/20 lines · 2/4 args`) and on nested
  code (`depth 3 ✗ C-C1`), so you fix things before Banana complains.
- **Hints for what graders check** and Banana can't: magic numbers,
  functions that should be `static`, pointers that could be `const`, names.
- **One-key fixes**: add `void`, split a line, move declarations to the
  top, turn an `if` chain into a `switch`, extract a function, make a macro.
- **Project chores in a command**: a new project or bootstrap that passes
  Banana from the first commit, new files with their header, Makefile
  updates, your libmy functions copied in, tests and coverage, and a check
  of the whole project before you push.

---

The rest of this page is the **full Neovim reference**. VS Code and Zed have
their own sections [below](#vs-code).

## Install (Neovim)

With [LazyVim](https://www.lazyvim.org/) (or lazy.nvim with
[conform.nvim](https://github.com/stevearc/conform.nvim)):

```lua
return {
  { import = "lazyvim.plugins.extras.lang.clangd" },
  {
    "cempack/epitech.nvim",
    lazy = false,
    init = function()
      vim.filetype.add({ extension = { h = "c" } })
    end,
    config = function()
      require("epitech").setup()
    end,
  },
  {
    "stevearc/conform.nvim",
    dependencies = { "epitech.nvim" },
    opts = function(_, opts)
      opts.formatters_by_ft = opts.formatters_by_ft or {}
      opts.formatters_by_ft.c = { "epitech_vim" }
      opts.formatters_by_ft.make = { "bake" }
      opts.formatters = opts.formatters or {}
      opts.formatters.epitech_vim = require("epitech").formatter()
    end,
  },
}
```

On Arch and Ubuntu, [epitech-toolkit](https://github.com/cempack/epitech-toolkit)
installs all of this, the requirements, and keeps the plugin updated.

| Needs | For |
|---|---|
| Neovim 0.11.2+, `clang-format` 21+, `~/.vim/epitech.vim` ([vim-epitech](https://github.com/Epitech/vim-epitech)) | formatting |
| `epiclang` | Banana diagnostics, the project check, the push guard |
| git | the "could be static" hint, header sync, the check, the hook |
| `mbake` | Makefile formatting (the `bake` line) |
| optional: clangd, Trouble, blink.cmp or LuaSnip, gcovr | call sites for one fix, nicer lists, snippets, coverage |

Anything missing just turns its feature off; nothing errors.

## Start a project

**`:EpitechNew my_ls`** sets up a project that passes Banana from the first
commit. It first asks which libraries to link (CSFML graphics, audio,
network, ncurses, math), then writes:

```
Makefile              CC = epiclang, SRC/TEST_SRC lists, all clean fclean re unit_tests tests_run debug, LDLIBS
include/my_ls.h       guard, PROGRAM_NAME, EXIT_ERROR 84
src/main.c            int main(void)
src/print_error.c     print_error(path) → "my_ls: path: No such file or directory", returns 84
lib/my/               only the libmy functions the project uses (my_strlen here), with its Makefile
tests/test_my_ls.c    a Criterion test
.gitignore            build products, vgcore, *.gcda…
```

Sources include headers by name (`#include "my_ls.h"`, `#include "my.h"`):
the Makefile's `CPPFLAGS = -I./include` finds them, and the plugin tells
clangd the same directories, so the editor resolves them too.

`make` builds without debug information, as the moulinette does;
`make debug` rebuilds everything with `-g3` for gdb and valgrind.

`:EpitechNew libmy.a` makes a library instead (`ar rc`, tests linked
against it).

Files already in the folder (a `.gitignore`, a first `main.c`) are kept.
With a Makefile there it does nothing, unless you run `:EpitechNew!`, which
rewrites every project file.

**`:EpitechBootstrap`** (`<leader>cb`) sets up the subject's bootstrap from
anywhere in the project, even from inside `bootstrap/`, and opens its
`main.c`. It's scratch work nobody grades, so it gets a program and nothing
else, in the project's layout so a finished function moves across as is:

```
bootstrap/Makefile              CC, CPPFLAGS, CFLAGS = -g3, an empty LDLIBS, all clean fclean re
bootstrap/include/bootstrap.h   guard
bootstrap/src/main.c            int main(void)
bootstrap/.gitignore            *.o, vgcore.*, the bootstrap binary
```

Files already in `bootstrap/` are kept; once it has a Makefile,
`:EpitechBootstrap!` rewrites the four files. [epi](https://github.com/cempack/epi)
writes the same skeleton when it clones a project with a bootstrap.

**`<leader>cN`** asks for a path and a description and creates the file
with its Epitech header (a `.h` gets its guard), adds it to the Makefile's
`SRC` (or `TEST_SRC` under `tests/`) and opens it.

**libmy, on demand.** The plugin carries your Pool's libmy: 48 functions
(days 03 to 10, plus `my_nbrlen`, `my_abs`, `my_getnbr_base` and
`my_putnbr_base`), one per file, written to pass Banana and checked under
AddressSanitizer. Call `my_strdup(src)`, hit `<leader>ca` → **Add my_strdup
to lib/my**: it copies `my_strdup.c` and what it calls (`my_strcpy`,
`my_strlen`) into `lib/my`, adds them to `lib/my/Makefile` and `my.h`, and
includes `my.h`. A function needing a type (`my_params_to_array`) brings its
header (`info_param.h`) along. `:EpitechLib` picks from the list,
`:EpitechLib my_getnbr my_revstr` adds several.

## Write

**Format on save** (`<leader>cf`): clang-format with the Epitech profile,
then what clang-format can't do: preprocessor nesting (C-G3), the single
blank line after declarations (C-L6), spacing in `#define`s, and wrapped
lines indented the way Banana counts them, one level per parenthesis still
open:

```c
        if (parse_options(argc, &parsed_arguments, argv, options) == -1
            || parse_file_arguments(argc, &parsed_arguments, argv,
                file_arguments) == -1) {
```

**Banana, live.** Open or save a file and `epiclang` runs in the
background: its reports show up as diagnostics (`[Banana] C-L1`), errors for
Major and Fatal (`FATAL:` in front, since a Fatal means no grade). Only the
file's own problems, not its headers'.

**`<leader>cE`** explains the rule under the cursor: severity, who checks it
(🍌 Banana, 👤 a grader), a bad and a good example, and what measuring
`epiclang` showed (blank lines count toward C-F4's 20). `:EpitechRules` lists
all 42.

**Meters** keep you under the limits before Banana complains:

- after each signature, `13/20 lines · 2/4 args`, turning yellow at 17
  lines and red past 20 or past 4 parameters (`...` counts, as for Banana);
- `depth 2`, `depth 3 ✗ C-C1` on nested control statements (`else if`,
  `switch` and `do while` count as Banana counts them), `4 branches ✗ C-C1`
  on long `if` chains;
- the winbar: `src/parser.c   functions 8/10 · non-static 5/5` (C-O3).

**Hints** for the rules a grader checks and Banana can't, shown as faint
hints and dropped when Banana says the same:

| Hint | Example |
|---|---|
| magic number (C-G9) | `char buf[4096]` → `C-G9 name this number?`, action **Extract into a macro** (`#define` lands in your header) |
| could be static (C-A4) | a function no other file uses → **Add static** |
| const pointer (C-A1) | `C-A1 str is never modified → char const *str`, action **Make str const** |
| precise type (C-A2) | `int len = my_strlen(s)` → `size_t?` |
| naming (C-F2, C-O4, C-V1) | `int vowels(char *s)` → `no verb → get_vowels?`; `utils.c`; typedef without `_t` |

Obvious numbers stay quiet (`ac != 2`, `nb % 10`, `write(2, …)`, `return 84`).
`:EpitechHints off` hides them all.

**Makefiles** get checked too: header, 80 columns (tabs counted), trailing
spaces, `\r`, blank lines, with fixes to add the header or split a long
`SRC` line.

**clangd's includes, fixed.** Accepting `malloc` from clangd's completion
used to add `<malloc.h>`, `size_t` `<__stddef_size_t.h>`, `printf` a
`<bits/…>` header. The plugin rewrites those to the public header
(`<stdlib.h>`, `<stddef.h>`, `<stdio.h>`), CSFML's to `<CSFML/Graphics.h>`
(`<SFML/Graphics.h>` with CSFML 2),
Criterion's to `<criterion/criterion.h>`, and drops the ones it can't
place. That covers completion, the "Include … for symbol" quick fix and
the "#include …" fix on clangd's missing-include warning.

**No "not used directly" in your headers.** clangd warns that
`#include "assets.h"` in `myhunter.h` isn't used there, but a project
header gathers includes for the files that include it. The plugin drops
that warning (and its "remove #include" fix) in headers, and in a `.c` on
an include of a project header; an unused `<stdio.h>` in a `.c` still shows.

**clangd finds `include/`.** Without a `compile_commands.json`, clangd
doesn't know the Makefile's `-I` flags, and `#include "my.h"` shows as an
error. The plugin passes clangd the `-I` directories written in the root
Makefile for each file it opens (in memory, nothing is written to the
project), and again when the Makefile is saved. Includes the plugin adds
(macros, moved types, libmy) use the bare name only when the Makefile has
that `-I`, otherwise a path from the file (`../include/my.h`).

**Snippets** in the style: `main`, `fn`, `sfn`, `tdef`, `tenum`, `sw`,
`fori`, `ife`, `mal` ([setup below](#snippets)).

## Fix

`<leader>ca` on a violation shows the fixes next to clangd's. A fix only
appears when it keeps what the program does; when it can't, a hint says
why.

| Fix | Before → after |
|---|---|
| **Add void** (C-F6) | `int print_help()` → `int print_help(void)`; `:EpitechFixAll C-F6` for the whole project |
| **Move declarations to the top** (C-L5) | `int x = f();` mid-function → `int x;` at the top, `x = f();` where it was |
| **One statement per line** (C-L1) | `str[i++] = c;` → `str[i] = c;` `i++;` · `a = b = 0;` → two lines · `if ((fd = open(…)) == -1)` → assignment first · `a && f();` → `if (a) { f(); }` |
| **Convert to switch** (C-C1) | a 4-branch `if (c == 'l') … else if (c == 'a')` chain → `switch (c)` |
| **Pass by pointer** (C-F7) | `int area(rect_t r)` → `int area(rect_t const *r)`, `r.w` → `r->w`, every call gets `&` |
| **Move to include/x.h** (C-H1) | a `typedef`, `#define` or prototype in a `.c` → into the header, inside its guard |
| **Extract into a macro** (C-G9) | `4096` → `BUFFER_SIZE`, defined in your header |
| **Add static** (C-A4) | `void helper(void)` → `static void helper(void)`, header prototype removed |
| **Make const** (C-A1) | `char *str` → `char const *str`, prototypes too |

Fixes that make a line too long come out wrapped like the formatter would.

## Restructure

**Function too long? Extract it.** Select statements, `<leader>ca` →
**Extract to a function…** (or `:'<,'>EpitechExtract count_spaces`): they
move into a `static` function above, with a call in their place. Variables
are handled so nothing changes: moved in when only they use it, passed by
pointer when the extracted code changes them, by value otherwise. clangd's
extract only works on C++.

```c
int count_text(char const *str)          static void count_spaces(char const *str, int *count)
{                                        {
    int count = 0;                           int i = 0;
    int i = 0;                       →
                                             while (str[i] != '\0') {
    while (str[i] != '\0') {                     *count += str[i] == ' ';
        count += str[i] == ' ';                  i++;
        i++;                                 }
    }                                    }
    return count;
}                                        int count_text(char const *str)
                                         {
                                             int count = 0;

                                             count_spaces(str, &count);
                                             return count;
                                         }
```

**File too big? Split it.** Select whole functions,
`:'<,'>EpitechMoveTo src/print_long.c`: they move with the static helpers
only they use, the new file gets its header and includes, `SRC` and the
project header follow.

**Header out of date?** `:EpitechSyncHeader` rewrites the project header's
prototypes from your `.c` files: `1 added · 1 changed · 0 removed`. No
markers in your header; a prototype you wrote by hand is never deleted.

## Build and test

**`<leader>cM`** (`:EpitechMake [target]`) runs make and puts every compiler
error, warning, Banana report and linker error in the quickfix list (Trouble
when installed), at the right file even from `make -C lib/my`.

**`<leader>cT`** (`:EpitechTest`) builds `unit_tests`, runs it, and lists each
failed Criterion assert at its line:

```
Tests: 12 passed · 1 failed · 84% of lines covered
tests/test_parse.c|14| parse::empty_string: The expression parse("") == NULL is false.
```

With gcovr installed, every line of your code gets a sign: green when the
tests ran it, red when they didn't. `:EpitechCoverage off` hides them. The
build is cleaned up afterwards (`make fclean`), as `tests_run` does.

## Deliver

**`<leader>cB`** (`:EpitechCheck`) checks the whole project: Banana on every
tracked file, the hints, the Makefile, and the repository rules (tracked
`.o`, `vgcore.*`, `*.gcda`, `*~`… for C-O1, `.cpp` files, file names that
aren't snake_case). A library no Makefile builds, like the `libshell.a` a
subject hands out and asks you to push, isn't reported, and `untrack` leaves
it. Sorted by severity:
`Epitech check: 0 fatal · 3 major · 5 minor · 2 info · 4 hints`.
`:EpitechCheck untrack` removes the build products from git and adds them to
`.gitignore`. Headless, for CI:
`nvim --clean --headless -l …/epitech.nvim/scripts/check.lua --ci .`

**`:EpitechHooks`** adds a pre-push hook: `git push` stops while a Major is
left (`git push --no-verify` to force it). It chains with an existing hook,
and `:EpitechHooks remove` takes it out.

**`:EpitechLazygit`** adds `B` (Banana check) to lazygit's files panel.

**`:EpitechIgnore [file|project]`** silences the warnings for a file you
didn't write (formatting and fixes still work); `:EpitechUnignore` brings
them back.

Nothing the plugin remembers goes in your repository (C-O1): it lives in
`~/.local/share/nvim/epitech.nvim/`.

**Several projects in one repository.** The project is the nearest
directory with a Makefile (`mysudo/bootstrap/`), not the git repository
around it: new files, `SRC` lines, the header, libmy and clangd's `-I` all
go to the project you're editing, and `<leader>cN` names it in its prompt.
A new file goes to the project its path lands in (`bootstrap/src/x.c`
typed from the repository's root is bootstrap's), and from a buffer that
isn't a file (the file tree, a terminal) `<leader>cN` asks which project.
A `lib/my`, a directory the Makefile above builds (`$(MAKE) -C lib/my`) or
one building a `lib*.a` stays part of its parent project.

## Commands and keys

| Key | Command | |
|---|---|---|
| `<leader>cf` | | format (conform) |
| `<leader>ca` | | fixes, next to clangd's |
| `<leader>cE` | `:EpitechExplain [code]` | explain a rule |
| `<leader>cN` | `:EpitechNewFile [path]` | new source file |
| `<leader>cM` | `:EpitechMake [target]` | make → quickfix |
| `<leader>cT` | `:EpitechTest` | unit tests → quickfix, coverage |
| `<leader>cB` | `:EpitechCheck [untrack]` | check the project |
| `<leader>cH` | `:EpitechHeader` | Epitech header (40 filetypes) |
| `<leader>cG` | `:EpitechGuard` | include guard |
| | `:EpitechNew[!] [name]` | new project |
| `<leader>cb` | `:EpitechBootstrap[!]` | set up `bootstrap/` |
| | `:EpitechLib [name…]` | add libmy functions |
| | `:'<,'>EpitechExtract [name]` | extract a function |
| | `:'<,'>EpitechMoveTo <path>` | move functions to a file |
| | `:EpitechSyncHeader` | sync the header's prototypes |
| | `:EpitechFixAll C-F6` | `(void)` everywhere |
| | `:EpitechRules` | the 42 rules |
| | `:EpitechHints [on\|off]` | hints |
| | `:EpitechCoverage [on\|off]` | coverage signs |
| | `:EpitechIgnore` / `:EpitechUnignore [file\|project]` | silence warnings |
| | `:EpitechHooks [remove]` | pre-push hook |
| | `:EpitechLazygit [remove]` | lazygit key |

Keys are only mapped when free (LazyVim's `<leader>cm` stays Mason) and can
be changed or disabled in `setup()`.

## Configuration

`setup()` alone is enough. Everything below is the default:

```lua
require("epitech").setup({
  header = { keymap = "<leader>cH" },
  guard = { keymap = "<leader>cG" },
  diagnostics = {
    enabled = true,
    cmd = "epiclang",
    args = { "-x", "c", "-fsyntax-only" }, -- include flags are added per project
    events = { "BufWritePost", "BufReadPost" },
  },
  explain = { keymap = "<leader>cE" },
  budget = {
    functions = true, -- "13/20 lines · 2/4 args"
    file = "winbar", -- "winbar", "lualine" (use require("epitech").file_budget()) or false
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
    naming = { enabled = true, verbs = nil, vague_files = nil }, -- nil: built-in lists
  },
  makefile = { enabled = true, tab_width = 8 },
  fixes = { enabled = true },
  clangd = { fix_includes = true, include_dirs = true, quiet_unused_includes = true },
  check = { keymap = "<leader>cB", fail_on = { "fatal", "major" } },
  make = { keymap = "<leader>cM" },
  tests = { keymap = "<leader>cT", coverage = true, fclean = true },
  scaffold = {
    keymap = "<leader>cN",
    bootstrap_keymap = "<leader>cb",
    cc = "epiclang",
    cflags = "",          -- a CFLAGS line for every build
    debug_cflags = "-g3", -- what `make debug` adds ("" for no debug rule)
    error_file = true,
  },
})
```

A `keymap` set to `false` maps nothing; `feature = false` turns off anything
with an `enabled` key; lists replace the default. A misspelled option gets a
warning, a wrong type an error naming it.

Highlight groups (override them in your colorscheme): `EpitechBudgetOk`,
`EpitechBudgetNear`, `EpitechBudgetOver`, `EpitechWinbar`,
`EpitechCoverageHit`, `EpitechCoverageMissed`.

### Snippets

With blink.cmp (LazyVim's default), keeping its default search path:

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

With LuaSnip:
`require("luasnip.loaders.from_vscode").lazy_load({ paths = { require("epitech").snippets_dir() } })`.

### Lua API

`require("epitech")`: `format_buffer(buf)`, `insert_header()`,
`insert_guard()`, `snippets_dir()`, `file_budget()`.
`require("epitech.rules").by_code["C-L1"]` for a rule,
`require("epitech.ts").functions(buf)` for a buffer's functions.

## VS Code

[`vscode/`](vscode/) is an extension for VS Code, VSCodium and Code - OSS
that works without Neovim: the same formatter, Banana's reports with the
rule on hover, the hints, the fixes behind the light bulb (`(void)`,
declarations, one statement per line, switch, const, static, macros,
Makefiles), the refactorings (sync the header's prototypes, move to the
header, pass a struct by pointer, extract to a function, move functions to
another file, add libmy functions), the meters, Criterion tests in the
Testing view with coverage, `make` tasks, new projects and files, a sidebar
with the whole-project check, and a getting-started walkthrough. Its README
lists the commands and settings; [docs/vscode.md](docs/vscode.md) is the
one-page guide.

Install it with one line (it finds VS Code, VSCodium, Cursor and Windsurf,
and offers clang-format 21 when yours is older), then it updates itself:

```sh
curl -fsSL https://raw.githubusercontent.com/cempack/epitech.nvim/main/vscode/install.sh | bash
```

[epitech-toolkit](https://github.com/cempack/epitech-toolkit) installs and
updates it too. Every push to `main` that changes it publishes a new
release.

## Zed

[`zed/`](zed/) is the Zed extension. It runs the Epitech language server
([`vscode/server/`](vscode/server/), the extension's code spoken over LSP)
on Zed's own Node, so Zed gets the same Banana reports with the rule on
hover, hints, fixes (code actions, `ctrl-.`), formatter, the function and
depth meters as inlay hints, the snippets, and source actions to add a
header or guard, set up `bootstrap/`, create a project, add a file to the
Makefile, check the project or silence warnings. The refactorings are code
actions too: sync the header's prototypes, move to the header, pass a struct
by pointer, extract to a function, move functions to another file, copy a
libmy function you call. LSP can't ask for a name, so a new macro or
function gets a suggested one (rename it with clangd).

Zed extensions can't add commands, so the tools (new project, bootstrap,
new file, header, libmy, sync header, check, make) are Zed tasks:
`ctrl-shift-p` → `epitech` → Enter lists them (the installer aliases
`epitech` to `task: spawn`), and `alt-e` shortcuts run them directly
(`alt-e p` new project, `alt-e c` check, `alt-e m` make, `alt-e e` the list;
[docs/zed.md](docs/zed.md) has them all).

```sh
curl -fsSL https://raw.githubusercontent.com/cempack/epitech.nvim/main/zed/install.sh | bash
```

The script installs the extension, sets C's formatter, inlay hints and
`.h` files to C in Zed's settings (keeping anything you set; it asks before
rewriting a settings file with comments, a `.bak` is kept), and offers
clang-format 21. The language server downloads itself from the latest
release on first use and updates with it. Settings go under
`"lsp": { "epitech": { "settings": { … } } }`, named like the VS Code
extension's without the `epitech.` prefix, nested
(`{ "hints": { "magicNumbers": false }, "diagnostics": { "command": "epiclang" } }`).

All three read the same files: `shared/rules.json` (the rules),
`shared/comment_styles.json` (header styles), `shared/naming.json` (the
naming hint's word lists), `epitech.clang-format`,
`snippets/` and `templates/`. The extension's tests run its formatter,
hints, fixes, scaffolding, meters and guards against this plugin's on every
fixture, so the two can't drift apart.

## Development

`test/run` runs the suite, the VS Code extension's included when node and
`vscode/node_modules` are there (`cd vscode && npm ci`). Tests that need the real `epiclang` (the
formatter checked by Banana, and `test/calibrate.lua`, which measures how
Banana counts lines, parameters, depth and indentation) are skipped without
it.
