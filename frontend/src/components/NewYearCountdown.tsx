import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";

interface Props {
  targetIso?: string;
}

export function NewYearCountdown({ targetIso = "2027-01-01T00:00:00+05:00" }: Props) {
  const { t } = useTranslation();
  const [timeLeft, setTimeLeft] = useState<{ d: number; h: number; m: number; s: number; done: boolean }>({
    d: 0,
    h: 0,
    m: 0,
    s: 0,
    done: false,
  });

  useEffect(() => {
    const targetMs = new Date(targetIso).getTime();
    const tick = () => {
      const nowMs = Date.now();
      const diff = targetMs - nowMs;
      if (Number.isNaN(targetMs) || diff <= 0) {
        setTimeLeft({ d: 0, h: 0, m: 0, s: 0, done: true });
        return;
      }
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      setTimeLeft({ d, h, m, s, done: false });
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [targetIso]);

  if (timeLeft.done) {
    return (
      <div className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#059669] to-[#006BFF] px-4 py-1.5 text-xs sm:text-sm font-bold text-white shadow-sm">
        <Sparkles className="w-4 h-4 text-amber-300" />
        <span>{t("ny_greeting")}</span>
      </div>
    );
  }

  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <div className="inline-flex items-center gap-2 sm:gap-3 rounded-xl bg-surface/90 border border-line px-3 py-1.5 shadow-sm">
      <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-bold text-ink">
        <Sparkles className="w-3.5 h-3.5 text-gold shrink-0" />
        <span className="hidden md:inline">{t("ny_countdown_title")}:</span>
      </div>
      <div className="flex items-center gap-1 text-[11px] sm:text-xs font-extrabold tabular-nums">
        <span className="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary">
          {timeLeft.d} {t("days")}
        </span>
        <span className="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary">
          {pad(timeLeft.h)}:{pad(timeLeft.m)}:{pad(timeLeft.s)}
        </span>
      </div>
    </div>
  );
}
