local plugin = assert(vim.env.EPITECH_NVIM_DIR, "EPITECH_NVIM_DIR is required")
vim.opt.runtimepath:prepend(plugin)
package.path = plugin .. "/lua/?.lua;" .. plugin .. "/lua/?/init.lua;" .. package.path

local function read_file(path)
  return vim.fn.readfile(path)
end
local h = dofile(plugin .. "/test/helpers.lua")
local header = require("epitech.header")
local makefile = require("epitech.makefile")
local makefile_checks = require("epitech.hints.makefile")
local project = require("epitech.project")
require("epitech.config").setup()
local notices = {}
vim.notify = function(message)
  notices[#notices + 1] = message
end

local year = os.date("%Y")
local dir = vim.fn.tempname()
vim.fn.mkdir(dir, "p")
dir = vim.uv.fs_realpath(dir)
vim.fn.chdir(dir)
require("epitech").setup()
-- The library picker: CSFML graphics, then math, then Done.
local picks = { 2, 6, 1 }
local shown = {}
vim.ui.select = function(items, _, on_choice)
  shown[#shown + 1] = items
  local index = table.remove(picks, 1) or 1
  on_choice(items[index], index)
end
vim.cmd("EpitechNew demo")
h.assert_equal(shown[3], { "Done", "[x] CSFML graphics (graphics, window, system)", "[ ] CSFML audio",
  "[ ] CSFML network", "[ ] ncurses", "[x] math (-lm)" }, "picked libraries are checked")

local function read(path)
  return vim.fn.readfile(dir .. "/" .. path)
end
local c_header = function(description)
  return { "/*", "** EPITECH PROJECT, " .. year, "** demo", "** File description:", "** " .. description, "*/" }
end

local function makefile_tail(unit_tests)
  return vim.list_extend(vim.deepcopy(unit_tests), {
    "", "tests_run: unit_tests", "\t./unit_tests; status=$$?; \\", "\t$(MAKE) --no-print-directory fclean; \\",
    "\texit $$status", "", "clean:", "\trm -f $(OBJ)", "\trm -f $(OBJ:.o=.gcno) $(OBJ:.o=.gcda)",
    "\trm -f *.gcno *.gcda", "", "fclean: clean", "\trm -f $(NAME)", "\trm -f unit_tests", "",
    "re: fclean $(NAME)", "", "debug: CFLAGS += -g3", "debug: re", "",
    ".PHONY: all clean fclean re unit_tests tests_run debug",
  })
end
-- The program builds lib/my (for the error file) before linking it.
h.assert_equal(read("Makefile"), {
  "##", "## EPITECH PROJECT, " .. year, "## demo", "## File description:", "## Makefile", "##", "",
  "CC = epiclang", "", "CPPFLAGS = -I./include", "", "LDFLAGS = -L./lib/my", "",
  "LDLIBS = -lmy -lcsfml-graphics -lcsfml-window -lcsfml-system -lm", "", "NAME = demo", "",
  "SRC = src/main.c \\", "\t\tsrc/print_error.c", "", "OBJ = $(SRC:.c=.o)", "", "TEST_SRC = tests/test_demo.c", "",
  "all: $(NAME)", "", "$(NAME): $(OBJ)", "\t$(MAKE) -C lib/my", "\t$(CC) -o $(NAME) $(OBJ) $(LDFLAGS) $(LDLIBS)", "",
  "unit_tests: fclean", "\t$(MAKE) -C lib/my",
  "\t$(CC) -o unit_tests $(filter-out src/main.c, $(SRC)) $(TEST_SRC) \\",
  "\t$(CPPFLAGS) $(CFLAGS) $(LDFLAGS) $(LDLIBS) -lcriterion --coverage", "", "tests_run: unit_tests",
  "\t./unit_tests; status=$$?; \\", "\t$(MAKE) --no-print-directory fclean; \\", "\texit $$status", "", "clean:",
  "\t$(MAKE) -C lib/my clean", "\trm -f $(OBJ)", "\trm -f $(OBJ:.o=.gcno) $(OBJ:.o=.gcda)", "\trm -f *.gcno *.gcda",
  "", "fclean: clean", "\t$(MAKE) -C lib/my fclean", "\trm -f $(NAME)", "\trm -f unit_tests", "",
  "re: fclean $(NAME)", "", "debug: CFLAGS += -g3", "debug: re", "",
  ".PHONY: all clean fclean re unit_tests tests_run debug",
}, "Makefile with libmy and the picked libraries")
-- Without the error file: no lib/my either.
require("epitech.config").setup({ scaffold = { error_file = false } })
local plain = require("epitech.scaffold").templates("demo", { "-lm" })
h.assert_equal(vim.list_slice(plain.Makefile, 8, 26), {
  "CC = epiclang", "", "CPPFLAGS = -I./include", "", "LDLIBS = -lm", "", "NAME = demo", "", "SRC = src/main.c", "",
  "OBJ = $(SRC:.c=.o)", "", "TEST_SRC = tests/test_demo.c", "", "all: $(NAME)", "", "$(NAME): $(OBJ)",
  "\t$(CC) -o $(NAME) $(OBJ) $(LDLIBS)", "",
}, "Makefile without libmy")
h.assert_equal(vim.list_slice(plain.Makefile, 27, #plain.Makefile), makefile_tail({
  "unit_tests: fclean", "\t$(CC) -o unit_tests $(filter-out src/main.c, $(SRC)) $(TEST_SRC) \\",
  "\t$(CPPFLAGS) $(CFLAGS) $(LDLIBS) -lcriterion --coverage",
}), "Makefile without libmy: the rules")
h.assert_equal(plain["src/print_error.c"] == nil and plain["lib/my/Makefile"] == nil, true, "no error file, no lib")
h.assert_equal(vim.list_slice(plain["include/demo.h"], 7, 11), { "", "#ifndef DEMO_H_", "    #define DEMO_H_", "",
  "#endif" }, "an empty project header")
require("epitech.config").setup()
h.assert_equal(require("epitech.scaffold").library_flags({ [2] = true, [3] = true }),
  { "-lcsfml-audio", "-lcsfml-system", "-lcsfml-network" }, "csfml-system once")
local every = require("epitech.scaffold").makefile("demo", { "src/main.c" }, { "tests/test_demo.c" },
  require("epitech.scaffold").library_flags({ true, true, true, true, true }))
h.assert_equal(vim.list_slice(every, 12, 19), { "LDLIBS = -lcsfml-graphics \\", "\t\t-lcsfml-window \\",
  "\t\t-lcsfml-system \\", "\t\t-lcsfml-audio \\", "\t\t-lcsfml-network \\", "\t\t-lncurses \\", "\t\t-lm", "" },
  "every library: one per line")
h.assert_equal(makefile_checks.run(table.concat(every, "\n") .. "\n", "Makefile", {}), {}, "still under 80 columns")
-- A library (libmy.a) is built with ar and its tests link against it; cc
-- and cflags come from the options.
require("epitech.config").setup({ scaffold = { cc = "gcc", cflags = "-Wall -Wextra" } })
local library = require("epitech.scaffold").makefile("libmy.a", { "src/my.c", "src/my_putstr.c" }, { "tests/test_my.c" })
h.assert_equal(vim.list_slice(library, 8, #library), vim.list_extend({
  "CC = gcc", "", "CPPFLAGS = -I./include", "", "CFLAGS = -Wall -Wextra", "", "NAME = libmy.a", "",
  "SRC = src/my.c \\", "\t\tsrc/my_putstr.c", "", "OBJ = $(SRC:.c=.o)", "", "TEST_SRC = tests/test_my.c", "",
  "all: $(NAME)", "", "$(NAME): $(OBJ)", "\tar rc $(NAME) $(OBJ)", "",
}, makefile_tail({
  "unit_tests: CFLAGS += --coverage", "unit_tests: fclean $(NAME)",
  "\t$(CC) -o unit_tests $(TEST_SRC) $(CPPFLAGS) -L. -lmy -lcriterion \\", "\t$(LDLIBS) --coverage",
})), "library Makefile")
h.assert_equal(vim.tbl_keys(require("epitech.scaffold").templates("libmy.a")), vim.tbl_keys({
  Makefile = 1, ["include/my.h"] = 1, ["src/my.c"] = 1, ["tests/test_my.c"] = 1, [".gitignore"] = 1,
}), "library files")
require("epitech.config").setup()
h.assert_equal(read("include/demo.h"), vim.list_extend(c_header("Declarations for demo"), {
  "", "#ifndef DEMO_H_", "    #define DEMO_H_", '    #define PROGRAM_NAME "demo"', "    #define EXIT_ERROR 84", "",
  "int print_error(char const *subject);", "int print_error_message(char const *message);", "", "#endif",
}), "project header")
h.assert_equal(vim.list_slice(read("src/print_error.c"), 7, 13), { "", "#include <errno.h>", "#include <unistd.h>",
  '#include "my.h"', '#include "demo.h"', "", "static char const *get_error_message(int error)",
}, "the error file")
h.assert_equal(vim.fn.readdir(dir .. "/lib/my"), { "Makefile", "my_strlen.c" }, "only the libmy it uses")
h.assert_equal(vim.list_slice(read("include/my.h"), 8, 12), { "#ifndef MY_H_", "    #define MY_H_", "",
  "int my_strlen(char const *str);", "" }, "my.h")
h.assert_equal(read("src/main.c"), vim.list_extend(c_header("Entry point"), {
  "", '#include "demo.h"', "", "int main(void)", "{", "    return 0;", "}",
}), "main.c")
h.assert_equal(read("tests/test_demo.c"), vim.list_extend(c_header("Unit tests"), {
  "", "#include <criterion/criterion.h>", '#include "demo.h"', "", "Test(demo, placeholder)", "{",
  "    cr_assert_eq(1, 1);", "}",
}), "Criterion skeleton")
h.assert_equal(read(".gitignore"), { "*.o", "*.a", "*.so", "*.gcda", "*.gcno", "vgcore.*", "*~", "\\#*#", "demo",
  "unit_tests" }, ".gitignore")

-- The Makefile passes the Makefile checks; every C file has its header and
-- comes out of the formatter unchanged.
h.assert_equal(makefile_checks.run(table.concat(read("Makefile"), "\n") .. "\n", "Makefile", {}), {},
  "Makefile passes §9.10")
for _, path in ipairs({ "include/demo.h", "src/main.c", "src/print_error.c", "tests/test_demo.c", "include/my.h",
  "lib/my/my_strlen.c" }) do
  local lines = read(path)
  assert(header.existing_header(lines) == 1, path .. " header")
  local buf = h.buffer(dir .. "/" .. path, lines)
  require("epitech").format_buffer(buf)
  h.assert_equal(vim.api.nvim_buf_get_lines(buf, 0, -1, false), lines, path .. " formatter keeps it")
  h.assert_equal(require("epitech.hints").collect(table.concat(lines, "\n") .. "\n", dir .. "/" .. path, { root = dir }),
    {}, path .. " has no hints")
end
h.assert_equal(makefile_checks.run(table.concat(read("lib/my/Makefile"), "\n") .. "\n", "Makefile", {}), {},
  "lib/my/Makefile passes §9.10")

-- With a C compiler: the project builds with warnings as errors, and
-- print_error prints `demo: subject: message` and returns 84.
local cc = vim.fn.executable("cc") == 1 and "cc" or vim.fn.executable("gcc") == 1 and "gcc" or nil
if cc then
  local copy = vim.fn.tempname()
  vim.system({ "cp", "-r", dir, copy }):wait()
  vim.fn.writefile(vim.list_extend(c_header("Entry point"), { "", "#include <errno.h>",
    '#include "demo.h"', "", "int main(void)", "{", "    errno = ENOENT;",
    '    print_error_message("usage");', '    return print_error("file");', "}" }), copy .. "/src/main.c")
  local built = vim.system({ "make", "-C", copy, "CC=" .. cc, "CFLAGS=-Wall -Wextra -Werror", "LDLIBS=-lmy" },
    { text = true }):wait()
  assert(built.code == 0, built.stdout .. built.stderr)
  local ran = vim.system({ copy .. "/demo" }, { text = true }):wait()
  h.assert_equal({ ran.code, ran.stderr, ran.stdout }, { 84, "demo: usage\ndemo: file: No such file or directory\n",
    "" }, "print_error")
  -- Debug information only from make debug (no CFLAGS on the command line:
  -- it would override the rule's own).
  if vim.fn.executable("readelf") == 1 then
    local function has_debug()
      local sections = vim.system({ "readelf", "-S", copy .. "/demo" }, { text = true }):wait().stdout or ""
      return sections:find(".debug_info", 1, true) ~= nil
    end
    vim.system({ "make", "-C", copy, "re", "CC=" .. cc, "LDLIBS=-lmy" }):wait()
    h.assert_equal(has_debug(), false, "plain make: no debug information")
    vim.system({ "make", "-C", copy, "debug", "CC=" .. cc, "LDLIBS=-lmy" }):wait()
    h.assert_equal(has_debug(), true, "make debug: debug information")
  end
  vim.fn.delete(copy, "rf")
else
  print("Skipping the project build test: no C compiler")
end
h.assert_equal(project.state(dir).header, "include/demo.h", "project header remembered")

-- A program named my shares include/my.h with its libmy: one header with
-- both. A name starting with a digit gets a valid Criterion suite name.
local my = require("epitech.scaffold").templates("my")
h.assert_equal(vim.list_slice(my["include/my.h"], 7), { "", "#ifndef MY_H_", "    #define MY_H_",
  '    #define PROGRAM_NAME "my"', "    #define EXIT_ERROR 84", "", "int print_error(char const *subject);",
  "int print_error_message(char const *message);", "int my_strlen(char const *str);", "", "#endif" },
  "my.h keeps libmy's prototypes")
h.assert_equal(require("epitech.scaffold").templates("42sh")["tests/test_42sh.c"][11], "Test(test_42sh, placeholder)",
  "suite name of 42sh")
if cc then
  local my_dir = vim.fn.tempname()
  for path, lines in pairs(my) do
    vim.fn.mkdir(vim.fs.dirname(my_dir .. "/" .. path), "p")
    vim.fn.writefile(lines, my_dir .. "/" .. path)
  end
  local built = vim.system({ "make", "-C", my_dir, "CC=" .. cc, "CFLAGS=-Wall -Wextra -Werror" }, { text = true }):wait()
  assert(built.code == 0, "a program named my builds: " .. built.stdout .. built.stderr)
  vim.fn.delete(my_dir, "rf")
end

-- debug_cflags = "": no debug rule.
require("epitech.config").setup({ scaffold = { debug_cflags = "" } })
local no_debug = require("epitech.scaffold").makefile("demo", { "src/main.c" }, { "tests/test_demo.c" })
h.assert_equal(no_debug[#no_debug], ".PHONY: all clean fclean re unit_tests tests_run", "no debug rule")
h.assert_equal(vim.tbl_contains(no_debug, "debug: re"), false, "no debug: re")
require("epitech.config").setup()

-- A second :EpitechNew refuses; :EpitechNew! overwrites.
vim.fn.writefile({ "NAME = changed" }, dir .. "/Makefile")
vim.cmd("EpitechNew demo")
h.assert_equal(read("Makefile"), { "NAME = changed" }, "refused when a Makefile exists")
vim.cmd("EpitechNew! demo")
h.assert_equal(read("Makefile")[16], "NAME = demo", ":EpitechNew! overwrites")

-- Without a Makefile, files already there are kept.
local existing = vim.fn.tempname()
vim.fn.mkdir(existing .. "/src", "p")
vim.fn.writefile({ "mine" }, existing .. "/.gitignore")
vim.fn.writefile({ "int main(void)", "{", "    return 1;", "}" }, existing .. "/src/main.c")
local made = require("epitech.scaffold").new("kept", existing)
h.assert_equal({ vim.list_contains(made, ".gitignore"), vim.list_contains(made, "Makefile") }, { false, true },
  "existing files not written")
h.assert_equal(vim.fn.readfile(existing .. "/.gitignore"), { "mine" }, ".gitignore kept")
h.assert_equal(vim.fn.readfile(existing .. "/src/main.c")[3], "    return 1;", "main.c kept")
assert(notices[#notices]:find("(kept the existing .gitignore, src/main.c)", 1, true), notices[#notices])
vim.fn.delete(existing, "rf")

-- :EpitechNewFile: header, SRC line, opened. A header gets a guard.
vim.system({ "git", "init", "-q" }, { cwd = dir }):wait()
vim.ui.input = function(_, on_confirm)
  on_confirm("Argument parsing")
end
vim.cmd("EpitechNewFile src/parse_args.c")
h.assert_equal(vim.api.nvim_buf_get_name(0), dir .. "/src/parse_args.c", "new file opened")
h.assert_equal(read("src/parse_args.c"), c_header("Argument parsing"), "new file header")
h.assert_equal(vim.list_slice(read("Makefile"), 18, 20), { "SRC = src/main.c \\", "\t\tsrc/print_error.c \\",
  "\t\tsrc/parse_args.c" },
  "added to the SRC list")
vim.cmd("EpitechNewFile include/parse_args.h")
h.assert_equal(read("include/parse_args.h"), vim.list_extend(c_header("Argument parsing"), {
  "", "#ifndef PARSE_ARGS_H_", "    #define PARSE_ARGS_H_", "", "#endif",
}), "new header with a guard")
vim.cmd("EpitechNewFile tests/test_parse_args.c")
h.assert_equal(vim.list_slice(read("Makefile"), 24, 25), { "TEST_SRC = tests/test_demo.c \\",
  "\t\ttests/test_parse_args.c" }, "tests go to TEST_SRC")
h.assert_equal(#vim.tbl_filter(function(line)
  return line:find("parse_args.h", 1, true) ~= nil
end, read("Makefile")), 0, "a header isn't added to the Makefile")

-- <leader>cN asks for the path in a small window.
h.assert_equal(vim.fn.maparg("<leader>cN", "n", false, true).desc, "Epitech New File", "<leader>cN")
local prompts = {}
vim.ui.input = function(opts, on_confirm)
  prompts[#prompts + 1] = { opts.prompt, opts.default }
  on_confirm(vim.startswith(opts.prompt, "New file in ") and "src/display.c" or "Display")
end
vim.fn.maparg("<leader>cN", "n", false, true).callback()
h.assert_equal(prompts, { { require("epitech.scaffold").new_file_prompt(require("epitech.project").root(0)) }, { "File description: " } }, "asks for the path, then the description")
h.assert_equal(read("src/display.c"), c_header("Display"), "file created from the typed path")
vim.ui.input = function(_, on_confirm)
  on_confirm("")
end
local before = vim.fn.readfile(dir .. "/Makefile")
vim.cmd("EpitechNewFile")
h.assert_equal(vim.fn.readfile(dir .. "/Makefile"), before, "an empty answer creates nothing")
vim.fn.chdir("/")
vim.fn.delete(dir, "rf")

-- add_source and remove_source on several Makefile layouts.
local function layout(lines)
  local root, cleanup = h.temp_project({ ["Makefile"] = lines })
  return root, cleanup
end
local root, cleanup = layout({ "SRC = src/a.c \\", "\tsrc/b.c \\", "\tsrc/c.c", "", "OBJ = $(SRC:.c=.o)" })
h.assert_equal(makefile.add_source(root, "src/d.c"), true, "add to a continued list")
h.assert_equal(vim.fn.readfile(root .. "/Makefile"), { "SRC = src/a.c \\", "\tsrc/b.c \\", "\tsrc/c.c \\",
  "\tsrc/d.c", "", "OBJ = $(SRC:.c=.o)" }, "one more line of the list, same indentation")
h.assert_equal(makefile.add_source(root, "src/b.c"), true, "already listed")
h.assert_equal(#vim.fn.readfile(root .. "/Makefile"), 6, "not added twice")
h.assert_equal(makefile.remove_source(root, "src/b.c"), true, "remove from a continued list")
h.assert_equal(vim.fn.readfile(root .. "/Makefile"), { "SRC = src/a.c \\", "\tsrc/c.c \\", "\tsrc/d.c", "",
  "OBJ = $(SRC:.c=.o)" }, "word removed")
makefile.remove_source(root, "src/d.c")
makefile.remove_source(root, "src/c.c")
h.assert_equal(vim.fn.readfile(root .. "/Makefile"), { "SRC = src/a.c", "", "OBJ = $(SRC:.c=.o)" },
  "last continuation lines removed")
makefile.add_source(root, "src/e.c")
h.assert_equal(vim.fn.readfile(root .. "/Makefile"), { "SRC = src/a.c \\", "\t\tsrc/e.c", "",
  "OBJ = $(SRC:.c=.o)" }, "a one-file list grows into a continued one")
cleanup()

root, cleanup = layout({ "SRC += src/a.c", "NAME = x" })
makefile.add_source(root, "src/b.c")
h.assert_equal(vim.fn.readfile(root .. "/Makefile"), { "SRC += src/a.c", "SRC += src/b.c", "NAME = x" },
  "SRC += lines get one more")
makefile.remove_source(root, "src/b.c")
h.assert_equal(vim.fn.readfile(root .. "/Makefile"), { "SRC += src/a.c", "NAME = x" }, "SRC += line removed")
h.assert_equal(makefile.remove_source(root, "src/zz.c"), false, "nothing to remove")
cleanup()

root, cleanup = layout({ "SRC = src/a.c", "SRC += src/b.c", "OBJ = $(SRC:.c=.o)" })
makefile.remove_source(root, "src/a.c")
h.assert_equal(vim.fn.readfile(root .. "/Makefile"), { "SRC =", "SRC += src/b.c", "OBJ = $(SRC:.c=.o)" },
  "a sole SRC = file keeps the assignment")
cleanup()

root, cleanup = layout({ "SRC := src/a.c src/b.c", "NAME = x" })
makefile.add_source(root, "src/c.c")
makefile.remove_source(root, "src/a.c")
h.assert_equal(vim.fn.readfile(root .. "/Makefile"), { "SRC := src/b.c \\", "\t\tsrc/c.c", "NAME = x" },
  ":= list on one line")
cleanup()

root, cleanup = layout({ "SRC = $(wildcard src/*.c)" })
notices = {}
h.assert_equal(makefile.add_source(root, "src/c.c"), false, "wildcard")
h.assert_equal(notices, { "SRC uses $(wildcard …) in the Makefile: add `SRC += src/c.c` yourself if it doesn't pick"
  .. " the file up" }, "the user is told")
h.assert_equal(vim.fn.readfile(root .. "/Makefile"), { "SRC = $(wildcard src/*.c)" }, "wildcard Makefile unchanged")
cleanup()

root, cleanup = layout({ "NAME = x" })
notices = {}
h.assert_equal(makefile.add_source(root, "src/c.c"), false, "no SRC")
h.assert_equal(notices, { "No SRC in the Makefile: add `SRC += src/c.c` yourself" }, "the user is told what to add")
cleanup()

-- A repository holding several projects (mysudo/bootstrap): from a buffer
-- that isn't a file (a file tree), it asks which project; a typed path goes
-- to the project it lands in.
root, cleanup = h.temp_project({
  ["bootstrap/Makefile"] = { "NAME = bootstrap", "", "SRC = src/main.c" },
  ["sudo/Makefile"] = { "NAME = sudo", "", "SRC = src/main.c" },
})
local cwd = vim.fn.getcwd()
vim.cmd.cd(root)
vim.cmd.enew()
vim.bo.buftype = "nofile"
local asked
vim.ui.select = function(items, opts, on_choice)
  asked = vim.tbl_map(opts.format_item, items)
  on_choice(items[1])
end
local answers = { "src/exec.c", "Execution" }
vim.ui.input = function(_, on_confirm)
  on_confirm(table.remove(answers, 1))
end
require("epitech.scaffold").new_file()
h.assert_equal(asked, { "bootstrap", "sudo" }, "asks which project")
h.assert_equal(vim.fn.filereadable(root .. "/bootstrap/src/exec.c"), 1, "file in bootstrap")
h.assert_equal(read_file(root .. "/bootstrap/Makefile")[3], "SRC = src/main.c \\", "bootstrap's SRC")
h.assert_equal(read_file(root .. "/bootstrap/src/exec.c")[3], "** bootstrap", "bootstrap's name in the header")
answers = { "../sudo/src/run.c", "Run" }
require("epitech.scaffold").new_file(nil, root .. "/bootstrap")
h.assert_equal(read_file(root .. "/sudo/Makefile")[4], "\t\tsrc/run.c", "a path into sudo goes to sudo's Makefile")
h.assert_equal(#vim.tbl_filter(function(line)
  return line:find("run.c", 1, true) ~= nil
end, read_file(root .. "/bootstrap/Makefile")), 0, "not bootstrap's")
vim.cmd.cd(cwd)
cleanup()

-- :EpitechBootstrap: a light program in <project>/bootstrap/, from the
-- project or from inside bootstrap/, keeping files already there.
root, cleanup = h.temp_project({ ["bootstrap/notes.txt"] = { "mine" } })
vim.cmd.cd(root)
vim.cmd.enew()
notices = {}
vim.cmd("EpitechBootstrap")
local function boot(path)
  return read_file(root .. "/bootstrap/" .. path)
end
local b_header = function(description)
  return { "/*", "** EPITECH PROJECT, " .. year, "** bootstrap", "** File description:", "** " .. description, "*/" }
end
h.assert_equal(notices, { "Created bootstrap/.gitignore, bootstrap/Makefile, bootstrap/include/bootstrap.h, "
  .. "bootstrap/src/main.c" }, "bootstrap files")
h.assert_equal(vim.api.nvim_buf_get_name(0), root .. "/bootstrap/src/main.c", "bootstrap main.c opened")
h.assert_equal(boot("notes.txt"), { "mine" }, "files already there are kept")
h.assert_equal(boot("Makefile"), {
  "##", "## EPITECH PROJECT, " .. year, "## bootstrap", "## File description:", "## Makefile", "##", "",
  "CC = epiclang", "", "CPPFLAGS = -I./include", "", "CFLAGS = -g3", "", "LDLIBS =", "", "NAME = bootstrap", "",
  "SRC = src/main.c", "", "OBJ = $(SRC:.c=.o)", "", "all: $(NAME)", "", "$(NAME): $(OBJ)",
  "\t$(CC) -o $(NAME) $(OBJ) $(LDLIBS)", "", "clean:", "\trm -f $(OBJ)", "", "fclean: clean", "\trm -f $(NAME)", "",
  "re: fclean $(NAME)", "", ".PHONY: all clean fclean re",
}, "bootstrap Makefile: a program, debug information, no tests")
h.assert_equal(boot("include/bootstrap.h"), vim.list_extend(b_header("Declarations for the bootstrap"),
  { "", "#ifndef BOOTSTRAP_H_", "    #define BOOTSTRAP_H_", "", "#endif" }), "bootstrap header")
h.assert_equal(boot("src/main.c"), vim.list_extend(b_header("Entry point"),
  { "", '#include "bootstrap.h"', "", "int main(void)", "{", "    return 0;", "}" }), "bootstrap main.c")
h.assert_equal(boot(".gitignore"), { "*.o", "vgcore.*", "bootstrap" }, "bootstrap ignores its own build")
h.assert_equal(project.root(root .. "/bootstrap/src/main.c"), root .. "/bootstrap", "bootstrap is its own project")
h.assert_equal(project.state(root .. "/bootstrap").header, "include/bootstrap.h", "bootstrap header remembered")
h.assert_equal(makefile_checks.run(table.concat(boot("Makefile"), "\n") .. "\n", "Makefile", {}), {},
  "bootstrap Makefile passes §9.10")
for _, path in ipairs({ "include/bootstrap.h", "src/main.c" }) do
  local lines = boot(path)
  local buf = h.buffer(root .. "/bootstrap/" .. path, lines)
  require("epitech").format_buffer(buf)
  h.assert_equal(vim.api.nvim_buf_get_lines(buf, 0, -1, false), lines, "bootstrap " .. path .. " formatter keeps it")
end
if cc then
  local built = vim.system({ "make", "-C", root .. "/bootstrap", "CC=" .. cc }, { text = true }):wait()
  assert(built.code == 0, built.stdout .. built.stderr)
  h.assert_equal(vim.fn.executable(root .. "/bootstrap/bootstrap"), 1, "bootstrap builds")
  local status = vim.system({ "git", "status", "--porcelain", "--untracked-files=all" }, { cwd = root, text = true })
    :wait().stdout
  h.assert_equal(status:find("%.o\n") == nil and status:find("bootstrap/bootstrap\n", 1, true) == nil, true,
    "build products ignored")
end

-- Again from inside bootstrap/: it's the same bootstrap, already set up.
vim.fn.writefile({ "int main(void) {}" }, root .. "/bootstrap/src/main.c")
vim.cmd.edit({ root .. "/bootstrap/src/main.c", bang = true })
notices = {}
vim.cmd("EpitechBootstrap")
h.assert_equal(notices, { "bootstrap/ is already set up: :EpitechBootstrap! rewrites its files" }, "refused")
h.assert_equal(boot("src/main.c"), { "int main(void) {}" }, "nothing rewritten")
h.assert_equal(vim.fn.isdirectory(root .. "/bootstrap/bootstrap"), 0, "no bootstrap/ inside bootstrap/")
vim.cmd("EpitechBootstrap!")
h.assert_equal(boot("src/main.c")[10], "int main(void)", ":EpitechBootstrap! rewrites")
h.assert_equal(boot("notes.txt"), { "mine" }, "and keeps other files")

-- The options reach it: no CFLAGS line when both are empty.
require("epitech.config").setup({ scaffold = { cc = "gcc", debug_cflags = "" } })
local light = require("epitech.scaffold").bootstrap_makefile()
h.assert_equal({ light[8], light[11], light[12] }, { "CC = gcc", "", "LDLIBS =" }, "bootstrap options")
require("epitech.config").setup()
vim.cmd.cd(cwd)
cleanup()

print("Epitech scaffolding tests passed")
