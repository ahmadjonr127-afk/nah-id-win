export function Logo({ className = "h-8" }: { className?: string }) {
  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <div className="relative w-9 h-9 rounded-xl bg-gradient-to-br from-[#0062FF] via-[#0052D4] to-[#0A2566] flex items-center justify-center shadow-md shadow-blue-600/25 shrink-0 border border-white/15">
        <svg viewBox="0 0 32 32" className="w-5 h-5 text-white" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 3v26M5 9.5l22 13M27 9.5l-22 13" stroke="white" strokeWidth="1.9" opacity="0.9" />
          <polygon points="16,9 22,12.5 22,19.5 16,23 10,19.5 10,12.5" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="1.5" />
        </svg>
      </div>
      <div className="flex flex-col leading-none">
        <span className="text-[19px] font-extrabold tracking-[-0.03em] text-ink">
          bro<span className="text-primary">.uz</span>
        </span>
        <span className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-ink-secondary mt-0.5">
          Tech &amp; Manga
        </span>
      </div>
    </div>
  );
}
