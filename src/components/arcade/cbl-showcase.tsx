import Link from "next/link";
import { ArrowRight, Boxes, Repeat2, Trophy, Zap } from "lucide-react";
import styles from "./cbl-showcase.module.css";

const portraits = ["0017", "0002", "4382"];
const attributes = ["Jump", "Shoot", "Dunk", "Block", "Speed", "Attack", "Defense"];

function BallerArt() {
  return (
    <div className={styles.art} aria-hidden="true">
      {portraits.map((id, index) => (
        // The collection artwork is a local, sized static export.
        // eslint-disable-next-line @next/next/no-img-element
        <img key={id} src={`/art/cbl/${id}.jpg`} alt="" width={448} height={448} loading={index === 1 ? "eager" : "lazy"} />
      ))}
    </div>
  );
}

export function CblShowcase({ variant = "home" }: { variant?: "home" | "dashboard" }) {
  return (
    <section className={`${styles.showcase} ${variant === "dashboard" ? styles.compact : ""}`}>
      <div className={styles.copy}>
        <p className={styles.kicker}>Gamerholic Arcade</p>
        <h2>Crypto Ballers <em>League</em></h2>
        <p>Pick your starting duo, hit the court, and build a roster of playable XFT collectibles.</p>
        <div className={styles.actions}>
          <Link href="/arcade/cbl/" className={styles.primary}>Practice vs CPU <ArrowRight size={17} aria-hidden="true" /></Link>
          <Link href="/arcade/cbl/about/" className={styles.secondary}>About CBL</Link>
        </div>
      </div>
      <BallerArt />
    </section>
  );
}

export function CblAbout({ standalone = false }: { standalone?: boolean }) {
  const Heading = standalone ? "h1" : "h2";
  return (
    <section id="cbl-about" className={styles.about}>
      <div className={styles.showcase}>
        <div className={styles.copy}>
          <p className={styles.kicker}>CBL · NFT 3.0</p>
          <Heading>Assets As <em>Attributes</em></Heading>
          <p>Each collection baller is an XFT with its own wallet. That wallet holds the tokens that represent the baller’s skills. A higher Speed balance strengthens bursts, while a higher Shoot balance improves your chances of making a shot.</p>
          {standalone && <Link href="/arcade/cbl/" className={styles.primary}>Back to CBL <ArrowRight size={17} aria-hidden="true" /></Link>}
        </div>
        <BallerArt />
      </div>
      <ul className={styles.stats} aria-label="Baller attributes">
        {attributes.map(attribute => <li key={attribute}>{attribute}</li>)}
      </ul>
      <div className={styles.features}>
        <article><Boxes aria-hidden="true" /><h3>A collectible you can play</h3><p>Build a roster from 10,000 designs. Each card’s character ID brings the same baller into the game, and its metadata records trait rarity.</p></article>
        <article><Repeat2 aria-hidden="true" /><h3>Scout, swap, and set your lineup</h3><p>Trade ballers with other collectors through Afta. If your next tournament opponent attacks the rim, look for a strong blocker to pair with your guard.</p></article>
        <article><Zap aria-hidden="true" /><h3>Build a complementary duo</h3><p>Pair a quick guard with a rim protector, or use two shooters to spread the floor. Seven token-backed attributes give each lineup a different play style.</p></article>
        <article><Trophy aria-hidden="true" /><h3>Practice now, compete later</h3><p>Play the CPU demo on Rookie, Pro, or All-Star. Arcade Run, Heads Up, and Tournys are paused during the collection launch.</p></article>
      </div>
    </section>
  );
}
