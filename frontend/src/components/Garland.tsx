const DOT_COLORS = ["#F59E0B", "#E11D48", "#10B981", "#3B82F6", "#F97316"];

/**
 * Refined minimalist micro-LED holiday accent bar integrated flush inside the header edge.
 * Never overlaps page titles, filters, or product cards.
 */
export function Garland() {
  const count = 28;
  return (
    <div
      className="relative w-full h-[3px] overflow-hidden pointer-events-none select-none bg-slate-900/5 dark:bg-white/5"
      aria-hidden="true"
    >
      <div className="w-full h-full flex items-center justify-around px-2">
        {Array.from({ length: count }).map((_, i) => {
          const color = DOT_COLORS[i % DOT_COLORS.length];
          const delay = `${((i * 0.23) % 2.8).toFixed(2)}s`;
          const dur = `${(2.2 + ((i * 0.19) % 1.4)).toFixed(2)}s`;
          return (
            <span
              key={i}
              className="garland-bulb-group w-1.5 h-1.5 rounded-full shrink-0"
              style={{
                backgroundColor: color,
                boxShadow: `0 0 6px ${color}`,
                animationDelay: delay,
                animationDuration: dur,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
