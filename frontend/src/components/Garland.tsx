const BULB_PALETTE = [
  { core: "#FFFBEB", glow: "rgba(251, 191, 36, 0.72)", body: "#F59E0B", top: "#FDE68A" }, // warm gold
  { core: "#FFE4E6", glow: "rgba(251, 113, 133, 0.68)", body: "#E11D48", top: "#FDA4AF" }, // ruby red
  { core: "#ECFDF5", glow: "rgba(52, 211, 153, 0.66)", body: "#059669", top: "#6EE7B7" }, // emerald
  { core: "#E0F2FE", glow: "rgba(56, 189, 248, 0.70)", body: "#006BFF", top: "#7DD3FC" }, // sapphire blue
  { core: "#FFF7ED", glow: "rgba(251, 146, 60, 0.68)", body: "#EA580C", top: "#FDBA74" }, // cozy amber
];

/**
 * Ultra-crisp realistic scalloped holiday string-light garland spanning 100% viewport width.
 * The drooping dark braided cord scales fluidly via SVG, while every socket, glass teardrop
 * bulb, filament core, specular glint, and halo renders in HTML so proportions stay razor-sharp
 * (zero stretching) on every screen from 360px phones to 2560px ultrawide monitors!
 */
export function Garland() {
  const swags = 8;
  const segW = 100 / swags;
  const vw = 1000;
  const svgSegW = vw / swags;
  const topY = 2;
  const ctrlY = 22;

  const pathParts: string[] = [`M 0 ${topY}`];
  const bulbs: Array<{ leftPct: number; topPx: number; colorIdx: number; delay: string; dur: string }> = [];

  for (let i = 0; i < swags; i++) {
    const x0 = i * svgSegW;
    const x1 = x0 + svgSegW;
    const midX = (x0 + x1) / 2;
    pathParts.push(`Q ${midX} ${ctrlY} ${x1} ${topY}`);

    // 3 bulbs per swag (24 evenly spaced bulbs across full viewport)
    for (const t of [0.2, 0.5, 0.8]) {
      const omt = 1 - t;
      const by = omt * omt * topY + 2 * omt * t * ctrlY + t * t * topY;
      const idx = bulbs.length;
      bulbs.push({
        leftPct: i * segW + t * segW,
        topPx: by,
        colorIdx: idx % BULB_PALETTE.length,
        delay: `${((idx * 0.31) % 3.0).toFixed(2)}s`,
        dur: `${(2.3 + ((idx * 0.27) % 1.5)).toFixed(2)}s`,
      });
    }
  }

  const wireD = pathParts.join(" ");

  return (
    <div
      className="relative w-full h-[30px] overflow-visible pointer-events-none select-none -mb-[26px] z-30"
      aria-hidden="true"
    >
      {/* Smooth drooping braided wire */}
      <svg
        viewBox={`0 0 ${vw} 26`}
        preserveAspectRatio="none"
        className="w-full h-[26px] block overflow-visible"
      >
        <path
          d={wireD}
          transform="translate(0, 1.5)"
          fill="none"
          stroke="rgba(15, 23, 42, 0.2)"
          strokeWidth="2.4"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={wireD}
          fill="none"
          stroke="#1E293B"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>

      {/* Non-stretched, razor-sharp glass teardrop bulbs anchored flush on the wire */}
      {bulbs.map((b, i) => {
        const pal = BULB_PALETTE[b.colorIdx];
        return (
          <div
            key={i}
            className="garland-bulb-group absolute -translate-x-1/2 flex flex-col items-center"
            style={{
              left: `${b.leftPct}%`,
              top: `${b.topPx - 1}px`,
              animationDelay: b.delay,
              animationDuration: b.dur,
            }}
          >
            {/* Dark metallic socket gripping the wire */}
            <span className="w-[6px] h-[5px] rounded-[1.5px] bg-gradient-to-b from-slate-700 to-slate-900 border border-slate-600/60 shadow-sm" />
            {/* Radial soft light halo */}
            <span
              className="garland-halo absolute top-[2px] w-[26px] h-[26px] rounded-full pointer-events-none"
              style={{
                background: `radial-gradient(circle, ${pal.core} 0%, ${pal.glow} 38%, transparent 72%)`,
              }}
            />
            {/* Glass teardrop bulb */}
            <span
              className="relative w-[8.5px] h-[12.5px] -mt-[0.5px] rounded-t-[40%] rounded-b-[58%] shadow-sm"
              style={{
                background: `radial-gradient(circle at 50% 35%, ${pal.core} 0%, ${pal.top} 32%, ${pal.body} 88%)`,
                boxShadow: `0 2px 9px ${pal.glow}`,
              }}
            >
              {/* Tiny white specular glass highlight */}
              <span className="absolute top-[2.5px] left-[2px] w-[2px] h-[3.2px] rounded-full bg-white/90 rotate-12" />
            </span>
          </div>
        );
      })}
    </div>
  );
}
