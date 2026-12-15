// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { themes } from "../../theme";

const dir = fileURLToPath(new URL(".", import.meta.url));
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");
const themeCss = strip(readFileSync(`${dir}../../themes.css`, "utf8"));
const floodCss = strip(readFileSync(`${dir}flood.css`, "utf8"));

type Rgb = [number, number, number];

const tokensOf = (themeId: string): Record<string, string> => {
  const blocks = [...themeCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const own = blocks.find(([, selector]) => selector.split(",").some((part) => part.trim() === `[data-theme="${themeId}"]`));
  if (!own) throw new Error(`No block for theme ${themeId}`);
  return Object.fromEntries([...own[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
};

const toRgb = (hex: string): Rgb => {
  const value = /^#([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!value) throw new Error(`Not a #rrggbb colour: ${hex}`);
  return [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16)) as Rgb;
};
const channel = (value: number): number => { const c = value / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]: Rgb): number => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a: Rgb, b: Rgb): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** `color-mix(in srgb, top share, bottom)`. */
const mix = (top: Rgb, bottom: Rgb, share: number): Rgb => top.map((c, i) => c * share + bottom[i] * (1 - share)) as Rgb;

const resolve = (tokens: Record<string, string>, name: string, depth = 0): Rgb => {
  const raw = tokens[`--${name}`];
  if (raw === undefined || depth > 4) throw new Error(`Unresolved token --${name}`);
  const reference = /^var\(--([\w-]+)\)$/.exec(raw);
  return reference ? resolve(tokens, reference[1], depth + 1) : toRgb(raw);
};

/** How much of the heat-map's colour the cell may carry at most, read from the rule itself so that the test follows the CSS. */
const strength = ((): number => {
  const rule = /\.fl-cell\s*\{([^}]*)\}/.exec(floodCss)?.[1] ?? "";
  const shares = [...rule.matchAll(/\*\s*(\d+)%/g)].map(([, percent]) => Number(percent) / 100);
  if (shares.length !== 2 || shares[0] !== shares[1]) throw new Error("The heat-map rule is not the one this test reads");
  return shares[0];
})();

describe("flood matrix heat-map", () => {
  it.each(themes.map((theme) => [theme.id] as const))("keeps the text of a cell at a contrast of 4.5 or more over the whole range of the tint, in %s", (id) => {
    const tokens = tokensOf(id);
    const [mint, red, surface, text] = ["mint", "red", "surface-2", "text"].map((name) => resolve(tokens, name));
    for (let step = 0; step <= 20; step += 1) {
      const v = step / 20;
      const background = mix(mint, mix(red, surface, (1 - v) * strength), v * strength);
      expect(contrast(text, background), `${id} at ${Math.round(v * 100)} %`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps the tint light, as the contrast above relies on it", () => {
    expect(strength).toBeLessThanOrEqual(0.3);
  });
});
