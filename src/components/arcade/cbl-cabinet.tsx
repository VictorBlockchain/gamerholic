"use client";

/**
 * CBL Arcade Run — the paid cabinet.
 *
 * The cabinet embeds the CBL court (server-run game). The platform owns the
 * insert: `$0.25` of ICP at the canister's USD rate, bound to one attempt id,
 * one secure session and one official result. The iframe cannot hand the
 * platform a score — the result is read back from the court service.
 *
 * See `notes/design/cbl-arcade-integration.md`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import Link from "next/link";
import { CblAbout } from "./cbl-showcase";
import styles from "./cbl-cabinet.module.css";
import { useSession } from "@/components/providers/session-context";
import {
  CBL_INSERT_FALLBACK_POLICY,
  getCblInsertPolicy,
  type CblInsertPolicy,
} from "@/lib/ic/fees-service";
import { debitCblInsert } from "@/lib/ic/settlement-service";
import {
  checkPlayIcpAfford,
  formatIcpShort,
  lowBalanceMessage,
  requiredIcpForArcadeInsert,
} from "@/lib/ic/gamer-service";
import {
  startSecureSession,
  finalizeSecureSession,
  type FinalizeResult,
  type SecurePlaySession,
} from "@/lib/arcade/secure-session";
import {
  claimGameEarnings,
  claimGameEarningsIcpOnChain,
  debitPlayFee,
  getPlayerEarnings,
  getPlayBalances,
  listLeaderboardWithEarningsAsync,
  type LeaderboardPlayerRow,
} from "@/lib/arcade/store";
import { PRIZE_BPS, CREATOR_FEE_BPS, PLATFORM_FEE_BPS } from "@/lib/arcade/prize";
import {
  loadChallenge,
  submitScore as submitChallengeScore,
  confirmScore as confirmChallengeScore,
} from "@/lib/ic/challenge-service";
import {
  basePotIcp,
  matchesActor,
  hasSeatedOpponent,
  type ChallengeDetail,
} from "@/lib/challenges";
import { loadStoredAftaPrincipal, portfolioOwnerPrincipal } from "@/lib/connect-afta";
import {
  isDexstaXftConfigured,
  loadProfileMediaPortfolio,
  type DexstaOwnedXft,
} from "@/lib/ic/dexsta-xft-service";
import { loadCblXftDetail } from "@/lib/ic/cbl-xft-detail";
import { getCblPlayerLabel } from "@/lib/ic/cbl-config";
import {
  demoPlayerCards,
  loadCblCollection,
  toCourtLineup,
  type CblCollection,
  type CblPlayerCard,
} from "@/lib/arcade/cbl-players";
import CblLineupPicker from "./cbl-lineup-picker";
import {
  CBL_ARCADE_PLAY_TIME_SEC,
  CBL_GAME_ID,
  CBL_MSG_CHALLENGE,
  CBL_MSG_FINAL,
  CBL_MSG_INSERT,
  CBL_MSG_INSERT_REQUEST,
  CBL_MSG_MATCH,
  CBL_MSG_PROBE,
  CBL_MSG_READY,
  CBL_MSG_SUBMIT,
  awaitCblArcadeResult,
  awaitCblChallengeResult,
  cblCabinetSrc,
  fetchCblChallengeResult,
  cblPayoutWeights,
  cblServiceHttpBase,
  describeCblInsert,
  verifyCblArcadeRun,
  verifyCblChallengeRun,
  type CblChallengeRun,
  type CblVerifiedRun,
} from "@/lib/arcade/cbl";

type Phase = "idle" | "inserting" | "playing" | "verifying" | "settled";

const VOLT = "#d9ff68";
const GOLD = "#ffb544";
const INK = "#f4f2ff";
const DIM = "#9b96b8";
const PANEL = "#1b1a2e";

function icp(n: number): string {
  return formatIcpShort(n, 5);
}

export default function CblCabinet() {
  const { principal, profile, isLoggedIn, identity } = useSession();
  const frame = useRef<HTMLIFrameElement>(null);
  const attemptRef = useRef<SecurePlaySession | null>(null);
  const settledRef = useRef(false);
  const settleBusyRef = useRef(false);
  const probeRef = useRef<((free: boolean | null) => void) | null>(null);
  const demoRunRef = useRef(false);

  const [src, setSrc] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [live, setLive] = useState(false);
  const [policy, setPolicy] = useState<CblInsertPolicy | null>(null);
  const [board, setBoard] = useState<LeaderboardPlayerRow[]>([]);
  const [attempt, setAttempt] = useState<SecurePlaySession | null>(null);
  const [run, setRun] = useState<CblVerifiedRun | null>(null);
  const [fin, setFin] = useState<FinalizeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Start from the SSR-safe default and hydrate from localStorage in an effect,
  // so the prerendered cabinet never mismatches the client's play ledger.
  const [balance, setBalance] = useState({ icp: 2.5, gamer: 500 });
  const [sheet, setSheet] = useState<"none" | "board" | "rules">("none");
  const [earnings, setEarnings] = useState<ReturnType<typeof getPlayerEarnings>>(null);

  // Heads Up mode: launched from a platform challenge (?challenge=<id>).
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<ChallengeDetail | null>(null);
  const [challengeLoadError, setChallengeLoadError] = useState<string | null>(null);
  const [challengeRun, setChallengeRun] = useState<CblChallengeRun | null>(null);
  const [challengeMsg, setChallengeMsg] = useState<string | null>(null);
  const [challengeBusy, setChallengeBusy] = useState(false);

  // XFT player collection + pre-match lineup.
  const [label, setLabel] = useState<string | null>(null); // null = still loading
  const [collection, setCollection] = useState<CblCollection | null>(null);
  const [collectionLoading, setCollectionLoading] = useState(false);
  const [lineup, setLineup] = useState<CblPlayerCard[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerAction, setPickerAction] = useState<"insert" | "court" | null>(null);

  const activePolicy = policy ?? CBL_INSERT_FALLBACK_POLICY;
  const feeLabel = describeCblInsert(
    activePolicy.usd,
    activePolicy.feeIcp,
    activePolicy.icpUsdMicros / 1e6,
  );
  const weights = useMemo(() => cblPayoutWeights(), []);
  const serviceReady = useMemo(
    () => Boolean(cblServiceHttpBase()),
    [],
  );

  const refreshBoard = useCallback(async () => {
    try {
      const rows = await listLeaderboardWithEarningsAsync(CBL_GAME_ID, 25);
      // CBL ordering: points, then point differential (settled server-side),
      // then earliest insertion. The platform stores points; ties go to the
      // earlier run (the court board's insertion order).
      const ordered = [...rows].sort(
        (a, b) => b.bestScore - a.bestScore || a.at.localeCompare(b.at),
      );
      setBoard(ordered.map((r, i) => ({ ...r, rank: i + 1 })));
    } catch {
      setBoard([]);
    }
  }, []);

  useEffect(() => {
    setSrc(cblCabinetSrc({ room: new URLSearchParams(location.search).get("room") }));
  }, []);

  // Afta portfolio bridge for the cabinet's Locker tab (unchanged behaviour).
  useEffect(() => {
    let active = true;
    let owned: DexstaOwnedXft[] = [];
    const linked = profile?.aftaPrincipal;
    const post = (
      status: string,
      items: {
        name: string;
        tokenId: number;
        contract: string;
        imageUrl?: string | null;
      }[] = [],
    ) => {
      if (active) {
        frame.current?.contentWindow?.postMessage(
          { type: "cbl:portfolio", status, items },
          location.origin,
        );
      }
    };
    const load = async () => {
      if (!isLoggedIn || !principal) {
        return post("Sign in to Gamerholic and link Afta from your profile.");
      }
      const owner = portfolioOwnerPrincipal(
        principal,
        linked || loadStoredAftaPrincipal(principal),
      );
      if (!isDexstaXftConfigured()) {
        return post("Afta portfolio access is unavailable on this deployment.");
      }
      post("Loading your Afta portfolio…");
      try {
        const portfolio = await loadProfileMediaPortfolio(owner, null, true);
        owned = portfolio.all;
        post(
          portfolio.all.length
            ? "Linked portfolio · collection preview"
            : "No XFTs returned for this profile.",
          portfolio.all.map(({ name, tokenId, contract, imageUrl }) => ({
            name,
            tokenId,
            contract,
            imageUrl,
          })),
        );
      } catch {
        post("Portfolio unavailable. Reopen Locker to retry.");
      }
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== location.origin) return;
      if (event.source !== frame.current?.contentWindow) return;
      const data = event.data as {
        type?: string;
        contract?: string;
        tokenId?: number;
        request?: number;
      };
      if (data?.type === "cbl:locker") void load();
      if (data?.type === "cbl:inspect") {
        const { contract, tokenId, request } = data;
        const x = owned.find(
          (item) => item.contract === contract && item.tokenId === tokenId,
        );
        if (x) {
          void loadCblXftDetail(x).then((detail) => {
            if (active) {
              frame.current?.contentWindow?.postMessage(
                { type: "cbl:detail", contract, tokenId, request, detail },
                location.origin,
              );
            }
          });
        }
      }
    };
    post("Open Locker to load your linked portfolio.");
    window.addEventListener("message", onMessage);
    return () => {
      active = false;
      window.removeEventListener("message", onMessage);
    };
  }, [principal, profile?.aftaPrincipal, isLoggedIn]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const p = await getCblInsertPolicy(identity);
      if (active) setPolicy(p);
      if (active) setBalance(getPlayBalances());
    })();
    void refreshBoard();
    return () => {
      active = false;
    };
  }, [identity, refreshBoard]);

  useEffect(() => {
    setEarnings(
      principal ? getPlayerEarnings(CBL_GAME_ID, principal) : null,
    );
  }, [principal, phase, fin]);

  const viewer = profile?.username || principal || "";
  const mePrincipal = principal || profile?.principal || "";
  // Demo mode: no label configured, or the collection cannot be read.
  const demoMode =
    label !== null && (!label.trim() || collection?.demo === true);

  const lineupStoreKey = useCallback(
    (coll: CblCollection | null) =>
      `gh_cbl_lineup_v1:${mePrincipal || "anon"}:${coll?.labelId ?? coll?.label ?? "demo"}`,
    [mePrincipal],
  );

  const restoreLineup = useCallback(
    (coll: CblCollection) => {
      try {
        const raw = localStorage.getItem(lineupStoreKey(coll));
        const ids: number[] = raw ? JSON.parse(raw) : [];
        const cards = coll.players.filter((p) => ids.includes(p.id));
        setLineup(cards.length === 2 ? cards : []);
      } catch {
        setLineup([]);
      }
    },
    [lineupStoreKey],
  );

  const persistLineup = useCallback(
    (cards: CblPlayerCard[], coll: CblCollection | null) => {
      try {
        localStorage.setItem(lineupStoreKey(coll), JSON.stringify(cards.map((c) => c.id)));
      } catch {
        /* quota / private mode */
      }
    },
    [lineupStoreKey],
  );

  // Admin-set collection label ("" = demo mode).
  useEffect(() => {
    let active = true;
    void getCblPlayerLabel(identity).then((value) => {
      if (active) setLabel(value);
    });
    return () => {
      active = false;
    };
  }, [identity]);

  // XFTs from that collection in this wallet.
  useEffect(() => {
    if (label == null) return;
    if (!label.trim() || !isLoggedIn || !principal) {
      setCollection(null);
      setLineup([]);
      return;
    }
    let active = true;
    setCollectionLoading(true);
    const owner = portfolioOwnerPrincipal(
      principal,
      profile?.aftaPrincipal || loadStoredAftaPrincipal(principal),
    );
    void loadCblCollection({ owner, label, identity })
      .then((coll) => {
        if (!active) return;
        setCollection(coll);
        restoreLineup(coll);
      })
      .finally(() => {
        if (active) setCollectionLoading(false);
      });
    return () => {
      active = false;
    };
  }, [label, isLoggedIn, principal, profile?.aftaPrincipal, identity, restoreLineup]);

  /** Mirror a platform message into the cabinet's own status line. */
  const tellCabinet = useCallback((text: string) => {
    frame.current?.contentWindow?.postMessage(
      { type: "cbl:notice", text },
      location.origin,
    );
  }, []);

  /** Platform seat: 0 = challenge creator (home), 1 = opponent (away). */
  const seat: 0 | 1 | null = challenge
    ? matchesActor(challenge.creator.username, viewer, mePrincipal)
      ? 0
      : challenge.opponent &&
          matchesActor(challenge.opponent.username, viewer, mePrincipal)
        ? 1
        : null
    : null;

  const reloadChallenge = useCallback(async () => {
    if (!challengeId) return;
    try {
      const c = await loadChallenge(challengeId, identity);
      setChallenge(c);
      setChallengeLoadError(c ? null : "That challenge could not be loaded.");
    } catch (e) {
      setChallengeLoadError(
        e instanceof Error ? e.message : "That challenge could not be loaded.",
      );
    }
  }, [challengeId, identity]);

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("challenge");
    setChallengeId(id && /^[A-Za-z0-9:_-]{4,80}$/.test(id) ? id : null);
  }, []);

  useEffect(() => {
    void reloadChallenge();
  }, [reloadChallenge]);

  const openPicker = useCallback((action: "insert" | "court") => {
    setPickerAction(action);
    setPickerOpen(true);
  }, []);

  /** Ask the cabinet to open the challenge's court room on this player's seat. */
  const enterChallengeCourt = useCallback(
    (picked?: CblPlayerCard[]) => {
      if (!challengeId || seat == null) return;
      if (demoMode) {
        setChallengeMsg(
          "Heads Up needs a configured XFT collection. Ask an admin to set the CBL collection label.",
        );
        return;
      }
      const cards = picked ?? lineup;
      if (cards.length !== 2) {
        openPicker("court");
        return;
      }
      const courtLineup = toCourtLineup(cards);
      if (!courtLineup) {
        setChallengeMsg("Choose two different players for this match.");
        return;
      }
      frame.current?.contentWindow?.postMessage(
        {
          type: CBL_MSG_CHALLENGE,
          challenge: challengeId,
          seat,
          principal: mePrincipal || viewer,
          name: viewer,
          lineup: courtLineup,
        },
        location.origin,
      );
    },
    [challengeId, demoMode, lineup, mePrincipal, openPicker, seat, viewer],
  );

  // Seat the player as soon as the challenge and their lineup are ready (also
  // covers a reload that raced the iframe's load event). Re-posting for the
  // same seat is idempotent.
  useEffect(() => {
    if (!challengeId || seat == null || !challenge) return;
    if (!hasSeatedOpponent(challenge)) return;
    if (demoMode || lineup.length !== 2) return;
    enterChallengeCourt();
  }, [challenge, challengeId, demoMode, enterChallengeCourt, lineup.length, seat]);

  // Recovery: if the horn happened while this tab was closed, show the
  // court's latest meeting for this challenge instead of an empty page.
  useEffect(() => {
    if (!challengeId || seat == null || challengeRun) return;
    let active = true;
    void (async () => {
      const raw = await fetchCblChallengeResult(challengeId);
      if (!active || !raw) return;
      const verified = verifyCblChallengeRun(raw, challengeId, seat);
      if (verified.ok) setChallengeRun(verified.run);
    })();
    return () => {
      active = false;
    };
  }, [challengeId, seat, challengeRun]);

  const settleChallengeMatch = useCallback(async () => {
    if (!challengeId || seat == null) return;
    setChallengeMsg(null);
    const raw = await awaitCblChallengeResult(challengeId);
    const verified = verifyCblChallengeRun(raw, challengeId, seat);
    if (!verified.ok) {
      setChallengeMsg(verified.message);
      return;
    }
    const recorded = raw?.seatPrincipals?.[seat] ?? null;
    if (recorded && recorded !== mePrincipal && recorded !== viewer) {
      setChallengeMsg(
        "This court seat was claimed by a different account. Reopen the match from the challenge to reclaim your seat.",
      );
      return;
    }
    setChallengeRun(verified.run);
    void reloadChallenge();
  }, [challengeId, seat, mePrincipal, viewer, reloadChallenge]);

  const reportChallengeScore = useCallback(async () => {
    if (!challenge || !challengeRun || !viewer) return;
    setChallengeBusy(true);
    try {
      const ok = await submitChallengeScore(
        challenge.id,
        challengeRun.creatorPoints,
        challengeRun.opponentPoints,
        viewer,
        true,
        identity,
      );
      setChallengeMsg(
        ok
          ? "Final score reported. Your opponent confirms it to settle on Gamerholic."
          : "The report failed. Check the court result and try again.",
      );
      if (ok) await reloadChallenge();
    } finally {
      setChallengeBusy(false);
    }
  }, [challenge, challengeRun, viewer, identity, reloadChallenge]);

  const confirmChallengeResult = useCallback(async () => {
    if (!challenge || !viewer) return;
    setChallengeBusy(true);
    try {
      const ok = await confirmChallengeScore(challenge.id, viewer, identity);
      setChallengeMsg(
        ok
          ? "Score confirmed — the challenge settles on Gamerholic."
          : "The confirmation failed. Reload the challenge and try again.",
      );
      if (ok) await reloadChallenge();
    } finally {
      setChallengeBusy(false);
    }
  }, [challenge, viewer, identity, reloadChallenge]);

  /**
   * Ask the cabinet whether it can start a run right now. Runs *before* the
   * debit so an insert is never charged while the cabinet is in a room or
   * still connecting.
   */
  const probeCabinet = useCallback((): Promise<boolean | null> => {
    const win = frame.current?.contentWindow;
    if (!win) return Promise.resolve(null);
    return new Promise((resolve) => {
      probeRef.current = resolve;
      win.postMessage({ type: CBL_MSG_PROBE }, location.origin);
      setTimeout(() => {
        if (probeRef.current === resolve) {
          probeRef.current = null;
          resolve(null);
        }
      }, 1500);
    });
  }, []);

  /** Read the court service's record for this attempt and settle it once. */
  const settleFromService = useCallback(
    async (matchId: string | null, opts: { silent?: boolean } = {}) => {
      const sess = attemptRef.current;
      if (!sess || settledRef.current || settleBusyRef.current) return;
      settleBusyRef.current = true;
      if (!opts.silent) {
        setPhase("verifying");
        setError(null);
      }
      try {
        const raw = await awaitCblArcadeResult({
          attempt: sess.sessionId,
          matchId,
          timeoutMs: opts.silent ? 3_000 : 15_000,
        });
        const verified = verifyCblArcadeRun(raw, sess.sessionId);
        if (!verified.ok) {
          if (verified.error === "unfinished_run") {
            // A recorded forfeit/disconnect: terminal, the insert is spent.
            attemptRef.current = null;
            setAttempt(null);
            setPhase("idle");
            setError(
              `${verified.message} The insert for this run has been used.`,
            );
            return;
          }
          if (!opts.silent) {
            setPhase("playing");
            setError(verified.message);
          }
          return;
        }
        settledRef.current = true;
        setRun(verified.run);
        try {
          const result = await finalizeSecureSession({
            session: sess,
            finalScore: verified.run.playerPoints,
            endReason: verified.run.reason === "manual" ? "manual" : "timer",
          });
          setFin(result);
          if (!result.ok) {
            setError(
              result.error || "Settlement is pending — retry from the board.",
            );
          }
          setPhase("settled");
        } catch (e) {
          setPhase("settled");
          setError(e instanceof Error ? e.message : String(e));
        }
        setBalance(getPlayBalances());
        void refreshBoard();
        frame.current?.contentWindow?.postMessage(
          { type: "cbl:lobby" },
          location.origin,
        );
      } finally {
        settleBusyRef.current = false;
      }
    },
    [refreshBoard],
  );

  const startSession = useCallback(
    (
      playerPrincipal: string,
      username: string | undefined,
      playFee: number,
    ): Promise<SecurePlaySession> =>
      startSecureSession({
        gameId: CBL_GAME_ID,
        playerPrincipal,
        username: username || playerPrincipal.slice(0, 8),
        paid: true,
        playFee,
        playFeeToken: "ICP",
        playTimeSec: CBL_ARCADE_PLAY_TIME_SEC,
      }),
    [],
  );

  /** No collection configured: free CPU run with a random demo lineup. */
  const startDemoRun = useCallback(
    (picked?: CblPlayerCard[]) => {
      if (challengeId) return;
      if (!serviceReady) {
        setError(
          "The CBL court service is not configured, so demo runs cannot start. CPU practice is still available in the cabinet.",
        );
        return;
      }
      const cards =
        picked && picked.length === 2 ? picked : demoPlayerCards(2);
      const courtLineup = toCourtLineup(cards);
      if (!courtLineup) return;
      demoRunRef.current = true;
      setRun(null);
      setFin(null);
      setError(null);
      setNotice("Demo run — no insert, no stakes.");
      frame.current?.contentWindow?.postMessage(
        { type: CBL_MSG_INSERT, demo: true, lineup: courtLineup },
        location.origin,
      );
    },
    [challengeId, serviceReady],
  );

  /** Insert a quarter, open a secure session, and tell the cabinet to start. */
  const beginPaidRun = useCallback(async (picked?: CblPlayerCard[]) => {
    if (phase === "inserting" || attemptRef.current) return;
    setError(null);
    setNotice(null);
    // Demo mode: no collection configured → CPU-only, free.
    if (!challengeId && demoMode) {
      startDemoRun(picked);
      return;
    }
    if (label === null || (!demoMode && !collection)) {
      setError("Loading your players — try again in a moment.");
      return;
    }
    const cards = picked ?? lineup;
    if (cards.length !== 2) {
      openPicker("insert");
      return;
    }
    const courtLineup = toCourtLineup(cards);
    if (!courtLineup) {
      setError("That lineup is not valid. Choose two different players.");
      return;
    }
    demoRunRef.current = false;
    if (challengeId) {
      const text =
        "You are in a Heads Up challenge match — finish it, or open the arcade without a challenge to play an Arcade Run.";
      setError(text);
      tellCabinet(text);
      return;
    }
    if (!isLoggedIn || !principal) {
      const text = "Sign in to Gamerholic to insert a quarter and post a score.";
      setError(text);
      tellCabinet(text);
      return;
    }
    if (activePolicy.paused || activePolicy.feeE8s <= 0) {
      const text =
        "Paid inserts are paused while the ICP rate is being refreshed.";
      setError(text);
      tellCabinet(text);
      return;
    }
    if (!serviceReady) {
      const text =
        "The CBL court service is not configured on this deployment, so paid runs cannot be verified. CPU practice is still available.";
      setError(text);
      tellCabinet(text);
      return;
    }
    setPhase("inserting");
    try {
      const free = await probeCabinet();
      if (free === null) {
        throw new Error(
          "The cabinet is not ready yet. Wait for the court to connect, then insert again.",
        );
      }
      if (!free) {
        throw new Error(
          "Leave your current room or queue in the cabinet first — an insert needs a free cabinet.",
        );
      }
      const need = requiredIcpForArcadeInsert(activePolicy.feeIcp);
      const afford = await checkPlayIcpAfford(principal, need, identity);
      if (afford.insufficient && afford.balance != null) {
        throw new Error(
          lowBalanceMessage({
            action: "insert a quarter",
            need,
            balance: afford.balance,
          }),
        );
      }
      // Session first: it is the attempt id, and it must exist before money
      // moves so a failure can never charge for a run that could not start.
      let sess: SecurePlaySession;
      try {
        sess = await startSession(principal, profile?.username, activePolicy.feeIcp);
      } catch {
        sess = await startSession(principal, profile?.username, activePolicy.feeIcp);
      }
      const debit = await debitCblInsert(CBL_GAME_ID, identity);
      if (!debit.ok) {
        throw new Error(
          `${debit.err || "The insert was declined"} — nothing was charged. Try again shortly.`,
        );
      }
      const paid = debit.amountIcp && debit.amountIcp > 0
        ? debit.amountIcp
        : activePolicy.feeIcp;
      // Mirror the on-chain debit in the local play ledger (same as other cabinets).
      const mirror = debitPlayFee("ICP", paid);
      if (mirror.ok) setBalance(mirror.balances);
      if (paid !== sess.playFee) {
        // The chain is the source of truth for the settlement amount.
        sess = { ...sess, playFee: paid };
      }
      attemptRef.current = sess;
      settledRef.current = false;
      setAttempt(sess);
      setRun(null);
      setFin(null);
      setPhase("playing");
      setNotice(
        `Inserted ${icp(paid)} ICP. Five live minutes — the horn submits for you.`,
      );
      tellCabinet(
        `Inserted ${icp(paid)} ICP — run started. The horn submits for you.`,
      );
      frame.current?.contentWindow?.postMessage(
        { type: CBL_MSG_INSERT, attempt: sess.sessionId, lineup: courtLineup },
        location.origin,
      );
    } catch (e) {
      setPhase("idle");
      const text = e instanceof Error ? e.message : String(e);
      setError(text);
      tellCabinet(text);
    }
  }, [
    activePolicy.feeE8s,
    activePolicy.feeIcp,
    activePolicy.paused,
    challengeId,
    identity,
    isLoggedIn,
    phase,
    principal,
    probeCabinet,
    profile?.username,
    collection,
    demoMode,
    label,
    lineup,
    openPicker,
    serviceReady,
    startDemoRun,
    startSession,
    tellCabinet,
  ]);

  /** End the live run early; the court service records the points so far. */
  const submitNow = useCallback(() => {
    if (phase !== "playing") return;
    setPhase("verifying");
    setNotice("Ending the run on the court service…");
    frame.current?.contentWindow?.postMessage(
      { type: CBL_MSG_SUBMIT },
      location.origin,
    );
    void settleFromService(null);
  }, [phase, settleFromService]);

  // Cabinet → platform handshake (same-origin, source-checked).
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== location.origin) return;
      if (event.source !== frame.current?.contentWindow) return;
      const data = event.data as { type?: string; live?: boolean; result?: { id?: string } };
      if (!data || typeof data.type !== "string") return;
      if (data.type === CBL_MSG_MATCH) {
        setLive(data.live === true);
        return;
      }
      if (data.type === CBL_MSG_READY) {
        const free = (data as { free?: boolean }).free === true;
        const resolve = probeRef.current;
        probeRef.current = null;
        resolve?.(free);
        return;
      }
      if (data.type === CBL_MSG_INSERT_REQUEST) {
        void beginPaidRun();
        return;
      }
      if (data.type === CBL_MSG_FINAL) {
        if (demoRunRef.current && !attemptRef.current) {
          demoRunRef.current = false;
          setNotice("Demo run complete — no score was posted.");
          return;
        }
        if (challengeId) {
          void settleChallengeMatch();
          return;
        }
        void settleFromService(
          typeof data.result?.id === "string" ? data.result.id : null,
        );
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [beginPaidRun, challengeId, settleChallengeMatch, settleFromService]);

  // Safety net: if the `final` message is lost (iframe reload), pickup the
  // recorded result from the service while the attempt is live.
  useEffect(() => {
    if (phase !== "playing" || !attempt) return;
    const id = setInterval(
      () => void settleFromService(null, { silent: true }),
      20_000,
    );
    return () => clearInterval(id);
  }, [attempt, phase, settleFromService]);

  const claim = useCallback(async () => {
    if (!principal) return;
    const local = claimGameEarnings(CBL_GAME_ID, principal);
    setEarnings(getPlayerEarnings(CBL_GAME_ID, principal));
    setBalance(getPlayBalances());
    if (local.ok && local.claimedIcp > 0) {
      const onChain = await claimGameEarningsIcpOnChain(
        CBL_GAME_ID,
        local.claimedIcp,
        identity,
      );
      setNotice(
        onChain.ok
          ? `Claimed ${icp(local.claimedIcp)} ICP to your play subaccount.`
          : `Claim recorded locally. Chain claim failed: ${onChain.error || "retry later"}`,
      );
    }
    void refreshBoard();
  }, [identity, principal, refreshBoard]);

  const confirmLineup = useCallback(
    (cards: CblPlayerCard[]) => {
      setLineup(cards);
      persistLineup(cards, collection);
      setPickerOpen(false);
      const action = pickerAction;
      setPickerAction(null);
      if (action === "insert") void beginPaidRun(cards);
      if (action === "court") enterChallengeCourt(cards);
    },
    [beginPaidRun, collection, enterChallengeCourt, persistLineup, pickerAction],
  );

  const inChallenge = Boolean(challengeId);
  const challengePot = challenge ? basePotIcp(challenge) : 0;
  const opponentName =
    challenge == null
      ? ""
      : seat === 0
        ? challenge.opponent?.username || ""
        : challenge.creator.username;
  const challengePending = challenge?.pendingReport ?? null;
  const canReportChallenge =
    Boolean(challenge) &&
    Boolean(challengeRun) &&
    !challenge?.scoreIsFinal &&
    !challengePending;
  const canConfirmChallenge =
    Boolean(challenge) &&
    Boolean(challengePending) &&
    challengePending?.reportedBy !== viewer &&
    challenge?.status !== "disputed";

  const locked = phase === "inserting" || phase === "verifying";
  const playing = phase === "playing";
  const myRow = board.find((r) => r.principal === principal);
  // "Players whose score you didn't beat" — ties count as defenders.
  const defenders = run
    ? board
        .filter(
          (r) => r.bestScore >= run.playerPoints && r.principal !== principal,
        )
        .slice(0, 10)
    : board.filter((r) => r.principal !== principal).slice(0, 10);

  return (
    <>
    <section className={styles.cabinet} aria-label="CBL game cabinet">
      {/* Chrome */}
      <header
        hidden={live}
        style={{
          display: live ? "none" : "flex",
          alignItems: "center",
          gap: 12,
          padding: "6px 12px",
          paddingTop: "max(6px, env(safe-area-inset-top))",
          color: INK,
          fontSize: 13,
          borderBottom: "1px solid rgba(255,255,255,0.08)",
          background: "rgba(7,6,18,0.92)",
          flexShrink: 0,
          flexWrap: "wrap",
        }}
      >
        <Link href="/arcade" style={{ color: DIM, textDecoration: "none" }}>
          ‹ Arcade
        </Link>
        <strong style={{ letterSpacing: 0.4 }}>
          {inChallenge ? "CBL · Heads Up" : "CBL · Arcade Run"}
        </strong>
        <Link className={styles.mobileAboutLink} href="/arcade/cbl/about/" style={ghostBtn}>About CBL</Link>
        <a className={styles.desktopAboutLink} href="#cbl-about" style={ghostBtn}>About CBL</a>
        {inChallenge ? (
          <span style={{ color: GOLD, fontWeight: 700 }}>
            {challenge
              ? `pot ${icp(challengePot)} ICP`
              : "loading challenge…"}
          </span>
        ) : (
          <>
            <span style={{ color: GOLD, fontWeight: 700 }}>{feeLabel}</span>
            <span style={{ color: DIM }}>
              top 10 above your score split {(PRIZE_BPS / 100).toFixed(1)}%
            </span>
          </>
        )}
        <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          {inChallenge ? (
            <Link
              href={`/challenges/${encodeURIComponent(challengeId || "")}`}
              style={{ ...ghostBtn, textDecoration: "none" }}
            >
              Challenge page ›
            </Link>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setSheet(sheet === "board" ? "none" : "board")}
                style={ghostBtn}
              >
                Board
              </button>
              <button
                type="button"
                onClick={() => setSheet(sheet === "rules" ? "none" : "rules")}
                style={ghostBtn}
              >
                Payouts
              </button>
            </>
          )}
        </span>
      </header>

      {/* Run bar */}
      <div
        hidden={live}
        style={{
          display: live ? "none" : "flex",
          alignItems: "center",
          gap: 10,
          padding: "8px 12px",
          background: "rgba(11,14,20,0.92)",
          borderBottom: "1px solid rgba(255,255,255,0.06)",
          flexShrink: 0,
          flexWrap: "wrap",
        }}
      >
        {inChallenge ? (
          challengeLoadError ||
          seat == null ||
          (challenge && !hasSeatedOpponent(challenge)) ? (
            <span style={{ color: "#ffb3b3", fontSize: 13 }}>
              {challengeLoadError ||
                (seat == null
                  ? "This challenge is not yours. Open it from your challenge page."
                  : "Waiting for an opponent to accept this challenge.")}
            </span>
          ) : (
            <>
              <span style={{ color: VOLT, fontWeight: 800, fontSize: 13 }}>
                Heads Up
              </span>
              <strong style={{ fontSize: 13 }}>
                {challenge?.title || challengeId}
              </strong>
              <span style={{ color: DIM, fontSize: 12 }}>
                vs {opponentName || "opponent"} · {seat === 0 ? "home seat" : "away seat"} ·{" "}
                {challenge?.tournamentId ? "Tourny fixture" : "challenge pot"}
              </span>
              {demoMode ? (
                <span style={{ color: GOLD, fontSize: 12 }}>
                  Heads Up needs a configured XFT collection.
                </span>
              ) : (
                <>
                  <LineupChips lineup={lineup} onChange={() => openPicker("court")} />
                  <button
                    type="button"
                    onClick={() => enterChallengeCourt()}
                    style={primaryBtn}
                    disabled={lineup.length !== 2}
                  >
                    Open court
                  </button>
                  <span style={{ color: DIM, fontSize: 12 }}>
                    Both players tap Ready in the cabinet. The result posts to the challenge.
                  </span>
                </>
              )}
            </>
          )
        ) : playing ? (
          <>
            <span style={{ color: VOLT, fontWeight: 800, fontSize: 13 }}>
              RUN LIVE · {CBL_ARCADE_PLAY_TIME_SEC / 60}:00 live clock
            </span>
            <button type="button" onClick={submitNow} style={primaryBtn}>
              Submit score now
            </button>
            <span style={{ color: DIM, fontSize: 12 }}>
              Auto-submits at the horn. Leaving forfeits the insert.
            </span>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void beginPaidRun()}
              disabled={
                locked ||
                phase === "settled" ||
                label === null ||
                collectionLoading ||
                (!demoMode &&
                  (collection == null || collection.players.length === 0))
              }
              style={{
                ...primaryBtn,
                opacity:
                  locked ||
                  phase === "settled" ||
                  label === null ||
                  collectionLoading ||
                  (!demoMode &&
                    (collection == null || collection.players.length === 0))
                    ? 0.55
                    : 1,
              }}
            >
              {demoMode
                ? "Demo run vs CPU"
                : phase === "inserting"
                  ? "Inserting…"
                  : collectionLoading
                    ? "Loading players…"
                    : `Insert ${activePolicy.usd ? `$${activePolicy.usd.toFixed(2)}` : "quarter"} & play`}
            </button>
            {!isLoggedIn ? (
              <span style={{ color: GOLD, fontSize: 12 }}>
                Sign in to load your XFT players.
              </span>
            ) : demoMode ? (
              <span style={{ color: GOLD, fontSize: 12 }}>
                Demo mode · no collection configured (admin: Fees → CBL collection).
                CPU only, no stakes.
              </span>
            ) : collectionLoading ? (
              <span style={{ color: DIM, fontSize: 12 }}>Loading your collection…</span>
            ) : collection && collection.players.length === 0 ? (
              <span style={{ color: "#ffb3b3", fontSize: 12 }}>{collection.reason}</span>
            ) : (
              <>
                <LineupChips lineup={lineup} onChange={() => openPicker("insert")} />
                <span style={{ color: DIM, fontSize: 12 }}>
                  {activePolicy.source === "canister"
                    ? `on-chain rate $${(activePolicy.icpUsdMicros / 1e6).toFixed(2)}/ICP`
                    : "canister unreachable — fee estimate shown"}
                  {" · "}
                  play balance {icp(balance.icp)} ICP
                </span>
              </>
            )}
            {earnings && (earnings.pendingIcp > 0 || earnings.claimedIcp > 0) ? (
              <button type="button" onClick={() => void claim()} style={ghostBtn}>
                Claim {icp(earnings.pendingIcp)} ICP
              </button>
            ) : null}
          </>
        )}
      </div>

      {/* Game */}
      <div style={{ position: "relative", flex: 1, minHeight: 0, minWidth: 0, background: "#070612" }}>
        {src ? (
          <iframe
            ref={frame}
            title="Crypto Ballers League"
            src={src}
            allowFullScreen
            onLoad={() => {
              if (challengeId && seat != null && lineup.length === 2) {
                enterChallengeCourt();
              }
            }}
            style={{ position: "absolute", inset: 0, border: 0, width: "100%", height: "100%", display: "block" }}
          />
        ) : null}

        {/* The cabinet hides the chrome during a match; keep manual submit reachable. */}
        {live && playing && !inChallenge ? (
          <button
            type="button"
            onClick={submitNow}
            style={{
              ...primaryBtn,
              position: "absolute",
              top: 10,
              right: 10,
              zIndex: 7,
              opacity: 0.92,
              boxShadow: "0 8px 24px rgba(0,0,0,0.45)",
            }}
          >
            Submit score
          </button>
        ) : null}

        {/* Status / result overlay */}
        {(inChallenge
          ? Boolean(challengeMsg || challengeRun || challengeLoadError)
          : Boolean(error || notice || phase === "settled")) && !live ? (
          <div
            style={{
              position: "absolute",
              left: 12,
              right: 12,
              bottom: 12,
              zIndex: 5,
              background: PANEL,
              border: `1px solid ${error ? "#ff6b6b" : "rgba(217,255,104,0.35)"}`,
              borderRadius: 16,
              padding: 14,
              color: INK,
              maxHeight: "62%",
              overflowY: "auto",
              boxShadow: "0 18px 60px rgba(0,0,0,0.55)",
            }}
          >
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => {
                setError(null);
                setNotice(null);
              }}
              style={{
                position: "absolute",
                top: 6,
                right: 8,
                background: "transparent",
                border: "none",
                color: DIM,
                fontSize: 18,
                cursor: "pointer",
              }}
            >
              ×
            </button>
            {inChallenge ? (
              challengeRun ? (
                <ChallengeResultCard
                  run={challengeRun}
                  challenge={challenge}
                  seat={seat}
                  busy={challengeBusy}
                  message={challengeMsg}
                  canReport={canReportChallenge}
                  canConfirm={canConfirmChallenge}
                  pendingReporter={challengePending?.reportedBy}
                  onReport={() => void reportChallengeScore()}
                  onConfirm={() => void confirmChallengeResult()}
                />
              ) : (
                <p style={{ margin: 0, fontSize: 13, color: GOLD, paddingRight: 20 }}>
                  {challengeMsg || challengeLoadError || "Waiting for the court result…"}
                </p>
              )
            ) : error ? (
              <p style={{ margin: "0 0 8px", color: "#ffb3b3", fontSize: 13, paddingRight: 20 }}>
                {error}
              </p>
            ) : null}
            {!inChallenge && phase === "settled" && run ? (
              <SettlementCard
                run={run}
                fin={fin}
                defenders={defenders}
                feeIcp={attempt?.playFee ?? activePolicy.feeIcp}
                onPlayAgain={() => {
                  attemptRef.current = null;
                  settledRef.current = false;
                  setAttempt(null);
                  setRun(null);
                  setFin(null);
                  setError(null);
                  setNotice(null);
                  setPhase("idle");
                }}
                onClose={() => {
                  attemptRef.current = null;
                  settledRef.current = false;
                  setAttempt(null);
                  setRun(null);
                  setFin(null);
                  setPhase("idle");
                  setNotice(null);
                }}
              />
            ) : !inChallenge && notice ? (
              <p style={{ margin: 0, fontSize: 13, color: VOLT }}>{notice}</p>
            ) : null}
          </div>
        ) : null}

        {/* Board / rules sheet */}
        {sheet !== "none" && !live && !inChallenge ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 6,
              background: "rgba(7,6,18,0.94)",
              backdropFilter: "blur(6px)",
              overflowY: "auto",
              padding: 16,
              color: INK,
            }}
          >
            <div style={{ maxWidth: 760, margin: "0 auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ margin: 0, fontSize: 18 }}>
                  {sheet === "board" ? "Arcade Run board" : "How the quarter is split"}
                </h2>
                <button type="button" onClick={() => setSheet("none")} style={ghostBtn}>
                  Close
                </button>
              </div>
              {sheet === "board" ? (
                <BoardTable
                  rows={defenders}
                  weights={weights}
                  runPoints={run?.playerPoints ?? null}
                  myPrincipal={principal}
                  myRow={myRow}
                />
              ) : (
                <PayoutRules
                  weights={weights}
                  feeLabel={feeLabel}
                  serviceReady={serviceReady}
                />
              )}
            </div>
          </div>
        ) : null}
      </div>

      <CblLineupPicker
        open={pickerOpen}
        loading={collectionLoading}
        collection={collection}
        selected={lineup}
        title={pickerAction === "court" ? "Choose your Heads Up lineup" : "Choose your two players"}
        onConfirm={confirmLineup}
        onClose={() => {
          setPickerOpen(false);
          setPickerAction(null);
        }}
      />
    </section>
    <div className={styles.desktopAbout}><CblAbout /></div>
    </>
  );
}

function LineupChips({
  lineup,
  onChange,
}: {
  lineup: CblPlayerCard[];
  onChange: () => void;
}) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      {lineup.length === 2 ? (
        lineup.map((card) => (
          <span key={card.id} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            {card.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={card.imageUrl}
                alt=""
                referrerPolicy="no-referrer"
                style={{ width: 24, height: 24, borderRadius: 6, objectFit: "cover" }}
              />
            ) : null}
            <span style={{ fontSize: 12, color: INK }}>
              {card.name}
              <span style={{ color: DIM }}>
                {" "}· SHT {card.attributes.shoot} · SPD {card.attributes.speed}
              </span>
            </span>
          </span>
        ))
      ) : (
        <span style={{ fontSize: 12, color: GOLD }}>Choose two players</span>
      )}
      <button type="button" onClick={onChange} style={ghostBtn}>
        Lineup
      </button>
    </span>
  );
}

function SettlementCard({
  run,
  fin,
  defenders,
  feeIcp,
  onPlayAgain,
  onClose,
}: {
  run: CblVerifiedRun;
  fin: FinalizeResult | null;
  defenders: LeaderboardPlayerRow[];
  feeIcp: number;
  onPlayAgain: () => void;
  onClose: () => void;
}) {
  const settlement = fin?.settlement ?? null;
  const won = run.playerPoints > run.cpuPoints;
  const tied = run.playerPoints === run.cpuPoints;
  const beat = defenders.length === 0;
  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, fontSize: 17 }}>
          {run.reason === "manual" ? "Run submitted" : "Final horn"} · {run.playerPoints} pts
        </h3>
        <span style={{ color: DIM, fontSize: 13 }}>
          {won ? "beat the CBL All-Stars" : tied ? "tied the CBL All-Stars" : "lost to the CBL All-Stars"}{" "}
          {run.playerPoints}–{run.cpuPoints} · margin {run.margin >= 0 ? "+" : ""}
          {run.margin}
        </span>
      </div>

      {settlement ? (
        <div style={{ marginTop: 10, fontSize: 13, lineHeight: 1.5 }}>
          {settlement.kind === "new_high_score_refund" ? (
            <p style={{ margin: 0, color: VOLT }}>
              New high score — your {icp(settlement.refundAmount)} ICP insert is refunded to your play subaccount.
            </p>
          ) : settlement.kind === "no_recipients" ? (
            <p style={{ margin: 0, color: GOLD }}>
              Nobody ranked above this run yet, so the prize share is held in the cabinet pot for the next paid run.
            </p>
          ) : (
            <>
              <p style={{ margin: 0, color: DIM }}>
                Split of your {icp(settlement.playFee)} ICP insert · creator{" "}
                {icp(settlement.creatorCut)} · platform {icp(settlement.platformCut)} · prizes{" "}
                {icp(settlement.prizePool)}
              </p>
              <ol style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                {settlement.payouts.map((p) => (
                  <li key={`${p.principal}-${p.rank}`} style={{ marginBottom: 2 }}>
                    <strong>{p.username}</strong> · rank #{p.rank} · {icp(p.amount)} ICP{" "}
                    <span style={{ color: DIM }}>
                      ({settlement.prizePool > 0
                        ? ((p.amount / settlement.prizePool) * 100).toFixed(1)
                        : "0"}%)
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
          {fin?.settlement && !fin.ok ? (
            <p style={{ margin: "8px 0 0", color: "#ffb3b3" }}>
              Chain settle pending: {fin.error || "retry later"}
            </p>
          ) : null}
        </div>
      ) : (
        <p style={{ margin: "10px 0 0", color: DIM, fontSize: 13 }}>
          Result verified by the court service; settlement is still being recorded.
        </p>
      )}

      <p style={{ margin: "10px 0 0", fontSize: 12, color: DIM }}>
        {settlement?.kind === "new_high_score_refund"
          ? `You hold the top score at ${run.playerPoints} pts — insert refunded, nobody paid.`
          : beat
            ? `Nobody matched ${run.playerPoints} pts, so the prize share stayed in the cabinet pot.`
            : `${defenders.length} player${defenders.length === 1 ? "" : "s"} at or above your score shared the prize.`}{" "}
        Insert {icp(feeIcp)} ICP · court match {run.matchId.slice(0, 8)}
      </p>

      <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        <button type="button" onClick={onPlayAgain} style={primaryBtn}>
          Insert another quarter
        </button>
        <button type="button" onClick={onClose} style={ghostBtn}>
          Stay on the cabinet
        </button>
      </div>
    </div>
  );
}

function ChallengeResultCard({
  run,
  challenge,
  seat,
  busy,
  message,
  canReport,
  canConfirm,
  pendingReporter,
  onReport,
  onConfirm,
}: {
  run: CblChallengeRun;
  challenge: ChallengeDetail | null;
  seat: 0 | 1 | null;
  busy: boolean;
  message: string | null;
  canReport: boolean;
  canConfirm: boolean;
  pendingReporter?: string;
  onReport: () => void;
  onConfirm: () => void;
}) {
  const scoreWinnerSeat =
    run.creatorPoints > run.opponentPoints
      ? 0
      : run.creatorPoints < run.opponentPoints
        ? 1
        : null;
  const outcome =
    run.winnerSeat == null
      ? "Tie"
      : run.winnerSeat === seat
        ? "You won"
        : "You lost";
  const conflict =
    run.winnerSeat != null &&
    scoreWinnerSeat != null &&
    run.winnerSeat !== scoreWinnerSeat;
  const reason =
    run.reason === "forfeit"
      ? "forfeit"
      : run.reason === "disconnect"
        ? "disconnect"
        : run.reason === "manual"
          ? "submitted early"
          : "final horn";
  return (
    <div>
      <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, fontSize: 17 }}>
          Heads Up · {outcome} {run.creatorPoints}–{run.opponentPoints}
        </h3>
        <span style={{ color: DIM, fontSize: 12 }}>
          {reason} · court match {run.matchId.slice(0, 8)}
        </span>
      </div>
      {conflict ? (
        <p style={{ margin: "8px 0 0", color: GOLD, fontSize: 13 }}>
          The court awarded this match to the {run.winnerSeat === 0 ? "home" : "away"} seat on a{" "}
          {reason}, but Gamerholic settles heads-up by score. Agree the score with your
          opponent, or dispute it from the challenge page.
        </p>
      ) : null}
      <p style={{ margin: "8px 0 0", fontSize: 13, color: DIM }}>
        {challenge?.scoreIsFinal
          ? `Settled on Gamerholic: ${challenge.scoreCreator}–${challenge.scoreOpponent}.`
          : challenge?.pendingReport
            ? `Reported by ${challenge.pendingReport.reportedBy}: ${challenge.pendingReport.creatorScore}–${challenge.pendingReport.opponentScore}. Confirm to settle.`
            : "Not reported to the challenge yet."}
      </p>
      {message ? (
        <p style={{ margin: "8px 0 0", color: VOLT, fontSize: 13 }}>{message}</p>
      ) : null}
      <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        {canReport ? (
          <button type="button" onClick={onReport} disabled={busy} style={primaryBtn}>
            {busy ? "Reporting…" : `Report ${run.creatorPoints}–${run.opponentPoints} final`}
          </button>
        ) : null}
        {canConfirm ? (
          <button type="button" onClick={onConfirm} disabled={busy} style={primaryBtn}>
            {busy ? "Confirming…" : "Confirm opponent's score"}
          </button>
        ) : null}
        <Link
          href={`/challenges/${encodeURIComponent(run.challengeId)}`}
          style={{ ...ghostBtn, textDecoration: "none" }}
        >
          Open challenge
        </Link>
        {pendingReporter ? (
          <span style={{ color: DIM, fontSize: 12, alignSelf: "center" }}>
            reporter: {pendingReporter}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function BoardTable({
  rows,
  weights,
  runPoints,
  myPrincipal,
  myRow,
}: {
  rows: LeaderboardPlayerRow[];
  weights: number[];
  runPoints: number | null;
  myPrincipal: string;
  myRow?: LeaderboardPlayerRow;
}) {
  if (rows.length === 0) {
    return (
      <p style={{ color: DIM, fontSize: 14 }}>
        No paid runs on the board yet. The first verified score sets the pace.
      </p>
    );
  }
  return (
    <div>
      <p style={{ color: DIM, fontSize: 13, marginTop: 6 }}>
        Ranked by points, then point differential, then earliest insertion. One row per player
        (personal best).{" "}
        {runPoints != null
          ? `Rows at or above ${runPoints} pts shared your insert.`
          : ""}
      </p>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead>
          <tr style={{ color: DIM, textAlign: "left" }}>
            <th style={th}>#</th>
            <th style={th}>Player</th>
            <th style={th}>Points</th>
            <th style={th}>Weight</th>
            <th style={th}>Earned</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const above = runPoints != null && r.bestScore >= runPoints;
            return (
              <tr
                key={`${r.principal}-${r.rank}`}
                style={{
                  borderTop: "1px solid rgba(255,255,255,0.07)",
                  background: above ? "rgba(217,255,104,0.08)" : undefined,
                  color: r.principal === myPrincipal ? VOLT : INK,
                }}
              >
                <td style={td}>{r.rank}</td>
                <td style={td}>{r.username}</td>
                <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{r.bestScore}</td>
                <td style={{ ...td, color: DIM }}>{weights[r.rank - 1] ?? 0}%</td>
                <td style={{ ...td, color: DIM }}>{r.lifetimeIcp > 0 ? `${icp(r.lifetimeIcp)} ICP` : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {myRow ? (
        <p style={{ color: DIM, fontSize: 12, marginTop: 10 }}>
          Your best: {myRow.bestScore} pts · pending {icp(myRow.pendingIcp)} ICP · claimed{" "}
          {icp(myRow.claimedIcp)} ICP
        </p>
      ) : null}
    </div>
  );
}

function PayoutRules({
  weights,
  feeLabel,
  serviceReady,
}: {
  weights: number[];
  feeLabel: string;
  serviceReady: boolean;
}) {
  return (
    <div style={{ fontSize: 14, lineHeight: 1.6, color: INK }}>
      <p>
        Each insert is <strong>{feeLabel}</strong>, priced in USD on-chain so the quarter stays a
        quarter as ICP moves. Nothing is charged until you press insert.
      </p>
      <p>
        On a completed Arcade Run: creator {CREATOR_FEE_BPS / 100}% · platform{" "}
        {PLATFORM_FEE_BPS / 100}% · the remaining {(PRIZE_BPS / 100).toFixed(1)}% goes to the top
        ten players <strong>whose score you did not beat</strong>, best-per-player, in declining
        rank order:
      </p>
      <p style={{ color: GOLD }}>
        {weights.map((w, i) => `#${i + 1} ${w}%`).join(" · ")}
      </p>
      <p>
        Ties count: a player who matched your score did not lose to you, so they share too. Beat
        everyone outright and your insert is returned in full (new high score refund). An empty
        board holds the prize share in the cabinet pot. Winnings accrue in the cabinet escrow
        until you claim them to your play subaccount.
      </p>
      <p>
        Only completed server-run CPU games qualify. Practice, abandoned runs, forfeits and any
        score posted by the game frame are rejected — the result must come from the court service.
      </p>
      {!serviceReady ? (
        <p style={{ color: "#ffb3b3" }}>
          This deployment has no court service URL configured, so paid runs are disabled.
        </p>
      ) : null}
      <p style={{ color: DIM, fontSize: 13 }}>
        Heads-up challenges and Tournys are multi-player and open from the{" "}
        <Link href="/challenges" style={{ color: VOLT }}>
          challenge
        </Link>{" "}
        and{" "}
        <Link href="/tournaments" style={{ color: VOLT }}>
          tournament
        </Link>{" "}
        pages.
      </p>
    </div>
  );
}

const ghostBtn: CSSProperties = {
  background: "transparent",
  color: INK,
  border: "1px solid rgba(255,255,255,0.18)",
  borderRadius: 10,
  padding: "6px 12px",
  fontSize: 13,
  cursor: "pointer",
};

const primaryBtn: CSSProperties = {
  background: VOLT,
  color: "#101223",
  border: "none",
  borderRadius: 10,
  padding: "8px 14px",
  fontSize: 13,
  fontWeight: 800,
  cursor: "pointer",
};

const th: CSSProperties = {
  padding: "6px 8px",
  fontWeight: 600,
  fontSize: 12,
  textTransform: "uppercase",
  letterSpacing: 0.6,
};

const td: CSSProperties = { padding: "8px" };
