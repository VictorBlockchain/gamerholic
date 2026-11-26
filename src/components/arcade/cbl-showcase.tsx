import Link from "next/link";
import { ArrowRight, Boxes, Repeat2, Swords, Trophy, Zap } from "lucide-react";
import styles from "./cbl-showcase.module.css";

const portraits = ["0017", "0002", "4382"];
const sampleAssets = [
  { name: "Jump", balance: 42, milliIcp: 120, supply: 7_000_000, color: "#cca6ff" },
  { name: "Shoot", balance: 72, milliIcp: 990, supply: 1_000_000, color: "#d9ff68" },
  { name: "Dunk", balance: 28, milliIcp: 450, supply: 2_000_000, color: "#ff9ebc" },
  { name: "Block", balance: 34, milliIcp: 310, supply: 3_000_000, color: "#ffce83" },
  { name: "Speed", balance: 61, milliIcp: 75, supply: 10_000_000, color: "#82e6ff" },
  { name: "Attack", balance: 47, milliIcp: 18, supply: 25_000_000, color: "#ffad8d" },
  { name: "Defense", balance: 53, milliIcp: 3, supply: 100_000_000, color: "#93f0c5" },
];

const exampleUsdPerIcp = 5;
const count = new Intl.NumberFormat("en-US");
const icp = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 3 });

function AttributeWallet() {
  const total = sampleAssets.reduce((sum, asset) => sum + asset.balance * asset.milliIcp, 0) / 1000;
  return (
    <section className={styles.wallet} aria-labelledby="wallet-title">
      <header>
        <p className={styles.kicker}>Assets As Attributes</p>
        <h2 id="wallet-title">Inside a baller’s wallet</h2>
        <p>Each attribute is a tradable token held in the baller’s XFT wallet. Adding tokens can strengthen skills and change the value of what the wallet holds. A larger Speed balance boosts bursts, and a larger Shoot balance improves shot odds.</p>
      </header>
      <div className={styles.walletGrid}>
        <figure className={`${styles.walletCard} ${styles.ballerValue}`}>
          {/* The portrait is a local collection asset. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/art/cbl/0002.jpg" alt="CBL Baller 0002 on an illustrated arcade court" width={448} height={448} loading="lazy" />
          <figcaption>
            <span className={styles.kicker}>CBL Baller #0002 · Sample XFT</span>
            <p>Example wallet value</p>
            <strong>{icp.format(total)} ICP</strong>
            <span>{dollars.format(total * exampleUsdPerIcp)} USD</span>
            <small>Sum of token balances × example unit prices. The collectible itself can have a separate price.</small>
          </figcaption>
        </figure>
        <article className={styles.walletCard}>
          <h3>Attribute loadout</h3>
          <p>Tokens held in this sample wallet.</p>
          <dl className={styles.loadout}>
            {sampleAssets.map(asset => (
              <div key={asset.name}>
                <dt><label htmlFor={`demo-stat-${asset.name}`}>{asset.name}</label></dt>
                <dd>{asset.balance} tokens</dd>
                <dd className={styles.meter} style={{ color: asset.color }}>
                  <meter id={`demo-stat-${asset.name}`} min={0} max={100} value={asset.balance} />
                </dd>
              </div>
            ))}
          </dl>
          <small>Bar lengths use a 100-token example scale.</small>
        </article>
        <article className={`${styles.walletCard} ${styles.tokenTable}`}>
          <h3>Attribute tokens</h3>
          <p>Illustrative unit prices at {dollars.format(exampleUsdPerIcp)} USD per ICP. Jump, Shoot, Dunk, Attack, and Defense use proposed supplies.</p>
          <table aria-label="Example attribute token prices and supplies">
            <thead><tr><th scope="col">Token</th><th scope="col">Supply</th><th scope="col">ICP / token</th><th scope="col">USD / token</th></tr></thead>
            <tbody>
              {sampleAssets.map(({ name, milliIcp, supply, color }) => (
                <tr key={name}>
                  <th scope="row"><span className={styles.tokenDot} style={{ backgroundColor: color }} />{name}</th>
                  <td>{count.format(supply)}</td><td>{icp.format(milliIcp / 1000)}</td><td>{dollars.format(milliIcp / 1000 * exampleUsdPerIcp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      </div>
    </section>
  );
}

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
      <header className={`${styles.showcase} ${styles.aboutHero}`}>
        <div className={styles.copy}>
          <p className={styles.kicker}>Gamerholic Arcade · Playable XFTs (NFT 3.0)</p>
          <Heading>Crypto Ballers <em>League</em></Heading>
          <p>10,000 playable XFT ballers with Assets As Attributes. Build your starting duo, develop their skills with tokens, and collect, trade, or sell ballers through Afta.</p>
          <div className={styles.actions}>
            <Link href="/arcade/cbl/" className={styles.primary}>Practice vs CPU <ArrowRight size={17} aria-hidden="true" /></Link>
            <a href="#wallet-title" className={styles.secondary}>Explore attributes</a>
          </div>
        </div>
        <BallerArt />
      </header>
      <section className={styles.modes} aria-labelledby="cbl-modes">
        <div className={styles.sectionHeading}>
          <h2 id="cbl-modes">Choose your court</h2>
          <p>CPU practice is open. Competitive modes are paused during the collection launch.</p>
        </div>
        <div className={styles.features}>
          <article><Zap aria-hidden="true" /><h3>CPU Practice</h3><p>Find your rhythm on Rookie, Pro, or All-Star.</p></article>
          <article><Swords aria-hidden="true" /><h3>Heads Up</h3><p>Pick a duo and meet your opponent on the court.</p></article>
          <article><Trophy aria-hidden="true" /><h3>Tournys</h3><p>Scout your next matchup and advance through the bracket.</p></article>
          <article><Trophy aria-hidden="true" /><h3>High Score Arcade</h3><p>Face the CPU and see how your five-minute run stacks up on the leaderboard.</p></article>
        </div>
      </section>
      <AttributeWallet />
      <h2 className={styles.rosterHeading}>Build your roster</h2>
      <div className={`${styles.features} ${styles.roster}`}>
        <article><Boxes aria-hidden="true" /><h3>A collectible you can play</h3><p>Build a roster from 10,000 designs. Each card’s character ID brings the same baller into the game, and its metadata records trait rarity.</p></article>
        <article><Repeat2 aria-hidden="true" /><h3>Scout, swap, and set your lineup</h3><p>Trade ballers with other collectors through Afta. If your next tournament opponent attacks the rim, look for a strong blocker to pair with your guard.</p></article>
        <article><Zap aria-hidden="true" /><h3>Build a complementary duo</h3><p>Pair a quick guard with a rim protector, or use two shooters to spread the floor. Seven token-backed attributes give each lineup a different play style.</p></article>
      </div>
    </section>
  );
}
