/**
 * Crypto Ballers League ↔ Gamerholic High Score Arcade.
 *
 * CBL Arcade Run is a **server-run** five-minute CPU match: the CBL court
 * service owns the clock, resolves input and writes the final score. The
 * platform therefore never reads a score from the iframe; a paid run only
 * becomes an arcade leaderboard entry when the court service returns the
 * recorded result for the attempt that the platform launched.
 *
 * Money path (see `notes/design/cbl-arcade-integration.md`):
 *   insert (USD-pegged $0.25 → ICP, amount derived on-chain)
 *     → platform secure session (idempotency key + clock record)
 *     → CBL Arcade Run with `attempt = <platform session id>`
 *     → manual submit or regulation horn → court service result
 *     → verified result → arcade settlement (top-10 defenders above you)
 */

import type { ArcadeGame } from "./types";
import { PAYOUT_TOP_N_MAX, payoutWeights } from "./prize";

/** Stable cabinet id. Also the canister memo/escrow key for inserts. */
export const CBL_GAME_ID = "cbl";

/** Insert price in USD micros — $0.25. Mirrors the canister default. */
export const CBL_INSERT_USD_MICROS = 250_000;

/** Run length: five minutes of live game time, owned by the court service. */
export const CBL_ARCADE_PLAY_TIME_SEC = 300;

/** This board pays the top ten players whose score the run did not beat. */
export const CBL_PAYOUT_TOP_N = PAYOUT_TOP_N_MAX;

/** Seat the court service fills with its bot in Arcade Run rooms. */
export const CBL_CPU_SEAT = "cbl-cpu";

/** Reasons a CBL Arcade Run can end. Only these count as a completed run. */
export const CBL_QUALIFYING_REASONS = ["final", "manual"] as const;
export type CblFinishReason = (typeof CBL_QUALIFYING_REASONS)[number];

/** Platform end reason recorded when the authoritative result lands. */
export function cblArcadeEndReason(
  reason: string,
): "timer" | "manual" {
  return reason === "manual" ? "manual" : "timer";
}

/**
 * The cabinet as it appears in the /arcade catalog.
 *
 * `playFee` is a nominal ICP value used by generic catalog copy; the paid
 * insert always re-derives its amount from the canister's USD policy, so the
 * number shown on the CBL card comes from `getCblInsertPolicy`.
 */
export const CBL_ARCADE_GAME: ArcadeGame = {
  id: CBL_GAME_ID,
  title: "CBL · Crypto Ballers League",
  description:
    "Five-minute Arcade Run against the CBL All-Stars. Insert a quarter in ICP, post your points, and the top ten players you fail to beat split the pot.",
  rules:
    "Insert $0.25 in ICP to start an Arcade Run. The court service runs the five-minute clock; inbounds stop it. Submit your score any time or let the regulation horn submit it for you. Only completed server-run CPU games rank. Ordering: points, then point differential, then earliest insertion. The top ten players above your score split 95.5% of your insert (declining weights); a new high score refunds your insert.",
  imageUrl: "/art/arcade-cabinet.jpg",
  css: "",
  gameCode: "",
  engine: "phaser3",
  playFee: 0.05,
  playFeeToken: "ICP",
  payoutTopN: CBL_PAYOUT_TOP_N,
  /** "Top ten players whose score you didn't beat" — ties count. */
  payoutIncludeTies: true,
  playTimeSec: CBL_ARCADE_PLAY_TIME_SEC,
  creator: "Gamerholic",
  creatorPrincipal: "",
  escrowId: "gh-arcade-escrow-cbl",
  linkedLabelId: 0,
  acceptedGameAssets: [],
  plays: 0,
  highScore: 0,
  createdAt: "2026-11-25T00:00:00.000Z",
  published: true,
  status: "live",
  upvotes: 0,
  upvotedBy: [],
  approvedAt: "2026-11-25T00:00:00.000Z",
};

export function isCblGame(gameId: string | null | undefined): boolean {
  return gameId === CBL_GAME_ID;
}

/** Declining rank weights the board pays (rank 1 → rank 10). */
export function cblPayoutWeights(): number[] {
  return payoutWeights(CBL_PAYOUT_TOP_N);
}

/** "$0.25 · 0.05 ICP @ $5.00/ICP" style label. */
export function describeCblInsert(usd: number, feeIcp: number, rate: number): string {
  const usdLabel = `$${usd.toFixed(2)}`;
  const icpLabel = `${feeIcp.toFixed(feeIcp < 0.1 ? 4 : 3).replace(/0+$/, "").replace(/\.$/, "")} ICP`;
  const rateLabel = rate > 0 ? ` @ $${rate.toFixed(2)}/ICP` : "";
  return `${usdLabel} · ${icpLabel}${rateLabel}`;
}

// ── Court service transport ─────────────────────────────────────────────────

/**
 * HTTP base of the CBL court service (the WS peer of `/court`).
 *
 * Resolution order mirrors `public/cbl/online.js`:
 * 1. `NEXT_PUBLIC_CBL_SERVICE_URL` when set (production: the hosted service);
 * 2. local dev heuristics (3020 → :8520, 8497 → :8518);
 * 3. same origin (when the cabinet is served by the court service itself).
 */
export function cblServiceHttpBase(): string | null {
  const configured = (process.env.NEXT_PUBLIC_CBL_SERVICE_URL || "").trim();
  if (configured) return configured.replace(/\/+$/, "").replace(/^ws/, "http");
  if (typeof window === "undefined") return null;
  const { protocol, hostname, port, origin } = window.location;
  const local =
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname.endsWith(".localhost");
  if (local && port === "3020") return "http://127.0.0.1:8520";
  if (local && port === "8497") return "http://127.0.0.1:8518";
  if (protocol === "http:" || protocol === "https:") return origin;
  return null;
}

/** WebSocket URL the cabinet iframe should use, when the platform must set it. */
export function cblServiceSocketUrl(): string | null {
  const base = cblServiceHttpBase();
  if (!base) return null;
  return `${base.replace(/^http/, "ws")}/court`;
}

export type CblArcadeResult = {
  id: string;
  mode: string;
  /** Platform session id the run was launched for (null for CBL-only rooms). */
  attempt: string | null;
  reason: string;
  /** [human, CPU] points for Arcade Run rooms. */
  score: [number, number];
  players: string[];
  names: string[];
  at: number;
};

export type CblVerifiedRun = {
  matchId: string;
  attempt: string;
  playerPoints: number;
  cpuPoints: number;
  margin: number;
  reason: CblFinishReason;
};

export type CblVerifyError =
  | "service_unavailable"
  | "attempt_mismatch"
  | "not_arcade_mode"
  | "seat_mismatch"
  | "unfinished_run"
  | "bad_score";

export type CblVerification =
  | { ok: true; run: CblVerifiedRun }
  | { ok: false; error: CblVerifyError; message: string };

const VERIFY_MESSAGES: Record<CblVerifyError, string> = {
  service_unavailable:
    "The court service did not return a result for this run. Retry in a moment — nothing is submitted until it does.",
  attempt_mismatch:
    "That result belongs to a different attempt. Only the run started from this insert can be submitted.",
  not_arcade_mode: "Only a completed Arcade Run (vs CPU) can be submitted to this board.",
  seat_mismatch: "The result does not show the CPU in the away seat, so it is not an Arcade Run.",
  unfinished_run:
    "The run has not finished on the court service yet. Finish the five minutes or end the run, then submit.",
  bad_score: "The court service returned a score this board cannot accept.",
};

/** Normalize one court-service result payload. Never trusts the iframe. */
export function parseCblArcadeResult(raw: unknown): CblArcadeResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id) return null;
  if (!Array.isArray(r.score) || r.score.length !== 2) return null;
  const score = r.score.map((v) => Number(v));
  if (!score.every((v) => Number.isSafeInteger(v) && v >= 0)) return null;
  if (!Array.isArray(r.players) || !Array.isArray(r.names)) return null;
  return {
    id: r.id,
    mode: String(r.mode || ""),
    attempt: typeof r.attempt === "string" && r.attempt ? r.attempt : null,
    reason: String(r.reason || ""),
    score: [score[0]!, score[1]!],
    players: r.players.map(String),
    names: r.names.map(String),
    at: Number(r.at) || 0,
  };
}

/**
 * Check a court-service result against the attempt this page launched.
 * This is the only path that may produce an official CBL arcade score.
 */
export function verifyCblArcadeRun(
  result: CblArcadeResult | null,
  attempt: string,
): CblVerification {
  if (!result) {
    return { ok: false, error: "service_unavailable", message: VERIFY_MESSAGES.service_unavailable };
  }
  if (!attempt || result.attempt !== attempt) {
    return { ok: false, error: "attempt_mismatch", message: VERIFY_MESSAGES.attempt_mismatch };
  }
  if (result.mode !== "arcade") {
    return { ok: false, error: "not_arcade_mode", message: VERIFY_MESSAGES.not_arcade_mode };
  }
  if (result.players.length !== 2 || result.players[1] !== CBL_CPU_SEAT) {
    return { ok: false, error: "seat_mismatch", message: VERIFY_MESSAGES.seat_mismatch };
  }
  if (!(CBL_QUALIFYING_REASONS as readonly string[]).includes(result.reason)) {
    return { ok: false, error: "unfinished_run", message: VERIFY_MESSAGES.unfinished_run };
  }
  const [playerPoints, cpuPoints] = result.score;
  if (!Number.isSafeInteger(playerPoints) || playerPoints < 0) {
    return { ok: false, error: "bad_score", message: VERIFY_MESSAGES.bad_score };
  }
  return {
    ok: true,
    run: {
      matchId: result.id,
      attempt,
      playerPoints,
      cpuPoints,
      margin: playerPoints - cpuPoints,
      reason: result.reason as CblFinishReason,
    },
  };
}

/**
 * Platform challenge (Heads Up) results.
 *
 * Seat 0 is always the challenge creator, seat 1 the opponent — the cabinet
 * passes that mapping at launch and the court service pins it, so score
 * attribution never depends on who joined the room first.
 */
export type CblChallengeResult = {
  id: string;
  mode: string;
  challenge: string;
  reason: string;
  score: [number, number];
  players: string[];
  seatPrincipals: (string | null)[];
  winner: string | null;
  at: number;
};

export type CblChallengeRun = {
  matchId: string;
  challengeId: string;
  /** Points by seat: [creator, opponent]. */
  creatorPoints: number;
  opponentPoints: number;
  /** Role of the viewer, 0 = creator, 1 = opponent. */
  seat: 0 | 1;
  /** Seat the court awarded the match to (null on a tie). */
  winnerSeat: 0 | 1 | null;
  reason: string;
};

export function parseCblChallengeResult(raw: unknown): CblChallengeResult | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id) return null;
  if (r.mode !== "challenge") return null;
  if (typeof r.challenge !== "string" || !r.challenge) return null;
  if (!Array.isArray(r.score) || r.score.length !== 2) return null;
  const score = r.score.map((v) => Number(v));
  if (!score.every((v) => Number.isSafeInteger(v) && v >= 0)) return null;
  if (!Array.isArray(r.players) || r.players.length < 2) return null;
  const seatPrincipals = Array.isArray(r.seatPrincipals)
    ? r.seatPrincipals.map((v) => (typeof v === "string" && v ? v : null))
    : [null, null];
  return {
    id: r.id,
    mode: "challenge",
    challenge: r.challenge,
    reason: String(r.reason || ""),
    score: [score[0]!, score[1]!],
    players: r.players.map(String),
    seatPrincipals,
    winner: typeof r.winner === "string" ? r.winner : null,
    at: Number(r.at) || 0,
  };
}

/**
 * Verify a challenge result against the platform challenge it was launched
 * for, and map it to seats. Returns the run the challenge page may report.
 */
export function verifyCblChallengeRun(
  result: CblChallengeResult | null,
  challengeId: string,
  seat: 0 | 1,
): { ok: true; run: CblChallengeRun } | { ok: false; message: string } {
  if (!result) {
    return {
      ok: false,
      message:
        "The court service has not returned this match yet. Finish the game, then retry — nothing is reported until it does.",
    };
  }
  if (result.challenge !== challengeId) {
    return { ok: false, message: "That result belongs to a different challenge." };
  }
  if (result.seatPrincipals.filter(Boolean).length < 2) {
    return {
      ok: false,
      message:
        "Both seats were not claimed in the cabinet, so the court cannot attribute this match. Reopen the match from the challenge.",
    };
  }
  const winnerSeat =
    result.winner == null
      ? null
      : result.winner === result.players[0]
        ? 0
        : result.winner === result.players[1]
          ? 1
          : null;
  return {
    ok: true,
    run: {
      matchId: result.id,
      challengeId,
      creatorPoints: result.score[0]!,
      opponentPoints: result.score[1]!,
      seat,
      winnerSeat,
      reason: result.reason,
    },
  };
}

/** Fetch the latest court result for a challenge. */
export async function fetchCblChallengeResult(
  challengeId: string,
  signal?: AbortSignal,
): Promise<CblChallengeResult | null> {
  const base = cblServiceHttpBase();
  if (!base) return null;
  try {
    const res = await fetch(
      `${base}/result?challenge=${encodeURIComponent(challengeId)}`,
      { method: "GET", cache: "no-store", headers: { accept: "application/json" }, signal },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { ok?: boolean; result?: unknown };
    if (!body?.ok) return null;
    return parseCblChallengeResult(body.result);
  } catch {
    return null;
  }
}

/** Poll briefly for a just-finished challenge match. */
export async function awaitCblChallengeResult(
  challengeId: string,
  timeoutMs = 12_000,
): Promise<CblChallengeResult | null> {
  const deadline = Date.now() + timeoutMs;
  let delay = 250;
  while (Date.now() < deadline) {
    const hit = await fetchCblChallengeResult(challengeId);
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(2_000, Math.round(delay * 1.6));
  }
  return null;
}

/** Fetch the authoritative result for an attempt. Returns null when unknown. */
export async function fetchCblArcadeResult(
  opts: { attempt: string; matchId?: string | null },
  signal?: AbortSignal,
): Promise<CblArcadeResult | null> {
  const base = cblServiceHttpBase();
  if (!base) return null;
  const params = new URLSearchParams();
  if (opts.matchId) params.set("match", opts.matchId);
  else params.set("attempt", opts.attempt);
  try {
    const res = await fetch(`${base}/result?${params.toString()}`, {
      method: "GET",
      cache: "no-store",
      headers: { accept: "application/json" },
      signal,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { ok?: boolean; result?: unknown };
    if (!body?.ok) return null;
    return parseCblArcadeResult(body.result);
  } catch {
    return null;
  }
}

/**
 * Poll until the court service has a qualifying result for this attempt, or
 * `timeoutMs` passes. Handles the small gap between the iframe seeing `final`
 * and the platform fetching it.
 */
export async function awaitCblArcadeResult(
  opts: { attempt: string; matchId?: string | null; timeoutMs?: number },
): Promise<CblArcadeResult | null> {
  const deadline = Date.now() + (opts.timeoutMs ?? 12_000);
  let delay = 250;
  while (Date.now() < deadline) {
    const hit = await fetchCblArcadeResult(opts);
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(2_000, Math.round(delay * 1.6));
  }
  return null;
}

// ── postMessage protocol (platform ⇄ CBL iframe) ────────────────────────────

/** Sent by the cabinet when the player asks to start a paid Arcade Run. */
export const CBL_MSG_INSERT_REQUEST = "cbl:insertRequest";
/** Platform → cabinet: can you start a run right now? (asked before charging) */
export const CBL_MSG_PROBE = "cbl:probe";
/** Cabinet → platform: `{ free: boolean }` answer to the probe. */
export const CBL_MSG_READY = "cbl:ready";
/** Platform → cabinet: the insert cleared; start a run bound to `attempt`. */
export const CBL_MSG_INSERT = "cbl:insert";
/** Platform → cabinet: end the live run and let the service record the score. */
export const CBL_MSG_SUBMIT = "cbl:submit";
/** Cabinet → platform: the court service finalized a run (informational). */
export const CBL_MSG_FINAL = "cbl:final";
/** Platform → cabinet: enter the Heads Up room for `{challenge, seat, principal}`. */
export const CBL_MSG_CHALLENGE = "cbl:challenge";
/** Cabinet → platform: match is live (platform hides its chrome). */
export const CBL_MSG_MATCH = "cbl:match";

/** Iframe URL for the cabinet. `host=arcade` enables the platform insert gate. */
export function cblCabinetSrc(opts: { room?: string | null } = {}): string {
  const params = new URLSearchParams({ host: "arcade" });
  const room = (opts.room || "").trim();
  if (/^[a-f0-9]{8}$/i.test(room)) params.set("room", room.toUpperCase());
  const court = cblServiceSocketUrl();
  if (court) params.set("court", court);
  return `/cbl/index.html?${params.toString()}`;
}
