// Brand mark (Billfish logo style): organic curve graphic + bold solid text.
// The graphic is a gradient thick ring (abstracted magnifier, thicker bottom-left) with a round-cap handle, drawn in one stroke;
// gradient ends reference semantic tokens (--accent / --accent-hover) so theme changes propagate automatically;
// text is bold foreground color without gradient, mirroring Billfish.
export function BrandMark() {
  return (
    <div className="flex select-none items-center gap-3">
      <svg width="34" height="34" viewBox="0 0 46 46" aria-hidden="true">
        <defs>
          {/* userSpaceOnUse: ring and handle share one gradient coordinate space, so the join is continuous */}
          <linearGradient
            id="brand-grad"
            gradientUnits="userSpaceOnUse"
            x1="16"
            y1="3"
            x2="22"
            y2="46"
          >
            <stop offset="0" style={{ stopColor: "var(--accent-hover)" }} />
            <stop offset="1" style={{ stopColor: "var(--accent)" }} />
          </linearGradient>
        </defs>
        {/* Thick ring: offset inner/outer circles vary the thickness (thicker bottom-left) for an organic feel */}
        <path
          fill="url(#brand-grad)"
          fillRule="evenodd"
          d="M3 22 a19 19 0 1 1 38 0 a19 19 0 1 1 -38 0 Z M13.5 19.5 a10.5 10.5 0 1 0 21 0 a10.5 10.5 0 1 0 -21 0 Z"
        />
        {/* Handle: round-cap bar from the ring's bottom-right, same gradient */}
        <path
          d="M33.5 33.5 L43 43"
          stroke="url(#brand-grad)"
          strokeWidth="8.5"
          strokeLinecap="round"
        />
      </svg>
      <span className="text-[16px] font-extrabold tracking-tight text-foreground">
        DesignSeek
      </span>
    </div>
  );
}
