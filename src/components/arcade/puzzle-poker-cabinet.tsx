"use client";

/**
 * Puzzle Hold'em cabinet.
 *
 * The game is a self-contained static build in `public/puzzle-poker/`, embedded
 * the same way as the CBL cabinet. On phones the cabinet takes the whole
 * viewport in portrait (covering the app shell) and the controls float over the
 * table; on desktop it is a framed table. The full-screen button uses the
 * browser API where available and falls back to the CSS full-viewport layout on
 * iOS Safari, which does not support element fullscreen on iPhone.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Maximize2, Minimize2, ShieldCheck, Sparkles } from "lucide-react";
import styles from "./puzzle-poker-cabinet.module.css";

type OrientationLock = { lock?: (orientation: string) => Promise<void> };

export default function PuzzlePokerCabinet() {
  const shell = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [betaOpen, setBetaOpen] = useState(false);
  const [betaChecked, setBetaChecked] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("gh_puzzle_poker_beta_v1") !== "accepted") {
        setBetaOpen(true);
      }
    } catch {
      setBetaOpen(true);
    }
  }, []);

  useEffect(() => {
    if (!betaOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [betaOpen]);

  const acceptBeta = useCallback(() => {
    if (!betaChecked) return;
    try {
      window.localStorage.setItem("gh_puzzle_poker_beta_v1", "accepted");
    } catch {
      /* storage unavailable — proceed for this session */
    }
    setBetaOpen(false);
  }, [betaChecked]);

  useEffect(() => {
    setCanFullscreen(Boolean(document.fullscreenEnabled));
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const element = shell.current;
    if (!element) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      await element.requestFullscreen({ navigationUI: "hide" });
      // The table is portrait-first; keep it upright where the platform allows it.
      try {
        const orientation = screen.orientation as ScreenOrientation & OrientationLock;
        await orientation?.lock?.("portrait");
      } catch {
        /* desktop / unsupported */
      }
    } catch {
      /* fall back to the CSS full-viewport cabinet */
    }
  }, []);

  return (
    <section
      ref={shell}
      className={`${styles.cabinet} ${fullscreen ? styles.isFullscreen : ""}`}
      aria-label="Puzzle Hold'em cabinet"
    >
      <nav className={styles.controls} aria-label="Cabinet controls">
        <Link href="/arcade/" className={styles.back} aria-label="Back to the arcade">
          <ChevronLeft size={18} aria-hidden="true" />
          <span>Arcade</span>
        </Link>
        <span className={styles.title}>
          Puzzle Hold’em <span className={styles.betaChip}>Beta</span>
        </span>
        {canFullscreen ? (
          <button
            type="button"
            className={styles.fullscreenButton}
            onClick={() => void toggleFullscreen()}
            aria-pressed={fullscreen}
            aria-label={fullscreen ? "Exit full screen" : "Full screen"}
          >
            {fullscreen ? (
              <Minimize2 size={17} aria-hidden="true" />
            ) : (
              <Maximize2 size={17} aria-hidden="true" />
            )}
            <span className={styles.fullscreenLabel}>
              {fullscreen ? "Exit" : "Full screen"}
            </span>
          </button>
        ) : (
          <span className={styles.controlsSpacer} aria-hidden="true" />
        )}
      </nav>
      <iframe
        src="/puzzle-poker/index.html"
        title="Play Puzzle Hold’em"
        className={styles.frame}
        allow="fullscreen; autoplay; clipboard-write"
        allowFullScreen
      />

      {betaOpen ? (
        <div className={styles.betaOverlay}>
          <div
            className={styles.betaDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="puzzle-poker-beta-title"
            aria-describedby="puzzle-poker-beta-copy"
          >
            <p className={styles.betaEyebrow}>
              <span className={styles.betaPill}>
                <Sparkles size={12} aria-hidden="true" /> Beta access
              </span>
              Puzzle Poker
            </p>
            <h2 id="puzzle-poker-beta-title">
              The table is open. <em>Please read this first.</em>
            </h2>
            <p id="puzzle-poker-beta-copy" className={styles.betaCopy}>
              Puzzle Poker is an experimental skill game. The deal, the puzzle
              rail, the clock and the on-chain tables are all still being tuned.
              Tables, rules, fees and payouts can change while we are in beta.
            </p>
            <ul className={styles.betaList}>
              <li>
                <ShieldCheck size={16} aria-hidden="true" />
                <span>Play for fun first. On-chain tables are a beta feature.</span>
              </li>
              <li>
                <ShieldCheck size={16} aria-hidden="true" />
                <span>18+ only. Only play with what you can afford to lose.</span>
              </li>
              <li>
                <ShieldCheck size={16} aria-hidden="true" />
                <span>No guarantee of uptime, payouts or future availability.</span>
              </li>
            </ul>
            <label className={styles.betaCheck}>
              <input
                type="checkbox"
                checked={betaChecked}
                onChange={(event) => setBetaChecked(event.target.checked)}
              />
              <span className={styles.betaBox} aria-hidden="true" />
              <span>
                <strong>I’m 18 or older and accept the beta terms.</strong>
                <small>
                  I understand this is an experimental game and I play at my own
                  risk.
                </small>
              </span>
            </label>
            <div className={styles.betaActions}>
              <button
                type="button"
                className={styles.betaEnter}
                disabled={!betaChecked}
                onClick={acceptBeta}
              >
                Enter the table
              </button>
              <Link href="/arcade/" className={styles.betaNotNow}>
                Not now
              </Link>
            </div>
            <p className={styles.betaFine}>
              Your acceptance is stored on this device so we don’t ask again.
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
