#!/usr/bin/env node
/**
 * Codemod: merchant app static `theme` → `useTheme()` (light + dark).
 *
 *   node scripts/codemods/mobile-theme-hook.mjs [--dry] apps/mobile/app apps/mobile/src
 *
 * Idempotent; re-run on branches cut before dark mode.
 *
 * 1. Renames colour keys to the token v2 names
 *      black → ink, primary → leaf, cinnabar → pepper (solid bg → danger),
 *      dixie → saffron, viridian → success, gold → accent,
 *      brandDark → leaf[900], backgroundColor: white → surface,
 *      background → canvas.
 * 2. Inserts `const theme = useTheme();` at the top of every component
 *    (PascalCase function, or one wrapped in memo/forwardRef) and custom hook
 *    (useX) that reads `theme`.
 * 3. Module-level constants that read `theme` (e.g. `const styles = {…}`)
 *    become functions of the theme (`stylesFor(theme)`), and each component
 *    that uses them gets `const styles = stylesFor(theme);`.
 * 4. `import { theme } from ".../theme"` → `import { useTheme } from ...`.
 *
 * Whatever is left (helpers outside components) fails type-check with
 * "Cannot find name 'theme'", which is the to-do list for a human.
 */
import { readFileSync, writeFileSync, statSync, readdirSync } from "node:fs";
import { join, extname } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const roots = args.filter((a) => !a.startsWith("--"));

function walk(p, out) {
  const st = statSync(p);
  if (st.isDirectory()) {
    for (const e of readdirSync(p)) if (e !== "node_modules" && e !== "theme") walk(join(p, e), out);
  } else if ([".ts", ".tsx"].includes(extname(p))) out.push(p);
  return out;
}

const RENAMES = [
  [/backgroundColor: theme\.colors\.cinnabar\[(500|600)\]/g, "backgroundColor: theme.colors.danger"],
  [/theme\.colors\.black\[/g, "theme.colors.ink["],
  [/theme\.colors\.primary\[/g, "theme.colors.leaf["],
  [/theme\.colors\.cinnabar\[/g, "theme.colors.pepper["],
  [/theme\.colors\.dixie\[/g, "theme.colors.saffron["],
  [/theme\.colors\.viridian\[/g, "theme.colors.success["],
  [/theme\.colors\.gold\b/g, "theme.colors.accent"],
  [/theme\.colors\.brandDark\b/g, "theme.colors.leaf[900]"],
  [/backgroundColor: theme\.colors\.white\b/g, "backgroundColor: theme.colors.surface"],
  [/theme\.colors\.background\b/g, "theme.colors.canvas"],
  [/theme\.colors\.foreground\b/g, "theme.colors.ink[900]"],
  [/theme\.colors\.muted\b/g, "theme.colors.ink[500]"],
  [/theme\.colors\.border\b/g, "theme.colors.ink[200]"],
  [/theme\.colors\.warning\b(?!\[)/g, "theme.colors.saffron[500]"],
  [/theme\.colors\.error\b(?!\[)/g, "theme.colors.pepper[500]"],
];

// PascalCase with a lowercase letter (StatusPill), or a hook (useThing).
// ALL_CAPS constants are data, not components.
const isComponentName = (n) =>
  (/^[A-Z]/.test(n) && /[a-z]/.test(n) && !n.includes("_") && !n.endsWith("For")) || /^use[A-Z]/.test(n);

/** Identifiers named `name` used as values (not `.name`, not a key). */
function referencesName(node, name) {
  let found = false;
  const visit = (n) => {
    if (found) return;
    if (ts.isIdentifier(n) && n.text === name) {
      const p = n.parent;
      const isKey =
        (ts.isPropertyAccessExpression(p) && p.name === n) ||
        (ts.isPropertyAssignment(p) && p.name === n) ||
        (ts.isJsxAttribute(p) && p.name === n) ||
        ts.isImportSpecifier(p) ||
        (ts.isVariableDeclaration(p) && p.name === n) ||
        (ts.isParameter(p) && p.name === n) ||
        (ts.isBindingElement(p) && p.name === n);
      if (!isKey) found = true;
    }
    ts.forEachChild(n, visit);
  };
  visit(node);
  return found;
}

function componentFunctions(sf) {
  const out = [];
  const visit = (n) => {
    if (ts.isFunctionDeclaration(n) && n.name && isComponentName(n.name.text) && n.body) {
      out.push(n);
    } else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && isComponentName(n.name.text) && n.initializer) {
      let init = n.initializer;
      // memo(...) / forwardRef(...) / React.memo(...)
      while (ts.isCallExpression(init)) {
        const fn = init.arguments.find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a) || ts.isCallExpression(a));
        if (!fn) break;
        init = fn;
      }
      if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) out.push(init);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

let filesChanged = 0;
const leftovers = [];

for (const root of roots) {
  for (const file of walk(root, [])) {
    let src = readFileSync(file, "utf8");
    // `{ theme }` on first run; `{ useTheme }` when re-run over converted files.
    const importRe = /import \{([^}]*)\b(?:theme|useTheme)\b([^}]*)\} from (["'][^"']*theme["']);?/;
    const m = src.match(importRe);
    if (!m) continue;
    const original = src;

    for (const [re, to] of RENAMES) src = src.replace(re, to);

    let sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

    // ── 3. lift module-level constants that read theme ─────────────────────
    const lifted = [];
    const edits = []; // {pos, del, text}
    for (const stmt of sf.statements) {
      if (!ts.isVariableStatement(stmt)) continue;
      for (const d of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(d.name) || !d.initializer) continue;
        if (isComponentName(d.name.text)) continue;
        if (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer)) continue;
        if (!referencesName(d.initializer, "theme")) continue;
        const name = d.name.text;
        const fnName = `${name}For`;
        lifted.push({ name, fnName });
        // `const styles = {…}` → `const stylesFor = (theme: AppTheme) => ({…})`
        const typeAnn = d.type ? `: ${d.type.getText(sf)}` : "";
        edits.push({ pos: d.name.getStart(sf), del: d.name.getEnd() - d.name.getStart(sf) + (d.type ? d.type.getEnd() - d.name.getEnd() : 0), text: fnName });
        edits.push({ pos: d.initializer.getStart(sf), del: 0, text: `(theme: AppTheme)${typeAnn} => (` });
        edits.push({ pos: d.initializer.getEnd(), del: 0, text: `)` });
      }
    }

    // ── 2. hook insertion ───────────────────────────────────────────────────
    for (const fn of componentFunctions(sf)) {
      const usesTheme = referencesName(fn.body, "theme");
      const usesLifted = lifted.filter((l) => referencesName(fn.body, l.name));
      if (!usesTheme && !usesLifted.length) continue;
      const bodyText = fn.body.getText(sf);
      const liftedLines = usesLifted
        .filter((l) => !bodyText.includes(`const ${l.name} = ${l.fnName}(theme)`))
        .map((l) => `const ${l.name} = ${l.fnName}(theme);`);
      // Already converted: only add newly lifted constants after the hook.
      if (ts.isBlock(fn.body) && bodyText.includes("const theme = useTheme();")) {
        if (!liftedLines.length) continue;
        const hookPos = fn.body.getStart(sf) + bodyText.indexOf("const theme = useTheme();") + "const theme = useTheme();".length;
        const lineStart = src.lastIndexOf("\n", hookPos) + 1;
        const indent = src.slice(lineStart).match(/^\s*/)[0];
        edits.push({ pos: hookPos, del: 0, text: liftedLines.map((l) => "\n" + indent + l).join("") });
        continue;
      }
      const lines = ["const theme = useTheme();", ...liftedLines];
      if (ts.isBlock(fn.body)) {
        const first = fn.body.statements[0];
        const indent = first
          ? " ".repeat(first.getStart(sf) - src.lastIndexOf("\n", first.getStart(sf)) - 1)
          : "  ";
        edits.push({ pos: fn.body.getStart(sf) + 1, del: 0, text: "\n" + lines.map((l) => indent + l).join("\n") });
      } else {
        // expression body → block
        const start = fn.body.getStart(sf);
        const end = fn.body.getEnd();
        edits.push({ pos: start, del: 0, text: `{\n  ${lines.join("\n  ")}\n  return (` });
        edits.push({ pos: end, del: 0, text: `);\n}` });
      }
    }

    edits.sort((a, b) => b.pos - a.pos);
    for (const e of edits) src = src.slice(0, e.pos) + e.text + src.slice(e.pos + e.del);

    // ── 4. import ───────────────────────────────────────────────────────────
    const names = (m[1] + m[2]).split(",").map((s) => s.trim()).filter((n) => n && n !== "theme");
    const want = new Set(["useTheme", ...names]);
    if (lifted.length) want.add("type AppTheme");
    src = src.replace(importRe, `import { ${[...want].join(", ")} } from ${m[3]};`);

    if (src !== original) {
      filesChanged++;
      if (!dry) writeFileSync(file, src);
    }
    if (lifted.length) leftovers.push(`${file}: lifted ${lifted.map((l) => l.name).join(", ")}`);
  }
}
console.log(`${dry ? "[dry] " : ""}${filesChanged} files changed`);
for (const l of leftovers) console.log("  " + l);
