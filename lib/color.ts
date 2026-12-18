// sRGB <-> OKLCH conversion (OKLab, Björn Ottosson's formulas)
// Dominant color filtering computes perceptual distance in OKLab space

export interface Oklch {
  l: number; // 0..1 lightness
  c: number; // chroma
  h: number; // hue angle 0..360
}

interface Oklab {
  l: number;
  a: number;
  b: number;
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

function linearToOklab(r: number, g: number, b: number): Oklab {
  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return {
    l: 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  };
}

export function rgbToOklch(r: number, g: number, b: number): Oklch {
  const lab = linearToOklab(
    srgbToLinear(r / 255),
    srgbToLinear(g / 255),
    srgbToLinear(b / 255)
  );
  const c = Math.sqrt(lab.a * lab.a + lab.b * lab.b);
  let h = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { l: lab.l, c, h };
}

export function oklchToOklab({ l, c, h }: Oklch): Oklab {
  const rad = (h * Math.PI) / 180;
  return { l, a: c * Math.cos(rad), b: c * Math.sin(rad) };
}

/** Euclidean distance in OKLab space (hue wrap handled naturally by cartesian coords) */
export function oklchDistance(x: Oklch, y: Oklch): number {
  const a = oklchToOklab(x);
  const b = oklchToOklab(y);
  return Math.sqrt(
    (a.l - b.l) ** 2 + (a.a - b.a) ** 2 + (a.b - b.b) ** 2
  );
}

/** Dominant color match threshold: OKLab perceptual distance, 0.05 ≈ "close match"; tunable at the UI layer */
export const COLOR_MATCH_THRESHOLD = 0.05;
