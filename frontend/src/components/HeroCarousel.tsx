import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ChevronLeft, ChevronRight, ShieldCheck, Sparkles, Truck, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { assetUrl, pickText } from "../lib/format";
import { Lang, Slide } from "../types";

export function HeroCarousel({ slides }: { slides: Slide[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const count = slides.length;
  const active = slides[index % Math.max(1, count)];

  useEffect(() => {
    if (count <= 1 || paused) return;
    const id = window.setInterval(() => {
      if (!document.hidden) {
        setIndex((i) => (i + 1) % count);
      }
    }, 6500);
    return () => clearInterval(id);
  }, [count, paused]);

  const prev = () => setIndex((i) => (i - 1 + count) % count);
  const next = () => setIndex((i) => (i + 1) % count);

  if (!active) {
    return (
      <div className="w-full h-[350px] sm:h-[420px] lg:h-[460px] rounded-3xl bg-muted animate-pulse" />
    );
  }

  return (
    <section
      aria-label="Hero Carousel"
      className="relative w-full h-[360px] sm:h-[420px] lg:h-[470px] rounded-3xl overflow-hidden shadow-glass select-none bg-[#060C1B] border border-white/10"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchStartX.current;
        if (Math.abs(dx) > 45) {
          if (dx < 0) next();
          else prev();
        }
        touchStartX.current = null;
      }}
    >
      {/* Atmospheric ambient mesh backdrop */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_75%_65%_at_18%_25%,rgba(0,98,255,0.48),transparent_62%),radial-gradient(ellipse_60%_55%_at_86%_22%,rgba(124,58,237,0.34),transparent_60%),radial-gradient(ellipse_55%_50%_at_72%_95%,rgba(225,29,72,0.28),transparent_60%)]" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.4) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
        }}
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={active.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.36, ease: "easeOut" }}
          className="absolute inset-0 grid grid-cols-1 sm:grid-cols-12 items-center"
        >
          {/* Editorial copy column */}
          <div className="relative z-10 sm:col-span-7 h-full flex flex-col justify-center px-6 sm:px-11 lg:px-16">
            <div className="max-w-xl space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/12 backdrop-blur-md border border-white/20 px-3.5 py-1 text-[11px] font-extrabold text-amber-200 uppercase tracking-widest">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>{pickText(active.title, lang)}</span>
              </div>

              <h1 className="text-2xl sm:text-3xl lg:text-[38px] font-extrabold text-white leading-[1.14] tracking-[-0.025em] drop-shadow-sm">
                {pickText(active.subtitle, lang)}
              </h1>

              {/* Micro feature strip */}
              <div className="hidden sm:flex flex-wrap items-center gap-3 text-[11.5px] font-semibold text-white/80 pt-0.5">
                <span className="inline-flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-sky-300" /> {t("hero.delivery_4h")}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" /> {t("hero.pay_3ds")}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-amber-300" /> {t("hero.installment_0")}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to={active.cta_link || "/catalog"}
                  className="inline-flex items-center gap-2 rounded-2xl bg-white hover:bg-amber-300 text-slate-950 font-extrabold text-sm px-6 py-3.5 transition-all active:scale-95 shadow-xl shadow-black/25"
                >
                  <span>{pickText(active.cta_label, lang)}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/catalog?product_type=manga"
                  className="inline-flex items-center gap-2 rounded-2xl bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/20 text-white font-bold text-sm px-5 py-3.5 transition-colors"
                >
                  {t("hero.manga_jjk")}
                </Link>
              </div>
            </div>
          </div>

          {/* Crisp framed visual card */}
          <div className="hidden sm:flex sm:col-span-5 h-full items-center justify-center p-6 lg:p-8 pr-10 lg:pr-14">
            <div className="relative w-full max-w-[350px] h-[310px] lg:h-[375px]">
              <div className="absolute -inset-2 rounded-[28px] bg-gradient-to-tr from-sky-500/40 via-indigo-500/30 to-rose-500/40 blur-xl opacity-70" />
              <div className="relative w-full h-full rounded-3xl overflow-hidden border border-white/25 shadow-2xl bg-slate-900">
                <img
                  src={assetUrl(active.image_url)}
                  alt={pickText(active.title, lang)}
                  className="w-full h-full object-cover object-top"
                />
                <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-amber-300">
                      New Year Edition
                    </p>
                    <p className="text-xs font-extrabold text-white">bro.uz • 2027</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Mobile subtle background */}
          <div className="sm:hidden absolute inset-0 z-0 opacity-25">
            <img src={assetUrl(active.image_url)} alt="" className="w-full h-full object-cover object-top" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#060C1B] via-[#060C1B]/80 to-transparent" />
          </div>
        </motion.div>
      </AnimatePresence>

      {count > 1 && (
        <>
          <button
            type="button"
            onClick={prev}
            aria-label="Previous slide"
            className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/25 backdrop-blur-md text-white items-center justify-center transition-colors border border-white/15 z-20"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={next}
            aria-label="Next slide"
            className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/25 backdrop-blur-md text-white items-center justify-center transition-colors border border-white/15 z-20"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          {(() => {
            const visibleCount = Math.min(6, count);
            const start = Math.max(0, Math.min(index - Math.floor((visibleCount - 1) / 2), count - visibleCount));
            const end = start + visibleCount;
            const windowSlides = slides.slice(start, end);
            return (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-3 py-2 rounded-full bg-slate-950/50 backdrop-blur-md border border-white/15 z-20">
                {windowSlides.map((s, offset) => {
                  const realIdx = start + offset;
                  const isActive = realIdx === index;
                  const isFarLeft = offset === 0 && start > 0;
                  const isFarRight = offset === visibleCount - 1 && end < count;
                  const isEdge = !isActive && (isFarLeft || isFarRight);
                  return (
                    <motion.button
                      key={s.id}
                      layout="position"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      type="button"
                      aria-label={`Slide ${realIdx + 1}`}
                      onClick={() => setIndex(realIdx)}
                      className={`rounded-full transition-all duration-300 ${
                        isActive
                          ? "w-7 h-1.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.65)]"
                          : isEdge
                          ? "w-1 h-1 bg-white/30 hover:bg-white/65"
                          : "w-1.5 h-1.5 bg-white/45 hover:bg-white/80"
                      }`}
                    />
                  );
                })}
              </div>
            );
          })()}

          {!paused && (
            <motion.div
              key={`bar-${index}`}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 6.5, ease: "linear" }}
              className="absolute bottom-0 left-0 right-0 h-[3px] origin-left bg-gradient-to-r from-sky-400 via-primary to-amber-300 z-20"
            />
          )}
        </>
      )}
    </section>
  );
}
