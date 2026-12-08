"use strict";
// insertDefine, like macro.lua's insert_define: after a define that goes on
// over backslash lines, the new one goes after its last line.
const test = require("node:test");
const assert = require("node:assert");
const macro = require("../src/fixes/macro");

test("a new define goes after a continued define, not inside it", () => {
  const lines = ["#ifndef CONT_H_", "    #define CONT_H_", "", "    #define LONG_MACRO(x) \\", "        ((x) + 1)", "",
    "#endif"];
  const out = macro.insertDefine(lines, "NEXT", "7");
  assert.strictEqual(out[4].trim(), "((x) + 1)");
  assert.strictEqual(out[5].trim(), "#define NEXT 7");
});
