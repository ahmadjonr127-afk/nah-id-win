import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useShopStore } from "../stores/useShopStore";
import { BossEyeFight } from "./BossEyeFight";

type EyeDismissStage = "open" | "angry" | "closing1" | "closing2" | "fading" | "gone";

interface VoidEye {
  id: number;
  cx: number;
  cy: number;
  size: number;
  delay: number;
  blink: boolean;
  angle: number;
  stage: EyeDismissStage;
  shade: "green" | "green_rgb" | "green_dark";
}

const EYE_ROWS = [
  "........oooooo........",
  ".....ooooddddoooo.....",
  "...oooddmmmmmmddooo...",
  "..oodmmbbbbbbbbmmdoo..",
  ".odmmbbssssssssbbmmdo.",
  "odmbbsbbmmmmmmbbsbbmdo",
  "ombbsbmmbbbbbbmmsbmmbo",
  "ombbsbmmbbbbbbmmsbmmbo",
  "odmbbsbbmmmmmmbbsbbmdo",
  ".odmmbbssssssssbbmmdo.",
  "..oodmmbbbbbbbbmmdoo..",
  "...oooddmmmmmmddooo...",
  ".....ooooddddoooo.....",
  "........oooooo........",
];

const COLS = 22;
const ROWS = 14;

const GREEN_PALETTES: Record<VoidEye["shade"], Record<string, string>> = {
  green: { o: "#020604", d: "#064E3B", m: "#10B981", b: "#00FF66", s: "#A7F3D0" },
  green_rgb: { o: "#020604", d: "#064E3B", m: "#00D65C", b: "#22FF7A", s: "#BBF7D0" },
  green_dark: { o: "#020604", d: "#022C22", m: "#059669", b: "#10B981", s: "#6EE7B7" },
};

const ANGRY_PALETTE: Record<string, string> = {
  o: "#120204",
  d: "#7F1D1D",
  m: "#DC2626",
  b: "#FF003C",
  s: "#FCA5A5",
};

function computePupilTowardCursor(
  eyeCenterX: number,
  eyeCenterY: number,
  cursorX: number,
  cursorY: number,
  angleDeg: number
): { px: number; py: number } {
  const dx = cursorX - eyeCenterX;
  const dy = cursorY - eyeCenterY;
  const dist = Math.hypot(dx, dy);
  if (dist < 16) return { px: 0, py: 0 };

  const rad = (-angleDeg * Math.PI) / 180;
  const rdx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const rdy = dx * Math.sin(rad) + dy * Math.cos(rad);
  const nx = rdx / Math.max(1, dist);
  const ny = rdy / Math.max(1, dist);
  const reach = Math.min(1, dist / 140);
  return {
    px: Math.max(-2, Math.min(2, Math.round(nx * 2.4 * reach))),
    py: Math.max(-1, Math.min(1, Math.round(ny * 1.4 * reach))),
  };
}

/**
 * Crisp 22x14 pixel eye drawn on <canvas> (1 DOM node, 60 FPS!).
 * Closed / blinking frames are 100% transparent everywhere except the glowing eyelid line,
 * so the background matches ANY page theme (light, gray, dark, void) seamlessly.
 */
function PixelEyeCanvas({
  size,
  pupilX,
  pupilY,
  blink,
  stage = "open",
  shade = "green",
}: {
  size: number;
  pupilX: number;
  pupilY: number;
  blink: boolean;
  stage?: EyeDismissStage;
  shade?: VoidEye["shade"];
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const h = Math.round((size * ROWS) / COLS);
  const isAngry = stage === "angry" || stage === "closing1" || stage === "closing2" || stage === "fading";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, COLS, ROWS);
    const closedFull = (blink && !isAngry) || stage === "closing2" || stage === "fading";
    const closingHalf = stage === "closing1";
    const palette = isAngry ? ANGRY_PALETTE : GREEN_PALETTES[shade];
    const irisRing = isAngry ? "#FF003C" : "#00FF66";
    const irisMid = isAngry ? "#991B1B" : "#059669";
    const irisDark = isAngry ? "#450A0A" : "#022C22";
    const ix = 11 + Math.round(pupilX);
    const iy = 7 + Math.round(pupilY);

    // Closed eye / blink: pure glowing slit on 100% transparent background (zero black halo!)
    if (closedFull) {
      ctx.fillStyle = isAngry ? "#FF003C" : "#00FF66";
      ctx.fillRect(3, 6, 16, 1);
      ctx.fillStyle = isAngry ? "#DC2626" : "#10B981";
      ctx.fillRect(5, 7, 12, 1);
      return;
    }

    // Half-closed angry squint: no dark outer border, no RGB ghost, clean clipped center slit!
    if (closingHalf) {
      for (let y = 5; y <= 8; y++) {
        const row = EYE_ROWS[y];
        for (let x = 0; x < COLS; x++) {
          const ch = row[x];
          if (ch === "." || ch === "o") continue;
          ctx.fillStyle = palette[ch];
          ctx.fillRect(x, y, 1, 1);
        }
      }
      ctx.fillStyle = irisMid;
      ctx.fillRect(ix - 2, 5, 5, 4);
      ctx.fillStyle = irisRing;
      ctx.fillRect(ix - 1, 5, 3, 4);
      ctx.fillStyle = "#050001";
      ctx.fillRect(ix, 5, 1, 4);
      ctx.fillStyle = "#FF003C";
      ctx.fillRect(2, 4, 18, 1);
      ctx.fillRect(2, 9, 18, 1);
      return;
    }

    // Subtle 1px RGB chromatic offset ghosts while open
    ctx.fillStyle = isAngry ? "rgba(255,0,60,0.45)" : "rgba(255,0,60,0.32)";
    ctx.fillRect(ix - 3, iy - 2, 5, 5);
    ctx.fillStyle = isAngry ? "rgba(127,29,29,0.4)" : "rgba(0,162,255,0.3)";
    ctx.fillRect(ix - 1, iy - 2, 5, 5);

    for (let y = 0; y < ROWS; y++) {
      const row = EYE_ROWS[y];
      for (let x = 0; x < COLS; x++) {
        const ch = row[x];
        if (ch === ".") continue;
        ctx.fillStyle = palette[ch];
        ctx.fillRect(x, y, 1, 1);
      }
    }

    ctx.fillStyle = irisDark;
    ctx.fillRect(ix - 3, iy - 3, 7, 7);
    ctx.fillStyle = irisRing;
    ctx.fillRect(ix - 2, iy - 3, 5, 1);
    ctx.fillRect(ix - 2, iy + 3, 5, 1);
    ctx.fillRect(ix - 3, iy - 2, 1, 5);
    ctx.fillRect(ix + 3, iy - 2, 1, 5);
    ctx.fillStyle = irisMid;
    ctx.fillRect(ix - 2, iy - 2, 5, 5);
    ctx.fillStyle = irisRing;
    ctx.fillRect(ix - 1, iy - 2, 3, 5);

    if (isAngry) {
      ctx.fillStyle = "#050001";
      ctx.fillRect(ix, iy - 3, 1, 7);
      ctx.fillStyle = "#FEE2E2";
      ctx.fillRect(ix - 2, iy - 2, 1, 1);
      ctx.fillStyle = "#050001";
      ctx.fillRect(3, 2, 4, 1);
      ctx.fillRect(6, 3, 4, 1);
      ctx.fillRect(12, 3, 4, 1);
      ctx.fillRect(15, 2, 4, 1);
    } else {
      ctx.fillStyle = "#020604";
      ctx.fillRect(ix, iy - 2, 1, 5);
      ctx.fillRect(ix - 1, iy - 1, 3, 3);
      ctx.fillStyle = "#ECFDF5";
      ctx.fillRect(ix - 2, iy - 2, 1, 1);
    }
  }, [pupilX, pupilY, blink, stage, shade, isAngry]);

  return (
    <canvas
      ref={canvasRef}
      width={COLS}
      height={ROWS}
      className={stage === "angry" ? "pixel-eye-angry block" : "block"}
      style={{
        width: size,
        height: h,
        imageRendering: "pixelated",
      }}
    />
  );
}

/**
 * Odd rows (5x6 desktop, 5x3 mobile) give a dedicated EXACT center row (r=2)
 * reserved 100% clear for ERR_0x00_EYES so ZERO eyes EVER sit under or touch the text!
 */
function buildNonOverlappingVoidEyes(): VoidEye[] {
  const isMobile = window.innerWidth < 768;
  const cols = isMobile ? 3 : 6;
  const rows = 5;
  const cellW = 100 / cols;
  const cellH = 100 / rows;
  const shades: VoidEye["shade"][] = ["green", "green", "green_rgb", "green_dark"];
  const result: VoidEye[] = [];
  let idx = 0;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Reserve exact center band (r=2) for ERR_0x00_EYES
      const isCenterText = isMobile ? r === 2 && c === 1 : r === 2 && c >= 1 && c <= 4;
      // Reserve bottom center for [ ВОССТАНОВИТЬ САЙТ ]
      const isBottomBtn = isMobile ? r === 4 && c === 1 : r === 4 && (c === 2 || c === 3);
      if (isCenterText || isBottomBtn) continue;

      const padX = cellW * 0.25;
      const padY = cellH * 0.26;
      const cx = c * cellW + padX + Math.random() * Math.max(0.5, cellW - padX * 2);
      const cy = r * cellH + padY + Math.random() * Math.max(0.5, cellH - padY * 2);

      const maxEyePx = Math.min(
        (window.innerWidth / cols) * 0.62,
        (window.innerHeight / rows) * 0.85,
        106
      );
      const size = Math.max(46, Math.round(maxEyePx * (0.76 + Math.random() * 0.22)));
      const mag = 5 + Math.random() * 17;
      const angle = Math.round(Math.random() < 0.5 ? -mag : mag);

      result.push({
        id: idx++,
        cx,
        cy,
        size,
        delay: 120 + idx * 55,
        blink: false,
        angle,
        stage: "open",
        shade: shades[Math.floor(Math.random() * shades.length)],
      });
    }
  }
  return result;
}

/**
 * Collects EVERY visible top-level block of header, main, and footer cleanly
 * (no parent+child overlap, no skipped blue hero or white center rectangle!).
 */
function collectCollapseTargets(): HTMLElement[] {
  const root = document.getElementById("root");
  if (!root) return [];

  const vh = window.innerHeight;
  const targets = new Set<HTMLElement>();

  const header = root.querySelector<HTMLElement>("header");
  if (header) targets.add(header);

  const footer = root.querySelector<HTMLElement>("footer");
  if (footer && footer.getBoundingClientRect().top < vh + 150) targets.add(footer);

  // Every direct section / row inside <main>'s container!
  const main = root.querySelector<HTMLElement>("main");
  if (main) {
    // Walk 1 level inside the max-w container (or main itself on auth/simple pages)
    const firstWrap = main.firstElementChild as HTMLElement | null;
    const container =
      firstWrap && firstWrap.children.length >= 2 ? firstWrap : main;

    Array.from(container.children).forEach((child) => {
      const el = child as HTMLElement;
      const rect = el.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;
      if (rect.bottom < -40 || rect.top > vh + 180) return;

      // For a card grid row (e.g. 3 promo cards or 6 categories or 8 product cards), drop each card individually!
      const grid = el.matches("[class*='grid']")
        ? el
        : el.querySelector<HTMLElement>("[class*='grid']");
      if (grid && grid.children.length >= 2 && grid.children.length <= 16) {
        // Also drop the section's heading row separately if it exists
        Array.from(el.children).forEach((sub) => {
          const subEl = sub as HTMLElement;
          if (subEl === grid) {
            Array.from(grid.children).forEach((card) => {
              const cardEl = card as HTMLElement;
              const cr = cardEl.getBoundingClientRect();
              if (cr.top < vh + 180 && cr.bottom > -40) targets.add(cardEl);
            });
          } else {
            const sr = subEl.getBoundingClientRect();
            if (sr.width > 10 && sr.height > 10 && sr.top < vh + 180 && sr.bottom > -40) {
              targets.add(subEl);
            }
          }
        });
      } else {
        targets.add(el);
      }
    });
  }

  const list = Array.from(targets).slice(0, 56);
  list.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top);
  return list;
}

function pickSafeRoamerSpot(prev?: { xPx: number; yPx: number; side: "left" | "right" }) {
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;
  const btnW = 148;
  const btnH = 108;
  const minX = 16;
  const maxX = Math.max(minX + 10, vw - btnW - 16);
  const minY = Math.min(84, vh * 0.14);
  const maxY = Math.max(minY + 10, vh - btnH - 24);

  // Switch sides often so it hops left <-> right dramatically, staying inside visible viewport
  const side: "left" | "right" = prev
    ? Math.random() < 0.72
      ? prev.side === "left"
        ? "right"
        : "left"
      : prev.side
    : Math.random() < 0.5
    ? "left"
    : "right";

  let xPx = minX;
  let yPx = minY;
  for (let attempt = 0; attempt < 8; attempt++) {
    if (side === "left") {
      const upper = Math.min(maxX, Math.max(minX + 20, vw * 0.3));
      xPx = minX + Math.random() * (upper - minX);
    } else {
      const lower = Math.max(minX, Math.min(maxX - 20, vw * 0.7 - btnW * 0.5));
      xPx = lower + Math.random() * Math.max(10, maxX - lower);
    }
    yPx = minY + Math.random() * (maxY - minY);
    if (!prev || Math.hypot(xPx - prev.xPx, yPx - prev.yPx) >= 140) break;
  }

  return {
    side,
    xPx: Math.round(Math.max(minX, Math.min(maxX, xPx))),
    yPx: Math.round(Math.max(minY, Math.min(maxY, yPx))),
    angle: Math.round((Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 11)),
  };
}

type RoamerState = {
  hopKey: number;
  side: "left" | "right";
  xPx: number;
  yPx: number;
  blink: boolean;
  angle: number;
  stage: EyeDismissStage | "hidden";
  hopsLeft: number;
};

export function GlitchEyeEasterEgg() {
  const { t } = useTranslation();
  const openPromoWithAutoFill = useShopStore((s) => s.openPromoWithAutoFill);
  const [roamer, setRoamer] = useState<RoamerState | null>(null);

  const [phase, setPhase] = useState<"idle" | "flash" | "void" | "boss">("idle");
  const [voidEyes, setVoidEyes] = useState<VoidEye[]>([]);
  const [showRestore, setShowRestore] = useState(false);

  const [cursor, setCursor] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== "undefined" ? window.innerWidth / 2 : 600,
    y: typeof window !== "undefined" ? window.innerHeight / 2 : 400,
  }));

  const affectedElsRef = useRef<Array<{ el: HTMLElement; styleCss: string | null }>>([]);
  const timersRef = useRef<number[]>([]);
  const roamerTimersRef = useRef<number[]>([]);
  const cursorRawRef = useRef(cursor);
  const rafRef = useRef<number | null>(null);

  const clearRoamerTimers = useCallback(() => {
    roamerTimersRef.current.forEach((id) => clearTimeout(id));
    roamerTimersRef.current = [];
  }, []);

  const scheduleRoamerTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    roamerTimersRef.current.push(id);
  }, []);

  const scheduleTimer = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  };

  const hasVisibleEye = Boolean(roamer && roamer.stage !== "hidden") || phase === "void";
  useEffect(() => {
    if (!hasVisibleEye) return;
    const onMove = (e: MouseEvent) => {
      cursorRawRef.current = { x: e.clientX, y: e.clientY };
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const next = cursorRawRef.current;
        setCursor((prev) =>
          Math.abs(prev.x - next.x) + Math.abs(prev.y - next.y) >= 18 ? next : prev
        );
      });
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", onMove);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [hasVisibleEye]);

  const runRoamerCycle = useCallback(
    (initialSpot: ReturnType<typeof pickSafeRoamerSpot>, hopsLeft: number, hopKey: number) => {
      clearRoamerTimers();

      // 1. Appear cleanly at initialSpot (already mounted fresh via key={hopKey})
      setRoamer({
        ...initialSpot,
        hopKey,
        blink: false,
        stage: "open",
        hopsLeft,
      });

      const openDuration = 2400 + Math.round(Math.random() * 1200);

      // Optional brief blink in place (zero coordinate shift!)
      if (Math.random() < 0.5) {
        const blinkAt = 1000 + Math.round(Math.random() * 700);
        scheduleRoamerTimer(() => {
          setRoamer((cur) => (cur && cur.hopKey === hopKey && cur.stage === "open" ? { ...cur, blink: true } : cur));
        }, blinkAt);
        scheduleRoamerTimer(() => {
          setRoamer((cur) => (cur && cur.hopKey === hopKey && cur.stage === "open" ? { ...cur, blink: false } : cur));
        }, blinkAt + 140);
      }

      // 2. Close eyelids cleanly right where it stands (zero teleport!)
      scheduleRoamerTimer(() => {
        setRoamer((cur) => (cur && cur.hopKey === hopKey && cur.stage === "open" ? { ...cur, blink: true } : cur));
      }, openDuration);

      // 3. Unmount completely so there is ZERO repaint/lag during move, wait >= 650ms!
      scheduleRoamerTimer(() => {
        setRoamer((cur) => (cur && cur.hopKey === hopKey && cur.stage === "open" ? { ...cur, stage: "hidden", blink: false } : cur));
      }, openDuration + 280);

      // 4. After 650-1050ms hidden delay (>= 0.5s), either appear in a NEW spot or vanish completely!
      const hiddenDelay = 650 + Math.round(Math.random() * 400);
      scheduleRoamerTimer(() => {
        setRoamer((cur) => {
          if (!cur || cur.hopKey !== hopKey || cur.stage !== "hidden") return cur;
          // ~35% chance to leave completely (doesn't always reappear!)
          if (hopsLeft <= 1 || Math.random() < 0.35) {
            return null;
          }
          const nextSpot = pickSafeRoamerSpot(initialSpot);
          window.setTimeout(() => runRoamerCycle(nextSpot, hopsLeft - 1, hopKey + 1), 0);
          return cur;
        });
      }, openDuration + 280 + hiddenDelay);
    },
    [clearRoamerTimers, scheduleRoamerTimer]
  );

  const spawnRoamer = useCallback(
    (force = false) => {
      if (phase !== "idle") return;
      if (!force && Math.random() > 0.14) return;
      const spot = pickSafeRoamerSpot();
      const totalHops = 2 + Math.floor(Math.random() * 3); // 2..4 appearances max per visit
      runRoamerCycle(spot, totalHops, Date.now());
    },
    [phase, runRoamerCycle]
  );

  useEffect(() => {
    if (phase !== "idle") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("boss") === "1") {
      const t = window.setTimeout(() => {
        document.body.style.overflow = "hidden";
        document.body.style.backgroundColor = "#020403";
        setPhase("boss");
      }, 250);
      return () => clearTimeout(t);
    }
    if (sp.get("eye") === "1") {
      const t = window.setTimeout(() => spawnRoamer(true), 450);
      return () => clearTimeout(t);
    }
    const initTimer = window.setTimeout(() => {
      if (Math.random() < 0.22) spawnRoamer(true);
    }, 15000);
    const interval = window.setInterval(() => {
      if (!document.hidden) spawnRoamer(false);
    }, 28000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
    };
  }, [phase, spawnRoamer]);

  const restoreSite = useCallback(() => {
    clearRoamerTimers();
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
    for (const item of affectedElsRef.current) {
      if (item.styleCss === null) item.el.removeAttribute("style");
      else item.el.setAttribute("style", item.styleCss);
    }
    affectedElsRef.current = [];
    document.body.style.overflow = "";
    document.body.style.backgroundColor = "";
    document.body.classList.remove("reality-broken");
    setVoidEyes([]);
    setShowRestore(false);
    setRoamer(null);
    setPhase("idle");
  }, [clearRoamerTimers]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && (e.key === "E" || e.key === "e" || e.key === "У" || e.key === "у")) {
        e.preventDefault();
        if (phase === "idle") spawnRoamer(true);
      } else if (e.ctrlKey && e.shiftKey && (e.key === "B" || e.key === "b" || e.key === "И" || e.key === "и")) {
        e.preventDefault();
        clearRoamerTimers();
        setRoamer(null);
        document.body.style.overflow = "hidden";
        document.body.style.backgroundColor = "#020403";
        setPhase("boss");
      } else if (e.key === "Escape" && (phase === "void" || phase === "boss")) {
        restoreSite();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, spawnRoamer, restoreSite, clearRoamerTimers]);

  const triggerCollapse = useCallback(() => {
    if (phase !== "idle" || !roamer || roamer.stage !== "open") return;
    clearRoamerTimers();

    // 1. Roaming eye turns angry red & shuts cleanly on transparent background
    setRoamer((cur) => (cur ? { ...cur, blink: false, stage: "angry" } : null));
    scheduleTimer(() => setRoamer((cur) => (cur ? { ...cur, stage: "closing1" } : null)), 260);
    scheduleTimer(() => setRoamer((cur) => (cur ? { ...cur, stage: "closing2" } : null)), 390);

    // 2. Smooth 60 FPS collapse: turn page shell pitch-black immediately so NO white/blue rectangle stays behind!
    scheduleTimer(() => {
      setRoamer(null);
      setPhase("flash");

      const blocks = collectCollapseTargets();
      const shell = document.querySelector<HTMLElement>("#root > div");
      const snowCanvas = document.querySelector<HTMLElement>("#root > div > canvas");

      const saved: Array<{ el: HTMLElement; styleCss: string | null }> = blocks.map((el) => ({
        el,
        styleCss: el.getAttribute("style"),
      }));
      if (shell) saved.push({ el: shell, styleCss: shell.getAttribute("style") });
      if (snowCanvas) saved.push({ el: snowCanvas, styleCss: snowCanvas.getAttribute("style") });
      affectedElsRef.current = saved;

      document.body.style.overflow = "hidden";
      document.body.style.backgroundColor = "#020403";
      document.body.classList.add("reality-broken");

      if (shell) {
        shell.style.transition = "background-color 650ms ease-out";
        shell.style.backgroundColor = "#020403";
        shell.style.backgroundImage = "none";
      }
      if (snowCanvas) {
        snowCanvas.style.transition = "opacity 350ms ease-out";
        snowCanvas.style.opacity = "0";
      }

      blocks.forEach((el) => {
        el.style.willChange = "transform, opacity";
        el.style.transformOrigin = "center center";
        el.style.pointerEvents = "none";
        if (getComputedStyle(el).position === "static") el.style.position = "relative";
        el.style.zIndex = "60";
      });

      window.requestAnimationFrame(() => {
        blocks.forEach((el, idx) => {
          const dir = idx % 2 === 0 ? 1 : -1;
          const microTilt = dir * (2 + Math.random() * 4);
          el.style.transition = "transform 160ms ease-out";
          el.style.transform = `translate3d(0, 6px, 0) rotate(${microTilt}deg)`;
        });

        scheduleTimer(() => {
          blocks.forEach((el, idx) => {
            const rot = (idx % 2 === 0 ? 1 : -1) * (16 + Math.random() * 42);
            const tx = (Math.random() - 0.5) * 220;
            const delay = Math.min(idx * 24, 520);
            const dur = 740 + Math.random() * 300;
            el.style.transition = `transform ${dur}ms cubic-bezier(.32,0,.67,.15) ${delay}ms, opacity ${dur * 0.72}ms ease-in ${delay + 80}ms`;
            el.style.transform = `translate3d(${tx}px, 120vh, 0) rotate(${rot}deg)`;
            el.style.opacity = "0";
          });
        }, 170);
      });

      // Wait until ALL falling blocks are off screen before waking the void eyes!
      scheduleTimer(() => {
        setPhase("void");
        setVoidEyes(buildNonOverlappingVoidEyes());
      }, 1150);

      scheduleTimer(() => setShowRestore(true), 2900);
    }, 520);
  }, [phase, roamer, clearRoamerTimers]);

  useEffect(() => {
    if (phase !== "void") return;
    const int = window.setInterval(() => {
      setVoidEyes((prev) =>
        prev.map((eye) => {
          if (eye.stage !== "open") return eye;
          if (eye.blink) return { ...eye, blink: false };
          return Math.random() < 0.14 ? { ...eye, blink: true } : eye;
        })
      );
    }, 450);
    return () => clearInterval(int);
  }, [phase]);

  const dismissVoidEye = useCallback((id: number) => {
    setVoidEyes((prev) =>
      prev.map((e) => (e.id === id && e.stage === "open" ? { ...e, stage: "angry", blink: false } : e))
    );
    scheduleTimer(() => {
      setVoidEyes((prev) =>
        prev.map((e) => (e.id === id && e.stage === "angry" ? { ...e, stage: "closing1" } : e))
      );
    }, 320);
    scheduleTimer(() => {
      setVoidEyes((prev) =>
        prev.map((e) => (e.id === id && e.stage === "closing1" ? { ...e, stage: "closing2" } : e))
      );
    }, 460);
    scheduleTimer(() => {
      setVoidEyes((prev) =>
        prev.map((e) => (e.id === id && e.stage === "closing2" ? { ...e, stage: "fading" } : e))
      );
    }, 610);
    scheduleTimer(() => {
      setVoidEyes((prev) =>
        prev.map((e) => (e.id === id ? { ...e, stage: "gone" } : e))
      );
    }, 920);
  }, []);

  useEffect(() => {
    return () => {
      clearRoamerTimers();
      timersRef.current.forEach((id) => clearTimeout(id));
      document.body.style.overflow = "";
      document.body.style.backgroundColor = "";
      document.body.classList.remove("reality-broken");
    };
  }, [clearRoamerTimers]);

  const totalEyes = voidEyes.length;
  const remainingEyes = voidEyes.filter((e) => e.stage !== "gone").length;
  const allCleared = totalEyes > 0 && remainingEyes === 0;

  // Automatically launch the Undertale Boss Eye fight once all void eyes are cleared!
  useEffect(() => {
    if (phase !== "void" || !allCleared) return;
    const t = window.setTimeout(() => {
      setPhase("boss");
    }, 1050);
    return () => clearTimeout(t);
  }, [phase, allCleared]);

  const roamerPupil = useMemo(() => {
    if (!roamer || typeof window === "undefined") return { px: 0, py: 0 };
    const cx = roamer.xPx + 74;
    const cy = roamer.yPx + 54;
    return computePupilTowardCursor(cx, cy, cursor.x, cursor.y, roamer.angle);
  }, [roamer?.xPx, roamer?.yPx, roamer?.angle, cursor.x, cursor.y]);

  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 720;

  return (
    <div data-glitch-egg="true">
      {/* Side pixel eye directly over page — unmounts completely during hidden pause (>=650ms) so teleporting has zero lag! */}
      {roamer && roamer.stage !== "hidden" && phase === "idle" && (
        <button
          key={roamer.hopKey}
          type="button"
          onClick={triggerCollapse}
          aria-label="Glitch Pixel Eye"
          className="fixed z-[9990] glitch-roamer-in cursor-pointer bg-transparent border-0 p-5 focus:outline-none will-change-transform"
          style={{
            top: roamer.yPx,
            left: roamer.xPx,
            transform: `rotate(${roamer.angle}deg)`,
          }}
        >
          {/* Soft dark aura appears ONLY while eye is wide open; fades completely to transparent when closing/blinking */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full transition-opacity duration-100"
            style={{
              opacity: !roamer.blink && roamer.stage === "open" ? 1 : 0,
              background:
                "radial-gradient(ellipse 62% 50% at center, rgba(0, 0, 0, 0.42) 0%, transparent 72%)",
            }}
          />
          <div className="relative flex items-center justify-center">
            <PixelEyeCanvas
              size={108}
              pupilX={roamerPupil.px}
              pupilY={roamerPupil.py}
              blink={roamer.blink}
              stage={roamer.stage}
              shade="green"
            />
          </div>
        </button>
      )}

      {/* Clean black void (with dedicated empty center row for ERR_0x00_EYES!) */}
      {phase === "void" && (
        <div className="fixed inset-0 z-[9999] bg-[#020403] overflow-hidden void-scanlines animate-void-in">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(0,255,102,0.08),transparent_62%)]" />

          {voidEyes.map((eye) => {
            if (eye.stage === "gone") return null;
            const { px, py } = computePupilTowardCursor(
              (eye.cx / 100) * vw,
              (eye.cy / 100) * vh,
              cursor.x,
              cursor.y,
              eye.angle
            );
            const isFading = eye.stage === "fading";
            const isClosed = eye.blink || eye.stage === "closing2" || isFading;
            const isAngry = eye.stage !== "open";
            return (
              <button
                key={eye.id}
                type="button"
                onClick={() => dismissVoidEye(eye.id)}
                disabled={eye.stage !== "open"}
                aria-label="Close eye"
                className="fixed -translate-x-1/2 -translate-y-1/2 void-eye-pop cursor-pointer bg-transparent border-0 p-2 hover:scale-110 transition-transform duration-150 focus:outline-none will-change-transform"
                style={{
                  left: `${eye.cx}vw`,
                  top: `${eye.cy}vh`,
                  animationDelay: `${eye.delay}ms`,
                  transform: `translate(-50%, -50%) rotate(${eye.angle}deg) ${isFading ? "scale(0.75)" : ""}`,
                }}
              >
                <div
                  className="transition-opacity duration-300"
                  style={{
                    opacity: isFading ? 0 : 1,
                    boxShadow: isClosed
                      ? "none"
                      : isAngry
                      ? "0 0 24px rgba(255, 0, 60, 0.42)"
                      : "0 0 18px rgba(0, 255, 102, 0.16)",
                    borderRadius: "9999px",
                  }}
                >
                  <PixelEyeCanvas
                    size={eye.size}
                    pupilX={px}
                    pupilY={py}
                    blink={eye.blink}
                    stage={eye.stage}
                    shade={eye.shade}
                  />
                </div>
              </button>
            );
          })}

          {/* Pure floating text in reserved center row — NO overlapping eyes, NO dark box! */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="text-center space-y-2">
              <p className="font-mono-num text-2xl sm:text-4xl font-extrabold tracking-[0.22em] text-[#00FF66] uppercase drop-shadow-[0_0_18px_rgba(0,255,102,0.5)]">
                {allCleared ? "CLEAR_0x00" : "ERR_0x00_EYES"}
              </p>
              <p className="font-mono-num text-xs sm:text-sm text-emerald-300/90 tracking-[0.26em] uppercase">
                {allCleared
                  ? t("egg.all_cleared")
                  : t("egg.remaining", { left: remainingEyes, total: totalEyes })}
              </p>
            </div>
          </div>

          {showRestore && (
            <button
              type="button"
              onClick={restoreSite}
              className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[10000] px-6 py-3 border border-[#00FF66] bg-[#020403] hover:bg-emerald-500/20 text-[#00FF66] font-mono-num text-xs sm:text-sm font-bold tracking-[0.18em] uppercase shadow-[0_0_22px_rgba(0,255,102,0.28)] transition-colors cursor-pointer"
            >
              {t("egg.restore")}
            </button>
          )}
        </div>
      )}

      {/* Undertale-style Giant Pixel Eye Boss Fight */}
      {phase === "boss" && (
        <BossEyeFight
          onExit={(res) => {
            restoreSite();
            if (res?.wonPromoCode) {
              window.setTimeout(() => {
                openPromoWithAutoFill(res.wonPromoCode!);
              }, 320);
            }
          }}
        />
      )}
    </div>
  );
}
