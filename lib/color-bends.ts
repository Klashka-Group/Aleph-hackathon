export const MAX_COLOR_BENDS_COLORS = 8;

export type NormalizedColor = [number, number, number];

export function normalizeColorPalette(colors: string[]): NormalizedColor[] {
  return colors
    .filter((color) => /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(color.trim()))
    .slice(0, MAX_COLOR_BENDS_COLORS)
    .map((color) => {
      const hex = color.trim().slice(1);
      const expanded = hex.length === 3
        ? hex.split("").map((value) => value + value).join("")
        : hex;

      return [
        Number.parseInt(expanded.slice(0, 2), 16) / 255,
        Number.parseInt(expanded.slice(2, 4), 16) / 255,
        Number.parseInt(expanded.slice(4, 6), 16) / 255,
      ];
    });
}
