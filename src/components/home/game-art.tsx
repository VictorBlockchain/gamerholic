"use client";

import { useId, type CSSProperties } from "react";
import { Box } from "@chakra-ui/react";

/** Original arcade marks for the home page — no photos. */
export type GameSceneId =
  | "headsUp"
  | "arcade"
  | "team"
  | "tournament"
  | "battle"
  | "pass"
  | "monitor";

const LIME = "#a3ff3d";
const MAGENTA = "#f43fa8";
const VIOLET = "#8b5cf6";
const CYAN = "#22d3ee";
const GOLD = "#fbbf24";
const INK = "#140c22";

/**
 * Classic gaming still: pixel grid, neon marks, centered so square
 * and wide crops both keep the subject.
 */
export function GameScene({ scene }: { scene: GameSceneId }) {
  const uid = useId().replace(/:/g, "");
  const glow =
    scene === "tournament" || scene === "pass"
      ? GOLD
      : scene === "battle"
        ? CYAN
        : scene === "arcade" || scene === "monitor"
          ? VIOLET
          : scene === "team"
            ? CYAN
            : LIME;

  return (
    <Box position="absolute" inset="0" aria-hidden>
      <svg
        viewBox="0 0 640 360"
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <pattern
            id={`${uid}-grid`}
            width="16"
            height="16"
            patternUnits="userSpaceOnUse"
          >
            <rect width="16" height="16" fill="#100818" />
            <circle cx="1" cy="1" r="0.7" fill={LIME} opacity="0.28" />
          </pattern>
          <radialGradient id={`${uid}-glow`} cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor={glow} stopOpacity="0.28" />
            <stop offset="70%" stopColor={glow} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${uid}-lime`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#d8ff8a" />
            <stop offset="100%" stopColor={LIME} />
          </linearGradient>
          <linearGradient id={`${uid}-gold`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffe08a" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
        </defs>
        <rect width="640" height="360" fill={`url(#${uid}-grid)`} />
        <ellipse cx="320" cy="180" rx="210" ry="140" fill={`url(#${uid}-glow)`} />
        <Scatter />
        <EdgeMarks />
        {scene === "headsUp" ? <HeadsUp /> : null}
        {scene === "arcade" ? <Arcade uid={uid} /> : null}
        {scene === "team" ? <Team /> : null}
        {scene === "tournament" ? <Tournament uid={uid} /> : null}
        {scene === "battle" ? <Battle /> : null}
        {scene === "pass" ? <Pass uid={uid} /> : null}
        {scene === "monitor" ? <Monitor /> : null}
      </svg>
    </Box>
  );
}

function Scatter() {
  const dots = [
    [48, 40, LIME],
    [88, 300, MAGENTA],
    [560, 48, CYAN],
    [590, 280, GOLD],
    [70, 180, VIOLET],
    [575, 170, LIME],
  ] as const;
  return (
    <g opacity="0.85">
      {dots.map(([x, y, fill]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="6" height="6" fill={fill} />
      ))}
    </g>
  );
}

/** Power-G coin — the $GAMER mark, drawn, not typed. */
function Coin({
  x,
  y,
  scale = 1,
}: {
  x: number;
  y: number;
  scale?: number;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <circle r="18" fill="#1a1206" stroke={GOLD} strokeWidth="2" />
      <circle
        r="12"
        fill="none"
        stroke={LIME}
        strokeWidth="2.6"
        strokeDasharray="58 18"
        transform="rotate(-30)"
      />
      <path
        d="M-1 -10 v6 M-1 -1.5 h9"
        stroke={LIME}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </g>
  );
}

function Pad({
  x,
  y,
  accent,
  flip,
}: {
  x: number;
  y: number;
  accent: string;
  flip?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -1 : 1} 1)`}>
      <rect
        x="-52"
        y="-30"
        width="104"
        height="60"
        rx="22"
        fill={INK}
        stroke={accent}
        strokeWidth="2.5"
      />
      <rect x="-34" y="-4" width="22" height="8" rx="1" fill={accent} />
      <rect x="-27" y="-11" width="8" height="22" rx="1" fill={accent} />
      <circle cx="22" cy="-8" r="5" fill={MAGENTA} />
      <circle cx="34" cy="2" r="5" fill={CYAN} />
      <circle cx="22" cy="12" r="5" fill={GOLD} />
      <circle cx="10" cy="2" r="5" fill={LIME} />
    </g>
  );
}

function HeadsUp() {
  return (
    <g>
      <Pad x={230} y={168} accent={LIME} />
      <Pad x={410} y={168} accent={MAGENTA} flip />
      <g transform="translate(320 168)">
        <rect
          x="-16"
          y="-16"
          width="32"
          height="32"
          transform="rotate(45)"
          fill={INK}
          stroke={GOLD}
          strokeWidth="2"
        />
        <path d="M-7 -2 h6 l-2 -6 h4 l6 8 -6 8 h-4 l2 -6 h-6 z" fill={GOLD} />
      </g>
      <Health x={178} y={118} color={LIME} />
      <Health x={366} y={118} color={MAGENTA} />
    </g>
  );
}

function Health({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g>
      {Array.from({ length: 6 }, (_, i) => (
        <rect
          key={i}
          x={x + i * 12}
          y={y}
          width="9"
          height="6"
          fill={i < 4 ? color : "#2a2340"}
        />
      ))}
    </g>
  );
}

function Arcade({ uid }: { uid: string }) {
  return (
    <g transform="translate(320 186)">
      <rect x="-70" y="-118" width="140" height="228" rx="12" fill="#1c1230" stroke={VIOLET} strokeWidth="3" />
      <rect x="-58" y="-108" width="116" height="200" rx="10" fill={INK} stroke={LIME} strokeWidth="1.5" />
      <rect x="-48" y="-98" width="96" height="16" rx="3" fill={`url(#${uid}-lime)`} />
      <rect x="-46" y="-74" width="92" height="72" rx="4" fill="#07051a" stroke={CYAN} strokeWidth="1.5" />
      <PixelSprite />
      <circle cx="-16" cy="22" r="10" fill="none" stroke={LIME} strokeWidth="3" />
      <rect x="-18" y="8" width="4" height="16" rx="1" fill={LIME} />
      <circle cx="10" cy="18" r="6" fill={MAGENTA} />
      <circle cx="26" cy="18" r="6" fill={CYAN} />
      <circle cx="18" cy="32" r="6" fill={GOLD} />
      <rect x="-20" y="52" width="40" height="22" rx="3" fill="#0a0614" stroke={GOLD} strokeWidth="1.5" />
      <Coin x={0} y={63} scale={0.55} />
    </g>
  );
}

/** Original 8-bit blob — not a licensed sprite. */
function PixelSprite() {
  const cells = [
    [2, 0],
    [3, 0],
    [1, 1],
    [2, 1],
    [3, 1],
    [4, 1],
    [0, 2],
    [1, 2],
    [2, 2],
    [3, 2],
    [4, 2],
    [5, 2],
    [1, 3],
    [4, 3],
    [2, 4],
    [3, 4],
  ];
  return (
    <g transform="translate(-18 -62)">
      {cells.map(([c, r]) => (
        <rect
          key={`${c}-${r}`}
          x={c * 6}
          y={r * 6}
          width="5"
          height="5"
          fill={r < 2 ? LIME : CYAN}
        />
      ))}
    </g>
  );
}

function MiniPad({
  x,
  y,
  accent,
}: {
  x: number;
  y: number;
  accent: string;
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(0.72)`}>
      <Pad x={0} y={0} accent={accent} />
    </g>
  );
}

function Team() {
  return (
    <g>
      <MiniPad x={196} y={168} accent={LIME} />
      <MiniPad x={278} y={148} accent={CYAN} />
      <MiniPad x={362} y={148} accent={MAGENTA} />
      <MiniPad x={444} y={168} accent={GOLD} />
      <path d="M308 108 h8 l-4 14 h6 l-10 16 -4-12 h-6 z" fill={LIME} />
      <Coin x={320} y={248} scale={0.85} />
    </g>
  );
}

/** Marks at the far edges — visible in wide frames, cropped out of squares. */
function EdgeMarks() {
  return (
    <g>
      <Coin x={64} y={180} scale={0.9} />
      <Coin x={576} y={180} scale={0.9} />
      <g transform="translate(64 78) scale(0.45)">
        <Pad x={0} y={0} accent={CYAN} />
      </g>
      <g transform="translate(576 282) scale(0.45)">
        <Pad x={0} y={0} accent={MAGENTA} />
      </g>
    </g>
  );
}

function Trophy({ uid }: { uid: string }) {
  return (
    <g>
      <path
        d="M-28 -36 h56 v8 c0 22 -12 36 -28 40 c-16 -4 -28 -18 -28 -40 z"
        fill={`url(#${uid}-gold)`}
      />
      <path
        d="M-28 -28 h-14 c0 16 8 24 16 26"
        fill="none"
        stroke={GOLD}
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M28 -28 h14 c0 16 -8 24 -16 26"
        fill="none"
        stroke={GOLD}
        strokeWidth="4"
        strokeLinecap="round"
      />
      <rect x="-6" y="12" width="12" height="14" fill={GOLD} />
      <rect x="-20" y="26" width="40" height="8" rx="2" fill={`url(#${uid}-gold)`} />
    </g>
  );
}

function BracketWing({ flip }: { flip?: boolean }) {
  const s = flip ? -1 : 1;
  return (
    <g transform={`scale(${s} 1)`} fill="none" stroke={LIME} strokeWidth="2">
      <rect x="-118" y="-46" width="28" height="14" />
      <rect x="-118" y="-16" width="28" height="14" />
      <rect x="-118" y="16" width="28" height="14" />
      <rect x="-118" y="46" width="28" height="14" />
      <path d="M-90 -39 h16 v30 h-16" />
      <path d="M-90 23 h16 v30 h-16" />
      <path d="M-74 -24 h16 v48 h-16" />
      <rect x="-58" y="-8" width="22" height="16" stroke={MAGENTA} />
    </g>
  );
}

function Tournament({ uid }: { uid: string }) {
  return (
    <g transform="translate(320 176)">
      <BracketWing />
      <BracketWing flip />
      <Trophy uid={uid} />
      <Coin x={-150} y={78} scale={0.7} />
      <Coin x={150} y={78} scale={0.7} />
      <Coin x={0} y={-78} scale={0.65} />
    </g>
  );
}

function Crest({
  x,
  color,
  flip,
}: {
  x: number;
  color: string;
  flip?: boolean;
}) {
  return (
    <g transform={`translate(${x} 176) scale(${flip ? -1 : 1} 1)`}>
      <path
        d="M-36 -40 h72 l8 18 v36 c0 28 -24 46 -44 54 c-20 -8 -44 -26 -44 -54 v-36 z"
        fill={INK}
        stroke={color}
        strokeWidth="2.5"
      />
      <path d="M-8 -16 h28 l-18 28 h12 l-26 32 8-28 h-14 z" fill={color} />
    </g>
  );
}

function Battle() {
  return (
    <g>
      <Crest x={236} color={CYAN} />
      <Crest x={404} color={GOLD} flip />
      <g transform="translate(320 176)">
        {Array.from({ length: 8 }, (_, i) => (
          <rect
            key={i}
            x="-3"
            y={-46 + i * 12}
            width="6"
            height="6"
            fill={i % 2 ? MAGENTA : LIME}
            transform={`rotate(${i * 18})`}
          />
        ))}
      </g>
    </g>
  );
}

function Pass({ uid }: { uid: string }) {
  return (
    <g transform="translate(320 180) rotate(-8)">
      <rect
        x="-70"
        y="-88"
        width="140"
        height="168"
        rx="8"
        fill={INK}
        stroke={LIME}
        strokeWidth="2.5"
      />
      <rect x="-70" y="-88" width="140" height="28" fill={`url(#${uid}-lime)`} />
      <rect x="-52" y="-40" width="104" height="64" rx="4" fill="#07051a" stroke={VIOLET} strokeWidth="1.5" />
      <g transform="translate(0 28)">
        <PixelSprite />
      </g>
      <Coin x={0} y={58} scale={0.85} />
      <rect x="-78" y="-6" width="8" height="16" fill={MAGENTA} />
      <rect x="70" y="-6" width="8" height="16" fill={MAGENTA} />
    </g>
  );
}

const ART_SCENES: Record<string, GameSceneId> = {
  "/art/chibi-heads-up.jpg": "headsUp",
  "/art/chibi-arcade-friends.jpg": "arcade",
  "/art/chibi-team-highfive.jpg": "team",
  "/art/chibi-team-win.jpg": "tournament",
  "/art/hero-arena.jpg": "tournament",
  "/art/host-booth.jpg": "monitor",
  "/art/arcade-cabinet.jpg": "arcade",
  "/art/xft-battle.jpg": "battle",
  "/art/gear-icp.jpg": "headsUp",
  "/art/battle/neon-fang.jpg": "battle",
  "/art/battle/iron-chorus.jpg": "battle",
  "/art/arcade-covers/neon-cabinet.jpg": "arcade",
  "/art/arcade-covers/prize-crown.jpg": "tournament",
  "/art/arcade-covers/volt-arena.jpg": "battle",
  "/art/arcade-covers/cyan-live.jpg": "monitor",
  "/art/arcade-covers/attr-chamber.jpg": "pass",
  "/art/profile-covers/gamerholic-neon.jpg": "arcade",
  "/art/profile-covers/gamer-cyan.jpg": "monitor",
  "/art/profile-covers/gamerholic-prize.jpg": "tournament",
  "/art/profile-covers/gamer-violet.jpg": "battle",
  "/art/profile-covers/gamerholic-volt.jpg": "headsUp",
};

function artPath(url?: string | null): string {
  if (!url) return "";
  const raw = url.split("?")[0];
  if (raw.startsWith("http")) {
    try {
      return new URL(raw).pathname;
    } catch {
      return raw;
    }
  }
  return raw;
}

/** Known decorative stills → game scene. Photos and uploads stay null. */
export function sceneForArtUrl(url?: string | null): GameSceneId | null {
  return ART_SCENES[artPath(url)] ?? null;
}

/**
 * Drop-in for a cover or avatar `<img>`. Preset game art renders as SVG.
 * Brand marks, shop photos, and uploads pass through.
 */
export function GameCover({
  src,
  alt = "",
  style,
}: {
  src?: string | null;
  alt?: string;
  style?: CSSProperties;
}) {
  const scene = sceneForArtUrl(src);
  if (scene) {
    return (
      <Box position="relative" w="100%" h="100%" overflow="hidden">
        <GameScene scene={scene} />
      </Box>
    );
  }
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      style={{
        width: "100%",
        height: "100%",
        objectFit: "cover",
        display: "block",
        ...style,
      }}
    />
  );
}

function Monitor() {
  return (
    <g transform="translate(320 178)">
      <rect x="-92" y="-70" width="150" height="112" rx="8" fill={INK} stroke={CYAN} strokeWidth="2.5" />
      <rect x="-80" y="-58" width="126" height="78" fill="#07051a" />
      <circle r="18" fill="none" stroke={LIME} strokeWidth="2" />
      <circle r="3" fill={MAGENTA} />
      <path d="M-18 0 h10 M8 0 h10 M0 -18 v10 M0 8 v10" stroke={LIME} strokeWidth="2" />
      {Array.from({ length: 6 }, (_, i) => (
        <rect
          key={i}
          x={-74 + i * 20}
          y={28}
          width="14"
          height="3"
          fill={i < 4 ? CYAN : "#2a2340"}
          opacity="0.8"
        />
      ))}
      <rect x="-28" y="46" width="56" height="10" rx="2" fill="#241838" />
      <g transform="translate(108 8)">
        <circle r="28" fill={INK} stroke={GOLD} strokeWidth="2.5" />
        <path
          d="M-12 -4 a12 12 0 0 1 24 0"
          fill="none"
          stroke={GOLD}
          strokeWidth="3"
        />
        <circle cx="-14" cy="-2" r="4" fill={GOLD} />
        <circle cx="14" cy="-2" r="4" fill={GOLD} />
      </g>
    </g>
  );
}
