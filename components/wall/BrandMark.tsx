// 品牌标识（参照 Billfish logo 风格）：无底板的有机曲线图形 + 纯色粗壮文字。
// 图形 = 渐变粗环（放大镜的抽象化，左下厚右上细收）+ 圆头柄，一笔浑然；
// 渐变两端引用语义 token（--accent / --accent-hover），改主题色自动跟随；
// 文字为纯 foreground 色粗体（不用渐变，与 Billfish 同构）。
export function BrandMark() {
  return (
    <div className="flex select-none items-center gap-3">
      <svg width="34" height="34" viewBox="0 0 46 46" aria-hidden="true">
        <defs>
          {/* userSpaceOnUse：环与柄共用同一渐变坐标系，衔接处颜色连续不分段 */}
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
        {/* 粗环：内外圆偏心产生厚度变化（左下厚、右上细），有机曲线感 */}
        <path
          fill="url(#brand-grad)"
          fillRule="evenodd"
          d="M3 22 a19 19 0 1 1 38 0 a19 19 0 1 1 -38 0 Z M13.5 19.5 a10.5 10.5 0 1 0 21 0 a10.5 10.5 0 1 0 -21 0 Z"
        />
        {/* 柄：圆头粗棒从环右下甩出，与环同渐变 */}
        <path
          d="M33.5 33.5 L43 43"
          stroke="url(#brand-grad)"
          strokeWidth="8.5"
          strokeLinecap="round"
        />
      </svg>
      <span className="text-[16px] font-extrabold tracking-tight text-foreground">
        DesginSeek
      </span>
    </div>
  );
}
