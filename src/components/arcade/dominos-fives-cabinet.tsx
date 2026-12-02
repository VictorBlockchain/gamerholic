"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/providers/session-context";
import { loadArenaRecord, overallRecord } from "@/lib/ic/gamer-service";
import styles from "./dominos-fives-cabinet.module.css";

export default function DominosFivesCabinet() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [src, setSrc] = useState<string>();
  const [live, setLive] = useState(false);

  const { isLoggedIn, authReady, principal, identity, profile } = useSession();

  const sendToFrame = useCallback((message: object) => {
    frame.current?.contentWindow?.postMessage(message, location.origin);
  }, []);

  const configureFrame = useCallback(() => {
    sendToFrame({
      type: "dominos-fives:config",
      endpoint: process.env.NEXT_PUBLIC_DOMINOS_FIVES_WS,
      profile: authReady && isLoggedIn && principal
        ? { username: profile?.username?.trim() || principal.slice(0, 8), avatar: profile?.avatarUrl }
        : null,
    });
  }, [authReady, isLoggedIn, principal, profile, sendToFrame]);

  useEffect(() => {
    const params = new URLSearchParams({ arcade: "1" });
    const code = new URLSearchParams(location.search).get("code");
    if (code && /^[a-f0-9]{10}$/i.test(code)) params.set("code", code);
    setSrc(`/dominos-fives/index.html?${params}`);
  }, []);

  useEffect(() => {
    let current = true;
    async function onMessage(event: MessageEvent) {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === "dominos-fives:match") setLive(event.data.live === true);
      if (event.data?.type !== "dominos-fives:record") return;
      const request = event.data.request;
      if (!Number.isSafeInteger(request)) return;
      const record = authReady && isLoggedIn && principal ? await loadArenaRecord(principal, identity) : null;
      if (!current) return;
      sendToFrame({
        type: "dominos-fives:record-result",
        request,
        record: record ? {
          overall: overallRecord(record).label,
          competitive: record.headsUp,
          tournament: record.tournament,
          winnings: record.totalWinningsIcp,
          bestStreak: record.bestWinStreak,
        } : null,
      });
    }
    addEventListener("message", onMessage);
    configureFrame();
    return () => {
      current = false;
      removeEventListener("message", onMessage);
    };
  }, [authReady, configureFrame, identity, isLoggedIn, principal, sendToFrame]);

  return (
    <section className={`${styles.cabinet} ${live ? styles.live : ""}`} aria-label="Domino’s Fives cabinet">
      <nav className={styles.nav} aria-label="Cabinet navigation">
        <Link href="/arcade/">‹ Arcade</Link>
        <span>Domino’s Fives</span>
      </nav>
      {src && <iframe ref={frame} src={src} onLoad={configureFrame} className={styles.frame} title="Play Domino’s Fives" allow="clipboard-write" />}
    </section>
  );
}
