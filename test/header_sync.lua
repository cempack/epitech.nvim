local plugin = assert(vim.env.EPITECH_NVIM_DIR, "EPITECH_NVIM_DIR is required")
vim.opt.runtimepath:prepend(plugin)
package.path = plugin .. "/lua/?.lua;" .. plugin .. "/lua/?/init.lua;" .. package.path

local h = dofile(plugin .. "/test/helpers.lua")
local config = require("epitech.config")
local project = require("epitech.project")
local sync = require("epitech.header_sync")
config.setup()

local notices = {}
vim.notify = function(message)
  notices[#notices + 1] = message
end

local root, cleanup = h.temp_project({
  ["Makefile"] = { "NAME = demo" },
  ["include/demo.h"] = {
    "#ifndef DEMO_H_", "    #define DEMO_H_", "", "typedef struct x_s {", "    int a;", "} x_t;", "",
    "int old_name(void);", "int parse_args(int ac, char **av);", "", "#endif",
  },
  ["src/parse_args.c"] = {
    "static int is_flag(char const *arg)", "{", "    return arg[0] == '-';", "}", "",
    "int parse_args(int ac, char **av)", "{", "    return ac + is_flag(av[0]);", "}",
  },
  ["src/main.c"] = { "int main(void)", "{", "    return 0;", "}" },
  ["src/io/run.c"] = { "int run(char const *path,", "    int flags)", "{", "    return flags + (path != 0);", "}" },
  ["lib/my/my_putstr.c"] = { "int my_putstr(char const *str)", "{", "    return str != 0;", "}" },
})

-- The first run asks which directories feed the header and remembers it.
local asked = 0
vim.ui.input = function(opts, on_confirm)
  asked = asked + 1
  on_confirm(opts.default)
end
local summary
local function run_at(dir)
  local result
  sync.run(dir, function(value)
    result = value
  end)
  return result
end
local function run()
  summary = nil
  sync.run(root, function(result)
    summary = result
  end)
  return summary
end

h.assert_equal(run(), "1 added · 0 changed · 0 removed", "first run: parse_args adopted, run added")
h.assert_equal(vim.fn.readfile(root .. "/include/demo.h"), {
  "#ifndef DEMO_H_", "    #define DEMO_H_", "", "typedef struct x_s {", "    int a;", "} x_t;", "",
  "int old_name(void);", "int parse_args(int ac, char **av);", "int run(char const *path, int flags);", "", "#endif",
}, "no markers; run added after the last synced prototype; static, main and lib/ left out; old_name, which the"
  .. " sync never wrote, kept")
h.assert_equal(project.state(root).header_dirs, { "src" }, "directories remembered")
h.assert_equal(project.state(root).header_synced, { "parse_args", "run" }, "synced prototypes remembered")
h.assert_equal(notices[#notices], "include/demo.h: 1 added · 0 changed · 0 removed", "the user is told")

-- A second run with no changes changes nothing.
local before = vim.fn.readfile(root .. "/include/demo.h")
h.assert_equal(run(), "0 added · 0 changed · 0 removed", "second run")
h.assert_equal(vim.fn.readfile(root .. "/include/demo.h"), before, "header unchanged")
h.assert_equal(asked, 1, "asked only once")

-- A rename: the synced prototype goes, the new one comes. A prototype the
-- user wrote for a function that doesn't exist yet stays.
vim.fn.writefile({ "int run_file(char const *path,", "    int flags)", "{", "    return flags + (path != 0);", "}" },
  root .. "/src/io/run.c")
h.assert_equal(run(), "1 added · 0 changed · 1 removed", "rename")
h.assert_equal(vim.list_slice(vim.fn.readfile(root .. "/include/demo.h"), 8, 10), {
  "int old_name(void);", "int parse_args(int ac, char **av);", "int run_file(char const *path, int flags);",
}, "old_name kept, run replaced by run_file")
local buf = h.buffer(root .. "/src/parse_args.c", {
  "int parse_args(int ac, char const **av)", "{", "    return ac + (av != 0);", "}",
})
h.assert_equal(run(), "0 added · 1 changed · 0 removed", "changed signature (from the unsaved buffer)")
h.assert_equal(vim.fn.readfile(root .. "/include/demo.h")[9], "int parse_args(int ac, char const **av);",
  "changed where it is")
vim.api.nvim_buf_delete(buf, { force = true })

-- A header open in a buffer is edited there, so undo works.
local header_buf = vim.fn.bufadd(root .. "/include/demo.h")
vim.fn.bufload(header_buf)
vim.fn.writefile({ "int parse_args(int ac, char **av)", "{", "    return ac + (av != 0);", "}", "",
  "int count_args(int ac)", "{", "    return ac;", "}" }, root .. "/src/parse_args.c")
h.assert_equal(run(), "1 added · 1 changed · 0 removed", "new function")
h.assert_equal(vim.api.nvim_buf_get_lines(header_buf, 7, 11, false), {
  "int old_name(void);", "int parse_args(int ac, char **av);", "int run_file(char const *path, int flags);",
  "int count_args(int ac);",
}, "new prototypes after the last synced one")
h.assert_equal(vim.bo[header_buf].modified, true, "the loaded buffer was edited")

-- Long prototypes are wrapped by the formatter.
vim.fn.writefile({
  "int a_function_with_a_long_name(char const *first_argument, char const *second_argument)", "{",
  "    return first_argument == second_argument;", "}",
}, root .. "/src/long.c")
vim.system({ "git", "add", "-A" }, { cwd = root }):wait()
run()
for _, line in ipairs(vim.api.nvim_buf_get_lines(header_buf, 0, -1, false)) do
  assert(#line < 80, "line wrapped: " .. line)
end
h.assert_equal(run(), "0 added · 0 changed · 0 removed", "a wrapped prototype counts as unchanged")

-- A header from an earlier version: the markers and file comments go, the
-- prototypes between them count as synced, a duplicate is removed.
local old = h.buffer("/tmp/epitech_sync_markers.h", {
  "#ifndef OLD_H_", "    #define OLD_H_", "", "int f(void);", "",
  "/* epitech.nvim: prototypes (:EpitechSyncHeader) */", "/* src/f.c */", "int f(void);", "int gone(void);",
  "/* epitech.nvim: end of prototypes */", "", "#endif",
})
local counts, owned = sync.update(old, { { file = "src/f.c", prototypes = { { name = "f", text = "int f(void);" } } } },
  {})
h.assert_equal(counts, { added = 0, changed = 0, removed = 1 }, "markers: gone removed")
h.assert_equal(owned, { f = true }, "markers: f synced")
h.assert_equal(vim.api.nvim_buf_get_lines(old, 0, -1, false), {
  "#ifndef OLD_H_", "    #define OLD_H_", "", "int f(void);", "", "#endif",
}, "markers removed, duplicate removed")

-- A header without a guard is refused.
local bare, cleanup_bare = h.temp_project({ ["include/bare.h"] = { "int f(void);" }, ["src/f.c"] = { "int f(void)",
  "{", "    return 0;", "}" } })
project.save_state(bare, { header = "include/bare.h", header_dirs = { "src" } })
sync.run(bare)
h.assert_equal(notices[#notices], "Can't sync include/bare.h: it has no include guard (:EpitechGuard adds one)",
  "no guard")
h.assert_equal(vim.fn.readfile(bare .. "/include/bare.h"), { "int f(void);" }, "unguarded header untouched")

-- No file list (not a git repository) or a directory without a .c file
-- (a typo): refused, the synced prototypes stay.
local loose = vim.fn.tempname()
vim.fn.mkdir(loose .. "/include", "p")
vim.fn.mkdir(loose .. "/src", "p")
loose = vim.uv.fs_realpath(loose)
vim.fn.writefile({ "NAME = loose" }, loose .. "/Makefile")
local guarded = { "#ifndef LOOSE_H_", "    #define LOOSE_H_", "", "int foo(void);", "", "#endif" }
vim.fn.writefile(guarded, loose .. "/include/loose.h")
vim.fn.writefile({ "int foo(void)", "{", "    return 0;", "}" }, loose .. "/src/foo.c")
project.save_state(loose, { header = "include/loose.h", header_dirs = { "src" }, header_synced = { "foo" } })
h.assert_equal(sync.collect(loose, { "src" }), nil, "no git: no list")
h.assert_equal(run_at(loose), nil, "no git: nothing done")
h.assert_equal(notices[#notices], "Can't sync include/loose.h: its files can't be listed (is the project in a git"
  .. " repository?)", "no git: the user is told")
h.assert_equal(vim.fn.readfile(loose .. "/include/loose.h"), guarded, "no git: prototypes kept")
vim.system({ "git", "init", "-q" }, { cwd = loose }):wait()
h.assert_equal(run_at(loose), "0 added · 0 changed · 0 removed", "with git: synced")
project.save_state(loose, { header = "include/loose.h", header_dirs = { "scr" }, header_synced = { "foo" } })
h.assert_equal(run_at(loose), nil, "typo: nothing done")
h.assert_equal(notices[#notices], "Can't sync include/loose.h: no .c file in scr/", "typo: the user is told")
h.assert_equal(vim.fn.readfile(loose .. "/include/loose.h"), guarded, "typo: prototypes kept")
h.assert_equal(#sync.collect(loose, { "./src/" }), 1, "./src/ is src")
vim.fn.delete(loose, "rf")

-- Two prototypes on one header row are each replaced where they are.
local calc = vim.api.nvim_create_buf(false, true)
vim.api.nvim_buf_set_lines(calc, 0, -1, false, {
  "#ifndef CALC_H", "#define CALC_H", "", "int add(int a, int b); int sub(int a, int b);", "", "#endif" })
local calc_counts = sync.update(calc, { { file = "src/calc.c", prototypes = {
  { name = "add", text = "int add(long a, int b);" },
  { name = "sub", text = "int sub(long a, int b, int c);" } } } }, {})
h.assert_equal(calc_counts.changed, 2, "both prototypes on the row changed")
local calc_text = table.concat(vim.api.nvim_buf_get_lines(calc, 0, -1, false), " "):gsub("%s+", " ")
assert(calc_text:find("int add(long a, int b); int sub(long a, int b, int c);", 1, true), calc_text)

-- A BEGIN marker without its END is no block: the header is left as it is.
local open_marker = vim.api.nvim_create_buf(false, true)
vim.api.nvim_buf_set_lines(open_marker, 0, -1, false, {
  "#ifndef OPEN_H_", "    #define OPEN_H_", "", sync.BEGIN, "int f(void);", "", "#endif" })
local _, open_owned = sync.update(open_marker, {}, {})
h.assert_equal(vim.api.nvim_buf_get_lines(open_marker, 3, 4, false), { sync.BEGIN }, "unclosed marker kept")
h.assert_equal(open_owned, {}, "unclosed marker owns nothing")

require("epitech").setup()
assert(vim.api.nvim_get_commands({ builtin = false }).EpitechSyncHeader, ":EpitechSyncHeader")
cleanup()
cleanup_bare()
print("Epitech header sync tests passed")
