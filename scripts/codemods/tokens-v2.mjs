#!/usr/bin/env node
/**
 * Codemod: legacy colour classes → @foodo/tokens v2 (light + dark).
 *
 *   node scripts/codemods/tokens-v2.mjs [--dry] <dir|file> ...
 *
 * Re-run it on any branch cut before the Foodo rebrand: it is idempotent.
 *
 * What it does, per string literal (so a rule can see the other classes on
 * the same element):
 *
 *   purple-*   → leaf-*      but solid fills (bg-purple-500…) → bg-brand
 *   black-*    → ink-*       but bg-black-900 + text-white → bg-inverse text-on-inverse,
 *                            and bg-black-900/50 (scrims) → bg-scrim/50
 *   cinnabar-* → pepper-*    but solid fills → bg-danger
 *   viridian-* → success-*   but solid fills with white text → bg-brand
 *   dixie-*    → saffron-*   gold → saffron / accent
 *   gray/red/green/amber/blue… (stray Tailwind defaults) → the matching Foodo scale
 *   bg-white   → bg-surface  except toggle knobs and translucent overlays
 *   min-h-screen bg-black-50 → bg-canvas (page ground)
 *   brand hex in arbitrary values (text-[#12271F]…) → tokens
 */
import { readFileSync, writeFileSync, statSync, readdirSync } from "node:fs";
import { join, extname } from "node:path";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const roots = args.filter((a) => !a.startsWith("--"));
if (!roots.length) {
  console.error("usage: tokens-v2.mjs [--dry] <dir|file> ...");
  process.exit(1);
}

const EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"]);
const SKIP_DIRS = new Set(["node_modules", ".next", ".turbo", "dist", ".expo"]);

function walk(p, out) {
  const st = statSync(p);
  if (st.isDirectory()) {
    for (const e of readdirSync(p)) if (!SKIP_DIRS.has(e)) walk(join(p, e), out);
  } else if (EXT.has(extname(p))) out.push(p);
  return out;
}

// ── Scale maps ───────────────────────────────────────────────────────────────
const HUE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
const INK_STEPS = [25, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const nearest = (n, steps) => steps.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));

const SCALE_MAP = {
  purple: "leaf",
  black: "ink",
  cinnabar: "pepper",
  viridian: "success",
  dixie: "saffron",
  gold: "saffron",
  gray: "ink", slate: "ink", zinc: "ink", neutral: "ink", stone: "ink",
  red: "pepper", rose: "pepper",
  green: "success", emerald: "success", teal: "success", lime: "success",
  amber: "saffron", yellow: "saffron", orange: "saffron",
  blue: "info", sky: "info", indigo: "info",
};

const PROPS =
  "bg|text|border(?:-[trblxy])?|ring|ring-offset|from|via|to|fill|stroke|divide|outline|placeholder|shadow|accent|caret|decoration";

// variant prefixes (hover:, md:, group-hover:, data-[x]:, [&>svg]:) + optional !
const VARIANTS = String.raw`((?:[\w\-\[\]&>=.()/*~+#]+?:)*)(!?)`;
const OLD_SCALES = Object.keys(SCALE_MAP).join("|");
const CLASS_RE = new RegExp(
  String.raw`(?<![\w\-/\[])${VARIANTS}(${PROPS})-(${OLD_SCALES})(?:-(\d{2,3}))?(\/[\d.]+|\/\[[^\]]+\])?(?![\w\-\[])`,
  "g",
);

const ARBITRARY_HEX = {
  "#12271f": { text: "ink-900", bg: "inverse", border: "ink-900" },
  "#0d5c45": { text: "leaf-700", bg: "brand", border: "leaf-700", ring: "leaf-700", "ring-offset": "leaf-700" },
  "#0a4836": { text: "leaf-800", bg: "leaf-800", border: "leaf-800", ring: "leaf-800", "ring-offset": "leaf-800", hoverBg: "brand-hover" },
  "#1f8a66": { text: "leaf-500", bg: "leaf-500", border: "leaf-500" },
  "#f5b52e": { text: "saffron-500", bg: "accent", border: "saffron-500", ring: "saffron-500" },
  "#dcefe6": { bg: "leaf-100" },
  "#9e9e9e": { bg: "ink-400", text: "ink-400" },
  "#f8f3e8": { bg: "canvas", text: "ink-50" },
  "#e3ddcf": { border: "ink-200", bg: "ink-200" },
  "#4b5d55": { text: "ink-600" },
};
const ARB_RE = /(?<![\w\-/])((?:[\w\-\[\]&>=:]+?:)*)(!?)(bg|text|border|ring|ring-offset)-\[(#[0-9a-fA-F]{6})\](?![\w\-\[])/g;

const isSolidStep = (n) => n >= 500;
const isInteractive = (variants) => /(^|:)(hover|focus|focus-visible|active|group-hover|peer-hover):$/.test(variants);

function mapClass(full, variants, bang, prop, scale, stepStr, opacity, ctx) {
  const target = SCALE_MAP[scale];
  const step = stepStr ? Number(stepStr) : undefined;
  const op = opacity ?? "";
  const out = (cls) => `${variants}${bang}${cls}`;
  const hover = isInteractive(variants);
  const pressed = /(^|:)active:$/.test(variants);

  // gold has a DEFAULT (the Saffron accent)
  if (scale === "gold" && step === undefined) {
    return out(prop === "bg" ? `bg-accent${op}` : `${prop}-saffron-500${op}`);
  }
  if (step === undefined) return full; // e.g. bg-black (Tailwind's #000), leave it

  // ── Solid fills ───────────────────────────────────────────────────────────
  if (prop === "bg" && !op) {
    if (scale === "purple" && (step >= 500 || (hover && step >= 400))) {
      return out(pressed ? "bg-brand-active" : hover ? "bg-brand-hover" : "bg-brand");
    }
    if ((scale === "cinnabar" || scale === "red") && (step >= 500 || (hover && step >= 400))) {
      return out(hover ? "bg-danger-hover" : "bg-danger");
    }
    if ((scale === "viridian" || scale === "green" || scale === "emerald") && step >= 500 && ctx.hasWhiteText) {
      return out(hover ? "bg-brand-hover" : "bg-brand");
    }
    if (scale === "black" && step >= 800 && ctx.hasWhiteText) {
      return out(hover ? "bg-inverse-hover" : "bg-inverse");
    }
    if (scale === "black" && step >= 700 && hover && ctx.hasInverse) {
      return out("bg-inverse-hover");
    }
    if (scale === "black" && step === 50 && ctx.isPage && !variants) {
      return out("bg-canvas");
    }
  }
  if (prop === "bg" && op && scale === "black" && step >= 800) {
    return out(`bg-scrim${op}`); // overlays behind sheets: always dark
  }
  if (prop === "bg" && /^\/\[/.test(op) && scale === "purple") {
    return out(`bg-brand${op}`);
  }
  if ((scale === "cinnabar" || scale === "red") && prop === "bg" && /^\/\d/.test(op) && step >= 500 && hover) {
    return out("bg-danger-hover");
  }

  const steps = target === "ink" ? INK_STEPS : HUE_STEPS;
  let s = step;
  if (!steps.includes(s)) s = nearest(s, steps);
  return out(`${prop}-${target}-${s}${op}`);
}

function transformLiteral(str) {
  if (!/(purple|black|cinnabar|viridian|dixie|gold|gray|slate|zinc|neutral|stone|red|rose|green|emerald|teal|lime|amber|yellow|orange|blue|sky|indigo)-|bg-white|-\[#/.test(str)) {
    return str;
  }
  const hasWhiteText = /(?<![\w\-:])text-white(?![\w\-/])/.test(str);
  const hasDarkSolid = /(?<![\w\-:])bg-black-(800|900|950)(?![\w\-/])/.test(str);
  const ctx = {
    hasWhiteText,
    hasInverse: hasDarkSolid && hasWhiteText,
    isPage: /\bmin-h-(screen|\[100dvh\]|dvh)\b/.test(str),
  };

  let s = str.replace(CLASS_RE, (full, variants, bang, prop, scale, step, opacity) =>
    mapClass(full, variants, bang, prop, scale, step, opacity, ctx),
  );

  // Inverse surfaces carry their own text colour.
  if (ctx.hasInverse) {
    s = s.replace(/(?<![\w\-:])text-white(?![\w\-/])/g, "text-on-inverse");
  }

  // bg-white → bg-surface, except knobs (absolute + rounded-full) and translucency.
  const isKnob = /\babsolute\b/.test(s) && /\brounded-full\b/.test(s) && /\b[wh]-(3|3\.5|4|5)\b/.test(s);
  if (!isKnob) {
    s = s.replace(/(?<![\w\-/\[])((?:[\w\-\[\]&>=:]+?:)*)(!?)bg-white(?![\w\-/\[])/g, "$1$2bg-surface");
  }

  s = s.replace(ARB_RE, (full, variants, bang, prop, hex) => {
    const m = ARBITRARY_HEX[hex.toLowerCase()];
    if (!m) return full;
    const hover = isInteractive(variants);
    if (prop === "bg" && hover && m.hoverBg) return `${variants}${bang}bg-${m.hoverBg}`;
    const t = m[prop];
    return t ? `${variants}${bang}${prop}-${t}` : full;
  });
  return s;
}

// String literals: "…", '…', `…` (template literals kept whole so nested
// conditionals share context). Comments are left alone.
const LITERAL_RE = /`(?:\\[\s\S]|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;

let changedFiles = 0;
let changes = 0;
for (const root of roots) {
  for (const file of walk(root, [])) {
    const src = readFileSync(file, "utf8");
    const next = src.replace(LITERAL_RE, (lit) => {
      if (lit.startsWith("//") || lit.startsWith("/*")) return lit;
      const out = transformLiteral(lit);
      if (out !== lit) changes++;
      return out;
    });
    if (next !== src) {
      changedFiles++;
      if (!dry) writeFileSync(file, next);
    }
  }
}
console.log(`${dry ? "[dry] " : ""}${changes} literals changed in ${changedFiles} files`);
