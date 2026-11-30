// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { themes } from "./theme";

const clientDir = fileURLToPath(new URL(".", import.meta.url));
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const themeCss = stripComments(readFileSync(`${clientDir}themes.css`, "utf8"));

interface Block { selectors: string[]; tokens: Record<string, string>; properties: Record<string, string> }

const blocks: Block[] = [...themeCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => {
  const declarations = [...body.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()] as const);
  return {
    selectors: selector.split(",").map((part) => part.trim()),
    tokens: Object.fromEntries(declarations.filter(([name]) => name.startsWith("--"))),
    properties: Object.fromEntries(declarations.filter(([name]) => !name.startsWith("--")))
  };
});

const themeBlock = (id: string) => blocks.find((block) => block.selectors.includes(`[data-theme="${id}"]`));
const scopeBlock = (id: string) => blocks.find((block) => block.selectors.includes(`[data-theme="${id}"] .topbar`));

const requiredTokens = [
  "ink", "surface", "surface-2", "surface-3",
  "text", "body", "text-2", "text-3", "muted",
  ...["mint", "cyan", "amber", "red", "blue", "violet"].flatMap((hue) => [hue, `${hue}-hi`, `${hue}-pale`]),
  "accent", "accent-hi",
  "line", "control-line", "tint", "overlay", "shade", "fill-1", "fill-2", "fill-3", "glow",
  "chrome", "chrome-text", "chrome-accent", "chrome-ok", "chrome-live", "chrome-warn", "chrome-bad",
  "unit-ems", "unit-police", "unit-fire", "unit-off",
  "font-ui", "font-mono", "font-mono-ui", "fs-floor"
].map((name) => `--${name}`);

type Rgb = [number, number, number];
const toRgb = (hex: string): Rgb => {
  const value = /^#([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!value) throw new Error(`Not a #rrggbb colour: ${hex}`);
  return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16)) as Rgb;
};
const channel = (value: number) => { const c = value / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const mixOver = (top: Rgb, bottom: Rgb, share: number): Rgb => top.map((c, i) => c * share + bottom[i] * (1 - share)) as Rgb;

/** Resolves a token to a colour, following var(--other) references from the scope outwards. */
const resolver = (...scopes: Record<string, string>[]) => {
  const lookup = (name: string, depth = 0): Rgb => {
    const raw = scopes.map((scope) => scope[`--${name}`]).find((value) => value !== undefined);
    if (raw === undefined || depth > 4) throw new Error(`Unresolved token --${name}`);
    const reference = /^var\(--([\w-]+)\)$/.exec(raw);
    return reference ? lookup(reference[1], depth + 1) : toRgb(raw);
  };
  return lookup;
};

const surfaces = ["ink", "surface", "surface-2", "surface-3"];
const textTokens = ["text", "body", "text-2", "text-3", "muted"];
const hues = ["mint", "cyan", "amber", "red", "blue", "violet", "accent"];
const hueTextTokens = hues.flatMap((hue) => [hue, `${hue}-hi`, `${hue}-pale`]).filter((name) => name !== "accent-pale");

describe("UI theme contract (themes.css)", () => {
  it("has exactly one block per registered theme, and no orphans", () => {
    const declared = blocks
      .flatMap((block) => block.selectors)
      .map((selector) => /^\[data-theme="([a-z]+)"\]$/.exec(selector)?.[1])
      .filter((id): id is string => id !== undefined);
    expect([...declared].sort()).toEqual(themes.map((theme) => theme.id).sort());
  });

  it("makes Aurora the fallback when no theme attribute is present", () => {
    expect(themeBlock("aurora")?.selectors).toContain(":root");
  });

  it.each(themes.map((theme) => [theme.id, theme] as const))("%s defines every token and its colour scheme", (id, theme) => {
    const block = themeBlock(id);
    expect(block, `${id} block`).toBeDefined();
    expect(requiredTokens.filter((token) => block!.tokens[token] === undefined), `${id} missing tokens`).toEqual([]);
    expect(block!.properties["color-scheme"]).toBe(theme.scheme);
  });

  it.each(themes.map((theme) => theme.id))("%s keeps every text and hue token at WCAG AA (4.5:1) on all surfaces", (id) => {
    const colour = resolver(themeBlock(id)!.tokens);
    const failures: string[] = [];
    for (const surface of surfaces) {
      for (const token of [...textTokens, ...hueTextTokens]) {
        const ratio = contrast(colour(token), colour(surface));
        if (ratio < 4.5) failures.push(`${token} on ${surface}: ${ratio.toFixed(2)}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it.each(themes.map((theme) => theme.id))("%s keeps text readable on a 12%% wash of each hue (callouts, badges, tinted rows)", (id) => {
    const colour = resolver(themeBlock(id)!.tokens);
    const failures: string[] = [];
    for (const hue of hues) {
      for (const base of ["ink", "surface", "surface-2"]) {
        const wash = mixOver(colour(hue), colour(base), 0.12);
        for (const token of [...textTokens, ...hueTextTokens.filter((name) => name.startsWith(hue))]) {
          const ratio = contrast(colour(token), wash);
          if (ratio < 4.5) failures.push(`${token} on ${hue} wash over ${base}: ${ratio.toFixed(2)}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it.each(themes.map((theme) => theme.id))("%s draws the border of a control at 3:1 on every surface (WCAG 1.4.11)", (id) => {
    const colour = resolver(themeBlock(id)!.tokens);
    const failures = surfaces
      .map((surface) => [surface, contrast(colour("control-line"), colour(surface))] as const)
      .filter(([, ratio]) => ratio < 3)
      .map(([surface, ratio]) => `control-line on ${surface}: ${ratio.toFixed(2)}`);
    expect(failures).toEqual([]);
  });

  it.each(themes.map((theme) => theme.id))("%s header text and highlight are readable on the header colour", (id) => {
    const colour = resolver(themeBlock(id)!.tokens);
    expect(contrast(colour("chrome-text"), colour("chrome"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colour("chrome-accent"), colour("chrome"))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(themes.map((theme) => theme.id))("%s keeps the state hues of the header distinguishable and readable on it", (id) => {
    const colour = resolver(themeBlock(id)!.tokens);
    const hues = ["chrome-ok", "chrome-live", "chrome-warn", "chrome-bad"];
    for (const hue of hues) expect(contrast(colour(hue), colour("chrome")), hue).toBeGreaterThanOrEqual(4.5);
    expect(new Set(hues.map((hue) => colour(hue).join(","))).size, "no two state hues may coincide").toBe(hues.length);
  });

  it.each(themes.map((theme) => theme.id))("%s renders the dark header scope readably (when it has one)", (id) => {
    const scope = scopeBlock(id);
    if (!scope) return;
    const colour = resolver(scope.tokens, themeBlock(id)!.tokens);
    const failures: string[] = [];
    for (const surface of surfaces) {
      for (const token of [...textTokens, "mint", "accent"]) {
        const ratio = contrast(colour(token), colour(surface));
        if (ratio < 4.5) failures.push(`${token} on ${surface}: ${ratio.toFixed(2)}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("registers a Finnish, Swedish and English description for every theme", async () => {
    const { messages } = await import("./messages");
    for (const theme of themes) {
      expect(Object.hasOwn(messages, theme.name), theme.name).toBe(true);
      expect(Object.hasOwn(messages, theme.description), theme.id).toBe(true);
    }
  });
});

describe("component stylesheets", () => {
  const stylesheets = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) return stylesheets(path);
    return entry.name.endsWith(".css") && entry.name !== "themes.css" ? [path] : [];
  });

  it("use theme tokens instead of colour literals, so every theme can restyle them", () => {
    const literal = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/gi;
    const offenders = stylesheets(clientDir.replace(/\/$/, "")).flatMap((file) => {
      const found = stripComments(readFileSync(file, "utf8")).match(literal) ?? [];
      return found.length ? [`${file.slice(clientDir.length)}: ${[...new Set(found)].slice(0, 4).join(", ")}`] : [];
    });
    expect(offenders).toEqual([]);
  });

  // A stray closing brace makes a browser read the next rule's selector as part of a broken rule and drop it,
  // silently, so every stylesheet must balance.
  it("close every block they open", () => {
    const unbalanced = stylesheets(clientDir.replace(/\/$/, "")).flatMap((file) => {
      let depth = 0;
      let line = 1;
      let firstStray = 0;
      for (const character of stripComments(readFileSync(file, "utf8"))) {
        if (character === "\n") line++;
        else if (character === "{") depth++;
        else if (character === "}" && --depth < 0 && !firstStray) firstStray = line;
      }
      return firstStray || depth !== 0 ? [`${file.slice(clientDir.length)}: ${firstStray ? `stray "}" near line ${firstStray}` : `${depth} block(s) left open`}`] : [];
    });
    expect(unbalanced).toEqual([]);
  });
});
