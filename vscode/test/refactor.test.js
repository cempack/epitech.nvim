// The refactorings that edit several files (header sync, move to header,
// pass by pointer, move functions, extract to a function) against the
// Neovim plugin's: the same project, the same request, the same files
// afterwards.
"use strict";

const { tempDir } = require("./tmp");

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const parser = require("../src/parser");
const data = require("../src/data");
const { lua, hasNvim } = require("./lua");

const formatOptions = { styleFile: data.styleFile };
const HAS_CLANG_FORMAT = spawnSync("sh", ["-c", "command -v clang-format"]).status === 0;
process.env.EPITECH_STATE_FILE = path.join(tempDir("epitech-state-"), "p.json");

// A git project from { "path": [lines] }, real path.
function tempProject(files) {
  const root = tempDir("epitech-refactor-");
  for (const [file, lines] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), lines.join("\n") + "\n");
  }
  spawnSync("git", ["init", "-q"], { cwd: root });
  spawnSync("git", ["add", "-A"], { cwd: root });
  return root;
}

function copyProject(root) {
  const copy = tempDir("epitech-refactor-");
  fs.cpSync(root, copy, { recursive: true });
  return copy;
}

// Every file of a project (outside .git) as text.
function snapshot(root) {
  const result = {};
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === ".git") {
        continue;
      }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        result[path.relative(root, full)] = fs.readFileSync(full, "utf8");
      }
    }
  };
  walk(root);
  return result;
}

const HEADER = ["/*", "** EPITECH PROJECT, 2026", "** demo", "** File description:", "** Demo", "*/", ""];

test("header sync updates a header like the plugin", { skip: !hasNvim && "needs nvim" }, async () => {
  await parser.init();
  const sync = require("../src/header_sync");
  const groups = [
    { file: "src/a.c", prototypes: [{ name: "parse_args", text: "int parse_args(int ac, char **av);" },
      { name: "run", text: "int run(char const *path, int flags);" }] },
    { file: "src/b.c", prototypes: [{ name: "count_args", text: "int count_args(int ac);" },
      { name: "a_function_with_a_long_name", text: "int a_function_with_a_long_name(char const *first_argument, "
        + "char const *second_argument);" }] },
  ];
  const headers = {
    fresh: ["#ifndef DEMO_H_", "    #define DEMO_H_", "", "#endif"],
    adopt: ["#ifndef DEMO_H_", "    #define DEMO_H_", "", "typedef struct x_s {", "    int a;", "} x_t;", "",
      "int old_name(void);", "int parse_args(int ac, char **av);", "", "#endif"],
    changed: ["#ifndef DEMO_H_", "    #define DEMO_H_", "", "int parse_args(int ac, char const **av);",
      "int gone(void);", "", "int run(char const *path,", "    int flags);", "", "#endif"],
    duplicate: ["#ifndef DEMO_H_", "    #define DEMO_H_", "", "int run(char const *path, int flags);",
      "int run(char const *path, int flags);", "", "#endif"],
    markers: ["#ifndef OLD_H_", "    #define OLD_H_", "", "int f(void);", "",
      "/* epitech.nvim: prototypes (:EpitechSyncHeader) */", "/* src/f.c */", "int f(void);", "int gone(void);",
      "/* epitech.nvim: end of prototypes */", "", "#endif"],
    unguarded: ["int f(void);"],
  };
  const cases = [];
  for (const [name, lines] of Object.entries(headers)) {
    for (const owned of [[], ["gone", "run"]]) {
      cases.push({ name, lines: HEADER.concat(lines), owned });
    }
  }
  const expected = lua(`local sync = require("epitech.header_sync")
    require("epitech.config").setup()
    local result = {}
    local groups = vim.json.decode(${JSON.stringify(JSON.stringify(groups))})
    for i, case in ipairs(vim.json.decode(${JSON.stringify(JSON.stringify(cases))})) do
      local buf = vim.api.nvim_create_buf(false, true)
      vim.api.nvim_buf_set_lines(buf, 0, -1, false, case.lines)
      local owned = {}
      for _, name in ipairs(case.owned) do owned[name] = true end
      local counts, detail = sync.update(buf, groups, owned)
      local names = {}
      for name in pairs(counts and detail or {}) do names[#names + 1] = name end
      table.sort(names)
      result[i] = { counts = counts or vim.NIL, owned = names, lines = vim.api.nvim_buf_get_lines(buf, 0, -1, false) }
    end
    return result`);
  cases.forEach((one, i) => {
    const actual = sync.update(one.lines, groups, one.owned, HAS_CLANG_FORMAT ? formatOptions : undefined);
    const label = `${one.name} owning [${one.owned}]`;
    if (expected[i].counts === null) {
      assert.ok(actual.error, label);
      return;
    }
    assert.deepStrictEqual(actual.counts, expected[i].counts, label);
    assert.deepStrictEqual(actual.owned, expected[i].owned, label);
    assert.deepStrictEqual(actual.lines, expected[i].lines, label);
  });
});

test("header sync collects prototypes and runs on a project", { skip: !hasNvim && "needs nvim" }, async () => {
  await parser.init();
  const sync = require("../src/header_sync");
  const root = tempProject({
    "Makefile": ["NAME = demo"],
    "include/demo.h": ["#ifndef DEMO_H_", "    #define DEMO_H_", "", "int old_name(void);",
      "int parse_args(int ac, char **av);", "", "#endif"],
    "src/parse_args.c": ["static int is_flag(char const *arg)", "{", "    return arg[0] == '-';", "}", "",
      "int parse_args(int ac, char **av)", "{", "    return ac + is_flag(av[0]);", "}"],
    "src/main.c": ["int main(void)", "{", "    return 0;", "}"],
    "src/io/run.c": ["int run(char const *path,", "    int flags)", "{", "    return flags + (path != 0);", "}"],
    "lib/my/my_putstr.c": ["int my_putstr(char const *str)", "{", "    return str != 0;", "}"],
  });
  const expected = lua(`local sync = require("epitech.header_sync")
    return { src = sync.collect(${JSON.stringify(root)}, { "src" }), all = sync.collect(${JSON.stringify(root)}, { "." }),
      typo = sync.collect(${JSON.stringify(root)}, { "scr" }) or vim.NIL }`);
  assert.deepStrictEqual(sync.collect(root, ["src"]).groups, expected.src);
  assert.deepStrictEqual(sync.collect(root, ["."]).groups, expected.all);
  assert.strictEqual(expected.typo, null);
  assert.match(sync.collect(root, ["scr"]).error, /no \.c file in scr\//);

  const first = sync.run(root, { formatOptions });
  assert.strictEqual(first.summary, "include/demo.h: 1 added · 0 changed · 0 removed");
  assert.deepStrictEqual(fs.readFileSync(path.join(root, "include/demo.h"), "utf8").split("\n").slice(3, 6),
    ["int old_name(void);", "int parse_args(int ac, char **av);", "int run(char const *path, int flags);"]);
  assert.strictEqual(sync.run(root, { formatOptions }).summary, "include/demo.h: 0 added · 0 changed · 0 removed");
  fs.writeFileSync(path.join(root, "src/io/run.c"), "int run_file(char const *path)\n{\n    return path != 0;\n}\n");
  assert.strictEqual(sync.run(root, { formatOptions }).summary, "include/demo.h: 1 added · 0 changed · 1 removed");
  fs.writeFileSync(path.join(root, "include/demo.h"), "int f(void);\n");
  assert.match(sync.run(root).error, /no include guard/);
});

const POINT_C = HEADER.concat([
  "#include <stdlib.h>", "",
  "#define ORIGIN 0", "",
  "typedef struct point_s {", "    int x;", "    int y;", "} point_t;", "",
  "int sum_point(point_t const *point);", "",
  "static int helper(int x);", "",
  "int sum_point(point_t const *point)", "{", "    return helper(point->x) + point->y + ORIGIN;", "}", "",
  "/*", "** Doubles x", "*/", "static int helper(int x)", "{", "    return x * 2;", "}",
]);

test("moving to a header writes the same files as the plugin", { skip: !hasNvim && "needs nvim" }, async () => {
  await parser.init();
  const moveHeader = require("../src/fixes/move_header");
  const fixes = require("../src/fixes");
  const { apply } = require("../src/fixes/edits");
  const base = tempProject({
    "Makefile": ["NAME = demo", "CPPFLAGS = -I./include"],
    "include/point.h": ["#ifndef POINT_H_", "    #define POINT_H_", "", "int other(void);", "", "#endif"],
    "src/point.c": POINT_C,
    "src/early.c": ["static int one(void)", "{", "    return 1;", "}", "", "static int one(void);", "", "int two(void)",
      "{", "    return one() + 1;", "}"],
    "src/table_use.c": ["static void one(void);", "", "static void (*const TABLE[])(void) = {&one};", "",
      "static void one(void)", "{", "    return;", "}"],
    "src/plain.c": ["struct pair {", "    int a;", "};", "", "int main(void)", "{", "    return 0;", "}"],
    "src/empty_target.c": ["#define LIMIT 3", "", "int empty(void)", "{", "    return LIMIT;", "}"],
  });
  fs.writeFileSync(path.join(base, "include/empty_target.h"), "");
  fs.writeFileSync(path.join(base, "include/plain.h"), "#ifndef PLAIN_H_\n    #define PLAIN_H_\n\n#endif\n");
  // Each case: a file and the 0-based row of the item to move.
  const cases = [["src/point.c", 9], ["src/point.c", 11], ["src/point.c", 16], ["src/empty_target.c", 0],
    ["src/plain.c", 0]];
  for (const [file, row] of cases) {
    const luaRoot = copyProject(base);
    const jsRoot = copyProject(base);
    lua(`require("epitech").setup()
      vim.notify = function() end
      local buf = vim.fn.bufadd(${JSON.stringify(path.join(luaRoot, file))})
      vim.fn.bufload(buf)
      local m = require("epitech.fixes.move_header")
      m.move(buf, ${row}, m.target(${JSON.stringify(luaRoot)}, vim.api.nvim_buf_get_name(buf)))
      vim.api.nvim_buf_call(buf, function() vim.cmd("silent write!") end)
      return true`);
    const full = path.join(jsRoot, file);
    const target = moveHeader.target(jsRoot, full);
    const result = moveHeader.move(fs.readFileSync(full, "utf8").replace(/\n$/, ""), full, row, target,
      fs.readFileSync(target, "utf8").replace(/\n$/, "").split("\n"));
    fs.writeFileSync(full, result.source.join("\n") + "\n");
    fs.writeFileSync(target, result.header.join("\n") + "\n");
    assert.deepStrictEqual(snapshot(jsRoot), snapshot(luaRoot), `${file}:${row}`);
  }
  // The static prototypes' actions edit the file in place.
  for (const [file, row] of [["src/point.c", 18], ["src/early.c", 5], ["src/table_use.c", 0]]) {
    const full = path.join(base, file);
    const expected = lua(`require("epitech").setup()
      local buf = vim.fn.bufadd(${JSON.stringify(full)})
      vim.fn.bufload(buf)
      vim.bo[buf].filetype = "c"
      local range = { start = { line = ${row}, character = 0 }, ["end"] = { line = ${row}, character = 0 } }
      local result = {}
      for _, action in ipairs(require("epitech.fixes.move_header").actions(buf, range)) do
        if action.edit then
          local scratch = vim.api.nvim_create_buf(false, true)
          vim.api.nvim_buf_set_lines(scratch, 0, -1, false, vim.api.nvim_buf_get_lines(buf, 0, -1, false))
          vim.lsp.util.apply_text_edits(action.edit.changes[vim.uri_from_bufnr(buf)], scratch, "utf-8")
          result[#result + 1] = action.title .. "|" .. table.concat(vim.api.nvim_buf_get_lines(scratch, 0, -1, false), "\\n")
        end
      end
      return result`);
    const source = fs.readFileSync(full, "utf8").replace(/\n$/, "");
    const actual = fixes.actions(source, { start: row, end: row }, { file: full, projectRoot: base, formatOptions })
      .filter((action) => action.rule === "C-H1" && action.edits).map((action) => `${action.title}|${apply(source
        + "\n", action.edits).replace(/\n$/, "")}`);
    assert.deepStrictEqual(actual, expected, `${file}:${row}`);
  }
});

test("adding a missing libmy function from its call writes the same files", { skip: !hasNvim && "needs nvim" },
  async () => {
    await parser.init();
    const libFix = require("../src/fixes/lib");
    const fixes = require("../src/fixes");
    const scaffold = require("../src/scaffold");
    // A function with dependencies when there is one, from whatever the
    // catalog holds.
    const catalog = scaffold.catalog();
    const names = Object.keys(catalog).sort();
    const name = names.find((n) => scaffold.resolveLib([n]).length > 1) || names[0];
    const base = tempProject({
      "Makefile": ["NAME = demo", "CPPFLAGS = -I./include", "SRC = src/main.c", "all:", "\t$(MAKE) -C lib/my"],
      "include/demo.h": ["#ifndef DEMO_H_", "    #define DEMO_H_", "", "#endif"],
      "src/main.c": HEADER.concat(["#include \"demo.h\"", "", "int main(void)", "{", `    ${name}(0);`, "    return 0;",
        "}"]),
    });
    const file = path.join(base, "src/main.c");
    const source = fs.readFileSync(file, "utf8").replace(/\n$/, "");
    const actions = fixes.actions(source, { start: 11, end: 11 }, { file, projectRoot: base })
      .filter((action) => action.command && action.command.name === "epitech.lib");
    assert.deepStrictEqual(actions.map((action) => action.title), [`Add ${name} to lib/my`]);
    const luaRoot = copyProject(base);
    const jsRoot = copyProject(base);
    const titles = lua(`require("epitech").setup()
      vim.notify = function() end
      local buf = vim.fn.bufadd(${JSON.stringify(path.join(luaRoot, "src/main.c"))})
      vim.fn.bufload(buf)
      vim.bo[buf].filetype = "c"
      local m = require("epitech.fixes.lib")
      local titles = {}
      for _, action in ipairs(m.actions(buf, { start = { line = 11, character = 0 }, ["end"] = { line = 11, character = 0 } })) do
        titles[#titles + 1] = action.title
      end
      m.add(buf, ${JSON.stringify(name)})
      vim.api.nvim_buf_call(buf, function() vim.cmd("silent write!") end)
      return titles`);
    assert.deepStrictEqual(titles, [`Add ${name} to lib/my`]);
    const jsFile = path.join(jsRoot, "src/main.c");
    const result = libFix.addTo(source.split("\n"), jsFile, jsRoot, name, formatOptions);
    fs.writeFileSync(jsFile, result.lines.join("\n") + "\n");
    assert.deepStrictEqual(snapshot(jsRoot), snapshot(luaRoot));
  });

const POINT_PROJECT = {
  "include/point.h": ["#ifndef POINT_H_", "    #define POINT_H_", "", "typedef struct point_s {", "    int x;",
    "    int y;", "    char name[8];", "} point_t;", "", "int sum_point(point_t point);",
    "point_t make_point(int x, int y);", "", "#endif"],
  "src/point.c": ['#include "point.h"', "", "int sum_point(point_t point)", "{",
    "    return point.x + point.y + get_weight(point);", "}", "", "void move_point(point_t point)", "{",
    "    point.x++;", "    show(point);", "}", "", "int width(struct point_s point)", "{", "    return point.x;", "}", "",
    "int show_point(point_t point)", "{", "    return point.y;", "}", "", "int name_of(point_t point)", "{",
    "    return my_putstr(point.name);", "}", "", "int twice(point_t point)", "{", "    return width(point) * 2;", "}"],
  "src/table.c": ['#include "point.h"', "", "int (*const SHOW[])(point_t) = {&show_point};"],
  "src/main.c": ['#include "point.h"', "", "int main(void)", "{", "    point_t origin = make_point(0, 0);",
    "    point_t *ptr = &origin;", "",
    "    return sum_point(origin) + sum_point(make_point(1, 2)) + sum_point(*ptr) + width(origin);", "}"],
};

test("passing a struct by pointer edits the same files as the plugin", { skip: !hasNvim && "needs nvim" },
  async () => {
    await parser.init();
    const structPtr = require("../src/fixes/struct_ptr");
    const fixes = require("../src/fixes");
    const { apply } = require("../src/fixes/edits");
    const base = tempProject(POINT_PROJECT);
    const file = path.join(base, "src/point.c");
    const source = fs.readFileSync(file, "utf8").replace(/\n$/, "");
    const rows = source.split("\n").map((_, row) => row);
    const titles = (root, f, text) => rows.flatMap((row) => fixes.actions(text, { start: row, end: row },
      { file: f, projectRoot: root }).filter((action) => action.rule === "C-F7").map((action) => `${row}|${action.title}`));
    const expected = lua(`require("epitech").setup()
      local buf = vim.fn.bufadd(${JSON.stringify(file)})
      vim.fn.bufload(buf)
      vim.bo[buf].filetype = "c"
      local m = require("epitech.fixes.struct_ptr")
      local result = { titles = {}, hints = {} }
      for row = 0, vim.api.nvim_buf_line_count(buf) - 1 do
        for _, action in ipairs(m.actions(buf, { start = { line = row, character = 0 }, ["end"] = { line = row, character = 0 } })) do
          result.titles[#result.titles + 1] = row .. "|" .. action.title
        end
      end
      local src = table.concat(vim.api.nvim_buf_get_lines(buf, 0, -1, false), "\\n")
      for _, d in ipairs(m.hints(src, ${JSON.stringify(file)}, { tree = require("epitech.ts").parse_string(src), root = ${JSON.stringify(base)} })) do
        result.hints[#result.hints + 1] = d.lnum .. "|" .. d.message
      end
      return result`);
    assert.deepStrictEqual(titles(base, file, source), expected.titles);
    assert.deepStrictEqual(fixes.hints(source, { file, projectRoot: base }).filter((d) => d.code === "C-F7")
      .map((d) => `${d.line}|${d.message}`), expected.hints);
    assert.ok(expected.titles.length >= 2 && expected.hints.length >= 3, JSON.stringify(expected));

    for (const [row, index] of [[2, 1], [13, 1]]) {
      const luaRoot = copyProject(base);
      const jsRoot = copyProject(base);
      lua(`require("epitech").setup()
        vim.notify = function() end
        vim.fn.setqflist = function() end
        local buf = vim.fn.bufadd(${JSON.stringify(path.join(luaRoot, "src/point.c"))})
        vim.fn.bufload(buf)
        vim.bo[buf].filetype = "c"
        require("epitech.fixes.struct_ptr").convert(buf, ${row}, ${index})
        vim.cmd("silent! wall!")
        return true`);
      const jsFile = path.join(jsRoot, "src/point.c");
      const result = structPtr.convert(fs.readFileSync(jsFile, "utf8").replace(/\n$/, ""), jsFile, jsRoot, row, index);
      for (const [target, edits] of Object.entries(result.changes)) {
        fs.writeFileSync(target, apply(fs.readFileSync(target, "utf8"), edits));
      }
      assert.deepStrictEqual(snapshot(jsRoot), snapshot(luaRoot), `row ${row}`);
      assert.strictEqual(result.manual.length > 0, row === 2, "the rvalue call is left for a manual fix");
    }
  });

const EXTRACT_REFUSALS = ["int bad(int a, int b, int c, int d, int e)", "{", "    int x = 0;", "    int y = 1;", "",
  "    if (a)", "        return 1;", "    for (int i = 0; i < a; i++) {", "        if (i == b)", "            break;",
  "        x += i;", "    }", "    x = a + b + c + d + e;", "    int late = x;", "    my_put_nbr(late);",
  "    goto end;", "    return x + y;", "}", "", "void sized(void)", "{", "    char buf[64];", "",
  "    my_memset(buf, 0, sizeof(buf));", "    my_putstr(buf);", "}", "", "int piece(void)", "{", "    return 0;", "}"];

test("extract to a function gives the plugin's result on every selection", { skip: !hasNvim && "needs nvim" },
  async () => {
    await parser.init();
    const extract = require("../src/fixes/extract");
    const ts = require("../src/ts");
    const fixes = require("../src/fixes");
    const fixtures = path.join(require("./lua").repo, "test", "fixtures", "fixes", "extract");
    const files = { "Makefile": ["NAME = demo"], "src/refusals.c": EXTRACT_REFUSALS };
    for (const name of fs.readdirSync(fixtures).filter((f) => f.endsWith(".before.c"))) {
      files[`src/${name.replace(".before.c", ".c")}`] = fs.readFileSync(path.join(fixtures, name), "utf8")
        .replace(/\n$/, "").split("\n");
    }
    const root = tempProject(files);
    const sources = Object.keys(files).filter((file) => file.endsWith(".c"));
    const expected = lua(`require("epitech").setup()
      vim.notify = function() end
      local m = require("epitech.fixes.extract")
      local result = {}
      for _, file in ipairs(vim.json.decode(${JSON.stringify(JSON.stringify(sources))})) do
        local buf = vim.fn.bufadd(${JSON.stringify(root)} .. "/" .. file)
        vim.fn.bufload(buf)
        vim.bo[buf].filetype = "c"
        local original = vim.api.nvim_buf_get_lines(buf, 0, -1, false)
        local out = {}
        for first = 0, #original - 1 do
          for last = first, #original - 1 do
            local plan = m.plan(buf, first, last)
            local text
            if not plan then
              text = "none"
            elseif plan.refused then
              text = "refused: " .. plan.refused
            else
              text = "name: " .. (m.check_name(plan, buf, "piece") or "nil") .. " | "
                .. (m.check_name(plan, buf, "make_piece") or "nil") .. " | " .. (m.check_name(plan, buf, "x") or "nil") .. " | "
              if not m.check_name(plan, buf, "make_piece") then
                m.apply(buf, plan, "make_piece")
                text = text .. table.concat(vim.api.nvim_buf_get_lines(buf, 0, -1, false), "\\n")
                vim.api.nvim_buf_set_lines(buf, 0, -1, false, original)
              end
            end
            out[#out + 1] = text
          end
        end
        result[file] = out
      end
      return result`);
    let extracted = 0;
    for (const file of sources) {
      const source = fs.readFileSync(path.join(root, file), "utf8").replace(/\n$/, "");
      const count = source.split("\n").length;
      const actual = [];
      for (let first = 0; first < count; first++) {
        for (let last = first; last < count; last++) {
          actual.push(ts.withTree(source, (tree) => {
            const decided = extract.plan(tree, source, first, last, root);
            if (!decided) {
              return "none";
            }
            if (decided.refused) {
              return `refused: ${decided.refused}`;
            }
            const name = (value) => String(extract.checkName(decided, value) === undefined ? "nil"
              : extract.checkName(decided, value));
            const text = `name: ${name("piece")} | ${name("make_piece")} | ${name("x")} | `;
            if (extract.checkName(decided, "make_piece")) {
              return text;
            }
            extracted++;
            return text + extract.apply(decided, "make_piece", formatOptions).join("\n");
          }));
        }
      }
      const pairs = [];
      for (let first = 0; first < count; first++) {
        for (let last = first; last < count; last++) {
          pairs.push(`${first}-${last}`);
        }
      }
      actual.forEach((text, i) => assert.strictEqual(text, expected[file][i], `${file} rows ${pairs[i]}`));
    }
    assert.ok(extracted > 20, `only ${extracted} extractions`);
    const refusals = fs.readFileSync(path.join(root, "src/refusals.c"), "utf8").replace(/\n$/, "");
    assert.strictEqual(extract.extract(refusals, 12, 12, "x", root, formatOptions).error,
      "Can't extract to a function: the new function would take 6 parameters (C-F5 allows 4)");
    const moved = fs.readFileSync(path.join(root, "src/moved.c"), "utf8").replace(/\n$/, "");
    assert.strictEqual(extract.extract(moved, 16, 26, undefined, root, formatOptions).name, "count_text_part");
    const title = (range) => fixes.actions(moved, range, { file: path.join(root, "src/moved.c"), projectRoot: root })
      .filter((action) => action.rule === "C-F4").map((action) => action.title);
    assert.deepStrictEqual(title({ start: 16, end: 26, endCharacter: 9, empty: false }),
      ["Extract to a function… (C-F4)"]);
    assert.deepStrictEqual(title({ start: 16, end: 16, endCharacter: 4, empty: true }), []);
    assert.deepStrictEqual(title({ start: 12, end: 13, endCharacter: 0, empty: false }),
      ["Can't extract to a function: select all the declarations at the top of the function, or none"]);
  });

test("moving functions to another file writes the same files as the plugin", { skip: !hasNvim && "needs nvim" },
  async () => {
    await parser.init();
    const split = require("../src/split");
    const sync = require("../src/header_sync");
    const projectState = require("../src/state");
    const lsC = HEADER.slice(0, 6).concat(["", "#include <stdio.h>", '#include "ls.h"', "",
      "static int is_hidden(char const *name)", "{", "    return name[0] == '.';", "}", "",
      "/*", "** Pads a column", "*/", "static int pad(int width)", "{", "    return width + 1;", "}", "",
      "int print_long(char const *name)", "{", "    return is_hidden(name) + pad(2);", "}", "",
      "int print_short(char const *name)", "{", "    return is_hidden(name);", "}", "",
      "int main(void)", "{", '    return print_long("a") + print_short("b");', "}"]);
    const base = tempProject({ "Makefile": ["NAME = my_ls", "", "SRC += src/ls.c", "", "OBJ = $(SRC:.c=.o)"],
      "include/ls.h": ["#ifndef LS_H_", "    #define LS_H_", "", "#endif"], "src/ls.c": lsC,
      "src/other.c": HEADER.concat(['#include "ls.h"', "", "int other(void)", "{", "    return 0;", "}"]) });
    const row = (text) => lsC.indexOf(text);
    for (const [target, first, last] of [["src/long.c", row("int print_long(char const *name)"),
      row("int print_long(char const *name)") + 3], ["src/other.c", row("int print_short(char const *name)"),
      row("int print_short(char const *name)")]]) {
      const luaRoot = copyProject(base);
      const jsRoot = copyProject(base);
      lua(`require("epitech").setup()
        vim.notify = function() end
        vim.ui.select = function(items, _, on_choice) on_choice(items[1]) end
        vim.ui.input = function(_, on_confirm) on_confirm("Long listing") end
        require("epitech.project").save_state(${JSON.stringify(luaRoot)}, { header = "include/ls.h", header_dirs = { "src" } })
        local buf = vim.fn.bufadd(${JSON.stringify(path.join(luaRoot, "src/ls.c"))})
        vim.fn.bufload(buf)
        vim.bo[buf].filetype = "c"
        local done = false
        require("epitech.split").move_to(${JSON.stringify(target)}, ${first}, ${last}, buf, function() done = true end)
        vim.wait(5000, function() return done end)
        vim.cmd("silent! wall!")
        return done`);
      projectState.update(jsRoot, { header: "include/ls.h", header_dirs: ["src"] });
      const file = path.join(jsRoot, "src/ls.c");
      const targetFile = path.join(jsRoot, target);
      const result = split.move(fs.readFileSync(file, "utf8").replace(/\n$/, ""), file, jsRoot, first, last, target, {
        description: "Long listing", targetExisting: fs.existsSync(targetFile)
          ? fs.readFileSync(targetFile, "utf8").replace(/\n$/, "").split("\n") : [],
        makefileLines: fs.readFileSync(path.join(jsRoot, "Makefile"), "utf8").replace(/\n$/, "").split("\n") });
      assert.ok(!result.error, result.error);
      fs.writeFileSync(file, result.source.join("\n") + "\n");
      fs.writeFileSync(targetFile, result.target.join("\n") + "\n");
      if (result.makefile) {
        fs.writeFileSync(path.join(jsRoot, "Makefile"), result.makefile.join("\n") + "\n");
      }
      spawnSync("git", ["add", "-A", "."], { cwd: jsRoot });
      assert.ok(!sync.run(jsRoot, { formatOptions }).error);
      assert.deepStrictEqual(snapshot(jsRoot), snapshot(luaRoot), target);
    }
  });

module.exports = { tempProject, copyProject, snapshot, HEADER, formatOptions };
