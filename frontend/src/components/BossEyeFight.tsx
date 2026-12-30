import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Sparkles, Volume2, VolumeX } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "../api/client";
import { BossAudioEngine } from "../lib/bossAudio";
import { useShopStore } from "../stores/useShopStore";

const CANVAS_W = 860;
const CANVAS_H = 548;
const BOSS_CX = CANVAS_W / 2;
const BOSS_CY = 118;
const BOX_X = 220;
const BOX_Y = 282;
const BOX_W = 420;
const BOX_H = 236;
const BOSS_MAX_HP = 420;
const PLAYER_MAX_HP = 100;
const MAX_HEALS = 4;
const HEAL_AMOUNT = 35;

// Rich, large 32x18 organic pixel eye silhouette
const EYE_ROWS = [
  "..............oooo..............",
  "..........ooooddddoooo..........",
  ".......oooddmmmmmmmmddooo.......",
  ".....ooddmmmbbbbbbbbmmmddoo.....",
  "...oodmmbbssssssssssssbbmmdoo...",
  "..odmmbbsswwwwwwwwwwwwssbbmmdo..",
  ".odmbbsswwwwwwwwwwwwwwwwssbbmdo.",
  "odmbbswwwwwwwwwwwwwwwwwwwwsbbmdo",
  "ombbswwwwwwwwwwwwwwwwwwwwwwsbmbo",
  "ombbswwwwwwwwwwwwwwwwwwwwwwsbmbo",
  "odmbbswwwwwwwwwwwwwwwwwwwwsbbmdo",
  ".odmbbsswwwwwwwwwwwwwwwwssbbmdo.",
  "..odmmbbsswwwwwwwwwwwwssbbmmdo..",
  "...oodmmbbssssssssssssbbmmdoo...",
  ".....ooddmmmbbbbbbbbmmmddoo.....",
  ".......oooddmmmmmmmmddooo.......",
  "..........ooooddddoooo..........",
  "..............oooo..............",
];

const HEART_ROWS = [
  ".rr.rr.",
  "rrrrrrr",
  "rrrrrrr",
  ".rrrrr.",
  "..rrr..",
  "...r...",
];

const GREEN_PAL: Record<string, string> = {
  o: "#010503",
  d: "#064E3B",
  m: "#059669",
  b: "#00FF66",
  s: "#6EE7B7",
  w: "#DCFCE7",
};

const RED_PAL: Record<string, string> = {
  o: "#120204",
  d: "#7F1D1D",
  m: "#B91C1C",
  b: "#FF003C",
  s: "#FDA4AF",
  w: "#FFE4E6",
};

type FightState =
  | "intro"
  | "boss_turn"
  | "player_turn"
  | "player_attack"
  | "player_slash"
  | "phase_shift"
  | "won"
  | "lost";

type AttackKind =
  | "green_lasers"
  | "spark_rings"
  | "scanner_wall"
  | "glitch_blocks"
  | "homing_daggers"
  | "heart_slam"
  | "eye_beam"
  | "red_sweep"
  | "cross_volley"
  | "color_beams"
  | "mini_eyes"
  | "vortex_spiral"
  | "eye_sweep_beam"
  | "rewind_attack";

type SlamDir = "left" | "right" | "up" | "down";

interface EyeBeam {
  mode: "aim" | "sweep";
  tx: number;
  ty: number;
  startTx?: number;
  endTx?: number;
  age: number;
  warnTime: number;
  activeTime: number;
  width: number;
  color: string;
  fired: boolean;
}

interface Laser {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  warnTime: number;
  activeTime: number;
  age: number;
  color: string;
  fired: boolean;
  isRewind?: boolean;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  kind: "spark" | "block" | "dagger";
  warn?: number;
  trail: Array<{ x: number; y: number }>;
  aimTx?: number;
  aimTy?: number;
  launched?: boolean;
}

interface Wall {
  axis: "x" | "y";
  pos: number;
  speed: number;
  thickness: number;
  gapStart: number;
  gapSize: number;
  color: string;
  beamMode?: "normal" | "blue" | "orange";
}

interface MiniEye {
  x: number;
  y: number;
  tx: number;
  ty: number;
  age: number;
  warnTime: number;
  fired: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  color: string;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
}

interface RecordedAttack {
  kind: "laser";
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}

interface BossRewardInfo {
  code: string;
  discount_value: number;
  ends_at: string;
}

interface BossEyeFightProps {
  onExit: (result?: { wonPromoCode?: string }) => void;
}

/** Exact distance from point (px, py) to segment (x1, y1)-(x2, y2). Works for X, Y & diagonal beams! */
function distPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 0.001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Wraps text cleanly inside a max width on canvas so it never crosses the battle box border! */
function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Authentic 6-frame Undertale `spr_slice` (pure #FFFFFF 1-bit pixel art, top-to-bottom curled `(` crescent).
 * Rendered on a crisp 16x56 pixel grid scaled up with imageSmoothingEnabled = false.
 */
function drawUndertalePixelSlash(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  p: number
) {
  const frame = Math.min(5, Math.max(0, Math.floor(p * 6)));
  const px = 4; // 16x56 -> 64x224 crisp pixels
  const ox = Math.round(cx - (16 * px) / 2);
  const oy = Math.round(cy - (56 * px) / 2);

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#FFFFFF";

  const put = (col: number, row: number, w = 1, h = 1) => {
    ctx.fillRect(ox + col * px, oy + row * px, w * px, h * px);
  };

  if (frame === 0) {
    put(8, 2, 2, 4);
    put(7, 4, 1, 2);
  } else if (frame === 1) {
    put(9, 2, 2, 3);
    put(8, 5, 2, 5);
    put(7, 10, 2, 5);
    put(7, 15, 1, 3);
  } else if (frame === 2) {
    put(10, 2, 2, 2);
    put(8, 4, 2, 4);
    put(6, 8, 3, 6);
    put(5, 14, 3, 10);
    put(5, 24, 3, 8);
    put(6, 32, 2, 5);
    put(7, 37, 2, 3);
    put(9, 40, 1, 2);
  } else if (frame === 3) {
    put(12, 1, 2, 2);
    put(10, 3, 2, 3);
    put(8, 6, 3, 4);
    put(6, 10, 3, 5);
    put(4, 15, 4, 7);
    put(3, 22, 4, 12);
    put(4, 34, 4, 7);
    put(6, 41, 3, 5);
    put(8, 46, 3, 4);
    put(10, 50, 2, 3);
    put(12, 53, 2, 2);
  } else if (frame === 4) {
    put(5, 31, 2, 5);
    put(6, 36, 3, 6);
    put(8, 42, 3, 5);
    put(10, 47, 2, 4);
    put(12, 51, 2, 3);
    put(14, 54, 1, 2);
  } else {
    put(12, 51, 2, 3);
    put(13, 54, 2, 2);
  }

  ctx.restore();
}

/** Computes a full-span laser segment passing directly through (cx, cy) along direction (dx, dy). */
function buildTargetedLaser(cx: number, cy: number, dx: number, dy: number, span = 460) {
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;
  return {
    x1: cx - ux * span,
    y1: cy - uy * span,
    x2: cx + ux * span,
    y2: cy + uy * span,
  };
}

export function BossEyeFight({ onExit }: BossEyeFightProps) {
  const { t, i18n } = useTranslation();
  const setSavedPromoCode = useShopStore((s) => s.setSavedPromoCode);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<BossAudioEngine | null>(null);
  const tRef = useRef(t);
  tRef.current = t;

  const [uiState, setUiState] = useState<FightState>("intro");
  const [bossPhase, setBossPhase] = useState<1 | 2>(1);
  const [bossHp, setBossHp] = useState(BOSS_MAX_HP);
  const [playerHp, setPlayerHp] = useState(PLAYER_MAX_HP);
  const [healsLeft, setHealsLeft] = useState(MAX_HEALS);
  const [menuIdx, setMenuIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [reward, setReward] = useState<BossRewardInfo | null>(null);
  const [copied, setCopied] = useState(false);
  const [stats, setStats] = useState({ seconds: 0, hits: 0, rank: "S" });

  const gameRef = useRef({
    state: "intro" as FightState,
    stateTimer: 0,
    elapsed: 0,
    hitStop: 0,
    bossPhase: 1 as 1 | 2,
    bossHp: BOSS_MAX_HP,
    playerHp: PLAYER_MAX_HP,
    healsLeft: MAX_HEALS,
    hitsTaken: 0,
    dialogText: "",
    // Player
    px: BOX_X + BOX_W / 2,
    py: BOX_Y + BOX_H / 2,
    lastPx: BOX_X + BOX_W / 2,
    lastPy: BOX_Y + BOX_H / 2,
    movedDist: 0,
    heartTrail: [] as Array<{ x: number; y: number }>,
    invuln: 0,
    // Visual / Juice
    shake: 0,
    bossHitFlash: 0,
    pupilX: 0,
    pupilY: 0,
    lidClose: 0,
    blinkTimer: 2.5,
    spiralAngle: 0,
    rewindFlash: 0,
    rewindBannerTimer: 0,
    // Heart Slam (Sans telekinesis control!)
    slamActive: false,
    slamSub: "telegraph" as "telegraph" | "pull" | "recenter",
    slamDir: "down" as SlamDir,
    slamLastDir: "" as SlamDir | "",
    slamTimer: 0,
    slamVel: 0,
    slamCount: 0,
    slamHitDone: false,
    // Turn logic
    attackKind: "green_lasers" as AttackKind,
    lastAttack: "" as AttackKind | "",
    attackDuration: 6.6,
    spawnTimer: 0,
    echoTimer: 2.5,
    waveIdx: 0,
    beamHint: "" as "" | "blue" | "orange",
    // Attack history for REWIND
    attackHistory: [] as RecordedAttack[],
    rewindQueue: [] as RecordedAttack[],
    // Attack gauge
    gaugeX: 0,
    gaugeDir: 1,
    slashProg: 0,
    pendingDmg: 0,
    pendingCrit: false,
    // Red-form Sans-style sideways dodge!
    pendingDodge: false,
    lastWasDodge: false,
    dodgeDir: 1 as -1 | 1,
    dodgeOffsetX: 0,
    dodgeGhosts: [] as number[],
    // Active entities
    lasers: [] as Laser[],
    eyeBeams: [] as EyeBeam[],
    bullets: [] as Bullet[],
    walls: [] as Wall[],
    miniEyes: [] as MiniEye[],
    particles: [] as Particle[],
    waves: [] as Shockwave[],
    floats: [] as FloatingText[],
    orbiters: Array.from({ length: 10 }, (_, i) => ({
      angle: (i / 10) * Math.PI * 2,
      radiusX: 205 + (i % 2) * 28,
      radiusY: 90 + (i % 3) * 14,
      size: 4 + (i % 3) * 2,
    })),
    keys: new Set<string>(),
    codes: new Set<string>(),
    pointerTarget: null as { x: number; y: number } | null,
    rewardClaimed: false,
  });

  const syncUi = useCallback(() => {
    const g = gameRef.current;
    setUiState(g.state);
    setBossPhase(g.bossPhase);
    setBossHp(g.bossHp);
    setPlayerHp(g.playerHp);
    setHealsLeft(g.healsLeft);
  }, []);

  const ensureAudio = useCallback(() => {
    if (!audioRef.current) audioRef.current = new BossAudioEngine();
    audioRef.current.ensureMusicPlaying();
    return audioRef.current;
  }, []);

  const claimReward = useCallback(async () => {
    const g = gameRef.current;
    if (g.rewardClaimed) return;
    g.rewardClaimed = true;
    const secs = Math.max(1, Math.round(g.elapsed));
    const rank = g.hitsTaken <= 2 ? "S" : g.hitsTaken <= 6 ? "A" : "B";
    setStats({ seconds: secs, hits: g.hitsTaken, rank });

    try {
      const res = await api.post("/promo/claim-boss-reward");
      const info: BossRewardInfo = {
        code: res.data.code,
        discount_value: res.data.discount_value,
        ends_at: res.data.ends_at,
      };
      setReward(info);
      localStorage.setItem("kori_boss_promo", JSON.stringify(info));
      setSavedPromoCode(info.code);
    } catch {
      const fallbackEnd = new Date(Date.now() + 7 * 86400 * 1000).toISOString();
      const info: BossRewardInfo = { code: "EYESLAYER", discount_value: 15, ends_at: fallbackEnd };
      setReward(info);
      localStorage.setItem("kori_boss_promo", JSON.stringify(info));
      setSavedPromoCode(info.code);
    }
  }, [setSavedPromoCode]);

  const burstPixels = (x: number, y: number, color: string, count = 18, speed = 185) => {
    const g = gameRef.current;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * speed;
      g.particles.push({
        x,
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        size: 3 + Math.floor(Math.random() * 5),
        life: 0,
        maxLife: 0.4 + Math.random() * 0.55,
        color,
      });
    }
  };

  const spawnLaser = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width: number,
    warnTime: number,
    activeTime: number,
    color: string,
    isRewind = false
  ) => {
    const g = gameRef.current;
    g.lasers.push({ x1, y1, x2, y2, width, warnTime, activeTime, age: 0, color, fired: false, isRewind });
    if (!isRewind) {
      g.attackHistory.push({ kind: "laser", x1, y1, x2, y2, width });
      if (g.attackHistory.length > 20) g.attackHistory.shift();
    }
  };

  const pickNextSlamDir = (prev: SlamDir | ""): SlamDir => {
    const dirs: SlamDir[] = ["left", "right", "up", "down"];
    const pool = dirs.filter((d) => d !== prev);
    return pool[Math.floor(Math.random() * pool.length)];
  };

  const startBossTurn = useCallback(() => {
    const g = gameRef.current;
    let pool: AttackKind[];
    if (g.bossPhase === 1) {
      // Phase 1 includes Telekinesis Heart Slam & Big Eye Beam!
      pool = ["eye_beam", "heart_slam", "green_lasers", "spark_rings", "scanner_wall", "glitch_blocks", "homing_daggers"];
    } else {
      pool =
        g.attackHistory.length >= 4
          ? ["eye_sweep_beam", "rewind_attack", "cross_volley", "red_sweep", "color_beams", "mini_eyes", "vortex_spiral", "rewind_attack"]
          : ["eye_sweep_beam", "cross_volley", "red_sweep", "color_beams", "mini_eyes", "vortex_spiral"];
    }
    const filtered = pool.filter((k) => k !== g.lastAttack);
    const chosen = filtered[Math.floor(Math.random() * filtered.length)] || pool[0];

    g.lastAttack = chosen;
    g.attackKind = chosen;
    g.attackDuration = chosen === "heart_slam" ? 4.8 : g.bossPhase === 1 ? 6.6 : 7.6;
    g.state = "boss_turn";
    g.stateTimer = 0;
    g.spawnTimer = 0.22;
    g.echoTimer = 2.4;
    g.waveIdx = 0;
    g.beamHint = "";
    g.lasers = [];
    g.eyeBeams = [];
    g.bullets = [];
    g.walls = [];
    g.miniEyes = [];
    g.heartTrail = [];
    g.px = BOX_X + BOX_W / 2;
    g.py = BOX_Y + BOX_H / 2;

    if (chosen === "heart_slam") {
      g.slamActive = true;
      g.slamSub = "telegraph";
      g.slamDir = pickNextSlamDir("");
      g.slamLastDir = g.slamDir;
      g.slamTimer = 0;
      g.slamVel = 0;
      g.slamCount = 0;
      g.slamHitDone = false;
      audioRef.current?.playTelekinesis();
    } else {
      g.slamActive = false;
    }

    if (chosen === "rewind_attack") {
      g.rewindQueue = [...g.attackHistory].reverse().slice(0, 12);
      g.rewindFlash = 1.0;
      g.rewindBannerTimer = 2.2;
      audioRef.current?.playRewind();
    } else {
      g.rewindQueue = [];
    }

    syncUi();
  }, [syncUi]);

  const enterPlayerTurn = useCallback(
    (msg?: string) => {
      const g = gameRef.current;
      g.state = "player_turn";
      g.stateTimer = 0;
      g.slamActive = false;
      g.lasers = [];
      g.eyeBeams = [];
      g.bullets = [];
      g.walls = [];
      g.miniEyes = [];
      g.heartTrail = [];
      g.beamHint = "";
      g.rewindBannerTimer = 0;
      g.dialogText =
        msg ||
        (g.bossPhase === 1 ? tRef.current("boss.dialog_p1") : tRef.current("boss.dialog_p2"));
      setMenuIdx(0);
      syncUi();
    },
    [syncUi]
  );

  const damagePlayer = useCallback(
    (dmg: number, bypassInvuln = false) => {
      const g = gameRef.current;
      if ((!bypassInvuln && g.invuln > 0) || g.state !== "boss_turn") return;
      g.playerHp = Math.max(0, g.playerHp - dmg);
      g.hitsTaken += 1;
      if (!bypassInvuln) g.invuln = 0.85;
      g.shake = Math.max(g.shake, bypassInvuln ? 16 : 12);
      if (bypassInvuln) audioRef.current?.playSlam();
      else audioRef.current?.playHit();
      burstPixels(g.px, g.py, bypassInvuln ? "#00FF66" : "#FF2E5B", bypassInvuln ? 22 : 16, 195);
      g.waves.push({
        x: g.px,
        y: g.py,
        radius: 6,
        maxRadius: bypassInvuln ? 66 : 48,
        life: 0,
        color: bypassInvuln ? "#00FF66" : "#FF003C",
      });
      g.floats.push({
        x: g.px,
        y: g.py - 18,
        vy: -44,
        text: `-${dmg}`,
        color: bypassInvuln ? "#00FF66" : "#FF4D6D",
        life: 0.85,
      });

      if (g.playerHp <= 0) {
        g.state = "lost";
        g.stateTimer = 0;
        g.slamActive = false;
        g.lasers = [];
        g.eyeBeams = [];
        g.bullets = [];
        g.walls = [];
        g.miniEyes = [];
        burstPixels(g.px, g.py, "#FF003C", 40, 230);
        audioRef.current?.playDefeat();
      }
      syncUi();
    },
    [syncUi]
  );

  const executeStrike = useCallback(() => {
    const g = gameRef.current;
    if (g.state !== "player_attack") return;
    const dist = Math.abs(g.gaugeX - 0.5) * 2;
    const acc = Math.max(0, 1 - dist);
    const isCrit = acc >= 0.82;
    let dmg = isCrit ? 62 : acc >= 0.5 ? 46 : 32;

    // Red Form takes 1/3 LESS damage so Phase 2 lasts longer and hits harder!
    if (g.bossPhase === 2) {
      dmg = Math.round(dmg * (2 / 3));
    }

    // Guarantee dramatic Phase 2 transformation right at 50% HP (210)!
    if (g.bossPhase === 1 && g.bossHp - dmg <= BOSS_MAX_HP / 2) {
      dmg = g.bossHp - Math.floor(BOSS_MAX_HP / 2);
    }

    // Red Form Sans-style sidestep dodge (~30% chance, never twice in a row!)
    const willDodge = g.bossPhase === 2 && !g.lastWasDodge && Math.random() < 0.3;
    g.pendingDodge = willDodge;
    g.lastWasDodge = willDodge;
    g.dodgeDir = Math.random() < 0.5 ? -1 : 1;
    g.dodgeGhosts = [];

    g.pendingDmg = Math.max(12, dmg);
    g.pendingCrit = !willDodge && isCrit;
    g.state = "player_slash";
    g.slashProg = 0;
    g.stateTimer = 0;
    if (willDodge) {
      audioRef.current?.playDodge();
    } else if (isCrit) {
      audioRef.current?.playCrit();
    } else {
      audioRef.current?.playSlash();
    }
    syncUi();
  }, [syncUi]);

  const selectAction = useCallback(
    (idx: number) => {
      ensureAudio().playSelect();
      const g = gameRef.current;
      if (g.state !== "player_turn") return;

      if (idx === 0) {
        g.state = "player_attack";
        g.gaugeX = 0.04;
        g.gaugeDir = 1;
        g.stateTimer = 0;
        syncUi();
      } else if (idx === 1) {
        if (g.healsLeft <= 0) {
          g.dialogText = tRef.current("boss.no_heals");
          return;
        }
        g.healsLeft -= 1;
        const gained = Math.min(HEAL_AMOUNT, PLAYER_MAX_HP - g.playerHp);
        g.playerHp = Math.min(PLAYER_MAX_HP, g.playerHp + HEAL_AMOUNT);
        audioRef.current?.playHeal();
        burstPixels(BOSS_CX, BOX_Y + 95, "#00FF66", 20, 140);
        g.waves.push({ x: BOSS_CX, y: BOX_Y + BOX_H / 2, radius: 10, maxRadius: 85, life: 0, color: "#00FF66" });
        g.floats.push({
          x: BOX_X + BOX_W / 2,
          y: BOX_Y + 54,
          vy: -38,
          text: `+${gained || HEAL_AMOUNT} HP`,
          color: "#00FF66",
          life: 0.95,
        });
        g.dialogText = tRef.current("boss.healed_msg", { hp: gained || HEAL_AMOUNT });
        syncUi();
        window.setTimeout(() => {
          if (gameRef.current.state === "player_turn") startBossTurn();
        }, 720);
      } else if (idx === 2) {
        g.dialogText =
          g.bossPhase === 1 ? tRef.current("boss.check_p1") : tRef.current("boss.check_p2");
        window.setTimeout(() => {
          if (gameRef.current.state === "player_turn") startBossTurn();
        }, 1650);
      }
    },
    [ensureAudio, startBossTurn, syncUi]
  );

  const restartFight = useCallback(() => {
    const g = gameRef.current;
    g.state = "intro";
    g.stateTimer = 0;
    g.elapsed = 0;
    g.bossPhase = 1;
    g.bossHp = BOSS_MAX_HP;
    g.playerHp = PLAYER_MAX_HP;
    g.healsLeft = MAX_HEALS;
    g.hitsTaken = 0;
    g.slamActive = false;
    g.pendingDodge = false;
    g.lastWasDodge = false;
    g.dodgeOffsetX = 0;
    g.dodgeGhosts = [];
    g.attackHistory = [];
    g.rewindQueue = [];
    g.lasers = [];
    g.eyeBeams = [];
    g.bullets = [];
    g.walls = [];
    g.miniEyes = [];
    g.particles = [];
    g.waves = [];
    g.floats = [];
    g.heartTrail = [];
    g.invuln = 0;
    g.rewindFlash = 0;
    g.rewindBannerTimer = 0;
    g.lastAttack = "";
    g.rewardClaimed = false;
    g.dialogText = tRef.current("boss.intro_warn");
    setReward(null);
    setCopied(false);
    audioRef.current?.setPhase(1);
    audioRef.current?.startMusic(true);
    syncUi();
  }, [syncUi]);

  // Keyboard bindings (tracks both physical e.code and e.key so WASD works on EN/RU/UZ layouts)
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const c = e.code;
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(c) ||
        ["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)
      ) {
        e.preventDefault();
      }
      audioRef.current?.ensureMusicPlaying();
      gameRef.current.keys.add(k);
      if (c) gameRef.current.codes.add(c);

      if (e.repeat) return;
      const st = gameRef.current.state;
      if (st === "player_turn") {
        if (c === "ArrowLeft" || c === "KeyA" || k === "arrowleft" || k === "a" || k === "ф") {
          setMenuIdx((i) => (i + 2) % 3);
          ensureAudio().playSelect();
        } else if (c === "ArrowRight" || c === "KeyD" || k === "arrowright" || k === "d" || k === "в") {
          setMenuIdx((i) => (i + 1) % 3);
          ensureAudio().playSelect();
        } else if (c === "Enter" || c === "Space" || k === "enter" || k === " ") {
          selectAction(menuIdx);
        }
      } else if (st === "player_attack") {
        if (c === "Enter" || c === "Space" || k === "enter" || k === " ") executeStrike();
      } else if (st === "intro" && (c === "Enter" || c === "Space" || k === "enter" || k === " ")) {
        ensureAudio();
        startBossTurn();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      gameRef.current.keys.delete(e.key.toLowerCase());
      if (e.code) gameRef.current.codes.delete(e.code);
    };
    const clearHeld = () => {
      gameRef.current.keys.clear();
      gameRef.current.codes.clear();
    };
    const onVisibility = () => {
      if (document.hidden) clearHeld();
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", clearHeld);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", clearHeld);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [menuIdx, selectAction, executeStrike, ensureAudio, startBossTurn]);

  // Mount-only Megalovania MP3 + SFX init & disposal
  useEffect(() => {
    gameRef.current.dialogText = tRef.current("boss.intro_warn");
    audioRef.current = new BossAudioEngine();
    audioRef.current.setPhase(1);
    audioRef.current.startMusic(true);
    return () => {
      audioRef.current?.dispose();
      audioRef.current = null;
    };
  }, []);

  // Main 60 FPS Canvas Game Loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const rawDt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const g = gameRef.current;

      if (g.hitStop > 0) {
        g.hitStop = Math.max(0, g.hitStop - rawDt);
        raf = window.requestAnimationFrame(frame);
        return;
      }

      const dt = rawDt;
      g.stateTimer += dt;
      if (g.state !== "won" && g.state !== "lost") g.elapsed += dt;
      if (g.invuln > 0) g.invuln = Math.max(0, g.invuln - dt);
      if (g.shake > 0) g.shake = Math.max(0, g.shake - dt * 30);
      if (g.bossHitFlash > 0) g.bossHitFlash = Math.max(0, g.bossHitFlash - dt * 4.5);
      if (g.rewindFlash > 0) g.rewindFlash = Math.max(0, g.rewindFlash - dt * 2.2);
      if (g.rewindBannerTimer > 0) g.rewindBannerTimer = Math.max(0, g.rewindBannerTimer - dt);

      // Pupil tracking:
      // Normally pupil smoothly follows heart.
      // During HEART_SLAM (Sans telekinesis), PUPIL LEADS the heart toward the target wall!
      let goalX = 0;
      let goalY = 0;
      if (g.slamActive && g.state === "boss_turn") {
        if (g.slamDir === "left") { goalX = -5.2; goalY = 0; }
        else if (g.slamDir === "right") { goalX = 5.2; goalY = 0; }
        else if (g.slamDir === "up") { goalX = 0; goalY = -2.8; }
        else { goalX = 0; goalY = 2.8; }
        g.pupilX += (goalX - g.pupilX) * Math.min(1, dt * 18);
        g.pupilY += (goalY - g.pupilY) * Math.min(1, dt * 18);
      } else {
        const pdx = g.px - BOSS_CX;
        const pdy = g.py - BOSS_CY;
        const pdist = Math.max(1, Math.hypot(pdx, pdy));
        goalX = (pdx / pdist) * Math.min(4.4, pdist / 52);
        goalY = (pdy / pdist) * Math.min(2.1, pdist / 95);
        g.pupilX += (goalX - g.pupilX) * Math.min(1, dt * (g.bossPhase === 2 ? 12 : 8));
        g.pupilY += (goalY - g.pupilY) * Math.min(1, dt * (g.bossPhase === 2 ? 12 : 8));
      }

      // Eyelids blink
      g.blinkTimer -= dt;
      if (g.blinkTimer <= 0) g.blinkTimer = 2.6 + Math.random() * 2.4;
      const inBlink = g.blinkTimer < 0.14;
      const targetLid = inBlink ? 1 : g.state === "phase_shift" ? 0.45 : g.bossPhase === 2 ? 0.16 : 0;
      g.lidClose += (targetLid - g.lidClose) * Math.min(1, dt * 20);

      // Smoothly return boss eye back to center after dodging!
      if (!g.pendingDodge && Math.abs(g.dodgeOffsetX) > 0.4) {
        g.dodgeOffsetX += (0 - g.dodgeOffsetX) * Math.min(1, dt * 10);
        if (Math.abs(g.dodgeOffsetX) <= 0.4) g.dodgeOffsetX = 0;
      }

      // Orbiters
      const orbSpeed = g.bossPhase === 2 ? 1.55 : 0.72;
      for (const orb of g.orbiters) orb.angle += orbSpeed * dt;

      // State machine
      if (g.state === "intro" && g.stateTimer > 1.45) {
        startBossTurn();
      } else if (g.state === "phase_shift") {
        g.shake = 7 + Math.sin(g.stateTimer * 44) * 5;
        if (Math.random() < 0.35) {
          burstPixels(
            BOSS_CX + (Math.random() - 0.5) * 210,
            BOSS_CY + (Math.random() - 0.5) * 90,
            "#FF003C",
            2,
            165
          );
        }
        if (g.stateTimer > 2.15) {
          g.bossPhase = 2;
          g.waves.push({ x: BOSS_CX, y: BOSS_CY, radius: 18, maxRadius: 280, life: 0, color: "#FF003C" });
          audioRef.current?.setPhase(2);
          enterPlayerTurn(tRef.current("boss.phase2_line"));
        }
      } else if (g.state === "player_attack") {
        const meterSpeed = g.bossPhase === 2 ? 1.42 : 1.24;
        g.gaugeX += g.gaugeDir * dt * meterSpeed;
        if (g.gaugeX >= 0.96) { g.gaugeX = 0.96; g.gaugeDir = -1; }
        else if (g.gaugeX <= 0.04) { g.gaugeX = 0.04; g.gaugeDir = 1; }
      } else if (g.state === "player_slash") {
        g.slashProg += dt * 3.1;
        // Animate Sans-style smooth sideways dodge while slash cuts the empty center!
        if (g.pendingDodge) {
          const targetX = g.dodgeDir * 175;
          if (Math.abs(targetX - g.dodgeOffsetX) > 4) {
            g.dodgeGhosts.push(g.dodgeOffsetX);
            if (g.dodgeGhosts.length > 5) g.dodgeGhosts.shift();
          }
          g.dodgeOffsetX += (targetX - g.dodgeOffsetX) * Math.min(1, dt * 16);
        }
        if (g.slashProg >= 1 && g.stateTimer >= (g.pendingDodge ? 0.72 : 0.46)) {
          if (g.pendingDodge) {
            g.floats.push({
              x: BOSS_CX,
              y: BOSS_CY - 48,
              vy: -36,
              text: "MISS",
              color: "#E2E8F0",
              life: 0.95,
            });
            g.pendingDodge = false;
            g.dodgeGhosts = [];
            startBossTurn();
          } else {
            g.bossHp = Math.max(0, g.bossHp - g.pendingDmg);
            g.bossHitFlash = 1;
            if (g.pendingCrit) g.hitStop = 0.065;
            g.shake = g.pendingCrit ? 17 : 9;
            const color = g.pendingCrit ? "#FACC15" : g.bossPhase === 1 ? "#00FF66" : "#FF003C";
            burstPixels(BOSS_CX + g.dodgeOffsetX, BOSS_CY, color, g.pendingCrit ? 32 : 18, 220);
            g.waves.push({ x: BOSS_CX + g.dodgeOffsetX, y: BOSS_CY, radius: 12, maxRadius: g.pendingCrit ? 220 : 140, life: 0, color });
            g.floats.push({
              x: BOSS_CX + g.dodgeOffsetX,
              y: BOSS_CY - 55,
              vy: -52,
              text: g.pendingCrit ? `CRIT -${g.pendingDmg}!` : `-${g.pendingDmg}`,
              color: g.pendingCrit ? "#FACC15" : "#FFFFFF",
              life: 1.05,
            });
            syncUi();

            if (g.bossHp <= 0) {
              g.state = "won";
              g.stateTimer = 0;
              burstPixels(BOSS_CX, BOSS_CY, "#00FF66", 45, 290);
              burstPixels(BOSS_CX, BOSS_CY, "#FF003C", 45, 310);
              audioRef.current?.playVictory();
              claimReward();
              syncUi();
            } else if (g.bossPhase === 1 && g.bossHp <= Math.floor(BOSS_MAX_HP / 2)) {
              g.state = "phase_shift";
              g.stateTimer = 0;
              audioRef.current?.playPhaseShift();
              syncUi();
            } else {
              startBossTurn();
            }
          }
        }
      } else if (g.state === "boss_turn") {
        g.lastPx = g.px;
        g.lastPy = g.py;
        const margin = 15;

        if (g.slamActive) {
          // ==== UNCONTROLLABLE TELEKINETIC HEART SLAM (heart follows boss pupil into wall = 10 dmg!) ====
          g.slamTimer += dt;
          if (g.slamSub === "telegraph") {
            // Pull heart gently toward center opposite the wall while pupil locks on
            const cx = BOX_X + BOX_W / 2;
            const cy = BOX_Y + BOX_H / 2;
            g.px += (cx - g.px) * Math.min(1, dt * 8);
            g.py += (cy - g.py) * Math.min(1, dt * 8);
            if (g.slamTimer >= 0.42) {
              g.slamSub = "pull";
              g.slamTimer = 0;
              g.slamVel = 180;
              g.slamHitDone = false;
              audioRef.current?.playTelekinesis();
            }
          } else if (g.slamSub === "pull") {
            g.slamVel += 2800 * dt;
            if (g.slamDir === "left") g.px -= g.slamVel * dt;
            else if (g.slamDir === "right") g.px += g.slamVel * dt;
            else if (g.slamDir === "up") g.py -= g.slamVel * dt;
            else g.py += g.slamVel * dt;

            const hitWall =
              (g.slamDir === "left" && g.px <= BOX_X + margin) ||
              (g.slamDir === "right" && g.px >= BOX_X + BOX_W - margin) ||
              (g.slamDir === "up" && g.py <= BOX_Y + margin) ||
              (g.slamDir === "down" && g.py >= BOX_Y + BOX_H - margin);

            if (hitWall) {
              g.px = Math.max(BOX_X + margin, Math.min(BOX_X + BOX_W - margin, g.px));
              g.py = Math.max(BOX_Y + margin, Math.min(BOX_Y + BOX_H - margin, g.py));
              if (!g.slamHitDone) {
                g.slamHitDone = true;
                g.slamCount += 1;
                damagePlayer(10, true);
              }
              g.slamSub = "recenter";
              g.slamTimer = 0;
            }
          } else if (g.slamSub === "recenter") {
            const cx = BOX_X + BOX_W / 2;
            const cy = BOX_Y + BOX_H / 2;
            g.px += (cx - g.px) * Math.min(1, dt * 6);
            g.py += (cy - g.py) * Math.min(1, dt * 6);
            if (g.slamTimer >= 0.42) {
              if (g.slamCount >= 3) {
                g.slamActive = false;
                enterPlayerTurn();
              } else {
                g.slamDir = pickNextSlamDir(g.slamLastDir);
                g.slamLastDir = g.slamDir;
                g.slamSub = "telegraph";
                g.slamTimer = 0;
                audioRef.current?.playTelekinesis();
              }
            }
          }
        } else {
          // Normal player heart control
          const speed = g.bossPhase === 2 ? 235 : 220;
          let dx = 0;
          let dy = 0;
          if (g.codes.has("ArrowLeft") || g.codes.has("KeyA") || g.keys.has("arrowleft") || g.keys.has("a") || g.keys.has("ф")) dx -= 1;
          if (g.codes.has("ArrowRight") || g.codes.has("KeyD") || g.keys.has("arrowright") || g.keys.has("d") || g.keys.has("в")) dx += 1;
          if (g.codes.has("ArrowUp") || g.codes.has("KeyW") || g.keys.has("arrowup") || g.keys.has("w") || g.keys.has("ц")) dy -= 1;
          if (g.codes.has("ArrowDown") || g.codes.has("KeyS") || g.keys.has("arrowdown") || g.keys.has("s") || g.keys.has("ы")) dy += 1;

          if (dx !== 0 || dy !== 0) {
            const len = Math.hypot(dx, dy);
            g.px += (dx / len) * speed * dt;
            g.py += (dy / len) * speed * dt;
            g.pointerTarget = null;
          } else if (g.pointerTarget) {
            const pdx = g.pointerTarget.x - g.px;
            const pdy = g.pointerTarget.y - g.py;
            const pd = Math.hypot(pdx, pdy);
            if (pd > 4) {
              const step = Math.min(pd, speed * 1.18 * dt);
              g.px += (pdx / pd) * step;
              g.py += (pdy / pd) * step;
            }
          }
          g.px = Math.max(BOX_X + margin, Math.min(BOX_X + BOX_W - margin, g.px));
          g.py = Math.max(BOX_Y + margin, Math.min(BOX_Y + BOX_H - margin, g.py));
        }

        g.movedDist = Math.hypot(g.px - g.lastPx, g.py - g.lastPy);
        if (g.movedDist > 1.2) {
          g.heartTrail.push({ x: g.px, y: g.py });
          if (g.heartTrail.length > 7) g.heartTrail.shift();
        } else if (g.heartTrail.length > 0 && Math.random() < 0.4) {
          g.heartTrail.shift();
        }

        // Phase 2 low HP: bonus simultaneous mini-rewind echoes!
        if (
          g.bossPhase === 2 &&
          g.bossHp < BOSS_MAX_HP * 0.38 &&
          g.attackKind !== "rewind_attack" &&
          g.attackHistory.length >= 2
        ) {
          g.echoTimer -= dt;
          if (g.echoTimer <= 0) {
            const last = g.attackHistory[Math.floor(Math.random() * g.attackHistory.length)];
            spawnLaser(last.x2, last.y2, last.x1, last.y1, last.width, 0.48, 0.24, "#E879F9", true);
            audioRef.current?.playRewind();
            g.echoTimer = 2.3;
          }
        }

        // Spawn attacks (skip when slamActive owns the turn)
        if (!g.slamActive) {
          g.spawnTimer -= dt;
          if (g.spawnTimer <= 0 && g.stateTimer < g.attackDuration - 0.95) {
            if (g.attackKind === "green_lasers") {
              // Aim directly at player heart's X or Y so standing still NEVER works!
              g.waveIdx += 1;
              const jY = Math.max(BOX_Y + 26, Math.min(BOX_Y + BOX_H - 26, g.py + (Math.random() - 0.5) * 14));
              const jX = Math.max(BOX_X + 26, Math.min(BOX_X + BOX_W - 26, g.px + (Math.random() - 0.5) * 14));
              if (g.waveIdx % 2 === 1) {
                spawnLaser(BOX_X - 10, jY, BOX_X + BOX_W + 10, jY, 22, 0.68, 0.32, "#00FF66");
              } else {
                spawnLaser(jX, BOX_Y - 10, jX, BOX_Y + BOX_H + 10, 22, 0.68, 0.32, "#00FF66");
              }
              if (g.waveIdx % 3 === 0) {
                const seg = buildTargetedLaser(g.px, g.py, 1, 1);
                spawnLaser(seg.x1, seg.y1, seg.x2, seg.y2, 18, 0.78, 0.3, "#00FF66");
              }
              audioRef.current?.playWarning();
              g.spawnTimer = 1.15;
            } else if (g.attackKind === "spark_rings") {
              g.waveIdx += 1;
              const count = 8;
              const offset = g.waveIdx * 0.28;
              for (let i = 0; i < count; i++) {
                const ang = Math.PI * 0.2 + (i / (count - 1)) * Math.PI * 0.6 + Math.sin(offset) * 0.1;
                g.bullets.push({
                  x: BOSS_CX,
                  y: BOSS_CY + 44,
                  vx: Math.cos(ang) * 168,
                  vy: Math.sin(ang) * 168,
                  size: 9,
                  color: "#00FF66",
                  kind: "spark",
                  trail: [],
                });
              }
              audioRef.current?.playCharge();
              g.spawnTimer = 0.82;
            } else if (g.attackKind === "scanner_wall") {
              const gapH = 68;
              const gapStart = BOX_Y + 24 + Math.random() * (BOX_H - gapH - 48);
              const fromLeft = g.waveIdx % 2 === 0;
              g.waveIdx += 1;
              g.walls.push({
                axis: "x",
                pos: fromLeft ? BOX_X + 2 : BOX_X + BOX_W - 14,
                speed: fromLeft ? 158 : -158,
                thickness: 12,
                gapStart,
                gapSize: gapH,
                color: "#00FF66",
                beamMode: "normal",
              });
              audioRef.current?.playWarning();
              g.spawnTimer = 1.48;
            } else if (g.attackKind === "glitch_blocks") {
              // Aim every 2nd block right above the player's X!
              g.waveIdx += 1;
              const bx =
                g.waveIdx % 2 === 0
                  ? Math.max(BOX_X + 24, Math.min(BOX_X + BOX_W - 24, g.px))
                  : BOX_X + 26 + Math.random() * (BOX_W - 52);
              g.bullets.push({
                x: bx,
                y: BOX_Y + 14,
                vx: 0,
                vy: 190 + Math.random() * 60,
                size: 19,
                color: "#10B981",
                kind: "block",
                warn: 0.34,
                trail: [],
              });
              g.spawnTimer = 0.34;
            } else if (g.attackKind === "homing_daggers") {
              const side = g.waveIdx % 4;
              g.waveIdx += 1;
              const sx = side === 0 ? BOX_X + 24 : side === 1 ? BOX_X + BOX_W - 24 : BOX_X + 50 + Math.random() * (BOX_W - 100);
              const sy = side === 2 ? BOX_Y + 24 : side === 3 ? BOX_Y + BOX_H - 24 : BOX_Y + 38 + Math.random() * (BOX_H - 76);
              g.bullets.push({
                x: sx,
                y: sy,
                vx: 0,
                vy: 0,
                size: 11,
                color: "#6EE7B7",
                kind: "dagger",
                warn: 0.62,
                aimTx: g.px,
                aimTy: g.py,
                launched: false,
                trail: [],
              });
              audioRef.current?.playWarning();
              g.spawnTimer = 0.66;
            } else if (g.attackKind === "red_sweep") {
              const fromLeft = g.waveIdx % 2 === 0;
              const gapH = 62;
              const gapStart = BOX_Y + 20 + Math.random() * (BOX_H - gapH - 40);
              g.waveIdx += 1;
              g.walls.push({
                axis: "x",
                pos: fromLeft ? BOX_X + 2 : BOX_X + BOX_W - 22,
                speed: fromLeft ? 215 : -215,
                thickness: 20,
                gapStart,
                gapSize: gapH,
                color: "#FF003C",
                beamMode: "normal",
              });
              for (let i = 0; i < 2; i++) {
                g.bullets.push({
                  x: BOX_X + 45 + Math.random() * (BOX_W - 90),
                  y: BOX_Y + 12,
                  vx: (Math.random() - 0.5) * 40,
                  vy: 140,
                  size: 8,
                  color: "#FDA4AF",
                  kind: "spark",
                  trail: [],
                });
              }
              audioRef.current?.playLaser();
              g.spawnTimer = 1.08;
            } else if (g.attackKind === "cross_volley") {
              // FIXED: ALWAYS locks DIRECTLY onto player's current heart (X/Y orthogonal AND diagonal X!)
              g.waveIdx += 1;
              if (g.waveIdx % 2 === 1) {
                // Orthogonal + cross centered RIGHT ON (g.px, g.py)
                spawnLaser(BOX_X - 10, g.py, BOX_X + BOX_W + 10, g.py, 22, 0.56, 0.28, "#FF003C");
                spawnLaser(g.px, BOX_Y - 10, g.px, BOX_Y + BOX_H + 10, 22, 0.6, 0.28, "#FF003C");
              } else {
                // TRUE Diagonal X-lasers centered RIGHT ON (g.px, g.py)!
                const d1 = buildTargetedLaser(g.px, g.py, 1, 1);
                const d2 = buildTargetedLaser(g.px, g.py, 1, -1);
                spawnLaser(d1.x1, d1.y1, d1.x2, d1.y2, 22, 0.6, 0.28, "#FF003C");
                spawnLaser(d2.x1, d2.y1, d2.x2, d2.y2, 22, 0.64, 0.28, "#FF003C");
              }
              audioRef.current?.playWarning();
              g.spawnTimer = 0.94;
            } else if (g.attackKind === "color_beams") {
              const isBlue = g.waveIdx % 2 === 0;
              const fromLeft = g.waveIdx % 4 < 2;
              g.waveIdx += 1;
              g.beamHint = isBlue ? "blue" : "orange";
              g.walls.push({
                axis: "x",
                pos: fromLeft ? BOX_X + 2 : BOX_X + BOX_W - 24,
                speed: fromLeft ? 200 : -200,
                thickness: 22,
                gapStart: -999,
                gapSize: 0,
                color: isBlue ? "#22D3EE" : "#FB923C",
                beamMode: isBlue ? "blue" : "orange",
              });
              audioRef.current?.playColorBeam();
              g.spawnTimer = 1.42;
            } else if (g.attackKind === "mini_eyes") {
              const corners = [
                { x: BOX_X - 42, y: BOX_Y + 30 },
                { x: BOX_X + BOX_W + 42, y: BOX_Y + 30 },
                { x: BOX_X - 42, y: BOX_Y + BOX_H - 30 },
                { x: BOX_X + BOX_W + 42, y: BOX_Y + BOX_H - 30 },
                { x: BOX_X + BOX_W / 2, y: BOX_Y + BOX_H + 22 },
              ];
              const picked = corners.sort(() => Math.random() - 0.5).slice(0, 3);
              picked.forEach((c) => {
                g.miniEyes.push({ x: c.x, y: c.y, tx: g.px, ty: g.py, age: 0, warnTime: 0.62, fired: false });
              });
              audioRef.current?.playWarning();
              g.spawnTimer = 1.15;
            } else if (g.attackKind === "vortex_spiral") {
              g.spiralAngle += 0.42;
              const arms = 3;
              for (let a = 0; a < arms; a++) {
                const ang = Math.PI * 0.25 + ((Math.sin(g.spiralAngle + a * 2.1) + 1) / 2) * Math.PI * 0.5;
                g.bullets.push({
                  x: BOSS_CX,
                  y: BOSS_CY + 44,
                  vx: Math.cos(ang) * 205,
                  vy: Math.sin(ang) * 205,
                  size: 8,
                  color: a % 2 === 0 ? "#FF003C" : "#F472B6",
                  kind: "spark",
                  trail: [],
                });
              }
              g.spawnTimer = 0.24;
            } else if (g.attackKind === "eye_beam") {
              // Green Boss: Huge pupil-width laser beam with active player-tracking aiming line!
              g.eyeBeams.push({
                mode: "aim",
                tx: g.px,
                ty: g.py,
                age: 0,
                warnTime: 0.84,
                activeTime: 0.44,
                width: 64,
                color: "#00FF66",
                fired: false,
              });
              audioRef.current?.playWarning();
              g.spawnTimer = 1.48;
            } else if (g.attackKind === "eye_sweep_beam") {
              // Red Boss: Massive pupil-width crimson beam sweeping side-to-side across arena!
              const fromLeft = g.waveIdx % 2 === 0;
              g.waveIdx += 1;
              g.eyeBeams.push({
                mode: "sweep",
                tx: fromLeft ? BOX_X + 18 : BOX_X + BOX_W - 18,
                ty: BOX_Y + BOX_H - 12,
                startTx: fromLeft ? BOX_X + 18 : BOX_X + BOX_W - 18,
                endTx: fromLeft ? BOX_X + BOX_W - 18 : BOX_X + 18,
                age: 0,
                warnTime: 0.72,
                activeTime: 2.1,
                width: 68,
                color: "#FF003C",
                fired: false,
              });
              audioRef.current?.playWarning();
              g.spawnTimer = 3.05;
            } else if (g.attackKind === "rewind_attack") {
              const nextRec = g.rewindQueue.shift();
              if (nextRec) {
                spawnLaser(nextRec.x2, nextRec.y2, nextRec.x1, nextRec.y1, nextRec.width, 0.44, 0.24, "#E879F9", true);
                g.rewindFlash = 0.35;
                audioRef.current?.playWarning();
              }
              if (g.waveIdx % 3 === 0) {
                const ang = Math.PI * 0.3 + Math.random() * Math.PI * 0.4;
                g.bullets.push({
                  x: BOSS_CX,
                  y: BOSS_CY + 44,
                  vx: Math.cos(ang) * 215,
                  vy: Math.sin(ang) * 215,
                  size: 9,
                  color: "#E879F9",
                  kind: "spark",
                  trail: [],
                });
              }
              g.waveIdx += 1;
              g.spawnTimer = 0.44;
            }
          }
        }

        // Update ALL lasers (X, Y, AND diagonal!) using exact point-to-segment collision
        g.lasers = g.lasers.filter((l) => {
          l.age += dt;
          if (!l.fired && l.age >= l.warnTime) {
            l.fired = true;
            g.shake = Math.max(g.shake, l.isRewind ? 8 : 6);
            audioRef.current?.playLaser();
          }
          if (l.age >= l.warnTime && l.age <= l.warnTime + l.activeTime) {
            const dist = distPointToSegment(g.px, g.py, l.x1, l.y1, l.x2, l.y2);
            if (dist < l.width * 0.42 + 4) {
              damagePlayer(l.isRewind ? 16 : 14);
            }
          }
          return l.age < l.warnTime + l.activeTime;
        });

        // Update BIG EYE BEAMS shooting straight from Boss Pupil!
        g.eyeBeams = g.eyeBeams.filter((eb) => {
          eb.age += dt;
          // Aiming line actively tracks the player during the first 0.64s, then locks for 0.2s before blast!
          if (eb.mode === "aim" && eb.age < eb.warnTime - 0.2) {
            eb.tx += (g.px - eb.tx) * Math.min(1, dt * 8.5);
            eb.ty += (g.py - eb.ty) * Math.min(1, dt * 8.5);
          }
          if (!eb.fired && eb.age >= eb.warnTime) {
            eb.fired = true;
            g.shake = Math.max(g.shake, eb.mode === "sweep" ? 13 : 10);
            audioRef.current?.playLaser();
          }
          if (eb.mode === "sweep" && eb.age >= eb.warnTime && eb.startTx !== undefined && eb.endTx !== undefined) {
            const prog = Math.min(1, (eb.age - eb.warnTime) / eb.activeTime);
            eb.tx = eb.startTx + (eb.endTx - eb.startTx) * prog;
          }
          if (eb.age >= eb.warnTime && eb.age <= eb.warnTime + eb.activeTime) {
            const sx = BOSS_CX + g.dodgeOffsetX + g.pupilX * 11;
            const sy = BOSS_CY + g.pupilY * 11;
            const dx = eb.tx - sx;
            const dy = eb.ty - sy;
            const len = Math.max(1, Math.hypot(dx, dy));
            const ex = sx + (dx / len) * 620;
            const ey = sy + (dy / len) * 620;
            if (distPointToSegment(g.px, g.py, sx, sy, ex, ey) < eb.width * 0.42 + 4) {
              damagePlayer(eb.mode === "sweep" ? 16 : 14);
            }
          }
          return eb.age < eb.warnTime + eb.activeTime;
        });

        // Update bullets + daggers
        g.bullets = g.bullets.filter((b) => {
          if (b.kind === "dagger") {
            if (b.warn && b.warn > 0) {
              b.warn -= dt;
              b.aimTx = g.px;
              b.aimTy = g.py;
              return true;
            }
            if (!b.launched) {
              b.launched = true;
              const dx = (b.aimTx ?? g.px) - b.x;
              const dy = (b.aimTy ?? g.py) - b.y;
              const len = Math.max(1, Math.hypot(dx, dy));
              b.vx = (dx / len) * 325;
              b.vy = (dy / len) * 325;
              audioRef.current?.playDagger();
            }
          } else if (b.warn && b.warn > 0) {
            b.warn -= dt;
            return true;
          }

          b.trail.push({ x: b.x, y: b.y });
          if (b.trail.length > (b.kind === "dagger" ? 6 : 4)) b.trail.shift();

          b.x += b.vx * dt;
          b.y += b.vy * dt;

          if (b.kind === "block" && b.y >= BOX_Y + BOX_H - b.size * 0.5) {
            burstPixels(b.x, BOX_Y + BOX_H - 4, b.color, 5, 85);
            return false;
          }

          if (
            b.x >= BOX_X - 4 &&
            b.x <= BOX_X + BOX_W + 4 &&
            b.y >= BOX_Y - 4 &&
            b.y <= BOX_Y + BOX_H + 4
          ) {
            if (Math.abs(g.px - b.x) < b.size * 0.55 + 4 && Math.abs(g.py - b.y) < b.size * 0.55 + 4) {
              damagePlayer(b.kind === "dagger" ? 15 : 12);
              return false;
            }
          }
          return b.x > -50 && b.x < CANVAS_W + 50 && b.y > -50 && b.y < CANVAS_H + 50;
        });

        // Update scanner walls & color beams
        g.walls = g.walls.filter((w) => {
          w.pos += w.speed * dt;
          const insideX = g.px >= w.pos - 4 && g.px <= w.pos + w.thickness + 4;
          if (w.axis === "x" && insideX) {
            if (w.beamMode === "blue") {
              if (g.movedDist > 0.8) damagePlayer(14);
            } else if (w.beamMode === "orange") {
              if (g.movedDist <= 0.8) damagePlayer(14);
            } else {
              const inGap = g.py > w.gapStart + 5 && g.py < w.gapStart + w.gapSize - 5;
              if (!inGap) damagePlayer(16);
            }
          }
          return w.pos > BOX_X - 50 && w.pos < BOX_X + BOX_W + 50;
        });

        // Update mini corner eyes
        g.miniEyes = g.miniEyes.filter((m) => {
          m.age += dt;
          if (!m.fired && m.age >= m.warnTime) {
            m.fired = true;
            audioRef.current?.playLaser();
          }
          if (m.age >= m.warnTime && m.age <= m.warnTime + 0.3) {
            const dx = m.tx - m.x;
            const dy = m.ty - m.y;
            const len = Math.max(1, Math.hypot(dx, dy));
            const ex = m.x + (dx / len) * 720;
            const ey = m.y + (dy / len) * 720;
            if (distPointToSegment(g.px, g.py, m.x, m.y, ex, ey) < 9) damagePlayer(15);
          }
          return m.age < m.warnTime + 0.36;
        });

        if (!g.slamActive && g.stateTimer >= g.attackDuration) {
          enterPlayerTurn();
        }
      }

      // Particles, shockwaves & floating texts
      g.particles = g.particles.filter((p) => {
        p.life += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 125 * dt;
        return p.life < p.maxLife;
      });
      g.waves = g.waves.filter((w) => {
        w.life += dt * 2.5;
        w.radius += (w.maxRadius - w.radius) * Math.min(1, dt * 8.5);
        return w.life < 1;
      });
      g.floats = g.floats.filter((f) => {
        f.life -= dt;
        f.y += f.vy * dt;
        f.vy *= 0.93;
        return f.life > 0;
      });

      // ================= RENDER =================
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (ctx) {
        ctx.save();
        ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

        if (g.shake > 0.2) {
          ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
        }

        const isRed = g.bossPhase === 2 || g.state === "phase_shift";
        const isRewind = g.rewindBannerTimer > 0;
        const accent = isRewind ? "#E879F9" : isRed ? "#FF003C" : "#00FF66";

        // Ambient boss aura
        const grd = ctx.createRadialGradient(BOSS_CX, BOSS_CY, 24, BOSS_CX, BOSS_CY, 250);
        grd.addColorStop(0, isRewind ? "rgba(232,121,249,0.28)" : isRed ? "rgba(255,0,60,0.28)" : "rgba(0,255,102,0.22)");
        grd.addColorStop(0.55, isRed ? "rgba(127,29,29,0.12)" : "rgba(6,78,59,0.1)");
        grd.addColorStop(1, "transparent");
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, CANVAS_W, 270);

        // Orbiting pixel energy shards
        if (g.state !== "won") {
          for (const orb of g.orbiters) {
            const ox = BOSS_CX + Math.cos(orb.angle) * orb.radiusX;
            const oy = BOSS_CY + Math.sin(orb.angle) * orb.radiusY;
            ctx.fillStyle = accent;
            ctx.globalAlpha = 0.28 + 0.4 * ((Math.sin(orb.angle) + 1) / 2);
            ctx.fillRect(ox - orb.size / 2, oy - orb.size / 2, orb.size, orb.size);
          }
          ctx.globalAlpha = 1;
        }

        // Giant 32x18 Pixel Eye Boss (shifts sideways when dodging!)
        const pxSize = 11;
        const bw = 32 * pxSize;
        const bh = 18 * pxSize;
        const bob = Math.sin(now * (isRed ? 0.0085 : 0.0045)) * (isRed ? 7 : 5);
        const eyeOx = Math.round(BOSS_CX + g.dodgeOffsetX - bw / 2);
        const eyeOy = Math.round(BOSS_CY - bh / 2 + bob);
        const pupilWorldX = Math.round(eyeOx + (16 + g.pupilX) * pxSize);
        const pupilWorldY = Math.round(eyeOy + (9 + g.pupilY) * pxSize);

        // Afterimage ghosts when the red boss sidesteps!
        if (g.state !== "won" && g.dodgeGhosts.length > 0) {
          g.dodgeGhosts.forEach((gxOff, idx) => {
            const gox = Math.round(BOSS_CX + gxOff - bw / 2);
            ctx.globalAlpha = ((idx + 1) / g.dodgeGhosts.length) * 0.2;
            ctx.fillStyle = "#FF003C";
            ctx.fillRect(gox + 32, eyeOy + 44, bw - 64, bh - 88);
          });
          ctx.globalAlpha = 1;
        }

        if (g.state !== "won") {
          const pal =
            g.bossHitFlash > 0.35
              ? { o: "#FFF", d: "#FFF", m: "#FFF", b: "#FFF", s: "#FFF", w: "#FFF" }
              : isRed
              ? RED_PAL
              : GREEN_PAL;

          if (isRed || isRewind || g.bossHitFlash > 0.1) {
            ctx.globalAlpha = 0.22;
            ctx.fillStyle = isRewind ? "#22D3EE" : "#FF003C";
            ctx.fillRect(eyeOx + 26, eyeOy + 46, bw - 52, bh - 92);
            ctx.fillStyle = "#3B82F6";
            ctx.fillRect(eyeOx + 34, eyeOy + 42, bw - 68, bh - 84);
            ctx.globalAlpha = 1;
          }

          const closedRows = Math.round(g.lidClose * 7.5);
          for (let r = 0; r < 18; r++) {
            const distEdge = Math.min(r, 17 - r);
            if (distEdge < closedRows) continue;
            const row = EYE_ROWS[r];
            for (let c = 0; c < 32; c++) {
              const ch = row[c];
              if (ch === ".") continue;
              ctx.fillStyle = pal[ch];
              ctx.fillRect(eyeOx + c * pxSize, eyeOy + r * pxSize, pxSize, pxSize);
            }
          }

          // Phase 2 crimson veins
          if (isRed && g.bossHitFlash <= 0.35 && closedRows < 5) {
            ctx.fillStyle = "rgba(185,28,28,0.65)";
            ctx.fillRect(eyeOx + 5 * pxSize, eyeOy + 7 * pxSize, 2 * pxSize, pxSize);
            ctx.fillRect(eyeOx + 7 * pxSize, eyeOy + 8 * pxSize, 2 * pxSize, pxSize);
            ctx.fillRect(eyeOx + 25 * pxSize, eyeOy + 10 * pxSize, 2 * pxSize, pxSize);
            ctx.fillRect(eyeOx + 23 * pxSize, eyeOy + 9 * pxSize, 2 * pxSize, pxSize);
          }

          // Smoothly tracked iris & pupil
          if (g.bossHitFlash <= 0.35 && closedRows < 6) {
            ctx.fillStyle = isRewind ? "#581C87" : isRed ? "#450A0A" : "#022C22";
            ctx.fillRect(pupilWorldX - 5 * pxSize, pupilWorldY - 4 * pxSize, 10 * pxSize, 8 * pxSize);
            ctx.fillStyle = isRewind ? "#C026D3" : isRed ? "#991B1B" : "#047857";
            ctx.fillRect(pupilWorldX - 4 * pxSize, pupilWorldY - 3 * pxSize, 8 * pxSize, 6 * pxSize);
            ctx.fillStyle = isRewind ? "#E879F9" : isRed ? "#FF003C" : "#00FF66";
            ctx.fillRect(pupilWorldX - 3 * pxSize, pupilWorldY - 3 * pxSize, 6 * pxSize, 6 * pxSize);
            ctx.fillStyle = isRewind ? "#FAE8FF" : isRed ? "#FECDD3" : "#A7F3D0";
            ctx.fillRect(pupilWorldX - 2 * pxSize, pupilWorldY - 2 * pxSize, 4 * pxSize, 4 * pxSize);

            ctx.fillStyle = "#040206";
            if (isRed) {
              ctx.fillRect(pupilWorldX - Math.round(pxSize * 0.5), pupilWorldY - 3 * pxSize, pxSize, 6 * pxSize);
            } else {
              ctx.fillRect(pupilWorldX - pxSize, pupilWorldY - 2 * pxSize, 2 * pxSize, 4 * pxSize);
            }
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(pupilWorldX - 3 * pxSize, pupilWorldY - 2 * pxSize, pxSize, pxSize);
            ctx.fillRect(pupilWorldX + 2 * pxSize, pupilWorldY + pxSize, Math.round(pxSize * 0.7), Math.round(pxSize * 0.7));
          }

          // Angry brows in Phase 2
          if (isRed && closedRows < 5 && g.bossHitFlash <= 0.35) {
            ctx.fillStyle = "#050001";
            ctx.fillRect(eyeOx + 4 * pxSize, eyeOy + 2 * pxSize, 5 * pxSize, pxSize);
            ctx.fillRect(eyeOx + 8 * pxSize, eyeOy + 3 * pxSize, 5 * pxSize, pxSize);
            ctx.fillRect(eyeOx + 19 * pxSize, eyeOy + 3 * pxSize, 5 * pxSize, pxSize);
            ctx.fillRect(eyeOx + 23 * pxSize, eyeOy + 2 * pxSize, 5 * pxSize, pxSize);
          }

          if (closedRows >= 7) {
            ctx.fillStyle = accent;
            ctx.fillRect(eyeOx + 4 * pxSize, eyeOy + 9 * pxSize, 24 * pxSize, pxSize);
          }

          // Authentic 6-frame Undertale pure white pixel knife slash (`spr_slice`) at CENTER!
          if (g.state === "player_slash") {
            drawUndertalePixelSlash(ctx, BOSS_CX, BOSS_CY, Math.min(1, g.slashProg));
          }
        }

        // Telekinetic tether beam from Boss Pupil to Controlled Heart during HEART_SLAM!
        if (g.slamActive && g.state === "boss_turn") {
          ctx.save();
          ctx.strokeStyle = "rgba(0,255,102,0.72)";
          ctx.lineWidth = 3;
          ctx.setLineDash([8, 6]);
          ctx.shadowColor = "#00FF66";
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.moveTo(pupilWorldX, pupilWorldY);
          ctx.lineTo(g.px, g.py);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        // Shockwave rings
        for (const w of g.waves) {
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - w.life);
          ctx.strokeStyle = w.color;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Battle Box
        ctx.fillStyle = "#020403";
        ctx.fillRect(BOX_X, BOX_Y, BOX_W, BOX_H);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 4;
        ctx.shadowColor = accent;
        ctx.shadowBlur = 14;
        ctx.strokeRect(BOX_X, BOX_Y, BOX_W, BOX_H);
        ctx.shadowBlur = 0;

        // Clean single-line warning hint ABOVE box border (generous room below eye bottom!)
        if (g.state === "boss_turn") {
          let cueText = "";
          let cueColor = accent;
          if (g.slamActive) {
            cueText = tRef.current("boss.hint_slam");
            cueColor = "#00FF66";
          } else if (g.rewindBannerTimer > 0) {
            cueText = tRef.current("boss.rewind_banner");
            cueColor = "#E879F9";
          } else if (g.beamHint === "blue") {
            cueText = tRef.current("boss.hint_blue");
            cueColor = "#22D3EE";
          } else if (g.beamHint === "orange") {
            cueText = tRef.current("boss.hint_orange");
            cueColor = "#FB923C";
          }
          if (cueText) {
            ctx.font = "bold 13px monospace";
            ctx.textAlign = "center";
            ctx.fillStyle = cueColor;
            ctx.fillText(cueText, BOX_X + BOX_W / 2, BOX_Y - 16);
          }
        }

        // Highlight target wall during HEART_SLAM telegraph!
        if (g.slamActive && g.state === "boss_turn" && g.slamSub === "telegraph") {
          ctx.save();
          ctx.fillStyle = "rgba(0,255,102,0.55)";
          if (g.slamDir === "left") ctx.fillRect(BOX_X + 2, BOX_Y + 2, 10, BOX_H - 4);
          else if (g.slamDir === "right") ctx.fillRect(BOX_X + BOX_W - 12, BOX_Y + 2, 10, BOX_H - 4);
          else if (g.slamDir === "up") ctx.fillRect(BOX_X + 2, BOX_Y + 2, BOX_W - 4, 10);
          else ctx.fillRect(BOX_X + 2, BOX_Y + BOX_H - 12, BOX_W - 4, 10);
          ctx.restore();
        }

        // Clip attacks & text STRICTLY INSIDE battle box
        ctx.save();
        ctx.beginPath();
        ctx.rect(BOX_X + 4, BOX_Y + 4, BOX_W - 8, BOX_H - 8);
        ctx.clip();

        if (g.rewindFlash > 0.05) {
          ctx.fillStyle = `rgba(232,121,249,${g.rewindFlash * 0.22})`;
          ctx.fillRect(BOX_X, BOX_Y, BOX_W, BOX_H);
        }

        // Pixel-perfect centered dialogue text inside box on Player Turn (NEVER overlaps borders!)
        if (g.state === "player_turn" && g.dialogText) {
          ctx.font = "bold 17px monospace";
          ctx.fillStyle = isRed ? "#FFE4E6" : "#DCFCE7";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const lines = wrapCanvasText(ctx, `* ${g.dialogText}`, BOX_W - 56);
          const lineH = 26;
          const startY = BOX_Y + BOX_H / 2 - ((lines.length - 1) * lineH) / 2;
          lines.forEach((ln, idx) => {
            ctx.fillText(ln, BOX_X + BOX_W / 2, startY + idx * lineH);
          });
          ctx.textBaseline = "alphabetic";
        }

        // Phase shift banner cleanly INSIDE box
        if (g.state === "phase_shift") {
          ctx.font = "bold 22px monospace";
          ctx.fillStyle = "#FF003C";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const lines = wrapCanvasText(ctx, tRef.current("boss.phase_shift_banner"), BOX_W - 48);
          const startY = BOX_Y + BOX_H / 2 - ((lines.length - 1) * 30) / 2;
          lines.forEach((ln, idx) => {
            ctx.fillText(ln, BOX_X + BOX_W / 2, startY + idx * 30);
          });
          ctx.textBaseline = "alphabetic";
        }

        // Vector lasers (supports horizontal, vertical, AND diagonal X-beams cleanly!)
        for (const l of g.lasers) {
          if (l.age < l.warnTime) {
            const charge = l.age / l.warnTime;
            ctx.strokeStyle = l.color;
            ctx.globalAlpha = 0.35 + 0.55 * Math.sin(l.age * 32);
            ctx.setLineDash([10, 6]);
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(l.x1, l.y1);
            ctx.lineTo(l.x2, l.y2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.globalAlpha = 0.9;
            ctx.fillStyle = l.color;
            const r = 4 + charge * 6;
            if (Math.abs(l.y1 - l.y2) < 1) {
              ctx.fillRect(BOX_X + 6 - r / 2, l.y1 - r / 2, r, r);
              ctx.fillRect(BOX_X + BOX_W - 6 - r / 2, l.y1 - r / 2, r, r);
            } else if (Math.abs(l.x1 - l.x2) < 1) {
              ctx.fillRect(l.x1 - r / 2, BOX_Y + 6 - r / 2, r, r);
              ctx.fillRect(l.x1 - r / 2, BOX_Y + BOX_H - 6 - r / 2, r, r);
            }
            ctx.globalAlpha = 1;
          } else {
            const pulse = 0.88 + 0.2 * Math.sin(l.age * 50);
            const w = l.width * pulse;
            ctx.save();
            ctx.lineCap = "butt";
            ctx.strokeStyle = l.color;
            ctx.lineWidth = w;
            ctx.shadowColor = l.color;
            ctx.shadowBlur = 18;
            ctx.beginPath();
            ctx.moveTo(l.x1, l.y1);
            ctx.lineTo(l.x2, l.y2);
            ctx.stroke();

            ctx.strokeStyle = "#FFFFFF";
            ctx.lineWidth = w * 0.44;
            ctx.shadowBlur = 0;
            ctx.beginPath();
            ctx.moveTo(l.x1, l.y1);
            ctx.lineTo(l.x2, l.y2);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Scanner walls & animated striped Blue/Orange beams
        for (const w of g.walls) {
          ctx.fillStyle = w.color;
          ctx.shadowColor = w.color;
          ctx.shadowBlur = w.beamMode !== "normal" ? 16 : 8;
          if (w.beamMode !== "normal") {
            ctx.fillRect(w.pos, BOX_Y, w.thickness, BOX_H);
            ctx.fillStyle = "rgba(255,255,255,0.5)";
            for (let sy = BOX_Y; sy < BOX_Y + BOX_H; sy += 24) {
              const offset = (now * 0.08) % 24;
              ctx.fillRect(w.pos + 3, sy + offset, w.thickness - 6, 8);
            }
          } else {
            ctx.fillRect(w.pos, BOX_Y, w.thickness, Math.max(0, w.gapStart - BOX_Y));
            ctx.fillRect(w.pos, w.gapStart + w.gapSize, w.thickness, Math.max(0, BOX_Y + BOX_H - (w.gapStart + w.gapSize)));
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(w.pos - 2, w.gapStart - 4, w.thickness + 4, 4);
            ctx.fillRect(w.pos - 2, w.gapStart + w.gapSize, w.thickness + 4, 4);
          }
          ctx.shadowBlur = 0;
        }

        // Projectiles with trails & homing dagger telegraph
        for (const b of g.bullets) {
          if (b.kind === "dagger" && b.warn && b.warn > 0) {
            ctx.strokeStyle = "rgba(110,231,183,0.55)";
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(b.x, b.y);
            ctx.lineTo(b.aimTx ?? g.px, b.aimTy ?? g.py);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = "#A7F3D0";
            ctx.fillRect(b.x - 6, b.y - 6, 12, 12);
            continue;
          }
          if (b.warn && b.warn > 0) {
            ctx.fillStyle = "rgba(0,255,102,0.28)";
            ctx.fillRect(b.x - b.size / 2, BOX_Y, b.size, 22);
            continue;
          }

          for (let i = 0; i < b.trail.length; i++) {
            const tr = b.trail[i];
            ctx.globalAlpha = ((i + 1) / b.trail.length) * 0.42;
            ctx.fillStyle = b.color;
            const s = b.size * (0.45 + (i / b.trail.length) * 0.45);
            ctx.fillRect(tr.x - s / 2, tr.y - s / 2, s, s);
          }
          ctx.globalAlpha = 1;

          ctx.fillStyle = b.color;
          ctx.shadowColor = b.color;
          ctx.shadowBlur = 8;
          ctx.fillRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size);
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(b.x - b.size * 0.22, b.y - b.size * 0.22, b.size * 0.44, b.size * 0.44);
          ctx.shadowBlur = 0;
        }

        // Player heart (RED normally, EMERALD GREEN when controlled by boss telekinesis!)
        if (g.state === "boss_turn" || g.state === "intro") {
          const soulColor = g.slamActive ? "#00FF66" : "#FF003C";
          for (let i = 0; i < g.heartTrail.length; i++) {
            const ht = g.heartTrail[i];
            ctx.globalAlpha = ((i + 1) / g.heartTrail.length) * 0.3;
            ctx.fillStyle = soulColor;
            ctx.fillRect(ht.x - 4, ht.y - 4, 8, 8);
          }
          ctx.globalAlpha = 1;

          const blinkSkip = g.invuln > 0 && Math.floor(now / 65) % 2 === 0;
          if (!blinkSkip) {
            const hp = 2.8;
            const hx = Math.round(g.px - (7 * hp) / 2);
            const hy = Math.round(g.py - (6 * hp) / 2);
            ctx.shadowColor = soulColor;
            ctx.shadowBlur = 12;
            for (let r = 0; r < HEART_ROWS.length; r++) {
              for (let c = 0; c < HEART_ROWS[r].length; c++) {
                if (HEART_ROWS[r][c] === "r") {
                  ctx.fillStyle = soulColor;
                  ctx.fillRect(hx + c * hp, hy + r * hp, hp, hp);
                }
              }
            }
            ctx.shadowBlur = 0;
          }
        }

        // Crisp Stepped Pixel-Art Undertale Target Meter (`spr_target_0` matching reference!)
        if (g.state === "player_attack") {
          const px = 3;
          const cols = 128; // 384px wide
          const maxHalfRows = 14; // 84px tall max at center
          const meterW = cols * px;
          const gx = Math.round(BOX_X + (BOX_W - meterW) / 2);
          const midY = Math.round(BOX_Y + BOX_H / 2 - 10);

          ctx.save();
          ctx.imageSmoothingEnabled = false;

          // 1. Stepped pixel-art eye/almond fill & lime-green pixel outline
          for (let c = 0; c < cols; c++) {
            const norm = Math.abs(c - (cols - 1) / 2) / ((cols - 1) / 2);
            const halfH = Math.max(2, Math.round(Math.pow(1 - norm, 0.72) * maxHalfRows) + 2);
            const x = gx + c * px;
            const topY = midY - halfH * px;
            const totalH = halfH * 2 * px;

            // Black interior
            ctx.fillStyle = "#000000";
            ctx.fillRect(x, topY, px, totalH);

            // Outer lime-green stepped pixel border (top & bottom)
            ctx.fillStyle = "#99E62E";
            ctx.fillRect(x, topY, px, px);
            ctx.fillRect(x, topY + totalH - px, px, px);
            if (c <= 2 || c >= cols - 3) {
              ctx.fillRect(x, topY, px, totalH);
            }

            // Red vertical pixel bars on left & right wings
            if ((c >= 12 && c <= 14) || (c >= 113 && c <= 115)) {
              ctx.fillStyle = "#DC2626";
              ctx.fillRect(x, topY + px, px, totalH - px * 2);
            }
            // Yellow vertical pixel bars closer to center
            if ((c >= 38 && c <= 40) || (c >= 87 && c <= 89)) {
              ctx.fillStyle = "#FACC15";
              ctx.fillRect(x, topY + px, px, totalH - px * 2);
            }
            // Bright green center bullseye zone + pixel ticks
            if (c >= 61 && c <= 66) {
              ctx.fillStyle = c >= 63 && c <= 64 ? "#22C55E" : "#15803D";
              ctx.fillRect(x, topY + px, px, totalH - px * 2);
            }
            if ((c === 59 || c === 68) && halfH > 4) {
              for (let r = -halfH + 2; r < halfH - 1; r += 2) {
                ctx.fillStyle = "#22C55E";
                ctx.fillRect(x, midY + r * px, px, px);
              }
            }
          }

          // 2. Classic horizontal pixel dash specks inside black field (red outer, yellow mid)
          for (const rc of [19, 25, 31, 95, 101, 107]) {
            ctx.fillStyle = "#DC2626";
            ctx.fillRect(gx + rc * px, midY - 4 * px, px * 2, px);
            ctx.fillRect(gx + rc * px, midY + 3 * px, px * 2, px);
          }
          for (const yc of [45, 51, 75, 81]) {
            ctx.fillStyle = "#FACC15";
            ctx.fillRect(gx + yc * px, midY - 5 * px, px * 2, px);
            ctx.fillRect(gx + yc * px, midY, px * 2, px);
            ctx.fillRect(gx + yc * px, midY + 4 * px, px * 2, px);
          }

          // 3. Crisp pixel white vertical target bar with black border
          const barX = Math.round(gx + g.gaugeX * meterW);
          const barH = (maxHalfRows * 2 + 6) * px;
          const barY = midY - Math.round(barH / 2);
          ctx.fillStyle = "#000000";
          ctx.fillRect(barX - 5, barY - 2, 10, barH + 4);
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(barX - 3, barY, 6, barH);
          ctx.restore();

          ctx.font = "bold 13px monospace";
          ctx.fillStyle = "#ECFDF5";
          ctx.textAlign = "center";
          ctx.fillText(tRef.current("boss.strike_hint"), BOX_X + BOX_W / 2, BOX_Y + BOX_H - 18);
        }

        ctx.restore();

        // Render BIG EYE BEAMS shooting straight out of the Boss Pupil across the entire arena!
        for (const eb of g.eyeBeams) {
          const sx = pupilWorldX;
          const sy = pupilWorldY;
          const dx = eb.tx - sx;
          const dy = eb.ty - sy;
          const len = Math.max(1, Math.hypot(dx, dy));
          const ex = sx + (dx / len) * 520;
          const ey = sy + (dy / len) * 520;

          ctx.save();
          if (eb.age < eb.warnTime) {
            const locked = eb.mode === "aim" && eb.age >= eb.warnTime - 0.2;
            // Faint full-width preview band so player sees how wide the pupil beam will be
            ctx.strokeStyle = eb.color;
            ctx.globalAlpha = locked ? 0.26 : 0.12;
            ctx.lineWidth = eb.width;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(ex, ey);
            ctx.stroke();

            // Sharp tracking center line (flashes bright white when locked right before firing!)
            ctx.strokeStyle = locked ? "#FFFFFF" : eb.color;
            ctx.globalAlpha = locked ? 0.95 : 0.65 + 0.3 * Math.sin(eb.age * 28);
            ctx.setLineDash(locked ? [] : [10, 6]);
            ctx.lineWidth = locked ? 4 : 3;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(ex, ey);
            ctx.stroke();
            ctx.setLineDash([]);

            // Growing charge orb right on the pupil!
            ctx.globalAlpha = 0.95;
            ctx.fillStyle = locked ? "#FFFFFF" : eb.color;
            const cr = 18 + (eb.age / eb.warnTime) * (eb.width * 0.55);
            ctx.fillRect(sx - cr / 2, sy - cr / 2, cr, cr);
          } else {
            const pulse = 0.94 + 0.12 * Math.sin(eb.age * 52);
            const w = eb.width * pulse;
            ctx.strokeStyle = eb.color;
            ctx.lineWidth = w;
            ctx.shadowColor = eb.color;
            ctx.shadowBlur = 26;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(ex, ey);
            ctx.stroke();

            ctx.strokeStyle = "#FFFFFF";
            ctx.lineWidth = w * 0.48;
            ctx.shadowBlur = 0;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(ex, ey);
            ctx.stroke();

            // Bright pupil origin flare matching full pupil width
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(sx - w * 0.35, sy - w * 0.35, w * 0.7, w * 0.7);
          }
          ctx.restore();
        }

        // Corner mini eyes & beams
        for (const m of g.miniEyes) {
          const mx = m.x - 16;
          const my = m.y - 10;
          ctx.fillStyle = "#020604";
          ctx.fillRect(mx - 2, my - 2, 36, 24);
          ctx.fillStyle = "#FF003C";
          ctx.fillRect(mx, my + 4, 32, 12);
          ctx.fillStyle = "#050001";
          ctx.fillRect(mx + 12, my + 6, 8, 8);

          const dx = m.tx - m.x;
          const dy = m.ty - m.y;
          const len = Math.max(1, Math.hypot(dx, dy));
          const ex = m.x + (dx / len) * 720;
          const ey = m.y + (dy / len) * 720;
          if (m.age < m.warnTime) {
            ctx.strokeStyle = "rgba(255,0,60,0.72)";
            ctx.setLineDash([6, 6]);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(m.x, m.y);
            ctx.lineTo(ex, ey);
            ctx.stroke();
            ctx.setLineDash([]);
          } else {
            ctx.strokeStyle = "#FF003C";
            ctx.lineWidth = 14;
            ctx.beginPath();
            ctx.moveTo(m.x, m.y);
            ctx.lineTo(ex, ey);
            ctx.stroke();
            ctx.strokeStyle = "#FFFFFF";
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.moveTo(m.x, m.y);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          }
        }

        // Particles
        for (const p of g.particles) {
          ctx.globalAlpha = Math.max(0, 1 - p.life / p.maxLife);
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, p.size, p.size);
        }
        ctx.globalAlpha = 1;

        // Floating damage / heal texts
        ctx.font = "bold 24px monospace";
        ctx.textAlign = "center";
        for (const f of g.floats) {
          ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 1.35));
          ctx.fillStyle = f.color;
          ctx.fillText(f.text, f.x, f.y);
        }
        ctx.globalAlpha = 1;

        ctx.restore();
      }

      raf = window.requestAnimationFrame(frame);
    };

    raf = window.requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [startBossTurn, enterPlayerTurn, damagePlayer, syncUi, claimReward]);

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gameRef.current;
    ensureAudio();
    if (g.state === "player_attack") {
      executeStrike();
      return;
    }
    if (g.state !== "boss_turn" || g.slamActive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
    const y = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
    g.pointerTarget = { x, y };
  };

  const toggleMute = () => {
    const next = ensureAudio().toggleMute();
    setMuted(next);
  };

  const copyPromo = () => {
    if (!reward) return;
    navigator.clipboard?.writeText(reward.code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const bossHpPct = Math.max(0, Math.round((bossHp / BOSS_MAX_HP) * 100));
  const playerHpPct = Math.max(0, Math.round((playerHp / PLAYER_MAX_HP) * 100));
  const isRed = bossPhase === 2 || uiState === "phase_shift";
  const accentText = isRed ? "text-[#FF003C]" : "text-[#00FF66]";
  const accentBorder = isRed ? "border-[#FF003C]" : "border-[#00FF66]";

  const validUntilDate = reward
    ? new Date(reward.ends_at).toLocaleDateString(i18n.language === "en" ? "en-US" : "ru-RU")
    : "";

  const hideBattleChrome = uiState === "won" || uiState === "lost";

  return (
    <div
      className="fixed inset-0 z-[10001] bg-[#020403] text-white void-scanlines flex flex-col items-center justify-center p-2 sm:p-4 select-none overflow-hidden"
      onPointerDown={() => audioRef.current?.ensureMusicPlaying()}
    >
      {uiState === "won" ? (
        <div className="relative z-20 flex flex-col items-center justify-center gap-5 p-6 text-center max-w-lg w-full animate-void-in">
          <div className="inline-flex items-center gap-2 text-[#FACC15] font-mono-num text-xs tracking-[0.22em] uppercase">
            <Sparkles className="w-4 h-4" />
            <span>BOSS_DEFEATED</span>
            <Sparkles className="w-4 h-4" />
          </div>
          <h2 className="font-mono-num text-3xl sm:text-5xl font-extrabold tracking-[0.08em] text-[#00FF66] uppercase drop-shadow-[0_0_24px_rgba(0,255,102,0.55)]">
            {t("boss.win_title")}
          </h2>
          <p className="font-mono-num text-xs sm:text-sm text-white/80 tracking-widest uppercase">
            {t("boss.win_stats", { sec: stats.seconds, hp: playerHp, hits: stats.hits, rank: stats.rank })}
          </p>

          {reward && (
            <div className="w-full border-2 border-[#00FF66] bg-[#04120B] p-5 space-y-2.5 shadow-[0_0_32px_rgba(0,255,102,0.28)]">
              <p className="font-mono-num text-[11px] font-bold tracking-[0.18em] text-emerald-300 uppercase">
                {t("boss.promo_badge", { pct: reward.discount_value })}
              </p>
              <div className="flex items-center justify-center gap-2.5">
                <span className="font-mono-num text-3xl sm:text-4xl font-extrabold tracking-[0.18em] text-[#FACC15]">
                  {reward.code}
                </span>
                <button
                  type="button"
                  onClick={copyPromo}
                  className="p-2.5 border border-[#00FF66]/60 bg-black hover:bg-emerald-500/20 text-[#00FF66] cursor-pointer"
                  aria-label="Copy promo code"
                >
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <p className="font-mono-num text-xs text-emerald-200/95 leading-relaxed">
                {t("boss.promo_weekly_note", { date: validUntilDate })}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={() => onExit({ wonPromoCode: reward?.code || "EYESLAYER" })}
            className="mt-2 px-8 py-3.5 border-2 border-[#00FF66] bg-black hover:bg-emerald-500/20 text-[#00FF66] font-mono-num text-xs sm:text-sm font-bold tracking-[0.18em] uppercase cursor-pointer shadow-[0_0_22px_rgba(0,255,102,0.28)]"
          >
            [ {t("boss.back_site")} ]
          </button>
        </div>
      ) : uiState === "lost" ? (
        <div className="relative z-20 flex flex-col items-center justify-center gap-4 p-6 text-center max-w-md w-full animate-void-in">
          <p className="font-mono-num text-4xl sm:text-6xl font-extrabold tracking-[0.2em] text-[#FF003C] drop-shadow-[0_0_20px_rgba(255,0,60,0.5)]">
            SIGNAL_LOST
          </p>
          <p className="font-mono-num text-xs sm:text-sm text-white/75 tracking-widest uppercase">
            {t("boss.lost_sub")}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-3">
            <button
              type="button"
              onClick={restartFight}
              className="px-7 py-3.5 border-2 border-[#00FF66] bg-black hover:bg-emerald-500/20 text-[#00FF66] font-mono-num text-xs font-bold tracking-[0.18em] uppercase cursor-pointer"
            >
              [ {t("boss.retry")} ]
            </button>
            <button
              type="button"
              onClick={() => onExit()}
              className="px-7 py-3.5 border border-white/40 bg-black hover:bg-white/10 text-white font-mono-num text-xs font-bold tracking-[0.18em] uppercase cursor-pointer"
            >
              [ {t("boss.back_site")} ]
            </button>
          </div>
        </div>
      ) : null}

      {!hideBattleChrome && (
        <>
          <div className="w-full max-w-[860px] flex items-center justify-between gap-3 mb-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between text-xs font-mono-num font-bold tracking-[0.18em] uppercase mb-1">
                <span className={accentText}>
                  {isRed ? "ERR_OVERDRIVE" : "0x00_WATCHER"}
                </span>
                <span className="text-white/80">
                  {bossHp} / {BOSS_MAX_HP}
                </span>
              </div>
              <div className={`h-3 bg-black border ${accentBorder} overflow-hidden`}>
                <div
                  className={`h-full transition-all duration-200 ${isRed ? "bg-[#FF003C]" : "bg-[#00FF66]"}`}
                  style={{ width: `${bossHpPct}%` }}
                />
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleMute}
                aria-label="Toggle sound"
                className={`p-2 border ${accentBorder} bg-black hover:bg-white/10 ${accentText} cursor-pointer`}
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => onExit()}
                className="px-2.5 py-2 border border-white/30 bg-black hover:bg-white/10 text-white/80 font-mono-num text-[10px] font-bold tracking-wider uppercase cursor-pointer"
              >
                ESC
              </button>
            </div>
          </div>

          <div className="relative w-full max-w-[860px] flex items-center justify-center">
            <canvas
              ref={canvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              onPointerDown={handleCanvasPointer}
              onPointerMove={(e) => {
                if (e.buttons === 1 || e.pointerType === "touch") handleCanvasPointer(e);
              }}
              onPointerUp={() => {
                gameRef.current.pointerTarget = null;
              }}
              className="w-full h-auto max-h-[66vh] object-contain touch-none cursor-crosshair"
              style={{ imageRendering: "pixelated" }}
            />
          </div>

          <div className="w-full max-w-[860px] mt-2 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num font-bold tracking-[0.15em] uppercase px-1">
              <div className="flex items-center gap-3">
                <span className="text-white">YOU</span>
                <span className="text-white/65">LV 1</span>
                <div className="flex items-center gap-2">
                  <span className="text-[#FACC15]">HP</span>
                  <div className="w-28 sm:w-40 h-3 bg-red-950 border border-white/30 overflow-hidden">
                    <div
                      className="h-full bg-[#FACC15] transition-all duration-150"
                      style={{ width: `${playerHpPct}%` }}
                    />
                  </div>
                  <span className="text-white tabular-nums">
                    {playerHp}/{PLAYER_MAX_HP}
                  </span>
                </div>
              </div>
              <span className="text-white/55 text-[10px]">
                {uiState === "boss_turn" ? t("boss.move_hint") : `HEAL ${healsLeft}/${MAX_HEALS}`}
              </span>
            </div>

            {uiState === "player_turn" && (
              <div className="grid grid-cols-3 gap-2 sm:gap-4 px-1">
                {[
                  { label: t("boss.act_fight"), sub: "" },
                  { label: t("boss.act_heal"), sub: `(${healsLeft})` },
                  { label: t("boss.act_check"), sub: "" },
                ].map((btn, i) => {
                  const active = menuIdx === i;
                  return (
                    <button
                      key={btn.label}
                      type="button"
                      onMouseEnter={() => setMenuIdx(i)}
                      onClick={() => selectAction(i)}
                      className={`py-2.5 sm:py-3 border-2 font-mono-num text-xs sm:text-sm font-extrabold tracking-[0.16em] uppercase transition-colors cursor-pointer ${
                        active
                          ? "border-[#FACC15] text-[#FACC15] bg-[#FACC15]/10"
                          : `${accentBorder} ${accentText} bg-black hover:bg-white/5`
                      }`}
                    >
                      {active ? `♥ ${btn.label}` : btn.label} {btn.sub}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
