import { useEffect, useRef } from "react";

interface SnowCanvasProps {
  active: boolean;
}

interface Flake {
  x: number;
  y: number;
  size: number;
  speedY: number;
  driftX: number;
  swayAmp: number;
  swaySpeed: number;
  phase: number;
  angle: number;
  spin: number;
  alpha: number;
  spriteIdx: number;
  depth: number; // 0.35 far bokeh -> 1.0 crisp foreground
}

/**
 * Generates ultra-crisp, frosted crystalline snowflake sprites once on an offscreen canvas.
 * Renders soft glacial-white centers with delicate icy-blue rims so flakes look genuinely
 * photographic & Apple-grade on BOTH bright white and deep midnight winter backgrounds!
 */
function buildSnowSprites(isDark: boolean): HTMLCanvasElement[] {
  const sprites: HTMLCanvasElement[] = [];
  const res = 96;
  const half = res / 2;

  const coreColor = isDark ? "rgba(255, 255, 255, 1)" : "rgba(255, 255, 255, 0.96)";
  const edgeColor = isDark ? "rgba(186, 230, 253, 0.85)" : "rgba(96, 165, 250, 0.62)";
  const haloColor = isDark ? "rgba(125, 211, 252, 0.32)" : "rgba(147, 197, 253, 0.28)";

  // Helper to paint soft frosty halo behind crystal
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

  // Sprite 0: Intricate fern-like dendritic hexagonal crystal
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
      // Main shaft
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -34);
      ctx.stroke();

      // Inner bright core line
      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -34);
      ctx.stroke();
      ctx.strokeStyle = edgeColor;

      // 3 symmetric branch pairs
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
      // Diamond tip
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

  // Sprite 1: Delicate star crystal with hexagonal inner plate
  {
    const c = document.createElement("canvas");
    c.width = c.height = res;
    const ctx = c.getContext("2d")!;
    paintHalo(ctx, 38);
    ctx.translate(half, half);
    // Frosted inner hexagon
    ctx.fillStyle = isDark ? "rgba(224,242,254,0.35)" : "rgba(186,230,253,0.28)";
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

  // Sprite 2: Sparkling diamond 4-point frost glint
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

  // Sprite 3: Ultra-soft depth-of-field bokeh snowball
  {
    const c = document.createElement("canvas");
    c.width = c.height = res;
    const ctx = c.getContext("2d")!;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, 36);
    if (isDark) {
      grad.addColorStop(0, "rgba(255,255,255,0.92)");
      grad.addColorStop(0.35, "rgba(224,242,254,0.45)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
    } else {
      grad.addColorStop(0, "rgba(255,255,255,0.95)");
      grad.addColorStop(0.3, "rgba(147,197,253,0.42)");
      grad.addColorStop(0.65, "rgba(191,219,254,0.14)");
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

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    let lastDark = document.documentElement.classList.contains("dark");
    let sprites = buildSnowSprites(lastDark);

    const isMobile = width < 768;
    const lowEnd = (navigator.hardwareConcurrency || 4) <= 4;
    const count = isMobile ? 16 : lowEnd ? 22 : 30;

    const flakes: Flake[] = Array.from({ length: count }, (_, idx) => {
      const spriteIdx = idx % 10 < 3 ? 0 : idx % 10 < 6 ? 1 : idx % 10 < 8 ? 2 : 3;
      const depth = 0.35 + Math.random() * 0.55;
      const baseSize = spriteIdx === 3 ? 10 : spriteIdx === 2 ? 12 : 16;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        size: baseSize * depth + Math.random() * 5,
        speedY: (0.35 + Math.random() * 0.5) * depth,
        driftX: (Math.random() - 0.5) * 0.2,
        swayAmp: (0.3 + Math.random() * 0.45) * depth,
        swaySpeed: 0.005 + Math.random() * 0.009,
        phase: Math.random() * Math.PI * 2,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.008,
        alpha: lastDark ? 0.28 + depth * 0.38 : 0.16 + depth * 0.2,
        spriteIdx,
        depth,
      };
    });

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
      ctx.clearRect(0, 0, width, height);

      for (const f of flakes) {
        f.y += f.speedY;
        f.x += f.driftX + Math.sin(t * f.swaySpeed + f.phase) * f.swayAmp;
        f.angle += f.spin;

        if (f.y > height + f.size) {
          f.y = -f.size;
          f.x = Math.random() * width;
        }
        if (f.x > width + f.size) f.x = -f.size;
        if (f.x < -f.size) f.x = width + f.size;

        ctx.save();
        ctx.globalAlpha = f.alpha;
        ctx.translate(f.x, f.y);
        ctx.rotate(f.angle);
        const half = f.size / 2;
        ctx.drawImage(sprites[f.spriteIdx], -half, -half, f.size, f.size);
        ctx.restore();
      }

      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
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
