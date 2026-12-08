// Adding the Pool's libmy functions to a project that exists, as
// lua/epitech/lib.lua's add(): the missing functions (and what they call) go
// to lib/my, lib/my/Makefile and my.h, created when needed. Used by the
// command-line tools and the language server; parser.init() must have run.
"use strict";

const fs = require("fs");
const path = require("path");
const header = require("./header");
const project = require("./project");
const scaffold = require("./scaffold");
const ts = require("./ts");
const { formatText } = require("./format");

const TEMPLATE_INCLUDE = '#include "../../include/my.h"';

const read = (file) => fs.readFileSync(file, "utf8").replace(/\n$/, "").split("\n");
const write = (file, lines) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, lines.join("\n") + "\n");
};

function names() {
  return Object.keys(scaffold.catalog()).sort();
}

// The project's my.h, relative to root: include/my.h, or lib/my/my.h when
// only that one exists.
function headerPath(root) {
  if (!fs.existsSync(path.join(root, "include/my.h")) && fs.existsSync(path.join(root, "lib/my/my.h"))) {
    return "lib/my/my.h";
  }
  return "include/my.h";
}

// The functions of wanted (and their dependencies) the project lacks.
function missing(root, wanted) {
  const defined = ts.projectFunctions(root);
  return scaffold.resolveLib(wanted).filter((name) => !Object.hasOwn(defined, name)
    && !fs.existsSync(path.join(root, "lib/my", `${name}.c`)));
}

function fileLines(name, projectName, include) {
  const year = String(new Date().getFullYear());
  return header.headerLines(header.styles.c, projectName, name, year).concat([""],
    scaffold.catalog()[name].lines.map((line) => (line === TEMPLATE_INCLUDE ? `#include "${include}"` : line)));
}

function wrap(lines, formatOptions) {
  try {
    return formatText(lines.join("\n") + "\n", formatOptions).replace(/\n$/, "").split("\n");
  } catch {
    return lines;
  }
}

// Prototypes go before the guard's #endif, after the other prototypes.
function addPrototypes(file, added, formatOptions) {
  const lines = read(file);
  const text = lines.join("\n");
  const fresh = added.filter((name) => !new RegExp(`(?<![A-Za-z0-9_])${name}\\(`).test(text))
    .flatMap((name) => wrap([scaffold.catalog()[name].prototype], formatOptions));
  let endif = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/^\s*#\s*endif/.test(lines[i])) {
      endif = i;
      break;
    }
  }
  if (fresh.length === 0 || endif < 0) {
    return;
  }
  let last = endif - 1;
  while (last > 0 && lines[last] === "") {
    last--;
  }
  if (!/\);\s*$/.test(lines[last])) {
    fresh.unshift("");
  }
  fresh.push("");
  write(file, lines.slice(0, last + 1).concat(fresh, lines.slice(endif)));
}

// Returns { added, linked }: the functions written, and whether the root
// Makefile already builds lib/my.
function add(root, wanted, formatOptions) {
  const added = missing(root, wanted);
  const makefile = path.join(root, "Makefile");
  const linked = fs.existsSync(makefile) && fs.readFileSync(makefile, "utf8").includes("lib/my");
  if (added.length === 0) {
    return { added, linked };
  }
  const projectName = project.name(root);
  const my = headerPath(root);
  const include = path.relative(path.join(root, "lib/my"), path.join(root, my)).split(path.sep).join("/");
  for (const name of added) {
    write(path.join(root, "lib/my", `${name}.c`), fileLines(name, projectName, include));
  }
  const libMakefile = path.join(root, "lib/my/Makefile");
  if (fs.existsSync(libMakefile)) {
    let lines = read(libMakefile);
    for (const name of added) {
      const result = scaffold.addSource(lines, `${name}.c`);
      if (!result.error) {
        lines = result.lines;
      }
    }
    write(libMakefile, lines);
  } else {
    write(libMakefile, scaffold.libMakefile(projectName, added));
  }
  const myFile = path.join(root, my);
  if (fs.existsSync(myFile)) {
    addPrototypes(myFile, added, formatOptions);
  } else {
    write(myFile, scaffold.libHeaderLines(projectName, added, formatOptions));
  }
  return { added, linked };
}

module.exports = { names, headerPath, missing, add, fileLines };
