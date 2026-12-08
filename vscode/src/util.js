// Small helpers the file-editing features share (header sync, move to
// header, split, extract, libmy): lines in and out of files, the include
// guard's rows, adding an #include, how a file includes a header. Ports of
// lua/epitech/util.lua and parts of header.lua and project.lua, on arrays of
// lines instead of buffers.
"use strict";

const fs = require("fs");
const path = require("path");
const header = require("./header");
const project = require("./project");
const { formatText } = require("./format");

// A file's lines without the final newline's empty string; [] when missing.
function readLines(file) {
  try {
    return fs.readFileSync(file, "utf8").replace(/\n$/, "").split("\n");
  } catch {
    return [];
  }
}

function writeLines(file, lines) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines.join("\n") + "\n");
}

// Whether lines are an empty file (a new buffer in Neovim: one empty line).
const isEmpty = (lines) => lines.length === 0 || (lines.length === 1 && lines[0] === "");

// The 1-based rows of an include guard's #ifndef, #define and #endif, as
// header.lua's guard_rows; undefined without a guard.
function guardRows(lines) {
  for (let i = 0; i < Math.min(lines.length, 30); i++) {
    const match = lines[i].match(/^\s*#\s*ifndef\s+([A-Za-z_][A-Za-z0-9_]*)\s*$/);
    if (!match) {
      continue;
    }
    for (let j = i + 1; j <= Math.min(i + 5, lines.length - 1); j++) {
      if (new RegExp(`^\\s*#\\s*define\\s+${match[1]}\\s*$`).test(lines[j])) {
        for (let k = lines.length - 1; k > j; k--) {
          if (/^\s*#\s*endif/.test(lines[k])) {
            return [i + 1, j + 1, k + 1];
          }
        }
      }
    }
  }
  return undefined;
}

// lines with #include "name" added (after the last #include, else after the
// Epitech header), as util.ensure_include; the same array when it's there.
function ensureInclude(lines, name) {
  let last;
  const quoted = `"${name}"`;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*#\s*include\s*"/.test(lines[i]) && lines[i].replace(/^\s*#\s*include\s*/, "").startsWith(quoted)) {
      return lines;
    }
    if (/^\s*#\s*include/.test(lines[i])) {
      last = i + 1;
    }
  }
  const include = `#include ${quoted}`;
  if (last !== undefined) {
    return [...lines.slice(0, last), include, ...lines.slice(last)];
  }
  const existing = header.existingHeader(lines);
  let at = existing ? existing.start + 6 : 0;
  const added = [include];
  if (at > 0) {
    if (lines[at] === "") {
      at++;
    } else {
      added.unshift("");
    }
  }
  if (lines[at] !== undefined && lines[at] !== "") {
    added.push("");
  }
  return [...lines.slice(0, at), ...added, ...lines.slice(at)];
}

// file relative to dir, or undefined when it isn't under it.
function relative(file, dir) {
  const result = path.relative(path.resolve(dir), path.resolve(file));
  return result === "" || result.startsWith("..") || path.isAbsolute(result) ? undefined : result;
}

// How file includes headerFile: by name through the build's -I directories
// (the shortest), else a path from file's directory (project.include_name).
function includeName(root, file, headerFile) {
  let best;
  for (const dir of project.buildIncludeDirs(root, file)) {
    const name = relative(headerFile, dir);
    if (name && (!best || name.length < best.length)) {
      best = name;
    }
  }
  return best || path.relative(path.dirname(path.resolve(file)), path.resolve(headerFile));
}

// lines through the formatter; unchanged when it fails (no clang-format).
function formatLines(lines, formatOptions) {
  if (!formatOptions) {
    return lines;
  }
  try {
    return formatText(lines.join("\n") + "\n", formatOptions).replace(/\n$/, "").split("\n");
  } catch {
    return lines;
  }
}

// The first row of a node with the comments right above it (an Epitech
// function comment).
function topRow(node) {
  let first = node;
  let previous = node.previousSibling;
  while (previous && previous.type === "comment" && previous.endPosition.row + 1 >= first.startPosition.row) {
    first = previous;
    previous = previous.previousSibling;
  }
  return first.startPosition.row;
}

// The project header without asking: the remembered one, include/<name>.h,
// the only .h in include/; undefined when the user has to choose.
function knownProjectHeader(root, state) {
  const remembered = state && state.header;
  if (remembered && fs.existsSync(path.join(root, remembered))) {
    return path.join(root, remembered);
  }
  const own = path.join(root, "include", `${project.name(root)}.h`);
  if (fs.existsSync(own)) {
    return own;
  }
  let inInclude = [];
  try {
    inInclude = fs.readdirSync(path.join(root, "include")).filter((name) => /^[^.].*\.h$/.test(name));
  } catch {
    // no include/
  }
  return inInclude.length === 1 ? path.join(root, "include", inInclude[0]) : undefined;
}

// The project header choices to ask from: the tracked headers plus
// include/<name>.h, relative to root.
function headerChoices(root) {
  const choices = (project.files(root, ["*.h"]) || []).slice().sort();
  const own = `include/${project.name(root)}.h`;
  if (!choices.includes(own)) {
    choices.push(own);
  }
  return choices;
}

module.exports = {
  readLines, writeLines, isEmpty, guardRows, ensureInclude, relative, includeName, formatLines, topRow,
  knownProjectHeader, headerChoices,
};
