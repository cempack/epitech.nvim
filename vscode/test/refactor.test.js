// The refactorings that edit several files (header sync, move to header,
// pass by pointer, move functions, extract to a function) against the
// Neovim plugin's: the same project, the same request, the same files
// afterwards.
"use strict";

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
process.env.EPITECH_STATE_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "epitech-state-")), "p.json");

// A git project from { "path": [lines] }, real path.
function tempProject(files) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "epitech-refactor-")));
  for (const [file, lines] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), lines.join("\n") + "\n");
  }
  spawnSync("git", ["init", "-q"], { cwd: root });
  spawnSync("git", ["add", "-A"], { cwd: root });
  return root;
}

function copyProject(root) {
  const copy = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "epitech-refactor-")));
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

module.exports = { tempProject, copyProject, snapshot, HEADER, formatOptions };
