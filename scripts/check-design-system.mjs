import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (file) => readFileSync(path.join(root, file), "utf8");
const css = read("app/globals.css");
const palette = new Map(Array.from(css.matchAll(/^\s*--([\w-]+):\s*(#[\da-f]{6});/gim), ([, name, value]) => [name, value.toLowerCase()]));
const violations = [];

// In UI source, use semantic utilities. Category identifiers have a separate
// palette in lib/category-colors.ts, and standalone surfaces are checked below.
const literalColor = /(?:^|[\s:"'\[])#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(/i;
const utilityColor = /(?:^|[\s:!])(?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|outline|from|via|to|fill|stroke|shadow|divide|decoration|accent|caret|placeholder)-(?:black|white|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?=-\d|[\s/'"!]|$)/;
const legacyCard = /(?:^|\s)card(?:\s|$)/;

function checkUiFile(file) {
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
  function visit(node) {
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
      const value = node.text;
      const rule = value === undefined ? null :
        utilityColor.test(value) || literalColor.test(value) ? "use a semantic color or elevation token" :
          ts.isJsxAttribute(node.parent) && node.parent.name.getText(source) === "className" && legacyCard.test(value) ? "use surface-card" : null;
      // The browser theme-color is standalone and must match the canvas token.
      const viewportColor = file === "app/layout.tsx" && ts.isPropertyAssignment(node.parent) &&
        node.parent.name.getText(source) === "themeColor" && value?.toLowerCase() === color("canvas");
      if (rule && !viewportColor) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        violations.push(`${file}:${line + 1} ${rule}`);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}

function color(name) {
  const value = palette.get(name);
  assert.ok(value, `Missing design token --${name}`);
  return value;
}

function luminance(hex) {
  const channels = hex.slice(1).match(/../g).map((part) => {
    const channel = parseInt(part, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

for (const directory of ["app", "components"]) {
  for (const file of readdirSync(path.join(root, directory), { recursive: true })) {
    if (/\.tsx?$/.test(file)) checkUiFile(`${directory}/${file.split(path.sep).join("/")}`);
  }
}

for (const [foreground, background, minimum = 4.5] of [
  ["ink", "surface"], ["ink-muted", "surface-muted"], ["ink-muted", "canvas"],
  ["brand-foreground", "brand"], ["brand-foreground", "brand-hover"],
  ["brand-ink", "brand-soft"], ["brand-ink", "accent", 3],
  ["accent-foreground", "accent"], ["accent-foreground", "accent-hover"],
  ["on-status", "status-danger-text"], ["on-status", "status-danger-hover"],
  ["on-status", "status-warning-text"], ["on-status", "status-wholesale-text"],
  ...["success", "warning", "danger", "info", "wholesale"].map((tone) => [`status-${tone}-text`, `status-${tone}-bg`]),
  ["control-border", "surface-muted", 3], ["paper-ink", "paper"], ["camera-ink", "camera"],
]) {
  const first = luminance(color(foreground));
  const second = luminance(color(background));
  const ratio = (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
  if (ratio < minimum) violations.push(`--${foreground} on --${background} has ${ratio.toFixed(2)}:1 contrast, expected ${minimum}:1`);
}

const manifest = JSON.parse(read("public/manifest.webmanifest"));
const desktop = read("electron/main.ts");
const standaloneColors = [
  ["app/layout.tsx themeColor", read("app/layout.tsx").match(/themeColor: "(#[\da-f]+)"/i)?.[1], "canvas"],
  ["electron/main.ts backgroundColor", desktop.match(/backgroundColor: "(#[\da-f]+)"/i)?.[1], "canvas"],
  ["Windows title bar", desktop.match(/titleBarOverlay:\s*\{\s*color: "(#[\da-f]+)"/i)?.[1], "canvas"],
  ["Windows title bar symbols", desktop.match(/symbolColor: "(#[\da-f]+)"/i)?.[1], "ink"],
  ["manifest background_color", manifest.background_color, "canvas"],
  ["manifest theme_color", manifest.theme_color, "canvas"],
  ["app/icon.svg fill", read("app/icon.svg").match(/<rect[^>]*fill="(#[\da-f]+)"/i)?.[1], "brand"],
];
for (const [label, value, token] of standaloneColors) {
  if (value?.toLowerCase() !== color(token)) violations.push(`${label} must match --${token}`);
}
const offline = read("public/sw.js");
for (const token of ["canvas", "surface", "ink", "ink-muted", "brand-soft", "brand-ink", "accent", "accent-hover", "accent-foreground"]) {
  if (!offline.toLowerCase().includes(color(token))) violations.push(`public/sw.js must match --${token}`);
}

if (violations.length) {
  console.error(violations.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Design tokens, interface contrast and standalone colors passed.");
}
