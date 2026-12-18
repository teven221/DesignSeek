"use client";

import * as React from "react";

// Dominant color distribution (Billfish-style): canvas downsamples the thumbnail to 64x64 and buckets colors (4 bits/channel),
// rendering the top 5 buckets as a horizontal bar (width = share); hovering a block shows its hex value.
// Same-origin thumbnails avoid CORS; extraction failures are silent. Display only, does not affect the stored dominant color.
export function ColorDistribution({ src }: { src: string }) {
  const [colors, setColors] = React.useState<{ hex: string; ratio: number }[]>([]);

  React.useEffect(() => {
    let cancelled = false;
    setColors([]);
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      try {
        const SIZE = 64;
        const canvas = document.createElement("canvas");
        canvas.width = SIZE;
        canvas.height = SIZE;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, SIZE, SIZE);
        const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
        const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 128) continue; // skip transparent pixels
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
          const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
          e.n += 1;
          e.r += r;
          e.g += g;
          e.b += b;
          buckets.set(key, e);
        }
        let total = 0;
        for (const e of buckets.values()) total += e.n;
        if (total === 0) return;
        const hex = (n: number) => Math.round(n).toString(16).padStart(2, "0");
        const top = [...buckets.values()]
          .sort((a, b) => b.n - a.n)
          .slice(0, 5)
          .map((e) => ({
            hex: `#${hex(e.r / e.n)}${hex(e.g / e.n)}${hex(e.b / e.n)}`,
            ratio: e.n / total,
          }));
        if (!cancelled) setColors(top);
      } catch {
        // Fail silently (no color bar)
      }
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);

  if (colors.length === 0) return null;
  return (
    <div
      className="flex h-4 w-full overflow-hidden rounded-xs border border-border"
      aria-label="主色分布"
    >
      {colors.map((c) => (
        <div
          key={c.hex}
          style={{ background: c.hex, width: `${c.ratio * 100}%` }}
          title={`${c.hex}（${Math.round(c.ratio * 100)}%）`}
        />
      ))}
    </div>
  );
}
