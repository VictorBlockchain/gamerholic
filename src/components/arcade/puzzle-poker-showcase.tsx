import Link from "next/link";
import { ArrowRight, Coins, Sparkles, Users } from "lucide-react";
import styles from "./puzzle-poker-showcase.module.css";

export function PuzzlePokerShowcase({
  variant = "home",
}: {
  variant?: "home" | "dashboard";
}) {
  return (
    <section
      id="puzzle-poker-showcase"
      className={`${styles.showcase} ${variant === "dashboard" ? styles.compact : ""}`}
      aria-labelledby="puzzle-poker-showcase-title"
    >
      <div className={styles.copy}>
        <p className={styles.kicker}>
          <span className={styles.beta}>Beta</span>
          Gamerholic Arcade
        </p>
        <h2 id="puzzle-poker-showcase-title">
          Puzzle <em>Poker</em>
        </h2>
        <p className={styles.lede}>
          Skill-based Texas Hold’em with a twist: every card is a puzzle. Grab
          cards off the rail, read the board, and outplay a table of two to nine
          players — all dealt and settled by the canister.
        </p>
        <div className={styles.badges}>
          <span>
            <Users size={13} aria-hidden="true" /> 2–9 seats
          </span>
          <span>
            <Coins size={13} aria-hidden="true" /> 10,000 chips
          </span>
          <span>
            <Sparkles size={13} aria-hidden="true" /> On-chain tables
          </span>
        </div>
        <div className={styles.actions}>
          <Link href="/arcade/puzzle-poker/" className={styles.primary}>
            Play free beta <ArrowRight size={17} aria-hidden="true" />
          </Link>
          <Link href="/arcade/puzzle-poker/onchain/" className={styles.secondary}>
            On-chain tables
          </Link>
        </div>
        <p className={styles.note}>
          Experimental beta · 18+ · tables, rules and payouts can change. Play
          only with what you can afford.
        </p>
      </div>
      <div className={styles.art}>
        {/* Local game hero art, sized for the static export. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/art/puzzle-poker/puzzle-poker-hero.png"
          alt="Puzzle Poker — a saloon poker table with card puzzles, chips and a glowing pot"
          width={1080}
          height={1080}
          loading="lazy"
        />
      </div>
    </section>
  );
}
