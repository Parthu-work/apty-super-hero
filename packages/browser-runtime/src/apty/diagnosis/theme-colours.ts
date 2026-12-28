/** The colour arithmetic of the 5.x player's themes (`theme.palette.ts` and MUI's `darken` and `lighten`), on hex colours. */

type Rgb = readonly [number, number, number];

function rgbOf(colour: string): Rgb | undefined {
  const hex = /^#([0-9a-f]{3,8})$/i.exec(colour.trim())?.[1];
  if (!hex || hex.length === 5 || hex.length === 7) return undefined;
  const full =
    hex.length < 6 ? [...hex.slice(0, 3)].map((c) => c + c).join("") : hex;
  const at = (i: number) => Number.parseInt(full.slice(i, i + 2), 16);
  return [at(0), at(2), at(4)];
}

function luminance([r, g, b]: Rgb): number {
  const [x, y, z] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * x + 0.7152 * y + 0.0722 * z;
}

/** Undefined for a colour that is not written in hex. */
export function isLightColour(colour: string): boolean | undefined {
  const rgb = rgbOf(colour);
  return rgb && luminance(rgb) >= 0.5;
}

/** The colour moved that share of the way to black or white. */
export function blended(
  colour: string,
  towards: "black" | "white",
  share: number,
): string | undefined {
  const end = towards === "white" ? 255 : 0;
  const rgb = rgbOf(colour);
  return (
    rgb &&
    `#${rgb
      .map((v) =>
        Math.round(v + (end - v) * share)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`
  );
}

/** The WCAG contrast of two colours, 1 to 21. */
export function contrast(one: string, other: string): number | undefined {
  const [a, b] = [rgbOf(one), rgbOf(other)];
  if (!a || !b) return undefined;
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [
    number,
    number,
  ];
  return (high + 0.05) / (low + 0.05);
}

/** MUI's `getContrastText`: white from a contrast of 3, else black. */
export const readableOn = (background: string): "white" | "black" =>
  (contrast("#ffffff", background) ?? 0) >= 3 ? "white" : "black";
