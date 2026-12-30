import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play, ShieldCheck, Truck, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { assetUrl, pickText } from "../lib/format";
import { Lang, Slide } from "../types";

export function HeroCarousel({ slides }: { slides: Slide[] }) {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language as Lang) || "ru";
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const count = slides.length;
  const active = slides[index % Math.max(1, count)];
  const paused = hovered || manualPaused;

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
      <div className="w-full h-[380px] sm:h-[430px] lg:h-[470px] rounded-3xl bg-muted animate-pulse" />
    );
  }

  return (
    <section
      aria-label="Hero Carousel"
      className="relative w-full h-[380px] sm:h-[430px] lg:h-[470px] rounded-3xl overflow-hidden select-none bg-[#0B101B] border border-slate-900/10 dark:border-white/10 shadow-[0_20px_50px_-24px_rgba(11,16,27,0.45)]"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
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
      {/* Subtle architectural ambient gradient */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_70%_at_15%_15%,rgba(29,78,216,0.22),transparent_60%),radial-gradient(ellipse_50%_60%_at_90%_85%,rgba(148,163,184,0.12),transparent_60%)]" />

      <AnimatePresence mode="wait">
        <motion.div
          key={active.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.32, ease: "easeOut" }}
          className="absolute inset-0 grid grid-cols-1 sm:grid-cols-12 items-center"
        >
          {/* Editorial copy column */}
          <div className="relative z-10 sm:col-span-7 h-full flex flex-col justify-center px-6 sm:px-12 lg:px-16 pb-10 sm:pb-6">
            <div className="max-w-xl space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-semibold text-slate-200 tracking-wide">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                <span>{pickText(active.title, lang)}</span>
              </div>

              <h2 className="text-2xl sm:text-[30px] lg:text-[36px] font-bold text-white leading-[1.18] tracking-[-0.025em]">
                {pickText(active.subtitle, lang)}
              </h2>

              <div className="hidden sm:flex flex-wrap items-center gap-4 text-[12px] font-medium text-slate-300 pt-0.5">
                <span className="inline-flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-slate-400" /> {t("hero.delivery_4h")}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-400" /> {t("hero.pay_3ds")}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-slate-400" /> {t("hero.installment_0")}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to={active.cta_link || "/catalog"}
                  className="inline-flex items-center gap-2 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-semibold text-sm px-5 py-3 transition-colors"
                >
                  <span>{pickText(active.cta_label, lang)}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/catalog?product_type=manga"
                  className="inline-flex items-center gap-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-white font-medium text-sm px-5 py-3 transition-colors"
                >
                  {t("hero.manga_jjk")}
                </Link>
              </div>
            </div>
          </div>

          {/* Clean un-stickered portrait frame */}
          <div className="hidden sm:flex sm:col-span-5 h-full items-center justify-center p-6 lg:p-8 pr-8 lg:pr-12">
            <div className="relative w-full max-w-[310px] aspect-[4/5] max-h-[385px] rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-slate-900">
              <img
                src={assetUrl(active.image_url)}
                alt={pickText(active.title, lang)}
                className="w-full h-full object-cover object-[50%_18%]"
              />
            </div>
          </div>

          {/* Mobile subtle background */}
          <div className="sm:hidden absolute inset-0 z-0 opacity-20">
            <img
              src={assetUrl(active.image_url)}
              alt=""
              className="w-full h-full object-cover object-[50%_20%]"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0B101B] via-[#0B101B]/85 to-transparent" />
          </div>
        </motion.div>
      </AnimatePresence>

      {/* Minimalist commercial slide controls (replaces 26-dot caterpillar) */}
      {count > 1 && (
        <>
          <div className="absolute bottom-5 left-6 sm:left-12 lg:left-16 flex items-center gap-2 z-20">
            <button
              type="button"
              onClick={prev}
              aria-label="Previous slide"
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 h-8 rounded-lg bg-white/10 border border-white/15 text-[11.5px] font-mono-num font-semibold text-white flex items-center">
              {String(index + 1).padStart(2, "0")}
              <span className="mx-1 text-white/45">/</span>
              <span className="text-white/70">{String(count).padStart(2, "0")}</span>
            </span>
            <button
              type="button"
              onClick={next}
              aria-label="Next slide"
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setManualPaused((p) => !p)}
              aria-label={manualPaused ? "Resume slideshow" : "Pause slideshow"}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white/80 hover:text-white flex items-center justify-center transition-colors"
            >
              {manualPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>
          </div>

          {!paused && (
            <motion.div
              key={`bar-${index}`}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 6.5, ease: "linear" }}
              className="absolute bottom-0 left-0 right-0 h-[2px] origin-left bg-white/70 z-20"
            />
          )}
        </>
      )}
    </section>
  );
}
