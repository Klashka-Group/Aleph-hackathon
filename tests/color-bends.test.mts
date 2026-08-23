import assert from "node:assert/strict";
import test from "node:test";
import { normalizeColorPalette } from "../lib/color-bends.ts";

test("color bends normalizes valid hex colors and caps the shader palette", () => {
  const colors = normalizeColorPalette([
    "#A855F7",
    "#6437BD",
    "#fff",
    "#000000",
    "#123456",
    "#abcdef",
    "#112233",
    "#445566",
    "#778899",
  ]);

  assert.deepEqual(colors, [
    [168 / 255, 85 / 255, 247 / 255],
    [100 / 255, 55 / 255, 189 / 255],
    [1, 1, 1],
    [0, 0, 0],
    [18 / 255, 52 / 255, 86 / 255],
    [171 / 255, 205 / 255, 239 / 255],
    [17 / 255, 34 / 255, 51 / 255],
    [68 / 255, 85 / 255, 102 / 255],
  ]);
});

test("color bends ignores empty and malformed colors", () => {
  assert.deepEqual(normalizeColorPalette(["", "violet", "#12", "#A855F7"]), [
    [168 / 255, 85 / 255, 247 / 255],
  ]);
});
