export function Logo({ className = "h-8" }: { className?: string }) {
  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <div className="w-8 h-8 rounded-lg bg-slate-900 dark:bg-white flex items-center justify-center shrink-0">
        <span className="text-[15px] font-extrabold tracking-tight text-white dark:text-slate-950 leading-none">
          b
        </span>
      </div>
      <div className="flex flex-col leading-none">
        <span className="text-[18px] font-extrabold tracking-[-0.04em] text-ink">
          bro<span className="text-primary">.uz</span>
        </span>
        <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-ink-secondary mt-0.5">
          Store
        </span>
      </div>
    </div>
  );
}
