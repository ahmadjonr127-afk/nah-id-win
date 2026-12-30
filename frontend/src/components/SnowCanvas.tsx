import { useEffect, useRef } from "react";

interface SnowCanvasProps {
  active: boolean;
}

interface Flake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  speedY: number;
  driftX: number;
  swayAmp: number;
  swaySpeed: number;
  phase: number;
  angle: number;
  spin: number;
  spinBoost: number;
  alpha: number;
  spriteIdx: number;
  depth: number; // 0.35 far bokeh -> 1.0 crisp foreground
}

interface PuffParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  life: number;
  maxLife: number;
  deposit: number;
}

interface Snowball {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  angle: number;
  spin: number;
  grabbed: boolean;
  specks: Array<{ a: number; d: number; s: number; bright: boolean }>;
}

const SEG_W = 4; // px per heightmap bin
const MAX_SNOWBALLS = 8;
const INTERACTIVE_SELECTOR =
  'a, button, input, textarea, select, label, summary, [role="button"], [role="link"], [role="tab"], [contenteditable="true"], [data-no-snow]';

/**
 * Generates ultra-crisp, frosted crystalline snowflake sprites once on an offscreen canvas.
 * Works cleanly on both bright light and deep midnight winter themes.
 */
function buildSnowSprites(isDark: boolean): HTMLCanvasElement[] {
  const sprites: HTMLCanvasElement[] = [];
  const res = 96;
  const half = res / 2;

  const coreColor = isDark ? "rgba(255, 255, 255, 1)" : "rgba(255, 255, 255, 0.98)";
  const edgeColor = isDark ? "rgba(186, 230, 253, 0.88)" : "rgba(96, 165, 250, 0.68)";
  const haloColor = isDark ? "rgba(125, 211, 252, 0.34)" : "rgba(147, 197, 253, 0.3)";

  const paintHalo = (ctx: CanvasRenderingContext2D, r: number) => {
    const grad = ctx.createRadialGradient(half, half, 0, half, half, r);
    grad.addColorStop(0, coreColor);
    grad.addColorStop(0.35, haloColor);
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(half, half, r, 0, Math.PI * 2);
    ctx.fill();
  };

  // Sprite 0: Dendritic hexagonal crystal
  {
    const c = document.createElement("canvas");
    c.width = c.height = res;
    const ctx = c.getContext("2d")!;
    paintHalo(ctx, 42);
    ctx.translate(half, half);
    ctx.strokeStyle = edgeColor;
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -34);
      ctx.stroke();

      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -34);
      ctx.stroke();
      ctx.strokeStyle = edgeColor;

      const branches = [
        { y: -11, len: 10, w: 2.0 },
        { y: -20, len: 13, w: 1.8 },
        { y: -28, len: 7.5, w: 1.5 },
      ];
      for (const b of branches) {
        ctx.lineWidth = b.w;
        ctx.beginPath();
        ctx.moveTo(0, b.y);
        ctx.lineTo(-b.len * 0.85, b.y - b.len * 0.55);
        ctx.moveTo(0, b.y);
        ctx.lineTo(b.len * 0.85, b.y - b.len * 0.55);
        ctx.stroke();
      }
      ctx.fillStyle = coreColor;
      ctx.beginPath();
      ctx.moveTo(0, -39);
      ctx.lineTo(2.4, -34);
      ctx.lineTo(0, -30);
      ctx.lineTo(-2.4, -34);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    sprites.push(c);
  }

  // Sprite 1: Hexagonal plate star crystal
  {
    const c = document.createElement("canvas");
    c.width = c.height = res;
    const ctx = c.getContext("2d")!;
    paintHalo(ctx, 38);
    ctx.translate(half, half);
    ctx.fillStyle = isDark ? "rgba(224,242,254,0.36)" : "rgba(186,230,253,0.3)";
    ctx.strokeStyle = edgeColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const x = Math.cos(a) * 14;
      const y = Math.sin(a) * 14;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.strokeStyle = edgeColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, -33);
      ctx.stroke();

      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -23);
      ctx.lineTo(-8.5, -28);
      ctx.moveTo(0, -23);
      ctx.lineTo(8.5, -28);
      ctx.stroke();
      ctx.restore();
    }
    sprites.push(c);
  }

  // Sprite 2: Sparkling 4-point frost glint
  {
    const c = document.createElement("canvas");
    c.width = c.height = res;
    const ctx = c.getContext("2d")!;
    paintHalo(ctx, 34);
    ctx.translate(half, half);
    ctx.fillStyle = coreColor;
    ctx.strokeStyle = edgeColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.quadraticCurveTo(2, -4, 28, 0);
    ctx.quadraticCurveTo(2, 4, 0, 28);
    ctx.quadraticCurveTo(-2, 4, -28, 0);
    ctx.quadraticCurveTo(-2, -4, 0, -28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    sprites.push(c);
  }

  // Sprite 3: Soft depth-of-field bokeh snowball flake
  {
    const c = document.createElement("canvas");
    c.width = c.height = res;
    const ctx = c.getContext("2d")!;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, 36);
    if (isDark) {
      grad.addColorStop(0, "rgba(255,255,255,0.96)");
      grad.addColorStop(0.38, "rgba(224,242,254,0.52)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
    } else {
      grad.addColorStop(0, "rgba(255,255,255,0.98)");
      grad.addColorStop(0.34, "rgba(147,197,253,0.46)");
      grad.addColorStop(0.68, "rgba(191,219,254,0.16)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(half, half, 36, 0, Math.PI * 2);
    ctx.fill();
    sprites.push(c);
  }

  return sprites;
}

function makeSnowballSpecks(): Snowball["specks"] {
  const specks: Snowball["specks"] = [];
  for (let i = 0; i < 12; i++) {
    specks.push({
      a: Math.random() * Math.PI * 2,
      d: 0.22 + Math.random() * 0.62,
      s: 0.05 + Math.random() * 0.06,
      bright: Math.random() > 0.4,
    });
  }
  return specks;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(INTERACTIVE_SELECTOR)) return true;
  if (target.closest('[role="dialog"]')) return true;
  return false;
}

export function SnowCanvas({ active }: SnowCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let rafId = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;
    let isMobile = width < 768;
    // Keep snowbank sitting cleanly above MobileBottomBar (64px) on small screens
    let floorY = isMobile ? height - 64 : height;
    let maxBankH = isMobile ? 42 : 80;
    let maxBallR = isMobile ? 30 : 48;

    // Heightmap of accumulated snow at the bottom edge of the viewport
    let bins = Math.max(2, Math.ceil(width / SEG_W) + 1);
    let bank = new Float32Array(bins);
    let backRidge = new Float32Array(bins);

    const seedInitialDrift = () => {
      const p1 = Math.random() * Math.PI * 2;
      const p2 = Math.random() * Math.PI * 2;
      const base = isMobile ? 10 : 18;
      const amp = isMobile ? 4 : 8;
      for (let i = 0; i < bins; i++) {
        const u = i / Math.max(1, bins - 1);
        const wave =
          Math.sin(u * Math.PI * 3.1 + p1) * 0.55 +
          Math.sin(u * Math.PI * 7.4 + p2) * 0.25 +
          Math.sin(u * Math.PI * 1.3) * 0.2;
        bank[i] = Math.max(isMobile ? 6 : 11, base + wave * amp);
        backRidge[i] =
          bank[i] +
          (isMobile ? 4 : 8) +
          Math.sin(u * Math.PI * 4.5 + p2 + 1.1) * (isMobile ? 3 : 5);
      }
    };
    seedInitialDrift();

    const resize = () => {
      const prevBank = bank;
      const prevBins = bins;
      const prevBack = backRidge;

      width = window.innerWidth;
      height = window.innerHeight;
      isMobile = width < 768;
      floorY = isMobile ? height - 64 : height;
      maxBankH = isMobile ? 42 : 80;
      maxBallR = isMobile ? 30 : 48;

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      bins = Math.max(2, Math.ceil(width / SEG_W) + 1);
      bank = new Float32Array(bins);
      backRidge = new Float32Array(bins);
      for (let i = 0; i < bins; i++) {
        const srcIdx = Math.min(prevBins - 1, Math.floor((i / (bins - 1)) * (prevBins - 1)));
        bank[i] = Math.min(maxBankH, prevBank[srcIdx] || 12);
        backRidge[i] = Math.min(maxBankH + 14, prevBack[srcIdx] || 18);
      }
    };
    resize();

    const getBankHeight = (x: number): number => {
      const fx = Math.max(0, Math.min(bins - 1.001, x / SEG_W));
      const i0 = Math.floor(fx);
      const frac = fx - i0;
      return bank[i0] * (1 - frac) + bank[i0 + 1] * frac;
    };

    const depositSnow = (x: number, amount: number, spread = 24) => {
      const center = x / SEG_W;
      const rad = Math.max(2, Math.ceil(spread / SEG_W));
      const iStart = Math.max(0, Math.floor(center - rad));
      const iEnd = Math.min(bins - 1, Math.ceil(center + rad));
      const denom = Math.max(1, (spread / SEG_W) * 0.55);
      for (let i = iStart; i <= iEnd; i++) {
        const d = (i - center) / denom;
        const w = Math.exp(-d * d);
        bank[i] = Math.min(maxBankH, bank[i] + amount * w);
        backRidge[i] = Math.max(backRidge[i], Math.min(maxBankH + 12, bank[i] + amount * 0.25 * w));
      }
    };

    const scoopSnow = (x: number, radius: number, depth: number): number => {
      const center = x / SEG_W;
      const rad = Math.max(2, Math.ceil(radius / SEG_W));
      const iStart = Math.max(0, Math.floor(center - rad));
      const iEnd = Math.min(bins - 1, Math.ceil(center + rad));
      let collected = 0;
      const minFloor = 2;
      for (let i = iStart; i <= iEnd; i++) {
        const norm = (i - center) / Math.max(1, rad);
        if (Math.abs(norm) >= 1) continue;
        const profile = Math.sqrt(1 - norm * norm);
        const take = Math.min(Math.max(0, bank[i] - minFloor), depth * profile);
        if (take > 0) {
          bank[i] -= take;
          collected += take;
        }
      }
      return collected;
    };

    const relaxBank = () => {
      // Soft angle-of-repose avalanche passes so drifts stay smooth and natural
      const maxSlope = 1.9;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < bins - 1; i++) {
          const diff = bank[i] - bank[i + 1];
          if (diff > maxSlope) {
            const transfer = (diff - maxSlope) * 0.36;
            bank[i] -= transfer;
            bank[i + 1] += transfer;
          } else if (diff < -maxSlope) {
            const transfer = (-diff - maxSlope) * 0.36;
            bank[i] += transfer;
            bank[i + 1] -= transfer;
          }
        }
      }
      // Subtle slow back-ridge tracking so the ridge evolves softly with drifts
      for (let i = 0; i < bins; i++) {
        const target = Math.max(bank[i] + (isMobile ? 3 : 6), backRidge[i]);
        backRidge[i] += (target - backRidge[i]) * 0.004;
      }
    };

    let lastDark = document.documentElement.classList.contains("dark");
    let sprites = buildSnowSprites(lastDark);

    const lowEnd = (navigator.hardwareConcurrency || 4) <= 4;
    const count = isMobile ? 48 : lowEnd ? 68 : 96;

    const spawnFlake = (randomY: boolean): Flake => {
      const r = Math.random();
      const spriteIdx = r < 0.2 ? 0 : r < 0.36 ? 1 : r < 0.5 ? 2 : 3;
      const depth = 0.35 + Math.random() * 0.65;
      const baseSize = spriteIdx === 3 ? 11 : spriteIdx === 2 ? 14 : 21;
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * Math.max(80, floorY - 24) : -24 - Math.random() * 40,
        vx: 0,
        vy: 0,
        size: baseSize * depth + Math.random() * 7,
        speedY: (0.48 + Math.random() * 0.85) * depth,
        driftX: (Math.random() - 0.5) * 0.22,
        swayAmp: (0.28 + Math.random() * 0.62) * depth,
        swaySpeed: 0.006 + Math.random() * 0.012,
        phase: Math.random() * Math.PI * 2,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.012,
        spinBoost: 0,
        alpha: 0.36 + depth * 0.56,
        spriteIdx,
        depth,
      };
    };

    const flakes: Flake[] = Array.from({ length: count }, () => spawnFlake(true));
    const puffs: PuffParticle[] = [];
    const snowballs: Snowball[] = [];
    let nextBallId = 1;

    // Pre-generate gentle twinkling sparkle positions across snowbank
    const sparkles = Array.from({ length: isMobile ? 16 : 32 }, () => ({
      u: Math.random(),
      hFrac: 0.2 + Math.random() * 0.68,
      phase: Math.random() * Math.PI * 2,
      speed: 0.03 + Math.random() * 0.05,
      size: 1.0 + Math.random() * 1.4,
    }));

    const emitPuffs = (
      x: number,
      y: number,
      n: number,
      spreadSpeed = 3.2,
      lift = 2.4,
      depositPer = 0.22
    ) => {
      if (puffs.length > 260) return;
      for (let i = 0; i < n; i++) {
        const ang = -Math.PI * (0.1 + Math.random() * 0.8);
        const spd = (0.4 + Math.random() * 0.9) * spreadSpeed;
        puffs.push({
          x: x + (Math.random() - 0.5) * 8,
          y: y + (Math.random() - 0.5) * 4,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - Math.random() * lift,
          r: 1.6 + Math.random() * 2.8,
          alpha: 0.72 + Math.random() * 0.28,
          life: 0,
          maxLife: 28 + Math.random() * 34,
          deposit: depositPer,
        });
      }
    };

    const burstSnowball = (b: Snowball) => {
      const countBurst = Math.min(40, Math.max(14, Math.floor(b.r * 0.95)));
      const depositPer = Math.min(0.9, (b.r * b.r * 0.016) / Math.max(1, countBurst));
      for (let i = 0; i < countBurst; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.2 + Math.random() * Math.min(6.2, 2.2 + b.r * 0.08);
        puffs.push({
          x: b.x + Math.cos(ang) * b.r * 0.45,
          y: b.y + Math.sin(ang) * b.r * 0.45,
          vx: Math.cos(ang) * spd + b.vx * 0.35,
          vy: Math.sin(ang) * spd - 2.6,
          r: 2.0 + Math.random() * Math.min(5.0, 2.2 + b.r * 0.06),
          alpha: 0.92,
          life: 0,
          maxLife: 38 + Math.random() * 38,
          deposit: depositPer,
        });
      }
      depositSnow(b.x, Math.min(9, b.r * 0.2), Math.max(22, b.r * 1.4));
    };

    // Pointer & interaction state
    const pointer = {
      active: false,
      x: -9999,
      y: -9999,
      prevX: -9999,
      prevY: -9999,
      vx: 0,
      vy: 0,
      lastMove: 0,
      down: false,
      downId: -1,
      downX: 0,
      downY: 0,
      pendingSnowball: false,
      canSpawn: false,
      pendingBallRef: null as Snowball | null,
      grabbedBall: null as Snowball | null,
      prevRollX: 0,
      savedUserSelect: "",
      savedCursor: "",
      dragLockActive: false,
    };

    const engageDragStyles = () => {
      if (pointer.dragLockActive) return;
      pointer.dragLockActive = true;
      pointer.savedUserSelect = document.body.style.userSelect;
      pointer.savedCursor = document.body.style.cursor;
      document.body.style.userSelect = "none";
      document.body.style.cursor = "grabbing";
      window.getSelection?.()?.removeAllRanges();
    };

    const releaseDragStyles = () => {
      if (!pointer.dragLockActive) return;
      pointer.dragLockActive = false;
      document.body.style.userSelect = pointer.savedUserSelect;
      document.body.style.cursor = pointer.savedCursor;
    };

    const findBallAt = (x: number, y: number): Snowball | null => {
      for (let i = snowballs.length - 1; i >= 0; i--) {
        const b = snowballs[i];
        const dx = x - b.x;
        const dy = y - b.y;
        const hitR = b.r + 12;
        if (dx * dx + dy * dy <= hitR * hitR) return b;
      }
      return null;
    };

    const ensureBallCap = () => {
      while (snowballs.length >= MAX_SNOWBALLS) {
        const oldest = snowballs.shift();
        if (oldest) burstSnowball(oldest);
      }
    };

    let lastScrollY = window.scrollY;
    let scrollImpulse = 0;

    const onScroll = () => {
      const sy = window.scrollY;
      const dy = sy - lastScrollY;
      lastScrollY = sy;
      // Scrolling down sends a soft upward gust; scrolling up gently pushes flakes down
      scrollImpulse = Math.max(-14, Math.min(14, scrollImpulse - dy * 0.045));
      if (Math.abs(dy) > 18 && puffs.length < 180) {
        // Shake a couple of delicate snow wisps off the bank when scrolling rapidly
        const rx = Math.random() * width;
        const ry = floorY - getBankHeight(rx);
        emitPuffs(rx, ry, 2, 1.4, 1.3, 0.08);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if (isInteractiveTarget(e.target)) return;

      const x = e.clientX;
      const y = e.clientY;
      pointer.active = true;
      pointer.x = x;
      pointer.y = y;
      pointer.prevX = x;
      pointer.prevY = y;
      pointer.vx = 0;
      pointer.vy = 0;
      pointer.lastMove = performance.now();

      const hit = findBallAt(x, y);
      if (hit) {
        pointer.down = true;
        pointer.downId = e.pointerId;
        pointer.downX = x;
        pointer.downY = y;
        pointer.pendingSnowball = true;
        pointer.canSpawn = false;
        pointer.pendingBallRef = hit;
        return;
      }

      const localH = getBankHeight(x);
      // Generous strip along the bottom snowbank so users can easily grab & roll
      const grabTop = floorY - Math.max(localH + 22, isMobile ? 34 : 44);
      if (y >= grabTop && y <= floorY) {
        pointer.down = true;
        pointer.downId = e.pointerId;
        pointer.downX = x;
        pointer.downY = y;
        pointer.pendingSnowball = true;
        pointer.canSpawn = true;
        pointer.pendingBallRef = null;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const x = e.clientX;
      const y = e.clientY;
      const now = performance.now();

      if (pointer.active) {
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        pointer.vx = pointer.vx * 0.45 + dx * 0.55;
        pointer.vy = pointer.vy * 0.45 + dy * 0.55;
      }
      pointer.prevX = pointer.x;
      pointer.prevY = pointer.y;
      pointer.x = x;
      pointer.y = y;
      pointer.active = true;
      pointer.lastMove = now;

      // Subtle powder brush when merely hovering through the snowbank
      if (!pointer.grabbedBall) {
        const localH = getBankHeight(x);
        if (y >= floorY - localH - 6 && y <= floorY) {
          const speed = Math.hypot(pointer.vx, pointer.vy);
          if (speed > 2.2 && puffs.length < 180) {
            emitPuffs(x, floorY - localH + 2, 1, 1.3 + speed * 0.14, 1.2, 0.08);
          }
        }
      }

      // Activate snowball grab/roll once dragged a few pixels (keeps normal clicks intact)
      if (pointer.down && pointer.pendingSnowball && e.pointerId === pointer.downId) {
        const dist = Math.hypot(x - pointer.downX, y - pointer.downY);
        if (dist >= 3.5) {
          pointer.pendingSnowball = false;
          engageDragStyles();

          let ball = pointer.pendingBallRef;
          if (!ball && pointer.canSpawn) {
            ensureBallCap();
            const startR = isMobile ? 7 : 8;
            const localH = getBankHeight(x);
            ball = {
              id: nextBallId++,
              x,
              y: Math.min(floorY - startR, Math.max(y, floorY - localH)),
              vx: 0,
              vy: 0,
              r: startR,
              angle: 0,
              spin: 0,
              grabbed: true,
              specks: makeSnowballSpecks(),
            };
            snowballs.push(ball);
            emitPuffs(x, ball.y + ball.r * 0.5, 5, 2.0, 1.4, 0.1);
          }
          if (ball) {
            ball.grabbed = true;
            ball.vx = 0;
            ball.vy = 0;
            ball.spin = 0;
            pointer.grabbedBall = ball;
            pointer.prevRollX = x;
          }
          pointer.pendingBallRef = null;
        }
      }

      if (pointer.grabbedBall && e.pointerId === pointer.downId) {
        const b = pointer.grabbedBall;
        const dx = x - pointer.prevRollX;
        pointer.prevRollX = x;

        const targetX = Math.max(b.r, Math.min(width - b.r, x));
        const localH = getBankHeight(targetX);
        const surfaceY = floorY - localH;

        b.x = targetX;
        // Hug snowbank smoothly when dragging near bottom, or lift freely into air when pulled up
        if (y >= surfaceY - b.r * 0.85) {
          b.y = Math.min(floorY - b.r * 0.72, surfaceY - b.r * 0.45);
          const absDx = Math.abs(dx);
          if (absDx > 0.35) {
            const scoopDepth = Math.min(6.5, 1.3 + b.r * 0.085);
            const scoopRad = Math.max(11, b.r * 0.95);
            const scooped = scoopSnow(b.x, scoopRad, scoopDepth);
            // Area-conserving growth + light frost pickup so rolling always feels rewarding
            const growArea = scooped * (isMobile ? 9 : 14) + absDx * (isMobile ? 0.85 : 1.25);
            const newR = Math.min(maxBallR, Math.sqrt(b.r * b.r + growArea * 0.22));
            b.r = newR;
            b.angle += dx / Math.max(6, b.r);
            if (absDx > 1.8 && puffs.length < 220) {
              emitPuffs(
                b.x - Math.sign(dx) * b.r * 0.45,
                floorY - getBankHeight(b.x),
                Math.min(3, Math.ceil(absDx / 9)),
                1.4 + Math.min(2.2, absDx * 0.12),
                1.5,
                0.08
              );
            }
          }
        } else {
          // Lifted in the air!
          b.y = Math.max(b.r, y);
          b.angle += dx * 0.025;
        }
      }
    };

    const endPointer = (e: PointerEvent) => {
      if (pointer.downId !== -1 && e.pointerId !== pointer.downId) return;
      if (pointer.grabbedBall) {
        const b = pointer.grabbedBall;
        b.grabbed = false;
        b.vx = Math.max(-18, Math.min(18, pointer.vx * 1.15));
        b.vy = Math.max(-19, Math.min(15, pointer.vy * 1.08));
        b.spin = b.vx / Math.max(8, b.r);
        pointer.grabbedBall = null;
      }
      pointer.down = false;
      pointer.downId = -1;
      pointer.pendingSnowball = false;
      pointer.canSpawn = false;
      pointer.pendingBallRef = null;
      releaseDragStyles();
    };

    const onPointerLeave = () => {
      pointer.active = false;
      pointer.vx = 0;
      pointer.vy = 0;
    };

    window.addEventListener("resize", resize);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", endPointer, { passive: true });
    window.addEventListener("pointercancel", endPointer, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave);

    const drawSnowbank = (isDark: boolean) => {
      // Back ridge drift (soft parallax-tinted snowbank behind main mound)
      ctx.beginPath();
      ctx.moveTo(0, floorY + 2);
      ctx.lineTo(0, floorY - backRidge[0]);
      for (let i = 1; i < bins - 1; i++) {
        const x0 = i * SEG_W;
        const y0 = floorY - backRidge[i];
        const xMid = (x0 + (i + 1) * SEG_W) * 0.5;
        const yMid = (y0 + (floorY - backRidge[i + 1])) * 0.5;
        ctx.quadraticCurveTo(x0, y0, xMid, yMid);
      }
      ctx.lineTo(width, floorY - backRidge[bins - 1]);
      ctx.lineTo(width, floorY + 2);
      ctx.closePath();
      ctx.fillStyle = isDark ? "rgba(186, 224, 255, 0.2)" : "rgba(147, 197, 253, 0.34)";
      ctx.fill();

      // Main foreground snowbank
      ctx.beginPath();
      ctx.moveTo(0, floorY + 2);
      ctx.lineTo(0, floorY - bank[0]);
      for (let i = 1; i < bins - 1; i++) {
        const x0 = i * SEG_W;
        const y0 = floorY - bank[i];
        const xMid = (x0 + (i + 1) * SEG_W) * 0.5;
        const yMid = (y0 + (floorY - bank[i + 1])) * 0.5;
        ctx.quadraticCurveTo(x0, y0, xMid, yMid);
      }
      ctx.lineTo(width, floorY - bank[bins - 1]);
      ctx.lineTo(width, floorY + 2);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, floorY - maxBankH, 0, floorY);
      if (isDark) {
        grad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
        grad.addColorStop(0.55, "rgba(226, 241, 255, 0.96)");
        grad.addColorStop(0.86, "rgba(186, 214, 245, 0.94)");
        grad.addColorStop(1, "rgba(148, 184, 224, 0.95)");
      } else {
        grad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
        grad.addColorStop(0.5, "rgba(239, 246, 255, 0.96)");
        grad.addColorStop(0.84, "rgba(219, 234, 254, 0.95)");
        grad.addColorStop(1, "rgba(191, 219, 254, 0.95)");
      }
      ctx.fillStyle = grad;
      ctx.fill();

      // Crisp frosted top rim stroke
      ctx.beginPath();
      ctx.moveTo(0, floorY - bank[0]);
      for (let i = 1; i < bins - 1; i++) {
        const x0 = i * SEG_W;
        const y0 = floorY - bank[i];
        const xMid = (x0 + (i + 1) * SEG_W) * 0.5;
        const yMid = (y0 + (floorY - bank[i + 1])) * 0.5;
        ctx.quadraticCurveTo(x0, y0, xMid, yMid);
      }
      ctx.lineTo(width, floorY - bank[bins - 1]);
      ctx.lineWidth = isDark ? 1.6 : 1.4;
      ctx.strokeStyle = isDark ? "rgba(255, 255, 255, 0.95)" : "rgba(147, 197, 253, 0.72)";
      ctx.stroke();

      // Delicate twinkling ice sparkles embedded in the snowbank
      for (const sp of sparkles) {
        const sx = sp.u * width;
        const sh = getBankHeight(sx);
        if (sh < 7) continue;
        const sy = floorY - sh * sp.hFrac;
        const twinkle = Math.max(0, Math.sin(t * sp.speed + sp.phase));
        if (twinkle < 0.55) continue;
        const a = (twinkle - 0.55) / 0.45;
        ctx.save();
        ctx.globalAlpha = a * (isDark ? 0.9 : 0.75);
        ctx.fillStyle = isDark ? "#FFFFFF" : "#60A5FA";
        ctx.beginPath();
        ctx.arc(sx, sy, sp.size * (0.7 + a * 0.45), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    const drawSnowball = (b: Snowball, isDark: boolean) => {
      // Soft contact shadow if close to the snowbank
      const localH = getBankHeight(b.x);
      const distToSurface = floorY - localH - (b.y + b.r);
      if (distToSurface < 46) {
        const prox = Math.max(0, 1 - Math.max(0, distToSurface) / 46);
        ctx.save();
        ctx.globalAlpha = prox * (isDark ? 0.36 : 0.22);
        ctx.fillStyle = isDark ? "#0F172A" : "#3B82F6";
        ctx.beginPath();
        ctx.ellipse(
          b.x,
          floorY - localH + 2,
          b.r * (0.8 + prox * 0.25),
          Math.max(2.5, b.r * 0.2),
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(b.x, b.y);

      // Soft outer frosty halo when grabbed
      if (b.grabbed) {
        const halo = ctx.createRadialGradient(0, 0, b.r * 0.85, 0, 0, b.r + 10);
        halo.addColorStop(0, "rgba(186, 230, 253, 0.38)");
        halo.addColorStop(1, "rgba(186, 230, 253, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, b.r + 10, 0, Math.PI * 2);
        ctx.fill();
      }

      // Main 3D-shaded snow sphere
      const sphereGrad = ctx.createRadialGradient(-b.r * 0.32, -b.r * 0.34, b.r * 0.1, 0, 0, b.r);
      sphereGrad.addColorStop(0, "#FFFFFF");
      sphereGrad.addColorStop(0.55, isDark ? "#EDF5FF" : "#F3F8FF");
      sphereGrad.addColorStop(0.84, isDark ? "#C6DDF6" : "#CFE2F8");
      sphereGrad.addColorStop(1, isDark ? "#9BBCE0" : "#A9C8EB");

      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(0, 0, b.r, 0, Math.PI * 2);
      ctx.fill();

      // Subtle rim line
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = isDark ? "rgba(255,255,255,0.62)" : "rgba(96,165,250,0.45)";
      ctx.stroke();

      // Rotating embedded snow-grain specks so rolling motion reads unmistakably
      ctx.rotate(b.angle);
      for (const sp of b.specks) {
        const sx = Math.cos(sp.a) * sp.d * b.r;
        const sy = Math.sin(sp.a) * sp.d * b.r;
        ctx.fillStyle = sp.bright
          ? "rgba(255,255,255,0.88)"
          : isDark
            ? "rgba(148,184,224,0.48)"
            : "rgba(96,165,250,0.34)";
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1, sp.s * b.r), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    let t = 0;
    const loop = () => {
      if (document.hidden) {
        rafId = requestAnimationFrame(loop);
        return;
      }

      const isDark = document.documentElement.classList.contains("dark");
      if (isDark !== lastDark) {
        lastDark = isDark;
        sprites = buildSnowSprites(isDark);
      }

      t += 1;
      const now = performance.now();
      // Decay cursor velocity when pointer sits still
      if (now - pointer.lastMove > 45) {
        pointer.vx *= 0.85;
        pointer.vy *= 0.85;
      }
      scrollImpulse *= 0.86;

      ctx.clearRect(0, 0, width, height);

      // 1. Update & draw falling snowflakes with cursor repulsion + wind wake
      const touchR = isMobile ? 76 : 118;
      const touchRSq = touchR * touchR;
      const cursorMoving = pointer.active && now - pointer.lastMove < 1200;

      for (const f of flakes) {
        if (cursorMoving) {
          const dx = f.x - pointer.x;
          const dy = f.y - pointer.y;
          const dSq = dx * dx + dy * dy;
          if (dSq < touchRSq && dSq > 0.25) {
            const dist = Math.sqrt(dSq);
            const falloff = 1 - dist / touchR;
            const depthForce = 0.55 + f.depth * 0.85;
            // Radial push away from pointer
            const push = falloff * falloff * 1.15 * depthForce;
            f.vx += (dx / dist) * push;
            f.vy += (dy / dist) * push * 0.72;
            // Coupled swirl wake from cursor velocity
            f.vx += Math.max(-2.6, Math.min(2.6, pointer.vx * 0.11 * falloff * depthForce));
            f.vy += Math.max(-2.2, Math.min(2.2, pointer.vy * 0.08 * falloff * depthForce));
            f.spinBoost = Math.max(-0.18, Math.min(0.18, f.spinBoost + pointer.vx * 0.0028 * falloff));
          }
        }

        // Air damping
        f.vx *= 0.94;
        f.vy *= 0.94;
        f.spinBoost *= 0.95;

        f.x += f.vx + f.driftX + Math.sin(t * f.swaySpeed + f.phase) * f.swayAmp;
        f.y += f.vy + f.speedY + scrollImpulse * 0.28 * f.depth;
        f.angle += f.spin + f.spinBoost;

        if (f.x > width + f.size) f.x = -f.size;
        if (f.x < -f.size) f.x = width + f.size;

        // If scrolled strongly up, wrap flakes coming off top edge back cleanly
        if (f.y < -f.size - 50) f.y = -f.size;

        // Land & accumulate on bottom snowbank!
        const surfaceY = floorY - getBankHeight(f.x);
        if (f.y >= surfaceY) {
          depositSnow(f.x, (0.28 + f.depth * 0.34) * (f.spriteIdx === 3 ? 0.75 : 1.0), 16 + f.size * 0.6);
          if (f.depth > 0.72 && puffs.length < 150) {
            puffs.push({
              x: f.x,
              y: surfaceY,
              vx: (Math.random() - 0.5) * 1.1,
              vy: -0.6 - Math.random() * 0.8,
              r: 1.1 + Math.random() * 1.3,
              alpha: 0.7,
              life: 0,
              maxLife: 16 + Math.random() * 12,
              deposit: 0,
            });
          }
          const respawned = spawnFlake(false);
          f.x = respawned.x;
          f.y = respawned.y;
          f.vx = 0;
          f.vy = 0;
          f.spinBoost = 0;
        }

        ctx.save();
        ctx.globalAlpha = f.alpha;
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);
        const half = f.size / 2;
        ctx.drawImage(sprites[f.spriteIdx], -half, -half, f.size, f.size);
        ctx.restore();
      }

      // 2. Smooth snowbank avalanche relaxation + render
      relaxBank();
      drawSnowbank(isDark);

      // 3. Snowball physics (gravity, wall bounce, bank settling/splat, stacking collisions)
      for (let i = snowballs.length - 1; i >= 0; i--) {
        const b = snowballs[i];
        if (!b.grabbed) {
          b.vy += 0.42; // gravity
          b.vx *= 0.992;
          b.x += b.vx;
          b.y += b.vy;
          b.angle += b.spin;

          // Viewport side wall bounce
          if (b.x - b.r < 0) {
            b.x = b.r;
            b.vx = Math.abs(b.vx) * 0.55;
            b.spin = b.vx / Math.max(8, b.r);
          } else if (b.x + b.r > width) {
            b.x = width - b.r;
            b.vx = -Math.abs(b.vx) * 0.55;
            b.spin = b.vx / Math.max(8, b.r);
          }

          // Top boundary gentle bounce
          if (b.y - b.r < 0) {
            b.y = b.r;
            b.vy = Math.abs(b.vy) * 0.35;
          }

          // Floor / snowbank collision
          const localH = getBankHeight(b.x);
          const restY = floorY - localH * 0.65 - b.r * 0.72;
          if (b.y > restY) {
            const impactSpeed = Math.abs(b.vy);
            if (impactSpeed > 11.5 && b.r > 12) {
              burstSnowball(b);
              snowballs.splice(i, 1);
              continue;
            }
            b.y = restY;
            if (impactSpeed > 2.2) {
              b.vy = -b.vy * 0.24;
              emitPuffs(b.x, floorY - localH, Math.min(8, Math.ceil(impactSpeed)), 2.2, 1.8, 0.08);
            } else {
              b.vy = 0;
            }
            // Rolling friction inside snow
            b.vx *= 0.88;
            b.spin = b.vx / Math.max(8, b.r);
            if (Math.abs(b.vx) < 0.05) {
              b.vx = 0;
              b.spin = 0;
            }
          }
        }
      }

      // Snowball-to-snowball circle resolution (bump & stack snowmen!)
      for (let i = 0; i < snowballs.length; i++) {
        for (let j = i + 1; j < snowballs.length; j++) {
          const a = snowballs[i];
          const b = snowballs[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const minDist = (a.r + b.r) * 0.94; // slight soft snow overlap
          if (dist > 0.001 && dist < minDist) {
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = minDist - dist;
            const aMass = a.grabbed ? 9999 : a.r * a.r;
            const bMass = b.grabbed ? 9999 : b.r * b.r;
            const invTotal = 1 / (aMass + bMass);

            if (!a.grabbed) {
              a.x -= nx * overlap * (bMass * invTotal);
              a.y -= ny * overlap * (bMass * invTotal);
            }
            if (!b.grabbed) {
              b.x += nx * overlap * (aMass * invTotal);
              b.y += ny * overlap * (aMass * invTotal);
            }

            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;
            if (velAlongNormal < 0) {
              const restitution = 0.2;
              const jImp = (-(1 + restitution) * velAlongNormal) / ((a.grabbed ? 0 : 1 / aMass) + (b.grabbed ? 0 : 1 / bMass));
              if (!a.grabbed) {
                a.vx -= (jImp / aMass) * nx;
                a.vy -= (jImp / aMass) * ny;
              }
              if (!b.grabbed) {
                b.vx += (jImp / bMass) * nx;
                b.vy += (jImp / bMass) * ny;
              }
            }
          }
        }
      }

      for (const b of snowballs) {
        drawSnowball(b, isDark);
      }

      // 4. Spray & burst snow puff particles
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i];
        p.life += 1;
        p.vy += 0.14;
        p.vx *= 0.97;
        p.x += p.vx;
        p.y += p.vy;

        const surfaceY = floorY - getBankHeight(p.x);
        if (p.y >= surfaceY || p.life >= p.maxLife) {
          if (p.deposit > 0) depositSnow(p.x, p.deposit, 10);
          puffs.splice(i, 1);
          continue;
        }
        const fade = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = p.alpha * fade;
        ctx.fillStyle = isDark ? "#FFFFFF" : "#EFF6FF";
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      releaseDragStyles();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", endPointer);
      window.removeEventListener("pointercancel", endPointer);
      document.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [active]);

  if (!active) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-40 pointer-events-none"
    />
  );
}
