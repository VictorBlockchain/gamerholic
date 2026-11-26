"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CblAbout } from "./cbl-showcase";
import styles from "./cbl-cabinet.module.css";

export default function CblPracticeCabinet() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const syncMatch = (event: MessageEvent) => {
      if (event.origin === location.origin && event.source === frame.current?.contentWindow && event.data?.type === "cbl:match") {
        setLive(event.data.live === true);
      }
    };
    window.addEventListener("message", syncMatch);
    setReady(true);
    return () => window.removeEventListener("message", syncMatch);
  }, []);

  return (
    <>
      <section className={styles.cabinet} aria-label="CBL game cabinet">
        {!live && (
          <nav className={styles.practiceNav} aria-label="CBL cabinet">
            <Link href="/arcade/">‹ Arcade</Link>
            <strong>CBL · CPU Demo</strong>
            <Link className={styles.mobileAboutLink} href="/arcade/cbl/about/">About CBL</Link>
            <a className={styles.desktopAboutLink} href="#cbl-about">About CBL</a>
          </nav>
        )}
        {ready && <iframe ref={frame} className={styles.practiceFrame} title="Crypto Ballers League" src="/cbl/index.html" allowFullScreen />}
      </section>
      <div className={styles.desktopAbout}><CblAbout /></div>
    </>
  );
}
